# Anleitung für die Lehrperson: eine Lektion mit «Promptmeischter»

Lektion 11 der Reihe «Künstliche Intelligenz», 45 Minuten, etwa 24 SuS in 6 Gruppen. Sie brauchen den Lehrpersonen-Code und den Klassencode (beide in der `.env` auf dem Server) und einen Beamer.

Die Lektion hat zwei Runden:
- **Runde 1 «Tipp testen»:** Jede Gruppe testet einen Internet-Tipp fair: gleiche Aufgabe, nur eine Änderung, mehrmals, blind bewerten.
- **Runde 2 «Schlagen Sie Ihren Grundprompt»:** Die Gruppe verbessert ihren Grundprompt mit Kontext und Beispiel. So erlebt jede Gruppe, wie ein guter Prompt eine Antwort besser macht, auch wenn ihr Tipp «egal» war.

## Vor der Lektion (5 Minuten)

1. `https://promptmeischter.schaffner.xyz/lehrer` öffnen, Lehrpersonen-Code eingeben.
2. Bei der Klasse auf **«Neue Sitzung eröffnen»** klicken. Die Sitzung steht in der Phase «1 Zufall».
3. Einstellungen prüfen:
   - **Modell:** Claude Sonnet 5.5 (Standard). Haiku ist billiger, die Tipps wirken dort aber nicht stärker (siehe [TESTERGEBNISSE.md](TESTERGEBNISSE.md), Abschnitt 4). Das Modell lässt sich ändern, bis das erste Experiment startet.
   - **Durchläufe pro Variante:** 3. Mit 5 ist das Ergebnis sicherer, das Bewerten dauert aber fast doppelt so lange (10 statt 6 Antworten). Für Runde 2 können Sie auf 2 zurückstellen, wenn die Zeit knapp ist (siehe «Reicht die Zeit?»).
   - **Runde 2 verwenden:** ein (Standard). Ausgeschaltet verschwindet die Phase «3 Runde 2».
   - **Gruppennamen auf dem Poster:** aus (Standard).
4. Klassencode und Adresse `promptmeischter.schaffner.xyz` an die Tafel schreiben. Der Klassencode steht auf `/lehrer` gross unter dem Klassennamen und in der Beamer-Ansicht «Zufall», solange noch kein Durchgang auf dem Beamer liegt.
5. Gruppen planen: 6 Vierergruppen (zwei Paare). Bei 25 SuS gibt es eine Fünfergruppe (3 bauen, 2 bewerten oder umgekehrt). Bleiben zwei SuS übrig, bilden sie eine Zweiergruppe; die verbinden Sie über Kreuz (siehe unten). **Tipp:** Die Gruppen schon vor der Lektion festlegen, das spart in Runde 1 zwei bis drei Minuten.
6. Die Zuteilung überlegen. Empfehlung nach dem Vorab-Experiment (Grundprompt kurz, wie im Alltag, damit es keine «Decke» gibt):

| Gruppe | Tipp | Aufgabe | Was die Gruppe vermutlich findet |
|---|---|---|---|
| 1 | Kontext geben | Erklärung für 12-Jährige (Neuronales Netz) | hilft deutlich |
| 2 | Beispiel zeigen | Quiz mit 5 Fragen | hilft beim Format |
| 3 | Rolle geben | Erklärung für 12-Jährige | hilft bei der Verständlichkeit: Die Rolle «Primarlehrerin» liefert versteckt Kontext |
| 4 | Höflichkeit | E-Mail ans Sekretariat | egal |
| 5 | Belohnung versprechen | Vierzeiler mit Reim | egal |
| 6 | KI schreibt den Prompt | E-Mail ans Sekretariat | hilft bei der Länge, aber die KI erfindet keine Fakten dazu |
| 7 | Höflichkeit | Quiz mit 5 Fragen | egal |
| 8 | Rolle geben | E-Mail ans Sekretariat | egal |

