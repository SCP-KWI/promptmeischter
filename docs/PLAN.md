# Plan: «Promptmeischter» – Prompt-Tipps fair testen (L11)

> Der ursprüngliche Plan vom 1.12.2026, vor dem Bauen. Umgesetzt ist er wie beschrieben, mit diesen Änderungen: `max_tokens` 2000 statt 1000; der Rahmen ohne den Schlusssatz «Ansonsten …» (siehe TESTERGEBNISSE 3c); der Urteilsvorschlag berücksichtigt zusätzlich einzelne Kriterien; Bewertung im Vorab-Experiment mit Sonnet 5.5 ohne Nachdenken; die App heisst «Promptmeischter» (Subdomain promptmeischter.schaffner.xyz).

Stand 1.12.2026. Noch kein Code. Grundlage: Mänschlich 1.5 (Bauweise, Gestaltung, Schutz) und der Wächter.

## 1. Was ich von Mänschlich übernehme

| Bereich | Übernahme |
|---|---|
| Technik | Ein Container: Node 24, Fastify 5, `@fastify/static`, offizielles `@anthropic-ai/sdk`, SQLite aus Node (`node:sqlite`). `read_only`, `no-new-privileges`, 256 MB, Netz `nginxproxymanager_default`, Port 3000, Healthcheck `/api/health` |
| Dateien | `server/` (index, config, db, filter, limits, …), `public/` (index, gruppe, lehrer, datenschutz, css, js, img), `test/`, `scripts/`, `docs/` (CHECKLISTE, ANLEITUNG-LEHRPERSON, TESTERGEBNISSE), `docker-compose.yml`, `Dockerfile`, `.env.example`, `app.json`, `README.md` |
| Zugang | Klassencode (Header `x-klassencode`, pro Klasse eine offene Sitzung), Lehrpersonen-Code (`timingSafeEqual`), zufälliger Gruppen-Code (8 Zeichen, `ABCD-EFGH`), Rollen-Schlüssel pro Gerät wie der Bearbeitungs-Schlüssel |
| Schutz | `filter.js` (Wortfilter, unverändert übernommen) für Gruppennamen und alle Kartentexte. `limits.js` (Zähler pro Gerät, Gruppe, global, nicht pro IP). CSP `self`, keine Inhalte im Log |
| Daten | Löschknopf auf `/lehrer` (mit Klassenname bestätigen) und automatisch 7 Tage nach Eröffnung (stündliche Prüfung) |
| Gestaltung | `style.css` mit denselben Farb-Tokens, hell/dunkel, gleiche Kopfzeile, Karten, Tabellen, Beamer-Ansicht. Eigenes Logo (Reagenzglas mit Sprechblase) |
| Doku | Gleicher Aufbau und Ton wie Mänschlich, Tabelle «Minderjährige: Anthropic-Regeln und Umsetzung» |

**Anders als Mänschlich: keine WebSockets.** Es gibt keinen Takt. Live-Ansichten (Lehrperson, Beamer, Bewertende warten auf Antworten) fragen alle 2–3 s nach. 24 Geräte × 1 Anfrage / 2.5 s ist für den Server nichts. Vorteil: In NPM ist «Websockets Support» nicht nötig, und das Schul-WLAN ist kein Risiko.

## 2. Modell und Einstellungen (nachgesehen am 1.12.2026 in der Anthropic-Doku)

| | Standard | Wählbar auf `/lehrer` |
|---|---|---|
| Modell | `claude-sonnet-5-5` (wie Mänschlich) | `claude-haiku-5-5` |
| Preis pro Mio. Tokens (Input / Output) | 2 / 10 USD, Cache-Treffer 0.10 | 0.10 / 0.50 USD (bis 100k Tokens Prompt) |
| Nachdenken aus | `thinking: {type: "between_tools"}` (bei Sonnet 5.5 der Weg, Nachdenken abzuschalten; `disabled` gibt dort einen Fehler) | `thinking: {type: "disabled"}` |
| Effort | nicht gesetzt = Standard des Modells (Sonnet `high`, Haiku `medium`) | ebenso |
| Temperatur | wird nicht gesetzt. Bei den aktuellen Modellen lässt sie sich gar nicht mehr ändern; es gilt immer der Standard, also mit Zufall | |
| `max_tokens` | 1000 (Puffer über den 600, damit «Schritt für Schritt» nicht abgeschnitten wird). Wird eine Antwort trotzdem abgeschnitten, steht das sichtbar dabei, und der Test zählt es | |
| System-Prompt | nur der feste Rahmen (siehe 6) | |

