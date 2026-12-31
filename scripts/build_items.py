"""Erzeugt die Daten der App aus der Community-Datenbank WFCD/warframe-items (npm-Paket @wfcd/items):

  data/items.json  alle meisterbaren Items, reduziert auf die Felder der Übersicht
  data/farm.json   pro Item: Bauteile und die besten Farm-Orte, mit Vorrang für Überleben/Verteidigung
  data/relics.json pro Relikt: Belohnungen (mit zugehörigem meisterbarem Item) und beste Farm-Orte
                   (Mission + Rotation aus der offiziellen Drop-Tabelle, siehe droptable.py)
  data/mods.json   alle Mods mit deutschem Namen, Werten auf Maximalrang und besten Fundorten
  data/inventory-names.json  deutsche Spielnamen -> Schlüssel der App (für das Inventur-Programm in inventur/)

Läuft wöchentlich per GitHub Action, damit neuer Content automatisch auftaucht.
Aufruf: python scripts/build_items.py [ausgabe-ordner]
"""
import io
import json
import os
import re
import sys
import tarfile
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import droptable  # noqa: E402

REGISTRY = "https://registry.npmjs.org/@wfcd/items/latest"
ITEM_FILES = ["Warframes", "Primary", "Secondary", "Melee", "Sentinels", "SentinelWeapons",
              "Pets", "Archwing", "Arch-Gun", "Arch-Melee", "Misc"]
EXTRA_FILES = ["Components", "Relics", "Resources", "Gear", "Node", "Quests", "Misc", "Mods", "Arcanes", "Fish", "Railjack"]
# Für die Inventur zusätzlich alles, was sonst noch im Inventar stehen kann (Kategorie "other").
OTHER_FILES = ["Skins", "Glyphs", "Sigils"]
WORLDSTATE = "https://registry.npmjs.org/warframe-worldstate-data/latest"
# Offizieller Public Export (aufbereitet): enthält die Rezepte der Bauteil-Blaupausen (Chassis, Neuroptik …)
EXPORT_PLUS = "https://registry.npmjs.org/warframe-public-export-plus/latest"

# Nicht mehr erhältlich (Founder-Pakete): zählen nicht als "fehlend".
UNOBTAINABLE = {"Excalibur Prime", "Lato Prime", "Skana Prime"}

GROUP_BY_PRODUCT = {
    "Suits": "Warframes", "MechSuits": "Necramechs", "SpaceSuits": "Archwing",
    "LongGuns": "Primär", "Pistols": "Sekundär", "Melee": "Nahkampf",
    "SentinelWeapons": "Begleiterwaffen", "Sentinels": "Begleiter", "KubrowPets": "Begleiter",
    "SpaceGuns": "Archwing", "SpaceMelee": "Archwing", "OperatorAmps": "Amps",
}
FRAME_LIKE = {"Suits", "MechSuits", "SpaceSuits", "Sentinels", "KubrowPets"}
EXPECTED_FILE = {"Pistols": {"Secondary"}, "Melee": {"Melee"}, "LongGuns": {"Primary"}}

# Toms Vorlieben: Überleben und Verteidigung zuerst.
PREFERRED_TYPES = {"Survival": 1.6, "Defense": 1.5, "Mobile Defense": 1.2, "Interception": 1.1, "Excavation": 1.1}
ROTATION_FACTOR = {"A": 1.0, "B": 0.85, "C": 0.7}
TYPE_DE = {
    "Survival": "Überleben", "Defense": "Verteidigung", "Mobile Defense": "Mobile Verteidigung",
    "Interception": "Abfangen", "Excavation": "Ausgrabung", "Exterminate": "Auslöschung",
    "Capture": "Gefangennahme", "Rescue": "Rettung", "Spy": "Spionage", "Sabotage": "Sabotage",
    "Assassination": "Attentat", "Disruption": "Störung", "Caches": "Verstecke (Caches)",
    "Defection": "Seitenwechsel", "Hijack": "Entführung", "Skirmish": "Gefecht", "Volatile": "Volatile", "Rush": "Hetzjagd",
    "Pursuit": "Verfolgung", "Ascension": "Aufstieg", "Shrine Defense": "Schrein-Verteidigung", "Legacyte Harvest": "Legazyt-Ernte",
    "The Circuit": "Der Rundkurs", "Infested Salvage": "Befallene Bergung", "Sanctuary Onslaught": "Sanctuary Ansturm",
    "Follie's Hunt": "Follies Jagd", "The Perita Rebellion": "Die Perita-Rebellion", "Convoy": "Konvoi", "Arena": "Arena",
    "Mayhem": "Chaos", "Racket": "Aufruhr",  # Fornax (offizielle deutsche Knotennamen)
    "Orphix": "Orphix", "Alchemy": "Alchemie", "Mirror Defense": "Spiegel-Verteidigung",
    "Void Flood": "Void-Flut", "Void Cascade": "Void-Kaskade", "Void Armageddon": "Void-Armageddon",
}
# Frame-Tipp je Missionsart, passend zu Toms Lieblingen.
FRAME_TIP = {
    "Survival": "Nekros (Entweihen für mehr Beute)",
    "Defense": "Ember oder Banshee (Flächenschaden)",
    "Mobile Defense": "Ember",
    "Interception": "Ember",
    "Excavation": "Ember",
    "Assassination": "Banshee oder Ember mit Ignis Wraith/Amprex",
    "Bounty": "Ember",
}


def fetch_package():
    meta = json.load(urllib.request.urlopen(REGISTRY, timeout=60))
    with urllib.request.urlopen(meta["dist"]["tarball"], timeout=300) as r:
        blob = r.read()
    data = {}
    with tarfile.open(fileobj=io.BytesIO(blob), mode="r:gz") as tar:
        for name in ITEM_FILES + EXTRA_FILES + OTHER_FILES:
            data[name] = json.load(tar.extractfile(f"package/data/json/{name}.json"))
        # Offizielle deutsche Namen aus dem Spiel (Items, Bauteile, Ressourcen, Knoten)
        data["de"] = json.load(tar.extractfile("package/data/json/i18n/de.json"))
    return meta["version"], data


def fetch_worldstate():
    """Offizielle deutsche Missionstypen, Syndikate und Fraktionen (warframe-worldstate-data)."""
    meta = json.load(urllib.request.urlopen(WORLDSTATE, timeout=60))
    with urllib.request.urlopen(meta["dist"]["tarball"], timeout=120) as r:
        blob = r.read()
    out = {}
    with tarfile.open(fileobj=io.BytesIO(blob), mode="r:gz") as tar:
        names = tar.getnames()
        for key in ("missionTypes", "syndicatesData", "factionsData"):
            en = next(n for n in names if n.endswith(f"/data/{key}.json"))
            de = next(n for n in names if n.endswith(f"/data/de/{key}.json"))
            out[key] = (json.load(tar.extractfile(en)), json.load(tar.extractfile(de)))
    return out


def fetch_export_plus():
    """Rezepte (Ergebnis -> Zutaten) und Namen aus warframe-public-export-plus."""
    meta = json.load(urllib.request.urlopen(EXPORT_PLUS, timeout=60))
    with urllib.request.urlopen(meta["dist"]["tarball"], timeout=300) as r:
        blob = r.read()
    with tarfile.open(fileobj=io.BytesIO(blob), mode="r:gz") as tar:
        rd = lambda n: json.load(tar.extractfile(f"package/{n}"))
        recipes, resources, en, de = rd("ExportRecipes.json"), rd("ExportResources.json"), rd("dict.en.json"), rd("dict.de.json")
        regions, systems = rd("ExportRegions.json"), rd("ExportSystems.json")
        relics, rewards, upgrades = rd("ExportRelics.json"), rd("ExportRewards.json"), rd("ExportUpgrades.json")
        ducats = {k: v["primeSellingPrice"] for n in ("ExportRecipes.json", "ExportResources.json") for k, v in rd(n).items() if v.get("primeSellingPrice")}
    by_result = {}
    for bp, rec in recipes.items():
        by_result.setdefault(rec["resultType"], rec)
    return {"version": meta["version"], "by_result": by_result, "resources": resources, "en": en, "de": de, "regions": regions, "systems": systems, "ducats": ducats, "relics": relics, "rewards": rewards, "upgrades": upgrades}


