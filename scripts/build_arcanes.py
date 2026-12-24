"""Erzeugt data/arcanes.json (Arkana mit offiziellem deutschen Namen) für die Build-Sammlung.

Quelle: npm-Paket @wfcd/items (Arcanes.json + i18n/de.json). Läuft mit der wöchentlichen Action.
Aufruf: python scripts/build_arcanes.py [ausgabe-ordner]
"""
import io
import json
import re
import sys
import tarfile
import urllib.request

REGISTRY = "https://registry.npmjs.org/@wfcd/items/latest"
KIND = {
    "Warframe Arcane": "Warframe", "Primary Arcane": "Primär", "Bow Arcane": "Primär", "Shotgun Arcane": "Primär",
    "Secondary Arcane": "Sekundär", "Melee Arcane": "Nahkampf", "Operator Arcane": "Operator", "Amp Arcane": "Amp",
    "Zaw Arcane": "Zaw", "Kitgun Arcane": "Kitgun", "Arcane": "Sonstiges",
}


def text(s):
    s = re.sub(r"<LINE_SEPARATOR>|\\n|\n", " ", s)
    s = re.sub(r"<[^>]+>", "", s)
    return re.sub(r"\s+", " ", s).strip()


def main(out):
    meta = json.load(urllib.request.urlopen(REGISTRY, timeout=60))
    with urllib.request.urlopen(meta["dist"]["tarball"], timeout=300) as r:
        blob = r.read()
    with tarfile.open(fileobj=io.BytesIO(blob), mode="r:gz") as tar:
        raw = json.load(tar.extractfile("package/data/json/Arcanes.json"))
        de = json.load(tar.extractfile("package/data/json/i18n/de.json"))
    seen, out_list = set(), []
    # Manche Arkana stehen mehrfach drin, das erste ohne Werte (interne Zähler). Die ID bleibt die des ersten,
    # weil Toms Bestand darauf zeigt; die Werte kommen vom Eintrag, der welche hat.
    full = {x["name"]: x for x in raw if x.get("levelStats")}
    for x in raw:
        kind = KIND.get(x.get("type"))
        if not kind or not x.get("rarity") or x["name"] in seen or x["name"].startswith("Arcane Helmet"):
            continue
        seen.add(x["name"])
        d = de.get(x["uniqueName"]) or {}
        f = x if x.get("levelStats") else full.get(x["name"], x)
        stats = (de.get(f["uniqueName"]) or {}).get("levelStats") or f.get("levelStats") or []
        e = {"id": x["uniqueName"].replace("/Lotus/Upgrades/CosmeticEnhancers/", "~/"), "n": x["name"],
             "de": d.get("name") or x["name"], "k": kind, "r": x["rarity"], "max": max(len(stats) - 1, 0),
             "st": [text(t) for t in (stats[-1]["stats"][:1] if stats else [])], "img": x.get("imageName")}
        drops = sorted(f.get("drops") or [], key=lambda dd: -(dd.get("chance") or 0))
        if drops:
            e["src"] = drops[0]["location"]
        out_list.append(e)
    out_list.sort(key=lambda e: (e["k"], e["de"]))
    with open(f"{out}/arcanes.json", "w", encoding="utf-8") as fh:
        json.dump({"source": f"@wfcd/items {meta['version']}", "arcanes": out_list}, fh, ensure_ascii=False, separators=(",", ":"))
    print(len(out_list), "Arkana")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "data")
