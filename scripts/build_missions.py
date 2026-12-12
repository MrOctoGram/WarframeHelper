"""Missions-Belohnungen je Knoten (Rotation A/B/C) für die PC-Zentrale.

Quelle: npm warframe-public-export-plus (ExportRegions + ExportRewards, Namen aus dict.de.json).
Aufruf: python scripts/build_missions.py [entpacktes-paket-verzeichnis]
Schreibt data/missions.json: {"source", "decks": [[[ [Name, Chance%, Anzahl, (1 = Relikt)], ...] je Rotation]], "nodes": {SolNode: {"d": [Deck-Index], "t": Missionstyp}}}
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

    def nm(t):
        k = t.replace("/StoreItems", "")
        if k in relics:  # wie in der App: "Neo C7" (Verfeinerung egal, Missionen geben immer Intakt)
            return f"{relics[k]['era']} {relics[k]['category']}"
        key = names.get(k) or names.get(t)
        if not key:
            return k.rsplit("/", 1)[-1]
        return de.get(key) or en.get(key) or key

    decks, idx, nodes = [], {}, {}
    for node, r in f["ExportRegions.json"].items():
        ds = []
        for man in r.get("rewardManifests") or []:
            rot = f["ExportRewards.json"].get(man)
            if not rot:
                continue
            if man not in idx:
                idx[man] = len(decks)
                decks.append([[[nm(e["type"]), round(e.get("probability", 0) * 100, 2), e.get("itemCount", 1)] + ([1] if e["type"].replace("/StoreItems", "") in relics else [])
                               for e in sorted(tier, key=lambda e: -e.get("probability", 0))] for tier in rot])
            ds.append(idx[man])
        if ds:
            nodes[node] = {"d": ds, "t": r.get("missionType")}
    out = {"source": f"warframe-public-export-plus {ver}", "decks": decks, "nodes": nodes}
    path = os.path.join(os.path.dirname(__file__), "..", "data", "missions.json")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(nodes)} Knoten, {len(decks)} Tabellen -> {path}")


if __name__ == "__main__":
    main()
