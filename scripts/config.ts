/** Alle Grenzwerte aus Abschnitt 3 des Bauplans an einer Stelle. */
export const LIMITS = {
  /** Mindestanteil eines schwarzen Zugs in seiner Stellung. */
  minShare: 0.02,
  /** Ab diesem Zug zählt zusätzlich der Anteil der ganzen Zugfolge. */
  reachFromMove: 6,
  /** Mindestanteil der ganzen Zugfolge an allen Partien nach 3.Bc4. Im Bauplan 0,005, siehe ENTSCHEIDUNGEN.md. */
  minReach: 0.002,
  /**
   * Mindestanteil der ganzen Zugfolge schon vor `reachFromMove`. Steht nicht im Bauplan, siehe
   * ENTSCHEIDUNGEN.md. Mit 0 gilt genau die Regel aus dem Plan.
   */
  minReachEarly: 0.001,
  /** Ab `reachFromMove` nötige Partien in der Stellung. */
  minGames: 100,
  /** Letzter Zug einer Variante. */
  maxMove: 10,
  /** Ab dieser Bewertung (Centipawns) darf eine ruhige Stellung das Ende sein. */
  endCp: 300,
  /** Höchster Verlust für frei gewählte weiße Züge, in Prozentpunkten. */
  maxLossChosen: 4,
  /** Höchster Verlust für vorgegebene Züge und Zusatzkapitel. */
  maxLossFixed: 8,
} as const

export const ENGINE = { depth: 20, multiPv: 4 } as const

export const EXPLORER = {
  url: 'https://explorer.lichess.org/lichess',
  params: {
    variant: 'standard',
    speeds: 'blitz,rapid',
    ratings: '0,1000,1200',
    moves: '30',
    topGames: '0',
    recentGames: '0',
  },
  /** Höchstens 15 Anfragen pro Minute. */
  minGapMs: 4100,
  wait429Ms: 65_000,
} as const

export const PATHS = {
  explorer: 'data/explorer.jsonl',
  engine: 'data/engine.jsonl',
  selection: 'data/auswahl.json',
  report: 'data/bericht.md',
  course: 'src/course.json',
} as const