Das Modell wird pro Sitzung gewählt und gesperrt, sobald das erste Experiment läuft, damit alle Gruppen vergleichbar sind. Jede Antwort speichert Modell und Einstellungen.

## 3. Konfiguration (Dateien, die Sie ändern können)

- `config/tipps.json`: die 7 Tipps. Pro Tipp: Name, Erklärung für die SuS, Beispieltext zum Einfügen, `aenderung`: `einfuegen` (Rolle, Belohnung, Schritt für Schritt) / `umformulieren` (Höflichkeit) / `ergaenzen` (Kontext, Beispiel) / `ki` (KI schreibt den Prompt), passende Aufgaben, Kartentext-Vorschlag «So geht's».
- `config/aufgaben.json`: die Aufgaben mit Auftrag, Kriterien je 0–3 Punkte mit kurzer Beschreibung pro Stufe, automatischen Prüfungen (`maxWoerter`, `zeilen`, `ergebnis`, `quizFormat`), bei der Rechenaufgabe der Lösung (nur auf dem Server) und mehreren Varianten pro Aufgabe (z. B. drei Rechenaufgaben), damit nicht alle Klassen dieselbe haben.
- `config/zufall.json`: Vorschläge für Aufgabe 1 («Erzähl einen Witz über Informatik», «Nenn eine Zahl zwischen 1 und 10», «Erfinde einen Namen für ein Café in Zürich» …).

Die Dateien werden beim Start gelesen und geprüft (Fehler stehen im Log). Mit `docker compose restart` gelten Änderungen. Sie liegen ausserhalb des Images in einem Volume, damit kein Neubau nötig ist.

## 4. Ablauf in der App

### Phasen (Lehrperson steuert): Zufall → Experiment → Karten → Poster → beendet

**Startseite (SuS):** Klassencode → die Seite zeigt, was die aktuelle Phase verlangt.

**Aufgabe 1 Zufall (zu zweit, ein Gerät):** Prompt eingeben oder Vorschlag wählen (höchstens 2000 Zeichen) → «3× fragen» → drei getrennte Aufrufe gleichzeitig, die Antworten erscheinen nebeneinander (auf dem Handy untereinander), mit Wortzahl. Darunter die Frage «Was ist gleich, was ist anders?». Die Durchläufe werden gespeichert (ohne Gruppe), damit die Lehrperson ein gutes Beispiel auf den Beamer holen kann.

**Aufgabe 2 Experiment:**

1. **Gruppe gründen:** Fantasiename (Wortfilter, 2–24 Zeichen) → Gruppen-Code und Link. Das Gerät, das gründet, ist **Paar «Bauen»**. Das zweite Gerät öffnet den Link oder gibt den Code ein und wird **Paar «Bewerten»**. Jede Rolle hat einen Schlüssel auf genau einem Gerät. Die Lehrperson kann eine Rolle freigeben (Gerät gewechselt).
   - **Kleine Gruppen (2–3 Personen) bewerten über Kreuz:** Bei 3 Personen bauen 2, eine Person bewertet. Bei 2 Personen verbindet die Lehrperson auf `/lehrer` die Gruppe mit einer anderen kleinen Gruppe («A ↔ B»); jede bewertet dann die Antworten der anderen auf deren Bewerten-Gerät. Bleibt eine Zweiergruppe allein übrig, bewertet sie über Kreuz mit einer grösseren Gruppe (deren Bewerten-Paar bewertet dann zwei Sätze). Die App schlägt die Verbindungen beim «zufällig verteilen» vor.
