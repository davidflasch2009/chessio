import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { START_FEN } from '../../src/core/chess'
import { newCard, Scheduler } from '../../src/core/learning'
import { needsBackup, defaultSettings, type GameRecord } from '../../src/core/state'
import { BackupError, createBackup, parseBackup } from '../../src/storage/backup'
import { Store } from '../../src/storage/db'

const NOW = Date.UTC(2026, 0, 10, 12)
let counter = 0
const freshName = () => `test-${counter++}`

async function filled(name = freshName()): Promise<Store> {
  const store = await Store.open(name, NOW)
  const scheduler = await Scheduler.create()
  store.saveSettings({ username: 'testspieler', botLevel: 'mittel' })
  store.saveCard(scheduler.rate(newCard('a|x', 'a', 'x', 'e4'), 'good', NOW))
  store.saveCard(newCard('a|y', 'a', 'y', 'd4'))
  store.saveSession('lesson', { lessonId: 'l', phase: 'redo', todo: [1], redo: [0], attempt: { first: 'again', hintUsed: false, hadRed: true } })
  store.saveReport({ id: 'r1', createdAt: NOW, fen: 'f', path: ['e4'], move: 'e4', shownText: 't', note: 'n' })
  const game: GameRecord = {
    id: 'g1',
    white: 'testspieler',
    black: 'b',
    side: 'white',
    playedAt: NOW,
    result: '1-0',
    url: null,
    moves: ['e4', 'e5'],
    source: 'pgn',
    counted: true,
    mistakes: [{ ply: 0, fen: START_FEN, played: 'e4', better: 'd4', loss: 20, playedLine: ['e4'], betterLine: ['d4'] }],
    deviationGrade: { color: 'blue', loss: 2 },
  }
  store.saveGame(game)
  store.saveSession('review', { current: 'a|x', position: 3, redo: [{ cardId: 'a|y', wait: 2 }], done: 4, attempt: null })
  store.saveSession('game', { id: 'p', mode: 'test', level: 'leicht', startedAt: NOW, moves: ['e4'], fixedPlies: 0, resigned: false })
  await store.flush()
  return store
}

describe('Speicher', () => {
  it('behält alles nach einem Neustart', async () => {
    const name = freshName()
    const store = await filled(name)
    const before = store.snapshot()
    store.close()
    expect((await Store.open(name, NOW + 5)).snapshot()).toEqual(before)
  })

  it('verbindet sich neu, wenn die Verbindung im Hintergrund verloren ging', async () => {
    const name = freshName()
    const store = await filled(name)
    const errors: unknown[] = []
    store.onError = (error) => errors.push(error)
    store.close()
    store.saveCard(newCard('a|neu', 'a', 'neu', 'Nf3'))
    store.deleteCard('a|y')
    store.saveSettings({ botLevel: 'schwer' })
    await store.flush()
    store.saveCard(newCard('a|z', 'a', 'z', 'c4'))
    await store.flush()
    expect(errors).toEqual([])
    const loaded = (await Store.open(name, NOW)).snapshot()
    expect(loaded.cards.map((c) => c.id)).toEqual(['a|neu', 'a|x', 'a|z'])
    expect(loaded.settings.botLevel).toBe('schwer')
    expect(loaded.sessions).toEqual(store.sessions)
  })

  it('spielt ein Backup auch nach verlorener Verbindung ein', async () => {
    const name = freshName()
    const store = await filled(name)
    const data = { ...store.snapshot(), cards: [] }
    store.close()
    await store.replaceAll(data)
    expect((await Store.open(name, NOW)).snapshot()).toEqual(data)
  })
})

