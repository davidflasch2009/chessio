import type { App, Screen } from './app'
import { h } from './dom'
import { GameScreen, GameSetupScreen } from './game'
import { GamesScreen } from './games'
import { HomeScreen, PlayScreen, PositionsScreen, PracticeScreen } from './home'
import { LessonScreen } from './lesson'
import { ReviewGameScreen } from './review'
import { InfoScreen, SettingsScreen } from './settings'
import { mixedAvailable, MixedScreen, ReviewScreen } from './training'

/** Hash-Routen. Unbekannte oder veraltete Adressen führen zur Startseite. */
function open(app: App, hash: string): Screen | null {
  const [name = '', ...args] = hash.replace(/^#\/?/, '').split('/').map(safeDecode)
  const { index, store } = app
  const lesson = index.lesson(args[0] ?? '')
  switch (name) {
    case '':
      return new HomeScreen(app)
    case 'lektion':
      return lesson ? new LessonScreen(app, lesson) : null
    case 'training':
      return new PracticeScreen(app)
    case 'spielen':
      return new PlayScreen(app)
    case 'stellungen':
      return new PositionsScreen(app)
    case 'wiederholen':
      return ReviewScreen.create(app)
    case 'ueben': {
      const [chapterId = '', key = '', back = '#/'] = args
      return index.node(chapterId, key)?.move ? ReviewScreen.single(app, chapterId, key, back) : null
    }
    case 'gemischt':
      return mixedAvailable(app) ? new MixedScreen(app) : null
    case 'test':
      return new GameSetupScreen(app, null)
    case 'bot':
      return lesson ? new GameSetupScreen(app, lesson) : null
    case 'partie':
      return store.sessions.game ? new GameScreen(app, store.sessions.game) : null
    case 'partien':
      return new GamesScreen(app)
    case 'auswertung':
      return store.games.has(args[0] ?? '') ? new ReviewGameScreen(app, args[0]!) : null
    case 'einstellungen':
      return new SettingsScreen(app)
    case 'info':
      return new InfoScreen(app)
    default:
      return null
  }
}

function safeDecode(part: string): string {
  try {
    return decodeURIComponent(part)
  } catch {
    return part
  }
}

export function startRouter(app: App, root: HTMLElement): void {
  let current: Screen | null = null
  const render = () => {
    current?.destroy?.()
    current = null
    const screen = open(app, location.hash)
    if (!screen) {
      history.replaceState(null, '', '#/')
      current = new HomeScreen(app)
    } else current = screen
    root.replaceChildren(current?.element ?? h('main'))
    scrollTo(0, 0)
  }
  addEventListener('hashchange', render)
  // Kommt die App aus dem Hintergrund zurück, können inzwischen Stellungen fällig sein.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !(current instanceof HomeScreen || current instanceof PracticeScreen)) return
    const top = scrollY
    render()
    scrollTo(0, top)
  })
  render()
}
