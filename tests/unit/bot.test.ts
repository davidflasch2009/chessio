import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import { BOT_LEVELS, botDelay, chooseBotMove, pickEngineMove, pickRandomMove, type BotLevel } from '../../src/core/bot'
import { seededRng } from '../../src/core/random'
import { bookReplies } from '../../src/core/trace'
import { FakeAnalyzer, fenAfter, index } from './helpers'

const lines = [
  { uci: 'e2e4', score: { cp: 50 }, pv: ['e2e4'] },
  { uci: 'd2d4', score: { cp: 20 }, pv: ['d2d4'] },
  { uci: 'a2a3', score: { cp: -150 }, pv: ['a2a3'] },
]

/** Durchschnittlicher Verlust der gewählten Züge, als Maß für die Stärke. */
function share(level: BotLevel, uci: string): number {
  const rng = seededRng(5)
  let hits = 0
  for (let i = 0; i < 4000; i++) if (pickEngineMove(lines, BOT_LEVELS[level].spread, rng)!.uci === uci) hits++
  return hits / 4000
}

describe('Bot', () => {
  it('wird von Leicht nach Schwer genauer', () => {
    expect(share('leicht', 'a2a3')).toBeGreaterThan(share('mittel', 'a2a3'))
    expect(share('mittel', 'a2a3')).toBeGreaterThanOrEqual(share('schwer', 'a2a3'))
    expect(share('schwer', 'e2e4')).toBeGreaterThan(share('leicht', 'e2e4'))
  })

  it('lässt auch beim Zufallszug nie ein Matt in 1 aus', () => {
    // Schwarz am Zug, Qh4# ist möglich.
    const fen = fenAfter('f3 e5 g4')
    for (let seed = 0; seed < 100; seed++) expect(pickRandomMove(fen, seededRng(seed))!.san).toBe('Qh4#')
  })

  it('schlägt hängende Figuren meistens zurück', () => {
    // Weiß hat die Dame auf h5 schlagbar für den Springer f6 stehen lassen.
    const fen = fenAfter('e4 e5 Qh5 Nf6 a3')
    const rng = seededRng(2)
    let hits = 0
    for (let i = 0; i < 500; i++) if (pickRandomMove(fen, rng)!.san === 'Nxh5') hits++
    expect(hits / 500).toBeGreaterThan(0.75)
    expect(hits / 500).toBeLessThan(0.95)
  })

  it('spielt nur legale Züge und nutzt die Tiefe der Stufe', async () => {
    const fen = fenAfter('e4')
    for (const level of ['leicht', 'mittel', 'schwer'] as const) {
      const engine = new FakeAnalyzer(() => [{ uci: 'e7e5', score: { cp: 0 }, pv: ['e7e5'] }])
      for (let seed = 0; seed < 50; seed++) {
        const san = await chooseBotMove(fen, level, engine, seededRng(seed))
        expect(new Chess(fen).moves()).toContain(san)
      }
      expect(engine.calls[0]!.limits).toMatchObject({ depth: BOT_LEVELS[level].depth, multiPv: BOT_LEVELS[level].multiPv })
    }
  })

  it('antwortet nach 0,5 bis 1,5 Sekunden', () => {
    expect(botDelay(() => 0)).toBe(500)
    expect(botDelay(() => 0.9999)).toBeLessThanOrEqual(1500)
  })

  it('lässt in der Testpartie Italienisch zu und nimmt danach Kursdaten', () => {
    expect(bookReplies(index, ['e4']).map((r) => r.san)).toEqual(['e5'])
    expect(bookReplies(index, ['e4', 'e5', 'Nf3']).map((r) => r.san)).toEqual(['Nc6'])
    const third = bookReplies(index, ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4']).map((r) => r.san)
    expect(third).toEqual(expect.arrayContaining(['Nf6', 'Bc5', 'h6', 'd6', 'Nd4']))
    expect(new Set(third).size).toBe(third.length)
    expect(bookReplies(index, ['e4', 'e5', 'd4'])).toEqual([])
    expect(bookReplies(index, ['d4'])).toEqual([])
    expect(bookReplies(index, ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6', 'a3'])).toEqual([])
  })
})