def node_factions(xp):
    """'Mot (Void)' -> 'FC_OROKIN': Gegner-Fraktion je Missionsknoten (für Element-Tipps)."""
    out = {}
    for r in xp["regions"].values():
        fc = r.get("faction")
        if not fc:
            continue
        node, planet = xp["en"].get(r["name"], ""), xp["en"].get(r["systemName"], "")
        if not node or not planet:
            continue
        if fc == "FC_INFESTATION" and planet == "Deimos":
            fc = "FC_INFESTATION_DEIMOS"
        if fc == "FC_GRINEER" and planet == "Kuva Fortress":
            fc = "FC_GRINEER_KUVA"  # Kuva-Grineer sind zusätzlich resistent gegen Hitze
        if planet == "Zariman":
            fc = "FC_ZARIMAN"  # Grineer und Corpus wechseln sich ab, dazu Thrax
        out[f"{NODE_DE.get(node, node)} ({PLANET_DE.get(planet, planet)})"] = fc
    return out


# Auf welchen Planeten es eine Ressource gibt, steht offiziell in ExportSystems (planet_res). Hier nur der Farm-Tipp:
# ein Knoten nach Toms Vorlieben (Überleben/Verteidigung), der auf einem dieser Planeten liegen muss (wird beim Bauen geprüft).
RES_TIP = {
    "Salvage": ("Elara", "Jupiter", "Survival"),
    "Plastids": ("Piscinas", "Saturn", "Survival"),
    "Control Module": ("Mot", "Void", "Survival"),
    "Rubedo": ("Hydron", "Sedna", "Defense"),
    "Alloy Plate": ("Hydron", "Sedna", "Defense"),
    "Polymer Bundle": ("Ophelia", "Uranus", "Survival"),
    "Morphics": ("Spear", "Mars", "Defense"),
    "Ferrite": ("Mot", "Void", "Survival"),
    "Circuits": ("Gabii", "Ceres", "Survival"),
    "Neural Sensors": ("Io", "Jupiter", "Defense"),
    "Argon Crystal": ("Mot", "Void", "Survival"),
    "Nano Spores": ("Piscinas", "Saturn", "Survival"),
    "Oxium": ("Io", "Jupiter", "Defense"),
    "Neurodes": ("Zabala", "Eris", "Survival"),
    "Cryotic": ("Hieracon", "Pluto", "Excavation"),
    "Tellurium": ("Ophelia", "Uranus", "Survival"),
    "Gallium": ("Ophelia", "Uranus", "Survival"),
    "Fieldron Sample": ("Outer Terminus", "Pluto", "Defense"),
    "Orokin Cell": ("Helene", "Saturn", "Defense"),
    "Mutagen Sample": ("Zabala", "Eris", "Survival"),
    "Detonite Ampule": ("Helene", "Saturn", "Defense"),
    "Hexenon": ("Io", "Jupiter", "Defense"),
}
# Ressourcen, die an Gegner oder Missionsarten hängen und darum nicht in ExportSystems stehen (Planeten laut Beschreibung im Spiel).
RES_PLANETS_EXTRA = {
    "Oxium": ["Venus", "Jupiter", "Mars", "Neptune", "Pluto", "Eris", "Europa", "Lua"],
    "Cryotic": ["Venus", "Earth", "Phobos", "Europa", "Neptune", "Pluto"],
    "Tellurium": ["Uranus"],
}
PLANET_RES = {}  # Name -> ([Planeten], Tipp); füllt planet_res()


def planet_res(xp):
    """Planeten-Ressourcen aus dem offiziellen Export; ein Tipp auf einem falschen Planeten bricht den Lauf ab."""
    where = dict(RES_PLANETS_EXTRA)
    for sy in xp["systems"]:
        planet = xp["en"].get(sy["name"], "")
        for r in sy.get("resources") or []:
            uid = r["StoreItem"].replace("/StoreItems", "")
            name = xp["en"].get((xp["resources"].get(uid) or {}).get("name", ""), "")
            if name and planet:
                where.setdefault(name, [])
                if planet not in where[name]:
                    where[name].append(planet)
    for name, tip in RES_TIP.items():
        if tip[1] not in where.get(name, []):
            raise SystemExit(f"Farm-Tipp für {name} liegt auf {tip[1]}, dort gibt es das laut Export nicht: {where.get(name)}")
        PLANET_RES[name] = (where[name], tip)
    return PLANET_RES


EXTRA_RES = {
    "Argon Crystal": "Zerfällt: täglich verschwindet die Hälfte, erst kurz vor dem Bauen farmen.",
    "Nitain Extract": "Nightwave-Angebote (15 Creds für 5 Stück, immer verfügbar). Selten auch in Sabotage-Caches (Rotation C) und Ghul-Kopfgeldern.",
    "Cryotic": "Nur in Ausgrabungs-Missionen (Extraktoren).",
    "Oxium": "Von Oxium-Ospreys (fliegende Drohnen) in Corpus-Missionen.",
    "Anomaly Shard": "Murex-Schiffe im Railjack (Veil Proxima): rot blinkender Knoten, 20 Sentients an Bord besiegen.",
    "Titanium": "Railjack-Missionen (Proxima): Asteroiden, Trümmer und Behälter im All zerstören.",
    "Ticor Plate": "Railjack-Missionen gegen Grineer (Proxima): Jäger und Crewships.",
    "Iradite": "Ebenen von Eidolon: Iradite-Formationen am Boden, oder bei Fischer Hai-Luk.",
    "Entrati Lanthorn": "Netrazellen in Albrechts Laboren (Deimos, garantiert) und Zariman-Kopfgelder.",
    "Voidplume Quill": "Zariman: Kopfgelder bei Quinn, Zarium-Auszeichnungen bei Melica-Verstecken abgeben und Void-Engel.",
    "Voidplume Pinion": "Zariman: Kopfgelder bei Quinn und Void-Engel.",
    "Carbides": "Railjack gegen Grineer (Erde, Saturn, Veil Proxima) und Eximus-Gegner in Grineer-Werften, z. B. auf Ceres.",
    "Cubic Diodes": "Railjack gegen Corpus (Venus, Neptun, Pluto Proxima) und Eximus-Gegner auf dem Corpus-Eisplaneten.",
    "Gallos Rods": "Railjack gegen Grineer (Erde, Saturn, Veil Proxima).",
    "Isos": "Railjack gegen Corpus (Venus, Neptun, Pluto Proxima).",
    "Asterite": "Railjack-Missionen (Proxima).",
    "Nullstones": "Railjack-Missionen (Proxima).",
    "Kuva": "Kuva-Siphons und Kuva-Fluten (Flut = deutlich mehr Kuva) auf der Sternenkarte.",
    "Eidolon Shard": "Eidolon-Jagd in den Ebenen von Eidolon (nachts): Teralyst 1, Gantulyst 3, Hydrolyst 5 Stück.",
    "Breath Of The Eidolon": "Nur über Kopfgelder in den Ebenen von Eidolon (Cetus), nicht von den Eidolons selbst.",
    "Vainthorn": "Abyssale Zone auf Ceres. Zugang mit einem Abyssalen Signal (ab Rang 2 bei den sechs Haupt-Syndikaten, 5.000 Ansehen).",
    "Damaged Necramech Casing": "Von Necramechs (Cambion-Drift, Isolationsgewölbe) oder bei Father (Necralisk) kaufen.",
    "Damaged Necramech Engine": "Von Necramechs (Cambion-Drift, Isolationsgewölbe) oder bei Father (Necralisk) kaufen.",
    "Damaged Necramech Pod": "Von Necramechs (Cambion-Drift, Isolationsgewölbe) oder bei Father (Necralisk) kaufen.",
    "Damaged Necramech Weapon Pod": "Von Necramechs (Cambion-Drift, Isolationsgewölbe) oder bei Father (Necralisk) kaufen.",
}
# Ressourcen-Arten nach Pfad: Angeln und Bergbau in den offenen Welten
PATH_RES = [
    ("/Fish/Eidolon/", "Angeln in den Ebenen von Eidolon (Cetus), oder bei Fischer Hai-Luk eintauschen."),
    ("/Fish/Solaris/", "Angeln im Orbis-Tal (Fortuna), oder bei The Business eintauschen."),
    ("/Fish/Deimos/", "Angeln in der Cambion-Drift (Necralisk), oder bei Daughter eintauschen."),
    ("/Gems/Eidolon/", "Bergbau in den Ebenen von Eidolon (Cetus), danach bei Old Man Suumbaat veredeln."),
    ("/Gems/Solaris/", "Bergbau im Orbis-Tal (Fortuna), danach bei Smokefinger veredeln."),
    ("/Gems/Deimos/", "Bergbau in der Cambion-Drift (Necralisk), Legierungen und Schliffe mit den Blaupausen von Otak."),
]


