// Druckfertige PDFs mit PDFKit: Poster A2 hochkant, dasselbe als zwei A3-Blätter zum
// Zusammenkleben, und die Karten einzeln (A5 oder A4). Schrift: Atkinson Hyperlegible
// (SIL Open Font License), gemacht für gute Lesbarkeit, auch aus Distanz.

import PDFDocument from "pdfkit";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const fontDir = path.join(path.dirname(require.resolve("@fontsource/atkinson-hyperlegible/package.json")), "files");
const FONT = path.join(fontDir, "atkinson-hyperlegible-latin-400-normal.woff");
const FONT_BOLD = path.join(fontDir, "atkinson-hyperlegible-latin-700-normal.woff");

export const mm = (v) => (v * 72) / 25.4;

const FARBE = {
  text: "#1a1d1c",
  grau: "#545c59",
  rand: "#c9cfcb",
  hilft: "#2f6b3a",
  egal: "#5f6662",
  schadet: "#a3271f",
};
const SPALTEN = [
  { key: "hilft", titel: "Hilft" },
  { key: "egal", titel: "Egal" },
  { key: "schadet", titel: "Schadet" },
];

function neuesDokument(size, layout = "portrait") {
  const doc = new PDFDocument({ size, layout, margin: 0, autoFirstPage: false, info: { Title: "So schreiben Sie gute KI-Prompts", Creator: "Promptmeischter" } });
  doc.registerFont("R", FONT);
  doc.registerFont("B", FONT_BOLD);
  return doc;
}

function alsBuffer(doc) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.end();
  });
}

// Ohne «height» bricht PDFKit Text um, sobald er unter der Seitenhöhe liegt. Beim A3-Druck
// ist das Poster verschoben und verkleinert gezeichnet; darum immer eine grosse Höhe mitgeben.
const T = (doc, text, x, y, opts = {}) => doc.text(text, x, y, { height: 1e6, ...opts });

/** Grösste Schriftgrösse zwischen min und max, bei der der Text auf eine Zeile passt. */
function einzeilig(doc, font, text, breite, max, min) {
  doc.font(font);
  let size = max;
  while (size > min && doc.fontSize(size).widthOfString(text) > breite) size -= 1;
  return size;
}

const zitat = (t) => `«${String(t).replace(/^[«"“„']+|[»"”']+$/g, "")}»`;

// ---------- Poster ----------

const A2 = { w: mm(420), h: mm(594) };

/** Höhe einer Karte in einer Spalte der Breite w bei Schriftfaktor f. */
function karteMessen(doc, k, w, f, namen) {
  const pad = 18 * f;
  const innen = w - 2 * pad;
  let h = pad;
  doc.font("B").fontSize(34 * f);
  h += doc.heightOfString(k.tipp, { width: innen, lineGap: 2 * f });
  h += 10 * f;
  doc.font("R").fontSize(28 * f);
  h += doc.heightOfString(zitat(k.soGehts), { width: innen, lineGap: 3 * f });
  h += 10 * f;
  doc.font("R").fontSize(Math.max(18, 22 * f));
  h += doc.heightOfString(k.beleg, { width: innen, lineGap: 2 * f });
  if (namen) h += Math.max(16, 18 * f) * 1.4;
  return h + pad;
}

function karteZeichnen(doc, k, x, y, w, f, farbe, namen) {
  const pad = 18 * f;
  const innen = w - 2 * pad;
  const h = karteMessen(doc, k, w, f, namen);
  doc.save();
  doc.roundedRect(x, y, w, h, 10).lineWidth(2).strokeColor(FARBE.rand).stroke();
  doc.rect(x, y + 8, 6, h - 16).fill(farbe);
  doc.restore();
  let cy = y + pad;
  doc.fillColor(FARBE.text).font("B").fontSize(34 * f);
  T(doc, k.tipp, x + pad, cy, { width: innen, lineGap: 2 * f });
  cy = doc.y + 10 * f;
  doc.font("R").fontSize(28 * f).fillColor(FARBE.text);
  T(doc, zitat(k.soGehts), x + pad, cy, { width: innen, lineGap: 3 * f });
  cy = doc.y + 10 * f;
  doc.font("R").fontSize(Math.max(18, 22 * f)).fillColor(FARBE.grau);
  T(doc, k.beleg, x + pad, cy, { width: innen, lineGap: 2 * f });
  if (namen) {
    doc.font("R").fontSize(Math.max(16, 18 * f)).fillColor(FARBE.grau);
    T(doc, `Gruppe ${k.gruppe}`, x + pad, doc.y + 4 * f, { width: innen });
  }
  return h;
}

