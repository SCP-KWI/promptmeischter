// Gruppen-Seite: Tipp und Aufgabe, Bauen (Gerät «Bauen»), blind Bewerten (Gerät «Bewerten»
// oder die Partnergruppe), Ergebnis und Karte.

import { $, el, api, zeige, speicher, regelmaessig, markdown, fehlerText, zeichenZaehler } from "./gemeinsam.js";
import { diffAnsicht, hinweisListe, ergebnisAnsicht, skala, aufgabeAnsicht } from "./ergebnis.js";
import { pruefeAenderung } from "./diff.js";
import { URTEILE, urteilMitAufgabe } from "./statistik.js";

const gruppe = speicher.get("gruppe");
const kopf = () => ({ "x-gruppencode": gruppe?.code ?? "", "x-schluessel": gruppe?.schluessel ?? "" });
let zustand = null;
let form = "";
let kartenMeldung = "";
const offeneBewertungen = new Map(); // Durchgang-ID -> Stopp-Funktion fürs Nachladen

const ROLLEN = { bauen: "Gerät «Bauen»", bewerten: "Gerät «Bewerten»" };
const STATUS = {
  bauen: "Prompts schreiben",
  laeuft: "Das Modell antwortet …",
  bewerten: "Wird blind bewertet",
  fertig: "Ergebnis",
};

// ---------- Laden ----------

async function laden() {
  const r = await api("/api/gruppe", { headers: kopf() });
  if (r.status === 401) {
    speicher.set("gruppe", null);
    return zeige("ansicht-keine");
  }
  if (!r.ok) return;
  zustand = r.data;
  zeige("ansicht-gruppe");
  const neuForm = JSON.stringify([
    zustand.rolle, zustand.phase, zustand.gruppe.gesperrt, zustand.gruppe.bewertung, zustand.gruppe.bewertetVon,
    zustand.tipp?.key, zustand.aufgabe?.key, zustand.aufgabe?.text,
    zustand.durchgaenge.map((d) => [d.id, d.status, d.ichBaue, d.ichBewerte, d.starts, d.kannMehr]),
    zustand.kreuz.map((k) => [k.gruppe, k.durchgang?.id, k.durchgang?.status]),
    zustand.kannRunde2, zustand.kannKarte, Boolean(zustand.karte), zustand.gesamt.durchgaenge, Boolean(zustand.gesamt.runde2),
  ]);
  if (neuForm !== form) {
    form = neuForm;
    zeichnen();
  } else {
    fortschrittAktualisieren();
  }
}

function fortschrittAktualisieren() {
  for (const d of zustand.durchgaenge) {
    const node = document.querySelector(`[data-fortschritt="${d.id}"]`);
    if (node) node.replaceWith(fortschritt(d));
  }
}

// ---------- Zeichnen ----------

function zeichnen() {
  for (const stop of offeneBewertungen.values()) stop();
  offeneBewertungen.clear();
  const z = zustand;
  const inhalt = $("#inhalt");
  // Was gerade in Textfeldern steht, bleibt beim Neuzeichnen erhalten.
  const behalten = new Map([...inhalt.querySelectorAll("textarea[id]")].map((t) => [t.id, t.value]));
  inhalt.replaceChildren();

  // Kopf
  const link = `${location.origin}/?beitreten=${z.gruppe.code}`;
  inhalt.append(
    el("div", { class: "zeile weit" },
      el("h1", {}, `Gruppe ${z.gruppe.name}`),
      el("div", { class: "zeile" }, el("span", { class: "badge an" }, ROLLEN[z.rolle]), el("span", { class: "badge" }, z.modell.name))),
  );
  if (z.gruppe.gesperrt) inhalt.append(el("div", { class: "hinweis warn-box" }, "Ihre Gruppe wurde von der Lehrperson gesperrt. Melden Sie sich bei ihr."));

  if (!z.gruppe.zweitesGeraet && z.gruppe.bewertung === "eigen") {
    inhalt.append(el("div", { class: "karte" },
      el("h2", {}, "Zweites Gerät verbinden"),
      el("p", {}, "Paar 2 öffnet auf dem eigenen Gerät die Startseite, gibt den Klassencode ein und tritt mit diesem Code bei:"),
      el("p", { class: "code-anzeige gross-code" }, z.gruppe.code),
      el("p", { class: "klein" }, "Oder diesen Link öffnen: ", el("a", { href: link }, link)),
      el("p", { class: "klein" }, "Sind Sie nur zu zweit (ein Gerät)? Dann verbindet die Lehrperson Ihre Gruppe mit einer anderen, und Sie bewerten gegenseitig.")));
  } else {
    inhalt.append(el("p", { class: "klein" }, "Gruppen-Code: ", el("span", { class: "code-anzeige" }, z.gruppe.code)));
  }

  // Tipp und Aufgabe
  inhalt.append(tippKarte());

  // Durchgänge
  for (const d of z.durchgaenge) inhalt.append(durchgangKarte(d));

  // Über Kreuz bewerten
  for (const k of z.kreuz) inhalt.append(kreuzKarte(k));

  if (z.kannRunde2) {
    const tausch = z.gruppe.bewertung === "eigen" && z.gruppe.zweitesGeraet;
    inhalt.append(el("div", { class: "karte runde2-karte" },
      el("h2", {}, "Runde 2: Schlagen Sie Ihren Grundprompt"),
      el("p", {}, "Jetzt geht es nicht mehr um einen einzelnen Tipp, sondern um «so gut wie möglich»: Nehmen Sie Ihren Grundprompt aus Runde 1 und verbessern Sie ihn mit Kontext und einem Beispiel. Sie dürfen frei umschreiben."),
      el("p", {}, tausch
        ? "Rollen tauschen: Das Gerät «Bewerten» baut den besseren Prompt, das Gerät «Bauen» bewertet blind."
        : "Sie bauen wieder auf diesem Gerät; bewertet wird wie in Runde 1."),
      el("button", { type: "button", onclick: async (ev) => {
        ev.target.disabled = true;
        const r = await api("/api/gruppe/runde2", { method: "POST", headers: kopf() });
        if (!r.ok) alert(fehlerText(r.data));
        await laden();
      } }, "Runde 2 beginnen")));
  }

  if (z.kannKarte || z.karte) inhalt.append(kartenForm());

  for (const [id, wert] of behalten) {
    const t = document.getElementById(id);
    if (t && t.value !== wert) {
      t.value = wert;
      t.dispatchEvent(new Event("input"));
    }
  }
}

