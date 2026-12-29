import { expect, test } from '@playwright/test'
import { posKey } from '../../src/core/chess'
import { plainText, sayMove } from '../../src/core/speech'
import { card, course, fen, fenAt, index, lessonUrl, open, play, restore, secondLesson, solve, solveAll, startLesson, state, status, tasks, waitFor } from './helpers'

const cardText = '.card .reading'
const [first, ...others] = tasks(secondLesson)
const moveAt = ({ chapterId, moves, ply }: { chapterId: string; moves: string[]; ply: number }) => index.node(chapterId, posKey(fenAt(moves, ply)))!.move!

test('Erste Lektion: ein Tipp auf das große Feld, zeigen, selbst spielen, Ende, nächste Lektion', async ({ page }) => {
  await open(page)
  await expect(page.locator('.hero')).toContainText('Als Nächstes')
  await page.locator('.hero').click()

  // Zeigen: Zug in Worten, kurze Erklärung, genau ein Pfeil.
  const task = tasks(startLesson)[0]!
  await expect(status(page)).toHaveText('Bauer nach e4')
  await expect(page.locator(cardText)).toHaveText(plainText(moveAt(task).short))
  await expect(page.locator('.cg-shapes g[cgHash]')).toHaveCount(1)
  // Das Textfeld steht über dem Brett.
  const [text, boardBox] = [await page.locator('.card').boundingBox(), await page.locator('.board').boundingBox()]
  expect(text!.y + text!.height).toBeLessThanOrEqual(boardBox!.y)
  // Ein anderer Zug geht zurück.
  await play(page, 'd4')
  await expect(page.locator('.action-note')).toHaveText('Folge dem grünen Pfeil.')
  await waitFor(page, startLesson.lines[0]!.moves, 0)

  await solveAll(page, startLesson)
  await expect(status(page)).toHaveText('Jetzt spielst du allein')
  await page.getByRole('button', { name: 'Los geht’s' }).click()
  await waitFor(page, startLesson.lines[0]!.moves, 0)
  await expect(page.locator(cardText)).toHaveText('Was spielst du?')
  await expect(page.locator('.cg-shapes g[cgHash]')).toHaveCount(0)
  await solveAll(page, startLesson)

  await expect(page.locator('h1')).toHaveText('Lektion geschafft')
  await expect(page.locator('.learned')).toHaveCount(3)
  await expect(page.locator('.end-count')).toHaveText(`1 von ${index.lessons.length} Lektionen`)
  await page.getByRole('button', { name: 'Nächste Lektion' }).click()
  await waitFor(page, first!.moves, first!.ply)
  await expect(status(page)).toHaveText(sayMove(fenAt(first!.moves, first!.ply), first!.moves[first!.ply]!))
  await page.getByRole('button', { name: 'Schließen' }).click()
  await expect(page.locator('.path-head')).toContainText('1 von')
})

test('Fehler: Begründung, Nochmal, zwei Hilfen, und der Zug kommt am Ende noch einmal', async ({ page }) => {
  await open(page, lessonUrl(secondLesson))
  await solveAll(page, secondLesson)
  await page.getByRole('button', { name: 'Los geht’s' }).click()
  await waitFor(page, first!.moves, first!.ply)
  await expect(page.getByRole('button', { name: 'Hilfe' })).toBeVisible()
  const goal = await status(page).innerText()

  await play(page, 'a3')
  await expect(status(page)).toHaveClass(/status-red/, { timeout: 30_000 })
  await expect(status(page)).toContainText('✕')
  await expect(page.locator(cardText)).toHaveText('Du verlierst den Bauern auf e4.')
  // Bis „Nochmal“ ist kein anderer Zug möglich, und der Kurszug wird nicht verraten.
  const punished = await fen(page)
  await expect(page.locator('.card')).not.toContainText(sayMove(fenAt(first!.moves, first!.ply), first!.moves[first!.ply]!))
  await page.locator('.board').tap()
  expect(await fen(page)).toBe(punished)
  await page.getByRole('button', { name: 'Nochmal' }).click()
  await waitFor(page, first!.moves, first!.ply)
  await expect(status(page)).toHaveText(goal)
  await expect(page.locator(cardText)).toHaveText('Versuch es noch einmal.')

  const arrows = page.locator('.cg-shapes g[cgHash]')
  await page.getByRole('button', { name: 'Hilfe' }).click()
  await expect(page.locator('square.mark-hint')).toHaveCount(1)
  await expect(arrows).toHaveCount(0)
  await page.getByRole('button', { name: 'Zug zeigen' }).click()
  await expect(arrows).toHaveCount(1)
  await play(page, first!.moves[first!.ply]!)
  for (const task of others) await solve(page, task)

  await expect(status(page)).toHaveText('Fast geschafft')
  await expect(page.locator(cardText)).toHaveText('1 Zug kommt noch einmal, damit alles sitzt.')
  await page.getByRole('button', { name: 'Weiter' }).click()
  await solve(page, first!)
  await expect(page.locator('h1')).toHaveText('Lektion geschafft')
  await page.getByRole('button', { name: 'Fertig' }).click()
  // Der erste Versuch zählt für den Lernplan, der spätere nicht.
  await open(page, '#/training')
  await expect(page.getByRole('button', { name: /^Gemischt/ })).toBeEnabled()
})

