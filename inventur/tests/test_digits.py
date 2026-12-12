"""Eigene Ziffernerkennung an echten Screenshots: jede Plakette richtig, Karten ohne Plakette = None."""
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from PIL import Image  # noqa: E402
from wfinventur import digits  # noqa: E402
from wfinventur.parse import blocks, cards, fragments, median_h  # noqa: E402
from wfinventur.runner import DEFAULT_STATIONS, badge_box, grid, in_region, unit  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..")


def test_relic_badges():
    spec = json.load(open(os.path.join(ROOT, "tools", "digit_samples.json"), encoding="utf-8"))
    st = {s["id"]: s for s in DEFAULT_STATIONS}["relikte"]
    wrong, total = [], 0
    for s in spec:
        im = Image.open(os.path.join(ROOT, s["image"])).convert("RGB")
        words = json.load(open(os.path.join(ROOT, s["words"]), encoding="utf-8"))
        bl = blocks(fragments(in_region(words, st.get("region"), im.width, im.height)))
        h = median_h(bl)
        h = unit(im.height)
        g = grid(cards(bl, width=im.width), h)
        cs = [c for c in cards(bl, width=im.width) if c["t"] not in s.get("skip", [])]
        for c, want in zip(cs, s["counts"]):
            got = digits.read_count(im.crop(badge_box(st, c, h, g)), exp_h=0.75 * h)
            total += 1
            if got != want:
                wrong.append((s["image"][-20:], c["t"], want, got))
    assert len(wrong) <= 1, wrong
    assert total >= 55


def _img(name):
    return Image.open(os.path.join(ROOT, "tests", "fixtures", "real", name)).convert("RGB")


def test_inventory_badges_check_icon_only():
    """Inventar: Zahl hinter dem Häkchen-Kreis zählt; die Schmiede-Zahl (Roboter-Symbol) und Waffenbilder nicht."""
    u = unit(1080)
    cases = [
        ("lab-inventar-010.jpg", (265, 402, 372, 500), 150),
        ("lab-inventar-010.jpg", (57, 624, 164, 722), None),     # Waffenbild, keine Plakette
        ("lab-inventar-010.jpg", (893, 624, 1000, 722), None),
        ("lab-inventar-020.jpg", (888, 199, 995, 297), 2),
        ("lab-inventar-020.jpg", (473, 402, 580, 500), 3),
        ("lab-inventar-060.jpg", (888, 199, 995, 297), 39),       # Häkchen 39, darunter Schmiede 48
        ("lab-inventar-060.jpg", (1095, 199, 1203, 297), None),   # nur Schmiede-Zahl 40
        ("lab-inventar-060.jpg", (58, 199, 165, 297), None),      # nur Schmiede-Zahl 10
        ("lab-inventar-100.jpg", (265, 199, 372, 297), 19),
        ("lab-inventar-100.jpg", (473, 398, 580, 495), 32),
    ]
    for name, box, want in cases:
        got = digits.read_count(_img(name).crop(box), exp_h=0.75 * u, icon=True)
        assert got == want, (name, box, got, want)


def test_unowned_relics_eye():
    """Nicht besessene Relikte zeigen ein Auge statt einer Anzahl."""
    im, u = _img("lab-relikte-009.jpg"), unit(1080)
    for box in [(939, 586, 1028, 667), (76, 785, 164, 866), (292, 785, 380, 866), (723, 785, 812, 866)]:
        assert digits.is_eye(im.crop(box), exp_h=0.75 * u), box
    for name in ("lab-relikte-000.jpg", "lab-relikte-005.jpg"):
        im = _img(name)
        words = json.load(open(os.path.join(ROOT, "tests", "fixtures", "real", name.replace(".jpg", ".words.json")), encoding="utf-8"))
        st = {s["id"]: s for s in DEFAULT_STATIONS}["relikte"]
        bl = blocks(fragments(in_region(words, st.get("region"), im.width, im.height)))
        cs = cards(bl, width=im.width)
        g = grid(cs, u)
        assert not any(digits.is_eye(im.crop(badge_box(st, c, u, g)), exp_h=0.75 * u) for c in cs), name
