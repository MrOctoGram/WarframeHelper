// Neuigkeiten / Changelog: öffnet sich nach einem Update einmal von selbst.
// Einträge stehen in data/changelog.json (neueste oben). Die zuletzt gesehene
// Eintrags-id merkt sich die App in localStorage.
(function () {
  "use strict";
  const KEY = "wfh.changelog.seen";
  const URL = "data/changelog.json";
  let entries = null;

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtDate = (d) => {
    const [y, m, t] = String(d || "").split("-").map(Number);
    return y ? `${t}.${m}.${y}` : "";
  };
  function seenId() { try { return localStorage.getItem(KEY); } catch { return null; } }
  function markSeen() {
    if (!entries?.length) return;
    try { localStorage.setItem(KEY, entries[0].id); } catch {}
    updateDot();
  }
  // Einträge, die neuer sind als der zuletzt gesehene
  function unseen() {
    if (!entries?.length) return [];
    const s = seenId();
    if (!s) return entries.slice(0, 3);
    const i = entries.findIndex((e) => e.id === s);
    return i < 0 ? entries.slice(0, 3) : entries.slice(0, i);
  }

  function entryHtml(e, isNew) {
    return `<div class="cl-entry${isNew ? " new" : ""}">
      <div class="cl-head"><b>${esc(e.title)}</b>${isNew ? `<span class="cl-badge">Neu</span>` : ""}<span class="cl-date">${fmtDate(e.date)}</span></div>
      <ul>${(e.items || []).map((t) => `<li>${esc(t)}</li>`).join("")}</ul></div>`;
  }

  function open() {
    if (!entries) return;
    const fresh = new Set(unseen().map((e) => e.id));
    const top = fresh.size ? entries.filter((e) => fresh.has(e.id)) : entries.slice(0, 3);
    const rest = entries.filter((e) => !top.includes(e));
    let el = document.getElementById("changelog");
    if (!el) { el = document.createElement("div"); el.id = "changelog"; el.className = "sheet cl"; document.body.appendChild(el); }
    el.innerHTML = `<div class="sheet-bg" data-clclose="1"></div>
      <div class="sheet-panel" role="dialog" aria-modal="true" aria-labelledby="cl-title">
        <button class="sheet-x" data-clclose="1" aria-label="Schließen">✕</button>
        <div class="cl-title" id="cl-title">${fresh.size ? "Neu in der App" : "Was sich geändert hat"}</div>
        ${top.map((e) => entryHtml(e, fresh.has(e.id))).join("")}
        ${rest.length ? `<details class="cl-more"><summary>Ältere Änderungen (${rest.length})</summary>${rest.map((e) => entryHtml(e, false)).join("")}</details>` : ""}
        <button class="btn cl-ok" data-clclose="1" type="button">Alles klar</button>
      </div>`;
    el.hidden = false;
    document.body.classList.add("cl-open");
    markSeen();
    el.querySelector(".cl-ok").focus({ preventScroll: true });
  }
  function close() {
    const el = document.getElementById("changelog");
    if (el) el.hidden = true;
    document.body.classList.remove("cl-open");
  }

  function updateDot() {
    const b = document.getElementById("news-btn");
    if (b) b.classList.toggle("has-new", unseen().length > 0);
  }

  function addButtons() {
    const refresh = document.getElementById("refresh");
    if (refresh && !document.getElementById("news-btn")) {
      const b = document.createElement("button");
      b.id = "news-btn"; b.className = "icon-btn news-btn"; b.type = "button";
      b.title = "Neuigkeiten"; b.setAttribute("aria-label", "Neuigkeiten");
      b.textContent = "✦";
      refresh.parentNode.insertBefore(b, refresh);
      b.addEventListener("click", open);
    }
    const foot = document.querySelector(".foot");
    if (foot && !document.getElementById("news-link")) {
      foot.insertAdjacentHTML("afterbegin", `<a href="#" id="news-link">Neuigkeiten</a> · `);
      document.getElementById("news-link").addEventListener("click", (ev) => { ev.preventDefault(); open(); });
    }
  }

  document.addEventListener("click", (ev) => { if (ev.target.closest?.("[data-clclose]")) close(); });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && document.body.classList.contains("cl-open")) close();
  });

  window.WFHChangelog = { open, close, unseenCount: () => unseen().length };

  addButtons();
  fetch(`${URL}?t=${Date.now()}`, { cache: "no-store" })
    .then((r) => r.json())
    .then((d) => {
      entries = (d.entries || []).filter((e) => e && e.id);
      updateDot();
      // Geteilte Build-Links nicht überdecken
      if (unseen().length && !/^#\/bi\//.test(location.hash)) setTimeout(open, 600);
    })
    .catch(() => {});
})();
