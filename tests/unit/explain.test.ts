import { Chess } from 'chess.js'
import { describe, expect, it } from 'vitest'
import type { EngineLine } from '../../src/core/analysis'
import { explainMistake } from '../../src/core/explain'
import { captureGain, forkTargets, hanging, isPin, passMove } from '../../src/core/tactics'
import { fenAfter } from './helpers'

const line = (cp: number, pv: string): EngineLine => ({ uci: pv.split(' ')[0]!, score: { cp }, pv: pv.split(' ') })

describe('Bestrafung erklären', () => {
  it('nennt Matt', () => {
    const fen = fenAfter('f3 e5')
    const played: EngineLine = { uci: 'g2g4', score: { mate: -1 }, pv: ['g2g4', 'd8h4'] }
    const result = explainMistake(fen, 'white', played, line(0, 'e2e4'))
    expect(result).toMatchObject({ kind: 'matt', more: 0 })
    expect(result.text).toBe('Das erlaubt Schwarz Matt in einem Zug.')
  })

  it('nennt eine verlorene Figur mit Feld', () => {
    const fen = fenAfter('e4 e5 Nf3 Nc6')
    const result = explainMistake(fen, 'white', line(-300, 'f3e5 c6e5 d2d4 e5g6 c2c3 g8f6'), line(30, 'f1c4 f8c5'))
    expect(result.kind).toBe('figur')
    expect(result.text).toContain('deinen Springer auf e5')
    expect(result.arrows).toEqual([{ from: 'c6', to: 'e5' }])
  })

  it('nennt eine Gabel mit beiden Zielen', () => {
    const fen = '4k3/8/8/8/1n6/8/3P4/R3K2R w - - 0 1'
    const result = explainMistake(fen, 'white', line(-500, 'h1g1 b4c2 e1d1 c2a1 d1c1 e8d7'), line(300, 'e1d1 e8d7'))
    expect(result.kind).toBe('gabel')
    expect(result.text).toBe('Nc2+ ist eine Gabel: Schwarz greift deinen König und deinen Turm auf a1 gleichzeitig an. Du verlierst Material.')
    expect(result.arrows).toEqual([
      { from: 'c2', to: 'e1' },
      { from: 'c2', to: 'a1' },
    ])
  })

  it('zählt nur Ziele, bei denen wirklich etwas droht', () => {
    // Der Springer greift Turm a1 und den gedeckten Springer e3 an. Nur der Turm ist wertvoller.
    const chess = new Chess('4k3/8/8/8/8/4N3/2nP4/R3K3 w - - 0 1')
    expect(forkTargets(chess, 'c2').map((t) => t.square).sort()).toEqual(['a1', 'e1'])
  })

  it('zählt Material nicht mitten im Abtausch', () => {
    // Echte Kursstellung: Nach h3 dxc4 dxc4 fehlt der Läufer, auch wenn Weiß zwischendurch zurückschlägt.
    const fen = 'r1bq1rk1/ppp2ppp/2n2n2/2bpp3/2B1P3/2PP1N2/PP3PPP/RNBQ1RK1 w - - 0 8'
    const played = line(-250, 'h2h3 d5c4 d3c4 d8d1 f1d1 f6e4 b2b4 c5b6')
    const result = explainMistake(fen, 'white', played, line(20, 'e4d5 f6d5'))
    expect(result.kind).toBe('figur')
    expect(result.text).toContain('deinen Läufer auf c4')
  })

  it('nennt die verlorene Dame, auch wenn danach weiter geschlagen wird', () => {
    const fen = fenAfter('e4 e5 Nf3 d6 Bc4 h6')
    const result = explainMistake(fen, 'white', line(-900, 'f3g5 h6g5 d1g4 c8g4 c4f7 e8f7 b1c3 g8f6'), line(50, 'd2d4 e5d4'))
    expect(result.kind).toBe('figur')
    expect(result.text).toContain('deine Dame auf g4')
  })

  it('nennt beim Schlagen im Vorbeigehen das Feld des Bauern', () => {
    const fen = '4k3/8/8/8/3p4/8/2P5/4K3 w - - 0 1'
    const result = explainMistake(fen, 'white', line(-300, 'c2c4 d4c3 e1d1 e8d7'), line(0, 'c2c3 d4c3'))
    expect(result.text).toBe('Du verlierst den Bauern auf c4.')
  })

  it('bleibt ehrlich, wenn nichts verloren geht', () => {
    const fen = fenAfter('e4 e5')
    const result = explainMistake(fen, 'white', line(-80, 'g1h3 g8f6 h3g1 b8c6'), line(20, 'g1f3 b8c6'))
    expect(result).toMatchObject({ kind: 'unklar', more: 0 })
    expect(result.text).toContain('verliert nichts sofort')
  })

  it('sagt es, wenn man selbst gewinnen konnte', () => {
    const fen = fenAfter('e4 e5 Nf3 d6 Bc4 Bg4 Nc3 Nd4'.replace('Nd4', 'h6'))
    const best = line(600, 'f3e5 g4d1 c4f7 e8e7 c3d5')
    expect(explainMistake(fen, 'white', line(0, 'a2a3 b8c6 h2h3 g4h5'), { ...best, score: { mate: 3 } }).kind).toBe('verpasst')
  })

  it('verrät den besseren Zug nie', () => {
    const fen = fenAfter('e4 e5')
    const best = { uci: 'g1f3', score: { mate: 2 }, pv: ['g1f3'] }
    expect(explainMistake(fen, 'white', line(0, 'a2a3 g8f6'), best).text).not.toContain('Nf3')
  })
})

describe('Taktik am Brett', () => {
  it('rechnet Abtausche durch', () => {
    // Bauer e5 ist einmal angegriffen und einmal gedeckt.
    expect(captureGain(new Chess(fenAfter('e4 e5 Nf3 Nc6')), 'e5')).toBe(0)
    expect(captureGain(new Chess(fenAfter('e4 e5 Nf3 a6')), 'e5')).toBe(1)
  })

  it('findet hängende Figuren beider Seiten', () => {
    expect(hanging(fenAfter('e4 e5 Nf3 a6'), 'b').map((h) => h.square)).toEqual(['e5'])
    expect(hanging(fenAfter('e4 e5 Nf3 Nc6'), 'b')).toEqual([])
  })

  it('erkennt Fesselungen', () => {
    const chess = new Chess(fenAfter('e4 e5 Nf3 d6 d3 Bg4'))
    expect(isPin(chess, 'g4', 'f3', 'd1')).toBe(true)
    expect(isPin(new Chess(fenAfter('e4 e5 Nf3 d6 Be2 Bg4')), 'g4', 'f3', 'd1')).toBe(false)
  })

  it('kann aussetzen, aber nicht im Schach', () => {
    expect(passMove(fenAfter('e4'))!.split(' ')[1]).toBe('w')
    expect(passMove(fenAfter('e4 e5 Qh5 Ke7 Qxe5+'))).toBeNull()
  })
})
