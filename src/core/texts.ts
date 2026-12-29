import type { PieceSymbol } from 'chess.js'
import type { Side } from './chess'

/** Kleine deutsche Textbausteine. Zugnotation bleibt englisch, Figurennamen sind deutsch. */
const NOUN: Record<PieceSymbol, { name: string; gender: 'm' | 'f' }> = {
  p: { name: 'Bauer', gender: 'm' },
  n: { name: 'Springer', gender: 'm' },
  b: { name: 'Läufer', gender: 'm' },
  r: { name: 'Turm', gender: 'm' },
  q: { name: 'Dame', gender: 'f' },
  k: { name: 'König', gender: 'm' },
}

export const pieceName = (type: PieceSymbol): string => NOUN[type].name

/** „deinen Springer“, „deine Dame“, „deinen Bauern“ */
export function yourPiece(type: PieceSymbol): string {
  const { name, gender } = NOUN[type]
  return gender === 'f' ? `deine ${name}` : `deinen ${type === 'p' ? 'Bauern' : name}`
}

export const sideName = (side: Side): string => (side === 'white' ? 'Weiß' : 'Schwarz')

export function joinAnd(parts: string[]): string {
  if (parts.length < 2) return parts.join('')
  return `${parts.slice(0, -1).join(', ')} und ${parts.at(-1)}`
}

/** „4.Ng5“ oder „4...Bc5“ */
export function numbered(fenBefore: string, san: string): string {
  const [, turn, , , , fullmove] = fenBefore.split(' ')
  return `${fullmove ?? '1'}${turn === 'b' ? '...' : '.'}${san}`
}

/** Schreibt eine Zugfolge mit Zugnummern: „4.Ng5 d5 5.exd5“ */
export function lineText(sans: string[], startPly = 0): string {
  return sans
    .map((san, i) => {
      const ply = startPly + i
      const number = Math.floor(ply / 2) + 1
      if (ply % 2 === 0) return `${number}.${san}`
      return i === 0 ? `${number}...${san}` : san
    })
    .join(' ')
}

/**
 * Teilt einen Text in Sätze. „4.Ng5“ und „4...d5“ haben kein Leerzeichen nach dem Punkt,
 * und „die 7. Reihe“ ist kein Satzende.
 */
export function sentences(text: string): string[] {
  const found: string[] = []
  let start = 0
  for (const match of text.matchAll(/[.!?]["“”)]?\s+(?=[\p{Lu}„"\d])/gu)) {
    const end = match.index + match[0].trimEnd().length
    if (/(^|[\s(])\d{1,2}\.$/.test(text.slice(start, end))) continue
    found.push(text.slice(start, end))
    start = match.index + match[0].length
  }
  const rest = text.slice(start).trim()
  return rest ? [...found, rest] : found
}

export const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`
