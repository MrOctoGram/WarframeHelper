// Benachrichtigungs-Dienst (läuft alle 10 Minuten auf GitHub, .github/workflows/notify.yml), Dez 2026.
// Liest vom Branch data:
//   watch.json       Was dir fehlt, Schmiede, Einstellungen (schreibt die App, app/live.js)
//   push-subs.json   Geräte, die Benachrichtigungen wollen (Web-Push, schreibt die App)
//   notify-state.json Was schon verschickt wurde (schreibt nur dieser Dienst)
// Holt den Weltzustand von api.warframestat.us, sucht mit app/worldwatch.js, was für dich ist, und schickt neue Sachen
// per Web-Push. Geheimer Schlüssel: Secret VAPID_PRIVATE_KEY (der öffentliche steht in app/live.js).
// Aufruf: node scripts/notify.js <Ordner mit dem Branch data> [--dry]
"use strict";
const fs = require("fs");
const path = require("path");
const W = require("../app/worldwatch.js");

const ROOT = path.join(__dirname, "..");
const DATA = process.argv[2] || "data-branch";
const DRY = process.argv.includes("--dry");
const MAX_PER_RUN = 4;
const QUIET = [23, 8]; // nachts still (Uhrzeit Berlin)

const readJson = (f, fallback) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch { return fallback; } };
const writeJson = (f, d) => fs.writeFileSync(f, JSON.stringify(d, null, 1) + "\n");
const log = (...a) => console.log(...a);

async function get(url, as = "json", tries = 3) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { headers: { "User-Agent": "WarframeHelper-notify" }, signal: AbortSignal.timeout(20000) });
      if (res.ok) return as === "json" ? await res.json() : await res.text();
      log(`${url}: HTTP ${res.status}`);
    } catch (e) { log(`${url}: ${e.message}`); }
    await new Promise((r) => setTimeout(r, 3000 * (i + 1)));
  }
  return null;
}

// Übersetzung englisch → deutsch wie glossCell in der App (ganzer Text oder "Knoten (Planet)")
function translator() {
  const g = readJson(path.join(ROOT, "data/glossary-de.json"), {}).terms || {};
  return (text) => {
    if (!text) return "";
    if (g[text]) return g[text];
    const m = String(text).match(/^(.*?)\s*\(([^)]+)\)$/);
    if (m && g[m[1]]) return `${g[m[1]]} (${g[m[2]] || m[2]})`;
    return text;
  };
}

function berlinHour(now) { return Number(new Date(now).toLocaleString("en-GB", { hour: "2-digit", hour12: false, timeZone: "Europe/Berlin" })); }
const quietNow = (now) => { const h = berlinHour(now); return h >= QUIET[0] || h < QUIET[1]; };

async function main() {
  const now = Date.now();
  const watch = readJson(path.join(DATA, "watch.json"), null);
  const subsFile = path.join(DATA, "push-subs.json");
  const subs = readJson(subsFile, { subs: [] });
  const stateFile = path.join(DATA, "notify-state.json");
  const st = readJson(stateFile, { sent: {}, welcomed: [] });
  st.sent ||= {}; st.welcomed ||= [];
  if (!subs.subs?.length) return log("Keine Geräte angemeldet, nichts zu tun.");
  if (!watch) return log("watch.json fehlt (App einmal öffnen), nichts zu tun.");

  const priv = process.env.VAPID_PRIVATE_KEY;
  const pub = (fs.readFileSync(path.join(ROOT, "app/live.js"), "utf8").match(/VAPID_PUBLIC = "([^"]+)"/) || [])[1];
  if (!priv && !DRY) return log("Secret VAPID_PRIVATE_KEY fehlt: Benachrichtigungen können nicht verschickt werden.");
  let webpush = null;
  if (!DRY) { webpush = require("web-push"); webpush.setVapidDetails("https://mroctogram.github.io/WarframeHelper/", pub, priv); }

  const gone = new Set();
  async function send(sub, msg) {
    if (DRY) { log(`[dry] → ${sub.device}: ${msg.title} | ${msg.body}`); return true; }
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, JSON.stringify(msg), { TTL: msg.ttl || 6 * 3600, urgency: "normal" });
      return true;
    } catch (e) {
      log(`Senden an ${sub.device} (${sub.id}) fehlgeschlagen: ${e.statusCode || ""} ${e.body || e.message}`);
      if (e.statusCode === 404 || e.statusCode === 410) gone.add(sub.id);
      return false;
    }
  }

  // Begrüßung für neue Geräte (auch nachts: Rückmeldung, dass es klappt)
  for (const s of subs.subs) {
    if (st.welcomed.includes(s.id)) continue;
    if (await send(s, { title: "Benachrichtigungen sind an", body: "Du bekommst eine Nachricht, wenn im Spiel etwas live geht, das dir fehlt. Nachts bleibt es still.", url: "#/benachrichtigungen", tag: "wfh-welcome" })) st.welcomed.push(s.id);
  }

  const world = process.env.WORLD_FILE ? readJson(process.env.WORLD_FILE, null) : await get("https://api.warframestat.us/pc/?language=de"); // WORLD_FILE nur für Tests
  if (!world) { log("Weltzustand nicht erreichbar, nächster Versuch in 10 Minuten."); return finish(); }
  const prefs = { ...W.defaults(), ...(watch.prefs || {}) };
  let arbys = null;
  if (prefs.arbitration) { const t = await get("https://browse.wf/arbys.txt", "text", 2); if (t) arbys = W.parseArbys(t, now, 1); }
  const nodes = readJson(path.join(ROOT, "data/missions.json"), {}).nodes || {};
  const events = W.events(world, watch, { nodes, tr: translator(), arbys, now }).filter((e) => e.on && !st.sent[e.id]);
  log(`${events.length} neue Ereignisse für dich.`);
  if (events.length && quietNow(now)) { log("Nachtruhe: verschicke später."); return finish(); }

  const batch = events.slice(0, MAX_PER_RUN);
  const rest = events.slice(MAX_PER_RUN);
  const msgs = batch.map((e) => ({ title: e.title, body: e.body, url: e.url, tag: e.id.slice(0, 60), ttl: e.until ? Math.max(600, Math.floor((new Date(e.until) - now) / 1000)) : 6 * 3600 }));
  if (rest.length) msgs.push({ title: `Und ${rest.length} weitere Sache${rest.length > 1 ? "n" : ""} für dich`, body: rest.slice(0, 3).map((e) => e.title).join(" · "), url: "#/live", tag: "wfh-more" });
  for (const m of msgs) {
    let ok = false;
    for (const s of subs.subs) if (!gone.has(s.id)) ok = (await send(s, m)) || ok;
    if (!ok) log(`Nicht zugestellt: ${m.title}`);
  }
  for (const e of events) st.sent[e.id] = now; // auch die gebündelten gelten als verschickt
  return finish();

  function finish() {
    // Alte Einträge nach 14 Tagen vergessen
    for (const [k, t] of Object.entries(st.sent)) if (now - t > 14 * 864e5) delete st.sent[k];
    if (gone.size) {
      subs.subs = subs.subs.filter((s) => !gone.has(s.id));
      st.welcomed = st.welcomed.filter((id) => !gone.has(id));
      if (!DRY) writeJson(subsFile, { ...subs, updatedAt: new Date().toISOString() });
      log(`${gone.size} abgemeldete Geräte entfernt.`);
    }
    if (!DRY) writeJson(stateFile, st);
  }
}

main().catch((e) => { console.error(e); process.exitCode = 0; });
