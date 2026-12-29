import { Chess } from 'chess.js'
import type { PosKey } from '../core/chess'
import type { CourseMove } from '../core/course'
import { MixedFlow, ReviewFlow, ReviewQueue, type Flow, type FlowStep, type ReviewSnapshot } from '../core/flow'
import { gradeMove, type Grade } from '../core/grading'
import { Attempt, dueCards, type AttemptState, type Outcome } from '../core/learning'
import { goalAfter } from '../core/path'
import { learnedChapters } from '../core/progress'
import { plainText, sayMove } from '../core/speech'
import { count, sentences, sideName } from '../core/texts'
import type { App, Screen } from './app'
import { ANIMATION_S, Board, type BoardView, type Mark } from './board'
import { button, h, sleep } from './dom'
import { icon } from './icons'
import { reportButton, whyDialog, type ExplanationContext } from './parts'

/** Pause, bevor der Gegner nach einem Sprung in die Stellung zieht. */
const SETTLE_MS = 700
const REPLY_MS = 900
const PUNISH_MS = 700
const LINE_END_MS = 1600

const ARROW_NOTE = 'Zieh so, wie der Pfeil zeigt.'

type AskStep = Extract<FlowStep, { kind: 'ask' }>

interface Card {
  /** Kleine Zeile darüber. Ohne Angabe steht dort der letzte Zug des Gegners. */
  kicker?: string
  title: string
  text?: string
  mark?: Mark
  /** Zeigt „Stimmt nicht“ unter dem Text. */
  report?: ExplanationContext
}

/** Grundgerüst aller Trainingsarten: oben das Textfeld, darunter Brett und Knöpfe. */
export abstract class TrainingScreen implements Screen {
  readonly element: HTMLElement
  protected readonly board: Board
  protected abstract flow: Flow
  protected attempt = new Attempt()
  private readonly card = h('section', { class: 'card' })
  protected readonly actions = h('div', { class: 'actions' })
  private readonly progress = h('div', { class: 'progress' })
  protected closed = false
  private lastMove: { from: string; to: string } | null = null
  private wake: (() => void) | null = null
  /** Die nächste Stellung erscheint sofort, statt dass die Figuren dorthin gleiten. */
  private jump = true

  constructor(
    protected readonly app: App,
    label: string,
    backTo: string,
  ) {
    this.board = new Board(app.index.course.side)
    this.element = h(
      'main',
      { class: 'screen board-screen lesson-screen', 'aria-label': label },
      h(
        'header',
        { class: 'lesson-bar' },
        h('button', { type: 'button', class: 'icon-button', 'aria-label': 'Schließen', onclick: () => app.go(backTo) }, icon('close')),
        this.progress,
      ),
      this.card,
      this.board.element,
      this.actions,
    )
    app.engine.warmUp()
  }

  destroy(): void {
    this.closed = true
    this.wake?.()
    this.board.destroy()
  }

  /** Bis zu zehn Schritte sind einzelne Striche, mehr ein durchgehender Balken. */
  protected setProgress(done: number, total: number): void {
    const parts = total <= 10 ? total : 1
    if (this.progress.childElementCount !== parts) {
      this.progress.replaceChildren(...Array.from({ length: parts }, () => h('span', { class: 'progress-part' }, h('span', { class: 'progress-fill' }))))
    }
    const filled = total ? (done / total) * parts : 0
    ;[...this.progress.children].forEach((part, i) => {
      const share = Math.min(1, Math.max(0, filled - i))
      ;(part.firstElementChild as HTMLElement).style.width = `${Math.round(share * 100)}%`
    })
  }