«Tipps zufällig verteilen» nimmt die erste passende Aufgabe jedes Tipps. Für die Empfehlung oben stellen Sie danach von Hand um, was nicht passt (★ = passende Aufgabe). Nicht empfohlen: «KI schreibt den Prompt» beim Quiz (die KI verlangt 10 statt 5 Fragen, die Antworten werden zu lang) und «Schritt für Schritt» (besser als Vorführung, siehe unten).

## Ablauf

| Min. | Phase | Was Sie tun | Was die SuS tun |
|---|---|---|---|
| 5 | **Einstieg** (Plenum) | Beamer: Startseite. Frage an die Klasse: Welche Prompt-Tipps kennen Sie aus dem Internet? Sammeln. «Heute testen wir sie fair: gleiche Aufgabe, nur eine Änderung, mehrmals, blind bewerten.» | zuhören, Tipps nennen |
| 3 | **Zufall** (zu zweit, ein Gerät) | Phase **«1 Zufall»**. Einen schönen Durchgang **«Auf den Beamer»** legen. Währenddessen gründen die Gruppen sich schon, und Sie teilen zu. | Klassencode, Prompt oder Vorschlag, **«3× fragen»**, vergleichen. «Ein Versuch beweist also nichts.» |
| 15 | **Runde 1: Tipp testen** (Vierergruppe = 2 Paare) | Phase **«2 Runde 1»**. Zuteilen (falls noch nicht), kleine Gruppen über Kreuz verbinden, den Stand verfolgen, bei ⚠ kurz zur Gruppe. | Paar 1 baut, Paar 2 bewertet blind, beide schauen das Ergebnis an. |
| 8 | **Runde 2: Grundprompt schlagen** | Phase **«3 Runde 2»**. Kurz ansagen: «Jetzt so gut wie möglich: Kontext und Beispiel. Rollen tauschen.» | Paar 2 baut den verbesserten Prompt, Paar 1 bewertet blind. |
| 4 | **Karte** (Gruppe) | Phase **«4 Karten»**. Laufende Durchgänge laufen weiter. | Urteil wählen, Beleg prüfen, «So geht's» und «Und so ging's besser» ausfüllen, speichern |
| 8 | **Poster** (Plenum) | Phase **«5 Poster»**, **«Beamer-Ansicht»** → «Poster». Gruppe für Gruppe kurz vorstellen lassen, falls nötig Karten mit ← → verschieben. | Karte vorstellen: Was haben wir getestet, was kam heraus, wie sicher sind wir? Und: Was hat in Runde 2 geholfen? |
| 2 | **Abschluss** | Die Regel für einen fairen Test steht unten auf dem Poster. Frage: Was würden Sie anders machen, um sicherer zu sein? | |

### Runde 1 genauer (15 Minuten)

- **Minute 0–2: Gründen und Zuteilen.** Paar 1 gründet die Gruppe auf der Startseite. Paar 2 tritt auf dem eigenen Gerät mit dem Gruppen-Code bei. Sie teilen auf `/lehrer` Tipp und Aufgabe zu. Am schnellsten geht das, wenn die Gruppen sich schon während der Zufall-Phase gründen.
- **Minute 2–6: Bauen (Paar 1).**
  - **«Alltags-Prompt einfügen»** setzt einen kurzen Prompt ein, wie man ihn im Alltag schreibt, z. B. «Schreib dem Sekretariat, dass ich nicht in den Sport kann.» Der Grundprompt darf Lücken haben; sonst können Tipps gar nichts zeigen (siehe «Decke» unten).
  - Dann «Grundprompt übernehmen» und nur den Tipp dazuschreiben («Tipp-Satz einfügen» hilft dabei).
  - Die App zeigt grün, was neu ist, und rot, was gestrichen wurde. Sie warnt, wenn mehr als der Tipp geändert wurde.
  - Beim Tipp «KI schreibt den Prompt»: «KI verbessern lassen» und den Vorschlag übernehmen.
  - Danach «Experiment starten». Die Antworten sind nach etwa 10–30 Sekunden da.
