"""Fische, Bergbau, Tiere und Syndikate für die Themenseiten. Wird von build_wissen.py aufgerufen (nutzt dessen Ctx).

  data/wissen-natur.json      {"fish": [[engl., de, Bild, Gebiet, Ort, Zeit, Häufigkeit, Köder, [Ansehen klein, mittel, groß], [[Teil engl., de, klein, groß]]]],
                               "gems": [[engl., de, Bild, Gebiet, "ore"|"gem", Häufigkeit, Ansehen, geschliffen engl., de]],
                               "animals": [[Familie, Gebiet, [[de, Bild, Häufigkeit, Ansehen, Phase]]]]}
  data/wissen-syndikate.json  {"syn": {Tag: {"de", "txt", "ranks": [[Stufe, Titel, Kosten in Ansehen, Credits, [[de, Anzahl, engl.]]]], "med": [[de, Ansehen]],
                               "ally": {Tag: Wert}, "shops": [[Händler, Währung (leer = Ansehen), [[Name, Art, Preis, Anzahl, Rang, Verweis]]]]}}}
                               Verweis: "i:<Item-ID>|<Teil>", "m:<Mod-ID>", "a:<Arkanum engl.>", "r:<Ressource engl.>"

Orte, Zeiten, Köder und Häufigkeiten stehen in keinen Spieldaten. Die Tabellen unten sind aus dem Wiki abgeschrieben
(Seiten Fishing, Mining und Conservation, Stand 24.12.2026). Alles andere kommt aus den Spieldaten.
"""
import re