def res_where(name, wf_res, uid=""):
    """Fundorte einer Ressource: Planeten-Tabelle, Angeln/Bergbau, sonst Drop-Tabellen aus WFCD."""
    out = []
    for frag, text in PATH_RES:
        if frag in uid:
            return [{"text": text}]
    if name in PLANET_RES:
        planets, tip = PLANET_RES[name]
        if planets:
            out.append({"text": "Planeten: " + ", ".join(PLANET_DE.get(p, p) for p in planets)})
        node, planet, mtype = tip
        out.append({"text": f"Am besten: {NODE_DE.get(node, node)} ({PLANET_DE.get(planet, planet)}) – {TYPE_DE.get(mtype, mtype)}", **({"tip": tip_for({"type": mtype})} if tip_for({"type": mtype}) else {})})
    if name in EXTRA_RES:
        out.append({"text": EXTRA_RES[name]})
    if not out and wf_res and wf_res.get("drops"):
        info = farm_for_part(wf_res, {})
        if info:  # Gegner- oder Behälternamen als "Quelle" kennzeichnen
            out = [o if "·" in o["text"] or o["text"].startswith("Kopfgeld") else {"text": "Quelle: " + o["text"]} for o in info["options"][:2]]
    return out


# ---------- Drop-Orte verstehen ----------
LOC_RE = re.compile(r"^(?P<where>.+?)(?: \((?P<type>[^()]*(?:\([^()]*\))?[^()]*)\))?(?:, Rotation (?P<rot>[ABC]))?$")


def parse_location(text):
    """'Void/Mot (Survival), Rotation A' -> dict mit Art, Missionstyp, Rotation."""
    if re.match(r"^(Lith|Meso|Neo|Axi|Requiem) \S+ Relic", text):
        return {"kind": "relic", "relic": re.sub(r" Relic.*$", "", text)}
    m = LOC_RE.match(text)
    where, mtype, rot = (m.group("where"), m.group("type"), m.group("rot")) if m else (text, None, None)
    if mtype and mtype.startswith("Level"):
        lv = re.match(r"Level (\d+) - (\d+)", mtype)
        level = f"Stufe {lv.group(1)}–{lv.group(2)}" if lv else mtype
        return {"kind": "bounty", "where": where, "level": level, "rot": rot, "type": "Bounty"}
    if "/" in where or mtype:
        return {"kind": "mission", "where": where, "type": mtype, "rot": rot}
    return {"kind": "vendor", "where": text}


def score(loc, chance):
    s = chance or 0
    s *= PREFERRED_TYPES.get(loc.get("type") or "", 1.0)
    s *= ROTATION_FACTOR.get(loc.get("rot") or "A", 1.0)
    if loc["kind"] == "bounty":
        s *= 0.9
    return s


NODE_DE, PLANET_DE = {}, {}
REGION = {}  # Ort wie in der Drop-Tabelle -> "Bifrost Echo (Venus Proxima)", genau wie die Knoten in missions.json


def learn_regions(xp):
    for r in xp["regions"].values():
        node, planet = r.get("name", ""), r.get("systemName", "")
        if xp["en"].get(node) and xp["en"].get(planet):
            place = xp["de"].get(node) or xp["en"][node]
            REGION.setdefault(droptable.place_key(xp["en"][planet], xp["en"][node]), f"{nice(place)} ({xp['de'].get(planet) or xp['en'][planet]})")


def place_de(where):
    """'Void/Mot' -> 'Mot (Void)', 'Earth/Cetus' -> 'Cetus (Erde)', mit offiziellen deutschen Namen."""
    if "/" not in where:
        return NODE_DE.get(where, where)
    planet, node = where.split("/", 1)
    known = REGION.get(droptable.place_key(planet, node))
    if known:
        return known
    m = re.match(r"^Endless: (?:Tier (\d+)|Repeated Rewards)", node)
    if m:
        return "Der Rundkurs (Duviri), " + (f"Stufe {m[1]}" if m[1] else "Wiederholung")
    if node in TYPE_DE:  # Fornax: der "Knoten" heißt wie die Missionsart
        return PLANET_DE.get(planet, planet)
    return f"{NODE_DE.get(node, node)} ({PLANET_DE.get(planet, planet)})"


def describe(loc, chance):
    pct = f"{chance:.1f} %".replace(".", ",") if chance else ""
    rot = f", Rotation {loc['rot']}" if loc.get("rot") else ""
    if loc["kind"] == "bounty":
        place = NODE_DE.get(loc["where"].split("/")[-1].replace(" Bounty", ""), loc["where"].split("/")[-1].replace(" Bounty", ""))
        return f"Kopfgeld {place} ({loc['level']}){rot} · {pct}"
    if loc["kind"] == "mission":
        t = loc.get("type") or ""
        if loc["where"] == "Void Storm":
            return f"Void-Sturm im Railjack ({PLANET_DE.get(t, t)}){rot} · {pct}"
        t_de = {"Hard": "Stahlpfad", "Steel Path": "Stahlpfad", "Normal": ""}.get(t, TYPE_DE.get(t, t))
        return f"{place_de(loc['where'])}{f' – {t_de}' if t_de else ''}{rot} · {pct}"
    if loc["kind"] == "vendor":
        return vendor_de(loc["where"])
    return loc.get("relic", "")


GLOSSARY = {}  # wird in build() gefüllt, für Händler-/Quest-Texte
VENDOR_RE = [
    (re.compile(r"^(.+?), Complete (.+)$"), lambda m: f"{gloss(m[1])}, nach der Quest „{gloss(m[2])}“"),
    (re.compile(r"^(.+?), Unlock through (.+)$"), lambda m: f"{gloss(m[1])}, freigeschaltet über {gloss(m[2])}"),
    (re.compile(r"^(.+?) \((.+?)\), (.+)$"), lambda m: f"{gloss(m[1])} ({m[2]}), Rang „{gloss(m[3])}“"),
    (re.compile(r"^(.+?), Rotation ([ABC/]+)$"), lambda m: f"{gloss(m[1])}, Rotation {m[2]}"),
]


def gloss(text):
    """Ganze Begriffe durch offizielle deutsche Namen ersetzen (Groß-/Kleinschreibung egal)."""
    return GLOSSARY.get(text.lower(), text)


def vendor_de(text):
    for rx, fn in VENDOR_RE:
        m = rx.match(text)
        if m:
            return fn(m)
    return gloss(text)


def tip_for(loc):
    return FRAME_TIP.get(loc.get("type") or "")