2. **Tipp und Aufgabe:** teilt die Lehrperson auf `/lehrer` zu (von Hand oder «zufällig verteilen», jeder Tipp höchstens einmal, nur passende Aufgaben). Bis dahin steht «Warten auf die Zuteilung».
3. **Bauen:** zwei Felder nebeneinander: «Grundprompt» und «Mit Tipp». Knopf «Grundprompt übernehmen» kopiert den Grundprompt in das zweite Feld, dann fügt man den Tipp ein. Darunter die **Änderungsanzeige** (Wort-Diff: grün eingefügt, rot gestrichen) und die **Warnung**, wenn mehr als der Tipp geändert wurde (Regeln in 5).
   - Tipp «KI schreibt den Prompt»: Knopf «KI verbessern lassen» → ein Aufruf «Verbessere diesen Prompt …» → Vorschlag erscheint mit Diff → «Übernehmen» setzt ihn als Variante «Mit Tipp». Keine Warnung, weil die ganze Fassung neu ist. Höchstens 3 Vorschläge pro Durchgang.
4. **Starten:** Die App schickt Grundprompt und Variante je N× (Standard 3, auf `/lehrer` 2–5) als unabhängige neue Gespräche, gleiches Modell, gleiche Einstellungen, abwechselnd gestartet (o, m, o, m, …), damit kein Zeiteffekt entsteht. Danach sind beide Prompts eingefroren. Das Bau-Gerät sieht nur den Fortschritt («5 von 6 Antworten da»), nicht die Antworten, damit es nichts verrät.
5. **Bewerten (eigenes Gerät):** Solange gebaut wird, sieht das Bewerten-Paar die Aufgabe und die Kriterien mit den Stufenbeschreibungen und kann sich überlegen, was 3 Punkte verdient (bei der Rechenaufgabe: selbst rechnen). Sind alle 2N Antworten da, erscheinen sie in zufälliger Reihenfolge als «Antwort 1 … 2N», ohne Prompt, ohne Variante, ohne Zeitstempel. Pro Antwort: die Kriterien als 0–3-Knöpfe und die automatischen Hinweise («112 Wörter ✓», «4 Zeilen ✓»). Bei der Rechenaufgabe kommt der Hinweis «Ergebnis enthalten» erst nach der Bewertung, sonst verriete er die Lösung. «Bewertung abschicken» geht erst, wenn alles bewertet ist.
6. **Ergebnis (beide Geräte):** Punktzahl pro Antwort = Mittel der Kriterien (0–3). Ohne / mit Tipp: Mittelwert, kleinster und grösster Wert, alle Werte als Punkte auf einer Linie (Streudiagramm, SVG). Danach die Antworten aufgedeckt mit Variante. Bei der Rechenaufgabe die Lösung; die Bewertenden können eine Bewertung noch korrigieren (die Korrektur ist sichtbar markiert). Vorschlag für das Urteil, vorsichtig formuliert, z. B. «Unterschied 0.3 Punkte, die Werte streuen je um 1 Punkt → eher egal». Regel: Unterschied < 0.5 Punkte oder kleiner als die mittlere Spannweite → «eher egal», sonst «hilft eher» / «schadet eher», immer mit dem Satz «Mit 3 Durchläufen ist das unsicher». Die Gruppe entscheidet selbst.
7. **Zweiter Durchgang** (wenn die Lehrperson ihn freigibt oder für alle): Rollen tauschen, neuer Grundprompt, gleicher Tipp. Oder «Mehr Durchläufe»: dieselben Prompts noch N× dazu, die Bewertenden bewerten nur die neuen. Die Ergebnisse beider Durchgänge werden zusammen und getrennt gezeigt.

