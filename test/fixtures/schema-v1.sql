CREATE TABLE IF NOT EXISTS sitzungen (
  id TEXT PRIMARY KEY,
  klasse TEXT NOT NULL,
  erstellt INTEGER NOT NULL,
  loeschen_ab INTEGER NOT NULL,
  phase TEXT NOT NULL,               -- zufall | experiment | karten | poster | beendet
  modell TEXT NOT NULL,              -- sonnet | haiku
  durchlaeufe INTEGER NOT NULL,      -- N pro Variante
  zweiter INTEGER NOT NULL DEFAULT 0,       -- zweiter Durchgang freigegeben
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
  bau_rolle TEXT NOT NULL,           -- bauen | bewerten: welches Gerät baut
  tipp TEXT,
  aufgabe TEXT,
  aufgabe_variante TEXT,
  modell TEXT,
  n INTEGER,
  grundprompt TEXT NOT NULL DEFAULT '',
  variante TEXT NOT NULL DEFAULT '',
  ki TEXT NOT NULL DEFAULT '[]',     -- Vorschläge «KI verbessern lassen»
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
  urteil TEXT NOT NULL,              -- hilft | egal | schadet
  beleg TEXT NOT NULL,
  so_gehts TEXT NOT NULL,
  sichtbar INTEGER NOT NULL DEFAULT 1,
  verschoben INTEGER NOT NULL DEFAULT 0, -- Lehrperson hat die Spalte geändert
  erstellt INTEGER NOT NULL,
  geaendert INTEGER NOT NULL
);
