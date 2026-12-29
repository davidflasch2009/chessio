import type { PosKey } from '../core/chess'
import { Chess } from 'chess.js'
import { hasOwnMove, MixedFlow, playStart, ReviewFlow, ReviewQueue, startUnit, type ReviewSnapshot, UnitFlow, type Flow, type FlowStep, type UnitSnapshot } from '../core/flow'
import { gradeMove, type Grade } from '../core/grading'
import { Attempt, dueCards, type AttemptState } from '../core/learning'
import { learnedChapters, nextUnit, passedCount } from '../core/progress'
import { numbered, sentences, sideName } from '../core/texts'
import type { App, Screen } from './app'
import { ANIMATION_S, Board, type BoardView, type Mark } from './board'
import { button, h, sleep } from './dom'
import { chapterProgress, explanation, header, nodeExplanation } from './parts'

/** Pause, bevor Schwarz nach einem Sprung in die Stellung zieht. */
const SETTLE_MS = 500
const REPLY_MS = 600
const PUNISH_MS = 700
const LINE_END_MS = 1600

interface Status {
  text: string
  mark?: Mark | undefined
}

/** Grundgerüst aller Trainingsarten: Brett, Status, Erklärung, Knöpfe. */
abstract class TrainingScreen implements Screen {
  readonly element: HTMLElement
  protected readonly board: Board
  protected abstract flow: Flow
  protected attempt = new Attempt()
  private readonly statusLine = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' })
  private readonly body = h('div', { class: 'panel-body' })
  protected readonly actions = h('div', { class: 'actions' })
  private readonly progress = h('div', { class: 'progress-fill' })
  private readonly titleElement: HTMLElement
  protected closed = false
  private lastMove: { from: string; to: string } | null = null
  private wake: (() => void) | null = null
  /** Die nächste Stellung erscheint sofort, statt dass die Figuren dorthin gleiten. */
  private jump = true

  constructor(
    protected readonly app: App,
    private readonly backTo: string,
  ) {
    this.board = new Board(app.index.course.side)
    const head = header('', () => app.go(this.backTo))
    this.titleElement = head.querySelector('h1')!
    this.element = h(
      'main',
      { class: 'screen board-screen' },
      head,
      h('div', { class: 'progress' }, this.progress),
      this.board.element,
      h('section', { class: 'panel' }, this.statusLine, this.body),
      this.actions,
    )
    app.engine.warmUp()
  }

  destroy(): void {
    this.closed = true
    this.wake?.()
    this.board.destroy()
  }

  protected setTitle(title: string): void {
    this.titleElement.textContent = title
  }

  protected setProgress(share: number): void {
    this.progress.style.width = `${Math.round(Math.min(1, Math.max(0, share)) * 100)}%`
  }

  protected setStatus({ text, mark }: Status): void {
    this.statusLine.className = `status${mark ? ` status-${mark}` : ''}`
    const symbol = mark ? { green: '✓', blue: '★', red: '✕', gray: '?', hint: '', focus: '' }[mark] : ''
    this.statusLine.replaceChildren(...(symbol ? [h('span', { class: 'status-symbol', 'aria-hidden': 'true' }, symbol)] : []), text)
  }

  protected setBody(...nodes: Node[]): void {
    this.body.replaceChildren(...nodes)
    this.body.scrollTop = 0
  }

  protected setActions(...buttons: Node[]): void {
    this.actions.replaceChildren(...buttons)
  }

  protected showBoard(view: Omit<BoardView, 'fen'> & { fen?: string } = {}): void {
    this.board.show({ fen: this.flow.fen, lastMove: this.lastMove, instant: this.jump, ...view })
    this.jump = false
  }

  /** Speichert den Stand. Wird nach jedem Zug und jedem Ergebnis aufgerufen. */
  protected abstract save(attempt: AttemptState | null): void
  protected abstract onFinished(): Promise<void> | void
  protected onRated(_red: boolean): void {
    // Nur Wiederholen und Einheit werten das aus.
  }

