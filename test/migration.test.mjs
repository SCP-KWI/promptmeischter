// Eine Datenbank von Version 1.0 bekommt beim Start die neuen Spalten (Runde 2, nicht messbar).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const here = path.dirname(fileURLToPath(import.meta.url));
const dir = mkdtempSync(path.join(tmpdir(), "promptmeischter-migration-"));
const file = path.join(dir, "alt.db");

test("Datenbank von Version 1.0 wird ergänzt, alte Daten bleiben", async () => {
  const alt = new DatabaseSync(file);
  alt.exec(readFileSync(path.join(here, "fixtures", "schema-v1.sql"), "utf8"));
  const jetzt = Date.now();
  alt.prepare("INSERT INTO sitzungen (id, klasse, erstellt, loeschen_ab, phase, modell, durchlaeufe, zweiter) VALUES ('s1', '5a', ?, ?, 'karten', 'sonnet', 3, 1)").run(jetzt, jetzt + 1e9);
  alt.prepare("INSERT INTO gruppen (id, sitzung_id, name, code, erstellt) VALUES ('g1', 's1', 'Alt', 'AAAA-BBBB', ?)").run(jetzt);
  alt.prepare("INSERT INTO durchgaenge (id, gruppe_id, nr, bau_rolle, status, erstellt) VALUES ('d1', 'g1', 1, 'bauen', 'fertig', ?)").run(jetzt);
  alt.prepare("INSERT INTO karten (gruppe_id, sitzung_id, urteil, beleg, so_gehts, erstellt, geaendert) VALUES ('g1', 's1', 'egal', 'Beleg', 'So', ?, ?)").run(jetzt, jetzt);
  alt.close();

  process.env.DB_DATEI = file;
  const { store, db } = await import("../server/db.js");
  const spalten = (t) => db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
  assert.ok(spalten("sitzungen").includes("runde2"));
  assert.ok(spalten("durchgaenge").includes("art"));
  assert.ok(spalten("durchgaenge").includes("mittel"));
  assert.ok(spalten("karten").includes("besser_beispiel"));
  assert.equal(store.session("s1").runde2, 1);
  assert.equal(store.round("d1").art, "tipp");
  assert.equal(store.round("d1").mittel, "[]");
  assert.equal(store.card("g1").besser_beispiel, "");
  assert.equal(store.card("g1").beleg, "Beleg");
  // Neue Durchgänge und Karten gehen auch in der alten Datei
  store.createRound("d2", "g1", 2, "bewerten", "besser", "Grund");
  assert.equal(store.round("d2").grundprompt, "Grund");
  store.saveCard("g1", "s1", { urteil: "nichtmessbar", beleg: "B", soGehts: "S", besserBeispiel: "X" });
  assert.equal(store.card("g1").besser_beispiel, "X");
  db.close();
  rmSync(dir, { recursive: true, force: true });
});
