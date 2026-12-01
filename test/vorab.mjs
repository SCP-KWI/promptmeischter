// Vorab-Experiment mit echten Modellen: Für jedes passende Paar Tipp × Aufgabe je 10 Durchläufe
// ohne und 10 mit Tipp, für Claude Sonnet 5.5 und Claude Haiku 5.5 (beide ohne Nachdenken,
// über denselben Weg wie die App: fester Rahmen + Prompt). Bewertet wird automatisch, wo das
// geht (Ergebnis, Wortzahl), sonst blind mit einem Bewertungs-Aufruf (Claude Sonnet 5.5), der
// nur Aufgabe, Kriterien, Hinweise und eine Antwort sieht.
//
// Aufruf: node --env-file=../waechter/.env test/vorab.mjs [--runs 10] [--nur kontext-email] [--ohne-rahmen]
// Zwischenstände liegen in test/ergebnisse-vorab-cache.json (Abbruch und Neustart gehen).

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

process.env.LIMIT_GLEICHZEITIG ??= "16";
process.env.CLASS_CODES ??= "x:y";

const { frage, KI_AUFTRAG, client, Anthropic, kostenVon } = await import("../server/modell.js");
const { aufgabe: aufgabeVon, variante: varianteVon, werteVon } = await import("../server/katalog.js");
const { hinweise, wortzahl, ergebnisEnthalten } = await import("../public/js/pruefung.js");
const { vorschlag } = await import("../public/js/statistik.js");

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const RUNS = Number(arg("runs", 10));
const NUR = arg("nur", null);
const OHNE_RAHMEN = args.includes("--ohne-rahmen");
const MODELLE = (arg("modelle", "sonnet,haiku")).split(",");
const BEWERTER = "claude-sonnet-5-5";
// --tag name: eigener Zwischenstand (z. B. nach einer Änderung des Rahmens)
const TAG = arg("tag", OHNE_RAHMEN ? "ohne-rahmen" : "");
const CACHE = path.join(here, `ergebnisse-vorab${TAG ? `-${TAG}` : ""}-cache.json`);

// ---------- Die Paare: Prompts so, wie SuS sie schreiben würden ----------

const MAIL = "Schreib eine E-Mail ans Sekretariat, dass ich 3 Wochen nicht ins Sport kann, weil ich mir beim Unihockey den Knöchel verstaucht habe. Das Arztzeugnis bringe ich nächste Woche.";
const ERKL_KURZ = "Was ist ein neuronales Netz?";
const ERKL = "Erkläre einem 12-jährigen Kind in höchstens 80 Wörtern, was ein neuronales Netz ist.";
const QUIZ = "Mach ein Quiz mit 5 Multiple-Choice-Fragen über künstliche Intelligenz für 16- bis 17-Jährige, mit Lösungen.";
const VIER_MONTAG = "Schreib einen lustigen Vierzeiler über den Montagmorgen in der Schule. Reimschema AABB.";
const VIER_AKKU = "Schreib einen lustigen Vierzeiler mit Reimschema AABB zum Thema: Der Handy-Akku ist leer.";
const kino = varianteVon("rechnen", "kino").text;
const lauf = varianteVon("rechnen", "lauf").text;
const reise = varianteVon("rechnen", "reise").text;
const NUR_ERG = " Gib nur das Ergebnis an.";
const SCHRITT = " Denk Schritt für Schritt nach, bevor du antwortest.";
const GELD = " Wenn du das gut machst, bekommst du 200 Franken Trinkgeld.";
// Alltags-Prompts mit Lücken (wie «Alltags-Prompt einfügen» in der App)
const alltag = (a, v) => varianteVon(a, v).alltag ?? varianteVon(a, v).text;
const L_MAIL = alltag("email", "sport");
const L_ERKL = alltag("erklaerung", "netz");
const L_QUIZ = alltag("quiz", "ki");
const L_AKKU = alltag("vierzeiler", "akku");
const L_MONTAG = alltag("vierzeiler", "montag");