  /** Wartet auf „Weiter“ oder einen Tipp aufs Brett, wenn „Selbst weiter“ an ist, sonst kurz. */
  private async pause(ms: number): Promise<void> {
    if (!this.app.store.settings.selfPaced) return sleep(ms)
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

  /** Setzt nach einem Neuladen den letzten Zug wieder als markiert. */
  protected restoreLastMove(): void {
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
      this.onStep(step)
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
      const settle = this.jump
      this.showBoard()
      if (settle) {
        this.setStatus({ text: `${sideName(this.app.index.course.side === 'white' ? 'black' : 'white')} ist dran` })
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

  protected onStep(_step: FlowStep): void {
    // Einheit zeigt hier den Fortschritt.
  }

  private teach(step: Extract<FlowStep, { kind: 'teach' }>): void {
    const fen = this.flow.fen
    const move = step.node.move!
    this.setStatus({ text: `Spiel ${numbered(fen, move.san)}` })
    this.setBody(nodeExplanation(this.app, { fen, path: this.flow.moves, move: move.san }, step.node))
    const note = h('p', { class: 'action-note' }, 'Zieh die Figur oder tippe Figur und Zielfeld an.')
    this.setActions(note)
    this.showBoard({
      arrows: arrowsFor(move),
      marks: move.squares.map((square) => ({ square, mark: 'focus' })),
      input: {
        only: move.san,
        onOther: () => (note.textContent = `Hier lernst du gerade ${move.san}. Folge dem Pfeil.`),
        onMove: async () => {
          const key = this.flow.key
          const { to } = this.playOnBoard(move.san)
          this.app.learn(this.flow.chapterId, key)
          this.flow.advance()
          this.save(null)
          this.app.sounds.play('good', move.san)
          this.showBoard({ marks: [{ square: to, mark: 'green' }] })
          this.setStatus({ text: 'Genau', mark: 'green' })
          await this.pause(REPLY_MS)
          await this.run()
        },
      },
    })
  }

  private ask(step: Extract<FlowStep, { kind: 'ask' }>): void {
    this.showAsk(step)
  }

  private showAsk(step: Extract<FlowStep, { kind: 'ask' }>, note = 'Du bist dran'): void {
    this.setStatus({ text: note })
    const move = step.node.move!
    const stage = this.attempt.hintStage
    const arrow = { from: move.uci.slice(0, 2), to: move.uci.slice(2, 4) }
    this.showBoard({
      arrows: stage === 2 ? [{ arrow }] : [],
      marks: stage >= 1 ? [{ square: arrow.from, mark: 'hint' }] : [],
      input: { onMove: (san) => void this.answer(step, san) },
    })
    const hint = button(
      stage === 0 ? 'Hinweis' : 'Noch ein Hinweis',
      () => {
        const next = this.attempt.hint()
        this.save(this.attempt.state)
        this.showAsk(step, next === 1 ? 'Diese Figur zieht' : 'So geht der Zug')
      },
      { disabled: stage === 2 },
    )
    this.setActions(button('Zurück', () => undefined, { disabled: true }), hint)
  }

  private async answer(step: Extract<FlowStep, { kind: 'ask' }>, san: string): Promise<void> {
    const fen = this.flow.fen
    const before = this.lastMove
    const played = new Chess(fen).move(san)
    const after = played.after
    const move = { from: played.from, to: played.to }
    this.setActions(button('Zurück', () => undefined, { disabled: true }), button('Hinweis', () => undefined, { disabled: true }))
    this.board.show({ fen: after, lastMove: move })
    const isCourse = played.san === step.node.move!.san
    if (!isCourse) this.setStatus({ text: 'Prüfe …' })
    const grade: Grade = isCourse
      ? { color: 'green', loss: 0 }
      : await gradeMove(fen, this.app.index.course.side, played.san, step.node, this.app.engine, this.app.grades)
    if (this.closed) return
    if (grade.color !== 'unknown') this.record(step, grade.color)
    if (grade.color === 'green') return this.showGreen(step, fen, move)

    const back = () => {
      this.lastMove = before
      this.attempt.resetHint()
      this.showAsk(step, 'Versuch es noch einmal')
      this.setBody()
    }
    this.setActions(button('Zurück', back, { class: 'primary' }))
    const context = { fen, path: this.flow.moves, move: played.san }
    if (grade.color === 'unknown') {
      this.board.show({ fen: after, lastMove: move, marks: [{ square: move.to, mark: 'gray' }] })
      this.setStatus({ text: 'Nicht der Kurszug', mark: 'gray' })
      this.setBody(h('p', {}, 'Die Engine ist gerade nicht da, darum gibt es keine Bewertung. Geh zurück und versuch es noch einmal.'))
      return
    }
    if (grade.color === 'blue') {
      this.app.sounds.play('move', played.san)
      this.board.show({ fen: after, lastMove: move, marks: [{ square: move.to, mark: 'blue' }] })
      this.setStatus({ text: 'Guter Zug, aber nicht der aus deinem Kurs', mark: 'blue' })
      const what = sentences(step.node.move!.short)[0]!
      this.setBody(explanation(this.app, context, { label: 'Das macht der Kurszug stattdessen:', short: what }))
      return
    }
    await this.showRed(grade, after, move, context)
  }

  private record(step: Extract<FlowStep, { kind: 'ask' }>, color: 'green' | 'blue' | 'red'): void {
    const key: PosKey = step.node.key
    const outcome = this.attempt.record(color)
    if (outcome) this.app.rate(this.flow.chapterId, key, outcome)
    if (color !== 'green') this.save(this.attempt.state)
    if (color === 'green') this.onRated(this.attempt.hadRed)
  }

  private async showGreen(
    step: Extract<FlowStep, { kind: 'ask' }>,
    fen: string,
    move: { from: string; to: string },
  ): Promise<void> {
    const course = step.node.move!
    const context = { fen, path: [...this.flow.moves], move: course.san }
    this.lastMove = move
    this.flow.advance()
    this.attempt = new Attempt()
    this.save(null)
    this.app.sounds.play('good', course.san)
    this.showBoard({ marks: [{ square: move.to, mark: 'green' }] })
    this.setStatus({ text: 'Richtig', mark: 'green' })
    this.setBody(nodeExplanation(this.app, context, step.node, `Dein Zug: ${numbered(fen, course.san)}`))
    await this.pause(this.flow.step().kind === 'finished' ? LINE_END_MS : REPLY_MS)
    await this.run()
  }

  private async showRed(
    grade: Grade,
    after: string,
    move: { from: string; to: string },
    context: { fen: string; path: readonly string[]; move: string },
  ): Promise<void> {
    const wrong = { square: move.to, mark: 'red' as const }
    const { refutation } = grade
    this.app.sounds.play('bad', context.move)
    this.board.show({ fen: after, lastMove: move, marks: [wrong] })
    this.setStatus({ text: 'Das ist nicht gut', mark: 'red' })
    this.setBody()
    const back = this.actions.firstElementChild!
    await sleep(PUNISH_MS)
    // David darf schon vorher zurück. Dann hat sich die Anzeige geändert.
    if (this.closed || !back.isConnected) return
    if (!refutation) {
      this.setBody(h('p', {}, 'Der Kurszug ist deutlich besser. Die Engine ist gerade nicht da, darum fehlt die Begründung.'))
      return
    }
    const chess = new Chess(after)
    const reply = refutation.reply ? chess.move(refutation.reply) : null
    if (reply) this.app.sounds.play('move', reply.san, ANIMATION_S)
    const arrows = refutation.arrows.map((arrow) => ({ arrow, bad: true }))
    this.board.show({
      fen: chess.fen(),
      lastMove: reply ? { from: reply.from, to: reply.to } : move,
      marks: reply?.to === move.to ? [] : [wrong],
      arrows,
    })
    this.setBody(
      explanation(this.app, context, {
        ...(reply ? { label: `Antwort: ${numbered(after, reply.san)}` } : {}),
        short: refutation.text,
      }),
    )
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
    this.actions.append(more)
  }
}

export function arrowsFor(move: { uci: string; arrows: { from: string; to: string }[] }) {
  const own = { from: move.uci.slice(0, 2), to: move.uci.slice(2, 4) }
  const rest = move.arrows.filter((a) => a.from !== own.from || a.to !== own.to)
  return [own, ...rest].map((arrow) => ({ arrow }))
}

export class UnitScreen extends TrainingScreen {
  protected flow: UnitFlow
  private clean: boolean

  constructor(app: App, unitId: string) {
    const { chapter } = app.index.unit(unitId)!
    super(app, `#/kapitel/${chapter.id}`)
    const saved = app.store.units.get(unitId)
    const snapshot =
      saved?.snapshot ??
      startUnit(app.index, unitId, app.cards, { skipLearning: !!saved?.passedAt })
    this.flow = new UnitFlow(app.index, snapshot)
    this.clean = snapshot.clean
    if (snapshot.attempt) this.attempt = new Attempt(snapshot.attempt)
    this.restoreLastMove()
    this.begin()
  }

  private begin(): void {
    this.setTitle(this.flow.unit.title)
    this.setBody(
      h(
        'p',
        { class: 'soft' },
        this.flow.part === 'learn' ? 'Teil A: Schau dir die Züge an und spiel sie nach.' : 'Teil B: Jetzt spielst du die Züge selbst.',
      ),
    )
    void this.run()
  }

  protected override onStep(): void {
    const { unit, moves, part } = this.flow
    const share = moves.length / unit.moves.length
    this.setProgress(part === 'learn' ? share / 2 : 0.5 + share / 2)
  }

  protected save(attempt: AttemptState | null): void {
    const { unit, part, moves, autoUntil } = this.flow
    const clean = this.clean && !attempt?.hadRed && !attempt?.hintUsed
    const snapshot = { unitId: unit.id, part, position: moves.length, autoUntil, clean, attempt }
    // Nur hineinschauen macht aus einer Einheit noch keine angefangene.
    if (hasOwnMove(snapshot, this.app.index.course.side)) this.store(snapshot)
  }

  private store(snapshot: UnitSnapshot | null, passed = false): void {
    const old = this.app.store.units.get(this.flow.unit.id)
    this.app.store.saveUnit({
      id: this.flow.unit.id,
      passedAt: old?.passedAt ?? (passed ? Date.now() : null),
      snapshot,
      updatedAt: Date.now(),
    })
  }

  protected override onRated(): void {
    this.clean &&= this.attempt.clean
  }

  protected onFinished(): void {
    if (this.flow.part === 'learn') {
      const start = () => {
        this.play()
      }
      this.setStatus({ text: 'Gelernt. Jetzt spielst du selbst.' })
      this.setActions(button('Selbst spielen', start, { class: 'primary wide' }))
      // Schon jetzt als Teil B speichern, damit Neuladen hier nicht zurückspringt.
      this.store({ ...this.playSnapshot() })
      return
    }
    const passed = this.clean
    const before = passedCount(this.flow.chapter!, this.app.store.units)
    this.store(null, passed)
    if (passed) this.app.sounds.play('done')
    this.showEnd(passed, before)
  }

  private playSnapshot(): UnitSnapshot {
    return {
      unitId: this.flow.unit.id,
      part: 'play',
      position: 0,
      autoUntil: playStart(this.app.index, this.app.cards),
      clean: true,
      attempt: null,
    }
  }

  private play(): void {
    this.flow = new UnitFlow(this.app.index, this.playSnapshot())
    this.clean = true
    this.attempt = new Attempt()
    this.resetBoard()
    this.save(null)
    this.begin()
  }

  private showEnd(passed: boolean, before: number): void {
    const { app } = this
    const { plan, id } = this.flow.unit
    this.setProgress(1)
    this.setStatus(passed ? { text: 'Einheit geschafft', mark: 'green' } : { text: 'Durchgespielt, aber noch nicht fehlerfrei' })
    this.showBoard({ arrows: plan.arrows.map((arrow) => ({ arrow })) })
    // Endet die Variante mit Matt, geht nichts weiter und es gibt nichts gegen den Bot zu spielen.
    const over = new Chess(this.flow.fen).isGameOver()
    this.setBody(
      explanation(app, { fen: this.flow.fen, path: [...this.flow.moves], move: 'Plan' }, {
        ...(over ? {} : { label: 'So geht es weiter:' }),
        short: plan.text,
      }),
      chapterProgress(this.flow.chapter!, before, passedCount(this.flow.chapter!, app.store.units)),
    )
    const { store, index } = app
    const next = nextUnit(index.course, store.units, store.settings.openedChapters, id)
    const goNext = next ? () => app.go(`#/einheit/${encodeURIComponent(next.unit.id)}`) : null
    this.actions.classList.add('actions-grid')
    this.setActions(
      button('Nochmal', () => {
        this.actions.classList.remove('actions-grid')
        this.play()
      }, passed ? {} : { class: 'primary' }),
      button('Nächste Einheit', goNext ?? (() => undefined), { disabled: !goNext, class: passed ? 'primary' : '' }),
      ...(over ? [] : [button('Gegen Bot weiterspielen', () => app.go(`#/bot/${encodeURIComponent(id)}`))]),
      button('Fertig', () => app.go('#/')),
    )
  }
}

export class ReviewScreen extends TrainingScreen {
  protected flow: ReviewFlow
  private readonly queue: ReviewQueue
  /** Null, sobald die Karte beantwortet ist. */
  private current: string | null

  /** `single` übt genau eine Stellung, zum Beispiel aus einer Auswertung. */
  private constructor(
    app: App,
    first: { cardId: string; chapterId: string; key: PosKey },
    private readonly single: { back: string } | null,
  ) {
    super(app, single?.back ?? '#/')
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
    this.setTitle(this.single ? 'Stellung üben' : 'Wiederholen')
    const chapter = this.flow.chapter
    this.setBody(h('p', { class: 'soft' }, chapter ? `Kapitel: ${chapter.title}` : ''))
    this.showProgress()
    this.save(this.attempt.outcome || this.attempt.hintUsed ? this.attempt.state : null)
    void this.run()
  }

  private showProgress(): void {
    const open = dueCards(this.app.store.cards.values(), Date.now()).length + this.queue.redo.length
    this.setProgress(this.single ? 0 : this.queue.done / Math.max(1, this.queue.done + open))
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
  protected override onRated(red: boolean): void {
    if (this.single || !this.current) return
    this.queue.finish(this.current, red)
    this.current = null
  }

  protected async onFinished(): Promise<void> {
    if (this.single) {
      this.setProgress(1)
      this.setActions(
        button('Nochmal', () => {
          this.flow = new ReviewFlow(this.app.index, this.flow.chapterId, this.flow.target)
          this.resetBoard()
          this.begin()
        }),
        button('Fertig', () => this.app.go(this.single!.back), { class: 'primary' }),
      )
      return
    }
    const id = nextCard(this.app, this.queue)
    const card = id ? this.app.store.cards.get(id) : undefined
    if (!card) {
      this.app.store.saveSession('review', null)
      this.setProgress(1)
      this.setStatus({ text: 'Alles wiederholt', mark: 'green' })
      this.setBody(h('p', {}, `Du hast ${count(this.queue.done, 'Stellung', 'Stellungen')} geübt. Gerade ist nichts mehr fällig.`))
      this.setActions(button('Fertig', () => this.app.go('#/'), { class: 'primary wide' }))
      return
    }
    // Die letzte Erklärung bleibt stehen, bis der Spieler weiter will.
    const last = this.element.querySelector('.explanation')
    this.current = card.id
    const next = new ReviewFlow(this.app.index, chapterOf(this.app, card), card.key)
    this.save(null)
    this.setActions(
      button('Aufhören', () => this.app.go('#/')),
      button('Nächste Stellung', () => {
        this.flow = next
        this.resetBoard()
        last?.remove()
        this.begin()
      }, { class: 'primary' }),
    )
    this.showProgress()
  }
}

export const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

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

export class MixedScreen extends TrainingScreen {
  protected flow: MixedFlow
  private lines: number

  constructor(app: App) {
    super(app, '#/')
    const saved = app.store.sessions.mixed
    this.lines = saved?.lines ?? 0
    this.flow = this.create(saved ?? undefined)
    if (saved?.attempt) this.attempt = new Attempt(saved.attempt)
    this.restoreLastMove()
    this.begin()
  }

  private create(snapshot?: ConstructorParameters<typeof MixedFlow>[4]): MixedFlow {
    const { index, store } = this.app
    const chapters = learnedChapters(index.course, store.units)
    return new MixedFlow(index, chapters, (id) => store.cards.has(id), Math.random, snapshot)
  }

  private begin(): void {
    this.setTitle('Gemischt')
    this.setBody(h('p', { class: 'soft' }, 'Schwarz spielt so, wie es in echten Partien vorkommt.'))
    void this.run()
  }

  protected override onStep(): void {
    const chapter = this.flow.chapter
    this.setTitle(chapter ? `Gemischt: ${chapter.title}` : 'Gemischt')
    this.setProgress((this.flow.moves.length - 5) / 14)
  }

  protected save(attempt: AttemptState | null): void {
    this.app.store.saveSession('mixed', { ...this.flow.snapshot(), attempt, lines: this.lines })
  }

  protected async onFinished(): Promise<void> {
    this.lines++
    this.setStatus({ text: 'Variante zu Ende. Gleich kommt die nächste.', mark: 'green' })
    this.setActions(button('Aufhören', () => this.app.go('#/')))
    this.flow = this.create()
    this.save(null)
    await sleep(LINE_END_MS)
    if (this.closed) return
    if (this.flow.step().kind === 'finished') return this.app.go('#/')
    this.resetBoard()
    this.restoreLastMove()
    await this.run()
  }
}

/** Kann „Gemischt“ schon starten? */
export function mixedAvailable(app: App): boolean {
  return learnedChapters(app.index.course, app.store.units).length > 0
}

