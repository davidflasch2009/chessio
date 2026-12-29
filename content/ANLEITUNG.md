# Erklärungen schreiben

So entstehen die Texte in `content/<kapitel>/*.txt`. Jede Datei enthält höchstens 20 Züge.

## Für wen

David: Anfänger, rund 320 Elo auf chess.com, mag aggressives Schach. Er lernt das Italienische für Weiß.
Er kennt die Regeln, aber kaum Fachwörter.

## Stil

- Deutsch, per Du, kurze einfache Sätze. Kein Gedankenstrich, kein Ausrufezeichen-Dauerfeuer, keine Floskeln.
- Echte Umlaute und ß. Züge in englischer Notation (N, B, R, Q, K), Figuren im Text auf Deutsch (Springer, Läufer, Turm, Dame, König, Bauer).
- Fachwort beim ersten Vorkommen im Kapitel kurz erklären („eine Gabel, also ein Angriff auf zwei Figuren gleichzeitig“).
- Einheitliche Wörter: **Linie** ist senkrecht (e-Linie), **Reihe** ist waagerecht (7. Reihe), **Diagonale** ist schräg. Schreib „die Mitte“, nicht „das Zentrum“.
- Nicht jede Stellung gleich formulieren. Sag, was **hier** besonders ist: Was hat Schwarz gerade gespielt, und warum ist dein Zug genau jetzt richtig?

## Inhalt

- **S** (höchstens 160 Zeichen, 1 bis 2 Sätze): Was macht der Zug und warum jetzt? Der erste Satz muss allein verständlich sein. Er erscheint auch, wenn David einen anderen guten Zug gespielt hat. Er beschreibt darum, was der Zug tut.
- **M** (2 bis 5 Sätze): die Idee dahinter, was droht, was Schwarz meistens will oder antwortet.
- **P** (Pfeile): zeigen genau das, was im Text steht. Der Pfeil des Zugs selbst erscheint automatisch, muss aber auch drin sein, wenn es sonst keinen gibt. Höchstens 4.
- **F** (Felder, freiwillig): wichtige Zielfelder.
- **C** (Aussagen): **jede** konkrete Aussage aus S und M, die sich in eine der Arten unten fassen lässt.
- **X** (Fehlertext, höchstens 220 Zeichen): nur für Züge, die das Kursblatt mit „FEHLERTEXT NÖTIG“ nennt. Er sagt, was nach dem Fehler passiert, passend zur Bestrafung aus dem Kursblatt. **Er darf den richtigen Zug nicht verraten**, auch nicht umschrieben. Dazu **XP** mit 1 bis 3 Pfeilen, die nach dem Fehler Sinn ergeben (Bestrafung), und möglichst **XC**.
- **Z** (Plan, nur am Ende einer Variante, 1 bis 3 Sätze): Was macht Weiß als Nächstes? Dazu **ZP** mit 1 bis 3 Pfeilen für eigene Züge.

## Nichts erfinden

- Grundlage sind nur das Kursblatt (`npx tsx scripts/kursblatt.ts <kapitel> <von> <bis>`) und das Brett.
- Bist du bei einer Aussage unsicher, lass sie weg. Keine Sätze wie „Großmeister lieben das“, keine Prozentzahlen, keine Geschichte der Eröffnung.
- „Gewinnt“, „verliert“, „droht“ nur, wenn es geprüft ist. „Du stehst besser“ nur bei einer Bewertung ab +0,5, „Du stehst auf Gewinn“ ab +2.
- Wenn Weiß Material opfert, sag das ehrlich.
- Zähle Figuren nach: Wie viel Material hat jede Seite wirklich?

## Aussagen (C)

Mehrere mit `;` trennen. Felder statt Figuren. Die Stellung ist die **nach** dem Kurszug.

| Aussage | Bedeutung |
|---|---|
| `attacks g5 f7` | Die Figur auf g5 greift f7 an |
| `defends d3 e4` | Die Figur auf d3 deckt e4 |
| `pins g5 f6 d8` | g5 fesselt f6 an die wertvollere Figur auf d8 |
| `forks f7 d8 h8` | f7 greift alle Ziele ernsthaft an (König, wertvoller oder ungedeckt) |
| `check` / `mate` | Der letzte Zug gibt Schach oder setzt matt |
| `winsMaterial 3` | Weiß gewinnt laut Stockfish mindestens 3 Bauerneinheiten |
| `threatens Nxf7` | Die Seite, die gerade gezogen hat, droht diesen Zug (geht nicht, wenn der Gegner im Schach steht) |
| `develops f3` | Der letzte Zug entwickelt eine Figur nach f3 |
| `castles` | Der letzte Zug ist eine Rochade |
| `opensLine d1 h5` | Erst durch den letzten Zug greift d1 bis h5 |

Andere Stellungen mit `@`:

- `forks f7 d8 h8 @ -- Nxf7`: nach dem Kurszug setzt Schwarz aus (`--`), dann spielt Weiß Nxf7.
- `attacks c6 e5 @ Nc6`: nach dem Kurszug und der Antwort Nc6.
- `attacks d5 c4 @vor`: **vor** dem Kurszug.
- `threatens Nxe4 @vor`: Schwarz drohte vor dem Kurszug Nxe4.

Bei **XC** ist die Grundlage die Stellung nach dem Fehler: `XC Nxe5: attacks g5 e5 @ Qg5`.

## Beispiel

```text
## Nf6 | Ng5
S: Springer und Läufer greifen jetzt zusammen f7 an. Diesen Bauern deckt nur der König.
M: f7 ist am Anfang der schwächste Punkt von Schwarz. Es droht Nxf7, dann greift dein Springer Dame und Turm gleichzeitig an. Das nennt man eine Gabel. Schwarz sollte mit d5 antworten, um deinen Läufer zu blockieren.
P: f3g5 g5f7 c4f7
F: f7
C: attacks g5 f7; attacks c4 f7; defends e8 f7; threatens Nxf7; forks f7 d8 h8 @ -- Nxf7; attacks d5 c4 @ d5
```

## Prüfen

Nach jedem Paket: `npx tsx scripts/course-check.ts --datei=content/<kapitel>/<nr>.txt`. Das Skript prüft Länge,
Pfeile, alle Aussagen und ob Züge und Figuren aus dem Text am Brett überhaupt möglich sind. Meldet es einen
Fehler, ist fast immer der Text falsch, nicht das Skript. Ändere dann die Aussage **und** den Satz dazu.
Danach jeden Text noch einmal am Brett aus dem Kursblatt gegenlesen.
