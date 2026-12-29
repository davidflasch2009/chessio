import { describe, expect, it } from 'vitest'
import { fetchGames, ImportError, parsePgnText, splitPgn } from '../../src/core/importGames'

const pgn = (headers: Record<string, string>, moves: string) =>
  `${Object.entries(headers)
    .map(([k, v]) => `[${k} "${v}"]`)
    .join('\n')}\n\n${moves}\n`

const ITALIAN = pgn(
  { White: 'Testspieler', Black: 'Gegner', Result: '1-0', UTCDate: '2026.01.05', UTCTime: '10:00:00', Link: 'https://www.chess.com/game/live/1' },
  '1. e4 {[%clk 0:09:58]} 1... e5 {[%clk 0:09:57]} 2. Nf3 {[%clk 0:09:50]} 2... Nc6 3. Bc4 Nf6 1-0',
)
const AS_BLACK = pgn({ White: 'Gegner', Black: 'TESTSPIELER', Result: '0-1', Link: 'https://www.chess.com/game/live/2' }, '1. d4 d5 0-1')

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const archives = (n: number) => ({
  archives: Array.from({ length: n }, (_, i) => `https://api.chess.com/pub/player/testspieler/games/2026/0${i + 1}`),
})
const apiGame = (url: string, text = ITALIAN, rules = 'chess') => ({ url, pgn: text, rules, end_time: 1767600000 })

/** Antwortet der Reihe nach und prüft, dass nie zwei Anfragen gleichzeitig laufen. */
function server(answers: (() => Response | Error)[]) {
  const urls: string[] = []
  const pauses: number[] = []
  let running = 0
  return {
    urls,
    pauses,
    deps: {
      fetch: async (url: string) => {
        expect(++running).toBe(1)
        urls.push(url)
        await Promise.resolve()
        running--
        const answer = answers.shift()!()
        if (answer instanceof Error) throw answer
        return answer
      },
      sleep: async (ms: number) => void pauses.push(ms),
    },
  }
}

describe('Import von chess.com', () => {
  it('holt nacheinander nur die letzten 3 Monate und überspringt Varianten und Doppelte', async () => {
    const s = server([
      () => json(archives(5)),
      () => json({ games: [apiGame('a')] }),
      () => json({ games: [apiGame('a'), apiGame('b', AS_BLACK), apiGame('c', ITALIAN, 'chess960')] }),
      () => json({ games: [apiGame('d')] }),
    ])
    const games = await fetchGames(' Testspieler ', s.deps)
    expect(games.map((g) => g.id)).toEqual(['a', 'b', 'd'])
    expect(games.map((g) => g.side)).toEqual(['white', 'black', 'white'])
    expect(games[0]!.moves).toEqual(['e4', 'e5', 'Nf3', 'Nc6', 'Bc4', 'Nf6'])
    expect(s.urls).toHaveLength(4)
    expect(s.urls[0]).toBe('https://api.chess.com/pub/player/testspieler/games/archives')
    expect(s.urls[1]).toContain('/03')
  })

  it('wartet bei 429 und bei Netzwerkfehlern mit wachsender Pause', async () => {
    const s = server([
      () => json({}, 429),
      () => new TypeError('Failed to fetch'),
      () => json(archives(1)),
      () => json({ games: [apiGame('a')] }),
    ])
    expect(await fetchGames('x', s.deps)).toHaveLength(1)
    expect(s.pauses).toHaveLength(2)
    expect(s.pauses[1]).toBeGreaterThan(s.pauses[0]!)
  })

  it('gibt nach 3 Versuchen auf und nennt den Ausweg', async () => {
    const s = server([() => json({}, 429), () => json({}, 429), () => json({}, 429)])
    const error = await fetchGames('x', s.deps).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ImportError)
    expect((error as ImportError).message).toContain('PGN')
    expect(s.urls).toHaveLength(3)
  })

  it('meldet einen unbekannten Namen sofort', async () => {
    const s = server([() => json({}, 404)])
    await expect(fetchGames('gibtsnicht', s.deps)).rejects.toMatchObject({ reason: 'unbekannt' })
    expect(s.urls).toHaveLength(1)
  })

  it('kommt mit leeren Archiven zurecht', async () => {
    expect(await fetchGames('x', server([() => json({ archives: [] })]).deps)).toEqual([])
    expect(await fetchGames('x', server([() => json(archives(1)), () => json({ games: [] })]).deps)).toEqual([])
  })
})

describe('PGN-Text', () => {
  it('liest mehrere Partien, auch mit Windows-Zeilenenden', () => {
    const { games, skipped } = parsePgnText(`${ITALIAN}\n${AS_BLACK}`.replace(/\n/g, '\r\n'), 'testspieler')
    expect(games).toHaveLength(2)
    expect(skipped).toBe(0)
    expect(games.map((g) => g.side)).toEqual(['white', 'black'])
    expect(games[0]!.playedAt).toBe(Date.UTC(2026, 0, 5, 10))
  })

  it('liest reine Züge ohne Kopf', () => {
    const { games } = parsePgnText('1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 *', '')
    expect(games[0]!.moves).toHaveLength(6)
    expect(games[0]!.side).toBe('white')
  })

  it('trennt mehrere Partien ohne Kopf, auch mit Kommentaren', () => {
    const { games, skipped } = parsePgnText('1. e4 e5 2. Nf3 {Kommentar\n1. zählt nicht} Nc6 *\n\n1. d4 d5 2. c4\n2... e6 1-0', '')
    expect(games.map((g) => g.moves.join(' '))).toEqual(['e4 e5 Nf3 Nc6', 'd4 d5 c4 e6'])
    expect(skipped).toBe(0)
    expect(splitPgn('1. e4\n1... e5\n2. Nf3 *')).toHaveLength(1)
  })

  it('überspringt Varianten, Sonderstellungen, Unsinn und Doppelte', () => {
    const variant = pgn({ White: 'a', Black: 'b', Variant: 'Chess960' }, '1. e4 e5 *')
    const setup = pgn({ White: 'a', Black: 'b', SetUp: '1', FEN: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1' }, '1. e4 *')
    const broken = pgn({ White: 'a', Black: 'b' }, '1. e4 Qh9 *')
    const { games, skipped } = parsePgnText([ITALIAN, ITALIAN, variant, setup, broken].join('\n'), 'testspieler')
    expect(games).toHaveLength(1)
    expect(skipped).toBe(3)
    expect(parsePgnText('Hallo, das ist keine Partie.', '').games).toHaveLength(0)
    expect(parsePgnText('   ', '')).toEqual({ games: [], skipped: 0 })
  })

  it('trennt Partien auch mit Leerzeilen zwischen den Zügen', () => {
    expect(splitPgn(`${ITALIAN}\n\n\n${AS_BLACK}`)).toHaveLength(2)
  })
})
