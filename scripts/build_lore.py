#!/usr/bin/env python3
"""Baut data/lore.json: Quests in Spielreihenfolge, Zeitleiste und Sammel-Fragmente.

Aufruf:  python scripts/build_lore.py data [ordner-von-warframe-public-export-plus]

Quellen
- Deutsche Namen, Fragment-Listen und nötige Scans: npm warframe-public-export-plus (dict.de, ExportKeys, ExportCodex)
- Welcher Missionsknoten welche Quest voraussetzt: ExportRegions (questReq)
- Reihenfolge, Voraussetzungen, Startweg, Belohnungen, Fundorte: wiki.warframe.com, Stand 24.12.2026
  (Seiten "Quest", je Quest, "Fragments/*", "Somachord/Tones", "Frame Fighter", "Decorations/Orbiter Decorations")
- "teaser" und "story" sind eigene Zusammenfassungen dieser Wiki-Seiten, keine Spieltexte.
Bei einer neuen Quest: unten in QUESTS eintragen, dann das Skript laufen lassen.
"""
import io, json, os, re, sys, tarfile, urllib.request

PKG = "warframe-public-export-plus"
STAND = "2026-12-24"

ARCS = [
    {"id": "a1", "n": "Teil 1: Das Erwachen", "s": "Du wachst auf, lernst die Fraktionen kennen und baust deine erste Ausrüstung."},
    {"id": "a2", "n": "Teil 2: Wer du wirklich bist", "s": "Der Kern der Geschichte. Hier erfährst du, was die Tenno und die Warframes sind."},
    {"id": "a3", "n": "Teil 3: Der Neue Krieg", "s": "Die Sentients kehren zurück. Das Duviri-Paradox geht schon ab Uranus, gehört inhaltlich aber hierher."},
    {"id": "a4", "n": "Teil 4: Krieg um den Void", "s": "Die Suche nach Albrecht Entrati, dazu die Geschichten um Zariman und Stalker."},
    {"id": "a5", "n": "Teil 5: Tau", "s": "Der bisher letzte Teil, seit Dezember 2026 im Spiel."},
    {"id": "side", "n": "Nebenquests", "s": "Freiwillig, erklären aber Figuren und schalten Neues frei."},
    {"id": "frame", "n": "Warframe-Quests", "s": "Jede erzählt die Geschichte eines Warframes und bringt ihn dir meistens gleich mit."},
]

# id, Arc, Schlüssel (Ende des internen Namens), englischer Wiki-Titel, Veröffentlichung, vorausgesetzte Quests,
# sonstige Voraussetzung, Start, Belohnung, Teaser (ohne Spoiler), Geschichte (Spoiler)
# optional: frame = Warframe aus der Quest, replay = False, dauer, tipp, de = deutscher Name, falls er nicht in den Spieldaten steht
def Q(id, arc, key, wiki, date, req, other, start, reward, teaser, story, **kw):
    return dict(id=id, arc=arc, key=key, wiki=wiki, date=date, req=req, other=other, start=start, reward=reward, teaser=teaser, story=story, **kw)

