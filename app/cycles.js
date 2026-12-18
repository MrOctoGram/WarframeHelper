// Tag/Nacht-Zyklen der offenen Welten als farbige Leisten (Plan am PC, Heute, PC-Seitenleiste).
// Daten: api.warframestat.us (cetusCycle, vallisCycle, cambionCycle, duviriCycle). Läuft eine Phase ab,
// rechnet die Leiste für Cetus/Cambion und Orb-Vallis selbst weiter, bis neue Daten kommen.
(function () {
  "use strict";
  const MIN = 60000;
  // Phasen in Spielreihenfolge mit Dauer
  const WORLDS = {
    cetus: { n: "Cetus", ph: [["day", "Tag", 100 * MIN, "day"], ["night", "Nacht", 50 * MIN, "night"]] },
    vallis: { n: "Orb-Vallis", ph: [["warm", "Warm", 400000, "warm"], ["cold", "Kalt", 20 * MIN, "cold"]] },
    cambion: { n: "Cambion-Drift", short: "Cambion", ph: [["fass", "Fass", 100 * MIN, "fass"], ["vome", "Vome", 50 * MIN, "vome"]] },
    duviri: { n: "Duviri", ph: [["joy", "Freude", 120 * MIN, "joy"], ["anger", "Zorn", 120 * MIN, "anger"], ["envy", "Neid", 120 * MIN, "envy"], ["sorrow", "Kummer", 120 * MIN, "sorrow"], ["fear", "Angst", 120 * MIN, "fear"]], noRoll: true },
  };
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  // Nur das Nötige aus dem Weltzustand behalten
  function slim(d) {
    const one = (c, st) => c && c.expiry ? { s: String(st || c.state || "").toLowerCase(), e: c.expiry } : null;
    return {
      cetus: one(d.cetusCycle, d.cetusCycle && (d.cetusCycle.isDay ? "day" : "night")),
      vallis: one(d.vallisCycle, d.vallisCycle && (d.vallisCycle.isWarm ? "warm" : "cold")),
      cambion: one(d.cambionCycle, d.cambionCycle && (/vome/i.test(d.cambionCycle.state || d.cambionCycle.active || "") ? "vome" : "fass")),
      duviri: one(d.duviriCycle),
    };
  }

  // Aktuelle Phase, Restzeit und Anteil (0..1) – bei abgelaufenen Daten selbst weiterrechnen
  function now(key, c) {
    const w = WORLDS[key];
    if (!c || !w) return null;
    let i = Math.max(0, w.ph.findIndex((p) => p[0] === c.s));
    let end = Date.parse(c.e);
    const t = Date.now();
    if (!(end > 0)) return null;
    if (end <= t) {
      if (w.noRoll) return { w, p: w.ph[i], left: 0, frac: 1, stale: true };
      let guard = 0;
      while (end <= t && guard++ < 500) { i = (i + 1) % w.ph.length; end += w.ph[i][2]; }
    }
    const p = w.ph[i];
    const left = end - t;
    return { w, p, left, frac: Math.min(1, Math.max(0, 1 - left / p[2])), next: w.ph[(i + 1) % w.ph.length] };
  }

  function fmtLeft(ms) {
    const m = Math.ceil(ms / MIN);
    if (m < 60) return `${m} Min.`;
    const h = Math.floor(m / 60), r = m % 60;
    return r ? `${h} Std. ${r} Min.` : `${h} Std.`;
  }

  function rows(cyc, mini) {
    if (!cyc) return "";
    return Object.keys(WORLDS).map((k) => {
      const x = now(k, cyc[k]);
      if (!x) return "";
      const label = x.stale ? "wechselt gerade" : `${mini ? "" : "noch "}${fmtLeft(x.left)}`;
      const name = mini && x.w.short ? x.w.short : x.w.n;
      return `<div class="cy" data-cy="${k}" title="${esc(x.w.n)}: ${esc(x.p[1])}${x.next && !x.stale ? `, danach ${esc(x.next[1])}` : ""}">
        <span class="cyn">${esc(name)}</span><span class="cyt c-${x.p[3]}"><i style="width:${(x.frac * 100).toFixed(1)}%"></i></span>
        <span class="cyv"><b>${esc(x.p[1])}</b> <em>${label}</em></span></div>`;
    }).join("");
  }

  // Ganze Karte (Plan-Seitenspalte, Heute); ohne Daten ein Ladeplatzhalter
  function card(world, opts = {}) {
    const cyc = world && world.cycles;
    if (world && !cyc) return ""; // alter Zwischenspeicher ohne Zyklen
    if (!cyc && window.WFH_WORLD_ERR) return `<section class="side-card cycles${opts.cls ? " " + opts.cls : ""}"><h2>Welt jetzt</h2><div class="m">Weltdaten gerade nicht erreichbar. <button class="mini" data-worldretry>Nochmal versuchen</button></div></section>`;
    const body = cyc ? rows(cyc) : `<i class="sk"></i><i class="sk"></i><i class="sk s"></i>`;
    return `<section class="side-card cycles${cyc ? "" : " skel"}${opts.cls ? " " + opts.cls : ""}"${cyc ? "" : ' aria-busy="true"'}><h2>Welt jetzt</h2><div class="cyc" data-cyc>${body}</div></section>`;
  }
  // Kompakt für die PC-Seitenleiste
  function mini(world) {
    const cyc = world && world.cycles;
    return cyc ? `<div class="cyc mini" data-cyc="mini">${rows(cyc, true)}</div>` : "";
  }

  // Alle 20 s die Leisten auffrischen, ohne die Seite neu zu zeichnen
  let last = null;
  function tick(world) { last = world || last; }
  setInterval(() => {
    if (!last || !last.cycles || document.visibilityState !== "visible") return;
    document.querySelectorAll("[data-cyc]").forEach((el) => { el.innerHTML = rows(last.cycles, el.dataset.cyc === "mini"); });
  }, 20000);

  window.WFHCycles = { slim, card: (w, o) => { tick(w); return card(w, o); }, mini: (w) => { tick(w); return mini(w); }, now, fmtLeft };
})();
