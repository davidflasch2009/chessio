import { readFileSync } from 'node:fs'
import { expect, type Page } from '@playwright/test'
import { Chess, type Move } from 'chess.js'
import { posKey, START_FEN } from '../../src/core/chess'
import { CourseIndex, type Course } from '../../src/core/course'
import { newCard, type StoredCard } from '../../src/core/learning'
import { defaultSettings, emptySessions, type AppData } from '../../src/core/state'
import { createBackup } from '../../src/storage/backup'

export const course = JSON.parse(readFileSync('src/course.json', 'utf8')) as Course
export const index = new CourseIndex(course)
export const unitUrl = (id: string) => `#/einheit/${encodeURIComponent(id)}`

/** Häufigste Einheit des Hauptkurses, dieselbe, die der Weiter-Knopf zuerst nimmt. */
export const firstUnit = course.chapters
  .filter((c) => !c.bonus)
  .flatMap((chapter) => chapter.units.map((unit) => ({ chapter, unit })))
  .sort((a, b) => b.unit.reach - a.unit.reach)[0]!

export async function open(page: Page, hash = '#/'): Promise<void> {
  await page.goto(`./${hash}`)
  await expect(page.locator('main')).toBeVisible()
}

export const board = (page: Page) => page.locator('.board')
export const status = (page: Page) => page.locator('.status').first()

export async function fen(page: Page): Promise<string> {
  return (await board(page).getAttribute('data-fen')) ?? ''
}

async function point(page: Page, square: string): Promise<{ x: number; y: number }> {
  const box = (await board(page).boundingBox())!
  const size = box.width / 8
  return {
    x: box.x + (square.charCodeAt(0) - 97 + 0.5) * size,
    y: box.y + (8 - Number(square[1]) + 0.5) * size,
  }
}

/** Spielt einen Zug per Tippen oder Ziehen. */
export async function play(page: Page, san: string, how: 'tap' | 'drag' = 'tap'): Promise<Move> {
  const move = new Chess(await fen(page)).move(san)
  const from = await point(page, move.from)
  const to = await point(page, move.to)
  if (how === 'tap') {
    await page.touchscreen.tap(from.x, from.y)
    await page.touchscreen.tap(to.x, to.y)
  } else {
    await page.mouse.move(from.x, from.y)
    await page.mouse.down()
    await page.mouse.move((from.x + to.x) / 2, (from.y + to.y) / 2, { steps: 4 })
    // Das Brett erkennt ein Ziehen erst beim nächsten Bild. So schnell zieht kein Mensch.
    await expect(page.locator('piece.dragging')).toHaveCount(1)
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    await page.mouse.move(to.x, to.y, { steps: 4 })
    await page.mouse.up()
  }
  return move
}

/** Stellung nach den ersten `count` Zügen. */
export function fenAt(moves: string[], count: number): string {
  const chess = new Chess(START_FEN)
  for (const san of moves.slice(0, count)) chess.move(san)
  return chess.fen()
}

/** Wartet, bis der Spieler in der Stellung nach `count` Zügen am Zug ist. */
export async function waitFor(page: Page, moves: string[], count: number): Promise<void> {
  await expect
    .poll(async () => posKey(await fen(page)), { timeout: 20_000, message: `Stellung nach ${moves.slice(0, count).join(' ')}` })
    .toBe(posKey(fenAt(moves, count)))
}

/** Spielt Teil A einer Einheit vollständig nach. */
export async function learn(page: Page, moves: string[]): Promise<void> {
  for (let i = 0; i < moves.length; i += 2) {
    await waitFor(page, moves, i)
    await expect(status(page)).toContainText('Spiel ')
    await play(page, moves[i]!, i % 4 === 0 ? 'tap' : 'drag')
  }
  await expect(page.getByRole('button', { name: 'Selbst spielen' })).toBeVisible()
}

/** Spielt Teil B ab dem Halbzug `from` fehlerfrei zu Ende. */
export async function playUnit(page: Page, moves: string[], from: number): Promise<void> {
  for (let i = from; i < moves.length; i += 2) {
    await waitFor(page, moves, i)
    await expect(status(page)).toContainText(/dran|noch einmal|Figur|Zug/)
    await play(page, moves[i]!)
    await waitFor(page, moves, i + 1)
  }
}

/** Stand für ein Backup. Alles, was nicht angegeben ist, bleibt leer. */
export function state(change: Partial<AppData> = {}): AppData {
  return {
    settings: { ...defaultSettings(Date.now()), sound: false },
    sessions: emptySessions(),
    cards: [],
    units: [],
    reports: [],
    games: [],
    ...change,
  }
}

/** Spielt einen Stand über „Backup importieren“ ein, so wie David es tun würde. */
export async function restore(page: Page, data: AppData): Promise<void> {
  await open(page, '#/einstellungen')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Backup importieren' }).click()
  const { name, text } = createBackup(data, new Date())
  await (await chooser).setFiles({ name, mimeType: 'application/json', buffer: Buffer.from(text) })
  await page.getByRole('dialog').getByRole('button', { name: 'Ersetzen' }).click()
  await expect(page.locator('.home-header')).toBeVisible()
}

/** Gelernte Karte einer Kursstellung, fällig seit `dueAgo` Millisekunden. */
export function card(chapterId: string, path: string[], dueAgo: number): StoredCard {
  const key = posKey(fenAt(path, path.length))
  const id = index.cardId(chapterId, key)
  return { ...newCard(id, id.slice(0, id.indexOf('|')), key, index.node(chapterId, key)!.move!.san), due: Date.now() - dueAgo }
}
