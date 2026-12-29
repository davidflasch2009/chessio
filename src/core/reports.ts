import { lineText } from './texts'

/** Eine Meldung über den „Stimmt nicht“-Knopf. */
export interface Report {
  id: string
  createdAt: number
  fen: string
  /** Züge ab Zug 1 bis zur Stellung. */
  path: string[]
  move: string
  shownText: string
  note: string
}

/** Bereitet Meldungen so auf, dass man sie direkt an Claude Code geben kann. */
export function reportsAsText(reports: readonly Report[]): string {
  const head = [
    'Meldungen aus Chessio („Stimmt nicht“).',
    'Bitte prüfe jede Erklärung am Brett und mit Stockfish. Korrigiere falsche Texte in content/',
    'und lass danach `npm run course:build` und `npm run check` laufen.',
  ].join('\n')
  const items = reports.map((r, i) =>
    [
      `## Meldung ${i + 1} (${new Date(r.createdAt).toISOString().slice(0, 10)})`,
      `Stellung (FEN): ${r.fen}`,
      `Weg: ${lineText(r.path) || 'Grundstellung'}`,
      `Zug: ${r.move}`,
      `Angezeigter Text: ${r.shownText}`,
      `Notiz: ${r.note || '(keine)'}`,
    ].join('\n'),
  )
  return [head, ...items].join('\n\n')
}
