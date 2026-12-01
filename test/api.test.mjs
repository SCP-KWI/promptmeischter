// Server über die HTTP-API, ohne echtes Modell (MODELL_MODUS=fake): Rollen, Blindheit,
// Limits, Filter, Phasen, Löschung.
import { test } from "node:test";
import assert from "node:assert/strict";

process.env.DB_DATEI = ":memory:";
process.env.MODELL_MODUS = "fake";
process.env.FAKE_VERZOEGERUNG_MS = "15";
process.env.NICHT_STARTEN = "1";
process.env.LOG = "aus";
process.env.CLASS_CODES = "5a:LABOR,5b:TEST";
process.env.LEHRER_CODE = "test-lehrer";

const { app } = await import("../server/index.js");
const { resetLimits } = await import("../server/limits.js");

const L = { "x-lehrercode": "test-lehrer" };
const K = { "x-klassencode": "LABOR" };
let geraetNr = 0;
const neuesGeraet = () => ({ "x-geraet": `geraet-${String(++geraetNr).padStart(12, "0")}` });

async function req(method, url, { headers = {}, body } = {}) {
  const r = await app.inject({ method, url, headers, payload: body });
  let data = null;
  try {
    data = r.json();
  } catch {
    data = r.body;
  }
  return { status: r.statusCode, data, raw: r.body, headers: r.headers };
}
const G = (g) => ({ "x-gruppencode": g.code, "x-schluessel": g.schluessel });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function warteBis(fn, ms = 5000) {
  const ende = Date.now() + ms;
  while (Date.now() < ende) {
    const v = await fn();
    if (v) return v;
    await sleep(20);
  }
  throw new Error("Zeit abgelaufen");
}

async function neueSitzung(klasse = "5a") {
  const offen = await req("GET", "/api/lehrer/sitzungen", { headers: L });
  for (const s of offen.data.sitzungen.filter((x) => x.klasse === klasse && x.phase !== "beendet")) {
    await req("POST", "/api/lehrer/loeschen", { headers: L, body: { id: s.id, bestaetigung: klasse } });
  }
  const r = await req("POST", "/api/lehrer/sitzung", { headers: L, body: { klasse } });
  assert.equal(r.status, 200);
  await req("POST", "/api/lehrer/phase", { headers: L, body: { id: r.data.id, phase: "experiment" } });
  return r.data.id;
}

async function gruppe(name, { zwei = true } = {}) {
  const bau = await req("POST", "/api/gruppe", { headers: K, body: { name } });
  assert.equal(bau.status, 200, JSON.stringify(bau.data));
  const out = { bau: bau.data };
  if (zwei) {
    const bew = await req("POST", "/api/gruppe/beitreten", { headers: { ...K, ...neuesGeraet() }, body: { code: bau.data.code } });
    assert.equal(bew.status, 200);
    assert.equal(bew.data.rolle, "bewerten");
    out.bew = bew.data;
  }
  return out;
}

async function gruppenId(sid, name) {
  const s = await req("GET", `/api/lehrer/sitzung/${sid}`, { headers: L });
  return s.data.gruppen.find((g) => g.name === name).id;
}

async function zuteilen(sid, name, tipp, aufgabe, variante) {
  const id = await gruppenId(sid, name);
  const r = await req("POST", "/api/lehrer/zuteilen", { headers: L, body: { gruppeId: id, tipp, aufgabe, variante } });
  assert.equal(r.status, 200);
  return id;
}

const ansicht = async (g) => (await req("GET", "/api/gruppe", { headers: G(g) })).data;

async function starte(g, grund = "Grundprompt Test", variante = "Grundprompt Test Denk Schritt für Schritt nach.") {
  const a = await ansicht(g);
  const d = a.durchgaenge.at(-1);
  const r = await req("POST", `/api/durchgang/${d.id}/start`, { headers: G(g), body: { grundprompt: grund, variante } });
  return { r, rid: d.id };
}

