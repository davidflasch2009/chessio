import { readFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

/** Rendert die PNG-Icons aus public/icons/icon.svg. Nur nötig, wenn sich das Icon ändert. */
const svg = readFileSync('public/icons/icon.svg', 'utf8')
const sizes: [string, number][] = [
  ['icon-192', 192],
  ['icon-512', 512],
  ['icon-maskable-512', 512],
  ['apple-touch-icon', 180],
]
const browser = await chromium.launch()
for (const [name, size] of sizes) {
  const page = await browser.newPage({ viewport: { width: size, height: size } })
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`)
  await page.screenshot({ path: `public/icons/${name}.png` })
  await page.close()
}
await browser.close()