  protected show({ kicker = this.lastReply(), title, text, mark, report }: Card): void {
    const symbol = mark && { green: '✓', blue: '★', red: '✕', gray: '?', hint: '', focus: '' }[mark]
    const heading = h(
      'p',
      { class: `status${mark ? ` status-${mark}` : ''}`, role: 'status', 'aria-live': 'polite' },
      symbol && h('span', { class: 'status-symbol', 'aria-hidden': 'true' }, symbol),
      title,
    )
    const body = h(
      'div',
      { class: 'card-body' },
      kicker && h('p', { class: 'kicker' }, kicker),
      heading,
      text && h('p', { class: 'reading' }, text),
      report && reportButton(this.app, report, text ?? title),
    )
    this.card.replaceChildren(body)
    this.card.scrollTop = 0
    this.card.classList.remove('compact')
    // Passt ein langer Text nicht ganz hinein, wird die Schrift etwas kleiner, bevor man scrollen muss.
    const fit = () => this.card.classList.toggle('compact', this.card.scrollHeight > this.card.clientHeight)
    if (this.card.isConnected) fit()
    else requestAnimationFrame(fit)
  }

  /** „Schwarz: Springer nach f6“ */
  private lastReply(): string {
    const { moves } = this.flow
    const mine = this.app.index.course.side === 'white' ? 0 : 1
    const last = moves.length - 1
    if (last < 0) return 'Du beginnst'
    if (last % 2 === mine) return ''
    const chess = new Chess()
    for (const san of moves.slice(0, last)) chess.move(san)
    return `${this.opponent}: ${sayMove(chess.fen(), moves[last]!)}`
  }

  protected get opponent(): string {
    return sideName(this.app.index.course.side === 'white' ? 'black' : 'white')
  }

  protected setActions(...buttons: Node[]): void {
    this.actions.replaceChildren(...buttons)
  }

  protected showBoard(view: Omit<BoardView, 'fen'> = {}): void {
    this.board.show({ fen: this.flow.fen, lastMove: this.lastMove, instant: this.jump, ...view })
    this.jump = false
  }

  /** Speichert den Stand. Wird nach jedem Zug und jedem Ergebnis aufgerufen. */
  protected abstract save(attempt: AttemptState | null): void
  protected abstract onFinished(): Promise<void> | void

  /** Das erste Ergebnis an einer Stellung steht fest. */
  protected rate(key: PosKey, outcome: Outcome): void {
    this.app.rate(this.flow.chapterId, key, outcome)
  }

  /** Der Kurszug ist gefunden. */
  protected onSolved(_attempt: Attempt): void {
    // Nur Wiederholen und Lektion werten das aus.
  }

  /** Text nach einem richtigen Zug. */
  protected solvedText(_move: CourseMove, _fen: string): string {
    return ''
  }

  /** Wartet auf „Weiter“ oder einen Tipp aufs Brett, wenn „Selbst weiter“ an ist, sonst kurz. */
  private async pause(ms: number): Promise<void> {
    if (!this.app.store.settings.selfPaced) return sleep(ms)
    await this.waitForTap()
  }

  protected async waitForTap(): Promise<void> {
    await new Promise<void>((resolve) => {
      const go = () => {
        this.wake = null
        this.board.element.removeEventListener('pointerup', go)
        resolve()
      }
      this.wake = go
      this.setActions(button('Weiter', go, { class: 'primary wide' }))
      // Der Tipp, der den eigenen Zug beendet hat, zählt nicht als „Weiter“.
      // `click` kommt am iPhone nicht an, weil das Brett das Scrollen beim Berühren verhindert.
      setTimeout(() => {
        if (this.wake === go) this.board.element.addEventListener('pointerup', go)
      }, 250)
    })
  }

  private playOnBoard(san: string): { from: string; to: string } {
    const move = new Chess(this.flow.fen).move(san)
    this.lastMove = { from: move.from, to: move.to }
    return this.lastMove
  }

  protected resetBoard(): void {
    this.lastMove = null
    this.jump = true
  }

  /** Markiert den letzten Zug der Stellung, auch nach einem Sprung oder Neuladen. */
  protected restoreLastMove(): void {
    this.lastMove = null
    const last = this.flow.moves.at(-1)
    if (!last) return
    const chess = new Chess()
    for (const san of this.flow.moves.slice(0, -1)) chess.move(san)
    const move = chess.move(last)
    this.lastMove = { from: move.from, to: move.to }
  }

