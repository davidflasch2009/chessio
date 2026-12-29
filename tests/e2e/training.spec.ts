import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { Chess } from 'chess.js'
import { posKey } from '../../src/core/chess'
import { card, fen, fenAt, firstUnit, index, open, play, restore, state, status, unitUrl, waitFor } from './helpers'

const { unit, chapter } = firstUnit
/** Fünf Stellungen aus der häufigsten Einheit, die fälligste zuerst. Ab fünf geht Wiederholen vor. */
const paths = [6, 8, 10, 12, 14].map((count) => unit.moves.slice(0, count))
const due = paths.map((path, i) => card(chapter.id, path, (10 - i) * 60_000))
const passed = { id: unit.id, passedAt: Date.now(), snapshot: null, updatedAt: Date.now() }

const answer = async (page: Parameters<typeof play>[0], path: string[]) => {
  await waitFor(page, path, path.length)
  await expect(status(page)).toContainText('Du bist dran')
  await play(page, unit.moves[path.length]!)
  await expect(status(page)).toContainText('Richtig')
}

test('Wiederholen: rote Stellung kommt wieder, beantwortete zählen auch beim Verlassen', async ({ page }) => {
  await restore(page, state({ cards: due, units: [passed] }))
  await expect(page.locator('.hero')).toContainText('5 Stellungen')
  await page.getByRole('button', { name: /^Weiter/ }).click()
  await expect(page.locator('h1')).toHaveText('Wiederholen')

  // Die erste Stellung falsch und dann richtig.
  await waitFor(page, paths[0]!, 6)
  await expect(status(page)).toContainText('Du bist dran')
  const right = index.node(chapter.id, posKey(fenAt(unit.moves, 6)))!.move!
  await play(page, 'Ba6')
  await expect(status(page)).toHaveClass(/status-red/)
  await expect(page.locator('.explanation-short')).toHaveText('Du verlierst deinen Läufer auf a6.')
  await page.getByRole('button', { name: 'Zurück', exact: true }).click()
  await expect(status(page)).toContainText('Versuch es noch einmal')
  await play(page, right.san)
  await expect(status(page)).toContainText('Richtig')

  // Sofort weggehen: Diese Stellung ist beantwortet und kommt nicht gleich noch einmal.
  await open(page)
  const tile = page.getByRole('button', { name: /^Wiederholen/ })
  await expect(tile).toContainText('4 Stellungen')
  await tile.click()
  // Nach drei anderen ist die rote wieder da, erst dann kommt die letzte.
  for (const path of [paths[1]!, paths[2]!, paths[3]!, paths[0]!, paths[4]!]) {
    await answer(page, path)
    const next = page.getByRole('button', { name: 'Nächste Stellung' })
    if (path !== paths[4]) await next.click()
  }
  await expect(status(page)).toContainText('Alles wiederholt')
  await expect(page.locator('.panel')).toContainText('Du hast 6 Stellungen geübt.')
  await page.getByRole('button', { name: 'Fertig' }).click()
  await expect(page.getByRole('button', { name: /^Wiederholen/ })).toBeDisabled()
})

test('Gemischt spielt eine gelernte Variante bis zum Ende und beginnt die nächste', async ({ page }) => {
  const cards = unit.moves.flatMap((_, i) => (i % 2 ? [] : [card(chapter.id, unit.moves.slice(0, i), -86_400_000)]))
  await restore(page, state({ cards, units: [passed] }))
  await page.getByRole('button', { name: /^Gemischt/ }).click()
  await expect(page.locator('h1')).toContainText('Gemischt')
  // Nur diese eine Variante ist gelernt, also muss Schwarz genau so antworten.
  for (let i = 6; i < unit.moves.length; i += 2) {
    await waitFor(page, unit.moves, i)
    await expect(status(page)).toContainText('Du bist dran')
    await play(page, unit.moves[i]!)
  }
  await expect(status(page)).toContainText('Variante zu Ende')
  await waitFor(page, unit.moves, 6)
  await page.reload()
  await waitFor(page, unit.moves, 6)
  await expect(status(page)).toContainText('Du bist dran')
})

