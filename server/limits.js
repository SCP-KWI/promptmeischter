// Einfache Zähler mit festen Zeitfenstern, nur im Arbeitsspeicher (wie beim Wächter).
// Pro Gerät, pro Gruppe und global – nicht pro IP, weil im Schulnetz die ganze Klasse
// dieselbe öffentliche IP hat.

export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

const buckets = new Map(); // key -> { window, count, windowMs }

function peekOk(key, windowMs, max, weight = 1) {
  const window = Math.floor(Date.now() / windowMs);
  const entry = buckets.get(key);
  const count = !entry || entry.window !== window ? 0 : entry.count;
  return count + weight <= max;
}

function hit(key, windowMs, weight = 1) {
  const window = Math.floor(Date.now() / windowMs);
  const entry = buckets.get(key);
  if (!entry || entry.window !== window) buckets.set(key, { window, count: weight, windowMs });
  else entry.count += weight;
}

/**
 * Prüft mehrere Limits auf einmal und zählt nur, wenn alle frei sind.
 * @param {Array<[string, number, number, string]>} checks [key, windowMs, max, art]
 * @param {number} weight so viele Aufrufe auf einmal (z. B. 2 × N beim Start eines Experiments)
 * @returns {null | string} die Art des ersten erreichten Limits
 */
export function check(checks, weight = 1) {
  for (const [key, ms, max, kind] of checks) {
    if (!peekOk(key, ms, max, weight)) return kind;
  }
  for (const [key, ms] of checks) hit(key, ms, weight);
  return null;
}

/** Nur für Tests: alle Zähler zurücksetzen. */
export function resetLimits() {
  buckets.clear();
  lastCall.clear();
}

export function checkSimple(key, max, windowMs = MINUTE) {
  return check([[key, windowMs, max, "limit"]]) === null;
}

/** Globale Limits für Modellaufrufe (alle Klassen zusammen). */
export function globalChecks(limits) {
  return [
    ["g:h", HOUR, limits.globalPerHour, "global"],
    ["g:d", DAY, limits.globalPerDay, "global"],
  ];
}

// Mindestabstand zwischen zwei Aufrufen (z. B. «KI verbessern lassen»).
const lastCall = new Map();
export function spacing(key, ms) {
  const now = Date.now();
  const last = lastCall.get(key) ?? 0;
  if (now - last < ms) return Math.ceil((ms - (now - last)) / 1000);
  lastCall.set(key, now);
  return 0;
}

// Alte Einträge aufräumen, damit der Speicher nicht wächst.
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of buckets) {
    if (Math.floor(now / entry.windowMs) !== entry.window) buckets.delete(key);
  }
  for (const [key, t] of lastCall) if (now - t > DAY) lastCall.delete(key);
}, 5 * MINUTE).unref();
