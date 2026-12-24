/* Mechaniken in einfachem Deutsch: wie Missionstypen, Bosse, Parazon-Mods und
 * besondere Mod-Arten funktionieren. Reine Texte plus Darstellung.
 * Quellen: Warframe-Wiki (Seiten der Missionstypen, Bosse, Parazon, Kuva Lich,
 * Schwester von Parvos, Technocyte Coda), Stand 24.12.2026.
 * Was nur eine Empfehlung ist, steht unter "Tipps".
 *
 * Einbindung: mission(key, n) auf #/m/…, mod(m) auf #/mod/…, Übersicht #/mechaniken,
 * einzelne Anleitungen #/mech/<id>. Hat ein Thema später eine eigene Seite,
 * bekommt der Eintrag in GUIDES ein href und alle Links zeigen dorthin. */
(function () {
  "use strict";

  // Aufbau: t = worum geht es, s = Schritte, p = Tipps, basic = bekannter Grundtyp (eingeklappt)
  const TYPES = {
    MT_SURVIVAL: { basic: 1, t: "Halte so lange durch, wie du willst. Die Lebenserhaltung sinkt ständig und muss nachgefüllt werden.",
      s: ["Terminal hacken, erst dann startet die Mission.", "Gegner töten: Sie lassen kleine Module fallen, je +5 % Lebenserhaltung.", "Alle 90 Sekunden kommt eine große Kapsel, sie bringt +30 %. Nicht zu früh aktivieren, über 100 % verfällt der Rest.", "Nach 5 Minuten gibt es die erste Belohnung und du darfst gehen."],
      p: ["Bei 0 % gibt es keine Belohnungen mehr und alle verlieren Leben. Dann bleiben höchstens 5 Minuten bis zum Ausgang.", "Bleib an einer Stelle mit gutem Gegner-Zulauf. Wer viel herumläuft, bekommt weniger Module."] },
    MT_DEFENSE: { basic: 1, t: "Beschütze das Ziel vor Gegnerwellen.",
      s: ["Alle Gegner einer Welle besiegen, dann startet die nächste.", "Nach je 3 Wellen wählst du: Belohnung nehmen und gehen oder weitermachen.", "Wird das Ziel zerstört, ist die Mission verloren, samt allem, was du seit dem Start gesammelt hast."],
      p: ["Fähigkeiten mit Flächenschaden direkt am Ziel sparen Laufwege.", "Fehlt am Ende einer Welle ein Gegner, zeigt die Karte ihn mit rotem Punkt."] },
    MT_EXTERMINATION: { basic: 1, t: "Töte die geforderte Zahl an Gegnern und geh zum Ausgang.", s: ["Der Zähler oben links zeigt, wie viele noch fehlen.", "Ist die Zahl erreicht, öffnet sich der Ausgang."], p: ["Es gibt nur begrenzt viele Gegner. Nichts auslassen, sonst musst du zurücklaufen."] },
    MT_CAPTURE: { basic: 1, t: "Fange eine Zielperson, bevor sie flieht.", s: ["Zum Marker laufen. Sobald dich das Ziel sieht, rennt es weg.", "Schieß, bis es auf die Knie geht.", "Hingehen und die Aktionstaste halten.", "Zum Ausgang."], p: ["Liegt das Ziel zu lange unbeachtet da, stirbt es und die Mission scheitert.", "Manchmal ändert Lotus danach den Auftrag in eine kurze Auslöschung."] },
    MT_RESCUE: { t: "Befreie eine Geisel und bring sie lebend zum Ausgang.",
      s: ["Den Zellentrakt finden.", "Die Wärter möglichst unbemerkt ausschalten. Wird Alarm ausgelöst, läuft ein Countdown, nach dem die Geisel stirbt.", "Die hackbaren Zellen öffnen, bis du die richtige hast.", "Die Geisel zum Ausgang begleiten."],
      p: ["Bei 15 Sekunden Restzeit klopft die Geisel gegen ihre Zellentür und verrät sich dadurch.", "Zum Trakt führen meist auch Schleichwege über Lüftungen und Stege."] },
    MT_INTEL: { t: "Hacke drei Datentresore, ohne den Alarm auszulösen. Je mehr Tresore, desto besser die Belohnung.",
      s: ["Tresor A, B und C ansteuern, Reihenfolge egal.", "Lasern, Kameras und Wachen ausweichen und die Konsole im Inneren hacken.", "Löst du den Alarm aus, hast du je nach Stufe noch 20 bis 50 Sekunden, um trotzdem zu hacken.", "Sind alle drei versucht, öffnet sich der Ausgang. Ein gelungener Tresor reicht zum Bestehen."],
      p: ["Für Rotation C brauchst du alle drei Tresore.", "Unsichtbare Warframes machen es viel leichter. Laser lösen den Alarm trotzdem aus.", "Die Parazon-Mods Auto-Hack und Absicherung helfen beim Hacken."] },
    MT_TERRITORY: { t: "Halte vier Funktürme (A bis D) länger als der Gegner.",
      s: ["In den Kreis eines Turms stellen, bis er dir gehört. Solange ein Gegner im Kreis steht, geht es nicht weiter.", "Je mehr Türme dir gehören, desto schneller steigt deine Anzeige.", "Wer zuerst 100 Punkte hat, gewinnt die Runde. Schafft es der Gegner, ist die Mission verloren.", "Danach Restgegner töten und wählen: gehen oder weitere Runde."],
      p: ["Hörst du den Turm-Alarm, versucht ein Gegner gerade, ihn zurückzuholen. Triff den Gegner an der Konsole, dann bricht es ab."] },
    MT_MOBILE_DEFENSE: { t: "Trage ein Datenpaket zu mehreren Terminals und verteidige jedes eine Zeit lang.",
      s: ["Datenpaket aufnehmen. Solange du es trägst, kannst du nur Sekundär- und Nahkampfwaffe nutzen.", "Am markierten Terminal einsetzen.", "Terminal verteidigen, bis die Zeit abgelaufen ist. Dann weiter zum nächsten."],
      p: ["Die Primärwaffe bekommst du zurück, sobald du das Paket ablegst."] },
    MT_SABOTAGE: { t: "Finde das Ziel, zerstöre es und verschwinde. Was genau zu tun ist, hängt vom Schauplatz ab.",
      s: ["Zum Marker laufen und die Anlage freilegen, meist über eine Konsole.", "Die freiliegenden Teile zerstören. Auf manchen Karten musst du danach noch kurz ein Terminal verteidigen.", "Nebenbei nach drei versteckten Ressourcenlagern suchen. Jedes gefundene bringt eine zusätzliche Belohnung am Ende.", "Zum Ausgang. Manchmal läuft danach ein Countdown von 5 Minuten."],
      p: ["Die Rotationen A, B und C unten stehen hier für das erste, zweite und dritte gefundene Ressourcenlager.", "Die Lager sehen aus wie kleine, brummende Behälter. Ein Begleiter oder eine Mod mit Beute-Radar hilft."] },
    MT_EXCAVATE: { t: "Lass Bohrtürme graben und versorge sie mit Energie.",
      s: ["Zu einer markierten Grabungsstelle laufen, dann landet dort ein Bohrturm.", "Der Bohrturm braucht 100 Sekunden, hat aber nur Energie für 20.", "Besondere Gegner lassen Energiezellen fallen. Jede Zelle bringt 20 weitere Sekunden und lädt die Schilde.", "Überlebt der Bohrturm, bekommst du eine Belohnung und 100 Kryotik."],
      p: ["Es können mehrere Bohrtürme gleichzeitig laufen, so geht es deutlich schneller.", "Schon ein fertiger Bohrturm reicht, um zu gehen."] },
    MT_ARTIFACT: { t: "Verteidige vier farbige Leitungen gegen laufende Bomben, die Zerstörer.",
      s: ["Schwere Gegner lassen farbige Schlüssel fallen.", "Schlüssel an der gleichfarbigen Leitung einsetzen. Das löst einen zufälligen Effekt aus, meist einen Nachteil, bei einer Leitung pro Runde einen Vorteil.", "Nun läuft ein Zerstörer von weit her auf die Leitung zu. Töte ihn, bevor er sie erreicht. Du erkennst ihn am Piepen und an der roten Markierung.", "Nach allen vier Leitungen gibt es eine Belohnung und die nächste Runde."],
      p: ["Je mehr Leitungen überleben, desto besser die Rotation. Es lohnt sich also, alle vier zu schaffen.", "Immer nur einen Schlüssel zur Zeit einsetzen, solange du allein spielst.", "Zerstörer sind sehr zäh. Nimm eine Waffe mit hohem Schaden auf ein einzelnes Ziel mit."] },
    MT_RETRIEVAL: { t: "Schiebe eine große Ladung zum Ausgang. Sie zieht dafür Kraft aus deinen Schilden.",
      s: ["Ladung finden und per Konsole freigeben.", "Dicht daneben bleiben: Sie bewegt sich nur, solange sie deine Schilde anzapfen kann.", "Bis zum Ausgang begleiten und Gegner fernhalten. Die Ladung verliert auch von selbst langsam Leben."],
      p: ["Warframes mit viel Schild oder schneller Schild-Regeneration sind hier klar im Vorteil. Ohne Schilde, zum Beispiel mit Inaros oder Nidus, geht es allein nicht voran."] },
    MT_EVACUATION: { t: "Bring Überläufer der Kavor durch ein befallenes Schiff in Sicherheit.",
      s: ["Tür hacken, dann kommen Gruppen von Überläufern.", "Sie laufen von Heilstation zu Heilstation. Die Station braucht Strom: Energiezellen von besonderen Gegnern dort abgeben.", "An der Station den Befehl zum Weitergehen geben, bis sie den Hangar erreichen.", "Nach zwei geretteten Gruppen darfst du gehen."],
      p: ["Außerhalb der Heilstationen verlieren die Überläufer ständig Leben.", "Nach 10 toten Überläufern bricht die Mission ab. Du hast dann 5 Minuten bis zum Ausgang."] },
    MT_PURIFY: { t: "Halte drei Datenkonsolen frei von Befall, bis die Daten entschlüsselt sind.",
      s: ["Gegner lassen blaue Antiserum-Injektoren fallen, höchstens 3 kannst du tragen.", "Injektoren in die Zerstäuber neben den Konsolen einsetzen. Es entsteht eine Schutzblase.", "Liegt eine Konsole in der Blase, läuft die Entschlüsselung. Mindestens 2 Injektoren je Zerstäuber sind nötig.", "Die Blase hält 20 Sekunden, also immer nachlegen."],
      p: ["Außerhalb der Blasen verlierst du im Hauptraum erst Rüstung, dann Leben.", "Sind alle drei Konsolen zerstört, ist die Mission verloren."] },
    MT_HIVE: { t: "Zerstöre drei Nester der Befallenen.",
      s: ["Zum Nest laufen und die fünf Tumore darum herum zerstören.", "Erst dann ist das Nest selbst verwundbar.", "Das bei allen drei Nestern wiederholen."],
      p: ["Jedes zerstörte Nest bringt eine neue Gefahr aufs Schiff, zum Beispiel Kälte mit halben Schilden oder Magnetismus-Blasen.", "Zusätzlich sind drei Ressourcenlager versteckt. Dort gibt es unter anderem Nav-Koordinaten für Mutalist Alad V."] },
    MT_ALCHEMY: { t: "Braue in einem Kessel ein Mischelement.",
      s: ["Der Kessel verlangt zwei Grundelemente, etwa Hitze und Kälte für Explosion.", "Gegner lassen passende Amphoren fallen. Aufheben und mit der alternativen Feuertaste in den Kessel werfen.", "Sind beide Anzeigen voll, beginnt die Umwandlung. Jetzt den Druck im markierten Bereich halten, indem du auf die leuchtenden Rohre schießt.", "Bei 100 % ist eine Runde geschafft."],
      p: ["Schieß nur auf Rohre, wenn der Druck zu hoch ist. Sonst fällt er unter den Bereich.", "Amphoren kannst du auch auf Gegner werfen."] },
    MT_CORRUPTION: { t: "Schließe Void-Risse mit Vitoplast, bevor die Korruption voll ist.",
      s: ["Vitoplast einsammeln: kleine Tropfen von Gegnern und große, umherfliegende Kugeln.", "An einem Riss abgeben, bis er zu ist.", "Nach drei Rissen erscheinen Thrax-Gegner. Erst den Körper besiegen, dann den Geist als Operator oder Drifter mit Void-Schaden.", "Danach beginnt die nächste Runde."],
      p: ["Bei 40, 70 und 100 % Korruption gibt es einen zufälligen Nachteil. Jeder geschlossene Riss senkt die Anzeige um 35 %.", "Vitoplast wird nicht von Vakuum angezogen, du musst hinein."] },
    MT_VOID_CASCADE: { t: "Reinige Exolizer von Void-Rissen und bewache sie danach.",
      s: ["Zum besessenen Exolizer gehen. In seinem Feld wirst du zum Operator oder Drifter.", "Alle Void-Risse daran mit Void-Schaden schließen und die Erscheinung darüber zerstören.", "Jetzt erscheint ein Thrax-Zenturio. Schnell töten, sonst übernimmt er den Exolizer wieder.", "Den Exolizer 90 Sekunden lang schützen. Vier geschaffte Exolizer sind eine Runde."],
      p: ["Stell dich zum Töten in den markierten Bereich eines gereinigten Exolizers. Das senkt die Kaskaden-Anzeige.", "Ist die Anzeige voll, bevor der Ausgang offen ist, scheitert die Mission."] },
    MT_ARMAGEDDON: { t: "Beschütze das Relikt und baue dafür Geschütze.",
      s: ["Vor jeder Welle in die markierten Abwurfzonen stellen, das bringt Argozen zum Bauen.", "Geschütze am angegriffenen Exodämpfer aufstellen.", "Drei Wellen abwehren.", "Danach kommt ein Void-Engel, der direkt auf das Relikt zugeht. Ist er tot, ist die Runde geschafft."],
      p: ["Die Gegner greifen immer nur einen der beiden Orte an. Der Ort wechselt, also flexibel bleiben.", "Lass das Relikt nicht unbewacht: Ohne Tenno in der Nähe nimmt es dauerhaft Schaden."] },
    MT_OFFERING: { t: "Bring Opfergaben zu Koumeis Schrein und besiege den Oni.",
      s: ["Die Gegner aus den zwei Häusern fernhalten, dann entsteht dort alle 30 Sekunden eine Opfergabe.", "Fünf Opfergaben zum Schrein bringen. Jede gibt einen zufälligen Bonus für 30 Sekunden.", "Danach die geforderte Zahl an Gegnern töten, dann erscheint der Befallene Oni.", "Ist seine erste Lebensleiste leer, wird er unverwundbar: zwei weitere Opfergaben bringen, dann besiegen."],
      p: ["Es gibt nichts, das zerstört werden kann. Du kannst dir also Zeit lassen."] },
    MT_ASCENSION: { t: "Verteidige einen Sammler, fahre mit dem Aufzug nach oben und bring die Kapsel zum Ausgang.",
      s: ["Den Sammler eine Minute lang verteidigen.", "Im Aufzug Ionenladungen auf die Kapsel werfen, damit sie fährt. Die größeren Ladungen mit doppeltem Rahmen beschleunigen sie dreifach.", "Oben die Kapsel bis zum Ausgang begleiten. Ohne Schilde bleibt sie stehen, bis die Schilde zurück sind."],
      p: ["Unterwegs liegen drei Schwester-Signale. Wer alle sammelt, kämpft oben zusätzlich gegen eine Schwester von Parvos und bekommt mehr Beute.", "Die grünen Laser über dir kommen von Jade-Eximus. Töte den Verursacher oder schieß auf die Kugel oben am Strahl."] },
    MT_VAULTS: { t: "Öffne einmal pro Suchimpuls einen Tresor von Albrecht Entrati. Fünf Belohnungen pro Woche.",
      s: ["Im Startraum die vier Schlüsselglyphen aufnehmen. Jede gibt ihrem Träger einen Nachteil.", "Drei Terminals hacken, um den richtigen Tresor einzugrenzen, und die passende Glyphe einsetzen.", "Im markierten Bereich stehen bleiben und Gegner töten. Es zählt, wo du stehst, nicht wo der Gegner stirbt. Jeder Kill senkt die Sicherheitsstufe um 0,5 %.", "Bei etwa 67 % und 33 % erscheint eine Drohne. Erst sie zerstören, dann geht es weiter.", "Bei 0 % den Tresor öffnen und zum Ausgang."],
      p: ["Du kannst dich nicht selbst wiederbeleben. Nur Mitspieler können dir helfen.", "In der Truhe steckt meist ein Archonsplitter."] },
    MT_ASSAULT: { t: "Übernimm eine riesige Kanone der Grineer und sprenge sie.",
      s: ["Die mitgebrachte Schmelzladung am Tor anbringen und 30 Sekunden verteidigen.", "Drei Kanonen-Systeme innerhalb von zwei Minuten hacken.", "Drei Schlüssel sammeln und die Konsole 50 Sekunden verteidigen.", "Mit der Kanone auf die Galeone schießen, danach vier Ziele und die Treibstoffleitung zerstören."],
      p: ["Über die Schlucht führen Seilrutschen. Das ist schneller als außen herum zu laufen."] },
    MT_PURSUIT: { t: "Archwing-Mission: Jage ein fliehendes Kurierschiff.",
      s: ["Auf den Antrieb am Heck schießen, bis das Schiff langsamer wird.", "In der Zwischenzeit die vier kleinen orangen Schildgeneratoren zerstören.", "Dann das Schiff selbst lahmlegen und 60 Sekunden verteidigen."],
      p: ["Der Antrieb repariert sich. Passiert das dreimal, entkommt das Schiff und die Mission scheitert."] },
    MT_RACE: { t: "Archwing-Mission: Zerstöre Frachter, bevor sie abfliegen.",
      s: ["Zum Ladedock fliegen und den Minen unterwegs ausweichen.", "Am markierten Frachter zuerst die zwei kleinen Drohnen zerstören, sie schützen ihn mit einem Schild.", "Dann den Frachter zerstören. Die drei Frachter starten bei 30, 15 und 0 Sekunden Restzeit."],
      p: ["Ein Frachter bringt Rotation A, zwei bringen B, alle drei bringen C."] },
    MT_ENDLESS_EXTERMINATION: { t: "Kämpfe dich bei Simaris durch immer schwerere Zonen, ohne dass die Effizienz auf null fällt.",
      s: ["Gegner töten hält die Effizienz-Anzeige oben. Eximus-Gegner zählen mehr.", "Jede Zone dauert 2:30 Minuten, dann öffnet sich ein Portal. Innerhalb von 30 Sekunden hindurchgehen.", "Nach je zwei Zonen gibt es eine Belohnung."],
      p: ["Beim Zonenwechsel gehen alle aktiven Fähigkeiten und deine Energie verloren.", "Die grünen Effizienz-Kugeln bringen +10 %. Heb sie dir auf, bis die Anzeige sinkt."] },
    MT_ENDLESS_DUVIRI: { t: "Spiele zufällige Missionen hintereinander, mit zufälliger Ausrüstung und starken Dekreten.",
      s: ["In Teshins Höhle einen Warframe und Waffen aus der Zufallsauswahl nehmen.", "Eine Stufe nach der anderen schaffen, zum Beispiel Verteidigung, Überleben oder Auslöschung.", "In jeder Stufe drei blaue Dekret-Splitter suchen und nach jeder Stufe ein Dekret wählen. Dekrete gelten für den ganzen Lauf.", "Nach jeder Stufe steigt dein Belohnungsrang, der bis zum Wochenwechsel bleibt."],
      p: ["Die Wochenauswahl gibt im normalen Rundkurs Warframe-Teile und im Stahlpfad Inkarnon-Genesis-Adapter.", "Begleiter und Ausrüstungsrad funktionieren hier nicht."] },
    MT_ENDLESS_CAPTURE: { t: "Lass Kalymos einen Legazyten aufspüren und fange ihn.",
      s: ["Kalymos in die Höhlen folgen.", "Während sie sucht, füllt sich eine Anzeige. Wird sie getroffen, pausiert die Suche. Drüsen von Techrot-Gegnern bringen +15.", "Der Legazyt erscheint. Bei halbem Leben flieht er zu einem Schlund. Diesen Schlund zerstören, dann kann er nicht weg.", "Legazyten zu Boden bringen und fangen. Danach weitermachen oder gehen."],
      p: ["Mit jeder Runde bekommt der Legazyt eine weitere Fähigkeit dazu.", "Entkommt er, nachdem du schon einen gefangen hast, darfst du noch mit der Beute gehen."] },
    MT_PVPVE: { t: "Zwei Viererteams lösen um die Wette drei Aufgaben. Das schnellere Team gewinnt.",
      s: ["An der Telefonzelle starten.", "Drei Aufgaben erledigen, zum Beispiel Gegner töten, CDs brennen oder einen Ballon beschützen.", "Blaue Gegenstände geben deinem Team einen Vorteil, rote dem anderen Team einen Nachteil."],
      p: ["Bei „Solo-Team“ spielst du gegen Computer-Tenno, bei „Team VS Team“ gegen andere Spieler."] },
    MT_TAU_WAR: { t: "Erledige in 12 Minuten so viele Befehle wie möglich. Danach kommt der gewählte Boss.",
      s: ["Vor dem Start Boss und Fokus-Schule wählen. Die Schule bestimmt deine Boni.", "Auf der Karte Befehle erledigen, zum Beispiel Minenfelder räumen oder Vorräte sichern.", "Nach je drei Befehlen erscheint ein gekaperter Prime-Warframe. Erst wenn er besiegt ist, zählen weitere Befehle.", "Nach 12 Minuten wirst du zum Boss gebracht."],
      p: ["An den Ankern auf der Karte kannst du dich mit dem Parazon weit durch die Luft schleudern.", "Je drei Befehle gibt es etwas aus Rotation A, je Befehl etwas aus B, am Ende etwas aus C.", "Im Stahlpfad geben die gekaperten Prime-Warframes sicher eine Tektolyst-Arkana und 2 Stahlessenz."] },
    MT_DESCENT: { t: "Kämpfe dich durch einen Turm mit 21 Stockwerken, den Infernums. Oben wartet Roathe.",
      s: ["Jedes Stockwerk hat eine Aufgabe, die jede Woche neu ausgelost wird.", "Viele Stockwerke haben eine Sühne, also einen Nachteil wie Giftgas oder Dunkelheit.", "Stockwerk 7, 14 und 21 sind Speicherpunkte. Dort kannst du gehen und später weitermachen.", "In Stockwerk 7 und 14 wählst du einen Segen, der bis zum Wochenwechsel gilt."],
      p: ["Kein Selbst-Wiederbeleben. Wer ganz stirbt, setzt bis zum nächsten Stockwerk aus.", "Die festen Belohnungen gibt es einmal pro Woche. Roathe dagegen lässt immer ein Teil fallen, ihn kannst du beliebig oft wiederholen.", "Wochenwechsel ist Montag, 0 Uhr Weltzeit."] },
    MT_PAINT_FLOOD: { t: "Male drei Leinwände aus, während Follie dich jagt.",
      s: ["Farbe steckt in goldenen Gefäßen. Sie werden erst aus der Nähe markiert.", "Durch die Farbpfütze laufen: Du wirst zum Operator oder Drifter und trägst die Farbe.", "Zu einer Leinwand bringen. Allein braucht jede Leinwand zwei Ladungen.", "Sind alle drei Leinwände voll, ist die Mission geschafft."],
      p: ["Follie zieht in der Nähe Leben und Schilde ab. Du kannst sie vertreiben, aber nicht endgültig töten.", "Mach Leinwand B früh. Ab der Hälfte versperren Tintenwände Wege. Leinwand A oben ist am sichersten für den Schluss."] },
    MT_JUNCTION: { t: "Besiege einen Warframe-Spektral im Zweikampf und schalte den nächsten Planeten frei.", s: ["Zuerst alle Aufgaben der Brücke erfüllen, sie stehen auf der Sternenkarte.", "Dann den Spektral in der Arena besiegen."], p: ["Die Belohnung gibt es nur einmal."] },
    MT_RAILJACK: { t: "Railjack-Mission: erst im Weltall kämpfen, dann an Bord gehen.",
      s: ["Die geforderte Zahl an Jägern und Crewschiffen zerstören.", "Crewschiffe gehen am schnellsten mit der Bugkanone kaputt. Alternativ einsteigen und den Reaktor zerstören.", "Meist kommt eine Station oder ein Großraumschiff dazu, das du per Archwing betrittst.", "Am Ende Trümmer und Beute einsammeln und im Raumdock oder über die Navigation beenden."],
      p: ["Railjack-Intrinsics machen am meisten aus: Kanonier, Pilot und Taktik zuerst.", "Mit Kommando-Rängen kannst du Crewmitglieder anheuern, die für dich fliegen, schießen und reparieren."] },
    MT_ARENA: { t: "Kampf in einer Arena mit eigenen Regeln.", s: [], p: [] },
    MT_LANDSCAPE: { t: "Offene Landschaft ohne festes Ziel.", s: ["Aufträge holst du in der Siedlung, sie laufen dann hier draußen ab.", "Nebenbei kannst du angeln, Erze abbauen und Tiere fangen."], p: [] },
    MT_ASSASSINATION: { t: "Besiege den Boss dieser Mission.", s: ["Dem Marker bis in die Arena folgen.", "Den Boss besiegen und die Beute aufheben.", "Zum Ausgang."], p: ["Bosse lassen die Bauteile fallen, die unten in der Belohnungstabelle stehen."] },
  };

  // Besonderheiten einzelner Missionen. b = Name des Bosses, z = Zugang
  const NODES = {
    SolNode108: { b: "Captain Vor", t: "Captain Vor hat keine Schwachstelle und keinen Trick. Er wird nur zwischendurch unverwundbar.",
      s: ["Schilde und Leben herunterschießen.", "Nach jedem Drittel seiner Lebenspunkte zieht er eine Schutzkugel auf und ruft Verstärkung. Jetzt die Helfer töten und abwarten.", "Sobald die Kugel weg ist, weiterschießen."], p: ["Er teleportiert sich gern. Der Marker zeigt, wo er wieder auftaucht."] },
    SolNode104: { b: "Jackal", t: "Der Körper ist unverwundbar, nur die vier Beine nehmen Schaden.",
      s: ["Ein Bein zerstören.", "Der Jackal schwebt hoch und schickt ein Gitter aus Lasern durch den Raum. Blau ist harmlos, rot tut weh. Mit einem Kugelsprung darüber oder an die Wand hängen.", "Danach stürzt er ab. Jetzt hinlaufen und den Parazon-Gnadenstoß ausführen (Aktionstaste).", "Das Ganze noch dreimal wiederholen."], p: ["Machst du den Gnadenstoß nicht, repariert er das Bein wieder.", "Immer nur ein Bein pro Durchgang zerstören. Sehr starke Waffen erwischen sonst mehrere auf einmal, das kann den Kampf blockieren."] },
    SolNode24: { b: "Councilor Vay Hek", t: "Vay Hek fliegt als Drohne vor dir weg und ist nur kurz verwundbar, wenn er redet.",
      s: ["Ihm durch die Karte folgen. Er flieht bis zu dreimal, bis ihr in seiner Arena seid.", "Warten, bis er seine Rede hält: Dann öffnen sich Gesicht und Rucksack für rund 10 Sekunden. Nur dort triffst du ihn.", "Nach etwa einem Drittel Schaden macht er wieder dicht. Wiederholen, bis die Drohne besiegt ist.", "Danach steigt er in einen großen Kampfanzug. Dieser ist überall verwundbar."], p: ["Verlangsamende oder festhaltende Fähigkeiten, etwa von Nova, Rhino oder Frost, machen die kleinen Schwachstellen viel leichter treffbar."] },
    SolNode99: { b: "Lieutenant Lech Kril", t: "Lech Kril ist zuerst fast unverwundbar. Der Trick sind die Kühlschläuche auf seinem Rücken.",
      s: ["Auf den blau leuchtenden Kühltank am Rücken schießen, bis ein Schlauch abreißt.", "Er schlägt mit dem Hammer auf den Boden und friert ein. Jetzt nimmt er kurz Schaden.", "Viermal wiederholen, für jeden Schlauch einmal.", "Dann fängt er Feuer. Ab jetzt ist er überall verwundbar, aber schneller und aggressiver."], p: ["Solange er eingefroren ist, keinen Hitze-Schaden machen, der taut ihn sofort auf. Die Ignis Wraith also erst in der Feuerphase einsetzen.", "Auch Kälte-Schaden meiden, er kann die unverwundbare Zeit verlängern.", "Zu weit weg zu stehen bringt in der Feuerphase nichts: Dann schützt er sich mit einer Flammenkugel."] },
    SolNode53: { b: "Alad V und Zanuka", t: "Alad V kommt mit seinem Roboterhund Zanuka. Beide helfen sich gegenseitig.",
      s: ["Zuerst Alads Schilde herunterschießen. Damit verschwindet auch Zanukas starker Schutz.", "Dann Zanuka töten.", "Erst danach lässt sich Alad V endgültig besiegen."], p: ["Fällt Alad vorher um, belebt Zanuka ihn wieder. In dem Moment ist Zanuka ein leichtes Ziel.", "Kein Gift gegen Alad: Gift umgeht Schilde, hier sollen aber genau die Schilde weg."] },
    SolNode740: { b: "Ropalolyst", z: "Quest „Chimäre Prolog“ abgeschlossen.", t: "Ein riesiger fliegender Sentient. Du reitest ihn in einen aufgeladenen Turm und verbrennst ihn dann mit einem Laser.",
      s: ["Neben einen der drei Türme stellen und warten, bis der Ropalolyst seinen großen Laser abfeuert. Der Strahl muss den Turm treffen, der dadurch aufgeladen wird.", "Als Operator seine Schilde mit dem Void-Strahl leeren.", "Als Warframe zu ihm springen, aufsteigen (Aktionstaste) und ihn in den aufgeladenen Turm steuern. Er stürzt ab.", "Am Boden die zwei Schwachstellen auf seinem Rücken zerstören und sofort danach das Terminal für den großen Laser aktivieren. Du hast nur etwa 3 Sekunden.", "Das Ganze insgesamt dreimal. Beim dritten Mal ist sein ganzer Körper verwundbar."], p: ["Nur der Void-Strahl des Operators leert die Schilde, normale Waffen helfen dabei nicht.", "Zerstöre die zweite Schwachstelle erst, wenn jemand nah am Terminal steht. Allein zahlt es sich aus, von dort aus zu schießen."] },
    SolNode32: { b: "General Sargas Ruk", t: "Seine Rüstung hält alles ab. Verwundbar sind nur blau leuchtende Auslässe, die sich bei seinen Angriffen kurz öffnen.",
      s: ["Zuerst den Auslass an der linken Schulter treffen.", "Danach öffnet sich der Auslass an der Brust. Ab hier benutzt er Feuerstöße.", "Zuletzt der Auslass am Rücken. Dafür musst du hinter ihn."], p: ["Jeder Auslass ist ein Drittel seiner Lebenspunkte.", "Er öffnet die Auslässe nur, wenn er angreift. Bleib also in seiner Sichtweite und ziele schon vorher auf die richtige Stelle."] },
    SolNode105: { b: "Tyl Regor", t: "Ein Kampf in einem Raum mit drei Ebenen, der nach und nach geflutet wird.",
      s: ["Tyl Regor angreifen, bis ein Drittel seiner Lebenspunkte weg ist.", "Er flutet die unterste Ebene und verschwindet. Nun kommen Manics. Etwa eine Minute durchhalten.", "Er kehrt zurück: wieder ein Drittel herunterschießen.", "Jetzt flutet er die mittlere Ebene, und das Wasser steht unter Strom. Oben bleiben, zweite Manic-Gruppe besiegen und ihn dann erledigen."], p: ["Fällst du ins untere Wasser, wechselst du automatisch in den Archwing-Modus.", "In der letzten Phase drücken dich Wasserstrahlen aus den Wänden nach unten. Halte Abstand zum Rand."] },
    SolNode127: { b: "Das Hyena-Rudel", t: "Vier Roboterhunde greifen gleichzeitig an, jeder mit eigenem Stil. Unverwundbar sind sie nie.",
      s: ["Einen Hund nach dem anderen ausschalten, statt den Schaden zu verteilen.", "LN2 verlangsamt mit Kälte, NG nutzt Hitze, TH nutzt Elektrizität und Magnetismus, PB verschießt viele Kugeln."], p: ["TH zuerst: Magnetismus zieht dir Schilde und Energie ab.", "Fähigkeiten, die Gegner festhalten, entschärfen den Kampf stark."] },
    SolNode51: { b: "Ambulas", z: "5 Animo-Signale pro Spieler. Du bekommst sie von Ambulas-Robotern, die auf Pluto in Corpus-Außenposten landen: besiegen und hacken. Nach dem Sieg gibt es 3 zurück.", t: "Du sollst Ambulas nicht nur zerstören, sondern gehackt auf das Mutterschiff zurückschicken.",
      s: ["Die Panzerplatten an Beinen und Kopf abschießen und dann auf die freien Stellen zielen.", "Liegt Ambulas am Boden, sofort hinlaufen und hacken.", "Den gehackten Ambulas verteidigen, bis das Landungsschiff ihn abholt. Es kommt alle 90 Sekunden.", "Allein müssen drei gehackte Ambulas abgeholt werden, in der Gruppe vier. Dann fliegt das Mutterschiff in die Luft."], p: ["Holt das Schiff drei ungehackte Ambulas ab, ist die Mission verloren.", "Reparatur-Drohnen zuerst abschießen, sie schalten Ambulas sonst wieder ein.", "Ambulas ist immun gegen Virus und Einschlag."] },
    SolNode144: { b: "Lech Kril und Captain Vor", t: "Zwei Bosse in einem Kampf. Beide funktionieren wie in ihren eigenen Missionen.",
      s: ["Lech Kril: auf den blauen Kühltank am Rücken schießen, bis er einfriert, dann Schaden machen. Viermal, danach brennt er und ist überall verwundbar.", "Captain Vor: einfach draufhalten und seine Schutzkugel nach jedem Drittel abwarten."], p: ["Solange Kril eingefroren ist, keinen Hitze-Schaden machen.", "Halte die beiden auseinander, dann ist es übersichtlicher."] },
    SolNode193: { b: "Kela De Thaym", z: "25 Tribunal-Punkte pro Spieler, sie werden verbraucht. Die sammelst du in den Rathuum-Arenen auf Sedna.", t: "Vor und zwischen den Kampfphasen musst du auf Knöpfen stehen und drehende Ziele treffen.",
      s: ["Auf das leuchtende Feld stellen. An der Wand dreht sich ein Gerät mit einem grünen Licht: abschießen. Dann fährt der Boden hoch.", "Kela angreifen, bis ein Drittel ihrer Lebenspunkte weg ist. Sie verschwindet.", "Jetzt alle vier Felder nacheinander: draufstellen und je vier Lichter abschießen. Alle 15 Sekunden schlagen Geschosse ein, die orangen Kreise zeigen wo.", "Sie kommt zurück. Beides noch einmal wiederholen, dann besiegen."], p: ["Waffen mit Flächenwirkung oder Strahl wie die Ignis Wraith treffen die Lichter mühelos.", "Die kleinen Rollkugeln stoßen dich von den Feldern. Räum sie zuerst weg."] },
    SolNode210: { b: "Die Raptoren", t: "Raptoren kommen endlos nach. Du musst ihre Fabrik mit deren eigenen Energiezellen sprengen.",
      s: ["Einen Raptor abschießen. Nur Bauch und Flügel nehmen Schaden, der Rücken nicht.", "Er lässt eine Energiezelle fallen, die nach 10 Sekunden explodiert. Schnell aufheben.", "Zur Oberseite eines der drei Schächte laufen und die Zelle mit der Waffenwechsel-Taste hineinwerfen.", "Das bei allen drei Schächten machen. Die Raptoren werden dabei jedes Mal gefährlicher."], p: ["Schieß den Raptor möglichst in der Nähe eines Schachts ab, dann reicht die Zeit locker."] },
    SettlementNode20: { b: "Der Sergeant", t: "Ein starker Scharfschütze ohne besondere Mechanik.",
      s: ["Hinlaufen und angreifen, er ist immer verwundbar.", "Wirft er eine Blendgranate, wird er kurz unsichtbar. Der Marker zeigt ihn danach wieder."], p: ["Bleib nah dran, auf Entfernung ist sein Gewehr am gefährlichsten."] },
    SolNode712: { b: "Lephantis", t: "Drei Köpfe, die nur beim Angreifen eine rosa Schwachstelle zeigen.",
      s: ["Warten, bis ein Kopf angreift, dann auf die rosa Stelle schießen: Corpus-Kopf ins Maul, Uralten-Kopf an den Hals, Grineer-Kopf ins Maul oder ins Gesicht darunter (doppelter Schaden).", "Ist genug Schaden gemacht, bricht der Boden ein und ihr fallt eine Ebene tiefer.", "Unten hängen alle drei Köpfe an einem Körper. Einen nach dem anderen auf dieselbe Weise zerstören."], p: ["Nicht auf geschlossene Köpfe schießen, das bringt nichts.", "Der Corpus-Kopf spuckt Giftwolken, die Schilde umgehen. In Bewegung bleiben.", "Unten stehen Pfützen unter Strom."] },
    SolNode713: { b: "Zealoid Prälat", t: "Der Prälat ist die meiste Zeit unverwundbar. Eine Laterne hebt diesen Schutz auf.",
      s: ["Normal angreifen, bis die Hälfte seiner Lebenspunkte weg ist.", "Jetzt den rot markierten Zealoid Bastion töten. Er lässt eine Laterne fallen.", "Laterne aufheben und zum Prälaten tragen. Nur in ihrem Licht nimmt er Schaden.", "Nach etwas Schaden zerstört er die Laterne und verbindet sich mit Befallenen, um sich zu heilen. Die markierten Gegner schnell töten.", "Von vorn, bis er stirbt."], p: ["Das Licht wird kleiner. Tötest du Befallene im Lichtkreis, wächst es wieder.", "Mit der Laterne in der Hand fehlt dir die Primärwaffe. Leg sie neben dem Prälaten ab und kämpfe dort."] },
    SolNode715: { b: "Die Fragmentierten", z: "Quest „Flüstern in den Wänden“ abgeschlossen.", t: "Es erscheint zufällig eine von drei Formen. Alle zeigen bei bestimmten Angriffen leuchtende, türkise Kugeln als Schwachstellen.",
      s: ["Abstand halten, bis der Boss einen großen Angriff ausholt.", "Dann auf die türkisen Kugeln am Körper schießen. Treffer dort zählen als Kopftreffer und werden stärker kritisch.", "Zieht er eine große Schutzkugel auf, hineinlaufen: Von außen kommen keine Kugeln durch.", "In der zweiten Phase gräbt er sich ein. Der wandernden Staubwolke ausweichen."], p: ["Kopftreffer hier laden Inkarnon-Waffen schnell auf.", "Es gibt eine schwere Sonderform, den Fragmentierten. Dafür musst du in der Mission vorher 30 Augen des Raunens sammeln. Dort ist Selbst-Wiederbeleben gesperrt."] },
    SolNode856: { b: "H-09 Efervon-Panzer", t: "Zuerst zwei Straßensperren sprengen, dann einen Panzer in zwei Phasen besiegen.",
      s: ["Gegner lassen Notfunkgeräte fallen. Damit ein Terminal hacken: Fallschirmspringer bringen Thermian-Panzerfäuste.", "Mit der Panzerfaust die Sperre sprengen. Das zweimal.", "Am Panzer sechs der acht grünen Lüftungen zerstören: vier sitzen über den Ketten, zwei vorn, zwei hinten. Erst dann nimmt er Schaden. Nach der ersten Lebensleiste noch einmal.", "Danach bricht der Boden ein und der Panzer wird zum Techrot-Wesen. Auf die grünen, fleischigen Auswüchse schießen, jeder kostet ihn 5 % Leben.", "Zwischen den Lebensleisten ist er 30 Sekunden unverwundbar und lässt sich heilen. Die auftauchenden Techrot schnell töten."], p: ["Panzerfäuste wirken auch gegen den Panzer selbst sehr gut, heb die Schüsse dafür auf.", "In der zweiten Phase ist er immun gegen Statuseffekte. Reiner Schaden zählt."] },
    SolNode701: { b: "Jordas Golem", z: "Quest „Die Jordas-Regel“ abgeschlossen. Du kämpfst mit Archwing.", t: "Ein Archwing-Kampf im Weltall. Verwundbar ist nur der Antrieb am Heck.",
      s: ["Hinter den Golem fliegen und auf die Triebwerke schießen.", "Bleibt er stehen, greift er an. Dann in Bewegung bleiben und wieder nach hinten fliegen."], p: ["Den großen Feuerring kannst du mit einer rechtzeitigen Rolle fast ganz vermeiden.", "Ein Arch-Gewehr mit Hitze oder Schnitt ist hier am stärksten, denn der Golem gehört zu den Befallenen."] },
    SolNode705: { b: "Mutalist Alad V", z: "Schlüssel „Mutalist Alad V Attentat“. Die Blaupause bringt die Quest „Patient Null“, dazu brauchst du Mutalist-Nav-Koordinaten. Die gibt es bei Invasionen der Befallenen, in Hyf und Terrorem auf Deimos und in den Ressourcenlagern der HIVE-Mission auf Eris.", t: "Alad V ist unverwundbar, solange er sein Halsband trägt.",
      s: ["Warten, bis er das Halsband abnimmt und nach dir wirft.", "Genau in diesem kurzen Moment so viel Schaden wie möglich machen.", "Trifft dich das Halsband, übernimmt er deinen Warframe. Also ausweichen."], p: ["Statuseffekte wie Hitze lassen sich auch während der Unverwundbarkeit stapeln. Der Schaden kommt dann, sobald das Halsband ab ist.", "Verlangsamende Fähigkeiten verlängern das kurze Zeitfenster."] },

    SolNode719: { t: "Gespiegelte Verteidigung: Du beschützt abwechselnd zwei Ziele auf zwei Karten.",
      s: ["Das erste Ziel 2:30 Minuten lang verteidigen.", "Durch den Void-Tunnel zur anderen Seite, dort das zweite Ziel ebenso.", "Dann gibt es die Belohnung und du kannst gehen."], p: ["Sammle die schwebenden Requiem-Zeichen. Je 50 heilen das Ziel und geben ihm Überschutz.", "Das Ziel lässt sich hier nicht mit Fähigkeiten heilen, die Zeichen sind also wichtig. Die meisten liegen im Tunnel."] },
    SolNode309: { conj: 1 }, SolNode310: { conj: 1 },
    SolNode744: { t: "Überleben mit einem Zusatz: Du kannst Kapseln der Lebenserhaltung opfern, um Kuva zu bekommen.",
      s: ["Normal überleben, wie in jeder Überleben-Mission.", "Nach jeder neuen Kapsel erscheint ein Eximus. Er lässt einen roten Kuva-Katalysator fallen.", "Den Katalysator zu einer Kapsel tragen. Statt Lebenserhaltung erntet sie nun Kuva.", "Die Kapsel eine Minute verteidigen. Das bringt allen 500 Kuva."], p: ["Eine umgewandelte Kapsel bringt nur 10 % statt 30 % Lebenserhaltung. Viele Kills gleichen das aus.", "Nekros mit Ausrauben kann den Eximus noch einmal plündern und so einen zweiten Katalysator bekommen."] },
    SolNode183: { rath: 1 }, SolNode190: { rath: 1 }, SolNode199: { rath: 1 },
    SolNode761: { index: 1 }, SolNode762: { index: 1 }, SolNode763: { index: 1 }, EventNode763: { index: 1 },
    SolNode228: { t: "Offenes Gebiet vor Cetus. Tagsüber Grineer, nachts die riesigen Eidolons.", s: ["Aufträge gibt es bei Konzu in Cetus.", "Nachts erscheint der Eidolon Teralyst. Wie du ihn jagst, steht in der eigenen Anleitung."], p: [], g: "eidolon" },
    SolNode129: { t: "Offenes Gebiet vor Fortuna mit zwei großen Spinnen-Bossen: Profiteintreiber und Ausbeuter.", s: ["Aufträge gibt es bei Eudico in Fortuna.", "Beide Orbis-Mütter bekämpfst du über die Raubzüge im Hinterzimmer von Fortuna."], p: [], g: "orbis" },
    SolNode229: { t: "Offenes Gebiet vor dem Necralisk. Wechselt zwischen Fass (hell) und Vome (dunkel).", s: ["Aufträge gibt es bei der Mutter.", "Die Isolationsgewölbe sind besondere Aufträge in drei Stufen: Rückstände sammeln, Köder brauen, in die Höhle gehen und Necramechs besiegen.", "Wer danach die Gewölbetür öffnet, bekommt zusätzliche Belohnungen."], p: ["Je nach Zyklus sammelst du Fass- oder Vome-Rückstände. Allein oder zu zweit brauchst du 6, sonst 12.", "Im Gewölbe steigt eine Gift-Anzeige. Die markierten Befallenen lassen Mittel dagegen fallen."] },
    CrewBattleNode557: { t: "Hier findet der letzte Kampf gegen deinen Kuva Lich statt. Die Mission taucht nur auf, wenn du seine richtige Requiem-Folge gefunden hast.", s: [], p: [], g: "lich" },
    CrewBattleNode558: { t: "Hier findet der letzte Kampf gegen deine Schwester von Parvos statt. Die Mission taucht nur auf, wenn du ihre richtige Requiem-Folge gefunden hast.", s: [], p: [], g: "schwester" },
    CrewBattleNode559: { t: "Hier findet der letzte Kampf gegen deine Technocyte Coda statt. Die Mission taucht nur auf, wenn die Desinfektion bei 100 % ist.", s: [], p: [], g: "coda" },
  };
  const VARIANTS = {
    conj: { z: "Quest „Der Innere Krieg“ abgeschlossen.", t: "Gekoppeltes Überleben: wie normales Überleben, aber mit einem Wächter, der dich stärkt, und Thrax-Gegnern.",
      s: ["Terminal hacken und wie gewohnt überleben.", "Der Einsame Wächter wandert zwischen den Kapseln. In seiner Nähe hast du +100 % Fähigkeitsstärke und zauberst 50 % schneller.", "Nach jeder Belohnung, also alle 5 Minuten, erscheinen Thrax-Gegner. Solange sie leben, sinkt die Lebenserhaltung 50 % schneller. Schnell töten."],
      p: ["Manche Thrax werden nach dem Tod zu Geistern. Die besiegst du nur als Operator mit dem Void-Strahl.", "Du kannst hier deinen Necramech rufen: 2 Minuten lang, danach 10 Minuten Pause.", "Pro Belohnung gibt es sicher Lua-Thrax-Plasma: 3 in Yuvarium, 5 in Circulus."] },
    rath: { t: "Rathuum: Arena-Kampf gegen Henker der Grineer.", s: ["Wer zuerst 25 Punkte hat, gewinnt. Ein Kill ist ein Punkt.", "Nach dem Tod kommst du von selbst zurück, der Gegner auch.", "Zur Belohnung gibt es unter anderem Endo und Tribunal-Punkte."], p: ["Mit 25 Tribunal-Punkten darfst du gegen Kela De Thaym antreten.", "Begleiter und Ausrüstungsrad sind gesperrt. Jede Runde hat zufällige Zusatzregeln."] },
    index: { t: "Der Index: Du setzt Credits und gewinnst ein Vielfaches, wenn dein Team genug Punkte abliefert.", s: ["Einsatz wählen. Hohes Risiko kostet 50.000 und bringt 250.000 Credits zurück.", "Gegner lassen grüne Punkte fallen. Aufsammeln und in der eigenen Zone abgeben.", "Wer mehrere auf einmal abgibt, bekommt einen Bonus. Dafür bist du mit jedem Punkt schwächer.", "Ist das Punkteziel erreicht (bei hohem Risiko 100), kannst du gehen oder weiterspielen."], p: ["Verlierst du, ist der Einsatz weg.", "Ein Credit-Booster verdoppelt die Auszahlung."] },
  };

  // Parazon-Mods. g = Gruppe, w = was sie dir bringt, wann = wofür sie taugt (Einschätzung)
  const PARAZON = {
    "Blood For Ammo": ["gnade", "Nach einem Gnadenstoß sind Primär- und Sekundärwaffe wieder voll geladen, ohne Nachladen.", "Gut mit Waffen, die lange nachladen."],
    "Blood For Energy": ["gnade", "Ein Gnadenstoß lässt mit etwas Glück eine Energiekugel fallen.", "Praktisch, wenn dir oft Energie fehlt."],
    "Blood For Life": ["gnade", "Jeder Gnadenstoß bringt eine Gesundheitskugel.", "Solide Heilung für alle Warframes ohne eigene Heilung."],
    "Detonation Injector": ["gnade", "Das Opfer explodiert und verletzt Gegner in der Nähe.", "Nett gegen Gruppen, bei hohen Gegnerstufen eher schwach."],
    "Essence Siphon": ["gnade", "Wirkt nur bei Eximus-Gegnern. Danach haben beide Schusswaffen für kurze Zeit ein zufälliges Zusatzelement.", "Lohnt sich in Missionen mit vielen Eximus, etwa im Stahlpfad."],
    "Hit And Run": ["gnade", "Du bewegst dich nach einem Gnadenstoß eine Weile schneller bei Sprüngen und Rollen.", "Spaß-Mod für schnelle Missionen."],
    "Out Of Sight": ["gnade", "Gegner rundherum werden geblendet und sind kurz wehrlos.", "Gibt Luft, wenn du beim Gnadenstoß umzingelt bist."],
    "Hard Reset": ["gnade", "Ist dein Begleiter ausgefallen, kommt er durch Gnadenstöße früher zurück.", "Nur nützlich, wenn dein Begleiter oft stirbt."],
    "Malicious Code": ["gnade", "Gegner in der Nähe ducken sich mit etwas Glück vor Angst weg.", "Ähnlich wie Aus den Augen, aber nicht garantiert."],
    "Power Drain": ["gnade", "Deine nächste Fähigkeit ist deutlich stärker, aber nur diese eine.", "Eine der besten: erst Gnadenstoß, dann eine Fähigkeit, die ihre Stärke beim Zaubern festhält, zum Beispiel ein lang anhaltender Bonus."],
    "Swift Mercy": ["gnade", "Die Gnadenstoß-Animation läuft schneller ab.", "Angenehm für alle, die oft Gnadenstöße machen."],
    "Auto Breach": ["hack", "Beim Hacken besteht die Chance, dass sich das Rätsel sofort selbst löst.", "Klare Empfehlung für Spionage und alle, die Hacken nervt."],
    "Failsafe": ["hack", "Geht ein Hack schief, bekommst du mit etwas Glück einen zweiten Versuch, statt dass der Alarm losgeht.", "Gut für Spionage."],
    "Intruder": ["hack", "Du hast beim Hacken mehr Zeit.", "Hilfreich, solange dir die schweren Rätsel zu schnell gehen."],
    "Live Wire": ["hack", "Beim Hacken bekommen Gegner in der Nähe einen Stromschlag und sind kurz betäubt.", "Schützt dich an Konsolen mitten im Kampf."],
    "Master Key": ["hack", "Nach dem Hacken öffnen sich verschlossene Spinde in der Nähe von allein.", "Etwas mehr Beute nebenbei."],
    "Runtime": ["hack", "Nach dem Hacken rennst du eine Weile viel schneller.", "Gut für schnelle Läufe durch viele Türen."],
    "Untraceable": ["hack", "Nach dem Hacken bist du eine Weile unsichtbar.", "Sehr gut für Spionage und Rettung mit einem Warframe, der sich nicht selbst unsichtbar machen kann."],
    "Firewall": ["hack", "Solange du hackst, nimmst du viel weniger Schaden.", "Gut in hohen Stufen, wenn du unter Beschuss hacken musst."],
    "Immuno Shield": ["potenz", "Beschleunigt die Desinfektion am stärksten und gibt Erfahrung dazu.", ""],
    "Instant Secure": ["potenz", "Beschleunigt die Desinfektion am stärksten und gibt Höllar dazu.", ""],
    "Quick Correct": ["potenz", "Kleinere Desinfektion, dafür die Chance auf eine Lebende Herzzelle, die Währung für Coda-Waffen.", ""],
    "Threat Blocker": ["potenz", "Kleinere Desinfektion, dafür die Chance auf eine weitere Potenz-Mod.", ""],
    "Turbo Protect": ["potenz", "Kleinere Desinfektion, dafür die Chance auf eine weitere Antivirus-Mod.", ""],
    "Lohk": ["requiem", "Leere"], "Xata": ["requiem", "Wahrheit"], "Jahu": ["requiem", "Form"], "Vome": ["requiem", "Ordnung"],
    "Ris": ["requiem", "Licht"], "Fass": ["requiem", "Chaos"], "Netra": ["requiem", "Verfall"], "Khra": ["requiem", "Zeit"], "Oull": ["requiem", "Joker"],
  };
  for (const n of ["Byteryte", "Worm Away", "Trojan Tracker", "Keep-Clean", "Drive-Duster", "Soft Safe", "Anti-V", "Computer Cop"]) PARAZON[n] = ["virus", ""];

  const GROUPS = {
    gnade: { n: "Gnadenstoß-Mods", t: "Wirken, wenn du einen angeschlagenen Gegner mit dem Parazon erledigst.", g: "parazon" },
    hack: { n: "Hacking-Mods", t: "Wirken, wenn du eine Konsole hackst.", g: "parazon" },
    requiem: { n: "Requiem-Mods", t: "Geben keinen Bonus im Kampf. Sie sind der Schlüssel, um einen Kuva Lich oder eine Schwester von Parvos endgültig zu besiegen.", g: "lich" },
    virus: { n: "Antivirus-Mods", t: "Geben keinen Bonus im Kampf. Sie sind der Schlüssel gegen eine Technocyte Coda.", g: "coda" },
    potenz: { n: "Potenz-Mods", t: "Machen den Sieg über eine Technocyte Coda schneller. Ohne die richtige Antivirus-Mod wirken sie nicht.", g: "coda" },
  };
  const GROUP_HOW = {
    gnade: ["Mod im Arsenal beim Parazon einsetzen, dort sind drei Plätze.", "Schwere Gegner oder Eximus anschießen, bis über ihnen das rote Parazon-Zeichen erscheint.", "Hingehen und die Aktionstaste drücken."],
    hack: ["Mod im Arsenal beim Parazon einsetzen, dort sind drei Plätze.", "Eine Konsole als Warframe hacken. Als Operator zählt der Parazon nicht."],
    requiem: ["Ein Lich oder eine Schwester hat ein Kennwort aus drei verschiedenen Requiem-Wörtern in fester Reihenfolge.", "Thralls des Lichs oder Jagdhunde der Schwester besiegen, das verrät nach und nach die drei Wörter, aber nicht die Reihenfolge.", "Die drei Mods in die Requiem-Plätze des Parazons stecken und beim Gegner den Gnadenstoß versuchen, bis die Reihenfolge stimmt."],
    virus: ["Von den acht Antivirus-Mods wirkt gegen deine Coda genau eine.", "Drei auf einmal in den Parazon stecken und eine besiegte Coda per Gnadenstoß erledigen, das testet alle drei zugleich.", "Ist die richtige gefunden, bleibt sie drin. Die zwei freien Plätze füllst du mit Potenz-Mods."],
    potenz: ["Zuerst die richtige Antivirus-Mod für deine Coda finden.", "Dann bis zu zwei Potenz-Mods dazustecken.", "Jeder Gnadenstoß an der Coda bringt 5 % Desinfektion, dazu den Wert jeder Potenz-Mod. Höchstens 35 % auf einmal."],
  };
  const CHARGES = {
    requiem: "Jede Requiem-Mod hat 3 Ladungen. Eine Ladung wird nur verbraucht, wenn das ganze Kennwort gestimmt hat, Fehlversuche kosten nichts. Leere Mods kannst du zu viert in eine neue umwandeln. Darum lohnt es sich, mehrere Kopien zu haben.",
    virus: "Jede Antivirus-Mod hat 3 Ladungen. Eine wird verbraucht, wenn die Desinfektion 100 % erreicht. Vier leere Antivirus- oder Potenz-Mods lassen sich in eine neue umwandeln.",
    potenz: "Jede Potenz-Mod hat 3 Ladungen und verliert eine pro erfolgreichem Gnadenstoß an der Coda.",
  };

  // Eigene Anleitungen. k = Kachel-Untertitel
  const GUIDES = {
    parazon: { n: "Parazon und Gnadenstoß", k: "Alle Parazon-Mods erklärt",
      t: "Der Parazon ist die Klinge am Handgelenk. Du hackst damit Konsolen und erledigst angeschlagene Gegner mit einem Gnadenstoß. Jeder Warframe hat ihn immer dabei.",
      secs: [
        ["So geht der Gnadenstoß", ["Es geht nur bei schweren Gegnern, zum Beispiel Bombardieren, Kanonieren, Nullfeld Personal, Uralten und allen menschenähnlichen Eximus.", "Sind sie weit genug angeschlagen, erscheint ein rotes Parazon-Zeichen über dem Kopf. Es bleibt 10 Sekunden.", "Nah herangehen und die Aktionstaste drücken (am PC X). Der Gegner stirbt sofort, egal wie viel Leben oder Rüstung er noch hat.", "Während der Animation bist du unverwundbar."]],
        ["Ab wann das Zeichen erscheint", ["Normale schwere Gegner: ab 40 % Leben.", "Corpus: ab 60 %, wenn die Schilde weg sind.", "Eximus: ab 80 %.", "Jeder Einschlag-Effekt hebt die Grenze um 8 %. Mit viel Einschlag geht der Gnadenstoß also viel früher.", "Ab Gegnerstufe 150 sinkt die Grenze wieder, bis auf 10 %."]],
        ["Welche Mods rein", ["Drei Plätze sind für normale Parazon-Mods. Sobald du deine erste Requiem-Mod hast, kommen drei eigene Requiem-Plätze dazu.", "Zum Spielen im Alltag: Kraftentzug, Schnelle Gnade und Blut für Energie.", "Für Spionage: Auto-Hack, Unauffindbar und Absicherung.", "Das ist eine Empfehlung, kein Muss. Ränge haben die normalen Parazon-Mods nicht, sie wirken sofort voll."]],
      ], mods: ["gnade", "hack", "requiem", "virus", "potenz"] },
    lich: { n: "Kuva Lich", k: "Kuva-Waffen und Requiem-Mods",
      t: "Ein Kuva Lich ist dein persönlicher Erzfeind bei den Grineer. Besiegst du ihn, bekommst du seine Kuva-Waffe. Jede davon zählt für die Meisterschaft.",
      z: "Quest „Der Innere Krieg“, Meisterschaftsrang 5 und ein Railjack für den letzten Kampf.",
      secs: [
        ["1. Lich erschaffen", ["Eine normale Grineer-Mission ab Stufe 20 spielen, aber nicht Uranus, Risse oder Einsätze.", "Flackert das Licht gelblich, schnell 15 Gegner innerhalb von etwa 30 Sekunden töten. Dann erscheint ein Kuva Engerling.", "Geh nah heran: Über ihm siehst du die Waffe, die dein Lich tragen wird. Gefällt sie dir nicht, lass ihn einfach stehen, er verschwindet nach 30 Sekunden.", "Gefällt sie dir, niederschießen und Gnadenstoß. Dein aktueller Warframe bestimmt das Element des Lichs."]],
        ["2. Die drei Wörter herausfinden", ["Der Lich besetzt Missionen auf einem Planeten. Dort laufen Thralls herum, sie sind markiert.", "Jeder Gnadenstoß an einem Thrall bringt Hinweise. Nach und nach siehst du im Navigationsmenü die drei nötigen Requiem-Wörter.", "Die Reihenfolge wird nicht verraten."]],
        ["3. Die Reihenfolge testen", ["Die drei Mods in die Requiem-Plätze stecken, gelesen von links nach rechts.", "Taucht der Lich auf, niederkämpfen und Gnadenstoß versuchen.", "Der Gnadenstoß prüft Wort für Wort. Stimmt das erste, geht er zum zweiten weiter. So merkst du, bis wohin es richtig war.", "Kennst du alle drei Wörter, brauchst du höchstens drei Versuche. Jeder Fehlversuch macht den Lich eine Stufe stärker, bis Stufe 5."]],
        ["4. Der letzte Kampf", ["Stimmt alles, flieht er in die Saturn Proxima. Dort mit dem Railjack hinfliegen und ihn besiegen.", "Vernichten: Du bekommst die Waffe.", "Bekehren: Er hilft dir ab und zu im Kampf, aber du bekommst die Waffe nicht. Für die Meisterschaft also vernichten.", "Alles, was er dir gestohlen hat, bekommst du in beiden Fällen zurück."]],
        ["Gut zu wissen", ["Oull ist ein Joker und passt an jede Stelle. Steckst du ihn auf Platz 1, sparst du dir oft einen Versuch.", "Requiem-Mods stecken im Relikt Requiem Eterna. Das gibt es in Kuva-Fluten sicher und in Kuva-Siphons zu 50 %. Öffnen kannst du es nur in Requiem-Rissen.", "Du kannst immer nur einen Erzfeind haben: Lich, Schwester oder Coda."]],
      ], mods: ["requiem"] },
    schwester: { n: "Schwester von Parvos", k: "Tenet-Waffen und Jagdhunde",
      t: "Das Gegenstück zum Kuva Lich bei den Corpus. Sie bringt Tenet-Waffen und nutzt dieselben Requiem-Mods.",
      z: "Quests „Der Innere Krieg“ und „Ruf der Tempestarii“, Meisterschaftsrang 5 und ein Railjack.",
      secs: [
        ["1. Schwester erschaffen", ["Eine Mission auf einem Corpus-Schiff ab Stufe 10 spielen, kein Riss.", "Den Kämmerer finden und besiegen, er lässt eine Granum-Krone fallen. Du brauchst eine Zenit Granum-Krone, also die höchste Stufe.", "Krone in die goldene Hand stecken und im Granum Void mindestens Rang 1 schaffen.", "Zurück in der Mission erscheint eine Kandidatin mit ihrer Waffe über dem Kopf. Gefällt dir die Waffe, niederschießen und Gnadenstoß."]],
        ["2. Wörter herausfinden", ["In ihren Missionen tauchen Jagdhunde auf. Jeder besiegte Hund bringt Hinweise auf die drei Requiem-Wörter.", "Danach die Reihenfolge testen, genau wie beim Kuva Lich."]],
        ["3. Der letzte Kampf", ["Stimmt die Reihenfolge, flieht sie in die Neptun Proxima. Dort mit dem Railjack hinfliegen.", "Vernichten bringt die Tenet-Waffe, Bekehren macht sie zur Helferin."]],
      ], mods: ["requiem"] },
    coda: { n: "Technocyte Coda", k: "Coda-Waffen, Antivirus- und Potenz-Mods",
      t: "Der Erzfeind aus Höllvania: ein befallenes Bandmitglied. Hier zählt keine Reihenfolge, sondern eine einzige richtige Antivirus-Mod.",
      z: "Quest „Die Hex“ abgeschlossen und kein anderer Erzfeind aktiv.",
      secs: [
        ["1. Coda erschaffen", ["In Höllvania eine Auslöschung, Höllen-Schrubber oder Legazyt-Ernte spielen.", "Techrot-Gegner lassen ein Mixtape fallen. Damit einen Computer in der Mission hacken, schon hast du eine Coda."]],
        ["2. Richtige Antivirus-Mod finden", ["Drei verschiedene Antivirus-Mods in den Parazon stecken.", "In Missionen spielen, die die Coda besetzt hat. Spätestens beim vierten Mal taucht sie im Duett auf.", "Niederkämpfen und Gnadenstoß: Damit testest du alle drei Mods auf einmal. Nach höchstens drei Begegnungen kennst du die richtige."]],
        ["3. Desinfektion auf 100 % bringen", ["Jede geschaffte Mission im Gebiet bringt 5 %, aber nur bis 95 %.", "Jeder Gnadenstoß mit der richtigen Antivirus-Mod bringt 5 %, mit zwei Potenz-Mods bis zu 35 %.", "Die letzten Prozent gehen nur mit einem Gnadenstoß."]],
        ["4. Der letzte Kampf", ["Bei 100 % flieht die Coda in die Erde Proxima. Mit dem Railjack hinfliegen und sie im Stadion besiegen.", "Vernichten bringt 10 bis 15 Lebende Herzzellen. Für je 10 kaufst du bei Eleanor in Höllvania eine Coda-Waffe."]],
      ], mods: ["virus", "potenz"] },
    eidolon: { n: "Eidolon-Jagd", k: "Teralyst, Gantulyst und Hydrolyst",
      t: "Nachts laufen auf den Ebenen von Eidolon drei Riesen herum. Sie bringen Arkanas, Fokus-Scherben und Sentient-Kerne.",
      z: "Quest „Der Innere Krieg“, damit du den Void-Strahl des Operators hast. Ein guter Verstärker (Amp) macht den größten Unterschied.",
      secs: [
        ["So läuft der Kampf", ["Warte auf die Nacht und such den Teralyst.", "Unterwegs zwei Eidolon Köder besorgen: Grineer-Lager mit Köder angreifen, Köder beschädigen und hacken. Lade sie mit den Geistern der kleinen Vomvalysts auf, drei je Köder.", "Schild des Eidolons mit dem Void-Strahl des Operators leeren. Waffen richten dagegen nichts aus.", "Dann als Warframe ein Gelenk zerstören. Danach kommt der Schild zurück. Vier Gelenke sind es insgesamt.", "Zum Schluss ist der ganze Körper verwundbar: besiegen."]],
        ["Töten oder fangen", ["Mit zwei geladenen Ködern in der Nähe wird der Eidolon gefangen statt getötet. Das ist immer besser: mehr Beute und eine Glänzende Eidolon Scherbe.", "Ohne geladenen Köder teleportiert er sich nach jedem Gelenk weg."]],
        ["Die größeren beiden", ["Mit der Glänzenden Scherbe rufst du am Altar im See den Gantulyst. Fängst du ihn, bekommst du eine Strahlende Eidolon Scherbe für den Hydrolyst.", "Alle drei in einer Nacht heißt im Spiel Tridolon-Jagd. In einer Gruppe geht das viel leichter."]],
      ] },
    orbis: { n: "Orbis-Mütter", k: "Profiteintreiber und Ausbeuter",
      t: "Zwei riesige Spinnen im Orbis-Tal. Der Profiteintreiber ist eine der besten Credit-Quellen, der Ausbeuter bringt die Teile von Hildryn.",
      z: "Höchster Rang (Alter Kumpel) bei Solaris United. Dann öffnen sich die Raubzüge im Hinterzimmer von Fortuna.",
      secs: [
        ["Profiteintreiber, letzte Phase", ["Du brauchst ein Arch-Gewehr mit Gravimag und den Arch-Gewehr Ausrüster im Ausrüstungsrad.", "Der Schild ist immer nur gegen ein Element schwach. Das Symbol wird dir angezeigt. Mit einer Waffe dieses Elements schießen.", "Passt das Element nicht zu dir, mit dem Void-Strahl des Operators darauf schießen, dann wechselt es.", "Ist der Schild weg, mit dem Arch-Gewehr die Beine und dann den Körper zerstören.", "Nach dem Sieg Beute einsammeln und schnell weg: Der Boss explodiert im Umkreis von 300 Metern."]],
        ["Ausbeuter", ["In der Höhle die Felsen darüber abschießen, dann die vier Lüftungen am Körper zerstören.", "Vereiste Lüftungen mit den Kanistern auftauen, die im Raum ausgegeben werden.", "Draußen musst du den Boss überhitzen: Kanister an den Thermia-Rissen füllen und auf ihn werfen. Die kleinen Kühl-Roboter darunter zuerst töten.", "Ist der Boss überhitzt, reißt du ein Stück Panzer ab und schießt auf die freie Stelle. Dreimal insgesamt."]],
      ] },
    risse: { n: "Void-Risse und Relikte", k: "So bekommst du Prime-Teile",
      t: "In einem Void-Riss öffnest du ein Relikt und bekommst eines von sechs Teilen. So kommst du an alle Prime-Sachen.",
      secs: [
        ["So geht es", ["Relikt vor der Mission auswählen. Es muss zur Stufe des Risses passen: Lith, Meso, Neo, Axi oder Omnia.", "Korrumpierte Gegner lassen Reaktanten fallen. Zehn davon einsammeln.", "Am Ende öffnet sich dein Relikt. In der Gruppe darfst du dir eine der bis zu vier Belohnungen aussuchen."]],
        ["Relikte verbessern", ["Mit Void-Spuren verfeinerst du ein Relikt: 25 für Außergewöhnlich, 50 für Makellos, 100 für Strahlend.", "Seltenes Teil: 2 % unverfeinert, 10 % strahlend.", "Häufige Teile verbesserst du besser nicht, ihre Chance sinkt dabei."]],
        ["Void-Spuren sammeln", ["Bei zehn Reaktanten gibt es 6 bis 30 Spuren. Das klappt auch ohne ausgerüstetes Relikt.", "Du kannst 100 plus 50 pro Meisterschaftsrang tragen. Was darüber geht, verfällt."]],
      ] },
    stahlpfad: { n: "Der Stählerne Pfad", k: "Akolythen und Stahlessenz",
      t: "Die ganze Sternenkarte noch einmal in schwer. Dafür gibt es Stahlessenz, Arkanas und mehr seltene Beute.",
      z: "Alle Missionen der Sternenkarte abgeschlossen, dann mit Teshin in einem Relais sprechen. Umschalten geht oben auf der Sternenkarte.",
      secs: [
        ["Akolythen", ["Alle paar Minuten taucht einer von mehreren Akolythen auf. Er ist sehr zäh und jagt dich.", "Jeder Akolyth bringt sicher 2 Stahlessenz und eine Arkana.", "Beute sofort aufheben, sie verschwindet nach wenigen Minuten."]],
        ["Stahlessenz bekommen", ["Tägliche Stahlpfad-Vorstöße: sechs Stück, je 5 Stahlessenz. Das ist der sicherste Weg.", "Alle Missionen eines Planeten schaffen: einmalig 25.", "Akolythen in langen Überleben-Missionen: je 2.", "Relikt in einem Stahlpfad-Riss öffnen: 1."]],
        ["Ausgeben", ["Teshin tauscht Stahlessenz jede Woche gegen etwas anderes, zum Beispiel Umbra-Forma oder 50.000 Kuva für 55."]],
      ] },
  };

  // Kurze Erklärung zu besonderen Mod-Arten (steht auf der Mod-Seite)
  function modKind(m) {
    if (m.aug) return ["Augment", "Verändert eine bestimmte Fähigkeit eines Warframes oder eine bestimmte Waffe. Sie wirkt nur dort und belegt einen normalen Mod-Platz."];
    if (m.stance || m.k === "Haltung") return ["Haltung", "Kommt in den eigenen Haltungs-Platz einer Nahkampfwaffe. Sie bringt neue Schlagfolgen und erhöht die Mod-Kapazität. Passt die Polarität, ist der Zuschlag doppelt so hoch."];
    if (/^Aura$/i.test(m.c || "")) return ["Aura", "Kommt in den Aura-Platz deines Warframes und wirkt auf die ganze Gruppe. Statt Kapazität zu kosten, gibt sie dir welche. Passt die Polarität, ist es doppelt so viel."];
    if (/^Umbral /.test(m.n)) return ["Umbra-Set", "Wird stärker, je mehr Umbra-Mods du gleichzeitig trägst. Sie kosten viel Kapazität, darum lohnt sich eine passende Umbra-Polarität."];
    if (/^Archon /.test(m.n)) return ["Archon-Mod", "Verbesserte Fassung einer bekannten Mod mit einem Zusatzeffekt, der von einem Element abhängt. Original und Archon-Mod lassen sich nicht zusammen einsetzen."];
    if (/^Galvanized /.test(m.n)) return ["Galvanisierte Mod", "Startet etwas schwächer als eine Primed-Mod, wird aber durch Kills für kurze Zeit deutlich stärker. Gut für Missionen mit vielen Gegnern."];
    if (/^Primed /.test(m.n)) return ["Primed-Mod", "Stärkere Fassung einer normalen Mod mit mehr Rängen. Volle Ränge kosten sehr viel Endo und Credits, darum erst die wichtigsten ausbauen."];
    if (/^Riven| Riven Mod/.test(m.n)) return ["Riven", "Zufällige Werte für genau eine Waffe."];
    if (m.ex) return ["Exilus", "Darf in den Exilus-Platz. Dort gehören Komfort-Mods hin, dann bleiben die acht normalen Plätze für Schaden oder Überleben frei. Den Platz schaltest du mit einem Exilus-Adapter frei."];
    return null;
  }

  window.WFH_MECH = (api) => {
    const { esc, rich, state, loadMods, modCount, modHref } = api;
    const list = (a, cls) => `<ol class="msteps${cls ? " " + cls : ""}">${a.map((x) => `<li>${rich(x)}</li>`).join("")}</ol>`;
    const bullets = (a) => `<ul class="mtips">${a.map((x) => `<li>${rich(x)}</li>`).join("")}</ul>`;
    const guideHref = (id) => GUIDES[id].href || `#/mech/${id}`;
    const guideLink = (id) => `<a class="btn mguide" href="${guideHref(id)}">Anleitung: ${esc(GUIDES[id].n)}</a>`;
    const modByName = (n) => (state.mods || []).find((m) => m.n.toLowerCase() === n.toLowerCase());
    const PZ = Object.fromEntries(Object.entries(PARAZON).map(([k, v]) => [k.toLowerCase(), v]));

    function forNode(key, n) {
      const own = NODES[key];
      if (own) { for (const v of Object.keys(VARIANTS)) if (own[v]) return VARIANTS[v]; return own; }
      return TYPES[n?.t] || null;
    }

    // Kasten auf der Missionsseite
    function mission(key, n) {
      const x = forNode(key, n);
      if (!x) return "";
      const head = x.b ? `So besiegst du: ${x.b}` : "So läuft diese Mission";
      const body = `<p class="mlead">${rich(x.t)}</p>
        ${x.z ? `<p class="maccess"><b>Zugang</b> ${rich(x.z)}</p>` : ""}
        <div class="mcols">${x.s?.length ? `<div>${list(x.s)}</div>` : ""}${x.p?.length ? `<div><h4>Tipps</h4>${bullets(x.p)}</div>` : ""}</div>
        ${x.g ? guideLink(x.g) : ""}`;
      return x.basic ? `<details class="mechbox"><summary>${esc(head)}</summary>${body}</details>`
        : `<section class="mechbox"><h2>${esc(head)}</h2>${body}</section>`;
    }

    // Kasten auf der Mod-Seite
    function mod(m) {
      const p = PZ[m.n.toLowerCase()];
      if (p) {
        const g = GROUPS[p[0]];
        const word = p[0] === "requiem" ? (m.n === "Oull" ? "Oull ist der Joker: Er passt an jede Stelle des Kennworts. Du bekommst ihn mit 25 % Chance, wenn ein Lich oder eine Schwester nach dem richtigen Kennwort flieht." : `Das Wort ${m.n} bedeutet ${p[1]}. Alle acht Wörter sind gleich gut, es kommt nur darauf an, welche drei dein Gegner verlangt.`)
          : p[0] === "virus" ? "Alle acht Antivirus-Mods sind gleich gut. Welche wirkt, ist bei jeder Coda anders. Am besten hast du von jeder eine." : p[1];
        return `<section class="mechbox"><h2>Was macht diese Mod?</h2><p class="mlead">${rich(word)}</p>
          ${p[2] ? `<p class="maccess"><b>Lohnt sich</b> ${rich(p[2])}</p>` : ""}
          <p><b>${esc(g.n)}:</b> ${rich(g.t)}</p>${list(GROUP_HOW[p[0]])}
          ${CHARGES[p[0]] ? `<h4>Ladungen</h4><p>${rich(CHARGES[p[0]])}</p>` : ""}${guideLink(g.g)}</section>`;
      }
      const k = modKind(m);
      return k ? `<p class="maccess mkind"><b>${esc(k[0])}</b> ${rich(k[1])}${k[0] === "Riven" ? ` <a class="lk" href="#/riven">Zur Riven-Hilfe</a>` : ""}</p>` : "";
    }

    function modGroup(id) {
      const g = GROUPS[id];
      const rows = Object.entries(PARAZON).filter(([, v]) => v[0] === id).map(([n, v]) => ({ m: modByName(n), v })).filter((x) => x.m)
        .sort((a, b) => a.m.de.localeCompare(b.m.de, "de"));
      if (!rows.length) return "";
      const txt = ({ m, v }) => (id === "requiem" ? (m.n === "Oull" ? "Joker, passt an jede Stelle" : `Bedeutung: ${v[1]}`) : id === "virus" ? "Welche wirkt, ist bei jeder Coda anders" : v[1]);
      return `<h3 class="h3">${esc(g.n)}</h3><div class="m sub">${rich(g.t)}</div>
        <ul class="modex">${rows.map((x) => { const c = modCount(x.m.id); return `<li><a class="lk" href="${modHref(x.m.id)}">${esc(x.m.de)}</a><span class="tag${c ? " ok" : ""}">${c ? "hast du" : "fehlt dir"}</span><p>${rich(txt(x))}${x.v[2] ? ` <span class="muted">${rich(x.v[2])}</span>` : ""}</p></li>`; }).join("")}</ul>`;
    }

    function guidePage(id) {
      const g = GUIDES[id];
      if (!g) return `<div class="empty">Anleitung nicht gefunden. <a href="#/mechaniken">Alle Anleitungen</a></div>`;
      if (g.mods) loadMods();
      return `<header class="phead solo"><div><div class="m"><a href="#/mechaniken">Alle Anleitungen</a></div><h1>${esc(g.n)}</h1></div></header>
        <p class="mlead">${rich(g.t)}</p>
        ${g.z ? `<p class="maccess"><b>Zugang</b> ${rich(g.z)}</p>` : ""}
        <div class="mechgrid">${g.secs.map(([h, s]) => `<section class="mechbox"><h2>${esc(h)}</h2>${/^(\d|So |Profit|Ausbeuter)/.test(h) ? list(s) : bullets(s)}</section>`).join("")}</div>
        ${g.mods ? `<h2>Die passenden Mods</h2>${state.mods ? g.mods.map(modGroup).join("") : `<div class="empty">Lade Mods …</div>`}` : ""}
        <div class="m mechsrc">Quelle: Warframe-Wiki, Stand 24.12.2026. Empfehlungen sind eine Einschätzung.</div>`;
    }

    function indexPage() {
      const nodes = state.missions?.nodes || {};
      const tile = (id) => `<a class="mtile" href="${guideHref(id)}"><b>${esc(GUIDES[id].n)}</b><small>${esc(GUIDES[id].k)}</small></a>`;
      const bosses = Object.entries(NODES).filter(([k, x]) => x.b && nodes[k]).map(([k, x]) => `<a class="pill" href="#/m/${k}">${esc(x.b)}<small>${esc(nodes[k].n)}</small></a>`).join("");
      // je Missionstyp eine Beispiel-Mission, deren Seite die Erklärung zeigt
      const seen = {};
      for (const [k, n] of Object.entries(nodes)) if (TYPES[n.t] && !NODES[k] && !seen[n.t] && !/ASSASSINATION|ARENA|LANDSCAPE/.test(n.t)) seen[n.t] = { k, n };
      const types = Object.values(seen).map((x) => ({ ...x, name: api.nodeTypeDe(x.n) })).sort((a, b) => a.name.localeCompare(b.name, "de"))
        .map((x) => `<details class="mechbox"><summary>${esc(x.name)}</summary><p class="mlead">${rich(TYPES[x.n.t].t)}</p>${list(TYPES[x.n.t].s)}${TYPES[x.n.t].p.length ? `<h4>Tipps</h4>${bullets(TYPES[x.n.t].p)}` : ""}</details>`).join("");
      return `<header class="phead solo"><div><h1>Mechaniken erklärt</h1><div class="m">Wie Bosse, Missionstypen und besondere Mods funktionieren, in einfachen Worten.</div></div></header>
        <h2>Anleitungen</h2><div class="mtiles">${Object.keys(GUIDES).map(tile).join("")}</div>
        ${bosses ? `<h2>Bosse besiegen</h2><div class="linkrow small">${bosses}</div>` : `<div class="empty">Lade Missions-Daten …</div>`}
        ${types ? `<h2>Missionstypen</h2><div class="mechgrid">${types}</div>` : ""}`;
    }

    return { mission, mod, guidePage, indexPage, has: (k, n) => !!forNode(k, n) };
  };
  window.WFH_MECH.raw = { TYPES, NODES, VARIANTS, PARAZON, GROUPS, GUIDES };
})();
