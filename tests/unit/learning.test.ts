import { describe, expect, it } from 'vitest'
import type { Lesson } from '../../src/core/course'
import { MixedFlow, ReviewQueue, REDO_GAP } from '../../src/core/flow'
import { Attempt, dueCards, dueSoon, newCard, Scheduler } from '../../src/core/learning'
import { learnedChapters, lessonDone, nextLesson } from '../../src/core/progress'
import { seededRng } from '../../src/core/random'
import { course, index } from './helpers'

const NOW = Date.UTC(2026, 0, 1, 12)
const DAY = 86_400_000

describe('Erster Versuch', () => {
  it('Rot und danach Grün ergibt Again', () => {
    const attempt = new Attempt()
    expect(attempt.record('red')).toBe('again')
    expect(attempt.record('green')).toBeNull()
    expect(attempt.outcome).toBe('again')
  })

  it('Hinweis und danach Grün ergibt Hard, mit Stufe 1 und Stufe 2', () => {
    for (const hints of [1, 2]) {
      const attempt = new Attempt()
      for (let i = 0; i < hints; i++) attempt.hint()
      expect(attempt.record('green')).toBe('hard')
    }
  })

  it('Blau und danach Kurszug ergibt Hard', () => {
    const attempt = new Attempt()
    expect(attempt.record('blue')).toBe('hard')
    expect(attempt.record('green')).toBeNull()
  })

  it('Grün ohne Hinweis ergibt Good', () => {
    expect(new Attempt().record('green')).toBe('good')
  })

  it('beginnt den Hinweis nach jedem Zug wieder bei Stufe 1', () => {
    const attempt = new Attempt()
    expect(attempt.hint()).toBe(1)
    expect(attempt.hint()).toBe(2)
    attempt.record('red')
    expect(attempt.hint()).toBe(1)
  })

  it('übersteht Speichern und Laden', () => {
    const attempt = new Attempt()
    attempt.record('red')
    const loaded = new Attempt(attempt.state)
    expect(loaded.record('green')).toBeNull()
    expect(loaded.outcome).toBe('again')
  })
})

describe('Karten', () => {
  it('plant Good weiter in die Zukunft als Hard und Hard weiter als Again', async () => {
    const scheduler = await Scheduler.create()
    const card = newCard('k|x', 'k', 'x', 'e4')
    const due = (['again', 'hard', 'good'] as const).map((o) => scheduler.rate(card, o, NOW).due!)
    expect(due[0]).toBeLessThan(due[1]!)
    expect(due[1]).toBeLessThan(due[2]!)
    expect(due[2]! - NOW).toBeGreaterThan(2 * DAY)
    expect(due[0]! - NOW).toBeLessThan(DAY)
  })

  it('lässt sich als JSON sichern und danach weiter bewerten', async () => {
    const scheduler = await Scheduler.create()
    const first = scheduler.rate(newCard('k|x', 'k', 'x', 'e4'), 'good', NOW)
    const copy = JSON.parse(JSON.stringify(first)) as typeof first
    expect(copy).toEqual(first)
    expect(scheduler.rate(copy, 'good', first.due!).due).toBe(scheduler.rate(first, 'good', first.due!).due)
  })

  it('setzt „bald wieder“ sofort fällig und behält den Lernstand', async () => {
    const scheduler = await Scheduler.create()
    const card = scheduler.rate(newCard('k|x', 'k', 'x', 'e4'), 'good', NOW)
    const soon = dueSoon(card, NOW + 1)
    expect(dueCards([soon], NOW + 1)).toHaveLength(1)
    expect(soon.memory).toEqual(card.memory)
  })

  it('zählt gelernte, aber nie selbst gespielte Karten nicht als fällig', () => {
    expect(dueCards([newCard('k|x', 'k', 'x', 'e4')], NOW)).toHaveLength(0)
  })
})

describe('Wiederholen', () => {
  it('bringt eine rote Stellung frühestens nach 3 anderen wieder', () => {
    const queue = new ReviewQueue()
    const due = ['a', 'b', 'c', 'd', 'e', 'f']
    const order: string[] = []
    let open = [...due]
    for (let i = 0; i < 8; i++) {
      const id = queue.next(open, [])
      if (!id) break
      order.push(id)
      const red = id === 'a' && order.length === 1
      queue.finish(id, red)
      if (!red) open = open.filter((o) => o !== id)
    }
    expect(order).toEqual(['a', 'b', 'c', 'd', 'a', 'e', 'f'])
    expect(order.lastIndexOf('a') - 1).toBeGreaterThanOrEqual(REDO_GAP)
  })

  it('füllt den Abstand mit bald fälligen Stellungen auf', () => {
    const queue = new ReviewQueue()
    queue.finish(queue.next(['a'], ['x', 'y', 'z'])!, true)
    const order: string[] = []
    let upcoming = ['x', 'y', 'z']
    for (let i = 0; i < 4; i++) {
      const id = queue.next([], upcoming)!
      order.push(id)
      queue.finish(id, false)
      upcoming = upcoming.filter((u) => u !== id)
    }
    expect(order).toEqual(['x', 'y', 'z', 'a'])
    expect(queue.next([], upcoming)).toBeNull()
  })

  it('vergisst Karten, die ein Kurs-Update gelöscht hat', () => {
    const saved = { redo: [{ cardId: 'weg', wait: 0 }, { cardId: 'da', wait: 1 }], done: 2 }
    expect(new ReviewQueue(saved).next(['neu'], [])).toBe('weg')
    const queue = new ReviewQueue(saved, (id) => id !== 'weg')
    expect(queue.next(['neu'], [])).toBe('neu')
    expect(queue.redo).toHaveLength(1)
  })

  it('endet, wenn nichts fällig ist', () => {
    expect(new ReviewQueue().next([], ['x'])).toBeNull()
  })
})

