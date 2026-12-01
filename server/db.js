// Speicher: SQLite (in Node eingebaut) in data/promptmeischter.db.
// Gespeichert werden nur Sitzungen, Gruppen (Fantasiename), Prompts, Antworten, Bewertungen
// und Karten – keine Namen, keine IP-Adressen. Alles wird mit der Sitzung gelöscht,
// spätestens nach AUFBEWAHRUNG_TAGE (Standard 7).

import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { config } from "./config.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const file = config.dbFile || path.resolve(here, "..", "data", "promptmeischter.db");
if (file !== ":memory:") mkdirSync(path.dirname(file), { recursive: true });

export const db = new DatabaseSync(file);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS sitzungen (
    id TEXT PRIMARY KEY,
    klasse TEXT NOT NULL,
    erstellt INTEGER NOT NULL,
    loeschen_ab INTEGER NOT NULL,
    phase TEXT NOT NULL,               -- zufall | experiment | runde2 | karten | poster | beendet
    modell TEXT NOT NULL,              -- sonnet | haiku
    durchlaeufe INTEGER NOT NULL,      -- N pro Variante
    zweiter INTEGER NOT NULL DEFAULT 0,       -- alt (Version 1.0), nicht mehr verwendet
    runde2 INTEGER NOT NULL DEFAULT 1,        -- Runde 2 «Schlagen Sie Ihren Grundprompt» verwenden
    namen_poster INTEGER NOT NULL DEFAULT 0,  -- Gruppennamen auf dem Poster
    beamer_zufall TEXT,                -- Zufall-Durchgang auf dem Beamer
    kosten REAL NOT NULL DEFAULT 0,    -- USD
    aufrufe INTEGER NOT NULL DEFAULT 0,
    in_tok INTEGER NOT NULL DEFAULT 0,
    out_tok INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS gruppen (
    id TEXT PRIMARY KEY,
    sitzung_id TEXT NOT NULL REFERENCES sitzungen(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    code TEXT NOT NULL UNIQUE,
    erstellt INTEGER NOT NULL,
    gesperrt INTEGER NOT NULL DEFAULT 0,
    tipp TEXT,
    aufgabe TEXT,
    aufgabe_variante TEXT,
    bewertung TEXT NOT NULL DEFAULT 'eigen', -- eigen | kreuz | selbst
    bewertet_von TEXT,                       -- bei kreuz: die Gruppe, die bewertet
    key_bauen TEXT,
    key_bewerten TEXT
  );
  CREATE INDEX IF NOT EXISTS gruppen_sitzung ON gruppen (sitzung_id);

  CREATE TABLE IF NOT EXISTS durchgaenge (
    id TEXT PRIMARY KEY,
    gruppe_id TEXT NOT NULL REFERENCES gruppen(id) ON DELETE CASCADE,
    nr INTEGER NOT NULL,
    art TEXT NOT NULL DEFAULT 'tipp',  -- tipp (Runde 1) | besser (Runde 2: Grundprompt schlagen)
    bau_rolle TEXT NOT NULL,           -- bauen | bewerten: welches Gerät baut
    tipp TEXT,
    aufgabe TEXT,
    aufgabe_variante TEXT,
    modell TEXT,
    n INTEGER,
    grundprompt TEXT NOT NULL DEFAULT '',
    variante TEXT NOT NULL DEFAULT '',
    ki TEXT NOT NULL DEFAULT '[]',     -- Vorschläge «KI verbessern lassen»
    mittel TEXT NOT NULL DEFAULT '[]', -- Runde 2: verwendet kontext | beispiel | anderes
    warnung TEXT,                      -- JSON der Änderungsprüfung beim Start
    status TEXT NOT NULL,              -- bauen | laeuft | bewerten | fertig
    starts INTEGER NOT NULL DEFAULT 0,
    gestartet INTEGER,
    bewertet INTEGER,
    erstellt INTEGER NOT NULL,
    UNIQUE (gruppe_id, nr)
  );

  CREATE TABLE IF NOT EXISTS zufall (
    id TEXT PRIMARY KEY,
    sitzung_id TEXT NOT NULL REFERENCES sitzungen(id) ON DELETE CASCADE,
    prompt TEXT NOT NULL,
    modell TEXT NOT NULL,
    erstellt INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS zufall_sitzung ON zufall (sitzung_id);

  CREATE TABLE IF NOT EXISTS antworten (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sitzung_id TEXT NOT NULL REFERENCES sitzungen(id) ON DELETE CASCADE,
    zufall_id TEXT REFERENCES zufall(id) ON DELETE CASCADE,
    durchgang_id TEXT REFERENCES durchgaenge(id) ON DELETE CASCADE,
    variante TEXT,                     -- o (ohne Tipp) | m (mit Tipp) | NULL (Zufall)
    stapel INTEGER NOT NULL DEFAULT 1, -- 1 = erster Start, 2.. = «mehr Durchläufe»
    nr INTEGER NOT NULL,               -- Startreihenfolge
    platz INTEGER,                     -- Nummer in der blinden Bewertung
    status TEXT NOT NULL,              -- wartet | fertig | abgelehnt | fehler
    text TEXT,
    abgeschnitten INTEGER NOT NULL DEFAULT 0,
    modell TEXT,
    in_tok INTEGER, out_tok INTEGER, kosten REAL, ms INTEGER,
    erstellt INTEGER NOT NULL,
    fertig INTEGER
  );
  CREATE INDEX IF NOT EXISTS antworten_durchgang ON antworten (durchgang_id);
  CREATE INDEX IF NOT EXISTS antworten_zufall ON antworten (zufall_id);

  CREATE TABLE IF NOT EXISTS bewertungen (
    antwort_id INTEGER PRIMARY KEY REFERENCES antworten(id) ON DELETE CASCADE,
    punkte TEXT NOT NULL,              -- JSON {kriterium: 0..3}
    korrektur TEXT,                    -- JSON, nach dem Aufdecken
    erstellt INTEGER NOT NULL,
    geaendert INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS karten (
    gruppe_id TEXT PRIMARY KEY REFERENCES gruppen(id) ON DELETE CASCADE,
    sitzung_id TEXT NOT NULL REFERENCES sitzungen(id) ON DELETE CASCADE,
    urteil TEXT NOT NULL,              -- hilft | egal | schadet | nichtmessbar
    beleg TEXT NOT NULL,
    so_gehts TEXT NOT NULL,
    besser_beispiel TEXT NOT NULL DEFAULT '', -- «Und so ging's besser»: Stück aus dem verbesserten Prompt
    sichtbar INTEGER NOT NULL DEFAULT 1,
    verschoben INTEGER NOT NULL DEFAULT 0, -- Lehrperson hat die Spalte geändert
    erstellt INTEGER NOT NULL,
    geaendert INTEGER NOT NULL
  );
`);

// Ältere Datenbanken (Version 1.0) bekommen die neuen Spalten beim Start.
function ergaenzeSpalte(tabelle, spalte, definition) {
  const da = db.prepare(`PRAGMA table_info(${tabelle})`).all().some((c) => c.name === spalte);
  if (!da) db.exec(`ALTER TABLE ${tabelle} ADD COLUMN ${spalte} ${definition}`);
}
ergaenzeSpalte("sitzungen", "runde2", "INTEGER NOT NULL DEFAULT 1");
ergaenzeSpalte("durchgaenge", "art", "TEXT NOT NULL DEFAULT 'tipp'");
ergaenzeSpalte("durchgaenge", "mittel", "TEXT NOT NULL DEFAULT '[]'");
ergaenzeSpalte("karten", "besser_beispiel", "TEXT NOT NULL DEFAULT ''");

const q = (sql) => db.prepare(sql);

const S = {
  insertSession: q(`INSERT INTO sitzungen (id, klasse, erstellt, loeschen_ab, phase, modell, durchlaeufe)
                    VALUES (?, ?, ?, ?, 'zufall', ?, ?)`),
  session: q(`SELECT * FROM sitzungen WHERE id = ?`),
  openSessionOfClass: q(`SELECT * FROM sitzungen WHERE klasse = ? AND phase <> 'beendet' ORDER BY erstellt DESC LIMIT 1`),
  sessions: q(`SELECT * FROM sitzungen ORDER BY erstellt DESC`),
  setPhase: q(`UPDATE sitzungen SET phase = ? WHERE id = ?`),
  setSettings: q(`UPDATE sitzungen SET modell = ?, durchlaeufe = ?, runde2 = ?, namen_poster = ? WHERE id = ?`),
  setBeamerZufall: q(`UPDATE sitzungen SET beamer_zufall = ? WHERE id = ?`),
  addCost: q(`UPDATE sitzungen SET kosten = kosten + ?, aufrufe = aufrufe + 1, in_tok = in_tok + ?, out_tok = out_tok + ? WHERE id = ?`),
  deleteSession: q(`DELETE FROM sitzungen WHERE id = ?`),
  expired: q(`SELECT id FROM sitzungen WHERE loeschen_ab < ?`),

  insertGroup: q(`INSERT INTO gruppen (id, sitzung_id, name, code, erstellt, key_bauen) VALUES (?, ?, ?, ?, ?, ?)`),
  group: q(`SELECT * FROM gruppen WHERE id = ?`),
  groupByCode: q(`SELECT * FROM gruppen WHERE code = ?`),
  groupsOfSession: q(`SELECT * FROM gruppen WHERE sitzung_id = ? ORDER BY erstellt`),
  groupNameTaken: q(`SELECT 1 FROM gruppen WHERE sitzung_id = ? AND lower(name) = lower(?)`),
  countGroups: q(`SELECT count(*) AS n FROM gruppen WHERE sitzung_id = ?`),
  setLocked: q(`UPDATE gruppen SET gesperrt = ? WHERE id = ?`),
  setAssignment: q(`UPDATE gruppen SET tipp = ?, aufgabe = ?, aufgabe_variante = ? WHERE id = ?`),
  setRating: q(`UPDATE gruppen SET bewertung = ?, bewertet_von = ? WHERE id = ?`),
  claimBewerten: q(`UPDATE gruppen SET key_bewerten = ? WHERE id = ? AND key_bewerten IS NULL`),
  claimBauen: q(`UPDATE gruppen SET key_bauen = ? WHERE id = ? AND key_bauen IS NULL`),
  releaseBauen: q(`UPDATE gruppen SET key_bauen = NULL WHERE id = ?`),
  releaseBewerten: q(`UPDATE gruppen SET key_bewerten = NULL WHERE id = ?`),

  insertRound: q(`INSERT INTO durchgaenge (id, gruppe_id, nr, art, bau_rolle, grundprompt, status, erstellt) VALUES (?, ?, ?, ?, ?, ?, 'bauen', ?)`),
  round: q(`SELECT * FROM durchgaenge WHERE id = ?`),
  roundsOfGroup: q(`SELECT * FROM durchgaenge WHERE gruppe_id = ? ORDER BY nr`),
  setDraft: q(`UPDATE durchgaenge SET grundprompt = ?, variante = ? WHERE id = ? AND status = 'bauen'`),
  setKi: q(`UPDATE durchgaenge SET ki = ? WHERE id = ?`),
  setMittel: q(`UPDATE durchgaenge SET mittel = ? WHERE id = ? AND status = 'bauen'`),
  startRound: q(`UPDATE durchgaenge SET status = 'laeuft', tipp = ?, aufgabe = ?, aufgabe_variante = ?, modell = ?, n = ?,
                 warnung = ?, starts = starts + 1, gestartet = coalesce(gestartet, ?) WHERE id = ?`),
  moreRound: q(`UPDATE durchgaenge SET status = 'laeuft', starts = starts + 1 WHERE id = ?`),
  setRoundStatus: q(`UPDATE durchgaenge SET status = ? WHERE id = ?`),
  setRated: q(`UPDATE durchgaenge SET status = 'fertig', bewertet = ? WHERE id = ?`),
  runningRounds: q(`SELECT id FROM durchgaenge WHERE status = 'laeuft'`),
  roundsOfSession: q(`SELECT d.* FROM durchgaenge d JOIN gruppen g ON g.id = d.gruppe_id WHERE g.sitzung_id = ? ORDER BY d.erstellt`),

  insertZufall: q(`INSERT INTO zufall (id, sitzung_id, prompt, modell, erstellt) VALUES (?, ?, ?, ?, ?)`),
  zufall: q(`SELECT * FROM zufall WHERE id = ?`),
  zufallOfSession: q(`SELECT * FROM zufall WHERE sitzung_id = ? ORDER BY erstellt DESC`),

  insertAnswer: q(`INSERT INTO antworten (sitzung_id, zufall_id, durchgang_id, variante, stapel, nr, platz, status, modell, erstellt)
                   VALUES (?, ?, ?, ?, ?, ?, ?, 'wartet', ?, ?)`),
  finishAnswer: q(`UPDATE antworten SET status = ?, text = ?, abgeschnitten = ?, in_tok = ?, out_tok = ?, kosten = ?, ms = ?, fertig = ?
                   WHERE id = ?`),
  answer: q(`SELECT * FROM antworten WHERE id = ?`),
  answersOfZufall: q(`SELECT * FROM antworten WHERE zufall_id = ? ORDER BY nr`),
  answersOfRound: q(`SELECT a.*, b.punkte, b.korrektur FROM antworten a LEFT JOIN bewertungen b ON b.antwort_id = a.id
                     WHERE a.durchgang_id = ? ORDER BY a.nr`),
  maxNr: q(`SELECT coalesce(max(nr), 0) AS n, coalesce(max(stapel), 0) AS s, coalesce(max(platz), 0) AS p FROM antworten WHERE durchgang_id = ?`),
  abortWaiting: q(`UPDATE antworten SET status = 'fehler', fertig = ? WHERE status = 'wartet'`),

  upsertRating: q(`INSERT INTO bewertungen (antwort_id, punkte, erstellt, geaendert) VALUES (?, ?, ?, ?)
                   ON CONFLICT (antwort_id) DO UPDATE SET punkte = excluded.punkte, geaendert = excluded.geaendert`),
  setCorrection: q(`UPDATE bewertungen SET korrektur = ?, geaendert = ? WHERE antwort_id = ?`),

  upsertCard: q(`INSERT INTO karten (gruppe_id, sitzung_id, urteil, beleg, so_gehts, besser_beispiel, erstellt, geaendert)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                 ON CONFLICT (gruppe_id) DO UPDATE SET urteil = excluded.urteil, beleg = excluded.beleg,
                 so_gehts = excluded.so_gehts, besser_beispiel = excluded.besser_beispiel, geaendert = excluded.geaendert, verschoben = 0`),
  card: q(`SELECT * FROM karten WHERE gruppe_id = ?`),
  cardsOfSession: q(`SELECT k.*, g.name AS gruppe_name, g.tipp AS tipp, g.aufgabe AS aufgabe FROM karten k JOIN gruppen g ON g.id = k.gruppe_id
                     WHERE k.sitzung_id = ? ORDER BY g.erstellt`),
  teacherCard: q(`UPDATE karten SET urteil = ?, beleg = ?, so_gehts = ?, besser_beispiel = ?, sichtbar = ?, verschoben = ?, geaendert = ? WHERE gruppe_id = ?`),
};

export const store = {
  createSession(id, klasse, modell, n) {
    const now = Date.now();
    S.insertSession.run(id, klasse, now, now + config.retentionDays * 86_400_000, modell, n);
    return S.session.get(id);
  },
  session: (id) => S.session.get(id),
  openSessionOfClass: (klasse) => S.openSessionOfClass.get(klasse),
  sessions: () => S.sessions.all(),
  setPhase: (id, phase) => S.setPhase.run(phase, id),
  setSettings: (id, { modell, n, runde2, namenPoster }) => S.setSettings.run(modell, n, runde2 ? 1 : 0, namenPoster ? 1 : 0, id),
  setBeamerZufall: (id, zid) => S.setBeamerZufall.run(zid, id),
  addCost: (id, kosten, inTok, outTok) => S.addCost.run(kosten, inTok, outTok, id),
  deleteSession: (id) => S.deleteSession.run(id),
  expiredSessions: (now) => S.expired.all(now).map((r) => r.id),

  createGroup(id, sessionId, name, code, keyBauen) {
    S.insertGroup.run(id, sessionId, name, code, Date.now(), keyBauen);
    return S.group.get(id);
  },
  group: (id) => S.group.get(id),
  groupByCode: (code) => S.groupByCode.get(code),
  groupsOfSession: (sid) => S.groupsOfSession.all(sid),
  groupNameTaken: (sid, name) => Boolean(S.groupNameTaken.get(sid, name)),
  countGroups: (sid) => S.countGroups.get(sid).n,
  setLocked: (id, locked) => S.setLocked.run(locked ? 1 : 0, id),
  setAssignment: (id, tipp, aufgabe, variante) => S.setAssignment.run(tipp, aufgabe, variante, id),
  setRating: (id, art, von) => S.setRating.run(art, von, id),
  /** @returns {boolean} */
  claimRole: (id, rolle, key) => (rolle === "bauen" ? S.claimBauen : S.claimBewerten).run(key, id).changes === 1,
  releaseRole: (id, rolle) => (rolle === "bauen" ? S.releaseBauen : S.releaseBewerten).run(id),

  createRound(id, groupId, nr, bauRolle, art = "tipp", grundprompt = "") {
    S.insertRound.run(id, groupId, nr, art, bauRolle, grundprompt, Date.now());
    return S.round.get(id);
  },
  round: (id) => S.round.get(id),
  roundsOfGroup: (gid) => S.roundsOfGroup.all(gid),
  roundsOfSession: (sid) => S.roundsOfSession.all(sid),
  runningRounds: () => S.runningRounds.all().map((r) => r.id),
  setDraft: (id, grund, variante) => S.setDraft.run(grund, variante, id).changes === 1,
  setKi: (id, list) => S.setKi.run(JSON.stringify(list), id),
  setMittel: (id, list) => S.setMittel.run(JSON.stringify(list), id),
  startRound: (id, { tipp, aufgabe, variante, modell, n, warnung }) =>
    S.startRound.run(tipp, aufgabe, variante, modell, n, JSON.stringify(warnung ?? null), Date.now(), id),
  moreRound: (id) => S.moreRound.run(id),
  setRoundStatus: (id, status) => S.setRoundStatus.run(status, id),
  setRated: (id) => S.setRated.run(Date.now(), id),

  createZufall(id, sessionId, prompt, modell) {
    S.insertZufall.run(id, sessionId, prompt, modell, Date.now());
    return S.zufall.get(id);
  },
  zufall: (id) => S.zufall.get(id),
  zufallOfSession: (sid) => S.zufallOfSession.all(sid),

  /** @returns {number} id der Antwort */
  createAnswer({ sessionId, zufallId = null, roundId = null, variante = null, stapel = 1, nr, platz = null, modell }) {
    return Number(S.insertAnswer.run(sessionId, zufallId, roundId, variante, stapel, nr, platz, modell, Date.now()).lastInsertRowid);
  },
  finishAnswer: (id, r) =>
    S.finishAnswer.run(r.status, r.text ?? null, r.abgeschnitten ? 1 : 0, r.inTok ?? 0, r.outTok ?? 0, r.kosten ?? 0, r.ms ?? 0, Date.now(), id),
  answer: (id) => S.answer.get(id),
  answersOfZufall: (zid) => S.answersOfZufall.all(zid),
  answersOfRound: (rid) => S.answersOfRound.all(rid),
  maxNr: (rid) => S.maxNr.get(rid),
  abortWaiting: () => S.abortWaiting.run(Date.now()),

  rate: (answerId, punkte) => S.upsertRating.run(answerId, JSON.stringify(punkte), Date.now(), Date.now()),
  correct: (answerId, punkte) => S.setCorrection.run(punkte ? JSON.stringify(punkte) : null, Date.now(), answerId),

  saveCard(groupId, sessionId, { urteil, beleg, soGehts, besserBeispiel = "" }) {
    const now = Date.now();
    S.upsertCard.run(groupId, sessionId, urteil, beleg, soGehts, besserBeispiel, now, now);
  },
  card: (gid) => S.card.get(gid),
  cardsOfSession: (sid) => S.cardsOfSession.all(sid),
  teacherCard: (gid, { urteil, beleg, soGehts, besserBeispiel, sichtbar, verschoben }) =>
    S.teacherCard.run(urteil, beleg, soGehts, besserBeispiel ?? "", sichtbar ? 1 : 0, verschoben ? 1 : 0, Date.now(), gid),

  /** Mehrere Schreibvorgänge zusammen (eine Transaktion). */
  tx(fn) {
    db.exec("BEGIN");
    try {
      const r = fn();
      db.exec("COMMIT");
      return r;
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  },
};
