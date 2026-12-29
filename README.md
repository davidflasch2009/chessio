# Chessio

Ein Eröffnungstrainer fürs iPhone. Er bringt dir die Italienische Partie mit Weiß bei
(1.e4 e5 2.Nf3 Nc6 3.Bc4). Die App läuft im Browser, lässt sich auf den Home-Bildschirm legen und
funktioniert danach auch ohne Internet. Dein Fortschritt bleibt auf deinem Gerät.

## Bedienung

**Auf den Home-Bildschirm legen:** Seite in Safari öffnen, „Teilen“ antippen, „Zum Home-Bildschirm“ wählen.

Unten gibt es drei Bereiche:

- **Lernen:** Das große Feld startet immer die nächste Lektion. Darunter siehst du deinen ganzen Weg, das Wichtigste zuerst. Jede Lektion hat höchstens drei neue Züge. Erst zeigt dir ein Pfeil den Zug, dann spielst du dieselben Züge allein. Was nicht geklappt hat, kommt am Ende noch einmal.
- **Üben:** „Wiederholen“ bringt Züge genau dann wieder, wenn du sie sonst vergessen würdest. „Gemischt“ spielt alles durcheinander, so häufig wie in echten Partien.
- **Spielen:** Eine ganze Partie gegen den Bot mit Auswertung, eine Partie ab einer gelernten Stellung oder deine eigenen Partien.

Gut zu wissen:

- **Farben:** Grün ✓ ist der Kurszug. Blau ★ ist auch gut, aber nicht der Kurszug. Rot ✕ ist schwächer. Dann siehst du, wie der Gegner das bestraft, und versuchst es noch einmal.
- **Hilfe** zeigt zuerst die Figur, dann den Zug. **Warum?** erklärt einen Zug genauer.
- **Meine Partien** vergleicht deine Partien von chess.com mit dem Kurs. Klappt der Abruf nicht, kannst du sie als PGN einfügen.
- **Stimmt nicht** merkt sich eine falsche Erklärung. In den Einstellungen kannst du alle Meldungen kopieren und Claude Code geben.
- **Backup:** In den Einstellungen als Datei sichern und wieder einspielen. Mach das ab und zu, denn der Fortschritt liegt nur auf deinem Gerät.

## Entwicklung

Du brauchst Node 24 oder neuer.

```bash
npm install
npm run dev          # App lokal starten
npm run check        # Typen, Lint, Tests und Kursprüfung
npx playwright install webkit
npm run test:e2e     # Bedienungstests mit iPhone-14-Profil
npm run build        # fertige App nach dist/
```

| Ordner | Inhalt |
|---|---|
| `content/` | Kapitel, Erklärungen und Pläne, von Hand gepflegt |
| `data/` | Rohdaten von Lichess, Bewertungen von Stockfish, Bericht |
| `scripts/` | Daten holen, Kurs bauen, Kurs prüfen |
| `src/core/` | Logik ohne Oberfläche: Kurs, Bewertung, Lernen, Bot, Import |
| `src/engine/`, `src/storage/`, `src/ui/` | Stockfish im Worker, IndexedDB und Backup, Bildschirme |
| `public/engine/` | Stockfish-Dateien |

**Aussehen ändern:** Alle Farben, Abstände und Radien stehen in `src/ui/theme.css`, die Figuren in `src/ui/pieces/`.

**Veröffentlichen:** Jeder Push auf `main` läuft durch GitHub Actions. Sind alle Prüfungen grün, geht die App auf GitHub Pages online.

## Kurs erweitern

1. **Token:** Einen kostenlosen Lichess-Token ohne Berechtigungen in `.env.local` eintragen, siehe `.env.example`.
2. **Varianten:** In `content/chapters.ts` ein Kapitel oder eine feste Zugfolge ergänzen. Grenzwerte stehen in `scripts/config.ts`.
3. **Daten:** `npm run data:fetch` holt fehlende Stellungen. Das dauert, ein Abbruch schadet nicht.
4. **Züge prüfen:** Die Auswahl steht in `data/auswahl.json`. Ein anderer erlaubter Zug lässt sich in `content/auswahl.ts` festlegen.
5. **Erklärungen:** `npx tsx scripts/kursblatt.ts <kapitel> offen` zeigt geprüfte Tatsachen zu Stellungen ohne Text. Wie man sie schreibt, steht in `content/ANLEITUNG.md`.
6. **Bauen und prüfen:** `npm run course:build`, dann `npm run check`.

Ändert sich der Zug einer Stellung, setzt die App nur diese eine Karte zurück.

## Lizenz

GPL-3.0-or-later, siehe [LICENSE](LICENSE). Chessio enthält [Stockfish.js](https://github.com/nmrugg/stockfish.js)
und [Chessground](https://github.com/lichess-org/chessground), beide GPL-3.0. Die Figuren
sind aus dem Satz „Merida“ von Armando Hernandez Marroquin (GPL-2.0-or-later), ohne Verlauf. Die Zughäufigkeiten stammen aus der
offenen Datenbank von [Lichess](https://lichess.org).