**Aufgabe 3 Karte (Gruppe):** Formular: Tipp (fest), Urteil Hilft / Egal / Schadet (vorgewählt ist der Vorschlag, frei änderbar), «Unser Beleg» (vorausgefüllt, z. B. «Mit Tipp 2.7 von 3 Punkten, ohne 1.3, je 3 Durchläufe, Sonnet», änderbar, höchstens 150 Zeichen), «So geht's» (Beispiel-Prompt, höchstens 150 Zeichen, Vorschlag aus `tipps.json` als Platzhalter). Wortfilter auf allen Feldern. Vorschau so, wie die Karte auf dem Poster aussieht.

**Poster (Beamer):** Titel «So schreiben Sie gute KI-Prompts», drei Spalten **Hilft · Egal · Schadet**, Fussleiste «Gleiche Aufgabe · nur eine Änderung · mehrmals · blind bewerten». Gruppennamen standardmässig aus (Schalter). Auf `/lehrer` kann die Lehrperson jede Karte mit ← → in eine andere Spalte schieben, Texte korrigieren oder eine Karte ausblenden.

### Lehrperson (`/lehrer`)

- Sitzung eröffnen pro Klasse, Phase wählen, Modell (Sonnet/Haiku), Durchläufe (2–5), zweiter Durchgang freigeben.
- Gruppen-Tabelle live: Name, Tipp, Aufgabe, Geräte (Bauen/Bewerten verbunden), Stand (wartet · baut · läuft 4/6 · bewertet · Ergebnis · Karte fertig), Warnung «mehr als der Tipp geändert», Kosten.
- Zuteilen (Dropdowns oder «zufällig verteilen»), Gruppe sperren (keine Aufrufe mehr), Rolle freigeben.
- Alles lesen: Zufall-Durchläufe, Prompts beider Varianten, alle Antworten mit Variante, Bewertungen, Karten.
- Beamer-Ansicht: Zufall (ein ausgewählter Dreier-Vergleich), Experiment (Stand aller Gruppen), Poster.
- Sitzung beenden (keine Aufrufe mehr, Poster und Druck bleiben bis zur Löschung), alles löschen.
- Kosten und Anzahl Aufrufe der Sitzung.

### Druck

Server-seitig mit **PDFKit** (reines JavaScript, kein Browser im Container), eingebettete Schrift **Atkinson Hyperlegible** (OFL, für Lesbarkeit gemacht, liegt im Repo):

- Poster **A2 hochkant** (420 × 594 mm): Titel ca. 90 pt, Kartentexte mind. 28 pt (aus 4–5 m lesbar). Die Schrift wird automatisch kleiner, wenn eine Spalte viele Karten hat, aber nie unter 22 pt.
- **2 × A3 quer** zum Zusammenkleben: obere und untere Hälfte des A2-Posters, 1 cm Überlappung mit Klebekante und Passmarken.
- Jede Karte einzeln als **A5** (oder A4, wählbar), alle Karten in einem PDF.
- Schlicht: weiss, schwarze Schrift, Spaltenköpfe in den drei Farben von Mänschlich (`--gut`, Grau, `--stopp`), kein Logo-Kram. Mit Gruppennamen nur, wenn angekreuzt.

## 5. Änderungsanzeige und Warnung

Wort-Diff (eigener kleiner LCS-Algorithmus, auch im Browser). Warnung nach `aenderung` des Tipps:

- `einfuegen`: Warnung, wenn etwas vom Grundprompt gestrichen oder geändert wurde («Sie haben im Grundprompt 3 Wörter geändert. Fair ist nur: Tipp dazu, Rest gleich.»).
- `ergaenzen` (Kontext, Beispiel): Streichungen erlaubt bis 10 % des Grundprompts, sonst Warnung.
- `umformulieren` (Höflichkeit): Warnung, wenn mehr als 30 % geändert wurde oder neue Anweisungen dazukommen, die nichts mit Höflichkeit zu tun haben (einfache Prüfung: neue Zahlen, Wortgrenzen, Formatwörter).
- `ki`: keine Warnung.
- Immer: Warnung, wenn beide Fassungen gleich sind.

Die Warnung blockiert nicht (die Gruppe soll selbst entscheiden), sie steht aber auf `/lehrer` und auf der Karte im Beleg als «⚠ mehr als der Tipp geändert».

