import { expect, test } from '@playwright/test'
import { Chess } from 'chess.js'
import { board, fen, index, open, play, status } from './helpers'

test('Testpartie zeigt keinerlei Hilfe und liefert danach eine Auswertung', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Testpartie' }).click()
  await expect(page.getByRole('radio', { name: 'Leicht' })).toHaveAttribute('aria-checked', 'true')
  await page.getByRole('radio', { name: 'Mittel' }).click()
  await page.getByRole('button', { name: 'Partie starten' }).click()

  const noHelp = async () => {
    await expect(page.getByRole('button', { name: /Hinweis|Zurücknehmen|^Zurück$/ })).toHaveCount(0)
    await expect(page.locator('.explanation, square[class*="mark-"], .cg-shapes g > *')).toHaveCount(0)
    await expect(status(page)).not.toHaveClass(/status-(green|blue|red)/)
  }
  for (const san of ['e4', 'Nf3', 'Bc4']) {
    await expect(status(page)).toHaveText('Du bist dran')
    await noHelp()
    await play(page, san)
    await noHelp()
  }
  // Dritter schwarzer Zug aus den Kursdaten, danach bewusst abweichen.
  await expect(status(page)).toHaveText('Du bist dran')
  const third = new Chess(await fen(page))
  const replies = index.course.chapters.flatMap((c) => c.nodes[index.rootKey]?.replies?.map((r) => r.san) ?? [])
  const reached = replies.some((san) => {
    const chess = new Chess(index.rootFen)
    chess.move(san)
    return chess.fen() === third.fen()
  })
  expect(reached).toBe(true)
  await play(page, 'a3')
  await noHelp()
  await expect(status(page)).toHaveText('Du bist dran', { timeout: 30_000 })
  await noHelp()

  // Neuladen mitten in der Partie setzt sie fort.
  const before = await fen(page)
  await page.reload()
  await expect(board(page)).toHaveAttribute('data-fen', before)

  await page.getByRole('button', { name: 'Aufgeben' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Aufgeben' }).click()
  await expect(status(page)).toHaveText('Du hast aufgegeben.')
  await page.getByRole('button', { name: 'Auswertung ansehen' }).click()

  await expect(page.locator('h1')).toHaveText('Auswertung')
  await expect(page.locator('.panel')).toContainText('Bis Zug 3 warst du im Kurs. Mit 4.a3 bist du vom Kurs abgewichen.')
  await expect(page.locator('.explanation-label')).toContainText('Kurszug: 4.')
  await expect(page.locator('.panel h2')).toHaveText(/Deine gröbsten Fehler|Keine groben Fehler/, { timeout: 60_000 })
  await page.getByRole('button', { name: 'Diese Stellung üben' }).click()
  await expect(page.locator('h1')).toHaveText('Stellung üben')
  await expect(status(page)).toContainText('Du bist dran')
})

test('Gegen den Bot weiterspielen, mit Zurücknehmen', async ({ page }) => {
  const unit = index.chapter('ruhig')!.units[0]!
  await open(page, `#/bot/${encodeURIComponent(unit.id)}`)
  await page.getByRole('button', { name: 'Partie starten' }).click()
  await expect(status(page)).toHaveText('Du bist dran', { timeout: 30_000 })
  const first = await fen(page)
  await expect(page.getByRole('button', { name: 'Zurücknehmen' })).toBeDisabled()
  const san = new Chess(first).moves()[0]!
  await play(page, san)
  await expect(status(page)).toHaveText('Du bist dran', { timeout: 30_000 })
  expect(await fen(page)).not.toBe(first)
  await page.getByRole('button', { name: 'Zurücknehmen' }).click()
  await expect(board(page)).toHaveAttribute('data-fen', first)
})

test('Partien als PGN einfügen und auswerten', async ({ page }) => {
  await open(page, '#/partien')
  await page.getByRole('button', { name: 'PGN einfügen' }).click()
  const pgn = [
    '[White "Ich"]\n[Black "Gegner"]\n[Date "2026.02.01"]\n[Result "0-1"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 0-1',
    '[White "Ich"]\n[Black "Anderer"]\n[Date "2026.02.02"]\n[Result "1-0"]\n\n1. e4 c5 2. Nf3 1-0',
  ].join('\n\n')
  await page.getByRole('textbox', { name: 'PGN' }).fill(pgn)
  await page.getByRole('button', { name: 'Übernehmen' }).click()
  await expect(page.locator('.notice')).toContainText('2 Partien mit Weiß, davon 1 Italienisch und 1 mit einer anderen Eröffnung.')
  await expect(page.locator('.notice')).toContainText('4.Nxe5 statt Nxd4')
  await expect(page.locator('.game-item')).toHaveCount(1)
  await expect(page.locator('.game-item')).toContainText('Richtig: 4.Nxd4')
  await expect(page.locator('.game-item')).toContainText('✕ Fehler', { timeout: 30_000 })
  await page.locator('.game-item').click()
  await expect(page.locator('.panel')).toContainText('Mit 4.Nxe5 bist du vom Kurs abgewichen.')
})

test('Import von chess.com, auch wenn die Schnittstelle ausfällt', async ({ page }) => {
  const pgn = '[White "Testspieler"]\n[Black "Gegner"]\n[Result "1-0"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 a5 1-0'
  let fail = false
  await page.route('https://api.chess.com/**', async (route) => {
    if (fail) return route.abort()
    const headers = { 'access-control-allow-origin': '*' }
    if (route.request().url().endsWith('/archives')) {
      return route.fulfill({ json: { archives: ['https://api.chess.com/pub/player/testspieler/games/2026/02'] }, headers })
    }
    return route.fulfill({ json: { games: [{ url: 'https://www.chess.com/game/live/7', pgn, rules: 'chess', end_time: 1770000000 }] }, headers })
  })
  await open(page, '#/einstellungen')
  await page.getByLabel('Benutzername auf chess.com').fill('Testspieler')
  await page.getByLabel('Benutzername auf chess.com').blur()
  await open(page, '#/partien')
  await page.getByRole('button', { name: 'Von chess.com holen' }).click()
  await expect(page.locator('.game-item')).toHaveCount(1)
  fail = true
  await page.getByRole('button', { name: 'Von chess.com holen' }).click()
  await expect(page.locator('.toast')).toContainText('PGN', { timeout: 20_000 })
  await expect(page.locator('.game-item')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'PGN einfügen' })).toBeEnabled()
})
