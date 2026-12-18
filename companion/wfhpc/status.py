"""Zustand des PC-Programms für die Seite „PC-Zentrale“ in der Web-App.

Die Web-App fragt alle paar Sekunden pc_status() ab und zeigt damit live, was das Programm gerade weiß:
läuft Warframe, wird die EE.log gelesen, welche Mission läuft, was hat diese Sitzung gebracht.
Schalter und Knöpfe auf der Seite gehen über pc_set() / pc_action().
"""
from __future__ import annotations

import json
import os
import time

from . import __version__, config

# Schalter, die die Seite umlegen darf (alle bool, Standard an)
OPTIONS = ("overlays", "overlayBar", "autoTrack")

_game_cache = {"at": 0.0, "running": False}


def _warframe_running() -> bool:
    """Läuft Warframe? (Fenster suchen, höchstens alle 3 s.)"""
    now = time.time()
    if now - _game_cache["at"] < 3:
        return _game_cache["running"]
    running = False
    if os.name == "nt":
        try:
            from wfinventur import winapi
            running = bool(winapi.find_warframe())
        except Exception:
            running = False
    _game_cache.update(at=now, running=running)
    return running


def _plain(x):
    """Nur JSON-fähige Werte an die Seite geben."""
    return json.loads(json.dumps(x, default=str, ensure_ascii=False))


def session_info(rounds: list) -> dict:
    """Sitzungsbilanz für die Seite: Summen + Zeilen (wie die Einblendung)."""
    from .game import summary_lines
    rounds = list(rounds or [])
    if not rounds:
        return {"count": 0, "need": 0, "plat": 0, "ducats": 0, "relics": "", "rows": []}
    _head, used, rows = summary_lines(rounds)
    return {
        "count": len(rounds),
        "need": sum(1 for r in rounds if r.get("need")),
        "plat": sum(r.get("plat") or 0 for r in rounds),
        "ducats": sum(r.get("ducats") or 0 for r in rounds),
        "relics": used,
        "rows": [{"name": n, "plat": p, "need": nd} for n, p, nd in rows[:30]],
    }


def mission_info(snap: dict | None) -> dict | None:
    """Aktuelle Mission (oder None im Orbiter) samt der Zeilen der Missionsleiste."""
    from .game import bar_lines
    if not snap or not snap.get("in_mission") or not snap.get("mission"):
        return None
    m = snap["mission"]
    lines = bar_lines(snap) or ("", "")
    return _plain({
        "name": m.get("name"), "node": m.get("node"), "tier": m.get("tier"), "type": m.get("type"), "typeId": m.get("type_id"),
        "faction": m.get("faction"), "factionId": m.get("faction_id"), "levels": m.get("levels"), "elapsed": m.get("elapsed"), "paused": bool(m.get("paused_now")),
        "wave": m.get("wave") or 0, "relicRuns": m.get("relic_runs") or 0,
        "head": lines[0], "detail": lines[1],
    })


def _review_head(inv):
    """Offene Prüfliste kurz: Zeitpunkt und Anzahl Änderungen (die Liste selbst holt pc_review)."""
    try:
        rv = inv.review() if inv else None
    except Exception:
        rv = None
    if not rv:
        return None
    return {"at": rv.get("at"), "changes": sum(len(s["items"]) for s in rv.get("sections") or [])}


def build_status(app) -> dict:
    cfg = app._cfg
    game = getattr(app, "_game", None)
    watcher = getattr(game, "watcher", None) if game else None
    inv = getattr(app, "_inventur", None)
    snap = None
    if watcher:
        try:
            snap = watcher.state.snapshot()
        except Exception:
            snap = None
    try:
        inv_busy = bool(inv and inv.busy())
    except Exception:
        inv_busy = False
    log_path = getattr(watcher, "path", None)
    return {
        "ok": True,
        "version": __version__,
        "update": getattr(app, "_update", None),
        "updateSelf": bool(getattr(app, "_update_url", None)),
        "updateState": getattr(app, "_update_state", None),
        "windows": os.name == "nt",
        "game": {
            "available": bool(game),
            "running": _warframe_running(),
            "log": bool(watcher and watcher.ok),
            "logFound": bool(log_path and os.path.exists(log_path)),
            "inMission": bool(snap and snap.get("in_mission")),
            "relicScreen": bool(snap and snap.get("relic_screen")),
            "chosenRelic": _plain((snap or {}).get("chosen_relic")),
        },
        "mission": mission_info(snap),
        "lastRewards": _plain({"at": getattr(game, "last_rewards_at", 0), "items": [{"n": i.get("n"), "name": i.get("name"), "need": (i.get("prio") or 9) <= 1, "unk": bool(i.get("unk"))} for i in (getattr(game, "last_rewards", None) or [])]}) if game else None,
        "session": session_info(getattr(game, "session", []) if game else []),
        "options": {k: bool(cfg.get(k, True)) for k in OPTIONS},
        "inventur": {"available": bool(inv), "busy": inv_busy, "blocked": bool(inv and getattr(inv, "blocked", False)),
                     "review": _review_head(inv)},
        "setup": {
            "playerId": bool(cfg.get("playerId")),
            "token": bool(cfg.get("githubToken")),
            "lastSync": cfg.get("lastSync") or "",
            "autostart": bool(cfg.get("autostart")),
            "closeToTray": bool(cfg.get("closeToTray", True)),
        },
    }


def set_option(app, key, value) -> dict:
    if key not in OPTIONS:
        return {"ok": False, "error": "Unbekannte Einstellung"}
    app._cfg[key] = bool(value)
    app._save()
    if key == "overlays" and getattr(app, "_game", None):
        app._game.set_enabled(app._cfg["overlays"])
    if getattr(app, "_icon", None):
        try:
            app._icon.update_menu()
        except Exception:
            pass
    return {"ok": True, "options": {k: bool(app._cfg.get(k, True)) for k in OPTIONS}}


def open_folder(path: str) -> dict:
    if not os.path.exists(path):
        return {"ok": False, "error": "Noch nicht vorhanden"}
    try:
        os.startfile(path)  # type: ignore[attr-defined]  (nur Windows)
        return {"ok": True}
    except Exception as e:
        return {"ok": False, "error": str(e)}


def run_action(app, name: str) -> dict:
    """Knöpfe der PC-Zentrale. Nichts davon klickt oder tippt im Spiel."""
    game = getattr(app, "_game", None)
    if name == "settings":
        app._open_settings()
    elif name == "summary":  # Sitzungsbilanz als Einblendung im Spiel
        if not game:
            return {"ok": False, "error": "Einblendungen sind nicht aktiv"}
        game.show_summary()
    elif name == "report":
        if not app._inventur:
            return {"ok": False, "error": "Inventur nicht verfügbar"}
        app._inventur.open_report()
    elif name == "shots":
        return open_folder(os.path.join(config.HOME, "belohnungen"))
    elif name == "logfile":
        return open_folder(os.path.join(config.HOME, "pc-app.log"))
    elif name == "folder":
        return open_folder(config.HOME)
    elif name == "update":
        return app.install_update()
    else:
        return {"ok": False, "error": "Unbekannte Aktion"}
    return {"ok": True}
