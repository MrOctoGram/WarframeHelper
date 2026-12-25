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
  // Bewertung, Tippfehler und englische Begriffe: app/suche.js
  const SU = window.WFHSuche;
  // Alle Unterpunkte sind auch über die Suche erreichbar, mit Alltagswörtern dafür
  const PAGE_KEYS = {
    "#/bauen": "schmiede foundry bauen", "#/sell": "platin dukaten markt aufräumen", "#/relics": "void riss", "#/parts": "blaupausen bauteile", "#/live": "invasionen alarme risse",
    "#/kalender": "baro reset schiedsgericht", "#/mr": "mastery rang mr", "#/speichern": "github iphone schlüssel", "#/benachrichtigungen": "push", "#/fokus": "railjack drifter operator", "#/verlauf": "welle rückblick statistik",
  };
  // Unterseiten, die sonst nur über ihre Übersicht zu finden wären: [Adresse, Titel, Suchwörter, Zusatz]
  const DEEP = [
    ["#/mech/stahlpfad", "Der Stählerne Pfad", "stahlpfad steel path stahlessenz teshin akolythen"],
    ["#/mech/orbis", "Orbis-Mütter", "profit-taker profiteintreiber exploiter ausbeuter orb vallis heist fortuna"],
    ["#/mech/eidolon", "Eidolon-Jagd", "teralyst gantulyst hydrolyst tridolon cetus"],
    ["#/mech/lich", "Kuva Lich", "requiem murmeln larvling"],
    ["#/mech/schwester", "Schwester von Parvos", "sister tenet"],
    ["#/mech/coda", "Technocyte Coda", "antivirus höllvania"],
    ["#/mech/risse", "Void-Risse und Relikte", "void fissure relikt öffnen prime teile"],
    ["#/mech/parazon", "Parazon und Gnadenstoß", "mercy hacken"],
    ["#/endgame/stahlpfad", "Stahlpfad: Woche und Belohnungen", "steel path stählerner", "Endgame"],
    ["#/endgame/archon", "Archon-Jagd", "archon hunt splitter scherbe boreal amar nira", "Endgame"],
    ["#/endgame/netzellen", "Netzellen", "netracell netracells", "Endgame"],
    ["#/endgame/archimedea", "Archimedea", "deep temporal elite tiefe", "Endgame"],
    ["#/lich/kuva", "Kuva-Waffen", "lich", "Waffen"], ["#/lich/schwestern", "Tenet-Waffen", "sister schwester parvos", "Waffen"],
    ["#/lich/coda", "Coda-Waffen", "technocyte", "Waffen"], ["#/lich/inkarnon", "Inkarnon", "incarnon genesis circuit", "Waffen"],
    ["#/welten/cetus", "Cetus und die Ebenen von Eidolon", "plains poe ostron", "Offene Welt"], ["#/welten/fortuna", "Fortuna und das Orbis-Tal", "orb vallis solaris", "Offene Welt"],
    ["#/welten/deimos", "Nekralisk und der Kambion-Drift", "necralisk cambion entrati", "Offene Welt"], ["#/welten/zariman", "Zariman", "chrysalith festung holdfasts", "Offene Welt"],
    ["#/welten/hoellvania", "Höllvania", "1999 hex", "Offene Welt"], ["#/welten/duviri", "Duviri", "paradox circuit drifter", "Offene Welt"],
  ];
  function pages() {
    const own = Object.values(AREAS).flat().filter(([h, t, when]) => t !== "Übersicht" && has(when)).map(([h, t]) => ({ h, t, keys: PAGE_KEYS[h] }));
    const tops = topics().filter((t) => t.tile !== false && !own.some((o) => o.h === `#/${t.path}`)).map((t) => ({ h: `#/${t.path}`, t: t.title, keys: t.keys }));
    return [...own, ...tops, { h: "#/cockpit", t: "Cockpit" }, { h: "#/mastery", t: "Mastery" }, ...DEEP.map(([h, t, keys, s]) => ({ h, t, keys, s: s || "Anleitung" }))];
  }
  // Themenseiten liefern Treffer über hits(api, wort) → [{ h, t, s }], wort ist kleingeschrieben. Jedes Wort wird einzeln
  // gefragt, übrig bleibt, was zu allen passt.
  function topicHits(t, q, raw) {
    const words = raw.toLowerCase().split(/\s+/).filter(Boolean);
    const toks = q.toks.map((vs, i) => (q.toks.length === words.length ? [...new Set([words[i], ...vs])] : vs));
    // „arkanum energie“: Das erste Wort meint die Seite selbst, gesucht wird das zweite
    const title = SU.norm(t.title);
    const own = toks.length > 1 ? toks.filter((vs) => !vs.some((v) => v.length > 4 && title.startsWith(v.slice(0, 5)))) : toks;
    let rows = null;
    for (const vs of own) {
      const found = new Map(vs.flatMap((v) => t.hits(api.wissen(), v) || []).map((r) => [r.h, r]));
      rows = rows ? rows.filter((r) => found.has(r.h)) : [...found.values()];
      if (!rows.length) return [];
    }
    return (rows || []).map((r) => ({ ...r, s0: SU.score(q, r.t) })).sort((a, b) => b.s0 - a.s0 || a.t.length - b.t.length);
  }
  // Bauteile: nur wenn ein Wort wirklich das Teil meint („Ember Prime Systeme“, „Neuroptik“), fehlende zuerst
  function partHits(q) {
    const isPart = (p) => q.toks.some((vs) => vs.some((v) => v.length > 3 && SU.norm(`${api.partDe(p)} ${p.part}`).includes(v)));
    const st = api.itemStatusMap(), rows = [];
    for (const i of state.items) for (const p of api.partsOf(i)) {
      if (!isPart(p)) continue;
      const s = SU.score(q, `${i.name} ${api.partDe(p)}`, p.part);
      if (!s) continue;
      const open = st[i.id]?.status === "missing", have = api.partHas(i.id, p) >= (p.count || 1);
      rows.push({ i, p, s, n: open && !have ? 0 : open ? 1 : 2 });
    }
    return rows.sort((a, b) => (q.toks.length > 1 ? b.s - a.s : 0) || a.n - b.n || a.i.name.length - b.i.name.length).slice(0, 8);
  }
  function searchOnce(raw) {
    const q = SU.query(raw);
    const out = [];
    const add = (name, rows, map, plus = 0) => { if (rows.length) out.push({ name, top: rows[0].s + plus, rows: rows.map((r) => map(r.x)) }); };
    const pick = (list, names, max) => SU.pick(list, q, names, max);
    add("Items", pick(state.items, (i) => [i.name, i.de], 12), (i) => ({ h: api.itemHref(i.id), t: i.name, s: i.group, img: api.imgHtml(i) }));
    // „nekros build“: Builds zuerst. Ohne das Wort stehen sie hinter dem Item selbst.
    add("Builds", pick(window.WFHBuilds?.search?.() || [], (b) => [b.t, b.item, b.keys], 8), (b) => b, q.build ? 5 : -0.05);
    const parts = partHits(q);
    if (parts.length) out.push({ name: "Teile", top: parts[0].s + 0.1, rows: parts.map(({ i, p, n }) => ({ h: api.partHref(i.id, p.part), t: `${i.name} ${api.partDe(p)}`, s: ["fehlt dir", "hast du", "Item schon erledigt"][n] })) });
    add("Mods", pick(state.mods || [], (m) => [m.de, m.n], 8), (m) => ({ h: api.modHref(m.id), t: m.de, s: m.n !== m.de ? m.n : "", tip: m.id }));
    add("Missionen", pick(Object.entries(state.missions?.nodes || {}).filter(([, n]) => n.d.length), ([, n]) => [n.n, api.nodeTypeDe(n)], 8), ([k, n]) => ({ h: api.missionHref(k), t: n.n, s: api.nodeTypeDe(n) }));
    add("Relikte", pick(Object.keys(state.relics || {}), (n) => [n], 8), (n) => ({ h: api.relicHref(n), t: n, s: "" }));
    add("Ressourcen", pick(Object.entries(api.resNames() || {}), ([en, de]) => [de, en], 8), ([en, de]) => ({ h: api.resHref(en), t: de, s: "" }));
    const seen = new Set();
    for (const t of topics()) if (t.hits) {
      const rows = topicHits(t, q, raw);
      if (!rows.length) continue;
      rows.forEach((r) => seen.add(r.h));
      out.push({ name: t.title, top: rows[0].s0, rows: rows.slice(0, 8) });
    }
    add("Seiten", pick(pages().filter((p) => !seen.has(p.h)), (p) => [p.t, p.keys], 6), (p) => ({ h: p.h, t: p.t, s: p.s || "" }));
    return out.sort((a, b) => b.top - a.top);
  }
  let vocab = null, vocabKey = "";
  function words() {
    const key = [state.items.length, (state.mods || []).length, !!state.missions].join();
    if (key !== vocabKey) {
      vocabKey = key;
      vocab = SU.words([...state.items.flatMap((i) => [i.name, i.de]), ...(state.mods || []).flatMap((m) => [m.de, m.n]), ...Object.values(state.missions?.nodes || {}).map((n) => n.n),
        ...Object.entries(api.resNames() || {}).flat(), ...pages().flatMap((p) => [p.t, p.keys]), "Neuroptik Systeme Chassis Blaupause Lauf Gehäuse Schaft Klinge Griff"]);
    }
    return vocab;
  }
  function search(raw) {
    if (SU.norm(raw).length < 2) return null;
    let groups = searchOnce(raw), fixed = null;
    if (!groups.length) {
      fixed = SU.correct(raw, words());
      if (fixed) groups = searchOnce(fixed);
    }
    return { groups, fixed: groups.length ? fixed : null };
  }
  function hitsHtml(raw = state.wikiQuery || "") {
    const res = search(raw);
    if (!res) return "";
    if (!res.groups.length) return `<div class="empty">Nichts gefunden. Versuch es mit einem kürzeren Wort.</div>`;
    return (res.fixed ? `<p class="m wk-fixed">Treffer für <b>${esc(res.fixed)}</b></p>` : "") +
      res.groups.map((g) => `<section class="wk-hit"><h2 class="moreh">${esc(g.name)}</h2><div class="wk-res">${g.rows.map((r) => `<a href="${esc(r.h)}"${r.tip ? ` data-modtip="${esc(r.tip)}"` : ""}>${r.img || ""}<span><b>${esc(r.t)}</b>${r.s ? `<small>${esc(r.s)}</small>` : ""}</span></a>`).join("")}</div></section>`).join("");
  }
  // Nur die Treffer neu zeichnen, damit das Suchfeld beim Tippen den Fokus behält
  function refresh() {
    const hits = document.getElementById("wk-hits");
    if (!hits) return;
    hits.innerHTML = hitsHtml();
    document.getElementById("wk-start").hidden = !!hits.innerHTML;
    mark(hits, 0);
  }
  const typing = () => document.activeElement?.id === "wk-q";
  const mouse = () => matchMedia("(hover: hover) and (pointer: fine)").matches;

  // Pfeiltasten: der gewählte Treffer ist hervorgehoben, Enter öffnet ihn
  function mark(box, n) {
    const l = [...box.querySelectorAll("a")];
    l.forEach((a, i) => a.classList.toggle("sel", i === n));
    return l[n];
  }
  function keys(e, box) {
    const l = [...box.querySelectorAll("a")];
    if (!l.length || e.isComposing) return;
    const at = l.findIndex((a) => a.classList.contains("sel"));
    if (e.key === "Enter") { e.preventDefault(); closeFind(); location.hash = l[Math.max(0, at)].getAttribute("href"); return; }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    // Treffer stehen am PC in Spalten: nach der sichtbaren Lage gehen, nicht nach der Liste
    const cur = l[at]?.getBoundingClientRect();
    let to = 0;
    if (cur) {
      const down = e.key === "ArrowDown";
      const c = l.map((a, i) => ({ i, r: a.getBoundingClientRect() })).filter(({ r }) => (down ? r.top > cur.top + 4 : r.top < cur.top - 4))
        .sort((a, b) => (down ? a.r.top - b.r.top : b.r.top - a.r.top) || Math.abs(a.r.left - cur.left) - Math.abs(b.r.left - cur.left));
      to = c.length ? c[0].i : at;
    }
    mark(box, to)?.scrollIntoView({ block: "nearest" });
  }

  // ---------- Suchfenster: auf jeder Seite und im Cockpit ----------
  let find = null;
  function openFind() {
    if (here() === "#/wiki" || !location.hash) { const q = document.getElementById("wk-q"); if (q) { window.scrollTo(0, 0); q.focus(); q.select(); return; } }
    api.loadMods();
    if (!find) {
      find = document.createElement("div");
      find.className = "gs";
      find.innerHTML = `<div class="gs-box" role="dialog" aria-modal="true" aria-label="Suche"><div class="gs-top"><input id="gs-q" type="search" placeholder="Item, Build, Mod, Mission, Relikt …" aria-label="Alles durchsuchen" autocomplete="off" enterkeyhint="go"><button type="button" class="mini" data-gsclose>Schließen</button></div><div id="gs-hits" aria-live="polite"></div></div>`;
      document.body.appendChild(find);
    }
    find.hidden = false;
    document.body.classList.add("gs-open");
    const q = document.getElementById("gs-q");
    q.value = "";
    drawFind();
    q.focus();
  }
  function closeFind() {
    if (!find || find.hidden) return;
    find.hidden = true;
    document.body.classList.remove("gs-open");
  }
  function drawFind() {
    const box = document.getElementById("gs-hits");
    box.innerHTML = hitsHtml(document.getElementById("gs-q").value) || recentHtml() || `<p class="m">Tipp einen Namen ein. Auch Teile, Builds und Seiten der App werden gefunden.</p>`;
    box.scrollTop = 0;
    mark(box, 0);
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
  document.addEventListener("input", (e) => {
    if (e.target.id === "wk-q") { state.wikiQuery = e.target.value; refresh(); }
    if (e.target.id === "gs-q") drawFind();
  });
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openFind(); return; }
    if (e.target.id === "wk-q") keys(e, document.getElementById("wk-hits"));
    if (!find || find.hidden) return;
    // Fenster offen: Esc schließt nur das Fenster, nicht auch das Cockpit dahinter
    if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); closeFind(); return; }
    if (e.target.id === "gs-q") keys(e, document.getElementById("gs-hits"));
  }, true);
  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-find]")) { openFind(); return; }
    if (find && !find.hidden && (e.target === find || e.target.closest("[data-gsclose], #gs-hits a"))) closeFind();
  });
  window.addEventListener("hashchange", closeFind);
  // Am PC steht der Cursor auf der Wiki-Startseite gleich im Suchfeld
  function entered() { if (mouse()) document.getElementById("wk-q")?.focus({ preventScroll: true }); }
  window.WFHNav = { find: openFind, last: () => lastPage };
  return { routed, isTop, wikiPage, morePage, refresh, typing, visited, entered };
};
