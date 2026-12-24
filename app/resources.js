// Ressourcen-Seiten (Dez 2026): je Ressource eine Seite wie bei Missionen und Mods.
// - #/res/<Englischer Name>: wofür du sie brauchst (deine fehlenden Items zuerst), woher sie kommt, beste Farm-Orte
//   (Überleben und Verteidigung zuerst) und eine erste Empfehlung für Frame, Begleiter, Waffe und Mods.
// - #/ressourcen: Verzeichnis mit Suche, oben „Brauchst du gerade“.
// Daten: data/resources.json (scripts/build_resources.py), data/farm.json (Rezepte, resWhere), data/missions.json.
window.WFH_RES = function (api) {
  "use strict";
  const { state, esc, fmt } = api;
  let data = null, loading = false;
  function load() {
    if (data || loading) return data;
    loading = true;
    fetch(`data/resources.json?v=${window.WFH_V}`).then((r) => r.json()).then((d) => { data = d.res || {}; byDe = null; api.render(); }).catch(() => { data = {}; api.render(); });
    return null;
  }
  const href = (n) => `#/res/${encodeURIComponent(n)}`;
  const modHref = (id) => `#/mod/${encodeURIComponent(id)}`;
  let byDe = null;
  // Deutscher Name -> englischer Schlüssel (für Missions-Belohnungen, die nur den deutschen Namen kennen)
  function enOf(de) {
    if (!data) return null;
    if (!byDe) { byDe = {}; for (const [en, r] of Object.entries(data)) byDe[r.de] = en; }
    return byDe[de] || null;
  }
  // Link auf die Ressourcen-Seite (Name englisch, Text deutsch)
  const link = (n, de) => `<a class="lk res" href="${href(n)}">${esc(de || data?.[n]?.de || n)}</a>`;

  const RARITY = { c: "Häufig", u: "Ungewöhnlich", r: "Selten" };
  const KIND = { planet: "Planeten-Ressource", fish: "Fisch (Angeln)", gem: "Erz/Edelstein (Bergbau)", railjack: "Railjack", drop: "Drop (Missionen, Gegner, Behälter)", other: "Sonstige" };
  const TYPE_DE = { Survival: "Überleben", Defense: "Verteidigung", Excavation: "Ausgrabung" };
  const PREF = /Survival|Defense|Überleben|Verteidigung/i;

  // ---------- Wofür? Bedarf aus den Rezepten (Haupt-Blaupause + Bauteil-Blaupausen) ----------
  function uses(n) {
    const statusMap = api.itemStatusMap();
    const out = [];
    for (const i of state.items) {
      const f = state.farm?.[i.id];
      if (!f) continue;
      let c = 0, done = statusMap[i.id]?.status !== "missing";
      const where = [];
      for (const r of f.res || []) if (r.n === n) { c += r.c; where.push("Haupt-Blaupause"); }
      for (const p of f.parts || []) {
        const r = (p.craft?.res || []).find((x) => x.n === n);
        if (!r) continue;
        const open = done ? p.count || 1 : Math.max(0, (p.count || 1) - api.startedCount(i.id, p));
        if (!open && !done) continue; // Bauteil schon gebaut
        c += r.c * (open || p.count || 1);
        where.push(api.partDe(p));
      }
      if (c) out.push({ i, c, done, where, ready: !done && (api.partProgress(i)?.missing.length === 0) });
    }
    return out;
  }
  function totals() {
    const need = {};
    const statusMap = api.itemStatusMap();
    for (const i of state.items) {
      if (statusMap[i.id]?.status !== "missing") continue;
      const f = state.farm?.[i.id];
      if (!f) continue;
      const add = (n, c) => { const x = (need[n] ||= { n, c: 0, items: 0 }); x.c += c; x.items++; };
      for (const r of f.res || []) add(r.n, r.c);
      for (const p of f.parts || []) {
        const open = Math.max(0, (p.count || 1) - api.startedCount(i.id, p));
        for (const r of p.craft?.res || []) if (open) add(r.n, r.c * open);
      }
    }
    return need;
  }

  // ---------- Wo? Missionen auf den Planeten der Ressource ----------
  function planetNodes(r) {
    const nodes = state.missions?.nodes;
    if (!nodes || !r.pl?.length) return [];
    const best = r.best?.[0];
    const out = [];
    for (const [k, n] of Object.entries(nodes)) {
      const pl = (n.n.match(/\(([^)]+)\)$/) || [])[1];
      if (!pl || !r.pl.includes(pl) || !PREF.test(n.t || "")) continue;
      out.push({ k, n, best: n.n === best });
    }
    // Empfohlener Knoten zuerst, dann Überleben vor Verteidigung, dann niedrige Stufe (schneller)
    return out.sort((a, b) => b.best - a.best || (/SURVIVAL/.test(b.n.t) - /SURVIVAL/.test(a.n.t)) || (a.n.lv?.[0] || 0) - (b.n.lv?.[0] || 0));
  }
  // Missionen, in deren Belohnungstabelle die Ressource steht
  function rewardNodes(r) {
    const ms = state.missions;
    if (!ms) return [];
    const out = [];
    for (const [k, n] of Object.entries(ms.nodes)) {
      if (/PVP/.test(n.t || "")) continue; // Conclave zählt nicht
      let best = null;
      n.d.forEach((di, dn) => ms.decks[di].forEach((rot, ri) => rot.forEach((e) => {
        if (e[0] !== r.de) return;
        if (!best || e[1] > best.c) best = { c: e[1], cnt: e[2], rot: ms.decks[di].length > 1 ? "ABCDEFGH"[ri] : "", cache: n.dn?.[dn] === "Caches" ? ri + 1 : 0 };
      })));
      if (best) out.push({ k, n, ...best });
    }
    return out.sort((a, b) => PREF.test(b.n.t) - PREF.test(a.n.t) || b.c - a.c).slice(0, 8);
  }
  const nodeLine = (k, n, extra = "") => `<a class="lk mis" href="${api.missionHref(k)}">${esc(n.n)}</a> – ${esc(api.nodeTypeDe(n))}${n.lv ? ` <span class="muted">· Stufe ${n.lv[0]}–${n.lv[1]}</span>` : ""}${extra}`;

  // ---------- Erste Empfehlung ----------
  function modLink(en, why) {
    const m = (state.mods || []).find((x) => x.n === en);
    return m ? `<a class="lk" href="${modHref(m.id)}" data-modtip="${esc(m.id)}">${esc(m.de)}</a>${why ? ` <span class="muted">(${esc(why)})</span>` : ""}` : esc(en);
  }
  function itemLink(name) {
    const i = state.items.find((x) => x.name === name);
    return i ? `<a class="lk" href="${api.itemHref(i.id)}">${esc(name)}</a>` : esc(name);
  }
  function hasItem(name) {
    const i = state.items.find((x) => x.name === name);
    return i && !["missing", "forge"].includes(api.itemStatusMap()[i.id]?.status);
  }
  function recommend(r, bestType) {
    const rows = [];
    const k = r.k;
    const defense = /Defense|Verteidigung/.test(bestType || "");
    if (k === "planet" || (k === "drop" && r.drops?.some((d) => / – /.test(d.text)))) {
      const nek = hasItem("Nekros Prime") ? "Nekros Prime" : "Nekros";
      rows.push(["Frame", `${itemLink(nek)} mit Entweihen: Leichen geben noch einmal Beute. Mit ${modLink("Despoil", "kostet Leben statt Energie")} läuft das die ganze Runde.${defense ? ` Für die Wellen selbst ${itemLink("Ember")} oder ${itemLink("Banshee")} mitnehmen (Flächenschaden), Nekros sammelt.` : ""}`]);
      rows.push(["Alternativen", `${itemLink("Khora")} (${modLink("Pilfering Strangledome")}), ${itemLink("Hydroid")} (${modLink("Pilfering Swarm")}), ${itemLink("Atlas")} (${modLink("Ore Gaze")}). Beute-Fähigkeiten stapeln nicht: Einer im Trupp reicht.`]);
      rows.push(["Begleiter", `${itemLink("Smeeta Kavat")} mit ${modLink("Charm")}: kann doppelte Ressourcen-Aufsammlung auslösen. Sonst ein Begleiter mit ${modLink("Vacuum")} oder ${modLink("Fetch")}, damit du nichts liegen lässt.`]);
    }
    if (r.drops?.some((d) => /Verstecke|Caches/.test(d.text))) rows.push(["Behälter", `${modLink("Animal Instinct")} am Begleiter zeigt Behälter und Beute auf der Minikarte; im 3. Versteck einer Mission (Rotation C) liegen oft die seltenen Ressourcen.`]);
    if (k === "fish") rows.push(["Werkzeug", "Angelspeer und Köder beim Fischer im Hub kaufen; nachts beißen andere Fische. Ausnehmen beim Fischer gibt die Teile (Schuppen, Öl, Fleisch)."]);
    if (k === "gem") rows.push(["Werkzeug", "Bergbau-Laser beim Händler im Hub kaufen (besserer Laser = seltene Adern). Erst roh abbauen, dann beim Händler veredeln."]);
    if (k === "railjack") rows.push(["Railjack", "Railjack-Missionen (Proxima): Wracks und Asteroiden abbauen, Behälter im Weltraum aufsammeln. Beute-Fähigkeiten wirken hier nicht."]);
    rows.push(["Booster", "Ressourcen-Booster verdoppelt die Menge, Ressourcen-Dropchancen-Booster die Chance. Beides zusammen lohnt sich bei langen Runden."]);
    return rows;
  }

  // ---------- Seite ----------
  function page(n) {
    if (!load()) return `<div class="empty">Lade Ressourcen …</div>`;
    const r = data[n] || (enOf(n) && data[enOf(n)]);
    if (!r) return `<div class="empty">Ressource nicht gefunden. <a href="#/ressourcen">Alle Ressourcen</a></div>`;
    if (!data[n]) n = enOf(n);
    api.loadMods();
    const have = api.resCount(n), forging = api.foundry.resN(n);
    const list = uses(n);
    const open = list.filter((x) => !x.done).sort((a, b) => b.ready - a.ready || b.c - a.c);
    const done = list.filter((x) => x.done);
    const need = open.reduce((s, x) => s + x.c, 0);
    const known = api.resKnown();
    const nodes = planetNodes(r);
    const rewards = rewardNodes(r);
    const bestNode = nodes.find((x) => x.best) || nodes[0] || (rewards[0] ? { k: rewards[0].k, n: rewards[0].n } : null);
    const extra = (state.resWhere?.[n] || []).filter((o) => !/^(Planeten|Am besten):/.test(o.text));
    const img = r.img ? api.imgHtml({ img: r.img }, "resimg") : "";
    const tags = [r.r ? `<span class="tag">${RARITY[r.r]}</span>` : "", `<span class="tag">${KIND[r.k] || "Ressource"}</span>`,
      r.plat ? `<span class="tag">im Markt ${r.plat} Platin</span>` : "", open.length ? `<span class="tag ok">für ${open.length} fehlende Item${open.length > 1 ? "s" : ""}</span>` : ""].join("");
    const status = !open.length ? "Für deine fehlenden Items nicht nötig"
      : known ? (have + forging >= need ? `Reicht für alles, was dir fehlt (${fmt(need)} nötig)` : `Noch ${fmt(need - have - forging)} farmen (${fmt(need)} für alles, was dir fehlt)`)
      : `${fmt(need)} für alles, was dir fehlt`;
    // Tabelle: Bild + Item | Menge | wofür genau
    const useRow = (x) => `<tr class="${x.ready ? "best" : ""}"><td class="it"><a class="lk" href="${api.itemHref(x.i.id)}">${api.imgHtml(x.i, "th")}<span>${esc(x.i.name)}</span></a>${x.ready ? ` <span class="tag ok mini">alle Teile da</span>` : ""}</td>
      <td class="num">${fmt(x.c)}×</td><td class="muted">${esc(x.where.join(", "))}</td></tr>`;
    const useTab = (list) => `<table class="dtab usetab"><thead><tr><th>Item</th><th class="num">Menge</th><th>für</th></tr></thead><tbody>${list.map(useRow).join("")}</tbody></table>`;
    const nodeRows = nodes.slice(0, 6).map((x) => `<li class="${x.best ? "best" : "alt"}">${nodeLine(x.k, x.n, x.best ? ` <span class="tag ok mini">Empfehlung</span>` : "")}</li>`).join("");
    const recs = recommend(r, bestNode?.n?.t || r.best?.[1]);
    const gear = bestNode && window.WFHBuilds?.loadoutHtml ? WFHBuilds.loadoutHtml(api.factions[bestNode.n.f], bestNode.n.t) : "";
    return `<header class="phead"><div class="relicbadge resbadge">${img || esc(r.de.slice(0, 2))}</div>
        <div><div class="m"><a href="#/ressourcen">Alle Ressourcen</a></div><h1>${esc(r.de)}</h1>${r.de !== n ? `<div class="m">Englisch: ${esc(n)}</div>` : ""}<div class="tags">${tags}</div></div></header>
      <div class="pstat${open.length && known && have + forging >= need ? " ok" : open.length ? " ready" : ""}"><div><b>${status}</b><div class="m">${r.desc ? esc(r.desc) : "Dein Bestand, hier direkt änderbar."}${forging ? ` ⚒ ${fmt(forging)} in der Schmiede.` : ""}</div></div>${api.resStepper(n, have)}</div>
      <div class="pgrid"><div class="pcol">
        <h2>Wofür du sie brauchst</h2>
        ${open.length ? `<div class="m sub">Deine fehlenden Items, die zuerst, bei denen schon alle Teile da sind.</div>${useTab(open.slice(0, 12))}${open.length > 12 ? `<details class="more"><summary>Alle ${open.length} zeigen</summary>${useTab(open.slice(12))}</details>` : ""}` : `<div class="m">Keins deiner fehlenden Items braucht ${esc(r.de)}.</div>`}
        ${done.length ? `<details class="more"><summary>Schon erledigt: ${done.length} Item${done.length > 1 ? "s" : ""}</summary><div class="linkrow small">${done.map((x) => `<a class="pill" href="${api.itemHref(x.i.id)}">${esc(x.i.name)}<small>${fmt(x.c)} ×</small></a>`).join("")}</div></details>` : ""}
        ${r.also?.length ? `<h3 class="h3">Außerdem für</h3><div class="linkrow small">${r.also.map((x) => `<span class="pill">${api.linkify(x)}</span>`).join("")}${r.cos ? `<span class="pill muted">+ ${r.cos} Kosmetik-Teile</span>` : ""}</div>` : r.cos ? `<div class="m">Außerdem für ${r.cos} Kosmetik-Teile.</div>` : ""}
      </div><div class="pcol">
        <h2>Woher</h2>
        ${r.src ? `<div class="note">Laut Spiel: ${api.linkify(r.src)}</div>` : ""}
        ${r.note ? `<div class="m"><b>Tipp:</b> ${api.linkify(r.note)}</div>` : ""}
        ${r.pl?.length ? `<div class="linkrow small">${r.pl.map((p) => `<span class="pill">${esc(p)}</span>`).join("")}</div>` : ""}
        ${nodeRows ? `<h3 class="h3">Am besten farmen</h3><div class="m sub">Überleben und Verteidigung auf den passenden Planeten, Empfehlung zuerst.</div><ul class="opts">${nodeRows}</ul>` : ""}
        ${bestNode ? api.elemHtml(bestNode.n.n) : ""}
        ${rewards.length ? `<h3 class="h3">Als Missions-Belohnung</h3><ul class="opts">${rewards.map((x) => `<li class="${PREF.test(x.n.t) ? "best" : "alt"}">${nodeLine(x.k, x.n, `${x.cache ? `, ${x.cache}. Versteck` : x.rot ? `, Rotation ${x.rot}` : ""} · ${String(x.c).replace(".", ",")} %${x.cnt > 1 ? ` · ×${fmt(x.cnt)}` : ""}`)}</li>`).join("")}</ul>` : ""}
        ${extra.length ? `<h3 class="h3">Außerdem</h3><ul class="opts">${extra.map((o) => `<li class="alt">${api.linkify(o.text)}${o.tip ? `<span class="tip">Tipp: ${api.linkify(o.tip)}</span>` : ""}</li>`).join("")}</ul>` : ""}
        ${r.drops?.length ? `<h3 class="h3">Drop-Tabellen</h3><ul class="opts">${r.drops.map((o) => `<li class="alt">${api.linkify(o.text)}</li>`).join("")}</ul>` : ""}
        ${!r.src && !nodeRows && !rewards.length && !extra.length && !r.drops?.length ? `<div class="m">Keine Fundorte in den Daten. <a href="https://wiki.warframe.com/w/${encodeURIComponent(n.replace(/ /g, "_"))}" target="_blank" rel="noopener">Im Wiki nachsehen ↗</a></div>` : ""}
      </div></div>
      <h2>Erste Empfehlung</h2>
      <div class="resrec">${recs.map(([t, v]) => `<div class="rr"><small>${esc(t)}</small><div>${v}</div></div>`).join("")}</div>
      ${gear}
      <div class="m"><a href="https://wiki.warframe.com/w/${encodeURIComponent(n.replace(/ /g, "_"))}" target="_blank" rel="noopener">${esc(r.de)} im Wiki ↗</a></div>`;
  }

  // ---------- Verzeichnis ----------
  let query = "";
  function indexPage() {
    if (!load()) return `<div class="empty">Lade Ressourcen …</div>`;
    return `<header class="phead solo"><div><h1>Ressourcen</h1><div class="m">Wofür du sie brauchst, woher sie kommen und wo du sie am besten farmst.</div></div></header>
      <input id="res-search" type="search" placeholder="Ressource suchen, z. B. Orokin oder Neurode" autocomplete="off" value="${esc(query)}">
      <div id="res-groups">${groupsHtml()}</div>`;
  }
  function groupsHtml() {
    const need = totals();
    const known = api.resKnown();
    const q = query.toLowerCase();
    const hit = (n) => !q || n.toLowerCase().includes(q) || data[n].de.toLowerCase().includes(q);
    const pill = (n) => { const x = need[n], have = api.resCount(n) + api.foundry.resN(n); const short = x && known && have < x.c;
      return `<a class="pill${short ? " ready" : ""}" href="${href(n)}">${esc(data[n].de)}<small>${x ? `${fmt(x.c)} für ${x.items} Item${x.items > 1 ? "s" : ""}${known ? ` · hast ${fmt(have)}` : ""}` : esc(KIND[data[n].k] || "")}</small></a>`; };
    const names = Object.keys(data).filter(hit).sort((a, b) => (need[b]?.items || 0) - (need[a]?.items || 0) || data[a].de.localeCompare(data[b].de, "de"));
    // Oben die, die am meisten fehlen (nur ohne Suche), darunter alle nach Art, Gebrauchtes zuerst
    const short = q ? [] : names.filter((n) => need[n] && (!known || api.resCount(n) + api.foundry.resN(n) < need[n].c)).slice(0, 10);
    const groups = [["Brauchst du am meisten", short], ...["planet", "drop", "railjack", "gem", "fish", "other"].map((k) => [KIND[k], names.filter((n) => data[n].k === k)])];
    const html = groups.filter(([, l]) => l.length).map(([t, l], gi) => `<h2>${esc(t)}${gi && !q ? ` <span class="muted">${l.length}</span>` : ""}</h2><div class="linkrow small">${l.map(pill).join("")}</div>`).join("");
    return html || `<div class="empty">Keine Ressource passt.</div>`;
  }
  function search(v) { query = v; const el = document.getElementById("res-groups"); if (el && data) el.innerHTML = groupsHtml(); }

  // Für Links im Fließtext: { englisch: deutsch }, lädt die Daten beim ersten Aufruf nach
  let nameMap = null;
  function names() {
    if (!load()) return null;
    if (!nameMap) { nameMap = {}; for (const [en, r] of Object.entries(data)) nameMap[en] = r.de; }
    return nameMap;
  }
  const img = (en) => data?.[en]?.img || null;
  return { page, indexPage, search, href, link, enOf, load, names, img };
};
