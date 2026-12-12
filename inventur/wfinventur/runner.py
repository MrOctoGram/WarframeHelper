"""Ablauf einer Inventur: Ansichten im Spiel öffnen, Listen scrollen und mitlesen.

Plattformunabhängig: alles, was das Spiel berührt, läuft über ein `game`-Objekt
(Windows: winapi.WarframeGame, Tests: FakeGame). Geklickt wird ausschließlich auf
  * Menü-Beschriftungen aus der Konfiguration (per Texterkennung gefunden) und
  * Punkte, die du selbst unter "Klickpunkte einrichten" festgelegt hast.
Karten im Inventar werden nie angeklickt (dort hieße Klick: Verkaufen).
"""
from __future__ import annotations

import re
import time

from .parse import (blocks, cards, kind_of, collected_count, fragments, is_static, median_h, merge_pages, norm, page_similarity,
                    parse_count, relic_id, static_keys)
from .digits import is_eye, read_count
from .pips import find_pips

try:
    from rapidfuzz import fuzz
except ImportError:  # pragma: no cover
    fuzz = None


class Aborted(Exception):
    pass


# Klick-/Scrollpunkte als Anteil der Fenstergröße, gemessen am 11.12.2026 (16:9, deutscher Client).
# Scrollpunkte liegen bewusst auf leeren Flächen: dort erscheint kein Tooltip und nichts lässt sich anklicken.
DEFAULT_STATIONS = [
    {"id": "relikte", "name": "Void-Relikte", "kind": "relics", "path": ["Ausstattung", "Void-Relikte"],
     "scroll": [0.755, 0.73], "ticks": 2, "region": [0.04, 0.17, 0.61, 0.93], "badge": [-5.6, -8.8, -0.9, -4.5],
     "enabled": True},
    {"id": "inventar", "name": "Inventar (Alle)", "kind": "inventory", "path": ["Ausstattung", "Inventar"],
     "prep": {"filter_all": [0.0598, 0.1514]}, "scroll": [0.824, 0.56], "ticks": 2, "region": [0.035, 0.17, 0.70, 0.93],
     "badge": [-6, -10, -0.3, -4.8], "enabled": True},
    {"id": "mods", "name": "Mods", "kind": "mods", "path": ["Ausstattung", "Mods"],
     "prep": {"filter_all": [0.3132, 0.4640]}, "scroll": [0.48, 0.928], "ticks": 5, "order": "cols", "pips": True,
     "region": [0.0, 0.495, 1.0, 0.875], "badge": [-7, -3.4, -2, -0.4],
     "enabled": True},
]

def _ratio(a, b):
    a, b = norm(a), norm(b)
    if fuzz:
        return fuzz.ratio(a, b)
    import difflib
    return 100 * difflib.SequenceMatcher(None, a, b).ratio()


def find_label(words, label, exclude=None):
    """Menü-Beschriftung finden. Liefert das passende Zeilenstück oder None."""
    best = None
    cands = fragments(words) + [dict(w, k="name") for w in words]
    for f in cands:
        if exclude and abs(f["x"] - exclude["x"]) < 5 and abs(f["y"] - exclude["y"]) < 5:
            continue
        r = _ratio(f["t"], label)
        if r >= 85 and (best is None or r > best[0]):
            best = (r, f)
    return best[1] if best else None


def in_region(words, region, W, H):
    """Nur Wörter im Listenbereich (Anteile x1, y1, x2, y2 des Fensters) behalten."""
    if not region or not W or not H:
        return words
    x1, y1, x2, y2 = region[0] * W, region[1] * H, region[2] * W, region[3] * H
    return [w for w in words if x1 <= w["x"] + w["w"] / 2 <= x2 and y1 <= w["y"] + w["h"] / 2 <= y2]


