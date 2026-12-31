// Klicktest der Web-App: öffnet jede Seite einmal mit Testdaten und prüft, dass nichts abstürzt.
// Lokal:  node tests/smoke.js   (braucht das npm-Paket playwright mit Chromium)
// Läuft auf GitHub bei jeder Änderung an der App (.github/workflows/web-test.yml).
// Externe Dienste (GitHub-Daten, warframestat, Wiki, Bilder) werden durch Testdaten ersetzt, nichts geht ins Netz.
const http = require("http");
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.join(__dirname, "..");
const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8"));
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };

// ---------- Testdaten (ausgedacht, nicht Toms Account) ----------
const items = read("data/items.json").items;
const relics = read("data/relics.json").relics;
const missions = read("data/missions.json");
const mods = read("data/mods.json").mods;
const xpInfo = items.slice(0, 400).filter((it) => it.name !== "War").map((it, n) => ({ ItemType: it.id, XP: n % 3 === 0 ? 10_000_000 : n % 3 === 1 ? 20_000 : 0 }));
const profile = { fetchedAt: new Date().toISOString(), profile: { Results: [{ DisplayName: "Testspieler", PlayerLevel: 20, LoadOutInventory: { XPInfo: xpInfo }, PlayerSkills: { LPS_TACTICAL: 3, LPS_DRIFT_RIDING: 2, LPP_SPACE: 3000 }, Affiliations: [{ Tag: "SteelMeridianSyndicate", Standing: 120000, Title: 5 }, { Tag: "CetusSyndicate", Standing: 40000, Title: 2 }, { Tag: "PerrinSyndicate", Standing: -30000, Title: -1 }], DailyAffiliation: 12000, DailyAffiliationCetus: 26000, Missions: [{ Tag: "SolNode94", Completes: 12 }, { Tag: "SolNode94", Completes: 3, Tier: 1 }, { Tag: "SolNode130", Completes: 4 }, { Tag: "SolNode119", Completes: 1 }], LoadOutPreset: { FocusSchool: "AP_POWER" } }] } };
const relicNames = Object.keys(relics).slice(0, 12);
const parts = { updatedAt: new Date().toISOString(), inventurAt: new Date(Date.now() - 3 * 864e5).toISOString(), have: {}, bp: {}, res: { Forma: 5 }, mods: {}, goals: [] };
for (const n of relicNames) for (const rw of relics[n].rw.slice(0, 2)) if (rw.i) parts.have[`${rw.i}|${rw.n.replace(/^.* Prime /, "").replace(/ Blueprint$/, "")}`] = 1;
for (const m of mods.slice(0, 30)) parts.mods[m.id] = { 0: 2 };
// War: Blaupause da, Zerbrochenes War verkauft (Markierung "Nicht mehr da"), davon nur Blaupause + Griff
parts.have["/Lotus/Weapons/Tenno/Melee/Swords/StalkerTwo/StalkerTwoGreatSword|Blueprint"] = 1;
parts.have["/Lotus/Weapons/Tenno/Melee/Swords/StalkerTwo/StalkerTwoSmallSword|Blueprint"] = 1;
parts.have["/Lotus/Weapons/Tenno/Melee/Swords/StalkerTwo/StalkerTwoSmallSword|War Hilt"] = 1;
parts.marks = { "/Lotus/Weapons/Tenno/Melee/Swords/StalkerTwo/StalkerTwoSmallSword": { t: ["gone"] } };
// Zwei Builds für Build-Werte und "Deine Ausrüstung" auf Missionsseiten
const now = new Date().toISOString();
parts.builds = {
  bt1: { item: "/Lotus/Powersuits/Ember/Ember", name: "Test-Ember", note: "", url: "", pol: {}, arcs: [], cap: 60, at: now, up: now,
    mods: { 0: { id: "~/Warframe/AvatarAbilityStrengthMod", r: 5 }, 1: { id: "~/Warframe/DualStat/CorruptedPowerEfficiencyWarframe", r: 10 }, 2: { id: "~/Warframe/AvatarAbilityEfficiencyMod", r: 3 } } },
  bt2: { item: "/Lotus/Weapons/Corpus/LongGuns/ChainLightningGun/ChainLightningRifle", name: "Test-Amprex", note: "", url: "", pol: {}, arcs: [], cap: 60, at: now, up: now,
    mods: { 0: { id: "~/Rifle/WeaponDamageAmountMod", r: 10 }, 1: { id: "~/Rifle/WeaponToxinDamageMod", r: 5 } } },
};
// Amprex: alle Teile da außer Fieldron → erscheint unter „Was soll ich bauen?“ bei „Vorbereiten“
for (const pt of ["Blueprint", "Barrel", "Receiver", "Stock"]) parts.have[`/Lotus/Weapons/Corpus/LongGuns/ChainLightningGun/ChainLightningRifle|${pt}`] = 1;
parts.res = { ...parts.res, Plastids: 900, Salvage: 3000, "Control Module": 4, "Fieldron Sample": 30 };
// Schmiede: ein Item ist seit gestern fertig (zählt automatisch als gebaut), ein anderes noch nicht eingetragen
const forgedItem = items.slice(400).find((it) => it.frame && !it.prime);
const formItem = items.slice(400).find((it) => it.frame && !it.prime && it !== forgedItem);
parts.foundry = [{ id: forgedItem.id, start: new Date(Date.now() - 4 * 864e5).toISOString(), done: new Date(Date.now() - 864e5).toISOString() }];
// Zwischenzustand: ganzes Item läuft noch, bei einem anderen liegt ein Teil in der Schmiede, dazu eine Ressource
const farm = read("data/farm.json").farm;
const later = new Date(Date.now() + 5 * 36e5).toISOString();
const missingFrames = items.slice(400).filter((it) => it.frame && it !== forgedItem && it !== formItem && farm[it.id]?.parts?.some((p) => p.craft && p.options?.length));
const runItem = missingFrames[0], partItem = missingFrames[1];
const [runPart, bpPart] = farm[partItem.id].parts.filter((p) => p.craft && p.part !== "Blueprint");
const runKey = `${partItem.id}|${runPart.part}`, bpKey = `${partItem.id}|${bpPart.part}`;
for (const p of farm[partItem.id].parts) parts.have[`${partItem.id}|${p.part}`] = p.count || 1;
delete parts.have[runKey];
delete parts.have[bpKey]; // nur als Blaupause da: muss trotzdem als vorhanden zählen
parts.bp[bpKey] = 1;
parts.foundry.push({ id: runItem.id, start: now, done: later }, { id: runKey, n: 1, start: now, done: later }, { id: "res|Fieldron", n: 3, start: now, done: later });
const owned = { updatedAt: new Date().toISOString(), counts: Object.fromEntries(relicNames.map((n, i) => [n, i + 1])) };
// Weltzustand mit einer Invasion und einem Alarm, deren Belohnungen Teile fehlender Items sind
const missingItem = items.find((it, n) => n % 3 === 2 && !it.prime && it.group === "Primär") || items[2];
const ci = (key) => ({ key, type: key, count: 1 });
const world = {
  invasions: [{ id: "inv1", node: "Adaro (Sedna)", desc: "Corpus Siege", completion: 40, completed: false, vsInfestation: false,
    attacker: { faction: "Corpus", reward: { countedItems: [ci(`${missingItem.name} Barrel`)] } }, defender: { faction: "Grineer", reward: { countedItems: [ci("Fieldron")] } } }],
  alerts: [{ id: "al1", expiry: new Date(Date.now() + 864e5).toISOString(), mission: { node: "Gaia (Earth)", type: "Interception", faction: "Grineer", minEnemyLevel: 10, maxEnemyLevel: 15, reward: { countedItems: [ci("Orokin Reactor Blueprint")] } } }],
  fissures: [], voidTrader: { activation: new Date(Date.now() + 864e5).toISOString(), expiry: new Date(Date.now() + 3 * 864e5).toISOString(), location: "Kronia Relay (Saturn)", inventory: [] },
};
const fake = { "profile.json": profile, "owned-parts.json": parts, "owned-relics.json": owned, "market-prices.json": { at: new Date().toISOString(), prices: {} } };