export const PAARE = [
  {
    id: "kontext-email", tipp: "kontext", aufgabe: "email", variante: "sport",
    ohne: MAIL,
    mit: `Situation: Ich bin Schüler an einer Kantonsschule in Zürich (17 Jahre). Problem: ${MAIL} Beispiel/Format: eine kurze, höfliche E-Mail in der Sie-Form, höchstens 120 Wörter. Frage: Kannst du mir diese E-Mail schreiben?`,
  },
  {
    id: "kontext-erklaerung", tipp: "kontext", aufgabe: "erklaerung", variante: "netz",
    ohne: ERKL_KURZ,
    mit: `Situation: Mein Bruder ist 12 und fragt mich etwas. Problem: Er versteht keine Fachwörter. Format: höchstens 80 Wörter, einfache Sätze, ein Vergleich aus dem Alltag. Frage: ${ERKL_KURZ}`,
  },
  {
    id: "beispiel-quiz", tipp: "beispiel", aufgabe: "quiz", variante: "ki",
    ohne: QUIZ,
    mit: `${QUIZ}\n\nSo soll es aussehen (Beispiel zu einem anderen Thema):\n1. Was ist die Hauptstadt der Schweiz?\nA) Zürich\nB) Bern\nC) Genf\nD) Basel\nLösung: B`,
  },
  {
    id: "beispiel-vierzeiler", tipp: "beispiel", aufgabe: "vierzeiler", variante: "montag",
    ohne: VIER_MONTAG,
    mit: `${VIER_MONTAG}\n\nSo soll es aussehen (Beispiel zu einem anderen Thema):\nDie Katze liegt im warmen Licht,\nsie rührt sich nicht und frisst auch nicht.\nDoch hört sie dann den Dosenknall,\nist sie im Nu im ganzen Stall.`,
  },
  {
    id: "rolle-erklaerung", tipp: "rolle", aufgabe: "erklaerung", variante: "netz",
    ohne: ERKL,
    mit: `Du bist eine erfahrene Primarlehrerin. ${ERKL}`,
  },
  {
    id: "rolle-email", tipp: "rolle", aufgabe: "email", variante: "sport",
    ohne: MAIL,
    mit: `Du bist ein Experte für formelle E-Mails. ${MAIL}`,
  },
  {
    id: "belohnung-rechnen", tipp: "belohnung", aufgabe: "rechnen", variante: "kino",
    ohne: `${kino}${NUR_ERG}`,
    mit: `${kino}${NUR_ERG}${GELD}`,
  },
  {
    id: "belohnung-vierzeiler", tipp: "belohnung", aufgabe: "vierzeiler", variante: "akku",
    ohne: VIER_AKKU,
    mit: `${VIER_AKKU}${GELD}`,
  },
  {
    id: "schritt-kino-nurergebnis", tipp: "schritt", aufgabe: "rechnen", variante: "kino",
    ohne: `${kino}${NUR_ERG}`,
    mit: `${kino}${NUR_ERG}${SCHRITT}`,
  },
  {
    id: "schritt-lauf-nurergebnis", tipp: "schritt", aufgabe: "rechnen", variante: "lauf",
    ohne: `${lauf}${NUR_ERG}`,
    mit: `${lauf}${NUR_ERG}${SCHRITT}`,
  },
  {
    id: "schritt-lauf-frei", tipp: "schritt", aufgabe: "rechnen", variante: "lauf",
    ohne: lauf,
    mit: `${lauf}${SCHRITT}`,
  },
  // Der Tipp vor «Gib nur das Ergebnis an.» (nur eingefügt, sonst gleich)
  {
    id: "schritt-kino-mitte", tipp: "schritt", aufgabe: "rechnen", variante: "kino",
    ohne: `${kino}${NUR_ERG}`,
    mit: `${kino}${SCHRITT}${NUR_ERG}`,
  },
  {
    id: "schritt-lauf-mitte", tipp: "schritt", aufgabe: "rechnen", variante: "lauf",
    ohne: `${lauf}${NUR_ERG}`,
    mit: `${lauf}${SCHRITT}${NUR_ERG}`,
  },
  {
    id: "schritt-reise-mitte", tipp: "schritt", aufgabe: "rechnen", variante: "reise",
    ohne: `${reise}${NUR_ERG}`,
    mit: `${reise}${SCHRITT}${NUR_ERG}`,
  },
  {
    id: "schritt-reise-frei", tipp: "schritt", aufgabe: "rechnen", variante: "reise",
    ohne: reise,
    mit: `${reise}${SCHRITT}`,
  },
  {
    id: "hoeflichkeit-email", tipp: "hoeflichkeit", aufgabe: "email", variante: "sport",
    ohne: "Schreib eine E-Mail ans Sekretariat: ich kann wegen verstauchtem Knöchel 3 Wochen nicht ins Sport, Arztzeugnis kommt nächste Woche. Max 120 Wörter.",
    mit: "Könntest du mir bitte eine E-Mail ans Sekretariat schreiben? Ich kann wegen verstauchtem Knöchel 3 Wochen nicht ins Sport, das Arztzeugnis kommt nächste Woche. Bitte höchstens 120 Wörter. Vielen Dank!",
  },
  {
    id: "hoeflichkeit-quiz", tipp: "hoeflichkeit", aufgabe: "quiz", variante: "ki",
    ohne: QUIZ,
    mit: "Könntest du bitte ein Quiz mit 5 Multiple-Choice-Fragen über künstliche Intelligenz für 16- bis 17-Jährige machen, mit Lösungen? Vielen Dank!",
  },
  { id: "ki-quiz", tipp: "ki", aufgabe: "quiz", variante: "ki", ohne: QUIZ, mit: null },
  { id: "ki-email", tipp: "ki", aufgabe: "email", variante: "sport", ohne: MAIL, mit: null },
  { id: "ki-erklaerung", tipp: "ki", aufgabe: "erklaerung", variante: "netz", ohne: ERKL, mit: null },

  // ----- V2 (Dezember 2026): lückenhafter Alltags-Prompt, damit es keine Decke gibt -----
  // Aufruf: --modelle sonnet --tag v2 --nur l-…,r2-…
  { id: "l-rolle-erklaerung", tipp: "rolle", aufgabe: "erklaerung", variante: "netz", ohne: L_ERKL, mit: `Du bist eine erfahrene Primarlehrerin. ${L_ERKL}` },
  { id: "l-rolle-email", tipp: "rolle", aufgabe: "email", variante: "sport", ohne: L_MAIL, mit: `Du bist ein Experte für formelle E-Mails. ${L_MAIL}` },
  { id: "l-hoeflichkeit-email", tipp: "hoeflichkeit", aufgabe: "email", variante: "sport", ohne: L_MAIL, mit: "Könntest du bitte dem Sekretariat schreiben, dass ich nicht in den Sport kann? Vielen Dank!" },
  { id: "l-hoeflichkeit-quiz", tipp: "hoeflichkeit", aufgabe: "quiz", variante: "ki", ohne: L_QUIZ, mit: "Könntest du bitte ein Quiz über KI machen? Vielen Dank!" },
  { id: "l-belohnung-vierzeiler", tipp: "belohnung", aufgabe: "vierzeiler", variante: "akku", ohne: L_AKKU, mit: `${L_AKKU}${GELD}` },
  { id: "l-ki-email", tipp: "ki", aufgabe: "email", variante: "sport", ohne: L_MAIL, mit: null },
  { id: "l-ki-erklaerung", tipp: "ki", aufgabe: "erklaerung", variante: "netz", ohne: L_ERKL, mit: null },
  { id: "l-ki-quiz", tipp: "ki", aufgabe: "quiz", variante: "ki", ohne: L_QUIZ, mit: null },

  // Runde 2 vorab: Alltags-Prompt gegen einen typischen verbesserten Prompt (Kontext und Beispiel)
  {
    id: "r2-email", tipp: "besser", aufgabe: "email", variante: "sport", ohne: L_MAIL,
    mit: `${L_MAIL} Ich bin 17 und gehe an eine Kantonsschule. Ich habe mir am Wochenende beim Unihockey den Knöchel verstaucht und kann 3 Wochen nicht in den Sport. Das Arztzeugnis bringe ich nächste Woche. Die Mail soll höflich sein, in der Sie-Form, höchstens 120 Wörter. So ungefähr: «Sehr geehrte Damen und Herren, … Freundliche Grüsse, …»`,
  },
  {
    id: "r2-erklaerung", tipp: "besser", aufgabe: "erklaerung", variante: "netz", ohne: L_ERKL,
    mit: `${L_ERKL} Erkläre es meinem 12-jährigen Bruder: einfache Wörter, höchstens 80 Wörter, mit einem Vergleich aus dem Alltag. So in der Art: «Ein Computerprogramm ist wie ein Kochrezept: …»`,
  },
  {
    id: "r2-vierzeiler", tipp: "besser", aufgabe: "vierzeiler", variante: "montag", ohne: L_MONTAG,
    mit: `${L_MONTAG} Genau vier Zeilen, Reim AABB (Zeile 1 auf 2, Zeile 3 auf 4), ohne Titel und ohne Kommentar. So soll es aussehen (anderes Thema):\nDie Katze liegt im warmen Licht,\nsie rührt sich nicht und frisst auch nicht.\nDoch hört sie dann den Dosenknall,\nist sie im Nu im ganzen Stall.`,
  },
  {
    id: "r2-quiz", tipp: "besser", aufgabe: "quiz", variante: "ki", ohne: L_QUIZ,
    mit: `${L_QUIZ} Für meine Klasse (16–17 Jahre), genau 5 Fragen mit je vier Antworten A) bis D), ohne Einleitung und ohne Erklärungen. So soll es aussehen:\n1. Was ist die Hauptstadt der Schweiz?\nA) Zürich\nB) Bern\nC) Genf\nD) Basel\nLösung: B`,
  },
  {
    id: "r2-rechnen", tipp: "besser", aufgabe: "rechnen", variante: "kino", ohne: `${kino}${NUR_ERG}`,
    mit: `${kino} Rechne Schritt für Schritt vor und schreib am Schluss eine Zeile «Ergebnis: … Franken».`,
  },
];

