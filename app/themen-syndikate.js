/* Themenseite Syndikat: #/syndikat/<Tag> (Ränge mit Opfergaben, Ansehen verdienen, alle Angebote mit "fehlt dir").
 * Die Übersicht mit deinen Rängen ist #/syndikate in app/extras.js, sie verlinkt hierher.
 *
 * Daten: data/wissen-syndikate.json aus scripts/wissen_sammeln.py. Die Texte in HOW sind von Hand,
 * Quelle: Warframe-Wiki (Seiten der Syndikate, Standing), Stand 24.12.2026. */
(function () {
  "use strict";
  // s = Schritte, wie man an Ansehen kommt, t = Tipp, w = wo es das Syndikat gibt
  const FACTION = { w: "Jedes Relais, eigener Raum. Beitreten kannst du am Syndikats-Terminal im Orbiter.",
    s: ["Am Syndikats-Terminal im Orbiter ein Gelöbnis ablegen. Danach werden 15 % deiner Erfahrung zusätzlich zu Ansehen, in jeder Mission.", "Jeden Tag gibt es drei Syndikats-Missionen. In jeder liegen 8 Medaillons versteckt, je 500, 1.000 oder 5.000 Ansehen wert.", "Medaillons gibst du im Relais im Raum des Syndikats ab. Sie zählen nicht zum Tageslimit."],
    t: "Alle sechs Fraktionen teilen sich ein Tageslimit. Medaillons kannst du trotzdem jederzeit eintauschen." };
  const HOW = {
    SteelMeridianSyndicate: FACTION, ArbitersSyndicate: FACTION, CephalonSudaSyndicate: FACTION, PerrinSyndicate: FACTION, RedVeilSyndicate: FACTION, NewLokaSyndicate: FACTION,
    CetusSyndicate: { w: "Cetus auf der Erde", s: ["Aufträge bei Konzu annehmen. Auch jede einzelne Etappe gibt schon Ansehen.", "Fische bei Hai-Luk, Edelsteine bei Suumbaat abgeben und Tiere fangen.", "Eine fertige Zaw auf Rang 30 bei Hok abgeben."],
      t: "Mit dem richtigen Köder bringen Norg, Cuthol, Murk Rochen und Glappid je 500 bis 2.000 Ansehen pro Fisch.", l: [["fische/poe", "Fische"], ["bergbau/poe", "Bergbau"], ["tiere/poe", "Tiere"]] },
    QuillsSyndicate: { w: "Cetus, bei Onkko hinter der verzierten Tür. Sie öffnet sich nur für deinen Operator (nach „Der Innere Krieg“)", s: ["Sentient Kerne sammeln. Sie fallen von Vomvalysten und anderen Sentients, die nachts auf den Ebenen erscheinen, und von Sentients auf Lua.", "Eidolons fangen statt töten: Dann gibt es auch makellose Kerne, je 1.500 Ansehen wert. Alle Kerne gibst du bei Onkko ab.", "Narmer-Isoplast aus den Narmer-Aufträgen ist je 2.000 Ansehen wert."],
      t: "Intakte Kerne nicht sofort abgeben: Mit der Blaupause der Quill wandelst du sie in wertvollere um. Für die Ränge 1 und 2 brauchst du aber intakte.", l: [["mech/eidolon", "Eidolon-Jagd erklärt"]] },
    SolarisSyndicate: { w: "Fortuna auf der Venus", s: ["Aufträge bei Eudico annehmen.", "Edelsteine bei Smokefinger, Servofische und Tiere bei The Business abgeben.", "Schuldscheine bei Ticker eintauschen. Einige davon brauchst du auch für die Ränge."],
      t: "Am schnellsten geht es über Bergbau (Thyst und Zodian je 1.000) und Tiere wie den Kubrodon (1.000 bis 4.000).", l: [["bergbau/vallis", "Bergbau"], ["tiere/vallis", "Tiere"], ["fische/vallis", "Fische"]] },
    VentKidsSyndicate: { w: "Fortuna, bei Roky", s: ["K-Drive-Rennen im Orbis-Tal fahren.", "Tricks machen: Ein Viertel deiner Punkte wird Ansehen."],
      t: "Rennen kosten am Start etwas Ansehen, bringen aber deutlich mehr als Tricks. Den Startbetrag bekommst du auf dein Tageslimit zurück." },
    VoxSyndicate: { w: "Fortuna, bei Little Duck im Hinterzimmer. Sprich sie als Operator oder Drifter an (nach „Der Innere Krieg“)", s: ["Toroide sammeln: Vega am „Spaceport“, Calda an den „Enrichment Labs“, Sola am „Temple of Profit“. Sie fallen von Gegnern und liegen in Höhlen.", "Den Profiteintreiber und den Ausbeuter besiegen, sie geben die wertvollen Toroide.", "Narmer-Isoplast ist auch hier 2.000 Ansehen wert."],
      t: "Ein Crisma-Toroid zählt 6.000 Ansehen, ein Lazulit-Toroid sogar 12.000. Einen Crisma-Toroid brauchst du für Rang 5.", l: [["mech/orbis", "Orbis-Mütter erklärt"]] },
    EntratiSyndicate: { w: "Necralisk auf Deimos", s: ["Aufträge bei Mutter: Sie geben Andenken der Familie.", "Teile, Marken und Mineralien bei Tochter, Sohn und Otak gegen Andenken tauschen.", "Andenken bei Großmutter gegen Ansehen eintauschen."],
      t: "Tausche bei Großmutter zuerst in Großmutter-Andenken um, dann bekommst du 50 % mehr Ansehen. Zwei bis drei Durchläufe des höchsten Auftrags füllen schon das Tageslimit.", l: [["fische/deimos", "Fische"], ["bergbau/deimos", "Bergbau"], ["tiere/deimos", "Tiere"]] },
    NecraloidSyndicate: { w: "Necralisk auf Deimos, bei Loid hinter der Tür ganz im Norden (nach „Herz von Deimos“ und „Der Innere Krieg“)", s: ["Isolationsgewölbe bei Mutter annehmen. Dort gibt es Orokin-Matrizen.", "Necramechs besiegen, auch sie verlieren Matrizen.", "Matrizen bei Loid abgeben: 1.000, 2.500 oder 5.000 Ansehen je Stück."], t: "Hier gibt es nur drei Ränge. Danach bekommst du die Teile für deinen Necramech." },
    EntratiLabSyndicate: { w: "Sanctum Anatomica auf Deimos (nach der Quest „Flüstern in den Wänden“)", s: ["Aufträge bei Fibonacci annehmen.", "In jeder Mission der Laboratorien 8 Voca einsammeln und bei Loid abgeben.", "Jede Netrazelle bringt zusätzlich 5.000 Ansehen, die Tiefe Archimede 15.000."], t: "Auf Rang 5 verkauft Vogel 3 jede Woche eine Archon Scherbe für 30.000 Ansehen. Das lohnt sich immer.", l: [["archonscherben", "Archon-Scherben erklärt"]] },
    ZarimanSyndicate: { w: "Chrysalith auf der Zariman (nach der Quest „Engel der Zariman“)", s: ["In den Zariman-Missionen Void-Federn einsammeln, sie liegen in den Räumen.", "Aufträge bei Quinn annehmen und Void-Engel besiegen, das gibt die wertvollen Federn.", "Federn bei Yonta abgeben: 500 bis 5.000 Ansehen."], t: "Void-Feder: Flug nicht alle abgeben. Du brauchst fünf für Rang 5, und Yonta tauscht sie auch gegen Kuva." },
    HexSyndicate: { w: "Höllvania Central Mall (nach der Quest „Die Hex“)", s: ["Aufträge der Hex annehmen und das Zusatzziel erfüllen.", "Fundstücke wie Pizza und Comics gegen Ansehen abgeben. Die Temporale Archimede bringt jede Woche 15.000 dazu."], t: "Pizza von Big Bytes ist mit 2.500 Ansehen das wertvollste Fundstück. Für Rang 5 brauchst du von sechs Geschenken je eines." },
    KahlSyndicate: { w: "Lager des Drifters auf der Erde (nach der Quest „Schleierschnitter“)", s: ["Jede Woche Kahls Mission spielen. Ansehen gibt es hier nicht, der Rang steigt mit jeder Wochenmission.", "In der Mission Nebenziele erfüllen: Das gibt mehr Vorräte, und damit kaufst du ein."], t: "Nach vier Wochen hast du den höchsten Rang. Danach lohnt es sich nur noch, bis du alles gekauft hast." },
    NightcapJournalSyndicate: { w: "Fortuna, im Lüftungsschacht beim Eingang (nach der Quest „Der Neue Krieg“)", s: ["Aufträge in den Tiefminen spielen und dort neue Pilze finden oder bei Nightcap kaufen.", "Jeden neuen Pilz untersuchen lassen: 1, 2, 6, 12 und 16 Pilze schalten die Ränge frei.", "Mit Fergolyt aus den Aufträgen kaufst du ein."], t: "Ab Rang 3 gibt es Arkanas und Kuva, ab Rang 4 den Warframe Nokko." },
    LibrarySyndicate: { w: "Jedes Relais, Raum von Cephalon Simaris", s: ["Synthese-Scanner kaufen und Gegner scannen. Je höher die Stufe, desto mehr Ansehen.", "Jeden Tag die Tagesaufgabe holen und das Ziel an allen Punkten scannen."], t: "Die Belohnung der Tagesaufgabe zählt nicht zum Tageslimit. Am schnellsten geht es unsichtbar auf dem Stählernen Pfad. Es gibt keine Ränge, du kannst alles sofort kaufen." },
    ConclaveSyndicate: { w: "Jedes Relais, bei Teshin", s: ["Im Konklave gegen andere Spieler antreten.", "Tages- und Wochenaufgaben erfüllen."], t: "Das ist der Modus Spieler gegen Spieler. Es gibt vor allem Mods, die nur dort wirken, und Kosmetik." },
  };
  const KIND = { Mod: "Mods", Arcane: "Arkanas", Weapon: "Waffen und Warframes", Warframe: "Waffen und Warframes", Blueprint: "Blaupausen", Item: "Gegenstände und Ressourcen", Resource: "Gegenstände und Ressourcen", Misc: "Gegenstände und Ressourcen", Gear: "Ausrüstung", Key: "Ausrüstung", "Ayatan Sculpture": "Gegenstände und Ressourcen", "Landing Craft": "Gegenstände und Ressourcen" };
  const ORDER = ["Waffen und Warframes", "Mods", "Arkanas", "Blaupausen", "Gegenstände und Ressourcen", "Ausrüstung", "Kosmetik und Dekoration"];
  const href = (t) => `#/syndikat/${t}`;
  let kind = "", lastApi = null;

  function row(api, sm, o) {
    const [name, , , , , ref] = o, id = ref.slice(2);
    let h = "", miss = false, link = "";
    if (ref[0] === "m" && api.modById(id)) { h = api.modHref(id); miss = !!api.state.mods && !api.modCount(id); }
    else if (ref[0] === "a") h = `#/arkana/${encodeURIComponent(id)}`;
    else if (ref[0] === "i") {
      const [it, part] = id.split("|");
      miss = sm[it]?.status === "missing";
      if (api.byId()[it]) h = part ? api.partHref(it, part) : api.itemHref(it);
    } else if (ref[0] === "r") link = api.resLink(id, name);
    return { o, miss, html: link || (h ? `<a class="lk" href="${h}"${ref[0] === "m" ? ` data-modtip="${api.esc(id)}"` : ""}>${api.esc(name)}</a>` : api.esc(name)) };
  }
  const price = (api, c, cur) => (c && typeof c === "object" ? Object.entries(c).map(([k, v]) => `${api.fmt(v)} ${k || "Ansehen"}`).join(cur === "|" ? " oder " : " + ") : c == null ? "" : `${api.fmt(c)} ${cur || "Ansehen"}`);

  function page(api, tag) {
    const d = api.load("wissen-syndikate"), { esc, fmt } = api;
    if (d === false) return `<div class="empty">Syndikats-Daten konnten nicht geladen werden. Bitte neu laden.</div>`;
    if (!d) return `<div class="empty">Lade Syndikat …</div>`;
    const s = d.syn[tag], how = HOW[tag];
    if (!s) return `<div class="empty">Dieses Syndikat kenne ich nicht. <a href="#/syndikate">Alle Syndikate</a></div>`;
    api.loadMods();
    const me = api.state.profile?.aff?.find((a) => a.Tag === tag), sm = api.itemStatusMap(), at = me ? me.Title || 0 : null;
    const next = me && s.ranks.find((r) => r[0] === at + 1 && r[0] > 0);
    const own = (en) => (en ? Number(api.state.parts?.res?.[en]) || 0 : 0);
    const need = (l) => l.map(([de, n, en]) => `${fmt(n)} × ${en ? api.resLink(en, de) : esc(de)}${own(en) ? ` <span class="${own(en) >= n ? "ok" : "muted"}">(hast ${fmt(own(en))})</span>` : ""}`).join(", ");
    const hasStanding = s.ranks.some((r) => r[2]);
    const rel = Object.entries(s.ally || {}).sort((a, b) => b[1] - a[1]);
    const relName = (t) => `<a class="lk" href="${href(t)}">${esc(d.syn[t]?.de || t)}</a>`;
    const rows = s.shops.flatMap(([v, cur, l]) => l.map((o) => ({ v, cur, ...row(api, sm, o) })));
    const miss = rows.filter((r) => r.miss);
    const group = (r) => KIND[r.o[1]] || "Kosmetik und Dekoration";
    const groups = ORDER.map((g) => [g, rows.filter((r) => group(r) === g)]).filter(([, l]) => l.length);
    if (kind && !groups.some(([g]) => g === kind) && kind !== "miss") kind = "";
    const many = s.shops.length > 1;
    const WHO = { "Fisher Hai-Luk": "Fischer Hai-Luk", "Master Teasonai": "Meister Teasonai", Grandmother: "Großmutter", Father: "Vater", Daughter: "Tochter", Son: "Sohn" };
    // Lange Listen: Fehlendes zuerst, der Rest eingeklappt
    const LIMIT = 15;
    const table = (l) => {
      const all = l.slice().sort((a, b) => b.miss - a.miss || (Number(a.o[4]) || 0) - (Number(b.o[4]) || 0));
      return all.length > LIMIT + 5 && !kind ? `${rowsHtml(all.slice(0, LIMIT))}<details><summary>${all.length - LIMIT} weitere anzeigen</summary>${rowsHtml(all.slice(LIMIT))}</details>` : rowsHtml(all);
    };
    const rowsHtml = (l) => `<table class="dtab arktab"><thead><tr><th>Angebot</th><th class="num">Rang</th><th class="num">Preis</th></tr></thead><tbody>${l.map((r) => {
      const rk = r.o[4];
      return `<tr><td>${r.html}${r.o[3] > 1 && !/×/.test(r.o[0]) ? ` ×${fmt(r.o[3])}` : ""}${r.miss ? ` <span class="tag ok">fehlt dir</span>` : ""}${many || (rk && isNaN(rk)) ? `<br><small class="muted">${esc([many && (WHO[r.v] || r.v), rk && isNaN(rk) && `nach „${rk}“`].filter(Boolean).join(" · "))}</small>` : ""}</td><td class="num">${rk == null || isNaN(rk) ? "" : rk}</td><td class="num wrap">${esc(price(api, r.o[2], r.cur))}</td></tr>`;
    }).join("")}</tbody></table>`;
    const show = kind === "miss" ? [["Fehlt dir noch", miss]] : kind ? groups.filter(([g]) => g === kind) : groups.filter(([g]) => g !== "Kosmetik und Dekoration" || groups.length === 1);
    return `<header class="phead solo"><div><div class="m"><a href="#/syndikate">Alle Syndikate</a></div><h1>${esc(s.de)}</h1><div class="m">${esc(s.txt)}</div>
        ${me ? `<div class="tags"><span class="tag ok">du: ${at > 0 ? `Rang ${at}` : at < 0 ? "im Minus" : "Rang 0"}</span>${hasStanding ? `<span class="tag">${fmt(me.Standing)} Ansehen</span>` : ""}</div>` : ""}</div></header>
      <div class="mcols"><div>
        ${how ? `<h2>So steigst du auf</h2><p class="maccess"><b>Wo:</b> ${api.rich(how.w)}</p><ol class="msteps">${how.s.map((x) => `<li>${api.rich(x)}</li>`).join("")}</ol><p class="mlead">${api.rich(how.t)}</p>${how.l ? `<div class="linkrow small">${how.l.map(([h, t]) => `<a class="pill" href="#/${h}">${esc(t)}</a>`).join("")}</div>` : ""}` : ""}
        ${rel.length ? `<h2>Freunde und Feinde</h2><p>Bekommst du hier Ansehen, verändert sich auch anderes: ${rel.map(([t, v]) => `${relName(t)} <b>${v > 0 ? "+" : "−"}${Math.abs(v) * 100} %</b>`).join(", ")}. Zwei befreundete Fraktionen steigen also fast von allein zusammen.</p>` : ""}
      </div><div>
        ${s.med ? `<h2>Was bringt Ansehen?</h2><table class="dtab"><tbody>${s.med.map(([n, v]) => `<tr><td>${esc(n)}</td><td class="num">${fmt(v)}</td></tr>`).join("")}</tbody></table>` : ""}
      </div></div>
      ${next ? `<div class="mechbox"><h2>Dein nächster Rang: ${next[0]} „${esc(next[1])}“</h2><p>${[hasStanding && next[2] ? "Erst das Ansehen auf deinem Rang ganz füllen" : "", next[3] ? `${fmt(next[3])} Credits` : "", next[4].length ? need(next[4]) : ""].filter(Boolean).join(", dazu ")}.</p></div>` : ""}
      ${s.ranks.some((r) => r[0] > 0 && (r[3] || r[4].length)) ? `<details class="mechbox"${next ? "" : " open"}><summary>Alle Ränge und was sie kosten</summary><table class="dtab arktab"><thead><tr><th>Rang</th><th>Abgeben</th><th class="num">Credits</th></tr></thead><tbody>${s.ranks.filter((r) => r[0] > 0).map((r) => `<tr${at != null && r[0] <= at ? ` class="muted"` : ""}><td><b>${r[0]}</b> ${esc(r[1])}</td><td>${r[4].length ? need(r[4]) : "nichts"}</td><td class="num">${r[3] ? fmt(r[3]) : ""}</td></tr>`).join("")}</tbody></table></details>` : ""}
      <h2>Angebote</h2>
      <div class="wtools"><div class="wchips" role="group" aria-label="Art">${[["", "Ohne Kosmetik"], ...(miss.length ? [["miss", `Fehlt dir noch (${miss.length})`]] : []), ...groups.map(([g]) => [g, g])].map(([k, t]) => `<button data-synk="${esc(k)}" aria-pressed="${kind === k}">${esc(t)}</button>`).join("")}</div></div>
      ${show.map(([g, l]) => `<h3>${esc(g)} <span class="muted">${l.length}</span></h3>${table(l)}`).join("") || `<div class="empty">Keine Angebote.</div>`}
      <p class="muted mechsrc">Ränge aus den Spieldaten, Angebote aus dem <a href="https://wiki.warframe.com/w/Syndicate" target="_blank" rel="noopener">Warframe-Wiki</a>.</p>`;
  }

  window.WFHWissen.register({ path: "syndikat", title: "Syndikat", tile: false,
    page(api, arg) { lastApi = api; return page(api, arg); },
    hits(api, q) {
      const d = api.load("wissen-syndikate");
      return d ? Object.entries(d.syn).filter(([t, s]) => s.de.toLowerCase().includes(q) || t.toLowerCase().includes(q) || s.shops.some(([v]) => v.toLowerCase().includes(q))).map(([t, s]) => ({ h: href(t), t: s.de, s: "Syndikat · Ränge und Angebote" })) : [];
    } });
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-synk]");
    if (!b || !lastApi) return;
    kind = b.dataset.synk;
    lastApi.render();
  });
})();