def tile_group(words, img_h):
    """Kachel-Listen (Inventar, Relikte): Wörter eines Namensfelds zu einem Namen zusammenfassen, auch wenn
    die Texterkennung Lücken lässt ("Titani" "Prime:" / "Systeme" = eine Kachel). Spalten kommen aus den
    gut lesbaren Namen der Seite, Namen stehen unten in der Kachel (höchstens zwei Zeilen)."""
    u = unit(img_h or 1080)
    bl = blocks(fragments(words))
    cols = grid(cards(bl), u)[0]
    if len(cols) < 3:
        return words
    pitch = sorted(b - a for a, b in zip(cols, cols[1:]))[len(cols) // 2 - 1]
    if pitch < 6 * u:
        return words
    byc = {}
    rest = []
    for w in words:
        cx = w["x"] + w["w"] / 2
        c = min(range(len(cols)), key=lambda i: abs(cols[i] - cx))
        inside = abs(cols[c] - cx) <= 0.45 * pitch and w["x"] >= cols[c] - 0.52 * pitch and w["x"] + w["w"] <= cols[c] + 0.52 * pitch
        if kind_of(w["t"]) == "name" and inside and not w.get("src"):
            byc.setdefault(c, []).append(w)
        else:
            rest.append(w)
    out = list(rest)
    for ws in byc.values():
        ws.sort(key=lambda w: w["y"] + w["h"] / 2)
        groups = []
        for w in ws:
            cy = w["y"] + w["h"] / 2
            if groups and cy - groups[-1][0] <= 1.9 * u:
                groups[-1][1].append(w)
            else:
                groups.append([cy, [w]])
        for _, g in groups:
            if len(g) == 1:
                out.append(g[0])
                continue
            top = g[0]["y"] + g[0]["h"] / 2
            g.sort(key=lambda w: (round((w["y"] + w["h"] / 2 - top) / (0.8 * u)), w["x"]))
            x1, y1 = min(w["x"] for w in g), min(w["y"] for w in g)
            x2, y2 = max(w["x"] + w["w"] for w in g), max(w["y"] + w["h"] for w in g)
            # Höhe einer Zeile behalten (sonst gilt der Name als Überschrift); unten ausgerichtet
            h = max(w["h"] for w in g)
            out.append({"t": " ".join(w["t"] for w in g), "x": x1, "y": y2 - h, "w": x2 - x1, "h": h})
    return out


TILE_KINDS = ("inventory", "relics")


def page_cards(pages, station=None):
    """Rohe Seiten -> Karten je Seite (ohne Zusammenführen). Dazu "GESAMMELT n" der ersten Seite, falls da."""
    st = station or {}
    pages = [p if isinstance(p, dict) else {"words": p} for p in pages]
    pw = [in_region(p["words"], st.get("region"), p.get("w"), p.get("h")) for p in pages]
    if st.get("kind") in TILE_KINDS:
        pw = [tile_group(w, p.get("h") or 1080) for w, p in zip(pw, pages)]
    pb = [blocks(fragments(w)) for w in pw]
    static = static_keys(pb) if len(pb) > 1 else set()
    out = []
    for p, bl in zip(pages, pb):
        bl = [b for b in bl if not is_static(b, static)]
        out.append(cards(bl, pips=p.get("pips"), width=p.get("w"), order=st.get("order", "rows"),
                         edge_drop=st.get("order") == "cols"))
    return out


def cards_from_pages(pages, station=None):
    """Rohe Seiten -> zusammengeführte Kartenliste. Auch für die Nachauswertung eines Rohdumps.
    pages: [{"words": [...], "pips": [...], "w": Breite}] (ältere Dumps: nur Wortlisten)."""
    st = station or {}
    pages = [p if isinstance(p, dict) else {"words": p} for p in pages]
    pb = [blocks(fragments(in_region(p["words"], st.get("region"), p.get("w"), p.get("h")))) for p in pages]
    static = static_keys(pb) if len(pb) > 1 else set()
    pcs = []
    for p, bl in zip(pages, pb):
        bl = [b for b in bl if not is_static(b, static)]
        pcs.append(cards(bl, pips=p.get("pips"), width=p.get("w"), order=st.get("order", "rows"),
                         edge_drop=st.get("order") == "cols"))
    return merge_pages(pcs)


class Runner:
    def __init__(self, game, cfg, log=print):
        self.g, self.cfg, self.log = game, cfg, log

    # --- Hilfen --------------------------------------------------------------------
    def look(self, tag=None, with_img=False):
        self.g.check()
        img = self.g.capture()
        words = self.g.ocr(img)
        if tag:
            self.g.save_shot(img, tag)
        return (words, img) if with_img else words

    def point(self, station, name):
        """Eigener Punkt aus "Klickpunkte einrichten" vor dem eingebauten Standardwert."""
        p = (self.cfg.get("points") or {}).get(station["id"], {}).get(name)
        if not p:
            p = station.get(name) if name == "scroll" else (station.get("prep") or {}).get(name)
        return tuple(p) if p else None

    # --- Navigation ----------------------------------------------------------------
    def goto(self, st):
        path = st.get("path") or []
        if not path:
            return False
        hit = None
        for attempt in range(5):
            words = self.look()
            hit = find_label(words, path[0])
            if hit:
                break
            if attempt < 4:
                self.log(f"Menü nicht sichtbar, drücke Esc ({attempt + 1})")
                self.g.key_esc()
                self.g.wait(1.6)
        if not hit:
            return False
        self.g.click_rel_px(hit["x"] + hit["w"] / 2, hit["y"] + hit["h"] / 2)
        self.g.wait(1.2)
        prev = hit
        for label in path[1:]:
            words = self.look()
            hit = find_label(words, label, exclude=prev)
            if not hit:
                return False
            self.g.click_rel_px(hit["x"] + hit["w"] / 2, hit["y"] + hit["h"] / 2)
            prev = hit
            self.g.wait(1.2)
        self.g.wait(float(self.cfg.get("screen_load_wait", 2.5)))
        return True

    def prepare(self, st):
        for name in (st.get("prep") or {}):
            p = self.point(st, name)
            if p:
                self.log(f"Klick auf eingerichteten Punkt '{name}'")
                self.g.click_frac(*p)
                self.g.wait(1.0)

    # --- Liste scannen ---------------------------------------------------------------
    def scan_list(self, st):
        ticks = int(st.get("ticks") or self.cfg.get("scroll_ticks", 2))
        max_pages = int(self.cfg.get("max_pages", 400))
        settle = float(self.cfg.get("scroll_wait", 0.6))
        pages, last_blocks, same = [], None, 0
        names_seen, stale = set(), 0
        unowned_seen = 0
        scroll_at = self.point(st, "scroll")
        scroll_px = None
        done = False
        relic_limit, relic_seen = None, set()
        if scroll_at:  # Maus zuerst auf die leere Scroll-Fläche, sonst steht sie nach dem Menüklick auf einer Kachel (Tooltip)
            self.g.scroll_frac(scroll_at[0], scroll_at[1], 0)
            self.g.wait(0.8)
        for i in range(max_pages):
            if i > 0:
                self.wait_stable()
            words, img = self.look(f"{st['id']}-{i:03d}", with_img=True)
            bl = blocks(fragments(in_region(words, st.get("region"), img.size[0], img.size[1])))
            if st.get("badge") and hasattr(self.g, "ocr_crop") and (last_blocks is None or page_similarity(last_blocks, bl) < 0.95):
                extra = self.reread_badges(st, img, bl)
                if st.get("kind") in DIGIT_KINDS and hasattr(img, "crop"):
                    # Hier zählt nur die eigene Ziffernerkennung (OCR las z. B. "x38" als 338, das Häkchen als 1
                    # und die Schmiede-Zahl als Anzahl)
                    words = drop_badge_counts(words, unit(img.size[1]))
                # Nicht besessene Relikte (Auge-Symbol): Namen entfernen, die Kachel zählt nicht
                gone = [e for e in extra if e.get("src") == "unowned"]
                if gone:
                    def inside(w, b):
                        cx, cy = w["x"] + w["w"] / 2, w["y"] + w["h"] / 2
                        return b["x"] - 2 <= cx <= b["x"] + b["w"] + 2 and b["y"] - 2 <= cy <= b["y"] + b["h"] + 2
                    words = [w for w in words if not any(inside(w, b) for b in gone)]
                    if st.get("kind") == "relics":
                        unowned_seen += len(gone)
                for e in extra:
                    if e.get("src") == "name":  # nachgelesener Name ersetzt die Bruchstücke in seinem Feld
                        x1, y1, x2, y2 = e.pop("box")
                        words = [w for w in words if not (x1 <= w["x"] + w["w"] / 2 <= x2 and y1 <= w["y"] + w["h"] / 2 <= y2)]
                words = words + [e for e in extra if e.get("src") != "unowned"]
            names_now = {norm(b["t"]) for b in bl if b["k"] == "name" and len(norm(b["t"])) >= 3}
            fresh = names_now - names_seen
            names_seen |= names_now
            # Ende: zweimal hintereinander nichts Neues. Nicht nur über "gleiche Seite" prüfen, denn
            # bewegte Einblendungen (z. B. Discord-Kameras) oder schwankende Texterkennung verhindern das sonst.
            stale = stale + 1 if (pages and names_now and len(fresh) <= max(1, 0.2 * len(names_now))) else 0
            if (last_blocks is not None and page_similarity(last_blocks, bl) >= 0.95) or stale >= 3:
                same += 1
                if same >= 2 or stale >= 3:
                    done = True
                    break
            else:
                same = 0
                page = {"words": words, "w": img.size[0], "h": img.size[1]}
                if st.get("pips"):
                    try:
                        page["pips"] = find_pips(img, [b for b in bl if b["k"] == "name"], median_h(bl))
                    except Exception as e:  # Rang ist Zusatz, Scan läuft weiter
                        self.log(f"Rang-Punkte nicht lesbar: {e}")
                pages.append(page)
                last_blocks = bl
                if st.get("kind") == "relics":
                    # "GESAMMELT 79/840": so viele Relikt-Kacheln besitzt du; danach folgen nur nicht besessene
                    if relic_limit is None:
                        relic_limit = collected_count(words)
                        if relic_limit:
                            self.log(f"Relikte im Besitz laut Spiel: {relic_limit}")
                    for b in bl:
                        rid = relic_id(b["t"]) if b["k"] == "name" else None
                        if rid:
                            relic_seen.add(rid)
                    if (relic_limit and len(relic_seen) >= relic_limit + 30) or unowned_seen >= 8:
                        self.log(f"Relikte: {len(relic_seen)} Kacheln gesehen, Rest ist nicht im Besitz")
                        done = True
                        break
            if st.get("single"):
                done = True
                break
            if not scroll_at and scroll_px is None:
                names = [b for b in bl if b["k"] == "name"]
                scroll_px = ((min(b["x"] for b in names) + max(b["x"] + b["w"] for b in names)) / 2,
                             (min(b["y"] for b in names) + max(b["y"] + b["h"] for b in names)) / 2) if names else \
                    (self.g.width / 2, self.g.height / 2)
            if scroll_at:
                self.g.scroll_frac(scroll_at[0], scroll_at[1], -ticks)
            else:
                self.g.scroll_px(scroll_px[0], scroll_px[1], -ticks)
            self.g.wait(settle)
        self.log(f"{st['name']}: {len(pages)} Seiten, Ende erreicht: {done}")
        return pages, done

    def wait_stable(self, timeout=3.0, step=0.2):
        """Nach dem Scrollen warten, bis das Bild stillsteht (das Spiel scrollt weich nach)."""
        try:
            from PIL import ImageChops, ImageStat
        except ImportError:  # pragma: no cover
            return
        prev = None
        t = 0.0
        while t < timeout:
            img = self.g.capture()
            if not hasattr(img, "convert"):
                return  # Test-Spiel ohne echte Bilder
            small = img.convert("L").resize((192, 108))
            if prev is not None and ImageStat.Stat(ImageChops.difference(small, prev)).mean[0] < 1.0:
                return
            prev = small
            self.g.wait(step)
            t += step

    def reread_badges(self, st, img, bl):
        """Anzahl-Plaketten, die die Seitenerkennung verpasst hat, nachlesen.

        Relikte: eigene Ziffernerkennung (schnell, zuverlässig: "x3"). Sonst einmal vergrößert per OCR."""
        u = unit(img.size[1])
        cs = cards(bl, width=img.size[0])
        g = grid(cs, u)
        extra = []
        relics = st.get("kind") == "relics" and hasattr(img, "crop")
        digit = st.get("kind") in DIGIT_KINDS and hasattr(img, "crop")
        for c in cs:
            if relics and needs_name(c["t"]) and hasattr(self.g, "ocr_crop"):
                # Bruchstück ("Requiem-Relikt:" ohne "II", "elikt: E7"): Namensfeld der Kachel vergrößert nachlesen
                nb = name_box(c, u, g)
                try:
                    ws = self.g.ocr_crop(img, nb, scale=2.0)
                except Exception as e:
                    self.log(f"Name nicht nachlesbar: {e}")
                    ws = []
                t = " ".join(w["t"] for w in sorted(ws, key=lambda w: (round((w["y"] + w["h"]) / (0.9 * u)), w["x"])))
                if relic_id(t):
                    extra.append({"t": t, "x": nb[0] + 0.5 * u, "y": nb[3] - 1.3 * u, "w": nb[2] - nb[0] - u, "h": u,
                                  "src": "name", "box": nb})
            if c.get("count") is not None and not digit:
                continue
            box = badge_box(st, c, u, g)
            if digit:
                try:
                    n = read_count(img.crop(box), exp_h=0.75 * u, icon=not relics)
                except Exception as e:  # pragma: no cover
                    self.log(f"Ziffern nicht lesbar: {e}")
                    n = None
                if relics and not n and is_eye(img.crop(box), exp_h=0.75 * u):
                    extra.append({"t": "", "x": c["x"], "y": c["y"], "w": c["w"], "h": c["h"], "src": "unowned"})
                    continue
                if n:
                    # Als Wort an die Stelle der Plakette legen, die Auswertung ordnet es der Karte zu
                    extra.append({"t": f"x{n}", "x": box[0] + 0.25 * (box[2] - box[0]), "y": box[1] + 0.35 * (box[3] - box[1]),
                                  "w": 0.3 * (box[2] - box[0]), "h": 0.75 * u, "src": "digits"})
                continue
            try:
                ws = self.g.ocr_crop(img, box)
            except Exception as e:
                self.log(f"Nachlesen fehlgeschlagen: {e}")
                return extra
            extra.extend(w for w in join_badge(ws) if parse_count(w["t"]) is not None)
        return extra

    # --- Gesamtlauf -----------------------------------------------------------------
    def run(self, only_current=False):
        over = self.cfg.get("stations") or {}
        stations = [dict(s, **over.get(s["id"], {})) for s in DEFAULT_STATIONS]
        stations = [s for s in stations if s.get("enabled", True)]
        if only_current:
            stations = [{"id": "ansicht", "name": "aktuelle Ansicht", "kind": "view", "path": [], "single": True}]
        out = []
        started = time.time()
        for st in stations:
            self.log(f"Station {st['name']}")
            if not only_current:
                ok = self.goto(st)
                if not ok:
                    ans = self.g.prompt(f"Bitte öffne {' > '.join(st.get('path', []))} und drück F9. F7 überspringt.")
                    if ans == "skip":
                        out.append(dict(st, done=False, skipped=True, pages=[]))
                        continue
                    self.g.wait(1.0)
                self.prepare(st)
            pages, done = self.scan_list(st)
            out.append(dict(st, done=done, pages=pages))
        if not only_current and self.cfg.get("close_menu_at_end", True):
            self.g.key_esc()
        return {"stations": out, "seconds": round(time.time() - started, 1)}


BADGE_TRIES = [{"scale": 3.0, "invert": True}, {"scale": 4.0, "invert": False}, {"scale": 2.2, "invert": False},
               {"scale": 5.0, "invert": True}]


def join_badge(ws):
    """Windows-OCR trennt "x 34" manchmal in zwei Wörter: alles in einer Plakette zu einem Wort verbinden."""
    if len(ws) < 2:
        return ws
    ws = sorted(ws, key=lambda w: w["x"])
    x2 = max(w["x"] + w["w"] for w in ws)
    y2 = max(w["y"] + w["h"] for w in ws)
    x, y = ws[0]["x"], min(w["y"] for w in ws)
    joined = "".join(w["t"] for w in ws)
    if parse_count(joined) is None:
        return ws
    return [dict(ws[0], t=joined, x=x, y=y, w=x2 - x, h=y2 - y)]


def unit(img_h):
    """Zeilenhöhe der Kartennamen in Pixeln (18,8 px bei 1080p); fester als der Median der Texthöhen."""
    return 18.8 * img_h / 1080


def _clusters(vals, gap):
    groups = []
    for v in sorted(vals):
        if groups and v - groups[-1][-1] <= gap:
            groups[-1].append(v)
        else:
            groups.append([v])
    return groups


def grid(cs, u):
    """Spaltenmitten (aus vollständigen Namen) und Zeilen-Unterkanten der Kartennamen."""
    cols = [sum(g) / len(g) for g in _clusters([c["x"] + c["w"] / 2 for c in cs if c["w"] >= 4 * u], 2 * u)]
    rows = [max(g) for g in _clusters([c["y"] + c["h"] for c in cs], 1.6 * u)]
    return cols, rows


def columns(cs, h):  # alte Schnittstelle
    return grid(cs, h)


def badge_box(st, c, u, g=None):
    """Bereich der Anzahl-Plakette einer Karte: an Spaltenmitte und Unterkante der Namenszeile ausgerichtet
    (Bruchstücke und zweizeilige Namen verschieben den Kasten so nicht)."""
    dx1, dy1, dx2, dy2 = st["badge"]
    cx = c["x"] + c["w"] / 2
    bottom = c["y"] + c["h"]
    if g:
        cols, rows = g
        if cols:
            near = min(cols, key=lambda m: abs(m - cx))
            cx = near if abs(near - cx) <= 3 * u else cx
        if rows:
            near = min(rows, key=lambda m: abs(m - bottom))
            bottom = near if abs(near - bottom) <= 1.8 * u else bottom
    top = bottom - u  # Abstände in DEFAULT_STATIONS: ab Oberkante einer einzeiligen Namenszeile
    return tuple(int(round(v)) for v in (cx + dx1 * u, top + dy1 * u, cx + dx2 * u, top + dy2 * u))


DIGIT_KINDS = ("relics", "inventory")  # Anzahlen liest die eigene Ziffernerkennung (schnell, ohne OCR-Ausschnitte)
RELIC_HINT = re.compile(r"elikt|lith|meso|neo|axi|requi|eterna", re.I)


def needs_name(t):
    """Relikt-Kachel, deren Name nur bruchstückhaft gelesen wurde."""
    return bool(RELIC_HINT.search(t)) and not relic_id(t)


def name_box(c, u, g=None):
    """Namensfeld einer Relikt-Kachel (bis zu zwei Zeilen über der Unterkante), an Spalte/Zeile ausgerichtet."""
    cx, bottom = c["x"] + c["w"] / 2, c["y"] + c["h"]
    if g:
        cols, rows = g
        if cols:
            near = min(cols, key=lambda m: abs(m - cx))
            cx = near if abs(near - cx) <= 3 * u else cx
        if rows:
            near = min(rows, key=lambda m: abs(m - bottom))
            bottom = near if abs(near - bottom) <= 1.8 * u else bottom
    return tuple(int(round(v)) for v in (cx - 5.6 * u, bottom - 2.9 * u, cx + 5.6 * u, bottom + 0.4 * u))


def drop_badge_counts(words, u):
    """Von der OCR gelesene Anzahlen entfernen (die liest bei Relikten die Ziffernerkennung), aber Ziffern,
    die zum Namen gehören ("Lith-Relikt: Cl" "4" = C14), stehen lassen."""
    words = [dict(w) for w in words]
    names = [w for w in words if kind_of(w["t"]) != "count"]
    out = []
    for w in sorted(words, key=lambda w: w["x"]):
        if kind_of(w["t"]) != "count":
            out.append(w)
            continue
        cy = w["y"] + w["h"] / 2
        n = next((n for n in names if abs(n["y"] + n["h"] / 2 - cy) < 0.5 * u
                  and -0.3 * u <= w["x"] - (n["x"] + n["w"]) <= 1.2 * u), None)
        if n:  # an den Namen hängen, sonst hält die Auswertung "11" (Neo I1) für eine Anzahl
            n["t"] = f'{n["t"]}{"" if n["t"][-1:].isalnum() and len(w["t"]) == 1 else " "}{w["t"]}'
            n["w"] = max(n["w"], w["x"] + w["w"] - n["x"])
    return out
