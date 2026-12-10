// Holt das Profil von api.warframe.com (von deinem Anschluss aus, das blockt der Server nicht)
// und lädt den Stand optional als profile.json auf den Branch "data" deines GitHub-Repos.

const PROFILE_URL = "https://api.warframe.com/cdn/getProfileViewingData.php?playerId=";
const DEFAULTS = { playerId: "", repo: "MrOctoGram/WarframeHelper", branch: "data", githubToken: "", lastHash: "", lastSync: "" };

async function getSettings() {
  return { ...DEFAULTS, ...(await chrome.storage.local.get(Object.keys(DEFAULTS))) };
}

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function toBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

async function gh(settings, path, init = {}) {
  const res = await fetch(`https://api.github.com/repos/${settings.repo}${path}`, {
    cache: "no-store", // sonst kommt ein veralteter Datei-Stand (SHA) zurück und das Speichern scheitert mit 409
    ...init,
    headers: {
      Authorization: `Bearer ${settings.githubToken}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  if (!res.ok && res.status !== 404) throw new Error(`GitHub ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res;
}

async function ensureBranch(settings) {
  const res = await gh(settings, `/branches/${encodeURIComponent(settings.branch)}`);
  if (res.ok) return;
  const main = await (await gh(settings, "/git/ref/heads/main")).json();
  await gh(settings, "/git/refs", {
    method: "POST",
    body: JSON.stringify({ ref: `refs/heads/${settings.branch}`, sha: main.object.sha }),
  });
}

async function uploadSnapshot(settings, profileText, hash) {
  if (!settings.githubToken) return { status: "off", message: "Kein GitHub-Token hinterlegt, Stand wird nicht fürs Handy gesichert." };
  if (hash === settings.lastHash) return { status: "unchanged", message: "Keine Änderung seit dem letzten Sichern.", lastSync: settings.lastSync };

  await ensureBranch(settings);
  const existing = await gh(settings, `/contents/profile.json?ref=${encodeURIComponent(settings.branch)}`);
  const sha = existing.ok ? (await existing.json()).sha : undefined;

  const fetchedAt = new Date().toISOString();
  const payload = `{"fetchedAt":"${fetchedAt}","profile":${profileText}}`;
  await gh(settings, "/contents/profile.json", {
    method: "PUT",
    body: JSON.stringify({ message: `Profil aktualisiert (${fetchedAt})`, content: toBase64(payload), branch: settings.branch, ...(sha ? { sha } : {}) }),
  });
  await chrome.storage.local.set({ lastHash: hash, lastSync: fetchedAt });
  return { status: "uploaded", message: "Stand fürs Handy gesichert.", lastSync: fetchedAt };
}

async function getProfile() {
  const settings = await getSettings();
  if (!/^[0-9a-f]{24}$/.test(settings.playerId)) throw new Error("Keine gültige Account-ID hinterlegt. Bitte in den Einstellungen der Erweiterung eintragen.");

  const res = await fetch(PROFILE_URL + settings.playerId, { cache: "no-store" });
  if (!res.ok) throw new Error(`Warframe-Server antwortet mit ${res.status}`);
  const text = await res.text();
  const data = JSON.parse(text);
  const fetchedAt = new Date().toISOString();

  let sync;
  try {
    sync = await uploadSnapshot(settings, text, await sha256(text));
  } catch (e) {
    sync = { status: "error", message: String(e.message || e) };
  }
  return { ok: true, fetchedAt, data, sync };
}

// Speichert Daten aus der App auf dem Branch "data" (fürs Handy). Nur diese Dateien sind erlaubt:
const SAVE_FILES = {
  "owned-relics.json": { max: 200000, message: "Relikt-Bestand aktualisiert" },
  "owned-parts.json": { max: 200000, message: "Teile-Bestand aktualisiert" },
  "market-prices.json": { max: 300000, message: "Platin-Preise aktualisiert" },
};

async function saveData(file, content) {
  const rule = SAVE_FILES[file];
  if (!rule) return { ok: false, error: "Datei nicht erlaubt" };
  const settings = await getSettings();
  if (!settings.githubToken) return { ok: false, error: "Kein GitHub-Token hinterlegt" };
  const text = JSON.stringify(content);
  if (text.length > rule.max) return { ok: false, error: "Daten zu groß" };
  await ensureBranch(settings);
  const existing = await gh(settings, `/contents/${file}?ref=${encodeURIComponent(settings.branch)}`);
  const sha = existing.ok ? (await existing.json()).sha : undefined;
  await gh(settings, `/contents/${file}`, {
    method: "PUT",
    body: JSON.stringify({ message: rule.message, content: toBase64(text), branch: settings.branch, ...(sha ? { sha } : {}) }),
  });
  return { ok: true };
}

// Platin-Preise von warframe.market: günstigstes Verkaufsangebot (PC) je Item.
// Nur lesend, öffentliche Schnittstelle, höchstens ~3 Abfragen pro Sekunde.
async function marketPrices(slugs) {
  const out = {};
  for (const slug of (slugs || []).slice(0, 150)) {
    if (!/^[a-z0-9_]+$/.test(slug)) continue;
    try {
      const res = await fetch(`https://api.warframe.market/v2/orders/item/${slug}/top`, { headers: { Platform: "pc", Language: "en" } });
      if (res.ok) {
        const d = (await res.json()).data || {};
        const sell = (d.sell || []).map((o) => o.platinum).sort((a, b) => a - b);
        const buy = (d.buy || []).map((o) => o.platinum).sort((a, b) => b - a);
        out[slug] = { sell: sell[0] ?? null, buy: buy[0] ?? null };
      } else out[slug] = null;
    } catch {
      out[slug] = null;
    }
    await new Promise((r) => setTimeout(r, 350));
  }
  return { ok: true, prices: out, at: new Date().toISOString() };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "marketPrices") {
    marketPrices(msg.slugs).then(sendResponse).catch((e) => sendResponse({ ok: false, error: String(e.message || e) }));
    return true;
  }
  if (msg?.type === "saveData" || msg?.type === "saveRelics") {
    saveData(msg.file || "owned-relics.json", msg.content)
      .then(sendResponse)
      .catch((e) => sendResponse({ ok: false, error: String(e.message || e) }));
    return true;
  }
  if (msg?.type !== "getProfile") return false;
  getProfile()
    .then(sendResponse)
    .catch((e) => sendResponse({ ok: false, error: String(e.message || e) }));
  return true; // Antwort kommt asynchron
});
