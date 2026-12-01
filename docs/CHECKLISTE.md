# Checkliste: «Promptmeischter» in Betrieb nehmen

Reihenfolge einhalten. Platzhalter in `<…>` ersetzen.

## A. Anthropic-Konsole (platform.claude.com)

- [ ] **Workspace anlegen:** Settings → Workspaces → «Create workspace», Name `promptmeischter`.
- [ ] **Ausgabenlimit für den Workspace:** im Workspace unter *Limits* ein Monatslimit von **10 USD** setzen. Eine Lektion kostet mit Sonnet etwa 0.50–1 USD, mit Haiku wenige Rappen.
- [ ] **Benachrichtigung** bei **5 USD**, falls verfügbar.
- [ ] **Guthaben prüfen:** Unter Billing müssen Credits vorhanden sein. Sonst enden alle Antworten mit «Fehler».
- [ ] **API-Schlüssel erstellen:** im Workspace `promptmeischter` → API Keys → «Create Key», Name `promptmeischter-server`. Den Schlüssel nur in die `.env` auf dem Server kopieren.
- [ ] Hinweis: Das Vorab-Experiment und die Tests liefen mit dem Schlüssel aus der lokalen Wächter-`.env` auf dem Laptop (Kosten siehe [TESTERGEBNISSE.md](TESTERGEBNISSE.md), Workspace `waechter`).

## B. GitHub (öffentliches Repo, wie Mänschlich)

- [ ] Auf GitHub ein **öffentliches** Repo `SCP-KWI/promptmeischter` anlegen (leer, ohne README). Oder mich bitten, es mit `gh` anzulegen und hochzuladen.
- [ ] Lokal hochladen:

```bash
cd ~/Documents/Development/promptmeischter
git remote add origin git@github.com:SCP-KWI/promptmeischter.git
git push -u origin main
```

Das Repo ist öffentlich: Es enthält keine Schlüssel und keine Codes (`.env` und `.env.lokal` stehen in `.gitignore`). Weil es öffentlich ist, braucht der Server keinen Deploy Key; `git clone https://…` genügt.

## C. Server: App installieren

```bash
cd /opt/phisch_apps
git clone https://github.com/SCP-KWI/promptmeischter.git promptmeischter
cd promptmeischter
cp .env.example .env
chmod 600 .env
nano .env
```

- [ ] In `.env` ausfüllen:
  - `ANTHROPIC_API_KEY`: der Schlüssel aus A.
  - `CLASS_CODES`: pro Klasse `Klasse:CODE`, z. B. `5a:LABORMAUS,5b:REAGENZ`. Andere Codes als beim Wächter und bei Mänschlich nehmen.
  - `LEHRER_CODE`: ein langer Code nur für Sie, z. B. aus `openssl rand -base64 18`.
- [ ] **Datenordner:** Der Container läuft als UID 1000.

```bash
id -u            # Ist das 1000? Dann reicht:
mkdir -p data
# Sonst zusätzlich:
sudo chown 1000:1000 data
```

- [ ] Bauen und starten:

```bash
docker compose up -d --build
docker compose logs --tail 20
```

Im Log muss `Server listening at http://0.0.0.0:3000` stehen. Warnungen zu fehlenden Werten stehen ebenfalls dort. Fehler in `config/*.json` (Tipps, Aufgaben) stehen auch hier; der Container startet dann nicht. **Achtung:** Den Docker-Build konnte ich auf dem Laptop nicht testen (wie bei Mänschlich). Darum diesen Schritt genau prüfen:

```bash
docker compose exec promptmeischter wget -qO- http://127.0.0.1:3000/api/health
```

## D. Hostpoint: DNS

- [ ] CNAME anlegen: `promptmeischter.schaffner.xyz` → `schaffnerxyz.duckdns.org`
- [ ] Etwa 5 Minuten warten, dann prüfen:

```bash
nslookup promptmeischter.schaffner.xyz
```

## E. Nginx Proxy Manager

Diese App läuft auf **Port 3000** und braucht **keine WebSockets** (die Seiten fragen alle paar Sekunden nach). «Websockets Support» kann aus bleiben.

1. [ ] Proxy Host anlegen, **noch ohne SSL**:
   - Domain Names: `promptmeischter.schaffner.xyz`
   - Scheme: `http`
   - Forward Hostname / IP: `promptmeischter`
   - Forward Port: `3000`
   - «Block Common Exploits» an
   - Speichern.
2. [ ] Prüfen, ob die `.conf` geschrieben wurde:

```bash
grep -l "promptmeischter.schaffner.xyz" /home/pip/docker/npm/data/nginx/proxy_host/*.conf
```

   Erscheint keine Datei, den Proxy Host löschen und neu anlegen (NPM-Bug).
3. [ ] Proxy Host bearbeiten → SSL → «Request a new SSL Certificate», «Force SSL» und «HTTP/2» an → Speichern.
4. [ ] `https://promptmeischter.schaffner.xyz/api/health` öffnen. Erwartet wird `{"ok":true}`.

## F. Dashboard

- [ ] In `/opt/phisch_apps/dashboard/apps.json` diesen Eintrag ergänzen (gleicher Inhalt wie `app.json`):

```json
{
  "name": "Promptmeischter",
  "description": "Prompt-Tipps fair testen: gleiche Aufgabe, nur eine Änderung, mehrmals, blind bewerten. Am Schluss ein Poster fürs Schulzimmer.",
  "icon": "🧪",
  "route": "https://promptmeischter.schaffner.xyz",
  "tags": ["KWI", "KI"],
  "tier": "api"
}
```

