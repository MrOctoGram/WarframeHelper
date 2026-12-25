// Wann gibt es welche Belohnungs-Rotation? Eine Quelle für Missions-Seite, PC-Zentrale und Relikt-Seite.
// Stand Dezember 2026, geprüft am Wiki "Mission Rewards" und am Spiel (Verteidigung: alle 3 Wellen).
window.WFHRot = (() => {
  "use strict";
  const aabc = (step, unit) => `Belohnung alle ${step} ${unit}: ${step} = A, ${2 * step} = A, ${3 * step} = B, ${4 * step} = C, dann von vorn`;
  const round = (unit) => `Belohnung je ${unit}: A, A, B, C, dann von vorn`;
  const INFO = {
    MT_DEFENSE: aabc(3, "Wellen"), MT_SURVIVAL: aabc(5, "Minuten"), MT_EXCAVATE: round("Bohrer (100 Kryotik)"),
    MT_TERRITORY: round("Runde"), MT_ALCHEMY: round("Runde"), MT_PURIFY: round("Runde"), MT_EVACUATION: aabc(2, "gerettete Trupps"),
    MT_ARTIFACT: "Je Runde, abhängig von den verteidigten Leitern. Mit allen 4 Leitern: Runde 1 und 2 = B, ab Runde 3 = C",
    MT_CORRUPTION: aabc(3, "versiegelte Risse"), MT_VOID_CASCADE: aabc(4, "gereinigte Exolizer"), MT_ARMAGEDDON: aabc(3, "Wellen"),
    MT_ENDLESS_EXTERMINATION: aabc(2, "Zonen"),
    MT_INTEL: "Je geknacktem Tresor eine Stufe mehr: 1 = A, 2 = B, 3 = C", MT_RACE: "Je zerstörtem Transporter eine Stufe mehr: 1 = A, 2 = B, 3 = C",
    MT_RESCUE: "A = Geisel gerettet, B = unbemerkt gerettet oder alle Wächter besiegt, C = beides",
    MT_MOBILE_DEFENSE: "Eine Belohnung am Ende",
  };
  const info = (n) => (/Gespiegelte/.test(n.tn || "") ? aabc(2, "Wellen") : INFO[n.t]) || "";
  // Welche Rotation kommt als Nächstes? m = laufende Mission vom PC-Programm, n = Knoten. 0 = A, 1 = B, 2 = C, null = unbekannt
  function next(m, n = {}) {
    const t = n.t || m.typeId, aabcAt = (done) => [0, 0, 1, 2][done % 4];
    if (t === "MT_DEFENSE") {
      if (m.wave) return aabcAt(Math.floor((m.wave - 1) / (/Gespiegelte/.test(n.tn || "") ? 2 : 3)));
      return m.tier ? aabcAt(m.relicRuns || 0) : null; // Wellen kennt nur der Host, im Riss zählen die geöffneten Relikte
    }
    if (t === "MT_SURVIVAL" && m.elapsed != null) return aabcAt(Math.floor(m.elapsed / 300));
    return null;
  }
  // Name der k-ten Belohnungstabelle eines Knotens (Verstecke haben eigene Rotationen: 1., 2., 3. gefundenes Versteck)
  const deckName = (n, k) => ({ Caches: "Versteckte Caches (1., 2., 3. gefundenes Versteck)", Extra: "Zusätzliche Belohnung" }[n.dn?.[k]] || (n.d.length > 1 ? "Missions-Belohnung" : ""));
  // Chance je Veredelung im Relikt (gleich für alle Lith/Meso/Neo/Axi-Relikte)
  const REFINE = [
    { n: "Intakt", cost: 0, Common: 25.33, Uncommon: 11, Rare: 2 }, { n: "Außergewöhnlich", cost: 25, Common: 23.33, Uncommon: 13, Rare: 4 },
    { n: "Makellos", cost: 50, Common: 20, Uncommon: 17, Rare: 6 }, { n: "Strahlend", cost: 100, Common: 16.67, Uncommon: 20, Rare: 10 },
  ];
  return { info, next, deckName, REFINE };
})();
