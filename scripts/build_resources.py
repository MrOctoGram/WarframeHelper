"""Ressourcen-Seiten der App (#/res/<Name>): eine Datei mit allem, was die App je Ressource zeigt.

Schreibt data/resources.json:
  {"source", "res": {Englischer Name: {
      "de": offizieller deutscher Name, "img": Bildname (cdn.warframestat.us/img/...), "r": Seltenheit (c/u/r),
      "desc": offizielle Beschreibung (deutsch, ohne Quelle-Zeile), "src": offizielle Quelle-Zeile (deutsch),
      "k": Art (planet, fish, gem, railjack, drop, other), "pl": Planeten (deutsch), "best": [Knoten, Missionstyp],
      "drops": [{"text", "tip"?}] beste Drop-Orte aus den Drop-Tabellen, "also": [weitere Verwendung ohne Mastery],
      "cos": Anzahl Kosmetik-Rezepte, "plat": Platinpreis im Markt (falls kaufbar)}}}

Quellen: npm @wfcd/items (Drops, Verwendung), warframe-public-export-plus (Seltenheit, deutsche Texte),
Planeten-Fundorte offiziell aus ExportSystems (planet_res in build_items.py). Welche Ressourcen: alle, die in
data/farm.json für Items oder Bauteile gebraucht werden. Läuft nach build_items.py in der wöchentlichen Action.
Aufruf: python scripts/build_resources.py [daten-ordner]
"""
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(__file__))
import build_items as bi  # noqa: E402

NOT_RES = {"Blueprint", "Chassis", "Neuroptics", "Systems", "Forma", "Mandachord", "Orokin Ducats"}
RARITY = {"COMMON": "c", "UNCOMMON": "u", "RARE": "r", "LEGENDARY": "r"}
# Weitere Verwendung: nur Dinge, die man wirklich baut (keine Helme, Skins, Deko)
ALSO_OK = ("/Types/Items/MiscItems/", "/Types/Keys/", "/Upgrades/Focus/", "/Types/Items/RailjackMiscItems/",
           "/Types/Gameplay/", "/Types/Restoratives/", "/Types/Items/Research/", "/Types/Items/Ships/")
COSMETIC = ("/Upgrades/Skins/", "/Types/StoreItems/", "/Customization/", "/Types/Items/ShipDecos/", "/Types/Items/Emotes/")
# Zusätzliche Farm-Hinweise (Claudes Spielwissen, Stand 2026), wo die Tabellen wenig sagen
NOTES = {
    "Orokin Cell": "Boss General Sargas Ruk auf Tethys (Saturn) lässt oft mehrere Orokin-Zellen fallen; schnell und planbar.",
    "Neural Sensors": "Boss Alad V auf Themisto (Jupiter) lässt häufig Neurale Sensoren fallen.",
    "Argon Crystal": "Nur auf Void-Knoten (auch Void-Risse auf Void-Karten). Erst kurz vor dem Bauen farmen, sonst zerfällt die Hälfte.",
    "Nitain Extract": "Am einfachsten: im Nightwave-Shop (Cred-Angebote) gegen Creds tauschen, die du nebenbei durch Nightwave-Aufgaben bekommst.",
    "Tellurium": "Selten. Ophelia (Uranus, Überleben) lange spielen; auch Archwing, Railjack und die Behälter in Grineer-Sabotage geben es.",
    "Cryotic": "Ausgrabung: Jeder Bohrer bringt 100+ Kryotik. Mit Flächenschaden die Energie-Träger schnell erledigen.",
    "Oxium": "Kommt von Oxium-Ospreys (fliegende Corpus-Drohnen). Corpus-Verteidigung wie Io (Jupiter) bringt viele davon.",
    "Kuva": "Kuva-Siphons und Kuva-Fluten (Flut = deutlich mehr Kuva) in der Sternenkarte; sie wechseln stündlich den Knoten.",
    "Gallium": "Ophelia (Uranus, Überleben) bringt Gallium, Plastide und Polymerbündel auf einmal.",
    "Control Module": "Mot (Void, Überleben) bringt Steuermodule, Argon-Kristalle und Ferrit auf einmal.",
}
RAILJACK = re.compile(r"Railjack|Proxima", re.I)


def nice(s):
    return bi.nice(s) if hasattr(bi, "nice") else s


