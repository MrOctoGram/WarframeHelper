"""Aus OCR-Wörtern einer Bildschirmseite Karten machen (Name, Anzahl, Rang) und mehrere
gescrollte Seiten zu einer Liste zusammenführen.

Reine Logik ohne Windows-Abhängigkeiten, damit sie sich auch auf einem gespeicherten
Rohdump (inventur-raw.json) nachträglich neu auswerten lässt.

Kartenaufbau im deutschen Client (gemessen am 11.12.2026):
  Void-Relikte  "x41" oben links, Name unten: "Meso-Relikt: D8"
  Inventar      "✓ 63" oben links (Häkchen-Symbol), darunter evtl. Schmiede-Symbol + Zahl,
                Name unten, oft zweizeilig, Rang in Klammern: "Rhino Prime [30]"
  Mods          Stapelzahl oben links, Kapazität oben rechts, Name in der Mitte,
                Rang als Punkte unten (blau = gelevelt)

Wort  = {"t": Text, "x", "y", "w", "h"} in Pixeln der Aufnahme.
"""
from __future__ import annotations

import re
import statistics

REFINE_WORDS = {
    "intakt": "Intakt", "intact": "Intakt",
    "außergewöhnlich": "Außergewöhnlich", "aussergewöhnlich": "Außergewöhnlich", "exceptional": "Außergewöhnlich",
    "makellos": "Makellos", "flawless": "Makellos",
    "strahlend": "Strahlend", "radiant": "Strahlend",
    "überragend": "Überragend", "uberragend": "Überragend", "überragender": "Überragend",
}
# Stamm-Erkennung für verlesene Verfeinerungen ("[Strahlendl", "Makel1os")
REFINE_STEMS = [("strahl", "Strahlend"), ("makel", "Makellos"), ("überrag", "Überragend"), ("uberrag", "Überragend"),
                ("außerge", "Außergewöhnlich"), ("ausserge", "Außergewöhnlich"), ("intakt", "Intakt")]


def refine_of(word: str):
    w = word.lower().strip("[]()|{}.,:;1l")
    if w in REFINE_WORDS:
        return REFINE_WORDS[w]
    for stem, val in REFINE_STEMS:
        if w.startswith(stem):
            return val
    return None
# "Meso-Relikt: D8", "Requiem-Relikt: Eterna", "Meso D8 Relikt", "MESO-RELIKT: E7"
RELIC_RE = re.compile(
    r"\b(lith|meso|neo|axi|requie[mn])(?:\s*-?\s*[^\s:;.]{3,6}t\b|\s*-?\s*rel[^\s:;.]*)?\s*[:;.]?\s+"
    r"([a-z1|]{1,2}\s?[\dlIoO]{1,2}|[a-z]{2,}|i{1,3}v?|iv)\b", re.I)
NUM = r"(\d{1,3}(?:[.,   ]\d{3})+|\d{1,7})"
# Symbole vor der Zahl (Häkchen, Stapel), die die Texterkennung als Zeichen liest
ICON = r"(?:[^\w\s\[\](){}|]|[©®@OoQØGgaAeEcC0]\s)?"  # Klammern nie: "[30]" ist ein Rang
COUNT_RE = re.compile(rf"^{ICON}\s?(?:[x×]\s?)?{NUM}(?:\s?[x×])?$", re.I)
TRAIL_COUNT_RE = re.compile(rf"^(.*\S)\s+[x×]\s?{NUM}$", re.I)
LEAD_COUNT_RE = re.compile(rf"^{NUM}\s?[x×]\s+(\S.*)$", re.I)
RANK_RE = re.compile(r"^(?:rang|rank|r)\s?(\d{1,2})$", re.I)
# "[30]" liest die Texterkennung auch als "301", "1301", "[30", "(30)", "|30|"
RANK_WORD_RE = re.compile(r"^[\[(|{lI1]?\d{1,2}[\])|}lI1]?$")
RANK_TAIL_RES = [re.compile(r"\s+[\[({|]\s*(\d{1,2})\s*[\])}|]?$"), re.compile(r"\s+(\d{1,2})\s*[\])}|]$"),
                 re.compile(r"\s+[lI1](\d{1,2})[lI1]$"), re.compile(r"\s+(\d{1,2})[lI1]$")]


def to_int(s: str) -> int:
    return int(re.sub(r"\D", "", s))


def parse_count(text: str):
    m = COUNT_RE.match(text.strip())
    if not m:
        return None
    try:
        return to_int(m.group(1))
    except ValueError:
        return None


def _cx(b):
    return b["x"] + b["w"] / 2


