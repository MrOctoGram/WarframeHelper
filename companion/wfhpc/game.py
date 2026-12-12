"""Verbindet EE.log, Bildschirm-Texterkennung, Web-App und Overlays.

- Missionsleiste: Mission, Riss-Stufe, Gegner, Zeit, Welle, nächste Rotation (aus EE.log).
- Relikt-Auswahl: deine besten Relikte für die Riss-Stufe (aus EE.log + deinem Bestand in der Web-App).
- Relikt-Belohnung: sobald die vier Belohnungen da sind, Bildschirm lesen und je Karte zeigen,
  ob dir das Teil fehlt, Platin, Dukaten, und das Beste markieren.

Nur lesen: Log-Datei und Bildschirm. Keine Eingaben ins Spiel, kein Zugriff auf Spielspeicher.
"""
from __future__ import annotations

import json
import os
import threading
import time

from . import overlay as ov
from .eelog import DEF_WAVES, LogWatcher, rotation

# Bereich des Belohnungsbildschirms, in dem die vier Namen stehen (Anteile des Spielbilds)
REWARD_BAND = (0.10, 0.18, 0.90, 0.66)


def fmt_time(sec):
    sec = int(sec or 0)
    return f"{sec // 3600}:{sec // 60 % 60:02d}:{sec % 60:02d}" if sec >= 3600 else f"{sec // 60}:{sec % 60:02d}"


