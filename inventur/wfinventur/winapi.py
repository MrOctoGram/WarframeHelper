"""Windows-Anbindung: Warframe-Fenster finden, Bildschirm aufnehmen, Maus/Tastatur senden,
echte (nicht simulierte) Tastendrücke und Mausbewegungen erkennen.

Liest nur Pixel vom Bildschirm. Kein Zugriff auf Spielspeicher, Spieldateien oder Netzwerk.
"""
from __future__ import annotations

import ctypes
import os
import threading
import time
from ctypes import wintypes

user32 = ctypes.WinDLL("user32", use_last_error=True)
kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)

ULONG_PTR = ctypes.c_size_t
LRESULT = ctypes.c_ssize_t

INPUT_MOUSE, INPUT_KEYBOARD = 0, 1
MOUSEEVENTF_LEFTDOWN, MOUSEEVENTF_LEFTUP, MOUSEEVENTF_WHEEL = 0x0002, 0x0004, 0x0800
KEYEVENTF_KEYUP, KEYEVENTF_SCANCODE = 0x0002, 0x0008
WH_KEYBOARD_LL = 13
WM_KEYDOWN, WM_SYSKEYDOWN, WM_QUIT = 0x0100, 0x0104, 0x0012
LLKHF_INJECTED = 0x10
VK = {"F7": 0x76, "F8": 0x77, "F9": 0x78, "F10": 0x79, "ESC": 0x1B, "SHIFT": 0x10}
MAGIC = 0x57464956  # markiert eigene Eingaben


class MOUSEINPUT(ctypes.Structure):
    _fields_ = [("dx", wintypes.LONG), ("dy", wintypes.LONG), ("mouseData", wintypes.DWORD),
                ("dwFlags", wintypes.DWORD), ("time", wintypes.DWORD), ("dwExtraInfo", ULONG_PTR)]


class KEYBDINPUT(ctypes.Structure):
    _fields_ = [("wVk", wintypes.WORD), ("wScan", wintypes.WORD), ("dwFlags", wintypes.DWORD),
                ("time", wintypes.DWORD), ("dwExtraInfo", ULONG_PTR)]


class HARDWAREINPUT(ctypes.Structure):
    _fields_ = [("uMsg", wintypes.DWORD), ("wParamL", wintypes.WORD), ("wParamH", wintypes.WORD)]


class _U(ctypes.Union):
    _fields_ = [("mi", MOUSEINPUT), ("ki", KEYBDINPUT), ("hi", HARDWAREINPUT)]


class INPUT(ctypes.Structure):
    _anonymous_ = ("u",)
    _fields_ = [("type", wintypes.DWORD), ("u", _U)]


class KBDLLHOOKSTRUCT(ctypes.Structure):
    _fields_ = [("vkCode", wintypes.DWORD), ("scanCode", wintypes.DWORD), ("flags", wintypes.DWORD),
                ("time", wintypes.DWORD), ("dwExtraInfo", ULONG_PTR)]


HOOKPROC = ctypes.WINFUNCTYPE(LRESULT, ctypes.c_int, wintypes.WPARAM, wintypes.LPARAM)
user32.SetWindowsHookExW.argtypes = [ctypes.c_int, HOOKPROC, wintypes.HINSTANCE, wintypes.DWORD]
user32.SetWindowsHookExW.restype = wintypes.HHOOK
user32.CallNextHookEx.argtypes = [wintypes.HHOOK, ctypes.c_int, wintypes.WPARAM, wintypes.LPARAM]
user32.CallNextHookEx.restype = LRESULT
user32.SendInput.argtypes = [wintypes.UINT, ctypes.POINTER(INPUT), ctypes.c_int]
user32.GetAsyncKeyState.restype = ctypes.c_short
kernel32.GetModuleHandleW.restype = wintypes.HMODULE
user32.PostThreadMessageW.argtypes = [wintypes.DWORD, wintypes.UINT, wintypes.WPARAM, wintypes.LPARAM]
WNDENUMPROC = ctypes.WINFUNCTYPE(wintypes.BOOL, wintypes.HWND, wintypes.LPARAM)


def set_dpi_aware():
    try:
        ctypes.windll.shcore.SetProcessDpiAwareness(2)
    except Exception:
        try:
            user32.SetProcessDPIAware()
        except Exception:
            pass


def _process_name(hwnd):
    pid = wintypes.DWORD()
    user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
    h = kernel32.OpenProcess(0x1000, False, pid.value)  # PROCESS_QUERY_LIMITED_INFORMATION
    if not h:
        return ""
    try:
        buf = ctypes.create_unicode_buffer(1024)
        size = wintypes.DWORD(1024)
        if kernel32.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(size)):
            return os.path.basename(buf.value).lower()
        return ""
    finally:
        kernel32.CloseHandle(h)