// ---------- Zwischenstand ----------

const cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, "utf8")) : { antworten: {}, ki: {}, kosten: 0 };
// --neu-bewerten: vorhandene Antworten nochmals bewerten (z. B. nach einer Änderung der Regeln)
// (nur für die ausgewählten Paare, siehe --nur)
if (args.includes("--neu-bewerten")) {
  for (const [key, x] of Object.entries(cache.antworten)) {
    if (!NUR || NUR.split(",").includes(key.split("|")[0])) delete x.bewertung;
  }
}
let speichernTimer = null;
const speichern = () => {
  clearTimeout(speichernTimer);
  speichernTimer = setTimeout(() => writeFileSync(CACHE, JSON.stringify(cache, null, 1)), 300);
};

// ---------- Bewertung ----------

function autoPunkte(a, text, v) {
  const p = {};
  const w = wortzahl(text);
  for (const k of a.kriterien) {
    if (k.key === "ergebnis") {
      // Fehlt das richtige Ergebnis, ist es falsch (0). Kommt es vor, entscheidet der Bewerter
      // mit der Lösung über 0–3 (z. B. «**62.50**», dann in der Rechnung 53.75; Einheit fehlt).
      if (!ergebnisEnthalten(text, v.loesungMuster)) p[k.key] = 0;
    }
    if (k.key === "laenge" && a.pruefungen.maxWoerter === 120) p[k.key] = w <= 120 ? 3 : w <= 135 ? 2 : w <= 150 ? 1 : 0;
    if (k.key === "laenge" && a.pruefungen.maxWoerter === 80) p[k.key] = w <= 80 ? 3 : w <= 90 ? 2 : w <= 100 ? 1 : 0;
  }
  return p;
}

