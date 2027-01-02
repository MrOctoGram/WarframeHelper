# WarframeHelper

Persönliche Warframe-Hilfsapp: Mastery-Fortschritt aus dem eigenen Profil, Farm-Hinweise und ein Plan für die nächste Spiel-Welle. Läuft im Browser und auf dem Handy über GitHub Pages: https://mroctogram.github.io/WarframeHelper/

## Wie die Daten reinkommen
- **Am PC (Chrome/Edge):** Die Erweiterung in [`extension/`](extension/) holt das Profil live vom Warframe-Server und sichert den Stand auf den Branch `data`.
- **Am iPhone / ohne Erweiterung:** Die App liest den zuletzt gesicherten Stand (`data/profile.json` auf Branch `data`).
- **Itemliste, Farm-Hinweise, Relikte:** [`data/items.json`](data/items.json), [`data/farm.json`](data/farm.json) [`data/relics.json`](data/relics.json) und [`data/mods.json`](data/mods.json), gebaut aus dem npm-Paket [@wfcd/items](https://github.com/WFCD/warframe-items) per `scripts/build_items.py`. Eine GitHub Action aktualisiert sie jeden Montag, damit neuer Content automatisch auftaucht.
- **Deutsche Begriffe:** [`data/glossary-de.json`](data/glossary-de.json) mit den offiziellen deutschen Namen aus den Spieldaten (`@wfcd/items` i18n und `warframe-worldstate-data`), ebenfalls wöchentlich neu gebaut.
- **Wiki-Texte auf Deutsch:** [`data/wiki-de.json`](data/wiki-de.json) enthält die Beschaffungs-Abschnitte aus dem Wiki, einmalig übersetzt. Jeder Eintrag hat eine Prüfsumme des englischen Texts; ändert sich das Wiki, zeigt die App einen Hinweis (am PC optional eine maschinelle Notfall-Übersetzung mit den offiziellen Begriffen).
- **Eigener Bestand:** Relikte (`owned-relics.json`), Bauteile und Mods (beide in `owned-parts.json`, Mods unter `mods` als {Mod-ID: {Rang: Anzahl}}) trägst du in der App ein; die Erweiterung (ab 1.2) sichert sie auf dem Branch `data` fürs iPhone.

## Bereiche der App

- **Plan:** „Was mache ich diese Welle?“ – bauen, was komplett ist, eigene Relikte öffnen, fast fertige Items abschließen, beste Farm-Missionen, leveln, aufräumen. Dazu Meta-Tipps (von Hand gepflegt in `app/meta.js`) und eine Suche.
- **Mastery, Teile, Relikte:** Listen mit Filtern. Relikte = eigener Bestand, Belohnung wählen, lohnende Relikte.
- **Mods:** alle Mods im Spiel (deutsche Namen und Werte), Filter nach Art, Seltenheit, Augment/Primed/Exilus/Set, Suche, Fundorte, eigener Bestand mit „Max“-Markierung und Kern-Mods.
- **Verkaufen statt horten** (`#/sell`): überzählige Prime-Teile, doppelte Mods und komplette doppelte Sets mit Platin-Preisen von warframe.market (über die Erweiterung, gespeichert in `market-prices.json`), dazu Dukaten-Wert und eine Empfehlung „verkaufen / Dukaten / Endo“. Nur Anzeige, die App handelt nie selbst.
- **Fokus und Intrinsics** (`#/fokus`): Railjack- und Drifter-Intrinsics automatisch aus dem Profil (`PlayerSkills`), mit nächstem Rang, freien Punkten und offener Mastery (1.500 je Rang). Fokus-Knoten pflegst du per Antippen (in `owned-parts.json` unter `focus`), die aktive Schule und Linsen kommen aus dem Profil.
- **Persönliches Wiki:** Jede Karte öffnet eine Seite für Item (`#/i/<id>`), Teil (`#/p/<id>|<Teil>`) oder Relikt (`#/r/<Name>`). Item- und Relikt-Namen im Text sind verlinkt.
- **Inventur:** `#/inventur`, Erinnerung nach 7 Tagen im Plan, Termin als Kalenderdatei (.ics). Datum steht als `inventurAt` in `owned-parts.json`.

- **Live für dich** (`#/live`, `app/live.js`): Invasionen, Alarme, Schiedsgericht (Zeitplan von browse.wf), Händler, „Jetzt bauen“ und „Beste Mission jetzt“, gefiltert auf das, was dir fehlt. Die Logik steckt in `app/worldwatch.js` und läuft gleich auch im Benachrichtigungs-Dienst.
- **Benachrichtigungen** (`#/benachrichtigungen`): Web-Push aufs Handy (iPhone: App vom Home-Bildschirm). Die App schreibt `watch.json` (was dir fehlt, Schmiede, Einstellungen) und `push-subs.json` (Geräte) auf den Branch `data`. `.github/workflows/notify.yml` läuft alle 10 Minuten (`scripts/notify.js`) und merkt sich in `notify-state.json`, was schon verschickt wurde. Braucht das Secret `VAPID_PRIVATE_KEY`; der öffentliche Schlüssel steht in `app/live.js`. Das PC-Programm (ab 0.6.2) zeigt dieselben Hinweise als Windows-Nachricht.

- **Verlauf** (`#/verlauf`, `app/history.js`): täglicher Schnappschuss in `history.json` auf `data`, ältere Tage aus `data/history-seed.json` (einmalig per `scripts/make_history_seed.py` aus der Git-Geschichte). Wellen = aktive Tage, mehr als 10 Tage Pause trennen. **Seit du weg warst** (`#/wiedereinstieg`, `app/neues.js`): Neuerungen und Fristen von Hand in `data/neuerungen.json` (Quelle: Patch Notes), neue Items nach `released`, „Kenn ich“ in `owned-parts.json` → `newsSeen`. **Tipp des Tages** (`#/heute`, `#/tipps`): `data/tipps.json`, jeder Tipp mit Wiki-Quelle. **Pech-Zähler** auf Teil-Seiten (`owned-parts.json` → `tries`).

- **Extras** (`app/extras.js`): `#/mr` (kürzester Weg zum nächsten MR, nutzt den Verlauf), Markierungen und Notizen je Item (`owned-parts.json` → `marks`), `#/finden` (Filter-Suche), `#/syndikate` (aus `Affiliations`/`DailyAffiliation*` im Profil).
- **Build-Werte** (`app/buildstats.js`, Grundwerte `data/stats.json` aus `scripts/build_stats.py`): Endwerte je Build (Fähigkeitswerte, Elemente in Slot-Reihenfolge kombiniert, Krit./Status, grober Schaden pro Sekunde) und „Deine Ausrüstung“ auf Missionsseiten und in der PC-Zentrale.
- **Ressourcen** (`#/ressourcen`, `#/res/<englischer Name>`, `app/resources.js`, Daten `data/resources.json` aus `scripts/build_resources.py`): je Ressource wofür du sie brauchst (fehlende Items zuerst), offizielle Quelle, beste Farm-Orte (Überleben/Verteidigung auf den Planeten, Missions-Belohnungen, Drop-Tabellen) und eine erste Empfehlung für Frame, Begleiter, Booster und deine Builds.
- **Sternenkarte & Kalender** (`app/chart.js`): `#/sternenkarte` aus `Missions` im Profil (Stahlpfad = `Tier`), `#/kalender` (Resets, Händler, Schiedsgerichte von browse.wf), Rekrutierungs-Text auf Relikt-Seiten.
- **Themenseiten** (`app/wissen.js`, `app/wissen.css`): Seiten melden sich mit `WFHWissen.register({ path, title, sub, group, page })` an und bekommen Route und Kachel, ohne `app.js` zu ändern.
- **Fische, Bergbau, Tiere, Syndikate** (`app/themen-natur.js`, `app/themen-syndikate.js`): Daten `data/wissen-natur.json` und `data/wissen-syndikate.json` aus `scripts/wissen_sammeln.py` (läuft in `build_wissen.py` mit). Orte, Zeiten und Köder stehen dort als Tabellen, weil die Spieldaten sie nicht enthalten.
- **Farm-Leitfäden und Archon-Scherben** (`app/themen-farmen.js`): Texte und Zahlen von Hand aus dem Wiki, nach größeren Updates prüfen.
- **Lich, Endgame, offene Welten** (`app/wissen-lich.js`, `-endgame.js`, `-welten.js`): Texte in `data/wissen-*.json`, gemeinsame Bausteine in `app/wissen-bausteine.js`, feste Rotationen (Genesis, Coda, Teshin, Archon) in `app/wochen.js` mit Test `tests/wochen.test.js`.
- **Railjack-Setup** (`#/railjack`, `app/railjack.js`): Mods, Geschütze, Schiffsteile, Crew und Zielpunkte im Stil der Build-Anleitungen. Texte von Hand nach dem Wiki, Bilder in `app/rj/`, Mods und Intrinsics aus dem eigenen Bestand.
- **Arkanas, Gegner, Bosse, Schadensarten** (`app/themen-arkana.js`, `app/themen-gegner.js`): Daten `data/wissen-arkana.json` und `data/wissen-gegner.json` aus `scripts/build_wissen.py` (offizielle Drop-Tabelle, Spieldaten). Preise bei Händlern mit eigener Währung stehen in `scripts/wiki_vendors.json`, einer Momentaufnahme aus dem Wiki: nach großen Updates `scripts/fetch_wiki_vendors.py` von Hand starten. Schwächen, Statuseffekte und Hinweise zu besonderen Gegnern sind von Hand im Code gepflegt.
- **Mechaniken** (`#/mechaniken`, `#/mech/<id>`, `app/mechanik.js`): Erklärkästen auf Missionsseiten (Bosse, Missionstypen) und Mod-Seiten (Parazon, besondere Mod-Arten) sowie kurze Anleitungen. Texte nach dem Warframe-Wiki.
- **Was soll ich bauen?** (`#/bauen`, `app/forge.js`): Jetzt starten, Vorbereiten (Schmiede-Ressourcen aus `data/craft-res.json`, erzeugt von `scripts/build_stats.py`), Fast fertig.

- **Schmiede** (`app/foundry.js`): Zwischenzustand „in der Schmiede“ (Status `forge`). `owned-parts.json` → `foundry` kennt ganze Items (`<Item>`), Bauteile (`<Item>|<Teil>`) und Ressourcen (`res|<engl. Name>`), jeweils mit `n`, `start`, `done`. Was dort steht, steht nicht zusätzlich in `have`/`bp`/`res`.

## Speichern und Offline
- **Im Tom-Hub** speichern Handy und iPad ohne GitHub-Schlüssel. `scripts/hub_abgleich.js` führt den Stand dort etwa alle 10 Minuten mit dem Branch `data` zusammen (im Lauf `notify.yml`).
- **Speichern & Geräte** (`#/speichern`): Eigene Daten werden zusammengeführt statt überschrieben (`app/store.js`). Am iPhone einmalig einen eigenen GitHub-Schlüssel (nur dieses Repo, Contents read/write) eintragen.
- **Offline:** `sw.js` hält App, Spieldaten und Item-Bilder vor. Spieldaten hängen an der App-Version (`?v=` in `index.html`, in JS `window.WFH_V`), damit neuer Code nie alte Daten bekommt.

## Aufs iPhone
Seite in Safari öffnen → Teilen → **Zum Home-Bildschirm**.

## Lokal testen
```
python3 -m http.server 8000
```
Dann http://localhost:8000 öffnen.

Tests der Web-App (laufen auch automatisch auf GitHub, `.github/workflows/web-test.yml`):
```
node --test tests/store.test.js   # Zusammenführen beim Speichern
node tests/smoke.js               # jede Seite einmal öffnen (braucht npm-Paket playwright)
```
- **Wiki:** Beim Aufklappen eines Items lädt die App den Abschnitt „Acquisition“ live aus dem offiziellen Wiki (wiki.warframe.com).

## Aufbau des Codes
`app/app.js` ist historisch gewachsen und wird schrittweise aufgeteilt: Ein Bereich zieht in eine eigene Datei, die app.js einmal mit den nötigen Hilfsfunktionen aufruft (Muster wie `app/daily.js`, `app/goals.js`, `app/focus.js`: `window.WFH_X = (api) => ({ … })`). Faustregel: Wer einen Bereich größer umbaut, lagert ihn dabei aus. Nach jedem Schritt `node tests/smoke.js`.

## Neuigkeiten (Changelog)
Jede Änderung an der App bekommt einen Eintrag oben in `data/changelog.json` (neue, eindeutige `id`, Datum, Titel, kurze Punkte für Laien). Die App (`app/changelog.js`) öffnet das Fenster einmal automatisch, wenn es Einträge gibt, die neuer sind als der zuletzt gesehene (`localStorage` `wfh.changelog.seen`). Erneut aufrufbar über ✦ in der Kopfzeile oder „Neuigkeiten“ im Fuß.
