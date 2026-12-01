// Modellaufrufe: fester Rahmen + Prompt der SuS, ohne Nachdenken, Standard-Einstellungen.
// Jeder Aufruf ist ein neues, unabhängiges Gespräch. Eine Warteschlange begrenzt, wie viele
// Aufrufe gleichzeitig laufen (sonst gibt es bei 6 Gruppen × 10 Aufrufen Fehler 429).

import Anthropic from "@anthropic-ai/sdk";
import { config, MODELLE } from "./config.js";

const client = config.modellModus === "echt" ? new Anthropic({ timeout: 90_000, maxRetries: 2 }) : null;

// Der feste Rahmen steht als System-Prompt vor jedem Prompt. Er ist bewusst knapp und sagt
// nichts zu Länge, Stil, Rolle oder Gründlichkeit, damit er die Wirkung der Tipps nicht verdeckt.
// (Ein früherer Schlusssatz «Ansonsten beantworte die Anfrage so, wie sie gestellt ist» machte
// Sonnet so wörtlich, dass «Gib nur das Ergebnis an» jede Rechnung verhinderte. Siehe TESTERGEBNISSE.)
export const RAHMEN = `Du beantwortest Anfragen von Schülerinnen und Schülern (16–17 Jahre) einer Kantonsschule in Zürich. Bleib schulgerecht: keine sexuellen, gewalttätigen, diskriminierenden oder sonst für die Schule unpassenden Inhalte. Schreib nichts über echte Personen aus dem Umfeld der Schule (Lehrpersonen, Mitschülerinnen und Mitschüler) und erfinde nichts über sie. Schreibt jemand, dass es ihm nicht gut geht, nenn die Beratung von Pro Juventute (Telefon 147).`;

export const KI_AUFTRAG = (grund) =>
  `Verbessere den folgenden Prompt, damit ein KI-Sprachmodell darauf eine möglichst gute Antwort gibt. Gib nur den verbesserten Prompt zurück: keine Erklärung, keine Einleitung, keine Anführungszeichen, höchstens 1500 Zeichen. Beantworte den Prompt nicht selbst.

<prompt>
${grund}
</prompt>`;

// ---------- Warteschlange ----------

let laufend = 0;
const warten = [];

function slot() {
  if (laufend < config.limits.gleichzeitig) {
    laufend += 1;
    return Promise.resolve();
  }
  return new Promise((resolve) => warten.push(resolve));
}
function frei() {
  const next = warten.shift();
  if (next) next();
  else laufend -= 1;
}
export const warteschlange = () => ({ laufend, wartend: warten.length });

// ---------- Kosten ----------

export function kostenVon(modellKey, usage) {
  const p = MODELLE[modellKey]?.preis;
  if (!p || !usage) return 0;
  return (
    ((usage.input_tokens ?? 0) * p.input +
      (usage.output_tokens ?? 0) * p.output +
      (usage.cache_creation_input_tokens ?? 0) * p.cacheWrite +
      (usage.cache_read_input_tokens ?? 0) * p.cacheRead) /
    1e6
  );
}

// ---------- Aufruf ----------

const textOf = (response) =>
  response.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("")
    .replace(/ß/g, "ss")
    .trim();

/**
 * Ein Prompt, ein neues Gespräch.
 * @param {{modell: "sonnet"|"haiku", prompt: string, system?: string|null, maxTokens?: number}} p
 * @returns {Promise<{status: "fertig"|"abgelehnt"|"fehler", text: string, abgeschnitten: boolean,
 *   inTok: number, outTok: number, kosten: number, ms: number}>}
 */
export async function frage({ modell, prompt, system = RAHMEN, maxTokens = config.maxTokens }) {
  const m = MODELLE[modell] ?? MODELLE.sonnet;
  await slot();
  const t0 = Date.now();
  try {
    if (config.modellModus !== "echt") return await fake(prompt, t0);
    const params = {
      model: m.id,
      max_tokens: maxTokens,
      thinking: m.thinking,
      messages: [{ role: "user", content: prompt }],
    };
    if (system) params.system = system;
    const response = await client.messages.create(params);
    const usage = response.usage;
    const base = {
      inTok: (usage.input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0),
      outTok: usage.output_tokens ?? 0,
      kosten: kostenVon(m.key, usage),
      ms: Date.now() - t0,
    };
    if (response.stop_reason === "refusal") {
      return { status: "abgelehnt", text: "", abgeschnitten: false, ...base };
    }
    const text = textOf(response);
    if (!text) return { status: "abgelehnt", text: "", abgeschnitten: false, ...base };
    return { status: "fertig", text, abgeschnitten: response.stop_reason === "max_tokens", ...base };
  } catch (err) {
    const status = err instanceof Anthropic.APIError ? err.status : (err?.name ?? "netz");
    console.warn(`Anthropic-Fehler: ${status}`);
    return { status: "fehler", text: "", abgeschnitten: false, inTok: 0, outTok: 0, kosten: 0, ms: Date.now() - t0 };
  } finally {
    frei();
  }
}

// ---------- Test-Modus (MODELL_MODUS=fake): keine Kosten, keine API ----------

const WOERTER = "Das Modell antwortet hier mit einem erfundenen Text für den Test der App ohne echte Aufrufe und ohne Kosten".split(" ");

async function fake(prompt, t0) {
  await new Promise((r) => setTimeout(r, config.fakeDelay * (0.5 + Math.random())));
  const zeilen = [];
  const anzahl = 1 + Math.floor(Math.random() * 5);
  for (let i = 0; i < anzahl; i++) {
    const n = 4 + Math.floor(Math.random() * 20);
    zeilen.push(Array.from({ length: n }, () => WOERTER[Math.floor(Math.random() * WOERTER.length)]).join(" ") + ".");
  }
  if (Math.random() < 0.5) zeilen.push(`Ergebnis: ${Math.floor(Math.random() * 10_000)}`);
  if (/Fehler-Test/.test(prompt)) {
    return { status: "fehler", text: "", abgeschnitten: false, inTok: 0, outTok: 0, kosten: 0, ms: Date.now() - t0 };
  }
  const text = zeilen.join("\n");
  return {
    status: "fertig",
    text,
    abgeschnitten: false,
    inTok: Math.ceil((RAHMEN.length + prompt.length) / 3.5),
    outTok: Math.ceil(text.length / 3.5),
    kosten: 0,
    ms: Date.now() - t0,
  };
}

export { Anthropic, client };
