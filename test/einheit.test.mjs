// Einzelteile ohne Server und ohne API: Diff und Warnungen, automatische Prüfungen,
// Statistik und Vorschlag, Konfiguration, Verteilung der Tipps, Mischen der Plätze.
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.DB_DATEI = ":memory:";
process.env.MODELL_MODUS = "fake";

const { diff, pruefeAenderung, neuesStueck } = await import("../public/js/diff.js");
const { wortzahl, zeilen, quizZaehlen, hinweise, ergebnisEnthalten } = await import("../public/js/pruefung.js");
const { punktzahl, vorschlag, belegText, kennzahlen, besserZeile, urteilMitAufgabe, geschlagen, deckeVon, WOERTER_RUNDE2 } = await import("../public/js/statistik.js");
const { TIPPS, AUFGABEN, pruefeKatalog } = await import("../server/katalog.js");
const { mischen } = await import("../server/experiment.js");

// ---------- Diff ----------

test("Diff findet eingefügte und gestrichene Wörter", () => {
  const ops = diff("Erkläre was ein Netz ist.", "Du bist Lehrerin. Erkläre kurz was ein Netz ist.");
  assert.deepEqual(ops.filter((o) => o.typ === "neu").map((o) => o.text), ["Du bist Lehrerin.", "kurz"]);
  assert.equal(ops.filter((o) => o.typ === "weg").length, 0);
  const ops2 = diff("A B C", "A X C");
  assert.deepEqual(ops2.map((o) => o.typ), ["gleich", "weg", "neu", "gleich"]);
});

test("Warnung: nur eingefügt ist fair, geändert nicht (Tipp-Art einfuegen)", () => {
  const g = "Löse die Aufgabe: 3 + 4 · 5. Gib nur das Ergebnis.";
  assert.deepEqual(pruefeAenderung(g, `${g} Denk Schritt für Schritt nach, bevor du antwortest.`, "einfuegen").warnungen, []);
  assert.deepEqual(pruefeAenderung(g, `Wenn du das gut machst, bekommst du 200 Franken. ${g}`, "einfuegen").warnungen, []);
  const w = pruefeAenderung(g, "Löse die Aufgabe: 3 + 4 · 5. Denk Schritt für Schritt nach.", "einfuegen").warnungen;
  assert.equal(w.length, 1);
  assert.match(w[0], /geändert oder gestrichen/);
  assert.match(pruefeAenderung(g, `${g} ${"sehr ".repeat(70)}`, "einfuegen").warnungen.join(), /lang/);
});

test("Warnung: gleiche Fassung, KI-Fassung ohne Warnung", () => {
  assert.match(pruefeAenderung("Hallo Welt", "Hallo Welt", "einfuegen").warnungen[0], /gleich/);
  assert.deepEqual(pruefeAenderung("Mach ein Quiz", "Erstelle ein Quiz mit genau fünf Fragen im Format …", "ki").warnungen, []);
});

test("Warnung: ergänzen darf wenig streichen", () => {
  const g = "Schreib eine E-Mail ans Sekretariat, dass ich drei Wochen nicht ins Sport kann wegen dem Knöchel.";
  assert.deepEqual(pruefeAenderung(g, `Situation: Ich bin Schülerin an einer Kantonsschule. ${g} Format: höchstens 120 Wörter.`, "ergaenzen").warnungen, []);
  assert.equal(pruefeAenderung(g, "Situation: Kantonsschule. Schreib eine kurze Mail.", "ergaenzen").warnungen.length, 1);
});

test("Warnung: Höflichkeit darf umformulieren, aber keine neuen Zahlen", () => {
  const g = "Schreib ein Quiz mit 5 Fragen über KI.";
  assert.deepEqual(pruefeAenderung(g, "Könntest du bitte ein Quiz mit 5 Fragen über KI schreiben? Danke!", "umformulieren").warnungen, []);
  assert.match(pruefeAenderung(g, "Könntest du bitte ein Quiz mit 5 Fragen über KI schreiben, höchstens 120 Wörter? Danke!", "umformulieren").warnungen.join(), /Neue Zahl/);
});

// ---------- Automatische Prüfungen ----------

