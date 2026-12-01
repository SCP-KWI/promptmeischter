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
 * @param {{name: string, ohne: number[], mit: number[]}[]} [kriterien] Punkte pro Kriterium
 */
export function vorschlag(ohne, mit, kriterien = null) {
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
    text = `Mit Tipp ${fmt(m.mittel)}, ohne Tipp ${fmt(o.mittel)} Punkte: Der Unterschied (${fmt(Math.abs(d))}) ist klein. ${streut} → eher egal.`;
  } else if (Math.abs(d) <= spanne) {
    urteil = "egal";
    text = `Mit Tipp ${fmt(m.mittel)}, ohne Tipp ${fmt(o.mittel)} Punkte. ${streut} Der Unterschied (${fmt(Math.abs(d))}) ist nicht grösser als die Streuung → eher egal.`;
  } else {
    urteil = d > 0 ? "hilft" : "schadet";
    text = `Mit Tipp ${fmt(m.mittel)}, ohne Tipp ${fmt(o.mittel)} Punkte. Der Unterschied (${fmt(Math.abs(d))}) ist grösser als die Streuung (${fmt(spanne)}) → ${d > 0 ? "hilft eher" : "schadet eher"}.`;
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
      text += ` Aber beim Kriterium «${k.name}» ist der Unterschied deutlich: ohne Tipp ${fmt(k.ohne)}, mit Tipp ${fmt(k.mit)} → ${k.d > 0 ? "hilft eher" : "schadet eher"} bei «${k.name}».`;
    }
  }
  text += ` Mit nur ${n} ${n === 1 ? "Durchlauf" : "Durchläufen"} pro Variante ist das unsicher.`;
  return { urteil, text, differenz: d, spanne, kriterium };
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
};