# Wann gibt es welche Rotation? Muster A-A-B-C, danach von vorn. (Schritt, Einheit) je Missionsart, Quelle: Wiki "Mission Rewards".
AABC = {
    "Survival": (5, "Minute"), "Defense": (3, "Welle"), "Mirror Defense": (2, "Welle"), "Interception": (1, "Runde"),
    "Excavation": (1, "Bohrer"), "Infested Salvage": (1, "Runde"), "Alchemy": (1, "Runde"), "Defection": (2, "Trupp"),
    "Void Flood": (3, "Riss"), "Void Cascade": (4, "Exolizer"), "Void Armageddon": (3, "Welle"), "Sanctuary Onslaught": (2, "Zone"),
}
ROT_FIX = {
    "Spy": ("1 Tresor geknackt", "2 Tresore geknackt", "alle 3 Tresore geknackt"),
    "Caches": ("1. Versteck gefunden", "2. Versteck gefunden", "alle 3 Verstecke gefunden"),
    "Rush": ("1 Transporter zerstört", "2 Transporter zerstört", "alle 3 Transporter zerstört"),
    "Disruption": ("Runde 1 mit 1 bis 3 Leitern", "z. B. Runde 1 mit 4 Leitern oder Runde 2 mit 3 bis 4", "Runde 3 mit 4 Leitern, ab Runde 4 mit 3 bis 4"),
}


def rot_hint(mtype, letter):
    if not letter:
        return "am Missionsende"
    if letter not in "ABC":
        return ""  # mehrere Rotationen zusammengefasst
    k = "ABC".index(letter)
    if mtype in ROT_FIX:
        return f"Rotation {letter}: {ROT_FIX[mtype][k]}"
    if mtype in AABC:
        step, unit = AABC[mtype]
        plural = {"Minute": "Minuten", "Welle": "Wellen", "Runde": "Runden", "Trupp": "Trupps", "Riss": "Risse", "Zone": "Zonen"}.get(unit, unit)
        when = [f"{step} und {2 * step}", f"{3 * step}", f"{4 * step}"][k]
        return f"Rotation {letter}: {unit} {when}, danach alle {4 * step} {plural}"
    return ""


def mission_type_en(region, xp):
    t = xp["en"].get(region.get("missionName", ""), "") or ""
    return t.title() if t.isupper() else t


def mission_relic_sources(xp, drops):
    """Relikt ("Lith A14") -> [(score, text, tip, rotations-hinweis)] aus der offiziellen Drop-Tabelle."""
    types = {}  # Missionsart aus dem Spiel: die Drop-Tabelle nennt z. B. Spiegel-Verteidigung nur "Defense"
    for r in xp["regions"].values():
        types.setdefault(droptable.place_key(xp["en"].get(r.get("systemName", ""), ""), xp["en"].get(r.get("name", ""), "")), mission_type_en(r, xp))
    out = {}
    for m in droptable.missions(drops):
        if m["mode"] in ("Conclave", "Hard", "Normal"):  # PvP und Duviri-Stufen ohne eigenen Knoten
            continue
        real = types.get(m["key"])
        mtype = m["sub"] if m["sub"] == "Caches" else real if real == "Mirror Defense" else m["mode"]
        for letter, rewards in m["rots"]:
            for name, chance in rewards:
                x = re.match(r"^((?:Lith|Meso|Neo|Axi|Requiem) \S+) Relic( \(Radiant\))?$", name)
                if not x:
                    continue
                loc = {"kind": "mission", "where": f"{m['planet']}/{m['node']}", "type": mtype, "rot": letter}
                text = describe(loc, chance) + (" · strahlend" if x[2] else "")
                out.setdefault(x[1], []).append((score(loc, chance), text, tip_for(loc), rot_hint(mtype, letter)))
    return out


def build_relic_index(relics, xp, drops):
    """'Lith B8' -> {'vaulted': bool, 'best': [beste Orte]}.

    Quelle: Missionen der offiziellen Drop-Tabelle, sonst weitere Orte (Kopfgelder usw.) aus WFCD."""
    from_missions = mission_relic_sources(xp, drops)
    index = {}
    for r in relics:
        if not r.get("name", "").endswith(" Intact"):
            continue
        base = r["name"][: -len(" Intact")]
        options = list(from_missions.get(base, []))
        if not options:
            for d in r.get("drops") or []:
                loc = parse_location(d.get("location", ""))
                if loc["kind"] == "relic":
                    continue
                options.append((score(loc, d.get("chance")), describe(loc, d.get("chance")), tip_for(loc), rot_hint(loc.get("type"), loc.get("rot")) if loc.get("rot") else ""))
        options.sort(key=lambda o: -o[0])
        seen, uniq = set(), []
        for o in options:  # derselbe Ort taucht manchmal doppelt auf
            if o[1] not in seen:
                seen.add(o[1])
                uniq.append(o)
        places = {d.get("location", "").split("/")[0] for d in r.get("drops") or []}
        index[base] = {"vaulted": not uniq, "best": uniq[:5], "legend": places == {"Perita"}}
    return index


def requiem_eterna(xp, drops, relic_index, de):
    """Das Requiem-Relikt "Eterna" (seit März 2026) hat keine Veredelungsstufen und fehlt darum in der normalen Schleife."""
    rel = next(((u, r) for u, r in xp["relics"].items() if r.get("era") == "Requiem" and r.get("category") == "Eterna"), None)
    if not rel:
        return None
    rewards = [e for rot in xp["rewards"].get(rel[1]["rewardManifest"]) or [] for e in rot]
    where = []
    for t in drops.get("transientRewards") or []:
        for n, c in droptable.merge(t.get("rewards") or []):
            if n == "Requiem Eterna Relic":
                where.append((c, {"Kuva Flood": "Kuva-Flut", "Kuva Siphon": "Kuva-Siphon"}.get(t["objectiveName"], t["objectiveName"])))
    rw = []
    for e in rewards:
        uid = e["type"].replace("/StoreItems", "")
        key = xp["upgrades"].get(uid, {}).get("name", "")
        rw.append({"n": xp["en"].get(key, "") or uid.rsplit("/", 1)[-1], "i": None, "c": round(100 / len(rewards), 2), "r": "Common", "d": None, "p": uid.rsplit("/", 1)[-1]})
    return {"u": rel[0].rsplit("/", 1)[-1], "v": not where, "rw": rw,
            "best": [{"text": f"{n} · {c:g} %".replace(".", ","), "rh": "am Missionsende"} for c, n in sorted(where, reverse=True)]}


def farm_for_part(comp, relic_index, limit=3):
    drops = comp.get("drops") or []
    relic_drops, other = [], []
    for d in drops:
        if "Conclave" in d.get("location", ""):
            continue  # PvP-Belohnungen sind für Toms Spielstil keine sinnvolle Quelle
        loc = parse_location(d.get("location", ""))
        (relic_drops if loc["kind"] == "relic" else other).append((loc, d.get("chance")))

    if relic_drops:
        seen, options = set(), []
        for loc, chance in relic_drops:
            name = loc["relic"]
            if name in seen:
                continue
            seen.add(name)
            info = relic_index.get(name, {"vaulted": True, "best": []})
            if info["vaulted"]:
                continue
            best = info["best"][0]
            options.append((best[0] * (chance or 0) / 100, f"Relikt {name} ({describe_rarity(chance)}) → {best[1]}", best[2]))
        options.sort(key=lambda o: -o[0])
        if options:
            return {"how": "relic", "options": [{"text": t, "tip": tip} for _, t, tip in options[:3]]}
        relics = sorted({loc["relic"] for loc, _ in relic_drops})[:4]
        return {"how": "vaulted", "options": [{"text": "Im Vault: Relikte " + ", ".join(relics) + " nur per Handel oder Prime Resurgence (Varzia)"}]}

    if other:
        # Gleicher Ort mit mehreren Rotationen -> eine Zeile "Rotation A/B/C" mit der besten Chance.
        grouped = {}
        for loc, ch in other:
            key = (loc["kind"], loc.get("where"), loc.get("type"), loc.get("level"))
            g = grouped.setdefault(key, {"loc": dict(loc), "rots": set(), "chance": 0, "score": 0})
            if loc.get("rot"):
                g["rots"].add(loc["rot"])
            g["chance"] = max(g["chance"], ch or 0)
            g["score"] = max(g["score"], score(loc, ch))
        out = []
        for g in sorted(grouped.values(), key=lambda g: -g["score"])[:limit]:
            loc = g["loc"]
            loc["rot"] = "/".join(sorted(g["rots"])) or None
            text, tip = describe(loc, g["chance"]), tip_for(loc)
            out.append({"text": text, "tip": tip} if tip else {"text": text})
        return {"how": "drop", "options": out}
    return None


