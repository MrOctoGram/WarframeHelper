// Railjack-Setup (#/railjack): was im Spiel zu ändern ist, worauf man zielt und wo man anfängt. Aufbau wie die Build-Anleitungen (app/guide.css).
// Texte und Zahlen von Hand nach dem WARFRAME Wiki (Stand Dezember 2026), Mods, Ränge und Intrinsics aus dem eigenen Bestand.
(function () {
  "use strict";
  if (!window.WFHWissen) return;
  const AURA = "Ironclad Matrix";
  const INTEGRATED = ["Hyperstrike", "Predator", "Section Density", "Protective Shots", "Conic Nozzle", "Cruising Speed", "Ion Burn", "Forward Artillery"];
  const BATTLE = ["Countermeasures", "Shatter Burst", "Phoenix Blaze"];
  const INNATE = ["Vazarin", "Madurai", "Naramon"]; // angeborene Polaritäten des Plexus
  const WHY = {
    "Ironclad Matrix": "Mehr Hülle, Rüstung und Schilde. Jedes Crewmitglied trägt eine Kopie deines Plexus, mit drei Leuten wirkt die Aura also vierfach.",
    "Hyperstrike": "Der größte Schadensschub für alle normalen Geschütze, auch für die deiner Kanoniere.",
    "Predator": "Mehr kritische Treffer. Gehört immer mit Bereichsverdichtung zusammen.",
    "Section Density": "Macht kritische Treffer viel stärker.",
    "Protective Shots": "Günstiger Zusatzschaden, solange deine Schilde fast voll sind.",
    "Conic Nozzle": "Der Railjack fliegt dauerhaft schneller. Du bist schneller am Ziel und wirst seltener getroffen.",
    "Cruising Speed": "Sehr viel Tempo auf den langen Wegen, wenn keine Feinde in der Nähe sind.",
    "Ion Burn": "Schneller beim Boosten. Wenn die Kapazität nicht reicht, lass diese Mod zuerst weg.",
    "Forward Artillery": "Mehr Schaden für das vordere Geschütz. Das ist deine Reserve, falls du ein Triebwerk nicht sauber triffst.",
    "Countermeasures": "Taste 1. Lenkt Raketen ab, die dich verfolgen.",
    "Shatter Burst": "Taste 2, die wichtigste Fähigkeit. Zerlegt Asteroiden für Material, trifft Jäger in Gruppen und zerstört die Schildgeneratoren von Crewschiffen.",
    "Phoenix Blaze": "Taste 3. Mehr Tempo und Geschützschaden, solange deine Energie reicht. Noch einmal drücken schaltet sie ab.",
  };
  const SVG = {
    loot: '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>',
    forge: '<path d="M4 9h12v3a5 5 0 0 1-5 5H9M7 21h9M12 17v4M16 9l4-3"/>',
    fight: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>',
    shot: '<path d="M2 12h12M14 7l7 5-7 5zM5 8h5M5 16h5"/>',
    end: '<path d="M6 21V4h11l-2 4 2 4H6"/>',
  };
  const PARTS = [
    ["photor", "Geschütz vorne: Photor", "ändern", "Für dich als Pilot. Trifft sofort, ohne Vorhalten, und schießt durch die Barriere der Corpus-Schiffe."],
    ["talyn", "Geschütz oben und unten: Talyn", "ändern", "Für deine Kanoniere. Trifft auch sofort und feuert schnell, damit verschwendet die Crew kaum Schüsse."],
  ];
  const COMPONENTS = [
    ["beschichtung", "1. Beschichtung", "Hülle und Rüstung, also wie viel dein Schiff aushält. Nimm Lavan oder Vidar, möglichst MK III. Sigma ist hier klar schwächer."],
    ["schild", "2. Schild-Matrix", "Schilde und wie schnell sie zurückkommen. Sigma MK III reicht für den Anfang."],
    ["reaktor", "3. Reaktor", "Macht deine Kampf-Mods wie Splitterstoß stärker. Auch hier reicht Sigma MK III."],
    ["triebwerk", "4. Triebwerke", "Nur Tempo. Kommt zuletzt dran."],
  ];
  const START = [
    ["CrewBattleNode502", "Zum Üben", "Leichte Grineer-Mission mit wenigen Crewschiffen und ohne Barriere. Hier in Ruhe Kuppelladungen herstellen und Triebwerke treffen."],
    ["CrewBattleNode534", "Danach", "Deutlich stärkere Gegner, aber dieselbe Aufgabe. Klappt das, passt dein Setup."],
    ["CrewBattleNode561", "Zum Spaßhaben", "Du fliegst Venas fertig ausgerüstetes Schiff mit unbegrenzten Kuppelladungen und allen Intrinsics auf Rang 10. Braucht die Quest „Jade Shadows: Constellations“."],
    ["CrewBattleNode560", "Zum Spaßhaben", "Dasselbe mit Ryokus Schiff. Auch hier musst du an deinem eigenen Railjack nichts vorbereiten."],
  ];

  function capacity(rows) {
    // Angeborene Polaritäten dorthin legen, wo sie am meisten sparen
    const cost = rows.map((x) => x.m.dr + x.r);
    for (const p of INNATE) {
      const best = rows.map((x, i) => [i, x.pol ? 0 : x.m.p === p ? cost[i] - Math.ceil(cost[i] / 2) : 0]).sort((a, b) => b[1] - a[1])[0];
      if (best?.[1] > 0) { cost[best[0]] -= best[1]; rows[best[0]].pol = p; }
    }
    rows.forEach((x, i) => { x.cost = cost[i]; });
    return cost.reduce((a, b) => a + b, 0);
  }

  function page(api) {
    const { state, esc } = api;
    if (!state.mods) { api.loadMods(); return `<div class="empty">Lade Mods …</div>`; }
    const B = window.WFHBausteine(api);
    const by = Object.fromEntries(state.mods.filter((m) => m.k === "Railjack").map((m) => [m.n, m]));
    const inv = Object.keys(state.parts?.mods || {}).length > 0;
    const sk = state.profile?.skills;
    const rank = (k) => Math.min(10, sk?.[`LPS_${k}`] || 0);
    const pts = Math.floor((sk?.LPP_SPACE || 0) / 1000);

    const row = (n) => { const m = by[n]; if (!m) return null; const have = api.modCount(m.id) > 0; return { m, have, r: inv && have ? Math.max(0, api.modTop(m.id)) : m.max }; };
    const mods = INTEGRATED.map(row).filter(Boolean), battle = BATTLE.map(row).filter(Boolean), aura = row(AURA);
    const used = capacity(mods), cap = 60 + (aura ? Math.abs(aura.m.dr) + aura.r : 0);
    const all = [aura, ...mods, ...battle].filter(Boolean), have = all.filter((x) => x.have).length;

    const link = (m) => `<a href="${api.modHref(m.id)}" data-modtip="${esc(m.id)}">${esc(m.de)}</a>`;
    const slot = (x, label = "") => `<a class="bslot full${label === "Aura" ? " special bs-aura" : ""}${inv && !x.have ? " miss" : ""}" href="${api.modHref(x.m.id)}" data-tipmod="${esc(x.m.id)}" aria-label="${esc(`${label ? `${label}: ` : ""}${x.m.de}, Rang ${x.r} von ${x.m.max}`)}">
        ${label ? `<span class="bslot-k">${esc(label)}</span>` : ""}${api.modSlotCardHtml(x.m, x.r, label === "Aura" ? `+${Math.abs(x.m.dr) + x.r}` : x.cost ?? "", x.pol ? "match" : "")}
        ${!inv ? "" : !x.have ? `<span class="bstate miss">fehlt</span>` : x.r < x.m.max ? `<span class="bstate">nicht max.</span>` : ""}</a>`;

    const tag = (t) => `<span class="tag ${t === "ändern" ? "missing" : t === "bleibt" || t === "erledigt" ? "ok" : ""}">${t}</span>`;
    const gun = rank("GUNNERY"), eng = rank("ENGINEERING"), com = rank("COMMAND");
    const TODO = [
      ["mods", "Mods im Plexus", "ändern", "8 Mods, 1 Aura und 3 Kampf-Mods einsetzen", "Plexus, vorne im Orbiter"],
      ["guns", "Geschütze", "ändern", "Photor für dich, Talyn für die Crew", "Trockendock im Dojo"],
      ["parts", "Schiffsteile", "prüfen", "Vor allem die Beschichtung", "Trockendock im Dojo"],
      ["crew", "Crew", "prüfen", "2 Kanoniere und 1 Techniker", "Anheuern bei Ticker in Fortuna"],
      ["intr", "Intrinsics", !sk ? "prüfen" : gun >= 7 ? "erledigt" : "ändern", "Kampfmanöver auf Rang 7", "Esc-Menü, Railjack, Intrinsics"],
      [null, "Warframe und Waffen", "bleibt", "Hier änderst du nichts. Nimm einfach mit, was du gern spielst.", ""],
    ];
    const todo = `<section class="bg-box"><h2>Das änderst du</h2><ul class="rj-todo">${TODO.map(([id, t, s, d, w]) =>
      `<li>${id ? `<button type="button" data-rjto="rj-${id}">` : "<div>"}<span class="rj-th"><b>${t}</b>${tag(s)}</span><span>${d}</span>${w ? `<small>${w}</small>` : ""}${id ? "</button>" : "</div>"}</li>`).join("")}</ul></section>`;

    const hero = `<section class="bg-hero weapon rj-hero"><div class="bg-frame" aria-hidden="true"><img src="app/rj/schiff.webp" alt=""></div>
      <div class="bg-info"><h1>Railjack allein spielen</h1>
        <p class="bg-lead">Crewschiffe von außen zerstören, statt in jedes einzeln einzusteigen. Der Trick sind Kuppelladungen, die du während der Mission selbst herstellst.</p>
        <div class="tags"><span class="tag ok">Solo mit Crew</span><span class="tag ok">Grineer und Corpus</span></div>
        <dl class="bg-facts">${inv ? `<div><dt>Deine Mods</dt><dd>${have} von ${all.length} da</dd></div>` : ""}<div><dt>Kuppelladungen herstellen</dt><dd>${!sk ? "ab Technik 4" : eng >= 4 ? `kannst du schon (Technik ${eng})` : `ab Technik 4, du hast ${eng}`}</dd></div></dl>
      </div></section>`;

    const plexus = `<section class="bg-box" id="rj-mods"><h2>1. Mods im Plexus</h2>
      <p class="m">Der Plexus ist der Mod-Platz des Railjacks, getrennt von deinem Warframe. Tipp auf eine Karte für Fundorte.</p>
      <div class="bcap${used > cap ? " over" : ""}"><div class="bcap-t"><span>Kapazität${inv ? " mit deinen Rängen" : ""}</span><b>${used} / ${cap}</b></div><div class="bar"><i style="width:${Math.min(100, Math.round((used / cap) * 100))}%"></i></div></div>
      <p class="m">${used > cap ? "Das passt so nicht ganz. Lass Ionenbrand weg oder bau eine Forma ein." : "Das passt ohne Forma."} Gerechnet mit Plexus auf Rang 30. Mods mit grüner Zahl gehören auf den Platz mit demselben Symbol, dort kosten sie nur die Hälfte.${inv ? " Eingebaute Forma sieht der Helper nicht." : ""}</p>
      <div class="arsenal">${aura ? `<div class="bgrid top">${slot(aura, "Aura")}</div>` : ""}<div class="bgrid">${mods.map((x) => slot(x)).join("")}</div>
        <h3 class="rj-sub">Kampf-Mods (eigener Reiter, kosten keine Kapazität)</h3><div class="bgrid rj-battle">${battle.map((x, i) => slot(x, `Taste ${i + 1}`)).join("")}</div></div></section>`;

    const item = ([img, t, a, b]) => `<li><span class="rj-img"><img src="app/rj/${img}.webp" alt="" loading="lazy"></span><div><b>${esc(t)}</b>${b ? ` ${tag(a)}` : ""}<p>${esc(b || a)}</p></div></li>`;
    const guns = `<section class="bg-box" id="rj-guns"><h2>2. Geschütze</h2><ul class="rj-list">${PARTS.map(item).join("")}</ul>
      <p class="m">Nimm immer die höchste MK-Stufe, die du hast. Fehlen dir die Geschütze, baust du sie im Trockendock deines Clans, sobald sie dort erforscht sind. Das vordere Geschütz für die Crewschiffe ist fest eingebaut, dafür musst du nichts ausrüsten.</p></section>`;
    const parts = `<section class="bg-box" id="rj-parts"><h2>3. Schiffsteile</h2><p class="m">Nach Wichtigkeit sortiert. Was du eingebaut hast, steht leider nicht im Profil, schau also kurz selbst nach.</p>
      <ul class="rj-list">${COMPONENTS.map(item).join("")}</ul></section>`;
    const crew = `<section class="bg-box" id="rj-crew"><h2>4. Crew</h2>${B.reqs([
      [sk ? com >= 5 : null, `Drei Plätze ab Kommando 5${sk ? ` (du hast ${com})` : ""}`],
      [null, "**2 Kanoniere:** schießen Jäger ab. Achte beim Anheuern auf viele Punkte bei den Geschützen."],
      [null, "**1 Techniker:** löscht Feuer und repariert. Achte auf viele Punkte bei der Reparatur."]])}
      <p class="m">Du fliegst selbst. Die Rollen verteilst du im Trockendock, während der Mission geht es über die Taktik-Karte (Taste L).</p></section>`;
    const INTR = [["GUNNERY", "Kampfmanöver", 7, "Überhitzte Geschütze sind doppelt so schnell wieder bereit"], ["ENGINEERING", "Technik", 4, "Kuppelladungen herstellen"], ["TACTICAL", "Taktiken", 4, "Schnellreise im Schiff und Rückkehr per Omni"], ["PILOTING", "Steuerung", 5, "Beute aus großer Entfernung einsammeln"], ["COMMAND", "Kommando", 5, "Drei Crewmitglieder"]];
    const intr = `<section class="bg-box" id="rj-intr"><h2>5. Intrinsics</h2>${B.table(["Bereich", "Ziel", "Du hast", "Wofür"], INTR.map(([k, n, need, w]) => [n, `Rang ${need}`, sk ? `${rank(k)}${rank(k) >= need ? " ✓" : ""}` : "?", w]))}
      ${sk && gun === 6 ? `<p class="m">${pts >= 64 ? `Du hast ${pts} Punkte frei. Kampfmanöver 7 kostet 64, das geht also sofort.` : `Kampfmanöver 7 kostet 64 Punkte, du hast ${pts}.`}</p>` : ""}<p class="m"><a class="lk" href="#/fokus">Alle Ränge und Punkte ansehen</a></p></section>`;

    const STEPS = [
      ["loot", "Material sammeln", "Zu Beginn Splitterstoß (Taste 2) in die Asteroiden schießen und die Reste einsammeln. Du brauchst Titanium und Ticorplatten."],
      ["forge", "Kuppelladungen herstellen", "Ganz hinten im Schiff stehen vier Werkstätten. Jede stellt eine Ladung her: 30 Ticorplatten und 20 Titanium. Das füllt den Vorrat komplett auf und erhöht das Maximum um 1. Alle vier nacheinander ergeben 6 Schuss statt 2."],
      ["fight", "Jäger abschießen", "Du mit dem Photor vom Pilotensitz, deine Kanoniere oben und unten. Von Crewschiffen erst einmal Abstand halten."],
      ["shot", "Crewschiffe zerstören", "Heranfliegen, vom Pilotensitz aufstehen und direkt dahinter an das vordere Geschütz. 4 Sekunden laden und auf ein seitliches Triebwerk schießen. Spätestens 3 Sekunden danach löst der Schuss von selbst aus."],
      ["end", "Zähler voll machen", "Unter der Minikarte steht, wie viele Jäger und Crewschiffe noch fehlen. Danach kommt oft noch eine Station dazu, die du betreten musst."],
    ];
    const steps = `<section class="bg-box"><h2>So läuft die Mission</h2><ol class="bg-steps">${STEPS.map(([i, t, d]) => `<li><span class="bg-si"><svg viewBox="0 0 24 24" aria-hidden="true">${SVG[i]}</svg></span><div><b>${t}</b><p>${d}</p></div></li>`).join("")}</ol>
      <figure class="rj-forge"><img src="app/rj/werkstatt.webp" alt="Eine der Werkstätten hinten im Railjack" loading="lazy" width="960" height="540"><figcaption>So sehen die Werkstätten aus. Mit der Taktik-Karte (Taste L) springst du direkt dorthin und zurück zur Brücke.</figcaption></figure></section>`;

    const ship = (img, name, x, y, note) => `<figure><div class="rj-ship"><img src="app/rj/${img}.webp" alt="${name} mit markiertem seitlichem Triebwerk" loading="lazy" width="256" height="256"><i style="left:${x}%;top:${y}%"></i></div><figcaption><b>${name}</b>${note}</figcaption></figure>`;
    const aim = `<section class="bg-box" id="rj-aim"><h2>Worauf du zielst</h2><div class="rj-ships">${ship("grineer", "Grineer-Crewschiff", 77, 57, "Die runden Kapseln links und rechts am Rumpf")}${ship("corpus", "Corpus-Crewschiff", 72, 65, "Die Ausleger mit den Leuchtstreifen links und rechts")}</div>
      <ul class="wlist"><li><b>Ein Treffer am Triebwerk reicht meistens</b>, egal wie hoch das Level ist.</li>
        <li><b>Das Triebwerk muss noch laufen.</b> Schieß es vorher nicht mit normalen Geschützen kaputt, sonst macht der große Schuss viel weniger Schaden.</li>
        <li><b>Brennt es an Bord, erst löschen.</b> Sonst dauert das Laden doppelt so lange.</li></ul>
      <h3>Wenn der Schuss abprallt</h3>${B.table(["Was du siehst", "Wo", "Was hilft"], [
        ["Barriere, die sich vor das Schiff dreht", "Corpus ab Neptun Proxima", "Mit dem Photor durch die Barriere auf die Drohne dahinter schießen"],
        ["Schild um das ganze Schiff", "Corpus ab Pluto, Grineer im Veil", "Splitterstoß zerstört die drei Schildgeneratoren"],
        ["Heilblase", "Grineer im Veil", "Mit normalen Geschützen oder Splitterstoß kleinschießen"]])}</section>`;

    const why = `<section class="bg-box"><h2>Warum diese Mods</h2><ul class="bg-why">${all.map((x) => `<li class="r-${(x.m.r || "common").toLowerCase()}">${api.imgHtml(x.m, "bg-wi")}<div><b>${link(x.m)}</b>${inv && !x.have ? ` <span class="tag missing">fehlt dir</span>` : ""}<p>${esc(WHY[x.m.n])}</p></div></li>`).join("")}</ul>
      ${by["Artillery Cheap Shot"] ? `<p class="m rj-later">Für später: ${link(by["Artillery Cheap Shot"])} gibt auf vollem Rang 60 % Chance, keine Kuppelladung zu verbrauchen. ${api.modCount(by["Artillery Cheap Shot"].id) ? "Du hast sie schon, tausch sie gegen Ionenbrand." : "Sie ist sehr selten, farm sie nicht gezielt. Findest du sie, tausch sie gegen Ionenbrand."}</p>` : ""}</section>`;

    const nodes = state.missions?.nodes || {};
    const start = `<section class="bg-box"><h2>Womit du anfängst</h2><div class="wcards">${START.filter(([k]) => nodes[k]).map(([k, t, d]) => `<a class="wcard" href="${api.missionHref(k)}"><span class="m">${t}</span><h3>${esc(nodes[k].n)}</h3><span>${d}</span></a>`).join("")}</div></section>`;

    return `<div class="bguide rjack">${hero}${todo}<div class="pgrid"><div class="pcol">${plexus}${guns}${parts}${crew}</div><div class="pcol">${steps}${aim}${intr}</div></div>${why}${start}
      ${B.sources(["Railjack/Gameplay", "Tunguska Cannon", "Gokstad Crewship", "Crewship", "Plexus", "Railjack Progression Guide", "Uranus Proxima"])}</div>`;
  }

  document.addEventListener("click", (e) => {
    const b = e.target.closest?.("[data-rjto]");
    if (b) document.getElementById(b.dataset.rjto)?.scrollIntoView({ behavior: document.documentElement.classList.contains("calm") ? "auto" : "smooth", block: "start" });
  });

  window.WFHWissen.register({ path: "railjack", group: "Ausrüstung", title: "Railjack-Setup", sub: "Mods, Geschütze, Crew und worauf du zielst",
    keys: "railjack build setup plexus crew crewschiff kuppelladung dome charge artillerie vorderes geschütz photor talyn trockendock empyrean proxima werkstatt",
    icon: '<path d="M3 13l7-3 2-6 2 6 7 3-7 2-2 5-2-5z"/>', page });
})();
