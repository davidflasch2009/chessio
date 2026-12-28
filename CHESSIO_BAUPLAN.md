# Chessio – Bauplan für Claude Code

Du baust **Chessio**, einen Eröffnungstrainer fürs iPhone. Dieser Plan ist verbindlich. Lies ihn ganz, bevor du anfängst.

## 0. Arbeitsregeln

1. Lege zuerst eine `CLAUDE.md` an, die auf diese Datei verweist und die Regeln aus Abschnitt 0 enthält.
2. Baue die Etappen aus Abschnitt 13 der Reihe nach. Eine Etappe ist erst fertig, wenn alle ihre Abnahmepunkte erfüllt sind und `npm run check` grün ist. Danach committen und direkt weitermachen.
3. Version 1 ist erst fertig, wenn **alle** Etappen fertig sind. Keine Platzhalter, keine „kommt später“-Knöpfe, keine Beispieldaten im fertigen Stand.
4. **Erfinde keine Daten.** Häufigkeiten kommen aus Lichess, Bewertungen aus Stockfish. Fehlt eine Quelle, stopp und frag.
5. Wenn der Plan etwas offen lässt, nimm die einfachste passende Lösung und notiere sie in `ENTSCHEIDUNGEN.md`. Frag nur, wenn die Entscheidung am Verhalten der App etwas Wesentliches ändert.
6. Keine Inhalte, Texte oder Grafiken von Chessreps, Chessable oder chess.com übernehmen.
7. Frag vor dem Anlegen eines öffentlichen Repos und vor dem ersten Deployment.
8. Prüfe bei jedem Paket die aktuelle Doku, statt die API (Application Programming Interface) aus dem Gedächtnis zu verwenden.

**Das braucht David vor Etappe 1:** einen kostenlosen Lichess-Token von https://lichess.org/account/oauth/token, ohne Berechtigungen (Scopes). Er kommt als `LICHESS_TOKEN=...` in `.env.local`. Diese Datei steht in `.gitignore`. Der Token darf nie ins Repo, in den Build oder in eine Log-Ausgabe.

## 1. Ziel

- **Nutzer:** nur David. Anfänger, rund 320 Elo auf chess.com, mag aggressives Schach.
- **Gerät:** iPhone 14 im Hochformat, als Home-Bildschirm-App. Läuft auch am Laptop.
- **Lernziel:** Varianten auswendig können, jeden Zug verstehen, mehr echte Partien gewinnen.
- **Inhalt Version 1:** Italienische Partie für Weiß (1.e4 e5 2.Nf3 Nc6 3.Bc4).
- **Sprache:** Deutsch, per Du, kurze einfache Sätze. Zugnotation Englisch wie auf chess.com (N, B, R, Q, K).

**Nicht in Version 1:** Repertoire für Schwarz, Login, Server, Statistik-Dashboards, ausgearbeitetes Design. Partien ohne 1...e5 oder ohne 2...Nc6 sind kein Italienisch und gehören nicht in den Kurs.

## 2. Technik

| Zweck | Wahl |
|---|---|
| Build | Vite, TypeScript mit `strict`, **kein React** oder anderes UI-Framework |
| Regeln, FEN, PGN | `chess.js` |
| Brett | `@lichess-org/chessground` (nicht das alte Paket `chessground`) |
| Engine | npm-Paket `stockfish`, Build **`lite-single`** (JS und WASM, zusammen knapp 2 MB) |
| Wiederholung | `ts-fsrs` |
| Speicher | IndexedDB über `idb` |
| PWA (Progressive Web App) | `vite-plugin-pwa` |
| Tests | `vitest` und `@playwright/test` (iPhone-14-Profil, WebKit) |
| Hosting | GitHub Pages über GitHub Actions |

Wichtig dabei:

