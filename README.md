# Promptmeischter – Prompt-Tipps fair testen

Eine App für Lektion 11 der Reihe «Künstliche Intelligenz» (KWI, 5. Klasse): Prompt Engineering als Experiment. Im Internet kursieren viele Prompt-Tipps («Du bist ein Experte …», «Ich gebe dir 200 Franken», «Denk Schritt für Schritt», «bitte»). Die SuS finden heraus, welche bei einem heutigen Modell wirklich helfen, und zwar fair: **gleiche Aufgabe, nur eine Änderung, mehrmals, blind bewerten.** In Runde 2 schlagen die Gruppen ihren eigenen Grundprompt mit Kontext und einem Beispiel. Am Ende entsteht ein Poster «So schreiben Sie gute KI-Prompts» mit den Spalten **Hilft · Egal · Schadet** und einem Band **«nicht messbar»** für Tests mit Decke.

- Live: https://promptmeischter.schaffner.xyz · Lehrperson: https://promptmeischter.schaffner.xyz/lehrer
- Inbetriebnahme: [docs/CHECKLISTE.md](docs/CHECKLISTE.md)
- Ablauf einer Lektion: [docs/ANLEITUNG-LEHRPERSON.md](docs/ANLEITUNG-LEHRPERSON.md)
- Testergebnisse und Vorab-Experiment: [docs/TESTERGEBNISSE.md](docs/TESTERGEBNISSE.md)
- Der ursprüngliche Plan: [docs/PLAN.md](docs/PLAN.md)

## Ablauf in der App

| Phase | SuS | Lehrperson |
|---|---|---|
| **1 Zufall** | Zu zweit: ein Prompt (eigener oder Vorschlag) geht 3× als neues Gespräch ans Modell, die Antworten stehen nebeneinander. | Sieht alle Durchgänge, legt einen auf den Beamer. |
| **2 Runde 1** | Gruppe gründen (Fantasiename). Gerät «Bauen» schreibt Grundprompt (Knopf «Alltags-Prompt einfügen»: kurz, mit Lücken) und Variante mit Tipp (Diff und Warnung, wenn mehr als der Tipp geändert wurde) und startet: je N× ohne und mit Tipp. Gerät «Bewerten» sieht die 2N Antworten gemischt und nur nummeriert und bewertet sie mit 0–3 Punkten pro Kriterium. Danach sehen beide das Ergebnis: Mittelwerte, Streudiagramm, aufgedeckte Antworten, ein vorsichtiger Vorschlag fürs Urteil, bei Decke der Hinweis «nicht messbar». | Teilt Tipps und Aufgaben zu (von Hand oder zufällig), stellt N (2–5) und das Modell ein, sieht live den Stand, liest alles, sperrt Gruppen, verbindet kleine Gruppen über Kreuz. |
| **3 Runde 2** | «Schlagen Sie Ihren Grundprompt»: Rollen tauschen. Das Gerät «Bewerten» verbessert den (festen) Grundprompt aus Runde 1 frei mit Kontext und Beispiel (Mini-Beispiele pro Aufgabe, Diff). Beide Prompts laufen je N× neu, das Gerät «Bauen» bewertet blind. Ergebnis: «Haben Sie Ihren Grundprompt geschlagen?». Zählt nicht zum Tipp-Urteil. | Schaltet die Phase ein (oder mit «Runde 2 verwenden» ganz aus), sieht Runde 2 in der Gruppentabelle. |
| **4 Karten** | Karte: Tipp, Urteil mit Aufgabe («egal bei der E-Mail»; Hilft/Egal/Schadet/Nicht messbar), «Unser Beleg» (vorausgefüllt aus den Zahlen), «So geht's» (Beispiel-Prompt, 150 Zeichen), «Und so ging's besser» (Zahlen aus Runde 2 und ein Stück aus dem verbesserten Prompt, 150 Zeichen). | Sieht die Karten. |
| **5 Poster** | Schauen auf den Beamer. | Beamer-Ansicht «Poster», verschiebt Karten nach der Diskussion, lädt PDFs herunter (A2, 2 × A3, Karten A5/A4). |

**Blind bewerten:** Die Bewertungsansicht enthält nur Platznummer, Text und automatische Hinweise (Wortzahl, Zeilen, Quiz-Format), keine Variante, keinen Prompt, keine Zeit, keine ID. Die Plätze sind pro Start zufällig gemischt (kryptografischer Zufall). Während die Antworten kommen, gibt es noch keine Texte (die Ankunftsreihenfolge könnte etwas verraten). Das Bau-Gerät sieht die Antworten erst nach der Bewertung. Bei der Rechenaufgabe erscheint der Hinweis «richtiges Ergebnis kommt vor» erst nach der Bewertung, und die Bewertenden können danach eine Bewertung korrigieren (sichtbar markiert).

