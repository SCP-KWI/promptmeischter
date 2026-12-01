// Lehrpersonen-Seite: Sitzungen, Phasen, Zuteilung, Live-Stand, Einsicht, Poster, Beamer.

import { $, el, api, zeige, speicher, regelmaessig, markdown, datum, fehlerText } from "./gemeinsam.js";
import { ergebnisAnsicht, hinweisListe, diffAnsicht, aufgabeAnsicht } from "./ergebnis.js";
import { fmt, URTEILE, urteilMitAufgabe } from "./statistik.js";

let code = speicher.get("lehrercode");
let sitzungId = null;
let daten = null;
let tabellenForm = "";
let stopPoll = null;
let beamerTab = null;

const kopf = () => ({ "x-lehrercode": code ?? "" });
const L = (pfad, opt = {}) => api(pfad, { ...opt, headers: { ...kopf(), ...(opt.headers ?? {}) } });

const PHASEN = [
  ["zufall", "1 Zufall", "Die Paare schicken einen Prompt 3× und vergleichen. Gruppen gründen geht schon."],
  ["experiment", "2 Runde 1", "Runde 1: Tipp testen. Gruppen bauen, starten und bewerten blind. Zuteilen nicht vergessen."],
  ["runde2", "3 Runde 2", "Runde 2: Schlagen Sie Ihren Grundprompt. Rollen tauschen, Kontext und Beispiel. Runde 1 läuft noch zu Ende."],
  ["karten", "4 Karten", "Die Gruppen gestalten ihre Karte. Experimente laufen noch zu Ende."],
  ["poster", "5 Poster", "Beamer-Ansicht «Poster». Die SuS können nichts mehr ändern."],
];

/** Phase lesbar, z. B. «3 Runde 2» statt «runde2». */
const phaseName = (key) => (key === "beendet" ? "beendet" : PHASEN.find(([k]) => k === key)?.[1] ?? key);

function usd(x) {
  return `${(x ?? 0).toFixed(2)} USD`;
}

// ---------- Login und Liste ----------

$("#form-login").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const c = $("#eingabe-lehrercode").value;
  const r = await api("/api/lehrer/login", { method: "POST", body: { code: c } });
  if (!r.ok) {
    $("#login-fehler").textContent = r.status === 429 ? "Zu viele Versuche. Bitte warten." : "Falscher Code.";
    $("#login-fehler").hidden = false;
    return;
  }
  code = c;
  speicher.set("lehrercode", c);
  await liste();
});

$("#btn-abmelden").addEventListener("click", () => {
  speicher.set("lehrercode", null);
  code = null;
  stopPoll?.();
  zeige("ansicht-login");
  $("#btn-abmelden").hidden = true;
});

async function liste() {
  stopPoll?.();
  sitzungId = null;
  const r = await L("/api/lehrer/sitzungen");
  if (r.status === 401) {
    $("#btn-abmelden").hidden = true;
    return zeige("ansicht-login");
  }
  $("#btn-abmelden").hidden = false;
  zeige("ansicht-liste");
  const offen = new Map(r.data.sitzungen.filter((s) => s.phase !== "beendet").map((s) => [s.klasse, s]));
  $("#klassen").replaceChildren(
    ...r.data.klassen.map((k) => {
      const s = offen.get(k);
      return el("div", { class: "karte" },
        el("h2", {}, `Klasse ${k}`),
        el("p", {}, "Klassencode: ", el("span", { class: "code-anzeige" }, (r.data.klassencodes?.[k] ?? []).join(" oder ") || "–")),
        s ? el("p", {}, `Offene Sitzung seit ${datum(s.erstellt)}, Phase «${phaseName(s.phase)}».`) : el("p", { class: "klein" }, "Keine offene Sitzung."),
        s ? el("button", { type: "button", onclick: () => oeffnen(s.id) }, "Öffnen")
          : el("button", { type: "button", onclick: async () => {
            const n = await L("/api/lehrer/sitzung", { method: "POST", body: { klasse: k } });
            if (n.ok) oeffnen(n.data.id);
            else alert(fehlerText(n.data));
          } }, "Neue Sitzung eröffnen"));
    }),
  );
  $("#sitzungen").replaceChildren(
    el("tr", {}, ["Klasse", "Eröffnet", "Phase", "Gruppen", "Modell", "Kosten", "Löschung", ""].map((t) => el("th", {}, t))),
    ...r.data.sitzungen.map((s) => el("tr", {},
      el("td", {}, s.klasse), el("td", {}, datum(s.erstellt)), el("td", {}, phaseName(s.phase)), el("td", { class: "zahl" }, s.gruppen),
      el("td", {}, s.modell.kurz), el("td", { class: "zahl" }, usd(s.kosten)), el("td", {}, datum(s.loeschenAb)),
      el("td", {}, el("button", { type: "button", class: "link", onclick: () => oeffnen(s.id) }, "öffnen")))),
  );
}