- **Engine:** Nur der `lite-single`-Build. Die Varianten mit mehreren Threads brauchen spezielle Header, die GitHub Pages nicht setzt. JS- und WASM-Datei liegen im selben Ordner unter `public/engine/` und laufen in einem Web Worker.
- **Lizenz:** `stockfish` und `@lichess-org/chessground` stehen unter GPL-3.0. Das Repo bekommt deshalb eine passende `LICENSE` (GPL-3.0) und in der App unter „Info“ Lizenzhinweise mit Link zum Quellcode.
- **GitHub Pages:** `base` in Vite auf den Repo-Namen setzen. Hash-Routing verwenden, damit Neuladen keinen 404-Fehler erzeugt.
- **Offline:** App, Kursdaten und Engine müssen im Precache liegen. `maximumFileSizeToCacheInBytes` auf mindestens 5 MB setzen.
- **iPhone:** `apple-touch-icon`, `viewport-fit=cover`, Safe Areas beachten, kein Scrollen oder Zoomen beim Ziehen von Figuren.

### Ordner

```text
content/          Kapitel, Erklärungen, Pläne (von Hand gepflegt)
data/             Rohdaten von Lichess (Cache, committet)
scripts/          Daten holen, Kurs bauen, Kurs prüfen
src/core/         reine Logik ohne DOM: Kurs, Bewertung, Lernen, Bot, Import
src/engine/       Stockfish-Anbindung
src/storage/      IndexedDB, Backup
src/ui/           Bildschirme und Brett
public/engine/    Stockfish-Dateien
tests/
```

`src/core` darf nichts aus `src/ui` importieren und muss vollständig mit `vitest` testbar sein.

## 3. Kursdaten

### 3.1 Daten von Lichess holen: `npm run data:fetch`

```text
GET https://explorer.lichess.org/lichess
    ?variant=standard&speeds=blitz,rapid&ratings=0,1000,1200
    &moves=30&topGames=0&recentGames=0&fen=<FEN>
Authorization: Bearer <LICHESS_TOKEN>
```

- Seit 2026 antwortet der Explorer ohne Token mit 401. Prüfe die Parameter gegen https://lichess.org/api, bevor du das Skript schreibst.
- Anfragen **nacheinander**, höchstens 15 pro Minute. Bei 429 mindestens 60 Sekunden warten.
- Jede Antwort in `data/` zwischenspeichern. Ein Neustart macht dort weiter, wo er aufgehört hat.
- Die App selbst fragt den Explorer nie ab.

### 3.2 Welche Züge in den Kurs kommen

**Weiß:** pro Stellung und Kapitel genau **ein** Kurszug.

**Schwarz:** Ein Zug kommt hinein, wenn beides gilt:

1. Er wird in dieser Stellung in mindestens **2 %** der Partien gespielt.
2. Bis einschließlich Zug 5 reicht das. Ab Zug 6 muss die ganze Zugfolge zusätzlich in mindestens **0,5 %** der Partien vorkommen, die nach 3.Bc4 entstehen (Schwarz-Anteile entlang des Wegs multiplizieren, Weiß spielt immer den Kurszug).

Ab Zug 6 braucht eine Stellung außerdem mindestens 100 Partien, sonst endet die Variante dort. Regel 2 verhindert, dass der Kurs in tausende fast nie gespielte Varianten zerfällt. Die Grenzwerte stehen als Konstanten an einer Stelle.

**Ende einer Variante:** spätestens nach Zug 10 von Weiß. Früher, wenn Weiß laut Stockfish mindestens +300 Centipawns hat und die Stellung ruhig ist (kein Schach, kein laufender Schlagabtausch), oder bei Matt. Eine Variante endet immer nach einem weißen Zug.

**Zugumstellungen:** Stellungen werden über die ersten vier FEN-Felder erkannt. Dieselbe Stellung hat im selben Kapitel immer denselben Kurszug, dieselbe Erklärung und denselben Lernstand.

### 3.3 Festgelegte Hauptzüge

Diese Zugfolgen sind Vorgabe und wurden mit Stockfish 19 lite (Tiefe 17) geprüft. Alles dazwischen und dahinter ergänzt du nach 3.4.

