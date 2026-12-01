# Anleitung für die Lehrperson: eine Lektion mit «Promptmeischter»

Lektion 11 der Reihe «Künstliche Intelligenz», 45 Minuten, etwa 24 SuS in 6 Gruppen. Sie brauchen den Lehrpersonen-Code und den Klassencode (beide in der `.env` auf dem Server) und einen Beamer.

## Vor der Lektion (5 Minuten)

1. `https://promptmeischter.schaffner.xyz/lehrer` öffnen, Lehrpersonen-Code eingeben.
2. Bei der Klasse auf **«Neue Sitzung eröffnen»** klicken. Die Sitzung steht in der Phase «1 Zufall».
3. Einstellungen prüfen:
   - **Modell:** Claude Sonnet 5.5 (Standard). Haiku ist billiger, die Tipps wirken dort aber nicht stärker (siehe [TESTERGEBNISSE.md](TESTERGEBNISSE.md), Abschnitt 4). Das Modell lässt sich ändern, bis das erste Experiment startet.
   - **Durchläufe pro Variante:** 3. Mit 5 ist das Ergebnis sicherer, das Bewerten dauert aber fast doppelt so lange (10 statt 6 Antworten).
   - **zweiter Durchgang erlaubt:** erst einschalten, wenn Gruppen fertig sind und Zeit bleibt.
   - **Gruppennamen auf dem Poster:** aus (Standard).
4. Klassencode und Adresse `promptmeischter.schaffner.xyz` an die Tafel schreiben.
5. Gruppen planen: 6 Vierergruppen (zwei Paare). Bei 25 SuS gibt es eine Fünfergruppe (3 bauen, 2 bewerten oder umgekehrt). Bleiben zwei SuS übrig, bilden sie eine Zweiergruppe; die verbinden Sie über Kreuz (siehe unten).
6. Die Zuteilung überlegen. Empfehlung nach dem Vorab-Experiment:

| Gruppe | Tipp | Aufgabe | Was die Gruppe vermutlich findet |
|---|---|---|---|
| 1 | Kontext geben | Erklärung für 12-Jährige (Neuronales Netz) | hilft deutlich |
| 2 | Beispiel zeigen | Quiz mit 5 Fragen | hilft beim Format |
| 3 | Rolle geben | Erklärung für 12-Jährige | egal |
| 4 | Höflichkeit | E-Mail ans Sekretariat | egal |
| 5 | Belohnung versprechen | Vierzeiler mit Reim | egal (eher etwas schlechter) |
| 6 | KI schreibt den Prompt | E-Mail ans Sekretariat | egal, aber der Prompt wird lang |
| 7 | Schritt für Schritt | Rechen-Textaufgabe «Kino» | unsicher (siehe Abschluss) |
| 8 | Kontext geben | E-Mail ans Sekretariat | egal (der Grundprompt enthält schon alles) |

«Tipps zufällig verteilen» nimmt die erste passende Aufgabe jedes Tipps. Für die Empfehlung oben stellen Sie danach von Hand um, was nicht passt (★ = passende Aufgabe).

## Ablauf

