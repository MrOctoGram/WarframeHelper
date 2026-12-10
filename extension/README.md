# WarframeHelper Bridge (Chrome-Erweiterung)

Der Warframe-Server gibt dein Profil nur an „normale“ Internetanschlüsse heraus, und eine Webseite darf es wegen CORS nicht direkt abfragen. Diese kleine Erweiterung holt es deshalb in deinem Chrome ab:

- **Am PC:** Die WarframeHelper-App bekommt bei jedem Öffnen deinen Live-Stand.
- **Fürs iPhone:** Bei jedem Abruf sichert die Erweiterung den Stand als `profile.json` auf den Branch `data` dieses Repos (nur wenn sich etwas geändert hat). Die App am Handy zeigt diesen zuletzt gesicherten Stand.

## Installieren (Chrome oder Edge)
1. Den Ordner `extension` herunterladen bzw. das Repo klonen.
2. `chrome://extensions` öffnen, oben rechts **Entwicklermodus** einschalten.
3. **Entpackte Erweiterung laden** → den Ordner `extension` auswählen.
4. Auf das Erweiterungs-Symbol klicken (ggf. über das Puzzle-Symbol anpinnen).

## Einrichten
1. **Account-ID** eintragen (warframe.com → F12 → Application → Cookies → `gid`).
2. Optional, für den Handy-Stand: **GitHub-Token** eintragen. Erstellen unter https://github.com/settings/personal-access-tokens/new mit *Only select repositories → WarframeHelper* und *Contents: Read and write*.
3. **Jetzt abrufen & testen** klicken. Du solltest deinen Namen und MR sehen.

## Für die App (Schnittstelle)
```js
window.postMessage({ source: "wfh-page", type: "getProfile", requestId: "1" }, location.origin);
window.addEventListener("message", (e) => {
  if (e.data?.source === "wfh-ext" && e.data.type === "profile") console.log(e.data);
});
```
Antwort: `{ ok, fetchedAt, data, sync: { status, message, lastSync } }` oder `{ ok: false, error }`.
Ob die Erweiterung da ist: `document.documentElement.dataset.wfhBridge` (Versionsnummer).
