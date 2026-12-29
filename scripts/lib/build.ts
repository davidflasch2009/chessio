import { writeFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { CHAPTERS, COURSE } from '../../content/chapters'
import { LINE_NAMES, CHAPTER_TEXTS } from '../../content/texte'
import { posKey, START_FEN, type PosKey } from '../../src/core/chess'
import type { Course, CourseMove, CourseNode, Mistake, Unit } from '../../src/core/course'
import { buildStages } from '../../src/core/path'
import { BLUE_MAX_LOSS } from '../../src/core/score'
import { PATHS } from '../config'
import { loadContent, type MoveContent } from './content'
import { CachedEngine } from './engine'
import { Explorer } from './explorer'
import { buildTree, unitPaths, type ChapterTree, type WhiteNode } from './tree'

export interface Built {
  course: Course
  trees: Map<string, ChapterTree>
  problems: string[]
}

const round = (value: number, digits = 1) => Number(value.toFixed(digits))

/** Titel einer Einheit: Name der Variante und die schwarzen Züge, die sie von anderen trennen. */
function unitTitle(tree: ChapterTree, moves: string[]): string {
  let name = ''
  let named = 0
  const names = LINE_NAMES[tree.def.id] ?? {}
  for (const [prefix, text] of Object.entries(names)) {
    const list = prefix.split(' ')
    if (list.length > named && list.every((san, i) => moves[i] === san)) {
      name = text
      named = list.length
    }
  }
  const chess = new Chess(tree.black.get(tree.root)!.fen)
  const branches: string[] = []
  moves.forEach((san, i) => {
    const node = tree.black.get(posKey(chess.fen()))
    if (node && node.replies.length > 1 && i >= named) branches.push(`${chess.moveNumber()}...${san}`)
    chess.move(san)
  })
  const detail = branches.join(' ')
  if (!name) return detail || 'Hauptvariante'
  return detail ? `${name}: ${detail}` : name
}

function buildMove(node: WhiteNode, content: MoveContent | undefined): CourseMove {
  const known: Record<string, number> = {}
  for (const c of [...node.candidates, ...node.popular]) {
    if (c.san !== node.san) known[c.san] ??= round(c.loss)
  }
  const mistakes: Mistake[] = node.popular
    .filter((p) => p.loss > BLUE_MAX_LOSS && content?.mistakes.has(p.san))
    .map((p) => {
      const text = content!.mistakes.get(p.san)!
      return { san: p.san, text: text.text, arrows: text.arrows, line: p.pv.slice(1, 6) }
    })
  return {
    san: node.san,
    uci: node.uci,
    short: content?.short ?? '',
    more: content?.more ?? '',
    arrows: content?.arrows ?? [],
    squares: content?.squares ?? [],
    claims: content?.claims ?? [],
    ...(mistakes.length ? { mistakes } : {}),
    known,
    best: node.candidates[0]!.uci,
  }
}

/** Baut den Kurs aus den Daten in data/ und den Texten in content/, mit `only` bloß ein Kapitel. */
export async function buildCourse(explorer: Explorer, engine: CachedEngine, only?: string, file?: string): Promise<Built> {
  const problems: string[] = []
  const content = loadContent(file)
  const trees = new Map<string, ChapterTree>()
  const chapters = []
  for (const def of CHAPTERS.filter((c) => !only || c.id === only)) {
    const tree = await buildTree(def, explorer, engine)
    trees.set(def.id, tree)
    const texts = content.chapters.get(def.id)!
    for (const block of texts.values()) {
      const node = tree.white.get(block.key)
      const where = `${block.file}:${block.line}`
      if (!node) problems.push(`${where}: Stellung kommt im Kurs nicht vor (${block.path.join(' ')})`)
      else if (node.san !== block.san) problems.push(`${where}: Kurszug ist ${node.san}, nicht ${block.san}`)
    }
    const nodes: Record<PosKey, CourseNode> = {}
    for (const node of tree.white.values()) {
      nodes[node.key] = { key: node.key, move: buildMove(node, texts.get(node.key)) }
    }
    for (const node of tree.black.values()) {
      // Ohne Antworten ist der Kurs hier zu Ende.
      if (!node.replies.length) continue
      nodes[node.key] = {
        key: node.key,
        replies: [...node.replies]
          .sort((a, b) => b.share - a.share)
          .map((r) => ({ san: r.san, share: round(r.share, 5), games: r.games })),
      }
    }
    const used = new Map<string, number>()
    const units: Unit[] = unitPaths(tree).map((path) => {
      const leaf = texts.get(path.leaf)
      let title = unitTitle(tree, path.moves)
      const count = (used.get(title) ?? 0) + 1
      used.set(title, count)
      if (count > 1) title += ` (${count})`
      return {
        // Die Zugfolge selbst ist die Kennung. So bleibt der Fortschritt bei Kurs-Updates erhalten.
        id: `${def.id}:${path.moves.join(' ')}`,
        title,
        moves: [...COURSE.startMoves, ...path.moves],
        plan: { text: leaf?.plan ?? '', arrows: leaf?.planArrows ?? [] },
        reach: round(path.reach, 7),
      }
    })
    const texte = CHAPTER_TEXTS[def.id]
    chapters.push({ id: def.id, title: texte?.title ?? '', intro: texte?.intro ?? '', bonus: def.bonus, units, nodes })
  }

  const startNodes: Record<PosKey, CourseNode> = {}
  const chess = new Chess(START_FEN)
  for (const san of COURSE.startMoves) {
    const key = posKey(chess.fen())
    const mine = (chess.turn() === 'w') === (COURSE.side === 'white')
    const move = chess.move(san)
    if (!mine) {
      startNodes[key] = { key, replies: [{ san, share: 1, games: 1 }] }
      continue
    }
    const block = content.start.get(key)
    const stats = await explorer.fetch(key)
    const lines = await engine.search(key, { depth: 20, multiPv: 4 })
    const best = lines[0]!.uci
    startNodes[key] = {
      key,
      move: {
        san,
        uci: move.from + move.to,
        short: block?.short ?? '',
        more: block?.more ?? '',
        arrows: block?.arrows ?? [],
        squares: block?.squares ?? [],
        claims: block?.claims ?? [],
        known: {},
        best,
      },
    }
    if (stats.games < 1) problems.push(`Keine Daten zu ${san}`)
  }
  const { id, side, startMoves } = COURSE
  const course = { id, side, startMoves, startNodes, chapters }
  // Für ein einzelnes Kapitel gibt es keinen Lernweg.
  return { course: { ...course, stages: only ? [] : buildStages(course) }, trees, problems }
}

export function writeSelection(trees: Map<string, ChapterTree>): void {
  const result = Object.fromEntries(
    [...trees].map(([id, tree]) => [
      id,
      [...tree.white.values()].map((n) => ({
        weg: n.path.join(' '),
        zug: n.san,
        quelle: n.source,
        bewertung: n.chosen.score,
        verlust: round(n.chosen.loss),
        kandidaten: n.candidates.map((c) => ({
          zug: c.san,
          bewertung: c.score,
          verlust: round(c.loss),
          partien: c.games,
        })),
      })),
    ]),
  )
  writeFileSync(PATHS.selection, JSON.stringify(result, null, 1) + '\n')
}
