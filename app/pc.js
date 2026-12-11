// PC-Zentrale: nur im PC-Programm (WarframeHelperPC) sichtbar.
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
  let flash = "";         // kurze Rückmeldung nach einem Knopfdruck

  const api = () => (window.pywebview && window.pywebview.api) || null;
  const onPage = () => /^#\/pc\b/.test(location.hash);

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
    timer = setTimeout(poll, document.hidden ? 15000 : onPage() ? 2000 : 5000);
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

  function missionCard() {
    const m = st.mission, g = st.game;
    if (m) {
      const wave = m.wave ? `<div class="pcbig"><b>${m.wave}</b><small>Welle</small></div>` : "";
      const relics = m.tier ? `<div class="pcbig"><b>${m.relicRuns || 0}</b><small>Relikte geöffnet</small></div>` : "";
      return `<section class="pccard live">
        <div class="pccard-h"><h2>Gerade im Spiel</h2>${m.tier ? `<span class="pctier e-${esc(m.tier.toLowerCase())}">${esc(m.tier)}-Riss</span>` : ""}</div>
        <div class="pcmission">${esc(m.name || "Mission")}</div>
        <div class="m">${esc([m.type, [m.faction, m.levels].filter(Boolean).join(" ")].filter(Boolean).join(" · "))}</div>
        <div class="pcbigrow"><div class="pcbig"><b>${m.elapsed != null ? fmtTime(m.elapsed) : "–"}</b><small>Zeit</small></div>${wave}${relics}</div>
        ${nextRot(m) ? `<div class="pcnext"><span>Nächste Belohnung</span> ${esc(nextRot(m))}</div>` : ""}
      </section>`;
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
    const update = st.update ? `<div class="pcupdate"><div><b>Version ${esc(st.update)} ist da</b><div class="m">Du hast ${esc(st.version)}.</div></div>${btn("update", "Herunterladen", true)}</div>` : "";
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
    return `${statusChips()}${flash ? `<div class="pcflash">${esc(flash)}</div>` : ""}
      <div class="pcgrid"><div class="pccol">${missionCard()}${sessionCard()}</div><div class="pccol">${sideCards()}</div></div>`;
  }

  function page() {
    return `<header class="hero"><div class="kicker">PC-Programm${st ? ` ${esc(st.version)}` : ""}</div><h1 class="ptitle">PC-Zentrale</h1>
      <div class="m">Was das Programm gerade über dein Spiel weiß. Aktualisiert sich von selbst.</div></header>
      <div id="pc-root">${inner()}</div>`;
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
    if (root && onPage()) root.innerHTML = inner();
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
    if (tabs && !tabs.querySelector('[data-view="pc"]')) {
      tabs.insertAdjacentHTML("beforeend", `<a href="#/pc" data-view="pc"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /><path d="M7 11l2.5-2.5L12 11l2.5-3L17 10" /></svg><span>PC</span></a>`);
      tabs.insertAdjacentHTML("afterend", `<a id="pclive" class="pclive" href="#/pc" hidden></a>`);
    }
    document.addEventListener("click", (e) => {
      const b = e.target.closest("[data-pcact]");
      if (b) { e.preventDefault(); act(b.dataset.pcact); }
    });
    document.addEventListener("change", (e) => {
      const c = e.target.closest("[data-pcopt]");
      if (c) setOpt(c.dataset.pcopt, c.checked);
    });
    window.addEventListener("hashchange", () => { if (onPage()) poll(); });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) poll(); });
    poll();
  }

  window.WFHPcView = { isPc: IS_PC, page, refresh: poll };
  if (IS_PC) {
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", setup);
    else setup();
  }
})();
