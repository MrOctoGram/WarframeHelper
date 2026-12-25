// „Was soll ich bauen?“ (#/bauen, Dez 2026): ein Bildschirm fürs Handy, während Tom am PC die Schmiede bedient.
// 1. Jetzt starten: Items und Bauteile, für die alles da ist, nach Mastery.
// 2. Vorbereiten: Schmiede-Ressourcen (Fieldron, Detonit-Injektor, Mutagenmasse, Gallos-Brennstäbe …), die deine
//    fehlenden Items später brauchen. Die brauchen oft 12 Std., also früh anstoßen.
// 3. Fast fertig: Items, bei denen genau ein Teil oder wenige Ressourcen fehlen, mit Fundort.
// Daten: data/farm.json (Rezepte), data/craft-res.json (Rezepte der Schmiede-Ressourcen, scripts/build_stats.py).
window.WFH_FORGE = function (api) {
  "use strict";
  const { state, esc, fmt } = api;
  let recipes = null, loading = false;
  function load() {
    if (recipes || loading) return;
    loading = true;
    fetch(`data/craft-res.json?v=${window.WFH_V}`).then((r) => r.json()).then((d) => { recipes = d.res || {}; api.render(); }).catch(() => { recipes = {}; });
  }
  const dur = (s) => { if (!s) return ""; if (s < 3600) return `${Math.max(1, Math.round(s / 60))} Min.`; const h = Math.round(s / 3600); return h >= 24 && h % 24 === 0 ? `${h / 24} Tag${h > 24 ? "e" : ""}` : `${h} Std.`; };
  const resName = (r) => r.de || r.n;
  let byDe = null;
  const recipeOf = (p) => { if (!recipes) return null; byDe ||= Object.fromEntries(Object.entries(recipes).map(([n, r]) => [r.de, n])); return byDe[p.de] || (recipes[p.part] ? p.part : null); };

  // Alle Ressourcen, die ein fehlendes Item noch braucht: Haupt-Blaupause + noch nicht gebaute Bauteile
  function itemRes(i) {
    const out = {};
    const add = (n, de, c) => { (out[n] ||= { n, de, c: 0 }).c += c; };
    for (const r of api.buildCheck(i).res) add(r.n, r.de, r.c);
    for (const p of api.partsOf(i)) {
      // Teile wie „Fieldron ×8“ (Amprex) sind selbst Schmiede-Ressourcen
      const rn = recipeOf(p);
      if (rn) { const left = Math.max(0, (p.count || 1) - api.partHas(i.id, p)); if (left) add(rn, recipes[rn].de, left); continue; }
      if (!p.craft) continue;
      const open = Math.max(0, (p.count || 1) - api.startedCount(i.id, p));
      for (const r of p.craft.res || []) if (open) add(r.n, r.de, r.c * open);
    }
    return Object.values(out);
  }

  function data() {
    const statusMap = api.itemStatusMap();
    const mr = state.profile.mr;
    const known = api.resKnown();
    const now = [], close = [], need = {};
    const building = new Set(api.foundryList().map((x) => x.id));
    for (const i of state.items) {
      const st = statusMap[i.id];
      if (st.status !== "missing" || i.mr > mr) continue;
      const pr = api.partProgress(i);
      if (!pr || !pr.need) continue;
      // Bedarf an Schmiede-Ressourcen merken (auch für Items, die noch Teile brauchen)
      for (const r of itemRes(i)) {
        if (!recipes?.[r.n]) continue;
        const x = (need[r.n] ||= { n: r.n, de: r.de, c: 0, items: [] });
        x.c += r.c; x.items.push({ i, open: st.open, c: r.c, ready: pr.missing.every((p) => recipeOf(p)) && api.partsOf(i).some((p) => !recipeOf(p)) });
      }
      if (building.has(i.id) || pr.waiting) continue; // läuft schon, gerade nichts zu starten
      if (!pr.missing.length) {
        if (pr.toBuild.length) {
          const comps = pr.toBuild.map((p) => ({ p, cn: api.craftNeeds(i, p) })).filter((x) => x.cn);
          const ok = comps.filter((x) => !x.cn.missing.length);
          const lack = comps.filter((x) => x.cn.missing.length);
          if (ok.length && (!known || ok.length)) now.push({ i, st, comps: ok, rest: lack, kind: "comp", bt: Math.max(...ok.map((x) => x.cn.bt || 0)) });
          else close.push({ i, st, why: lack.flatMap((x) => x.cn.missing.map((r) => ({ res: r, left: r.c - r.have }))), kind: "res" });
          continue;
        }
        const b = api.buildCheck(i);
        if (b.missingItems.length) { close.push({ i, st, why: b.missingItems.map((n) => ({ item: n.id })), kind: "item" }); continue; }
        if (b.resOk === false) { close.push({ i, st, why: b.missingRes.map((r) => ({ res: r, left: r.c - api.resCount(r.n) })), kind: "res" }); continue; }
        now.push({ i, st, b, kind: "item", unsure: b.resOk === null, bt: b.bt });
        continue;
      }
      if (pr.missing.length && pr.missing.every((p) => recipeOf(p))) continue; // fehlt nur Fieldron & Co.: steht unter „Vorbereiten“
      if (pr.have > 0 && pr.missing.length === 1 && (pr.missing[0].options?.length || pr.missing[0].how === "vaulted") && Math.max(0, (pr.missing[0].count || 1) - api.partHas(i.id, pr.missing[0])) === 1) close.push({ i, st, why: [{ part: pr.missing[0] }], kind: "part" });
    }
    // Vorbereiten: was fehlt an Schmiede-Ressourcen (abzüglich Bestand), Items mit allen Teilen zuerst
    const prep = Object.values(need).map((x) => {
      const have = api.resCount(x.n);
      const r = recipes[x.n];
      const forging = api.foundry.resN(x.n);
      const left = Math.max(0, x.c - have - forging);
      const runs = Math.ceil(left / (r.q || 1));
      const ing = r.res.map((z) => ({ ...z, c: z.c * runs, have: api.resCount(z.n) }));
      const canNow = known && left > 0 && ing.every((z) => z.have >= z.c);
      const soon = x.items.filter((y) => y.ready).length;
      return { ...x, have, forging, left, runs, r, ing, canNow, soon, mastery: x.items.reduce((s, y) => s + y.open, 0) };
    }).filter((x) => x.left > 0 || !known).sort((a, b) => b.soon - a.soon || (b.r.bt || 0) - (a.r.bt || 0) || b.mastery - a.mastery);
    now.sort((a, b) => (a.kind === "comp") - (b.kind === "comp") || (a.unsure ? 1 : 0) - (b.unsure ? 1 : 0) || b.st.open - a.st.open);
    close.sort((a, b) => b.st.open - a.st.open);
    return { now, close: close.slice(0, 12), closeN: close.length, prep, known };
  }

  const card = (inner, cls = "") => `<article class="fg-card ${cls}">${inner}</article>`;
  function nowHtml(x) {
    const head = `<a class="fg-head" href="${api.itemHref(x.i.id)}">${api.imgHtml(x.i)}<div><b>${esc(x.i.name)}</b><div class="m">${x.kind === "comp" ? "Erst die Bauteile" : "Das Item selbst"}${x.bt ? ` · ${dur(x.bt)}` : ""}</div></div>
      <span class="fg-mr">+${fmt(x.st.open)}<small>Mastery</small></span></a>`;
    const body = x.kind === "comp"
      ? `<div class="fg-chips">${x.comps.map((c) => `<span class="tag ok">${esc(api.partDe(c.p))}${c.cn.n > 1 ? ` ×${c.cn.n}` : ""}</span>`).join("")}${x.rest.map((c) => `<span class="tag">${esc(api.partDe(c.p))}: fehlt ${c.cn.missing.map((r) => `${fmt(r.c - r.have)} ${esc(resName(r))}`).join(", ")}</span>`).join("")}</div>`
      : x.b.res.length ? `<div class="fg-res">${x.b.res.map((r) => `<span>${api.resLink(r.n, resName(r))} <small>${fmt(r.c)}${state.parts.res?.[r.n] != null ? ` / ${fmt(api.resCount(r.n))}` : ""}</small></span>`).join("")}</div>` : "";
    return card(head + body + (x.unsure ? `<div class="m">Ressourcen nicht eingetragen: kurz im Spiel prüfen.</div>` : ""), x.unsure ? "unsure" : "go");
  }
  function prepHtml(x) {
    const users = x.items.sort((a, b) => b.ready - a.ready || b.open - a.open);
    const missIng = x.ing.filter((z) => z.have < z.c);
    return card(`<div class="fg-head"><div class="fg-ico">${x.r.bt >= 3600 ? "⏳" : "⚙"}</div><div><b>${api.resLink(x.n, x.de)}</b>
        <div class="m">${x.known === false ? `${fmt(x.c)} nötig` : `${fmt(x.c)} nötig, hast ${fmt(x.have)}`}${x.forging ? `, ${fmt(x.forging)} in der Schmiede` : ""} · ${x.runs > 1 ? `${x.runs}× bauen` : "1× bauen"} · je ${dur(x.r.bt)}${x.r.q > 1 ? ` (gibt ${x.r.q})` : ""}</div></div>
        ${x.canNow ? `<span class="tag ok">jetzt startbar</span>` : ""}</div>
      <div class="m fg-for">Für ${users.slice(0, 3).map((y) => `<a href="${api.itemHref(y.i.id)}">${esc(y.i.name)}</a>${y.ready ? " (sonst alles da)" : ""}`).join(", ")}${users.length > 3 ? ` und ${users.length - 3} weitere` : ""}</div>
      <div class="fg-res">${x.ing.map((z) => `<span class="${z.have >= z.c ? "ok" : "miss"}">${api.resLink(z.n, resName(z))} <small>${fmt(z.c)}${state.parts.res?.[z.n] != null ? ` / ${fmt(z.have)}` : ""}</small></span>`).join("")}${x.r.bp ? `<span class="bp">+ Blaupause</span>` : ""}</div>
      ${missIng.length && api.resKnown() ? `<div class="m">Woher: ${missIng.slice(0, 2).map((z) => `<b>${esc(resName(z))}</b> ${api.resWhereHtml(z.n, 1)}`).join(" · ")}</div>` : ""}`, x.canNow ? "go" : x.soon ? "soon" : "");
  }
  function closeHtml(x) {
    const why = x.why.map((w) => {
      if (w.part) return `<a href="${api.partHref(x.i.id, w.part.part)}">${esc(api.partDe(w.part))}</a>${w.part.how === "vaulted" ? " · im Vault (Varzia/Handel)" : w.part.options?.[0] ? ` · ${api.linkify(w.part.options[0].text)}` : ""}`;
      if (w.item) { const it = api.byId()[w.item]; return it ? `<a href="${api.itemHref(it.id)}">${esc(it.de || it.name)}</a> als Zutat` : ""; }
      return `${fmt(w.left)} ${api.resLink(w.res.n, resName(w.res))}`;
    }).filter(Boolean);
    return card(`<a class="fg-head" href="${api.itemHref(x.i.id)}">${api.imgHtml(x.i)}<div><b>${esc(x.i.name)}</b><div class="m">${x.kind === "part" ? "Noch 1 Teil" : x.kind === "item" ? "Noch eine Zutat" : "Noch Ressourcen"}</div></div><span class="fg-mr">+${fmt(x.st.open)}<small>Mastery</small></span></a>
      <div class="m">Fehlt: ${why.join(" · ")}</div>`);
  }

  function page() {
    load();
    const head = `<div class="hero"><div class="kicker">Schmiede</div><h1 class="ptitle">Was soll ich bauen?</h1>
      <div class="m sub">Für nebenbei am Handy, während du am PC die Schmiede startest.</div></div>`;
    if (!state.profile || !state.farm) return head + `<div class="empty">Lade …</div>`;
    if (!recipes) return head + `<div class="empty">Lade Rezepte …</div>`;
    const d = data();
    const running = api.foundryList();
    const long = d.prep.filter((x) => (x.r.bt || 0) >= 3600), quick = d.prep.filter((x) => (x.r.bt || 0) < 3600);
    const sumNow = d.now.reduce((s, x) => s + x.st.open, 0);
    const stats = `<div class="fg-stats"><a href="#fg-now"><b data-count="${d.now.length}">${d.now.length}</b><small>jetzt starten</small></a><a href="#fg-prep"><b data-count="${long.length}">${long.length}</b><small>vorbereiten</small></a><a href="#fg-close"><b data-count="${d.closeN}">${d.closeN}</b><small>fast fertig</small></a>${sumNow ? `<div class="fg-sum">+${fmt(sumNow)} Mastery, wenn du alles Startbare baust</div>` : ""}</div>`;
    const resNote = d.known ? "" : `<div class="note">Deine Ressourcen sind noch nicht eingetragen. Ich zeige deshalb alles, wofür die Teile da sind. Nach der nächsten Inventur wird es genauer. <a href="#/parts?res">Ressourcen eintragen</a></div>`;
    const sec = (id, title, sub, list, empty) => `<section class="lv-sec" id="${id}"><h2>${title}</h2>${sub ? `<div class="m sub">${sub}</div>` : ""}${list || `<div class="m">${empty}</div>`}</section>`;
    return head + stats + resNote +
      (running.length ? `<div class="note">In der Schmiede: ${running.map(api.foundry.nameHtml).join(", ")}</div>` : "") +
      sec("fg-now", "Jetzt starten", "Alles da. Ganze Items zuerst, dann Bauteile, jeweils nach Mastery.", d.now.length ? `<div class="fg-list">${d.now.map(nowHtml).join("")}</div>` : "", "Gerade nichts komplett. Schau bei „Fast fertig“.") +
      sec("fg-prep", "Vorbereiten", "Schmiede-Ressourcen, die deine fehlenden Items später brauchen. Die dauern meist 12 Std., also gern schon starten.", (long.length ? `<div class="fg-list">${long.map((x) => prepHtml({ ...x, known: d.known })).join("")}</div>` : "") +
        (quick.length ? `<details class="fg-quick"><summary>${quick.length} schnelle Rezepte (unter 1 Std., z. B. ${esc(quick.slice(0, 2).map((x) => x.de).join(", "))})</summary><div class="fg-list">${quick.map((x) => prepHtml({ ...x, known: d.known })).join("")}</div></details>` : ""), "Nichts vorzubereiten, du hast alles, was später gebraucht wird.") +
      sec("fg-close", "Fast fertig", "Genau ein Teil oder ein paar Ressourcen fehlen noch.", d.close.length ? `<div class="fg-list">${d.close.map(closeHtml).join("")}</div>${d.closeN > d.close.length ? `<div class="m">und ${d.closeN - d.close.length} weitere im <a href="#/plan">Plan</a></div>` : ""}` : "", "Nichts in Reichweite.");
  }
  function summary() {
    if (!recipes || !state.profile || !state.farm) { load(); return ""; }
    const d = data();
    return d.now.length ? `${d.now.length} jetzt startbar` : d.prep.some((x) => (x.r.bt || 0) >= 3600) ? `${d.prep.filter((x) => (x.r.bt || 0) >= 3600).length} zum Vorbereiten` : "";
  }
  // Sprung zu einem Abschnitt der Seite, ohne die Adresse zu ändern (die gehört der Navigation)
  document.addEventListener("click", (e) => {
    const a = e.target.closest('.fg-stats a[href^="#fg-"]');
    if (a) { e.preventDefault(); document.getElementById(a.getAttribute("href").slice(1))?.scrollIntoView(); }
  });

  return { page, summary };
};
