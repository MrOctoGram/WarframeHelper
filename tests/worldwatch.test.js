// Tests für app/worldwatch.js (was „für dich“ ist): node --test tests/worldwatch.test.js
const test = require("node:test");
const assert = require("node:assert");
const W = require("../app/worldwatch.js");

const NOW = Date.parse("2026-12-18T18:30:00Z"); // 19:30 in Berlin
const ci = (key, count = 1) => ({ uniqueName: `/Lotus/Types/Recipes/Weapons/WeaponParts/${key.replace(/ /g, "")}`, type: key, key, count });
const world = {
  invasions: [
    { id: "a1", node: "Adaro (Sedna)", desc: "Corpus Siege", completion: 40, completed: false, vsInfestation: false,
      attacker: { faction: "Corpus", reward: { countedItems: [ci("Dera Vandal Barrel")] } }, defender: { faction: "Grineer", reward: { countedItems: [ci("Latron Wraith Stock")] } } },
    { id: "a2", node: "Pallas (Ceres)", desc: "Corpus Siege", completion: 60, completed: false, vsInfestation: false,
      attacker: { faction: "Corpus", reward: { countedItems: [ci("Fieldron", 3)] } }, defender: { faction: "Grineer", reward: { countedItems: [ci("Detonite Injector", 3)] } } },
    { id: "a3", node: "Venera (Venus)", desc: "Infested Outbreak", completion: 10, completed: false, vsInfestation: true,
      attacker: { reward: null }, defender: { faction: "Corpus", reward: { countedItems: [ci("Orokin Reactor Blueprint")] } } },
    { id: "done", node: "X", completed: true, attacker: { reward: { countedItems: [ci("Dera Vandal Barrel")] } }, defender: {} },
  ],
  alerts: [{ id: "al", expiry: "2026-12-19T21:00:00Z", mission: { node: "Gaia (Earth)", type: "Interception", faction: "Grineer", minEnemyLevel: 10, maxEnemyLevel: 15, reward: { countedItems: [ci("Sentient Blueprint")] } } }],
  voidTrader: { activation: "2026-12-18T13:00:00Z", expiry: "2026-12-20T13:00:00Z", location: "Kronia Relay (Saturn)", inventory: [{ uniqueName: "/Lotus/StoreItems/Weapons/Tenno/Pistol/PrismaTwinGremlins" }] },
};
const watch = {
  wants: { "Dera Vandal Barrel": { de: "Dera Vandal Lauf", item: "/x/DeraVandal", mastery: 3000 } },
  res: { "Detonite Injector": { de: "Detonit-Injektor", need: 3, have: 0 } },
  items: { "/Lotus/Weapons/Tenno/Pistol/PrismaTwinGremlins": "Prisma Twin Gremlins" },
  foundry: [{ id: "/x/Ember", name: "Ember Prime", done: "2026-12-18T17:00:00Z" }],
  buildNow: [{ name: "Nekros Prime", mastery: 6000 }],
  prefs: {},
};

test("Invasion mit fehlendem Vandal-Teil wird gefunden, nur auf der richtigen Seite", () => {
  const ev = W.events(world, watch, { now: NOW });
  const inv = ev.filter((e) => e.id.startsWith("inv:a1"));
  assert.strictEqual(inv.length, 1);
  assert.strictEqual(inv[0].id, "inv:a1:attacker");
  assert.match(inv[0].title, /Dera Vandal Lauf/);
  assert.ok(!ev.some((e) => e.id.startsWith("inv:done")));
});

test("Ressource für Bauprojekt und Orokin-Reaktor zählen", () => {
  const ev = W.events(world, watch, { now: NOW });
  assert.ok(ev.some((e) => e.id === "inv:a2:defender" && /Detonit-Injektor/.test(e.title)));
  const reactor = ev.find((e) => e.id === "inv:a3:defender");
  assert.ok(reactor && reactor.kind === "extra");
  const off = W.events(world, { ...watch, prefs: { extra: false } }, { now: NOW });
  assert.ok(!off.some((e) => e.id === "inv:a3:defender"));
});

test("Baro, Schmiede fertig und Jetzt bauen", () => {
  const ev = W.events(world, watch, { now: NOW });
  assert.ok(ev.some((e) => e.kind === "trader" && /Prisma Twin Gremlins/.test(e.body)));
  assert.ok(ev.some((e) => e.kind === "foundry" && /Ember Prime/.test(e.title) && /Nekros Prime/.test(e.body)));
  assert.ok(ev.some((e) => e.kind === "build" && e.id === "build:2026-12-18"));
  // Vor 17 Uhr (Berlin) kein „Jetzt bauen“
  const early = W.events(world, watch, { now: Date.parse("2026-12-18T10:00:00Z") });
  assert.ok(!early.some((e) => e.kind === "build"));
});

test("Schiedsgericht aus dem Zeitplan", () => {
  const t0 = Math.floor(NOW / 1000 / 3600) * 3600;
  const text = `${t0 - 3600},SolNode101\n${t0},ClanNode17\n${t0 + 3600},SolNode707\n`;
  const arbys = W.parseArbys(text, NOW, 1);
  const nodes = { ClanNode17: { n: "Assur (Uranus)", t: "MT_SURVIVAL", tn: "Überleben", f: "FC_INFESTATION" }, SolNode707: { n: "Hyf (Deimos)", t: "MT_DEFENSE", tn: "Verteidigung" } };
  const cur = W.currentArbitration(arbys, nodes, NOW);
  assert.strictEqual(cur.name, "Assur (Uranus)");
  const ev = W.events({}, { prefs: { arbitration: true } }, { now: NOW, arbys, nodes });
  assert.ok(ev.some((e) => e.kind === "arbitration" && e.on && /Überleben/.test(e.title)));
  assert.strictEqual(W.upcomingArbitrations(arbys, nodes, NOW, 3)[0].name, "Hyf (Deimos)");
});

test("Ereignis-IDs bleiben stabil (kein doppeltes Verschicken)", () => {
  const a = W.events(world, watch, { now: NOW }).map((e) => e.id);
  const b = W.events(world, watch, { now: NOW + 5 * 60000 }).map((e) => e.id);
  assert.deepStrictEqual(a, b);
});