/**
 * Zeichnet das ganze A2-Poster ab (0, 0) im aktuellen Koordinatensystem.
 * @param {{titel: string, fuss: string, namen: boolean, klasse: string, karten: object[]}} daten
 */
export function zeichnePoster(doc, daten) {
  const rand = mm(28);
  const breite = A2.w - 2 * rand;
  let y = mm(26);

  // Titel: auf einer Zeile, wenn das bei mind. 80 pt geht, sonst zwei ausgewogene Zeilen
  // (getrennt nur zwischen Wörtern, nie im Wort «KI-Prompts»).
  let titel = daten.titel;
  let gross = einzeilig(doc, "B", titel, breite, 96, 40);
  if (gross < 80) {
    const w = daten.titel.split(" ");
    let best = null;
    for (let i = 1; i < w.length; i++) {
      const zeilen = [w.slice(0, i).join(" "), w.slice(i).join(" ")];
      const size = Math.min(...zeilen.map((z) => einzeilig(doc, "B", z, breite, 110, 40)));
      if (!best || size > best.size) best = { zeilen, size };
    }
    titel = best.zeilen.join("\n");
    gross = best.size;
  }
  doc.fillColor(FARBE.text).font("B").fontSize(gross);
  T(doc, titel, rand, y, { width: breite, align: "center", lineGap: 0 });
  y = doc.y + mm(4);
  doc.font("R").fontSize(28).fillColor(FARBE.grau);
  T(doc, `Getestet von der Klasse ${daten.klasse}: Jede Karte ist ein Experiment.`, rand, y, { width: breite, align: "center" });
  y = doc.y + mm(10);

  const fussH = mm(30);
  const gap = mm(9);
  const spW = (breite - 2 * gap) / 3;
  const kopfH = 64;
  const kartenTop = y + kopfH + mm(6);
  const verfuegbar = A2.h - fussH - mm(12) - kartenTop;
  const kGap = mm(6);

  const proSpalte = SPALTEN.map((s) => daten.karten.filter((k) => k.urteil === s.key));
  // Schriftfaktor: so gross wie möglich, bis alle Karten der höchsten Spalte Platz haben.
  let f = 1;
  const hoehe = (ff) =>
    Math.max(
      0,
      ...proSpalte.map((ks) => ks.reduce((s, k) => s + karteMessen(doc, k, spW, ff, daten.namen) + kGap, 0)),
    );
  while (f > 0.6 && hoehe(f) > verfuegbar) f -= 0.025;

  SPALTEN.forEach((s, i) => {
    const x = rand + i * (spW + gap);
    doc.save();
    doc.roundedRect(x, y, spW, kopfH, 10).fill(FARBE[s.key]);
    doc.restore();
    doc.fillColor("#ffffff").font("B").fontSize(46);
    T(doc, s.titel, x, y + (kopfH - 46 * 1.2) / 2 + 4, { width: spW, align: "center" });
    let cy = kartenTop;
    if (proSpalte[i].length === 0) {
      doc.font("R").fontSize(24).fillColor(FARBE.grau);
      T(doc, "(keine Karte)", x, cy + mm(4), { width: spW, align: "center" });
    }
    for (const k of proSpalte[i]) {
      cy += karteZeichnen(doc, k, x, cy, spW, f, FARBE[s.key], daten.namen) + kGap;
    }
  });

  const fy = A2.h - fussH - mm(6);
  doc.save();
  doc.moveTo(rand, fy).lineTo(A2.w - rand, fy).lineWidth(3).strokeColor(FARBE.text).stroke();
  doc.restore();
  doc.fillColor(FARBE.text).font("B").fontSize(einzeilig(doc, "B", `Fairer Test: ${daten.fuss}`, breite, 36, 24));
  T(doc, `Fairer Test: ${daten.fuss}`, rand, fy + mm(7), { width: breite, align: "center" });
  return f;
}

function passmarke(doc, x, y) {
  doc.save();
  doc.lineWidth(0.8).strokeColor("#000000");
  doc.moveTo(x - mm(4), y).lineTo(x + mm(4), y).stroke();
  doc.moveTo(x, y - mm(4)).lineTo(x, y + mm(4)).stroke();
  doc.circle(x, y, mm(2)).stroke();
  doc.restore();
}

