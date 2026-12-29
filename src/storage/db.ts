import { openDB, type DBSchema, type IDBPDatabase, type IDBPTransaction, type StoreNames } from 'idb'
import type { Grade } from '../core/grading'
import type { StoredCard } from '../core/learning'
import type { UnitProgress } from '../core/progress'
import type { Report } from '../core/reports'
import {
  defaultSettings,
  emptySessions,
  type AppData,
  type GameRecord,
  type Sessions,
  type Settings,
} from '../core/state'

interface ChessioDb extends DBSchema {
  meta: { key: string; value: { key: 'settings'; value: Settings } | { key: 'sessions'; value: Sessions } }
  cards: { key: string; value: StoredCard }
  units: { key: string; value: UnitProgress }
  reports: { key: string; value: Report }
  games: { key: string; value: GameRecord }
  grades: { key: string; value: { id: string; grade: Grade } }
}

type Migration = (
  db: IDBPDatabase<ChessioDb>,
  tx: IDBPTransaction<ChessioDb, StoreNames<ChessioDb>[], 'versionchange'>,
) => void

/** Eine Migration pro Version. Neue Versionen hinten anhängen, alte nie ändern. */
const MIGRATIONS: Migration[] = [
  (db) => {
    db.createObjectStore('meta', { keyPath: 'key' })
    for (const name of ['cards', 'units', 'reports', 'games', 'grades'] as const) {
      db.createObjectStore(name, { keyPath: 'id' })
    }
  },
]

export const DB_VERSION = MIGRATIONS.length

type Db = IDBPDatabase<ChessioDb>
const STORES = ['meta', 'cards', 'units', 'reports', 'games'] as const

const connect = (name: string): Promise<Db> =>
  openDB<ChessioDb>(name, DB_VERSION, {
    upgrade(database, oldVersion, _newVersion, tx) {
      for (const migrate of MIGRATIONS.slice(oldVersion)) migrate(database, tx)
    },
    blocking(_current, _blocked, event) {
      ;(event.target as IDBDatabase).close()
    },
  })

/** Ersetzt in einem Vorgang alles durch `data`. Bei einem Fehler bleibt der alte Inhalt stehen. */
async function overwrite(db: Db, data: AppData): Promise<void> {
  const tx = db.transaction(STORES, 'readwrite')
  const jobs: Promise<unknown>[] = []
  try {
    for (const name of STORES) jobs.push(tx.objectStore(name).clear())
    jobs.push(tx.objectStore('meta').put({ key: 'settings', value: data.settings }))
    jobs.push(tx.objectStore('meta').put({ key: 'sessions', value: data.sessions }))
    for (const card of data.cards) jobs.push(tx.objectStore('cards').put(card))
    for (const unit of data.units) jobs.push(tx.objectStore('units').put(unit))
    for (const report of data.reports) jobs.push(tx.objectStore('reports').put(report))
    for (const game of data.games) jobs.push(tx.objectStore('games').put(game))
    await Promise.all([...jobs, tx.done])
  } catch (error) {
    try {
      tx.abort()
    } catch {
      // Der Vorgang ist schon abgebrochen.
    }
    await Promise.allSettled([...jobs, tx.done])
    throw error
  }
}

const isFull = (error: unknown) => error instanceof DOMException && error.name === 'QuotaExceededError'

/**
 * Hält den Stand im Arbeitsspeicher und schreibt jede Änderung sofort nach IndexedDB.
 * Lesen ist damit überall synchron.
 */
export class Store {
  settings: Settings
  sessions: Sessions = emptySessions()
  readonly cards = new Map<string, StoredCard>()
  readonly units = new Map<string, UnitProgress>()
  readonly reports = new Map<string, Report>()
  readonly games = new Map<string, GameRecord>()
  readonly grades = new Map<string, Grade>()
  /** Wird aufgerufen, wenn das Speichern scheitert, zum Beispiel weil der Platz fehlt. */
  onError: (error: unknown) => void = () => undefined
  private pending: Promise<unknown> = Promise.resolve()
  private reconnecting: Promise<void> | null = null

  private constructor(
    private readonly name: string,
    private db: Db,
    now: number,
  ) {
    this.settings = defaultSettings(now)
  }

  static async open(name = 'chessio', now = Date.now()): Promise<Store> {
    const store = new Store(name, await connect(name), now)
    await store.load()
    return store
  }

