import { Chess } from 'chess.js'
import type { Analyzer, EngineLine, SearchLimits, SearchResult } from '../../src/core/analysis'
import { posKey, START_FEN, type Side } from '../../src/core/chess'
import { CourseIndex, type Course, type CourseMove, type CourseNode } from '../../src/core/course'
import { buildStages } from '../../src/core/path'
import courseData from '../../src/course.json'

export const course = courseData as unknown as Course
export const index = new CourseIndex(course)

/** Ersatz für die Engine: liefert vorbereitete Bewertungen und zählt die Aufrufe. */
export class FakeAnalyzer implements Analyzer {
  calls: { fen: string; limits: SearchLimits }[] = []
  constructor(private readonly answer: (fen: string, limits: SearchLimits) => EngineLine[] | Error) {}
  async analyse(fen: string, limits: SearchLimits): Promise<SearchResult> {
    this.calls.push({ fen, limits })
    const lines = this.answer(fen, limits)
    if (lines instanceof Error) throw lines
    return { lines, depth: limits.depth }
  }
}

export function fenAfter(sans: string): string {
  const chess = new Chess()
  for (const san of sans.split(' ').filter(Boolean)) chess.move(san)
  return chess.fen()
}

const move = (fen: string, san: string): CourseMove => {
  const m = new Chess(fen).move(san)
  return {
    san: m.san,
    uci: m.from + m.to,
    short: `Text zu ${san}.`,
    more: 'Mehr. Dazu.',
    arrows: [{ from: m.from, to: m.to }],
    squares: [],
    claims: [],
    known: {},
    best: m.from + m.to,
  }
}

/** Baut einen winzigen Kurs aus Varianten. Eigene Züge erklären sich selbst, Antworten bekommen gleiche Anteile. */
export function miniCourse(side: Side, startMoves: string[], lines: string[][]): Course {
  const own = side === 'white' ? 'w' : 'b'
  const nodes: Record<string, CourseNode> = {}
  const startNodes: Record<string, CourseNode> = {}
  const add = (target: Record<string, CourseNode>, fen: string, san: string) => {
    const key = posKey(fen)
    if (fen.split(' ')[1] === own) target[key] = { key, move: move(fen, san) }
    else {
      const node = (target[key] ??= { key, replies: [] })
      if (!node.replies!.some((r) => r.san === san)) node.replies!.push({ san, share: 0.5, games: 100 })
    }
  }
  for (const line of lines) {
    const chess = new Chess(START_FEN)
    ;[...startMoves, ...line].forEach((san, i) => {
      add(i < startMoves.length ? startNodes : nodes, chess.fen(), san)
      chess.move(san)
    })
  }
  const course = {
    id: 'mini',
    side,
    startMoves,
    startNodes,
    chapters: [
      {
        id: 'k1',
        title: 'Kapitel',
        intro: 'Text',
        bonus: false,
        nodes,
        units: lines.map((line, i) => ({
          id: `k1:${line.join(' ')}`,
          title: `Einheit ${i + 1}`,
          moves: [...startMoves, ...line],
          plan: { text: 'Plan', arrows: [] },
          reach: 1 / (i + 1),
        })),
      },
    ],
  }
  return { ...course, stages: buildStages(course) }
}
