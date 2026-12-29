import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createRequire } from 'node:module'
import { createInterface } from 'node:readline'
import { keyToFen, type PosKey } from '../../src/core/chess'
import type { EngineLine, SearchLimits } from '../../src/core/analysis'
import { goCommand, SearchCollector } from '../../src/engine/uci'
import { PATHS } from '../config'
import { JsonlCache } from './jsonl'

const require = createRequire(import.meta.url)
const { findEngine } = require('stockfish') as { findEngine: (name: string) => string }

export interface EngineEntry {
  id: string
  lines: EngineLine[]
}

/** Ein Stockfish-Prozess, der Suchen nacheinander abarbeitet. */
class EngineProcess {
  private child: ChildProcessWithoutNullStreams | null = null
  private queue: Promise<unknown> = Promise.resolve()
  private onLine: (line: string) => void = () => undefined

  search(key: PosKey, limits: SearchLimits): Promise<EngineLine[]> {
    const job = this.queue.then(() => this.run(key, limits))
    this.queue = job.catch(() => undefined)
    return job
  }

  private start(): ChildProcessWithoutNullStreams {
    if (this.child) return this.child
    const child = spawn(process.execPath, [findEngine('lite-single')])
    createInterface({ input: child.stdout }).on('line', (line) => this.onLine(line))
    child.stdin.write('uci\nsetoption name Hash value 64\n')
    this.child = child
    return child
  }

  private run(key: PosKey, limits: SearchLimits): Promise<EngineLine[]> {
    const child = this.start()
    const collector = new SearchCollector()
    return new Promise((resolve, reject) => {
      const onExit = () => reject(new Error('Stockfish wurde beendet'))
      child.once('exit', onExit)
      this.onLine = (line) => {
        if (line.startsWith('bestmove')) {
          child.off('exit', onExit)
          resolve(collector.result().lines)
        } else collector.add(line)
      }
      child.stdin.write(
        `ucinewgame\nsetoption name MultiPV value ${limits.multiPv ?? 1}\n` +
          `position fen ${keyToFen(key)}\n${goCommand(limits)}\n`,
      )
    })
  }

  stop(): void {
    this.child?.removeAllListeners('exit')
    this.child?.kill()
    this.child = null
  }
}

/** Stockfish mit Zwischenspeicher in data/. Gleiche Anfrage, gleiches Ergebnis ohne neue Rechnung. */
export class CachedEngine {
  readonly cache: JsonlCache<EngineEntry>
  private readonly pool: EngineProcess[]
  private next = 0
  computed = 0

  constructor(size = 2, path: string = PATHS.engine) {
    this.cache = new JsonlCache<EngineEntry>(path, (e) => e.id)
    this.pool = Array.from({ length: size }, () => new EngineProcess())
  }

  static id(key: PosKey, limits: SearchLimits): string {
    const moves = limits.searchMoves ? [...limits.searchMoves].sort().join(',') : ''
    return `${key}|d${limits.depth}|n${limits.multiPv ?? 1}|${moves}`
  }

  peek(key: PosKey, limits: SearchLimits): EngineLine[] | undefined {
    return this.cache.get(CachedEngine.id(key, limits))?.lines
  }

  async search(key: PosKey, limits: SearchLimits): Promise<EngineLine[]> {
    const id = CachedEngine.id(key, limits)
    const cached = this.cache.get(id)
    if (cached) return cached.lines
    const worker = this.pool[this.next++ % this.pool.length]!
    const lines = (await worker.search(key, limits)).map((l) => ({ ...l, pv: l.pv.slice(0, 12) }))
    this.computed++
    this.cache.add({ id, lines })
    return lines
  }

  stop(): void {
    for (const worker of this.pool) worker.stop()
  }
}