function tippKarte() {
  const z = zustand;
  if (!z.tipp || !z.aufgabe) {
    return el("div", { class: "karte" }, el("h2", {}, "Ihr Tipp und Ihre Aufgabe"),
      el("p", {}, "Die Lehrperson teilt Ihnen gleich einen Tipp und eine Aufgabe zu. Die Seite lädt von selbst neu."));
  }
  const bewerter = z.gruppe.bewertung === "kreuz" ? `die Gruppe ${z.gruppe.bewertetVon} (über Kreuz)`
    : z.gruppe.bewertung === "selbst" ? "Sie selbst (nicht blind, die Lehrperson hat das so eingestellt)"
    : "das Gerät «Bewerten» Ihrer Gruppe";
  return el("div", { class: "karte tipp-karte" },
    el("p", { class: "klein" }, "Ihr Tipp"),
    el("h2", {}, z.tipp.name),
    el("p", {}, z.tipp.kurz),
    z.rolle === "bauen" || z.durchgaenge.some((d) => d.ichBaue) ? el("p", { class: "klein" }, z.tipp.anleitung) : null,
    el("h3", {}, "Ihre Aufgabe"),
    aufgabeAnsicht(z.aufgabe),
    el("p", { class: "klein" }, `Bewerten wird ${bewerter}. Das Modell antwortet je ${z.durchlaeufe}× ohne und mit Tipp.`));
}

function fortschritt(d) {
  const p = d.fortschritt;
  const anteil = p.total ? Math.round((p.fertig / p.total) * 100) : 0;
  return el("div", { "data-fortschritt": d.id },
    el("div", { class: "fortschritt", role: "progressbar", "aria-valuenow": anteil, "aria-valuemin": 0, "aria-valuemax": 100 },
      el("span", { style: `width:${anteil}%` })),
    el("p", { class: "klein" }, `${p.fertig} von ${p.total} Antworten da${p.fehler ? ` (${p.fehler} mit Fehler, sie zählen nicht)` : ""}.`));
}