test('Backup: exportieren, Datei prüfen, kaputte Datei ändert nichts', async ({ page }) => {
  await restore(page, state({ cards: due, units: [passed] }))
  await open(page, '#/einstellungen')
  // Ohne Teilen-Menü lädt die Datei herunter.
  await page.evaluate(() => Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true }))
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Backup exportieren' }).click()
  const file = await download
  expect(file.suggestedFilename()).toMatch(/^chessio-backup-\d{4}-\d\d-\d\d\.json$/)
  const saved = JSON.parse(readFileSync(await file.path(), 'utf8')) as { data: { cards: unknown[]; units: unknown[] } }
  expect(saved.data.cards).toHaveLength(due.length)
  expect(saved.data.units).toHaveLength(1)

  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Backup importieren' }).click()
  await (await chooser).setFiles({ name: 'kaputt.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"chessio"') })
  await expect(page.locator('.toast')).toContainText('beschädigt')
  await open(page)
  await expect(page.locator('.hero')).toContainText('5 Stellungen')
})

test('„Stimmt nicht“ merkt sich Stellung, Text und Notiz', async ({ page }) => {
  await open(page, unitUrl(unit.id))
  await expect(status(page)).toContainText('Spiel 1.e4')
  await page.getByRole('button', { name: 'Stimmt nicht' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox').fill('Der Pfeil zeigt woanders hin.')
  await dialog.getByRole('button', { name: /Speichern|Melden/ }).click()
  await open(page, '#/einstellungen')
  await expect(page.locator('.report')).toContainText('e4: Der Pfeil zeigt woanders hin.')
  await page.locator('.report').getByRole('button', { name: 'Löschen' }).click()
  await expect(page.locator('.report')).toHaveCount(0)
})

test('Umwandlung: Figur wählen, daneben tippen bricht ab', async ({ page }) => {
  const moves = ['e4', 'd5', 'exd5', 'c6', 'dxc6', 'Nf6', 'cxb7', 'Qa5']
  const game = { id: 'umwandlung', mode: 'free' as const, level: 'leicht' as const, startedAt: Date.now(), moves, fixedPlies: 0, resigned: false }
  await restore(page, state({ sessions: { review: null, mixed: null, game } }))
  await page.getByRole('button', { name: /Offene Partie fortsetzen/ }).click()
  await expect(status(page)).toHaveText('Du bist dran')
  const before = await fen(page)
  await play(page, 'bxa8=Q')
  const choice = page.getByRole('dialog', { name: 'Umwandlung wählen' })
  await expect(choice.getByRole('button')).toHaveCount(4)
  const box = (await page.locator('.board').boundingBox())!
  await page.touchscreen.tap(box.x + box.width * 0.9, box.y + box.height * 0.6)
  await expect(choice).toHaveCount(0)
  expect(await fen(page)).toBe(before)
  await play(page, 'bxa8=Q')
  await choice.getByRole('button', { name: 'Springer' }).tap()
  await expect.poll(async () => new Chess(await fen(page)).get('a8')?.type).toBe('n')
})

test('„Selbst weiter“: Ein Tipp aufs Brett reicht', async ({ page }) => {
  const data = state({ units: [passed] })
  data.settings.selfPaced = true
  await restore(page, data)
  await open(page, unitUrl(unit.id))
  // Nur hineinschauen macht die Einheit nicht zu einer angefangenen.
  await waitFor(page, unit.moves, 0)
  await open(page)
  await expect(page.locator('.hero')).not.toContainText('Angefangen')
  await open(page, unitUrl(unit.id))
  await waitFor(page, unit.moves, 0)
  await expect(status(page)).toContainText('Du bist dran')
  await play(page, unit.moves[0]!)
  await expect(status(page)).toContainText('Richtig')
  await expect(page.getByRole('button', { name: 'Weiter' })).toBeVisible()
  await page.waitForTimeout(400)
  const box = (await page.locator('.board').boundingBox())!
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
  await waitFor(page, unit.moves, 2)
})

test('Bekannte Züge laufen nicht vor, es geht direkt in die Stellung', async ({ page }) => {
  // Merkt sich jede Stellung, die das Brett zeigt.
  await page.addInitScript(() => {
    const seen: string[] = []
    Object.assign(window, { seen })
    new MutationObserver(() => {
      const fen = document.querySelector<HTMLElement>('.board')?.dataset.fen
      if (fen && seen.at(-1) !== fen) seen.push(fen)
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-fen'] })
  })
  const path = unit.moves.slice(0, 12)
  await open(page, `#/ueben/${chapter.id}/${encodeURIComponent(posKey(fenAt(path, 12)))}/${encodeURIComponent('#/')}`)
  await waitFor(page, path, 12)
  await expect(status(page)).toContainText('Du bist dran')
  expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual([fenAt(path, 12)])
})
