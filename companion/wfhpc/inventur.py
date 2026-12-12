"""Inventur per F9 im PC-Programm: nutzt das Paket wfinventur (Ordner inventur/) unverändert.

Das PC-Programm übernimmt Infobereich und Tastatur-Hook; die Inventur selbst (Menüs öffnen, scrollen,
Texterkennung, Hochladen) läuft genau wie im eigenständigen Inventur-Programm.
"""
from __future__ import annotations

import os
import sys


def _ensure_path():
    # Im Quellcode liegt das Paket neben companion/, in der exe ist es eingebaut.
    here = os.path.dirname(os.path.abspath(__file__))
    src = os.path.normpath(os.path.join(here, "..", "..", "inventur"))
    if os.path.isdir(src) and src not in sys.path:
        sys.path.insert(0, src)


class Inventur:
    """Hülle um wfinventur.app.App. notify(msg, title) zeigt Hinweise über das PC-Programm."""

    def __init__(self, notify, log, on_review=None):
        _ensure_path()
        from wfinventur import app as inv_app
        self._mod = inv_app
        self._log = log
        self.app = inv_app.App()
        self.app.icon = _Notifier(notify)
        self.app.on_review = on_review  # Prüfliste vor dem Speichern (Seite #/pc/pruefen)
        self._hook = None
        self.blocked = False

    @property
    def version(self) -> str:
        from wfinventur import __version__
        return __version__

    def start_hook(self, extra=None) -> str | None:
        """Startet F9/Esc. Gibt einen Hinweistext zurück, wenn das alte Inventur-Programm noch läuft."""
        import ctypes
        from wfinventur.winapi import KeyHook
        k32 = ctypes.windll.kernel32
        # Derselbe Name wie im eigenständigen Programm: läuft es schon, darf F9 nicht doppelt reagieren;
        # starten wir zuerst, verweigert das alte Programm den Start.
        self._mutex = k32.CreateMutexW(None, False, "WarframeInventurMutex")
        hint = None
        if k32.GetLastError() == 183:
            self.blocked = True
            hint = ("Das alte Inventur-Programm läuft noch. Bitte dort unten rechts Rechtsklick → Beenden. "
                    "Die Inventur steckt jetzt hier drin (F9).")

        def on_key(vk, shift):
            # F10 gehört dem Overlay, solange keine Inventur läuft (in der Inventur heißt F10 "Abbrechen")
            if extra and not self.busy():
                extra(vk, shift)
            if not self.blocked:
                self.app.on_key(vk, shift)

        self._hook = KeyHook(on_key)
        self._hook.start()
        return hint

    def stop(self):
        if self._hook:
            self._hook.stop()

    # Menüpunkte ------------------------------------------------------------------------
    def start(self, only_current=False):
        if self.blocked:
            return
        self.app.start(only_current=only_current, from_tray=True)

    def calibrate(self):
        if not self.blocked:
            self.app.calibrate()

    def open_report(self):
        path = self.app.last_report
        os.startfile(path if path and os.path.exists(path) else self._mod.HOME)

    # Prüfliste ------------------------------------------------------------------------
    def review(self):
        return self.app.review_info()

    def review_save(self, accepted):
        return self.app.confirm_review(list(accepted or []))

    def review_discard(self):
        self.app.discard_review()

    def busy(self) -> bool:
        return bool(self.app.mode)

    def sync_token(self, token: str, repo: str):
        """Token aus den PC-Einstellungen auch für die Inventur hinterlegen (eigene config.json)."""
        if not token:
            return
        cfg = self._mod.load_cfg()
        if cfg.get("token") != token or cfg.get("repo") != repo:
            cfg["token"], cfg["repo"] = token, repo
            self._mod.save_cfg(cfg)


class _Notifier:
    """wfinventur ruft self.icon.notify(msg, title) auf – das leiten wir an das PC-Programm weiter."""

    def __init__(self, notify):
        self._notify = notify

    def notify(self, msg, title="Warframe-Inventur"):
        self._notify(msg, title)
