# Warframe-Inventur per Tastendruck

Ein kleines Windows-Programm, das im Hintergrund läuft (Symbol unten rechts bei der Uhr). Wenn du in Warframe **F9** drückst, öffnet es nacheinander

1. **Ausstattung > Void-Relikte**,
2. **Ausstattung > Inventar** (Filter „Alle“) und
3. **Ausstattung > Mods**,

scrollt jede Liste bis zum Ende durch, liest die Karten per Texterkennung und lädt alles in den WarframeHelper (Branch `data`). Am Handy ist der neue Stand danach sofort da.

## Was es darf und was nicht

- **Es liest nur den Bildschirm.** Kein Zugriff auf Spieldateien, Spielspeicher oder Netzwerkverkehr von Warframe.
- **Geklickt wird nur auf:** die Menüpunkte „Ausstattung“, „Void-Relikte“, „Inventar“, „Mods“ (per Texterkennung gefunden) und das Filtersymbol ∞ („Alle“). Gescrollt wird auf leeren Flächen neben der Liste. **Karten werden nie angeklickt** (im Inventar hieße das Verkaufen, bei Mods Fusion).
- Außerdem drückt es **Esc**, um zwischen den Ansichten ins Menü zurückzukommen.
- **Abbruch:** Esc oder F10 drücken oder die Maus bewegen. Dann wird nichts hochgeladen.
- Es startet nie von selbst, nur auf F9.

## Einrichten (einmalig, ca. 5 Minuten)

