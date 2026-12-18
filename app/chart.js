// Sternenkarte & Kalender (Dez 2026).
// - #/sternenkarte: welche Knoten du schon geschafft hast (normal und Stahlpfad), aus "Missions" im Profil.
// - #/kalender: was die nächsten 7 Tage kommt (Resets, Baro, Varzia, Nightwave, Schiedsgerichte), nach Tagen.
// - Relikt-Runde: Text für den Rekrutierungs-Chat im Spiel (auf der Relikt-Seite).
window.WFH_CHART = function (api) {
  "use strict";
  const { state, esc, fmt } = api;
  const SKIP_TYPES = /^MT_(PVP|PVPVE)$/;
  const NO_SP = /Proxima|Duviri|Sanctuary|Dunkle Spiegelung|Zariman/;
  const typeDe = (n) => (n.t === "MT_RAILJACK" ? "Railjack" : /^MT_/.test(n.tn || "") ? "" : n.tn || "");
  const regionOf = (n) => (n.n.match(/\(([^)]+)\)$/) || [])[1] || "Sonstiges";
  const ORDER = ["Merkur", "Venus", "Erde", "Lua", "Mars", "Phobos", "Deimos", "Ceres", "Jupiter", "Europa", "Saturn", "Uranus", "Neptun", "Pluto", "Sedna", "Eris", "Void", "Kuva Festung", "Zariman", "Höllvania", "Duviri"];

  // ---------- Sternenkarte ----------
  function star() {
    const nodes = state.missions?.nodes;
    const done = state.profile?.missions;
    if (!nodes || !done) return null;
    const groups = {};
    for (const [k, n] of Object.entries(nodes)) {
      if (SKIP_TYPES.test(n.t || "")) continue;
      const g = regionOf(n);
      const x = (groups[g] ||= { name: g, nodes: [], done: 0, sp: 0, spMax: 0 });
      const m = done[k];
      const ok = !!(m && (m.c > 0 || m.sp > 0));
      const sp = !!(m && m.sp > 0);
      const canSp = !NO_SP.test(g) && n.t !== "MT_RAILJACK";
      x.nodes.push({ k, n, ok, sp, canSp });
      if (ok) x.done++;
      if (canSp) { x.spMax++; if (sp) x.sp++; }
    }
    const list = Object.values(groups).sort((a, b) => {
      const ia = ORDER.indexOf(a.name), ib = ORDER.indexOf(b.name);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.name.localeCompare(b.name, "de");
    });
    const sum = list.reduce((s, g) => ({ n: s.n + g.nodes.length, d: s.d + g.done, sp: s.sp + g.sp, spMax: s.spMax + g.spMax }), { n: 0, d: 0, sp: 0, spMax: 0 });
    return { list, sum };
  }
  const ring = (v, max, label, cls = "") => {
    const p = max ? v / max : 0;
    const C = 2 * Math.PI * 26;
    return `<div class="ch-ring ${cls}"><svg viewBox="0 0 64 64" aria-hidden="true"><circle cx="32" cy="32" r="26" class="bg"/><circle cx="32" cy="32" r="26" class="fg" stroke-dasharray="${(p * C).toFixed(1)} ${C.toFixed(1)}"/></svg>
      <div><b>${Math.round(p * 100)} %</b><small>${label}</small><span class="m">${fmt(v)} / ${fmt(max)}</span></div></div>`;
  };
  let showDone = false;
  function starPage() {
    const s = star();
    const head = `<div class="hero"><div class="kicker">Komplettierung</div><h1 class="ptitle">Sternenkarte</h1>`;
    if (!s) return `${head}<div class="m sub">${state.profile && !state.profile.missions ? "Dein Profil-Stand ist noch vom alten Format. Einmal am PC aktualisieren (↻)." : "Lade Missions-Daten …"}</div></div>`;
    const open = s.list.filter((g) => g.done < g.nodes.length);
    const spOpen = s.list.filter((g) => g.spMax && g.sp < g.spMax);
    const card = (g) => {
      const miss = g.nodes.filter((x) => !x.ok);
      const spMiss = g.nodes.filter((x) => x.ok && x.canSp && !x.sp);
      const full = !miss.length;
      return `<section class="ch-planet${full ? " full" : ""}"><header><b>${esc(g.name)}</b><span class="m">${g.done}/${g.nodes.length}${g.spMax ? ` · Stahlpfad ${g.sp}/${g.spMax}` : ""}</span></header>
        <div class="ch-bars"><i style="width:${((g.done / g.nodes.length) * 100).toFixed(1)}%"></i>${g.spMax ? `<s style="width:${((g.sp / g.spMax) * 100).toFixed(1)}%"></s>` : ""}</div>
        ${miss.length ? `<div class="ch-nodes">${miss.map((x) => `<a class="pill" href="${api.missionHref(x.k)}">${esc(x.n.n.replace(/ \([^)]+\)$/, ""))}<small>${esc(typeDe(x.n))}</small></a>`).join("")}</div>` : `<div class="m">Alles geschafft.</div>`}
        ${showDone && spMiss.length ? `<details class="ch-sp"><summary>${spMiss.length} noch nicht im Stahlpfad</summary><div class="ch-nodes">${spMiss.map((x) => `<a class="pill" href="${api.missionHref(x.k)}">${esc(x.n.n.replace(/ \([^)]+\)$/, ""))}</a>`).join("")}</div></details>` : ""}</section>`;
    };
    const shown = showDone ? s.list : open;
    return `${head}<div class="m sub">Aus deinem Profil: jeder Knoten, den du mindestens einmal geschafft hast. Offene Knoten geben auch Mastery (Sternenkarte zählt für den MR).</div></div>
      <div class="ch-rings">${ring(s.sum.d, s.sum.n, "Sternenkarte")}${ring(s.sum.sp, s.sum.spMax, "Stahlpfad", "sp")}</div>
      <div class="ch-tools"><label class="check"><input type="checkbox" id="ch-all" ${showDone ? "checked" : ""}> Auch fertige Gebiete und offene Stahlpfad-Knoten zeigen</label></div>
      ${shown.length ? `<div class="ch-grid">${shown.map(card).join("")}</div>` : `<div class="note ok">Alle Knoten der Sternenkarte geschafft${spOpen.length ? `. Im Stahlpfad fehlen noch ${s.sum.spMax - s.sum.sp}.` : "."}</div>`}
      <div class="m">Railjack-, Duviri- und Zariman-Knoten haben keinen eigenen Stahlpfad-Zähler. Conclave zählt nicht.</div>`;
  }
  function starSummary() {
    const s = star();
    return s ? `${s.sum.d}/${s.sum.n} Knoten · Stahlpfad ${s.sum.sp}/${s.sum.spMax}` : "";
  }

  // ---------- Kalender ----------
  const DAY = 864e5;
  const berlinDay = (t) => new Date(t).toLocaleDateString("de-DE", { timeZone: "Europe/Berlin", weekday: "long", day: "numeric", month: "long" });
  const berlinTime = (t) => new Date(t).toLocaleTimeString("de-DE", { timeZone: "Europe/Berlin", hour: "2-digit", minute: "2-digit" });
  function calEvents(now = Date.now()) {
    const ev = [];
    const until = now + 7 * DAY;
    const add = (t, kind, title, sub, href) => { if (t >= now - 3600e3 && t <= until) ev.push({ t, kind, title, sub, href }); };
    // Resets: täglich 0 Uhr UTC, wöchentlich Montag 0 Uhr UTC
    const d0 = Math.floor(now / DAY) * DAY;
    for (let i = 1; i <= 7; i++) {
      const t = d0 + i * DAY;
      const monday = new Date(t).getUTCDay() === 1;
      if (i > 1 && !monday) continue;
      add(t, monday ? "week" : "day", monday ? "Wochen-Reset" : "Tages-Reset", monday ? "Archon-Jagd, Circuit, Teshin, Nightwave-Wochenaufgaben, Archimedea neu" : "Sortie, Tages-Ansehen, Tagesaufgaben neu (jeden Tag um diese Zeit)", "#/heute");
    }
    const w = state.world || {};
    const vt = w.voidTrader;
    if (vt?.activation) {
      const a = new Date(vt.activation).getTime(), e = new Date(vt.expiry).getTime();
      if (a > now) add(a, "baro", "Baro Ki'Teer kommt", vt.location || "", "#/live");
      else add(e, "baro", "Baro Ki'Teer geht", vt.location || "", "#/live");
    }
    if (w.vaultTrader?.expiry) add(new Date(w.vaultTrader.expiry).getTime(), "varzia", "Varzia wechselt ihr Angebot", "Prime Resurgence", "#/live");
    if (w.nightwave?.expiry) add(new Date(w.nightwave.expiry).getTime(), "nw", "Nightwave-Saison endet", "", "#/heute");
    const arbys = api.arbys?.() || [];
    const nodes = state.missions?.nodes || {};
    for (const [s, k] of arbys) {
      const n = nodes[k];
      if (!n || !/MT_(SURVIVAL|DEFENSE)$/.test(n.t || "")) continue;
      add(s * 1000, "arb", `Schiedsgericht: ${n.n}`, `${n.tn || ""} · dein Missionstyp`, api.missionHref(k));
    }
    return ev.sort((a, b) => a.t - b.t);
  }
  const KIND_ICON = { day: "☀", week: "⟳", baro: "◆", varzia: "✦", nw: "☾", arb: "⚔" };
  function calPage() {
    api.loadArbys?.();
    const ev = calEvents();
    const byDay = new Map();
    for (const e of ev) { const k = berlinDay(e.t); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(e); }
    const hasArb = ev.some((e) => e.kind === "arb");
    return `<div class="hero"><div class="kicker">Kalender</div><h1 class="ptitle">Die nächsten 7 Tage</h1>
        <div class="m sub">Resets, Händler und Schiedsgerichte in deinen Missionstypen (Überleben, Verteidigung). Zeiten in deiner Zeit.</div></div>
      ${state.world ? "" : `<div class="note">Weltzustand lädt noch, Baro und Varzia erscheinen gleich.</div>`}
      ${hasArb ? "" : `<div class="m">Schiedsgerichts-Zeitplan lädt …</div>`}
      <div class="ch-cal">${[...byDay].map(([day, list]) => `<section><h2>${esc(day)}</h2><ol>${list.map((e) => `<li class="k-${e.kind}"><a href="${e.href || "#/kalender"}">
        <time>${berlinTime(e.t)}</time><span class="ch-ic">${KIND_ICON[e.kind] || "•"}</span><div><b>${esc(e.title)}</b>${e.sub ? `<div class="m">${esc(e.sub)}</div>` : ""}</div></a></li>`).join("")}</ol></section>`).join("")}</div>`;
  }
  function nextEventLine() {
    const e = calEvents().find((x) => x.t > Date.now() && x.kind !== "day");
    return e ? `${e.title.replace(/^Schiedsgericht: /, "Schiedsgericht ")} · ${berlinDay(e.t).split(",")[0]} ${berlinTime(e.t)}` : "";
  }

  // ---------- Relikt-Runde ----------
  const REFINE = { 0: "Intakt", 1: "Außergewöhnlich", 2: "Makellos", 3: "Strahlend" };
  function squadHtml(name, needed) {
    const want = (needed || []).slice(0, 2).join(", ");
    return `<div class="ch-squad"><div><b>Mitspieler suchen</b><div class="m">Kopiert einen Text für den Rekrutierungs-Chat im Spiel. Alle öffnen das gleiche Relikt, jeder wählt am Ende aus 4 Belohnungen.</div></div>
      <div class="ch-squad-row"><select id="ch-ref" aria-label="Veredelung">${Object.entries(REFINE).map(([k, v]) => `<option value="${k}"${k === "3" ? " selected" : ""}>${v}</option>`).join("")}</select>
      <button class="btn small" data-squad="${esc(name)}" data-want="${esc(want)}">Text kopieren</button></div></div>`;
  }
  function squadText(name, ref, want) {
    const r = Number(ref);
    const short = r === 3 ? "Radshare" : r === 0 ? "Intakt" : REFINE[r];
    return `H [${name} Relic] ${short} 1/4`;
  }

  document.addEventListener("change", (e) => {
    if (e.target.id === "ch-all") { showDone = e.target.checked; api.render(); }
  });
  document.addEventListener("click", async (e) => {
    const b = e.target.closest?.("[data-squad]");
    if (!b) return;
    const txt = squadText(b.dataset.squad, document.getElementById("ch-ref")?.value ?? 3, b.dataset.want);
    try { await navigator.clipboard.writeText(txt); b.textContent = "Kopiert ✓"; } catch { prompt("Text zum Kopieren:", txt); }
    setTimeout(() => { b.textContent = "Text kopieren"; }, 2500);
  });

  return { starPage, starSummary, calPage, calEvents, nextEventLine, squadHtml, squadText };
};