**Kapitel 1: Fried Liver und 4.Ng5** (nach 3...Nf6)

```text
Fried Liver:   4.Ng5 d5 5.exd5 Nxd5 6.Nxf7 Kxf7 7.Qf3+
   7...Ke6     8.Nc3  Ncb4 9.O-O c6 10.d4
               8...   Nce7 9.d4  c6 10.dxe5        (nicht 10.Bg5, das ist deutlich schwächer)
   7...Ke8     8.Bxd5
   7...Kg8     8.Bxd5+ Qxd5 9.Qxd5+                (führt zum Matt)
   7...Qf6     8.Bxd5+
5...Na5        6.Bb5+ c6 7.dxc6 bxc6 8.Bd3
               6...Bd7 7.Qe2
5...Nd4        6.c3 b5 7.Bf1
5...b5         6.Bf1
4...Bc5        5.Bxf7+ Ke7 6.Bb3                   (Traxler: 5.Nxf7 geht auch, wird aber wild und riskant)
4...Nxe4       5.Bxf7+ Ke7 6.d4
4...h6         5.Nxf7
4...d6         5.Nxf7
```

**Kapitel 2: Ruhiger Aufbau** (c3, d3, Rochade)

```text
3...Bc5        4.c3 Nf6 5.d3 d6 6.O-O O-O 7.Re1 a6 8.Bb3 Ba7 9.h3
3...h6         4.c3 Nf6 5.d3 Bc5 6.O-O
3...Be7        4.c3 Nf6 5.d3 O-O 6.O-O
3...d6         4.c3 Nf6 5.Ng5                      (hier ist Ng5 klar besser als d3)
```

**Kapitel 3: Seltene dritte Züge**

```text
3...Nd4        4.Nxd4 exd4 5.O-O                   (NICHT 4.Nxe5, das ist die Falle)
3...f5         4.d3 Nf6 5.O-O
weitere        alles, was die 2-%-Regel ergibt
```

**Zusatzkapitel** (eigene Varianten, eigener Lernstand)

```text
Z1 Evans Gambit      3...Bc5 4.b4 Bxb4 5.c3 Ba5 6.d4
Z2 Offenes Zentrum   3...Nf6 4.d4 exd4 5.O-O
Z3 Schnelles d4      3...Bc5 4.c3 Nf6 5.d4
```

Zusatzkapitel sind anfangs gesperrt und öffnen sich, wenn in Kapitel 1 und 2 je 80 % der Einheiten geschafft sind. Ein Tipp auf „Trotzdem öffnen“ entsperrt sie sofort.

### 3.4 Fehlende Weiß-Züge wählen

1. Stockfish `lite-single`, Tiefe 20, MultiPV 4.
2. Kandidaten sind alle Züge, die höchstens **4 Prozentpunkte** Gewinnchance schlechter als der beste sind (Formel in 4.1).
3. Bevorzuge in dieser Reihenfolge: forcierte Taktik oder Materialgewinn, Aufbau passend zum Kapitel, natürliche Entwicklung mit einer leicht erklärbaren Idee.
4. Jede Auswahl kommt mit Bewertung in `data/auswahl.json`.

Vorgegebene Züge aus 3.3 dürfen bis zu 8 Prozentpunkte unter dem besten Zug liegen, weil das ruhige System absichtlich einfach gehalten ist. Zusatzkapitel ebenso, dort steht im Kapiteltext ehrlich dabei, dass ein Gambit objektiv nicht der stärkste Weg ist. Ist ein vorgegebener Zug schlechter, melde ihn und ändere ihn nicht still.

### 3.5 Datenformat

