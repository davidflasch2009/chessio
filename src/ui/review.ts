import { Chess } from 'chess.js'
import { START_FEN } from '../core/chess'
import { findMistakes, type GameMistake } from '../core/gameReview'
import { gradeMove, type Grade } from '../core/grading'
import type { GameRecord } from '../core/state'
import { plainText, quoteMove, sayInstead, sayMove } from '../core/speech'
import { numbered } from '../core/texts'
import { traceGame, type Trace } from '../core/trace'
import type { App, Screen } from './app'
import { Board } from './board'
import { button, h } from './dom'
import { explanation, header, iconButton } from './parts'
import { resultOf } from './game'

/** Verfolgt eine Partie. Bei Testpartien zählt auch die Reihenfolge der ersten Züge. */
export const traceOf = (app: App, game: GameRecord): Trace =>
  traceGame(app.index, game.moves, { strict: game.source === 'test' })

/** Satz dazu, wie weit der Kurs reichte und wer abgewichen ist. */
export function traceSummary(trace: Trace): string {
  const { deviation, lastCourseMove, reachedCourse } = trace
  const until = lastCourseMove > 0 ? `Bis Zug ${lastCourseMove} warst du im Kurs.` : ''
  if (!deviation) {
    if (trace.completed) return `${until} Du hast die Variante bis zum Ende richtig gespielt.`
    return `${until || 'Die Partie war sehr kurz.'} Dann war die Partie zu Ende.`
  }
  const move = quoteMove(deviation.fen, deviation.played)
  if (deviation.by === 'me') return `${until} Mit ${move} bist du vom Kurs abgewichen.`.trim()
  if (!reachedCourse) return `${until} Mit ${move} hat dein Gegner eine andere Eröffnung gewählt.`.trim()
  return `${until} Mit ${move} hat dein Gegner etwas gespielt, das nicht im Kurs ist.`.trim()
}

/** Bewertet die eigene Abweichung mit der Engine und merkt sich das Ergebnis. */
export async function gradeDeviation(app: App, game: GameRecord, trace: Trace): Promise<Grade | null> {
  if (game.deviationGrade) return game.deviationGrade
  const { deviation } = trace
  if (deviation?.by !== 'me') return null
  const grade = await gradeMove(deviation.fen, game.side, deviation.played, deviation.expected?.node, app.engine, app.grades)
  if (grade.color === 'unknown') return grade
  app.store.saveGame({ ...app.store.games.get(game.id)!, deviationGrade: grade })
  return grade
}

/**
 * Überträgt eine Partie einmalig in die Lernkarten: Die eigene Abweichung kommt bald wieder,
 * in Testpartien zählen richtig gespielte Kurszüge als gekonnt.
 */
export function countGame(app: App, game: GameRecord, trace: Trace): void {
  if (game.counted) return
  const { deviation } = trace
  if (deviation?.by === 'me' && deviation.expected) app.soonAgain(deviation.expected.chapterId, deviation.key)
  if (game.source === 'test') {
    const rated = new Set<string>()
    for (const { key, chapters } of trace.correct) {
      // Passt der Zug zu mehreren Kapiteln, zählen alle Karten, die es schon gibt.
      for (const chapterId of chapters) {
        const id = app.index.cardId(chapterId, key)
        if (!app.store.cards.has(id) || rated.has(id)) continue
        rated.add(id)
        app.rate(chapterId, key, 'good')
      }
    }
  }
  app.store.saveGame({ ...game, counted: true })
}

/** Auswertung einer Testpartie oder einer importierten Partie. */
export class ReviewGameScreen implements Screen {
  readonly element: HTMLElement
  private readonly board: Board
  private readonly info = h('div', { class: 'panel-body review-body' })
  private readonly actions = h('div', { class: 'actions' })
  private readonly trace: Trace
  private readonly back: string
  private readonly note = h('p', { class: 'soft', role: 'status' })
  /** Bewertung der eigenen Abweichung. Ohne Engine `unknown`, das wird nicht gespeichert. */
  private grade: Grade | null
  private closed = false

  constructor(
    private readonly app: App,
    private readonly id: string,
  ) {
    const game = this.game
    this.back = game.source === 'test' ? '#/spielen' : '#/partien'
    this.trace = traceOf(app, game)
    this.grade = game.deviationGrade
    countGame(app, game, this.trace)
    this.board = new Board(game.side)
    this.element = h(
      'main',
      { class: 'screen board-screen' },
      header('Auswertung', () => app.go(this.back)),
      this.board.element,
      h('section', { class: 'panel' }, this.info),
      this.actions,
    )
    void this.start()
  }

  destroy(): void {
    this.closed = true
    this.board.destroy()
  }

  private get game(): GameRecord {
    return this.app.store.games.get(this.id)!
  }

  private async start(): Promise<void> {
    this.draw(null)
    try {
      const before = this.grade
      this.grade = await gradeDeviation(this.app, this.game, this.trace)
      if (this.closed) return
      if (this.grade !== before) this.draw(null)
      if (!this.game.mistakes) {
        const chess = new Chess(START_FEN)
        const skip = new Set<number>()
        const good = new Set(this.trace.correct.map((c) => c.key))
        this.game.moves.forEach((san, ply) => {
          if (good.has(chess.fen().split(' ').slice(0, 4).join(' '))) skip.add(ply)
          chess.move(san)
        })
        const mistakes = await findMistakes(this.game.moves, this.game.side, this.app.engine, {
          skip,
          cancelled: () => this.closed,
          onProgress: (done, total) => {
            if (this.closed) return
            this.note.textContent = `Suche Fehler … ${done} von ${total}`
            if (!this.note.isConnected) this.info.append(this.note)
          },
        })
        if (this.closed) return
        this.app.store.saveGame({ ...this.game, mistakes })
        this.draw(null)
      }
    } catch {
      if (!this.closed) this.draw('Die Engine ist gerade nicht da. Öffne die Auswertung später noch einmal.')
    }
  }

