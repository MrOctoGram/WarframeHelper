// WarframeHelper: Riven-Hilfe.
// Für jede Waffe: perfekter Roll, sinnvolle Alternativen, harmlose Mali, Spleiß-Kombinationen, Wertebereiche.
// Dazu "Riven einordnen" (Werte eingeben -> Note, was sperren/spleißen) und "Meine Rivens".
// Daten: data/rivens.json (scripts/build_rivens.py, offizieller Public Export). Formel und Regeln: Wiki "Riven Mods", Stand Dez 2026.
// Die Gewichtung, was für welche Waffe gut ist, ist Claudes Einschätzung (kein offizieller Wert).
// Gespeichert in owned-parts.json unter "rivens" (localStorage + Erweiterung/PC-Programm, Branch "data").
window.WFHRiven = (() => {
  "use strict";
  let A = null;
  const S = () => A.state;
  const esc = (s) => A.escapeHtml(s ?? "");

  // Formel: Wert = Grundwert × 10 × (Rang+1) × Disposition × L × W   (W = Zufall 0,9 … 1,1)
  const RANK_MAX = 8;
  const COMBOS = {
    "2": { n: 2, curse: false, L: 0.99, label: "2 Boni" },
    "2+1": { n: 2, curse: true, L: 1.2375, Lc: -0.495, label: "2 Boni + 1 Malus" },
    "3": { n: 3, curse: false, L: 0.75, label: "3 Boni" },
    "3+1": { n: 3, curse: true, L: 0.9375, Lc: -0.75, label: "3 Boni + 1 Malus" },
  };
  const FAVS = ["Ignis Wraith", "Amprex"]; // Toms Lieblingswaffen
  const ELEM = new Set(["WeaponFireDamageMod", "WeaponFreezeDamageMod", "WeaponElectricityDamageMod", "WeaponToxinDamageMod"]);
  const SUFFIX = { WeaponMeleeRangeIncMod: " m", WeaponPunctureDepthMod: " m", WeaponMeleeParryAngleMod: "°" };

  let data = null, loading = false, failed = "";
  function load() {
    if (data || loading) return;
    loading = true;
    fetch(`data/rivens.json?v=${window.WFH_V}`).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((d) => {
        data = d;
        data.byId = {}; data.byName = {};
        for (const w of d.weapons) { data.byId[w.id] = w; data.byName[w.de.toLowerCase()] = w; data.byName[w.en.toLowerCase()] = w; }
        for (const t of Object.values(d.types)) { t.byTag = {}; for (const s of t.stats) t.byTag[s.tag] = s; }
      })
      .catch((e) => { failed = "Riven-Daten konnten nicht geladen werden (" + e.message + ")."; })
      .finally(() => { loading = false; A.render(); });
  }

  // ---------- Rechnen ----------
  const isMelee = (w) => w.t === "melee" || w.t === "zaw";
  const modular = (w) => w.t === "kitgun" || w.t === "zaw";
  function profile(w) {
    const unknown = modular(w) || !w.cc;
    return {
      unknown,
      crit: unknown || w.cc >= 0.18 || (w.cc >= 0.12 && w.cd >= 2.4),
      highCrit: w.cc >= 0.5,
      status: unknown || w.sc >= 0.25,
    };
  }
  // Physische Schadensarten gibt es nur, wenn die Waffe mindestens 25 % davon hat (Wiki, mit Ausnahmen)
  // Projektilgeschwindigkeit gibt es bei Strahl- und Sofort-Treffer-Waffen nicht
  const physOk = (w, s) => (s.tag !== "WeaponProjectileSpeedMod" || modular(w) || (w.proj && !w.beam)) && (!s.phys || modular(w) || (w.phys?.[s.phys] || 0) >= 0.25);

  // Wie gut ist die Eigenschaft als Bonus (0–10) und wie sehr schadet sie als Malus (0–10)? Claudes Einschätzung.
  function rate(w, s) {
    const p = profile(w), t = s.tag, melee = isMelee(w);
    let good = 2, harm = 2, why = "";
    const share = s.phys ? w.phys?.[s.phys] || 0 : 0;
    if (/CritChance$|CritChanceMod$/.test(t) && !/Slide|Weakpoint/.test(t)) { good = p.crit ? (p.highCrit ? 7 : 10) : w.cc >= 0.1 ? 6 : 3; harm = p.crit ? 9 : 3; why = p.crit ? "Krit-Waffe" : "wenig Grund-Krit"; }
    else if (t === "WeaponCritDamageMod") { good = p.crit ? 9 : w.cc >= 0.1 ? 5 : 2; harm = p.crit ? 8 : 2; }
    else if (t === "WeaponFireIterationsMod") { good = 9; harm = 10; }
    else if (t === "WeaponDamageAmountMod" || t === "WeaponMeleeDamageMod") { good = melee ? 9 : 8; harm = 10; }
    else if (t === "WeaponStunChanceMod") { good = p.status ? 8 : 4; harm = p.status ? 7 : 2; }
    else if (t === "WeaponFireRateMod") { good = melee ? 6 : w.bow ? 7 : 6; harm = melee ? 6 : 7; }
    else if (ELEM.has(t)) { good = t === "WeaponToxinDamageMod" ? 6 : 5; harm = 0; why = "zusätzlicher Elementschaden"; }
    else if (s.faction) { good = s.spliced ? 4 : 3; harm = 2; why = "wirkt nur gegen diese Fraktion"; }
    else if (t === "WeaponProcTimeMod") { good = 2; harm = 1; }
    else if (t === "WeaponClipMaxMod") { good = 3; harm = w.beam ? 4 : 3; }
    else if (t === "WeaponReloadSpeedMod") { good = 3; harm = 2; }
    else if (t === "WeaponAmmoMaxMod") { good = 1; harm = w.beam || w.fr >= 10 ? 4 : 1; why = w.beam ? "Strahlwaffen verbrauchen viel Munition" : ""; }
    else if (t === "WeaponZoomFovMod") { good = w.sniper ? 2 : 0; harm = w.sniper ? 2 : 0; why = w.sniper ? "" : "ohne Zielfernrohr egal"; }
    else if (t === "WeaponProjectileSpeedMod") { good = w.proj && !w.beam ? 2 : 0; harm = w.beam ? 0 : w.proj ? 3 : 0; why = w.beam ? "Strahl: keine Projektile" : w.proj ? "Geschosse fliegen langsamer" : "Sofort-Treffer: egal"; }
    else if (t === "WeaponRecoilReductionMod") { good = 1; harm = w.beam ? 0 : 1; why = "nur Rückstoß"; }
    else if (t === "WeaponPunctureDepthMod") { good = w.aoe ? 2 : 3; harm = 0; }
    else if (s.phys) { good = share >= 0.5 ? (s.phys === "slash" ? 6 : 4) : share >= 0.25 ? 3 : 0; harm = share >= 0.5 ? 4 : share >= 0.25 ? 1 : 0; why = share < 0.25 ? "Waffe hat kaum " + s.de : ""; }
    // Nahkampf
    else if (t === "WeaponMeleeRangeIncMod") { good = 5; harm = 4; }
    else if (t === "WeaponMeleeComboInitialBonusMod") { good = 3; harm = 0; }
    else if (t === "ComboDurationMod") { good = 2; harm = 1; }
    else if (t === "WeaponMeleeComboEfficiencyMod") { good = 2; harm = 1; why = "nur für schwere Angriffe"; }
    else if (t === "WeaponMeleeComboBonusOnHitMod") { good = 3; harm = 0; }
    else if (t === "WeaponMeleeComboPointsOnHitMod") { good = 2; harm = 2; }
    else if (t === "SlideAttackCritChanceMod") { good = 3; harm = 0; why = "nur beim Rutschangriff"; }
    else if (t === "WeaponMeleeFinisherDamageMod") { good = 1; harm = 0; why = "nur Todesstöße"; }
    // nur durch Spleißen
    else if (t === "WeaponStatusDamage") { good = 6; harm = 5; }
    else if (/Viral|Corrosive/.test(t)) { good = 7; harm = 0; }
    else if (/Gas|Radiation|Blast|Magnetic/.test(t)) { good = 6; harm = 0; }
    else if (/Weakpoint/.test(t)) { good = 5; harm = 2; }
    else if (t === "WeaponAmmoEfficiency") { good = 2; harm = 2; why = "zählt zur 75-%-Obergrenze"; }
    else if (/HeavyAttackDamage/.test(t)) { good = 4; harm = 1; }
    else if (/HeavyAttackCharge|SlamDamage/.test(t)) { good = 3; harm = 1; }
    else if (/ParryAngle/.test(t)) { good = 1; harm = 0; }
    return { good, harm, why };
  }

  const fullVal = (s, L, W = 1, rank = RANK_MAX) => s.base * 10 * (rank + 1) * (data.disposition || 1.2) * L * W;
  function shown(s, v, curse) {
    // v: Betrag als Zahl (positiv), Rückgabe: Text wie im Spiel
    const recoil = s.tag === "WeaponRecoilReductionMod" || s.base < 0;
    const bad = curse ? !recoil : recoil;
    if (s.faction) return `×${fmtNum(curse ? 1 - v : 1 + v, 2)}`;
    const sign = bad ? "−" : "+";
    if (s.unit === "%") return `${sign}${fmtNum(v * 100, 1)} %`;
    if (s.unit === "s") return `${sign}${fmtNum(v, 1)} s`;
    return `${sign}${fmtNum(v, 1)}${SUFFIX[s.tag] || ""}`;
  }
  const fmtNum = (x, d) => x.toLocaleString("de-DE", { minimumFractionDigits: 0, maximumFractionDigits: d });
  function range(s, combo, curse) {
    const c = COMBOS[combo];
    const L = Math.abs(curse ? c.Lc : c.L);
    const lo = fullVal(s, L, 0.9), hi = fullVal(s, L, 1.1);
    return `${shown(s, Math.abs(lo), curse)} bis ${shown(s, Math.abs(hi), curse)}`.replace(/ bis [+−]/, " bis ");
  }
  const name = (s) => s.de || s.en;
  const statsOf = (w) => data.types[w.t].stats;

  // Bester Roll für eine Waffe: 3 Boni (höchstens ein Element, eine Fraktion) + harmlosester Malus
  function analyse(w) {
    const all = statsOf(w).filter((s) => physOk(w, s)).map((s) => ({ s, ...rate(w, s) }));
    const buffs = all.filter((x) => !x.s.spliced && x.s.buff).sort((a, b) => b.good - a.good);
    const pick = [];
    for (const x of buffs) {
      if (pick.length >= 3) break;
      if (ELEM.has(x.s.tag) && pick.some((y) => ELEM.has(y.s.tag))) continue;
      if (x.s.faction && pick.some((y) => y.s.faction)) continue;
      pick.push(x);
    }
    const curses = all.filter((x) => !x.s.spliced && x.s.curse).sort((a, b) => a.harm - b.harm || a.good - b.good);
    const alts = buffs.filter((x) => !pick.includes(x) && x.good >= 5).slice(0, 4);
    const avoid = curses.filter((x) => x.harm >= 6).sort((a, b) => b.harm - a.harm);
    const harmless = curses.filter((x) => x.harm <= 1);
    return { all, pick, curse: curses[0], curses, alts, avoid, harmless };
  }

  // ---------- Riven einordnen ----------
  function grade(w, rows, rank) {
    // rows: [{tag, v (Betrag wie im Spiel), curse}]
    const t = data.types[w.t];
    const buffs = rows.filter((r) => !r.curse && r.tag), curse = rows.find((r) => r.curse && r.tag);
    if (buffs.length < 2) return { err: "Trag mindestens 2 Boni ein (ein Riven hat 2 oder 3)." };
    const key = `${buffs.length}${curse ? "+1" : ""}`;
    const c = COMBOS[key];
    const per = [];
    let sum = 0;
    for (const r of [...buffs, ...(curse ? [curse] : [])]) {
      const s = t.byTag[r.tag];
      if (!s) continue;
      const L = Math.abs(r.curse ? c.Lc : c.L);
      const unitV = s.unit === "%" ? r.v / 100 : s.faction ? Math.abs(r.v - 1) : r.v;
      const expect = Math.abs(fullVal(s, L, 1, rank));
      const W = r.v ? Math.abs(unitV) / expect : null;
      const q = W == null ? null : Math.round(Math.max(0, Math.min(1, (W - 0.9) / 0.2)) * 100);
      const off = W != null && (W < 0.88 || W > 1.12);
      const rt = rate(w, s);
      if (!r.curse) sum += rt.good * c.L * (W && !off ? W : 1);
      else sum -= rt.harm * Math.abs(c.Lc) * (W && !off ? W : 1) * 0.6;
      per.push({ r, s, q, off, rt, W });
    }
    const a = analyse(w);
    const ideal = a.pick.reduce((x, y) => x + y.good, 0) * COMBOS["3+1"].L * 1.1;
    const score = Math.max(0, Math.round((sum / ideal) * 100));
    const g = score >= 85 ? ["Traumrolle", "Behalten und nicht mehr rollen.", "s"]
      : score >= 65 ? ["Sehr gut", "Kann so bleiben. Weiterrollen nur, wenn dir Kuva übrig ist.", "a"]
      : score >= 45 ? ["Brauchbar", "Taugt fürs Erste. Mit dem besten Bonus gesperrt weiterrollen lohnt sich.", "b"]
      : ["Schwach", "Weiterrollen. Die Eigenschaften passen nicht gut zu dieser Waffe.", "c"];
    // Tipps
    const tips = [];
    const best = per.filter((p) => !p.r.curse).sort((x, y) => y.rt.good - x.rt.good)[0];
    if (best && best.rt.good >= 8 && g[2] !== "s") tips.push(`<b>Sperren:</b> ${esc(name(best.s))} beim Weiterrollen sperren (Schloss im Kuva-Fenster). Jeder Wurf kostet dann das Doppelte, höchstens 7.000 Kuva statt 3.500.`);
    const have = new Set(buffs.map((b) => b.tag));
    for (const sp of t.splices) {
      if (have.has(sp.a) && have.has(sp.b)) {
        const rs = t.byTag[sp.r], ra = rate(w, rs), r1 = rate(w, t.byTag[sp.a]), r2 = rate(w, t.byTag[sp.b]);
        const worth = ra.good > Math.max(r1.good, r2.good) || (ra.good >= r1.good && ra.good >= r2.good && ELEM.has(sp.a));
        tips.push(`<b>Spleißen${worth ? " lohnt sich" : " möglich"}:</b> ${esc(name(t.byTag[sp.a]))} + ${esc(name(t.byTag[sp.b]))} → ${esc(name(rs))}. ${worth ? "Der neue Wert ist für diese Waffe stärker als die zwei einzelnen, und du bekommst eine neue Zufalls-Eigenschaft dazu." : "Lieber nicht: Die zwei einzelnen Werte sind für diese Waffe mehr wert."} Riven-Spleißer gibt es in „The Icebind“.`);
      }
    }
    if (curse) {
      const cp = per.find((p) => p.r.curse);
      if (cp && cp.rt.harm >= 6) tips.push(`<b>Teurer Malus:</b> ${esc(name(cp.s))} kostet dieser Waffe spürbar Schaden. Harmloser wären zum Beispiel ${a.harmless.slice(0, 3).map((x) => esc(name(x.s))).join(", ") || "—"}.`);
      else if (cp && cp.rt.harm <= 1) tips.push(`<b>Malus passt:</b> ${esc(name(cp.s))} stört bei dieser Waffe kaum und macht die Boni stärker.`);
    } else tips.push(`Ohne Malus sind die Boni schwächer. Mit einem harmlosen Malus (z. B. ${a.harmless.slice(0, 2).map((x) => esc(name(x.s))).join(" oder ") || "Zoom"}) wären sie 25 % stärker.`);
    return { score, g, per, tips, key };
  }

  // ---------- Seiten ----------
  const href = (w) => `#/riven/${encodeURIComponent(w.id)}`;
  const rivens = () => (S().parts.rivens ||= []);
  const weaponPick = () => `<div class="rvsearch"><input id="rv-weapon" list="rv-weapons" type="search" placeholder="Waffe suchen, z. B. Ignis Wraith" autocomplete="off">
      <datalist id="rv-weapons">${data.weapons.map((w) => `<option value="${esc(w.de)}">`).join("")}</datalist><button class="btn small" id="rv-go">Zeigen</button></div>`;

  function page(arg) {
    load();
    if (failed) return `<div class="empty">${esc(failed)}</div>`;
    if (!data) return `<div class="empty">Lade Riven-Daten …</div>`;
    if (arg) {
      const w = data.byId[arg];
      return w ? weaponPage(w) : `<div class="empty">Waffe nicht gefunden. <a href="#/riven">Zur Riven-Hilfe</a></div>`;
    }
    return overview();
  }

  function overview() {
    const favs = FAVS.map((n) => data.byName[n.toLowerCase()]).filter(Boolean);
    const mine = rivens();
    return `<header class="phead rvhead"><div class="rvicon" aria-hidden="true">${ICON}</div><div><h1>Riven-Hilfe</h1><div class="m">Perfekter Roll für jede Waffe, Riven einordnen, sperren und spleißen</div></div></header>
      ${weaponPick()}
      <div class="chips rvfav">${favs.map((w) => `<a class="chip" href="${href(w)}">${esc(w.de)}</a>`).join("")}</div>
      ${mine.length ? `<h2>Meine Rivens</h2><div class="rvlist">${mine.map((r, k) => myCard(r, k)).join("")}</div>` : ""}
      <h2>Was sich 2026 geändert hat</h2>
      <div class="note rvnews"><ul>
        <li><b>Disposition gibt es nicht mehr.</b> Seit dem Hotfix vom 22.10.2026 rollt jeder Riven so stark wie früher eine 4-Punkte-Waffe (Faktor 1,2). Alte Rivens wurden umgerechnet: Deine Ignis-Wraith-Rivens sind dadurch rund 85 % stärker geworden.</li>
        <li><b>Arsenal-Ausgleich abholen:</b> Wer sich bis 31.12.2026 einloggt, bekommt 1 Forma und 100.000 Kuva in den Posteingang.</li>
        <li><b>Sperren:</b> Beim Rollen kannst du eine Eigenschaft festhalten. Das kostet doppeltes Kuva (1.800 bis 7.000 je Wurf statt 900 bis 3.500).</li>
        <li><b>Spleißen</b> (seit Update 44.1, Spleißer aus „The Icebind“): zwei passende Eigenschaften werden zu einer stärkeren, z. B. Gift + Kälte → Virus. Dafür kommt eine zufällige Eigenschaft dazu.</li>
        <li><b>Munitionseffizienz</b> ist jetzt bei 75 % gedeckelt, auch auf Rivens.</li>
      </ul></div>
      <h2>Faustregeln für jede Waffe</h2>
      <div class="note"><ol>
        <li><b>3 Boni + 1 harmloser Malus</b> ist die stärkste Form. Ein Malus macht alle Boni größer (2 Boni: +25 %, 3 Boni: +25 %).</li>
        <li><b>Krit-Waffe</b> (ab ca. 18 % Krit-Chance): Krit-Chance, Krit-Schaden, Mehrfachschuss bzw. Schaden. <b>Status-Waffe</b>: Statuschance, Mehrfachschuss, ein Element (Gift).</li>
        <li><b>Harmlose Mali:</b> Zoom (ohne Zielfernrohr), Projektilgeschwindigkeit (bei Strahl- und Sofort-Treffer-Waffen), Rückstoß, eine physische Schadensart, die die Waffe kaum hat. Nahkampf: Todesstoß-Schaden, Rutsch-Krit.</li>
        <li><b>Finger weg</b> von Mali auf Schaden, Mehrfachschuss, Krit-Werten oder Feuerrate.</li>
        <li>Ein Riven-Wert schwankt um ±10 %. Die Seite zeigt dir, wie nah dein Wert am Maximum liegt.</li>
      </ol><div class="m">Welche Eigenschaft für welche Waffe wie viel taugt, ist meine Einschätzung. Werte und Formeln stammen aus dem offiziellen Spieldaten-Export und dem Warframe-Wiki.</div></div>`;
  }

  function weaponPage(w) {
    const t = data.types[w.t];
    const a = analyse(w);
    const p = profile(w);
    const item = A.byId()[w.id];
    if (!form || form.w !== w.id) form = { w: w.id, rank: RANK_MAX, rows: [{ tag: "", v: "" }, { tag: "", v: "" }, { tag: "", v: "" }, { tag: "", v: "", curse: true }] };
    const kind = modular(w) ? `${t.de}-Riven (gilt für alle ${t.de}s)` : `${t.de}-Riven`;
    const prof = modular(w) ? "Baukasten-Waffe: Werte hängen von den Teilen ab" : `Krit ${fmtNum(w.cc * 100, 0)} % · ×${fmtNum(w.cd, 1)} · Status ${fmtNum(w.sc * 100, 0)} %${w.beam ? " · Strahl" : ""}${w.aoe ? " · Flächenschaden" : ""}`;
    const style = modular(w) ? "" : p.crit && p.status ? "Krit und Status" : p.crit ? "Krit-Waffe" : p.status ? "Status-Waffe" : "Schaden pur";
    const line = (x, combo, curse) => `<div class="rvstat${curse ? " curse" : ""}"><div><b>${esc(name(x.s))}</b>${x.why ? `<span class="m"> · ${esc(x.why)}</span>` : ""}</div><div class="rvval">${range(x.s, combo, curse)}</div></div>`;
    const ideal = `<div class="rvideal"><div class="rvideal-h"><span>Perfekter Roll</span><small>3 Boni + 1 Malus</small></div>
        ${a.pick.map((x) => line(x, "3+1", false)).join("")}${a.curse ? line(a.curse, "3+1", true) : ""}
        <div class="m">Ohne Malus mit 2 Boni: ${a.pick.slice(0, 2).map((x) => `${esc(name(x.s))} ${range(x.s, "2", false)}`).join(" · ")}</div></div>`;
    const alts = a.alts.length ? `<div class="note"><b>Auch stark als Bonus:</b> ${a.alts.map((x) => esc(name(x.s))).join(", ")}.<div class="m">Ein Riven mit zwei der oberen drei und einem davon ist auch richtig gut.</div></div>` : "";
    const harmless = `<div class="pgrid rvcurses"><div class="pcol"><h2>Harmlose Mali</h2><ul class="rvul">${a.harmless.map((x) => `<li>${esc(name(x.s))}${x.why ? ` <span class="m">· ${esc(x.why)}</span>` : ""}</li>`).join("") || "<li>keine ganz harmlosen</li>"}</ul></div>
      <div class="pcol"><h2>Finger weg</h2><ul class="rvul bad">${a.avoid.map((x) => `<li>${esc(name(x.s))}</li>`).join("")}</ul></div></div>`;
    const spl = t.splices.map((sp) => ({ sp, r: rate(w, t.byTag[sp.r]) })).filter((x) => x.r.good >= 6).sort((x, y) => y.r.good - x.r.good);
    const splHtml = spl.length ? `<h2>Spleißen</h2><div class="m sub">Wenn dein Riven beide Eigenschaften hat, kannst du sie mit einem Riven-Spleißer zu einer stärkeren verbinden:</div>
      <ul class="rvul">${spl.map(({ sp }) => `<li>${esc(name(t.byTag[sp.a]))} + ${esc(name(t.byTag[sp.b]))} → <b>${esc(name(t.byTag[sp.r]))}</b></li>`).join("")}</ul>` : "";
    const table = `<details class="rvtable"${tableOpen ? " open" : ""}><summary>Alle Eigenschaften mit Wertebereich</summary>
      <div class="seg rvcombo">${Object.entries(COMBOS).map(([k, c]) => `<button data-rvcombo="${k}" class="${k === tableCombo ? "on" : ""}">${c.label}</button>`).join("")}</div>
      <table><thead><tr><th>Eigenschaft</th><th>Bonus</th>${COMBOS[tableCombo].curse ? "<th>als Malus</th>" : ""}</tr></thead><tbody>
      ${a.all.filter((x) => !x.s.spliced).map((x) => `<tr><td>${esc(name(x.s))}</td><td>${x.s.buff ? range(x.s, tableCombo, false) : "—"}</td>${COMBOS[tableCombo].curse ? `<td>${x.s.curse ? range(x.s, tableCombo, true) : "—"}</td>` : ""}</tr>`).join("")}
      </tbody></table><div class="m">Werte bei vollem Rang 8. Nur durch Spleißen: ${a.all.filter((x) => x.s.spliced).map((x) => esc(name(x.s))).join(", ")}.</div></details>`;
    const mine = rivens().map((r, k) => [r, k]).filter(([r]) => r.w === w.id);
    return `<header class="phead">${item ? A.imgHtml(item, "big") : `<div class="rvicon big" aria-hidden="true">${ICON}</div>`}<div><h1>Riven: ${esc(w.de)}</h1>
        <div class="m">${esc(kind)}${style ? ` · ${style}` : ""}</div><div class="m">${prof}</div></div></header>
      ${weaponPick()}
      <div class="pgrid"><div class="pcol">${ideal}${alts}${harmless}${splHtml}${table}</div>
      <div class="pcol"><h2>Riven einordnen</h2>${formHtml(w)}
        ${mine.length ? `<h2>Meine Rivens für ${esc(w.de)}</h2><div class="rvlist">${mine.map(([r, k]) => myCard(r, k)).join("")}</div>` : ""}
        <div class="m">${item ? `<a href="${A.itemHref(item.id)}">Zur Item-Seite</a> · ` : ""}<a href="#/riven">Alle Waffen</a></div></div></div>`;
  }

  let form = null, tableCombo = "3+1", tableOpen = false;
  function formHtml(w) {
    const t = data.types[w.t];
    const opts = (curse, sel) => `<option value="">${curse ? "kein Malus" : "– Bonus wählen –"}</option>` + t.stats.filter((s) => physOk(w, s) && (curse ? s.curse : s.buff))
      .map((s) => `<option value="${s.tag}"${s.tag === sel ? " selected" : ""}>${esc(name(s))}${s.spliced ? " (gespleißt)" : ""}</option>`).join("");
    return `<div class="rvform" id="rv-form">
      ${form.rows.map((r, k) => `<div class="rvrow${r.curse ? " curse" : ""}"><select data-rvtag="${k}" aria-label="${r.curse ? "Malus" : `Bonus ${k + 1}`}">${opts(r.curse, r.tag)}</select>
        <input data-rvval="${k}" inputmode="decimal" placeholder="${r.curse ? "z. B. 45,2" : "z. B. 140,5"}" value="${esc(r.v)}" aria-label="Wert"></div>`).join("")}
      <label class="rvrank">Rang <select id="rv-rank">${Array.from({ length: RANK_MAX + 1 }, (_, r) => `<option value="${r}"${r === form.rank ? " selected" : ""}>${r}${r === RANK_MAX ? " (max.)" : ""}</option>`).join("")}</select></label>
      <div class="m">Die Zahlen so eintippen, wie sie auf der Karte stehen (ohne +/−, Komma oder Punkt egal). Bei Fraktionsschaden den Faktor, z. B. 1,45.</div>
      <div id="rv-result">${resultHtml(w)}</div></div>`;
  }
  const num = (v) => { const x = parseFloat(String(v).replace(",", ".").replace(/[^\d.]/g, "")); return Number.isFinite(x) ? x : 0; };
  function resultHtml(w) {
    const rows = form.rows.filter((r) => r.tag).map((r) => ({ tag: r.tag, v: num(r.v), curse: !!r.curse }));
    if (!rows.length) return `<div class="m">Wähl die Eigenschaften deines Rivens, dann sag ich dir, wie gut er ist.</div>`;
    const res = grade(w, rows, form.rank);
    if (res.err) return `<div class="m">${esc(res.err)}</div>`;
    return `<div class="rvgrade g-${res.g[2]}"><div class="rvscore">${res.score}<small>/100</small></div><div><b>${res.g[0]}</b><div class="m">${res.g[1]}</div></div></div>
      <div class="rvper">${res.per.map((p) => `<div class="rvstat${p.r.curse ? " curse" : ""}"><div><b>${esc(name(p.s))}</b> <span class="m">${p.r.curse ? "Malus" : "Bonus"}${p.rt.why ? " · " + esc(p.rt.why) : ""}</span></div>
        <div class="rvq">${p.q == null ? `<span class="m">Wert fehlt · ${range(p.s, res.key, p.r.curse)}</span>` : p.off ? `<span class="bwarn">passt nicht zu ${range(p.s, res.key, p.r.curse)} (Rang ${form.rank}?)</span>`
          : `<span class="bar"><i style="width:${p.r.curse ? 100 - p.q : p.q}%"></i></span><span>${p.r.curse ? (p.q <= 30 ? "milder Malus" : p.q >= 70 ? "starker Malus" : "mittel") : `${p.q} % vom Höchstwert`}</span>`}</div></div>`).join("")}</div>
      ${res.tips.length ? `<ul class="rvtips">${res.tips.map((x) => `<li>${x}</li>`).join("")}</ul>` : ""}
      <div class="bactions"><button class="btn small" data-rvsave="1">Als meinen Riven speichern</button></div>`;
  }

  function myCard(r, k) {
    const w = data.byId[r.w];
    if (!w) return "";
    const rows = [...r.s.map(([tag, v]) => ({ tag, v, curse: false })), ...(r.c ? [{ tag: r.c[0], v: r.c[1], curse: true }] : [])];
    const res = grade(w, rows, r.r ?? RANK_MAX);
    const t = data.types[w.t];
    const txt = rows.map((x) => { const s = t.byTag[x.tag]; return s ? `<span class="${x.curse ? "rvneg" : ""}">${esc(name(s))} ${x.v ? fmtNum(x.v, 2) : ""}</span>` : ""; }).join(" · ");
    return `<div class="rvcard g-${res.g?.[2] || "c"}"><a href="${href(w)}"><b>${esc(w.de)}</b> <span class="rvbadge">${res.g ? `${res.g[0]} · ${res.score}` : "?"}</span><div class="m">${txt}</div></a>
      <button class="mini ghost" data-rvdel="${k}" aria-label="Riven löschen">✕</button></div>`;
  }

  // Abschnitt auf der Item-Seite einer Waffe
  function itemSection(i) {
    if (!/^(Primär|Sekundär|Nahkampf|Archwing|Modular)$/.test(i.group || "")) return "";
    load();
    if (!data) return "";
    const w = data.byId[i.id];
    if (!w) return "";
    const a = analyse(w);
    const n = rivens().filter((r) => r.w === w.id).length;
    return `<a class="ofbtn ghost rvlink" href="${href(w)}"><span>Riven-Hilfe: ${a.pick.map((x) => esc(name(x.s))).join(" / ")}${a.curse ? ` <small class="rvneg">− ${esc(name(a.curse.s))}</small>` : ""}${n ? ` <small>· ${n} eigene${n > 1 ? "" : "r"}</small>` : ""}</span><small>›</small></a>`;
  }

  // ---------- Bedienung ----------
  const curW = () => (S().page?.kind === "riven" && S().page.arg ? data?.byId[S().page.arg] : null);
  function refreshResult() { const w = curW(), el = document.getElementById("rv-result"); if (w && el) el.innerHTML = resultHtml(w); }
  function go() {
    const v = document.getElementById("rv-weapon")?.value.trim().toLowerCase();
    if (!v || !data) return;
    const w = data.byName[v] || data.weapons.find((x) => x.de.toLowerCase().startsWith(v) || x.en.toLowerCase().startsWith(v));
    if (w) location.hash = href(w); else toast("Waffe nicht gefunden");
  }
  function toast(msg) {
    let t = document.getElementById("b-toast");
    if (!t) { t = document.createElement("div"); t.id = "b-toast"; t.className = "btoast"; document.body.appendChild(t); }
    t.textContent = msg; t.classList.add("on");
    clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), 2200);
  }
  function save() { A.touchParts(); }
  function bind() {
    document.addEventListener("click", (e) => {
      const t = e.target;
      if (t.id === "rv-go") return go();
      const cb = t.closest("[data-rvcombo]"); if (cb) { tableCombo = cb.dataset.rvcombo; tableOpen = true; A.render(); return; }
      const del = t.closest("[data-rvdel]");
      if (del) { e.preventDefault(); const k = Number(del.dataset.rvdel); if (!confirm("Diesen Riven aus deiner Liste löschen?")) return; rivens().splice(k, 1); save(); return; }
      if (t.closest("[data-rvsave]")) {
        const w = curW(); if (!w) return;
        const s = form.rows.filter((r) => r.tag && !r.curse).map((r) => [r.tag, num(r.v)]);
        const c = form.rows.find((r) => r.tag && r.curse);
        rivens().push({ w: w.id, s, c: c ? [c.tag, num(c.v)] : null, r: form.rank, at: new Date().toISOString() });
        form = null; save(); toast("Riven gespeichert");
      }
    });
    document.addEventListener("change", (e) => {
      if (!form) return;
      const tg = e.target.dataset?.rvtag;
      if (tg != null) { form.rows[tg].tag = e.target.value; refreshResult(); }
      if (e.target.id === "rv-rank") { form.rank = Number(e.target.value); refreshResult(); }
      if (e.target.id === "rv-weapon" && data?.byName[e.target.value.trim().toLowerCase()]) go();
    });
    document.addEventListener("input", (e) => {
      const vv = e.target.dataset?.rvval;
      if (vv != null && form) { form.rows[vv].v = e.target.value; refreshResult(); }
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.id === "rv-weapon") go(); });
  }

  const ICON = `<svg viewBox="0 0 24 24"><path d="M12 2.5l6 4.5-2 12.5-4 2-4-2L6 7z"/><path d="M9.5 9.5c1.5-1 3.5-1 5 0M9 13.5c2 1.2 4 1.2 6 0"/></svg>`;
  function init(api) { A = api; bind(); }
  return { init, page, itemSection, load, _grade: (w, rows, rank) => grade(w, rows, rank), _analyse: (w) => analyse(w), _data: () => data, _setData: (d) => { data = d; } };
})();
