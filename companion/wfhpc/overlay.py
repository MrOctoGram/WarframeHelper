"""Klickdurchlässige Einblendungen über dem Spiel (Tk-Fenster, immer oben, ohne Rahmen).

Ein einziges durchsichtiges Fenster liegt genau über dem Warframe-Bild. Darauf zeichnen wir kleine
Kästen (Missionsleiste, Relikt-Belohnungen, Relikt-Empfehlung). Mausklicks gehen durch das Fenster
hindurch ins Spiel, und das Fenster nimmt nie den Fokus. Funktioniert mit "Randloses Vollbild"
oder "Fenster", nicht mit exklusivem Vollbild.

Alle Tk-Aufrufe laufen im eigenen Thread; andere Threads schicken Aufträge über eine Warteschlange.
"""
from __future__ import annotations

import queue
import threading
import time

KEY = "#010203"          # diese Farbe wird durchsichtig
# Farben wie in der Web-App (app/style.css), damit Spiel-Einblendungen und Fenster zusammenpassen
BG = "#0e1521"           # Kasten (fast schwarz-blau, deckend: Tk kennt keine Halbtransparenz je Element)
BG_2 = "#162132"         # Kopfzeile/abgesetzte Flächen
BORDER = "#2b3b52"       # normale Kante
GOLD = "#d9b46a"
GOLD_2 = "#f3d79a"
GOLD_DIM = "#6e5b36"     # feine Goldlinie oben an normalen Kästen
TEAL = "#5fd3d0"
OK = "#55c08a"
TEXT = "#ecebe6"
DIM = "#8f9bad"
RED = "#e06c61"
CLS_COLORS = {"need": TEAL, "forma": "#c9a2ff", "have": DIM}
FONT = "Segoe UI"


class Overlay(threading.Thread):
    def __init__(self, find_rect, log=print):
        """find_rect() -> (x, y, w, h) des Spielbilds oder None, wenn Warframe nicht läuft."""
        super().__init__(daemon=True, name="Overlay")
        self.find_rect = find_rect
        self.log = log
        self.q: queue.Queue = queue.Queue()
        self.layers: dict = {}     # name -> {"until": t, "draw": callable}
        self.rect = None
        self.enabled = True
        self.root = None
        self.canvas = None
        self._visible = False

    # --- von anderen Threads aufrufbar ------------------------------------------------------
    def show(self, layer, draw, seconds=None):
        """draw(canvas, w, h) zeichnet die Ebene. seconds: automatisch ausblenden."""
        self.q.put(("show", layer, draw, seconds))

    def hide(self, layer):
        self.q.put(("hide", layer, None, None))

    def set_enabled(self, on):
        self.q.put(("enabled", bool(on), None, None))

    def stop(self):
        self.q.put(("stop", None, None, None))

    # --- Tk-Thread -------------------------------------------------------------------------
    def run(self):
        try:
            import tkinter as tk
        except Exception as e:
            self.log(f"Overlay nicht verfügbar: {e}")
            return
        root = tk.Tk()
        self.root = root
        root.withdraw()
        root.overrideredirect(True)
        root.attributes("-topmost", True)
        root.configure(bg=KEY)
        try:
            root.attributes("-transparentcolor", KEY)
        except tk.TclError:
            root.attributes("-alpha", 0.85)
        self.canvas = tk.Canvas(root, bg=KEY, highlightthickness=0, bd=0)
        self.canvas.pack(fill="both", expand=True)
        root.update_idletasks()
        self._click_through(root)
        root.after(100, self._tick)
        root.mainloop()

    def _click_through(self, root):
        try:
            import ctypes
            hwnd = ctypes.windll.user32.GetParent(root.winfo_id()) or root.winfo_id()
            GWL_EXSTYLE = -20
            style = ctypes.windll.user32.GetWindowLongW(hwnd, GWL_EXSTYLE)
            # LAYERED | TRANSPARENT (Klicks gehen durch) | TOOLWINDOW (nicht in Taskleiste) | NOACTIVATE
            style |= 0x80000 | 0x20 | 0x80 | 0x08000000
            ctypes.windll.user32.SetWindowLongW(hwnd, GWL_EXSTYLE, style)
            self._hwnd = hwnd
        except Exception as e:
            self._hwnd = None
            self.log(f"Overlay klickdurchlässig machen: {e}")

    def _tick(self):
        try:
            while True:
                cmd, a, b, c = self.q.get_nowait()
                if cmd == "stop":
                    self.root.destroy()
                    return
                if cmd == "show":
                    self.layers[a] = {"draw": b, "until": time.time() + c if c else None}
                elif cmd == "hide":
                    self.layers.pop(a, None)
                elif cmd == "enabled":
                    self.enabled = a
        except queue.Empty:
            pass
        now = time.time()
        for k in [k for k, v in self.layers.items() if v["until"] and v["until"] < now]:
            self.layers.pop(k, None)
        try:
            self._render()
        except Exception as e:
            self.log(f"Overlay zeichnen: {e}")
        self.root.after(250, self._tick)

    def _render(self):
        rect = self.find_rect() if self.enabled and self.layers else None
        if not rect or rect[2] < 200 or rect[3] < 200:
            # kurze Aussetzer (Fokuswechsel, Fenster-Abfrage) nicht sofort ausblenden: sonst flackert es
            self._miss = getattr(self, "_miss", 0) + 1
            if self._visible and (not self.enabled or not self.layers or self._miss >= 8):
                self.root.withdraw()
                self._visible = False
            return
        self._miss = 0
        if rect != self.rect:
            x, y, w, h = rect
            self.root.geometry(f"{w}x{h}+{x}+{y}")
            self.rect = rect
        if not self._visible:
            self.root.deiconify()
            self.root.attributes("-topmost", True)
            self._click_through(self.root)
            self._visible = True
        cv = self.canvas
        cv.delete("all")
        w, h = rect[2], rect[3]
        for name in sorted(self.layers):
            try:
                self.layers[name]["draw"](cv, w, h)
            except Exception as e:
                self.log(f"Overlay-Ebene {name}: {e}")


