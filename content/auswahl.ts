/**
 * Von Hand gewählte weiße Züge, wenn die automatische Wahl nach 3.4 nicht der
 * lehrreichste erlaubte Zug ist. Schlüssel: Kapitel, dann Zugfolge nach 3.Bc4.
 */
export const HAND_PICKS: Record<string, Record<string, string>> = {
  ruhig: {
    // Schwarz lässt einen Läufer stehen. Einfach nehmen.
    'Bc5 c3 d6 d4 Bg4': 'dxc5',
    // Gewinnt einen Bauern, statt nur zu rochieren.
    'Bc5 c3 d6 d4 Bb6': 'dxe5',
    // Der beste und natürlichste Zug: zurückschlagen und zwei Bauern in der Mitte haben.
    'Bc5 c3 a6 d4 exd4': 'cxd4',
    'Bc5 c3 h6 b4 Bd6': 'd4',
    // Derselbe einfache Zug wie sonst gegen Ng4. Hier fast gleich gut wie d4 und viel leichter zu spielen.
    'Bc5 c3 Nf6 d3 d6 O-O h6 Re1 Ng4': 'Re2',
    // Entwickelt und deckt e4. Die Rochade ließe Schwarz einen Bauern.
    'd6 c3 Bg4 d4 exd4 cxd4 Nf6': 'Nc3',
    'h6 c3 d6 d4 exd4 cxd4 Nf6': 'Nc3',
  },
  selten: {
    // Danach droht Qd5 mit Matt auf f7. Gleich stark wie d3, aber viel zwingender.
    'f6 O-O Nd4 Nxd4 exd4': 'Qh5+',
  },
  evans: {
    // Holt die Figur mit Qd5+ und Qxc5 sofort zurück. Stärker und viel leichter zu merken als Qb3.
    'Bc5 b4 Bxb4 c3 Bc5 d4 exd4 O-O dxc3': 'Bxf7+',
    // Überall dieselbe Regel: zurückschlagen und zwei Bauern in der Mitte haben.
    'Bc5 b4 Bb6 c3 a6 d4 exd4': 'cxd4',
    'Bc5 b4 Bd4 c3 Bb6 d4 exd4': 'cxd4',
    'Bc5 b4 Bxb4 c3 Ba5 d4 exd4 O-O Nf6': 'cxd4',
    // Einen Läufer auf g4 fragt man in jedem Kapitel mit h3.
    'Bc5 b4 Bb6 c3 d6 O-O Bg4': 'h3',
    // Deckt e4 sicher und führt in dieselbe Stellung wie nach Nf6 und d3.
    'Bc5 b4 Bb6 c3 d6 O-O Nf6': 'd3',
  },
  offen: {
    // Hier hält Schwarz den Bauern auf d4 nicht. Einfach zurückholen.
    'Nf6 d4 exd4 O-O d6': 'Nxd4',
    'Nf6 d4 exd4 O-O Be7': 'Nxd4',
    // Vertreibt den Springer sofort. Gleich stark wie Re1.
    'Nf6 d4 exd4 O-O h6 e5 Ng4': 'h3',
    // Greift f7 und e4 zugleich an und ist besser als Re1.
    'Nf6 d4 d5 exd5 Nxd5 O-O e4': 'Ng5',
    // In beiden Fällen derselbe einfache Rückzug.
    'Nf6 d4 Nxd4 Bxf7+ Kxf7 Nxe5+ Ke8 Qxd4 d6': 'Nf3',
    'Nf6 d4 Nxd4 Bxf7+ Kxf7 Nxe5+ Kg8 Qxd4 d6': 'Nf3',
  },
  'schnelles-d4': {
    // Holt die Figur mit Qb3+ und Qxb4 zurück. Besser als die Rochade.
    'Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+ Bd2 Nxe4 Bxb4 Nxb4': 'Bxf7+',
    // Springer oder Läufer auf g4: immer zuerst h3.
    'Bc5 c3 Nf6 d4 exd4 cxd4 Bb6 e5 Ng4': 'h3',
    // Greift die Dame an. Die Rochade ließe den angegriffenen Läufer stehen.
    'Bc5 c3 Nf6 d4 exd4 cxd4 Bb6 e5 Ng4 h3 Nh6 d5 Na5': 'Bg5',
    'Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+ Bd2 Bxd2+ Nbxd2 O-O e5 Ng4': 'h3',
    'Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+ Bd2 Bxd2+ Nbxd2 d6 O-O Bg4': 'h3',
  },
}
