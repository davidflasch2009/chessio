import { Chess } from 'chess.js'
import type { Side } from '../core/chess'
import type { Chapter, CourseNode } from '../core/course'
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

/** Kleines Standbild einer Stellung, nur zum Anschauen. */
export function miniBoard(fen: string, side: Side): HTMLElement {
  const board = h('span', { class: 'mini-board', 'aria-hidden': 'true' })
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
  row.append(
    h(
      'button',
      { type: 'button', class: 'text-button quiet', onclick: () => reportDialog(app, context, shown) },
      'Stimmt nicht',
    ),
  )
  element.append(row)
  return element
}

export function nodeExplanation(app: App, context: ExplanationContext, node: CourseNode, label?: string): HTMLElement {
  const move = node.move!
  return explanation(app, context, { ...(label ? { label } : {}), short: move.short, more: move.more })
}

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

/** Fortschritt im Kapitel. Der Balken wächst sichtbar vom alten auf den neuen Stand. */
export function chapterProgress(chapter: Chapter, before: number, now: number): HTMLElement {
  const width = (passed: number) => `${(100 * passed) / chapter.units.length}%`
  const fill = h('span', { class: 'bar-fill' })
  fill.style.width = width(before)
  if (now !== before) requestAnimationFrame(() => requestAnimationFrame(() => (fill.style.width = width(now))))
  return h(
    'div',
    { class: 'chapter-progress' },
    h('span', {}, chapter.title),
    h('span', {}, `${now} von ${chapter.units.length} geschafft`),
    h('span', { class: 'bar', role: 'presentation' }, fill),
  )
}
