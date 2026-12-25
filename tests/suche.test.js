const test = require("node:test");
const assert = require("node:assert");
const S = require("../app/suche.js");
const hit = (q, ...names) => S.score(S.query(q), ...names);

test("genauer Name vor Anfang vor Wort vor Teilstück", () => {
  assert.ok(hit("ember", "Ember") > hit("ember", "Ember Prime"));
  assert.ok(hit("ember", "Ember Prime") > hit("prime", "Ember Prime"));
  assert.ok(hit("prime", "Ember Prime") > hit("mber", "Ember Prime"));
  assert.equal(hit("nekros", "Ember"), 0);
});
test("Leerzeichen, Umlaute, Satzzeichen und Reihenfolge sind egal", () => {
  assert.equal(hit("  ember   prime ", "Ember Prime"), 4);
  assert.ok(hit("uberleben", "Überleben"));
  assert.ok(hit("prime ember", "Ember Prime"));
  assert.ok(hit("profit taker", "Profit-Taker"));
  assert.ok(hit("profittaker", "Profit-Taker"));
  assert.ok(hit("ember prime systeme", "Ember Prime Systeme"));
  assert.ok(hit("ember systems", "Ember Prime Systeme"));
});
test("alle Wörter müssen passen, kurze am Wortanfang", () => {
  assert.equal(hit("ember lauf", "Ember Prime Systeme"), 0);
  assert.equal(hit("neo c1", "Neo A11"), 0);
  assert.ok(hit("neo c1", "Neo C10"));
});
test("Absichtswörter stören nicht", () => {
  assert.equal(S.query("nekros build").build, true);
  assert.equal(hit("nekros build", "Nekros"), 4);
  assert.ok(hit("builds", "Builds"));
});
test("Tippfehler werden zum nächsten bekannten Wort", () => {
  const v = S.words(["Ignis Wraith", "Nekros Prime", "Neuroptik", "Ember"]);
  assert.equal(S.correct("ingis", v), "ignis");
  assert.equal(S.correct("nekrso prime", v), "nekros prime");
  assert.equal(S.correct("neurotpik", v), "neuroptik");
  assert.equal(S.correct("ignis", v), null);
  assert.equal(S.correct("xqzzy", v), null);
});
