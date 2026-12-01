// Lädt Tipps, Aufgaben und Zufall-Vorschläge aus config/*.json und prüft sie.
// Fehler in den Dateien stehen beim Start im Log; der Server startet dann nicht.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "./config.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = config.configDir || path.resolve(here, "..", "config");

function lies(name) {
  const file = path.join(dir, name);
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    throw new Error(`config/${name} kann nicht gelesen werden: ${err.message}`);
  }
}

const ARTEN = new Set(["einfuegen", "ergaenzen", "umformulieren", "ki"]);

export function pruefeKatalog(tipps, aufgaben, zufall) {
  const fehler = [];
  const aufgabenKeys = new Set();
  for (const a of aufgaben) {
    if (!a.key || !a.name || !a.ziel) fehler.push(`Aufgabe ohne key/name/ziel: ${JSON.stringify(a).slice(0, 60)}`);
    if (!a.bei) fehler.push(`Aufgabe ${a.key}: bei fehlt (z. B. «bei der E-Mail»)`);
    if (!a.besser?.kontext || !a.besser?.beispiel) fehler.push(`Aufgabe ${a.key}: besser.kontext/besser.beispiel fehlen`);
    if (aufgabenKeys.has(a.key)) fehler.push(`Aufgabe doppelt: ${a.key}`);
    aufgabenKeys.add(a.key);
    if (!Array.isArray(a.kriterien) || a.kriterien.length === 0) fehler.push(`Aufgabe ${a.key}: keine Kriterien`);
    for (const k of a.kriterien ?? []) {
      if (!k.key || !k.name || !k.stufen) fehler.push(`Aufgabe ${a.key}: Kriterium unvollständig`);
      const werte = k.werte ?? [0, 1, 2, 3];
      if (!werte.every((w) => Number.isInteger(w) && w >= 0 && w <= 3)) fehler.push(`Aufgabe ${a.key}/${k.key}: werte nur 0–3`);
    }
    if (!Array.isArray(a.varianten) || a.varianten.length === 0) fehler.push(`Aufgabe ${a.key}: keine Varianten`);
    for (const v of a.varianten ?? []) {
      if (!v.key || !v.text) fehler.push(`Aufgabe ${a.key}: Variante ohne key/text`);
      if (a.pruefungen?.ergebnis && !v.loesungMuster) fehler.push(`Aufgabe ${a.key}/${v.key}: loesungMuster fehlt`);
      if (v.loesungMuster) {
        try {
          new RegExp(v.loesungMuster);
        } catch {
          fehler.push(`Aufgabe ${a.key}/${v.key}: loesungMuster ist kein gültiger regulärer Ausdruck`);
        }
      }
    }
  }
  const tippKeys = new Set();
  for (const t of tipps) {
    if (!t.key || !t.name) fehler.push(`Tipp ohne key/name`);
    if (tippKeys.has(t.key)) fehler.push(`Tipp doppelt: ${t.key}`);
    tippKeys.add(t.key);
    if (!ARTEN.has(t.aenderung)) fehler.push(`Tipp ${t.key}: aenderung muss ${[...ARTEN].join("/")} sein`);
    if (!Array.isArray(t.aufgaben) || t.aufgaben.length === 0) fehler.push(`Tipp ${t.key}: keine passenden Aufgaben`);
    for (const k of t.aufgaben ?? []) if (!aufgabenKeys.has(k)) fehler.push(`Tipp ${t.key}: Aufgabe ${k} gibt es nicht`);
  }
  if (!Array.isArray(zufall) || zufall.length === 0) fehler.push("zufall.json: keine Vorschläge");
  return fehler;
}

const tippsRoh = lies("tipps.json").tipps ?? [];
const aufgabenRoh = lies("aufgaben.json").aufgaben ?? [];
const zufallRoh = lies("zufall.json").vorschlaege ?? [];
const fehler = pruefeKatalog(tippsRoh, aufgabenRoh, zufallRoh);
if (fehler.length) throw new Error(`Fehler in config/:\n- ${fehler.join("\n- ")}`);

export const TIPPS = tippsRoh;
export const AUFGABEN = aufgabenRoh;
export const ZUFALL_VORSCHLAEGE = zufallRoh;

export const tipp = (key) => TIPPS.find((t) => t.key === key) ?? null;
export const aufgabe = (key) => AUFGABEN.find((a) => a.key === key) ?? null;
export function variante(aufgabeKey, varKey) {
  const a = aufgabe(aufgabeKey);
  return a?.varianten.find((v) => v.key === varKey) ?? a?.varianten[0] ?? null;
}
export const werteVon = (kriterium) => kriterium.werte ?? [0, 1, 2, 3];

/** Was die SuS über Tipp und Aufgabe sehen (ohne Lösung). */
export function aufgabeFuerSuS(aufgabeKey, varKey) {
  const a = aufgabe(aufgabeKey);
  const v = variante(aufgabeKey, varKey);
  if (!a || !v) return null;
  return {
    key: a.key,
    name: a.name,
    ziel: a.ziel,
    text: v.text,
    alltag: v.alltag ?? v.text,
    titel: v.titel,
    bei: a.bei,
    besser: a.besser,
    format: a.format ?? null,
    grundpromptHinweis: a.grundprompt ?? "",
    bewertenHinweis: a.bewertenHinweis ?? "",
    kriterien: a.kriterien.map((k) => ({ key: k.key, name: k.name, werte: werteVon(k), stufen: k.stufen })),
    pruefungen: a.pruefungen ?? {},
  };
}

export function tippFuerSuS(key) {
  const t = tipp(key);
  if (!t) return null;
  return { key: t.key, name: t.name, kurz: t.kurz, anleitung: t.anleitung, beispiel: t.beispiel, aenderung: t.aenderung, soGehts: t.soGehts };
}
