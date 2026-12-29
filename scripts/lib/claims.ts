import { Chess, type Move, type Square } from 'chess.js'
import { posKey } from '../../src/core/chess'
import type { Claim } from '../../src/core/course'
import { win } from '../../src/core/score'
import { applyUci, attacks, balance, flip, forkTargets, isPin, isSlider, passMove, VALUE } from '../../src/core/tactics'
import type { CachedEngine } from './engine'

const CLAIM_DEPTH = 16

/** Spielt `on` ab der Stellung vor dem Kurszug. `--` setzt eine Seite aus. */
export function playContext(fen: string, on: readonly string[]): { chess: Chess; before: Chess; last: Move | null } {
  let chess = new Chess(fen)
  let before = new Chess(fen)
  let last: Move | null = null
  for (const san of on) {
    before = new Chess(chess.fen())
    if (san === '--') {
      const passed = passMove(chess.fen())
      if (!passed) throw new Error('Aussetzen geht hier nicht (Schach)')
      chess = new Chess(passed)
      last = null
    } else last = chess.move(san)
  }
  return { chess, before, last }
}

const isSquare = (s: string | undefined): s is Square => /^[a-h][1-8]$/.test(s ?? '')

/** Prüft eine Aussage am Brett. Gibt null zurück, wenn sie stimmt, sonst den Grund. */
export async function checkClaim(fen: string, claim: Claim, engine: CachedEngine): Promise<string | null> {
  let context
  try {
    context = playContext(fen, claim.on)
  } catch (error) {
    return `Zugfolge ${claim.on.join(' ')} geht nicht: ${(error as Error).message}`
  }
  const { chess, before, last } = context
  const [a, b, c] = claim.args
  const squares = claim.args.every(isSquare)
  switch (claim.type) {
    case 'attacks': {
      if (!squares || !b) return 'braucht zwei Felder'
      const piece = chess.get(a as Square)
      if (!piece) return `auf ${a} steht nichts`
      if (chess.get(b as Square)?.color === piece.color) return `auf ${b} steht eine eigene Figur`
      return attacks(chess, a as Square, b as Square) ? null : `${a} greift ${b} nicht an`
    }
    case 'defends': {
      if (!squares || !b) return 'braucht zwei Felder'
      const piece = chess.get(a as Square)
      if (!piece) return `auf ${a} steht nichts`
      const target = chess.get(b as Square)
      if (target && target.color !== piece.color) return `auf ${b} steht eine fremde Figur`
      return attacks(chess, a as Square, b as Square) ? null : `${a} deckt ${b} nicht`
    }
    case 'pins':
      if (!squares || !c) return 'braucht drei Felder'
      return isPin(chess, a as Square, b as Square, c as Square) ? null : `${a} fesselt ${b} nicht an ${c}`
    case 'forks': {
      const [from, ...targets] = claim.args as Square[]
      if (!squares || !from || targets.length < 2) return 'braucht ein Feld und mindestens zwei Ziele'
      const piece = chess.get(from)
      if (!piece) return `auf ${from} steht nichts`
      const serious = forkTargets(chess, from).map((t) => t.square)
      const wrong = targets.filter((t) => {
        const target = chess.get(t)
        if (!target || target.color === piece.color || !attacks(chess, from, t)) return true
        return !serious.includes(t) && VALUE[target.type] < VALUE[piece.type]
      })
      return wrong.length ? `${from} greift ${wrong.join(', ')} nicht ernsthaft an` : null
    }
    case 'check':
      return last && chess.isCheck() ? null : 'kein Schach'
    case 'mate':
      return chess.isCheckmate() ? null : 'kein Matt'
    case 'castles':
      return last && (last.isKingsideCastle() || last.isQueensideCastle()) ? null : 'keine Rochade'
    case 'develops': {
      if (!last) return 'kein Zug'
      if (a && last.to !== a) return `der Zug geht nach ${last.to}, nicht nach ${a}`
      const home = last.color === 'w' ? '1' : '8'
      const castle = last.isKingsideCastle() || last.isQueensideCastle()
      return castle || (last.from[1] === home && 'nbrq'.includes(last.piece)) ? null : 'entwickelt keine Figur'
    }
    case 'opensLine': {
      if (!squares || !b) return 'braucht zwei Felder'
      const piece = chess.get(a as Square)
      if (!piece || !isSlider(piece.type, a as Square, b as Square)) return `keine Linie von ${a} nach ${b}`
      if (!attacks(chess, a as Square, b as Square)) return `die Linie von ${a} nach ${b} ist zu`
      return attacks(before, a as Square, b as Square) ? 'die Linie war schon vorher offen' : null
    }
    case 'threatens':
      return checkThreat(chess, a, engine)
    case 'winsMaterial':
      return checkWin(before, chess, last, Number(a ?? 1), engine)
  }
}

/** Die Seite, die gerade gezogen hat, droht einen Zug: Dürfte sie noch einmal ziehen, brächte er klaren Vorteil. */
async function checkThreat(chess: Chess, san: string | undefined, engine: CachedEngine): Promise<string | null> {
  if (!san) return 'braucht einen Zug'
  const passed = passMove(chess.fen())
  if (!passed) return 'Aussetzen geht hier nicht (Schach)'
  const free = new Chess(passed)
  let move: Move
  try {
    move = free.move(san)
  } catch {
    return `${san} ist nicht möglich`
  }
  if (free.isCheckmate()) return null
  const color = move.color
  free.undo()
  const uci = move.from + move.to + (move.promotion ?? '')
  const [line] = await engine.search(posKey(passed), { depth: CLAIM_DEPTH, searchMoves: [uci] })
  const [now] = await engine.search(posKey(chess.fen()), { depth: CLAIM_DEPTH })
  if (!line || !now) return 'keine Bewertung'
  const gain = win(line.score) - (100 - win(now.score))
  const material = settledGain(new Chess(passed), line.pv, color)
  if (gain >= 8 || ('mate' in line.score && line.score.mate > 0) || material >= 2) return null
  return `${san} bringt nur ${gain.toFixed(1)} Prozentpunkte und ${material} Bauern`
}

/** Größter Materialgewinn, der am Ende eines Schlagabtauschs auch stehen bleibt. */
function settledGain(start: Chess, pv: string[], color: 'w' | 'b'): number {
  const chess = new Chess(start.fen())
  const base = balance(chess, color)
  const changes: { change: number; capture: boolean }[] = []
  for (const uci of pv) {
    const move = applyUci(chess, uci)
    if (!move) break
    changes.push({ change: balance(chess, color) - base, capture: !!move.captured || !!move.promotion })
  }
  let best = 0
  changes.forEach((step, i) => {
    const next = changes[i + 1]
    if (next && !next.capture) best = Math.max(best, Math.min(step.change, next.change))
  })
  return best
}

async function checkWin(
  before: Chess,
  chess: Chess,
  last: Move | null,
  amount: number,
  engine: CachedEngine,
): Promise<string | null> {
  const color = flip(chess.turn())
  if (chess.isCheckmate()) return null
  const [line] = await engine.search(posKey(chess.fen()), { depth: 18 })
  if (!line) return 'keine Bewertung'
  if ('mate' in line.score) return line.score.mate <= 0 ? null : 'führt zu eigenem Matt'
  const start = last ? before : chess
  const pv = last ? [last.from + last.to + (last.promotion ?? ''), ...line.pv] : line.pv
  const gain = settledGain(start, pv, color)
  if (gain < amount) return `gewinnt nur ${gain} statt ${amount}`
  if (-line.score.cp < amount * 40) return `Material ja, aber Bewertung nur ${-line.score.cp}`
  return null
}
