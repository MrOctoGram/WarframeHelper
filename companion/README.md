# WarframeHelper PC

Begleit-Programm für den zweiten Bildschirm. Es zeigt die WarframeHelper-App in einem eigenen Fenster
und holt Profil, Platin-Preise und das Speichern fürs iPhone selbst. Die Chrome-Erweiterung brauchst du damit nicht mehr.

## Installation

1. `WarframeHelperPC.exe` von der [Download-Seite](https://github.com/MrOctoGram/WarframeHelper/releases/tag/pc-app) laden
   und z. B. nach `C:\Users\<Name>\WarframeHelper\` legen.
2. Doppelklick. Beim ersten Start fragt Windows eventuell nach („Computer wurde durch Windows geschützt“):
   **Weitere Informationen → Trotzdem ausführen**. Das kommt, weil die Datei nicht signiert ist.
3. Im Fenster **Einstellungen** Account-ID und GitHub-Token eintragen (dieselben wie in der Chrome-Erweiterung)
   und **Speichern und testen** drücken. Hast du das Inventur-Programm schon eingerichtet, ist der Token bereits ausgefüllt.

Das Fenster öffnet sich auf dem zweiten Bildschirm und merkt sich Position und Größe.

## Bedienung

- Schließen (X) lässt das Programm im Infobereich neben der Uhr weiterlaufen. **Rechtsklick auf das Symbol**:
  Öffnen, Neu laden, Einstellungen, Beenden.
- Gibt es eine neue Version, meldet sich das Programm und im Menü erscheint **Update herunterladen**.
- Einstellungen und Protokoll liegen in `%APPDATA%\WarframeHelper\` (nicht im Repo).

## Inventur per F9

Ab 0.4: Nach dem Lesen öffnet sich die Seite **Inventur prüfen**. Dort steht alles, was neu, weg oder geändert
wäre. Gespeichert wird nur, was angehakt ist; unsichere Einträge sind vorab nicht angehakt.

Die Inventur aus dem eigenständigen Inventur-Programm steckt jetzt hier drin: im Orbiter **F9** drücken,
**Esc** bricht ab. Im Menü des Symbols unter **Inventur** gibt es außerdem „Nur aktuelle Ansicht lesen“,
„Letzten Bericht öffnen“ und „Klickpunkte einrichten“. Details zum Ablauf: [inventur/README.md](../inventur/README.md).

Das alte `WarframeInventur.exe` bitte beenden (Rechtsklick auf sein Symbol → Beenden) und unter
Einstellungen → Apps → Autostart ausschalten, sonst reagieren zwei Programme auf F9. Das PC-Programm erkennt das und meldet sich.

## PC-Zentrale (ab 0.3)

Im Fenster gibt es links den Bereich **PC**. Er zeigt live, ob Warframe läuft und ob die EE.log gelesen wird,
die aktuelle Mission (Zeit, Welle, nächste Rotation) und die Sitzungsbilanz. Dort schaltest du auch Einblendungen,
Missionsleiste und automatisches Eintragen um und findest alle Tastenkürzel. Darunter zeigt eine kleine Live-Karte
die aktuelle Mission. Über das Symbol im Infobereich kommst du mit „PC-Zentrale“ direkt dorthin.

## Einblendungen im Spiel (ab 0.2)

Warframe muss dafür auf **Randloses Vollbild** oder **Fenster** stehen (Optionen → Anzeige).

- **Relikt-Belohnung:** Sobald die vier Belohnungen erscheinen, liest das Programm die Namen vom Bildschirm
  und zeigt unter jeder Karte: fehlt dir / hast du, Platin, Dukaten. Die beste Wahl ist golden umrandet.
  Klappt das Lesen nicht, drück **F10**. Die letzten Aufnahmen liegen nur auf deinem PC unter
  `%APPDATA%\WarframeHelper\belohnungen`.
- **Relikt-Auswahl:** Beim Auswählen eines Relikts im Riss erscheinen rechts deine besten Relikte dieser Stufe.
- **Missionsleiste:** Oben Mission, Gegner, Zeit, Welle und die nächste Rotation.
- **Automatisch eintragen:** Das Programm liest `%LOCALAPPDATA%\Warframe\EE.log` mit. Geöffnete Relikte werden
  abgezogen, deine Belohnung wird als Teil eingetragen. Normale Missionsbeute, Mods, Ressourcen, Schmiede und
  Handel stehen nicht im Log, dafür bleibt die Inventur (F9).
- **Sitzungsbilanz:** Nach jeder Riss-Mission im Orbiter: geöffnete Relikte, Belohnungen, Platin und Dukaten.
  Die Bilanz seit Programmstart gibt es im Symbol-Menü.
- Ein- und ausschalten: in der PC-Zentrale, in den Einstellungen oder per Rechtsklick auf das Symbol → „Einblendungen im Spiel“.

## Was das Programm tut und was nicht

- Liest nur aus dem Netz: dein öffentliches Profil (api.warframe.com), Preise (warframe.market), Speichern auf GitHub (Branch `data`).
- Fasst das Spiel nicht an: kein Lesen des Spielspeichers. Tasten und Klicks im Spiel gibt es nur bei der Inventur (Menüs öffnen und scrollen), und nur wenn du F9 drückst.
- Spätere Versionen: Relikt-Overlays, Missionshelfer aus der EE.log, Benachrichtigungen, Build-Assistent.

## Für Entwickler

```
pip install -r requirements.txt
python WarframeHelperPC.pyw          # starten
python -m pytest -q tests            # Tests (laufen auch unter Linux)
```

Die Web-App erkennt das Programm am Zusatz `WarframeHelperPC/<Version>` in der Browser-Kennung. `wfhpc/shim.js`
spricht dieselben Nachrichten wie `extension/content.js` (getProfile, saveData, marketPrices) und leitet sie an
`wfhpc/bridge.py` weiter. Der Build läuft über `.github/workflows/pc-app.yml`; auf `main` landet die exe im Release `pc-app`.
