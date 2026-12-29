import { writeFileSync } from 'node:fs'
import { CHAPTER_TEXTS } from '../../content/texte'
import { BLUE_MAX_LOSS, scoreText } from '../../src/core/score'
import { LIMITS, PATHS } from '../config'
import { unitPaths, type ChapterTree } from './tree'

/**
 * Anteil der Partien nach 3.Bc4, die nach dem schwarzen Zug `move` noch im Kurs sind
 * oder deren Variante schon ordentlich zu Ende ist. Weiß spielt immer den Kurszug.
 */
export function coverage(trees: ChapterTree[], move: number): number {
  let total = 0
  for (const tree of trees) {
    const walk = (key: string, reach: number): void => {
      const black = tree.black.get(key)
      const white = tree.white.get(key)
      if (white) {
        if (white.end) total += reach
        else walk(white.childKey, reach)
      } else if (black) {
        for (const reply of black.replies) {
          if (black.moveNumber >= move) total += reach * reply.share
          else walk(reply.childKey, reach * reply.share)
        }
      }
    }
    walk(tree.root, 1)
  }
  return total
}

const percent = (value: number) => `${(value * 100).toFixed(1).replace('.', ',')} %`

export function writeReport(trees: Map<string, ChapterTree>): void {
  const all = [...trees.values()]
  const main = all.filter((t) => !t.def.bonus)
  const count = (list: ChapterTree[]) => list.reduce((sum, t) => sum + unitPaths(t).length, 0)
  const out: string[] = [
    '# Bericht zum Kurs',
    '',
    'Erzeugt von `npm run course:build`. Häufigkeiten: Lichess, Blitz und Rapid, Wertung unter 1400. Bewertungen: Stockfish 19 lite, Tiefe 20.',
    '',
    '## Umfang',
    '',
    '| Kapitel | Einheiten | Kurszüge | Schwarze Stellungen | Enden |',
    '|---|---|---|---|---|',
  ]
  for (const tree of all) {
    const ends = new Map<string, number>()
    for (const node of tree.white.values()) if (node.end) ends.set(node.end, (ends.get(node.end) ?? 0) + 1)
    const title = CHAPTER_TEXTS[tree.def.id]?.title ?? tree.def.id
    out.push(
      `| ${title}${tree.def.bonus ? ' (Zusatz)' : ''} | ${unitPaths(tree).length} | ${tree.white.size} | ${tree.black.size} | ` +
        `${[...ends].map(([end, n]) => `${n}× ${end}`).join(', ')} |`,
    )
  }
  out.push('', `**Hauptkurs: ${count(main)} Einheiten.** Mit Zusatzkapiteln: ${count(all)}.`, '')
  const early = (list: ChapterTree[]) =>
    list.reduce((sum, t) => sum + [...t.black.values()].reduce((n, b) => n + b.skippedEarly, 0), 0)
  if (LIMITS.minReachEarly > 0) {
    out.push(
      `Zusätzliche Grenze: Bis Zug ${LIMITS.reachFromMove - 1} muss die ganze Zugfolge in mindestens ${percent(LIMITS.minReachEarly)} der Partien nach 3.Bc4 vorkommen. ` +
        `Ohne diese Grenze hätte der Hauptkurs mindestens ${count(main) + early(main)} Einheiten, denn sie lässt ${early(main)} schwarze Züge weg.`,
      '',
    )
  }
  out.push(
    `Grenzwerte: Anteil je Stellung ab ${percent(LIMITS.minShare)}, ganze Zugfolge ab Zug ${LIMITS.reachFromMove} mindestens ${percent(LIMITS.minReach)}, dort mindestens ${LIMITS.minGames} Partien.`,
  )
  out.push('', '## Abdeckung im Hauptkurs', '', 'Anteil der Partien nach 3.Bc4, in denen Schwarz bis zu diesem Zug im Kurs bleibt oder die Variante schon zu Ende ist, wenn du immer den Kurszug spielst.', '', '| bis Zug | Abdeckung |', '|---|---|')
  for (const move of [4, 6, 8, 10]) {
    // Der letzte Zug des Kurses ist der zehnte von Weiß. Danach gibt es keinen schwarzen mehr.
    out.push(`| ${move} | ${percent(coverage(main, move === 10 ? 9 : move))} |`)
  }
  out.push('', '## Auffällige Züge', '')
  const odd: string[] = []
  for (const tree of all) {
    for (const node of tree.white.values()) {
      const text = `${tree.def.id}: ${node.path.join(' ')} **${node.san}** (${scoreText(node.chosen.score)}, Verlust ${node.chosen.loss.toFixed(1)}, ${node.source})`
      const limit = node.source === 'vorgabe' || tree.def.bonus ? LIMITS.maxLossFixed : LIMITS.maxLossChosen
      if (node.chosen.loss > limit) odd.push(`- **Über der Grenze von ${limit}:** ${text}`)
      else if (node.chosen.loss > 4) odd.push(`- Deutlich schwächer als der beste Zug ${node.candidates[0]!.san}: ${text}`)
      else if (node.source === 'vorgabe' && node.chosen.loss > BLUE_MAX_LOSS) odd.push(`- ${text}`)
      if (!tree.def.bonus && 'cp' in node.chosen.score && node.chosen.score.cp < -50) {
        odd.push(`- Weiß steht schlechter: ${text}`)
      }
    }
  }
  out.push(...(odd.length ? odd : ['Keine.']), '')
  writeFileSync(PATHS.report, out.join('\n'))
}
