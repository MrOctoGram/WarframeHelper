"""Missions-Belohnungen je Knoten (Rotation A/B/C) für die PC-Zentrale.

Quelle: npm warframe-public-export-plus (ExportRegions + ExportRewards, Namen aus dict.de.json).
Aufruf: python scripts/build_missions.py [entpacktes-paket-verzeichnis]
Schreibt data/missions.json:
  {"source", "decks": [[[ [Name, Chance%, Anzahl, 1 = Relikt / 0, Verweis], ...] je Rotation]],
   "nodes": {SolNode: {"d": [Deck-Index], "t": Missionstyp, "n": "Apollodorus (Merkur)", "tn": "Überleben",
                       "f": Fraktion, "lv": [min, max], "mr": MR}}}
Verweis: "~/..." = Mod-ID wie in data/mods.json, "<Item-ID>|<Teil>" = Bauteil-Blaupause, "<Item-ID>" = Item-Blaupause.
"""
import glob
import io
import json
import os
import sys
import tarfile
import urllib.request

PKG = "https://registry.npmjs.org/warframe-public-export-plus/latest"


def load(src):
    if src:
        rd = lambda n: json.load(open(os.path.join(src, n), encoding="utf-8"))
        names = [os.path.basename(p) for p in glob.glob(os.path.join(src, "Export*.json"))]
        ver = json.load(open(os.path.join(src, "package.json")))["version"]
        return ver, {n: rd(n) for n in names + ["dict.de.json", "dict.en.json"]}
    meta = json.load(urllib.request.urlopen(PKG, timeout=60))
    with urllib.request.urlopen(meta["dist"]["tarball"], timeout=300) as r:
        tar = tarfile.open(fileobj=io.BytesIO(r.read()), mode="r:gz")
    files = {}
    for m in tar.getmembers():
        b = os.path.basename(m.name)
        if b.startswith("Export") and b.endswith(".json") or b in ("dict.de.json", "dict.en.json"):
            files[b] = json.load(tar.extractfile(m))
    return meta["version"], files


def main():
    ver, f = load(sys.argv[1] if len(sys.argv) > 1 else None)
    de, en = f["dict.de.json"], f["dict.en.json"]
    names = {}
    for n, d in f.items():
        if not n.startswith("Export") or not isinstance(d, dict):
            continue
        for k, v in d.items():
            if isinstance(v, dict) and isinstance(v.get("name"), str):
                names.setdefault(k, v["name"])

    relics = f.get("ExportRelics.json", {})
    recipes = f.get("ExportRecipes.json", {})
    upgrades = f.get("ExportUpgrades.json", {})
    # Bauteil -> (Item, Teilname wie in farm.json, z. B. "Neuroptics"), über die Rezepte der Items
    comp_owner = {}
    for rec in recipes.values():
        item = rec.get("resultType", "")
        iname = en.get(names.get(item, ""), "")
        for ing in rec.get("ingredients") or []:
            c = ing["ItemType"]
            if c.endswith("Component") or "/Recipes/" in c:
                cn = en.get(names.get(c, ""), "")
                if iname and cn.startswith(iname + " "):
                    comp_owner.setdefault(c, (item, cn[len(iname) + 1:]))

    def ref(t):
        k = t.replace("/StoreItems", "")
        if k in upgrades and k.startswith("/Lotus/Upgrades/Mods/"):
            return k.replace("/Lotus/Upgrades/Mods/", "~/")
        if k in comp_owner:
            return f"{comp_owner[k][0]}|{comp_owner[k][1]}"
        rec = recipes.get(k)
        if rec:
            res = rec["resultType"]
            if res in comp_owner:
                return f"{comp_owner[res][0]}|{comp_owner[res][1]}"
            return res
        return None

    def nm_bp(t):
        k = t.replace("/StoreItems", "")
        rec = recipes.get(k)
        if rec and k not in names:
            res = rec["resultType"]
            key = names.get(res)
            base = (de.get(key) or en.get(key)) if key else None
            if base:
                return f"{base} Blaupause"
        return nm(t)

    def nm(t):
        k = t.replace("/StoreItems", "")
        if k in relics:  # wie in der App: "Neo C7" (Verfeinerung egal, Missionen geben immer Intakt)
            return f"{relics[k]['era']} {relics[k]['category']}"
        key = names.get(k) or names.get(t)
        if not key:
            return k.rsplit("/", 1)[-1]
        return de.get(key) or en.get(key) or key

    def entry(e):
        k = e["type"].replace("/StoreItems", "")
        out = [nm_bp(e["type"]), round(e.get("probability", 0) * 100, 2), e.get("itemCount", 1)]
        r = ref(e["type"])
        if k in relics or r:
            out.append(1 if k in relics else 0)
        if r:
            out.append(r)
        return out

    mtypes = f.get("ExportMissionTypes.json", {})
    def tname(t):
        key = (mtypes.get(t) or {}).get("name")
        return (de.get(key) or en.get(key) or t) if key else t

    def nice(n):
        return n.title() if n.isupper() and len(n) > 4 else n

    decks, idx, nodes = [], {}, {}
    for node, r in f["ExportRegions.json"].items():
        ds = []
        for man in r.get("rewardManifests") or []:
            rot = f["ExportRewards.json"].get(man)
            if not rot:
                continue
            if man not in idx:
                idx[man] = len(decks)
                decks.append([[entry(e) for e in sorted(tier, key=lambda e: -e.get("probability", 0))] for tier in rot])
            ds.append(idx[man])
        place = de.get(r.get("name")) or en.get(r.get("name"))
        planet = de.get(r.get("systemName")) or en.get(r.get("systemName"))
        if not place:
            continue
        n = {"d": ds, "t": r.get("missionType"), "n": f"{nice(place)} ({planet})" if planet else nice(place),
             "tn": nice(tname(r.get("missionType")))}
        if r.get("faction"):
            n["f"] = r["faction"]
        if r.get("minEnemyLevel"):
            n["lv"] = [r["minEnemyLevel"], r.get("maxEnemyLevel") or r["minEnemyLevel"]]
        if r.get("masteryReq"):
            n["mr"] = r["masteryReq"]
        nodes[node] = n
    out = {"source": f"warframe-public-export-plus {ver}", "decks": decks, "nodes": nodes}
    path = os.path.join(os.path.dirname(__file__), "..", "data", "missions.json")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(nodes)} Knoten, {len(decks)} Tabellen -> {path}")


if __name__ == "__main__":
    main()