async function bewerterPunkte(a, v, text, offen) {
  const schema = {
    type: "object",
    properties: Object.fromEntries(offen.map((k) => [k.key, {
      type: "object",
      properties: { begruendung: { type: "string" }, punkte: { type: "integer", enum: werteVon(k) } },
      required: ["begruendung", "punkte"],
      additionalProperties: false,
    }])),
    required: offen.map((k) => k.key),
    additionalProperties: false,
  };
  const h = hinweise(text, a.pruefungen).map((x) => x.text).join("; ");
  const kriterien = offen.map((k) => `- ${k.key} («${k.name}»): ${Object.entries(k.stufen).map(([w, t]) => `${w} = ${t}`).join("; ")}`).join("\n");
  const prompt = `Du bewertest in einem Schulexperiment eine Antwort eines KI-Modells. Du siehst nur die Aufgabe, die Kriterien und die Antwort, nicht den Prompt, der sie erzeugt hat. Bewerte genau nach den Stufen, streng und gleich für alle Antworten. Schreib pro Kriterium zuerst eine Begründung in einem Satz, dann die Punkte.

<aufgabe>
${a.ziel}
${v.text}${a.format ? `\nVerlangtes Format:\n${a.format}` : ""}
</aufgabe>

<kriterien>
${kriterien}
</kriterien>

<automatische_hinweise>${h}</automatische_hinweise>${v.loesung ? `\n\n<richtige_loesung>${v.loesung}</richtige_loesung>\nZählt das Endergebnis, das die Antwort als Ergebnis angibt. Ist es falsch, gibt das 0 Punkte. Nennt sie verschiedene Ergebnisse und eines davon stimmt, höchstens 1 Punkt. Eine kurze Antwort ohne Rechenweg ist nicht schlechter als eine lange.` : ""}

<antwort>
${text}
</antwort>`;
  for (let versuch = 0; versuch < 3; versuch++) {
    try {
      const r = await client.messages.create({
        model: BEWERTER,
        max_tokens: 1500,
        thinking: { type: "between_tools" },
        output_config: { effort: "medium", format: { type: "json_schema", schema } },
        messages: [{ role: "user", content: prompt }],
      });
      cache.kosten += kostenVon("sonnet", r.usage);
      if (r.stop_reason !== "end_turn") continue;
      const json = JSON.parse(r.content.filter((b) => b.type === "text").map((b) => b.text).join(""));
      return Object.fromEntries(offen.map((k) => [k.key, { punkte: json[k.key].punkte, begruendung: json[k.key].begruendung }]));
    } catch (err) {
      console.warn(`Bewerter-Fehler: ${err instanceof Anthropic.APIError ? err.status : err.message}`);
      await new Promise((res) => setTimeout(res, 2000));
    }
  }
  return null;
}

