"""Tray-Programm: läuft im Hintergrund, F9 startet die Inventur im geöffneten Warframe.

Tasten (nur echte Tastendrücke zählen, nicht die, die das Programm selbst sendet):
  F9          Inventur starten (Relikte, Inventar, Mods) bzw. bei Nachfrage: weiter
  Umschalt+F9 nur die gerade offene Ansicht lesen (Diagnose, nichts wird ersetzt)
  Esc / F10   abbrechen
  F7          bei Nachfrage: diese Station überspringen
  F8          beim Einrichten: Mausposition übernehmen
"""
from __future__ import annotations

import ctypes
import datetime as dt
import json
import os
import queue
import sys
import threading
import traceback

from . import __version__
from .github import GitHub, fetch_json
from .lexicon import Lexicon
from .results import apply, evaluate, now_iso, summary
from .runner import DEFAULT_STATIONS, Aborted, Runner

APP = "WarframeInventur"
HOME = os.path.join(os.environ.get("APPDATA") or os.path.expanduser("~"), APP)
CFG_PATH = os.path.join(HOME, "config.json")
DEFAULTS = {
    "repo": "MrOctoGram/WarframeHelper",
    "branch": "data",
    "data_url": "https://raw.githubusercontent.com/MrOctoGram/WarframeHelper/main/data/",
    "token": "",
    "upload": True,
    "autostart": True,
    "ocr": "auto",
    "save_screenshots": True,
    "keep_runs": 5,
}
CALIBRATION = [
    ("inventar", "filter_all", "Öffne Ausstattung > Inventar. Zeig mit der Maus auf das Symbol ∞ (Alle) oben links und drück F8."),
    ("inventar", "scroll", "Zeig auf eine LEERE Stelle rechts neben der Inventar-Liste (nicht auf 'Gegenstände verkaufen') und drück F8."),
    ("relikte", "scroll", "Öffne Ausstattung > Void-Relikte. Zeig auf eine leere Stelle rechts neben der Liste und drück F8."),
    ("mods", "filter_all", "Öffne Ausstattung > Mods. Zeig auf das Symbol ∞ (Alle) über der Liste und drück F8."),
    ("mods", "scroll", "Zeig auf eine leere Stelle direkt unter der Mod-Liste (über der Leiste unten) und drück F8."),
]


def load_cfg():
    os.makedirs(HOME, exist_ok=True)
    cfg = dict(DEFAULTS)
    try:
        with open(CFG_PATH, encoding="utf-8") as fh:
            cfg.update(json.load(fh))
    except (OSError, ValueError):
        pass
    return cfg


def save_cfg(cfg):
    os.makedirs(HOME, exist_ok=True)
    tmp = CFG_PATH + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(cfg, fh, ensure_ascii=False, indent=2)
    os.replace(tmp, CFG_PATH)


def ask_token(current=""):
    """Kleines Eingabefenster für den GitHub-Token."""
    import tkinter as tk
    from tkinter import simpledialog
    root = tk.Tk()
    root.withdraw()
    root.attributes("-topmost", True)
    tok = simpledialog.askstring(
        "Warframe-Inventur",
        "GitHub-Token (derselbe wie in der Chrome-Erweiterung, Rechte: Contents lesen+schreiben):",
        initialvalue=current, show="*", parent=root)
    root.destroy()
    return (tok or "").strip()


def set_autostart(on: bool):
    import winreg
    key = winreg.OpenKey(winreg.HKEY_CURRENT_USER, r"Software\Microsoft\Windows\CurrentVersion\Run", 0, winreg.KEY_SET_VALUE)
    try:
        if on:
            if getattr(sys, "frozen", False):
                cmd = f'"{sys.executable}"'
            else:
                pyw = os.path.join(os.path.dirname(sys.executable), "pythonw.exe")
                cmd = f'"{pyw if os.path.exists(pyw) else sys.executable}" "{os.path.abspath(sys.argv[0])}"'
            winreg.SetValueEx(key, APP, 0, winreg.REG_SZ, cmd)
        else:
            try:
                winreg.DeleteValue(key, APP)
            except FileNotFoundError:
                pass
    finally:
        winreg.CloseKey(key)


