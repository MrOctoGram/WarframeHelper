// WarframeHelper: lockere Ziele (#/ziele) mit Fortschritt und "Worauf hast du Lust?".
// Bewusst ohne Fristen, Serien oder Pflichtpläne: Ziele lassen sich jederzeit parken oder streichen.
// Daten: owned-parts.json unter "goals" = [{ id, k: "item"|"group"|"mr"|"free", ref, t, at, base?, mr0?, paused?, doneAt? }]
// app.js ruft window.WFH_GOALS(api) einmal auf und bekommt { page, card, hud, itemButton } zurück.
window.WFH_GOALS = (api) => {
  "use strict";
  const { state, esc, fmt } = api;
  const SHOW_ON_PLAN = 3;

  const list = () => (state.parts.goals ||= []);
  const active = () => list().filter((g) => !g.doneAt && !g.paused);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const itemName = (i) => (i.de && i.de !== i.name ? i.de : i.name);

  // ---------- Meisterschaftsrang: Punkte je Rang ----------
  // Bis MR 30: 2.500 × Rang². Danach (Legendär) je Rang 147.500 mehr.
  const mrPoints = (n) => (n <= 30 ? 2500 * n * n : 2250000 + 147500 * (n - 30));
  const mrName = (n) => (n <= 30 ? `MR ${n}` : `Legendär ${n - 30}`);
  const itemsEarned = () => Object.values(api.itemStatusMap()).reduce((s, x) => s + x.earned, 0);

  // ---------- Nächster Schritt für ein Item ----------
  // kind: farm | relic | build | level | trade | other  (für "Worauf hast du Lust?")
  function itemStep(i) {
    const st = api.itemStatusMap()[i.id];
    if (!st) return null;
    if (st.status === "done") return { kind: "done", text: "Gemeistert", pct: 1 };
    if (st.status === "progress") {
      return { kind: "level", text: st.rank ? `Leveln: Rang ${st.rank} von ${i.cap}` : "Gebaut, jetzt leveln",
        html: `${api.linkItem(i)} leveln <span class="muted">Rang ${st.rank}/${i.cap}, +${fmt(st.open)} Mastery</span>`, pct: 0.5 + 0.5 * (st.rank / i.cap) };
    }
    if (api.foundryList().some((x) => x.id === i.id)) return { kind: "build", text: "Steckt in der Schmiede", html: `${api.linkItem(i)} steckt in der Schmiede <span class="muted">(abholen, dann leveln)</span>`, pct: 0.5 };
    const pr = api.partProgress(i);
    if (!pr || !pr.need) return { kind: "other", text: "Fundort auf der Item-Seite", html: `${api.linkItem(i)}: Fundort auf der Item-Seite`, pct: 0 };
    const share = pr.have / pr.need;
    if (pr.waiting) return { kind: "build", text: "Bauteile in der Schmiede", html: `${api.linkItem(i)}: ${pr.building.map(api.partDe).map(esc).join(", ")} in der Schmiede <span class="muted">(danach das Item bauen)</span>`, pct: 0.45 };
    if (!pr.missing.length) {
      const what = pr.toBuild.length ? `erst ${pr.toBuild.map(api.partDe).map(esc).join(", ")} bauen` : "in der Schmiede bauen";
      return { kind: "build", text: pr.toBuild.length ? "Bauteile bauen" : "Alle Teile da: bauen", html: `${api.linkItem(i)}: ${what}`, pct: 0.45 };
    }
    // Fehlendes Teil: was nicht im Vault ist zuerst, eigene Relikte zuerst
    const rel = api.partRelics();
    const owned = state.owned?.counts || {};
    const ranked = pr.missing.map((p) => {
      const rs = rel[api.partKey(i.id, p.part)] || [];
      const mine = rs.find((r) => owned[r.relic] > 0);
      const open = rs.find((r) => !r.v);
      return { p, rs, mine, open, score: mine ? 0 : p.how === "vaulted" && !open ? 3 : open ? 1 : 2 };
    }).sort((a, b) => a.score - b.score);
    const x = ranked[0];
    const part = `<a href="${api.partHref(i.id, x.p.part)}">${esc(itemName(i))} ${esc(api.partDe(x.p))}</a>`;
    const more = pr.missing.length > 1 ? ` <span class="muted">(+${pr.missing.length - 1} weitere Teile)</span>` : "";
    const pct = 0.4 * share;
    if (x.mine) return { kind: "relic", text: `${x.mine.relic} öffnen`, pct,
      html: `${part}: <a href="${api.relicHref(x.mine.relic)}">${esc(x.mine.relic)}</a> öffnen <span class="muted">(${owned[x.mine.relic]}× im Bestand)</span>${more}` };
    if (x.open) {
      const where = state.relics?.[x.open.relic]?.best?.[0]?.text;
      return { kind: "relic", text: `${x.open.relic} farmen`, pct,
        html: `${part}: aus <a href="${api.relicHref(x.open.relic)}">${esc(x.open.relic)}</a>${where ? ` <span class="muted">· Relikt gibt es: ${esc(where)}</span>` : ""}${more}` };
    }
    if (x.p.how === "vaulted" || x.rs.length) return { kind: "trade", text: "Im Vault: Handel oder Varzia", pct,
      html: `${part}: im Vault, also per Handel oder bei Varzia${more}` };
    const o = x.p.options?.[0];
    return { kind: "farm", text: o ? o.text : "Fundort auf der Teil-Seite", pct,
      html: `${part}: ${o ? esc(o.text) : "Fundort auf der Teil-Seite"}${o?.tip ? ` <span class="muted">· Tipp: ${esc(o.tip)}</span>` : ""}${more}` };
  }

  // ---------- Gruppen ----------
  const GROUPS = {
    "Prime-Warframes": (i) => i.group === "Warframes" && i.prime,
  };
  const groupFn = (ref) => GROUPS[ref] || ((i) => i.group === ref);
  const groupNames = () => [...new Set(state.items.map((i) => i.group))].sort((a, b) => a.localeCompare(b, "de")).concat(Object.keys(GROUPS));
  function groupInfo(ref) {
    const sm = api.itemStatusMap();
    const items = state.items.filter(groupFn(ref));
    const done = items.filter((i) => sm[i.id].status === "done").length;
    // Nächstes Item: das, bei dem am wenigsten fehlt
    const open = items.filter((i) => sm[i.id].status !== "done" && i.mr <= (state.profile?.mr ?? 99))
      .map((i) => ({ i, s: itemStep(i) })).filter((x) => x.s)
      .sort((a, b) => (a.s.kind === "trade") - (b.s.kind === "trade") || b.s.pct - a.s.pct || sm[b.i.id].open - sm[a.i.id].open);
    return { total: items.length, done, open };
  }

  // ---------- Stand eines Ziels ----------
  function evalGoal(g) {
    if (g.k === "item") {
      const i = api.byId()[g.ref];
      if (!i) return { title: g.t || "Unbekanntes Item", pct: 0, steps: [], reached: false, sub: "Item nicht mehr in den Daten" };
      const s = itemStep(i);
      const st = api.itemStatusMap()[i.id];
      const pr = api.partProgress(i);
      const stage = st.status === "done" ? 3 : st.status === "progress" ? 2 : st.status === "forge" || pr && pr.need && !pr.missing.length ? 1 : 0;
      const track = ["Teile", "Bauen", "Leveln"].map((n, k) => `<span class="gt${k < stage ? " ok" : k === stage ? " now" : ""}">${k < stage ? "✓ " : ""}${n}${k === 0 && pr?.need && stage === 0 ? ` ${pr.have}/${pr.need}` : ""}${k === 2 && stage === 2 ? ` ${st.rank}/${i.cap}` : ""}</span>`).join("");
      return { title: itemName(i), href: api.itemHref(i.id), img: api.imgHtml(i), pct: s.pct, reached: st.status === "done", track, steps: s.kind === "done" ? [] : [s] };
    }
    if (g.k === "group") {
      const x = groupInfo(g.ref);
      const steps = x.open.slice(0, 2).map((o) => o.s);
      return { title: `Alle ${g.ref} meistern`, pct: x.total ? x.done / x.total : 0, reached: x.total > 0 && x.done >= x.total,
        sub: `${x.done} von ${x.total} gemeistert${x.open.length ? ` · am nächsten dran: ${x.open.slice(0, 3).map((o) => esc(itemName(o.i))).join(", ")}` : ""}`, steps };
    }
    if (g.k === "mr") {
      const mr = state.profile?.mr ?? 0;
      const target = g.ref;
      const reached = mr >= target;
      const need = Math.max(1, mrPoints(target) - mrPoints(g.mr0 ?? mr));
      const got = Math.max(0, itemsEarned() - (g.base ?? itemsEarned()));
      const pct = reached ? 1 : Math.min(0.99, got / need);
      // Schnellste Punkte: Items leveln, die schon da sind, dann fertige Bauten
      const sm = Object.values(api.itemStatusMap());
      const lvl = sm.filter((x) => x.status === "progress").sort((a, b) => b.open - a.open).slice(0, 2).map((x) => itemStep(x.item));
      return { title: `${mrName(target)} erreichen`, pct, reached,
        sub: reached ? `Du bist ${mrName(mr)}.` : `Seit du das Ziel gesetzt hast: +${fmt(got)} Mastery durch Items. Für ${mrName(target)} fehlen von ${mrName(g.mr0 ?? mr)} aus höchstens ${fmt(Math.max(0, need - got))} (Sternenkarte und Intrinsics zählen auch, die sieht die App nicht).`,
        steps: reached ? [] : lvl };
    }
    return { title: g.t, pct: g.doneAt ? 1 : 0, reached: false, sub: "Eigenes Ziel: hak es ab, wenn du es geschafft hast.", free: true, steps: [] };
  }

  // Erreichte Ziele merken (einmal feiern)
  function checkReached() {
    let changed = false;
    for (const g of list()) {
      if (g.doneAt || g.k === "free" || !state.profile) continue;
      if (evalGoal(g).reached) { g.doneAt = new Date().toISOString(); changed = true; }
    }
    if (changed) api.touchParts(true);
  }

  // ---------- Darstellung ----------
  const bar = (pct) => `<div class="bar gbar"><i style="width:${Math.round(pct * 100)}%"></i></div>`;
  function goalRow(g, opts = {}) {
    const e = evalGoal(g);
    const done = !!g.doneAt;
    const pctTxt = done ? "geschafft" : e.free ? "" : `${Math.round(e.pct * 100)} %`;
    const tools = opts.tools ? `<div class="gtools">
        ${e.free && !done ? `<button class="mini" data-gdone="${esc(g.id)}">✓ Geschafft</button>` : ""}
        ${done ? "" : `<button class="mini" data-gpause="${esc(g.id)}">${g.paused ? "Weiter verfolgen" : "Parken"}</button>`}
        <button class="mini" data-gdel="${esc(g.id)}" aria-label="Ziel entfernen">Entfernen</button></div>` : "";
    const title = e.href ? `<a href="${e.href}">${esc(e.title)}</a>` : esc(e.title);
    const steps = !done && !g.paused && e.steps.length ? `<div class="gnext">${e.steps.map((s) => `<div>› ${s.html || esc(s.text)}</div>`).join("")}</div>` : "";
    return `<div class="goal${done ? " done" : ""}${g.paused ? " paused" : ""}">
      ${e.img ? `<div class="gimg">${e.img}</div>` : `<div class="gimg gsym">${g.k === "mr" ? "MR" : g.k === "group" ? "∑" : "✦"}</div>`}
      <div class="gbody"><div class="gtop"><b>${title}</b><span class="gpct">${done ? "🎉 " : ""}${pctTxt}</span></div>
        ${e.free && !done ? "" : bar(done ? 1 : e.pct)}
        ${e.track && !done ? `<div class="gtrack">${e.track}</div>` : ""}
        ${e.sub && !done ? `<div class="m">${e.sub}</div>` : ""}
        ${done ? `<div class="m">Geschafft am ${new Date(g.doneAt).toLocaleDateString("de-DE")}. Stark!</div>` : g.paused ? `<div class="m">Geparkt. Läuft nicht weg.</div>` : ""}
        ${steps}${tools}</div></div>`;
  }

  // "Worauf hast du Lust?": ein Vorschlag aus den eigenen Zielen, passend zur Laune
  const MOODS = [
    { k: "farm", n: "Farmen", kinds: ["farm"] },
    { k: "relic", n: "Relikte", kinds: ["relic"] },
    { k: "build", n: "Schmiede", kinds: ["build"] },
    { k: "level", n: "Leveln", kinds: ["level"] },
    { k: "any", n: "🎲 Überrasch mich", kinds: null },
  ];
  let mood = null, pick = 0;
  function moodSteps(m) {
    const out = [];
    for (const g of active()) for (const s of evalGoal(g).steps) if (s.html && (m.kinds ? m.kinds.includes(s.kind) : s.kind !== "trade")) out.push({ g, s });
    return out;
  }
  function moodHtml() {
    if (!active().length) return "";
    const avail = MOODS.filter((m) => moodSteps(m).length);
    if (!avail.length) return "";
    let res = "";
    if (mood) {
      const m = MOODS.find((x) => x.k === mood);
      const all = m ? moodSteps(m) : [];
      if (all.length) {
        const x = all[pick % all.length];
        res = `<div class="gmood-res">› ${x.s.html}<div class="m">Für: ${esc(evalGoal(x.g).title)}${all.length > 1 ? ` · <button class="linkbtn" data-gmood="${esc(mood)}">anderer Vorschlag</button>` : ""}</div></div>`;
      } else res = `<div class="m">Dazu passt gerade keins deiner Ziele. Dann einfach spielen, worauf du Lust hast.</div>`;
    }
    return `<div class="gmood"><div class="m">Worauf hast du Lust?</div><div class="chips">${avail.map((m) => `<button class="chip${mood === m.k ? " on" : ""}" data-gmood="${m.k}">${m.n}</button>`).join("")}</div>${res}</div>`;
  }

  // Karte auf der Plan-Seite
  function card() {
    if (!state.profile || !state.farm) return "";
    checkReached();
    const act = active().slice(-SHOW_ON_PLAN).reverse();
    const fresh = list().filter((g) => g.doneAt && Date.now() - new Date(g.doneAt) < 3 * 86400000);
    if (!act.length && !fresh.length) {
      return `<a class="gcard gempty" href="#/ziele"><b>Lust auf ein Ziel?</b><div class="m">Such dir 1 bis 3 Sachen aus, auf die du Bock hast, zum Beispiel einen bestimmten Frame. Die App zeigt dann den nächsten Schritt. Ganz ohne Druck.</div><span class="dsgo">›</span></a>`;
    }
    return `<section class="gcard"><div class="gcard-h"><h2>Deine Ziele</h2><a class="mini" href="#/ziele">${active().length > SHOW_ON_PLAN ? `alle ${active().length} ` : ""}Ziele ›</a></div>
      ${fresh.map((g) => `<div class="gyay">🎉 Geschafft: <b>${esc(evalGoal(g).title)}</b></div>`).join("")}
      ${act.map((g) => goalRow(g)).join("")}${moodHtml()}</section>`;
  }

  function hud() {
    const a = active().length;
    if (!list().length) return "";
    const d = list().filter((g) => g.doneAt).length;
    return `<a href="#/ziele"><span>Ziele</span><b>${a ? `${a} offen` : "keins offen"}${d ? ` · ${d} geschafft` : ""}</b></a>`;
  }

  // Ideen: was sich gerade lohnt oder leicht ist
  function ideas() {
    const sm = api.itemStatusMap();
    const have = new Set(list().filter((g) => g.k === "item" && !g.doneAt).map((g) => g.ref));
    const out = [];
    const mr = state.profile?.mr ?? 0;
    if (!list().some((g) => g.k === "mr" && !g.doneAt)) out.push({ k: "mr", ref: mr + 1, label: `${mrName(mr + 1)}`, why: "nächster Rang" });
    const cand = state.items.filter((i) => !have.has(i.id) && sm[i.id].status !== "done" && i.mr <= mr).map((i) => ({ i, s: itemStep(i) })).filter((x) => x.s && x.s.pct > 0.2);
    cand.sort((a, b) => b.s.pct - a.s.pct || sm[b.i.id].open - sm[a.i.id].open);
    for (const x of cand.slice(0, 5)) out.push({ k: "item", ref: x.i.id, label: itemName(x.i), why: x.s.kind === "level" ? "schon gebaut" : x.s.kind === "build" ? "Teile da" : "fast alle Teile" });
    const meta = window.WFH_META;
    for (const m of [...(meta?.frames || []), ...(meta?.weapons || [])]) {
      const i = state.items.find((x) => x.name === m.name);
      if (i && !have.has(i.id) && sm[i.id].status === "missing" && out.length < 9) out.push({ k: "item", ref: i.id, label: itemName(i), why: "passt zu deinem Stil" });
    }
    return out;
  }

  function page() {
    checkReached();
    const all = list();
    const act = all.filter((g) => !g.doneAt && !g.paused).reverse();
    const parked = all.filter((g) => !g.doneAt && g.paused);
    const done = all.filter((g) => g.doneAt).sort((a, b) => b.doneAt.localeCompare(a.doneAt));
    const id = ideas();
    const names = [...new Set(state.items.flatMap((i) => [i.name, i.de]).filter(Boolean))].sort((a, b) => a.localeCompare(b, "de"));
    return `<div class="goals"><div class="hero"><div class="kicker">Ohne Druck</div><h1 class="ptitle">Deine Ziele</h1>
      <div class="m sub">Such dir aus, worauf du Lust hast. Keine Fristen, keine Serien: parken oder streichen geht jederzeit. Die App zeigt nur, wo du stehst und was als Nächstes ginge.</div></div>
      ${act.length ? `<section class="gcard">${act.map((g) => goalRow(g, { tools: true })).join("")}${moodHtml()}</section>` : `<div class="note">Noch kein Ziel offen. Unten eins aussuchen, 1 bis 3 reichen völlig.</div>`}
      <h2>Neues Ziel</h2>
      ${id.length ? `<div class="m">Ideen, die gerade gut passen:</div><div class="linkrow gideas">${id.map((x) => `<button class="pill" data-gadd="${x.k}" data-gref="${esc(String(x.ref))}">＋ ${esc(x.label)}<small>${esc(x.why)}</small></button>`).join("")}</div>` : ""}
      <form class="gform" data-gform="item"><input name="q" list="goal-items" placeholder="Item, z. B. Gara Prime oder Ignis Wraith" autocomplete="off"><button class="btn" type="submit">Als Ziel</button></form>
      <datalist id="goal-items">${names.map((n) => `<option value="${esc(n)}">`).join("")}</datalist>
      <form class="gform" data-gform="group"><select name="q" aria-label="Gruppe">${groupNames().map((n) => `<option>${esc(n)}</option>`).join("")}</select><button class="btn" type="submit">Alle meistern</button></form>
      <form class="gform" data-gform="free"><input name="q" maxlength="80" placeholder="Eigenes Ziel, z. B. Stahlpfad freischalten" autocomplete="off"><button class="btn" type="submit">Merken</button></form>
      <div class="m gmsg" id="goal-msg"></div>
      ${parked.length ? `<h2>Geparkt</h2>${parked.map((g) => goalRow(g, { tools: true })).join("")}` : ""}
      ${done.length ? `<h2>Geschafft</h2>${done.map((g) => goalRow(g, { tools: true })).join("")}` : ""}
      <div class="m">Ziele werden mit deinem Bestand gespeichert und sind auch am iPhone da.</div></div>`;
  }

  // Knopf auf der Item-Seite
  function itemButton(i) {
    const g = list().find((x) => x.k === "item" && x.ref === i.id && !x.doneAt);
    return g ? `<button class="mini gon" data-gdel="${esc(g.id)}" title="Ziel entfernen">★ Ist ein Ziel</button>` : `<button class="mini" data-gadd="item" data-gref="${esc(i.id)}">☆ Als Ziel merken</button>`;
  }

  // ---------- Bearbeiten ----------
  function add(k, ref, t) {
    const g = { id: uid(), k, ref, at: new Date().toISOString() };
    if (t) g.t = t;
    if (k === "mr") { g.mr0 = state.profile?.mr ?? 0; g.base = itemsEarned(); g.ref = Number(ref); }
    if (k === "item" && list().some((x) => x.k === "item" && x.ref === ref && !x.doneAt)) return "Das ist schon ein Ziel.";
    if (k === "group" && list().some((x) => x.k === "group" && x.ref === ref && !x.doneAt)) return "Das ist schon ein Ziel.";
    list().push(g);
    api.touchParts();
    return "";
  }
  const find = (id) => list().find((g) => g.id === id);
  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-gadd]");
    if (a) { e.preventDefault(); add(a.dataset.gadd, a.dataset.gref); return; }
    const d = e.target.closest("[data-gdel]");
    if (d) { e.preventDefault(); state.parts.goals = list().filter((g) => g.id !== d.dataset.gdel); api.touchParts(); return; }
    const p = e.target.closest("[data-gpause]");
    if (p) { e.preventDefault(); const g = find(p.dataset.gpause); if (g) { g.paused = !g.paused; api.touchParts(); } return; }
    const ok = e.target.closest("[data-gdone]");
    if (ok) { e.preventDefault(); const g = find(ok.dataset.gdone); if (g) { g.doneAt = new Date().toISOString(); api.touchParts(); } return; }
    const m = e.target.closest("[data-gmood]");
    if (m) { e.preventDefault(); if (mood === m.dataset.gmood) pick++; else { mood = m.dataset.gmood; pick = m.dataset.gmood === "any" ? Math.floor(Math.random() * 50) : 0; } api.render(); }
  });
  document.addEventListener("submit", (e) => {
    const f = e.target.closest("[data-gform]");
    if (!f) return;
    e.preventDefault();
    const q = f.q.value.trim();
    if (!q) return;
    const kind = f.dataset.gform;
    let msg = "";
    if (kind === "item") {
      const lq = q.toLowerCase();
      const i = state.items.find((x) => x.name.toLowerCase() === lq || (x.de || "").toLowerCase() === lq)
        || state.items.find((x) => x.name.toLowerCase().includes(lq) || (x.de || "").toLowerCase().includes(lq));
      msg = i ? add("item", i.id) : `Kein Item gefunden für „${q}“.`;
    } else if (kind === "group") msg = add("group", q);
    else msg = add("free", uid(), q);
    const el = document.getElementById("goal-msg");
    if (el) el.textContent = msg;
  });

  return { page, card, hud, itemButton };
};