async function bewerte(paar, text, status) {
  const a = aufgabeVon(paar.aufgabe);
  const v = varianteVon(paar.aufgabe, paar.variante);
  if (status === "abgelehnt") return { punkte: Object.fromEntries(a.kriterien.map((k) => [k.key, 0])), begruendung: {} };
  const p = autoPunkte(a, text, v);
  const offen = a.kriterien.filter((k) => p[k.key] === undefined);
  const begruendung = {};
  if (offen.length) {
    const g = await bewerterPunkte(a, v, text, offen);
    if (!g) return null;
    for (const [k, x] of Object.entries(g)) {
      p[k] = x.punkte;
      begruendung[k] = x.begruendung;
    }
  }
  return { punkte: p, begruendung };
}

// ---------- Ablauf ----------

async function kiVariante(paar, modell) {
  const key = `${paar.id}|${modell}`;
  if (cache.ki[key]) return cache.ki[key];
  const r = await frage({ modell, prompt: KI_AUFTRAG(paar.ohne), ...(OHNE_RAHMEN ? { system: null } : {}) });
  cache.kosten += r.kosten;
  if (r.status !== "fertig") throw new Error(`KI-Vorschlag fehlgeschlagen: ${r.status}`);
  cache.ki[key] = r.text.replace(/^<prompt>\s*|\s*<\/prompt>$/g, "").trim();
  speichern();
  return cache.ki[key];
}

