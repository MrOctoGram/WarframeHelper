# Anstoß für die Handy-Benachrichtigungen

GitHub startet zeitgesteuerte Abläufe nur, wenn Kapazität frei ist. Am 18.12.2026 lief `notify.yml` statt alle 10 Minuten nur zweimal in 7 Stunden.
Dieser kleine Cloudflare Worker stößt den Ablauf pünktlich alle 10 Minuten an (kostenlos im Free-Plan).

1. **GitHub-Schlüssel:** github.com → Settings → Developer settings → Fine-grained tokens → Generate new token.
   Nur Repository *WarframeHelper*, Berechtigung **Actions: Read and write**, Ablauf z. B. 1 Jahr.
2. **Worker anlegen:** dash.cloudflare.com → Workers & Pages → Create → Worker, Name z. B. `wfh-notify-trigger`, Deploy.
   Dann „Edit code“, den Inhalt von `worker.js` einfügen, Deploy.
3. **Secret:** Worker → Settings → Variables and Secrets → Add → Typ *Secret*, Name `GH_TOKEN`, Wert = Schlüssel aus Schritt 1.
4. **Zeitplan:** Worker → Settings → Trigger Events → Add → Cron Triggers → `*/10 * * * *`.
5. **Test:** Die Worker-Adresse (…workers.dev) im Browser öffnen. „Anstoß: 204“ = alles gut. Auf GitHub unter Actions → Benachrichtigungen erscheint ein Lauf.
