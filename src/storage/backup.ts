import { Chess } from 'chess.js'
import { BOT_LEVELS } from '../core/bot'
import { START_FEN, tryMove } from '../core/chess'
import { APPEARANCES, defaultSettings, emptySessions, type AppData } from '../core/state'

export const BACKUP_VERSION = 1

interface BackupFile {
  app: 'chessio'
  version: number
  exportedAt: string
  data: AppData
}

export function createBackup(data: AppData, now: Date): { name: string; text: string } {
  const file: BackupFile = { app: 'chessio', version: BACKUP_VERSION, exportedAt: now.toISOString(), data }
  const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-')
  return { name: `chessio-backup-${day}.json`, text: JSON.stringify(file, null, 1) }
}

export class BackupError extends Error {}

type Check = (value: unknown) => boolean
const str: Check = (v) => typeof v === 'string'
const num: Check = (v) => typeof v === 'number' && Number.isFinite(v)
const bool: Check = (v) => typeof v === 'boolean'
const nullable =
  (check: Check): Check =>
  (v) =>
    v === null || check(v)
const list =
  (check: Check): Check =>
  (v) =>
    Array.isArray(v) && v.every(check)
const record =
  (fields: Record<string, Check>): Check =>
  (v) =>
    typeof v === 'object' && v !== null && Object.entries(fields).every(([k, check]) => check((v as Record<string, unknown>)[k]))
const optional =
  (check: Check): Check =>
  (v) =>
    v === undefined || check(v)

/** Eine Zugfolge, die sich von `fen` aus wirklich spielen lässt. */
const legal = (moves: unknown, fen: unknown = START_FEN): boolean => {
  if (!list(str)(moves) || typeof fen !== 'string') return false
  try {
    const chess = new Chess(fen)
    return (moves as string[]).every((san) => tryMove(chess, san))
  } catch {
    return false
  }
}
const all =
  (...checks: Check[]): Check =>
  (v) =>
    checks.every((check) => check(v))

const attempt = nullable(
  record({ first: nullable((v) => v === 'good' || v === 'hard' || v === 'again'), hintUsed: bool, hadRed: bool }),
)
const unitSnapshot = record({
  unitId: str,
  part: (v) => v === 'learn' || v === 'play',
  position: num,
  autoUntil: num,
  clean: bool,
  attempt,
})
const level: Check = (v) => typeof v === 'string' && v in BOT_LEVELS

const DATA = {
  settings: record({
    username: str,
    botLevel: level,
    selfPaced: bool,
    sound: bool,
    appearance: optional((v) => typeof v === 'string' && v in APPEARANCES),
    openedChapters: list(str),
    firstUseAt: num,
    lastExportAt: nullable(num),
  }),
  sessions: record({
    review: nullable(
      record({
        current: nullable(str),
        position: num,
        redo: list(record({ cardId: str, wait: num })),
        done: num,
        attempt,
      }),
    ),
    mixed: nullable(record({ chapterId: str, moves: legal, pending: nullable(str), attempt, lines: num })),
    game: nullable(
      record({
        id: str,
        mode: (v) => v === 'test' || v === 'free',
        level,
        startedAt: num,
        moves: legal,
        fixedPlies: num,
        resigned: bool,
      }),
    ),
  }),
  cards: list(
    record({
      id: str,
      chapterId: str,
      key: str,
      san: str,
      due: nullable(num),
      memory: nullable(
        record({ stability: num, difficulty: num, dueAt: num, lastReviewAt: nullable(num), reps: num, lapses: num }),
      ),
    }),
  ),
  units: list(record({ id: str, passedAt: nullable(num), snapshot: nullable(unitSnapshot), updatedAt: num })),
  reports: list(record({ id: str, createdAt: num, fen: str, path: list(str), move: str, shownText: str, note: str })),
  games: list(
    record({
      id: str,
      white: str,
      black: str,
      side: (v) => v === 'white' || v === 'black',
      playedAt: nullable(num),
      result: str,
      url: nullable(str),
      moves: legal,
      source: (v) => v === 'chesscom' || v === 'pgn' || v === 'test',
      resigned: optional(bool),
      counted: bool,
      mistakes: nullable(
        list(
          all(record({ ply: num, fen: str, played: str, better: str, loss: num }), (v) => {
            const { fen, playedLine, betterLine } = v as Record<string, unknown>
            return legal(playedLine, fen) && legal(betterLine, fen)
          }),
        ),
      ),
      deviationGrade: nullable(record({ color: str, loss: nullable(num) })),
    }),
  ),
} satisfies Record<keyof AppData, Check>

const LABELS: Record<keyof AppData, string> = {
  settings: 'Einstellungen',
  sessions: 'angefangene Übungen',
  cards: 'Karten',
  units: 'Fortschritt',
  reports: 'Meldungen',
  games: 'Partien',
}

/** Prüft eine Backup-Datei vollständig, bevor irgendetwas geändert wird. */
export function parseBackup(text: string): { exportedAt: string; data: AppData } {
  let file: Partial<BackupFile>
  try {
    file = JSON.parse(text) as Partial<BackupFile>
  } catch {
    throw new BackupError('Die Datei ist beschädigt und lässt sich nicht lesen.')
  }
  if (typeof file !== 'object' || file === null || file.app !== 'chessio' || !file.data) {
    throw new BackupError('Das ist kein Chessio-Backup.')
  }
  if (typeof file.version !== 'number' || file.version > BACKUP_VERSION) {
    throw new BackupError('Das Backup stammt aus einer neueren Version. Aktualisiere zuerst die App.')
  }
  const data: AppData = {
    ...file.data,
    settings: { ...defaultSettings(Date.now()), ...file.data.settings },
    sessions: { ...emptySessions(), ...file.data.sessions },
  }
  for (const key of Object.keys(DATA) as (keyof AppData)[]) {
    if (!DATA[key](data[key])) throw new BackupError(`Im Backup stimmt etwas nicht: ${LABELS[key]}.`)
  }
  const { settings, sessions, cards, units, reports, games } = data
  return { exportedAt: String(file.exportedAt ?? ''), data: { settings, sessions, cards, units, reports, games } }
}