  /** Läuft bis zum nächsten Zug des Spielers. */
  protected async run(): Promise<void> {
    for (;;) {
      if (this.closed) return
      const step = this.flow.step()
      this.onStep()
      if (step.kind === 'finished') {
        await this.onFinished()
        return
      }
      if (step.kind === 'teach') return this.teach(step)
      if (step.kind === 'ask') return this.ask(step)
      if (step.fast) {
        // Bekannte Züge laufen nicht vor. Es geht direkt in die Stellung, um die es geht.
        this.playOnBoard(step.san)
        this.flow.advance()
        this.jump = true
        continue
      }
      if (this.jump) {
        this.showBoard()
        this.show({ kicker: 'Neue Stellung', title: `${this.opponent} ist dran` })
        this.setActions()
        await sleep(SETTLE_MS)
      }
      if (this.closed) return
      this.playOnBoard(step.san)
      this.flow.advance()
      this.app.sounds.play('move', step.san, ANIMATION_S)
      this.save(null)
    }
  }

  protected onStep(): void {
    // Die einzelnen Arten zeigen hier den Fortschritt.
  }

  private teach(step: Extract<FlowStep, { kind: 'teach' }>): void {
    const fen = this.flow.fen
    const move = step.node.move!
    const context = { fen, path: [...this.flow.moves], move: move.san }
    this.show({ title: sayMove(fen, move.san), text: plainText(move.short) })
    const note = h('p', { class: 'action-note' }, ARROW_NOTE)
    this.setActions(note, button('Warum?', () => whyDialog(this.app, context, move)))
    this.showBoard({
      arrows: [{ arrow: arrowOf(move) }],
      input: {
        only: move.san,
        onOther: () => (note.textContent = 'Folge dem grünen Pfeil.'),
        onMove: async () => {
          const key = this.flow.key
          const { to } = this.playOnBoard(move.san)
          this.app.learn(this.flow.chapterId, key)
          this.flow.advance()
          this.save(null)
          this.onStep()
          this.app.sounds.play('good', move.san)
          this.show({ kicker: `Du: ${sayMove(fen, move.san)}`, title: 'Genau', mark: 'green' })
          this.setActions()
          this.showBoard({ marks: [{ square: to, mark: 'green' }] })
          await this.goOn()
        },
      },
    })
  }

  /** Nach einem richtigen Zug. */
  protected async goOn(): Promise<void> {
    await this.pause(REPLY_MS)
    await this.run()
  }

  protected ask(step: AskStep, text = 'Was spielst du?'): void {
    const move = step.node.move!
    this.show({ title: goalAfter(this.flow.moves, move), text })
    const stage = this.attempt.hintStage
    const arrow = arrowOf(move)
    this.showBoard({
      arrows: stage === 2 ? [{ arrow }] : [],
      marks: stage >= 1 ? [{ square: arrow.from, mark: 'hint' }] : [],
      input: { onMove: (san) => void this.answer(step, san) },
    })
    if (stage === 2) {
      this.setActions(h('p', { class: 'action-note' }, ARROW_NOTE))
      return
    }
    const help = () => {
      const next = this.attempt.hint()
      this.save(this.attempt.state)
      this.ask(step, next === 1 ? 'Zieh mit der markierten Figur.' : `${sayMove(this.flow.fen, move.san)}.`)
    }
    this.setActions(button(stage === 0 ? 'Hilfe' : 'Zug zeigen', help, { class: 'wide' }))
  }

