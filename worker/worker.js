// Cloudflare Worker: holt das öffentliche Warframe-Profil und gibt es mit CORS-Headern
// an die WarframeHelper-Seite weiter (GitHub Pages darf den DE-Endpunkt nicht direkt abfragen).
//
// Aufruf: GET https://<dein-worker>.workers.dev/profile?playerId=<24-stellige Account-ID>
//
// Umgebungsvariablen (Cloudflare: Worker -> Settings -> Variables), beide optional:
//   ALLOWED_IDS      Kommagetrennte Account-IDs, die abgefragt werden dürfen.
//                    Leer = jede ID. Empfohlen: nur deine eigene, damit der Worker kein offener Proxy ist.
//   ALLOWED_ORIGINS  Kommagetrennte Seiten, die den Worker nutzen dürfen.
//                    Standard: https://mroctogram.github.io sowie localhost zum Testen.

const UPSTREAM = "https://api.warframe.com/cdn/getProfileViewingData.php?playerId=";
const DEFAULT_ORIGINS = ["https://mroctogram.github.io", "http://localhost:8000", "http://127.0.0.1:8000"];
const CACHE_SECONDS = 60;

function list(value, fallback) {
  const items = (value || "").split(",").map((s) => s.trim()).filter(Boolean);
  return items.length ? items : fallback;
}

function corsHeaders(origin, allowedOrigins) {
  const allow = allowedOrigins.includes(origin) ? origin : allowedOrigins[0];
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
  };
}

function json(body, status, headers) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...headers },
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin") || "";
    const allowedOrigins = list(env.ALLOWED_ORIGINS, DEFAULT_ORIGINS);
    const cors = corsHeaders(origin, allowedOrigins);

    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "GET") return json({ error: "Nur GET erlaubt" }, 405, cors);
    if (origin && !allowedOrigins.includes(origin)) return json({ error: "Origin nicht erlaubt" }, 403, cors);
    if (url.pathname !== "/profile") return json({ error: "Unbekannter Pfad. Nutze /profile?playerId=..." }, 404, cors);

    const playerId = (url.searchParams.get("playerId") || "").toLowerCase();
    if (!/^[0-9a-f]{24}$/.test(playerId)) return json({ error: "playerId muss 24 Zeichen (0-9, a-f) lang sein" }, 400, cors);

    const allowedIds = list(env.ALLOWED_IDS, []).map((s) => s.toLowerCase());
    if (allowedIds.length && !allowedIds.includes(playerId)) return json({ error: "Diese Account-ID ist nicht freigegeben" }, 403, cors);

    const cache = caches.default;
    const cacheKey = new Request(`https://cache.local/profile/${playerId}`);
    const fresh = url.searchParams.get("fresh") === "1";
    if (!fresh) {
      const hit = await cache.match(cacheKey);
      if (hit) {
        const res = new Response(hit.body, hit);
        Object.entries(cors).forEach(([k, v]) => res.headers.set(k, v));
        res.headers.set("X-Cache", "HIT");
        return res;
      }
    }

    let upstream;
    try {
      upstream = await fetch(UPSTREAM + playerId, { headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36", Accept: "application/json, text/plain, */*" } });
    } catch (err) {
      return json({ error: "Warframe-Server nicht erreichbar", detail: String(err) }, 502, cors);
    }
    if (!upstream.ok) {
      const detail = (await upstream.text()).slice(0, 300);
      return json({ error: "Warframe-Server antwortet mit Fehler", status: upstream.status, detail }, 502, cors);
    }

    const body = await upstream.text();
    const res = new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": `public, max-age=${CACHE_SECONDS}`,
        "X-Cache": "MISS",
        ...cors,
      },
    });
    ctx.waitUntil(cache.put(cacheKey, res.clone()));
    return res;
  },
};
