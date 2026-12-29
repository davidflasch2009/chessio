import { expect, test } from '@playwright/test'
import { fen, index, lessonUrl, open, play, solve, startLesson, status, tasks, waitFor } from './helpers'

test.use({ serviceWorkers: 'allow' })

test('Offline nach dem ersten Laden: Lektion und Partien funktionieren', async ({ page, context }) => {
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

  await open(page, lessonUrl(startLesson))
  await solve(page, tasks(startLesson)[0]!)
  await waitFor(page, startLesson.lines[0]!.moves, 2)

  // Die Engine muss auch ohne Netz antworten: Partie ab dem Ende einer Lektion.
  await open(page, `#/bot/${encodeURIComponent(index.lessons.at(-1)!.id)}`)
  await page.getByRole('button', { name: 'Partie starten' }).click()
  await expect(status(page)).toHaveText('Du bist dran', { timeout: 30_000 })

  await open(page, '#/test')
  await page.getByRole('button', { name: 'Partie starten' }).click()
  await play(page, 'd4')
  await expect(status(page)).toHaveText('Du bist dran', { timeout: 30_000 })
  expect((await fen(page)).split(' ')[5]).toBe('2')
})
