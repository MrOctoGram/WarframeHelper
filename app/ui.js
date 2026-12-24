// Bedien-Feinschliff: Filter-Blatt am Handy, Tastenkürzel am PC, kleine Animationen.
(function () {
  "use strict";
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const reduce = () => document.documentElement.classList.contains("calm") || matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- Sparmodus (Animationen) ----------
  // „auto“: auf Touch-Geräten (iPad, Handy) sparsam, am PC voll. Der Knopf im Fuß legt es fest.
  // Die Klasse setzt ein kleines Skript im <head>, damit beim Laden nichts aufblitzt.
  function motionLabel() {
    const b = document.getElementById("motion-toggle");
    if (b) b.textContent = document.documentElement.classList.contains("calm") ? "Animationen: sparsam (Akku)" : "Animationen: voll";
  }
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#motion-toggle")) return;
    const calm = !document.documentElement.classList.contains("calm");
    document.documentElement.classList.toggle("calm", calm);
    try { localStorage.setItem("wfh.motion", calm ? "calm" : "full"); } catch (err) { /* privat-Modus */ }
    motionLabel();
  });
  motionLabel();

  // ---------- Filter-Blatt (Handy) ----------
  // Die Zusatz-Filter (.fx) stehen am PC normal da. Am Handy öffnet „Filter“ sie als Blatt von unten.
  let back = null;
  function closeFx() {
    $$(".fx.open").forEach((f) => f.classList.remove("open"));
    back?.classList.remove("on");
    document.body.classList.remove("fx-lock");
  }
  function openFx(btn) {
    const fx = btn.closest(".controls")?.querySelector(".fx");
    if (!fx) return;
    if (!back) { back = document.createElement("div"); back.className = "fxback"; back.addEventListener("click", closeFx); document.body.appendChild(back); }
    fx.classList.add("open");
    back.classList.add("on");
    document.body.classList.add("fx-lock");
  }
  // Wie viele Filter weichen vom Standard ab? Steht als Zahl im Knopf.
  function activeCount(fx) {
    let n = 0;
    for (const s of $$("select", fx)) if (!/sort/i.test(s.id) && s.selectedIndex > 0) n++;
    for (const t of $$(".chip.toggle", fx)) if (t.classList.contains("on")) n++;
    for (const seg of $$(".seg", fx)) { const b = $$("button", seg); if (b.length && !b[0].classList.contains("on")) n++; }
    for (const c of $$("input[type=checkbox]", fx)) if (c.checked !== c.defaultChecked) n++;
    return n;
  }
  function updateCounts() {
    for (const btn of $$("[data-fxopen]")) {
      const fx = btn.closest(".controls")?.querySelector(".fx");
      if (!fx) continue;
      const n = activeCount(fx);
      btn.textContent = n ? `Filter · ${n}` : "Filter";
      btn.classList.toggle("act", n > 0);
    }
  }
  document.addEventListener("click", (e) => {
    const o = e.target.closest("[data-fxopen]");
    if (o) { e.preventDefault(); openFx(o); return; }
    if (e.target.closest("[data-fxclose]")) { e.preventDefault(); closeFx(); return; }
    if (e.target.closest(".fx")) setTimeout(updateCounts, 0);
  });
  document.addEventListener("change", (e) => { if (e.target.closest(".fx")) setTimeout(updateCounts, 0); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && back?.classList.contains("on")) closeFx(); });

  // ---------- Zahlen kurz hochzählen ----------
  function countUp(root = document) {
    for (const el of $$("[data-count]", root)) {
      const to = Number(el.dataset.count);
      el.removeAttribute("data-count");
      if (!Number.isFinite(to) || reduce()) continue;
      const suffix = el.textContent.replace(/^[\d.,\s]+/, "");
      const t0 = performance.now(), d = 1100;
      const step = (t) => {
        const p = Math.min(1, (t - t0) / d);
        el.textContent = Math.round(to * (1 - (1 - p) ** 3)).toLocaleString("de-DE") + suffix;
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }
  }
  new MutationObserver(() => { if (document.querySelector("[data-count]")) countUp(); })
    .observe(document.body, { childList: true, subtree: true });

  // ---------- Tastenkürzel (PC) ----------
  // 1–6 wechselt den Bereich, C öffnet/schließt das Cockpit, / springt in die Suche (sonst ins Wiki), Esc schließt.
  const KEYS = ["wiki", "builds", "cockpit", "heute", "mastery", "mehr"];
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target;
    if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) {
      if (e.key === "Escape") t.blur();
      return;
    }
    if (/^[1-6]$/.test(e.key)) { location.hash = "#/" + KEYS[Number(e.key) - 1]; e.preventDefault(); return; }
    if (e.key === "c" || e.key === "C") { location.hash = location.hash.startsWith("#/cockpit") ? window.WFHNav?.last() || "#/wiki" : "#/cockpit"; e.preventDefault(); return; }
    if (e.key === "/") {
      const s = $$(".view:not([hidden]) input[type=search], #page-view:not([hidden]) input[type=search]").find((x) => x.offsetParent);
      e.preventDefault();
      if (s) { s.focus(); s.select(); } else window.WFHNav?.focusSearch();
    }
  });

  // ---------- Seitenwechsel: sanft einblenden ----------
  let lastTab = null;
  function routed(tab) {
    closeFx();
    setTimeout(updateCounts, 0);
    if (tab === lastTab || reduce()) { lastTab = tab; return; }
    lastTab = tab;
    const m = document.querySelector("main");
    if (!m) return;
    m.classList.remove("enter");
    void m.offsetWidth;
    m.classList.add("enter");
  }

  window.WFHUi = { routed, updateCounts, countUp };
})();