function durchgangKarte(d) {
  const z = zustand;
  const besser = d.art === "besser";
  const titel = besser ? "Runde 2: Schlagen Sie Ihren Grundprompt"
    : z.durchgaenge.filter((x) => x.art !== "besser").length > 1 ? `Runde 1: Tipp testen (Durchgang ${d.nr})` : "Runde 1: Tipp testen";
  const box = el("div", { class: `karte${besser ? " runde2-karte" : ""}` },
    el("div", { class: "zeile weit" }, el("h2", {}, titel), el("span", { class: "badge" }, STATUS[d.status])));

  if (d.ichBaue && d.status === "bauen") {
    box.append(besser ? besserEditor(d) : bauEditor(d));
  } else if (d.status === "bauen") {
    box.append(el("p", {}, d.ichBewerte
      ? besser
        ? "Das andere Gerät verbessert gerade den Grundprompt. Danach bewerten Sie blind: Grundprompt und verbesserter Prompt laufen je mehrmals neu und werden gemischt. Lesen Sie die Kriterien nochmals genau."
        : "Das andere Gerät schreibt gerade die Prompts. Bereiten Sie sich vor: Lesen Sie die Kriterien oben genau. Was verdient 3 Punkte, was 0?"
      : "Das Bau-Gerät schreibt gerade die Prompts."));
    if (d.ichBewerte && z.aufgabe?.bewertenHinweis) box.append(el("div", { class: "hinweis" }, z.aufgabe.bewertenHinweis));
  }

  if (d.status === "laeuft" || d.status === "bewerten") {
    if (d.ichBewerte) {
      box.append(bewertenBereich(d.id, z.aufgabe));
    } else {
      box.append(fortschritt(d));
      box.append(el("p", {}, d.status === "laeuft"
        ? "Die Antworten kommen. Sie sehen sie erst nach der Bewertung, damit Sie nichts verraten können."
        : "Jetzt wird blind bewertet. Das Ergebnis erscheint hier, sobald die Bewertung abgeschickt ist."));
    }
  }

  if (d.status === "fertig" && d.ergebnis) {
    box.append(ergebnisAnsicht(d.ergebnis, z.aufgabe, { korrigieren: d.ichBewerte ? korrektur(d.id) : null }));
    if (d.kannMehr) {
      box.append(el("div", { class: "knopf-zeile" }, el("button", { type: "button", class: "zweit", onclick: async (ev) => {
        if (!confirm(`Noch je ${z.durchlaeufe}× ohne und mit Tipp laufen lassen? Die neuen Antworten werden wieder blind bewertet.`)) return;
        ev.target.disabled = true;
        const r = await api(`/api/durchgang/${d.id}/mehr`, { method: "POST", headers: kopf() });
        if (!r.ok) alert(fehlerText(r.data));
        await laden();
      } }, `Mehr Durchläufe (+${z.durchlaeufe} je Variante)`)));
    }
  }
  return box;
}

function korrektur(rid) {
  return async (platz, punkte) => {
    const r = await api(`/api/bewerten/${rid}/korrektur`, { method: "POST", headers: kopf(), body: { platz, punkte } });
    if (!r.ok) return alert(fehlerText(r.data));
    form = "";
    await laden();
  };
}

// ---------- Bauen ----------