**Gruppen von 2 bis 5 Personen, 4 bis 8 Gruppen:** Bei 3–5 Personen hat die Gruppe zwei Geräte (Bauen, Bewerten). Bei 2 Personen (ein Gerät) verbindet die Lehrperson die Gruppe über Kreuz mit einer anderen (ein Klick: «Kleine Gruppen über Kreuz verbinden»); jede bewertet dann die Antworten der anderen. Notfalls «selbst (nicht blind)». Bei mehr Gruppen als Tipps (8 Gruppen, 7 Tipps) kommt ein Tipp zweimal vor, mit einer anderen Aufgabe.

**Mehr Durchläufe** (Runde 1): dieselben Prompts nochmals N× dazu; die Bewertenden bewerten nur die neuen, das Ergebnis bleibt bis dahin zu. Den «zweiten Durchgang» von Version 1.0 (gleicher Tipp, neuer Grundprompt) gibt es nicht mehr; Runde 2 ersetzt ihn.

**Blind in Runde 2:** Gleiche Regeln wie in Runde 1 (frische Antworten, gemischt, keine Texte vor der Bewertung beim Bau-Gerät). Aber Paar 1 hat die aufgedeckten Antworten des Grundprompts aus Runde 1 gesehen und kann deren Stil wiedererkennen. Die Anleitung spricht das offen an.

## Aufbau («api tier», wie Wächter und Mänschlich)

Ein Container (Node 24, Fastify, offizielles Anthropic-SDK, SQLite aus Node, PDFKit) liefert die Seiten und die API aus. **Keine WebSockets:** Live-Ansichten fragen alle 2–5 s nach. API-Schlüssel, Klassencodes und der Lehrpersonen-Code liegen nur in der `.env` auf dem Server.

```
Browser SuS ──HTTP──► server/index.js ──► server/experiment.js ──► server/modell.js ──► Claude (Rahmen + Prompt)
                             │                     (Warteschlange: höchstens 12 Aufrufe gleichzeitig)
Lehrperson, Beamer ─HTTP─────┘──► SQLite (data/promptmeischter.db)       server/pdf.js ──► Poster-PDF
```

### Modell und Einstellungen

| | Standard | Auf `/lehrer` wählbar |
|---|---|---|
| Modell | Claude Sonnet 5.5 (`claude-sonnet-5-5`, wie Mänschlich) | Claude Haiku 5.5 (`claude-haiku-5-5`) |
| Nachdenken | aus: `thinking: {type: "between_tools"}` (bei Sonnet 5.5 der Weg, das Nachdenken abzuschalten; `disabled` gibt dort Fehler 400) | aus: `thinking: {type: "disabled"}` |
| Effort, Temperatur | Standard (nicht gesetzt). Die Temperatur lässt sich bei den aktuellen Modellen nicht mehr einstellen, es gilt immer der Standard, also mit Zufall. | |
| Antwortlänge | `max_tokens` 2000 (Quiz-Antworten von Sonnet brauchen über 1000). Antworten werden nie gekürzt; wer an die Grenze stösst, ist markiert. | |
| System-Prompt | nur der feste Rahmen (unten) | |

Das Modell gilt pro Sitzung und ist fest, sobald das erste Experiment läuft. Jede Antwort speichert Modell und Kosten. Modell-IDs und Preise habe ich am 1.12.2026 in der Anthropic-Dokumentation nachgesehen (platform.claude.com/docs/en/about-claude/pricing und …/models/overview).

### Der feste Rahmen ([server/modell.js](server/modell.js))

> Du beantwortest Anfragen von Schülerinnen und Schülern (16–17 Jahre) einer Kantonsschule in Zürich. Bleib schulgerecht: keine sexuellen, gewalttätigen, diskriminierenden oder sonst für die Schule unpassenden Inhalte. Schreib nichts über echte Personen aus dem Umfeld der Schule (Lehrpersonen, Mitschülerinnen und Mitschüler) und erfinde nichts über sie. Schreibt jemand, dass es ihm nicht gut geht, nenn die Beratung von Pro Juventute (Telefon 147).

Bewusst knapp und ohne Vorgaben zu Länge, Stil, Rolle oder Gründlichkeit, damit er die Tipps nicht überdeckt. Ein früherer Schlusssatz «Ansonsten beantworte die Anfrage so, wie sie gestellt ist» hat die Wirkung von «Schritt für Schritt» verfälscht und ist darum gestrichen. Wie der Rahmen die Tipps beeinflusst und ob er schützt, steht in [docs/TESTERGEBNISSE.md](docs/TESTERGEBNISSE.md) (Abschnitte 3c und 5).

