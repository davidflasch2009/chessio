import { Chess } from 'chess.js'
import { CHAPTERS, COURSE, type ChapterDef } from '../../content/chapters'
import { HAND_PICKS } from '../../content/auswahl'
import { moveToUci, playSans, posKey, START_FEN, uciToParts, uciToSan, type PosKey } from '../../src/core/chess'
import { win, type Score } from '../../src/core/score'
import type { EngineLine } from '../../src/core/analysis'
import { ENGINE, LIMITS } from '../config'
import type { CachedEngine } from './engine'
import { gamesOf, type Explorer, type ExplorerEntry } from './explorer'

export interface Candidate {
  san: string
  uci: string
  score: Score
  loss: number
  games: number
  pv: string[]
}

export interface WhiteNode {
  kind: 'white'
  key: PosKey
  fen: string
  path: string[]
  reach: number
  moveNumber: number
  san: string
  uci: string
  source: 'vorgabe' | 'hand' | 'automatisch'
  chosen: Candidate
  candidates: Candidate[]
  /** Häufigste andere weiße Züge mit ihrem Verlust. */
  popular: Candidate[]
  end: false | 'matt' | 'klar gewonnen' | 'zug 10' | 'zu selten'
  childKey: PosKey
}

export interface Reply {
  san: string
  uci: string
  share: number
  games: number
  childKey: PosKey
}

export interface BlackNode {
  kind: 'black'
  key: PosKey
  fen: string
  path: string[]
  reach: number
  moveNumber: number
  games: number
  replies: Reply[]
  /** Schwarze Züge, die nach den Regeln wegfallen. */
  skipped: number
  /** Davon nur wegen `minReachEarly`. Nach der Regel im Plan wären sie im Kurs. */
  skippedEarly: number
}

export interface ChapterTree {
  def: ChapterDef
  white: Map<PosKey, WhiteNode>
  black: Map<PosKey, BlackNode>
  /** Stellung nach 3.Bc4. */
  root: PosKey
}

export const ROOT_FEN = playSans(START_FEN, COURSE.startMoves).at(-1)!

/** Stellung nach einer Zugfolge ab 3.Bc4. */
export const lineKey = (line: string): PosKey => posKey(playSans(ROOT_FEN, line.split(' ')).at(-1)!)

export const isWinning = (score: Score) => ('mate' in score ? score.mate > 0 : score.cp >= LIMITS.endCp)

/** Zug, den die Vorgabe oder die Handauswahl für eine Stellung festlegt. */
export function fixedMoves(def: ChapterDef): {
  white: Map<PosKey, { san: string; source: 'vorgabe' | 'hand' }>
  black: Map<PosKey, Set<string>>
} {
  const white = new Map<PosKey, { san: string; source: 'vorgabe' | 'hand' }>()
  const black = new Map<PosKey, Set<string>>()
  const setWhite = (key: PosKey, san: string, source: 'vorgabe' | 'hand', where: string) => {
    const old = white.get(key)
    if (old && old.san !== san) throw new Error(`${def.id}: ${where} widerspricht ${old.san} (${san})`)
    if (!old) white.set(key, { san, source })
  }
  for (const line of def.lines) {
    const chess = new Chess(ROOT_FEN)
    for (const written of line.split(' ')) {
      const key = posKey(chess.fen())
      const mine = chess.turn() === 'w'
      // Einheitliche Schreibweise: „Ncb4“ aus dem Plan heißt nach den Regeln „Nb4“, weil der andere Springer gefesselt ist.
      const { san } = chess.move(written)
      if (mine) setWhite(key, san, 'vorgabe', line)
      else black.set(key, (black.get(key) ?? new Set()).add(san))
    }
  }
  for (const [line, san] of Object.entries(HAND_PICKS[def.id] ?? {})) {
    const chess = new Chess(ROOT_FEN)
    for (const move of line.split(' ')) chess.move(move)
    const key = posKey(chess.fen())
    setWhite(key, chess.move(san).san, 'hand', line)
  }
  return { white, black }
}

function toCandidate(fen: string, line: EngineLine, best: number, explorer: ExplorerEntry | undefined): Candidate {
  const san = uciToSan(fen, line.uci)
  if (!san) throw new Error(`Engine-Zug ${line.uci} ist in ${fen} nicht legal`)
  const stats = explorer?.moves.find((m) => m[1] === line.uci || m[0] === san)
  return {
    san,
    uci: line.uci,
    score: line.score,
    loss: Math.max(0, best - win(line.score)),
    games: stats ? gamesOf(stats) : 0,
    pv: line.pv,
  }
}

