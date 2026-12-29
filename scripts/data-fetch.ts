import { CHAPTERS } from '../content/chapters'
import { CachedEngine } from './lib/engine'
import { Explorer } from './lib/explorer'
import { buildTree, unitPaths } from './lib/tree'

/**
 * Holt alle Explorer-Daten und Bewertungen, die der Kurs braucht. Alles wird in
 * data/ gespeichert, ein Neustart macht dort weiter.
 * Aufruf: npm run data:fetch [-- --ply=11] [-- --chapter=ruhig]
 */
const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1]
const maxPly = arg('ply') ? Number(arg('ply')) : undefined
const only = arg('chapter')?.split(',')

const explorer = new Explorer({ online: true })
const engine = new CachedEngine(2)
try {
  for (const def of CHAPTERS.filter((c) => !only || only.includes(c.id))) {
    const tree = await buildTree(def, explorer, engine, {
      ...(maxPly ? { maxPly } : {}),
      onLayer: ({ chapter, ply, white, black }) =>
        console.log(
          `${new Date().toISOString().slice(11, 19)} ${chapter} Halbzug ${ply}: ${white} weiße, ${black} schwarze Stellungen` +
            ` (neu: ${explorer.fetched} Abfragen, ${engine.computed} Rechnungen)`,
        ),
    })
    console.log(`${def.id}: ${unitPaths(tree).length} Einheiten`)
  }
} finally {
  engine.stop()
}
