// PC-Programm (#/pc): nur im PC-Programm (WarframeHelperPC) sichtbar. Seit Dez 2026 nur noch Einstellungen;
// Mission, Relikt-Wahl und Sitzung stehen im Cockpit (#/cockpit); beim Missionsstart geht es automatisch dorthin.
// Zeigt live, was das Programm über dein Spiel weiß (EE.log, Mission, Sitzungsbilanz),
// und bündelt die Schalter und Knöpfe, die vorher nur im Infobereich steckten.
// Daten kommen über window.pywebview.api.pc_status() (PC-Programm ab 0.3.0).
(function () {
  "use strict";
  const IS_PC = /WarframeHelperPC\//.test(navigator.userAgent);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (n) => Number(n || 0).toLocaleString("de-DE");
  let st = null;          // letzter Zustand vom PC-Programm
  let err = null;         // "old" = PC-Programm zu alt, sonst Fehlertext
  let timer = null;
  let busy = false;
  let flash = "";
  let noLootNow = false;
  const FACTION_DE = { Infested: "Befallene", Sentients: "Sentients", Corrupted: "Korrumpierte" };   // Cockpit zeigt die Belohnungen in der Mitte         // kurze Rückmeldung nach einem Knopfdruck

  const api = () => (window.pywebview && window.pywebview.api) || null;
  const onPage = () => /^#\/pc\b/.test(location.hash);
  const onReview = () => /^#\/pc\/pruefen\b/.test(location.hash);

  async function poll() {
    clearTimeout(timer);
    if (busy) return;
    busy = true;
    try {
      for (let i = 0; i < 60 && !api(); i++) await new Promise((r) => setTimeout(r, 100));
      const a = api();
      if (!a) err = "PC-Programm nicht bereit";
      else if (typeof a.pc_status !== "function") err = "old";
      else {
        const r = await a.pc_status();
        if (r && r.ok) { st = r; err = null; } else err = (r && r.error) || "Keine Antwort";
      }
    } catch (e) {
      err = String((e && e.message) || e);
    } finally {
      busy = false;
    }
    paint();
    try { window.dispatchEvent(new Event("wfh-pc-status")); } catch (e) { /* alt */ }
    timer = setTimeout(poll, document.hidden ? 15000 : onPage() || /^#\/cockpit\b/.test(location.hash) ? 2000 : 5000);
  }

  // ---------- Bausteine ----------
  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    const h = Math.floor(sec / 3600), m = Math.floor((sec / 60) % 60), s = sec % 60;
    return h ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${m}:${String(s).padStart(2, "0")}`;
  }
  const chip = (ok, label, title, warn) => `<span class="pcchip ${ok ? "ok" : warn ? "warn" : "off"}" title="${esc(title || "")}"><i></i>${esc(label)}</span>`;
  const sw = (key, on, title, sub) => `<label class="pcsw"><input type="checkbox" data-pcopt="${key}"${on ? " checked" : ""}><span><b>${esc(title)}</b><small>${esc(sub)}</small></span></label>`;
  const btn = (act, label, primary) => `<button type="button" class="${primary ? "btn" : "mini"}" data-pcact="${act}">${esc(label)}</button>`;
  const kbd = (k, what) => `<div class="pckey"><span>${k.split("+").map((x) => `<kbd>${esc(x)}</kbd>`).join("+")}</span><span>${esc(what)}</span></div>`;

  function statusChips() {
    const g = st.game, s = st.setup;
    return `<div class="pcchips">
      ${chip(g.running, g.running ? "Warframe läuft" : "Warframe nicht gestartet", "Erkennt das Spielfenster", false)}
      ${chip(g.log, g.log ? "EE.log wird gelesen" : g.logFound ? "EE.log wartet" : "EE.log nicht gefunden", "Missionen und Relikt-Belohnungen kommen aus %LOCALAPPDATA%\\Warframe\\EE.log", g.logFound)}
      ${chip(st.options.overlays, st.options.overlays ? "Einblendungen an" : "Einblendungen aus", "", false)}
      ${chip(s.playerId && s.token, s.playerId ? (s.token ? "Profil und iPhone-Stand" : "Profil ohne iPhone-Stand") : "Account-ID fehlt", "Einstellungen", !!s.playerId)}
    </div>`;
  }

  // Aus der Missionsleiste nur den Teil zur nächsten Rotation (Zeit und Welle stehen schon groß da)
  const nextRot = (m) => String(m.detail || "").split(/\s{3,}/).filter((p) => /Rotation/.test(p)).join(" · ");

  // "Für diese Mission": Element-Tipp zur Fraktion + beste eigene Relikte (aus der Web-App, je Mission zwischengespeichert)
  let tipsKey = "", tipsOut = "";
  function tipsHtml(m) {
    const key = [m.name, m.factionId, m.tier].join("|");
    if (key === tipsKey) return tipsOut;
    let t = null;
    try { t = window.wfhPc && window.wfhPc.missionTips ? window.wfhPc.missionTips(m.factionId, m.tier, `${m.type || ""} ${m.typeId || ""}`) : null; } catch (e) { t = null; }
    if (!t || (!t.elem && !t.relics.length && !t.gear)) return "";
    const rel = t.relics.map((r) => `<li><b>${esc(r.key)}</b> ×${r.count}<div class="m">${esc((r.needs || []).join(", ") || (r.top ? "bestes: " + r.top : ""))}</div></li>`).join("");
    tipsKey = t.gear && t.gear.includes("Lade") ? "" : key;
    tipsOut = `<div class="pctips"><h3>Für diese Mission</h3>${t.elem ? `<div class="elem">${t.elem}</div>` : ""}
      ${rel ? `<div class="m">Deine besten ${esc(m.tier)}-Relikte:</div><ul class="pcrel">${rel}</ul>` : ""}${t.gear || ""}</div>`;
    return tipsOut;
  }

  // Belohnungen der Mission je Rotation (data/missions.json aus warframe-public-export-plus)
  let missions = null, lootKey = "", lootOut = "";
  const ROT_INFO = {
    MT_DEFENSE: "Belohnung alle 3 Wellen: A, A, B, C, dann wieder A, A, B, C …",
    MT_SURVIVAL: "Belohnung alle 5 Minuten: A (5:00), A (10:00), B (15:00), C (20:00), dann wieder A, A, B, C …",
    MT_EXCAVATE: "Je Bohrer-Runde (100 Kryotik): A, A, B, C …",
    MT_TERRITORY: "Je Runde: A, A, B, C …", MT_ARTIFACT: "Je Runde: A, A, B, C …",
    MT_MOBILE_DEFENSE: "Eine Belohnung am Ende", MT_INTEL: "Eine Belohnung am Ende",
  };
  function lootHtml(m) {
    if (!m.node) return "";
    if (!missions) {
      if (missions === null) { missions = false; fetch(`data/missions.json?v=${window.WFH_V}`).then((r) => r.json()).then((d) => { missions = d; paint(); }).catch(() => {}); }
      return "";
    }
    const key = m.node + "|" + Math.floor(Date.now() / 60000);
    if (key === lootKey) return lootOut;
    const n = missions.nodes[m.node];
    if (!n) return "";
    const decks = n.d.map((i) => missions.decks[i]);
    const relicKeys = [...new Set(decks.flat(2).filter((e) => e[3]).map((e) => e[0]))];
    let brief = {};
    try { brief = window.wfhPc?.relicBrief ? window.wfhPc.relicBrief(relicKeys) : {}; } catch (e) { brief = {}; }
    const rotName = (i, len) => (len === 1 ? "Belohnung" : `Rotation ${"ABCD"[i] || i + 1}`);
    const cell = (e) => {
      const b = e[3] ? brief[e[0]] : null;
      const sub = b ? (b.needs.length ? `<span class="need">fehlt dir: ${esc(b.needs.join(", "))}</span>` : b.top ? `bestes: ${esc(b.top)}` : "") : "";
      return `<li${b && b.needs.length ? ' class="hot"' : ""}><b>${esc(e[0])}</b>${e[2] > 1 ? ` ×${e[2]}` : ""} <span class="muted">${String(e[1]).replace(".", ",")} %${b ? ` · hast ${b.count}` : ""}</span>${sub ? `<div class="m">${sub}</div>` : ""}</li>`;
    };
    const cols = decks.map((rots) => rots.map((r, i) => `<div class="pcrot"><h4>${rotName(i, rots.length)}</h4>${r.length ? `<ul>${r.map(cell).join("")}</ul>` : `<div class="m">Keine Belohnung</div>`}</div>`).join("")).join("");
    lootKey = key;
    lootOut = `<section class="pccard"><div class="pccard-h"><h2>Belohnungen dieser Mission</h2></div>
      <div class="m">${esc(ROT_INFO[n.t] || "Rotation je nach Missionstyp")}. Türkis = Relikt mit Teilen, die dir fehlen.${m.tier ? " Im Riss gibt es zusätzlich nach jeder Runde die Relikt-Belohnung." : ""}</div>
      <div class="pcrots">${cols}</div></section>`;
    return lootOut;
  }

  function missionCard() {
    const m = st.mission, g = st.game;
    if (m) {
      const wave = m.wave ? `<div class="pcbig"><b>${m.wave}</b><small>Welle</small></div>` : "";
      const relics = m.tier ? `<div class="pcbig"><b>${m.relicRuns || 0}</b><small>Relikte geöffnet</small></div>` : "";
      return `<section class="pccard live">
        <div class="pccard-h"><h2>Gerade im Spiel</h2>${m.tier ? `<span class="pctier e-${esc(m.tier.toLowerCase())}">${esc(m.tier)}-Riss</span>` : ""}</div>
        <div class="pcmission">${esc(m.name || "Mission")}</div>
        <div class="m">${esc([m.type, [FACTION_DE[m.faction] || m.faction, m.levels ? `Stufe ${m.levels}` : ""].filter(Boolean).join(" · ")].filter(Boolean).join(" · "))}</div>
        <div class="pcbigrow"><div class="pcbig"><b>${m.elapsed != null ? fmtTime(m.elapsed) : "–"}</b><small>${m.paused ? "Pause" : "Zeit"}</small></div>${wave}${relics}</div>
        ${nextRot(m) ? `<div class="pcnext"><span>Nächste Belohnung</span> ${esc(nextRot(m))}</div>` : ""}
        ${tipsHtml(m)}
      </section>${noLootNow ? "" : lootHtml(m)}`;
    }
    if (g.running) {
      const ch = g.chosenRelic && g.chosenRelic.key ? `<div class="m">Zuletzt gewähltes Relikt: <b>${esc(g.chosenRelic.key)}</b></div>` : "";
      return `<section class="pccard"><div class="pccard-h"><h2>Gerade im Spiel</h2></div>
        <div class="pcmission">Im Orbiter</div>${ch}
        <div class="m">Sobald eine Mission startet, stehen hier Mission, Zeit, Welle und die nächste Rotation. Im Orbiter: <kbd>F9</kbd> startet die Inventur.</div></section>`;
    }
    return `<section class="pccard"><div class="pccard-h"><h2>Gerade im Spiel</h2></div>
      <div class="pcmission dim">Warframe läuft nicht</div>
      <div class="m">Starte das Spiel, dann erscheinen hier Mission und Bilanz. Für die Einblendungen im Spiel unter Optionen → Anzeige „Randloses Vollbild“ oder „Fenster“ wählen.</div></section>`;
  }

  // Was hast du auf dem Belohnungsbildschirm genommen? (steht nicht im Spielprotokoll)
  const takenKey = "wfh.pc.taken";
  function pickCard() {
    const lr = st.lastRewards;
    if (!lr || !lr.at || !lr.items || !lr.items.length || Date.now() / 1000 - lr.at > 900) return "";
    const taken = JSON.parse(localStorage.getItem(takenKey) || "{}");
    const done = taken[lr.at];
    const btns = lr.items.map((it, i) => it.unk ? `<span class="pcpick dim">${esc(it.name)}</span>`
      : `<button class="pcpick${it.need ? " need" : ""}" data-pick="${i}" ${done ? "disabled" : ""}>${esc(it.name)}</button>`).join("");
    return `<section class="pccard live"><div class="pccard-h"><h2>Welche Belohnung hast du genommen?</h2></div>
      <div class="m">${done ? `Eingetragen: <b>${esc(done)}</b>` : "Das Spiel schreibt deine Wahl nicht ins Protokoll. Tipp sie hier an, dann landet das Teil in deinem Bestand."}</div>
      <div class="pcpicks">${btns}</div></section>`;
  }
  function onPick(e) {
    const b = e.target.closest("[data-pick]");
    if (!b || !st.lastRewards) return;
    const it = st.lastRewards.items[+b.dataset.pick];
    const r = window.wfhPc && window.wfhPc.takeReward ? window.wfhPc.takeReward(it.n) : null;
    const taken = JSON.parse(localStorage.getItem(takenKey) || "{}");
    taken[st.lastRewards.at] = (r && r.name) || it.name;
    localStorage.setItem(takenKey, JSON.stringify(taken));
    paint();
    try { window.dispatchEvent(new Event("wfh-pc-status")); } catch (e2) { /* alt */ }
  }
  document.addEventListener("click", onPick);

  function sessionCard() {
    const s = st.session;
    if (!s.count) {
      return `<section class="pccard"><div class="pccard-h"><h2>Sitzung</h2></div>
        <div class="m">Noch keine Relikte geöffnet, seit das Programm läuft. Danach siehst du hier, was rausgekommen ist und was es wert ist.</div></section>`;
    }
    const rows = s.rows.map((r) => `<div class="pcrow${r.need ? " need" : ""}"><span>${esc(r.name)}</span><b>${esc(r.plat)}</b></div>`).join("");
    return `<section class="pccard">
      <div class="pccard-h"><h2>Sitzung</h2>${st.game.available ? btn("summary", "Im Spiel zeigen") : ""}</div>
      <div class="pcstats">
        <div><b>${fmt(s.count)}</b><small>Relikte</small></div>
        <div class="${s.need ? "hi" : ""}"><b>${fmt(s.need)}</b><small>gebraucht</small></div>
        <div><b>~${fmt(s.plat)}</b><small>Platin</small></div>
        <div><b>${fmt(s.ducats)}</b><small>Dukaten</small></div>
      </div>
      ${s.relics ? `<div class="m">Benutzt: ${esc(s.relics)}</div>` : ""}
      <div class="pcrows">${rows}</div>
    </section>`;
  }

  function sideCards() {
    const o = st.options, inv = st.inventur;
    const update = st.update ? `<div class="pcupdate"><div><b>Version ${esc(st.update)} ist da</b><div class="m">Du hast ${esc(st.version)}.${st.updateState ? ` Update ${esc(st.updateState)}` : st.updateSelf ? " Lädt die neue Version und startet das Programm neu (ca. 30 s)." : ""}</div></div>${st.updateState && !/fehl/.test(st.updateState) ? "" : btn("update", st.updateSelf ? "Installieren" : "Herunterladen", true)}</div>` : "";
    return `${update}
      <section class="pccard">
        <div class="pccard-h"><h2>Einblendungen im Spiel</h2></div>
        ${sw("overlays", o.overlays, "Einblendungen an", "Relikt-Belohnung, Relikt-Auswahl, Hinweise, Bilanz")}
        ${sw("overlayBar", o.overlayBar, "Missionsleiste oben", "Mission, Zeit, Welle, nächste Rotation")}
        ${sw("autoTrack", o.autoTrack, "Automatisch eintragen", "Geöffnete Relikte abziehen, erhaltene Teile eintragen")}
        <div class="m">Brauchen „Randloses Vollbild“ oder „Fenster“. Klicks gehen durch die Einblendungen hindurch.</div>
      </section>
      <section class="pccard">
        <div class="pccard-h"><h2>Tastenkürzel</h2></div>
        ${kbd("F9", "Inventur starten (im Orbiter)")}
        ${kbd("Umschalt+F9", "Nur aktuelle Ansicht lesen")}
        ${kbd("Esc", "Inventur abbrechen")}
        ${kbd("F10", "Relikt-Belohnungen neu lesen")}
        ${inv.blocked ? `<div class="m warn">Das alte Inventur-Programm läuft noch. Bitte dort beenden, sonst reagiert F9 doppelt.</div>` : ""}
        ${inv.busy ? `<div class="m warn">Inventur läuft gerade …</div>` : ""}
      </section>
      <section class="pccard">
        <div class="pccard-h"><h2>Programm</h2><span class="m">Version ${esc(st.version)}</span></div>
        <div class="pcbtns">
          ${btn("settings", "Einstellungen")}
          ${inv.available ? btn("report", "Letzter Inventur-Bericht") : ""}
          ${btn("shots", "Belohnungs-Bilder")}
          ${btn("logfile", "Protokoll")}
        </div>
        <div class="m">Bestand prüfen und korrigieren: <a href="#/inventur">Inventur-Liste</a>.</div>
      </section>`;
  }

  function inner() {
    if (err === "old") {
      return `<div class="pccard"><h2>PC-Programm aktualisieren</h2><div class="m">Diese Seite braucht das PC-Programm ab Version 0.3.0. Rechtsklick auf das Symbol neben der Uhr → „Update herunterladen“.</div></div>`;
    }
    if (!st) return `<div class="empty">${err ? `PC-Programm antwortet nicht: ${esc(err)}` : "Frage das PC-Programm …"}</div>`;
    const rv = st.inventur && st.inventur.review;
    const banner = rv ? `<a class="pcupdate pcreviewbar" href="#/pc/pruefen"><div><b>Inventur wartet auf deine Prüfung</b><div class="m">${fmt(rv.changes)} Änderungen. Gespeichert wird erst, was du bestätigst.</div></div><span class="btn">Jetzt prüfen</span></a>` : "";
    return `${statusChips()}${flash ? `<div class="pcflash">${esc(flash)}</div>` : ""}${banner}
      <div class="pcgrid"><div class="pccol">${sideCards()}</div><div class="pccol">${sessionCard()}<section class="pccard"><div class="pccard-h"><h2>Im Spiel</h2></div><div class="m">Mission, Relikt-Belohnung und Plan stehen im <a href="#/cockpit">Cockpit</a> (Taste C). Es öffnet sich von selbst, wenn du Warframe startest.</div></section></div></div>`;
  }

  function page() {
    if (onReview()) { loadReview(); return reviewPage(); }
    return `<header class="hero"><div class="kicker">PC-Programm${st ? ` ${esc(st.version)}` : ""}</div><h1 class="ptitle">PC-Programm</h1>
      <div class="m">Einblendungen, Tastenkürzel und Programm-Einstellungen.</div></header>
      <div id="pc-root">${inner()}</div>`;
  }


  // ---------- Prüfliste nach der Inventur (#/pc/pruefen) ----------
  // Die Texterkennung wird nie fehlerfrei. Darum speichert das PC-Programm erst, was hier angehakt ist.
  let rv = null, rvErr = null, rvSel = new Set(), rvBusy = false, rvMsg = "", rvLoading = false;
  const KIND = { neu: "neu", weg: "weg", anders: "geändert" };

  async function loadReview() {
    if (rvLoading) return;
    rvLoading = true;
    try {
      for (let i = 0; i < 60 && !api(); i++) await new Promise((r) => setTimeout(r, 100));
      const a = api();
      if (!a || typeof a.pc_review !== "function") { rvErr = "Diese Seite braucht das PC-Programm ab Version 0.4.0."; }
      else {
        const r = await a.pc_review();
        const fresh = r && r.review;
        if (!rv || !fresh || fresh.at !== rv.at) {
          rv = fresh || null;
          rvSel = new Set();
          if (rv) rv.sections.forEach((s) => s.items.forEach((it) => { if (it.checked) rvSel.add(it.id); }));
        }
        rvErr = r && r.ok ? null : (r && r.error) || "Keine Antwort";
      }
    } catch (e) { rvErr = String((e && e.message) || e); }
    rvLoading = false;
    paintReview();
  }

  function rvRow(it) {
    const val = (v) => (v == null ? "–" : fmt(v));
    return `<label class="rvrow k-${it.kind}${it.unsure ? " unsure" : ""}">
      <input type="checkbox" data-rv="${esc(it.id)}"${rvSel.has(it.id) ? " checked" : ""}>
      <span class="rvname">${esc(it.name)}${it.unsure ? `<em title="Schlecht lesbar oder unplausibel: bitte im Spiel nachsehen">unsicher</em>` : ""}</span>
      <span class="rvkind">${KIND[it.kind]}</span>
      <span class="rvval">${val(it.old)} → <b>${val(it.new)}</b></span>
    </label>`;
  }

  function rvSection(s) {
    const n = (k) => s.items.filter((i) => i.kind === k).length;
    const on = s.items.filter((i) => rvSel.has(i.id)).length;
    const unsure = s.items.filter((i) => i.unsure).length;
    const big = s.items.length > 40;
    const parts = [n("neu") && `${n("neu")} neu`, n("weg") && `${n("weg")} weg`, n("anders") && `${n("anders")} geändert`].filter(Boolean).join(", ");
    if (!s.items.length) return `<section class="pccard rvsec"><div class="pccard-h"><h2>${esc(s.label)}</h2><span class="m">keine Änderung</span></div></section>`;
    const warn = s.ok ? "" : `<div class="m warn">Auffällig viel Bekanntes wurde nicht gefunden. „Weg“ ist darum nicht angehakt: nur abhaken, was du wirklich nicht mehr hast.</div>`;
    const sorted = [...s.items].sort((a, b) => (b.unsure - a.unsure) || ({ weg: 0, anders: 1, neu: 2 }[a.kind] - { weg: 0, anders: 1, neu: 2 }[b.kind]) || a.name.localeCompare(b.name, "de"));
    return `<section class="pccard rvsec">
      <div class="pccard-h"><h2>${esc(s.label)}</h2><span class="m">${esc(parts)} · ${on} von ${s.items.length} angehakt</span></div>
      ${warn}${unsure ? `<div class="m">${unsure} unsichere Einträge stehen oben und sind nicht angehakt.</div>` : ""}
      <div class="pcbtns rvbtns"><button type="button" class="mini" data-rvact="all:${s.id}">Alle</button><button type="button" class="mini" data-rvact="none:${s.id}">Keine</button><button type="button" class="mini" data-rvact="sure:${s.id}">Nur sichere</button></div>
      <details class="rvlist"${big ? "" : " open"}><summary>${big ? `Liste zeigen (${s.items.length})` : "Liste"}</summary>${sorted.map(rvRow).join("")}</details>
    </section>`;
  }

  function reviewInner() {
    if (rvErr) return `<div class="pccard"><div class="m warn">${esc(rvErr)}</div></div>`;
    if (rvMsg && !rv) return `<div class="pccard"><h2>Gespeichert</h2><div class="m">${esc(rvMsg)}</div><div class="pcbtns"><a class="btn" href="#/cockpit">Zum Cockpit</a></div></div>`;
    if (!rv) return `<div class="empty">${rvLoading ? "Lade Prüfliste …" : "Keine Inventur zum Prüfen offen. Drück im Orbiter F9, um eine zu starten."}</div>`;
    const total = rv.sections.reduce((a, s) => a + s.items.length, 0);
    const sum = rv.summary ? Object.entries(rv.summary).map(([k, v]) => `${esc(k)}: ${esc(v)}`).join(" · ") : "";
    return `<div class="pccard rvhead">
        <div class="m">Gelesen: ${sum}</div>
        <div class="m">Angehakt wird übernommen, der Rest bleibt wie vorher. Unsicheres im Spiel nachsehen.</div>
        <div class="pcbtns"><button type="button" class="btn" data-rvact="save"${rvBusy ? " disabled" : ""}>${rvBusy ? "Speichere …" : `${rvSel.size} von ${total} Änderungen speichern`}</button><button type="button" class="mini" data-rvact="discard"${rvBusy ? " disabled" : ""}>Alles verwerfen</button></div>
        ${rvMsg ? `<div class="pcflash">${esc(rvMsg)}</div>` : ""}
      </div>
      ${rv.sections.map(rvSection).join("")}`;
  }

  function reviewPage() {
    return `<header class="hero"><div class="kicker">Inventur</div><h1 class="ptitle">Inventur prüfen</h1>
      <div class="m">Was die Inventur gelesen hat, verglichen mit deinem gespeicherten Stand.</div></header>
      <div id="rv-root">${reviewInner()}</div>`;
  }

  function paintReview() {
    const root = document.getElementById("rv-root");
    if (root && onReview()) {
      const opened = [...root.querySelectorAll("details.rvlist")].map((d) => d.open);
      root.innerHTML = reviewInner();
      root.querySelectorAll("details.rvlist").forEach((d, i) => { if (opened[i] != null) d.open = opened[i]; });
    }
  }

  async function reviewAct(cmd) {
    const a = api();
    if (!rv || !a) return;
    const [what, sec] = cmd.split(":");
    const items = sec ? (rv.sections.find((s) => s.id === sec) || { items: [] }).items : [];
    if (what === "all") items.forEach((i) => rvSel.add(i.id));
    else if (what === "none") items.forEach((i) => rvSel.delete(i.id));
    else if (what === "sure") items.forEach((i) => (i.unsure ? rvSel.delete(i.id) : rvSel.add(i.id)));
    else if (what === "discard") {
      if (!confirm("Diese Inventur verwerfen? Gespeichert wird nichts.")) return;
      await a.pc_review_discard();
      rv = null; rvMsg = "Verworfen. Es wurde nichts gespeichert.";
    } else if (what === "save") {
      rvBusy = true; rvMsg = ""; paintReview();
      const r = await a.pc_review_save([...rvSel]);
      rvBusy = false;
      if (r && r.ok) { rv = null; rvMsg = `${r.message} Die App lädt die neuen Daten beim nächsten Öffnen der Seiten.`; }
      else rvMsg = `Speichern ging nicht: ${(r && r.error) || "unbekannt"}. Die Liste bleibt offen, du kannst es nochmal versuchen.`;
      poll();
    }
    paintReview();
  }

  // Kleine Live-Karte in der Seitenleiste
  function liveCard() {
    if (!st) return "";
    const g = st.game, m = st.mission, s = st.session;
    const head = m ? esc(m.name || "Mission") : g.running ? "Im Orbiter" : "Warframe aus";
    const sub = m
      ? esc([m.elapsed != null ? fmtTime(m.elapsed) : "", m.wave ? `Welle ${m.wave}` : "", m.type || ""].filter(Boolean).join(" · "))
      : s.count ? `Sitzung: ${fmt(s.count)} Relikte · ~${fmt(s.plat)} Pl.` : g.running ? "Bereit" : "Einblendungen warten auf das Spiel";
    return `<span class="pcl-dot ${m ? "live" : g.running ? "on" : ""}"></span><span class="pcl-t"><b>${head}</b><small>${sub}</small></span>${st.update ? `<span class="pcl-up" title="Update verfügbar">Update</span>` : ""}`;
  }

  function paint() {
    const root = document.getElementById("pc-root");
    if (root && onPage() && !onReview()) root.innerHTML = inner();
    const lc = document.getElementById("pclive");
    if (lc) {
      lc.innerHTML = liveCard();
      lc.hidden = !st;
    }
  }

  async function act(name) {
    const a = api();
    if (!a || typeof a.pc_action !== "function") return;
    const r = await a.pc_action(name);
    flash = r && r.ok ? "" : `Ging nicht: ${(r && r.error) || "unbekannt"}`;
    if (flash) setTimeout(() => { flash = ""; paint(); }, 5000);
    poll();
  }
  async function setOpt(key, on) {
    const a = api();
    if (!a || typeof a.pc_set !== "function") return;
    const r = await a.pc_set(key, on);
    if (r && r.ok && st) st.options = r.options;
    paint();
  }

  function setup() {
    document.documentElement.classList.add("pcapp");
    const tabs = document.getElementById("tabs");
    if (tabs && !document.getElementById("pclive")) {
      tabs.insertAdjacentHTML("afterend", `<a id="pclive" class="pclive" href="#/cockpit" hidden></a>`);
    }
    document.addEventListener("click", (e) => {
      const b = e.target.closest("[data-pcact]");
      if (b) { e.preventDefault(); act(b.dataset.pcact); }
    });
    document.addEventListener("change", (e) => {
      const c = e.target.closest("[data-pcopt]");
      if (c) setOpt(c.dataset.pcopt, c.checked);
      const r = e.target.closest("[data-rv]");
      if (r) {
        if (r.checked) rvSel.add(r.dataset.rv); else rvSel.delete(r.dataset.rv);
        const b = document.querySelector('[data-rvact="save"]');
        const total = rv ? rv.sections.reduce((a, s) => a + s.items.length, 0) : 0;
        if (b && !rvBusy) b.textContent = `${rvSel.size} von ${total} Änderungen speichern`;
      }
    });
    document.addEventListener("click", (e) => {
      const b = e.target.closest("[data-rvact]");
      if (b) { e.preventDefault(); reviewAct(b.dataset.rvact); }
    });
    window.addEventListener("hashchange", (e) => { rvMsg = ""; noteHash(e); if (onPage()) poll(); });
    window.addEventListener("wfh-pc-status", backAfterMission);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) poll(); });
    poll();
  }

  // Beim Missionsstart schlägt das PC-Programm diese Seite (#/pc) auf. Tom 19.12.: während der Mission
  // soll stattdessen das Cockpit (#/cockpit) zu sehen sein; Tom 18.12.: nach der Mission zurück zur
  // Ansicht davor. Klappt mit jeder Programm-Version, weil die Seite selbst erkennt: Sprung auf #/pc
  // kurz vor/nach Missionsbeginn = automatisch, nicht von Hand. Dann geht es gleich weiter ins Cockpit.
  const SWITCH_WINDOW = 15000;
  const COCKPIT = "#/cockpit";
  let pcJump = null;        // { from, at } letzter Wechsel auf #/pc
  let missionSeen = null;   // Zeitpunkt, ab dem eine Mission läuft
  let returnTo = null;      // dorthin nach der Mission zurück
  let autoCockpit = false;  // Cockpit wurde automatisch zur Mission geöffnet
  function toCockpit(from) {
    returnTo = from;
    pcJump = null;
    autoCockpit = true;
    if (location.hash !== COCKPIT) location.hash = COCKPIT;
  }
  function noteHash(e) {
    const to = location.hash, from = e && e.oldURL ? "#" + (e.oldURL.split("#")[1] || "/wiki") : "";
    if (/^#\/pc$/.test(to) && from && !/^#\/pc\b/.test(from)) {
      pcJump = { from, at: Date.now() };
      if (missionSeen && Date.now() - missionSeen < SWITCH_WINDOW) toCockpit(from);
    } else if (to === COCKPIT && autoCockpit) {
      // unser eigener Sprung ins Cockpit: Rückweg behalten
    } else if (!/^#\/pc\b/.test(to)) { returnTo = null; autoCockpit = false; } // selbst woanders hin: nicht mehr zurückspringen
  }
  function backAfterMission() {
    const inMission = !!(st && st.mission);
    if (inMission && !missionSeen) {
      missionSeen = Date.now();
      if (pcJump && Date.now() - pcJump.at < SWITCH_WINDOW && /^#\/pc$/.test(location.hash)) toCockpit(pcJump.from);
    } else if (!inMission && missionSeen) {
      missionSeen = null;
      const to = returnTo, wasAuto = autoCockpit;
      returnTo = null;
      autoCockpit = false;
      if (to && to !== location.hash && (/^#\/pc$/.test(location.hash) || (wasAuto && location.hash === COCKPIT))) location.hash = to;
    }
  }

  // Fürs Cockpit: Zustand und die Missions-/Belohnungs-Karten
  const missionHtml = (noLoot) => { if (!st) return ""; noLootNow = !!noLoot; try { return missionCard(); } finally { noLootNow = false; } };
  const lootOnly = () => (st && st.mission ? lootHtml(st.mission) : "");
  const pickHtml = () => (st ? pickCard() : "");
  window.WFHPcView = { isPc: IS_PC, page, refresh: poll, status: () => st, missionHtml, lootHtml: lootOnly, pickHtml };
  if (IS_PC) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", setup);
    else setup();
  }
})();
