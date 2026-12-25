// WarframeHelper: Build-Sammlung.
// Eigene Builds pro Frame/Waffe (Mods mit Rang und Polarität, Arkana, Notiz, Overframe-Link),
// Kapazitäts-Rechnung, Hinweis auf fehlende Mods, Teil-Code/Link und Vorschläge zum Übernehmen.
// Gespeichert in owned-parts.json unter "builds" (localStorage + Erweiterung, Branch "data").
// Overframe wird NICHT ausgelesen, es gibt nur Links auf die Suche dort.
window.WFHBuilds = (() => {
  "use strict";
  let A = null; // Schnittstelle zu app.js (state, Hilfsfunktionen)
  const S = () => A.state;

  const BASE_CAP = 30;
  const POLS = ["", "Madurai", "Vazarin", "Naramon", "Zenurik", "Unairu", "Penjaga", "Umbra", "Universal"];
  const POL_NAME = { "": "keine", Madurai: "Madurai (V)", Vazarin: "Vazarin (D)", Naramon: "Naramon (—)", Zenurik: "Zenurik (=)", Unairu: "Unairu (Ψ)", Penjaga: "Penjaga (Π)", Umbra: "Umbra", Universal: "Universal (Omni)" };
  const ARC_RANK_MAX = 5;

  // Slot-Aufbau je Item-Gruppe
  function layout(item) {
    const g = item?.group;
    if (g === "Warframes") return { special: "aura", ex: true, n: 8, kinds: ["Warframe"], arcs: 2, arcKinds: ["Warframe"] };
    if (g === "Primär") return { ex: true, n: 8, kinds: ["Primär"], arcs: 1, arcKinds: ["Primär"] };
    if (g === "Sekundär") return { ex: true, n: 8, kinds: ["Sekundär"], arcs: 1, arcKinds: ["Sekundär"] };
    if (g === "Nahkampf") return { special: "stance", ex: true, n: 8, kinds: ["Nahkampf"], arcs: 1, arcKinds: ["Nahkampf"] };
    if (g === "Begleiter") return { n: 10, kinds: ["Begleiter"], arcs: 0 };
    if (g === "Begleiterwaffen") return { n: 8, kinds: ["Primär", "Sekundär", "Nahkampf", "Begleiter"], arcs: 0 };
    if (g === "Archwing") return { n: 8, kinds: ["Archwing"], arcs: 0 };
    if (g === "Necramechs") return { n: 12, kinds: ["Necramech"], arcs: 0 };
    if (g === "Amps") return { n: 0, kinds: [], arcs: 2, arcKinds: ["Amp", "Operator"] };
    if (g === "Modular") return { ex: true, n: 8, kinds: ["Primär", "Sekundär", "Nahkampf"], arcs: 1, arcKinds: ["Zaw", "Kitgun"] };
    return { n: 8, kinds: [], arcs: 0 };
  }
  const slotKeys = (L) => [...(L.special ? [L.special] : []), ...(L.ex ? ["ex"] : []), ...Array.from({ length: L.n }, (_, k) => String(k))];
  const slotLabel = (k) => (k === "aura" ? "Aura" : k === "stance" ? "Haltung" : k === "ex" ? "Exilus" : `Slot ${Number(k) + 1}`);

  // Vorschläge (Claudes Standard-Setups aus dem Meta-Build-Thread vom 11.12.2026)
  const STARTERS = [
    {
      key: "equinox-maim", item: "Equinox", name: "Maim: einschalten und stehen",
      note: "Maim ist ein Toggle: 50 Energie zum Start, danach Verbrauch pro Sekunde. Gegner in der Aura laden Schaden auf, beim Ausschalten entlädt er sich als Slash-Welle. Reichweite und Effizienz zählen, Stärke ist fast egal. Vor leerer Energie ausschalten, sonst keine Explosion. Ohne Primed Fluss geht auch normaler Fluss.",
      url: "https://overframe.gg/build/268074/equinox-prime/maim/",
      mods: { aura: "Energy Siphon", ex: "Power Drift", 0: "Primed Flow", 1: "Streamline", 2: "Primed Continuity", 3: "Stretch", 4: "Augur Reach", 5: "Vitality", 6: "Adaptation", 7: "Overextended" },
      arcs: ["Arcane Energize", "Molt Augmented"],
    },
    {
      key: "nekros-desecrate", item: "Nekros", name: "Entweihen: Beute-Farmer", // Anleitung dazu: data/build-guides.json
      note: "Entweihen einschalten und anlassen. Mit Ausrauben kostet es Gesundheit statt Energie, die Gesundheitskugeln der Leichen geben beides zurück (Gleichgewicht). Ideal für Überleben.",
      mods: { aura: "Rejuvenation", ex: "Cunning Drift", 0: "Despoil", 1: "Equilibrium", 2: "Primed Flow", 3: "Stretch", 4: "Augur Reach", 5: "Vitality", 6: "Adaptation", 7: "Health Conversion" },
      arcs: ["Arcane Blessing", "Molt Augmented"],
    },
    {
      key: "octavia-afk", item: "Octavia", name: "Mallet: hinstellen, unsichtbar bleiben",
      note: "Mallet und Resonator hinstellen, mit Metronom (ducken) unsichtbar werden, die Gegner sterben am Mallet. Fähigkeiten sind billig, Arkana: Antrieb reicht für Energie.",
      mods: { aura: "Corrosive Projection", ex: "Power Drift", 0: "Primed Continuity", 1: "Narrow Minded", 2: "Augur Reach", 3: "Stretch", 4: "Intensify", 5: "Streamline", 6: "Vitality", 7: "Adaptation" },
      arcs: ["Arcane Energize", "Molt Augmented"],
    },
  ];

  // ---------- Daten ----------
  let arcanes = null, arcLoading = false;
  function loadArcanes() {
    if (arcanes || arcLoading) return;
    arcLoading = true;
    fetch(`data/arcanes.json?v=${window.WFH_V}`).then((r) => r.json()).then((d) => { arcanes = d.arcanes; rerender(); }).catch(() => { arcLoading = false; });
  }
  // Top-Builds von Overframe (data/top-builds.json, Texte auf Deutsch) + offizielle DE-Fähigkeitsnamen (data/abilities.json)
  let tops = null, abil = null, guides = null, guideMods = {}, guideFill = {}, topLoading = false;
  function loadTops() {
    if (topLoading) return;
    topLoading = true;
    fetch(`data/top-builds.json?v=${window.WFH_V}`).then((r) => r.json()).then((d) => { tops = d.builds || []; rerender(); }).catch(() => { tops = []; });
    fetch(`data/abilities.json?v=${window.WFH_V}`).then((r) => r.json()).then((d) => { abil = d.frames || {}; rerender(); }).catch(() => { abil = {}; });
    fetch(`data/build-guides.json?v=${window.WFH_V}`).then((r) => r.json()).then((d) => { guides = d.guides || {}; guideMods = d.mods || {}; guideFill = d.fill || {}; rerender(); }).catch(() => { guides = {}; rerender(); });
  }
  const allStarters = () => [...(tops || []), ...STARTERS];
  const builds = () => (S().parts.builds ||= {});
  const modIdx = () => {
    if (!S().mods) return null;
    if (modIdx.src !== S().mods) {
      modIdx.src = S().mods;
      modIdx.byId = {}; modIdx.byName = {};
      const cc = {};
      for (const m of S().mods) { modIdx.byId[m.id] = m; if (!modIdx.byName[m.n]) modIdx.byName[m.n] = m; if (m.c) cc[m.c] = (cc[m.c] || 0) + 1; }
      modIdx.generic = new Set(Object.keys(cc).filter((c) => cc[c] >= 4));
    }
    return modIdx;
  };
  const arcById = (id) => arcanes?.find((a) => a.id === id);
  const itemOf = (b) => A.byId()[b.item];
  const baseName = (n) => n.replace(/ (Prime|Umbra)$/, "");
  const frameNames = () => (frameNames.v ||= new Set(S().items.filter((i) => i.group === "Warframes").map((i) => baseName(i.name))));

  function save(noRender) {
    A.touchParts(noRender);
    if (noRender) setTimeout(syncLine, 2600);
  }
  function syncLine() { const el = document.getElementById("b-sync"); if (el) el.innerHTML = S().partsSync || ""; }
  function rerender() { if (S().page?.kind?.startsWith("b") || S().view === "builds" || ["i", "m", "mod", "topic"].includes(S().page?.kind)) A.render(); if (pick) renderPick(); }
  const newId = () => "b" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

  function createBuild(itemId, data = {}) {
    const id = newId();
    const now = new Date().toISOString();
    builds()[id] = { item: itemId, name: data.name || "Mein Build", note: data.note || "", url: data.url || "", mods: data.mods || {}, pol: data.pol || {}, arcs: data.arcs || [], cap: data.cap ?? 60, from: data.from || "", at: now, up: now };
    save();
    return id;
  }
  function update(id, fn, noRender) {
    const b = builds()[id];
    if (!b) return;
    fn(b);
    b.up = new Date().toISOString();
    save(noRender);
  }

  // ---------- Kapazität ----------
  function modCost(m, rank, slot, pol) {
    if (!m) return 0;
    const raw = Math.abs(m.dr ?? 0) + rank;
    const match = pol && (pol === "Universal" || pol === m.p);
    if (slot === "aura" || slot === "stance") { // Aura/Haltung geben Kapazität
      return -(match ? raw * 2 : pol ? Math.floor(raw * 0.75) : raw);
    }
    if (!pol) return raw;
    return match ? Math.ceil(raw / 2) : Math.round(raw * 1.25);
  }
  function calc(b) {
    const idx = modIdx();
    const L = layout(itemOf(b));
    let used = 0, bonus = 0, forma = 0;
    const rows = {};
    for (const k of slotKeys(L)) {
      const s = b.mods[k];
      const m = s && idx?.byId[s.id];
      const pol = b.pol[k] || "";
      if (pol) forma++;
      const c = modCost(m, s?.r ?? 0, k, pol);
      if (c < 0) bonus -= c; else used += c;
      rows[k] = { s, m, pol, cost: c };
    }
    const cap = (b.cap ?? 60) + bonus;
    return { L, rows, used, cap, free: cap - used, forma };
  }
  // Polaritäten vorschlagen: Aura/Haltung immer passend, danach die teuersten Mods, bis es passt.
  function suggestPolarity(id) {
    update(id, (b) => {
      const idx = modIdx();
      const L = layout(itemOf(b));
      for (const k of ["aura", "stance"]) { const m = b.mods[k] && idx.byId[b.mods[k].id]; if (m && !b.pol[k]) b.pol[k] = m.p; }
      for (let guard = 0; guard < 12 && calc(b).free < 0; guard++) {
        let best = null, gain = 0;
        for (const k of slotKeys(L)) {
          if (k === "aura" || k === "stance" || b.pol[k]) continue;
          const s = b.mods[k], m = s && idx.byId[s.id];
          if (!m || !m.p) continue;
          const g = modCost(m, s.r, k, "") - modCost(m, s.r, k, m.p);
          if (g > gain) { gain = g; best = [k, m.p]; }
        }
        if (!best) break;
        b.pol[best[0]] = best[1];
      }
    });
  }

  // ---------- Fehlende Mods ----------
  const hasInventory = () => Object.keys(S().parts.mods || {}).length > 0;
  function missing(b) {
    const idx = modIdx();
    if (!idx) return { miss: [], notMax: [] };
    const miss = [], notMax = [];
    for (const s of Object.values(b.mods)) {
      const m = idx.byId[s.id];
      if (!m) continue;
      if (!A.modCount(m.id)) miss.push(m);
      else if (s.r >= m.max && m.max > 0 && !A.modMaxed(m.id)) notMax.push(m);
    }
    return { miss, notMax };
  }

  // ---------- Build-Werte (app/buildstats.js, Grundwerte data/stats.json) ----------
  let baseStats = null, statsLoading = false;
  function loadStats() {
    if (baseStats || statsLoading) return;
    statsLoading = true;
    fetch(`data/stats.json?v=${window.WFH_V}`).then((r) => r.json()).then((d) => { baseStats = d.stats || {}; rerender(); }).catch(() => { baseStats = {}; rerender(); });
  }
  const STAT_ORDER = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "ex", "aura", "stance"];
  function modList(b) {
    const idx = modIdx();
    if (!idx) return [];
    return STAT_ORDER.filter((k) => b.mods[k]).map((k) => { const m = idx.byId[b.mods[k].id]; return m && { st: m.st || [], max: m.max || 0, r: b.mods[k].r ?? 0, n: m.de }; }).filter(Boolean);
  }
  // Ergebnis für einen Build: Warframe- oder Waffenwerte (null bei Begleitern, Archwing usw.)
  function buildStats(b) {
    const it = itemOf(b);
    if (!it || !window.WFHStats) return null;
    loadStats();
    const base = baseStats?.[it.id];
    if (it.group === "Warframes") return WFHStats.frame(base, modList(b));
    if (["Primär", "Sekundär", "Nahkampf"].includes(it.group)) return WFHStats.weapon(base, modList(b));
    return null;
  }
  const pctTxt = (v, d = 0) => `${(v * 100).toFixed(d).replace(".", ",")} %`;
  const numTxt = (v, d = 1) => (Math.abs(v) >= 100 ? Math.round(v).toLocaleString("de-DE") : v.toFixed(d).replace(".", ",").replace(/,0$/, ""));
  const signed = (v) => (v > 0 ? "+" : "") + numTxt(v);
  function statsHtml(b) {
    const x = buildStats(b);
    if (!x) return "";
    if (!baseStats) return `<section class="bstats"><h3>Build-Werte</h3><div class="m">Lade Grundwerte …</div></section>`;
    const extra = Object.entries(x.other || {}).filter(([, v]) => v);
    const extraHtml = extra.length ? `<div class="bst-extra">${extra.map(([k, v]) => `<span class="tag">${signed(v)}${k.endsWith(" %") ? " %" : ""} ${esc(k.replace(/ %$/, ""))}</span>`).join("")}</div>` : "";
    const condHtml = x.cond?.length ? `<details class="bst-cond"><summary>${x.cond.length} Effekt${x.cond.length > 1 ? "e" : ""} mit Bedingung</summary><ul>${x.cond.map((c) => `<li>${A.elemText(c.text)}${c.full ? "" : ` <small class="m">(Wert auf Maximalrang)</small>`}</li>`).join("")}</ul></details>` : "";
    if (x.kind === "frame") {
      const G = [["str", "Stärke", "Mehr Schaden, Heilung, Buffs"], ["dur", "Dauer", "Wie lange Fähigkeiten halten"], ["rng", "Reichweite", "Radius und Reichweite"], ["eff", "Effizienz", "Weniger Energiekosten, max. 175 %"]];
      const gauge = ([k, n, tip]) => {
        const v = x.abil[k];
        const w = Math.min(100, (v / 3) * 100);
        const cls = v > 1.005 ? "up" : v < 0.995 ? "down" : "";
        const capped = k === "eff" && x.effRaw > 1.75 ? ` <small>(Rest verpufft, ${pctTxt(x.effRaw)})</small>` : "";
        return `<div class="bst-g ${cls}" title="${tip}"><div class="bst-gh"><span>${n}</span><b>${pctTxt(v)}</b></div>
          <div class="bst-bar"><i style="width:${w.toFixed(1)}%"></i><s style="left:${(100 / 3).toFixed(2)}%"></s></div>${capped}</div>`;
      };
      const V = [["h", "Gesundheit"], ["s", "Schilde"], ["a", "Rüstung"], ["e", "Energie"]];
      return `<section class="bstats"><h3>Build-Werte</h3><div class="bst-gauges">${G.map(gauge).join("")}</div>
        ${x.vit ? `<div class="bst-vit">${V.map(([k, n]) => `<div><small>${n}</small><b>${x.vit[k].toLocaleString("de-DE")}</b></div>`).join("")}</div><div class="m">Grundwerte aus den Spieldaten (Rang 30), ohne Arkana, Archon-Scherben und Helminth.</div>` : ""}
        ${extraHtml}${condHtml}</section>`;
    }
    if (x.noBase) return `<section class="bstats"><h3>Build-Werte</h3><div class="m">Für diese Waffe fehlen Grundwerte.</div>${extraHtml}${condHtml}</section>`;
    const parts = Object.entries(x.dmg).filter(([, v]) => v > 0.05).sort((a, b) => b[1] - a[1]);
    const chip = (t) => (window.WFElem ? WFElem.chip(t) : esc(t));
    const facs = Object.values(A.factions || {}).map((f) => ({ f, fit: WFHStats.factionFit(x.elements, f.weak, f.res || []) })).filter((o) => o.fit.score > 0);
    const rows = [
      ["Schaden pro Treffer", numTxt(x.total)],
      ["Krit. Chance", pctTxt(x.cc, x.cc < 0.1 ? 1 : 0)],
      ["Krit. Multiplikator", `${numTxt(x.cd, 2)}×`],
      ["Statuschance", pctTxt(x.sc, x.sc < 0.1 ? 1 : 0)],
      [x.melee ? "Angriffsgeschw." : "Feuerrate", numTxt(x.fr, 2)],
      ...(x.melee ? [] : [["Mehrfachschuss", `${numTxt(x.ms, 2)}×`], ["Magazin", x.mag ?? "–"], ["Nachladen", x.rl ? `${numTxt(x.rl, 2)} s` : "–"]]),
    ];
    const gain = x.baseDps > 0 ? Math.round((x.dps / x.baseDps - 1) * 100) : 0;
    return `<section class="bstats"><h3>Build-Werte</h3>
      <div class="bst-dps"><small>Ø Schaden pro Sekunde (grob, ohne Nachladen und Status)</small><b data-count="${Math.round(x.dps)}">${Math.round(x.dps).toLocaleString("de-DE")}</b>${gain ? `<span class="tag ${gain > 0 ? "ok" : ""}">${gain > 0 ? "+" : ""}${gain.toLocaleString("de-DE")} % durch Mods</span>` : ""}</div>
      <div class="bst-dmg">${parts.map(([t, v]) => `<div class="bst-el"><span>${chip(t)}</span><b>${numTxt(v)}</b><i style="width:${((v / x.total) * 100).toFixed(1)}%"></i></div>`).join("")}</div>
      <div class="bst-rows">${rows.map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join("")}</div>
      ${facs.length ? `<div class="bst-fit">Stark gegen ${facs.sort((a, b) => b.fit.score - a.fit.score).map((o) => `<b>${esc(o.f.n)}</b>`).join(", ")}</div>` : x.elements.length ? "" : `<div class="m">Noch kein Element-Mod drin.</div>`}
      ${extraHtml}${condHtml}</section>`;
  }
  // Elemente eines Builds (für Missions-Tipps)
  function elementsOf(b) { const x = buildStats(b); return x && x.kind === "weapon" ? x.elements || [] : null; }

  // ---------- Ausrüstung zur Mission ----------
  // f = Fraktion aus app.js FACTIONS ({n, weak, res}); type = Missionstyp (englisch, z. B. Survival)
  const LOOT_FRAMES = /^(Nekros|Khora|Hydroid|Atlas|Ivara)/;
  function loadout(f, type) {
    loadStats();
    const mine = Object.entries(builds()).map(([id, b]) => ({ id, b, it: itemOf(b) })).filter((o) => o.it);
    const weapons = [], frames = [];
    for (const o of mine) {
      if (o.it.group === "Warframes") { frames.push(o); continue; }
      const el = elementsOf(o.b);
      if (!el) continue;
      const fit = f ? WFHStats.factionFit(el, f.weak, f.res || []) : { score: 0, good: [], bad: [] };
      const tips = f && fit.good.length === 0 ? WFHStats.suggestElement(el, f.weak) : [];
      weapons.push({ ...o, el, fit, tips });
    }
    weapons.sort((a, b) => b.fit.score - a.fit.score || (b.b.up || "").localeCompare(a.b.up || ""));
    const loot = /Survival|Defense|Überleben|Verteidigung/.test(type || "");
    frames.sort((a, b) => (loot ? Number(LOOT_FRAMES.test(b.it.name)) - Number(LOOT_FRAMES.test(a.it.name)) : 0) || (b.b.up || "").localeCompare(a.b.up || ""));
    return { weapons, frames, loot };
  }
  function loadoutHtml(f, type) {
    if (!window.WFHStats) return "";
    const lo = loadout(f, type);
    if (!lo.weapons.length && !lo.frames.length) return `<section class="bload"><h3>Deine Ausrüstung</h3><div class="m">Leg in der <a href="#/builds">Build-Sammlung</a> Builds an, dann schlage ich hier vor, was du mitnimmst.</div></section>`;
    if (!baseStats || !modIdx()) return `<section class="bload"><h3>Deine Ausrüstung</h3><div class="m">Lade …</div></section>`;
    const chip = (t) => (window.WFElem ? WFElem.chip(t) : esc(t));
    const fr = lo.frames[0];
    const w = lo.weapons.slice(0, 3);
    const wHtml = w.map((o) => `<a class="bload-i${o.fit.score > 0 ? " good" : o.fit.score < 0 ? " bad" : ""}" href="${buildHref(o.id)}">${A.imgHtml(o.it)}
      <div><b>${esc(o.it.name)}</b> <small class="m">${esc(o.b.name)}</small>
      <div class="tags">${o.el.map(chip).join(" ") || `<span class="m">ohne Element</span>`}${o.fit.good.length ? ` <span class="tag ok">trifft Schwäche</span>` : ""}${o.fit.bad.length ? ` <span class="tag">${o.fit.bad.join(", ")} wird abgeschwächt</span>` : ""}</div>
      ${o.tips.length ? `<div class="m">Tipp: mit ${chip(o.tips[0].add)}-Mod wird daraus ${chip(o.tips[0].gives)}</div>` : ""}</div></a>`).join("");
    const fHtml = fr ? `<a class="bload-i frame" href="${buildHref(fr.id)}">${A.imgHtml(fr.it)}<div><b>${esc(fr.it.name)}</b> <small class="m">${esc(fr.b.name)}</small>
      <div class="m">${lo.loot && LOOT_FRAMES.test(fr.it.name) ? "Mehr Beute in Überleben und Verteidigung" : "Dein zuletzt bearbeiteter Frame-Build"}</div></div></a>` : "";
    return `<section class="bload"><h3>Deine Ausrüstung${f ? ` gegen ${esc(f.n)}` : ""}</h3><div class="bload-l">${fHtml}${wHtml}</div></section>`;
  }

  // ---------- Teil-Code ----------
  const b64u = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const unb64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
  async function pipe(bytes, stream) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()); }
  function compact(b) {
    const o = { v: 1, i: b.item, n: b.name, m: Object.entries(b.mods).map(([k, s]) => [k, s.id, s.r]) };
    const p = Object.entries(b.pol).filter(([, v]) => v);
    if (p.length) o.p = p;
    if (b.arcs.length) o.a = b.arcs.map((a) => [a.id, a.r]);
    if (b.note) o.o = b.note;
    if (b.url) o.u = b.url;
    if ((b.cap ?? 60) !== 60) o.c = b.cap;
    return o;
  }
  function expand(o) {
    if (!o || o.v !== 1 || typeof o.i !== "string") throw new Error("Unbekanntes Format");
    const str = (x, n = 2000) => (typeof x === "string" ? x.slice(0, n) : "");
    const mods = {}, pol = {};
    for (const [k, id, r] of o.m || []) if (/^(aura|stance|ex|\d{1,2})$/.test(k)) mods[k] = { id: str(id, 200), r: Math.max(0, Math.min(10, r | 0)) };
    for (const [k, v] of o.p || []) if (POLS.includes(v)) pol[k] = v;
    const url = str(o.u, 300);
    return { item: o.i, name: str(o.n, 80) || "Build", note: str(o.o), url: /^https:\/\//.test(url) ? url : "", mods, pol,
      arcs: (o.a || []).slice(0, 2).map(([id, r]) => ({ id: str(id, 200), r: Math.max(0, Math.min(ARC_RANK_MAX, r | 0)) })), cap: o.c === 30 ? 30 : 60 };
  }
  async function encode(b) {
    const json = new TextEncoder().encode(JSON.stringify(compact(b)));
    if (window.CompressionStream) { try { return "WFH1." + b64u(await pipe(json, new CompressionStream("deflate-raw"))); } catch {} }
    return "WFH0." + b64u(json);
  }
  async function decode(code) {
    code = String(code).trim();
    const m = code.match(/#\/bi\/([^\s]+)/);
    if (m) code = decodeURIComponent(m[1]);
    const [pre, data] = code.split(".");
    if (!data) throw new Error("Das ist kein Build-Code.");
    let bytes = unb64u(data);
    if (pre === "WFH1") {
      if (!window.DecompressionStream) throw new Error("Dieser Browser kann den Code nicht entpacken.");
      bytes = await pipe(bytes, new DecompressionStream("deflate-raw"));
    } else if (pre !== "WFH0") throw new Error("Das ist kein Build-Code.");
    return expand(JSON.parse(new TextDecoder().decode(bytes)));
  }
  const shareUrl = (code) => `${location.origin}${location.pathname}#/bi/${code}`;
  function asText(b) {
    const idx = modIdx(), it = itemOf(b);
    const lines = [`${it?.name || "?"}: ${b.name}`];
    for (const [k, r] of Object.entries(calc(b).rows)) if (r.m) lines.push(`${slotLabel(k)}: ${r.m.de} (Rang ${r.s.r})${r.pol ? ` · ${r.pol}` : ""}`);
    for (const a of b.arcs) { const x = arcById(a.id); if (x) lines.push(`Arkana: ${x.de} (Rang ${a.r})`); }
    if (b.note) lines.push("", b.note);
    if (b.url) lines.push(b.url);
    return lines.join("\n");
  }
  async function copy(text, okMsg) {
    try { await navigator.clipboard.writeText(text); toast(okMsg); }
    catch { window.prompt("Zum Kopieren markieren:", text); }
  }
  function toast(msg) {
    let t = document.getElementById("b-toast");
    if (!t) { t = document.createElement("div"); t.id = "b-toast"; t.className = "btoast"; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add("on");
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 2200);
  }

  // ---------- Anzeige ----------
  const esc = (s) => A.escapeHtml(s ?? "");
  const overframeUrl = (i) => `https://overframe.gg/search/?q=${encodeURIComponent(i.name)}`;
  const POL_TXT = { Umbra: "U", Universal: "◇" };
  const polGlyph = (p, cls = "polico") => (p ? (A.polIcon(p, cls) || POL_TXT[p] || p[0]) : "·");
  const buildHref = (id) => `#/b/${encodeURIComponent(id)}`;

  function capBar(c) {
    const pct = Math.max(0, Math.min(100, Math.round((c.used / Math.max(1, c.cap)) * 100)));
    return `<div class="bcap${c.free < 0 ? " over" : ""}"><div class="bcap-t"><span>Kapazität</span><b>${c.used} / ${c.cap}</b></div><div class="bar"><i style="width:${pct}%"></i></div></div>`;
  }

  function cardHtml(id, b) {
    const it = itemOf(b);
    const c = calc(b);
    const n = Object.keys(b.mods).length;
    const { miss } = missing(b);
    const inv = hasInventory();
    return `<a class="item bcard" href="${buildHref(id)}">${A.imgHtml(it)}
      <div><div class="n">${esc(b.name)}</div><div class="m">${esc(it?.name || "Unbekanntes Item")}${b.from?.startsWith("start:") ? " · Vorschlag" : ""}</div>
        <div class="tags"><span class="tag">${n} Mods</span>${b.arcs.length ? `<span class="tag aug">${b.arcs.length} Arkana</span>` : ""}
        ${modIdx() ? (c.free < 0 ? `<span class="tag lock">${-c.free} Kapazität zu viel</span>` : `<span class="tag ok">${c.used}/${c.cap}</span>`) : ""}
        ${inv && miss.length ? `<span class="tag progress">${miss.length} Mod${miss.length > 1 ? "s" : ""} fehlen</span>` : inv && n ? `<span class="tag ok">alle Mods da</span>` : ""}
        ${c.forma ? `<span class="tag">${c.forma} Forma</span>` : ""}</div></div></a>`;
  }

  // fits: Suche in der Sammlung, zeigt dann auch Top-Builds für Sachen, die Tom noch nicht hat
  function starterCards(filterItem, which, fits) {
    const taken = new Set(Object.values(builds()).map((b) => b.from));
    const pool = which === "top" ? tops || [] : which === "own" ? STARTERS : allStarters();
    return pool.filter((s) => !taken.has("start:" + s.key)).map((s) => {
      const it = findItem(s.item);
      if (!it || (filterItem && baseName(filterItem.name) !== baseName(it.name))) return "";
      if (fits && !fits(it.name, s.name, it.group)) return "";
      if (!filterItem && !fits && s.votes && !ownsBase(it)) return ""; // in der Sammlung nur Top-Builds für Sachen, die Tom hat
      const src = s.votes ? `<span class="tag ok">Overframe · ${s.votes} 👍</span>` : "";
      const modTag = (n) => { const m = modIdx()?.byName[n]; return m ? `<a class="tag" href="#/mod/${encodeURIComponent(m.id)}" data-modtip="${esc(m.id)}">${esc(m.de)}</a>` : `<span class="tag">${esc(n)}</span>`; };
      return `<div class="item bcard starter">${A.imgHtml(it)}<div><div class="n"><a href="${A.itemHref(it.id)}">${esc(it.name)}</a>: ${esc(s.name)}</div>
        <div class="m">${esc(s.note.split(". ")[0])}.</div>${src ? `<div class="tags">${src}</div>` : ""}
        <div class="tags">${Object.values(s.mods).slice(0, 4).map(modTag).join("")}<span class="tag">…</span></div></div>
        ${guides?.[s.key] ? `<a class="btn small" href="${buildHref("start:" + s.key)}">Ansehen</a>` : `<button class="btn small" data-bstart="${s.key}">Übernehmen</button>`}</div>`;
    }).join("");
  }
  // Grundversion bevorzugen, außer Tom hat die Prime-Version (dann die). Waffen: exakter Name.
  function findItem(name) {
    const xp = S().profile?.xp || {};
    const exact = S().items.find((i) => i.name === name && (i.group !== "Warframes" || /Umbra$/.test(name)));
    if (exact) return exact;
    const cands = S().items.filter((i) => i.group === "Warframes" && baseName(i.name) === name);
    return cands.find((i) => xp[i.id] !== undefined && /Prime$/.test(i.name)) || cands.find((i) => xp[i.id] !== undefined) || cands.find((i) => i.name === name) || cands[0];
  }
  function ownsBase(it) {
    const xp = S().profile?.xp;
    if (!xp) return true;
    return S().items.some((i) => i.group === it.group && baseName(i.name) === baseName(it.name) && xp[i.id] !== undefined);
  }
  function takeStarter(key, stage) {
    const s = allStarters().find((x) => x.key === key);
    const it = s && findItem(s.item);
    const idx = modIdx();
    if (!it || !idx) return;
    if (guides?.[key] && arcanes) {
      const g = guideBuilds(s, guides[key], it);
      const v = stage === "now" ? g.now : g.final;
      location.hash = buildHref(createBuild(it.id, { name: s.name, note: s.note, url: s.url || "", mods: v.mods, pol: v.pol, arcs: v.arcs.map((a) => ({ id: a.id, r: a.r ?? 0 })), from: "start:" + key }));
      return;
    }
    const mods = {};
    for (const [k, n] of Object.entries(s.mods)) { const m = idx.byName[n]; if (m) mods[k] = { id: m.id, r: Math.min(m.max, s.ranks?.[k] ?? m.max) }; }
    const arcs = s.arcs.map((n) => arcanes?.find((a) => a.n === n)).filter(Boolean).map((a) => ({ id: a.id, r: a.max || ARC_RANK_MAX }));
    const id = createBuild(it.id, { name: s.name, note: s.note, url: s.url || "", mods, arcs, from: "start:" + key });
    if (s.pol) update(id, (b) => { b.pol = { ...s.pol }; }, true); else suggestPolarity(id);
    location.hash = buildHref(id);
  }

  // Sammlung (#/builds)
  // Ein Feld für alles: filtert eigene Builds, Vorschläge und Top-Builds und bietet passende Items zum Neu-Anlegen an.
  let listQuery = "";
  const buildable = (i) => layout(i).n || layout(i).arcs;
  function newRows(q, max) {
    return WFHSuche.pick(S().items.filter(buildable), q, (i) => [i.name, i.de], max)
      .map(({ x: i }) => `<button type="button" class="wk-tile bnewitem" data-bnew="${esc(i.id)}">${A.imgHtml(i)}<span><b>Neuer Build für ${esc(i.name)}</b><small>${esc(i.group)}</small></span></button>`).join("");
  }
  function listHtml() {
    const raw = listQuery.trim(), q = raw.length > 1 ? WFHSuche.query(raw) : null;
    const fits = q && ((...names) => WFHSuche.score(q, ...names) > 0);
    const all = Object.entries(builds()).sort((a, b) => (b[1].up || "").localeCompare(a[1].up || ""));
    const list = all.filter(([, b]) => !fits || fits(b.name, itemOf(b)?.name, b.note));
    const mine = list.length ? `<h2>Meine Builds · ${list.length}</h2><div class="list blist">${list.map(([id, b]) => cardHtml(id, b)).join("")}</div>`
      : !q ? `<h2>Meine Builds</h2><div class="empty">Noch keine eigenen Builds. Tipp oben einen Frame oder eine Waffe ein oder übernimm einen Vorschlag.</div>` : "";
    const starters = modIdx() ? starterCards(null, "own", fits) : "";
    const topCards = modIdx() ? starterCards(null, "top", fits) : "";
    const topN = (topCards.match(/class="item bcard starter"/g) || []).length;
    const tops = !topN ? "" : q ? `<h2>Top-Builds von Overframe · ${topN}</h2><div class="list blist">${topCards}</div>`
      : `<details class="btops"><summary><h2>Top-Builds von Overframe · ${topN}</h2><span class="m">Die beliebtesten Builds für deine Frames und Waffen, Texte auf Deutsch. Übernehmen legt eine eigene Kopie an.</span></summary><div class="list blist">${topCards}</div></details>`;
    const found = mine + (starters ? `<h2>Vorschläge zum Übernehmen</h2><div class="list blist">${starters}</div>` : "") + tops;
    if (!q) return found;
    const fresh = newRows(q, 3);
    return (found || (fresh ? "" : `<div class="empty">Kein Build und kein Item passt zu „${esc(raw)}“.</div>`)) + (fresh ? `<h2>Neu anlegen</h2><div class="wk-list">${fresh}</div>` : "");
  }
  function renderList() {
    const box = document.getElementById("builds-list");
    if (!box) return;
    A.loadMods(); loadArcanes(); loadTops();
    // Kopf nur einmal bauen, damit Eingaben und Cursor stehen bleiben
    if (!document.getElementById("b-q")) document.getElementById("builds-summary").innerHTML = `<h1 class="ptitle">Builds</h1>
      <input id="b-q" class="bsearch" type="search" placeholder="Build suchen oder neu anlegen" aria-label="Builds suchen oder neu anlegen" autocomplete="off" value="${esc(listQuery)}">
      <details class="bimport"><summary>Build-Code oder Link einfügen</summary>
        <div class="bnew"><input id="b-code" type="text" placeholder="WFH1.… oder Link" autocomplete="off"><button class="btn" id="b-import" type="button">Ansehen</button></div>
        <div class="m" id="b-import-err"></div></details>`;
    box.innerHTML = `<div id="b-out">${listHtml()}</div><div class="m" id="b-sync">${(S().partsSync || "")}</div>`;
  }

  // Fähigkeiten eines Frames mit offiziellen deutschen Namen
  function abilitiesFor(item) {
    if (!item || !abil || !["Warframes", "Archwing", "Necramechs"].includes(item.group)) return null;
    return abil[item.name] || abil[baseName(item.name)] || null;
  }
  // Originales Symbol aus dem Spiel, vom gleichen Bild-Server wie die Item-Bilder
  const abilIcon = (a, cls = "") => (a?.i ? A.imgHtml({ img: a.i }, `abico ${cls}`.trim()) : "");
  function abilitiesHtml(item, open) {
    const f = abilitiesFor(item);
    if (!f) return "";
    return `<details class="babil"${open ? " open" : ""}><summary>Fähigkeiten (deutsche Namen wie im Spiel)</summary><ol>
      ${f.ab.map((a) => `<li>${abilIcon(a)}<b>${esc(a.de)}</b>${a.en && a.en !== a.de ? ` <small class="m">(${esc(a.en)})</small>` : ""}<div class="m">${esc(a.d)}</div></li>`).join("")}</ol>
      ${f.passive ? `<div class="m"><b>Passiv:</b> ${esc(f.passive)}</div>` : ""}</details>`;
  }

  // Abschnitt auf der Item-Seite
  function itemSection(item) {
    const L = layout(item);
    if (!L.n && !L.arcs) return "";
    const mine = Object.entries(builds()).filter(([, b]) => b.item === item.id);
    loadTops();
    const st = modIdx() ? starterCards(item) : "";
    return `<h2>Builds</h2><div class="bitem">
      ${mine.length ? `<div class="linkrow">${mine.map(([id, b]) => { const c = calc(b); const { miss } = missing(b); return `<a class="pill" href="${buildHref(id)}">${esc(b.name)}<small>${hasInventory() && miss.length ? `${miss.length} fehlen` : `${c.used}/${c.cap}`}</small></a>`; }).join("")}</div>` : ""}
      ${st ? `<div class="list blist">${st}</div>` : ""}
      <button class="mini" data-bnew="${esc(item.id)}">+ Eigenen Build anlegen</button>
      ${abilitiesHtml(item)}
      <a class="ofbtn" href="${overframeUrl(item)}" target="_blank" rel="noopener"><span>Top-Builds auf Overframe</span><small>overframe.gg ↗</small></a>
      <div class="m">Guter Build auf Overframe gefunden? Leg einen Build an, füg den Link ein und trag die Mods ein, dann hast du ihn hier dauerhaft, auch am Handy.</div></div>`;
  }

  // Welche Top-/Starter-Builds nutzen eine Mod (englischer Name)? Für die Mod-Seite.
  function usingMod(name) {
    loadTops();
    const out = [];
    for (const b of allStarters()) {
      if (!Object.values(b.mods || {}).includes(name)) continue;
      const it = A.state.items.find((i) => i.name === b.item) || A.state.items.find((i) => i.name === b.item + " Prime");
      if (it) out.push({ item: it.name, name: b.name, href: guides?.[b.key] ? buildHref("start:" + b.key) : A.itemHref(it.id), votes: b.votes || 0 });
    }
    return out.sort((a, b) => b.votes - a.votes);
  }

  // Build-Seite (#/b/<id>)
  function page(id) {
    A.loadMods(); loadArcanes(); loadTops();
    const b = builds()[id];
    const key = (b ? b.from || "" : id).replace(/^start:/, "");
    if (!b && id.startsWith("start:")) {
      if (!modIdx() || !guides || !arcanes || !tops) return `<div class="empty">Lade Build …</div>`;
      const s = allStarters().find((x) => x.key === key), it = s && findItem(s.item);
      if (it && guides[key]) return guideHtml(s, guides[key], it, null, null);
    }
    if (b && guides?.[key] && b.from.startsWith("start:") && modIdx() && arcanes) {
      const s = allStarters().find((x) => x.key === key), it = itemOf(b);
      if (s && it && baseName(it.name) === baseName(s.item)) return guideHtml(s, guides[key], it, b, id);
    }
    if (!b) return `<div class="empty">Build nicht gefunden. <a href="#/builds">Zur Sammlung</a></div>`;
    return editorHtml(b, id, false);
  }
  // Mod-Raster + Arkana wie im Arsenal
  function arsenalHtml(b, c, preview) {
    const inv = hasInventory();
    // Slot wie im Arsenal: leer = dunkler Rahmen mit Polarität, belegt = kompakte Mod-Karte
    const slot = (k) => {
      const r = c.rows[k];
      const owned = r.m && A.modCount(r.m.id) > 0;
      const special = k === "aura" || k === "stance";
      const cls = ["bslot", special ? "special" : "", k === "ex" ? "exilus" : "", r.m ? "full" : "empty", r.m && inv && !owned ? "miss" : "", `bs-${k}`].join(" ");
      const lab = special || k === "ex" ? `<span class="bslot-k">${slotLabel(k)}</span>` : "";
      const polBtn = `<button class="bpol${r.pol ? " set" : ""}" data-bpol="${k}" title="Slot-Polarität: ${POL_NAME[r.pol]}${preview ? "" : " (tippen zum Ändern)"}" ${preview ? "disabled" : ""}>${r.pol ? polGlyph(r.pol) : "+"}</button>`;
      if (!r.m) return `<div class="${cls}" data-bslot="${k}" title="${slotLabel(k)}">${lab}${polBtn}
        <div class="bslot-empty">${r.pol ? `<span class="bslot-pol">${polGlyph(r.pol)}</span>` : ""}<span class="bslot-add">${preview ? "leer" : "+ Mod"}</span></div></div>`;
      const drainCls = r.cost < 0 ? "plus" : r.pol && (r.pol === r.m.p || r.pol === "Universal") ? "match" : r.pol ? "mis" : "";
      const state = inv ? (owned ? (A.modMaxed(r.m.id) || (b.low?.[k] != null && r.s.r >= b.low[k]) ? "" : `<span class="bstate">nicht max.</span>`) : `<span class="bstate miss">fehlt</span>`) : "";
      return `<div class="${cls}" data-bslot="${k}" data-tipmod="${esc(r.m.id)}" aria-label="${slotLabel(k)}: ${esc(r.m.de)} · Rang ${r.s.r}/${r.m.max}">${lab}${polBtn}
        ${A.modSlotCardHtml(r.m, r.s.r, r.cost < 0 ? "+" + -r.cost : r.cost, drainCls)}${state}</div>`;
    };
    const keys = slotKeys(c.L);
    const top = keys.filter((k) => k === "aura" || k === "stance" || k === "ex");
    const rest = keys.filter((k) => !top.includes(k));
    // Arkana wie im Arsenal als runde Embleme
    const arcSlots = Array.from({ length: c.L.arcs }, (_, k) => {
      const a = b.arcs[k], x = a && arcById(a.id);
      return `<div class="barc${x ? ` r-${(x.r || "rare").toLowerCase()}` : " empty"}" data-barc="${k}" title="Arkana ${c.L.arcs > 1 ? k + 1 : ""}">
        <div class="barc-ring">${x ? A.imgHtml(x) : `<span>+</span>`}</div>
        <div class="barc-n">${x ? esc(x.de) : preview ? "leer" : "Arkana"}</div>
        ${x && a.r != null ? A.pipsHtml(x.max || ARC_RANK_MAX, a.r) : ""}</div>`;
    }).join("");
    return `<div class="arsenal">
          ${top.length ? `<div class="bgrid top">${top.map(slot).join("")}</div>` : ""}
          ${rest.length ? `<div class="bgrid">${rest.map(slot).join("")}</div>` : ""}
          ${c.L.arcs ? `<div class="barcs">${arcSlots}</div>` : ""}
        </div>`;
  }
  function editorHtml(b, id, preview) {
    const it = itemOf(b);
    if (!modIdx()) return `<div class="empty">Lade Mods …</div>`;
    const c = calc(b);
    const { miss, notMax } = missing(b);
    const inv = hasInventory();
    const missHtml = !inv ? `<div class="note">Dein Mod-Bestand ist noch nicht eingetragen, deshalb kann ich nicht sagen, welche Mods dir fehlen. <a href="#/mods">Im Mods-Bereich eintragen</a></div>`
      : miss.length ? `<div class="pickbox bmiss"><b>Dir fehlen ${miss.length} Mod${miss.length > 1 ? "s" : ""}</b><ul>${miss.map((m) => `<li><a href="#/mods?q=${encodeURIComponent(m.de)}">${esc(m.de)}</a>${m.src?.[0] ? ` <span class="m">· ${esc(m.src[0].text)}</span>` : ""}${subst(m)}</li>`).join("")}</ul></div>`
      : Object.keys(b.mods).length ? `<div class="note ok">Du hast alle Mods für diesen Build.${notMax.length ? ` Noch nicht voll aufgewertet: ${notMax.map((m) => esc(m.de)).join(", ")}.` : ""}</div>` : "";
    const head = `<header class="phead">${A.imgHtml(it, "big")}<div>
        ${preview ? `<h1>${esc(b.name)}</h1>` : `<input class="bname" id="b-name" value="${esc(b.name)}" aria-label="Name des Builds" maxlength="80">`}
        <div class="m">${it ? `<a href="${A.itemHref(it.id)}">${esc(it.name)}</a>` : "Unbekanntes Item"}${preview ? " · geteilter Build" : ""}</div></div></header>`;
    const actions = preview
      ? `<div class="bactions"><button class="btn" data-bsave="1">In meine Sammlung übernehmen</button></div>`
      : `<div class="bactions"><button class="btn" data-bshare="${esc(id)}">Teilen</button><button class="mini" data-btext="${esc(id)}">Als Text kopieren</button>
          <button class="mini" data-bdup="${esc(id)}">Kopie</button><button class="mini danger" data-bdel="${esc(id)}">Löschen</button></div>`;
    const capNote = c.free < 0 ? `<div class="m bwarn">${-c.free} Kapazität zu viel. ${preview ? "" : `<button class="mini" data-bpolsug="${esc(id)}">Polaritäten vorschlagen</button>`}</div>`
      : `<div class="m">${c.forma ? `${c.forma} Polarität${c.forma > 1 ? "en" : ""} gesetzt (je 1 Forma, falls der Slot sie nicht schon hat) · ` : ""}${c.free} frei${(b.cap ?? 60) === 60 ? " · mit Orokin-Reaktor/-Katalysator" : " · ohne Reaktor"}</div>`;
    const of = b.url ? `<a class="ofbtn" href="${esc(b.url)}" target="_blank" rel="noopener"><span>Build auf Overframe öffnen</span><small>↗</small></a>`
      : it ? `<a class="ofbtn ghost" href="${overframeUrl(it)}" target="_blank" rel="noopener"><span>Top-Builds für ${esc(it.name)} auf Overframe</span><small>↗</small></a>` : "";
    const meta = preview ? (b.note ? `<div class="note">${esc(b.note)}</div>` : "")
      : `<label class="bfield"><span>Notiz</span><textarea id="b-note" rows="3" placeholder="Wie spielt man den Build? Helminth, Archon-Scherben …">${esc(b.note)}</textarea></label>
         <label class="bfield"><span>Overframe-Link (optional)</span><input id="b-url" type="url" inputmode="url" placeholder="https://overframe.gg/build/…" value="${esc(b.url)}"></label>
         <label class="check"><input type="checkbox" id="b-reactor" ${(b.cap ?? 60) === 60 ? "checked" : ""}> Orokin-Reaktor bzw. -Katalysator eingebaut (doppelte Kapazität)</label>`;
    return head + actions + capBar(c) + capNote +
      `<div class="pgrid"><div class="pcol">${abilitiesHtml(it)}
        ${arsenalHtml(b, c, preview)}
        ${preview ? "" : `<div class="m bhelp">Tipp auf einen Slot: Mod wählen, Rang ändern. Tipp auf den kleinen Kreis oben links: Slot-Polarität setzen (gedrückt halten: rückwärts). Grüne Kapazität = Polarität passt, rot = passt nicht.</div>`}
      </div><div class="pcol">${statsHtml(b)}${missHtml}${of}${meta}<div class="m" id="b-sync">${preview ? "" : (S().partsSync || "")}</div></div></div>`;
  }
  // Ersatz für fehlende Primed-Mods: die normale Version, wenn vorhanden
  function subst(m) {
    if (!m.n.startsWith("Primed ")) return "";
    const alt = modIdx().byName[m.n.slice(7)];
    return alt && A.modCount(alt.id) ? `<div class="m">Bis dahin geht ${esc(alt.de)}, die hast du.</div>` : "";
  }

  // ---------- Build-Anleitung (data/build-guides.json) ----------
  // Zeigt einen Vorschlag als Anleitung: Kurzprofil, Fähigkeiten, Spielweise, Werte ohne/mit Mods, Gründe je Mod, Ausbaustufen.
  // "Jetzt" wird aus Toms Mod-Bestand berechnet: fehlt eine Mod, rückt der beste vorhandene Ersatz aus der Anleitung nach.
  let gStage = "now", gAbil = null;
  const STEP_SVG = {
    place: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3"/><path d="M12 1v5M12 18v5M1 12h5M18 12h5"/></svg>`,
    aim: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4.5"/><path d="M5 21c0-4 3-6 7-6s7 2 7 6M12 1v3M12 12v3M5 8h3M16 8h3"/></svg>`,
    spray: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 12h4M10 12h4M17 12h4M5 6l3 1.5M11 7h4M18 7h3M5 18l3-1.5M11 17h4M18 17h3"/></svg>`,
    charge: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2 5 13.5h6L10 22l9-12h-6.5z"/></svg>`,
    swap: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h14l-4-4M20 16H6l4 4"/></svg>`,
    reload: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.5-5.8M20 3v5h-5"/></svg>`,
    elem: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c4.5 5.5 6.5 8.5 6.5 12a6.5 6.5 0 0 1-13 0c0-3.5 2-6.5 6.5-12zM9 15a3 3 0 0 0 3 3"/></svg>`,
    group: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20v-4M9.3 20v-8M14.7 20V8M20 20V3"/></svg>`,
    melee: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 3 8.5 14.5M20 3l-1 5L10 17M20 3l-5 1-9 9M4.5 12.5l7 7M8 16l-4.5 4.5"/></svg>`,
    orb: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v10M7 12h10"/></svg>`,
  };
  const ownRank = (id) => Math.max(-1, ...Object.entries(S().parts.mods?.[id] || {}).filter(([r, n]) => n > 0 && !isNaN(r)).map(([r]) => Number(r)));
  const arcCount = (id) => Number(S().parts.arcanes?.[id.replace(/^~\//, "/Lotus/Upgrades/CosmeticEnhancers/")]) || 0;
  const innatePols = (it) => (baseStats?.[it.id]?.pol || []).map((p) => p[0].toUpperCase() + p.slice(1));

  // Polaritäten so setzen, dass möglichst wenig Forma nötig ist: erst die angeborenen, dann die mit dem größten Gewinn.
  // Umbra-Forma ist selten, deshalb kommt sie nur dran, wenn es ohne nicht passt.
  function planPolarity(b, it) {
    const idx = modIdx();
    b.pol = {};
    const cost = (k, p) => { const s = b.mods[k], m = s && idx.byId[s.id]; return m ? modCost(m, s.r, k, p) : 0; };
    const pOf = (k) => idx.byId[b.mods[k]?.id]?.p;
    const best = (keys) => keys.map((k) => [k, cost(k, b.pol[k] || "") - cost(k, pOf(k))]).filter(([k, g]) => pOf(k) && g > 0).sort((x, y) => y[1] - x[1])[0];
    const keys = slotKeys(layout(it)).filter((k) => b.mods[k]);
    for (const p of innatePols(it)) {
      const x = best(keys.filter((k) => /^\d+$/.test(k) && !b.pol[k] && pOf(k) === p));
      if (x) b.pol[x[0]] = p;
    }
    const aura = baseStats?.[it.id]?.aura;
    if (aura && b.mods.aura) b.pol.aura = aura[0].toUpperCase() + aura.slice(1);
    let forma = 0, umbra = 0;
    while (calc(b).free < 0) {
      const open = keys.filter((k) => !b.pol[k] || (k === "aura" && b.pol[k] !== pOf(k)));
      const x = best(open.filter((k) => pOf(k) !== "Umbra")) || best(open);
      if (!x) break;
      b.pol[x[0]] = pOf(x[0]); forma++;
      if (b.pol[x[0]] === "Umbra") umbra++;
    }
    b.forma = forma; b.umbra = umbra;
    return b;
  }
  // Varianten derselben Mod passen im Spiel nicht zusammen in einen Build (z. B. Primed Fluss und Fluss).
  const FAMILY = { "Galvanized Chamber": "Split Chamber", "Galvanized Diffusion": "Barrel Diffusion", "Galvanized Hell": "Hell's Chamber", "Galvanized Aptitude": "Rifle Aptitude",
    "Galvanized Savvy": "Shotgun Savvy", "Galvanized Shot": "Sure Shot", "Galvanized Steel": "True Steel", "Galvanized Elementalist": "Melee Elementalist", "Galvanized Acceleration": "Fatal Acceleration" };
  const family = (n) => FAMILY[n] || n.replace(/^(Primed|Umbral|Archon|Amalgam|Sacrificial) /, "").replace(/^Barrel Diffusion.*/, "Barrel Diffusion");
  // Ersatz für eine Mod: erst die passenden aus der Anleitung, dann allgemein Brauchbares für den Slot
  const altsOf = (g, want, k, it) => [...(g.alts?.[want.n] || guideMods[want.n]?.alts || []), ...(guideFill[it.group === "Warframes" ? (/^\d+$/.test(k) ? "frame" : k) : /^\d+$/.test(k) ? want.c : ""] || [])];
  const whyOf = (g, n) => g.why?.[n] || guideMods[n]?.why || "";
  function guideBuilds(s, g, it) {
    const idx = modIdx(), inv = hasInventory();
    const mk = () => ({ item: it.id, name: s.name, mods: {}, pol: {}, arcs: [], cap: 60, low: {} });
    const final = mk(), now = mk(), swaps = [];
    for (const [k, n] of Object.entries(s.mods)) {
      const m = idx.byName[n];
      if (!m) continue;
      const r = Math.min(m.max, s.ranks?.[k] ?? m.max);
      final.mods[k] = { id: m.id, r };
      if (r < m.max) final.low[k] = now.low[k] = r;
    }
    const used = new Set(Object.values(final.mods).filter((x) => A.modCount(x.id)).map((x) => family(idx.byId[x.id].n)));
    // Gewehr-Mods passen nicht auf Schrotflinten und umgekehrt
    const kinds = new Set(Object.values(final.mods).map((x) => idx.byId[x.id].c));
    const fits = (m) => !(m.c === "Gewehr" && kinds.has("Schrotflinte")) && !(m.c === "Schrotflinte" && kinds.has("Gewehr"));
    for (const [k, f] of Object.entries(final.mods)) {
      const want = idx.byId[f.id];
      if (!inv || A.modCount(want.id)) { now.mods[k] = { id: want.id, r: !inv ? f.r : Math.max(0, Math.min(ownRank(want.id), f.r)) }; continue; }
      const alt = altsOf(g, want, k, it).map((n) => idx.byName[n]).find((m) => m && A.modCount(m.id) && fits(m) && !used.has(family(m.n)));
      if (alt) { used.add(family(alt.n)); now.mods[k] = { id: alt.id, r: Math.max(0, ownRank(alt.id)) }; }
      swaps.push({ k, want, alt });
    }
    const arcMiss = [], usedArc = new Set(s.arcs.map((n) => arcanes.find((a) => a.n === n)).filter((a) => a && arcCount(a.id)).map((a) => a.id));
    for (const n of s.arcs) {
      const want = arcanes.find((a) => a.n === n);
      if (!want) continue;
      final.arcs.push({ id: want.id, r: want.max || ARC_RANK_MAX });
      const have = arcCount(want.id) ? want : [...(g.alts?.[n] || guideMods[n]?.alts || []), ...(guideFill[want.k] || [])].map((x) => arcanes.find((a) => a.n === x)).find((a) => a && arcCount(a.id) && !usedArc.has(a.id));
      if (have) { usedArc.add(have.id); now.arcs.push({ id: have.id, r: null }); }
      if (have !== want) arcMiss.push({ want, alt: have });
    }
    planPolarity(final, it); planPolarity(now, it);
    return { final, now, swaps, arcMiss };
  }
  const EASE = ["", "knifflig", "etwas Übung", "mittel", "einfach", "sehr einfach"];

  function guideHtml(s, g, it, own, id) {
    loadStats();
    if (!baseStats || !abil) return `<div class="empty">Lade Build …</div>`;
    const idx = modIdx(), inv = hasInventory();
    const G = guideBuilds(s, g, it);
    const stage = !inv ? "final" : gStage;
    const b = own || (stage === "now" ? G.now : G.final);
    const c = calc(b);
    const ab = abilitiesFor(it)?.ab || [];
    const unesc = (n) => n.replace(/&#39;|&#039;/g, "'").replace(/&amp;/g, "&");
    const hel = g.helminth && abil[g.helminth.frame]?.ab[g.helminth.ab - 1];
    const sel = ab[gAbil ?? (g.key || 1) - 1] || ab[0];
    const modLink = (m) => `<a href="#/mod/${encodeURIComponent(m.id)}" data-modtip="${esc(m.id)}">${esc(m.de)}</a>`;
    const base = buildStats({ item: it.id, mods: {} }), cur = buildStats(own || G.now), fin = buildStats(G.final);
    // {range:25} in Texten: Grundreichweite 25 m mit der Reichweite des gezeigten Builds
    const shown = buildStats(b);
    // ebenso {dur:20} Sekunden, {str:35:90} Prozent mit Obergrenze, {num:5} Zahl mal Stärke, {m:Name}/{a:Name} = Mod/Arkana mit offiziellem Namen
    const isF = it.group === "Warframes";
    const TOK = { range: (n) => `${numTxt(n * shown.abil.rng)} m`, dur: (n) => `${numTxt(n * shown.abil.dur)} Sekunden`, num: (n) => numTxt(n * shown.abil.str),
      str: (n, max) => `${numTxt(Math.min(n * shown.abil.str, max || Infinity), 0)} %` };
    const txt = (t) => esc(t).replace(/\{(range|dur|str|num):([\d.]+)(?::(\d+))?\}/g, (_, k, n, max) => (shown?.abil ? `<b>${TOK[k](Number(n), Number(max))}</b>` : n))
      .replace(/\{m:([^}]+)\}/g, (_, n) => { const m = idx.byName[unesc(n)]; return m ? modLink(m) : n; })
      .replace(/\{a:([^}]+)\}/g, (_, n) => esc(arcanes.find((a) => a.n === unesc(n))?.de || n));

    // Kopf: flach halten, damit die Mods ohne Scrollen zu sehen sind
    const nMods = Object.keys(G.final.mods).length, nHave = nMods - G.swaps.length;
    const facts = [
      ["Bedienung", `<span class="bg-ease" role="img" aria-label="${g.ease} von 5">${Array.from({ length: 5 }, (_, i) => `<i class="${i < g.ease ? "on" : ""}"></i>`).join("")}</span> ${EASE[g.ease]}`],
      ["Forma", G.final.forma ? `höchstens ${G.final.forma}${G.final.umbra ? `, davon ${G.final.umbra} Umbra` : ""}` : "keine"],
      ...(inv ? [["Deine Mods", `${nHave} von ${nMods} da`]] : []),
    ];
    const hero = `<section class="bg-hero${isF ? "" : " weapon"}">
      <div class="bg-frame" aria-hidden="true">${A.imgHtml(it, "big")}</div>
      <div class="bg-info">
        <a class="bg-item" href="${A.itemHref(it.id)}">${esc(it.name)}</a>
        ${own ? `<input class="bname" id="b-name" value="${esc(own.name)}" aria-label="Name des Builds" maxlength="80">` : `<h1>${esc(s.name)}</h1>`}
        <p class="bg-lead">${esc(g.lead)}</p>
        <div class="tags">${g.good.map((x) => `<span class="tag ok">${esc(x)}</span>`).join("")}</div>
        <dl class="bg-facts">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
      </div>
    </section>`;

    const abils = !ab.length ? "" : `<div class="bg-abils" role="group" aria-label="Fähigkeiten">${ab.map((a, i) => `<button type="button" class="bg-ab${a === sel ? " on" : ""}" data-bgabil="${i}" aria-pressed="${a === sel}">
          <span class="bg-abi">${abilIcon(a)}<kbd>${i + 1}</kbd></span><span class="bg-abn">${esc(a.de)}</span></button>`).join("")}</div>
        <div class="bg-abd"><b>${esc(sel.de)}</b><span class="m">${sel.c ? `${sel.c} Energie${g.perCorpse === sel.en ? " pro Leiche" : ""}` : ""}</span><p>${esc(sel.d)}</p></div>`;
    const steps = `<section class="bg-box"><h2>${isF ? "So spielst du den Build" : "So benutzt du die Waffe"}</h2>${abils}<ol class="bg-steps">${g.steps.map((x) => {
      const a = x.helminth ? hel : x.ab ? ab[x.ab - 1] : null;
      return `<li><span class="bg-si">${a ? abilIcon(a) : STEP_SVG[x.icon] || ""}</span><div><b>${txt(x.t)}</b><p>${txt(x.d)}</p></div></li>`; }).join("")}</ol></section>`;

    // Werte ohne Mods, jetzt, Endausbau
    const ROWS = [["str", "Stärke"], ["rng", "Reichweite"], ["dur", "Dauer"], ["eff", "Effizienz"]];
    const curName = own ? "Dein Build" : "Jetzt";
    const vals = (f0, f1, f2, fmt) => `<span>${fmt(f0)}</span>${inv || own ? `<span class="v-now">${fmt(f1)}</span>` : ""}<span class="v-fin">${fmt(f2)}</span>`;
    const w = (v) => `${Math.min(100, v * 40).toFixed(1)}%`;
    const VIT = [["h", "Gesundheit"], ["a", "Rüstung"], ["e", "Energie"]];
    const n0 = (v) => v.toLocaleString("de-DE");
    const three = inv || own;
    const head = `<div class="bg-vh"><span></span><span>Ohne Mods</span>${three ? `<span class="v-now">${curName}</span>` : ""}<span class="v-fin">Endausbau</span></div>`;
    const row = (n, get, fmt) => `<div class="bg-vr"><span>${n}</span>${vals(get(base), get(cur), get(fin), fmt)}</div>`;
    const weaponStats = () => {
      const p = (v) => pctTxt(v, v < 0.1 ? 1 : 0), t = (v) => numTxt(v, 2);
      const els = fin.elements || [];
      const facs = Object.values(A.factions || {}).map((f) => ({ f, fit: WFHStats.factionFit(els, f.weak, f.res || []) })).filter((o) => o.fit.score > 0).sort((x, y) => y.fit.score - x.fit.score);
      return `<div class="bg-vals${three ? "" : " two"}">${head}
        ${row("Ø Schaden pro Sekunde", (x) => x.dps, (v) => Math.round(v).toLocaleString("de-DE"))}
        ${row("Schaden pro Treffer", (x) => x.total, numTxt)}
        ${row("Kritische Chance", (x) => x.cc, p)}${row("Kritischer Schaden", (x) => x.cd, (v) => `${t(v)}×`)}${row("Statuschance", (x) => x.sc, p)}
        ${row(fin.melee ? "Angriffstempo" : "Feuerrate", (x) => x.fr, t)}
        ${fin.melee ? "" : row("Mehrfachschuss", (x) => x.ms, (v) => `${t(v)}×`) + row("Magazin", (x) => x.mag, (v) => v ?? "–") + row("Nachladen", (x) => x.rl, (v) => (v ? `${t(v)} s` : "–"))}</div>
        ${els.length ? `<p class="bg-els">Elemente im Endausbau: ${els.map((e) => (window.WFElem ? WFElem.chip(e) : esc(e))).join(" ")}${facs.length ? `. Stark gegen ${facs.map((o) => `<b>${esc(o.f.n)}</b>`).join(", ")}` : ""}</p>` : ""}
        <p class="m">${txt(g.statNote || "")} Grob gerechnet, ohne Arkana, Statusschaden und Effekte, die erst mit Kills oder Combo wachsen.</p>`;
    };
    const stats = `<section class="bg-box"><h2>Werte vorher und nachher</h2>
      ${isF ? `<div class="bg-vals${three ? "" : " two"}">${head}
      ${ROWS.map(([k, n]) => `<div class="bg-vr"><span>${n}</span>${vals(base.abil[k], cur.abil[k], fin.abil[k], pctTxt)}
        <div class="bg-bar">${three ? `<i class="now" style="width:${w(cur.abil[k])}"></i>` : ""}<i class="fin" style="width:${w(fin.abil[k])}"></i><s></s></div></div>`).join("")}
      ${base.vit ? VIT.map(([k, n]) => row(n, (x) => x.vit[k], n0)).join("") : ""}</div>
      <p class="m">Der Strich markiert 100 %. ${txt(g.statNote || "")} Ohne Arkana und Effekte, die erst im Kampf auslösen.</p>`
      : base.noBase ? `<p class="m">Für diese Waffe fehlen Grundwerte.</p>` : weaponStats()}</section>`;

    // Ausrüstung
    const seg = own || !inv ? "" : `<div class="seg bg-seg"><button type="button" data-bgstage="now" class="${stage === "now" ? "on" : ""}" aria-pressed="${stage === "now"}">Mit deinen Mods</button><button type="button" data-bgstage="final" class="${stage === "final" ? "on" : ""}" aria-pressed="${stage === "final"}">Endausbau</button></div>`;
    const formaTxt = own ? `${c.free < 0 ? `${-c.free} Kapazität zu viel. <button class="mini" data-bpolsug="${esc(id)}">Polaritäten vorschlagen</button>` : `${c.free} frei`}`
      : `${b.forma ? `Dafür ${b.forma} Forma einbauen` : "Passt ohne Forma"}, ${isF ? "Orokin-Reaktor" : "Orokin-Katalysator"} vorausgesetzt.${b.forma ? " Forma, die schon drin sind, sieht der Helper nicht, dann brauchst du weniger." : ""}`;
    const gear = `<section class="bg-box bg-gear"><h2>Ausrüstung</h2>${seg}${capBar(c)}<div class="m">${formaTxt}</div>
      ${arsenalHtml(b, c, !own)}
      ${hel ? `<p class="bg-hel">${abilIcon(hel)}<span><b>Helminth:</b> ${esc(hel.de)} von ${esc(g.helminth.frame)}, am besten statt ${esc(ab[g.helminth.for - 1]?.de || "")}${g.helminth.opt ? " (muss nicht sein)" : ""}</span></p>` : ""}
      ${own ? `<div class="m bhelp">Tipp auf einen Slot: Mod wählen, Rang ändern. Tipp auf den kleinen Kreis oben links: Slot-Polarität setzen.</div>`
        : `<div class="bactions"><button class="btn" data-bstart="${esc(s.key)}" data-bstage="${stage}">${stage === "now" ? "Diesen Stand übernehmen" : "Endausbau übernehmen"}</button></div>`}</section>`;

    // Warum dieser Mod
    const why = `<section class="bg-box"><h2>Warum diese Mods</h2><ul class="bg-why">${slotKeys(c.L).filter((k) => c.rows[k].m).map((k) => {
      const m = c.rows[k].m, sw = G.swaps.find((x) => x.alt?.id === m.id && x.k === k);
      const have = !inv || A.modCount(m.id);
      const f = !own && stage === "final" && G.swaps.find((x) => x.k === k);
      return `<li class="r-${(m.r || "common").toLowerCase()}">${A.imgHtml(m, "bg-wi")}<div><b>${modLink(m)}</b>${have ? "" : ` <span class="tag missing">fehlt dir</span>`}
        <p>${txt(whyOf(g, m.n)) || A.elemText((m.st || []).join(" · "))}</p>
        ${sw ? `<p class="m">Vertritt ${modLink(sw.want)}, bis du sie hast.</p>` : f ? `<p class="m">${f.alt ? `Bis dahin geht ${modLink(f.alt)}, die hast du.` : "Bis dahin den Slot frei lassen."}</p>` : ""}</div></li>`;
    }).join("")}${b.arcs.map((a) => arcById(a.id)).filter(Boolean).map((a) => `<li class="r-${(a.r || "rare").toLowerCase()}">${A.imgHtml(a, "bg-wi arc")}<div><b>${esc(a.de)}</b> <span class="m">Arkana</span><p>${txt(whyOf(g, a.n)) || A.elemText((a.st || []).join(" · "))}</p></div></li>`).join("")}</ul></section>`;

    // Ausbaustufen
    const order = (x) => { const i = (g.order || []).indexOf(x.want.n); return i >= 0 ? i : x.want.aug ? 50 : /^(Primed|Umbral|Archon|Galvanized) /.test(x.want.n) ? 90 : /^\d+$/.test(x.k) ? 60 : 70; };
    const todo = [...G.swaps].sort((x, y) => order(x) - order(y));
    const src = (m) => { const o = g.where?.[m.n] || guideMods[m.n]?.where || m.src?.[0]?.text || (typeof m.src === "string" ? m.src : ""); return o ? `<p class="m">${A.linkify(o)}</p>` : ""; };
    const goal = (x) => `<li>${A.imgHtml(x.want, "bg-wi")}<div><b>${x.want.k && x.want.p !== undefined ? modLink(x.want) : esc(x.want.de)}</b>${x.alt ? ` <span class="m">statt ${esc(x.alt.de)}</span>` : ""}${src(x.want)}</div></li>`;
    const ranks = Object.values(G.final.mods).filter((x) => A.modCount(x.id) && !A.modMaxed(x.id) && ownRank(x.id) < x.r).map((x) => idx.byId[x.id]);
    const last = [...todo.slice(2).map(goal), ...G.arcMiss.map(goal)];
    const levels = !inv ? "" : `<section class="bg-box bg-stufen"><h2>Ausbaustufen</h2><ol class="bg-lv">
      <li class="done"><h3>Geht sofort mit deinen Mods</h3><p>${G.swaps.length ? `${nHave} von ${nMods} Mods hast du, ${G.swaps.filter((x) => x.alt).length} ersetzt der Helper durch welche aus deinem Bestand.` : "Du hast alle Mods für den Endausbau."}</p></li>
      ${todo.length ? `<li><h3>Nächster Schritt</h3><ul>${todo.slice(0, 2).map(goal).join("")}</ul></li>` : ""}
      <li><h3>Endausbau</h3>${last.length ? `<ul>${last.join("")}</ul>` : ""}
        ${ranks.length ? `<p>Voll aufwerten: ${ranks.map(modLink).join(", ")}.</p>` : ""}${G.final.forma ? `<p>${G.final.forma} Forma einbauen, damit alles auf vollem Rang passt.</p>` : ""}</li></ol></section>`;

    const tools = own ? `<div class="bactions bg-tools"><button class="btn" data-bshare="${esc(id)}">Teilen</button><button class="mini" data-btext="${esc(id)}">Als Text kopieren</button><button class="mini" data-bdup="${esc(id)}">Kopie</button><button class="mini danger" data-bdel="${esc(id)}">Löschen</button></div>
      <label class="bfield"><span>Notiz</span><textarea id="b-note" rows="3">${esc(own.note)}</textarea></label>
      <label class="bfield"><span>Overframe-Link (optional)</span><input id="b-url" type="url" inputmode="url" placeholder="https://overframe.gg/build/…" value="${esc(own.url)}"></label>
      <label class="check"><input type="checkbox" id="b-reactor" ${(own.cap ?? 60) === 60 ? "checked" : ""}> ${isF ? "Orokin-Reaktor" : "Orokin-Katalysator"} eingebaut (doppelte Kapazität)</label><div class="m" id="b-sync">${S().partsSync || ""}</div>` : "";
    return `<div class="bguide">${hero}<div class="pgrid"><div class="pcol">${gear}${levels}</div><div class="pcol">${steps}${stats}${tools}</div></div>${why}</div>`;
  }

  // Geteilter Build (#/bi/<code>)
  let preview = null;
  function previewPage(code) {
    if (preview?.code === code) return preview.b ? editorHtml(preview.b, null, true) : `<div class="empty">${esc(preview.err)}</div>`;
    preview = { code };
    A.loadMods(); loadArcanes();
    decode(code).then((b) => { preview.b = b; }).catch((e) => { preview.err = "Build-Code ungültig: " + e.message; }).finally(() => A.render());
    return `<div class="empty">Lade Build …</div>`;
  }

  // ---------- Auswahl (Mods/Arkana) als Bottom-Sheet ----------
  let pick = null; // { id, slot, kind: "mod"|"arc", q }
  function openPick(id, slot, kind) {
    pick = { id, slot, kind, q: "" };
    let el = document.getElementById("bpick");
    if (!el) {
      el = document.createElement("div");
      el.id = "bpick"; el.className = "bpick";
      el.innerHTML = `<div class="bpick-bg" data-bclose="1"></div><div class="bpick-sheet" role="dialog" aria-modal="true">
        <div class="bpick-head"><b id="bpick-title"></b><button class="icon-btn" data-bclose="1" aria-label="Schließen">✕</button></div>
        <div id="bpick-cur"></div>
        <input id="bpick-q" type="search" placeholder="Suchen, deutsch oder englisch" autocomplete="off">
        <div id="bpick-list" class="bpick-list"></div></div>`;
      document.body.appendChild(el);
    }
    el.hidden = false;
    document.body.classList.add("noscroll");
    const q = document.getElementById("bpick-q");
    q.value = "";
    renderPick();
    if (window.matchMedia("(pointer: fine)").matches) q.focus();
  }
  function closePick() {
    pick = null;
    const el = document.getElementById("bpick");
    if (el) el.hidden = true;
    document.body.classList.remove("noscroll");
  }
  function candidates(b) {
    const it = itemOf(b), L = layout(it), idx = modIdx();
    if (pick.kind === "arc") return (arcanes || []).filter((a) => !L.arcKinds?.length || L.arcKinds.includes(a.k));
    if (!idx) return [];
    const k = pick.slot;
    const used = new Set(Object.entries(b.mods).filter(([kk]) => kk !== k).map(([, s]) => s.id));
    const base = baseName(it?.name || "");
    return S().mods.filter((m) => {
      if (used.has(m.id)) return false;
      if (k === "stance") return m.k === "Haltung";
      if (k === "aura") return m.c === "Aura";
      if (m.c === "Aura" || m.k === "Haltung") return false;
      if (L.kinds.length && !L.kinds.includes(m.k)) return false;
      if (!m.c) return true;
      if (m.k === "Warframe") return m.c === base || m.c === it?.name || !frameNames().has(baseName(m.c));
      return idx.generic.has(m.c) || it?.name.startsWith(m.c) || m.c === base;
    });
  }
  function renderPick() {
    if (!pick) return;
    const b = pick.preview ? null : builds()[pick.id];
    if (!b) return closePick();
    const isArc = pick.kind === "arc";
    document.getElementById("bpick-title").textContent = isArc ? "Arkana wählen" : `${slotLabel(pick.slot)}: Mod wählen`;
    const cur = isArc ? b.arcs[pick.slot] : b.mods[pick.slot];
    const curItem = cur && (isArc ? arcById(cur.id) : modIdx()?.byId[cur.id]);
    const max = curItem ? (isArc ? curItem.max || ARC_RANK_MAX : curItem.max) : 0;
    document.getElementById("bpick-cur").innerHTML = curItem ? `<div class="bpick-cur"><div><b>${esc(curItem.de)}</b><div class="m">${A.elemText(curItem.st?.[0] || "")}</div></div>
      <div class="stepper small"><button data-brank="-1" aria-label="Rang runter">−</button><span>R${cur.r}</span><button data-brank="1" aria-label="Rang hoch">+</button></div>
      <button class="mini" data-brank="max">Max (${max})</button><button class="mini danger" data-bremove="1">Leeren</button></div>` : "";
    const q = pick.q.trim().toLowerCase();
    let list = candidates(b).filter((m) => !q || [m.de, m.n, m.c].some((s) => s && s.toLowerCase().includes(q)) || (m.st || []).some((s) => s.toLowerCase().includes(q)));
    const inv = hasInventory();
    const score = (m) => (isArc ? 0 : (pick.slot === "ex" && m.ex ? -4 : 0) + (inv && A.modCount(m.id) ? -2 : 0) + (A.KERN_MODS.has(m.n) ? -1 : 0) + (m.aug ? -1 : 0));
    list.sort((a, c) => score(a) - score(c) || a.de.localeCompare(c.de, "de"));
    const total = list.length;
    list = list.slice(0, 80);
    document.getElementById("bpick-list").innerHTML = list.map((m) => {
      const own = !isArc && inv ? (A.modCount(m.id) ? `<span class="tag ok">hast du</span>` : `<span class="tag missing">fehlt</span>`) : "";
      return `<button class="bopt r-${(m.r || "common").toLowerCase()}${cur?.id === m.id ? " on" : ""}" data-bpick="${esc(m.id)}">
        <div class="bopt-n">${esc(m.de)}${m.de !== m.n ? ` <span class="en">${esc(m.n)}</span>` : ""}</div>
        <div class="bopt-s">${A.elemText((m.st || []).join(" · "))}</div>
        <div class="tags">${isArc ? `<span class="tag">${esc(m.k)}</span>${m.src ? `<span class="tag">${esc(m.src)}</span>` : ""}` : `<span class="tag">${polGlyph(m.p, "polico inl")} ${esc(m.p || "")} · ${Math.abs(m.dr ?? 0) + m.max}</span>`}
          ${m.aug ? `<span class="tag aug">Augment</span>` : ""}${m.ex && pick.slot === "ex" ? `<span class="tag">Exilus</span>` : ""}${A.KERN_MODS.has(m.n) ? `<span class="tag kern">Kern</span>` : ""}${own}</div></button>`;
    }).join("") + (total > list.length ? `<div class="m">${total - list.length} weitere, bitte genauer suchen.</div>` : "") + (!total ? `<div class="empty">${isArc && !arcanes ? "Lade Arkana …" : "Nichts gefunden."}</div>` : "");
  }
  function pickChoose(mid) {
    const { id, slot, kind } = pick;
    update(id, (b) => {
      if (kind === "arc") { const a = arcById(mid); b.arcs[slot] = { id: mid, r: a?.max || ARC_RANK_MAX }; b.arcs = b.arcs.filter(Boolean); }
      else { const m = modIdx().byId[mid]; b.mods[slot] = { id: mid, r: m?.max ?? 0 }; }
    });
    closePick();
  }
  function pickRank(step) {
    const { id, slot, kind } = pick;
    update(id, (b) => {
      const cur = kind === "arc" ? b.arcs[slot] : b.mods[slot];
      if (!cur) return;
      const it = kind === "arc" ? arcById(cur.id) : modIdx().byId[cur.id];
      const max = kind === "arc" ? it?.max || ARC_RANK_MAX : it?.max ?? 10;
      cur.r = step === "max" ? max : Math.max(0, Math.min(max, cur.r + Number(step)));
    });
    renderPick();
  }
  function pickRemove() {
    const { id, slot, kind } = pick;
    update(id, (b) => { if (kind === "arc") b.arcs.splice(slot, 1); else delete b.mods[slot]; });
    closePick();
  }
  function cyclePol(id, k, back) {
    update(id, (b) => {
      const i = POLS.indexOf(b.pol[k] || "");
      const next = POLS[(i + (back ? POLS.length - 1 : 1)) % POLS.length];
      if (next) b.pol[k] = next; else delete b.pol[k];
    });
  }

  // ---------- Bedienung ----------
  function bind() {
    document.addEventListener("click", async (e) => {
      const t = e.target;
      const pageId = S().page?.kind === "b" ? S().page.arg : null;
      const curId = pageId && builds()[pageId] ? pageId : null;
      const gs = t.closest("[data-bgstage]"); if (gs) { gStage = gs.dataset.bgstage; return A.render(); }
      const ga = t.closest("[data-bgabil]"); if (ga) { gAbil = Number(ga.dataset.bgabil); return A.render(); }
      if (t.closest("[data-bclose]")) return closePick();
      const bp = t.closest("[data-bpick]"); if (bp && pick) return pickChoose(bp.dataset.bpick);
      const br = t.closest("[data-brank]"); if (br && pick) return pickRank(br.dataset.brank);
      if (t.closest("[data-bremove]") && pick) return pickRemove();
      if (t.closest("#bpick")) return;
      const st = t.closest("[data-bstart]"); if (st) return takeStarter(st.dataset.bstart, st.dataset.bstage);
      const nw = t.closest("[data-bnew]");
      if (nw) { const it = A.byId()[nw.dataset.bnew]; location.hash = buildHref(createBuild(nw.dataset.bnew, { name: `Mein ${baseName(it?.name || "")}-Build` })); return; }
      if (t.id === "b-import") {
        const v = document.getElementById("b-code").value;
        try { await decode(v); const m = v.match(/#\/bi\/([^\s]+)/); location.hash = "#/bi/" + (m ? m[1] : v.trim()); }
        catch (err) { document.getElementById("b-import-err").textContent = err.message; }
        return;
      }
      if (t.closest("[data-bsave]") && preview?.b) {
        const id = createBuild(preview.b.item, { ...preview.b, from: "code" });
        toast("In deine Sammlung übernommen");
        location.hash = buildHref(id);
        return;
      }
      if (!curId) {
        // Anleitung (noch nicht übernommen): Tipp auf eine Mod öffnet deren Seite
        const tm = pageId && t.closest("[data-bslot][data-tipmod]");
        if (tm) location.hash = `#/mod/${encodeURIComponent(tm.dataset.tipmod)}`;
        return;
      }
      const pol = t.closest("[data-bpol]");
      if (pol) { e.stopPropagation(); return cyclePol(curId, pol.dataset.bpol); }
      const sl = t.closest("[data-bslot]"); if (sl) return openPick(curId, sl.dataset.bslot, "mod");
      const ar = t.closest("[data-barc]"); if (ar) return openPick(curId, Math.min(Number(ar.dataset.barc), builds()[curId].arcs.length), "arc");
      if (t.closest("[data-bpolsug]")) { suggestPolarity(curId); toast("Polaritäten gesetzt"); return; }
      const b = builds()[curId];
      if (t.closest("[data-bshare]")) {
        const code = await encode(b);
        const url = shareUrl(code), it = itemOf(b);
        if (navigator.share && window.matchMedia("(pointer: coarse)").matches) { try { await navigator.share({ title: `${it?.name}: ${b.name}`, text: `Build für ${it?.name}: ${b.name}`, url }); return; } catch (err) { if (err.name === "AbortError") return; } }
        return copy(url, "Link kopiert. Der Code steckt im Link.");
      }
      if (t.closest("[data-btext]")) return copy(asText(b), "Als Text kopiert");
      if (t.closest("[data-bdup]")) { location.hash = buildHref(createBuild(b.item, { ...JSON.parse(JSON.stringify(b)), name: b.name + " (Kopie)", from: "" })); return; }
      if (t.closest("[data-bdel]")) {
        if (!confirm(`Build „${b.name}“ löschen?`)) return;
        delete builds()[curId]; save(); location.hash = "#/builds";
      }
    });
    // Rechtsklick/langes Drücken auf die Polarität: rückwärts
    document.addEventListener("contextmenu", (e) => {
      const pol = e.target.closest("[data-bpol]");
      if (pol && S().page?.kind === "b" && builds()[S().page.arg]) { e.preventDefault(); cyclePol(S().page.arg, pol.dataset.bpol, true); }
    });
    document.addEventListener("input", (e) => {
      if (e.target.id === "bpick-q" && pick) { pick.q = e.target.value; renderPick(); }
      if (e.target.id === "b-q") { listQuery = e.target.value; document.getElementById("b-out").innerHTML = listHtml(); }
    });
    document.addEventListener("change", (e) => {
      const id = S().page?.kind === "b" ? S().page.arg : null;
      if (!id) return;
      if (e.target.id === "b-name") update(id, (b) => { b.name = e.target.value.trim().slice(0, 80) || "Build"; }, true);
      if (e.target.id === "b-note") update(id, (b) => { b.note = e.target.value.slice(0, 2000); }, true);
      if (e.target.id === "b-url") {
        const v = e.target.value.trim();
        if (v && !/^https:\/\//.test(v)) { toast("Bitte einen https-Link einfügen"); return; }
        update(id, (b) => { b.url = v; });
      }
      if (e.target.id === "b-reactor") update(id, (b) => { b.cap = e.target.checked ? 60 : BASE_CAP; });
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && pick) closePick();
      if (e.key === "Enter" && e.target.id === "b-q" && listQuery.trim()) {
        const first = document.querySelector("#b-out a.bcard, #b-out .bcard .btn, #b-out .bnewitem");
        if (first) { e.preventDefault(); first.click(); }
      }
      if (e.key === "Enter" && e.target.id === "b-code") document.getElementById("b-import")?.click();
    });
    window.addEventListener("hashchange", closePick);
  }
  // Für die Suche über alles: eigene Builds, Anleitungen und Vorschläge
  function search() {
    loadTops();
    const own = Object.entries(builds()).map(([id, b]) => ({ h: buildHref(id), t: b.name, item: itemOf(b)?.name || "", s: `Dein Build · ${itemOf(b)?.name || "?"}`, keys: "" }));
    const taken = new Set(Object.values(builds()).map((b) => b.from));
    const more = allStarters().filter((s) => !taken.has("start:" + s.key)).map((s) => {
      const it = findItem(s.item);
      if (!it) return null;
      const guide = !!guides?.[s.key];
      return { h: guide ? buildHref("start:" + s.key) : A.itemHref(it.id), t: `${it.name}: ${s.name}`, item: it.name, s: guide ? "Build mit Anleitung" : s.votes ? "Top-Build von Overframe" : "Vorschlag", keys: "", g: guide };
    }).filter(Boolean).sort((a, b) => b.g - a.g);
    return [...own, ...more];
  }

  function init(api) { A = api; bind(); }
  return {
    init, renderList, itemSection, search, loadArcanes, usingMod, statsHtml, loadoutHtml, loadout,
    page: (kind, arg) => (kind === "bi" ? previewPage(arg) : page(arg)),
    // Für Tests
    _encode: encode, _decode: decode, _calc: calc, _guide: (key) => { const s = allStarters().find((x) => x.key === key), it = findItem(s.item); return guideBuilds(s, guides[key], it); },
  };
})();