describe('Gemischt', () => {
  const chapters = course.chapters.filter((c) => !c.bonus).map((c) => c.id)

  it('trifft bei 10.000 Ziehungen die echten Anteile auf 2 Prozentpunkte', () => {
    const rng = seededRng(7)
    const counts = new Map<string, number>()
    const draws = 10_000
    for (let i = 0; i < draws; i++) {
      const flow = new MixedFlow(index, chapters, () => true, rng)
      const step = flow.step()
      if (step.kind !== 'auto') throw new Error('Schwarz ist dran')
      counts.set(step.san, (counts.get(step.san) ?? 0) + 1)
    }
    const replies = chapters.flatMap((id) => index.chapter(id)!.nodes[index.rootKey]!.replies!)
    const total = replies.reduce((sum, r) => sum + r.share, 0)
    expect(counts.size).toBe(replies.length)
    for (const reply of replies) {
      expect(Math.abs(counts.get(reply.san)! / draws - reply.share / total), reply.san).toBeLessThan(0.02)
    }
  })

  it('bleibt im Kurs und fragt nur Kursstellungen', () => {
    const rng = seededRng(3)
    for (let i = 0; i < 200; i++) {
      const flow = new MixedFlow(index, course.chapters.map((c) => c.id), () => true, rng)
      for (let step = flow.step(); step.kind !== 'finished'; step = flow.step()) flow.advance()
      expect(flow.moves.length).toBeGreaterThan(6)
      expect(flow.moves.length % 2).toBe(1)
    }
  })

  it('nimmt nur gelernte Stellungen', () => {
    const chapter = index.chapter('fried-liver')!
    const known = new Set<string>()
    const unit = chapter.units[0]!
    const flow = new MixedFlow(index, ['fried-liver'], (id) => known.has(id), seededRng(1))
    expect(flow.step().kind).toBe('finished')
    // Alle Stellungen der ersten Einheit lernen: Dann kommt genau diese Variante.
    const learned = new MixedFlow(index, ['fried-liver'], () => true, seededRng(1))
    learned.step()
    for (const key of Object.keys(chapter.nodes)) known.add(index.cardId('fried-liver', key))
    expect(known.size).toBeGreaterThan(unit.moves.length / 2)
  })
})

describe('Nächste Lektion', () => {
  const [first, second, third] = index.lessons
  const rated = (...lessons: (Lesson | undefined)[]) => {
    const ids = new Set(lessons.flatMap((l) => l!.lines.flatMap((line) => line.cards)))
    return (id: string) => ids.has(id)
  }

  it('ist die erste offene auf dem Weg', () => {
    expect(nextLesson(index, rated(), null)).toBe(first)
    expect(nextLesson(index, rated(first), null)).toBe(second)
    expect(nextLesson(index, rated(first, third), null)).toBe(second)
    expect(nextLesson(index, () => true, null)).toBeNull()
  })

  it('ist die angefangene, solange es sie noch gibt', () => {
    const started = (lessonId: string) => ({ lessonId, phase: 'teach' as const, todo: [1], redo: [], attempt: null })
    expect(nextLesson(index, rated(), started(third!.id))).toBe(third)
    expect(nextLesson(index, rated(), started('gibt es nicht'))).toBe(first)
  })

  it('zählt Züge aus Version 1 mit, auch wenn sie in einer anderen Lektion stehen', () => {
    // In Version 1 hat eine ganze Variante auf einmal gezählt. Der Fortschritt hängt an den Karten.
    const cards = new Set(second!.lines.flatMap((l) => l.cards).slice(0, 1))
    expect(lessonDone(second!, (id) => cards.has(id))).toBe(false)
    expect(lessonDone(second!, rated(second))).toBe(true)
  })

  it('öffnet „Gemischt“ erst mit einem eigenen Zug nach den Anfangszügen', () => {
    const card = (chapterId: string, memory: unknown) => ({ chapterId, memory })
    expect(learnedChapters(course, [card('start', {}), card('ruhig', null)])).toEqual([])
    expect(learnedChapters(course, [card('start', {}), card('ruhig', {}), card('fried-liver', {})])).toEqual(['fried-liver', 'ruhig'])
  })
})
