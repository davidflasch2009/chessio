import { afterAll, describe, expect, it } from 'vitest'
import { gradeMove, type Grade } from '../../src/core/grading'
import { win } from '../../src/core/score'
import { posKey } from '../../src/core/chess'
import { CachedEngine } from '../../scripts/lib/engine'
import type { Analyzer } from '../../src/core/analysis'
import { FakeAnalyzer, fenAfter, index } from './helpers'

const START = 'e4 e5 Nf3 Nc6 Bc4'
const cached = new CachedEngine(1)
afterAll(() => cached.stop())

/** Echtes Stockfish mit derselben Tiefe wie in der App, aber ohne Zeitlimit und mit Zwischenspeicher. */
const stockfish: Analyzer = {
  async analyse(fen, { movetime: _ignored, ...limits }) {
    return { lines: await cached.search(posKey(fen), limits), depth: limits.depth }
  },
}

/** Ohne die vorberechneten Verluste, damit wirklich die Engine urteilt. */
async function live(chapter: string, line: string, san: string): Promise<Grade> {
  const fen = fenAfter(`${START} ${line}`)
  const node = index.node(chapter, posKey(fen))!
  const bare = { ...node, move: { ...node.move!, known: {}, mistakes: [] } }
  return gradeMove(fen, 'white', san, bare, stockfish)
}

async function shown(chapter: string, line: string, san: string): Promise<Grade> {
  const fen = fenAfter(`${START} ${line}`)
  return gradeMove(fen, 'white', san, index.node(chapter, posKey(fen)), stockfish)
}

describe('Gewinnchance', () => {
  it('rechnet nach der Formel aus dem Bauplan', () => {
    expect(win({ cp: 0 })).toBe(50)
    expect(win({ cp: 100 })).toBeCloseTo(59.1, 1)
    expect(win({ cp: -300 })).toBeCloseTo(24.89, 1)
    expect(win({ mate: 3 })).toBe(100)
    expect(win({ mate: -2 })).toBe(0)
    expect(win({ mate: 0 })).toBe(0)
  })
})

describe('Farben an echten Kursstellungen', () => {
  it('Traxler: 5.Bxf7+ ist Grün, 5.Nxf7 nie', async () => {
    expect((await shown('fried-liver', 'Nf6 Ng5 Bc5', 'Bxf7+')).color).toBe('green')
    expect((await shown('fried-liver', 'Nf6 Ng5 Bc5', 'Nxf7')).color).not.toBe('green')
    expect((await live('fried-liver', 'Nf6 Ng5 Bc5', 'Nxf7')).color).not.toBe('green')
  })

  it('nach 3...Nd4 ist 4.Nxd4 Grün, 4.Nxe5 Rot mit Bestrafung 4...Qg5', async () => {
    expect((await shown('selten', 'Nd4', 'Nxd4')).color).toBe('green')
    for (const grade of [await shown('selten', 'Nd4', 'Nxe5'), await live('selten', 'Nd4', 'Nxe5')]) {
      expect(grade.color).toBe('red')
      expect(grade.refutation?.reply).toBe('Qg5')
      expect(grade.refutation?.text).toBeTruthy()
    }
  })

  it('Fried Liver: 6.Nxf7 ist Grün, 6.d4 Blau', async () => {
    const line = 'Nf6 Ng5 d5 exd5 Nxd5'
    expect((await shown('fried-liver', line, 'Nxf7')).color).toBe('green')
    expect((await shown('fried-liver', line, 'd4')).color).toBe('blue')
    expect((await live('fried-liver', line, 'd4')).color).toBe('blue')
  })
})

describe('Ablauf der Bewertung', () => {
  const fen = fenAfter(`${START} Nd4`)
  const node = index.node('selten', posKey(fen))!
  const bare = { ...node, move: { ...node.move!, known: {}, mistakes: [] } }

  it('fragt bei Grün keine Engine', async () => {
    const engine = new FakeAnalyzer(() => new Error('nicht nötig'))
    expect((await gradeMove(fen, 'white', 'Nxd4', node, engine)).color).toBe('green')
    expect(engine.calls).toHaveLength(0)
  })

  it('vergleicht beide Züge in derselben Suche mit Tiefe 16 und höchstens 1,5 Sekunden', async () => {
    const engine = new FakeAnalyzer((_f, l) => l.searchMoves!.map((uci, i) => ({ uci, score: { cp: -i * 30 }, pv: [uci] })))
    expect((await gradeMove(fen, 'white', 'c3', bare, engine)).color).toBe('blue')
    expect(engine.calls).toHaveLength(1)
    expect(engine.calls[0]!.limits).toMatchObject({ depth: 16, movetime: 1500, multiPv: 2 })
    expect(engine.calls[0]!.limits.searchMoves).toHaveLength(2)
  })

  it('trennt Blau und Rot genau bei 6 Prozentpunkten', async () => {
    const grade = (cp: number) =>
      gradeMove(fen, 'white', 'c3', bare, new FakeAnalyzer((_f, l) => l.searchMoves!.map((uci, i) => ({ uci, score: { cp: i ? cp : 0 }, pv: [uci] }))))
    expect((await grade(-65)).color).toBe('blue')
    expect((await grade(-66)).color).toBe('red')
  })

  it('nimmt die Farbe aus den Kursdaten, auch wenn die Engine anders urteilt oder fehlt', async () => {
    const known = { ...node, move: { ...node.move!, known: { a4: 7.5 }, mistakes: [] } }
    const mild = new FakeAnalyzer((_f, l) => l.searchMoves!.map((uci, i) => ({ uci, score: { cp: -i * 10 }, pv: [uci, 'd4f3'] })))
    const grade = await gradeMove(fen, 'white', 'a4', known, mild)
    expect(grade).toMatchObject({ color: 'red', loss: 7.5 })
    expect(grade.refutation?.text).toBeTruthy()
    expect(await gradeMove(fen, 'white', 'a4', known, new FakeAnalyzer(() => new Error('weg')))).toEqual({ color: 'red', loss: 7.5 })
    // Ein alter, milderer Eintrag im Zwischenspeicher ändert daran nichts.
    const old = { get: (): Grade => ({ color: 'blue', loss: 5 }), set: () => undefined }
    expect((await gradeMove(fen, 'white', 'a4', known, mild, old)).color).toBe('red')
  })

  it('rät nicht, wenn die Engine ausfällt', async () => {
    const grade = await gradeMove(fen, 'white', 'a4', bare, new FakeAnalyzer(() => new Error('weg')))
    expect(grade).toEqual({ color: 'unknown', loss: null })
  })

  it('merkt sich Ergebnisse, aber keine Ausfälle', async () => {
    const saved = new Map<string, Grade>()
    const cache = { get: (id: string) => saved.get(id), set: (id: string, g: Grade) => void saved.set(id, g) }
    await gradeMove(fen, 'white', 'a4', bare, new FakeAnalyzer(() => new Error('weg')), cache)
    expect(saved.size).toBe(0)
    const engine = new FakeAnalyzer((_f, l) => l.searchMoves!.map((uci, i) => ({ uci, score: { cp: -i * 200 }, pv: [uci] })))
    await gradeMove(fen, 'white', 'a4', bare, engine, cache)
    const again = await gradeMove(fen, 'white', 'a4', bare, engine, cache)
    expect(engine.calls).toHaveLength(1)
    expect(again.color).toBe('red')
  })
})
