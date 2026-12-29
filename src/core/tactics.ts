import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js'
import { tryMove, uciToParts, type Side } from './chess'

export const VALUE: Record<PieceSymbol, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 }

export const colorOf = (side: Side): Color => (side === 'white' ? 'w' : 'b')
export const flip = (color: Color): Color => (color === 'w' ? 'b' : 'w')

export interface PlacedPiece {
  square: Square
  type: PieceSymbol
  color: Color
}

export function pieces(chess: Chess, color?: Color): PlacedPiece[] {
  return chess
    .board()
    .flat()
    .filter((p): p is PlacedPiece => p !== null && (!color || p.color === color))
}

/** Materialsumme einer Farbe in Bauerneinheiten, ohne König. */
export function material(chess: Chess, color: Color): number {
  return pieces(chess, color).reduce((sum, p) => sum + (p.type === 'k' ? 0 : VALUE[p.type]), 0)
}

export function balance(chess: Chess, color: Color): number {
  return material(chess, color) - material(chess, flip(color))
}

/**
 * Was die Seite am Zug auf einem Feld durch Schlagen netto gewinnt.
 * Rechnet das Abtauschen mit legalen Zügen durch, die billigste Figur zuerst.
 */
export function captureGain(chess: Chess, square: Square): number {
  const captures = chess.moves({ verbose: true }).filter((m) => m.to === square && m.captured)
  if (!captures.length) return 0
  const move = captures.reduce((a, b) => (VALUE[b.piece] < VALUE[a.piece] ? b : a))
  const captured = VALUE[move.captured!]
  chess.move({ from: move.from, to: move.to, promotion: 'q' })
  const gain = captured - captureGain(chess, square)
  chess.undo()
  return Math.max(0, gain)
}

/** Dieselbe Stellung mit der anderen Seite am Zug, oder null, wenn das wegen Schach nicht geht. */
export function passMove(fen: string): string | null {
  const chess = new Chess(fen)
  if (chess.isCheck()) return null
  const parts = fen.split(' ')
  parts[1] = parts[1] === 'w' ? 'b' : 'w'
  parts[3] = '-'
  try {
    const next = new Chess(parts.join(' '))
    // Die Seite, die gerade gepasst hat, darf nicht im Schach stehen.
    const king = pieces(next, flip(next.turn())).find((p) => p.type === 'k')
    if (!king || next.isAttacked(king.square, next.turn())) return null
    return next.fen()
  } catch {
    return null
  }
}

/** Figuren einer Farbe, die der Gegner mit Gewinn schlagen kann. */
export function hanging(fen: string, color: Color): { square: Square; type: PieceSymbol; gain: number }[] {
  let chess = new Chess(fen)
  if (chess.turn() === color) {
    const passed = passMove(fen)
    if (!passed) return []
    chess = new Chess(passed)
  }
  return pieces(chess, color)
    .filter((p) => p.type !== 'k')
    .map((p) => ({ square: p.square, type: p.type, gain: captureGain(chess, p.square) }))
    .filter((p) => p.gain > 0)
}

export function attacks(chess: Chess, from: Square, to: Square): boolean {
  const piece = chess.get(from)
  return !!piece && chess.attackers(to, piece.color).includes(from)
}

/** Felder zwischen zwei Feldern auf einer Linie, Reihe oder Diagonale, sonst null. */
export function between(from: Square, to: Square): Square[] | null {
  const df = to.charCodeAt(0) - from.charCodeAt(0)
  const dr = to.charCodeAt(1) - from.charCodeAt(1)
  if ((df === 0 && dr === 0) || (df !== 0 && dr !== 0 && Math.abs(df) !== Math.abs(dr))) return null
  const steps = Math.max(Math.abs(df), Math.abs(dr))
  return Array.from(
    { length: steps - 1 },
    (_, i) =>
      (String.fromCharCode(from.charCodeAt(0) + Math.sign(df) * (i + 1)) +
        String.fromCharCode(from.charCodeAt(1) + Math.sign(dr) * (i + 1))) as Square,
  )
}

export function isSlider(type: PieceSymbol, from: Square, to: Square): boolean {
  const straight = from[0] === to[0] || from[1] === to[1]
  if (!between(from, to)) return false
  return type === 'q' || (type === 'r' && straight) || (type === 'b' && !straight)
}

/** Fesselt die Figur auf `from` die Figur auf `target` an die wertvollere Figur auf `behind`? */
export function isPin(chess: Chess, from: Square, target: Square, behind: Square): boolean {
  const piece = chess.get(from)
  const pinned = chess.get(target)
  const back = chess.get(behind)
  if (!piece || !pinned || !back) return false
  if (pinned.color === piece.color || back.color === piece.color) return false
  if (VALUE[back.type] <= VALUE[pinned.type] || !isSlider(piece.type, from, behind)) return false
  const line = between(from, behind)
  if (!line?.includes(target)) return false
  return line.every((square) => square === target || !chess.get(square))
}

/**
 * Ziele, die eine Figur gleichzeitig ernsthaft angreift: König, wertvollere
 * oder ungedeckte Figuren. Bauern zählen nicht.
 */
export function forkTargets(chess: Chess, from: Square): PlacedPiece[] {
  const piece = chess.get(from)
  if (!piece) return []
  return pieces(chess, flip(piece.color)).filter((target) => {
    if (target.type === 'p' || !attacks(chess, from, target.square)) return false
    if (target.type === 'k' || VALUE[target.type] > VALUE[piece.type]) return true
    return chess.attackers(target.square, target.color).length === 0
  })
}

export function applyUci(chess: Chess, uci: string) {
  return tryMove(chess, uciToParts(uci))
}
