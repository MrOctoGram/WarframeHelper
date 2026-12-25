// Cockpit (#/cockpit): bildschirmfüllende Ansicht für den zweiten Bildschirm am PC, Dez 2026.
// Links wechselt je nach Spiel (Orbiter, Mission, Relikt-Belohnung; Daten vom PC-Programm über WFHPcView),
// Mitte der Plan, rechts Welt, Schmiede und Tagesaufgaben, unten Mastery und Sitzungsbilanz.
// Ohne PC-Programm (Browser, iPhone) zeigt die linke Spalte den nächsten Handgriff und die beste Mission.
window.WFH_COCKPIT = function (api) {
  "use strict";
  const { state, esc, fmt } = api;
  const AUTO_KEY = "wfh.cockpit.auto";
  const pc = () => window.WFHPcView || null;
  const pcSt = () => (pc() && pc().status ? pc().status() : null);
  const on = () => state.page?.kind === "cockpit";
  const back = () => window.WFHNav?.last() || "#/wiki"; // dahin, wo man vorher war
  const autoOpen = () => { try { return localStorage.getItem(AUTO_KEY) !== "0"; } catch { return true; } };

  // ---------- Zustand des Spiels ----------
  // relic: Belohnungsbildschirm (oder Belohnung der letzten 90 s noch nicht angetippt), mission, orbit, off (kein PC-Programm / Spiel aus)
  const TAKEN_KEY = "wfh.pc.taken";
  function mode(st) {
    if (!st || !st.game) return "off";
    const lr = st.lastRewards;
    let taken = {};
    try { taken = JSON.parse(localStorage.getItem(TAKEN_KEY) || "{}"); } catch {}
    const freshReward = lr && lr.at && lr.items?.length && Date.now() / 1000 - lr.at < 90 && !taken[lr.at];
    if (st.game.relicScreen || freshReward) return lr && lr.items?.length ? "relic" : st.mission ? "mission" : "orbit";
    if (st.mission) return "mission";
    return st.game.running ? "orbit" : "off";
  }
  const WHERE = { relic: "Belohnung wählen", mission: "Mission", orbit: "Orbiter", off: "" };

  // ---------- Bausteine ----------
  const card = (title, body, cls = "", h = "") => `<section class="ck-c ${cls}"><h2 class="ck-h${h ? " " + h : ""}">${title}</h2>${body}</section>`;

  function foundry() {
    const list = api.foundryList().slice().sort((a, b) => new Date(a.done) - new Date(b.done));
    if (!list.length) return `<div class="m">Leer. Unter „Plan“ siehst du, was du bauen kannst.</div>`;
    return list.slice(0, 5).map((x) => {
      const left = new Date(x.done) - Date.now();
      return `<div class="ck-row">${api.foundry.nameHtml(x)}${left <= 0 ? `<b class="ok">fertig</b>` : `<b>${esc(dur(left))}</b>`}</div>`;
    }).join("") + (list.length > 5 ? `<div class="m">und ${list.length - 5} weitere</div>` : "");
  }
  function dur(ms) {
    const m = Math.max(1, Math.round(ms / 60000));
    if (m < 60) return `${m} Min.`;
    const h = Math.floor(m / 60);
    if (h < 48) return `${h} Std.${m % 60 ? ` ${m % 60} Min.` : ""}`;
    return `${Math.round(h / 24)} Tage`;
  }

  // Die ersten Schritte des Plans, kurz
  function steps() {
    const out = [];
    const ready = api.foundryList().filter((x) => new Date(x.done) <= Date.now());
    if (ready.length) out.push({ t: `Schmiede: ${ready.map((x) => api.foundry.info(x).name).slice(0, 2).join(", ")} abholen`, s: ready.length > 2 ? `und ${ready.length - 2} weitere` : "Fertig gebaut, wartet auf dich", h: "#/plan" });
    const bn = L().buildNow();
    if (bn.length) out.push({ t: `${bn[0].name} bauen`, s: `${bn.length > 1 ? `und ${bn.length - 1} weitere sofort baubar · ` : ""}+${fmt(bn[0].mastery)} Mastery`, h: api.itemHref(bn[0].id), img: bn[0].i });
    const d = api.planData();
    if (d.crack[0]) { const c = d.crack[0]; out.push({ t: `${c.name} öffnen (${c.count}× da)`, s: `${c.items.slice(0, 2).join(", ")} fehlt dir`, h: api.relicHref(c.name) }); }
    if (d.pre?.[0]) {
      const c = d.pre[0];
      const miss = c.pr.missing.map((p) => api.partLeftDe(c.i, p));
      out.push(miss.length
        ? { t: `${c.i.de || c.i.name}: nur noch ${miss.join(", ")}`, s: `Brauchst du wieder für ${c.for.name} (+${fmt(c.st.open)} Mastery)${c.pr.missing[0].options?.[0] ? ` · ${c.pr.missing[0].options[0].text}` : ""}`, h: api.partHref(c.i.id, c.pr.missing[0].part), img: c.i }
        : { t: `${c.i.de || c.i.name} neu bauen`, s: `Danach ${c.for.name} (+${fmt(c.st.open)} Mastery)`, h: api.itemHref(c.i.id), img: c.i });
    }
    if (d.close[0]) { const c = d.close[0]; out.push({ t: `${c.i.name}: nur noch ${api.partLeftDe(c.i, c.p)}`, s: c.p.how === "vaulted" ? "Im Vault: Handel oder Varzia" : `Letztes Teil, dann +${fmt(c.st.open)} Mastery`, h: api.partHref(c.i.id, c.p.part), img: c.i }); }
    if (d.level[0] && out.length < 4) { const c = d.level[0]; out.push({ t: `${c.i.name} leveln`, s: `Rang ${c.st.rank} · +${fmt(c.st.open)} Mastery offen`, h: api.itemHref(c.i.id), img: c.i }); }
    return out.slice(0, 5);
  }
  // skip = so viele Schritte stehen schon groß unter „Jetzt dran“
  function stepsHtml(skip = 0, max = 5) {
    const s = steps().slice(skip, max);
    if (!s.length) return `<div class="m">Gerade nichts Dringendes. Schau in „Plan“ für die ganze Liste.</div>`;
    return `<ol class="ck-steps">${s.map((x, i) => `<li><span class="ck-dia">${i + 1 + skip}</span><a href="${x.h}">${x.img ? api.imgHtml(x.img, "ck-img") : `<span class="ck-img ck-noimg" aria-hidden="true"></span>`}<span><b>${esc(x.t)}</b><span class="m">${esc(x.s)}</span></span></a></li>`).join("")}</ol>`;
  }

  // Void-Risse, in denen deine lohnenden Relikte passen
  function fissures(max = 4) {
    const w = state.world;
    if (!w?.fissures || !state.relics) return "";
    const statusMap = api.itemStatusMap();
    const eras = new Set(Object.entries(state.owned.counts || {}).filter(([n, c]) => c && state.relics[n] && api.relicWorth(state.relics[n], statusMap).needed.length).map(([n]) => n.split(" ")[0]));
    const pref = /Survival|Defense|Überleben|Verteidigung/i;
    const list = w.fissures.filter((f) => new Date(f.expiry) > Date.now() && !f.isHard && (eras.has(f.tier) || (f.tier === "Omnia" && [...eras].some((e) => e !== "Requiem"))))
      .sort((a, b) => pref.test(b.missionType) - pref.test(a.missionType) || new Date(b.expiry) - new Date(a.expiry)).slice(0, max);
    if (!list.length) return "";
    return card("Void-Risse für deine Relikte", list.map((f) => `<div class="ck-row${pref.test(f.missionType) ? " pref" : ""}"><span><b>${esc(f.tier === "Omnia" ? "Alle" : f.tier)}</b> · ${esc(api.gloss(f.missionType))} · ${esc(api.gloss(f.node))}</span><span class="m">noch ${esc(dur(new Date(f.expiry) - Date.now()))}</span></div>`).join(""));
  }

  // ---------- Linke Spalte ----------
  const TAG = (h) => (h.v >= 3 ? ["fehlt dir", "ready"] : h.v === 1 ? ["Relikt", "ck-t"] : ["Mod", ""]);
  const hitLink = (h) => (h.h ? `<a href="${h.h}">${esc(h.t)}</a>` : esc(h.t));
  function bestMissionCard() {
    // Groß steht Toms Lieblingstyp (Überleben, Verteidigung), andere Typen darunter
    const best = L().bestMissions(10);
    const b = L().bestFavorite() || best[0];
    if (!b) return "";
    const more1 = best.filter((x) => x !== b).slice(0, 6);
    const typ = api.nodeTypeDe(b.node) || "";
    const sub = [typ && !b.node.n.includes(`(${typ})`) ? typ : "", b.pref ? "dein Lieblingstyp" : ""].filter(Boolean).join(" · ");
    const drop = (h) => { const [t, cls] = TAG(h); return `<div class="ck-drop"><span><b>${hitLink(h)}</b><span class="m">${h.rot ? `Rotation ${h.rot} · ` : ""}${String(h.c).replace(".", ",")} %${h.why ? ` · ${esc(h.why)}` : ""}</span></span><span class="tag ${cls}">${t}</span></div>`; };
    const more = more1.map((x) => {
      const t = api.nodeTypeDe(x.node) || "";
      const shown = x.hits.slice(0, 4);
      return `<div class="ck-mrow${x.pref ? " pref" : ""}"><a class="ck-mname" href="${api.missionHref(x.k)}"><b>${esc(x.node.n)}</b><span class="m">${esc([t && !x.node.n.includes(`(${t})`) ? t : "", x.pref ? "Lieblingstyp" : ""].filter(Boolean).join(" · "))}</span></a>
        <div class="ck-mits">${shown.map((h) => `<span class="ck-it v${h.v >= 3 ? 3 : h.v === 1 ? 1 : 0}">${hitLink(h)}</span>`).join("")}${x.hits.length > shown.length ? `<a class="ck-it more" href="${api.missionHref(x.k)}">+${x.hits.length - shown.length} weitere</a>` : ""}</div></div>`;
    }).join("");
    return card("Gute Mission für dich jetzt", `<a class="ck-mid" href="${api.missionHref(b.k)}">${esc(b.node.n)}</a>
      ${sub ? `<div class="m">${esc(sub)}</div>` : ""}
      <div class="ck-drops">${b.hits.slice(0, 5).map(drop).join("")}${b.hits.length > 5 ? `<a class="m ck-all" href="${api.missionHref(b.k)}">und ${b.hits.length - 5} weitere auf der Missionsseite</a>` : ""}</div>
      ${more ? `<div class="ck-more"><div class="m">Andere gute Missionen</div>${more}</div>` : ""}
      <a class="m ck-all" href="#/live">Alle Vorschläge unter „Live für dich“</a>`, "", "t");
  }
  function nowCard() {
    const s = steps()[0];
    if (!s) return card("Jetzt dran", `<div class="ck-big">Freie Wahl</div><div class="m">Nichts Dringendes offen. Farm, worauf du Lust hast.</div>`, "hero");
    return card("Jetzt dran", `<a class="ck-big" href="${s.h}">${esc(s.t)}</a><div class="m">${esc(s.s)}</div>`, "hero");
  }
  function relicLeft(st) {
    const names = st.lastRewards.items.map((x) => x.n || x.name);
    let ranked = null;
    try { ranked = window.wfhPc?.rankRewards ? window.wfhPc.rankRewards(names) : null; } catch { ranked = null; }
    // Bewertung und deutscher Name aus der App; "n" (Spieltext) und "unk" vom PC-Programm behalten
    const items = st.lastRewards.items.map((x, i) => ({ ...x, ...(ranked?.[i] || {}), n: x.n, unk: x.unk, need: x.need || ranked?.[i]?.prio <= 1 }));
    const best = items.find((x) => x.best) || items.find((x) => x.need) || null;
    const top = best
      ? card("Nimm das", `<div class="ck-big">${esc(best.name)}</div><div class="m">${esc(best.label || (best.need ? "Fehlt dir für Mastery" : ""))}</div>`, "go", "ok")
      : card("Belohnung wählen", `<div class="ck-big">Nichts davon fehlt dir</div><div class="m">Nimm, was am meisten Dukaten bringt.</div>`, "hero");
    let taken = {};
    try { taken = JSON.parse(localStorage.getItem(TAKEN_KEY) || "{}"); } catch {}
    const done = taken[st.lastRewards.at];
    const opts = items.map((x, i) => {
      const cls = `ck-opt${x === best ? " best" : ""}${x.unk ? " dim" : ""}${done && done === x.name ? " took" : ""}`;
      const inner = `<b>${esc(x.name)}</b><span class="m">${esc(x.unk ? "nicht sicher erkannt" : x.label || (x.need ? "fehlt dir" : ""))}</span>`;
      return x.unk || done ? `<div class="${cls}">${inner}</div>` : `<button type="button" class="${cls}" data-pick="${i}">${inner}</button>`;
    }).join("");
    const hint = done ? `Eingetragen: <b>${esc(done)}</b>` : "Tipp an, was du genommen hast. Das Spiel schreibt deine Wahl nicht ins Protokoll, so landet das Teil in deinem Bestand.";
    return top + card(`Alle ${items.length === 4 ? "vier " : ""}Optionen`, `<div class="ck-opts">${opts}</div><div class="m ck-hint">${hint}</div>`, "", "t");
  }
  // Oben links steht, was gerade zählt. Die Mission wird alle 2 Sekunden erneuert, alles darunter (low) nur beim Wechsel.
  function left() {
    const st = pcSt();
    const m = mode(st);
    if (m === "relic") return relicLeft(st);
    if (m === "mission") return (pc().missionHtml ? pc().missionHtml(true) : "");
    return nowCard() + bestMissionCard();
  }
  // In der Mission und bei der Relikt-Wahl ist links Platz: dort Plan und Risse, die Mitte gehört der Beute
  const busy = (m) => m === "mission" || m === "relic";
  const low = () => {
    const m = mode(pcSt());
    return busy(m) ? card("Dein Plan für diese Welle", stepsHtml(0, 3)) + (m === "mission" ? fissures(2) : "") : "";
  };
  function middle() {
    const m = mode(pcSt());
    if (m === "mission") return (pc().lootHtml ? pc().lootHtml() : "") + G().card();
    if (m === "relic") return G().card() + fissures();
    return `${steps().length > 1 ? card("Danach", stepsHtml(1)) : ""}${G().card()}${fissures()}`;
  }

  // ---------- Kopf und Fuß ----------
  const resetIn = () => { const d = new Date(); const n = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1); return dur(n - Date.now()); };
  function baro() {
    const b = state.world?.voidTrader;
    if (!b) return "";
    const a = new Date(b.activation), e = new Date(b.expiry), now = Date.now();
    return a > now ? `Baro <b>in ${esc(dur(a - now))}</b>` : e > now ? `Baro <b>da, noch ${esc(dur(e - now))}</b>` : "";
  }
  function chips() {
    const st = pcSt();
    const m = mode(st);
    const isPc = pc()?.isPc;
    const conn = !isPc ? "" : st ? `<span class="ck-chip"><i class="ck-dot${st.game?.running ? "" : " off"}"></i>${st.game?.running ? "Warframe läuft" : "Warframe aus"}</span>` : `<span class="ck-chip"><i class="ck-dot off"></i>PC-Programm verbindet …</span>`;
    const where = m !== "off" ? `<span class="ck-chip">Ort <b>${esc(m === "mission" && st.mission?.name ? st.mission.name + (st.mission.wave ? ` · Welle ${st.mission.wave}` : "") : WHERE[m])}</b></span>` : "";
    const b = baro();
    return `${conn}${where}<span class="ck-chip">Tages-Reset <b>${esc(resetIn())}</b></span>${b ? `<span class="ck-chip">${b}</span>` : ""}`;
  }
  function foot() {
    const statusMap = api.itemStatusMap();
    const vals = Object.values(statusMap);
    const done = vals.filter((x) => x.status === "done").length;
    const pct = vals.length ? Math.round((done / vals.length) * 100) : 0;
    const s = pcSt()?.session;
    const relN = Object.values(state.owned.counts || {}).reduce((a, b) => a + b, 0);
    const sess = s && s.count ? `<span class="ck-sep"></span><div class="ck-stat">Diese Sitzung <b>${fmt(s.count)} Relikte</b></div><span class="ck-sep"></span><div class="ck-stat">Davon gebraucht <b class="${s.need ? "ok" : ""}">${fmt(s.need)}</b></div><span class="ck-sep"></span><div class="ck-stat">Wert <b>~${fmt(s.plat)} Pl.</b></div>` : "";
    return `<div class="ck-ring" style="--p:${pct}"><b>${pct}%</b></div><div class="ck-stat">Gemeistert <b>${fmt(done)} / ${fmt(vals.length)}</b></div><span class="ck-sep"></span><div class="ck-stat">Relikte <b>${fmt(relN)}</b></div>${sess}
      <span class="ck-sp"></span><label class="ck-auto"${pc()?.isPc ? "" : " hidden"}><input type="checkbox" data-ckauto${autoOpen() ? " checked" : ""}> Beim Spielstart öffnen</label>`;
  }
  const clock = () => new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });

  function page() {
    if (!state.profile || !state.farm) return `<div class="empty">Lade deinen Stand …</div>`;
    const dm = D().mini();
    return `<div class="ck">
      <header class="ck-top"><a class="ck-brand" href="${back()}" title="Zurück (Esc)">Warframe<b>Helper</b></a>
        <span class="ck-who">${esc(state.profile.name)}<span class="mr">MR ${state.profile.mr}</span></span><span class="ck-sp"></span>
        <button type="button" class="findbtn" data-find aria-label="Alles durchsuchen"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg><span>Suchen …</span><kbd>/</kbd></button><span class="ck-chips" id="ck-chips">${chips()}</span><span class="ck-clock" id="ck-clock">${clock()}</span>
        ${pc()?.isPc ? `<a class="ck-x ck-gear" href="#/pc" title="PC-Programm: Einblendungen, Tasten" aria-label="PC-Programm"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/></svg></a>` : ""}
        <a class="ck-x" href="${back()}" title="Cockpit schließen (Esc)" aria-label="Cockpit schließen">×</a></header>
      <div class="ck-cols">
        <div class="ck-col"><div class="ck-in" id="ck-left">${left()}</div><div class="ck-in" id="ck-low">${low()}</div></div>
        <div class="ck-col" id="ck-mid">${middle()}</div>
        <div class="ck-col">${window.WFHCycles?.card(state.world) || ""}${card("Schmiede", foundry())}${card(esc(dm.head), dm.html, "ck-today")}</div>
      </div>
      <footer class="ck-foot" id="ck-foot">${foot()}</footer></div>`;
  }

  // ---------- Live: nur die wechselnden Teile neu zeichnen ----------
  let lastSig = "", lastLeft = "";
  function refresh() {
    if (!on()) return;
    const st = pcSt();
    const m = mode(st);
    const sig = JSON.stringify([m, st?.mission?.name, st?.mission?.wave, st?.mission?.relicRuns, st?.lastRewards?.at, st?.session?.count, st?.game?.running]);
    const l = document.getElementById("ck-left");
    if (l && (sig !== lastSig || m === "mission")) {
      const html = left();
      if (html !== lastLeft || !l.firstChild) l.innerHTML = lastLeft = html;
      lastSig = sig;
    }
    const mid = document.getElementById("ck-mid"), lo = document.getElementById("ck-low");
    // Beute neu zeichnen, wenn die nächste Rotation wechselt
    const n = state.missions?.nodes?.[st?.mission?.node];
    const midKey = [m, st?.mission?.name || "", m === "mission" && n ? WFHRot.next(st.mission, n) : ""].join("|");
    if (mid && (mid.dataset.m !== midKey || (m === "mission" && !mid.querySelector(".pcrots")))) {
      const y = mid.scrollTop;
      mid.innerHTML = middle(); mid.scrollTop = y;
      if (lo && mid.dataset.m?.split("|")[0] !== m) lo.innerHTML = low();
      mid.dataset.m = midKey;
    }
    const c = document.getElementById("ck-chips"); if (c) c.innerHTML = chips();
    const f = document.getElementById("ck-foot"); if (f && sig !== f.dataset.sig) { f.innerHTML = foot(); f.dataset.sig = sig; }
  }
  setInterval(() => { const c = document.getElementById("ck-clock"); if (c && on()) { c.textContent = clock(); const ch = document.getElementById("ck-chips"); if (ch) ch.innerHTML = chips(); } }, 15000);

  // Spiel startet → Cockpit öffnen (nur im PC-Programm, abschaltbar)
  let wasRunning = null;
  window.addEventListener("wfh-pc-status", () => {
    const st = pcSt();
    const run = !!st?.game?.running;
    if (wasRunning === false && run && autoOpen() && !on() && pc()?.isPc) location.hash = "#/cockpit";
    wasRunning = run;
    refresh();
  });
  document.addEventListener("change", (e) => {
    if (!e.target.matches("[data-ckauto]")) return;
    try { localStorage.setItem(AUTO_KEY, e.target.checked ? "1" : "0"); } catch {}
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && on() && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) { location.hash = back(); }
  });

  function L() { return api.L(); }
  function D() { return api.D(); }
  function G() { return api.G(); }
  return { page, refresh };
};
