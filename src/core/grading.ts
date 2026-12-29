import { Chess } from 'chess.js'
import type { Analyzer, EngineLine } from './analysis'
import { moveToUci, posKey, tryMove, type Side } from './chess'
import type { CourseNode } from './course'
import { explainMistake, type Arrow } from './explain'
import { isBlue, win } from './score'

export type MoveColor = 'green' | 'blue' | 'red' | 'unknown'

export interface Refutation {
  text: string
  arrows: Arrow[]
  /** Bestrafung als SAN. */
  reply: string | null
  /** Bis zu 4 weitere Halbzüge (SAN), die den Erfolg zeigen. */
  more: string[]
}

export interface Grade {
  color: MoveColor
  loss: number | null
  refutation?: Refutation
}

/** Zwischenspeicher für Bewertungen pro Stellung und Zug. */
export interface GradeCache {
  get(id: string): Grade | undefined
  set(id: string, grade: Grade): void
}

export const GRADING_LIMITS = { depth: 16, movetime: 1500 } as const

export const gradeId = (fen: string, uci: string) => `${posKey(fen)}|${uci}`

/** SAN ohne Schach- und Mattzeichen, zum Vergleichen. */
export const bareSan = (san: string) => san.replace(/[+#?!]+$/, '')

/**
 * Bewertet einen Zug nach Abschnitt 4: Grün ist nur der Kurszug, Blau verliert höchstens
 * 6 Prozentpunkte, alles andere ist Rot. Ohne Engine gibt es `unknown`, nie geraten.
 */
export async function gradeMove(
  fen: string,
  side: Side,
  san: string,
  node: CourseNode | undefined,
  analyzer: Analyzer,
  cache?: GradeCache,
): Promise<Grade> {
  const move = tryMove(new Chess(fen), san)
  if (!move) throw new Error(`Illegaler Zug ${san}`)
  const course = node?.move
  if (course && bareSan(course.san) === bareSan(move.san)) return { color: 'green', loss: 0 }

  const known = course?.known[move.san]
  if (known !== undefined && isBlue(known)) return { color: 'blue', loss: known }
  const mistake = course?.mistakes?.find((m) => m.san === move.san)
  if (known !== undefined && mistake) {
    const line = sanLine(fen, [moveToUci(move), ...mistake.line])
    return {
      color: 'red',
      loss: known,
      refutation: {
        text: mistake.text,
        arrows: mistake.arrows,
        reply: line[1] ?? null,
        more: line.slice(2, 6),
      },
    }
  }

  const uci = moveToUci(move)
  const id = gradeId(fen, uci)
  const cached = cache?.get(id)
  // Steht der Verlust schon in den Kursdaten, entscheidet er. Die Engine liefert dann nur die Begründung.
  if (cached && (known === undefined || cached.color === 'red')) return cached
  const unsure: Grade = known === undefined ? { color: 'unknown', loss: null } : { color: 'red', loss: known }
  try {
    const pair = await comparePair(fen, uci, course?.best, analyzer)
    if (!pair) return unsure
    const lossPoints = known ?? Math.max(0, win(pair.best.score) - win(pair.played.score))
    const grade: Grade = isBlue(lossPoints)
      ? { color: 'blue', loss: lossPoints }
      : { color: 'red', loss: lossPoints, refutation: buildRefutation(fen, side, pair.played, pair.best) }
    cache?.set(id, grade)
    return grade
  } catch {
    return unsure
  }
}

/** Bewertet gespielten und besten Zug in derselben Suche. */
export async function comparePair(
  fen: string,
  uci: string,
  bestUci: string | undefined,
  analyzer: Analyzer,
): Promise<{ played: EngineLine; best: EngineLine } | null> {
  let best = bestUci
  if (!best) {
    const first = await analyzer.analyse(fen, { ...GRADING_LIMITS, multiPv: 1 })
    best = first.lines[0]?.uci
    if (!best) return null
    if (best === uci) return { played: first.lines[0]!, best: first.lines[0]! }
  }
  const { lines } = await analyzer.analyse(fen, { ...GRADING_LIMITS, multiPv: 2, searchMoves: [best, uci] })
  const played = lines.find((l) => l.uci === uci)
  const top = lines[0]
  return played && top ? { played, best: top } : null
}

export function buildRefutation(fen: string, side: Side, played: EngineLine, best: EngineLine): Refutation {
  const punishment = explainMistake(fen, side, played, best)
  const line = sanLine(fen, played.pv)
  return {
    text: punishment.text,
    arrows: punishment.arrows,
    reply: line[1] ?? null,
    more: line.slice(2, 2 + punishment.more),
  }
}

function sanLine(fen: string, ucis: string[]): string[] {
  const chess = new Chess(fen)
  const sans: string[] = []
  for (const uci of ucis) {
    const move = tryMove(chess, { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.slice(4) || 'q' })
    if (!move) break
    sans.push(move.san)
  }
  return sans
}
