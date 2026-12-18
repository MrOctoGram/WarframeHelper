// WarframeHelper: Build-Werte.
// Rechnet aus Grundwerten (data/stats.json) und den Mods eines Builds die Endwerte aus:
// Warframe: Fähigkeitsstärke/-dauer/-reichweite/-effizienz, Gesundheit, Schilde, Rüstung, Energie.
// Waffe: Schaden je Element (mit Element-Kombination in Slot-Reihenfolge), Krit., Status, Feuerrate, Ø Schaden/s.
// Läuft im Browser (window.WFHStats) und in Node-Tests (module.exports).
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.WFHStats = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const PRIMARY = ["Hitze", "Kälte", "Elektrizität", "Gift"];
  const COMBO = {
    "Hitze+Kälte": "Explosion", "Elektrizität+Hitze": "Strahlung", "Gift+Hitze": "Gas",
    "Elektrizität+Kälte": "Magnetismus", "Gift+Kälte": "Virus", "Elektrizität+Gift": "Korrosion",
  };
  const PHYS = ["Einschlag", "Durchschlag", "Schnitt"];
  const COMBINED = ["Explosion", "Strahlung", "Gas", "Magnetismus", "Virus", "Korrosion"];
  const ELEMENTS = [...PRIMARY, ...COMBINED];
  const combine = (a, b) => COMBO[[a, b].sort().join("+")];

  // Welche Mod-Zeile welchen Wert ändert (deutsche Texte aus data/mods.json)
  const KEY = {
    "Fähigkeitsstärke": "str", "Fähigkeitsdauer": "dur", "Fähigkeitsreichweite": "rng", "Fähigkeitseffizienz": "eff",
    "Gesundheit": "h", "Schildkapazität": "s", "Rüstung": "a", "Maximale Energie": "e",
    "Schaden": "dmg", "Nahkampfschaden": "dmg",
    "Krit. Chance": "cc", "Krit. Chance (x2 für Schwere Angriffe)": "cc", "Krit. Schaden": "cd",
    "Statuschance": "sc", "Feuerrate": "fr", "Feuerrate (x2 für Bögen)": "fr", "Angriffsgeschwindigkeit": "fr",
    "Mehrfachschuss": "ms", "Magazingröße": "mag", "Nachladegeschwindigkeit": "rl",
  };
  const LINE = /^([+-]?\d+(?:[.,]\d+)?)\s*(%|s|m)?\s+(.+)$/;

  // Wert einer Mod-Zeile auf Rang r: Werte steigen linear, Rang 0 = 1/(max+1) des Maximalwerts
  function lineAt(line, rank, max) {
    const m = LINE.exec(String(line || "").trim());
    if (!m) return null;
    const full = parseFloat(m[1].replace(",", "."));
    const r = Math.max(0, Math.min(rank ?? max, max));
    const v = max > 0 ? (full * (r + 1)) / (max + 1) : full;
    return { v, unit: m[2] || "", label: m[3].trim() };
  }

  // mods: [{ st: [...], max, r }] in Slot-Reihenfolge
  function sumMods(mods) {
    const add = {}, other = {}, elems = [], cond = [];
    for (const mod of mods) {
      for (const line of mod.st || []) {
        const x = lineAt(line, mod.r, mod.max || 0);
        if (!x) { cond.push({ text: line, full: (mod.r ?? 0) >= (mod.max || 0) }); continue; }
        const k = KEY[x.label];
        if (x.unit === "%" && (ELEMENTS.includes(x.label) || PHYS.includes(x.label))) { elems.push([x.label, x.v / 100]); continue; }
        if (k && x.unit === "%") { add[k] = (add[k] || 0) + x.v / 100; continue; }
        if (k && !x.unit) { add[k + "+"] = (add[k + "+"] || 0) + x.v; continue; }
        const ok = x.label + (x.unit && x.unit !== "%" ? ` (${x.unit})` : x.unit === "%" ? " %" : "");
        other[ok] = (other[ok] || 0) + x.v;
      }
    }
    return { add, other, elems, cond };
  }

  function frame(base, mods) {
    const { add, other, cond } = sumMods(mods);
    const pct = (k) => 1 + (add[k] || 0);
    const abil = {
      str: pct("str"),
      dur: Math.max(0.125, pct("dur")),
      rng: Math.max(0.34, pct("rng")),
      eff: Math.min(1.75, Math.max(0.25, pct("eff"))),
    };
    const flat = (k) => add[k + "+"] || 0;
    const vit = base ? {
      h: Math.round((base.h || 0) * pct("h") + flat("h")),
      s: Math.round((base.s || 0) * pct("s") + flat("s")),
      a: Math.round((base.a || 0) * pct("a") + flat("a")),
      e: Math.round((base.e || 0) * pct("e") + flat("e")),
    } : null;
    return { kind: "frame", abil, effRaw: pct("eff"), vit, add, other, cond };
  }

  // Elemente in Slot-Reihenfolge zusammenfassen und kombinieren; Eigenschaden der Waffe kommt zuletzt dazu.
  function mixElements(modElems, innate) {
    const order = [], val = {};
    const push = (t, v) => { if (!(t in val)) { order.push(t); val[t] = 0; } val[t] += v; };
    for (const [t, v] of modElems) push(t, v);
    for (const [t, v] of innate) push(t, v);
    const out = {};
    const prim = order.filter((t) => PRIMARY.includes(t));
    for (const t of order) if (!PRIMARY.includes(t)) out[t] = (out[t] || 0) + val[t];
    for (let i = 0; i < prim.length; i += 2) {
      const a = prim[i], b = prim[i + 1];
      if (b) { const c = combine(a, b); out[c] = (out[c] || 0) + val[a] + val[b]; }
      else out[a] = (out[a] || 0) + val[a];
    }
    return out;
  }

  function weapon(base, mods) {
    const { add, other, elems, cond } = sumMods(mods);
    if (!base || !base.d) return { kind: "weapon", noBase: true, add, other, cond, elements: Object.keys(mixElements(elems.filter(([t]) => !PHYS.includes(t)), [])) };
    const dmgMul = 1 + (add.dmg || 0);
    const baseTotal = Object.values(base.d).reduce((s, v) => s + v, 0);
    const phys = {};
    for (const t of PHYS) if (base.d[t]) phys[t] = base.d[t] * dmgMul * (1 + elems.filter(([e]) => e === t).reduce((s, [, v]) => s + v, 0));
    const innate = Object.entries(base.d).filter(([t]) => !PHYS.includes(t)).map(([t, v]) => [t, v / baseTotal]);
    const modEl = elems.filter(([t]) => !PHYS.includes(t));
    const mixed = mixElements(modEl, innate);
    const dmg = { ...phys };
    for (const [t, f] of Object.entries(mixed)) dmg[t] = (dmg[t] || 0) + f * baseTotal * dmgMul;
    const total = Object.values(dmg).reduce((s, v) => s + v, 0);
    const cc = (base.cc || 0) * (1 + (add.cc || 0));
    const cd = (base.cd || 1) * (1 + (add.cd || 0));
    const sc = (base.sc || 0) * (1 + (add.sc || 0));
    const fr = (base.fr || 1) * (1 + (add.fr || 0));
    const ms = (base.ms || 1) * (1 + (add.ms || 0));
    const mag = base.mag ? Math.max(1, Math.round(base.mag * (1 + (add.mag || 0)))) : null;
    const rl = base.rl ? base.rl / Math.max(0.1, 1 + (add.rl || 0)) : null;
    const critAvg = 1 + Math.max(0, cc) * (cd - 1);
    const dps = total * ms * fr * critAvg;
    const baseDps = baseTotal * (base.ms || 1) * (base.fr || 1) * (1 + (base.cc || 0) * ((base.cd || 1) - 1));
    const elements = Object.keys(dmg).filter((t) => ELEMENTS.includes(t));
    return { kind: "weapon", melee: !!base.m, dmg, total, cc, cd, sc, fr, ms, mag, rl, dps, baseDps, elements, add, other, cond };
  }

  // Wie gut passen die Elemente zu einer Fraktion? weak/res: Listen deutscher Elementnamen
  function factionFit(elements, weak = [], res = []) {
    const good = elements.filter((e) => weak.includes(e));
    const bad = elements.filter((e) => res.includes(e));
    return { good, bad, score: good.length * 2 - bad.length };
  }
  // Welches zusätzliche Grundelement würde eine Schwäche treffen? (für Tipps)
  function suggestElement(elements, weak = []) {
    const tips = [];
    const singles = elements.filter((e) => PRIMARY.includes(e));
    for (const w of weak) {
      if (elements.includes(w)) continue;
      if (PRIMARY.includes(w)) { tips.push({ add: w, gives: w }); continue; }
      for (const s of singles) for (const p of PRIMARY) if (p !== s && combine(s, p) === w) tips.push({ add: p, gives: w });
    }
    return tips;
  }

  return { lineAt, sumMods, frame, weapon, mixElements, combine, factionFit, suggestElement, PRIMARY, ELEMENTS, PHYS };
});