function bauEditor(d) {
  const z = zustand;
  const t = z.tipp;
  const box = el("div", { class: "stapel" });
  if (!t || !z.aufgabe) {
    box.append(el("p", {}, "Sobald die Lehrperson zugeteilt hat, können Sie hier die Prompts schreiben."));
    return box;
  }
  const grund = el("textarea", { id: `grund-${d.id}`, class: "prompt-feld", rows: 8, maxlength: z.maxPrompt + 200 });
  const variante = el("textarea", { id: `var-${d.id}`, class: "prompt-feld", rows: 8, maxlength: z.maxPrompt + 200 });
  grund.value = d.bauen.grundprompt;
  variante.value = d.bauen.variante;
  const zGrund = el("span");
  const zVar = el("span");
  zeichenZaehler(grund, z.maxPrompt, zGrund);
  zeichenZaehler(variante, z.maxPrompt, zVar);
  const diffBox = el("div");
  const warnBox = el("div", { "aria-live": "polite" });
  const fehlerBox = el("p", { class: "fehler", role: "alert", hidden: true });

  const aktualisieren = () => {
    diffBox.replaceChildren();
    warnBox.replaceChildren();
    if (grund.value.trim() && variante.value.trim()) {
      diffBox.append(el("p", { class: "legende" }, "Was sich gegenüber dem Grundprompt ändert: ", el("ins", {}, "neu"), " ", el("del", {}, "gestrichen")),
        diffAnsicht(grund.value, variante.value));
      const p = pruefeAenderung(grund.value, variante.value, t.aenderung);
      for (const w of p.warnungen) warnBox.append(el("div", { class: "hinweis warn-box" }, "⚠ ", w));
      if (!p.warnungen.length && t.aenderung !== "ki") warnBox.append(el("p", { class: "klein gut" }, "✓ Nur der Tipp ist dazugekommen."));
    }
  };

  let timer = null;
  const speichern = () => {
    clearTimeout(timer);
    timer = setTimeout(() => api(`/api/durchgang/${d.id}/entwurf`, {
      method: "POST", headers: kopf(), body: { grundprompt: grund.value, variante: variante.value },
    }), 800);
  };
  for (const f of [grund, variante]) f.addEventListener("input", () => { aktualisieren(); speichern(); });

  const grundKnoepfe = el("div", { class: "knopf-zeile" },
    el("button", { type: "button", class: "zweit", title: "Fügt einen kurzen Prompt ein, wie man ihn im Alltag schreibt", onclick: () => einfuegen(grund, z.aufgabe.alltag ?? z.aufgabe.text) }, "Alltags-Prompt einfügen"));
  const varKnoepfe = el("div", { class: "knopf-zeile" });
  if (t.aenderung !== "ki") {
    varKnoepfe.append(el("button", { type: "button", class: "zweit", onclick: () => {
      if (variante.value.trim() && !confirm("Das Feld «Mit Tipp» wird überschrieben. Weiter?")) return;
      variante.value = grund.value;
      variante.dispatchEvent(new Event("input"));
    } }, "Grundprompt übernehmen"));
    if (t.beispiel) {
      varKnoepfe.append(el("button", { type: "button", class: "zweit", title: "Fügt den Beispielsatz dort ein, wo der Cursor steht", onclick: () => einfuegen(variante, t.beispiel) }, "Tipp-Satz einfügen"));
    }
  }

  const spalten = el("div", { class: "zwei" },
    el("div", { class: "feld" },
      el("label", { for: grund.id }, "1. Grundprompt (ohne Tipp)"),
      el("p", { class: "klein" }, z.aufgabe.grundpromptHinweis),
      grund, el("div", { class: "feld-fuss" }, el("span", {}, "Keine persönlichen Daten."), zGrund), grundKnoepfe),
    el("div", { class: "feld" },
      el("label", { for: variante.id }, "2. Mit Tipp"),
      el("p", { class: "klein" }, t.aenderung === "ki"
        ? "Hier steht der Vorschlag der KI, sobald Sie ihn übernehmen."
        : "Grundprompt übernehmen, dann nur den Tipp dazuschreiben."),
      variante, el("div", { class: "feld-fuss" }, el("span", {}), zVar), varKnoepfe));
  box.append(spalten);

  if (t.aenderung === "ki") box.append(kiBereich(d, grund, variante));

  const start = el("button", { type: "button" }, `Experiment starten: je ${z.durchlaeufe}× ohne und mit Tipp`);
  start.addEventListener("click", async () => {
    fehlerBox.hidden = true;
    if (!grund.value.trim() || !variante.value.trim()) {
      fehlerBox.textContent = "Beide Felder müssen ausgefüllt sein.";
      fehlerBox.hidden = false;
      return;
    }
    const p = pruefeAenderung(grund.value, variante.value, t.aenderung);
    if (p.warnungen.length && !confirm(`Achtung: ${p.warnungen.join(" ")}\n\nTrotzdem starten?`)) return;
    if (!confirm("Nach dem Start lassen sich die Prompts nicht mehr ändern. Starten?")) return;
    start.disabled = true;
    clearTimeout(timer);
    const r = await api(`/api/durchgang/${d.id}/start`, {
      method: "POST", headers: kopf(), body: { grundprompt: grund.value, variante: variante.value },
    });
    if (!r.ok) {
      start.disabled = false;
      fehlerBox.textContent = fehlerText(r.data);
      fehlerBox.hidden = false;
      return;
    }
    await laden();
  });

  box.append(diffBox, warnBox, el("div", { class: "knopf-zeile" }, start), fehlerBox,
    el("p", { class: "klein" }, "Die App schickt beide Prompts je mehrmals als neue, unabhängige Gespräche (gleiches Modell, gleiche Einstellungen). Sie sehen die Antworten erst nach der blinden Bewertung."));
  aktualisieren();
  return box;
}

/** Text dort einfügen, wo der Cursor steht. */
function einfuegen(feld, text) {
  const start = feld.selectionStart ?? feld.value.length;
  const ende = feld.selectionEnd ?? start;
  const vor = feld.value.slice(0, start);
  const sep = vor && !/\s$/.test(vor) ? " " : "";
  feld.setRangeText(sep + text, start, ende, "end");
  feld.dispatchEvent(new Event("input"));
  feld.focus();
}