| Min. | Phase | Was Sie tun | Was die SuS tun |
|---|---|---|---|
| 5 | **Einstieg** (Plenum) | Beamer: Startseite. Frage an die Klasse: Welche Prompt-Tipps kennen Sie aus dem Internet? Sammeln. «Heute testen wir sie fair: gleiche Aufgabe, nur eine Änderung, mehrmals, blind bewerten.» | zuhören, Tipps nennen |
| 4 | **Aufgabe 1: Zufall** (zu zweit, ein Gerät) | Phase **«1 Zufall»**. Auf `/lehrer` unter «Aufgabe 1: Zufall» einen schönen Durchgang **«Auf den Beamer»** legen (Witze und Zufallszahlen eignen sich gut). In der Beamer-Ansicht «Zufall» zeigen. | Klassencode, Prompt oder Vorschlag, **«3× fragen»**. Drei Antworten vergleichen: Was ist gleich, was anders? |
| 1 | Überleitung | «Ein Versuch beweist also nichts. Darum: mehrmals, und blind bewerten.» Gruppen bilden lassen. | Vierergruppen bilden |
| 18 | **Aufgabe 2: Experiment** (Vierergruppe = 2 Paare) | Phase **«2 Experiment»**. Sobald die Gruppen gegründet sind: zuteilen (Tabelle «Gruppen»). Bei Gruppen ohne zweites Gerät: **«Kleine Gruppen über Kreuz verbinden»**. Dann den Stand verfolgen (Spalte «Stand»), bei ⚠ «mehr als der Tipp» kurz zur Gruppe gehen. | Paar 1 gründet die Gruppe (Fantasiename) und **baut**: Grundprompt, dann Variante mit Tipp (die App zeigt, was sich geändert hat), «Experiment starten». Paar 2 tritt mit dem Gruppen-Code bei, liest die Kriterien und **bewertet** danach blind. Dann schauen beide das Ergebnis an. |
| 5 | **Aufgabe 3: Karte** (Gruppe) | Phase **«3 Karten»**. Laufende Experimente laufen weiter. | Urteil wählen (Hilft / Egal / Schadet), Beleg prüfen, «So geht's» schreiben, speichern |
| 10 | **Poster** (Plenum) | Phase **«4 Poster»**, **«Beamer-Ansicht»** → «Poster». Gruppe für Gruppe kurz vorstellen lassen. Entscheidet die Klasse um, auf `/lehrer` unter «Karten und Poster» die Karte mit ← → verschieben. | Karte vorstellen: Was haben wir getestet, was kam heraus, wie sicher sind wir? |
| 2 | **Abschluss** | Die Regel für einen fairen Test steht unten auf dem Poster. Frage: Was würden Sie anders machen, um sicherer zu sein? (Mehr Durchläufe, mehrere Aufgaben, andere Modelle.) | |

### Aufgabe 2 genauer (18 Minuten)

- **Minute 0–3: Gründen und Zuteilen.** Paar 1 gründet die Gruppe auf der Startseite. Paar 2 gibt auf dem eigenen Gerät den Klassencode ein und tritt mit dem Gruppen-Code bei (er steht gross auf der Gruppen-Seite von Paar 1). Sie teilen auf `/lehrer` Tipp und Aufgabe zu. Danach sehen beide Geräte ihren Tipp und ihre Aufgabe.
- **Minute 3–9: Bauen (Paar 1).**
  - Mit «Aufgabentext einfügen» kommt der Auftrag in den Grundprompt. Den Rest schreiben die SuS so, wie sie es im Alltag tun würden.
  - Dann «Grundprompt übernehmen» und nur den Tipp dazuschreiben («Tipp-Satz einfügen» hilft dabei).
  - Die App zeigt grün, was neu ist, und rot, was gestrichen wurde. Sie warnt, wenn mehr als der Tipp geändert wurde.
  - Beim Tipp «KI schreibt den Prompt»: «KI verbessern lassen» und den Vorschlag übernehmen.
  - Danach «Experiment starten». Die Antworten sind nach etwa 10–30 Sekunden da.
- **Minute 3–9: Vorbereiten (Paar 2).** Paar 2 liest die Kriterien und überlegt, was 3 Punkte verdient und was 0. Bei der Rechenaufgabe rechnet es die Aufgabe selbst. Dort gibt ein falsches Endergebnis 0 Punkte, ein richtiges 1–3 Punkte, je nachdem, wie klar die Antwort ist. Ein Rechenweg ist kein Muss: Auch eine Antwort mit nur dem Ergebnis kann 3 Punkte bekommen.
- **Minute 9–15: Blind bewerten (Paar 2).**
  - Die Antworten stehen gemischt und nur nummeriert da. Pro Antwort und Kriterium gibt Paar 2 0–3 Punkte. Die App zeigt Hinweise wie die Wortzahl.
  - Paar 1 darf zuschauen, aber nichts verraten. Es kennt die Antworten selbst nicht: Das Bau-Gerät zeigt sie erst nach der Bewertung.
  - Zum Schluss «Bewertung abschicken».