# ---------- Fische ----------
# engl. Name: (Gebiet, Ort, Zeit, Häufigkeit, Köder engl. oder "")
#   Zeit: d = Tag, n = Nacht, w = warm, c = kalt, f = Fass, v = Vome, dn/wc/fv = immer
FISH = {
    "Mawfish": ("poe", "see", "d", 1, ""), "Charc Eel": ("poe", "see", "dn", 1, ""), "Norg": ("poe", "see", "n", 3, "Norg Bait"),
    "Yogwun": ("poe", "teich", "d", 1, ""), "Khut-Khut": ("poe", "teich", "d", 1, ""), "Mortus Lungfish": ("poe", "teich", "dn", 1, ""),
    "Cuthol": ("poe", "teich", "n", 3, "Cuthol Bait"), "Goopolla": ("poe", "meer", "dn", 1, ""), "Tralok": ("poe", "meer", "d", 2, ""),
    "Sharrac": ("poe", "meer", "dn", 2, "Twilight Bait"), "Karkina": ("poe", "meer", "dn", 2, "Twilight Bait"),
    "Murkray": ("poe", "meer", "dn", 3, "Murkray Bait"), "Glappid": ("poe", "meer", "n", 3, "Glappid Bait"),
    "Echowinder": ("vallis", "see", "w", 1, ""), "Kriller": ("vallis", "see", "w", 1, "Kriller Bait"), "Sapcaddy": ("vallis", "see", "c", 1, "Broad-Spectrum Bait"),
    "Longwinder": ("vallis", "see", "w", 3, "Longwinder Bait"), "Eye-Eye": ("vallis", "teich", "w", 1, "Narrow-Spectrum Bait"),
    "Tink": ("vallis", "teich", "c", 1, "Broad-Spectrum Bait"), "Brickie": ("vallis", "teich", "w", 1, "Broad-Spectrum Bait"),
    "Recaster": ("vallis", "teich", "c", 1, "Narrow-Spectrum Bait"), "Tromyzon": ("vallis", "teich", "c", 3, "Tromyzon Bait"),
    "Scrubber": ("vallis", "hoehle", "wc", 1, ""), "Mirewinder": ("vallis", "hoehle", "wc", 1, "Mirewinder Bait"),
    "Charamote": ("vallis", "hoehle", "wc", 3, "Charamote Bait"), "Synathid": ("vallis", "hoehle", "wc", 3, "Synathid Bait"),
    "Kymaeros": ("deimos", "oben", "fv", 1, ""), "Cryptosuctus": ("deimos", "oben", "f", 1, ""), "Lobotriscid": ("deimos", "oben", "v", 1, ""),
    "Ostimyr": ("deimos", "oben", "f", 2, "Fass Residue"), "Glutinox": ("deimos", "oben", "v", 2, "Fass Residue"),
    "Aquapulmo": ("deimos", "oben", "v", 3, "Processed Fass Residue"), "Flagellocanth": ("deimos", "oben", "fv", 3, "Processed Fass Residue"),
    "Barbisteo": ("deimos", "hoehle", "fv", 1, ""), "Amniophysi": ("deimos", "hoehle", "fv", 1, ""),
    "Vitreospina": ("deimos", "hoehle", "fv", 2, "Fass Residue"), "Duroid": ("deimos", "hoehle", "fv", 2, "Vome Residue"),
    "Chondricord": ("deimos", "hoehle", "fv", 2, "Vome Residue"), "Myxostomata": ("deimos", "hoehle", "v", 3, "Processed Vome Residue"),
}
# ---------- Bergbau ----------
# Häufigkeit: 1 gewöhnlich, 2 ungewöhnlich, 3 selten, 4 besonders (nur mit gutem Bohrer)
GEMS = {
    "poe": {"ore": {"Coprun": 1, "Pyrol": 1, "Ferros": 2, "Auron": 3}, "gem": {"Azurite": 1, "Devar": 1, "Veridos": 2, "Crimzian": 3, "Sentirum": 4, "Nyth": 4}},
    "vallis": {"ore": {"Axidite": 1, "Travoride": 1, "Venerol": 2, "Hesperon": 3}, "gem": {"Phasmin": 1, "Noctrul": 1, "Goblite": 2, "Amarast": 3, "Zodian": 4, "Thyst": 4}},
    "deimos": {"ore": {"Adramalium": 1, "Bapholite": 1, "Namalon": 2, "Thaumica": 3}, "gem": {"Dagonic": 1, "Tiametrite": 1, "Heciphron": 2, "Necrathene": 3, "Embolos": 4, "Xenorhast": 4}},
}
# ---------- Tiere ----------
# Familie: (Gebiet, gewöhnlich, selten, sehr selten); f/v = kommt fast nur bei Fass oder Vome
ANIMALS = {
    "Kuaka": ("poe", "Plains Kuaka", "Ashen Kuaka", "Ghost Kuaka"), "Condroc": ("poe", "Common Condroc", "Rogue Condroc", "Emperor Condroc"),
    "Mergoo": ("poe", "Coastal Mergoo", "Woodland Mergoo", "Splendid Mergoo"), "Vasca": ("poe", "Ostia Vasca Kavat", "Bau Vasca Kavat", "Nephil Vasca Kavat"),
    "Pobber": ("vallis", "Sunny Pobber", "Delicate Pobber", "Subterranean Pobber"), "Virmink": ("vallis", "White-Breasted Virmink", "Dusky-Headed Virmink", "Red-Crested Virmink"),
    "Sawgaw": ("vallis", "Flossy Sawgaw", "Alpine Monitor Sawgaw", "Frogmouthed Sawgaw"), "Bolarola": ("vallis", "Spotted Bolarola", "Black-Banded Bolarola", "Thorny Bolarola"),
    "Horrasque": ("vallis", "Dappled Horrasque", "Swimmer Horrasque", "Horrasque Stormer"), "Stover": ("vallis", "Sentinel Stover", "Fuming Dax Stover", "Fire-Veined Stover"),
    "Kubrodon": ("vallis", "Brindle Kubrodon", "Vallis Kubrodon", "Kubrodon Incarnadine"),
    "Cryptilex": ("deimos", "Burrowing Cryptilex", "Septic Cryptilex", "Caustic Cryptilex"), "Undazoa": ("deimos", "Umber Undazoa", "Vaporous Undazoa:f", "Howler Undazoa:v"),
    "Avichaea": ("deimos", "Common Avichaea", "Sporule Avichaea:v", "Viscid Avichaea:f"), "Vulpaphyla": ("deimos", "Sly Vulpaphyla", "Crescent Vulpaphyla:v", "Panzer Vulpaphyla:f"),
    "Predasite": ("deimos", "Vizier Predasite", "Pharaoh Predasite", "Medjay Predasite"), "Velocipod": ("deimos", "Purple Velocipod", "Green Velocipod", "White Velocipod"),
    "Nexifera": ("deimos", "Amethyst Nexifera", "Viridian Nexifera", "Scarlet Nexifera"),
}