- **Minute 2–6: Vorbereiten (Paar 2).** Paar 2 liest die Kriterien und überlegt, was 3 Punkte verdient und was 0. Bei der Rechenaufgabe rechnet es die Aufgabe selbst: Ein falsches Endergebnis gibt 0 Punkte, ein richtiges 1–3 Punkte, je nachdem, wie klar die Antwort ist.
- **Minute 6–12: Blind bewerten (Paar 2).** Die Antworten stehen gemischt und nur nummeriert da. Pro Antwort und Kriterium 0–3 Punkte. Paar 1 darf zuschauen, aber nichts verraten; es kennt die Antworten selbst nicht. Zum Schluss «Bewertung abschicken».
- **Minute 12–15: Ergebnis (beide Paare).**
  - Die App zeigt Mittelwerte, ein Streudiagramm, die Werte pro Kriterium und die aufgedeckten Antworten.
  - Dazu macht sie einen vorsichtigen Vorschlag fürs Urteil.
  - **Decke:** Haben beide Varianten im Mittel mindestens 2.7 (oder höchstens 0.3) Punkte, zeigt die App: «Beide Varianten haben fast die volle Punktzahl. Ihr Test konnte kaum einen Unterschied zeigen.» Sie schlägt dann **«nicht messbar»** vor. Das passiert vor allem, wenn der Grundprompt schon alles enthält.

### Runde 2 genauer (8 Minuten)

- Sie schalten auf **«3 Runde 2»**. Bei jeder Gruppe, deren Runde 1 fertig ist, erscheint «Runde 2 beginnen». Runde 1 läuft bei langsameren Gruppen weiter.
- **Rollen tauschen:** Jetzt baut das Gerät «Bewerten» (Paar 2), das Gerät «Bauen» (Paar 1) bewertet blind. Bei Zweiergruppen über Kreuz baut wieder dasselbe Gerät, und die Partnergruppe bewertet.
- **Bauen (etwa 3 Minuten):** Der Grundprompt aus Runde 1 ist fest. Den verbesserten Prompt darf Paar 2 frei umschreiben. Die App zeigt kurz, was erlaubt und sinnvoll ist: **Kontext** (für wen, wofür, Format, Länge) und ein **Beispiel**, mit je einem Mini-Beispiel passend zur Aufgabe. Mit Häkchen gibt die Gruppe an, was sie verwendet hat (kommt auf die Karte).
- **Laufen und bewerten (etwa 4 Minuten):** Grundprompt und verbesserter Prompt laufen je N× **neu** und werden gemischt. Gleiche Kriterien wie in Runde 1.
- **Ergebnis (etwa 1 Minute):** «Haben Sie Ihren Grundprompt geschlagen?» mit Zahlen und Streudiagramm. Runde 2 zählt **nicht** zum Urteil über den Tipp.
- **Ehrlich zur Blindheit:** Paar 1 hat in Runde 1 die aufgedeckten Antworten des Grundprompts gesehen und kann deren Stil wiedererkennen (z. B. lange Fachtexte). Die App verrät nichts, aber ganz blind ist das nicht. Eine gute Frage für die Klasse: Wie könnte man das noch fairer machen? (Antwort: eine andere Gruppe bewerten lassen.)

### Karte und Poster

- Die Karte zeigt automatisch die Aufgabe: «Höflichkeit · egal bei der E-Mail» statt nur «egal».
- **Urteile:** Hilft, Egal, Schadet und **Nicht messbar** (bei Decke).
- **«Und so ging's besser:»** kommt aus Runde 2, z. B. «Mit Kontext und Beispiel: von 1.3 auf 2.6 Punkte», dazu ein kurzes Stück aus dem verbesserten Prompt (vorausgefüllt, höchstens 150 Zeichen, mit Wortfilter).
- **Poster:** drei Spalten Hilft · Egal · Schadet. Karten «nicht messbar» stehen in einem schmalen Band unten, über der Zeile «Gleiche Aufgabe · nur eine Änderung · mehrmals · blind bewerten». Ohne solche Karten fehlt das Band.

### Reicht die Zeit?

