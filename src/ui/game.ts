import { Chess } from 'chess.js'
import { botDelay, BOT_LEVELS, chooseBotMove, pickBookMove, type BotLevel } from '../core/bot'
import { START_FEN } from '../core/chess'
import type { Lesson } from '../core/course'
import { fenAfter } from '../core/path'
import type { BotGame } from '../core/state'
import { lineText, sideName } from '../core/texts'
import { bookReplies } from '../core/trace'
import type { App, Screen } from './app'
import { ANIMATION_S, Board } from './board'
import { button, confirmDialog, h, sleep } from './dom'
import { header, miniBoard, segmented } from './parts'

export const levelChoice = (app: App) =>
  segmented(
    'Stärke des Bots',
    { leicht: BOT_LEVELS.leicht.label, mittel: BOT_LEVELS.mittel.label, schwer: BOT_LEVELS.schwer.label },
    app.store.settings.botLevel,
    (botLevel: BotLevel) => app.store.saveSettings({ botLevel }),
  )

/** Züge bis zum Ende der ersten Zugfolge einer Lektion. */
export const endOf = (lesson: Lesson): readonly string[] => lesson.lines[0]!.moves

/** Auswahl der Bot-Stufe vor einer Partie. */
export class GameSetupScreen implements Screen {
  readonly element: HTMLElement

  /** Mit `lesson` geht es in der Stellung los, mit der diese Lektion endet. */
  constructor(app: App, lesson: Lesson | null) {
    const running = app.store.sessions.game
    const start = () => {
      const moves = lesson ? [...endOf(lesson)] : []
      app.store.saveSession('game', {
        id: crypto.randomUUID(),
        mode: lesson ? 'free' : 'test',
        level: app.store.settings.botLevel,
        startedAt: Date.now(),
        moves,
        fixedPlies: moves.length,
        resigned: false,
      })
      app.go('#/partie')
    }
    this.element = h(
      'main',
      { class: 'screen page' },
      header(lesson ? 'Ab gelernter Stellung' : 'Ganze Partie', () => app.go(lesson ? '#/stellungen' : '#/spielen')),
      h(
        'div',
        { class: 'content' },
        h(
          'p',
          {},
          lesson
            ? 'Du spielst dort weiter, wo die Lektion aufhört. Züge zurücknehmen ist erlaubt.'
            : `Eine ganze Partie mit ${sideName(app.index.course.side)}, ohne Hilfe. Danach siehst du, wie weit du im Kurs warst und was deine gröbsten Fehler waren.`,
        ),
        lesson && h('div', { class: 'setup-board' }, miniBoard(fenAfter(endOf(lesson)), app.index.course.side)),
        h('h2', {}, 'Stärke des Bots'),
        levelChoice(app),
        running && h('p', { class: 'soft' }, 'Du hast noch eine offene Partie. Eine neue Partie ersetzt sie.'),
      ),
      h(
        'div',
        { class: 'actions' },
        running && button('Offene Partie fortsetzen', () => app.go('#/partie')),
        button('Partie starten', start, { class: 'primary' }),
      ),
    )
  }
}

export class GameScreen implements Screen {
  readonly element: HTMLElement
  private readonly board: Board
  private readonly status = h('p', { class: 'status', role: 'status', 'aria-live': 'polite' })
  private readonly list = h('p', { class: 'move-list' })
  private readonly actions = h('div', { class: 'actions' })
  private closed = false
  private thinking = 0

  constructor(
    private readonly app: App,
    private game: BotGame,
  ) {
    this.board = new Board(app.index.course.side)
    this.element = h(
      'main',
      { class: 'screen board-screen' },
      header(game.mode === 'test' ? 'Ganze Partie' : 'Gegen den Bot', () => app.go('#/spielen')),
      this.board.element,
      h('section', { class: 'panel' }, this.status, h('div', { class: 'panel-body' }, this.list)),
      this.actions,
    )
    app.engine.warmUp()
    this.next()
  }

  destroy(): void {
    this.closed = true
    this.board.destroy()
  }

  private position(): Chess {
    const chess = new Chess(START_FEN)
    for (const san of this.game.moves) chess.move(san)
    return chess
  }

  private save(change: Partial<BotGame>): void {
    this.game = { ...this.game, ...change }
    this.app.store.saveSession('game', this.game)
  }

