// Navigation, Dez 2026 (Tom: „nicht mit 50 einzelnen Fenstern erschlagen“).
// Die Leiste hat nur wenige Bereiche, alles andere ist ein Unterpunkt davon oder steht im Wiki.
// - AREAS: Unterpunkte je Bereich (Leiste oben auf der Seite). Neue Funktionen hier einsortieren, nicht als neuen Tab.
// - #/wiki: eine Suche über alles, darunter die Nachschlageseiten in Gruppen.
//   Themenseiten melden sich mit WFHWissen.register({ path, title, sub, group, … }) an und erscheinen von selbst.
window.WFH_NAV = function (api) {
  "use strict";
  const { state, esc } = api;

  // ---------- Bereiche ----------
  const AREAS = {
    wiki: [["#/wiki", "Übersicht"], ["#/finden", "Items"], ["#/mods", "Mods"], ["#/missionen", "Missionen"], ["#/ressourcen", "Ressourcen"]],
    builds: [["#/builds", "Builds"], ["#/riven", "Riven-Hilfe"], ["#/fokus", "Fokus & Intrinsics"]],
    today: [["#/heute", "Aufgaben"], ["#/plan", "Plan"], ["#/live", "Live für dich"], ["#/kalender", "Kalender"], ["#/ziele", "Ziele"]],
    mastery: [["#/mastery", "Übersicht"], ["#/parts", "Teile"], ["#/relics", "Relikte"], ["#/bauen", "Was bauen?"], ["#/mr", "Nächster Rang"], ["#/verlauf", "Verlauf"]],
    more: [["#/mehr", "Übersicht"], ["#/inventur", "Inventur"], ["#/sell", "Verkaufen"], ["#/speichern", "Speichern & Geräte"], ["#/benachrichtigungen", "Benachrichtigungen"], ["#/pc", "PC-Programm", "pc"]],
  };
  // Welche Seite gehört zu welchem Bereich? Was hier fehlt, gehört ins Wiki.
  const KIND_AREA = {
    builds: "builds", b: "builds", bi: "builds", riven: "builds", fokus: "builds",
    plan: "today", today: "today", live: "today", cal: "today", goals: "today",
    mastery: "mastery", parts: "mastery", relics: "mastery", forge: "mastery", mr: "mastery", history: "mastery",
    more: "more", inv: "more", sell: "more", sync: "more", push: "more", pc: "more",
    cockpit: "cockpit",
  };
  const areaOf = (kind) => KIND_AREA[kind] || "wiki";
  const here = () => location.hash.split("?")[0];
  const has = (when) => when !== "pc" || !!window.WFHPcView?.isPc;

  // Markiert den Bereich und zeichnet die Unterpunkte. Einzelseiten (Item, Mission …) haben keine, dort steht „Zurück“.
  function routed(kind) {
    const area = areaOf(kind);
    document.querySelectorAll("#tabs a").forEach((a) => {
      const on = a.dataset.view === area;
      a.classList.toggle("on", on);
      if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    });
    const bar = document.getElementById("subnav");
    const list = (AREAS[area] || []).filter(([, , when]) => has(when));
    // Leere oder unbekannte Adresse zeigt das Wiki
    const cur = list.some(([h]) => h === here()) ? here() : kind === "wiki" ? "#/wiki" : null;
    bar.hidden = !cur;
    bar.innerHTML = cur ? list.map(([h, t]) => `<a href="${h}"${h === cur ? ' class="on" aria-current="page"' : ""}>${esc(t)}</a>`).join("") : "";
    document.body.classList.toggle("has-subnav", !!cur);
    const on = bar.querySelector(".on");
    if (on) bar.scrollLeft = on.offsetLeft - (bar.clientWidth - on.offsetWidth) / 2;
    if (area !== "cockpit") lastPage = location.hash || "#/wiki";
    return area;
  }
  const isTop = () => !document.getElementById("subnav").hidden;
  let lastPage = "#/wiki";

  // ---------- Wiki ----------
  const GROUPS = ["Ausrüstung", "Welt & Missionen", "Spielmechanik", "Geschichte"];
  const TOPICS = [
    { path: "finden", title: "Items", sub: "Alle Warframes, Waffen und Begleiter mit Filtern", group: "Ausrüstung" },
    { path: "mods", title: "Mods", sub: "Alle Mods, dein Bestand und Fundorte", group: "Ausrüstung" },
    { path: "missionen", title: "Missionen", sub: "Belohnungen je Rotation", group: "Welt & Missionen" },
    { path: "ressourcen", title: "Ressourcen", sub: "Wofür, woher, wo am besten farmen", group: "Welt & Missionen" },
    { path: "sternenkarte", title: "Sternenkarte", sub: "Welche Knoten dir noch fehlen", group: "Welt & Missionen" },
    { path: "syndikate", title: "Syndikate", sub: "Ränge und Tages-Ansehen", group: "Welt & Missionen" },
    { path: "wiedereinstieg", title: "Neuerungen", sub: "Was seit deiner Pause dazukam", group: "Geschichte", keys: "neu update seit du weg warst wiedereinstieg" },
  ];
  // Angemeldete Themenseiten (app/wissen*.js), die alten Seiten zuerst
  const topics = () => [...TOPICS, ...(window.WFHWissen?.list?.() || []).filter((t) => !TOPICS.some((x) => x.path === t.path))];
  const text = (v) => (typeof v === "function" ? v(api.wissen()) : v) || "";

  function tile(t) {
    return `<a class="wk-tile" href="#/${esc(t.path)}"><svg viewBox="0 0 24 24" aria-hidden="true">${t.icon || api.icons[t.path] || api.icons.news}</svg><span><b>${esc(t.title)}</b><small>${esc(text(t.sub))}</small></span></a>`;
  }
  function wikiPage() {
    const list = topics().filter((t) => t.tile !== false);
    const groups = GROUPS.map((g) => [g, list.filter((t) => (GROUPS.includes(t.group) ? t.group : "Spielmechanik") === g)]).filter(([, l]) => l.length);
    return `<div class="wk"><h1 class="ptitle">Was suchst du?</h1>
      <input id="wk-q" type="search" placeholder="Item, Mod, Mission, Relikt, Ressource …" aria-label="Im Wiki suchen" autocomplete="off" value="${esc(state.wikiQuery || "")}">
      <div id="wk-hits" aria-live="polite">${hitsHtml()}</div>
      <div id="wk-start"${(state.wikiQuery || "").trim().length > 1 ? " hidden" : ""}>${recentHtml()}
      <div class="wk-groups">${groups.map(([g, l]) => `<section><h2 class="moreh">${esc(g)}</h2><div class="wk-list">${l.map(tile).join("")}</div></section>`).join("")}</div></div></div>`;
  }

  // ---------- Suche über alles ----------
  // Bester Treffer zuerst: Name beginnt so, dann ein Wort beginnt so, dann irgendwo enthalten
  function score(q, ...names) {
    let best = 0;
    for (const n of names) {
      const s = String(n || "").toLowerCase(), at = s.indexOf(q);
      if (at < 0) continue;
      best = Math.max(best, s === q ? 4 : at === 0 ? 3 : /[\s(:-]/.test(s[at - 1]) ? 2 : 1);
    }
    return best;
  }
  function pick(list, q, names, max) {
    return list.map((x) => ({ x, s: score(q, ...names(x)) })).filter((r) => r.s)
      .sort((a, b) => b.s - a.s || String(names(a.x)[0]).length - String(names(b.x)[0]).length).slice(0, max);
  }
  // Alle Unterpunkte sind auch über die Suche erreichbar, mit Alltagswörtern dafür
  const PAGE_KEYS = {
    "#/bauen": "schmiede foundry bauen", "#/sell": "platin dukaten markt aufräumen", "#/relics": "void riss", "#/parts": "blaupausen bauteile", "#/live": "invasionen alarme risse",
    "#/kalender": "baro reset schiedsgericht", "#/mr": "mastery rang mr", "#/speichern": "github iphone schlüssel", "#/benachrichtigungen": "push", "#/fokus": "railjack drifter operator", "#/verlauf": "welle rückblick statistik",
  };
  function pages() {
    const own = Object.values(AREAS).flat().filter(([h, t, when]) => t !== "Übersicht" && has(when)).map(([h, t]) => ({ h, t, keys: PAGE_KEYS[h] }));
    const tops = topics().filter((t) => t.tile !== false && !own.some((o) => o.h === `#/${t.path}`)).map((t) => ({ h: `#/${t.path}`, t: t.title, keys: t.keys }));
    return [...own, ...tops, { h: "#/cockpit", t: "Cockpit" }, { h: "#/mastery", t: "Mastery" }];
  }
  function search(raw) {
    const q = raw.trim().toLowerCase();
    if (q.length < 2) return null;
    const out = [];
    const add = (name, rows, map) => { if (rows.length) out.push({ name, top: rows[0].s, rows: rows.map((r) => map(r.x)) }); };
    add("Items", pick(state.items, q, (i) => [i.name, i.de], 12), (i) => ({ h: api.itemHref(i.id), t: i.name, s: i.group, img: api.imgHtml(i) }));
    add("Mods", pick(state.mods || [], q, (m) => [m.de, m.n], 8), (m) => ({ h: api.modHref(m.id), t: m.de, s: m.n !== m.de ? m.n : "", tip: m.id }));
    add("Missionen", pick(Object.entries(state.missions?.nodes || {}).filter(([, n]) => n.d.length), q, ([, n]) => [n.n, api.nodeTypeDe(n)], 8), ([k, n]) => ({ h: api.missionHref(k), t: n.n, s: api.nodeTypeDe(n) }));
    add("Relikte", pick(Object.keys(state.relics || {}), q, (n) => [n], 8), (n) => ({ h: api.relicHref(n), t: n, s: "" }));
    add("Ressourcen", pick(Object.entries(api.resNames() || {}), q, ([en, de]) => [de, en], 8), ([en, de]) => ({ h: api.resHref(en), t: de, s: "" }));
    // Themenseiten dürfen eigene Treffer liefern: hits(api, q) → [{ h, t, s }], q ist kleingeschrieben
    for (const t of topics()) if (t.hits) { const rows = t.hits(api.wissen(), q) || []; if (rows.length) out.push({ name: t.title, top: score(q, ...rows.map((r) => r.t)), rows: rows.slice(0, 8) }); }
    add("Seiten", pick(pages(), q, (p) => [p.t, p.keys], 6), (p) => ({ h: p.h, t: p.t, s: "" }));
    return out.sort((a, b) => b.top - a.top);
  }
  function hitsHtml() {
    const res = search(state.wikiQuery || "");
    if (!res) return "";
    if (!res.length) return `<div class="empty">Nichts gefunden. Versuch es mit einem kürzeren Wort.</div>`;
    return res.map((g) => `<section class="wk-hit"><h2 class="moreh">${esc(g.name)}</h2><div class="wk-res">${g.rows.map((r) => `<a href="${esc(r.h)}"${r.tip ? ` data-modtip="${esc(r.tip)}"` : ""}>${r.img || ""}<span><b>${esc(r.t)}</b>${r.s ? `<small>${esc(r.s)}</small>` : ""}</span></a>`).join("")}</div></section>`).join("");
  }
  // Nur die Treffer neu zeichnen, damit das Suchfeld beim Tippen den Fokus behält
  function refresh() {
    const hits = document.getElementById("wk-hits");
    if (!hits) return;
    hits.innerHTML = hitsHtml();
    document.getElementById("wk-start").hidden = !!hits.innerHTML;
  }
  const typing = () => document.activeElement?.id === "wk-q";
  function focusSearch() {
    if (here() !== "#/wiki") { state.wikiQuery = ""; location.hash = "#/wiki"; }
    setTimeout(() => { const q = document.getElementById("wk-q"); q?.focus(); q?.select(); }, 60);
  }

  // ---------- Zuletzt angesehen ----------
  const RECENT = "wfh.recent";
  const recent = () => { try { return JSON.parse(localStorage.getItem(RECENT)) || []; } catch { return []; } };
  function visited(kind, title) {
    if (!["i", "r", "m", "mod", "res", "topic"].includes(kind) || !title) return;
    const h = location.hash;
    if (recent()[0]?.h === h) return;
    try { localStorage.setItem(RECENT, JSON.stringify([{ h, t: title }, ...recent().filter((x) => x.h !== h)].slice(0, 8))); } catch { /* privater Modus */ }
  }
  function recentHtml() {
    const l = recent();
    return l.length ? `<section class="wk-recent"><h2 class="moreh">Zuletzt angesehen</h2><div class="linkrow small">${l.map((x) => `<a class="pill" href="${esc(x.h)}">${esc(x.t)}</a>`).join("")}</div></section>` : "";
  }

  // ---------- Mehr: nur noch Bestand und Einstellungen ----------
  function morePage(T) {
    const row = ([h, t, s, badge]) => `<a class="wk-tile" href="${h}"${h === "#news" ? " data-news" : ""}><svg viewBox="0 0 24 24" aria-hidden="true">${api.icons[h.replace(/^#\/?/, "")] || api.icons.news}</svg><span><b>${esc(t)}</b><small>${esc(s)}</small></span>${badge ? `<i class="wk-badge">${esc(badge)}</i>` : ""}</a>`;
    return `<h1 class="ptitle">Mehr</h1><div class="wk-groups">${T.map(([g, l]) => `<section><h2 class="moreh">${g}</h2><div class="wk-list">${l.map(row).join("")}</div></section>`).join("")}</div>`;
  }

  // Klick auf „Wiki“ fängt frisch an, „Zurück“ behält die Suche
  document.addEventListener("click", (e) => {
    if (!e.target.closest('a[href="#/wiki"]')) return;
    state.wikiQuery = "";
    if (here() === "#/wiki") { document.getElementById("wk-q").value = ""; refresh(); }
  });
  document.addEventListener("input", (e) => { if (e.target.id === "wk-q") { state.wikiQuery = e.target.value; refresh(); } });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.id === "wk-q") { const a = document.querySelector("#wk-hits a"); if (a) { e.preventDefault(); location.hash = a.getAttribute("href"); } }
  });
  window.WFHNav = { focusSearch, last: () => lastPage };
  return { routed, isTop, wikiPage, morePage, refresh, typing, visited };
};
