// Was im Spiel gerade für dich interessant ist (Dez 2026).
// Reine Logik ohne Seite: läuft in der App (Seite „Live im Spiel“) und auf GitHub im Benachrichtigungs-Dienst
// (scripts/notify.js). Eingaben:
//   world  = Weltzustand von api.warframestat.us (/pc/?language=de)
//   watch  = watch.json vom Branch data: was dir fehlt, was in der Schmiede ist, deine Einstellungen (schreibt die App)
//   ctx    = { nodes (missions.json → nodes), tr (Übersetzung englisch → deutsch), arbys ([[Sekunden, SolNode], …]), now }
// Ausgabe: Liste von Ereignissen { id, kind, title, body, url, until, prio }. Die id bleibt gleich, solange es dasselbe
// Ereignis ist: Der Dienst schickt jede id nur einmal.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.WFHWatch = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  const norm = (s) => String(s || "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]/g, "");
  const PREFERRED = /Survival|Defense|Überleben|Verteidigung/i;

  // Einstellungen: was eine Nachricht auslöst. Standard = das, was Tom laut Wunsch am meisten hilft.
  const KINDS = [
    { k: "invasion", t: "Invasionen mit Teilen, die dir fehlen", s: "z. B. Vandal- und Wraith-Teile, Ressourcen für deine Bauprojekte", on: true },
    { k: "alert", t: "Alarme mit Belohnungen für dich", s: "Seltene Einzel-Missionen, oft mit Blaupausen", on: true },
    { k: "trader", t: "Baro Ki'Teer und Varzia", s: "Nur wenn sie etwas haben, das dir fehlt", on: true },
    { k: "circuit", t: "Circuit (Duviri) der Woche", s: "Wenn Teile für einen fehlenden Warframe dabei sind", on: true },
    { k: "foundry", t: "Schmiede fertig", s: "Wenn du einen Bau in der App gestartet hast", on: true },
    { k: "build", t: "„Das solltest du jetzt bauen“", s: "Einmal am Tag ab 17 Uhr, wenn etwas baubar ist und die Schmiede frei", on: true },
    { k: "extra", t: "Orokin-Reaktoren und -Beschleuniger", s: "Aus Invasionen und Alarmen", on: true },
    { k: "arbitration", t: "Schiedsgericht mit Überleben oder Verteidigung", s: "Wechselt stündlich, höchstens eine Nachricht pro Stunde", on: false },
    { k: "fissure", t: "Stahlpfad-Risse für deine Relikte", s: "Überleben oder Verteidigung, Stufen, in denen du lohnende Relikte hast", on: false },
  ];
  const defaults = () => Object.fromEntries(KINDS.map((x) => [x.k, x.on]));

  // Besondere Belohnungen, die immer interessant sind (englischer Name → deutsch)
  const EXTRAS = { "Orokin Reactor Blueprint": "Orokin Reaktor (Blaupause)", "Orokin Catalyst Blueprint": "Orokin Beschleuniger (Blaupause)", "Orokin Reactor": "Orokin Reaktor", "Orokin Catalyst": "Orokin Beschleuniger", "Exilus Warframe Adapter Blueprint": "Warframe Exilus-Adapter (Blaupause)" };

  const pct = (x) => `${Math.max(0, Math.min(100, Math.round(x)))} %`;
  const hhmm = (d) => new Date(d).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
  const day = (d) => new Date(d).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit", timeZone: "Europe/Berlin" });
  const berlinHour = (now) => Number(new Date(now).toLocaleString("en-GB", { hour: "2-digit", hour12: false, timeZone: "Europe/Berlin" }));
  const berlinDate = (now) => new Date(now).toLocaleDateString("sv-SE", { timeZone: "Europe/Berlin" });

  // Index der gesuchten Belohnungen: normierter englischer Name → { de, kind, item }
  function wantIndex(watch) {
    const idx = {};
    for (const [n, w] of Object.entries(watch?.wants || {})) idx[norm(n)] = { de: w.de || n, kind: "part", item: w.item, mastery: w.mastery || 0 };
    for (const [n, w] of Object.entries(watch?.res || {})) idx[norm(n)] ||= { de: w.de || n, kind: "res", need: w.need, have: w.have };
    for (const [n, de] of Object.entries(EXTRAS)) idx[norm(n)] ||= { de, kind: "extra" };
    return idx;
  }
  // Belohnung (countedItems/items) gegen die Wunschliste prüfen
  function matchReward(reward, idx) {
    const hits = [];
    const seen = new Set();
    const names = [...(reward?.countedItems || []).map((c) => ({ n: c.key || c.type, u: c.uniqueName, c: c.count })), ...(reward?.items || []).map((n) => ({ n }))];
    for (const x of names) {
      const k = norm(x.n);
      if (seen.has(k)) continue;
      seen.add(k);
      const w = idx[k] || idx[norm(String(x.u || "").split("/").pop())];
      if (w) hits.push({ ...w, en: x.n, count: x.c || 1 });
    }
    return hits;
  }
  const hitText = (h) => `${h.count > 1 ? `${h.count}× ` : ""}${h.de}`;

  function events(world, watch, ctx = {}) {
    const now = ctx.now || Date.now();
    const tr = ctx.tr || ((s) => s);
    const prefs = { ...defaults(), ...(watch?.prefs || {}) };
    const idx = wantIndex(watch);
    const out = [];
    const relevant = (hits) => hits.filter((h) => h.kind !== "extra" || prefs.extra);
    const live = (x) => !x.expiry || new Date(x.expiry) > now;

    // Invasionen: wer für eine Seite kämpft, bekommt deren Belohnung
    for (const inv of world?.invasions || []) {
      if (inv.completed) continue;
      const sides = inv.vsInfestation ? [["defender", inv.defender, inv.attacker]] : [["attacker", inv.attacker, inv.defender], ["defender", inv.defender, inv.attacker]];
      for (const [side, s, other] of sides) {
        const hits = relevant(matchReward(s?.reward, idx));
        if (!hits.length) continue;
        const done = side === "attacker" ? inv.completion : 100 - inv.completion;
        const vs = inv.vsInfestation ? "gegen die Befallenen" : `für ${tr(s.faction)} (gegen ${tr(other?.faction || "")})`;
        out.push({ id: `inv:${inv.id}:${side}`, kind: hits.some((h) => h.kind !== "extra") ? "invasion" : "extra", prio: hits.some((h) => h.kind === "part") ? 1 : 2,
          title: `Invasion: ${hits.map(hitText).join(", ")}`,
          body: `${tr(inv.node)} · ${vs} · Fortschritt ${pct(inv.completion)}. Drei Missionen auf dieser Seite, dann gibt es die Belohnung.`,
          node: inv.node, hits, side, done, url: "#/live" });
      }
    }
    // Alarme
    for (const a of world?.alerts || []) {
      if (!live(a)) continue;
      const hits = relevant(matchReward(a.mission?.reward, idx));
      if (!hits.length) continue;
      const m = a.mission || {};
      out.push({ id: `alert:${a.id}`, kind: hits.some((h) => h.kind !== "extra") ? "alert" : "extra", prio: 1, until: a.expiry,
        title: `Alarm: ${hits.map(hitText).join(", ")}`,
        body: `${tr(m.node)} · ${tr(m.type)} (${tr(m.faction)}, Stufe ${m.minEnemyLevel}–${m.maxEnemyLevel}) · bis ${day(a.expiry)} ${hhmm(a.expiry)}`,
        node: m.node, hits, url: "#/live" });
    }
    // Baro Ki'Teer und Varzia: Items, die dir für die Mastery fehlen
    const missingItem = (u) => watch?.items?.[String(u || "").replace("/StoreItems/", "/")];
    const bt = world?.voidTrader;
    if (bt && new Date(bt.activation) <= now && new Date(bt.expiry) > now) {
      const hits = (bt.inventory || []).map((x) => missingItem(x.uniqueName)).filter(Boolean);
      if (hits.length) out.push({ id: `baro:${bt.activation}`, kind: "trader", prio: 1, until: bt.expiry, title: `Baro Ki'Teer hat ${hits.length === 1 ? "etwas" : `${hits.length} Sachen`} für dich`,
        body: `${hits.slice(0, 4).join(", ")}${hits.length > 4 ? " …" : ""} · ${tr(bt.location || "")}, bis ${day(bt.expiry)} ${hhmm(bt.expiry)}`, url: "#/live" });
    }
    const vt = world?.vaultTrader;
    if (vt?.inventory?.length && new Date(vt.expiry) > now) {
      const hits = vt.inventory.map((x) => missingItem(x.uniqueName)).filter(Boolean);
      const relics = vt.inventory.map((x) => watch?.relics?.[String(x.uniqueName || "").split("/").pop()]).filter(Boolean);
      if (hits.length || relics.length) out.push({ id: `varzia:${vt.activation || vt.expiry}`, kind: "trader", prio: 2, until: vt.expiry, title: "Varzia hat etwas für dich",
        body: `${[...hits, ...relics.map((r) => `Relikt ${r}`)].slice(0, 5).join(", ")} · bis ${day(vt.expiry)}`, url: "#/live" });
    }
    // Circuit (Duviri): Warframe-Teile dieser Woche
    const dc = world?.duviriCycle?.choices;
    const normal = dc?.find((c) => c.category === "normal")?.choices || [];
    if (normal.length) {
      const byName = {};
      for (const [u, n] of Object.entries(watch?.items || {})) byName[norm(n)] = n;
      const hits = normal.map((n) => byName[norm(n)]).filter(Boolean);
      if (hits.length) out.push({ id: `circuit:${normal.slice().sort().join(",")}`, kind: "circuit", prio: 2, until: world.duviriCycle.expiry,
        title: `Circuit diese Woche: ${hits.join(", ")}`, body: "Teile für einen Warframe, der dir fehlt. Im normalen Circuit auf Duviri.", url: "#/live" });
    }
    // Schmiede
    const items = watch?.names || {};
    const next = (watch?.buildNow || [])[0];
    for (const f of watch?.foundry || []) {
      if (!f.done || new Date(f.done) > now) continue;
      out.push({ id: `foundry:${f.id}:${f.done}`, kind: "foundry", prio: 1, title: `Schmiede: ${f.name || items[f.id] || "Bau"} ist fertig`,
        body: next ? `Abholen und als Nächstes ${next.name} bauen (+${next.mastery || "?"} Mastery).` : "Abholen und in der App auf „Abgeholt“ tippen.", url: "#/plan" });
    }
    // „Das solltest du jetzt bauen“: einmal am Tag ab 17 Uhr, wenn nichts in der Schmiede läuft
    const running = (watch?.foundry || []).some((f) => f.done && new Date(f.done) > now);
    if (next && !running && berlinHour(now) >= 17) {
      const more = (watch.buildNow || []).slice(1, 3).map((x) => x.name);
      out.push({ id: `build:${berlinDate(now)}`, kind: "build", prio: 3, title: `Jetzt bauen: ${next.name}`,
        body: `Alles da, die Schmiede ist frei. +${next.mastery || "?"} Mastery${more.length ? `. Danach: ${more.join(", ")}` : ""}.`, url: "#/live" });
    }
    // Schiedsgericht (Zeitplan von browse.wf, wechselt jede volle Stunde)
    const arb = currentArbitration(ctx.arbys, ctx.nodes, now);
    if (arb && PREFERRED.test(arb.type || "")) out.push({ id: `arb:${arb.start}`, kind: "arbitration", prio: 3, until: arb.end,
      title: `Schiedsgericht: ${arb.typeDe} auf ${arb.name}`, body: `${arb.factionDe}, bis ${hhmm(arb.end)}. Vitus-Essenz und Schiedsgericht-Mods.`, url: "#/live" });
    // Stahlpfad-Risse in deinen Relikt-Stufen
    const tiers = new Set(watch?.relicTiers || []);
    for (const f of world?.fissures || []) {
      if (!f.isHard || f.isStorm || !live(f) || !(tiers.has(f.tier) || (f.tier === "Omnia" && [...tiers].some((t) => t !== "Requiem"))) || !PREFERRED.test(f.missionTypeKey || f.missionType || "")) continue;
      out.push({ id: `fis:${f.id}`, kind: "fissure", prio: 3, until: f.expiry, title: `Stahlpfad-Riss: ${f.tier === "Omnia" ? "alle Stufen" : f.tier} · ${tr(f.missionType)}`,
        body: `${tr(f.node)} bis ${hhmm(f.expiry)}. Du hast lohnende Relikte dieser Stufe.`, url: "#/relics" });
    }
    return out.map((e) => ({ ...e, on: prefs[e.kind] !== false })).sort((a, b) => a.prio - b.prio);
  }

  // Aktuelles Schiedsgericht aus dem Zeitplan [[Sekunden, Knoten], …]
  const FACTION_DE = { FC_GRINEER: "Grineer", FC_GRINEER_KUVA: "Kuva-Grineer", FC_CORPUS: "Corpus", FC_INFESTATION: "Befallene", FC_OROKIN: "Korrumpierte", FC_MITW: "Das Raunen", FC_SCALDRA: "Scaldra", FC_TECHROT: "Techrot", FC_SENTIENT: "Sentients", FC_ZARIMAN: "Zariman" };
  function currentArbitration(arbys, nodes, now = Date.now()) {
    if (!arbys?.length) return null;
    const t = now / 1000;
    let cur = null;
    for (const a of arbys) { if (a[0] <= t) cur = a; else break; }
    if (!cur || t - cur[0] > 3600) return null;
    const n = nodes?.[cur[1]] || {};
    return { node: cur[1], start: cur[0] * 1000, end: (cur[0] + 3600) * 1000, name: n.n || cur[1], type: n.t || "", typeDe: n.tn || n.t || "?", faction: n.f, factionDe: FACTION_DE[n.f] || "", lv: n.lv };
  }
  // Nächste Schiedsgerichte (für die Vorschau)
  function upcomingArbitrations(arbys, nodes, now = Date.now(), n = 6) {
    if (!arbys?.length) return [];
    const t = now / 1000;
    return arbys.filter((a) => a[0] > t).slice(0, n).map((a) => { const x = nodes?.[a[1]] || {}; return { start: a[0] * 1000, name: x.n || a[1], typeDe: x.tn || "?", factionDe: FACTION_DE[x.f] || "", preferred: PREFERRED.test(x.t || "") }; });
  }
  // Zeitplan-Text von browse.wf → [[Sekunden, Knoten], …], nur ab jetzt-1h für die nächsten Tage
  function parseArbys(text, now = Date.now(), days = 14) {
    const from = now / 1000 - 3600, to = now / 1000 + days * 86400;
    const out = [];
    for (const line of String(text || "").split("\n")) {
      const [s, node] = line.split(",");
      const ts = Number(s);
      if (ts >= from && ts <= to && node) out.push([ts, node.trim()]);
    }
    return out;
  }

  return { KINDS, defaults, norm, wantIndex, matchReward, events, currentArbitration, upcomingArbitrations, parseArbys, PREFERRED, FACTION_DE };
});
