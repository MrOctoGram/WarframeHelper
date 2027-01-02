// Speichern ohne Datenverlust (Dez 2026).
// Eigene Daten (owned-parts.json, owned-relics.json) liegen auf dem Branch "data". Früher wurde beim Speichern
// immer die ganze Datei überschrieben: Hat dazwischen ein anderes Gerät oder die Inventur gespeichert, war das weg.
// Jetzt merkt sich die App den zuletzt geladenen Stand ("Basis"), berechnet daraus nur die eigenen Änderungen
// und spielt sie auf den neuesten Stand vom Server auf (Drei-Wege-Zusammenführung).
// Wege zum Server, in dieser Reihenfolge:
//   0. Im Tom-Hub: der Hub selbst, ohne Schlüssel (scripts/hub_abgleich.js gleicht ihn mit dem Branch data ab)
//   1. PC-Programm ab 0.6.0 (Brücke mit getData/putData, Token liegt im PC-Programm)
//   2. Eigener GitHub-Schlüssel in diesem Browser (z. B. iPhone), direkt über api.github.com
//   3. Alte Chrome-Erweiterung / altes PC-Programm (ganze Datei speichern, vorher frisch zusammengeführt)
// Version der App (?v= aus index.html): hängt auch an den Spieldaten, damit neuer Code nie alte Daten aus dem Speicher bekommt
window.WFH_V = (document.currentScript && new URL(document.currentScript.src, location.href).searchParams.get("v")) || "0";
(() => {
  "use strict";
  const REPO = "MrOctoGram/WarframeHelper";
  const BRANCH = "data";
  const RAW = `https://raw.githubusercontent.com/${REPO}/${BRANCH}/`;
  const API = `https://api.github.com/repos/${REPO}/contents/`;
  const TOKEN_KEY = "wfh.ghToken.v1";

  // ---------- Zusammenführen ----------
  const isObj = (x) => !!x && typeof x === "object" && !Array.isArray(x);
  const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const hasId = (x) => isObj(x) && (typeof x.id === "string" || typeof x.id === "number");
  // Listen aus Objekten mit id (z. B. Ziele) werden Eintrag für Eintrag zusammengeführt, andere Listen als Ganzes.
  const idList = (a, b) => Array.isArray(a) && Array.isArray(b) && (a.length || b.length) && a.every(hasId) && b.every(hasId);
  const byId = (arr) => { const m = new Map(); for (const x of arr) m.set(String(x.id), x); return m; };

  // Änderungen von base nach cur als Liste von Operationen: {p: Pfad, v: Wert} oder {p: Pfad, d: 1} (löschen).
  // Ein Pfadteil {i: id} meint den Listeneintrag mit dieser id.
  function diff(base, cur, path = [], ops = []) {
    if (same(base, cur)) return ops;
    if (isObj(base) && isObj(cur)) {
      for (const k of new Set([...Object.keys(base), ...Object.keys(cur)])) {
        if (!(k in cur)) ops.push({ p: [...path, k], d: 1 });
        else diff(base[k], cur[k], [...path, k], ops);
      }
      return ops;
    }
    if (idList(base, cur)) {
      const bm = byId(base), cm = byId(cur);
      for (const id of new Set([...bm.keys(), ...cm.keys()])) {
        const seg = { i: id };
        if (!cm.has(id)) ops.push({ p: [...path, seg], d: 1 });
        else if (!bm.has(id)) ops.push({ p: [...path, seg], v: clone(cm.get(id)) });
        else diff(bm.get(id), cm.get(id), [...path, seg], ops);
      }
      return ops;
    }
    ops.push(cur === undefined ? { p: path, d: 1 } : { p: path, v: clone(cur) });
    return ops;
  }

  function applyOne(node, p, op) {
    if (!p.length) return op.d ? undefined : clone(op.v);
    const [seg, ...rest] = p;
    if (isObj(seg)) {
      if (!Array.isArray(node)) return node; // Liste gibt es dort nicht mehr: Änderung verwerfen
      const idx = node.findIndex((x) => hasId(x) && String(x.id) === seg.i);
      if (idx < 0) { if (!op.d && !rest.length) node.push(clone(op.v)); return node; }
      const nv = applyOne(node[idx], rest, op);
      if (nv === undefined) node.splice(idx, 1); else node[idx] = nv;
      return node;
    }
    if (!isObj(node)) return node; // anderswo gelöscht oder umgebaut: anderer Stand gewinnt
    if (rest.length && !(seg in node)) return node; // übergeordneter Eintrag wurde anderswo gelöscht
    const nv = applyOne(node[seg], rest, op);
    if (nv === undefined) delete node[seg]; else node[seg] = nv;
    return node;
  }
  function apply(target, ops) {
    let root = clone(target);
    for (const op of ops) root = applyOne(root, op.p, op);
    return root;
  }
  // Eigene Änderungen (base -> local) auf den Stand eines anderen (remote) aufspielen
  const merge3 = (base, local, remote) => apply(remote, diff(base, local));
  // Zeitstempel allein ist keine echte Änderung
  const realOps = (ops) => ops.filter((o) => !(o.p.length === 1 && o.p[0] === "updatedAt"));

  // ---------- Wege zum Server ----------
  const b64enc = (text) => { const b = new TextEncoder().encode(text); let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
  const b64dec = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), (c) => c.charCodeAt(0)));
  const getToken = () => { try { return localStorage.getItem(TOKEN_KEY) || ""; } catch { return ""; } };

  // Direkt mit eigenem Schlüssel (iPhone oder Browser ohne Erweiterung)
  const direct = {
    name: "token",
    label: "mit deinem GitHub-Schlüssel",
    async get(file) {
      const res = await fetch(`${API}${file}?ref=${BRANCH}&t=${Date.now()}`, { cache: "no-store", headers: { Authorization: `Bearer ${getToken()}`, Accept: "application/vnd.github+json" } });
      if (res.status === 404) return { data: null, sha: null };
      if (!res.ok) throw new Error(res.status === 401 ? "Schlüssel ungültig oder abgelaufen" : `GitHub antwortet mit ${res.status}`);
      const j = await res.json();
      return { data: JSON.parse(b64dec(j.content || "")), sha: j.sha };
    },
    async put(file, data, sha, message) {
      const body = { message, branch: BRANCH, content: b64enc(JSON.stringify(data)) };
      if (sha) body.sha = sha;
      const res = await fetch(`${API}${file}`, { method: "PUT", headers: { Authorization: `Bearer ${getToken()}`, Accept: "application/vnd.github+json", "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (res.ok) return { ok: true };
      if (res.status === 409 || res.status === 422) return { ok: false, conflict: true };
      return { ok: false, error: res.status === 401 || res.status === 403 ? "Schlüssel ohne Schreibrecht (Contents: Read and write nötig)" : `GitHub antwortet mit ${res.status}` };
    },
  };

  // Im Tom-Hub: Anmeldung und Speicher kommen vom Hub. Nur für Tom, andere bekommen 403 und speichern auf dem Gerät.
  const inHub = () => window.HubSpeicher?.app === "warframe";
  const HUB_KEY = "wfh.hub.v1";
  async function hubRuf(was, body) {
    let res;
    try { res = await fetch(`/api/warframe/${was}`, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); } catch { throw new Error("Gerade offline, wird später gespeichert"); }
    if (res.type === "opaqueredirect") throw new Error("Anmeldung abgelaufen. Öffne den Hub neu");
    return res;
  }
  const hub = {
    name: "hub",
    label: "über den Tom-Hub",
    async get(file) {
      const res = await hubRuf(file, {});
      if (!res.ok) throw new Error(`Der Hub antwortet mit ${res.status}`);
      return res.json();
    },
    async put(file, data, sha) {
      const res = await hubRuf(file, { data, sha });
      return res.ok ? { ok: true } : { ok: false, conflict: res.status === 409, error: res.status === 413 ? "Daten zu groß" : `Der Hub antwortet mit ${res.status}` };
    },
  };
  let hubDarf = null;
  async function hubOk() {
    if (!inHub()) return false;
    if (hubDarf !== null) return hubDarf;
    try {
      const res = await hubRuf("darf", {});
      if (res.ok || res.status === 403) { hubDarf = res.ok; try { localStorage.setItem(HUB_KEY, res.ok ? "1" : "0"); } catch {} return hubDarf; }
    } catch {}
    // Ohne Netz gilt die letzte Auskunft, damit nichts am Hub vorbei gespeichert wird
    try { return localStorage.getItem(HUB_KEY) === "1"; } catch { return false; }
  }

  // Nachricht an PC-Programm/Erweiterung mit Antwort
  function ask(msg, replyType, ms = 20000) {
    const requestId = String(Math.random());
    return new Promise((resolve) => {
      const onMsg = (e) => {
        const d = e.data;
        if (e.source !== window || d?.source !== "wfh-ext" || d.type !== replyType || d.requestId !== requestId) return;
        window.removeEventListener("message", onMsg);
        clearTimeout(t);
        resolve(d);
      };
      const t = setTimeout(() => { window.removeEventListener("message", onMsg); resolve({ ok: false, error: "PC-Programm antwortet nicht" }); }, ms);
      window.addEventListener("message", onMsg);
      window.postMessage({ source: "wfh-page", requestId, ...msg }, location.origin);
    });
  }
  const pcCaps = () => (document.documentElement.dataset.wfhCaps || "").split(",").includes("data");

  // PC-Programm ab 0.6.0: liest und schreibt mit SHA, Token bleibt im PC-Programm
  const pc = {
    name: "pc",
    label: "über das PC-Programm",
    async get(file) {
      const r = await ask({ type: "getData", file }, "data");
      if (!r.ok) throw new Error(r.error || "Lesen fehlgeschlagen");
      return { data: r.text ? JSON.parse(r.text) : null, sha: r.sha || null };
    },
    async put(file, data, sha) {
      const r = await ask({ type: "putData", file, text: JSON.stringify(data), sha }, "put");
      return r.ok ? { ok: true } : { ok: false, conflict: !!r.conflict, error: r.error };
    },
  };

  // Alte Erweiterung / altes PC-Programm: kein SHA, also frisch lesen, zusammenführen, ganze Datei speichern
  let legacyHooks = null;
  const legacy = {
    name: "legacy",
    label: "über die Erweiterung",
    async get(file) {
      const res = await fetch(`${RAW}${file}?t=${Date.now()}`, { cache: "no-store" });
      if (res.status === 404) return { data: null, sha: null };
      if (!res.ok) throw new Error(`GitHub antwortet mit ${res.status}`);
      return { data: await res.json(), sha: null };
    },
    async put(file, data) {
      const r = await legacyHooks.save(file, data);
      return r.ok ? { ok: true } : { ok: false, error: r.error };
    },
  };

  async function transport() {
    if (await hubOk()) return hub;
    if (pcCaps()) return pc;
    if (getToken()) return direct;
    if (legacyHooks && (await legacyHooks.available())) return legacy;
    return null;
  }

  // ---------- Ein Dokument (eine Datei auf dem Branch data) ----------
  const docs = {};
  function createDoc({ file, key, valid, message }) {
    const BASE_KEY = key + ".base";
    const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
    const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
    let base = read(BASE_KEY);
    let busy = false, again = false;
    const doc = {
      file,
      status: "",
      lastOk: null,
      // Lädt den Serverstand und spielt ungespeicherte eigene Änderungen darauf. Liefert {data, pending}.
      async load() {
        const local = read(key);
        let remote = null, t = null;
        try {
          t = await transport();
          if (t && t !== legacy) remote = (await t.get(file)).data;
        } catch {}
        // Der Branch data hinkt dem Hub hinterher und darf dort nie Grundlage werden
        if (!remote && t !== hub) {
          try { const res = await fetch(`${RAW}${file}?t=${Date.now()}`, { cache: "no-store" }); if (res.ok) remote = await res.json(); } catch {}
        }
        // Basis und Rückgabe nie dasselbe Objekt: sonst ändern Klicks in der App heimlich die Basis mit
        const out = (data, pending) => ({ data: clone(data), pending });
        if (!valid(remote)) return out(valid(local) ? local : null, valid(local) && !!base && realOps(diff(base, local)).length > 0);
        if (!valid(local)) { base = remote; write(BASE_KEY, base); write(key, remote); return out(remote, false); }
        if (!valid(base)) {
          // Umstieg vom alten Speicher: ohne Basis gilt der neuere Stand, vom älteren wird nichts gelöscht
          base = remote; write(BASE_KEY, base);
          if ((local.updatedAt || "") <= (remote.updatedAt || "")) { write(key, remote); return out(remote, false); }
          const ops = realOps(diff(remote, local)).filter((o) => !o.d);
          const merged = apply(remote, ops);
          write(key, merged);
          return out(merged, ops.length > 0);
        }
        const ops = realOps(diff(base, local));
        const merged = apply(remote, ops);
        if (ops.length) merged.updatedAt = local.updatedAt;
        base = remote; write(BASE_KEY, base); write(key, merged);
        return out(merged, ops.length > 0);
      },
      remember(data) { write(key, data); },
      pending(current) { return realOps(diff(base || {}, current)).length > 0; },
      // Speichert die eigenen Änderungen. get() liefert den aktuellen Stand, set(neu) übernimmt den zusammengeführten.
      async sync(get, set) {
        if (busy) { again = true; return { ok: true, queued: true }; }
        const t = await transport();
        if (!t) { doc.status = "local"; return { ok: false, local: true }; }
        busy = true;
        try {
          const snap = clone(get());
          const ops = diff(base || {}, snap);
          if (!realOps(ops).length) { doc.status = "ok"; return { ok: true, nothing: true }; }
          for (let attempt = 0; attempt < 4; attempt++) {
            const cur = await t.get(file);
            const merged = apply(valid(cur.data) ? cur.data : {}, ops);
            merged.updatedAt = new Date().toISOString();
            const r = await t.put(file, merged, cur.sha, message);
            if (r.ok) {
              base = clone(merged); write(BASE_KEY, base);
              // Was während des Speicherns geändert wurde, wieder obendrauf
              const live = apply(merged, diff(snap, get()));
              write(key, live);
              set(live);
              if (!same(live, merged)) again = true;
              doc.status = "ok"; doc.lastOk = new Date().toISOString(); doc.via = t.label;
              return { ok: true, via: t.label };
            }
            if (!r.conflict) { doc.status = "error"; doc.error = r.error; return { ok: false, error: r.error }; }
            await new Promise((res) => setTimeout(res, 600 * (attempt + 1)));
          }
          doc.status = "error"; doc.error = "Datei wurde ständig gleichzeitig geändert";
          return { ok: false, error: doc.error };
        } catch (e) {
          doc.status = "error"; doc.error = String(e.message || e);
          return { ok: false, error: doc.error };
        } finally {
          busy = false;
          if (again) { again = false; setTimeout(() => doc.sync(get, set), 300); }
        }
      },
    };
    docs[file] = doc;
    return doc;
  }

  // ---------- Einrichtung (Seite #/speichern) ----------
  async function testToken(token) {
    const res = await fetch(`https://api.github.com/repos/${REPO}`, { cache: "no-store", headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" } });
    if (res.status === 401) return { ok: false, error: "Schlüssel ungültig oder abgelaufen." };
    if (!res.ok) return { ok: false, error: `Kein Zugriff auf ${REPO} (GitHub antwortet mit ${res.status}).` };
    const j = await res.json();
    if (j.permissions && !j.permissions.push) return { ok: false, error: "Der Schlüssel darf nur lesen. Bitte \"Contents: Read and write\" erlauben." };
    return { ok: true };
  }
  function setToken(token) {
    try { if (token) localStorage.setItem(TOKEN_KEY, token.trim()); else localStorage.removeItem(TOKEN_KEY); } catch {}
  }

  window.WFHStore = {
    diff, apply, merge3, createDoc, transport, docs,
    init(hooks) { legacyHooks = hooks; },
    hasToken: () => !!getToken(),
    inHub,
    pcReady: pcCaps,
    testToken, setToken,
  };
})();