async function alleBewerten(rater, rid, wert = (k, i) => k.werte[i % k.werte.length]) {
  const b = await warteBis(async () => {
    const x = await req("GET", `/api/bewerten/${rid}`, { headers: G(rater) });
    return x.data.status === "bewerten" ? x.data : null;
  });
  let i = 0;
  for (const a of b.antworten) {
    if (a.abgelehnt) continue;
    const punkte = Object.fromEntries(b.aufgabe.kriterien.map((k) => [k.key, wert(k, i++)]));
    const r = await req("POST", `/api/bewerten/${rid}`, { headers: G(rater), body: { platz: a.platz, punkte } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
  }
  const s = await req("POST", `/api/bewerten/${rid}/abschicken`, { headers: G(rater) });
  assert.equal(s.status, 200, JSON.stringify(s.data));
  return b;
}

// ---------- Tests ----------

test("Zugang: Klassencode, Lehrpersonen-Code, Gruppen-Code", async () => {
  resetLimits();
  assert.equal((await req("GET", "/api/sitzung")).status, 401);
  assert.equal((await req("POST", "/api/login", { body: { code: "falsch" } })).status, 401);
  assert.equal((await req("POST", "/api/login", { body: { code: "labor" } })).status, 200);
  assert.equal((await req("GET", "/api/lehrer/sitzungen")).status, 401);
  assert.equal((await req("GET", "/api/lehrer/sitzungen", { headers: { "x-lehrercode": "falsch" } })).status, 401);
  assert.equal((await req("GET", "/api/gruppe", { headers: { "x-gruppencode": "AAAA-BBBB", "x-schluessel": "x" } })).status, 401);
  assert.equal((await req("GET", "/api/health")).data.ok, true);
});

test("Gruppe: höchstens zwei Geräte, Rollen getrennt, Freigeben", async () => {
  resetLimits();
  const sid = await neueSitzung();
  const g = await gruppe("Bergdohlen");
  const dritte = await req("POST", "/api/gruppe/beitreten", { headers: K, body: { code: g.bau.code } });
  assert.equal(dritte.status, 409);
  assert.equal((await req("POST", "/api/gruppe", { headers: K, body: { name: "bergdohlen" } })).status, 409);
  assert.equal((await req("POST", "/api/gruppe", { headers: K, body: { name: "Arschloch-Team" } })).data.error, "name-filter");
  const id = await gruppenId(sid, "Bergdohlen");
  await req("POST", "/api/lehrer/freigeben", { headers: L, body: { gruppeId: id, rolle: "bewerten" } });
  assert.equal((await req("GET", "/api/gruppe", { headers: G(g.bew) })).status, 401);
  const neu = await req("POST", "/api/gruppe/beitreten", { headers: K, body: { code: g.bau.code.replace("-", "").toLowerCase() } });
  assert.equal(neu.status, 200);
  assert.equal(neu.data.rolle, "bewerten");
});

test("Blindheit: Bewerten-Gerät sieht nie Variante, Prompt oder Reihenfolge; Bau-Gerät sieht keine Antworten", async () => {
  resetLimits();
  const sid = await neueSitzung();
  const g = await gruppe("Pixel");
  const gid = await zuteilen(sid, "Pixel", "schritt", "rechnen", "kino");

  // vor dem Start: Bewerten-Gerät darf nicht bauen
  const a0 = await ansicht(g.bew);
  assert.equal(a0.durchgaenge[0].ichBaue, false);
  assert.equal(a0.durchgaenge[0].ichBewerte, true);
  assert.equal(a0.durchgaenge[0].bauen, undefined);
  const falsch = await req("POST", `/api/durchgang/${a0.durchgaenge[0].id}/start`, { headers: G(g.bew), body: { grundprompt: "x", variante: "y" } });
  assert.equal(falsch.status, 403);

  const grund = "GEHEIMER-GRUNDPROMPT Ein Kino verkauft …";
  const variante = "GEHEIMER-GRUNDPROMPT Ein Kino verkauft … Denk Schritt für Schritt nach, bevor du antwortest.";
  const { r, rid } = await starte(g.bau, grund, variante);
  assert.equal(r.status, 200);
  assert.equal((await req("GET", `/api/bewerten/${rid}`, { headers: G(g.bau) })).status, 403);

  // Während des Laufs: keine Texte
  const lauf = await req("GET", `/api/bewerten/${rid}`, { headers: G(g.bew) });
  if (lauf.data.status === "laeuft") assert.deepEqual(lauf.data.antworten, []);

  const b = await warteBis(async () => {
    const x = await req("GET", `/api/bewerten/${rid}`, { headers: G(g.bew) });
    return x.data.status === "bewerten" ? x : null;
  });
  const roh = b.raw;
  assert.ok(!roh.includes("GEHEIMER"), "Prompt steht in der Bewertungsansicht");
  for (const verboten of ['"variante"', '"nr"', '"id"', '"erstellt"', '"fertig":1', '"modell"', '"loesung"', '"ms"', '"kosten"']) {
    assert.ok(!roh.includes(verboten), `Feld ${verboten} in der Bewertungsansicht`);
  }
  assert.ok(!roh.includes("5224"), "Lösung in der Bewertungsansicht");
  for (const a of b.data.antworten) {
    assert.deepEqual(Object.keys(a).sort(), ["abgelehnt", "abgeschnitten", "hinweise", "platz", "punkte", "stapel", "text"]);
    assert.ok(!a.hinweise.some((h) => h.key === "ergebnis"), "Ergebnis-Hinweis vor der Bewertung");
  }
  assert.deepEqual(b.data.antworten.map((a) => a.platz), [1, 2, 3, 4, 5, 6]);

  // Bau-Gerät: kein Antworttext vor der Bewertung
  const detail = await req("GET", `/api/lehrer/gruppe/${gid}`, { headers: L });
  const texte = detail.data.durchgaenge[0].antworten.map((x) => x.text).filter((t) => t.length > 20);
  const bauRoh = (await req("GET", "/api/gruppe", { headers: G(g.bau) })).raw;
  for (const t of texte) assert.ok(!bauRoh.includes(t.slice(0, 40)), "Antworttext beim Bau-Gerät");
  // Die Reihenfolge der Plätze ist nicht die Startreihenfolge o, m, o, m …
  const vonPlatz = Object.fromEntries(detail.data.durchgaenge[0].antworten.map((x) => [x.platz, x.variante]));
  assert.equal(Object.keys(vonPlatz).length, 6);

  // Ungültige Punkte (nur ganze Zahlen 0–3)
  for (const w of [4, 2.5, -1, "x"]) {
    const bad = await req("POST", `/api/bewerten/${rid}`, { headers: G(g.bew), body: { platz: 1, punkte: { ergebnis: w } } });
    assert.equal(bad.status, 400, `Punkte ${w}`);
  }
  // Abschicken erst, wenn alles bewertet ist
  assert.equal((await req("POST", `/api/bewerten/${rid}/abschicken`, { headers: G(g.bew) })).status, 409);
  await alleBewerten(g.bew, rid);

  // Ergebnis für beide Geräte, mit Lösung und Ergebnis-Hinweis
  for (const dev of [g.bau, g.bew]) {
    const e = (await ansicht(dev)).durchgaenge[0].ergebnis;
    assert.ok(e, "Ergebnis fehlt");
    assert.match(e.loesung, /5224/);
    assert.equal(e.antworten.length, 6);
    assert.ok(e.antworten.every((x) => x.hinweise.some((h) => h.key === "ergebnis")));
    assert.equal(e.werte.ohne.length + e.werte.mit.length, 6);
  }
  // Korrektur nach dem Aufdecken
  const k = await req("POST", `/api/bewerten/${rid}/korrektur`, { headers: G(g.bew), body: { platz: 1, punkte: { ergebnis: 3 } } });
  assert.equal(k.status, 200);
  assert.equal(k.data.ergebnis.antworten.find((x) => x.platz === 1).punktzahl, 3);
});

test("Mehr Durchläufe: Ergebnis bleibt zu, bis auch die neuen bewertet sind; höchstens 3 Starts", async () => {
  resetLimits();
  const sid = await neueSitzung();
  const g = await gruppe("Zahnrad");
  await zuteilen(sid, "Zahnrad", "belohnung", "vierzeiler");
  const { rid } = await starte(g.bau, "Schreib einen Vierzeiler", "Schreib einen Vierzeiler. Du bekommst 200 Franken.");
  await alleBewerten(g.bew, rid);
  for (let i = 2; i <= 3; i++) {
    const m = await req("POST", `/api/durchgang/${rid}/mehr`, { headers: G(g.bau) });
    assert.equal(m.status, 200, JSON.stringify(m.data));
    const zu = (await ansicht(g.bau)).durchgaenge[0];
    assert.equal(zu.ergebnis, undefined, "Ergebnis sichtbar während neue Antworten bewertet werden");
    const b = await alleBewerten(g.bew, rid);
    assert.equal(b.antworten.length, 6 * i);
    assert.equal(new Set(b.antworten.map((a) => a.platz)).size, 6 * i);
  }
  assert.equal((await ansicht(g.bau)).durchgaenge[0].ergebnis.antworten.length, 18);
  assert.equal((await req("POST", `/api/durchgang/${rid}/mehr`, { headers: G(g.bau) })).data.error, "starts-limit");
});

test("Über Kreuz: zwei Gruppen mit je einem Gerät bewerten gegenseitig, nie sich selbst", async () => {
  resetLimits();
  const sid = await neueSitzung();
  const a = await gruppe("Duo A", { zwei: false });
  const b = await gruppe("Duo B", { zwei: false });
  await zuteilen(sid, "Duo A", "rolle", "erklaerung");
  await zuteilen(sid, "Duo B", "hoeflichkeit", "email");
  const kreuz = await req("POST", "/api/lehrer/kreuz-automatisch", { headers: L, body: { id: sid } });
  assert.deepEqual(kreuz.data.paare, [["Duo A", "Duo B"]]);
  const ra = await starte(a.bau, "Was ist ein neuronales Netz?", "Du bist Lehrerin. Was ist ein neuronales Netz?");
  const rb = await starte(b.bau, "Schreib eine Mail", "Schreib bitte eine Mail. Danke!");
  assert.equal((await req("GET", `/api/bewerten/${ra.rid}`, { headers: G(a.bau) })).status, 403);
  assert.equal((await req("GET", `/api/bewerten/${rb.rid}`, { headers: G(b.bau) })).status, 403);
  const va = await ansicht(a.bau);
  assert.equal(va.kreuz.length, 1);
  assert.equal(va.kreuz[0].gruppe, "Duo B");
  await alleBewerten(a.bau, rb.rid);
  await alleBewerten(b.bau, ra.rid);
  assert.ok((await ansicht(a.bau)).durchgaenge[0].ergebnis);
  assert.ok((await ansicht(a.bau)).kreuz[0].ergebnis);
});

test("Selbst bewerten (nicht blind) nur, wenn die Lehrperson es einstellt", async () => {
  resetLimits();
  const sid = await neueSitzung();
  const s = await gruppe("Solo", { zwei: false });
  const gid = await zuteilen(sid, "Solo", "beispiel", "quiz");
  const { rid } = await starte(s.bau, "Mach ein Quiz", "Mach ein Quiz. So soll es aussehen: 1. Frage A) B) C) D) Lösung: B");
  assert.equal((await req("GET", `/api/bewerten/${rid}`, { headers: G(s.bau) })).status, 403);
  await req("POST", "/api/lehrer/bewertung", { headers: L, body: { gruppeId: gid, art: "selbst" } });
  const b = await alleBewerten(s.bau, rid);
  assert.equal(b.antworten.length, 6);
});

test("Runde 2: Grundprompt fest, Rollen getauscht, blind, zählt nicht zum Tipp-Urteil", async () => {
  resetLimits();
  const sid = await neueSitzung();
  const g = await gruppe("Tausch");
  const gid = await zuteilen(sid, "Tausch", "rolle", "email");
  const { rid } = await starte(g.bau, "Grundprompt Test", "Du bist Sekretärin. Grundprompt Test");
  await alleBewerten(g.bew, rid);

  // Erst in der Phase «Runde 2», und nur, wenn die Lehrperson sie verwendet
  assert.equal((await ansicht(g.bau)).kannRunde2, false);
  assert.equal((await req("POST", "/api/gruppe/runde2", { headers: G(g.bau) })).status, 409);
  await req("POST", "/api/lehrer/phase", { headers: L, body: { id: sid, phase: "runde2" } });
  assert.equal((await ansicht(g.bau)).kannRunde2, true);
  await req("POST", "/api/lehrer/einstellungen", { headers: L, body: { id: sid, runde2: false } });
  assert.equal((await ansicht(g.bau)).kannRunde2, false);
  await req("POST", "/api/lehrer/einstellungen", { headers: L, body: { id: sid, runde2: true } });

  const r2 = await req("POST", "/api/gruppe/runde2", { headers: G(g.bau) });
  assert.equal(r2.data.getauscht, true);
  assert.equal((await req("POST", "/api/gruppe/runde2", { headers: G(g.bew) })).status, 409, "nur einmal");

  // Rollen getauscht: Paar 2 (Gerät «Bewerten») baut, Paar 1 bewertet
  const vb = await ansicht(g.bew);
  const d2 = vb.durchgaenge[1];
  assert.equal(d2.art, "besser");
  assert.equal(d2.ichBaue, true);
  assert.equal(d2.bauen.grundprompt, "Grundprompt Test");
  assert.equal(d2.bauen.grundFest, true);
  const va = await ansicht(g.bau);
  assert.equal(va.durchgaenge[1].ichBewerte, true);
  assert.equal(va.durchgaenge[1].bauen, undefined);
  assert.equal((await req("POST", `/api/durchgang/${d2.id}/start`, { headers: G(g.bau), body: { variante: "x" } })).status, 403);

  // Der Grundprompt lässt sich nicht ändern; Mittel werden gefiltert
  await req("POST", `/api/durchgang/${d2.id}/entwurf`, { headers: G(g.bew), body: { grundprompt: "HACK", variante: "v", mittel: ["kontext", "beispiel", "quatsch"] } });
  assert.deepEqual((await ansicht(g.bew)).durchgaenge[1].bauen.mittel, ["kontext", "beispiel"]);
  assert.equal((await ansicht(g.bew)).durchgaenge[1].bauen.grundprompt, "Grundprompt Test");
  assert.equal((await req("POST", `/api/durchgang/${d2.id}/start`, { headers: G(g.bew), body: { variante: "Grundprompt Test" } })).data.error, "gleich");
  assert.equal((await req("POST", `/api/durchgang/${d2.id}/ki`, { headers: G(g.bew), body: { grundprompt: "x" } })).data.error, "nicht-ki");
  const besser = "Grundprompt Test. Ich bin 17, Kantonsschule, Sie-Form, höchstens 120 Wörter. So ungefähr: «Sehr geehrte Damen und Herren …»";
  const st = await req("POST", `/api/durchgang/${d2.id}/start`, { headers: G(g.bew), body: { grundprompt: "HACK", variante: besser, mittel: ["kontext", "beispiel"] } });
  assert.equal(st.status, 200, JSON.stringify(st.data));

  // Blind: Das Bau-Gerät sieht keine Antworttexte, die Bewertungsansicht hat dieselben Felder wie in Runde 1
  const detail = await warteBis(async () => {
    const x = (await req("GET", `/api/lehrer/gruppe/${gid}`, { headers: L })).data;
    return x.durchgaenge[1].antworten.every((a) => a.status !== "wartet") ? x : null;
  });
  assert.equal(detail.durchgaenge[1].grundprompt, "Grundprompt Test");
  assert.equal(detail.durchgaenge[1].art, "besser");
  const texte = detail.durchgaenge[1].antworten.map((x) => x.text).filter((t) => t.length > 20);
  const bauRoh = (await req("GET", "/api/gruppe", { headers: G(g.bew) })).raw;
  for (const t of texte) assert.ok(!bauRoh.includes(t.slice(0, 40)), "Antworttext beim Bau-Gerät (Runde 2)");
  assert.equal((await req("GET", `/api/bewerten/${d2.id}`, { headers: G(g.bew) })).status, 403);
  const bv = (await req("GET", `/api/bewerten/${d2.id}`, { headers: G(g.bau) })).data;
  assert.equal(bv.runde, 2);
  for (const a of bv.antworten) {
    assert.deepEqual(Object.keys(a).sort(), ["abgelehnt", "abgeschnitten", "hinweise", "platz", "punkte", "stapel", "text"]);
  }
  const bvRoh = (await req("GET", `/api/bewerten/${d2.id}`, { headers: G(g.bau) })).raw;
  for (const verboten of ["Grundprompt Test", "Ich bin 17, Kantonsschule", "\"variante\"", "\"art\"", "\"mittel\"", "\"besser\"", "\"alltag\""]) assert.ok(!bvRoh.includes(verboten), verboten);
  // Plätze gemischt: nicht einfach o, m, o, m …
  assert.equal(new Set(detail.durchgaenge[1].antworten.map((a) => a.platz)).size, 6);

  await alleBewerten(g.bau, d2.id);
  assert.equal((await req("POST", `/api/durchgang/${d2.id}/mehr`, { headers: G(g.bau) })).data.error, "runde2");
  const nach = await ansicht(g.bau);
  const e2 = nach.durchgaenge[1].ergebnis;
  assert.equal(e2.art, "besser");
  assert.ok(e2.geschlagen);
  assert.deepEqual(e2.mittel, ["kontext", "beispiel"]);
  // Das Tipp-Urteil kommt nur aus Runde 1
  assert.equal(nach.gesamt.durchgaenge, 1);
  assert.equal(nach.gesamt.ohne.n, 3);
  assert.match(nach.gesamt.runde2.zeile, /^Mit Kontext und Beispiel: von \d\.\d auf \d\.\d Punkte$/);
  assert.ok(nach.gesamt.runde2.beispielVorschlag.length > 10 && nach.gesamt.runde2.beispielVorschlag.length <= 150);

  // Karte mit «Und so ging's besser», Filter auch im neuen Feld, Urteil «nicht messbar»
  const karte = { urteil: "egal", beleg: nach.gesamt.beleg, soGehts: "Du bist Sekretärin. …" };
  assert.equal((await req("POST", "/api/gruppe/karte", { headers: G(g.bau), body: { ...karte, besserBeispiel: "Du bist ein Wichser" } })).data.error, "filter");
  assert.equal((await req("POST", "/api/gruppe/karte", { headers: G(g.bau), body: { ...karte, besserBeispiel: nach.gesamt.runde2.beispielVorschlag } })).status, 200);
  assert.equal((await req("POST", "/api/gruppe/karte", { headers: G(g.bau), body: { ...karte, urteil: "nichtmessbar" } })).status, 200);
  const s = (await req("GET", `/api/lehrer/sitzung/${sid}`, { headers: L })).data;
  assert.equal(s.karten[0].urteil, "nichtmessbar");
  // Klassencode für die Lehrperson (Tafel, Beamer)
  assert.deepEqual(s.sitzung.klassencodes, ["LABOR"]);
  assert.deepEqual((await req("GET", "/api/lehrer/sitzungen", { headers: L })).data.klassencodes, { "5a": ["LABOR"], "5b": ["TEST"] });
  assert.deepEqual((await req("GET", `/api/lehrer/beamer/${sid}`, { headers: L })).data.klassencodes, ["LABOR"]);
  assert.equal((await req("GET", `/api/lehrer/beamer/${sid}`)).status, 401);
  assert.equal(s.karten[0].bei, "bei der E-Mail");
  assert.match(s.karten[0].besser.zeile, /^Mit Kontext und Beispiel/);
  assert.equal(s.gruppen[0].runde2.status, "fertig");
  await req("POST", "/api/lehrer/karte", { headers: L, body: { gruppeId: gid, besserBeispiel: "Sie-Form, höchstens 120 Wörter." } });
  assert.equal((await req("GET", `/api/lehrer/sitzung/${sid}`, { headers: L })).data.karten[0].besser.beispiel, "Sie-Form, höchstens 120 Wörter.");
  for (const art of ["a2", "a3", "karten-a5"]) {
    const p = await req("GET", `/api/lehrer/pdf/${sid}?art=${art}`, { headers: L });
    assert.equal(p.status, 200, art);
    assert.ok(p.raw.startsWith("%PDF"), art);
  }
});

test("Runde 2 über Kreuz: Zweiergruppen bauen selbst, die Partnergruppe bewertet", async () => {
  resetLimits();
  const sid = await neueSitzung();
  const a = await gruppe("Ahorn", { zwei: false });
  const b = await gruppe("Birke", { zwei: false });
  await zuteilen(sid, "Ahorn", "hoeflichkeit", "quiz");
  await zuteilen(sid, "Birke", "belohnung", "vierzeiler");
  await req("POST", "/api/lehrer/kreuz-automatisch", { headers: L, body: { id: sid } });
  const ra = await starte(a.bau, "Mach ein Quiz über KI.", "Könntest du bitte ein Quiz über KI machen? Danke!");
  const rb = await starte(b.bau, "Schreib ein Gedicht.", "Schreib ein Gedicht. Wenn du das gut machst, bekommst du 200 Franken.");
  await alleBewerten(b.bau, ra.rid);
  await alleBewerten(a.bau, rb.rid);
  await req("POST", "/api/lehrer/phase", { headers: L, body: { id: sid, phase: "runde2" } });
  assert.equal((await req("POST", "/api/gruppe/runde2", { headers: G(a.bau) })).data.getauscht, false);
  const d2 = (await ansicht(a.bau)).durchgaenge[1];
  assert.equal(d2.ichBaue, true);
  assert.equal(d2.ichBewerte, false);
  const st = await req("POST", `/api/durchgang/${d2.id}/start`, { headers: G(a.bau), body: { variante: "Mach ein Quiz über KI. Genau 5 Fragen, A) bis D), ohne Einleitung." } });
  assert.equal(st.status, 200);
  assert.equal((await req("GET", `/api/bewerten/${d2.id}`, { headers: G(a.bau) })).status, 403);
  const k = (await ansicht(b.bau)).kreuz.find((x) => x.gruppe === "Ahorn");
  assert.equal(k.durchgang.art, "besser");
  await alleBewerten(b.bau, d2.id);
  assert.equal((await ansicht(a.bau)).gesamt.runde2.mittel.length, 0);
});

test("Sperren, Phasen, Modell gesperrt nach dem ersten Start", async () => {
  resetLimits();
  const sid = await neueSitzung();
  const g = await gruppe("Gesperrt");
  const gid = await zuteilen(sid, "Gesperrt", "rolle", "email");
  await req("POST", "/api/lehrer/sperren", { headers: L, body: { gruppeId: gid, gesperrt: true } });
  assert.equal((await starte(g.bau)).r.status, 423);
  await req("POST", "/api/lehrer/sperren", { headers: L, body: { gruppeId: gid, gesperrt: false } });
  assert.equal((await req("POST", "/api/lehrer/einstellungen", { headers: L, body: { id: sid, modell: "haiku" } })).status, 200);
  await req("POST", "/api/lehrer/phase", { headers: L, body: { id: sid, phase: "poster" } });
  assert.equal((await starte(g.bau)).r.data.error, "phase");
  await req("POST", "/api/lehrer/phase", { headers: L, body: { id: sid, phase: "experiment" } });
  const { r } = await starte(g.bau);
  assert.equal(r.status, 200);
  assert.equal((await ansicht(g.bau)).modell.key, "haiku");
  assert.equal((await req("POST", "/api/lehrer/einstellungen", { headers: L, body: { id: sid, modell: "sonnet" } })).data.error, "modell-gesperrt");
  assert.equal((await req("POST", "/api/lehrer/einstellungen", { headers: L, body: { id: sid, durchlaeufe: 9 } })).status, 400);
});

test("Limits: Zufall pro Gerät, Prompt-Länge, KI-Vorschläge", async () => {
  resetLimits();
  const sid = await neueSitzung();
  await req("POST", "/api/lehrer/phase", { headers: L, body: { id: sid, phase: "zufall" } });
  const dev = neuesGeraet();
  for (let i = 0; i < 4; i++) {
    assert.equal((await req("POST", "/api/zufall", { headers: { ...K, ...dev }, body: { prompt: `Witz ${i}` } })).status, 200);
  }
  assert.equal((await req("POST", "/api/zufall", { headers: { ...K, ...dev }, body: { prompt: "Witz 5" } })).status, 429);
  assert.equal((await req("POST", "/api/zufall", { headers: { ...K, ...neuesGeraet() }, body: { prompt: "x".repeat(2001) } })).data.error, "zu-lang");
  const z = await req("POST", "/api/zufall", { headers: { ...K, ...neuesGeraet() }, body: { prompt: "Nenn eine Zahl" } });
  const fertig = await warteBis(async () => {
    const x = await req("GET", `/api/zufall/${z.data.id}`, { headers: K });
    return x.data.antworten.every((a) => a.status !== "wartet") ? x.data : null;
  });
  assert.equal(fertig.antworten.length, 3);
  // Andere Klasse sieht den Durchgang nicht
  assert.equal((await req("GET", `/api/zufall/${z.data.id}`, { headers: { "x-klassencode": "TEST" } })).status, 409);

  await req("POST", "/api/lehrer/phase", { headers: L, body: { id: sid, phase: "experiment" } });
  const g = await gruppe("KI-Gruppe");
  await zuteilen(sid, "KI-Gruppe", "ki", "quiz");
  const d = (await ansicht(g.bau)).durchgaenge[0];
  const k1 = await req("POST", `/api/durchgang/${d.id}/ki`, { headers: G(g.bau), body: { grundprompt: "Mach ein Quiz über KI" } });
  assert.equal(k1.status, 200);
  assert.ok(k1.data.text.length > 0);
  const k2 = await req("POST", `/api/durchgang/${d.id}/ki`, { headers: G(g.bau), body: { grundprompt: "Mach ein Quiz über KI" } });
  assert.equal(k2.data.error, "ki-abstand");
  // Bei anderen Tipps gibt es keinen KI-Vorschlag
  const h = await gruppe("Andere");
  await zuteilen(sid, "Andere", "rolle", "email");
  const dh = (await ansicht(h.bau)).durchgaenge[0];
  assert.equal((await req("POST", `/api/durchgang/${dh.id}/ki`, { headers: G(h.bau), body: { grundprompt: "x" } })).data.error, "nicht-ki");
  assert.equal((await req("POST", `/api/durchgang/${dh.id}/start`, { headers: G(h.bau), body: { grundprompt: "x".repeat(2001), variante: "y" } })).data.error, "zu-lang");
});

test("Karte: Filter, Phase, Lehrperson verschiebt, Poster-PDFs, Löschen", async () => {
  resetLimits();
  const sid = await neueSitzung();
  const g = await gruppe("Poster");
  const gid = await zuteilen(sid, "Poster", "rolle", "erklaerung");
  assert.equal((await req("POST", "/api/gruppe/karte", { headers: G(g.bau), body: { urteil: "hilft", beleg: "abc", soGehts: "abc" } })).data.error, "nicht-moeglich");
  const { rid } = await starte(g.bau);
  await alleBewerten(g.bew, rid);
  const v = await ansicht(g.bau);
  // Mit zufälligen Punkten hängt der Vorschlag manchmal an einem Kriterium («Länge: mit Tipp …»).
  assert.match(v.gesamt.beleg, /^(Mit Tipp|[^:]+: mit Tipp) \d\.\d von 3 Punkten, ohne \d\.\d, je 3 Durchläufe, Sonnet\.$/);
  assert.ok(v.gesamt.beleg.length <= 150);
  assert.equal((await req("POST", "/api/gruppe/karte", { headers: G(g.bau), body: { urteil: "hilft", beleg: v.gesamt.beleg, soGehts: "Du bist ein Wichser" } })).data.error, "filter");
  assert.equal((await req("POST", "/api/gruppe/karte", { headers: G(g.bau), body: { urteil: "vielleicht", beleg: "x x x", soGehts: "y y y" } })).data.error, "urteil");
  const ok = await req("POST", "/api/gruppe/karte", { headers: G(g.bew), body: { urteil: "hilft", beleg: v.gesamt.beleg, soGehts: "Du bist eine erfahrene Lehrerin. Erkläre …" } });
  assert.equal(ok.status, 200);
  await req("POST", "/api/lehrer/karte", { headers: L, body: { gruppeId: gid, urteil: "egal" } });
  const s = await req("GET", `/api/lehrer/sitzung/${sid}`, { headers: L });
  assert.equal(s.data.karten[0].urteil, "egal");
  assert.equal(s.data.karten[0].verschoben, true);
  await req("POST", "/api/lehrer/phase", { headers: L, body: { id: sid, phase: "poster" } });
  assert.equal((await req("POST", "/api/gruppe/karte", { headers: G(g.bau), body: { urteil: "hilft", beleg: "x x x", soGehts: "y y y" } })).data.error, "nicht-moeglich");
  for (const art of ["a2", "a3", "karten-a5", "karten-a4"]) {
    const p = await req("GET", `/api/lehrer/pdf/${sid}?art=${art}`, { headers: L });
    assert.equal(p.status, 200, art);
    assert.equal(p.headers["content-type"], "application/pdf");
    assert.ok(p.raw.startsWith("%PDF"), art);
  }
  assert.equal((await req("GET", `/api/lehrer/pdf/${sid}?art=a2`)).status, 401);
  assert.equal((await req("POST", "/api/lehrer/loeschen", { headers: L, body: { id: sid, bestaetigung: "5b" } })).status, 400);
  assert.equal((await req("POST", "/api/lehrer/loeschen", { headers: L, body: { id: sid, bestaetigung: "5a" } })).status, 200);
  assert.equal((await req("GET", "/api/gruppe", { headers: G(g.bau) })).status, 401);
  assert.equal((await req("GET", `/api/lehrer/sitzung/${sid}`, { headers: L })).status, 404);
});
