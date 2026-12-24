"""Missions-Belohnungen je Knoten (Rotation A/B/C) für die PC-Zentrale.

Quelle der Belohnungen: offizielle Drop-Tabelle (droptable.py). Knoten, Namen und Item-Verweise: npm
warframe-public-export-plus (dessen eigene Belohnungstabellen hinken nach Prime-Updates hinterher; sie dienen nur
als Wörterbuch Name -> Item und für die wenigen Knoten, die in der Drop-Tabelle fehlen).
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
import re
import sys
import tarfile
import urllib.request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import droptable  # noqa: E402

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

    # Englischer Name wie in der Drop-Tabelle -> Item-Pfad, aus allen Belohnungen und Items des Spiels
    by_name = {}
    def learn(k):
        rec = recipes.get(k)
        n = en.get(names.get(k, ""), "") or (en.get(names.get(rec["resultType"], ""), "") + " Blueprint" if rec else "")
        if n:
            by_name.setdefault(n.casefold(), k)
            if rec and not n.endswith(" Blueprint"):
                by_name.setdefault(f"{n} Blueprint".casefold(), k)
    for man in f["ExportRewards.json"].values():
        for rot in man:
            for e in rot:
                learn(e["type"].replace("/StoreItems", ""))
    for k in list(recipes) + list(names):
        learn(k)
    unknown = set()

    def table_entry(name, chance):
        """Zeile der Drop-Tabelle -> [Name, Chance, Anzahl, Relikt?, Verweis]"""
        m = re.match(r"^((?:Lith|Meso|Neo|Axi|Requiem) \S+) Relic( \(Radiant\))?$", name)
        if m:
            return [m[1], chance, 1, 1]
        m = re.match(r"^(?:(\d+)X )?([\d,]+) (Credits|Bits)(?: Cache)?$", name)
        if m:
            return [f"{m[2].replace(',', '.')} {m[3]}", chance, int(m[1] or 1)]
        m = re.match(r"^(\d+) Day (Affinity|Resource Drop Chance|Mod Drop Chance) Booster$", name)
        if m:
            kind = {"Affinity": "Affinitäts", "Resource Drop Chance": "Ressourcen-Dropchancen", "Mod Drop Chance": "Mod-Dropchancen"}[m[2]]
            return [f"{kind}-Booster ({m[1]} Tage)", chance, 1]
        m = re.match(r"^Return: ([\d,]+)$", name)
        if m:
            return [f"{m[1].replace(',', '.')} Credits Gewinn", chance, 1]
        count, base = droptable.split_count(name)
        uid = by_name.get(base.casefold())
        if not uid:
            unknown.add(base)
            return [re.sub(r"^(.*) Blueprint$", r"\1 Blaupause", base), chance, count]
        out = [nm_bp(uid), chance, count]
        r = ref(uid)
        return out + [0, r] if r else out

    # Knoten -> Tabellen der Drop-Tabelle (Hauptbelohnung, dann Extra und Caches)
    order = {"": 0, "Extra": 1, "Caches": 2}
    table = {}
    for m in sorted(droptable.missions(droptable.fetch()), key=lambda m: order[m["sub"]]):
        rots = [[table_entry(n, c) for n, c in rot] for _, rot in m["rots"]]
        if any(rots):
            table.setdefault(m["key"], []).append((m["sub"], rots))
    # Gleiche Tabelle wie ein anderer Knoten: hilft für Knoten, die in der Drop-Tabelle fehlen
    by_manifest = {}
    for r in f["ExportRegions.json"].values():
        got = table.get(droptable.place_key(en.get(r.get("systemName"), ""), en.get(r.get("name"), "")))
        if got and len(r.get("rewardManifests") or []) == 1:
            by_manifest.setdefault(r["rewardManifests"][0], got[:1])

    decks, idx, nodes = [], {}, {}

    def deck(rots):
        key = json.dumps(rots, ensure_ascii=False)
        if key not in idx:
            idx[key] = len(decks)
            decks.append(rots)
        return idx[key]
    for node, r in f["ExportRegions.json"].items():
        mans = r.get("rewardManifests") or []
        tables = table.get(droptable.place_key(en.get(r.get("systemName"), ""), en.get(r.get("name"), "")))
        if not tables and len(mans) == 1:
            tables = by_manifest.get(mans[0])
        if not tables:  # z. B. Attentat-Bosse der Invasionen: nur im Export. Dessen Relikte sind veraltet und fallen weg
            tables = [("", [[x for x in map(entry, sorted(tier, key=lambda e: -e.get("probability", 0))) if len(x) < 4 or not x[3]] for tier in f["ExportRewards.json"][m]])
                      for m in mans if f["ExportRewards.json"].get(m)]
        if r.get("missionType") in ("MT_PVP", "MT_PVPVE") and not mans:
            tables = []
        ds = [deck(t[1]) for t in tables]
        place = de.get(r.get("name")) or en.get(r.get("name"))
        planet = de.get(r.get("systemName")) or en.get(r.get("systemName"))
        if not place:
            continue
        n = {"d": ds, "t": r.get("missionType"), "n": f"{nice(place)} ({planet})" if planet else nice(place),
             "tn": nice(de.get(r.get("missionName")) or tname(r.get("missionType")))}
        if any(t[0] for t in tables):
            n["dn"] = [t[0] for t in tables]  # Art je Tabelle: "" Mission, "Extra", "Caches"
        if r.get("faction"):
            n["f"] = "FC_ZARIMAN" if en.get(r.get("systemName")) == "Zariman" else "FC_GRINEER_KUVA" if r["faction"] == "FC_GRINEER" and en.get(r.get("systemName")) == "Kuva Fortress" else r["faction"]
        if r.get("minEnemyLevel"):
            n["lv"] = [r["minEnemyLevel"], r.get("maxEnemyLevel") or r["minEnemyLevel"]]
        if r.get("masteryReq"):
            n["mr"] = r["masteryReq"]
        nodes[node] = n
    out = {"source": f"offizielle Drop-Tabelle + warframe-public-export-plus {ver}", "decks": decks, "nodes": nodes}
    path = os.path.join(os.path.dirname(__file__), "..", "data", "missions.json")
    with open(path, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, separators=(",", ":"))
    if unknown:
        print("Ohne Zuordnung (nur Name):", ", ".join(sorted(unknown)))
    print(f"{len(nodes)} Knoten, {len(decks)} Tabellen -> {path}")


if __name__ == "__main__":
    main()
