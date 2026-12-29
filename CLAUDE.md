# Chessio

Eröffnungstrainer fürs iPhone, Italienische Partie für Weiß. Der verbindliche Plan steht in
[CHESSIO_BAUPLAN.md](CHESSIO_BAUPLAN.md). Lies ihn ganz, bevor du etwas änderst. Eigene Entscheidungen
stehen in [ENTSCHEIDUNGEN.md](ENTSCHEIDUNGEN.md). Der Abschnitt „Lernweg (Version 2)“ dort ersetzt Teile des Plans. Bedienung und
Entwicklung stehen in [README.md](README.md).

## Arbeitsregeln (Abschnitt 0 des Plans)

1. Diese Datei verweist auf den Bauplan und enthält die Arbeitsregeln.
2. Etappen aus Abschnitt 13 der Reihe nach bauen. Fertig ist eine Etappe erst, wenn alle Abnahmepunkte
   erfüllt sind und `npm run check` grün ist. Danach committen und weitermachen.
3. Version 1 ist erst fertig, wenn alle Etappen fertig sind. Keine Platzhalter, keine „kommt später“-Knöpfe,
   keine Beispieldaten im fertigen Stand.
4. **Keine Daten erfinden.** Häufigkeiten kommen aus Lichess, Bewertungen aus Stockfish. Fehlt eine Quelle:
   stoppen und fragen.
5. Lässt der Plan etwas offen: einfachste passende Lösung nehmen und in `ENTSCHEIDUNGEN.md` notieren. Nur
   fragen, wenn sich am Verhalten der App etwas Wesentliches ändert.
6. Keine Inhalte, Texte oder Grafiken von Chessreps, Chessable oder chess.com übernehmen.
7. Vor dem Anlegen eines öffentlichen Repos und vor dem ersten Deployment fragen.
8. Bei jedem Paket die aktuelle Doku prüfen, statt die API aus dem Gedächtnis zu verwenden.

Der `LICHESS_TOKEN` steht nur in `.env.local`. Er darf nie ins Repo, in den Build oder in eine Ausgabe.

## Befehle

| Befehl | Zweck |
|---|---|
| `npm run dev` | App lokal starten |
| `npm run check` | Typen, Lint, Logik-Tests, Kursprüfung |
| `npm run test:e2e` | Bedienungstests (Playwright, iPhone 14) |
| `npm run data:fetch` | Lichess-Daten und Bewertungen nach `data/` holen, setzt nach Abbruch fort |
| `npm run course:build` | `src/course.json`, `data/auswahl.json` und `data/bericht.md` bauen |
| `npm run course:check` | Kurs prüfen |

## Aufbau

- `src/core` ist reine Logik ohne DOM und importiert nichts aus `src/ui`.
- `content/` wird von Hand gepflegt, `src/course.json` ist erzeugt. Nie direkt ändern.
- Alles hängt an `side`, nie an fest eingebautem Weiß.
- Farben, Abstände und Radien stehen nur in `src/ui/theme.css`.
