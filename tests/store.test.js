// Tests für das Zusammenführen in app/store.js:  node --test tests/
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const window = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../app/store.js"), "utf8"), { window, document: { documentElement: { dataset: {} } }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, TextEncoder, TextDecoder, btoa, atob, setTimeout });
const { merge3, diff, apply } = window.WFHStore;
const plain = (x) => JSON.parse(JSON.stringify(x));

test("Änderungen von zwei Geräten an verschiedenen Einträgen bleiben beide", () => {
  const base = { have: { a: 1, b: 2 }, res: { Forma: 3 } };
  const handy = { have: { a: 2, b: 2 }, res: { Forma: 3 } };
  const inventur = { have: { a: 1, b: 2, c: 1 }, res: { Forma: 10 } };
  assert.deepStrictEqual(plain(merge3(base, handy, inventur)), { have: { a: 2, b: 2, c: 1 }, res: { Forma: 10 } });
});

test("Löschen wird übertragen, ohne fremde neue Einträge zu löschen", () => {
  const base = { have: { a: 1, b: 1 } };
  const local = { have: { b: 1 } };
  const remote = { have: { a: 1, b: 1, neu: 4 } };
  assert.deepStrictEqual(plain(merge3(base, local, remote)), { have: { b: 1, neu: 4 } });
});

test("Ziele (Liste mit id) werden je Eintrag zusammengeführt", () => {
  const base = { goals: [{ id: "g1", t: "A" }] };
  const local = { goals: [{ id: "g1", t: "A", paused: true }, { id: "g2", t: "B" }] };
  const remote = { goals: [{ id: "g1", t: "A" }, { id: "g3", t: "C" }] };
  assert.deepStrictEqual(plain(merge3(base, local, remote)), { goals: [{ id: "g1", t: "A", paused: true }, { id: "g3", t: "C" }, { id: "g2", t: "B" }] });
});

test("Neuer Bereich, den es auf dem Server noch nicht gibt, kommt hinzu", () => {
  assert.deepStrictEqual(plain(merge3({ have: {} }, { have: {}, daily: { x: 1 } }, { have: { a: 1 } })), { have: { a: 1 }, daily: { x: 1 } });
});

test("Änderung an anderswo gelöschtem Unterobjekt wird verworfen statt halb angelegt", () => {
  const base = { builds: { b1: { name: "X", mods: [1] } } };
  const local = { builds: { b1: { name: "Y", mods: [1] } } };
  const remote = { builds: {} };
  assert.deepStrictEqual(plain(merge3(base, local, remote)), { builds: {} });
});

test("Ohne Änderung bleibt der Serverstand unverändert", () => {
  const s = { have: { a: 1 }, goals: [] };
  assert.strictEqual(diff(s, plain(s)).length, 0);
  assert.deepStrictEqual(plain(apply({ have: { z: 9 } }, diff(s, plain(s)))), { have: { z: 9 } });
});