- **Minute 15–18: Ergebnis (beide Paare).**
  - Die App zeigt Mittelwerte, ein Streudiagramm (jeder Punkt eine Antwort), die Werte pro Kriterium und die aufgedeckten Antworten.
  - Dazu macht sie einen vorsichtigen Vorschlag fürs Urteil, z. B. «Unterschied 0.3 Punkte, die Werte streuen je etwa 1 Punkt → eher egal. Mit nur 3 Durchläufen ist das unsicher.»
  - Bei der Rechenaufgabe zeigt die App jetzt die Lösung. Das bewertende Paar kann eine Bewertung noch korrigieren.
- **Wer früher fertig ist:** «Mehr Durchläufe» (dieselben Prompts nochmals 3×, nur die neuen werden bewertet). Oder Sie erlauben den zweiten Durchgang («zweiter Durchgang erlaubt» auf `/lehrer`): Die Rollen tauschen, und Paar 2 baut einen neuen Grundprompt mit demselben Tipp.

### Kleine Gruppen

- **3 Personen:** 2 bauen, 1 bewertet (zwei Geräte). Alles wie bei vier.
- **5 Personen:** 3 bauen oder 3 bewerten, zwei Geräte.
- **2 Personen (ein Gerät):** Klicken Sie auf **«Kleine Gruppen über Kreuz verbinden»**. Zwei Zweiergruppen bewerten dann gegenseitig ihre Antworten. Bleibt eine Zweiergruppe allein, wird sie mit einer grösseren Gruppe verbunden; deren Bewerten-Gerät bewertet dann zwei Sätze. Von Hand geht das in der Spalte «Bewertung». Notlösung: «selbst (nicht blind)». Die Gruppe sieht dann, dass ihre Bewertung nicht blind war.

## Während der Lektion auf `/lehrer`

- **Kennzahlen:** Gruppen, mit Ergebnis, Karten, Aufrufe, Kosten, laufende Aufrufe (die App schickt höchstens 12 gleichzeitig, der Rest wartet).
- **Stand jeder Gruppe:** «wartet auf Zuteilung» → «baut» → «läuft 4/6» → «wird bewertet 3/6» → «Ergebnis da» → «Karte fertig».
- **⚠ mehr als der Tipp:** Die Gruppe hat beim Start mehr geändert als nur den Tipp. Mit der Maus über das Zeichen fahren, dann steht die Warnung da. Kein Problem für die App, aber ein guter Anlass für ein Gespräch über Fairness.
- **lesen:** Alle Prompts beider Varianten, Änderungen, Vorschläge der KI, alle Antworten mit Variante, Bewertungen und das Ergebnis.
- **Geräte:** ● = verbunden. Hat eine Gruppe das Gerät gewechselt (Laptop zu, Browserdaten gelöscht), auf «● Bauen» bzw. «● Bewerten» klicken und freigeben. Das nächste Gerät, das mit dem Gruppen-Code beitritt, übernimmt.
- **sperren:** Die Gruppe kann nichts mehr starten. Sie sieht den Hinweis auf ihrer Seite.
- **Karten und Poster:** ← → verschiebt eine Karte, «Text» korrigiert Tippfehler, «ausblenden» nimmt eine Karte vom Poster.

## Wenn etwas nicht klappt

