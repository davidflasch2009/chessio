/** Titel und Einleitungen der Kapitel. Absätze mit Zeilenumbruch trennen. */
export const CHAPTER_TEXTS: Record<string, { title: string; intro: string }> = {
  'fried-liver': {
    title: 'Fried Liver',
    intro:
      'Schwarz spielt 3...Nf6. Du springst mit 4.Ng5 vor und greifst mit Springer und Läufer zusammen f7 an.\n' +
      'Viele Gegner nehmen im fünften Zug mit dem Springer auf d5 zurück. Dann opferst du deinen Springer auf f7 und jagst den König übers Brett. Das ist der Fried Liver.\n' +
      'Spielt Schwarz stattdessen 5...Na5, bekommst du keinen Königsangriff. Dafür hast du einen Bauern mehr und Schwarz ist schneller entwickelt. Auch das übst du hier.',
  },
  ruhig: {
    title: 'Ruhiger Aufbau',
    intro:
      'Dieser Aufbau passt gegen fast alles: c3, d3, Rochade und Turm nach e1. Du stehst sicher und bereitest später d4 vor.\n' +
      'Am häufigsten brauchst du ihn nach 3...Bc5. Er hilft auch gegen die vorsichtigen Züge h6, Be7 und d6.\n' +
      'Ruhig heißt nicht harmlos. Macht Schwarz einen ungenauen Zug, schlägst du sofort zu.',
  },
  selten: {
    title: 'Seltene dritte Züge',
    intro:
      'Hier geht es um dritte Züge, die seltener vorkommen, aber gern überraschen.\n' +
      'Der wichtigste ist 3...Nd4. Der Bauer auf e5 sieht dann geschenkt aus, ist aber eine Falle. Wenn du sie kennst, stehst du einfach besser.\n' +
      'Auch gegen 3...f5 brauchst du keine Angst zu haben. Du bleibst ruhig und rochierst schnell.',
  },
  evans: {
    title: 'Evans-Gambit',
    intro:
      'Nach 3...Bc5 bietest du mit 4.b4 einen Bauern an. Nimmt Schwarz ihn, gewinnst du mit c3 und d4 Zeit und die Mitte.\n' +
      'Ehrlich gesagt: Objektiv ist das nicht der stärkste Weg. Verteidigt sich Schwarz genau, hast du für den Bauern nur etwa Ausgleich.\n' +
      'Dafür bekommst du offene Linien und Angriff. Genau das richtige Kapitel, wenn du gern angreifst.',
  },
  offen: {
    title: 'Offenes Zentrum',
    intro:
      'Nach 3...Nf6 gibt es neben 4.Ng5 noch einen aktiven Weg: 4.d4 öffnet sofort die Mitte. Nach 4...exd4 rochierst du und lässt den Bauern erst einmal weg.\n' +
      'Ehrlich gesagt: Objektiv ist auch das nicht der stärkste Weg. Kennt sich Schwarz aus, steht es nur ausgeglichen.\n' +
      'Viele Gegner lassen ihren König aber zu lange in der Mitte. Dann wird die offene e-Linie gefährlich.',
  },
  'schnelles-d4': {
    title: 'Schnelles d4',
    intro:
      'Du beginnst wie im ruhigen Aufbau mit 4.c3. Nach 4...Nf6 spielst du aber sofort 5.d4 statt 5.d3.\n' +
      'Ehrlich gesagt: Objektiv ist das nicht stärker als der ruhige Aufbau. Schwarz kann mit genauen Zügen ausgleichen.\n' +
      'Dafür entsteht schnell ein offenes Spiel mit vielen Drohungen. Kennt dein Gegner es nicht, wird es für ihn unangenehm.',
  },
}