/** Runde 2: Grundprompt aus Runde 1 (fest) und der verbesserte Prompt (frei). */
function besserEditor(d) {
  const z = zustand;
  const box = el("div", { class: "stapel" });
  const grundText = d.bauen.grundprompt;
  const variante = el("textarea", { id: `var-${d.id}`, class: "prompt-feld", rows: 10, maxlength: z.maxPrompt + 200 });
  variante.value = d.bauen.variante || grundText;
  const zVar = el("span");
  zeichenZaehler(variante, z.maxPrompt, zVar);
  const diffBox = el("div");
  const warnBox = el("div", { "aria-live": "polite" });
  const fehlerBox = el("p", { class: "fehler", role: "alert", hidden: true });
  const mittel = new Set(d.bauen.mittel ?? []);
  const haken = [["kontext", "Kontext (für wen, wofür, Format, Länge)"], ["beispiel", "Beispiel"], ["anderes", "anderes"]].map(([key, text]) => {
    const cb = el("input", { type: "checkbox", id: `mittel-${key}-${d.id}`, value: key });
    cb.checked = mittel.has(key);
    cb.addEventListener("change", () => {
      if (cb.checked) mittel.add(key);
      else mittel.delete(key);
      speichern();
    });
    return el("label", { class: "haken", for: cb.id }, cb, ` ${text}`);
  });

  const aktualisieren = () => {
    diffBox.replaceChildren();
    warnBox.replaceChildren();
    if (variante.value.trim()) {
      diffBox.append(el("p", { class: "legende" }, "Was sich gegenüber dem Grundprompt ändert: ", el("ins", {}, "neu"), " ", el("del", {}, "gestrichen")),
        diffAnsicht(grundText, variante.value));
      const p = pruefeAenderung(grundText, variante.value, "besser");
      for (const w of p.warnungen) warnBox.append(el("div", { class: "hinweis warn-box" }, "⚠ ", w));
    }
  };
  let timer = null;
  const speichern = () => {
    clearTimeout(timer);
    timer = setTimeout(() => api(`/api/durchgang/${d.id}/entwurf`, {
      method: "POST", headers: kopf(), body: { variante: variante.value, mittel: [...mittel] },
    }), 800);
  };
  variante.addEventListener("input", () => { aktualisieren(); speichern(); });

  const b = z.aufgabe?.besser ?? {};
  box.append(
    el("div", { class: "hinweis" },
      el("strong", {}, "Erlaubt und sinnvoll: "), "Alles, was dem Modell fehlt. Bewährt haben sich zwei Dinge:",
      el("ul", {},
        el("li", {}, el("strong", {}, "Kontext: "), "für wen, wofür, in welchem Format, wie lang. Zum Beispiel: ", el("em", {}, b.kontext ?? "")),
        el("li", {}, el("strong", {}, "Beispiel: "), "zeigen, wie die Antwort aussehen soll (am besten zu einem anderen Thema). Zum Beispiel: ", el("em", {}, b.beispiel ?? ""))),
      "Die Bewertung ist dieselbe wie in Runde 1. Keine echten Namen und keine persönlichen Daten."),
    el("div", { class: "feld" },
      el("label", {}, "1. Grundprompt aus Runde 1 (bleibt gleich)"),
      el("div", { class: "vorschau" }, grundText)),
    el("div", { class: "feld" },
      el("label", { for: variante.id }, "2. Verbesserter Prompt"),
      el("p", { class: "klein" }, "Sie dürfen frei umschreiben. Ziel: so gut wie möglich nach den Kriterien."),
      variante, el("div", { class: "feld-fuss" }, el("span", {}), zVar),
      el("div", { class: "knopf-zeile" },
        b.kontext ? el("button", { type: "button", class: "zweit", onclick: () => einfuegen(variante, b.kontext) }, "Kontext-Beispiel einfügen") : null,
        b.beispiel ? el("button", { type: "button", class: "zweit", onclick: () => einfuegen(variante, b.beispiel) }, "Beispiel-Muster einfügen") : null)),
    el("fieldset", { class: "feld haken-liste" }, el("legend", {}, "Was haben Sie verwendet? (kommt auf die Karte)"), haken),
  );

  const start = el("button", { type: "button" }, `Runde 2 starten: je ${z.durchlaeufe}× Grundprompt und verbessert`);
  start.addEventListener("click", async () => {
    fehlerBox.hidden = true;
    const p = pruefeAenderung(grundText, variante.value, "besser");
    if (!variante.value.trim() || p.warnungen.length) {
      fehlerBox.textContent = p.warnungen[0] ?? "Schreiben Sie zuerst den verbesserten Prompt.";
      fehlerBox.hidden = false;
      return;
    }
    if (!confirm("Nach dem Start lässt sich der Prompt nicht mehr ändern. Starten?")) return;
    start.disabled = true;
    clearTimeout(timer);
    const r = await api(`/api/durchgang/${d.id}/start`, {
      method: "POST", headers: kopf(), body: { variante: variante.value, mittel: [...mittel] },
    });
    if (!r.ok) {
      start.disabled = false;
      fehlerBox.textContent = fehlerText(r.data);
      fehlerBox.hidden = false;
      return;
    }
    await laden();
  });
  box.append(diffBox, warnBox, el("div", { class: "knopf-zeile" }, start), fehlerBox,
    el("p", { class: "klein" }, "Beide Prompts laufen neu (frische Antworten), damit die Bewertung blind bleibt."));
  aktualisieren();
  return box;
}