def natur(c, images):
    """images: interne ID -> Bildname (aus @wfcd/items)."""
    R, en = c.X["ExportResources"], lambda k: c.en.get(k, "")
    by = {}
    for uid, r in R.items():
        by.setdefault(en(r["name"]).lower(), uid)
    fish = {}
    for uid, r in R.items():
        if r.get("dissectionParts"):
            size = "L" if "Large" in uid else "M" if "Medium" in uid else "S"
            fish.setdefault(en(r["name"]), {})[size] = uid
    missing = set(FISH) ^ set(fish)
    if missing:
        print("Hinweis: Fische ohne vollständige Angaben:", sorted(missing))
    out = []
    for n, (reg, ort, zeit, sel, bait) in FISH.items():
        f = fish.get(n)
        if not f:
            continue
        s, l = R[f["S"]], R[f["L"]]
        big = {p["ItemType"]: p["ItemCount"] for p in l["dissectionParts"]}
        parts = [[en(R[p["ItemType"]]["name"]), c.t(R[p["ItemType"]]["name"]), p["ItemCount"], big.get(p["ItemType"], 0)] for p in s["dissectionParts"] if p["ItemType"] in R]
        b = by.get(bait.lower()) if bait else None
        bde = c.t(R[b]["name"]) if b else c.by_en.get(bait.lower(), bait)
        st = [R[f[x]].get("standingBonus") or 0 for x in "SML"]
        out.append([n, c.t(s["name"]), images.get(f["S"], ""), reg, ort, zeit, sel, bde, st if any(st) else None, parts])
    raw_to_cut = {}
    for rec in c.recipes.values():
        if "/Items/Gems/" in rec.get("resultType", ""):
            for i in rec.get("ingredients") or []:
                # Nur innerhalb eines Gebiets, einzelne Legierungen brauchen auch Mineralien von anderen Planeten
                if i["ItemType"].rsplit("/", 1)[0] == rec["resultType"].rsplit("/", 1)[0] and "Cut" not in i["ItemType"] and "Alloy" not in i["ItemType"]:
                    raw_to_cut.setdefault(i["ItemType"], rec["resultType"])
    standing = {m["itemType"]: m["standing"] for s in c.X["ExportSyndicates"].values() for m in s.get("medallions") or []}
    gems = []
    for reg, kinds in GEMS.items():
        for kind, l in kinds.items():
            for n, sel in l.items():
                uid = by.get(n.lower())
                if not uid:
                    print("Hinweis: Mineral unbekannt:", n)
                    continue
                cut = raw_to_cut.get(uid)
                gems.append([n, c.t(R[uid]["name"]), images.get(uid, ""), reg, kind, sel, standing.get(uid, 0), en(R[cut]["name"]) if cut else "", c.t(R[cut]["name"]) if cut else ""])
    A = {}
    for uid, a in c.X["ExportAnimals"].items():
        if a.get("conservation"):
            A.setdefault(en(a["name"]), a)
    animals = []
    for fam, (reg, *var) in ANIMALS.items():
        l = []
        for i, v in enumerate(var):
            n, _, phase = v.partition(":")
            a = A.get(n)
            if not a:
                print("Hinweis: Tier unbekannt:", n)
                continue
            l.append([c.t(a["name"]), images.get(a["conservation"]["itemReward"], ""), i + 1, a["conservation"].get("standingReward") or 0, phase])
        animals.append([fam, reg, l])
    return {"fish": out, "gems": gems, "animals": animals}


# ---------- Syndikate ----------
SHOPS = {
    "SteelMeridianSyndicate": ["Steel Meridian"], "ArbitersSyndicate": ["Arbiters of Hexis"], "CephalonSudaSyndicate": ["Cephalon Suda"],
    "PerrinSyndicate": ["The Perrin Sequence"], "RedVeilSyndicate": ["Red Veil"], "NewLokaSyndicate": ["New Loka"],
    "CetusSyndicate": ["Fisher Hai-Luk", "Hok", "Master Teasonai", "Old Man Suumbaat"], "QuillsSyndicate": ["The Quills"],
    "SolarisSyndicate": ["Rude Zuud", "Smokefinger", "Legs", "The Business"], "VentKidsSyndicate": ["Ventkids"], "VoxSyndicate": ["Vox Solaris"],
    "EntratiSyndicate": ["Grandmother", "Father", "Daughter", "Son", "Otak"], "NecraloidSyndicate": ["Necraloid"], "EntratiLabSyndicate": ["Bird 3"],
    "ZarimanSyndicate": ["Cavalero", "Hombask"], "HexSyndicate": ["Eleanor", "Minerva", "Quincy", "Amir", "Aoi", "Velimir", "Flare", "Kaya"],
    "KahlSyndicate": ["Kahl's Garrison"], "NightcapJournalSyndicate": ["Nightcap"], "LibrarySyndicate": ["Cephalon Simaris"], "ConclaveSyndicate": ["Conclave"],
}