// ---------- Sitzung ----------

async function oeffnen(id) {
  sitzungId = id;
  tabellenForm = "";
  zeige("ansicht-sitzung");
  stopPoll?.();
  stopPoll = regelmaessig(laden, 3000);
}

async function laden() {
  if (!sitzungId) return;
  const r = await L(`/api/lehrer/sitzung/${sitzungId}`);
  if (r.status === 404) return liste();
  if (!r.ok) return;
  daten = r.data;
  zeichneSitzung();
}

function zeichneSitzung() {
  const s = daten.sitzung;
  $("#s-titel").textContent = `Klasse ${s.klasse}`;
  $("#s-code").replaceChildren(
    "Klassencode: ", el("span", { class: "code-anzeige gross-code" }, s.klassencodes.join(" oder ") || "–"),
    el("span", { class: "klein" }, ` · Adresse: ${location.host}`),
  );
  $("#phasen").replaceChildren(
    ...PHASEN.filter(([key]) => key !== "runde2" || s.runde2 || s.phase === "runde2")
      .map(([key, titel]) => el("button", { type: "button", "aria-current": String(s.phase === key), onclick: () => phase(key) }, titel)),
  );
  const info = PHASEN.find(([k]) => k === s.phase);
  $("#phase-info").textContent = s.phase === "beendet" ? "Die Lektion ist beendet." : (info?.[2] ?? "");

  // Einstellungen (nicht neu zeichnen, solange ein Feld den Fokus hat)
  const k = daten.katalog;
  if (!document.activeElement?.closest?.("#ansicht-sitzung .karte:first-of-type select")) {
    $("#set-modell").replaceChildren(...k.modelle.map((m) => el("option", { value: m.key, selected: m.key === s.modell.key }, m.name)));
    $("#set-modell").disabled = s.modellGesperrt;
    const ns = [];
    for (let n = k.durchlaeufe.min; n <= k.durchlaeufe.max; n++) ns.push(el("option", { value: n, selected: n === s.durchlaeufe }, String(n)));
    $("#set-n").replaceChildren(...ns);
  }
  $("#set-runde2").checked = s.runde2;
  $("#set-namen").checked = s.namenPoster;
  $("#modell-info").textContent = s.modellGesperrt
    ? "Das Modell ist fest, weil schon ein Experiment läuft (sonst wären die Gruppen nicht vergleichbar)."
    : "Ohne Nachdenken, Standard-Einstellungen. Das Modell lässt sich ändern, bis das erste Experiment startet.";

  const fertig = daten.gruppen.filter((g) => g.ergebnis).length;
  $("#kennzahlen").replaceChildren(
    kz("Gruppen", daten.gruppen.length),
    kz("mit Ergebnis", fertig),
    kz("Karten", daten.karten.length),
    kz("Aufrufe", s.aufrufe),
    kz("Kosten", usd(s.kosten)),
    kz("laufen gerade", `${daten.warteschlange.laufend} (+${daten.warteschlange.wartend})`),
  );

  zeichneGruppen();
  zeichneZufall();
  zeichnePosterEdit();
  $("#loesch-info").textContent = `Alle Daten dieser Sitzung werden am ${new Date(s.loeschenAb).toLocaleString("de-CH")} automatisch gelöscht. «Lektion beenden» stoppt alle Aufrufe; Poster und PDFs bleiben bis zur Löschung.`;
}