CODEX = "Im Codex unter Quests"
QUESTS = [
    Q("erwachen", "a1", "NewPlayerQuestKeyChain", "Awakening", "2020-08-25", [], "", "Startet automatisch mit einem neuen Konto", "Dein erster Warframe und erste Waffen",
      "Nach Jahrhunderten im Schlaf wirst du geweckt, und Kapitän Vor steht schon vor dir.",
      "Vor hat bereits andere erwachende Tenno getötet, bevor die Lotus sie retten konnte. Dich will er lebend: Er setzt dir das Ascaris an, ein Gerät zur Fernsteuerung, um dich den Grineer-Königinnen zu schenken. Mit Ordis und einem alten Schiff entkommst du."),
    Q("vors-preis", "a1", "VorsPrizeQuestKeyChain", "Vor's Prize", "2014-07-18", ["erwachen"], "", "Geht direkt nach „Erwachen“ weiter", "Erste Orbiter-Segmente, Burston-Blaupause, 25.000 Credits",
      "Das Ascaris sitzt fest an deinem Warframe. Du reparierst dein Schiff und suchst einen Weg, es loszuwerden.",
      "Du befreist den Händler Darvo, der dir zu Markt und Schmiede verhilft, und schaltest das Ascaris ab. Seine Sicherung würde aber explodieren, also musst du Vor selbst besiegen. Danach schickt dich die Lotus auf die Sternenkarte.", replay=False),
    Q("der-lehrer", "a1", "ModQuestKeyChain", "The Teacher", "2025-10-15", ["vors-preis"], "", CODEX, "Mod-Segment, Thornbak, mehrere Grund-Mods, Zugang zu Cetus und Nightwave",
      "Ein alter Krieger nimmt dich gefangen, um dir beizubringen, wie Mods funktionieren.",
      "Teshin, ein Dax aus der Orokin-Zeit, misstraut der Lotus: Er merkt, dass sie deine Erinnerungen an den Alten Krieg versiegelt hat. Er bildet dich trotzdem aus und lässt sich fangen, damit du entkommst. Am Ende einigt er sich mit der Lotus darauf, dass die Erinnerungen von selbst zurückkommen sollen.", replay=False, late=True,
      tipp="Gibt es erst seit Oktober 2025. Ältere Konten können sie trotzdem noch offen haben."),
    Q("vox-solaris", "a1", "SolarisQuestKeyChain", "Vox Solaris (Quest)", "2018-11-08", ["der-lehrer"], "Venus erreicht", "In Fortuna mit Eudico reden", "K-Drive-Werfer, Garuda-Blaupause, Zugang zu Solaris United und den Kopfgeldern in Fortuna",
      "In Fortuna schuften die Solaris ihre Schulden ab. Eudico hat das Kämpfen eigentlich aufgegeben.",
      "Dem Händler Thursby droht, dass Nef Anyo ihm die eigenen Körperteile pfändet. Eudico führte früher den Widerstand an und zog sich nach einem Unglück zurück. Mit deiner Hilfe erwacht Solaris United wieder.", frame="Garuda"),
    Q("einmal-erwacht", "a1", "InfestedIntroQuestKeyChain", "Once Awake", "2014-11-13", ["vox-solaris"], "Merkur-Brücke geschafft", CODEX, "Mod Geschmolzener Einschlag, Blaupause Hitze-Schwert",
      "Die Grineer basteln auf dem Merkur an einer Biowaffe.",
      "Doktor Tengus experimentiert mit einem Stamm der Befallenen aus der Zeit des Alten Krieges. Der Versuch gerät außer Kontrolle und überrennt die Stationen auf dem Merkur. Du brennst den Herd aus, aber Tengus forscht weiter."),
    Q("herz-von-deimos", "a1", "InfestedMicroplanetQuestKeyChain", "Heart of Deimos", "2020-08-25", ["einmal-erwacht"], "Mars-Brücke geschafft", CODEX, "Xaku-Blaupause, Necramech Voidrig, Zugang zu den Entrati und ihren Kopfgeldern",
      "Aus dem völlig befallenen Mond Deimos kommt ein uralter Notruf.",
      "Dort lebt die Orokin-Familie Entrati, halb vom Befall verwandelt und zerstritten. Sie hütet das Herz von Deimos, das alle Void-Technik antreibt, auch Warframes. Ein wild gewordener Necramech zerstört es, und erst die Reparatur bringt die Familie wieder zusammen.", frame="Xaku"),
    Q("der-archwing", "a1", "ArchwingQuestKeyChain", "The Archwing", "2014-10-24", ["herz-von-deimos"], "Mars-Brücke geschafft", CODEX, "Archwing Odonata, Imperator, Veritux, Zugang zum Railjack-Bereich",
      "Rat Vay Hek schickt riesige Kriegsschiffe los. Um sie anzugreifen, brauchst du Flügel.",
      "Vay Hek erklärt den Corpus den Krieg und lässt seine Fomorianer fliegen. Du suchst in Orokin-Archiven die Teile für einen Archwing und greifst an. Für einen Sieg reicht die Feuerkraft nicht, es bleibt beim geordneten Rückzug."),

    Q("natah", "a2", "SentientQuestKeyChain", "Natah (Quest)", "2015-07-31", ["der-archwing"], "Uranus-Brücke geschafft", CODEX, "Warframe Exilus-Adapter",
      "Auf dem Uranus suchen fremde Drohnen nach etwas oder jemandem. Die Lotus reagiert merkwürdig.",
      "Die Drohnen gehören den Sentients. Tyl Regor öffnet ein Grab und weckt Hunhow. Dann gesteht die Lotus: Sie heißt eigentlich Natah, ist Hunhows Tochter und sollte die Tenno im Alten Krieg vernichten. Weil sie durch die Reise im Void keine Kinder mehr bekommen konnte, versteckte sie die Tenno und nahm sie als ihre Kinder an."),
    Q("der-zweite-traum", "a2", "OrokinMoonQuestKeyChain", "The Second Dream", "2015-12-03", ["natah"], "Neptun-Brücke geschafft", CODEX, "Operator, Fokus, Zerbrochenes War, Zugang zu Lua",
      "Hunhow und der Stalker suchen das Versteck, das die Schwachstelle aller Tenno ist.",
      "Das Versteck ist Lua, der Erdmond, den die Lotus im Void verborgen hatte. Dort liegt das Reservoir, und darin die Wahrheit: Die Tenno sind Kinder, die ihre Warframes im Traum steuern. Der Stalker folgt dir bis auf dein Schiff, doch dein Operator übersteht den Angriff."),
    Q("der-innere-krieg", "a2", "WarWithinQuestKeyChain", "The War Within", "2016-11-11", ["der-zweite-traum"], "Pluto-Brücke geschafft", CODEX, "Transferenz (Operator frei spielbar), eine Riven-Mod, Einsätze, Kuva Festung und Kuva-Lichs, Quill, Vox Solaris (Syndikat), Wohnbereich-Segment",
      "Teshin benimmt sich seltsam, und seine Spur führt zu den Königinnen der Grineer.",
      "Teshin muss den Königinnen wegen ihres Kuva-Zepters gehorchen. Sie wollen in deinen jungen Körper wechseln. In einer Vision kehren deine Erinnerungen an das Unglück der Zariman zurück, und mit ihnen deine Void-Kräfte. Die ältere Königin stirbt, die jüngere entkommt, und eine unbekannte Gestalt beginnt mit dir zu sprechen."),
    Q("steigende-flut", "a2", "RailjackBuildQuestKeyChain", "Rising Tide", "2019-11-22", ["der-innere-krieg"], "", CODEX, "Dein Railjack",
      "Ein alter Schiffs-Cephalon will wieder in den Kampf und braucht dafür ein neues Schiff.",
      "Cephalon Cy hat im Alten Krieg seine ganze Mannschaft verloren. Beim Zusammensuchen der Railjack-Teile plagen ihn die Erinnerungen, und er sucht erst einen Ersatz für sich. Am Ende übernimmt er selbst wieder das Kommando.",
      tipp="Der Railjack ist Pflicht für „Der Neue Krieg“, und die Quest selbst wird für „Tau“ verlangt."),
    Q("ketten-des-harrow", "a2", "PriestQuestKeyChain", "Chains of Harrow", "2017-06-29", ["der-innere-krieg"], "", "In Cetus bei Onkko (Die Quill) vorbeischauen", "Harrow-Blaupause, Zugang zu Iron Wake",
      "Auf einem verlassenen Schiff steht eine Warnung in Blut an der Wand. Die gruseligste Quest im Spiel.",
      "Rell war ein Tenno, den Margulis und die anderen verstoßen hatten. Er band seinen Geist an den Warframe Harrow und hielt allein Wache gegen den Mann in der Wand. Du fängst seine zersplitterten Gefühle ein und erlöst ihn. Damit fehlt aber auch die Wache.", frame="Harrow"),
    Q("apostasie-prolog", "a2", "ApostasyKeyChain", "Apostasy Prologue", "2017-12-21", ["ketten-des-harrow"], "Wohnbereich-Segment eingebaut", "Den Wohnbereich im Orbiter betreten", "Keine, nur Geschichte",
      "Ein kurzer Ausflug nach Lua. Danach fehlt jemand.",
      "Du erlebst Margulis’ letzte Augenblicke vor ihrer Hinrichtung nach. Dann erscheint der Orokin Ballas, verspricht der Lotus, sie nicht noch einmal im Stich zu lassen, und verschwindet mit ihr. Zurück bleibt nur ihr Helm."),
    Q("das-opfer", "a2", "SacrificeQuestKeyChain", "The Sacrifice", "2018-06-15", ["apostasie-prolog"], "", CODEX, "Excalibur Umbra, Skiajati, Umbra-Mods",
      "Ein Warframe, der keinen Tenno in sich duldet, greift dich an.",
      "Ballas’ Aufzeichnungen verraten, woher Warframes kommen: Es waren Menschen, verwandelt durch den Helminth-Stamm des Befalls. Umbra war ein Dax, den Ballas zwang, den eigenen Sohn zu töten. Erst als du diese Erinnerung mit ihm teilst, vertraut er dir. Gemeinsam stellt ihr Ballas.", frame="Excalibur Umbra"),

    Q("chimaere-prolog", "a3", "ChimeraKeyChain", "Chimera Prologue", "2018-10-12", ["das-opfer"], "", "Den Wohnbereich im Orbiter betreten", "Paracesis-Blaupause, Ropalolyst",
      "Der Helm der Lotus ruft dich noch einmal nach Lua.",
      "Du siehst Ballas als Gefangenen der Sentients, entstellt durch ihre Wucherungen. Heimlich baut er die Paracesis, ein Schwert gegen Sentients, und du schaust dir den Bauplan ab."),
    Q("erra", "a3", "NewWarIntroKeyChain", "Erra (Quest)", "2019-12-13", ["chimaere-prolog"], "", CODEX, "Shedu-Blaupause",
      "Ein Schlachtschiff der Sentients taucht auf. Was plant die Lotus?",
      "Du siehst eine Erinnerung aus dem Alten Krieg und danach eine Versammlung im Sentient-Schiff: Natah steht neben ihrem Bruder Erra, und die beiden rüsten zum Krieg."),
    Q("der-schoepfer", "a3", None, "The Maker", "2020-03-24", ["erra"], "", CODEX, "Keine, nur eine Zwischensequenz",
      "Eine kurze Szene, direkt vor dem großen Krieg.",
      "Natah zweifelt, weil sie sich an Erras Tod erinnert. Da sperrt Erra sie in ein Energiefeld. Ballas war nie sein Gefangener, die beiden arbeiten zusammen.", de="The Maker"),
    Q("der-neue-krieg", "a3", "NewWarQuestKeyChain", "The New War", "2021-12-15", ["der-schoepfer", "steigende-flut"], "Eigener Railjack und Verstärker (Amp)", CODEX, "Drifter, Nataruk, Rumblejack, Sirocco, Narmer-Kopfgelder (Caliban), Tiefminen (Nokko)",
      "Die Sentients greifen an. Es ist die größte Quest im Spiel, nimm dir viel Zeit.",
      "Das System fällt. Ballas verbannt dich und die Lotus in den Void und beherrscht alle mit den Schleiern von Narmer. Der Drifter, eine andere Version von dir, kämpft weiter und jagt die Archons, um die Lotus zu heilen. Auf der Zariman trefft ihr euch. Ballas will die Sonne verschlingen lassen, um allein nach Tau zu fliehen, da wechselt sogar Erra die Seite. Du und die Lotus tötet Ballas, und kurz darauf zeigt sich der Mann in der Wand. Die Lotus muss sich entscheiden, wer sie sein will: Lotus, Natah oder Margulis."),
    Q("duviri-paradox", "a3", "DuviriQuestKeyChain", "The Duviri Paradox", "2023-04-26", [], "Uranus-Brücke geschafft", CODEX, "Pferd (Kaithe), Blaupause Sun & Moon, Zugang zu Duviri und zum Rundkurs",
      "In einem Königreich aus Gefühlen wird der Drifter jeden Tag aufs Neue hingerichtet.",
      "Der Drifter sitzt in einer Zeitschleife fest, die König Thrax nach seinen Launen formt. Eine geheimnisvolle Hand und Teshin helfen ihm, wieder zu fühlen. Als Thrax Teshin tötet, erkennt der Drifter die Wahrheit: Er selbst hat Duviri als Kind auf der Zariman aus einem Märchenbuch erschaffen. Er holt Teshin zurück, lässt Thrax den Thron und kann nun gehen.",
      tipp="Pflicht für „Die Hex“."),

    Q("engel-der-zariman", "a4", "ZarimanQuestKeyChain", "Angels of the Zariman", "2022-04-27", ["der-neue-krieg"], "", CODEX, "Zugang zur Zariman, den Holdfasts und ihren Kopfgeldern (Gyre), deine Dormizone",
      "Das Schiff, auf dem alles begann, ist aus dem Void zurück.",
      "An Bord leben die Holdfasts, ehemalige Besatzung zwischen Leben und Tod. Void-Engel, die sich dem Void ergeben haben, drohen das Schiff und mehr zu zerreißen. Du hältst mit den Holdfasts die Flut auf und verteidigst den Antrieb.", replay=False),
    Q("fluestern", "a4", "EntratiQuestKeyChain", "Whispers in the Walls", "2023-12-13", ["der-neue-krieg", "herz-von-deimos"], "", CODEX, "Qorvex-Blaupause, Grimoire, Nahkampf-Arkana-Platz, Zugang zu den Cavia und Albrechts Laboren",
      "Unter Deimos liegen Labore, von denen die Familie Entrati nichts wissen soll.",
      "Albrecht Entrati kämpfte dort lange gegen die Indifferenz, den Mann in der Wand, und floh schließlich in das Jahr 1999. Du triffst den menschlichen Loid und Albrechts sprechende Versuchstiere, die Cavia. Albrechts letzte Nachricht gilt Loid, und dessen Gefühle bringen die Indifferenz zur Ruhe.", frame="Qorvex"),
    Q("jade-schatten", "a4", "JadeShadowQuestKeyChain", "Jade Shadows", "2024-06-18", ["der-neue-krieg"], "", CODEX, "Jade-Blaupause",
      "Der Stalker bittet ausgerechnet seine Erzfeinde um Hilfe.",
      "Der Stalker hieß früher Sorren und liebte Jade, was unter den Orokin verboten war. Jade ist todkrank und, wie sich zeigt, schwanger. Sie stirbt bei der Geburt. Der Stalker rettet das Kind und nennt es Sirius oder Orion, das entscheidest du.", frame="Jade", dauer="30 bis 40 Minuten am Stück",
      tipp="Enthält belastende Szenen rund um Geburt und Verlust. Das Spiel warnt vorher."),
    Q("lotus-phagen", "a4", "1999PrologueQuestKeyChain", "The Lotus Eaters", "2024-08-21", ["fluestern"], "", CODEX, "Arthurs KinePage",
      "Ein Anruf, den nur der Drifter annehmen darf.",
      "Die Lotus steht unter dem Einfluss der Indifferenz und warnt dich davor. Der Drifter soll durch eines von Albrechts Gefäßen in die Vergangenheit reisen und Albrecht in Höllvania finden, bevor es der Mann in der Wand tut.", replay=False),
    Q("die-hex", "a4", "1999QuestKeyChain", "The Hex (Quest)", "2024-12-13", ["lotus-phagen", "duviri-paradox"], "", CODEX, "Cyte-09-Blaupause, Atomicycle, Zugang zu Höllvania, Syndikat Die Hex, Inselweber in Duviri",
      "Silvester 1999 in Höllvania. In 24 Stunden explodiert das Kraftwerk.",
      "Arthur, Aoi, Amir, Quincy, Lettie und Eleanor sind Menschen mit den Kräften von Warframes. Beim Versuch, die Explosion zu verhindern, sterben alle sechs, und Albrecht reist weiter nach Tau. Der Drifter setzt mit seinen Kräften aus Duviri das Jahr zurück, um sie zu retten. Das gelingt erst, wenn er ihr Vertrauen gewinnt.", frame="Cyte-09",
      tipp="Danach fehlt noch das Hex-Finale: Freundschaft mit den Hex aufbauen (über KIM chatten), dann bietet das Spiel an, Silvester noch einmal zu versuchen."),
    Q("der-alte-frieden", "a4", "TauPrequelQuestKeyChain", "The Old Peace", "2025-12-10", ["lotus-phagen"], "", "Im Codex starten, dann ins Sanctum Anatomica", "Uriel-Blaupause, Zugang zur Dunklen Spiegelung mit Perita-Rebellion und Abgründigkeit",
      "Der Operator taucht in Erinnerungen ab, die jemand gelöscht hat.",
      "Während des Alten Krieges gab es einen Frieden mit den Sentients. Der Operator war Schüler auf Tau, sein bester Freund war der Sentient Adis. Ballas missbrauchte die beiden, um die Pflanzen zu vernichten, die den Sentients ihren eigenen Willen gaben. Der Krieg brach wieder aus, Adis starb, und Margulis löschte die Erinnerung, um den Operator zu schützen.", frame="Uriel"),
    Q("konstellationen", "a4", "JadeShadowsPart2QuestKeyChain", "Jade Shadows: Constellations", "2026-06-17", ["jade-schatten"], "", CODEX, "Sirius & Orion-Blaupause, Kinbound-Mods, Zugang zu Uranus Proxima",
      "Hunhow ruft den Stalker ins Orbis-Tal. Dort kämpfen zwei Fremde, die ihn gut kennen.",
      "Aus der Zukunft kommen beide möglichen Söhne, Sirius und Orion, und sind verfeindet. Mit Hunhow und Umbra bringt der Stalker sie zusammen. Hunhow opfert der Indifferenz seine Erinnerungen, damit beide nebeneinander bestehen können.", frame="Sirius & Orion", replay=False, dauer="30 bis 40 Minuten am Stück"),
    Q("lua", "a4", "TauPrologueKeyChainA", "Lua (Quest)", "2026-10-15", ["die-hex", "der-alte-frieden"], "", CODEX, "Keine, nur Geschichte",
      "Erstes Kapitel des Tau-Prologs: ein Blick in die Erinnerungen der Lotus.",
      "Die Lotus durchlebt, wie sie Lua in den Void zog und dabei fast verbrannte. Die Indifferenz bietet ihr dafür einen Handel an. Der Drifter geht dazwischen: Was die Indifferenz will, liegt auf Tau, und dorthin kommt sie nur mit der Lotus."),
    Q("gefaess", "a4", "TauPrologueKeyChainB", "Vessel (Quest)", "2026-10-15", ["lua"], "", CODEX, "Keine, nur Geschichte",
      "Zweites Kapitel des Tau-Prologs: Treibstoff von Eris holen.",
      "Praghasa, die Mutter der Lotus, soll euch nach Tau bringen. Dafür braucht sie Nahrung, also erntet Albrechts Gefäß auf Eris Mondfleisch von einem befallenen Wurm."),
    Q("eris-mortem", "a4", "TauPrologueKeyChainC", "Eris Mortem", "2026-11-17", ["gefaess"], "", CODEX, "Photora-Szene: Praghasa",
      "Letztes Kapitel des Tau-Prologs, eine reine Zwischensequenz.",
      "Praghasa verschlingt Eris und zerstört den Planeten damit. Die Lotus verschmilzt mit ihr zu Natahgasa, um die Tenno nach Tau zu tragen."),
    Q("tau", "a5", None, "Tau (Quest)", "2026-12-09", ["eris-mortem", "steigende-flut"], "Reliquiar-Schlüssel im Railjack eingesetzt", "Im Codex starten. Der Railjack braucht den Reliquiar-Schlüssel, den holst du über den Antrieb im Railjack auf Lua", "Brysko-Blaupause, Zugang zu Fornax und Perita",
      "Endlich nach Tau. Die Welt dort ist aber ganz anders als in den Erinnerungen.",
      "Natahgasa trägt Orbiter und Railjack nach Tau. In der Stadt Fornax hat Albrecht den Warframe Brysko repariert, der als Doppelagent beim Herrscher spielt, dem Hunra. Operator und Drifter sind diesmal gemeinsam unterwegs. Den Rest verrät die App nicht: Die Quest ist erst zwei Wochen alt und im Wiki noch nicht zusammengefasst.", frame="Brysko", replay=False, dauer="ungefähr 2 Stunden", de="Tau",
      tipp="Vorher Warframe, Operator und Drifter gut ausrüsten: Alle drei kommen in Kämpfen dran. Andere Inhalte bleiben währenddessen spielbar."),

    Q("sayas-wache", "side", "GlassQuestKeyChain", "Saya's Vigil", "2017-10-12", ["vors-preis"], "", "In Cetus mit Konzu reden und ein Kopfgeld erledigen", "Gara-Blaupause",
      "Saya sucht seit Jahren nach ihrem verschwundenen Mann Onkko.",
      "Auf der Suche sammelst du Glasscherben, die von Gara erzählen, der Kriegerin, die einst den riesigen Sentient auf den Ebenen besiegte. In Onkkos Truhe liegt am Ende nur eine eiserne Blume, die Konzu Saya früher geschenkt hatte. Sie nimmt Abschied von Onkko und findet zu Konzu. Onkko selbst begegnet dir später trotzdem: bei Die Quill.", frame="Gara"),
    Q("heulen-des-kubrow", "side", "KubrowQuestKeyChain", "Howl of the Kubrow", "2014-07-18", [], "Merkur-Brücke geschafft", CODEX, "Inkubator-Segment, Mod Ausgeglichene Haltung",
      "Du bekommst deinen ersten eigenen Kubrow.",
      "Du holst dir das Inkubator-Segment von den Corpus, suchst in einem Bau auf der Erde ein Ei, brütest es aus und verteidigst dein Tier in seinem ersten Kampf."),
    Q("gestohlene-traeume", "side", "SpyQuestKeyChain/SpyQuestKeyChain", "Stolen Dreams", "2015-02-05", ["der-archwing"], "Phobos-Brücke geschafft", CODEX, "Blaupausen Ätherdolche und Orokin Katalysator, Maroos wöchentliche Ayatan-Jagd",
      "Die Diebin Maroo hat alle betrogen, und jetzt wollen alle ihre Beute.",
      "Maroo sollte für Tyl Regor Arkane Codices stehlen, verkaufte das Original aber an die Corpus. Unter deinem Schutz verrät sie die übrigen Verstecke. Die Arkane Maschine liefert am Ende nur eine rätselhafte Botschaft. Weiter geht es in „Das Neue Fremde“."),
    Q("schleierschnitter", "side", "KahlQuestKeyChain", "Veilbreaker", "2022-09-07", ["der-neue-krieg"], "", CODEX, "Archon Jagd, Kahls Garnison mit wöchentlichen Aufträgen, Helminth-Segment für Archonscherben",
      "Du spielst Kahl, einen einfachen Grineer-Soldaten.",
      "Kahl-175 reißt sich den Schleier von Narmer ab und befreit weitere Gefangene. Mit Hilfe der Tochter der Entrati gründet er im Lager des Drifters seine Garnison und kämpft gegen den neuen Narmer-Anführer Pazuul.", replay=False),
    Q("patient-null", "side", "InfestedAladVQuestKeyChain", "Patient Zero", "2014-11-27", ["einmal-erwacht"], "Eris freigeschaltet", CODEX, "Schlüssel-Blaupause zum Mutalist Alad V (Mesa-Teile)",
      "Alad V hat sich mit dem Befall eingelassen.",
      "Als Mutalist züchtet Alad V neue Kreaturen und lenkt sogar eine befallene Mesa. Du findest sein Labor, erlöst Mesa und schlägst ihn bei Eris. Er überlebt, aber geschwächt."),
    Q("mann-weniger-worte", "side", "GetClemQuestKeyChain", "A Man of Few Words", "2015-09-16", [], "", "In einem Relais mit Darvo reden", "Exilus-Adapter, Clem als Helfer, wöchentliche Clem-Mission",
      "Darvo vermisst einen Auftragnehmer. Er sagt nur ein Wort.",
      "Clem ist ein Grineer, der wegen eines Gendefekts den Königinnen nicht gehorcht. Du befreist ihn auf dem Uranus und holst seine beiden Grakatas zurück. Danach hilfst du ihm, das Relikt für Darvo zu besorgen."),

    Q("deadlock-protokoll", "frame", "ProteaQuestKeyChain", "The Deadlock Protocol", "2020-06-11", ["vox-solaris"], "Meisterschaft 4, Saturn-Brücke geschafft", CODEX, "Protea-Blaupause, Xoris",
      "Nef Anyo will beweisen, dass er vom Gründer der Corpus abstammt.",
      "Der Gründer Parvos Granum lebt noch: Seine Leibwächterin Protea schloss ihn im zeitlosen Granum-Void ein, um ihn zu retten. Du besiegst Proteas Specter, aber Parvos entkommt und will die Corpus neu ordnen.", frame="Protea"),
    Q("ruf-der-tempestarii", "frame", "WraithQuestKeyChain", "Call of the Tempestarii", "2021-04-13", ["deadlock-protokoll", "steigende-flut"], "Meisterschaft 4, Reliquiar-Schlüssel", CODEX, "Sevagoth-Blaupause, Sevagoth Prex, Schwestern von Parvos",
      "Ein Geisterschiff treibt durch die Void-Stürme.",
      "Die Tempestarii ging im Alten Krieg im Void verloren. An Bord wacht nur noch der Schatten von Sevagoth. Kapitänin Vala Glarios will das Schiff zerstören. Du schickst sie in den Void und bringst den Schatten zu seinem Körper zurück.", frame="Sevagoth"),
    Q("das-neue-fremde", "frame", "DragonQuestKeyChain", "The New Strange", "2015-03-19", ["gestohlene-traeume"], "Europa-Brücke geschafft", CODEX, "Chroma-Blaupause, Zugang zum Sanctuary Ansturm und zur täglichen Synthese",
      "Cephalon Simaris hört eine Stimme, die er nicht erklären kann.",
      "Die Spur gehört zu Chroma, einem Warframe ohne Tenno, der alle Mitwisser der Arkanen Codices tötet. Du stellst ihn bei der Arkanen Maschine.", frame="Chroma"),
    Q("glast-gambit", "frame", "IndexQuestKeyChain", "The Glast Gambit", "2016-12-22", ["der-innere-krieg"], "", "In einem Relais mit Ergo Glast (The Perrin Sequence) reden", "Nidus-Blaupause",
      "Nef Anyo hat Kinder entführt und verspielt sie im Index.",
      "Die Myconier leben mit dem Befall, statt ihn zu bekämpfen. Du trittst im Index gegen Nef an, der betrügt, und holst die kleine Neewa zurück. Sie selbst ist das Heiligtum, das ihrer Kolonie das Leben mit dem Befall ermöglicht. Ob sie geheilt wird, entscheidest du.", frame="Nidus", replay=False),
    Q("octavias-hymne", "frame", "BardQuestKeyChain", "Octavia's Anthem", "2017-03-24", ["der-zweite-traum"], "", "In einem Relais mit Cephalon Suda reden", "Octavia-Blaupause",
      "Cephalon Suda wird immer sonderbarer und interessiert sich plötzlich für Musik.",
      "Mit dem Mandachord sammelst du Octavias Lied. Hunhow hat Suda übernommen, und Octavias Musik vertreibt ihn wieder.", frame="Octavia"),
    Q("sande-des-inaros", "frame", "MummyQuestKeyChain", "Sands of Inaros", "2016-03-04", [], "Meisterschaft 5", "Bei Baro Ki’Teer die Quest-Blaupause kaufen, wenn er im Relais ist", "Inaros-Blaupause und Teile",
      "Baro Ki’Teer schickt dich in eine Gruft auf dem Mars.",
      "Dort ruht Inaros, der einst eine Kolonie beschützte. Baro wuchs in dieser Kolonie auf. Die Stimme, die du hörst, ist seine Mutter, und als Kind betete er vergeblich, dass Inaros zurückkehrt. Am Ende geht es ihm nicht mehr um den Schatz.", frame="Inaros", replay=False),
    Q("versteckte-nachrichten", "frame", "MirageQuestKeyChain", "Hidden Messages", "2014-07-18", [], "Sedna-Brücke geschafft", CODEX, "Mirage-Teile",
      "Rätselgedichte im Posteingang führen zu einem verschollenen Warframe.",
      "Jedes Gedicht umschreibt eine Mission. Dabei hört die Lotus alte Funksprüche von Mirage, die im Alten Krieg allein gegen die Sentients weiterkämpfte, obwohl sie sich zurückziehen sollte. Sie wurde gefangen. Zuletzt tröstet sie die Lotus, bevor sie vernichtet wird.", frame="Mirage", replay=False,
      tipp="Rätsel 1: Olympus (Mars). Rätsel 2: Calypso (Saturn). Rätsel 3: Charybdis (Sedna)."),
    Q("maske-des-revenant", "frame", "RevenantQuestKeyChain", "Mask of the Revenant", "2018-08-24", [], "Rang Beobachter (Rang 2) bei Die Quill", "In Cetus bei Nakak nach der Maske fragen (kostet 1 Cetus-Irrlicht)", "Revenant-Blaupause",
      "Nakak verkauft dir eine Maske, durch die du nachts etwas siehst.",
      "Ein Warframe bewachte den gefallenen Sentient auf den Ebenen, Nacht für Nacht. Einmal zögerte er und reichte ihm die Hand. Der Sentient zog sich an ihm hoch, und der Wächter stürzte sich in den See, um ihn wieder einzuschließen. Zurück kommt er als Revenant.", frame="Revenant", replay=False,
      tipp="Nur nachts auf den Ebenen, und als Operator statt als Drifter."),
    Q("silberner-hain", "frame", "FairyQuestKeyChain", "The Silver Grove", "2016-08-19", ["der-zweite-traum"], "Meisterschaft 7", "In einem Relais mit Amaryn (New Loka) reden", "Titania-Blaupause und Teile",
      "New Loka will einen heiligen Wald auf der Erde schützen.",
      "Mit drei Tinkturen weckst du an den Schreinen die Abwehr des Waldes. Die Stimme des Hains gehört Silvana, der Orokin-Forscherin, die ihn heimlich pflanzte und Titania erschuf. Als die Dax ihn niederbrennen sollten, starb Titania bei seiner Verteidigung, für die Frau, die sie am meisten hasste.", frame="Titania",
      tipp="Für die Tinkturen brauchst du Pflanzen, die nur bei Tag oder nur bei Nacht auf der Erde wachsen."),
    Q("wellenreiter", "frame", "YareliQuestKeyChain", "The Waverider", "2021-07-06", ["vox-solaris"], "Meisterschaft 3", CODEX, "Yareli-Blaupause, Yareli Prex",
      "Die Schachtkinder finden einen alten Comic über eine Heldin auf dem K-Drive.",
      "Roky verletzt sich beim Versuch, den Comic freizuspielen. Du übernimmst und setzt Yarelis Geschichte zusammen. Großmutter Entrati kauft ihn, heilt Roky und tilgt die Schulden der Kinder bei Nef Anyo.", frame="Yareli",
      tipp="Du brauchst dein K-Drive und musst Tricks fahren."),
    Q("limbo-theorem", "frame", "LimboQuestKeyChain", "The Limbo Theorem", "2014-10-24", [], "Archwing, Europa-Brücke geschafft", CODEX, "Limbo-Teile",
      "Ordis empfängt eine Formel, die keinen Sinn ergibt.",
      "Stück für Stück setzt ihr das Theorem zusammen. Es stammt von Limbo, einem Warframe, der zwischen den Ebenen wechseln konnte. Am Ende stellt Ordis fest, dass Limbo sich einmal schwer verrechnet hat, und das ging nicht gut aus.", frame="Limbo", replay=False),
    Q("jordas-regel", "frame", "GolemQuestKeyChainItem", "The Jordas Precept", "2015-10-01", [], "Eris-Brücke geschafft", CODEX, "Atlas-Blaupause, Zugang zum Jordas Golem",
      "Ein fremder Cephalon ruft um Hilfe, und Ordis will unbedingt helfen.",
      "Cephalon Jordas ist mit seinem Schiff verschmolzen, das der Befall übernommen hat. Sein Notruf war eine Falle, gegen die er selbst ankämpft. Du musst ihn als Jordas Golem zerstören.", frame="Atlas"),
]

