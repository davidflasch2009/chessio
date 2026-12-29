import { expect, test, type Page } from '@playwright/test'
import { board, course, firstUnit, open, play, status, unitUrl, waitFor } from './helpers'

/** Kein seitliches Scrollen, nichts ragt aus dem Bild, Knöpfe sind groß genug und überdecken sich nicht. */
async function checkLayout(page: Page, name: string): Promise<void> {
  // Ein gerade gedrückter Knopf ist für einen Moment etwas kleiner.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)))
  const problems = await page.evaluate(() => {
    const found: string[] = []
    const { innerWidth: width, innerHeight: height } = window
    if (document.documentElement.scrollWidth > width) found.push('seitliches Scrollen')
    if (document.documentElement.scrollHeight > height + 1) found.push('Seite scrollt als Ganzes')
    const label = (e: Element) => `${e.className || e.tagName} „${(e.textContent ?? '').trim().slice(0, 30)}“`
    for (const element of document.querySelectorAll('.content, .panel-body')) {
      if (element.scrollWidth > element.clientWidth + 1) found.push(`${label(element)} läuft zur Seite über`)
    }
    const visible = (e: Element) => {
      const r = e.getBoundingClientRect()
      return r.width > 0 && r.height > 0
    }
    const buttons = [...document.querySelectorAll('button, input, select, textarea')].filter(visible)
    for (const element of buttons) {
      const r = element.getBoundingClientRect()
      if (r.left < -0.5 || r.right > width + 0.5) found.push(`${label(element)} ragt zur Seite hinaus`)
      const target = element.closest('label') ?? element
      const t = target.getBoundingClientRect()
      if (t.width < 43.5 || t.height < 43.5) found.push(`${label(element)} ist zu klein (${Math.round(t.width)}×${Math.round(t.height)})`)
    }
    // Feste Bereiche dürfen sich nie überlappen.
    const zones = [...document.querySelectorAll('.header, .board, .panel, .actions, .content')].filter(visible)
    zones.forEach((a, i) =>
      zones.slice(i + 1).forEach((b) => {
        const [p, q] = [a.getBoundingClientRect(), b.getBoundingClientRect()]
        const x = Math.min(p.right, q.right) - Math.max(p.left, q.left)
        const y = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top)
        if (x > 1 && y > 1) found.push(`${a.className} und ${b.className} überlappen`)
      }),
    )
    const actions = document.querySelector('.actions')
    if (actions && visible(actions) && actions.getBoundingClientRect().bottom > height + 0.5) found.push('Knöpfe unten abgeschnitten')
    const boards = document.querySelector('.board')
    if (boards) {
      const r = boards.getBoundingClientRect()
      if (r.top < 0 || r.bottom > height) found.push('Brett nicht ganz sichtbar')
    }
    return found
  })
  expect(problems, name).toEqual([])
}

const screens: [string, string][] = [
  ['Start', '#/'],
  ...course.chapters.map((c): [string, string] => [`Kapitel ${c.id}`, `#/kapitel/${c.id}`]),
  ['Testpartie', '#/test'],
  ['Meine Partien', '#/partien'],
  ['Einstellungen', '#/einstellungen'],
  ['Info', '#/info'],
  ['Einheit', unitUrl(firstUnit.unit.id)],
]

const isDark = (page: Page) =>
  page.evaluate(() => Number(getComputedStyle(document.body).backgroundColor.match(/\d+/)![0]) < 80)

const choose = async (page: Page, name: string) => {
  await open(page, '#/einstellungen')
  await page.getByRole('radio', { name }).click()
}

for (const look of ['Dunkel', 'Hell'] as const) {
  test(`Alle Bildschirme passen ins Bild (${look})`, async ({ page }) => {
    await choose(page, look)
    for (const [name, hash] of screens) {
      await open(page, hash)
      await checkLayout(page, name)
      expect(await isDark(page), `Hintergrund ${name}`).toBe(look === 'Dunkel')
    }
  })
}

test('Dunkel ist der Normalfall, „Automatisch“ folgt dem Gerät', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await open(page)
  expect(await isDark(page)).toBe(true)
  await choose(page, 'Automatisch')
  expect(await isDark(page)).toBe(false)
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect.poll(() => isDark(page)).toBe(true)
  await page.emulateMedia({ colorScheme: 'light' })
  await page.reload()
  await expect.poll(() => isDark(page)).toBe(false)
})

test('Das Brett verrutscht nie, auch bei langen Texten', async ({ page }) => {
  const { moves } = firstUnit.unit
  await open(page, unitUrl(firstUnit.unit.id))
  await waitFor(page, moves, 0)
  const start = await board(page).boundingBox()
  await page.getByRole('button', { name: 'Mehr' }).click()
  await checkLayout(page, 'Mehr')
  expect(await board(page).boundingBox()).toEqual(start)
  for (let i = 0; i < 6; i += 2) {
    await waitFor(page, moves, i)
    await expect(status(page)).toContainText('Spiel ')
    await play(page, moves[i]!, 'drag')
    expect(await board(page).boundingBox()).toEqual(start)
    expect(await page.evaluate(() => [scrollX, scrollY])).toEqual([0, 0])
  }
})

test('Scrollen geht, aber ohne sichtbaren Balken', async ({ page }) => {
  const scrolls = (selector: string) =>
    page.locator(selector).evaluate((element) => {
      element.scrollTop = 1e6
      return {
        moved: element.scrollTop > 0,
        bar: getComputedStyle(element).scrollbarWidth,
        space: (element as HTMLElement).offsetWidth - element.clientWidth,
      }
    })
  const hidden = { moved: true, bar: 'none', space: 0 }
  await open(page)
  expect(await scrolls('.content')).toEqual(hidden)
  await page.setViewportSize({ width: 375, height: 553 })
  await open(page, unitUrl(firstUnit.unit.id))
  await page.getByRole('button', { name: 'Mehr' }).click()
  expect(await scrolls('.panel-body')).toEqual(hidden)
})

test('Passt auch auf kleine iPhones und an den Laptop', async ({ page }) => {
  for (const size of [
    { width: 375, height: 553 },
    { width: 1280, height: 720 },
  ]) {
    await page.setViewportSize(size)
    for (const hash of ['#/', unitUrl(firstUnit.unit.id)]) {
      await open(page, hash)
      await checkLayout(page, `${size.width}×${size.height} ${hash}`)
    }
  }
})