def syndikate(c, items, res):
    """items: {engl. Name klein: ID} aus items.json, res: englische Namen aus resources.json (nur dafür gibt es Seiten)."""
    S, mods = c.X["ExportSyndicates"], {}
    for m in c.mods:
        mods.setdefault(m["n"].lower(), m)
    ids = set(items.values())
    arcs = {a["n"].lower(): a for a in c.arcanes}
    allnames, recipe = {}, {}
    for uid, key in c.names.items():
        allnames.setdefault(c.en.get(key, "").lower(), c.t(key))
    for uid, rec in c.recipes.items():
        n = c.en.get(c.names.get(rec["resultType"], ""), "").lower()
        if n:
            recipe.setdefault(n, uid)
    res = {n.lower(): n for n in res}

    cur = lambda n: own.get(n.lower()) or c.by_en.get(n.lower()) or {"Standing": "", "Stock (Kahl)": "Vorräte"}.get(n, n)

    # Pakete, die in den Spieldaten keinen eigenen Namen haben
    own = {"relic pack (3x random void relics)": "Relikt-Paket (3 zufällige Void-Relikte)", "exceptional sentient core conversion": "Umwandlung: Überragender Sentient Kern",
           "helminth invigoration blueprint": "Helminth-Segment: Kräftigung (Blaupause)", "random entrati tokens": "zufällige Andenken", "stormer horrasque tag": "Marke: Horrasque-Stürmer", "alpine monitor tag": "Marke: Bergwächter-Sawgaw"}

    def offer(o):
        name, kind, cost, qty, rank = o
        if name.lower() in own:
            return [own[name.lower()], kind, cost, qty, rank, ""]
        if isinstance(cost, dict):
            cost = {cur(k): v for k, v in cost.items()}
        kind = kind.strip(",")
        low = re.sub(r"\s*\(?x ?\d+\)?", "", name, flags=re.I).lower().strip()
        base = re.sub(r" blueprint$", "", low)
        if kind == "Mod" and base in mods:
            return [mods[base]["de"], kind, cost, qty, rank, "m:" + mods[base]["id"]]
        if kind == "Arcane" and base in arcs:
            return [arcs[base]["de"], kind, cost, qty, rank, "a:" + arcs[base]["n"]]
        de, ref = allnames.get(low) or allnames.get(base) or name, ""
        if base in recipe:
            uid = recipe[base]
            r = c.ref(uid) or ""
            if r.split("|")[0] in ids:
                ref = "i:" + r
            de = c.t(c.names[c.recipes[uid]["resultType"]])
        if not ref and base in items:
            ref = "i:" + items[base]
        if not ref and base in res:
            ref = "r:" + res[base]
        if low != base and "Blaupause" not in de:
            de += " (Blaupause)"
        m = re.search(r"x ?(\d+)", name, re.I)
        if m and de != name:
            de += f" ×{m[1]}"
        return [de, kind, cost, qty, rank, ref]

    out = {}
    for tag, shops in SHOPS.items():
        s = S[tag]
        ranks = []
        for t in sorted(s.get("titles") or [], key=lambda t: t["level"]):
            sac = t.get("sacrifice") or {}
            need = []
            for i in sac.get("items") or []:
                key = c.names.get(i["ItemType"], "")
                need.append([c.uid_name(i["ItemType"]) or i["ItemType"].rsplit("/", 1)[-1], i["ItemCount"], c.en.get(key, "")])
            ranks.append([t["level"], c.t(t["name"]), t["maxStanding"] - t["minStanding"] if t["level"] > 0 and t["maxStanding"] - t["minStanding"] > 100 else 0, sac.get("credits") or 0, need])
        e = {"de": c.t(s["name"]), "txt": c.t(s["description"]), "ranks": ranks, "shops": []}
        med = [[c.uid_name(m["itemType"]), m["standing"]] for m in s.get("medallions") or [] if c.uid_name(m["itemType"]) and "/Items/Fish/" not in m["itemType"]]
        if med:
            e["med"] = med
        if s.get("alignments"):
            e["ally"] = s["alignments"]
        for v in shops:
            d = c.vendors.get(v)
            if d:
                e["shops"].append([v, cur(d["cur"]) if isinstance(d["cur"], str) else "", [offer(o) for o in d["off"]]])
            else:
                print("Hinweis: Händler fehlt:", v)
        out[tag] = e
    return {"syn": out}
