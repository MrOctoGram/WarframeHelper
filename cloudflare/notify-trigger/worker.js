// Cloudflare Worker: stößt alle 10 Minuten den Benachrichtigungs-Dienst an (.github/workflows/notify.yml).
// GitHubs eigener Zeitplan lässt viele Läufe ausfallen, ein Cron-Trigger bei Cloudflare ist pünktlich.
// Einrichtung: siehe README.md daneben. Braucht das Secret GH_TOKEN (Fine-grained Token, nur WarframeHelper, "Actions: Read and write").
const URL = "https://api.github.com/repos/MrOctoGram/WarframeHelper/actions/workflows/notify.yml/dispatches";

async function kick(env) {
  const r = await fetch(URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.GH_TOKEN}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "warframehelper-notify-trigger",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    body: JSON.stringify({ ref: "main" }),
  });
  return r.status; // 204 = ok
}

export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(kick(env).then((s) => { if (s !== 204) console.log("GitHub antwortet", s); }));
  },
  // Zum Testen im Browser: zeigt nur, ob der Anstoß klappt (204).
  async fetch(req, env) {
    return new Response(`Anstoß: ${await kick(env)}`, { headers: { "content-type": "text/plain; charset=utf-8" } });
  },
};
