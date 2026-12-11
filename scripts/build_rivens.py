"""Erzeugt data/rivens.json für die Riven-Hilfe.

Quelle: npm-Paket warframe-public-export-plus (offizieller Public Export, aufbereitet):
  ExportUpgrades.json  Riven-Typen (Gewehr, Schrotflinte, Pistole, Nahkampf, Archgun, Kitgun, Zaw) mit allen
                       Eigenschaften, Grundwerten und Spleiß-Kombinationen
  ExportWeapons.json   Waffen mit Krit-/Statuswerten, Schadensverteilung und Riven-Zugehörigkeit
  dict.de.json         offizielle deutsche Texte

Formel (Wiki "Riven Mods", Stand Dez 2026): Wert = Grundwert × 10 × (Rang + 1) × Disposition × L × W
  Disposition ist seit Hotfix vom 22.10.2026 für alle Waffen 1,2. L hängt von der Zahl der Boni/Mali ab,
  W ist der Zufall zwischen 0,9 und 1,1. Die App rechnet mit Rang 8 (voll aufgewertet).
Aufruf: python scripts/build_rivens.py [ausgabe-ordner]
"""
import io
import json
import re
import sys
import tarfile
import urllib.request

EXPORT_PLUS = "https://registry.npmjs.org/warframe-public-export-plus/latest"
TYPES = {
    "LotusRifleRandomModRare": "rifle", "LotusShotgunRandomModRare": "shotgun", "LotusPistolRandomModRare": "pistol",
    "PlayerMeleeWeaponRandomModRare": "melee", "LotusArchgunRandomModRare": "archgun",
    "LotusModularPistolRandomModRare": "kitgun", "LotusModularMeleeRandomModRare": "zaw",
}
TYPE_DE = {"rifle": "Gewehr", "shotgun": "Schrotflinte", "pistol": "Pistole", "melee": "Nahkampf",
           "archgun": "Archgun", "kitgun": "Kitgun", "zaw": "Zaw"}
PHYS = ["impact", "puncture", "slash"]  # Reihenfolge in damagePerShot: Einschlag, Durchschlag, Schnitt, Hitze, Kälte, Elektrizität, Gift …


def load_pkg(url):
    meta = json.load(urllib.request.urlopen(url))
    data = urllib.request.urlopen(meta["dist"]["tarball"]).read()
    return meta["version"], tarfile.open(fileobj=io.BytesIO(data), mode="r:gz")


def read(tar, name):
    return json.load(tar.extractfile(f"package/{name}"))


def clean(s):
    s = re.sub(r"<[^>]+>", "", s or "")
    s = re.sub(r"\s+", " ", s.replace("|val|", "").replace("|STAT1|", "")).strip()
    return re.sub(r"^(%|s)\s+", "", s)


def unit(loc_en):
    t = loc_en or ""
    if "|val|%" in t or "|STAT1|%" in t:
        return "%"
    if "|val|s" in t:
        return "s"
    return ""


def main(out="data"):
    version, tar = load_pkg(EXPORT_PLUS)
    up = read(tar, "ExportUpgrades.json")
    weapons = read(tar, "ExportWeapons.json")
    de = read(tar, "dict.de.json")
    en = read(tar, "dict.en.json")

    types, member = {}, {}
    for key, v in up.items():
        short = key.rsplit("/", 1)[-1]
        if short not in TYPES:
            continue
        t = TYPES[short]
        stats = []
        for e in v["upgradeEntries"]:
            uv = e["upgradeValues"][0]
            loc = uv.get("locTag")
            tag = e["tag"]
            stats.append({
                "tag": tag,
                "de": clean(de.get(loc)), "en": clean(en.get(loc)), "unit": unit(en.get(loc)),
                "faction": "Faction" in tag,
                "base": uv["value"],
                "buff": e.get("canBeBuff", True), "curse": e.get("canBeCurse", True),
                "spliced": bool(e.get("isAdvancedTrait")),
                "phys": {"WeaponImpactDamageMod": "impact", "WeaponArmorPiercingDamageMod": "puncture",
                         "WeaponSlashDamageMod": "slash"}.get(tag),
            })
        splices = [{"r": m["resultTag"], "a": m["primaryIngredient"], "b": m["secondaryIngredient"]}
                   for m in v.get("mergeOptions", [])]
        types[t] = {"de": TYPE_DE[t], "official": clean(de.get(v["name"])), "stats": stats, "splices": splices}
        for c in v.get("compatibleItems", []):
            member[c] = t

    def riven_type(uid):
        seen = 0
        while uid and seen < 5:
            if uid in member:
                return member[uid]
            uid = (weapons.get(uid) or {}).get("parentName")
            seen += 1
        return None

    wl = []
    for uid, w in weapons.items():
        t = riven_type(uid)
        if not t or "totalDamage" not in w:
            continue
        name = en.get(w.get("name"), "")
        if not name or w.get("codexSecret") and t not in ("kitgun", "zaw"):
            pass
        dmg = w.get("damagePerShot") or []
        total = sum(dmg) or 1
        tags = w.get("compatibilityTags") or []
        wl.append({
            "id": uid, "t": t, "en": name, "de": clean(de.get(w.get("name"))) or name,
            "cc": round(w.get("criticalChance", 0), 3), "cd": round(w.get("criticalMultiplier", 0), 2),
            "sc": round(w.get("procChance", 0), 3), "fr": round(w.get("fireRate", 0), 3),
            "ms": w.get("multishot", 1),
            "phys": {p: abs(round((dmg[i] if i < len(dmg) else 0) / total, 2)) for i, p in enumerate(PHYS)},
            "beam": "BEAM" in tags, "aoe": "AOE" in tags, "proj": "PROJECTILE" in tags,
            "bow": w.get("holsterCategory") == "BOW", "sniper": "SNIPER_AMMO" in tags or w.get("holsterCategory") == "SNIPER",
            "mr": w.get("masteryReq", 0),
        })
    # Doppelte Namen (z. B. Spezial-Varianten aus Quests) zusammenfassen: die mit höchstem MR/Schaden behalten
    by_name = {}
    for w in sorted(wl, key=lambda x: (x["en"], -x["mr"])):
        by_name.setdefault((w["en"], w["t"]), w)
    wl = sorted(by_name.values(), key=lambda x: x["de"].lower())

    res = {
        "source": f"warframe-public-export-plus {version}",
        "disposition": 1.2,
        "L": {"2": 0.99, "2+1": [1.2375, -0.495], "3": 0.75, "3+1": [0.9375, -0.75]},
        "types": types, "weapons": wl,
    }
    with open(f"{out}/rivens.json", "w", encoding="utf-8") as f:
        json.dump(res, f, ensure_ascii=False, separators=(",", ":"))
    print(f"rivens.json: {len(types)} Riven-Typen, {len(wl)} Waffen")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "data")
