// Rotationen aus app/wochen.js gegen Stände, die das Wiki am 24.12.2026 anzeigte. Aufruf: node --test tests/wochen.test.js
const test = require("node:test");
const assert = require("node:assert");
const W = require("../app/wochen.js");
const T = Date.UTC(2026, 11, 24, 23);

test("Stand vom 24.12.2026 stimmt mit dem Wiki überein", () => {
  assert.equal(W.genesis(T).letter, "H");
  assert.ok(W.genesis(T).weapons.includes("Dera"));
  assert.deepEqual(W.circuit(T).frames, ["Saryn", "Vauban", "Nova"]);
  assert.equal(W.coda(T).batch, "B");
  assert.equal(W.teshin(T).n, "Gewehr-Riven-Mod");
  assert.equal(W.archon(T).n, "Archon Amar");
});

test("Genesis: Start am 22.06.2026 mit Vectis und Stug", () => {
  assert.ok(W.genesis(Date.UTC(2026, 5, 22, 1)).weapons.includes("Stug"));
});

test("Wechsel genau zur Grenze, Wochen beginnen montags 00:00 UTC", () => {
  const g = W.genesis(T);
  assert.equal(new Date(g.from).toISOString(), "2026-12-21T00:00:00.000Z");
  assert.equal(W.genesis(g.to - 1).letter, "H");
  assert.equal(W.genesis(g.to).letter, "I");
  assert.equal(W.coda(W.coda(T).to).batch, "A");
  assert.equal(W.week(T).to, g.to);
});

test("Plan zeigt jede Woche genau einmal und keine Waffe doppelt", () => {
  const p = W.genesisPlan(T);
  assert.equal(new Set(p.map((x) => x.letter)).size, 9);
  assert.equal(new Set(W.GENESIS.flat()).size, 45);
  assert.equal(new Set([...W.CODA.A, ...W.CODA.B]).size, 14);
});

test("Alle genannten Waffen gibt es in den Itemdaten", () => {
  const names = new Set(require("../data/items.json").items.map((i) => i.name));
  for (const n of [...W.GENESIS.flat(), ...W.CODA.A, ...W.CODA.B]) assert.ok(names.has(n), n);
});