# Woran man im Profil erkennt, dass eine Quest erledigt ist (außer an Missionsknoten mit questReq):
# Ansehen bei einem Syndikat, das es erst danach gibt, oder eine Mission, die sie freischaltet.
SYN = {"SolarisSyndicate": "vox-solaris", "EntratiSyndicate": "herz-von-deimos", "QuillsSyndicate": "der-innere-krieg", "VoxSyndicate": "der-innere-krieg",
       "ZarimanSyndicate": "engel-der-zariman", "EntratiLabSyndicate": "fluestern", "HexSyndicate": "die-hex", "KahlSyndicate": "schleierschnitter"}
STATM = {"GetClemWeeklyMission": "mann-weniger-worte"}
# Nur Quest-Ausrüstung benutzt: Quest wurde mindestens begonnen
BEGUN = {"JadeShadowsPart2Constellations/": "konstellationen", "TauPrequel/Quest/": "der-alte-frieden"}

# Was wirklich wann geschah. gate = Quest, die es verrät (vorher zeigt die App nur einen Hinweis).
TIMELINE = [
    {"t": "Höllvania, 1999", "gate": "die-hex", "x": "In Höllvania breitet sich der Techrot aus, die früheste bekannte Form des Befalls. Albrecht Entrati ist aus der Zukunft hierher geflohen."},
    {"t": "Das Reich der Orokin", "gate": None, "x": "Die Orokin herrschen von Lua aus über das Sonnensystem. Sie züchten die Grineer als Arbeiter, entdecken den Void und leben in Luxus, während andere dafür schuften."},
    {"t": "Die Sentients", "gate": "natah", "x": "Lernfähige Maschinen sollen das ferne System Tau bewohnbar machen. Unterwegs entwickeln sie ein Bewusstsein und wenden sich gegen ihre Schöpfer. Ihre eingebaute Schwäche ist der Void."},
    {"t": "Das Unglück der Zariman", "gate": "der-innere-krieg", "x": "Das Siedlerschiff Zariman Zehn Null geht auf dem Weg nach Tau im Void verloren. Die Erwachsenen verlieren den Verstand, die Kinder überleben mit unheimlichen Kräften. Aus „Ten-Zero“ wird „Tenno“."},
    {"t": "Der Alte Krieg", "gate": "der-zweite-traum", "x": "Die Sentients drehen die Technik der Orokin gegen sie selbst. Erst Schwerter, einfache Schusswaffen und die Void-Kräfte der Tenno wenden das Blatt."},
    {"t": "Die Warframes entstehen", "gate": "das-opfer", "x": "Ballas verwandelt Menschen mit dem Helminth-Befall in Warframes. Sie sind stark, aber wahnsinnig vor Schmerz. Nur die Kinder der Zariman können sie über Transferenz beruhigen und lenken."},
    {"t": "Der Alte Frieden", "gate": "der-alte-frieden", "x": "Eine Zeit lang herrscht Frieden mit den Sentients auf Tau. Ballas zerstört ihn, und Margulis löscht den Tenno die Erinnerung daran."},
    {"t": "Margulis’ Hinrichtung", "gate": "das-opfer", "x": "Margulis hat die Kinder wie eine Mutter beschützt und wird dafür hingerichtet. Ballas verrät daraufhin die Orokin an die Sentients."},
    {"t": "Der Untergang der Orokin", "gate": "natah", "x": "Natah soll die Tenno vernichten, nimmt sie aber als Lotus unter ihren Schutz. Die Tenno stürzen die Orokin. Danach versteckt die Lotus Lua im Void und lässt die Tenno schlafen."},
    {"t": "Heute", "gate": None, "x": "Jahrhunderte später streiten Grineer, Corpus und Befallene um die Reste. Die Lotus weckt dich, und „Erwachen“ beginnt."},
]