const kz = (titel, wert) => el("div", { class: "karte" }, el("span", { class: "klein" }, titel), el("strong", {}, String(wert)));

async function phase(key) {
  const r = await L("/api/lehrer/phase", { method: "POST", body: { id: sitzungId, phase: key } });
  if (!r.ok) alert(fehlerText(r.data));
  await laden();
}

async function einstellungen() {
  const r = await L("/api/lehrer/einstellungen", {
    method: "POST",
    body: {
      id: sitzungId,
      modell: $("#set-modell").value,
      durchlaeufe: Number($("#set-n").value),
      runde2: $("#set-runde2").checked,
      namenPoster: $("#set-namen").checked,
    },
  });
  if (!r.ok) alert(r.data.error === "modell-gesperrt" ? "Das Modell ist fest, weil schon ein Experiment läuft." : fehlerText(r.data));
  await laden();
}
for (const id of ["set-modell", "set-n", "set-runde2", "set-namen"]) $(`#${id}`).addEventListener("change", einstellungen);

// ---------- Gruppen-Tabelle ----------

function zeichneGruppen() {
  const gs = daten.gruppen;
  // Ganze Tabelle nur neu, wenn sich Gruppen oder Zuteilungen ändern und kein Auswahlfeld offen ist.
  const neu = JSON.stringify(gs.map((g) => [g.id, g.tipp, g.aufgabe, g.variante, g.bewertung, g.bewertetVon, g.gesperrt, g.geraete]));
  const fokus = document.activeElement?.closest?.("#gruppen");
  if (neu !== tabellenForm && !fokus) {
    tabellenForm = neu;
    $("#gruppen").replaceChildren(
      el("tr", {}, ["Gruppe", "Geräte", "Tipp", "Aufgabe", "Bewertung", "Stand", "Ergebnis", ""].map((t) => el("th", {}, t))),
      ...gs.map(gruppenZeile),
    );
  }
  for (const g of gs) {
    const z = document.querySelector(`[data-stand="${g.id}"]`);
    if (z) z.replaceChildren(standZelle(g));
    const e = document.querySelector(`[data-erg="${g.id}"]`);
    if (e) e.replaceChildren(ergebnisZelle(g));
  }
  const ohne = gs.filter((g) => !g.geraete.bewerten && g.bewertung === "eigen");
  $("#gruppen-info").textContent = gs.length === 0
    ? "Noch keine Gruppen. Die SuS gründen sie auf der Startseite."
    : ohne.length
      ? `Ohne zweites Gerät und ohne Bewertung über Kreuz: ${ohne.map((g) => g.name).join(", ")}.`
      : "";
}

function standZelle(g) {
  return el("span", {},
    el("span", { class: `stand ${g.stand.key}` }, g.stand.text),
    g.warnungen.length ? el("span", { class: "badge stopp", title: g.warnungen.join("\n") }, "⚠ mehr als der Tipp") : null);
}

function ergebnisZelle(g) {
  if (!g.ergebnis) return el("span", { class: "klein" }, "–");
  return el("span", {}, `ohne ${fmt(g.ergebnis.ohne)} · mit ${fmt(g.ergebnis.mit)}`,
    g.ergebnis.vorschlag ? el("span", { class: "klein" }, ` → ${URTEILE[g.ergebnis.vorschlag]}`) : null,
    g.runde2?.mit != null ? el("span", { class: "klein" }, el("br"), `Runde 2: ${fmt(g.runde2.ohne)} → ${fmt(g.runde2.mit)}`) : null,
    g.karte ? el("span", { class: "badge gut" }, "Karte") : null);
}

