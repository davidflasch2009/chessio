import type { Side } from './chess'

/** Bewertung aus Sicht der Seite, die am Zug ist, so wie Stockfish sie liefert. */
export type Score = { cp: number } | { mate: number }

export const BLUE_MAX_LOSS = 6

/** Gewinnchance in Prozent (Abschnitt 4.1 im Bauplan). Matt zählt als 100 oder 0. */
export function win(score: Score): number {
  // mate 0 heißt: Die Seite am Zug ist matt.
  if ('mate' in score) return score.mate > 0 ? 100 : 0
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * score.cp)) - 1)
}

export function negate(score: Score): Score {
  if ('mate' in score) return { mate: score.mate === 0 ? 1 : -score.mate }
  return { cp: -score.cp }
}

export function forSide(score: Score, toMove: Side, side: Side): Score {
  return toMove === side ? score : negate(score)
}

export function loss(best: Score, played: Score): number {
  return Math.max(0, win(best) - win(played))
}

export function isBlue(lossPoints: number): boolean {
  return lossPoints <= BLUE_MAX_LOSS
}

export function scoreText(score: Score): string {
  if ('mate' in score) return `Matt in ${Math.abs(score.mate)}`
  const pawns = score.cp / 100
  return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(1)}`
}
