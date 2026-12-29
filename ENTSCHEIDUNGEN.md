# Eigene Entscheidungen

Der Bauplan lässt manches offen. Hier steht, was ich gewählt habe und warum.

## Kursdaten

- **Zugumstellungen und Reichweite:** Führen mehrere Zugfolgen zur selben Stellung, zählt für die Mindestreichweite die Summe ihrer Anteile. So fällt nichts weg, was nach dem Plan hineingehört.
- **Tiefer als im Plan:** David wollte keine Obergrenze für Einheiten. Ab Zug 6 gilt darum 0,2 % statt 0,5 % Mindestreichweite. So geht der Kurs in deutlich mehr Partien einen Zug weiter.
- **Kleine Zusatzgrenze am Anfang:** Vor Zug 6 muss eine Zugfolge mindestens 0,1 % aller Partien erreichen. Der Plan kennt hier keine Grenze. Ohne sie kämen über 100 Stellungen dazu, die zusammen nur in rund 4 % der Partien vorkommen.
- **Einheiten bei Zugumstellungen:** Jede schwarze Antwort kommt in mindestens einer Einheit vor. Landet eine Variante in einer schon behandelten Stellung, folgt sie dort nur noch der häufigsten Fortsetzung. Sonst gäbe es viele fast gleiche Einheiten.
- **„Ruhige Stellung“:** Der Kurszug gibt kein Schach, und in den nächsten zwei Halbzügen der Stockfish-Variante gibt es keinen Schlagzug, keine Umwandlung und kein Schach. Dadurch endet eine Variante erst, wenn der Gewinn auch eingesammelt ist.
- **Vorgegebene Zugfolgen** laufen immer bis zu ihrem Ende durch, auch wenn Weiß schon vorher klar gewinnt.
- **Freie weiße Züge:** Das Skript wählt nach 3.4. Wo ein anderer erlaubter Zug lehrreicher ist, steht er in `content/auswahl.ts`. Alle Züge mit Bewertung stehen in `data/auswahl.json`.
- **Einheitliche Antworten:** Bei gleich starken Zügen nehme ich überall denselben einfachen Zug, zum Beispiel h3 gegen einen Springer oder Läufer auf g4 und das Zurückschlagen mit dem c-Bauern auf d4. So muss man sich weniger merken.
- **Zwei zusätzliche feste Zugfolgen im Kapitel Fried Liver:** 6...Qh4 7.Bxd5 Bg4 8.g3 und 5...Nd4 6.c3 b5 7.Bf1 Nxd5 8.cxd4 Qxg5 9.Bxb5+ Kd8 10.O-O. Beide sind selten, aber dort verliert fast jeder andere Zug sofort.
- **Kapitel „Schnelles d4“** enthält nach 4.c3 nur 4...Nf6. Die anderen vierten Züge stehen schon im Kapitel „Ruhiger Aufbau“, mit denselben Antworten. Sonst müsste man rund 30 Stellungen doppelt lernen.
- **Evans-Gambit, 7...dxc3:** Der Kurs spielt 8.Bxf7+ mit 9.Qd5+ und 10.Qxc5. Das ist laut Stockfish stärker als das bekannte 8.Qb3, kommt in echten Partien viel öfter vor und ist leichter zu merken.
- **Anfangszüge:** 1.e4, 2.Nf3 und 3.Bc4 haben eigene Erklärungen und eine gemeinsame Karte für alle Kapitel (`startNodes`). Sonst müsste man sie sechsmal wiederholen.
- **`known`, `best` und `line` im Kurs:** Zu jedem Kurszug speichert der Kurs die schon mit Tiefe 18 bis 20 berechneten Verluste häufiger Alternativen. Die App bewertet diese Züge sofort und ohne Engine. Alle anderen rechnet Stockfish live.
- **Abdeckung bei Zug 10:** Der Kurs endet mit dem 10. weißen Zug. Die Zeile „Zug 10“ im Bericht zählt darum bis zur neunten schwarzen Antwort.

