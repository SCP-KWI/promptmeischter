// Wort-Diff zwischen Grundprompt und Variante und die Warnung «mehr als der Tipp geändert».
// Läuft im Browser (Anzeige beim Bauen) und auf dem Server (Prüfung beim Start).

/** Wörter und Zeilenumbrüche als Tokens. */
export function tokens(text) {
  return String(text ?? "").match(/\n|[^\s]+/g) ?? [];
}

const istWort = (t) => /[\p{L}\p{N}]/u.test(t);

/**
 * Längste gemeinsame Teilfolge, ergibt Operationen in Textreihenfolge.
 * @returns {{typ: "gleich"|"neu"|"weg", text: string}[]}
 */
export function diff(alt, neu) {
  const a = tokens(alt);
  const b = tokens(neu);
  const n = a.length;
  const m = b.length;
  // Tabelle von hinten: L[i][j] = LCS von a[i..] und b[j..]
  const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    }
  }
  const ops = [];
  const push = (typ, text) => {
    const last = ops.at(-1);
    if (last && last.typ === typ) last.text.push(text);
    else ops.push({ typ, text: [text] });
  };
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      push("gleich", a[i]);
      i++;
      j++;
    } else if (L[i + 1][j] >= L[i][j + 1]) push("weg", a[i++]);
    else push("neu", b[j++]);
  }
  while (i < n) push("weg", a[i++]);
  while (j < m) push("neu", b[j++]);
  return ops.map((o) => ({ typ: o.typ, text: o.text.join(" ").replace(/ ?\n ?/g, "\n") }));
}

function woerter(text) {
  return tokens(text).filter(istWort);
}

const mehrzahl = (n, eins, viele) => `${n} ${n === 1 ? eins : viele}`;

/**
 * Prüft, ob die Variante mehr als den Tipp ändert.
 * @param {string} grund
 * @param {string} variante
 * @param {"einfuegen"|"ergaenzen"|"umformulieren"|"ki"|"besser"} art (besser = Runde 2: frei umschreiben)
 * @returns {{warnungen: string[], weg: number, neu: number, basis: number}}
 */
export function pruefeAenderung(grund, variante, art) {
  const warnungen = [];
  const g = String(grund ?? "").trim();
  const v = String(variante ?? "").trim();
  const basis = woerter(g).length;
  if (!g || !v) return { warnungen, weg: 0, neu: 0, basis };
  const ops = diff(g, v);
  const wegWoerter = ops.filter((o) => o.typ === "weg").flatMap((o) => woerter(o.text));
  const neuWoerter = ops.filter((o) => o.typ === "neu").flatMap((o) => woerter(o.text));
  const weg = wegWoerter.length;
  const neu = neuWoerter.length;
  const beispiele = wegWoerter.slice(0, 4).join(", ") + (weg > 4 ? ", …" : "");

  if (g === v || (weg === 0 && neu === 0)) {
    warnungen.push(art === "besser"
      ? "Der verbesserte Prompt ist gleich wie der Grundprompt. Ergänzen Sie Kontext oder ein Beispiel."
      : "Die Variante ist gleich wie der Grundprompt. Fügen Sie den Tipp ein.");
    return { warnungen, weg, neu, basis };
  }
  if (art === "ki" || art === "besser") return { warnungen, weg, neu, basis };

  if (art === "einfuegen") {
    if (weg > 0) {
      warnungen.push(
        `Sie haben im Grundprompt ${mehrzahl(weg, "Wort", "Wörter")} geändert oder gestrichen (${beispiele}). Fair ist: nur den Tipp dazuschreiben, den Rest genau gleich lassen.`,
      );
    }
    if (neu > 60) warnungen.push(`Der Zusatz ist lang (${neu} Wörter). Steht wirklich nur der Tipp drin?`);
  } else if (art === "ergaenzen") {
    if (weg > Math.max(2, Math.round(basis * 0.1))) {
      warnungen.push(
        `Sie haben im Grundprompt ${mehrzahl(weg, "Wort", "Wörter")} geändert oder gestrichen (${beispiele}). Ergänzen ist gut, aber den Grundprompt sollten Sie fast gleich lassen.`,
      );
    }
  } else if (art === "umformulieren") {
    if (weg > Math.max(3, Math.round(basis * 0.4))) {
      warnungen.push(
        `Sie haben sehr viel umgeschrieben (${mehrzahl(weg, "Wort", "Wörter")} gestrichen oder geändert). Der Inhalt soll gleich bleiben, nur der Ton höflicher.`,
      );
    }
    const zahlenAlt = new Set(g.match(/\d+/g) ?? []);
    const neueZahlen = [...new Set(neuWoerter.join(" ").match(/\d+/g) ?? [])].filter((z) => !zahlenAlt.has(z));
    if (neueZahlen.length) {
      warnungen.push(`Neue Zahl in der Variante (${neueZahlen.join(", ")}). Höflichkeit soll keine neuen Vorgaben bringen.`);
    }
    if (neu > Math.max(25, basis)) warnungen.push(`Die Variante hat viel Neues (${neu} Wörter). Steht wirklich nur Höflichkeit drin?`);
  }
  return { warnungen, weg, neu, basis };
}

/**
 * Das längste neue Stück der Variante (für «Und so ging's besser» auf der Karte), höchstens max Zeichen.
 */
export function neuesStueck(alt, neu, max = 150) {
  const stuecke = diff(alt, neu).filter((o) => o.typ === "neu").map((o) => o.text.replace(/\s+/g, " ").trim());
  const t = stuecke.sort((a, b) => b.length - a.length)[0] ?? "";
  if (t.length <= max) return t;
  const kurz = t.slice(0, max - 1);
  const ende = kurz.lastIndexOf(" ");
  return `${(ende > max / 2 ? kurz.slice(0, ende) : kurz).replace(/[\s,;:.–-]+$/, "")}…`;
}
