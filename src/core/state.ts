import type { BotLevel } from './bot'
import type { MixedSnapshot, ReviewSnapshot } from './flow'
import type { GameMistake } from './gameReview'
import type { Grade } from './grading'
import type { ImportedGame } from './importGames'
import type { StoredCard } from './learning'
import type { UnitProgress } from './progress'
import type { Report } from './reports'

export type Appearance = 'dunkel' | 'hell' | 'auto'
export const APPEARANCES: Record<Appearance, string> = { dunkel: 'Dunkel', hell: 'Hell', auto: 'Automatisch' }

/** Alles, was dauerhaft gespeichert wird. */
export interface Settings {
  username: string
  botLevel: BotLevel
  /** Der Gegner zieht erst nach einem Tipp. */
  selfPaced: boolean
  sound: boolean
  appearance: Appearance
  /** Von Hand geöffnete Zusatzkapitel. */
  openedChapters: string[]
  firstUseAt: number
  lastExportAt: number | null
}

export const defaultSettings = (now: number): Settings => ({
  username: '',
  botLevel: 'leicht',
  selfPaced: false,
  sound: true,
  appearance: 'dunkel',
  openedChapters: [],
  firstUseAt: now,
  lastExportAt: null,
})

/** Eine laufende Partie gegen den Bot. */
export interface BotGame {
  id: string
  mode: 'test' | 'free'
  level: BotLevel
  startedAt: number
  moves: string[]
  /** Halbzüge, die beim Start schon auf dem Brett waren. Dahinter kann man nicht zurücknehmen. */
  fixedPlies: number
  resigned: boolean
}

export interface GameRecord extends ImportedGame {
  source: 'chesscom' | 'pgn' | 'test'
  resigned?: boolean
  /** Hat diese Partie schon eine Karte auf „bald wieder“ gesetzt oder gutgeschrieben? */
  counted: boolean
  /** Gröbste Fehler laut Engine, null solange nicht geprüft. */
  mistakes: GameMistake[] | null
  /** Bewertung der eigenen Abweichung, null solange nicht geprüft oder nicht abgewichen. */
  deviationGrade: Grade | null
}

export interface Sessions {
  review: ReviewSnapshot | null
  mixed: MixedSnapshot | null
  game: BotGame | null
}

export const emptySessions = (): Sessions => ({ review: null, mixed: null, game: null })

export interface AppData {
  settings: Settings
  sessions: Sessions
  cards: StoredCard[]
  units: UnitProgress[]
  reports: Report[]
  games: GameRecord[]
}

/** Nach so vielen Tagen ohne Export erinnert die Startseite an das Backup. */
export const BACKUP_REMINDER_DAYS = 14

export function needsBackup(settings: Settings, hasProgress: boolean, now: number): boolean {
  const since = settings.lastExportAt ?? settings.firstUseAt
  return hasProgress && now - since > BACKUP_REMINDER_DAYS * 86_400_000
}
