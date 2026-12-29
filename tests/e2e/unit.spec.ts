import { expect, test } from '@playwright/test'
import { Chess } from 'chess.js'
import { posKey } from '../../src/core/chess'
import { firstUnit, fen, fenAt, index, learn, open, play, playUnit, status, unitUrl, waitFor } from './helpers'

const { unit, chapter } = firstUnit

/** Erste Stellung der Einheit nach 3.Bc4, zu der es einen vorbereiteten Fehler gibt. */
const wrongAt = unit.moves.findIndex(
  (_, i) => i >= 6 && i % 2 === 0 && index.node(chapter.id, posKey(fenAt(unit.moves, i)))?.move?.mistakes?.length,
)
const node = index.node(chapter.id, posKey(fenAt(unit.moves, wrongAt)))!
const mistake = node.move!.mistakes![0]!

test('Einheit komplett: lernen, Rot, Bestrafung, Zurück, zwei Hinweise, richtig, Ende', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: /^Weiter/ }).click()
  await expect(page).toHaveURL(new RegExp('#/einheit/'))
  await expect(page.locator('h1')).toHaveText(unit.title)

  await learn(page, unit.moves)
  await page.getByRole('button', { name: 'Selbst spielen' }).click()

  // In der ersten Einheit spielt man auch die Anfangszüge selbst.
  for (let i = 0; i < wrongAt; i += 2) {
    await waitFor(page, unit.moves, i)
    await expect(status(page)).toContainText('Du bist dran')
    await play(page, unit.moves[i]!)
    await expect(page.locator('.explanation-label')).toContainText(`Dein Zug: ${i / 2 + 1}.${unit.moves[i]}`)
  }
  await waitFor(page, unit.moves, wrongAt)
  await expect(status(page)).toContainText('Du bist dran')

  // Rot: Der falsche Zug bleibt stehen, dann kommt die Bestrafung.
  await play(page, mistake.san)
  await expect(status(page)).toHaveClass(/status-red/)
  await expect(status(page)).toContainText('✕')
  await expect(page.locator('.explanation-short')).toHaveText(mistake.text)
  await expect(page.locator('.explanation-label')).toContainText('Antwort:')
  const punished = await fen(page)
  // Bis „Zurück“ ist kein anderer Zug möglich, und der Kurszug wird nicht verraten.
  await play(page, unit.moves[wrongAt]!).catch(() => undefined)
  expect(await fen(page)).toBe(punished)
  await expect(page.locator('.panel')).not.toContainText(node.move!.short)
  const more = page.getByRole('button', { name: 'Zeig mir mehr' })
  if (await more.isVisible()) {
    await more.click()
    await expect.poll(() => fen(page)).not.toBe(punished)
  }

  await page.getByRole('button', { name: 'Zurück', exact: true }).click()
  await waitFor(page, unit.moves, wrongAt)
  await expect(status(page)).toContainText('Versuch es noch einmal')
  await expect(page.locator('.panel')).not.toContainText(node.move!.short)

  // Hinweis 1 zeigt nur die Figur, Hinweis 2 zusätzlich den Pfeil.
  const arrows = page.locator('.cg-shapes g[cgHash]')
  await page.getByRole('button', { name: 'Hinweis', exact: true }).click()
  await expect(page.locator('square.mark-hint')).toHaveCount(1)
  await expect(arrows).toHaveCount(0)
  await page.getByRole('button', { name: 'Noch ein Hinweis' }).click()
  await expect(page.locator('square.mark-hint')).toHaveCount(1)
  await expect(arrows).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Noch ein Hinweis' })).toBeDisabled()

  await playUnit(page, unit.moves, wrongAt)
  await expect(status(page)).toContainText('noch nicht fehlerfrei')
  await expect(page.locator('.explanation-short')).toHaveText(unit.plan.text)
  for (const name of ['Nochmal', 'Nächste Einheit', 'Fertig']) {
    await expect(page.getByRole('button', { name })).toBeEnabled()
  }
  // Nach einem Matt gibt es nichts weiterzuspielen.
  const over = new Chess(fenAt(unit.moves, unit.moves.length)).isGameOver()
  await expect(page.getByRole('button', { name: 'Gegen Bot weiterspielen' })).toHaveCount(over ? 0 : 1)

  // „Nochmal“ startet direkt mit Teil B, jetzt nach den Anfangszügen.
  await page.getByRole('button', { name: 'Nochmal' }).click()
  await playUnit(page, unit.moves, 6)
  await expect(status(page)).toContainText('Einheit geschafft')
  await page.getByRole('button', { name: 'Fertig' }).click()
  await expect(page.getByText(`1 von ${chapter.units.length} geschafft`)).toBeVisible()
  await expect(page.getByRole('button', { name: /^Gemischt/ })).toBeEnabled()
})

