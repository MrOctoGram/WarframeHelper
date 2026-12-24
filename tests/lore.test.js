// Geschichte: Quest-Reihenfolge und Erkennung erledigter Quests (app/lore.js, data/lore.json)
const test = require("node:test");
const assert = require("node:assert");
const { questStatus, nextQuests, fragDone } = require("../app/lore.js");
const lore = require("../data/lore.json");
const items = require("../data/items.json").items;
const ids = new Set(lore.quests.map((q) => q.id));

test("Daten: Verweise stimmen, jede Voraussetzung steht vor ihrer Quest", () => {
  assert.equal(ids.size, lore.quests.length);
  const at = Object.fromEntries(lore.quests.map((q, n) => [q.id, n]));
  const main = (q) => !["side", "frame"].includes(q.arc);
  for (const q of lore.quests) {
    for (const k of ["n", "teaser", "story", "start", "reward", "wiki", "date"]) assert.ok(q[k], `${q.id}: ${k} fehlt`);
    for (const r of q.req || []) { assert.ok(ids.has(r), `${q.id} -> ${r}`); if (main(q)) assert.ok(at[r] < at[q.id], `${r} muss vor ${q.id} stehen`); }
    if (q.item) assert.ok(items.some((i) => i.id === q.item), `${q.id}: ${q.item}`);
  }
  for (const m of [lore.nodes, lore.syn, lore.statm, lore.begun]) for (const id of Object.values(m)) assert.ok(ids.has(id), id);
  for (const x of [...lore.timeline, ...lore.series]) if (x.gate) assert.ok(ids.has(x.gate), x.gate);
});

test("Fragmente haben eindeutige Kennungen", () => {
  const all = [...lore.ceph, ...lore.series].flatMap((g) => g.l.map((x) => x.id)).concat(lore.songs.flatMap((g) => g.l), lore.prex.map((x) => x.n), lore.fighter.flatMap((g) => g.l.map((n) => `ff:${n}`)));
  const dup = all.filter((x, i) => all.indexOf(x) !== i);
  assert.deepEqual(dup.filter((x) => !lore.prex.some((p) => p.n === x)), []);
});

test("geschaffte Missionen erledigen die Quest und alles davor", () => {
  const st = questStatus(lore, { missions: { SolNode850: { c: 1 } } });
  for (const id of ["die-hex", "der-neue-krieg", "natah", "erwachen"]) assert.equal(st[id].s, "done", id);
  assert.equal(st.tau.s, "open");
  assert.equal(st["der-lehrer"].s, "maybe"); // kam erst später dazu
});

test("eigene Haken gehen vor, angefangen ist nicht erledigt", () => {
  const p = { missions: { SolNode850: { c: 1 } }, lore: { types: ["/Lotus/Types/TauPrequel/Quest/Weapons/X"], scans: {} } };
  const st = questStatus(lore, p, { "die-hex": 0, lua: undefined });
  assert.equal(st["die-hex"].s, "open");
  assert.equal(st["der-alte-frieden"].s, "begun");
  assert.ok(nextQuests(lore, st).main.some((q) => q.id === "der-alte-frieden"));
});

test("Fortuna-Fragmente werden einzeln aus dem Profil erkannt", () => {
  const p = { lore: { scans: { "/Lotus/Types/Lore/Fragments/SolarisFragments/EudicoLoreFragmentADeco": 1 } } };
  assert.equal(fragDone("SolarisFragments/EudicoLoreFragmentA", p), "auto");
  assert.equal(fragDone("SolarisFragments/EudicoLoreFragmentB", p), "");
});
