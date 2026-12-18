"""Erzeugt data/stats.json: Grundwerte von Warframes und Waffen für die Build-Werte.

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
    with open(f"{out}/stats.json", "w", encoding="utf-8") as f:
        json.dump({"source": f"@wfcd/items {meta['version']}", "stats": stats}, f, ensure_ascii=False, separators=(",", ":"))
    print(f"stats.json: {len(stats)} Einträge")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "data")
