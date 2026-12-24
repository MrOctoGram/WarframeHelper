// Offene Welten (#/welten, #/welten/cetus …): Zeiten, Ruf, was sich lohnt und welche Waffen und Warframes dort noch fehlen.
(function () {
  "use strict";
  if (!window.WFHWissen) return;
  const SYN = { CetusSyndicate: "Ostrons", QuillsSyndicate: "The Quills", SolarisSyndicate: "Solaris United", VoxSyndicate: "Vox Solaris", VentKidsSyndicate: "Ventkids",
    EntratiSyndicate: "Familie Entrati", NecraloidSyndicate: "Necraloid", EntratiLabSyndicate: "Cavia", ZarimanSyndicate: "Die Holdfasts", HexSyndicate: "The Hex" };

  function page(api, arg) {
    const d = api.load("wissen-welten");
    if (!d) return `<div class="empty">Lade …</div>`;
    const B = window.WFHBausteine(api), { esc, fmt } = api;
    const names = B.byName(), items = api.state.items || [], known = !!api.state.profile?.aff;
    const rank = (tag) => B.rankOf(tag)?.Title || 0;

    // Fehlende Items je Welt: Händler-Liste, dazu alles, was laut Fundort-Daten aus den Kopfgeldern kommt
    const cache = {};
    function missing(w) {
      if (cache[w.id]) return cache[w.id];
      const out = new Map(), rx = new RegExp(w.zone), beasts = w.tiere && new RegExp(w.tiere);
      const add = (i, from, tag, need) => { if (i && !out.has(i.id) && B.status(i).status === "missing") out.set(i.id, { i, from, tag, need: need || 0 }); };
      for (const [n, who, cost, need, tag] of w.angebote) add(names[n], `${who}: ${cost}${need ? `, Rang ${need}` : ""}`, tag, need);
      for (const i of items) {
        if (beasts && beasts.test(i.name)) add(i, "Naturschutz, Zucht beim Sohn");
        const hit = (api.state.farm?.[i.id]?.parts || []).some((p) => (p.options || []).slice(0, 6).some((o) => rx.test(o.text)));
        if (hit) add(i, w.id === "duviri" ? "Teile aus Duviri" : "Teile aus Kopfgeldern");
      }
      return cache[w.id] = [...out.values()];
    }
    const can = (m) => !known || !m.tag || rank(m.tag) >= m.need;
    const mastery = (l) => l.reduce((n, m) => n + (B.status(m.i).open || 0), 0);
    const cycle = (w) => { const c = w.cy && api.state.world?.cycles && window.WFHCycles?.now(w.cy, api.state.world.cycles[w.cy]); return c && !c.stale ? { t: c.p[1], left: WFHCycles.fmtLeft(c.left), next: c.next?.[1] } : null; };

    const W = d.welten, w = W.find((x) => x.id === arg);
    const nav = B.tabs("welten", [["", "Überblick"], ...W.map((x) => { const n = missing(x).length; return [x.id, x.n, n ? `${n} fehlen` : "alles da"]; })], w ? w.id : "");
    const head = B.head("Welt & Missionen", w ? w.n : "Offene Welten", w ? `${w.ort}. Lohnt sich für: ${w.lohnt}.` : "Sechs Gebiete mit eigenem Ruf, eigenen Händlern und eigenen Waffen. Hier siehst du, wo für dich noch am meisten liegt.");

    function overview() {
      const l = W.map((x) => ({ x, m: missing(x) })).sort((a, b) => mastery(b.m) - mastery(a.m));
      return `<h2>Wo sich ein Besuch für dich lohnt</h2><div class="m sub">Sortiert nach der Mastery, die dir dort noch fehlt.</div>
        <div class="wcards">${l.map(({ x, m }, k) => { const c = cycle(x), now = m.filter(can).length; return `<a class="wcard${!k && m.length ? " now" : ""}" href="#/welten/${x.id}"><h3>${esc(x.n)}</h3>
          <span class="big">${m.length ? `+${fmt(mastery(m))} Mastery` : "alles da"}</span>
          <span class="m">${m.length ? `${m.length} fehlen${known ? `, für ${now === m.length ? "alle" : now} reicht dein Rang` : ""}` : esc(x.ort)}${c ? ` · gerade ${esc(c.t)}, noch ${esc(c.left)}` : ""}</span>
          <span>${esc(x.lohnt)}</span></a>`; }).join("")}</div>
        ${B.blocks([{ h: "Ruf aufbauen, egal wo" }, { list: [
          "Jedes Syndikat hat ein eigenes Tageslimit. Es steigt mit deinem Meisterschaftsrang. Wie viel heute noch geht, zeigen die [Syndikate](#/syndikate).",
          "Für jeden Rangaufstieg brauchst du zusätzlich Rohstoffe aus dem Gebiet. Schau beim Händler nach, bevor du losziehst.",
          "Kopfgelder lohnen sich mehr, wenn du die Bonusziele schaffst.",
          "Ist ein Syndikat auf Rang 5, kannst du weiter Ansehen sammeln und es für Waffen und Teile ausgeben."] }])}`;
    }

    // Querverweise auf Fische, Bergbau, Tiere und die Syndikat-Seiten
    const REG = { cetus: "poe", fortuna: "vallis", deimos: "deimos" };
    const more = (w) => {
      const l = [...(REG[w.id] ? [["fische", "Fische"], ["bergbau", "Bergbau"], ["tiere", "Tiere"]].map(([p, t]) => [`#/${p}/${REG[w.id]}`, t]) : []), ...w.syn.map((t) => [`#/syndikat/${t}`, `Angebote: ${SYN[t] || t}`])];
      return l.length ? `<div class="linkrow small">${l.map(([h, t]) => `<a class="pill" href="${h}">${esc(t)}</a>`).join("")}</div>` : "";
    };

    function world() {
      const m = missing(w).sort((a, b) => can(b) - can(a) || a.need - b.need), c = cycle(w);
      const now = m.filter(can), later = m.filter((x) => !can(x));
      const grid = (l) => `<div class="wwg">${l.map((x) => B.weapon(x.i, x.from)).join("")}</div>`;
      const mr = api.state.profile?.mr || 0;
      return `${c ? `<div class="note">Gerade: <b>${esc(c.t)}</b>, noch ${esc(c.left)}${c.next ? `. Danach: ${esc(c.next)}` : ""}.</div>` : ""}
        ${B.reqs(w.req.map(([k, t]) => [k === "mr14" ? mr >= 14 : k, t]))}
        ${known && w.syn.length ? `<h2>Dein Ruf</h2><div class="wfacts">${w.syn.map((t) => { const a = B.rankOf(t); return `<div><small>${esc(SYN[t] || t)}</small><span>${a ? `Rang ${a.Title || 0}${(a.Title || 0) >= 5 ? ", höchster Rang" : " von 5"}` : "noch nicht begonnen"}</span></div>`; }).join("")}</div>` : ""}
        ${more(w)}
        <h2>Was dir hier fehlt</h2>${m.length ? `<div class="m sub">${m.length} Items, zusammen +${fmt(mastery(m))} Mastery.</div>${now.length ? grid(now) : ""}${later.length ? `<h3>Dafür brauchst du erst einen höheren Rang</h3>${grid(later)}` : ""}` : `<div class="note">Hier hast du alles, was Mastery bringt.</div>`}
        ${B.blocks(w.blocks)}${B.sources(w.quellen)}`;
    }
    return head + nav + (w ? world() : overview());
  }

  window.WFHWissen.register({ path: "welten", group: "Welt & Missionen", title: "Offene Welten", sub: "Cetus bis Duviri: Ruf und Beute",
    keys: "cetus ebenen eidolon fortuna orbis tal vallis deimos cambion necralisk entrati sanctum cavia zariman holdfasts höllvania hex 1999 duviri kullervo ansehen kopfgeld bounty zaw kitgun moa", icon: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>', page });

  // Hinweis auf der Item-Seite: Woher kommt eine Waffe oder ein Warframe, wenn sie beim Händler oder Widersacher liegt?
  window.WFHWissen.woher = (api, i) => {
    const B = window.WFHBausteine(api), out = [], N = window.WFHWochen;
    const link = (href, t) => `<a class="lk" href="${href}">${api.esc(t)}</a>`;
    const glast = /^Tenet (Agendus|Exec|Grigori|Livia|Ferrox)$/.test(i.name);
    if (/^Kuva /.test(i.name)) out.push(`Kommt von einem Kuva Lich. ${link("#/lich/kuva", "Schritt für Schritt")}`);
    else if (glast) out.push(`Bei Ergo Glast im Relais für 40 korrumpierte Holoschlüssel. ${link("#/lich/schwestern", "So bekommst du sie")}`);
    else if (/^Tenet /.test(i.name)) out.push(`Kommt von einer Schwester von Parvos. ${link("#/lich/schwestern", "Schritt für Schritt")}`);
    else if (/^(Dual )?Coda /.test(i.name)) {
      const c = N.coda(), now = c.weapons.includes(i.name);
      out.push(`Bei Eleanor in Höllvania für 10 lebende Herzzellen, ${now ? `gerade im Angebot (bis ${B.date(c.to)})` : `wieder ab ${B.date(c.to)}`}. ${link("#/lich/coda", "So bekommst du sie")}`);
    } else {
      const w = api.load("wissen-welten");
      for (const x of w ? w.welten : []) for (const [n, who, cost, need] of x.angebote) if (n === i.name) out.push(`${api.esc(who)}: ${api.esc(cost)}${need ? `, ab Rang ${need}` : ""}. ${link(`#/welten/${x.id}`, `Mehr zu ${x.n}`)}`);
    }
    return out.length ? `<div class="note"><b>So bekommst du es:</b> ${out.join("<br>")}</div>` : "";
  };
})();