def _cy(b):
    return b["y"] + b["h"] / 2


def median_h(words) -> float:
    hs = [w["h"] for w in words if w["h"] > 2]
    return statistics.median(hs) if hs else 16.0


def kind_of(text: str) -> str:
    t = text.strip()
    if parse_count(t) is not None:
        return "count"
    if RANK_RE.match(t):
        return "rank"
    if t.lower() in REFINE_WORDS or (t.startswith("[") and refine_of(t)):
        return "refine"
    if len(re.sub(r"[\W_]", "", t)) == 0:
        return "symbol"
    return "name"


def fragments(words, gap_factor: float = 0.8):
    """Wörter zu Zeilenstücken verbinden. Windows-OCR fasst manchmal Texte mehrerer Karten
    in einer Zeile zusammen, darum hier selbst nach Abständen gruppieren."""
    if not words:
        return []
    h = median_h(words)
    # Winzige Schrift (z. B. Discord-Einblendung unten links, 8 px) gehört nicht zu den Karten
    words = [w for w in words if w["h"] >= 0.55 * h or kind_of(w["t"]) == "count"]
    ws = sorted(words, key=lambda w: (w["x"], w["y"]))
    frags = []
    for w in ws:
        k = kind_of(w["t"])
        best = None
        for f in frags:
            if abs(_cy(f) - _cy(w)) > 0.5 * max(f["h"], w["h"]):
                continue
            gap = w["x"] - (f["x"] + f["w"])
            if -0.3 * h <= gap <= gap_factor * h:
                fk = f["k"]
                # "[30]" direkt hinter einem Namen in derselben Zeile ist der Rang, keine Anzahl
                if fk == "name" and RANK_WORD_RE.match(w["t"].strip()) and 0 <= gap <= gap_factor * h:
                    best = f
                    k = "name"
                    break
                # Zahlen nicht an Namen kleben ("Ferrit" "1.234"), Symbol + Zahl aber schon ("✓" "63")
                if (k == "count") != (fk == "count") and fk != "symbol" and not re.match(r"^[x×]$", f["t"].split()[-1], re.I):
                    continue
                best = f
                break
        if best is None:
            frags.append({"t": w["t"], "x": w["x"], "y": w["y"], "w": w["w"], "h": w["h"], "k": k})
        else:
            x2 = max(best["x"] + best["w"], w["x"] + w["w"])
            y2 = max(best["y"] + best["h"], w["y"] + w["h"])
            best["t"] = f"{best['t']} {w['t']}"
            best["x"], best["y"] = min(best["x"], w["x"]), min(best["y"], w["y"])
            best["w"], best["h"] = x2 - best["x"], y2 - best["y"]
            best["k"] = "name" if best["k"] == "name" and RANK_WORD_RE.match(w["t"].strip()) else kind_of(best["t"])
    return [f for f in frags if f["k"] != "symbol"]


def blocks(frags):
    """Untereinander stehende Namensstücke (umbrochene Kartennamen) zu einem Block verbinden."""
    if not frags:
        return []
    h = median_h(frags)
    out = []
    for f in sorted(frags, key=lambda f: (f["y"], f["x"])):
        if f["k"] != "name":
            out.append(dict(f))
            continue
        target = None
        for b in out:
            if b["k"] != "name":
                continue
            vgap = f["y"] - (b["y"] + b["h"])
            if not (-0.3 * h <= vgap <= 0.7 * h):
                continue
            if abs(_cx(b) - _cx(f)) <= 0.25 * max(b["w"], f["w"]) + 0.6 * h:
                target = b
                break
        if target is None:
            out.append(dict(f))
        else:
            x2 = max(target["x"] + target["w"], f["x"] + f["w"])
            y2 = max(target["y"] + target["h"], f["y"] + f["h"])
            sep = "" if target["t"].endswith("-") else " "
            target["t"] = f"{target['t']}{sep}{f['t']}"
            target["x"], target["y"] = min(target["x"], f["x"]), min(target["y"], f["y"])
            target["w"], target["h"] = x2 - target["x"], y2 - target["y"]
    return out


def same_block(a, b, tol: float) -> bool:
    return a["t"] == b["t"] and abs(a["x"] - b["x"]) <= tol and abs(a["y"] - b["y"]) <= tol


