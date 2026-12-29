import { fetchGames, ImportError, parsePgnText, type ImportedGame } from '../core/importGames'
import type { GameRecord } from '../core/state'
import { count, sideName } from '../core/texts'
import { sayInstead, sayMove } from '../core/speech'
import type { Trace } from '../core/trace'
import type { App, Screen } from './app'
import { button, h, openDialog, sleep, toast } from './dom'
import { header } from './parts'
import { countGame, gradeDeviation, traceOf, traceSummary } from './review'

/** Importierte Partien: von chess.com oder als eingefügte PGN. */
export class GamesScreen implements Screen {
  readonly element: HTMLElement
  private readonly content = h('div', { class: 'content' })
  private readonly actions = h('div', { class: 'actions' })
  private readonly traces = new Map<string, Trace>()
  private closed = false
  private busy: string | null = null

  constructor(private readonly app: App) {
    this.element = h('main', { class: 'screen page' }, header('Meine Partien', () => app.go('#/spielen')), this.content, this.actions)
    this.draw()
    void this.gradeOpen()
  }

  destroy(): void {
    this.closed = true
  }

  private trace(game: GameRecord): Trace {
    const known = this.traces.get(game.id)
    if (known) return known
    const trace = traceOf(this.app, game)
    this.traces.set(game.id, trace)
    return trace
  }

  private draw(): void {
    const side = this.app.index.course.side
    const own = [...this.app.store.games.values()]
      .filter((g) => g.source !== 'test')
      .sort((a, b) => (b.playedAt ?? 0) - (a.playedAt ?? 0))
    const mine = own.filter((g) => g.side === side)
    const italian = mine.filter((g) => this.trace(g).reachedCourse)
    this.content.replaceChildren(
      ...(this.busy ? [h('p', { class: 'notice', role: 'status' }, this.busy)] : []),
      ...(own.length ? this.summary(mine, italian) : [h('p', {}, EMPTY_TEXT)]),
      ...italian.map((game) => this.item(game)),
    )
    this.actions.replaceChildren(
      button('PGN einfügen', () => this.pasteDialog(), { disabled: !!this.busy }),
      button('Von chess.com holen', () => void this.fetch(), { class: 'primary', disabled: !!this.busy }),
    )
  }

  private summary(mine: GameRecord[], italian: GameRecord[]): Node[] {
    const other = mine.length - italian.length
    const deviations = new Map<string, number>()
    for (const game of italian) {
      const { deviation } = this.trace(game)
      if (deviation?.by !== 'me' || !deviation.expected) continue
      const text = sayInstead(deviation.fen, deviation.played, deviation.expected.node.move!.san)
      deviations.set(text, (deviations.get(text) ?? 0) + 1)
    }
    const top = [...deviations].sort((a, b) => b[1] - a[1])[0]
    return [
      h(
        'div',
        { class: 'notice' },
        h('p', {}, `${count(mine.length, 'Partie', 'Partien')} mit ${sideName(this.app.index.course.side)}, davon ${italian.length} Italienisch und ${other} mit einer anderen Eröffnung.`),
        h(
          'p',
          {},
          top
            ? `Deine häufigste Abweichung: ${top[0]} (${top[1]}×).`
            : italian.length
              ? 'Du bist noch nie zuerst vom Kurs abgewichen.'
              : '',
        ),
      ),
    ]
  }

  private item(game: GameRecord): HTMLElement {
    const trace = this.trace(game)
    const mine = trace.deviation?.by === 'me'
    const color = game.deviationGrade?.color
    const mark = !mine ? '' : color === 'blue' ? '★ guter Zug' : color === 'red' ? '✕ Fehler' : '? nicht der Kurszug'
    const date = game.playedAt ? new Date(game.playedAt).toLocaleDateString('de-DE') : 'ohne Datum'
    const expected = trace.deviation?.expected?.node.move
    return h(
      'button',
      {
        type: 'button',
        class: 'list-item game-item',
        onclick: () => this.app.go(`#/auswertung/${encodeURIComponent(game.id)}`),
      },
      h('span', { class: 'soft small' }, `${date} gegen ${game.side === 'white' ? game.black : game.white}, ${game.result}`),
      h('span', {}, traceSummary(trace)),
      mine && expected && h('span', {}, `Richtig: ${sayMove(trace.deviation!.fen, expected.san)}`),
      mark && h('span', { class: `mark-text mark-text-${color ?? 'gray'}` }, mark),
    )
  }

  private async fetch(): Promise<void> {
    const name = this.app.store.settings.username.trim()
    if (!name) {
      toast('Trag zuerst deinen Benutzernamen in den Einstellungen ein.')
      this.app.go('#/einstellungen')
      return
    }
    this.busy = 'Hole deine Partien von chess.com …'
    this.draw()
    try {
      const games = await fetchGames(name, { fetch: (url) => fetch(url), sleep })
      this.add(games, 'chesscom')
    } catch (error) {
      toast(error instanceof ImportError ? error.message : 'Der Import hat nicht geklappt. Du kannst Partien als PGN einfügen.')
    }
    this.busy = null
    if (this.closed) return
    this.draw()
    void this.gradeOpen()
  }

  private pasteDialog(): void {
    openDialog('Partien einfügen', (close) => {
      const text = h('textarea', { rows: 10, placeholder: '[Event "…"]\n\n1. e4 e5 2. Nf3 …', 'aria-label': 'PGN' })
      const error = h('p', { class: 'dialog-error', role: 'alert' })
      return [
        h('p', {}, 'Füge eine oder mehrere Partien als PGN ein. Auf chess.com findest du sie unter „Teilen“.'),
        text,
        error,
        h(
          'div',
          { class: 'buttons' },
          button('Abbrechen', close),
          button(
            'Übernehmen',
            () => {
              const { games, skipped } = parsePgnText(text.value, this.app.store.settings.username)
              if (!games.length) {
                error.textContent = 'Darin steckt keine lesbare Partie mit Standardschach.'
                return
              }
              close()
              this.add(games, 'pgn', skipped)
              this.draw()
              void this.gradeOpen()
            },
            { class: 'primary' },
          ),
        ),
      ]
    })
  }

  private add(games: ImportedGame[], source: 'chesscom' | 'pgn', skipped = 0): void {
    const fresh = games.filter((g) => !this.app.store.games.has(g.id))
    for (const game of fresh) {
      const record: GameRecord = { ...game, source, counted: false, mistakes: null, deviationGrade: null }
      this.app.store.saveGame(record)
      if (game.side === this.app.index.course.side) countGame(this.app, record, this.trace(record))
    }
    const parts = [`${count(fresh.length, 'neue Partie', 'neue Partien')}`]
    if (games.length > fresh.length) parts.push(`${games.length - fresh.length} schon bekannt`)
    if (skipped) parts.push(`${skipped} übersprungen`)
    toast(parts.join(', '))
  }

  /** Prüft eigene Abweichungen nacheinander mit der Engine. */
  private async gradeOpen(): Promise<void> {
    for (const game of [...this.app.store.games.values()]) {
      if (this.closed) return
      if (game.source === 'test' || game.deviationGrade || game.side !== this.app.index.course.side) continue
      const trace = this.trace(game)
      if (trace.deviation?.by !== 'me' || !trace.reachedCourse) continue
      const grade = await gradeDeviation(this.app, game, trace)
      if (this.closed || grade?.color === 'unknown') return
      this.draw()
    }
  }
}

const EMPTY_TEXT =
  'Hier siehst du, wie gut deine echten Partien zum Kurs passen. Hol sie von chess.com oder füge sie als PGN ein.'