```ts
interface Course { id: string; side: 'white' | 'black'; startMoves: string[]; chapters: Chapter[] }
interface Chapter { id: string; title: string; intro: string; bonus: boolean; units: Unit[]; nodes: Record<PosKey, CourseNode> }
interface CourseNode {
  key: PosKey                       // erste vier FEN-Felder
  move?: CourseMove                 // nur wenn die eigene Seite dran ist
  replies?: { san: string; share: number; games: number }[]   // Züge des Gegners
}
interface CourseMove {
  san: string; uci: string
  short: string                     // 1–2 Sätze, höchstens 160 Zeichen
  more: string                      // 2–5 Sätze hinter „Mehr“
  arrows: { from: string; to: string }[]
  squares: string[]
  claims: Claim[]                   // prüfbare Aussagen, siehe 3.6
  mistakes?: { san: string; text: string }[]   // typische Fehler mit eigenem Text
}
interface Unit { id: string; title: string; moves: string[]; plan: Plan; reach: number }
interface Plan { text: string; arrows: { from: string; to: string }[] }
```

Alles hängt an `side`, nicht an fest eingebautem Weiß. So passt später ein Repertoire für Schwarz dazu. Ein Test baut dafür einen winzigen Schwarz-Kurs und spielt ihn durch.

### 3.6 Erklärungen

Du schreibst sie selbst und speicherst sie in `content/`. Für jeden Kurszug:

- **`short`** beantwortet: Was macht der Zug und warum jetzt?
- **`more`** nennt die Idee dahinter, was droht und was Schwarz meistens will.
- Fachwörter beim ersten Vorkommen kurz erklären.
- Pfeile zeigen genau das, was im Text steht.

Erklärungen von KI (Künstliche Intelligenz) zu Schach sind oft überzeugend, aber falsch. Deshalb:

- Jede konkrete Aussage im Text bekommt einen Eintrag in `claims`. Mögliche Arten: `attacks`, `defends`, `pins`, `forks`, `check`, `mate`, `winsMaterial`, `threatens`, `develops`, `castles`, `opensLine`.
- Ein Skript prüft sie am Brett, `winsMaterial` und `threatens` mit Stockfish.
- Lass allgemeine Behauptungen weg, die sich nicht prüfen lassen, zum Beispiel „Großmeister lieben diesen Zug“.
- Schreib in Paketen von höchstens 20 Zügen und prüfe jedes Paket sofort.

**Beispiel (4.Ng5):**

> short: „Springer und Läufer greifen jetzt zusammen f7 an. Diesen Bauern deckt nur der König.“
> more: „f7 ist am Anfang der schwächste Punkt von Schwarz. Droht jetzt Nxf7, greift dein Springer Dame und Turm gleichzeitig an. Schwarz sollte mit d5 antworten, um deinen Läufer zu blockieren.“
> claims: Ng5 greift f7 an, Bc4 greift f7 an, Nxf7 gabelt d8 und h8

### 3.7 Prüfung: `npm run course:check`

Bricht mit Fehler ab, wenn:

- ein Zug illegal ist oder eine Stellung zwei verschiedene Kurszüge hat
- ein schwarzer Zug fehlt, der nach 3.2 hineingehört
- ein weißer Zug die Grenze aus 3.4 überschreitet
- Erklärung, Pfeil oder Plan fehlt, oder `short` zu lang ist
- eine Aussage in `claims` nicht stimmt
- ein Knoten von keiner Einheit erreicht wird

Zusätzlich schreibt das Skript `data/bericht.md`: Einheiten pro Kapitel, abgedeckter Anteil der Partien nach 3.Bc4 bei Zug 4, 6, 8 und 10, auffällige Züge.

## 4. Zugbewertung

### 4.1 Farben

Gewinnchance aus Centipawns, immer aus Sicht des Spielers:

```text
win = 50 + 50 * (2 / (1 + exp(-0.00368208 * cp)) - 1)
```

Matt zählt als 100 oder 0. Verlust = `win(bester Zug) - win(gespielter Zug)`.

| Farbe | Bedingung |
|---|---|
| **Grün** | Der Zug ist der Kurszug. Keine Engine nötig, Reaktion sofort. |
| **Blau** | Nicht der Kurszug, aber Verlust höchstens 6 Prozentpunkte |
| **Rot** | alles andere |

