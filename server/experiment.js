// Ablauf von Zufall und Experiment: Aufrufe starten, Antworten speichern, blinde Bewertung,
// Ergebnis. Die Blindheit hängt an drei Stellen: (1) Die Bewertungsansicht enthält nur Platz,
// Text und Hinweise, (2) die Plätze sind pro Start zufällig gemischt, (3) das Bau-Gerät bekommt
// vor der Bewertung keine Antworttexte.

import { randomInt, randomBytes } from "node:crypto";
import { store } from "./db.js";
import { MODELLE } from "./config.js";
import { frage } from "./modell.js";
import { aufgabe, variante as aufgabenVariante, werteVon } from "./katalog.js";
import { hinweise } from "../public/js/pruefung.js";
import { punktzahl, kennzahlen, vorschlag, belegText, besserZeile, geschlagen, WOERTER_RUNDE2 } from "../public/js/statistik.js";
import { neuesStueck } from "../public/js/diff.js";

export const newId = () => randomBytes(9).toString("base64url");

/** Zufällige Reihenfolge 1..n (Fisher-Yates mit kryptografischem Zufall). */
export function mischen(n) {
  const a = Array.from({ length: n }, (_, i) => i + 1);
  for (let i = n - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------- Aufrufe ----------

async function laufe(answerId, sessionId, modell, prompt, roundId = null) {
  const r = await frage({ modell, prompt });
  store.finishAnswer(answerId, r);
  if (r.kosten || r.inTok) store.addCost(sessionId, r.kosten, r.inTok, r.outTok);
  if (roundId) {
    if (r.status === "abgelehnt") autoNull(answerId, roundId);
    pruefeFertig(roundId);
  }
}

/** Abgelehnte Antworten bekommen automatisch 0 Punkte (mit Vermerk in der Ansicht). */
function autoNull(answerId, roundId) {
  const round = store.round(roundId);
  const a = aufgabe(round?.aufgabe);
  if (!a) return;
  store.rate(answerId, Object.fromEntries(a.kriterien.map((k) => [k.key, 0])));
}

/** Wenn keine Antwort mehr wartet: Durchgang geht in die Bewertung. */
export function pruefeFertig(roundId) {
  const round = store.round(roundId);
  if (!round || round.status !== "laeuft") return;
  const answers = store.answersOfRound(roundId);
  if (answers.some((x) => x.status === "wartet")) return;
  // Alles schon bewertet (z. B. nur Ablehnungen und Fehler)? Dann direkt fertig.
  if (allesBewertet(round, answers)) store.setRated(roundId);
  else store.setRoundStatus(roundId, "bewerten");
}

export function starteZufall(session, prompt, anzahl = 3) {
  const z = store.createZufall(newId(), session.id, prompt, session.modell);
  for (let i = 1; i <= anzahl; i++) {
    const aid = store.createAnswer({ sessionId: session.id, zufallId: z.id, nr: i, modell: session.modell });
    laufe(aid, session.id, session.modell, prompt);
  }
  return z;
}

export function zufallAnsicht(z) {
  return {
    id: z.id,
    prompt: z.prompt,
    modell: MODELLE[z.modell]?.name ?? z.modell,
    erstellt: z.erstellt,
    antworten: store.answersOfZufall(z.id).map((a) => ({
      nr: a.nr,
      status: a.status,
      text: a.text ?? "",
      abgeschnitten: Boolean(a.abgeschnitten),
      woerter: a.text ? hinweise(a.text)[0].text : "",
    })),
  };
}

/**
 * Startet N Aufrufe ohne und N mit Tipp, abwechselnd. Beim ersten Start werden die Prompts
 * eingefroren; «mehr Durchläufe» hängt einen weiteren Stapel an.
 */
export function starteStapel(session, round, n) {
  const { n: maxNr, s: maxStapel, p: maxPlatz } = store.maxNr(round.id);
  const stapel = maxStapel + 1;
  const plaetze = mischen(2 * n).map((p) => p + maxPlatz);
  const jobs = [];
  for (let i = 0; i < 2 * n; i++) {
    const v = i % 2 === 0 ? "o" : "m";
    const aid = store.createAnswer({
      sessionId: session.id,
      roundId: round.id,
      variante: v,
      stapel,
      nr: maxNr + i + 1,
      platz: plaetze[i],
      modell: round.modell ?? session.modell,
    });
    jobs.push([aid, v === "o" ? round.grundprompt : round.variante]);
  }
  for (const [aid, prompt] of jobs) laufe(aid, session.id, round.modell ?? session.modell, prompt, round.id);
  return stapel;
}

// ---------- Rollen ----------

/**
 * Welches Gerät darf diesen Durchgang bewerten?
 * @param {{gruppe: object, rolle: "bauen"|"bewerten"}} geraet
 */
export function darfBewerten(geraet, round, group) {
  if (!geraet || !round || !group) return false;
  if (group.bewertung === "kreuz" && group.bewertet_von) {
    return geraet.gruppe.id === group.bewertet_von && geraet.gruppe.id !== group.id;
  }
  if (geraet.gruppe.id !== group.id) return false;
  if (group.bewertung === "selbst") return true;
  return geraet.rolle !== round.bau_rolle;
}

export function darfBauen(geraet, round) {
  return Boolean(geraet && round && geraet.gruppe.id === round.gruppe_id && geraet.rolle === round.bau_rolle);
}

// ---------- Bewertung ----------

function bewertbar(a) {
  return a.status === "fertig" || a.status === "abgelehnt";
}

export function allesBewertet(round, answers = store.answersOfRound(round.id)) {
  const a = aufgabe(round.aufgabe);
  if (!a) return false;
  return answers.filter(bewertbar).every((x) => punktzahl(x.punkte ? JSON.parse(x.punkte) : null, null, a.kriterien) !== null);
}

/** Blinde Ansicht: nur Platz, Text, Hinweise (ohne Ergebnis), eigene Punkte. Keine IDs, keine Variante. */
export function bewertenAnsicht(round) {
  const a = aufgabe(round.aufgabe);
  const answers = store.answersOfRound(round.id);
  const offen = answers.filter((x) => x.status === "wartet").length;
  const liste = answers
    .filter(bewertbar)
    .sort((x, y) => x.platz - y.platz)
    .map((x) => ({
      platz: x.platz,
      stapel: x.stapel,
      text: x.text ?? "",
      abgelehnt: x.status === "abgelehnt",
      abgeschnitten: Boolean(x.abgeschnitten),
      hinweise: x.status === "fertig" ? hinweise(x.text, a?.pruefungen) : [],
      punkte: x.punkte ? JSON.parse(x.punkte) : null,
    }));
  return {
    status: round.status,
    // Während des Laufs keine Texte: Sonst liesse sich aus der Ankunftsreihenfolge etwas schliessen.
    antworten: round.status === "laeuft" ? [] : liste,
    offen,
    fehler: answers.filter((x) => x.status === "fehler").length,
    fertig: answers.filter(bewertbar).length,
  };
}

/** Prüft und speichert die Punkte für eine Antwort (über den Platz). */
export function bewerte(round, platz, punkteRoh, { korrektur = false } = {}) {
  const a = aufgabe(round.aufgabe);
  const ziel = store.answersOfRound(round.id).find((x) => x.platz === Number(platz) && bewertbar(x));
  if (!a || !ziel) return { error: "antwort" };
  if (ziel.status === "abgelehnt") return { error: "abgelehnt" };
  const punkte = {};
  for (const k of a.kriterien) {
    const w = Number(punkteRoh?.[k.key]);
    if (punkteRoh?.[k.key] === undefined || punkteRoh?.[k.key] === null) continue;
    if (!werteVon(k).includes(w)) return { error: "punkte" };
    punkte[k.key] = w;
  }
  if (korrektur) {
    if (!ziel.punkte) return { error: "nicht-bewertet" };
    const alt = JSON.parse(ziel.punkte);
    const diffs = Object.fromEntries(Object.entries(punkte).filter(([k, w]) => alt[k] !== w));
    store.correct(ziel.id, Object.keys(diffs).length ? diffs : null);
  } else {
    const alt = ziel.punkte ? JSON.parse(ziel.punkte) : {};
    store.rate(ziel.id, { ...alt, ...punkte });
  }
  return { ok: true };
}

// ---------- Ergebnis ----------

/** Punktzahlen pro Variante (gesamt und pro Kriterium) für einen oder mehrere Durchgänge. */
function werteVonRunden(rounds) {
  const ohne = [];
  const mit = [];
  const proKriterium = new Map(); // key -> {name, ohne: [], mit: []}
  for (const r of rounds) {
    const a = aufgabe(r.aufgabe);
    // Nur fertig bewertete Durchgänge: Während «mehr Durchläufe» bewertet werden, bleibt das
    // Ergebnis zu, sonst sähen die Bewertenden schon aufgedeckte Antworten des neuen Stapels.
    if (!a || r.status !== "fertig") continue;
    for (const x of store.answersOfRound(r.id)) {
      if (!bewertbar(x) || !x.punkte) continue;
      const punkte = { ...JSON.parse(x.punkte), ...(x.korrektur ? JSON.parse(x.korrektur) : {}) };
      const p = punktzahl(punkte, null, a.kriterien);
      if (p === null) continue;
      (x.variante === "o" ? ohne : mit).push(p);
      for (const k of a.kriterien) {
        if (!proKriterium.has(k.key)) proKriterium.set(k.key, { key: k.key, name: k.name, ohne: [], mit: [] });
        proKriterium.get(k.key)[x.variante === "o" ? "ohne" : "mit"].push(punkte[k.key]);
      }
    }
  }
  return { ohne, mit, kriterien: [...proKriterium.values()] };
}

const kriterienKennzahlen = (kriterien) =>
  kriterien.map((k) => ({ key: k.key, name: k.name, ohne: kennzahlen(k.ohne), mit: kennzahlen(k.mit) }));

/** Aufgedecktes Ergebnis eines Durchgangs (erst nach der Bewertung). */
export function ergebnis(round) {
  const a = aufgabe(round.aufgabe);
  const v = aufgabenVariante(round.aufgabe, round.aufgabe_variante);
  const { ohne, mit, kriterien } = werteVonRunden([round]);
  const modell = MODELLE[round.modell];
  const besser = round.art === "besser";
  const v2 = vorschlag(ohne, mit, kriterien, besser ? WOERTER_RUNDE2 : undefined);
  return {
    nr: round.nr,
    art: round.art,
    mittel: JSON.parse(round.mittel ?? "[]"),
    geschlagen: besser ? geschlagen(v2) : null,
    grundprompt: round.grundprompt,
    variante: round.variante,
    modell: modell?.name ?? round.modell,
    loesung: v?.loesung ?? null,
    ohne: kennzahlen(ohne),
    mit: kennzahlen(mit),
    werte: { ohne, mit },
    kriterien: kriterienKennzahlen(kriterien),
    vorschlag: v2,
    antworten: store
      .answersOfRound(round.id)
      .filter((x) => bewertbar(x) && x.punkte)
      .sort((x, y) => x.platz - y.platz)
      .map((x) => {
        const punkte = JSON.parse(x.punkte);
        const korr = x.korrektur ? JSON.parse(x.korrektur) : null;
        return {
          platz: x.platz,
          variante: x.variante,
          text: x.text ?? "",
          abgelehnt: x.status === "abgelehnt",
          abgeschnitten: Boolean(x.abgeschnitten),
          punkte,
          korrektur: korr,
          punktzahl: punktzahl(punkte, korr, a.kriterien),
          hinweise: x.status === "fertig" ? hinweise(x.text, a.pruefungen, { loesungMuster: v?.loesungMuster, mitErgebnis: true }) : [],
        };
      }),
  };
}

/**
 * Alle bewerteten Durchgänge einer Gruppe zusammen (für Karte und Poster). Das Urteil über den
 * Tipp kommt nur aus Runde 1 (art «tipp»); Runde 2 gibt die Zeile «Und so ging's besser».
 */
export function gruppenErgebnis(group) {
  const alle = store.roundsOfGroup(group.id).filter((r) => r.status === "fertig");
  const rounds = alle.filter((r) => r.art !== "besser");
  const { ohne, mit, kriterien } = werteVonRunden(rounds);
  const modelle = [...new Set(rounds.map((r) => MODELLE[r.modell]?.kurz ?? r.modell))];
  const v = vorschlag(ohne, mit, kriterien);
  return {
    durchgaenge: rounds.length,
    ohne: kennzahlen(ohne),
    mit: kennzahlen(mit),
    vorschlag: v,
    beleg: belegText(ohne, mit, modelle.join("/"), v?.kriterium ? kriterien.find((k) => k.name === v.kriterium) : null),
    warnung: rounds.some((r) => (JSON.parse(r.warnung ?? "null")?.warnungen ?? []).length > 0),
    runde2: runde2Ergebnis(alle.filter((r) => r.art === "besser")),
  };
}

function runde2Ergebnis(rounds) {
  if (!rounds.length) return null;
  const r = rounds.at(-1);
  const { ohne, mit, kriterien } = werteVonRunden(rounds);
  if (!ohne.length || !mit.length) return null;
  const mittel = JSON.parse(r.mittel ?? "[]");
  const v = vorschlag(ohne, mit, kriterien, WOERTER_RUNDE2);
  return {
    ohne: kennzahlen(ohne),
    mit: kennzahlen(mit),
    mittel,
    geschlagen: geschlagen(v),
    zeile: besserZeile(ohne, mit, mittel),
    beispielVorschlag: neuesStueck(r.grundprompt, r.variante, 150),
  };
}

/** Stand einer Gruppe in Worten (für /lehrer und den Beamer). */
export function standVon(group) {
  const rounds = store.roundsOfGroup(group.id);
  const r = rounds.at(-1);
  const card = store.card(group.id);
  if (group.gesperrt) return { key: "gesperrt", text: "gesperrt" };
  if (!group.tipp) return { key: "zuteilen", text: "wartet auf Zuteilung" };
  if (!r) return { key: "bauen", text: "baut" };
  const answers = store.answersOfRound(r.id);
  const fertig = answers.filter((x) => x.status !== "wartet").length;
  const zusatz = r.art === "besser" ? " (Runde 2)" : rounds.length > 1 ? ` (Durchgang ${r.nr})` : "";
  if (r.status === "bauen") return { key: "bauen", text: `baut${zusatz}` };
  if (r.status === "laeuft") return { key: "laeuft", text: `läuft ${fertig}/${answers.length}${zusatz}` };
  if (r.status === "bewerten") {
    const bewertet = answers.filter((x) => bewertbar(x) && x.punkte).length;
    return { key: "bewerten", text: `wird bewertet ${bewertet}/${answers.filter(bewertbar).length}${zusatz}` };
  }
  if (card) return { key: "karte", text: `Karte fertig${zusatz}` };
  return { key: "ergebnis", text: `Ergebnis da${zusatz}` };
}
