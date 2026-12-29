import { Chess } from 'chess.js'
import { posKey, type PosKey } from '../core/chess'
import type { Lesson } from '../core/course'
import { LessonFlow } from '../core/flow'
import { Attempt, type AttemptState, type Outcome } from '../core/learning'
import { fenAfter } from '../core/path'
import { lessonDone, nextLesson } from '../core/progress'
import { plainText, sayMove } from '../core/speech'
import { count, sentences } from '../core/texts'
import type { App } from './app'
import { button, h } from './dom'
import { icon } from './icons'
import { miniBoard } from './parts'
import { TrainingScreen } from './training'

export const lessonHash = (lesson: Lesson) => `#/lektion/${encodeURIComponent(lesson.id)}`

/** Eine Lektion: Züge zeigen, selbst spielen, Fehler am Ende noch einmal. */
export class LessonScreen extends TrainingScreen {
  protected flow: LessonFlow

  constructor(
    app: App,
    private readonly lesson: Lesson,
  ) {
    super(app, lesson.title, '#/')
    const saved = app.store.sessions.lesson
    const resumed = saved?.lessonId === lesson.id ? saved : null
    this.flow = new LessonFlow(app.index, lesson, resumed ?? undefined)
    if (resumed?.attempt) this.attempt = new Attempt(resumed.attempt)
    void this.run()
  }

  protected override async run(): Promise<void> {
    // Steht als Nächstes eine andere Stellung an, erscheint sie sofort und ohne Gleiten.
    if (this.flow.nextIsElsewhere) {
      this.flow.step()
      this.resetBoard()
      this.restoreLastMove()
    }
    await super.run()
  }

  protected override onStep(): void {
    this.setProgress(this.flow.done, 2 * this.flow.tasks.length)
  }

  protected save(attempt: AttemptState | null): void {
    // Nur hineinschauen macht aus einer Lektion noch keine angefangene.
    if (attempt || this.flow.done > 0) this.app.store.saveSession('lesson', this.flow.snapshot(attempt))
  }

  /** Nur das allererste Mal zählt für den Lernplan. Danach regelt ihn das Wiederholen. */
  protected override rate(key: PosKey, outcome: Outcome): void {
    const { chapterId } = this.flow
    if (!this.app.cards.rated(this.app.index.cardId(chapterId, key))) this.app.rate(chapterId, key, outcome)
    else if (outcome === 'again') this.app.soonAgain(chapterId, key)
  }

  protected override onSolved({ hadRed, hintUsed }: Attempt): void {
    if (hadRed || (hintUsed && this.flow.phase === 'play')) this.flow.again()
  }

  /** Vor einem Sprung in eine andere Stellung entscheidet der Spieler, wann es weitergeht. */
  protected override async goOn(): Promise<void> {
    if (!this.flow.nextIsElsewhere) return super.goOn()
    await this.waitForTap()
    await this.run()
  }

  protected onFinished(): void {
    const { phase, missed } = this.flow
    if (!this.flow.nextPhase()) return this.finish()
    this.save(null)
    const card =
      phase === 'teach'
        ? { title: 'Jetzt spielst du allein', text: 'Dieselben Züge, nur ohne Pfeile. Wenn du nicht weiterweißt, tipp auf „Hilfe“.', start: 'Los geht’s' }
        : { title: 'Fast geschafft', text: `${count(missed, 'Zug kommt', 'Züge kommen')} noch einmal, damit alles sitzt.`, start: 'Weiter' }
    this.show({ kicker: '', title: card.title, text: card.text })
    this.setActions(button(card.start, () => void this.run(), { class: 'primary wide' }))
  }

  private finish(): void {
    const { app } = this
    const { index, store } = app
    store.saveSession('lesson', null)
    app.sounds.play('done')
    this.destroy()
    const done = index.lessons.filter((l) => lessonDone(l, app.cards.rated)).length
    const next = nextLesson(index, app.cards.rated, null)
    const plan = this.plan()
    this.element.className = 'screen page'
    this.element.setAttribute('aria-label', 'Lektion geschafft')
    this.element.replaceChildren(
      h(
        'div',
        { class: 'content lesson-end' },
        h('span', { class: 'end-mark' }, icon('check')),
        h('h1', { class: 'end-title', role: 'status' }, 'Lektion geschafft'),
        h('p', { class: 'soft end-count' }, `${done} von ${index.lessons.length} Lektionen`),
        h('h2', {}, 'Das nimmst du mit'),
        h('div', { class: 'group' }, ...this.flow.tasks.map(({ line, ply }) => this.learnedMove(line.chapterId, line.moves, ply))),
        plan && h('h2', {}, 'So geht es in der Partie weiter'),
        plan && h('p', { class: 'reading' }, plainText(plan)),
        next && h('p', { class: 'soft end-next' }, `Als Nächstes: ${next.title} (${next.detail})`),
      ),
      h(
        'div',
        { class: 'actions' },
        button('Fertig', () => app.go('#/')),
        next && button('Nächste Lektion', () => app.go(lessonHash(next)), { class: 'primary' }),
      ),
    )
  }

  /** Endet hier eine ganze Variante, gibt es einen Plan für danach. */
  private plan(): string | null {
    const [line, second] = this.lesson.lines
    if (!line || second) return null
    const moves = line.moves.join(' ')
    return this.app.index.chapter(line.chapterId)?.units.find((u) => u.moves.join(' ') === moves)?.plan.text ?? null
  }

  private learnedMove(chapterId: string, moves: readonly string[], ply: number): HTMLElement {
    const fen = fenAfter(moves.slice(0, ply))
    const played = new Chess(fen).move(moves[ply]!)
    const node = this.app.index.node(chapterId, posKey(fen))
    return h(
      'div',
      { class: 'row learned' },
      h(
        'span',
        {},
        h('strong', {}, sayMove(fen, moves[ply]!)),
        h('span', { class: 'learned-text' }, plainText(sentences(node?.move?.short ?? '')[0] ?? '')),
      ),
      miniBoard(played.after, this.app.index.course.side, [played.from, played.to]),
    )
  }
}