  private async load(): Promise<void> {
    const { db } = this
    const [meta, cards, units, reports, games, grades] = await Promise.all([
      db.getAll('meta'),
      db.getAll('cards'),
      db.getAll('units'),
      db.getAll('reports'),
      db.getAll('games'),
      db.getAll('grades'),
    ])
    for (const entry of meta) {
      if (entry.key === 'settings') this.settings = { ...this.settings, ...entry.value }
      else this.sessions = { ...this.sessions, ...entry.value }
    }
    if (!meta.some((m) => m.key === 'settings')) this.saveSettings({})
    for (const card of cards) this.cards.set(card.id, card)
    for (const unit of units) this.units.set(unit.id, unit)
    for (const report of reports) this.reports.set(report.id, report)
    for (const game of games) this.games.set(game.id, game)
    for (const { id, grade } of grades) this.grades.set(id, grade)
  }

  /** Wartet, bis alle bisherigen Änderungen auf der Platte sind. */
  async flush(): Promise<void> {
    await this.pending
  }

  close(): void {
    this.db.close()
  }

  private write(job: (db: Db) => Promise<unknown>): void {
    const run = async () => {
      const { db } = this
      try {
        await job(db)
      } catch (error) {
        if (isFull(error)) throw error
        await this.reconnect(db)
      }
    }
    this.pending = Promise.all([this.pending, run().catch((error: unknown) => this.onError(error))])
  }

  /**
   * iOS trennt die Verbindung manchmal, während die App im Hintergrund liegt. Dann neu verbinden
   * und den ganzen Stand aus dem Speicher schreiben, damit auch der gescheiterte Vorgang ankommt.
   */
  private async reconnect(broken: Db): Promise<void> {
    if (this.db !== broken) return this.reconnecting ?? undefined
    this.reconnecting ??= (async () => {
      try {
        broken.close()
        const db = await connect(this.name)
        // Ohne Pause dazwischen: Ab hier landet jede neue Änderung in der neuen Verbindung.
        this.db = db
        await overwrite(db, this.snapshot())
      } finally {
        this.reconnecting = null
      }
    })()
    return this.reconnecting
  }

  saveSettings(change: Partial<Settings>): void {
    this.settings = { ...this.settings, ...change }
    const value = this.settings
    this.write((db) => db.put('meta', { key: 'settings', value }))
  }

  saveSession<K extends keyof Sessions>(kind: K, value: Sessions[K]): void {
    this.sessions = { ...this.sessions, [kind]: value }
    const sessions = this.sessions
    this.write((db) => db.put('meta', { key: 'sessions', value: sessions }))
  }

  saveCard(card: StoredCard): void {
    this.cards.set(card.id, card)
    this.write((db) => db.put('cards', card))
  }

  deleteCard(id: string): void {
    this.cards.delete(id)
    this.write((db) => db.delete('cards', id))
  }

  saveUnit(unit: UnitProgress): void {
    this.units.set(unit.id, unit)
    this.write((db) => db.put('units', unit))
  }

  saveReport(report: Report): void {
    this.reports.set(report.id, report)
    this.write((db) => db.put('reports', report))
  }

  deleteReport(id: string): void {
    this.reports.delete(id)
    this.write((db) => db.delete('reports', id))
  }

  saveGame(game: GameRecord): void {
    this.games.set(game.id, game)
    this.write((db) => db.put('games', game))
  }

  saveGrade(id: string, grade: Grade): void {
    this.grades.set(id, grade)
    this.write((db) => db.put('grades', { id, grade }))
  }

  /** Momentaufnahme für das Backup. */
  snapshot(): AppData {
    return structuredClone({
      settings: this.settings,
      sessions: this.sessions,
      cards: [...this.cards.values()],
      units: [...this.units.values()],
      reports: [...this.reports.values()],
      games: [...this.games.values()],
    })
  }

  /**
   * Ersetzt den ganzen Stand in einem Vorgang. Scheitert etwas, bricht IndexedDB den
   * Vorgang ab und der alte Stand bleibt unverändert.
   */
  async replaceAll(data: AppData): Promise<void> {
    await this.flush()
    const { db } = this
    try {
      // Prüft nur, ob die Verbindung noch steht.
      db.transaction('meta')
    } catch {
      await this.reconnect(db)
    }
    await overwrite(this.db, data)
    this.settings = data.settings
    this.sessions = data.sessions
    const refill = <T extends { id: string }>(map: Map<string, T>, items: T[]) => {
      map.clear()
      for (const item of items) map.set(item.id, item)
    }
    refill(this.cards, data.cards)
    refill(this.units, data.units)
    refill(this.reports, data.reports)
    refill(this.games, data.games)
  }
}
