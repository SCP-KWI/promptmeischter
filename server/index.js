// Promptmeischter – Server: liefert die Seiten aus und beantwortet /api/*.
// Es werden keine Inhalte geloggt. Inhalte liegen nur in der Datenbank und werden mit der
// Sitzung gelöscht (spätestens nach AUFBEWAHRUNG_TAGE). Keine WebSockets: Live-Ansichten
// fragen alle paar Sekunden nach.

import path from "node:path";
import { randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { fileURLToPath } from "node:url";
import Fastify from "fastify";
import fastifyStatic from "@fastify/static";

import { config, MODELLE } from "./config.js";
import { store } from "./db.js";
import { TIPPS, AUFGABEN, ZUFALL_VORSCHLAEGE, tipp, aufgabe, variante, aufgabeFuerSuS, tippFuerSuS } from "./katalog.js";
import { frage, KI_AUFTRAG, warteschlange } from "./modell.js";
import {
  newId, starteZufall, zufallAnsicht, starteStapel, pruefeFertig, darfBewerten, darfBauen,
  bewertenAnsicht, bewerte, allesBewertet, ergebnis, gruppenErgebnis, standVon,
} from "./experiment.js";
import { cleanMessage, isOffensive } from "./filter.js";
import { check, checkSimple, globalChecks, spacing, MINUTE, HOUR } from "./limits.js";
import { pruefeAenderung } from "../public/js/diff.js";
import { posterPdf, kartenPdf } from "./pdf.js";

const here = path.dirname(fileURLToPath(import.meta.url));

export const app = Fastify({
  trustProxy: true, // hinter Nginx Proxy Manager
  bodyLimit: 32 * 1024,
  logger: process.env.LOG === "aus"
    ? false
    : {
        level: process.env.NODE_ENV === "production" ? "warn" : "info",
        serializers: {
          req: (req) => ({ method: req.method, url: req.url.split("?")[0] }),
          res: (res) => ({ statusCode: res.statusCode }),
        },
      },
});

// ---------- Hilfsfunktionen ----------

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const GERAET_RE = /^[A-Za-z0-9_-]{16,64}$/;
const PHASEN = ["zufall", "experiment", "runde2", "karten", "poster"];
const URTEILE = ["hilft", "egal", "schadet", "nichtmessbar"];
const MITTEL = ["kontext", "beispiel", "anderes"];

function gruppenCode() {
  let s = "";
  for (let i = 0; i < 8; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}
const neuerSchluessel = () => randomBytes(18).toString("base64url");

function normCode(raw) {
  return String(raw ?? "").trim().toUpperCase().replace(/\s+/g, "");
}
function normGruppenCode(raw) {
  return normCode(raw).replace(/-/g, "").replace(/^(.{4})(.{4})$/, "$1-$2");
}

function sameSecret(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

function klasseFrom(request) {
  const code = normCode(request.headers["x-klassencode"]);
  return code ? (config.classCodes.get(code) ?? null) : null;
}

function requireSession(request, reply) {
  const klasse = klasseFrom(request);
  if (!klasse) {
    reply.code(401).send({ error: "klassencode" });
    return null;
  }
  const session = store.openSessionOfClass(klasse);
  if (!session) {
    reply.code(409).send({ error: "keine-sitzung" });
    return null;
  }
  return session;
}

/** Gerät einer Gruppe: Gruppen-Code + Schlüssel einer Rolle. */
function geraetVon(request) {
  const g = store.groupByCode(normGruppenCode(request.headers["x-gruppencode"]));
  const key = String(request.headers["x-schluessel"] ?? "");
  if (!g || !key) return null;
  let rolle = null;
  if (g.key_bauen && sameSecret(key, g.key_bauen)) rolle = "bauen";
  else if (g.key_bewerten && sameSecret(key, g.key_bewerten)) rolle = "bewerten";
  if (!rolle) return null;
  return { gruppe: g, rolle, session: store.session(g.sitzung_id) };
}

function requireGeraet(request, reply) {
  const d = geraetVon(request);
  if (!d || !d.session) {
    reply.code(401).send({ error: "gruppencode" });
    return null;
  }
  return d;
}

function requireTeacher(request, reply) {
  const code = String(request.headers["x-lehrercode"] ?? "");
  if (!config.teacherCode || !sameSecret(code, config.teacherCode)) {
    reply.code(401).send({ error: "lehrercode" });
    return false;
  }
  return true;
}

const geraetId = (request) => {
  const id = String(request.headers["x-geraet"] ?? "");
  return GERAET_RE.test(id) ? id : null;
};

function cleanPrompt(raw) {
  return String(raw ?? "")
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
    .replace(/\r\n?/g, "\n")
    .trim();
}

const modellInfo = (key) => ({ key, name: MODELLE[key]?.name ?? key, kurz: MODELLE[key]?.kurz ?? key });
const kannAufrufen = (s) => ["zufall", "experiment", "runde2", "karten"].includes(s.phase);
const kannExperiment = (s) => ["experiment", "runde2", "karten"].includes(s.phase);
// Runde 2 «Schlagen Sie Ihren Grundprompt»: ab der Phase «Runde 2», wenn die Lehrperson sie verwendet.
const kannRunde2Phase = (s) => Boolean(s.runde2) && ["runde2", "karten"].includes(s.phase);
const cleanMittel = (raw) => (Array.isArray(raw) ? MITTEL.filter((m) => raw.includes(m)) : null);

/** Limits für Modellaufrufe einer Gruppe, gewichtet mit der Anzahl Aufrufe. */
function gruppenLimit(groupId, anzahl) {
  return check([[`g:${groupId}`, HOUR, config.limits.gruppeProStunde, "gruppe"], ...globalChecks(config.limits)], anzahl);
}

// ---------- Sicherheits-Header ----------

app.addHook("onSend", async (_request, reply, payload) => {
  reply.header(
    "Content-Security-Policy",
    "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  );
  reply.header("X-Content-Type-Options", "nosniff");
  reply.header("Referrer-Policy", "no-referrer");
  return payload;
});

// ---------- API: SuS ----------

app.get("/api/health", async () => ({ ok: true }));

app.post("/api/login", async (request, reply) => {
  if (!checkSimple(`login:${geraetId(request) ?? request.ip}`, config.limits.loginPerMinute)) {
    return reply.code(429).send({ error: "limit" });
  }
  const klasse = config.classCodes.get(normCode(request.body?.code));
  if (!klasse) return reply.code(401).send({ error: "klassencode" });
  return { ok: true, klasse };
});

app.get("/api/sitzung", async (request, reply) => {
  const klasse = klasseFrom(request);
  if (!klasse) return reply.code(401).send({ error: "klassencode" });
  const s = store.openSessionOfClass(klasse);
  if (!s) return { klasse, sitzung: null };
  return {
    klasse,
    sitzung: { phase: s.phase, modell: modellInfo(s.modell), durchlaeufe: s.durchlaeufe, loeschenAb: s.loeschen_ab },
    vorschlaege: ZUFALL_VORSCHLAEGE,
    maxPrompt: config.maxPromptChars,
  };
});

// ----- Aufgabe 1: Zufall -----

app.post("/api/zufall", async (request, reply) => {
  const s = requireSession(request, reply);
  if (!s) return;
  if (!kannAufrufen(s)) return reply.code(409).send({ error: "phase" });
  const prompt = cleanPrompt(request.body?.prompt);
  if (!prompt) return reply.code(400).send({ error: "leer" });
  if (prompt.length > config.maxPromptChars) return reply.code(400).send({ error: "zu-lang" });
  const geraet = geraetId(request);
  if (!geraet) return reply.code(400).send({ error: "geraet" });
  // Pro Gerät zählen Durchgänge (je 3 Aufrufe), global zählen Aufrufe.
  const kind =
    check([[`z:${geraet}`, 10 * MINUTE, config.limits.zufallPro10Min, "geraet"]], 1) ?? check(globalChecks(config.limits), 3);
  if (kind) return reply.code(429).send({ error: "limit", art: kind });
  const z = starteZufall(s, prompt, 3);
  return { id: z.id };
});

app.get("/api/zufall/:id", async (request, reply) => {
  const s = requireSession(request, reply);
  if (!s) return;
  const z = store.zufall(String(request.params.id));
  if (!z || z.sitzung_id !== s.id) return reply.code(404).send({ error: "unbekannt" });
  return zufallAnsicht(z);
});

// ----- Gruppe gründen und beitreten -----

app.post("/api/gruppe", async (request, reply) => {
  const s = requireSession(request, reply);
  if (!s) return;
  if (!["zufall", "experiment"].includes(s.phase)) return reply.code(409).send({ error: "phase" });
  const name = cleanMessage(request.body?.name, config.maxGruppenName).replace(/\n/g, " ");
  if (name.length < 2) return reply.code(400).send({ error: "name" });
  if (isOffensive(name)) return reply.code(400).send({ error: "name-filter" });
  if (store.groupNameTaken(s.id, name)) return reply.code(409).send({ error: "name-vergeben" });
  if (store.countGroups(s.id) >= config.limits.gruppenProSitzung) return reply.code(429).send({ error: "zu-viele-gruppen" });
  let code;
  do code = gruppenCode();
  while (store.groupByCode(code));
  const key = neuerSchluessel();
  const g = store.tx(() => {
    const grp = store.createGroup(newId(), s.id, name, code, key);
    store.createRound(newId(), grp.id, 1, "bauen");
    return grp;
  });
  return { code: g.code, name: g.name, schluessel: key, rolle: "bauen" };
});

app.post("/api/gruppe/beitreten", async (request, reply) => {
  const s = requireSession(request, reply);
  if (!s) return;
  if (!checkSimple(`beitreten:${geraetId(request) ?? request.ip}`, 20)) return reply.code(429).send({ error: "limit" });
  const g = store.groupByCode(normGruppenCode(request.body?.code));
  if (!g || g.sitzung_id !== s.id) return reply.code(404).send({ error: "gruppencode" });
  const key = neuerSchluessel();
  // Zuerst die Rolle «Bewerten»; ist das Bau-Gerät freigegeben, übernimmt das neue Gerät dieses.
  for (const rolle of ["bewerten", "bauen"]) {
    if (store.claimRole(g.id, rolle, key)) return { code: g.code, name: g.name, schluessel: key, rolle };
  }
  return reply.code(409).send({ error: "voll" });
});

function rundenAnsicht(d, r) {
  const g = d.gruppe;
  const answers = store.answersOfRound(r.id);
  const ichBaue = darfBauen(d, r);
  const ichBewerte = darfBewerten(d, r, g);
  const out = {
    id: r.id,
    nr: r.nr,
    art: r.art,
    status: r.status,
    ichBaue,
    ichBewerte,
    fortschritt: {
      total: answers.length,
      fertig: answers.filter((x) => x.status !== "wartet").length,
      fehler: answers.filter((x) => x.status === "fehler").length,
    },
    starts: r.starts,
    kannMehr: r.art !== "besser" && r.status === "fertig" && r.starts < config.limits.startsProDurchgang && kannExperiment(d.session) && !g.gesperrt,
  };
  if (ichBaue) {
    out.bauen = {
      grundprompt: r.grundprompt,
      grundFest: r.art === "besser",
      variante: r.variante,
      mittel: JSON.parse(r.mittel ?? "[]"),
      ki: JSON.parse(r.ki ?? "[]"),
      kiUebrig: Math.max(0, config.limits.kiProDurchgang - JSON.parse(r.ki ?? "[]").length),
    };
  }
  if (r.status === "fertig") out.ergebnis = ergebnis(r);
  return out;
}

/** Durchgänge anderer Gruppen, die dieses Gerät über Kreuz bewertet. */
function kreuzAufgaben(d) {
  const out = [];
  for (const g of store.groupsOfSession(d.gruppe.sitzung_id)) {
    if (g.id === d.gruppe.id || g.bewertung !== "kreuz" || g.bewertet_von !== d.gruppe.id) continue;
    const rounds = store.roundsOfGroup(g.id);
    const r = rounds.at(-1);
    out.push({
      gruppe: g.name,
      durchgang: r ? { id: r.id, nr: r.nr, art: r.art, status: r.status } : null,
      aufgabe: aufgabeFuerSuS(r?.aufgabe ?? g.aufgabe, r?.aufgabe_variante ?? g.aufgabe_variante),
      ergebnis: r?.status === "fertig" ? ergebnis(r) : null,
    });
  }
  return out;
}

function gruppenAnsicht(d) {
  const { gruppe: g, session: s } = d;
  const rounds = store.roundsOfGroup(g.id);
  const last = rounds.at(-1);
  const partner = g.bewertung === "kreuz" && g.bewertet_von ? store.group(g.bewertet_von) : null;
  const card = store.card(g.id);
  const ges = gruppenErgebnis(g);
  const tippRunden = rounds.filter((r) => r.art !== "besser");
  return {
    gruppe: {
      name: g.name,
      code: g.code,
      gesperrt: Boolean(g.gesperrt),
      bewertung: g.bewertung,
      bewertetVon: partner?.name ?? null,
      zweitesGeraet: Boolean(g.key_bauen && g.key_bewerten),
    },
    rolle: d.rolle,
    klasse: s.klasse,
    phase: s.phase,
    modell: modellInfo(last?.modell ?? s.modell),
    durchlaeufe: s.durchlaeufe,
    loeschenAb: s.loeschen_ab,
    maxPrompt: config.maxPromptChars,
    tipp: tippFuerSuS(last && last.status !== "bauen" ? last.tipp : g.tipp),
    aufgabe: aufgabeFuerSuS(
      last && last.status !== "bauen" ? last.aufgabe : g.aufgabe,
      last && last.status !== "bauen" ? last.aufgabe_variante : g.aufgabe_variante,
    ),
    durchgaenge: rounds.map((r) => rundenAnsicht(d, r)),
    kreuz: kreuzAufgaben(d),
    runde2: Boolean(s.runde2),
    kannRunde2:
      kannRunde2Phase(s) && tippRunden.at(-1)?.status === "fertig" && !rounds.some((r) => r.art === "besser") && !g.gesperrt,
    gesamt: ges,
    karte: card
      ? {
          urteil: card.urteil, beleg: card.beleg, soGehts: card.so_gehts, besserBeispiel: card.besser_beispiel,
          verschoben: Boolean(card.verschoben),
        }
      : null,
    kannKarte: ges.durchgaenge > 0 && ["experiment", "runde2", "karten"].includes(s.phase) && !g.gesperrt,
  };
}

app.get("/api/gruppe", async (request, reply) => {
  const d = requireGeraet(request, reply);
  if (!d) return;
  return gruppenAnsicht(d);
});

// ----- Bauen -----

function requireBauen(request, reply) {
  const d = requireGeraet(request, reply);
  if (!d) return null;
  const r = store.round(String(request.params.id));
  if (!r || !darfBauen(d, r)) {
    reply.code(403).send({ error: "rolle" });
    return null;
  }
  if (d.gruppe.gesperrt) {
    reply.code(423).send({ error: "gesperrt" });
    return null;
  }
  return { ...d, round: r };
}

app.post("/api/durchgang/:id/entwurf", async (request, reply) => {
  const d = requireBauen(request, reply);
  if (!d) return;
  if (d.round.status !== "bauen") return reply.code(409).send({ error: "gestartet" });
  // Runde 2: Der Grundprompt aus Runde 1 bleibt fest.
  const grund = d.round.art === "besser" ? d.round.grundprompt : cleanPrompt(request.body?.grundprompt);
  const varianteText = cleanPrompt(request.body?.variante);
  if (grund.length > config.maxPromptChars || varianteText.length > config.maxPromptChars) {
    return reply.code(400).send({ error: "zu-lang" });
  }
  store.setDraft(d.round.id, grund, varianteText);
  const mittel = cleanMittel(request.body?.mittel);
  if (mittel && d.round.art === "besser") store.setMittel(d.round.id, mittel);
  return { ok: true };
});

app.post("/api/durchgang/:id/ki", async (request, reply) => {
  const d = requireBauen(request, reply);
  if (!d) return;
  const { round: r, gruppe: g, session: s } = d;
  if (r.status !== "bauen") return reply.code(409).send({ error: "gestartet" });
  if (!kannExperiment(s)) return reply.code(409).send({ error: "phase" });
  if (r.art === "besser" || tipp(g.tipp)?.aenderung !== "ki") return reply.code(409).send({ error: "nicht-ki" });
  const grund = cleanPrompt(request.body?.grundprompt ?? r.grundprompt);
  if (!grund) return reply.code(400).send({ error: "leer" });
  if (grund.length > config.maxPromptChars) return reply.code(400).send({ error: "zu-lang" });
  const liste = JSON.parse(r.ki ?? "[]");
  if (liste.length >= config.limits.kiProDurchgang) return reply.code(429).send({ error: "ki-limit" });
  const warte = spacing(`ki:${g.id}`, config.limits.kiAbstandSekunden * 1000);
  if (warte) return reply.code(429).send({ error: "ki-abstand", sekunden: warte });
  const kind = gruppenLimit(g.id, 1);
  if (kind) return reply.code(429).send({ error: "limit", art: kind });
  store.setDraft(r.id, grund, r.variante);
  const res = await frage({ modell: s.modell, prompt: KI_AUFTRAG(grund) });
  if (res.kosten || res.inTok) store.addCost(s.id, res.kosten, res.inTok, res.outTok);
  if (res.status !== "fertig") return reply.code(502).send({ error: res.status });
  const text = res.text.replace(/^<prompt>\s*|\s*<\/prompt>$/g, "").trim();
  liste.push({ grund, text, zeit: Date.now() });
  store.setKi(r.id, liste);
  return { text, zuLang: text.length > config.maxPromptChars, uebrig: config.limits.kiProDurchgang - liste.length };
});

app.post("/api/durchgang/:id/start", async (request, reply) => {
  const d = requireBauen(request, reply);
  if (!d) return;
  const { round: r, gruppe: g, session: s } = d;
  if (r.status !== "bauen") return reply.code(409).send({ error: "gestartet" });
  if (!kannExperiment(s)) return reply.code(409).send({ error: "phase" });
  const besser = r.art === "besser";
  if (besser && !kannRunde2Phase(s)) return reply.code(409).send({ error: "phase" });
  // Runde 2 läuft mit Tipp, Aufgabe und Modell aus Runde 1 (eingefroren), auch wenn die Lehrperson
  // die Zuteilung inzwischen geändert hat.
  const r1 = besser ? store.roundsOfGroup(g.id).filter((x) => x.art !== "besser" && x.status === "fertig").at(-1) : null;
  const tippKey = r1?.tipp ?? g.tipp;
  const aufgabeKey = r1?.aufgabe ?? g.aufgabe;
  const varianteKey = r1?.aufgabe_variante ?? variante(g.aufgabe, g.aufgabe_variante)?.key;
  const t = tipp(tippKey);
  if (!t || !aufgabe(aufgabeKey)) return reply.code(409).send({ error: "keine-zuteilung" });
  const grund = besser ? r.grundprompt : cleanPrompt(request.body?.grundprompt ?? r.grundprompt);
  const varianteText = cleanPrompt(request.body?.variante ?? r.variante);
  if (!grund || !varianteText) return reply.code(400).send({ error: "leer" });
  if (grund.length > config.maxPromptChars || varianteText.length > config.maxPromptChars) {
    return reply.code(400).send({ error: "zu-lang" });
  }
  const warnung = pruefeAenderung(grund, varianteText, besser ? "besser" : t.aenderung);
  if (besser && warnung.warnungen.length) return reply.code(400).send({ error: "gleich" });
  const n = s.durchlaeufe;
  const kind = gruppenLimit(g.id, 2 * n);
  if (kind) return reply.code(429).send({ error: "limit", art: kind });
  const mittel = cleanMittel(request.body?.mittel);
  store.tx(() => {
    store.setDraft(r.id, grund, varianteText);
    if (besser && mittel) store.setMittel(r.id, mittel);
    store.startRound(r.id, {
      tipp: tippKey,
      aufgabe: aufgabeKey,
      variante: varianteKey,
      modell: besser ? (r1?.modell ?? s.modell) : s.modell,
      n,
      warnung,
    });
  });
  starteStapel(s, store.round(r.id), n);
  return { ok: true, warnungen: warnung.warnungen };
});

app.post("/api/durchgang/:id/mehr", async (request, reply) => {
  const d = requireGeraet(request, reply);
  if (!d) return;
  const r = store.round(String(request.params.id));
  // Mehr Durchläufe darf jedes Gerät der Gruppe auslösen (die Prompts sind eingefroren).
  if (!r || r.gruppe_id !== d.gruppe.id) return reply.code(403).send({ error: "rolle" });
  if (d.gruppe.gesperrt) return reply.code(423).send({ error: "gesperrt" });
  if (!kannExperiment(d.session)) return reply.code(409).send({ error: "phase" });
  if (r.status !== "fertig") return reply.code(409).send({ error: "status" });
  if (r.art === "besser") return reply.code(409).send({ error: "runde2" });
  if (r.starts >= config.limits.startsProDurchgang) return reply.code(429).send({ error: "starts-limit" });
  const n = d.session.durchlaeufe;
  const kind = gruppenLimit(d.gruppe.id, 2 * n);
  if (kind) return reply.code(429).send({ error: "limit", art: kind });
  store.moreRound(r.id);
  starteStapel(d.session, store.round(r.id), n);
  return { ok: true };
});

/**
 * Runde 2 «Schlagen Sie Ihren Grundprompt»: neuer Durchgang mit dem Grundprompt aus Runde 1 (fest).
 * Rollen tauschen, wenn die Gruppe ein eigenes Bewerten-Gerät hat: Das Gerät, das in Runde 1
 * bewertet hat, baut jetzt. Sonst (über Kreuz, selbst) baut wieder dasselbe Gerät.
 */
app.post("/api/gruppe/runde2", async (request, reply) => {
  const d = requireGeraet(request, reply);
  if (!d) return;
  const view = gruppenAnsicht(d);
  if (!view.kannRunde2) return reply.code(409).send({ error: "nicht-moeglich" });
  const g = d.gruppe;
  const rounds = store.roundsOfGroup(g.id);
  const r1 = rounds.filter((r) => r.art !== "besser" && r.status === "fertig").at(-1);
  const tauschen = g.bewertung === "eigen" && g.key_bewerten && g.key_bauen;
  const bauRolle = tauschen ? (r1.bau_rolle === "bauen" ? "bewerten" : "bauen") : r1.bau_rolle;
  const nr = Math.max(...rounds.map((r) => r.nr)) + 1;
  try {
    store.createRound(newId(), g.id, nr, bauRolle, "besser", r1.grundprompt);
  } catch {
    return reply.code(409).send({ error: "nicht-moeglich" }); // zwei Geräte gleichzeitig
  }
  return { ok: true, getauscht: Boolean(tauschen) };
});

// ----- Bewerten (blind) -----

/** Aufgabe für die Bewertenden: ohne Alltags-Prompt und Runde-2-Beispiele (die brauchen sie nicht). */
function aufgabeZumBewerten(aufgabeKey, varKey) {
  const a = aufgabeFuerSuS(aufgabeKey, varKey);
  if (!a) return null;
  const { alltag: _alltag, besser: _besser, ...rest } = a;
  return rest;
}

function requireBewerten(request, reply) {
  const d = requireGeraet(request, reply);
  if (!d) return null;
  const r = store.round(String(request.params.id));
  const g = r ? store.group(r.gruppe_id) : null;
  if (!r || !g || !darfBewerten(d, r, g)) {
    reply.code(403).send({ error: "rolle" });
    return null;
  }
  return { ...d, round: r, zielGruppe: g };
}

app.get("/api/bewerten/:id", async (request, reply) => {
  const d = requireBewerten(request, reply);
  if (!d) return;
  const r = d.round;
  return {
    gruppe: d.zielGruppe.name,
    durchgang: r.nr,
    runde: r.art === "besser" ? 2 : 1,
    selbst: d.zielGruppe.bewertung === "selbst",
    aufgabe: aufgabeZumBewerten(r.aufgabe ?? d.zielGruppe.aufgabe, r.aufgabe_variante ?? d.zielGruppe.aufgabe_variante),
    ...bewertenAnsicht(r),
  };
});

app.post("/api/bewerten/:id", async (request, reply) => {
  const d = requireBewerten(request, reply);
  if (!d) return;
  if (d.round.status !== "bewerten") return reply.code(409).send({ error: "status" });
  const res = bewerte(d.round, request.body?.platz, request.body?.punkte);
  if (res.error) return reply.code(400).send(res);
  return { ok: true };
});

app.post("/api/bewerten/:id/abschicken", async (request, reply) => {
  const d = requireBewerten(request, reply);
  if (!d) return;
  if (d.round.status !== "bewerten") return reply.code(409).send({ error: "status" });
  if (!allesBewertet(d.round)) return reply.code(409).send({ error: "unvollstaendig" });
  store.setRated(d.round.id);
  return { ok: true };
});

app.post("/api/bewerten/:id/korrektur", async (request, reply) => {
  const d = requireBewerten(request, reply);
  if (!d) return;
  if (d.round.status !== "fertig") return reply.code(409).send({ error: "status" });
  const res = bewerte(d.round, request.body?.platz, request.body?.punkte, { korrektur: true });
  if (res.error) return reply.code(400).send(res);
  return { ok: true, ergebnis: ergebnis(store.round(d.round.id)) };
});

// ----- Karte -----

function cleanKarte(body) {
  const urteil = String(body?.urteil ?? "");
  const beleg = cleanMessage(body?.beleg, config.maxKartenChars).replace(/\n/g, " ");
  const soGehts = cleanMessage(body?.soGehts, config.maxKartenChars).replace(/\n+/g, " ");
  const besserBeispiel = cleanMessage(body?.besserBeispiel ?? "", config.maxKartenChars).replace(/\n+/g, " ");
  if (!URTEILE.includes(urteil)) return { error: "urteil" };
  if (beleg.length < 3 || soGehts.length < 3) return { error: "leer" };
  if (isOffensive(beleg) || isOffensive(soGehts) || isOffensive(besserBeispiel)) return { error: "filter" };
  return { urteil, beleg, soGehts, besserBeispiel };
}

app.post("/api/gruppe/karte", async (request, reply) => {
  const d = requireGeraet(request, reply);
  if (!d) return;
  const view = gruppenAnsicht(d);
  if (!view.kannKarte) return reply.code(409).send({ error: "nicht-moeglich" });
  const k = cleanKarte(request.body);
  if (k.error) return reply.code(400).send(k);
  store.saveCard(d.gruppe.id, d.session.id, k);
  return { ok: true };
});

// ---------- API: Lehrperson ----------

app.post("/api/lehrer/login", async (request, reply) => {
  if (!checkSimple(`lehrer:${request.ip}`, 10)) return reply.code(429).send({ error: "limit" });
  const code = String(request.body?.code ?? "");
  if (!config.teacherCode || !sameSecret(code, config.teacherCode)) return reply.code(401).send({ error: "lehrercode" });
  return { ok: true };
});

/** Klassencodes einer Klasse (nur für die Lehrperson, damit sie ihn an die Tafel schreiben kann). */
const codesVon = (klasse) => [...config.classCodes].filter(([, k]) => k === klasse).map(([code]) => code);

app.get("/api/lehrer/sitzungen", async (request, reply) => {
  if (!requireTeacher(request, reply)) return;
  const klassen = [...new Set(config.classCodes.values())];
  return {
    klassen,
    klassencodes: Object.fromEntries(klassen.map((k) => [k, codesVon(k)])),
    sitzungen: store.sessions().map((s) => ({
      id: s.id, klasse: s.klasse, erstellt: s.erstellt, loeschenAb: s.loeschen_ab, phase: s.phase,
      gruppen: store.countGroups(s.id), kosten: s.kosten, modell: modellInfo(s.modell),
    })),
  };
});

app.post("/api/lehrer/sitzung", async (request, reply) => {
  if (!requireTeacher(request, reply)) return;
  const klasse = String(request.body?.klasse ?? "");
  if (![...config.classCodes.values()].includes(klasse)) return reply.code(400).send({ error: "klasse" });
  const offen = store.openSessionOfClass(klasse);
  if (offen) return reply.code(409).send({ error: "offen", id: offen.id });
  const s = store.createSession(newId(), klasse, config.standardModell, config.durchlaeufe.standard);
  return { id: s.id };
});

function requireTeacherSession(request, reply, id) {
  if (!requireTeacher(request, reply)) return null;
  const s = store.session(String(id ?? ""));
  if (!s) {
    reply.code(404).send({ error: "sitzung" });
    return null;
  }
  return s;
}

function katalog() {
  return {
    tipps: TIPPS.map((t) => ({ key: t.key, name: t.name, aufgaben: t.aufgaben, aenderung: t.aenderung })),
    aufgaben: AUFGABEN.map((a) => ({ key: a.key, name: a.name, varianten: a.varianten.map((v) => ({ key: v.key, titel: v.titel })) })),
    modelle: Object.values(MODELLE).map((m) => ({ key: m.key, name: m.name })),
    durchlaeufe: config.durchlaeufe,
  };
}

function sitzungAnsicht(s) {
  const groups = store.groupsOfSession(s.id);
  const name = new Map(groups.map((g) => [g.id, g.name]));
  const started = store.roundsOfSession(s.id).some((r) => r.status !== "bauen");
  return {
    sitzung: {
      id: s.id, klasse: s.klasse, klassencodes: codesVon(s.klasse), phase: s.phase, modell: modellInfo(s.modell), durchlaeufe: s.durchlaeufe,
      runde2: Boolean(s.runde2), namenPoster: Boolean(s.namen_poster), erstellt: s.erstellt, loeschenAb: s.loeschen_ab,
      kosten: s.kosten, aufrufe: s.aufrufe, beamerZufall: s.beamer_zufall, modellGesperrt: started,
    },
    warteschlange: warteschlange(),
    gruppen: groups.map((g) => {
      const rounds = store.roundsOfGroup(g.id);
      const ges = gruppenErgebnis(g);
      const r2 = rounds.find((r) => r.art === "besser");
      const warn = rounds.flatMap((r) => JSON.parse(r.warnung ?? "null")?.warnungen ?? []);
      return {
        id: g.id, name: g.name, code: g.code, gesperrt: Boolean(g.gesperrt),
        tipp: g.tipp, aufgabe: g.aufgabe, variante: g.aufgabe_variante,
        bewertung: g.bewertung, bewertetVon: g.bewertet_von, bewertetVonName: name.get(g.bewertet_von) ?? null,
        geraete: { bauen: Boolean(g.key_bauen), bewerten: Boolean(g.key_bewerten) },
        stand: standVon(g),
        durchgaenge: rounds.length,
        warnungen: warn,
        ergebnis: ges.durchgaenge ? { ohne: ges.ohne.mittel, mit: ges.mit.mittel, vorschlag: ges.vorschlag?.urteil } : null,
        runde2: r2 ? { status: r2.status, ohne: ges.runde2?.ohne.mittel ?? null, mit: ges.runde2?.mit.mittel ?? null } : null,
        karte: Boolean(store.card(g.id)),
      };
    }),
    zufall: store.zufallOfSession(s.id).slice(0, 60).map(zufallAnsicht),
    karten: store.cardsOfSession(s.id).map(kartenAnsicht),
    katalog: katalog(),
  };
}

function kartenAnsicht(k) {
  const g = store.group(k.gruppe_id);
  const r2 = g ? gruppenErgebnis(g).runde2 : null;
  const a = aufgabe(k.aufgabe ?? g?.aufgabe);
  return {
    gruppeId: k.gruppe_id, gruppe: k.gruppe_name, tipp: tipp(k.tipp)?.name ?? k.tipp,
    aufgabe: a?.name ?? null, bei: a?.bei ?? null,
    urteil: k.urteil, beleg: k.beleg, soGehts: k.so_gehts,
    besser: r2 ? { zeile: r2.zeile, beispiel: k.besser_beispiel ?? "" } : null,
    besserBeispiel: k.besser_beispiel ?? "",
    sichtbar: Boolean(k.sichtbar), verschoben: Boolean(k.verschoben),
  };
}

app.get("/api/lehrer/sitzung/:id", async (request, reply) => {
  const s = requireTeacherSession(request, reply, request.params.id);
  if (!s) return;
  return sitzungAnsicht(s);
});

app.post("/api/lehrer/phase", async (request, reply) => {
  const s = requireTeacherSession(request, reply, request.body?.id);
  if (!s) return;
  const phase = String(request.body?.phase ?? "");
  if (!PHASEN.includes(phase)) return reply.code(400).send({ error: "phase" });
  if (s.phase === "beendet") return reply.code(409).send({ error: "beendet" });
  store.setPhase(s.id, phase);
  return { ok: true };
});

app.post("/api/lehrer/einstellungen", async (request, reply) => {
  const s = requireTeacherSession(request, reply, request.body?.id);
  if (!s) return;
  const b = request.body ?? {};
  const modell = MODELLE[b.modell] ? b.modell : s.modell;
  const started = store.roundsOfSession(s.id).some((r) => r.status !== "bauen");
  if (modell !== s.modell && started) return reply.code(409).send({ error: "modell-gesperrt" });
  const n = Number.parseInt(b.durchlaeufe ?? s.durchlaeufe, 10);
  if (!(n >= config.durchlaeufe.min && n <= config.durchlaeufe.max)) return reply.code(400).send({ error: "durchlaeufe" });
  store.setSettings(s.id, {
    modell,
    n,
    runde2: b.runde2 ?? Boolean(s.runde2),
    namenPoster: b.namenPoster ?? Boolean(s.namen_poster),
  });
  return { ok: true };
});

function requireTeacherGroup(request, reply, gid) {
  if (!requireTeacher(request, reply)) return null;
  const g = store.group(String(gid ?? ""));
  if (!g) {
    reply.code(404).send({ error: "gruppe" });
    return null;
  }
  return g;
}

app.post("/api/lehrer/zuteilen", async (request, reply) => {
  const g = requireTeacherGroup(request, reply, request.body?.gruppeId);
  if (!g) return;
  const b = request.body ?? {};
  const t = b.tipp ? tipp(b.tipp) : null;
  const a = b.aufgabe ? aufgabe(b.aufgabe) : null;
  if ((b.tipp && !t) || (b.aufgabe && !a)) return reply.code(400).send({ error: "unbekannt" });
  const v = a ? variante(a.key, b.variante) : null;
  store.setAssignment(g.id, t?.key ?? null, a?.key ?? null, v?.key ?? null);
  return { ok: true };
});

/** Tipps ohne Wiederholung verteilen (bei mehr Gruppen als Tipps beginnt die Liste von vorn). */
export function verteile(gruppen, tipps, zufall = Math.random) {
  const mische = (xs) => {
    const a = [...xs];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(zufall() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  let vorrat = [];
  const benutzt = new Map(); // tipp -> Aufgaben, die schon vergeben sind
  return gruppen.map((g) => {
    if (vorrat.length === 0) vorrat = mische(tipps);
    const t = vorrat.shift();
    const schon = benutzt.get(t.key) ?? [];
    const frei = t.aufgaben.filter((k) => !schon.includes(k));
    const aKey = (frei.length ? frei : t.aufgaben)[0];
    benutzt.set(t.key, [...schon, aKey]);
    return { gruppeId: g.id, tipp: t.key, aufgabe: aKey };
  });
}

app.post("/api/lehrer/zufaellig", async (request, reply) => {
  const s = requireTeacherSession(request, reply, request.body?.id);
  if (!s) return;
  const groups = store.groupsOfSession(s.id).filter((g) => {
    const r = store.roundsOfGroup(g.id).at(-1);
    return !r || r.status === "bauen";
  });
  const plan = verteile(groups, TIPPS);
  store.tx(() => {
    for (const p of plan) store.setAssignment(p.gruppeId, p.tipp, p.aufgabe, variante(p.aufgabe)?.key ?? null);
  });
  return { ok: true, plan };
});

app.post("/api/lehrer/bewertung", async (request, reply) => {
  const g = requireTeacherGroup(request, reply, request.body?.gruppeId);
  if (!g) return;
  const art = String(request.body?.art ?? "");
  if (!["eigen", "kreuz", "selbst"].includes(art)) return reply.code(400).send({ error: "art" });
  if (art !== "kreuz") {
    store.setRating(g.id, art, null);
    return { ok: true };
  }
  const p = store.group(String(request.body?.von ?? ""));
  if (!p || p.sitzung_id !== g.sitzung_id || p.id === g.id) return reply.code(400).send({ error: "partner" });
  store.tx(() => {
    store.setRating(g.id, "kreuz", p.id);
    // Gegenseitig, wenn die Partnergruppe auch kein zweites Gerät hat.
    if (request.body?.gegenseitig) store.setRating(p.id, "kreuz", g.id);
  });
  return { ok: true };
});

/** Gruppen ohne zweites Gerät paarweise über Kreuz verbinden. */
app.post("/api/lehrer/kreuz-automatisch", async (request, reply) => {
  const s = requireTeacherSession(request, reply, request.body?.id);
  if (!s) return;
  const groups = store.groupsOfSession(s.id).filter((g) => !g.gesperrt);
  const klein = groups.filter((g) => !g.key_bewerten && g.bewertung === "eigen");
  const gross = groups.filter((g) => g.key_bewerten);
  const paare = [];
  store.tx(() => {
    for (let i = 0; i + 1 < klein.length; i += 2) {
      store.setRating(klein[i].id, "kreuz", klein[i + 1].id);
      store.setRating(klein[i + 1].id, "kreuz", klein[i].id);
      paare.push([klein[i].name, klein[i + 1].name]);
    }
    if (klein.length % 2 === 1) {
      const rest = klein.at(-1);
      const partner = gross[0];
      if (partner) {
        store.setRating(rest.id, "kreuz", partner.id);
        paare.push([rest.name, partner.name]);
      }
    }
  });
  return { ok: true, paare };
});

app.post("/api/lehrer/sperren", async (request, reply) => {
  const g = requireTeacherGroup(request, reply, request.body?.gruppeId);
  if (!g) return;
  store.setLocked(g.id, Boolean(request.body?.gesperrt));
  return { ok: true };
});

app.post("/api/lehrer/freigeben", async (request, reply) => {
  const g = requireTeacherGroup(request, reply, request.body?.gruppeId);
  if (!g) return;
  const rolle = request.body?.rolle === "bewerten" ? "bewerten" : "bauen";
  store.releaseRole(g.id, rolle);
  return { ok: true };
});

app.get("/api/lehrer/gruppe/:gid", async (request, reply) => {
  const g = requireTeacherGroup(request, reply, request.params.gid);
  if (!g) return;
  const card = store.card(g.id);
  return {
    name: g.name,
    code: g.code,
    tipp: tipp(g.tipp)?.name ?? null,
    aufgabe: aufgabeFuerSuS(g.aufgabe, g.aufgabe_variante),
    loesung: variante(g.aufgabe, g.aufgabe_variante)?.loesung ?? null,
    durchgaenge: store.roundsOfGroup(g.id).map((r) => ({
      nr: r.nr,
      art: r.art,
      mittel: JSON.parse(r.mittel ?? "[]"),
      status: r.status,
      modell: MODELLE[r.modell]?.name ?? null,
      grundprompt: r.grundprompt,
      variante: r.variante,
      ki: JSON.parse(r.ki ?? "[]"),
      warnungen: JSON.parse(r.warnung ?? "null")?.warnungen ?? [],
      antworten: store.answersOfRound(r.id).map((x) => ({
        platz: x.platz, stapel: x.stapel, variante: x.variante, status: x.status, text: x.text ?? "",
        abgeschnitten: Boolean(x.abgeschnitten), punkte: x.punkte ? JSON.parse(x.punkte) : null,
        korrektur: x.korrektur ? JSON.parse(x.korrektur) : null, filter: x.text ? isOffensive(x.text) : false,
      })),
      ergebnis: r.status === "fertig" ? ergebnis(r) : null,
    })),
    karte: card ? kartenAnsicht({ ...card, gruppe_name: g.name, tipp: g.tipp, aufgabe: g.aufgabe }) : null,
  };
});

app.post("/api/lehrer/beamer-zufall", async (request, reply) => {
  const s = requireTeacherSession(request, reply, request.body?.id);
  if (!s) return;
  const zid = request.body?.zufallId ? String(request.body.zufallId) : null;
  if (zid && store.zufall(zid)?.sitzung_id !== s.id) return reply.code(400).send({ error: "zufall" });
  store.setBeamerZufall(s.id, zid);
  return { ok: true };
});

app.post("/api/lehrer/karte", async (request, reply) => {
  const g = requireTeacherGroup(request, reply, request.body?.gruppeId);
  if (!g) return;
  const alt = store.card(g.id);
  if (!alt) return reply.code(404).send({ error: "karte" });
  const b = request.body ?? {};
  const k = cleanKarte({
    urteil: b.urteil ?? alt.urteil,
    beleg: b.beleg ?? alt.beleg,
    soGehts: b.soGehts ?? alt.so_gehts,
    besserBeispiel: b.besserBeispiel ?? alt.besser_beispiel,
  });
  if (k.error) return reply.code(400).send(k);
  store.teacherCard(g.id, {
    ...k,
    sichtbar: b.sichtbar ?? Boolean(alt.sichtbar),
    verschoben: Boolean(alt.verschoben) || k.urteil !== alt.urteil,
  });
  return { ok: true };
});

function posterDaten(s) {
  return {
    titel: "So schreiben Sie gute KI-Prompts",
    fuss: "Gleiche Aufgabe · nur eine Änderung · mehrmals · blind bewerten",
    namen: Boolean(s.namen_poster),
    klasse: s.klasse,
    karten: store.cardsOfSession(s.id).filter((k) => k.sichtbar).map(kartenAnsicht),
  };
}

app.get("/api/lehrer/beamer/:id", async (request, reply) => {
  const s = requireTeacherSession(request, reply, request.params.id);
  if (!s) return;
  const z = s.beamer_zufall ? store.zufall(s.beamer_zufall) : null;
  return {
    phase: s.phase,
    klassencodes: codesVon(s.klasse),
    modell: modellInfo(s.modell),
    durchlaeufe: s.durchlaeufe,
    zufall: z ? zufallAnsicht(z) : null,
    gruppen: store.groupsOfSession(s.id).map((g) => ({
      name: g.name, tipp: tipp(g.tipp)?.name ?? null, aufgabe: aufgabe(g.aufgabe)?.name ?? null, stand: standVon(g),
    })),
    poster: posterDaten(s),
  };
});

app.get("/api/lehrer/pdf/:id", async (request, reply) => {
  const s = requireTeacherSession(request, reply, request.params.id);
  if (!s) return;
  const art = String(request.query?.art ?? "a2");
  const daten = posterDaten(s);
  let buf;
  if (art === "a2" || art === "a3") buf = await posterPdf(daten, art);
  else if (art === "karten-a5" || art === "karten-a4") buf = await kartenPdf(daten, art === "karten-a4" ? "A4" : "A5");
  else return reply.code(400).send({ error: "art" });
  const datei = `promptmeischter-${s.klasse}-${art}.pdf`.replace(/[^A-Za-z0-9._-]/g, "_");
  return reply.type("application/pdf").header("Content-Disposition", `attachment; filename="${datei}"`).send(buf);
});

app.post("/api/lehrer/beenden", async (request, reply) => {
  const s = requireTeacherSession(request, reply, request.body?.id);
  if (!s) return;
  store.setPhase(s.id, "beendet");
  return { ok: true, loeschenAb: s.loeschen_ab };
});

app.post("/api/lehrer/loeschen", async (request, reply) => {
  const s = requireTeacherSession(request, reply, request.body?.id);
  if (!s) return;
  if (String(request.body?.bestaetigung ?? "").trim() !== s.klasse) return reply.code(400).send({ error: "bestaetigung" });
  store.deleteSession(s.id);
  return { ok: true };
});

// ---------- Seiten ----------

app.get("/gruppe", (_request, reply) => reply.sendFile("gruppe.html"));
app.get("/lehrer", (_request, reply) => reply.sendFile("lehrer.html"));
app.get("/datenschutz", (_request, reply) => reply.sendFile("datenschutz.html"));

await app.register(fastifyStatic, {
  root: path.join(here, "..", "public"),
  index: "index.html",
  maxAge: 0, // immer neu prüfen (ETag), damit Updates sofort ankommen
});

app.setNotFoundHandler((request, reply) => {
  if (request.url.startsWith("/api/")) return reply.code(404).send({ error: "unbekannt" });
  return reply.code(404).type("text/html").sendFile("index.html");
});

// ---------- Aufräumen und Start ----------

// Aufrufe, die bei einem Neustart liefen, zählen als Fehler; ihre Durchgänge gehen weiter.
store.abortWaiting();
for (const id of store.runningRounds()) pruefeFertig(id);

function purge() {
  for (const id of store.expiredSessions(Date.now())) store.deleteSession(id);
}
purge();
setInterval(purge, HOUR).unref();

process.on("unhandledRejection", (err) => app.log?.error?.(`Unbehandelter Fehler: ${err?.message ?? err}`));

if (process.env.NICHT_STARTEN !== "1") {
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, async () => {
      await app.close();
      process.exit(0);
    });
  }
  const warn = (t) => (app.log ? app.log.warn(t) : console.warn(t));
  if (config.modellModus === "echt" && !config.apiKeySet) warn("ANTHROPIC_API_KEY fehlt – alle Aufrufe enden mit Fehler.");
  if (config.modellModus !== "echt") warn(`MODELL_MODUS=${config.modellModus}: Antworten ohne API (nur für Tests).`);
  if (config.classCodes.size === 0) warn("CLASS_CODES ist leer – niemand kann sich anmelden.");
  if (!config.teacherCode) warn("LEHRER_CODE ist leer – /lehrer ist gesperrt.");
  await app.listen({ host: "0.0.0.0", port: config.port });
}
