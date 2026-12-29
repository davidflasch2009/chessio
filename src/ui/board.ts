import { Chessground } from '@lichess-org/chessground'
import type { Api } from '@lichess-org/chessground/api'
import type { DrawShape } from '@lichess-org/chessground/draw'
import type { Dests, Key } from '@lichess-org/chessground/types'
import { Chess, type PieceSymbol, type Square } from 'chess.js'
import type { Side } from '../core/chess'
import type { Arrow } from '../core/explain'
import { h } from './dom'

export type Mark = 'green' | 'blue' | 'red' | 'gray' | 'hint' | 'focus'

/** Farbe nie allein: Jede Bewertung hat auch ein Symbol. */
const SYMBOL: Partial<Record<Mark, string>> = { green: '✓', blue: '★', red: '✕', gray: '?' }

export interface BoardView {
  fen: string
  lastMove?: { from: string; to: string } | null
  /** Stellung sofort zeigen, ohne dass Figuren gleiten. */
  instant?: boolean
  arrows?: { arrow: Arrow; bad?: boolean }[]
  marks?: { square: string; mark: Mark }[]
  /** Ist gesetzt, darf gezogen werden. Bei `only` geht jeder andere Zug zurück und `onOther` wird aufgerufen. */
  input?: { onMove: (san: string) => void; only?: string; onOther?: () => void } | null
}

const PROMOTIONS: PieceSymbol[] = ['q', 'n', 'r', 'b']
const ROLE = { q: 'queen', n: 'knight', r: 'rook', b: 'bishop' } as const
const PROMOTION_LABEL = { q: 'Dame', n: 'Springer', r: 'Turm', b: 'Läufer' } as const

/** So lange gleitet eine Figur, in Millisekunden. */
const ANIMATION_MS = 220
/** Verzögerung für den Klang, damit er zur ankommenden Figur passt, in Sekunden. */
export const ANIMATION_S = 0.6 * (ANIMATION_MS / 1000)

export class Board {
  readonly element: HTMLElement
  private readonly api: Api
  private readonly wrap: HTMLElement
  private view: BoardView

  constructor(private readonly side: Side) {
    this.wrap = h('div', { class: 'cg-wrap' })
    this.element = h('div', { class: 'board' }, this.wrap)
    this.view = { fen: new Chess().fen() }
    this.api = Chessground(this.wrap, {
      orientation: side,
      coordinates: true,
      ranksPosition: 'left',
      disableContextMenu: true,
      blockTouchScroll: true,
      animation: { enabled: !matchMedia('(prefers-reduced-motion: reduce)').matches, duration: ANIMATION_MS },
      highlight: { lastMove: true, check: true },
      premovable: { enabled: false },
      drawable: { enabled: false, visible: true },
      draggable: { enabled: true, showGhost: true, distance: 4 },
      movable: { free: false, showDests: true },
    })
    const style = getComputedStyle(document.documentElement)
    const color = (name: string) => style.getPropertyValue(name).trim()
    const opacity = Number(color('--arrow-opacity'))
    const brush = (key: string, name: string) => ({ key, color: color(name), opacity, lineWidth: 10 })
    Object.assign(this.api.state.drawable.brushes, { good: brush('good', '--arrow'), bad: brush('bad', '--arrow-bad') })
  }

  get fen(): string {
    return this.view.fen
  }

  show(view: BoardView): void {
    this.view = view
    this.element.dataset.fen = view.fen
    this.closePromotion()
    const chess = new Chess(view.fen)
    const turn = chess.turn() === 'w' ? 'white' : 'black'
    const custom = new Map<Key, string>()
    for (const { square, mark } of view.marks ?? []) custom.set(square as Key, `mark-${mark}`)
    const { animation } = this.api.state
    const animated = animation.enabled
    if (view.instant) animation.enabled = false
    this.api.set({
      fen: view.fen,
      turnColor: turn,
      check: chess.isCheck(),
      ...(view.lastMove ? { lastMove: [view.lastMove.from as Key, view.lastMove.to as Key] } : {}),
      highlight: { custom },
      movable: view.input
        ? {
            color: turn,
            dests: destinations(chess),
            events: { after: (from, to) => this.moved(from as Square, to as Square) },
          }
        : { color: undefined as never, dests: new Map() },
    })
    animation.enabled = animated
    if (!view.lastMove) this.api.state.lastMove = undefined as never
    this.api.selectSquare(null)
    const shapes: DrawShape[] = (view.arrows ?? []).map(({ arrow, bad }) => ({
      orig: arrow.from as Key,
      dest: arrow.to as Key,
      brush: bad ? 'bad' : 'good',
    }))
    for (const { square, mark } of view.marks ?? []) {
      const symbol = SYMBOL[mark]
      if (symbol) {
        const fill = getComputedStyle(document.documentElement).getPropertyValue(`--mark-${mark}`).trim()
        shapes.push({ orig: square as Key, label: { text: symbol, fill } })
      }
    }
    const draw = () => {
      this.api.setAutoShapes(shapes)
      this.api.redrawAll()
    }
    if (this.element.isConnected) draw()
    // Vor dem Einhängen hat das Brett keine Größe, Pfeile lägen dann im Nichts.
    else requestAnimationFrame(() => this.view === view && draw())
  }

  /** Ändert nur Teile der Ansicht, die Stellung bleibt. */
  update(change: Partial<BoardView>): void {
    this.show({ ...this.view, ...change })
  }

  destroy(): void {
    this.api.destroy()
  }

  private moved(from: Square, to: Square): void {
    const chess = new Chess(this.view.fen)
    const options = chess.moves({ square: from, verbose: true }).filter((m) => m.to === to)
    const input = this.view.input
    if (!input || !options.length) return
    if (options.some((m) => m.promotion)) this.askPromotion(from, to)
    else this.choose(options[0]!.san)
  }

  private choose(san: string): void {
    const { input } = this.view
    if (!input) return
    if (!input.only || san === input.only) return input.onMove(san)
    this.show(this.view)
    input.onOther?.()
  }

  private askPromotion(from: Square, to: Square): void {
    const column = to.charCodeAt(0) - 97
    const left = this.side === 'white' ? column : 7 - column
    const choice = h(
      'div',
      { class: 'promotion', role: 'dialog', 'aria-label': 'Umwandlung wählen' },
      h(
        'div',
        { class: 'promotion-column', style: `left: ${left * 12.5}%` },
        ...PROMOTIONS.map((type) =>
          h(
            'button',
            {
              type: 'button',
              'aria-label': PROMOTION_LABEL[type as keyof typeof PROMOTION_LABEL],
              onclick: (event: MouseEvent) => {
                event.stopPropagation()
                const chess = new Chess(this.view.fen)
                const san = chess.move({ from, to, promotion: type }).san
                this.closePromotion()
                this.choose(san)
              },
            },
            Object.assign(document.createElement('piece'), { className: `${ROLE[type as keyof typeof ROLE]} ${this.side}` }),
          ),
        ),
      ),
    )
    // Daneben tippen bricht ab, die Figur geht zurück.
    choice.addEventListener('click', () => this.show(this.view))
    this.wrap.append(choice)
  }

  private closePromotion(): void {
    this.wrap.querySelector('.promotion')?.remove()
  }
}

/** Alle erlaubten Züge. Das Brett zeigt sie als Punkte, sobald eine Figur gewählt ist. */
function destinations(chess: Chess): Dests {
  const dests = new Map<Key, Key[]>()
  for (const move of chess.moves({ verbose: true })) {
    dests.set(move.from, [...(dests.get(move.from) ?? []), move.to])
  }
  return dests
}
