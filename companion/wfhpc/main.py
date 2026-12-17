"""Hauptprogramm: Fenster mit der Web-App (zweiter Bildschirm) + Symbol im Infobereich.

Startet über WarframeHelperPC.pyw bzw. die gebaute WarframeHelperPC.exe.
Liest nur Daten aus dem Netz (Profil, Marktpreise, GitHub) – nichts im Spiel.
"""
from __future__ import annotations

import datetime as dt
import json
import os
import sys
import threading
import traceback
import webbrowser
from urllib.parse import urlparse

from . import __version__, config, status, updater
from .bridge import Bridge, http

TITLE = "WarframeHelper"
BG = "#070b12"  # Hintergrund der Web-App, damit beim Laden nichts aufblitzt
RELEASE_API = "https://api.github.com/repos/{repo}/releases/tags/pc-app"
RELEASE_PAGE = "https://github.com/{repo}/releases/tag/pc-app"


def resource(name: str) -> str:
    base = getattr(sys, "_MEIPASS", os.path.dirname(os.path.abspath(__file__)))
    for p in (os.path.join(base, "wfhpc", name), os.path.join(base, name)):
        if os.path.exists(p):
            return p
    return os.path.join(os.path.dirname(os.path.abspath(__file__)), name)


def log(msg: str):
    try:
        os.makedirs(config.HOME, exist_ok=True)
        with open(os.path.join(config.HOME, "pc-app.log"), "a", encoding="utf-8") as fh:
            fh.write(f"{dt.datetime.now():%Y-%m-%d %H:%M:%S} {msg}\n")
    except OSError:
        pass


def version_tuple(v: str):
    out = []
    for part in str(v).lstrip("v").split("."):
        num = "".join(ch for ch in part if ch.isdigit())
        out.append(int(num) if num else 0)
    return tuple(out)


def allowed_url(url: str | None, app_url: str) -> bool:
    """Die Brücke antwortet nur der eigenen Web-App, nicht fremden Seiten, die im Fenster landen könnten."""
    if not url:
        return False
    u, a = urlparse(url), urlparse(app_url)
    return u.scheme == a.scheme and u.netloc == a.netloc and u.path.startswith(a.path.rstrip("/"))


# --- Windows-Helfer ----------------------------------------------------------------------
def already_running() -> bool:
    """Nur eine Instanz: läuft schon eine, holt sie ihr Fenster nach vorn."""
    if os.name != "nt":
        return False
    import ctypes
    k32, u32 = ctypes.windll.kernel32, ctypes.windll.user32
    k32.CreateMutexW(None, False, "Local\\WarframeHelperPC")
    if k32.GetLastError() != 183:  # ERROR_ALREADY_EXISTS
        return False
    hwnd = u32.FindWindowW(None, TITLE)
    if hwnd:
        u32.ShowWindow(hwnd, 9)  # SW_RESTORE
        u32.SetForegroundWindow(hwnd)
    return True


def wait_for_old_instance(seconds: float = 20):
    """Nach dem Selbst-Update: warten, bis die alte Instanz ihre Sperre freigegeben hat."""
    if os.name != "nt":
        return
    import ctypes
    import time
    k32 = ctypes.windll.kernel32
    end = time.time() + seconds
    while time.time() < end:
        h = k32.OpenMutexW(0x00100000, False, "Local\\WarframeHelperPC")  # SYNCHRONIZE
        if not h:
            return
        k32.CloseHandle(h)
        time.sleep(0.5)


def set_autostart(on: bool):
    if os.name != "nt":
        return
    import winreg
    key = winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Run", 0, winreg.KEY_SET_VALUE)
    try:
        if on:
            if getattr(sys, "frozen", False):
                cmd = f'"{sys.executable}" --minimized'
            else:
                pyw = os.path.join(os.path.dirname(sys.executable), "pythonw.exe")
                cmd = f'"{pyw if os.path.exists(pyw) else sys.executable}" "{os.path.abspath(sys.argv[0])}" --minimized'
            winreg.SetValueEx(key, "WarframeHelperPC", 0, winreg.REG_SZ, cmd)
        else:
            try:
                winreg.DeleteValue(key, "WarframeHelperPC")
            except FileNotFoundError:
                pass
    finally:
        winreg.CloseKey(key)