1. **Programm holen:** [WarframeInventur.exe herunterladen](https://github.com/MrOctoGram/WarframeHelper/releases/tag/inventur) und in einen festen Ordner legen, z. B. `C:\Users\<du>\WarframeInventur\`.
2. **Starten:** Doppelklick. Windows zeigt beim ersten Mal evtl. „Der Computer wurde durch Windows geschützt“, weil die Datei nicht signiert ist: **Weitere Informationen > Trotzdem ausführen**.
3. **GitHub-Token eintragen:** Es öffnet sich ein Fenster. Trag denselben Token ein wie in der Chrome-Erweiterung (Optionen der Erweiterung „WarframeHelper Bridge“). Er braucht Lese- und Schreibrecht auf „Contents“ des Repos. Danach meldet das Programm „GitHub-Token funktioniert“.
4. **Autostart:** ist automatisch an (Tray-Menü > „Mit Windows starten“). Das Programm braucht im Leerlauf praktisch keine Leistung.
5. **Texterkennung prüfen:** Das Programm nutzt die in Windows eingebaute Texterkennung. Bei deutschem Windows ist sie schon da. Sonst: Einstellungen > Zeit und Sprache > Sprache und Region > Deutsch > Sprachoptionen > **Optische Zeichenerkennung** installieren.
6. **Warframe-Anzeige:** Optionen > Anzeige > Anzeigemodus **„Randloses Vollbild“** oder „Fenster“ (bei echtem Vollbild sieht das Programm nur Schwarz).

## Benutzen

1. Im Orbiter stehen (Hauptmenü zu oder offen ist egal).
2. **F9** drücken. Es piept kurz und meldet „Inventur läuft“.
3. **Maus und Tastatur nicht anfassen.** Das dauert etwa 4 bis 6 Minuten (Inventar ca. 130 Seiten, Mods ca. 40).
4. Zum Schluss piept es zweimal und meldet z. B. „Fertig und hochgeladen. Relikte 79 Sorten / 1003 Stück, Teile 330 …“.
5. In der App erscheint der Stand mit dem Inventur-Datum.

Findet es einen Menüpunkt nicht, piept es doppelt und bittet dich, die Ansicht selbst zu öffnen: dann die Ansicht öffnen und **F9** drücken (oder **F7** zum Überspringen).

**Umschalt+F9** liest nur die gerade offene Ansicht (eine Seite, ohne Scrollen) und lädt sie als `inventur-ansicht.json` hoch. Das ist zur Fehlersuche gedacht und ersetzt nichts.

## Was gespeichert wird

Auf dem Branch `data` (ein Commit pro Inventur):

| Datei | Inhalt |
|---|---|
| `owned-relics.json` | `counts` je Relikt (alle Verfeinerungen zusammen), wie bisher |
| `owned-parts.json` | `have` (Prime-Teile, gebaute Bauteile, Haupt-Blaupausen), `bp` (Bauteil-Blaupausen), `res` (Ressourcen, englische Namen), `mods`, `modsMax`, neu `modRanks` und `arcanes`; `foundry`, `built` usw. bleiben unverändert; `inventurAt` = jetzt |
| `owned-inventory.json` | **alles** Erkannte nach Kategorien (auch Waffen, Frames, Kosmetik, Arcanes) plus jede einzelne Karte und die Liste der nicht zugeordneten Texte |
| `inventur-raw.json` | Rohdaten: jedes erkannte Wort mit Position je Seite. Damit lässt sich die Auswertung später verbessern, ohne neu zu scannen |

Schutz vor halben Läufen: Ein Abschnitt wird nur ersetzt, wenn die Station bis zum Listenende kam und mindestens 40 % des bisherigen Umfangs wiedergefunden wurden. Sonst bleibt der alte Stand, und der Bericht sagt warum.

Lokal (Tray-Menü > „Ordner öffnen“, also `%APPDATA%\WarframeInventur`): pro Lauf ein Ordner mit `bericht.txt`, `ergebnis.json`, `raw.json`, `log.txt` und den Screenshots. Die letzten 5 Läufe bleiben erhalten.

## Andere Auflösung oder Fehlklicks

Die Klick- und Scrollpunkte sind für 16:9-Bildschirme vorgegeben. Passt etwas nicht: Tray-Menü > **„Klickpunkte einrichten“**. Das Programm fragt dann nacheinander nach den Punkten; du zeigst mit der Maus drauf und drückst **F8** (F7 behält den Standard).

Einzelne Stationen lassen sich im Tray-Menü unter **Stationen** abschalten.

## Erster Test im Spiel (Schritt für Schritt)

1. Programm starten, Token eintragen, Meldung „GitHub-Token funktioniert“ abwarten.
2. Warframe starten, in den Orbiter gehen.
3. **Diagnose:** Ausstattung > Inventar öffnen, **Umschalt+F9** drücken. Nach ein paar Sekunden kommt „Fertig“. Tray-Menü > „Letzten Bericht öffnen“: Dort sollten die Namen der sichtbaren Karten stehen.
4. Inventar mit Esc schließen, zurück in den Orbiter.
5. **F9** drücken und zuschauen, ohne etwas anzufassen. Prüfe dabei: Öffnet es die Menüs? Scrollt die Relikt-Liste bis unten? Wird im Inventar „Alle“ gewählt? Scrollt die Mod-Liste nach rechts?
6. Nach der Meldung „Fertig“: Tray-Menü > „Letzten Bericht öffnen“. Wichtig sind die Zeilen „bis zum Ende gelesen“ und die Liste „Nicht zugeordnet“.
7. In der App: Relikte, Teile und Ressourcen stichprobenartig mit dem Spiel vergleichen.
8. Wenn etwas falsch ist: Bescheid sagen. Mit `inventur-raw.json` kann die Auswertung nachträglich verbessert werden.

## Für Entwickler

```
cd inventur
pip install -r requirements.txt
python WarframeInventur.pyw          # Tray-Programm
python -m pytest tests/test_parse.py # Tests (laufen auch unter Linux)
python -m wfinventur.replay raw.json ../data/inventory-names.json ../data/mods.json
```

Die Namensliste `data/inventory-names.json` (deutscher Spielname → Schlüssel der App) baut `scripts/build_items.py` jede Woche neu. Die exe baut die Action „Inventur-Programm bauen“ und stellt sie auf `main` unter Releases > `inventur` bereit.
