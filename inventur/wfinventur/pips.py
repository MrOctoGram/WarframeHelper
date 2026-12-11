"""Rang-Punkte unter Mod-Namen zählen: blau/türkis = gelevelt, grau = noch nicht.

Liefert pro Namensblock {"x", "y", "c": blaue Punkte, "g": graue Punkte}. Der Rang ergibt sich
später aus dem Verhältnis und dem Maximalrang der Mod (mods.json), weil die Punkte je nach
Auflösung unterschiedlich dicht aussehen.
"""
from __future__ import annotations


def _cls(p):
    r, g, b = p[:3]
    if b > 150 and b - r > 60 and g > 100:
        return "c"
    if min(r, g, b) > 105 and max(r, g, b) - min(r, g, b) < 45:
        return "g"
    return None


def _runs(cols, max_len):
    """Zusammenhängende Spaltenläufe einer Klasse zählen (lange Läufe = Rahmen, keine Punkte)."""
    out = {"c": 0, "g": 0}
    cur, n = None, 0
    for k in cols + [None]:
        if k == cur:
            n += 1
            continue
        if cur and 1 <= n <= max_len:
            out[cur] += 1
        cur, n = k, 1
    return out


def find_pips(img, name_blocks, h):
    """img: PIL-Bild der Seite, name_blocks: Blöcke mit k == 'name'."""
    out = []
    px = img.load()
    W, H = img.size
    for b in name_blocks:
        cx = b["x"] + b["w"] / 2
        x1, x2 = int(max(0, cx - 6 * h)), int(min(W - 1, cx + 6 * h))
        y1, y2 = int(b["y"] + b["h"] + 0.3 * h), int(min(H - 1, b["y"] + b["h"] + 4 * h))
        if x2 - x1 < 10 or y2 <= y1:
            continue
        best = None
        for y in range(y1, y2 - 2):
            cols = []
            for x in range(x1, x2):
                ks = [_cls(px[x, yy]) for yy in (y, y + 1, y + 2)]
                cols.append("c" if "c" in ks else "g" if "g" in ks else None)
            r = _runs(cols, max(2, int(0.45 * h)))
            tot = r["c"] + r["g"]
            if tot >= 3 and (best is None or tot > best[0]):
                best = (tot, y, r)
        if best:
            out.append({"x": round(cx, 1), "y": best[1], "c": best[2]["c"], "g": best[2]["g"]})
    return out


def rank_from_pips(pips, max_rank):
    """[blau, grau] -> Rang. Noch grob (am 11.12.2026 nur an verkleinerten Bildern geprüft):
    keine blauen Punkte = Rang 0, fast nur blaue = Maximalrang, sonst geschätzt."""
    if not pips or not max_rank:
        return None
    c, g = pips
    if c == 0:
        return 0 if g >= 3 else None
    if c < 3:
        return None
    if g <= c / 4:
        return max_rank
    return max(1, min(max_rank - 1, round(max_rank * c / (c + g))))
