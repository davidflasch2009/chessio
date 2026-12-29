import { Chess } from 'chess.js'
import type { Side } from '../core/chess'
import type { CourseMove } from '../core/course'
import { plainText, sayMove } from '../core/speech'
import { lineText } from '../core/texts'
import type { App } from './app'
import { button, h, openDialog, toast } from './dom'
import { icon, type IconName } from './icons'

/** Kopfzeile mit Zurück-Pfeil. */
export function header(title: string, onBack: () => void, right?: Node): HTMLElement {
  return h(
    'header',
    { class: 'header' },
    h('button', { type: 'button', class: 'icon-button', 'aria-label': 'Zurück zur Übersicht', onclick: onBack }, icon('back')),
    h('h1', {}, title),
    right ?? h('span', { class: 'header-space' }),
  )
}

/** Knopf, der nur ein Symbol zeigt. Vorgelesen wird `label`. */
export function iconButton(name: IconName, label: string, onclick: () => void, props: Record<string, unknown> = {}): HTMLButtonElement {
  const element = button('', onclick, { ...props, 'aria-label': label })
  element.replaceChildren(icon(name))
  return element
}

const ROLES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' } as const

/** Kleines Standbild einer Stellung, nur zum Anschauen. `marked` hebt Felder hervor, zum Beispiel den letzten Zug. */
export function miniBoard(fen: string, side: Side, marked: readonly string[] = []): HTMLElement {
  const board = h('span', { class: 'mini-board', 'aria-hidden': 'true' })
  for (const square of marked) {
    const x = square.charCodeAt(0) - 97
    const y = 8 - Number(square[1])
    const mark = h('span', { class: 'mini-mark' })
    mark.style.left = `${12.5 * (side === 'white' ? x : 7 - x)}%`
    mark.style.top = `${12.5 * (side === 'white' ? y : 7 - y)}%`
    board.append(mark)
  }
  new Chess(fen).board().forEach((row, y) =>
    row.forEach((square, x) => {
      if (!square) return
      const piece = document.createElement('piece')
      piece.className = `${ROLES[square.type]} ${square.color === 'w' ? 'white' : 'black'}`
      piece.style.left = `${12.5 * (side === 'white' ? x : 7 - x)}%`
      piece.style.top = `${12.5 * (side === 'white' ? y : 7 - y)}%`
      board.append(piece)
    }),
  )
  return board
}

/** Auswahl aus wenigen Möglichkeiten nebeneinander. */
export function segmented<T extends string>(
  label: string,
  options: Readonly<Record<T, string>>,
  value: T,
  onChange: (value: T) => void,
): HTMLElement {
  const buttons = new Map<T, HTMLButtonElement>()
  const select = (chosen: T) => {
    for (const [id, element] of buttons) element.setAttribute('aria-checked', String(id === chosen))
  }
  for (const id of Object.keys(options) as T[]) {
    const onclick = () => {
      select(id)
      onChange(id)
    }
    buttons.set(id, h('button', { type: 'button', role: 'radio', onclick }, options[id]))
  }
  select(value)
  return h('div', { class: 'segmented', role: 'radiogroup', 'aria-label': label }, ...buttons.values())
}

export interface ExplanationContext {
  fen: string
  path: readonly string[]
  move: string
}

/** Erklärung mit „Mehr“ und „Stimmt nicht“. */
export function explanation(
  app: App,
  context: ExplanationContext,
  text: { label?: string; short: string; more?: string },
): HTMLElement {
  const element = h('div', { class: 'explanation' })
  if (text.label) element.append(h('p', { class: 'explanation-label' }, text.label))
  element.append(h('p', { class: 'explanation-short' }, text.short))
  const row = h('div', { class: 'explanation-row' })
  if (text.more) {
    const more = h('p', { class: 'explanation-more', hidden: true }, text.more)
    const toggle = h(
      'button',
      {
        type: 'button',
        class: 'text-button',
        'aria-expanded': 'false',
        onclick: () => {
          more.hidden = !more.hidden
          toggle.textContent = more.hidden ? 'Mehr' : 'Weniger'
          toggle.setAttribute('aria-expanded', String(!more.hidden))
        },
      },
      'Mehr',
    )
    element.append(more)
    row.append(toggle)
  }
  const shown = [text.short, text.more].filter(Boolean).join('\n')
  row.append(reportButton(app, context, shown))
  element.append(row)
  return element
}