// ---------- Seiten ----------
const firstMission = Object.keys(missions.nodes)[0];
const part = Object.keys(parts.have)[0];
const ROUTES = [
  "#/lore", "#/lore/zeit", "#/fragmente", "#/quest/gibtsnicht", ...read("data/lore.json").quests.map((q) => `#/quest/${q.id}`),
  "#/", "#/wiki",
  "#/plan", "#/heute", "#/mastery", "#/parts", "#/parts?chain", "#/parts?cleanup", "#/parts?res", "#/parts?buy",
  "#/mehr", "#/live", "#/benachrichtigungen", "#/verlauf", "#/wiedereinstieg", "#/tipps", "#/mr", "#/finden", "#/syndikate", "#/sternenkarte", "#/kalender", "#/bauen", "#/relics", "#/mods", "#/builds", "#/sell", "#/fokus", "#/ziele", "#/riven", "#/missionen", "#/inventur", "#/speichern", "#/cockpit",
  `#/i/${encodeURIComponent(items[0].id)}`, `#/p/${encodeURIComponent(part)}`, `#/r/${encodeURIComponent(relicNames[0])}`,
  `#/m/${firstMission}`, "#/m/SolNode119", "#/b/bt1", "#/b/start%3Anekros-desecrate", "#/b/bt2", `#/mod/${encodeURIComponent(mods[0].id)}`,
  `#/i/${encodeURIComponent(runItem.id)}`, `#/i/${encodeURIComponent(partItem.id)}`, `#/p/${encodeURIComponent(runKey)}`, `#/p/${encodeURIComponent(bpKey)}`,
  "#/lich", "#/lich/kuva", "#/lich/schwestern", "#/lich/coda", "#/lich/inkarnon", "#/endgame", "#/endgame/stahlpfad", "#/endgame/archon", "#/endgame/netzellen", "#/endgame/archimedea",
  "#/welten", "#/welten/cetus", "#/welten/fortuna", "#/welten/deimos", "#/welten/zariman", "#/welten/hoellvania", "#/welten/duviri",
  "#/railjack", "#/mechaniken", "#/arkana", "#/arkana/Arcane Energize", "#/arkana/Melee Exposure", "#/arkana/gibtsnicht", "#/gegner", "#/gegner/Captain Vor", "#/gegner/gibtsnicht", "#/bosse", "#/schaden", "#/fische", "#/fische/vallis", "#/fische/deimos", "#/bergbau", "#/bergbau/deimos", "#/tiere", "#/tiere/vallis", "#/syndikat/SteelMeridianSyndicate", "#/syndikat/CetusSyndicate", "#/syndikat/HexSyndicate", "#/syndikat/LibrarySyndicate", "#/syndikat/gibtsnicht", "#/farmen", "#/farmen/kuva", "#/farmen/fokus", "#/farmen/gibtsnicht", "#/archonscherben", "#/mech/parazon", "#/mech/lich", "#/mech/risse", "#/mech/gibtsnicht", "#/m/SolNode104", "#/m/SolNode30", "#/m/SolNode309",
  ...["Lohk", "Power Drain", "Immuno Shield", "Primed Continuity"].map((n) => `#/mod/${encodeURIComponent(mods.find((m) => m.n === n).id)}`),
  `#/r/${encodeURIComponent("Requiem Eterna")}`, ...["pl", "v"].map((k) => `#/r/${encodeURIComponent(Object.keys(relics).find((n) => relics[n][k]))}`),
  "#/ressourcen", "#/res/Orokin%20Cell", "#/res/Neurodes", "#/res/Tellurium", "#/res/Titanium", "#/res/Fish%20Scales", "#/res/Gibtsnicht",
];

