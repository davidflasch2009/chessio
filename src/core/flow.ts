import { Chess } from 'chess.js'
import { posKey, sideToMove, START_FEN, type PosKey, type Side } from './chess'
import type { Chapter, CourseIndex, CourseNode, Reply, Unit } from './course'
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
  abstract readonly mode: 'unit' | 'review' | 'mixed'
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

  get chapter(): Chapter | undefined {
    return this.index.chapter(this.chapterId)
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

export type UnitPart = 'learn' | 'play'

export interface UnitSnapshot {
  unitId: string
  part: UnitPart
  position: number
  /** Bis hierhin laufen die Züge von selbst. */
  autoUntil: number
  /** Teil B bisher ohne Rot und ohne Hinweis. */
  clean: boolean
  attempt: AttemptState | null
}

export class UnitFlow extends Flow {
  readonly mode = 'unit'
  readonly unit: Unit
  readonly part: UnitPart
  readonly autoUntil: number

  constructor(index: CourseIndex, snapshot: UnitSnapshot) {
    const found = index.unit(snapshot.unitId)
    if (!found) throw new Error(`Einheit ${snapshot.unitId} gibt es nicht`)
    super(index, found.chapter.id)
    this.unit = found.unit
    this.part = snapshot.part
    this.autoUntil = snapshot.autoUntil
    for (const san of found.unit.moves.slice(0, snapshot.position)) this.push(san)
  }

  step(): FlowStep {
    const position = this.played.length
    const san = this.unit.moves[position]
    if (!san) return { kind: 'finished' }
    const fast = position < this.autoUntil
    if (!this.myTurn || fast) return { kind: 'auto', san, fast }
    if (this.part === 'play') return this.ask()
    const node = this.index.node(this.chapterId, this.key)!
    return { kind: 'teach', san, node, cardId: this.index.cardId(this.chapterId, this.key) }
  }
}

/** Beginn einer Einheit: Teil A ab der ersten neuen Stellung, sonst gleich Teil B. */
export function startUnit(
  index: CourseIndex,
  unitId: string,
  cards: { has(id: string): boolean; rated(id: string): boolean },
  options: { skipLearning?: boolean } = {},
): UnitSnapshot {
  const { unit, chapter } = index.unit(unitId)!
  const chess = new Chess(START_FEN)
  let firstNew = -1
  unit.moves.forEach((san, i) => {
    const key = posKey(chess.fen())
    const own = sideToMove(key) === index.course.side
    if (firstNew < 0 && own && !cards.has(index.cardId(chapter.id, key))) firstNew = i
    chess.move(san)
  })
  const learn = firstNew >= 0 && !options.skipLearning
  return {
    unitId,
    part: learn ? 'learn' : 'play',
    position: 0,
    autoUntil: learn ? firstNew : playStart(index, cards),
    clean: true,
    attempt: null,
  }
}

/** Teil B beginnt nach den Anfangszügen, sobald diese einmal selbst gespielt wurden. */
export function playStart(index: CourseIndex, cards: { rated(id: string): boolean }): number {
  const known = index.startKeys
    .filter((key) => index.course.startNodes[key]?.move)
    .every((key) => cards.rated(index.cardId('', key)))
  return known ? index.course.startMoves.length : 0
}

/** Hat der Spieler schon etwas getan? Der automatisch gespielte Weg allein zählt nicht. */
export function hasOwnMove(snapshot: UnitSnapshot, side: Side): boolean {
  if (snapshot.attempt) return true
  const own = side === 'white' ? 0 : 1
  const first = snapshot.autoUntil + (snapshot.autoUntil % 2 === own ? 0 : 1)
  return snapshot.position > first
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