function kiBereich(d, grund, variante) {
  const box = el("div", { class: "karte" });
  const ausgabe = el("div");
  const knopf = el("button", { type: "button" }, "KI verbessern lassen");
  const info = el("p", { class: "klein" }, `Das Modell bekommt: «Verbessere den folgenden Prompt …» und Ihren Grundprompt. Noch ${d.bauen.kiUebrig} Versuche.`);
  const zeigeVorschlag = (text) => {
    ausgabe.replaceChildren(
      el("p", {}, el("strong", {}, "Vorschlag der KI"), " (grün = neu gegenüber Ihrem Grundprompt):"),
      diffAnsicht(grund.value, text),
      el("div", { class: "knopf-zeile" }, el("button", { type: "button", onclick: () => {
        variante.value = text;
        variante.dispatchEvent(new Event("input"));
      } }, "Als «Mit Tipp» übernehmen")),
    );
  };
  knopf.addEventListener("click", async () => {
    if (!grund.value.trim()) return alert("Schreiben Sie zuerst den Grundprompt.");
    knopf.disabled = true;
    ausgabe.replaceChildren(el("p", {}, "Die KI schreibt einen besseren Prompt …"));
    const r = await api(`/api/durchgang/${d.id}/ki`, { method: "POST", headers: kopf(), body: { grundprompt: grund.value } });
    knopf.disabled = false;
    if (!r.ok) {
      ausgabe.replaceChildren(el("p", { class: "fehler" }, r.data.error === "ki-abstand" ? `Bitte noch ${r.data.sekunden} s warten.` : fehlerText(r.data)));
      return;
    }
    info.textContent = `Noch ${r.data.uebrig} Versuche.`;
    if (r.data.uebrig <= 0) knopf.disabled = true;
    zeigeVorschlag(r.data.text);
    if (r.data.zuLang) ausgabe.append(el("p", { class: "fehler" }, "Der Vorschlag ist länger als erlaubt. Kürzen Sie ihn nach dem Übernehmen."));
  });
  if (d.bauen.kiUebrig <= 0) knopf.disabled = true;
  const letzter = d.bauen.ki.at(-1);
  if (letzter) setTimeout(() => zeigeVorschlag(letzter.text));
  box.append(el("h3", {}, "Tipp «KI schreibt den Prompt»"), info, knopf, ausgabe);
  return box;
}

// ---------- Bewerten (blind) ----------

function bewertenBereich(rid, aufgabeFallback) {
  const box = el("div", { class: "stapel" });
  let geladen = false;
  let anzahl = -1;

  const lade = async () => {
    const r = await api(`/api/bewerten/${rid}`, { headers: kopf() });
    if (!r.ok) return;
    const b = r.data;
    const a = b.aufgabe ?? aufgabeFallback;
    if (b.status === "laeuft") {
      box.replaceChildren(
        el("div", { class: "fortschritt" }, el("span", { style: `width:${Math.round((b.fertig / Math.max(1, b.fertig + b.offen)) * 100)}%` })),
        el("p", {}, `Das Modell antwortet: ${b.fertig} von ${b.fertig + b.offen} Antworten da. Danach bewerten Sie hier.`),
        a?.bewertenHinweis ? el("div", { class: "hinweis" }, a.bewertenHinweis) : "",
      );
      return;
    }
    if (b.status !== "bewerten") {
      stop();
      offeneBewertungen.delete(rid);
      await laden();
      return;
    }
    // Neu zeichnen nur, wenn neue Antworten dazugekommen sind (sonst gehen Klicks verloren).
    if (geladen && b.antworten.length === anzahl) return;
    geladen = true;
    anzahl = b.antworten.length;
    zeichneBewertung(box, rid, b, a);
  };
  const stop = regelmaessig(lade, 2500);
  offeneBewertungen.set(rid, stop);
  return box;
}

