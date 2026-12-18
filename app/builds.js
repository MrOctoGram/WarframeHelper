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
      key: "nekros-desecrate", item: "Nekros", name: "Entweihen: Beute-Farmer",
      note: "Entweihen an lassen: kostet Energie pro Leiche und lässt Leichen ein zweites Mal Beute fallen. Ideal für Überleben. Gleichgewicht macht aus Gesundheitskugeln Energie.",
      mods: { aura: "Energy Siphon", ex: "Power Drift", 0: "Primed Flow", 1: "Streamline", 2: "Fleeting Expertise", 3: "Stretch", 4: "Augur Reach", 5: "Vitality", 6: "Adaptation", 7: "Equilibrium" },
      arcs: ["Arcane Energize", "Molt Augmented"],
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
  let tops = null, abil = null, topLoading = false;
  function loadTops() {
    if (topLoading) return;
    topLoading = true;
    fetch(`data/top-builds.json?v=${window.WFH_V}`).then((r) => r.json()).then((d) => { tops = d.builds || []; rerender(); }).catch(() => { tops = []; });
    fetch(`data/abilities.json?v=${window.WFH_V}`).then((r) => r.json()).then((d) => { abil = d.frames || {}; rerender(); }).catch(() => { abil = {}; });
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
  function rerender() { if (S().page?.kind?.startsWith("b") || S().view === "builds" || S().page?.kind === "i" || S().page?.kind === "mod") A.render(); if (pick) renderPick(); }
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

  function starterCards(filterItem, which) {
    const taken = new Set(Object.values(builds()).map((b) => b.from));
    const pool = which === "top" ? tops || [] : which === "own" ? STARTERS : allStarters();
    return pool.filter((s) => !taken.has("start:" + s.key)).map((s) => {
      const it = findItem(s.item);
      if (!it || (filterItem && baseName(filterItem.name) !== baseName(it.name))) return "";
      if (!filterItem && s.votes && !ownsBase(it)) return ""; // in der Sammlung nur Top-Builds für Sachen, die Tom hat
      const src = s.votes ? `<span class="tag ok">Overframe · ${s.votes} 👍</span>` : "";
      const modTag = (n) => { const m = modIdx()?.byName[n]; return m ? `<a class="tag" href="#/mod/${encodeURIComponent(m.id)}" data-modtip="${esc(m.id)}">${esc(m.de)}</a>` : `<span class="tag">${esc(n)}</span>`; };
      return `<div class="item bcard starter">${A.imgHtml(it)}<div><div class="n"><a href="${A.itemHref(it.id)}">${esc(it.name)}</a>: ${esc(s.name)}</div>
        <div class="m">${esc(s.note.split(". ")[0])}.</div>${src ? `<div class="tags">${src}</div>` : ""}
        <div class="tags">${Object.values(s.mods).slice(0, 4).map(modTag).join("")}<span class="tag">…</span></div></div>
        <button class="btn small" data-bstart="${s.key}">Übernehmen</button></div>`;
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
  function takeStarter(key) {
    const s = allStarters().find((x) => x.key === key);
    const it = s && findItem(s.item);
    const idx = modIdx();
    if (!it || !idx) return;
    const mods = {};
    for (const [k, n] of Object.entries(s.mods)) { const m = idx.byName[n]; if (m) mods[k] = { id: m.id, r: Math.min(m.max, s.ranks?.[k] ?? m.max) }; }
    const arcs = s.arcs.map((n) => arcanes?.find((a) => a.n === n)).filter(Boolean).map((a) => ({ id: a.id, r: a.max || ARC_RANK_MAX }));
    const id = createBuild(it.id, { name: s.name, note: s.note, url: s.url || "", mods, arcs, from: "start:" + key });
    if (s.pol) update(id, (b) => { b.pol = { ...s.pol }; }, true); else suggestPolarity(id);
    location.hash = buildHref(id);
  }

  // Sammlung (#/builds)
  let listQuery = "";
  function renderList() {
    const box = document.getElementById("builds-list");
    if (!box) return;
    A.loadMods(); loadArcanes(); loadTops();
    const all = Object.entries(builds()).sort((a, b) => (b[1].up || "").localeCompare(a[1].up || ""));
    const q = listQuery.trim().toLowerCase();
    const list = all.filter(([, b]) => !q || [b.name, itemOf(b)?.name, b.note].some((s) => s && s.toLowerCase().includes(q)));
    const starters = modIdx() ? starterCards(null, "own") : "";
    const topCards = modIdx() ? starterCards(null, "top") : "";
    const topN = (topCards.match(/class="item bcard starter"/g) || []).length;
    document.getElementById("builds-summary").innerHTML = `<div class="hero"><div class="kicker">Arsenal</div><div class="ptitle">Build-Sammlung</div>
      <div class="m">Deine Mod-Setups pro Frame und Waffe. Tipp auf einen Slot zum Ändern. Fehlende Mods und Kapazität rechnet der Helper mit.</div></div>
      <div class="bnew">
        <input id="b-item" list="b-items" type="search" placeholder="Neuer Build für … (z. B. Nekros, Ignis Wraith)" autocomplete="off">
        <datalist id="b-items">${S().items.filter((i) => layout(i).n || layout(i).arcs).map((i) => `<option value="${esc(i.name)}">`).join("")}</datalist>
        <button class="btn" id="b-create" type="button">Anlegen</button>
      </div>
      <details class="bimport"><summary>Build-Code oder Link einfügen</summary>
        <div class="bnew"><input id="b-code" type="text" placeholder="WFH1.… oder Link" autocomplete="off"><button class="btn" id="b-import" type="button">Ansehen</button></div>
        <div class="m" id="b-import-err"></div></details>`;
    box.innerHTML = (starters ? `<h2>Vorschläge zum Übernehmen</h2><div class="list blist">${starters}</div>` : "") +
      (topN ? `<details class="btops"><summary><h2>Top-Builds von Overframe · ${topN}</h2><span class="m">Die beliebtesten Builds für deine Frames und Waffen, Texte auf Deutsch. Übernehmen legt eine eigene Kopie an.</span></summary><div class="list blist">${topCards}</div></details>` : "") +
      `<h2>Meine Builds${all.length ? ` · ${all.length}` : ""}</h2>` +
      (all.length > 4 ? `<input id="b-search" type="search" class="bsearch" placeholder="Builds durchsuchen" value="${esc(listQuery)}" autocomplete="off">` : "") +
      (list.length ? `<div class="list blist">${list.map(([id, b]) => cardHtml(id, b)).join("")}</div>`
        : `<div class="empty">${all.length ? "Kein Build passt zur Suche." : "Noch keine eigenen Builds. Übernimm einen Vorschlag oder leg oben einen an. Auf jeder Item-Seite gibt es außerdem den Link zu den Top-Builds auf Overframe."}</div>`) +
      `<div class="m" id="b-sync">${(S().partsSync || "")}</div>`;
  }

  // Fähigkeiten eines Frames mit offiziellen deutschen Namen
  function abilitiesFor(item) {
    if (!item || !abil || !["Warframes", "Archwing", "Necramechs"].includes(item.group)) return null;
    return abil[item.name] || abil[baseName(item.name)] || null;
  }
  function abilitiesHtml(item, open) {
    const f = abilitiesFor(item);
    if (!f) return "";
    return `<details class="babil"${open ? " open" : ""}><summary>Fähigkeiten (deutsche Namen wie im Spiel)</summary><ol>
      ${f.ab.map((a) => `<li><b>${esc(a.de)}</b>${a.en && a.en !== a.de ? ` <small class="m">(${esc(a.en)})</small>` : ""}<div class="m">${esc(a.d)}</div></li>`).join("")}</ol>
      ${f.passive ? `<div class="m"><b>Passiv:</b> ${esc(f.passive)}</div>` : ""}</details>`;
  }

  // Abschnitt auf der Item-Seite
  function itemSection(item) {
    const L = layout(item);
    if (!L.n && !L.arcs) return "";
    const mine = Object.entries(builds()).filter(([, b]) => b.item === item.id);
    loadTops();
    const st = modIdx() ? starterCards(item) : "";
    return `<h2>Builds</h2><div class="bitem">${abilitiesHtml(item)}
      <a class="ofbtn" href="${overframeUrl(item)}" target="_blank" rel="noopener"><span>Top-Builds auf Overframe</span><small>overframe.gg ↗</small></a>
      ${mine.length ? `<div class="linkrow">${mine.map(([id, b]) => { const c = calc(b); const { miss } = missing(b); return `<a class="pill" href="${buildHref(id)}">${esc(b.name)}<small>${hasInventory() && miss.length ? `${miss.length} fehlen` : `${c.used}/${c.cap}`}</small></a>`; }).join("")}</div>` : ""}
      ${st ? `<div class="list blist">${st}</div>` : ""}
      <button class="mini" data-bnew="${esc(item.id)}">+ Eigenen Build anlegen</button>
      <div class="m">Guter Build auf Overframe gefunden? Leg einen Build an, füg den Link ein und trag die Mods ein, dann hast du ihn hier dauerhaft, auch am Handy.</div></div>`;
  }

  // Welche Top-/Starter-Builds nutzen eine Mod (englischer Name)? Für die Mod-Seite.
  function usingMod(name) {
    loadTops();
    const out = [];
    for (const b of allStarters()) {
      if (!Object.values(b.mods || {}).includes(name)) continue;
      const it = A.state.items.find((i) => i.name === b.item) || A.state.items.find((i) => i.name === b.item + " Prime");
      if (it) out.push({ item: it.name, name: b.name, href: A.itemHref(it.id), votes: b.votes || 0 });
    }
    return out.sort((a, b) => b.votes - a.votes);
  }

  // Build-Seite (#/b/<id>)
  function page(id) {
    A.loadMods(); loadArcanes(); loadTops();
    const b = builds()[id];
    if (!b) return `<div class="empty">Build nicht gefunden. <a href="#/builds">Zur Sammlung</a></div>`;
    return editorHtml(b, id, false);
  }
  function editorHtml(b, id, preview) {
    const it = itemOf(b);
    if (!modIdx()) return `<div class="empty">Lade Mods …</div>`;
    const c = calc(b);
    const { miss, notMax } = missing(b);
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
      const state = inv ? (owned ? (A.modMaxed(r.m.id) ? "" : `<span class="bstate">nicht max.</span>`) : `<span class="bstate miss">fehlt</span>`) : "";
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
        ${x ? A.pipsHtml(x.max || ARC_RANK_MAX, a.r) : ""}</div>`;
    }).join("");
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
        <div class="arsenal">
          ${top.length ? `<div class="bgrid top">${top.map(slot).join("")}</div>` : ""}
          ${rest.length ? `<div class="bgrid">${rest.map(slot).join("")}</div>` : ""}
          ${c.L.arcs ? `<div class="barcs">${arcSlots}</div>` : ""}
        </div>
        ${preview ? "" : `<div class="m bhelp">Tipp auf einen Slot: Mod wählen, Rang ändern. Tipp auf den kleinen Kreis oben links: Slot-Polarität setzen (gedrückt halten: rückwärts). Grüne Kapazität = Polarität passt, rot = passt nicht.</div>`}
      </div><div class="pcol">${statsHtml(b)}${missHtml}${of}${meta}<div class="m" id="b-sync">${preview ? "" : (S().partsSync || "")}</div></div></div>`;
  }
  // Ersatz für fehlende Primed-Mods: die normale Version, wenn vorhanden
  function subst(m) {
    if (!m.n.startsWith("Primed ")) return "";
    const alt = modIdx().byName[m.n.slice(7)];
    return alt && A.modCount(alt.id) ? `<div class="m">Bis dahin geht ${esc(alt.de)}, die hast du.</div>` : "";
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
      const curId = S().page?.kind === "b" ? S().page.arg : null;
      if (t.closest("[data-bclose]")) return closePick();
      const bp = t.closest("[data-bpick]"); if (bp && pick) return pickChoose(bp.dataset.bpick);
      const br = t.closest("[data-brank]"); if (br && pick) return pickRank(br.dataset.brank);
      if (t.closest("[data-bremove]") && pick) return pickRemove();
      if (t.closest("#bpick")) return;
      const st = t.closest("[data-bstart]"); if (st) return takeStarter(st.dataset.bstart);
      const nw = t.closest("[data-bnew]");
      if (nw) { const it = A.byId()[nw.dataset.bnew]; location.hash = buildHref(createBuild(nw.dataset.bnew, { name: `Mein ${baseName(it?.name || "")}-Build` })); return; }
      if (t.id === "b-create") return createFromInput();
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
      if (!curId) return;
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
      if (pol && S().page?.kind === "b") { e.preventDefault(); cyclePol(S().page.arg, pol.dataset.bpol, true); }
    });
    document.addEventListener("input", (e) => {
      if (e.target.id === "bpick-q" && pick) { pick.q = e.target.value; renderPick(); }
      if (e.target.id === "b-search") { listQuery = e.target.value; const pos = e.target.selectionStart; renderList(); const q = document.getElementById("b-search"); if (q) { q.focus(); q.setSelectionRange(pos, pos); } }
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
      if (e.key === "Enter" && e.target.id === "b-item") createFromInput();
      if (e.key === "Enter" && e.target.id === "b-code") document.getElementById("b-import")?.click();
    });
    window.addEventListener("hashchange", closePick);
  }
  function createFromInput() {
    const v = document.getElementById("b-item")?.value.trim().toLowerCase();
    if (!v) return;
    const it = S().items.find((i) => i.name.toLowerCase() === v) || S().items.find((i) => i.name.toLowerCase().startsWith(v));
    if (!it) { toast("Item nicht gefunden"); return; }
    location.hash = buildHref(createBuild(it.id, { name: `Mein ${baseName(it.name)}-Build` }));
  }

  function init(api) { A = api; bind(); }
  return {
    init, renderList, itemSection, loadArcanes, usingMod, statsHtml, loadoutHtml, loadout,
    page: (kind, arg) => (kind === "bi" ? previewPage(arg) : page(arg)),
    // Für Tests
    _encode: encode, _decode: decode, _calc: calc,
  };
})();
