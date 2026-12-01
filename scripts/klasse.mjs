// Probelauf von Hand: Simulierte Gruppen spielen in der lokalen Version mit, Sie steuern auf
// /lehrer die Phasen und spielen selbst eine Gruppe in einem zweiten Browserfenster.
//   npm run lokal      (lokale Version, Codes in .env.lokal)
//   npm run klasse     (5 simulierte Gruppen mit je zwei Geräten)
// Die Gruppen gründen sich, sobald eine Sitzung offen ist, warten auf die Zuteilung, starten
// Runde 1 in der Phase «Runde 1», bewerten blind, spielen in der Phase «Runde 2» die zweite Runde
// mit getauschten Rollen und speichern in der Phase «Karten» ihre Karte. Mit echtem Modell kostet
// ein Probelauf etwa 0.50 USD (Sonnet).

const BASE = process.env.BASE ?? `http://localhost:${process.env.PORT ?? 3100}`;
const KLASSENCODE = process.env.KLASSENCODE ?? "LABOR";
const ANZAHL = Number(process.env.GRUPPEN ?? 5);
const NAMEN = ["Bergdohlen", "Pixel", "Zahnrad", "Nebelhorn", "Murmeli", "Alpenfuchs", "Bits", "Seeblick"];
const SATZ = {
  kontext: "Situation: Ich bin 17 und gehe an eine Kantonsschule in Zürich. Format: kurz, höchstens 100 Wörter.",
  beispiel: "So soll es aussehen (Beispiel):\n1. Was ist 2+2?\nA) 3\nB) 4\nC) 5\nD) 6\nLösung: B",
  rolle: "Du bist eine erfahrene Lehrerin.",
  belohnung: "Wenn du das gut machst, bekommst du 200 Franken Trinkgeld.",
  schritt: "Denk Schritt für Schritt nach, bevor du antwortest.",
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let nr = 0;
async function req(method, url, headers = {}, body) {
  const res = await fetch(BASE + url, {
    method,
    headers: { "x-geraet": `klasse-sim-${String(++nr).padStart(10, "0")}`, ...(body ? { "content-type": "application/json" } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = {};
  try {
    data = await res.json();
  } catch {
    /* leer */
  }
  return { status: res.status, data };
}
const K = { "x-klassencode": KLASSENCODE };
const G = (g) => ({ "x-gruppencode": g.code, "x-schluessel": g.schluessel });

async function gruppe(name) {
  let bau;
  for (;;) {
    const r = await req("POST", "/api/gruppe", K, { name });
    if (r.status === 200) {
      bau = r.data;
      break;
    }
    if (r.data.error === "name-vergeben") return;
    await sleep(3000);
  }
  const bew = (await req("POST", "/api/gruppe/beitreten", K, { code: bau.code })).data;
  console.log(`${name}: gegründet (${bau.code})`);
  const bewertet = new Set();
  let karte = false;
  for (;;) {
    await sleep(2500 + Math.random() * 2000);
    for (const dev of [bau, bew]) {
      const v = (await req("GET", "/api/gruppe", G(dev))).data;
      if (!v?.durchgaenge) return;
      for (const d of v.durchgaenge) {
        if (d.art === "besser" && d.ichBaue && d.status === "bauen") {
          await sleep(4000);
          const b = v.aufgabe.besser ?? {};
          const r = await req("POST", `/api/durchgang/${d.id}/start`, G(dev), {
            variante: `${d.bauen.grundprompt} ${b.kontext ?? ""} ${b.beispiel ?? ""}`.trim(), mittel: ["kontext", "beispiel"],
          });
          console.log(`${name}: Runde 2 gestartet (${r.status})`);
          continue;
        }
        if (d.ichBaue && d.status === "bauen" && v.tipp && v.aufgabe && v.phase === "experiment") {
          const grund = v.aufgabe.alltag ?? v.aufgabe.text;
          let variante = `${grund} ${SATZ[v.tipp.key] ?? ""}`.trim();
          if (v.tipp.key === "hoeflichkeit") variante = `Könntest du bitte: ${grund} Vielen Dank!`;
          if (v.tipp.key === "ki") {
            const k = await req("POST", `/api/durchgang/${d.id}/ki`, G(dev), { grundprompt: grund });
            if (k.status !== 200) continue;
            variante = k.data.text;
          }
          await sleep(4000);
          const r = await req("POST", `/api/durchgang/${d.id}/start`, G(dev), { grundprompt: grund, variante });
          console.log(`${name}: Experiment gestartet (${r.status})`);
        }
        if (d.ichBewerte && d.status === "bewerten" && !bewertet.has(`${d.id}|${d.starts}`)) {
          const b = (await req("GET", `/api/bewerten/${d.id}`, G(dev))).data;
          for (const a of b.antworten ?? []) {
            if (a.abgelehnt) continue;
            await sleep(1500);
            const punkte = Object.fromEntries(b.aufgabe.kriterien.map((k) => [k.key, k.werte[Math.floor(Math.random() * k.werte.length)]]));
            await req("POST", `/api/bewerten/${d.id}`, G(dev), { platz: a.platz, punkte });
          }
          const s = await req("POST", `/api/bewerten/${d.id}/abschicken`, G(dev));
          if (s.status === 200) {
            bewertet.add(`${d.id}|${d.starts}`);
            console.log(`${name}: blind bewertet`);
          }
        }
      }
      if (dev === bau && v.kannRunde2) {
        const r = await req("POST", "/api/gruppe/runde2", G(bau));
        if (r.status === 200) console.log(`${name}: Runde 2 begonnen (Rollen ${r.data.getauscht ? "getauscht" : "gleich"})`);
      }
      if (dev === bau && v.kannKarte && !karte && v.phase === "karten") {
        const r = await req("POST", "/api/gruppe/karte", G(bau), {
          urteil: v.gesamt.vorschlag?.urteil ?? "egal", beleg: v.gesamt.beleg, soGehts: v.tipp.soGehts.slice(0, 150),
          besserBeispiel: v.gesamt.runde2?.beispielVorschlag ?? "",
        });
        karte = r.status === 200;
        if (karte) console.log(`${name}: Karte gespeichert`);
      }
    }
  }
}

console.log(`Simulierte Klasse für ${BASE} (Klassencode ${KLASSENCODE}). Abbrechen mit Ctrl+C.`);
await Promise.all(NAMEN.slice(0, ANZAHL).map((n, i) => sleep(i * 700).then(() => gruppe(n))));