def static_keys(pages_blocks, tol: float = 4.0):
    """Blöcke, die auf zwei aufeinanderfolgenden Seiten an derselben Stelle stehen, gehören zur
    Oberfläche (Überschriften, Filter, Credits) und nicht zur Liste."""
    static = set()
    for a, b in zip(pages_blocks, pages_blocks[1:]):
        for x in a:
            # Anzahlen nie: "x2" steht beim Scrollen oft zufällig an derselben Stelle (andere Kachel)
            if x.get("k") == "count":
                continue
            if any(same_block(x, y, tol) for y in b):
                static.add((x["t"], round(x["x"] / 8), round(x["y"] / 8)))
    return static


def is_static(b, static) -> bool:
    return any((b["t"], round(b["x"] / 8) + dx, round(b["y"] / 8) + dy) in static for dx in (-1, 0, 1) for dy in (-1, 0, 1))


def page_similarity(a, b, tol: float = 4.0) -> float:
    """Anteil der Blöcke, die unverändert an derselben Stelle stehen (1.0 = nichts hat sich bewegt)."""
    if not a and not b:
        return 1.0
    same = sum(1 for x in a if any(same_block(x, y, tol) for y in b))
    return same / max(len(a), len(b), 1)


def _clean_name(n):
    t = n["t"].strip()
    m = TRAIL_COUNT_RE.match(t)
    if m:
        t, n["count"] = m.group(1), to_int(m.group(2))
    else:
        m = LEAD_COUNT_RE.match(t)
        if m:
            t, n["count"] = m.group(2), to_int(m.group(1))
    for rx in ([] if RELIC_RE.search(t) else RANK_TAIL_RES):  # Relikte haben keinen Rang ("Neo I1" liest sich "11")
        m = rx.search(t)
        if m and m.start() > 0:
            n["rank"] = int(m.group(1))
            t = t[: m.start()].strip()
            break
    words = t.split()
    keep = []
    for w in words:
        r = refine_of(w) if (w.startswith("[") or w.lower().strip("[]()") in REFINE_WORDS) else None
        if r and len(words) > 1:
            n["refine"] = r
        else:
            keep.append(w)
    n["t"] = " ".join(keep)


def cards(page_blocks, h=None, pips=None, width=None, order="rows", edge_drop=False):
    """Namensblöcke mit Anzahl/Rang verbinden. Liefert Karten in Lesereihenfolge.

    Anzahl = oberste Zahl links oberhalb des Namens in derselben Karte (rechts oben steht bei Mods
    die Kapazität, darunter im Inventar eine Schmiede-Zahl: beide werden nicht genommen)."""
    names = [dict(b, count=None, rank=None, refine=None, pips=None) for b in page_blocks if b["k"] == "name"]
    if not names:
        return []
    h = h or median_h(page_blocks)
    for n in names:
        _clean_name(n)
    names = [n for n in names if len(n["t"]) >= 2]
    counts = sorted((b for b in page_blocks if b["k"] == "count"), key=lambda b: (b["y"], b["x"]))
    for c in counts:
        ax, ay = _cx(c), _cy(c)
        best = None
        for n in names:
            if n["count"] is not None:
                continue
            dy = _cy(n) - ay
            dx = ax - _cx(n)
            # oberhalb des Namens, nicht weiter als eine Kartenhöhe, links von der Kartenmitte
            if 0.5 * h < dy <= 12 * h and -8 * h <= dx < -0.3 * h:
                if best is None or dy < best[0] - 0.5 * h or (abs(dy - best[0]) <= 0.5 * h and abs(dx) < best[1]):
                    best = (dy, abs(dx), n)
        if best:
            best[2]["count"] = parse_count(c["t"])
    for kind in ("rank", "refine"):
        for a in (b for b in page_blocks if b["k"] == kind):
            best = None
            for n in names:
                d = ((_cx(n) - _cx(a)) ** 2 + (_cy(n) - _cy(a)) ** 2) ** 0.5
                if d <= 4 * h and n[kind] is None and (best is None or d < best[0]):
                    best = (d, n)
            if best:
                t = a["t"].strip()
                best[1][kind] = int(RANK_RE.match(t).group(1)) if kind == "rank" else refine_of(t)
    for p in pips or []:
        best = None
        for n in names:
            dy = p["y"] - (n["y"] + n["h"])
            if -0.5 * h <= dy <= 4 * h and abs(p["x"] - _cx(n)) <= 4 * h and (best is None or dy < best[0]):
                best = (dy, n)
        if best and best[1]["pips"] is None:
            best[1]["pips"] = [p["c"], p["g"]]
    if edge_drop and width:
        names = [n for n in names if n["x"] > 0.012 * width and n["x"] + n["w"] < 0.988 * width]
    # Lesereihenfolge: Zeilen (vertikale Listen) oder Spalten (Mods, waagerecht)
    if order == "cols":
        names.sort(key=lambda n: _cx(n))
        groups, cur = [], []
        for n in names:
            if cur and _cx(n) - _cx(cur[0]) > 3 * h:
                groups.append(cur)
                cur = []
            cur.append(n)
        if cur:
            groups.append(cur)
        out = []
        for g in groups:
            out.extend(sorted(g, key=lambda n: n["y"]))
        return out
    names.sort(key=lambda n: n["y"] + n["h"])
    rows, cur = [], []
    for n in names:
        if cur and (n["y"] + n["h"]) - (cur[0]["y"] + cur[0]["h"]) > 1.8 * h:
            rows.append(cur)
            cur = []
        cur.append(n)
    if cur:
        rows.append(cur)
    out = []
    for row in rows:
        out.extend(sorted(row, key=lambda n: n["x"]))
    return out