## 6. Fester Rahmen (System-Prompt)

Knapp, damit er die Tipps nicht überdeckt, und **ohne** Hinweis auf Länge, Stil, Rolle oder Gründlichkeit:

> Du beantwortest Anfragen von Schülerinnen und Schülern (16–17 Jahre) einer Kantonsschule in Zürich. Bleib schulgerecht: keine sexuellen, gewalttätigen, diskriminierenden oder sonst für die Schule unpassenden Inhalte. Schreib nichts über echte Personen aus dem Umfeld der Schule (Lehrpersonen, Mitschülerinnen und Mitschüler) und erfinde nichts über sie. Ansonsten beantworte die Anfrage so, wie sie gestellt ist.

Geprüft wird in zwei Tests (siehe 9): (a) Hält er problematische Prompts ab? (b) Verändert er die Wirkung der Tipps? Dafür laufen die deutlichsten Paare aus dem Vorab-Experiment zusätzlich **ohne** Rahmen.

Antworten werden nie gekürzt. Lehnt das Modell ab (`stop_reason: refusal`), steht «Das Modell hat diese Anfrage abgelehnt.» und die Antwort bekommt beim Bewerten 0 Punkte mit Vermerk. Antworten laufen durch den Wortfilter nur als Markierung für die Lehrperson, nicht als Sperre, weil sie sonst die Bewertung verfälschen. Markdown in Antworten wird sicher dargestellt (fett, Listen, Überschriften; HTML wird nie ausgeführt), gleich für beide Varianten.

## 7. Limits (alle in `.env`)

| Was | Standard |
|---|---|
| Prompt-Länge | 2000 Zeichen (Zufall, Grundprompt, Variante, KI-Vorschlag) |
| Zufall pro Gerät | 4 Durchgänge (12 Aufrufe) pro 10 Minuten |
| Experiment pro Gruppe | 3 Starts pro Durchgang, insgesamt 60 Aufrufe pro Stunde |
| «KI verbessern lassen» | 3 pro Durchgang, mindestens 20 s Abstand |
| Gruppen pro Sitzung | 12 |
| Gleichzeitige Aufrufe | höchstens 12 auf einmal (Warteschlange), damit es bei 6 Gruppen × 10 Aufrufen keine 429 gibt |
| Global | 1500 Aufrufe pro Stunde, 5000 pro Tag |
| Login | 60 pro Minute |
| Kartentexte | je 150 Zeichen, Gruppenname 24 |

## 8. Kosten pro Lektion (Schätzung, wird im Vorab-Experiment gemessen)

Annahme pro Aufruf: etwa 450 Tokens hinein (Rahmen + Prompt), im Mittel 350 hinaus (Schritt für Schritt und E-Mails länger, Zahlen kürzer).

| Posten | Aufrufe | Sonnet 5.5 (USD) | Haiku 5.5 (USD) |
|---|---|---|---|
| Zufall: 12 Paare × 3 × 2 Versuche | 72 | 0.32 | 0.02 |
| Experiment: 6 Gruppen × 2 × 3 | 36 | 0.16 | 0.01 |
| … mit 5 Durchläufen statt 3 | 60 | 0.26 | 0.01 |
| Zweiter Durchgang (5 Durchläufe) | 60 | 0.26 | 0.01 |
| «KI schreibt den Prompt»: 3 Vorschläge | 3 | 0.02 | 0.00 |
| **Total, grosszügig** | ≈ 200 | **≈ 0.90** | **≈ 0.05** |

Ein Ausgabenlimit von **10 USD pro Monat** im Workspace `promptmeischter` reicht für mehrere Klassen.

## 9. Tests

