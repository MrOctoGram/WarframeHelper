// WarframeHelper: Mastery-Übersicht.
// Datenquellen:
//  1. Live über die Chrome-Erweiterung "WarframeHelper Bridge" (am PC)
//  2. Sonst der zuletzt am PC gesicherte Stand von GitHub (Branch "data", z. B. am iPhone)
//  3. Offline: letzter Stand aus dem Browser-Speicher
(() => {
  "use strict";

  const SNAPSHOT_URL = "https://raw.githubusercontent.com/MrOctoGram/WarframeHelper/data/profile.json";
  const IMG_BASE = "https://cdn.warframestat.us/img/";
  const CACHE_KEY = "wfh.profile.v1";
  const OWNED_URL = "https://raw.githubusercontent.com/MrOctoGram/WarframeHelper/data/owned-relics.json";
  const OWNED_KEY = "wfh.ownedRelics.v1";
  const PARTS_URL = "https://raw.githubusercontent.com/MrOctoGram/WarframeHelper/data/owned-parts.json";
  const PARTS_KEY = "wfh.ownedParts.v1";
  const MT_KEY = "wfh.wikiMT.v1"; // maschinelle Notfall-Übersetzungen (nur PC), nach Text-Prüfsumme
  const ERAS = ["Lith", "Meso", "Neo", "Axi", "Requiem"];
  const PAGE_SIZE = 60;

  const $ = (sel) => document.querySelector(sel);
  const state = {
    items: [],
    profile: null, // { name, mr, xp: {id: xp}, fetchedAt, source }
    status: "missing",
    group: "Alle",
    search: "",
    onlyUnlocked: true,
    sort: "value",
    shown: PAGE_SIZE,
    farm: null, // Farm-Hinweise pro Item, wird nachgeladen
    open: new Set(), // aufgeklappte Items
    view: "mastery",
    relics: null,
    relicQuery: "",
    owned: { counts: {}, updatedAt: "" }, // Relikt-Bestand, von Hand gepflegt
    ownedFilter: "current",
    ownedSearch: "",
    ownedOpen: new Set(),
    ownedSync: "",
    parts: { have: {}, updatedAt: "" }, // abgehakte Bauteile: "itemId|Part" -> Anzahl
    partsSync: "",
    partsSearch: "",
    partsGroup: "Alle",
    partsSort: "close",
    partsOpen: new Set(),
    glossary: null, // offizielle deutsche Begriffe (englisch -> deutsch)
    wikiDe: null, // einmalig übersetzte Wiki-Abschnitte
  };

  const PART_DE = { Blueprint: "Blaupause", Chassis: "Chassis", Neuroptics: "Neuroptik", Systems: "Systeme", Item: "Item", Barrel: "Lauf", Receiver: "Gehäuse", Stock: "Schaft", Blade: "Klinge", Handle: "Griff", Hilt: "Heft", Head: "Kopf", Link: "Verbindung", Grip: "Griff", String: "Sehne", Upper_Limb: "Oberer Wurfarm", Lower_Limb: "Unterer Wurfarm", Carapace: "Panzer", Cerebrum: "Großhirn"};
  const HOW_ICON = { relic: "◆", vaulted: "🔒", drop: "•" };

  // ---------- Mastery-Rechnung ----------
  // Rang aus Erfahrung: Warframes & Co. 1000 * Rang², Waffen 500 * Rang².
  // Mastery-Punkte pro Rang: Warframes & Co. 200, Waffen 100.
  function evaluate(item, xp) {
    const base = item.frame ? 1000 : 500;
    const perRank = item.frame ? 200 : 100;
    const rank = xp ? Math.min(item.cap, Math.floor(Math.sqrt(xp / base))) : 0;
    const max = item.cap * perRank;
    const earned = rank * perRank;
    const status = xp === undefined ? "missing" : rank >= item.cap ? "done" : "progress";
    return { rank, max, earned, open: max - earned, status };
  }

  // ---------- Profil laden ----------
  function compactProfile(raw, fetchedAt, source) {
    const r = raw.Results?.[0] || {};
    const xp = {};
    for (const e of r.LoadOutInventory?.XPInfo || []) xp[e.ItemType] = e.XP;
    // DisplayName enthält ein Plattform-Symbol aus dem privaten Unicode-Bereich, das ohne Spiel-Schrift als Kästchen erscheint.
    const name = (r.DisplayName || "?").replace(/[\uE000-\uF8FF]/g, "").trim();
    return { name, mr: r.PlayerLevel ?? 0, xp, fetchedAt, source };
  }

  function bridgeAvailable() {
    return new Promise((resolve) => {
      if (document.documentElement.dataset.wfhBridge) return resolve(true);
      const onMsg = (e) => {
        if (e.source === window && e.data?.source === "wfh-ext" && e.data.type === "ready") {
          window.removeEventListener("message", onMsg);
          resolve(true);
        }
      };
      window.addEventListener("message", onMsg);
      window.postMessage({ source: "wfh-page", type: "ping" }, location.origin);
      setTimeout(() => { window.removeEventListener("message", onMsg); resolve(false); }, 700);
    });
  }

  function fetchViaBridge() {
    return new Promise((resolve, reject) => {
      const requestId = String(Math.random());
      const onMsg = (e) => {
        const d = e.data;
        if (e.source !== window || d?.source !== "wfh-ext" || d.type !== "profile" || d.requestId !== requestId) return;
        window.removeEventListener("message", onMsg);
        d.ok ? resolve(d) : reject(new Error(d.error || "Erweiterung meldet einen Fehler"));
      };
      window.addEventListener("message", onMsg);
      window.postMessage({ source: "wfh-page", type: "getProfile", requestId }, location.origin);
      setTimeout(() => { window.removeEventListener("message", onMsg); reject(new Error("Erweiterung antwortet nicht")); }, 30000);
    });
  }

  async function fetchSnapshot() {
    const res = await fetch(`${SNAPSHOT_URL}?t=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`Gesicherter Stand nicht gefunden (${res.status})`);
    return res.json();
  }

  async function loadProfile() {
    setBusy(true);
    try {
      if (await bridgeAvailable()) {
        const d = await fetchViaBridge();
        state.profile = compactProfile(d.data, d.fetchedAt, "live");
        state.profile.sync = d.sync;
      } else {
        const snap = await fetchSnapshot();
        state.profile = compactProfile(snap.profile, snap.fetchedAt, "snapshot");
      }
      localStorage.setItem(CACHE_KEY, JSON.stringify(state.profile));
    } catch (err) {
      const cached = localStorage.getItem(CACHE_KEY);
      if (cached) {
        state.profile = { ...JSON.parse(cached), source: "cache", error: err.message };
      } else {
        state.profile = null;
        renderSource(err.message);
        setBusy(false);
        return;
      }
    }
    setBusy(false);
    render();
  }

  // ---------- Anzeige ----------
  function setBusy(on) {
    $("#refresh").classList.toggle("spin", on);
    $("#refresh").disabled = on;
  }

  const fmtTime = (iso) => {
    const d = new Date(iso);
    const today = new Date().toDateString() === d.toDateString();
    return today
      ? `heute, ${d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}`
      : d.toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  };
  const fmt = (n) => n.toLocaleString("de-DE");

  function renderSource(error) {
    const el = $("#source");
    const p = state.profile;
    if (!p) {
      el.innerHTML = `<span class="dot err"></span>Keine Daten: ${escapeHtml(error || "")}. Am PC mit der Chrome-Erweiterung öffnen, um den ersten Stand zu holen.`;
      return;
    }
    if (p.source === "live") {
      const sync = p.sync?.status === "error" ? ` · Handy-Stand nicht gesichert: ${escapeHtml(p.sync.message)}` : "";
      el.innerHTML = `<span class="dot live"></span>Live über die Erweiterung, ${fmtTime(p.fetchedAt)}${sync}`;
    } else if (p.source === "snapshot") {
      el.innerHTML = `<span class="dot snap"></span>Letzter Stand vom PC: ${fmtTime(p.fetchedAt)}`;
    } else if (!p.error) {
      el.innerHTML = `<span class="dot snap"></span>Gespeicherter Stand vom ${fmtTime(p.fetchedAt)}, lade aktuellen …`;
    } else {
      el.innerHTML = `<span class="dot err"></span>Offline, gespeicherter Stand: ${fmtTime(p.fetchedAt)} (${escapeHtml(p.error || "")})`;
    }
  }

  function computeAll() {
    const xp = state.profile?.xp || {};
    return state.items.map((it) => ({ ...it, ...evaluate(it, xp[it.id]) }));
  }

  function renderStats(all) {
    const done = all.filter((i) => i.status === "done").length;
    const progress = all.filter((i) => i.status === "progress").length;
    const missing = all.filter((i) => i.status === "missing").length;
    const earned = all.reduce((s, i) => s + i.earned, 0);
    const open = all.reduce((s, i) => s + i.open, 0);
    const mr = state.profile.mr;
    const pct = Math.round((done / all.length) * 100);
    $("#stats").innerHTML = `
      <div class="stat"><div class="k">Gemeistert</div><div class="v">${done}<span class="s"> / ${all.length}</span></div>
        <div class="bar"><i style="width:${pct}%"></i></div></div>
      <div class="stat"><div class="k">Fehlend</div><div class="v">${missing}</div><div class="s">noch nie besessen</div></div>
      <div class="stat"><div class="k">In Arbeit</div><div class="v">${progress}</div><div class="s">besessen, nicht max.</div></div>
      <div class="stat"><div class="k">Offene Item-Mastery</div><div class="v">${fmt(open)}</div><div class="s">${fmt(earned)} schon aus Items</div></div>`;
    $("#player").textContent = `${state.profile.name} · MR ${mr}`;
  }

  function renderGroups(all) {
    const counts = {};
    for (const i of all) if (matchesStatus(i)) counts[i.group] = (counts[i.group] || 0) + 1;
    const groups = ["Alle", ...Object.keys(counts).sort((a, b) => counts[b] - counts[a])];
    if (!groups.includes(state.group)) state.group = "Alle";
    const total = Object.values(counts).reduce((s, n) => s + n, 0);
    $("#groups").innerHTML = groups
      .map((g) => `<button class="chip${g === state.group ? " on" : ""}" data-group="${escapeHtml(g)}">${escapeHtml(g)}<small>${g === "Alle" ? total : counts[g]}</small></button>`)
      .join("");
  }

  const matchesStatus = (i) => state.status === "all" || i.status === state.status;

  function renderList(all) {
    const q = state.search.trim().toLowerCase();
    let list = all.filter(
      (i) =>
        matchesStatus(i) &&
        (state.group === "Alle" || i.group === state.group) &&
        (!state.onlyUnlocked || i.mr <= state.profile.mr) &&
        (!q || i.name.toLowerCase().includes(q))
    );
    const sorters = {
      value: (a, b) => b.open - a.open || a.name.localeCompare(b.name, "de"),
      name: (a, b) => a.name.localeCompare(b.name, "de"),
      new: (a, b) => (b.released || "").localeCompare(a.released || "") || a.name.localeCompare(b.name, "de"),
    };
    list.sort(sorters[state.sort]);

    if (!list.length) {
      $("#list").innerHTML = `<div class="empty">Nichts gefunden. ${state.status === "missing" ? "Vielleicht ist hier schon alles erledigt?" : ""}</div>`;
      return;
    }
    const visible = list.slice(0, state.shown);
    $("#list").innerHTML =
      visible.map(itemHtml).join("") +
      (list.length > visible.length ? `<button class="more" id="more">${list.length - visible.length} weitere anzeigen</button>` : "");
  }

  function itemHtml(i) {
    const pct = Math.round((i.rank / i.cap) * 100);
    const tags = [
      `<span class="tag">${escapeHtml(i.group)}</span>`,
      i.prime ? `<span class="tag prime">Prime${i.vaulted ? " · Vault" : ""}</span>` : "",
      i.mr > state.profile.mr ? `<span class="tag lock">ab MR ${i.mr}</span>` : i.mr ? `<span class="tag">MR ${i.mr}</span>` : "",
      i.cap > 30 ? `<span class="tag">Rang ${i.cap}</span>` : "",
      (() => { const pr = i.status === "missing" && partProgress(i); return pr && pr.have ? `<span class="tag parts">${pr.have}/${pr.need} Teile</span>` : ""; })(),
    ].join("");
    const img = i.img ? `<img loading="lazy" src="${IMG_BASE}${encodeURIComponent(i.img)}" alt="" onerror="this.style.visibility='hidden'">` : "<img alt=''>";
    const name = i.wiki ? `<a href="${escapeHtml(i.wiki)}" target="_blank" rel="noopener">${escapeHtml(i.name)}</a>` : escapeHtml(i.name);
    const statusLine = i.status === "missing" ? "nicht im Besitz" : `Rang ${i.rank}/${i.cap}`;
    const open = state.open.has(i.id);
    return `<div class="item${open ? " open" : ""}" data-id="${escapeHtml(i.id)}">${img}
      <div><div class="n">${name}</div><div class="m">${statusLine}</div><div class="tags">${tags}</div>
      ${i.status === "progress" ? `<div class="bar"><i style="width:${pct}%"></i></div>` : ""}</div>
      <div class="pts"><b>${i.open ? "+" + fmt(i.open) : "✓"}</b>${i.open ? "Mastery" : ""}</div>
      ${open ? farmHtml(i) : ""}</div>`;
  }

  function farmHtml(i) {
    if (!state.farm) return `<div class="farm">Farm-Hinweise werden geladen …</div>`;
    const f = state.farm[i.id];
    const wiki = i.wiki ? ` <a href="${escapeHtml(i.wiki)}" target="_blank" rel="noopener">Wiki öffnen</a>` : "";
    if (i.status !== "missing") {
      return `<div class="farm"><div class="hint">${i.status === "done" ? "Schon gemeistert." : `Du besitzt es schon. Noch ${i.cap - i.rank} Ränge leveln, z. B. in einer Überleben-Mission mit Nekros oder Ember.`}</div></div>`;
    }
    const market = f?.market
      ? `<div class="market">Markt: ${f.market.credits ? `Blaupause für ${fmt(f.market.credits)} Credits` : ""}${f.market.credits && f.market.platinum ? " · " : ""}${f.market.platinum ? `fertig für ${fmt(f.market.platinum)} Platin` : ""}</div>`
      : "";
    const parts = (f?.parts || [])
      .map((p) => {
        const name = partDe(p);
        const c = partCount(i.id, p);
        if (c >= (p.count || 1)) return `<div class="part"><div class="pn">✓ ${escapeHtml(name)} <span class="muted">hast du (${c}×)</span></div></div>`;
        const opts = p.options
          .map((o, idx) => `<li class="${idx ? "alt" : "best"}">${escapeHtml(o.text)}${o.tip ? `<span class="tip">Tipp: ${escapeHtml(o.tip)}</span>` : ""}</li>`)
          .join("");
        return `<div class="part"><div class="pn">${HOW_ICON[p.how] || ""} ${escapeHtml(name)}${p.count > 1 ? ` ×${p.count}` : ""}</div>${p.how === "unknown" ? `<div class="m">Fundort: siehe Wiki-Text unten</div>` : `<ul>${opts}</ul>`}</div>`;
      })
      .join("");
    const relicNote = f?.parts.some((p) => p.how === "relic") ? " Relikte danach in einer Void-Riss-Mission öffnen, welche Belohnung du nimmst, zeigt der Tab „Relikte“." : "";
    const summary = parts || market
      ? `${parts}${market}<div class="src">Beste Option zuerst, Überleben und Verteidigung bevorzugt.${relicNote}</div>`
      : `<div class="hint">Keine Drop-Daten in der Datenbank, siehe Wiki unten.</div>`;
    return `<div class="farm">${summary}<div class="wiki-acq" data-wiki="${escapeHtml(i.wiki || "")}">${wikiAcqHtml(i)}</div></div>`;
  }

  // ---------- Wiki: Abschnitt "Acquisition" live laden und auf Deutsch zeigen ----------
  // Die Texte sind einmalig übersetzt (data/wiki-de.json, offizielle Begriffe aus den Spieldaten).
  // Prüfsumme des englischen Texts: Ändert sich das Wiki, gibt es einen Hinweis.
  const wikiCache = new Map();
  function wikiPage(url) {
    try { return decodeURIComponent(new URL(url).pathname.replace(/^\/w\//, "")); } catch { return null; }
  }
  const SKIP_HEADINGS = /^(Vaultings?|History|Vaulted|Trivia|Notes|Patch History|Unvaultings?|Prime Resurgence)$/i;
  function cleanText(s) {
    return s.replace(/(\d[\d,.]*) (Standing|Credits|Platinum|Ducats|Aya|Regal Aya|Endo|Kuva) \1\b/g, "$1 $2").replace(/\b(\d[\d,.]*) \1\b/g, "$1").trim();
  }
  function fnv(text) {
    let h = 0x811c9dc5;
    for (const b of new TextEncoder().encode(text)) { h ^= b; h = Math.imul(h, 0x01000193) >>> 0; }
    return h.toString(16).padStart(8, "0");
  }
  // Gleiche Zerlegung wie beim Übersetzen: Absätze, Listenpunkte, Zwischenüberschriften, Tabellen.
  function extractAcq(html) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const heading = doc.getElementById("Acquisition") || doc.getElementById("Acquiring");
    if (!heading) return null;
    const box = doc.createElement("div");
    let n = (heading.closest(".mw-heading") || heading).nextElementSibling;
    while (n && !n.matches("h2, .mw-heading2")) { box.appendChild(n.cloneNode(true)); n = n.nextElementSibling; }
    box.querySelectorAll(".mw-editsection, sup, style, script, img, .navbox, .tooltip-content").forEach((x) => x.remove());
    const clean = (t) => t.replace(/\s+/g, " ").trim();
    const raw = [];
    box.querySelectorAll("h3,h4,p,li,table").forEach((el) => {
      if (el.tagName !== "TABLE" && el.closest("table")) return;
      if (el.tagName !== "LI" && el.closest("li")) return;
      if (el.tagName === "TABLE") {
        const rows = [...el.querySelectorAll("tr")].map((tr) => [...tr.children].map((c) => clean(c.textContent))).filter((r) => r.some(Boolean));
        if (rows.length) raw.push({ tb: rows.slice(0, 15) });
        return;
      }
      const t = clean(el.textContent);
      if (t) raw.push({ t: el.tagName.toLowerCase(), x: t });
    });
    const blocks = [], eng = [], tables = [];
    let skip = false;
    raw.forEach((b, k) => {
      if (b.tb) { if (!skip) { blocks.push({ tb: tables.length }); tables.push(b.tb); } return; }
      let x = b.x;
      if (b.t === "h3" || b.t === "h4") {
        skip = SKIP_HEADINGS.test(x);
        if (!skip) { blocks.push({ h: x }); eng.push("h:" + x); }
        return;
      }
      if (skip || x.startsWith("All drop rates data")) return;
      if (b.t === "li") for (const later of raw.slice(k + 1, k + 12)) if (later.x && later.x !== x && x.includes(later.x)) x = x.replace(later.x, "");
      x = cleanText(x);
      if (!x) return;
      blocks.push({ [b.t]: x });
      eng.push(b.t + ":" + x);
    });
    return { blocks, tables, hash: eng.length ? fnv(eng.join("\n")) : null };
  }

  // Offizielle Begriffe: ganze Zelle oder einzelne Begriffe im Text ersetzen.
  let glossRx = null;
  function glossary() {
    const g = state.glossary || {};
    if (!glossRx && state.glossary) {
      const keys = Object.keys(g).filter((k) => k.length > 3 && /^[A-Z]/.test(k) && g[k] !== k).sort((a, b) => b.length - a.length);
      glossRx = new RegExp("\\b(" + keys.map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") + ")\\b", "g");
    }
    return g;
  }
  function glossCell(text) {
    const g = glossary();
    if (g[text]) return g[text];
    const m = text.match(/^(.*?)\s*\(([^)]+)\)$/); // "Mot (Void)" o. ä.
    if (m && g[m[1]]) return `${g[m[1]]} (${g[m[2]] || m[2]})`;
    return glossRx ? text.replace(glossRx, (t) => g[t] || t).replace(/(\d),(\d{3})/g, "$1.$2").replace(/(\d)\.(\d+) ?%/g, "$1,$2 %") : text;
  }
  function tableHtml(rows) {
    if (!rows) return "";
    const body = rows.slice(0, 12).map((r, idx) => `<tr>${r.map((c) => `<${idx ? "td" : "th"}>${escapeHtml(glossCell(c))}</${idx ? "td" : "th"}>`).join("")}</tr>`).join("");
    return `<div class="wtable"><table>${body}</table>${rows.length > 12 ? `<div class="muted">… ${rows.length - 12} weitere Zeilen im Wiki</div>` : ""}</div>`;
  }
  function blocksHtml(blocks, tables) {
    let html = "", list = [];
    const flush = () => { if (list.length) { html += `<ul class="wul">${list.join("")}</ul>`; list = []; } };
    for (const b of blocks) {
      if (b.li != null) { list.push(`<li>${escapeHtml(b.li)}</li>`); continue; }
      flush();
      if (b.p != null) html += `<p>${escapeHtml(b.p)}</p>`;
      else if (b.h != null) html += `<div class="wh">${escapeHtml(b.h)}</div>`;
      else if (b.tb != null) html += tableHtml(tables[b.tb]);
    }
    flush();
    return html;
  }

  function wikiAcqHtml(i) {
    const page = i.wiki && wikiPage(i.wiki);
    if (!page) return "";
    if (!wikiCache.has(page)) loadWikiAcq(page);
    const entry = wikiCache.get(page);
    const link = `<a href="${escapeHtml(i.wiki)}" target="_blank" rel="noopener">Wiki öffnen</a>`;
    if (!entry) return `<div class="wt">Laut Wiki</div><div class="muted">lädt …</div>`;
    if (entry.error && !entry.de) return `<div class="wt">Laut Wiki</div><div class="muted">Wiki nicht erreichbar. ${link}</div>`;
    const de = state.wikiDe?.[page];
    const live = entry.acq;
    if (!live && !de) return `<div class="wt">Laut Wiki</div><div class="muted">Kein Abschnitt zur Beschaffung gefunden. ${link}</div>`;
    const tables = live?.tables || [];
    // 1) Übersetzung passt zum aktuellen Wiki-Text
    if (de && (!live || !live.hash || de.h === live.hash)) {
      return `<div class="wt">Laut Wiki</div><div class="wtext">${blocksHtml(de.b, tables)}</div><div class="src">Übersetzt mit den offiziellen deutschen Namen aus dem Spiel · ${link}</div>`;
    }
    // 2) Wiki hat sich geändert oder es gibt noch keine Übersetzung
    const mt = live?.hash && mtCache()[live.hash];
    const enHtml = blocksHtml(live.blocks, tables);
    let body, note;
    if (mt) { body = blocksHtml(mt, tables); note = "Maschinell übersetzt (Begriffe aus dem Spiel), weil das Wiki neu ist"; }
    else if (de) { body = blocksHtml(de.b, tables); note = "Das Wiki wurde seit der Übersetzung geändert, Details evtl. veraltet"; }
    else { body = enHtml; note = "Noch nicht übersetzt (englisch)"; }
    const btn = !mt && "Translator" in self ? `<button class="mini" data-mt="${escapeHtml(page)}">Mit Chrome übersetzen</button>` : "";
    return `<div class="wt">Laut Wiki</div><div class="wtext">${body}</div><div class="src">${note} ${btn} · ${link}</div>`;
  }

  async function loadWikiAcq(page) {
    wikiCache.set(page, null);
    const api = "https://wiki.warframe.com/api.php?format=json&origin=*&redirects=1&disablelimitreport=1&action=parse&prop=text&page=" + encodeURIComponent(page);
    try {
      const html = (await (await fetch(api)).json()).parse?.text?.["*"] || "";
      wikiCache.set(page, { acq: extractAcq(html) });
    } catch (e) {
      wikiCache.set(page, { error: String(e), de: !!state.wikiDe?.[page] });
    }
    render();
  }

  // Notlösung am PC: Chrome-Übersetzer, vorher offizielle Begriffe einsetzen. Ergebnis wird gemerkt.
  function mtCache() { try { return JSON.parse(localStorage.getItem(MT_KEY) || "{}"); } catch { return {}; } }
  let translator = null;
  async function machineTranslate(page) {
    const entry = wikiCache.get(page);
    if (!entry?.acq?.hash) return;
    if (!translator) translator = await Translator.create({ sourceLanguage: "en", targetLanguage: "de" });
    const g = glossary();
    const out = [];
    for (const b of entry.acq.blocks) {
      const k = Object.keys(b)[0];
      if (k === "tb") { out.push(b); continue; }
      const pre = glossRx ? b[k].replace(glossRx, (t) => g[t] || t) : b[k];
      out.push({ [k]: (await translator.translate(pre)).replace(/Stehplätze|Stehplatz|stehend/g, "Ansehen") });
    }
    const cache = mtCache();
    cache[entry.acq.hash] = out;
    localStorage.setItem(MT_KEY, JSON.stringify(cache));
    render();
  }

  // ---------- Relikte ----------
  function itemStatusMap() {
    const xp = state.profile?.xp || {};
    const map = {};
    for (const it of state.items) map[it.id] = { item: it, ...evaluate(it, xp[it.id]) };
    return map;
  }

  // Priorität einer Belohnung: 1 = fehlt dir für Mastery, 2 = Forma, 3 = Rest nach Dukaten.
  function rewardValue(rw, statusMap) {
    const st = rw.i ? statusMap[rw.i] : null;
    const part = st ? rewardPart(rw, st.item) : null;
    if (st && st.status === "missing") {
      if (part && partCount(st.item.id, part) >= (part.count || 1)) return { prio: 3, label: `${st.item.name}: ${partDe(part)} hast du schon (${partCount(st.item.id, part)}×)`, cls: "have" };
      const pr = partProgress(st.item);
      const extra = pr && pr.have ? `, ${pr.have}/${pr.need} Teile da` : "";
      return { prio: pr && pr.missing.length === 1 ? 0 : 1, label: `Brauchst du: ${st.item.name}${part ? ` ${partDe(part)}` : ""} (+${fmt(st.open)} Mastery${extra})`, cls: "need" };
    }
    if (/Forma/.test(rw.n)) return { prio: 2, label: "Forma, immer nützlich", cls: "forma" };
    if (st) return { prio: 3, label: st.status === "done" ? `${st.item.name} schon gemeistert` : `${st.item.name} besitzt du schon`, cls: "have" };
    return { prio: 3, label: "kein Mastery-Item", cls: "have" };
  }

  // Belohnung mit deutschem Bauteil-Namen anzeigen ("Lex Prime Lauf")
  function rwName(rw, statusMap) {
    const st = rw.i ? statusMap[rw.i] : null;
    const part = st ? rewardPart(rw, st.item) : null;
    return part ? `${st.item.name} ${partDe(part)}` : rw.n;
  }

  function relicNames(input) {
    return input.split(/[,;]+/).map((x) => x.trim()).filter(Boolean).map((x) => {
      const norm = x.toLowerCase().replace(/\s+relikt|\s+relic/g, "").replace(/\s+/g, " ");
      return Object.keys(state.relics).find((k) => k.toLowerCase() === norm);
    });
  }

  function renderRelics() {
    const box = $("#relic-view");
    if (!state.relics) { box.querySelector("#relic-result").innerHTML = `<div class="empty">Relikt-Daten werden geladen …</div>`; return; }
    const statusMap = itemStatusMap();
    const names = relicNames(state.relicQuery);
    const found = names.filter(Boolean);
    let result = "";
    if (state.relicQuery.trim() && !found.length) result = `<div class="empty">Kein Relikt gefunden. Schreibweise z. B. „Neo C10“ oder „Lith B8, Axi S21“.</div>`;
    if (found.length) {
      const all = [];
      for (const n of found) for (const rw of state.relics[n].rw) all.push({ ...rw, relic: n, val: rewardValue(rw, statusMap) });
      all.sort((a, b) => a.val.prio - b.val.prio || (a.c ?? 99) - (b.c ?? 99) || (b.d || 0) - (a.d || 0));
      const pick = all[0];
      const rows = all.map((rw, idx) => `<div class="rw ${rw.val.cls}${idx === 0 ? " pick" : ""}">
          <div><b>${escapeHtml(rwName(rw, statusMap))}</b>${found.length > 1 ? ` <span class="tag">${escapeHtml(rw.relic)}</span>` : ""}<div class="m">${escapeHtml(rw.val.label)}</div></div>
          <div class="pts">${rw.c != null ? `${String(rw.c).replace(".", ",")} %` : ""}${rw.d ? `<br>${rw.d} Dukaten` : ""}</div></div>`).join("");
      const vaultInfo = found.map((n) => {
        const r = state.relics[n];
        return r.v ? `<div class="m">${escapeHtml(n)}: im Vault, droppt aktuell nicht.</div>`
          : `<div class="m">${escapeHtml(n)} farmen: ${escapeHtml(r.best[0]?.text || "?")}${r.best[0]?.tip ? ` · Tipp: ${escapeHtml(r.best[0].tip)}` : ""}</div>`;
      }).join("");
      result = `<div class="pickbox">Nimm: <b>${escapeHtml(rwName(pick, statusMap))}</b><div class="m">${escapeHtml(pick.val.label)}</div></div>
        <div class="rwlist">${rows}</div>${vaultInfo}
        <div class="src">Reihenfolge: letztes fehlendes Teil eines Items → fehlt dir für Mastery (seltene zuerst) → Forma → Dukaten. Abgehakte Teile aus dem Tab „Teile“ zählen als vorhanden. Plat-Preise kann die Seite ohne Erweiterung nicht abfragen.</div>`;
    }
    box.querySelector("#relic-result").innerHTML = result;

    // Lohnende Relikte zum Farmen: aktuelle Relikte mit Teilen, die dir für Mastery fehlen.
    const worth = Object.entries(state.relics)
      .filter(([, r]) => !r.v)
      .map(([name, r]) => {
        const needed = r.rw.filter((rw) => rewardValue(rw, statusMap).prio <= 1);
        const items = [...new Set(needed.map((rw) => statusMap[rw.i].item.name))];
        return { name, r, needed, items, score: needed.reduce((s, rw) => s + (rw.c || 0), 0) };
      })
      .filter((x) => x.needed.length)
      .sort((a, b) => b.score - a.score)
      .slice(0, 15);
    box.querySelector("#relic-farm").innerHTML = worth.length
      ? worth.map((x) => `<div class="item relic-row" data-relic="${escapeHtml(x.name)}"><div class="rname">${escapeHtml(x.name)}</div>
          <div><div class="n">${x.needed.length} Teil${x.needed.length > 1 ? "e" : ""} für: ${escapeHtml(x.items.join(", "))}</div>
          <div class="m">${escapeHtml(x.r.best[0]?.text || "")}</div>${x.r.best[0]?.tip ? `<div class="tipline">Tipp: ${escapeHtml(x.r.best[0].tip)}</div>` : ""}</div>
          <div class="pts"><b>${Math.round(x.score)} %</b>Chance</div></div>`).join("")
      : `<div class="empty">Keine aktuellen Relikte mit Teilen, die dir fehlen.</div>`;
  }



  // ---------- Teile: Bestand von Hand, "fast fertig", Aufräumen ----------
  const partKey = (id, part) => `${id}|${part}`;
  const partDe = (p) => p.de || PART_DE[p.part] || p.part;
  const partCount = (id, p) => state.parts.have[partKey(id, p.part)] || 0;
  function partsOf(i) { return state.farm?.[i.id]?.parts || []; }
  // Fortschritt eines Items: wie viele der benötigten Teile sind schon da
  function partProgress(i) {
    const parts = partsOf(i);
    if (!parts.length) return null;
    let need = 0, have = 0;
    const missing = [];
    for (const p of parts) {
      const c = Math.min(partCount(i.id, p), p.count || 1);
      need += p.count || 1; have += c;
      if (c < (p.count || 1)) missing.push(p);
    }
    return { need, have, missing };
  }
  // Belohnungsname aus Relikten -> Bauteil ("Lex Prime Barrel" -> Barrel, "Mesa Prime Neuroptics Blueprint" -> Neuroptics)
  function rewardPart(rw, item) {
    if (!item) return null;
    let rest = rw.n.startsWith(item.name + " ") ? rw.n.slice(item.name.length + 1) : null;
    if (!rest) return null;
    if (rest !== "Blueprint") rest = rest.replace(/ Blueprint$/, "");
    return partsOf(item).find((p) => p.part === rest) || null;
  }
  // Dukaten je Bauteil aus den Relikt-Daten
  let ducatMap = null;
  function ducats(item, p) {
    if (!state.relics) return null;
    if (!ducatMap) {
      ducatMap = {};
      for (const r of Object.values(state.relics)) for (const rw of r.rw) if (rw.d) ducatMap[rw.n] = rw.d;
    }
    const base = `${item.name} ${p.part}`;
    return ducatMap[base] || ducatMap[`${base} Blueprint`] || (p.part === "Blueprint" ? ducatMap[`${item.name} Blueprint`] : null) || null;
  }

  async function loadParts() {
    let local = null;
    try { local = JSON.parse(localStorage.getItem(PARTS_KEY) || "null"); } catch {}
    let remote = null;
    try {
      const res = await fetch(`${PARTS_URL}?t=${Date.now()}`, { cache: "no-store" });
      if (res.ok) remote = await res.json();
    } catch {}
    const pick = [local, remote].filter((x) => x && x.have && typeof x.have === "object").sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""))[0];
    if (pick) state.parts = pick;
    render();
  }
  let partsTimer = null;
  function setPart(key, count) {
    const c = Math.max(0, Math.min(99, count | 0));
    if (c) state.parts.have[key] = c; else delete state.parts.have[key];
    state.parts.updatedAt = new Date().toISOString();
    localStorage.setItem(PARTS_KEY, JSON.stringify(state.parts));
    state.partsSync = "Lokal gespeichert …";
    clearTimeout(partsTimer);
    partsTimer = setTimeout(syncParts, 2000);
    renderParts();
  }
  async function syncParts() {
    if (!(await bridgeAvailable())) state.partsSync = "Auf diesem Gerät gespeichert. Fürs iPhone am PC mit der Erweiterung speichern.";
    else {
      const r = await saveViaBridge("owned-parts.json", state.parts);
      state.partsSync = r.ok ? `Gespeichert, auch fürs iPhone (${fmtTime(new Date().toISOString())})` : `Nur lokal gespeichert: ${r.error}`;
    }
    const el = $("#parts-sync");
    if (el) el.textContent = state.partsSync;
  }

  function partRow(i, p, opts = {}) {
    const c = partCount(i.id, p);
    const need = opts.needed === false ? 0 : p.count || 1;
    const ok = need && c >= need;
    const best = p.options?.[0];
    const src = p.how === "unknown" ? "Fundort: siehe Wiki-Text" : best ? best.text : "";
    const all = opts.open && p.options?.length > 1
      ? `<ul>${p.options.map((o, idx) => `<li class="${idx ? "alt" : "best"}">${escapeHtml(o.text)}${o.tip ? `<span class="tip">Tipp: ${escapeHtml(o.tip)}</span>` : ""}</li>`).join("")}</ul>` : "";
    return `<div class="prow${ok ? " ok" : ""}" data-pkey="${escapeHtml(partKey(i.id, p.part))}">
      <div class="pinfo"><div class="pn">${ok ? "✓" : HOW_ICON[p.how] || "○"} ${escapeHtml(partDe(p))}${need > 1 ? ` <span class="muted">(${need}× nötig)</span>` : ""}</div>
        ${ok ? "" : `<div class="m">${escapeHtml(src)}${best?.tip && !all ? ` · Tipp: ${escapeHtml(best.tip)}` : ""}</div>`}${ok ? "" : all}</div>
      <div class="stepper small"><button data-pstep="-1" aria-label="weniger">−</button><span>${c}</span><button data-pstep="1" aria-label="mehr">+</button></div></div>`;
  }

  function renderParts() {
    const box = $("#parts-list");
    if (!box) return;
    if (!state.farm || !state.profile) { box.innerHTML = `<div class="empty">Lade Daten …</div>`; return; }
    const statusMap = itemStatusMap();
    const q = state.partsSearch.trim().toLowerCase();
    const mode = state.partsSort; // close | value | all | cleanup
    $("#parts-groups").innerHTML = ["Alle", "Warframes", "Waffen", "Begleiter", "Sonstiges"].map((g) => `<button data-pgroup="${g}" class="${state.partsGroup === g ? "on" : ""}">${g}</button>`).join("");
    const inGroup = (i) => state.partsGroup === "Alle" || (state.partsGroup === "Warframes" ? i.group === "Warframes"
      : state.partsGroup === "Waffen" ? ["Primär", "Sekundär", "Nahkampf", "Modular"].includes(i.group)
      : state.partsGroup === "Begleiter" ? ["Begleiter", "Begleiterwaffen"].includes(i.group)
      : !["Warframes", "Primär", "Sekundär", "Nahkampf", "Modular", "Begleiter", "Begleiterwaffen"].includes(i.group));
    const matches = (i) => !q || i.name.toLowerCase().includes(q) || (i.de || "").toLowerCase().includes(q) || partsOf(i).some((p) => partDe(p).toLowerCase().includes(q) || p.part.toLowerCase().includes(q));

    // Aufräumen: Teile, die du nicht (mehr) brauchst
    if (mode === "cleanup") {
      const rows = [];
      for (const i of state.items) {
        const st = statusMap[i.id];
        for (const p of partsOf(i)) {
          const c = partCount(i.id, p);
          if (!c) continue;
          const need = st.status === "missing" ? p.count || 1 : 0;
          const spare = c - need;
          if (spare > 0) rows.push({ i, p, spare, d: ducats(i, p), why: need ? `${c} da, ${need} nötig` : st.status === "done" ? "Item schon gemeistert" : "Item schon gebaut" });
        }
      }
      rows.sort((a, b) => (b.d || 0) * b.spare - (a.d || 0) * a.spare);
      const totalD = rows.reduce((s2, r) => s2 + (r.d || 0) * r.spare, 0);
      $("#parts-summary").innerHTML = rows.length
        ? `<div class="pickbox">Überzählig: ${(() => { const n = rows.reduce((s2, r) => s2 + r.spare, 0); return n === 1 ? "1 Teil" : `${n} Teile`; })()}${totalD ? `, zusammen <b>${fmt(totalD)} Dukaten</b>` : ""}<div class="m">Prime-Teile am Dukaten-Kiosk im Relais in Dukaten umwandeln (für Baro Ki'Teer) oder an Spieler verkaufen. Vorher den Platin-Preis auf warframe.market prüfen: Manche Teile bringen als Platin mehr.</div></div>`
        : `<div class="m">Nichts überzählig. Trag unter „Alle Teile“ auch Teile von Items ein, die du schon hast, dann zeigt dir die App hier, was weg kann.</div>`;
      box.innerHTML = rows.filter((r) => inGroup(r.i) && matches(r.i)).map((r) => `<div class="item cleanup">
          <img loading="lazy" src="${IMG_BASE}${encodeURIComponent(r.i.img || "")}" alt="" onerror="this.style.visibility='hidden'">
          <div><div class="n">${escapeHtml(r.i.name)} ${escapeHtml(partDe(r.p))}</div><div class="m">${escapeHtml(r.why)}</div></div>
          <div class="pts"><b>${r.spare}×</b>${r.d ? `${r.d} Dukaten` : r.i.prime ? "" : "nicht handelbar?"}</div></div>`).join("") || (rows.length ? `<div class="empty">Kein Treffer für diesen Filter.</div>` : "");
      return;
    }

    let list = state.items.filter((i) => partsOf(i).length && inGroup(i) && matches(i))
      .filter((i) => mode === "all" || statusMap[i.id].status === "missing")
      .map((i) => ({ i, st: statusMap[i.id], pr: partProgress(i) }));
    if (mode === "close") list.sort((a, b) => (b.pr.have > 0) - (a.pr.have > 0) || (a.pr.need - a.pr.have) - (b.pr.need - b.pr.have) || b.st.open - a.st.open);
    else if (mode === "value") list.sort((a, b) => b.st.open - a.st.open);
    else list.sort((a, b) => a.i.name.localeCompare(b.i.name, "de"));

    const close = list.filter((x) => x.st.status === "missing" && x.pr.have > 0 && x.pr.missing.length).sort((a, b) => a.pr.missing.length - b.pr.missing.length).slice(0, 3);
    $("#parts-summary").innerHTML = close.length
      ? `<div class="pickbox">Fast fertig: ${close.map((x) => `<b>${escapeHtml(x.i.name)}</b> (fehlt: ${escapeHtml(x.pr.missing.map(partDe).join(", "))})`).join(" · ")}</div>`
      : `<div class="m">Trag mit + ein, welche Teile du schon hast (auch doppelte). Dann siehst du hier, was fast fertig ist. Gebaute Items erkennt die App selbst.</div>`;

    const shown = list.slice(0, state.partsShown || 40);
    box.innerHTML = shown.map(({ i, st, pr }) => {
      const open = state.partsOpen.has(i.id);
      const done = st.status !== "missing";
      const img = i.img ? `<img loading="lazy" src="${IMG_BASE}${encodeURIComponent(i.img)}" alt="" onerror="this.style.visibility='hidden'">` : "<img alt=''>";
      return `<div class="item pitem${open ? " open" : ""}" data-pitem="${escapeHtml(i.id)}">${img}
        <div><div class="n">${escapeHtml(i.name)}</div><div class="m">${done ? (st.status === "done" ? "gemeistert, Teile nur fürs Aufräumen" : "schon gebaut, Teile nur fürs Aufräumen") : `${pr.have}/${pr.need} Teile da`}</div>
          ${done ? "" : `<div class="bar"><i style="width:${Math.round((pr.have / pr.need) * 100)}%"></i></div>`}</div>
        <div class="pts">${done ? "✓" : `<b>+${fmt(st.open)}</b>Mastery`}</div>
        <div class="parts">${partsOf(i).map((p) => partRow(i, p, { open, needed: !done })).join("")}</div>
        ${open && !done ? `<div class="farm"><div class="wiki-acq">${wikiAcqHtml(i)}</div></div>` : ""}
        <button class="more-btn" data-popen>${open ? "Weniger" : "Alle Fundorte und Wiki-Text"}</button></div>`;
    }).join("") + (list.length > shown.length ? `<button class="more" id="parts-more">${list.length - shown.length} weitere anzeigen</button>` : "") || `<div class="empty">Keine Items für diesen Filter.</div>`;
    const el = $("#parts-sync");
    if (el) el.textContent = state.partsSync;
  }

  // ---------- Meine Relikte (Bestand von Hand) ----------
  async function loadOwned() {
    let local = null;
    try { local = JSON.parse(localStorage.getItem(OWNED_KEY) || "null"); } catch {}
    let remote = null;
    try {
      const res = await fetch(`${OWNED_URL}?t=${Date.now()}`, { cache: "no-store" });
      if (res.ok) remote = await res.json();
    } catch {}
    const pick = [local, remote].filter((x) => x && x.counts).sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""))[0];
    if (pick) state.owned = pick;
    if (state.view === "owned") renderOwned();
  }

  let saveTimer = null;
  function setCount(name, count) {
    const c = Math.max(0, Math.min(999, count | 0));
    if (c) state.owned.counts[name] = c; else delete state.owned.counts[name];
    state.owned.updatedAt = new Date().toISOString();
    localStorage.setItem(OWNED_KEY, JSON.stringify(state.owned));
    state.ownedSync = "Lokal gespeichert …";
    clearTimeout(saveTimer);
    saveTimer = setTimeout(syncOwned, 2000);
    renderOwned();
  }

  // Speichert eine Datei über die Erweiterung auf dem Branch "data" (fürs iPhone).
  function saveViaBridge(file, content) {
    const requestId = String(Math.random());
    const done = new Promise((resolve) => {
      const onMsg = (e) => {
        const d = e.data;
        if (e.source !== window || d?.source !== "wfh-ext" || d.type !== "saved" || d.requestId !== requestId) return;
        window.removeEventListener("message", onMsg);
        resolve(d);
      };
      window.addEventListener("message", onMsg);
      setTimeout(() => { window.removeEventListener("message", onMsg); resolve({ ok: false, error: "Erweiterung antwortet nicht (Version 1.2 nötig?)" }); }, 20000);
    });
    const type = file === "owned-relics.json" ? "saveRelics" : "saveData"; // saveRelics kann auch Version 1.1
    window.postMessage({ source: "wfh-page", type, requestId, file, content }, location.origin);
    return done;
  }

  async function syncOwned() {
    if (!(await bridgeAvailable())) {
      state.ownedSync = "Auf diesem Gerät gespeichert. Fürs iPhone am PC mit der Erweiterung speichern.";
      return renderOwnedStatus();
    }
    const r = await saveViaBridge("owned-relics.json", state.owned);
    state.ownedSync = r.ok ? `Gespeichert, auch fürs iPhone (${fmtTime(new Date().toISOString())})` : `Nur lokal gespeichert: ${r.error}`;
    renderOwnedStatus();
  }

  function renderOwnedStatus() {
    const el = $("#owned-sync");
    if (el) el.textContent = state.ownedSync;
  }

  function relicWorth(r, statusMap) {
    const needed = r.rw.filter((rw) => rewardValue(rw, statusMap).prio <= 1);
    return { needed, items: [...new Set(needed.map((rw) => statusMap[rw.i].item.name))], score: needed.reduce((s, rw) => s + (rw.c || 0), 0) };
  }

  function renderOwned() {
    const box = $("#owned-list");
    if (!state.relics || !state.profile) { box.innerHTML = `<div class="empty">Lade Relikt-Daten …</div>`; return; }
    const statusMap = itemStatusMap();
    const counts = state.owned.counts;
    const q = state.ownedSearch.trim().toLowerCase();
    let rows = Object.entries(state.relics)
      .filter(([name, r]) =>
        state.ownedFilter === "all" ? true : state.ownedFilter === "mine" ? counts[name] > 0 : !r.v || counts[name] > 0)
      .filter(([name]) => !q || name.toLowerCase().includes(q))
      .map(([name, r]) => ({ name, r, count: counts[name] || 0, ...relicWorth(r, statusMap) }));
    // Nach Stufe gruppiert (Lith → Meso → Neo → Axi → Requiem), damit man im Spalt schnell findet.
    const era = (n) => { const i = ERAS.indexOf(n.split(" ")[0]); return i < 0 ? 99 : i; };
    rows.sort((a, b) => era(a.name) - era(b.name) || a.name.localeCompare(b.name, "de", { numeric: true }));

    // Zusammenfassung: was zuerst öffnen
    const mine = Object.entries(counts).filter(([n]) => state.relics[n]).map(([name, count]) => ({ name, count, ...relicWorth(state.relics[name], statusMap) }));
    const total = mine.reduce((s, x) => s + x.count, 0);
    const openFirst = mine.filter((x) => x.needed.length).sort((a, b) => b.score - a.score).slice(0, 3);
    $("#owned-summary").innerHTML = total
      ? `<div class="pickbox">Zuerst öffnen: ${openFirst.length ? openFirst.map((x) => `<b>${escapeHtml(x.name)}</b> (${x.count}×)`).join(", ") : "keins deiner Relikte enthält noch fehlende Teile"}
          <div class="m">${total} Relikte von ${mine.length} Sorten eingetragen. ${openFirst.length ? `Darin: ${escapeHtml(openFirst[0].items.join(", "))}` : "Die übrigen eignen sich für Dukaten oder Handel."}</div></div>`
      : `<div class="m">Noch keine Relikte eingetragen. Mit + und − zählst du deinen Bestand (aus dem Spiel: Arsenal → Relikte).</div>`;

    let lastEra = "";
    box.innerHTML = rows.slice(0, 300).map((x) => {
      const e = x.name.split(" ")[0];
      const head = e !== lastEra ? `<h3 class="era">${escapeHtml(e)} <span>${rows.filter((r) => r.name.startsWith(e + " ")).reduce((s2, r) => s2 + r.count, 0)} im Bestand</span></h3>` : "";
      lastEra = e;
      const open = state.ownedOpen.has(x.name);
      const rewards = open
        ? `<div class="farm">${x.r.rw.map((rw) => { const v = rewardValue(rw, statusMap); return `<div class="rw ${v.cls}"><div><b>${escapeHtml(rwName(rw, statusMap))}</b><div class="m">${escapeHtml(v.label)}</div></div><div class="pts">${rw.c != null ? `${String(rw.c).replace(".", ",")} %` : ""}${rw.d ? `<br>${rw.d} Dukaten` : ""}</div></div>`; }).join("")}
            <div class="m">${x.r.v ? "Im Vault: droppt aktuell nicht." : `Farmen: ${escapeHtml(x.r.best[0]?.text || "?")}${x.r.best[0]?.tip ? ` · Tipp: ${escapeHtml(x.r.best[0].tip)}` : ""}`}</div></div>`
        : "";
      return `${head}<div class="item relic-own${x.count ? " has" : ""}" data-owned="${escapeHtml(x.name)}">
        <div class="rname">${escapeHtml(x.name)}${x.r.v ? `<div class="tag">Vault</div>` : ""}</div>
        <div><div class="n">${x.needed.length ? `${x.needed.length} Teil${x.needed.length > 1 ? "e" : ""} für dich` : "nichts mehr für Mastery"}</div>
          <div class="m">${escapeHtml(x.items.join(", ") || x.r.rw.slice(0, 3).map((rw) => rwName(rw, statusMap)).join(", "))}</div></div>
        <div class="stepper"><button data-step="-1" aria-label="weniger">−</button><span>${x.count}</span><button data-step="1" aria-label="mehr">+</button></div>
        ${rewards}</div>`;
    }).join("") || `<div class="empty">Keine Relikte für diesen Filter.</div>`;
    renderOwnedStatus();
  }

  function render() {
    renderSource();
    if (!state.profile) return;
    const all = computeAll();
    renderStats(all);
    renderGroups(all);
    renderList(all);
    if (state.view === "relics") renderRelics();
    if (state.view === "owned") renderOwned();
    if (state.view === "parts") renderParts();
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  }

  // ---------- Bedienung ----------
  function bind() {
    $("#refresh").addEventListener("click", loadProfile);
    $("#search").addEventListener("input", (e) => { state.search = e.target.value; state.shown = PAGE_SIZE; render(); });
    $("#only-unlocked").addEventListener("change", (e) => { state.onlyUnlocked = e.target.checked; state.shown = PAGE_SIZE; render(); });
    $("#sort").addEventListener("change", (e) => { state.sort = e.target.value; render(); });
    $("#status-filter").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-status]");
      if (!b) return;
      state.status = b.dataset.status;
      state.shown = PAGE_SIZE;
      document.querySelectorAll("#status-filter button").forEach((x) => x.classList.toggle("on", x === b));
      render();
    });
    $("#groups").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-group]");
      if (!b) return;
      state.group = b.dataset.group;
      state.shown = PAGE_SIZE;
      render();
    });
    $("#list").addEventListener("click", (e) => {
      if (e.target.id === "more") { state.shown += PAGE_SIZE; render(); return; }
      if (e.target.closest("a, .farm")) return;
      const card = e.target.closest(".item[data-id]");
      if (!card) return;
      const id = card.dataset.id;
      state.open.has(id) ? state.open.delete(id) : state.open.add(id);
      render();
    });
    $("#tabs").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-view]");
      if (!b) return;
      state.view = b.dataset.view;
      document.querySelectorAll("#tabs button").forEach((x) => x.classList.toggle("on", x === b));
      $("#mastery-view").hidden = state.view !== "mastery";
      $("#relic-view").hidden = state.view !== "relics";
      $("#owned-view").hidden = state.view !== "owned";
      $("#parts-view").hidden = state.view !== "parts";
      render();
    });
    $("#owned-search").addEventListener("input", (e) => { state.ownedSearch = e.target.value; renderOwned(); });
    $("#owned-filter").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-of]");
      if (!b) return;
      state.ownedFilter = b.dataset.of;
      document.querySelectorAll("#owned-filter button").forEach((x) => x.classList.toggle("on", x === b));
      renderOwned();
    });
    $("#owned-list").addEventListener("click", (e) => {
      const row = e.target.closest("[data-owned]");
      if (!row) return;
      const name = row.dataset.owned;
      const step = e.target.closest("button[data-step]");
      if (step) { setCount(name, (state.owned.counts[name] || 0) + Number(step.dataset.step)); return; }
      if (e.target.closest(".farm")) return;
      state.ownedOpen.has(name) ? state.ownedOpen.delete(name) : state.ownedOpen.add(name);
      renderOwned();
    });
    $("#parts-search").addEventListener("input", (e) => { state.partsSearch = e.target.value; state.partsShown = 40; renderParts(); });
    $("#parts-filter").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-pf]");
      if (!b) return;
      state.partsSort = b.dataset.pf;
      state.partsShown = 40;
      document.querySelectorAll("#parts-filter button").forEach((x) => x.classList.toggle("on", x === b));
      renderParts();
    });
    $("#parts-groups").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-pgroup]");
      if (!b) return;
      state.partsGroup = b.dataset.pgroup;
      renderParts();
    });
    $("#parts-list").addEventListener("click", (e) => {
      if (e.target.id === "parts-more") { state.partsShown = (state.partsShown || 40) + 40; renderParts(); return; }
      const step = e.target.closest("button[data-pstep]");
      if (step) {
        const key = step.closest("[data-pkey]").dataset.pkey;
        setPart(key, (state.parts.have[key] || 0) + Number(step.dataset.pstep));
        return;
      }
      if (e.target.closest("button[data-popen]")) {
        const id = e.target.closest("[data-pitem]").dataset.pitem;
        state.partsOpen.has(id) ? state.partsOpen.delete(id) : state.partsOpen.add(id);
        renderParts();
      }
    });
    document.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-mt]");
      if (!b) return;
      b.disabled = true;
      b.textContent = "übersetze … (beim ersten Mal lädt Chrome das Sprachpaket)";
      machineTranslate(b.dataset.mt).catch((err) => { b.textContent = "Übersetzen fehlgeschlagen: " + err.message; });
    });
    $("#relic-input").addEventListener("input", (e) => { state.relicQuery = e.target.value; renderRelics(); });
    $("#relic-farm").addEventListener("click", (e) => {
      const row = e.target.closest("[data-relic]");
      if (!row) return;
      $("#relic-input").value = state.relicQuery = row.dataset.relic;
      renderRelics();
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
    document.addEventListener("visibilitychange", () => {
      // Beim Zurückkehren zur App neu laden, wenn der Stand älter als 5 Minuten ist.
      if (document.visibilityState === "visible" && state.profile && Date.now() - new Date(state.profile.fetchedAt) > 5 * 60 * 1000) loadProfile();
    });
  }

  async function init() {
    bind();
    const res = await fetch("data/items.json");
    state.items = (await res.json()).items;
    const cached = localStorage.getItem(CACHE_KEY);
    if (cached) { state.profile = { ...JSON.parse(cached), source: "cache" }; render(); }
    fetch("data/farm.json")
      .then((r) => r.json())
      .then((d) => { state.farm = d.farm; render(); })
      .catch(() => {});
    fetch("data/glossary-de.json").then((r) => r.json()).then((d) => { state.glossary = d.terms; glossRx = null; render(); }).catch(() => {});
    fetch("data/wiki-de.json").then((r) => r.json()).then((d) => { state.wikiDe = d.pages; render(); }).catch(() => {});
    loadParts();
    fetch("data/relics.json")
      .then((r) => r.json())
      .then((d) => {
        state.relics = d.relics;
        ducatMap = null;
        $("#relic-names").innerHTML = Object.keys(d.relics).sort().map((n) => `<option value="${escapeHtml(n)}">`).join("");
        if (state.view === "relics") renderRelics();
    if (state.view === "owned") renderOwned();
      })
      .catch(() => {});
    loadOwned();
    await loadProfile();
  }

  init().catch((err) => renderSource(err.message));
})();
