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
  const INV_DAYS = 7; // Inventur-Erinnerung: alle 7 Tage
  const MT_KEY = "wfh.wikiMT.v1"; // maschinelle Notfall-Übersetzungen (nur PC), nach Text-Prüfsumme
  const ERAS = ["Lith", "Meso", "Neo", "Axi", "Requiem"];
  const PAGE_SIZE = 60;
  // Im PC-Programm (WarframeHelperPC) gibt es keine Chrome-Erweiterung: Hinweise passend formulieren
  const PC_APP = /WarframeHelperPC\//.test(navigator.userAgent);
  const VIA = PC_APP ? "über das PC-Programm" : "am PC mit der Erweiterung";

  const $ = (sel) => document.querySelector(sel);
  const state = {
    items: [],
    profile: null, // { name, mr, xp: {id: xp}, fetchedAt, source }
    status: "missing",
    group: "Alle",
    search: "",
    onlyUnlocked: true,
    sort: "fast",
    shown: PAGE_SIZE,
    farm: null, // Farm-Hinweise pro Item, wird nachgeladen
    view: "plan",
    page: null, // Detailseite: { kind: "i"|"p"|"r", arg }
    relicMode: "mine",
    planOpen: {}, // Schritte im Plan: von Hand auf- oder zugeklappt
    scroll: {}, // Scroll-Position je Bereich, damit ein Tab wieder an der alten Stelle aufgeht
    visits: {}, // je Verlaufseintrag: { y, open } = Scroll-Position und aufgeklappte Abschnitte, für „Zurück“
    relics: null,
    relicQuery: "",
    owned: { counts: {}, updatedAt: "" }, // Relikt-Bestand, von Hand gepflegt
    ownedFilter: "current",
    relicEra: "Alle",
    ownedNeed: false,
    ownedSort: "era",
    ownedSearch: "",
    ownedOpen: new Set(),
    ownedSync: "",
    parts: { have: {}, updatedAt: "" }, // abgehakte Bauteile: "itemId|Part" -> Anzahl
    partsSync: "",
    partsSearch: "",
    partsGroup: "Alle",
    partsSort: "close",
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
    let status = xp === undefined ? "missing" : rank >= item.cap ? "done" : "progress";
    // Gebaut, aber noch ohne Erfahrung: steht nicht im Profil, zählt aber als "in Arbeit"
    // Steckt es in der Schmiede und ist die Fertig-Zeit vorbei, zählt es automatisch als gebaut (Rang 0).
    const forged = status === "missing" && !state.parts?.built?.[item.id] && (state.parts?.foundry || []).some((f) => f.id === item.id && new Date(f.done) <= Date.now());
    const built = status === "missing" && (!!state.parts?.built?.[item.id] || forged);
    if (built) status = "progress";
    // Wird gerade gebaut: Zwischenzustand, muss nicht mehr gefarmt werden, ist aber auch noch nicht da
    else if (status === "missing" && (state.parts?.foundry || []).some((f) => f.id === item.id)) status = "forge";
    return { rank, max, earned, open: max - earned, status, built, forged };
  }

  // ---------- Profil laden ----------
  function compactProfile(raw, fetchedAt, source) {
    const r = raw.Results?.[0] || {};
    const xp = {};
    for (const e of r.LoadOutInventory?.XPInfo || []) xp[e.ItemType] = e.XP;
    // DisplayName enthält ein Plattform-Symbol aus dem privaten Unicode-Bereich, das ohne Spiel-Schrift als Kästchen erscheint.
    const name = (r.DisplayName || "?").replace(/[\uE000-\uF8FF]/g, "").trim();
    // Intrinsics (Railjack/Drifter), aktive Fokus-Schule und Linsen an ausgerüsteten Items
    const lenses = [];
    for (const [slot, list] of Object.entries(r.LoadOutInventory || {})) if (Array.isArray(list) && slot !== "XPInfo") for (const it of list) if (it.FocusLens) lenses.push({ slot, lens: it.FocusLens });
    // Syndikate (Rang/Ansehen), Tages-Ansehen je Gruppe, Missionen (Abschlüsse je Knoten, sp = Stahlpfad) für app/extras.js und app/history.js
    const aff = (r.Affiliations || []).map((a) => ({ Tag: a.Tag, Standing: a.Standing, Title: a.Title }));
    const daily = Object.fromEntries(Object.entries(r).filter(([k]) => k.startsWith("DailyAffiliation")));
    const missions = {};
    for (const m of r.Missions || []) { const x = (missions[m.Tag] ||= { c: 0 }); if (m.Tier) x.sp = m.Completes; else x.c = m.Completes; }
    // Spuren von Quests und Fragmenten für app/lore.js: Scans aus der Statistik, dazu Quest-Waffen und Clems Wochenmission
    const stats = raw.Stats || {};
    const lore = {
      scans: Object.fromEntries((stats.Scans || []).filter((x) => /\/Types\/Lore\//.test(x.type)).map((x) => [x.type, x.scans])),
      types: [...(stats.Weapons || []), ...(stats.Missions || [])].map((x) => x.type || "").filter((t) => /\/JadeShadowsPart2Constellations\/|\/TauPrequel\/Quest\/|GetClemWeeklyMission/.test(t)),
    };
    return { name, mr: r.PlayerLevel ?? 0, xp, fetchedAt, source, skills: r.PlayerSkills || null, focusSchool: r.LoadOutPreset?.FocusSchool || "", dailyFocus: r.DailyFocus ?? null, lenses, aff, daily, missions, lore: raw.Stats ? lore : undefined };
  }

  WFHStore.init({ available: () => bridgeAvailable(), save: (file, content) => saveViaBridge(file, content) });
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
      // Im PC-Programm kommt die Brücke erst nach dem Laden der Seite dazu: dort länger warten.
      const pcApp = /WarframeHelperPC\//.test(navigator.userAgent);
      setTimeout(() => { window.removeEventListener("message", onMsg); resolve(false); }, pcApp ? 10000 : 700);
    });
  }

  function fetchViaBridge() {
    return new Promise((resolve, reject) => {
      const requestId = String(Math.random());
      const onMsg = (e) => {
        const d = e.data;
        if (e.source !== window || d?.source !== "wfh-ext" || d.type !== "profile" || d.requestId !== requestId) return;
        window.removeEventListener("message", onMsg);
        d.ok ? resolve(d) : reject(new Error(d.error || (PC_APP ? "PC-Programm meldet einen Fehler" : "Erweiterung meldet einen Fehler")));
      };
      window.addEventListener("message", onMsg);
      window.postMessage({ source: "wfh-page", type: "getProfile", requestId }, location.origin);
      setTimeout(() => { window.removeEventListener("message", onMsg); reject(new Error(PC_APP ? "PC-Programm antwortet nicht" : "Erweiterung antwortet nicht")); }, 30000);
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
      el.innerHTML = `<span class="dot err"></span>Keine Daten: ${escapeHtml(error || "")}. ${PC_APP ? `Account-ID in den <a href="#/pc">Einstellungen</a> prüfen.` : "Am PC mit der Chrome-Erweiterung öffnen, um den ersten Stand zu holen."}`;
      return;
    }
    if (p.source === "live") {
      const sync = p.sync?.status === "error" ? ` · Handy-Stand nicht gesichert: ${escapeHtml(p.sync.message)}` : "";
      el.innerHTML = `<span class="dot live"></span>Live, ${fmtTime(p.fetchedAt)}${sync}`;
    } else if (p.source === "snapshot") {
      el.innerHTML = `<span class="dot snap"></span>Stand vom PC: ${fmtTime(p.fetchedAt)}`;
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
    const forge = all.filter((i) => i.status === "forge").length;
    const open = all.reduce((s, i) => s + i.open, 0);
    const pct = Math.round((done / all.length) * 100);
    $("#stats").innerHTML = `
      <div class="stat wide"><div class="k">Gemeistert</div><div class="v">${done}<span class="s"> / ${all.length} · ${pct} %</span></div><div class="bar"><i style="width:${pct}%"></i></div></div>
      <div class="stat"><div class="k">Fehlen</div><div class="v">${missing}</div></div>
      <div class="stat"><div class="k">In Arbeit</div><div class="v">${progress}</div>${forge ? `<div class="s">⚒ ${forge} in der Schmiede</div>` : ""}</div>
      <div class="stat"><div class="k">Offen</div><div class="v">${open >= 1e6 ? (open / 1e6).toFixed(2).replace(".", ",") + " Mio." : fmt(open)}</div><div class="s">Mastery</div></div>`;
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

  const partShare = (i) => { const pr = i.status === "missing" && partProgress(i); return pr && pr.need ? pr.have / pr.need : 0; };
  const matchesStatus = (i) => state.status === "all" || i.status === state.status;

  // Wie viel Arbeit steckt noch drin? Kleinste Zahl zuerst: baubar, dann wenige Teile, Vault und MR-Sperre nach hinten.
  function effort(i) {
    const lock = i.mr > state.profile.mr ? 50 : 0;
    if (i.status === "progress") return lock + 1 - i.rank / i.cap;
    if (i.status !== "missing") return 99;
    const pr = partProgress(i);
    if (!pr?.need) return lock + (state.farm?.[i.id]?.market?.credits ? 1.5 : 8);
    if (pr.waiting) return lock;
    const lack = buildLack(i, pr);
    if (lack) return lock + (lack.length ? 0.6 : 0);
    return lock + pr.missing.reduce((s, p) => s + (p.how === "vaulted" ? 4 : p.how === "unknown" ? 2 : 1), 0) + (pr.have ? 0 : 1);
  }
  // Filter der Mastery-Seite überleben das Neuladen
  const MFILTER = "wfh.mastery.filter";
  function saveMastery() { try { localStorage.setItem(MFILTER, JSON.stringify({ status: state.status, group: state.group, sort: state.sort, onlyUnlocked: state.onlyUnlocked })); } catch { /* privater Modus */ } }
  function loadMastery() {
    let f = null;
    try { f = JSON.parse(localStorage.getItem(MFILTER)); } catch { /* nichts gespeichert */ }
    if (f?.group) state.group = f.group;
    if (typeof f?.onlyUnlocked === "boolean") state.onlyUnlocked = f.onlyUnlocked;
    if (document.querySelector(`#status-filter [data-status="${f?.status}"]`)) state.status = f.status;
    if (document.querySelector(`#sort option[value="${f?.sort}"]`)) state.sort = f.sort;
    $("#sort").value = state.sort;
    $("#only-unlocked").checked = state.onlyUnlocked;
    document.querySelectorAll("#status-filter button").forEach((x) => x.classList.toggle("on", x.dataset.status === state.status));
  }
  function renderList(all) {
    saveMastery();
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
      parts: (a, b) => partShare(b) - partShare(a) || b.open - a.open,
      new: (a, b) => (b.released || "").localeCompare(a.released || "") || a.name.localeCompare(b.name, "de"),
    };
    if (state.sort === "fast") {
      const e = new Map(list.map((i) => [i.id, effort(i)]));
      list.sort((a, b) => e.get(a.id) - e.get(b.id) || sorters.value(a, b));
    } else list.sort(sorters[state.sort]);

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
    const pr = i.status === "missing" ? partProgress(i) : null;
    const lack = pr && buildLack(i, pr), ready = lack?.length === 0;
    const tags = [
      `<span class="tag">${escapeHtml(i.group)}</span>`,
      i.prime ? `<span class="tag prime">Prime</span>${D().badge(D().itemVault(i))}` : "",
      i.mr > state.profile.mr ? `<span class="tag lock">ab MR ${i.mr}</span>` : "",
      pr?.waiting ? `<span class="tag forge">Bauteile in der Schmiede</span>` : lack?.length ? `<span class="tag parts" title="${escapeHtml(lack.join(", "))}">Alle Teile da, fehlt: ${escapeHtml(lack[0])}${lack.length > 1 ? " …" : ""}</span>` : ready ? `<span class="tag ready">Bereit zum Bauen</span>` : pr && pr.have ? `<span class="tag parts">${pr.have}/${pr.need} Teile</span>` : "",
    ].join("");
    const statusLine = i.status === "missing" ? "nicht im Besitz" : i.status === "forge" ? "in der Schmiede" : i.status === "done" ? "gemeistert" : `Rang ${i.rank}/${i.cap}`;
    return `<a class="item${i.prime ? " isprime" : ""}${i.status === "done" ? " isdone" : ""}" href="${itemHref(i.id)}">${imgHtml(i)}
      <div><div class="n">${escapeHtml(i.name)}${X().markBadges(i.id)}</div><div class="m">${statusLine}</div><div class="tags">${tags}</div>
      ${i.status === "progress" ? `<div class="bar"><i style="width:${pct}%"></i></div>` : ""}</div>
      <div class="pts"><b>${i.open ? "+" + fmt(i.open) : "✓"}</b>${i.open ? "Mastery" : ""}</div></a>`;
  }
  const imgHtml = (i, cls = "") => i?.img
    ? `<img class="${cls}" loading="lazy" src="${IMG_BASE}${encodeURIComponent(i.img)}" alt="" onerror="this.style.visibility='hidden'">`
    : /(^| )th( |$)/.test(cls) ? `<span class="${cls}"></span>` : `<img class="${cls}" alt="">`;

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
    const body = rows.slice(0, 12).map((r, idx) => `<tr>${r.map((c) => `<${idx ? "td" : "th"}>${idx ? linkify(glossCell(c)) : escapeHtml(glossCell(c))}</${idx ? "td" : "th"}>`).join("")}</tr>`).join("");
    return `<div class="wtable"><table>${body}</table>${rows.length > 12 ? `<div class="muted">… ${rows.length - 12} weitere Zeilen im Wiki</div>` : ""}</div>`;
  }
  function blocksHtml(blocks, tables) {
    let html = "", list = [];
    const flush = () => { if (list.length) { html += `<ul class="wul">${list.join("")}</ul>`; list = []; } };
    for (const b of blocks) {
      if (b.li != null) { list.push(`<li>${linkify(b.li)}</li>`); continue; }
      flush();
      if (b.p != null) html += `<p>${linkify(b.p)}</p>`;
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
      if (part && partCount(st.item.id, part) < (part.count || 1) && partHas(st.item.id, part) >= (part.count || 1)) return { prio: 3, label: `${st.item.name}: ${partDe(part)} ist schon in der Schmiede`, cls: "have" };
      if (part && partCount(st.item.id, part) >= (part.count || 1)) return { prio: 3, label: `${st.item.name}: ${partDe(part)} hast du schon (${partCount(st.item.id, part)}×)`, cls: "have" };
      const pr = partProgress(st.item);
      const extra = pr && pr.have ? `, ${pr.have}/${pr.need} Teile da` : "";
      return { prio: pr && pr.missing.length === 1 ? 0 : 1, label: `Brauchst du: ${st.item.name}${part ? ` ${partDe(part)}` : ""} (+${fmt(st.open)} Mastery${extra})`, cls: "need" };
    }
    if (/Forma/.test(rw.n)) return { prio: 2, label: "Forma (nur 2× lohnt gegen 15 Dukaten)", cls: "forma" };
    if (st) return { prio: 3, label: st.status === "done" ? `${st.item.name} schon gemeistert` : st.status === "forge" ? `${st.item.name} ist schon in der Schmiede` : `${st.item.name} besitzt du schon`, cls: "have" };
    return { prio: 3, label: "kein Mastery-Item", cls: "have" };
  }

  // Belohnung mit deutschem Bauteil-Namen anzeigen ("Lex Prime Lauf")
  function rwName(rw, statusMap) {
    const st = rw.i ? statusMap[rw.i] : null;
    const part = st ? rewardPart(rw, st.item) : null;
    return part ? `${st.item.name} ${partDe(part)}` : rwDe(rw.n);
  }
  // Sonstige Relikt-Belohnungen auf Deutsch ("Forma Blueprint" → "Forma Blaupause", "2X …" → "2× …")
  function rwDe(n) {
    const m = String(n || "").match(/^(\d+)X (.*)$/i);
    return m ? `${m[1]}× ${glossCell(m[2])}` : glossCell(String(n || ""));
  }

  function relicNames(input) {
    return input.split(/[,;]+/).map((x) => x.trim()).filter(Boolean).map((x) => {
      const norm = x.toLowerCase().replace(/\s+relikt|\s+relic/g, "").replace(/\s+/g, " ");
      return Object.keys(state.relics).find((k) => k.toLowerCase() === norm);
    });
  }

  function renderRelics() {
    const box = $("#relic-view");
    if (!state.relics) { $("#relic-result").innerHTML = `<div class="empty">Relikt-Daten werden geladen …</div>`; return; }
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
      if (!found.includes(state.myRelic)) state.myRelic = found.find((n) => state.owned.counts[n]) || found[0];
      const rows = all.map((rw, idx) => `<div class="rw ${rw.val.cls}${idx === 0 ? " pick" : ""}">
          <div><b>${linkify(rwName(rw, statusMap))}</b>${found.length > 1 ? ` <a class="tag" href="${relicHref(rw.relic)}">${escapeHtml(rw.relic)}</a>` : ""}<div class="m">${escapeHtml(rw.val.label)}</div></div>
          <div class="pts">${rw.c != null ? `${String(rw.c).replace(".", ",")} %` : ""}${rw.d ? `<br>${rw.d} Dukaten` : ""}</div>
          <button class="mini got" data-taken="${escapeHtml(rw.relic)}" data-rw="${escapeHtml(rw.n)}">Genommen</button></div>`).join("");
      const mine = `<div class="myrelic m">Dein Relikt in dieser Runde: <select id="my-relic">${found.map((n) => `<option${n === state.myRelic ? " selected" : ""}>${escapeHtml(n)}</option>`).join("")}</select> (${state.owned.counts[state.myRelic] || 0}× da). „Genommen“ zieht es ab und trägt das Teil ein.</div>${state.lastGot ? `<div class="note">${state.lastGot}</div>` : ""}`;
      const vaultInfo = found.map((n) => {
        const r = state.relics[n];
        return r.v ? `<div class="m">${escapeHtml(n)}: im Vault, droppt aktuell nicht.</div>`
          : `<div class="m"><a href="${relicHref(n)}">${escapeHtml(n)}</a> farmen: ${linkify(r.best[0]?.text || "?")}${r.best[0]?.tip ? ` · Tipp: ${linkify(r.best[0].tip)}` : ""}</div>`;
      }).join("");
      result = `<div class="pickbox">Nimm: <b>${linkify(rwName(pick, statusMap))}</b><div class="m">${escapeHtml(pick.val.label)}</div></div>
        ${mine}<div class="rwlist">${rows}</div>${vaultInfo}
        <div class="src">Reihenfolge: letztes fehlendes Teil eines Items → fehlt dir für Mastery (seltene zuerst) → Forma → Dukaten. Abgehakte Teile aus dem Tab „Teile“ zählen als vorhanden. Chancen gelten für intakte Relikte.</div>`;
    }
    $("#relic-result").innerHTML = result;

    // Lohnende Relikte zum Farmen: aktuelle Relikte mit Teilen, die dir für Mastery fehlen.
    let worth = Object.entries(state.relics)
      .filter(([, r]) => !r.v)
      .map(([name, r]) => {
        const needed = r.rw.filter((rw) => rewardValue(rw, statusMap).prio <= 1);
        const items = [...new Set(needed.map((rw) => statusMap[rw.i].item.name))];
        return { name, r, needed, items, score: needed.reduce((s, rw) => s + (rw.c || 0), 0) };
      })
      .filter((x) => x.needed.length)
      .sort((a, b) => b.score - a.score);
    if (state.relicMode === "farm") renderEras(worth.map((x) => ({ era: x.name.split(" ")[0], n: 1 })), "lohnend");
    worth = worth.filter((x) => state.relicEra === "Alle" || x.name.startsWith(state.relicEra + " ")).slice(0, 30);
    const stand = state.relicsAsOf ? `<div class="src">Offizielle Drop-Tabelle, Stand ${new Date(state.relicsAsOf).toLocaleDateString("de-DE")}. „Prime Legends“: droppt nur auf Perita, erst nach der Tau-Quest erreichbar.</div>` : "";
    $("#relic-farm").innerHTML = worth.length
      ? stand + worth.map((x) => { const e = x.name.split(" ")[0]; return `<div class="item relic-row e-${e.toLowerCase()}" data-relic="${escapeHtml(x.name)}"><div class="rname"><span class="eraglyph">${escapeHtml(e === "Requiem" ? "R" : e[0])}</span><a href="${relicHref(x.name)}">${escapeHtml(x.name.replace(e + " ", ""))}</a><div class="m">${escapeHtml(e)}</div></div>
          <div><div class="n">${x.needed.length} Teil${x.needed.length > 1 ? "e" : ""} für: ${linkify(x.items.join(", "))}${x.r.pl ? ` <span class="tag">Prime Legends</span>` : ""}</div>
          <div class="m">${linkify(x.r.best[0]?.text || "")}</div>${x.r.best[0]?.tip ? `<div class="tipline">Tipp: ${linkify(x.r.best[0].tip)}</div>` : ""}</div>
          <div class="pts"><b>${Math.round(x.score)} %</b>Chance</div></div>`; }).join("")
      : `<div class="empty">Keine aktuellen Relikte mit Teilen, die dir fehlen.</div>`;
  }



  // ---------- Teile: Bestand von Hand, "fast fertig", Aufräumen ----------
  const partKey = (id, part) => `${id}|${part}`;
  const partDe = (p) => p.de || PART_DE[p.part] || p.part;
  // have = fertige Teile (und Haupt-Blaupausen), bp = Bauteil-Blaupausen, die noch gebaut werden müssen.
  // Beide zählen getrennt, so wie das Spiel sie in eigenen Kacheln zeigt und die Inventur sie speichert.
  const keyCount = (key) => (state.parts.have[key] || 0) + (state.parts.bp?.[key] || 0);
  const partCount = (id, p) => keyCount(partKey(id, p.part));
  // Mit dem, was gerade in der Schmiede steckt: So viel muss nicht mehr gefarmt werden
  const partForge = (id, p) => FY().partN(partKey(id, p.part));
  const partHas = (id, p) => { const f = partForge(id, p); return partCount(id, p) + f.running + f.ready; };
  // Wie viele Stück das Item noch aus dem Inventar braucht (für „überzählig“): laufende Bauteile sind schon gedeckt
  const partNeed = (st, id, p) => (st.status === "missing" ? Math.max(0, (p.count || 1) - partForge(id, p).running) : 0);
  function partsOf(i) { return state.farm?.[i.id]?.parts || []; }
  // Markierung „Nicht mehr da“: Item verkauft oder verbaut. Zählt als Bauzutat dann nicht mehr als vorhanden.
  const isGone = (id) => (state.parts.marks?.[id]?.t || []).includes("gone");
  // Wie viele Stück eines Teils noch fehlen ("2× Klinge")
  const partLeft = (i, p) => Math.max(0, (p.count || 1) - partHas(i.id, p));
  const partLeftDe = (i, p) => { const n = partLeft(i, p); return `${n > 1 ? `${n}× ` : ""}${partDe(p)}`; };
  // Bauteile, die erst als Blaupause kommen und in der Schmiede gebaut werden müssen
  // (Warframe-Teile, Necramech/Archwing, Nicht-Prime-Waffenteile). Prime-Waffenteile sind gleich fertig.
  // Bauteil kommt als Blaupause: laut Rezeptdaten (craft), sonst Faustregel für ältere Daten
  const canBp = (i, p) => p.part !== "Blueprint" && (state.resWhere ? !!p.craft : (i.frame || !i.prime || ["Necramechs", "Archwing"].includes(i.group)));
  // Was kostet es, die noch offenen Bauteil-Blaupausen zu bauen?
  function craftNeeds(i, p) {
    if (!p.craft) return null;
    const n = Math.min(bpCount(i.id, p), Math.max(0, (p.count || 1) - startedCount(i.id, p)));
    if (!n) return null;
    const res = (p.craft.res || []).map((r) => { const c = r.c * n, have = resCount(r.n); return { ...r, c, have, ok: have >= c }; });
    return { n, res, bc: (p.craft.bc || 0) * n, bt: p.craft.bt, missing: res.filter((r) => !r.ok) };
  }
  // ---------- Gegner und Elemente ----------
  // Fraktions-Schwächen (x1,5) und Resistenzen (x0,5) laut wiki.warframe.com/w/Factions, Stand Dez 2026.
  // Tipp passend zu Toms Lieblingswaffen: Ignis Wraith (Hitze) und Amprex (Elektrizität).
  const FACTIONS = {
    FC_GRINEER: { n: "Grineer", weak: ["Einschlag", "Korrosion"], tip: "Amprex mit Gift-Mod → Korrosion" },
    FC_GRINEER_KUVA: { n: "Kuva-Grineer", weak: ["Einschlag", "Korrosion"], res: ["Hitze"], tip: "Hier ausnahmsweise nicht Feuer: Amprex mit Gift-Mod → Korrosion" },
    FC_CORPUS: { n: "Corpus", weak: ["Durchschlag", "Magnetismus"], tip: "Amprex mit Kälte-Mod → Magnetismus" },
    FC_INFESTATION: { n: "Befallene", weak: ["Schnitt", "Hitze"], tip: "Ignis Wraith (Hitze) passt pur, Ember auch" },
    FC_INFESTATION_DEIMOS: { n: "Befallene (Deimos)", weak: ["Explosion", "Gas"], res: ["Virus"], tip: "Ignis Wraith mit Gift-Mod → Gas" },
    FC_OROKIN: { n: "Korrumpierte", weak: ["Durchschlag", "Virus"], res: ["Strahlung"], tip: "Kälte- und Gift-Mod → Virus" },
    FC_MITW: { n: "Das Raunen", weak: ["Elektrizität", "Strahlung"], res: ["Virus"], tip: "Amprex (Elektrizität) passt pur" },
    FC_SCALDRA: { n: "Scaldra", weak: ["Einschlag", "Korrosion"], res: ["Gas"], tip: "Amprex mit Gift-Mod → Korrosion" },
    FC_TECHROT: { n: "Techrot", weak: ["Gas", "Magnetismus"], res: ["Kälte"], tip: "Ignis Wraith mit Gift-Mod → Gas" },
    FC_SENTIENT: { n: "Sentients", weak: ["Kälte", "Strahlung"], res: ["Korrosion"], tip: "Ignis Wraith mit Elektrizitäts-Mod → Strahlung" },
    FC_ZARIMAN: { n: "Zariman (Thrax und Void-Manifestationen)", weak: ["Void"], tip: "Void-Schaden macht dein Operator. Dazu kommen Grineer oder Corpus im Wechsel" },
    FC_NARMER: { n: "Narmer", weak: ["Schnitt", "Gift"], res: ["Magnetismus"], tip: "Gift-Mod ohne zweites Element, sonst verschmilzt es" },
    FC_AMALGAM: { n: "Amalgam", weak: ["Elektrizität", "Magnetismus"], res: ["Explosion"], tip: "Amprex (Elektrizität) passt pur" },
  };
  const ZONE_FACTION = [[/Narmer/, "FC_NARMER"], [/Amalgam/, "FC_AMALGAM"], [/Kopfgeld Cetus|Ebenen von Eidolon/, "FC_GRINEER"], [/Orbis-Tal/, "FC_CORPUS"], [/Cambion-Drift|Necralisk/, "FC_INFESTATION_DEIMOS"]];
  const factionCache = {};
  function factionOf(text) {
    if (!text || !state.nodeFaction) return null;
    if (text in factionCache) return factionCache[text];
    let fc = null;
    for (const [k, v] of Object.entries(state.nodeFaction || {})) if (text.includes(k)) { fc = v; break; }
    if (!fc) for (const [rx, v] of ZONE_FACTION) if (rx.test(text)) { fc = v; break; }
    return (factionCache[text] = fc);
  }
  // Element-Wörter mit Symbol (app/elements.js)
  const elemText = (s) => (window.WFElem ? WFElem.decorate(escapeHtml(s)) : escapeHtml(s));
  const elChip = (w) => (window.WFElem ? WFElem.chip(w) : `<span class="el">${w}</span>`);
  function elemHtml(text, short = false) {
    const f = FACTIONS[factionOf(text)];
    if (!f) return "";
    return `<div class="elem"><b>${escapeHtml(f.n)}</b> · schwach gegen ${f.weak.map(elChip).join(" ")}${f.res && !short ? ` · resistent gegen ${f.res.map(elChip).join(" ")}` : ""}<span class="muted"> · ${richText(f.tip)}</span></div>`;
  }
  // Gebiet einer Ressource, um Farm-Listen zu bündeln
  const ZONES = [[/Cambion-Drift|Necralisk|Father|Daughter/, "Cambion-Drift (Deimos)"], [/Orbis-Tal|Fortuna/, "Orbis-Tal (Venus)"], [/Ebenen von Eidolon|Cetus|Eidolon-Jagd/, "Ebenen von Eidolon (Erde)"],
    [/Railjack/, "Railjack"], [/Zariman/, "Zariman"], [/Duviri/, "Duviri"], [/Albrecht|Netracell/, "Deimos: Albrecht-Labore"]];
  function zoneOf(n) {
    const w = state.resWhere?.[n] || [];
    for (const o of w) for (const [rx, z] of ZONES) if (rx.test(o.text)) return z; // erste Fundort-Zeile zählt
    const best = w.find((o) => /^Am besten: /.test(o.text));
    if (best) return best.text.replace(/^Am besten: /, "");
    return "Sonstiges";
  }
  const resWhereHtml = (n, max = 2) => { const w = state.resWhere?.[n]; return w?.length ? w.slice(0, max).map((o) => linkify(o.text) + (o.tip ? ` <span class="muted">· mit ${escapeHtml(o.tip)}</span>` : "")).join("<br>") : `<a href="https://wiki.warframe.com/w/${encodeURIComponent(n.replace(/ /g, "_"))}" target="_blank" rel="noopener">Fundort im Wiki</a>`; };
  function craftHtml(i, p) {
    const cn = craftNeeds(i, p);
    if (!cn) return "";
    return `<div class="craft"><div class="m">${cn.missing.length ? "Zum Bauen fehlt noch:" : "Kannst du sofort bauen:"} ${fmt(cn.bc)} Credits · ${fmtDur(cn.bt)}${cn.n > 1 ? ` · für ${cn.n} Stück` : ""}</div>
      <ul class="cres">${cn.res.map((r) => `<li class="${r.ok ? "ok" : "miss"}"><b>${r.ok ? "✓ " : ""}${resLink(r.n, r.de)}</b> <span class="muted">${fmt(r.c)} nötig, hast ${fmt(r.have)}</span>${r.ok ? "" : `<div class="m">${resWhereHtml(r.n, 1)}</div>`}</li>`).join("")}</ul>
      <div class="m"><a href="#/parts?res">Bestand ändern</a></div></div>`;
  }
  const bpCount = (id, p) => state.parts.bp?.[partKey(id, p.part)] || 0;
  // Gebaut: im Inventar oder fertig in der Schmiede. Gestartet: zusätzlich, was dort noch läuft.
  const builtCount = (id, p) => partCount(id, p) - bpCount(id, p) + partForge(id, p).ready;
  const startedCount = (id, p) => builtCount(id, p) + partForge(id, p).running;
  // Gesamtzahl auf Blaupausen (bp) und fertige Teile (have) verteilen
  function splitCount(key, total, bp) {
    state.parts.bp ||= {};
    if (bp) state.parts.bp[key] = bp; else delete state.parts.bp[key];
    if (total - bp) state.parts.have[key] = total - bp; else delete state.parts.have[key];
  }
  // Verschiebt nur zwischen Blaupause und gebaut, die Gesamtzahl bleibt
  function setBp(key, n) {
    const total = keyCount(key);
    splitCount(key, total, Math.max(0, Math.min(total, n | 0)));
    touchParts();
  }
  function bpLine(i, p) {
    if (!canBp(i, p)) return "";
    const c = partCount(i.id, p);
    if (!c) return "";
    const b = bpCount(i.id, p);
    return `<div class="bpline" data-bkey="${escapeHtml(partKey(i.id, p.part))}"><span>Davon Blaupause</span><button data-bstep="-1" aria-label="eins gebaut" title="Eins in der Schmiede gebaut">−</button><b>${b}</b><button data-bstep="1" aria-label="eine Blaupause mehr">+</button><span class="m">${c - b} gebaut</span>${b && p.craft && !FY().find(partKey(i.id, p.part)) ? `<button class="mini" data-startpart="${escapeHtml(partKey(i.id, p.part))}">In der Schmiede gestartet</button>` : ""}</div>`;
  }
  // Fortschritt eines Items: wie viele der benötigten Teile sind schon da
  function partProgress(i) {
    const parts = partsOf(i);
    if (!parts.length) return null;
    let need = 0, have = 0;
    // missing: farmen. toBuild: Blaupause da, Bauteil noch starten. building: läuft schon in der Schmiede.
    const missing = [], toBuild = [], building = [];
    for (const p of parts) {
      const c = Math.min(partHas(i.id, p), p.count || 1);
      need += p.count || 1; have += c;
      if (c < (p.count || 1)) missing.push(p);
      else if (startedCount(i.id, p) < (p.count || 1)) toBuild.push(p);
      else if (builtCount(i.id, p) < (p.count || 1)) building.push(p);
    }
    // waiting: Gerade nichts zu tun, die letzten Bauteile laufen noch
    return { need, have, missing, toBuild, building, waiting: !missing.length && !toBuild.length && building.length > 0 };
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

  // Eigene Daten: Zusammenführen statt Überschreiben (app/store.js)
  const partsDoc = WFHStore.createDoc({ file: "owned-parts.json", key: PARTS_KEY, valid: (x) => !!x && typeof x.have === "object", message: "Teile/Mods aktualisiert" });
  const ownedDoc = WFHStore.createDoc({ file: "owned-relics.json", key: OWNED_KEY, valid: (x) => !!x && typeof x.counts === "object", message: "Relikt-Bestand aktualisiert" });
  const replaceIn = (target, data) => { for (const k of Object.keys(target)) delete target[k]; Object.assign(target, data); };
  async function loadParts() {
    const { data, pending } = await partsDoc.load();
    if (data) replaceIn(state.parts, data);
    render();
    if (pending) { state.partsSync = "Änderungen von diesem Gerät werden nachgetragen …"; syncParts(); }
  }
  let partsTimer = null;
  function setPart(key, count) {
    const c = Math.max(0, Math.min(99, count | 0));
    splitCount(key, c, Math.min(state.parts.bp?.[key] || 0, c));
    touchParts();
  }
  function syncText(r, doc) {
    if (r.ok) return `Gespeichert, auf allen Geräten (${fmtTime(new Date().toISOString())})`;
    if (r.local) return `Nur auf diesem Gerät gespeichert. <a href="#/speichern">Speichern ${PC_APP ? "einrichten" : "auf dem Handy einrichten"} ›</a>`;
    return `Nur lokal gespeichert: ${escapeHtml(r.error || doc.error || "")} · <a href="#/speichern">Hilfe ›</a>`;
  }
  async function syncParts() {
    const r = await partsDoc.sync(() => state.parts, (live) => { replaceIn(state.parts, live); render(); });
    if (r.queued) return;
    state.partsSync = syncText(r, partsDoc);
    for (const id of ["#parts-sync", "#mods-sync", "#b-sync"]) { const el = $(id); if (el) el.innerHTML = state.partsSync; }
  }

  function partRow(i, p, opts = {}) {
    const c = partCount(i.id, p);
    const need = opts.needed === false ? 0 : p.count || 1;
    const ok = need && partHas(i.id, p) >= need;
    const best = p.options?.[0];
    const src = p.how === "unknown" ? "Fundort: siehe Wiki-Text" : best ? best.text : "";
    const all = opts.open && p.options?.length > 1
      ? `<ul>${p.options.map((o, idx) => `<li class="${idx ? "alt" : "best"}">${linkify(o.text, i.id)}${o.tip ? `<span class="tip">Tipp: ${linkify(o.tip)}</span>` : ""}</li>`).join("")}</ul>` : "";
    return `<div class="prow${ok ? " ok" : ""}" data-pkey="${escapeHtml(partKey(i.id, p.part))}">
      <div class="pinfo"><a class="pn" href="${partHref(i.id, p.part)}">${ok ? (c >= need ? "✓" : "⚒") : HOW_ICON[p.how] || "○"} ${escapeHtml(partDe(p))}${need > 1 ? ` <span class="muted">(${need}× nötig)</span>` : ""}</a>${FY().badge(partKey(i.id, p.part))}
        ${ok || !need ? "" : `<div class="m">${linkify(src, i.id)}${best?.tip && !all ? ` · Tipp: ${linkify(best.tip)}` : ""}</div>`}${ok ? "" : all}${need ? bpLine(i, p) : ""}</div>
      <div class="stepper small"><button data-pstep="-1" aria-label="weniger">−</button><span>${c}</span><button data-pstep="1" aria-label="mehr">+</button></div></div>`;
  }

  function renderParts() {
    const box = $("#parts-list");
    if (!box) return;
    if (!state.farm || !state.profile) { box.innerHTML = `<div class="empty">Lade Daten …</div>`; return; }
    const statusMap = itemStatusMap();
    const q = state.partsSearch.trim().toLowerCase();
    const mode = state.partsSort; // close | value | all | cleanup
    $("#parts-groups").innerHTML = ["Alle", "Warframes", "Waffen", "Begleiter", "Sonstiges"].map((g) => `<button data-pgroup="${g}" class="chip${state.partsGroup === g ? " on" : ""}">${g}</button>`).join("");
    const inGroup = (i) => state.partsGroup === "Alle" || (state.partsGroup === "Warframes" ? i.group === "Warframes"
      : state.partsGroup === "Waffen" ? ["Primär", "Sekundär", "Nahkampf", "Modular"].includes(i.group)
      : state.partsGroup === "Begleiter" ? ["Begleiter", "Begleiterwaffen"].includes(i.group)
      : !["Warframes", "Primär", "Sekundär", "Nahkampf", "Modular", "Begleiter", "Begleiterwaffen"].includes(i.group));
    const matches = (i) => !q || i.name.toLowerCase().includes(q) || (i.de || "").toLowerCase().includes(q) || partsOf(i).some((p) => partDe(p).toLowerCase().includes(q) || p.part.toLowerCase().includes(q));

    // Kaufen: fehlende Prime-Teile mit Platin-Preis
    if (mode === "buy") {
      const all = buyList().filter((x) => inGroup(x.i) && matches(x.i));
      const pr = prices();
      const cheap = all.filter((x) => x.price != null && x.price <= BUY_MAX);
      // Items, die sich komplett günstig kaufen lassen
      const byItem = {};
      for (const x of buyList()) (byItem[x.i.id] ||= { i: x.i, st: x.st, parts: [] }).parts.push(x);
      const full = Object.values(byItem).filter((g) => g.parts.every((x) => x.price != null)).map((g) => ({ ...g, sum: g.parts.reduce((s2, x) => s2 + x.price, 0) }))
        .filter((g) => g.sum <= BUY_MAX * 3).sort((a, b) => a.sum - b.sum);
      $("#parts-summary").innerHTML = `<div class="pickbox">${cheap.length ? `<b>${cheap.length === 1 ? "1 Teil" : `${cheap.length} Teile`}</b> für je höchstens ${BUY_MAX} Platin, zusammen ${fmt(cheap.reduce((s2, x) => s2 + x.price, 0))} Platin.` : pr.at ? "Kein fehlendes Teil unter " + BUY_MAX + " Platin." : "Noch keine Preise geladen."}
        ${full.length ? `<div class="m">Komplett fertig kaufen: ${full.slice(0, 6).map((g) => `${linkItem(g.i)} (${g.sum} Pl., +${fmt(g.st.open)})`).join(" · ")}</div>` : ""}
        <div class="m">Faustregel: bis ${BUY_MAX} Platin kaufen, bis 25 überlegen, darüber lieber Relikte farmen. Preise: günstigstes Verkaufsangebot auf warframe.market.</div></div>
        <div class="pricebar"><button class="mini" id="load-buy-prices">${pr.at ? "Preise aktualisieren" : "Platin-Preise holen"}</button><span class="m">${escapeHtml(state.priceStatus || (pr.at ? `Stand ${fmtTime(pr.at)}` : (PC_APP ? "Holt das PC-Programm von warframe.market; das iPhone zeigt danach den gespeicherten Stand." : "Nur am PC mit Erweiterung 1.4; das iPhone zeigt danach den gespeicherten Stand.")))}</span></div>`;
      const verdict = (p) => p == null ? ["", "noch kein Preis"] : p <= BUY_MAX ? ["v-buy", "kaufen"] : p <= 25 ? ["v-think", "überlegen"] : ["v-farm", "farmen"];
      box.innerHTML = all.slice(0, state.partsShown || 40).map((x) => { const [cls, txt] = verdict(x.price);
        return `<a class="item buy ${cls}" href="${partHref(x.i.id, x.p.part)}">${imgHtml(x.i)}
          <div><div class="n">${escapeHtml(x.i.name)} ${escapeHtml(partDe(x.p))}</div><div class="m">${x.pr.have}/${x.pr.need} Teile da · +${fmt(x.st.open)} Mastery${x.i.vaulted ? " · im Vault" : ""}</div></div>
          <div class="pts">${x.price != null ? `<b>${x.price} Pl.</b>` : "<b>–</b>"}<small>${txt}</small></div></a>`; }).join("")
        + (all.length > (state.partsShown || 40) ? `<button class="more" id="parts-more">${all.length - (state.partsShown || 40)} weitere anzeigen</button>` : "") || `<div class="empty">Keine fehlenden Prime-Teile.</div>`;
      const el = $("#parts-sync");
      if (el) el.innerHTML = state.partsSync;
      return;
    }
    // Farm-Kette: Teil -> Relikt -> Mission/Rotation -> Riss
    if (mode === "chain") {
      const rows = chainRows(statusMap, (i) => inGroup(i) && matches(i));
      const heads = ["Sofort öffnen: Relikt da, Riss offen", "Relikt da, auf passenden Riss warten", "Relikt farmen", "Nur im Vault"];
      const n = [0, 1, 2, 3].map((k) => rows.filter((r) => r.rank === k).length);
      $("#parts-summary").innerHTML = `<div class="pickbox">${rows.length ? `<b>${rows.length} fehlende Teile</b> aus Relikten: ${n[0] ? `${n[0]} sofort öffnen, ` : ""}${n[1] ? `${n[1]} Relikt schon da, ` : ""}${n[2]} farmbar, ${n[3]} nur im Vault.` : "Keine fehlenden Relikt-Teile."}
        <div class="m">Je Teil: aus welchem Relikt (Seltenheit, Chance), wo du das Relikt bekommst (Mission und Rotation) und ob gerade ein passender Void-Riss offen ist. ${state.world ? "" : "Risse werden noch geladen."}</div></div>`;
      let last = -1;
      const shown = rows.slice(0, state.partsShown || 40);
      box.innerHTML = shown.map((r) => {
        const h = r.rank !== last ? `<h3 class="ch-head">${heads[r.rank]} <span class="muted">(${n[r.rank]})</span></h3>` : "";
        last = r.rank;
        return `${h}<div class="item chainrow">${imgHtml(r.i)}<div><a class="n" href="${partHref(r.i.id, r.p.part)}">${escapeHtml(r.i.name)} ${escapeHtml(partDe(r.p))}</a>
          <div class="m">+${fmt(r.st.open)} Mastery${(r.p.count || 1) > 1 ? ` · ${r.p.count}× nötig, ${partHas(r.i.id, r.p)} da` : ""}</div></div>
          <div class="chainbox">${chainHtml(r.i, r.p, { relics: 1, missions: 1 })}</div></div>`;
      }).join("") + (rows.length > shown.length ? `<button class="more" id="parts-more">${rows.length - shown.length} weitere anzeigen</button>` : "") || `<div class="empty">Keine Treffer.</div>`;
      const el = $("#parts-sync");
      if (el) el.innerHTML = state.partsSync;
      return;
    }
    // Ressourcen: Bestand für alles, was dir fehlt
    if (mode === "res") {
      const need = {};
      for (const i of state.items) {
        if (statusMap[i.id].status !== "missing" || !inGroup(i)) continue;
        const add = (r) => { const x = (need[r.n] ||= { n: r.n, de: r.de, total: 0, items: [] }); x.total += r.c; if (!x.items.includes(i)) x.items.push(i); };
        buildNeeds(i).res.forEach(add);
        for (const p of partsOf(i)) craftNeeds(i, p)?.res.forEach(add);
      }
      const rows = Object.values(need).filter((x) => !q || x.de.toLowerCase().includes(q) || x.n.toLowerCase().includes(q)).sort((a, b) => b.items.length - a.items.length);
      $("#parts-summary").innerHTML = `<div class="m">Ressourcen, die deine fehlenden Items zum Bauen brauchen (Haupt-Blaupause und deine noch nicht gebauten Bauteil-Blaupausen). Trag ein, was du hast, dann prüft der Plan, was du sofort bauen kannst.</div>`;
      // Tabelle: Bild + Ressource | Bedarf | Fehlt | Bestand (änderbar) | für welche Items
      const known = resKnown();
      box.innerHTML = rows.length ? `<table class="dtab restab"><thead><tr><th>Ressource</th><th class="num">Bedarf</th><th class="num">Fehlt</th><th>Dein Bestand</th><th>Für</th></tr></thead><tbody>${rows.map((x) => { const have = resCount(x.n);
        const forging = FY().resN(x.n);
        const miss = Math.max(0, x.total - have - forging);
        return `<tr class="${have >= x.total ? "ok" : ""}"><td class="it">${imgHtml({ img: window.WFH_RES ? R().img(x.n) : null }, "th")}${resLink(x.n, x.de)}</td><td class="num" data-l="Bedarf">${fmt(x.total)}</td>
          <td class="num" data-l="Fehlt">${!known ? `<span class="muted">?</span>` : miss ? fmt(miss) : `<span class="okc">✓</span>`}${forging ? `<div class="m">⚒ ${fmt(forging)} in der Schmiede</div>` : ""}</td><td>${resStepper(x.n, have)}</td>
          <td class="for"><span class="muted">${x.items.length} Item${x.items.length > 1 ? "s" : ""}:</span> ${x.items.slice(0, 6).map(linkItem).join(", ")}${x.items.length > 6 ? ` <span class="muted">+${x.items.length - 6}</span>` : ""}</td></tr>`; }).join("")}</tbody></table>` : `<div class="empty">Keine Treffer.</div>`;
      const el = $("#parts-sync");
      if (el) el.innerHTML = state.partsSync;
      return;
    }
    // Aufräumen: Teile, die du nicht (mehr) brauchst
    if (mode === "cleanup") {
      const rows = [];
      for (const i of state.items) {
        const st = statusMap[i.id];
        for (const p of partsOf(i)) {
          const c = partCount(i.id, p);
          if (!c) continue;
          const need = partNeed(st, i.id, p);
          const spare = c - need;
          if (spare > 0) rows.push({ i, p, spare, d: ducats(i, p), why: need ? `${c} da, ${need} nötig` : st.status === "done" ? "Item schon gemeistert" : st.status === "missing" ? "Bauteil ist schon in der Schmiede" : st.status === "forge" ? "Item ist schon in der Schmiede" : "Item schon gebaut" });
        }
      }
      state.cleanupRows = rows;
      rows.sort((a, b) => (b.d || 0) * b.spare - (a.d || 0) * a.spare);
      const totalD = rows.reduce((s2, r) => s2 + (r.d || 0) * r.spare, 0);
      $("#parts-summary").innerHTML = rows.length
        ? `<div class="pickbox">Überzählig: ${(() => { const n = rows.reduce((s2, r) => s2 + r.spare, 0); return n === 1 ? "1 Teil" : `${n} Teile`; })()}${totalD ? `, zusammen <b>${fmt(totalD)} Dukaten</b>` : ""}<div class="m">Prime-Teile am Dukaten-Kiosk im Relais in Dukaten umwandeln (für Baro Ki'Teer) oder an Spieler verkaufen. Vorher den Platin-Preis auf warframe.market prüfen: Manche Teile bringen als Platin mehr.</div></div>`
        : `<div class="m">Nichts überzählig. Trag unter „Alle Teile“ auch Teile von Items ein, die du schon hast, dann zeigt dir die App hier, was weg kann.</div>`;
      const pr = prices();
      const tradeable = rows.filter((r) => r.i.prime);
      const totalP = tradeable.reduce((s2, r) => s2 + (priceOf(r.i, r.p) || 0) * r.spare, 0);
      if (tradeable.length) $("#parts-summary").innerHTML += `<div class="pricebar"><button class="mini" id="load-prices">${pr.at ? "Platin-Preise aktualisieren" : "Platin-Preise holen"}</button>
        <span class="m">${escapeHtml(state.priceStatus || (pr.at ? `Preise von warframe.market, ${fmtTime(pr.at)}` : (PC_APP ? "Fragt warframe.market ab." : "Fragt warframe.market ab (nur am PC mit Erweiterung).")))}${totalP ? ` · zusammen etwa <b>${fmt(totalP)} Platin</b>` : ""}</span></div>`;
      // Faustregel: ab ~1 Platin je 10 Dukaten lohnt der Verkauf an Spieler mehr als der Dukaten-Kiosk.
      const advice = (r) => { const p = priceOf(r.i, r.p); if (p == null) return ""; return `<br><span class="${r.d && p * 10 < r.d ? "muted" : "plat"}">${p} Platin</span><small>${r.d ? (p * 10 >= r.d ? "verkaufen" : "Dukaten") : "verkaufen"}</small>`; };
      box.innerHTML = rows.filter((r) => inGroup(r.i) && matches(r.i)).map((r) => `<a class="item cleanup" href="${partHref(r.i.id, r.p.part)}">${imgHtml(r.i)}
          <div><div class="n">${escapeHtml(r.i.name)} ${escapeHtml(partDe(r.p))}</div><div class="m">${escapeHtml(r.why)}</div></div>
          <div class="pts"><b>${r.spare}×</b>${r.d ? `${r.d} Dukaten` : r.i.prime ? "" : "kein Dukatenwert"}${advice(r)}</div></a>`).join("") || (rows.length ? `<div class="empty">Kein Treffer für diesen Filter.</div>` : "");
      return;
    }

    let list = state.items.filter((i) => partsOf(i).length && inGroup(i) && matches(i))
      .filter((i) => mode === "all" || statusMap[i.id].status === "missing")
      .map((i) => { const pr = partProgress(i); return { i, st: statusMap[i.id], pr, lack: statusMap[i.id].status === "missing" ? buildLack(i, pr) : null }; });
    if (mode === "close") list.sort((a, b) => (b.lack?.length === 0) - (a.lack?.length === 0) || (!b.pr.missing.length) - (!a.pr.missing.length) || (b.pr.have > 0) - (a.pr.have > 0) || (a.pr.need - a.pr.have) - (b.pr.need - b.pr.have) || b.st.open - a.st.open);
    else if (mode === "value") list.sort((a, b) => b.st.open - a.st.open);
    else list.sort((a, b) => a.i.name.localeCompare(b.i.name, "de"));

    const readyL = list.filter((x) => x.lack?.length === 0), lackL = list.filter((x) => x.lack?.length);
    const close = list.filter((x) => x.st.status === "missing" && x.pr.have > 0 && x.pr.missing.length).sort((a, b) => a.pr.missing.length - b.pr.missing.length).slice(0, 3);
    $("#parts-summary").innerHTML = readyL.length || close.length || lackL.length
      ? `<div class="pickbox">${readyL.length ? `Bereit zum Bauen: ${readyL.slice(0, 4).map((x) => linkItem(x.i)).join(", ")}${readyL.length > 4 ? ` und ${readyL.length - 4} weitere` : ""}<br>` : ""}${lackL.length ? `Alle Teile da, es fehlen Zutaten: ${lackL.slice(0, 4).map((x) => `${linkItem(x.i)} <span class="muted">(${escapeHtml(x.lack.slice(0, 2).join(", "))}${x.lack.length > 2 ? " …" : ""})</span>`).join(", ")}${lackL.length > 4 ? ` und ${lackL.length - 4} weitere` : ""}<br>` : ""}${close.length ? `Fast fertig: ${close.map((x) => `${linkItem(x.i)} <span class="muted">(fehlt: ${escapeHtml(x.pr.missing.map(partDe).join(", "))})</span>`).join(" · ")}` : ""}</div>`
      : `<div class="m">Trag mit + ein, welche Teile du schon hast (auch doppelte). Dann siehst du hier, was fast fertig ist. Gebaute Items erkennt die App selbst.</div>`;

    const shown = list.slice(0, state.partsShown || 40);
    box.innerHTML = shown.map(({ i, st, pr, lack }) => {
      const done = st.status !== "missing";
      const ready = lack?.length === 0;
      return `<div class="item pitem${ready ? " ready" : ""}" data-pitem="${escapeHtml(i.id)}">${imgHtml(i)}
        <div><a class="n" href="${itemHref(i.id)}">${escapeHtml(i.name)}</a><div class="m">${done ? (st.status === "done" ? "gemeistert, Teile nur fürs Aufräumen" : st.status === "forge" ? "in der Schmiede, Teile nur fürs Aufräumen" : "schon gebaut, Teile nur fürs Aufräumen") : pr.waiting ? "Letzte Bauteile sind in der Schmiede" : ready ? "Alle Teile da: bauen!" : lack ? `Alle Teile da, es fehlt noch: ${escapeHtml(lack.join(", "))}` : `${pr.have}/${pr.need} Teile da`}</div>
          ${done ? "" : `<div class="bar"><i style="width:${Math.round((pr.have / pr.need) * 100)}%"></i></div>`}</div>
        <div class="pts">${done ? (st.status === "forge" ? "⚒" : "✓") : `<b>+${fmt(st.open)}</b>Mastery`}</div>
        <div class="parts">${partsOf(i).map((p) => partRow(i, p, { needed: !done })).join("")}</div>
        <a class="more-btn" href="${itemHref(i.id)}">Alle Fundorte, Relikte und Wiki-Text ›</a></div>`;
    }).join("") + (list.length > shown.length ? `<button class="more" id="parts-more">${list.length - shown.length} weitere anzeigen</button>` : "") || `<div class="empty">Keine Items für diesen Filter.</div>`;
    const el = $("#parts-sync");
    if (el) el.innerHTML = state.partsSync;
  }

  // ---------- Meine Relikte (Bestand von Hand) ----------
  async function loadOwned() {
    const { data, pending } = await ownedDoc.load();
    if (data) replaceIn(state.owned, data);
    render();
    if (pending) { state.ownedSync = "Änderungen von diesem Gerät werden nachgetragen …"; syncOwned(); }
  }

  let saveTimer = null;
  function setCount(name, count) {
    const c = Math.max(0, Math.min(999, count | 0));
    if (c) state.owned.counts[name] = c; else delete state.owned.counts[name];
    state.owned.updatedAt = new Date().toISOString();
    ownedDoc.remember(state.owned);
    state.ownedSync = "Lokal gespeichert …";
    clearTimeout(saveTimer);
    saveTimer = setTimeout(syncOwned, 2000);
    render();
  }

  // Belohnung als Teil (bzw. Bauteil-Blaupause) eintragen
  function addRewardPart(rw) {
    const st = rw.i ? itemStatusMap()[rw.i] : null;
    const part = st ? rewardPart(rw, st.item) : null;
    if (part) { const k = partKey(st.item.id, part.part);
      const to = canBp(st.item, part) && / Blueprint$/.test(rw.n) ? (state.parts.bp ||= {}) : state.parts.have;
      to[k] = (to[k] || 0) + 1; }
    return { st, part };
  }

  // Relikt-Runde abhaken: ein Relikt weniger, die Belohnung (falls Bauteil) als Teil eintragen
  function gotReward(relic, rwName, from) {
    const r = state.relics?.[from || relic];
    const rw = r?.rw.find((x) => x.n === rwName);
    if (!rw) return;
    const { st, part } = addRewardPart(rw);
    const left = Math.max(0, (state.owned.counts[relic] || 0) - 1);
    state.lastGot = `Eingetragen: ${escapeHtml(part ? `${st.item.name} ${partDe(part)}` : rwDe(rw.n))}${part ? "" : " (kein Bauteil, nur Relikt abgezogen)"} · ${escapeHtml(relic)} noch ${left}×`;
    if (part) touchParts();
    setCount(relic, left);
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
    const r = await ownedDoc.sync(() => state.owned, (live) => { replaceIn(state.owned, live); render(); });
    if (r.queued) return;
    state.ownedSync = syncText(r, ownedDoc);
    renderOwnedStatus();
  }

  function renderOwnedStatus() {
    const el = $("#owned-sync");
    if (el) el.innerHTML = state.ownedSync;
  }

  function relicWorth(r, statusMap) {
    const needed = r.rw.filter((rw) => rewardValue(rw, statusMap).prio <= 1);
    return { needed, items: [...new Set(needed.map((rw) => statusMap[rw.i].item.name))], score: needed.reduce((s, rw) => s + (rw.c || 0), 0) };
  }

  // Stufen-Leiste (Lith, Meso, Neo, Axi, Requiem) mit Anzahl
  function renderEras(list, label) {
    const el = $("#relic-eras");
    if (!el) return;
    const sum = {};
    for (const x of list) sum[x.era] = (sum[x.era] || 0) + x.n;
    const all = Object.values(sum).reduce((a, b) => a + b, 0);
    el.innerHTML = ["Alle", ...ERAS].map((e) => `<button title="${e}: ${fmt(e === "Alle" ? all : sum[e] || 0)} ${label}" class="erab${e === "Alle" ? "" : ` e-${e.toLowerCase()}`}${state.relicEra === e ? " on" : ""}" data-era="${e}">
      ${e === "Alle" ? "" : `<span class="eraglyph">${e === "Requiem" ? "R" : e[0]}</span>`}<span class="en">${e}</span><small>${fmt(e === "Alle" ? all : sum[e] || 0)}</small></button>`).join("")
;
  }

  // Seitenleiste am PC: Fortschritt und nur das, was gerade ansteht
  let hudShown = false;
  function renderHud() {
    const el = $("#hud");
    if (!el || !state.profile || !state.items.length) return;
    const statusMap = itemStatusMap();
    const vals = Object.values(statusMap);
    const done = vals.filter((x) => x.status === "done").length;
    const pct = Math.round((done / vals.length) * 100);
    const inv = inventurDue();
    const fl = foundryList();
    const ready = fl.filter((x) => new Date(x.done) <= Date.now()).length;
    const intro = !hudShown; hudShown = true;
    el.innerHTML = `<div class="hud-ring${intro ? " intro" : ""}" style="--p:${pct}" title="${fmt(done)} von ${fmt(vals.length)}"><b${intro ? ` data-count="${pct}"` : ""}>${pct}%</b><small>gemeistert</small></div>
      ${window.WFHCycles?.mini(state.world) || ""}
      <div class="hud-rows">
        ${D().hud()}
        ${fl.length ? `<a href="#/bauen"><span>Schmiede</span><b>${ready ? `${ready} fertig` : `${fl.length} in Arbeit`}</b></a>` : ""}
        ${inv.due ? `<a href="#/inventur" class="due"><span>Inventur</span><b>fällig</b></a>` : ""}
      </div>`;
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
      .map(([name, r]) => ({ name, r, count: counts[name] || 0, ...relicWorth(r, statusMap) }))
      .filter((x) => !state.ownedNeed || x.needed.length);
    renderEras(rows.map((x) => ({ era: x.name.split(" ")[0], n: x.count })), "im Bestand");
    rows = rows.filter((x) => state.relicEra === "Alle" || x.name.startsWith(state.relicEra + " "));
    // Nach Stufe gruppiert (Lith → Meso → Neo → Axi → Requiem), damit man im Spalt schnell findet.
    const era = (n) => { const i = ERAS.indexOf(n.split(" ")[0]); return i < 0 ? 99 : i; };
    const byName = (a, b) => a.name.localeCompare(b.name, "de", { numeric: true });
    const sort = state.ownedSort;
    rows.sort(sort === "worth" ? (a, b) => b.score - a.score || b.count - a.count || byName(a, b)
      : sort === "count" ? (a, b) => b.count - a.count || byName(a, b)
      : sort === "name" ? byName : (a, b) => era(a.name) - era(b.name) || byName(a, b));

    // Zusammenfassung: was zuerst öffnen
    const mine = Object.entries(counts).filter(([n]) => state.relics[n]).map(([name, count]) => ({ name, count, ...relicWorth(state.relics[name], statusMap) }));
    const total = mine.reduce((s, x) => s + x.count, 0);
    const openFirst = mine.filter((x) => x.needed.length).sort((a, b) => b.score - a.score).slice(0, 3);
    $("#owned-summary").innerHTML = total
      ? `<div class="pickbox open-first">Zuerst öffnen: ${openFirst.length ? openFirst.map((x) => `<b>${escapeHtml(x.name)}</b> (${x.count}×)`).join(", ") : "keins deiner Relikte enthält noch fehlende Teile"}
          <div class="m">${total} Relikte von ${mine.length} Sorten eingetragen. ${openFirst.length ? `Darin: ${escapeHtml(openFirst[0].items.join(", "))}` : "Die übrigen eignen sich für Dukaten oder Handel."}</div></div>`
      : `<div class="m">Noch keine Relikte eingetragen. Mit + und − zählst du deinen Bestand (aus dem Spiel: Arsenal → Relikte).</div>`;

    let lastEra = "";
    box.innerHTML = rows.slice(0, 300).map((x) => {
      const e = x.name.split(" ")[0];
      const head = sort === "era" && e !== lastEra ? `<h3 class="era e-${e.toLowerCase()}">${escapeHtml(e)} <span>${rows.filter((r) => r.name.startsWith(e + " ")).reduce((s2, r) => s2 + r.count, 0)} im Bestand</span></h3>` : "";
      lastEra = e;
      const open = state.ownedOpen.has(x.name);
      const rewards = open
        ? `<div class="farm">${x.r.rw.map((rw) => { const v = rewardValue(rw, statusMap); return `<div class="rw ${v.cls}"><div><b>${escapeHtml(rwName(rw, statusMap))}</b><div class="m">${escapeHtml(v.label)}</div></div><div class="pts">${rw.c != null ? `${String(rw.c).replace(".", ",")} %` : ""}${rw.d ? `<br>${rw.d} Dukaten` : ""}</div></div>`; }).join("")}
            <div class="m">${x.r.v ? "Im Vault: droppt aktuell nicht." : `Farmen: ${escapeHtml(x.r.best[0]?.text || "?")}${x.r.best[0]?.tip ? ` · Tipp: ${escapeHtml(x.r.best[0].tip)}` : ""}`}</div></div>`
        : "";
      return `${head}<div class="item relic-own e-${e.toLowerCase()}${x.count ? " has" : ""}" data-owned="${escapeHtml(x.name)}">
        <div class="rname"><span class="eraglyph">${escapeHtml(e === "Requiem" ? "R" : e[0])}</span><a href="${relicHref(x.name)}">${escapeHtml(x.name.replace(e + " ", ""))}</a>${D().badge(D().relicVault(x.name))}</div>
        <div><div class="n">${x.needed.length ? `${x.needed.length} Teil${x.needed.length > 1 ? "e" : ""} für dich` : "nichts mehr für Mastery"}</div>
          <div class="m">${x.items.length ? linkify(x.items.join(", ")) : escapeHtml(x.r.rw.slice(0, 3).map((rw) => rwName(rw, statusMap)).join(", "))}</div></div>
        <div class="stepper"><button data-step="-1" aria-label="weniger">−</button><span>${x.count}</span><button data-step="1" aria-label="mehr">+</button></div>
        ${rewards}</div>`;
    }).join("") || `<div class="empty">Keine Relikte für diesen Filter.</div>`;
    renderOwnedStatus();
  }

  // ---------- Persönliches Wiki: Links, Verzeichnisse, Detailseiten ----------
  const itemHref = (id) => `#/i/${encodeURIComponent(id)}`;
  const partHref = (id, part) => `#/p/${encodeURIComponent(id + "|" + part)}`;
  const relicHref = (name) => `#/r/${encodeURIComponent(name)}`;
  const byId = () => { if (!idx.byId) { idx.byId = {}; for (const i of state.items) idx.byId[i.id] = i; } return idx.byId; };
  const idx = { byId: null, link: null, linkRx: null, partRelics: null, missions: null };
  function resetIndexes() { idx.byId = null; idx.link = null; idx.linkRx = null; idx.partRelics = null; idx.missions = null; }

  // Item-Namen (englisch und deutsch) und Relikt-Namen im Fließtext anklickbar machen.
  // Arbeitet auf reinem Text, gibt sicheres HTML zurück.
  const LINK_SKIP = new Set(["Fang", "Gram", "Item", "Forma", "Kunai", "Lato", "Skana"]);
  const RELIC_RX = "(?:Lith|Meso|Neo|Axi) [A-Z]\\d{1,2}|Requiem (?:IV|III|II|I|Eterna)\\b";
  // Dazu Ressourcen (#/res/…) und Mods mit mehrteiligem Namen (#/mod/…), sobald deren Daten geladen sind.
  function linkIndex() {
    const resData = window.WFH_RES ? R().names() : null;
    const ver = `${!!resData}|${!!state.mods}|${!!state.missions}`;
    if (idx.linkRx && idx.linkVer === ver) return idx.linkRx;
    if (!state.items.length) return null;
    idx.linkVer = ver;
    idx.link = {};
    for (const i of state.items) for (const n of [i.name, i.de]) {
      if (n && n.length >= 3 && !LINK_SKIP.has(n) && !idx.link[n]) idx.link[n] = { t: "i", id: i.id };
    }
    if (resData) for (const [en, de] of Object.entries(resData)) for (const n of [de, en]) {
      if (n && n.length >= 4 && !idx.link[n]) idx.link[n] = { t: "r", id: en };
    }
    // Einwortige Mod-Namen ("Stromlinie", "Verstärken") sind normale Wörter, die bleiben unverlinkt
    if (state.mods) for (const m of state.mods) for (const n of [m.de, m.n]) {
      if (n && n.length >= 8 && /[ :]/.test(n.trim()) && !idx.link[n]) idx.link[n] = { t: "m", id: m.id };
    }
    const esc = (n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const names = Object.keys(idx.link).sort((a, b) => b.length - a.length).map(esc);
    // Missionen ("Mot (Void)") zuerst, damit "Mot" nicht als Item-Name greift
    idx.mission = {};
    for (const [k, n] of Object.entries(state.missions?.nodes || {})) if (n.n && n.d.length && !idx.mission[n.n]) idx.mission[n.n] = k;
    const mnames = Object.keys(idx.mission).sort((a, b) => b.length - a.length).map(esc);
    idx.linkRx = new RegExp(`(${RELIC_RX})|${mnames.length ? `(?<![\\wÄÖÜäöüß-])(${mnames.join("|")})|` : "()"}(?<![\\wÄÖÜäöüß-])(${names.join("|")})(?![\\wÄÖÜäöüß])`, "g");
    return idx.linkRx;
  }
  function linkify(text, selfId) {
    const t = String(text ?? "");
    const rx = linkIndex();
    if (!rx) return escapeHtml(t);
    let out = "", last = 0;
    rx.lastIndex = 0;
    for (let m; (m = rx.exec(t)); ) {
      out += escapeHtml(t.slice(last, m.index));
      if (m[1]) out += state.relics?.[m[1]] ? `<a class="lk relic" href="${relicHref(m[1])}">${escapeHtml(m[1])}</a>` : escapeHtml(m[1]);
      else if (m[2]) out += `<a class="lk mis" href="${missionHref(idx.mission[m[2]])}">${escapeHtml(m[2])}</a>`;
      else {
        const x = idx.link[m[3]];
        out += x.id === selfId ? escapeHtml(m[3])
          : x.t === "r" ? `<a class="lk res" href="#/res/${encodeURIComponent(x.id)}">${escapeHtml(m[3])}</a>`
          : x.t === "m" ? `<a class="lk" href="${modHref(x.id)}" data-modtip="${escapeHtml(x.id)}">${escapeHtml(m[3])}</a>`
          : `<a class="lk" href="${itemHref(x.id)}">${escapeHtml(m[3])}</a>`;
      }
      last = m.index + m[0].length;
    }
    return out + escapeHtml(t.slice(last));
  }
  // Verlinkter Text mit Element-Symbolen (Hitze, Kälte …); Symbole nur außerhalb der Link-Tags
  const richText = (text, selfId) => {
    const h = linkify(text, selfId);
    return window.WFElem ? h.replace(/(<[^>]+>)|([^<]+)/g, (all, tag, txt) => tag || WFElem.decorate(txt)) : h;
  };

  // Welche Relikte enthalten welches Teil? "itemId|Part" -> [{ relic, c, r }]
  function partRelics() {
    if (idx.partRelics || !state.relics || !state.farm) return idx.partRelics || {};
    const map = {};
    const items = byId();
    for (const [name, r] of Object.entries(state.relics)) for (const rw of r.rw) {
      const it = rw.i && items[rw.i];
      const p = it && rewardPart(rw, it);
      if (!p) continue;
      (map[partKey(it.id, p.part)] ||= []).push({ relic: name, c: rw.c, r: rw.r, v: r.v, n: rw.n });
    }
    for (const l of Object.values(map)) l.sort((a, b) => a.v - b.v || (b.c || 0) - (a.c || 0));
    return (idx.partRelics = map);
  }
  const RARITY_DE = { Common: "gewöhnlich", Uncommon: "ungewöhnlich", Rare: "selten" };

  // ---------- Farm-Kette: Teil -> Relikt -> Mission/Rotation -> Riss ----------
  // Aktive Void-Risse je Stufe (normal zuerst, Überleben/Verteidigung bevorzugt)
  function fissuresFor(era) {
    const now = Date.now();
    return (state.world?.fissures || []).filter((f) => new Date(f.expiry) > now && (f.tier === era || (f.tier === "Omnia" && era !== "Requiem")))
      .sort((a, b) => (a.isHard - b.isHard) || (PREFERRED.test(b.missionType) - PREFERRED.test(a.missionType)));
  }
  function varziaRelics() {
    const vt = state.world?.vaultTrader;
    if (!vt?.inventory?.length || new Date(vt.expiry) <= Date.now()) return new Set();
    const byU = {};
    for (const [n, r] of Object.entries(state.relics || {})) if (r.u) byU[r.u] = n;
    return new Set(vt.inventory.map((x) => byU[(x.uniqueName || "").split("/").pop()]).filter(Boolean));
  }
  // Relikte für ein Teil, beste zuerst: im Bestand, dann farmbar (nach Chance), dann Vault
  function chainFor(i, p) {
    const list = partRelics()[partKey(i.id, p.part)] || [];
    const counts = state.owned.counts;
    const varzia = varziaRelics();
    return list.map((x) => ({ ...x, own: counts[x.relic] || 0, varzia: varzia.has(x.relic), best: state.relics?.[x.relic]?.best || [] }))
      .sort((a, b) => (!!b.own - !!a.own) || (a.v - b.v) || (b.varzia - a.varzia) || (b.c || 0) - (a.c || 0));
  }
  function fisLine(f) {
    return `${escapeHtml(glossCell(f.missionType))} · ${escapeHtml(glossCell(f.node))}${f.isHard ? " (Stahlpfad)" : ""}, bis ${new Date(f.expiry).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}`;
  }
  function chainStepHtml(x, missions) {
    const era = x.relic.split(" ")[0];
    const fis = fissuresFor(era);
    const pct = x.c != null ? ` · ${String(x.c).replace(".", ",")} %` : "";
    const badge = x.own ? `<span class="tag ready">${x.own}× im Bestand</span>` : x.varzia ? `<span class="tag ready">gerade bei Varzia</span>` : x.v ? `<span class="tag lock">Vault</span>` : "";
    const head = `<div class="ch-relic"><span class="ch-ico ${escapeHtml(era.toLowerCase())}">◆</span><a href="${relicHref(x.relic)}"><b>${escapeHtml(x.relic)}</b></a> <span class="muted">${RARITY_DE[x.r] || ""}${pct}</span> ${badge}</div>`;
    const open = fis.length ? `<div class="ch-step fis"><span class="ch-k">Öffnen</span><span><b>Riss offen:</b> ${fisLine(fis[0])}${fis.length > 1 ? ` <span class="muted">+${fis.length - 1} weitere</span>` : ""}</span></div>`
      : `<div class="ch-step"><span class="ch-k">Öffnen</span><span class="muted">in einem ${escapeHtml(era)}-Riss (gerade keiner offen, Risse wechseln laufend)</span></div>`;
    let get = "";
    if (x.own) get = "";
    else if (x.v) get = `<div class="ch-step"><span class="ch-k">Holen</span><span class="muted">${x.varzia ? "Jetzt bei Varzia (Maroos Basar, Mars) für Aya." : "Im Vault: droppt nirgends. Nur per Handel oder wenn Varzia es anbietet."}</span></div>`;
    else get = x.best.slice(0, missions).map((o, k) => `<div class="ch-step${k ? " alt" : ""}"><span class="ch-k">${k ? "oder" : "Farmen"}</span><span>${linkify(o.text)}${o.rh ? `<small class="ch-rh">${escapeHtml(o.rh)}</small>` : ""}${o.tip && !k ? `<small class="tip">Tipp: ${linkify(o.tip)}</small>` : ""}</span></div>`).join("");
    return `<div class="chain${x.own ? " own" : x.v && !x.varzia ? " vault" : ""}">${head}${get}${x.v && !x.own && !x.varzia ? "" : open}</div>`;
  }
  // relics: wie viele Relikte zeigen, missions: Orte je Relikt
  function chainHtml(i, p, { relics = 3, missions = 2 } = {}) {
    const all = chainFor(i, p);
    if (!all.length) return "";
    const live = all.filter((x) => x.own || !x.v || x.varzia);
    const vault = all.filter((x) => !(x.own || !x.v || x.varzia));
    const shown = live.slice(0, relics);
    const more = live.length - shown.length;
    return `<div class="chains">${shown.map((x) => chainStepHtml(x, missions)).join("")}
      ${more > 0 ? `<div class="m">${more} weitere Relikt${more > 1 ? "e" : ""}: ${live.slice(relics).map((x) => `<a href="${relicHref(x.relic)}">${escapeHtml(x.relic)}</a>`).join(", ")}</div>` : ""}
      ${vault.length ? `<div class="m ch-vault">${live.length ? "Außerdem im Vault" : "Nur im Vault (Handel oder Varzia)"}: ${vault.map((x) => `<a href="${relicHref(x.relic)}">${escapeHtml(x.relic)}</a>`).join(", ")}</div>` : ""}</div>`;
  }
  // Überblick: alle fehlenden Relikt-Teile mit ihrer Kette, sortiert nach "geht sofort"
  function chainRows(statusMap, keep) {
    const rows = [];
    for (const i of state.items) {
      const st = statusMap[i.id];
      if (st.status !== "missing" || !keep(i)) continue;
      for (const p of partsOf(i)) {
        if (partHas(i.id, p) >= (p.count || 1)) continue;
        const ch = chainFor(i, p);
        if (!ch.length) continue;
        const top = ch[0];
        const rank = top.own ? (fissuresFor(top.relic.split(" ")[0]).length ? 0 : 1) : !top.v ? 2 : top.varzia ? 2 : 3;
        rows.push({ i, p, st, ch, top, rank });
      }
    }
    return rows.sort((a, b) => a.rank - b.rank || b.st.open - a.st.open || a.i.name.localeCompare(b.i.name, "de"));
  }

  function stepperHtml(key, c, kind = "p") {
    return `<div class="stepper small" data-${kind}key="${escapeHtml(key)}"><button data-${kind}step="-1" aria-label="weniger">−</button><span>${c}</span><button data-${kind}step="1" aria-label="mehr">+</button></div>`;
  }

  // Familie: Grundversion, Prime, Wraith, Vandal, Kuva, Tenet, Prisma, Akimbo …
  function family(i) {
    const base = (n) => n.replace(/^(Kuva|Tenet|Prisma|Coda|Dex|Mk1-|Rakta|Sancti|Secura|Telos|Synoid|Vaykor|Ak|Twin)\s?/i, "").replace(/\s(Prime|Wraith|Vandal|Umbra|Incarnon)$/i, "").toLowerCase();
    const b = base(i.name);
    if (b.length < 3) return [];
    return state.items.filter((x) => x.id !== i.id && base(x.name) === b).slice(0, 8);
  }

  function itemPage(id) {
    const i = byId()[id];
    if (!i) return `<div class="empty">Item nicht gefunden.</div>`;
    const st = itemStatusMap()[id];
    const parts = partsOf(i);
    const pr = partProgress(i);
    const f = state.farm?.[id];
    const done = st.status !== "missing";
    const ready = !done && pr && pr.need && !pr.missing.length && !pr.waiting;
    const statusText = st.status === "done" ? "Gemeistert" : st.status === "forge" ? "In der Schmiede" : pr?.waiting && !done ? "Letzte Bauteile sind in der Schmiede" : st.status === "progress" ? `Rang ${st.rank} von ${i.cap}` : ready && buildLack(i, pr)?.length ? `Alle Teile da, es fehlt noch: ${buildLack(i, pr).join(", ")}` : ready ? (pr.toBuild.length ? "Alle Blaupausen da: erst die Bauteile bauen" : "Alle Teile da: in der Schmiede bauen") : pr && pr.have ? `${pr.have} von ${pr.need} Teilen da` : "Noch nicht im Besitz";
    const tags = [
      `<span class="tag">${escapeHtml(i.group)}</span>`,
      i.prime ? `<span class="tag prime">Prime</span>${D().badge(D().itemVault(i))}` : "",
      i.mr ? `<span class="tag${i.mr > state.profile.mr ? " lock" : ""}">ab MR ${i.mr}</span>` : "",
      i.cap > 30 ? `<span class="tag">Rang ${i.cap}</span>` : "",
      i.released ? `<span class="tag">seit ${escapeHtml(i.released.slice(0, 4))}</span>` : "",
    ].join("");
    const pctRank = Math.round((st.rank / i.cap) * 100);
    const head = `<header class="phead">${imgHtml(i, "big")}
      <div><h1>${escapeHtml(i.name)}</h1>${i.de && i.de !== i.name ? `<div class="m">Im deutschen Spiel: ${escapeHtml(i.de)}</div>` : ""}<div class="tags">${tags}</div><div class="gbtn">${G().itemButton(i)}</div></div></header>
      ${X().marksHtml(i)}
      <div class="pstat${ready ? " ready" : ""}"><div><b>${escapeHtml(statusText)}</b><div class="m">${st.open ? `+${fmt(st.open)} Mastery offen` : `${fmt(st.max)} Mastery verdient`}</div></div>
      ${st.status === "progress" ? `<div class="bar"><i style="width:${pctRank}%"></i></div>` : ""}</div>`;

    const pr2 = partRelics();
    const partList = parts.length ? `<div class="plist">${parts.map((p) => {
      const c = partCount(id, p);
      const need = done ? 0 : p.count || 1;
      const ok = need && partHas(id, p) >= need;
      const rel = pr2[partKey(id, p.part)] || [];
      const chain = !ok && !done && rel.length ? chainHtml(i, p, { relics: 2, missions: 1 }) : "";
      const opts = ok || done ? "" : chain ? chain : p.how === "unknown" ? `<div class="m">Fundort: siehe Wiki-Text unten</div>`
        : `<ul class="opts">${(p.options || []).slice(0, 3).map((o, k) => `<li class="${k ? "alt" : "best"}">${linkify(o.text, id)}${o.tip ? `<span class="tip">Tipp: ${linkify(o.tip, id)}</span>` : ""}${k ? "" : elemHtml(o.text, true)}</li>`).join("")}</ul>`;
      return `<div class="prow${ok ? " ok" : ""}"><div class="pinfo">
          <a class="pn" href="${partHref(id, p.part)}">${ok ? (c >= need ? "✓" : "⚒") : done ? "·" : HOW_ICON[p.how] || "○"} ${escapeHtml(partDe(p))}${need > 1 ? ` <span class="muted">(${need}× nötig)</span>` : ""}</a>${FY().badge(partKey(id, p.part))}
          ${opts}${done ? "" : bpLine(i, p) + craftHtml(i, p)}</div>
        ${stepperHtml(partKey(id, p.part), c)}</div>`;
    }).join("")}</div>` : "";
    // Gemeistert: Teile braucht man nur noch zum Nachschauen, dafür stehen die Builds vorn
    const partsHtml = !partList ? "" : done ? `<details class="pfold"><summary>Teile ansehen (${parts.length})</summary>${partList}</details>` : `<h2>Teile</h2>${partList}`;
    const market = f?.market ? `<div class="note">Markt: ${f.market.credits ? `Blaupause für ${fmt(f.market.credits)} Credits` : ""}${f.market.credits && f.market.platinum ? " · " : ""}${f.market.platinum ? `fertig für ${fmt(f.market.platinum)} Platin` : ""}</div>` : "";
    const level = st.status === "progress" ? `<div class="note">Noch ${i.cap - st.rank} Ränge leveln, z. B. in einer Überleben-Mission mit Nekros oder Ember.</div>` : "";
    const fam = family(i);
    const famHtml = fam.length ? `<h2>Verwandte Items</h2><div class="linkrow">${fam.map((x) => { const s = itemStatusMap()[x.id]; return `<a class="pill ${s.status}" href="${itemHref(x.id)}">${escapeHtml(x.name)}<small>${s.status === "done" ? "✓" : s.status === "progress" ? `Rang ${s.rank}` : s.status === "forge" ? "⚒ Schmiede" : "fehlt"}</small></a>`; }).join("")}</div>` : "";
    const wiki = i.wiki ? `<h2>Laut Wiki</h2><div class="wiki-acq page">${wikiAcqHtml(i).replace('<div class="wt">Laut Wiki</div>', "")}</div>` : "";
    const xpKnown = state.profile?.xp?.[id] !== undefined;
    const builtBtn = xpKnown || st.status === "forge" ? "" : st.forged
      ? `<div class="note">Die Schmiede-Zeit ist um: zählt automatisch als gebaut (Rang 0). Sobald du es levelst, kommt der echte Rang aus dem Profil.</div>`
      : st.built
      ? `<div class="note">Als gebaut markiert (Rang 0). Sobald du es levelst, kommt der echte Rang aus dem Profil. <button class="mini" data-built="${escapeHtml(id)}" data-v="0">Doch nicht gebaut</button></div>`
      : `<div class="builtrow"><button class="mini" data-built="${escapeHtml(id)}" data-v="1">Hab ich schon gebaut (Rang 0)</button><span class="m">Gebaute, nie benutzte Items fehlen im Profil.</span></div>`;
    const inFoundry = FY().find(id);
    const foundryBtn = inFoundry ? FY().note(id)
      : !done && ready && pr.toBuild.length ? `<div class="note">Erst bauen: ${pr.toBuild.map((p) => escapeHtml(partDe(p))).join(", ")} (Bauteil-Blaupausen, je ${fmtDur(pr.toBuild[0].craft?.bt || 43200)} in der Schmiede, was dafür fehlt steht oben beim Teil). Danach das Item selbst.</div>`
      : !done && (ready || !parts.length) && buildNeeds(i).bt ? `<button class="btn" data-startbuild="${escapeHtml(id)}">In der Schmiede gestartet</button><div class="m">Zieht Teile und eingetragene Ressourcen ab und merkt sich die Fertig-Zeit.</div>`
      : !done && pr?.waiting ? `<div class="note">Noch in der Schmiede: ${pr.building.map((p) => escapeHtml(partDe(p))).join(", ")}. Danach kannst du das Item selbst bauen.</div>` : "";
    const buildsHtml = (window.WFHBuilds ? WFHBuilds.itemSection(i) : "") + (window.WFHRiven ? WFHRiven.itemSection(i) : "");
    // Im Spiel schon gestartet: nur Restzeit eintragen, ohne Teile abzuziehen
    const forgeForm = !inFoundry && !done && !st.built && buildNeeds(i).bt ? FY().form(id) : "";
    const woher = done || !window.WFHWissen?.woher ? "" : WFHWissen.woher(W(), i);
    if (st.status === "done") return head + `<div class="pgrid"><div class="pcol">${buildsHtml}</div><div class="pcol">${partsHtml}${famHtml}${market}${wiki}</div></div>`;
    return head + `<div class="pgrid"><div class="pcol">${level}${woher}${partsHtml}${st.status === "forge" ? "" : buildHtml(i)}${foundryBtn}${forgeForm}${builtBtn}</div><div class="pcol">${buildsHtml}${market}${famHtml}${wiki}</div></div>`;
  }

  function partPage(arg) {
    const cut = arg.lastIndexOf("|");
    const id = arg.slice(0, cut), part = arg.slice(cut + 1);
    const i = byId()[id];
    const p = i && partsOf(i).find((x) => x.part === part);
    if (!p) return `<div class="empty">Teil nicht gefunden.</div>`;
    const st = itemStatusMap()[id];
    const c = partCount(id, p);
    const need = st.status === "missing" ? p.count || 1 : 0;
    const has = partHas(id, p), forged = has > c;
    const d = ducats(i, p);
    const rel = partRelics()[partKey(id, p.part)] || [];
    const itemState = st.status === "done" ? "schon gemeistert" : st.status === "forge" ? "schon in der Schmiede" : "schon gebaut";
    const verdict = need ? (c < need && has >= need ? "In der Schmiede, muss nicht mehr gefarmt werden." : c >= need ? `Hast du (${c}×). ${c > need ? `${c - need}× übrig.` : ""}` : `Fehlt dir noch${need > 1 ? ` (${need}× nötig, ${c} da${forged ? `, ${has - c} in der Schmiede` : ""})` : ""}.`)
      : c ? `Überzählig (${c}×): ${i.name} ist ${itemState}. Kann weg.` : `Brauchst du nicht mehr, ${i.name} ist ${itemState}.`;
    return `<header class="phead">${imgHtml(i, "big")}<div><div class="m"><a href="${itemHref(id)}">${escapeHtml(i.name)}</a></div><h1>${escapeHtml(partDe(p))}</h1>
        <div class="tags"><span class="tag">${escapeHtml(i.group)}</span>${d ? `<span class="tag prime">${d} Dukaten</span>` : ""}</div></div></header>
      <div class="pstat${need && has < need ? "" : " ok"}"><div><b>${escapeHtml(verdict)}</b><div class="m">Bestand im Spiel</div></div>${stepperHtml(partKey(id, p.part), c)}</div>
      ${FY().find(partKey(id, p.part)) ? FY().note(partKey(id, p.part)) : need && canBp(i, p) ? bpLine(i, p) + FY().form(partKey(id, p.part)) : ""}
      ${need && has < need ? H().triesHtml(i, p) : ""}
      ${rel.length ? `<h2>Farm-Kette</h2><div class="m sub">Teil → Relikt → Mission und Rotation → im passenden Void-Riss öffnen.</div>${chainHtml(i, p, { relics: 6, missions: 3 })}`
        : p.how === "unknown" ? `<div class="note">Fundort steht im Wiki-Text auf der Seite von <a href="${itemHref(id)}">${escapeHtml(i.name)}</a>.</div>`
        : `<h2>So bekommst du es</h2><ul class="opts">${(p.options || []).map((o, k) => `<li class="${k ? "alt" : "best"}">${linkify(o.text, id)}${o.tip ? `<span class="tip">Tipp: ${linkify(o.tip, id)}</span>` : ""}</li>`).join("")}</ul>`}
      <h2>Andere Teile von ${escapeHtml(i.name)}</h2><div class="linkrow">${partsOf(i).filter((x) => x !== p).map((x) => `<a class="pill${partHas(id, x) >= (x.count || 1) ? " done" : ""}" href="${partHref(id, x.part)}">${escapeHtml(partDe(x))}<small>${partHas(id, x) > partCount(id, x) ? "⚒ Schmiede" : `${partCount(id, x)}× da`}</small></a>`).join("")}</div>`;
  }

  function relicPage(name) {
    const r = state.relics?.[name];
    if (!r) return `<div class="empty">${state.relics ? "Relikt nicht gefunden." : "Lade Relikt-Daten …"}</div>`;
    const statusMap = itemStatusMap();
    const count = state.owned.counts[name] || 0;
    const w = relicWorth(r, statusMap);
    const era = name.split(" ")[0];
    const refinable = era !== "Requiem"; // bei Requiem-Relikten sind alle Mods gleich wahrscheinlich
    const lvl = refinable ? state.relicRefine || 0 : 0;
    const chance = (rw) => (refinable && lvl && rw.r ? WFHRot.REFINE[lvl][rw.r] : rw.c);
    const rows = r.rw.map((rw) => {
      const v = rewardValue(rw, statusMap);
      const st = rw.i ? statusMap[rw.i] : null;
      const p = st ? rewardPart(rw, st.item) : null;
      const label = p ? `<a href="${partHref(st.item.id, p.part)}">${escapeHtml(rwName(rw, statusMap))}</a>` : st ? `<a href="${itemHref(st.item.id)}">${escapeHtml(rw.n)}</a>` : escapeHtml(rwDe(rw.n));
      const c = chance(rw), diff = lvl && c != null ? c - rw.c : 0;
      // Tabellen-Zeile: Bild | Belohnung | Seltenheit | Chance | Dukaten | Bekommen
      return `<div class="rw rwt ${v.cls}">${st ? imgHtml(st.item, "th") : `<span class="th"></span>`}<div class="rwn"><b>${label}</b><div class="m">${escapeHtml(v.label)}</div></div>
        <span class="rar ${escapeHtml((rw.r || "").toLowerCase())}">${RARITY_DE[rw.r] || ""}</span><span class="num${diff > 0 ? " up" : diff < 0 ? " down" : ""}">${c != null ? pctTxt(c) : ""}</span><span class="num">${rw.d ? `${rw.d}<small> Dukaten</small>` : ""}</span>
        ${count ? `<button class="mini got" data-got="${escapeHtml(name)}" data-rw="${escapeHtml(rw.n)}">Bekommen</button>` : ""}</div>`;
    }).join("");
    const refine = refinable ? `<div class="refine" role="group" aria-label="Veredelung">${WFHRot.REFINE.map((x, k) => `<button data-refine="${k}" class="${k === lvl ? "on" : ""}" aria-pressed="${k === lvl}">${x.n}<small>${x.cost ? `${x.cost} Spuren` : "gratis"}</small></button>`).join("")}</div>
      <div class="m sub">${w.needed.length ? (w.needed.some((rw) => rw.r === "Rare") ? "Dir fehlt das seltene Teil: Strahlend lohnt sich (10 statt 2 %)." : w.needed.every((rw) => rw.r === "Common") ? "Dir fehlen nur gewöhnliche Teile: am besten intakt öffnen, Veredeln senkt ihre Chance." : "Dir fehlt ein ungewöhnliches Teil: Strahlend hebt es von 11 auf 20 %.") : "Dir fehlt hier nichts, Veredeln lohnt sich nur für das seltene Teil zum Tauschen."}</div>` : "";
    const oldRequiem = /^Requiem I/.test(name);
    const where = oldRequiem && r.v ? `<div class="note">Droppt nicht mehr, es wurde durch <a href="${relicHref("Requiem Eterna")}">Requiem Eterna</a> ersetzt. Die alten Requiem-Relikte gibt es noch bei Palladino (Eisenwacht, Erde).</div>`
      : r.v ? `<div class="note">Im Vault: droppt aktuell nicht. Nur per Handel oder bei Varzia (Prime Resurgence).</div>`
      : `<h2>Wo farmen</h2>${r.pl ? `<div class="note">Prime Legends: droppt dauerhaft auf Perita im Tau-System (nach der Tau-Quest). Bei Catulast gibt es das Relikt auch für Ansehen.</div>` : ""}<ul class="opts">${r.best.map((o, k) => `<li class="${k ? "alt" : "best"}">${linkify(o.text)}${o.rh ? `<small class="ch-rh">${escapeHtml(o.rh)}</small>` : ""}${o.tip ? `<span class="tip">Tipp: ${linkify(o.tip)}</span>` : ""}</li>`).join("")}</ul>${state.relicsAsOf ? `<div class="src">Offizielle Drop-Tabelle, Stand ${new Date(state.relicsAsOf).toLocaleDateString("de-DE")}. Angegeben ist die Chance je Belohnung.</div>` : ""}`;
    const fis = fissuresFor(era);
    let fisHtml = `<h2>Öffnen</h2>${era === "Requiem" ? `<div class="m">Nur in Requiem-Rissen auf der Kuva-Festung, nicht in Omnia-Rissen.</div>` : ""}${fis.length ? `<div class="linkrow small">${fis.slice(0, 4).map((f) => `<span class="pill${PREFERRED.test(f.missionType) ? " ready" : ""}">${fisLine(f)}</span>`).join("")}</div>` : `<div class="m">Gerade kein ${escapeHtml(era)}-Riss offen. Risse wechseln laufend, schau später nochmal.</div>`}`;
    if (count) fisHtml += C().squadHtml(name, w.items || []);
    return `<header class="phead"><div class="relicbadge ${escapeHtml(era.toLowerCase())}">${escapeHtml(era)}</div>
        <div><h1>${escapeHtml(name)}</h1><div class="tags">${r.v ? "" : `<span class="tag ok">droppt aktuell</span>`}${r.pl ? `<span class="tag">Prime Legends</span>` : ""}${D().badge(D().relicVault(name))}</div></div></header>
      <div class="pstat${w.needed.length ? " ready" : ""}"><div><b>${w.needed.length ? `${w.needed.length} Teil${w.needed.length > 1 ? "e" : ""} für dich` : "Nichts mehr für Mastery"}</b><div class="m">${count ? `Du hast ${count}×` : "Nicht in deinem Bestand"}</div></div>${stepperHtml(name, count, "r")}</div>
      <h2>Belohnungen</h2>${refine}${count ? `<div class="m sub">Relikt geöffnet? Tipp bei der Belohnung auf „Bekommen“: Das zieht ein ${escapeHtml(name)} ab und trägt das Teil ein.</div>` : ""}<div class="rwlist rwtab${count ? " got" : ""}"><div class="rwhead"><span></span><span>Belohnung</span><span>Seltenheit</span><span class="num">Chance</span><span class="num">Dukaten</span>${count ? "<span></span>" : ""}</div>${rows}</div>${state.lastGot ? `<div class="note">${state.lastGot}</div>` : ""}${where}${fisHtml}`;
  }

  // ---------- Missionen (#/m/<Knoten>) und Mods (#/mod/<id>): eigene Seiten mit Querverweisen ----------
  // Daten: data/missions.json (Belohnungen je Rotation aus der offiziellen Drop-Tabelle), data/mods.json
  const missionHref = (node) => `#/m/${encodeURIComponent(node)}`;
  const modHref = (id) => `#/mod/${encodeURIComponent(id)}`;
  // Name ("Apollodorus (Merkur)") -> Knoten-Schlüssel, und Mod-ID -> Missionen mit dieser Mod
  function missionIdx() {
    const ms = state.missions;
    if (!ms) return null;
    if (idx.missions) return idx.missions;
    const byName = {}, modWhere = {}, partWhere = {};
    for (const [k, n] of Object.entries(ms.nodes)) {
      if (n.n && !byName[n.n]) byName[n.n] = k;
      const many = n.d.length > 1;
      n.d.forEach((di, dn) => ms.decks[di].forEach((rot, ri) => rot.forEach((e) => {
        const ref = e[4];
        if (!ref) return;
        const where = { node: k, rot: n.dn?.[dn] === "Caches" ? `${ri + 1}. Versteck` : ms.decks[di].length === 1 ? "" : `Rotation ${"ABCDEFGH"[ri]}`, c: e[1], stage: many && !n.dn?.[dn] && dn ? dn + 1 : 0 };
        (ref.startsWith("~/") ? modWhere : partWhere)[ref] ||= [];
        (ref.startsWith("~/") ? modWhere : partWhere)[ref].push(where);
      })));
    }
    for (const l of [...Object.values(modWhere), ...Object.values(partWhere)]) l.sort((a, b) => b.c - a.c);
    return (idx.missions = { byName, modWhere, partWhere });
  }
  const nodeTypeDe = (n) => (n.tn && !/^MT_/i.test(n.tn) ? n.tn : (n.t || "").replace(/^MT_/, ""));
  const pctTxt = (c) => `${String(c).replace(".", ",")} %`;

  // Eine Belohnung der Missions-Tabelle: Link auf Relikt, Teil, Item oder Mod, mit "Für dich"-Hinweis
  function lootCell(e, statusMap) {
    const [name, c, n, isRelic, ref] = e;
    let label = escapeHtml(name), note = "", cls = "", th = `<span class="th"></span>`;
    if (isRelic) {
      const era = name.split(" ")[0];
      th = `<span class="th relth ${escapeHtml(era.toLowerCase())}">${escapeHtml(era[0] || "")}</span>`;
      const r = state.relics?.[name];
      if (r) {
        const w = relicWorth(r, statusMap);
        const own = state.owned.counts[name] || 0;
        label = `<a class="lk relic" href="${relicHref(name)}">${escapeHtml(name)}</a>`;
        note = w.needed.length ? `fehlt dir: ${linkify(w.items.slice(0, 3).join(", "))}${w.items.length > 3 ? " …" : ""}` : "nichts mehr für Mastery";
        if (own) note += ` · hast ${own}`;
        if (w.needed.length) cls = "hot";
      }
    } else if (ref?.startsWith("~/")) {
      const m = modById(ref) || (state.mods || []).find((x) => x.de === name);
      if (m) {
        const have = modCount(m.id);
        label = `<a class="lk" href="${modHref(m.id)}" data-modtip="${escapeHtml(m.id)}">${escapeHtml(m.de)}</a> <span class="tag mini">Mod</span>`;
        th = imgHtml(m, "th mod");
        note = have ? (modMaxed(m.id) ? "hast du (max.)" : `hast du (${copiesText(m)})`) : "hast du noch nicht";
        if (!have) cls = "want";
      }
    } else if (ref) {
      const cut = ref.indexOf("|");
      const id = cut < 0 ? ref : ref.slice(0, cut), part = cut < 0 ? "Blueprint" : ref.slice(cut + 1);
      const i = byId()[id];
      if (i) {
        th = imgHtml(i, "th");
        const st = statusMap[id];
        const p = partsOf(i).find((x) => x.part === part);
        const done = st?.status !== "missing";
        if (p) {
          const have = partHas(id, p), need = done ? 0 : p.count || 1;
          label = `<a class="lk" href="${partHref(id, p.part)}">${escapeHtml(i.name)} ${escapeHtml(partDe(p))}</a>`;
          note = done ? (st.status === "done" ? "Item gemeistert" : st.status === "forge" ? "Item in der Schmiede" : "Item gebaut") : have >= need ? (partCount(id, p) >= need ? `hast du (${have}×)` : "in der Schmiede") : "fehlt dir";
          if (need && have < need) cls = "hot";
        } else {
          label = `<a class="lk" href="${itemHref(id)}">${escapeHtml(name)}</a>`;
          note = st?.status === "forge" ? "Item in der Schmiede" : done ? "Item gemeistert" : "Item fehlt dir";
          if (!done) cls = "hot";
        }
      }
    } else {
      const s = state.mods && (state.mods || []).find((x) => x.de === name); // Haltungen u. ä. ohne Verweis
      const en = !s && window.WFH_RES ? R().enOf(name) : null;
      if (en) { label = resLink(en, name); th = imgHtml({ img: R().img(en) }, "th"); const have = resCount(en); if (have) note = `hast du: ${fmt(have)}`; }
      if (s) { label = `<a class="lk" href="${modHref(s.id)}" data-modtip="${escapeHtml(s.id)}">${escapeHtml(s.de)}</a> <span class="tag mini">Mod</span>`; th = imgHtml(s, "th mod"); if (!modCount(s.id)) cls = "want"; note = modCount(s.id) ? "hast du" : "hast du noch nicht"; }
    }
    return `<li class="${cls}">${th}<div class="ln"><b>${label}</b>${n > 1 ? ` <span class="muted">×${fmt(n)}</span>` : ""}${note ? `<div class="m">${note}</div>` : ""}</div><span class="pct">${pctTxt(c)}</span></li>`;
  }

  function missionPage(key) {
    if (!state.missions) return `<div class="empty">Lade Missions-Daten …</div>`;
    const mi = missionIdx();
    const k = state.missions.nodes[key] ? key : mi.byName[key];
    const n = k && state.missions.nodes[k];
    if (!n) return `<div class="empty">Mission nicht gefunden.</div>`;
    loadMods();
    if (window.WFH_RES) R().load();
    const statusMap = itemStatusMap();
    const decks = n.d.map((i) => state.missions.decks[i]);
    const f = FACTIONS[factionOf(n.n)] || FACTIONS[n.f];
    const planet = (n.n.match(/\(([^)]+)\)$/) || [])[1] || "";
    const all = decks.flat(2);
    const uniq = (cls) => new Set(all.filter((e) => lootCell(e, statusMap).includes(`class="${cls}"`)).map((e) => e[0])).size;
    const hot = uniq("hot"), want = uniq("want");
    const tags = [`<span class="tag">${escapeHtml(nodeTypeDe(n))}</span>`, f ? `<span class="tag">${escapeHtml(f.n)}</span>` : "",
      n.lv ? `<span class="tag">Stufe ${n.lv[0]}–${n.lv[1]}</span>` : "", n.mr ? `<span class="tag${n.mr > state.profile.mr ? " lock" : ""}">ab MR ${n.mr}</span>` : "",
      PREFERRED.test(n.t || "") ? `<span class="tag ok">dein Missionstyp</span>` : ""].join("");
    const fis = (state.world?.fissures || []).filter((x) => new Date(x.expiry) > Date.now() && glossCell(x.node) === n.n);
    const rotName = (i, len) => (len === 1 ? "Belohnung" : `Rotation ${"ABCDEFGH"[i] || i + 1}`);
    const tables = decks.map((rots, di) => `${WFHRot.deckName(n, di) ? `<h3 class="h3">${WFHRot.deckName(n, di)}</h3>` : ""}<div class="lootrots">${rots.map((r, i) => `<div class="lootrot"><h4>${rotName(i, rots.length)}</h4>${r.length ? `<ul class="loot">${r.map((e) => lootCell(e, statusMap)).join("")}</ul>` : `<div class="m">Keine Belohnung in dieser Rotation.</div>`}</div>`).join("")}</div>`).join("");
    const same = Object.entries(state.missions.nodes).filter(([kk, x]) => kk !== k && x.n.endsWith(`(${planet})`) && x.d.length).sort((a, b) => a[1].n.localeCompare(b[1].n, "de"));
    return `<header class="phead"><div class="relicbadge mission">${escapeHtml((planet || "?").slice(0, 2))}</div>
        <div><div class="m"><a href="#/missionen">Alle Missionen</a>${planet ? ` · ${escapeHtml(planet)}` : ""}</div><h1>${escapeHtml(n.n.replace(/ \([^)]+\)$/, ""))}</h1><div class="tags">${tags}</div></div></header>
      <div class="pstat${hot ? " ready" : ""}"><div><b>${hot ? `${hot} Belohnung${hot > 1 ? "en" : ""} mit Teilen für dich` : want ? `${want} Mod${want > 1 ? "s" : ""}, die dir fehlen` : "Nichts, was dir fehlt"}</b>
        <div class="m">${escapeHtml(WFHRot.info(n) || (decks[0]?.length > 1 ? "Rotation je nach Fortschritt in der Mission" : "Belohnung am Ende der Mission"))}</div></div></div>
      ${f ? elemHtml(n.n) || `<div class="elem"><b>${escapeHtml(f.n)}</b> · schwach gegen ${f.weak.map(elChip).join(" ")}<span class="muted"> · ${richText(f.tip)}</span></div>` : ""}
      ${fis.length ? `<div class="note">Gerade Void-Riss hier: ${fis.map(fisLine).join(" · ")}</div>` : ""}
      ${window.WFHWissen ? WFHWissen.mech(W()).mission(k, n) : ""}
      ${window.WFHBuilds?.loadoutHtml ? WFHBuilds.loadoutHtml(f, n.t) : ""}
      <h2>Belohnungen</h2>${decks.length ? `<div class="m sub">Türkis = Teile, die dir fehlen (direkt oder im Relikt), Gold = Mods, die du noch nicht hast.</div>${tables}` : `<div class="m">Diese Mission hat keine eigene Belohnungstabelle (Gegner-Drops siehe Wiki).</div>`}
      ${same.length ? `<h2>Weitere Missionen auf ${escapeHtml(planet)}</h2><div class="linkrow small">${same.map(([kk, x]) => `<a class="pill" href="${missionHref(kk)}">${escapeHtml(x.n.replace(/ \([^)]+\)$/, ""))}<small>${escapeHtml(nodeTypeDe(x))}</small></a>`).join("")}</div>` : ""}`;
  }

  // Verzeichnis aller Missionen mit Belohnungen, nach Planet
  function missionsIndexPage() {
    if (!state.missions) return `<div class="empty">Lade Missions-Daten …</div>`;
    return `<header class="phead solo"><div><h1>Missionen</h1><div class="m">Alle Missionen mit Belohnungstabelle. Hervorgehoben: Überleben und Verteidigung.</div></div></header>
      <input id="mission-search" type="search" placeholder="Mission oder Typ suchen, z. B. Mot oder Überleben" autocomplete="off" value="${escapeHtml(state.missionQuery || "")}">
      <div id="mission-groups">${missionGroupsHtml()}</div>`;
  }
  function missionGroupsHtml() {
    const by = {};
    for (const [k, n] of Object.entries(state.missions.nodes)) {
      if (!n.d.length) continue;
      const planet = (n.n.match(/\(([^)]+)\)$/) || [])[1] || "Sonstiges";
      (by[planet] ||= []).push([k, n]);
    }
    const q = (state.missionQuery || "").toLowerCase();
    const groups = Object.entries(by).sort((a, b) => a[0].localeCompare(b[0], "de")).map(([p, l]) => {
      const vis = l.filter(([, n]) => !q || n.n.toLowerCase().includes(q) || nodeTypeDe(n).toLowerCase().includes(q)).sort((a, b) => a[1].n.localeCompare(b[1].n, "de"));
      return vis.length ? `<h2>${escapeHtml(p)}</h2><div class="linkrow small">${vis.map(([k, n]) => `<a class="pill${PREFERRED.test(n.t || "") ? " ready" : ""}" href="${missionHref(k)}">${escapeHtml(n.n.replace(/ \([^)]+\)$/, ""))}<small>${escapeHtml(nodeTypeDe(n))}</small></a>`).join("")}</div>` : "";
    }).join("");
    return groups || `<div class="empty">Keine Mission passt.</div>`;
  }

  function modPage(id) {
    if (!state.mods) { loadMods(); return `<div class="empty">Lade Mods …</div>`; }
    const m = modById(id);
    if (!m) return `<div class="empty">Mod nicht gefunden.</div>`;
    const c = modCount(m.id);
    const mi = missionIdx();
    const where = mi?.modWhere[m.id] || [];
    const nodes = state.missions?.nodes || {};
    const otherSrc = (m.src || []).filter((o) => !/ \([^)]+\) – /.test(o.text) || !where.length); // Gegner, Kopfgelder, Händler
    const builds = window.WFHBuilds?.usingMod ? WFHBuilds.usingMod(m.n) : [];
    const pref = where.filter((w) => PREFERRED.test(nodes[w.node]?.t || ""));
    // Überleben/Verteidigung zuerst (Toms Lieblings-Missionstypen), sonst nach Chance
    const sorted = [...pref, ...where.filter((w) => !pref.includes(w))];
    const row = (w) => { const n = nodes[w.node]; return `<li class="${PREFERRED.test(n.t || "") ? "best" : "alt"}"><a class="lk" href="${missionHref(w.node)}">${escapeHtml(n.n)}</a> – ${escapeHtml(nodeTypeDe(n))}${w.rot ? `, ${w.rot}` : ""}${w.stage ? ` (Tabelle ${w.stage})` : ""} · ${pctTxt(w.c)}</li>`; };
    const missionRows = sorted.slice(0, 12).map(row).join("");
    const moreRows = sorted.slice(12).map(row).join("");
    return `<header class="phead modp"><div class="modhead">${modCardHtml(m, true)}</div>
        <div><div class="m"><a href="#/mods">Alle Mods</a> · ${escapeHtml(m.k)}</div><h1>${escapeHtml(m.de)}</h1>${m.n !== m.de ? `<div class="m">Englisch: ${escapeHtml(m.n)}</div>` : ""}
        <div class="tags"><span class="tag">${MOD_RARITY[m.r] || m.r}</span>${KERN_MODS.has(m.n) ? `<span class="tag ok">Kern-Mod</span>` : ""}${m.aug ? `<span class="tag">Augment</span>` : ""}${m.ex ? `<span class="tag">Exilus</span>` : ""}<span class="tag">${m.nt ? "nicht handelbar" : "handelbar"}</span></div></div></header>
      <div class="pstat${c ? " ok" : ""}"><div><b>${c ? `Hast du: ${escapeHtml(copiesText(m))}` : "Hast du noch nicht"}</b><div class="m">${c && !modMaxed(m.id) ? "Noch keine Kopie auf max. Rang" : c ? "Mindestens eine Kopie maximiert" : "Trag sie ein, sobald du sie hast"}</div></div>
        <button class="btn" data-modsheet="${escapeHtml(m.id)}">Bestand ändern</button></div>
      <h2>Wirkung</h2>
      <table class="dtab modfx"><tbody>
        ${m.st0 && m.st0.join() !== m.st.join() ? `<tr><th>Rang 0</th><td>${m.st0.map(elemText).join("<br>")}</td></tr>` : ""}
        <tr><th>Rang ${m.max}${m.max ? " (max.)" : ""}</th><td>${m.st.length ? m.st.map(elemText).join("<br>") : m.stance ? "Haltung" : "–"}</td></tr>
        <tr><th>Polarität</th><td>${polIcon(m.p, "polico inl")} ${escapeHtml(m.p || "keine")}</td></tr>
        <tr><th>Kapazität</th><td>${m.k === "Parazon" ? "keine, Parazon-Mods kosten nichts" : `${m.dr ?? "?"} auf Rang 0${m.dr != null && m.max ? `, ${m.dr >= 0 ? m.dr + m.max : m.dr - m.max} auf Rang ${m.max}` : ""}`}</td></tr>
        ${m.c ? `<tr><th>Passt auf</th><td>${linkify(m.c)}</td></tr>` : ""}
      </tbody></table>
      ${window.WFHWissen ? WFHWissen.mech(W()).mod(m) : ""}
      <div class="pgrid"><div class="pcol">
        <h2>Wo bekommen</h2>
        ${where.length ? `<div class="m sub">${where.length} Mission${where.length > 1 ? "en" : ""} mit dieser Mod${pref.length ? ", Überleben und Verteidigung zuerst" : ", beste Chance zuerst"}.</div><ul class="opts">${missionRows}</ul>${moreRows ? `<details class="more"><summary>Alle ${where.length} Missionen zeigen</summary><ul class="opts">${moreRows}</ul></details>` : ""}` : ""}
        ${otherSrc.length ? `${where.length ? `<h3 class="h3">Außerdem</h3>` : ""}<ul class="opts">${otherSrc.map((o, i) => `<li class="${i ? "alt" : "best"}">${linkify(o.text)}${o.tip ? `<span class="tip">Tipp: ${linkify(o.tip)}</span>` : ""}</li>`).join("")}</ul>` : ""}
        ${!where.length && !otherSrc.length ? `<div class="m">Kein Drop in den Tabellen: meist Quest-, Event- oder Händler-Belohnung, siehe Wiki.</div>` : ""}
        ${m.ns > (m.src || []).length && !where.length ? `<div class="m">Insgesamt ${m.ns} Quellen, hier die ergiebigsten.</div>` : ""}
      </div><div class="pcol">
        ${builds.length ? `<h2>In Top-Builds</h2><div class="linkrow small">${builds.slice(0, 24).map((b) => `<a class="pill" href="${b.href}">${escapeHtml(b.item)}<small>${escapeHtml(b.name)}</small></a>`).join("")}</div>` : ""}
        ${m.w ? `<h2>Mehr</h2><a class="ofbtn" href="${escapeHtml(m.w)}" target="_blank" rel="noopener"><span>Im Wiki ansehen</span><small>wiki.warframe.com ↗</small></a>` : ""}
      </div></div>`;
  }

  // Schwebendes Info-Fenster mit dem Mod-Text beim Hovern (Maus) über [data-modtip] oder Mod-Karten
  function modTipHtml(m) {
    const top = modTop(m.id);
    return `<div class="mt-h"><b>${escapeHtml(m.de)}</b><span>${MOD_RARITY[m.r] || m.r} · ${escapeHtml(m.c || m.k)}</span></div>
      ${m.st0 && m.st0.join() !== m.st.join() ? `<div class="mt-r"><small>Rang 0</small>${elemText(m.st0.join(" · "))}</div>` : ""}
      <div class="mt-r"><small>Rang ${m.max}</small>${elemText(m.st.join(" · ") || (m.stance ? "Haltung" : "–"))}</div>
      <div class="mt-f">${polIcon(m.p, "polico inl")} ${escapeHtml(m.p || "keine Polarität")} · ${top >= 0 ? `hast du (Rang ${top})` : "hast du nicht"}</div>`;
  }
  function bindModTips() {
    if (!window.matchMedia("(hover: hover)").matches) return;
    let tip = null, cur = null;
    const hide = () => { if (tip) tip.hidden = true; cur = null; };
    document.addEventListener("mouseover", (e) => {
      const el = e.target.closest("[data-modtip], .mcell[data-mod], [data-tipmod]");
      if (!el) return hide();
      const id = el.dataset.modtip || el.dataset.mod || el.dataset.tipmod;
      const m = id && modById(id);
      if (!m) return hide();
      if (cur === el) return;
      cur = el;
      if (!tip) { tip = document.createElement("div"); tip.className = "modtip"; tip.setAttribute("role", "tooltip"); document.body.appendChild(tip); }
      tip.innerHTML = modTipHtml(m);
      tip.hidden = false;
      const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
      let x = r.right + 10, y = r.top;
      if (x + w > innerWidth - 8) x = Math.max(8, r.left - w - 10);
      if (y + h > innerHeight - 8) y = Math.max(8, innerHeight - h - 8);
      tip.style.left = `${x}px`; tip.style.top = `${y}px`;
    });
    document.addEventListener("scroll", hide, { passive: true });
    window.addEventListener("hashchange", hide);
  }

  function renderPage() {
    const el = $("#page");
    if (!state.page) return;
    if (state.page.kind === "pc") { $("#back").hidden = true; el.innerHTML = window.WFHPcView.page(); document.title = "PC-Programm · WarframeHelper"; return; }
    if (!state.profile || !state.items.length) { el.innerHTML = `<div class="empty">Lade …</div>`; return; }
    const { kind, arg } = state.page;
    if (kind === "wiki" && N().typing()) { N().refresh(); return; }
    if (kind === "find" && document.activeElement?.id === "ex-q") return;
    if (kind === "missions" && document.activeElement?.id === "mission-search") { $("#mission-groups").innerHTML = missionGroupsHtml(); return; }
    if (kind === "resall" && document.activeElement?.id === "res-search") { R().search(document.activeElement.value); return; }
    if (kind === "topic" && WFHWissen.typing(state.page.path, W())) return;
    $("#back").hidden = N().isTop() || kind === "cockpit";
    el.innerHTML = kind === "i" ? itemPage(arg) : kind === "p" ? partPage(arg) : kind === "r" ? relicPage(arg) : kind === "inv" ? inventurPage() : kind === "today" ? D().page() : kind === "goals" ? G().page() : kind === "b" || kind === "bi" ? WFHBuilds.page(kind, arg) : kind === "riven" ? WFHRiven.page(arg) : kind === "m" ? missionPage(arg) : kind === "missions" ? missionsIndexPage() : kind === "mod" ? modPage(arg) : kind === "res" ? R().page(arg) : kind === "resall" ? R().indexPage() : kind === "sync" ? syncPage() : kind === "wiki" ? N().wikiPage() : kind === "more" ? morePage() : kind === "live" ? L().page() : kind === "push" ? L().pushPage() : kind === "history" ? H().page() : kind === "return" ? NE().returnPage() : kind === "mr" ? X().mrPage() : kind === "find" ? X().findPage() : kind === "syn" ? X().synPage() : kind === "star" ? C().starPage() : kind === "cal" ? C().calPage() : kind === "forge" ? FG().page() : kind === "cockpit" ? K().page() : kind === "topic" ? WFHWissen.page(state.page.path, W(), arg) : "";
    const t = el.querySelector("h1");
    N().visited(kind, t?.textContent.trim());
    document.title = kind === "wiki" ? "Wiki · WarframeHelper" : kind === "cockpit" ? "Cockpit · WarframeHelper" : t ? `${t.textContent} · WarframeHelper` : "WarframeHelper";
  }

  // ---------- Plan: Was mache ich diese Welle? ----------
  function nodeOf(text) {
    // "Relikt Meso K9 (ungewöhnlich) → Paimon (Europa) – Verteidigung, Rotation A · 12,5 %" -> "Paimon (Europa) – Verteidigung"
    const t = text.includes("→") ? text.split("→")[1] : text;
    const m = t.trim().match(/^(.+?\)) – ([^,·]+)/);
    return m ? `${m[1]} – ${m[2].trim()}` : null;
  }

  function planData() {
    const statusMap = itemStatusMap();
    const mr = state.profile.mr;
    const missing = state.items.filter((i) => statusMap[i.id].status === "missing" && i.mr <= mr);
    const ready = [], close = [], pre = [];
    const missions = {};
    const addMission = (i, p, open) => {
      if (p.how === "vaulted" || p.how === "unknown") return;
      const o = p.options?.[0];
      const node = o && nodeOf(o.text);
      if (!node) return;
      const m = (missions[node] ||= { node, tip: o.tip, parts: [], items: new Set(), mastery: 0 });
      m.parts.push({ i, p, text: o.text });
      if (!m.items.has(i.id)) { m.items.add(i.id); m.mastery += open; }
    };
    // Vorstufe fehlt (z. B. Zerbrochenes War verkauft): erst die wieder bauen
    const checkPre = (i) => {
      for (const n of buildNeeds(i).needs) {
        if (!isGone(n.id)) continue;
        const pi = byId()[n.id];
        const ppr = pi && partProgress(pi);
        if (!pi || !ppr) continue;
        pre.push({ i: pi, for: i, st: statusMap[i.id], pr: ppr });
        for (const p of ppr.missing) addMission(pi, p, statusMap[i.id].open);
      }
    };
    for (const i of missing) {
      const pr = partProgress(i);
      if (!pr || !pr.need) continue;
      if (pr.have) checkPre(i);
      if (pr.waiting) continue; // Bauteile laufen noch: steht im Plan unter „In der Schmiede“
      if (!pr.missing.length) { ready.push({ i, st: statusMap[i.id] }); continue; }
      if (pr.have && pr.missing.length === 1) close.push({ i, st: statusMap[i.id], p: pr.missing[0] });
      for (const p of pr.missing) addMission(i, p, statusMap[i.id].open);
    }
    ready.sort((a, b) => b.st.open - a.st.open);
    close.sort((a, b) => (a.p.how === "vaulted") - (b.p.how === "vaulted") || b.st.open - a.st.open);
    const topMissions = Object.values(missions).sort((a, b) => b.parts.length - a.parts.length || b.mastery - a.mastery).slice(0, 3);
    const crack = state.relics ? Object.entries(state.owned.counts).filter(([n]) => state.relics[n])
      .map(([name, count]) => ({ name, count, ...relicWorth(state.relics[name], statusMap) })).filter((x) => x.needed.length)
      .sort((a, b) => b.score - a.score).slice(0, 4) : [];
    const level = state.items.filter((i) => statusMap[i.id].status === "progress").map((i) => ({ i, st: statusMap[i.id] })).sort((a, b) => b.st.open - a.st.open);
    let spare = 0, spareD = 0;
    for (const i of state.items) for (const p of partsOf(i)) {
      const c = partCount(i.id, p);
      if (!c) continue;
      const s = c - partNeed(statusMap[i.id], i.id, p);
      if (s > 0) { spare += s; spareD += (ducats(i, p) || 0) * s; }
    }
    pre.sort((a, b) => a.pr.missing.length - b.pr.missing.length || b.st.open - a.st.open);
    return { ready, close: close.slice(0, 5), pre, topMissions, crack, level, spare, spareD };
  }

  const linkItem = (i) => `<a href="${itemHref(i.id)}">${escapeHtml(i.name)}</a>`;

  // ---------- Leveln-Planer: pro Run ein Frame + Primär + Sekundär + Nahkampf ----------
  const SLOTS = [["Warframes", "Frame"], ["Primär", "Primär"], ["Sekundär", "Sekundär"], ["Nahkampf", "Nahkampf"]];
  const LEVEL_SPOTS = [
    { node: "Hydron (Sedna)", type: "Verteidigung", why: "der Klassiker: viele Gegner, Stufe 30–40, schnell Rang 30" },
    { node: "Helene (Saturn)", type: "Verteidigung", why: "ruhiger, gut für Waffen, die noch schwach sind" },
    { node: "Mot (Void)", type: "Überleben", why: "hohe Stufen, viel Affinität für fertig gemoddete Frames" },
  ];
  function levelRuns(level) {
    const by = {};
    for (const [g] of SLOTS) by[g] = level.filter((x) => x.i.group === g).sort((a, b) => b.st.open - a.st.open || a.st.rank - b.st.rank);
    const runs = [];
    for (let k = 0; k < 3; k++) {
      const run = SLOTS.map(([g, label]) => ({ label, x: by[g][k] })).filter((r) => r.x);
      if (!run.length) break;
      runs.push(run);
    }
    const other = level.filter((x) => !SLOTS.some(([g]) => g === x.i.group));
    return { runs, other };
  }
  function levelHtml(level) {
    const { runs, other } = levelRuns(level);
    const runHtml = runs.map((run, k) => `<div class="run"><div class="runh"><b>Run ${k + 1}</b><span class="m">+${fmt(run.reduce((s2, r) => s2 + r.x.st.open, 0))} Mastery bis Maximalrang</span></div>
      <div class="loadout">${run.map((r) => `<a class="slot" href="${itemHref(r.x.i.id)}">${imgHtml(r.x.i)}<span class="sl">${r.label}</span><span class="sn">${escapeHtml(r.x.i.name)}</span><small>${r.x.st.built ? "gebaut, Rang 0" : `Rang ${r.x.st.rank}/${r.x.i.cap}`}</small></a>`).join("")}</div></div>`).join("");
    const spot = LEVEL_SPOTS[0];
    return `${runHtml}<div class="m">Wo: <b>${linkify(spot.node)} – ${escapeHtml(spot.type)}</b> (${escapeHtml(spot.why)}). Alternativ ${LEVEL_SPOTS.slice(1).map((x) => `${linkify(x.node)} – ${escapeHtml(x.type)}`).join(" oder ")}. Waffen bekommen nur volle Affinität für eigene Kills, also abwechselnd damit töten.</div>${elemHtml(spot.node)}
      ${other.length ? `<div class="m">Außerdem in Arbeit: ${other.slice(0, 6).map((x) => linkItem(x.i)).join(", ")}${other.length > 6 ? ` und ${other.length - 6} weitere` : ""}</div>` : ""}`;
  }

  // ---------- Einkaufsliste: fehlende Prime-Teile, die auf warframe.market wenig kosten ----------
  const BUY_MAX = 10;
  function buyCandidates() {
    const statusMap = itemStatusMap();
    const mr = state.profile?.mr ?? 99;
    const out = [];
    for (const i of state.items) {
      const st = statusMap[i.id];
      if (st.status !== "missing" || !i.prime || i.mr > mr) continue;
      const pr = partProgress(i);
      if (!pr) continue;
      for (const p of pr.missing) out.push({ i, p, st, pr });
    }
    // Zuerst Items, bei denen schon Teile da sind
    return out.sort((a, b) => (b.pr.have > 0) - (a.pr.have > 0) || a.pr.missing.length - b.pr.missing.length || b.st.open - a.st.open);
  }
  function buyList() {
    return buyCandidates().map((x) => ({ ...x, price: priceOf(x.i, x.p) })).sort((a, b) => (a.price ?? 9999) - (b.price ?? 9999));
  }
  function renderPlan() {
    const el = $("#plan");
    if (!state.profile || !state.farm) { el.innerHTML = `<div class="empty">Lade deinen Stand …</div>`; return; }
    const d = planData();
    const statusMap = itemStatusMap();
    const steps = [];
    const fh = FY().html();
    if (fh) steps.push({ t: "In der Schmiede", sub: "Läuft gerade oder wartet aufs Abholen", body: fh });
    const building = new Set(foundryList().map((x) => x.id));
    const readyAll0 = d.ready.filter((x) => !building.has(x.i.id)).map((x) => ({ ...x, b: buildCheck(x.i), tb: partProgress(x.i).toBuild }));
    const comps = readyAll0.filter((x) => x.tb.length);
    const readyAll = readyAll0.filter((x) => !x.tb.length);
    if (comps.length) {
      // Pro Bauteil: sofort baubar oder was fehlt; dazu eine gemeinsame Farm-Liste
      const farmNeed = {};
      let canNow = 0;
      const rows = comps.map((x) => {
        const bits = x.tb.map((p) => {
          const cn = craftNeeds(x.i, p);
          if (!cn) return `${escapeHtml(partDe(p))}`;
          for (const r of cn.res) { const f = (farmNeed[r.n] ||= { n: r.n, de: r.de, c: 0, items: new Set() }); f.c += r.c; f.items.add(x.i.name); }
          if (!cn.missing.length) { canNow++; return `<span class="okc">✓ ${escapeHtml(partDe(p))}</span>`; }
          return `${escapeHtml(partDe(p))}: fehlt ${cn.missing.map((r) => `${fmt(r.c - r.have)} ${escapeHtml(r.de)}`).join(", ")}`;
        });
        return `<div class="pline">${linkItem(x.i)} <span class="muted">+${fmt(x.st.open)}</span><div class="m">${bits.join(" · ")}</div></div>`;
      });
      const farm = Object.values(farmNeed).filter((f) => resCount(f.n) + FY().resN(f.n) < f.c).sort((a, b) => b.items.size - a.items.size || a.de.localeCompare(b.de));
      // Nach Gebiet bündeln: ein Ausflug, mehrere Ressourcen
      const zones = {};
      for (const f of farm) (zones[zoneOf(f.n)] ||= []).push(f);
      const zoneList = Object.entries(zones).sort((a, b) => (a[0] === "Sonstiges") - (b[0] === "Sonstiges") || b[1].length - a[1].length);
      const farmHtml = farm.length ? `<div class="pline"><b>Dafür farmen</b> <span class="muted">nach Gebiet</span>${zoneList.map(([z, list]) => `<div class="zone"><div class="zh"><b>${escapeHtml(z)}</b> <span class="muted">${list.length} Ressource${list.length > 1 ? "n" : ""}</span></div>${elemHtml(z)}
        <div class="reslist">${list.map((f) => `<div class="resrow small miss"><div><b>${resLink(f.n, f.de)}</b> <span class="muted">${fmt(f.c)} nötig, hast ${fmt(resCount(f.n))} · ${[...f.items].slice(0, 3).map(escapeHtml).join(", ")}</span><div class="m">${resWhereHtml(f.n, 1)}</div></div></div>`).join("")}</div></div>`).join("")}</div>` : "";
      steps.push({ t: "Erst die Bauteile bauen", sub: `Alle Blaupausen sind da · ${canNow ? `${canNow} Bauteil${canNow > 1 ? "e" : ""} sofort baubar (✓)` : "noch keins sofort baubar"} · danach +${fmt(comps.reduce((s, x) => s + x.st.open, 0))} Mastery`, body:
        rows.slice(0, 8).join("") + (comps.length > 8 ? `<div class="m">und ${comps.length - 8} weitere</div>` : "") + farmHtml + `<div class="m">Bauteil gestartet? Auf der Item-Seite „In der Schmiede gestartet“ antippen, dann zählt es ab der Fertig-Zeit von selbst.</div>` });
    }
    if (readyAll.length) {
      const pill = (x) => `<a class="pill pimg${x.b.resOk === false || x.b.missingItems.length ? "" : " ready"}" href="${itemHref(x.i.id)}">${imgHtml(x.i)}${escapeHtml(x.i.name)}<small>+${fmt(x.st.open)}</small></a>`;
      const ok = readyAll.filter((x) => x.b.resOk === true && !x.b.missingItems.length);
      const lack = readyAll.filter((x) => x.b.resOk === false || x.b.missingItems.length);
      const unk = readyAll.filter((x) => x.b.resOk === null && !x.b.missingItems.length);
      const grp = (title, list, extra = "") => list.length ? `<div class="pline"><b>${title}</b>${extra}<div class="linkrow">${list.slice(0, 8).map(pill).join("")}${list.length > 8 ? `<span class="muted">+${list.length - 8} weitere</span>` : ""}</div></div>` : "";
      const lackWhy = lack.length ? `<div class="m">${lack.slice(0, 4).map((x) => `${linkItem(x.i)}: ${[...x.b.missingRes.map((r) => `${fmt(r.c - resCount(r.n))} ${resLink(r.n, r.de)}`), ...x.b.missingItems.map((n) => byId()[n.id] ? `<a href="${itemHref(n.id)}">${escapeHtml(byId()[n.id].de || byId()[n.id].name)}</a>` : "")].join(", ")}`).join(" · ")}</div>` : "";
      steps.push({ t: "In der Schmiede bauen", sub: `Alle Bauteile fertig · zusammen +${fmt(readyAll.reduce((s, x) => s + x.st.open, 0))} Mastery`, body:
        grp("Kann sofort gebaut werden", ok) + grp("Es fehlen noch Ressourcen oder Items", lack, lackWhy) + grp(resKnown() ? "Ohne Ressourcen-Angabe" : "Ressourcen noch nicht eingetragen", unk, resKnown() ? "" : ` <span class="muted">(<a href="#/parts?res">eintragen</a>)</span>`) + `<div class="m">Danach leveln, die Mastery gibt es pro Rang.</div>` });
    }
    if (d.crack.length) steps.push({ t: "Diese Relikte öffnen", sub: "Aus deinem Bestand, mit Teilen, die dir fehlen", body:
      d.crack.map((x) => `<div class="pline"><a class="relic-name" href="${relicHref(x.name)}">${escapeHtml(x.name)}</a> <span class="muted">${x.count}× da</span><div class="m">${x.items.map((n) => linkify(n)).join(", ")}</div></div>`).join("") + fissurePills(d.crack.map((x) => x.name.split(" ")[0]), "Passende Void-Risse gerade") });
    if (d.pre.length) steps.push({ t: "Erst die Vorstufe neu bauen", sub: "Die Zutat hast du nicht mehr (verkauft oder verbaut)", body:
      d.pre.map((x) => `<div class="pline">${linkItem(x.i)} für ${linkItem(x.for)} <span class="muted">+${fmt(x.st.open)}</span><div class="m">${x.pr.missing.length ? `Es fehlt noch: ${x.pr.missing.map((p) => `<a href="${partHref(x.i.id, p.part)}">${escapeHtml(partLeftDe(x.i, p))}</a>`).join(", ")}${x.pr.missing[0].options?.[0] ? ` · ${linkify(x.pr.missing[0].options[0].text)}` : ""}` : `Alle Teile da: ${escapeHtml(x.i.de || x.i.name)} bauen, danach ${escapeHtml(x.for.name)}.`} Wenn gebaut: auf der Seite von ${escapeHtml(x.i.de || x.i.name)} „Nicht mehr da“ abwählen.</div></div>`).join("") });
    if (d.close.length) steps.push({ t: "Fast fertig: nur noch 1 Teil", sub: "Das letzte Teil holen, dann bauen", body:
      d.close.map((x) => `<div class="pline">${linkItem(x.i)} braucht <a href="${partHref(x.i.id, x.p.part)}">${escapeHtml(partLeftDe(x.i, x.p))}</a> <span class="muted">+${fmt(x.st.open)}</span><div class="m">${x.p.how === "vaulted" ? "Im Vault: nur per Handel oder bei Varzia" : linkify(x.p.options?.[0]?.text || "")}</div></div>`).join("") });
    const vs = D().vaultStep();
    if (vs) steps.push(vs);
    if (d.topMissions.length) steps.push({ t: "Farmen", sub: "Missionen, in denen die meisten fehlenden Teile droppen", body:
      d.topMissions.map((m) => `<div class="mission"><div class="mn">${linkify(m.node)}</div><div class="m">${m.parts.length} Teil${m.parts.length > 1 ? "e" : ""} für ${m.items.size} Item${m.items.size > 1 ? "s" : ""} · +${fmt(m.mastery)} Mastery${m.tip ? ` · Tipp: ${linkify(m.tip)}` : ""}</div>${elemHtml(m.node)}
        <div class="linkrow small">${m.parts.slice(0, 6).map((x) => `<a class="pill pimg" href="${partHref(x.i.id, x.p.part)}">${imgHtml(x.i)}${escapeHtml(x.i.name)} ${escapeHtml(partDe(x.p))}</a>`).join("")}${m.parts.length > 6 ? `<span class="muted">+${m.parts.length - 6}</span>` : ""}</div></div>`).join("") });
    if (d.level.length) steps.push({ t: "Leveln", sub: `${d.level.length} Item${d.level.length > 1 ? "s" : ""} noch nicht auf Maximalrang · +${fmt(d.level.reduce((s, x) => s + x.st.open, 0))} Mastery`, body: levelHtml(d.level) });
    const buys = buyList().filter((x) => x.price != null && x.price <= BUY_MAX);
    if (buys.length) steps.push({ t: "Günstig kaufen statt farmen", sub: `${buys.length === 1 ? "1 fehlendes Teil" : `${buys.length} fehlende Teile`} für je höchstens ${BUY_MAX} Platin · zusammen ${fmt(buys.reduce((s2, x) => s2 + x.price, 0))} Platin`, body:
      `<div class="linkrow small">${buys.slice(0, 8).map((x) => `<a class="pill pimg ready" href="${partHref(x.i.id, x.p.part)}">${imgHtml(x.i)}${escapeHtml(x.i.name)} ${escapeHtml(partDe(x.p))}<small>${x.price} Pl.</small></a>`).join("")}</div><a class="btn" href="#/parts?buy">Einkaufsliste</a>` });
    if (d.spare) { const ss = sellSummary(); steps.push({ t: "Verkaufen statt horten", sub: `${d.spare} überzählige Teile${ss.plat ? ` · etwa ${fmt(ss.plat)} Platin` : ""}${ss.duc ? ` · ${fmt(ss.duc)} Dukaten` : ""}`, body:
      `<div class="linkrow"><a class="btn" href="#/sell">Was bringt Platin?</a><a class="pill" href="#/parts?cleanup">Aufräumen-Liste</a></div>` }); }

    const meta = window.WFH_META;
    const metaRow = (list) => list.map((x) => {
      const it = state.items.find((i) => i.name === x.name);
      if (!it) return "";
      const s = statusMap[it.id];
      const pr = s.status === "missing" ? partProgress(it) : null;
      const badge = s.status === "done" ? "gemeistert" : s.status === "progress" ? `Rang ${s.rank}` : s.status === "forge" ? "in der Schmiede" : pr && pr.have ? `${pr.have}/${pr.need} Teile` : "fehlt";
      return `<a class="meta" href="${itemHref(it.id)}">${imgHtml(it)}<div><div class="n">${escapeHtml(x.name)}${x.like ? ` <span class="muted">${escapeHtml(x.like)}</span>` : ""}</div><div class="m">${escapeHtml(x.why)}</div></div><span class="tag ${s.status}">${badge}</span></a>`;
    }).join("");
    const inv = inventurBanner();
    const invD = inventurDue();
    const invPill = invD.due ? "" : `<a class="invpill" href="#/inventur" title="Nächste Inventur in ${INV_DAYS - invD.days} Tagen"><i></i>Inventur ${invD.days === 0 ? "heute" : `vor ${invD.days} Tag${invD.days > 1 ? "en" : ""}`}</a>`;
    el.innerHTML = `${inv}
      <div class="hero"><div class="hero-top"><span class="kicker">Deine nächste Welle</span>${invPill}</div><h1 class="ptitle">Was mache ich diese Welle?</h1>
      <div class="m sub">Reihenfolge: erst einsammeln, was schon fast da ist, dann gezielt farmen.</div></div>
      <div class="plan-grid"><div class="plan-main">${G().card()}
      <ol class="steps">${steps.map((s, n) => `<li class="step"><details data-planstep="${escapeHtml(s.t)}"${state.planOpen[s.t] ?? n < 2 ? " open" : ""}><summary><div class="sh"><b>${escapeHtml(s.t)}</b><div class="m">${s.sub}</div></div></summary>${s.body}</details></li>`).join("") || `<li class="empty">Gerade nichts zu tun. Trag unter Mastery → Teile ein, was du hast.</li>`}</ol>
      ${meta ? `<details class="metabox" data-planstep="meta"${state.planOpen.meta ? " open" : ""}><summary>Meta-Tipps für deinen Stil</summary><div class="m sub">${escapeHtml(meta.note)} Stand: ${escapeHtml(meta.asOf)}.</div>
        <h3 class="h3">Waffen wie Ignis Wraith und Amprex</h3><div class="metalist">${metaRow(meta.weapons)}</div>
        <h3 class="h3">Einfache Frames</h3><div class="metalist">${metaRow(meta.frames)}</div></details>` : ""}
      </div><aside class="plan-side">${L().sideCard()}${H().sideCard()}${progressCardHtml()}</aside></div>`;
  }

  // ---------- Inventur: einmal pro Woche prüfen, ob die Zahlen noch stimmen ----------
  function inventurDue() {
    const at = state.parts.inventurAt;
    if (!at) return { due: true, days: null };
    const days = Math.floor((Date.now() - new Date(at)) / 86400000);
    return { due: days >= INV_DAYS, days };
  }
  function inventurBanner() {
    const { due, days } = inventurDue();
    const last = days == null ? "Noch keine Inventur gemacht." : days === 0 ? "Letzte Inventur: heute." : `Letzte Inventur: vor ${days} Tag${days > 1 ? "en" : ""}.`;
    if (!due) return "";
    return `<div class="inv due"><div><b>Zeit für die Inventur</b><div class="m">${last} Prüf kurz, ob Relikte und Teile noch stimmen. Oder sag Claude „Inventur“, dann liest Claude sie aus dem Spiel ab.</div></div>
      <div class="invbtns"><a class="btn" href="#/inventur">Inventur starten</a><button class="mini" data-inv="done">Stimmt alles</button><button class="mini" data-inv="ics">Wöchentlich erinnern</button></div></div>`;
  }
  function inventurPage() {
    const statusMap = itemStatusMap();
    const rows = [];
    for (const i of state.items) for (const p of partsOf(i)) { const c = partCount(i.id, p); if (c) rows.push({ i, p, c }); }
    rows.sort((a, b) => a.i.name.localeCompare(b.i.name, "de"));
    const relics = Object.entries(state.owned.counts).filter(([, c]) => c).sort((a, b) => a[0].localeCompare(b[0], "de", { numeric: true }));
    return `<h1>Inventur</h1>
      <div class="row invtop"><span class="m">Einmal pro Woche kurz prüfen, ob die Zahlen noch stimmen.</span><button class="mini" data-inv="ics">Wöchentlich in den Kalender</button></div>
      <div class="note">So geht's im Spiel (nur anschauen, nichts verkaufen):<ol>
        <li>Menü → Ausstattung → <b>Void-Relikte</b>: Anzahl je Relikt mit der Liste unten vergleichen. Verfeinerte Relikte zählen mit.</li>
        <li>Menü → Ausstattung → <b>Inventar</b> → Suche „Prime“, dann „Blaupause“: Teile mit der Liste unten vergleichen.</li>
        <li>Abweichungen hier mit +/− korrigieren, neue Teile über die Item-Seite eintragen.</li></ol></div>
      <div class="invsearch"><input id="inv-search" type="search" placeholder="Suchen, z. B. Axi oder Gara" autocomplete="off"></div>
      <h2>Relikte (${relics.reduce((s, [, c]) => s + c, 0)} Stück, ${relics.length} Sorten)</h2>
      ${["Lith", "Meso", "Neo", "Axi", "Requiem"].map((era) => {
        const list = relics.filter(([n]) => n.startsWith(era + " "));
        if (!list.length) return "";
        return `<details class="invgrp"><summary><b>${era}</b> <span class="muted">${list.reduce((s, [, c]) => s + c, 0)} Stück · ${list.length} Sorten</span></summary>
          <div class="invlist two">${list.map(([n, c]) => `<div class="invrow" data-q="${escapeHtml(n.toLowerCase())}"><a href="${relicHref(n)}">${escapeHtml(n)}</a>${stepperHtml(n, c, "r")}</div>`).join("")}</div></details>`;
      }).join("")}
      <h2>Teile (${rows.reduce((s, r) => s + r.c, 0)} Stück)</h2>
      ${[...new Set(rows.map((r) => r.i.group || "Sonstiges"))].map((g) => {
        const list = rows.filter((r) => (r.i.group || "Sonstiges") === g);
        return `<details class="invgrp"><summary><b>${escapeHtml(g)}</b> <span class="muted">${list.reduce((s, r) => s + r.c, 0)} Stück</span></summary>
          <div class="invlist">${list.map((r) => `<div class="invrow${statusMap[r.i.id].status !== "missing" ? " spare" : ""}" data-q="${escapeHtml(`${r.i.name} ${partDe(r.p)}`.toLowerCase())}"><a href="${partHref(r.i.id, r.p.part)}">${escapeHtml(r.i.name)} ${escapeHtml(partDe(r.p))}</a>${stepperHtml(partKey(r.i.id, r.p.part), r.c)}</div>`).join("")}</div></details>`;
      }).join("")}
      <button class="btn wide" data-inv="done">Inventur abschließen</button>`;
  }
  // ---------- Mehr (#/mehr): Bestand und Einstellungen. Symbole auch fürs Wiki ----------
  const MORE_ICONS = {
    mods: '<path d="M6 3h12l2 3v12l-2 3H6l-2-3V6z"/><path d="M8 8h8M8 12h8M10 16h4"/>',
    sell: '<path d="M4 8h16l-1.6 12H5.6z"/><path d="M9 8a3 3 0 0 1 6 0"/><path d="M10 13.5h4"/>',
    ressourcen: '<path d="M12 3l7.5 4.5v9L12 21l-7.5-4.5v-9z"/><path d="M12 3v18M4.5 7.5L12 12l7.5-4.5"/>',
    missionen: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3.2 3.4 3.2 14.6 0 18M12 3c-3.2 3.4-3.2 14.6 0 18"/>',
    inventur: '<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M9 3.5h6v3H9zM8.5 11l2 2 4-4M8.5 16.5h7"/>',
    speichern: '<path d="M7 18a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.4 1.6A3.8 3.8 0 0 1 17.5 18z"/><path d="M12 11v6M9.5 13.5L12 11l2.5 2.5"/>',
    pc: '<rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M8 20h8M12 16v4"/>',
    wiedereinstieg: '<path d="M4 12a8 8 0 1 0 2.3-5.6"/><path d="M4 4v4h4"/><path d="M12 8v4l3 2"/>',
    finden: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/><path d="M8 10.5h5"/>',
    syndikate: '<path d="M12 3l8 4v5c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V7z"/><path d="M9 12l2 2 4-4"/>',
    sternenkarte: '<circle cx="12" cy="12" r="3"/><circle cx="5" cy="6" r="1.6"/><circle cx="19" cy="7" r="1.6"/><circle cx="18" cy="18" r="1.6"/><path d="M6.3 7l3.6 3M17.6 8l-3.4 2.5M16.8 16.8l-2.6-2.6"/>',
    benachrichtigungen: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
    news: '<path d="M12 3l2.2 5.6L20 9.2l-4.5 3.9 1.4 5.9L12 16l-4.9 3 1.4-5.9L4 9.2l5.8-.6z"/>',
  };
  function morePage() {
    const invAge = state.parts.inventurAt ? Math.floor((Date.now() - Date.parse(state.parts.inventurAt)) / 864e5) : null;
    const news = window.WFHChangelog?.unseenCount?.() || 0;
    return N().morePage([
      ["Bestand", [
        ["#/inventur", "Inventur", invAge == null ? "Noch nie gemacht" : invAge === 0 ? "Heute gemacht" : `Vor ${invAge} ${invAge === 1 ? "Tag" : "Tagen"}`, inventurDue().due ? "fällig" : ""],
        ["#/sell", "Verkaufen statt horten", "Doppelte Teile und Mods"],
      ]],
      ["Einstellungen", [
        ["#/speichern", "Speichern & Geräte", WFHStore.inHub() || WFHStore.hasToken() || WFHStore.pcReady() ? "Speichert für alle Geräte" : "iPhone einrichten"],
        ["#/benachrichtigungen", "Benachrichtigungen", L().pushState().on ? "An auf diesem Gerät" : "Aufs Handy, auch wenn die App zu ist"],
        ...(window.WFHPcView?.isPc ? [["#/pc", "PC-Programm", "Einblendungen, Tasten, Protokoll"]] : []),
        ["#news", "Neuigkeiten", "Was ist neu in der App", news ? `${news} neu` : ""],
      ]],
    ]);
  }
  // Bereiche, Unterpunkte und Wiki-Startseite: app/nav.js
  let navApi = null;
  const N = () => navApi ||= window.WFH_NAV({ state, esc: escapeHtml, icons: MORE_ICONS, itemHref, relicHref, modHref, missionHref, nodeTypeDe, imgHtml, loadMods, partHref, partsOf, partDe, partHas, itemStatusMap,
    resNames: () => R().names(), resHref: (en) => R().href(en), wissen: () => W() });

  // ---------- Speichern & Geräte (#/speichern) ----------
  let syncInfo = { via: null, msg: "" };
  async function refreshSyncInfo() {
    const t = await WFHStore.transport();
    syncInfo.via = t ? t.label : null;
    syncInfo.hub = t?.name === "hub";
    if (state.page?.kind === "sync") renderPage();
  }
  function syncPage() {
    const pend = [partsDoc.pending(state.parts) && "Teile/Mods/Ziele", ownedDoc.pending(state.owned) && "Relikte"].filter(Boolean);
    const docLine = (d, label) => `<li><b>${label}</b>: ${d.lastOk ? `zuletzt gespeichert ${fmtTime(d.lastOk)}` : d.status === "error" ? `Fehler: ${escapeHtml(d.error || "")}` : "in dieser Sitzung noch nichts gespeichert"}</li>`;
    const oldPc = PC_APP && !WFHStore.pcReady();
    const tokenBox = PC_APP || WFHStore.inHub() ? "" : `<section class="note syncbox"><h2>${WFHStore.hasToken() ? "GitHub-Schlüssel ist eingerichtet" : "Am Handy speichern einrichten"}</h2>
      ${WFHStore.hasToken() ? "" : `<p><b>Am einfachsten:</b> Öffne Warframe im <a href="https://tom-hub.tom-c80.workers.dev/warframe/">Tom-Hub</a>, dort speichert die App ohne Schlüssel. Nur ohne Hub brauchst du diesen Weg:</p>`}
      ${WFHStore.hasToken() ? `<p>Dieses Gerät speichert direkt auf GitHub. Der Schlüssel liegt nur in diesem Browser.</p><button class="btn" data-sync="forget">Schlüssel von diesem Gerät entfernen</button>` : `
      <p>Damit Häkchen und Zahlen vom Handy auch am PC ankommen, braucht dieses Gerät einen eigenen GitHub-Schlüssel (einmalig, ca. 2 Minuten):</p>
      <ol><li>Auf GitHub <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">neuen Schlüssel anlegen ›</a> (Fine-grained token).</li>
      <li>Name z. B. „WarframeHelper iPhone“, Ablauf 1 Jahr.</li>
      <li>Repository access: <b>Only select repositories</b> → <b>WarframeHelper</b>.</li>
      <li>Permissions → Repository permissions → <b>Contents: Read and write</b>. Sonst nichts.</li>
      <li>„Generate token“, Schlüssel kopieren und hier einfügen:</li></ol>
      <div class="row"><input id="sync-token" type="password" autocomplete="off" placeholder="github_pat_…" aria-label="GitHub-Schlüssel"><button class="btn" data-sync="save">Prüfen und speichern</button></div>
      <p class="m">Der Schlüssel bleibt nur in diesem Browser und darf nur dieses eine Repo ändern. Gib ihn nicht weiter.</p>`}</section>`;
    return `<h1>Speichern &amp; Geräte</h1>
      <section class="note syncbox"><h2>So speichert dieses Gerät</h2>
        <p>${syncInfo.hub ? "Dein Stand liegt im Tom-Hub. Handy und iPad brauchen keinen Schlüssel, du musst nur im Hub angemeldet sein. Mit PC-Programm und Benachrichtigungen gleicht er sich von selbst ab, je nach Auslastung bei GitHub nach Minuten oder ein paar Stunden." : syncInfo.via ? `Deine Änderungen gehen ${escapeHtml(syncInfo.via)} auf GitHub und sind dann auf allen Geräten.` : "Nur auf diesem Gerät. Andere Geräte sehen deine Änderungen nicht."}</p>
        ${oldPc ? `<p class="syncwarn">Dein PC-Programm ist älter als 0.6.0 und speichert noch die ganze Datei. Bitte aktualisieren (Rechtsklick auf das Symbol → Update herunterladen).</p>` : ""}
        <ul>${docLine(partsDoc, "Teile, Mods, Ziele, Builds")}${docLine(ownedDoc, "Relikte")}</ul>
        <p>${pend.length ? `Noch nicht gespeichert: ${pend.join(", ")}.` : "Alles gespeichert."}</p>
        <p class="m">Speichern zwei Geräte kurz nacheinander, führt die App beide Änderungen zusammen, statt eine zu überschreiben. Nur wenn beide denselben Eintrag ändern, gilt der spätere.</p>
        <button class="btn" data-sync="now">Jetzt speichern und neu laden</button> <span id="sync-msg">${escapeHtml(syncInfo.msg)}</span></section>
      ${tokenBox}`;
  }
  async function syncAction(kind) {
    const msg = (t) => { syncInfo.msg = t; const el = $("#sync-msg"); if (el) el.textContent = t; };
    if (kind === "now") { msg("Speichere …"); await syncParts(); await syncOwned(); await loadParts(); await loadOwned(); msg("Fertig."); return refreshSyncInfo(); }
    if (kind === "forget") { WFHStore.setToken(""); syncInfo.msg = "Schlüssel entfernt."; return refreshSyncInfo(); }
    if (kind === "save") {
      const tok = ($("#sync-token")?.value || "").trim();
      if (!tok) return msg("Bitte erst den Schlüssel einfügen.");
      msg("Prüfe …");
      const r = await WFHStore.testToken(tok).catch(() => ({ ok: false, error: "GitHub nicht erreichbar." }));
      if (!r.ok) return msg(r.error);
      WFHStore.setToken(tok);
      syncInfo.msg = "Eingerichtet. Ab jetzt speichert dieses Gerät für alle Geräte.";
      await refreshSyncInfo();
      syncParts(); syncOwned();
    }
  }

  function markInventur() {
    state.parts.inventurAt = new Date().toISOString();
    touchParts(true);
  }
  function downloadIcs() {
    // Wöchentlicher Termin (Sonntag 18 Uhr) mit Erinnerung, funktioniert mit iPhone- und Outlook-Kalender.
    const d = new Date();
    d.setDate(d.getDate() + ((7 - d.getDay()) % 7 || 7));
    const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
    const ics = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//WarframeHelper//DE", "BEGIN:VEVENT",
      `UID:wfh-inventur-${ymd}@warframehelper`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
      `DTSTART;TZID=Europe/Berlin:${ymd}T180000`, `DTEND;TZID=Europe/Berlin:${ymd}T181500`, "RRULE:FREQ=WEEKLY",
      "SUMMARY:Warframe-Inventur", `DESCRIPTION:Relikte und Teile prüfen: ${location.origin}${location.pathname}#/inventur (oder Claude „Inventur“ sagen)`,
      "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Warframe-Inventur", "TRIGGER:-PT0M", "END:VALARM", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([ics], { type: "text/calendar" }));
    a.download = "warframe-inventur.ics";
    a.click();
  }

  // ---------- Ressourcen und Bau-Check ----------
  const resCount = (n) => state.parts.res?.[n] || 0;
  const resKnown = () => Object.keys(state.parts.res || {}).length > 0;
  function buildNeeds(i) {
    const f = state.farm?.[i.id] || {};
    const needs = {};
    for (const n of f.needs || []) needs[n.i] = (needs[n.i] || 0) + n.c;
    return { res: (f.res || []).filter((r) => !/Blueprint$/.test(r.n)), needs: Object.entries(needs).map(([id, c]) => ({ id, c })), bt: f.bt, bc: f.bc };
  }
  // Kann ich das bauen? parts: alle Teile da; res: true/false/null (unbekannt)
  // Alle Teile sind da: Was fehlt dann noch zum Bauen? [] = kann losgehen, null = es fehlen noch Teile oder sie laufen.
  // Gleiche Regel wie „Was bauen?“ und „Live“: Ein Bauteil, das starten kann, zählt als baubar.
  function buildLack(i, pr = partProgress(i)) {
    if (!pr?.need || pr.missing.length || pr.waiting) return null;
    const txt = (r, have) => `${fmt(r.c - have)} ${r.de || r.n}`;
    if (pr.toBuild.length) {
      const cn = pr.toBuild.map((p) => craftNeeds(i, p)).filter(Boolean);
      return !cn.length || cn.some((c) => !c.missing.length) ? [] : [...new Set(cn.flatMap((c) => c.missing.map((r) => txt(r, r.have))))];
    }
    const b = buildCheck(i);
    return [...b.missingItems.map((n) => byId()[n.id]?.de || byId()[n.id]?.name || n.id), ...(b.resOk === false ? b.missingRes.map((r) => txt(r, resCount(r.n))) : [])];
  }
  function buildCheck(i) {
    const b = buildNeeds(i);
    const missingRes = b.res.filter((r) => resCount(r.n) < r.c);
    const statusMap = itemStatusMap();
    const missingItems = b.needs.filter((n) => ["missing", "forge"].includes(statusMap[n.id]?.status) || isGone(n.id));
    return { ...b, missingRes, missingItems, resOk: !b.res.length ? true : resKnown() ? !missingRes.length : null };
  }
  const fmtDur = (s) => { if (!s) return ""; const h = Math.round(s / 3600); return h >= 24 && h % 24 === 0 ? `${h / 24} Tag${h > 24 ? "e" : ""}` : `${h} Std.`; };
  function setRes(name, count) {
    state.parts.res ||= {};
    const c = Math.max(0, Math.min(999999, count | 0));
    if (c) state.parts.res[name] = c; else delete state.parts.res[name];
    touchParts();
  }
  function touchParts(noRender) {
    state.parts.updatedAt = new Date().toISOString();
    partsDoc.remember(state.parts);
    state.partsSync = "Lokal gespeichert …";
    clearTimeout(partsTimer);
    partsTimer = setTimeout(syncParts, 2000);
    if (!noRender) render();
  }
  function resStepper(name, c) {
    return `<div class="resstep" data-xkey="${escapeHtml(name)}"><button data-xstep="-1" aria-label="weniger">−</button><input inputmode="numeric" value="${c}" data-xinput aria-label="Anzahl ${escapeHtml(name)}"><button data-xstep="1" aria-label="mehr">+</button></div>`;
  }
  function buildHtml(i) {
    const b = buildCheck(i);
    if (!b.res.length && !b.needs.length && !b.bt) return "";
    const items = byId();
    const statusMap = itemStatusMap();
    const rows = b.res.map((r) => { const have = resCount(r.n); const ok = have >= r.c;
      return `<div class="resrow${ok ? " ok" : resKnown() ? " miss" : ""}"><div><b>${resLink(r.n, r.de)}</b> <span class="muted">${fmt(r.c)} nötig</span>${!ok && resKnown() ? `<div class="m">${resWhereHtml(r.n)}</div>` : ""}</div>${resStepper(r.n, have)}</div>`; }).join("");
    const needs = b.needs.map((n) => { const it = items[n.id]; const st = statusMap[n.id]; const own = !["missing", "forge"].includes(st?.status); return it ? `<div class="resrow${own ? " ok" : " miss"}"><div><b>${n.c}× <a href="${itemHref(n.id)}">${escapeHtml(it.name)}</a></b> <span class="muted">${own ? "hast du" : st?.status === "forge" ? "ist noch in der Schmiede" : "fehlt noch"}</span></div></div>` : ""; }).join("");
    return `<h2>Bauen in der Schmiede</h2><div class="note">${b.bc ? `${fmt(b.bc)} Credits` : ""}${b.bt ? ` · Bauzeit ${fmtDur(b.bt)}` : ""}${b.res.length && !resKnown() ? `<div class="m">Deinen Ressourcen-Bestand hast du noch nicht eingetragen. Trag die Zahlen hier ein oder lass sie bei der nächsten Inventur ablesen.</div>` : ""}</div>
      <div class="reslist">${rows}${needs}</div>`;
  }

  // ---------- Schmiede-Merkzettel ----------
  // Logik und Anzeige in app/foundry.js
  let foundryApi = null;
  const FY = () => foundryApi ||= window.WFH_FOUNDRY({ state, esc: escapeHtml, touchParts, byId, partsOf, partKey, partDe, partHref, itemHref, buildNeeds, fmtWhen, icsFile, icsTime,
    resName: (n) => (window.WFH_RES && R().names()?.[n]) || glossCell(n), resHref: (n) => (window.WFH_RES && R().names()?.[n] ? R().href(n) : "#/bauen") });
  const foundryList = () => FY().list();
  const fmtWhen = (iso) => { const d = new Date(iso); const today = new Date(); const tm = new Date(Date.now() + 86400000);
    const t = d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    return d.toDateString() === today.toDateString() ? `heute ${t}` : d.toDateString() === tm.toDateString() ? `morgen ${t}` : `${d.toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" })} ${t}`; };
  function icsFile(name, lines) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//WarframeHelper//DE", ...lines, "END:VCALENDAR"].join("\r\n")], { type: "text/calendar" }));
    a.download = name;
    a.click();
  }
  const icsTime = (d) => new Date(d).toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");

  // ---------- Live-Weltzustand (api.warframestat.us): Varzia, Baro, Void-Risse ----------
  const WS_KEY = "wfh.world.v4";
  // Tages-/Wochen-Checkliste und Vault-Hinweis stehen in app/daily.js
  let dailyApi = null;
  const D = () => dailyApi ||= window.WFH_DAILY({ state, esc: escapeHtml, gloss: glossCell, fmt, render, loadWorld, touchParts, itemStatusMap, partProgress,
    partRelics, partKey, partDe, partHref, relicHref, itemHref, linkItem, byId, tipCard: () => NE().tipCard(), deadlines: () => NE().todayDeadlines() });
  // Lockere Ziele stehen in app/goals.js
  let goalsApi = null;
  const G = () => goalsApi ||= window.WFH_GOALS({ state, esc: escapeHtml, fmt, render, touchParts, itemStatusMap, partProgress, partRelics, partKey, partDe,
    partHref, relicHref, itemHref, linkItem, imgHtml, byId, foundryList });
  async function loadWorld() {
    try {
      const c = JSON.parse(localStorage.getItem(WS_KEY) || "null");
      if (c && Date.now() - c.at < 10 * 60000) { state.world = c.d; state.worldAt = c.at; return render(); }
      const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const to = setTimeout(() => ctl && ctl.abort(), 10000);
      const res = await fetch("https://api.warframestat.us/pc/?language=de", { cache: "no-store", signal: ctl ? ctl.signal : undefined });
      clearTimeout(to);
      if (!res.ok) throw new Error(String(res.status));
      const d = await res.json();
      const slim = { vaultTrader: d.vaultTrader, voidTrader: d.voidTrader, duviriCycle: d.duviriCycle, fissures: (d.fissures || []).filter((f) => !f.isStorm && !f.expired),
        sortie: d.sortie, archonHunt: d.archonHunt, steelPath: d.steelPath, dailyDeals: d.dailyDeals,
        nightwave: d.nightwave && { expiry: d.nightwave.expiry, activeChallenges: d.nightwave.activeChallenges },
        archimedeas: (d.archimedeas || []).map((a) => ({ type: a.typeKey || a.type, expiry: a.expiry })),
        // Für „Live für dich“ (app/live.js): Invasionen und Alarme mit Belohnungen
        invasions: (d.invasions || []).filter((x) => !x.completed).map((x) => ({ id: x.id, node: x.node, desc: x.desc, completion: x.completion, completed: x.completed, vsInfestation: x.vsInfestation,
          attacker: { faction: x.attacker?.faction, reward: x.attacker?.reward && { countedItems: x.attacker.reward.countedItems, items: x.attacker.reward.items } },
          defender: { faction: x.defender?.faction, reward: x.defender?.reward && { countedItems: x.defender.reward.countedItems, items: x.defender.reward.items } } })),
        alerts: (d.alerts || []).map((a) => ({ id: a.id, expiry: a.expiry, mission: a.mission && { node: a.mission.node, type: a.mission.type, faction: a.mission.faction, minEnemyLevel: a.mission.minEnemyLevel, maxEnemyLevel: a.mission.maxEnemyLevel,
          reward: a.mission.reward && { countedItems: a.mission.reward.countedItems, items: a.mission.reward.items } } })),
        cycles: window.WFHCycles?.slim(d) };
      localStorage.setItem(WS_KEY, JSON.stringify({ at: Date.now(), d: slim }));
      state.world = slim;
      state.worldAt = Date.now();
      state.worldErr = false;
      window.WFH_WORLD_ERR = false;
    } catch {
      state.worldErr = true;
      window.WFH_WORLD_ERR = true;
      // Lieber einen älteren Stand zeigen als ewig Platzhalter
      if (!state.world) { try { const c = JSON.parse(localStorage.getItem(WS_KEY) || "null"); if (c) { state.world = c.d; state.worldAt = c.at; } } catch {} }
    }
    render();
  }
  const PREFERRED = /Survival|Defense|Überleben|Verteidigung/i;
  // Void-Risse zu bestimmten Relikt-Stufen (Überleben/Verteidigung zuerst)
  function fissurePills(eraList, title) {
    const w = state.world;
    if (!w) return "";
    const eras = new Set(eraList);
    const fis = (w.fissures || []).filter((f) => new Date(f.expiry) > Date.now() && !f.isHard && (eras.has(f.tier) || (f.tier === "Omnia" && [...eras].some((e) => e !== "Requiem"))))
      .sort((a, b) => PREFERRED.test(b.missionType) - PREFERRED.test(a.missionType)).slice(0, 4);
    if (!fis.length) return "";
    return `<div class="pline"><b>${title}</b><div class="linkrow small">${fis.map((f) => `<span class="pill${PREFERRED.test(f.missionType) ? " ready" : ""}">${escapeHtml(f.tier === "Omnia" ? "Alle Stufen" : f.tier)}: ${escapeHtml(glossCell(f.missionType))} · ${escapeHtml(glossCell(f.node))}<small>bis ${new Date(f.expiry).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })}</small></span>`).join("")}</div></div>`;
  }
  function worldMissing(title = "Gerade im Spiel") {
    return state.worldErr
      ? `<section class="world"><h2>${title}</h2><div class="m">Weltdaten gerade nicht erreichbar (api.warframestat.us).${state.worldAt ? ` Letzter Stand ${fmtTime(new Date(state.worldAt).toISOString())}.` : ""} <button class="mini" data-worldretry>Nochmal versuchen</button></div></section>`
      : `<section class="world skel" aria-busy="true"><h2>${title}</h2><i class="sk"></i><i class="sk"></i><i class="sk s"></i></section>`;
  }
  function worldHtml() {
    const w = state.world;
    if (!w) return worldMissing();
    const statusMap = itemStatusMap();
    const items = byId();
    const relicByU = {};
    for (const [n, r] of Object.entries(state.relics || {})) if (r.u) relicByU[r.u] = n;
    const out = [];
    // Varzia: Prime-Items und Relikte aus dem Vault
    const vt = w.vaultTrader;
    if (vt?.inventory?.length && new Date(vt.expiry) > Date.now()) {
      const hits = [];
      for (const x of vt.inventory) {
        const last = (x.uniqueName || "").split("/").pop();
        const id = (x.uniqueName || "").replace("/StoreItems/", "/");
        if (items[id] && statusMap[id].status === "missing") hits.push(`${linkItem(items[id])} <span class="muted">(fehlt dir)</span>`);
        const rn = relicByU[last];
        if (rn) { const wv = relicWorth(state.relics[rn], statusMap); if (wv.needed.length) hits.push(`<a href="${relicHref(rn)}">${escapeHtml(rn)}</a> <span class="muted">mit ${wv.needed.map((rw) => escapeHtml(rwName(rw, statusMap))).join(", ")}</span>`); }
      }
      out.push(`<div class="pline"><b>Varzia</b> <span class="muted">(Maroos Basar, Mars) bis ${fmtWhen(vt.expiry)}</span><div class="m">${hits.length ? `Für dich dabei: ${hits.join(" · ")}` : "Nichts dabei, was dir fehlt."}</div></div>`);
    }
    // Baro Ki'Teer
    const bt = w.voidTrader;
    if (bt) {
      const active = new Date(bt.activation) <= Date.now() && new Date(bt.expiry) > Date.now();
      const loc = escapeHtml(glossCell(bt.location || ""));
      if (!active) out.push(`<div class="pline"><b>Baro Ki'Teer</b> <span class="muted">kommt ${fmtWhen(bt.activation)} (${loc})</span><div class="m">Dukaten vorher im Tab „Teile“ → Aufräumen sammeln.</div></div>`);
      else {
        const hits = (bt.inventory || []).map((x) => { const id = (x.uniqueName || "").replace("/StoreItems/", "/"); return items[id] && statusMap[id].status === "missing" ? linkItem(items[id]) : null; }).filter(Boolean);
        out.push(`<div class="pline"><b>Baro Ki'Teer ist da</b> <span class="muted">${loc}, bis ${fmtWhen(bt.expiry)}</span><div class="m">${hits.length ? `Mastery für dich: ${hits.join(", ")}` : "Keine Mastery-Items für dich dabei."}</div></div>`);
      }
    }
    // Circuit (Duviri): diese Woche Warframe-Teile und Incarnon-Adapter
    const dc = w.duviriCycle?.choices;
    if (dc?.length) {
      const norm = (n) => n.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, "");
      const byNorm = {};
      for (const it of state.items) if (!it.prime) byNorm[norm(it.name)] ||= it;
      const frames = (dc.find((c) => c.category === "normal")?.choices || []).map((n) => byNorm[norm(n)] || { name: n });
      const inc = (dc.find((c) => c.category === "hard")?.choices || []).map((n) => byNorm[norm(n)] || { name: n.replace(/And/g, " & ").replace(/([a-z])([A-Z])/g, "$1 $2") });
      const fmiss = frames.filter((f) => f.id && statusMap[f.id]?.status === "missing");
      const label = (f) => f.id ? linkItem(f) : escapeHtml(f.name);
      out.push(`<div class="pline"><b>Circuit (Duviri) diese Woche</b><div class="m">Warframe-Teile: ${frames.map((f) => `${label(f)}${f.id && statusMap[f.id]?.status === "missing" ? ` <span class="tag missing">fehlt dir</span>` : ""}`).join(", ")}${fmiss.length ? " – lohnt sich für dich!" : ""}</div>
        <div class="m">Incarnon-Adapter (Stahlpfad-Circuit): ${inc.map(label).join(", ")}</div></div>`);
    }
    // Void-Risse für deine Relikte
    const mine = Object.entries(state.owned.counts).filter(([n, c]) => c && state.relics?.[n] && relicWorth(state.relics[n], statusMap).needed.length);
    const fp = fissurePills(mine.map(([n]) => n.split(" ")[0]), "Void-Risse für deine Relikte");
    if (fp) out.push(fp);
    return out.length ? `<section class="world"><h2>Gerade im Spiel</h2>${out.join("")}</section>` : "";
  }

  // ---------- Platin-Preise (warframe.market über die Erweiterung) ----------
  const PRICE_KEY = "wfh.prices.v1";
  function prices() { try { return JSON.parse(localStorage.getItem(PRICE_KEY) || "null") || { at: null, p: {} }; } catch { return { at: null, p: {} }; } }
  function marketName(i, p) {
    const rel = partRelics()[partKey(i.id, p.part)];
    if (rel?.[0]?.n) return rel[0].n;
    return p.part === "Blueprint" ? `${i.name} Blueprint` : i.frame ? `${i.name} ${p.part} Blueprint` : `${i.name} ${p.part}`;
  }
  async function loadRemotePrices() {
    try {
      const r = await fetch(`https://raw.githubusercontent.com/MrOctoGram/WarframeHelper/data/market-prices.json?t=${Date.now()}`, { cache: "no-store" });
      if (!r.ok) return;
      const remote = await r.json();
      const cur = prices();
      if (remote?.p && (!cur.at || remote.at > cur.at)) { localStorage.setItem(PRICE_KEY, JSON.stringify(remote)); render(); }
    } catch {}
  }
  const slugOf = (n) => n.toLowerCase().replace(/&/g, "and").replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  function priceOf(i, p) { const x = prices().p[slugOf(marketName(i, p))]; return x?.sell ?? null; }
  async function loadPrices(list) {
    state.priceStatus = "Frage warframe.market ab …";
    renderParts();
    if (!(await bridgeAvailable())) { state.priceStatus = PC_APP ? "Das PC-Programm antwortet nicht. Rechtsklick auf das Symbol → Neu laden." : "Preise gehen nur am PC mit der Chrome-Erweiterung (Version 1.3)."; return renderParts(); }
    const slugs = [...new Set(list.map(({ i, p }) => slugOf(marketName(i, p))))];
    const requestId = String(Math.random());
    const res = await new Promise((resolve) => {
      const onMsg = (e) => { const d = e.data; if (e.source === window && d?.source === "wfh-ext" && d.type === "prices" && d.requestId === requestId) { window.removeEventListener("message", onMsg); resolve(d); } };
      window.addEventListener("message", onMsg);
      setTimeout(() => { window.removeEventListener("message", onMsg); resolve({ ok: false, error: "Keine Antwort. Erweiterung auf Version 1.3 aktualisieren?" }); }, 120000);
      window.postMessage({ source: "wfh-page", type: "marketPrices", requestId, slugs }, location.origin);
    });
    if (res.ok) {
      const cur = prices();
      const next = { at: res.at, p: { ...cur.p, ...res.prices } };
      localStorage.setItem(PRICE_KEY, JSON.stringify(next));
      saveViaBridge("market-prices.json", next).catch(() => {});
      state.priceStatus = `Preise von warframe.market, ${fmtTime(res.at)} (günstigstes Verkaufsangebot)`;
    } else state.priceStatus = `Preise nicht geladen: ${res.error}`;
    renderParts();
  }

  // ---------- Mods: Übersicht und eigener Bestand ----------
  // Das öffentliche Profil enthält keine Mods. Der Bestand wird daher von Hand gepflegt und in
  // owned-parts.json mitgespeichert (mods: {id: Anzahl}, modsMax: {id: 1}), damit die Erweiterung nichts Neues braucht.
  const MOD_KINDS = ["Warframe", "Primär", "Sekundär", "Nahkampf", "Haltung", "Begleiter", "Archwing", "Necramech", "Parazon", "K-Drive", "Railjack", "Sonstiges"];
  const MOD_RARITY = { Common: "Gewöhnlich", Uncommon: "Ungewöhnlich", Rare: "Selten", Legendary: "Legendär" };
  const RARITY_ORDER = { Legendary: 0, Rare: 1, Uncommon: 2, Common: 3 };
  // Polaritäts-Symbole wie im Spiel (Vektorgrafiken aus wiki.warframe.com), Farbe kommt per CSS (currentColor)
  const POL_SVG = {
    Madurai: [50, `<path d="m 10.59322,45.127118 0.635593,-29.449152 c 0,0 -2.3305077,-2.542373 -5.5084737,-4.025424 C 13.559322,8.2627119 19.915254,4.8728813 19.915254,4.8728813 l 0.211865,18.6440677 c 8.68644,-6.991526 16.313559,-13.9830507 16.313559,-13.9830507 5.932204,-1.2711865 9.322034,5.2966097 9.322034,5.2966097 0,0 -26.483051,7.415255 -35.169492,30.29661 z"/>`],
    Vazarin: [50, `<path d="M 37.640856,5.1003873 C 36.765017,5.2841879 37.028695,6.7637876 35.901504,6.308675 26.719831,6.602264 17.523026,6.6025768 8.3526715,7.15241 7.5312902,7.0176536 6.7787941,7.9655835 7.6243876,8.5229078 11.40461,11.59298 15.425424,14.356797 18.925202,17.760941 c 7.318042,6.861254 13.4384,15.241864 16.215076,24.977241 0.705891,1.031852 1.741461,-0.291445 2.158368,-0.93601 C 41.62747,35.649636 43.195017,27.881506 42.40768,20.465226 41.853131,15.267761 40.540519,10.085642 38.225966,5.3904595 38.100324,5.1997821 37.878597,5.0560634 37.640856,5.1003873 Z m 0.525938,11.8751657 c 0.841342,4.226753 -0.293565,8.723053 -2.760444,12.237653 -3.277079,-3.736753 -6.494106,-7.526665 -9.656797,-11.35585 4.074873,-0.432813 8.315945,-0.644555 12.417241,-0.881803 z"/>`],
    Naramon: [50, `<path d="m 10.242086,35.426443 c 0,0 -2.7932962,-7.44879 -6.8901312,-15.642458 l 20.6703922,-0.558659 15.828677,-0.18622 0.744879,-5.027933 3.165736,7.63501 3.351955,6.89013 -22.346368,0.186219 -12.849162,-0.186219 z"/>`],
    Zenurik: [50, `<g transform="translate(2.9033123,12.232624)"><path d="M -0.29103557,0.1444304 C 1.5711614,5.451692 6.9715343,9.8278559 6.9715343,9.8278559 12.092577,3.8688249 30.621441,6.7552299 30.621441,6.7552299 c 0,0 -6.517691,-8.7523273 -30.91247657,-6.6107995 z"/><path d="m 11.440807,14.297129 c 1.955307,4.841713 7.91434,9.869646 7.91434,9.869646 8.752327,-6.517691 24.487895,-2.048417 24.487895,-2.048417 0,0 -9.217877,-10.800743 -32.402235,-7.821229 z"/></g>`],
    Unairu: [50, `<path d="m 45.24285,24.981603 c -23.070858,-2.696593 -31.010828,0.299621 -31.010828,0.299621 -3.895079,1.947541 -1.94754,13.632779 -1.94754,13.632779 0.125247,4.420632 -3.3480364,1.041886 -3.5954584,0.299622 C 0.14981062,22.43482 12.883725,12.54731 12.883725,12.54731 18.276914,7.3039335 31.759881,7.0043121 31.759881,7.0043121 c 1.198486,2.3969718 -1.498107,4.9437549 -1.498107,4.9437549 -9.438078,4.044891 -5.393187,6.741484 -5.393187,6.741484 16.179561,3.295838 20.374263,6.292052 20.374263,6.292052 z"/>`],
    Penjaga: [50, `<path d="m 30.528858,39.849889 c 0,0 -7.44879,2.793296 -15.642457,6.890131 L 14.327742,26.069628 14.141522,10.240951 9.1135894,9.4960727 l 7.6350086,-3.165736 6.89013,-3.351955 0.186219,22.3463673 -0.186219,12.849162 z"/><path d="m 30.167597,31.564245 0,-0.558659 0.18622,-10.893855 11.080074,-4.748603 0.27933,11.824953 z"/>`],
    Umbra: [52, `<path d="M47.9,1.2c-5.2,1.9-9.3,6.9-9.3,6.9l0,0c2.1,2.2,3.4,5,3.4,8c0,5.9-4.9,10.9-11.5,12.5c0,0,0,0,0,0l0,0C27.6,26.1,27.9,18,27.9,18c0-1.5-0.7-3.1-1.9-3.1s-1.9,1.6-1.9,3.1c0,0,0.3,8.2-2.6,10.7C14.9,27,10,22.1,10,16.1c0-3,1.3-5.8,3.4-8c0,0-4.5-5.2-9.4-7C8.6,5.5,7.4,10,6.9,12s-1.7,5-1.3,8.2c0,0,0,0,0-0.1c0,0,0,0,0,0.1c0,7.2,5.7,13.4,13.7,15.6c0,0.7,0,1.5,0,2.4c0,2.1,0.9,3.7,2.2,4.7v3.3c0,2.5,2,4.6,4.4,4.6s4.4-2.1,4.4-4.6v-3.3c1.4-1,2.2-2.6,2.2-4.7c0-0.9,0-1.7,0-2.4c8-2.2,13.7-8.4,13.7-15.6c0.4-3.2-0.8-6.3-1.3-8.2S43.4,5.5,47.9,1.2z M28.4,45.2c0,1.6-1.1,3-2.4,3s-2.4-1.3-2.4-3v-5.9c0-1.6,1.1-3,2.4-3s2.4,1.3,2.4,3V45.2z"/>`],
    Universal: [52, `<path d="M33.9,14.8c5.4,6.2,2.6,29.5-24.8,36C35.8,55,49.6,36.6,47.4,22.2C45.7,18.4,37.9,14.8,33.9,14.8z"/><path d="M18.2,37.3c-5.4-6.2-2.6-29.5,24.8-36C16.3-2.9,2.5,15.5,4.7,29.9C6.4,33.7,14.2,37.3,18.2,37.3z"/>`],
  };
  const polIcon = (p, cls = "polico") => POL_SVG[p] ? `<svg class="${cls}" viewBox="0 0 ${POL_SVG[p][0]} ${POL_SVG[p][0]}" aria-hidden="true">${POL_SVG[p][1]}</svg>` : "";
  const MOD_PAGE = 60;
  // Kern-Mods: Claudes Auswahl der Mods, die fast jeder Build braucht (passend zu Ember/Banshee/Nekros, Ignis Wraith, Amprex).
  const KERN_MODS = new Set(("Vitality,Redirection,Steel Fiber,Intensify,Continuity,Streamline,Stretch,Flow,Primed Flow,Primed Continuity," +
    "Blind Rage,Transient Fortitude,Narrow Minded,Overextended,Fleeting Expertise,Augur Secrets,Umbral Intensify,Umbral Vitality,Umbral Fiber," +
    "Adaptation,Rolling Guard,Quick Thinking,Corrosive Projection,Despoil,Serration,Split Chamber,Point Strike,Vital Sense,Heavy Caliber,Hellfire," +
    "Cryo Rounds,Infected Clip,Stormbringer,High Voltage,Malignant Force,Rime Rounds,Thermite Rounds,Galvanized Chamber,Galvanized Aptitude," +
    "Vigilante Armaments,Critical Delay,Hammer Shot,Hornet Strike,Barrel Diffusion,Lethal Torrent,Pistol Gambit,Target Cracker,Heated Charge," +
    "Deep Freeze,Pathogen Rounds,Convulsion,Galvanized Diffusion,Galvanized Crosshairs,Pressure Point,Primed Pressure Point,Organ Shatter," +
    "Blood Rush,Weeping Wounds,Condition Overload,Primed Reach,Fever Strike,Molten Impact,North Wind,Shocking Touch,Berserker Fury," +
    "Gladiator Might,Drifting Contact,Point Blank,Hell's Chamber,Blaze,Ravage,Galvanized Hell,Galvanized Savvy,Primed Animal Instinct").split(","));
  Object.assign(state, { mods: null, modSearch: "", modKind: "Alle", modOwn: "all", modKern: false, modRarity: "", modExtra: "", modSort: "name", modShown: MOD_PAGE, modSheet: null });

  function loadMods() {
    if (state.mods || state.modsLoading) return;
    state.modsLoading = true;
    fetch(`data/mods.json?v=${window.WFH_V}`).then((r) => r.json()).then((d) => { state.mods = d.mods; modIndex = null; render(); })
      .catch(() => { state.modsLoading = false; const el = $("#mods-list"); if (el) el.innerHTML = `<div class="empty">Mod-Daten konnten nicht geladen werden.</div>`; });
  }
  // Bestand je Mod: { Rang: Anzahl }, z. B. { "0": 2, "10": 1 } = zwei unaufgewertete und eine maximierte Kopie.
  // Ältere Stände (nur Anzahl, modsMax) werden beim ersten Zugriff umgerechnet.
  function copies(id) {
    const all = (state.parts.mods ||= {});
    let c = all[id];
    if (typeof c === "number") {
      // Inventur (PC) liefert die Ränge je Kopie in modRanks {Rang: Anzahl}, "?" = nicht lesbar -> Rang 0
      const rk = state.parts.modRanks?.[id], top = modById(id)?.max;
      const sum = rk ? Object.values(rk).reduce((a, b) => a + (Number(b) || 0), 0) : 0;
      if (rk && sum === c && top != null) {
        c = {};
        for (const [r, n] of Object.entries(rk)) { const k = r === "?" ? 0 : Math.min(top, Number(r) || 0); if (n > 0) c[k] = (c[k] || 0) + n; }
        all[id] = c;
      } else {
        c = all[id] = c > 0 ? { 0: c } : {};
        const mx = state.parts.modsMax?.[id] && top;
        if (mx) { if (c[0] > 1) c[0]--; else delete c[0]; c[mx] = (c[mx] || 0) + 1; }
      }
      if (state.parts.modsMax) delete state.parts.modsMax[id];
    }
    return c || {};
  }
  let modIndex = null;
  const modById = (id) => { if (!modIndex && state.mods) modIndex = Object.fromEntries(state.mods.map((m) => [m.id, m])); return modIndex?.[id]; };
  const modCount = (id) => Object.values(copies(id)).reduce((a, b) => a + b, 0);
  const modTop = (id) => Math.max(-1, ...Object.entries(copies(id)).filter(([, n]) => n > 0).map(([r]) => Number(r)));
  const modMaxed = (id) => { const m = modById(id); return !!m && (copies(id)[m.max] || 0) > 0; };
  function addCopy(id, rank, delta) {
    const c = { ...copies(id) };
    c[rank] = Math.max(0, Math.min(99, (c[rank] || 0) + delta));
    if (!c[rank]) delete c[rank];
    if (Object.keys(c).length) state.parts.mods[id] = c; else delete state.parts.mods[id];
    touchParts();
  }
  // Schnell-Knöpfe auf der Karte: + = neue Kopie auf Rang 0, − = niedrigste Kopie weg
  function quickMod(id, delta) {
    if (delta > 0) return addCopy(id, 0, 1);
    const ranks = Object.keys(copies(id)).map(Number).sort((a, b) => a - b);
    if (ranks.length) addCopy(id, ranks[0], -1);
  }
  function moveCopy(id, from, to) {
    const c = { ...copies(id) };
    if (!c[from]) return;
    c[from]--; if (!c[from]) delete c[from];
    c[to] = (c[to] || 0) + 1;
    state.parts.mods[id] = c;
    touchParts();
  }
  function modMatches(m, q) {
    if (!q) return true;
    return [m.de, m.n, m.c, m.set].some((s) => s && s.toLowerCase().includes(q)) || m.st.some((s) => s.toLowerCase().includes(q));
  }
  function modExtraOk(m) {
    switch (state.modExtra) {
      case "aug": return !!m.aug;
      case "prime": return !!m.prime;
      case "ex": return !!m.ex;
      case "set": return !!m.set;
      case "trade": return !m.nt;
      default: return true;
    }
  }
  function renderMods() {
    const box = $("#mods-list");
    if (!state.mods) { box.innerHTML = `<div class="empty">Lade Mods …</div>`; loadMods(); return; }
    const q = state.modSearch.trim().toLowerCase();
    const own = state.modOwn;
    const base = state.mods.filter((m) => modMatches(m, q) && (!state.modRarity || m.r === state.modRarity) && modExtraOk(m) && (!state.modKern || KERN_MODS.has(m.n))
      && (own === "all" || (own === "mine" ? modCount(m.id) > 0 : own === "missing" ? !modCount(m.id) : modCount(m.id) > 0 && !modMaxed(m.id))));
    // Art-Leiste mit Anzahl (nach den übrigen Filtern)
    const byKind = {};
    for (const m of base) byKind[m.k] = (byKind[m.k] || 0) + 1;
    $("#mod-kinds").innerHTML = ["Alle", ...MOD_KINDS].filter((k) => k === "Alle" || byKind[k] || state.modKind === k)
      .map((k) => `<button class="chip${state.modKind === k ? " on" : ""}" data-mkind="${k}">${k}<small>${k === "Alle" ? base.length : byKind[k] || 0}</small></button>`).join("");
    let list = base.filter((m) => state.modKind === "Alle" || m.k === state.modKind);
    const byName = (a, b) => a.de.localeCompare(b.de, "de");
    const sorters = {
      name: byName,
      rarity: (a, b) => RARITY_ORDER[a.r] - RARITY_ORDER[b.r] || byName(a, b),
      kind: (a, b) => MOD_KINDS.indexOf(a.k) - MOD_KINDS.indexOf(b.k) || byName(a, b),
      new: (a, b) => (b.rel || "").localeCompare(a.rel || "") || byName(a, b),
      count: (a, b) => modCount(b.id) - modCount(a.id) || byName(a, b),
    };
    list.sort(sorters[state.modSort] || byName);
    renderModSummary();
    if (!list.length) { box.innerHTML = `<div class="empty">Keine Mods für diesen Filter.</div>`; renderModSheet(); return; }
    const vis = list.slice(0, state.modShown);
    box.innerHTML = vis.map(modHtml).join("") + (list.length > vis.length ? `<button class="more" id="mods-more">${list.length - vis.length} weitere anzeigen</button>` : "");
    const el = $("#mods-sync");
    if (el) el.innerHTML = state.partsSync;
    renderModSheet();
  }
  function renderModSummary() {
    const all = state.mods;
    const have = all.filter((m) => modCount(m.id) > 0);
    const maxed = have.filter((m) => modMaxed(m.id)).length;
    const kern = all.filter((m) => KERN_MODS.has(m.n));
    const kernMissing = kern.filter((m) => !modCount(m.id));
    const firstMissing = kernMissing.slice().sort((a, b) => MOD_KINDS.indexOf(a.k) - MOD_KINDS.indexOf(b.k)).slice(0, 6);
    $("#mods-summary").innerHTML = `<a class="ofbtn ghost rvlink" href="#/riven"><span>Riven-Hilfe: perfekter Roll für jede Waffe, Riven einordnen</span><small>›</small></a>
      <div class="stats modstats">
        <div class="stat wide"><div class="k">Im Besitz</div><div class="v">${fmt(have.length)}<span class="s"> / ${fmt(all.length)} Mods</span></div><div class="bar"><i style="width:${Math.round((have.length / all.length) * 100)}%"></i></div></div>
        <div class="stat"><div class="k">Maximiert</div><div class="v">${fmt(maxed)}</div></div>
        <div class="stat"><div class="k">Kern-Mods</div><div class="v">${fmt(kern.length - kernMissing.length)}<span class="s"> / ${fmt(kern.length)}</span></div></div>
      </div>
      ${have.length ? (kernMissing.length ? `<div class="pickbox">Kern-Mods, die dir noch fehlen: ${firstMissing.map((m) => `<a href="${modHref(m.id)}" data-modtip="${escapeHtml(m.id)}">${escapeHtml(m.de)}</a>`).join(", ")}${kernMissing.length > firstMissing.length ? ` und ${kernMissing.length - firstMissing.length} weitere` : ""}
          <div class="m">Kern-Mods = Mods, die in fast jeden Build gehören (Claudes Auswahl). Filter „Kern-Mods“ zeigt alle.</div></div>` : "")
        : `<div class="m sub">Das Warframe-Profil verrät leider nicht, welche Mods du hast. Trag deinen Bestand mit + ein (im Spiel: Arsenal → Mods). Mehrere Kopien mit verschiedenen Rängen trägst du ein, wenn du die Karte antippst.</div>`}`;
  }
  const RANK_TXT = (r, m) => (r === m.max ? `Rang ${r} (max.)` : `Rang ${r}`);
  function copiesText(m) {
    const c = copies(m.id);
    const ranks = Object.keys(c).map(Number).sort((a, b) => b - a);
    if (!ranks.length) return "";
    return ranks.map((r) => `${c[r]}× ${r === m.max ? "max." : `R${r}`}`).join(" · ");
  }
  // Rang-Punkte unter der Karte wie im Spiel (leuchtend = erreicht)
  function pipsHtml(max, rank, title = "") {
    if (!max) return `<div class="mc-pips none"></div>`;
    return `<div class="mc-pips${rank >= max ? " full" : ""}"${title ? ` title="${title}"` : ""}>${Array.from({ length: max }, (_, i) => `<i class="${i < rank ? "on" : ""}"></i>`).join("")}</div>`;
  }
  // Karte aus den Original-Grafiken des Spiels (app/cards/, zusammengesetzt in app/cards.css): Hintergrund und Rahmen
  // je Seltenheit, eigene Rahmen für Galvanized und Amalgam, Set-Symbol oben, Kapazität + Polarität, Rang-Punkte im Fuß.
  // opts.rank: Rang erzwingen (Builds), opts.drain/opts.drainCls: Kapazität im Slot, opts.flags: false = keine Markierungen
  const CARD_SETS = new Set("Ashen,Augur,Boneblade,Femur,Gladiator,Hawk,Hunter,Mecha,Raptor,Spider,Strain,Synth,Tek,Umbra,Vigilante".split(","));
  const cardCls = (m) => `r-${m.r.toLowerCase()}${/^Galvanized /.test(m.n) ? " f-galv" : /^Amalgam /.test(m.n) ? " f-amal" : ""}`;
  const cardFrame = (m) => {
    const set = m.set === "Sacrifice" ? "Umbra" : m.set;
    return `<i class="mc-top"></i><i class="mc-bot"></i><i class="mc-spark"></i><i class="mc-spark r"></i>${CARD_SETS.has(set) ? `<i class="mc-set s-${set.toLowerCase()}"></i>` : ""}`;
  };
  function modCardHtml(m, big = false, opts = {}) {
    const top = opts.rank ?? modTop(m.id);
    // Werte gibt es nur für Rang 0 und max.: unaufgewertete Kopie -> Rang 0, sonst max.
    const shownSt = top === 0 && m.st0 ? m.st0 : m.st;
    const drain = opts.drain ?? (m.dr == null || m.k === "Parazon" ? "" : top > 0 ? (m.dr >= 0 ? m.dr + top : m.dr - top) : m.dr);
    const flags = opts.flags === false ? "" : `${KERN_MODS.has(m.n) ? `<span class="mflag kern">Kern</span>` : ""}${m.aug ? `<span class="mflag">Augment</span>` : m.ex ? `<span class="mflag">Exilus</span>` : ""}`;
    const stat = shownSt.join(" · ") || (m.stance ? "Haltung" : "");
    return `<div class="mcard ${cardCls(m)}${big ? " big" : ""}${top >= 0 ? " has" : ""}"><div class="mc-box">
        <div class="mc-bg"></div>
        <div class="mart">${imgHtml(m)}</div>
        <div class="mc-body"><div class="mname">${escapeHtml(m.de)}</div><div class="mstat">${elemText(stat)}</div></div>
        <div class="mtype"><span>${escapeHtml((m.c || m.k).toUpperCase())}</span></div>
        <i class="mc-side"></i><i class="mc-side r"></i>
        <span class="mdrain${opts.drainCls ? " " + opts.drainCls : ""}" title="Kapazität${top > 0 ? ` auf Rang ${top}` : ""} · Polarität ${escapeHtml(m.p || "keine")}">${drain}${polIcon(m.p)}</span>
        ${flags ? `<span class="mflags">${flags}</span>` : ""}
        ${cardFrame(m)}
        <div class="mc-foot">${pipsHtml(m.max, Math.max(0, top), top >= 0 ? `Rang ${top} von ${m.max}` : `Max. Rang ${m.max}`)}</div>
      </div></div>`;
  }
  // Eingeklappte Karte im Slot (wie ausgerüstete Mods im Arsenal): Motiv abgedunkelt, Name, Kapazität, Rang-Punkte
  function modSlotCardHtml(m, rank, drain, drainCls = "") {
    return `<div class="mslot ${cardCls(m)}"><div class="mc-box">
        <div class="mart">${imgHtml(m)}</div>
        <div class="mname"><span>${escapeHtml(m.de)}</span></div>
        <span class="mdrain${drainCls ? " " + drainCls : ""}">${drain}${polIcon(m.p)}</span>
        ${cardFrame(m)}
        <div class="mc-foot">${pipsHtml(m.max, rank)}</div>
      </div></div>`;
  }
  function modHtml(m) {
    const c = modCount(m.id);
    return `<div class="mcell${c ? " has" : ""}${KERN_MODS.has(m.n) ? " kern" : ""}" data-mod="${escapeHtml(m.id)}">
      ${modCardHtml(m)}
      <div class="mown">
        <button class="qb" data-mq="-1" aria-label="Kopie entfernen"${c ? "" : " disabled"}>−</button>
        <span class="mcopies">${c ? escapeHtml(copiesText(m)) : `<span class="muted">nicht da</span>`}</span>
        <button class="qb" data-mq="1" aria-label="Kopie auf Rang 0 hinzufügen">+</button>
      </div>
    </div>`;
  }
  // Detail-Ansicht: große Karte, Kopien je Rang, Werte, Fundorte
  function renderModSheet() {
    let el = $("#mod-sheet");
    const m = state.modSheet && modById(state.modSheet);
    if (!m) { if (el) el.remove(); document.body.classList.remove("sheet-open"); return; }
    if (!el) { el = document.createElement("div"); el.id = "mod-sheet"; el.className = "sheet"; document.body.appendChild(el); }
    document.body.classList.add("sheet-open");
    const c = copies(m.id);
    const ranks = Object.keys(c).map(Number).sort((a, b) => b - a);
    const src = m.src?.length ? m.src : [{ text: "Kein Drop in den Tabellen: meist Quest-, Event- oder Händler-Belohnung, siehe Wiki" }];
    const rankOpts = Array.from({ length: (m.max || 0) + 1 }, (_, r) => `<option value="${r}"${r === (state.modAddRank ?? 0) ? " selected" : ""}>${RANK_TXT(r, m)}</option>`).join("");
    el.innerHTML = `<div class="sheet-bg" data-close="1"></div>
      <div class="sheet-panel" role="dialog" aria-label="${escapeHtml(m.de)}">
        <button class="sheet-x" data-close="1" aria-label="Schließen">✕</button>
        <div class="sheet-grid">
          <div>${modCardHtml(m, true)}
            <div class="m center">${escapeHtml(m.n)} · ${MOD_RARITY[m.r] || m.r} · ${escapeHtml(m.k)}${KERN_MODS.has(m.n) ? ` · <b class="kerntxt">Kern-Mod</b>` : ""}</div>
            <a class="btn ghost block" data-close="1" href="${modHref(m.id)}">Mod-Seite mit allen Fundorten →</a></div>
          <div>
            <div class="h3">Deine Kopien</div>
            ${ranks.length ? `<div class="copies">${ranks.map((r) => `<div class="copyrow">
                <span class="cr">${RANK_TXT(r, m)}</span>
                <div class="stepper small"><button data-cstep="-1" data-rank="${r}" aria-label="weniger">−</button><span>${c[r]}</span><button data-cstep="1" data-rank="${r}" aria-label="mehr">+</button></div>
                ${r < m.max ? `<button class="mini" data-cmax="${r}" title="Eine Kopie auf max. Rang setzen">↑ max.</button>` : `<span class="okmark">✓</span>`}</div>`).join("")}</div>`
              : `<div class="m">Noch keine Kopie eingetragen.</div>`}
            <div class="addcopy"><select id="add-rank" aria-label="Rang der neuen Kopie">${rankOpts}</select><button class="btn" data-cadd="1">+ Kopie</button></div>
            <div class="h3">Werte</div>
            ${m.st0 ? `<div class="m">Rang 0: ${elemText(m.st0.join(" · "))}</div>` : ""}
            <div class="m">Rang ${m.max}: ${elemText(m.st.join(" · ") || "–")}</div>
            <div class="h3">Wo bekommen</div>
            <ul class="srclist">${src.map((o, i) => `<li class="${i ? "alt" : "best"}">${linkify(o.text)}${o.tip ? `<span class="tip">Tipp: ${escapeHtml(o.tip)}</span>` : ""}</li>`).join("")}</ul>
            ${m.ns > src.length ? `<div class="m">Insgesamt ${m.ns} Quellen, hier die ergiebigsten.</div>` : ""}
            <div class="m">${m.nt ? "Nicht handelbar · " : "Handelbar · "}Polarität ${polIcon(m.p, "polico inl")} ${escapeHtml(m.p || "keine")}${m.k === "Parazon" ? "" : ` · Kapazität ${m.dr ?? "?"} auf Rang 0`}${m.w ? ` · <a href="${escapeHtml(m.w)}" target="_blank" rel="noopener">Wiki</a>` : ""}</div>
          </div>
        </div>
      </div>`;
  }


  // ---------- Verkaufen statt horten: überzählige Prime-Teile und Mods mit Platin-Preisen ----------
  // Nur Anzeige. Gehandelt wird von Hand im Spiel bzw. auf warframe.market, die App kauft und verkauft nie selbst.
  Object.assign(state, { sellKind: "all", sellSort: "plat", sellStatus: "", sellShown: 40 });
  const marketUrl = (slug) => `https://warframe.market/items/${slug}`;
  const priceEntry = (slug) => (slug ? prices().p[slug] || null : null);
  function sellRows() {
    const statusMap = itemStatusMap();
    const rows = [], spareBy = {};
    for (const i of state.items) {
      const st = statusMap[i.id];
      for (const p of partsOf(i)) {
        const c = partCount(i.id, p);
        if (!c) continue;
        const need = partNeed(st, i.id, p);
        const spare = c - need;
        if (spare <= 0) continue;
        (spareBy[i.id] ||= {})[p.part] = spare;
        rows.push({ kind: "part", i, p, name: `${i.de || i.name} ${partDe(p)}`, img: i, href: partHref(i.id, p.part), spare, d: ducats(i, p),
          slug: i.prime ? slugOf(marketName(i, p)) : null, trade: !!i.prime,
          why: need ? `${c} da, ${need} brauchst du noch` : st.status === "done" ? `${c} da · Item schon gemeistert` : st.status === "missing" ? `${c} da · Bauteil ist schon in der Schmiede` : st.status === "forge" ? `${c} da · Item ist schon in der Schmiede` : `${c} da · Item schon gebaut` });
      }
    }
    // Komplette Sets aus überzähligen Teilen: bringen oft mehr als die Teile einzeln
    const sets = [];
    for (const [id, sp] of Object.entries(spareBy)) {
      const i = byId()[id];
      if (!i?.prime) continue;
      const ps = partsOf(i);
      const n = Math.min(...ps.map((p) => Math.floor((sp[p.part] || 0) / (p.count || 1))));
      if (n > 0 && ps.length > 1) sets.push({ kind: "set", i, name: `${i.name} Set`, img: i, href: itemHref(i.id), spare: n, slug: `${slugOf(i.name)}_set`, trade: true, d: null,
        parts: ps.map((p) => ({ slug: slugOf(marketName(i, p)), c: p.count || 1 })), why: `alle ${ps.length} Teile doppelt` });
    }
    for (const m of state.mods || []) {
      const c = modCount(m.id);
      if (c < 2) continue;
      rows.push({ kind: "mod", m, name: m.de, img: m, href: modHref(m.id), spare: c - 1, d: null, slug: m.nt ? null : slugOf(m.n), trade: !m.nt,
        why: `${c} da, 1 behalten${modMaxed(m.id) ? " (die maximierte)" : ""}${m.nt ? " · nicht handelbar, in Endo umwandeln" : ""}` });
    }
    return { rows, sets };
  }
  // Faustregel: lohnt der Verkauf an Spieler, oder lieber Dukaten bzw. Endo?
  function sellVerdict(r) {
    const pr = priceEntry(r.slug);
    if (!r.trade) return r.d ? ["v-duc", "Dukaten", 0] : ["v-low", r.kind === "mod" ? "Endo" : "Credits", 0];
    if (pr?.sell == null) return r.d ? ["v-duc", "Dukaten?", 0] : ["", "Preis fehlt", 0];
    const p = pr.sell;
    if (r.d && p * 10 < r.d) return ["v-duc", "Dukaten", 0];
    if (p >= 8) return ["v-sell", "verkaufen", p];
    if (p >= 4) return ["v-think", "lohnt etwas", p];
    return r.d ? ["v-duc", "Dukaten", 0] : ["v-low", r.kind === "mod" ? "Endo" : "lohnt kaum", 0];
  }
  function sellSummary() {
    const { rows, sets } = sellRows();
    let plat = 0, duc = 0, n = 0;
    for (const r of rows) {
      const [cls, , p] = sellVerdict(r);
      n += r.spare;
      if (p) plat += p * r.spare;
      else if (cls === "v-duc" && r.d) duc += r.d * r.spare;
    }
    return { rows, sets, plat, duc, n };
  }
  async function loadSellPrices(all) {
    const { rows, sets } = sellRows();
    const want = [...new Set([...rows.filter((r) => r.slug).map((r) => r.slug), ...sets.flatMap((s) => [s.slug, ...s.parts.map((x) => x.slug)])])];
    const cur = prices().p;
    const slugs = all ? want : want.filter((s) => !(s in cur));
    if (!slugs.length) { state.sellStatus = "Alle Preise sind schon da. „Alle aktualisieren“ holt sie neu."; return renderSell(); }
    if (!(await bridgeAvailable())) { state.sellStatus = PC_APP ? "Das PC-Programm antwortet nicht. Rechtsklick auf das Symbol → Neu laden." : "Preise holt die App nur am PC mit der Chrome-Erweiterung. Das iPhone zeigt danach den gespeicherten Stand."; return renderSell(); }
    const CHUNK = 100;
    for (let k = 0; k < slugs.length; k += CHUNK) {
      const part = slugs.slice(k, k + CHUNK);
      state.sellStatus = `Frage warframe.market ab … ${Math.min(k + part.length, slugs.length)} von ${slugs.length} (dauert ca. ${Math.ceil(((slugs.length - k) * 0.45) / 60)} Min.)`;
      renderSell();
      const requestId = String(Math.random());
      const res = await new Promise((resolve) => {
        const onMsg = (e) => { const d = e.data; if (e.source === window && d?.source === "wfh-ext" && d.type === "prices" && d.requestId === requestId) { window.removeEventListener("message", onMsg); resolve(d); } };
        window.addEventListener("message", onMsg);
        setTimeout(() => { window.removeEventListener("message", onMsg); resolve({ ok: false, error: "Keine Antwort von der Erweiterung." }); }, 150000);
        window.postMessage({ source: "wfh-page", type: "marketPrices", requestId, slugs: part }, location.origin);
      });
      if (!res.ok) { state.sellStatus = `Preise nicht geladen: ${res.error}`; return renderSell(); }
      const next = { at: res.at, p: { ...prices().p, ...res.prices } };
      localStorage.setItem(PRICE_KEY, JSON.stringify(next));
    }
    saveViaBridge("market-prices.json", prices()).catch(() => {});
    state.sellStatus = `Preise von warframe.market, ${fmtTime(prices().at)}`;
    renderSell();
  }
  function renderSell() {
    const el = $("#sell");
    if (!el) return;
    if (!state.farm || !state.relics) { el.innerHTML = `<div class="empty">Lade Teile- und Relikt-Daten …</div>`; return; }
    if (!state.mods) loadMods();
    const s = sellSummary();
    const pr = prices();
    const tradeRows = s.rows.filter((r) => r.trade);
    const missing = [...new Set(tradeRows.map((r) => r.slug))].filter((x) => !(x in pr.p)).length;
    const top = s.rows.map((r) => ({ r, v: sellVerdict(r) })).filter((x) => x.v[2]).sort((a, b) => b.v[2] * b.r.spare - a.v[2] * a.r.spare).slice(0, 5);
    const setRows = s.sets.map((x) => {
      const sp = priceEntry(x.slug)?.sell ?? null;
      const single = x.parts.every((q) => priceEntry(q.slug)?.sell != null) ? x.parts.reduce((t, q) => t + priceEntry(q.slug).sell * q.c, 0) : null;
      return { ...x, setP: sp, single };
    });
    const kind = state.sellKind;
    let list = kind === "sets" ? setRows : s.rows.filter((r) => kind === "all" || (kind === "parts" ? r.kind === "part" : r.kind === "mod"));
    const val = (r) => (r.kind === "set" ? r.setP || 0 : sellVerdict(r)[2]) * r.spare;
    const sorters = {
      plat: (a, b) => val(b) - val(a) || (b.d || 0) * b.spare - (a.d || 0) * a.spare,
      duc: (a, b) => (b.d || 0) * b.spare - (a.d || 0) * a.spare || val(b) - val(a),
      count: (a, b) => b.spare - a.spare,
      name: (a, b) => a.name.localeCompare(b.name, "de"),
    };
    list = list.slice().sort((a, b) => (a.trade === b.trade ? 0 : a.trade ? -1 : 1) || sorters[state.sellSort](a, b) || a.name.localeCompare(b.name, "de"));
    const counts = { all: s.rows.length, parts: s.rows.filter((r) => r.kind === "part").length, mods: s.rows.filter((r) => r.kind === "mod").length, sets: setRows.length };
    const row = (r) => {
      if (r.kind === "set") {
        const better = r.setP != null && r.single != null ? (r.setP >= r.single ? `als Set ${r.setP - r.single >= 0 ? `+${r.setP - r.single}` : r.setP - r.single} Pl. besser` : `einzeln ${r.single - r.setP} Pl. besser`) : "";
        return `<div class="item sellrow">${imgHtml(r.img)}<div><a class="n" href="${r.href}">${escapeHtml(r.name)}</a><div class="m">${escapeHtml(r.why)}${r.single != null ? ` · einzeln zusammen ${r.single} Pl.` : ""}</div>${better ? `<div class="m"><span class="vchip ${r.setP >= r.single ? "v-sell" : "v-think"}">${escapeHtml(better)}</span></div>` : ""}</div>
          <div class="pts">${r.spare > 1 ? `<small>${r.spare}×</small>` : ""}<b class="plat">${r.setP != null ? `${r.setP} Pl.` : "–"}</b><a class="mkt" href="${marketUrl(r.slug)}" target="_blank" rel="noopener">Markt ↗</a></div></div>`;
      }
      const [cls, txt, p] = sellVerdict(r);
      const e = priceEntry(r.slug);
      const priceTxt = e?.sell != null ? `${e.sell} Pl.` : r.trade ? "–" : "";
      return `<div class="item sellrow ${cls}">${imgHtml(r.img)}<div><a class="n" href="${r.href}">${escapeHtml(r.name)}</a>${r.kind === "mod" ? ` <span class="tag">Mod</span>` : ""}<div class="m">${escapeHtml(r.why)}</div>
          <div class="m"><span class="vchip ${cls}">${escapeHtml(txt)}</span>${r.d ? ` <span class="duc">${r.d} Dukaten</span>` : ""}${e?.buy != null ? ` <span class="muted">· Kaufgesuch bis ${e.buy} Pl.</span>` : ""}</div></div>
        <div class="pts"><small>${r.spare}×</small><b class="${p ? "plat" : "muted"}">${priceTxt}</b>${p && r.spare > 1 ? `<small>= ${p * r.spare} Pl.</small>` : ""}${r.slug ? `<a class="mkt" href="${marketUrl(r.slug)}" target="_blank" rel="noopener">Markt ↗</a>` : ""}</div></div>`;
    };
    const vis = list.slice(0, state.sellShown);
    el.innerHTML = `<div class="hero"><div class="kicker">Platin statt Staub</div><h1 class="ptitle">Verkaufen statt horten</h1>
        <div class="m sub">Was du doppelt hast oder nicht mehr brauchst, mit Preisen von warframe.market. Die App zeigt nur an, verkaufen tust du selbst.</div></div>
      <section class="stats sellstats">
        <div class="stat wide gold"><div class="k">Lohnt zu verkaufen</div><div class="v">≈ ${fmt(s.plat)}<span class="s"> Platin</span></div></div>
        <div class="stat"><div class="k">Für den Dukaten-Kiosk</div><div class="v">${fmt(s.duc)}<span class="s"> Dukaten</span></div></div>
        <div class="stat"><div class="k">Überzählig</div><div class="v">${fmt(s.n)}<span class="s"> Stück</span></div></div>
      </section>
      <div class="pricebar"><button class="mini" data-sellload="missing">${pr.at ? (missing ? `${missing} fehlende Preise holen` : "Fehlende Preise holen") : "Platin-Preise holen"}</button>${pr.at ? `<button class="mini ghost" data-sellload="all">Alle aktualisieren</button>` : ""}
        <span class="m">${escapeHtml(state.sellStatus || (pr.at ? `Stand ${fmtTime(pr.at)} · günstigstes Verkaufsangebot (PC)` : (PC_APP ? "Holt das PC-Programm von warframe.market; das iPhone zeigt danach den gespeicherten Stand." : "Nur am PC mit der Erweiterung; das iPhone zeigt danach den gespeicherten Stand.")))}</span></div>
      ${top.length ? `<div class="pickbox"><b>Zuerst verkaufen</b><div class="linkrow small">${top.map((x) => `<a class="pill ready" href="${marketUrl(x.r.slug)}" target="_blank" rel="noopener">${escapeHtml(x.r.name)}<small>${x.r.spare > 1 ? `${x.r.spare}× ` : ""}${x.v[2]} Pl.</small></a>`).join("")}</div>
        <div class="m">Faustregel: ab 8 Platin lohnt das Einstellen auf warframe.market, unter 1 Platin je 10 Dukaten lieber zum Dukaten-Kiosk im Relais (für Baro Ki'Teer). Doppelte Mods unter 4 Platin in Endo umwandeln.</div></div>` : ""}
      <div class="seg seg4" id="sell-kind">${[["all", "Alles"], ["parts", "Teile"], ["mods", "Mods"], ["sets", "Sets"]].map(([k, t]) => `<button data-sellkind="${k}" class="${kind === k ? "on" : ""}">${t}<small>${counts[k]}</small></button>`).join("")}</div>
      <div class="toolrow one"><select id="sell-sort" aria-label="Sortierung">${[["plat", "Meiste Platin"], ["duc", "Meiste Dukaten"], ["count", "Meiste Stück"], ["name", "Name"]].map(([k, t]) => `<option value="${k}"${state.sellSort === k ? " selected" : ""}>${t}</option>`).join("")}</select></div>
      <section class="list">${vis.map(row).join("") || `<div class="empty">${kind === "sets" ? "Kein komplettes Set doppelt." : s.rows.length ? "Nichts in dieser Auswahl." : "Nichts überzählig. Trag unter „Teile“ und „Mods“ auch doppelte Stücke ein, dann siehst du hier, was Platin bringt."}</div>`}
        ${list.length > vis.length ? `<button class="more" data-sellmore>${list.length - vis.length} weitere anzeigen</button>` : ""}</section>
      ${!state.mods ? `<div class="m">Lade Mods …</div>` : ""}`;
  }

  // ---------- Fokus und Intrinsics: app/focus.js ----------
  let focusApi = null;
  const F = () => focusApi ||= window.WFH_FOCUS({ state, escapeHtml, fmt, touchParts, sellSummary, linkify });
  const renderFocus = () => F().render();
  const intrinsicsInfo = () => F().intrinsicsInfo();
  const progressCardHtml = () => F().progressCardHtml();
  const cycleFocus = (...a) => F().cycleFocus(...a);

  // ---------- Live für dich + Benachrichtigungen: app/live.js (Logik in app/worldwatch.js) ----------
  // Verlauf, Wellen-Rückblick, Wiedereinstieg, Pech-Zähler: app/history.js
  let historyApi = null;
  const H = () => historyApi ||= window.WFH_HISTORY({ state, esc: escapeHtml, fmt, render, touchParts, itemStatusMap, partsOf, partRelics, missionIdx, linkify, itemHref, imgHtml, byId });
  // Neuerungen seit der Pause, Fristen und Tipps: app/neues.js
  let neuesApi = null;
  const NE = () => neuesApi ||= window.WFH_NEUES({ state, esc: escapeHtml, render, touchParts, itemStatusMap, partsOf, linkify, itemHref, imgHtml });
  window.WFHWissen?.register({ path: "tipps", title: "Alle Tipps", sub: "Mechaniken in zwei, drei Sätzen", keys: "tipp des tages", page: () => NE().tipsPage() });
  // MR-Weg, Markierungen/Notizen, Finden, Syndikate: app/extras.js
  let extrasApi = null;
  const X = () => extrasApi ||= window.WFH_EXTRAS({ state, esc: escapeHtml, fmt, render, touchParts, itemStatusMap, partProgress, partDe, buildCheck, buildLack, foundryList, itemHref, imgHtml,
    historyDays: () => H().allDays(), vaultOf: (i) => D().itemVault(i) });
  // Sternenkarte, Kalender, Relikt-Runde: app/chart.js
  let chartApi = null;
  const C = () => chartApi ||= window.WFH_CHART({ state, esc: escapeHtml, fmt, render, missionHref, arbys: () => L().arbys(), loadArbys: () => L().loadArbys() });
  // Ressourcen-Seiten (#/res/<Name>, #/ressourcen): app/resources.js
  let resApi = null;
  const R = () => resApi ||= window.WFH_RES({ state, esc: escapeHtml, fmt, render, linkify, itemStatusMap, builtCount, partDe, partProgress, startedCount, foundry: FY(), missionHref, nodeTypeDe, itemHref,
    loadMods, resCount, resKnown, resStepper, imgHtml, elemHtml, factions: FACTIONS });
  const resLink = (n, de) => (window.WFH_RES ? R().link(n, de) : escapeHtml(de));
  // „Was soll ich bauen?“: app/forge.js
  let forgeApi = null;
  const FG = () => forgeApi ||= window.WFH_FORGE({ state, esc: escapeHtml, fmt, render, linkify, itemStatusMap, partsOf, partProgress, partHas, startedCount, partDe, buildCheck, craftNeeds, foundry: FY(),
    resCount, resKnown, foundryList, byId, itemHref, partHref, imgHtml, resLink, resWhereHtml });
  // Themenseiten (Mechaniken, Arkana …): app/wissen.js, Seiten melden sich dort selbst an
  let wissenApi = null;
  const W = () => wissenApi ||= { state, esc: escapeHtml, fmt, render, touchParts, rich: richText, linkify, loadMods, modById, modCount, imgHtml, itemHref, partHref, missionHref, modHref, relicHref, nodeTypeDe, itemStatusMap,
    byId, partDe, partHas, partsOf, resLink, elChip, modTop, modSlotCardHtml, factions: FACTIONS, load: WFHWissen.makeLoad(render) };
  let liveApi = null, cockpitApi = null;
  const K = () => cockpitApi ||= window.WFH_COCKPIT({ state, esc: escapeHtml, fmt, gloss: glossCell, byId, foundryList, foundry: FY(), itemHref, partHref, relicHref, missionHref, nodeTypeDe,
    planData, partDe, partLeftDe, imgHtml, itemStatusMap, relicWorth, modHref, L, D, G });
  const L = () => liveApi ||= window.WFH_LIVE({ state, esc: escapeHtml, fmt, render, gloss: glossCell, linkify, itemStatusMap, partsOf, partHas, partProgress, partDe,
    planData, buildCheck, buildLack, craftNeeds, resCount, foundryList, foundry: FY(), byId, relicWorth, itemHref, partHref, relicHref, missionHref, nodeTypeDe, linkItem, imgHtml,
    worldHtml, fmtWhen, modById, modCount, loadWorld, isGone, partLeftDe, modHref });

  // ---------- Navigation (Adresse #/bereich oder #/i/<id>, #/p/<id|teil>, #/r/<relikt>) ----------
  const TAB_TITLES = { plan: "Plan", today: "Heute", mastery: "Mastery", parts: "Teile", relics: "Relikte", mods: "Mods", builds: "Builds", more: "Mehr", sell: "Verkaufen", fokus: "Fokus & Intrinsics", goals: "Ziele", missions: "Missionen", resall: "Ressourcen", inv: "Inventur", sync: "Speichern & Geräte", pc: "PC-Programm", riven: "Riven-Hilfe", live: "Live für dich", push: "Benachrichtigungen", history: "Verlauf", return: "Seit du weg warst", mr: "Weg zum nächsten MR", find: "Finden", syn: "Syndikate", star: "Sternenkarte", cal: "Kalender", forge: "Was soll ich bauen?", cockpit: "Cockpit" };
  const VIEWS = ["plan", "mastery", "parts", "relics", "mods", "builds", "sell", "fokus"];
  function route() {
    const h = decodeURIComponent(location.hash.replace(/^#\/?/, ""));
    const [path, query] = h.split("?");
    const m = path.match(/^(i|p|r|b|bi|riven|m|mod|res)\/(.+)$/);
    const prev = state.page ? "page" : state.view;
    const back = enterVisit();
    state.lastGot = null;
    if (state.modSheet) { state.modSheet = null; renderModSheet(); }
    state.scroll[prev] = leftAt;
    if (m) { state.page = { kind: m[1], arg: m[2] }; }
    else if (path === "inventur") { state.page = { kind: "inv" }; }
    else if (path === "missionen") { state.page = { kind: "missions" }; }
    else if (path === "ressourcen") { state.page = { kind: "resall" }; }
    else if (path === "riven") { state.page = { kind: "riven", arg: "" }; }
    else if (path === "heute") { state.page = { kind: "today" }; loadWorld(); }
    else if (path === "ziele") { state.page = { kind: "goals" }; }
    else if (path === "wiki" || !path) { state.page = { kind: "wiki" }; loadMods(); }
    else if (path === "mehr") { state.page = { kind: "more" }; }
    else if (path === "live") { state.page = { kind: "live" }; loadWorld(); }
    else if (path === "cockpit") { state.page = { kind: "cockpit" }; loadWorld(); }
    else if (path === "benachrichtigungen") { state.page = { kind: "push" }; }
    else if (path === "verlauf") { state.page = { kind: "history" }; }
    else if (path === "wiedereinstieg") { state.page = { kind: "return" }; }
    else if (path === "mr") { state.page = { kind: "mr" }; }
    else if (path === "finden") { state.page = { kind: "find" }; }
    else if (path === "syndikate") { state.page = { kind: "syn" }; }
    else if (path === "sternenkarte") { state.page = { kind: "star" }; }
    else if (path === "bauen") { state.page = { kind: "forge" }; }
    else if (path === "kalender") { state.page = { kind: "cal" }; loadWorld(); }
    else if (path === "speichern") { state.page = { kind: "sync" }; refreshSyncInfo(); }
    else if (window.WFHWissen?.get(path.split("/")[0])) { state.page = { kind: "topic", path: path.split("/")[0], arg: path.split("/").slice(1).join("/") }; }
    else if ((path === "pc" || path === "pc/pruefen") && window.WFHPcView?.isPc) { state.page = { kind: "pc" }; }
    else {
      state.page = null;
      state.view = VIEWS.includes(path) ? path : "plan";
      if (state.view === "parts" && ["cleanup", "res", "buy", "chain"].includes(query)) setPartsMode(query);
      if (state.view === "mods" && query?.startsWith("q=")) {
        state.modSearch = query.slice(2); state.modKind = "Alle"; state.modOwn = "all"; state.modKern = false; state.modRarity = ""; state.modExtra = ""; state.modShown = MOD_PAGE;
        syncModControls();
      }
    }
    for (const v of VIEWS) $(`#${v}-view`).hidden = !!state.page || state.view !== v;
    $("#page-view").hidden = !state.page;
    const cur = state.page ? state.page.kind : state.view;
    window.WFHUi?.routed(N().routed(cur));
    document.body.classList.toggle("is-cockpit", cur === "cockpit");
    if (!state.page) document.title = `${TAB_TITLES[state.view] || "Plan"} · WarframeHelper`;
    render();
    window.scrollTo(0, back ? visit.y : state.page || query ? 0 : state.scroll[state.view] || 0);
    focusWiki = !back && cur === "wiki";
    if (focusWiki) enterWiki();
  }
  // PC: Cursor gleich ins Suchfeld der Wiki-Startseite, sobald sie gezeichnet ist (beim Start erst mit den Daten)
  let focusWiki = false;
  function enterWiki() { if (focusWiki && $("#wk-q")) { focusWiki = false; N().entered(); } }

  // Jeder Eintrag im Browser-Verlauf merkt sich, wie weit gescrollt war und welche Abschnitte offen waren.
  // Neue Seiten fangen oben an, „Zurück“ landet genau dort, wo man war. Rückgabe: true = Zurück oder Vor.
  let visit = null, leftAt = 0;
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  function enterVisit() {
    leftAt = window.scrollY;
    if (visit) visit.y = leftAt;
    const id = history.state?.wfh;
    const known = id && state.visits[id];
    if (known) { visit = known; return true; }
    const key = id || `${Date.now()}-${Math.random()}`;
    if (!id) history.replaceState({ ...history.state, wfh: key }, "");
    visit = state.visits[key] = { y: 0, open: {} };
    return false;
  }
  // Aufgeklapptes erkennen wir an seiner Überschrift (ohne Zahlen, die ändern sich)
  function eachDetails(fn) {
    const seen = {};
    for (const d of document.querySelectorAll("main .view:not([hidden]) details")) {
      if (d.dataset.planstep) continue; // der Plan merkt es sich dauerhaft
      const name = `${d.className}|${(d.querySelector("summary")?.textContent || "").replace(/[\d\s.,]+/g, " ").trim()}`;
      seen[name] = (seen[name] || 0) + 1;
      fn(d, `${name}|${seen[name]}`);
    }
  }
  document.addEventListener("click", (e) => {
    const d = e.target.closest?.("summary")?.parentElement;
    if (d) setTimeout(() => eachDetails((x, k) => { if (x === d && visit) visit.open[k] = d.open; }), 0);
  });
  function restoreOpen() {
    if (visit && Object.keys(visit.open).length) eachDetails((d, k) => { if (k in visit.open && d.open !== visit.open[k]) d.open = visit.open[k]; });
  }
  function setPartsMode(mode) {
    state.partsSort = mode;
    state.partsShown = 40;
    document.querySelectorAll("#parts-filter button").forEach((x) => x.classList.toggle("on", x.dataset.pf === mode));
  }
  function setRelicMode(mode) {
    state.relicMode = mode;
    document.querySelectorAll("#relic-mode button").forEach((x) => x.classList.toggle("on", x.dataset.rm === mode));
    $("#owned-view").hidden = mode !== "mine";
    $("#relic-view").hidden = mode !== "pick";
    $("#relic-farm-view").hidden = mode !== "farm";
    $("#relic-eras").hidden = mode === "pick";
  }

  // Neu gezeichnet wird sofort, wenn jemand etwas angetippt hat. Kommen nur neue Daten an (Start, Weltdaten, alle 5 Minuten),
  // wird gesammelt und einmal gezeichnet, und Getipptes in Feldern bleibt stehen.
  const USER_EVENT = /^(click|input|change|keydown|keyup|submit|pointer|mouse|hashchange|popstate|toggle)/;
  let bootWait = false, drawTimer = 0, drawFirst = 0;
  function render() {
    renderSource();
    if (window.event && USER_EVENT.test(window.event.type)) return drawNow();
    if (bootWait) return;
    clearTimeout(drawTimer);
    drawFirst ||= Date.now();
    drawTimer = setTimeout(() => keepInputs(drawNow), Math.min(120, Math.max(0, drawFirst + 400 - Date.now())));
  }
  function drawNow() {
    clearTimeout(drawTimer);
    drawFirst = 0;
    draw();
    restoreOpen();
    enterWiki();
  }
  function keepInputs(fn) {
    const typed = [...document.querySelectorAll("main .view:not([hidden]) :is(input, textarea)[id]")]
      .filter((x) => !/^(checkbox|radio|password)$/.test(x.type) && (x === document.activeElement || x.value !== x.defaultValue))
      .map((x) => ({ x, id: x.id, v: x.value, on: x === document.activeElement, a: x.selectionStart, b: x.selectionEnd }));
    const y = window.scrollY;
    fn();
    for (const o of typed) {
      const n = document.getElementById(o.id);
      if (!n || n === o.x) continue;
      if (n.value !== o.v) n.value = o.v;
      if (o.on) { n.focus({ preventScroll: true }); try { n.setSelectionRange(o.a, o.b); } catch { /* z. B. Zahlenfelder */ } }
    }
    if (window.scrollY !== y) window.scrollTo(0, y);
  }

  function draw() {
    if (state.page?.kind === "pc") return renderPage(); // PC-Zentrale braucht kein Profil
    if (!state.profile) return;
    $("#player").innerHTML = `${escapeHtml(state.profile.name)} <span class="mr">MR ${state.profile.mr}</span>`;
    renderHud();
    if (state.page) return renderPage();
    if (state.view === "plan") {
      renderPlan();
      return;
    }
    if (state.view === "mastery") {
      const all = computeAll();
      renderStats(all);
      renderGroups(all);
      renderList(all);
    }
    if (state.view === "relics") { setRelicMode(state.relicMode); if (state.relicMode === "mine") renderOwned(); else renderRelics(); }
    if (state.view === "parts") renderParts();
    if (state.view === "mods") renderMods();
    if (state.view === "builds") WFHBuilds.renderList();
    if (state.view === "sell") renderSell();
    if (state.view === "fokus") renderFocus();
  }
  function syncModControls() {
    $("#mods-search").value = state.modSearch;
    document.querySelectorAll("#mod-own button").forEach((x) => x.classList.toggle("on", x.dataset.mown === state.modOwn));
    $("#mod-kern").classList.toggle("on", state.modKern);
    $("#mod-rarity").value = state.modRarity;
    $("#mod-extra").value = state.modExtra;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  }

  // ---------- Bedienung ----------
  function bind() {
    $("#refresh").addEventListener("click", loadProfile);
    document.addEventListener("input", (e) => {
      if (e.target.id !== "inv-search") return;
      const q = e.target.value.trim().toLowerCase();
      document.querySelectorAll(".invgrp").forEach((d) => {
        let hit = 0;
        d.querySelectorAll(".invrow").forEach((r) => { const ok = !q || r.dataset.q.includes(q); r.hidden = !ok; hit += ok; });
        d.hidden = !!q && !hit;
        if (q) d.open = hit > 0;
      });
    });
    document.addEventListener("click", (e) => { if (e.target.closest("[data-worldretry]")) { e.preventDefault(); state.worldErr = false; window.WFH_WORLD_ERR = false; render(); loadWorld(); } });
    window.addEventListener("hashchange", route);
    $("#page").addEventListener("click", (e) => { if (e.target.closest("[data-news]")) { e.preventDefault(); window.WFHChangelog?.open(); return; } const b = e.target.closest("[data-sync]"); if (b) { e.preventDefault(); syncAction(b.dataset.sync); } });
    // Zurück in die App (z. B. iPhone): Änderungen der anderen Geräte holen, ungespeicherte eigene nachtragen
    let lastPull = Date.now();
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible" || Date.now() - lastPull < 60000) return;
      lastPull = Date.now(); loadParts(); loadOwned();
    });
    window.addEventListener("online", () => { syncParts(); syncOwned(); });
    $("#page").addEventListener("submit", (e) => {
      const f = e.target.closest("[data-forgeform]");
      if (!f) return;
      e.preventDefault();
      const inp = f.querySelector("[name=left]");
      const sec = FY().parseLeft(inp.value);
      if (sec == null) { inp.setCustomValidity("Zum Beispiel 2d 22h 10m oder 70h"); inp.reportValidity(); inp.setCustomValidity(""); return; }
      FY().running(f.dataset.forgeform, sec);
    });
    $("#back").addEventListener("click", () => (history.length > 1 ? history.back() : (location.hash = "#/wiki")));
    // Auf- und zugeklappte Schritte im Plan merken, sonst springen sie beim Neuzeichnen zurück
    $("#plan").addEventListener("toggle", (e) => { const k = e.target.dataset?.planstep; if (k) state.planOpen[k] = e.target.open; }, true);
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
      if (e.target.id === "more") { state.shown += PAGE_SIZE; render(); }
    });
    $("#relic-mode").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-rm]");
      if (!b) return;
      setRelicMode(b.dataset.rm);
      render();
    });
    $("#owned-search").addEventListener("input", (e) => { state.ownedSearch = e.target.value; renderOwned(); });
    $("#relic-eras").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-era]");
      if (!b) return;
      state.relicEra = b.dataset.era;
      render();
    });
    $("#owned-need").addEventListener("click", (e) => { state.ownedNeed = !state.ownedNeed; e.currentTarget.classList.toggle("on", state.ownedNeed); renderOwned(); });
    $("#owned-sort").addEventListener("change", (e) => { state.ownedSort = e.target.value; renderOwned(); });
    $("#owned-filter").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-of]");
      if (!b) return;
      state.ownedFilter = b.dataset.of;
      document.querySelectorAll("#owned-filter button").forEach((x) => x.classList.toggle("on", x === b));
      renderOwned();
    });
    $("#owned-list").addEventListener("click", (e) => {
      if (e.target.closest("a")) return;
      const row = e.target.closest("[data-owned]");
      if (!row) return;
      const name = row.dataset.owned;
      const step = e.target.closest("button[data-step]");
      if (step) { setCount(name, (state.owned.counts[name] || 0) + Number(step.dataset.step)); return; }
      if (e.target.closest(".farm")) return;
      state.ownedOpen.has(name) ? state.ownedOpen.delete(name) : state.ownedOpen.add(name);
      renderOwned();
    });
    $("#mods-search").addEventListener("input", (e) => { state.modSearch = e.target.value; state.modShown = MOD_PAGE; renderMods(); });
    $("#mod-own").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-mown]");
      if (!b) return;
      state.modOwn = b.dataset.mown; state.modShown = MOD_PAGE; syncModControls(); renderMods();
    });
    $("#mod-kinds").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-mkind]");
      if (!b) return;
      state.modKind = b.dataset.mkind; state.modShown = MOD_PAGE; renderMods();
    });
    $("#mod-kern").addEventListener("click", () => { state.modKern = !state.modKern; state.modShown = MOD_PAGE; syncModControls(); renderMods(); });
    $("#mod-rarity").addEventListener("change", (e) => { state.modRarity = e.target.value; state.modShown = MOD_PAGE; renderMods(); });
    $("#mod-extra").addEventListener("change", (e) => { state.modExtra = e.target.value; state.modShown = MOD_PAGE; renderMods(); });
    $("#mod-sort").addEventListener("change", (e) => { state.modSort = e.target.value; renderMods(); });
    $("#mods-list").addEventListener("click", (e) => {
      if (e.target.id === "mods-more") { state.modShown += MOD_PAGE; renderMods(); return; }
      const cell = e.target.closest("[data-mod]");
      if (!cell) return;
      const q = e.target.closest("button[data-mq]");
      if (q) { quickMod(cell.dataset.mod, Number(q.dataset.mq)); return; }
      state.modSheet = cell.dataset.mod; state.modAddRank = 0;
      renderModSheet();
    });
    document.addEventListener("click", (e) => {
      const sheet = e.target.closest("#mod-sheet");
      if (!sheet) return;
      const id = state.modSheet;
      if (e.target.closest("[data-close]")) { state.modSheet = null; renderModSheet(); return; }
      const cs = e.target.closest("button[data-cstep]");
      if (cs) { addCopy(id, Number(cs.dataset.rank), Number(cs.dataset.cstep)); return; }
      const cm = e.target.closest("button[data-cmax]");
      if (cm) { moveCopy(id, Number(cm.dataset.cmax), modById(id).max); return; }
      if (e.target.closest("button[data-cadd]")) { const r = Number($("#add-rank").value) || 0; state.modAddRank = r; addCopy(id, r, 1); }
    });
    document.addEventListener("click", (e) => {
      const b = e.target.closest("[data-modsheet]");
      if (b) { state.modSheet = b.dataset.modsheet; state.modAddRank = 0; renderModSheet(); }
    });
    document.addEventListener("input", (e) => { if (e.target.id === "res-search") R().search(e.target.value); });
    document.addEventListener("input", (e) => {
      if (e.target.id !== "mission-search") return;
      state.missionQuery = e.target.value;
      const g = $("#mission-groups");
      if (g) g.innerHTML = missionGroupsHtml();
    });
    bindModTips();
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && state.modSheet) { state.modSheet = null; renderModSheet(); } });
    $("#parts-search").addEventListener("input", (e) => { state.partsSearch = e.target.value; state.partsShown = 40; renderParts(); });
    $("#parts-filter").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-pf]");
      if (!b) return;
      setPartsMode(b.dataset.pf);
      renderParts();
    });
    $("#parts-groups").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-pgroup]");
      if (!b) return;
      state.partsGroup = b.dataset.pgroup;
      renderParts();
    });
    $("#parts-list").addEventListener("click", (e) => {
      if (e.target.id === "parts-more") { state.partsShown = (state.partsShown || 40) + 40; renderParts(); }
    });
    // Zähler für Teile (überall: Teile-Tab, Item-, Teil-Seite, Inventur) und Relikte (Relikt-Seite, Inventur)
    document.addEventListener("click", (e) => {
      const ps = e.target.closest("button[data-pstep]");
      if (ps) {
        const key = ps.closest("[data-pkey]").dataset.pkey;
        setPart(key, keyCount(key) + Number(ps.dataset.pstep));
        return;
      }
      const rs = e.target.closest("button[data-rstep]");
      if (rs) {
        const name = rs.closest("[data-rkey]").dataset.rkey;
        setCount(name, (state.owned.counts[name] || 0) + Number(rs.dataset.rstep));
        return;
      }
      const bs = e.target.closest("button[data-bstep]");
      if (bs) { const key = bs.closest("[data-bkey]").dataset.bkey; setBp(key, (state.parts.bp?.[key] || 0) + Number(bs.dataset.bstep)); return; }
      const xs = e.target.closest("button[data-xstep]");
      if (xs) { const name = xs.closest("[data-xkey]").dataset.xkey; setRes(name, resCount(name) + Number(xs.dataset.xstep)); return; }
      const sb = e.target.closest("[data-startbuild]");
      if (sb) { FY().startItem(sb.dataset.startbuild); return; }
      const sp = e.target.closest("[data-startpart]");
      if (sp) { FY().startPart(sp.dataset.startpart); return; }
      const cb = e.target.closest("[data-collect]");
      if (cb) { FY().collect(cb.dataset.collect); return; }
      const uf = e.target.closest("[data-unforge]");
      if (uf) { FY().remove(uf.dataset.unforge); return; }
      const rb = e.target.closest("[data-remind]");
      if (rb) { FY().remind(rb.dataset.remind); return; }
      if (e.target.id === "load-buy-prices") { loadPrices(buyCandidates().slice(0, 150)); return; }
      const bt = e.target.closest("[data-built]");
      if (bt) { const id = bt.dataset.built; state.parts.built ||= {}; if (bt.dataset.v === "1") state.parts.built[id] = true; else delete state.parts.built[id]; touchParts(); return; }
      const rf = e.target.closest("[data-refine]");
      if (rf) { state.relicRefine = +rf.dataset.refine; render(); return; }
      const got = e.target.closest("[data-got]");
      if (got) { gotReward(got.dataset.got, got.dataset.rw); return; }
      const tk = e.target.closest("[data-taken]");
      if (tk) { gotReward(state.myRelic || tk.dataset.taken, tk.dataset.rw, tk.dataset.taken); return; }
      if (e.target.id === "load-prices") { loadPrices((state.cleanupRows || []).filter((r) => r.i.prime)); return; }
      const inv = e.target.closest("[data-inv]");
      if (inv) {
        if (inv.dataset.inv === "ics") downloadIcs();
        else { markInventur(); if (state.page?.kind === "inv") location.hash = "#/plan"; else render(); }
        return;
      }
      const b = e.target.closest("button[data-mt]");
      if (!b) return;
      b.disabled = true;
      b.textContent = "übersetze … (beim ersten Mal lädt Chrome das Sprachpaket)";
      machineTranslate(b.dataset.mt).catch((err) => { b.textContent = "Übersetzen fehlgeschlagen: " + err.message; });
    });
    document.addEventListener("change", (e) => {
      if (e.target.id === "my-relic") { state.myRelic = e.target.value; renderRelics(); return; }
      if (e.target.matches("[data-xinput]")) setRes(e.target.closest("[data-xkey]").dataset.xkey, parseInt(e.target.value.replace(/\D/g, ""), 10) || 0);
    });
    document.addEventListener("input", (e) => {
    });
    $("#sell").addEventListener("click", (e) => {
      const k = e.target.closest("[data-sellkind]");
      if (k) { state.sellKind = k.dataset.sellkind; state.sellShown = 40; renderSell(); return; }
      const l = e.target.closest("[data-sellload]");
      if (l) { l.disabled = true; loadSellPrices(l.dataset.sellload === "all"); return; }
      if (e.target.closest("[data-sellmore]")) { state.sellShown += 40; renderSell(); }
    });
    $("#sell").addEventListener("change", (e) => { if (e.target.id === "sell-sort") { state.sellSort = e.target.value; renderSell(); } });
    $("#fokus").addEventListener("click", (e) => {
      const o = e.target.closest("[data-fopen]");
      if (o) { state.focusOpen = o.dataset.fopen; renderFocus(); return; }
      const n = e.target.closest("[data-fnode]");
      if (n) { const f = F().FOCUS_SCHOOLS.find((s) => s.k === (state.focusOpen || state.profile?.focusSchool || "AP_POWER")); cycleFocus(f.n, n.dataset.fnode, !!n.dataset.fwb); }
    });
    $("#relic-input").addEventListener("input", (e) => { state.relicQuery = e.target.value; renderRelics(); });
    $("#relic-farm").addEventListener("click", (e) => {
      if (e.target.closest("a")) return;
      const row = e.target.closest("[data-relic]");
      if (!row) return;
      $("#relic-input").value = state.relicQuery = row.dataset.relic;
      setRelicMode("pick");
      renderRelics();
      window.scrollTo({ top: 0, behavior: document.documentElement.classList.contains("calm") ? "auto" : "smooth" });
    });
    document.addEventListener("visibilitychange", () => {
      // Beim Zurückkehren zur App neu laden, wenn der Stand älter als 5 Minuten ist.
      if (document.visibilityState === "visible" && state.profile && Date.now() - new Date(state.profile.fetchedAt) > 5 * 60 * 1000) loadProfile();
    });
  }

  async function init() {
    bind();
    loadMastery();
    const res = await fetch(`data/items.json?v=${window.WFH_V}`);
    loadRemotePrices();
    state.items = (await res.json()).items;
    resetIndexes();
    route();
    const cached = localStorage.getItem(CACHE_KEY);
    if (cached) state.profile = { ...JSON.parse(cached), source: "cache" };
    // Erst die eigenen Daten laden, dann einmal zeichnen. Dauert es länger (Handynetz), kommt nach einer Sekunde der erste Stand.
    bootWait = true;
    const boot = [], bootDone = () => { if (bootWait) { bootWait = false; render(); } };
    const load = (p) => { boot.push(p); return p; };
    setTimeout(bootDone, 1000);
    load(fetch(`data/farm.json?v=${window.WFH_V}`)
      .then((r) => r.json())
      .then((d) => { state.farm = d.farm; state.resWhere = d.resWhere || null; state.nodeFaction = d.nodeFaction || null; resetIndexes(); render(); })
      .catch(() => {}));
    load(fetch(`data/glossary-de.json?v=${window.WFH_V}`).then((r) => r.json()).then((d) => { state.glossary = d.terms; glossRx = null; render(); }).catch(() => {}));
    load(fetch(`data/missions.json?v=${window.WFH_V}`).then((r) => r.json()).then((d) => { state.missions = d; resetIndexes(); render(); }).catch(() => {}));
    load(fetch(`data/wiki-de.json?v=${window.WFH_V}`).then((r) => r.json()).then((d) => { state.wikiDe = d.pages; render(); }).catch(() => {}));
    load(loadParts());
    loadWorld();
    setInterval(() => { if (document.visibilityState === "visible") { render(); loadWorld(); } }, 5 * 60000);
    load(fetch(`data/relics.json?v=${window.WFH_V}`)
      .then((r) => r.json())
      .then((d) => {
        state.relics = d.relics;
        state.relicsAsOf = d.asOf || "";
        ducatMap = null;
        pcIndex = null;
        resetIndexes();
        $("#relic-names").innerHTML = Object.keys(d.relics).sort().map((n) => `<option value="${escapeHtml(n)}">`).join("");
        render();
      })
      .catch(() => {}));
    load(loadOwned());
    Promise.all(boot).then(bootDone);
    setTimeout(loadMods, 1500); // Mods für die Wiki-Suche, ohne den Start zu bremsen
    await loadProfile();
    L(); // hält die Liste für Benachrichtigungen (watch.json) aktuell
    H(); // Tages-Schnappschuss für den Verlauf
    setTimeout(() => H().snapshot(), 8000);
  }

  // ---------- Schnittstelle für das PC-Programm (Overlays im Spiel) ----------
  // Das PC-Programm liest Texte vom Relikt-Belohnungsbildschirm und fragt hier, was sie wert sind.
  const pcNorm = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss")
    .replace(/\b(blaupause|blueprint|bauplan)\b/g, " bp ").replace(/[^a-z0-9]+/g, "");
  function pcDist(a, b) {
    if (a === b) return 0;
    const m = a.length, n = b.length;
    let prev = Array.from({ length: n + 1 }, (_, j) => j);
    for (let i = 1; i <= m; i++) {
      const cur = [i];
      for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[n];
  }
  let pcIndex = null;
  function pcRewardIndex(statusMap) {
    if (pcIndex) return pcIndex;
    const seen = new Map();
    for (const r of Object.values(state.relics || {})) for (const rw of r.rw) {
      if (seen.has(rw.n)) continue;
      const de = rwName(rw, statusMap);
      const isBp = /Blueprint$/.test(rw.n);
      const keys = new Set([pcNorm(de), pcNorm(rw.n), pcNorm(isBp && !/Blueprint$/.test(de) ? `${de} Blaupause` : de)]);
      seen.set(rw.n, { rw, de, keys: [...keys].filter(Boolean) });
    }
    pcIndex = [...seen.values()];
    return pcIndex;
  }
  function pcMatch(text, statusMap) {
    const q = pcNorm(text);
    if (q.length < 4) return null;
    let best = null;
    for (const e of pcRewardIndex(statusMap)) for (const k of e.keys) {
      const d = pcDist(q, k) / Math.max(q.length, k.length);
      if (!best || d < best.d) best = { e, d };
    }
    return best && best.d <= 0.22 ? best : null;
  }
  function pcRewardInfo(rw, statusMap) {
    const v = rewardValue(rw, statusMap);
    const slug = slugOf(rw.n);
    const pr = prices().p[slug];
    return { n: rw.n, name: rwName(rw, statusMap), label: v.label, cls: v.cls, prio: v.prio, ducats: rw.d || null, plat: pr?.sell ?? null, slug };
  }
  const pcScore = (o) => o.prio <= 1 ? 100000 - o.prio * 10000 + (o.ducats || 0)
    : o.prio === 2 ? (/2x|2 x/i.test(o.n) ? 155 : 145)
    : (o.ducats || 0) * 10 + Math.min(9, (o.plat || 0) / 100);
  window.wfhPc = {
    ready: () => !!(state.relics && state.items.length),
    // Cockpit: Belohnungen per Name bewerten (gleiche Regeln wie rewardInfo), beste markiert
    rankRewards(names) {
      if (!state.relics) return null;
      const statusMap = itemStatusMap();
      const out = (names || []).map((t) => { const m = pcMatch(String(t || ""), statusMap); return m ? pcRewardInfo(m.e.rw, statusMap) : null; });
      let best = null;
      for (const o of out) if (o && (!best || pcScore(o) > pcScore(best))) best = o;
      if (best) best.best = true;
      return out;
    },
    // texts: [{t: "Akstiletto Prime Verbindung", x: 812}, ...] -> erkannte Belohnungen, beste markiert
    rewardInfo(texts) {
      if (!state.relics) return { ok: false, error: "Relikt-Daten noch nicht geladen" };
      const statusMap = itemStatusMap();
      const out = [];
      // Längere (zusammengefügte) Namen zuerst: "Caliban Prime Chassis Blaupause" schlägt "Caliban Prime" + "Chassis"
      const sorted = [...(texts || [])].sort((a, b) => b.t.length - a.t.length);
      for (const b of sorted) {
        const m = pcMatch(b.t, statusMap);
        if (!m) continue;
        const prev = out.find((o) => Math.abs(o.x - b.x) < 110);
        if (prev && (prev.d <= m.d + 0.08 || prev.t.length > b.t.length)) continue;
        if (prev) out.splice(out.indexOf(prev), 1);
        out.push({ ...pcRewardInfo(m.e.rw, statusMap), x: b.x, y: b.y, h: b.h, t: b.t, d: Math.round(m.d * 100) / 100 });
      }
      // Nicht erkannte Namen trotzdem zeigen (sonst fehlen Kacheln im Overlay, z. B. neue Primes)
      const ys = out.map((o) => o.y + o.h);
      const nameY = ys.length ? Math.max(...ys) : null;
      for (const b of texts || []) {
        if (out.some((o) => Math.abs(o.x - b.x) < 90)) continue;
        if (nameY == null ? !/:|Blaupause|Prime/.test(b.t) : Math.abs(b.y + b.h - nameY) > 30) continue;
        const prev = out.find((o) => o.unk && Math.abs(o.x - b.x) < 90);
        if (prev && prev.t.length >= b.t.length) continue;
        if (prev) out.splice(out.indexOf(prev), 1);
        out.push({ n: b.t, name: b.t, label: "nicht sicher erkannt", cls: "unk", prio: 9, ducats: null, plat: null, x: b.x, y: b.y, h: b.h, t: b.t, unk: true });
      }
      out.sort((a, b) => a.x - b.x);
      // Bestes: erst was dir fehlt (letztes Teil zuerst), sonst Dukaten (Tom verkauft kaum), Platin nur bei Gleichstand
      // Tom 17.12.: Platin nur ganz zuletzt; Forma nur, wenn sonst bloß 15-Dukaten-Teile da sind (2x Forma schlägt die auch)
      const score = pcScore;
      let best = null;
      for (const o of out) if (!o.unk && (!best || score(o) > score(best))) best = o;
      if (best) best.best = true;
      return { ok: true, items: out };
    },
    // Beim Relikt-Auswählen: deine Relikte dieser Stufe, die dir am meisten bringen
    // Kurzinfo zu Relikten (Missions-Loottabelle): Bestand, was dir daraus fehlt, bestes Teil
    relicBrief(keys) {
      if (!state.relics) return {};
      const statusMap = itemStatusMap();
      const counts = state.owned?.counts || {};
      const out = {};
      for (const k of keys || []) {
        const r = state.relics[k];
        if (!r) continue;
        const w = relicWorth(r, statusMap);
        const top = r.rw.map((rw) => pcRewardInfo(rw, statusMap)).sort((a, b) => a.prio - b.prio || (b.ducats || 0) - (a.ducats || 0))[0];
        out[k] = { count: counts[k] || 0, needs: w.items.slice(0, 2), top: top ? top.name : null, vaulted: !!r.v };
      }
      return out;
    },
    // Tipps zur gerade geladenen Mission: Gegner-Schwächen und deine besten Relikte für die Riss-Stufe
    missionTips(factionId, tier, type) {
      const f = FACTIONS[factionId] || null;
      const gear = window.WFHBuilds?.loadoutHtml ? WFHBuilds.loadoutHtml(f, type || "") : "";
      const ra = tier ? this.relicAdvice(tier, null) : null;
      return { ok: true, faction: f, elem: f ? `<b>${escapeHtml(f.n)}</b>: schwach gegen ${f.weak.map(elChip).join(" ")}${f.res ? ` · resistent gegen ${f.res.map(elChip).join(" ")}` : ""}<div class="m">${elemText(f.tip)}</div>` : "",
        relics: ra && ra.ok ? ra.best.slice(0, 3) : [], gear };
    },
    relicAdvice(tier, chosen) {
      if (!state.relics) return { ok: false, error: "Relikt-Daten noch nicht geladen" };
      const statusMap = itemStatusMap();
      const counts = state.owned?.counts || {};
      const list = Object.entries(counts).filter(([k, n]) => n > 0 && state.relics[k] && (!tier || k.startsWith(`${tier} `)))
        .map(([k, n]) => {
          const w = relicWorth(state.relics[k], statusMap);
          const top = state.relics[k].rw.map((rw) => pcRewardInfo(rw, statusMap)).sort((a, b) => a.prio - b.prio || (b.plat || 0) - (a.plat || 0))[0];
          return { key: k, count: n, score: Math.round(w.score), needs: w.items.slice(0, 3), top: top ? top.name : null, vaulted: !!state.relics[k].v };
        })
        .sort((a, b) => b.score - a.score || b.count - a.count);
      // Stufe unbekannt (Auswahl vor dem Missionsstart): die zwei besten je Stufe
      const best = tier ? list.slice(0, 5) : ["Lith", "Meso", "Neo", "Axi", "Requiem"]
        .flatMap((t) => list.filter((r) => r.key.startsWith(`${t} `)).slice(0, 2));
      const ch = chosen && state.relics[chosen] ? { key: chosen, count: counts[chosen] || 0, ...relicWorth(state.relics[chosen], statusMap) } : null;
      return { ok: true, tier, best, total: list.length,
        chosen: ch ? { key: ch.key, count: ch.count, needs: ch.items.slice(0, 3), score: Math.round(ch.score) } : null };
    },
    // EE.log: du hast mit Relikt `relic` die Belohnung `path` (/Lotus/StoreItems/...Recipes/...) bekommen.
    // Relikt abziehen, Teil eintragen (wie "Genommen" im Relikte-Tab).
    // Auf dem Belohnungsbildschirm gewählte Belohnung eintragen (Knopf in der PC-Zentrale)
    takeReward(n) {
      if (!state.relics) return { ok: false };
      for (const r of Object.values(state.relics)) for (const rw of r.rw) if (rw.n === n) {
        const { st, part } = addRewardPart(rw);
        if (part) touchParts();
        return { ok: true, name: part ? `${st.item.name} ${partDe(part)}` : rwName(rw, itemStatusMap()), part: !!part };
      }
      return { ok: false };
    },
    // EE.log nennt nur, was DEIN Relikt ergeben hat ("local player gets reward"), nicht was du gewählt hast.
    // Darum hier nur das Relikt abziehen; das gewählte Teil trägt takeReward ein (addPart=true nur für Altfälle).
    logReward(relic, path, addPart = false) {
      if (!state.relics) return { ok: false, error: "Relikt-Daten noch nicht geladen" };
      const toks = (t) => String(t || "").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/).filter((x) => x.length > 1);
      const want = new Set(toks(String(path).split("/").pop()));
      // Die vier Belohnungen kommen aus den Relikten aller Mitspieler: darum in allen Relikten suchen
      const last = String(path).split("/").pop();
      const seen = new Set();
      let best = null, second = 0;
      for (const r of Object.values(state.relics)) for (const rw of r.rw) if (rw.p === last && !best) best = { rw, sc: 99 };
      if (!best) for (const r of Object.values(state.relics)) for (const rw of r.rw) {
        if (seen.has(rw.n)) continue;
        seen.add(rw.n);
        const have = new Set([...toks(rw.n), ...toks(String(rw.i || "").split("/").pop())]);
        let sc = 0;
        for (const t of want) if (have.has(t)) sc++;
        for (const t of have) if (!want.has(t) && t !== "prime" && t !== "2x") sc -= 0.5;
        const part = toks(rw.n).filter((t) => t !== "blueprint").pop();
        if (part && want.has(part)) sc += 2;
        if (!best || sc > best.sc) { second = best ? best.sc : -99; best = { rw, sc }; } else if (sc > second) second = sc;
      }
      const out = { ok: true, relic: null, name: null };
      if (best && best.sc >= 2.5 && best.sc > second) {
        const sm = itemStatusMap();
        let st = sm[best.rw.i] || null, part = st ? rewardPart(best.rw, st.item) : null;
        if (addPart) { ({ st, part } = addRewardPart(best.rw)); if (part) touchParts(); }
        out.name = part ? `${st.item.name} ${partDe(part)}` : rwName(best.rw, sm);
        out.plat = prices().p[slugOf(best.rw.n)]?.sell ?? null;
        out.ducats = best.rw.d || null;
        out.slug = slugOf(best.rw.n);
        out.need = rewardValue(best.rw, itemStatusMap()).prio <= 1;
      } else out.unclear = path;
      if (relic && state.owned?.counts?.[relic]) {
        setCount(relic, state.owned.counts[relic] - 1);
        out.relic = relic;
        out.left = state.owned.counts[relic] || 0;
      } else render();
      return out;
    },
    // Preise, die das PC-Programm frisch geholt hat, merken
    putPrices(p) {
      const cur = prices();
      cur.p = { ...cur.p, ...p };
      localStorage.setItem(PRICE_KEY, JSON.stringify(cur));
      return true;
    },
  };

  // Schnittstelle für app/builds.js (Build-Sammlung)
  window.WFHRiven?.init({ state, render, touchParts, escapeHtml, imgHtml, itemHref, byId });
  window.WFHBuilds?.init({ state, render, touchParts, escapeHtml, imgHtml, itemHref, byId, modCount, modMaxed, loadMods, polIcon, KERN_MODS, modCardHtml, modSlotCardHtml, pipsHtml, elemText, linkify, factions: FACTIONS });

  init().catch((err) => renderSource(err.message));

  // Offline-Modus und schneller Start (sw.js)
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
  }
})();
