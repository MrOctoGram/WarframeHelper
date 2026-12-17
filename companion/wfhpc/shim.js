// Brücke zwischen der WarframeHelper-Seite und dem PC-Programm (ersetzt content.js der Chrome-Erweiterung).
// Gleiche Nachrichten wie die Erweiterung, damit die Web-App nichts Neues lernen muss.
(() => {
  if (window.__wfhPcShim) return;
  window.__wfhPcShim = true;
  const VERSION = "pc-__VERSION__";
  const origin = window.location.origin;
  const reply = (msg) => window.postMessage({ source: "wfh-ext", ...msg }, origin);
  const api = () => (window.pywebview && window.pywebview.api) || null;

  const call = async (name, ...args) => {
    for (let i = 0; i < 100 && !api(); i++) await new Promise((r) => setTimeout(r, 50));
    if (!api() || typeof api()[name] !== "function") return { ok: false, error: "PC-Programm nicht bereit" };
    try { return await api()[name](...args); } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
  };

  const announce = () => {
    document.documentElement.dataset.wfhBridge = VERSION;
    document.documentElement.dataset.wfhCaps = "data"; // ab 0.6.0: getData/putData mit SHA (app/store.js)
    reply({ type: "ready", version: VERSION });
  };

  window.addEventListener("message", async (event) => {
    if (event.source !== window) return;
    const msg = event.data;
    if (!msg || msg.source !== "wfh-page") return;
    if (msg.type === "ping") return announce();
    if (msg.type === "saveRelics" || msg.type === "saveData") {
      const r = await call("save_data", msg.file || "owned-relics.json", msg.content);
      return reply({ type: "saved", requestId: msg.requestId, ...r });
    }
    if (msg.type === "getData") {
      const r = await call("data_get", msg.file);
      return reply({ type: "data", requestId: msg.requestId, ...r });
    }
    if (msg.type === "putData") {
      const r = await call("data_put", msg.file, msg.text, msg.sha || null);
      return reply({ type: "put", requestId: msg.requestId, ...r });
    }
    if (msg.type === "marketPrices") {
      const r = await call("market_prices", msg.slugs || []);
      return reply({ type: "prices", requestId: msg.requestId, ...r });
    }
    if (msg.type === "getProfile") {
      const r = await call("get_profile", !!msg.fresh);
      return reply({ type: "profile", requestId: msg.requestId, ...r });
    }
  });

  announce();
  window.addEventListener("pywebviewready", announce);
})();