def find_warframe():
    found = []

    def cb(hwnd, _):
        if not user32.IsWindowVisible(hwnd):
            return True
        n = user32.GetWindowTextLengthW(hwnd)
        title = ctypes.create_unicode_buffer(n + 1)
        user32.GetWindowTextW(hwnd, title, n + 1)
        if _process_name(hwnd).startswith("warframe") and _process_name(hwnd).endswith(".exe"):
            found.append(hwnd)
        elif title.value.strip() == "Warframe":
            found.append(hwnd)
        return True

    user32.EnumWindows(WNDENUMPROC(cb), 0)
    if not found:
        return None
    # Warframe hat mehrere sichtbare Fenster (Tom 12./13.12.: falsches, kleines Fenster erwischt ->
    # "nicht mehr im Vordergrund", Overlay flackert). Vordergrund zuerst, sonst das größte.
    fg = user32.GetForegroundWindow()
    if fg in found:
        return fg

    def area(h):
        r = wintypes.RECT()
        user32.GetClientRect(h, ctypes.byref(r))
        return (r.right - r.left) * (r.bottom - r.top)
    return max(found, key=area)


def client_rect(hwnd):
    r = wintypes.RECT()
    user32.GetClientRect(hwnd, ctypes.byref(r))
    pt = wintypes.POINT(0, 0)
    user32.ClientToScreen(hwnd, ctypes.byref(pt))
    return pt.x, pt.y, r.right - r.left, r.bottom - r.top


def cursor_pos():
    pt = wintypes.POINT()
    user32.GetCursorPos(ctypes.byref(pt))
    return pt.x, pt.y


def _send(*inputs):
    arr = (INPUT * len(inputs))(*inputs)
    user32.SendInput(len(inputs), arr, ctypes.sizeof(INPUT))


def _mouse(flags, data=0):
    return INPUT(type=INPUT_MOUSE, mi=MOUSEINPUT(0, 0, ctypes.c_uint32(data).value, flags, 0, MAGIC))


def _key(scan, up=False):
    return INPUT(type=INPUT_KEYBOARD, ki=KEYBDINPUT(0, scan, KEYEVENTF_SCANCODE | (KEYEVENTF_KEYUP if up else 0), 0, MAGIC))


def beep(kind="ok"):
    try:
        import winsound
        if kind == "start":
            winsound.Beep(880, 120)
        elif kind == "done":
            winsound.Beep(988, 120)
            winsound.Beep(1319, 180)
        elif kind == "ask":
            winsound.Beep(660, 150)
            winsound.Beep(660, 150)
        else:
            winsound.Beep(330, 400)
    except Exception:
        pass


class KeyHook:
    """Globaler Tastatur-Hook. Meldet nur echte Tastendrücke (keine vom Programm selbst gesendeten)."""

    def __init__(self, on_key):
        self.on_key = on_key
        self.thread_id = None
        self._proc = HOOKPROC(self._cb)
        self._t = threading.Thread(target=self._loop, daemon=True, name="KeyHook")

    def start(self):
        self._t.start()

    def _cb(self, code, wparam, lparam):
        if code >= 0 and wparam in (WM_KEYDOWN, WM_SYSKEYDOWN):
            k = ctypes.cast(lparam, ctypes.POINTER(KBDLLHOOKSTRUCT)).contents
            if not (k.flags & LLKHF_INJECTED):
                try:
                    shift = bool(user32.GetAsyncKeyState(VK["SHIFT"]) & 0x8000)
                    self.on_key(k.vkCode, shift)
                except Exception:
                    pass
        return user32.CallNextHookEx(None, code, wparam, lparam)

    def _loop(self):
        self.thread_id = kernel32.GetCurrentThreadId()
        hook = user32.SetWindowsHookExW(WH_KEYBOARD_LL, self._proc, kernel32.GetModuleHandleW(None), 0)
        msg = wintypes.MSG()
        while user32.GetMessageW(ctypes.byref(msg), None, 0, 0) > 0:
            user32.TranslateMessage(ctypes.byref(msg))
            user32.DispatchMessageW(ctypes.byref(msg))
        user32.UnhookWindowsHookEx(hook)

    def stop(self):
        if self.thread_id:
            user32.PostThreadMessageW(self.thread_id, WM_QUIT, 0, 0)