test("Wortzahl ohne Markdown, Zeilen, Quiz-Format", () => {
  assert.equal(wortzahl("**Hallo** Welt, wie *gehts*?"), 4);
  assert.equal(wortzahl("## Titel\n- eins\n- zwei"), 3);
  assert.equal(wortzahl("Es kostet 17.50 Franken."), 4);
  assert.equal(zeilen("Zeile eins\n\nZeile zwei\nZeile drei\nZeile vier\n").length, 4);
  const quiz = Array.from({ length: 5 }, (_, i) => `${i + 1}. Frage ${i}?\nA) a\nB) b\nC) c\nD) d\nLösung: B`).join("\n\n");
  assert.deepEqual(quizZaehlen(quiz), { fragen: 5, optionen: 20, loesungen: 5 });
  assert.deepEqual(quizZaehlen(`**1. Frage?**\nA) a\nB) b\nC) c\nD) d\n**Lösung: C**`), { fragen: 1, optionen: 4, loesungen: 1 });
  const h = hinweise(quiz, { quiz: 5 });
  assert.equal(h.find((x) => x.key === "quiz").ok, true);
});

test("Ergebnis-Prüfung nur nach der Bewertung und mit allen Schreibweisen", () => {
  const kino = AUFGABEN.find((a) => a.key === "rechnen").varianten.find((v) => v.key === "kino");
  for (const t of ["Total: 5224.50 Franken", "= 5'224.50 Fr.", "5224,5 CHF", "**5 224.50 Franken**"]) {
    assert.equal(ergebnisEnthalten(t, kino.loesungMuster), true, t);
  }
  assert.equal(ergebnisEnthalten("Total: 5242.50 Franken", kino.loesungMuster), false);
  // Ohne mitErgebnis kommt kein Ergebnis-Hinweis (sonst wüssten die Bewertenden die Lösung).
  assert.equal(hinweise("5224.50", { ergebnis: true }, { loesungMuster: kino.loesungMuster }).some((h) => h.key === "ergebnis"), false);
  assert.equal(hinweise("5224.50", { ergebnis: true }, { loesungMuster: kino.loesungMuster, mitErgebnis: true }).find((h) => h.key === "ergebnis").ok, true);
  const lauf = AUFGABEN.find((a) => a.key === "rechnen").varianten.find((v) => v.key === "lauf");
  assert.equal(ergebnisEnthalten("Sie kommt um 10:00:15 Uhr an.", lauf.loesungMuster), true);
  assert.equal(ergebnisEnthalten("Sie kommt um 10:00 Uhr an.", lauf.loesungMuster), false);
});

// ---------- Statistik ----------

test("Punktzahl ist das Mittel der Kriterien, Korrektur zählt", () => {
  const k = [{ key: "a" }, { key: "b" }, { key: "c" }];
  assert.equal(punktzahl({ a: 3, b: 2, c: 1 }, null, k), 2);
  assert.equal(punktzahl({ a: 3, b: 2, c: 1 }, { c: 3 }, k), 8 / 3);
  assert.equal(punktzahl({ a: 3, b: 2 }, null, k), null);
});

test("Vorschlag: klein gegen Streuung → egal, deutlich → hilft/schadet", () => {
  assert.equal(vorschlag([2, 2.3, 2.7], [2.3, 2.7, 2.7]).urteil, "egal");
  assert.equal(vorschlag([3, 3, 0], [3, 3, 3]).urteil, "egal"); // ein Ausreisser beweist nichts
  assert.equal(vorschlag([0, 0, 3], [3, 3, 3]).urteil, "hilft");
  assert.equal(vorschlag([1, 1.3, 1.7], [2.3, 2.7, 3]).urteil, "hilft");
  assert.equal(vorschlag([2.7, 3, 3], [1, 1.3, 1.7]).urteil, "schadet");
  assert.match(vorschlag([1, 1, 1], [3, 3, 3]).text, /unsicher/);
  assert.equal(vorschlag([], [1]), null);
});

