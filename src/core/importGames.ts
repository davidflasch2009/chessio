import { Chess } from 'chess.js'
import type { Side } from './chess'

export interface ImportedGame {
  /** Eindeutig, damit dieselbe Partie nur einmal gespeichert wird. */
  id: string
  white: string
  black: string
  side: Side
  /** Zeitpunkt des Partieendes in Millisekunden, falls bekannt. */
  playedAt: number | null
  result: string
  url: string | null
  moves: string[]
}

/** Dauerhafte Fehler lohnen keinen neuen Versuch, zum Beispiel ein unbekannter Benutzername. */
export class ImportError extends Error {
  constructor(
    readonly reason: 'unbekannt' | 'nicht erreichbar',
    message: string,
  ) {
    super(message)
  }
}

export interface ImportDeps {
  fetch: (url: string) => Promise<Response>
  sleep: (ms: number) => Promise<void>
}

export const IMPORT_MONTHS = 3
const MAX_TRIES = 3
const FIRST_PAUSE_MS = 2000
const API = 'https://api.chess.com/pub/player'

/** Holt JSON mit bis zu 3 Versuchen und wachsender Pause. CORS-Fehler kommen als Netzwerkfehler an. */
async function getJson(url: string, deps: ImportDeps): Promise<unknown> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await deps.fetch(url)
      if (response.ok) return await response.json()
      if (response.status === 404 || response.status === 410) {
        throw new ImportError('unbekannt', 'Diesen Benutzernamen gibt es auf chess.com nicht.')
      }
    } catch (error) {
      if (error instanceof ImportError) throw error
    }
    if (attempt >= MAX_TRIES) {
      throw new ImportError('nicht erreichbar', 'chess.com antwortet gerade nicht. Du kannst Partien als PGN einfügen.')
    }
    await deps.sleep(FIRST_PAUSE_MS * 2 ** (attempt - 1))
  }
}

interface ApiGame {
  url?: string
  pgn?: string
  rules?: string
  end_time?: number
}

/** Holt die letzten Monatsarchive, strikt nacheinander. */
export async function fetchGames(username: string, deps: ImportDeps): Promise<ImportedGame[]> {
  const name = encodeURIComponent(username.trim().toLowerCase())
  const list = (await getJson(`${API}/${name}/games/archives`, deps)) as { archives?: unknown }
  const archives = Array.isArray(list.archives) ? list.archives.filter((a) => typeof a === 'string') : []
  const games: ImportedGame[] = []
  for (const url of archives.slice(-IMPORT_MONTHS)) {
    const month = (await getJson(url.replace(/^http:/, 'https:'), deps)) as { games?: ApiGame[] }
    for (const game of month.games ?? []) {
      if (game.rules !== 'chess' || !game.pgn) continue
      const parsed = parseGame(game.pgn, username)
      if (!parsed) continue
      games.push({
        ...parsed,
        id: game.url ?? parsed.id,
        url: game.url ?? parsed.url,
        playedAt: game.end_time ? game.end_time * 1000 : parsed.playedAt,
      })
    }
  }
  return dedupe(games)
}

/** Teilt einen Text mit einer oder mehreren Partien in einzelne PGN. */
export function splitPgn(text: string): string[] {
  const clean = text.replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '').trim()
  if (!clean) return []
  // Eine neue Partie beginnt mit einer Kopfzeile oder wieder mit Zug 1, wenn davor schon Züge standen.
  const games: string[] = []
  let current: string[] = []
  let movesSeen = false
  let inComment = false
  for (const line of clean.split('\n')) {
    const header = !inComment && /^\s*\[\w+\s+"/.test(line)
    const firstMove = !inComment && /^\s*1\.(?!\s*\.)/.test(line)
    if ((header || firstMove) && movesSeen) {
      games.push(current.join('\n').trim())
      current = []
      movesSeen = false
    }
    if (!header && line.trim()) movesSeen = true
    if (!header) inComment = line.lastIndexOf('{') === line.lastIndexOf('}') ? inComment : line.lastIndexOf('{') > line.lastIndexOf('}')
    current.push(line)
  }
  games.push(current.join('\n').trim())
  return games.filter(Boolean)
}

/** Liest eine PGN. Gibt null zurück, wenn sie kaputt ist oder kein Standardschach. */
export function parseGame(pgn: string, username: string): ImportedGame | null {
  const chess = new Chess()
  try {
    chess.loadPgn(pgn)
  } catch {
    return null
  }
  const headers = chess.getHeaders()
  const variant = headers.Variant?.toLowerCase()
  if ((variant && variant !== 'standard' && variant !== 'chess') || headers.SetUp === '1' || headers.FEN) return null
  const moves = chess.history()
  if (!moves.length) return null
  const white = headers.White ?? '?'
  const black = headers.Black ?? '?'
  const me = username.trim().toLowerCase()
  // Ohne passenden Namen gilt Weiß als der eigene Spieler, denn der Kurs ist für Weiß.
  const side: Side = me && black.toLowerCase() === me && white.toLowerCase() !== me ? 'black' : 'white'
  const url = [headers.Link, headers.Site].find((v) => v?.startsWith('http')) ?? null
  const playedAt = parseDate(headers.UTCDate ?? headers.Date, headers.UTCTime ?? headers.EndTime)
  return {
    id: url ?? `${white}|${black}|${headers.UTCDate ?? headers.Date ?? ''}|${moves.join(' ')}`,
    white,
    black,
    side,
    playedAt,
    result: headers.Result ?? '*',
    url,
    moves,
  }
}

function parseDate(date: string | null | undefined, time: string | null | undefined): number | null {
  const match = date?.match(/^(\d{4})\.(\d{2})\.(\d{2})$/)
  if (!match) return null
  const clock = time?.match(/^(\d{2}):(\d{2}):(\d{2})/)
  const value = Date.UTC(+match[1]!, +match[2]! - 1, +match[3]!, +(clock?.[1] ?? 0), +(clock?.[2] ?? 0), +(clock?.[3] ?? 0))
  return Number.isNaN(value) ? null : value
}

export function parsePgnText(text: string, username: string): { games: ImportedGame[]; skipped: number } {
  const parts = splitPgn(text)
  const games = parts.map((p) => parseGame(p, username)).filter((g) => g !== null)
  return { games: dedupe(games), skipped: parts.length - games.length }
}

function dedupe(games: ImportedGame[]): ImportedGame[] {
  return [...new Map(games.map((g) => [g.id, g])).values()]
}
