// Service Worker: schneller Start und Offline-Modus (Dez 2026).
// - Startseite und Neuigkeiten: erst Netz (max. 3 s), sonst gespeicherte Kopie -> Updates kommen sofort an.
// - App-Dateien und Spieldaten (data/*.json): sofort aus dem Speicher, im Hintergrund aktualisieren.
// - Item-Bilder (cdn.warframestat.us): einmal laden, danach aus dem Speicher.
// - Eigene Daten und Profil (raw.githubusercontent.com, api.github.com) gehen NIE über diesen Speicher,
//   darum kümmert sich die App selbst (app/store.js, localStorage).
const SHELL = "wfh-shell-v1";
const IMG = "wfh-img-v1";
const IMG_MAX = 600;

// Beim Einrichten gleich alles holen, was die Startseite braucht (Dateien und Spieldaten der aktuellen Version)
const DATA = ["items", "farm", "relics", "glossary-de", "missions", "wiki-de", "mods", "stats", "resources", "craft-res", "neuerungen", "tipps", "lore", "wissen-lich", "wissen-endgame", "wissen-welten"];
async function precache() {
  const cache = await caches.open(SHELL);
  const res = await fetch("./", { cache: "no-cache" });
  if (!res.ok) return;
  const html = await res.clone().text();
  await cache.put("./", res);
  const files = [...html.matchAll(/(?:href|src)="(app\/[^"]+)"/g)].map((m) => m[1]);
  const v = (html.match(/app\/store\.js\?v=([^"&]+)/) || [])[1] || "0";
  const urls = ["manifest.webmanifest", ...files, ...DATA.map((d) => `data/${d}.json?v=${v}`)];
  await Promise.all(urls.map((u) => fetch(u).then((r) => (r.ok ? putShell(new Request(new URL(u, self.registration.scope)), r) : null)).catch(() => {})));
}
self.addEventListener("install", (e) => {
  self.skipWaiting();
  e.waitUntil(precache().catch(() => {}));
});

self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("wfh-") && ![SHELL, IMG].includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

function withTimeout(p, ms) {
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]);
}

// Alte Versionen derselben Datei (?v=43 neben ?v=44) aufräumen
async function putShell(req, res) {
  const cache = await caches.open(SHELL);
  const url = new URL(req.url);
  if (url.search) {
    for (const old of await cache.keys()) {
      const u = new URL(old.url);
      if (u.pathname === url.pathname && u.search !== url.search) await cache.delete(old);
    }
  }
  await cache.put(req, res);
}

async function networkFirst(req, fallbackUrl) {
  try {
    const res = await withTimeout(fetch(req), 3000);
    if (res.ok) putShell(req, res.clone());
    return res;
  } catch {
    const cache = await caches.open(SHELL);
    return (await cache.match(req, { ignoreSearch: true })) || (fallbackUrl && (await cache.match(fallbackUrl))) || Response.error();
  }
}

async function staleWhileRevalidate(e, req) {
  const cache = await caches.open(SHELL);
  const hit = await cache.match(req);
  const net = fetch(req).then((res) => { if (res.ok) return putShell(req, res.clone()).then(() => res); return res; });
  if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
  return net;
}

async function image(req) {
  const cache = await caches.open(IMG);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok || res.type === "opaque") {
    await cache.put(req, res.clone());
    const keys = await cache.keys();
    for (const k of keys.slice(0, Math.max(0, keys.length - IMG_MAX))) await cache.delete(k);
  }
  return res;
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    const scope = new URL(self.registration.scope);
    if (req.mode === "navigate" || url.pathname === scope.pathname || url.pathname.endsWith("/index.html")) return e.respondWith(networkFirst(req, "./"));
    if (url.pathname.endsWith("/data/changelog.json") || url.pathname.endsWith("/sw.js")) return e.respondWith(networkFirst(req));
    return e.respondWith(staleWhileRevalidate(e, req));
  }
  if (url.hostname === "cdn.warframestat.us") return e.respondWith(image(req).catch(() => Response.error()));
});

// ---------- Push-Benachrichtigungen (Dienst scripts/notify.js auf GitHub, Dez 2026) ----------
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { title: "WarframeHelper", body: e.data ? e.data.text() : "" }; }
  e.waitUntil(self.registration.showNotification(d.title || "WarframeHelper", {
    body: d.body || "",
    tag: d.tag || undefined,
    icon: "app/icon-180.png",
    badge: "app/icon-180.png",
    data: { url: d.url || "#/live" },
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const target = new URL("./" + (e.notification.data?.url || "#/live"), self.registration.scope).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const w of wins) {
      if (w.url.startsWith(self.registration.scope)) { await w.focus(); try { await w.navigate(target); } catch { w.postMessage({ type: "wfh-open", url: target }); } return; }
    }
    await self.clients.openWindow(target);
  })());
});