| Problem | Lösung |
|---|---|
| Antworten kommen nicht, oder alle enden mit «Fehler» | Guthaben oder Ausgabenlimit in der Anthropic-Konsole prüfen. Auf `/lehrer` steht unter «laufen gerade», ob noch etwas wartet. |
| «Die Lehrperson hat Ihnen noch keinen Tipp zugeteilt» | Auf `/lehrer` zuteilen. Die Gruppen-Seite lädt von selbst neu. |
| Das zweite Gerät kommt nicht in die Gruppe («hat schon zwei Geräte») | Auf `/lehrer` das alte Gerät freigeben. |
| Niemand kann bewerten | Die Gruppe hat kein zweites Gerät: über Kreuz verbinden. |
| Eine Gruppe hat beim Grundprompt viel geändert (⚠) | Nachfragen und im Ergebnis besprechen. Neu starten geht im zweiten Durchgang. |
| Eine Antwort ist «an der Längengrenze abgeschnitten» | Kommt bei 2000 Tokens kaum vor. Die Antwort zählt trotzdem; im Plenum ansprechen. |
| Unpassender Gruppenname oder Kartentext | Grobe Beleidigungen filtert die App. Sonst die Karte mit «Text» korrigieren oder «ausblenden», die Gruppe falls nötig sperren. |

## Für die Diskussion am Poster (Stichworte)

- **Kontext und Beispiel helfen, weil dem Modell Information fehlt.** Ein Modell kann nicht wissen, dass die Erklärung für ein 12-jähriges Kind sein soll oder in welchem Format das Quiz sein soll. Kontext hilft nicht mehr, wenn schon alles im Grundprompt steht (E-Mail).
- **Rolle, Höflichkeit und Belohnung sind bei heutigen Modellen meist egal.** Sie stammen aus der Zeit früherer Modelle. Höflichkeit schadet nicht und ist trotzdem eine gute Gewohnheit.
- **«KI schreibt den Prompt»** gibt lange, ordentliche Prompts. Sie enthalten aber eigene Ideen der KI (Begründungen, Platzhalter, Weiterleitung). Wer bestimmt dann, was rauskommt?
- **«Schritt für Schritt»** (falls getestet oder als Vorführung): Heutige Modelle rechnen meist von selbst vor. Problematisch wird es erst, wenn man «Gib nur das Ergebnis an» schreibt. Dann hängt es davon ab, wo der Tipp steht, und er kann sogar schaden (siehe TESTERGEBNISSE 3b).
- **Unsicherheit:** Mit 3 Durchläufen ist ein Urteil wackelig. Wie oft hätte die Gruppe mit einem einzigen Versuch das Gegenteil gefunden?
- **Was heisst fair?** Gleiche Aufgabe, nur eine Änderung, mehrmals, blind bewerten. Wo im Alltag (Werbung, Social Media, «dieser Trick verdoppelt …») fehlt einer dieser Punkte?

## Nach der Lektion

1. **Poster herunterladen:** Auf `/lehrer` unter «Karten und Poster»:
   - **PDF A2:** für den Copyshop oder einen grossen Drucker.
   - **PDF 2 × A3:** am Schuldrucker auf A3 quer, **Skalierung 100 % («Tatsächliche Grösse»)**. Blatt 2 unten hinlegen und Blatt 1 so darüberkleben, dass die Kreuze (Passmarken) links und rechts übereinanderliegen. Die Überlappung ist 1 cm.
   - **Karten A5/A4:** jede Karte einzeln, z. B. für eine Pinnwand.
2. **«Lektion beenden»:** Es gibt keine Modellaufrufe mehr. Die Gruppen sehen ihre Ergebnisse bis zur Löschung.
3. **«Jetzt alles löschen»:** wenn das PDF gespeichert ist. Zum Bestätigen den Klassennamen eingeben. Ohne diesen Klick löscht die App alles automatisch 7 Tage nach Eröffnung der Sitzung.

## Probelauf vor der ersten Lektion

Auf dem Laptop im Ordner der App:

```bash
npm run lokal
```

```bash
npm run klasse
```

Dann `http://localhost:3100/lehrer` öffnen (Codes in `.env.lokal`) und eine Sitzung eröffnen. Fünf simulierte Gruppen gründen sich, warten auf die Zuteilung, starten in der Phase «Experiment», bewerten blind und speichern in der Phase «Karten» ihre Karten. Sie selbst spielen in einem zweiten Browserfenster (oder auf dem Handy im selben WLAN) eine Gruppe und klicken die Phasen durch. Das echte Modell kostet dabei etwa 0.30 USD.
