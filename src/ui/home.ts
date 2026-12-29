import { Chess } from 'chess.js'
import type { Chapter, Unit } from '../core/course'
import { dueCards, type StoredCard } from '../core/learning'
import { isUnlocked, nextAction, nextUnit, passedCount, startedUnit, unitStatus } from '../core/progress'
import { needsBackup } from '../core/state'
import type { App, Screen } from './app'
import { button, h } from './dom'
import { icon, type IconName } from './icons'
import { header, miniBoard } from './parts'
import { count, mixedAvailable } from './training'

/** Stellung nach diesen Zügen, für die kleinen Bretter. */
function fenAfter(moves: readonly string[]): string {
  const chess = new Chess()
  for (const san of moves) chess.move(san)
  return chess.fen()
}

interface Next {
  hash: string
  kind: string
  title: string
  detail: string
  fen: string
}

/** Was der Weiter-Knopf als Nächstes öffnet (Bauplan 6.6). */
function nextStep(app: App, due: readonly StoredCard[]): Next {
  const { index, store } = app
  const { course } = index
  const started = startedUnit(index, store.units)
  const fresh = nextUnit(course, store.units, store.settings.openedChapters)
  const action = nextAction({ started: started?.id ?? null, due: due.length, next: fresh?.unit.id ?? null })
  if (action.type === 'review') {
    return {
      hash: '#/wiederholen',
      kind: 'Wiederholen',
      title: count(due.length, 'Stellung', 'Stellungen'),
      detail: 'Damit sie im Kopf bleiben',
      fen: `${due[0]!.key} 0 1`,
    }
  }
  if (action.type === 'mixed') {
    return {
      hash: '#/gemischt',
      kind: 'Gemischt',
      title: 'Alle Varianten durcheinander',
      detail: 'Schwarz spielt wie in echten Partien',
      fen: fenAfter(course.startMoves),
    }
  }
  const { chapter, unit } = index.unit(action.unitId)!
  const resumed = action.type === 'resume' ? started!.snapshot!.position : 0
  return {
    hash: `#/einheit/${encodeURIComponent(unit.id)}`,
    kind: action.type === 'resume' ? 'Angefangen' : 'Neue Einheit',
    title: unit.title,
    detail: chapter.title,
    // Eine neue Einheit zeigt ihr Ziel, eine angefangene den Stand.
    fen: fenAfter(resumed ? unit.moves.slice(0, resumed) : unit.moves),
  }
}

export class HomeScreen implements Screen {
  readonly element: HTMLElement

  constructor(app: App) {
    const { index, store } = app
    const { course } = index
    const due = dueCards(store.cards.values(), Date.now())
    const next = nextStep(app, due)
    const mixed = mixedAvailable(app)
    const go = (hash: string) => () => app.go(hash)
    this.element = h(
      'main',
      { class: 'screen page' },
      h(
        'header',
        { class: 'header home-header' },
        h('h1', {}, 'Chessio'),
        h('button', { type: 'button', class: 'icon-button', 'aria-label': 'Einstellungen', onclick: go('#/einstellungen') }, icon('settings')),
      ),
      h(
        'div',
        { class: 'content' },
        needsBackup(store.settings, store.cards.size > 0, Date.now()) &&
          h(
            'button',
            { type: 'button', class: 'notice', onclick: go('#/einstellungen') },
            store.settings.lastExportAt
              ? 'Dein letztes Backup ist über 14 Tage her. Tippe hier, um es zu erneuern.'
              : 'Dein Fortschritt liegt nur auf diesem Gerät. Tippe hier, um ihn zu sichern.',
          ),
        h(
          'button',
          { type: 'button', class: 'hero', onclick: go(next.hash) },
          h(
            'span',
            { class: 'hero-text' },
            h('span', { class: 'hero-kind' }, next.kind),
            h('span', { class: 'hero-title' }, next.title),
            h('span', { class: 'hero-detail' }, next.detail),
          ),
          miniBoard(next.fen, course.side),
        ),
        store.sessions.game && tile('flag', 'Offene Partie fortsetzen', 'Gegen den Bot', go('#/partie')),
        h(
          'div',
          { class: 'tiles' },
          tile('repeat', 'Wiederholen', due.length ? count(due.length, 'Stellung', 'Stellungen') : 'Nichts fällig', go('#/wiederholen'), !due.length),
          tile('shuffle', 'Gemischt', mixed ? 'Alles durcheinander' : 'Ab der 1. Einheit', go('#/gemischt'), !mixed),
          tile('flag', 'Testpartie', 'Gegen den Bot', go('#/test')),
          tile('list', 'Meine Partien', 'Von chess.com', go('#/partien')),
        ),
        h('h2', {}, 'Kapitel'),
        h('div', { class: 'chapters' }, ...course.chapters.map((chapter) => chapterCard(app, chapter))),
      ),
      h('div', { class: 'actions' }, button('Weiter', go(next.hash), { class: 'primary' })),
    )
  }
}