def pick_geometry(cfg: dict, screens) -> dict:
    """Letzte Position, sonst der zweite Bildschirm (der ohne Taskleisten-Ursprung 0/0), sonst Hauptbildschirm."""
    w = cfg.get("window")
    if isinstance(w, dict) and all(k in w for k in ("x", "y", "width", "height")):
        for s in screens:  # nur wenn der Bildschirm noch da ist
            if s.x <= w["x"] + 50 < s.x + s.width and s.y <= w["y"] + 50 < s.y + s.height:
                return {**w, "maximized": bool(w.get("maximized"))}
    others = [s for s in screens if (s.x, s.y) != (0, 0)]
    s = others[0] if others else (screens[0] if screens else None)
    if s is None:
        return {"x": None, "y": None, "width": 1280, "height": 900, "maximized": False}
    return {"x": s.x + 40, "y": s.y + 40, "width": max(800, s.width - 80), "height": max(600, s.height - 120), "maximized": bool(others)}


# --- Schnittstellen für die Fenster (nur öffentliche Methoden sind in JavaScript sichtbar) --
class AppApi:
    def __init__(self, app: "App"):
        self._app = app

    def _ok(self) -> bool:
        win = self._app._window
        return bool(win) and allowed_url(win.get_current_url(), self._app._cfg["appUrl"])

    def get_profile(self, fresh=False):
        if not self._ok():
            return {"ok": False, "error": "Nicht erlaubt"}
        return self._app._bridge.get_profile(bool(fresh))

    def save_data(self, file, content):
        if not self._ok():
            return {"ok": False, "error": "Nicht erlaubt"}
        return self._app._bridge.save_data(str(file), content)

    def data_get(self, file):
        if not self._ok():
            return {"ok": False, "error": "Nicht erlaubt"}
        return self._app._bridge.data_get(str(file))

    def data_put(self, file, text, sha=None):
        if not self._ok():
            return {"ok": False, "error": "Nicht erlaubt"}
        return self._app._bridge.data_put(str(file), text, sha)

    def market_prices(self, slugs):
        if not self._ok():
            return {"ok": False, "error": "Nicht erlaubt"}
        return self._app._bridge.market_prices(slugs)

    # PC-Zentrale (Seite #/pc der Web-App) ----------------------------------------------
    def pc_status(self):
        if not self._ok():
            return {"ok": False, "error": "Nicht erlaubt"}
        return status.build_status(self._app)

    def pc_set(self, key, value):
        if not self._ok():
            return {"ok": False, "error": "Nicht erlaubt"}
        return status.set_option(self._app, str(key), value)

    def pc_action(self, name):
        if not self._ok():
            return {"ok": False, "error": "Nicht erlaubt"}
        try:
            return status.run_action(self._app, str(name))
        except Exception as e:
            log(f"PC-Aktion {name}: {e}")
            return {"ok": False, "error": str(e)}


    # Windows-Hinweis aus der Web-App (Live für dich, ab 0.6.2) ----------------------------
    def pc_notify(self, title, body):
        if not self._ok():
            return {"ok": False, "error": "Nicht erlaubt"}
        self._app._notify(str(body)[:250], str(title)[:60])
        return {"ok": True}

    # Prüfliste nach der Inventur ---------------------------------------------------------
    def pc_review(self):
        if not self._ok():
            return {"ok": False, "error": "Nicht erlaubt"}
        inv = self._app._inventur
        return {"ok": True, "review": inv.review() if inv else None}

    def pc_review_save(self, accepted):
        if not self._ok():
            return {"ok": False, "error": "Nicht erlaubt"}
        inv = self._app._inventur
        if not inv:
            return {"ok": False, "error": "Inventur nicht verfügbar"}
        try:
            ok, msg = inv.review_save(accepted)
            return {"ok": ok, "message": msg, "error": None if ok else msg}
        except Exception as e:
            log(f"Prüfliste speichern: {e}")
            return {"ok": False, "error": str(e)}

    def pc_review_discard(self):
        if not self._ok():
            return {"ok": False, "error": "Nicht erlaubt"}
        if self._app._inventur:
            self._app._inventur.review_discard()
        return {"ok": True}