function gruppenZeile(g) {
  const k = daten.katalog;
  const tipp = k.tipps.find((t) => t.key === g.tipp);
  const tippSel = el("select", { "aria-label": `Tipp für ${g.name}` },
    el("option", { value: "" }, "– Tipp –"),
    k.tipps.map((t) => el("option", { value: t.key, selected: t.key === g.tipp }, t.name)));
  const aufgabeSel = el("select", { "aria-label": `Aufgabe für ${g.name}` },
    el("option", { value: "" }, "– Aufgabe –"),
    [...k.aufgaben].sort((a, b) => Number(tipp?.aufgaben.includes(b.key)) - Number(tipp?.aufgaben.includes(a.key)))
      .map((a) => el("option", { value: a.key, selected: a.key === g.aufgabe }, `${tipp?.aufgaben.includes(a.key) ? "★ " : ""}${a.name}`)));
  const aufg = k.aufgaben.find((a) => a.key === g.aufgabe);
  const varSel = el("select", { "aria-label": `Variante für ${g.name}`, hidden: !aufg },
    (aufg?.varianten ?? []).map((v) => el("option", { value: v.key, selected: v.key === g.variante }, v.titel)));
  const zuteilen = async (aufgabeKey = aufgabeSel.value) => {
    const r = await L("/api/lehrer/zuteilen", {
      method: "POST",
      body: { gruppeId: g.id, tipp: tippSel.value || null, aufgabe: aufgabeKey || null, variante: varSel.value || null },
    });
    if (!r.ok) alert(fehlerText(r.data));
    tabellenForm = "";
    document.activeElement?.blur?.();
    await laden();
  };
  tippSel.addEventListener("change", () => {
    // Beim Tipp-Wechsel die erste passende Aufgabe vorschlagen.
    const t = k.tipps.find((x) => x.key === tippSel.value);
    const a = t && !t.aufgaben.includes(aufgabeSel.value) ? t.aufgaben[0] : aufgabeSel.value;
    if (a !== aufgabeSel.value) varSel.replaceChildren();
    zuteilen(a);
  });
  aufgabeSel.addEventListener("change", () => {
    varSel.replaceChildren();
    zuteilen();
  });
  varSel.addEventListener("change", () => zuteilen());

  const bewSel = el("select", { "aria-label": `Bewertung für ${g.name}` },
    el("option", { value: "eigen", selected: g.bewertung === "eigen" }, "eigenes 2. Gerät"),
    daten.gruppen.filter((x) => x.id !== g.id).map((x) =>
      el("option", { value: `kreuz:${x.id}`, selected: g.bewertung === "kreuz" && g.bewertetVon === x.id }, `über Kreuz: ${x.name}`)),
    el("option", { value: "selbst", selected: g.bewertung === "selbst" }, "selbst (nicht blind)"));
  bewSel.addEventListener("change", async () => {
    const [art, von] = bewSel.value.split(":");
    const partner = daten.gruppen.find((x) => x.id === von);
    const gegenseitig = art === "kreuz" && partner && !partner.geraete.bewerten && partner.bewertung === "eigen";
    const r = await L("/api/lehrer/bewertung", { method: "POST", body: { gruppeId: g.id, art, von, gegenseitig } });
    if (!r.ok) alert(fehlerText(r.data));
    tabellenForm = "";
    document.activeElement?.blur?.();
    await laden();
  });

  const geraete = el("span", {},
    geraetKnopf(g, "bauen", "Bauen"), " ", geraetKnopf(g, "bewerten", "Bewerten"));

  return el("tr", {},
    el("td", {}, el("strong", {}, g.name), el("br"), el("span", { class: "klein code-anzeige" }, g.code)),
    el("td", {}, geraete),
    el("td", {}, tippSel),
    el("td", {}, aufgabeSel, " ", varSel),
    el("td", {}, bewSel),
    el("td", { "data-stand": g.id }, standZelle(g)),
    el("td", { "data-erg": g.id }, ergebnisZelle(g)),
    el("td", {},
      el("button", { type: "button", class: "link", onclick: () => gruppeLesen(g.id) }, "lesen"), " ",
      el("button", { type: "button", class: "link", onclick: async () => {
        await L("/api/lehrer/sperren", { method: "POST", body: { gruppeId: g.id, gesperrt: !g.gesperrt } });
        tabellenForm = "";
        await laden();
      } }, g.gesperrt ? "entsperren" : "sperren")),
  );
}

