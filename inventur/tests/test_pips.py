"""Rang-Punkte: leuchtende (türkis-weiße) Punkte zählen als Rang, graue nicht (Fehler 13.12.: alles Rang 0)."""
from PIL import Image, ImageDraw

from wfinventur.pips import find_pips, rank_from_pips

H = 20
BLOCK = {"x": 100, "y": 40, "w": 120, "h": H}


def _page(lit, grey):
    img = Image.new("RGB", (400, 160), (20, 30, 45))
    d = ImageDraw.Draw(img)
    x, y = 125, BLOCK["y"] + H + 20
    for i in range(lit + grey):
        col = (214, 255, 255) if i < lit else (170, 170, 170)
        d.rectangle([x, y, x + 3, y + 3], fill=col)
        x += 12
    return img


def _rank(lit, grey, mx):
    p = find_pips(_page(lit, grey), [BLOCK], H)
    assert p, "keine Punktreihe gefunden"
    return rank_from_pips([p[0]["c"], p[0]["g"]], mx)


def test_maxed():
    assert _rank(5, 0, 5) == 5
    assert _rank(10, 0, 10) == 10


def test_partial():
    assert _rank(3, 2, 5) == 3


def test_unranked():
    assert _rank(0, 5, 5) == 0