function tile(name: IconName, title: string, detail: string, onclick: () => void, disabled = false): HTMLElement {
  return h(
    'button',
    { type: 'button', class: 'tile', disabled, onclick },
    icon(name),
    h('span', { class: 'tile-title' }, title),
    h('span', { class: 'tile-detail' }, detail),
  )
}

function chapterCard(app: App, chapter: Chapter): HTMLElement {
  const { store, index } = app
  const { course } = index
  const passed = passedCount(chapter, store.units)
  const open = isUnlocked(course, chapter, store.units, store.settings.openedChapters)
  // Das Bild zeigt die Stellung nach dem ersten eigenen Zug im Kapitel.
  const fen = fenAfter(chapter.units[0]!.moves.slice(0, course.startMoves.length + 2))
  return h(
    'button',
    { type: 'button', class: `chapter-card${open ? '' : ' locked'}`, onclick: () => app.go(`#/kapitel/${chapter.id}`) },
    miniBoard(fen, course.side),
    h('span', { class: 'chapter-title' }, chapter.title),
    h('span', { class: 'chapter-info' }, ...(open ? [`${passed} von ${chapter.units.length} geschafft`] : [icon('lock'), 'Noch gesperrt'])),
    h('span', { class: 'bar', role: 'presentation' }, h('span', { class: 'bar-fill', style: `width: ${(100 * passed) / chapter.units.length}%` })),
  )
}

export class ChapterScreen implements Screen {
  readonly element: HTMLElement

  constructor(app: App, chapterId: string) {
    const { index, store } = app
    const chapter = index.chapter(chapterId)!
    const open = isUnlocked(index.course, chapter, store.units, store.settings.openedChapters)
    const next = chapter.units.find((u) => !store.units.get(u.id)?.passedAt)
    this.element = h(
      'main',
      { class: 'screen page' },
      header(chapter.title, () => app.go('#/')),
      h(
        'div',
        { class: 'content' },
        ...chapter.intro.split('\n').map((p) => h('p', {}, p)),
        !open &&
          h(
            'div',
            { class: 'notice' },
            h('p', {}, 'Dieses Zusatzkapitel öffnet sich, wenn du in den ersten beiden Kapiteln je 80 % der Einheiten geschafft hast.'),
            button('Trotzdem öffnen', () => {
              store.saveSettings({ openedChapters: [...store.settings.openedChapters, chapter.id] })
              this.element.replaceWith(new ChapterScreen(app, chapterId).element)
            }),
          ),
        h('h2', {}, `${count(chapter.units.length, 'Einheit', 'Einheiten')}`),
        ...groupUnits(chapter.units).map(({ name, units }) =>
          h(
            'section',
            { class: 'unit-group' },
            units.length > 1 && h('h3', {}, name),
            h('div', { class: 'group' }, ...units.map((unit) => {
              const status = unitStatus(store.units.get(unit.id))
              return h(
                'button',
                {
                  type: 'button',
                  class: 'row',
                  disabled: !open,
                  'aria-label': `${unit.title}, ${status}`,
                  onclick: () => app.go(`#/einheit/${encodeURIComponent(unit.id)}`),
                },
                h('span', {}, units.length > 1 && unit.title !== name ? unit.title.slice(name.length + 2) : unit.title),
                h(
                  'span',
                  { class: `unit-status unit-${status}` },
                  status === 'geschafft' ? icon('check') : status === 'angefangen' ? 'angefangen' : null,
                ),
                icon('next'),
              )
            })),
          ),
        ),
      ),
      open &&
        next &&
        h(
          'div',
          { class: 'actions' },
          button('Nächste Einheit', () => app.go(`#/einheit/${encodeURIComponent(next.id)}`), { class: 'primary wide' }),
        ),
    )
  }
}

/** Fasst Einheiten mit gleichem Namen vor dem Doppelpunkt zusammen, die häufigste Gruppe zuerst. */
export function groupUnits(units: readonly Unit[]): { name: string; units: Unit[] }[] {
  const groups = new Map<string, Unit[]>()
  for (const unit of units) {
    const name = unit.title.split(': ')[0]!
    groups.set(name, [...(groups.get(name) ?? []), unit])
  }
  return [...groups].map(([name, list]) => ({ name, units: list }))
}
