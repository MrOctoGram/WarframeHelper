# Cloudflare Worker einrichten (einmalig, ca. 10 Minuten)

Der Worker holt dein Warframe-Profil live von `api.warframe.com` und reicht es an die App weiter. Nötig, weil Browser-Seiten wie GitHub Pages den Warframe-Server nicht direkt abfragen dürfen (CORS). Der kostenlose Cloudflare-Plan reicht locker (100.000 Aufrufe pro Tag).

## 1. Cloudflare-Account
Auf https://dash.cloudflare.com/sign-up kostenlos registrieren und die E-Mail bestätigen.

## 2. Worker anlegen
1. Im Dashboard links **Compute (Workers) → Workers & Pages** öffnen.
2. **Create** → **Start with Hello World** (bzw. „Create Worker“).
3. Als Namen z. B. `warframe-helper` eingeben → **Deploy**.
4. **Edit code** klicken, den kompletten Inhalt löschen und den Inhalt von [`worker.js`](worker.js) einfügen.
5. Oben rechts **Deploy**.

## 3. Nur deine ID freigeben (empfohlen)
Worker → **Settings → Variables and Secrets → Add**:
- Typ: Text, Name: `ALLOWED_IDS`, Wert: deine Account-ID
- **Deploy** bzw. Speichern

So kann niemand anderes deinen Worker als offenen Proxy nutzen.

## 4. Testen
Im Browser öffnen (Adresse steht auf der Worker-Seite):

```
https://warframe-helper.<dein-name>.workers.dev/profile?playerId=<deine-ID>
```

Du solltest einen langen JSON-Text sehen, in dem dein Name und `"PlayerLevel"` vorkommen. Schick die Worker-Adresse (ohne ID) an Claude, dann wird sie in der App eingetragen.

## Account-ID finden
Auf warframe.com einloggen → **F12** → **Application** → **Cookies → https://www.warframe.com** → Wert von `gid` (24 Zeichen, 0–9 und a–f).
