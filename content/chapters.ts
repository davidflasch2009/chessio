/**
 * Aufbau des Kurses: welche dritten Züge von Schwarz in welches Kapitel gehören
 * und welche Zugfolgen fest vorgegeben sind (Bauplan, Abschnitt 3.3).
 * Alle Zugfolgen beginnen nach 1.e4 e5 2.Nf3 Nc6 3.Bc4.
 */
export interface ChapterDef {
  id: string
  bonus: boolean
  /** Dritte Züge von Schwarz in diesem Kapitel. `rest` nimmt alle übrigen nach der 2-%-Regel. */
  thirdMoves: string[]
  rest?: boolean
  /**
   * Stellung, deren übrige schwarze Antworten ein anderes Kapitel schon mit denselben Kurszügen erklärt.
   * Hier kommen dann nur die Antworten aus `lines` vor.
   */
  shared?: { after: string; chapter: string }
  /** Vorgegebene Zugfolgen. Schwarze Züge darin gehören immer in den Kurs. */
  lines: string[]
  /** Bevorzugte Aufbauzüge, wenn mehrere weiße Züge gleich gut sind. */
  preferred: string[]
}

export const COURSE = {
  id: 'italienisch',
  side: 'white' as const,
  startMoves: ['e4', 'e5', 'Nf3', 'Nc6', 'Bc4'],
}

export const CHAPTERS: ChapterDef[] = [
  {
    id: 'fried-liver',
    bonus: false,
    thirdMoves: ['Nf6'],
    lines: [
      'Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke6 Nc3 Ncb4 O-O c6 d4',
      'Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke6 Nc3 Nce7 d4 c6 dxe5',
      'Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke8 Bxd5',
      'Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Kg8 Bxd5+ Qxd5 Qxd5+',
      'Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Qf6 Bxd5+',
      'Nf6 Ng5 d5 exd5 Na5 Bb5+ c6 dxc6 bxc6 Bd3',
      'Nf6 Ng5 d5 exd5 Na5 Bb5+ Bd7 Qe2',
      'Nf6 Ng5 d5 exd5 Nd4 c3 b5 Bf1 Nxd5 cxd4 Qxg5 Bxb5+ Kd8 O-O',
      'Nf6 Ng5 d5 exd5 b5 Bf1',
      'Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Qh4 Bxd5 Bg4 g3',
      'Nf6 Ng5 Bc5 Bxf7+ Ke7 Bb3',
      'Nf6 Ng5 Nxe4 Bxf7+ Ke7 d4',
      'Nf6 Ng5 h6 Nxf7',
      'Nf6 Ng5 d6 Nxf7',
    ],
    preferred: ['O-O', 'Nc3', 'd4', 'd3', 'Bb3', 'h3', 'Re1'],
  },
  {
    id: 'ruhig',
    bonus: false,
    thirdMoves: ['Bc5', 'h6', 'Be7', 'd6'],
    lines: [
      'Bc5 c3 Nf6 d3 d6 O-O O-O Re1 a6 Bb3 Ba7 h3',
      'h6 c3 Nf6 d3 Bc5 O-O',
      'Be7 c3 Nf6 d3 O-O O-O',
      'd6 c3 Nf6 Ng5',
    ],
    preferred: ['c3', 'd3', 'O-O', 'Re1', 'Bb3', 'h3', 'Nbd2', 'd4', 'Nf1', 'Ng3', 'Be3'],
  },
  {
    id: 'selten',
    bonus: false,
    thirdMoves: ['Nd4', 'f5'],
    rest: true,
    lines: ['Nd4 Nxd4 exd4 O-O', 'f5 d3 Nf6 O-O'],
    preferred: ['O-O', 'd3', 'd4', 'Nc3', 'c3', 'Re1', 'h3', 'Bb3'],
  },
  {
    id: 'evans',
    bonus: true,
    thirdMoves: ['Bc5'],
    lines: ['Bc5 b4 Bxb4 c3 Ba5 d4'],
    preferred: ['O-O', 'd4', 'c3', 'Qb3', 'Nc3', 'Re1', 'Ba3'],
  },
  {
    id: 'offen',
    bonus: true,
    thirdMoves: ['Nf6'],
    lines: ['Nf6 d4 exd4 O-O'],
    preferred: ['O-O', 'Re1', 'e5', 'd4', 'Nc3', 'c3'],
  },
  {
    id: 'schnelles-d4',
    bonus: true,
    thirdMoves: ['Bc5'],
    shared: { after: 'Bc5 c3', chapter: 'ruhig' },
    lines: ['Bc5 c3 Nf6 d4'],
    preferred: ['cxd4', 'O-O', 'e5', 'd4', 'Nc3', 'Re1', 'Bd2', 'Nbd2'],
  },
]
