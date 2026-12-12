"""Erkannten Kartentext einem bekannten Spielnamen zuordnen (data/inventory-names.json)."""
from __future__ import annotations

import re

from .parse import RELIC_RE, norm, relic_code, relic_era

try:
    from rapidfuzz import fuzz, process
except ImportError:  # pragma: no cover - Fallback ohne rapidfuzz
    fuzz = process = None
    import difflib

# Bei gleichem Namen in mehreren Kategorien gewinnt die vordere.
CAT_ORDER = ["relic", "partbp", "part", "mainbp", "mod", "arcane", "res", "item", "other"]


class Lexicon:
    def __init__(self, names, mods=None):
        """names: Liste [de, cat, key, en]; mods: Liste aus mods.json (für Maximalrang)."""
        self.by_norm: dict[str, list] = {}
        for de, cat, key, en in names:
            self.by_norm.setdefault(norm(de), []).append({"de": de, "cat": cat, "key": key, "en": en})
            # Englische Namen auch erkennen (falls das Spiel auf Englisch läuft)
            if en and cat != "res":
                self.by_norm.setdefault(norm(en), []).append({"de": de, "cat": cat, "key": key, "en": en})
        for v in self.by_norm.values():
            v.sort(key=lambda e: CAT_ORDER.index(e["cat"]) if e["cat"] in CAT_ORDER else 99)
        # Relikte nur exakt über das Muster erkennen, nie unscharf (sonst wird aus "Meso-Relikt: ?" A1)
        self.keys = [k for k, v in self.by_norm.items() if any(e["cat"] != "relic" for e in v)]
        # Teile nach Endung ("chassis blaupause", "systeme") gruppiert: für unscharfe Suche nur unter Gleichen
        self.by_tail: dict[str, list] = {}
        for k in self.keys:
            if ":" in k:
                self.by_tail.setdefault(k.split(":", 1)[1].strip(), []).append(k)
        self.mod_max = {m["id"]: m.get("max", 0) for m in (mods or [])}
        self.relic_names = {e["key"].lower(): e["key"] for v in self.by_norm.values() for e in v if e["cat"] == "relic"}

    def relic(self, text):
        m = RELIC_RE.search(text)
        if not m:
            return None
        era = relic_era(m.group(1))
        code = relic_code(m.group(1), m.group(2))
        key = self.relic_names.get(f"{era} {code}".lower())
        score = 100
        if not key:
            score = 80  # mit Zeichen-Korrektur erkannt: im Bericht als unsicher markiert
            # OCR-Verwechsler bei Relikt-Codes: O/0, I/1, S/5, B/8
            fixed = code[:1] + code[1:].translate(str.maketrans("OILSB", "01158"))
            key = self.relic_names.get(f"{era} {fixed}".lower())
        if not key and era != "Requiem":
            fixed = code[:1] + code[1:].translate(str.maketrans("OILSB", "01158"))
            if re.fullmatch(r"[A-Z]\d{1,2}", fixed):
                # Relikt, das unsere Daten noch nicht kennen (neu im Spiel): Muster ist eindeutig, nicht raten
                key, score = f"{era} {fixed}", 70
        if not key and era == "Requiem" and re.fullmatch(r"[A-Za-zÄÖÜäöü]{3,}", m.group(2)):
            key, score = f"Requiem {m.group(2).capitalize()}", 90  # neue Requiem-Relikte (z. B. Eterna)
        if key:
            era_, code_ = key.split(" ", 1)
            return {"de": f"{era_}-Relikt: {code_}", "cat": "relic", "key": key, "en": f"{key} Relic", "score": score}
        return None

    def match(self, text, cutoff: float = 87):
        q = norm(text)
        if len(q) < 3:
            return None
        r = self.relic(text)
        if r:
            return r
        if re.search(r"(lith|meso|neo|axi|requiem)\s*-?\s*rel", q):
            return None
        if q in self.by_norm and self.by_norm[q][0]["cat"] != "relic":
            return dict(self.by_norm[q][0], score=100)
        # Abgeschnittene Namen ("Rhino Prime Neuroptik Bl...")
        if q.endswith("...") or text.rstrip().endswith("…"):
            pre = q.rstrip(". ").strip()
            if len(pre) >= 8:
                hits = {k for k in self.keys if k.startswith(pre)}
                found = {self.by_norm[k][0]["key"] for k in hits}
                if len(found) == 1:
                    k = sorted(hits, key=len)[0]
                    return dict(self.by_norm[k][0], score=95)
            q = pre
        if process:
            best = process.extractOne(q, self.keys, scorer=fuzz.ratio, score_cutoff=cutoff)
            if best and self._core_ok(q, best[0]):
                return dict(self.by_norm[best[0]][0], score=round(best[1], 1))
            t = self.tail_match(q)
            if t:
                return t
        else:  # pragma: no cover
            best = difflib.get_close_matches(q, self.keys, n=1, cutoff=cutoff / 100)
            if best:
                return dict(self.by_norm[best[0]][0], score=90)
        return None

    @staticmethod
    def _core_ok(q, k):
        """Gleiche Endung ("blaupause") macht kurze, verstümmelte Namen künstlich ähnlich ("azi- im Blaupause"
        ist nicht Azima). Ohne die gemeinsame Endung muss der Rest auch noch gut passen."""
        a, b = q.split(), k.split()
        n = 0
        while n < min(len(a), len(b)) - 1 and a[-1 - n] == b[-1 - n]:
            n += 1
        if not n:
            return True
        # Lücken im Wort ("rhi e", "k ku") sind typische Aussetzer der Texterkennung und dürfen bleiben
        return fuzz.ratio(" ".join(a[:-n]), " ".join(b[:-n])) >= 75 or len(a) - n > len(b) - n

    def tail_match(self, q):
        """Bauteil mit verstümmeltem Besitzer ("tita iap me: chassis" = Titania Prime: Chassis): Endung exakt,
        Vorderteil unscharf, nur unter Teilen mit derselben Endung. Muss eindeutig vorn liegen."""
        if not process:
            return None
        words = q.replace(":", " ").split()
        for n in (2, 1):
            if len(words) <= n:
                continue
            tail = " ".join(words[-n:])
            cands = self.by_tail.get(tail)
            if not cands:
                continue
            head = re.sub(r"[^a-zäöüß]", "", " ".join(words[:-n]))
            if len(head) < 4:
                return None
            heads = {re.sub(r"[^a-zäöüß]", "", c.split(":", 1)[0]): c for c in cands}
            # Das goldene "Prime" auf dem Bild liest die Texterkennung oft als "rime", "P me", "Pri e"
            toks = words[:-n]
            pk = next((i for i, w in enumerate(toks) if i and re.search(r"^(p[a-zäöüß']{0,4}|rime|rme|me|e)$", w)), None)
            prime = pk is not None or bool(re.search(r"prime|rime|pri", " ".join(toks)))
            heads = {h: c for h, c in heads.items() if h.endswith("prime") == prime} or heads
            res = process.extract(head, list(heads), scorer=fuzz.ratio, limit=2)
            if res and res[0][1] >= 70 and (len(res) < 2 or res[0][1] - res[1][1] >= 6):
                return dict(self.by_norm[heads[res[0][0]]][0], score=min(85, round(res[0][1], 1)))
            if prime:
                # Nur den Namen vor dem verstümmelten "Prime" vergleichen ("Val ür Pt me" -> Valkyr)
                base = re.sub(r"[^a-zäöüß]", "", "".join(toks[:pk if pk is not None else len(toks)]))
                base = re.sub(r"(p|pt|pf|pi|pr|pri)$", "", base)
                bases = {h[:-5]: c for h, c in heads.items() if h.endswith("prime")}
                if len(base) >= 3 and bases:
                    res = process.extract(base, list(bases), scorer=fuzz.ratio, limit=2)
                    if res and res[0][1] >= 60 and (len(res) < 2 or res[0][1] - res[1][1] >= 10):
                        return dict(self.by_norm[bases[res[0][0]]][0], score=70)
            return None
        return None

    def match_trim(self, text):
        """Wie match, aber kurze Störwörter vorn/hinten (aus Bildern erkannt) dürfen wegfallen."""
        m = self.match(text)
        if m and (m["score"] >= 95 or m["cat"] == "relic"):
            return m  # Relikt-Codes nie durch Abschneiden "verbessern" ("Pl O" ist P10, nicht P1)
        words = text.split()
        best = m
        for a in range(0, min(3, len(words) - 1) + 1):
            for b in range(0, min(2, len(words) - a - 1) + 1):
                if a == b == 0:
                    continue
                cut = words[:a] + (words[len(words) - b:] if b else [])
                if any(len(w) > 4 for w in cut):
                    continue
                r = self.match(" ".join(words[a: len(words) - b]))
                if r and (best is None or r["score"] > best["score"]):
                    best = r
        return best

    def match_or_split(self, text):
        """Wie match; klappt das nicht, prüfen, ob zwei nebeneinanderliegende Karten verschmolzen sind."""
        m = self.match_trim(text)
        if m:
            return [m]
        words = text.split()
        if 2 <= len(words) <= 12:
            best = None
            for i in range(1, len(words)):
                a, b = self.match(" ".join(words[:i]), 90), self.match(" ".join(words[i:]), 90)
                if a and b:
                    s = a["score"] + b["score"]
                    if best is None or s > best[0]:
                        best = (s, [a, b])
            if best:
                return best[1]
        return []