# --- Zeichenhilfen (auch für die Tests ohne Tk nutzbar: cv muss nur create_* kennen) ---------
def round_rect(cv, x1, y1, x2, y2, r, **kw):
    """Rechteck mit runden Ecken (Polygon mit doppelten Eckpunkten + smooth)."""
    r = max(0, min(r, (x2 - x1) / 2, (y2 - y1) / 2))
    pts = [x1 + r, y1, x2 - r, y1, x2, y1, x2, y1 + r, x2, y2 - r, x2, y2, x2 - r, y2, x1 + r, y2,
           x1, y2, x1, y2 - r, x1, y1 + r, x1, y1]
    return cv.create_polygon(pts, smooth=True, **kw)


def box(cv, x, y, w, h, border=BORDER, fill=BG, width=2):
    """Kasten im Stil der App: runde Ecken, feine Kante, farbige Linie oben.
    border=GOLD/TEAL/... hebt den Kasten hervor (Kante + kräftigere Linie oben)."""
    accent = border != BORDER
    r = max(5, min(12, int(h / 5)))
    round_rect(cv, x, y, x + w, y + h, r, fill=fill, outline=border if accent else BORDER, width=width if accent else 1)
    cv.create_line(x + r, y + 1, x + w - r, y + 1, fill=border if accent else GOLD_DIM, width=3 if accent else 2)


def stripe(cv, x, y, h, color, w=4):
    """Farbiger Streifen links am Kasten (zeigt die Art: fehlt dir, Forma, hast du …)."""
    cv.create_rectangle(x + 1, y + 6, x + 1 + w, y + h - 6, fill=color, outline=color)


def pill(cv, x, y, s, color=GOLD, size=9):
    """Kleines Etikett mit farbiger Fläche und dunkler Schrift. Gibt (Breite, Höhe) zurück."""
    px = max(9, round(size * 1.4))
    w = int(len(s) * px * 0.66) + px
    h = px + 8
    round_rect(cv, x, y, x + w, y + h, h // 2, fill=color, outline=color)
    cv.create_text(x + w // 2, y + h // 2, text=s, fill="#14100a", font=(FONT, -px, "bold"), anchor="center")
    return w, h


def text(cv, x, y, s, size=11, color=TEXT, bold=False, anchor="nw", width=None):
    kw = {"width": width} if width else {}
    # negative Größe = Pixel (unabhängig von der Windows-Skalierung); size ist in Punkt gedacht
    px = -max(9, round(size * 1.4))
    cv.create_text(x, y, text=s, fill=color, font=(FONT, px, "bold" if bold else "normal"), anchor=anchor, **kw)