- Bewerte beide Züge in derselben Suche oder mit gleicher Tiefe: Tiefe 16, höchstens 1,5 Sekunden.
- Während gerechnet wird, steht „Prüfe …“ da und das Brett ist gesperrt. Nie erst Rot zeigen und dann auf Blau wechseln.
- Ergebnisse pro Stellung und Zug zwischenspeichern.
- Fällt die Engine aus: „Nicht der Kurszug“ in neutralem Grau und Zurück-Knopf. Nie raten.
- Farben immer mit Symbol und Text zeigen (Haken, Stern, Kreuz), nicht nur als Farbe.

### 4.2 Nach Grün

Feld kurz grün, Erklärung sichtbar. Nach etwa 600 ms antwortet der Gegner. In der Einstellung „Selbst weiter“ wartet die App auf einen Tipp.

### 4.3 Nach Blau

Feld blau, Text „Guter Zug, aber nicht der aus deinem Kurs“ mit einem Satz, was der Kurszug stattdessen macht. Knopf „Zurück“. Dann spielt David den Kurszug. Blau gilt nicht als Fehler.

### 4.4 Nach Rot

Genau dieser Ablauf:

1. Feld rot, der Zug bleibt am Brett stehen.
2. Der Gegner spielt nach etwa 700 ms seine beste Antwort als **Bestrafung**. Führt sie erst nach mehreren Zügen zum Erfolg, zeigt „Zeig mir mehr“ bis zu 4 weitere Halbzüge.
3. Die Erklärung sagt, was gerade passiert ist, mit Pfeil.
4. Knopf **„Zurück“** nimmt Bestrafung und falschen Zug zurück. Bis dahin kann David keinen anderen Zug machen.
5. David versucht es neu. Der Kurszug wird **nicht** verraten.

**Text für die Bestrafung**, in dieser Reihenfolge:

1. Eigener Text aus `mistakes`, falls vorhanden. Pflicht für die 3 häufigsten falschen Weiß-Züge pro Stellung laut Lichess, soweit sie Rot sind.
2. Sonst ein Baustein-Text aus geprüften Tatsachen: erlaubt Matt in N, verliert Figur X auf Feld Y, Gabel auf X und Y, verliert einen Bauern, übersieht, dass Weiß selbst gewinnen konnte.
3. Trifft nichts davon zu, ehrlich bleiben: „Das verliert nichts sofort, aber Schwarz steht danach besser als nötig.“

Keine Live-Abfrage einer KI und keine erfundenen Begründungen.

## 5. Hinweis-Knopf

- **1. Tipp:** nur die Figur hervorheben, die ziehen soll.
- **2. Tipp:** zusätzlich der Zug als Pfeil.
- Nach jedem gespielten oder zurückgenommenen Zug beginnt er wieder bei Stufe 1.
- Verfügbar in Einheit (Teil B), Wiederholen und Gemischt. **Nicht** in der Testpartie.
- Ein Hinweis ist kein Fehler, die Stellung kommt aber früher wieder.

## 6. Modi

### 6.1 Einheit

Eine Einheit ist eine Variante.

- **Teil A, Lernen:** Erklärung und Pfeil zeigen den Zug, David spielt ihn nach. Bereits gelernte Stellungen am Anfang laufen automatisch und schnell durch.
- **Teil B, Selbst spielen:** dieselbe Variante ohne Pfeil und ohne Vorab-Erklärung, mit Farben und Hinweis-Knopf. Die Erklärung kommt nach dem richtigen Zug.
- **Ende:** kurzer Plan mit Pfeilen, dann „Nächste Einheit“, „Nochmal“, „Gegen Bot weiterspielen“ und „Fertig“.
- **Geschafft:** Teil B einmal ohne Rot und ohne Hinweis. Blau ist erlaubt. Sonst startet „Nochmal“ direkt mit Teil B.
- Reihenfolge nach `reach`, die häufigsten Varianten zuerst.

### 6.2 Wiederholen