## Lernweg (Version 2)

David fand Version 1 zu kompliziert: zu viel auf einmal, zu viele Menüs, schwer zu lesen. Dieser Abschnitt ersetzt
im Bauplan die Einheiten mit Teil A und B (6.1), den Weiter-Knopf (6.6) und die Aufteilung der Bildschirme (12).
Kursdaten, Bewertung und Lernkarten sind gleich geblieben.

- **Ein Weg statt Kapiteln und Einheiten:** `src/core/path.ts` zerlegt alle Kurszüge beim Bauen in Lektionen mit höchstens drei neuen Zügen. Jeder Zug kommt genau einmal vor, und alles, was er voraussetzt, war vorher dran. Einheiten gibt es nur noch in den Kursdaten, für Wege, Pläne und die Kursprüfung.
- **Reihenfolge:** Zuerst kommt gegen jeden dritten Zug von Schwarz das, was in mindestens 2 % aller Partien vorkommt, dann bis 0,6 %, dann der Rest, zuletzt die Zusätze. So ist man nach wenigen Lektionen auf jede Antwort vorbereitet.
- **Ablauf einer Lektion:** Zug zeigen und gleich nachspielen, danach dieselben Züge ohne Pfeile. Was falsch war oder Hilfe brauchte, kommt am Ende noch einmal, in dieser letzten Runde nur noch nach einem falschen Zug.
- **Bekannte Züge laufen nicht vor.** Das Brett zeigt sofort die Stellung, nur der letzte schwarze Zug bewegt sich. Wechselt die Stellung, wartet die App auf „Weiter“.
- **Aufgaben mit Ziel:** Statt „Du bist dran“ steht dort zum Beispiel „Greif den Bauern auf f7 an“. Das Ziel entsteht in `src/core/speech.ts` nur aus dem Brett und den geprüften Aussagen des Kurses, nichts davon ist frei geschrieben.
- **Züge in Worten:** Die App zeigt „Springer nach g5“ statt Ng5. In `content/` bleiben die Kürzel stehen, weil die Kursprüfung sie braucht. Umgewandelt wird erst bei der Anzeige.
- **Text über dem Brett:** Ein eigenes Feld in fester Größe, damit das Brett nie verrutscht. Lange Texte werden etwas kleiner statt abgeschnitten. Die ausführliche Erklärung steht hinter „Warum?“.
- **Geschafft** ist eine Lektion, wenn jeder ihrer Züge einmal selbst gespielt wurde. Das steht in den Lernkarten, darum gilt auch alles, was in Version 1 gelernt wurde.
- **Bewertung für den Lernplan:** In einer Lektion zählt nur das allererste Mal. Wer sie später wiederholt und einen Fehler macht, bekommt die Stellung bald wieder.
- **Nichts ist gesperrt.** Der Weg ist ein Vorschlag, jede Lektion lässt sich öffnen.
- **Drei Bereiche:** Lernen, Üben, Spielen. Ab fünf fälligen Stellungen erinnert „Lernen“ ans Wiederholen.
- **Gemischt** nimmt Kapitel, aus denen schon ein Zug selbst gespielt wurde, und darin nur gelernte Stellungen. Die echten Anteile werden auf diese Auswahl hochgerechnet.
- **Alte Einheiten im Speicher** bleiben liegen, werden aber nicht mehr gelesen. Backups aus Version 1 lassen sich weiter einspielen.

## Training