function serve() {
  return new Promise((resolve) => {
    const srv = http.createServer((req, res) => {
      const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
      const file = path.join(ROOT, p.endsWith("/") ? p + "index.html" : p);
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end(); }
      res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
      fs.createReadStream(file).pipe(res);
    });
    srv.listen(0, "127.0.0.1", () => resolve(srv));
  });
}

(async () => {
  const srv = await serve();
  const base = `http://127.0.0.1:${srv.address().port}/`;
  const changelogTop = read("data/changelog.json").entries[0].id;
  const browser = await chromium.launch();
  const failures = [];
  // Handy und PC gleichzeitig, das halbiert die Laufzeit
  await Promise.all([{ name: "Handy", width: 390, height: 844 }, { name: "PC", width: 1400, height: 900 }].map(async (vp) => {
    const ctx = await browser.newContext({ viewport: vp, serviceWorkers: "block" });
    await ctx.addInitScript((id) => localStorage.setItem("wfh.changelog.seen", id), changelogTop);
    await ctx.route(/raw\.githubusercontent\.com/, (r) => {
      const name = new URL(r.request().url()).pathname.split("/").pop();
      return fake[name] ? r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(fake[name]) }) : r.fulfill({ status: 404, body: "" });
    });
    await ctx.route(/api\.warframestat\.us/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(world) }));
    await ctx.route((url) => !url.href.startsWith(base) && !/raw\.githubusercontent\.com|api\.warframestat\.us/.test(url.href), (r) => r.fulfill({ status: 404, body: "" }));
    const page = await ctx.newPage();
    let errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
    await page.goto(base + "#/plan");
    await page.waitForFunction(() => document.querySelector("#player")?.textContent.includes("Testspieler"), null, { timeout: 20000 });
    await page.waitForTimeout(1500); // Spieldaten nachladen lassen
    for (const r of ROUTES) {
      errors = [];
      await page.evaluate((h) => { location.hash = h; }, r);
      await page.waitForTimeout(400);
      const text = await page.evaluate(() => {
        const v = [...document.querySelectorAll("main > .view, #page-view")].find((el) => !el.hidden);
        return v ? v.innerText.trim() : "";
      });
      const problem = errors.length ? `JS-Fehler: ${errors.join(" | ")}` : text.length < 20 ? "Seite leer" : /undefined|NaN|\[object Object\]/.test(text) ? `komischer Text: ${(text.match(/.{0,40}(undefined|NaN|\[object Object\]).{0,40}/) || [""])[0]}` : "";
      console.log(`${problem ? "FEHLER" : "ok    "} ${vp.name} ${r}${problem ? ` → ${problem}` : ""}`);
      if (problem) failures.push(`${vp.name} ${r}: ${problem}`);
    }
    // Relikt-Seite: Veredelung umschalten ändert die Chancen
    errors = [];
    await page.evaluate((h) => { location.hash = h; }, `#/r/${encodeURIComponent(relicNames.find((n) => !n.startsWith("Requiem")))}`);
    await page.waitForTimeout(300);
    await page.locator('[data-refine="3"]').click();
    if (!(await page.locator(".rwtab .num.up", { hasText: "10" }).count()) || errors.length) failures.push(`${vp.name} Relikt: Veredelung schaltet nicht um ${errors.join(" | ")}`);
    // Ein Klick, der speichert: Relikt +1 (geht ohne Schlüssel nur lokal, darf aber nicht abstürzen)
    errors = [];
    await page.evaluate(() => { location.hash = "#/relics"; });
    await page.waitForTimeout(400);
    const plus = page.locator('#owned-list [data-step="1"]').first();
    if (await plus.count()) { await plus.click(); await page.waitForTimeout(2800); }
    if (errors.length) failures.push(`${vp.name} Relikt +1: ${errors.join(" | ")}`);
    // Schmiede: Fertig-Zeit vorbei -> zählt als gebaut; Restzeit eintragen -> steht in der Schmiede
    errors = [];
    await page.evaluate((h) => { location.hash = h; }, `#/i/${encodeURIComponent(forgedItem.id)}`);
    await page.waitForTimeout(400);
    if (!(await page.locator("text=zählt automatisch als gebaut").count())) failures.push(`${vp.name} Schmiede: fertiges Item zählt nicht als gebaut`);
    await page.evaluate((h) => { location.hash = h; }, `#/i/${encodeURIComponent(formItem.id)}`);
    await page.waitForTimeout(400);
    const left = page.locator('[data-forgeform] input[name="left"]');
    if (!(await left.count())) failures.push(`${vp.name} Schmiede: Feld für Restzeit fehlt`);
    else {
      await left.fill("2d 22h 10m");
      await left.press("Enter");
      await page.waitForTimeout(400);
      if (!(await page.locator("text=In der Schmiede:").count())) failures.push(`${vp.name} Schmiede: Restzeit nicht eingetragen`);
    }
    // Zwischenzustand: weder „fehlt“ noch „hast du“, kein Farmziel, Bauteil starten und abholen
    const view = async (h) => { await page.evaluate((x) => { location.hash = x; }, h); await page.waitForTimeout(400); return page.evaluate(() => [...document.querySelectorAll("main > .view, #page-view")].find((el) => !el.hidden).innerText); };
    const must = (ok, what) => { if (!ok) failures.push(`${vp.name} Zwischenzustand: ${what}`); };
    const label = (it, p) => `${it.name} ${p.de || p.part}`;
    must(/In der Schmiede/.test(await view(`#/i/${encodeURIComponent(runItem.id)}`)), "laufendes Item");
    must(/muss nicht mehr gefarmt werden/.test(await view(`#/p/${encodeURIComponent(runKey)}`)), "laufendes Bauteil");
    // Mehrere laufende Bauten stehen als eine Zeile da, aufgeklappt mit Namen
    await view("#/plan");
    const sum = page.locator("#plan .fsum:not([open]) > summary:visible");
    if (await sum.count()) await sum.first().click();
    must((await page.locator("#plan").innerText()).includes(label(partItem, runPart)), "Bauteil steht nicht im Plan unter Schmiede");
    must(/3 in der Schmiede/.test(await view("#/bauen")), "Ressource");
    await view(`#/i/${encodeURIComponent(partItem.id)}`);
    await page.locator(`[data-startpart="${bpKey}"]:visible`).first().click();
    await page.waitForTimeout(400);
    must(/Letzte Bauteile sind in der Schmiede/.test(await view(`#/i/${encodeURIComponent(partItem.id)}`)), "Bauteil starten");
    await view(`#/p/${encodeURIComponent(bpKey)}`);
    await page.locator("[data-unforge]:visible").first().click();
    must(/Davon Blaupause/.test(await view(`#/p/${encodeURIComponent(bpKey)}`)), "Austragen gibt die Blaupause nicht zurück");
    await view(`#/p/${encodeURIComponent(runKey)}`);
    await page.locator("[data-collect]:visible").first().click();
    must(/Hast du \(1×\)/.test(await view(`#/p/${encodeURIComponent(runKey)}`)), "Bauteil abholen");
    if (errors.length) failures.push(`${vp.name} Schmiede: ${errors.join(" | ")}`);
    // Navigation: wenige Bereiche, jede Seite gehört zu einem, die Wiki-Suche findet Items und Seiten
    errors = [];
    const tabs = await page.locator("#tabs a:visible").count();
    must(tabs === (vp.name === "PC" ? 6 : 5), `Leiste hat ${tabs} Punkte`);
    for (const [h, tab] of [["#/parts", "mastery"], ["#/live", "today"], ["#/riven", "builds"], ["#/sternenkarte", "wiki"], ["#/sell", "more"]]) {
      await view(h);
      const on = await page.evaluate(() => [...document.querySelectorAll("#tabs a.on")].map((a) => a.dataset.view).join());
      must(on === tab, `${h} markiert ${on} statt ${tab}`);
    }
    await view("#/wiki");
    await page.fill("#wk-q", items[0].name);
    must((await page.locator("#wk-hits a").first().innerText()).includes(items[0].name), "Wiki-Suche findet Item nicht");
    await page.fill("#wk-q", "platin");
    must((await page.locator('#wk-hits a[href="#/sell"]').count()) === 1, "Wiki-Suche findet Seite nicht");
    await page.fill("#wk-q", items[0].name);
    await page.press("#wk-q", "Enter");
    await page.waitForTimeout(300);
    must((await page.evaluate(() => decodeURIComponent(location.hash))) === `#/i/${items[0].id}`, "Enter öffnet den ersten Treffer nicht");
    if (errors.length) failures.push(`${vp.name} Navigation: ${errors.join(" | ")}`);
    // Suche verzeiht: Builds, Teile, Tippfehler; Suchfenster auf jeder Seite
    errors = [];
    const hitsFor = async (q) => { await page.fill("#wk-q", q); return page.locator("#wk-hits").innerText(); };
    await view("#/wiki");
    must(/^builds/i.test(await hitsFor("nekros build")), "Suche: „nekros build“ zeigt keine Builds");
    must(/Ignis Wraith/.test(await hitsFor("ingis")), "Suche: Tippfehler");
    must(/Ember Prime Systeme/.test(await hitsFor("ember  prime systeme")), "Suche: Bauteil");
    must(/Stählerne Pfad/.test(await hitsFor("steel path")), "Suche: englischer Begriff");
    must(/Orbis-Mütter/.test(await hitsFor("profit taker")), "Suche: Profit-Taker");
    await view("#/mastery");
    await page.locator("[data-find]:visible").first().click();
    await page.fill("#gs-q", items[0].name);
    await page.press("#gs-q", "Enter");
    await page.waitForTimeout(300);
    must((await page.evaluate(() => decodeURIComponent(location.hash))) === `#/i/${items[0].id}` && !(await page.locator(".gs:visible").count()), "Suchfenster öffnet den Treffer nicht");
    // Zurück landet an der alten Stelle, neue Seiten fangen oben an
    await view("#/gegner");
    await page.evaluate(() => window.scrollTo(0, 500));
    const y0 = await page.evaluate(() => scrollY);
    await view("#/mr");
    must((await page.evaluate(() => scrollY)) === 0, "neue Seite fängt nicht oben an");
    await page.goBack();
    await page.waitForTimeout(400);
    must(y0 > 0 && Math.abs((await page.evaluate(() => scrollY)) - y0) < 5, "Zurück verliert die Stelle");
    // Builds: ein Feld sucht und legt an, Eingabe übersteht neue Daten
    await view("#/builds");
    await page.fill("#b-q", "ignis");
    must(/Neuer Build für Ignis/.test(await page.locator("#b-out").innerText()), "Builds: Neu anlegen");
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.waitForTimeout(600);
    must((await page.inputValue("#b-q")) === "ignis", "Builds: Eingabe verschwindet");
    await page.fill("#b-q", "");
    // Mastery merkt sich den Filter, „Was bauen?“ springt, ohne die Seite zu wechseln
    await view("#/mastery");
    await page.locator('[data-status="done"]').click();
    must((await page.evaluate(() => JSON.parse(localStorage.getItem("wfh.mastery.filter")).status)) === "done", "Mastery-Filter nicht gespeichert");
    await page.locator('[data-status="missing"]').click();
    if (errors.length) failures.push(`${vp.name} Suche und Zurück: ${errors.join(" | ")}`);
    // Build-Anleitung: umschalten, übernehmen, danach bearbeitbar
    errors = [];
    must(/So spielst du den Build/i.test(await view("#/b/start%3Anekros-desecrate")), "Build-Anleitung fehlt");
    must((await page.locator(".bg-ab").count()) === 4, "Fähigkeiten-Leiste");
    await page.locator('[data-bgstage="final"]').click();
    must((await page.locator('.arsenal [data-tipmod]').count()) === 10, "Endausbau unvollständig");
    await page.locator(".bguide [data-bstart]").click();
    await page.waitForTimeout(400);
    must((await page.locator("#b-name").count()) === 1 && /Dein Build/.test(await page.locator(".bguide").innerText()), "Anleitung übernehmen");
    must(/So spielst du den Build/i.test(await view("#/b/start%3Aof-wisp")), "Anleitung für Overframe-Build fehlt");
    must(/So benutzt du die Waffe/i.test(await view("#/b/start%3Aof-ignis-wraith")) && /Elemente im Endausbau[\s\S]*Virus[\s\S]*Hitze/i.test(await page.locator(".bguide").innerText()), "Waffen-Anleitung");
    if (errors.length) failures.push(`${vp.name} Build-Anleitung: ${errors.join(" | ")}`);
    // Neuerungen: „Kenn ich“ klappt die Karte zu, Filter und Tipp des Tages funktionieren
    errors = [];
    must(/Banshee spielt sich komplett anders/.test(await view("#/wiedereinstieg")), "Neuerungen fehlen");
    await page.locator('#nw-banshee [data-newsdone]').click();
    must((await page.locator("#nw-banshee.done details").count()) === 0 && (await page.locator("#nw-banshee.done").count()) === 1, "Kenn ich");
    await page.locator('[data-newskind="waffe"]').click();
    must((await page.locator("#nw-tau-quest").count()) === 0 && (await page.locator("#nw-tau-waffen").count()) === 1, "Neuerungen filtern");
    await page.locator('[data-newskind="alle"]').click();
    must(/Tipp des Tages/i.test(await view("#/heute")), "Tipp des Tages fehlt");
    const tip1 = await page.locator(".nw-tip h2").innerText();
    await page.locator("[data-tipnext]").click();
    must((await page.locator(".nw-tip h2").innerText()) !== tip1, "Noch ein Tipp");
    if (errors.length) failures.push(`${vp.name} Neuerungen: ${errors.join(" | ")}`);
    if (process.env.SHOTS) {
      for (const [n, h] of [["plan", "#/plan"], ["item", `#/i/${encodeURIComponent(partItem.id)}`], ["laeuft", `#/i/${encodeURIComponent(runItem.id)}`], ["teil", `#/p/${encodeURIComponent(bpKey)}`], ["mastery", "#/mastery"], ["wiki", "#/wiki"], ["mehr", "#/mehr"], ["relikte", "#/relics"], ["heute", "#/heute"]]) {
        await view(h);
        await page.screenshot({ path: path.join(process.env.SHOTS, `${vp.name}-${n}.png`) });
      }
    }
    await ctx.close();
  }));
  await browser.close();
  srv.close();
  if (failures.length) { console.error(`\n${failures.length} Problem(e):\n- ${failures.join("\n- ")}`); process.exit(1); }
  console.log("\nAlle Seiten ok.");
})().catch((e) => { console.error(e); process.exit(1); });
