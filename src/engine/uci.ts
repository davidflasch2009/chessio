import type { EngineLine, SearchLimits, SearchResult } from '../core/analysis'

/** Liest eine `info`-Zeile. Zwischenwerte mit upperbound/lowerbound zählen nicht. */
export function parseInfo(line: string): { depth: number; multiPv: number; entry: EngineLine } | null {
  if (!line.startsWith('info ') || line.includes('bound')) return null
  const depth = line.match(/ depth (\d+)/)?.[1]
  const score = line.match(/ score (cp|mate) (-?\d+)/)
  const pv = line.match(/ pv (.+)$/)?.[1]?.trim().split(/\s+/)
  if (!depth || !score || !pv?.[0]) return null
  const value = Number(score[2])
  return {
    depth: Number(depth),
    multiPv: Number(line.match(/ multipv (\d+)/)?.[1] ?? 1),
    entry: { uci: pv[0], score: score[1] === 'cp' ? { cp: value } : { mate: value }, pv },
  }
}

export function goCommand(limits: SearchLimits): string {
  let command = `go depth ${limits.depth}`
  if (limits.movetime) command += ` movetime ${limits.movetime}`
  if (limits.searchMoves?.length) command += ` searchmoves ${limits.searchMoves.join(' ')}`
  return command
}

/**
 * Sammelt die Zeilen einer Suche. Am Ende zählt die tiefste Runde, in der alle
 * Varianten fertig wurden, damit alle Züge mit gleicher Tiefe verglichen werden.
 */
export class SearchCollector {
  private readonly rounds = new Map<number, Map<number, EngineLine>>()

  add(line: string): void {
    const info = parseInfo(line)
    if (!info) return
    const round = this.rounds.get(info.depth) ?? new Map<number, EngineLine>()
    round.set(info.multiPv, info.entry)
    this.rounds.set(info.depth, round)
  }

  result(): SearchResult {
    const most = Math.max(0, ...[...this.rounds.values()].map((r) => r.size))
    const depths = [...this.rounds].filter(([, r]) => r.size === most).map(([d]) => d)
    const depth = Math.max(0, ...depths)
    const round = this.rounds.get(depth)
    const lines = round ? [...round].sort((a, b) => a[0] - b[0]).map(([, line]) => line) : []
    return { lines, depth }
  }
}