test('Nach dem Neuladen geht es an derselben Stelle weiter', async ({ page }) => {
  await open(page, unitUrl(unit.id))
  for (let i = 0; i < 8; i += 2) {
    await waitFor(page, unit.moves, i)
    await expect(status(page)).toContainText('Spiel ')
    await play(page, unit.moves[i]!)
  }
  await waitFor(page, unit.moves, 8)
  await expect(status(page)).toContainText('Spiel ')
  await page.reload()
  await waitFor(page, unit.moves, 8)
  await expect(status(page)).toContainText('Spiel 5.')

  // Auch über die Startseite und mitten in Teil B, mit gemerktem Rot.
  for (let i = 8; i < unit.moves.length; i += 2) {
    await waitFor(page, unit.moves, i)
    await play(page, unit.moves[i]!)
  }
  await page.getByRole('button', { name: 'Selbst spielen' }).click()
  await waitFor(page, unit.moves, 0)
  for (let i = 0; i < wrongAt; i += 2) {
    await waitFor(page, unit.moves, i)
    await expect(status(page)).toContainText('Du bist dran')
    await play(page, unit.moves[i]!)
  }
  await waitFor(page, unit.moves, wrongAt)
  await expect(status(page)).toContainText('Du bist dran')
  await play(page, mistake.san)
  await expect(status(page)).toHaveClass(/status-red/)
  await open(page)
  await expect(page.locator('.hero')).toContainText('Angefangen')
  await page.reload()
  await page.getByRole('button', { name: /^Weiter/ }).click()
  await waitFor(page, unit.moves, wrongAt)
  await playUnit(page, unit.moves, wrongAt)
  await expect(status(page)).toContainText('noch nicht fehlerfrei')
})

test('Blau: guter Zug, Hinweis auf den Kurszug, Zurück', async ({ page }) => {
  // 6.d4 im Fried Liver ist laut Bauplan Blau.
  const target = index
    .chapter('fried-liver')!
    .units.find((u) => u.moves.slice(5, 11).join(' ') === 'Nf6 Ng5 d5 exd5 Nxd5 Nxf7')!
  const key = posKey(fenAt(target.moves, 10))
  await open(page, `#/ueben/fried-liver/${encodeURIComponent(key)}/${encodeURIComponent('#/')}`)
  await waitFor(page, target.moves, 10)
  await expect(status(page)).toContainText('Du bist dran')
  await play(page, 'd4')
  await expect(status(page)).toContainText('Guter Zug, aber nicht der aus deinem Kurs')
  await expect(status(page)).toContainText('★')
  await page.getByRole('button', { name: 'Zurück', exact: true }).click()
  await play(page, 'Nxf7')
  await expect(status(page)).toContainText('Richtig')
  await page.getByRole('button', { name: 'Fertig' }).click()
  await expect(page.locator('h1')).toHaveText('Chessio')
})

test('Unbekannte Züge bewertet die Engine live und nie erst Rot, dann Blau', async ({ page }) => {
  await open(page, `#/ueben/fried-liver/${encodeURIComponent(posKey(fenAt(unit.moves, 4)))}/${encodeURIComponent('#/')}`)
  await waitFor(page, unit.moves, 4)
  await expect(status(page)).toContainText('Du bist dran')
  await play(page, 'Nxe5')
  await expect(status(page)).toHaveText('Prüfe …')
  await expect(status(page)).toHaveClass(/status-red/)
  await expect(page.locator('.explanation-short')).toContainText('Springer auf e5')
})
