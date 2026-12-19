"""Erzeugt data/stats.json (Grundwerte von Warframes und Waffen für die Build-Werte)
und data/craft-res.json (Ressourcen, die man in der Schmiede baut, z. B. Fieldron, Detonit-Injektor, Mutagenmasse).

Quelle: npm-Paket @wfcd/items (Werte aus dem offiziellen Public Export, Warframes auf Rang 30).
Die App rechnet daraus mit den Mods eines Builds die Endwerte aus (app/buildstats.js).
Aufruf: python scripts/build_stats.py [ausgabe-ordner]
"""
import io
import json
import sys
import tarfile
import urllib.request

REGISTRY = "https://registry.npmjs.org/@wfcd/items/latest"
FILES = ["Warframes", "Primary", "Secondary", "Melee"]
# Schadensarten mit offiziellen deutschen Begriffen (wie in app/elements.js)
DMG_DE = {
    "impact": "Einschlag", "puncture": "Durchschlag", "slash": "Schnitt",
    "heat": "Hitze", "cold": "Kälte", "electricity": "Elektrizität", "toxin": "Gift",
    "blast": "Explosion", "radiation": "Strahlung", "gas": "Gas", "magnetic": "Magnetismus",
    "viral": "Virus", "corrosive": "Korrosion", "void": "Void", "tau": "Tau", "true": "Wahr",
}


def r(x, n=3):
    return round(float(x), n) if x is not None else None


def weapon(w):
    d = {DMG_DE[k]: r(v, 2) for k, v in (w.get("damage") or {}).items() if k in DMG_DE and v}
    if not d:
        return None
    melee = w.get("category") == "Melee"
    o = {"d": d, "cc": r(w.get("criticalChance")), "cd": r(w.get("criticalMultiplier"), 2),
         "sc": r(w.get("procChance")), "fr": r(w.get("fireRate") or w.get("attackSpeed"), 3)}
    if melee:
        o["m"] = 1
        if w.get("range"):
            o["rg"] = r(w["range"], 2)
    else:
        o["mag"] = w.get("magazineSize")
        o["rl"] = r(w.get("reloadTime"), 2)
        o["ms"] = r(w.get("multishot") or 1, 2)
    return {k: v for k, v in o.items() if v is not None}


ALL_FILES = ["Resources", "Misc", "Gear", "Fish", "Railjack", "Components", "Mods", "Arcanes", "Relics",
             "Warframes", "Primary", "Secondary", "Melee", "Sentinels", "Pets", "Archwing", "Node", "Quests"]


def craftables(tar):
    """Schmiede-Rezepte für Ressourcen: {Englischer Name: {de, res: [{n, de, c}], q, bt, bc, bp}}."""
    names, de = {}, json.load(tar.extractfile("package/data/json/i18n/de.json"))
    data = {}
    for fn in ALL_FILES:
        try:
            data[fn] = json.load(tar.extractfile(f"package/data/json/{fn}.json"))
        except KeyError:
            continue
        for x in data[fn]:
            if x.get("uniqueName") and x.get("name"):
                names.setdefault(x["uniqueName"], x["name"])
            for c in x.get("components") or []:
                if c.get("uniqueName") and c.get("name"):
                    names.setdefault(c["uniqueName"], c["name"])
    de_of = lambda u: (de.get(u) or {}).get("name") or names.get(u, u.split("/")[-1])
    out = {}
    for x in data.get("Resources", []):
        comps = x.get("components") or []
        if not comps or x.get("buildTime") is None:
            continue
        res, bp = [], False
        for c in comps:
            u = c.get("uniqueName", "")
            if u.endswith("Blueprint"):
                bp = True
                continue
            res.append({"n": names.get(u, u.split("/")[-1]), "de": de_of(u), "c": c.get("itemCount", 1)})
        out[x["name"]] = {"de": de_of(x["uniqueName"]), "res": res, "q": x.get("buildQuantity") or 1,
                          "bt": x.get("buildTime"), "bc": x.get("buildPrice"), "bp": bp}
    return out


def main(out):
    meta = json.load(urllib.request.urlopen(REGISTRY, timeout=60))
    blob = urllib.request.urlopen(meta["dist"]["tarball"], timeout=300).read()
    tar = tarfile.open(fileobj=io.BytesIO(blob), mode="r:gz")
    stats = {}
    for name in FILES:
        for x in json.load(tar.extractfile(f"package/data/json/{name}.json")):
            uid = x.get("uniqueName")
            if not uid:
                continue
            if name == "Warframes":
                if x.get("productCategory") != "Suits":
                    continue
                stats[uid] = {"f": 1, "h": x.get("health"), "s": x.get("shield"), "a": x.get("armor"), "e": x.get("power"),
                              "pol": x.get("polarities") or [], "aura": x.get("aura") or ""}
            else:
                o = weapon(x)
                if o:
                    if x.get("polarities"):
                        o["pol"] = x["polarities"]
                    stats[uid] = o
    craft = craftables(tar)
    with open(f"{out}/craft-res.json", "w", encoding="utf-8") as f:
        json.dump({"source": f"@wfcd/items {meta['version']}", "res": craft}, f, ensure_ascii=False, separators=(",", ":"))
    print(f"craft-res.json: {len(craft)} Rezepte")
    with open(f"{out}/stats.json", "w", encoding="utf-8") as f:
        json.dump({"source": f"@wfcd/items {meta['version']}", "stats": stats}, f, ensure_ascii=False, separators=(",", ":"))
    print(f"stats.json: {len(stats)} Einträge")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "data")
