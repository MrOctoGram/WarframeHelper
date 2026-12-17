"""Selbst-Update (ab 0.6.1): neue exe vom Release "pc-app" laden, nach dem Beenden austauschen, neu starten.

Ablauf:
1. Neue Version laden nach  <Ordner>\\WarframeHelperPC.new.exe  (Prüfung: Größe, "MZ"-Kopf).
2. Kleines Hilfsskript (cmd) wartet, bis beide Prozesse der laufenden exe beendet sind
   (PyInstaller-onefile startet zwei), ersetzt die exe und startet sie mit --updated.
3. Das Programm beendet sich.
Klappt etwas nicht, bleibt die alte exe unverändert und es gibt den Download-Link als Rückfall.
"""
from __future__ import annotations

import os
import subprocess
import sys
import tempfile
import urllib.request

ASSET = "WarframeHelperPC.exe"
MIN_SIZE = 5_000_000


def can_self_update() -> bool:
    return os.name == "nt" and bool(getattr(sys, "frozen", False)) and sys.executable.lower().endswith(".exe")


def asset_url(release: dict) -> str | None:
    for a in release.get("assets") or []:
        if a.get("name") == ASSET and a.get("browser_download_url", "").startswith("https://github.com/"):
            return a["browser_download_url"]
    return None


def new_path(exe: str) -> str:
    return exe[:-4] + ".new.exe"


def download(url: str, dest: str, progress=lambda done, total: None, opener=urllib.request.urlopen) -> str:
    part = dest + ".part"
    req = urllib.request.Request(url, headers={"User-Agent": "WarframeHelperPC-Updater"})
    with opener(req, timeout=60) as res, open(part, "wb") as fh:
        total = int(res.headers.get("Content-Length") or 0)
        done = 0
        while True:
            chunk = res.read(256 * 1024)
            if not chunk:
                break
            fh.write(chunk)
            done += len(chunk)
            progress(done, total)
    with open(part, "rb") as fh:
        head = fh.read(2)
    size = os.path.getsize(part)
    if head != b"MZ" or size < MIN_SIZE or (total and size != total):
        os.remove(part)
        raise ValueError(f"Download unvollständig oder keine exe ({size} Bytes)")
    os.replace(part, dest)
    return dest


def swap_script(exe: str, new: str, pids: list[int]) -> str:
    """cmd-Skript: warten bis die Prozesse weg sind (max. ~60 s), exe ersetzen (30 Versuche), neu starten, sich selbst löschen.
    Bewusst ohne Klammer-Blöcke: dort würde %n% schon vor dem Hochzählen ausgewertet."""
    waits = "".join(
        f"set c=0\n:w{i}\n"
        f'tasklist /FI "PID eq {pid}" /NH | find "{pid}" >nul || goto d{i}\n'
        f"set /a c+=1\nif %c% geq 60 goto d{i}\nping -n 2 127.0.0.1 >nul\ngoto w{i}\n:d{i}\n"
        for i, pid in enumerate(pids))
    return (f"@echo off\n{waits}set n=0\n:mv\n"
            f'move /Y "{new}" "{exe}" >nul 2>&1\n'
            "if not errorlevel 1 goto go\nset /a n+=1\nif %n% geq 30 goto go\nping -n 2 127.0.0.1 >nul\ngoto mv\n:go\n"
            f'start "" "{exe}" --updated\n'
            'del "%~f0"\n')


def launch_swap(exe: str, new: str) -> None:
    # onefile: der Elternprozess ist der PyInstaller-Starter derselben exe und hält sie offen
    pids = sorted({os.getpid(), os.getppid()} if hasattr(sys, "_MEIPASS") else {os.getpid()})
    path = os.path.join(tempfile.gettempdir(), "WarframeHelperPC-update.cmd")
    with open(path, "w", encoding="mbcs" if os.name == "nt" else "utf-8") as fh:
        fh.write(swap_script(exe, new, pids))
    flags = 0x08000000 | 0x00000008  # CREATE_NO_WINDOW | DETACHED_PROCESS
    subprocess.Popen(["cmd", "/c", path], creationflags=flags, close_fds=True)


def cleanup(exe: str | None = None) -> None:
    """Reste eines abgebrochenen Updates entfernen."""
    exe = exe or sys.executable
    for p in (new_path(exe) + ".part",):
        try:
            os.remove(p)
        except OSError:
            pass
