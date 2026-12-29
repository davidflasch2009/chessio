import { Chess } from 'chess.js'
import { posKey, sideToMove, START_FEN, type PosKey } from './chess'
import type { CourseIndex, CourseNode, Lesson, LessonLine, Reply } from './course'
import type { AttemptState } from './learning'
import { pickWeighted, type Rng } from './random'

/** Was als Nächstes am Brett passiert. */
export type FlowStep =
  | { kind: 'auto'; san: string; fast: boolean }
  | { kind: 'teach'; san: string; node: CourseNode; cardId: string }
  | { kind: 'ask'; node: CourseNode; cardId: string }
  | { kind: 'finished' }

/** Gemeinsame Grundlage: eine Zugfolge ab Zug 1 mit aktueller Stellung. */
export abstract class Flow {
  abstract readonly mode: 'lesson' | 'review' | 'mixed'
  protected readonly chess = new Chess(START_FEN)
  protected played: string[] = []

  constructor(
    protected readonly index: CourseIndex,
    public chapterId: string,
  ) {}

  /** Nächster Schritt. Mehrfacher Aufruf ohne `advance` liefert immer dasselbe. */
  abstract step(): FlowStep

  /** Spielt den Zug des aktuellen Schritts. */
  advance(): void {
    const step = this.step()
    if (step.kind === 'finished') return
    this.push(step.kind === 'ask' ? step.node.move!.san : step.san)
  }

  get fen(): string {
    return this.chess.fen()
  }

  get key(): PosKey {
    return posKey(this.chess.fen())
  }

  get moves(): readonly string[] {
    return this.played
  }

  protected get myTurn(): boolean {
    return sideToMove(this.key) === this.index.course.side
  }

  protected push(san: string): void {
    this.chess.move(san)
    this.played.push(san)
  }

  protected ask(): FlowStep {
    const node = this.index.node(this.chapterId, this.key)
    if (!node?.move) return { kind: 'finished' }
    return { kind: 'ask', node, cardId: this.index.cardId(this.chapterId, this.key) }
  }
}

/** Erst zeigen, dann selbst spielen, dann alles noch einmal, was nicht geklappt hat. */
export type LessonPhase = 'teach' | 'play' | 'redo'

export interface LessonSnapshot {
  lessonId: string
  phase: LessonPhase
  /** Nummern der Züge, die in dieser Runde noch kommen. Der erste ist gerade dran. */
  todo: number[]
  /** Züge, die danach noch einmal kommen. */
  redo: number[]
  attempt: AttemptState | null
}

/** Eine Lektion: höchstens drei neue Züge, jeder zuerst gezeigt und dann selbst gespielt. */
export class LessonFlow extends Flow {
  readonly mode = 'lesson'
  readonly tasks: readonly { line: LessonLine; ply: number }[]
  phase: LessonPhase
  private todo: number[]
  private redo: number[]

  constructor(
    index: CourseIndex,
    readonly lesson: Lesson,
    snapshot?: LessonSnapshot,
  ) {
    super(index, lesson.lines[0]!.chapterId)
    this.tasks = lesson.lines.flatMap((line) => line.cards.map((_, i) => ({ line, ply: line.from + 2 * i })))
    const known = (list: number[]) => list.filter((n) => n in this.tasks)
    this.phase = snapshot?.phase ?? 'teach'
    this.todo = snapshot ? known(snapshot.todo) : this.all()
    this.redo = known(snapshot?.redo ?? [])
  }

  step(): FlowStep {
    const task = this.tasks[this.todo[0] ?? -1]
    if (!task) return { kind: 'finished' }
    if (this.nextIsElsewhere) this.place(task.line, task.ply)
    if (this.played.length < task.ply) return { kind: 'auto', san: task.line.moves[this.played.length]!, fast: false }
    const ask = this.ask()
    return this.phase === 'teach' && ask.kind === 'ask' ? { ...ask, kind: 'teach', san: ask.node.move!.san } : ask
  }

  override advance(): void {
    const own = this.step().kind !== 'auto'
    super.advance()
    if (own) this.todo.shift()
  }

  /** Geht es mit einer anderen Stellung weiter als der auf dem Brett? */
  get nextIsElsewhere(): boolean {
    const task = this.tasks[this.todo[0] ?? -1]
    if (!task) return false
    const { line, ply } = task
    const fits = this.played.length === ply || this.played.length === ply - 1
    return !fits || this.played.some((san, i) => line.moves[i] !== san)
  }

  /** Der aktuelle Zug kommt am Ende noch einmal. */
  again(): void {
    const task = this.todo[0]
    if (task !== undefined && !this.redo.includes(task)) this.redo.push(task)
  }

  /** So viele Züge kommen noch einmal, wenn diese Runde zu Ende ist. */
  get missed(): number {
    return this.redo.length
  }

  /** Beginnt die nächste Runde. Gibt false zurück, wenn die Lektion geschafft ist. */
  nextPhase(): boolean {
    if (this.phase === 'teach') {
      this.phase = 'play'
      this.todo = this.all()
      return true
    }
    if (!this.redo.length) return false
    this.phase = 'redo'
    this.todo = this.redo
    this.redo = []
    return true
  }

  /** Erledigte Schritte. Jeder Zug zählt zweimal: gezeigt und selbst richtig gespielt. */
  get done(): number {
    const count = this.tasks.length
    return this.phase === 'teach' ? count - this.todo.length : 2 * count - this.todo.length - this.redo.length
  }

  snapshot(attempt: AttemptState | null): LessonSnapshot {
    return { lessonId: this.lesson.id, phase: this.phase, todo: [...this.todo], redo: [...this.redo], attempt }
  }

  private all(): number[] {
    return this.tasks.map((_, i) => i)
  }

