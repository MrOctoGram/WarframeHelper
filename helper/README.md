# PC-Helfer: Profil automatisch hochladen

Der Warframe-Server beantwortet Profil-Anfragen nur von „normalen“ Internetanschlüssen, nicht von Rechenzentren (Cloudflare und GitHub Actions bekommen 403). Deshalb holt ein kleines Skript auf deinem PC das Profil alle 15 Minuten und legt es als `profile.json` auf den Branch `data` dieses Repos. Die App liest es von dort, auch unterwegs am Handy. Hochgeladen wird nur, wenn sich etwas geändert hat.

Hinweis: Das Repo ist öffentlich (nötig für GitHub Pages), also ist auch `profile.json` öffentlich. Es sind dieselben Daten, die der Warframe-Server ohnehin öffentlich zu deiner ID herausgibt.

## 1. GitHub-Token erstellen (nur für dieses Repo)
1. https://github.com/settings/personal-access-tokens/new öffnen
2. Name: `WarframeHelper PC`, Ablauf: z. B. 1 Jahr
3. **Repository access → Only select repositories → WarframeHelper**
4. **Permissions → Repository permissions → Contents: Read and write**
5. **Generate token** und den Token kopieren

## 2. Einrichten
1. Den Ordner `helper` herunterladen (oder das Repo klonen)
2. Rechtsklick auf `install.ps1` → **Mit PowerShell ausführen**
3. Account-ID und Token eingeben

Das Skript speichert alles unter `%APPDATA%\WarframeHelper` (Token mit Windows-DPAPI verschlüsselt), legt die Aufgabe „WarframeHelper Profil-Update“ an und macht sofort einen Testlauf.

## Prüfen
- Log: `%APPDATA%\WarframeHelper\helper.log`
- Ergebnis: https://github.com/MrOctoGram/WarframeHelper/blob/data/profile.json
