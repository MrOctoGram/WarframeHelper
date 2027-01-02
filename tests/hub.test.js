// Abgleich Tom-Hub <-> Branch data:  node --test tests/hub.test.js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs"), os = require("os"), path = require("path"), http = require("http");
const { execFileSync } = require("child_process");
const { fuehre, main } = require("../scripts/hub_abgleich.js");
const sh = (d, ...a) => execFileSync("git", ["-C", d, "-c", "user.name=t", "-c", "user.email=t@t", ...a], { encoding: "utf8", stdio: "pipe" });

test("zusammenführen: beide Seiten bleiben, Löschen gilt, bei Streit gewinnt der Hub", () => {
  const basis = { have: { a: 1, b: 1, c: 1 }, goals: [{ id: 1, n: "x" }], updatedAt: "1" };
  const m = fuehre({ basis, data: { have: { a: 2, c: 1, d: 1 }, goals: [{ id: 1, n: "x" }, { id: 2, n: "handy" }], updatedAt: "2" } }, { have: { a: 5, b: 1, c: 9 }, goals: [{ id: 1, n: "pc" }], updatedAt: "3" });
  assert.deepStrictEqual(m, { have: { a: 2, c: 9, d: 1 }, goals: [{ id: 1, n: "pc" }, { id: 2, n: "handy" }], updatedAt: "3" });
  assert.deepStrictEqual(fuehre({ basis: null, data: { a: 1 } }, { b: 1 }), { b: 1, a: 1 });
  assert.deepStrictEqual(fuehre({ basis: { a: 1 }, data: { a: 1 } }, null), { a: 1 });
});

test("ganzer Lauf: PC schreibt dazwischen, Handy schreibt dazwischen, nichts geht verloren", async () => {
  const t = fs.mkdtempSync(path.join(os.tmpdir(), "wfh-")), fern = path.join(t, "fern.git"), pc = path.join(t, "pc"), lauf = path.join(t, "lauf");
  execFileSync("git", ["init", "-q", "--bare", "-b", "data", fern]); execFileSync("git", ["clone", "-q", fern, pc], { stdio: "pipe" });
  const schreib = (o) => { fs.writeFileSync(path.join(pc, "watch.json"), JSON.stringify(o)); sh(pc, "add", "."); sh(pc, "commit", "-qm", "x"); sh(pc, "push", "-q", "origin", "HEAD:data"); };
  const lies = () => { sh(pc, "fetch", "-q"); sh(pc, "reset", "-q", "--hard", "origin/data"); return JSON.parse(fs.readFileSync(path.join(pc, "watch.json"), "utf8")); };
  schreib({ x: { a: 1 } }); execFileSync("git", ["clone", "-q", fern, lauf], { stdio: "pipe" });
  const h = { rev: 4, data: { x: { a: 1, handy: 1 } }, basis: { x: { a: 1 } } }; let stoer = true;
  const srv = http.createServer((q, r) => { let b = ""; q.on("data", (c) => (b += c)); q.on("end", () => {
    b = JSON.parse(b); if (q.headers.authorization !== "Bearer t") { r.statusCode = 403; return r.end("{}"); }
    if (b.aktion === "holen") { if (stoer) schreib({ x: { a: 1, pc: 1 } }); return r.end(JSON.stringify({ dateien: { "watch.json": h } })); }
    if (stoer) { stoer = false; h.rev++; h.data = { x: { a: 7, handy: 1 } }; }
    if (b.rev !== h.rev) { r.statusCode = 409; return r.end('{"konflikt":true}'); }
    h.rev++; h.data = b.data; h.basis = b.basis; r.end('{"ok":true}');
  }); });
  await new Promise((f) => srv.listen(0, f));
  const env = { ...process.env, HUB_ABGLEICH: `http://127.0.0.1:${srv.address().port}/`, HUB_AUSWEIS: "t", NO_PROXY: "127.0.0.1", NODE_USE_ENV_PROXY: "0" };
  const geh = () => new Promise((f, n) => require("child_process").execFile(process.execPath, [path.join(__dirname, "../scripts/hub_abgleich.js"), lauf], { env }, (e, o, x) => (e ? n(new Error(x)) : f(o))));
  try {
    await geh(); assert.deepStrictEqual(lies(), { x: { a: 1, pc: 1, handy: 1 } }); assert.deepStrictEqual(h.data, { x: { a: 7, pc: 1, handy: 1 } }); assert.deepStrictEqual(h.basis, { x: { a: 1, pc: 1, handy: 1 } });
    await geh(); assert.deepStrictEqual(lies(), { x: { a: 7, pc: 1, handy: 1 } }); const rev = h.rev, stand = sh(pc, "rev-parse", "HEAD");
    await geh(); lies(); assert.strictEqual(h.rev, rev); assert.strictEqual(sh(pc, "rev-parse", "HEAD"), stand);
    schreib({ x: { a: 7, pc: 2 } }); sh(lauf, "pull", "-q", "origin", "data"); await geh(); assert.deepStrictEqual(h.data, { x: { a: 7, pc: 2 } });
  } finally { srv.close(); }
});
