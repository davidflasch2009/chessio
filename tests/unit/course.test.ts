import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { posKey, sideToMove } from '../../src/core/chess'
import { CourseIndex } from '../../src/core/course'
import { startUnit, UnitFlow } from '../../src/core/flow'
import { course, index, miniCourse } from './helpers'

/** Spielt eine Einheit nur über den Ablauf durch und gibt die gefragten Stellungen zurück. */
function playThrough(idx: CourseIndex, unitId: string, part: 'learn' | 'play') {
  const flow = new UnitFlow(idx, { unitId, part, position: 0, autoUntil: 0, clean: true, attempt: null })
  const asked: string[] = []
  for (let i = 0; i < 100; i++) {
    const step = flow.step()
    if (step.kind === 'finished') return { asked, moves: [...flow.moves] }
    if (step.kind !== 'auto') asked.push(step.cardId)
    flow.advance()
  }
  throw new Error('Einheit endet nicht')
}

describe('Kurs', () => {
  it('lässt jede Einheit mit den Kurszügen vollständig durchspielen', () => {
    let units = 0
    for (const chapter of course.chapters) {
      for (const unit of chapter.units) {
        units++
        for (const part of ['learn', 'play'] as const) {
          const { asked, moves } = playThrough(index, unit.id, part)
          expect(moves).toEqual(unit.moves)
          expect(asked.length).toBe(Math.ceil(unit.moves.length / 2))
        }
      }
    }
    expect(units).toBeGreaterThan(20)
  })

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
    const [a, b] = idx.course.chapters[0]!.units.map((u) => playThrough(idx, u.id, 'play').asked)
    expect(a!.at(-1)).toBe(b!.at(-1))
    expect(a!.at(-2)).not.toBe(b!.at(-2))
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
    for (const unit of idx.course.chapters[0]!.units) {
      const { asked, moves } = playThrough(idx, unit.id, 'play')
      expect(moves).toEqual(unit.moves)
      expect(asked).toHaveLength(3)
      for (const id of asked) expect(id.split('|')[1]!.split(' ')[1]).toBe('b')
    }
  })

  it('beginnt Teil A bei der ersten neuen Stellung', () => {
    const unit = idx.course.chapters[0]!.units[0]!
    const none = { has: () => false, rated: () => false }
    expect(startUnit(idx, unit.id, none)).toMatchObject({ part: 'learn', autoUntil: 1 })
    const all = { has: () => true, rated: () => true }
    expect(startUnit(idx, unit.id, all)).toMatchObject({ part: 'play', autoUntil: 2 })
  })
})
