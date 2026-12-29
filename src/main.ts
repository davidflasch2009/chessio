// Erst die Bibliothek, damit app.css sie überschreiben kann.
import '@lichess-org/chessground/assets/chessground.base.css'
import './ui/theme.css'
import './ui/pieces.css'
import './ui/app.css'
import type { Course } from './core/course'
import { CourseIndex } from './core/course'
import { Scheduler } from './core/learning'
import courseData from './course.json'
import { StockfishEngine } from './engine/stockfish'
import { Store } from './storage/db'
import { App } from './ui/app'
import { setAppearance } from './ui/appearance'
import { h, toast } from './ui/dom'
import { startRouter } from './ui/router'
import { Sounds } from './ui/sound'
import { watchForUpdates } from './ui/update'

async function start(): Promise<void> {
  // Ohne diesen Zuhörer zeigt Safari am iPhone gedrückte Knöpfe nicht an.
  document.addEventListener('touchstart', () => undefined, { passive: true })
  const root = document.querySelector<HTMLElement>('#app')!
  let hint = 'Schließ die App ganz und öffne sie noch einmal.'
  try {
    const store = await Store.open().catch((error: unknown) => {
      hint = 'Der Speicher dieses Browsers ist nicht erreichbar. Im privaten Modus kann das passieren. Öffne die App in einem normalen Fenster.'
      throw error
    })
    const scheduler = await Scheduler.create()
    store.onError = () => toast('Speichern hat nicht geklappt. Ist auf dem Gerät noch Platz frei?')
    setAppearance(store.settings.appearance)
    void navigator.storage?.persist?.().catch(() => false)
    const index = new CourseIndex(courseData as unknown as Course)
    const app = new App(index, store, new StockfishEngine(), scheduler, new Sounds(() => store.settings.sound))
    app.resetChangedCards()
    startRouter(app, root)
  } catch (error) {
    console.error(error)
    root.replaceChildren(
      h(
        'main',
        { class: 'screen page' },
        h(
          'div',
          { class: 'content' },
          h('h1', {}, 'Chessio startet nicht'),
          h('p', {}, hint),
        ),
      ),
    )
  }
  watchForUpdates()
}

void start()
