import { Chess } from 'chess.js'
import type { Lesson, Stage } from '../core/course'
import { dueCards } from '../core/learning'
import { fenAfter, newMoves } from '../core/path'
import { lessonDone, nextLesson, REVIEW_FIRST } from '../core/progress'
import { needsBackup } from '../core/state'
import { count } from '../core/texts'
import type { App, Screen } from './app'
import { h } from './dom'
import { endOf } from './game'
import { icon } from './icons'
import { lessonHash } from './lesson'
import { choice, header, miniBoard, tabBar } from './parts'
import { mixedAvailable } from './training'

const moves = (lesson: Lesson) => count(newMoves(lesson), 'neuer Zug', 'neue Züge')

/** „Lernen“: ein großes Feld für die nächste Lektion, darunter der ganze Weg. */
export class HomeScreen implements Screen {
  readonly element: HTMLElement
  /** Von Hand auf- oder zugeklappte Stufen. Bleibt, solange die App offen ist. */
  private static readonly toggled = new Map<string, boolean>()

  constructor(private readonly app: App) {
    const { index, store } = app
    const due = dueCards(store.cards.values(), Date.now()).length
    const next = nextLesson(index, app.cards.rated, store.sessions.lesson)
    const done = index.lessons.filter((l) => lessonDone(l, app.cards.rated)).length
    const total = index.lessons.length
    const go = (hash: string) => () => app.go(hash)
    let part = ''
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
        this.hero(next),
        due >= REVIEW_FIRST && choice('repeat', `${count(due, 'Stellung', 'Stellungen')} wiederholen`, 'Damit sie im Kopf bleiben', go('#/wiederholen')),
        needsBackup(store.settings, store.cards.size > 0, Date.now()) &&
          h(
            'button',
            { type: 'button', class: 'notice', onclick: go('#/einstellungen') },
            store.settings.lastExportAt
              ? 'Dein letztes Backup ist über 14 Tage her. Tippe hier, um es zu erneuern.'
              : 'Dein Fortschritt liegt nur auf diesem Gerät. Tippe hier, um ihn zu sichern.',
          ),
        h(
          'div',
          { class: 'path-head' },
          h('h2', {}, 'Dein Weg'),
          h('span', { class: 'soft small' }, `${done} von ${total} Lektionen`),
          h('span', { class: 'bar', role: 'presentation' }, h('span', { class: 'bar-fill', style: `width: ${(100 * done) / total}%` })),
        ),
        ...index.course.stages.flatMap((stage) => {
          const heading = stage.part !== part && h('h3', { class: 'part' }, stage.part)
          part = stage.part
          return [heading, this.stage(stage, next)]
        }),
      ),
      tabBar(app, 'lernen'),
    )
  }

  private hero(next: Lesson | null): HTMLElement {
    const { app } = this
    if (!next) {
      return h(
        'button',
        { type: 'button', class: 'hero', onclick: () => app.go('#/gemischt') },
        h(
          'span',
          { class: 'hero-text' },
          h('span', { class: 'hero-kind' }, 'Alle Lektionen geschafft'),
          h('span', { class: 'hero-title' }, 'Spiel alles gemischt'),
          h('span', { class: 'hero-detail' }, 'Schwarz spielt wie in echten Partien'),
        ),
        h('span', { class: 'hero-start' }, 'Los geht’s'),
      )
    }
    const started = app.store.sessions.lesson?.lessonId === next.id
    const { moves: line, from } = next.lines[0]!
    return h(
      'button',
      { type: 'button', class: 'hero', onclick: () => app.go(lessonHash(next)) },
      h(
        'span',
        { class: 'hero-text' },
        h('span', { class: 'hero-kind' }, started ? 'Angefangen' : 'Als Nächstes'),
        h('span', { class: 'hero-title' }, next.title),
        h('span', { class: 'hero-detail' }, next.detail),
        h('span', { class: 'hero-detail' }, moves(next)),
      ),
      miniBoard(fenAfter(line.slice(0, from)), app.index.course.side),
      h('span', { class: 'hero-start' }, started ? 'Weitermachen' : 'Lektion starten'),
    )
  }

  /** Aufgeklappt ist nur die Stufe, in der es weitergeht. */
  private stage(stage: Stage, next: Lesson | null): HTMLElement {
    const { app } = this
    const finished = stage.lessons.filter((l) => lessonDone(l, app.cards.rated))
    const current = !!next && stage.lessons.includes(next)
    const all = finished.length === stage.lessons.length
    const list = h(
      'div',
      { class: 'stage-lessons' },
      ...stage.lessons.map((lesson) => {
        const done = finished.includes(lesson)
        return h(
          'button',
          { type: 'button', class: `row lesson${lesson === next ? ' lesson-next' : ''}`, onclick: () => app.go(lessonHash(lesson)) },
          h(
            'span',
            { class: 'choice-text' },
            h('span', { class: 'choice-title' }, lesson.title),
            h('span', { class: 'choice-detail' }, lesson.detail),
          ),
          done ? h('span', { class: 'done', role: 'img', 'aria-label': 'geschafft' }, icon('check')) : icon('next'),
        )
      }),
    )
    const arrow = icon('next')
    const head = h(
      'button',
      { type: 'button', class: 'row stage-head', onclick: () => set(!!list.hidden) },
      h(
        'span',
        { class: 'choice-text' },
        h('span', { class: 'choice-title' }, stage.title),
        h('span', { class: 'choice-detail' }, all ? 'Geschafft' : finished.length ? `${finished.length} von ${stage.lessons.length} geschafft` : count(stage.lessons.length, 'Lektion', 'Lektionen')),
      ),
      all && h('span', { class: 'done', 'aria-hidden': 'true' }, icon('check')),
      arrow,
    )
    const draw = (open: boolean) => {
      list.hidden = !open
      head.setAttribute('aria-expanded', String(open))
    }
    const set = (open: boolean) => {
      HomeScreen.toggled.set(stage.id, open)
      draw(open)
    }
    draw(HomeScreen.toggled.get(stage.id) ?? current)
    return h('section', { class: 'group stage' }, head, list)
  }
}