function zeichneBewertung(box, rid, b, a) {
  const stand = new Map(b.antworten.map((x) => [x.platz, x.punkte ?? {}]));
  const zuBewerten = b.antworten.filter((x) => !x.abgelehnt);
  const komplett = (p) => a.kriterien.every((k) => Number.isInteger(p?.[k.key]));
  const zaehler = el("p", { class: "klein", "aria-live": "polite" });
  const abschicken = el("button", { type: "button" }, "Bewertung abschicken");
  const fehlerBox = el("p", { class: "fehler", role: "alert", hidden: true });
  const update = () => {
    const n = zuBewerten.filter((x) => komplett(stand.get(x.platz))).length;
    zaehler.textContent = `${n} von ${zuBewerten.length} Antworten bewertet.`;
    abschicken.disabled = n < zuBewerten.length;
  };

  const karten = b.antworten.map((x) => {
    const karte = el("article", { class: "antwort" },
      el("div", { class: "antwort-kopf" }, el("strong", {}, `Antwort ${x.platz}`), el("span", { class: "ki-marke" }, "KI-Antwort")),
      x.abgelehnt ? el("p", { class: "fehler" }, "Das Modell hat diese Anfrage abgelehnt. Sie zählt mit 0 Punkten.") : markdown(x.text),
      x.abgeschnitten ? el("p", { class: "klein" }, "An der Längengrenze abgeschnitten.") : null,
      hinweisListe(x.hinweise));
    if (!x.abgelehnt) {
      karte.append(skala(a, x.punkte, async (punkte, key) => {
        stand.set(x.platz, punkte);
        update();
        const r = await api(`/api/bewerten/${rid}`, { method: "POST", headers: kopf(), body: { platz: x.platz, punkte: { [key]: punkte[key] } } });
        if (!r.ok) {
          fehlerBox.textContent = fehlerText(r.data);
          fehlerBox.hidden = false;
        }
      }));
    }
    return karte;
  });

  abschicken.addEventListener("click", async () => {
    abschicken.disabled = true;
    const r = await api(`/api/bewerten/${rid}/abschicken`, { method: "POST", headers: kopf() });
    if (!r.ok) {
      fehlerBox.textContent = fehlerText(r.data);
      fehlerBox.hidden = false;
      update();
      return;
    }
    form = "";
    await laden();
  });

  box.replaceChildren(
    el("div", { class: "hinweis" },
      el("strong", {}, `Blind bewerten${b.selbst ? "" : ""}: `),
      b.selbst
        ? "Sie bewerten die Antworten Ihrer eigenen Gruppe. Die Reihenfolge ist gemischt."
        : `Hier stehen ${b.antworten.length} Antworten in zufälliger Reihenfolge. Sie wissen nicht, welche ${b.runde === 2 ? "vom verbesserten Prompt stammen" : "mit Tipp entstanden sind"}. Bewerten Sie jede Antwort nach den Kriterien (Fahren Sie mit der Maus über eine Zahl, um die Beschreibung zu sehen).`,
      b.gruppe !== zustand.gruppe.name ? el("span", {}, ` Sie bewerten für die Gruppe ${b.gruppe}.`) : null),
    el("details", { class: "verlauf-box" }, el("summary", {}, "Aufgabe und Kriterien"), aufgabeAnsicht(a)),
    // replaceChildren schreibt null als Text «null»: darum "".
    b.fehler ? el("p", { class: "klein" }, `${b.fehler} Antwort(en) hatten einen Fehler und fehlen.`) : "",
    el("div", { class: "antworten" }, karten),
    zaehler, el("div", { class: "knopf-zeile" }, abschicken), fehlerBox,
  );
  update();
}

function kreuzKarte(k) {
  const box = el("div", { class: "karte" }, el("h2", {}, `Über Kreuz: ${k.durchgang?.art === "besser" ? "Runde 2 " : ""}bewerten für die Gruppe ${k.gruppe}`));
  if (!k.durchgang || k.durchgang.status === "bauen") {
    box.append(el("p", {}, `Die Gruppe ${k.gruppe} schreibt noch ihre Prompts. Bereiten Sie sich vor:`), aufgabeAnsicht(k.aufgabe));
  } else if (k.durchgang.status === "fertig") {
    box.append(el("p", {}, "Bewertung abgeschickt. Das Ergebnis:"), k.ergebnis && k.aufgabe
      ? ergebnisAnsicht(k.ergebnis, k.aufgabe, { korrigieren: korrektur(k.durchgang.id) }) : "");
  } else {
    box.append(bewertenBereich(k.durchgang.id, k.aufgabe));
  }
  return box;
}

// ---------- Karte ----------

