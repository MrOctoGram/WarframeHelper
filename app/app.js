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
    const wiki = i.wiki ? ` <a href="${escapeHtml(i.wiki)}" target="_blank" rel="noopener">Wiki</a>` : "";
    if (i.status !== "missing") {
      return `<div class="farm"><div class="hint">${i.status === "done" ? "Schon gemeistert." : `Du besitzt es schon. Noch ${i.cap - i.rank} Ränge leveln, z. B. in einer Überleben-Mission mit Nekros oder Ember.`}</div></div>`;
    }
    if (!f) return `<div class="farm"><div class="hint">Keine Drop-Daten in der Datenbank (z. B. Clan-Dojo, Händler oder Quest).${wiki}</div></div>`;
    const market = f.market
      ? `<div class="market">Markt: ${f.market.credits ? `Blaupause für ${fmt(f.market.credits)} Credits` : ""}${f.market.credits && f.market.platinum ? " · " : ""}${f.market.platinum ? `fertig für ${fmt(f.market.platinum)} Platin` : ""}</div>`
      : "";
    const parts = f.parts
      .map((p) => {
        const name = PART_DE[p.part] || p.part;
        const opts = p.options
          .map((o, idx) => `<li class="${idx ? "alt" : "best"}">${escapeHtml(o.text)}${o.tip ? `<span class="tip">Tipp: ${escapeHtml(o.tip)}</span>` : ""}</li>`)
          .join("");
        return `<div class="part"><div class="pn">${HOW_ICON[p.how] || ""} ${escapeHtml(name)}${p.count > 1 ? ` ×${p.count}` : ""}</div><ul>${opts}</ul></div>`;
      })
      .join("");
    const relicNote = f.parts.some((p) => p.how === "relic") ? " Relikte danach in einer Leerenspalte öffnen." : "";
    return `<div class="farm">${parts}${market}<div class="src">Beste Option zuerst, Überleben und Verteidigung bevorzugt.${relicNote}${wiki}</div></div>`;
  }

  function render() {
    renderSource();
    if (!state.profile) return;
    const all = computeAll();
    renderStats(all);
    renderGroups(all);
    renderList(all);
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
    await loadProfile();
  }

  init().catch((err) => renderSource(err.message));
})();
