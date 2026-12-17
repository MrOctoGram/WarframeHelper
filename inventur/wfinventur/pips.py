"""Rang-Punkte unter Mod-Namen zählen: blau/türkis = gelevelt, grau = noch nicht.

Liefert pro Namensblock {"x", "y", "c": blaue Punkte, "g": graue Punkte}. Der Rang ergibt sich
später aus dem Verhältnis und dem Maximalrang der Mod (mods.json), weil die Punkte je nach
Auflösung unterschiedlich dicht aussehen.
"""
from __future__ import annotations


def _cls(p):
    # Gemessen an Toms Screenshots 13.12.: Rang-Punkte leuchten fast weiß (Summe > 560) auf einer
    # blauen Linie; die alte Blau-Regel hielt sie für "grau" -> alle Mods Rang 0.
    # Gelevelt = hell UND türkis (z. B. 214,255,255); nicht gelevelt = hellgrau/weiß ohne Blaustich.
    r, g, b = p[:3]
    if r + g + b > 560 and b - r >= 35:
        return "c"
    if r + g + b > 330 and max(r, g, b) - min(r, g, b) < 40:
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


def _chain(cols, max_len, gap_lo, gap_hi):
    """Längste Kette heller Punkte mit gleichmäßigem Abstand (Rang-Punkte), Rahmenteile fallen raus."""
    runs, start = [], None
    for i, k in enumerate(cols + [None]):
        if k == "c" and start is None:
            start = i
        elif k != "c" and start is not None:
            if 2 <= i - start <= max_len:
                runs.append((start + i) / 2)
            start = None
    best = cur = 1 if runs else 0
    for a, b in zip(runs, runs[1:]):
        cur = cur + 1 if gap_lo <= b - a <= gap_hi else 1
        best = max(best, cur)
    return best


def find_pips(img, name_blocks, h):
    """img: PIL-Bild der Seite, name_blocks: Blöcke mit k == 'name'.
    c = leuchtende Rang-Punkte (längste gleichmäßige Kette), g = schwache Punkte (Hinweis, dass dort eine Punktreihe ist)."""
    out = []
    px = img.load()
    W, H = img.size
    sc = h / 20.0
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
            c = _chain(cols, max(3, int(0.6 * h)), 7 * sc, 16 * sc)
            g = _runs(cols, max(2, int(0.45 * h)))["g"]
            key = (c if c >= 2 else 0, g)
            if (c >= 2 or g >= 3) and (best is None or key > best[0]):
                best = (key, y)
        if best:
            out.append({"x": round(cx, 1), "y": best[1], "c": best[0][0], "g": best[0][1]})
    return out


def rank_from_pips(pips, max_rank):
    """[blau, grau] -> Rang. Noch grob (am 11.12.2026 nur an verkleinerten Bildern geprüft):
    keine blauen Punkte = Rang 0, fast nur blaue = Maximalrang, sonst geschätzt."""
    if not pips or not max_rank:
        return None
    c, g = pips
    # Jeder leuchtende Punkt = ein Rang (nicht gelevelte Punkte leuchten nicht).
    if c == 0:
        return 0 if g >= 3 else None
    return min(c, max_rank)
