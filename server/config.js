// Liest die Einstellungen aus den Umgebungsvariablen (.env via docker compose).

function int(name, fallback) {
  const v = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(v) && v > 0 ? v : fallback;
}

function parseClassCodes(raw) {
  // "5a:ALPHORN24,5b:BERGSEE24" -> Map(code -> klasse)
  const map = new Map();
  for (const entry of (raw ?? "").split(",")) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    const idx = trimmed.indexOf(":");
    const klasse = idx > 0 ? trimmed.slice(0, idx).trim() : trimmed;
    const code = (idx > 0 ? trimmed.slice(idx + 1) : trimmed).trim().toUpperCase();
    if (code) map.set(code, klasse);
  }
  return map;
}

// Die zwei Modelle, zwischen denen die Lehrperson wählt. Beide ohne Nachdenken und mit
// Standard-Effort und Standard-Temperatur (die sich bei diesen Modellen nicht mehr ändern lässt).
// Preise USD pro 1 Mio. Tokens, Quelle: platform.claude.com/docs/en/about-claude/pricing
// (Stand 1.12.2026; Haiku: Prompts bis 100 000 Tokens).
export const MODELLE = {
  sonnet: {
    key: "sonnet",
    id: (process.env.MODELL_SONNET || "claude-sonnet-5-5").trim(),
    name: "Claude Sonnet 5.5",
    kurz: "Sonnet",
    // Bei Sonnet 5.5 schaltet "between_tools" das Nachdenken ab ("disabled" gibt einen Fehler 400).
    thinking: { type: "between_tools" },
    preis: { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 },
  },
  haiku: {
    key: "haiku",
    id: (process.env.MODELL_HAIKU || "claude-haiku-5-5").trim(),
    name: "Claude Haiku 5.5",
    kurz: "Haiku",
    thinking: { type: "disabled" },
    preis: { input: 0.1, output: 0.5, cacheWrite: 0.125, cacheRead: 0.01 },
  },
};

export const config = {
  port: int("PORT", 3000),
  apiKeySet: Boolean(process.env.ANTHROPIC_API_KEY),
  // "echt" = Anthropic-API, "fake" = erfundene Antworten ohne API (nur für Tests und Simulation)
  modellModus: (process.env.MODELL_MODUS || "echt").trim(),
  // Standardmodell neuer Sitzungen
  standardModell: (process.env.STANDARD_MODELL || "sonnet").trim() === "haiku" ? "haiku" : "sonnet",
  maxTokens: int("MAX_TOKENS", 2000),
  classCodes: parseClassCodes(process.env.CLASS_CODES),
  teacherCode: (process.env.LEHRER_CODE || "").trim(),
  retentionDays: int("AUFBEWAHRUNG_TAGE", 7),
  dbFile: (process.env.DB_DATEI || "").trim(), // leer = data/promptmeischter.db
  configDir: (process.env.CONFIG_ORDNER || "").trim(), // leer = config/
  // Nur für Tests: Verzögerung der erfundenen Antworten (ms)
  fakeDelay: int("FAKE_VERZOEGERUNG_MS", 300),
  limits: {
    zufallPro10Min: int("LIMIT_ZUFALL_PRO_10_MIN", 4), // Durchgänge à 3 Aufrufe pro Gerät
    startsProDurchgang: int("LIMIT_STARTS_PRO_DURCHGANG", 3), // Start + «mehr Durchläufe»
    gruppeProStunde: int("LIMIT_GRUPPE_PRO_STUNDE", 60), // Modellaufrufe pro Gruppe
    kiProDurchgang: int("LIMIT_KI_PRO_DURCHGANG", 3),
    kiAbstandSekunden: int("LIMIT_KI_ABSTAND_SEKUNDEN", 20),
    gruppenProSitzung: int("LIMIT_GRUPPEN_PRO_SITZUNG", 12),
    gleichzeitig: int("LIMIT_GLEICHZEITIG", 12), // Modellaufrufe auf einmal (Warteschlange)
    globalPerHour: int("LIMIT_GLOBAL_PRO_STUNDE", 1500),
    globalPerDay: int("LIMIT_GLOBAL_PRO_TAG", 5000),
    loginPerMinute: int("LIMIT_LOGIN_PRO_MINUTE", 60),
  },
  maxPromptChars: int("MAX_PROMPT_ZEICHEN", 2000),
  maxKartenChars: 150,
  maxGruppenName: 24,
  durchlaeufe: { standard: 3, min: 2, max: 5 },
};
