// Anzeige von Ergebnis, Streudiagramm, aufgedeckten Antworten und Diff.
// Gebraucht auf der Gruppen-Seite und bei der Lehrperson.

import { el, markdown } from "./gemeinsam.js";
import { fmt, DECKE_TEXT } from "./statistik.js";
import { diff } from "./diff.js";

const SVG = "http://www.w3.org/2000/svg";
function s(tag, attrs = {}, ...kinder) {
  const n = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  for (const k of kinder) n.append(k instanceof Node ? k : document.createTextNode(String(k)));
  return n;
}

/** Bezeichnungen der beiden Varianten: Runde 1 (Tipp) oder Runde 2 (Grundprompt schlagen). */
export const NAMEN = {
  tipp: { o: "ohne Tipp", m: "mit Tipp", O: "Ohne Tipp", M: "Mit Tipp" },
  besser: { o: "Grundprompt", m: "verbessert", O: "Grundprompt", M: "Verbessert" },
};
const namenVon = (e) => NAMEN[e?.art === "besser" ? "besser" : "tipp"];

/** Streudiagramm: eine Zeile pro Variante, jeder Wert ein Punkt, Strich = Mittelwert. */
export function streudiagramm(ohne, mit, namen = NAMEN.tipp) {
  const W = 440; // schmal, damit Punkte und Beschriftung auch auf dem Handy gross genug sind
  const links = 84;
  const rechts = 24;
  const breite = W - links - rechts;
  const zeileH = 64;
  const H = 40 + 2 * zeileH;
  const x = (v) => links + (v / 3) * breite;
  const svg = s("svg", { class: "streu", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `Punkte ${namen.o}: ${ohne.map(fmt).join(", ")}. ${namen.M}: ${mit.map(fmt).join(", ")}.` });
  for (let v = 0; v <= 3; v++) {
    svg.append(s("line", { class: "achse", x1: x(v), x2: x(v), y1: 10, y2: H - 26 }));
    svg.append(s("text", { x: x(v), y: H - 8, "text-anchor": "middle" }, `${v}`));
  }
  [[namen.o, ohne, "o"], [namen.m, mit, "m"]].forEach(([titel, werte, v], i) => {
    const y = 18 + i * zeileH + zeileH / 2;
    svg.append(s("text", { x: 4, y: y + 5 }, titel));
    // gleiche Werte nebeneinander stapeln
    const gesehen = new Map();
    for (const w of werte) {
      const key = fmt(w);
      const k = gesehen.get(key) ?? 0;
      gesehen.set(key, k + 1);
      const dy = (k % 2 === 0 ? -1 : 1) * Math.ceil(k / 2) * 11;
      svg.append(s("circle", { class: `punkt-${v}`, cx: x(w), cy: y + dy, r: 7 }));
    }
    if (werte.length) {
      const m = werte.reduce((a, b) => a + b, 0) / werte.length;
      svg.append(s("line", { class: "mittel", x1: x(m), x2: x(m), y1: y - 24, y2: y + 24 }));
    }
  });
  return svg;
}

export function diffAnsicht(alt, neu) {
  const box = el("div", { class: "diff" });
  diff(alt, neu).forEach((op, i) => {
    if (i) box.append(" ");
    if (op.typ === "gleich") box.append(op.text);
    else if (op.typ === "neu") box.append(el("ins", {}, op.text));
    else box.append(el("del", {}, op.text));
  });
  return box;
}

export function hinweisListe(hinweise) {
  if (!hinweise?.length) return null;
  return el("ul", { class: "hinweise" },
    hinweise.map((h) => el("li", { class: h.ok === true ? "ok" : h.ok === false ? "nein" : "" }, (h.ok === true ? "✓ " : h.ok === false ? "✗ " : "") + h.text)),
  );
}

/**
 * Ganze Ergebnis-Ansicht eines Durchgangs.
 * @param {object} e Ergebnis vom Server
 * @param {object} aufgabe Aufgabe (mit Kriterien)
 * @param {{korrigieren?: (platz: number, punkte: object) => Promise<void>}} opt
 */
