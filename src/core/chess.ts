import { Chess, type Move } from 'chess.js'

/** Die ersten vier FEN-Felder. Zwei Zugfolgen zur selben Stellung haben denselben Schlüssel. */
export type PosKey = string
export type Side = 'white' | 'black'

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

export function posKey(fen: string): PosKey {
  return fen.split(' ').slice(0, 4).join(' ')
}

/** Macht aus einem Stellungsschlüssel wieder eine vollständige FEN. */
export function keyToFen(key: PosKey, fullmove = 1): string {
  return `${key} 0 ${fullmove}`
}

export function sideToMove(key: PosKey): Side {
  return key.split(' ')[1] === 'b' ? 'black' : 'white'
}

export function other(side: Side): Side {
  return side === 'white' ? 'black' : 'white'
}

export function tryMove(
  chess: Chess,
  move: string | { from: string; to: string; promotion?: string },
): Move | null {
  try {
    return chess.move(move)
  } catch {
    return null
  }
}

export function uciToParts(uci: string): { from: string; to: string; promotion?: string } {
  const promotion = uci.slice(4, 5)
  return promotion
    ? { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion }
    : { from: uci.slice(0, 2), to: uci.slice(2, 4) }
}

export function moveToUci(move: Pick<Move, 'from' | 'to' | 'promotion'>): string {
  return move.from + move.to + (move.promotion ?? '')
}

export function uciToSan(fen: string, uci: string): string | null {
  const chess = new Chess(fen)
  return tryMove(chess, uciToParts(uci))?.san ?? null
}

export function uciLineToSan(fen: string, line: string[]): string[] {
  const chess = new Chess(fen)
  const result: string[] = []
  for (const uci of line) {
    const move = tryMove(chess, uciToParts(uci))
    if (!move) break
    result.push(move.san)
  }
  return result
}

/** Spielt SAN-Züge ab einer Stellung und gibt nach jedem Zug die FEN zurück. */
export function playSans(fen: string, sans: string[]): string[] {
  const chess = new Chess(fen)
  return sans.map((san) => {
    chess.move(san)
    return chess.fen()
  })
}