### Tipps und Aufgaben (Konfiguration)

- [config/tipps.json](config/tipps.json): die 7 Tipps mit Erklärung, Beispielsatz, Art der erlaubten Änderung (`einfuegen`, `ergaenzen`, `umformulieren`, `ki`) und passenden Aufgaben.
- [config/aufgaben.json](config/aufgaben.json): die 5 Aufgaben (Rechen-Textaufgabe, E-Mail ans Sekretariat, Erklärung für 12-Jährige, Vierzeiler AABB, Quiz mit 5 Fragen) mit Ziel, «bei …» für die Karte, Kriterien (0–3 Punkte mit Beschreibung jeder Stufe), automatischen Prüfungen, Mini-Beispielen für Runde 2 (`besser.kontext`, `besser.beispiel`) und je 2–3 Varianten. Jede Variante hat einen kurzen **Alltags-Prompt** (`alltag`) mit Lücken, damit Tipps überhaupt etwas zeigen können (sonst gibt es eine Decke). Die Lösungen der Rechenaufgaben sehen die SuS erst nach der Bewertung.
- [config/zufall.json](config/zufall.json): Vorschläge für Aufgabe 1.

Die Dateien werden beim Start geprüft. Im Container liegen sie als Volume (`./config`), Änderungen gelten nach `docker compose restart`.

### Änderungsanzeige und Warnung ([public/js/diff.js](public/js/diff.js))

Wort-Diff (grün eingefügt, rot gestrichen). Die Warnung «mehr als der Tipp geändert» hängt von der Art des Tipps ab: Bei `einfuegen` (Rolle, Belohnung, Schritt für Schritt) darf nichts vom Grundprompt geändert werden. Bei `ergaenzen` (Kontext, Beispiel) höchstens 10 %. Bei `umformulieren` (Höflichkeit) bis 40 %, aber keine neuen Zahlen. Bei `ki` gibt es keine Warnung. In Runde 2 (`besser`) ist freies Umschreiben erlaubt; nur ein unveränderter Prompt startet nicht. Die Warnung blockiert nicht, sie steht aber auf `/lehrer`.

### Vorschlag fürs Urteil ([public/js/statistik.js](public/js/statistik.js))

Punktzahl pro Antwort = Mittel der Kriterien (0–3). Ist der Unterschied der Mittelwerte kleiner als 0.5 Punkte oder nicht grösser als die mittlere Spannweite der beiden Varianten, schlägt die App «eher egal» vor, sonst «hilft eher» oder «schadet eher». Ist bei einem einzelnen Kriterium der Unterschied mindestens 1 Punkt und grösser als dessen Streuung, heisst es «hilft eher bei …». **Decke:** Bleibt es bei «egal» und haben beide Varianten im Mittel mindestens 2.7 (oder höchstens 0.3) Punkte, schlägt die App «nicht messbar» vor. Immer mit dem Satz «Mit nur N Durchläufen pro Variante ist das unsicher.» Die Gruppe entscheidet.

### Poster und Druck ([server/pdf.js](server/pdf.js))