def bar_lines(snap):
    """Text der Missionsleiste aus dem Log-Zustand. None = nichts anzeigen."""
    m = snap.get("mission") if snap else None
    if not snap or not snap.get("in_mission") or not m:
        # außerhalb der Mission dauerhaft eine ruhige Zeile (Tom: Leiste soll nicht an/aus gehen)
        return "WarframeHelper", "bereit · F10: Relikt-Belohnung lesen"
    head = [m.get("name") or "Mission"]
    if m.get("tier") and " Riss" not in (m.get("name") or ""):
        head.append(f"{m['tier']}-Riss")
    if m.get("type"):
        head.append(m["type"])
    if m.get("faction"):
        head.append(f"{m['faction']} {m.get('levels') or ''}".strip())
    line1 = " · ".join(head)
    parts = []
    el = m.get("elapsed")
    t = m.get("type_id") or ""
    if el is not None:
        parts.append(f"⏱ {fmt_time(el)}")
    if t == "MT_DEFENSE" and not m.get("wave") and m.get("elapsed") is not None:
        # Wellen stehen nur im Log des Hosts. Als Mitspieler zählen wir die Belohnungsrunden.
        r = m.get("relic_runs") or 0
        parts.append(f"Runde {r + 1} · Belohnung nach Welle {(r + 1) * DEF_WAVES} (Wellenzahl nur als Host)")
    if t in ("MT_DEFENSE", "MT_MOBILE_DEFENSE") and m.get("wave"):
        w = m["wave"]
        nxt = ((w - 1) // DEF_WAVES + 1) * DEF_WAVES
        parts.append(f"Welle {w}")
        if t == "MT_DEFENSE":
            parts.append(f"Belohnung nach Welle {nxt}: Rotation {rotation((w - 1) // DEF_WAVES)}")
    elif t == "MT_SURVIVAL" and el is not None:
        done = el // 300
        nxt = (done + 1) * 5
        parts.append(f"bei {nxt}:00 Rotation {rotation(done)}")
    elif t in ("MT_EXCAVATE", "MT_EXCAVATION", "MT_TERRITORY", "MT_ARTIFACT", "MT_DISRUPTION") and el is not None:
        parts.append("Rotation A, A, B, C je Runde")
    if m.get("tier") and m.get("relic_runs"):
        parts.append(f"Relikte geöffnet: {m['relic_runs']}")
    return line1, "   ".join(parts)


def reward_blocks(words, w, h):
    """OCR-Wörter des Belohnungsbildschirms zu Namensblöcken (umbrochene Namen verbinden)."""
    from wfinventur.parse import blocks, fragments
    x1, y1, x2, y2 = REWARD_BAND
    ws = [dict(q) for q in words if x1 * w <= q["x"] + q["w"] / 2 <= x2 * w and y1 * h <= q["y"] + q["h"] / 2 <= y2 * h]
    out = []
    for b in blocks(fragments(ws)):
        t = b["t"].strip()
        if len(t) >= 4 and any(ch.isalpha() for ch in t):
            out.append({"t": t, "x": round(b["x"] + b["w"] / 2), "y": round(b["y"]), "h": round(b["h"]), "bottom": round(b["y"] + b["h"])})
    return out + merged_names(out, w)


def merged_names(blocks, w):
    """Lange Namen zerfallen in Wortgruppen nebeneinander ("Caliban" "Chassis" / "Blaupause").
    Gruppen mit fast gleicher Unterkante und nahem x zu einem Namen je Spalte zusammenfügen."""
    out = []
    rest = sorted(blocks, key=lambda b: b["x"])
    while rest:
        g = [rest.pop(0)]
        for b in list(rest):
            if b["x"] - g[0]["x"] <= 0.075 * w and abs(b["bottom"] - g[0]["bottom"]) <= 40 and abs(b["y"] - g[0]["y"]) <= 60:
                g.append(b)
                rest.remove(b)
        if len(g) > 1:
            g.sort(key=lambda b: (b["y"] // 12, b["x"]))
            out.append({"t": " ".join(b["t"] for b in g), "x": round(sum(b["x"] for b in g) / len(g)),
                        "y": min(b["y"] for b in g), "h": max(b["bottom"] for b in g) - min(b["y"] for b in g),
                        "bottom": max(b["bottom"] for b in g)})
    return out


class Game:
    def __init__(self, app, log):
        self.app = app          # main.App: _window (Web-App), _bridge (Marktpreise), _cfg
        self.log = log
        self.overlay = None
        self.watcher = None
        self._ocr = None
        self._ocr_lock = threading.Lock()
        self._hwnd = None
        self._hwnd_at = 0
        self.last_rewards = None
        self.session = []       # Relikt-Runden seit Programmstart: {relic, name, plat, ducats, need, mission}
        self._mission_rounds = 0

    # --- Start ---------------------------------------------------------------------------
    def start(self):
        self.overlay = ov.Overlay(self.game_rect, self.log)
        self.overlay.enabled = self.app._cfg.get("overlays", True)
        self.overlay.start()
        self.watcher = LogWatcher(self.on_event, log=self.log)
        self.watcher.start()
        threading.Thread(target=self._bar_loop, daemon=True, name="Missionsleiste").start()

    def stop(self):
        if self.watcher:
            self.watcher.stop()
        if self.overlay:
            self.overlay.stop()

    def set_enabled(self, on):
        if self.overlay:
            self.overlay.set_enabled(on)

    # --- Spielfenster --------------------------------------------------------------------
    def game_rect(self):
        from wfinventur import winapi
        inv = getattr(self.app, "_inventur", None)
        if inv is not None and inv.busy():
            return None  # während der Inventur nichts einblenden (würde sonst mitgelesen)
        now = time.time()
        import ctypes
        u = ctypes.windll.user32
        # Nur zeigen, wenn Warframe vorn ist. Das Vordergrundfenster selbst nehmen, wenn es zu Warframe
        # gehört: find_warframe() fand mal das Spiel, mal ein anderes (unsichtbares) Fenster des Spiels,
        # dann ging die Leiste alle paar Sekunden aus und an (Toms Test 12.12.).
        fg = u.GetForegroundWindow()
        if fg and fg == getattr(self.overlay, "_hwnd", None):
            fg = self._hwnd
        elif fg and winapi._process_name(fg).startswith("warframe"):
            if fg != self._hwnd:
                self._hwnd, self._hwnd_at = fg, now
        else:
            return None
        if not fg or u.IsIconic(fg) or not u.IsWindow(fg):
            return None
        return winapi.client_rect(fg)

    # --- Web-App -------------------------------------------------------------------------
    def ask_app(self, expr):
        win = self.app._window
        if not win:
            return None
        try:
            raw = win.evaluate_js(f"JSON.stringify(window.wfhPc ? ({expr}) : null)")
            return json.loads(raw) if isinstance(raw, str) else raw
        except Exception as e:
            self.log(f"Web-App fragen: {e}")
            return None

    # --- Ereignisse aus EE.log -----------------------------------------------------------
    def on_event(self, ev, state):
        t = ev["type"]
        if t == "relic_picker" and self.app._cfg.get("overlays", True):
            # Relikt-Auswahl vor dem Start (Sternenkarte) und im laufenden Riss. Vor dem Start ist die
            # Stufe oft noch unbekannt: dann zeigt die Web-App die besten Relikte jeder Stufe.
            threading.Thread(target=self.relic_picker, args=(ev.get("tier"), state.chosen_relic), daemon=True).start()
        elif t in ("relic_picker_closed", "relic_chosen", "mission_start", "ship", "relic_rewards", "relic_screen_open"):
            self._advice_gen = getattr(self, "_advice_gen", 0) + 1
            self.overlay.hide("advice")
        if t == "relic_rewards":
            threading.Thread(target=self.relic_rewards, daemon=True).start()
        elif t in ("relic_screen_close", "ship", "mission_end"):
            self.overlay.hide("rewards")
        elif t == "relic_reward_own":
            threading.Thread(target=self.track_reward, args=(ev["path"], state.chosen_relic), daemon=True).start()
        if t == "mission_info":
            self._mission_rounds = len(self.session)
            # Tom: beim Missionsstart soll das Programm (2. Bildschirm) gleich die Tipps zur Mission zeigen.
            # Nur die Seite wechseln, das Fenster nicht nach vorn holen (sonst verliert das Spiel den Fokus).
            self.ask_app("(/^#\\/pc\\/pruefen/.test(location.hash) || (location.hash = '#/pc'), 1)")
        elif t == "left_mission" and len(self.session) > self._mission_rounds:
            self.show_summary(self.session[self._mission_rounds:], "Bilanz dieser Mission")

    def show_summary(self, rounds=None, title="Sitzungsbilanz", seconds=25):
        rounds = self.session if rounds is None else rounds
        if not rounds:
            self.overlay.show("summary", lambda cv, w, h: draw_status(cv, w, h, "Noch keine Relikte geöffnet"), seconds=5)
            return
        self.overlay.show("summary", lambda cv, w, h, r=list(rounds): draw_summary(cv, w, h, title, r), seconds=seconds)

    def track_reward(self, path, chosen):
        """Bestand fortschreiben: dein Relikt -1, deine Belohnung +1 (speichert die Web-App wie gewohnt)."""
        if not self.app._cfg.get("autoTrack", True):
            return
        relic = (chosen or {}).get("key")
        res = self.ask_app(f"window.wfhPc.logReward({json.dumps(relic)}, {json.dumps(path)})") or {}
        self.log(f"Belohnung {path} mit {relic}: {res}")
        if not res.get("ok"):
            return
        if res.get("name") and res.get("plat") is None and res.get("slug"):
            pr = (self.app._bridge.market_prices([res["slug"]]).get("prices") or {}).get(res["slug"])
            if pr:
                res["plat"] = pr.get("sell")
                self.ask_app(f"window.wfhPc.putPrices({json.dumps({res['slug']: pr})})")
        m = (self.watcher.state.mission or {}) if self.watcher else {}
        self.session.append({"relic": relic, "name": res.get("name") or "?", "plat": res.get("plat"),
                             "ducats": res.get("ducats"), "need": res.get("need"), "mission": m.get("name")})
        msg = []
        if res.get("name"):
            msg.append(f"Dein Relikt gab: {res['name']}")
        if res.get("relic"):
            msg.append(f"{res['relic']} noch {res.get('left', 0)}×")
        msg.append("Gewähltes in der PC-Zentrale antippen")
        if msg:
            self.overlay.show("toast", lambda cv, w, h, m=" · ".join(msg): draw_toast(cv, w, h, m), seconds=8)

    def _bar_loop(self):
        while True:
            try:
                snap = self.watcher.state.snapshot() if self.watcher else None
                lines = bar_lines(snap) if self.app._cfg.get("overlayBar", True) else None
                if lines:
                    self.overlay.show("bar", lambda cv, w, h, ls=lines: draw_bar(cv, w, h, ls))
                else:
                    self.overlay.hide("bar")
            except Exception as e:
                self.log(f"Missionsleiste: {e}")
            time.sleep(1)

    # --- Relikt-Auswahl ------------------------------------------------------------------
    def relic_picker(self, tier, chosen):
        # kurz warten: kommt gleich ein Schließen/Belohnungs-Ereignis, war es keine echte Auswahl (kein Flackern)
        gen = getattr(self, "_advice_gen", 0)
        time.sleep(1.5)
        st = self.watcher.state if self.watcher else None
        if gen != getattr(self, "_advice_gen", 0) or (st and st.relic_screen):
            return
        key = json.dumps((chosen or {}).get("key"))
        res = self.ask_app(f"window.wfhPc.relicAdvice({json.dumps(tier)}, {key})")
        if not res or not res.get("ok") or not res.get("best"):
            return
        # Die Web-App antwortet manchmal erst nach Sekunden: wurde inzwischen gewählt, nichts mehr zeigen
        if gen != getattr(self, "_advice_gen", 0):
            return
        self.overlay.show("advice", lambda cv, w, h: draw_advice(cv, w, h, res), seconds=30)

    # --- Relikt-Belohnung ----------------------------------------------------------------
    def ocr(self):
        if self._ocr is None:
            from wfinventur.ocr import make_ocr
            self._ocr = make_ocr({})
        return self._ocr

    def capture(self):
        from wfinventur import winapi
        import mss
        from PIL import Image
        hwnd = self._hwnd or winapi.find_warframe()
        if not hwnd:
            return None, None
        x, y, w, h = winapi.client_rect(hwnd)
        with mss.mss() as s:
            shot = s.grab({"left": x, "top": y, "width": w, "height": h})
        return Image.frombytes("RGB", shot.size, shot.bgra, "raw", "BGRX"), (x, y, w, h)

    def relic_rewards(self, manual=False):
        if not self._ocr_lock.acquire(blocking=False):
            return
        try:
            self.overlay.show("rewards", lambda cv, w, h: draw_status(cv, w, h, "Lese Belohnungen …"), seconds=20)
            items = []
            for attempt in range(3):
                time.sleep(0.6 if attempt == 0 else 1.0)
                img, rect = self.capture()
                if img is None:
                    break
                x1, y1, x2, y2 = REWARD_BAND
                w, h = img.size
                crop = img.crop((int(x1 * w), int(y1 * h), int(x2 * w), int(y2 * h)))
                words = [dict(q, x=q["x"] + int(x1 * w), y=q["y"] + int(y1 * h)) for q in self.ocr().words(crop)]
                blocks = reward_blocks(words, w, h)
                res = self.ask_app(f"window.wfhPc.rewardInfo({json.dumps(blocks, ensure_ascii=False)})") or {}
                items = res.get("items") or []
                self._keep_shot(img, blocks, items)
                if len(items) >= 1 and (len(items) >= 2 or attempt == 2):
                    break
            if not items:
                self.overlay.show("rewards", lambda cv, w, h: draw_status(cv, w, h, "Belohnungen nicht erkannt (F10 = nochmal lesen)"), seconds=6)
                return
            self.last_rewards = items
            self.last_rewards_at = time.time()
            self.log(f"Belohnungen erkannt: {[i.get('name') for i in items]}")
            self.overlay.show("rewards", lambda cv, w, h, it=items: draw_rewards(cv, w, h, it), seconds=25)
            # Fehlende Preise frisch von warframe.market holen und nachtragen
            missing = [i["slug"] for i in items if i.get("plat") is None and i.get("slug")]
            if missing:
                pr = self.app._bridge.market_prices(missing).get("prices") or {}
                pr = {k: v for k, v in pr.items() if v}
                if pr:
                    self.ask_app(f"window.wfhPc.putPrices({json.dumps(pr)})")
                    for i in items:
                        if i.get("slug") in pr:
                            i["plat"] = pr[i["slug"]].get("sell")
                    self.overlay.show("rewards", lambda cv, w, h, it=items: draw_rewards(cv, w, h, it), seconds=20)
        except Exception as e:
            self.log(f"Relikt-Belohnung lesen: {e}")
            self.overlay.show("rewards", lambda cv, w, h, e=e: draw_status(cv, w, h, f"Fehler beim Lesen: {e}"), seconds=6)
        finally:
            self._ocr_lock.release()

    def _keep_shot(self, img, blocks, items):
        """Letzte 5 Aufnahmen lokal behalten (nur auf deinem PC), damit sich Fehler nachvollziehen lassen."""
        try:
            from . import config
            d = os.path.join(config.HOME, "belohnungen")
            os.makedirs(d, exist_ok=True)
            stamp = time.strftime("%Y%m%d-%H%M%S")
            img.convert("RGB").save(os.path.join(d, f"{stamp}.jpg"), quality=80)
            with open(os.path.join(d, f"{stamp}.json"), "w", encoding="utf-8") as fh:
                json.dump({"blocks": blocks, "items": items}, fh, ensure_ascii=False, indent=1)
            files = sorted(os.listdir(d))
            for f in files[:-10]:
                os.remove(os.path.join(d, f))
        except Exception:
            pass


# --- Zeichnen ---------------------------------------------------------------------------
def _s(h):
    return max(0.7, h / 1080)


def draw_bar(cv, w, h, lines):
    s = _s(h)
    l1, l2 = lines
    bw, bh = int(max(620, 7.5 * max(len(l1), len(l2 or ""))) * s), int(54 * s)
    x, y = (w - bw) // 2, int(6 * s)
    ov.box(cv, x, y, bw, bh)
    ov.text(cv, x + bw // 2, y + int(8 * s), l1, size=int(11 * s), color=ov.GOLD_2, bold=True, anchor="n")
    if l2:
        ov.text(cv, x + bw // 2, y + int(30 * s), l2, size=int(10 * s), color=ov.TEXT, anchor="n")


def draw_status(cv, w, h, msg):
    s = _s(h)
    bw, bh = int(max(420, 7.8 * len(msg)) * s), int(40 * s)
    x, y = (w - bw) // 2, int(h * 0.12)
    ov.box(cv, x, y, bw, bh, border=ov.TEAL)
    ov.text(cv, x + bw // 2, y + bh // 2, msg, size=int(11 * s), anchor="center")


def reward_style(it):
    """(Etikett, Farbe) je Belohnung: beste Wahl, fehlt dir, Forma, hast du."""
    if it.get("best"):
        return "★ BESTE WAHL", ov.GOLD
    if it.get("prio", 3) <= 1:
        return "FEHLT DIR", ov.TEAL
    if it.get("cls") == "forma":
        return "FORMA", ov.CLS_COLORS["forma"]
    return "HAST DU", ov.DIM


def draw_rewards(cv, w, h, items):
    s = _s(h)
    bw, bh = int(256 * s), int(100 * s)
    for it in items:
        x = int(it["x"] - bw / 2)
        y = int((it.get("y") or h * 0.4) + (it.get("h") or 0) + 46 * s)
        x = max(4, min(w - bw - 4, x))
        best = it.get("best")
        label, color = reward_style(it)
        ov.box(cv, x, y, bw, bh, border=ov.GOLD if best else ov.BORDER, width=3 if best else 2)
        ov.stripe(cv, x, y, bh, color, w=max(3, int(4 * s)))
        px = x + int(14 * s)
        if best or it.get("prio", 3) <= 1:
            ov.pill(cv, px, y + int(9 * s), label, color=color, size=int(8 * s))
        else:
            ov.text(cv, px, y + int(10 * s), label, size=int(8 * s), color=color, bold=True)
        ov.text(cv, px, y + int(34 * s), it.get("name") or it.get("n"), size=int(10.5 * s), color=ov.TEXT, bold=True, width=int(bw - 28 * s))
        plat = f"{it['plat']} Platin" if it.get("plat") is not None else "Platin: –"
        ov.text(cv, px, y + bh - int(24 * s), plat, size=int(10 * s), color=ov.GOLD_2 if it.get("plat") else ov.DIM, bold=bool(it.get("plat")))
        if it.get("ducats"):
            ov.text(cv, x + bw - int(12 * s), y + bh - int(24 * s), f"{it['ducats']} Dukaten", size=int(10 * s), color=ov.DIM, anchor="ne")


def draw_advice(cv, w, h, res):
    s = _s(h)
    rows = res.get("best") or []
    bw = int(380 * s)
    bh = int((50 + 46 * len(rows) + (40 if res.get("chosen") else 0)) * s)
    x, y = w - bw - int(16 * s), int(h * 0.16)
    ov.box(cv, x, y, bw, bh, border=ov.GOLD)
    tier = res.get("tier") or "alle Stufen"
    ov.text(cv, x + 14 * s, y + 12 * s, f"Deine besten Relikte · {tier}", size=int(11 * s), color=ov.GOLD_2, bold=True)
    yy = y + 44 * s
    for r in rows:
        needs = ", ".join(r.get("needs") or []) or (f"bestes: {r['top']}" if r.get("top") else "nichts, was dir fehlt")
        ov.stripe(cv, x, yy - 4 * s, 42 * s, ov.TEAL if r.get("needs") else ov.BORDER, w=max(3, int(3 * s)))
        ov.text(cv, x + 14 * s, yy, r["key"], size=int(10.5 * s), color=ov.TEXT, bold=True)
        ov.text(cv, x + bw - 14 * s, yy, f"×{r['count']}", size=int(10.5 * s), color=ov.GOLD, bold=True, anchor="ne")
        ov.text(cv, x + 14 * s, yy + 19 * s, needs[:64], size=int(9 * s), color=ov.TEAL if r.get("needs") else ov.DIM)
        yy += 46 * s
    ch = res.get("chosen")
    if ch:
        cv.create_line(x + 14 * s, yy, x + bw - 14 * s, yy, fill=ov.BORDER)
        ov.text(cv, x + 14 * s, yy + 8 * s, f"Ausgewählt: {ch['key']} – " + (", ".join(ch.get("needs") or []) or "nichts, was dir fehlt"),
                size=int(9 * s), color=ov.DIM, width=int(bw - 28 * s))


def draw_toast(cv, w, h, msg):
    s = _s(h)
    bw, bh = int(max(360, 8 * len(msg)) * s), int(38 * s)
    x, y = (w - bw) // 2, int(h - 150 * s)
    ov.box(cv, x, y, bw, bh, border=ov.TEAL)
    ov.text(cv, x + bw // 2, y + bh // 2, "✓  " + msg, size=int(10 * s), anchor="center")


def summary_lines(rounds):
    """Kopfzeile + Zeilen für die Bilanz: Relikte, neue Teile, Platin/Dukaten."""
    plat = sum(r.get("plat") or 0 for r in rounds)
    duc = sum(r.get("ducats") or 0 for r in rounds)
    need = sum(1 for r in rounds if r.get("need"))
    relics = {}
    for r in rounds:
        if r.get("relic"):
            relics[r["relic"]] = relics.get(r["relic"], 0) + 1
    head = f"{len(rounds)} Relikte geöffnet · {need} davon hast du gebraucht · ~{plat} Platin · {duc} Dukaten"
    used = ", ".join(f"{k} ×{v}" for k, v in sorted(relics.items(), key=lambda kv: -kv[1]))
    items = {}
    for r in rounds:
        items.setdefault(r["name"], []).append(r)
    rows = []
    for name, rs in sorted(items.items(), key=lambda kv: (not kv[1][0].get("need"), -(kv[1][0].get("plat") or 0))):
        p = rs[0].get("plat")
        rows.append((f"{'★ ' if rs[0].get('need') else ''}{name}{f' ×{len(rs)}' if len(rs) > 1 else ''}",
                     f"{p} Pl." if p is not None else "–", bool(rs[0].get("need"))))
    return head, used, rows


def draw_summary(cv, w, h, title, rounds):
    s = _s(h)
    head, used, rows = summary_lines(rounds)
    rows = rows[:12]
    plat = sum(r.get("plat") or 0 for r in rounds)
    duc = sum(r.get("ducats") or 0 for r in rounds)
    need = sum(1 for r in rounds if r.get("need"))
    bw = int(580 * s)
    bh = int((134 + 24 * len(rows)) * s)
    x, y = (w - bw) // 2, int(h * 0.18)
    ov.box(cv, x, y, bw, bh, border=ov.GOLD)
    ov.text(cv, x + 16 * s, y + 12 * s, title, size=int(12 * s), color=ov.GOLD_2, bold=True)
    # vier Kennzahlen nebeneinander
    stats = [(str(len(rounds)), "Relikte"), (str(need), "gebraucht"), (f"~{plat}", "Platin"), (str(duc), "Dukaten")]
    cw = (bw - 32 * s) / 4
    for i, (v, lab) in enumerate(stats):
        cx = x + 16 * s + cw * i
        ov.text(cv, cx, y + 42 * s, v, size=int(16 * s), color=ov.TEAL if i == 1 and need else ov.TEXT, bold=True)
        ov.text(cv, cx, y + 70 * s, lab.upper(), size=int(7.5 * s), color=ov.DIM, bold=True)
    ov.text(cv, x + 16 * s, y + 94 * s, f"Benutzt: {used}" if used else "", size=int(9 * s), color=ov.DIM, width=int(bw - 32 * s))
    yy = y + 122 * s
    cv.create_line(x + 16 * s, yy - 6 * s, x + bw - 16 * s, yy - 6 * s, fill=ov.BORDER)
    for name, plat_s, nd in rows:
        ov.text(cv, x + 16 * s, yy, name, size=int(10 * s), color=ov.TEAL if nd else ov.TEXT, bold=nd)
        ov.text(cv, x + bw - 16 * s, yy, plat_s, size=int(10 * s), color=ov.GOLD_2 if plat_s != "–" else ov.DIM, anchor="ne")
        yy += 24 * s
