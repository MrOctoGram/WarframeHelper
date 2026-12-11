"""Windows-CI: echte Screenshots (11.12.2026, 1456x819) mit Windows-OCR lesen und zuordnen.
Gibt eine Übersicht aus; schlägt fehl, wenn bekannte Einträge nicht erkannt werden."""
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from PIL import Image  # noqa: E402

from wfinventur.lexicon import Lexicon  # noqa: E402
from wfinventur.ocr import WindowsOcr  # noqa: E402
from wfinventur.ocr import crop_words  # noqa: E402
from wfinventur.parse import blocks, fragments  # noqa: E402
from wfinventur.runner import DEFAULT_STATIONS, Runner, cards_from_pages, in_region  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..", "..")
names = json.load(open(os.path.join(ROOT, "data", "inventory-names.json"), encoding="utf-8"))["names"]
mods = json.load(open(os.path.join(ROOT, "data", "mods.json"), encoding="utf-8"))["mods"]
lex = Lexicon(names, mods)

from winrt.windows.media.ocr import OcrEngine  # noqa: E402
print("OCR-Sprachen:", [l.language_tag for l in OcrEngine.available_recognizer_languages])
ocr = WindowsOcr()
print("benutzt:", ocr.lang)
ST = {s["id"]: s for s in DEFAULT_STATIONS}
EXPECT = {
    "rel1": [("Meso D8", 41), ("Meso X1", 41), ("Lith Q2", 39), ("Meso A9", 38), ("Lith N18", 37)],
    "inv1": [("Arkana: Rächer", None), ("Rhino Prime", None)],
    "inv3": [("Tepa-Knolle", 363), ("Thrax-Plasma", 166), ("Techrot-Chitin", 674)],
    "mod2": [("Grineer Bestrafen", 38), ("Druckpunkt", 61)],
}
found_total, missing = 0, []
for f in sorted(os.listdir(os.path.join(os.path.dirname(__file__), "fixtures"))):
    key = f.split(".")[0]
    st = ST["mods" if key.startswith("mod") else "relikte" if key.startswith("rel") else "inventar"]
    im = Image.open(os.path.join(os.path.dirname(__file__), "fixtures", f)).convert("RGB")
    words = ocr.words(im)
    os.makedirs("ocr-words", exist_ok=True)
    json.dump({"w": im.width, "h": im.height, "words": words}, open(f"ocr-words/{key}.json", "w", encoding="utf-8"), ensure_ascii=False)
    print("WORDS", key, json.dumps([[w["t"], w["x"], w["y"], w["w"], w["h"]] for w in words], ensure_ascii=False))
    class G:
        @staticmethod
        def ocr_crop(img, box):
            return crop_words(ocr, img, box)
    bl = blocks(fragments(in_region(words, st.get("region"), im.width, im.height)))
    extra = Runner(G(), {}, log=print).reread_badges(st, im, bl)
    print("   nachgelesen:", [(w["t"], w["x"], w["y"]) for w in extra])
    words = words + extra
    cs = cards_from_pages([{"words": words, "w": im.width, "h": im.height}], st)
    print(f"== {f}: {len(words)} Wörter, {len(cs)} Karten")
    got = {}
    for c in cs:
        m = lex.match_or_split(c["t"])
        desc = ", ".join(f"{x['cat']}:{x['de']}" for x in m) or "?"
        print(f"   {c['t'][:45]:45} n={c['count']} r={c['rank']} -> {desc}")
        for x in m:
            got[x["key"] if x["cat"] == "relic" else x["de"]] = c["count"]
    for name, cnt in EXPECT.get(key, []):
        if name not in got:
            missing.append(f"{key}: {name} fehlt")
        elif cnt is not None and got[name] != cnt:
            missing.append(f"{key}: {name} Anzahl {got[name]} statt {cnt}")
        else:
            found_total += 1
print("OK:", found_total, "Probleme:", missing)
