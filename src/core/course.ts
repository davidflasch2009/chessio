import { Chess } from 'chess.js'
import { posKey, START_FEN, type PosKey, type Side } from './chess'
import type { Arrow } from './explain'

export interface Course {
  id: string
  side: Side
  startMoves: string[]
  /** Erklärte Stellungen vor dem ersten Kapitel (1.e4, 2.Nf3, 3.Bc4). Gelten für alle Kapitel. */
  startNodes: Record<PosKey, CourseNode>
  chapters: Chapter[]
  /** Der Lernweg: alle eigenen Züge in kleinen Lektionen, das Wichtigste zuerst. */
  stages: Stage[]
}

export interface Stage {
  id: string
  /** Überschrift, unter der die Stufe steht. */
  part: string
  title: string
  lessons: Lesson[]
}

/** Kleine Lektion mit höchstens drei neuen Zügen. */
export interface Lesson {
  id: string
  title: string
  detail: string
  lines: LessonLine[]
}

/** Eine Zugfolge ab Zug 1. Alle eigenen Züge ab Halbzug `from` sind neu. */
export interface LessonLine {
  chapterId: string
  moves: string[]
  from: number
  /** Karten der neuen Züge, in Reihenfolge. */
  cards: string[]
}

export interface Chapter {
  id: string
  title: string
  intro: string
  bonus: boolean
  units: Unit[]
  nodes: Record<PosKey, CourseNode>
}

export interface CourseNode {
  key: PosKey
  move?: CourseMove
  replies?: Reply[]
}

export interface Reply {
  san: string
  share: number
  games: number
}

export interface CourseMove {
  san: string
  uci: string
  short: string
  more: string
  arrows: Arrow[]
  squares: string[]
  claims: Claim[]
  mistakes?: Mistake[]
  /** Bereits mit Tiefe 18 bis 20 bewertete Züge: Verlust in Prozentpunkten. */
  known: Record<string, number>
  /** Bester Zug laut Stockfish (UCI), Vergleichszug für die Bewertung. */
  best: string
}

export interface Mistake {
  san: string
  text: string
  arrows: Arrow[]
  /** Bestrafung und weitere Züge (UCI), aus der Kursberechnung. */
  line: string[]
}

export interface Plan {
  text: string
  arrows: Arrow[]
}

export interface Unit {
  id: string
  title: string
  /** Alle Züge ab Zug 1. */
  moves: string[]
  plan: Plan
  reach: number
}

/** Prüfbare Aussage. `on` nennt die Stellung: Züge ab der Stellung vor dem Kurszug, `--` heißt aussetzen. */
export interface Claim {
  type: ClaimType
  args: string[]
  on: string[]
}

export const CLAIM_TYPES = [
  'attacks',
  'defends',
  'pins',
  'forks',
  'check',
  'mate',
  'winsMaterial',
  'threatens',
  'develops',
  'castles',
  'opensLine',
] as const
export type ClaimType = (typeof CLAIM_TYPES)[number]

/** Kapitelname der gemeinsamen Anfangsstellungen in Kartenschlüsseln. */
export const START_CHAPTER = 'start'

/** Schneller Zugriff auf den Kurs. */
export class CourseIndex {
  /** Stellungsschlüssel der Anfangszüge, in Reihenfolge. */
  readonly startKeys: PosKey[]
  /** Stellung nach den Anfangszügen. */
  readonly rootKey: PosKey
  readonly rootFen: string
  private readonly chapterById: Map<string, Chapter>
  private readonly unitById = new Map<string, { chapter: Chapter; unit: Unit }>()
  private readonly lessonById: Map<string, Lesson>
  private readonly pathsByChapter = new Map<string, Map<PosKey, string[]>>()

  constructor(readonly course: Course) {
    const chess = new Chess(START_FEN)
    this.startKeys = [posKey(chess.fen())]
    for (const san of course.startMoves) {
      chess.move(san)
      this.startKeys.push(posKey(chess.fen()))
    }
    this.rootFen = chess.fen()
    this.rootKey = this.startKeys.pop()!
    this.chapterById = new Map(course.chapters.map((c) => [c.id, c]))
    for (const chapter of course.chapters) {
      for (const unit of chapter.units) this.unitById.set(unit.id, { chapter, unit })
    }
    this.lessonById = new Map(course.stages.flatMap((s) => s.lessons).map((l) => [l.id, l]))
  }

  chapter(id: string): Chapter | undefined {
    return this.chapterById.get(id)
  }

  /** Alle Lektionen in der Reihenfolge des Lernwegs. */
  get lessons(): Lesson[] {
    return [...this.lessonById.values()]
  }

  lesson(id: string): Lesson | undefined {
    return this.lessonById.get(id)
  }

  unit(id: string): { chapter: Chapter; unit: Unit } | undefined {
    return this.unitById.get(id)
  }

  node(chapterId: string, key: PosKey): CourseNode | undefined {
    return this.course.startNodes[key] ?? this.chapterById.get(chapterId)?.nodes[key]
  }

  /** Eine Karte pro Kapitel und Stellung. Die Anfangszüge teilen sich alle Kapitel. */
  cardId(chapterId: string, key: PosKey): string {
    return `${this.course.startNodes[key] ? START_CHAPTER : chapterId}|${key}`
  }

  /** Kapitel, in denen eine Stellung einen Kurszug hat. Hauptkapitel zuerst. */
  chaptersWith(key: PosKey): Chapter[] {
    return this.course.chapters
      .filter((c) => c.nodes[key]?.move)
      .sort((a, b) => Number(a.bonus) - Number(b.bonus))
  }

  /** Weg zu einer Stellung, aus der häufigsten Einheit, in der sie vorkommt. */
  pathTo(chapterId: string, key: PosKey): string[] | null {
    const start = this.startKeys.indexOf(key)
    if (start >= 0) return this.course.startMoves.slice(0, start)
    return this.paths(chapterId).get(key) ?? null
  }

  /** Alle Wege eines Kapitels, einmal berechnet. Gleiche Zuganfänge werden nur einmal gespielt. */
  private paths(chapterId: string): Map<PosKey, string[]> {
    const known = this.pathsByChapter.get(chapterId)
    if (known) return known
    const paths = new Map<PosKey, string[]>()
    const chess = new Chess(START_FEN)
    let played: string[] = []
    for (const { moves } of this.chapterById.get(chapterId)?.units ?? []) {
      let shared = 0
      while (shared < played.length && played[shared] === moves[shared]) shared++
      for (let i = played.length; i > shared; i--) chess.undo()
      for (let i = shared; i < moves.length; i++) {
        chess.move(moves[i]!)
        const key = posKey(chess.fen())
        if (!paths.has(key)) paths.set(key, moves.slice(0, i + 1))
      }
      played = moves
    }
    this.pathsByChapter.set(chapterId, paths)
    return paths
  }
}