def is_part(uid):
    last = uid.rsplit("/", 1)[-1]
    return "/Recipes/" in uid or "WeaponParts" in uid or re.search(r"Part|Component", last) is not None


def part_name_from_id(uid):
    """'.../ThanomechPartEngineItem' -> 'Engine', '.../ThanomechPartWeaponPodItem' -> 'Weapon Pod'."""
    last = uid.rsplit("/", 1)[-1]
    m = re.search(r"Part([A-Z]\w*?)(?:Item|Component)?$", last)
    word = m.group(1) if m else re.sub(r"(Blueprint|Component|Item)$", "", last)
    return re.sub(r"(?<=[a-z])(?=[A-Z])", " ", word)


# Üblicher Dukatenwert, falls er für ganz neue Teile noch in keiner Quelle steht
DUCATS_USUAL = {"Common": 15, "Uncommon": 45, "Rare": 100}


def relic_rarity(chance):
    """Seltenheit nach der Chance im intakten Relikt. (Die Drop-Tabelle nennt auch die häufigen 25,33 % "Uncommon".)"""
    return None if chance is None else "Common" if chance >= 20 else "Uncommon" if chance >= 10 else "Rare"


def describe_rarity(chance):
    if chance is None:
        return "?"
    if chance >= 20:
        return "gewöhnlich"
    if chance >= 10:
        return "ungewöhnlich"
    return "selten"


def build(out_dir):
    version, data = fetch_package()
    ws = fetch_worldstate()
    xp = fetch_export_plus()
    drops = droptable.fetch()
    planet_res(xp)
    learn_regions(xp)
    de = data["de"]
    # Offizielle Missionstypen ergänzen (z. B. Defection -> Seitenwechsel)
    mt_en, mt_de = ws["missionTypes"]
    for k, v in mt_en.items():
        if k in mt_de and v["value"] not in TYPE_DE:
            TYPE_DE[v["value"]] = mt_de[k]["value"]
    for n in data["Node"]:
        d = de.get(n["uniqueName"]) or {}
        NODE_DE.setdefault(n.get("name"), nice(d.get("name") or n["name"]))
        PLANET_DE.setdefault(n.get("systemName"), d.get("systemName") or n.get("systemName"))
    for alias, planet in droptable.PLANET_ALIAS.items():
        PLANET_DE[alias] = PLANET_DE.get(planet, planet)
    components = {c["uniqueName"]: c for c in data["Components"]}
    # Ressourcen (Orokin-Zelle, Neuralsensoren …) für den Bau-Check
    resources = {}
    for f in ["Misc", "Resources", "Gear", "Components"]:
        for x in data[f]:
            resources.setdefault(x["uniqueName"], x)
    relic_index = build_relic_index(data["Relics"], xp, drops)
    used_res = {}

    def res_entry(uid, count):
        r = resources.get(uid)
        xr = xp["resources"].get(uid) or {}
        en = (r or {}).get("name") or xp["en"].get(xr.get("name", ""), "") or part_name_from_id(uid)
        dn = (de.get(uid) or {}).get("name") or xp["de"].get(xr.get("name", ""), "") or en
        used_res.setdefault(en, (uid, nice(dn)))
        return {"n": en, "de": nice(dn), "c": count}

    items, farm = {}, {}
    # Glossar vorab aus allen Items (für Händler- und Quest-Texte in den Farm-Hinweisen)
    pre_items = {it["uniqueName"]: {"name": it.get("name"), "de": nice((de.get(it["uniqueName"]) or {}).get("name") or it.get("name") or "")}
                 for f in ITEM_FILES for it in data[f] if it.get("name")}
    pre_owner = {c["uniqueName"]: it["uniqueName"] for f in ITEM_FILES for it in data[f] for c in it.get("components") or []}
    masterable_ids = {it["uniqueName"] for f in ITEM_FILES for it in data[f] if it.get("masterable")}
    global GLOSSARY_FULL
    GLOSSARY_FULL = build_glossary(data, ws, pre_owner, pre_items)
    GLOSSARY.update({k.lower(): v for k, v in GLOSSARY_FULL.items()})
    for f in ITEM_FILES:
        for it in data[f]:
            if not it.get("masterable") or it.get("name") in UNOBTAINABLE:
                continue
            pc = it.get("productCategory", "")
            group = "Modular" if pc in EXPECTED_FILE and f not in EXPECTED_FILE[pc] else GROUP_BY_PRODUCT.get(pc, "Sonstiges")
            # Necramechs gehen bis Rang 40, auch wenn die Datenbank es nicht vermerkt.
            cap = it.get("maxLevelCap") or (40 if pc == "MechSuits" else 30)
            uid = it["uniqueName"]
            items[uid] = {
                "id": uid, "name": it["name"], "de": nice((de.get(uid) or {}).get("name") or it["name"]), "group": group, "frame": pc in FRAME_LIKE, "cap": cap,
                "mr": int(it.get("masteryReq") or 0), "prime": bool(it.get("isPrime")),
                "vaulted": bool(it.get("vaulted")), "img": it.get("imageName"),
                "wiki": it.get("wikiaUrl"), "released": it.get("releaseDate"),
            }

            parts = []
            for c in it.get("components") or []:
                cuid = c["uniqueName"]
                comp = components.get(cuid) or {}
                if not is_part(cuid):
                    continue  # Ressourcen wie Orokin-Zelle sind keine Bauteile
                name = comp.get("name") or part_name_from_id(cuid)
                info = farm_for_part(comp, relic_index) if comp else None
                if not info and name == "Blueprint" and it.get("bpCost"):
                    info = {"how": "market", "options": [{"text": f"Markt: Blaupause für {it['bpCost']:,} Credits".replace(",", ".")}]}
                if not info:
                    info = {"how": "unknown", "options": []}
                part_de = nice((de.get(cuid) or {}).get("name") or GENERAL_DE.get(name) or name)
                if ":" in part_de:  # 'Bonewidow: Antrieb' -> 'Antrieb'
                    part_de = part_de.split(":", 1)[1].strip()
                entry = {"part": name, "de": part_de, "count": c.get("itemCount", 1), **info}
                rec = xp["by_result"].get(cuid) if name != "Blueprint" else None
                if rec:  # Bauteil kommt als Blaupause und muss in der Schmiede gebaut werden
                    entry["craft"] = {"res": [res_entry(g["ItemType"], g["ItemCount"]) for g in rec.get("ingredients") or []],
                                      "bc": rec.get("buildPrice"), "bt": rec.get("buildTime")}
                parts.append(entry)
            # Gesamtes Item direkt als Drop (z. B. manche Waffen und Begleiter)
            if not parts and it.get("drops") and not it.get("bpCost"):
                info = farm_for_part(it, relic_index)
                if info:
                    parts.append({"part": "Item", "count": 1, **info})
            # Ressourcen für die Haupt-Blaupause (Teile-Blaupausen haben in der Datenbank keine Rezepte)
            res, needs = [], []
            for c in it.get("components") or []:
                cuid = c["uniqueName"]
                if cuid in masterable_ids:  # anderes Item als Zutat, z. B. 2× Lex Prime für Aklex Prime
                    needs.append({"i": cuid, "c": c.get("itemCount", 1)})
                    continue
                if is_part(cuid):
                    continue
                r = resources.get(cuid) or {}
                en = r.get("name") or part_name_from_id(cuid)
                res.append({"n": en, "de": nice((de.get(cuid) or {}).get("name") or en), "c": c.get("itemCount", 1)})
                used_res.setdefault(en, (cuid, res[-1]["de"]))
            market = {}
            if it.get("bpCost"):
                market["credits"] = it["bpCost"]
            if it.get("marketCost"):
                market["platinum"] = it["marketCost"]
            build_info = {k: v for k, v in (("res", res), ("needs", needs), ("bt", it.get("buildTime")), ("bc", it.get("buildPrice"))) if v}
            if parts or market or build_info:
                farm[uid] = {"parts": parts, **({"market": market} if market else {}), **build_info}

    # Relikte: Belohnungen dem meisterbaren Item zuordnen, damit die App "brauchst du noch" erkennt.
    part_owner = {}
    for f in ITEM_FILES:
        for it in data[f]:
            if it["uniqueName"] in items:
                for c in it.get("components") or []:
                    part_owner[c["uniqueName"]] = it["uniqueName"]
    names_by_len = sorted(((i["name"], uid) for uid, i in items.items()), key=lambda x: -len(x[0]))

    def owner_by_name(reward_name):
        for name, uid in names_by_len:
            if reward_name.startswith(name + " "):
                return uid
        return None

    relics = {}
    for r in data["Relics"]:
        if not r.get("name", "").endswith(" Intact"):
            continue
        base = r["name"][: -len(" Intact")]
        info = relic_index.get(base, {"vaulted": True, "best": []})
        rewards = []
        for rw in r.get("rewards") or []:
            uid = rw["item"]["uniqueName"]
            comp = components.get(uid, {})
            rewards.append({
                "n": rw["item"]["name"], "i": part_owner.get(uid) or owner_by_name(rw["item"]["name"]), "c": rw.get("chance"),
                "r": relic_rarity(rw.get("chance")), "d": comp.get("ducats") or comp.get("primeSellingPrice") or xp["ducats"].get(uid)
                or (DUCATS_USUAL.get(relic_rarity(rw.get("chance"))) if " Prime " in rw["item"]["name"] else None),
                "p": uid.rsplit("/", 1)[-1],  # Rezept-Name wie im EE.log ("PrimeBowGrip")
            })
        rewards.sort(key=lambda x: -(x["c"] or 0))
        relics[base] = {"u": r["uniqueName"].rsplit("/", 1)[-1], "v": info["vaulted"], **({"pl": 1} if info.get("legend") else {}), "best": [{"text": t, **({"tip": tip} if tip else {}), **({"rh": rh} if rh else {})} for _, t, tip, rh in info["best"][:5]], "rw": rewards}

    eterna = requiem_eterna(xp, drops, relic_index, de)
    if eterna:
        relics["Requiem Eterna"] = eterna
    # Vault-Status aus den Relikten selbst: ein Prime-Item ist im Vault, sobald ein Teil in keinem aktuellen Relikt steckt.
    # "legend": Prime Legends (seit Update 45 dauerhaft auf Perita), wandert also nicht mehr in den Vault.
    live, legend, known = set(), set(), set()
    for x in relics.values():
        for rw in x["rw"]:
            if rw.get("i"):
                known.add((rw["i"], rw["n"]))
                if not x["v"]:
                    live.add((rw["i"], rw["n"]))
                    if x.get("pl"):
                        legend.add(rw["i"])
    for uid, it in items.items():
        mine = {k for k in known if k[0] == uid}
        if it["prime"] and mine:
            it["vaulted"] = not mine <= live
        if uid in legend:
            it["legend"] = True

    data_items = sorted(items.values(), key=lambda x: (x["group"], x["name"]))
    write(f"{out_dir}/items.json", {"source": f"@wfcd/items {version}", "count": len(data_items), "items": data_items})
    where = {}
    for en, (uid, dn) in sorted(used_res.items()):
        w = res_where(en, resources.get(uid), uid)
        if w:
            where[en] = w
    write(f"{out_dir}/farm.json", {"source": f"@wfcd/items {version} + warframe-public-export-plus {xp['version']}", "farm": farm, "resWhere": where, "nodeFaction": node_factions(xp)})
    write(f"{out_dir}/relics.json", {"source": f"@wfcd/items {version} + offizielle Drop-Tabelle vom {droptable.stamp(drops)}", "asOf": droptable.stamp(drops), "relics": relics})
    mods = build_mods(data["Mods"], de)
    write(f"{out_dir}/mods.json", {"source": f"@wfcd/items {version}", "count": len(mods), "mods": mods})
    names = build_inventory_names(data, de, items, farm, mods, used_res)
    write(f"{out_dir}/inventory-names.json", {"source": f"@wfcd/items {version}", "count": len(names), "names": names})
    glossary = GLOSSARY_FULL
    write(f"{out_dir}/glossary-de.json", {"source": f"@wfcd/items {version} + warframe-worldstate-data", "terms": glossary})
    print(f"{len(data_items)} Items, {len(farm)} mit Farm-Infos, {len(relics)} Relikte, {len(mods)} Mods, {len(glossary)} Begriffe (@wfcd/items {version})")