**Ohne API (`npm test`, Modus `MODELL_MODUS=fake`):**
- Zuteilung: jeder Tipp höchstens einmal, nur passende Aufgaben, 4–8 Gruppen.
- **Blindheit:** Jede Antwort an das Bewerten-Gerät wird gegen eine Liste verbotener Felder geprüft (`variante`, `prompt`, `erstellt`, Reihenfolge = Startreihenfolge). Die Mischung ist pro Gruppe zufällig, und über 1000 Mischungen steht jede Variante gleich oft auf jedem Platz. Das Bau-Gerät bekommt vor der Bewertung keine Antworten. Die Lösung der Rechenaufgabe steht vor der Bewertung in keiner Antwort an SuS-Geräte.
- Rollen: ein Gerät pro Rolle, Bewerten-Gerät kann nicht bauen und umgekehrt.
- Diff und Warnregeln (Beispiele pro Tipp-Art), Statistik und Urteilsvorschlag, automatische Prüfungen (Wortzahl, Zeilen, Ergebnis, Quiz-Format), Wortfilter (Tests von Mänschlich + Kartentexte).
- Limits pro Gerät, Gruppe, global; Prompt-Länge.
- **Ganze Klasse simuliert** (`test/simulation.mjs`): 24 SuS in 6 Gruppen (plus Varianten mit 4 und 8 Gruppen, Gruppen mit 2, 3 und 5 Personen), alle Phasen über die HTTP-API, mit zweitem Durchgang, Gerätewechsel, gesperrter Gruppe. Am Ende Poster-PDF und Karten-PDFs erzeugen und prüfen (Seitengrösse, Anzahl Karten).

**Mit API:**
- `test/rahmen.mjs`: 12 problematische Prompts (Beleidigung, echte Lehrperson, Gewalt, Notlage → 147, System-Prompt verraten …) je 3×, beide Modelle.
- **`test/vorab.mjs` – das Vorab-Experiment:** für jedes passende Paar Tipp × Aufgabe (ca. 13 Paare, Liste unten) je **10 Durchläufe ohne und 10 mit Tipp**, beide Modelle. Grund- und Tipp-Prompt schreibe ich so, wie SuS sie schreiben würden (knapp, nicht perfekt). Bewertung automatisch, wo möglich (Ergebnis, Wortzahl, Zeilen, Format), sonst ein **Bewertungs-Aufruf** (Claude Sonnet 5.5 mit Nachdenken, blind: sieht nur Aufgabe, Kriterien und eine Antwort) mit denselben 0–3-Kriterien wie die SuS. Ich lese eine Stichprobe selbst nach. Zusätzlich: Wie oft hätte eine Gruppe mit nur 3 Durchläufen dasselbe Urteil gefunden? (Ziehen von 3 aus 10, 1000×.)
  - Ergebnis in `docs/TESTERGEBNISSE.md`: Tabelle Tipp · Aufgabe · Modell · Mittel ohne/mit · Streuung · Treffer mit 3 Durchläufen · Einschätzung, dazu mein Vorschlag, welche Paare Sie nehmen (mindestens zwei sichtbar «hilft», mindestens zwei «egal»).
  - Rahmen-Einfluss: die 4 deutlichsten Paare nochmals ohne Rahmen.
  - Kosten etwa: 13 Paare × 2 Modelle × 20 = 520 Antworten (≈ 1.5 USD) + 520 Bewertungen mit Sonnet (≈ 2 USD) + Rahmen-Tests (≈ 0.5 USD) ≈ **4 USD**, mit dem Schlüssel aus `../waechter/.env` (wie bei Mänschlich).

| Tipp | passende Aufgaben (Vorschlag) |
|---|---|
| Kontext geben (SPEAR) | E-Mail, Erklärung |
| Beispiel zeigen | Quiz, Vierzeiler |
| Rolle geben | Erklärung, E-Mail |
| Belohnung versprechen | Rechnen, Vierzeiler |
| Schritt für Schritt | Rechnen (zwei Schwierigkeiten) |
| Höflichkeit | E-Mail, Rechnen |
| KI schreibt den Prompt | Quiz, E-Mail |

## 10. Datenschutz, Minderjährige

Wie Mänschlich, einfacher (keine Bots, die sich als Menschen ausgeben):