class SettingsApi:
    def __init__(self, app: "App"):
        self._app = app

    def get_settings(self):
        c = self._app._cfg
        return {"playerId": c["playerId"], "githubToken": c["githubToken"], "repo": c["repo"],
                "autostart": c["autostart"], "closeToTray": c["closeToTray"], "version": __version__,
                **{k: bool(c.get(k, True)) for k in status.OPTIONS},
                "tokenFromInventur": bool(c["githubToken"]) and c["githubToken"] == config.inventur_token() and not self._app._token_saved}

    def save_settings(self, values):
        clean, err = config.validate(values or {})
        if err:
            return {"ok": False, "error": err}
        c = self._app._cfg
        if clean["playerId"] != c["playerId"] or clean["repo"] != c["repo"]:
            c["lastHash"] = ""  # beim nächsten Abruf neu sichern
        c.update(clean)
        for k in status.OPTIONS:  # Einblendungen: gleich wirksam, ohne Neustart
            if k in (values or {}):
                status.set_option(self._app, k, values[k])
        self._app._token_saved = True
        self._app._save()
        if self._app._inventur:
            try:
                self._app._inventur.sync_token(c["githubToken"], c["repo"])
            except Exception as e:
                log(f"Inventur-Token: {e}")
        try:
            set_autostart(c["autostart"])
        except OSError as e:
            log(f"Autostart: {e}")
        return {"ok": True}

    def test(self):
        r = self._app._bridge.get_profile(True)
        if not r.get("ok"):
            return r
        res = (r["data"].get("Results") or [{}])[0]
        items = len(((res.get("LoadOutInventory") or {}).get("XPInfo")) or [])
        name = "".join(ch for ch in str(res.get("DisplayName", "?")) if not 0xE000 <= ord(ch) <= 0xF8FF)
        self._app._reload_main()
        return {"ok": True, "message": f"OK: {name}, MR {res.get('PlayerLevel')}, {items} Items mit Erfahrung.\nHandy-Stand: {(r.get('sync') or {}).get('message', '-')}"}

    def close_settings(self):
        self._app._close_settings()


