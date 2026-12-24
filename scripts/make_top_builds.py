"""Erzeugt data/top-builds.json: die beliebtesten Overframe-Builds für Toms Frames und Lieblingswaffen.

Rohdaten: einmalig am 12.12.2026 in Toms Browser von overframe.gg gelesen (Build-API + Item-Seiten, Sortierung
nach Punkten). Overframe ist aus der Cloud nicht erreichbar, deshalb stehen die Rohdaten hier im Skript.
Je Build: Slot-Nummer:Overframe-Mod-ID:Rang:Polarität. Notizen und Titel sind eigene deutsche Kurzfassungen.
In Texten wird {Fähigkeit EN} durch den offiziellen deutschen Namen (data/abilities.json) und [Mod EN] durch den
deutschen Mod-Namen (data/mods.json) bzw. Arkana-Namen (data/arcanes.json) ersetzt.
Aufruf: python scripts/make_top_builds.py
"""
import json
import re

FETCHED = "2026-12-12"
# Overframe-Polaritäten (aus Builds mit passender Polarität abgeleitet)
POL = {1: "Madurai", 2: "Vazarin", 3: "Naramon", 4: "Zenurik", 5: "Unairu", 6: "Penjaga", 8: "Umbra", 9: "Universal"}

MODS = dict(l.split("|", 1) for l in """64|Coaction Drift
65|Cunning Drift
67|Power Drift
77|Gaseous Quake
80|Resonance
83|Eternal War
84|Hysterical Assault
88|Ore Gaze
89|Path of Statues
101|Healing Flame
104|Exothermic
110|Chromatic Blade
111|Razorwing Blitz
113|Icy Avalanche
116|Freeze Force
117|Hall of Malevolence
118|Total Eclipse
122|Larva Burst
124|Pacifying Bolts
125|Mind Freak
126|Assimilate
130|Irradiating Disarm
133|Magnetized Discharge
141|Rift Torrent
143|Primal Rage
144|Shield of Shadows
145|Despoil
148|Creeping Terrify
157|Teleport Rush
163|Viral Tempest
164|Pilfering Swarm
166|Tidal Impunity
174|Iron Shrapnel
176|Ironclad Charge
180|Venom Dose
189|Vampire Leech
190|Abating Link
192|Capacitance
199|Energy Transfer
299|Brief Respite
300|Growing Power
303|Corrosive Projection
308|Physique
312|Steel Charge
322|Sprint Boost
327|Quickening
335|Volcanic Edge
337|Vicious Frost
338|Virulent Scourge
345|Blood Rush
346|Body Count
347|Weeping Wounds
349|Primed Fury
352|Primed Reach
358|Organ Shatter
360|Condition Overload
361|Shocking Touch
401|Scorch
402|Lethal Torrent
403|Frostbite
405|Pistol Pestilence
413|Primed Target Cracker
415|Primed Pistol Gambit
416|Primed Heated Charge
417|Primed Pistol Ammo Mutation
425|Hornet Strike
433|Deep Freeze
443|Lethal Momentum
445|Steady Hands
582|Critical Delay
583|Heavy Caliber
584|Vile Acceleration
588|High Voltage
589|Thermite Rounds
590|Hammer Shot
591|Rime Rounds
592|Malignant Force
609|Primed Bane of Grineer
611|Primed Cryo Rounds
620|Sinister Reach
624|Point Strike
625|Vital Sense
626|Serration
636|Split Chamber
673|Augur Pact
676|Augur Message
677|Augur Reach
678|Augur Secrets
684|Gladiator Resolve
688|Hunter Munitions
690|Hunter Adrenaline
693|Umbral Vitality
694|Umbral Fiber
695|Umbral Intensify
696|Vigilante Armaments
699|Vigilante Supplies
701|Vigilante Vigor
706|Critical Deceleration
711|Scattering Inferno
712|Frigid Blast
713|Toxic Barrage
721|Repeater Clip
723|Primed Ravage
725|Primed Shotgun Ammo Mutation
736|Incendiary Coat
738|Shotgun Barrage
766|Spring-Loaded Blade
789|Constitution
790|Narrow Minded
791|Fleeting Expertise
792|Blind Rage
793|Transient Fortitude
794|Overextended
800|Primed Continuity
801|Primed Sure Footed
802|Primed Flow
805|Streamline
806|Stretch
807|Intensify
811|Natural Talent
813|Aviator
824|Vitality
831|Equilibrium
833|Quick Thinking
837|Fast Deflection
839|Rush
841|Lightning Dash
844|Health Conversion
845|Ice Spring
847|Mobilize
851|Toxic Flight
853|Tempo Royale
867|Crossing Snakes
884|Shimmering Blight
891|Reaping Spiral
900|Sovereign Outcast
1407|Primed Expel Grineer
1418|Mecha Empowered
1419|Mecha Pulse
1429|Vigorous Swap
1430|Rolling Guard
1431|Adaptation
2156|Arcane Guardian
2157|Arcane Avenger
2161|Arcane Aegis
2162|Arcane Grace
2174|Arcane Fury
2176|Arcane Velocity
2186|Arcane Strike
2206|Arcane Arachne
2207|Arcane Energize
2210|Arcane Eruption
2295|Molecular Fission
2296|Spectrosiphon
2383|Amalgam Barrel Diffusion
2384|Amalgam Serration
2468|Teeming Virulence
2721|Arcane Pistoleer
2727|Combat Discipline
2729|Aerodynamic
2883|Primed Smite Grineer
4243|Reactive Storm
4286|Preparation
4325|Catapult
4353|Primed Cleanse Grineer
4612|Rubble Heap
4969|Primed Smite Orokin
4994|Carnis Mandible
4995|Carnis Stinger
5000|Saxum Spittle
5256|Blending Talons
5257|Thrall Pact
5330|Primed Fulmination
5401|Primed Chilling Grasp
5459|Hearty Nourishment
5505|Primary Merciless
5508|Secondary Merciless
5517|Galvanized Diffusion
5518|Galvanized Shot
5520|Galvanized Chamber
5521|Galvanized Aptitude
5522|Galvanized Hell
5523|Galvanized Acceleration
5525|Galvanized Savvy
5609|Champion's Blessing
5610|Swift Bite
5750|Biting Frost
5751|Thermal Transfer
5762|Molt Efficiency
5866|Molt Augmented
5867|Cascadia Flare
5921|Archon Continuity
5922|Archon Stretch
5923|Archon Intensify
5924|Archon Vitality
5925|Archon Flow
5981|Arcane Blessing
6057|Shattered Storm
6058|Cathode Current
6059|Mesmer Shield
6065|Arcane Steadfast
6140|Arcane Reaper
6223|Ulfrun's Endurance
6224|Shadow Haze
6284|Catalyzing Shields
6353|Melee Influence
6355|Discipline's Merit
6370|Accelerated Isotope
6377|Precision Intensify
6441|Primed Redirection
6478|Primed Convulsion
6483|Valence Formation
6486|Recrystalize
6488|Parasitic Vitality
6490|Divine Retribution
6491|Elusive Retribution
6559|Dark Propagation
6560|Arcane Ice Storm
6563|Arcane Battery
6564|Secondary Fortifier
6567|Pistol Elementalist
6669|Gastro
6745|Prey of Dynar
6836|Galvanized Steel
6851|Galvanized Elementalist
7176|Arcane Truculence
7177|Arcane Bellicose
7178|Arcane Camisado
7182|Arcane Impetus
7183|Arcane Crepuscular
7186|Summoner's Wrath
7187|Worthy Comradery
7190|Magnetic Might
7192|Magnetic Capacity
7265|Conductive Sphere
7270|Arcane Universal Fallout
7396|Prismatic Companion
7398|Razor Mortar
7574|Arcane Persistence
7575|Arcane Expertise
7576|Arcane Circumvent
7581|Arcane Concentration
8004|Arcane Sculptor
8071|Cold Front
8155|Caustic Fortuity
8157|Sensate Shot
8190|Arcane Thermodynamic""".splitlines())