PLANET = {"Earth": "Erde", "Venus": "Venus", "Mercury": "Merkur", "Mars": "Mars", "Phobos": "Phobos", "Ceres": "Ceres", "Jupiter": "Jupiter", "Europa": "Europa", "Saturn": "Saturn",
          "Uranus": "Uranus", "Neptune": "Neptun", "Pluto": "Pluto", "Eris": "Eris", "Sedna": "Sedna", "Void": "Void", "Lua": "Lua", "Deimos": "Deimos"}
# Cephalon-Fragmente je Planet (Wiki "Fragments/Cephalon"), Schlüssel wie in ExportCodex
CEPH = {"Earth": "Earth Wildlife EarthSettlements", "Venus": "Venus Dojo CorpusCrew", "Mercury": "Mercury GrineerLeadership ArchaicWeapons", "Mars": "Mars Sentinels CorpusWeapons",
        "Phobos": "Phobos Grineer PhobosSettlement", "Ceres": "Ceres GrineerLabour", "Jupiter": "Jupiter Robotics", "Europa": "Europa Corpus EuropaLandscape", "Void": "Void Orokin",
        "Saturn": "Saturn Citizens LandingCraft", "Uranus": "Uranus Orbiter", "Neptune": "Neptune Lotus", "Lua": "Moon WarframesFragmentB", "Pluto": "Pluto Infested",
        "Deimos": "OrokinDerelict TheCollapse Lephantis", "Eris": "Eris WarframesFragmentA Infestation", "Sedna": "Sedna GrineerTechnology"}