class WarframeGame:
    """Das `game`-Objekt für runner.Runner unter Windows."""

    def __init__(self, ocr, abort_event, key_queue, notify, shot_dir=None, move_tolerance=40):
        self.ocr_engine, self.abort, self.keys, self.notify = ocr, abort_event, key_queue, notify
        self.shot_dir = shot_dir
        self.move_tol = move_tolerance
        self.hwnd = find_warframe()
        if not self.hwnd:
            raise RuntimeError("Warframe-Fenster nicht gefunden. Ist das Spiel offen?")
        self.left, self.top, self.width, self.height = client_rect(self.hwnd)
        self.expected = cursor_pos()
        self._lock = threading.Lock()
        self._watch = True
        threading.Thread(target=self._mouse_watch, daemon=True, name="MouseWatch").start()

    # --- Sicherheit -----------------------------------------------------------------
    def _mouse_watch(self):
        while self._watch:
            with self._lock:
                ex = self.expected
            x, y = cursor_pos()
            if ex and (abs(x - ex[0]) > self.move_tol or abs(y - ex[1]) > self.move_tol):
                self.abort.set()
            time.sleep(0.05)

    def close(self):
        self._watch = False

    def check(self):
        from .runner import Aborted
        if self.abort.is_set():
            raise Aborted()
        if not self._front():
            time.sleep(0.5)
            if not self._front():
                self.abort.set()
                raise Aborted("Warframe ist nicht mehr im Vordergrund")

    def _front(self):
        fg = user32.GetForegroundWindow()
        return fg == self.hwnd or (fg and _process_name(fg).startswith("warframe"))

    def wait(self, sec):
        end = time.time() + sec
        while time.time() < end:
            self.check()
            time.sleep(0.05)

    def focus(self):
        user32.ShowWindow(self.hwnd, 9)  # SW_RESTORE
        user32.SetForegroundWindow(self.hwnd)
        time.sleep(0.8)

    # --- Bild ------------------------------------------------------------------------
    def capture(self):
        import mss
        from PIL import Image
        self.left, self.top, self.width, self.height = client_rect(self.hwnd)
        with mss.mss() as s:
            shot = s.grab({"left": self.left, "top": self.top, "width": self.width, "height": self.height})
        img = Image.frombytes("RGB", shot.size, shot.bgra, "raw", "BGRX")
        if img.getextrema() in (((0, 0), (0, 0), (0, 0)),):
            raise RuntimeError("Bildschirmaufnahme ist schwarz. Stell Warframe auf 'Randloses Vollbild' oder 'Fenster'.")
        return img

    def ocr(self, img):
        return self.ocr_engine.words(img)

    def ocr_crop(self, img, box, **kw):
        from .ocr import crop_words
        return crop_words(self.ocr_engine, img, box, **kw)

    def save_shot(self, img, tag):
        if self.shot_dir:
            try:
                img.save(os.path.join(self.shot_dir, f"{tag}.jpg"), quality=70)
            except OSError:
                pass

    # --- Eingaben (nur Menü-Beschriftungen, eingerichtete Punkte, Scrollrad, Esc) -------------
    def _move(self, sx, sy):
        sx, sy = int(round(sx)), int(round(sy))
        with self._lock:
            self.expected = (sx, sy)
        user32.SetCursorPos(sx, sy)
        time.sleep(0.12)

    def _click_screen(self, sx, sy):
        self.check()
        self._move(sx, sy)
        _send(_mouse(MOUSEEVENTF_LEFTDOWN))
        time.sleep(0.09)
        _send(_mouse(MOUSEEVENTF_LEFTUP))
        time.sleep(0.15)

    def click_rel_px(self, x, y):
        self._click_screen(self.left + x, self.top + y)

    def click_frac(self, fx, fy):
        self._click_screen(self.left + fx * self.width, self.top + fy * self.height)

    def _scroll_screen(self, sx, sy, ticks):
        self.check()
        self._move(sx, sy)
        for _ in range(abs(ticks)):
            _send(_mouse(MOUSEEVENTF_WHEEL, 120 if ticks > 0 else -120))
            time.sleep(0.06)

    def scroll_px(self, x, y, ticks):
        self._scroll_screen(self.left + x, self.top + y, ticks)

    def scroll_frac(self, fx, fy, ticks):
        self._scroll_screen(self.left + fx * self.width, self.top + fy * self.height, ticks)

    def key_esc(self):
        self.check()
        _send(_key(0x01))
        time.sleep(0.06)
        _send(_key(0x01, up=True))

    def prompt(self, msg):
        """Auf echten Tastendruck warten: F9 = weiter, F7 = überspringen, Esc = Abbruch."""
        from .runner import Aborted
        self.notify(msg)
        beep("ask")
        while not self.keys.empty():
            self.keys.get_nowait()
        with self._lock:
            self.expected = None  # Maus darf jetzt bewegt werden
        while True:
            if self.abort.is_set():
                raise Aborted()
            try:
                k = self.keys.get(timeout=0.2)
            except Exception:
                continue
            if k in ("F9", "F7"):
                time.sleep(0.6)
                with self._lock:
                    self.expected = cursor_pos()
                if user32.GetForegroundWindow() != self.hwnd:
                    self.focus()
                return "go" if k == "F9" else "skip"