def norm(text: str) -> str:
    t = text.lower().replace("’", "'").replace("…", "...")
    t = re.sub(r"[^0-9a-zäöüß:'\-. ]+", " ", t)
    t = re.sub(r"\s*:\s*", ": ", t)
    t = re.sub(r"\s*-\s+", "-", t)
    return re.sub(r"\s+", " ", t).strip(" .")


def _same(a, b):
    if a == b:
        return True
    if min(len(a), len(b)) >= 4 and (a.endswith(b) or b.endswith(a) or a.startswith(b) or b.startswith(a)):
        return True
    return False


def merge_pages(pages_cards, min_overlap: int = 2):
    """Gescrollte Seiten aneinanderhängen: der Anfang jeder neuen Seite überlappt mit dem Ende der
    bisherigen Liste. Doppelte Karten fallen weg, fehlende Anzahlen werden aus der Überlappung ergänzt."""
    result = []
    for page in pages_cards:
        if not result:
            result = [dict(c) for c in page]
            continue
        sig_r = [norm(c["t"]) for c in result]
        sig_p = [norm(c["t"]) for c in page]
        best_k = 0
        for k in range(min(len(sig_r), len(sig_p)), 0, -1):
            hits = sum(1 for a, b in zip(sig_r[-k:], sig_p[:k]) if _same(a, b))
            need = k if k < min_overlap else max(min_overlap, int(k * 0.75 + 0.999))
            if hits >= need:
                best_k = k
                break
        for i in range(best_k):
            r, p = result[len(result) - best_k + i], page[i]
            for f in ("count", "rank", "refine", "pips"):
                if r.get(f) is None and p.get(f) is not None:
                    r[f] = p[f]
            if len(norm(p["t"])) > len(norm(r["t"])):  # abgeschnittener Name am Rand
                r["t"] = p["t"]
        result.extend(dict(c) for c in page[best_k:])
    return result


COLLECTED_RE = re.compile(r"(?:gesammelt|collected)\s*:?\s*(\d{1,4})\s*/\s*(\d{2,4})", re.I)


def collected_count(words):
    """"GESAMMELT 79/840" über der Relikt-Liste: so viele verschiedene Relikt-Kacheln besitzt du."""
    line = " ".join(w["t"] for w in sorted(words, key=lambda w: (round(w["y"] / 12), w["x"])))
    m = COLLECTED_RE.search(line)
    return int(m.group(1)) if m else None


def relic_era(era: str) -> str:
    return "Requiem" if era.lower().startswith("requie") else era.capitalize()


def relic_code(era: str, code: str) -> str:
    """Code aus der Texterkennung glätten: "11" -> "I1" (Neo I1), "Ill" -> "III" (Requiem)."""
    code = code.replace(" ", "")
    if relic_era(era) == "Requiem":
        if re.fullmatch(r"[Il1|]{1,3}[Vv]?|[Il1|][Vv]", code):
            return re.sub(r"[Il1|]", "I", code).upper()
        return code.capitalize()
    code = code.upper()
    if code[:1] in "1|":
        code = "I" + code[1:]
    return code


def relic_id(text: str):
    """Relikt-Kachel ohne Lexikon wiedererkennen ("Meso D8|Strahlend"), z. B. zum Zählen beim Scrollen."""
    m = RELIC_RE.search(text)
    if not m:
        return None
    code = relic_code(m.group(1), m.group(2))
    if relic_era(m.group(1)) != "Requiem":
        code = code[:1] + code[1:].translate(str.maketrans("OILSB", "01158"))
    ref = next((refine_of(w) for w in text.split() if w.startswith("[") and refine_of(w)), None)
    return f"{relic_era(m.group(1))} {code}|{ref or 'Intakt'}"