  private async answer(step: AskStep, san: string): Promise<void> {
    const fen = this.flow.fen
    const before = this.lastMove
    const played = new Chess(fen).move(san)
    const after = played.after
    const move = { from: played.from, to: played.to }
    const course = step.node.move!
    this.setActions()
    this.board.show({ fen: after, lastMove: move })
    const isCourse = played.san === course.san
    if (!isCourse) this.show({ title: 'Moment …', text: 'Ich prüfe deinen Zug.' })
    const grade: Grade = isCourse
      ? { color: 'green', loss: 0 }
      : await gradeMove(fen, this.app.index.course.side, played.san, step.node, this.app.engine, this.app.grades)
    if (this.closed) return
    if (grade.color !== 'unknown') this.record(step, grade.color)
    if (grade.color === 'green') return this.showGreen(step, fen, move)

    const back = button('Nochmal', () => {
      this.lastMove = before
      this.attempt.resetHint()
      this.ask(step, 'Versuch es noch einmal.')
    }, { class: 'primary' })
    this.setActions(back)
    const context = { fen, path: [...this.flow.moves], move: played.san }
    if (grade.color === 'unknown') {
      this.board.show({ fen: after, lastMove: move, marks: [{ square: move.to, mark: 'gray' }] })
      this.show({ title: 'Nicht der Kurszug', text: 'Die Engine ist gerade nicht da, darum kann ich den Zug nicht bewerten.', mark: 'gray' })
      return
    }
    if (grade.color === 'blue') {
      this.app.sounds.play('move', played.san)
      this.board.show({ fen: after, lastMove: move, marks: [{ square: move.to, mark: 'blue' }] })
      this.show({
        title: 'Auch gut, aber nicht dein Kurszug',
        text: `Der Kurszug macht das: ${plainText(sentences(course.short)[0]!)}`,
        mark: 'blue',
        report: context,
      })
      return
    }
    await this.showRed(grade, after, move, context, back)
  }

  private record(step: AskStep, color: 'green' | 'blue' | 'red'): void {
    const outcome = this.attempt.record(color)
    if (outcome) this.rate(step.node.key, outcome)
    if (color === 'green') this.onSolved(this.attempt)
    else this.save(this.attempt.state)
  }

  private async showGreen(step: AskStep, fen: string, move: { from: string; to: string }): Promise<void> {
    const course = step.node.move!
    this.lastMove = move
    this.flow.advance()
    this.attempt = new Attempt()
    this.save(null)
    this.onStep()
    this.app.sounds.play('good', course.san)
    this.showBoard({ marks: [{ square: move.to, mark: 'green' }] })
    this.show({ kicker: `Du: ${sayMove(fen, course.san)}`, title: 'Richtig', text: this.solvedText(course, fen), mark: 'green' })
    await this.goOn()
  }

  private async showRed(
    grade: Grade,
    after: string,
    move: { from: string; to: string },
    context: ExplanationContext,
    back: HTMLElement,
  ): Promise<void> {
    const wrong = { square: move.to, mark: 'red' as const }
    const { refutation } = grade
    this.app.sounds.play('bad', context.move)
    this.board.show({ fen: after, lastMove: move, marks: [wrong] })
    this.show({ title: 'Das ist nicht gut', mark: 'red' })
    await sleep(PUNISH_MS)
    // David darf schon vorher zurück. Dann hat sich die Anzeige geändert.
    if (this.closed || !back.isConnected) return
    if (!refutation) {
      this.show({ title: 'Das ist nicht gut', text: 'Der Kurszug ist deutlich besser. Die Engine ist gerade nicht da, darum fehlt die Begründung.', mark: 'red' })
      return
    }
    const chess = new Chess(after)
    const reply = refutation.reply ? chess.move(refutation.reply) : null
    if (reply) this.app.sounds.play('move', reply.san, ANIMATION_S)
    this.board.show({
      fen: chess.fen(),
      lastMove: reply ? { from: reply.from, to: reply.to } : move,
      marks: reply?.to === move.to ? [] : [wrong],
      arrows: refutation.arrows.map((arrow) => ({ arrow, bad: true })),
    })
    this.show({
      kicker: reply ? `${this.opponent}: ${sayMove(after, reply.san)}` : '',
      title: 'Das ist nicht gut',
      text: plainText(refutation.text),
      mark: 'red',
      report: context,
    })
    if (!refutation.more.length) return
    const more = button('Zeig mir mehr', async () => {
      more.remove()
      for (const san of refutation.more) {
        if (this.closed || !back.isConnected) return
        const next = chess.move(san)
        this.app.sounds.play('move', san, ANIMATION_S)
        this.board.show({ fen: chess.fen(), lastMove: { from: next.from, to: next.to } })
        await sleep(PUNISH_MS + 200)
      }
    })
    this.actions.prepend(more)
  }
}