/** @param {"a2"|"a3"} art */
export async function posterPdf(daten, art = "a2") {
  if (art === "a2") {
    const doc = neuesDokument([A2.w, A2.h]);
    doc.addPage();
    zeichnePoster(doc, daten);
    return alsBuffer(doc);
  }
  // Zwei A3-Blätter quer (420 × 297 mm). Das Poster wird leicht verkleinert, damit sich die
  // Blätter 1 cm überlappen: Blatt 1 zeigt 0–297 mm, Blatt 2 zeigt 287–584 mm.
  const A3 = { w: mm(420), h: mm(297) };
  const ueberlappung = mm(10);
  const s = (2 * A3.h - ueberlappung) / A2.h;
  const x0 = (A3.w - A2.w * s) / 2;
  const doc = neuesDokument([A3.w, A3.h]);
  const markeY = [A3.h - ueberlappung / 2, ueberlappung / 2]; // Mitte der Überlappung auf Blatt 1 bzw. 2
  for (const [i, versatz] of [0, A3.h - ueberlappung].entries()) {
    doc.addPage();
    doc.save();
    doc.translate(x0, -versatz);
    doc.scale(s);
    zeichnePoster(doc, daten);
    doc.restore();
    passmarke(doc, mm(10), markeY[i]);
    passmarke(doc, A3.w - mm(10), markeY[i]);
    doc.font("R").fontSize(9).fillColor(FARBE.grau);
    const hinweis = i === 0
      ? "Blatt 1 von 2 (oben). Unten 1 cm Klebekante: Blatt 2 darunterlegen, bis die Passmarken übereinanderliegen."
      : "Blatt 2 von 2 (unten). Oben 1 cm Überlappung mit Blatt 1.";
    doc.text(hinweis, mm(16), i === 0 ? mm(6) : A3.h - mm(10), { width: A3.w - mm(32), align: "left", lineBreak: false });
  }
  return alsBuffer(doc);
}

// ---------- Karten einzeln ----------

/** @param {"A5"|"A4"} format */
export async function kartenPdf(daten, format = "A5") {
  const doc = neuesDokument(format);
  const g = format === "A4" ? 1.41 : 1; // A4 ist um √2 grösser
  const karten = SPALTEN.flatMap((s) => daten.karten.filter((k) => k.urteil === s.key));
  if (karten.length === 0) {
    doc.addPage();
    doc.font("R").fontSize(20).fillColor(FARBE.grau).text("Noch keine Karten.", mm(20), mm(30));
    return alsBuffer(doc);
  }
  for (const k of karten) {
    doc.addPage();
    const W = doc.page.width;
    const H = doc.page.height;
    const rand = mm(14) * g;
    const breite = W - 2 * rand;
    const spalte = SPALTEN.find((s) => s.key === k.urteil);
    doc.save();
    doc.rect(0, 0, W, mm(26) * g).fill(FARBE[k.urteil]);
    doc.restore();
    doc.fillColor("#ffffff").font("B").fontSize(40 * g);
    doc.text(spalte.titel, rand, mm(7) * g, { width: breite });
    const fussY = H - mm(20) * g;
    // Inhalt so gross wie möglich, aber über der Fusszeile.
    const inhalt = (f, zeichnen) => {
      let y = mm(36) * g;
      const schritt = (font, size, text, opts = {}) => {
        doc.font(font).fontSize(size * f * g);
        const h = doc.heightOfString(text, { width: breite, ...opts });
        if (zeichnen) T(doc, text, rand, y, { width: breite, ...opts });
        y += h;
      };
      if (zeichnen) doc.fillColor(FARBE.text);
      schritt("B", 34, k.tipp, { lineGap: 2 });
      y += mm(8) * g;
      if (zeichnen) doc.fillColor(FARBE.grau);
      schritt("B", 14, "SO GEHT'S", { characterSpacing: 1 });
      y += 4;
      if (zeichnen) doc.fillColor(FARBE.text);
      schritt("R", 24, zitat(k.soGehts), { lineGap: 3 });
      y += mm(8) * g;
      if (zeichnen) doc.fillColor(FARBE.grau);
      schritt("B", 14, "UNSER BELEG", { characterSpacing: 1 });
      y += 4;
      if (zeichnen) doc.fillColor(FARBE.text);
      schritt("R", 18, k.beleg, { lineGap: 2 });
      if (daten.namen) {
        y += mm(4) * g;
        if (zeichnen) doc.fillColor(FARBE.grau);
        schritt("R", 14, `Gruppe ${k.gruppe}`);
      }
      return y;
    };
    let f = 1;
    while (f > 0.6 && inhalt(f, false) > fussY - mm(4) * g) f -= 0.025;
    inhalt(f, true);
    doc.save();
    doc.moveTo(rand, fussY).lineTo(W - rand, fussY).lineWidth(1).strokeColor(FARBE.rand).stroke();
    doc.restore();
    const fuss = `Fairer Test: ${daten.fuss}`;
    doc.fillColor(FARBE.grau).fontSize(einzeilig(doc, "R", fuss, breite, 11 * g, 6));
    T(doc, fuss, rand, H - mm(16) * g, { width: breite, align: "center" });
  }
  return alsBuffer(doc);
}
