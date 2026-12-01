// Startseite der SuS: Klassencode, Aufgabe 1 (Zufall), Gruppe gründen oder beitreten.

import { $, el, api, zeige, speicher, regelmaessig, markdown, fehlerText, zeichenZaehler } from "./gemeinsam.js";

const PHASEN_INFO = {
  zufall: "Aufgabe 1: Zu zweit sehen Sie, dass dieselbe Eingabe jedes Mal eine andere Antwort gibt.",
  experiment: "Aufgabe 2, Runde 1: In der Gruppe testen Sie einen Prompt-Tipp fair.",
  runde2: "Aufgabe 2, Runde 2: Schlagen Sie Ihren Grundprompt. Weiter auf Ihrer Gruppen-Seite.",
  karten: "Aufgabe 3: Gestalten Sie auf der Gruppen-Seite Ihre Karte fürs Poster.",
  poster: "Das Poster ist auf dem Beamer.",
};

let klassencode = speicher.get("klassencode");
let sitzung = null;
let maxPrompt = 2000;
let stopZufall = null;

const kopf = () => ({ "x-klassencode": klassencode ?? "" });
const fehler = (node, data) => {
  node.textContent = typeof data === "string" ? data : fehlerText(data);
  node.hidden = false;
};

// ---------- Start ----------

$("#form-code").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const code = $("#eingabe-code").value.trim();
  const r = await api("/api/login", { method: "POST", body: { code } });
  if (!r.ok) return fehler($("#code-fehler"), r.data);
  klassencode = code;
  speicher.set("klassencode", code);
  $("#code-fehler").hidden = true;
  await laden();
});

$("#btn-abmelden").addEventListener("click", () => {
  speicher.set("klassencode", null);
  klassencode = null;
  zeige("ansicht-start");
});

// ---------- Lobby ----------

async function laden() {
  if (!klassencode) return zeige("ansicht-start");
  const r = await api("/api/sitzung", { headers: kopf() });
  if (r.status === 401) {
    speicher.set("klassencode", null);
    klassencode = null;
    return zeige("ansicht-start");
  }
  if (!r.ok) return;
  const neu = !sitzung;
  sitzung = r.data.sitzung;
  maxPrompt = r.data.maxPrompt ?? 2000;
  zeige("ansicht-lobby");
  $("#lobby-titel").textContent = `Klasse ${r.data.klasse}`;
  if (!sitzung) {
    $("#lobby-modell").textContent = "";
    $("#lobby-info").textContent = "Für Ihre Klasse ist gerade keine Sitzung offen. Warten Sie, bis die Lehrperson sie eröffnet. Die Seite lädt von selbst neu.";
    for (const id of ["zufall-karte", "gruppe-karte", "poster-karte"]) $(`#${id}`).hidden = true;
    return;
  }
  $("#lobby-modell").textContent = `Modell: ${sitzung.modell.name}`;
  $("#lobby-info").textContent = PHASEN_INFO[sitzung.phase] ?? "";
  const zufallOffen = ["zufall", "experiment", "runde2", "karten"].includes(sitzung.phase);
  $("#zufall-karte").hidden = !zufallOffen;
  $("#poster-karte").hidden = sitzung.phase !== "poster";
  if (neu) vorschlaegeZeigen(r.data.vorschlaege ?? []);
  gruppeZeigen();
  // In der Experiment-Phase steht die Gruppe oben.
  if (sitzung.phase !== "zufall") $("#zufall-karte").before($("#gruppe-karte"));
}

function vorschlaegeZeigen(liste) {
  const box = $("#zufall-vorschlaege");
  box.replaceChildren(
    ...liste.map((v) => el("button", { type: "button", onclick: () => {
      $("#zufall-prompt").value = v;
      $("#zufall-prompt").dispatchEvent(new Event("input"));
    } }, v)),
  );
}

function gruppeZeigen() {
  const g = speicher.get("gruppe");
  const darfGruenden = ["zufall", "experiment"].includes(sitzung.phase);
  $("#gruppe-karte").hidden = sitzung.phase === "poster" && !g;
  $("#nav-gruppe").hidden = !g;
  if (g) {
    $("#gruppe-vorhanden").hidden = false;
    $("#gruppe-neu").hidden = true;
    $("#gruppe-gesperrt-phase").hidden = true;
    $("#gruppe-name").textContent = g.name;
    $("#gruppe-rolle").textContent = g.rolle === "bauen" ? "Gerät «Bauen»" : "Gerät «Bewerten»";
  } else {
    $("#gruppe-vorhanden").hidden = true;
    $("#gruppe-neu").hidden = !darfGruenden;
    $("#gruppe-gesperrt-phase").hidden = darfGruenden;
  }
}