Zeigt fällige Stellungen einzeln. Der Weg dorthin läuft kurz ab, dann ist David dran. Läuft endlos, bis nichts mehr fällig ist oder er aufhört.

### 6.3 Gemischt

Beginnt nach 3.Bc4. Schwarz wählt zufällig, **gewichtet nach den echten Lichess-Anteilen**, aus den bereits gelernten Kapiteln. Farben und Hinweis wie in Teil B. Am Ende der Variante kommt direkt die nächste.

### 6.4 Gegen Bot weiterspielen

Ab der Endstellung einer Variante bis zum Partieende. Zurücknehmen ist erlaubt.

### 6.5 Testpartie

- Ganze Partie ab Zug 1 mit Weiß gegen den Bot, der bis zum Ende der Kursdaten Italienisch zulässt (1...e5, 2...Nc6).
- Keine Farben, keine Hinweise, kein Zurücknehmen, keine Bewertungsanzeige. Aufgeben ist möglich.
- Spielt David vor 3.Bc4 etwas anderes, geht die Partie normal weiter und wird als Abweichung gewertet.
- **Auswertung danach:**
  - bis zu welchem Zug er im Kurs war, und wer zuerst abgewichen ist
  - richtiger Kurszug mit Erklärung, falls David abgewichen ist
  - die höchstens 3 gröbsten Fehler (Verlust ab 15 Prozentpunkten), jeweils mit besserem Zug und zum Durchklicken
  - Knopf „Diese Stellung üben“
- Eine Abweichung von David setzt die Stellung auf „bald wieder“. Richtig gespielte Kurszüge zählen als gekonnt.

### 6.6 Weiter-Knopf auf der Startseite

Ein großer Knopf nimmt immer das Wichtigste:

1. angefangene Einheit
2. fällige Wiederholungen, wenn mindestens 5 offen sind
3. nächste neue Einheit
4. restliche Wiederholungen
5. Gemischt

Man kann **jederzeit** aufhören. Jeder Zug wird sofort gespeichert, beim nächsten Öffnen geht es genau dort weiter.

## 7. Lernlogik

`ts-fsrs`, eine Karte pro Kapitel und Stellung, Zielwert 90 % Behalten.

| Ergebnis beim ersten Versuch | Bewertung |
|---|---|
| Grün ohne Hinweis | Good |
| Grün mit Hinweis (Stufe 1 oder 2) | Hard |
| Blau, danach Kurszug | Hard |
| Rot | Again |

- Pro Stellung und Durchgang zählt nur das erste Ergebnis. Rot bleibt Rot, auch wenn der nächste Versuch stimmt.
- Teil A erzeugt Karten, bewertet sie aber nicht.
- Mit Rot bewertete Stellungen kommen in derselben Sitzung noch einmal dran, frühestens nach 3 anderen Stellungen.

## 8. Bot

- **In der Eröffnung:** Züge aus den Lichess-Daten, gewichtet nach Häufigkeit.
- **Danach:** Stockfish mit MultiPV. `UCI_LimitStrength` reicht nicht so weit herunter, darum eine eigene Abschwächung:

| Stufe | Tiefe | Auswahl |
|---|---|---|
| Leicht (Standard) | 4 | aus den besten 8 Zügen, breit gestreut, dazu 12 % Chance auf einen zufälligen legalen Zug |
| Mittel | 8 | aus den besten 5, mäßig gestreut, 4 % Zufall |
| Schwer | 12 | aus den besten 3, eng gestreut, kein Zufall |

- Auswahl per Softmax über den Verlust in Prozentpunkten. Werte als Konstanten.
- Der Zufallszug lässt nie ein eigenes Matt in 1 aus und schlägt gerade hängende Figuren meistens zurück, damit es menschlich wirkt.
- Antwort nach 0,5 bis 1,5 Sekunden. Die Stufe ist vor jeder Partie wählbar und wird gemerkt.

## 9. Import von chess.com