# ---------- Mods ----------
# Art der Mod (wie die Filter im Mod-Bildschirm des Spiels), Riven/Fokus/Set-Platzhalter fliegen raus.
MOD_KIND = {
    "Warframe Mod": "Warframe", "Primary Mod": "Primär", "Shotgun Mod": "Primär", "Secondary Mod": "Sekundär",
    "Melee Mod": "Nahkampf", "Stance Mod": "Haltung", "Companion Mod": "Begleiter", "Archwing Mod": "Archwing",
    "Arch-Gun Mod": "Archwing", "Arch-Melee Mod": "Archwing", "Necramech Mod": "Necramech", "Parazon Mod": "Parazon",
    "K-Drive Mod": "K-Drive", "Railjack Mod": "Railjack", "Plexus Mod": "Railjack", "Posture Mod": "Begleiter",
    "Peculiar Mod": "Sonstiges", "Tektolyst Artifact Mod": "Sonstiges",
}
COMPAT_DE = {
    "Rifle": "Gewehr", "Shotgun": "Schrotflinte", "Pistol": "Pistole", "Melee": "Nahkampf", "Archgun": "Arch-Gewehr",
    "Archmelee": "Arch-Nahkampf", "Claws": "Klauen", "Companion": "Begleiter", "Any": "Alle", "Assault Rifle": "Sturmgewehr",
    "Sniper": "Scharfschützengewehr", "Robotic": "Roboter", "Thrown Melee": "Wurfwaffen", "Primary": "Primärwaffe",
    "Beast": "Bestie", "Bow": "Bogen", "Daggers": "Dolche", "Dual Daggers": "Doppeldolche", "Polearms": "Stangenwaffen",
    "Swords": "Schwerter", "Nikanas": "Nikanas", "Whips": "Peitschen", "Dual Swords": "Doppelschwerter",
    "Heavy Blade": "Schwere Klingen", "Fists": "Fäuste", "Glaives": "Glefen", "Hammers": "Hämmer", "Machetes": "Macheten",
    "Sword And Shield": "Schwert und Schild", "Tonfas": "Tonfas", "Scythes": "Sensen", "Staves": "Stäbe",
    "Rapiers": "Rapiere", "Blade And Whip": "Klinge und Peitsche", "Gunblade": "Gunblade", "Sparring": "Sparring",
    "Nunchaku": "Nunchakus", "Hound": "Hund", "Sentinel": "Sentinel", "Mod": "Mod", "Warframe": "Warframe",
}
POL_DE = {"madurai": "Madurai", "vazarin": "Vazarin", "naramon": "Naramon", "zenurik": "Zenurik", "unairu": "Unairu",
          "penjaga": "Penjaga", "umbra": "Umbra", "universal": "Universal", "aura": "Aura"}


def mod_text(s):
    """Spiel-Platzhalter wie <DT_FIRE_COLOR> entfernen."""
    s = re.sub(r"<LINE_SEPARATOR>|\\n|\n", " ", s)
    s = re.sub(r"<[^>]+>", "", s)
    return re.sub(r"\s+", " ", s).strip()


