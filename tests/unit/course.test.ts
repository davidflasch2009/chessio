import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { posKey, sideToMove } from '../../src/core/chess'
import { CourseIndex, type Lesson } from '../../src/core/course'
import { LessonFlow, type LessonSnapshot } from '../../src/core/flow'
import { goalAfter, MAX_NEW, newMoves } from '../../src/core/path'
import { plainText } from '../../src/core/speech'
import { course, index, miniCourse } from './helpers'

/** Spielt eine Lektion nur über den Ablauf durch und gibt pro Runde die Karten zurück. */
function playThrough(idx: CourseIndex, lesson: Lesson, onAsk: (flow: LessonFlow, round: number) => void = () => undefined): string[][] {
  const flow = new LessonFlow(idx, lesson)
  const rounds: string[][] = []
  do {
    const cards: string[] = []
    rounds.push(cards)
    for (let step = flow.step(); step.kind !== 'finished'; step = flow.step()) {
      if (step.kind === 'auto') expect(step.fast).toBe(false)
      else {
        expect(step.kind).toBe(flow.phase === 'teach' ? 'teach' : 'ask')
        cards.push(step.cardId)
        if (step.kind === 'ask') onAsk(flow, rounds.length)
      }
      flow.advance()
      if (cards.length > 20) throw new Error('Lektion endet nicht')
    }
  } while (flow.nextPhase())
  return rounds
}

describe('Lernweg', () => {
  const lessons = index.lessons
  const allCards = [
    ...Object.values(course.startNodes).filter((n) => n.move).map((n) => index.cardId('', n.key)),
    ...course.chapters.flatMap((c) => Object.values(c.nodes).filter((n) => n.move).map((n) => index.cardId(c.id, n.key))),
  ]

  it('enthält jeden Kurszug genau einmal', () => {
    const cards = lessons.flatMap((l) => l.lines.flatMap((line) => line.cards))
    expect(new Set(cards).size).toBe(cards.length)
    expect([...cards].sort()).toEqual([...allCards].sort())
  })

  it('bringt höchstens drei neue Züge und keine doppelten Kennungen', () => {
    for (const lesson of lessons) {
      expect(newMoves(lesson), lesson.id).toBeGreaterThan(0)
      expect(newMoves(lesson), lesson.id).toBeLessThanOrEqual(MAX_NEW)
      expect(lesson.title && lesson.detail, lesson.id).toBeTruthy()
    }
    expect(new Set(course.stages.flatMap((s) => s.lessons).map((l) => l.id)).size).toBe(course.stages.reduce((n, s) => n + s.lessons.length, 0))
  })

  it('setzt nur Züge voraus, die vorher dran waren', () => {
    const known = new Set<string>()
    for (const lesson of lessons) {
      for (const { chapterId, moves, from, cards } of lesson.lines) {
        const chess = new Chess()
        moves.forEach((san, ply) => {
          const key = posKey(chess.fen())
          if (sideToMove(key) === 'white') {
            const id = index.cardId(chapterId, key)
            expect(index.node(chapterId, key)!.move!.san).toBe(san)
            if (ply < from) expect(known.has(id), `${lesson.id} bei ${san}`).toBe(true)
            else {
              expect(cards[(ply - from) / 2]).toBe(id)
              known.add(id)
            }
          }
          chess.move(san)
        })
      }
    }
  })

  it('beginnt mit den Anfangszügen und hält Zusätze zurück', () => {
    expect(lessons[0]!.lines[0]!.moves).toEqual(course.startMoves)
    const bonus = new Set(course.chapters.filter((c) => c.bonus).map((c) => c.id))
    const first = lessons.findIndex((l) => bonus.has(l.lines[0]!.chapterId))
    expect(first).toBeGreaterThan(50)
    expect(lessons.slice(first).every((l) => bonus.has(l.lines[0]!.chapterId))).toBe(true)
  })

  it('nennt das Ziel jedes Zugs, ohne ein Zugkürzel zu benutzen', () => {
    const san = /(?:[KQRBN][a-h]?[1-8]?x?[a-h][1-8]|O-O|[a-h]x[a-h][1-8])/
    for (const lesson of lessons) {
      expect(`${lesson.title} ${lesson.detail}`).not.toMatch(san)
      for (const { chapterId, moves, cards } of lesson.lines) {
        cards.forEach((card, i) => {
          const path = moves.slice(0, moves.length - 1 - 2 * (cards.length - 1 - i))
          const move = index.node(chapterId, card.slice(card.indexOf('|') + 1))!.move!
          expect(goalAfter(path, move)).toMatch(/^[A-ZÄÖÜ].{8,}/)
          expect(plainText(`${move.short} ${move.more}`), card).not.toMatch(san)
        })
      }
    }
  })
})

