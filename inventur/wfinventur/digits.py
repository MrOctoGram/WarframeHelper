"""Eigene Ziffernerkennung für die kleinen Anzahl-Plaketten ("x3", "x22", "✓ 150").

Die Windows-Texterkennung (vor allem die deutsche) liest diese winzigen Plaketten oft gar nicht.
Die Schrift ist aber immer dieselbe: weiße Ziffern auf dunklem Grund. Darum hier ganz einfach:
helle Pixel finden, in Zeichen zerlegen, jedes Zeichen mit gespeicherten Vorlagen vergleichen.
Die Vorlagen stammen aus echten Screenshots (1920x1080) und werden auf eine feste Größe gebracht,
damit es auch bei anderen Auflösungen klappt.
"""
from __future__ import annotations

from PIL import Image

GW, GH = 8, 12  # Vorlagen-Raster

# Vorlagen: Zeichen -> Liste von Bitmustern (GW*GH Zeichen "0"/"1"), erzeugt mit tools/make_digit_templates.py
TEMPLATES: dict[str, list[str]] = {
    '0': [
        '011111001111111011000010110000111100001111000011110000111100001111000011110000100111111000111000',
    ],
    '1': [
        '011111111111111100000111000001110000011100000111000001110000011100000111000001110000011100000111',
    ],
    '2': [
        '011111100111111111000011100000110000001000000110000001000000100000010000011000001111111111111111',
        '011111101111111111000011000000110000001000000110000011000001000000110000011000001111111111111111',
        '011111101110111011000011100000110000001000000110000011000001000000100000011000001111111111111111',
        '000110000111111011000011100000110000001100000110000001000000100000110000001000001110000011111111',
        '001111000111111011000011100000110000001100000110000001000000100000110000011000001111111111111111',
        '011111111100001111000011000000100000011000000100000010000001100000110000010000001111111111111111',
    ],
    '3': [
        '001111001111111011000011100000110000001000011110000111100000001110000011110000111111111000111100',
        '011111101111011111000011000000110000111000011110000000110000001110000011110000100111111000011000',
        '011111101111111011000011000000100000111000011110000000100000001110000011110001100111111000010000',
        '000110000111111011000011100000110000001100011110000111100000001000000011110000111111111001111110',
        '011111101111111111000011000000110000011000011100000001110000001110000011110000110111111000111100',
        '011111001111111011000011000000110000011000011100000001100000001110000011110000101111111000011100',
    ],
    '4': [
        '000001100000111000001110000111100011011000100110011001100100011011111111011111110000011000000110',
        '000001100000111000001110000111100011011000100110011001100110011011111111000001100000011000000110',
    ],
    '5': [
        '011111100100000001000000011000000111110001100110000000110000001111000011011001100111111000010000',
        '011111100111111001000000010000000111110001100110010000110000001111000011110000100111111000111100',
        '001111110111111101000000010000000111110001111110010000110000001100000011110000110111011001111110',
    ],
    '6': [
        '000110000111110011000000110000001100000011111100110000101100001111000011110000101111111001111110',
        '001111000111110011000000110000001101100011000110110000111100001111000011110000100111111000011000',
        '011111001100000011000000110000001111110011000110110000101100001111000011110000100111111000111000',
    ],
    '7': [
        '111111110000001000000110000011000000110000001000000010000001000000010000000100000001000000010000',
        '111111110001001100000010000001000000110000001000000110000001100000010000000100000011000000010000',
        '111111111111111000000110000001000000110000011000000110000001000000010000001100000011000000110000',
        '111111101111111100000010000001000000110000001000000110000001000000010000001100000011000000110000',
    ],
    '8': [
        '011111000111111001000010010000100110111000111100111001101100001111000011110000110111111000111100',
        '000100000111110001000110110000100100011001111100011111101100011011000010110000111111111001111110',
        '011111000111111011000010110000100110011001111100111111101100001011000011110000111111111001111100',
        '001111000111111001000010110000100110011000111100011111101100001111000011110000111111111001111100',
    ],
    '9': [
        '001111001111111011000010110000111100001111000011011001110111101100000011000001100111111001111000',
        '011111001111111011000010110000111100001111000011011111110011101100000011000001100111111001111000',
    ],
    'x': [
        '110000111110011101100110001111000001100000011000000110000011110000111100011001101110011111000011',
        '110000110110011001100110001111000001100000011000000110000011110000111110011001101110001111000011',
        '110000011100001101100110001111100011110000011000000110000001100000111100011101100110011011000011',
        '110000110110011001110100001111000001100000011000000110000011110001111100011001101110001111000001',
        '100000011100011101100110001111000011110000011000000110000001100000111100001101100110011011000011',
    ],
}


def text_mask(img: Image.Image, min_v: int = 165, max_spread: int = 70):
    """Weiße/hellgraue Pixel (Schrift) als 2D-Liste aus 0/1."""
    rgb = img.convert("RGB")
    w, h = rgb.size
    px = rgb.load()
    out = []
    for y in range(h):
        row = []
        for x in range(w):
            r, g, b = px[x, y]
            lo, hi = min(r, g, b), max(r, g, b)
            row.append(1 if lo >= min_v and hi - lo <= max_spread else 0)
        out.append(row)
    return out


def _runs(flags, min_len=1, max_gap=0):
    runs, start, gap = [], None, 0
    for i, f in enumerate(flags + [0]):
        if f:
            if start is None:
                start = i
            gap = 0
            end = i
        elif start is not None:
            gap += 1
            if gap > max_gap:
                if end - start + 1 >= min_len:
                    runs.append((start, end))
                start, gap = None, 0
    return runs