  /** Stellt die Stellung vor den letzten Zug des Gegners. Nur der wird noch gezeigt. */
  private place(line: LessonLine, ply: number): void {
    this.chess.reset()
    this.played = []
    this.chapterId = line.chapterId
    for (const san of line.moves.slice(0, Math.max(0, ply - 1))) this.push(san)
  }
}

export interface ReviewSnapshot {
  /** Karte, die gerade dran ist. Null, wenn die letzte schon beantwortet ist. */
  current: string | null
  position: number
  /** Rot beantwortete Karten mit der Zahl der Stellungen, die vorher noch kommen. */
  redo: { cardId: string; wait: number }[]
  done: number
  attempt: AttemptState | null
}

/** So viele andere Stellungen liegen mindestens zwischen Rot und dem nächsten Versuch. */
export const REDO_GAP = 3

/** Reihenfolge beim Wiederholen: fällige Karten, dazwischen die mit Rot beantworteten. */
export class ReviewQueue {
  redo: { cardId: string; wait: number }[]
  done: number

  /** `exists` sortiert Karten aus, die es nach einem Kurs-Update nicht mehr gibt. */
  constructor(snapshot?: Pick<ReviewSnapshot, 'redo' | 'done'>, exists: (cardId: string) => boolean = () => true) {
    this.redo = snapshot?.redo.filter((r) => exists(r.cardId)).map((r) => ({ ...r })) ?? []
    this.done = snapshot?.done ?? 0
  }

  /**
   * Nächste Karte. `due` sind fällige, `upcoming` die übrigen gelernten Karten nach Fälligkeit.
   * Aus `upcoming` wird nur aufgefüllt, solange noch eine rote Karte auf ihren Abstand wartet.
   */
  next(due: readonly string[], upcoming: readonly string[]): string | null {
    const ready = this.redo.find((r) => r.wait <= 0)
    if (ready) return ready.cardId
    const waiting = new Set(this.redo.map((r) => r.cardId))
    const fresh = due.find((id) => !waiting.has(id))
    if (fresh) return fresh
    if (!this.redo.length) return null
    // Ohne genug andere Stellungen kommt die rote Karte trotzdem noch einmal.
    return upcoming.find((id) => !waiting.has(id)) ?? this.redo[0]!.cardId
  }

  finish(cardId: string, red: boolean): void {
    this.done++
    this.redo = this.redo.filter((r) => r.cardId !== cardId).map((r) => ({ ...r, wait: r.wait - 1 }))
    if (red) this.redo.push({ cardId, wait: REDO_GAP })
  }
}

/** Der Weg zu einer einzelnen Stellung läuft ab, dann ist der Spieler dran. */
export class ReviewFlow extends Flow {
  readonly mode = 'review'
  private readonly path: string[]
  private answered = false

  constructor(
    index: CourseIndex,
    chapterId: string,
    readonly target: PosKey,
    position = 0,
  ) {
    super(index, chapterId)
    const path = index.pathTo(chapterId, target)
    if (!path) throw new Error(`Kein Weg zu ${target}`)
    this.path = path
    for (const san of path.slice(0, position)) this.push(san)
  }

  step(): FlowStep {
    if (this.answered) return { kind: 'finished' }
    const san = this.path[this.played.length]
    return san ? { kind: 'auto', san, fast: true } : this.ask()
  }

  override advance(): void {
    const asked = this.step().kind === 'ask'
    super.advance()
    if (asked) this.answered = true
  }
}

export interface MixedSnapshot {
  chapterId: string
  moves: string[]
  pending: string | null
  attempt: AttemptState | null
  lines: number
}

/** Zufällige Varianten aus dem Gelernten, gewichtet nach den echten Anteilen. */
export class MixedFlow extends Flow {
  readonly mode = 'mixed'
  private pending: string | null = null

  constructor(
    index: CourseIndex,
    /** Kapitel, aus denen gespielt wird. */
    private readonly chapterIds: readonly string[],
    /** Ist die Stellung in diesem Kapitel schon gelernt? */
    private readonly learned: (cardId: string) => boolean,
    private readonly rng: Rng,
    snapshot?: MixedSnapshot,
  ) {
    super(index, snapshot?.chapterId ?? '')
    for (const san of snapshot?.moves ?? index.course.startMoves) this.push(san)
    this.pending = snapshot?.pending ?? null
  }

  step(): FlowStep {
    if (this.myTurn) return this.ask()
    this.pending ??= this.choose()
    return this.pending ? { kind: 'auto', san: this.pending, fast: false } : { kind: 'finished' }
  }

  override advance(): void {
    super.advance()
    this.pending = null
  }

  snapshot(): Pick<MixedSnapshot, 'chapterId' | 'moves' | 'pending'> {
    return { chapterId: this.chapterId, moves: [...this.played], pending: this.pending }
  }

  private options(chapterId: string): Reply[] {
    const replies = this.index.chapter(chapterId)?.nodes[this.key]?.replies ?? []
    return replies.filter((reply) => {
      const chess = new Chess(this.fen)
      chess.move(reply.san)
      return this.learned(this.index.cardId(chapterId, posKey(chess.fen())))
    })
  }

  private choose(): string | null {
    if (this.chapterId) return pickWeighted(this.options(this.chapterId), (r) => r.share, this.rng)?.san ?? null
    // Nach den Anfangszügen: Deckt sich ein Zug in mehreren Kapiteln, teilen sie sich seinen Anteil.
    const all = this.chapterIds.flatMap((id) => this.options(id).map((reply) => ({ id, reply })))
    const count = (san: string) => all.filter((o) => o.reply.san === san).length
    const choice = pickWeighted(all, (o) => o.reply.share / count(o.reply.san), this.rng)
    if (!choice) return null
    this.chapterId = choice.id
    return choice.reply.san
  }
}