```bash
cd /opt/phisch_apps/dashboard && docker compose restart
```

## G. Abschlusstest (Inkognito-Fenster, dazu ein Handy)

- [ ] `https://promptmeischter.schaffner.xyz/lehrer` → Lehrpersonen-Code → «Neue Sitzung eröffnen» für eine Klasse.
- [ ] Im Inkognito-Fenster: Klassencode → Aufgabe 1: «3× fragen». Nach etwa 5–10 s stehen drei Antworten nebeneinander.
- [ ] `/lehrer` → Phase «2 Runde 1». Im Inkognito-Fenster eine Gruppe gründen.
- [ ] Auf dem Handy: Klassencode → «Gruppe beitreten» mit dem Gruppen-Code. Das Handy ist jetzt «Bewerten».
- [ ] `/lehrer` → der Gruppe einen Tipp und eine Aufgabe zuteilen (z. B. «Schritt für Schritt» / «Rechen-Textaufgabe»).
- [ ] Inkognito-Fenster: Grundprompt und Variante schreiben (Diff und Warnung erscheinen), «Experiment starten». Nach etwa 20–40 s sind alle Antworten da.
- [ ] Handy: blind bewerten, abschicken. Beide Geräte sehen jetzt das Ergebnis.
- [ ] `/lehrer` → Phase «3 Runde 2». Inkognito-Fenster: «Runde 2 beginnen». Jetzt baut das Handy (Grundprompt fest, «Kontext-Beispiel einfügen»), das Inkognito-Fenster bewertet blind. Ergebnis «Haben Sie Ihren Grundprompt geschlagen?».
- [ ] Phase «4 Karten»: Karte speichern (mit «Und so ging's besser») → Phase «5 Poster» → «Beamer-Ansicht» → «Poster». Karte mit ← → verschieben, auch ins Band «nicht messbar».
- [ ] «PDF A2», «PDF 2 × A3», «Karten A5» herunterladen und öffnen.
- [ ] «Jetzt alles löschen» → der Gruppen-Link funktioniert nicht mehr.
- [ ] Am nächsten Tag in der Anthropic-Konsole (Usage) prüfen, ob die Kosten zu `/lehrer` passen.

## H. Vor dem Einsatz in der Klasse

- [ ] Bei der Schulleitung oder der ICT klären, ob für KI-Tools mit SuS eine Freigabe oder Information nötig ist (Datenschutz Kanton Zürich, IDG). Wie bei Mänschlich: Prompts und Antworten werden bis zu 7 Tage gespeichert.
- [ ] Einen Probelauf mit simulierter Klasse machen (siehe [ANLEITUNG-LEHRPERSON.md](ANLEITUNG-LEHRPERSON.md)).
- [ ] Poster-Druck klären: A2 im Copyshop oder zwei A3-Blätter am Schuldrucker.

## Update auf Version 1.1 (Runde 2, «nicht messbar», Aufgaben ohne Decke)

Nicht während einer Lektion. Im Ordner `/opt/phisch_apps/promptmeischter`:

- [ ] Sicherung der Datenbank: `cp data/promptmeischter.db data/promptmeischter-v1.db` (falls die Datei schon existiert).
- [ ] Haben Sie `config/*.json` auf dem Server von Hand geändert? Dann zuerst `git status` ansehen. Version 1.1 braucht in `config/aufgaben.json` neue Felder (`bei`, `besser`, `alltag`); ohne sie startet der Container nicht. Eigene Änderungen am besten nach dem Update nochmals einbauen.
- [ ] `git pull && docker compose up -d --build`
- [ ] `docker compose logs --tail 30`: keine Fehler. Die Datenbank bekommt beim Start die neuen Spalten von selbst; alte Sitzungen bleiben erhalten.
- [ ] `https://promptmeischter.schaffner.xyz/api/health` zeigt `{"ok":true}`.
- [ ] `/lehrer`: Die Phasen heissen jetzt «1 Zufall · 2 Runde 1 · 3 Runde 2 · 4 Karten · 5 Poster», bei den Einstellungen steht «Runde 2 verwenden».
- [ ] Den kurzen Abschlusstest aus Abschnitt G mit Runde 2 einmal durchspielen (kostet etwa 0.05 USD). Danach die Test-Sitzung löschen.
- [ ] `.env`, NPM, DNS und Dashboard bleiben unverändert. Keine neuen Variablen.

## Im Betrieb

| Was | Befehl im Ordner `/opt/phisch_apps/promptmeischter` |
|---|---|
| Neue Version holen | `git pull && docker compose up -d --build` |
| Tipps oder Aufgaben geändert (`config/*.json`) | `docker compose restart` |
| `.env` geändert (Klasse sperren, Limits) | `docker compose up -d --force-recreate` |
| Logs ansehen | `docker compose logs --tail 50` |
| Alle Daten aller Sitzungen löschen | `docker compose down && rm data/promptmeischter.db* && docker compose up -d` |

`docker compose restart` liest die `.env` **nicht** neu ein. Ein Neustart während einer Lektion bricht laufende Aufrufe ab: Diese Antworten fehlen dann (die App zeigt «mit Fehler, zählt nicht»), der Rest geht weiter.

**Tipps und Aufgaben ändern:** `config/tipps.json`, `config/aufgaben.json` und `config/zufall.json` direkt auf dem Server bearbeiten (oder im Repo und `git pull`). Die App prüft die Dateien beim Start. Ein Fehler (z. B. ein Komma zu viel) steht im Log, und der Container startet nicht, bis er behoben ist. Am sichersten vorher lokal testen: `npm test`.
