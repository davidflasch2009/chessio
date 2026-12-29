import { Chess } from 'chess.js'
import { CHAPTERS } from '../content/chapters'
import { keyToFen, posKey, uciLineToSan } from '../src/core/chess'
import { BLUE_MAX_LOSS, scoreText } from '../src/core/score'
import { forkTargets, hanging, passMove } from '../src/core/tactics'
import { lineText, pieceName } from '../src/core/texts'
import { loadContent } from './lib/content'
import { CachedEngine } from './lib/engine'
import { Explorer } from './lib/explorer'
import { buildTree, type ChapterTree, type WhiteNode } from './lib/tree'

/**
 * Druckt geprüfte Tatsachen zu jeder Kursstellung, als Grundlage zum Schreiben der Erklärungen.
 * Aufruf: npx tsx scripts/kursblatt.ts <kapitel> [von] [bis]   (Nummern ab 1)
 *         npx tsx scripts/kursblatt.ts <kapitel> offen         (nur Stellungen ohne Text)
 *         npx tsx scripts/kursblatt.ts <kapitel> liste         (nur Nummer, Weg und Zug)
 */
const [chapterId = '', from = '1', to] = process.argv.slice(2)
const def = CHAPTERS.find((c) => c.id === chapterId)
if (!def) throw new Error(`Kapitel? ${CHAPTERS.map((c) => c.id).join(', ')}`)

const engine = new CachedEngine(1)
const scratch = new CachedEngine(1, 'data/kursblatt.jsonl')
try {
  const explorer = new Explorer()
  const tree = await buildTree(def, explorer, engine)
  const nodes = inReadingOrder(tree)
  const written = loadContent().chapters.get(def.id)!
  const numbered = nodes.map((node, i) => ({ node, number: i + 1 }))
  const selected =
    from === 'liste'
      ? []
      : from === 'offen'
      ? numbered.filter(({ node }) => !written.has(node.key))
      : numbered.slice(Number(from) - 1, to ? Number(to) : undefined)
  console.log(`Kapitel ${def.id}: ${nodes.length} Kurszüge, davon ${nodes.filter((n) => written.has(n.key)).length} mit Text\n`)
  if (from === 'liste') for (const { node, number } of numbered) console.log(`${number}. ${node.path.join(' ')} | ${node.san}${node.end ? ` (Ende: ${node.end})` : ''}`)
  for (const { node, number } of selected) await print(tree, node, number)
} finally {
  engine.stop()
  scratch.stop()
}

/** Varianten hintereinander weg, die häufigste zuerst. */
function inReadingOrder(tree: ChapterTree): WhiteNode[] {
  const order: WhiteNode[] = []
  const seen = new Set<string>()
  const walk = (key: string): void => {
    if (seen.has(key)) return
    seen.add(key)
    const white = tree.white.get(key)
    if (white) {
      order.push(white)
      if (!white.end) walk(white.childKey)
    }
    for (const reply of [...(tree.black.get(key)?.replies ?? [])].sort((a, b) => b.share - a.share)) walk(reply.childKey)
  }
  walk(tree.root)
  return order
}

async function print(tree: ChapterTree, node: WhiteNode, number: number): Promise<void> {
  const out: string[] = []
  const after = new Chess(node.fen)
  const move = after.move(node.san)
  out.push(`## ${node.path.join(' ')} | ${node.san}`)
  out.push(`[Nr. ${number}${node.end ? `, ENDE der Variante (${node.end}): Plan Z und ZP nötig` : ''}] ${lineText(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', ...node.path, node.san])}`)
  out.push(new Chess(node.fen).ascii().split('\n').slice(1, 9).map((l) => l.replace(/[|]/g, '').trimEnd()).join('\n') + '\n      a  b  c  d  e  f  g  h   (vor dem Zug, Großbuchstaben sind Weiß)')
  out.push(`Bewertung nach dem Zug: ${scoreText(node.chosen.score)}, Verlust ${node.chosen.loss.toFixed(1)}. Engine-Variante: ${uciLineToSan(node.fen, node.chosen.pv.slice(0, 9)).join(' ')}`)
  out.push(`Andere gute Züge: ${node.candidates.filter((c) => c.san !== node.san).map((c) => `${c.san} (−${c.loss.toFixed(1)})`).join(', ') || 'keine'}`)

  const list = (fen: string, color: 'w' | 'b') =>
    hanging(fen, color).map((p) => `${pieceName(p.type)} ${p.square} (${p.gain})`).join(', ') || 'nichts'
  out.push(`Hing vor dem Zug: Weiß ${list(node.fen, 'w')}; Schwarz ${list(node.fen, 'b')}`)
  if (!after.isGameOver()) {
    out.push(`Hängt nach dem Zug: Weiß ${list(after.fen(), 'w')}; Schwarz ${list(after.fen(), 'b')}`)
    const target = after.get(move.to)!
    const hits = after
      .board()
      .flat()
      .filter((p) => p && p.color !== target.color && after.attackers(p.square, target.color).includes(move.to))
      .map((p) => `${pieceName(p!.type)} ${p!.square}`)
    out.push(`Die gezogene Figur greift an: ${hits.join(', ') || 'keine Figur'}${after.isCheck() ? ' (Schach)' : ''}`)
    const fork = forkTargets(after, move.to)
    if (fork.length > 1) out.push(`Gabel: ${fork.map((f) => f.square).join(', ')}`)
    const passed = passMove(after.fen())
    if (passed) {
      const [threat] = await scratch.search(posKey(passed), { depth: 14 })
      if (threat) {
        out.push(`Würde Schwarz aussetzen, käme: ${uciLineToSan(passed, threat.pv.slice(0, 5)).join(' ')} (${scoreText(threat.score)})`)
      }
    }
  }
  const before = passMove(node.fen)
  if (before) {
    const [danger] = await scratch.search(posKey(before), { depth: 14 })
    if (danger) out.push(`Schwarz drohte vorher: ${uciLineToSan(before, danger.pv.slice(0, 4)).join(' ')} (${scoreText(danger.score)} für Schwarz)`)
  }
  const replies = [...(tree.black.get(node.childKey)?.replies ?? [])].sort((a, b) => b.share - a.share)
  if (!node.end && replies.length) {
    out.push(
      `Antworten von Schwarz: ${replies
        .map((r) => `${r.san} ${(r.share * 100).toFixed(0)} % (dann ${tree.white.get(r.childKey)?.san ?? '?'})`)
        .join(', ')}`,
    )
  }
  for (const wrong of node.popular) {
    if (wrong.loss <= BLUE_MAX_LOSS) continue
    out.push(
      `FEHLERTEXT NÖTIG X ${wrong.san}: Verlust ${wrong.loss.toFixed(1)}, danach ${scoreText(wrong.score)}, Bestrafung: ${uciLineToSan(node.fen, wrong.pv.slice(0, 7)).join(' ')}`,
    )
  }
  out.push(`FEN vorher: ${keyToFen(node.key)}`)
  console.log(out.join('\n') + '\n')
}
