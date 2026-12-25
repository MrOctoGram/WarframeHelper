// Schmiede (Dez 2026): alles, was gerade gebaut wird, als Zwischenzustand zwischen „fehlt“ und „hast du“.
// Daten: owned-parts.json → foundry, eine Liste mit eindeutiger id. Drei Arten von Einträgen:
//   { id: "<Item>", start, done }                 ganzes Item (zählt ab done als gebaut, Rang 0)
//   { id: "<Item>|<Teil>", n, start, done }       Bauteil, gleicher Schlüssel wie in have/bp (zählt ab done als gebaut)
//   { id: "res|<engl. Name>", n, start, done }    Schmiede-Ressource oder Sonstiges (Fieldron, Forma …)
// Was hier steht, steht NICHT zusätzlich in have/bp/res: Die Blaupause ist beim Start weg, das Ergebnis kommt erst beim Abholen dazu.
// bp: 1 an einem Bauteil heißt: Die App hat beim Eintragen eine Blaupause abgezogen („Austragen“ gibt sie zurück).
window.WFH_FOUNDRY = function (api) {
  "use strict";
  const { state, esc } = api;
  const list = () => state.parts.foundry || [];
  const isReady = (x) => new Date(x.done) <= Date.now();
  const find = (id) => list().find((x) => x.id === id);

  // resHref: Fieldron & Co. haben keine eigene Ressourcen-Seite, sie führen zu „Was soll ich bauen?“
  // Was ist das für ein Eintrag? → { kind: "item" | "part" | "res", i, p, key, name, href }
  function info(x) {
    const n = x.n || 1;
    if (x.id.startsWith("res|")) {
      const key = x.id.slice(4);
      return { kind: "res", key, name: `${n > 1 ? `${n}× ` : ""}${api.resName(key)}`, href: api.resHref(key) };
    }
    const cut = x.id.lastIndexOf("|");
    const itemId = cut < 0 ? x.id : x.id.slice(0, cut);
    const i = api.byId()[itemId];
    if (cut < 0) return { kind: "item", i, key: x.id, name: i?.name || x.id.split("/").pop(), href: api.itemHref(x.id) };
    const part = x.id.slice(cut + 1);
    const p = i && api.partsOf(i).find((y) => y.part === part);
    return { kind: "part", i, p, key: x.id, name: `${n > 1 ? `${n}× ` : ""}${i?.name || itemId.split("/").pop()} ${p ? api.partDe(p) : part}`, href: p ? api.partHref(itemId, part) : api.itemHref(itemId) };
  }
  // Stückzahl eines Bauteils in der Schmiede: noch in Arbeit / fertig, aber nicht abgeholt
  function partN(key) {
    const x = find(key);
    const n = x ? x.n || 1 : 0;
    return x && isReady(x) ? { running: 0, ready: n } : { running: n, ready: 0 };
  }
  const resN = (name) => { const x = find(`res|${name}`); return x ? x.n || 1 : 0; };

  const put = (entry) => { state.parts.foundry = [...list().filter((x) => x.id !== entry.id), entry]; };
  const drop = (id) => { state.parts.foundry = list().filter((x) => x.id !== id); };
  const take = (map, key, n) => { if (map?.[key] == null) return; const c = map[key] - n; if (c > 0) map[key] = c; else delete map[key]; };
  const add = (field, key, n) => { const m = (state.parts[field] ||= {}); m[key] = (m[key] || 0) + n; };
  const span = (sec) => ({ start: new Date().toISOString(), done: new Date(Date.now() + sec * 1000).toISOString() });
  // Ins Inventar übernehmen (ohne zu speichern)
  function moveIn(x) {
    const f = info(x);
    if (f.kind === "item") (state.parts.built ||= {})[x.id] = true;
    else add(f.kind === "part" ? "have" : "res", f.key, x.n || 1);
    drop(x.id);
  }
  // Eine Bauteil-Blaupause wandert in die Schmiede
  function takeBp(key) {
    if (!(state.parts.bp?.[key] > 0)) return false;
    take(state.parts.bp, key, 1);
    return true;
  }

  // Ganzes Item starten: verbraucht Teile und Ressourcen
  function startItem(id) {
    const i = api.byId()[id];
    if (!i) return;
    const b = api.buildNeeds(i);
    for (const p of api.partsOf(i)) {
      const key = api.partKey(id, p.part);
      const x = find(key);
      if (x && isReady(x)) moveIn(x); // fertig, aber noch nicht als abgeholt markiert
      // Zuerst fertige Teile, sonst eine Blaupause, deren Bau hier nie eingetragen wurde
      const n = p.count || 1, built = Math.min(n, state.parts.have[key] || 0);
      take(state.parts.have, key, built);
      if (n > built) take(state.parts.bp, key, n - built);
    }
    for (const r of b.res) take(state.parts.res, r.n, r.c);
    put({ id, ...span(b.bt || 0) });
    api.touchParts();
  }
  // Ein Bauteil starten: verbraucht eine Blaupause und die Ressourcen
  function startPart(key) {
    const f = info({ id: key });
    if (!f.p?.craft || find(key) || !takeBp(key)) return;
    for (const r of f.p.craft.res || []) take(state.parts.res, r.n, r.c);
    put({ id: key, n: 1, bp: 1, ...span(f.p.craft.bt || 43200) });
    api.touchParts();
  }
  // Im Spiel schon gestartet: nur die Restzeit merken. Bei Bauteilen geht eine eingetragene Blaupause mit.
  function running(id, leftSec) {
    const isPart = info({ id }).kind === "part";
    const old = find(id);
    const bp = isPart && (old ? old.bp : takeBp(id));
    put({ id, ...(isPart ? { n: old?.n || 1 } : {}), ...(bp ? { bp: 1 } : {}), ...span(leftSec) });
    api.touchParts();
  }
  function remove(id) {
    const x = find(id);
    if (x?.bp) add("bp", id, 1);
    drop(id);
    api.touchParts();
  }
  function collect(id) {
    const x = find(id);
    if (!x) return;
    moveIn(x);
    api.touchParts();
  }

  // "2d 22h 10m 6s", "70h", "3 Tage", "1:30" -> Sekunden (ohne Einheit = Stunden)
  function parseLeft(txt) {
    const t = String(txt || "").toLowerCase().replace(",", ".").trim();
    if (!t) return null;
    const hm = t.match(/^(\d+):(\d{1,2})(?::(\d{1,2}))?$/);
    if (hm) return (+hm[1]) * 3600 + (+hm[2]) * 60 + (+(hm[3] || 0));
    let sec = 0, hit = false;
    for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*(d|t|tag|tage|h|std|stunden?|m|min|minuten?|s|sek|sekunden?)?(?![a-zäöü])/g)) {
      const n = parseFloat(m[1]); const u = m[2] || "h"; hit = true;
      sec += n * (/^[dt]/.test(u) ? 86400 : /^(h|std|stu)/.test(u) ? 3600 : /^m/.test(u) ? 60 : 1);
    }
    return hit ? Math.round(sec) : null;
  }

  // ---------- Anzeige ----------
  const when = (x) => (isReady(x) ? "fertig, abholen" : `fertig ${api.fmtWhen(x.done)}`);
  // Hinweis auf Item- und Teil-Seiten
  function note(id) {
    const x = find(id);
    return x ? `<div class="note">In der Schmiede: ${when(x)} <button class="mini" data-collect="${esc(id)}">Abgeholt</button> <button class="mini" data-unforge="${esc(id)}">Austragen</button></div>` : "";
  }
  const form = (id) => `<form class="builtrow" data-forgeform="${esc(id)}"><span class="m">Läuft schon in der Schmiede? Restzeit:</span>
      <input name="left" size="12" placeholder="z. B. 2d 22h 10m" aria-label="Restzeit in der Schmiede"><button class="mini">Eintragen</button></form>`;
  // Kleines Schild an einer Teile-Zeile
  function badge(key) {
    const x = find(key);
    return x ? ` <span class="tag forge">⚒ ${(x.n || 1) > 1 ? `${x.n}× ` : ""}${when(x)}</span>` : "";
  }
  const nameHtml = (x) => { const f = info(x); return `<a href="${f.href}">${esc(f.name)}</a>`; };
  const row = (x) => {
    const ready = isReady(x);
    return `<div class="pline frow"><div>${nameHtml(x)} <span class="tag ${ready ? "ready" : "forge"}">${ready ? (info(x).kind === "res" ? "fertig, abholen" : "fertig, zählt als gebaut") : when(x)}</span></div>
        <div class="invbtns">${ready ? `<button class="mini" data-collect="${esc(x.id)}">Abgeholt</button>` : `<button class="mini" data-remind="${esc(x.id)}">Erinnern</button>`}</div></div>`;
  };
  function clock(iso) {
    const d = new Date(iso), t = d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    const day = (x) => x.toDateString(), next = new Date();
    if (day(d) === day(next)) return `um ${t}`;
    next.setDate(next.getDate() + 1);
    return day(d) === day(next) ? `morgen um ${t}` : `${d.toLocaleDateString("de-DE", { weekday: "long" })} um ${t}`;
  }
  // Fertiges steht direkt da, Laufendes als eine Zeile zum Aufklappen
  function html() {
    const l = list().slice().sort((a, b) => new Date(a.done) - new Date(b.done));
    const done = l.filter(isReady), run = l.filter((x) => !isReady(x));
    return done.map(row).join("") + (run.length > 2
      ? `<details class="fsum"><summary><b>${run.length} in Arbeit</b>, nächste fertig ${clock(run[0].done)}</summary>${run.map(row).join("")}</details>` : run.map(row).join(""));
  }
  function remind(id) {
    const x = find(id);
    if (!x) return;
    const { name } = info(x);
    const t = api.icsTime;
    api.icsFile(`schmiede-${name.replace(/\W+/g, "-").toLowerCase()}.ics`, ["BEGIN:VEVENT", `UID:wfh-build-${t(x.start)}-${name.replace(/\W+/g, "")}@warframehelper`, `DTSTAMP:${t(Date.now())}`,
      `DTSTART:${t(x.done)}`, `DTEND:${t(new Date(x.done).getTime() + 15 * 60000)}`, `SUMMARY:Warframe: ${name} in der Schmiede fertig`,
      "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${name} abholen`, "TRIGGER:-PT0M", "END:VALARM", "END:VEVENT"]);
  }
  return { list, find, info, isReady, partN, resN, startItem, startPart, running, remove, collect, parseLeft, note, form, badge, nameHtml, html, remind };
};
