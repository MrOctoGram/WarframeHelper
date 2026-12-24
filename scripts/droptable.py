"""Offizielle Drop-Tabelle von Digital Extremes (warframe.com/droptables), aufbereitet von WFCD/warframe-drop-data.

Warum nicht ExportRewards aus warframe-public-export-plus? Die Belohnungstabellen dort hinken nach Prime-Updates
wochenlang hinterher (Dezember 2026: 20.12. veröffentlicht, aber noch mit den Relikten von vor Kullervo Prime).
Die Drop-Tabelle ist die offizielle Angabe von DE und gilt darum hier für alle Missions- und Relikt-Belohnungen.
"""
import datetime
import json
import re
import urllib.request

URL = "https://raw.githubusercontent.com/WFCD/warframe-drop-data/main/data/"
PLANET_ALIAS = {"Eris Mortem": "Eris"}  # so heißt Eris nur in der Drop-Tabelle


def fetch():
    get = lambda f: json.load(urllib.request.urlopen(URL + f, timeout=300))
    data = get("all.json")
    data["modified"] = get("info.json").get("modified")
    if len(data.get("missionRewards") or {}) < 15:
        raise SystemExit("Drop-Tabelle unvollständig, Abbruch (alte Daten bleiben erhalten).")
    return data


def place_key(planet, node):
    """Gleicher Schlüssel für 'Venus Proxima'/'Bifrost Echo' (Export) und 'Venus'/'Bifrost Echo' (Drop-Tabelle)."""
    planet = PLANET_ALIAS.get(planet, planet)
    if planet.endswith(" Proxima") and planet != "Veil Proxima":
        planet = planet[: -len(" Proxima")]
    return f"{planet}/{node}".casefold()


def merge(rewards):
    """Mehrfach gelistete gleiche Belohnungen zusammenzählen: [(Name, Chance %)], beste zuerst."""
    out = {}
    for r in rewards:
        out[r["itemName"]] = out.get(r["itemName"], 0) + (r.get("chance") or 0)
    return sorted(((n, round(c, 2)) for n, c in out.items()), key=lambda x: -x[1])


def missions(data):
    """[{planet, node, mode, sub, rots}] ohne Events; sub = '', 'Caches' oder 'Extra'; rots = [(Buchstabe|None, [(Name, Chance)])]."""
    out = []
    for planet, nodes in data["missionRewards"].items():
        for node, e in nodes.items():
            if e.get("isEvent"):
                continue
            m = re.match(r"^(.*?)(?: \((Caches|Extra)\))?$", node)
            rw = e["rewards"]
            rots = [(k, merge(v)) for k, v in sorted(rw.items())] if isinstance(rw, dict) else [(None, merge(rw))]
            out.append({"planet": PLANET_ALIAS.get(planet, planet), "node": m[1], "mode": e.get("gameMode") or "", "sub": m[2] or "",
                        "rots": rots, "key": place_key(planet, m[1])})
    return out


def split_count(name):
    """'2X Forma Blueprint' -> (2, 'Forma Blueprint'), '300 Endo' -> (300, 'Endo')."""
    m = re.match(r"^([\d,.]+)X? (.+)$", name)
    if not m or re.match(r"^[\d,.]+ Credits", name):
        return 1, name
    return int(re.sub(r"[,.]", "", m[1])), m[2]


def stamp(data):
    """Stand der Drop-Tabelle als '2026-12-17' (laut WFCD zuletzt geändert)."""
    ms = data.get("modified")
    return datetime.datetime.fromtimestamp(ms / 1000, datetime.timezone.utc).date().isoformat() if ms else ""