function geraetKnopf(g, rolle, titel) {
  const da = g.geraete[rolle];
  return el("button", {
    type: "button", class: "link", title: da ? `Gerät «${titel}» freigeben (z. B. Gerät gewechselt)` : `Kein Gerät «${titel}»`,
    disabled: !da,
    onclick: async () => {
      if (!confirm(`Gerät «${titel}» der Gruppe ${g.name} freigeben? Das nächste Gerät, das mit dem Gruppen-Code beitritt, übernimmt diese Rolle.`)) return;
      await L("/api/lehrer/freigeben", { method: "POST", body: { gruppeId: g.id, rolle } });
      tabellenForm = "";
      await laden();
    },
  }, `${da ? "●" : "○"} ${titel}`);
}

$("#btn-zufaellig").addEventListener("click", async () => {
  if (!confirm("Allen Gruppen, die noch nicht gestartet haben, zufällig einen Tipp und eine passende Aufgabe zuteilen? Jeder Tipp kommt höchstens einmal vor, solange es genug Tipps hat.")) return;
  const r = await L("/api/lehrer/zufaellig", { method: "POST", body: { id: sitzungId } });
  if (!r.ok) alert(fehlerText(r.data));
  tabellenForm = "";
  await laden();
});

$("#btn-kreuz").addEventListener("click", async () => {
  const r = await L("/api/lehrer/kreuz-automatisch", { method: "POST", body: { id: sitzungId } });
  if (!r.ok) return alert(fehlerText(r.data));
  alert(r.data.paare.length ? `Verbunden: ${r.data.paare.map(([a, b]) => `${a} ↔ ${b}`).join(", ")}` : "Keine Gruppe ohne zweites Gerät gefunden.");
  tabellenForm = "";
  await laden();
});

// ---------- Einsicht in eine Gruppe ----------

async function gruppeLesen(gid) {
  const r = await L(`/api/lehrer/gruppe/${gid}`);
  if (!r.ok) return alert(fehlerText(r.data));
  const g = r.data;
  const box = el("div", { class: "stapel" },
    el("h2", {}, `Gruppe ${g.name}`),
    el("p", {}, el("strong", {}, "Tipp: "), g.tipp ?? "–"),
    aufgabeAnsicht(g.aufgabe, { mitKriterien: false }),
    g.loesung ? el("p", { class: "klein" }, `Lösung: ${g.loesung}`) : null);
  for (const d of g.durchgaenge) {
    const besser = d.art === "besser";
    box.append(el("h3", {}, `${besser ? "Runde 2" : `Runde 1 (Durchgang ${d.nr})`} · ${d.status}${d.modell ? ` · ${d.modell}` : ""}`));
    if (besser && d.mittel.length) box.append(el("p", { class: "klein" }, `Verwendet: ${d.mittel.join(", ")}`));
    if (d.warnungen.length) box.append(el("div", { class: "hinweis warn-box" }, d.warnungen.map((w) => el("p", {}, `⚠ ${w}`))));
    box.append(el("p", { class: "klein" }, "Grundprompt:"), el("div", { class: "vorschau" }, d.grundprompt || "(leer)"));
    if (d.variante) box.append(el("p", { class: "klein" }, besser ? "Verbessert (Änderungen):" : "Mit Tipp (Änderungen):"), diffAnsicht(d.grundprompt, d.variante));
    for (const v of d.ki) box.append(el("details", { class: "verlauf-box" }, el("summary", {}, "Vorschlag der KI"), el("div", { class: "vorschau" }, v.text)));
    if (d.ergebnis && g.aufgabe) {
      box.append(ergebnisAnsicht(d.ergebnis, g.aufgabe));
    } else if (d.antworten.length) {
      box.append(el("div", { class: "antworten" }, d.antworten.map((a) =>
        el("article", { class: `antwort ${a.variante === "o" ? "ohne" : "mit"}` },
          el("div", { class: "antwort-kopf" }, el("strong", {}, `Platz ${a.platz} · ${a.variante === "o" ? (besser ? "Grundprompt" : "ohne Tipp") : (besser ? "verbessert" : "mit Tipp")}`), el("span", { class: "badge" }, a.status)),
          a.filter ? el("p", { class: "fehler" }, "Wortfilter: Die Antwort enthält ein gesperrtes Wort.") : null,
          a.text ? markdown(a.text) : null,
          a.punkte ? el("p", { class: "klein" }, `Punkte: ${JSON.stringify(a.punkte)}`) : null))));
    }
  }
  if (g.karte) {
    box.append(el("h3", {}, "Karte"), el("p", {}, `${urteilMitAufgabe(g.karte.urteil, g.karte.bei)} · «${g.karte.soGehts}» · ${g.karte.beleg}`));
    if (g.karte.besser) box.append(el("p", {}, `Und so ging's besser: ${g.karte.besser.zeile}${g.karte.besser.beispiel ? ` «${g.karte.besser.beispiel}»` : ""}`));
  }
  dialog(box, true);
}

