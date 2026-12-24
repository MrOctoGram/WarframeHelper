// Jeder Build-Vorschlag hat eine Anleitung, und alle Namen darin gibt es wirklich.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const json = (f) => JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", f), "utf8"));

const tops = json("top-builds.json").builds;
const { guides, mods: texts, fill } = json("build-guides.json");
const abil = json("abilities.json").frames;
const mods = new Map(json("mods.json").mods.map((m) => [m.n, m]));
const arcs = new Set(json("arcanes.json").arcanes.map((a) => a.n));
const known = (n) => mods.has(n) || arcs.has(n);

test("jeder Top-Build hat eine Anleitung mit Schritten", () => {
  for (const b of tops) {
    const g = guides[b.key];
    assert.ok(g, `${b.key}: keine Anleitung`);
    assert.ok(g.lead && g.good.length && g.steps.length >= 3 && g.ease >= 1 && g.ease <= 5, `${b.key}: unvollständig`);
    for (const x of g.steps) assert.ok(x.ab || x.icon || (x.helminth && g.helminth), `${b.key}: Schritt „${x.t}“ ohne Symbol`);
  }
});

test("alle Mods und Arkana der Top-Builds gibt es, jede mit Begründung", () => {
  for (const b of tops) {
    for (const n of Object.values(b.mods)) assert.ok(mods.has(n), `${b.key}: Mod ${n} fehlt in mods.json`);
    for (const n of b.arcs) assert.ok(arcs.has(n), `${b.key}: Arkana ${n} fehlt in arcanes.json`);
    for (const n of [...Object.values(b.mods), ...b.arcs]) assert.ok(guides[b.key].why?.[n] || texts[n]?.why, `${b.key}: kein Grund für ${n}`);
  }
});

test("Ersatz-Mods, Reihenfolge und Platzhalter nennen echte Namen", () => {
  for (const [k, l] of Object.entries(fill)) for (const n of l) assert.ok(known(n), `fill ${k}: ${n}`);
  for (const [k, t] of Object.entries(texts)) for (const n of [k, ...(t.alts || [])]) assert.ok(known(n), `mods ${k}: ${n}`);
  for (const [k, g] of Object.entries(guides)) {
    for (const n of [...(g.order || []), ...Object.keys(g.why || {}), ...Object.entries(g.alts || {}).flat(2)]) assert.ok(known(n), `${k}: ${n}`);
    if (g.helminth) assert.ok(abil[g.helminth.frame]?.ab[g.helminth.ab - 1], `${k}: Helminth-Fähigkeit`);
  }
  for (const [, kind, n] of JSON.stringify({ guides, texts }).matchAll(/\{([ma]):([^}]+)\}/g)) assert.ok(kind === "m" ? mods.has(n) : arcs.has(n), `Platzhalter ${n}`);
});

test("Reihenfolge der Plätze ergibt die richtigen Elemente (Overframe zählt rückwärts)", () => {
  const at = (key, n) => Number(Object.entries(tops.find((b) => b.key === key).mods).find(([, m]) => m === n)[0]);
  // Kälte und Gift müssen vor der Hitze kommen, sonst wird aus „Virus und Hitze“ Explosion oder Gas
  assert.ok(Math.max(at("of-akstiletto", "Frostbite"), at("of-akstiletto", "Pistol Pestilence")) < at("of-akstiletto", "Primed Heated Charge"));
  assert.ok(Math.max(at("of-orthos-prime", "Vicious Frost"), at("of-orthos-prime", "Virulent Scourge")) < at("of-orthos-prime", "Volcanic Edge"));
});