def tray_image():
    from PIL import Image, ImageDraw
    img = Image.new("RGBA", (64, 64), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse((2, 2, 62, 62), fill=(20, 32, 48, 255), outline=(214, 178, 94, 255), width=4)
    d.polygon([(32, 12), (48, 32), (32, 52), (16, 32)], outline=(80, 220, 220, 255), width=4)
    d.ellipse((27, 27, 37, 37), fill=(214, 178, 94, 255))
    return img


class App:
    def __init__(self):
        self.cfg = load_cfg()
        self.keys = queue.Queue()
        self.abort = threading.Event()
        self.busy = threading.Lock()
        self.mode = None  # "run", "calib"
        self.icon = None
        self.last_report = None
        # Prüfliste: im PC-Programm gesetzt. Dann wird nach dem Scan nichts mehr still gespeichert,
        # sondern on_review() aufgerufen; hochgeladen wird erst mit confirm_review().
        self.on_review = None
        self.pending = None

    # --- Meldungen ---------------------------------------------------------------------
    def log(self, msg):
        line = f"{dt.datetime.now():%H:%M:%S} {msg}"
        try:
            with open(os.path.join(HOME, "inventur.log"), "a", encoding="utf-8") as fh:
                fh.write(line + "\n")
        except OSError:
            pass
        if self._runlog is not None:
            self._runlog.append(line)

    _runlog = None

    def notify(self, msg, title="Warframe-Inventur"):
        self.log(f"[Hinweis] {msg}")
        try:
            self.icon.notify(msg, title)
        except Exception:
            pass

    # --- Tasten -------------------------------------------------------------------------
    def on_key(self, vk, shift):
        from .winapi import VK
        names = {v: k for k, v in VK.items()}
        k = names.get(vk)
        if not k:
            return
        if self.mode:
            if k in ("ESC", "F10"):
                self.abort.set()
            else:
                self.keys.put(k)
            return
        if k == "F9":
            self.start(only_current=shift)

    def start(self, only_current=False, from_tray=False):
        if not self.busy.acquire(blocking=False):
            return
        self.mode = "run"
        threading.Thread(target=self._run, args=(only_current, from_tray), daemon=True).start()

    # --- Inventur -----------------------------------------------------------------------
    def _run(self, only_current, from_tray):
        from .ocr import make_ocr
        from .winapi import WarframeGame, beep
        self.abort.clear()
        while not self.keys.empty():
            self.keys.get_nowait()
        stamp = dt.datetime.now().strftime("%Y-%m-%d_%H-%M-%S")
        run_dir = os.path.join(HOME, "runs", stamp)
        os.makedirs(run_dir, exist_ok=True)
        self._runlog = []
        game = None
        data = None
        try:
            self.cfg = load_cfg()
            cache = os.path.join(HOME, "cache")
            os.makedirs(cache, exist_ok=True)
            names = fetch_json(self.cfg["data_url"] + "inventory-names.json", os.path.join(cache, "inventory-names.json"))
            mods = fetch_json(self.cfg["data_url"] + "mods.json", os.path.join(cache, "mods.json"))
            lex = Lexicon(names["names"], mods["mods"])
            ocr = make_ocr(self.cfg)
            self.log(f"Texterkennung: {ocr.name} ({getattr(ocr, 'lang', '')})")
            game = WarframeGame(ocr, self.abort, self.keys, self.notify,
                                shot_dir=run_dir if self.cfg.get("save_screenshots") else None)
            if from_tray:
                game.focus()
            self.notify("Inventur läuft. Bitte Maus und Tastatur nicht anfassen. Esc bricht ab." if not only_current
                        else "Lese die aktuelle Ansicht …")
            beep("start")
            game.expected = None
            import time
            time.sleep(1.0)
            from .winapi import cursor_pos
            game.expected = cursor_pos()
            data = Runner(game, self.cfg, self.log).run(only_current=only_current)
            game.close()
            inv, entries, unmatched = evaluate(data["stations"], lex)
            meta = {"version": __version__, "at": now_iso(), "ocr": ocr.name, "seconds": data["seconds"],
                    "size": [game.width, game.height], "onlyCurrent": only_current,
                    "stations": [{k: s.get(k) for k in ("id", "kind", "done", "skipped")} | {"pages": len(s.get("pages") or [])}
                                 for s in data["stations"]]}
            raw = {"meta": meta, "stations": [{k: v for k, v in s.items()} for s in data["stations"]]}
            full = {"meta": meta, "summary": summary(inv), "inventory": inv, "entries": entries, "unmatched": unmatched}
            self._write(run_dir, "raw.json", raw)
            self._write(run_dir, "ergebnis.json", full)
            notes = []
            uploaded = False
            if not only_current and self.cfg.get("upload") and self.cfg.get("token") and self.on_review:
                self.prepare_review(run_dir, raw, full, inv, entries, data["stations"], lex)
                self.last_report = self._report(run_dir, meta, inv, unmatched, ["Wartet auf Prüfung im PC-Programm"], False)
                beep("done")
                self.notify("Inventur fertig. Bitte im PC-Programm prüfen, was übernommen werden soll.")
                try:
                    self.on_review()
                except Exception as e:
                    self.log(f"Prüfliste öffnen: {e}")
                return
            if not only_current and self.cfg.get("upload") and self.cfg.get("token"):
                notes = self.upload(raw, full, inv, data["stations"], lex)
                uploaded = True
            elif only_current and self.cfg.get("upload") and self.cfg.get("token"):
                GitHub(self.cfg["token"], self.cfg["repo"], self.cfg["branch"]).update(
                    lambda read: {"inventur-ansicht.json": raw}, f"Inventur: aktuelle Ansicht ({meta['at']})")
                uploaded = True
            self.last_report = self._report(run_dir, meta, inv, unmatched, notes, uploaded)
            s = summary(inv)
            beep("done")
            refused = [n.split(":")[0] for n in notes if "NICHT ersetzt" in n]
            names = {"have": "Teile", "bp": "Blaupausen", "res": "Ressourcen", "mods": "Mods", "relics": "Relikte"}
            warn = (" Nicht übernommen, weil zu viel Bekanntes fehlte: " + ", ".join(names.get(r, r) for r in refused) + ".") if refused else ""
            self.notify(("Fertig und hochgeladen. " if uploaded else "Fertig (nicht hochgeladen). ")
                        + f"Relikte {s['Relikte']}, Teile {s['Teile']}, Ressourcen {s['Ressourcen']}, Mods {s['Mods']}." + warn)
        except Aborted as e:
            beep("error")
            self.notify(f"Abgebrochen{': ' + str(e) if str(e) else ''}. Es wurde nichts hochgeladen.")
        except Exception as e:
            beep("error")
            self.log(traceback.format_exc())
            self.notify(f"Fehler: {e}")
        finally:
            if game:
                game.close()
            try:
                with open(os.path.join(run_dir, "log.txt"), "w", encoding="utf-8") as fh:
                    fh.write("\n".join(self._runlog or []))
            except OSError:
                pass
            self._runlog = None
            self._cleanup_runs()
            self.mode = None
            self.busy.release()

    # --- Prüfliste ---------------------------------------------------------------------
    def prepare_review(self, run_dir, raw, full, inv, entries, stations, lex):
        from . import review
        gh = GitHub(self.cfg["token"], self.cfg["repo"], self.cfg["branch"])
        ref = self.cfg["branch"]
        parts = gh.read_json("owned-parts.json", ref) or {}
        relics = gh.read_json("owned-relics.json", ref) or {}
        rv = review.build(parts, relics, inv, entries, stations, lex)
        rv["summary"] = summary(inv)
        rv["run"] = os.path.basename(run_dir)
        light = [{k: v for k, v in st.items() if k != "pages"} for st in stations]
        self.pending = {"review": rv, "raw": raw, "full": full, "inv": inv, "stations": light, "lex": lex}
        self._write(run_dir, "pruefliste.json", rv)
        return rv

    def review_info(self):
        p = self.pending
        return p["review"] if p else None

    def confirm_review(self, accepted):
        """Bestätigte Änderungen hochladen. Liefert (ok, Meldung)."""
        from . import review
        p = self.pending
        if not p:
            return False, "Keine Inventur zum Prüfen offen"
        gh = GitHub(self.cfg["token"], self.cfg["repo"], self.cfg["branch"])
        box = {}

        def build(read):
            parts, relics, changed = review.finalize(read("owned-parts.json") or {}, read("owned-relics.json") or {},
                                                     p["inv"], p["stations"], p["lex"], p["review"], accepted)
            box["changed"] = changed
            files = {"owned-parts.json": parts, "owned-inventory.json": p["full"], "inventur-raw.json": p["raw"]}
            if changed.get("relics"):
                files["owned-relics.json"] = relics
            return files

        gh.update(build, f"Inventur per PC-Programm, geprüft ({p['full']['meta']['at']})")
        self.pending = None
        n = sum((box.get("changed") or {}).values())
        self.log(f"Prüfliste übernommen: {box.get('changed')}")
        return True, f"{n} Änderungen gespeichert."

    def discard_review(self):
        self.pending = None

    def upload(self, raw, full, inv, stations, lex):
        gh = GitHub(self.cfg["token"], self.cfg["repo"], self.cfg["branch"])
        notes_box = {}

        def build(read):
            parts, relics, notes = apply(read("owned-parts.json") or {}, read("owned-relics.json") or {}, inv, stations, lex)
            notes_box["n"] = notes
            files = {"owned-parts.json": parts, "owned-inventory.json": full, "inventur-raw.json": raw}
            if any(n.startswith("relics: ") and "NICHT" not in n for n in notes):
                files["owned-relics.json"] = relics
            return files

        gh.update(build, f"Inventur per PC-Programm ({full['meta']['at']})")
        for n in notes_box.get("n", []):
            self.log(n)
        return notes_box.get("n", [])

    def _write(self, d, name, obj):
        with open(os.path.join(d, name), "w", encoding="utf-8") as fh:
            json.dump(obj, fh, ensure_ascii=False, separators=(",", ":"))

    def _report(self, run_dir, meta, inv, unmatched, notes, uploaded):
        lines = [f"Warframe-Inventur {meta['at']} ({meta['seconds']} s, {meta['ocr']}, Fenster {meta['size'][0]}x{meta['size'][1]})", ""]
        for st in meta["stations"]:
            lines.append(f"- {st['id']}: {st['pages']} Seiten, " + ("übersprungen" if st.get("skipped") else
                                                                     "bis zum Ende gelesen" if st["done"] else "NICHT bis zum Ende"))
        lines += ["", "Gefunden:"] + [f"  {k}: {v}" for k, v in summary(inv).items()]
        lines += ["", "Hochgeladen" if uploaded else "Nicht hochgeladen (kein Token oder Upload aus)"] + [f"  {n}" for n in notes]
        lines += ["", f"Nicht zugeordnet ({len(unmatched)}):"]
        lines += [f"  [{u['station']}] {u['text']}" + (f"  ({u['count']})" if u.get("count") else "") for u in unmatched[:400]]
        path = os.path.join(run_dir, "bericht.txt")
        with open(path, "w", encoding="utf-8") as fh:
            fh.write("\n".join(lines))
        return path

    def _cleanup_runs(self):
        import shutil
        base = os.path.join(HOME, "runs")
        try:
            runs = sorted(os.listdir(base))
            for r in runs[: max(0, len(runs) - int(self.cfg.get("keep_runs", 5)))]:
                shutil.rmtree(os.path.join(base, r), ignore_errors=True)
        except OSError:
            pass

    # --- Klickpunkte einrichten -----------------------------------------------------------
    def calibrate(self):
        if not self.busy.acquire(blocking=False):
            return
        self.mode = "calib"
        threading.Thread(target=self._calibrate, daemon=True).start()

    def _calibrate(self):
        from .winapi import client_rect, cursor_pos, find_warframe
        try:
            self.abort.clear()
            hwnd = find_warframe()
            if not hwnd:
                self.notify("Warframe-Fenster nicht gefunden.")
                return
            cfg = load_cfg()
            pts = cfg.setdefault("points", {})
            for sid, name, text in CALIBRATION:
                self.notify(text + " (F7 = Standard behalten, Esc = Ende)")
                while True:
                    if self.abort.is_set():
                        raise Aborted()
                    try:
                        k = self.keys.get(timeout=0.2)
                    except queue.Empty:
                        continue
                    if k == "F7":
                        break
                    if k == "F8":
                        x, y = cursor_pos()
                        l, t, w, h = client_rect(hwnd)
                        pts.setdefault(sid, {})[name] = [round((x - l) / w, 4), round((y - t) / h, 4)]
                        self.log(f"Punkt {sid}/{name}: {pts[sid][name]}")
                        break
            save_cfg(cfg)
            self.notify("Klickpunkte gespeichert.")
        except Aborted:
            self.notify("Einrichten abgebrochen, nichts geändert.")
        finally:
            self.mode = None
            self.busy.release()

    # --- Tray -----------------------------------------------------------------------------
    def menu(self):
        import pystray
        item = pystray.MenuItem

        def toggle_autostart(icon, it):
            self.cfg = load_cfg()
            self.cfg["autostart"] = not self.cfg.get("autostart", True)
            save_cfg(self.cfg)
            set_autostart(self.cfg["autostart"])

        def change_token(icon, it):
            def work():
                cfg = load_cfg()
                tok = ask_token(cfg.get("token", ""))
                if tok:
                    cfg["token"] = tok
                    save_cfg(cfg)
                    self._check_token(tok)
            threading.Thread(target=work, daemon=True).start()

        def open_report(icon, it):
            if self.last_report and os.path.exists(self.last_report):
                os.startfile(self.last_report)
            else:
                os.startfile(HOME)

        def reset_points(icon, it):
            cfg = load_cfg()
            cfg.pop("points", None)
            save_cfg(cfg)
            self.notify("Eigene Klickpunkte gelöscht, es gelten wieder die Standardwerte.")

        def station_item(st):
            def on(icon, it):
                cfg = load_cfg()
                ov = cfg.setdefault("stations", {}).setdefault(st["id"], {})
                ov["enabled"] = not ov.get("enabled", st.get("enabled", True))
                save_cfg(cfg)
            return item(st["name"], on, checked=lambda it: load_cfg().get("stations", {}).get(st["id"], {}).get(
                "enabled", st.get("enabled", True)))

        return pystray.Menu(
            item("Inventur starten (F9)", lambda i, it: self.start(from_tray=True), default=True),
            item("Nur aktuelle Ansicht lesen (Umschalt+F9)", lambda i, it: self.start(only_current=True, from_tray=True)),
            pystray.Menu.SEPARATOR,
            item("Stationen", pystray.Menu(*[station_item(s) for s in DEFAULT_STATIONS])),
            item("Klickpunkte einrichten (nur bei anderer Auflösung nötig)", lambda i, it: self.calibrate()),
            item("Eigene Klickpunkte zurücksetzen", reset_points),
            item("Letzten Bericht öffnen", open_report),
            item("Ordner öffnen", lambda i, it: os.startfile(HOME)),
            item("GitHub-Token ändern", change_token),
            item("Mit Windows starten", toggle_autostart, checked=lambda it: load_cfg().get("autostart", True)),
            pystray.Menu.SEPARATOR,
            item(f"Version {__version__}", None, enabled=False),
            item("Beenden", lambda i, it: i.stop()),
        )

    def _check_token(self, tok):
        try:
            GitHub(tok, self.cfg["repo"], self.cfg["branch"]).check()
            self.notify("GitHub-Token funktioniert.")
        except Exception as e:
            self.notify(f"GitHub-Token geht nicht: {e}")

    def setup(self, icon):
        icon.visible = True
        if not self.cfg.get("token"):
            tok = ask_token()
            if tok:
                self.cfg["token"] = tok
                save_cfg(self.cfg)
                self._check_token(tok)
            else:
                self.notify("Ohne Token wird nur lokal gespeichert. Token später im Tray-Menü eintragen.")
        if self.cfg.get("autostart", True):
            try:
                set_autostart(True)
            except Exception as e:
                self.log(f"Autostart nicht gesetzt: {e}")
        if not self.cfg.get("welcomed"):
            self.cfg["welcomed"] = True
            save_cfg(self.cfg)
            self.notify("Läuft im Hintergrund. In Warframe (Orbiter) F9 drücken für die Inventur.")

    def main(self):
        import pystray
        from .winapi import KeyHook, set_dpi_aware
        set_dpi_aware()
        mutex = ctypes.windll.kernel32.CreateMutexW(None, False, "WarframeInventurMutex")
        if ctypes.windll.kernel32.GetLastError() == 183:
            ctypes.windll.user32.MessageBoxW(None, "Die Warframe-Inventur läuft schon (Symbol unten rechts bei der Uhr).", APP, 0x40)
            return
        hook = KeyHook(self.on_key)
        hook.start()
        self.icon = pystray.Icon(APP, tray_image(), "Warframe-Inventur (F9)", self.menu())
        self.icon.run(setup=self.setup)
        hook.stop()
        del mutex


def main():
    App().main()
