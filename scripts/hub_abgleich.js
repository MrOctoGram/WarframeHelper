// Gleicht den Branch data mit dem Tom-Hub ab (läuft in .github/workflows/notify.yml vor den Benachrichtigungen), Jan 2027.
// Im Hub speichern Handy und iPad ohne GitHub-Schlüssel, PC-Programm und Erweiterung schreiben weiter auf den Branch data.
// Beide Seiten werden Eintrag für Eintrag zusammengeführt (app/store.js). "basis" ist der Stand, den GitHub beim letzten Abgleich hatte.
// Ausweis gegenüber dem Hub: der von GitHub signierte Lauf (OIDC, permissions: id-token), kein Passwort.
// Aufruf: node scripts/hub_abgleich.js <Ordner mit dem Branch data>
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const { execFileSync } = require("child_process");
const ZIEL = process.env.HUB_ABGLEICH || "https://tom-hub-umzug.tom-c80.workers.dev/warframe";

const window = {};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../app/store.js"), "utf8"), { window, document: { documentElement: { dataset: {} } }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, TextEncoder, TextDecoder, btoa, atob, setTimeout });
const S = window.WFHStore;
const plain = (x) => JSON.parse(JSON.stringify(x));
const same = (a, b) => S.diff(plain(a ?? null), plain(b ?? null)).length === 0;

/** Ein Dokument: z = {data, basis} aus dem Hub, g = Stand bei GitHub oder null. Ändern beide denselben Eintrag, gilt der aus dem Hub. */
function fuehre(z, g) {
  if (!g) return plain(z.data);
  if (!z.basis) return plain(S.apply(g, S.diff({}, z.data)));
  const m = plain(S.apply(g, S.diff(z.basis, z.data)));
  const zeit = [g.updatedAt, z.data.updatedAt].filter(Boolean).sort().pop(); // der Zeitstempel allein darf nie zurückspringen
  return zeit && m.updatedAt ? { ...m, updatedAt: zeit } : m;
}

async function main(ordner) {
  const git = (...a) => execFileSync("git", ["-C", ordner, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  const lies = (d) => { try { return JSON.parse(fs.readFileSync(path.join(ordner, d), "utf8")); } catch (e) { if (e.code === "ENOENT") return null; throw e; } };
  let ausweis = process.env.HUB_AUSWEIS;
  if (!ausweis) {
    const u = process.env.ACTIONS_ID_TOKEN_REQUEST_URL; if (!u) { console.log("Kein Ausweis (id-token fehlt), kein Abgleich."); return; }
    ausweis = (await (await fetch(`${u}&audience=tom-hub-warframe`, { headers: { Authorization: `Bearer ${process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}` } })).json()).value;
  }
  const ruf = async (b) => {
    const r = await fetch(ZIEL, { method: "POST", headers: { Authorization: `Bearer ${ausweis}`, "Content-Type": "application/json" }, body: JSON.stringify(b), signal: AbortSignal.timeout(20000) });
    if (!r.ok && r.status !== 409) throw new Error(`Hub antwortet mit ${r.status}`); return r.json();
  };
  const { dateien } = await ruf({ aktion: "holen" });
  let fertig = {};
  for (let versuch = 0; ; versuch++) {
    fertig = {}; let geschrieben = false;
    for (const [d, z] of Object.entries(dateien)) {
      const g = lies(d), m = fuehre(z, g);
      if (!g || !same(g, m)) { fs.writeFileSync(path.join(ordner, d), JSON.stringify(m)); git("add", d); geschrieben = true; }
      fertig[d] = m;
    }
    if (!geschrieben) break;
    git("-c", "user.name=github-actions[bot]", "-c", "user.email=41898282+github-actions[bot]@users.noreply.github.com", "commit", "-m", "Abgleich mit dem Tom-Hub");
    try { git("push", "origin", "HEAD:data"); console.log("Änderungen aus dem Hub übernommen."); break; } catch (e) {
      if (versuch >= 4) throw e;
      // Jemand war schneller: neuesten Stand holen und von vorn zusammenführen, nie Textzeilen mischen
      git("fetch", "origin", "data"); git("reset", "--hard", "FETCH_HEAD");
    }
  }
  // Erst wenn GitHub den Stand hat, hält der Hub ihn als Basis fest
  for (const [d, m] of Object.entries(fertig)) {
    let z = dateien[d], neu = m; if (z.basis && same(z.basis, m) && same(z.data, m)) continue;
    for (let i = 0; i < 5; i++) {
      const r = await ruf({ aktion: "fest", datei: d, rev: z.rev, data: neu, basis: m }); if (r.ok) { console.log(`${d}: abgeglichen`); break; }
      // Im Hub wurde inzwischen weitergearbeitet: diese Änderungen obendrauf
      const jetzt = (await ruf({ aktion: "holen" })).dateien[d]; neu = plain(S.apply(m, S.diff(dateien[d].data, jetzt.data))); z = jetzt;
      if (i === 4) throw new Error(`${d}: Hub ändert sich ständig`);
    }
  }
}
module.exports = { fuehre, main };
if (require.main === module) main(process.argv[2] || "data-branch").catch((e) => { console.error(`Abgleich fehlgeschlagen: ${e.message}`); process.exitCode = 1; });