def main(out_dir="data"):
    farm = json.load(open(f"{out_dir}/farm.json", encoding="utf-8"))
    version, data = bi.fetch_package()
    ws = bi.fetch_worldstate()
    xp = bi.fetch_export_plus()
    bi.planet_res(xp)
    bi.learn_regions(xp)
    de = data["de"]
    mt_en, mt_de = ws["missionTypes"]
    for k, v in mt_en.items():
        if k in mt_de and v["value"] not in bi.TYPE_DE:
            bi.TYPE_DE[v["value"]] = mt_de[k]["value"]
    for n in data["Node"]:
        d = de.get(n["uniqueName"]) or {}
        bi.NODE_DE.setdefault(n.get("name"), nice(d.get("name") or n["name"]))
        bi.PLANET_DE.setdefault(n.get("systemName"), d.get("systemName") or n.get("systemName"))
    for alias, planet in bi.droptable.PLANET_ALIAS.items():
        bi.PLANET_DE[alias] = bi.PLANET_DE.get(planet, planet)
    pre_items = {it["uniqueName"]: {"name": it.get("name"), "de": nice((de.get(it["uniqueName"]) or {}).get("name") or it.get("name") or "")}
                 for f in bi.ITEM_FILES for it in data[f] if it.get("name")}
    pre_owner = {c["uniqueName"]: it["uniqueName"] for f in bi.ITEM_FILES for it in data[f] for c in it.get("components") or []}
    bi.GLOSSARY.update({k.lower(): v for k, v in bi.build_glossary(data, ws, pre_owner, pre_items).items()})
    masterable = {it["uniqueName"] for f in bi.ITEM_FILES for it in data[f] if it.get("masterable")}

    # Englischer Name -> Datensatz (WFCD), erst Ressourcen, dann der Rest
    by_name = {}
    for f in ["Resources", "Misc", "Fish", "Gear", "Components"]:
        for x in data[f]:
            if x.get("name"):
                by_name.setdefault(x["name"], x)
    xp_by_en = {}
    for uid, r in xp["resources"].items():
        en = xp["en"].get(r.get("name", ""), "")
        if en:
            xp_by_en.setdefault(en, uid)

    names = {}
    for f in farm["farm"].values():
        for r in f.get("res") or []:
            names.setdefault(r["n"], r["de"])
        for p in f.get("parts") or []:
            for r in (p.get("craft") or {}).get("res") or []:
                names.setdefault(r["n"], r["de"])

    out = {}
    for en, dn in sorted(names.items()):
        if en in NOT_RES or re.match(r"^Equinox (Day|Night) ", en):
            continue
        wf = by_name.get(en) or {}
        uid = wf.get("uniqueName") or xp_by_en.get(en)
        xr = xp["resources"].get(uid or "", {})
        e = {"de": dn}
        if wf.get("imageName"):
            e["img"] = wf["imageName"]
        if RARITY.get(xr.get("rarity")):
            e["r"] = RARITY[xr["rarity"]]
        text = xp["de"].get(xr.get("description", ""), "")
        if text:
            parts = [t.strip() for t in re.split(r"\n\s*\n", text.replace("\r", "")) if t.strip()]
            src = [t for t in parts if re.match(r"^(Quelle|Fundort|Ort)\s*:", t)]
            desc = [t for t in parts if t not in src]
            if desc:
                e["desc"] = re.sub(r"<[^>]+>", "", " ".join(desc))[:400]
            if src:
                e["src"] = re.sub(r"^(Quelle|Fundort|Ort)\s*:\s*", "", src[0]).rstrip(".")
        if xr.get("platinumCost"):
            e["plat"] = xr["platinumCost"]
        # Art und Planeten
        if en in bi.PLANET_RES:
            planets, (node, planet, mtype) = bi.PLANET_RES[en]
            e["k"] = "planet"
            if planets:
                e["pl"] = [bi.PLANET_DE.get(p, p) for p in planets]
            e["best"] = [f"{bi.NODE_DE.get(node, node)} ({bi.PLANET_DE.get(planet, planet)})", mtype]
        elif uid and "/Fish/" in uid:
            e["k"] = "fish"
        elif uid and "/Gems/" in uid:
            e["k"] = "gem"
        elif RAILJACK.search(bi.EXTRA_RES.get(en, "")) or (uid and "Railjack" in uid):
            e["k"] = "railjack"
        elif wf.get("drops"):
            e["k"] = "drop"
        else:
            e["k"] = "other"
        # Drop-Tabellen: die besten Orte (mehr als in farm.json)
        # (ohne Relikte, z. B. Kuva in Requiem-Relikten; Gegner mit Stufe sind keine Kopfgelder)
        drops = []
        for d in wf.get("drops") or []:
            loc = re.sub(r"\s+", " ", d.get("location", ""))
            if re.match(r"^(Lith|Meso|Neo|Axi|Requiem) ", loc):
                continue
            if "(Level" in loc and "Bounty" not in loc:
                loc = re.sub(r" \(Level [^)]*\)", "", loc)
            drops.append({**d, "location": loc})
        if drops:
            info = bi.farm_for_part({"drops": drops}, {}, limit=8)
            if info and info.get("options"):
                e["drops"] = [o if "·" in o["text"] or o["text"].startswith("Kopfgeld") else {**o, "text": "Quelle: " + o["text"]} for o in info["options"]]
        # Weitere Verwendung ohne Mastery (Forma, Katalysator, Linsen …)
        also, cos = [], 0
        for pu in wf.get("parentUniqueNames") or []:
            if pu in masterable:
                continue
            if any(c in pu for c in COSMETIC):
                cos += 1
                continue
            if not any(a in pu for a in ALSO_OK):
                continue
            nm = nice((de.get(pu) or {}).get("name") or "")
            if nm and nm not in also and nm not in ("Test Forma", "Nightwave"):
                also.append(nm)
        if also:
            e["also"] = also[:14]
        if cos:
            e["cos"] = cos
        if en in NOTES:
            e["note"] = NOTES[en]
        out[en] = e
    with open(f"{out_dir}/resources.json", "w", encoding="utf-8") as fh:
        json.dump({"source": f"@wfcd/items {version} + warframe-public-export-plus {xp['version']}", "res": out}, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(out)} Ressourcen")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "data")