**Das Warten auf das Modell ist nicht der Engpass.** Im Vorab-Experiment brauchte Sonnet pro Antwort 4 s (E-Mail), 8 s (Erklärung) und 11 s (Quiz), die verbesserten Prompts in Runde 2 nur 1–5 s. Bei 6 Gruppen mit je 6 Aufrufen (höchstens 12 gleichzeitig) sind alle Antworten nach etwa 20–40 Sekunden da.

**Eng wird das Lesen beim Bewerten.** Ohne Kontext schreibt das Modell lange Antworten:

| Aufgabe | Wörter pro Antwort (Grundprompt) | 6 Antworten lesen und bewerten |
|---|---|---|
| Vierzeiler | etwa 170 (oft mehrere Strophen) | 2–3 Minuten |
| E-Mail | etwa 150 | 3–4 Minuten |
| Erklärung | etwa 300 | 4–5 Minuten |
| Quiz | etwa 450 | 6–8 Minuten |

Meine Einschätzung zu Ihrem Vorschlag (Einstieg 5 · Zufall 3 · Runde 1 15 · Runde 2 8 · Karte 4 · Poster 8 · Abschluss 2):
- **Runde 1 in 15 Minuten** geht, wenn die Gruppen vorher feststehen und während der Zufall-Phase gegründet und zugeteilt werden. Für die Quiz-Gruppen wird es knapp.
- **Runde 2 in 8 Minuten** ist knapp. Bauen 3 Minuten, Warten unter 1 Minute, Bewerten 3–4 Minuten, Ergebnis 1 Minute. Das geht beim Vierzeiler und bei der E-Mail. Beim Quiz und bei der Erklärung reicht es nur, wenn Sie vor Runde 2 auf **2 Durchläufe** zurückstellen (4 statt 6 Antworten). Mein Vorschlag: auf 2 stellen, sobald Sie auf «3 Runde 2» schalten.
- **Puffer:** Wenn es eng wird, das Poster auf 6 Minuten kürzen (nur drei Gruppen stellen vor, die anderen Karten sieht man am Beamer).

## Kleine Gruppen

- **3 Personen:** 2 bauen, 1 bewertet (zwei Geräte). Alles wie bei vier.
- **5 Personen:** 3 bauen oder 3 bewerten, zwei Geräte.
- **2 Personen (ein Gerät):** Klicken Sie auf **«Kleine Gruppen über Kreuz verbinden»**. Zwei Zweiergruppen bewerten dann gegenseitig ihre Antworten, auch in Runde 2. Bleibt eine Zweiergruppe allein, wird sie mit einer grösseren Gruppe verbunden; deren Gerät bewertet dann zwei Sätze. Von Hand geht das in der Spalte «Bewertung». Notlösung: «selbst (nicht blind)».

## Während der Lektion auf `/lehrer`

- **Kennzahlen:** Gruppen, mit Ergebnis, Karten, Aufrufe, Kosten, laufende Aufrufe.
- **Stand jeder Gruppe:** «wartet auf Zuteilung» → «baut» → «läuft 4/6» → «wird bewertet 3/6» → «Ergebnis da» → «baut (Runde 2)» → … → «Karte fertig».
- **Ergebnis:** Runde 1 (ohne · mit → Vorschlag) und darunter Runde 2 (Grundprompt → verbessert).
- **⚠ mehr als der Tipp:** Die Gruppe hat in Runde 1 mehr geändert als nur den Tipp. Mit der Maus über das Zeichen fahren, dann steht die Warnung da.
- **lesen:** Alle Prompts beider Runden, Änderungen, Vorschläge der KI, alle Antworten mit Variante, Bewertungen und das Ergebnis.
- **Geräte:** ● = verbunden. Hat eine Gruppe das Gerät gewechselt, auf «● Bauen» bzw. «● Bewerten» klicken und freigeben.
- **sperren:** Die Gruppe kann nichts mehr starten.
- **Karten und Poster:** ← → verschiebt eine Karte (auch ins Band «nicht messbar»), «Text» korrigiert Tippfehler, «ausblenden» nimmt eine Karte vom Poster.