# Scans, die laut Wiki von den alten Codex-Daten abweichen (Teile je Eintrag)
PARTS = {"DuviriFragments": 9, "DuviriMITWFragments": 15}
SERIES = [
    {"id": "fish", "dir": "EidolonFragments", "n": "Tausendjährige Fische", "where": "Ebenen von Eidolon (Erde)", "voice": "Onkko",
     "what": "Kleine leuchtende Fische aus Glas, versteckt auf den Ebenen. Zusammen erzählen sie eine Liebesgeschichte der Ostron.", "how": "Jeder Fisch steht fest an einer Stelle. Scanner mitnehmen, tagsüber ist es ruhiger."},
    {"id": "glass", "dir": "GlassFragments", "n": "Glasscherben", "where": "Quest „Sayas Wache“", "voice": "Onkko", "gate": "sayas-wache",
     "what": "Fünf Scherben mit der Legende von Gara.", "how": "Du sammelst sie automatisch während der Quest."},
    {"id": "ghoul", "dir": "GrineerGhoulFragments", "n": "Verschlüsselte Tagebücher", "where": "Ebenen von Eidolon, nur während der Ghul-Säuberung", "voice": "Sigor Savah",
     "what": "Notizen eines Corpus-Forschers über die Ghule und ein ungewöhnliches Kavat.", "how": "Belohnung der Ghul-Kopfgelder oder Beute von Ghulen. Je Eintrag 4 Stück."},
    {"id": "revenant", "dir": "RevenantFragments", "n": "Nakaks Erinnerungen", "where": "Quest „Die Maske des Revenant“", "voice": "Nakak", "gate": "maske-des-revenant",
     "what": "Drei Bilder zur Legende von Revenant.", "how": "Du bekommst sie während der Quest."},
    {"id": "solaris", "dir": "SolarisFragments", "n": "Mem-Fragmente aus Fortuna", "where": "Orbis-Tal (Venus)", "voice": "Eudico, Little Duck, Ticker und andere",
     "what": "Sieben Bewohner von Fortuna erzählen in je fünf Teilen, wie sie wurden, was sie sind.", "how": "Liegen fest verteilt im Orbis-Tal und sehen aus wie Schuldverschreibungen. Scannen."},
    {"id": "gas", "dir": "GasCityFragments", "n": "Die Partnerschaft", "where": "Corpus-Gasstadt (Jupiter)", "voice": "Alad V",
     "what": "Wie Alad V an die Technik der Sentients kam.", "how": "Kleine Sentient-Figuren in Hexenon-Behältern, in den Missionen der Gasstadt versteckt."},
    {"id": "tenets", "dir": "CorpusReliefFragments", "n": "Die Lehren des Parvos Granum", "where": "Missionen auf Corpus-Schiffen", "voice": "Parvos Granum",
     "what": "Vom Bauernsohn zum Gründer der Corpus.", "how": "Eine Granum-Krone am großen Altar mit der goldenen Hand opfern."},
    {"id": "duviri", "dir": "DuviriFragments", "n": "Verlorene Inseln von Duviri", "where": "Duviri", "voice": "Acrithis", "gate": "duviri-paradox",
     "what": "Geschichten der Inseln, die aus Duviri verschwunden sind.", "how": "Kleine Tonträger auf den schwebenden Inseln, du hörst sie an ihrer Melodie. Je Eintrag 9 Stück."},
    {"id": "albrecht", "dir": "AlbrectFragments", "n": "Albrechts Notizen", "where": "Albrechts Labore (Deimos)", "voice": "Albrecht Entrati", "gate": "fluestern",
     "what": "Was nach Albrechts erster Reise in den Void geschah.", "how": "Flüsterndes Grimoire öffnen und das Wesen daraus besiegen. In etwa der Hälfte der Fälle bleibt eine Seite liegen, immer der Reihe nach."},
    {"id": "isle", "dir": "DuviriMITWFragments", "n": "Inselweber", "where": "Inselweber (Duviri)", "voice": "Major Neci Rusalka", "gate": "die-hex",
     "what": "Ein Märchen von einem Mädchen und einer Spinne.", "how": "Wie die Verlorenen Inseln, aber nur im Modus Inselweber. Ein Eintrag aus 15 Stücken."},
]
PREX = [  # Fundorte laut Wiki "Decorations/Orbiter Decorations", Abschnitt Prex, und "Leverian"
    ("Ash", "Leverian: hinter dem letzten Ausstellungsstück, hinten in der Ecke am Boden"), ("Atlas", "Leverian: hinten auf der linken Schulter einer Rumbler-Figur"),
    ("Dante", "Leverian: oben auf dem leeren Sockel"), ("Gauss", "Leverian: an der rechten schrägen Wand mit der Syandana"), ("Grendel", "Leverian: hinter der Wand mit den Toren, über den schmalen Rand"),
    ("Ivara", "Leverian: gleich am Anfang umdrehen, am Rand der Plattform"), ("Lavos", "Leverian: in der Spendenbox"), ("Nezha", "Leverian: unter der linken schrägen Wand mit dem Dolch"),
    ("Nova", "Leverian: hinter der linken schrägen Wand mit den Hikou"), ("Styanax", "Leverian: über eine unsichtbare Brücke rechts von der Wand mit dem Tharros"), ("Voruna", "Leverian: hinter ihrer Statue, Plattform drehen"),
    ("Caliban", "Lager des Drifters: am anderen Flussufer auf einem Felsen neben einer Höhle (nach „Der Neue Krieg“)"), ("Gyre", "Chrysalith: im Gang nach den Andockbuchten, oben auf den Spinden gegenüber von Cephalon Melica"),
    ("Dagath", "Clan-Dojo: Dagaths Höhle, oben auf einer Säule rechts neben der hängenden Feuerschale"), ("Jade", "Aufstieg (Brutus, Uranus): auf der Rampe unter der Brücke bei der ersten runden Plattform"),
    ("Protea", "Kronia Relais (Saturn): hinter der Säule rechts neben dem rechten Dukaten-Kiosk"), ("Titania", "Kronia Relais: Raum von New Loka, oben auf der Erd-Projektion"),
    ("Garuda", "Kronia Relais: Teshins Raum, hinter dem Grabstein hinten rechts"), ("Vauban", "Kronia Relais: Raum von Steel Meridian, auf den Fässern links über dem Eingang"),
    ("Ember", "Kronia Relais: Raum von Red Veil, auf dem Bogen über dem Grineer-Tisch hinter der Fahne"), ("Cyte-09", "Einkaufszentrum in Höllvania: im hohen Blumentopf hinter den Rolltreppen, zweiter Stock"),
    ("Temple", "Einkaufszentrum in Höllvania: im Pub, bei der halbhohen Backsteinwand nahe der Bühne"), ("Oraxia", "Inselweber: große einzelne Insel südwestlich der Burgstadt, unten an der Klippe"),
    ("Nokko", "Fortuna: Luftschleuse, hinter Kisten auf dem oberen Balkon"), ("Uriel", "Abgründigkeit: Ebene 21, am Boden beim Scheiterhaufen hinter dem Startpunkt"),
    ("Sirius & Orion", "Pontis-Turm: Ryokus Bereich, über dem Void-Portal"), ("Brysko", "Lastbloom Lounge (Fornax): an der Schräge zwischen der Wache des Hunra und der Larynde-Projektion"),
]
FIGHTER = {"Earth": "Hydroid Gara Revenant", "Mercury": "Baruuk Rhino Ivara", "Venus": "Banshee Garuda Khora", "Mars": "Inaros Mirage", "Phobos": "Nidus Protea Wukong", "Deimos": "Nekros Octavia Xaku",
           "Ceres": "Frost Oberon Yareli", "Jupiter": "Limbo Valkyr Wisp", "Europa": "Grendel Nova Vauban", "Saturn": "Ember Nezha Zephyr", "Uranus": "Ash Equinox Lavos", "Neptune": "Hildryn Loki Nyx",
           "Eris": "Atlas Mesa", "Pluto": "Chroma Sevagoth Trinity", "Sedna": "Gauss Saryn Titania", "Lua": "Harrow"}