describe('Lektion', () => {
  it('zeigt jeden Zug einmal und fragt ihn einmal ab', () => {
    for (const lesson of index.lessons) {
      const cards = lesson.lines.flatMap((l) => l.cards)
      expect(playThrough(index, lesson)).toEqual([cards, cards])
    }
  })

  it('bringt falsche Züge so lange wieder, bis sie sitzen', () => {
    const lesson = index.lessons.find((l) => newMoves(l) === 3)!
    const cards = lesson.lines.flatMap((l) => l.cards)
    let asked = 0
    const rounds = playThrough(index, lesson, (flow) => {
      asked++
      if ([1, 3, 5].includes(asked)) flow.again()
    })
    expect(rounds).toEqual([cards, cards, [cards[0], cards[2]], [cards[2]]])
  })

  it('macht nach dem Speichern an derselben Stelle weiter', () => {
    const lesson = index.lessons.find((l) => l.lines.length > 1)!
    const flow = new LessonFlow(index, lesson)
    while (flow.done < 1) flow.advance()
    const loaded = new LessonFlow(index, lesson, JSON.parse(JSON.stringify(flow.snapshot(null))) as LessonSnapshot)
    expect(loaded.done).toBe(1)
    const next = (f: LessonFlow) => {
      while (f.step().kind === 'auto') f.advance()
      return { step: f.step(), fen: f.fen }
    }
    expect(next(loaded)).toEqual(next(flow))
  })

  it('zeigt vor dem eigenen Zug nur den letzten Zug des Gegners', () => {
    for (const lesson of index.lessons.slice(1)) {
      const flow = new LessonFlow(index, lesson)
      expect(flow.nextIsElsewhere).toBe(true)
      expect(flow.step().kind).toBe('auto')
      expect(flow.nextIsElsewhere).toBe(false)
      flow.advance()
      expect(flow.step().kind).toBe('teach')
    }
  })
})

describe('Kurs', () => {
  it('beginnt jede Einheit mit den Anfangszügen und endet nach einem eigenen Zug', () => {
    for (const chapter of course.chapters) {
      for (const unit of chapter.units) {
        expect(unit.moves.slice(0, 5)).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'])
        expect(unit.moves.length % 2).toBe(1)
        expect(unit.moves.length).toBeLessThanOrEqual(19)
      }
    }
  })

  it('findet zu jeder Kursstellung einen Weg', () => {
    for (const chapter of course.chapters) {
      for (const [key, node] of Object.entries(chapter.nodes)) {
        if (!node.move) continue
        const path = index.pathTo(chapter.id, key)
        expect(path, `${chapter.id} ${key}`).not.toBeNull()
        const chess = new Chess()
        for (const san of path!) chess.move(san)
        expect(posKey(chess.fen())).toBe(key)
      }
    }
  })

  it('teilt sich eine Karte, wenn zwei Zugfolgen zur selben Stellung führen', () => {
    const lines = [
      ['Bc5', 'c3', 'Nf6', 'd3', 'd6', 'O-O'],
      ['Nf6', 'd3', 'Bc5', 'c3', 'd6', 'O-O'],
    ]
    const idx = new CourseIndex(miniCourse('white', ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'], lines))
    const cards = idx.lessons.flatMap((l) => l.lines.flatMap((line) => line.cards))
    // Drei Anfangszüge, je zwei eigene Wege und die gemeinsame Stellung.
    expect(cards).toHaveLength(3 + 4 + 1)
    expect(new Set(cards).size).toBe(cards.length)
  })

  it('erkennt Zugumstellungen auch im echten Kurs', () => {
    const seen = new Map<string, string>()
    let shared = 0
    for (const chapter of course.chapters) {
      for (const unit of chapter.units) {
        const chess = new Chess()
        unit.moves.forEach((san, i) => {
          const key = posKey(chess.fen())
          if (i >= 5 && sideToMove(key) === 'white') {
            const id = index.cardId(chapter.id, key)
            const path = unit.moves.slice(0, i).join(' ')
            const old = seen.get(id)
            if (old && old !== path) shared++
            seen.set(id, old ?? path)
          }
          chess.move(san)
        })
      }
    }
    expect(shared).toBeGreaterThan(0)
  })
})

describe('Repertoire für Schwarz', () => {
  // Winziger Kurs: Skandinavisch für Schwarz.
  const idx = new CourseIndex(
    miniCourse('black', ['e4', 'd5'], [
      ['exd5', 'Qxd5', 'Nc3', 'Qa5'],
      ['e5', 'c5', 'c3', 'Nc6'],
    ]),
  )

  it('spielt sich mit derselben Logik durch', () => {
    const cards = idx.lessons.flatMap((lesson) => {
      const [taught, asked] = playThrough(idx, lesson)
      expect(asked).toEqual(taught)
      return asked!
    })
    expect(cards).toHaveLength(1 + 4)
    for (const id of cards) expect(id.split('|')[1]!.split(' ')[1]).toBe('b')
    expect(idx.lessons[0]!.detail).toBe('So beginnst du mit Schwarz')
    expect(idx.lessons[1]!.detail).toMatch(/^Weiß: Bauer/)
  })
})
