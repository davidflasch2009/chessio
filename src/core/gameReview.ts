import { Chess } from 'chess.js'
import type { Analyzer } from './analysis'
import { moveToUci, sideToMove, posKey, START_FEN, uciLineToSan, uciToSan, type Side } from './chess'
import { win } from './score'

export interface GameMistake {
  ply: number
  /** Stellung vor dem Fehler. */
  fen: string
  played: string
  better: string
  loss: number
  /** Fortsetzung nach dem Fehler, beginnt mit dem gespielten Zug (SAN). */
  playedLine: string[]
  /** Bessere Fortsetzung, beginnt mit dem besseren Zug (SAN). */
  betterLine: string[]
}

export const MISTAKE_LOSS = 15
export const MAX_MISTAKES = 3
const LIMITS = { depth: 14, movetime: 800 } as const
const LINE_LENGTH = 6

/** Sucht die gröbsten eigenen Fehler einer Partie, in Spielreihenfolge. */
export async function findMistakes(
  sans: readonly string[],
  side: Side,
  analyzer: Analyzer,
  options: {
    startFen?: string
    /** Halbzüge, die nicht geprüft werden müssen, etwa richtige Kurszüge. */
    skip?: ReadonlySet<number>
    onProgress?: (done: number, total: number) => void
    cancelled?: () => boolean
  } = {},
): Promise<GameMistake[]> {
  const chess = new Chess(options.startFen ?? START_FEN)
  const todo: { ply: number; fen: string; san: string; uci: string }[] = []
  sans.forEach((san, ply) => {
    const fen = chess.fen()
    const move = chess.move(san)
    if (sideToMove(posKey(fen)) === side && !options.skip?.has(ply)) {
      todo.push({ ply, fen, san: move.san, uci: moveToUci(move) })
    }
  })
  const found: GameMistake[] = []
  for (const [done, item] of todo.entries()) {
    if (options.cancelled?.()) break
    options.onProgress?.(done, todo.length)
    const first = await analyzer.analyse(item.fen, { ...LIMITS, multiPv: 1 })
    const best = first.lines[0]
    if (!best || best.uci === item.uci) continue
    const { lines } = await analyzer.analyse(item.fen, {
      ...LIMITS,
      multiPv: 2,
      searchMoves: [best.uci, item.uci],
    })
    const played = lines.find((l) => l.uci === item.uci)
    const top = lines[0]
    if (!played || !top || top === played) continue
    const loss = win(top.score) - win(played.score)
    if (loss < MISTAKE_LOSS) continue
    found.push({
      ply: item.ply,
      fen: item.fen,
      played: item.san,
      better: uciToSan(item.fen, top.uci) ?? '',
      loss,
      playedLine: uciLineToSan(item.fen, played.pv.slice(0, LINE_LENGTH)),
      betterLine: uciLineToSan(item.fen, top.pv.slice(0, LINE_LENGTH)),
    })
  }
  options.onProgress?.(todo.length, todo.length)
  return found
    .sort((a, b) => b.loss - a.loss)
    .slice(0, MAX_MISTAKES)
    .sort((a, b) => a.ply - b.ply)
}
