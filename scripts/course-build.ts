import { writeFileSync } from 'node:fs'
import { PATHS } from './config'
import { buildCourse, writeSelection } from './lib/build'
import { CachedEngine } from './lib/engine'
import { Explorer } from './lib/explorer'
import { writeReport } from './lib/report'

/** Baut src/course.json, data/auswahl.json und data/bericht.md. */
const explorer = new Explorer()
const engine = new CachedEngine(2)
try {
  const { course, trees, problems } = await buildCourse(explorer, engine)
  writeFileSync(PATHS.course, JSON.stringify(course) + '\n')
  writeSelection(trees)
  writeReport(trees)
  for (const problem of problems) console.warn(`Achtung: ${problem}`)
  for (const chapter of course.chapters) {
    const moves = Object.values(chapter.nodes).filter((n) => n.move)
    const open = moves.filter((n) => !n.move!.short).length
    console.log(`${chapter.id}: ${chapter.units.length} Einheiten, ${moves.length} Kurszüge${open ? `, ${open} ohne Erklärung` : ''}`)
  }
} finally {
  engine.stop()
}
