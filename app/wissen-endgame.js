// Endgame (#/endgame, #/endgame/stahlpfad …): was sich pro Woche lohnt, Ablauf, Belohnung und passende Ausrüstung.
(function () {
  "use strict";
  if (!window.WFHWissen) return;
  const W = window.WFHWochen;
  const TAGS = [["", "Überblick"], ["stahlpfad", "Stahlpfad"], ["archon", "Archon-Jagd"], ["netzellen", "Netrazellen"], ["archimedea", "Archimedea"]];

  function page(api, arg) {
    const d = api.load("wissen-endgame");
    if (!d) return `<div class="empty">Lade …</div>`;
    const B = window.WFHBausteine(api), { esc } = api;
    const cur = TAGS.some(([k]) => k === arg) ? arg || "" : "";
    const wk = W.week(), t = W.teshin(), a = W.archon();
    const cavia = B.rankOf("EntratiLabSyndicate")?.Title || 0, hex = B.rankOf("HexSyndicate")?.Title || 0, known = !!api.state.profile?.aff;
    // Vorschlag aus der eigenen Build-Sammlung, passend zur Schwäche der Gegner
    const load = (f, type) => { if (!window.WFHBuilds?.loadoutHtml) return ""; api.loadMods?.(); return WFHBuilds.loadoutHtml(f, type || ""); };
    const F = api.factions || {};

    const overview = () => {
      const card = (k, name, big, text, now) => `<a class="wcard${now ? " now" : ""}" href="#/endgame/${k}"><h3>${esc(name)}</h3><span class="big">${esc(big)}</span><span>${esc(text)}</span></a>`;
      const next = [];
      if (known && cavia < 5) next.push(`Bei den Cavia bist du auf Rang ${cavia}. Mit Rang 5 öffnet sich die Tiefenarchimedea. Jede Netrazelle bringt 5.000 Ansehen, das sind 25.000 pro Woche.`);
      if (known && hex < 5) next.push(`Bei The Hex bist du auf Rang ${hex}. Mit Rang 5 öffnet sich die temporale Archimedea. Wie du dort aufsteigst, steht unter [Höllvania](#/welten/hoellvania).`);
      return `<h2>Diese Woche</h2><div class="m sub">Alles hier wechselt am Montag um 0 Uhr UTC (${B.left(wk.to)}).</div>
        <div class="wcards">
          ${card("archon", "Archon-Jagd", a.n, `${a.planet}. Sicher eine ${a.shard} Archon Scherbe.`, true)}
          ${card("netzellen", "Netrazellen", "5 Suchimpulse", "Jede bringt eine Entrati Latorne und mit Glück eine Archon Scherbe.")}
          ${card("archimedea", "Archimedea", known && cavia < 5 && hex < 5 ? "noch gesperrt" : "2 Suchimpulse", "Die schwersten Missionen im Spiel, dafür die meisten Scherben und legendäre Arkanas.")}
          ${card("stahlpfad", "Stahlpfad: Teshin", t.n, `Für ${t.cost} Stahlessenz. Nächste Woche: ${t.next.n}.`)}
        </div>
        ${next.length ? `<h2>Dein nächster Schritt</h2>${B.blocks([{ list: next }])}` : ""}
        ${B.blocks([{ h: "Reihenfolge für Einsteiger" }, { steps: [
          ["Stahlpfad-Vorstöße", "Kurze Missionen mit fester Belohnung. Damit merkst du schnell, ob deine Ausrüstung reicht."],
          ["Archon-Jagd", "Drei Missionen, eine sichere Scherbe. In der Gruppe gut machbar."],
          ["Netrazellen", "Fünfmal pro Woche, je eine kurze Mission. Bringt nebenbei Ansehen bei den Cavia."],
          ["Archimedea", "Erst, wenn die anderen drei locker klappen. Hier zählt, wie viele Waffen und Warframes du gut ausgebaut hast."],
        ] }, { note: "Erledigtes hakst du unter [Heute](#/heute) ab." }])}`;
    };

    const stahl = () => `<div class="wcards"><div class="wcard now"><h3>Diese Woche bei Teshin</h3><span class="big">${esc(t.n)}</span><span class="m">${t.cost} Stahlessenz, ${B.left(t.to)}</span></div></div>
      ${B.blocks(d.stahlpfad.blocks)}
      <h2>Teshins Wochenangebot</h2>${B.table(["Ab", "Artikel", "Stahlessenz"], W.teshinPlan().map((x) => [B.date(x.from), x.n, String(x.cost)]))}
      ${B.sources(d.stahlpfad.sources)}`;

    const archon = () => {
      return `<div class="wcards"><div class="wcard now"><h3>Diese Woche</h3><span class="big">${esc(a.n)}</span><span class="m">${esc(a.planet)}, ${B.left(a.to)}</span><span>${B.tx(`Sicher: ${a.shard} Archon Scherbe`)}</span><span class="m">Missionen dieser Woche: <a href="#/heute">Heute</a></span></div></div>
        ${B.reqs([[null, "Quest „Schleierschnitter“"]])}${B.blocks(d.archon.blocks)}${load(F.FC_SENTIENT)}${B.sources(d.archon.sources)}`;
    };
    const netz = () => `${B.reqs([[null, "Quest „Flüstern in den Wänden“"]])}${B.blocks(d.netzellen.blocks)}${load(F.FC_MITW)}${B.sources(d.netzellen.sources)}`;
    const archi = () => `${B.reqs([[known ? cavia >= 5 : null, `Tief: Cavia Rang 5${known ? ` (du: Rang ${cavia})` : ""}`], [known ? hex >= 5 : null, `Temporal: The Hex Rang 5${known ? ` (du: Rang ${hex})` : ""}`]])}
      ${B.blocks(d.archimedea.blocks)}${load(F.FC_MITW)}${B.sources(d.archimedea.sources)}`;

    const body = { "": overview, stahlpfad: stahl, archon, netzellen: netz, archimedea: archi }[cur];
    return B.head("Spielmechanik", "Endgame", "Was sich jede Woche lohnt, wie es abläuft und was du dafür mitnimmst.") + B.tabs("endgame", TAGS, cur) + body();
  }

  window.WFHWissen.register({ path: "endgame", group: "Spielmechanik", title: "Endgame", sub: "Stahlpfad, Archon-Jagd, Netrazellen, Archimedea",
    keys: "steel path stahlessenz teshin akolyth archon hunt scherbe shard netracell tagfer deep temporal elite raunen wöchentlich", icon: '<path d="M12 2.5l8 4.5v10l-8 4.5-8-4.5V7z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>', page });
})();