  private draw(note: string | null): void {
    const { game, trace, app } = this
    const { deviation } = trace
    const chess = new Chess(START_FEN)
    for (const san of game.moves) chess.move(san)
    const parts: Node[] = []
    if (game.source === 'test') {
      parts.push(h('p', { class: 'review-result' }, resultOf(chess, game.resigned === true, game.side === 'white').text))
    }
    parts.push(h('p', {}, traceSummary(trace)))
    const practise: Node[] = []
    if (deviation?.by === 'me' && deviation.expected) {
      const { node, chapterId } = deviation.expected
      const { grade } = this
      const played = `„${sayMove(deviation.fen, deviation.played)}“`
      parts.push(
        h(
          'p',
          { class: `status status-${grade?.color === 'blue' ? 'blue' : grade?.color === 'red' ? 'red' : 'gray'}` },
          grade?.color === 'blue'
            ? `★ ${played} war ein guter Zug, nur nicht der aus deinem Kurs.`
            : grade?.color === 'red'
              ? `✕ ${played} war schwächer als der Kurszug.`
              : grade
                ? `? ${played} war nicht der Kurszug.`
                : `Prüfe ${played} …`,
        ),
        explanation(
          app,
          { fen: deviation.fen, path: game.moves.slice(0, deviation.ply), move: node.move!.san },
          {
            label: `Kurszug: ${sayMove(deviation.fen, node.move!.san)}`,
            short: plainText(node.move!.short),
            more: plainText(node.move!.more),
          },
        ),
      )
      practise.push(
        button(
          'Diese Stellung üben',
          () => app.go(`#/ueben/${chapterId}/${encodeURIComponent(deviation.key)}/${encodeURIComponent(`#/auswertung/${encodeURIComponent(this.id)}`)}`),
          { class: 'primary' },
        ),
      )
    }
    if (note) {
      this.note.textContent = note
      parts.push(this.note)
    }
    if (game.mistakes) {
      parts.push(h('h2', {}, game.mistakes.length ? 'Deine gröbsten Fehler' : 'Keine groben Fehler gefunden'))
      for (const mistake of game.mistakes) {
        parts.push(
          h(
            'button',
            { type: 'button', class: 'list-item', onclick: () => this.showMistake(mistake) },
            h('span', {}, sayInstead(mistake.fen, mistake.played, mistake.better)),
            h('span', { class: 'soft' }, `−${Math.round(mistake.loss)} % Gewinnchance`),
          ),
        )
      }
    }
    const scroll = this.info.scrollTop
    this.info.replaceChildren(...parts)
    this.info.scrollTop = scroll
    if (deviation) {
      const move = new Chess(deviation.fen).move(deviation.played)
      const course = deviation.expected?.node.move
      this.board.show({
        fen: deviation.fen,
        arrows: [
          { arrow: { from: move.from, to: move.to }, bad: true },
          ...(course ? [{ arrow: { from: course.uci.slice(0, 2), to: course.uci.slice(2, 4) } }] : []),
        ],
      })
    } else {
      const last = chess.history({ verbose: true }).at(-1)
      this.board.show({ fen: chess.fen(), lastMove: last ? { from: last.from, to: last.to } : null })
    }
    this.actions.replaceChildren(button('Fertig', () => app.go(this.back)), ...practise)
  }

  /** Klickt sich durch den Fehler oder die bessere Fortsetzung. */
  private showMistake(mistake: GameMistake): void {
    let better = true
    let index = 0
    const show = () => {
      const line = better ? mistake.betterLine : mistake.playedLine
      const chess = new Chess(mistake.fen)
      let last: { from: string; to: string } | null = null
      for (const san of line.slice(0, index)) {
        const move = chess.move(san)
        last = { from: move.from, to: move.to }
      }
      const first = new Chess(mistake.fen).move(line[0]!)
      this.board.show({
        fen: chess.fen(),
        lastMove: last,
        arrows: index === 0 ? [{ arrow: { from: first.from, to: first.to }, bad: !better }] : [],
        marks: index === 1 ? [{ square: first.to, mark: better ? 'green' : 'red' }] : [],
      })
      const choose = (value: boolean) => () => {
        better = value
        index = 0
        show()
      }
      const chessText = new Chess(mistake.fen)
      const moves = line.map((san, i) => {
        const label = i === 0 || chessText.turn() === 'w' ? numbered(chessText.fen(), san) : san
        chessText.move(san)
        return h('span', { class: i === index - 1 ? 'current-move' : '' }, `${label} `)
      })
      this.info.replaceChildren(
        h('p', {}, `Du hast „${sayMove(mistake.fen, mistake.played)}“ gespielt. Besser war „${sayMove(mistake.fen, mistake.better)}“.`),
        h(
          'div',
          { class: 'segmented' },
          h('button', { type: 'button', onclick: choose(true), 'aria-pressed': String(better) }, `Besser: ${mistake.better}`),
          h('button', { type: 'button', onclick: choose(false), 'aria-pressed': String(!better) }, `Gespielt: ${mistake.played}`),
        ),
        h('p', { class: 'move-list' }, ...moves),
      )
      const step = (by: number) => () => {
        index += by
        show()
      }
      this.actions.replaceChildren(
        button('Übersicht', () => this.draw(null)),
        iconButton('back', 'Ein Zug zurück', step(-1), { disabled: index === 0 }),
        iconButton('next', 'Ein Zug vor', step(1), { disabled: index >= line.length, class: 'primary' }),
      )
    }
    show()
  }
}
