const test = require("node:test");
const assert = require("node:assert");
const S = require("../app/buildstats.js");

test("Mod-Wert je Rang", () => {
  const x = S.lineAt("+165 % Schaden", 10, 10);
  assert.strictEqual(x.v, 165);
  assert.strictEqual(Math.round(S.lineAt("+165 % Schaden", 0, 10).v), 15);
  assert.strictEqual(S.lineAt("Bei Kill: +40 % Schaden", 3, 5), null);
});

test("Warframe: Fähigkeitswerte mit Grenzen", () => {
  const f = S.frame({ h: 270, s: 270, a: 135, e: 175 }, [
    { st: ["+30 % Fähigkeitsstärke"], max: 5, r: 5 },
    { st: ["+99 % Fähigkeitsstärke", "-55 % Fähigkeitseffizienz"], max: 10, r: 10 },
    { st: ["+30 % Fähigkeitseffizienz"], max: 5, r: 5 },
    { st: ["+90 % Fähigkeitsreichweite", "-60 % Fähigkeitsstärke"], max: 5, r: 5 },
    { st: ["+100 % Gesundheit"], max: 10, r: 10 },
  ]);
  assert.strictEqual(Math.round(f.abil.str * 100), 169);
  assert.strictEqual(Math.round(f.abil.eff * 100), 75);
  assert.strictEqual(Math.round(f.abil.rng * 100), 190);
  assert.strictEqual(f.vit.h, 540);
});

test("Waffe: Elemente kombinieren in Slot-Reihenfolge, Eigenelement zuletzt", () => {
  const amprex = { d: { "Elektrizität": 22 }, cc: 0.32, cd: 2.2, sc: 0.22, fr: 12, ms: 1, mag: 100, rl: 2.6 };
  const w = S.weapon(amprex, [{ st: ["+90 % Gift"], max: 5, r: 5 }, { st: ["+165 % Schaden"], max: 10, r: 10 }]);
  assert.deepStrictEqual(w.elements, ["Korrosion"]);
  assert.ok(Math.abs(w.dmg.Korrosion - 22 * 2.65 * 1.9) < 0.01);
  const fit = S.factionFit(w.elements, ["Einschlag", "Korrosion"]);
  assert.strictEqual(fit.score, 2);
  assert.strictEqual(S.combine("Kälte", "Hitze"), "Explosion");
  const two = S.weapon(amprex, [{ st: ["+90 % Hitze"], max: 5, r: 5 }, { st: ["+90 % Kälte"], max: 5, r: 5 }]);
  assert.deepStrictEqual(two.elements.sort(), ["Elektrizität", "Explosion"]);
});

test("Tipp: welches Element fehlt für eine Schwäche", () => {
  const tips = S.suggestElement(["Elektrizität"], ["Einschlag", "Korrosion"]);
  assert.deepStrictEqual(tips, [{ add: "Gift", gives: "Korrosion" }]);
});
