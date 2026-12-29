import { describe, expect, it } from 'vitest'
import { traceGame } from '../../src/core/trace'
import { findMistakes } from '../../src/core/gameReview'
import { FakeAnalyzer, course, index } from './helpers'

const trace = (sans: string, strict = false) => traceGame(index, sans.split(' '), { strict })

describe('Partie durch den Kurs verfolgen', () => {
  it('erkennt die eigene Abweichung mit dem richtigen Zug', () => {
    const t = trace('e4 e5 Nf3 Nc6 Bc4 Nd4 Nxe5 Qg5')
    expect(t).toMatchObject({ reachedCourse: true, lastCourseMove: 3 })
    expect(t.deviation).toMatchObject({ by: 'me', played: 'Nxe5', ply: 6 })
    expect(t.deviation!.expected!.node.move!.san).toBe('Nxd4')
    expect(t.deviation!.expected!.chapterId).toBe('selten')
  })

  it('erkennt die Abweichung des Gegners', () => {
    const t = trace('e4 e5 Nf3 Nc6 Bc4 Nf6 Ng5 a5')
    expect(t.deviation).toMatchObject({ by: 'opponent', played: 'a5', expected: null })
    expect(t.lastCourseMove).toBe(4)
  })

  it('folgt einer ganzen Variante bis zum Ende', () => {
    for (const chapter of course.chapters) {
      for (const unit of chapter.units) {
        const t = traceGame(index, unit.moves, { strict: true })
        expect(t.deviation, unit.id).toBeNull()
        expect(t.completed, unit.id).toBe(true)
        expect(t.chapters).toContain(chapter.id)
        expect(t.lastCourseMove).toBe((unit.moves.length + 1) / 2)
      }
    }
  })

  it('erkennt Italienisch auch über andere Zugfolgen', () => {
    const moves = 'e4 e5 Bc4 Nc6 Nf3 Nf6 Ng5'
    expect(trace(moves)).toMatchObject({ reachedCourse: true, lastCourseMove: 4, deviation: null })
    expect(trace(moves, true).deviation).toMatchObject({ by: 'me', played: 'Bc4', ply: 2 })
  })

  it('meldet Partien, die nicht Italienisch wurden', () => {
    expect(trace('e4 c5 Nf3')).toMatchObject({ reachedCourse: false, deviation: { by: 'opponent' } })
    expect(trace('d4 d5')).toMatchObject({ reachedCourse: false, lastCourseMove: 0, deviation: { by: 'me' } })
    expect(trace('e4')).toMatchObject({ reachedCourse: false, deviation: null })
  })

  it('nennt im Zweifel den Zug aus dem Hauptkapitel, akzeptiert aber Zusatzkapitel', () => {
    expect(trace('e4 e5 Nf3 Nc6 Bc4 Bc5 b4').deviation).toBeNull()
    const wrong = trace('e4 e5 Nf3 Nc6 Bc4 Bc5 h4').deviation!
    expect(wrong.expected).toMatchObject({ chapterId: 'ruhig' })
    expect(wrong.expected!.node.move!.san).toBe('c3')
  })
})

describe('Gröbste Fehler', () => {
  it('nennt höchstens 3 eigene Fehler ab 15 Prozentpunkten in Spielreihenfolge', async () => {
    const moves = 'e4 e5 a3 a6 h3 h6 b3 b6 g3 g6'.split(' ')
    const drop: Record<string, number> = { a2a3: 100, h2h3: 400, b2b3: 300, g2g3: 500 }
    const engine = new FakeAnalyzer((_fen, limits) => {
      const uci = limits.searchMoves?.[1]
      const best = { uci: 'd2d3', score: { cp: 0 }, pv: ['d2d3'] }
      return uci ? [best, { uci, score: { cp: -(drop[uci] ?? 0) }, pv: [uci] }] : [best]
    })
    const found = await findMistakes(moves, 'white', engine)
    expect(found.map((m) => m.played)).toEqual(['h3', 'b3', 'g3'])
    expect(found.every((m) => m.better === 'd3' && m.loss >= 15)).toBe(true)
  })

  it('überspringt richtige Kurszüge', async () => {
    const engine = new FakeAnalyzer(() => [])
    await findMistakes(['e4', 'e5', 'Nf3'], 'white', engine, { skip: new Set([0, 2]) })
    expect(engine.calls).toHaveLength(0)
  })
})
