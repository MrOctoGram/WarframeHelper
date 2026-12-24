// Prüft die gebauten Relikt- und Missionsdaten auf Fehler, die schon einmal in der App standen.
const test = require("node:test");
const assert = require("node:assert");
const read = (f) => JSON.parse(require("fs").readFileSync(require("path").join(__dirname, "..", f), "utf8"));
const { relics, asOf } = read("data/relics.json");
const missions = read("data/missions.json");

test("Seltenheit passt zur Chance (25,33 % ist gewöhnlich)", () => {
  const want = { 25.33: "Common", 11: "Uncommon", 2: "Rare" };
  for (const [n, r] of Object.entries(relics)) for (const rw of r.rw) if (want[rw.c]) assert.equal(rw.r, want[rw.c], `${n}: ${rw.n}`);
});

test("Farmbare Relikte haben einen Fundort, die im Vault keinen", () => {
  for (const [n, r] of Object.entries(relics)) assert.equal(!r.v, r.best.length > 0, n);
  assert.ok(asOf, "Stand der Drop-Tabelle fehlt");
});

test("Relikte in den Missionstabellen und in der Relikt-Liste sind dieselben", () => {
  const inMissions = new Set(missions.decks.flat(2).filter((e) => e[3]).map((e) => e[0].replace(/ (Relic|Relikt).*$/, "")));
  const bad = [...inMissions].filter((n) => relics[n] && relics[n].v);
  assert.deepEqual(bad, []);
});
