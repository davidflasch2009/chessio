import type { Score } from './score'

/** Eine Variante aus einer Suche. Der Score gilt aus Sicht der Seite am Zug. */
export interface EngineLine {
  uci: string
  score: Score
  pv: string[]
}

export interface SearchLimits {
  depth: number
  movetime?: number
  multiPv?: number
  searchMoves?: string[]
}

export interface SearchResult {
  /** Beste Züge zuerst. */
  lines: EngineLine[]
  depth: number
}

/** Alles, was Stellungen rechnen kann. In der App Stockfish im Worker, in Tests ein Ersatz. */
export interface Analyzer {
  analyse(fen: string, limits: SearchLimits): Promise<SearchResult>
}