function dialog(inhalt, breit = false) {
  $("#dialog-inhalt").replaceChildren(inhalt);
  $("#dialog").classList.toggle("breit", breit);
  $("#dialog").showModal();
}
$("#dialog-zu").addEventListener("click", () => $("#dialog").close());

// ---------- Zufall ----------

let zufallForm = "";
function zeichneZufall() {
  const liste = daten.zufall;
  const neu = JSON.stringify([liste.map((z) => [z.id, z.antworten.map((a) => a.status)]), daten.sitzung.beamerZufall]);
  if (neu === zufallForm) return;
  zufallForm = neu;
  if (!liste.length) {
    $("#zufall-liste").replaceChildren(el("p", { class: "klein" }, "Noch keine Durchgänge."));
    return;
  }
  $("#zufall-liste").replaceChildren(...liste.slice(0, 30).map((z) =>
    el("details", { class: "verlauf-box" },
      el("summary", {}, `«${z.prompt.length > 80 ? `${z.prompt.slice(0, 80)} …` : z.prompt}»`,
        daten.sitzung.beamerZufall === z.id ? el("span", { class: "badge an" }, " auf dem Beamer") : null),
      el("div", { class: "antworten" }, z.antworten.map((a) =>
        el("article", { class: "antwort" }, el("strong", {}, `Antwort ${a.nr}`), a.text ? markdown(a.text) : el("p", { class: "klein" }, a.status)))),
      el("button", { type: "button", class: "zweit", onclick: async () => {
        await L("/api/lehrer/beamer-zufall", { method: "POST", body: { id: sitzungId, zufallId: daten.sitzung.beamerZufall === z.id ? null : z.id } });
        await laden();
      } }, daten.sitzung.beamerZufall === z.id ? "Vom Beamer nehmen" : "Auf den Beamer"))));
}

// ---------- Poster ----------

let posterForm = "";
function zeichnePosterEdit() {
  const neu = JSON.stringify(daten.karten);
  if (neu === posterForm) return;
  posterForm = neu;
  $("#poster-edit").replaceChildren(poster(daten.karten, { bearbeiten: true, namen: true }));
}

// Drei Spalten; «nicht messbar» steht in einem schmalen Band darunter. ← → wandert durch alle vier.
const SPALTEN = ["hilft", "egal", "schadet"];
const ORDNUNG = [...SPALTEN, "nichtmessbar"];

function poster(karten, { bearbeiten = false, namen = false, klasse = null } = {}) {
  const spalten = SPALTEN.map((u) =>
    el("div", {},
      el("div", { class: `poster-kopf ${u}` }, URTEILE[u]),
      karten.filter((k) => k.urteil === u).map((k) => posterKarte(k, { bearbeiten, namen }))));
  const nm = karten.filter((k) => k.urteil === "nichtmessbar");
  return el("div", { class: "poster" },
    el("h1", {}, "So schreiben Sie gute KI-Prompts"),
    klasse ? el("p", { class: "unter" }, `Getestet von der Klasse ${klasse}: Jede Karte ist ein Experiment.`) : null,
    el("div", { class: "poster-spalten" }, spalten),
    nm.length ? el("div", { class: "poster-band" },
      el("h2", {}, "Nicht messbar: Beide Varianten hatten fast gleich viele Punkte (Decke). Der Test konnte keinen Unterschied zeigen."),
      el("div", { class: "band-karten" }, nm.map((k) => posterKarte(k, { bearbeiten, namen })))) : null,
    el("div", { class: "poster-fuss" }, "Fairer Test: Gleiche Aufgabe · nur eine Änderung · mehrmals · blind bewerten"));
}