const arrowOf = ({ uci }: CourseMove) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4) })

export class ReviewScreen extends TrainingScreen {
  protected flow: ReviewFlow
  private readonly queue: ReviewQueue
  /** Null, sobald die Karte beantwortet ist. */
  private current: string | null
  /** Zuletzt gelöste Stellung, für „Warum?“. */
  private solved: { context: ExplanationContext; move: CourseMove } | null = null

  /** `single` übt genau eine Stellung, zum Beispiel aus einer Auswertung. */
  private constructor(
    app: App,
    first: { cardId: string; chapterId: string; key: PosKey },
    private readonly single: { back: string } | null,
  ) {
    super(app, single ? 'Stellung üben' : 'Wiederholen', single?.back ?? '#/training')
    const saved = single ? null : app.store.sessions.review
    this.queue = reviewQueue(app, saved)
    this.current = first.cardId
    const resumed = saved?.current === first.cardId ? saved : null
    this.flow = new ReviewFlow(app.index, first.chapterId, first.key, resumed?.position ?? 0)
    if (resumed?.attempt) this.attempt = new Attempt(resumed.attempt)
    this.restoreLastMove()
    this.begin()
  }

  /** Startet oder setzt eine Wiederholung fort. Null, wenn nichts fällig ist. */
  static create(app: App): ReviewScreen | null {
    const saved = app.store.sessions.review
    const id = saved?.current && app.store.cards.has(saved.current) ? saved.current : nextCard(app, reviewQueue(app, saved))
    const card = id ? app.store.cards.get(id) : undefined
    if (!card || !reachable(app, card)) {
      if (saved) app.store.saveSession('review', null)
      return null
    }
    return new ReviewScreen(app, { cardId: card.id, chapterId: chapterOf(app, card), key: card.key }, null)
  }

  static single(app: App, chapterId: string, key: PosKey, back: string): ReviewScreen {
    app.learn(chapterId, key)
    return new ReviewScreen(app, { cardId: app.index.cardId(chapterId, key), chapterId, key }, { back })
  }

  private begin(): void {
    this.showProgress()
    this.save(this.attempt.outcome || this.attempt.hintUsed ? this.attempt.state : null)
    void this.run()
  }

  private showProgress(): void {
    const open = dueCards(this.app.store.cards.values(), Date.now()).length + this.queue.redo.length
    if (this.single) this.setProgress(0, 1)
    else this.setProgress(this.queue.done, Math.max(1, this.queue.done + open))
  }

  protected save(attempt: AttemptState | null): void {
    if (this.single) return
    this.app.store.saveSession('review', {
      current: this.current,
      position: this.flow.moves.length,
      redo: this.queue.redo,
      done: this.queue.done,
      attempt,
    })
  }

  /** Zählt sofort. Wer vor der nächsten Stellung aufhört, bekommt diese nicht noch einmal. */
  protected override onSolved({ hadRed }: Attempt): void {
    if (this.single || !this.current) return
    this.queue.finish(this.current, hadRed)
    this.current = null
  }

  protected override solvedText(move: CourseMove, fen: string): string {
    this.solved = { context: { fen, path: this.flow.moves.slice(0, -1), move: move.san }, move }
    return plainText(move.short)
  }

  /** Die Erklärung bleibt stehen, bis der Spieler weiter will. */
  protected override goOn(): Promise<void> {
    return this.run()
  }

  private why(): HTMLElement[] {
    const { solved } = this
    return solved ? [button('Warum?', () => whyDialog(this.app, solved.context, solved.move))] : []
  }

  private next(flow: ReviewFlow): void {
    this.flow = flow
    this.resetBoard()
    this.begin()
  }

