// Gemeinsame Hilfsfunktionen für alle Seiten.

// ---------- Speicher (immer mit try/catch: privates Fenster, gesperrte Website-Daten) ----------

function store(kind) {
  try {
    return window[kind];
  } catch {
    return null;
  }
}
const local = store("localStorage");

function read(s, key, fallback) {
  try {
    const raw = s?.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}
function write(s, key, value) {
  try {
    if (value === null || value === undefined) s?.removeItem(key);
    else s?.setItem(key, JSON.stringify(value));
  } catch {
    /* läuft ohne Speichern weiter */
  }
}

export const speicher = {
  get: (k, f = null) => read(local, k, f),
  set: (k, v) => write(local, k, v),
};

export function zufallsId() {
  if (crypto.randomUUID) return crypto.randomUUID().replace(/-/g, "");
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Zufällige Gerätenummer (nur für Limits pro Gerät). */
export function geraet() {
  let id = speicher.get("geraet");
  if (!id || !/^[A-Za-z0-9_-]{16,64}$/.test(id)) {
    id = zufallsId();
    speicher.set("geraet", id);
  }
  return id;
}

// ---------- DOM ----------

export const $ = (sel, root = document) => root.querySelector(sel);

/** el("p", { class: "x" }, "Text", kind) */
export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v === false || v == null) continue;
    if (k === "class") node.className = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (k === "text") node.textContent = v;
    else if (k === "style") {
      // Über CSSOM setzen: Ein style-Attribut würde die Content-Security-Policy blockieren.
      for (const teil of String(v).split(";")) {
        const i = teil.indexOf(":");
        if (i > 0) node.style.setProperty(teil.slice(0, i).trim(), teil.slice(i + 1).trim());
      }
    }
    else node.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}

export function zeige(id, gruppe = ".ansicht") {
  for (const n of document.querySelectorAll(gruppe)) n.hidden = n.id !== id;
}

// ---------- Server ----------

