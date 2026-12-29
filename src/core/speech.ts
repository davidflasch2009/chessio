import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js'
import type { Claim, CourseMove } from './course'

import { hanging, VALUE } from './tactics'
import { pieceName } from './texts'

/** Züge und Aufgaben in normaler Sprache, für alle, die Zugkürzel noch nicht flüssig lesen. */

/** „den Springer“, „die Dame“, „den Bauern“ */
export const thePiece = (type: PieceSymbol): string =>
  type === 'q' ? 'die Dame' : `den ${type === 'p' ? 'Bauern' : pieceName(type)}`

const own = (type: PieceSymbol): string => (type === 'q' ? 'deine Dame' : `deinen ${type === 'p' ? 'Bauern' : pieceName(type)}`)

function sayParsed(move: Move): string {
  if (move.san.startsWith('O-O-O')) return 'Lange Rochade'
  if (move.san.startsWith('O-O')) return 'Kurze Rochade'
  // Können zwei gleiche Figuren dorthin, steht im Kürzel ein zweites Zeichen vor dem Ziel.
  const unclear = move.piece !== 'p' && /^[NBRQ][a-h1-8]x?[a-h][1-8]/.test(move.san)
  const from = unclear ? ` von ${move.from}` : ''
  const promoted = move.promotion ? ` und wird ${pieceName(move.promotion)}` : ''
  return `${pieceName(move.piece)}${from} ${move.captured ? 'schlägt' : 'nach'} ${move.to}${promoted}`
}

/** „Springer nach g5“, „Bauer schlägt d5“, „Kurze Rochade“ */
export const sayMove = (fen: string, san: string): string => sayParsed(new Chess(fen).move(san))

const moveNumber = (fen: string): string => fen.split(' ')[5] ?? '1'

/** „Springer nach g5“ (Zug 4) */
export const quoteMove = (fen: string, san: string): string => `„${sayMove(fen, san)}“ (Zug ${moveNumber(fen)})`

/** Zug 4: Springer nach g5 statt Dame nach e2 */
export const sayInstead = (fen: string, played: string, better: string): string =>
  `Zug ${moveNumber(fen)}: ${sayMove(fen, played)} statt ${sayMove(fen, better)}`

const NAMES: Record<string, string> = { K: 'König', Q: 'Dame', R: 'Turm', B: 'Läufer', N: 'Springer' }
const SAN = /(?<![\p{L}\d-])(?:\d+\.(?:\.\.)?)?(O-O-O|O-O|([KQRBN])([a-h]?[1-8]?)(x?)([a-h][1-8])|([a-h])x([a-h][1-8]))(?:=([QRBN]))?([+#])?(?![\p{L}\d])/gu

/** Ersetzt Zugkürzel in einem Text durch Worte. Bloße Felder wie „d4“ bleiben stehen. */
export function plainText(text: string): string {
  return text.replace(SAN, (_all, san: string, piece?: string, from?: string, takes?: string, to?: string, _file?: string, target?: string, promotion?: string) => {
    const words = san === 'O-O'
      ? 'kurze Rochade'
      : san === 'O-O-O'
        ? 'lange Rochade'
        : piece
          ? `${NAMES[piece]}${from ? ` von ${from}` : ''} ${takes ? 'schlägt' : 'nach'} ${to}`
          : `Bauer schlägt ${target}`
    return `„${words}${promotion ? ` und wird ${NAMES[promotion]}` : ''}“`
  })
}

/**
 * Aufgabe zu einem Kurszug, nur aus dem Brett und den geprüften Aussagen gebildet.
 * Sie nennt den Zweck, nicht den Zug.
 */
export function goalOf(fen: string, move: CourseMove, last?: { to: string; captured: boolean }): string {
  const chess = new Chess(fen)
  const color = chess.turn()
  const inCheck = chess.isCheck()
  const threatened = new Map(hanging(fen, color).map((p) => [p.square as string, p]))
  const played = chess.move(move.san)
  if (chess.isCheckmate()) return 'Setz matt'
  if (inCheck) return 'Du stehst im Schach. Wehr dich'
  if (played.captured && last?.captured && last.to === played.to) return 'Schlag zurück'

  const now = move.claims.filter((c) => c.on.length === 1 && c.on[0] === move.san)
  const from = (type: Claim['type']) => now.filter((c) => c.type === type && c.args[0] === played.to)
  const at = (square: string) => chess.get(square as Square)
  if (from('forks').length) return 'Greif zwei Figuren gleichzeitig an'
  if (played.captured) return `Schlag ${thePiece(played.captured)}`
  if (move.san.startsWith('O-O')) return 'Bring deinen König in Sicherheit'
  if (chess.isCheck()) return 'Gib Schach'

  // Verteidigt der Zug etwas, das gerade verloren ginge?
  const saved = from('defends').map((c) => threatened.get(c.args[1]!)).find(Boolean)
  if (threatened.has(played.from) && played.piece !== 'p') return `Bring ${own(played.piece)} in Sicherheit`
  if (saved) return `Deck ${own(saved.type)} auf ${saved.square}`

  const targets = from('attacks')
    .map((c) => ({ square: c.args[1]!, piece: at(c.args[1]!) }))
    .filter((t) => t.piece && t.piece.color !== color)
    .sort((a, b) => VALUE[b.piece!.type] - VALUE[a.piece!.type])
  const target = targets[0]
  if (target) return `Greif ${thePiece(target.piece!.type)} auf ${target.square} an`
  if (from('pins').length) return 'Fessle eine Figur'

  const guarded = from('defends').map((c) => ({ square: c.args[1]!, piece: at(c.args[1]!) }))
  const friend = guarded.find((g) => g.piece?.color === color)
  if (friend) return `Deck ${own(friend.piece!.type)} auf ${friend.square}`
  const free = guarded.find((g) => !g.piece && g.square[0] === 'd')
  if (free && played.piece === 'p') return `Bereite ${free.square} vor`
  if (now.some((c) => c.type === 'opensLine') && played.piece === 'p') return 'Mach Platz für deine Figuren'
  // Ein Randbauer deckt nur ein einziges Feld.
  const edge = played.piece === 'p' && { a: 'b', h: 'g' }[played.to[0]!]
  if (edge) return `Deck das Feld ${edge}${Number(played.to[1]) + (color === 'w' ? 1 : -1)}`
  if (played.piece === 'p') return 'Zieh einen Bauern'
  return played.from[1] === (color === 'w' ? '1' : '8') ? 'Bring eine neue Figur ins Spiel' : `Stell ${own(played.piece)} besser`
}