# Somachord-Töne: Ort -> [(Lied, Töne je Lied)] laut Wiki "Somachord/Tones" (nur Gesammeltes, nichts Gekauftes)
SONGS = [
    ("Erde", 4, "Gene Molds"), ("Venus", 4, "Corpus Greed"), ("Merkur", 4, "Vor's Prize"), ("Mars", 4, "Consume Us"), ("Phobos", 4, "Wings Of War"), ("Ceres", 4, "This Is What You Are"),
    ("Jupiter", 4, "The Profit"), ("Europa", 4, "Origin System"), ("Saturn", 4, "Wretched Things"), ("Uranus", 4, "Hunhow|Sentient Tombs|Grakata"), ("Neptun", 4, "Archwing"), ("Pluto", 4, "March Of The Moa"),
    ("Eris", 4, "Our Disease"), ("Sedna", 4, "Grineer Onslaught"), ("Void", 4, "Corrupted|Ghosts Of Void|The Creeping Dark"), ("Lua", 4, "Rapid Adaptation|The Second Dream"), ("Orokin Wrack (Deimos)", 4, "Derelicts"),
    ("Kuva Festung", 4, "Red Broth|The Witches Lair"), ("Orbis-Tal", 4, "Cold Tundra|Coldwave|Fluid Mechanics|Klokkit|Null Unit|Vapor Trails|We All Lift Together"), ("Zariman", 4, "On Corroded Wings|The Offering|Canticle"),
    ("Duviri", 1, "Below The Thunder|Drifter's Respite|Duviri Paradox|Eyes That Burn|He Who Waits|Into Madness|Paragrimm Ascending|Perdition's Coils|Shadows And Summonings|Unbound"),
    ("Inselweber", 1, "Beneath Her Eyes|Dust's Dominion|Tethra Jahrak"),
    ("Albrechts Labore", 1, "Murum Vull|No God Above Knowledge|Platform 7|Sanctum Anatomica|See It In The Flesh|The Fragmented|The Master Returns|Vashtav|Yara Jeliira"),
    ("Granum-Void", 1, "Entwined Forever"), ("Corpus-Schiffe", 1, "Granum Void"), ("Quest „Das Opfer“", 2, "Your Creator"), ("Quest „Das Opfer“ ", 3, "To Take Its Pain Away"), ("Quest „Ruf der Tempestarii“", 2, "Sleeping In The Cold Below"),
    ("Ebenen und Orbis-Tal nach dem Neuen Krieg", 1, "For Narmer|Hybrid Abominations|Sunkiller"), ("Kahls Aufträge", 1, "Final Stand|Hold The Line|Skybreak|Steel Horizon"),
    ("Aufstieg", 1, "Angels Requiem|Final Ascent"), ("Tiefminen", 1, "The Circle|Roots and Fruits|Life in Decay"), ("Abgründigkeit", 1, "Decrypted|Roses from the Abyss|The Cardinal Calls"),
    ("Perita-Rebellion", 1, "Deepest Dark|Flowers Fall|Ironclad|Executor|The Unremembered|His Light|Lullaby of the Manifold|Lullaby of the Manifold: Adis's Lament|Lullaby of the Manifold: Dusk"),
    ("Fornax", 1, "Dream|Hypnotic Minds|Iron Hand|Jokers Wild|Lifeline|Lullaby of the Hunra|Nobody|The Charm|The Hunt|Two Bullets In the Chamber|View From The Top"), ("Perita", 1, "Sump"),
]