- David gibt seinen Benutzernamen einmal in den Einstellungen ein. Nicht fest einbauen.
- Zuerst `https://api.chess.com/pub/player/<name>/games/archives`, dann die letzten 3 Monatsarchive. Kein Schlüssel nötig.
- Anfragen **strikt nacheinander**. Bei Fehlern oder 429 mit wachsender Pause bis zu 3 Versuche. Browser melden abgelehnte Anfragen manchmal nur als CORS-Fehler (Cross-Origin Resource Sharing), darum genauso behandeln.
- **Ausweg:** Textfeld zum Einfügen einer oder mehrerer Partien als PGN (Portable Game Notation). Es muss auch funktionieren, wenn die Schnittstelle ganz ausfällt.
- Nur Standardschach. Doppelte Partien überspringen.

**Anzeige:** Partien mit Weiß, die Italienisch wurden, neueste zuerst:

- bis zu welchem Zug im Kurs, wer abgewichen ist, richtiger Zug mit Erklärung, „Stellung üben“
- War der eigene Zug laut Engine gut, steht er als Blau da und nicht als Fehler.
- Oben eine Zusammenfassung: häufigste Abweichung und Zahl der Partien, die gar nicht Italienisch wurden.

Eine Abweichung von David setzt die passende Karte auf „bald wieder“, pro Partie nur einmal.

## 10. „Stimmt nicht“-Knopf

An jeder Erklärung, klein. Öffnet ein optionales Textfeld und speichert Stellung, Zug, angezeigten Text, Notiz und Datum. In den Einstellungen gibt es die Liste mit „Als Text kopieren“ und „Teilen“, so aufbereitet, dass man sie direkt Claude Code geben kann.

## 11. Speicher und Backup

- Alles in IndexedDB, mit Versionsnummer und Migrationen. Beim ersten Start `navigator.storage.persist()` anfragen.
- **Export:** eine JSON-Datei `chessio-backup-JJJJ-MM-TT.json` mit Fortschritt, Karten, Einstellungen, Meldungen und Partien. Am iPhone über das Teilen-Menü.
- **Import:** Datei prüfen, Zusammenfassung zeigen, nach Bestätigung ersetzen. Bei einer kaputten Datei bleibt der alte Stand unverändert.
- Nach 14 Tagen ohne Export ein dezenter Hinweis auf der Startseite.
- Ändert ein Kurs-Update den Zug einer Stellung, wird nur diese Karte zurückgesetzt.

## 12. Bildschirme

| Bildschirm | Inhalt |
|---|---|
| Start | Weiter-Knopf, fällige Wiederholungen, Gemischt, Testpartie, Fortschritt pro Kapitel |
| Kapitel | Einleitung, Einheiten mit Status (neu, angefangen, geschafft) |
| Training | Brett in voller Breite, darunter Status, Erklärung mit „Mehr“, Knöpfe „Zurück“ und „Hinweis“ |
| Partie | Brett, Zugliste, Aufgeben |
| Auswertung | siehe 6.5 |
| Meine Partien | siehe 9 |
| Einstellungen | Benutzername, Bot-Stufe, „Selbst weiter“, Ton, Backup, Meldungen, Info |

- Schlicht und neutral, hell und dunkel nach Systemeinstellung. Alle Farben, Abstände und Radien als CSS-Variablen in **einer** Datei, denn das Design macht David danach selbst.
- Figuren ziehen **und** antippen (Figur, dann Zielfeld). Bauernumwandlung mit Auswahl.
- Tippflächen mindestens 44 × 44 px. Knöpfe unten, mit dem Daumen erreichbar.
- Brett und wichtige Knöpfe ohne Scrollen sichtbar. Lange Erklärungen scrollen nur im Textbereich.
- Das Brett verrutscht nie, wenn sich Texte ändern.

## 13. Etappen