function posterKarte(k, { bearbeiten, namen }) {
  const karte = el("div", { class: `pkarte ${k.urteil}${k.sichtbar ? "" : " aus"}` },
    el("div", { class: "t" }, k.tipp),
    el("div", { class: "u" }, urteilMitAufgabe(k.urteil, k.bei)),
    el("div", { class: "s" }, `«${k.soGehts}»`),
    el("div", { class: "b" }, k.beleg),
    k.besser ? el("div", { class: "besser" }, el("strong", {}, "Und so ging's besser: "), k.besser.zeile,
      k.besser.beispiel ? el("span", {}, ` «${k.besser.beispiel}»`) : null) : null,
    namen ? el("div", { class: "g" }, `Gruppe ${k.gruppe}${k.verschoben ? " · verschoben" : ""}`) : null);
  if (bearbeiten) {
    const i = ORDNUNG.indexOf(k.urteil);
    const aendern = async (body) => {
      const r = await L("/api/lehrer/karte", { method: "POST", body: { gruppeId: k.gruppeId, ...body } });
      if (!r.ok) alert(fehlerText(r.data));
      posterForm = "";
      await laden();
    };
    karte.append(el("div", { class: "knoepfe" },
      el("button", { type: "button", disabled: i === 0, "aria-label": "eine Spalte nach links", onclick: () => aendern({ urteil: ORDNUNG[i - 1] }) }, "←"),
      el("button", { type: "button", disabled: i === ORDNUNG.length - 1, "aria-label": "eine Spalte nach rechts", onclick: () => aendern({ urteil: ORDNUNG[i + 1] }) }, "→"),
      el("button", { type: "button", onclick: () => {
        const so = prompt("So geht's (höchstens 150 Zeichen):", k.soGehts);
        if (so === null) return;
        const beleg = prompt("Unser Beleg (höchstens 150 Zeichen):", k.beleg);
        if (beleg === null) return;
        let besserBeispiel;
        if (k.besser) {
          besserBeispiel = prompt("Und so ging's besser, Beispiel (höchstens 150 Zeichen, darf leer sein):", k.besser.beispiel);
          if (besserBeispiel === null) return;
        }
        aendern({ soGehts: so, beleg, ...(besserBeispiel !== undefined ? { besserBeispiel } : {}) });
      } }, "Text"),
      el("button", { type: "button", onclick: () => aendern({ sichtbar: !k.sichtbar }) }, k.sichtbar ? "ausblenden" : "einblenden")));
  }
  return karte;
}

for (const b of document.querySelectorAll("[data-pdf]")) {
  b.addEventListener("click", async () => {
    b.disabled = true;
    try {
      const res = await fetch(`/api/lehrer/pdf/${sitzungId}?art=${b.dataset.pdf}`, { headers: kopf() });
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = el("a", { href: url, download: `promptmeischter-${daten.sitzung.klasse}-${b.dataset.pdf}.pdf` });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      alert("Das PDF konnte nicht erstellt werden.");
    } finally {
      b.disabled = false;
    }
  });
}

// ---------- Beenden und Löschen ----------

$("#btn-beenden").addEventListener("click", async () => {
  if (!confirm("Lektion beenden? Danach gibt es keine Modellaufrufe mehr. Poster und PDFs bleiben bis zur Löschung.")) return;
  await L("/api/lehrer/beenden", { method: "POST", body: { id: sitzungId } });
  await laden();
});

$("#btn-loeschen").addEventListener("click", async () => {
  const k = prompt(`Alle Daten dieser Sitzung (Gruppen, Prompts, Antworten, Bewertungen, Karten) werden sofort gelöscht. Haben Sie das Poster-PDF? Zum Bestätigen den Klassennamen eingeben: ${daten.sitzung.klasse}`);
  if (k === null) return;
  const r = await L("/api/lehrer/loeschen", { method: "POST", body: { id: sitzungId, bestaetigung: k } });
  if (!r.ok) return alert("Nicht gelöscht: Der Klassenname stimmt nicht.");
  await liste();
});

