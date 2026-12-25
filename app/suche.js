// Verzeihende Suche (Wiki, Suchfenster, Builds, Heute …): Wörter in beliebiger Reihenfolge, Umlaute und Sonderzeichen egal,
// gängige englische Spielbegriffe, Tippfehler. Reine Funktionen, getestet in tests/suche.test.js.
(function (root) {
  "use strict";
  const cache = new Map();
  function norm(s) {
    s = String(s || "");
    let n = cache.get(s);
    if (n === undefined) {
      n = s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss").replace(/['’`]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
      if (cache.size > 60000) cache.clear();
      cache.set(s, n);
    }
    return n;
  }
  // Englisch oder Kurzform → offizielles deutsches Wort (beides normalisiert)
  const ALIAS = {
    systems: "systeme", system: "systeme", neuroptics: "neuroptik", blueprint: "blaupause", bp: "blaupause", bauplan: "blaupause",
    barrel: "lauf", receiver: "gehause", stock: "schaft", blade: "klinge", handle: "griff", helmet: "neuroptik", helm: "neuroptik",
    survival: "uberleben", defense: "verteidigung", defence: "verteidigung", excavation: "ausgrabung", interception: "abfangen", extermination: "ausloschung", exterminate: "ausloschung",
    capture: "gefangennahme", spy: "spionage", rescue: "rettung", disruption: "storung", assassination: "attentat", fissure: "riss", fissures: "riss",
    relic: "relikt", relics: "relikt", arcane: "arkanum", arcanes: "arkanum", arkana: "arkanum", shard: "scherbe", shards: "scherbe", steel: "stahl", path: "pfad", foundry: "schmiede",
    sister: "schwester", sisters: "schwester", damage: "schaden", enemies: "gegner", resource: "ressource", resources: "ressource",
  };
  // Wörter, die nur sagen, was man will, nicht was man sucht
  const STOP = new Set("build builds farmen farm drop drops fundort wo woher wie bekomme ich man der die das den ein eine von fur im in".split(" "));

  function query(raw) {
    const full = norm(raw);
    const all = full.split(" ").filter(Boolean);
    const rest = all.filter((t) => !STOP.has(t));
    const words = rest.length ? rest : all;
    return { full, text: words.join(" "), build: all.some((t) => t === "build" || t === "builds"),
      toks: words.map((t) => [t, ...(Object.hasOwn(ALIAS, t) ? [ALIAS[t]] : [])]) };
  }
  // Bester Treffer zuerst: 4 genau so, 3 Name beginnt so, 2 ein Wort beginnt so, 1 irgendwo enthalten. Verstreute Wörter dazwischen.
  function phrase(q, n) {
    if (!q) return 0;
    const at = n.indexOf(q);
    if (at < 0) return 0;
    if (n === q) return 4;
    if (at === 0) return 3;
    return n[at - 1] === " " || n.includes(" " + q) ? 2 : 1;
  }
  const hasTok = (hay, t) => (t.length < 3 || /^\d+$/.test(t) ? (" " + hay).includes(" " + t) : hay.includes(t));
  function score(q, ...names) {
    const ns = names.map(norm).filter(Boolean);
    let best = 0;
    for (const n of ns) best = Math.max(best, phrase(q.full, n), q.text === q.full ? 0 : phrase(q.text, n));
    if (best || !q.toks.length) return best;
    if (q.toks.length === 1) {
      for (const v of q.toks[0].slice(1)) for (const n of ns) best = Math.max(best, phrase(v, n) * 0.9);
    } else {
      const hay = ns.join(" ");
      if (q.toks.every((vs) => vs.some((v) => hasTok(hay, v)))) best = q.toks.every((vs) => vs.some((v) => (" " + hay).includes(" " + v))) ? 1.8 : 0.8;
    }
    // „profit taker“ findet „Profittaker“ und umgekehrt
    if (!best && q.text.length >= 5) { const c = q.text.replace(/ /g, ""); if (ns.some((n) => n.replace(/ /g, "").includes(c))) best = 1.2; }
    return best;
  }
  function pick(list, q, names, max) {
    return list.map((x) => ({ x, n: names(x) })).map((r) => ({ x: r.x, n: r.n, s: score(q, ...r.n) })).filter((r) => r.s)
      .sort((a, b) => b.s - a.s || String(a.n[0]).length - String(b.n[0]).length).slice(0, max);
  }

  // Abstand mit Buchstabendreher als ein Fehler
  function dist(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let p2 = null, p = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const c = [i];
      let low = i;
      for (let j = 1; j <= b.length; j++) {
        c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c[j] = Math.min(c[j], p2[j - 2] + 1);
        low = Math.min(low, c[j]);
      }
      if (low > max) return max + 1;
      p2 = p; p = c;
    }
    return p[b.length];
  }
  // Wörterbuch aus allen Namen: Wort → wie oft. Frühere Listen zählen mehr (Items vor Mods).
  function words(names) {
    const w = new Map();
    for (const n of names) for (const t of norm(n).split(" ")) if (t.length > 2 && !/^\d+$/.test(t)) w.set(t, (w.get(t) || 0) + 1);
    return w;
  }
  // Ersetzt unbekannte Wörter durch das ähnlichste bekannte. null = nichts zu verbessern.
  function correct(raw, vocab) {
    let changed = false;
    const list = [...vocab.keys()];
    const out = norm(raw).split(" ").map((t) => {
      if (t.length < 4 || STOP.has(t) || Object.hasOwn(ALIAS, t) || vocab.has(t) || list.some((w) => w.startsWith(t))) return t;
      const max = t.length >= 7 ? 2 : 1;
      let best = null, bs = Infinity;
      for (const w of list) {
        // auch halb getippte Wörter: „neurotpi“ gegen den Anfang von „neuroptik“
        const d = Math.min(dist(t, w, max), w.length > t.length ? dist(t, w.slice(0, t.length), max) + 0.3 : Infinity);
        if (d > max) continue;
        const s = d + (w[0] === t[0] ? 0 : 0.5) - Math.min(vocab.get(w), 50) / 500;
        if (s < bs) { bs = s; best = w; }
      }
      if (!best) return t;
      changed = true;
      return best;
    }).join(" ");
    return changed ? out : null;
  }

  const api = { norm, query, score, pick, words, correct, dist };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.WFHSuche = api;
})(typeof window !== "undefined" ? window : globalThis);
