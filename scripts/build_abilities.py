"""Erzeugt data/abilities.json: Fähigkeiten aller Warframes mit offiziellen deutschen Namen.

Quelle: npm-Paket warframe-public-export-plus (ExportWarframes.json + dict.de.json/dict.en.json).
Gebraucht von den Top-Builds (Build-Sammlung, PC-Build-Assistent): Fähigkeitsnamen in Notizen erscheinen
so, wie sie im deutschen Spiel heißen (z. B. Immolation -> Feueropfer).
Aufruf: python scripts/build_abilities.py [ausgabe-ordner]
"""
import io
import json
import re
import sys
import tarfile
import urllib.request

EXPORT_PLUS = "https://registry.npmjs.org/warframe-public-export-plus/latest"


def load_pkg(url):
    meta = json.load(urllib.request.urlopen(url))
    data = urllib.request.urlopen(meta["dist"]["tarball"]).read()
    return meta["version"], tarfile.open(fileobj=io.BytesIO(data), mode="r:gz")


def read(tar, name):
    return json.load(tar.extractfile(f"package/{name}"))


def clean(s):
    s = re.sub(r"<[^>]+>", "", s or "")
    s = re.sub(r"\|[A-Z_0-9]+\|", "X", s)
    return re.sub(r"\s+", " ", s).strip()


def main(out="data"):
    version, tar = load_pkg(EXPORT_PLUS)
    suits = read(tar, "ExportWarframes.json")
    de, en = read(tar, "dict.de.json"), read(tar, "dict.en.json")
    frames = {}
    for uid, s in suits.items():
        if s.get("productCategory") not in ("Suits", "MechSuits", "SpaceSuits"):
            continue
        name = re.sub(r"^<ARCHWING> ", "", en.get(s.get("name"), ""))
        if not name or not s.get("abilities"):
            continue
        key = re.sub(r" Prime$", "", name)
        if key in frames and not frames[key]["prime"]:
            continue  # Grundversion hat Vorrang
        frames[key] = {
            "prime": name.endswith(" Prime"),
            "de": re.sub(r"^<ARCHWING> | Prime$", "", de.get(s.get("name"), name)),
            "passive": clean(de.get(s.get("passiveDescription"), "")),
            "ab": [{"en": en.get(a["name"], ""), "de": de.get(a["name"], en.get(a["name"], "")),
                    "d": clean(de.get(a.get("description"), "")),
                    # Original-Symbol (Dateiname auf cdn.warframestat.us/img/) und Energiekosten
                    "i": (a.get("icon") or "").split("/")[-1], "c": a.get("energyRequiredToActivate") or 0} for a in s["abilities"]],
        }
    for f in frames.values():
        f.pop("prime")
    out_data = {"source": f"warframe-public-export-plus {version}", "count": len(frames), "frames": dict(sorted(frames.items()))}
    with open(f"{out}/abilities.json", "w", encoding="utf-8") as fh:
        json.dump(out_data, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"{len(frames)} Frames mit Fähigkeiten")


if __name__ == "__main__":
    main(*sys.argv[1:])