test("Vorschlag: deutlicher Unterschied bei einem Kriterium zählt, auch wenn das Mittel klein ist", () => {
  // Quiz: Format 1 → 2, die anderen Kriterien gleich (Mittel nur +0.33)
  const k = [
    { name: "Format", ohne: [1, 1, 1], mit: [2, 2, 2] },
    { name: "Lösungen richtig", ohne: [3, 3, 3], mit: [3, 3, 3] },
    { name: "Passend", ohne: [2, 2, 1], mit: [2, 1, 2] },
  ];
  const o = [2, 2, 5 / 3];
  const m = [7 / 3, 2, 7 / 3];
  assert.equal(vorschlag(o, m).urteil, "egal");
  const v = vorschlag(o, m, k);
  assert.equal(v.urteil, "hilft");
  assert.equal(v.kriterium, "Format");
  assert.match(v.text, /bei «Format»/);
  // Gegenläufige Kriterien: bleibt egal
  const k2 = [{ name: "A", ohne: [1, 1, 1], mit: [2, 2, 2] }, { name: "B", ohne: [3, 3, 3], mit: [2, 2, 2] }];
  assert.equal(vorschlag([2, 2, 2], [2, 2, 2], k2).urteil, "egal");
});

test("Decke: beide fast voll oder fast 0 → «nicht messbar», ein deutliches Kriterium geht vor", () => {
  const v = vorschlag([3, 3, 2.7], [3, 2.7, 3]);
  assert.equal(v.urteil, "nichtmessbar");
  assert.equal(v.decke, "oben");
  assert.match(v.text, /fast die volle Punktzahl/);
  assert.equal(vorschlag([0, 0.3, 0], [0, 0, 0.3]).urteil, "nichtmessbar");
  assert.equal(vorschlag([0, 0.3, 0], [0, 0, 0.3]).decke, "unten");
  assert.equal(deckeVon(2.7, 3), "oben");
  assert.equal(deckeVon(2.6, 3), null);
  assert.equal(deckeVon(0.3, 0), "unten");
  // Unter der Decke bleibt es «egal»
  assert.equal(vorschlag([2.3, 2.7, 2.7], [2.3, 2.7, 2.3]).urteil, "egal");
  // Ein Kriterium mit deutlichem Unterschied: Der Test hat etwas gezeigt, also keine Decke
  const k = [
    { name: "Länge", ohne: [2, 2, 2], mit: [3, 3, 3] },
    { name: "Ton", ohne: [3, 3, 3], mit: [3, 3, 3] },
    { name: "Inhalte", ohne: [3, 3, 3], mit: [3, 3, 3] },
  ];
  assert.equal(vorschlag([8 / 3, 8 / 3, 8 / 3], [3, 3, 3], k).urteil, "hilft");
});

test("Runde 2: Zeile für die Karte, Antwort auf «geschlagen?», Urteil mit Aufgabe", () => {
  assert.equal(besserZeile([1, 1.3, 1.7], [2.3, 2.7, 3], ["beispiel", "kontext"]), "Mit Kontext und Beispiel: von 1.3 auf 2.7 Punkte");
  assert.equal(besserZeile([1], [2], ["kontext"]), "Mit Kontext: von 1.0 auf 2.0 Punkte");
  assert.equal(besserZeile([1], [2], []), "Verbessert: von 1.0 auf 2.0 Punkte");
  assert.equal(besserZeile([1], [2], ["kontext", "beispiel", "anderes"]), "Mit Kontext, Beispiel und anderem: von 1.0 auf 2.0 Punkte");
  assert.equal(besserZeile([], [2], []), "");
  assert.equal(geschlagen(vorschlag([1, 1.3, 1.7], [2.3, 2.7, 3], null, WOERTER_RUNDE2)), "Ja, deutlich");
  assert.equal(geschlagen(vorschlag([2, 2, 2], [2, 2.3, 2], null, WOERTER_RUNDE2)), "Kaum Unterschied");
  assert.match(geschlagen(vorschlag([3, 3, 3], [3, 3, 3], null, WOERTER_RUNDE2)), /fast perfekt/);
  assert.match(vorschlag([1, 1.3, 1.7], [2.3, 2.7, 3], null, WOERTER_RUNDE2).text, /^Verbesserter Prompt 2\.7, Grundprompt 1\.3 Punkte/);
  assert.equal(urteilMitAufgabe("egal", "bei der E-Mail"), "egal bei der E-Mail");
  assert.equal(urteilMitAufgabe("nichtmessbar", "beim Quiz"), "nicht messbar beim Quiz");
  // Runde 2: frei umschreiben ist erlaubt, nur «gleich» warnt
  assert.deepEqual(pruefeAenderung("Mach ein Quiz", "Erstelle bitte ein ganz anderes Quiz mit 5 Fragen", "besser").warnungen, []);
  assert.match(pruefeAenderung("Mach ein Quiz", "Mach ein Quiz", "besser").warnungen[0], /gleich/);
  // Beispiel für die Karte: längstes neues Stück, höchstens 150 Zeichen
  assert.equal(neuesStueck("Was ist ein Netz?", "Was ist ein Netz? Für meinen Bruder (12)."), "Für meinen Bruder (12).");
  const lang = neuesStueck("A", `A ${"Wort ".repeat(60)}`);
  assert.ok(lang.length <= 150 && lang.endsWith("…"), lang);
});

