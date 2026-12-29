import { DefaultScheduler, Rating, type DefaultSchedulerCard } from 'ts-fsrs'
import type { PosKey } from './chess'

/** Ergebnis des ersten Versuchs an einer Stellung (Bauplan, Abschnitt 7). */
export type Outcome = 'good' | 'hard' | 'again'

export interface StoredCard {
  /** Kapitel und Stellung, siehe CourseIndex.cardId. */
  id: string
  chapterId: string
  key: PosKey
  /** Kurszug beim Anlegen. Ändert er sich, wird die Karte zurückgesetzt. */
  san: string
  /** Zeitpunkt der nächsten Wiederholung. Null heißt: gelernt, aber noch nie selbst gespielt. */
  due: number | null
  memory: FsrsMemory | null
}

/** FSRS-Karte mit Zeiten als Zahlen, damit sie sich unverändert als JSON sichern lässt. */
export type FsrsMemory = Omit<DefaultSchedulerCard, 'dueAt' | 'lastReviewAt'> & {
  dueAt: number
  lastReviewAt: number | null
}

const GRADE = { good: Rating.Good, hard: Rating.Hard, again: Rating.Again } as const

export class Scheduler {
  private constructor(private readonly fsrs: DefaultScheduler<'FSRS-7'>) {}

  static async create(): Promise<Scheduler> {
    return new Scheduler(await DefaultScheduler({ version: 'FSRS-7', desiredRetention: 0.9, enableFuzz: false }))
  }

  rate(card: StoredCard, outcome: Outcome, now: number): StoredCard {
    const time = new Date(now)
    const before = card.memory
      ? {
          ...card.memory,
          dueAt: new Date(card.memory.dueAt),
          lastReviewAt: card.memory.lastReviewAt === null ? null : new Date(card.memory.lastReviewAt),
        }
      : this.fsrs.newCard({ now: time })
    const { card: after } = this.fsrs.review({ card: before, grade: GRADE[outcome], now: time })
    const memory: FsrsMemory = {
      ...after,
      dueAt: after.dueAt.getTime(),
      lastReviewAt: after.lastReviewAt?.getTime() ?? null,
    }
    return { ...card, memory, due: memory.dueAt }
  }
}

export function newCard(id: string, chapterId: string, key: PosKey, san: string): StoredCard {
  return { id, chapterId, key, san, due: null, memory: null }
}

/** „Bald wieder“: Die Stellung ist sofort fällig, ohne den gelernten Stand zu verlieren. */
export function dueSoon(card: StoredCard, now: number): StoredCard {
  if (card.due !== null && card.due <= now) return card
  return { ...card, due: now }
}

export function dueCards(cards: Iterable<StoredCard>, now: number): StoredCard[] {
  return [...cards]
    .filter((c) => c.due !== null && c.due <= now)
    .sort((a, b) => a.due! - b.due! || a.id.localeCompare(b.id))
}

/**
 * Ein Versuch an einer Stellung. Nur das erste Ergebnis zählt: Rot bleibt Rot,
 * auch wenn der nächste Zug stimmt.
 */
export class Attempt {
  private first: Outcome | null
  hintUsed: boolean
  hadRed: boolean
  /** Stufe des Hinweis-Knopfs, beginnt nach jedem Zug wieder bei 0. */
  hintStage: 0 | 1 | 2 = 0

  constructor(saved?: AttemptState) {
    this.first = saved?.first ?? null
    this.hintUsed = saved?.hintUsed ?? false
    this.hadRed = saved?.hadRed ?? false
  }

  hint(): 1 | 2 {
    this.hintUsed = true
    this.hintStage = this.hintStage === 0 ? 1 : 2
    return this.hintStage
  }

  /** Nach jedem gespielten oder zurückgenommenen Zug aufrufen. */
  resetHint(): void {
    this.hintStage = 0
  }

  /** Gibt das Ergebnis zurück, wenn es jetzt zum ersten Mal feststeht, sonst null. */
  record(color: 'green' | 'blue' | 'red'): Outcome | null {
    this.resetHint()
    if (color === 'red') this.hadRed = true
    if (this.first) return null
    this.first =
      color === 'red' ? 'again' : color === 'blue' || this.hintUsed ? 'hard' : 'good'
    return this.first
  }

  get outcome(): Outcome | null {
    return this.first
  }

  /** Geschafft heißt: ohne Rot und ohne Hinweis. Blau ist erlaubt. */
  get clean(): boolean {
    return !this.hadRed && !this.hintUsed
  }

  get state(): AttemptState {
    return { first: this.first, hintUsed: this.hintUsed, hadRed: this.hadRed }
  }
}

export interface AttemptState {
  first: Outcome | null
  hintUsed: boolean
  hadRed: boolean
}
