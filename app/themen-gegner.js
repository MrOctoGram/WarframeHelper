/* Themenseiten Gegner (#/gegner, #/gegner/<englischer Name>), Bosse (#/bosse) und Schadensarten (#/schaden).
 *
 * Gegner kommen aus data/wissen-gegner.json (scripts/build_wissen.py). Schwächen je Fraktion, Statuseffekte und die
 * Hinweise zu besonderen Gegnern stehen hier von Hand, Quelle: wiki.warframe.com „Damage/Overview Table“ und die
 * Seiten der Gegner, Stand 24.12.2026. */
(function () {
  "use strict";

  // n = Name, w = schwach gegen (+50 %), r = resistent (−50 %), d = worauf es bei ihnen ankommt
  const FAC = {
    GRINEER: { n: "Grineer", w: ["Einschlag", "Korrosion"], r: [], d: "Haben viel Rüstung. Korrosion hilft doppelt: Sie sind dagegen anfällig, und der Statuseffekt baut die Rüstung ab. Hitze halbiert die Rüstung zusätzlich." },
    KUVA: { n: "Kuva-Grineer", w: ["Einschlag", "Korrosion"], r: ["Hitze"], d: "Wie normale Grineer, aber Feuer macht nur halben Schaden." },
    CORPUS: { n: "Corpus", w: ["Durchschlag", "Magnetismus"], r: [], d: "Haben Schilde statt Rüstung. Magnetismus reißt sie herunter, Gift geht direkt durch sie hindurch." },
    AMALGAM: { n: "Amalgam", w: ["Elektrizität", "Magnetismus"], r: ["Explosion"], d: "Mischwesen aus Corpus und Sentients, vor allem auf Jupiter." },
    INFESTED: { n: "Befallene", w: ["Schnitt", "Hitze"], r: [], d: "Haben weder Rüstung noch Schilde, dafür kommen sie in Massen. Flächenschaden mit Feuer ist ideal." },
    DEIMOS: { n: "Befallene (Deimos)", w: ["Explosion", "Gas"], r: ["Virus"], d: "Auf Deimos gelten andere Regeln als bei normalen Befallenen: Virus ist hier schlecht." },
    OROKIN: { n: "Korrumpierte", w: ["Durchschlag", "Virus"], r: ["Strahlung"], d: "Im Void und in Orokin-Schiffen. Bunt gemischte Truppen aus allen Fraktionen, deshalb haben manche Rüstung und manche Schilde." },
    SENTIENT: { n: "Sentients", w: ["Kälte", "Strahlung"], r: ["Korrosion"], d: "Passen sich an: Trifft dieselbe Schadensart zu oft, nehmen sie davon immer weniger. Void-Schaden vom Operator oder Amp setzt das zurück." },
    DROWNER: { n: "Fornax-Drowner", w: ["Kälte", "Elektrizität"], r: ["Gift"], d: "Sentients aus der Ringstadt Fornax (Quest „Tau“). Anders als andere Sentients passen sich die meisten nicht an." },
    NARMER: { n: "Narmer", w: ["Schnitt", "Gift"], r: ["Magnetismus"], d: "Grineer und Corpus unter Kontrolle der Schleier. Trotz der Corpus darunter ist Magnetismus hier schlecht." },
    MURMUR: { n: "Das Raunen", w: ["Elektrizität", "Strahlung"], r: ["Virus"], d: "Steinerne Gegner in Albrechts Laboratorien auf Deimos." },
    SCALDRA: { n: "Scaldra", w: ["Einschlag", "Korrosion"], r: ["Gas"], d: "Die Soldaten in Höllvania." },
    TECHROT: { n: "Techrot", w: ["Gas", "Magnetismus"], r: ["Kälte"], d: "Die Befallenen von Höllvania." },
    ANARCH: { n: "Anarchen", w: ["Einschlag", "Elektrizität"], r: ["Strahlung"], d: "Gegner in der Perita-Rebellion." },
    ZARIMAN: { n: "Zariman (Thrax, Void-Engel)", w: ["Void"], r: [], d: "Brauchen den Operator: Besiegte Thrax werden zu Geistern, die nur Void-Schaden (Amp) endgültig erledigt." },
    DUVIRI: { n: "Duviri", w: [], r: [], d: "Gegner in Duviri. Hier kämpfst du als Drifter oder in der Gruft mit einer zufälligen Auswahl deiner Ausrüstung." },
    STALKER: { n: "Stalker und Akolythen", w: [], r: [], d: "Tauchen ungefragt in deinen Missionen auf und haben weder besondere Schwächen noch Resistenzen." },
  };
  // Aus der FACTIONS-Tabelle in app.js: Tipps mit Toms Lieblingswaffen
  const TIP_KEY = { GRINEER: "FC_GRINEER", KUVA: "FC_GRINEER_KUVA", CORPUS: "FC_CORPUS", INFESTED: "FC_INFESTATION", DEIMOS: "FC_INFESTATION_DEIMOS", OROKIN: "FC_OROKIN", SENTIENT: "FC_SENTIENT", MURMUR: "FC_MITW", SCALDRA: "FC_SCALDRA", TECHROT: "FC_TECHROT" };

  // Gegner, bei denen normales Draufhalten nicht reicht
  const TRICKS = [
    ["Nullfeld Personal", "Nullifier Crewman", "Trägt eine Blase, die Schüsse stoppt und deine Fähigkeiten löscht. Schnell feuernde Waffen lassen die Blase schrumpfen. Noch besser: die kleine Drohne abschießen, die oben außerhalb der Blase kreist, dann kommt die Blase nie wieder. Oder hineinlaufen und im Nahkampf zuschlagen."],
    ["Eximus (leuchtende Gegner)", "", "Haben Überschutz: Solange der steht, wirken Betäuben, Einfrieren und Umdrehen nicht. Magnetismus macht gegen Überschutz extra Schaden. Jeder besiegte Eximus lässt sicher eine Energiekugel, zwei Gesundheitskugeln und Munition fallen."],
    ["Uralter Heiler", "Ancient Healer", "Heilt alle Befallenen im Umkreis von 10 m alle 15 Sekunden um 20 % und entfernt ihre Statuseffekte. Immer zuerst ausschalten."],
    ["Kuva Garde", "Kuva Guardian", "Ist unverwundbar, solange sie ihren Speer hält. Als Operator per Void-Schleuder durch sie hindurchspringen (ducken und springen), dann verliert sie ihn und nimmt normal Schaden. Nach einer Weile hebt sie ihn wieder auf."],
    ["Zerstörer (Störungs-Missionen)", "", "Laufen piepsend zu deinen Kanälen und löschen mit Impulsen deine Fähigkeiten. Umwerfen, Entwaffnen und Einfrieren gehen nicht, Verlangsamen schon. Nekros holt aus ihnen keine Extra-Beute."],
    ["Battalyst, Conculyst und andere Sentients", "Battalyst", "Werden gegen die Schadensart immun, die sie am meisten abbekommen. Kurz mit dem Amp des Operators treffen, das setzt den Schutz zurück. Stehen mehrere beisammen, teilen sie sich den Schaden, also auseinanderlocken."],
    ["Juggernaut", "Juggernaut", "Kommt in Befallenen-Missionen, wenn es brüllt und das Licht flackert. Tötest du danach viele der orange leuchtenden Gegner, greift er an. Er steckt 90 % des Schadens weg. Zehnfachen Schaden nimmt er am leuchtenden Bauch (sichtbar, wenn er zum Stampfen aufsteht) und am Maul auf dem Rücken."],
    ["Kämmerer", "Treasurer", "Seltener Corpus auf Corpus-Schiffen, wird mit rotem Marker angezeigt und läuft weg. Du hast 90 Sekunden, sonst ist er verschwunden."],
    ["Schiedsgericht Schilddrohne", "", "Macht im Schiedsgericht alle Gegner in ihrer Nähe unverwundbar. Die meisten Fähigkeiten wirken auf sie nicht, also mit der Waffe abschießen. Sie kann Vitus-Essenz fallen lassen."],
    ["Thrax und Void-Engel", "Thrax Centurion", "Nach dem ersten Sieg bleibt ein Geist übrig. In den Operator wechseln und ihn mit dem Amp erledigen, sonst steht der Thrax wieder auf."],
  ];
  // Attentäter, die dich verfolgen
  const HUNTERS = [
    ["Stalker", "Stalker", "Markiert dich, wenn du einen Boss besiegst (außer Vor auf Merkur). Danach taucht er in etwa 2 % deiner Missionen auf, immer in den ersten fünf Minuten. Das Licht flackert rot. Nach der Quest „Der Zweite Traum“ kommt er als Schatten-Stalker."],
    ["Zanuka Jäger", "Zanuka Hunter", "Markiert dich nach fünf Invasionen für die Grineer. Erscheint nur bei Corpus-Gegnern. Lässt Teile der Detron fallen."],
    ["Grustrag Trio", "", "Markiert dich nach fünf Invasionen für die Corpus. Erscheint nur bei Grineer-Gegnern. Lässt Teile der Brakk fallen. Verlierst du, bekommst du eine Fessel, die deinen Schaden gegen Grineer senkt, bis du ihren Schlüssel baust."],
  ];

  // Schadensarten: [Name, Zutaten, Effekt]
  const DMG = [
    ["Körperlich", [
      ["Einschlag", "", "Lässt Gegner taumeln und hebt die Grenze für den Gnadenstoß um 8 % je Stapel."],
      ["Durchschlag", "", "Der Gegner macht bis zu 80 % weniger Schaden. Dazu bis zu +25 % kritische Chance für dich."],
      ["Schnitt", "", "Blutung: 6 Sekunden lang 35 % Schaden pro Sekunde, geht komplett an Rüstung vorbei. Schilde müssen aber erst weg."]]],
    ["Einfache Elemente", [
      ["Hitze", "", "Brennen: 6 Sekunden lang 50 % Schaden pro Sekunde, halbiert die Rüstung und bringt Gegner in Panik."],
      ["Kälte", "", "Verlangsamt um 50 bis 90 %. Beim zehnten Stapel friert der Gegner für 3 Sekunden ein. Kritische Treffer machen mehr Schaden."],
      ["Elektrizität", "", "Betäubt 3 Sekunden und springt auf Gegner in 3 m Umkreis über."],
      ["Gift", "", "Vergiftung: 6 Sekunden lang 50 % Schaden pro Sekunde, geht komplett an Schilden vorbei."]]],
    ["Kombinierte Elemente", [
      ["Explosion", ["Hitze", "Kälte"], "Kleine Explosion nach 1,5 Sekunden. Ab zehn Stapeln oder beim Tod des Gegners eine große mit 5 m Umkreis."],
      ["Korrosion", ["Elektrizität", "Gift"], "Nimmt Rüstung weg: beim ersten Stapel 26 %, bei zehn Stapeln 80 %."],
      ["Gas", ["Hitze", "Gift"], "Giftwolke von 3 bis 6 m Umkreis mit 50 % Schaden pro Sekunde."],
      ["Magnetismus", ["Kälte", "Elektrizität"], "Bis zu +325 % Schaden gegen Schilde und Überschutz, Schilde laden nicht mehr nach."],
      ["Strahlung", ["Hitze", "Elektrizität"], "Verwirrt: Gegner greifen sich 12 Sekunden lang gegenseitig an."],
      ["Virus", ["Kälte", "Gift"], "Gegner nehmen bis zu +325 % Schaden an der Gesundheit. Der beste Allrounder, solange keine Resistenz besteht."]]],
    ["Besondere", [
      ["Void", "", "Kommt vom Operator, Amp und wenigen Fähigkeiten. Zieht Schüsse zum Gegner und setzt die Anpassung der Sentients zurück."],
      ["Tau", "", "Schaden der Sentients. Getroffene bekommen leichter Statuseffekte, bis zu doppelt so oft."]]],
  ];

  const href = (n) => `#/gegner/${encodeURIComponent(n)}`;
  let fac = "", query = "", all = false, lastApi = null;

  const load = (api) => api.load("wissen-gegner");
  const chips = (api, l) => l.map(api.elChip).join(" ");
  const weakHtml = (api, f) => (f.w.length || f.r.length ? `<div class="elem">${f.w.length ? `schwach gegen ${chips(api, f.w)}` : ""}${f.r.length ? ` · resistent gegen ${chips(api, f.r)}` : ""}</div>` : "");
  const pct = (c) => `${(c >= 10 ? Math.round(c * 10) / 10 : c >= 0.1 ? Math.round(c * 100) / 100 : Math.round(c * 1000) / 1000).toLocaleString("de-DE")} %`;
  // Beute: fehlt dir das? Arkanas und Mods über den Bestand, Items über den Mastery-Stand
  function missing(api, l, sm) {
    if (l[0] === "m") return api.modById(l[1]) ? !api.modCount(l[1]) : false;
    if (l[0] === "i") { const it = sm[l[1].split("|")[0]]; return it?.status === "missing"; }
    return false;
  }
  const lootHref = (api, l, d) => (l[0] === "m" ? (api.modById(l[1]) ? api.modHref(l[1]) : "") : l[0] === "a" ? (arcName(api, l[1]) ? `#/arkana/${encodeURIComponent(arcName(api, l[1]))}` : "")
    : l[0] === "i" ? (l[1].includes("|") ? api.partHref(...l[1].split("|")) : api.byId()[l[1]] ? api.itemHref(l[1]) : "") : "");
  function arcName(api, id) { const a = api.load("arcanes"); return a ? a.arcanes.find((x) => x.id === id)?.n : ""; }

  // ---------- Verzeichnis ----------
  const LIMIT = 48;
  function listHtml(api) {
    const g = load(api), { esc } = api;
    if (!g) return "";
    const q = query.trim().toLowerCase(), sm = api.itemStatusMap(), modsReady = !!api.state.mods;
    const hit = Object.entries(g.en).filter(([n, e]) => (!fac || e.f === fac) && (!q || n.toLowerCase().includes(q) || e.de.toLowerCase().includes(q) || (e.pl || []).some((p) => p.toLowerCase() === q)));
    const miss = (e) => (modsReady ? [...(e.ml || []), ...(e.rl || [])].filter(([i]) => missing(api, g.loot[i], sm)).length : 0);
    const rows = hit.map(([n, e]) => ({ n, e, m: miss(e) })).sort((a, b) => !!b.e.boss - !!a.e.boss || b.m - a.m || a.e.de.localeCompare(b.e.de, "de"));
    if (!rows.length) return `<div class="empty">Kein Gegner passt.</div>`;
    const show = all ? rows : rows.slice(0, LIMIT);
    return `<div class="m">${rows.length} Gegner${q || fac ? "" : ", Bosse zuerst, danach die mit den meisten Mods, die dir fehlen"}</div><div class="gengrid">${show.map(({ n, e, m }) => `<a class="genc" href="${href(n)}"><span class="genimg">${api.imgHtml(e)}</span><span class="arkb"><b>${esc(e.de)}</b>
      <small>${esc(FAC[e.f].n)}${e.pl ? ` · ${esc(e.pl.slice(0, 3).join(", "))}${e.pl.length > 3 ? " …" : ""}` : ""}</small><span class="tags">${e.boss ? `<span class="tag ok">Boss</span>` : ""}${m ? `<span class="tag">${m} fehlen dir</span>` : ""}</span></span></a>`).join("")}</div>
      ${rows.length > show.length ? `<button class="btn" data-genall>Alle ${rows.length} zeigen</button>` : ""}`;
  }
  function overview(api) {
    const g = load(api), { esc, rich } = api;
    if (g === false) return `<div class="empty">Gegner-Daten konnten nicht geladen werden. Bitte neu laden.</div>`;
    if (!g) return `<div class="empty">Lade Gegner …</div>`;
    api.loadMods();
    const f = FAC[fac], used = Object.keys(FAC).filter((k) => Object.values(g.en).some((e) => e.f === k));
    const trick = ([de, en, t]) => `<li><b>${en && g.en[en] ? `<a class="lk" href="${href(en)}">${esc(de)}</a>` : esc(de)}</b><p>${rich(t)}</p></li>`;
    return `<header class="phead solo"><div><h1>Gegner</h1><div class="m">Schwächen, Fundorte und Beute. Welche Schadensart wann hilft, steht unter <a href="#/schaden">Schadensarten</a>, die großen Kämpfe unter <a href="#/bosse">Bosse</a>.</div></div></header>
      <details class="mechbox"><summary>Gegner, die einen Trick brauchen</summary><ul class="modex">${TRICKS.map(trick).join("")}</ul><h4>Attentäter, die dich verfolgen</h4><ul class="modex">${HUNTERS.map(trick).join("")}</ul></details>
      <div class="wtools"><input id="gen-q" type="search" placeholder="Gegner oder Planet suchen" autocomplete="off" value="${esc(query)}">
        <div class="wchips" role="group" aria-label="Fraktion">${["", ...used].map((k) => `<button data-genf="${k}" aria-pressed="${fac === k}">${esc(k ? FAC[k].n : "Alle")}</button>`).join("")}</div></div>
      ${f ? `<section class="mechbox"><h2>${esc(f.n)}</h2>${weakHtml(api, f)}<p>${rich(f.d)}</p>${api.factions[TIP_KEY[fac]]?.tip ? `<p class="muted">Mit deinen Waffen: ${rich(api.factions[TIP_KEY[fac]].tip)}</p>` : ""}</section>` : ""}
      <div id="gen-list">${listHtml(api)}</div>`;
  }

  // ---------- Einzelseite ----------
  function detail(api, n) {
    const g = load(api), { esc, fmt, rich } = api;
    if (g === false) return `<div class="empty">Gegner-Daten konnten nicht geladen werden. Bitte neu laden.</div>`;
    if (!g) return `<div class="empty">Lade Gegner …</div>`;
    const e = g.en[n];
    if (!e) return `<div class="empty">Zu diesem Gegner habe ich keine Daten. <a href="#/gegner">Alle Gegner</a> · <a href="https://wiki.warframe.com/w/${encodeURIComponent(n.replace(/ /g, "_"))}" target="_blank" rel="noopener">Im Wiki nachsehen</a></div>`;
    api.loadMods();
    const f = FAC[e.f], sm = api.itemStatusMap(), nodes = api.state.missions?.nodes || {};
    const trick = [...TRICKS, ...HUNTERS].find((t) => t[1] === n);
    const row = ([i, c]) => {
      const l = g.loot[i], h = lootHref(api, l), miss = missing(api, l, sm), rl = l[0] === "r" ? api.resLink(l[1], l[2]) : "";
      return `<tr${miss ? ` class="hot"` : ""}><td>${rl || (h ? `<a class="lk" href="${h}"${l[0] === "m" ? ` data-modtip="${esc(l[1])}"` : ""}>${esc(l[2])}</a>` : esc(l[2]))}${miss ? ` <span class="tag ok">fehlt dir</span>` : ""}</td><td class="num">${pct(c)}</td></tr>`;
    };
    const table = (l, t) => (l?.length ? `<h2>${t}</h2><table class="dtab"><thead><tr><th>Beute</th><th class="num">Chance je Gegner</th></tr></thead><tbody>${l.map(row).join("")}</tbody></table>` : "");
    const boss = (e.boss || []).filter((k) => nodes[k]);
    const body = [["Gesundheit", e.h], ["Schilde", e.s], ["Rüstung", e.a]].filter(([, v]) => v);
    return `<header class="phead arkhead"><span class="genimg big">${api.imgHtml(e)}</span><div><div class="m"><a href="#/gegner">Alle Gegner</a> · ${esc(f.n)}</div><h1>${esc(e.de)}</h1>
        <div class="tags">${boss.length ? `<span class="tag ok">Boss</span>` : ""}${e.pl ? e.pl.map((p) => `<span class="tag">${esc(p)}</span>`).join("") : ""}</div></div></header>
      <div class="mcols"><div>
        <h2>So bekämpfst du ihn</h2>${weakHtml(api, f)}${trick ? `<p class="mlead">${rich(trick[2])}</p>` : ""}<p>${rich(f.d)}</p>${e.a && !["GRINEER", "KUVA"].includes(e.f) ? `<p>Hat Rüstung: ${chips(api, ["Korrosion"])} und ${chips(api, ["Hitze"])} bauen sie ab, ${chips(api, ["Schnitt"])} geht an ihr vorbei.</p>` : ""}${e.s && e.f !== "CORPUS" ? `<p>Hat Schilde: ${chips(api, ["Gift"])} geht hindurch, ${chips(api, ["Magnetismus"])} reißt sie herunter.</p>` : ""}
        ${boss.map((k) => `<p><a class="btn mguide" href="#/m/${k}">Bosskampf erklärt: ${esc(nodes[k].n)}</a></p>`).join("")}
      </div><div>
        <h2>Werte</h2><table class="dtab"><tbody>${body.map(([t, v]) => `<tr><th>${t}</th><td class="num">${fmt(v)}</td></tr>`).join("")}${e.sc ? `<tr><th>Scans für den Kodex</th><td class="num">${e.sc}</td></tr>` : ""}${e.endo ? `<tr><th>Endo im Schnitt</th><td class="num">${fmt(e.endo)}</td></tr>` : ""}</tbody></table>
        <p class="muted">Grundwerte. Mit der Gegnerstufe steigen sie stark an.</p>
      </div></div>
      <div class="mcols">${e.ml ? `<div>${table(e.ml, "Mods")}</div>` : ""}${e.rl ? `<div>${table(e.rl, "Ressourcen und Blaupausen")}</div>` : ""}</div>
      ${!e.ml && !e.rl ? `<p class="muted">Zu besonderer Beute steht nichts in der Drop-Tabelle.</p>` : `<p class="muted">Nekros mit Ausrauben kann aus normalen Gegnern noch einmal Beute holen.</p>`}
      <p class="muted mechsrc">Beute aus der offiziellen Drop-Tabelle, Werte aus den Spieldaten. <a href="https://wiki.warframe.com/w/${encodeURIComponent(n.replace(/ /g, "_"))}" target="_blank" rel="noopener">Im Wiki nachlesen</a></p>`;
  }

  // ---------- Bosse ----------
  const BIG = [
    ["Eidolons", "Nachts auf den Ebenen von Eidolon: Arkanas und Sentient-Kerne", "#/mech/eidolon"], ["Profit-Taker und Ausbeuter", "Orbis-Tal: Hildryn, Credits und Waffenteile", "#/mech/orbis"],
    ["Kuva Lich", "Kuva-Waffen", "#/mech/lich"], ["Schwester von Parvos", "Tenet-Waffen", "#/mech/schwester"], ["Technocyte Coda", "Coda-Waffen", "#/mech/coda"],
    ["Akolythen", "Stählerner Pfad: Arkanas und Stahlessenz", "#/mech/stahlpfad"],
  ];
  function bosses(api) {
    const nodes = api.state.missions?.nodes, { esc } = api;
    if (!nodes) return `<div class="empty">Lade Missions-Daten …</div>`;
    const raw = window.WFH_MECH.raw.NODES, g = load(api), sm = api.itemStatusMap(), items = api.byId();
    const card = ([k, x]) => {
      const n = nodes[k], ids = new Set();
      for (const d of n.d) for (const rot of api.state.missions.decks[d] || []) for (const r of rot) if (r[4] && !r[4].startsWith("~/")) ids.add(r[4].split("|")[0]);
      if (g) for (const e of Object.values(g.en)) if (e.boss?.includes(k)) for (const [i] of e.rl || []) if (g.loot[i][0] === "i") ids.add(g.loot[i][1].split("|")[0]);
      const l = [...ids].map((id) => items[id]).filter(Boolean);
      const need = l.filter((i) => sm[i.id]?.status === "missing");
      const enemy = g && Object.entries(g.en).find(([, e]) => e.boss?.includes(k));
      return { need: need.length, html: `<div class="mechbox bossc${need.length ? " hot" : ""}">${enemy ? `<span class="genimg">${api.imgHtml(enemy[1])}</span>` : ""}<div><h3><a href="#/m/${k}">${esc(x.b)}</a></h3><div class="m">${esc(n.n)}</div>
        ${l.length ? `<div class="linkrow small">${l.map((i) => { const miss = sm[i.id]?.status === "missing", p = api.partsOf(i), have = p.filter((q) => api.partHas(i.id, q) >= (q.count || 1)).length; return `<a class="pill${miss ? " ready" : ""}" href="${api.itemHref(i.id)}">${esc(i.name)}<small>${miss ? (p.length ? `${have}/${p.length} Teile` : "fehlt dir") : "hast du"}</small></a>`; }).join("")}</div>` : ""}</div></div>` };
    };
    const l = Object.entries(raw).filter(([k, x]) => x.b && nodes[k]).map(card), need = l.filter((x) => x.need), rest = l.filter((x) => !x.need);
    return `<header class="phead solo"><div><h1>Bosse</h1><div class="m">Attentate mit dem, was sie geben. Ein Klick auf den Namen zeigt den ganzen Kampf erklärt.</div></div></header>
      ${need.length ? `<h2>Hier fehlt dir noch etwas</h2><div class="mechgrid">${need.map((x) => x.html).join("")}</div>` : ""}
      ${rest.length ? `<h2>${need.length ? "Weitere Attentate" : "Alle Attentate"}</h2><div class="mechgrid">${rest.map((x) => x.html).join("")}</div>` : ""}
      <h2>Große Gegner mit eigener Anleitung</h2><div class="mtiles">${BIG.map(([t, s, h]) => `<a class="mtile" href="${h}"><b>${esc(t)}</b><small>${esc(s)}</small></a>`).join("")}</div>
      <p class="muted mechsrc">Neu seit Update 45: Jeldrin & Zoff, der Boss auf Fornax (Quest „Tau“). Erst acht Schlösser nacheinander zerschießen, dann die Zwillinge mit gemeinsamer Lebensleiste besiegen, zum Schluss ihre verschmolzene Form im Regen, der dir Schaden macht.</p>`;
  }

  // ---------- Schadensarten ----------
  function damage(api) {
    const { esc, rich } = api;
    const against = (el) => Object.values(FAC).filter((f) => f.w.includes(el)).map((f) => f.n), bad = (el) => Object.values(FAC).filter((f) => f.r.includes(el)).map((f) => f.n);
    const facRow = ([k, f]) => `<tr><td><a class="lk" data-genf="${k}" href="#/gegner">${esc(f.n)}</a></td><td>${f.w.length ? chips(api, f.w) : `<span class="muted">nichts Besonderes</span>`}</td><td>${f.r.length ? chips(api, f.r) : `<span class="muted">nichts</span>`}</td></tr>`;
    return `<header class="phead solo"><div><h1>Schadensarten</h1><div class="m">Was gegen wen hilft und was die Statuseffekte tun.</div></div></header>
      <h2>Welches Element gegen welche Gegner?</h2>
      <p class="mlead">Schwach heißt 50 % mehr Schaden, resistent heißt nur halber Schaden.</p>
      <table class="dtab"><thead><tr><th>Gegner</th><th>Schwach gegen</th><th>Resistent gegen</th></tr></thead><tbody>${Object.entries(FAC).filter(([k]) => k !== "DUVIRI").map(facRow).join("")}</tbody></table>
      <section class="mechbox"><h2>So mischst du Elemente</h2><p>Steckst du zwei einfache Elemente in eine Waffe, verschmelzen sie zu einem neuen. Es zählt die Reihenfolge der Mod-Plätze, von links oben nach rechts unten. Hat die Waffe selbst schon ein Element, kommt es zuletzt dran, außer du steckst eine Mod mit demselben Element hinein: Dann zählt deren Platz.</p>
        <div class="combos">${DMG[2][1].map(([n, mix]) => `<div>${api.elChip(mix[0])} + ${api.elChip(mix[1])} = ${api.elChip(n)}</div>`).join("")}</div>
        <p>Beispiel: Die Ignis Wraith hat von sich aus Hitze. Mit einer Gift-Mod wird daraus Gas. Willst du die Hitze behalten und zusätzlich Virus haben, steckst du Kälte und Gift hinein: Die beiden verschmelzen zuerst, die Hitze bleibt übrig.</p></section>
      ${DMG.map(([t, l]) => `<h2>${esc(t)}</h2><ul class="modex">${l.map(([n, mix, fx]) => { const a = against(n), b = bad(n); return `<li><b>${api.elChip(n)}</b>${mix ? `<span class="tag">${esc(mix.join(" + "))}</span>` : ""}<p>${rich(fx)}</p>${a.length ? `<p class="muted">Gut gegen ${esc(a.join(", "))}.</p>` : ""}${b.length ? `<p class="muted">Schlecht gegen ${esc(b.join(", "))}.</p>` : ""}</li>`; }).join("")}</ul>`).join("")}
      <section class="mechbox"><h2>Rüstung, Schilde, Überschutz</h2><ul class="mtips"><li><b>Rüstung</b> (gelber Lebensbalken): mit Korrosion und Hitze abbauen, mit Schnitt umgehen.</li><li><b>Schilde</b> (blauer Balken): mit Magnetismus abreißen, mit Gift umgehen.</li><li><b>Überschutz</b> (bei Eximus): mit Magnetismus schneller weg. Vorher wirken Fähigkeiten, die Gegner festhalten, nicht.</li><li><b>Stapel:</b> Die meisten Statuseffekte lassen sich bis zu zehnmal stapeln. Hohe Statuschance und schnelle Waffen lohnen sich also.</li></ul></section>
      <p class="muted mechsrc">Quelle: Warframe-Wiki, Stand 24.12.2026.</p>`;
  }

  const R = window.WFHWissen.register;
  R({ path: "gegner", title: "Gegner", sub: "Schwächen, Fundorte, Beute", group: "Welt & Missionen", keys: "gegner feinde beute drops stalker eximus nullifier codex",
    icon: '<path d="M12 3a8 8 0 0 0-8 8v3l3 2v3h10v-3l3-2v-3a8 8 0 0 0-8-8z"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/>',
    search: "gen-q", onSearch(api, v) { query = v; all = false; const el = document.getElementById("gen-list"); if (el) el.innerHTML = listHtml(api); },
    page(api, arg) { lastApi = api; return arg ? detail(api, arg) : overview(api); },
    hits(api, q) { const g = load(api); return g ? Object.entries(g.en).filter(([n, e]) => n.toLowerCase().includes(q) || e.de.toLowerCase().includes(q)).map(([n, e]) => ({ h: href(n), t: e.de, s: `Gegner · ${FAC[e.f].n}` })) : []; } });
  R({ path: "bosse", title: "Bosse", sub: "Attentate, Beute und wie der Kampf geht", group: "Welt & Missionen", keys: "boss attentat vor jackal raptor assassination",
    icon: '<path d="M4 18h16l1-10-5 4-4-7-4 7-5-4z"/><path d="M4 21h16"/>', page: (api) => bosses(api) });
  R({ path: "schaden", title: "Schadensarten", sub: "Elemente, Mischungen, Schwächen", group: "Spielmechanik", keys: "schaden element elemente status statuseffekt korrosion virus hitze gift schwäche resistenz mischen",
    icon: '<path d="M13 2 5 14h6l-1 8 8-12h-6z"/>', page: (api) => damage(api) });

  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-genf],[data-genall]");
    if (!b) return;
    if (b.hasAttribute("data-genall")) all = true; else { fac = b.dataset.genf; all = false; }
    if (b.tagName === "BUTTON") lastApi?.render(); // Links wechseln die Seite selbst
  });
})();
