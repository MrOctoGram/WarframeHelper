"""Einstellungen in %APPDATA%\\WarframeHelper\\config.json (nie im Repo)."""
from __future__ import annotations

import json
import os
import re

APP = "WarframeHelper"
HOME = os.path.join(os.environ.get("APPDATA") or os.path.expanduser("~"), APP)
CFG_PATH = os.path.join(HOME, "config.json")
INVENTUR_CFG = os.path.join(os.environ.get("APPDATA") or os.path.expanduser("~"), "WarframeInventur", "config.json")

DEFAULTS = {
    "playerId": "",
    "repo": "MrOctoGram/WarframeHelper",
    "branch": "data",
    "githubToken": "",
    "appUrl": "https://mroctogram.github.io/WarframeHelper/",
    "lastHash": "",
    "lastSync": "",
    "window": None,        # {"x","y","width","height","maximized"}
    "autostart": False,
    "closeToTray": True,
    "overlays": True,      # Einblendungen über dem Spiel
    "overlayBar": True,    # Missionsleiste oben
    "autoTrack": True,     # Relikt-Belohnungen aus EE.log automatisch in den Bestand übernehmen
}

PLAYER_ID_RE = re.compile(r"^[0-9a-f]{24}$")
REPO_RE = re.compile(r"^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$")


def load(path: str = CFG_PATH) -> dict:
    cfg = dict(DEFAULTS)
    try:
        with open(path, encoding="utf-8") as fh:
            data = json.load(fh)
        if isinstance(data, dict):
            cfg.update({k: v for k, v in data.items() if k in DEFAULTS})
    except (OSError, ValueError):
        pass
    if not cfg["githubToken"]:
        cfg["githubToken"] = inventur_token()
    return cfg


def save(cfg: dict, path: str = CFG_PATH) -> None:
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump({k: cfg.get(k, v) for k, v in DEFAULTS.items()}, fh, ensure_ascii=False, indent=2)
    os.replace(tmp, path)


def inventur_token(path: str = INVENTUR_CFG) -> str:
    """Wer das Inventur-Programm schon eingerichtet hat, muss den Token nicht noch einmal eingeben."""
    try:
        with open(path, encoding="utf-8") as fh:
            return str(json.load(fh).get("token") or "").strip()
    except (OSError, ValueError, AttributeError):
        return ""


def validate(values: dict) -> tuple[dict, str | None]:
    """Prüft Eingaben aus dem Einstellungsfenster. Gibt (bereinigte Werte, Fehlertext) zurück."""
    out = {}
    pid = str(values.get("playerId", "")).strip().lower()
    if pid and not PLAYER_ID_RE.match(pid):
        return {}, "Die Account-ID muss 24 Zeichen lang sein (0-9, a-f)."
    out["playerId"] = pid
    repo = str(values.get("repo", "")).strip() or DEFAULTS["repo"]
    if not REPO_RE.match(repo):
        return {}, "Repo bitte als Besitzer/Name angeben, z. B. MrOctoGram/WarframeHelper."
    out["repo"] = repo
    out["githubToken"] = str(values.get("githubToken", "")).strip()
    out["autostart"] = bool(values.get("autostart", False))
    out["closeToTray"] = bool(values.get("closeToTray", True))
    return out, None
