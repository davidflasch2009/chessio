import type { CourseIndex } from '../core/course'
import { dueSoon, newCard, type Outcome, type Scheduler, type StoredCard } from '../core/learning'
import type { GradeCache } from '../core/grading'
import type { PosKey } from '../core/chess'
import type { StockfishEngine } from '../engine/stockfish'
import type { Store } from '../storage/db'
import type { Sounds } from './sound'

export interface Screen {
  element: HTMLElement
  destroy?: () => void
}

/** Alles, was die Bildschirme gemeinsam brauchen. */
export class App {
  constructor(
    readonly index: CourseIndex,
    readonly store: Store,
    readonly engine: StockfishEngine,
    readonly scheduler: Scheduler,
    readonly sounds: Sounds,
  ) {}

  go(hash: string): void {
    location.hash = hash
  }

  readonly grades: GradeCache = {
    get: (id) => this.store.grades.get(id),
    set: (id, grade) => this.store.saveGrade(id, grade),
  }

  readonly cards = {
    has: (id: string) => this.store.cards.has(id),
    rated: (id: string) => !!this.store.cards.get(id)?.memory,
  }

  /** Legt die Karte einer Stellung an, falls es sie noch nicht gibt. */
  learn(chapterId: string, key: PosKey): StoredCard | null {
    const id = this.index.cardId(chapterId, key)
    const known = this.store.cards.get(id)
    if (known) return known
    const move = this.index.node(chapterId, key)?.move
    if (!move) return null
    const card = newCard(id, id.slice(0, id.indexOf('|')), key, move.san)
    this.store.saveCard(card)
    return card
  }

  rate(chapterId: string, key: PosKey, outcome: Outcome): void {
    const card = this.learn(chapterId, key)
    if (card) this.store.saveCard(this.scheduler.rate(card, outcome, Date.now()))
  }

  /** Setzt eine bereits gelernte Stellung auf „bald wieder“. */
  soonAgain(chapterId: string, key: PosKey): void {
    const card = this.store.cards.get(this.index.cardId(chapterId, key))
    if (card) this.store.saveCard(dueSoon(card, Date.now()))
  }

  /** Hat ein Kurs-Update den Zug einer Stellung geändert, wird nur diese Karte zurückgesetzt. */
  resetChangedCards(): void {
    for (const card of [...this.store.cards.values()]) {
      const chapterId = this.index.chapter(card.chapterId)?.id ?? ''
      const move = this.index.node(chapterId, card.key)?.move
      if (move?.san !== card.san) this.store.deleteCard(card.id)
    }
  }
}
