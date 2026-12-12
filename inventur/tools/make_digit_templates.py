"""Erzeugt die Ziffern-Vorlagen in wfinventur/digits.py aus beschrifteten Screenshots.

  python tools/make_digit_templates.py  (liest tools/digit_samples.json)
Jede Probe: Bild, OCR-Wörter der Seite (für die Kartenpositionen), Anzahl je Karte in Lesereihenfolge.
"""
import json
import os
import re
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from PIL import Image  # noqa: E402
from wfinventur import digits  # noqa: E402
from wfinventur.parse import blocks, cards, fragments, median_h  # noqa: E402
from wfinventur.runner import DEFAULT_STATIONS, badge_box, grid, in_region, unit  # noqa: E402


def samples(spec):
    st = {s["id"]: s for s in DEFAULT_STATIONS}[spec["station"]]
    im = Image.open(spec["image"]).convert("RGB")
    words = json.load(open(spec["words"], encoding="utf-8"))
    bl = blocks(fragments(in_region(words, st.get("region"), im.width, im.height)))
    h = median_h(bl)
    h = unit(im.height)
    g = grid(cards(bl, width=im.width), h)
    cs = [c for c in cards(bl, width=im.width) if c["t"] not in spec.get("skip", [])]
    out = []
    for c, label in zip(cs, spec["counts"]):
        if label is None:
            continue
        gs = digits.glyphs(im.crop(badge_box(st, c, h, g)), exp_h=0.75 * h)
        want = "x" + str(label)
        if len(gs) != len(want):
            print("übersprungen", c["t"], want, len(gs), file=sys.stderr)
            continue
        out += [(ch, g[3]) for ch, g in zip(want, gs)]
    return out


def main():
    spec = json.load(open(os.path.join(os.path.dirname(__file__), "digit_samples.json"), encoding="utf-8"))
    tmpl = {}
    for s in spec:
        for ch, bits in samples(s):
            if all(digits._dist(bits, b) > 3 for b in tmpl.get(ch, [])):
                tmpl.setdefault(ch, []).append(bits)
    print({k: len(v) for k, v in sorted(tmpl.items())}, file=sys.stderr)
    path = os.path.join(os.path.dirname(__file__), "..", "wfinventur", "digits.py")
    src = open(path, encoding="utf-8").read()
    body = "TEMPLATES: dict[str, list[str]] = {\n" + "".join(
        f"    {k!r}: [\n" + "".join(f"        {b!r},\n" for b in v[:8]) + "    ],\n" for k, v in sorted(tmpl.items())) + "}\n"
    src = re.sub(r"TEMPLATES: dict\[str, list\[str\]\] = \{.*?\n\}\n|TEMPLATES: dict\[str, list\[str\]\] = \{\}\n", body, src, flags=re.S)
    open(path, "w", encoding="utf-8").write(src)


if __name__ == "__main__":
    main()
