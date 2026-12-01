// Automatische Prüfungen einer Antwort (Wortzahl, Zeilen, Quiz-Format, Ergebnis).
// Sie sind nur Hinweise für die Bewertenden; bewerten tun die SuS selbst.
// Läuft im Browser und auf dem Server.

/** Markdown-Zeichen entfernen, damit **fett** oder ## Titel nicht mitzählen. */
export function ohneMarkdown(text) {
  return String(text ?? "")
    .replace(/```[\s\S]*?```/g, (m) => m.replace(/```\w*/g, ""))
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/(\*\*|__)(.*?)\1/g, "$2")
    .replace(/(^|[^*\w])[*_]([^*_\n]+)[*_](?=[^*\w]|$)/g, "$1$2")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/^\s*(---|\*\*\*)\s*$/gm, "");
}

export function wortzahl(text) {
  return (ohneMarkdown(text).match(/[\p{L}\p{N}]+(?:[-'’.,][\p{L}\p{N}]+)*/gu) ?? []).length;
}

export function zeilen(text) {
  return ohneMarkdown(text)
    .split("\n")
    .map((z) => z.trim())
    .filter(Boolean);
}

export function quizZaehlen(text) {
  const z = zeilen(text);
  const fragen = z.filter((l) => /^(?:Frage\s*)?\d+\s*[.):]\s*\S/i.test(l)).length;
  const optionen = z.filter((l) => /^[A-D]\s*[).:]\s*\S/.test(l)).length;
  const loesungen = z.filter((l) => /^(?:Richtige\s+)?L(?:ö|oe)sung\s*:\s*[A-D]\b/i.test(l)).length;
  return { fragen, optionen, loesungen };
}

export function ergebnisEnthalten(text, muster) {
  if (!muster) return null;
  try {
    return new RegExp(muster).test(ohneMarkdown(text));
  } catch {
    return null;
  }
}

/**
 * Hinweise für eine Antwort.
 * @param {string} text
 * @param {object} pruefungen aus aufgaben.json
 * @param {{loesungMuster?: string, mitErgebnis?: boolean}} opt
 * @returns {{key: string, text: string, ok: boolean|null}[]}
 */
export function hinweise(text, pruefungen = {}, { loesungMuster = null, mitErgebnis = false } = {}) {
  const out = [];
  const w = wortzahl(text);
  if (pruefungen.maxWoerter) {
    out.push({ key: "woerter", text: `${w} Wörter (höchstens ${pruefungen.maxWoerter})`, ok: w <= pruefungen.maxWoerter });
  } else {
    out.push({ key: "woerter", text: `${w} Wörter`, ok: null });
  }
  if (pruefungen.zeilen) {
    const n = zeilen(text).length;
    out.push({ key: "zeilen", text: `${n} Zeilen (verlangt: ${pruefungen.zeilen})`, ok: n === pruefungen.zeilen });
  }
  if (pruefungen.quiz) {
    const q = quizZaehlen(text);
    const n = pruefungen.quiz;
    const ok = q.fragen === n && q.optionen === 4 * n && q.loesungen === n;
    out.push({
      key: "quiz",
      text: `${q.fragen} Fragen, ${q.optionen} Antworten A–D, ${q.loesungen} Lösungen (verlangt: ${n}, ${4 * n}, ${n})`,
      ok,
    });
  }
  if (pruefungen.ergebnis && mitErgebnis) {
    const ok = ergebnisEnthalten(text, loesungMuster);
    out.push({ key: "ergebnis", text: ok ? "Richtiges Ergebnis kommt vor" : "Richtiges Ergebnis kommt nicht vor", ok });
  }
  return out;
}
