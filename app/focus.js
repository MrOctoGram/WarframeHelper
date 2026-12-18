// WarframeHelper: Fokus und Intrinsics (#/fokus). Aus app.js ausgelagert (Dez 2026, erste Etappe der Aufteilung).
// app.js ruft window.WFH_FOCUS(api) einmal auf und bekommt { render, intrinsicsInfo, progressCardHtml, cycleFocus, FOCUS_SCHOOLS }.
window.WFH_FOCUS = (api) => {
  "use strict";
  const { state, escapeHtml, fmt, touchParts, sellSummary } = api;
  const $ = (sel) => document.querySelector(sel);

  // ---------- Fokus und Intrinsics ----------
  // Railjack- und Drifter-Intrinsics stehen im Profil (PlayerSkills); Fokus-Knoten nicht, die pflegst du grob von Hand
  // (owned-parts.json: focus {"Schule|Knoten": 1 frei, 2 max, 3 Way-Bound gelöst}).
  const RJ_SCHOOLS = [ // offizielle deutsche Namen und Freischaltungen aus warframe-public-export-plus (dict.de)
    { k: "LPS_TACTICAL", n: "Taktiken", r: ["Taktisches System", "Fähigkeiten-Kinese und Aufseher", "Kommando-Link", "Rückruf-Teleport", "Necramech Einsatz", "Taktische Effizienz", "Taktische Reaktion", "Archwing Taktischer Blink und Necramech Abklingzeit", "Schnelle Taktiken", "Gruppen-Teleport"] },
    { k: "LPS_PILOTING", n: "Steuerung", r: ["Boost", "Vektor-Manöver", "Vektor-Umgehung", "Drift-Manöver", "Geschickter Plünderer", "Enter-Störer", "Necramech Eile", "Aeronaut", "Ramm-Geschwindigkeit", "Railjack Blink"] },
    { k: "LPS_GUNNERY", n: "Kampfmanöver", r: ["Elektrisierte Läufe", "Phantomauge", "Archwing-Schleuder", "Archwing Wut", "Necramech Wut", "Kalter Auslöser", "Fortgeschrittene Kampfmanöver", "Rachsüchtiger Archwing", "Kühlkörper-Wechsel", "Zielreflex"] },
    { k: "LPS_ENGINEERING", n: "Technik", r: ["Angewandtes Omni", "Schnelle Unterstützung", "Bewaffnungs-Werkstätte", "Kuppelladung-Werkstätte", "Optimierte Werkstätte", "Werkstätten-Beschleuniger", "Vollständige Optimierung", "Wachsamer Archwing", "Wachsamer Necramech", "Anastasi"] },
    { k: "LPS_COMMAND", n: "Kommando", r: ["1. Crew-Mitglied", "Kompetenzgewinn", "2. Crew-Mitglied", "Kompetenzgewinn", "3. Crew-Mitglied", "Kompetenzgewinn", "Kompetenz-Umschulung", "Ungewöhnliche Crew-Mitglieder", "Auf Abruf", "Elite Crew-Mitglieder"] },
  ];
  const RJ_COST = (rank) => 2 ** (rank - 1); // Rang 1 kostet 1 Punkt, Rang 10 kostet 512
  // Drifter: Namen der Klassen und Stufen sind Claudes Übersetzung (nicht in den Spieldaten), Kosten laut Wiki
  const DR_SCHOOLS = [
    { k: "LPS_DRIFT_COMBAT", n: "Kampf", r: { 1: "+10 % Schaden je Dekret", 3: "Transferenz-Woge", 7: "Waffenmeister (+20 % Krit-Chance)", 9: "Muskelmasse (+25 % Schaden, auch außerhalb Duviri)", 10: "Überwältigende Fähigkeiten" } },
    { k: "LPS_DRIFT_RIDING", n: "Reiten", r: { 1: "Kaithe rufen", 3: "Hufstampfer", 4: "Schnellreise in Duviri", 6: "150 Overguard beim Absteigen", 9: "Kaithe in Erkundungs-Missionen (auch außerhalb Duviri)", 10: "Zu anderen Driftern reisen" } },
    { k: "LPS_DRIFT_OPPORTUNITY", n: "Gelegenheit", r: { 1: "4 Dekrete zur Wahl", 2: "6 Waffen zur Wahl", 3: "Gratis-Dekret zu Beginn", 4: "4 Warframes zur Wahl", 6: "Dekrete 3× neu würfeln", 7: "8 Waffen zur Wahl", 9: "Bonus auch außerhalb Duviri", 10: "Stalker spielbar" } },
    { k: "LPS_DRIFT_ENDURANCE", n: "Ausdauer", r: { 1: "+25 Gesundheit je Dekret", 3: "+1 Wiederbelebung", 5: "+50 % Gesundheit", 8: "+1 Wiederbelebung", 9: "Bonus auch außerhalb Duviri", 10: "Tod überlisten" } },
  ];
  const DR_COST = [20, 25, 30, 45, 65, 90, 125, 160, 205, 255];
  const INTR_MASTERY = 1500; // Mastery je Intrinsics-Rang (Railjack und Drifter)
  const FOCUS_SCHOOLS = [
    { k: "AP_ATTACK", n: "Madurai", what: "Schaden", main: ["Phoenix Talons", "Power Transfer", "Void Strike", "Void Fuel", "Contamination Wave", "Distilled Contamination", "Chained Sling", "Sling Strength", "Inner Gaze", "Eternal Gaze"], wb: ["Inner Gaze", "Eternal Gaze"], tauron: ["Thara Tauron Strike", "Rain of Arrows", "Surging Storm", "Downpour", "Overwhelming Power"] },
    { k: "AP_DEFENSE", n: "Vazarin", what: "Heilen und Schützen", main: ["Mending Unity", "Mending Soul", "Enduring Tides", "Rejuvenating Tides", "Guardian Shell", "Guardian Break", "Void Snare", "Protective Sling", "Void Regen", "Squad Regen"], wb: ["Enduring Tides", "Rejuvenating Tides"], tauron: ["Nidri Tauron Strike", "Rift Waters", "Eroding Rapids", "Deathless Currents", "Swelling Deluge"] },
    { k: "AP_TACTIC", n: "Naramon", what: "Nahkampf und Combo", main: ["Power Spike", "Affinity Spike", "Mind Step", "Far Sling", "Void Levitation", "Lethal Levitation", "Sling Stun", "Killer's Rush", "Opening Slam", "Amp Spike"], wb: ["Mind Step", "Far Sling"], tauron: ["Vexoric Tauron Strike", "Astral Cut", "Spectral Blades", "Flowing Strikes", "Hungering Blades"] },
    { k: "AP_POWER", n: "Zenurik", what: "Energie für Fähigkeiten", main: ["Energy Pulse", "Inner Might", "Void Siphon", "Void Flow", "Wellspring", "Hardened Wellspring", "Temporal Drag", "Temporal Shot", "Disarming Sling", "No Quarter"], wb: ["Void Siphon", "Void Flow"], tauron: ["Lorak Tauron Strike", "Prismatic Beam", "Spectral Pages", "Boundless Energy", "Brilliant Insight"] },
    { k: "AP_WARD", n: "Unairu", what: "Rüstung und Überleben", main: ["Poise", "Stone Skin", "Last Gasp", "Vengeance", "Magnetic Flare", "Magnetic Boost", "Caustic Strike", "Unairu Wisp", "Reinforced Return", "Static Purge"], wb: ["Last Gasp", "Vengeance"], tauron: ["Cogron Tauron Strike", "Sundered Bounty", "Seismic Impact", "Tempered Benison", "Great Quake"] },
  ];
  const LENS_SCHOOL = { Attack: "Madurai", Defense: "Vazarin", Tactic: "Naramon", Power: "Zenurik", Ward: "Unairu" };
  const SLOT_DE = { Suits: "Warframe", LongGuns: "Primär", Pistols: "Sekundär", Melee: "Nahkampf" };
  function lensName(path) {
    const m = /Focus\/(Attack|Defense|Tactic|Power|Ward)?Lens(Greater|Lua|Ostron)?$/.exec(path || "");
    if (!m) return "Fokuslinse";
    const s = m[1] ? LENS_SCHOOL[m[1]] : "";
    const pre = { Greater: "Stärkere", Lua: "Lua", Ostron: "Eidolon" }[m[2]] || "";
    return s ? `${pre ? pre + " " : ""}${s}-Linse` : `${pre ? pre + " " : ""}Fokuslinse`;
  }
  const focusState = (school, node) => state.parts.focus?.[`${school}|${node}`] || 0;
  function cycleFocus(school, node, wb) {
    const k = `${school}|${node}`;
    const next = (focusState(school, node) + 1) % (wb ? 4 : 3);
    state.parts.focus ||= {};
    if (next) state.parts.focus[k] = next; else delete state.parts.focus[k];
    touchParts();
  }
  function intrinsicsInfo() {
    const sk = state.profile?.skills;
    if (!sk) return null;
    const rj = RJ_SCHOOLS.map((s) => ({ ...s, rank: Math.min(10, sk[s.k] || 0) }));
    const dr = DR_SCHOOLS.map((s) => ({ ...s, rank: Math.min(10, sk[s.k] || 0) }));
    const ranks = [...rj, ...dr].reduce((t, s) => t + s.rank, 0);
    return { rj, dr, rjPts: Math.floor((sk.LPP_SPACE || 0) / 1000), drPts: Math.floor((sk.LPP_DRIFTER || 0) / 1000), ranks, max: 90, open: (90 - ranks) * INTR_MASTERY };
  }
  function focusProgress(f) {
    const main = f.main.reduce((t, n) => t + Math.min(2, focusState(f.n, n)), 0);
    return { main, mainMax: 20, wb: f.wb.filter((n) => focusState(f.n, n) === 3).length, tauron: f.tauron.filter((n) => focusState(f.n, n) === 2).length, pct: Math.round((main / 20) * 100) };
  }
  // Kleine Karte für Plan und Seitenleiste
  function progressCardHtml() {
    const x = intrinsicsInfo();
    const sell = state.farm && state.relics ? sellSummary() : null;
    const rows = [];
    if (sell && (sell.plat || sell.duc)) rows.push(`<a class="prow2" href="#/sell"><span>Verkaufen statt horten</span><b>${sell.plat ? `≈ ${fmt(sell.plat)} Pl.` : `${fmt(sell.duc)} Dukaten`}</b></a>`);
    if (x) rows.push(`<a class="prow2" href="#/fokus"><span>Intrinsics</span><b>${x.ranks} / ${x.max} Ränge${x.open ? ` · +${fmt(x.open)} Mastery offen` : ""}</b></a>`);
    const fs = FOCUS_SCHOOLS.find((f) => f.k === state.profile?.focusSchool);
    rows.push(`<a class="prow2" href="#/fokus"><span>Fokus</span><b>${fs ? `aktiv: ${fs.n}` : "Schulen eintragen"}</b></a>`);
    return `<section class="side-card progress-card"><h2>Platin und Fortschritt</h2>${rows.join("")}</section>`;
  }
  function renderFocus() {
    const el = $("#fokus");
    if (!el) return;
    const x = intrinsicsInfo();
    const pips = (rank, max = 10) => `<span class="pips">${Array.from({ length: max }, (_, k) => `<i class="${k < rank ? "on" : ""}"></i>`).join("")}</span>`;
    let rjHtml = `<div class="m">Im gespeicherten Profil fehlen die Intrinsics. Tipp oben auf ↻, dann lädt die App sie neu.</div>`, drHtml = "";
    if (x) {
      const rjNeed = (s) => (s.rank < 10 ? RJ_COST(s.rank + 1) : 0);
      const rjNext = x.rj.filter((s) => s.rank < 10).sort((a, b) => a.rank - b.rank)[0];
      const rjLeft = x.rj.reduce((t, s) => t + (1023 - (2 ** s.rank - 1)), 0);
      rjHtml = `<div class="ihead"><div><b>${x.rj.reduce((t, s) => t + s.rank, 0)}</b> / 50 Ränge</div><div class="ipts">${fmt(x.rjPts)} Punkte frei</div></div>
        ${x.rj.map((s) => { const need = rjNeed(s), ok = need && x.rjPts >= need;
          return `<div class="irow${ok ? " can" : ""}"><div class="in"><b>${s.n}</b>${pips(s.rank)}<span class="rk">${s.rank}</span></div>
          <div class="m">${s.rank < 10 ? `Rang ${s.rank + 1}: ${escapeHtml(s.r[s.rank])} · ${need} Punkte${ok ? ` <span class="vchip v-sell">jetzt möglich</span>` : ""}` : "Maximal ✓"}</div></div>`; }).join("")}
        <div class="m">${rjNext ? `Günstigster nächster Rang: <b>${rjNext.n} ${rjNext.rank + 1}</b> für ${rjNeed(rjNext)} Punkte${x.rjPts < rjNeed(rjNext) ? `, dir fehlen noch ${rjNeed(rjNext) - x.rjPts}` : ", geht jetzt (am Railjack-Konfigurator im Dock)"}. ` : ""}Bis alles auf 10 steht: ${fmt(rjLeft)} Punkte. Jeder Rang kostet doppelt so viel wie der vorige; 1 Punkt = 1.000 Intrinsics-Erfahrung (10 % der Railjack-Affinität, Reparaturen zählen extra).</div>`;
      const drNext = x.dr.filter((s) => s.rank < 10).sort((a, b) => DR_COST[a.rank] - DR_COST[b.rank])[0];
      drHtml = `<div class="ihead"><div><b>${x.dr.reduce((t, s) => t + s.rank, 0)}</b> / 40 Ränge</div><div class="ipts">${fmt(x.drPts)} Punkte frei</div></div>
        ${x.dr.map((s) => { const need = s.rank < 10 ? DR_COST[s.rank] : 0, ok = need && x.drPts >= need;
          const nextKey = Object.keys(s.r).map(Number).find((r) => r > s.rank);
          return `<div class="irow${ok ? " can" : ""}"><div class="in"><b>${s.n}</b>${pips(s.rank)}<span class="rk">${s.rank}</span></div>
          <div class="m">${s.rank < 10 ? `Rang ${s.rank + 1}: ${need} Punkte${nextKey ? ` · bei Rang ${nextKey}: ${escapeHtml(s.r[nextKey])}` : ""}${ok ? ` <span class="vchip v-sell">jetzt möglich</span>` : ""}` : "Maximal ✓"}</div></div>`; }).join("")}
        <div class="m">${drNext ? `Günstigster nächster Rang: <b>${drNext.n} ${drNext.rank + 1}</b> für ${DR_COST[drNext.rank]} Punkte${x.drPts < DR_COST[drNext.rank] ? `, dir fehlen noch ${DR_COST[drNext.rank] - x.drPts}` : ", geht jetzt"}. ` : ""}Punkte gibt es in Duviri: Spirale (3 je Stufe), Untergewölbe (6), Orowyrm (15, Stahlpfad 22), dazu Angeln, Shawzin-Lieder und verlorene Inseln. Rang 9 jeder Klasse wirkt auch außerhalb von Duviri.</div>
        <div class="m muted">Klassennamen hier von Claude übersetzt, im Spiel können sie leicht anders heißen.</div>`;
    }
    const active = state.profile?.focusSchool;
    const mr = state.profile?.mr || 0;
    const cap = 250000 + 5000 * mr;
    const today = state.profile?.fetchedAt && new Date(state.profile.fetchedAt).toISOString().slice(0, 10) === new Date().toISOString().slice(0, 10);
    const lenses = state.profile?.lenses || [];
    const sel = state.focusOpen || active || "AP_POWER";
    const schoolCards = FOCUS_SCHOOLS.map((f) => { const p = focusProgress(f);
      return `<button class="fschool${f.k === sel ? " on" : ""}${f.k === active ? " active" : ""}" data-fopen="${f.k}" style="--p:${p.pct}"><span class="fring"><b>${p.pct}%</b></span><span class="fn">${f.n}</span><small>${f.k === active ? "aktiv · " : ""}${escapeHtml(f.what)}</small></button>`; }).join("");
    const f = FOCUS_SCHOOLS.find((s) => s.k === sel);
    const fp = focusProgress(f);
    const LBL = ["offen", "frei", "max", "gelöst"];
    const node = (n, wb, tauron) => { const v = focusState(f.n, n);
      return `<button class="fnode s${v}${wb ? " wb" : ""}" data-fnode="${escapeHtml(n)}" data-fwb="${wb ? 1 : ""}" data-ftau="${tauron ? 1 : ""}"><span>${escapeHtml(n)}</span><small>${wb ? "Way-Bound · " : ""}${LBL[v]}</small></button>`; };
    const totalWb = FOCUS_SCHOOLS.reduce((t, s) => t + focusProgress(s).wb, 0);
    el.innerHTML = `<div class="hero"><div class="kicker">Operator, Railjack und Duviri</div><h1 class="ptitle">Fokus und Intrinsics</h1>
        <div class="m sub">Intrinsics liest die App aus deinem Profil. Fokus-Knoten verrät das Profil nicht: tipp sie grob an, dann weißt du nach der Pause, wo du stehst.</div></div>
      ${x ? `<section class="stats sellstats">
        <div class="stat wide gold"><div class="k">Mastery aus Intrinsics</div><div class="v">+${fmt(x.open)}<span class="s"> noch offen</span></div><div class="bar"><i style="width:${Math.round((x.ranks / x.max) * 100)}%"></i></div><div class="m">${x.ranks} von ${x.max} Rängen · je Rang ${fmt(INTR_MASTERY)} Mastery</div></div>
        <div class="stat"><div class="k">Railjack frei</div><div class="v">${fmt(x.rjPts)}<span class="s"> Pkt.</span></div></div>
        <div class="stat"><div class="k">Drifter frei</div><div class="v">${fmt(x.drPts)}<span class="s"> Pkt.</span></div></div>
      </section>` : ""}
      <div class="igrid">
        <section class="side-card"><h2>Railjack-Intrinsics</h2>${rjHtml}</section>
        ${drHtml ? `<section class="side-card"><h2>Drifter-Intrinsics</h2>${drHtml}</section>` : ""}
      </div>
      <section class="side-card focus-card"><h2>Fokus</h2>
        <div class="m">Tageslimit bei MR ${mr}: ${fmt(cap)} Fokus${today && state.profile.dailyFocus != null ? ` · heute beim letzten Abruf noch ${fmt(state.profile.dailyFocus)} frei` : ""}${totalWb ? ` · ${totalWb} Way-Bound gelöst` : ""}</div>
        <div class="fschools">${schoolCards}</div>
        <div class="fdetail"><div class="ihead"><div><b>${f.n}</b> · ${escapeHtml(f.what)}</div><div class="ipts">${fp.pct}% · Way-Bound ${fp.wb}/2 · Tauron ${fp.tauron}/5</div></div>
          <div class="fnodes">${f.main.map((n) => node(n, f.wb.includes(n))).join("")}</div>
          <div class="h3">Tauron-Schlag</div>
          <div class="fnodes tau">${f.tauron.map((n) => node(n, false, true)).join("")}</div>
          <div class="m">Antippen schaltet weiter: offen → frei → max${" "}(→ gelöst bei Way-Bound). Way-Bound-Knoten wirken nach dem Lösen in jeder Schule; das kostet je 750.000 Fokus und ${api.linkify("1 Glänzende Eidolon Scherbe")}.</div></div>
        <div class="note"><b>Tipp für deinen Stil:</b> ${api.linkify("Zu Ember, Banshee und Nekros passt Zenurik (Energy Pulse, Inner Might, Wellspring). Lohnende Way-Bounds für alle Schulen: Void Siphon und Void Flow (Zenurik), Mind Step (Naramon), Last Gasp (Unairu). Fokus farmst du nebenbei: eine Linse an das Item stecken, das du gerade levelst, und Gegner mit dieser Waffe töten; im Überleben mit Fokus-Booster geht das Tageslimit schnell voll.")}</div>
        ${lenses.length ? `<div class="m">Linsen an deinen ausgerüsteten Items: ${lenses.map((l) => `${escapeHtml(lensName(l.lens))} <span class="muted">(${SLOT_DE[l.slot] || l.slot})</span>`).join(", ")}</div>` : ""}
      </section>`;
  }

  return { render: renderFocus, intrinsicsInfo, progressCardHtml, cycleFocus, FOCUS_SCHOOLS };
};