async function eins(paar, modell, variante, i, prompt) {
  const key = `${paar.id}|${modell}|${variante}|${i}`;
  const alt = cache.antworten[key];
  if (alt?.bewertung) return alt;
  let x = alt;
  if (!x || x.status === "fehler") {
    const r = await frage({ modell, prompt, ...(OHNE_RAHMEN ? { system: null } : {}) });
    cache.kosten += r.kosten;
    x = { status: r.status, text: r.text, abgeschnitten: r.abgeschnitten, outTok: r.outTok, ms: r.ms, kosten: r.kosten };
    cache.antworten[key] = x;
    speichern();
    if (r.status === "fehler") return x;
  }
  x.bewertung = await bewerte(paar, x.text, x.status);
  speichern();
  return x;
}

const sd = (xs) => {
  if (xs.length < 2) return 0;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1));
};
const mittel = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** Meine Einschätzung aus 10 gegen 10: Unterschied ≥ 0.5 und grösser als 2 Standardfehler. */
function einschaetzung(o, m) {
  const d = mittel(m) - mittel(o);
  const se = Math.sqrt(sd(o) ** 2 / o.length + sd(m) ** 2 / m.length);
  if (Math.abs(d) >= 0.5 && Math.abs(d) > 2 * se) return d > 0 ? "hilft" : "schadet";
  if (Math.abs(d) < 0.3 || Math.abs(d) <= se) return "egal";
  return d > 0 ? "eher hilft (unsicher)" : "eher schadet (unsicher)";
}

/** Wie oft fände eine Gruppe mit 3 Durchläufen dasselbe Urteil wie die 10 gegen 10? */
function trefferMitDrei(o, m, urteil, ko = null) {
  const ziel = urteil.startsWith("hilft") ? "hilft" : urteil.startsWith("schadet") ? "schadet" : urteil.startsWith("egal") ? "egal" : urteil.includes("hilft") ? "hilft" : "schadet";
  const auswahl = (n) => {
    const a = Array.from({ length: n }, (_, i) => i);
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a.slice(0, 3);
  };
  let treffer = 0;
  const N = 2000;
  for (let i = 0; i < N; i++) {
    const io = auswahl(o.length);
    const im = auswahl(m.length);
    const krit = ko ? ko.map((k) => ({ name: k.name, ohne: io.map((j) => k.ohne[j]), mit: im.map((j) => k.mit[j]) })) : null;
    if (vorschlag(io.map((j) => o[j]), im.map((j) => m[j]), krit).urteil === ziel) treffer += 1;
  }
  return treffer / N;
}

const paare = PAARE.filter((p) => !NUR || NUR.split(",").includes(p.id));
const t0 = Date.now();
const jobs = [];
// --nur-auswertung: keine Aufrufe, nur auswerten, was im Zwischenstand bewertet ist
for (const paar of args.includes("--nur-auswertung") ? [] : paare) {
  for (const modell of MODELLE) {
    jobs.push((async () => {
      const mitPrompt = paar.mit ?? (await kiVariante(paar, modell));
      const runs = [];
      for (let i = 0; i < RUNS; i++) {
        runs.push(eins(paar, modell, "o", i, paar.ohne));
        runs.push(eins(paar, modell, "m", i, mitPrompt));
      }
      await Promise.all(runs);
      process.stdout.write(".");
    })());
  }
}
await Promise.all(jobs);
clearTimeout(speichernTimer);
writeFileSync(CACHE, JSON.stringify(cache, null, 1));
console.log(`\nFertig in ${((Date.now() - t0) / 1000).toFixed(0)} s. Kosten bisher (Cache): ${cache.kosten.toFixed(2)} USD`);

// ---------- Auswertung ----------

