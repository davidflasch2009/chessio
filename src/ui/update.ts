import { registerSW } from 'virtual:pwa-register'
import { button, h } from './dom'

/** Meldet eine neue Version und lädt sie erst nach einem Tipp, damit kein Training unterbrochen wird. */
export function watchForUpdates(): void {
  const update = registerSW({
    onNeedRefresh() {
      document.querySelector('.update-note')?.remove()
      const note = h(
        'div',
        { class: 'update-note', role: 'status' },
        h('span', {}, 'Es gibt eine neue Version.'),
        button('Später', () => note.remove()),
        button('Neu laden', () => void update(true), { class: 'primary' }),
      )
      document.body.append(note)
    },
    onRegisteredSW(_url, registration) {
      // Als Home-Bildschirm-App bleibt die Seite lange offen, darum beim Zurückkehren nachsehen.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && navigator.onLine) void registration?.update().catch(() => undefined)
      })
    },
  })
}
