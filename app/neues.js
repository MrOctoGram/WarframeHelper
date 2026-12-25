// Was ist neu für mich? (#/wiedereinstieg) und Tipp des Tages (#/heute, #/tipps).
// Texte: data/neuerungen.json (Fristen und Neuerungen je Update) und data/tipps.json (geprüfte Tipps mit Quelle).
// „Kenn ich“ und „Erledigt“ stehen in owned-parts.json unter "newsSeen" ({id: Datum}) und gelten damit auf allen Geräten.
window.WFH_NEUES = function (api) {
  "use strict";
  const { state, esc } = api;
  const DAY = 864e5;
  const dayKey = (t = Date.now()) => new Date(t).toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });
  const dayDe = (k, opts = { day: "numeric", month: "long" }) => new Date(`${k}T12:00:00Z`).toLocaleDateString("de-DE", opts);

  // ---------- Daten (erst laden, wenn eine Seite sie braucht) ----------
  const files = {};
  function load(name) {
    const f = (files[name] ||= { data: null, error: false, busy: false });
    if (!f.data && !f.busy && !f.error) {
      f.busy = true;
      fetch(`data/${name}.json?v=${window.WFH_V}`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
        .then((d) => { f.data = d; }).catch(() => { f.error = true; }).finally(() => { f.busy = false; api.render(); });
    }
    return f;
  }
  const seen = () => state.parts.newsSeen || {};
  const isSeen = (id) => !!seen()[id];

  // ---------- Fristen: läuft gerade und verschwindet bald ----------
  function deadlines() {
    const now = Date.now();
    return (load("neuerungen").data?.fristen || []).filter((f) => Date.parse(f.until) > now).sort((a, b) => Date.parse(a.von) - Date.parse(b.von) || Date.parse(a.until) - Date.parse(b.until));
  }
  const when = (iso) => new Date(iso).toLocaleString("de-DE", { weekday: "short", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" });
  function left(iso) {
    const h = Math.floor((Date.parse(iso) - Date.now()) / 36e5);
    return h >= 48 ? `noch ${Math.floor(h / 24)} Tage` : h >= 1 ? `noch ${h} Std.` : "gleich vorbei";
  }
  // short: eine Zeile für „Heute“, der Titel führt zur Ankündigung
  function deadlineRow(f, short) {
    const soon = Date.parse(f.von) > Date.now(), done = isSeen(f.id);
    return `<div class="nw-dl${done ? " done" : ""}">
      <button class="dchk" data-newsdone="${esc(f.id)}" aria-pressed="${done}" aria-label="${done ? "Nicht erledigt" : "Erledigt"}: ${esc(f.t)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l10 10-10 10L2 12z"/><path class="ck" d="M7.5 12.2l3 3 6-6.4"/></svg></button>
      <div class="nw-dlb">${short ? `<a href="${esc(f.url)}" target="_blank" rel="noopener"><b>${esc(f.t)}</b></a></div>` : `<b>${esc(f.t)}</b><div class="m">${esc(f.s)} <a href="${esc(f.url)}" target="_blank" rel="noopener">Ankündigung</a></div></div>`}
      <div class="nw-end${soon ? " later" : ""}"><b>${soon ? `ab ${when(f.von)}` : left(f.until)}</b><small>bis ${when(f.until)}</small></div></div>`;
  }
  // Auf Heute: nur, was schon läuft und noch nicht abgehakt ist
  function todayDeadlines() {
    const l = deadlines().filter((f) => Date.parse(f.von) <= Date.now() && !isSeen(f.id));
    return l.length ? `<section class="side-card nw-dls"><h2>Nur noch kurz im Spiel</h2>${l.map((f) => deadlineRow(f, true)).join("")}</section>` : "";
  }

  // ---------- Neuerungen ----------
  const KINDS = [["alle", "Alles"], ["frame", "Warframes"], ["waffe", "Waffen"], ["ort", "Orte und Modi"], ["mechanik", "Mechanik"], ["komfort", "Komfort"]];
  const kindDe = { frame: "Warframe", waffe: "Waffe", ort: "Ort oder Modus", mechanik: "Mechanik", komfort: "Komfort" };
  let kind = "alle";
  const since = () => state.parts.awaySince || "2026-06-01";
  let names = null, namesOf = null;
  function byName(n) {
    if (namesOf !== state.items) { namesOf = state.items; names = Object.fromEntries(state.items.map((i) => [i.name, i])); }
    return names[n];
  }
  const tag = (s) => s.status === "done" ? `<span class="tag done">gemeistert</span>` : s.status === "progress" ? `<span class="tag progress">Rang ${s.rank}</span>` : s.status === "forge" ? `<span class="tag forge">in der Schmiede</span>` : `<span class="tag">fehlt</span>`;
  const pill = (i, extra = "") => `<a class="nw-pill" href="${api.itemHref(i.id)}">${api.imgHtml(i)}<span>${esc(i.name)}</span>${extra}</a>`;

  // Dein Stand: kleine Listen mit Status, große (Prime Legends) nur mit dem, was fehlt
  function standHtml(t, st) {
    let out = "";
    const items = (t.items || []).map(byName).filter((i) => i && st[i.id]);
    if (items.length > 9) {
      const miss = items.filter((i) => st[i.id].status === "missing");
      out += `<div class="nw-stand"><b>${miss.length ? `${miss.length} von ${items.length} fehlen dir` : `Du hast alle ${items.length}`}</b>${miss.length ? `<div class="nw-pills">${miss.map((i) => pill(i)).join("")}</div>` : ""}</div>`;
    } else if (items.length) out += `<div class="nw-pills">${items.map((i) => pill(i, tag(st[i.id]))).join("")}</div>`;
    const own = (t.own || []).map(byName).filter((i) => i && st[i.id] && !["missing", "forge"].includes(st[i.id].status));
    if (own.length) out += `<div class="nw-stand"><b>Betrifft deine Ausrüstung</b><div class="nw-pills">${own.map((i) => pill(i)).join("")}</div></div>`;
    return out;
  }
  function topicCard(t, st) {
    const done = isSeen(t.id);
    return `<article class="nw-card${done ? " done" : ""}${t.fav && !done ? " fav" : ""}" id="nw-${esc(t.id)}">
      <header><span class="nw-kind">${kindDe[t.k] || ""}</span>${t.fav ? `<span class="tag ready">für dich: ${esc(t.fav)}</span>` : ""}
        <button class="mini nw-know" data-newsdone="${esc(t.id)}" aria-pressed="${done}">${done ? "Wieder zeigen" : "Kenn ich"}</button></header>
      <h3>${esc(t.t)}</h3>${done ? "" : `<p>${api.linkify(t.s)}</p>${standHtml(t, st)}
      ${t.d ? `<details><summary>So geht’s und was sich ändert</summary><ul>${t.d.map((x) => `<li>${api.linkify(x)}</li>`).join("")}</ul></details>` : ""}
      ${t.link ? `<a class="m" href="${esc(t.link[0])}">${esc(t.link[1])} ›</a>` : ""}`}</article>`;
  }
  // Alle Items aus der Datenbank, die seit der Pause erschienen sind (auch ohne eigenen Text)
  function freshHtml(st) {
    const fresh = state.items.filter((i) => (i.released || "") >= since()).sort((a, b) => b.released.localeCompare(a.released) || a.name.localeCompare(b.name));
    if (!fresh.length) return "";
    const how = (i) => api.partsOf(i)[0]?.options?.[0]?.text || (i.prime ? "aus Void-Relikten" : "");
    const miss = fresh.filter((i) => st[i.id].status === "missing").length;
    return `<details class="nw-all"><summary><b>Alle ${fresh.length} neuen Items</b> <span class="m">${miss ? `${miss} fehlen dir` : "hast du alle"}</span></summary>
      <div class="hi-items">${fresh.map((i) => `<a class="hi-item" href="${api.itemHref(i.id)}">${api.imgHtml(i)}<div><b>${esc(i.name)}</b> ${tag(st[i.id])}<div class="m">${esc(i.group)} · ${dayDe(i.released, { day: "numeric", month: "numeric" })}${how(i) ? ` · ${esc(how(i))}` : ""}</div></div></a>`).join("")}</div></details>`;
  }
  function returnPage() {
    const f = load("neuerungen");
    const st = api.itemStatusMap();
    const hero = (sub) => `<div class="hero"><div class="kicker">Neuerungen</div><h1 class="ptitle">Seit du weg warst</h1><div class="m sub">${sub}</div>
      <label class="hi-since">Pause seit <input type="date" id="hi-since" value="${esc(since())}" max="${dayKey()}"></label></div>`;
    if (!f.data) return hero("Was sich seit deiner Pause getan hat.") + (f.error ? `<div class="note">Die Neuerungen konnten nicht geladen werden. Bitte die Seite neu laden.</div>` : `<div class="empty">Lade Neuerungen …</div>`) + freshHtml(st);
    const ups = f.data.updates.filter((u) => u.date >= since());
    const all = ups.flatMap((u) => u.themen);
    const known = all.filter((t) => isSeen(t.id)).length;
    const first = all.filter((t) => t.first && !isSeen(t.id)).sort((a, b) => a.first - b.first);
    const dls = deadlines();
    const count = (k) => k === "alle" ? all.length : all.filter((t) => t.k === k).length;
    return hero(`Was neu ist, was es dir bringt und was dir davon fehlt.${all.length ? ` <b>${known} von ${all.length}</b> kennst du schon.` : ""}`)
      + (dls.length ? `<section class="lv-sec nw-dls"><h2>Nur noch kurz im Spiel</h2>${dls.map((f) => deadlineRow(f)).join("")}</section>` : "")
      + (first.length ? `<section class="lv-sec hi-start"><h2>Damit anfangen</h2><ol class="hi-steps">${first.map((t) => `<li><button class="nw-jump" data-newsjump="${esc(t.id)}">${esc(t.t)}</button><div class="m">${esc(t.s)}</div></li>`).join("")}</ol></section>` : "")
      + (all.length ? `<div class="chips nw-chips">${KINDS.filter(([k]) => count(k)).map(([k, l]) => `<button class="chip${kind === k ? " on" : ""}" data-newskind="${k}" aria-pressed="${kind === k}">${l}<small>${count(k)}</small></button>`).join("")}</div>`
        : `<div class="note">Seit diesem Datum gab es kein großes Update, das hier steht.</div>`)
      + ups.map((u) => {
        const list = u.themen.filter((t) => kind === "alle" || t.k === kind);
        return list.length ? `<section class="nw-up"><div class="nw-uph"><span class="hi-date">${dayDe(u.date, { day: "numeric", month: "long", year: "numeric" })}</span><h2>${esc(u.name)}</h2><div class="m">${esc(u.kurz)} <a href="${esc(u.url)}" target="_blank" rel="noopener">Patch Notes (englisch)</a></div></div>
          <div class="nw-grid">${[...list].sort((a, b) => isSeen(a.id) - isSeen(b.id)).map((t) => topicCard(t, st)).join("")}</div></section>` : "";
      }).join("")
      + freshHtml(st) + `<div class="m">Zusammengefasst aus den offiziellen Patch Notes, Stand ${dayDe(f.data.stand, { day: "numeric", month: "long", year: "numeric" })}.</div>`;
  }

  // ---------- Tipp des Tages ----------
  // Feste, gemischte Reihenfolge: Jeder Tipp kommt einmal dran, bevor sich etwas wiederholt.
  let step = 0, stepDay = dayKey(), tipKind = "alle";
  function order(n) {
    const a = [...Array(n).keys()];
    let s = 20261225;
    for (let i = n - 1; i > 0; i--) { s = (s * 1103515245 + 12345) % 2147483648; const j = Math.floor((s / 2147483648) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function tipOf(offset = 0) {
    const l = load("tipps").data?.tipps;
    if (!l?.length) return null;
    const day = Math.floor(Date.parse(`${dayKey()}T12:00:00Z`) / DAY);
    return l[order(l.length)[(day + offset) % l.length]];
  }
  const tipBody = (t) => `<p>${api.linkify(t.x)}</p><div class="nw-tipf">${t.l ? `<a href="${esc(t.l[0])}">${esc(t.l[1])} ›</a>` : ""}<a class="m" href="${esc(t.q)}" target="_blank" rel="noopener">Quelle: Wiki</a></div>`;
  function tipCard() {
    if (stepDay !== dayKey()) { step = 0; stepDay = dayKey(); }
    const t = tipOf(step);
    if (!t) return "";
    return `<section class="side-card nw-tip"><div class="nw-tiph"><span class="kicker">${step ? "Noch ein Tipp" : "Tipp des Tages"} · ${esc(t.k)}</span></div><h2>${esc(t.t)}</h2>${tipBody(t)}
      <div class="nw-tipb"><button class="mini" data-tipnext>Noch einer</button><a class="mini" href="#/tipps">Alle Tipps</a></div></section>`;
  }
  function tipsPage() {
    const f = load("tipps");
    const l = f.data?.tipps;
    if (!l) return `<h1>Tipps</h1><div class="empty">${f.error ? "Die Tipps konnten nicht geladen werden. Bitte die Seite neu laden." : "Lade Tipps …"}</div>`;
    const kinds = ["alle", ...new Set(l.map((t) => t.k))];
    const today = tipOf();
    const list = l.filter((t) => tipKind === "alle" || t.k === tipKind);
    return `<div class="hero"><div class="kicker">Kurz erklärt</div><h1 class="ptitle">Alle Tipps</h1><div class="m sub">${l.length} Mechaniken in je zwei, drei Sätzen. Jeden Tag steht einer davon auf <a href="#/heute">Heute</a>.</div></div>
      <div class="chips nw-chips">${kinds.map((k) => `<button class="chip${tipKind === k ? " on" : ""}" data-tipkind="${esc(k)}" aria-pressed="${tipKind === k}">${k === "alle" ? "Alle" : esc(k)}<small>${k === "alle" ? l.length : l.filter((t) => t.k === k).length}</small></button>`).join("")}</div>
      <div class="nw-grid">${list.map((t) => `<article class="nw-card${t === today ? " fav" : ""}"><header><span class="nw-kind">${esc(t.k)}</span>${t === today ? `<span class="tag ready">heute</span>` : ""}</header><h3>${esc(t.t)}</h3>${tipBody(t)}</article>`).join("")}</div>`;
  }

  // ---------- Klicks ----------
  document.addEventListener("click", (ev) => {
    const at = (s) => ev.target.closest?.(s);
    const s = at("[data-newsdone]");
    if (s) {
      const m = (state.parts.newsSeen ||= {}), id = s.dataset.newsdone;
      if (m[id]) delete m[id]; else m[id] = dayKey();
      api.touchParts();
      return;
    }
    const k = at("[data-newskind]");
    if (k) { kind = k.dataset.newskind; api.render(); return; }
    const j = at("[data-newsjump]");
    if (j) {
      if (kind !== "alle") { kind = "alle"; api.render(); }
      const el = document.getElementById(`nw-${j.dataset.newsjump}`);
      if (!el) return;
      const d = el.querySelector("details");
      if (d) d.open = true;
      el.scrollIntoView({ behavior: document.documentElement.classList.contains("calm") ? "auto" : "smooth", block: "center" });
      return;
    }
    if (at("[data-tipnext]")) { step++; api.render(); return; }
    const tk = at("[data-tipkind]");
    if (tk) { tipKind = tk.dataset.tipkind; api.render(); }
  });
  document.addEventListener("change", (ev) => {
    if (ev.target.id !== "hi-since" || !ev.target.value) return;
    state.parts.awaySince = ev.target.value;
    api.touchParts();
  });

  return { returnPage, tipCard, tipsPage, todayDeadlines };
};
