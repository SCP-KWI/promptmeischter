// Simuliert ganze Klassen über die HTTP-API: Zufall, Gruppen, Zuteilung, Experiment, blinde
// Bewertung, mehr Durchläufe, Runde 2 (Rollentausch), Karten, Poster-PDFs.
// Standard ohne API (MODELL_MODUS=fake). Aufruf: node test/simulation.mjs
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3900 + Math.floor(Math.random() * 90);
const BASE = `http://127.0.0.1:${PORT}`;
const LEHRER = "sim-lehrer";

const server = spawn(process.execPath, [path.join(here, "..", "server", "index.js")], {
  env: {
    ...process.env,
    PORT: String(PORT),
    DB_DATEI: ":memory:",
    MODELL_MODUS: "fake",
    FAKE_VERZOEGERUNG_MS: process.env.FAKE_VERZOEGERUNG_MS ?? "400",
    CLASS_CODES: "5a:LABOR",
    LEHRER_CODE: LEHRER,
    LOG: "aus",
  },
  stdio: ["ignore", "inherit", "inherit"],
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fehler = [];
let anfragen = 0;
let geraetNr = 0;

async function req(method, url, { headers = {}, body } = {}) {
  anfragen += 1;
  const res = await fetch(BASE + url, {
    method,
    headers: { ...(body ? { "content-type": "application/json" } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  const raw = res.headers.get("content-type")?.includes("pdf") ? Buffer.from(await res.arrayBuffer()) : await res.text();
  let data = null;
  try {
    data = typeof raw === "string" ? JSON.parse(raw) : null;
  } catch {
    /* kein JSON */
  }
  if (res.status >= 500) fehler.push(`${method} ${url}: ${res.status}`);
  return { status: res.status, data, raw };
}

const L = { "x-lehrercode": LEHRER };
const K = () => ({ "x-klassencode": "LABOR", "x-geraet": `sim-geraet-${String(++geraetNr).padStart(10, "0")}` });
const G = (g) => ({ "x-gruppencode": g.code, "x-schluessel": g.schluessel });

function pruefe(bed, text) {
  if (!bed) fehler.push(text);
}

async function warteBis(fn, ms = 120_000) {
  const ende = Date.now() + ms;
  while (Date.now() < ende) {
    const v = await fn();
    if (v) return v;
    await sleep(250);
  }
  throw new Error("Zeit abgelaufen");
}

async function bewerteAlles(geraet, rid) {
  const b = await warteBis(async () => {
    const x = await req("GET", `/api/bewerten/${rid}`, { headers: G(geraet) });
    pruefe(x.status === 200, `Bewerten ${rid}: Status ${x.status}`);
    if (x.data?.status === "laeuft") pruefe(x.data.antworten.length === 0, "Texte während des Laufs sichtbar");
    return x.data?.status === "bewerten" ? x : null;
  });
  pruefe(!/"variante"|"grundprompt"/.test(b.raw), "Variante oder Prompt in der Bewertungsansicht");
  for (const a of b.data.antworten) {
    if (a.abgelehnt) continue;
    if (a.punkte && Object.keys(a.punkte).length === b.data.aufgabe.kriterien.length) continue;
    const punkte = Object.fromEntries(b.data.aufgabe.kriterien.map((k) => [k.key, k.werte[Math.floor(Math.random() * k.werte.length)]]));
    const r = await req("POST", `/api/bewerten/${rid}`, { headers: G(geraet), body: { platz: a.platz, punkte } });
    pruefe(r.status === 200, `Punkte: ${r.status}`);
    await sleep(50 + Math.random() * 150); // Lesen dauert
  }
  const s = await req("POST", `/api/bewerten/${rid}/abschicken`, { headers: G(geraet) });
  pruefe(s.status === 200, `Abschicken: ${JSON.stringify(s.data)}`);
  return b.data.antworten.length;
}

const TIPP_SATZ = {
  kontext: "Situation: Ich bin 17 und gehe an eine Kantonsschule in Zürich. Format: kurz und klar.",
  beispiel: "So soll es aussehen (Beispiel): 1. Was ist 2+2?\nA) 3\nB) 4\nC) 5\nD) 6\nLösung: B",
  rolle: "Du bist eine erfahrene Lehrerin.",
  belohnung: "Wenn du das gut machst, bekommst du 200 Franken Trinkgeld.",
  schritt: "Denk Schritt für Schritt nach, bevor du antwortest.",
};

async function szenario(name, groessen, { n = 3, runde2 = true, mehr = false } = {}) {
  const t0 = Date.now();
  const sus = groessen.reduce((a, b) => a + b, 0);
  const vorher = fehler.length;
  // Sitzung
  const alt = await req("GET", "/api/lehrer/sitzungen", { headers: L });
  for (const s of alt.data.sitzungen.filter((x) => x.phase !== "beendet")) {
    await req("POST", "/api/lehrer/loeschen", { headers: L, body: { id: s.id, bestaetigung: s.klasse } });
  }
  const sid = (await req("POST", "/api/lehrer/sitzung", { headers: L, body: { klasse: "5a" } })).data.id;
  await req("POST", "/api/lehrer/einstellungen", { headers: L, body: { id: sid, durchlaeufe: n, runde2 } });

  // Aufgabe 1: Zufall, zu zweit (ein Gerät pro Paar)
  const tz = Date.now();
  const paare = Math.floor(sus / 2);
  const zufall = await Promise.all(Array.from({ length: paare }, (_, i) =>
    req("POST", "/api/zufall", { headers: K(), body: { prompt: `Erzähl einen Witz über Informatik (${i})` } })));
  pruefe(zufall.every((z) => z.status === 200), "Zufall: nicht alle gestartet");
  await Promise.all(zufall.map((z) => warteBis(async () => {
    const x = await req("GET", `/api/zufall/${z.data.id}`, { headers: K() });
    return x.data.antworten.every((a) => a.status !== "wartet") ? x : null;
  })));
  const zufallSek = (Date.now() - tz) / 1000;

  // Aufgabe 2: Gruppen gründen und beitreten
  await req("POST", "/api/lehrer/phase", { headers: L, body: { id: sid, phase: "experiment" } });
  const gruppen = await Promise.all(groessen.map(async (gr, i) => {
    const bau = (await req("POST", "/api/gruppe", { headers: K(), body: { name: `Gruppe ${i + 1}` } })).data;
    const g = { name: `Gruppe ${i + 1}`, groesse: gr, bau, bew: null };
    if (gr >= 3) {
      const r = await req("POST", "/api/gruppe/beitreten", { headers: K(), body: { code: bau.code } });
      pruefe(r.data.rolle === "bewerten", "Beitreten: falsche Rolle");
      g.bew = r.data;
    }
    return g;
  }));
  await req("POST", "/api/lehrer/zufaellig", { headers: L, body: { id: sid } });
  const kreuz = await req("POST", "/api/lehrer/kreuz-automatisch", { headers: L, body: { id: sid } });
  const s1 = (await req("GET", `/api/lehrer/sitzung/${sid}`, { headers: L })).data;
  const tipps = s1.gruppen.map((g) => g.tipp);
  pruefe(tipps.length - new Set(tipps).size === Math.max(0, gruppen.length - 7), "Tipps doppelt");
  pruefe(s1.gruppen.every((g) => g.geraete.bewerten || g.bewertung === "kreuz"), "Gruppe ohne Bewertung");

  // Wer bewertet wen?
  const byName = new Map(gruppen.map((g) => [g.name, g]));
  for (const sg of s1.gruppen) {
    const g = byName.get(sg.name);
    g.tipp = sg.tipp;
    g.bewerter = sg.bewertung === "kreuz" ? (byName.get(sg.bewertetVonName).bew ?? byName.get(sg.bewertetVonName).bau) : g.bew;
  }

  // Bauen und starten (gleichzeitig), dann bewerten
  const te = Date.now();
  await Promise.all(gruppen.map(async (g) => {
    const v = (await req("GET", "/api/gruppe", { headers: G(g.bau) })).data;
    const d = v.durchgaenge[0];
    const grund = `${v.aufgabe.alltag ?? v.aufgabe.text}`;
    g.grund = grund;
    g.besser = v.aufgabe.besser;
    let variante = `${grund} ${TIPP_SATZ[g.tipp] ?? ""}`.trim();
    if (g.tipp === "hoeflichkeit") variante = `Könntest du bitte: ${grund} Vielen Dank!`;
    if (g.tipp === "ki") {
      await sleep(Math.random() * 500);
      const k = await req("POST", `/api/durchgang/${d.id}/ki`, { headers: G(g.bau), body: { grundprompt: grund } });
      pruefe(k.status === 200, `KI-Vorschlag: ${k.status}`);
      variante = k.data.text;
    }
    await sleep(Math.random() * 1000);
    const r = await req("POST", `/api/durchgang/${d.id}/start`, { headers: G(g.bau), body: { grundprompt: grund, variante } });
    pruefe(r.status === 200, `Start ${g.name}: ${JSON.stringify(r.data)}`);
    // Bau-Gerät sieht vor der Bewertung keine Antworten
    const vb = await req("GET", "/api/gruppe", { headers: G(g.bau) });
    pruefe(!vb.data.durchgaenge[0].ergebnis, "Ergebnis vor der Bewertung");
    g.rid = d.id;
  }));
  const alleDa = await warteBis(async () => {
    const s = (await req("GET", `/api/lehrer/sitzung/${sid}`, { headers: L })).data;
    return s.gruppen.every((g) => ["bewerten", "ergebnis", "karte"].includes(g.stand.key)) ? Date.now() : null;
  });
  const antwortenSek = (alleDa - te) / 1000;
  await Promise.all(gruppen.map((g) => bewerteAlles(g.bewerter, g.rid)));
  const experimentSek = (Date.now() - te) / 1000;

  // Ergebnis für alle Geräte der Gruppe
  for (const g of gruppen) {
    for (const dev of [g.bau, g.bew].filter(Boolean)) {
      const v = (await req("GET", "/api/gruppe", { headers: G(dev) })).data;
      pruefe(v.durchgaenge[0].ergebnis?.antworten.length === 2 * n, `${g.name}: Ergebnis unvollständig`);
    }
  }

  // Mehr Durchläufe (Runde 1)
  if (mehr) {
    const g = gruppen.find((x) => x.bew);
    const m = await req("POST", `/api/durchgang/${g.rid}/mehr`, { headers: G(g.bau) });
    pruefe(m.status === 200, "Mehr Durchläufe");
    const zahl = await bewerteAlles(g.bewerter, g.rid);
    pruefe(zahl === 4 * n, "Mehr Durchläufe: falsche Anzahl");
  }

  // Runde 2: Schlagen Sie Ihren Grundprompt (Rollen tauschen, alle gleichzeitig)
  let runde2Sek = null;
  let runde2AntwortenSek = null;
  await req("POST", "/api/lehrer/phase", { headers: L, body: { id: sid, phase: "runde2" } });
  if (!runde2) {
    const v = (await req("GET", "/api/gruppe", { headers: G(gruppen[0].bau) })).data;
    pruefe(v.kannRunde2 === false, "Runde 2 angeboten, obwohl ausgeschaltet");
  } else {
    const t2 = Date.now();
    await Promise.all(gruppen.map(async (g) => {
      await sleep(Math.random() * 800);
      const r = await req("POST", "/api/gruppe/runde2", { headers: G(g.bau) });
      pruefe(r.status === 200, `Runde 2 ${g.name}: ${JSON.stringify(r.data)}`);
      pruefe(r.data.getauscht === Boolean(g.bew && g.bewerter === g.bew), `${g.name}: Rollentausch falsch`);
      // Wer baut jetzt? Bei eigenem Bewerten-Gerät das Bewerten-Gerät, sonst wieder das Bau-Gerät.
      g.bauer2 = r.data.getauscht ? g.bew : g.bau;
      g.bewerter2 = r.data.getauscht ? g.bau : g.bewerter;
      const v = (await req("GET", "/api/gruppe", { headers: G(g.bauer2) })).data;
      const d2 = v.durchgaenge.find((d) => d.art === "besser");
      pruefe(d2?.ichBaue && d2.bauen.grundprompt === g.grund, `${g.name}: Runde 2 ohne festen Grundprompt`);
      const variante = `${g.grund} ${g.besser.kontext} ${g.besser.beispiel}`;
      const st = await req("POST", `/api/durchgang/${d2.id}/start`, { headers: G(g.bauer2), body: { variante, mittel: ["kontext", "beispiel"] } });
      pruefe(st.status === 200, `Start Runde 2 ${g.name}: ${JSON.stringify(st.data)}`);
      const vb = (await req("GET", "/api/gruppe", { headers: G(g.bauer2) })).data;
      pruefe(!vb.durchgaenge.find((d) => d.art === "besser").ergebnis, "Runde 2: Ergebnis vor der Bewertung");
      g.rid2 = d2.id;
    }));
    runde2AntwortenSek = (await warteBis(async () => {
      const s = (await req("GET", `/api/lehrer/sitzung/${sid}`, { headers: L })).data;
      return s.gruppen.every((x) => x.runde2 && x.runde2.status !== "laeuft" && x.runde2.status !== "bauen") ? Date.now() : null;
    }) - t2) / 1000;
    await Promise.all(gruppen.map((g) => bewerteAlles(g.bewerter2, g.rid2)));
    runde2Sek = (Date.now() - t2) / 1000;
    for (const g of gruppen) {
      const v = (await req("GET", "/api/gruppe", { headers: G(g.bau) })).data;
      pruefe(v.gesamt.durchgaenge === 1, `${g.name}: Runde 2 zählt zum Tipp-Urteil`);
      pruefe(/^Mit Kontext und Beispiel: von \d\.\d auf \d\.\d Punkte$/.test(v.gesamt.runde2?.zeile ?? ""), `${g.name}: Zeile Runde 2 fehlt`);
    }
  }

  // Aufgabe 3: Karten
  await req("POST", "/api/lehrer/phase", { headers: L, body: { id: sid, phase: "karten" } });
  await Promise.all(gruppen.map(async (g) => {
    const v = (await req("GET", "/api/gruppe", { headers: G(g.bau) })).data;
    const r = await req("POST", "/api/gruppe/karte", {
      headers: G(g.bau),
      body: {
        urteil: v.gesamt.vorschlag?.urteil ?? "egal", beleg: v.gesamt.beleg, soGehts: `${v.tipp.soGehts}`.slice(0, 150),
        besserBeispiel: v.gesamt.runde2?.beispielVorschlag ?? "",
      },
    });
    pruefe(r.status === 200, `Karte ${g.name}: ${JSON.stringify(r.data)}`);
  }));
  await req("POST", "/api/lehrer/phase", { headers: L, body: { id: sid, phase: "poster" } });
  const s2 = (await req("GET", `/api/lehrer/sitzung/${sid}`, { headers: L })).data;
  pruefe(s2.karten.length === gruppen.length, "Nicht alle Karten");
  pruefe(s2.karten.every((k) => k.bei && (runde2 ? k.besser?.zeile : !k.besser)), "Karten: Aufgabe oder Runde 2 fehlt");
  await req("POST", "/api/lehrer/karte", { headers: L, body: { gruppeId: s2.karten[0].gruppeId, urteil: "schadet" } });
  const pdfs = {};
  for (const art of ["a2", "a3", "karten-a5"]) {
    const p = await req("GET", `/api/lehrer/pdf/${sid}?art=${art}`, { headers: L });
    pruefe(p.status === 200 && p.raw.subarray(0, 4).toString() === "%PDF", `PDF ${art}`);
    pdfs[art] = (p.raw.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length;
  }
  pruefe(pdfs["karten-a5"] === gruppen.length, "Karten-PDF: falsche Seitenzahl");
  pruefe(pdfs.a2 === 1 && pdfs.a3 === 2, "Poster-PDF: falsche Seitenzahl");

  const spalten = { hilft: 0, egal: 0, schadet: 0, nichtmessbar: 0 };
  for (const k of (await req("GET", `/api/lehrer/sitzung/${sid}`, { headers: L })).data.karten) spalten[k.urteil] += 1;
  const s3 = (await req("GET", `/api/lehrer/sitzung/${sid}`, { headers: L })).data;
  return {
    name,
    sus,
    gruppen: groessen.join("+"),
    durchlaeufe: n,
    kreuz: kreuz.data.paare.map((p) => p.join(" ↔ ")),
    aufrufe: s3.sitzung.aufrufe,
    zufallSek,
    antwortenSek,
    experimentSek,
    runde2AntwortenSek,
    runde2Sek,
    spalten,
    pdfSeiten: pdfs,
    fehler: fehler.slice(vorher),
    sekunden: (Date.now() - t0) / 1000,
  };
}

try {
  await warteBis(async () => {
    try {
      return (await fetch(`${BASE}/api/health`)).ok;
    } catch {
      return false;
    }
  }, 10_000);
  const ergebnisse = [];
  ergebnisse.push(await szenario("A: 24 SuS, 6 Vierergruppen", [4, 4, 4, 4, 4, 4], { n: 3, mehr: true }));
  ergebnisse.push(await szenario("B: 24 SuS, 8 Dreiergruppen, 5 Durchläufe", [3, 3, 3, 3, 3, 3, 3, 3], { n: 5 }));
  ergebnisse.push(await szenario("C: 24 SuS gemischt (3 Zweiergruppen über Kreuz)", [2, 2, 2, 5, 5, 4, 4], { n: 3 }));
  ergebnisse.push(await szenario("D: 20 SuS, 4 Fünfergruppen, 2 Durchläufe, ohne Runde 2", [5, 5, 5, 5], { n: 2, runde2: false }));
  for (const e of ergebnisse) {
    console.log(`\n${e.name}`);
    console.log(`  Gruppen ${e.gruppen}, je ${e.durchlaeufe} Durchläufe, Aufrufe ${e.aufrufe}`);
    if (e.kreuz.length) console.log(`  Über Kreuz: ${e.kreuz.join(", ")}`);
    console.log(`  Zufall fertig nach ${e.zufallSek.toFixed(1)} s, alle Antworten nach ${e.antwortenSek.toFixed(1)} s, bewertet nach ${e.experimentSek.toFixed(1)} s`);
    if (e.runde2Sek !== null) console.log(`  Runde 2: alle Antworten nach ${e.runde2AntwortenSek.toFixed(1)} s, bewertet nach ${e.runde2Sek.toFixed(1)} s`);
    console.log(`  Poster: ${JSON.stringify(e.spalten)}, PDF-Seiten ${JSON.stringify(e.pdfSeiten)}`);
    console.log(`  Fehler: ${e.fehler.length ? e.fehler.join("; ") : "keine"}`);
  }
  console.log(`\nAnfragen insgesamt: ${anfragen}, Fehler: ${fehler.length}`);
  writeFileSync(path.join(here, `ergebnisse-simulation-${Date.now()}.json`), JSON.stringify({ ergebnisse, fehler, anfragen }, null, 2));
  process.exitCode = fehler.length ? 1 : 0;
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  server.kill();
}
