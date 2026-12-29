type Child = Node | string | null | undefined | false
type Props = {
  class?: string
  onclick?: (event: MouseEvent) => void
  [attribute: string]: unknown
}

/** Baut ein Element. Texte landen immer als Text im DOM, nie als HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag)
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue
    if (name.startsWith('on') && typeof value === 'function') {
      element.addEventListener(name.slice(2), value as EventListener)
    } else if (name === 'class') element.className = String(value)
    else if (name in element && typeof value !== 'string') (element as Record<string, unknown>)[name] = value
    else element.setAttribute(name, value === true ? '' : String(value))
  }
  for (const child of children) if (child !== null && child !== undefined && child !== false) element.append(child)
  return element
}

export function button(label: string, onclick: () => void, props: Props = {}): HTMLButtonElement {
  const element = h('button', { type: 'button', ...props, onclick }, label)
  element.classList.add('button')
  return element
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Modales Fenster. Schließt mit Escape oder über die Knöpfe darin. */
export function openDialog(title: string, build: (close: () => void) => Child[]): void {
  const dialog = h('dialog', { class: 'dialog', 'aria-label': title })
  const close = () => {
    dialog.close()
    dialog.remove()
  }
  dialog.addEventListener('cancel', () => dialog.remove())
  // Die Überschrift bekommt den Fokus, sonst wäre gleich der erste Knopf umrandet.
  dialog.append(h('h2', { tabindex: '-1', autofocus: true }, title), ...build(close).filter((c): c is Node | string => !!c))
  document.body.append(dialog)
  dialog.showModal()
}

export function confirmDialog(title: string, text: string, confirmLabel: string): Promise<boolean> {
  return new Promise((resolve) => {
    openDialog(title, (close) => {
      const answer = (value: boolean) => () => {
        close()
        resolve(value)
      }
      return [
        h('p', { class: 'pre' }, text),
        h(
          'div',
          { class: 'buttons' },
          button('Abbrechen', answer(false)),
          button(confirmLabel, answer(true), { class: 'primary' }),
        ),
      ]
    })
    document.querySelector('dialog:last-of-type')?.addEventListener('cancel', () => resolve(false))
  })
}

let toastTimer: ReturnType<typeof setTimeout> | undefined

export function toast(text: string): void {
  document.querySelector('.toast')?.remove()
  clearTimeout(toastTimer)
  const element = h('div', { class: 'toast', role: 'status' }, text)
  document.body.append(element)
  toastTimer = setTimeout(() => element.remove(), 3500)
}
