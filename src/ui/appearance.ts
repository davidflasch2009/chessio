import type { Appearance } from '../core/state'

const systemDark = matchMedia('(prefers-color-scheme: dark)')
let current: Appearance = 'dunkel'

function apply(): void {
  const dark = current === 'dunkel' || (current === 'auto' && systemDark.matches)
  const root = document.documentElement
  root.dataset.theme = dark ? 'dark' : 'light'
  // Safari färbt damit die Leiste rund um die Seite.
  const color = getComputedStyle(root).getPropertyValue('--bg').trim()
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', color)
}

systemDark.addEventListener('change', apply)

/** Stellt das Aussehen ein. „Automatisch“ folgt dem Gerät. */
export function setAppearance(appearance: Appearance): void {
  current = appearance
  apply()
}