def glyphs(img: Image.Image, exp_h: float | None = None, all_lines: bool = False):
    """Zeichen in einer Plakette: Liste von (x1, x2, Höhe, Raster) von links nach rechts.
    all_lines=True: Liste solcher Listen, je Textzeile von oben nach unten."""
    m = text_mask(img)
    h = len(m)
    if not h:
        return []
    rows = [sum(r) for r in m]
    # Textzeile = längster Block heller Zeilen (Lücken von 1 Pixel erlaubt)
    bands = [b for b in _runs([1 if v >= 1 else 0 for v in rows], min_len=4, max_gap=1)]
    if not bands:
        return []
    if exp_h:
        bands = [b for b in bands if 0.35 * exp_h <= b[1] - b[0] + 1 <= (2.2 if all_lines else 1.6) * exp_h] or bands
    if all_lines:
        return [_line(m, y1, y2) for y1, y2 in bands]
    y1, y2 = max(bands, key=lambda b: sum(rows[b[0]:b[1] + 1]))
    return _line(m, y1, y2)


def _line(m, y1, y2):
    w = len(m[0])
    cols = [sum(m[y][x] for y in range(y1, y2 + 1)) for x in range(w)]
    out = []
    for x1, x2 in _runs([1 if c else 0 for c in cols]):
        sub = [m[y][x1:x2 + 1] for y in range(y1, y2 + 1)]
        ys = [i for i, r in enumerate(sub) if any(r)]
        if not ys:
            continue
        sub = sub[ys[0]:ys[-1] + 1]
        if sum(map(sum, sub)) < 4:
            continue
        out.append((x1, x2, len(sub), _norm(sub)))
    return out


def _norm(sub):
    """Zeichen-Raster auf GW x GH bringen (als "0"/"1"-String)."""
    h, w = len(sub), len(sub[0])
    im = Image.new("L", (w, h))
    im.putdata([255 if v else 0 for r in sub for v in r])
    im = im.resize((GW, GH), Image.BILINEAR)
    return "".join("1" if v >= 110 else "0" for v in im.getdata())


def _dist(a, b):
    return sum(1 for p, q in zip(a, b) if p != q)


def classify(bits, aspect=None):
    best, bd = None, 999
    for ch, pats in TEMPLATES.items():
        for p in pats:
            d = _dist(bits, p)
            if d < bd:
                best, bd = ch, d
    return best, bd


def _icon_split(gs):
    """Inventar: Häkchen-Kreis vor der Zahl. Er ist deutlich höher als die Ziffern und etwa quadratisch.
    Liefert die Zeichen rechts davon oder None, wenn kein Kreis davorsteht."""
    for i, (x1, x2, gh, bits) in enumerate(gs[:-1]):
        w = x2 - x1 + 1
        nxt = gs[i + 1]
        # Häkchen-Kreis: ~1,35x so hoch wie die Ziffern, rund. Das Schmiede-Symbol (gebaute Anzahl, nicht
        # die Blaupausen) ist höher (~1,7x) und schmaler: wird nicht genommen.
        if 1.15 * nxt[2] <= gh <= 1.55 * nxt[2] and 0.85 * gh <= w <= 1.3 * gh and nxt[0] - x2 <= 1.6 * nxt[2]:
            return gs[i + 1:]
    return None


def read_count(img: Image.Image, exp_h: float | None = None, max_dist: int = 22, icon: bool = False):
    """Zahl aus einer Plakette lesen ("x23" -> 23, "✓ 150" -> 150). None = keine Plakette erkannt.
    icon=True (Inventar): nur Zahlen mit Häkchen-Kreis davor zählen (Bildteile der Waffe sind sonst "7")."""
    if icon:
        for line in glyphs(img, exp_h, all_lines=True):
            gs = _icon_split(line)
            if gs:
                return _number(gs, max_dist)
        return None
    gs = glyphs(img, exp_h)
    if not gs or not TEMPLATES:
        return None
    chars = []
    for x1, x2, gh, bits in gs:
        ch, d = classify(bits)
        chars.append((ch if d <= max_dist else "?", x1, x2, gh))
    # Ziffern rechts vom "x" bzw. Häkchen, eng beieinander
    digits = []
    started = False
    last_x2 = None
    for ch, x1, x2, gh in chars:
        if ch in ("x", "v"):
            if digits:
                break
            started = True
            last_x2 = x2
            continue
        if ch and ch.isdigit():
            if last_x2 is not None and digits and x1 - last_x2 > 0.8 * gh:
                break  # zu weit weg: gehört nicht mehr zur Zahl
            digits.append(ch)
            last_x2 = x2
        elif digits:
            break
    if not digits or not started and len(digits) < 1:
        return None
    try:
        n = int("".join(digits))
    except ValueError:
        return None
    return n if n > 0 else None


def _number(gs, max_dist):
    digits, last = [], None
    for x1, x2, gh, bits in gs:
        ch, d = classify(bits)
        if d > max_dist or not ch.isdigit() or (last is not None and x1 - last > 0.8 * gh):
            break
        digits.append(ch)
        last = x2
    return int("".join(digits)) if digits and int("".join(digits)) > 0 else None


def is_eye(img: Image.Image, exp_h: float | None = None) -> bool:
    """Auge-Symbol statt Anzahl = Relikt nicht im Besitz (wird nur angezeigt)."""
    gs = glyphs(img, exp_h)
    if len(gs) != 1:
        return False
    x1, x2, gh, bits = gs[0]
    w = x2 - x1 + 1
    return w >= 1.1 * gh and (exp_h is None or w >= 0.9 * exp_h) and classify(bits)[1] > 22
