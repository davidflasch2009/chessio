import { Chess, type Move } from 'chess.js'
import type { Analyzer, EngineLine } from './analysis'
import { uciToSan } from './chess'
import type { Reply } from './course'
import { pickWeighted, type Rng } from './random'
import { win } from './score'
import { captureGain } from './tactics'

export type BotLevel = 'leicht' | 'mittel' | 'schwer'

export interface BotSettings {
  label: string
  depth: number
  multiPv: number
  /** Streuung des Softmax in Prozentpunkten Gewinnchance. Größer heißt schwächer. */
  spread: number
  /** Chance auf einen zufälligen legalen Zug. */
  random: number
}

export const BOT_LEVELS: Record<BotLevel, BotSettings> = {
  leicht: { label: 'Leicht', depth: 4, multiPv: 8, spread: 10, random: 0.12 },
  mittel: { label: 'Mittel', depth: 8, multiPv: 5, spread: 4, random: 0.04 },
  schwer: { label: 'Schwer', depth: 12, multiPv: 3, spread: 1.2, random: 0 },
}

/** So oft schlägt der Bot eine hängende Figur, wenn eigentlich ein Zufallszug dran wäre. */
export const RECAPTURE_CHANCE = 0.8

export const BOT_DELAY_MS = { min: 500, max: 1500 } as const

/** Zug aus den Eröffnungsdaten, gewichtet nach echter Häufigkeit. */
export function pickBookMove(replies: readonly Reply[], rng: Rng): Reply | undefined {
  return pickWeighted(replies, (r) => r.share, rng)
}

function mateInOne(fen: string): Move | undefined {
  const chess = new Chess(fen)
  return chess.moves({ verbose: true }).find((m) => m.san.endsWith('#'))
}

/** Schlagzug mit dem größten Gewinn, falls gerade eine Figur hängt. */
function bestCapture(fen: string): Move | undefined {
  const chess = new Chess(fen)
  let best: { move: Move; gain: number } | undefined
  for (const move of chess.moves({ verbose: true })) {
    if (!move.captured) continue
    const gain = captureGain(chess, move.to)
    if (gain >= 1 && (!best || gain > best.gain)) best = { move, gain }
  }
  return best?.move
}

/** Zufällig, aber ohne ein eigenes Matt in 1 auszulassen und meistens mit Zurückschlagen. */
export function pickRandomMove(fen: string, rng: Rng): Move | undefined {
  const mate = mateInOne(fen)
  if (mate) return mate
  const capture = bestCapture(fen)
  if (capture && rng() < RECAPTURE_CHANCE) return capture
  const moves = new Chess(fen).moves({ verbose: true })
  return moves[Math.floor(rng() * moves.length)]
}

export function pickEngineMove(lines: readonly EngineLine[], spread: number, rng: Rng): EngineLine | undefined {
  const best = lines[0]
  if (!best) return undefined
  const top = win(best.score)
  return pickWeighted(lines, (l) => Math.exp(-Math.max(0, top - win(l.score)) / spread), rng)
}

/** Wählt den nächsten Zug des Bots als SAN. */
export async function chooseBotMove(
  fen: string,
  level: BotLevel,
  analyzer: Analyzer,
  rng: Rng,
): Promise<string | null> {
  const settings = BOT_LEVELS[level]
  if (new Chess(fen).isGameOver()) return null
  if (rng() < settings.random) return pickRandomMove(fen, rng)?.san ?? null
  const mate = mateInOne(fen)
  if (mate) return mate.san
  const { lines } = await analyzer.analyse(fen, { depth: settings.depth, multiPv: settings.multiPv })
  const line = pickEngineMove(lines, settings.spread, rng)
  const san = line ? uciToSan(fen, line.uci) : null
  return san ?? pickRandomMove(fen, rng)?.san ?? null
}

export function botDelay(rng: Rng): number {
  return BOT_DELAY_MS.min + rng() * (BOT_DELAY_MS.max - BOT_DELAY_MS.min)
}

