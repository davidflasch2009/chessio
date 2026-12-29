import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js'
import { passMove } from '../../src/core/tactics'

/**
 * Sucht in deutschen Erklärtexten nach Zügen und Figuren-Feld-Angaben, die es am
 * Brett gar nicht gibt. Fängt typische erfundene Schachaussagen ab, die in keiner
 * Aussage unter `claims` stehen.
 */
const PIECE: Record<string, PieceSymbol> = {
  König: 'k',
  Dame: 'q',
  Turm: 'r',
  Läufer: 'b',
  Springer: 'n',
  Bauer: 'p',
  Bauern: 'p',
}

const SAN = /(?<![\p{L}\d])(O-O-O|O-O|[KQRBN][a-h]?[1-8]?x?[a-h][1-8][+#]?|[a-h]x[a-h][1-8](?:=[QRBN])?[+#]?)(?![\p{L}\d])/gu
const PIECE_ON = /(König|Dame|Turm|Läufer|Springer|Bauern|Bauer)s? (?:auf|von) ([a-h][1-8])/gu

const bare = (san: string) => san.replace(/[+#]/g, '')

/** Alle Stellungen, auf die sich ein Text vernünftigerweise beziehen kann. */
function contexts(fen: string, line: readonly string[]): string[] {
  const fens = [fen]
  const chess = new Chess(fen)
  for (const san of line) {
    try {
      chess.move(san)
    } catch {
      break
    }
    fens.push(chess.fen())
  }
  return fens
}

function legalMoves(fen: string): Move[] {
  const own = new Chess(fen).moves({ verbose: true })
  const passed = passMove(fen)
  return passed ? [...own, ...new Chess(passed).moves({ verbose: true })] : own
}

/**
 * `line` sind die Züge ab `fen`, die der Text sicher meint: Kurszug und Hauptfortsetzung.
 * Ein Zug im Text muss in einer dieser Stellungen möglich sein oder dort, nachdem beide
 * Seiten höchstens zwei weitere Züge gemacht haben.
 */
export function lintText(text: string, fen: string, line: readonly string[]): string[] {
  const problems: string[] = []
  const fens = contexts(fen, line)
  const near = fens.slice(0, 4)

  const mentioned = [...text.matchAll(SAN)].map((m) => m[1]!)
  // Züge aus dem Text dürfen aufeinander aufbauen („dann Nxf7 und Nxh8“).
  let frontier = near
  const all = new Set<string>()
  const expand = (list: string[]) => {
    for (const f of list) for (const m of legalMoves(f)) all.add(bare(m.san))
  }
  expand(frontier)
  for (let round = 0; round < 3; round++) {
    const next: string[] = []
    for (const f of frontier) {
      for (const start of [f, passMove(f)]) {
        if (!start) continue
        for (const san of mentioned) {
          const chess = new Chess(start)
          try {
            chess.move(san)
            next.push(chess.fen())
          } catch {
            // In dieser Stellung nicht möglich.
          }
        }
      }
    }
    frontier = [...new Set(next)].slice(0, 60)
    expand(frontier)
  }
  for (const san of mentioned) if (!all.has(bare(san))) problems.push(`Zug ${san} ist hier nirgends möglich`)

  const reached = [...new Set([...fens, ...frontier])].map((f) => new Chess(f))
  for (const match of text.matchAll(PIECE_ON)) {
    const type = PIECE[match[1]!]!
    const square = match[2] as Square
    if (!reached.some((chess) => chess.get(square)?.type === type)) {
      problems.push(`${match[1]} auf ${square} gibt es hier nicht`)
    }
  }
  return problems
}