def load_pkg(folder):
    names = ["dict.de", "ExportKeys", "ExportCodex", "ExportRegions"]
    if folder:
        return {n: json.load(open(os.path.join(folder, n + ".json"), encoding="utf-8")) for n in names}
    meta = json.load(urllib.request.urlopen(f"https://registry.npmjs.org/{PKG}/latest"))
    tar = tarfile.open(fileobj=io.BytesIO(urllib.request.urlopen(meta["dist"]["tarball"]).read()))
    return {n: json.load(tar.extractfile(f"package/{n}.json")) for n in names}


def main():
    out = sys.argv[1] if len(sys.argv) > 1 else "data"
    p = load_pkg(sys.argv[2] if len(sys.argv) > 2 else None)
    de, keys, codex, regions = p["dict.de"], p["ExportKeys"], p["ExportCodex"], p["ExportRegions"]
    items = {i["name"]: i["id"] for i in json.load(open(os.path.join(out, "items.json"), encoding="utf-8"))["items"]}
    ids = {q["id"] for q in QUESTS}
    by_key, quests = {}, []
    for q in QUESTS:
        q = dict(q)
        for r in q["req"]:
            assert r in ids, (q["id"], r)
        key = q.pop("key")
        full = next((k for k in keys if key and k.endswith("/" + key)), None)
        assert full or not key, key
        name = de.get(keys[full]["name"]) if full else q.pop("de")
        q.pop("de", None)
        q["n"] = "Erwachen" if name == "ERWACHEN" else name
        if full:
            by_key[full] = q["id"]
        fr = q.pop("frame", None)
        if fr:
            q["frame"] = fr
            if fr in items:
                q["item"] = items[fr]
            else:
                print("Kein Item für Frame", fr)
        quests.append({k: v for k, v in q.items() if v not in ("", [], None)})
    nodes = {n: by_key[r["questReq"]] for n, r in regions.items() if r.get("questReq") in by_key}

    lf = codex["loreFragments"]
    short = lambda k: k.split("/Fragments/")[1]
    used, ceph = set(), []
    for pl, names in CEPH.items():
        lst = []
        for x in names.split():
            k = f"/Lotus/Types/Lore/Fragments/{x if 'Fragment' in x else x + 'FragmentA'}"
            used.add(k)
            lst.append({"id": short(k), "n": de[lf[k]["name"]], "c": lf[k]["reqScans"]})
        ceph.append({"p": PLANET[pl], "l": lst})
    series = []
    for s in SERIES:
        s = dict(s)
        d = s.pop("dir")
        l = []
        for k, v in lf.items():
            if f"/Fragments/{d}/" not in k:
                continue
            used.add(k)
            n = re.sub(r"^(Mem Fragment: |Fragment: |Albrechts Notizen - )", "", de[v["name"]]).replace('"', "")
            l.append({"id": short(k), "n": n, "c": PARTS.get(d, v["reqScans"])})
        assert l, d
        series.append({**s, "l": l})
    rest = [k for k in lf if k not in used and "LoreCard" not in k and "Music" not in k]
    assert not rest, rest
    data = {
        "stand": STAND, "arcs": ARCS, "quests": quests, "timeline": TIMELINE, "nodes": nodes, "syn": SYN, "statm": STATM, "begun": BEGUN,
        "ceph": ceph, "series": series,
        "prex": [{"n": n, "w": w, **({"item": items[n]} if n in items else {})} for n, w in PREX],
        "fighter": [{"p": PLANET[k], "l": v.split()} for k, v in FIGHTER.items()],
        "songs": [{"p": a.strip(), "c": c, "l": l.split("|")} for a, c, l in SONGS],
    }
    with open(os.path.join(out, "lore.json"), "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    print(len(quests), "Quests,", sum(len(x["l"]) for x in ceph) + sum(len(s["l"]) for s in series), "Fragmente,", len(PREX), "Prex,", sum(len(s["l"]) for s in data["songs"]), "Lieder,", len(nodes), "Knoten")


if __name__ == "__main__":
    main()