**Etappe 1 – Grundgerüst und Daten**
- [ ] Projekt, `npm run check` (Typen, Lint, Tests, Kursprüfung), GitHub-Actions-Datei
- [ ] `data:fetch` läuft, setzt nach Abbruch fort, Daten sind im Repo
- [ ] Kursbaum nach 3.2 bis 3.4 gebaut, `data/bericht.md` vorhanden
- [ ] **Stopp:** Zeig David die Zahl der Einheiten und den Bericht. Bei mehr als 150 Einheiten im Hauptkurs schlag eine höhere Grenze vor. Danach weiter.

**Etappe 2 – Brett, Engine, Bewertung**
- [ ] Züge per Ziehen und Tippen, Engine im Worker
- [ ] Grün, Blau, Rot inklusive Bestrafung, Zurück und Hinweis genau nach 4 und 5

**Etappe 3 – Inhalte**
- [ ] Alle Erklärungen, Fehlertexte, Pläne, Kapiteltexte, auch die Zusatzkapitel
- [ ] `course:check` ohne Fehler

**Etappe 4 – Training**
- [ ] Einheit, Wiederholen, Gemischt, Weiter-Knopf, Speichern nach jedem Zug

**Etappe 5 – Bot und Testpartie**
- [ ] drei Stufen, Weiterspielen, Testpartie mit Auswertung

**Etappe 6 – Import, Meldungen, Backup**
- [ ] chess.com-Import und PGN-Einfügen, „Stimmt nicht“, Export und Import

**Etappe 7 – PWA und Abschluss**
- [ ] installierbar, offline nutzbar, Update-Hinweis bei neuer Version
- [ ] alle Tests aus Abschnitt 14 grün, danach Deployment
- [ ] `README.md` mit Bedienung, Entwicklung und Kurs-Erweiterung

## 14. Tests, die auf jeden Fall dabei sein müssen

**Logik**
- [ ] Jede Einheit lässt sich mit den Kurszügen vollständig durchspielen.
- [ ] Nach 3...Nf6 4.Ng5 Bc5 ist 5.Bxf7+ Grün. 5.Nxf7 ist nie Grün.
- [ ] Nach 3...Nd4 ist 4.Nxd4 Grün. 4.Nxe5 ist Rot und die Bestrafung ist 4...Qg5.
- [ ] Nach 4.Ng5 d5 5.exd5 Nxd5 ist 6.Nxf7 Grün und 6.d4 Blau. Ergibt die Engine etwas anderes, melde es, statt den Test anzupassen.
- [ ] Zwei Zugfolgen zur selben Stellung teilen sich eine Karte.
- [ ] Rot und danach Grün ergibt „Again“. Hinweis und danach Grün ergibt „Hard“.
- [ ] Gemischt: Bei 10.000 Ziehungen liegen die Anteile höchstens 2 Prozentpunkte neben den Daten.
- [ ] Export und Import ergeben denselben Stand. Eine kaputte Datei ändert nichts.
- [ ] Import mit 429, Netzwerkfehler, leerem Archiv und PGN-Text.

**Bedienung (Playwright, iPhone 14)**
- [ ] Einheit komplett: lernen, Rot, Bestrafung, Zurück, Hinweis 1, Hinweis 2, richtig, Ende
- [ ] Mitten in der Einheit neu laden: geht an derselben Stelle weiter
- [ ] Testpartie zeigt keinerlei Hilfe und liefert danach eine Auswertung
- [ ] Offline nach dem ersten Laden: Einheit, Bot und Testpartie funktionieren
- [ ] Nichts überlappt, kein seitliches Scrollen, hell und dunkel

**Von Hand durch David am iPhone:** zum Home-Bildschirm hinzufügen, Flugmodus an, eine Einheit und eine Testpartie spielen, Backup exportieren.

## 15. Fertig ist Version 1, wenn

- [ ] alle Etappen abgehakt sind und `npm run check` grün ist
- [ ] die App live und am iPhone installierbar ist
- [ ] im Code keine offenen TODOs und keine Platzhalter stehen
- [ ] ein Abschlussbericht vorliegt: Zahl der Einheiten, Abdeckung, eigene Entscheidungen, bekannte Schwächen