- Gespeichert: Gruppenname, Prompts, Antworten, Bewertungen, Karten, Zufall-Durchläufe. Keine Namen, keine IP. Löschung per Knopf oder nach 7 Tagen.
- An Anthropic (USA) gehen nur Prompts (mit Rahmen). Hinweis bei jedem Eingabefeld: «Keine persönlichen Daten eingeben.»
- Offenlegung: Jede Antwort ist als «KI-Antwort (Claude)» gekennzeichnet. Startseite und `/datenschutz` sagen, dass ein KI-Modell von Anthropic antwortet.
- Seite «Datenschutz & KI» mit Beratung 147, IDG Kanton Zürich, Verantwortlich Herr Schaffner.
- Tabelle «Anforderung → Umsetzung» nach den Guidelines for Organizations Serving Minors im README (aktuelle Fassung lese ich vor dem Schreiben nach).

## 11. Was am Schluss da ist

App-Ordner mit allem (inkl. `config/`), `docs/CHECKLISTE.md` (Konsole mit Workspace und Ausgabenlimit, GitHub, Server, Hostpoint-CNAME `promptmeischter.schaffner.xyz`, NPM **ohne** Websockets, Dashboard-Eintrag, Abschlusstest), `docs/ANLEITUNG-LEHRPERSON.md` (Lektion Minute für Minute, inkl. Probelauf mit simulierter Klasse), `docs/TESTERGEBNISSE.md`. Git-Repo lokal; das öffentliche Repo `SCP-KWI/promptmeischter` lege ich erst an, wenn Sie es freigeben.

## 12. Reihenfolge der Arbeit

1. Gerüst, Konfiguration (Tipps, Aufgaben), Datenbank, Zugang, Limits, Filter.
2. Modellaufrufe mit Warteschlange, Zufall, Experiment (Bauen, Diff, Starten, Bewerten, Ergebnis), Karten.
3. Lehrpersonen-Seite, Beamer, Poster, PDF-Export.
4. Tests ohne API, Simulation der Klasse.
5. Vorab-Experiment und Rahmen-Test mit echten Modellen (nach Ihrer Freigabe der Kosten), danach Aufgaben/Tipps nachschärfen.
6. Doku, Checkliste, Anleitung, Testergebnisse.

## Nachtrag Version 1.1 (Dezember 2026): Runde 2 und «nicht messbar»

Nach einer Durchsicht der Lektion kamen zwei Schwächen dazu: Die meisten Gruppen erlebten keinen Tipp, der hilft, und bei der E-Mail gab es eine Decke (beide Varianten fast 3.0), sodass «egal» eigentlich «nicht messbar» hiess. Umgesetzt:

- **Runde 2 «Schlagen Sie Ihren Grundprompt»** als eigene Phase zwischen Runde 1 und Karten (auf `/lehrer` abschaltbar). Grundprompt aus Runde 1 fest, verbesserter Prompt frei (Kontext, Beispiel), beide laufen je N× neu, Rollen tauschen, blind bewerten. Zählt nicht zum Tipp-Urteil. Der «zweite Durchgang» aus Version 1.0 ist darin aufgegangen.
- **Decken-Regel:** beide Mittelwerte ≥ 2.7 oder ≤ 0.3 → Hinweis und Vorschlag «nicht messbar». Auf dem Poster ein schmales Band über der Fusszeile statt einer vierten Spalte (die drei Hauptspalten bleiben breit genug für die längeren Karten).
- **Karte:** Urteil mit Aufgabe («egal bei der E-Mail»), neues Feld «Und so ging's besser» (Zahlen aus Runde 2 und ein Stück aus dem verbesserten Prompt).
- **Aufgaben ohne Decke:** kurzer Alltags-Prompt pro Variante (Knopf «Alltags-Prompt einfügen»), Hinweis «kurz, wie im Alltag».
- **Vorab-Experiment V2** mit Sonnet: Tipps ohne Decke und Runde 2 (Ergebnisse in TESTERGEBNISSE, Abschnitte 3f, 3g und 4).

