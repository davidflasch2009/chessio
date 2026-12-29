import { expect, test } from '@playwright/test'
import { Chess } from 'chess.js'
import { course, fen, fenAt, firstUnit, open, play, status, unitUrl, waitFor } from './helpers'

test.use({ serviceWorkers: 'allow' })

test('Offline nach dem ersten Laden: Einheit, Bot und Testpartie funktionieren', async ({ page, context }) => {
  await open(page)
  // Warten, bis alles im Precache liegt und der Service Worker die Seite steuert.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
  })
  await page.reload()
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)

  await context.setOffline(true)
  await page.reload()
  await expect(page.locator('h1')).toHaveText('Chessio')

  await open(page, unitUrl(firstUnit.unit.id))
  await waitFor(page, firstUnit.unit.moves, 0)
  await expect(status(page)).toContainText('Spiel 1.e4')
  await play(page, 'e4')
  await waitFor(page, firstUnit.unit.moves, 2)

  // Die Engine muss auch ohne Netz antworten: Partie ab dem Ende einer Variante.
  const unfinished = course.chapters
    .flatMap((c) => c.units)
    .find((u) => !new Chess(fenAt(u.moves, u.moves.length)).isGameOver())!
  await open(page, `#/bot/${encodeURIComponent(unfinished.id)}`)
  await page.getByRole('button', { name: 'Partie starten' }).click()
  await expect(status(page)).toHaveText('Du bist dran', { timeout: 30_000 })

  await open(page, '#/test')
  await page.getByRole('button', { name: 'Partie starten' }).click()
  await play(page, 'd4')
  await expect(status(page)).toHaveText('Du bist dran', { timeout: 30_000 })
  expect((await fen(page)).split(' ')[5]).toBe('2')
})