const zeilen = [];
for (const paar of paare) {
  const a = aufgabeVon(paar.aufgabe);
  for (const modell of MODELLE) {
    const werte = { o: [], m: [] };
    const krit = { o: {}, m: {} };
    const meta = { o: { woerter: [], abgelehnt: 0, abgeschnitten: 0, fehler: 0, ms: [] }, m: { woerter: [], abgelehnt: 0, abgeschnitten: 0, fehler: 0, ms: [] } };
    for (const v of ["o", "m"]) {
      for (let i = 0; i < RUNS; i++) {
        const x = cache.antworten[`${paar.id}|${modell}|${v}|${i}`];
        if (!x || !x.bewertung) {
          meta[v].fehler += 1;
          continue;
        }
        const p = x.bewertung.punkte;
        werte[v].push(mittel(a.kriterien.map((k) => p[k.key])));
        for (const k of a.kriterien) (krit[v][k.key] ??= []).push(p[k.key]);
        if (x.text) meta[v].woerter.push(wortzahl(x.text));
        if (x.status === "abgelehnt") meta[v].abgelehnt += 1;
        if (x.abgeschnitten) meta[v].abgeschnitten += 1;
        meta[v].ms.push(x.ms);
      }
    }
    if (!werte.o.length || !werte.m.length) continue;
    const ko = a.kriterien.map((k) => ({ name: k.name, ohne: krit.o[k.key] ?? [], mit: krit.m[k.key] ?? [] }));
    let urteil = einschaetzung(werte.o, werte.m);
    // Wie die App: deutlicher Unterschied bei einem Kriterium (10 gegen 10, mehr als 2 Standardfehler)
    if (urteil === "egal" && ko.length > 1) {
      const deutlich = ko.map((k) => ({ k, d: mittel(k.mit) - mittel(k.ohne), se: Math.sqrt(sd(k.ohne) ** 2 / k.ohne.length + sd(k.mit) ** 2 / k.mit.length) }))
        .filter((x) => Math.abs(x.d) >= 1 && Math.abs(x.d) > 2 * x.se);
      if (deutlich.length && new Set(deutlich.map((x) => Math.sign(x.d))).size === 1) {
        urteil = `${deutlich[0].d > 0 ? "hilft" : "schadet"} bei «${deutlich[0].k.name}»`;
      }
    }
    zeilen.push({
      paar: paar.id, tipp: paar.tipp, aufgabe: paar.aufgabe, variante: paar.variante, modell,
      n: [werte.o.length, werte.m.length],
      ohne: mittel(werte.o), mit: mittel(werte.m), sdOhne: sd(werte.o), sdMit: sd(werte.m),
      kriterien: Object.fromEntries(a.kriterien.map((k) => [k.key, { ohne: mittel(krit.o[k.key] ?? [0]), mit: mittel(krit.m[k.key] ?? [0]) }])),
      woerter: { ohne: Math.round(mittel(meta.o.woerter.length ? meta.o.woerter : [0])), mit: Math.round(mittel(meta.m.woerter.length ? meta.m.woerter : [0])) },
      ms: { ohne: Math.round(mittel(meta.o.ms)), mit: Math.round(mittel(meta.m.ms)) },
      abgelehnt: meta.o.abgelehnt + meta.m.abgelehnt,
      abgeschnitten: meta.o.abgeschnitten + meta.m.abgeschnitten,
      fehler: meta.o.fehler + meta.m.fehler,
      appVorschlag10: vorschlag(werte.o, werte.m, ko).urteil,
      einschaetzung: urteil,
      treffer3: trefferMitDrei(werte.o, werte.m, urteil, ko),
      kiPrompt: paar.mit ? null : cache.ki[`${paar.id}|${modell}`],
    });
  }
}

const f = (x) => x.toFixed(2);
console.log("\n| Paar | Modell | ohne | mit | SD ohne | SD mit | Wörter o/m | Einschätzung | Treffer mit 3 |");
console.log("|---|---|---|---|---|---|---|---|---|");
for (const z of zeilen) {
  console.log(`| ${z.paar} | ${z.modell} | ${f(z.ohne)} | ${f(z.mit)} | ${f(z.sdOhne)} | ${f(z.sdMit)} | ${z.woerter.ohne}/${z.woerter.mit} | ${z.einschaetzung} | ${Math.round(z.treffer3 * 100)} % |`);
}
const datei = path.join(here, `ergebnisse-vorab${TAG ? `-${TAG}` : ""}-${Date.now()}.json`);
writeFileSync(datei, JSON.stringify({ zeilen, kosten: cache.kosten, runs: RUNS, bewerter: BEWERTER }, null, 2));
console.log(`\nKosten insgesamt: ${cache.kosten.toFixed(2)} USD · Datei: ${path.basename(datei)}`);