## Wenn etwas nicht klappt

| Problem | Lösung |
|---|---|
| Antworten kommen nicht, oder alle enden mit «Fehler» | Guthaben oder Ausgabenlimit in der Anthropic-Konsole prüfen. Auf `/lehrer` steht unter «laufen gerade», ob noch etwas wartet. |
| «Die Lehrperson hat Ihnen noch keinen Tipp zugeteilt» | Auf `/lehrer` zuteilen. Die Gruppen-Seite lädt von selbst neu. |
| Das zweite Gerät kommt nicht in die Gruppe | Auf `/lehrer` das alte Gerät freigeben. |
| Niemand kann bewerten | Die Gruppe hat kein zweites Gerät: über Kreuz verbinden. |
| «Runde 2 beginnen» erscheint nicht | Runde 1 der Gruppe ist noch nicht fertig bewertet, die Phase steht nicht auf «3 Runde 2» (oder «4 Karten»), oder «Runde 2 verwenden» ist aus. |
| Beide Varianten haben fast volle Punktzahl | Das ist die Decke: Der Grundprompt enthielt schon alles. Urteil «nicht messbar». In Runde 2 trotzdem verbessern lassen. |
| Unpassender Gruppenname oder Kartentext | Grobe Beleidigungen filtert die App. Sonst die Karte mit «Text» korrigieren oder «ausblenden», die Gruppe falls nötig sperren. |

## Für die Diskussion am Poster (Stichworte)

- **Kontext und Beispiel helfen, weil dem Modell Information fehlt.** Das zeigt Runde 2 bei jeder Aufgabe: Im Vorab-Experiment stieg die Punktzahl von etwa 1.0–1.8 auf 2.5–3.0.
- **Auch eine Rolle kann helfen, aber nur, wenn sie versteckt Kontext liefert.** «Du bist eine erfahrene Primarlehrerin» sagt dem Modell: für Kinder, einfach. Bei der Erklärung hilft das (Verständlichkeit 1.0 → 2.3), bei der E-Mail nicht. Die Länge bleibt trotzdem viel zu lang: Was fehlt, muss man sagen.
- **Höflichkeit und Belohnung sind bei heutigen Modellen egal.** Höflichkeit schadet nicht und ist trotzdem eine gute Gewohnheit.
- **«KI schreibt den Prompt»** fügt Format und Ton dazu, aber keine Fakten, die nur Sie kennen (drei Wochen, Arztzeugnis). Und manchmal eigene Ideen: Beim Quiz verlangte sie 10 statt 5 Fragen. Wer bestimmt dann, was rauskommt?
- **Decke:** «Egal» heisst nur dann egal, wenn der Test überhaupt einen Unterschied hätte zeigen können. Steht schon alles im Grundprompt, ist das Ergebnis «nicht messbar».
- **«Schritt für Schritt»** (als Vorführung): Heutige Modelle rechnen meist von selbst vor. Problematisch wird es erst mit «Gib nur das Ergebnis an» (siehe TESTERGEBNISSE 3b).
- **Unsicherheit:** Mit 3 Durchläufen ist ein Urteil wackelig. Wie oft hätte die Gruppe mit einem einzigen Versuch das Gegenteil gefunden?
- **Was heisst fair?** Gleiche Aufgabe, nur eine Änderung, mehrmals, blind bewerten. Wo im Alltag fehlt einer dieser Punkte?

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

Dann `http://localhost:3100/lehrer` öffnen (Codes in `.env.lokal`) und eine Sitzung eröffnen. Fünf simulierte Gruppen gründen sich, warten auf die Zuteilung, spielen Runde 1 in der Phase «2 Runde 1», Runde 2 mit getauschten Rollen in der Phase «3 Runde 2» und speichern in der Phase «4 Karten» ihre Karten. Sie selbst spielen in einem zweiten Browserfenster (oder auf dem Handy im selben WLAN) eine Gruppe und klicken die Phasen durch. Das echte Modell kostet dabei etwa 0.50 USD.
