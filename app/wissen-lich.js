// Lich, Schwestern, Coda und Inkarnon (#/lich, #/lich/kuva …): Schritt für Schritt, dazu die Waffen, die noch fehlen.
(function () {
  "use strict";
  if (!window.WFHWissen) return;
  const W = window.WFHWochen;
  const TAGS = [["", "Überblick"], ["kuva", "Kuva Lich"], ["schwestern", "Schwestern"], ["coda", "Coda"], ["inkarnon", "Inkarnon"]];
  // Waffen einer Gruppe: „Kuva Bramma“, aber auch „Dual Coda Torxica“
  const groupOf = (items, word) => items.filter((i) => i.group !== "Begleiterwaffen" && new RegExp(`^(Dual )?${word} `).test(i.name));

  function page(api, arg) {
    const d = api.load("wissen-lich");
    if (!d) return `<div class="empty">Lade …</div>`;
    const B = window.WFHBausteine(api), { esc, fmt } = api;
    const items = api.state.items || [], names = B.byName();
    const cur = TAGS.some(([k]) => k === arg) ? arg || "" : "";
    const kuva = groupOf(items, "Kuva"), tenet = groupOf(items, "Tenet"), coda = groupOf(items, "Coda");
    const natur = d.inkarnon.natur.map(([n]) => names[n]).filter(Boolean);
    const S = { kuva: B.sums(kuva), schwestern: B.sums(tenet), coda: B.sums(coda), inkarnon: B.sums(natur) };
    const info = (k) => S[k] ? (S[k].miss ? `${S[k].miss} fehlen` : "alle da") : "";
    const nav = B.tabs("lich", TAGS.map(([k, n]) => [k, n, info(k)]), cur);

    // Höchste Railjack-Fertigkeit aus dem Profil, ohne Profil unbekannt
    const sk = api.state.profile?.skills;
    const skill = (need) => sk ? ["TACTICAL", "PILOTING", "GUNNERY", "ENGINEERING", "COMMAND"].some((k) => (sk[`LPS_${k}`] || 0) >= need) : null;

    // Welcher eigene Warframe gibt welches Element?
    function progenitor() {
      const have = (n) => [names[n], names[`${n} Prime`], names[`${n} Umbra`]].find((i) => i && B.owned(i));
      return `<h2>Welcher Warframe gibt welches Element?</h2><div class="m sub">Es zählt der Warframe, mit dem du Engerling oder Kandidatin erledigst. Verlinkt sind die, die du schon hast. Bei Coda-Waffen gilt das nicht.</div>
        <div class="wel">${Object.entries(d.progenitor).map(([el, frames]) => `<div>${api.rich(el)}<br>${frames.map((n) => { const i = have(n); return i ? `<a class="lk" href="${api.itemHref(i.id)}">${esc(n)}</a>` : `<span class="no">${esc(n)}</span>`; }).join(", ")}</div>`).join("")}</div>`;
    }

    const overview = () => {
      const all = B.sums([...kuva, ...tenet, ...coda]);
      const c = W.coda(), want = c.weapons.map((n) => names[n]).filter((i) => i && B.status(i).status === "missing");
      const card = (k, t, text) => `<a class="wcard" href="#/lich/${k}"><h3>${esc(t)}</h3><span class="big">${S[k].miss} von ${S[k].all} fehlen</span><span class="m">${S[k].open ? `+${fmt(S[k].open)} Mastery offen` : "alles gemeistert"}</span><span>${esc(text)}</span></a>`;
      return `${all.open ? `<div class="note">Hier liegen für dich noch <b>${fmt(all.open)} Mastery</b>: Von ${all.all} Lich-, Schwester- und Coda-Waffen fehlen dir ${all.miss}. Kaum etwas anderes bringt pro Waffe so viel.</div>` : ""}
        <h2>Womit anfangen?</h2>
        <div class="wcards">
          ${card("coda", "1. Technocyte Coda", "Der einfachste Einstieg: keine Requiem-Mods nötig, und du suchst dir die Waffe selbst aus.")}
          ${card("schwestern", "2. Schwestern von Parvos", "Fünf Waffen kannst du ohne Jagd kaufen, mit Holoschlüsseln aus Void-Stürmen.")}
          ${card("kuva", "3. Kuva Lich", "Der längste Weg, aber auch die größte Gruppe. Lohnt sich, sobald du alle Requiem-Mods hast.")}
          ${card("inkarnon", "Inkarnon-Waffen", "Natürliche Inkarnon bringen Mastery, Genesis-Adapter machen alte Waffen wieder stark.")}
        </div>
        ${want.length ? `<h2>Jetzt bei Eleanor</h2><div class="m sub">Das Angebot wechselt am ${B.date(c.to)}. Davon ${want.length === 1 ? "fehlt dir eine Waffe" : `fehlen dir ${want.length}`}:</div>${B.weapons(want)}` : ""}
        ${B.blocks(d.start)}${B.sources(["Adversary System", "Valence Fusion", "Elemental Vice"])}`;
    };

    const kuvaPage = () => `${B.blocks([{ h: "Das brauchst du" }])}${B.reqs([[null, "Quest „Der Innere Krieg“"], [(api.state.profile?.mr || 0) >= 5, "Meisterschaftsrang 5"], [skill(5), "Railjack mit einer Fertigkeit auf Rang 5 fürs Finale ([deine Ränge](#/fokus))"]])}
      <h2>Deine Kuva-Waffen</h2><div class="m sub">${S.kuva.miss ? `Dir fehlen ${S.kuva.miss} von ${S.kuva.all}. ${S.kuva.miss > S.kuva.all / 2 ? "Fast jede Waffe, die dir ein Engerling zeigt, ist also neu für dich." : "Schau beim Engerling genau hin und lass ihn sonst einfach knien."}` : "Du hast alle."}</div>
      ${B.weapons(kuva)}${B.blocks(d.kuva.blocks)}${progenitor()}${B.sources(d.kuva.sources)}`;

    const sisPage = () => {
      const glast = d.tenetGlast.map((n) => names[n]).filter(Boolean), hunt = tenet.filter((i) => !glast.includes(i));
      const miss = glast.filter((i) => B.status(i).status === "missing").length;
      return `${B.blocks([{ h: "Das brauchst du" }])}${B.reqs([[null, "Quests „Der Innere Krieg“ und „Ruf der Tempestarii“"], [skill(3), "Railjack mit einer Fertigkeit auf Rang 3 fürs Finale ([deine Ränge](#/fokus))"], [null, "Drei passende Requiem-Mods, siehe [Kuva Lich](#/lich/kuva)"]])}
        <h2>Von Schwestern: Schusswaffen</h2>${B.weapons(hunt)}
        <h2>Bei Ergo Glast: für Holoschlüssel</h2>${miss ? `<div class="m sub">Für alle ${miss}, die dir fehlen, brauchst du ${fmt(miss * 40)} korrumpierte Holoschlüssel.</div>` : ""}${B.weapons(glast, () => "40 Holoschlüssel")}
        ${B.blocks(d.schwestern.blocks)}${progenitor()}${B.sources(d.schwestern.sources)}`;
    };

    const codaPage = () => {
      const c = W.coda();
      return `${B.blocks([{ h: "Das brauchst du" }])}${B.reqs([[null, "Quest „Die Hex“"], [(api.state.profile?.mr || 0) >= 17, "Meisterschaftsrang 17 zum Tauschen bei Eleanor"]])}
        <h2>Jetzt im Angebot</h2><div class="m sub">Bis ${B.date(c.to)} (${B.left(c.to)}), je 10 lebende Herzzellen.</div>${B.weapons(c.weapons.map((n) => names[n]))}
        <h2>Danach, ab ${B.date(c.to)}</h2>${B.weapons(c.next.map((n) => names[n]))}
        ${B.blocks(d.coda.blocks)}${B.sources(d.coda.sources)}`;
    };

    const incPage = () => {
      const plan = W.genesisPlan(), how = Object.fromEntries(d.inkarnon.natur);
      const akimbo = { Vasto: /^Ak/, Lex: /^Ak/, Bronco: /^Ak/, Furis: /^Ak/, Lato: /^Ak/ };
      // Alle eigenen Varianten der Grundwaffe (Prime, Wraith, Mk1 …), Doppelwaffen zählen nicht
      const mine = (n) => items.filter((i) => B.owned(i) && !(akimbo[n] && akimbo[n].test(i.name)) && !/^(Dual|Twin) /.test(i.name.replace(n, "")) && i.group !== "Begleiterwaffen"
        && i.name.replace(/^(Mk1-|Prisma |Dex |Rakta |Sancti |Secura |Telos |Synoid |Vaykor |Mara |Carmine )/, "").replace(/ (Prime|Wraith|Vandal)$/, "") === n);
      const cell = (n) => { const m = mine(n), i = names[n]; return `<a class="wwp ${m.length ? "progress" : "missing"}" href="${i ? api.itemHref((m[0] || i).id) : "#/mastery"}">${i ? api.imgHtml(m[0] || i) : ""}<span class="wwn"><b>${esc(n)}</b><small>${m.length ? `du hast ${esc(m.map((x) => x.name).join(", "))}` : "noch nicht gebaut"}</small></span></a>`; };
      const syn = B.rankOf("ZarimanSyndicate");
      return `<h2>Natürliche Inkarnon</h2><div class="m sub">Diese Waffen bringen Mastery und haben die Incarnon-Form schon eingebaut.${syn ? ` Dein Rang bei den Holdfasts: ${syn.Title || 0}.` : ""} Die Baupläne von Cavalero gibt es ab Meisterschaftsrang 14.</div>${B.weapons(natur, (i) => how[i.name])}
        <h2>Genesis-Adapter dieser Woche</h2><div class="m sub">Rundkurs auf dem Stahlpfad, ${B.left(plan[0].to)}. Du bekommst zwei davon.</div><div class="wwg">${plan[0].weapons.map(cell).join("")}</div>
        <details class="more"><summary>Die nächsten acht Wochen</summary>${plan.slice(1).map((g) => `<h3>Ab ${B.date(g.from)}</h3><div class="wwg">${g.weapons.map(cell).join("")}</div>`).join("")}</details>
        ${B.blocks(d.inkarnon.blocks)}${B.sources(d.inkarnon.sources)}`;
    };

    const body = { "": overview, kuva: kuvaPage, schwestern: sisPage, coda: codaPage, inkarnon: incPage }[cur];
    return B.head("Spielmechanik", "Lich, Schwestern und Inkarnon", "Die Waffen mit Rang 40, wie du an sie kommst und welche dir noch fehlen.") + nav + body();
  }

  window.WFHWissen.register({ path: "lich", group: "Spielmechanik", title: "Lich, Schwestern und Inkarnon", sub: "Waffen mit Rang 40 Schritt für Schritt",
    keys: "kuva tenet coda parvos engerling larvling requiem valenz holoschlüssel ergo glast eleanor herzzelle incarnon genesis adapter cavalero circuit rundkurs progenitor",
    icon: '<path d="M12 3c4 3 6 6 6 9a6 6 0 0 1-12 0c0-3 2-6 6-9z"/><path d="M9 12h.01M15 12h.01M10 16h4"/>', page });
})();
