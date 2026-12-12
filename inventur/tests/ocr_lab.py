"""Versuchslabor (nur CI): Windows-OCR mit Toms echten Screenshots bei verschiedenen Vergrößerungen.

Schreibt die erkannten Wörter je Bild/Sprache/Vergrößerung nach ocr-lab/*.json, damit sich die
Auswertung ohne Windows nachrechnen lässt.
"""
import json
import os
import sys
import time

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from PIL import Image  # noqa: E402
from wfinventur.ocr import WindowsOcr, crop_words  # noqa: E402
from wfinventur.parse import blocks, cards, fragments, median_h  # noqa: E402
from wfinventur.runner import DEFAULT_STATIONS, in_region  # noqa: E402

FIX = os.path.join(os.path.dirname(__file__), "fixtures", "real")
os.makedirs("ocr-lab", exist_ok=True)
ST = {s["id"]: s for s in DEFAULT_STATIONS}
for lang in sys.argv[1:] or ["de-DE", "en-US"]:
    try:
        WindowsOcr(lang)
    except Exception as e:
        print("Sprache fehlt", lang, e)
        continue
    for f in sorted(os.listdir(FIX)):
        im = Image.open(os.path.join(FIX, f)).convert("RGB")
        key = f[4:].split(".")[0]
        out = {"w": im.width, "h": im.height, "scales": {}, "badges": {}}
        for scale in (1.0, 1.5, 2.0, 2.5, 3.0):
            eng = WindowsOcr(lang, scale)
            t = time.time()
            ws = eng.words(im)
            out["scales"][str(scale)] = {"sec": round(time.time() - t, 2), "words": ws}
        st = ST["relikte" if key.startswith("rel") else "mods" if key.startswith("mod") else "inventar"]
        ws = out["scales"]["1.5"]["words"]
        bl = blocks(fragments(in_region(ws, st.get("region"), im.width, im.height)))
        h = median_h(bl)
        eng = WindowsOcr(lang)
        if st.get("badge"):
            dx1, dy1, dx2, dy2 = st["badge"]
            for c in cards(bl, width=im.width):
                cx = c["x"] + c["w"] / 2
                box = (cx + dx1 * h, c["y"] + dy1 * h, cx + dx2 * h, c["y"] + dy2 * h)
                res = {}
                for sc in (2.0, 3.0, 4.0, 5.0):
                    for inv in (False, True):
                        res[f"{sc}-{int(inv)}"] = [w["t"] for w in crop_words(eng, im, box, scale=sc, invert=inv)]
                out["badges"][c["t"]] = {"box": [round(v) for v in box], "res": res}
        json.dump(out, open(f"ocr-lab/{lang}-{key}.json", "w", encoding="utf-8"), ensure_ascii=False)
        print(lang, key, {s: (v["sec"], len(v["words"])) for s, v in out["scales"].items()})