describe('Backup', () => {
  it('ergibt nach Export und Import denselben Stand', async () => {
    const store = await filled()
    const { name, text } = createBackup(store.snapshot(), new Date(2026, 0, 10))
    expect(name).toBe('chessio-backup-2026-01-10.json')
    const target = await Store.open(freshName(), NOW)
    target.saveCard(newCard('weg|z', 'weg', 'z', 'a3'))
    await target.replaceAll(parseBackup(text).data)
    expect(target.snapshot()).toEqual(store.snapshot())
  })

  it('liest auch Backups aus Version 1', async () => {
    const { settings, sessions, ...rest } = (await filled()).snapshot()
    const old = {
      ...rest,
      settings: { ...settings, openedChapters: ['evans'] },
      sessions: { review: sessions.review, mixed: null, game: null },
      units: [{ id: 'u1', passedAt: NOW, snapshot: null, updatedAt: NOW }],
    }
    const { data } = parseBackup(JSON.stringify({ app: 'chessio', version: 1, exportedAt: '', data: old }))
    expect(data.cards).toEqual(rest.cards)
    expect(data.sessions).toEqual({ ...old.sessions, lesson: null })
    expect(data).not.toHaveProperty('units')
  })

  it('übersteht auch das Neuladen nach dem Import', async () => {
    const store = await filled()
    const name = freshName()
    const target = await Store.open(name, NOW)
    await target.replaceAll(parseBackup(createBackup(store.snapshot(), new Date(NOW)).text).data)
    target.close()
    expect((await Store.open(name, NOW)).snapshot()).toEqual(store.snapshot())
  })

  it('ändert bei kaputten Dateien nichts', async () => {
    const store = await filled()
    const before = store.snapshot()
    const good = JSON.parse(createBackup(before, new Date(NOW)).text) as { data: Record<string, unknown> }
    const broken = [
      '',
      'kein json',
      '{}',
      'null',
      '[]',
      JSON.stringify({ app: 'anders', version: 1, data: {} }),
      JSON.stringify({ ...good, version: 99 }),
      JSON.stringify({ ...good, data: { ...good.data, cards: [{ id: 1 }] } }),
      JSON.stringify({ ...good, data: { ...good.data, sessions: { lesson: { lessonId: 1 } } } }),
      JSON.stringify({ ...good, data: { ...good.data, games: undefined } }),
      JSON.stringify({ ...good, data: { ...good.data, settings: { botLevel: 'unmöglich' } } }),
      // Eine offene Partie mit unmöglichen Zügen ließe sich später nicht mehr öffnen.
      JSON.stringify({ ...good, data: { ...before, sessions: { ...before.sessions, game: { ...before.sessions.game!, moves: ['e4', 'Ke4'] } } } }),
      JSON.stringify({ ...good, data: { ...before, games: [{ ...before.games[0]!, moves: ['e5'] }] } }),
      createBackup(before, new Date(NOW)).text.slice(0, -40),
    ]
    for (const text of broken) expect(() => parseBackup(text), text.slice(0, 60)).toThrow(BackupError)
    expect(store.snapshot()).toEqual(before)
  })

  it('macht einen halb geschriebenen Import rückgängig', async () => {
    const name = freshName()
    const store = await filled(name)
    const before = store.snapshot()
    // Ein Eintrag ohne Schlüssel lässt IndexedDB mitten im Vorgang scheitern.
    const bad = { ...before, cards: [], games: [{} as GameRecord] }
    await expect(store.replaceAll(bad)).rejects.toBeTruthy()
    expect(store.snapshot()).toEqual(before)
    store.close()
    expect((await Store.open(name, NOW)).snapshot()).toEqual(before)
  })

  it('erinnert erst nach 14 Tagen und nur mit Fortschritt', () => {
    const settings = defaultSettings(NOW)
    const day = 86_400_000
    expect(needsBackup(settings, true, NOW + 13 * day)).toBe(false)
    expect(needsBackup(settings, true, NOW + 15 * day)).toBe(true)
    expect(needsBackup(settings, false, NOW + 15 * day)).toBe(false)
    expect(needsBackup({ ...settings, lastExportAt: NOW + 10 * day }, true, NOW + 15 * day)).toBe(false)
  })
})