/** „Üben“: alles, was schon gelernt ist. */
export class PracticeScreen implements Screen {
  readonly element: HTMLElement

  constructor(app: App) {
    const due = dueCards(app.store.cards.values(), Date.now()).length
    const mixed = mixedAvailable(app)
    this.element = tabScreen(
      app,
      'ueben',
      'Üben',
      choice(
        'repeat',
        'Wiederholen',
        due ? `${count(due, 'Stellung ist', 'Stellungen sind')} heute dran. Du übst genau die Züge, die du sonst vergisst.` : 'Heute ist nichts dran. Was du lernst, taucht hier zur richtigen Zeit wieder auf.',
        () => app.go('#/wiederholen'),
        !due,
      ),
      choice(
        'shuffle',
        'Gemischt',
        mixed ? 'Schwarz spielt durcheinander, was du schon kennst. Wie in einer echten Partie.' : 'Geht ab deiner zweiten Lektion.',
        () => app.go('#/gemischt'),
        !mixed,
      ),
    )
  }
}

/** Darf man ab dem Ende dieser Lektion weiterspielen? Nach einem Matt geht nichts mehr. */
const playable = (app: App) => (lesson: Lesson) =>
  lessonDone(lesson, app.cards.rated) && !new Chess(fenAfter(endOf(lesson))).isGameOver()

/** „Spielen“: Partien gegen den Bot und die eigenen Partien. */
export class PlayScreen implements Screen {
  readonly element: HTMLElement

  constructor(app: App) {
    const learned = app.index.lessons.some(playable(app))
    this.element = tabScreen(
      app,
      'spielen',
      'Spielen',
      app.store.sessions.game && choice('next', 'Partie fortsetzen', 'Du hast noch eine offene Partie gegen den Bot.', () => app.go('#/partie')),
      choice('flag', 'Ganze Partie', 'Gegen den Bot, ohne Hilfe. Danach siehst du deine Fehler.', () => app.go('#/test')),
      choice(
        'board',
        'Ab gelernter Stellung',
        learned ? 'Spiel dort weiter, wo eine Lektion aufhört.' : 'Geht ab deiner ersten Lektion.',
        () => app.go('#/stellungen'),
        !learned,
      ),
      choice('list', 'Meine Partien', 'Hol deine Partien von chess.com und sieh, wo du abgewichen bist.', () => app.go('#/partien')),
    )
  }
}

function tabScreen(app: App, tab: 'ueben' | 'spielen', title: string, ...content: (Node | null | false)[]): HTMLElement {
  return h(
    'main',
    { class: 'screen page' },
    h('header', { class: 'header home-header' }, h('h1', {}, title)),
    h('div', { class: 'content' }, ...content),
    tabBar(app, tab),
  )
}

/** Auswahl einer geschafften Lektion, ab deren Ende gegen den Bot gespielt wird. */
export class PositionsScreen implements Screen {
  readonly element: HTMLElement

  constructor(app: App) {
    const stages = app.index.course.stages
      .map((stage) => ({ stage, lessons: stage.lessons.filter(playable(app)) }))
      .filter(({ lessons }) => lessons.length)
    this.element = h(
      'main',
      { class: 'screen page' },
      header('Ab gelernter Stellung', () => app.go('#/spielen')),
      h(
        'div',
        { class: 'content' },
        !stages.length && h('p', {}, 'Mach zuerst eine Lektion. Danach kannst du von dort weiterspielen.'),
        ...stages.flatMap(({ stage, lessons }) => [
          h('h3', { class: 'part' }, stage.title),
          h(
            'div',
            { class: 'group' },
            ...lessons.map((lesson) =>
              h(
                'button',
                { type: 'button', class: 'row learned', onclick: () => app.go(`#/bot/${encodeURIComponent(lesson.id)}`) },
                h('span', { class: 'choice-text' }, h('span', { class: 'choice-title' }, lesson.title), h('span', { class: 'choice-detail' }, lesson.detail)),
                miniBoard(fenAfter(endOf(lesson)), app.index.course.side),
              ),
            ),
          ),
        ]),
      ),
    )
  }
}
