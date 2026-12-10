# WarframeHelper

Persönliche Warframe-Hilfsapp: Mastery-Fortschritt aus dem eigenen Profil, Farm-Hinweise und ein Plan für die nächste Spiel-Welle. Läuft im Browser und auf dem Handy über GitHub Pages: https://mroctogram.github.io/WarframeHelper/

## Wie die Daten reinkommen
- **Am PC (Chrome/Edge):** Die Erweiterung in [`extension/`](extension/) holt das Profil live vom Warframe-Server und sichert den Stand auf den Branch `data`.
- **Am iPhone / ohne Erweiterung:** Die App liest den zuletzt gesicherten Stand (`data/profile.json` auf Branch `data`).
- **Itemliste, Farm-Hinweise, Relikte:** [`data/items.json`](data/items.json), [`data/farm.json`](data/farm.json) und [`data/relics.json`](data/relics.json), gebaut aus dem npm-Paket [@wfcd/items](https://github.com/WFCD/warframe-items) per `scripts/build_items.py`. Eine GitHub Action aktualisiert sie jeden Montag, damit neuer Content automatisch auftaucht.
- **Deutsche Begriffe:** [`data/glossary-de.json`](data/glossary-de.json) mit den offiziellen deutschen Namen aus den Spieldaten (`@wfcd/items` i18n und `warframe-worldstate-data`), ebenfalls wöchentlich neu gebaut.
- **Wiki-Texte auf Deutsch:** [`data/wiki-de.json`](data/wiki-de.json) enthält die Beschaffungs-Abschnitte aus dem Wiki, einmalig übersetzt. Jeder Eintrag hat eine Prüfsumme des englischen Texts; ändert sich das Wiki, zeigt die App einen Hinweis (am PC optional eine maschinelle Notfall-Übersetzung mit den offiziellen Begriffen).
- **Eigener Bestand:** Relikte (`owned-relics.json`) und Bauteile (`owned-parts.json`) trägst du in der App ein; die Erweiterung (ab 1.2) sichert sie auf dem Branch `data` fürs iPhone.

## Aufs iPhone
Seite in Safari öffnen → Teilen → **Zum Home-Bildschirm**.

## Lokal testen
```
python3 -m http.server 8000
```
Dann http://localhost:8000 öffnen.
- **Wiki:** Beim Aufklappen eines Items lädt die App den Abschnitt „Acquisition“ live aus dem offiziellen Wiki (wiki.warframe.com).