test('Nach dem Neuladen geht es an derselben Stelle weiter', async ({ page }) => {
  await open(page, lessonUrl(secondLesson))
  // Nur hineinschauen macht die Lektion nicht zu einer angefangenen.
  await waitFor(page, first!.moves, first!.ply)
  await open(page)
  await expect(page.locator('.hero')).toContainText('Als Nächstes')
  await open(page, lessonUrl(secondLesson))
  await solve(page, first!)
  await waitFor(page, others[0]!.moves, others[0]!.ply)
  await page.reload()
  await waitFor(page, others[0]!.moves, others[0]!.ply)
  await open(page)
  await expect(page.locator('.hero')).toContainText('Angefangen')
  await page.locator('.hero').click()
  for (const task of others) await solve(page, task)
  await expect(status(page)).toHaveText('Jetzt spielst du allein')
})

test('Lektion mit zwei Stellungen: vor dem Wechsel wartet die App', async ({ page }) => {
  const lesson = index.lessons.find((l) => l.lines.length === 2)!
  await open(page, lessonUrl(lesson))
  await solveAll(page, lesson)
  await expect(status(page)).toHaveText('Jetzt spielst du allein')
})

test('Fortschritt aus Version 1 bleibt: Gelernte Züge haken ihre Lektionen ab', async ({ page }) => {
  // Die häufigste Einheit aus Version 1, ganz gelernt.
  const unit = course.chapters[0]!.units[0]!
  const cards = unit.moves.flatMap((_, i) => (i % 2 ? [] : [card(course.chapters[0]!.id, unit.moves.slice(0, i), -86_400_000)]))
  const old = { ...state({ cards }), units: [{ id: unit.id, passedAt: 1, snapshot: null, updatedAt: 1 }] }
  await restore(page, old)
  await expect(page.locator('.path-head')).not.toContainText('0 von')
  await expect(page.locator('.hero')).not.toContainText(startLesson.title)
})

test('Der Weg: Stufen lassen sich auf- und zuklappen, jede Lektion ist offen', async ({ page }) => {
  await open(page)
  const stage = page.locator('.stage').nth(1)
  await expect(stage.locator('.stage-lessons')).toBeHidden()
  await stage.locator('.stage-head').click()
  await expect(stage.locator('.lesson')).toHaveCount(course.stages[1]!.lessons.length)
  await stage.locator('.lesson').last().click()
  await expect(page).toHaveURL(/#\/lektion\//)
  await page.getByRole('button', { name: 'Schließen' }).click()
  await expect(page.locator('.stage').nth(1).locator('.stage-lessons')).toBeVisible()
})

test('Blau: guter Zug, Hinweis auf den Kurszug, Nochmal', async ({ page }) => {
  // 6.d4 im Fried Liver ist laut Bauplan Blau.
  const target = index.chapter('fried-liver')!.units.find((u) => u.moves.slice(5, 11).join(' ') === 'Nf6 Ng5 d5 exd5 Nxd5 Nxf7')!
  await open(page, `#/ueben/fried-liver/${encodeURIComponent(posKey(fenAt(target.moves, 10)))}/${encodeURIComponent('#/')}`)
  await waitFor(page, target.moves, 10)
  await play(page, 'd4')
  await expect(status(page)).toContainText('★Auch gut, aber nicht dein Kurszug')
  await page.getByRole('button', { name: 'Nochmal' }).click()
  await play(page, 'Nxf7')
  await expect(status(page)).toContainText('Richtig')
  await page.getByRole('button', { name: 'Fertig' }).click()
  await expect(page.locator('h1')).toHaveText('Chessio')
})

test('Unbekannte Züge bewertet die Engine live und nie erst Rot, dann Blau', async ({ page }) => {
  const { moves } = startLesson.lines[0]!
  await open(page, `#/ueben/fried-liver/${encodeURIComponent(posKey(fenAt(moves, 4)))}/${encodeURIComponent('#/')}`)
  await waitFor(page, moves, 4)
  await play(page, 'Nxe5')
  await expect(status(page)).toHaveText('Moment …')
  await expect(status(page)).toHaveClass(/status-red/)
  await expect(page.locator(cardText)).toContainText('Springer auf e5')
})
