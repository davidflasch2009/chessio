/** Eigene Symbole im 24er-Raster, nur Linien. Die Farbe kommt vom Text. */
const PATHS = {
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  repeat: 'M4 11a8 8 0 0 1 13.7-4.7L20 8.6M20 4v4.6h-4.6M20 13a8 8 0 0 1-13.7 4.7L4 15.4M4 20v-4.6h4.6',
  shuffle: 'M3 7h3.5c5.5 0 5.5 10 11 10H21M3 17h3.5c1.9 0 3.1-1.2 4.1-2.8M13.4 9.8C14.4 8.2 15.6 7 17.5 7H21M18 4l3 3-3 3M18 14l3 3-3 3',
  flag: 'M6 21V4M6 5h12l-2.5 4L18 13H6',
  list: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4zM9 19.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4z',
  close: 'M6 6l12 12M18 6L6 18',
  book: 'M12 7c-1.6-1.3-3.9-2-8-2v13c4.1 0 6.4.7 8 2 1.6-1.3 3.9-2 8-2V5c-4.1 0-6.4.7-8 2zM12 7v13',
  board: 'M4 4h16v16H4zM12 4v16M4 12h16',
} as const

export type IconName = keyof typeof PATHS

export function icon(name: IconName): SVGSVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('class', 'icon')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(svg.namespaceURI, 'path')
  path.setAttribute('d', PATHS[name])
  svg.append(path)
  return svg
}
