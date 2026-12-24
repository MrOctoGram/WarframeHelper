/* Geschichte: Quests in der richtigen Reihenfolge, Zeitleiste und Fragmente zum Abhaken.
 * Daten: data/lore.json (scripts/build_lore.py). Angemeldet über app/wissen.js.
 *   #/lore            Quests nach Teilen der Geschichte
 *   #/lore/zeit       Zeitleiste der Welt
 *   #/quest/<id>      eine Quest
 *   #/fragmente       Fragmente, Prex-Karten, Somachord, Frame Fighter
 *
 * Erledigte Quests stehen nicht im öffentlichen Profil. Sie werden aus Spuren abgeleitet (Missionen, Syndikate),
 * samt allen Quests davor. Eigene Haken liegen in owned-parts.json unter lore = { q: {id: 1|0}, f: {id: 1} } und gehen vor. */
(function () {
  "use strict";

  // Status je Quest: done | maybe (Warframe vorhanden, könnte auch gekauft sein) | begun | open
  function questStatus(lore, profile, own = {}) {
    const byId = Object.fromEntries(lore.quests.map((q) => [q.id, q]));
    const st = {};
    const before = (id) => { for (const r of byId[id]?.req || []) mark(r, "chain"); };
    function mark(id, why) {
      if (!byId[id] || st[id]?.s === "done") return;
      // Erst später eingebaute Quests (late) lassen sich nicht aus den Quests danach ableiten
      st[id] = byId[id].late && why === "chain" ? { s: "maybe", why: "late" } : { s: "done", why };
      before(id);
    }
    for (const q of lore.quests) if (own[q.id] === 1) mark(q.id, "own");
    for (const [node, id] of Object.entries(lore.nodes)) { const m = profile?.missions?.[node]; if (m && (m.c > 0 || m.sp > 0)) mark(id, "auto"); }
    for (const a of profile?.aff || []) if (lore.syn[a.Tag] && (a.Standing > 0 || a.Title > 0)) mark(lore.syn[a.Tag], "auto");
    const seen = profile?.lore?.types || [];
    for (const [key, id] of Object.entries(lore.statm)) if (seen.some((t) => t.includes(key))) mark(id, "auto");
    for (const [key, id] of Object.entries(lore.begun)) if (seen.some((t) => t.includes(key))) { before(id); st[id] ||= { s: "begun" }; }
    for (const q of lore.quests) {
      if (own[q.id] === 0) st[q.id] = { s: "open", why: "own" };
      st[q.id] ||= q.item && profile?.xp?.[q.item] !== undefined ? { s: "maybe" } : { s: "open" };
    }
    return st;
  }

  // Die nächsten offenen Quests: Hauptgeschichte zuerst, nur wenn alle Quests davor geschafft sind
  function nextQuests(lore, st) {
    const isDone = (id) => st[id]?.s === "done";
    const side = new Set(["side", "frame"]);
    const free = lore.quests.filter((q) => !isDone(q.id) && (q.req || []).every(isDone));
    const sure = free.filter((q) => st[q.id].s !== "maybe");
    return { main: sure.filter((q) => !side.has(q.arc)), side: sure.filter((q) => side.has(q.arc)) };
  }

  // Name im Profil für einen einzelnen Eintrag; nur Glasscherben und Fortuna-Fragmente werden dort einzeln gezählt
  function scanType(id) {
    const g = id.match(/GlassFragment([A-E])$/);
    if (g) return `GlassFragmentScanDeco${g[1]}`;
    return id.startsWith("SolarisFragments/") ? `${id.split("/")[1]}Deco` : "";
  }
  const scansOf = (profile, name) => Object.entries(profile?.lore?.scans || {}).find(([t]) => t.endsWith(`/${name}`))?.[1] || 0;
  function fragDone(id, profile, own = {}) {
    if (own[id]) return "own";
    const t = scanType(id);
    return t && scansOf(profile, t) ? "auto" : "";
  }

  const core = { questStatus, nextQuests, fragDone, scansOf };
  if (typeof module !== "undefined") { module.exports = core; return; }
  if (!window.WFHWissen) return;

  const ST = {
    done: { t: "Erledigt", i: "✓" }, maybe: { t: "Wahrscheinlich erledigt", i: "✓?" },
    begun: { t: "Angefangen", i: "…" }, open: { t: "Offen", i: "" },
  };
  const WHY = {
    own: "Von dir abgehakt.",
    auto: "In deinem Profil erkannt: Du hast danach freigeschaltete Missionen oder Syndikate schon gespielt.",
    chain: "Eine spätere Quest ist geschafft, also auch diese.",
  };
  const SOURCE = "https://wiki.warframe.com/w/";
  const wikiHref = (t) => SOURCE + encodeURIComponent(t.replace(/ /g, "_"));
  const questHref = (id) => `#/quest/${id}`;
  let onlyMissing = false, api = null;
  const opened = new Set(); // aufgeklappte Fragment-Gruppen bleiben beim Abhaken offen
  const revealed = new Set();

  const lore = () => api.load("lore");
  const own = () => api.state.parts.lore || {};
  const status = () => questStatus(lore(), api.state.profile, own().q);
  const guard = (fn) => (a, arg) => {
    api = a;
    const d = lore();
    if (d === false) return `<div class="empty">Die Geschichte konnte nicht geladen werden. Bitte die Seite neu laden.</div>`;
    return d ? fn(d, arg) : `<div class="empty">Lade die Geschichte …</div>`;
  };
  const bar = (v, max) => `<div class="ex-bar"><span style="width:${max ? Math.min(100, (v / max) * 100).toFixed(1) : 0}%"></span></div>`;
  const nav = (on) => `<nav class="lo-nav" aria-label="Geschichte">${[["", "#/lore", "Quests"], ["frag", "#/fragmente", "Fragmente"], ["zeit", "#/lore/zeit", "Zeitleiste"]]
    .map(([k, h, t]) => `<a href="${h}"${k === on ? ` class="on" aria-current="page"` : ""}>${t}</a>`).join("")}</nav>`;
  const spoiler = (key, label, html) => revealed.has(key) ? html : `<button class="mini ghost" data-lospoil="${api.esc(key)}">${label}</button>`;
  const year = (d) => new Date(d).toLocaleDateString("de-DE", { month: "long", year: "numeric" });

  // ---------- Quests ----------
  function questRow(q, st) {
    const s = st[q.id];
    const item = q.item && api.byId()[q.item];
    return `<li class="lo-q s-${s.s}"><button class="lo-tick" data-loq="${q.id}" aria-pressed="${s.s === "done"}" aria-label="${api.esc(q.n)} ${s.s === "done" ? "als offen markieren" : "abhaken"}">${ST[s.s].i}</button>
      <a href="${questHref(q.id)}"><b>${api.esc(q.n)}</b><small>${api.esc(q.teaser)}</small></a>${item ? api.imgHtml(item, "th") : "<span></span>"}</li>`;
  }
  const nextCard = (q, main) => `<a class="lo-next${main ? " main" : ""}" href="${questHref(q.id)}"><span class="kicker">${main ? "Hauptgeschichte" : q.frame ? `Bringt dir ${api.esc(q.frame)}` : "Nebenquest"}</span><b>${api.esc(q.n)}</b><span>${api.esc(q.teaser)}</span>${q.other ? `<small>Du brauchst: ${api.esc(q.other)}</small>` : ""}</a>`;

  function storyPage(d) {
    const st = status();
    const done = d.quests.filter((q) => st[q.id].s === "done").length;
    const nx = nextQuests(d, st);
    const cards = [...nx.main.slice(0, 2).map((q) => nextCard(q, true)), ...nx.side.slice(0, nx.main.length ? 1 : 3).map((q) => nextCard(q))];
    return `<div class="hero"><div class="kicker">Geschichte</div><h1 class="ptitle">Quests in der richtigen Reihenfolge</h1>
      <div class="m sub">${done} von ${d.quests.length} Quests erledigt</div></div>${nav("")}${bar(done, d.quests.length)}
      ${cards.length ? `<h2>Als Nächstes</h2><div class="lo-nexts">${cards.join("")}</div>` : `<div class="note ok">Du hast alle Quests geschafft.</div>`}
      <p class="m">Dein Profil verrät erledigte Quests nicht direkt. Die App erkennt sie an Missionen und Syndikaten, die erst danach aufgehen. Stimmt etwas nicht, tippe auf das Kästchen.</p>
      <div class="lo-arcs">${d.arcs.map((a) => {
        const l = d.quests.filter((q) => q.arc === a.id);
        const n = l.filter((q) => st[q.id].s === "done").length;
        return `<section class="lo-arc"><header><h2>${api.esc(a.n)}</h2><span class="m">${n}/${l.length}</span></header><p class="m">${api.esc(a.s)}</p><ol class="lo-list">${l.map((q) => questRow(q, st)).join("")}</ol></section>`;
      }).join("")}</div>${foot(d)}`;
  }
  const foot = (d) => `<p class="m">Quellen: offizielles Warframe-Wiki und Spieldaten, geprüft am ${new Date(d.stand).toLocaleDateString("de-DE")}. Zusammenfassungen in eigenen Worten.</p>`;

  function questPage(d, id) {
    const q = d.quests.find((x) => x.id === id);
    if (!q) return `<div class="empty">Diese Quest kennt die App nicht. <a href="#/lore">Zu allen Quests</a></div>`;
    const st = status(), s = st[id];
    const pill = (x) => `<a class="pill${st[x.id].s === "done" ? " done" : ""}" href="${questHref(x.id)}">${api.esc(x.n)}<small>${ST[st[x.id].s].t}</small></a>`;
    const req = (q.req || []).map((r) => d.quests.find((x) => x.id === r));
    const after = d.quests.filter((x) => x.req?.includes(id));
    const item = q.item && api.byId()[q.item];
    const arc = d.arcs.find((a) => a.id === q.arc);
    const chain = d.quests.filter((x) => x.arc === q.arc);
    const at = chain.indexOf(q);
    const step = (x, t) => (x ? `<a class="pill" href="${questHref(x.id)}"><small>${t}</small>${api.esc(x.n)}</a>` : "");
    return `<div class="hero"><div class="kicker">${api.esc(arc.n)}</div><h1 class="ptitle">${api.esc(q.n)}</h1><div class="m sub">${api.esc(q.wiki.replace(/ \(Quest\)$/, ""))} · seit ${year(q.date)}</div></div>
      <p class="lo-lead">${api.esc(q.teaser)}</p>
      <div class="lo-state s-${s.s}"><div><b>${ST[s.s].t}</b><span class="m">${s.why === "late" ? "Diese Quest kam erst nachträglich ins Spiel. Schau im Codex, ob sie bei dir noch offen ist." : s.s === "maybe" ? `Du hast ${api.esc(q.frame)}, könntest den Warframe aber auch anders bekommen haben.` : s.s === "begun" ? "In deinem Profil stehen schon Waffen aus dieser Quest." : s.s === "done" ? WHY[s.why] : ""}</span></div>
        <button class="mini${s.s === "done" ? " ghost" : ""}" data-loq="${id}">${s.s === "done" ? "Doch noch offen" : "Als erledigt abhaken"}</button></div>
      <div class="lo-cols"><div>
        <h2>Voraussetzungen</h2>
        ${req.length ? `<div class="linkrow">${req.map(pill).join("")}</div>` : ""}${q.other ? `<p>${api.linkify(q.other)}</p>` : ""}${!req.length && !q.other ? `<p>Keine.</p>` : ""}
        <h2>So startest du</h2><p>${api.linkify(q.start)}</p>
        ${q.dauer ? `<h2>Dauer</h2><p>${api.esc(q.dauer)}</p>` : ""}
        ${q.tipp ? `<div class="note">${api.linkify(q.tipp)}</div>` : ""}
        ${q.replay === false ? `<p class="m">Diese Quest lässt sich nicht wiederholen.</p>` : ""}
      </div><div>
        <h2>Belohnung</h2><p>${api.linkify(q.reward)}</p>
        ${item ? `<a class="lo-item" href="${api.itemHref(item.id)}">${api.imgHtml(item, "th")}<b>${api.esc(q.frame)}</b><small>Teile und Farmtipps</small></a>` : ""}
        ${after.length ? `<h2>Schaltet frei</h2><div class="linkrow">${after.map(pill).join("")}</div>` : ""}
      </div></div>
      <h2>Was passiert</h2>
      ${s.s === "done" ? `<p class="lo-story">${api.esc(q.story)}</p>` : spoiler(`q:${id}`, "Zusammenfassung zeigen (Spoiler)", `<p class="lo-story">${api.esc(q.story)}</p>`)}
      <div class="linkrow">${step(chain[at - 1], "Davor")}${step(chain[at + 1], "Danach")}<a class="pill" href="${wikiHref(q.wiki)}" target="_blank" rel="noopener">Im Wiki lesen (englisch) ↗</a></div>`;
  }

  // ---------- Zeitleiste ----------
  function timePage(d) {
    const st = status();
    return `<div class="hero"><div class="kicker">Geschichte</div><h1 class="ptitle">Was vorher geschah</h1><div class="m sub">Die Welt von Warframe von früher bis heute. Was du noch nicht erlebt hast, bleibt zugedeckt.</div></div>${nav("zeit")}
      <ol class="lo-time">${d.timeline.map((t, n) => {
        const q = t.gate && d.quests.find((x) => x.id === t.gate);
        const open = !q || st[t.gate].s === "done";
        const text = `<p>${api.esc(t.x)}</p>`;
        return `<li><b>${open || revealed.has(`t:${n}`) ? api.esc(t.t) : "Noch verborgen"}</b>${open ? text : spoiler(`t:${n}`, "Trotzdem zeigen (Spoiler)", text)}${q ? `<small class="m">Enthüllt in <a href="${questHref(q.id)}">${api.esc(q.n)}</a></small>` : ""}</li>`;
      }).join("")}</ol>${foot(d)}`;
  }

  // ---------- Fragmente ----------
  function quickMission(planet) {
    const l = Object.entries(api.state.missions?.nodes || {}).filter(([k, n]) => n.t === "MT_EXTERMINATION" && n.n.endsWith(`(${planet})`) && !/^SolNode90\d$/.test(k));
    return l.sort((a, b) => (a[1].lv?.[0] || 0) - (b[1].lv?.[0] || 0))[0];
  }
  function fragPage(d) {
    const p = api.state.profile, f = own().f || {}, st = status();
    const has = (id) => fragDone(id, p, f);
    const box = (id, label, sub = "") => {
      const h = has(id);
      return onlyMissing && h ? "" : `<li><button class="lo-frag${h ? " on" : ""}" data-lof="${api.esc(id)}" aria-pressed="${!!h}"${h === "auto" ? ` disabled title="Aus deinem Profil"` : ""}><i>${h ? "✓" : ""}</i><span>${label}${sub ? `<small>${sub}</small>` : ""}</span></button></li>`;
    };
    const group = (key, title, ids, body, note = "") => {
      const n = ids.filter(has).length;
      if (onlyMissing && n === ids.length) return "";
      return `<details class="lo-g" data-log="${key}"${opened.has(key) ? " open" : ""}><summary><b>${title}</b><span class="m">${n}/${ids.length}</span></summary>${note ? `<div class="m">${note}</div>` : ""}<ul class="lo-frags">${body}</ul></details>`;
    };
    const known = !!p?.lore;
    const total = (n, max, what) => (known ? `<p><b>${api.fmt(n)}${max ? ` von ${api.fmt(max)}` : ""}</b> ${what} laut Profil gescannt.</p>${max ? bar(n, max) : ""}` : "");
    const cephMax = d.ceph.reduce((s, g) => s + g.l.reduce((x, e) => x + e.c, 0), 0);
    const names = (g) => g.l.map((n) => api.esc(n)).join(", ");
    const songs = d.songs.flatMap((g) => g.l.map((n) => ({ id: `song:${n}`, n, p: g.p, c: g.c })));
    const songPlaces = [...new Set(d.songs.map((g) => g.p))];
    return `<div class="hero"><div class="kicker">Geschichte</div><h1 class="ptitle">Fragmente sammeln</h1><div class="m sub">Kleine Geschichten, Karten und Lieder, die in den Missionen versteckt sind.</div></div>${nav("frag")}
      <div class="ex-chips"><button class="ex-chip${onlyMissing ? " on" : ""}" data-lomiss aria-pressed="${onlyMissing}">Nur Fehlendes zeigen</button></div>
      <p class="m">${known ? "Glasscherben und Fragmente aus Fortuna hakt die App selbst ab. Bei allem anderen nennt das Profil höchstens eine Gesamtzahl, darum hakst du diese von Hand ab. Welche dir fehlen, steht im Spiel im Codex." : "Dein gespeicherter Profil-Stand enthält noch keine Scans. Einmal am PC aktualisieren (↻), dann erscheinen hier deine Zahlen."}</p>

      <section class="lo-sec"><h2>Cephalon-Fragmente</h2>
        ${total(scansOf(p, "LoreFragmentScanDeco"), cephMax, "Fragmente")}
        <div class="note">Pro Mission liegt höchstens ein Fragment herum, nie in Verteidigung, Abfangen oder Archwing. Nimm einen Codex- oder Synthese-Scanner mit und schließe die Mission ab, sonst zählt der Scan nicht. Mods mit Beute-Radar zeigen Fragmente auf der Karte.</div>
        <div class="lo-gs">${d.ceph.map((g) => {
          const q = quickMission(g.p);
          return group(`c:${g.p}`, api.esc(g.p), g.l.map((x) => x.id), g.l.map((x) => box(x.id, api.esc(x.n), `${x.c} Scans`)).join(""), q ? `Kurze Mission: <a href="${api.missionHref(q[0])}">${api.esc(q[1].n)}, ${api.esc(q[1].tn)}</a>` : "");
        }).join("")}</div></section>

      <section class="lo-sec"><h2>Geschichten von Orten und Leuten</h2>
        <div class="lo-gs">${d.series.map((s) => {
          const gate = s.gate && st[s.gate].s !== "done" ? d.quests.find((q) => q.id === s.gate) : null;
          const n = s.id === "fish" && known ? ` Laut Profil hast du ${scansOf(p, "EidolonFragmentScanDeco")} von ${s.l.length} gescannt.` : "";
          return group(`s:${s.id}`, api.esc(s.n), s.l.map((x) => x.id), s.l.map((x) => box(x.id, api.esc(x.n), x.c > 1 ? `${x.c} Stück` : "")).join(""),
            `${api.esc(s.what)} <b>Wo:</b> ${api.esc(s.where)}. <b>So geht’s:</b> ${api.esc(s.how)}${n}${gate ? ` Erst nach <a href="${questHref(gate.id)}">${api.esc(gate.n)}</a>.` : ""}`);
        }).join("")}</div></section>

      <section class="lo-sec"><h2>Prex-Karten</h2><p>Sammelkarten der Warframes. Sie liegen immer an derselben Stelle.</p>
        <div class="lo-gs">${group("prex", "Alle Karten", d.prex.map((x) => `prex:${x.n}`), d.prex.map((x) => box(`prex:${x.n}`, api.esc(x.n), api.esc(x.w))).join(""))}</div></section>

      <section class="lo-sec"><h2>Somachord-Lieder</h2>${total(scansOf(p, "SongFragmentScanDeco"), 0, "Ton-Fragmente")}<p>Kleine Tonträger in den Missionen. Fertige Lieder spielst du im Orbiter ab.</p>
        <div class="lo-gs">${songPlaces.map((pl) => { const l = songs.filter((x) => x.p === pl); return group(`m:${pl}`, api.esc(pl), l.map((x) => x.id), l.map((x) => box(x.id, api.esc(x.n), `${x.c} ${x.c > 1 ? "Fragmente" : "Fragment"}`)).join("")); }).join("")}</div></section>

      <section class="lo-sec"><h2>Frame Fighter</h2>${total(scansOf(p, "FighterFragmentScanDeco"), 0, "Fragmente")}<p>Jede Figur für das Kampfspiel im Orbiter braucht Fragmente von ihrem Planeten.</p>
        <div class="lo-gs">${d.fighter.map((g) => group(`f:${g.p}`, `${api.esc(g.p)} <small>${names(g)}</small>`, g.l.map((n) => `ff:${n}`), g.l.map((n) => box(`ff:${n}`, api.esc(n))).join(""))).join("")}</div></section>${foot(d)}`;
  }

  // ---------- Anmelden und Bedienung ----------
  window.WFHWissen.register({ path: "lore", title: "Geschichte", sub: "Quests der Reihe nach, Fragmente, Zeitleiste", group: "Geschichte", keys: "quest story lore zeitleiste fragmente cephalon prex somachord frame fighter",
    hits: (a, q) => { api = a; const d = lore(); return d ? d.quests.filter((x) => `${x.n} ${x.wiki} ${x.frame || ""}`.toLowerCase().includes(q)).slice(0, 6).map((x) => ({ h: questHref(x.id), t: x.n, s: "Quest" })) : []; },
    page: guard((d, arg) => (arg === "zeit" ? timePage(d) : storyPage(d))) });
  window.WFHWissen.register({ path: "quest", title: "Quest", tile: false, group: "Geschichte", page: guard(questPage) });
  window.WFHWissen.register({ path: "fragmente", title: "Fragmente", tile: false, group: "Geschichte", page: guard(fragPage) });

  function save(kind, id, val) {
    const l = (api.state.parts.lore ||= {});
    const m = (l[kind] ||= {});
    if (val === undefined) delete m[id]; else m[id] = val;
    api.touchParts();
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest?.("[data-loq],[data-lof],[data-lospoil],[data-lomiss]");
    if (!b || !api) return;
    const { loq, lof, lospoil } = b.dataset;
    if (loq) {
      const isDone = status()[loq].s === "done";
      // Einen eigenen Haken erst zurücknehmen; ist die Quest dann immer noch erkannt, gilt "offen" ausdrücklich
      if (!isDone) save("q", loq, 1);
      else save("q", loq, questStatus(lore(), api.state.profile, { ...own().q, [loq]: undefined })[loq].s === "done" ? 0 : undefined);
    } else if (lof) save("f", lof, own().f?.[lof] ? undefined : 1);
    else if (lospoil) { revealed.add(lospoil); api.render(); }
    else { onlyMissing = !onlyMissing; api.render(); }
  });
  document.addEventListener("toggle", (e) => {
    const k = e.target.dataset?.log;
    if (k) opened[e.target.open ? "add" : "delete"](k);
  }, true);
})();
