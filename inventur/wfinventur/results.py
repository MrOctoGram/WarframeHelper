"""Erkannte Karten zu Beständen zusammenzählen und in die Dateien auf Branch data einarbeiten."""
from __future__ import annotations

import datetime as _dt
from collections import defaultdict

from .parse import collected_count
from .pips import rank_from_pips

# Welche Station welchen Teil des Bestands vollständig abdeckt. Nur diese Teile werden ersetzt.
COVERS = {
    "relics": {"relics"},
    "inventory": {"have", "bp", "res", "mods", "relics_fallback", "arcanes", "items", "other"},
    "mods": {"mods"},
    "arcanes": {"arcanes"},
}
# Schutz vor halben Läufen: ein Abschnitt wird nur ersetzt, wenn mindestens dieser Anteil
# des bisherigen Umfangs wieder gefunden wurde.
MIN_RATIO = 0.4


def now_iso():
    return _dt.datetime.now(_dt.timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _mode_count(counts):
    """Häufigste gelesene Anzahl (bei Gleichstand die größere); nichts gelesen = 1 (Karte ohne Plakette)."""
    vals = [c for c in counts if c is not None]
    if not vals:
        return None
    best = max(set(vals), key=lambda v: (vals.count(v), v))
    return best


def evaluate(stations, lex):
    """stations: [{id, kind, done, pages:[...]}] -> (inventory, entries, unmatched).

    Jede Kachel steht in der Liste genau einmal, taucht aber auf mehreren gescrollten Seiten auf.
    Darum wird nicht aufsummiert, sondern je Kachel (Name, bei Relikten + Verfeinerung, bei Mods + Rang)
    einmal gezählt; als Anzahl gilt der am häufigsten gelesene Wert."""
    from .runner import page_cards
    entries, unmatched = [], []
    for st in stations:
        pages = st.get("pages") or []
        limit = None
        if st.get("kind") == "relics" and pages:
            first = pages[0] if isinstance(pages[0], dict) else {"words": pages[0]}
            limit = collected_count(first.get("words") or [])
        tiles, order, seen_unmatched = {}, [], set()
        for page in page_cards(pages, st):
            for c in page:
                hits = lex.match_or_split(c["t"])
                if not hits:
                    k = c["t"].strip().lower()
                    if k not in seen_unmatched:
                        seen_unmatched.add(k)
                        unmatched.append({"station": st["id"], "text": c["t"], "count": c.get("count"), "rank": c.get("rank"), "refine": c.get("refine")})
                    continue
                for h in hits:
                    rank = c.get("rank")
                    if rank is None and h["cat"] == "mod" and c.get("pips"):
                        rank = rank_from_pips(c["pips"], lex.mod_max.get(h["key"]))
                    if h["cat"] == "relic":
                        ident = (h["key"], c.get("refine") or "Intakt")
                    elif h["cat"] in ("mod", "arcane"):
                        ident = (h["key"], rank)
                    else:
                        ident = (h["key"], h["cat"])  # Teil und seine Blaupause haben denselben Schlüssel
                    t = tiles.get(ident)
                    if t is None:
                        t = tiles[ident] = {"station": st["id"], "kind": st["kind"], "text": c["t"], "cat": h["cat"], "key": h["key"],
                                            "de": h["de"], "en": h["en"], "score": h["score"], "counts": [], "rank": rank,
                                            "refine": c.get("refine"), "pips": c.get("pips"), "seen": 0}
                        order.append(ident)
                    t["seen"] += 1
                    t["score"] = max(t["score"], h["score"])
                    if len(hits) == 1:
                        t["counts"].append(c.get("count"))
        # Mods/Arkana: Beobachtungen ohne erkannten Rang dem häufigsten erkannten Rang desselben Namens zuschlagen
        for ident in list(order):
            if len(ident) == 2 and ident[1] is None and tiles[ident]["cat"] in ("mod", "arcane"):
                ranked = [i for i in order if i[0] == ident[0] and i[1] is not None and i in tiles]
                if ranked:
                    tgt = max(ranked, key=lambda i: tiles[i]["seen"])
                    tiles[tgt]["counts"] += tiles[ident]["counts"]
                    tiles[tgt]["seen"] += tiles[ident]["seen"]
                    del tiles[ident]
        idents = [i for i in order if i in tiles]
        # Relikte: nicht besessene (Auge statt Anzahl) entfernt schon der Scan. Die Zahl "GESAMMELT" dient nur
        # noch als Notbremse, falls die Auge-Erkennung ausfällt: falsch gelesene Namen dürfen echte Relikte am
        # Ende der Liste (Requiem) nicht verdrängen.
        if limit and len(idents) > limit + 25:
            idents = idents[:limit + 25]
        for ident in idents:
            t = tiles[ident]
            t["count"] = _mode_count(t.pop("counts"))
            entries.append(t)
    inv = {
        "relics": defaultdict(int), "relicsRefined": defaultdict(lambda: defaultdict(int)), "relics_fallback": defaultdict(int),
        "have": defaultdict(int), "bp": defaultdict(int), "res": defaultdict(int),
        "mods": defaultdict(int), "modRanks": defaultdict(lambda: defaultdict(int)),
        "arcanes": {}, "items": defaultdict(int), "other": {},
    }
    # Mods: Station "mods" hat Vorrang vor der Inventar-Ansicht, falls beide liefen
    mod_from = "mods" if any(e["kind"] == "mods" and e["cat"] == "mod" for e in entries) else "inventory"
    relic_from = "relics" if any(e["kind"] == "relics" and e["cat"] == "relic" for e in entries) else "inventory"
    for e in entries:
        n = e["count"] if e["count"] is not None else 1
        cat, key = e["cat"], e["key"]
        if cat == "relic":
            if e["kind"] == relic_from:
                inv["relics"][key] += n
                inv["relicsRefined"][key][e["refine"] or "Intakt"] += n
        elif cat in ("part", "mainbp"):
            inv["have"][key] += n
        elif cat == "partbp":
            inv["bp"][key] += n
        elif cat == "res":
            inv["res"][key] += n
        elif cat == "mod":
            if e["kind"] == mod_from or e["kind"] not in ("mods", "inventory"):
                inv["mods"][key] += n
                inv["modRanks"][key]["?" if e["rank"] is None else str(e["rank"])] += n
        elif cat == "arcane":
            a = inv["arcanes"].setdefault(key, {"en": e["en"], "de": e["de"], "count": 0, "ranks": defaultdict(int)})
            a["count"] += n
            a["ranks"]["?" if e["rank"] is None else str(e["rank"])] += n
        elif cat == "item":
            inv["items"][key] += n
        else:
            o = inv["other"].setdefault(key, {"en": e["en"], "de": e["de"], "count": 0})
            o["count"] += n
    return _plain(inv), entries, unmatched


def _plain(x):
    if isinstance(x, dict):
        return {k: _plain(v) for k, v in x.items()}
    return x


def covered(stations):
    out = set()
    for st in stations:
        if st.get("done"):
            out |= COVERS.get(st["kind"], set())
    return out


KEEP_RATIO = 0.75  # so viel vom alten Bestand muss wiedergefunden werden (kaputter Lauf 11.12.: 67 %, normaler: 80-85 %)


def _ok(new, old):
    old = old or {}
    if not new or len(new) < MIN_RATIO * len(old):
        return False
    if len(old) >= 20 and len(set(old) & set(new)) < KEEP_RATIO * len(old):
        return False
    return True


def _sane(new, old):
    """Ausreißer-Zahlen (Häkchen als "1" gelesen: 1 -> 11/111) durch den alten Wert ersetzen."""
    out = dict(new)
    for k, v in new.items():
        o = (old or {}).get(k)
        if isinstance(o, int) and isinstance(v, int) and v > 5 * o + 10:
            out[k] = o
    return out


def apply(parts, relics, inv, stations, lex, force=False):
    """Neue Stände in owned-parts.json / owned-relics.json einarbeiten. Liefert (parts, relics, notes).
    force=True: Sicherung aus (für die Prüfliste, dort entscheidet der Mensch)."""
    cov = covered(stations)
    notes = []
    parts = dict(parts or {})
    relics = dict(relics or {})
    ts = now_iso()
    for sec in ("have", "bp", "res", "mods"):
        if sec not in cov:
            continue
        new, old = inv[sec], parts.get(sec) or {}
        new = _sane(new, old) if sec in ("have", "bp") else new
        cmp = old
        if sec == "have":
            # Früher als Teil gezählte Blaupausen ("Frost: Chassis Blaupause") sind jetzt richtig unter bp
            cmp = {k: v for k, v in old.items() if k not in inv.get("bp", {})}
        if force or _ok(new, cmp):
            parts[sec] = dict(sorted(new.items()))
            notes.append(f"{sec}: {len(new)} Einträge (vorher {len(old)})")
        else:
            kept = len(set(cmp) & set(new))
            notes.append(f"{sec}: NICHT ersetzt, {len(new)} gefunden, nur {kept} von {len(cmp)} bisherigen wiedererkannt")
    if "mods" in cov and (force or _ok(inv["mods"], parts.get("mods") or {})):
        parts["modRanks"] = inv["modRanks"]
        mx = {k: 1 for k, r in inv["modRanks"].items() if lex.mod_max.get(k) and str(lex.mod_max[k]) in r}
        # Ohne erkannte Ränge alte Max-Markierungen behalten, solange die Mod noch da ist
        for k in (parts.get("modsMax") or {}):
            if k in inv["mods"] and set(inv["modRanks"].get(k, {})) <= {"?"}:
                mx[k] = 1
        parts["modsMax"] = dict(sorted(mx.items()))
    if "arcanes" in cov and inv["arcanes"]:
        parts["arcanes"] = {k: v["count"] for k, v in sorted(inv["arcanes"].items())}
    parts["inventurAt"] = ts
    parts["updatedAt"] = ts
    parts["inventurBy"] = "pc-scan"
    src = inv["relics"] if "relics" in cov else None
    if src is not None:
        old = relics.get("counts") or {}
        src = _sane(src, old)
        if force or _ok(src, old):
            relics = {k: v for k, v in relics.items() if k not in ("tmp",)}
            relics["counts"] = dict(sorted(src.items(), key=lambda kv: (-kv[1], kv[0])))
            relics["refined"] = inv["relicsRefined"]
            relics["updatedAt"] = ts
            notes.append(f"relics: {len(src)} Sorten, {sum(src.values())} Stück (vorher {len(old)} Sorten)")
        else:
            notes.append(f"relics: NICHT ersetzt, {len(src)} Sorten gefunden, nur {len(set(old) & set(src))} von {len(old)} bisherigen wiedererkannt")
    return parts, relics, notes


def summary(inv):
    return {
        "Relikte": f"{len(inv['relics'])} Sorten / {sum(inv['relics'].values())} Stück",
        "Teile": len(inv["have"]), "Teile-Blaupausen": len(inv["bp"]), "Ressourcen": len(inv["res"]),
        "Mods": f"{len(inv['mods'])} Sorten / {sum(inv['mods'].values())} Stück", "Arcanes": len(inv["arcanes"]),
        "Items": len(inv["items"]), "Sonstiges": len(inv["other"]),
    }