export function ergebnisAnsicht(e, aufgabe, { korrigieren = null } = {}) {
  const box = el("div", { class: "stapel" });
  const n = namenVon(e);
  if (e.art === "besser" && e.geschlagen) {
    box.append(el("div", { class: "hinweis vorschlag" }, el("strong", {}, "Haben Sie Ihren Grundprompt geschlagen? "), e.geschlagen));
  }
  const zahl = (titel, k) =>
    el("div", { class: "karte" }, el("span", { class: "klein" }, titel), el("strong", {}, k.n ? fmt(k.mittel) : "–"),
      el("span", { class: "klein" }, k.n ? `von ${fmt(k.min)} bis ${fmt(k.max)} · ${k.n} Antworten` : "keine Antworten"));
  box.append(el("div", { class: "zahlen" }, zahl(`${n.O} (Mittelwert, 0–3)`, e.ohne), zahl(`${n.M} (Mittelwert, 0–3)`, e.mit)));
  box.append(streudiagramm(e.werte.ohne, e.werte.mit, n));
  box.append(el("p", { class: "klein" }, `Jeder Punkt ist eine Antwort, der Strich der Mittelwert. Grau: ${n.o}, farbig: ${n.m}.`));
  if (e.vorschlag?.decke) {
    box.append(el("div", { class: "hinweis warn-box" }, el("strong", {}, "Decke: "), DECKE_TEXT[e.vorschlag.decke],
      e.art === "besser" ? null : " Als Urteil passt dann «nicht messbar»: Ihr Test sagt nichts darüber, ob der Tipp hilft, wenn der Grundprompt Lücken hat."));
  }
  if (e.kriterien?.length > 1) {
    box.append(el("div", { class: "tabelle-wrap" }, el("table", { class: "tabelle" },
      el("tr", {}, el("th", {}, "Kriterium"), el("th", { class: "zahl" }, n.o), el("th", { class: "zahl" }, n.m), el("th", { class: "zahl" }, "Unterschied")),
      e.kriterien.map((k) => {
        const d = k.mit.mittel - k.ohne.mittel;
        return el("tr", {}, el("td", {}, k.name), el("td", { class: "zahl" }, fmt(k.ohne.mittel)), el("td", { class: "zahl" }, fmt(k.mit.mittel)),
          el("td", { class: "zahl" }, `${d > 0 ? "+" : ""}${fmt(d)}`));
      }))));
  }
  if (e.vorschlag) {
    box.append(el("div", { class: "hinweis vorschlag" }, el("strong", {}, "Vorschlag der App: "), e.vorschlag.text,
      el("br"), el("span", { class: "klein" }, "Entscheiden tun Sie als Gruppe.")));
  }
  if (e.loesung) box.append(el("div", { class: "hinweis" }, el("strong", {}, "Richtige Lösung: "), e.loesung));

  box.append(el("details", { class: "verlauf-box" }, el("summary", {}, `Die beiden Prompts (grün = ${n.m} neu, rot = gestrichen)`),
    el("h3", {}, e.art === "besser" ? "Grundprompt (aus Runde 1)" : "Grundprompt (ohne Tipp)"), el("div", { class: "vorschau" }, e.grundprompt),
    el("h3", {}, `${n.M}, Änderungen`), diffAnsicht(e.grundprompt, e.variante)));

  const liste = el("div", { class: "antworten" });
  for (const a of e.antworten) {
    const kopf = el("div", { class: "antwort-kopf" },
      el("strong", {}, `Antwort ${a.platz} · ${a.variante === "o" ? n.o : n.m}`),
      el("span", { class: "badge" }, `${fmt(a.punktzahl)} Punkte`));
    const punkte = el("p", { class: "klein" },
      aufgabe.kriterien.map((k) => {
        const kor = a.korrektur && a.korrektur[k.key] !== undefined;
        return `${k.name}: ${kor ? `${a.korrektur[k.key]} (korrigiert, vorher ${a.punkte[k.key]})` : a.punkte[k.key]}`;
      }).join(" · "));
    const karte = el("article", { class: `antwort ${a.variante === "o" ? "ohne" : "mit"}` }, kopf,
      a.abgelehnt ? el("p", { class: "fehler" }, "Das Modell hat abgelehnt (0 Punkte).") : markdown(a.text),
      a.abgeschnitten ? el("p", { class: "klein" }, "An der Längengrenze abgeschnitten.") : null,
      hinweisListe(a.hinweise), punkte);
    if (korrigieren && !a.abgelehnt) {
      const knopf = el("button", { type: "button", class: "link" }, "Bewertung korrigieren");
      knopf.addEventListener("click", () => {
        knopf.replaceWith(skala(aufgabe, { ...a.punkte, ...(a.korrektur ?? {}) }, async (neu) => korrigieren(a.platz, neu)));
      });
      karte.append(knopf);
    }
    liste.append(karte);
  }
  box.append(el("h3", {}, "Alle Antworten, aufgedeckt"), liste);
  return box;
}

/**
 * Knöpfe 0–3 pro Kriterium.
 * @param {(punkte: object, key: string) => void} onWahl wird bei jedem Klick mit allen Punkten aufgerufen
 */
export function skala(aufgabe, punkte, onWahl) {
  const stand = { ...(punkte ?? {}) };
  const box = el("div", { class: "skala" });
  for (const k of aufgabe.kriterien) {
    const text = el("div", { class: "stufe-text" }, stand[k.key] !== undefined ? k.stufen[stand[k.key]] ?? "" : "");
    const knoepfe = k.werte.map((w) =>
      el("button", { type: "button", "aria-pressed": String(stand[k.key] === w), title: k.stufen[w] ?? "", "data-w": w }, String(w)),
    );
    const gruppe = el("div", { class: "stufen", role: "group", "aria-label": k.name }, knoepfe);
    for (const b of knoepfe) {
      b.addEventListener("click", () => {
        const w = Number(b.dataset.w);
        stand[k.key] = w;
        for (const x of knoepfe) x.setAttribute("aria-pressed", String(x === b));
        text.textContent = k.stufen[w] ?? "";
        onWahl({ ...stand }, k.key);
      });
    }
    box.append(el("div", { class: "kriterium" }, el("div", { class: "name" }, k.name), gruppe, text));
  }
  return box;
}

export function aufgabeAnsicht(a, { mitKriterien = true } = {}) {
  if (!a) return el("p", {}, "Noch keine Aufgabe zugeteilt.");
  return el("div", {},
    el("p", {}, el("strong", {}, `${a.name}: `), a.ziel),
    el("div", { class: "aufgabe-text" }, a.text),
    a.format ? el("div", {}, el("p", { class: "klein" }, "Verlangtes Format:"), el("div", { class: "vorschau" }, a.format)) : null,
    mitKriterien
      ? el("div", {}, el("p", { class: "klein" }, "So wird bewertet (je 0–3 Punkte):"),
          el("ul", { class: "kriterien-liste" }, a.kriterien.map((k) =>
            el("li", {}, el("strong", {}, k.name), ": ",
              Object.entries(k.stufen).sort(([x], [y]) => Number(y) - Number(x)).map(([w, t]) => `${w} = ${t}`).join(" · ")))))
      : null,
  );
}