- **Rot-Suche am Handy:** Der gespielte und der beste Zug werden in einer Suche verglichen. Der beste Zug steht im Kurs, darum reicht eine Suche.
- **Farbe häufiger Züge:** Steht der Verlust eines Zugs schon in den Kursdaten (Tiefe 18 bis 20), gilt diese Bewertung. Die schnellere Suche am Handy liefert dann nur noch die Begründung.
- **Begründung bei Rot:** Gleichwertige Tausche heben sich auf, sonst hieße ein Damentausch „Du verlierst deine Dame“. Liegt Weiß schon Material zurück, heißt ein verpasster Gewinn „zurückgewinnen“. Steht Schwarz danach klar auf Gewinn, sagt der Ersatztext das auch.
- **Wiederholen zählt sofort:** Eine richtig beantwortete Stellung ist erledigt, auch wenn man direkt danach aufhört.
- **Wiederholen, rote Stellungen:** Sind weniger als 3 andere fällig, füllt die App mit den Stellungen auf, die als Nächstes fällig wären.
- **Zusatzkapitel in „Gemischt“:** Passt ein schwarzer Zug zu mehreren Kapiteln, teilen sie sich seinen Anteil.
- **FSRS:** Version 7 mit den Standardwerten von `ts-fsrs`, Zielwert 90 %, ohne Zufall in den Abständen.

## Aussehen

- **Dunkel als Normalfall:** Der Plan wollte ein neutrales Aussehen nach Systemeinstellung. David hat sich danach ein schwarzes, ruhiges Design im Stil von Apple TV gewünscht. In den Einstellungen gibt es „Dunkel“, „Hell“ und „Automatisch“.
- **Matt und flach:** keine Verläufe auf Flächen, keine Schatten, kein Glanz. Bewegung ist kurz und fällt weg, wenn das Gerät „Bewegung reduzieren“ meldet.
- **Figuren:** Merida, wie David es wollte. Die Lichess-Fassung hat einen Verlauf, der ist entfernt (`src/ui/pieces/`). Lizenz GPL-2.0-or-later, das passt zu GPL-3.0-or-later.
- **Brett 16 px schmaler als der Bildschirm auf jeder Seite:** Dort stehen Buchstaben und Zahlen, sonst verdecken die Figuren sie. Ein Feld ist auf dem iPhone 14 immer noch 44 px groß.
- **Mögliche Züge:** Eine gewählte Figur zeigt alle erlaubten Felder, auch im Lernteil. Dort geht ein anderer Zug als der gezeigte einfach zurück.
- **Klänge** erzeugt die App selbst, ohne Audiodateien. Züge klingen nach Holz.

## Partien

- **Ganze Partie:** Alle Kapitel zählen als Kurs, auch die Zusätze. Weicht man ab, nennt die Auswertung den Zug aus dem Hauptkapitel.
- **„Bald wieder“** macht die Karte sofort fällig, ohne den Lernstand zu löschen. Das gilt nur für Stellungen, die man schon gelernt hat.
- **Auch eine blaue Abweichung** kommt bald wieder. Der Plan unterscheidet hier nicht, und der Kurszug soll sitzen.
- **Import, Zugfolge:** Eine Partie gilt als Italienisch, wenn die Stellung nach 3.Bc4 irgendwann in den ersten sechs Zügen entsteht, egal in welcher Reihenfolge.
- **Eingefügte PGN ohne passenden Namen:** Weiß gilt als der eigene Spieler, weil der Kurs für Weiß ist.
- **Fehlersuche nach der Partie:** Tiefe 14, höchstens 0,8 Sekunden pro Suche. Eine ganze Partie dauert so unter einer Minute.

## Technik

- **Speicher:** Beim Start liegt alles im Arbeitsspeicher, jede Änderung geht sofort nach IndexedDB. Bewertungen der Engine sind nur ein Zwischenspeicher und nicht im Backup.
- **Backup-Import** läuft in einem einzigen Vorgang. Scheitert er, bleibt der alte Stand vollständig erhalten. Vorher prüft die App auch, ob alle gespeicherten Partien wirklich spielbar sind.
- **Verlorene Verbindung zum Speicher:** iOS trennt sie manchmal im Hintergrund. Dann verbindet sich die App neu und schreibt den ganzen Stand noch einmal.
- **Engine-Datei:** `public/engine/` enthält die unveränderten Dateien aus dem npm-Paket `stockfish` 19.0.2.
- **Lizenz:** GPL-3.0-or-later. Der volle Text liegt auch in der App.