function kartenForm() {
  const z = zustand;
  const box = el("div", { class: "karte" }, el("h2", {}, "Aufgabe 3: Ihre Karte fürs Poster"));
  if (!z.kannKarte) {
    box.append(el("p", {}, "Ihre Karte:"), kartenVorschau(z.karte.urteil, z.karte.beleg, z.karte.soGehts, z.karte.besserBeispiel));
    if (z.karte.verschoben) box.append(el("p", { class: "klein" }, "Die Lehrperson hat die Karte nach der Diskussion in eine andere Spalte geschoben."));
    return box;
  }
  let urteil = z.karte?.urteil ?? z.gesamt.vorschlag?.urteil ?? null;
  const beleg = el("textarea", { id: "karte-beleg", rows: 2, maxlength: 150 });
  beleg.value = z.karte?.beleg ?? z.gesamt.beleg ?? "";
  const soGehts = el("textarea", { id: "karte-so", rows: 3, maxlength: 150, placeholder: z.tipp?.soGehts ?? "" });
  soGehts.value = z.karte?.soGehts ?? "";
  const r2 = z.gesamt.runde2;
  const besserBeispiel = el("textarea", { id: "karte-besser", rows: 3, maxlength: 150 });
  besserBeispiel.value = z.karte?.besserBeispiel || r2?.beispielVorschlag || "";
  const zb = el("span");
  const zs = el("span");
  const zbb = el("span");
  zeichenZaehler(beleg, 150, zb);
  zeichenZaehler(soGehts, 150, zs);
  zeichenZaehler(besserBeispiel, 150, zbb);
  const vorschau = el("div");
  const status = el("p", { class: "klein", role: "status" }, kartenMeldung);
  const knoepfe = Object.entries(URTEILE).map(([key, name]) =>
    el("button", { type: "button", "data-u": key, "aria-pressed": String(urteil === key) }, name));
  const neuZeichnen = () => vorschau.replaceChildren(kartenVorschau(urteil, beleg.value, soGehts.value || z.tipp?.soGehts, r2 ? besserBeispiel.value : ""));
  for (const b of knoepfe) {
    b.addEventListener("click", () => {
      urteil = b.dataset.u;
      for (const x of knoepfe) x.setAttribute("aria-pressed", String(x === b));
      neuZeichnen();
    });
  }
  beleg.addEventListener("input", neuZeichnen);
  soGehts.addEventListener("input", neuZeichnen);
  besserBeispiel.addEventListener("input", neuZeichnen);
  const speichern = el("button", { type: "button" }, "Karte speichern");
  speichern.addEventListener("click", async () => {
    if (!urteil) {
      status.textContent = "Bitte ein Urteil wählen.";
      return;
    }
    const r = await api("/api/gruppe/karte", { method: "POST", headers: kopf(), body: { urteil, beleg: beleg.value, soGehts: soGehts.value, besserBeispiel: r2 ? besserBeispiel.value : "" } });
    kartenMeldung = r.ok ? "Gespeichert. Die Karte erscheint auf dem Poster." : "";
    status.textContent = r.ok ? kartenMeldung : fehlerText(r.data);
  });
  box.append(...[
    el("p", { class: "klein" }, `Tipp: ${z.tipp?.name ?? ""}`),
    z.gesamt.vorschlag ? el("p", { class: "klein" }, `Vorschlag der App: ${URTEILE[z.gesamt.vorschlag.urteil]}. Sie entscheiden.`) : null,
    z.gesamt.vorschlag?.decke ? el("p", { class: "klein" }, "«Nicht messbar» heisst: Ihr Test konnte keinen Unterschied zeigen, weil beide Varianten fast gleich viele Punkte hatten (Decke).") : null,
    el("div", { class: "feld" }, el("label", {}, "Unser Urteil"), el("div", { class: "urteil-wahl", role: "group", "aria-label": "Urteil" }, knoepfe)),
    el("div", { class: "feld" }, el("label", { for: "karte-beleg" }, "Unser Beleg"), el("p", { class: "klein" }, "Aus Ihren Zahlen vorausgefüllt. Sie dürfen ihn anpassen."), beleg, el("div", { class: "feld-fuss" }, el("span"), zb)),
    el("div", { class: "feld" }, el("label", { for: "karte-so" }, "So geht's (ein kurzer Beispiel-Prompt)"), soGehts, el("div", { class: "feld-fuss" }, el("span", {}, "Keine echten Namen. Die Karte hängt nachher im Schulzimmer."), zs)),
    r2 ? el("div", { class: "feld" },
      el("label", { for: "karte-besser" }, "Und so ging's besser (aus Runde 2)"),
      el("p", { class: "klein" }, `Kommt automatisch auf die Karte: «${r2.zeile}». Dazu ein kurzes Stück aus Ihrem verbesserten Prompt (vorausgefüllt, Sie dürfen es kürzen oder ändern).`),
      besserBeispiel, el("div", { class: "feld-fuss" }, el("span"), zbb)) : null,
    el("p", { class: "klein" }, "Vorschau:"), vorschau,
    el("div", { class: "knopf-zeile" }, speichern), status,
  ].filter(Boolean)); // append() schreibt null sonst als Text
  neuZeichnen();
  return box;
}

function kartenVorschau(urteil, beleg, soGehts, besserBeispiel = "") {
  const z = zustand;
  const r2 = z.gesamt.runde2;
  return el("div", { class: "poster", style: "max-width:360px" },
    urteil ? el("div", { class: `poster-kopf ${urteil}` }, URTEILE[urteil]) : null,
    el("div", { class: `pkarte ${urteil ?? "egal"}` },
      el("div", { class: "t" }, z.tipp?.name ?? ""),
      urteil ? el("div", { class: "u" }, urteilMitAufgabe(urteil, z.aufgabe?.bei)) : null,
      el("div", { class: "s" }, `«${soGehts ?? ""}»`),
      el("div", { class: "b" }, beleg),
      r2 ? el("div", { class: "besser" }, el("strong", {}, "Und so ging's besser: "), r2.zeile,
        besserBeispiel ? el("span", { class: "s" }, ` «${besserBeispiel}»`) : null) : null));
}

// ---------- Start ----------

if (!gruppe) {
  const code = location.hash.slice(1);
  if (code) location.href = `/?beitreten=${encodeURIComponent(code)}`;
  else zeige("ansicht-keine");
} else {
  regelmaessig(laden, 3000);
}