/** „Warum?“: die ausführliche Begründung zu einem Kurszug. */
export function whyDialog(app: App, context: ExplanationContext, move: CourseMove): void {
  const paragraphs = [move.short, move.more].map(plainText)
  openDialog(sayMove(context.fen, move.san), (close) => [
    ...paragraphs.map((text) => h('p', { class: 'reading' }, text)),
    h(
      'div',
      { class: 'buttons' },
      reportButton(app, context, paragraphs.join('\n'), close),
      button('Verstanden', close, { class: 'primary' }),
    ),
  ])
}

/** Unauffälliger Knopf unter jeder Erklärung. */
export const reportButton = (app: App, context: ExplanationContext, shown: string, before: () => void = () => undefined): HTMLButtonElement =>
  h('button', { type: 'button', class: 'text-button quiet', onclick: () => (before(), reportDialog(app, context, shown)) }, 'Stimmt nicht')

function reportDialog(app: App, context: ExplanationContext, shownText: string): void {
  openDialog('Stimmt hier etwas nicht?', (close) => {
    const note = h('textarea', { rows: 4, placeholder: 'Was stimmt nicht? (freiwillig)', 'aria-label': 'Notiz' })
    return [
      h('p', {}, `Zug: ${context.move}`),
      note,
      h(
        'div',
        { class: 'buttons' },
        button('Abbrechen', close),
        button(
          'Speichern',
          () => {
            app.store.saveReport({
              id: crypto.randomUUID(),
              createdAt: Date.now(),
              fen: context.fen,
              path: [...context.path],
              move: context.move,
              shownText,
              note: note.value.trim(),
            })
            close()
            toast('Gemerkt. Du findest die Meldung in den Einstellungen.')
          },
          { class: 'primary' },
        ),
      ),
    ]
  })
}

/** Teilt Text oder eine Datei über das System-Menü, sonst Zwischenablage oder Download. */
export async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
    toast('Kopiert')
  } catch {
    openDialog('Text kopieren', (close) => [
      h('textarea', { rows: 10, readonly: true }, text),
      h('div', { class: 'buttons' }, button('Fertig', close, { class: 'primary' })),
    ])
  }
}

export const pathText = (path: readonly string[]) => lineText([...path])

export type Tab = 'lernen' | 'ueben' | 'spielen'

const TABS: { id: Tab; label: string; icon: IconName; hash: string }[] = [
  { id: 'lernen', label: 'Lernen', icon: 'book', hash: '#/' },
  { id: 'ueben', label: 'Üben', icon: 'repeat', hash: '#/training' },
  { id: 'spielen', label: 'Spielen', icon: 'flag', hash: '#/spielen' },
]

/** Leiste unten mit den drei Bereichen der App. */
export const tabBar = (app: App, current: Tab): HTMLElement =>
  h(
    'nav',
    { class: 'tabs', 'aria-label': 'Bereiche' },
    ...TABS.map((tab) =>
      h(
        'button',
        { type: 'button', 'aria-current': tab.id === current ? 'page' : undefined, onclick: () => app.go(tab.hash) },
        icon(tab.icon),
        h('span', {}, tab.label),
      ),
    ),
  )

/** Große Zeile mit Symbol, Titel und einem Satz dazu. */
export const choice = (name: IconName, title: string, detail: string, onclick: () => void, disabled = false): HTMLElement =>
  h(
    'button',
    { type: 'button', class: 'choice', disabled, onclick },
    icon(name),
    h('span', { class: 'choice-text' }, h('span', { class: 'choice-title' }, title), h('span', { class: 'choice-detail' }, detail)),
    icon('next'),
  )
