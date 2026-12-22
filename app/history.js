// Verlauf, Wellen-Rückblick, Wiedereinstieg und Pech-Zähler (Dez 2026).
// - Jeden Tag ein kleiner Schnappschuss (MR, gemeistert, Mastery-Punkte, Relikte, Teile) in history.json auf dem Branch data.
//   Die Tage vor dem 18.12.2026 kommen aus data/history-seed.json (aus der Git-Geschichte nachgerechnet).
// - #/verlauf: Diagramm und Rückblick je Spielwelle (Wellen = aktive Tage, getrennt durch mehr als 10 Tage Pause).
// - #/wiedereinstieg: Was seit deiner Pause neu ist (große Updates, neue Items mit deinem Stand).
// - Pech-Zähler auf Teil-Seiten: Versuche zählen, Wahrscheinlichkeit, es bis jetzt bekommen zu haben.
window.WFH_HISTORY = function (api) {
  "use strict";
  const { state, esc, fmt } = api;
  const GAP_DAYS = 10;
  const dayKey = (t = Date.now()) => new Date(t).toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
  const dayDe = (k, opts = { day: "numeric", month: "numeric" }) => new Date(`${k}T12:00:00Z`).toLocaleDateString("de-DE", opts);
  const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 864e5);

  // ---------- Daten ----------
  let seed = null;
  fetch(`data/history-seed.json?v=${window.WFH_V}`).then((r) => r.json()).then((d) => { seed = d.days || {}; api.render(); }).catch(() => { seed = {}; });
  const doc = WFHStore.createDoc({ file: "history.json", key: "wfh.history.v1", valid: (d) => !!d && typeof d === "object" && !!d.days, message: "Verlauf (Tages-Schnappschuss)" });
  let hist = null;
  doc.load().then((r) => { hist = r.data || { days: {} }; snapshot(); api.render(); }).catch(() => { hist = { days: {} }; });

  function allDays() {
    return { ...(seed || {}), ...(hist?.days || {}) };
  }

  function current() {
    if (!state.profile || !state.items.length || state.profile.source === "cache") return null;
    const statusMap = api.itemStatusMap();
    let done = 0, progress = 0, earned = 0;
    const doneIds = [];
    for (const i of state.items) {
      const st = statusMap[i.id];
      earned += st.earned;
      if (st.status === "done") { done++; doneIds.push(i.id); } else if (st.status === "progress") progress++;
    }
    return {
      snap: { mr: state.profile.mr, done, progress, missing: state.items.length - done - progress, earned,
        relics: Object.values(state.owned.counts || {}).reduce((a, b) => a + b, 0), parts: Object.values(state.parts.have || {}).reduce((a, b) => a + b, 0) },
      doneIds,
    };
  }

  // Heutigen Schnappschuss speichern, wenn sich etwas geändert hat
  let saving = false;
  async function snapshot() {
    if (!hist || saving || !state.owned.updatedAt || !state.parts.updatedAt) return;
    const c = current();
    if (!c) return;
    const today = dayKey();
    const prevIds = new Set(hist.last?.doneIds || []);
    const gained = prevIds.size ? c.doneIds.filter((id) => !prevIds.has(id)) : [];
    const old = hist.days[today];
    const snap = { ...c.snap, gained: [...new Set([...(old?.gained || []), ...gained])].sort() };
    if (!snap.gained.length) delete snap.gained;
    if (old && JSON.stringify(old) === JSON.stringify(snap) && hist.last?.date === today) return;
    hist = { ...hist, days: { ...hist.days, [today]: snap }, last: { date: today, doneIds: c.doneIds } };
    doc.remember(hist);
    saving = true;
    try { await doc.sync(() => hist, (m) => { hist = m; }); } finally { saving = false; }
  }
  setInterval(snapshot, 10 * 60000);

  // ---------- Wellen ----------
  function waves() {
    const days = allDays();
    const keys = Object.keys(days).sort();
    const active = [];
    for (let n = 0; n < keys.length; n++) {
      const a = days[keys[n - 1]], b = days[keys[n]];
      if (!a || a.earned !== b.earned || a.done !== b.done || a.mr !== b.mr || (b.gained || []).length) active.push(keys[n]);
    }
    const out = [];
    for (const k of active) {
      const w = out[out.length - 1];
      if (w && daysBetween(w.end, k) <= GAP_DAYS) { w.end = k; w.days.push(k); } else out.push({ start: k, end: k, days: [k] });
    }
    for (const w of out) {
      const before = keys.filter((k) => k < w.start).pop();
      const first = days[before || w.start], last = days[w.end];
      const gained = [...new Set(w.days.flatMap((k) => days[k].gained || []))];
      w.sum = { mr: [first.mr, last.mr], done: last.done - first.done, earned: last.earned - first.earned, relics: last.relics - first.relics, parts: last.parts - first.parts, gained };
    }
    return out;
  }

  // ---------- Diagramm (SVG, von Hand gezeichnet) ----------
  function chart(keys, days) {
    if (keys.length < 2) return "";
    const W = 640, H = 180, L = 40, R = 12, T = 14, B = 26;
    const vals = keys.map((k) => days[k].done);
    const min = Math.min(...vals), max = Math.max(...vals);
    const lo = Math.max(0, min - Math.max(2, Math.ceil((max - min) * 0.15))), hi = max + Math.max(1, Math.ceil((max - min) * 0.1));
    const t0 = Date.parse(`${keys[0]}T12:00:00Z`), t1 = Date.parse(`${keys[keys.length - 1]}T12:00:00Z`);
    const x = (k) => L + ((Date.parse(`${k}T12:00:00Z`) - t0) / Math.max(1, t1 - t0)) * (W - L - R);
    const y = (v) => T + (1 - (v - lo) / Math.max(1, hi - lo)) * (H - T - B);
    const pts = keys.map((k) => `${x(k).toFixed(1)},${y(days[k].done).toFixed(1)}`);
    // XP je Tag als Balken unten
    const xp = keys.map((k, n) => (n ? Math.max(0, days[k].earned - days[keys[n - 1]].earned) : 0));
    const xpMax = Math.max(1, ...xp);
    const bw = Math.max(4, Math.min(18, (W - L - R) / keys.length - 4));
    const ticks = [lo, Math.round((lo + hi) / 2), hi];
    const labelEvery = Math.ceil(keys.length / 8);
    return `<figure class="hi-chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Gemeisterte Items je Tag">
      ${ticks.map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="g"/><text x="${L - 6}" y="${y(v) + 4}" class="ax" text-anchor="end">${v}</text>`).join("")}
      ${keys.map((k, n) => xp[n] ? `<rect class="xp" x="${(x(k) - bw / 2).toFixed(1)}" y="${(H - B - (xp[n] / xpMax) * 40).toFixed(1)}" width="${bw.toFixed(1)}" height="${((xp[n] / xpMax) * 40).toFixed(1)}" rx="2"><title>${dayDe(k)}: +${fmt(xp[n])} Mastery</title></rect>` : "").join("")}
      <polyline class="ln" points="${pts.join(" ")}"/>
      ${keys.map((k) => `<circle class="pt" cx="${x(k).toFixed(1)}" cy="${y(days[k].done).toFixed(1)}" r="3.5"><title>${dayDe(k)}: ${days[k].done} gemeistert</title></circle>`).join("")}
      ${keys.map((k, n) => n % labelEvery === 0 || n === keys.length - 1 ? `<text x="${x(k)}" y="${H - 8}" class="ax" text-anchor="middle">${dayDe(k)}</text>` : "").join("")}
      <text x="${x(keys[keys.length - 1]) - 6}" y="${y(vals[vals.length - 1]) - 9}" class="lab" text-anchor="end">${vals[vals.length - 1]} gemeistert</text>
    </svg><figcaption><span class="k ln"></span>Gemeisterte Items <span class="k xp"></span>Mastery-Punkte an dem Tag</figcaption></figure>`;
  }

  function waveCard(w, title, live) {
    const s = w.sum;
    const byId = api.byId();
    const names = s.gained.map((id) => byId[id]).filter(Boolean);
    const len = daysBetween(w.start, w.end) + 1;
    const sign = (v) => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${fmt(Math.abs(v))}`;
    const stat = (v, l, cls = "") => `<div class="hi-stat ${cls}"><b>${v}</b><small>${l}</small></div>`;
    return `<section class="lv-sec hi-wave${live ? " live" : ""}"><div class="kicker">${esc(title)}</div>
      <h2>${dayDe(w.start, { day: "numeric", month: "long" })} – ${dayDe(w.end, { day: "numeric", month: "long" })}</h2>
      <div class="m sub">${w.days.length} Spieltag${w.days.length > 1 ? "e" : ""} in ${len} Tag${len > 1 ? "en" : ""}</div>
      <div class="hi-stats">${stat(sign(s.done), "gemeistert", "ok")}${stat(sign(s.earned), "Mastery-Punkte")}${stat(s.mr[0] === s.mr[1] ? `MR ${s.mr[1]}` : `MR ${s.mr[0]} → ${s.mr[1]}`, s.mr[0] === s.mr[1] ? "Rang gehalten" : s.mr[1] > s.mr[0] ? "aufgestiegen" : "Rang", s.mr[0] === s.mr[1] ? "" : "gold")}
        ${stat(sign(s.relics), "Relikte im Bestand")}</div>
      ${names.length ? `<div class="m">Gemeistert: </div><div class="linkrow small">${names.slice(0, 16).map((i) => `<a class="pill done" href="${api.itemHref(i.id)}">${api.imgHtml(i)}${esc(i.name)}</a>`).join("")}${names.length > 16 ? `<span class="muted">+${names.length - 16}</span>` : ""}</div>` : ""}
    </section>`;
  }

  function page() {
    snapshot();
    const days = allDays();
    const keys = Object.keys(days).sort();
    if (!keys.length) return `<div class="empty">${seed === null ? "Lade Verlauf …" : "Noch kein Verlauf. Ab heute merkt sich die App jeden Tag deinen Stand."}</div>`;
    const ws = waves();
    const last = ws[ws.length - 1];
    const lastKey = keys[keys.length - 1];
    const idle = last ? daysBetween(last.end, dayKey()) : 0;
    const cur = days[lastKey];
    return `<div class="hero"><div class="kicker">Dein Verlauf</div><h1 class="ptitle">Wie es vorangeht</h1>
        <div class="m sub">Seit ${dayDe(keys[0], { day: "numeric", month: "long", year: "numeric" })} · jeden Tag ein Schnappschuss, über alle Geräte.</div></div>
      <div class="hi-now"><div><b>${cur.done}</b><small>gemeistert</small></div><div><b>${cur.missing}</b><small>fehlen noch</small></div><div><b>MR ${cur.mr}</b><small>Meisterschaftsrang</small></div><div><b>${fmt(cur.relics)}</b><small>Relikte</small></div></div>
      ${chart(keys, days)}
      ${last ? waveCard(last, idle > GAP_DAYS ? `Letzte Welle · seit ${idle} Tagen Pause` : "Diese Welle", idle <= GAP_DAYS) : ""}
      ${ws.length > 1 ? `<h2>Frühere Wellen</h2>${ws.slice(0, -1).reverse().map((w) => waveCard(w, "Welle", false)).join("")}` : ""}
      <div class="m">Eine Welle sind Tage, an denen sich etwas getan hat. Mehr als ${GAP_DAYS} Tage Pause starten eine neue.</div>`;
  }

  // Kleine Karte für die Startseite
  function sideCard() {
    const ws = waves();
    const w = ws[ws.length - 1];
    if (!w || daysBetween(w.end, dayKey()) > GAP_DAYS) return "";
    return `<section class="side-card hi-side"><h2><a href="#/verlauf">Diese Welle</a></h2>
      <div class="hi-mini"><b>+${Math.max(0, w.sum.done)}</b> gemeistert · <b>+${fmt(Math.max(0, w.sum.earned))}</b> Mastery<br><span class="m">seit ${dayDe(w.start, { day: "numeric", month: "long" })}, ${w.days.length} Spieltag${w.days.length > 1 ? "e" : ""}</span></div>
      <a class="m" href="#/verlauf">Rückblick ansehen →</a></section>`;
  }

  // ---------- Wiedereinstieg: Was ist seit deiner Pause passiert? ----------
  // Große Updates, von Hand gepflegt (Quellen: warframe.com Patch Notes). Neueste oben.
  const UPDATES = [
    { date: "2026-12-09", name: "Tau", url: "https://www.gameleap.com/articles/warframe-tau-free-update-available-now",
      bits: ["Neuer Warframe Brysko (Detektiv mit Begleiterin Laika).", "Neue Sentient-Ringstadt Fornax mit zwei Hubs, Perita kehrt als Wüste zurück (mit Überleben).", "Drei neue Schadensarten (Bind, Marrow, Rend) aus neuen Drops kombiniert mit Schnitt, Durchschlag und Einschlag.", "Neue Modi (Racket, Mayhem) und neue Syndikate."] },
    { date: "2026-10-15", name: "Riven-Änderungen", url: "https://www.warframe.com/en/patch-notes/pc/44-0-0",
      bits: ["Riven-Eigenschaften lassen sich sperren, später kam das Spleißen dazu.", "Disposition gibt es nicht mehr: Alle Waffen rollen gleich stark. Gut für deine Ignis-Wraith-Rivens (siehe Riven-Hilfe)."] },
    { date: "2026-09-23", name: "Update 44: Iceblade of Narin", url: "https://www.warframe.com/en/patch-notes/pc/44-0-0", fav: "Banshee",
      bits: ["Banshee wurde komplett überarbeitet: alle vier Fähigkeiten und die Passive. Dein altes Banshee-Spiel geht so nicht mehr, schau dir ihre Seite an.", "Neuer Warframe Narin mit Bogen Nunchasa und Pistolen Aksondol (Blaupausen gegen Entropic Kuva in Yuvan's Peak, Zariman).", "Citrine Prime aus Relikten.", "Login bis 31.12.2026: 1 Forma abholen."] },
    { date: "2026-06-17", name: "Update 43: Jade Shadows: Constellations", url: "https://www.warframe.com/de/patch-notes/switch/43-0-0",
      bits: ["Neue Quest und Warframe Sirius & Orion (zwei Frames in einem) mit den Schwertern Pride und Wrath.", "Zwei neue Railjack-Missionen auf Uranus, Railjack jetzt auch im Stahlpfad.", "Styanax Prime, neue Incarnon-Geneses (u. a. Stug, Vectis, Ballistica).", "Nidus überarbeitet."] },
  ];
  const awaySince = () => state.parts.awaySince || "2026-06-01";
  function returnPage() {
    const since = awaySince();
    const statusMap = api.itemStatusMap();
    const ups = UPDATES.filter((u) => u.date >= since);
    const fresh = state.items.filter((i) => (i.released || "") >= since).sort((a, b) => (b.released || "").localeCompare(a.released || "") || a.name.localeCompare(b.name));
    const missing = fresh.filter((i) => statusMap[i.id].status === "missing");
    const tag = (i) => { const s = statusMap[i.id]; return s.status === "done" ? `<span class="tag done">gemeistert</span>` : s.status === "progress" ? `<span class="tag progress">Rang ${s.rank}</span>` : s.status === "forge" ? `<span class="tag forge">in der Schmiede</span>` : `<span class="tag">fehlt</span>`; };
    const how = (i) => { const p = api.partsOf(i)[0]; const o = p?.options?.[0]; return o ? api.linkify(o.text) : i.prime ? "Prime: aus Void-Relikten" : ""; };
    const groups = {};
    for (const i of fresh) (groups[i.group] ||= []).push(i);
    return `<div class="hero"><div class="kicker">Wiedereinstieg</div><h1 class="ptitle">Seit du weg warst</h1>
        <div class="m sub">Was sich seit deiner Pause im Spiel getan hat und was davon dir fehlt.</div>
        <label class="hi-since">Pause seit <input type="date" id="hi-since" value="${esc(since)}" max="${dayKey()}"></label></div>
      <section class="lv-sec hi-start"><h2>So startest du am besten</h2><ol class="hi-steps">
        <li><a href="#/live">Live für dich</a> ansehen: laufende Invasionen und Alarme mit Teilen, die dir fehlen.</li>
        <li>${missing.length ? `${missing.length} neue Item${missing.length > 1 ? "s" : ""} fehlen dir, zum Beispiel ${missing.slice(0, 3).map((i) => `<a href="${api.itemHref(i.id)}">${esc(i.name)}</a>`).join(", ")}.` : "Alle neuen Items hast du schon."}</li>
        <li>${ups.some((u) => u.fav) ? `<a href="${api.itemHref("/Lotus/Powersuits/Banshee/Banshee")}">Banshee</a> neu kennenlernen: <a href="${api.itemHref("/Lotus/Powersuits/Banshee/Banshee")}">ihre Seite</a> zeigt die neuen Fähigkeiten.` : `Im <a href="#/plan">Plan</a> weitermachen.`}</li>
        <li>Wenn du länger weg warst: einmal die <a href="#/inventur">Inventur</a> laufen lassen, dann stimmen Relikte und Teile wieder.</li></ol></section>
      ${ups.length ? `<h2>Große Updates</h2><div class="hi-ups">${ups.map((u) => `<article class="hi-up${u.fav ? " fav" : ""}"><div class="hi-date">${dayDe(u.date, { day: "numeric", month: "short", year: "numeric" })}</div>
        <div><b>${esc(u.name)}</b>${u.fav ? ` <span class="tag ready">betrifft ${esc(u.fav)}</span>` : ""}<ul>${u.bits.map((b) => `<li>${api.linkify(b)}</li>`).join("")}</ul><a class="m" href="${esc(u.url)}" target="_blank" rel="noopener">Patch Notes</a></div></article>`).join("")}</div>` : `<div class="note">Seit diesem Datum gab es kein großes Update, das hier steht.</div>`}
      <h2>Neue Items seit ${dayDe(since, { day: "numeric", month: "long" })} <span class="muted">${fresh.length}</span></h2>
      ${Object.entries(groups).map(([g, list]) => `<h3 class="h3">${esc(g)}</h3><div class="hi-items">${list.map((i) => `<a class="hi-item" href="${api.itemHref(i.id)}">${api.imgHtml(i)}<div><b>${esc(i.name)}</b> ${tag(i)}<div class="m">${dayDe(i.released)}${how(i) ? ` · ${how(i).replace(/<[^>]+>/g, "")}` : ""}</div></div></a>`).join("")}</div>`).join("") || `<div class="m">Keine neuen Items.</div>`}`;
  }
  document.addEventListener("change", (ev) => {
    if (ev.target.id !== "hi-since" || !ev.target.value) return;
    state.parts.awaySince = ev.target.value;
    api.touchParts();
  });

  // ---------- Pech-Zähler (Teil-Seite) ----------
  // Chance je Versuch: beste direkte Missions-Belohnung, sonst bestes Relikt (je Öffnung, intakt).
  function chanceOf(i, p) {
    const key = `${i.id}|${p.part}`;
    const mi = api.missionIdx?.();
    const direct = mi?.partWhere?.[key]?.[0] || (p.part === "Blueprint" ? mi?.partWhere?.[i.id]?.[0] : null);
    if (direct) return { c: direct.c / 100, what: `Run auf ${state.missions.nodes[direct.node]?.n || direct.node}${direct.rot ? ` (${direct.rot})` : ""}`, unit: "Runs", node: direct.node };
    const rel = (api.partRelics()[key] || []).slice().sort((a, b) => (b.c || 0) - (a.c || 0))[0];
    if (rel?.c) return { c: rel.c / 100, what: `geöffnetes ${rel.relic}-Relikt (intakt)`, unit: "Relikte" };
    return null;
  }
  function triesHtml(i, p) {
    const key = `${i.id}|${p.part}`;
    const n = state.parts.tries?.[key] || 0;
    const ch = chanceOf(i, p);
    if (!ch) return "";
    const got = 1 - Math.pow(1 - ch.c, n);
    const median = Math.ceil(Math.log(0.5) / Math.log(1 - ch.c));
    const verdict = !n ? `Im Schnitt dauert es ${median} ${ch.unit}.` : got < 0.5 ? `Noch ganz normal: Nur ${Math.round(got * 100)} % hätten es nach ${n} ${ch.unit} schon.`
      : got < 0.9 ? `Etwas Pech: ${Math.round(got * 100)} % hätten es nach ${n} ${ch.unit} schon.` : `Echtes Pech: ${Math.round(got * 100)} % hätten es schon. Bleib dran, jeder Versuch hat dieselbe Chance.`;
    const pct = Math.min(100, got * 100);
    return `<section class="hi-luck"><div class="hi-luckh"><div><b>Pech-Zähler</b><div class="m">${(ch.c * 100).toFixed(ch.c < 0.1 ? 1 : 0).replace(".", ",")} % je ${esc(ch.what)}</div></div>
        <div class="stepper" data-tries="${esc(key)}"><button data-tr="-1" aria-label="weniger">−</button><span>${n}</span><button data-tr="1" aria-label="ein Versuch mehr">+</button></div></div>
      <div class="hi-meter"><span style="width:${pct.toFixed(1)}%"></span><i style="left:${Math.min(100, (median / Math.max(n, median * 2)) * 100).toFixed(1)}%" title="Hälfte der Spieler"></i></div>
      <div class="m">${esc(verdict)}</div>${ch.node && state.profile?.missions?.[ch.node] ? `<div class="m">Laut Profil hast du ${esc(state.missions.nodes[ch.node]?.n || ch.node)} insgesamt ${state.profile.missions[ch.node].c}× abgeschlossen.</div>` : ""}</section>`;
  }
  document.addEventListener("click", (ev) => {
    const b = ev.target.closest?.("[data-tr]");
    if (!b) return;
    const key = b.closest("[data-tries]").dataset.tries;
    const t = (state.parts.tries ||= {});
    t[key] = Math.max(0, (t[key] || 0) + Number(b.dataset.tr));
    if (!t[key]) delete t[key];
    api.touchParts();
  });

  return { page, returnPage, sideCard, snapshot, triesHtml, waves, allDays };
};