/** Namen wichtiger Abzweigungen. Schlüssel ist die Zugfolge nach 3.Bc4, die längste passende gilt. */
export const LINE_NAMES: Record<string, Record<string, string>> = {
  'fried-liver': {
    'Nf6 Ng5 d5 exd5 Nxd5 Nxf7': 'Fried Liver',
    'Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke8': 'König zurück nach e8',
    'Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke6': 'König nach e6',
    'Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Qf6': 'Dame blockt auf f6',
    'Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Kg8': 'König nach g8',
    'Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Kxf7 Qf3+ Ke7': 'König nach e7',
    'Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Qf6': 'Opfer abgelehnt',
    'Nf6 Ng5 d5 exd5 Nxd5 Nxf7 Qh4': 'Dame greift an auf h4',
    'Nf6 Ng5 d5 exd5 Na5': 'Springer nach a5',
    'Nf6 Ng5 d5 exd5 Na5 Bb5+ Bd7': 'Springer nach a5, Läufer nach d7',
    'Nf6 Ng5 d5 exd5 Nd4': 'Springer nach d4',
    'Nf6 Ng5 d5 exd5 b5': 'Bauer nach b5',
    'Nf6 Ng5 Bc5': 'Traxler-Gegenangriff',
    'Nf6 Ng5 Qe7': 'Dame deckt f7',
    'Nf6 Ng5 Nxe4': 'Springer nimmt e4',
    'Nf6 Ng5 h6': 'h6 kommt zu spät',
    'Nf6 Ng5 d6': 'd6 übersieht f7',
  },
  ruhig: {
    'Bc5 c3 Nf6 d3': 'Hauptvariante',
    'Bc5 c3 Nf6 d3 O-O O-O d6': 'Beide rochieren, d6',
    'Bc5 c3 Nf6 d3 O-O O-O h6': 'Beide rochieren, h6',
    'Bc5 c3 Nf6 d3 O-O O-O a6': 'Beide rochieren, a6',
    'Bc5 c3 Nf6 d3 O-O O-O d5': 'Beide rochieren, dann d5',
    'Bc5 c3 Nf6 d3 d6': 'Schwarz wartet mit der Rochade',
    'Bc5 c3 Nf6 d3 h6': 'Hauptvariante mit h6',
    'Bc5 c3 Nf6 d3 a6': 'Hauptvariante mit a6',
    'Bc5 c3 Nf6 d3 d5': 'Schwarz spielt früh d5',
    'Bc5 c3 Nf6 d3 Ng4': 'Schwarz greift mit Ng4 an',
    'Bc5 c3 Nf6 d3 O-O O-O Na5': 'Springer jagt deinen Läufer',
    'Bc5 c3 d6': 'Vierter Zug d6',
    'Bc5 c3 d6 d4 exd4 cxd4 Bb4+': 'Vierter Zug d6 mit Schach',
    'Bc5 c3 d6 d4 exd4 cxd4 Bb6': 'Vierter Zug d6, Läufer nach b6',
    'Bc5 c3 h6': 'Vierter Zug h6',
    'Bc5 c3 h6 b4 Bb6 b5 Na5': 'Königsjagd nach h6',
    'Bc5 c3 a6': 'Vierter Zug a6',
    h6: 'Schwarz beginnt mit h6',
    'h6 c3 Nf6': 'h6, dann Nf6',
    'h6 c3 Nf6 d3 d5': 'h6, dann früh d5',
    'h6 c3 Bc5 b4 Bb6 b5 Na5': 'Königsjagd nach h6',
    'h6 c3 d6': 'h6, dann d6',
    'h6 c3 a6': 'h6, dann a6',
    d6: 'Schwarz beginnt mit d6',
    'd6 c3 Bg4': 'd6, dann Bg4',
    'd6 c3 Nf6': 'd6, dann Nf6',
    'd6 c3 Be6': 'd6, dann Be6',
    'd6 c3 Be7': 'd6, dann Be7',
    'd6 c3 Na5': 'd6, dann Na5',
    'd6 c3 a6': 'd6, dann a6',
    'd6 c3 f5': 'd6, dann f5',
    'd6 c3 Qe7': 'd6, dann Qe7',
    Be7: 'Schwarz beginnt mit Be7',
  },
  selten: {
    Nd4: 'Die Falle Nd4',
    f6: 'Schwarz spielt f6',
    f5: 'Schwarz spielt f5',
  },
  evans: {
    'Bc5 b4 Bxb4 c3 Bc5': 'Läufer zurück nach c5',
    'Bc5 b4 Bxb4 c3 Bc5 d4 exd4 O-O dxc3': 'Schwarz nimmt alles',
    'Bc5 b4 Nxb4 c3 Nc6 d4 exd4 O-O dxc3': 'Schwarz nimmt alles',
    'Bc5 b4 Bxb4 c3 Ba5': 'Läufer nach a5',
    'Bc5 b4 Bxb4 c3 Be7': 'Läufer nach e7',
    'Bc5 b4 Bxb4 c3 Bd6': 'Läufer nach d6',
    'Bc5 b4 Nxb4': 'Springer nimmt b4',
    'Bc5 b4 Bb6': 'Gambit abgelehnt',
    'Bc5 b4 Bd4': 'Läufer nach d4',
  },
  offen: {
    'Nf6 d4 exd4 O-O Bc5': 'Läufer nach c5',
    'Nf6 d4 exd4 O-O Bc5 e5 Ng4': 'Läufer c5, Springer nach g4',
    'Nf6 d4 exd4 O-O Nxe4': 'Schwarz nimmt beide Bauern',
    'Nf6 d4 exd4 O-O Nxe4 Re1 d5 Bxd5 Qxd5 Nc3': 'Beide Bauern, dann d5',
    'Nf6 d4 exd4 O-O d5': 'Nehmen und d5',
    'Nf6 d4 exd4 O-O d6': 'Nehmen und d6',
    'Nf6 d4 exd4 O-O Be7': 'Nehmen und Be7',
    'Nf6 d4 exd4 O-O Bd6': 'Nehmen und Bd6',
    'Nf6 d4 exd4 O-O h6': 'Nehmen und h6',
    'Nf6 d4 Nxe4': 'Springer nimmt e4',
    'Nf6 d4 Nxe4 dxe5 Bc5 Qd5': 'Springer nimmt e4, dann Bc5',
    'Nf6 d4 Nxd4': 'Springer nimmt d4',
    'Nf6 d4 d6': 'Vierter Zug d6',
    'Nf6 d4 d6 O-O Bg4': 'Vierter Zug d6 mit Bg4',
    'Nf6 d4 d5': 'Vierter Zug d5',
    'Nf6 d4 Bb4+': 'Schach auf b4',
    'Nf6 d4 Bd6': 'Vierter Zug Bd6',
  },
  'schnelles-d4': {
    'Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+': 'Schach auf b4',
    'Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+ Bd2 Bxd2+ Nbxd2': 'Läufertausch auf d2',
    'Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+ Bd2 Bxd2+ Nbxd2 O-O e5': 'Läufertausch, dann e5',
    'Bc5 c3 Nf6 d4 exd4 cxd4 Bb6': 'Läufer zurück nach b6',
    'Bc5 c3 Nf6 d4 exd4 cxd4 Bxd4': 'Läufer nimmt d4',
    'Bc5 c3 Nf6 d4 exd4 cxd4 Nxd4': 'Springer nimmt d4',
    'Bc5 c3 Nf6 d4 Bb6': 'Schwarz nimmt nicht',
  },
}