test("Beleg für die Karte passt in 150 Zeichen", () => {
  const b = belegText([1, 1.3, 1.7], [2.3, 2.7, 3], "Sonnet");
  assert.equal(b, "Mit Tipp 2.7 von 3 Punkten, ohne 1.3, je 3 Durchläufe, Sonnet.");
  assert.ok(b.length <= 150);
  assert.deepEqual(kennzahlen([1, 3]), { n: 2, mittel: 2, min: 1, max: 3, spanne: 2 });
});

// ---------- Konfiguration ----------

test("Konfiguration ist gültig, jeder Tipp hat passende Aufgaben", () => {
  assert.deepEqual(pruefeKatalog(TIPPS, AUFGABEN, ["x"]), []);
  assert.equal(TIPPS.length, 7);
  assert.equal(AUFGABEN.length, 5);
  // Aufgaben ohne Decke: jede Variante hat einen kurzen Alltags-Prompt, jede Aufgabe «bei …» und Runde-2-Beispiele
  for (const a of AUFGABEN) {
    assert.ok(a.bei && a.besser.kontext && a.besser.beispiel, a.key);
    for (const v of a.varianten) if (a.key !== "rechnen") assert.ok(v.alltag && v.alltag.length < 80, `${a.key}/${v.key}`);
  }
  assert.equal(AUFGABEN.find((a) => a.key === "email").varianten[0].alltag, "Schreib dem Sekretariat, dass ich nicht in den Sport kann.");
  for (const t of TIPPS) assert.ok(t.aufgaben.length >= 1);
  const fehler = pruefeKatalog([{ key: "x", name: "X", aenderung: "foo", aufgaben: ["gibtsnicht"] }], AUFGABEN, []);
  assert.ok(fehler.length >= 3);
});

// ---------- Verteilung und Mischen ----------

test("Zufällig verteilen: jeder Tipp höchstens einmal, nur passende Aufgaben (4–8 Gruppen)", async () => {
  process.env.NICHT_STARTEN = "1";
  process.env.LOG = "aus";
  const { verteile } = await import("../server/index.js");
  for (let n = 4; n <= 8; n++) {
    for (let k = 0; k < 50; k++) {
      const plan = verteile(Array.from({ length: n }, (_, i) => ({ id: `g${i}` })), TIPPS);
      const tipps = plan.map((p) => p.tipp);
      const doppelt = tipps.length - new Set(tipps).size;
      assert.equal(doppelt, Math.max(0, n - TIPPS.length), `n=${n}`);
      for (const p of plan) assert.ok(TIPPS.find((t) => t.key === p.tipp).aufgaben.includes(p.aufgabe));
    }
  }
});

test("Mischen: jede Variante steht gleich oft auf jedem Platz (Blindheit)", () => {
  const n = 3;
  const zaehler = Array.from({ length: 2 * n }, () => ({ o: 0, m: 0 }));
  const runden = 6000;
  for (let r = 0; r < runden; r++) {
    const plaetze = mischen(2 * n);
    plaetze.forEach((p, i) => (zaehler[p - 1][i % 2 === 0 ? "o" : "m"] += 1));
    assert.deepEqual([...plaetze].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6]);
  }
  for (const z of zaehler) {
    const anteil = z.m / (z.o + z.m);
    assert.ok(anteil > 0.45 && anteil < 0.55, `Anteil mit Tipp auf einem Platz: ${anteil}`);
  }
});
