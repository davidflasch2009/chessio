import { afterAll, describe, expect, it } from 'vitest'
import { Chess } from 'chess.js'
import { posKey } from '../../src/core/chess'
import type { Claim } from '../../src/core/course'
import { checkClaim } from '../../scripts/lib/claims'
import { parseContent } from '../../scripts/lib/content'
import { CachedEngine } from '../../scripts/lib/engine'
import { lintText } from '../../scripts/lib/textlint'
import { sentences } from '../../src/core/texts'
import { fenAfter } from './helpers'

const engine = new CachedEngine(1)
afterAll(() => engine.stop())

const TWO_KNIGHTS = fenAfter('e4 e5 Nf3 Nc6 Bc4 Nf6')
const claim = (text: string, on: string[]): Claim => {
  const [type, ...args] = text.split(' ')
  return { type: type as Claim['type'], args, on }
}
const check = (text: string, on = ['Ng5'], fen = TWO_KNIGHTS) => checkClaim(fen, claim(text, on), engine)

describe('Aussagen prüfen', () => {
  it('bestätigt richtige Aussagen', async () => {
    expect(await check('attacks g5 f7')).toBeNull()
    expect(await check('defends e8 f7')).toBeNull()
    expect(await check('threatens Nxf7')).toBeNull()
    expect(await check('forks f7 d8 h8', ['Ng5', '--', 'Nxf7'])).toBeNull()
    expect(await check('winsMaterial 3', ['Ng5', 'h6', 'Nxf7'])).toBeNull()
    expect(await check('castles', ['O-O'])).toBeNull()
    expect(await check('develops f3', ['Nf3'], fenAfter('e4 e5'))).toBeNull()
    expect(await check('opensLine d1 h5', ['Ng5'])).toBeNull()
    expect(await check('pins g4 f3 d1', ['Bg4'], fenAfter('e4 e5 Nf3 d6 d3'))).toBeNull()
    expect(await check('mate', ['Qh4#'], fenAfter('f3 e5 g4'))).toBeNull()
    expect(await check('check', ['Bxf7+'])).toBeNull()
  })

  it('findet falsche Aussagen', async () => {
    expect(await check('attacks g5 e6', ['O-O'])).toContain('nichts')
    expect(await check('attacks c4 e6', ['d3'])).toBeNull()
    expect(await check('attacks c4 g8')).toContain('nicht')
    expect(await check('defends g5 f7')).toContain('fremde')
    expect(await check('threatens Nxh7')).toContain('Prozentpunkte')
    expect(await check('winsMaterial 3', ['d3'])).toContain('statt')
    expect(await check('forks g5 f7 h7')).toContain('nicht ernsthaft')
    expect(await check('check')).toBe('kein Schach')
    expect(await check('castles')).toBe('keine Rochade')
    expect(await check('develops g5')).toContain('entwickelt')
    expect(await check('attacks g5 f7', ['Qh5'])).toContain('geht nicht')
  })
})

describe('Texte prüfen', () => {
  it('findet unmögliche Züge und Figuren', () => {
    const line = ['Ng5', 'd5', 'exd5']
    expect(lintText('Es droht Nxf7, dann Nxh8. Schwarz spielt d5.', TWO_KNIGHTS, line)).toEqual([])
    expect(lintText('Danach kommt Qxd8.', TWO_KNIGHTS, line)).toHaveLength(1)
    expect(lintText('Der Läufer auf c4 ist stark.', TWO_KNIGHTS, line)).toEqual([])
    expect(lintText('Der Turm auf c4 ist stark.', TWO_KNIGHTS, line)).toHaveLength(1)
  })

  it('zählt Sätze trotz Zugnummern', () => {
    expect(sentences('Nach 4.Ng5 kommt 4...d5. Das ist gut. Und jetzt?')).toHaveLength(3)
    expect(sentences('Der Turm kommt auf die 7. Reihe. Dann fällt b7.')).toHaveLength(2)
  })

  it('liest das Textformat', () => {
    const [block] = parseContent(
      'test',
      ['## Nf6 | Ng5', 'S: Kurz.', 'M: Lang.', 'P: g5f7', 'C: attacks g5 f7; forks f7 d8 h8 @ -- Nxf7; attacks e7 f6 @vor Be7', 'X d3: Falsch.', 'XP d3: d5c4', 'XC d3: attacks d5 c4 @ d5', 'Z: Plan.', 'ZP: e1g1'].join('\n'),
    )
    expect(block!.key).toBe(posKey(TWO_KNIGHTS))
    expect(block!.claims.map((c) => c.on)).toEqual([['Ng5'], ['Ng5', '--', 'Nxf7'], ['Be7']])
    expect(block!.mistakes.get('d3')).toMatchObject({ text: 'Falsch.', claims: [{ on: ['d3', 'd5'] }] })
    expect(block!.planArrows).toEqual([{ from: 'e1', to: 'g1' }])
    expect(() => parseContent('test', '## Nf6 | Ng5\nC: liebt g5')).toThrow(/Unbekannte Art/)
    expect(() => parseContent('test', '## Nf6 | Qh7')).toThrow()
    expect(new Chess(TWO_KNIGHTS).turn()).toBe('w')
  })
})