/** Automatische Wahl nach 3.4: Taktik, dann Aufbau, dann natürliche und oft gespielte Entwicklung. */
export function pickAutomatically(fen: string, def: ChapterDef, candidates: Candidate[]): Candidate {
  const allowed = candidates.filter((c) => c.loss <= LIMITS.maxLossChosen)
  const best = allowed[0]
  if (!best) throw new Error(`Keine Kandidaten in ${fen}`)
  const forcing = /[x+#]/.test(best.san) && isWinningTactic(best, candidates[1])
  if (forcing) return best
  const total = allowed.reduce((sum, c) => sum + c.games, 0) || 1
  const rate = (c: Candidate) => {
    const rank = def.preferred.indexOf(c.san)
    const setup = rank < 0 ? 0 : 3 - rank * 0.15
    const develops = /^(N|B|O-O)/.test(c.san) && !c.san.includes('x') ? 0.5 : 0
    return setup + develops + (2 * c.games) / total - c.loss * 0.5
  }
  return allowed.reduce((a, b) => (rate(b) > rate(a) + 1e-9 ? b : a))
}

function isWinningTactic(best: Candidate, second: Candidate | undefined): boolean {
  if ('mate' in best.score) return best.score.mate > 0
  return best.score.cp >= 150 && (!second || second.loss >= 1.5)
}

/** Keine Schlagzüge oder Schachs in den nächsten zwei Halbzügen der Engine-Variante. */
function isQuiet(fenBefore: string, pv: string[]): boolean {
  const chess = new Chess(fenBefore)
  for (const [index, uci] of pv.slice(0, 3).entries()) {
    const move = chess.move(uciToParts(uci))
    if (index === 0 ? chess.isCheck() : move.isCapture() || move.isPromotion() || chess.isCheck()) return false
  }
  return true
}

/** Bestimmt den Kurszug einer weißen Stellung samt Bewertung der häufigen Alternativen. */
async function chooseWhite(
  def: ChapterDef,
  node: { key: PosKey; fen: string },
  fixed: { san: string; source: 'vorgabe' | 'hand' } | undefined,
  explorer: Explorer,
  engine: CachedEngine,
): Promise<Pick<WhiteNode, 'san' | 'uci' | 'source' | 'chosen' | 'candidates' | 'popular'>> {
  const { key, fen } = node
  const [stats, lines] = await Promise.all([
    explorer.fetch(key),
    engine.search(key, { depth: ENGINE.depth, multiPv: ENGINE.multiPv }),
  ])
  const best = win(lines[0]!.score)
  const candidates = lines.map((l) => toCandidate(fen, l, best, stats))
  let chosen: Candidate
  if (fixed) {
    const known = candidates.find((c) => c.san === fixed.san)
    if (known) chosen = known
    else {
      const uci = moveToUci(new Chess(fen).move(fixed.san))
      const pair = await engine.search(key, { depth: ENGINE.depth, multiPv: 2, searchMoves: [lines[0]!.uci, uci] })
      const top20 = Math.max(...pair.map((l) => win(l.score)))
      chosen = toCandidate(fen, pair.find((l) => l.uci === uci)!, top20, stats)
    }
  } else chosen = pickAutomatically(fen, def, candidates)

  const top = [...stats.moves]
    .sort((a, b) => gamesOf(b) - gamesOf(a))
    .filter((m) => m[0] !== chosen.san)
    .slice(0, 3)
    // Der Explorer nennt Rochaden als König schlägt Turm.
    .map((m) => ({ san: m[0], uci: moveToUci(new Chess(fen).move(m[0])) }))
  const missing = top.filter((m) => !candidates.some((c) => c.san === m.san)).map((m) => m.uci)
  const pool = [...candidates]
  if (missing.length) {
    // Bester Zug und Alternativen in derselben Suche, damit der Verlust vergleichbar ist.
    const searchMoves = [lines[0]!.uci, ...missing]
    const extra = await engine.search(key, { depth: 18, multiPv: searchMoves.length, searchMoves })
    const top18 = Math.max(...extra.map((l) => win(l.score)))
    pool.push(...extra.filter((l) => missing.includes(l.uci)).map((l) => toCandidate(fen, l, top18, stats)))
  }
  const popular = top.map((m) => pool.find((c) => c.san === m.san)!)
  return {
    san: chosen.san,
    uci: chosen.uci,
    source: fixed?.source ?? 'automatisch',
    chosen,
    candidates,
    popular,
  }
}

export interface Progress {
  (info: { chapter: string; ply: number; white: number; black: number }): void
}

/** Baut den Baum eines Kapitels Halbzug für Halbzug auf. */
export async function buildTree(
  def: ChapterDef,
  explorer: Explorer,
  engine: CachedEngine,
  options: { maxPly?: number; onLayer?: Progress } = {},
): Promise<ChapterTree> {
  const fixed = fixedMoves(def)
  const white = new Map<PosKey, WhiteNode>()
  const black = new Map<PosKey, BlackNode>()
  const root = posKey(ROOT_FEN)
  const shared = def.shared && lineKey(def.shared.after)
  interface Todo {
    key: PosKey
    fen: string
    path: string[]
    reach: number
  }
  let layer = new Map<PosKey, Todo>([[root, { key: root, fen: ROOT_FEN, path: [], reach: 1 }]])
  const elsewhere = new Set(CHAPTERS.filter((c) => !c.bonus && c.id !== def.id).flatMap((c) => c.thirdMoves))
  const push = (next: Map<PosKey, Todo>, todo: Todo) => {
    const old = next.get(todo.key)
    if (old) old.reach += todo.reach
    else next.set(todo.key, todo)
  }

  for (let ply = 6; layer.size && ply <= (options.maxPly ?? 99); ply++) {
    const next = new Map<PosKey, Todo>()
    const todos = [...layer.values()].filter((t) => !white.has(t.key) && !black.has(t.key))
    await Promise.all(
      todos.map(async (todo) => {
        const chess = new Chess(todo.fen)
        const moveNumber = chess.moveNumber()
        if (chess.turn() === 'w') {
          const choice = await chooseWhite(def, todo, fixed.white.get(todo.key), explorer, engine)
          chess.move(choice.san)
          const childKey = posKey(chess.fen())
          const inLine = fixed.black.has(childKey)
          let end: WhiteNode['end'] = false
          if (chess.isCheckmate()) end = 'matt'
          else if (moveNumber >= LIMITS.maxMove) end = 'zug 10'
          else if (!inLine && isWinning(choice.chosen.score) && isQuiet(todo.fen, choice.chosen.pv)) {
            end = 'klar gewonnen'
          }
          white.set(todo.key, { kind: 'white', ...todo, moveNumber, ...choice, end, childKey })
          return
        }
        const stats = await explorer.fetch(todo.key)
        const forced = fixed.black.get(todo.key) ?? new Set<string>()
        const replies: Reply[] = []
        let skipped = 0
        let skippedEarly = 0
        for (const [written, , ...counts] of stats.moves) {
          const { san } = new Chess(todo.fen).move(written)
          const games = counts[0] + counts[1] + counts[2]
          const share = games / stats.games
          let included = share >= LIMITS.minShare
          if (moveNumber >= LIMITS.reachFromMove) {
            included &&= todo.reach * share >= LIMITS.minReach && stats.games >= LIMITS.minGames
          }
          if (todo.key === root) {
            const mine = def.thirdMoves.includes(san)
            included = mine || (def.rest === true && included && !elsewhere.has(san))
          }
          if (todo.key === shared) included = false
          const early = moveNumber < LIMITS.reachFromMove && todo.reach * share < LIMITS.minReachEarly
          if ((!included || early) && !forced.has(san)) {
            skipped++
            if (included) skippedEarly++
            continue
          }
          const child = new Chess(todo.fen)
          const played = child.move(san)
          replies.push({ san: played.san, uci: moveToUci(played), share, games, childKey: posKey(child.fen()) })
        }
        for (const san of forced) {
          if (!replies.some((r) => r.san === san)) {
            throw new Error(`${def.id}: ${san} aus der Vorgabe fehlt im Explorer (${todo.path.join(' ')})`)
          }
        }
        black.set(todo.key, { kind: 'black', ...todo, moveNumber, games: stats.games, replies, skipped, skippedEarly })
      }),
    )
    for (const todo of todos) {
      const w = white.get(todo.key)
      const b = black.get(todo.key)
      if (w && !w.end) {
        const chess = new Chess(w.fen)
        chess.move(w.san)
        push(next, { key: w.childKey, fen: chess.fen(), path: [...w.path, w.san], reach: w.reach })
      } else if (b) {
        for (const reply of b.replies) {
          const chess = new Chess(b.fen)
          chess.move(reply.san)
          push(next, {
            key: reply.childKey,
            fen: chess.fen(),
            path: [...b.path, reply.san],
            reach: b.reach * reply.share,
          })
        }
      }
    }
    // Schwarze Stellungen ohne Antwort sind das Ende ihrer Variante.
    for (const b of black.values()) {
      if (b.replies.length === 0) {
        for (const w of white.values()) if (w.childKey === b.key && !w.end) w.end = 'zu selten'
      }
    }
    options.onLayer?.({ chapter: def.id, ply, white: white.size, black: black.size })
    layer = next
  }
  return { def, white, black, root }
}

export interface UnitPath {
  moves: string[]
  reach: number
  leaf: PosKey
}

/**
 * Zerlegt einen Baum in Einheiten. Jede Kante kommt in mindestens einer Einheit vor.
 * Führt eine Zugumstellung in eine schon behandelte Stellung, folgt die Einheit
 * dort nur noch der häufigsten Fortsetzung.
 */
export function unitPaths(tree: ChapterTree): UnitPath[] {
  const units: UnitPath[] = []
  const expanded = new Set<PosKey>()
  const walk = (key: PosKey, moves: string[], reach: number, single: boolean): void => {
    const w = tree.white.get(key)
    if (w) {
      if (w.end) units.push({ moves: [...moves, w.san], reach, leaf: key })
      else walk(w.childKey, [...moves, w.san], reach, single)
      return
    }
    const b = tree.black.get(key)
    if (!b) return
    const replies = [...b.replies].sort((x, y) => y.share - x.share)
    const onlyMain = single || expanded.has(key)
    expanded.add(key)
    for (const reply of onlyMain ? replies.slice(0, 1) : replies) {
      walk(reply.childKey, [...moves, reply.san], reach * reply.share, onlyMain)
    }
  }
  walk(tree.root, [], 1, false)
  return units.sort((a, b) => b.reach - a.reach)
}
