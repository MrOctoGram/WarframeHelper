/* Themenseiten Fische (#/fische), Bergbau (#/bergbau) und Tiere (#/tiere) der offenen Welten.
 *
 * Daten: data/wissen-natur.json (Namen, Bilder, Ansehen, Teile, Orte), gebaut von scripts/wissen_sammeln.py.
 * Texte und Tipps von Hand, Quelle: Warframe-Wiki (Fishing, Mining, Conservation), Stand 24.12.2026.
 * Was gerade geht, kommt aus den Tageszeiten in app/cycles.js. */
(function () {
  "use strict";
  // Gebiete: Name, Zyklus in state.world.cycles, Händler, Syndikat
  const REG = {
    poe: { n: "Ebenen von Eidolon", p: "Erde", cyc: "cetus", fish: "Fischer Hai-Luk in Cetus", gem: "Old Man Suumbaat in Cetus", ani: "Meister Teasonai in Cetus", syn: "CetusSyndicate", sn: "Ostron" },
    vallis: { n: "Orbis-Tal", p: "Venus", cyc: "vallis", fish: "The Business in Fortuna", gem: "Smokefinger in Fortuna", ani: "The Business in Fortuna", syn: "SolarisSyndicate", sn: "Solaris United" },
    deimos: { n: "Cambion-Drift", p: "Deimos", cyc: "cambion", fish: "Tochter im Necralisk", gem: "Otak im Necralisk", ani: "Sohn im Necralisk", syn: "EntratiSyndicate", sn: "Entrati" },
  };
  const ORT = { see: "Großer See", teich: "Teiche", meer: "Meeresküste", hoehle: "Höhlen", oben: "An der Oberfläche" };
  const WO = {
    poe: { see: "Gara Toht, der große See gleich nördlich von Cetus", teich: "Kleine Gewässer überall auf der Karte", meer: "Küste ganz links und ganz rechts vom Tor" },
    vallis: { see: "Der große Kühlmittel-See westlich von Fortuna", teich: "Kleine Becken überall auf der Karte", hoehle: "Höhlen mit Kühlmittel, zum Beispiel nordwestlich vom Aufzug" },
    deimos: { oben: "Im Exocrine und in der Luft", hoehle: "In den Höhlen. Hier kommen auch die Fische des anderen Wurms vor" },
  };
  const PHASE = { d: ["day", "nur tagsüber"], n: ["night", "nur nachts"], w: ["warm", "nur bei Wärme"], c: ["cold", "nur bei Kälte"], f: ["fass", "nur bei Fass"], v: ["vome", "nur bei Vome"] };
  const SEL = ["", "häufig", "ungewöhnlich", "selten", "besonders"];
  const RCLS = ["", "common", "uncommon", "rare", "legendary"];
  // Beste Harpune auf den Ebenen (nur ein Treffer nötig, am meisten Schaden)
  const SPEAR = { Lanzo: ["Charc Eel", "Cuthol", "Goopolla", "Murkray", "Sharrac", "Yogwun"], Peram: ["Glappid", "Khut-Khut", "Mawfish", "Mortus Lungfish", "Norg"], Tulok: ["Tralok"] };
  let reg = "poe", lastApi = null;

  const load = (api) => api.load("wissen-natur");
  const phase = (api, r) => window.WFHCycles?.now(REG[r].cyc, api.state.world?.cycles?.[REG[r].cyc]) || null;
  const opened = (z, now) => z.length > 1 || !now || PHASE[z][0] === now.p[0];
  const chips = () => `<div class="wchips" role="group" aria-label="Gebiet">${Object.entries(REG).map(([k, r]) => `<button data-natreg="${k}" aria-pressed="${reg === k}">${r.n}</button>`).join("")}</div>`;
  const nowNote = (api) => {
    const x = phase(api, reg);
    return x && !x.stale ? `<p class="maccess"><b>Gerade:</b> ${api.esc(x.p[1])}, noch ${window.WFHCycles.fmtLeft(x.left)}. Danach ${api.esc(x.next[1])}.</p>` : "";
  };
  const state = (api, d, what) => (d === false ? `<div class="empty">Daten konnten nicht geladen werden. Bitte neu laden.</div>` : d ? "" : `<div class="empty">Lade ${what} …</div>`);
  const head = (h, sub) => `<header class="phead solo"><div><h1>${h}</h1><div class="m">${sub}</div></div></header>`;
  const src = (w) => `<p class="muted mechsrc">Ansehen und Teile aus den Spieldaten, Orte und Zeiten aus dem <a href="https://wiki.warframe.com/w/${w}" target="_blank" rel="noopener">Warframe-Wiki</a>.</p>`;
  const li = (l) => `<ul class="mtips">${l.map((x) => `<li>${x}</li>`).join("")}</ul>`;
  const steps = (l) => `<ol class="msteps">${l.map((x) => `<li>${x}</li>`).join("")}</ol>`;
  const card = (api, r, img, name, tags, body) => `<div class="arkc natc r-${RCLS[r]}"><span class="arkimg">${api.imgHtml({ img })}</span><span class="arkb"><b>${api.esc(name)}</b>${tags.length ? `<span class="tags">${tags.join("")}</span>` : ""}${body}</span></div>`;
  const tag = (t, ok) => `<span class="tag${ok ? " ok" : ""}">${t}</span>`;

  // ---------- Fische ----------
  const FISH = {
    poe: { tip: "Am meisten Ansehen bringen Norg, Cuthol und Glappid. Alle drei gibt es nur nachts und nur mit dem passenden Köder an einer Stelle mit Blasen. Murk Rochen gehen zu jeder Zeit.",
      gear: "Jede der drei Harpunen kostet 500 Ansehen. Lanzo passt für glatte, Peram für schuppige und Tulok für gepanzerte Fische. Die passende steht bei jedem Fisch dabei. Hast du nur eine, brauchst du bei manchen Fischen zwei Treffer." },
    vallis: { tip: "Am meisten Ansehen bringen Synathid und Charamote in den Höhlen, und zwar bei jedem Wetter. In den Teichen lohnt sich Tromyzon bei Kälte.",
      gear: "Nimm die Schock-Harpune von The Business. Harpunen aus Cetus beschädigen die Servofische, dann gibt es weniger Ansehen und Teile. Nach dem Treffer drückst du im roten Feld der Anzeige, sonst entkommt der Fisch." },
    deimos: { tip: "Hier gibt es kein Ansehen für ganze Fische. Zerlege sie bei der Tochter und tausche die Teile gegen Andenken, je Aufgabe 1 bis 5 Stück. Jedes Andenken der Tochter ist bei Großmutter 500 Ansehen wert.",
      gear: "Mit den Harpunen Spari und Ebisu triffst du auch durch das zähe Exocrine. Andere Harpunen treffen nur Fische in der Luft." },
  };
  function fishPage(api) {
    const d = load(api), { esc, fmt } = api;
    if (!d) return head("Fische", "") + state(api, d, "Fische");
    const now = phase(api, reg), live = now && !now.stale ? now : null;
    const l = d.fish.filter((f) => f[3] === reg), orte = [...new Set(l.map((f) => f[4]))];
    const row = (f) => {
      const [en, de, img, , , z, r, bait, st, parts] = f, spear = Object.keys(SPEAR).find((k) => SPEAR[k].includes(en)), ok = live && opened(z, live);
      const own = parts[parts.length > 2 && reg === "poe" ? parts.length - 1 : reg === "vallis" ? 1 : 0];
      const rest = parts.filter((p) => p !== own);
      return card(api, r, img, de, [tag(SEL[r]), z.length > 1 ? tag("immer", ok) : tag(ok ? "jetzt da" : PHASE[z][1], ok), ...(st ? [tag(`${fmt(st[0])} bis ${fmt(st[2])} Ansehen`)] : [])],
        `<small>${bait ? `Köder: ${esc(bait.replace(/^Köder: /, ""))}` : "Kein Köder nötig"}${spear ? ` · Harpune: ${spear}` : ""}</small>
         <small>Zerlegt: ${api.resLink(own[0], own[1])}${own[3] > 1 ? ` (bis ${own[3]})` : ""}${rest.length ? `, ${rest.map((p) => `${api.resLink(p[0], p[1])} ${p[2] === p[3] ? p[2] : `${p[2]} bis ${p[3]}`}`).join(", ")}` : ""}</small>`);
    };
    const rank = (f) => (live && !opened(f[5], live) ? 1 : 0);
    return head("Fische", "Welcher Fisch wo und wann beißt, was er bringt und welchen Köder er braucht.") + `<div class="wtools">${chips()}</div>${nowNote(api)}
      <div class="mcols"><div><h2>Was lohnt sich?</h2><p class="mlead">${FISH[reg].tip}</p></div><div><h2>Ausrüstung</h2><p>${FISH[reg].gear}</p><p>Harpunen, Köder und Farbe gibt es bei ${REG[reg].fish}.</p></div></div>
      ${orte.map((o) => `<h2>${ORT[o]}</h2><p class="muted">${WO[reg][o]}.</p><div class="arkgrid">${l.filter((f) => f[4] === o).sort((a, b) => rank(a) - rank(b) || b[6] - a[6]).map(row).join("")}</div>`).join("")}
      <details class="mechbox"><summary>So funktioniert Angeln</summary>${steps(["Harpune ins Ausrüstungsrad legen und am Wasser auswählen. Erst dann erscheinen Fische.",
        "Zielen und auf Plätschern und Blasen achten. Ein Stück vor den Fisch werfen, denn die Harpune fliegt langsam.", "Für seltene Fische eine Stelle mit Blasen oder schillerndem Glanz suchen und den Köder in die Nähe werfen. Er wirkt etwa 3 Minuten, mehrere Köder bringen nichts.",
        `Fische bei ${REG[reg].fish} abgeben oder dort in Teile zerlegen.`])}
        ${li(["Nicht ins Wasser laufen, das verscheucht die Fische.", "Leuchtende Farbe lässt alle Fische in der Nähe hell aufleuchten. Gerade nachts ist das eine große Hilfe.", "Beim Angeln kannst du keine Fähigkeiten nutzen. Räum vorher die Gegner in der Nähe weg.", "Köder gelten für das ganze Team."])}</details>
      <details class="mechbox"><summary>Und in Duviri?</summary><p>Dort steuerst du an den Transferenz-Feldern am Wasser für kurze Zeit den Goldschlund und frisst Fische. Ab 10 Fischen gibt es Ressourcen, bei 15 mehr davon und beim ersten Mal je Durchlauf einen Fisch fürs Aquarium. Einmal je Besuch bekommst du 3 Drifter-Erfahrungen und ein Dekret.</p></details>${src("Fishing")}`;
  }

  // ---------- Bergbau ----------
  const GEMTIP = {
    poe: { where: ["Die Bucht westlich von Cetus neben der Grineer-Basis 2 („Er-Phryah's Vigil“): die meisten Adern auf der Karte.", "Die Höhle an den „Twin Horns“ liegt nah am Tor. Du bist schnell wieder drin, findest dort aber selten die wertvollen Sorten."],
      tip: "Edelsteine gibst du direkt gegen Ansehen ab. Nyth und Sentirum brauchst du zusätzlich für Rang 5 bei den Ostron, also je einen zurücklegen." },
    vallis: { where: ["Rund um den See am „Temple of Profit“: weit weg vom Tor, daher die besten Chancen auf Amarast und Hesperon.", "Deck 12: sehr viele Adern und keine Gegner. Geh tief hinein und wieder zurück, dann sind die ersten Adern wieder da. Seltenes gibt es hier kaum."],
      tip: "Bergbau bringt hier mit am meisten Ansehen: Thyst und Zodian geben je 1.000, Amarast 500." },
    deimos: { where: ["Die beiden Höhlen links und rechts vom „Catabolic Gutter“ haben viele Adern. Die nördliche liegt nah am Necralisk."],
      tip: "Edelsteine und Erze tauschst du bei Otak gegen Andenken, je Aufgabe 1 bis 5 Stück. Jedes ist bei Großmutter 500 Ansehen wert." },
  };
  function gemPage(api) {
    const d = load(api), { esc, fmt } = api;
    if (!d) return head("Bergbau", "") + state(api, d, "Mineralien");
    const l = d.gems.filter((g) => g[3] === reg);
    const row = ([, de, img, , , r, st, cen, cde]) => card(api, r, img, de, [tag(SEL[r]), ...(st ? [tag(`${fmt(st)} Ansehen`)] : [])], `<small>Wird zu ${api.resLink(cen, cde)}</small>`);
    const t = GEMTIP[reg];
    return head("Bergbau", "Welche Erze und Edelsteine es gibt, wo die meisten Adern sind und wie du sie sauber herausschneidest.") + `<div class="wtools">${chips()}</div>
      <div class="mcols"><div><h2>Beste Stellen</h2>${li(t.where)}<p class="mlead">${t.tip}</p></div>
        <div><h2>Der richtige Bohrer</h2><p>Nimm den <b>Sonnenpunkt Plasmabohrer</b> von Smokefinger in Fortuna (2.500 Ansehen, ab Rang 0). Er ist der beste in allen drei Gebieten: 20 % Chance auf besondere Edelsteine und ein Radar auf der Karte. Der einfache Nosam-Schneider aus Cetus findet die besonderen Sorten nie.</p></div></div>
      <h2>Edelsteine <span class="muted">${reg === "deimos" ? "türkise" : "blaue"} Adern</span></h2><div class="arkgrid">${l.filter((g) => g[4] === "gem").map(row).join("")}</div>
      <h2>Erze <span class="muted">${reg === "deimos" ? "gelbe" : "rote"} Adern</span></h2><p class="muted">Erze gibt es nur für die Schmiede, ${reg === "deimos" ? "Otak nimmt sie aber auch" : "nicht gegen Ansehen"}.</p><div class="arkgrid">${l.filter((g) => g[4] === "ore").map(row).join("")}</div>
      <details class="mechbox" open><summary>So funktioniert Bergbau</summary>${steps(["Bohrer aus dem Ausrüstungsrad wählen. Er tickt schneller, je näher eine Ader ist.", "Auf die Ader zielen, bis blaue Punkte erscheinen.", "Auf einen Punkt halten und die Feuertaste gedrückt lassen. Loslassen, wenn der Lichtring die Mitte der weißen Klammer erreicht.", "Manchmal gibt es eine zweite, kleine Klammer. Triffst du die, bekommst du einen Edelstein extra."])}
        ${li(["70 % der Adern sind Erz, 30 % Edelstein. Ein Booster für Ressourcen-Chance oder der Stählerne Pfad macht mehr Adern zu Edelsteinen. Wer Erz braucht, lässt beides aus.", "Je weiter weg vom Tor, desto häufiger sind ungewöhnliche und seltene Sorten. Auf Deimos gilt das nicht für die Mindestmenge.",
          "Du suchst nur die besonderen Edelsteine? Dann musst du nicht sauber treffen: Solche Adern geben immer genau einen.", "Ein Nahkampfschlag schließt die Belohnungsanzeige sofort. So bist du schneller an der nächsten Ader.", "Ein Ressourcen-Booster verdoppelt alles, was du herausholst."])}</details>${src("Mining")}`;
  }

  // ---------- Tiere ----------
  const ANI = {
    Kuaka: "Kommen immer zu dritt.", Condroc: "Fliegen. Am Rufpunkt landen sie, dann erst schießen.", Mergoo: "Fliegen. Am Rufpunkt landen sie, dann erst schießen.", Vasca: "Nur nachts. Unterwegs zu dritt, am Rufpunkt kommt nur einer.",
    Pobber: "Kommen immer zu dritt.", Virmink: "", Sawgaw: "Fliegen und sitzen gern oben auf den großen Pilzen.", Bolarola: "Gepanzert. Triff den Bauch, wenn sie sich aufrichten. Bei Gefahr rollen sie sich ein.",
    Horrasque: "Graben sich ein und schauen nur kurz heraus. Die Spur ist giftig.", Stover: "Leben in Höhlen und greifen an. Zwei Treffer nötig.", Kubrodon: "Riechen dich früh und rammen dich. Zwei Treffer nötig.",
    Cryptilex: "", Undazoa: "Kommen durch das Exocrine zum Rufpunkt.", Avichaea: "", Vulpaphyla: "Geschwächte Tiere kannst du als Begleiter mitnehmen.", Predasite: "Geschwächte Tiere kannst du als Begleiter mitnehmen.",
    Velocipod: "Leben im Sumpf in der Mitte der Karte. Du kannst auch auf ihnen reiten.", Nexifera: "Lassen sich nicht rufen. Sie hängen an der Decke großer Höhlen am „Catabolic Gutter“ und sind von unten gepanzert.",
  };
  const ANITIP = {
    poe: "Am meisten Ansehen bringt Mergoo: 600 bis 1.800 je Tier. Mit dem Archwing über die Karte zu fliegen und unterwegs auf Dreiergruppen zu schießen geht oft schneller als jede Spur einzeln.",
    vallis: "Am meisten Ansehen bringen Kubrodon (1.000 bis 4.000) und Heizer (800 bis 3.200). Horrasque und Bolarola sind einfacher und lohnen sich auch.",
    deimos: "Auf Deimos bekommst du kein Ansehen, sondern Marken. Der Sohn tauscht sie gegen Andenken, und jedes davon ist bei Großmutter 1.000 Ansehen wert.",
  };
  function animalPage(api) {
    const d = load(api), { esc, fmt } = api;
    if (!d) return head("Tiere fangen", "") + state(api, d, "Tiere");
    const now = phase(api, reg), live = now && !now.stale ? now : null;
    const fam = d.animals.filter((a) => a[1] === reg).sort((a, b) => b[2][2][3] - a[2][2][3]);
    const night = live && reg === "poe" ? live.p[0] === "night" : null;
    return head("Tiere fangen", "Alle Tierarten der offenen Welten, wie du sie anlockst und was sie bringen.") + `<div class="wtools">${chips()}</div>${nowNote(api)}
      <div class="mcols"><div><h2>Was lohnt sich?</h2><p class="mlead">${ANITIP[reg]}</p></div><div><h2>Ausrüstung</h2><p>Du brauchst das Narkosegewehr (The Business in Fortuna oder Sohn im Necralisk) und je Tierart einen Echo-Köder von ${REG[reg].ani}. Beides behältst du für immer.</p></div></div>
      ${fam.map(([f, , v]) => { const name = v[0][0].split(/[\s-]/).pop(); return `<h2>${esc(f === "Vasca" ? "Vasca Kavat" : f === "Stover" ? "Heizer" : f === "Predasite" ? "Predasit" : name)}${f === "Vasca" && night != null ? ` ${tag(night ? "jetzt da" : "erst nachts", night)}` : ""}</h2>${ANI[f] ? `<p>${ANI[f]}</p>` : ""}
        <div class="arkgrid">${v.map(([de, img, r, st, ph]) => card(api, r, img, de, [tag(["", "häufig", "selten", "sehr selten"][r]), ...(st ? [tag(`${fmt(st)} Ansehen`)] : []), ...(ph ? [tag(live && PHASE[ph][0] === live.p[0] ? "jetzt da" : `fast ${PHASE[ph][1]}`, live && PHASE[ph][0] === live.p[0])] : [])], "")).join("")}</div>`; }).join("")}
      <details class="mechbox" open><summary>So fängst du ein Tier</summary>${steps(["Narkosegewehr auswählen. Auf der Karte erscheinen Spuren für alle Köder, die du hast.", "Spur untersuchen und den Fußabdrücken bis zum Rufpunkt folgen.", "Echo-Köder benutzen. Kommt die Antwort, folgst du der Tonkurve durch Ziehen nach oben und unten.", "Ein Stück weggehen, verstecken und schießen, bevor das Tier dich sieht oder riecht.", "Hingehen und abholen lassen."])}
        ${li(["Ohne Pheromon ist das Tier zu 57 % häufig, zu 29 % selten und zu 14 % sehr selten. Mit Pheromon sind es 33 % selten und 67 % sehr selten.", "Die volle Belohnung gibt es nur, wenn dich das Tier nie bemerkt hat.", "Unsichtbar geht es am leichtesten, zum Beispiel mit Ivara. Ihr Pirschen und ihre Schlafpfeile verderben die Wertung nicht.", "Achte auf den Wind: Weht er von dir zum Tier, riecht es dich.", "Jeder im Team, der in der Nähe ist, bekommt die Belohnung."])}
        <p>Für die Marken gibt es bei ${REG[reg].ani} Kuscheltiere, Abzeichen und Mods für Begleiter.</p></details>
      <details class="mechbox"><summary>Und in Duviri?</summary><p>Dort brauchst du kein Gewehr. Schleich dich an ein verdorbenes Tier an und befreie es mit schnellem Tastendrücken. Sieht es dich vorher, musst du erst die drei Kugeln um das Tier zerstören. Danach führt es dich zu einer Truhe mit 3 Drifter-Erfahrungen, Ressourcen und einem Dekret.</p></details>${src("Conservation")}`;
  }

  const hit = (path, kind, i) => (api, q) => {
    const d = load(api);
    if (!d) return [];
    const l = kind === "animals" ? d.animals.flatMap((a) => a[2].map((v) => [v[0], v[0], a[1]])) : d[kind].map((x) => [x[0], x[1], x[3]]);
    return l.filter((x) => x[0].toLowerCase().includes(q) || x[1].toLowerCase().includes(q)).map((x) => ({ h: `#/${path}/${x[2]}`, t: x[1], s: `${i} · ${REG[x[2]].n}` }));
  };
  const page = (fn) => (api, arg) => { lastApi = api; if (REG[arg]) reg = arg; return fn(api); };
  const add = (path, title, sub, keys, icon, fn, kind, label) => window.WFHWissen.register({ path, title, sub, group: "Welt & Missionen", keys, icon, page: page(fn), hits: hit(path, kind, label) });
  add("fische", "Fische", "Wo, wann, welcher Köder", "fisch angeln köder harpune speer fishing", '<path d="M3 12c4-6 10-6 14 0-4 6-10 6-14 0z"/><path d="M17 12l4-3.5v7z"/><circle cx="7.5" cy="11" r=".8"/>', fishPage, "fish", "Fisch");
  add("bergbau", "Bergbau", "Erze, Edelsteine, beste Stellen", "bergbau mining edelstein erz bohrer mineral", '<path d="M7 4h10l4 5-9 11L3 9z"/><path d="M3 9h18M9 9l3 11 3-11-3-5z"/>', gemPage, "gems", "Mineral");
  add("tiere", "Tiere fangen", "Arten, Köder, Ansehen", "tiere tierschutz conservation narkosegewehr betäuben fangen", '<circle cx="7" cy="9" r="1.8"/><circle cx="12" cy="6.5" r="1.8"/><circle cx="17" cy="9" r="1.8"/><path d="M12 11.5c-3 0-5 2.5-5 5 0 3 3 2 5 2s5 1 5-2c0-2.5-2-5-5-5z"/>', animalPage, "animals", "Tier");
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-natreg]");
    if (!b || !lastApi) return;
    const path = location.hash.split("/")[1];
    location.hash = `#/${path}/${b.dataset.natreg}`;
  });
})();
