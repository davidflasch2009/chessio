import { Chess, type Square } from 'chess.js'
import type { EngineLine } from './analysis'
import type { Side } from './chess'
import { win } from './score'
import { applyUci, balance, colorOf, flip, forkTargets, VALUE } from './tactics'
import { joinAnd, pieceName, sideName, yourPiece } from './texts'

export interface Arrow {
  from: string
  to: string
}

export interface Punishment {
  text: string
  arrows: Arrow[]
  /** Wie viele weitere Halbzüge nach der Bestrafung den Erfolg zeigen, 0 bis 4. */
  more: number
  kind: 'matt' | 'figur' | 'gabel' | 'bauer' | 'verpasst' | 'unklar'
}

/** Verfolgt eine Variante und meldet jeden Schlagzug samt Materialstand danach. */
function followLine(fen: string, pv: string[], side: Side) {
  const chess = new Chess(fen)
  const color = colorOf(side)
  const start = balance(chess, color)
  return pv.map((uci) => {
    const mover = chess.turn()
    const move = applyUci(chess, uci)
    return {
      move,
      own: mover === color,
      change: balance(chess, color) - start,
      fen: chess.fen(),
    }
  }).filter((step) => step.move !== null)
}

/**
 * Erklärt einen roten Zug nur aus geprüften Tatsachen (Bauplan 4.4).
 * `played` ist die Engine-Variante, die mit dem falschen Zug beginnt; `best` die mit dem besten Zug.
 */
export function explainMistake(fen: string, side: Side, played: EngineLine, best: EngineLine): Punishment {
  const opponent = sideName(side === 'white' ? 'black' : 'white')
  const steps = followLine(fen, played.pv.slice(0, 8), side)
  const reply = steps[1]
  const replyArrow: Arrow[] = reply?.move ? [{ from: reply.move.from, to: reply.move.to }] : []

  // 1. Erlaubt Matt.
  if ('mate' in played.score && played.score.mate <= 0) {
    const moves = Math.max(1, Math.abs(played.score.mate))
    const text =
      moves === 1
        ? `Das erlaubt ${opponent} Matt in einem Zug.`
        : `Das erlaubt ${opponent} ein Matt in ${moves} Zügen.`
    return { text, arrows: replyArrow, more: Math.min(4, Math.max(0, 2 * moves - 2)), kind: 'matt' }
  }

  // Gabel durch die Bestrafung selbst. Wird erst gezeigt, wenn auch wirklich Material verloren geht.
  const afterReply = reply?.move ? new Chess(reply.fen) : null
  const rank = (type: keyof typeof VALUE) => (type === 'k' ? 100 : VALUE[type])
  const targets =
    afterReply && reply?.move
      ? forkTargets(afterReply, reply.move.to).sort((a, b) => rank(b.type) - rank(a.type))
      : []

  // 2. Verliert Material. Der Verlust muss in der Variante stehen bleiben.
  const settled = settledChange(steps)
  if (settled && settled.change <= -2 && targets.length >= 2 && reply?.move) {
    const names = targets.map((t) => (t.type === 'k' ? 'deinen König' : `${yourPiece(t.type)} auf ${t.square}`))
    return {
      text: `${reply.move.san} ist eine Gabel: ${opponent} greift ${joinAnd(names)} gleichzeitig an. Du verlierst Material.`,
      arrows: targets.map((t) => ({ from: reply.move!.to, to: t.square })),
      more: Math.min(4, settled.index - 1),
      kind: 'gabel',
    }
  }
  if (settled && settled.change < 0) {
    const { lost, got } = unbalanced(steps.slice(0, settled.index + 1))
    if (lost) {
      return {
        text: `Du verlierst ${yourPiece(lost.type)} auf ${lost.square}${exchangeText(got)}.`,
        arrows: lost.index === 1 ? replyArrow : [...replyArrow, { from: lost.from, to: lost.square }],
        more: Math.min(4, Math.max(0, lost.index - 1)),
        kind: 'figur',
      }
    }
  }

  // 3. Verliert einen Bauern.
  if (settled && settled.change <= -1) {
    const lost = steps.slice(0, settled.index + 1).find((s) => !s.own && s.move?.captured === 'p')
    if (lost?.move) {
      const index = steps.indexOf(lost)
      return {
        text: `Du verlierst den Bauern auf ${capturedOn(lost.move)}.`,
        arrows: index === 1 ? replyArrow : [...replyArrow, { from: lost.move.from, to: lost.move.to }],
        more: Math.min(4, Math.max(0, index - 1)),
        kind: 'bauer',
      }
    }
  }

  // 4. Selbst einen Gewinn übersehen. Er zählt nur, soweit ihn der gespielte Zug nicht auch bringt.
  const gain = settledChange(followLine(fen, best.pv.slice(0, 8), side))
  const missed = (gain?.change ?? 0) - Math.max(0, settled?.change ?? 0)
  const mateMissed = 'mate' in best.score && best.score.mate > 0
  if (mateMissed || missed >= 1) {
    const behind = balance(new Chess(fen), colorOf(side)) < 0
    const what = mateMissed
      ? 'ein Matt erzwingen'
      : missed < 2
        ? `einen Bauern ${behind ? 'zurückgewinnen' : 'gewinnen'}`
        : `Material ${behind ? 'zurückgewinnen' : 'gewinnen'}`
    return {
      text: `Damit übersiehst du etwas: ${sideName(side)} konnte hier ${what}.`,
      arrows: replyArrow,
      more: 0,
      kind: 'verpasst',
    }
  }

  return {
    text:
      win(played.score) < CLEARLY_WORSE
        ? `Das verliert nicht sofort Material, aber ${opponent} steht danach klar besser.`
        : `Das verliert nichts sofort, aber ${opponent} steht danach besser als nötig.`,
    arrows: replyArrow,
    more: 0,
    kind: 'unklar',
  }
}

