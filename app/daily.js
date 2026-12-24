// WarframeHelper: Tages- und Wochen-Checkliste (#/heute) und Vault-Hinweis.
// Daten: Weltzustand von api.warframestat.us (lädt app.js), Häkchen in owned-parts.json unter "daily".
// app.js ruft window.WFH_DAILY(api) einmal auf und bekommt { page, strip, hud, vaultTag, relicVault, vaultStep } zurück.
window.WFH_DAILY = (api) => {
  "use strict";
  const { state, esc, gloss, fmt } = api;
  const DAY = 86400000;

  // ---------- Zeiten: Tages-Reset 0 Uhr UTC, Wochen-Reset Montag 0 Uhr UTC ----------
  const dayStart = (t = Date.now()) => Math.floor(t / DAY) * DAY;
  const weekStart = (t = Date.now()) => { const d = dayStart(t); return d - ((new Date(d).getUTCDay() + 6) % 7) * DAY; };
  const nextDay = () => dayStart() + DAY;
  const nextWeek = () => weekStart() + 7 * DAY;
  const dayKey = () => new Date(dayStart()).toISOString().slice(0, 10);
  const weekKey = () => "w" + new Date(weekStart()).toISOString().slice(0, 10);
  const clock = (t) => new Date(t).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  const whenAbs = (t) => {
    const d = new Date(t), now = new Date();
    if (d.toDateString() === now.toDateString()) return `heute ${clock(t)}`;
    if (d.toDateString() === new Date(Date.now() + DAY).toDateString()) return `morgen ${clock(t)}`;
    return `${d.toLocaleDateString("de-DE", { weekday: "short" })} ${clock(t)}`;
  };
  const left = (t) => {
    const ms = new Date(t) - Date.now();
    if (ms <= 0) return "jetzt";
    const m = Math.floor(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
    if (d >= 1) return `${d} T. ${h % 24} Std.`;
    if (h >= 1) return `${h} Std. ${m % 60} Min.`;
    return `${m} Min.`;
  };
  const until = (t) => `<span class="dl" data-until="${new Date(t).getTime()}">${left(t)}</span>`;

  // ---------- Übersetzungen (Nightwave-Texte kommen nur englisch) ----------
  const DMG = { Toxin: "Gift", Heat: "Hitze", Cold: "Kälte", Electricity: "Elektrizität", Blast: "Explosion", Corrosive: "Korrosion", Gas: "Gas", Magnetic: "Magnetismus", Radiation: "Strahlung", Viral: "Virus", Slash: "Schnitt", Impact: "Einschlag", Puncture: "Durchschlag", Void: "Void" };
  const NW = [
    [/^Kill (\d+) Enemies with (\w+) Damage$/i, (m) => `${m[1]} Gegner mit ${DMG[m[2]] || m[2]}-Schaden töten`],
    [/^Kill (\d+) Eximus$/i, (m) => `${m[1]} Eximus töten`],
    [/^Kill (\d+) Enemies$/i, (m) => `${m[1]} Gegner töten`],
    [/^Kill (\d+) Enemies with (?:a )?Headshots?$/i, (m) => `${m[1]} Gegner per Kopfschuss töten`],
    [/^Kill (\d+) Enemies while Sliding$/i, (m) => `${m[1]} Gegner beim Rutschen töten`],
    [/^Kill (\d+) Enemies with (?:a )?Finishers?$/i, (m) => `${m[1]} Gegner mit Todesstoß töten`],
    [/^Complete any (\d+) missions?$/i, (m) => `${m[1]} beliebige Missionen abschließen`],
    [/^Complete (\d+) Railjack Missions?$/i, (m) => `${m[1]} Railjack-Missionen abschließen`],
    [/^Complete (\d+) Nightmare missions of any type$/i, (m) => `${m[1]} Albtraum-Missionen abschließen`],
    [/^Complete (\d+) Void Fissure missions?$/i, (m) => `${m[1]} Void-Riss-Missionen abschließen`],
    [/^Complete (\d+) Sorties?$/i, (m) => `${m[1]} Sorties abschließen`],
    [/^Complete (\d+) (?:Syndicate )?Bount(?:y|ies).*$/i, (m) => `${m[1]} Kopfgelder abschließen`],
    [/^Complete (\d+) Arbitrations?.*$/i, (m) => `${m[1]} Schiedsgericht-Missionen abschließen`],
    [/^Complete (?:a|1) Sortie$/i, () => "Eine Sortie abschließen"],
    [/^Complete (\d+) Spy missions? without being detected$/i, (m) => `${m[1]} Spionage-Missionen unentdeckt abschließen`],
    [/^Complete (?:a|an) (\w[\w ]*?) mission$/i, (m) => `Eine Mission „${gloss(m[1])}“ abschließen`],
    [/^Play 1 Emote$/i, () => "Ein Emote benutzen"],
    [/^Sell any item in your Inventory for Credits$/i, () => "Irgendein Item im Inventar für Credits verkaufen"],
    [/^Polarize a Weapon, Companion, or Warframe.*$/i, () => "Eine Waffe, einen Begleiter oder Warframe polarisieren (nicht im Simulacrum)"],
    [/^Pick up (\d+) (?:Syndicate )?Medallions?$/i, (m) => `${m[1]} Syndikats-Medaillons aufsammeln`],
    [/^Scan (\d+) (.+)$/i, (m) => `${m[1]}× ${gloss(m[2])} scannen`],
    [/^Visit (?:Cetus|Fortuna|Necralisk|a Relay).*$/i, (m) => m[0]],
    [/^Mine (\d+) (?:Rare )?(?:Gems|Ores?).*$/i, (m) => `${m[1]} Erze oder Edelsteine abbauen`],
    [/^Catch (\d+) (?:Rare )?Fish.*$/i, (m) => `${m[1]} Fische fangen`],
    [/^Donate to the Leverian.*$/i, () => "Etwas im Leverian spenden"],
    [/^Equip (?:an? )?Air Support Charge.*$/i, () => "Eine Luftunterstützung ausrüsten"],
  ];
  const titleCase = (s) => s.replace(/[A-Za-z][A-Za-z']*/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase());
  const nwText = (c) => {
    for (const [rx, f] of NW) { const m = c.desc.match(rx); if (m) { const t = esc(f(m)); return window.WFElem ? WFElem.decorate(t) : t; } }
    if (/^\[PH\]/.test(c.desc)) return null;
    return c.desc;
  };
  const nwTitle = (c) => { const t = c.title.replace(/^Season (?:Weekly |Daily )?(?:Hard )?/, ""); return (state.glossary || {})[titleCase(t)] || t; };
  const ARCHI = { CT_LAB: ["Tiefe Archimedea", "Sanctum Anatomica (Deimos), bei Necraloid"], CT_HEX: ["Temporale Archimedea", "Höllvania Central Mall (1999), bei Kaya"] };
  const archiKey = (t) => String(t || "").replace(/\s/g, "");

  // ---------- Gespeicherte Häkchen ----------
  const data = () => (state.parts.daily ||= { checks: {}, hidden: [], custom: [] });
  const isDone = (key) => !!data().checks[key];
  let justDone = null, popT = 0; // gerade abgehakt: kurz aufleuchten lassen
  function toggle(key) {
    const d = data();
    if (d.checks[key]) { delete d.checks[key]; justDone = null; } else { d.checks[key] = Date.now(); justDone = key; clearTimeout(popT); popT = setTimeout(() => { justDone = null; }, 900); }
    const cut = Date.now() - 9 * DAY; // alte Häkchen aufräumen
    for (const [k, t] of Object.entries(d.checks)) if (t < cut) delete d.checks[k];
    api.touchParts();
  }
  function hide(id, on) {
    const d = data();
    d.hidden = d.hidden.filter((x) => x !== id);
    if (on) d.hidden.push(id);
    api.touchParts();
  }

  // ---------- Aufgaben aus dem Weltzustand bauen ----------
  function tasks() {
    const w = state.world || {};
    const statusMap = state.profile ? api.itemStatusMap() : {};
    const now = Date.now();
    const live = (x) => x && (!x.expiry || new Date(x.expiry) > now);
    const daily = [], weekly = [];
    const dk = dayKey(), wk = weekKey();

    // Täglich
    if (live(w.sortie) && w.sortie.variants?.length) daily.push({ id: "sortie", key: `sortie#${w.sortie.id}`, t: "Sortie", icon: "⚔",
      sub: `${esc(gloss(w.sortie.boss || ""))} · ${w.sortie.variants.map((v) => esc(gloss(v.missionType))).join(" → ")}`,
      more: w.sortie.variants.map((v) => `${esc(gloss(v.node))}: ${esc(gloss(v.missionType))}${v.modifier ? ` <span class="muted">(${esc(v.modifier)})</span>` : ""}`).join("<br>"),
      ends: w.sortie.expiry, why: "Endo, Riven-Mods, Kuva, Legendärer Kern" });
    const nw = (w.nightwave?.activeChallenges || []).filter(live);
    for (const c of nw.filter((c) => c.isDaily)) daily.push({ id: "nw", key: `nw#${c.id}`, t: nwText(c) || nwTitle(c), icon: "☾", sub: `Nightwave · ${fmt(c.reputation)} Ansehen`, ends: c.expiry, nw: true });
    daily.push({ id: "standing", key: `standing#${dk}`, t: "Syndikats-Ansehen ausschöpfen", icon: "✦", sub: "Tageslimit Ansehen: Syndikats-Missionen oder Kopfgelder (Cetus, Fortuna, Necralisk)" });
    daily.push({ id: "incursions", key: `incursions#${dk}`, t: "Stahlpfad-Vorstöße", icon: "⛨", sub: "6 markierte Stahlpfad-Missionen, je 5 Stahlessenz" });
    daily.push({ id: "foundry", key: `foundry#${dk}`, t: "Schmiede: abholen und Neues starten", icon: "⚒", sub: "Forma, Bauteile, fertige Items", href: "#/plan" });

    // Wöchentlich
    if (live(w.archonHunt) && w.archonHunt.missions?.length) weekly.push({ id: "archon", key: `archon#${w.archonHunt.id}`, t: `Archon-Jagd: ${esc(w.archonHunt.boss || "")}`, icon: "◈",
      sub: w.archonHunt.missions.map((m) => `${esc(gloss(m.type))} <span class="muted">${esc(gloss(m.node))}</span>`).join(" → "), why: "Garantiert eine Archon-Scherbe", ends: w.archonHunt.expiry });
    for (const c of nw.filter((c) => !c.isDaily)) weekly.push({ id: "nw", key: `nw#${c.id}`, t: nwText(c) || nwTitle(c), icon: c.isElite ? "☾✦" : "☾", sub: `Nightwave${c.isElite ? " Elite" : ""} · ${fmt(c.reputation)} Ansehen`, nw: true, compact: true });
    const dc = w.duviriCycle?.choices;
    if (dc?.length) {
      const norm = (n) => n.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, "");
      const byNorm = {};
      for (const it of state.items) if (!it.prime) byNorm[norm(it.name)] ||= it;
      const pretty = (n) => n.replace(/And/g, " & ").replace(/([a-z])([A-Z])/g, "$1 $2");
      const frames = (dc.find((c) => c.category === "normal")?.choices || []).map((n) => byNorm[norm(n)] || { name: n });
      const inc = (dc.find((c) => c.category === "hard")?.choices || []).map((n) => byNorm[norm(n)] || { name: pretty(n) });
      const st = (x) => x.id && statusMap[x.id]?.status;
      const fMiss = frames.filter((f) => st(f) === "missing");
      const iHave = inc.filter((x) => st(x) && !["missing", "forge"].includes(st(x)));
      const lab = (x, mark) => x.id ? `<a href="${api.itemHref(x.id)}">${esc(x.name)}</a>${mark ? ` <span class="tag ${mark[0]}">${mark[1]}</span>` : ""}` : esc(x.name);
      weekly.push({ id: "circuit", key: `circuit#${wk}`, t: "Circuit (Duviri): Warframe-Teile", icon: "◎", hot: fMiss.length > 0,
        sub: frames.map((f) => lab(f, st(f) === "missing" ? ["missing", "fehlt dir"] : null)).join(", ") + (fMiss.length ? " – lohnt sich für dich" : "") });
      weekly.push({ id: "circuitsp", key: `circuitsp#${wk}`, t: "Stahlpfad-Circuit: Incarnon-Adapter", icon: "◎", hot: iHave.length > 0,
        sub: inc.map((x) => lab(x, st(x) && !["missing", "forge"].includes(st(x)) ? ["ok", "hast du"] : null)).join(", ") + (iHave.length ? " – Adapter für deine Waffen" : "") });
    }
    const sp = w.steelPath;
    if (sp?.currentReward) {
      const rot = sp.rotation || [];
      const k = rot.findIndex((r) => r.name === sp.currentReward.name);
      const next = k >= 0 ? rot[(k + 1) % rot.length] : null;
      weekly.push({ id: "teshin", key: `teshin#${wk}`, t: `Teshin: ${esc(gloss(sp.currentReward.name))}`, icon: "⛨", sub: `${sp.currentReward.cost} Stahlessenz · Stählerner-Pfad-Ehre im Relais${next ? ` · nächste Woche: ${esc(gloss(next.name))}` : ""}`, ends: sp.expiry });
    }
    for (const a of (w.archimedeas || []).filter(live)) {
      const k = archiKey(a.type);
      const [name, where] = ARCHI[k] || [`Archimedea (${k})`, ""];
      weekly.push({ id: `archi-${k}`, key: `archi-${k}#${wk}`, t: name, icon: "◇", sub: `${esc(where)} · Belohnungen nur einmal pro Woche`, ends: a.expiry });
    }
    weekly.push({ id: "netracells", key: `netracells#${wk}`, t: "Netracells (5×)", icon: "◇", sub: "Bei Tagfer im Sanctum Anatomica, Arkana und Archon-Scherben" });
    weekly.push({ id: "kahl", key: `kahl#${wk}`, t: "Kahls Garnison: Wochenmission", icon: "✚", sub: "Narmer-Mission im Lager des Drifters (Erde), gibt Vorräte für Chippers Laden" });
    weekly.push({ id: "ayatan", key: `ayatan#${wk}`, t: "Maroos Ayatan-Schatzsuche", icon: "✧", sub: "Maroos Basar (Mars): garantierte Ayatan-Skulptur, gibt Endo" });

    // Eigene Aufgaben
    for (const c of data().custom || []) (c.w ? weekly : daily).push({ id: `c-${c.id}`, key: `c-${c.id}#${c.w ? wk : dk}`, t: esc(c.t), icon: "•", sub: "Eigene Aufgabe", custom: c.id });

    const hidden = new Set(data().hidden || []);
    const vis = (l) => l.filter((x) => !hidden.has(x.id));
    return { daily: vis(daily), weekly: vis(weekly), hiddenList: [...hidden] };
  }

  const NAMES = { sortie: "Sortie", nw: "Nightwave", standing: "Syndikats-Ansehen", incursions: "Stahlpfad-Vorstöße", foundry: "Schmiede", archon: "Archon-Jagd", circuit: "Circuit", circuitsp: "Stahlpfad-Circuit", teshin: "Teshin", netracells: "Netracells", kahl: "Kahls Garnison", ayatan: "Ayatan-Schatzsuche", "archi-CT_LAB": "Tiefe Archimedea", "archi-CT_HEX": "Temporale Archimedea" };

  function row(x, reset) {
    const done = isDone(x.key);
    const ends = x.ends && Math.abs(new Date(x.ends) - reset) > 3600000 ? x.ends : null; // gleich wie Reset: nicht doppelt zeigen
    return `<div class="dtask${done ? " done" : ""}${done && x.key === justDone ? " pop" : ""}${x.hot && !done ? " hot" : ""}${x.compact ? " compact" : ""}">
      <button class="dchk" data-dchk="${esc(x.key)}" aria-pressed="${done}" aria-label="${done ? "Nicht erledigt" : "Erledigt"}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l10 10-10 10L2 12z"/><path class="ck" d="M7.5 12.2l3 3 6-6.4"/></svg></button>
      <div class="dbody"><div class="dt">${x.href ? `<a href="${x.href}">${x.t}</a>` : x.t}</div><div class="m">${x.sub || ""}${x.why ? ` · <span class="why">${esc(x.why)}</span>` : ""}</div>
        ${x.more ? `<details class="dmore"><summary>Details</summary><div class="m">${x.more}</div></details>` : ""}</div>
      ${ends ? `<div class="dend" title="läuft ab ${whenAbs(ends)}">${until(ends)}</div>` : ""}
      <button class="dhide" data-dhide="${esc(x.custom ? `c:${x.custom}` : x.id)}" title="${x.custom ? "Löschen" : "Ausblenden"}" aria-label="${x.custom ? "Löschen" : "Ausblenden"}">×</button>
    </div>`;
  }
  const count = (l) => ({ n: l.length, d: l.filter((x) => isDone(x.key)).length });
  const ring = (c, label) => { const p = c.n ? Math.round((c.d / c.n) * 100) : 0;
    return `<div class="dring${c.n && c.d === c.n ? " full" : ""}" style="--p:${p}"><b>${c.d}/${c.n}</b><small>${label}</small></div>`; };
  const sortRows = (l) => [...l].sort((a, b) => isDone(a.key) - isDone(b.key));

  // ---------- Seite #/heute ----------
  let editing = false;
  function page() {
    const t = tasks();
    const cd = count(t.daily), cw = count(t.weekly);
    const card = (title, list, c, reset, label) => `<section class="dcard">
      <header class="dhead">${ring(c, label)}<div><h2>${title}</h2><div class="m">Reset in ${until(reset)} <span class="muted">(${whenAbs(reset)})</span></div></div></header>
      <div class="dlist">${sortRows(list).map((x) => row(x, reset)).join("") || `<div class="m">Alles ausgeblendet.</div>`}</div></section>`;
    const hiddenHtml = t.hiddenList.length ? `<div class="m">Ausgeblendet: ${t.hiddenList.map((id) => `<button class="chip" data-dshow="${esc(id)}">${esc(NAMES[id] || id)} ↺</button>`).join(" ")}</div>` : "";
    const darvo = (state.world?.dailyDeals || []).filter((x) => new Date(x.expiry) > Date.now()).map((x) => {
      const it = api.byId()[(x.uniqueName || "").replace("/StoreItems/", "/")];
      const miss = it && api.itemStatusMap()[it.id]?.status === "missing";
      return `<div class="pline"><b>Darvo-Angebot:</b> ${it ? api.linkItem(it) : esc(gloss(x.item))} für ${x.salePrice} Platin <span class="muted">(−${x.discount} %, ${x.sold >= x.total ? "ausverkauft" : `${x.total - x.sold} von ${x.total} übrig`}, ${until(x.expiry)})</span>${miss ? ` <span class="tag missing">fehlt dir</span>` : ""}</div>`;
    }).join("");
    return `<div class="today${editing ? " editing" : ""}"><div class="hero"><div class="kicker">Täglich und wöchentlich</div><h1 class="ptitle">Heute im Spiel</h1>
      <div class="m sub">Abhaken, was erledigt ist. Die Liste setzt sich zum Reset von selbst zurück. Zeiten in deiner Ortszeit.</div></div>
      ${api.deadlines?.() || ""}${api.tipCard?.() || ""}
      <div class="dgrid">${card("Täglich", t.daily, cd, nextDay(), "heute")}${card("Wöchentlich", t.weekly, cw, nextWeek(), "Woche")}</div>
      ${darvo ? `<section class="side-card">${darvo}</section>` : ""}
      <section class="dedit${editing ? " on" : ""}">
        <button class="mini" data-dedit>${editing ? "Fertig" : "Liste anpassen"}</button>
        ${editing ? `<form class="dadd" data-dadd><input name="t" placeholder="Eigene Aufgabe, z. B. Eidolon-Jagd" maxlength="80" required>
          <select name="w" aria-label="Rhythmus"><option value="0">täglich</option><option value="1">wöchentlich</option></select><button class="btn" type="submit">Hinzufügen</button></form>
          <div class="m">Mit × blendest du Aufgaben aus, die dich nicht interessieren.</div>${hiddenHtml}` : ""}
      </section></div>`;
  }

  // Kurzfassung oben im Plan
  function strip() {
    const t = tasks();
    const cd = count(t.daily), cw = count(t.weekly);
    const open = [...t.daily, ...t.weekly].filter((x) => !isDone(x.key));
    const soon = (x) => x.ends && new Date(x.ends) - Date.now() < 3 * 3600000;
    const rank = (x) => soon(x) ? 0 : x.hot ? 1 : x.nw ? 3 : 2;
    const next = [...open].sort((a, b) => rank(a) - rank(b)).slice(0, 3);
    const strip = (x) => x.t.replace(/<[^>]+>/g, "");
    return `<a class="dstrip" href="#/heute">
      ${ring(cd, "heute")}${ring(cw, "Woche")}
      <div class="dsnext"><b>${open.length ? "Als Nächstes" : "Alles erledigt"}</b><div class="m">${open.length ? next.map((x) => `${esc(strip(x))}${soon(x) ? ` <span class="dend">(${left(x.ends)})</span>` : ""}`).join(" · ") : `Tages-Reset in ${until(nextDay())}`}</div></div>
      <span class="dsgo">›</span></a>`;
  }
  function hud() {
    const t = tasks(); const cd = count(t.daily), cw = count(t.weekly);
    return `<a href="#/heute"><span>Heute</span><b>${cd.d}/${cd.n} · Woche ${cw.d}/${cw.n}</b></a>`;
  }

  // ---------- Vault-Hinweis ----------
  // "Bald im Vault" ist eine Schätzung: DE vaultet meist die ältesten noch erhältlichen Prime-Access-Sets.
  let vcache = null;
  function vault() {
    const key = `${state.items.length}|${state.world?.vaultTrader?.expiry || ""}`;
    if (vcache?.key === key) return vcache;
    // Prime Legends (Perita) und das alte Valkyr-Set (Railjack-Verstecke) droppen dauerhaft und zählen hier nicht
    const frames = state.items.filter((i) => i.prime && !i.vaulted && !i.legend && i.group === "Warframes" && i.released && i.released > "2020");
    const dates = [...new Set(frames.map((i) => i.released))].sort().slice(0, 2);
    const soon = new Set(state.items.filter((i) => i.prime && !i.vaulted && !i.legend && dates.includes(i.released)).map((i) => i.id));
    const varzia = new Set(), varziaU = new Set();
    const vt = state.world?.vaultTrader;
    if (vt && new Date(vt.expiry) > Date.now()) for (const x of vt.inventory || []) {
      varzia.add((x.uniqueName || "").replace("/StoreItems/", "/"));
      varziaU.add((x.uniqueName || "").split("/").pop());
    }
    const soonNames = frames.filter((i) => dates.includes(i.released)).map((i) => i.name);
    return (vcache = { key, soon, varzia, varziaU, until: vt?.expiry, soonNames });
  }
  function itemVault(i) {
    if (!i?.prime) return null;
    const v = vault();
    if (i.vaulted) return v.varzia.has(i.id) ? "varzia" : "vault";
    return v.soon.has(i.id) ? "soon" : null;
  }
  function relicVault(name) {
    const r = state.relics?.[name];
    if (!r) return null;
    const v = vault();
    if (r.v) return v.varziaU.has(r.u) ? "varzia" : "vault";
    return r.rw.some((rw) => rw.i && v.soon.has(rw.i)) ? "soon" : null;
  }
  const BADGE = { vault: ["lock", "Vault"], varzia: ["varzia", "bei Varzia"], soon: ["soon", "bald Vault"] };
  const badge = (k) => k ? `<span class="tag vlt ${BADGE[k][0]}" title="${k === "soon" ? "Geschätzt: gehört zu den ältesten noch erhältlichen Prime-Sets" : k === "varzia" ? "Gerade per Prime Resurgence bei Varzia erhältlich" : "Droppt aktuell nicht"}">${BADGE[k][1]}</span>` : "";

  // Schritt für den Plan: fehlende Teile, die bald im Vault verschwinden
  function vaultStep() {
    if (!state.profile || !state.farm || !state.relics) return null;
    const v = vault();
    if (!v.soon.size) return null;
    const statusMap = api.itemStatusMap();
    const pr2 = api.partRelics();
    const counts = state.owned.counts || {};
    const rows = [];
    let mastery = 0;
    for (const id of v.soon) {
      const st = statusMap[id];
      if (!st || st.status !== "missing") continue;
      const pr = api.partProgress(st.item);
      if (!pr || !pr.missing.length) continue;
      mastery += st.open;
      const bits = pr.missing.map((p) => {
        const rel = (pr2[api.partKey(id, p.part)] || []).filter((x) => !x.v);
        const own = rel.filter((x) => counts[x.relic]);
        const show = (own.length ? own : rel).slice(0, 2);
        return `<a href="${api.partHref(id, p.part)}">${esc(api.partDe(p))}</a>${show.length ? `: ${show.map((x) => `<a class="rchip-s" href="${api.relicHref(x.relic)}">${esc(x.relic)}${counts[x.relic] ? ` <small>${counts[x.relic]}× da</small>` : ""}</a>`).join(" ")}` : ""}`;
      });
      rows.push({ st, pr, html: `<div class="pline">${api.linkItem(st.item)} <span class="muted">${pr.have}/${pr.need} Teile · +${fmt(st.open)}</span><div class="m">${bits.join(" · ")}</div></div>` });
    }
    if (!rows.length) return null;
    rows.sort((a, b) => b.pr.have - a.pr.have || b.st.open - a.st.open);
    return { t: "Vor dem Vault sichern", sub: `Geschätzt als Nächstes im Vault: ${v.soonNames.map(esc).join(" und ")} samt Waffen · ${rows.length} Item${rows.length > 1 ? "s" : ""} fehlen dir, +${fmt(mastery)} Mastery`,
      body: rows.slice(0, 6).map((r) => r.html).join("") + (rows.length > 6 ? `<div class="m">und ${rows.length - 6} weitere</div>` : "")
        + `<div class="m">Schätzung nach Alter der Prime-Sets, DE kündigt Vaults kurz vorher an. Danach nur noch per Handel oder bei Varzia.</div>` };
  }

  // ---------- Klicks und Countdown ----------
  document.addEventListener("click", (e) => {
    const c = e.target.closest("[data-dchk]");
    if (c) { e.preventDefault(); toggle(c.dataset.dchk); return; }
    const h = e.target.closest("[data-dhide]");
    if (h) {
      e.preventDefault();
      const id = h.dataset.dhide;
      if (id.startsWith("c:")) { const d = data(); d.custom = d.custom.filter((x) => x.id !== id.slice(2)); api.touchParts(); }
      else hide(id, true);
      return;
    }
    const s = e.target.closest("[data-dshow]");
    if (s) { e.preventDefault(); hide(s.dataset.dshow, false); return; }
    if (e.target.closest("[data-dedit]")) { e.preventDefault(); editing = !editing; api.render(); }
  });
  document.addEventListener("submit", (e) => {
    const f = e.target.closest("[data-dadd]");
    if (!f) return;
    e.preventDefault();
    const t = f.t.value.trim();
    if (!t) return;
    const d = data();
    (d.custom ||= []).push({ id: Date.now().toString(36), t, w: f.w.value === "1" });
    api.touchParts();
  });
  let lastDay = dayStart(), lastWeek = weekStart();
  setInterval(() => {
    if (document.visibilityState !== "visible") return;
    if (dayStart() !== lastDay || weekStart() !== lastWeek) { lastDay = dayStart(); lastWeek = weekStart(); api.render(); return; }
    document.querySelectorAll("[data-until]").forEach((el) => {
      const t = +el.dataset.until;
      el.textContent = left(t);
      if (t <= Date.now() && t > Date.now() - 31000) api.loadWorld?.();
    });
  }, 30000);

  // Kompakte Abhak-Liste fürs Cockpit: alles von heute, von der Woche nur Offenes
  function mini() {
    const t = tasks();
    const cd = count(t.daily), cw = count(t.weekly);
    const rows = [...t.daily.map((x) => row({ ...x, compact: true, more: "" }, nextDay())), ...t.weekly.filter((x) => !isDone(x.key)).map((x) => row({ ...x, compact: true, more: "" }, nextWeek()))];
    return { head: `Heute ${cd.d}/${cd.n} · Woche ${cw.d}/${cw.n}`, html: `<div class="dlist">${rows.join("")}</div>` };
  }
  return { page, strip, hud, badge, itemVault, relicVault, vaultStep, mini };
};