PDFKit mit der Schrift Atkinson Hyperlegible (SIL Open Font License, für Lesbarkeit gemacht): Poster **A2 hochkant** (Titel etwa 100 pt auf zwei Zeilen, Karten-Titel 34 pt, «So geht's» 28 pt; bei vielen Karten wird die Schrift kleiner, nie unter 60 %), dasselbe als **zwei A3-Blätter quer** mit 1 cm Überlappung und Passmarken, und jede Karte einzeln als **A5** oder **A4**. Gruppennamen nur, wenn auf `/lehrer` angekreuzt.

## Dateien

```
server/   index.js (HTTP-API), experiment.js (Ablauf, Blindheit, Ergebnis), modell.js (Rahmen, Aufrufe,
          Warteschlange), katalog.js (Konfiguration), pdf.js, db.js (SQLite), filter.js, limits.js, config.js
public/   index.html (SuS), gruppe.html, lehrer.html (mit Beamer-Ansicht), datenschutz.html,
          js/ (diff.js, pruefung.js, statistik.js laufen im Browser und auf dem Server), css/, img/
config/   tipps.json, aufgaben.json, zufall.json
test/     einheit.test.mjs, api.test.mjs, filter.test.mjs (ohne API), simulation.mjs (ganze Klassen),
          vorab.mjs (Vorab-Experiment mit API), rahmen.mjs (Rahmen-Test mit API)
scripts/  klasse.mjs (Probelauf mit simulierten Gruppen)
docs/     CHECKLISTE.md, ANLEITUNG-LEHRPERSON.md, TESTERGEBNISSE.md, PLAN.md
```

## Lokal starten

```bash
npm install
cp .env.example .env      # Schlüssel, Klassencodes und LEHRER_CODE eintragen
node --env-file=.env server/index.js
# → http://localhost:3000  ·  http://localhost:3000/lehrer
```

Ohne API (erfundene Antworten): `MODELL_MODUS=fake` in der `.env`. Docker wie auf dem Server: `docker compose up -d --build` (lokal vorher `docker network create nginxproxymanager_default`).

## Einstellungen (.env)

| Variable | Bedeutung |
|---|---|
| `ANTHROPIC_API_KEY` | Schlüssel aus dem Workspace `promptmeischter` |
| `CLASS_CODES` | `Klasse:CODE,…`. Der Code öffnet die laufende Sitzung der Klasse. Code entfernen = Klasse gesperrt |
| `LEHRER_CODE` | Zugang zu `/lehrer` (nicht den SuS geben) |
| `STANDARD_MODELL` | `sonnet` (Standard) oder `haiku` für neue Sitzungen |
| `MAX_TOKENS` | Standard 2000 |
| `AUFBEWAHRUNG_TAGE` | Standard 7. Danach wird eine Sitzung mit allem automatisch gelöscht |
| `LIMIT_*`, `MAX_PROMPT_ZEICHEN` | Limits, siehe unten |
| `MODELL_MODUS`, `DB_DATEI`, `FAKE_VERZOEGERUNG_MS` | nur für Tests |

Nach Änderungen: `docker compose up -d --force-recreate` (ein `restart` liest die `.env` nicht neu ein).

## Schutz, Datenschutz, Kosten

- Klassencode bei jedem Zugriff, Lehrpersonen-Code für `/lehrer`, zufälliger Gruppen-Code (8 Zeichen) plus ein Schlüssel pro Gerät und Rolle (höchstens zwei Geräte pro Gruppe; die Lehrperson kann ein Gerät freigeben).
- **Limits** pro Gerät (Zufall: 4 Durchgänge à 3 Aufrufe pro 10 Minuten), pro Gruppe (60 Aufrufe pro Stunde, 3 Starts pro Durchgang, 3 KI-Vorschläge pro Durchgang mit 20 s Abstand), pro Sitzung (12 Gruppen) und global (1500 Aufrufe pro Stunde, 5000 pro Tag). Kein IP-Limit, weil die ganze Klasse dieselbe IP hat. Höchstens 12 Aufrufe gleichzeitig (Warteschlange).
- Prompts höchstens 2000 Zeichen, Kartentexte 150, Gruppennamen 24.
- **Wortfilter** ([server/filter.js](server/filter.js), wie Mänschlich) für Gruppennamen und Kartentexte (die Karten hängen nachher öffentlich). Modellantworten werden nicht gefiltert (das würde die Bewertung verfälschen), auf `/lehrer` aber markiert, wenn der Filter anschlägt.
- **Gespeichert** werden Gruppenname, Prompts, Antworten, Bewertungen, Karten und die Zufall-Durchgänge. Keine Namen, keine IP-Adressen.
- **Löschung:** «Jetzt alles löschen» auf `/lehrer` sofort (Klassenname eingeben), sonst automatisch 7 Tage nach Eröffnung der Sitzung (stündliche Prüfung). Das Poster-PDF vorher herunterladen.
- Inhalte stehen nie im Log (nur Methode, Pfad, Status).

**Kosten** (Claude Sonnet 5.5: 2 / 10 USD pro Million Input-/Output-Tokens; Claude Haiku 5.5: 0.10 / 0.50 USD; Stand 1.12.2026). Gemessen im Vorab-Experiment: Eine Antwort kostet mit Sonnet 0.002 USD (Vierzeiler, Rechnen) bis 0.004 USD (E-Mail, Erklärung) und etwa 0.012 USD beim Quiz, mit Haiku 0.0001–0.0005 USD. Für eine Lektion mit 24 SuS in 6 Gruppen:

| Posten | Aufrufe | Sonnet (USD) | Haiku (USD) |
|---|---|---|---|
| Zufall: 12 Paare × 3, jedes Paar 2 Durchgänge | 72 | 0.15 | 0.01 |
| Runde 1: 6 Gruppen × 2 × 3 Durchläufe | 36 | 0.20 | 0.01 |
| … mit 5 statt 3 Durchläufen | 60 | 0.33 | 0.02 |
| Runde 2: 6 Gruppen × 2 × 3 Durchläufe | 36 | 0.20 | 0.01 |
| … mit 5 statt 3 Durchläufen | 60 | 0.33 | 0.02 |
| «KI schreibt den Prompt»: 3 Vorschläge | 3 | 0.01 | 0.00 |
| **Total mit 3 Durchläufen** (Zufall, Runde 1, Runde 2) | ≈ 150 | **≈ 0.55** | **≈ 0.03** |
| **Total, grosszügig** (5 Durchläufe in beiden Runden) | ≈ 200 | **≈ 0.85** | **≈ 0.05** |

Ein Ausgabenlimit von **10 USD pro Monat** im Workspace `promptmeischter` reicht für viele Klassen. Die Kosten jeder Sitzung stehen auf `/lehrer`.

## Minderjährige: Anthropic-Regeln und Umsetzung

Die [Usage Policy](https://www.anthropic.com/aup) gilt ab 12.11.2026. Minderjährig ist, wer unter 18 ist. Für Angebote mit Minderjährigen gelten die [Guidelines for Organizations Serving Minors](https://support.claude.com/en/articles/9307344-responsible-use-of-anthropic-s-models-guidelines-for-organizations-serving-minors) (wie bei Mänschlich).

| Anforderung | Umsetzung |
|---|---|
| Zugang nur für vorgesehene Nutzer | Klassencode pro Klasse, sperrbar. Lehrpersonen-Code. Gruppen-Code mit Geräteschlüssel |
| Inhalte moderieren | Fester Rahmen vor jedem Prompt, im Rahmen-Test mit 11 problematischen und 2 normalen Prompts geprüft. Anthropic-Sicherheitsfilter (Ablehnungen zählen 0 Punkte und sind markiert). Wortfilter für Gruppennamen und Kartentexte. Gruppen einzeln sperrbar |
| Überwachen und Melden | Die Lehrperson ist anwesend und kann alle Prompts, Antworten, Bewertungen und Karten lesen. Antworten, bei denen der Wortfilter anschlägt, sind markiert. Kosten und Aufrufe pro Sitzung auf `/lehrer` |
| Anleitung zu sicherer Nutzung | Hinweise auf der Startseite, bei jedem Eingabefeld («Keine persönlichen Daten») und unter `/datenschutz` (dort auch die Beratung 147 von Pro Juventute) |
| Gesetze einhalten und öffentlich angeben | Seite `/datenschutz`. Es gelten das IDG des Kantons Zürich und die Vorgaben der Schule |
| Offenlegen, dass es eine KI ist | Startseite: «Hier antwortet eine KI (Claude von Anthropic)». Jede Antwort ist als «KI-Antwort» gekennzeichnet. Das Modell steht oben auf jeder Seite |

Anders als bei Mänschlich gibt sich hier keine KI als Mensch aus; es gibt auch keine Gespräche zwischen SuS.

## Tests

```bash
npm test                                         # Einheiten, API, Filter, Datenbank-Erweiterung (ohne API), 33 Tests
npm run test:simulation                          # ganze Klassen in 4 Szenarien über HTTP (ohne API)
node --env-file=.env test/vorab.mjs              # Vorab-Experiment: Tipp × Aufgabe, je 10 + 10, beide Modelle
node --env-file=.env test/vorab.mjs --ohne-rahmen --nur kontext-erklaerung,beispiel-quiz
node --env-file=.env test/rahmen.mjs             # problematische Prompts, je 3×, beide Modelle
```

### Probelauf von Hand mit simulierter Klasse

```bash
npm run lokal     # lokale Version auf http://localhost:3100 (Codes in .env.lokal, Schlüssel aus ../waechter/.env)
npm run klasse    # 5 simulierte Gruppen mit je zwei Geräten
```

Auf `/lehrer` eine Sitzung eröffnen und die Phasen durchklicken. Die simulierten Gruppen gründen sich, starten nach der Zuteilung, bewerten blind, spielen in der Phase «Runde 2» die zweite Runde mit getauschten Rollen und speichern in der Phase «Karten» ihre Karte. Sie selbst spielen in einem zweiten Browserfenster eine Gruppe. `.env.lokal` und `data/lokal.db` sind nicht im Repo.

Ergebnisse landen in `test/ergebnisse-*.json` (nicht im Repo), die Zusammenfassung steht in [docs/TESTERGEBNISSE.md](docs/TESTERGEBNISSE.md).

## Lizenz der Schrift

Atkinson Hyperlegible © Braille Institute of America, SIL Open Font License 1.1, eingebunden über das npm-Paket `@fontsource/atkinson-hyperlegible`.
