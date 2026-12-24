// Bausteine für die großen Themenseiten (Lich, Endgame, offene Welten): Reiter, Schritte, Tabellen, fehlende Waffen, Quellen.
// Die Texte stehen in data/wissen-*.json, die Seiten in app/wissen-lich.js, -endgame.js und -welten.js.
window.WFHBausteine = function (api) {
  "use strict";
  const { state, esc, fmt } = api;
  const DAY = 86400000;

  // Text mit automatischen Links; eigene Links als [Text](#/ziel), Fett als **Text**
  function tx(s) {
    return String(s).split(/(\[[^\]]+\]\(#\/[^)\s]+\)|\*\*[^*]+\*\*)/).map((p) => {
      const l = /^\[([^\]]+)\]\((#\/[^)\s]+)\)$/.exec(p);
      if (l) return `<a class="lk" href="${esc(l[2])}">${esc(l[1])}</a>`;
      const b = /^\*\*([^*]+)\*\*$/.exec(p);
      return b ? `<b>${api.rich(b[1])}</b>` : api.rich(p);
    }).join("");
  }

  const byName = () => { const m = {}; for (const i of state.items || []) m[i.name] ||= i; return m; };
  const status = (i) => api.itemStatusMap()[i.id] || { status: "missing", open: 0, rank: 0 };
  const owned = (i) => !!i && status(i).status !== "missing";
  const rankOf = (tag) => (state.profile?.aff || []).find((a) => a.Tag === tag);
  const date = (t) => new Date(t).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", timeZone: "UTC" });
  function left(to) {
    const h = Math.max(0, Math.round((to - Date.now()) / 3600000));
    return h >= 48 ? `noch ${Math.floor(h / 24)} Tage` : h >= 1 ? `noch ${h} Std.` : "wechselt gleich";
  }

  const tabs = (base, list, cur) => `<nav class="wtabs" aria-label="Abschnitte">${list.map(([k, n, info]) =>
    `<a href="#/${base}${k ? `/${k}` : ""}"${k === cur ? ' class="on" aria-current="page"' : ""}>${esc(n)}${info ? `<small>${esc(info)}</small>` : ""}</a>`).join("")}</nav>`;
  const head = (kicker, title, sub) => `<div class="hero"><div class="kicker">${esc(kicker)}</div><h1 class="ptitle">${esc(title)}</h1><div class="m sub">${tx(sub)}</div></div>`;

  // Voraussetzung: true = erfüllt, false = fehlt, null = kann die App nicht prüfen
  const reqs = (list) => `<ul class="wreq">${list.map(([ok, t]) => `<li class="${ok ? "ok" : ok === false ? "no" : ""}"><i aria-hidden="true">${ok ? "✓" : ok === false ? "✕" : "•"}</i><span>${tx(t)}${ok === false ? ' <span class="tag lock">fehlt dir noch</span>' : ""}</span></li>`).join("")}</ul>`;

  function table(head, rows) {
    return `<div class="wtabw"><table class="dtab wtab"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) =>
      `<tr>${r.map((c, k) => `<td data-h="${esc(head[k] || "")}">${tx(c)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  }
  // Textblöcke aus den Daten
  function blocks(list) {
    return (list || []).map((b) => {
      if (b.h) return `<h2>${esc(b.h)}</h2>`;
      if (b.p) return `<p class="wp">${tx(b.p)}</p>`;
      if (b.note) return `<div class="note">${tx(b.note)}</div>`;
      if (b.steps) return `<ol class="wsteps">${b.steps.map(([t, d]) => `<li><b>${esc(t)}</b><span>${tx(d)}</span></li>`).join("")}</ol>`;
      if (b.list) return `<ul class="wlist">${b.list.map((x) => `<li>${tx(x)}</li>`).join("")}</ul>`;
      if (b.facts) return `<div class="wfacts">${b.facts.map(([k, v]) => `<div><small>${esc(k)}</small><span>${tx(v)}</span></div>`).join("")}</div>`;
      if (b.table) return table(b.table.head, b.table.rows);
      if (b.more) return `<details class="more"><summary>${esc(b.more)}</summary>${blocks(b.inner)}</details>`;
      return "";
    }).join("");
  }

  const STAT = (s) => s.status === "done" ? "gemeistert" : s.status === "forge" ? "in der Schmiede" : s.status === "progress" ? `Rang ${s.rank}` : "fehlt";
  // Waffen-Karte: Bild, Name, Stand; extra = Zusatzzeile (Text)
  function weapon(i, extra) {
    const s = status(i), low = i.mr > (state.profile?.mr ?? 99);
    return `<a class="wwp ${s.status}" href="${api.itemHref(i.id)}">${api.imgHtml(i)}<span class="wwn"><b>${esc(i.de || i.name)}</b><small>${esc(STAT(s))}${s.open ? ` · +${fmt(s.open)} Mastery` : ""}${low ? ` · ab MR ${i.mr}` : ""}</small>${extra ? `<small class="wwx">${esc(extra)}</small>` : ""}</span></a>`;
  }
  // Fehlende zuerst, Gemeistertes eingeklappt
  function weapons(list, extra = () => "") {
    const rank = { missing: 0, forge: 1, progress: 2, done: 3 };
    const l = list.filter(Boolean).sort((a, b) => rank[status(a).status] - rank[status(b).status] || a.name.localeCompare(b.name));
    const open = l.filter((i) => status(i).status !== "done"), done = l.filter((i) => status(i).status === "done");
    const grid = (x) => `<div class="wwg">${x.map((i) => weapon(i, extra(i))).join("")}</div>`;
    return (open.length ? grid(open) : `<div class="note">Hier hast du schon alles gemeistert.</div>`)
      + (done.length ? `<details class="more"><summary>Schon gemeistert (${done.length})</summary>${grid(done)}</details>` : "");
  }
  function sums(list) {
    const l = list.filter(Boolean);
    const miss = l.filter((i) => status(i).status === "missing");
    return { all: l.length, miss: miss.length, open: l.reduce((n, i) => n + (status(i).open || 0), 0) };
  }

  const sources = (list) => `<div class="m wsrc">Quellen (WARFRAME Wiki, Stand Dezember 2026): ${list.map((t) =>
    `<a href="https://wiki.warframe.com/w/${encodeURIComponent(t.replace(/ /g, "_"))}" target="_blank" rel="noopener">${esc(t)}</a>`).join(", ")}</div>`;

  return { tx, byName, status, owned, rankOf, date, left, tabs, head, reqs, table, blocks, weapon, weapons, sums, sources, DAY };
};