  private next(): void {
    const chess = this.position()
    const last = chess.history({ verbose: true }).at(-1)
    const lastMove = last ? { from: last.from, to: last.to } : null
    const mine = (chess.turn() === 'w') === (this.app.index.course.side === 'white')
    const over = this.game.resigned || chess.isGameOver()
    this.list.textContent = lineText(this.game.moves)
    this.list.parentElement!.scrollTop = this.list.scrollHeight
    this.board.show({
      fen: chess.fen(),
      lastMove,
      input: mine && !over ? { onMove: (san) => this.play(san) } : null,
    })
    if (over) return this.finish(chess)
    this.status.textContent = mine ? 'Du bist dran' : 'Der Bot denkt …'
    this.drawActions(mine)
    if (!mine) void this.botMove(chess)
  }

  private drawActions(mine: boolean): void {
    const resign = button('Aufgeben', async () => {
      if (!(await confirmDialog('Aufgeben?', 'Die Partie ist dann verloren.', 'Aufgeben'))) return
      this.thinking++
      this.save({ resigned: true })
      this.next()
    })
    const canUndo = this.game.moves.length > this.game.fixedPlies + 1
    this.actions.replaceChildren(
      ...(this.game.mode === 'free'
        ? [
            button(
              'Zurücknehmen',
              () => {
                this.thinking++
                // Bis zur eigenen Stellung vor dem letzten eigenen Zug zurück.
                const drop = mine ? 2 : 1
                this.save({ moves: this.game.moves.slice(0, Math.max(this.game.fixedPlies, this.game.moves.length - drop)) })
                this.next()
              },
              { disabled: mine ? !canUndo : this.game.moves.length <= this.game.fixedPlies },
            ),
          ]
        : []),
      resign,
    )
  }

  private play(san: string): void {
    this.save({ moves: [...this.game.moves, san] })
    this.app.sounds.play('move', san)
    this.next()
  }

  private async botMove(chess: Chess): Promise<void> {
    const turn = ++this.thinking
    const stillMe = () => !this.closed && turn === this.thinking
    const delay = sleep(botDelay(Math.random))
    let san: string | null
    const book = pickBookMove(bookReplies(this.app.index, this.game.moves), Math.random)
    if (book) san = book.san
    else {
      try {
        san = await chooseBotMove(chess.fen(), this.game.level, this.app.engine, Math.random)
      } catch {
        if (!stillMe()) return
        this.status.textContent = 'Der Bot antwortet gerade nicht.'
        this.actions.prepend(button('Nochmal versuchen', () => this.next(), { class: 'primary' }))
        return
      }
    }
    await delay
    if (!stillMe() || !san) return
    this.save({ moves: [...this.game.moves, san] })
    this.app.sounds.play('move', san, ANIMATION_S)
    this.next()
  }

  private finish(chess: Chess): void {
    const { text, result } = resultOf(chess, this.game.resigned, this.app.index.course.side === 'white')
    this.status.textContent = text
    if (result === '1-0') this.app.sounds.play('done')
    if (this.game.mode === 'test') {
      this.actions.replaceChildren(
        button(
          'Auswertung ansehen',
          () => {
            this.app.store.saveGame({
              id: this.game.id,
              source: 'test',
              white: 'Du',
              black: `Bot (${BOT_LEVELS[this.game.level].label})`,
              side: this.app.index.course.side,
              playedAt: this.game.startedAt,
              result,
              url: null,
              moves: this.game.moves,
              resigned: this.game.resigned,
              counted: false,
              mistakes: null,
              deviationGrade: null,
            })
            this.app.store.saveSession('game', null)
            this.app.go(`#/auswertung/${encodeURIComponent(this.game.id)}`)
          },
          { class: 'primary wide' },
        ),
      )
      return
    }
    this.actions.replaceChildren(
      button('Fertig', () => {
        this.app.store.saveSession('game', null)
        this.app.go('#/spielen')
      }, { class: 'primary wide' }),
    )
  }
}

/** Ergebnis in Worten und als PGN-Kürzel. */
export function resultOf(chess: Chess, resigned: boolean, white: boolean): { text: string; result: string } {
  const lost = white ? '0-1' : '1-0'
  const won = white ? '1-0' : '0-1'
  if (resigned) return { text: 'Du hast aufgegeben.', result: lost }
  if (chess.isCheckmate()) {
    const iLost = (chess.turn() === 'w') === white
    return iLost ? { text: 'Matt. Der Bot hat gewonnen.', result: lost } : { text: 'Matt. Du hast gewonnen!', result: won }
  }
  if (chess.isStalemate()) return { text: 'Patt. Die Partie ist remis.', result: '1/2-1/2' }
  if (chess.isThreefoldRepetition()) return { text: 'Dreimal dieselbe Stellung. Die Partie ist remis.', result: '1/2-1/2' }
  if (chess.isInsufficientMaterial()) return { text: 'Zu wenig Material zum Matt. Die Partie ist remis.', result: '1/2-1/2' }
  return { text: 'Die Partie ist remis.', result: '1/2-1/2' }
}