$("#btn-gruppe-vergessen").addEventListener("click", () => {
  if (!confirm("Dieses Gerät verlässt die Gruppe. Zurück kommen Sie nur, wenn die Lehrperson das Gerät freigibt. Wirklich?")) return;
  speicher.set("gruppe", null);
  gruppeZeigen();
});

async function gruppeSpeichern(data) {
  speicher.set("gruppe", { code: data.code, schluessel: data.schluessel, rolle: data.rolle, name: data.name });
  location.href = "/gruppe";
}

$("#form-gruenden").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const r = await api("/api/gruppe", { method: "POST", headers: kopf(), body: { name: $("#gruppe-name-eingabe").value } });
  if (!r.ok) return fehler($("#gruppe-fehler"), r.data);
  await gruppeSpeichern(r.data);
});

$("#form-beitreten").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const r = await api("/api/gruppe/beitreten", { method: "POST", headers: kopf(), body: { code: $("#gruppe-code-eingabe").value } });
  if (!r.ok) return fehler($("#gruppe-fehler"), r.data);
  await gruppeSpeichern(r.data);
});

// ---------- Aufgabe 1: Zufall ----------

zeichenZaehler($("#zufall-prompt"), 2000, $("#zufall-zaehler"));

$("#form-zufall").addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const prompt = $("#zufall-prompt").value.trim();
  $("#zufall-fehler").hidden = true;
  if (!prompt) return;
  if (prompt.length > maxPrompt) return fehler($("#zufall-fehler"), { error: "zu-lang" });
  $("#btn-zufall").disabled = true;
  const r = await api("/api/zufall", { method: "POST", headers: kopf(), body: { prompt } });
  if (!r.ok) {
    $("#btn-zufall").disabled = false;
    return fehler($("#zufall-fehler"), r.data);
  }
  stopZufall?.();
  stopZufall = regelmaessig(async () => {
    const z = await api(`/api/zufall/${r.data.id}`, { headers: kopf() });
    if (!z.ok) return;
    zufallZeigen(z.data);
    if (z.data.antworten.every((a) => a.status !== "wartet")) {
      stopZufall?.();
      $("#btn-zufall").disabled = false;
    }
  }, 1500);
});

function zufallZeigen(z) {
  const karten = z.antworten.map((a) =>
    el("article", { class: `antwort${a.status === "wartet" ? " warte" : ""}` },
      el("div", { class: "antwort-kopf" }, el("strong", {}, `Antwort ${a.nr}`), el("span", { class: "ki-marke" }, "KI-Antwort (Claude)")),
      a.status === "wartet" ? el("p", {}, "Das Modell schreibt …")
        : a.status === "fertig" ? markdown(a.text)
        : el("p", { class: "fehler" }, a.status === "abgelehnt" ? "Das Modell hat diese Anfrage abgelehnt." : "Fehler. Bitte nochmals versuchen."),
      a.status === "fertig" ? el("p", { class: "klein" }, a.woerter + (a.abgeschnitten ? " · an der Längengrenze abgeschnitten" : "")) : null,
    ),
  );
  const fertig = z.antworten.every((a) => a.status !== "wartet");
  $("#zufall-ergebnis").replaceChildren(
    el("p", { class: "klein" }, `Prompt: «${z.prompt.length > 120 ? `${z.prompt.slice(0, 120)} …` : z.prompt}»`),
    el("div", { class: "antworten" }, karten),
    fertig
      ? el("div", { class: "hinweis" },
          el("strong", {}, "Besprechen Sie zu zweit: "),
          "Was ist bei allen drei gleich, was ist anders? Was bedeutet das, wenn Sie einen Prompt-Tipp nur einmal ausprobieren?")
      : "",
  );
}

// ---------- Start ----------

const params = new URLSearchParams(location.search);
if (params.get("beitreten")) $("#gruppe-code-eingabe").value = params.get("beitreten");

laden();
// Phase und Gruppe aktuell halten (die Lehrperson schaltet um).
setTimeout(() => regelmaessig(() => (klassencode ? laden() : null), 5000), 5000);
