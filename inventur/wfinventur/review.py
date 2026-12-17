"""Prüfliste vor dem Speichern: Was die Inventur ändern würde, zum Abhaken.

Die Texterkennung wird nie fehlerfrei. Darum wird nichts mehr still gespeichert: build() vergleicht das
Ergebnis mit dem gespeicherten Stand und liefert je Abschnitt die Änderungen (neu, weg, anders).
Unsichere Treffer und verdächtige Lücken sind vorab nicht angehakt. finalize() übernimmt nur, was der
Mensch bestätigt hat.
"""
from __future__ import annotations

import copy

from .results import _ok, apply, covered, now_iso

SECTIONS = (("relics", "Relikte"), ("have", "Teile"), ("bp", "Blaupausen"), ("res", "Ressourcen"), ("mods", "Mods"))
UNSURE_SCORE = 90
CATS = {"relics": ("relic",), "have": ("part", "mainbp"), "bp": ("partbp",), "res": ("res",), "mods": ("mod",)}


def _section(parts, relics, sec):
    if sec == "relics":
        return dict((relics or {}).get("counts") or {})
    d = dict((parts or {}).get(sec) or {})
    if sec == "mods":
        # Die App speichert Mods als {Rang: Anzahl}; verglichen wird die Gesamtzahl,
        # die Ränge kommen danach frisch aus modRanks.
        d = {k: (sum(v.values()) if isinstance(v, dict) else v) for k, v in d.items()}
    return d


def _names(entries, lex):
    """Name und beste Trefferqualität je (Kategorie, Schlüssel): Teil und Blaupause teilen sich den Schlüssel."""
    names, score = {}, {}
    for e in entries or []:
        k = (e["cat"], e["key"])
        names.setdefault(k, e.get("de") or e["key"])
        score[k] = max(score.get(k, 0), e.get("score") or 0)
    return names, score


def _label(sec, key, names, lex):
    for c in CATS[sec]:
        if (c, key) in names:
            return names[(c, key)]
    for v in getattr(lex, "by_norm", {}).values():  # alter Eintrag, den die Inventur nicht gesehen hat
        for e in v:
            if e["key"] == key and e["cat"] in CATS[sec]:
                names[(CATS[sec][0], key)] = e["de"]
                return e["de"]
    names[(CATS[sec][0], key)] = key.rsplit("/", 1)[-1]
    return names[(CATS[sec][0], key)]


def _score(sec, key, score):
    return max([score.get((c, key), 0) for c in CATS[sec]])


def build(parts_old, relics_old, inv, entries, stations, lex):
    """Prüfliste: {"at", "sections": [{"id", "label", "ok", "items": [...]}]}. ok=False: auffällig viel fehlt."""
    new_parts, new_relics, _ = apply(copy.deepcopy(parts_old or {}), copy.deepcopy(relics_old or {}), inv, stations, lex, force=True)
    cov = covered(stations)
    names, score = _names(entries, lex)
    out = []
    for sec, label in SECTIONS:
        if sec not in cov:
            continue
        old, new = _section(parts_old, relics_old, sec), _section(new_parts, new_relics, sec)
        cmp = {k: v for k, v in old.items() if not (sec == "have" and k in inv.get("bp", {}))}
        ok = _ok(new, cmp)
        items = []
        for k in sorted(set(old) | set(new), key=lambda k: _label(sec, k, names, lex).lower()):
            o, n = old.get(k), new.get(k)
            if o == n:
                continue
            kind = "neu" if o is None else "weg" if n is None else "anders"
            sc = _score(sec, k, score)
            unsure = bool(sc) and sc < UNSURE_SCORE
            if kind == "anders" and isinstance(o, int) and isinstance(n, int) and (n > 5 * o + 10 or (n == 1 and o > 2)):
                unsure = True  # Häkchen als Ziffer gelesen bzw. Anzahl nicht gelesen (ohne Zahl gilt 1)
            checked = ok if kind == "weg" else not unsure
            items.append({"id": f"{sec}|{k}", "key": k, "name": _label(sec, k, names, lex), "old": o, "new": n,
                          "kind": kind, "unsure": unsure, "checked": checked})
        out.append({"id": sec, "label": label, "ok": ok, "total": len(new), "items": items})
    return {"at": now_iso(), "sections": out}


def finalize(parts_cur, relics_cur, inv, stations, lex, review, accepted):
    """Gespeicherten Stand + bestätigte Änderungen. Alles andere (Mod-Ränge, Arkana, Zeitstempel) wie bisher."""
    accepted = set(accepted or [])
    new_parts, new_relics, _ = apply(copy.deepcopy(parts_cur or {}), copy.deepcopy(relics_cur or {}), inv, stations, lex, force=True)
    parts = dict(new_parts)
    relics = dict(new_relics)
    changed = {}
    for s in review.get("sections") or []:
        sec = s["id"]
        cur = _section(parts_cur, relics_cur, sec)
        n_ok = 0
        for it in s["items"]:
            if it["id"] not in accepted:
                continue
            n_ok += 1
            if it["new"] is None:
                cur.pop(it["key"], None)
            else:
                cur[it["key"]] = it["new"]
        changed[sec] = n_ok
        if sec == "relics":
            relics["counts"] = dict(sorted(cur.items(), key=lambda kv: (-kv[1], kv[0])))
        else:
            parts[sec] = dict(sorted(cur.items()))
    if "relics" in changed and not changed["relics"]:
        relics = dict(relics_cur or {})  # nichts bestätigt: Relikt-Datei bleibt, wie sie ist
    return parts, relics, changed
