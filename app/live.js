// „Live im Spiel“ (#/live) und Benachrichtigungen (#/benachrichtigungen), Dez 2026.
// - Zeigt, was im Spiel gerade für dich läuft: Invasionen, Alarme, Händler, Schiedsgericht, Zyklen, Risse,
//   dazu „Jetzt bauen“ und die beste Mission für deinen Stand.
// - Schreibt watch.json auf den Branch data: was dir fehlt, Schmiede, Einstellungen. Daraus schickt der Dienst auf GitHub
//   (scripts/notify.js, alle 10 Minuten) Push-Nachrichten ans Handy, auch wenn die App zu ist.
// - Die Logik, was „für dich“ ist, steckt in app/worldwatch.js (gleich in App und Dienst).
window.WFH_LIVE = function (api) {
  "use strict";
  const { state, esc, fmt } = api;
  const W = window.WFHWatch;
  // Öffentlicher Schlüssel für Web-Push (der geheime liegt nur als GitHub-Secret VAPID_PRIVATE_KEY beim Dienst)
  const VAPID_PUBLIC = "BEYch5pyTFtFzaR8CjbFf4rKJIg3T0cscoXfzUN13TfVK8cL5KqGMuETF1XEDJP6dXZ28mGvfvZCPCGD-3a0fSM";
  const ARB_KEY = "wfh.arbys.v1";
  const SUB_KEY = "wfh.pushsub.v1";

  // ---------- Schiedsgericht-Zeitplan (browse.wf, etwa 1 MB, darum nur alle 3 Tage) ----------
  let arbys = null;
  function loadArbys() {
    try { const c = JSON.parse(localStorage.getItem(ARB_KEY) || "null"); if (c && Date.now() - c.at < 3 * 864e5) { arbys = c.a; return; } if (c) arbys = c.a; } catch {}
    fetch("https://browse.wf/arbys.txt").then((r) => (r.ok ? r.text() : Promise.reject())).then((t) => {
      arbys = W.parseArbys(t, Date.now(), 14);
      try { localStorage.setItem(ARB_KEY, JSON.stringify({ at: Date.now(), a: arbys })); } catch {}
      api.render();
    }).catch(() => {});
  }

  // ---------- Wunschliste für den Dienst (watch.json) ----------
  const watchDoc = WFHStore.createDoc({ file: "watch.json", key: "wfh.watch.v1", valid: (d) => !!d && typeof d === "object" && !Array.isArray(d), message: "Benachrichtigungs-Liste aktualisiert" });
  let watch = null;      // zuletzt geladener/gespeicherter Stand (mit prefs)
  let watchLoaded = false;
  watchDoc.load().then((r) => { watch = r.data || { prefs: W.defaults() }; watchLoaded = true; api.render(); }).catch(() => { watch = { prefs: W.defaults() }; watchLoaded = true; });
  const prefs = () => ({ ...W.defaults(), ...(watch?.prefs || {}) });

  // „Jetzt bauen“: komplette Items mit allen Ressourcen, die nicht schon in der Schmiede sind, dazu baubare Bauteile
  function buildNow() {
    if (!state.profile || !state.farm) return [];
    const d = api.planData();
    const building = new Set(api.foundryList().map((x) => x.id));
    const out = [];
    for (const x of d.ready) {
      if (building.has(x.i.id)) continue;
      const tb = api.partProgress(x.i).toBuild;
      if (tb.length) {
        const ok = tb.filter((p) => { const cn = api.craftNeeds(x.i, p); return cn && !cn.missing.length; });
        if (ok.length) out.push({ i: x.i, id: x.i.id, name: `${x.i.name}: ${ok.map(api.partDe).join(", ")}`, mastery: x.st.open, comp: true });
        continue;
      }
      const b = api.buildCheck(x.i);
      if (b.resOk !== false && !b.missingItems.length) out.push({ i: x.i, id: x.i.id, name: x.i.name, mastery: x.st.open, unsure: b.resOk === null, bt: b.bt });
    }
    // Ganze Items vor Bauteilen, dann nach Mastery
    return out.sort((a, b) => (a.comp ? 1 : 0) - (b.comp ? 1 : 0) || b.mastery - a.mastery);
  }

  function computeWatch() {
    if (!state.profile || !state.farm || !state.items.length) return null;
    const statusMap = api.itemStatusMap();
    const wants = {}, items = {}, res = {}, relics = {}, tiers = new Set();
    for (const i of state.items) {
      const st = statusMap[i.id];
      if (st.status !== "missing") continue;
      items[i.id] = i.name;
      for (const p of api.partsOf(i)) {
        if (api.partHas(i.id, p) >= (p.count || 1)) continue;
        wants[p.part === "Blueprint" ? `${i.name} Blueprint` : `${i.name} ${p.part}`] = { de: `${i.name} ${api.partDe(p)}`, item: i.id, mastery: st.open };
      }
      // Ressourcen, die zum Bauen fehlen (für Invasionen mit Fieldron, Detonit-Injektor, Mutagenmasse …)
      const pr = api.partProgress(i);
      if (pr && !pr.missing.length) {
        for (const r of api.buildCheck(i).missingRes) {
          const x = (res[r.n] ||= { de: r.de || r.n, need: 0, have: api.resCount(r.n) + api.foundry.resN(r.n) });
          x.need += r.c;
        }
      }
    }
    if (state.relics) {
      for (const [n, r] of Object.entries(state.relics)) {
        const w = api.relicWorth(r, statusMap);
        if (!w.needed.length) continue;
        if (r.u) relics[r.u] = n;
        if (state.owned.counts?.[n]) tiers.add(n.split(" ")[0]);
      }
    }
    return {
      v: 1,
      prefs: prefs(),
      wants, items, relics, relicTiers: [...tiers].sort(),
      res: Object.fromEntries(Object.entries(res).filter(([, x]) => x.need > x.have)),
      foundry: api.foundryList().map((f) => ({ id: f.id, name: api.foundry.info(f).name, done: f.done })),
      buildNow: buildNow().slice(0, 5).map((x) => ({ name: x.name, mastery: x.mastery })),
    };
  }

  // Speichert watch.json, wenn sich etwas geändert hat (höchstens alle 2 Minuten)
  let lastSig = null, lastSave = 0, saveTimer = null;
  function maybeSave(force) {
    if (!watchLoaded) return;
    const w = computeWatch();
    if (!w) return;
    const sig = JSON.stringify(w);
    const prevSig = JSON.stringify(Object.fromEntries(Object.entries(watch || {}).filter(([k]) => k !== "updatedAt")));
    if (sig === lastSig || (!force && sig === prevSig)) { lastSig = sig; return; }
    const wait = force ? 0 : Math.max(0, lastSave + 120000 - Date.now());
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      lastSave = Date.now();
      const next = { ...w, updatedAt: new Date().toISOString() };
      watch = next;
      watchDoc.remember(next);
      const r = await watchDoc.sync(() => watch, (m) => { watch = m; });
      if (r.ok || r.local) lastSig = sig;
      api.render();
    }, wait);
  }
  setInterval(() => maybeSave(false), 60000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") maybeSave(false); });

  // ---------- Ereignisse in der App ----------
  function ctx() { return { nodes: state.missions?.nodes, tr: api.gloss, arbys, now: Date.now() }; }
  function liveEvents() {
    const w = computeWatch();
    if (!state.world || !w) return [];
    return W.events(state.world, w, ctx());
  }

  const KIND_ICON = { invasion: "⚔", alert: "!", trader: "◆", circuit: "↻", foundry: "⚒", build: "⚒", extra: "✦", arbitration: "⚖", fissure: "◈" };
  const left = (iso) => {
    const m = Math.round((new Date(iso) - Date.now()) / 60000);
    if (m < 0) return "";
    if (m < 60) return `noch ${m} Min`;
    const h = Math.floor(m / 60);
    return h < 48 ? `noch ${h} Std` : `noch ${Math.round(h / 24)} Tage`;
  };
  function eventCard(e) {
    return `<a class="lv-ev k-${e.kind}" href="${esc(e.url || "#/live")}"><span class="lv-ic">${KIND_ICON[e.kind] || "•"}</span>
      <div><b>${esc(e.title)}</b><div class="m">${esc(e.body)}</div></div>${e.until ? `<small>${esc(left(e.until))}</small>` : ""}</a>`;
  }

  // ---------- Invasionen ----------
  function rewardChips(reward, idx) {
    const hit = new Map(W.matchReward(reward, idx).map((h) => [W.norm(h.en), h]));
    const LABEL = { part: "fehlt dir", res: "brauchst du", extra: "lohnt" };
    return (reward?.countedItems || []).map((c) => {
      const h = hit.get(W.norm(c.key || c.type));
      const n = h?.de || api.gloss(c.key || c.type);
      return `<span class="lv-rw${h ? " want" : ""}">${c.count > 1 ? `${c.count}× ` : ""}${api.linkify(n)}${h ? ` <em>${LABEL[h.kind] || "für dich"}</em>` : ""}</span>`;
    }).join("") || `<span class="muted">–</span>`;
  }
  function invasionsHtml(idx) {
    const list = (state.world?.invasions || []).filter((x) => !x.completed);
    if (!list.length) return "";
    const wantOf = (inv) => W.matchReward(inv.attacker?.reward, idx).length + W.matchReward(inv.defender?.reward, idx).length;
    list.sort((a, b) => wantOf(b) - wantOf(a));
    return `<section class="lv-sec"><h2>Invasionen <span class="muted">${list.length}</span></h2>
      <div class="m sub">Drei Missionen für eine Seite, dann gibt es deren Belohnung. Türkis = fehlt dir.</div><div class="lv-inv">${list.map((inv) => {
        const a = inv.attacker || {}, d = inv.defender || {};
        const p = Math.max(0, Math.min(100, inv.completion || 0));
        return `<div class="lv-invc${wantOf(inv) ? " want" : ""}"><div class="lv-invh"><b>${esc(api.gloss(inv.node))}</b><span class="muted">${esc(inv.desc || "")}</span></div>
          <div class="lv-sides">${inv.vsInfestation ? "" : `<div><small>Für ${esc(api.gloss(a.faction || ""))}</small>${rewardChips(a.reward, idx)}</div>`}
          <div><small>Für ${esc(api.gloss(d.faction || ""))}${inv.vsInfestation ? " (gegen Befallene)" : ""}</small>${rewardChips(d.reward, idx)}</div></div>
          <div class="lv-bar" title="${Math.round(p)} %"><span style="width:${p}%"></span></div></div>`;
      }).join("")}</div></section>`;
  }
  function alertsHtml(idx) {
    const list = (state.world?.alerts || []).filter((a) => !a.expiry || new Date(a.expiry) > Date.now());
    if (!list.length) return "";
    return `<section class="lv-sec"><h2>Alarme <span class="muted">${list.length}</span></h2><div class="lv-list">${list.map((a) => {
      const m = a.mission || {};
      return `<div class="lv-row${W.matchReward(m.reward, idx).length ? " want" : ""}"><div><b>${api.linkify(api.gloss(m.node || ""))}</b> <span class="muted">${esc(api.gloss(m.type || ""))} · ${esc(api.gloss(m.faction || ""))} · Stufe ${m.minEnemyLevel}–${m.maxEnemyLevel}</span>
        <div class="lv-rws">${rewardChips(m.reward, idx)}</div></div><small>${esc(left(a.expiry))}</small></div>`;
    }).join("")}</div></section>`;
  }
  function arbitrationHtml() {
    const cur = W.currentArbitration(arbys, state.missions?.nodes);
    const next = W.upcomingArbitrations(arbys, state.missions?.nodes, Date.now(), 6);
    if (!cur && !next.length) return "";
    const t = (ms) => new Date(ms).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    const pref = cur && W.PREFERRED.test(cur.type);
    return `<section class="lv-sec"><h2>Schiedsgericht</h2>${cur ? `<div class="lv-row${pref ? " want" : ""}"><div><b>${esc(cur.typeDe)} · ${api.linkify(cur.name)}</b> <span class="muted">${esc(cur.factionDe)}${cur.lv ? `, Stufe ${cur.lv[0] + 60}+` : ""}</span>
      <div class="m">${pref ? "Dein Missionstyp: gut für Vitus-Essenz." : "Nicht dein Lieblingstyp."} Bis ${t(cur.end)}.</div></div></div>` : ""}
      ${next.length ? `<div class="linkrow small">${next.map((x) => `<span class="pill${x.preferred ? " ready" : ""}">${t(x.start)} ${esc(x.typeDe)}<small>${esc(x.name)}</small></span>`).join("")}</div>` : ""}
      <div class="m">Zeitplan von browse.wf.</div></section>`;
  }

  // ---------- Beste Mission für dich jetzt ----------
  // Bewertung je Mission: Chance × Wert jeder Belohnung (fehlendes Teil 3, Relikt mit fehlenden Teilen 1, fehlende Mod 0,3),
  // Rotationen gewichtet wie im Spiel (A kommt am häufigsten), Überleben/Verteidigung zählen etwas mehr.
  let bestCache = null;
  function bestMissions(n = 5) {
    const ms = state.missions;
    if (!ms || !state.profile || !state.farm) return [];
    const key = `${JSON.stringify(state.parts.marks || {})}|${state.parts.updatedAt}|${state.owned.updatedAt}|${state.profile.fetchedAt}|${(state.mods || []).length}`;
    if (bestCache?.key === key) return bestCache.list.slice(0, n);
    const statusMap = api.itemStatusMap();
    const byId = api.byId();
    const relicCache = {};
    // Vorstufen, die gebraucht werden: id -> Name des Items, für das sie nötig sind
    const pres = {};
    for (const x of api.planData().pre || []) pres[x.i.id] ||= x.for.name;
    const preFor = (id) => pres[id] || "";
    const valueOf = (e) => {
      const [name, , , isRelic, ref] = e;
      if (isRelic) {
        const r = state.relics?.[name];
        if (!r) return null;
        const w = (relicCache[name] ||= api.relicWorth(r, statusMap));
        return w.needed.length ? { v: 1, t: `Relikt ${name}`, why: w.items.slice(0, 2).join(", "), h: api.relicHref(name) } : null;
      }
      if (ref?.startsWith("~/")) {
        const m = api.modById?.(ref);
        return m && !api.modCount(m.id) ? { v: 0.3, t: m.de, mod: true, h: api.modHref(m.id) } : null;
      }
      if (ref) {
        const cut = ref.indexOf("|");
        const id = cut < 0 ? ref : ref.slice(0, cut), part = cut < 0 ? "Blueprint" : ref.slice(cut + 1);
        const i = byId[id];
        // Fehlt dir, oder ist eine Vorstufe, die du nicht mehr hast (z. B. Zerbrochenes War für War)
        const pre = !!i && api.isGone(id) && preFor(id);
        if (!i || (statusMap[id]?.status !== "missing" && !pre)) return null;
        const p = api.partsOf(i).find((x) => x.part === part);
        if (p && api.partHas(id, p) >= (p.count || 1)) return null;
        return { v: 3, t: p ? `${i.name} ${api.partDe(p)}` : i.name, h: p ? api.partHref(id, p.part) : api.itemHref(id), why: pre ? `für ${pre}` : "" };
      }
      return null;
    };
    const list = [];
    for (const [k, node] of Object.entries(ms.nodes)) {
      if (!node.d?.length || (node.mr && node.mr > state.profile.mr)) continue;
      let score = 0;
      const hits = new Map();
      for (const [dn, di] of node.d.entries()) {
        if (node.dn?.[dn] === "Caches") continue; // Verstecke muss man extra suchen, kein Grund für einen Missions-Vorschlag
        const rots = ms.decks[di];
        const wts = rots.length === 3 ? [0.5, 0.25, 0.25] : rots.map(() => 1 / rots.length);
        rots.forEach((rot, ri) => {
          for (const e of rot) {
            const v = valueOf(e);
            if (!v) continue;
            score += (e[1] / 100) * v.v * wts[ri] / node.d.length;
            if (!hits.has(v.t)) hits.set(v.t, { ...v, c: e[1], rot: rots.length > 1 ? "ABCDEFGH"[ri] : "" });
          }
        });
      }
      if (!score) continue;
      const pref = W.PREFERRED.test(node.t || "");
      list.push({ k, node, score: score * (pref ? 1.25 : 1), pref, fav: pref && !/MOBILE/.test(node.t), hits: [...hits.values()].sort((a, b) => b.v - a.v || b.c - a.c) });
    }
    list.sort((a, b) => b.score - a.score);
    // Die beste Überleben- oder Verteidigung-Mission ist immer dabei, auch wenn andere Typen vorn liegen (Cockpit)
    const top = list.slice(0, 30), fav = list.find((x) => x.fav);
    bestCache = { key, list: top, fav };
    return bestCache.list.slice(0, n);
  }
  const bestFavorite = () => { bestMissions(1); return bestCache?.fav || null; };
  function bestHtml(n = 5) {
    const list = bestMissions(n);
    if (!list.length) return "";
    return `<section class="lv-sec"><h2>Beste Mission für dich jetzt</h2><div class="m sub">Wo gerade die meisten Sachen droppen, die dir fehlen. Überleben und Verteidigung zählen etwas mehr.</div>
      <ol class="lv-best">${list.map((x, n2) => {
        const parts = x.hits.filter((h) => h.v >= 3), relics = x.hits.filter((h) => h.v === 1), mods = x.hits.filter((h) => h.mod);
        const bits = [parts.length ? `${parts.length} Teil${parts.length > 1 ? "e" : ""}` : "", relics.length ? `${relics.length} Relikt${relics.length > 1 ? "e" : ""}` : "", mods.length ? `${mods.length} Mod${mods.length > 1 ? "s" : ""}` : ""].filter(Boolean).join(", ");
        return `<li><a href="${api.missionHref(x.k)}"><span class="lv-rank">${n2 + 1}</span><div><b>${esc(x.node.n)}</b> <span class="tag${x.pref ? " ok" : ""}">${esc(api.nodeTypeDe(x.node))}</span>
          <div class="m">${esc(bits)}: ${x.hits.slice(0, 5).map((h) => esc(h.t) + (h.rot ? ` <span class="muted">(${h.rot})</span>` : "")).join(", ")}${x.hits.length > 5 ? ` und ${x.hits.length - 5} weitere` : ""}</div></div></a></li>`;
      }).join("")}</ol></section>`;
  }

  // ---------- Jetzt bauen ----------
  function buildHtml() {
    const list = buildNow();
    const running = api.foundryList();
    if (!list.length && !running.length) return "";
    const busy = running.filter((f) => new Date(f.done) > Date.now()).length;
    const top = list[0];
    return `<section class="lv-sec lv-build"><h2>Das solltest du jetzt bauen</h2>
      ${top ? `<a class="lv-top" href="${api.itemHref(top.id)}">${api.imgHtml(top.i)}<div><div class="kicker">${top.comp ? "Bauteil zuerst" : "Alles da"}</div><b>${esc(top.name)}</b>
        <div class="m">+${fmt(top.mastery)} Mastery${top.unsure ? " · Ressourcen noch nicht eingetragen" : ""}${busy ? ` · in der Schmiede läuft schon ${busy}` : " · Schmiede ist frei"}</div></div></a>` : `<div class="m">Gerade ist nichts komplett. Die Schmiede: ${running.length} Bau${running.length > 1 ? "ten" : ""}.</div>`}
      ${list.length > 1 ? `<div class="linkrow small">${list.slice(1, 7).map((x) => `<a class="pill ready" href="${api.itemHref(x.id)}">${esc(x.name)}<small>+${fmt(x.mastery)}</small></a>`).join("")}</div>` : ""}
      <a class="lv-more" href="#/bauen">Alles, was du bauen kannst und vorbereiten solltest →</a>
      ${api.foundry.html()}</section>`;
  }

  // ---------- Seite ----------
  function page() {
    if (!arbys) loadArbys();
    maybeSave(false);
    const w = computeWatch() || {};
    const idx = W.wantIndex(w);
    const ev = state.world ? W.events(state.world, w, ctx()) : [];
    const pushOn = pushState().on;
    const cycles = window.WFHCycles?.card ? window.WFHCycles.card(state.world) : "";
    return `<div class="hero"><div class="kicker">Gerade im Spiel</div><h1 class="ptitle">Live für dich</h1>
        <div class="m sub">Was im Spiel läuft, gefiltert auf das, was dir fehlt. Aktualisiert sich alle 5 Minuten.</div>
        <a class="lv-bell${pushOn ? " on" : ""}" href="#/benachrichtigungen">${pushOn ? "🔔 Benachrichtigungen an" : "🔔 Aufs Handy schicken lassen"}</a></div>
      ${!state.world ? (state.worldErr ? `<div class="empty">Weltdaten gerade nicht erreichbar (api.warframestat.us). <button class="mini" data-worldretry>Nochmal versuchen</button></div>` : `<div class="empty">Lade Weltzustand … (api.warframestat.us)</div>`) : ""}
      <section class="lv-sec"><h2>Für dich gerade</h2>${ev.length ? `<div class="lv-evs">${ev.map(eventCard).join("")}</div>` : `<div class="m">Gerade nichts Besonderes für dich. Wenn eine Invasion oder ein Alarm etwas bringt, das dir fehlt, steht es hier.</div>`}</section>
      ${buildHtml()}
      ${bestHtml(10)}
      ${invasionsHtml(idx)}
      ${alertsHtml(idx)}
      ${arbitrationHtml()}
      ${cycles}
      ${api.worldHtml()}`;
  }

  // Kleine Karte für die Startseite (rechte Spalte am PC)
  function sideCard() {
    const ev = liveEvents().slice(0, 3);
    const top = buildNow()[0];
    if (!ev.length && !top) return "";
    return `<section class="side-card lv-side"><h2><a href="#/live">Live für dich</a></h2>
      ${ev.map((e) => `<a class="lv-mini" href="#/live"><span>${KIND_ICON[e.kind] || "•"}</span>${esc(e.title)}</a>`).join("")}
      ${top ? `<a class="lv-mini" href="${api.itemHref(top.id)}"><span>⚒</span>Jetzt bauen: ${esc(top.name)}</a>` : ""}
      <a class="m" href="#/live">Alles ansehen →</a></section>`;
  }

  // ---------- Push-Benachrichtigungen ----------
  const subsDoc = WFHStore.createDoc({ file: "push-subs.json", key: "wfh.pushsubs.v1", valid: (d) => !!d && typeof d === "object" && Array.isArray(d.subs), message: "Gerät für Benachrichtigungen" });
  const standalone = () => window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true;
  const isIos = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  let pushMsg = "", pushBusy = false;
  function pushState() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(SUB_KEY) || "null"); } catch {}
    return { on: !!saved && typeof Notification !== "undefined" && Notification.permission === "granted", saved };
  }
  const b64u = (s) => { const p = "=".repeat((4 - (s.length % 4)) % 4); const raw = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(raw, (c) => c.charCodeAt(0)); };
  const deviceName = () => (isIos() ? "iPhone" : /Android/.test(navigator.userAgent) ? "Android" : /WarframeHelperPC/.test(navigator.userAgent) ? "PC-Programm" : /Windows/.test(navigator.userAgent) ? "Windows-Browser" : "Browser");
  async function subIdOf(endpoint) {
    const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
    return [...new Uint8Array(h)].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
  }
  async function enablePush() {
    if (pushBusy) return;
    pushBusy = true; pushMsg = "Einen Moment …"; api.render();
    try {
      if (!(await WFHStore.transport())) throw new Error("Dieses Gerät kann noch nicht speichern. Öffne die App im Tom-Hub oder richte unter „Speichern & Geräte“ einen GitHub-Schlüssel ein.");
      const perm = await Notification.requestPermission();
      if (perm !== "granted") throw new Error("Benachrichtigungen wurden nicht erlaubt. Du kannst sie in den Einstellungen des Handys für „WF Helper“ wieder einschalten.");
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(VAPID_PUBLIC) });
      const j = sub.toJSON();
      const id = await subIdOf(j.endpoint);
      const r0 = await subsDoc.load();
      let data = r0.data && Array.isArray(r0.data.subs) ? r0.data : { subs: [] };
      data = { ...data, subs: [...data.subs.filter((s) => s.id !== id), { id, endpoint: j.endpoint, keys: j.keys, device: deviceName(), at: new Date().toISOString() }] };
      subsDoc.remember(data);
      const r = await subsDoc.sync(() => data, (m) => { data = m; });
      if (!r.ok) throw new Error(r.error || "Speichern hat nicht geklappt.");
      localStorage.setItem(SUB_KEY, JSON.stringify({ id, at: new Date().toISOString() }));
      maybeSave(true);
      pushMsg = "Fertig. Beim nächsten Durchgang kommt eine Test-Nachricht (das kann ein paar Stunden dauern), danach nur noch, wenn etwas für dich dabei ist.";
    } catch (e) {
      pushMsg = String(e.message || e);
    } finally { pushBusy = false; api.render(); }
  }
  async function disablePush() {
    const st = pushState();
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) await sub.unsubscribe();
      if (st.saved?.id) {
        const r0 = await subsDoc.load();
        let data = r0.data && Array.isArray(r0.data.subs) ? r0.data : { subs: [] };
        data = { ...data, subs: data.subs.filter((s) => s.id !== st.saved.id) };
        subsDoc.remember(data);
        await subsDoc.sync(() => data, (m) => { data = m; });
      }
    } catch {}
    localStorage.removeItem(SUB_KEY);
    pushMsg = "Benachrichtigungen auf diesem Gerät sind aus.";
    api.render();
  }
  function setPref(k, on) {
    watch = { ...(watch || {}), prefs: { ...prefs(), [k]: on } };
    watchDoc.remember(watch);
    maybeSave(true);
    api.render();
  }
  async function testLocal() {
    try {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification("WarframeHelper", { body: "So sehen die Benachrichtigungen aus.", icon: "app/icon-180.png", badge: "app/icon-180.png", tag: "wfh-test" });
    } catch (e) { pushMsg = String(e.message || e); api.render(); }
  }

  function pushPage() {
    const st = pushState();
    const p = prefs();
    let setup;
    if (!supported()) setup = isIos() ? `<div class="note"><b>So geht es am iPhone:</b><ol><li>Diese Seite in Safari öffnen.</li><li>Teilen → <b>Zum Home-Bildschirm</b>.</li><li>Die App vom Home-Bildschirm öffnen und hier auf „Einschalten“ tippen.</li></ol>Benachrichtigungen gibt es am iPhone nur für Apps auf dem Home-Bildschirm (ab iOS 16.4).</div>` : `<div class="note">Dieser Browser kann keine Push-Nachrichten. Am PC geht es mit Chrome oder Edge, am iPhone über die App auf dem Home-Bildschirm.</div>`;
    else if (isIos() && !standalone()) setup = `<div class="note"><b>Fast:</b> Öffne die App vom Home-Bildschirm aus (Teilen → Zum Home-Bildschirm). Nur dort erlaubt das iPhone Benachrichtigungen.</div>`;
    else setup = st.on ? `<div class="lv-pushon"><b>An auf diesem Gerät</b><div class="m">Der Dienst schaut regelmäßig nach. Nachts zwischen 23 und 8 Uhr bleibt es still, wichtige Sachen kommen danach.</div>
        <div class="linkrow"><button class="mini" data-lv="test">Beispiel zeigen</button><button class="mini" data-lv="off">Auf diesem Gerät ausschalten</button></div></div>`
      : `<button class="btn wide" data-lv="on"${pushBusy ? " disabled" : ""}>Benachrichtigungen einschalten</button>`;
    const subs = watch && Array.isArray(watch.subsInfo) ? watch.subsInfo : null;
    return `<div class="hero"><div class="kicker">Aufs Handy</div><h1 class="ptitle">Benachrichtigungen</h1>
      <div class="m sub">Eine Nachricht, wenn im Spiel etwas live geht, das dir fehlt. Auch wenn die App zu ist.</div></div>
      ${setup}${pushMsg ? `<div class="note">${esc(pushMsg)}</div>` : ""}
      <section class="lv-sec"><h2>Worüber?</h2><div class="lv-prefs">${W.KINDS.map((x) => `<label class="lv-pref"><input type="checkbox" data-lvpref="${x.k}"${p[x.k] ? " checked" : ""}><span><b>${esc(x.t)}</b><small>${esc(x.s)}</small></span></label>`).join("")}</div>
      <div class="m">Gilt für alle deine Geräte. ${watchDoc.lastOk ? `Liste für den Dienst gespeichert ${esc(api.fmtWhen(watchDoc.lastOk))}.` : watchDoc.status === "local" ? "Dieses Gerät kann die Liste nicht speichern (Speichern &amp; Geräte einrichten). Ein anderes Gerät mit Speichern reicht aber." : watchDoc.status === "error" ? `Liste konnte nicht gespeichert werden: ${esc(watchDoc.error || "")}` : ""}</div></section>
      <section class="lv-sec"><h2>Was gerade eine Nachricht auslösen würde</h2>${(() => { const ev = liveEvents(); return ev.length ? `<div class="lv-evs">${ev.map((e) => eventCard(e).replace('class="lv-ev', `class="lv-ev${e.on ? "" : " off"}`)).join("")}</div><div class="m">Ausgegraut = oben abgeschaltet.</div>` : `<div class="m">Gerade nichts.</div>`; })()}</section>
      ${subs ? "" : ""}`;
  }

  // ---------- PC-Programm: Windows-Hinweis statt Push (ab 0.6.2) ----------
  const PC_SEEN = "wfh.pcnotified.v1";
  function pcCheck() {
    const a = window.pywebview?.api;
    if (!a || typeof a.pc_notify !== "function") return;
    if (!state.world || Date.now() - (state.worldAt || 0) > 15 * 60000) api.loadWorld();
    if (!state.world) return;
    let seen = {};
    try { seen = JSON.parse(localStorage.getItem(PC_SEEN) || "{}"); } catch {}
    const now = Date.now();
    for (const [k, t] of Object.entries(seen)) if (now - t > 14 * 864e5) delete seen[k];
    const fresh = liveEvents().filter((e) => e.on && !seen[e.id]);
    for (const e of fresh.slice(0, 3)) a.pc_notify(e.title, e.body);
    for (const e of fresh) seen[e.id] = now;
    try { localStorage.setItem(PC_SEEN, JSON.stringify(seen)); } catch {}
  }
  setInterval(pcCheck, 5 * 60000);
  setTimeout(pcCheck, 20000);

  // ---------- Klicks ----------
  document.addEventListener("click", (ev) => {
    const b = ev.target.closest?.("[data-lv]");
    if (!b) return;
    const a = b.dataset.lv;
    if (a === "on") enablePush();
    if (a === "off") disablePush();
    if (a === "test") testLocal();
  });
  document.addEventListener("change", (ev) => {
    const c = ev.target.closest?.("[data-lvpref]");
    if (c) setPref(c.dataset.lvpref, c.checked);
  });

  return { page, pushPage, sideCard, maybeSave, buildNow, bestMissions, bestFavorite, liveEvents, pushState, arbys: () => arbys, loadArbys: () => { if (!arbys) loadArbys(); } };
};
