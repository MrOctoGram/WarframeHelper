"""Erzeugt app/cards/*.webp: Original-Kartenrahmen, Hintergründe und Rang-Punkte der Mods.

Quelle: npm-Paket @wfcd/mod-generator (Grafiken aus Warframe, (c) Digital Extremes, hier nur im Fan-Tool genutzt).
Zusammengesetzt werden die Karten per CSS (app/cards.css).
Aufruf: python scripts/build_card_assets.py [ausgabe-ordner]   (braucht Pillow)
"""
import io
import json
import os
import sys
import tarfile
import urllib.request

from PIL import Image

REGISTRY = "https://registry.npmjs.org/@wfcd/mod-generator/latest"
ROOT = "package/dist/genesis-assets/img/mod_assets/"
TIERS = {"Bronze": "common", "Silver": "uncommon", "Gold": "rare", "Legendary": "legendary"}
PARTS = {"Background": "bg", "FrameTop": "top", "FrameBottom": "bottom", "CornerLights": "spark",
         "SideLight": "side", "LowerTab": "tab", "TopRightBacker": "drain"}
SPECIAL = {"Galvanized": "galv", "Amalgam": "amal"}
SETS = ["Ashen", "Augur", "Boneblade", "Femur", "Gladiator", "Hawk", "Hunter", "Mecha", "Raptor", "Spider",
        "Strain", "Synth", "Tek", "Umbra", "Vigilante"]
BG_BOX = (7, 85, 249, 427)  # sichtbarer Teil der 256x512-Hintergründe


def main(out="app/cards"):
    meta = json.load(urllib.request.urlopen(REGISTRY))
    tar = tarfile.open(fileobj=io.BytesIO(urllib.request.urlopen(meta["dist"]["tarball"]).read()), mode="r:gz")
    os.makedirs(out, exist_ok=True)
    files = {f"{t}{p}": f"{n}-{s}" for t, n in TIERS.items() for p, s in PARTS.items()}
    files.update({f"{t}{p}": f"{n}-{PARTS[p]}" for t, n in SPECIAL.items() for p in ("Background", "FrameTop", "FrameBottom", "SideLight")})
    files.update({f"{s}Header": f"set-{s.lower()}" for s in SETS})
    files.update({"RankSlotActive": "rank-on", "RankSlotEmpty": "rank-off", "RankCompleteLine": "rank-line"})
    total = 0
    for src, dst in files.items():
        img = Image.open(tar.extractfile(f"{ROOT}{src}.png")).convert("RGBA")
        if src.endswith("Background"):
            img = img.crop(BG_BOX)
        path = f"{out}/{dst}.webp"
        img.save(path, "WEBP", quality=88, alpha_quality=95, method=6)
        total += os.path.getsize(path)
    print(f"{len(files)} Bilder, {total // 1024} KB (@wfcd/mod-generator {meta['version']})")


if __name__ == "__main__":
    main(*sys.argv[1:])
