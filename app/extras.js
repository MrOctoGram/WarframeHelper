// Kürzester Weg zum nächsten MR, Markierungen und Notizen, Finden mit Filtern, Syndikate (Dez 2026).
// - #/mr: Welche Items dich am schnellsten zum nächsten Meisterschaftsrang bringen (erst leveln, dann bauen, dann 1 Teil farmen).
// - Markierungen (Favorit, Behalten, Forma-Projekt, Kann weg) und eine Notiz je Item, in owned-parts.json unter "marks".
// - #/finden: Suche mit klickbaren Filtern wie im Destiny Item Manager ("prime fehlt vault").
// - #/syndikate: Rang und Ansehen je Syndikat aus dem Profil, dazu, wie viel Tages-Ansehen heute noch geht.
window.WFH_EXTRAS = function (api) {
  "use strict";
  const { state, esc, fmt } = api;
  const mrPoints = (n) => (n <= 30 ? 2500 * n * n : 2250000 + 147500 * (n - 30));
  const mrName = (n) => (n <= 30 ? `MR ${n}` : `Legendär ${n - 30}`);

  // ---------- Kürzester Weg zum nächsten MR ----------
  // Mastery seit dem letzten Aufstieg kennen wir aus dem Verlauf (Tag, an dem der MR stieg). Sternenkarte und Intrinsics
  // zählen auch, sieht die App aber nur teilweise: Darum ist die Zahl eine Obergrenze.
  function mrPlan() {
    if (!state.profile || !state.farm) return null;
    const mr = state.profile.mr;
    const span = mrPoints(mr + 1) - mrPoints(mr);
    const days = api.historyDays?.() || {};
    const keys = Object.keys(days).sort();
    let since = null;
    for (let n = 1; n < keys.length; n++) if (days[keys[n]].mr === mr && days[keys[n - 1]].mr < mr) since = keys[n - 1];
    const statusMap = api.itemStatusMap();
    const earnedNow = state.items.reduce((s, i) => s + statusMap[i.id].earned, 0);
    const got = since ? Math.max(0, earnedNow - days[since].earned) : 0;
    const need = Math.max(0, span - got);
    const building = new Set(api.foundryList().map((x) => x.id));
    const cand = [];
    for (const i of state.items) {
      const st = statusMap[i.id];
      if (!st.open || i.mr > mr) continue;
      if (st.status === "progress") { cand.push({ i, st, effort: 1, how: st.built || !st.rank ? "gebaut, nur leveln" : `leveln ab Rang ${st.rank}` }); continue; }
      if (building.has(i.id)) { cand.push({ i, st, effort: 1.5, how: "in der Schmiede, danach leveln" }); continue; }
      const pr = api.partProgress(i);
      if (!pr || !pr.need) continue;
      if (pr.waiting) { cand.push({ i, st, effort: 2, how: "Bauteile sind in der Schmiede, danach Item bauen" }); continue; }
      if (!pr.missing.length) { const b = api.buildCheck(i); cand.push({ i, st, effort: b.resOk === false || b.missingItems.length ? 2.5 : 2, how: pr.toBuild.length ? "Bauteile bauen, dann Item bauen" : b.resOk === false ? "bauen (Ressourcen fehlen noch)" : "alles da: bauen und leveln" }); continue; }
      if (pr.missing.length === 1 && pr.have) { const p = pr.missing[0]; if (p.how !== "vaulted") cand.push({ i, st, effort: 3, how: `1 Teil farmen: ${api.partDe(p)}` }); }
    }
    // Pro Aufwandsstufe die mit der meisten Mastery zuerst
    cand.sort((a, b) => a.effort - b.effort || b.st.open - a.st.open);
    const path = [];
    let sum = 0;
    for (const c of cand) { if (sum >= need && path.length >= 3) break; path.push({ ...c, sum: (sum += c.st.open) }); }
    return { mr, span, got, need, since, path, more: cand.length - path.length };
  }
  function mrPage() {
    const p = mrPlan();
    if (!p) return `<div class="empty">Lade …</div>`;
    const pct = Math.min(100, Math.round((p.got / p.span) * 100));
    const STAGE = { 1: "Nur leveln", 1.5: "Schmiede", 2: "Bauen", 2.5: "Bauen", 3: "Farmen" };
    return `<div class="hero"><div class="kicker">Meisterschaftsrang</div><h1 class="ptitle">Weg zu ${mrName(p.mr + 1)}</h1>
        <div class="m sub">Die schnellsten Items für den nächsten Rang: erst leveln, was du schon hast, dann bauen, dann ein letztes Teil farmen.</div></div>
      <section class="lv-sec"><div class="ex-mr"><div><b>${fmt(p.need)}</b><small>Mastery fehlen höchstens</small></div><div><b>${fmt(p.got)}</b><small>seit ${p.since ? `MR ${p.mr} (${new Date(`${p.since}T12:00:00Z`).toLocaleDateString("de-DE", { day: "numeric", month: "numeric" })})` : `MR ${p.mr}`}</small></div><div><b>${fmt(p.span)}</b><small>braucht der ganze Rang</small></div></div>
        <div class="ex-bar"><span style="width:${pct}%"></span></div>
        <div class="m">Sternenkarte, Stahlpfad und Intrinsics zählen auch mit. Die Items unten reichen also sicher.</div></section>
      <ol class="ex-path">${p.path.map((x) => `<li class="${x.sum - x.st.open < p.need ? "" : "extra"}"><a href="${api.itemHref(x.i.id)}">${api.imgHtml(x.i)}<div><b>${esc(x.i.name)}</b> <span class="tag">${STAGE[x.effort]}</span><div class="m">${esc(x.how)}</div></div>
        <div class="ex-pts"><b>+${fmt(x.st.open)}</b><small>${Math.min(100, Math.round((x.sum / Math.max(1, p.need)) * 100))} %</small></div></a></li>`).join("")}</ol>
      ${p.more ? `<div class="m">Danach gäbe es noch ${p.more} weitere Items mit offener Mastery (siehe <a href="#/mastery">Mastery</a>).</div>` : ""}
      <div class="linkrow"><a class="btn" href="#/ziele">Als lockeres Ziel merken</a></div>`;
  }

  // ---------- Markierungen und Notizen ----------
  const MARKS = [
    { k: "fav", t: "Favorit", i: "★" },
    { k: "keep", t: "Behalten", i: "◆" },
    { k: "forma", t: "Forma-Projekt", i: "⬡" },
    { k: "sell", t: "Kann weg", i: "↗" },
    { k: "gone", t: "Nicht mehr da", i: "∅", title: "Verkauft oder verbaut: zählt nicht mehr als Bauzutat" },
  ];
  const marksOf = (id) => state.parts.marks?.[id] || {};
  function setMark(id, k) {
    const all = (state.parts.marks ||= {});
    const m = { ...(all[id] || {}) };
    const t = new Set(m.t || []);
    if (t.has(k)) t.delete(k); else { t.add(k); if (k === "sell") t.delete("keep"); if (k === "keep") t.delete("sell"); if (k === "gone") { t.delete("keep"); t.delete("sell"); } }
    m.t = [...t];
    if (!m.t.length) delete m.t;
    if (Object.keys(m).length) all[id] = m; else delete all[id];
    api.touchParts();
  }
  function setNote(id, text) {
    const all = (state.parts.marks ||= {});
    const m = { ...(all[id] || {}) };
    if (text.trim()) m.n = text.trim().slice(0, 500); else delete m.n;
    if (Object.keys(m).length) all[id] = m; else delete all[id];
    api.touchParts(true);
  }
  function marksHtml(i) {
    const m = marksOf(i.id);
    const t = new Set(m.t || []);
    return `<div class="ex-marks" data-exid="${esc(i.id)}">${MARKS.map((x) => `<button class="ex-mark k-${x.k}${t.has(x.k) ? " on" : ""}" data-exmark="${x.k}" aria-pressed="${t.has(x.k)}"${x.title ? ` title="${x.title}"` : ""}><span>${x.i}</span>${x.t}</button>`).join("")}
      <textarea class="ex-note" data-exnote rows="${m.n ? 2 : 1}" placeholder="Notiz, z. B. „mit Gift-Riven bauen“">${esc(m.n || "")}</textarea></div>`;
  }
  const markBadges = (id) => (marksOf(id).t || []).map((k) => { const x = MARKS.find((y) => y.k === k); return x ? `<span class="ex-badge k-${k}" title="${x.t}">${x.i}</span>` : ""; }).join("");

  // ---------- Finden mit Filtern ----------
  const FILTERS = [
    { k: "fehlt", t: "Fehlt mir", f: (x) => x.st.status === "missing" },
    { k: "schmiede", t: "In der Schmiede", f: (x) => x.st.status === "forge" || x.pr?.building.length > 0 },
    { k: "inarbeit", t: "In Arbeit", f: (x) => x.st.status === "progress" },
    { k: "gemeistert", t: "Gemeistert", f: (x) => x.st.status === "done" },
    { k: "baubar", t: "Baubar", f: (x) => x.pr && x.pr.need && !x.pr.missing.length && !x.pr.waiting && x.st.status === "missing" },
    { k: "fast", t: "Nur 1 Teil fehlt", f: (x) => x.pr && x.pr.missing.length === 1 && x.pr.have > 0 },
    { k: "prime", t: "Prime", f: (x) => x.i.prime },
    { k: "vault", t: "Im Vault", f: (x) => x.i.vaulted },
    { k: "bald", t: "Bald im Vault", f: (x) => api.vaultOf?.(x.i) === "soon" },
    { k: "frame", t: "Warframes", f: (x) => x.i.group === "Warframes" },
    { k: "primär", t: "Primär", f: (x) => x.i.group === "Primär" },
    { k: "sekundär", t: "Sekundär", f: (x) => x.i.group === "Sekundär" },
    { k: "nahkampf", t: "Nahkampf", f: (x) => x.i.group === "Nahkampf" },
    { k: "neu", t: "Neu (2026)", f: (x) => (x.i.released || "") >= "2026-01-01" },
    ...MARKS.map((m) => ({ k: { fav: "favorit", keep: "behalten", forma: "forma", sell: "kannweg", gone: "nichtmehrda" }[m.k], t: `${m.i} ${m.t}`, f: (x) => (marksOf(x.i.id).t || []).includes(m.k) })),
    { k: "notiz", t: "Mit Notiz", f: (x) => !!marksOf(x.i.id).n },
  ];
  let query = "";
  function findPage() {
    const statusMap = api.itemStatusMap();
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const active = new Set(words.filter((w) => FILTERS.some((f) => f.k === w)));
    const text = words.filter((w) => !active.has(w) && !/^mr[<>=]/.test(w));
    const mrw = words.find((w) => /^mr[<>=]+\d+$/.test(w));
    let list = state.items.map((i) => ({ i, st: statusMap[i.id], pr: statusMap[i.id].status === "missing" ? api.partProgress(i) : null }));
    for (const k of active) { const f = FILTERS.find((x) => x.k === k); list = list.filter(f.f); }
    if (text.length) list = list.filter((x) => { const hay = `${x.i.name} ${x.i.de || ""} ${marksOf(x.i.id).n || ""}`.toLowerCase(); return text.every((w) => hay.includes(w)); });
    if (mrw) { const [, op, n] = mrw.match(/^mr([<>=]+)(\d+)$/); const v = Number(n); list = list.filter((x) => (op.includes("<") ? x.i.mr <= v : op.includes(">") ? x.i.mr >= v : x.i.mr === v)); }
    list.sort((a, b) => b.st.open - a.st.open || a.i.name.localeCompare(b.i.name));
    const shown = list.slice(0, query.trim() ? 120 : 40);
    const chip = (f) => `<button class="ex-chip${active.has(f.k) ? " on" : ""}" data-exf="${f.k}">${esc(f.t)}</button>`;
    const sumOpen = list.reduce((s, x) => s + x.st.open, 0);
    return `<div class="hero"><div class="kicker">Finden</div><h1 class="ptitle">Items filtern</h1>
        <div class="m sub">Filter antippen oder tippen, zum Beispiel <code>prime fehlt bald</code>, <code>nahkampf mr&lt;=10</code> oder einen Namen. Filter lassen sich kombinieren.</div></div>
      <input id="ex-q" class="ex-q" type="search" value="${esc(query)}" placeholder="z. B. prime fehlt bald" autocomplete="off">
      <div class="ex-chips">${FILTERS.map(chip).join("")}</div>
      <div class="m">${list.length} Item${list.length === 1 ? "" : "s"}${sumOpen ? ` · zusammen +${fmt(sumOpen)} Mastery offen` : ""}</div>
      <div class="ex-results">${shown.map((x) => `<a class="ex-res" href="${api.itemHref(x.i.id)}">${api.imgHtml(x.i)}<div><b>${esc(x.i.name)}</b> ${markBadges(x.i.id)}
        <div class="m">${esc(x.i.group)} · ${x.st.status === "done" ? "gemeistert" : x.st.status === "progress" ? `Rang ${x.st.rank}/${x.i.cap}` : x.st.status === "forge" ? "in der Schmiede" : x.pr?.need ? `${x.pr.have}/${x.pr.need} Teile` : "fehlt"}${marksOf(x.i.id).n ? ` · „${esc(marksOf(x.i.id).n)}“` : ""}</div></div>
        <span class="ex-pts">${x.st.open ? `+${fmt(x.st.open)}` : "✓"}</span></a>`).join("") || `<div class="empty">Nichts gefunden.</div>`}</div>
      ${list.length > shown.length ? `<div class="m">und ${list.length - shown.length} weitere, Filter enger stellen.</div>` : ""}`;
  }
  function refreshFind() {
    const el = document.getElementById("page");
    if (!el || state.page?.kind !== "find") return;
    const focus = document.activeElement?.id === "ex-q";
    const pos = focus ? document.activeElement.selectionStart : null;
    el.innerHTML = findPage();
    if (focus) { const q = document.getElementById("ex-q"); q.focus(); q.setSelectionRange(pos, pos); }
  }

  // ---------- Syndikate ----------
  // Namen und Tages-Ansehen-Gruppe je Syndikat (Tag aus dem Profil). Tageslimit: 16.000 + 500 × MR.
  const SYN = {
    SteelMeridianSyndicate: ["Steel Meridian", "DailyAffiliation", "Fraktion"], ArbitersSyndicate: ["Arbiters of Hexis", "DailyAffiliation", "Fraktion"],
    CephalonSudaSyndicate: ["Cephalon Suda", "DailyAffiliation", "Fraktion"], PerrinSyndicate: ["The Perrin Sequence", "DailyAffiliation", "Fraktion"],
    RedVeilSyndicate: ["Red Veil", "DailyAffiliation", "Fraktion"], NewLokaSyndicate: ["New Loka", "DailyAffiliation", "Fraktion"],
    CetusSyndicate: ["Ostrons (Cetus)", "DailyAffiliationCetus", "Offene Welt"], QuillsSyndicate: ["The Quills (Cetus)", "DailyAffiliationQuills", "Offene Welt"],
    SolarisSyndicate: ["Solaris United (Fortuna)", "DailyAffiliationSolaris", "Offene Welt"], VentKidsSyndicate: ["Ventkids (Fortuna)", "DailyAffiliationVentkids", "Offene Welt"],
    VoxSyndicate: ["Vox Solaris (Fortuna)", "DailyAffiliationVox", "Offene Welt"], EntratiSyndicate: ["Entrati (Deimos)", "DailyAffiliationEntrati", "Offene Welt"],
    NecraloidSyndicate: ["Necraloid (Deimos)", "DailyAffiliationNecraloid", "Offene Welt"], ZarimanSyndicate: ["Holdfasts (Zariman)", "DailyAffiliationZariman", "Weitere"],
    KahlSyndicate: ["Kahls Garnison", "DailyAffiliationKahl", "Weitere"], EntratiLabSyndicate: ["Cavia (Sanctum)", "DailyAffiliationCavia", "Weitere"],
    HexSyndicate: ["The Hex (Höllvania)", "DailyAffiliationHex", "Weitere"], LibrarySyndicate: ["Cephalon Simaris", "DailyAffiliationLibrary", "Weitere"],
    ConclaveSyndicate: ["Conclave", "DailyAffiliationPvp", "Weitere"],
  };
  const RANK_DE = { "-2": "Feind", "-1": "Misstrauen", 0: "Neutral", 1: "Rang 1", 2: "Rang 2", 3: "Rang 3", 4: "Rang 4", 5: "Rang 5 (max)" };
  // Syndikate, zu denen im Profil noch nichts steht, dazu Nightcap (hat kein Ansehen)
  const others = (aff) => {
    const rest = Object.entries({ ...SYN, NightcapJournalSyndicate: ["Nightcap (Fortuna)"] }).filter(([t]) => !aff.some((a) => a.Tag === t));
    return rest.length ? `<section class="lv-sec"><h2>${aff.length ? "Noch nicht begonnen" : "Alle Syndikate"}</h2><div class="linkrow small">${rest.map(([t, s]) => `<a class="pill" href="#/syndikat/${t}">${esc(s[0])}</a>`).join("")}</div></section>` : "";
  };
  function synPage() {
    const p = state.profile;
    if (!p?.aff) return `<div class="hero"><div class="kicker">Syndikate</div><h1 class="ptitle">Ansehen</h1></div><div class="note">Dein Profil-Stand ist noch vom alten Format. Einmal am PC aktualisieren (↻), dann stehen hier deine Syndikate.</div>${others([])}`;
    const cap = 16000 + 500 * p.mr;
    const byGroup = {};
    for (const a of p.aff) {
      const s = SYN[a.Tag];
      if (!s && !/^RadioLegion/.test(a.Tag)) continue;
      if (/^RadioLegion/.test(a.Tag)) continue; // Nightwave-Saisons
      (byGroup[s[2]] ||= []).push({ ...a, name: s[0], daily: s[1] });
    }
    const left = (k) => p.daily?.[k];
    const dailyFaction = left("DailyAffiliation");
    const card = (a) => {
      const l = left(a.daily);
      const max = a.Title >= 5;
      const enemy = a.Title < 0;
      return `<a class="ex-syn${max ? " max" : ""}${enemy ? " enemy" : ""}" href="#/syndikat/${esc(a.Tag)}"><div><b>${esc(a.name)}</b><div class="m">${esc(RANK_DE[a.Title] ?? `Rang ${a.Title}`)} · ${fmt(a.Standing)} Ansehen</div></div>
        ${l != null && a.daily !== "DailyAffiliation" ? `<div class="ex-day"><div class="ex-bar sm"><span style="width:${Math.round((l / cap) * 100)}%"></span></div><small>${l ? `heute noch ${fmt(l)}` : "heute voll"}</small></div>` : ""}</a>`;
    };
    const order = ["Fraktion", "Offene Welt", "Weitere"];
    return `<div class="hero"><div class="kicker">Syndikate</div><h1 class="ptitle">Ansehen und Ränge</h1>
        <div class="m sub">Tippe auf ein Syndikat für Angebote und den schnellsten Weg nach oben. Tageslimit je Gruppe: ${fmt(cap)} Ansehen (16.000 + 500 × MR ${p.mr}).</div></div>
      ${dailyFaction != null ? `<div class="note">Fraktions-Syndikate teilen sich ein Limit: ${dailyFaction ? `heute noch <b>${fmt(dailyFaction)}</b> Ansehen.` : "heute schon <b>voll</b>, morgen wieder."}</div>` : ""}
      ${order.filter((g) => byGroup[g]).map((g) => `<section class="lv-sec"><h2>${g}</h2><div class="ex-syns">${byGroup[g].sort((a, b) => b.Title - a.Title || b.Standing - a.Standing).map(card).join("")}</div></section>`).join("")}
      ${others(p.aff)}`;
  }

  // ---------- Klicks ----------
  document.addEventListener("click", (ev) => {
    const mk = ev.target.closest?.("[data-exmark]");
    if (mk) { setMark(mk.closest("[data-exid]").dataset.exid, mk.dataset.exmark); return; }
    const f = ev.target.closest?.("[data-exf]");
    if (f) {
      const words = query.split(/\s+/).filter(Boolean);
      query = (words.includes(f.dataset.exf) ? words.filter((w) => w !== f.dataset.exf) : [...words, f.dataset.exf]).join(" ");
      refreshFind();
    }
  });
  document.addEventListener("input", (ev) => {
    if (ev.target.id === "ex-q") { query = ev.target.value; refreshFind(); }
  });
  document.addEventListener("change", (ev) => {
    const n = ev.target.closest?.("[data-exnote]");
    if (n) setNote(n.closest("[data-exid]").dataset.exid, n.value);
  });

  return { mrPage, mrPlan, marksHtml, markBadges, findPage, synPage };
};
