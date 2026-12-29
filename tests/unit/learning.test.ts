import { describe, expect, it } from 'vitest'
import { hasOwnMove, MixedFlow, ReviewQueue, REDO_GAP } from '../../src/core/flow'
import { Attempt, dueCards, dueSoon, newCard, Scheduler } from '../../src/core/learning'
import { isUnlocked, learnedChapters, nextAction, nextUnit, type UnitProgress } from '../../src/core/progress'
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
    expect(attempt.clean).toBe(false)
  })

  it('Hinweis und danach Grün ergibt Hard, mit Stufe 1 und Stufe 2', () => {
    for (const hints of [1, 2]) {
      const attempt = new Attempt()
      for (let i = 0; i < hints; i++) attempt.hint()
      expect(attempt.record('green')).toBe('hard')
      expect(attempt.clean).toBe(false)
    }
  })

  it('Blau und danach Kurszug ergibt Hard und gilt nicht als Fehler', () => {
    const attempt = new Attempt()
    expect(attempt.record('blue')).toBe('hard')
    expect(attempt.record('green')).toBeNull()
    expect(attempt.clean).toBe(true)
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

describe('Weiter-Knopf und Freischaltung', () => {
  it('gilt erst nach dem ersten eigenen Zug als angefangen', () => {
    const at = (position: number, autoUntil: number) => ({ unitId: 'u', part: 'play' as const, position, autoUntil, clean: true, attempt: null })
    // Der Weg läuft bis Halbzug 5, dann zieht Schwarz. Erst Halbzug 6 spielt Weiß selbst.
    expect([0, 5, 6, 7].map((p) => hasOwnMove(at(p, 5), 'white'))).toEqual([false, false, false, true])
    expect([0, 1].map((p) => hasOwnMove(at(p, 0), 'white'))).toEqual([false, true])
    expect([5, 6].map((p) => hasOwnMove(at(p, 5), 'black'))).toEqual([false, true])
    expect(hasOwnMove({ ...at(0, 5), attempt: { first: null, hintUsed: true, hadRed: false } }, 'white')).toBe(true)
  })

  it('nimmt die Reihenfolge aus dem Bauplan', () => {
    expect(nextAction({ started: 'u', due: 99, next: 'n' })).toEqual({ type: 'resume', unitId: 'u' })
    expect(nextAction({ started: null, due: 5, next: 'n' })).toEqual({ type: 'review' })
    expect(nextAction({ started: null, due: 4, next: 'n' })).toEqual({ type: 'unit', unitId: 'n' })
    expect(nextAction({ started: null, due: 1, next: null })).toEqual({ type: 'review' })
    expect(nextAction({ started: null, due: 0, next: null })).toEqual({ type: 'mixed' })
  })

  const passed = (ids: string[]) =>
    new Map<string, UnitProgress>(ids.map((id) => [id, { id, passedAt: 1, snapshot: null, updatedAt: 1 }]))

  it('öffnet Zusatzkapitel bei je 80 % in den ersten beiden Kapiteln oder von Hand', () => {
    const bonus = course.chapters.find((c) => c.bonus)!
    const [one, two] = ['fried-liver', 'ruhig'].map((id) => index.chapter(id)!.units.map((u) => u.id))
    const part = (ids: string[], share: number) => ids.slice(0, Math.ceil(ids.length * share))
    expect(isUnlocked(course, bonus, passed([]), [])).toBe(false)
    expect(isUnlocked(course, bonus, passed(one!), [])).toBe(false)
    expect(isUnlocked(course, bonus, passed([...part(one!, 0.8), ...part(two!, 0.8)]), [])).toBe(true)
    expect(isUnlocked(course, bonus, passed([]), [bonus.id])).toBe(true)
  })

  it('beginnt mit der häufigsten Variante und hält Zusatzkapitel zurück', () => {
    const all = course.chapters.filter((c) => !c.bonus).flatMap((c) => c.units)
    expect(nextUnit(course, new Map(), [])!.unit.reach).toBe(Math.max(...all.map((u) => u.reach)))
    expect(nextUnit(course, passed(all.map((u) => u.id)), ['evans'])!.chapter.id).toBe('evans')
    expect(learnedChapters(course, passed([all[0]!.id]))).toHaveLength(1)
  })
})