  protected onFinished(): void {
    if (this.single) {
      this.setProgress(1, 1)
      this.setActions(
        button('Nochmal', () => this.next(new ReviewFlow(this.app.index, this.flow.chapterId, this.flow.target))),
        button('Fertig', () => this.app.go(this.single!.back), { class: 'primary' }),
      )
      return
    }
    const id = nextCard(this.app, this.queue)
    const card = id ? this.app.store.cards.get(id) : undefined
    if (!card) {
      this.app.store.saveSession('review', null)
      this.setProgress(1, 1)
      this.setActions(
        ...this.why(),
        button('Weiter', () => {
          this.show({ kicker: '', title: 'Alles wiederholt', text: `Du hast ${count(this.queue.done, 'Stellung', 'Stellungen')} geübt. Gerade ist nichts mehr fällig.`, mark: 'green' })
          this.setActions(button('Fertig', () => this.app.go('#/training'), { class: 'primary wide' }))
        }, { class: 'primary' }),
      )
      return
    }
    this.current = card.id
    const next = new ReviewFlow(this.app.index, chapterOf(this.app, card), card.key)
    this.save(null)
    this.setActions(...this.why(), button('Weiter', () => this.next(next), { class: 'primary' }))
    this.showProgress()
  }
}

type CardRef = { id: string; chapterId: string; key: PosKey }

/** Karten der Anfangszüge gehören zu keinem Kapitel, gespielt werden sie im ersten. */
function chapterOf(app: App, card: CardRef): string {
  return app.index.chapter(card.chapterId)?.id ?? app.index.course.chapters[0]!.id
}

function reachable(app: App, card: CardRef): boolean {
  return app.index.pathTo(chapterOf(app, card), card.key) !== null
}

const reviewQueue = (app: App, saved: ReviewSnapshot | null): ReviewQueue =>
  new ReviewQueue(saved ?? undefined, (id) => app.store.cards.has(id))

function nextCard(app: App, queue: ReviewQueue): string | null {
  const now = Date.now()
  const cards = [...app.store.cards.values()].filter((c) => reachable(app, c))
  const due = dueCards(cards, now).map((c) => c.id)
  const upcoming = cards
    .filter((c) => c.due !== null && c.due > now)
    .sort((a, b) => a.due! - b.due!)
    .map((c) => c.id)
  return queue.next(due, upcoming)
}

/** Zufällige Varianten aus allem, was schon gelernt ist. */
export class MixedScreen extends TrainingScreen {
  protected flow: MixedFlow
  private lines: number

  constructor(app: App) {
    super(app, 'Gemischt', '#/training')
    const saved = app.store.sessions.mixed
    this.lines = saved?.lines ?? 0
    this.flow = this.create(saved ?? undefined)
    if (saved?.attempt) this.attempt = new Attempt(saved.attempt)
    this.restoreLastMove()
    void this.run()
  }

  private create(snapshot?: ConstructorParameters<typeof MixedFlow>[4]): MixedFlow {
    const { index, store } = this.app
    const chapters = learnedChapters(index.course, store.cards.values())
    return new MixedFlow(index, chapters, (id) => store.cards.has(id), Math.random, snapshot)
  }

  protected override onStep(): void {
    this.setProgress(this.flow.moves.length - 5, 14)
  }

  protected save(attempt: AttemptState | null): void {
    this.app.store.saveSession('mixed', { ...this.flow.snapshot(), attempt, lines: this.lines })
  }

  protected async onFinished(): Promise<void> {
    this.lines++
    this.show({ kicker: '', title: 'Variante geschafft', text: 'Gleich kommt die nächste.', mark: 'green' })
    this.setActions()
    const next = this.create()
    this.app.store.saveSession('mixed', { ...next.snapshot(), attempt: null, lines: this.lines })
    await sleep(LINE_END_MS)
    if (this.closed) return
    this.flow = next
    if (this.flow.step().kind === 'finished') return this.app.go('#/training')
    this.resetBoard()
    this.restoreLastMove()
    await this.run()
  }
}

/** Kann „Gemischt“ schon starten? */
export function mixedAvailable(app: App): boolean {
  return learnedChapters(app.index.course, app.store.cards.values()).length > 0
}
