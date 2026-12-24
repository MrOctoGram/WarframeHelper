/* Themenseiten: gemeinsame Anmeldung für alle Wissens-Seiten.
 *
 * Eine Seite meldet sich so an, app.js muss dafür nicht geändert werden:
 *   window.WFHWissen.register({
 *     path: "arkana",            // Route #/arkana und #/arkana/<arg>
 *     title: "Arkana",           // Seitentitel und Kachel unter "Mehr"
 *     sub: "Woher und wofür",    // Untertitel der Kachel
 *     group: "Spielmechanik",    // auch "Ausrüstung", "Welt & Missionen", "Geschichte"
 *     icon: "<path …/>",         // optional, SVG-Inhalt wie in MORE_ICONS
 *     tile: true,                // false = nur Route, keine Kachel
 *     page: (api, arg) => html,  // liefert den Seiteninhalt
 *     search: "ark-q",           // optional: id eines Suchfelds …
 *     onSearch: (api, text) => {}, // … und was beim Tippen passiert
 *   });
 * Das Script gehört in index.html hinter app/wissen.js und vor app/app.js.
 *
 * api: state, esc, fmt, render, touchParts, rich (Text mit Links und Element-Symbolen), linkify,
 *      loadMods, modById, modCount, imgHtml, itemHref, missionHref, modHref, relicHref,
 *      nodeTypeDe, itemStatusMap, factions, load(name) für data/<name>.json. */
(function () {
  "use strict";
  const topics = new Map();
  const data = {}; // name -> Inhalt | null (lädt) | false (Fehler)

  function makeLoad(render) {
    return (name) => {
      if (data[name] === undefined) {
        data[name] = null;
        fetch(`data/${name}.json?v=${window.WFH_V || ""}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))))
          .then((d) => { data[name] = d; }).catch(() => { data[name] = false; }).finally(render);
      }
      return data[name];
    };
  }

  window.WFHWissen = {
    register(t) { if (t?.path && typeof t.page === "function") topics.set(t.path, { tile: true, sub: "", group: "Spielmechanik", ...t }); },
    get: (path) => topics.get(path) || null,
    list: () => [...topics.values()],
    makeLoad,
    page(path, api, arg) { lastApi = api; const t = topics.get(path); return t ? t.page(api, arg || "") : ""; },
    // Beim Tippen im Suchfeld nur die Liste erneuern, sonst springt der Cursor weg
    typing(path, api) {
      const t = topics.get(path), el = document.activeElement;
      if (!t?.search || el?.id !== t.search) return false;
      t.onSearch(api, el.value);
      return true;
    },
  };

  let lastApi = null; // von der zuletzt gezeigten Seite
  document.addEventListener("input", (e) => {
    const t = lastApi && e.target.id && [...topics.values()].find((x) => x.search === e.target.id);
    if (t) t.onSearch(lastApi, e.target.value);
  });

  // Mechaniken: Übersicht und Anleitungen (Inhalte in app/mechanik.js)
  let mech = null;
  const M = (api) => mech ||= window.WFH_MECH(api);
  window.WFHWissen.mech = M;
  window.WFHWissen.register({ path: "mechaniken", title: "Mechaniken erklärt", sub: "Bosse, Missionstypen, Parazon", page: (api) => M(api).indexPage() });
  window.WFHWissen.register({ path: "mech", title: "Anleitung", tile: false, page: (api, arg) => M(api).guidePage(arg) });
})();