def mod_sources(x):
    """Beste Missionen (Überleben/Verteidigung bevorzugt), beste Gegner und Händler getrennt."""
    missions, enemies, vendors = {}, {}, []
    if any(re.match(r"Requiem \S+ Relic", d.get("location", "")) for d in x.get("drops") or []):
        # Seit Update 42 gibt es nur noch Requiem Eterna, die alten Requiem-Relikte nur bei Palladino
        return [{"text": "Relikt Requiem Eterna · 12,5 %"}, {"text": "Das Relikt gibt es bei Kuva-Flut (100 %) und Kuva-Siphon (50 %), selten auch von Thralls und Jagdhunden (5 %)."}]
    for d in x.get("drops") or []:
        text, ch = d.get("location", ""), d.get("chance")
        if "Conclave" in text:
            continue
        loc = parse_location(text)
        if loc["kind"] in ("mission", "bounty"):
            key = (loc["kind"], loc.get("where"), loc.get("type"), loc.get("level"))
            g = missions.setdefault(key, {"loc": dict(loc), "rots": set(), "chance": 0, "score": 0})
            if loc.get("rot"):
                g["rots"].add(loc["rot"])
            g["chance"] = max(g["chance"], ch or 0)
            g["score"] = max(g["score"], score(loc, ch))
        elif ch and ch < 100 and not re.search(r", |Rotation|Cache|Tier", text):
            enemies[text] = max(enemies.get(text, 0), ch)
        else:
            t = vendor_de(text)
            if t not in vendors:
                vendors.append(t)
    out = []
    for g in sorted(missions.values(), key=lambda g: -g["score"])[:2]:
        loc = g["loc"]
        loc["rot"] = "/".join(sorted(g["rots"])) or None
        tip = tip_for(loc)
        out.append({"text": describe(loc, g["chance"]), **({"tip": tip} if tip else {})})
    for name, ch in sorted(enemies.items(), key=lambda kv: -kv[1])[:2]:
        pct = f"{ch:.2f}".rstrip("0").rstrip(".").replace(".", ",")
        out.append({"text": f"Gegner: {gloss(name)} · {pct} % pro Kill"})
    for t in vendors[: 3 - min(len(out), 2)]:
        out.append({"text": t})
    return out


def mod_fallback(x):
    n = x["name"]
    if x.get("type") == "Companion Mod" and "/Precept" in x["uniqueName"] or "Precept" in x["uniqueName"]:
        return [{"text": "Präzept: kommt mit dem Begleiter bzw. seiner Waffe"}]
    if n.startswith("Primed "):
        return [{"text": "Baro Ki'Teer (Void-Händler, kommt alle 2 Wochen an ein Relais)"}]
    if n.startswith("Galvanized "):
        return [{"text": "Schiedsgerichte (Arbitrations): Händler im Relais gegen Vitus-Essenz"}]
    return []


def build_mods(raw, de):
    mods, seen = [], set()
    for x in raw:
        uid, kind = x["uniqueName"], MOD_KIND.get(x.get("type"))
        # Codex-lose Einträge sind Helminth-/Fokus-Kram. Beschädigte Versionen (Beginner/Intermediate) fliegen
        # unten bei den Doppelungen raus, wenn es die normale Version gibt.
        if not kind or not x.get("rarity") or x.get("excludeFromCodex"):
            continue
        if uid in seen:
            continue
        seen.add(uid)
        d = de.get(uid) or {}
        stats = d.get("levelStats") or x.get("levelStats") or []
        # Railjack-Mods haben in den Daten drei Ränge mehr, als man im Spiel erreicht (Rest der alten Avionik)
        stats = stats[:(x.get("fusionLimit") or 0) + 1] if kind == "Railjack" else stats
        top = [mod_text(t) for t in (stats[-1]["stats"] if stats else [])]
        low = [mod_text(t) for t in (stats[0]["stats"] if len(stats) > 1 else [])]
        compat = (x.get("compatName") or "").title() if (x.get("compatName") or "").isupper() else (x.get("compatName") or "")
        compat_de = COMPAT_DE.get(compat) or gloss(compat) if compat else ""
        e = {
            "id": uid.replace("/Lotus/Upgrades/Mods/", "~/"), "n": x["name"], "de": nice(d.get("name") or x["name"]), "k": kind,
            "r": x["rarity"], "p": POL_DE.get(x.get("polarity") or "", ""), "dr": x.get("baseDrain"), "max": x.get("fusionLimit") or 0,
            "st": top, "img": x.get("imageName"), "w": x.get("wikiaUrl"), "rel": (x.get("releaseDate") or "")[:10],
        }
        if compat_de and compat_de not in ("Warframe", "Alle"):
            e["c"] = compat_de
        if low and low != top:
            e["st0"] = low
        # isAugment ist in den Daten unzuverlässig (steht z. B. bei Vitalität), daher selbst erkennen
        if "Augment" in uid or (kind == "Warframe" and e.get("c") and e["c"] != "Aura" and "/Powersuits/" in uid):
            e["aug"] = 1
        if x["name"].startswith("Primed "):
            e["prime"] = 1
        if x.get("isExilus"):
            e["ex"] = 1
        if x.get("type") == "Stance Mod":
            e["stance"] = 1
        if x.get("modSet"):
            e["set"] = nice(x["modSet"].rsplit("/", 1)[-1].replace("SetMod", "").replace("Set", ""))
        if not x.get("tradable") and "/Immortal/" not in x["uniqueName"]:  # Requiem-Mods sind handelbar (Wiki), WFCD sagt nein
            e["nt"] = 1
        src = mod_sources(x) or mod_fallback(x)
        if src:
            e["src"] = src
        if x.get("drops"):
            e["ns"] = len({dd.get("location") for dd in x["drops"]})
        mods.append(e)
    # Doppelte Einträge mit gleichem Namen (beschädigte oder alte Versionen): die normale behalten
    best = {}
    for m in mods:
        key = (m["n"], m["k"], m.get("c"))
        rank = (not re.search(r"/(Beginner|Intermediate)/", m["id"]), m["n"].startswith("Primed ") or "/Expert/" not in m["id"],
                bool(m.get("src")), -len(m["id"]))
        if key not in best or rank > best[key][0]:
            best[key] = (rank, m)
    mods = sorted((m for _, m in best.values()), key=lambda m: (m["k"], m["de"]))
    return mods