# kind: f = Warframe (9 Aura, 10 Exilus, 11-12 Arkana), g = Schusswaffe (9 Exilus, 10 Arkana),
#       m = Nahkampf (9 Haltung, 10 Exilus, 11 Arkana)
# (Schlüssel, Item, Art, Overframe-Pfad, Punkte, Forma, Slots, Titel DE, Notiz DE)
B = [
 ("ash", "Ash", "f", "196845/ash-prime/wrathful-blades-ash-red-crit-bladestorm-melee-platform-one-shot-levelcap", 1696, 3,
  "1:695:10:0 2:157:3:0 3:806:5:3 4:793:10:1 5:831:10:3 6:802:10:3 7:790:10:2 8:800:10:1 9:312:5:1 10:4286:8:0 11:7183:5:0 12:2174:5:0",
  "{Blade Storm} mit roten Krits",
  "{Blade Storm} ist seit 2025 eine erhabene Fähigkeit: Die Schattenklone nutzen deine Nahkampf-Mods, deshalb Stahlladung als Aura. Mit {Smoke Screen} unsichtbar werden, das stärkt Arkana: Dämmerung. Funktioniert bis Stufe-Obergrenze."),
 ("atlas", "Atlas", "f", "205455/atlas-prime/infinite-fists-of-ore-atlas-casual-solo-tank-and-loot-non-endurance", 470, 1,
  "1:792:10:1 2:802:10:3 3:88:3:0 4:794:5:2 5:89:3:0 6:4612:3:0 7:5922:10:3 8:1431:10:0 9:312:5:1 10:65:5:0 11:5981:5:0 12:5866:5:0",
  "Endlose Erz-Fäuste: entspannt farmen",
  "Lockerer Solo-Build für Überleben und Ressourcen-Farmen: {Landslide} schlagen, mit [Path of Statues] und [Ore Gaze] versteinerte Gegner lassen mehr Beute fallen. [Rubble Heap] hält die Rüstung oben. Für normale Stufen gedacht, nicht für stundenlanges Überleben."),
 ("banshee", "Banshee", "f", "206953/banshee-prime/silent-assassin-evade-banshee-rework-update-2026", 820, 4,
  "1:695:10:0 2:80:3:4 3:790:10:2 4:792:10:1 5:794:5:0 6:802:10:3 7:831:10:3 8:800:10:1 9:7187:5:9 10:847:3:0 11:5866:5:0 12:7183:5:0",
  "Lautlose Assassine (nach Rework 2026)",
  "Allround-Banshee nach dem Rework: {Sonar} mit [Resonance] markiert Schwachstellen für riesigen Waffenschaden, {Silence} sorgt für Ruhe. Bequem und überlebensstark, gut für alle Missionen."),
 ("banshee-quake", "Banshee", "f", "382364/banshee-prime/gas-nuke-banshee-gaseous-quake-update-2026", 129, 2,
  "1:677:5:0 2:80:3:0 3:77:3:0 4:792:10:1 5:806:5:0 6:676:5:3 7:794:5:2 8:800:10:1 9:303:5:9 10:65:5:0 11:7581:5:0 12:8004:5:0",
  "Gas-Beben: {Sound Quake}-Nuke",
  "Die alte Banshee-Art: stehen bleiben und {Sound Quake} kanalisieren. Mit Nokkos Lichthaube aus dem Helminth und Arkana: Bildhauer gewinnt man mehr Energie, als das Beben verbraucht. Gut für Überleben und Verteidigung."),
 ("baruuk", "Baruuk", "f", "402137/baruuk-prime/endless-fist-steel-path-baruuk-non-helminth-and-variants", 1089, 3,
  "1:4243:3:0 2:6377:5:0 3:802:10:3 4:794:5:2 5:6491:3:0 6:792:10:1 7:831:10:3 8:800:10:1 9:299:5:9 10:65:3:3 11:2174:5:0 12:5866:5:0",
  "Endlose Faust (Stahlpfad)",
  "Alles dreht sich um {Serene Storm}: [Reactive Storm] gibt den Faustschlägen Status, [Elusive Retribution] füllt die Zurückhaltung schneller. Ohne Helminth spielbar."),
 ("caliban", "Caliban", "f", "889067/caliban-prime/the-razor-storm-caliban-general-use-sp-and-endurance-non-helminth-and-helminth-options", 979, 5,
  "1:695:10:0 2:7398:3:4 3:792:10:1 4:800:10:1 5:802:10:3 6:5922:10:3 7:793:10:1 8:1430:10:2 9:7186:5:9 10:64:5:0 11:5866:5:0 12:7178:5:0",
  "Klingensturm-Beschwörer",
  "Allround-Caliban für Sternenkarte und Stahlpfad: {Lethal Progeny} ruft Ortholysten, [Razor Mortar] macht den {Razor Gyre} zur Kampfmaschine. Beschwörer-Zorn verstärkt die Begleiter."),
 ("chroma", "Chroma", "f", "2663/chroma-prime/high-strength-profit-taker-eidolons", 1795, 3,
  "1:678:5:3 2:793:10:1 3:792:10:1 4:800:10:1 5:695:10:0 6:693:10:0 7:1431:10:2 8:789:3:3 9:312:5:1 10:67:5:4 11:2162:5:0 12:2156:5:0",
  "Hohe Stärke: Profit-Taker und Eidolons",
  "Viel Stärke für {Vex Armor} und {Elemental Ward}: Waffen machen enormen Schaden, Chroma steckt viel ein. Klassiker für Eidolon-Jagd und Profit-Taker."),
 ("citrine", "Citrine", "f", "1064112/citrine-prime/crystal-queen-citrine-prime-general-use-weapon-platform-and-companion-dps", 261, 3,
  "1:6486:3:0 2:7396:3:0 3:831:10:3 4:792:10:1 5:802:10:3 6:5921:10:1 7:5922:10:3 8:6284:3:2 9:303:5:3 10:847:3:0 11:7182:5:0 12:7581:5:0",
  "Kristallkönigin: Waffen- und Begleiter-Plattform",
  "Citrine stärkt Waffen und Begleiter. Überleben über Schild-Gating: [Catalyzing Shields] erzwingt immer die volle Schutzzeit, also regelmäßig Fähigkeiten wirken."),
 ("cyte09", "Cyte-09", "f", "766794/cyte-09/3-forma-cyte-09-deadeye-reverb-steel-path-endurance-solo", 637, 3,
  "1:806:5:0 2:678:5:0 3:800:10:1 4:792:10:1 5:802:10:3 6:790:10:2 7:794:5:0 8:5923:10:1 9:7187:5:1 10:67:5:0 11:7183:5:0 12:2207:5:0",
  "Scharfschütze für Stahlpfad",
  "Kopfschuss-Build: Würdige Kameradschaft gibt der Gruppe Krit-Chance auf Schwachstellen, {Evade} hält dich unsichtbar. Für Solo und lange Stahlpfad-Runden."),
 ("dante", "Dante", "f", "638612/dante/infernal-symphony-general-use-dante-slash-nuke-dps-buff-non-helminth-and-variants", 2356, 5,
  "1:695:10:0 2:831:10:3 3:800:10:1 4:792:10:1 5:789:3:3 6:802:10:3 7:676:5:3 8:5922:10:3 9:303:5:9 10:4286:7:0 11:7581:5:0 12:7182:5:0",
  "Höllensinfonie: Schnitt-Nuke",
  "Allround-Dante ohne Helminth: {Noctua} macht Schaden, {Dark Verse} und {Light Verse} abwechselnd sprechen, dann {Final Verse} für die Tragödie. Stark auch im Stahlpfad."),
 ("ember-meteor", "Ember", "f", "4628/ember-prime/ember-prime-meteors-from-hell-rework-ember-old-blood", 757, 6,
  "1:695:10:0 2:693:10:0 3:802:10:3 4:101:3:4 5:104:3:4 6:791:5:3 7:793:10:1 8:800:8:1 9:300:5:1 10:67:5:4 11:2207:3:0 12:2210:3:0",
  "Meteore aus der Hölle",
  "Einfach und stark: 2 ({Immolation}) für Schutz, 3 ({Fire Blast}) mit [Healing Flame] gegen Rüstung und für Heilung, dann {Inferno} spammen. [Exothermic] lässt Inferno mehr Feuer verteilen. Ideal für Überleben und Verteidigung."),
 ("ember-gloom", "Ember", "f", "229524/ember-prime/the-slow-cooker-gloom-ember", 566, 4,
  "1:104:3:0 2:101:3:0 3:791:5:3 4:6284:3:2 5:793:10:1 6:806:5:0 7:802:10:3 8:800:10:1 9:299:5:9 10:65:5:0 11:2207:5:0 12:5866:5:0",
  "Schmortopf: Ember mit Düsternis",
  "Braucht Sevagoths Düsternis im Helminth: Gegner werden extrem langsam, Embers Niederwurf-Effekte halten ewig. Schild-Gating mit [Catalyzing Shields] statt Tank."),
 ("equinox-switch", "Equinox", "f", "212520/equinox-prime/day-and-night-sleep-nuke-switch-equinox-steel-path", 1167, 2,
  "1:791:5:0 2:831:10:3 3:806:5:0 4:677:5:0 5:802:10:3 6:199:3:0 7:1430:10:2 8:794:5:2 9:303:5:3 10:65:5:0 11:2161:5:0 12:5866:5:0",
  "Tag und Nacht: Schlafen und Nuken",
  "In der Nachtform mit {Rest & Rage} alles einschläfern und mit {Mend & Maim} Schilde laden, dann in die Tagform wechseln und den gespeicherten Schaden entladen. [Energy Transfer] gibt beim Wechsel Energie."),
 ("excal-umbra", "Excalibur Umbra", "f", "69649/excalibur-umbra/excalibur-umbra-steel-path-endgame-and-level-cap-guaranteed-red-criticals-on-exalted-blade", 2579, 3,
  "1:800:10:1 2:793:10:1 3:1430:10:2 4:110:3:0 5:802:10:3 6:693:10:8 7:695:10:8 8:694:10:8 9:312:5:1 10:67:5:0 11:2174:5:0 12:2186:5:0",
  "{Exalted Blade} mit roten Krits",
  "Klinge ziehen und draufhauen, dabei laufen, springen, rollen. [Chromatic Blade] gibt der Klinge Element-Schaden. Für Stahlpfad und Stufen-Obergrenze."),
 ("follie", "Follie", "f", "1000777/follie/shadow-arts-follie-general-use-and-variants", 282, 6,
  "1:6377:5:1 2:794:5:0 3:800:10:1 4:5922:10:3 5:792:10:1 6:831:10:3 7:5925:10:3 8:6284:3:2 9:299:5:9 10:4286:8:0 11:8004:5:0 12:7581:5:0",
  "Schattenkünste: Allround",
  "Seit Juni 2026 löst {Shadowgraph} Arkana: Bildhauer aus und setzt die Effizienz auf 175 %. Deshalb geht viel Reichweite und Stärke trotz niedriger Effizienz."),
 ("frost", "Frost", "f", "218072/frost-prime/surging-avalanche-100-armor-strip-red-crit-breach-surge-frost-general-use-endurance", 1488, 3,
  "1:5750:3:0 2:113:3:0 3:116:3:0 4:5925:10:3 5:794:5:2 6:792:10:1 7:677:5:0 8:831:10:3 9:303:5:9 10:8071:3:0 11:7176:5:0 12:8004:5:0",
  "Lawine: 100 % Rüstung weg",
  "{Avalanche} entfernt die Rüstung komplett, [Biting Frost] erhöht den Waffenschaden auf eingefrorene Gegner. Überleben über Schild-Gating und viel Kontrolle durch Kälte."),
 ("gara", "Gara", "f", "204674/gara-prime/glass-storm-gara-non-helminth-hybrid-lash-splinter-storm", 1588, 4,
  "1:6057:3:0 2:2296:3:0 3:6284:3:2 4:800:10:1 5:802:10:3 6:5922:10:3 7:794:5:2 8:792:10:1 9:299:5:9 10:845:10:0 11:8004:5:0 12:5866:5:0",
  "Glassturm ohne Helminth",
  "{Shattered Lash} mit [Shattered Storm] und Nahkampf: Einfluss räumt ganze Bereiche, {Splinter Storm} schützt. Alle eigenen Fähigkeiten, kein Helminth nötig."),
 ("garuda", "Garuda", "f", "314683/garuda-prime/the-slow-bleed-gloom-garuda-for-general-use-steel-path-endurance-levelcap", 1250, 4,
  "1:802:10:3 2:793:10:1 3:806:5:3 4:677:5:3 5:800:10:1 6:695:10:0 7:6284:3:2 8:5256:3:0 9:303:5:3 10:67:5:0 11:5866:5:0 12:2206:5:0",
  "Langsames Ausbluten mit Düsternis",
  "Seit dem Passiv-Umbau zählen Kills statt fehlender Gesundheit. Mit Sevagoths Düsternis im Helminth heilt Garuda sich und verlangsamt alles, [Blending Talons] gibt Unsichtbarkeit."),
 ("gauss", "Gauss", "f", "591347/gauss-prime/electromagnetic-accelerator-general-use-sp-gauss-hybrid-weapon-platform-sunder-nuke", 1989, 0,
  "1:806:5:0 2:805:5:0 3:5751:3:0 4:5924:0:2 5:831:10:0 6:802:10:3 7:677:5:0 8:800:10:1 9:322:5:3 10:839:5:3 11:6560:5:0 12:7581:5:0",
  "Waffen-Plattform mit {Thermal Sunder}",
  "Kalter {Thermal Sunder} hält Gegner fest und baut {Redline} auf, heißer entfernt Rüstung. [Thermal Transfer] gibt der Gruppe Element-Schaden. Ohne Forma spielbar."),
 ("grendel", "Grendel", "f", "547378/grendel-prime/the-eternal-hunger-pulverize-regurgitate-dps-grendel-non-helminth", 615, 6,
  "1:695:10:8 2:693:10:0 3:690:5:1 4:792:10:1 5:694:10:0 6:5459:3:4 7:6669:3:4 8:802:10:3 9:300:5:9 10:4325:0:4 11:7574:5:0 12:7177:5:0",
  "Ewiger Hunger: {Regurgitate}-Schaden",
  "Gegner mit {Feast} schlucken, {Nourish} für Virus-Status und Energie, dann {Regurgitate} für den Schaden. Tank über Rüstung und Arkana: Beständigkeit."),
 ("gyre", "Gyre", "f", "935597/gyre-prime/flux-dancer-gyre-steel-path-aoe-weapon-platform-passive-shield-gate", 873, 3,
  "1:7265:3:4 2:6058:3:0 3:794:5:2 4:6284:3:2 5:701:5:0 6:837:5:0 7:5922:10:3 8:792:10:1 9:303:5:3 10:841:10:0 11:2161:5:0 12:7576:5:0",
  "Fluss-Tänzerin: Flächenschaden",
  "{Arcsphere} mit [Conductive Sphere] und {Cathode Grace} mit [Cathode Current]: viel Elektrizität und Krits für Waffen. Überleben über Schild-Gating, das sich passiv auslöst."),
 ("hydroid", "Hydroid", "f", "276457/hydroid-prime/surging-tempest-hydroid-tempest-barrage-nuke-loot-general-use-steel-path-casual-or-endurance", 1386, 2,
  "1:164:3:0 2:163:3:0 3:166:3:0 4:831:10:3 5:793:10:1 6:802:10:3 7:6284:3:2 8:800:10:1 9:299:5:9 10:67:5:0 11:2161:5:0 12:5866:5:0",
  "Beute-Hydroid mit {Tempest Barrage}",
  "Perfekt für Überleben: [Pilfering Swarm] lässt aus {Tentacle Swarm} mehr Beute fallen, [Viral Tempest] verteilt Virus, {Tidal Surge} macht unverwundbar."),
 ("inaros", "Inaros", "f", "59179/inaros-prime/anubis-god-of-death-immortal-jackal", 987, 5,
  "1:831:10:0 2:844:5:2 3:1431:10:2 4:5922:10:3 5:800:10:1 6:694:10:8 7:693:10:8 8:695:10:8 9:308:5:2 10:64:5:3 11:6140:5:0 12:2156:5:0",
  "Unsterblicher Schakal",
  "Zu Missionsbeginn mit {Scarab Shell} Rüstung aufbauen, Gesundheit hält dich am Leben. Sehr einsteigerfreundlicher Tank."),
 ("lavos", "Lavos", "f", "816058/lavos-prime/full-mecha-alchemist-lavos-explosive-fumes-heat-gas-catalyze-nuke-casual-tank", 785, 5,
  "1:794:5:0 2:1431:10:2 3:792:10:1 4:5610:3:0 5:6483:3:4 6:1419:3:0 7:5921:10:1 8:5924:10:2 9:1418:5:9 10:65:5:0 11:7182:5:0 12:5981:5:0",
  "Mecha-Alchemist: {Catalyze}-Nuke",
  "Mecha-Set und Archon-Mods: {Catalyze} mit Hitze und Gas schießt durch Wände und verteilt Status. Lavos braucht keine Energie, nur Abklingzeiten. Lockerer Tank."),
 ("limbo", "Limbo", "f", "226227/limbo-prime/dual-surge-limbo-rift-torrent-breach-surge-dps-solo-steel-path", 729, 3,
  "1:1430:10:2 2:802:10:3 3:792:10:1 4:831:10:3 5:794:5:0 6:806:5:0 7:141:3:0 8:800:10:1 9:299:5:9 10:801:10:2 11:5762:5:0 12:5866:5:0",
  "Doppelte Woge: Schaden-Limbo",
  "[Rift Torrent] verstärkt Waffenschaden im Riss, zusammen mit Wisps Refraktionswoge aus dem Helminth entstehen riesige Funken-Treffer. Solo-Build für Stahlpfad."),
 ("loki", "Loki", "f", "872/loki-prime/easy-mode-on", 388, 2,
  "1:130:3:0 2:806:5:3 3:794:5:2 4:800:10:1 5:833:5:0 6:789:3:3 7:802:10:3 8:790:10:2 9:303:5:3 10:65:5:0 11:2174:3:0 12:2186:3:0",
  "Einfacher Modus an",
  "Lange {Invisibility} für Spionage und Überleben, {Radial Disarm} mit [Irradiating Disarm] nimmt Gegnern die Waffen und verwirrt sie. Simpel und sicher."),
 ("mag", "Mag", "f", "245783/mag-prime/the-mag-bible-archon-shards-optional", 1594, 4,
  "1:133:3:0 2:793:10:1 3:794:5:2 4:806:5:3 5:811:3:0 6:695:10:0 7:805:5:3 8:800:10:1 9:299:5:4 10:801:10:2 11:8190:5:0 12:7581:5:0",
  "Die Mag-Bibel",
  "{Magnetize}-Blasen mit [Magnetized Discharge] sammeln Gegner und Schaden, {Polarize} zieht Rüstung und Schilde ab. Archon-Scherben sind optional."),
 ("mirage", "Mirage", "f", "191180/mirage-prime/total-malevolence-mirage-dual-augment-max-dps-weapon-platform-solo-steel-path", 2106, 1,
  "1:117:3:0 2:837:5:0 3:701:5:0 4:792:10:1 5:118:3:0 6:1430:10:2 7:6284:3:2 8:790:10:2 9:303:5:3 10:847:3:0 11:2161:5:0 12:5866:5:0",
  "Doppel-Augment: maximaler Waffenschaden",
  "[Hall of Malevolence] und [Total Eclipse] zusammen: Die Klone aus {Hall of Mirrors} profitieren auch von {Eclipse}. Sehr starke Waffen-Plattform, nur 1 Forma."),
 ("nekros-nekromancer", "Nekros", "f", "778/nekros-prime/the-nekromancer", 2987, 5,
  "1:144:3:4 2:800:10:1 3:792:10:1 4:145:3:0 5:831:10:3 6:802:10:3 7:1430:10:2 8:794:5:2 9:299:5:4 10:801:10:0 11:5866:5:0 12:5981:5:0",
  "Der Nekromant: Tank und Beute",
  "{Shadows of the Dead} mit [Shield of Shadows] nimmt dir Schaden ab, {Desecrate} mit [Despoil] kostet Gesundheit statt Energie und bringt doppelte Beute. Der Klassiker für Überleben."),
 ("nekros-reaper", "Nekros", "f", "212471/nekros-prime/reaper-of-shadows-nekros-general-use-steel-path-looting", 1304, 4,
  "1:792:10:1 2:794:5:0 3:806:5:0 4:148:3:0 5:802:10:3 6:800:10:1 7:831:10:3 8:1430:10:2 9:299:5:9 10:801:10:2 11:7178:5:0 12:2161:5:0",
  "Schattenschnitter: Stahlpfad-Beute",
  "Aktiverer Nekros mit Schild-Gating für Stahlpfad: {Terrify} mit [Creeping Terrify] verlangsamt und schwächt Rüstung, {Desecrate} für die Beute."),
 ("nezha", "Nezha", "f", "226443/nezha-prime/divine-shield-lotus-general-use-and-endurance-steel-path-nuke-infinite-energy", 910, 1,
  "1:806:5:0 2:791:5:0 3:792:10:1 4:802:10:3 5:677:5:0 6:6490:3:0 7:794:5:2 8:831:10:3 9:303:5:3 10:65:5:0 11:6065:5:0 12:5866:5:0",
  "Göttlicher Lotus: Nuke und Energie",
  "{Divine Spears} mit [Divine Retribution] und einer Status-Waffe: festgesetzte Gegner bekommen deinen Schaden in großer Reichweite. Schildraub von Hildryn aus dem Helminth ist ideal."),
 ("nidus", "Nidus", "f", "216805/nidus-prime/critical-infestation-nidus-general-use-steel-path-arcane-persistence", 1740, 4,
  "1:2468:3:0 2:6488:3:0 3:122:3:0 4:806:5:0 5:690:5:1 6:5921:10:1 7:794:5:2 8:792:10:1 9:303:5:9 10:851:10:3 11:7574:5:0 12:7177:5:0",
  "Kritischer Befall",
  "{Virulence} spammen, um Mutationsstapel zu sammeln, [Teeming Virulence] gibt Primärwaffen Krit-Chance. {Larva} gruppiert, {Parasitic Link} macht immun gegen Status."),
 ("nokko", "Nokko", "f", "909054/nokko/fantastic-funguy-nokko-sporespring-nuke-steel-path-general-use-levelcap", 958, 5,
  "1:677:5:0 2:695:10:0 3:802:10:3 4:793:10:1 5:792:10:1 6:806:5:3 7:794:5:2 8:5921:10:1 9:303:5:9 10:65:5:0 11:5866:5:0 12:7183:5:0",
  "Pilz-Nuke mit {Sporespring}",
  "Erst {Brightbonnet} wirken (Energie und Stärke), dann {Sporespring} für den Flächenschaden. {Stinkbrain} verteilt Virus und Schlaf."),
 ("nova", "Nova", "f", "2646/nova-prime/tanky-slow-fast-nova", 1445, 4,
  "1:789:3:3 2:676:5:0 3:2295:3:0 4:807:5:1 5:805:5:0 6:790:10:2 7:824:10:2 8:800:10:1 9:303:5:9 10:67:5:0 11:2162:5:0 12:2156:5:0",
  "Tanky Nova: langsam oder schnell",
  "{Molecular Prime} verlangsamt Gegner (oder beschleunigt sie bei negativer Stärke) und erhöht ihren erlittenen Schaden. {Null Star} schützt. Ohne teure Endgame-Mods."),
 ("nyx", "Nyx", "f", "213613/nyx-prime/control-and-assimilate-immortal-nyx-general-use-endurance-steel-path", 894, 1,
  "1:126:3:0 2:124:3:0 3:125:3:0 4:800:10:1 5:676:5:0 6:806:5:0 7:805:5:3 8:802:10:3 9:303:5:3 10:4286:8:0 11:5762:5:0 12:7270:5:0",
  "Unsterbliche Nyx mit [Assimilate]",
  "Seit dem Rework 2024 macht [Assimilate] Nyx bis zur Stufen-Obergrenze praktisch unsterblich, solange es läuft (über 6 Minuten). Dafür ist man langsamer unterwegs."),
 ("oberon", "Oberon", "f", "366383/oberon-prime/hallowed-fairy-king-oberon-smite-and-reckoning-nuke-sp-endurance", 830, 3,
  "1:695:10:0 2:794:5:2 3:792:10:1 4:677:5:0 5:806:5:3 6:831:10:3 7:802:10:3 8:800:10:1 9:299:5:4 10:67:5:0 11:7270:5:0 12:5866:5:0",
  "Feenkönig: {Smite} und {Reckoning}",
  "Seit dem Rework 2025 nimmt {Smite} einen Teil der aktuellen Gesundheit als Strahlung. Mit {Reckoning} als Flächen-Nuke stark bis in lange Stahlpfad-Runden."),
 ("octavia", "Octavia", "f", "208275/octavia-prime/octavia-general-use-afk-steel-path", 3372, 3,
  "1:1430:10:2 2:802:10:3 3:831:10:3 4:806:5:0 5:794:5:0 6:800:10:1 7:792:10:1 8:790:10:2 9:303:5:3 10:65:5:0 11:7183:5:0 12:5762:5:0",
  "AFK-Octavia (Stahlpfad)",
  "{Mallet} zieht Gegner an und vervielfacht ihren Schaden, {Metronome} hält dich fast dauerhaft unsichtbar. Hinstellen und laufen lassen, ideal für Verteidigung."),
 ("revenant", "Revenant", "f", "374539/revenant-prime/the-lich-king-revenant-general-use-endurance-steel-path-mesmer-tank-and-one-shot-reave", 4506, 5,
  "1:6059:3:4 2:5257:3:0 3:793:10:1 4:792:10:1 5:831:10:3 6:802:10:3 7:800:10:1 8:695:10:0 9:303:5:3 10:845:10:2 11:7581:5:0 12:5866:5:0",
  "Lich-König: unverwundbar mit {Mesmer Skin}",
  "Viel Stärke für viele Ladungen von {Mesmer Skin}: unverwundbar und immun gegen Status. {Reave} tötet Gegner in einem Zug. Optional Brüllen aus dem Helminth."),
 ("rhino", "Rhino", "f", "198760/rhino-prime/shield-of-iron-parasitic-armor-rhino-meme-iron-skin", 1541, 5,
  "1:176:3:4 2:844:5:2 3:793:10:1 4:800:10:1 5:174:0:0 6:695:10:0 7:792:10:1 8:6441:10:2 9:300:5:1 10:67:5:4 11:6563:5:0 12:7575:5:0",
  "Eisenschild: riesige {Iron Skin}",
  "Alles für die größte {Iron Skin}: hält früh bis mittel im Stahlpfad, ohne ständig neu zu wirken. Dazu ein brauchbares {Roar} für Waffenschaden."),
 ("saryn", "Saryn", "f", "207018/saryn-prime/venomous-spores-saryn-steel-path-spores-hybrid-general-use", 3074, 4,
  "1:695:10:0 2:800:10:1 3:180:3:0 4:6284:3:2 5:831:10:3 6:792:10:1 7:794:5:2 8:806:5:3 9:299:5:9 10:65:5:0 11:8004:5:0 12:5866:5:0",
  "Giftsporen: Allround-Saryn",
  "{Spores} verteilen und mit {Miasma} Rüstung abziehen, [Venom Dose] und {Toxic Lash} stärken Waffen. {Molt} für Tempo. Klassiker für Flächenschaden."),
 ("sevagoth", "Sevagoth", "f", "717054/sevagoth-prime/gloom-reaper-sevagoth-sp-general-use-nuke-crit-buff-slow-shadow", 1569, 4,
  "1:6224:3:0 2:6559:3:4 3:806:5:3 4:695:10:0 5:831:10:3 6:802:10:3 7:793:10:1 8:6284:3:2 9:299:5:9 10:67:5:0 11:5866:5:0 12:7581:5:0",
  "Düsterer Schnitter",
  "{Gloom} verlangsamt und heilt, {Reap} mit [Shadow Haze] gibt Krit-Chance, {Sow} mit [Dark Propagation] verteilt Schaden. Mit oder ohne {Exalted Shadow}."),
 ("titania", "Titania", "f", "28923/titania-prime/queen-of-the-fairies", 1657, 2,
  "1:789:3:3 2:792:10:1 3:790:10:2 4:676:5:0 5:805:5:3 6:800:10:1 7:695:10:0 8:111:3:0 9:2729:5:2 10:813:3:0 11:2721:5:0 12:2176:5:0",
  "Feenkönigin für alles",
  "Ein Build für jede Mission ohne Umbauen: {Razorwing} fliegen, die Diwata-Pistolen machen den Schaden, [Razorwing Blitz] macht dich schneller."),
 ("trinity", "Trinity", "f", "242612/trinity-prime/avenging-angel-trinity-weapon-platform-armor-strip-red-crits-champions-blessing", 1132, 1,
  "1:189:3:0 2:800:10:1 3:802:10:3 4:790:10:2 5:190:3:0 6:794:5:2 7:792:10:1 8:5609:3:0 9:2727:5:2 10:67:5:0 11:7581:5:0 12:2157:5:0",
  "Racheengel: Rüstung weg, rote Krits",
  "[Abating Link] entfernt Rüstung komplett, [Champion's Blessing] und Arkana: Rächer geben viel Krit-Chance. Trinity als Waffen-Plattform."),
 ("valkyr", "Valkyr", "f", "240225/valkyr-prime/rip-and-tear-valkyr-general-use-hysteria-dps-grouping", 1475, 3,
  "1:684:5:0 2:792:10:1 3:794:5:2 4:800:10:1 5:83:3:0 6:5923:10:1 7:806:5:0 8:690:5:1 9:303:5:9 10:84:3:0 11:6563:5:0 12:7574:5:0",
  "Zerreißen: {Hysteria}-Valkyr",
  "Dauerhaft in {Hysteria} bleiben und mit den Klauen kämpfen, {Rip Line} zum Herumschwingen und Gruppieren. [Eternal War] hält {Warcry} am Laufen."),
 ("vauban", "Vauban", "f", "273105/vauban-prime/galactic-immunisation-program-scaling-flechette-and-photon-strike-dps-one-shot-level-cap", 936, 6,
  "1:695:10:0 2:794:5:2 3:831:10:3 4:802:10:3 5:6284:3:2 6:5922:10:3 7:792:10:1 8:800:10:1 9:299:5:9 10:845:10:2 11:5866:5:0 12:8004:5:0",
  "Galaktisches Impfprogramm",
  "Flechette-Minen ({Minelayer}) und {Photon Strike} skalieren bis zur Stufen-Obergrenze. Arkana: Bildhauer setzt die Effizienz auf 175 %, deshalb trotz niedriger Effizienz spambar."),
 ("volt", "Volt", "f", "1338/volt-prime/focus-farming-the-quick-and-comfy-path", 2543, 2,
  "1:677:5:0 2:805:5:0 3:793:10:1 4:800:10:1 5:794:5:2 6:192:3:0 7:807:5:0 8:5922:10:3 9:303:5:3 10:65:5:0 11:2207:5:0 12:5866:5:0",
  "Fokus-Farmen: schnell und bequem",
  "{Discharge} mit [Capacitance] betäubt und tötet alles in der Nähe und gibt Schilde. Für Fokus-Farmen und als Hauptschaden in Angriffswellen."),
 ("voruna", "Voruna", "f", "1014145/voruna-prime/the-packmothers-hunt-ulfruns-descent-build", 419, 4,
  "1:6745:3:0 2:5921:10:1 3:6377:5:0 4:6223:3:0 5:802:10:3 6:792:10:1 7:831:10:3 8:806:5:3 9:303:5:3 10:65:5:0 11:7183:5:0 12:7182:5:0",
  "Jagd der Rudelmutter",
  "Ganz auf {Ulfrun's Descent} ausgelegt: Stärke ist alles, [Ulfrun's Endurance] und [Prey of Dynar] helfen dabei. Präzise Verstärkung stärkt nur die 4."),
 ("wisp", "Wisp", "f", "511102/wisp-prime/ravenous-wraith-nourish-wisp-sp-general-use-and-endurance-levelcap", 2227, 5,
  "1:695:10:0 2:678:5:0 3:676:5:0 4:831:10:3 5:792:10:1 6:1429:10:3 7:5922:10:3 8:800:10:1 9:7187:5:9 10:845:10:2 11:7581:5:0 12:7183:5:0",
  "Gieriger Geist: Wisp mit Nähren",
  "{Reservoirs} stärken dich und die Gruppe, {Breach Surge} kontrolliert, {Wil-O-Wisp} gibt Unverwundbarkeit. Grendels Nähren im Helminth für Energie und Virus."),
 ("wukong", "Wukong", "f", "1943/wukong-prime/mei-houwang-handsome-monkey-king", 1676, 5,
  "1:831:10:3 2:802:10:3 3:143:3:0 4:1431:10:0 5:5923:10:1 6:800:10:1 7:790:10:2 8:793:10:1 9:303:5:3 10:801:10:2 11:5981:5:0 12:2186:5:0",
  "Schöner Affenkönig",
  "{Celestial Twin} rufen, {Primal Fury} mit [Primal Rage] als Hauptwaffe nutzen, {Defy} zum Überleben. Wukong ist ohnehin schwer kleinzukriegen."),
 ("zephyr", "Zephyr", "f", "245043/zephyr-prime/hurricane-force-zephyr-general-use-steel-path-tornado-nuke-crowd-control-defense", 1040, 3,
  "1:794:5:0 2:831:10:3 3:802:10:3 4:5922:10:3 5:790:10:2 6:805:5:0 7:677:5:0 8:800:10:1 9:303:5:9 10:65:5:0 11:7581:5:0 12:7576:5:0",
  "Orkanstärke: {Tornado}-Nuke",
  "{Tornado} für Schaden und Kontrolle, {Turbulence} lenkt Geschosse ab. Besonders gut für Verteidigung, Ausgrabung und lange Überleben-Runden."),
 # Waffen
 ("ignis-wraith", "Ignis Wraith", "g", "798/ignis-wraith/pestilence-carrier", 3222, 4,
  "1:582:5:3 2:589:3:0 3:592:3:0 4:591:3:0 5:625:5:1 6:584:5:0 7:5521:10:2 8:5520:10:1 9:620:3:1 10:5505:5:0",
  "Seuchenträger",
  "Krit- und Status-Build mit Virus und Hitze: Der Flammenstrahl verteilt Status in der Fläche, [Sinister Reach] verlängert die Reichweite."),
 ("amprex", "Amprex", "g", "3567/amprex/amprex-critical-gun", 226, 5,
  "1:590:3:2 2:625:5:0 3:624:5:1 4:592:3:0 5:696:5:0 6:636:5:1 7:583:10:1 8:626:10:1",
  "Krit-Amprex",
  "Schwerer Krit-Build: Die Kettenblitze springen von Gegner zu Gegner, ideal gegen Gruppen. Teuer, aber hervorragende Kontrolle."),
 ("phantasma", "Phantasma", "g", "46733/phantasma/phantasma-general-use", 230, 3,
  "1:4353:10:1 2:711:3:0 3:736:5:3 4:721:5:1 5:712:3:0 6:713:3:0 7:5522:10:1 8:5525:10:2 9:5523:10:1 10:5505:5:0",
  "Allround-Phantasma",
  "Status-Build mit drei Elementen gegen die meisten Fraktionen. Das Fraktions-Mod je nach Gegner tauschen."),
 ("kuva-kohm", "Kuva Kohm", "g", "7523/kuva-kohm/kuva-vandalizer-kohm", 635, 5,
  "1:688:5:0 2:738:5:1 3:713:3:0 4:706:5:0 5:723:10:1 6:5401:10:2 7:5525:10:2 8:5522:10:1 9:725:10:3 10:5505:5:0",
  "Kuva-Zerstörer",
  "Hohe Feuerrate, die beim Dauerfeuer weiter steigt. [Hunter Munitions] sorgt für Schnitt-Blutungen, Galvanisierte Mods für Status und Mehrfachschuss."),
 ("torid", "Torid", "g", "472389/torid/torid-incarnon-corrosive-blast-and-variants", 3232, 5,
  "1:584:5:0 2:588:3:0 3:611:10:2 4:589:3:0 5:2384:10:1 6:582:5:3 7:625:5:1 8:5520:10:1 9:699:0:3 10:5505:5:0",
  "Torid Inkarnon: Korrosion und Explosion",
  "Im Inkarnon-Modus wird Torid zum Kettenstrahl mit kleiner Explosion am Einschlag. Korrosion entfernt Rüstung, Explosion trifft im Umkreis."),
 ("trumna-prime", "Trumna Prime", "g", "760013/trumna-prime/trumna-prime-general-use-and-variants", 770, 4,
  "1:584:5:3 2:7192:3:0 3:625:5:1 4:582:5:0 5:592:3:1 6:611:10:2 7:5520:10:1 8:2384:10:1 9:699:5:3 10:5505:5:0",
  "Allround mit Granate",
  "Kills mit dem Hauptfeuer laden eine riesige Granate auf, die du mit dem Alternativfeuer abschießt. Virus, Magnetismus und Hitze als Elemente."),
 ("tenora", "Tenora", "g", "45799/tenora/tenora-general-use", 22, 7,
  "1:609:10:1 2:688:5:1 3:611:10:2 4:592:3:0 5:625:5:1 6:624:5:0 7:5520:10:1 8:5521:10:2 9:699:5:3 10:5505:5:0",
  "Allround-Tenora",
  "Auf das Dauerfeuer ausgelegt, die Aufladung ist Bonus. Fraktions-Mod je nach Gegner tauschen."),
 ("laetum", "Laetum", "g", "315005/laetum/the-devouring-void-raw-non-crit-laetum-one-shot-steel-path", 4468, 6,
  "1:416:10:3 2:405:3:0 3:6478:10:3 4:673:5:0 5:6370:3:1 6:402:5:1 7:425:10:1 8:5517:10:1 9:443:3:1 10:6564:5:0",
  "Verschlingende Leere: Laetum ohne Krit",
  "Eine der stärksten Waffen im Spiel. 12 Kopfschüsse laden den Inkarnon-Modus, der im Stahlpfad mit einem Schuss tötet."),
 ("epitaph-prime", "Epitaph Prime", "g", "717490/epitaph-prime/pure-primer-quickshot-epitaph-viral-corro-bind", 926, 2,
  "1:5000:5:0 2:8157:0:0 3:403:3:0 4:405:3:0 5:7190:3:1 6:5330:10:1 7:8155:3:1 8:2383:5:1 9:417:10:3 10:6564:5:0",
  "Primer: Virus und Korrosion",
  "Schnelle Schüsse verteilen Virus, Korrosion und Magnetismus auf Gegner, damit deine anderen Waffen mehr Schaden machen. Sekundär-Verstärkung stiehlt Overguard."),
 ("nukor", "Nukor", "g", "47547/nukor/nukor-general-use", 60, 7,
  "1:1407:10:1 2:401:3:1 3:416:10:3 4:403:3:0 5:405:3:0 6:402:5:1 7:5517:10:1 8:5518:10:2 9:417:10:3 10:5508:5:0",
  "Allround-Nukor",
  "Der Strahl verteilt viel Status auf ein Ziel. Fraktions-Mod je nach Gegner tauschen."),
 ("pyrana-prime", "Pyrana Prime", "g", "841/pyrana-prime/meat-slasher", 833, 4,
  "1:413:10:1 2:405:3:0 3:4995:5:0 4:402:5:1 5:415:10:1 6:433:5:2 7:5518:10:2 8:5517:10:1 9:445:3:3 10:5508:5:0",
  "Fleischschnetzler",
  "Virus und Schnitt mit hoher Status-Chance. Nach mehreren Kills hintereinander bekommst du kurz eine zweite Pyrana."),
 ("akstiletto", "Akstiletto", "g", "48018/akstiletto/akstiletto-general-use", 19, 6,
  "1:416:10:3 2:403:3:0 3:405:3:0 4:413:10:1 5:415:10:1 6:402:5:1 7:5517:10:1 8:5518:10:2 9:417:10:3 10:5508:5:0",
  "Allround-Akstiletto",
  "Schnelle Doppel-Maschinenpistolen mit Krit und Status. Einfach und vielseitig."),
 ("cyanex", "Cyanex", "g", "1632/cyanex/the-crowdpleaser", 153, 4,
  "1:5518:10:2 2:402:5:1 3:5517:10:1 4:416:10:3 5:401:3:0 6:403:3:0 7:405:3:0 8:6567:5:0 10:5867:5:0",
  "Publikumsliebling",
  "Zielsuchende Geschosse mit Virus und Hitze für die meisten Missionen. Kaum zielen nötig."),
 ("orthos-prime", "Orthos Prime", "m", "8564/orthos-prime/melee-30-blend-the-world-100-status-armor-strip-viral-slash-300-crits", 689, 2,
  "1:346:5:0 2:335:3:0 3:338:3:0 4:337:3:0 5:358:5:0 6:360:5:0 7:352:10:1 8:345:10:1 9:884:3:4",
  "Alles zerkleinern: Virus und Schnitt",
  "100 % Status mit drei 60/60-Mods, Virus und Schnitt, dazu Krits über Combo. Große Reichweite durch Stangenwaffe und Primed Reichweite."),
 ("gram-prime", "Gram Prime", "m", "956/gram-prime/orange-crits-wow-gram-so-stronk-much-killing", 585, 2,
  "1:766:5:0 2:347:5:0 3:349:10:1 4:358:5:0 5:327:3:0 6:345:10:1 7:352:10:1 8:360:5:1",
  "Orange Krits",
  "Krit-Build für schwere Zweihandklinge mit langen Combos. Hält auch in langen Endlos-Missionen."),
 ("venato-prime", "Venato Prime", "m", "888667/venato-prime/tau-influence-v104", 175, 6,
  "1:361:5:0 2:4969:10:1 3:6851:10:2 4:6836:10:1 5:347:5:0 6:345:10:1 7:352:10:1 8:360:5:1 9:891:3:3 10:6355:3:0 11:6353:5:0",
  "Tau-Einfluss",
  "Elektrizität plus Nahkampf: Einfluss verteilt Status auf Gegner in der Nähe. Galvanisierte Mods für Krit und Status."),
 ("kronen", "Kronen", "m", "47734/kronen/kronen-naramon", 19, 4,
  "1:2883:10:1 2:347:5:0 3:4994:5:0 4:352:10:1 5:337:3:0 6:338:3:0 7:349:10:1 8:360:5:1 9:900:3:1",
  "Allround-Kronen",
  "Schnitt-Blutungen mit schnellen Schlägen, Fraktions-Mod je nach Gegner tauschen."),
 ("dual-ichor", "Dual Ichor", "m", "572811/dual-ichor/dual-ichor-melee-influence-nuke", 682, 4,
  "1:361:5:0 2:337:0:0 3:338:0:0 4:4969:10:1 5:345:10:1 6:347:5:0 7:6836:10:0 8:360:5:1 9:867:3:9 10:6355:3:0 11:6353:5:0",
  "Nahkampf-Einfluss-Nuke",
  "Nahkampf: Einfluss verteilt Status auf alle Gegner in der Nähe, Elektrizität springt weiter. Räumt Gruppen schnell."),
]


