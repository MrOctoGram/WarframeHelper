// Brücke zwischen der WarframeHelper-Seite und der Erweiterung.
// Die Seite schickt: window.postMessage({ source: "wfh-page", type: "getProfile", requestId, fresh }, "*")
// und bekommt:       { source: "wfh-ext", type: "profile", requestId, ok, data?, error?, sync? }
(() => {
  const VERSION = chrome.runtime.getManifest().version;
  document.documentElement.dataset.wfhBridge = VERSION;

  const announce = () => window.postMessage({ source: "wfh-ext", type: "ready", version: VERSION }, window.location.origin);
  announce();
  window.addEventListener("DOMContentLoaded", announce);

  window.addEventListener("message", (event) => {
    if (event.source !== window) return;
    const msg = event.data;
    if (!msg || msg.source !== "wfh-page") return;

    if (msg.type === "ping") {
      announce();
      return;
    }
    if (msg.type === "saveRelics" || msg.type === "saveData") {
      chrome.runtime.sendMessage({ type: "saveData", file: msg.file || "owned-relics.json", content: msg.content }, (response) => {
        const err = chrome.runtime.lastError;
        window.postMessage(
          { source: "wfh-ext", type: "saved", requestId: msg.requestId, ...(err ? { ok: false, error: err.message } : response) },
          window.location.origin
        );
      });
      return;
    }
    if (msg.type === "marketPrices") {
      chrome.runtime.sendMessage({ type: "marketPrices", slugs: msg.slugs }, (response) => {
        const err = chrome.runtime.lastError;
        window.postMessage({ source: "wfh-ext", type: "prices", requestId: msg.requestId, ...(err ? { ok: false, error: err.message } : response) }, window.location.origin);
      });
      return;
    }
    if (msg.type === "getProfile") {
      chrome.runtime.sendMessage({ type: "getProfile", fresh: !!msg.fresh }, (response) => {
        const err = chrome.runtime.lastError;
        window.postMessage(
          {
            source: "wfh-ext",
            type: "profile",
            requestId: msg.requestId,
            ...(err ? { ok: false, error: err.message } : response),
          },
          window.location.origin
        );
      });
    }
  });
})();
