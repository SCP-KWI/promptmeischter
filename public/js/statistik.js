// Punkte, Mittelwerte, Streuung und der vorsichtige Vorschlag für das Urteil.
// Läuft im Browser und auf dem Server.

export const fmt = (x) => (Number.isFinite(x) ? (Math.round(x * 10) / 10).toFixed(1) : "–");

const mittel = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;

/** Punktzahl einer Antwort: Mittel der Kriterien (0–3), Korrektur zählt vor der ersten Bewertung. */
export function punktzahl(punkte, korrektur, kriterien) {
  const p = { ...(punkte ?? {}), ...(korrektur ?? {}) };
  const werte = kriterien.map((k) => p[k.key]);
  if (werte.some((w) => !Number.isFinite(w))) return null;
  return mittel(werte);
}

export function kennzahlen(werte) {
  if (!werte.length) return { n: 0, mittel: null, min: null, max: null, spanne: null };
  const min = Math.min(...werte);
  const max = Math.max(...werte);
  return { n: werte.length, mittel: mittel(werte), min, max, spanne: max - min };
}

/**
 * Vorschlag für das Urteil. Regel: Ist der Unterschied der Mittelwerte kleiner als 0.5 Punkte
 * oder nicht grösser als die mittlere Spannweite der beiden Varianten, ist der Tipp «eher egal».
 * Ausnahme: Ist insgesamt alles «egal», aber bei einem Kriterium der Unterschied mindestens
 * 1 Punkt und grösser als dessen Streuung (und kein Kriterium deutlich in die andere Richtung),
 * heisst der Vorschlag «hilft eher bei …» bzw. «schadet eher bei …».
 * @param {number[]} ohne Punktzahlen ohne Tipp
 * @param {number[]} mit Punktzahlen mit Tipp
 * Decke: Bleibt es bei «egal» und haben beide Varianten im Mittel mindestens 2.7 (oder höchstens
 * 0.3) Punkte, heisst der Vorschlag «nicht messbar»: Der Test konnte kaum einen Unterschied zeigen.
 * @param {{name: string, ohne: number[], mit: number[]}[]} [kriterien] Punkte pro Kriterium
 * @param {{mit: string, ohne: string}} [woerter] Bezeichnung der Varianten (Runde 2: verbessert/Grundprompt)
 */
export function vorschlag(ohne, mit, kriterien = null, woerter = WOERTER_TIPP) {
  if (!ohne.length || !mit.length) return null;
  const o = kennzahlen(ohne);
  const m = kennzahlen(mit);
  const d = m.mittel - o.mittel;
  const spanne = (o.spanne + m.spanne) / 2;
  const n = Math.min(o.n, m.n);
  let urteil;
  let text;
  const streut = spanne > 0 ? `Die Werte streuen je etwa ${fmt(spanne)} Punkte.` : "Die Werte streuen kaum.";
  if (Math.abs(d) < 0.5) {
    urteil = "egal";
    text = `${woerter.mit} ${fmt(m.mittel)}, ${woerter.ohne} ${fmt(o.mittel)} Punkte: Der Unterschied (${fmt(Math.abs(d))}) ist klein. ${streut} → ${woerter.egal}.`;
  } else if (Math.abs(d) <= spanne) {
    urteil = "egal";
    text = `${woerter.mit} ${fmt(m.mittel)}, ${woerter.ohne} ${fmt(o.mittel)} Punkte. ${streut} Der Unterschied (${fmt(Math.abs(d))}) ist nicht grösser als die Streuung → ${woerter.egal}.`;
  } else {
    urteil = d > 0 ? "hilft" : "schadet";
    text = `${woerter.mit} ${fmt(m.mittel)}, ${woerter.ohne} ${fmt(o.mittel)} Punkte. Der Unterschied (${fmt(Math.abs(d))}) ist grösser als die Streuung (${fmt(spanne)}) → ${d > 0 ? woerter.hilft : woerter.schadet}.`;
  }
  let kriterium = null;
  if (urteil === "egal" && kriterien?.length > 1) {
    const deutlich = kriterien
      .filter((k) => k.ohne.length && k.mit.length)
      .map((k) => {
        const ko = kennzahlen(k.ohne);
        const km = kennzahlen(k.mit);
        return { name: k.name, d: km.mittel - ko.mittel, spanne: (ko.spanne + km.spanne) / 2, ohne: ko.mittel, mit: km.mittel };
      })
      .filter((k) => Math.abs(k.d) >= 1 && Math.abs(k.d) > k.spanne);
    const richtungen = new Set(deutlich.map((k) => Math.sign(k.d)));
    if (deutlich.length && richtungen.size === 1) {
      const k = deutlich.sort((a, b) => Math.abs(b.d) - Math.abs(a.d))[0];
      urteil = k.d > 0 ? "hilft" : "schadet";
      kriterium = k.name;
      text += ` Aber beim Kriterium «${k.name}» ist der Unterschied deutlich: ${woerter.ohne} ${fmt(k.ohne)}, ${woerter.mit.toLowerCase()} ${fmt(k.mit)} → ${k.d > 0 ? woerter.hilft : woerter.schadet} bei «${k.name}».`;
    }
  }
  const decke = urteil === "egal" ? deckeVon(o.mittel, m.mittel) : null;
  if (decke) {
    urteil = "nichtmessbar";
    text = `${text.slice(0, text.lastIndexOf(` → ${woerter.egal}.`))} ${DECKE_TEXT[decke]} → nicht messbar.`;
  }
  text += ` Mit nur ${n} ${n === 1 ? "Durchlauf" : "Durchläufen"} pro Variante ist das unsicher.`;
  return { urteil, text, differenz: d, spanne, kriterium, decke, ohne: o.mittel, mit: m.mittel };
}

