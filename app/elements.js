// WarframeHelper: Element-Symbole (Schadensarten) wie im Spiel vor dem Wort.
// Eigene, vereinfachte Nachbauten (keine Originalgrafiken), Farben angelehnt an die Spiel-Farben.
// Begriffe wie im deutschen Client (Upgrades-Texte: Einschlag, Durchschlag, Schnitt, Hitze, Kälte, Elektrizität,
// Gift, Explosion, Korrosion, Gas, Magnetismus, Strahlung, Virus) plus Void und Tau.
window.WFElem = (() => {
  "use strict";
  // key: [Farbe, SVG-Inhalt (viewBox 0 0 24 24)]
  const ICON = {
    heat: ["#ff8a3d", `<path d="M12.3 1.8c.6 3.6 4.9 5.5 4.9 11a5.2 5.2 0 0 1-10.4.2c0-2.6 1.4-4.3 2.6-5.3-.2 2.3.7 3.6 1.9 3.9-.6-3.4.1-6.9 1-9.8z"/><path d="M12 22c-2.3 0-3.7-1.6-3.7-3.5 0-1.7 1.1-2.8 2-3.5 0 1.3.6 2 1.4 2.2-.3-1.7.3-3.2.9-4.2.6 2.2 3 3 3 5.6 0 1.9-1.4 3.4-3.6 3.4z" opacity=".55"/>`],
    cold: ["#8fd6ff", `<g fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7"/><path d="m9 3.6 3 2.4 3-2.4M9 20.4l3-2.4 3 2.4M3.6 10.2l3.6-1.3-.6-3.8M20.4 13.8l-3.6 1.3.6 3.8M3.6 13.8l3.6 1.3-.6 3.8M20.4 10.2l-3.6-1.3.6-3.8"/></g>`],
    elec: ["#c792ff", `<path d="M14.2 1.5 4.5 13.6h6.1l-1.9 8.9 10.8-13h-6.4z"/>`],
    toxin: ["#7be35b", `<path d="M12 1.8S5.2 9.4 5.2 14.6a6.8 6.8 0 0 0 13.6 0C18.8 9.4 12 1.8 12 1.8z"/><path d="M9.4 13.2a1.3 1.3 0 1 0 0 .1zm5.2 0a1.3 1.3 0 1 0 0 .1zM10 17.6h4" fill="#0b111c" stroke="#0b111c" stroke-width="1.4" stroke-linecap="round"/>`],
    blast: ["#ffb54a", `<path d="m12 1.5 2.1 5.6 5.4-2.7-2.6 5.4 5.6 2.2-5.6 2.1 2.6 5.5-5.4-2.7L12 22.5l-2.1-5.6-5.4 2.7 2.6-5.5-5.6-2.1 5.6-2.2-2.6-5.4 5.4 2.7z"/><circle cx="12" cy="12" r="3" fill="#0b111c" opacity=".55"/>`],
    corrosive: ["#d4e04a", `<path d="M12 3.2a8.8 8.8 0 1 0 .1 0zm0 3.2a5.6 5.6 0 1 1-.1 0z"/><path d="M7.2 14.5c0 2.2-1 3.6-1 5 0 .9.6 1.5 1.3 1.5s1.3-.6 1.3-1.5c0-1.4-1.6-2.8-1.6-5zm9.6 0c0 2.2-1 3.6-1 5 0 .9.6 1.5 1.3 1.5s1.3-.6 1.3-1.5c0-1.4-1.6-2.8-1.6-5z"/><circle cx="12" cy="12" r="2.2"/>`],
    gas: ["#4fd8b0", `<path d="M7.5 19.5a4.6 4.6 0 0 1-.6-9.2A6 6 0 0 1 18.4 9a4.3 4.3 0 0 1-.3 8.6"/><path d="M6.5 21.5h11" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M9.3 14.6c1.4-1.8 4-1.8 5.4 0" fill="none" stroke="#0b111c" stroke-width="1.6" stroke-linecap="round"/>`],
    magnetic: ["#6aa8ff", `<path d="M5 3h4.6v8.6a2.4 2.4 0 0 0 4.8 0V3H19v8.8a7 7 0 0 1-14 0z"/><path d="M5 3h4.6v3H5zm9.4 0H19v3h-4.6z" fill="#0b111c" opacity=".45"/>`],
    radiation: ["#ffe14a", `<circle cx="12" cy="12" r="2.3"/><path d="M12 9.2 8 2.4a10.5 10.5 0 0 0-5.6 9.9h7a2.8 2.8 0 0 1 2.6-3.1zm0 0 4-6.8a10.5 10.5 0 0 1 5.6 9.9h-7A2.8 2.8 0 0 0 12 9.2zm-2.4 4.4L6 19.9a10.5 10.5 0 0 0 12 0l-3.6-6.3a2.8 2.8 0 0 1-4.8 0z"/>`],
    viral: ["#ef6fa5", `<circle cx="12" cy="12" r="5.2"/><g stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 6.8V3M12 17.2V21M6.8 12H3M17.2 12H21M8.3 8.3 5.6 5.6M15.7 15.7l2.7 2.7M15.7 8.3l2.7-2.7M8.3 15.7l-2.7 2.7"/></g><g><circle cx="12" cy="2.6" r="1.4"/><circle cx="12" cy="21.4" r="1.4"/><circle cx="2.6" cy="12" r="1.4"/><circle cx="21.4" cy="12" r="1.4"/></g><circle cx="10.4" cy="10.6" r="1.3" fill="#0b111c"/><circle cx="13.8" cy="13.4" r="1" fill="#0b111c"/>`],
    impact: ["#cfd7e1", `<path d="M3 4.5h11.5v6H3z"/><path d="M14.5 6h2.2l4.8-2.4v8.8L16.7 10h-2.2z"/><path d="M7.4 10.5h2.8V21H7.4z"/>`],
    puncture: ["#cfd7e1", `<path d="M12 1.5 15.6 9h-2v13.5h-3.2V9h-2z"/><path d="M5 12.5h3.6M15.4 12.5H19M5.6 16.5h3M15.4 16.5h3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>`],
    slash: ["#cfd7e1", `<path d="M20.8 2.2C16.6 9.5 10 16 2.2 20.6l1.4 1.2C12 18.4 18.7 11.7 21.8 3z"/><path d="M15.2 2.6c-3.3 4.9-7.6 8.8-12.6 11.4l.9 1.2c5.4-2.2 9.8-6 12.8-11.6z" opacity=".6"/>`],
    void: ["#f2ecd0", `<path d="M12 2.2a9.8 9.8 0 1 0 .1 0zm0 2.6a7.2 7.2 0 1 1-.1 0z"/><circle cx="12" cy="12" r="3.2"/>`],
    tau: ["#a8c8ff", `<path d="M12 2 21.5 19.5h-19zm0 5.2-5.4 9.9h10.8z"/><circle cx="12" cy="13.8" r="1.8"/>`],
  };
  const NAME = { heat: "Hitze", cold: "Kälte", elec: "Elektrizität", toxin: "Gift", blast: "Explosion", corrosive: "Korrosion", gas: "Gas",
    magnetic: "Magnetismus", radiation: "Strahlung", viral: "Virus", impact: "Einschlag", puncture: "Durchschlag", slash: "Schnitt", void: "Void", tau: "Tau" };
  // Wortstamm -> Element (auch Englisch, falls ein Text unübersetzt bleibt)
  const WORDS = { Hitze: "heat", Kälte: "cold", Elektrizität: "elec", Gift: "toxin", Explosion: "blast", Korrosion: "corrosive", Gas: "gas",
    Magnetismus: "magnetic", Strahlung: "radiation", Virus: "viral", Viral: "viral", Einschlag: "impact", Schlag: "impact", Durchschlag: "puncture",
    Schnitt: "slash", Void: "void", Tau: "tau",
    Heat: "heat", Cold: "cold", Electricity: "elec", Toxin: "toxin", Blast: "blast", Corrosive: "corrosive", Magnetic: "magnetic", Radiation: "radiation",
    Impact: "impact", Puncture: "puncture", Slash: "slash" };
  // Wörter, die auch etwas anderes heißen können ("eine Explosion", "Void-Modus", "einen Schlag"):
  // nur mit Schadens-/Status-Endung oder direkt hinter einer Prozentzahl.
  const STRICT = new Set(["Explosion", "Schlag", "Void", "Tau", "Gas", "Blast", "Impact", "Heat", "Cold"]);
  const SUFFIX = "(?:s|-)?(?:schaden|Schaden|status|Status|statuseffekte?n?|Statuseffekte?n?|widerstand|Widerstand|stapel|Stapel|Damage| Damage| Schaden)";
  const RX = new RegExp(`(^|[^\\p{L}\\-])((?:\\d+(?:[.,]\\d+)?\\s?%\\s)?)(${Object.keys(WORDS).sort((a, b) => b.length - a.length).join("|")})(${SUFFIX})?(?![\\p{L}\\-])`, "gu");

  const icon = (key, cls = "elico") => {
    const k = ICON[key] ? key : WORDS[key];
    const d = ICON[k];
    return d ? `<svg class="${cls}" viewBox="0 0 24 24" fill="currentColor" style="color:${d[0]}" role="img" aria-label="${NAME[k]}">${d[1]}</svg>` : "";
  };
  // Bereits HTML-escapten Text mit Symbolen versehen (nur auf Text ohne Tags anwenden!)
  function decorate(html) {
    if (!html) return html;
    return html.replace(RX, (all, pre, pct, word, suf) => {
      if (STRICT.has(word) && !suf && !pct) return all;
      const key = WORDS[word];
      return `${pre}${pct}<span class="elw el-${key}">${icon(key)}${word}${suf || ""}</span>`;
    });
  }
  // Element-Chip, z. B. für Fraktions-Schwächen
  const chip = (word) => { const k = WORDS[word]; return k ? `<span class="el el-${k}">${icon(k)}${word}</span>` : `<span class="el">${word}</span>`; };
  return { icon, decorate, chip, NAME, WORDS };
})();