// ---------- Beamer ----------

$("#btn-beamer").addEventListener("click", () => beamer());
$("#btn-beamer-zurueck").addEventListener("click", () => {
  document.body.classList.remove("beamer");
  $("#kopf").hidden = false;
  oeffnen(sitzungId);
});
$("#btn-zurueck").addEventListener("click", () => liste());

function beamer() {
  stopPoll?.();
  beamerTab = null;
  document.body.classList.add("beamer");
  $("#kopf").hidden = true;
  zeige("ansicht-beamer");
  stopPoll = regelmaessig(beamerLaden, 3000);
}

async function beamerLaden() {
  const r = await L(`/api/lehrer/beamer/${sitzungId}`);
  if (!r.ok) return;
  const b = r.data;
  const tabs = [["zufall", "Zufall"], ["experiment", "Experiment"], ["poster", "Poster"]];
  const standard = ["karten", "runde2"].includes(b.phase) ? "experiment" : b.phase === "beendet" ? "poster" : b.phase;
  const aktiv = beamerTab ?? standard;
  $("#beamer-tabs").replaceChildren(...tabs.map(([k, t]) =>
    el("button", { type: "button", role: "tab", "aria-selected": String(aktiv === k), onclick: () => {
      beamerTab = k;
      beamerLaden();
    } }, t)));
  const inhalt = $("#beamer-inhalt");
  if (aktiv === "zufall") {
    inhalt.replaceChildren(b.zufall
      ? el("div", {},
          el("h1", {}, "Gleicher Prompt, drei Antworten"),
          el("p", { class: "lead" }, `«${b.zufall.prompt}» · ${b.zufall.modell}`),
          el("div", { class: "antworten" }, b.zufall.antworten.map((a) =>
            el("article", { class: "antwort" }, el("strong", {}, `Antwort ${a.nr}`), a.text ? markdown(a.text) : el("p", {}, "…")))),
          el("p", {}, "Ein einzelner Versuch beweist nichts: Dieselbe Eingabe gibt jedes Mal eine andere Antwort."))
      : el("div", {}, el("h1", {}, "Aufgabe 1: Zufall sehen"),
          el("p", { class: "lead" }, "Schicken Sie zu zweit einen Prompt dreimal ab und vergleichen Sie die Antworten."),
          el("p", { class: "lead" }, `Adresse: ${location.host} · Klassencode: `, el("span", { class: "code-anzeige gross-code" }, b.klassencodes.join(" oder "))),
          el("p", { class: "klein" }, "Auf der Lehrpersonen-Seite einen Durchgang «Auf den Beamer» legen.")));
  } else if (aktiv === "experiment") {
    inhalt.replaceChildren(el("div", {},
      el("h1", {}, b.phase === "runde2" ? "Runde 2: Schlagen Sie Ihren Grundprompt" : "Aufgabe 2: Experiment"),
      el("p", { class: "lead" }, `Fairer Test: Gleiche Aufgabe · nur eine Änderung · mehrmals (je ${b.durchlaeufe}×) · blind bewerten. Modell: ${b.modell.name}.`),
      el("div", { class: "tabelle-wrap" }, el("table", { class: "tabelle" },
        el("tr", {}, ["Gruppe", "Tipp", "Aufgabe", "Stand"].map((t) => el("th", {}, t))),
        b.gruppen.map((g) => el("tr", {}, el("td", {}, g.name), el("td", {}, g.tipp ?? "–"), el("td", {}, g.aufgabe ?? "–"),
          el("td", {}, el("span", { class: `stand ${g.stand.key}` }, g.stand.text))))))));
  } else {
    inhalt.replaceChildren(poster(b.poster.karten, { namen: b.poster.namen, klasse: b.poster.klasse }));
  }
}

// ---------- Start ----------

if (code) liste();
else zeige("ansicht-login");