export async function api(pfad, { method = "GET", body, headers = {} } = {}) {
  try {
    const res = await fetch(pfad, {
      method,
      headers: { ...(body ? { "content-type": "application/json" } : {}), "x-geraet": geraet(), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = null;
    try {
      data = await res.json();
    } catch {
      /* leer */
    }
    return { ok: res.ok, status: res.status, data: data ?? {} };
  } catch {
    return { ok: false, status: 0, data: { error: "netz" } };
  }
}

/** Wiederholt fn alle ms Millisekunden, solange die Seite sichtbar ist. Gibt eine Stopp-Funktion zurück. */
export function regelmaessig(fn, ms) {
  let timer = null;
  let aktiv = true;
  const lauf = async () => {
    if (!aktiv) return;
    if (document.visibilityState === "visible") {
      try {
        await fn();
      } catch {
        /* nächster Versuch */
      }
    }
    if (aktiv) timer = setTimeout(lauf, ms);
  };
  lauf();
  return () => {
    aktiv = false;
    clearTimeout(timer);
  };
}

export function datum(ms) {
  return new Date(ms).toLocaleDateString("de-CH", { weekday: "short", day: "numeric", month: "numeric" });
}

// ---------- Antworten sicher anzeigen (einfaches Markdown, nie HTML) ----------

function inline(text) {
  // **fett**, *kursiv*, `code` – alles andere bleibt Text.
  const out = [];
  const re = /(\*\*([^*]+)\*\*|__([^_]+)__|`([^`]+)`|\*([^*\s][^*]*)\*)/g;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    if (m[2] || m[3]) out.push(el("strong", {}, m[2] ?? m[3]));
    else if (m[4]) out.push(el("code", {}, m[4]));
    else out.push(el("em", {}, m[5]));
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Wandelt eine Modellantwort in DOM-Knoten um: Absätze, Überschriften, Listen. */
export function markdown(text) {
  const box = el("div", { class: "md" });
  const zeilen = String(text ?? "").split("\n");
  let liste = null;
  let absatz = [];
  const absatzEnde = () => {
    if (absatz.length) {
      const p = el("p");
      absatz.forEach((z, i) => {
        if (i) p.append(el("br"));
        p.append(...inline(z));
      });
      box.append(p);
      absatz = [];
    }
  };
  for (const roh of zeilen) {
    const z = roh.replace(/\s+$/, "");
    let m;
    if (!z.trim()) {
      absatzEnde();
      liste = null;
    } else if ((m = z.match(/^\s{0,3}(#{1,6})\s+(.*)$/))) {
      absatzEnde();
      liste = null;
      box.append(el("p", { class: "md-titel" }, ...inline(m[2])));
    } else if ((m = z.match(/^\s*([-*•])\s+(.*)$/))) {
      absatzEnde();
      if (!liste || liste.tagName !== "UL") {
        liste = el("ul");
        box.append(liste);
      }
      liste.append(el("li", {}, ...inline(m[2])));
    } else if (/^\s*(---|\*\*\*)\s*$/.test(z)) {
      absatzEnde();
      liste = null;
      box.append(el("hr"));
    } else {
      liste = null;
      absatz.push(z);
    }
  }
  absatzEnde();
  return box;
}

// ---------- Fehlertexte ----------

export const FEHLER = {
  netz: "Keine Verbindung zum Server. Bitte nochmals versuchen.",
  klassencode: "Diesen Klassencode kenne ich nicht.",
  gruppencode: "Diesen Gruppen-Code kenne ich nicht (oder die Daten sind schon gelöscht).",
  "keine-sitzung": "Für diese Klasse ist gerade keine Sitzung offen.",
  phase: "Das geht in dieser Phase nicht.",
  name: "Bitte einen Gruppennamen mit mindestens 2 Zeichen.",
  "name-filter": "Dieser Gruppenname geht nicht. Bitte einen anderen wählen.",
  "name-vergeben": "Diesen Gruppennamen gibt es schon.",
  "zu-viele-gruppen": "Es gibt schon sehr viele Gruppen in dieser Sitzung.",
  voll: "Diese Gruppe hat schon zwei Geräte. Die Lehrperson kann ein Gerät freigeben.",
  limit: "Etwas viel auf einmal. Bitte kurz warten.",
  gesperrt: "Ihre Gruppe wurde von der Lehrperson gesperrt.",
  leer: "Ein Feld ist noch leer.",
  "zu-lang": "Der Text ist zu lang.",
  rolle: "Das darf nur das andere Gerät Ihrer Gruppe.",
  gestartet: "Das Experiment läuft schon.",
  "keine-zuteilung": "Die Lehrperson hat Ihnen noch keinen Tipp zugeteilt.",
  "ki-limit": "Sie haben schon alle Vorschläge der KI verbraucht.",
  "ki-abstand": "Bitte kurz warten, bevor Sie nochmals fragen.",
  "nicht-ki": "Das gibt es nur beim Tipp «KI schreibt den Prompt».",
  "starts-limit": "Mehr Durchläufe gehen in diesem Durchgang nicht mehr.",
  gleich: "Der verbesserte Prompt ist gleich wie der Grundprompt. Ergänzen Sie Kontext oder ein Beispiel.",
  runde2: "In Runde 2 gibt es keine zusätzlichen Durchläufe.",
  unvollstaendig: "Bitte zuerst alle Antworten bei allen Kriterien bewerten.",
  status: "Das geht gerade nicht. Seite neu laden.",
  urteil: "Bitte ein Urteil wählen.",
  filter: "Dieser Text geht so nicht. Bitte anders formulieren.",
  "nicht-moeglich": "Das geht gerade nicht.",
  fehler: "Das Modell ist gerade nicht erreichbar. Bitte nochmals versuchen.",
  abgelehnt: "Das Modell hat die Anfrage abgelehnt.",
};
export const fehlerText = (data) => FEHLER[data?.error] ?? "Etwas ist schiefgelaufen. Bitte nochmals versuchen.";

/** Zähler «123 / 2000» unter einem Textfeld. */
export function zeichenZaehler(feld, max, node) {
  const update = () => {
    node.textContent = `${feld.value.length} / ${max}`;
    node.classList.toggle("fehler", feld.value.length > max);
  };
  feld.addEventListener("input", update);
  update();
  return update;
}