# --- Programm ----------------------------------------------------------------------------
class App:
    def __init__(self, minimized: bool = False, smoke: str | None = None):
        self._smoke = smoke
        self._cfg = config.load()
        self._token_saved = False
        self._bridge = Bridge(self._cfg, lambda c: self._save())
        self._window = None
        self._settings_win = None
        self._icon = None
        self._quitting = False
        self._minimized = minimized
        self._geom = None
        self._update = None
        self._update_url = self._update_state = None
        self._update_busy = False
        self._inventur = None
        self._game = None
        with open(resource("shim.js"), encoding="utf-8") as fh:
            self._shim = fh.read().replace("__VERSION__", __version__)

    def _save(self):
        try:
            config.save(self._cfg)
        except OSError as e:
            log(f"Speichern der Einstellungen: {e}")

    # Fenster -------------------------------------------------------------------------
    def run(self):
        import webview
        try:
            screens = list(webview.screens)
        except Exception as e:
            log(f"Bildschirme: {e}")
            screens = []
        geom = pick_geometry(self._cfg, screens)
        self._geom = dict(geom)
        win = webview.create_window(
            TITLE, self._cfg["appUrl"], js_api=AppApi(self),
            x=geom["x"], y=geom["y"], width=geom["width"], height=geom["height"],
            maximized=geom["maximized"], hidden=self._minimized, min_size=(480, 400),
            background_color=BG, text_select=True, zoomable=True,
        )
        self._window = win
        win.events.loaded += self._on_loaded
        win.events.closing += self._on_closing
        win.events.moved += self._on_moved
        win.events.resized += self._on_resized
        win.events.maximized += lambda: self._geom.update(maximized=True)
        win.events.restored += lambda: self._geom.update(maximized=False)
        os.makedirs(os.path.join(config.HOME, "webview"), exist_ok=True)
        # WebView2 zeichnet nach Ruhezustand/Monitorwechsel manchmal nur noch die Hintergrundfarbe
        # (GPU-Prozess weg). Ohne GPU-Beschleunigung ist die Seite robuster; sie braucht keine 3D-Leistung.
        if os.name == "nt":
            os.environ.setdefault("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", "--disable-gpu --disable-gpu-compositing")
        webview.start(
            self._after_start, private_mode=False,
            storage_path=os.path.join(config.HOME, "webview"),
            user_agent=None if os.name != "nt" else self._user_agent(),
            icon=resource("icon.ico") if os.path.exists(resource("icon.ico")) else None,
        )

    @staticmethod
    def _user_agent() -> str:
        # Normale Edge-Kennung + Zusatz, an dem die Web-App das PC-Programm erkennt.
        return ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
                f"Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0 WarframeHelperPC/{__version__}")

    def _watchdog(self):
        """Tom 13.12.: Fenster blieb dunkelblau, Brücke fehlte ("Main window failed to start").
        Lädt die Seite nicht binnen 25 s fertig, neu laden (bis zu 3-mal)."""
        import time
        for attempt in range(3):
            time.sleep(25)
            if getattr(self, "_loaded", False):
                break
            log(f"Seite nach 25 s nicht geladen, lade neu (Versuch {attempt + 1})")
            self._reload_main()
        # Tom 14.12.: Fenster wieder dunkelblau, obwohl geladen (nach Ruhezustand / über Nacht).
        # Dauerhaft prüfen: Zeitsprung (PC schlief) oder leere/hängende Seite -> neu laden.
        last, last_reload = time.time(), 0.0
        while True:
            time.sleep(20)
            now = time.time()
            reason = None
            if now - last > 90:
                reason = f"Ruhezustand erkannt ({int(now - last)} s Pause)"
            elif getattr(self, "_loaded", False):
                n = self._probe_page()
                if n is None:
                    reason = "Seite antwortet nicht"
                elif n < 20:
                    reason = "Seite ist leer"
            last = now
            if reason and now - last_reload > 120:
                log(f"{reason}, lade neu")
                last_reload = now
                self._reload_main()

    def _probe_page(self):
        """Textlänge der Seite (None = keine Antwort binnen 8 s)."""
        out = []

        def run():
            try:
                out.append(int(self._window.evaluate_js("document.body ? document.body.innerText.length : 0") or 0))
            except Exception:
                pass
        t = threading.Thread(target=run, daemon=True)
        t.start()
        t.join(8)
        return out[0] if out else None

    def _after_start(self):
        threading.Thread(target=self._watchdog, daemon=True).start()
        self._start_game()
        self._start_inventur()
        threading.Thread(target=self._tray, daemon=True).start()
        if not self._cfg["playerId"]:
            self._open_settings()
        threading.Thread(target=self._check_update, daemon=True).start()

    def _start_inventur(self):
        if os.name != "nt":
            return
        try:
            from .inventur import Inventur
            self._inventur = Inventur(self._notify, log, on_review=self._open_review)
            self._inventur.sync_token(self._cfg["githubToken"], self._cfg["repo"])
            hint = self._inventur.start_hook(extra=self._on_key)
            if hint:
                threading.Timer(4, lambda: self._notify(hint)).start()
        except Exception:
            self._inventur = None
            log("Inventur nicht verfügbar: " + traceback.format_exc())

    def _start_game(self):
        """EE.log mitlesen + Overlays (nur Windows)."""
        if os.name != "nt" or self._smoke:
            return
        try:
            from .inventur import _ensure_path
            _ensure_path()
            from .game import Game
            self._game = Game(self, log)
            self._game.start()
        except Exception:
            self._game = None
            log("Overlays nicht verfügbar: " + traceback.format_exc())

    def _on_key(self, vk, shift):
        if vk == 0x79 and self._game:  # F10: Relikt-Belohnungen jetzt lesen
            threading.Thread(target=self._game.relic_rewards, kwargs={"manual": True}, daemon=True).start()

    def _toggle_overlays(self):
        self._cfg["overlays"] = not self._cfg.get("overlays", True)
        self._save()
        if self._game:
            self._game.set_enabled(self._cfg["overlays"])

    def _toggle_bar(self):
        self._toggle_cfg("overlayBar")

    def _toggle_cfg(self, key):
        self._cfg[key] = not self._cfg.get(key, True)
        self._save()

    def _on_loaded(self):
        self._loaded = True
        try:
            if allowed_url(self._window.get_current_url(), self._cfg["appUrl"]):
                self._window.evaluate_js(self._shim)
        except Exception as e:
            log(f"Brücke einfügen: {e}")
        if self._smoke:
            threading.Thread(target=self._smoke_check, daemon=True).start()

    def _smoke_check(self):
        """Nur für den Build-Test: Fenster offen, Seite geladen, Brücke da? Dann beenden."""
        import time
        time.sleep(4)
        try:
            bridge = self._window.evaluate_js("document.documentElement.dataset.wfhBridge || ''")
            title = self._window.evaluate_js("document.title")
            res = f"ok bridge={bridge} title={title} settings={'ja' if self._settings_win else 'nein'} tray={'ja' if self._icon else 'nein'}"
        except Exception:
            res = "FEHLER " + traceback.format_exc()
        with open(self._smoke, "w", encoding="utf-8") as fh:
            fh.write(res)
        self._quit()

    def _on_moved(self, x, y):
        self._geom.update(x=x, y=y)

    def _on_resized(self, width, height):
        self._geom.update(width=width, height=height)

    def _remember_geometry(self):
        if self._geom and self._geom.get("x") is not None:
            self._cfg["window"] = self._geom
            self._save()

    def _on_closing(self):
        self._remember_geometry()
        if self._cfg.get("closeToTray") and not self._quitting:
            self._window.hide()
            self._notify("Läuft im Infobereich weiter. Rechtsklick auf das Symbol zum Beenden.")
            return False
        self._quitting = True
        if self._icon:
            self._icon.stop()
        return True

    def _show(self):
        if self._window:
            self._window.show()
            self._window.restore()
            if not getattr(self, "_loaded", False):
                # Beim Autostart versteckt erzeugt: WebView2 lädt manchmal erst, wenn das Fenster sichtbar ist
                threading.Timer(1.0, self._reload_main).start()

    def _open_pc(self):
        """Fenster zeigen und die PC-Zentrale aufschlagen."""
        self._show()
        if self._window:
            try:
                self._window.evaluate_js("location.hash = '#/pc'")
            except Exception as e:
                log(f"PC-Zentrale: {e}")

    def _open_review(self):
        """Nach der Inventur: Fenster zeigen und die Prüfliste aufschlagen."""
        self._show()
        if self._window:
            try:
                self._window.evaluate_js("location.hash = '#/pc/pruefen'")
            except Exception as e:
                log(f"Prüfliste: {e}")

    def _reload_main(self):
        self._loaded = False
        if self._window:
            try:
                self._window.load_url(self._cfg["appUrl"])
            except Exception as e:
                log(f"Neu laden: {e}")

    def _open_settings(self):
        import webview
        if self._settings_win:
            self._settings_win.show()
            return
        with open(resource("settings.html"), encoding="utf-8") as fh:
            html = fh.read()
        self._settings_win = webview.create_window(
            "WarframeHelper – Einstellungen", html=html, js_api=SettingsApi(self),
            width=620, height=760, min_size=(480, 520), resizable=True, background_color=BG, on_top=True)
        self._settings_win.events.closed += lambda: setattr(self, "_settings_win", None)

    def _close_settings(self):
        if self._settings_win:
            self._settings_win.destroy()

    def _quit(self):
        self._quitting = True
        if self._inventur:
            self._inventur.stop()
        if self._game:
            self._game.stop()
        self._remember_geometry()
        if self._icon:
            self._icon.stop()
        for w in (self._settings_win, self._window):
            try:
                if w:
                    w.destroy()
            except Exception:
                pass

    # Infobereich ---------------------------------------------------------------------
    def _notify(self, msg: str, title: str = "WarframeHelper"):
        log(f"[Hinweis] {msg}")
        try:
            if self._icon:
                self._icon.notify(msg, title)
        except Exception:
            pass

    def _tray(self):
        try:
            import pystray
            from PIL import Image
            img = Image.open(resource("icon.png"))
            inv = self._inventur
            inv_menu = pystray.Menu(
                pystray.MenuItem("Inventur starten (F9)", lambda: inv.start()),
                pystray.MenuItem("Nur aktuelle Ansicht lesen (Umschalt+F9)", lambda: inv.start(only_current=True)),
                pystray.MenuItem("Letzten Bericht öffnen", lambda: inv.open_report()),
                pystray.MenuItem("Klickpunkte einrichten (nur bei anderer Auflösung)", lambda: inv.calibrate()),
            ) if inv else None
            items = [
                pystray.MenuItem("Öffnen", lambda: self._show(), default=True),
                pystray.MenuItem("PC-Zentrale (Mission, Bilanz, Schalter)", lambda: self._open_pc()),
                pystray.MenuItem("Neu laden", lambda: self._reload_main()),
                *([pystray.MenuItem("Inventur", inv_menu)] if inv_menu else []),
                pystray.MenuItem("Einblendungen im Spiel", pystray.Menu(
                    pystray.MenuItem("Einblendungen an", lambda: self._toggle_overlays(),
                                     checked=lambda item: self._cfg.get("overlays", True)),
                    pystray.MenuItem("Missionsleiste oben", lambda: self._toggle_bar(),
                                     checked=lambda item: self._cfg.get("overlayBar", True)),
                    pystray.MenuItem("Relikte/Belohnungen automatisch eintragen", lambda: self._toggle_cfg("autoTrack"),
                                     checked=lambda item: self._cfg.get("autoTrack", True)),
                    pystray.MenuItem("Sitzungsbilanz zeigen", lambda: self._game and self._game.show_summary()),
                    pystray.MenuItem("Relikt-Belohnungen jetzt lesen (F10)",
                                     lambda: self._on_key(0x79, False)),
                    pystray.MenuItem("Gespeicherte Belohnungs-Bilder öffnen",
                                     lambda: os.startfile(os.path.join(config.HOME, "belohnungen")) if os.path.isdir(os.path.join(config.HOME, "belohnungen")) else None),
                )),
                pystray.MenuItem("Einstellungen", lambda: self._open_settings()),
                pystray.MenuItem(lambda item: "Update installieren und neu starten" if getattr(self, "_update_url", None) else "Update herunterladen",
                                 lambda: self.install_update(), visible=lambda item: bool(self._update)),
                pystray.Menu.SEPARATOR,
                pystray.MenuItem(f"Version {__version__}", None, enabled=False),
                pystray.MenuItem("Beenden", lambda: self._quit()),
            ]
            self._icon = pystray.Icon("WarframeHelperPC", img, TITLE, pystray.Menu(*items))
            self._icon.run()
        except Exception:
            log("Infobereich: " + traceback.format_exc())

    def install_update(self):
        """Neue exe laden und nach dem Beenden austauschen (updater.py). Ohne Selbst-Update: Download-Seite öffnen."""
        if not getattr(self, "_update_url", None):
            webbrowser.open(RELEASE_PAGE.format(repo=self._cfg["repo"]))
            return {"ok": True, "browser": True}
        if getattr(self, "_update_busy", False):
            return {"ok": True}
        self._update_busy = True
        threading.Thread(target=self._do_update, daemon=True).start()
        return {"ok": True}

    def _do_update(self):
        exe = sys.executable
        new = updater.new_path(exe)
        try:
            def prog(done, total):
                self._update_state = f"lädt {done * 100 // total} %" if total else f"lädt {done // 1_000_000} MB"
            self._update_state = "lädt …"
            updater.download(self._update_url, new, prog)
            self._update_state = "startet neu …"
            log(f"Update {self._update}: geladen, starte neu")
            updater.launch_swap(exe, new)
            self._quit()
        except Exception as e:
            log(f"Update fehlgeschlagen: {e}")
            self._update_state = "fehlgeschlagen, bitte von Hand laden"
            self._update_url = None  # nächster Klick öffnet die Download-Seite
            self._notify("Update fehlgeschlagen. Rechtsklick → „Update herunterladen“.")
        finally:
            self._update_busy = False

    def _check_update(self):
        try:
            status, text = http(RELEASE_API.format(repo=self._cfg["repo"]), headers={"Accept": "application/vnd.github+json"}, timeout=15)
            if status != 200:
                return
            rel = json.loads(text)
            latest = (rel.get("name") or "").rsplit(" ", 1)[-1]
            if version_tuple(latest) > version_tuple(__version__):
                self._update = latest
                self._update_url = updater.asset_url(rel) if updater.can_self_update() else None
                if self._icon:
                    self._icon.update_menu()
                how = "„Update installieren“" if self._update_url else "„Update herunterladen“"
                self._notify(f"Version {latest} ist da. Rechtsklick auf das Symbol → {how}.")
        except Exception as e:
            log(f"Update-Prüfung: {e}")