export const WOERTER_TIPP = { mit: "Mit Tipp", ohne: "ohne Tipp", egal: "eher egal", hilft: "hilft eher", schadet: "schadet eher" };
export const WOERTER_RUNDE2 = { mit: "Verbesserter Prompt", ohne: "Grundprompt", egal: "kaum Unterschied", hilft: "eher besser", schadet: "eher schlechter" };
export const DECKE_GRENZE = 0.3;

/** «oben», wenn beide Mittelwerte mindestens 2.7 sind, «unten», wenn beide höchstens 0.3 sind. */
export function deckeVon(ohneMittel, mitMittel) {
  if (!Number.isFinite(ohneMittel) || !Number.isFinite(mitMittel)) return null;
  const eps = 1e-9;
  if (ohneMittel >= 3 - DECKE_GRENZE - eps && mitMittel >= 3 - DECKE_GRENZE - eps) return "oben";
  if (ohneMittel <= DECKE_GRENZE + eps && mitMittel <= DECKE_GRENZE + eps) return "unten";
  return null;
}

export const DECKE_TEXT = {
  oben: "Beide Varianten haben fast die volle Punktzahl. Ihr Test konnte kaum einen Unterschied zeigen.",
  unten: "Beide Varianten haben fast keine Punkte. Ihr Test konnte kaum einen Unterschied zeigen.",
};

/** Runde 2: Antwort auf «Haben Sie Ihren Grundprompt geschlagen?» aus dem Vorschlag. */
export function geschlagen(v) {
  if (!v) return null;
  if (v.urteil === "hilft") return v.kriterium ? `Ja, bei «${v.kriterium}»` : "Ja, deutlich";
  if (v.urteil === "schadet") return v.kriterium ? `Nein, bei «${v.kriterium}» schlechter` : "Nein, eher schlechter";
  if (v.urteil === "nichtmessbar") return v.decke === "oben" ? "Kaum zu sagen: Schon der Grundprompt war fast perfekt" : "Kaum zu sagen: Beide sind fast bei 0";
  return "Kaum Unterschied";
}

export const MITTEL = { kontext: "Kontext", beispiel: "Beispiel", anderes: "anderem" };

/** Zeile «Und so ging's besser:» für die Karte, z. B. «Mit Kontext und Beispiel: von 1.3 auf 2.6 Punkte» (ohne Pfeil: die Poster-Schrift hat keinen). */
export function besserZeile(ohne, mit, mittel = []) {
  if (!ohne.length || !mit.length) return "";
  const namen = ["kontext", "beispiel", "anderes"].filter((k) => mittel.includes(k)).map((k) => MITTEL[k]);
  const wie = namen.length ? `Mit ${namen.length > 1 ? `${namen.slice(0, -1).join(", ")} und ${namen.at(-1)}` : namen[0]}` : "Verbessert";
  return `${wie}: von ${fmt(kennzahlen(ohne).mittel)} auf ${fmt(kennzahlen(mit).mittel)} Punkte`;
}

/**
 * Text für «Unser Beleg» auf der Karte (höchstens 150 Zeichen).
 * @param {{name: string, ohne: number[], mit: number[]}} [kriterium] wenn der Vorschlag an einem Kriterium hängt
 */
export function belegText(ohne, mit, modellKurz, kriterium = null) {
  if (!ohne.length || !mit.length) return "";
  const o = kennzahlen(ohne);
  const m = kennzahlen(mit);
  const n = Math.min(o.n, m.n);
  const schluss = `je ${n} Durchläufe${modellKurz ? `, ${modellKurz}` : ""}.`;
  if (kriterium) {
    const ko = kennzahlen(kriterium.ohne);
    const km = kennzahlen(kriterium.mit);
    const t = `${kriterium.name}: mit Tipp ${fmt(km.mittel)} von 3 Punkten, ohne ${fmt(ko.mittel)}, ${schluss}`;
    if (t.length <= 150) return t;
  }
  return `Mit Tipp ${fmt(m.mittel)} von 3 Punkten, ohne ${fmt(o.mittel)}, ${schluss}`;
}

export const URTEILE = {
  hilft: "Hilft",
  egal: "Egal",
  schadet: "Schadet",
  nichtmessbar: "Nicht messbar",
};

/** Urteil mit Aufgabe für Karte und Poster, z. B. «egal bei der E-Mail». */
export function urteilMitAufgabe(urteil, bei) {
  const wort = { hilft: "hilft", egal: "egal", schadet: "schadet", nichtmessbar: "nicht messbar" }[urteil] ?? urteil;
  return bei ? `${wort} ${bei}` : wort;
}
