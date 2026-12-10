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
        const name = PART_DE[p.part] || p.part;
        const opts = p.options
          .map((o, idx) => `<li class="${idx ? "alt" : "best"}">${escapeHtml(o.text)}${o.tip ? `<span class="tip">Tipp: ${escapeHtml(o.tip)}</span>` : ""}</li>`)
          .join("");
        return `<div class="part"><div class="pn">${HOW_ICON[p.how] || ""} ${escapeHtml(name)}${p.count > 1 ? ` ×${p.count}` : ""}</div><ul>${opts}</ul></div>`;
      })
      .join("");
    const relicNote = f?.parts.some((p) => p.how === "relic") ? " Relikte danach in einer Leerenspalte öffnen, welche Belohnung du nimmst, zeigt der Tab „Relikte“." : "";
    const summary = parts || market
      ? `${parts}${market}<div class="src">Beste Option zuerst, Überleben und Verteidigung bevorzugt.${relicNote}</div>`
      : `<div class="hint">Keine Drop-Daten in der Datenbank, siehe Wiki unten.</div>`;
    return `<div class="farm">${summary}<div class="wiki-acq" data-wiki="${escapeHtml(i.wiki || "")}">${wikiAcqHtml(i)}</div></div>`;
  }

  // ---------- Wiki: Abschnitt "Acquisition" live nachladen ----------
  const wikiCache = new Map();
  function wikiPage(url) {
    try { return decodeURIComponent(new URL(url).pathname.replace(/^\/w\//, "")); } catch { return null; }
  }
  function wikiAcqHtml(i) {
    const page = i.wiki && wikiPage(i.wiki);
    if (!page) return "";
    const entry = wikiCache.get(page);
    const link = `<a href="${escapeHtml(i.wiki)}" target="_blank" rel="noopener">Wiki öffnen</a>`;
    if (!wikiCache.has(page)) loadWikiAcq(page);
    if (!entry) return `<div class="wt">Laut Wiki</div><div class="muted">lädt …</div>`;
    if (entry.error || !entry.text) return `<div class="wt">Laut Wiki</div><div class="muted">Kein Abschnitt zur Beschaffung gefunden. ${link}</div>`;
    return `<div class="wt">Laut Wiki (englisch)</div><div class="wtext">${entry.text}</div><div class="src">${link}</div>`;
  }
  async function loadWikiAcq(page) {
    wikiCache.set(page, null);
    const api = "https://wiki.warframe.com/api.php?format=json&origin=*&redirects=1&disablelimitreport=1&action=parse&prop=text&page=" + encodeURIComponent(page);
    try {
      const html = (await (await fetch(api)).json()).parse?.text?.["*"] || "";
      const doc = new DOMParser().parseFromString(html, "text/html");
      const heading = doc.getElementById("Acquisition") || doc.getElementById("Acquiring");
      if (!heading) { wikiCache.set(page, { text: "" }); return render(); }
      // Alles bis zur nächsten Hauptüberschrift einsammeln (der Abschnitt ist oft aus Unterseiten eingebunden).
      const box = doc.createElement("div");
      let n = (heading.closest(".mw-heading") || heading).nextElementSibling;
      while (n && !n.matches("h2, .mw-heading2")) { box.appendChild(n.cloneNode(true)); n = n.nextElementSibling; }
      wikiCache.set(page, { text: cleanWiki(box.innerHTML) });
    } catch (e) {
      wikiCache.set(page, { error: String(e) });
    }
    render();
  }
  function cleanWiki(html) {
    const doc = new DOMParser().parseFromString(html, "text/html");
    doc.querySelectorAll(".mw-editsection, sup, style, script, img, .navbox, .tooltip-content").forEach((n) => n.remove());
    const blocks = [];
    doc.querySelectorAll("p, li, table").forEach((n) => {
      if (n.closest("li") && n.tagName !== "LI") return;
      if (n.tagName === "TABLE") {
        const rows = [...n.querySelectorAll("tr")].map((tr) => [...tr.children].map((c) => c.textContent.trim().replace(/\s+/g, " ")).filter(Boolean).join(" · ")).filter(Boolean);
        if (rows.length) blocks.push(`<div class="wtable">${rows.slice(0, 12).map((r) => `<div>${escapeHtml(r)}</div>`).join("")}</div>`);
        return;
      }
      if (n.closest("table")) return;
      const t = n.textContent.trim().replace(/\s+/g, " ");
      if (t) blocks.push(n.tagName === "LI" ? `<div class="wli">• ${escapeHtml(t)}</div>` : `<p>${escapeHtml(t)}</p>`);
    });
    return blocks.slice(0, 14).join("");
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
    if (st && st.status === "missing") return { prio: 1, label: `Brauchst du: ${st.item.name} fehlt dir (+${fmt(st.open)} Mastery)`, cls: "need" };
    if (/Forma/.test(rw.n)) return { prio: 2, label: "Forma, immer nützlich", cls: "forma" };
    if (st) return { prio: 3, label: st.status === "done" ? `${st.item.name} schon gemeistert` : `${st.item.name} besitzt du schon`, cls: "have" };
    return { prio: 3, label: "kein Mastery-Item", cls: "have" };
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
          <div><b>${escapeHtml(rw.n)}</b>${found.length > 1 ? ` <span class="tag">${escapeHtml(rw.relic)}</span>` : ""}<div class="m">${escapeHtml(rw.val.label)}</div></div>
          <div class="pts">${rw.c != null ? `${String(rw.c).replace(".", ",")} %` : ""}${rw.d ? `<br>${rw.d} Dukaten` : ""}</div></div>`).join("");
      const vaultInfo = found.map((n) => {
        const r = state.relics[n];
        return r.v ? `<div class="m">${escapeHtml(n)}: im Vault, droppt aktuell nicht.</div>`
          : `<div class="m">${escapeHtml(n)} farmen: ${escapeHtml(r.best[0]?.text || "?")}${r.best[0]?.tip ? ` · Tipp: ${escapeHtml(r.best[0].tip)}` : ""}</div>`;
      }).join("");
      result = `<div class="pickbox">Nimm: <b>${escapeHtml(pick.n)}</b><div class="m">${escapeHtml(pick.val.label)}</div></div>
        <div class="rwlist">${rows}</div>${vaultInfo}
        <div class="src">Reihenfolge: fehlt dir für Mastery (seltene zuerst) → Forma → Dukaten. Plat-Preise kann die Seite ohne Erweiterung nicht abfragen.</div>`;
    }
    box.querySelector("#relic-result").innerHTML = result;

    // Lohnende Relikte zum Farmen: aktuelle Relikte mit Teilen, die dir für Mastery fehlen.
    const worth = Object.entries(state.relics)
      .filter(([, r]) => !r.v)
      .map(([name, r]) => {
        const needed = r.rw.filter((rw) => rw.i && statusMap[rw.i]?.status === "missing");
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

  async function syncOwned() {
    if (!(await bridgeAvailable())) {
      state.ownedSync = "Auf diesem Gerät gespeichert. Fürs iPhone am PC mit der Erweiterung speichern.";
      return renderOwnedStatus();
    }
    const requestId = String(Math.random());
    const done = new Promise((resolve) => {
      const onMsg = (e) => {
        const d = e.data;
        if (e.source !== window || d?.source !== "wfh-ext" || d.type !== "saved" || d.requestId !== requestId) return;
        window.removeEventListener("message", onMsg);
        resolve(d);
      };
      window.addEventListener("message", onMsg);
      setTimeout(() => { window.removeEventListener("message", onMsg); resolve({ ok: false, error: "Erweiterung antwortet nicht (Version 1.1 nötig?)" }); }, 20000);
    });
    window.postMessage({ source: "wfh-page", type: "saveRelics", requestId, content: state.owned }, location.origin);
    const r = await done;
    state.ownedSync = r.ok ? `Gespeichert, auch fürs iPhone (${fmtTime(new Date().toISOString())})` : `Nur lokal gespeichert: ${r.error}`;
    renderOwnedStatus();
  }

  function renderOwnedStatus() {
    const el = $("#owned-sync");
    if (el) el.textContent = state.ownedSync;
  }

  function relicWorth(r, statusMap) {
    const needed = r.rw.filter((rw) => rw.i && statusMap[rw.i]?.status === "missing");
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
        ? `<div class="farm">${x.r.rw.map((rw) => { const v = rewardValue(rw, statusMap); return `<div class="rw ${v.cls}"><div><b>${escapeHtml(rw.n)}</b><div class="m">${escapeHtml(v.label)}</div></div><div class="pts">${rw.c != null ? `${String(rw.c).replace(".", ",")} %` : ""}${rw.d ? `<br>${rw.d} Dukaten` : ""}</div></div>`; }).join("")}
            <div class="m">${x.r.v ? "Im Vault: droppt aktuell nicht." : `Farmen: ${escapeHtml(x.r.best[0]?.text || "?")}${x.r.best[0]?.tip ? ` · Tipp: ${escapeHtml(x.r.best[0].tip)}` : ""}`}</div></div>`
        : "";
      return `${head}<div class="item relic-own${x.count ? " has" : ""}" data-owned="${escapeHtml(x.name)}">
        <div class="rname">${escapeHtml(x.name)}${x.r.v ? `<div class="tag">Vault</div>` : ""}</div>
        <div><div class="n">${x.needed.length ? `${x.needed.length} Teil${x.needed.length > 1 ? "e" : ""} für dich` : "nichts mehr für Mastery"}</div>
          <div class="m">${escapeHtml(x.items.join(", ") || x.r.rw.slice(0, 3).map((rw) => rw.n).join(", "))}</div></div>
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
      .then((d) => { state.farm = d.farm; if (state.open.size) render(); })
      .catch(() => {});
    fetch("data/relics.json")
      .then((r) => r.json())
      .then((d) => {
        state.relics = d.relics;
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