def slot_key(kind, n):
    # Overframe zählt die acht Plätze von unten rechts nach oben links (Reihenfolge entscheidet über die Elemente)
    if n <= 8:
        return str(8 - n)
    if kind == "f":
        return {9: "aura", 10: "ex"}.get(n, "arc")
    if kind == "g":
        return {9: "ex"}.get(n, "arc")
    return {9: "stance", 10: "ex"}.get(n, "arc")


def main():
    ab = json.load(open("data/abilities.json", encoding="utf-8"))["frames"]
    mods = json.load(open("data/mods.json", encoding="utf-8"))["mods"]
    arcs = json.load(open("data/arcanes.json", encoding="utf-8"))["arcanes"]
    canon = {m["n"].lower(): m["n"] for m in mods}  # Schreibweise wie in mods.json ("Path Of Statues")
    for k, v in list(MODS.items()):
        MODS[k] = canon.get(v.lower(), v)
    mod_de = {m["n"]: m["de"] for m in mods}
    arc_de = {a["n"]: a["de"] for a in arcs}
    ab_de = {a["en"]: a["de"] for f in ab.values() for a in f["ab"]}

    def de(text):
        def a(m):
            if m.group(1) not in ab_de:
                raise SystemExit(f"Unbekannte Fähigkeit: {m.group(1)}")
            return ab_de[m.group(1)]

        def mo(m):
            n = canon.get(m.group(1).lower(), m.group(1))
            if n in mod_de:
                return mod_de[n]
            if n in arc_de:
                return arc_de[n]
            raise SystemExit(f"Unbekannte Mod: {n}")
        return re.sub(r"\[([^\]]+)\]", mo, re.sub(r"\{([^}]+)\}", a, text))

    out, missing = [], set()
    for key, item, kind, path, score, formas, slots, title, note in B:
        b = {"key": "of-" + key, "item": item, "name": de(title), "note": de(note),
             "url": f"https://overframe.gg/build/{path}/", "votes": score, "formas": formas,
             "mods": {}, "ranks": {}, "pol": {}, "arcs": []}
        for s in slots.split():
            n, mid, rank, pol = (int(x) for x in s.split(":"))
            name = MODS[str(mid)]
            k = slot_key(kind, n)
            if k == "arc":
                b["arcs"].append(name)
                if name not in arc_de:
                    missing.add(name)
                continue
            if name not in mod_de:
                missing.add(name)
            b["mods"][k] = name
            b["ranks"][k] = rank
            if pol in POL:
                b["pol"][k] = POL[pol]
        out.append(b)
    with open("data/top-builds.json", "w", encoding="utf-8") as fh:
        json.dump({"source": f"overframe.gg, beliebteste Builds (Stand {FETCHED}), Texte eigene deutsche Kurzfassung",
                   "builds": out}, fh, ensure_ascii=False, separators=(",", ":"))
    print(len(out), "Builds; nicht in mods/arcanes.json:", sorted(missing))


if __name__ == "__main__":
    main()