def selftest(path: str):
    """Für den Build: prüft, ob alles Nötige in der exe steckt (Fenster-Bibliothek, Symbole, Brücke)."""
    lines = []
    try:
        import webview
        import pystray  # noqa: F401
        from webview.platforms import winforms  # noqa: F401  (WebView2 über .NET)
        for name in ("shim.js", "settings.html", "icon.png", "icon.ico"):
            if not os.path.exists(resource(name)):
                raise FileNotFoundError(name)
        from .inventur import _ensure_path
        _ensure_path()
        import wfinventur.app, wfinventur.ocr, wfinventur.winapi  # noqa: F401,E401
        import tkinter, mss  # noqa: F401,E401  (Overlays, Bildschirmaufnahme)
        from . import game, eelog, overlay  # noqa: F401
        r = tkinter.Tk()  # Overlay-Fenster muss sich anlegen lassen
        r.attributes("-transparentcolor", overlay.KEY)
        r.destroy()
        lines.append(f"ok {__version__} webview {getattr(webview, '__version__', '?')}")
    except Exception:
        lines.append("FEHLER " + traceback.format_exc())
    with open(path, "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines))


def main():
    if "--selftest" in sys.argv:
        return selftest(sys.argv[sys.argv.index("--selftest") + 1])
    smoke = sys.argv[sys.argv.index("--smoketest") + 1] if "--smoketest" in sys.argv else None
    if smoke:
        t = threading.Timer(90, lambda: (open(smoke, "a").write("\nTIMEOUT"), os._exit(3)))
        t.daemon = True  # soll das Beenden nicht aufhalten
        t.start()
    else:
        if "--updated" in sys.argv:
            wait_for_old_instance()
            updater.cleanup()
        if already_running():
            return
    if os.name == "nt":
        try:
            import ctypes
            ctypes.windll.shcore.SetProcessDpiAwareness(2)  # wie die Inventur: echte Pixel für Bildschirmaufnahmen
        except Exception:
            pass
    try:
        App(minimized="--minimized" in sys.argv, smoke=smoke).run()
    except Exception:
        log("Absturz: " + traceback.format_exc())
        raise
