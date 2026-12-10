"""Erzeugt data/items.json: alle meisterbaren Items aus der Community-Datenbank WFCD/warframe-items,
auf die Felder reduziert, die die App braucht. Läuft wöchentlich per GitHub Action."""
import json
import sys
import urllib.request

BASE = "https://raw.githubusercontent.com/WFCD/warframe-items/master/data/json/"
FILES = ["Warframes", "Primary", "Secondary", "Melee", "Sentinels", "SentinelWeapons",
         "Pets", "Archwing", "Arch-Gun", "Arch-Melee", "Misc"]

# Nicht mehr erhältlich (Founder-Pakete): zählen nicht als "fehlend".
UNOBTAINABLE = {"Excalibur Prime", "Lato Prime", "Skana Prime"}

# Gruppe je Datei; Items, deren productCategory nicht zur Datei passt, sind modulare Teile.
GROUP_BY_PRODUCT = {
    "Suits": "Warframes", "MechSuits": "Necramechs", "SpaceSuits": "Archwing",
    "LongGuns": "Primär", "Pistols": "Sekundär", "Melee": "Nahkampf",
    "SentinelWeapons": "Begleiterwaffen", "Sentinels": "Begleiter", "KubrowPets": "Begleiter",
    "SpaceGuns": "Archwing", "SpaceMelee": "Archwing", "OperatorAmps": "Amps",
}
FRAME_LIKE = {"Suits", "MechSuits", "SpaceSuits", "Sentinels", "KubrowPets"}
EXPECTED_FILE = {"Pistols": {"Secondary"}, "Melee": {"Melee"}, "LongGuns": {"Primary"}}


def load(name):
    with urllib.request.urlopen(BASE + name + ".json", timeout=60) as r:
        return json.load(r)


def main(out_path):
    items = {}
    for f in FILES:
        for it in load(f):
            if not it.get("masterable") or it.get("name") in UNOBTAINABLE:
                continue
            pc = it.get("productCategory", "")
            if pc in EXPECTED_FILE and f not in EXPECTED_FILE[pc]:
                group = "Modular"
            else:
                group = GROUP_BY_PRODUCT.get(pc, "Sonstiges")
            # Necramechs gehen bis Rang 40, auch wenn die Datenbank es nicht vermerkt.
            cap = it.get("maxLevelCap") or (40 if pc == "MechSuits" else 30)
            items[it["uniqueName"]] = {
                "id": it["uniqueName"],
                "name": it["name"],
                "group": group,
                "frame": pc in FRAME_LIKE,
                "cap": cap,
                "mr": int(it.get("masteryReq") or 0),
                "prime": bool(it.get("isPrime")),
                "vaulted": bool(it.get("vaulted")),
                "img": it.get("imageName"),
                "wiki": it.get("wikiaUrl"),
                "released": it.get("releaseDate"),
            }
    data = sorted(items.values(), key=lambda x: (x["group"], x["name"]))
    with open(out_path, "w", encoding="utf-8") as fh:
        json.dump({"source": "WFCD/warframe-items", "count": len(data), "items": data},
                  fh, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(data)} Items -> {out_path}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "data/items.json")
