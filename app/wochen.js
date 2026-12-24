// Feste Rotationen, die sich allein aus dem Datum ergeben (Quelle je Zeile: Startpunkte aus wiki.warframe.com, Dez 2026).
// Läuft im Browser (window.WFHWochen) und in Node (tests/wochen.test.js).
(function (root, make) {
  if (typeof module === "object" && module.exports) module.exports = make();
  else root.WFHWochen = make();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const DAY = 86400000, WEEK = 7 * DAY;
  const GENESIS = [ // Wochen A bis I
    ["Braton", "Lato", "Skana", "Paris", "Kunai"], ["Boar", "Gammacor", "Angstrum", "Gorgon", "Anku"],
    ["Bo", "Latron", "Furis", "Furax", "Strun"], ["Lex", "Magistar", "Boltor", "Bronco", "Ceramic Dagger"],
    ["Torid", "Dual Toxocyst", "Dual Ichor", "Miter", "Atomos"], ["Ack & Brunt", "Soma", "Vasto", "Nami Solo", "Burston"],
    ["Zylok", "Sibear", "Dread", "Despair", "Hate"], ["Dera", "Sybaris", "Cestra", "Sicarus", "Okina"],
    ["Vectis", "Stug", "Ballistica", "Destreza", "Obex"],
  ];
  const CIRCUIT = [["Excalibur", "Trinity", "Ember"], ["Loki", "Mag", "Rhino"], ["Ash", "Frost", "Nyx"], ["Saryn", "Vauban", "Nova"],
    ["Nekros", "Valkyr", "Oberon"], ["Hydroid", "Mirage", "Limbo"], ["Mesa", "Chroma", "Atlas"], ["Ivara", "Inaros", "Titania"],
    ["Nidus", "Octavia", "Harrow"], ["Gara", "Khora", "Revenant"], ["Garuda", "Baruuk", "Hildryn"]];
  const CODA = { A: ["Coda Hema", "Coda Sporothrix", "Coda Catabolyst", "Coda Pox", "Dual Coda Torxica", "Coda Mire", "Coda Motovore"],
    B: ["Coda Bassocyst", "Coda Bubonico", "Coda Synapse", "Coda Tysis", "Coda Caustacyst", "Coda Hirudo", "Coda Pathocyst"] };
  const TESHIN = [["Umbra Forma", 150], ["50.000 Kuva", 55], ["Kitgun-Riven-Mod", 75], ["3 Forma", 75], ["Zaw-Riven-Mod", 75], ["30.000 Endo", 150], ["Gewehr-Riven-Mod", 75], ["Schrotflinten-Riven-Mod", 75]];
  const ARCHON = [["Archon Amar", "Mars", "Purpurne"], ["Archon Nira", "Jupiter", "Safrangelbe"], ["Archon Boreal", "Erde", "Azurne"]];

  // Abschnitt der Länge len seit start: Nummer im Ring (0..n-1), Beginn und Ende
  function slot(now, start, len, n) {
    const k = Math.floor((now - start) / len);
    return { i: ((k % n) + n) % n, from: start + k * len, to: start + (k + 1) * len };
  }
  // Montag 00:00 UTC der laufenden Woche und der nächsten
  function week(now = Date.now()) { const s = slot(now, Date.UTC(2023, 3, 24), WEEK, 1); return { from: s.from, to: s.to }; }
  function genesis(now = Date.now()) {
    const s = slot(now, Date.UTC(2026, 3, 27), WEEK, 9);
    return { ...s, letter: "ABCDEFGHI"[s.i], weapons: GENESIS[s.i] };
  }
  // Alle neun Wochen ab der laufenden, mit Startdatum
  function genesisPlan(now = Date.now()) { const g = genesis(now); return GENESIS.map((_, k) => genesis(g.from + k * WEEK)); }
  function circuit(now = Date.now()) { const s = slot(now, Date.UTC(2023, 4, 1), WEEK, 11); return { ...s, frames: CIRCUIT[s.i] }; }
  function coda(now = Date.now()) {
    const s = slot(now, Date.UTC(2025, 2, 18), 4 * DAY, 2), batch = "AB"[s.i];
    return { ...s, batch, weapons: CODA[batch], next: CODA[batch === "A" ? "B" : "A"] };
  }
  function teshin(now = Date.now()) {
    const s = slot(now, Date.UTC(2020, 10, 16), WEEK, 8), [n, cost] = TESHIN[s.i], [n2, cost2] = TESHIN[(s.i + 1) % 8];
    return { ...s, n, cost, next: { n: n2, cost: cost2 } };
  }
  function teshinPlan(now = Date.now()) { const t = teshin(now); return TESHIN.map((_, k) => teshin(t.from + k * WEEK)); }
  function archon(now = Date.now()) { const s = slot(now, Date.UTC(2022, 9, 10), WEEK, 3), [n, planet, shard] = ARCHON[s.i]; return { ...s, n, planet, shard }; }

  return { week, genesis, genesisPlan, circuit, coda, teshin, teshinPlan, archon, GENESIS, CODA };
});
