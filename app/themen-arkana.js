/* Themenseite Arkanas: #/arkana (alle, mit Filter) und #/arkana/<englischer Name> (Wirkung, alle Fundorte, einfachster Weg).
 *
 * Daten: data/arcanes.json (Namen, Wirkung), data/wissen-arkana.json (Fundorte mit Chancen, Vosfor, Pakete),
 * beide aus scripts/. Die Minuten je Versuch in WAYS sind Schätzungen und werden in der App auch so genannt. */
(function () {
  "use strict";
  const KINDS = ["Warframe", "Primär", "Sekundär", "Nahkampf", "Operator", "Amp", "Kitgun", "Zaw"];
  const RARITY = { Common: "Gewöhnlich", Uncommon: "Ungewöhnlich", Rare: "Selten", Legendary: "Legendär" };
  // Kopien für den höchsten Rang: 1 + 2 + 3 + …
  const copies = (max) => ((max + 1) * (max + 2)) / 2;

  /* n = Name, m = geschätzte Minuten je Versuch (0 = nur einmal pro Woche), unit = was ein Versuch ist, how = so geht es, h = Link */
  const WAYS = {
    eidolon: { n: "Eidolon-Jagd", m: 6, unit: "Kämpfe", how: "Nachts auf den Ebenen von Eidolon. Gefangene Eidolons geben bessere Arkanas als getötete: Erst alle Synovia (die leuchtenden Gelenke) zerstören, dabei genug Lockvögel laden, dann den Rest geben. Du brauchst den Operator mit einem brauchbaren Amp.", h: "#/mech/eidolon" },
    orphix: { n: "Orphix (Railjack)", m: 20, unit: "Mal Rotation C", how: "Railjack-Mission, die du auch ohne eigenes Schiff per Matchmaking spielen kannst. Orphixe lassen sich am besten im Necramech oder mit dem Operator zerstören, Warframe-Fähigkeiten sind in ihrem Feld blockiert. Je drei Orphixe gibt es eine Belohnung in der Folge A, A, B, C. Rotation C kommt also nach zwölf Orphixen.", h: "" },
    acolyte: { n: "Akolythen (Stählerner Pfad)", m: 6, unit: "Akolythen", how: "In normalen Missionen auf dem Stählernen Pfad taucht alle paar Minuten ein Akolyth auf und verliert immer genau ein Arkanum. Am besten Überleben mit vielen Gegnern, denn dort kommen sie zuverlässig nach.", h: "#/mech/stahlpfad" },
    angel: { n: "Void-Engel (Zariman)", m: 6, unit: "Engel", how: "Engel erscheinen in den Zariman-Missionen und als schlafende Engel in den Wänden. Nach jedem leeren Lebensbalken musst du sie mit dem Operator in ihrer Zwischenwelt treffen.", h: "" },
    thrax: { n: "Thrax (Zariman)", m: 0.5, unit: "Thrax", how: "Thrax-Einheiten kommen in den Zariman-Missionen in Massen, vor allem in der Void-Kaskade. Erst den Körper besiegen, dann den Geist mit dem Operator oder Amp. Sonst steht er wieder auf.", h: "" },
    ascension: { n: "Aufstieg (Brutus, Uranus)", m: 8, unit: "Schwestern", how: "Während der Fahrstuhl nach oben fährt, sammelst du drei Schwester-Signale am Schachtrand ein. Oben erscheint dann eine Schwester von Parvos. Auf dem Stählernen Pfad gibt sie immer ein Arkanum, sonst nur in einem von drei Fällen. Sie stirbt normal, ohne Parazon.", h: "" },
    cavia: { n: "Flüstern (Albrechts Laboratorien)", m: 5, unit: "Flüstern", how: "Diese großen Gegner des Raunens tauchen in den Missionen der Albrecht-Labore auf Deimos auf. Lohnt sich nebenbei, wenn du sowieso Ansehen bei Cavia sammelst.", h: "" },
    hokra: { n: "Hokra-Brüder (Tau-System, Stählerner Pfad)", m: 6, unit: "Hokras", how: "Die fünf Hokra-Brüder sind das Gegenstück zu den Akolythen. Sie jagen dich nur auf dem Stählernen Pfad im Tau-System (Fornax und Perita), alle drei bis acht Minuten einer, und verlieren immer genau ein Arkanum und zwei Stahlessenz. Mit Void-Schaden (Amp) setzt du ihre Anpassung zurück.", h: "" },
    perita: { n: "Die Perita-Rebellion", m: 14, unit: "Missionen", how: "Du hast zwölf Minuten für möglichst viele Aufträge, dann kommt der Boss. Mehr erledigte Aufträge heißt mehr Belohnung.", h: "" },
    holl: { n: "Höllvania: Lager und H-09-Panzer", m: 7, unit: "Versuche", how: "Versteckte Lager gibt es in den Auslöschungs-Missionen in Höllvania. Beim H-09-Efervon-Panzer ist ein Arkanum sicher, wenn du ihn besiegst.", h: "" },
    lua: { n: "Gekoppeltes Überleben (Circulus, Lua)", m: 20, unit: "Mal Rotation C", how: "Überleben auf Lua. In der Nähe des umherlaufenden Wächters sind deine Fähigkeiten doppelt so stark. Nach jeder Belohnung (alle fünf Minuten) kommen Thrax, die deine Lebenserhaltung schneller leeren: sofort besiegen, ihren Geist mit dem Operator. Rotation C kommt nach 20 Minuten. Als sicheren Ersatz bekommst du Lua Thrax-Plasma, mit dem du das Arkanum direkt kaufen kannst.", h: "" },
    mirror: { n: "Gespiegelte Verteidigung (Tyana Pass, Mars)", m: 11, unit: "passende Rotationen", how: "Verteidige abwechselnd in zwei Spiegelwelten. Sammle Citrines Überreste unterwegs mit ein: Mit den Kristallfragmenten kaufst du das Arkanum zur Not direkt bei Otak.", h: "" },
    circuit: { n: "Der Rundkurs (Duviri)", m: 0, unit: "Wochen", how: "Jede Stufe gibt ihre Belohnung nur einmal pro Woche. Nimm sie mit, wenn du sowieso für Inkarnon-Adapter oder Warframes spielst.", h: "" },
    under: { n: "Gruft-Portale (Duviri)", m: 5, unit: "Portale", how: "Die Nebenportale in der Duviri-Erfahrung geben auf dem Stählernen Pfad auch Arkanas, dazu Pathos-Mal zum Einkaufen bei Acrithis.", h: "" },
    arbi: { n: "Schiedsgericht", m: 12, unit: "passende Rotationen", how: "Eine Sondermission, die stündlich wechselt. Du brauchst dafür die abgeschlossene Sternenkarte und hast nur ein Leben. Drohnen machen andere Gegner unverwundbar, also zuerst abschießen.", h: "" },
    netra: { n: "Netrazellen", m: 0, unit: "Netrazellen", how: "Bis zu fünfmal pro Woche mit Belohnung, Start bei Tagfer im Sanctum Anatomica auf Deimos. Hauptsächlich lohnen sie sich für Archonsplitter, die legendären Nahkampf-Arkanas sind ein Bonus.", h: "" },
    archi: { n: "Tiefe Archimede", m: 0, unit: "Wochen", how: "Drei schwere Missionen am Stück, Belohnung einmal pro Woche.", h: "" },
    tarchi: { n: "Temporale Archimede", m: 0, unit: "Wochen", how: "Drei schwere Missionen in Höllvania, Belohnung einmal pro Woche. Mit den Pix-Chips daraus kaufst du bei Kaya eines der Arkanas pro Woche.", h: "" },
    desc: { n: "Die Abgründigkeit", m: 0, unit: "Wochen", how: "21 Etagen, jede gibt ihre Belohnung einmal pro Woche. Arkanas gibt es auf Infernum 6, 13 und 20 (dort gleich drei Stück).", h: "" },
    vault: { n: "Isolationsgewölbe (Deimos)", m: 8, unit: "Etappen", how: "Auftrag bei Mutter in der Cambion-Drift annehmen. Nach dem Gewölbe schaltest du die Arkana-Aufträge frei: Die bekommst du nur bei Mutter draußen vor den Gewölben, und fast jede Etappe kann ein Arkanum geben.", h: "" },
    nokko: { n: "Tiefminen (Nightcap, Fortuna)", m: 10, unit: "Aufträge", how: "Aufträge in den Tiefminen. Jeder gibt sicher Fergolyt, und für 10 Fergolyt verkauft dir Nightcap das Arkanum direkt.", h: "" },
    fornax: { n: "Kopfgelder auf Fornax (Stählerner Pfad)", m: 10, unit: "Kopfgelder", how: "Fornax gibt es erst nach der Quest „Tau“. Eine genaue Drop-Tabelle steht noch aus, die 25 % stammen aus dem Wiki.", h: "" },
    mission: { n: "Railjack-Missionen", m: 15, unit: "Missionen", how: "Zusatzbelohnung in Railjack-Missionen.", h: "" },
    other: { n: "Sonstiges", m: 10, unit: "Versuche", how: "", h: "" },
  };
  // Wo man mit Ansehen kauft und wie man das Ansehen bekommt
  const SYN = {
    CetusSyndicate: ["Hok in Cetus", "Kopfgelder bei Konzu in Cetus, dazu Fische bei Hai-Luk eintauschen"],
    QuillsSyndicate: ["Die Quill in Cetus", "Sentient-Kerne aus der Eidolon-Jagd abgeben"],
    SolarisSyndicate: ["Rude Zuud in Fortuna", "Kopfgelder in Fortuna, dazu Schuldscheine eintauschen"],
    VoxSyndicate: ["Little Duck in Fortuna", "Toroide aus dem Orbis-Tal abgeben, am schnellsten über den Profiteintreiber"],
    EntratiLabSyndicate: ["Vogel 3 im Sanctum Anatomica", "Kopfgelder in Albrechts Laboratorien, dazu Voca abgeben"],
    ZarimanSyndicate: ["Cavalero im Chrysalith", "Kopfgelder auf der Zariman, dazu Void-Federn abgeben"],
    HexSyndicate: ["Eleanor in der Höllvania Central Mall", "Kopfgelder in Höllvania"],
    EventSyndicate: ["Operative Vorräte (nur während des Events „Plagenstern“)", "Event-Aufträge in Cetus"],
  };
  // Woher die Tauschwährung kommt
  const PAY = {
    "Vitus-Essenz": "Schiedsgericht: von den Drohnen und als Rotationsbelohnung",
    "Lua Thrax-Plasma": "Gekoppeltes Überleben auf Lua: sicher bei jeder Rotation, dazu von Thrax",
    "Pathos-Mal": "Orowyrm in Duviri: 10 Stück, auf dem Stählernen Pfad 15, dazu die Gruft-Portale",
    "Pix-Chip": "Temporale Archimede (Elite)", "Fergolyt": "Aufträge in den Tiefminen: 11 bis 15 Stück, auf dem Stählernen Pfad 15 bis 19",
    "Spur-Partikel": "Aufstieg (Brutus, Uranus): 11 bis 13 Stück je Mission, auf dem Stählernen Pfad 16 bis 18, dazu 5 bis 10 von der Schwester",
    "Maphica": "Die Abgründigkeit: mehrere Etagen pro Woche", "Rania Kristallfragment": "Gespiegelte Verteidigung: 10 Stück je Rotation, auf dem Stählernen Pfad 15, dazu durch Citrines Überreste",
    "Ansehen": "Kopfgelder auf Fornax",
  };

  let kind = "", query = "", mine = false;
  let uses = null; // Arkana (englisch) -> [Top-Builds]

  const href = (a) => `#/arkana/${encodeURIComponent(a.n)}`;
  const uid = (id) => id.replace(/^~\//, "/Lotus/Upgrades/CosmeticEnhancers/");
  const effect = (x) => (x?.s?.length ? x.s : null);

  function data(api) {
    const a = api.load("arcanes"), w = api.load("wissen-arkana"), t = api.load("top-builds");
    if (a === false || w === false) return false;
    if (!a || !w) return null;
    if (t && !uses) {
      uses = {};
      for (const b of t.builds) for (const n of b.arcs || []) (uses[n] ||= []).push(b);
    }
    return { list: a.arcanes.filter((x) => x.k !== "Sonstiges"), src: w.arc, packs: w.packs };
  }
  const have = (api, a) => Number(api.state.parts?.arcanes?.[uid(a.id)]) || 0;
  const dailyCap = (api) => 16000 + 500 * (api.state.profile?.mr || 0);
  const days = (api, cost, n) => Math.max(1, Math.ceil((cost * n) / dailyCap(api)));

  // Bester Fund-Weg: geschätzte Minuten pro Stück, Wochenbelohnungen nur wenn es nichts anderes gibt
  const perCopy = (r) => 100 / ((r.c || 0) * (r.x || 1));
  function bestDrop(src) {
    const l = (src || []).filter((r) => r.c && WAYS[r.k]);
    const open = l.filter((r) => WAYS[r.k].m);
    const cost = (r) => perCopy(r) * (minutes(r) || 10000);
    return (open.length ? open : l).sort((a, b) => cost(a) - cost(b))[0] || null;
  }
  // Hydrolyst kommt erst nach Teralyst und Gantulyst, dauert also entsprechend länger
  const minutes = (r) => (r.k !== "eidolon" ? WAYS[r.k].m : /Teralyst/.test(r.t) ? 6 : /Gantulyst/.test(r.t) ? 12 : 20);
  const bestBuy = (src) => (src || []).filter((r) => (r.k === "syn" && r.syn !== "EventSyndicate") || r.k === "shop").sort((a, b) => (a.k === "shop") - (b.k === "shop") || (a.st || 0) - (b.st || 0))[0] || null;
  const payText = (r, n, fmt) => r.pay.map(([c, cur]) => `${fmt(c * n)} ${cur}`).join(" und ");
  function wayLine(api, a, x) {
    const buy = bestBuy(x?.src), drop = bestDrop(x?.src);
    if (buy?.k === "syn") return `Kaufen: ${buy.t}, Rang ${buy.rk}`;
    if (buy) return `Kaufen: ${buy.t}`;
    if (drop) return `Farmen: ${WAYS[drop.k].n}`;
    return x?.src?.length ? x.src[0].t : "Kein Fundort bekannt";
  }

  // ---------- Übersicht ----------
  function listHtml(api) {
    const d = data(api), { esc, fmt } = api;
    if (!d) return "";
    const q = query.trim().toLowerCase();
    const l = d.list.filter((a) => (!kind || a.k === kind) && (!mine || have(api, a)) && (!q || a.de.toLowerCase().includes(q) || a.n.toLowerCase().includes(q) || (effect(d.src[a.id]) || a.st).join(" ").toLowerCase().includes(q)));
    const top = (a) => uses?.[a.n]?.length || 0;
    const card = (a) => {
      const x = d.src[a.id], n = have(api, a), u = top(a);
      return `<a class="arkc r-${a.r.toLowerCase()}" href="${href(a)}"><span class="arkimg">${api.imgHtml(a)}</span><span class="arkb"><b>${esc(a.de)}</b>
        <span class="arkfx">${window.WFElem ? WFElem.decorate(esc((effect(x) || a.st).join(" "))) : esc((effect(x) || a.st).join(" "))}</span>
        <small>${esc(wayLine(api, a, x))}</small>${n || u ? `<span class="tags">${n ? `<span class="tag ok">hast ${fmt(n)}</span>` : ""}${u ? `<span class="tag">in ${u} Top-Build${u > 1 ? "s" : ""}</span>` : ""}</span>` : ""}</span></a>`;
    };
    const groups = (kind ? [kind] : KINDS).map((k) => [k, l.filter((a) => a.k === k).sort((a, b) => top(b) - top(a) || a.de.localeCompare(b.de, "de"))]).filter(([, g]) => g.length);
    // Ohne Suche und Filter nur die Gruppen, sonst ist die Liste am Handy über 30 Bildschirme lang
    const open = q || kind || mine;
    return groups.map(([k, g]) => open ? `<h2>${esc(k)} <span class="muted">${g.length}</span></h2><div class="arkgrid">${g.map(card).join("")}</div>`
      : `<details class="arkgroup"><summary><h2>${esc(k)} <span class="muted">${g.length}</span></h2></summary><div class="arkgrid">${g.map(card).join("")}</div></details>`).join("") || `<div class="empty">Kein Arkanum passt.</div>`;
  }
  function overview(api) {
    const d = data(api), { esc, fmt } = api;
    if (d === false) return `<div class="empty">Arkana-Daten konnten nicht geladen werden. Bitte neu laden.</div>`;
    if (!d) return `<div class="empty">Lade Arkanas …</div>`;
    const own = d.list.filter((a) => have(api, a)).length;
    return `<header class="phead solo"><div><h1>Arkanas</h1><div class="m">Was sie bewirken, woher sie kommen und wie du am einfachsten an sie rankommst.${own ? ` Du hast ${own} von ${d.list.length} Sorten.` : ""}</div></div></header>
      ${basics(api)}
      <div class="wtools"><input id="ark-q" type="search" placeholder="Name oder Wirkung suchen, z. B. Energie" autocomplete="off" value="${esc(query)}">
        <div class="wchips" role="group" aria-label="Art">${["", ...KINDS].map((k) => `<button data-arkk="${esc(k)}" aria-pressed="${kind === k}">${esc(k || "Alle")}</button>`).join("")}${own ? `<button data-arkmine aria-pressed="${mine}">Habe ich</button>` : ""}</div></div>
      <div id="ark-list">${listHtml(api)}</div>
      <p class="muted mechsrc">Wirkung und Chancen: offizielle Spieldaten und Drop-Tabelle, Händler: Wiki. „Top-Build“ meint die Overframe-Builds, die in der App hinterlegt sind.</p>`;
  }
  const basics = (api) => `<details class="mechbox"><summary>So funktionieren Arkanas</summary><div class="mcols"><div>
      <p class="mlead">Arkanas sind Zusatz-Slots neben den Mods. Ein Warframe hat zwei, jede Waffe einen, Operator und Amp haben eigene.</p>
      <ul class="mtips"><li><b>Rang erhöhen:</b> Du verschmilzt gleiche Arkanas. Für Rang 5 brauchst du 21 Stück, für Arkanas mit höchstens Rang 3 sind es 10.</li>
      <li><b>Slot freischalten:</b> Primär-, Sekundär- und Nahkampfwaffen brauchen einmalig einen Arkana-Adapter je Waffe. Warframes haben ihre Slots von Anfang an.</li>
      <li><b>Kein Verschleiß:</b> Du kannst dasselbe Arkanum in beliebig viele Ausrüstungen einsetzen, nur nicht zweimal in dieselbe.</li></ul></div>
      <div><h4>Vosfor: aus Überflüssigem Neues machen</h4>
      <p>Loid im Sanctum Anatomica auf Deimos (nach der Quest „Flüstern in den Wänden“) löst überzählige Arkanas in Vosfor auf, die meisten Sorten geben 12 bis 36 Stück. Für 200 Vosfor und 50.000 Credits bekommst du drei zufällige Arkanas aus einem Paket deiner Wahl. Das ist der beste Weg für die seltenen Eidolon-Arkanas, wenn du die Eidolon-Jagd nicht magst.</p>
      <p>Am günstigsten kommst du an Vosfor, indem du bei der Quill auf Rang 1 einfache Arkanas für 2.500 Ansehen kaufst und auflöst.</p></div></div></details>`;

  // ---------- Einzelseite ----------
  function detail(api, name) {
    const d = data(api), { esc, fmt } = api;
    if (d === false) return `<div class="empty">Arkana-Daten konnten nicht geladen werden. Bitte neu laden.</div>`;
    if (!d) return `<div class="empty">Lade Arkana …</div>`;
    const a = d.list.find((x) => x.n === name);
    if (!a) return `<div class="empty">Dieses Arkanum kenne ich nicht. <a href="#/arkana">Alle Arkanas</a></div>`;
    const x = d.src[a.id] || {}, src = x.src || [], need = copies(a.max), n = have(api, a);
    const fx = (l) => (l || []).map((t) => `<p>${api.rich(t)}</p>`).join("");
    const buy = bestBuy(src), drop = bestDrop(src);
    const left = Math.max(1, need - n);
    const ways = [];
    if (buy?.k === "syn") {
      const s = SYN[buy.syn] || [buy.t, ""], t = days(api, buy.st, left);
      ways.push(`<div class="mechbox way"><h3>Sicher: kaufen</h3><p class="mlead">${esc(s[0])}, ab Rang ${buy.rk} bei „${esc(buy.t)}“</p>
        <p><b>${fmt(buy.st)} Ansehen</b> pro Stück, ${fmt(buy.st * left)} für ${n ? "die fehlenden" : "alle"} ${left}. Mit deinem Tageslimit von ${fmt(dailyCap(api))} dauert das mindestens ${t} Tag${t > 1 ? "e" : ""}.</p>${s[1] ? `<p class="muted">Ansehen bekommst du so: ${api.rich(s[1])}.</p>` : ""}</div>`);
    } else if (buy) {
      ways.push(`<div class="mechbox way"><h3>Sicher: eintauschen</h3><p class="mlead">${esc(buy.t)}${buy.rk ? `, ab Rang ${buy.rk}` : ""}</p>
        <p><b>${esc(payText(buy, 1, fmt))}</b> pro Stück, ${esc(payText(buy, left, fmt))} für ${n ? "die fehlenden" : "alle"} ${left}.${/^Kaya/.test(buy.t) ? " Nur ein Stück pro Woche." : ""}</p>${PAY[buy.pay[0][1]] ? `<p class="muted">Woher: ${api.rich(PAY[buy.pay[0][1]])}.</p>` : ""}</div>`);
    }
    if (drop) {
      const w = WAYS[drop.k], per = perCopy(drop);
      ways.push(`<div class="mechbox way"><h3>${buy ? "Oder farmen" : "Am einfachsten"}: ${esc(w.n)}</h3><p>${api.rich(w.how)}</p>
        <p class="maccess"><b>${esc(drop.t)}${drop.rot ? `, Rotation ${esc(drop.rot)}` : ""}${drop.hard ? " (Stählerner Pfad)" : ""}</b> ${pct(drop.c)}${drop.x ? ` für ${drop.x} Stück` : ""}, im Schnitt ${num(per)} ${esc(w.unit)} pro Stück${w.m ? `, geschätzt ${dur(per * minutes(drop))}` : " (nur einmal pro Woche)"}.</p>
        ${w.h ? `<a class="btn mguide" href="${w.h}">Anleitung ansehen</a>` : drop.n ? `<a class="btn mguide" href="#/m/${drop.n}">Zur Mission</a>` : ""}</div>`);
    }
    const rows = src.map((r) => {
      const place = r.n && api.state.missions?.nodes?.[r.n] ? `<a class="lk mis" href="#/m/${r.n}">${esc(r.t)}</a>` : r.g ? `<a class="lk" href="#/gegner/${encodeURIComponent(r.g)}">${esc(r.t)}</a>` : esc(r.t);
      const extra = [r.rot && `Rotation ${r.rot}`, r.hard && "Stählerner Pfad", r.rk && `ab Rang ${r.rk}`, r.syn === "EventSyndicate" && "nur im Event", WAYS[r.k] && !WAYS[r.k].m && "wöchentlich"].filter(Boolean).join(" · ");
      return `<tr><td>${place}${extra ? `<br><small class="muted">${esc(extra)}</small>` : ""}</td><td class="num">${r.c ? `${pct(r.c)}${r.x ? ` <small>×${r.x}</small>` : ""}` : esc(r.st ? `${fmt(r.st)} Ansehen` : payText(r, 1, fmt))}</td><td class="num">${r.c ? num(perCopy(r)) : ""}</td></tr>`;
    });
    const packs = (x.p || []).map(([i, c]) => {
      const vos = 200 / 3 / (c / 100);
      return `<li><b>${esc(d.packs[i][0])}:</b> ${pct(c)} je Zug, im Schnitt ${fmt(Math.round(vos / 10) * 10)} Vosfor pro Stück</li>`;
    }).join("");
    const top = (uses?.[a.n] || []).slice(0, 12);
    const ids = {};
    for (const b of top) ids[b.item] ||= Object.values(api.byId()).find((i) => i.name === b.item);
    return `<header class="phead arkhead r-${a.r.toLowerCase()}"><span class="arkimg big">${api.imgHtml(a)}</span>
        <div><div class="m"><a href="#/arkana">Alle Arkanas</a> · ${esc(a.k)}</div><h1>${esc(a.de)}</h1>
        <div class="tags"><span class="tag">${esc(RARITY[a.r] || a.r)}</span><span class="tag">bis Rang ${a.max}</span>${x.v ? `<span class="tag">${x.v} Vosfor</span>` : ""}${n ? `<span class="tag ok">du hast ${fmt(n)}</span>` : ""}</div></div></header>
      <div class="mcols"><div>
        <h2>Wirkung</h2><div class="arkfull"><h4>Auf Rang ${a.max}</h4>${fx(effect(x) || a.st)}${x.s0 && JSON.stringify(x.s0) !== JSON.stringify(x.s) ? `<h4>Auf Rang 0</h4><div class="muted">${fx(x.s0)}</div>` : ""}</div>
        <h2>So bekommst du es</h2>
        ${ways.join("") || (src.length ? "" : `<div class="empty">In der Drop-Tabelle und im Wiki steht kein Fundort. Vermutlich gibt es dieses Arkanum zurzeit nicht im Spiel.</div>`)}
      </div><div>
        <h2>Wie viele brauchst du?</h2><p><b>${need} Stück</b> für Rang ${a.max}${n ? `, ${n >= need ? "das hast du laut Bestand zusammen" : `laut Bestand fehlen dir noch ${need - n}`}` : ""}. Schon mit einem Stück kannst du es auf Rang 0 einsetzen.</p>
        ${packs ? `<h2>Als Zufallspaket</h2><p>Bei Loid für 200 Vosfor und 50.000 Credits, drei Arkanas je Paket.</p><ul class="mtips">${packs}</ul>` : ""}
        ${top.length ? `<h2>Steckt in diesen Top-Builds</h2><div class="linkrow small">${top.map((b) => `<a class="pill" href="${ids[b.item] ? api.itemHref(ids[b.item].id) : "#/builds"}">${esc(b.item)}<small>${esc(b.name)}</small></a>`).join("")}</div>` : ""}
      </div></div>
      ${rows.length ? `<h2>Alle Fundorte</h2><table class="dtab arktab"><thead><tr><th>Wo</th><th class="num">Chance / Preis</th><th class="num">Ø Versuche</th></tr></thead><tbody>${rows.slice(0, 12).join("")}</tbody></table>${rows.length > 12 ? `<details><summary>${rows.length - 12} weitere Fundorte</summary><table class="dtab arktab"><tbody>${rows.slice(12).join("")}</tbody></table></details>` : ""}` : ""}
      <p class="muted mechsrc">Chancen aus der offiziellen Drop-Tabelle, Preise aus Spieldaten und Wiki. Zeitangaben sind grobe Schätzungen für einen eingespielten Solo-Spieler. <a href="https://wiki.warframe.com/w/${encodeURIComponent(a.n.replace(/ /g, "_"))}" target="_blank" rel="noopener">Im Wiki nachlesen</a></p>`;
  }
  const pct = (c) => `${(c >= 10 ? Math.round(c * 10) / 10 : Math.round(c * 100) / 100).toLocaleString("de-DE")} %`;
  const num = (v) => (v < 10 ? Math.round(v * 10) / 10 : Math.round(v)).toLocaleString("de-DE");
  const dur = (m) => (m < 90 ? `${Math.max(5, Math.round(m / 5) * 5)} Minuten` : `${(Math.round(m / 30) / 2).toLocaleString("de-DE")} Stunden`);

  let lastApi = null;
  window.WFHWissen.register({
    path: "arkana", title: "Arkanas", sub: "Wirkung, Fundorte, einfachster Weg", group: "Ausrüstung", keys: "arkana arkanum vosfor loid eidolon arcane",
    icon: '<path d="M12 2.5 20 7v10l-8 4.5L4 17V7z"/><circle cx="12" cy="12" r="3.5"/><path d="M12 2.5v6M12 15.5v6"/>',
    search: "ark-q", onSearch(api, v) { query = v; const el = document.getElementById("ark-list"); if (el) el.innerHTML = listHtml(api); },
    page(api, arg) { lastApi = api; return arg ? detail(api, arg) : overview(api); },
    hits(api, q) {
      const d = data(api);
      return d ? d.list.filter((a) => a.de.toLowerCase().includes(q) || a.n.toLowerCase().includes(q)).map((a) => ({ h: href(a), t: a.de, s: `Arkanum · ${a.k}` })) : [];
    },
  });
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-arkk],[data-arkmine]");
    if (!b || !lastApi) return;
    if (b.hasAttribute("data-arkmine")) mine = !mine; else kind = b.dataset.arkk;
    lastApi.render();
  });
})();