/** Unter dieser eigenen Gewinnchance steht der Gegner klar besser. */
const CLEARLY_WORSE = 30

type Steps = ReturnType<typeof followLine>

/**
 * Materialänderung am Ende des Schlagabtauschs: letzter Schlagzug, auf den kein weiterer folgt.
 * Mitten im Abtausch zählt der Stand nicht, sonst sieht eine verlorene Figur kurz wie ausgeglichen aus.
 */
function settledChange(steps: Steps): { change: number; index: number } | null {
  const quiet = steps
    .map((step, index) => ({ step, index }))
    .filter(({ step, index }) => (steps[index + 1] ? !steps[index + 1]!.move?.captured : !step.move?.captured))
  let result: { change: number; index: number } | null = null
  for (const [i, { step, index }] of quiet.entries()) {
    if (!step.move?.captured) continue
    // Verlust am frühesten Punkt melden, an dem er feststeht und nicht mehr ausgeglichen wird.
    const later = quiet.slice(i + 1).map((q) => q.step.change)
    if (!later.every((c) => (step.change < 0 ? c < 0 : c > 0))) continue
    const final = step.change < 0 ? Math.max(step.change, ...later) : Math.min(step.change, ...later)
    if (!result || Math.abs(final) > Math.abs(result.change)) result = { change: final, index }
  }
  return result
}

/** Feld, auf dem die geschlagene Figur stand. Beim Schlagen im Vorbeigehen ist das nicht das Zielfeld. */
const capturedOn = (move: { from: string; to: string; flags: string }): Square =>
  (move.flags.includes('e') ? move.to[0]! + move.from[1]! : move.to) as Square

interface Loss {
  type: keyof typeof VALUE
  square: Square
  from: Square
  index: number
}

/**
 * Wertvollste Figur, die ohne gleichen Gegenwert verschwindet, und das Beste, was es dafür gab.
 * Gleichwertige Tausche heben sich vorher auf, sonst hieße ein Damentausch „Du verlierst deine Dame“.
 */
function unbalanced(steps: Steps): { lost: Loss | null; got: (keyof typeof VALUE)[] } {
  const losses: Loss[] = []
  const gains: { type: keyof typeof VALUE; index: number }[] = []
  steps.forEach(({ move, own }, index) => {
    if (!move?.captured) return
    if (own) gains.push({ type: move.captured, index })
    else losses.push({ type: move.captured, square: capturedOn(move), from: move.from, index })
  })
  const left = [...losses]
  const got = gains.filter((gain) => {
    const same = left
      .filter((loss) => VALUE[loss.type] === VALUE[gain.type])
      .sort((a, b) => Math.abs(a.index - gain.index) - Math.abs(b.index - gain.index))[0]
    if (same) left.splice(left.indexOf(same), 1)
    return !same
  })
  return {
    lost: left.filter((loss) => loss.type !== 'p').sort((a, b) => VALUE[b.type] - VALUE[a.type])[0] ?? null,
    got: got.map((g) => g.type).sort((a, b) => VALUE[b] - VALUE[a]),
  }
}

function exchangeText(got: (keyof typeof VALUE)[]): string {
  const best = got[0]
  if (!best || (best === 'p' && got.length < 2)) return ''
  const what = best === 'p' ? 'Bauern' : best === 'q' ? 'eine Dame' : `einen ${pieceName(best)}`
  return ` und bekommst dafür nur ${what}`
}

/** Farbe des Gegners, für Aufrufer außerhalb. */
export const opponentColor = (side: Side) => flip(colorOf(side))
