"""Angebote der Händler aus dem Warframe-Wiki (Module:Vendors/data, CC BY-SA) als scripts/wiki_vendors.json.

Das ist eine Momentaufnahme: von Hand starten, wenn ein Update neue Händler bringt, und das Ergebnis committen.
Braucht das Paket slpp (liest Lua-Tabellen). Aufruf: pip install slpp && python scripts/fetch_wiki_vendors.py
Format: {"at": Stand, "v": {Händler: {"cur": Währung, "type", "ranks": {Rang: Titel}, "off": [[Name, Art, Kosten, Anzahl, Rang]]}}}
Kosten: Zahl in der Währung des Händlers oder {Währung: Menge}. Events und Geheimnisse der Handlung bleiben draußen.
"""
import json
import re
import urllib.request

from slpp import slpp

URL = "https://wiki.warframe.com/api.php?action=query&prop=revisions&rvprop=content|timestamp&format=json&titles=Module:Vendors/data"


def rows(v):
    return list(v.values()) if isinstance(v, dict) else list(v or [])


def field(o, i):
    if isinstance(o, dict):
        return o.get(i, o.get(str(i)))
    return o[i] if len(o) > i else None


def main():
    req = urllib.request.Request(URL.replace("|", "%7C"), headers={"User-Agent": "vendor-table-script/1.0"})
    page = next(iter(json.load(urllib.request.urlopen(req, timeout=60))["query"]["pages"].values()))["revisions"][0]
    lua = re.sub(r"--\[(=*)\[.*?\]\1\]", "", page["*"], flags=re.S)
    lua = re.sub(r"(?m)(^|\s)--.*$", "", lua)
    data = slpp.decode(lua[lua.index("return") + 6:].strip())["Vendors"]
    out = {}
    for name, d in data.items():
        if d.get("Type") == "Event" or not d.get("Offerings"):
            continue
        ranks = d.get("Ranks") or {}
        out[name] = {
            "cur": d.get("Currency"), "type": d.get("Type"),
            "ranks": {str(k): v for k, v in (ranks.items() if isinstance(ranks, dict) else enumerate(ranks))},
            "off": [[field(o, 0), field(o, 1), field(o, 2), field(o, 3) or 1, o.get("Prereq") if isinstance(o, dict) else None] for o in rows(d["Offerings"])],
        }
    with open("scripts/wiki_vendors.json", "w", encoding="utf-8") as fh:
        json.dump({"at": page["timestamp"][:10], "v": out}, fh, ensure_ascii=False, separators=(",", ":"))
    print(len(out), "Händler,", sum(len(v["off"]) for v in out.values()), "Angebote")


if __name__ == "__main__":
    main()