# Allgemeine Spielbegriffe, die nicht als Item in den Daten stehen (Begriffe wie im deutschen Client).
GENERAL_DE = {
    "Blueprint": "Blaupause", "Main Blueprint": "Haupt-Blaupause", "Standing": "Ansehen", "Foundry": "Schmiede",
    "Market": "Markt", "Syndicate": "Syndikat", "Syndicates": "Syndikate", "Relay": "Relais", "Tenno Relay": "Tenno-Relais",
    "Clan Dojo": "Clan-Dojo", "Dojo": "Dojo", "Tenno Lab": "Tenno-Labor", "Chem Lab": "Chemielabor",
    "Energy Lab": "Energielabor", "Bio Lab": "Biolabor", "Orokin Lab": "Orokin-Labor", "Bounty": "Kopfgeld",
    "Bounties": "Kopfgelder", "Relic": "Relikt", "Relics": "Relikte", "Void Relic": "Void-Relikt",
    "Void Relics": "Void-Relikte", "Void Fissure": "Void-Riss", "Void Fissures": "Void-Risse", "Platinum": "Platin",
    "Credits": "Credits", "Mastery Rank": "Meisterschaftsrang", "Incubator": "Inkubator", "Rotation": "Rotation",
    "Quest": "Quest", "Invasion": "Invasion", "Invasions": "Invasionen", "Alert": "Alarm", "Alerts": "Alarme",
    "Nightwave": "Nightwave", "Steel Path": "Stählerner Pfad", "The Steel Path": "Der Stählerne Pfad",
    "Prime Vault": "Prime-Vault", "Vaulted": "Im Vault", "Isolation Vault": "Isolationsgewölbe",
    "Isolation Vaults": "Isolationsgewölbe", "Necramech": "Necramech", "Companion": "Begleiter",
    "Companions": "Begleiter", "Common": "Gewöhnlich", "Uncommon": "Ungewöhnlich", "Rare": "Selten",
    "Legendary": "Legendär", "Intact": "Intakt", "Exceptional": "Außergewöhnlich", "Flawless": "Makellos",
    "Radiant": "Strahlend", "Source": "Quelle", "Chance": "Chance", "Location": "Ort", "Mission": "Mission",
    "Rewards": "Belohnungen", "Reward": "Belohnung", "Cost": "Kosten", "Rank": "Rang", "Item": "Gegenstand",
    "Drop Chance": "Drop-Chance", "Expected": "Erwartet", "Enemy": "Gegner", "Node": "Knoten", "Planet": "Planet",
    "Type": "Typ", "Tier": "Stufe", "Total": "Gesamt", "Component": "Bauteil", "Components": "Bauteile",
    "Part": "Bauteil", "Parts": "Bauteile", "Resource": "Ressource", "Resources": "Ressourcen",
    "Event": "Event", "Vendor": "Händler", "Offering": "Angebot", "Price": "Preis", "Requirements": "Voraussetzungen",
    "Kuva Lich": "Kuva Lich", "Sister of Parvos": "Schwester von Parvos",
}


def nice(name):
    """'ANDENKEN: SOHN' -> 'Andenken: Sohn' (manche Einträge stehen in Großbuchstaben in den Daten)."""
    return name.title() if name.isupper() and len(name) > 4 else name


def build_glossary(data, ws, part_owner, items):
    de = data["de"]
    gl = {}

    def add(en, dn):
        if en and dn and en != dn and en not in gl:
            gl[en] = nice(dn)

    for k, v in GENERAL_DE.items():
        add(k, v)
    for key, (en_map, de_map) in ws.items():
        field = "value" if key == "missionTypes" else "name" if key == "syndicatesData" else "value"
        for k, v in en_map.items():
            add(v.get(field) or v.get("value") or v.get("name"), (de_map.get(k) or {}).get(field) or (de_map.get(k) or {}).get("value") or (de_map.get(k) or {}).get("name"))
    for n in data["Node"]:
        d = de.get(n["uniqueName"]) or {}
        add(n.get("name"), d.get("name"))
        add(n.get("systemName"), d.get("systemName"))
        NODE_DE.setdefault(n.get("name"), nice(d.get("name") or n.get("name")))
        PLANET_DE.setdefault(n.get("systemName"), d.get("systemName") or n.get("systemName"))
    # Bauteil-Namen zuerst ("Stock" ist in Tabellen fast immer der Schaft, nicht Kahls Vorräte)
    generic0 = {}
    for c in data["Components"]:
        dname = (de.get(c["uniqueName"]) or {}).get("name")
        if c.get("name") and dname and ":" not in dname:
            generic0.setdefault(c["name"], {}).setdefault(dname, 0)
            generic0[c["name"]][dname] += 1
    for cname, counts in generic0.items():
        add(cname, max(counts, key=counts.get))
    for f in ITEM_FILES + ["Resources", "Gear", "Quests"]:
        for it in data[f]:
            add(it.get("name"), (de.get(it.get("uniqueName")) or {}).get("name"))
    # Bauteile: 'Gara Neuroptics' -> 'Gara Neuroptik', 'Gara Neuroptics Blueprint' -> 'Gara Neuroptik Blaupause'
    generic = {}
    for c in data["Components"]:
        uid, cname = c["uniqueName"], c.get("name")
        dname = (de.get(uid) or {}).get("name")
        owner = items.get(part_owner.get(uid) or "")
        if not cname or not dname:
            continue
        generic.setdefault(cname, {}).setdefault(dname, 0)
        generic[cname][dname] += 1
        if owner:
            full_de = dname if ":" in dname else f"{owner['de']} {dname}"
            add(f"{owner['name']} {cname}", full_de)
            add(f"{owner['name']} {cname} Blueprint", f"{full_de} Blaupause")
    for cname, counts in generic.items():
        add(cname, max(counts, key=counts.get))
    for it in items.values():
        add(f"{it['name']} Blueprint", f"{it['de']} Blaupause")
    return gl


def build_inventory_names(data, de, items, farm, mods, used_res):
    """Liste [deutscher Name wie im Spiel, Kategorie, Schlüssel, englischer Name] für das Inventur-Programm.

    Kategorien und Schlüssel passen zu den Dateien auf Branch data:
      part   -> owned-parts.json have  "<uid>|<Teil>"     (gebautes Bauteil bzw. Prime-Teil)
      partbp -> owned-parts.json bp    "<uid>|<Teil>"     (Bauteil-Blaupause)
      mainbp -> owned-parts.json have  "<uid>|Blueprint"  (Haupt-Blaupause)
      item   -> gebautes Item (uid)
      relic  -> owned-relics.json "Meso D8"
      mod    -> owned-parts.json mods  (Mod-id aus mods.json)
      res    -> owned-parts.json res   (englischer Name)
      arcane / other -> nur im vollen Bestand (owned-inventory.json)
    """
    out, seen = [], set()

    def add(dn, cat, key, en=""):
        dn = (dn or "").strip()
        if not dn or (dn.lower(), cat) in seen:
            return
        seen.add((dn.lower(), cat))
        out.append([dn, cat, key, en])

    for uid, f in farm.items():
        it = items.get(uid)
        if not it:
            continue
        for p in f.get("parts") or []:
            if p["part"] == "Item":
                continue
            if p["part"] == "Blueprint":
                add(f"{it['de']} Blaupause", "mainbp", f"{uid}|Blueprint", f"{it['name']} Blueprint")
                continue
            pde = p.get("de") or p["part"]
            # Im Spiel: "Lex Prime: Gehäuse", "Gyre: Chassis Blaupause"; ohne Doppelpunkt als Ausweichform
            for full in (f"{it['de']}: {pde}", f"{it['de']} {pde}"):
                add(full, "part", f"{uid}|{p['part']}", f"{it['name']} {p['part']}")
                add(f"{full} Blaupause", "partbp", f"{uid}|{p['part']}", f"{it['name']} {p['part']} Blueprint")
    for uid, it in items.items():
        add(it["de"], "item", uid, it["name"])
    for r in data["Relics"]:
        if r.get("name", "").endswith(" Intact"):
            base = r["name"][: -len(" Intact")]
            era, code = base.split(" ", 1)
            add(f"{era}-Relikt: {code}", "relic", base, f"{base} Relic")
    for m in mods:
        add(m["de"], "mod", m["id"], m["n"])
    for a in data["Arcanes"]:
        if a.get("name"):
            add(nice((de.get(a["uniqueName"]) or {}).get("name") or a["name"]), "arcane", a["uniqueName"], a["name"])
    for en, (uid, dn) in used_res.items():
        add(dn, "res", en, en)
    for f in ["Resources", "Fish"]:
        for x in data[f]:
            if x.get("name"):
                add(nice((de.get(x["uniqueName"]) or {}).get("name") or x["name"]), "res", x["name"], x["name"])
    for f in ITEM_FILES + ["Misc", "Gear", "Railjack", "Components"] + OTHER_FILES:
        for x in data[f]:
            if x.get("name") and x["uniqueName"] not in items:
                add(nice((de.get(x["uniqueName"]) or {}).get("name") or x["name"]), "other", x["uniqueName"], x["name"])
    out.sort(key=lambda e: (e[1], e[0]))
    return out


def write(path, obj):
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(obj, fh, ensure_ascii=False, separators=(",", ":"))


if __name__ == "__main__":
    build(sys.argv[1] if len(sys.argv) > 1 else "data")
