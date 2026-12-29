import { existsSync, readFileSync } from 'node:fs'
import { keyToFen, type PosKey } from '../../src/core/chess'
import { EXPLORER, PATHS } from '../config'
import { JsonlCache } from './jsonl'

/** Eine Explorer-Antwort, gekürzt auf das, was der Kurs braucht: [san, uci, weiß, remis, schwarz]. */
export interface ExplorerEntry {
  key: PosKey
  moves: [san: string, uci: string, white: number, draws: number, black: number][]
  /** Alle Partien in der Stellung, auch die mit Zügen außerhalb der Liste. */
  games: number
}

interface ExplorerResponse {
  white: number
  draws: number
  black: number
  moves: { san: string; uci: string; white: number; draws: number; black: number }[]
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function readToken(): string {
  const fromEnv = process.env.LICHESS_TOKEN
  if (fromEnv) return fromEnv
  const line = existsSync('.env.local')
    ? readFileSync('.env.local', 'utf8').match(/^LICHESS_TOKEN=(\S+)/m)?.[1]
    : undefined
  if (!line) throw new Error('LICHESS_TOKEN fehlt. Trage ihn in .env.local ein.')
  return line
}

export class Explorer {
  readonly cache = new JsonlCache<ExplorerEntry>(PATHS.explorer, (e) => e.key)
  private queue: Promise<unknown> = Promise.resolve()
  private lastRequest = 0
  fetched = 0

  /** Nur `data:fetch` darf online gehen, damit nie zwei Skripte gleichzeitig anfragen. */
  constructor(private readonly options: { online: boolean } = { online: false }) {}

  get(key: PosKey): ExplorerEntry | undefined {
    return this.cache.get(key)
  }

  /** Holt eine Stellung. Anfragen laufen strikt nacheinander. */
  fetch(key: PosKey): Promise<ExplorerEntry> {
    const cached = this.cache.get(key)
    if (cached) return Promise.resolve(cached)
    if (!this.options.online) return Promise.reject(new Error(`Keine Explorer-Daten zu ${key}. Bitte npm run data:fetch`))
    const job = this.queue.then(() => this.cache.get(key) ?? this.request(key))
    this.queue = job.catch(() => undefined)
    return job
  }

  private async request(key: PosKey): Promise<ExplorerEntry> {
    const params = new URLSearchParams({ ...EXPLORER.params, fen: keyToFen(key) })
    const token = readToken()
    for (let attempt = 1; ; attempt++) {
      const wait = this.lastRequest + EXPLORER.minGapMs - Date.now()
      if (wait > 0) await sleep(wait)
      this.lastRequest = Date.now()
      let status: string
      try {
        const response = await fetch(`${EXPLORER.url}?${params}`, {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(30_000),
        })
        if (response.ok) {
          const body = (await response.json()) as ExplorerResponse
          const entry: ExplorerEntry = {
            key,
            games: body.white + body.draws + body.black,
            moves: body.moves.map((m) => [m.san, m.uci, m.white, m.draws, m.black]),
          }
          this.cache.add(entry)
          this.fetched++
          return entry
        }
        status = `HTTP ${response.status}`
        if (response.status === 401 || response.status === 400) attempt = 99
      } catch (error) {
        status = error instanceof Error ? error.name : 'Netzwerkfehler'
      }
      if (attempt >= 6) throw new Error(`Explorer: ${status} bei ${key}`)
      console.warn(`Explorer: ${status}, neuer Versuch in 65 s`)
      await sleep(EXPLORER.wait429Ms)
    }
  }
}

export function gamesOf(move: ExplorerEntry['moves'][number]): number {
  return move[2] + move[3] + move[4]
}
