"""Texterkennung: Windows-OCR (eingebaut in Windows 10/11, deutsches Sprachpaket) oder Tesseract.

Beide liefern Wörter mit Position: [{"t", "x", "y", "w", "h"}] in Pixeln des Originalbilds.
"""
from __future__ import annotations

import asyncio
import os
import shutil

from PIL import Image, ImageOps


def prepare(img: Image.Image, scale: float, invert: bool) -> Image.Image:
    """Warframe zeigt helle Schrift auf dunklem Grund: vergrößern, graustufen, optional invertieren."""
    g = img.convert("L")
    if scale and abs(scale - 1) > 0.01:
        g = g.resize((int(g.width * scale), int(g.height * scale)), Image.LANCZOS)
    g = ImageOps.autocontrast(g, cutoff=1)
    if invert:
        g = ImageOps.invert(g)
    return g


class WindowsOcr:
    name = "Windows-OCR"

    def __init__(self, lang="de-DE", scale=None, invert=False):
        from winrt.windows.globalization import Language
        from winrt.windows.media.ocr import OcrEngine
        self._OcrEngine = OcrEngine
        engine = None
        if OcrEngine.is_language_supported(Language(lang)):
            engine = OcrEngine.try_create_from_language(Language(lang))
        if engine is None:
            engine = OcrEngine.try_create_from_user_profile_languages()
        if engine is None:
            raise RuntimeError("Windows-Texterkennung nicht verfügbar. Bitte in Windows unter Einstellungen > Zeit und Sprache > "
                               "Sprache das Paket Deutsch mit 'Optische Zeichenerkennung' installieren.")
        self.engine = engine
        self.lang = engine.recognizer_language.language_tag
        self.max_dim = int(OcrEngine.max_image_dimension)
        self.scale, self.invert = scale, invert

    def words(self, img: Image.Image):
        scale = self.scale or 2.5
        # Windows-OCR verarbeitet höchstens max_dim Pixel (~2600). Statt die ganze Seite dafür zu
        # verkleinern (dann gehen die kleinen Anzahl-Plaketten verloren), in Kacheln lesen.
        return tiled_words(self._words_once, img, scale, self.max_dim)

    def _words_once(self, img: Image.Image, scale: float):
        scale = min(scale, self.max_dim / max(img.size))
        if min(img.size) * scale < 40:  # Windows-OCR braucht etwas Fläche: Rand ergänzen
            pad = Image.new("RGB", (max(img.width, 60), max(img.height, 40)), (0, 0, 0))
            pad.paste(img, (0, 0))
            img = pad
        g = prepare(img, scale, self.invert).convert("RGBA")
        from winrt.windows.graphics.imaging import BitmapAlphaMode, BitmapPixelFormat, SoftwareBitmap
        r, gg, b, a = g.split()
        bgra = Image.merge("RGBA", (b, gg, r, a)).tobytes()
        bmp = SoftwareBitmap.create_copy_from_buffer(bgra, BitmapPixelFormat.BGRA8, g.width, g.height, BitmapAlphaMode.PREMULTIPLIED)

        async def run():
            return await self.engine.recognize_async(bmp)

        res = asyncio.run(run())
        out = []
        for line in res.lines:
            for w in line.words:
                rc = w.bounding_rect
                out.append({"t": w.text, "x": round(rc.x / scale, 1), "y": round(rc.y / scale, 1),
                            "w": round(rc.width / scale, 1), "h": round(rc.height / scale, 1)})
        return out


def tiled_words(read, img: Image.Image, scale: float, max_dim: int, overlap: int = 220):
    """Bild in überlappende Kacheln teilen, sodass jede nach dem Vergrößern unter max_dim bleibt.
    read(kachel, scale) -> Wörter in Kachel-Koordinaten. Ein Wort zählt nur in der Kachel, in deren
    Kernbereich (Kachel ohne halbe Überlappung) seine Mitte liegt: so gibt es keine Doppelten."""
    limit = int(max_dim / scale) - 8
    if max(img.size) <= limit:
        return read(img, scale)

    def cuts(total):
        if total <= limit:
            return [(0, total)]
        n = 1
        while (total + (n - 1) * overlap) / n > limit:
            n += 1
        step = (total - overlap) / n
        return [(int(round(i * step)), min(total, int(round(i * step + step + overlap)))) for i in range(n)]

    out = []
    xs, ys = cuts(img.width), cuts(img.height)
    for xi, (x1, x2) in enumerate(xs):
        for yi, (y1, y2) in enumerate(ys):
            core_x1 = x1 + (overlap / 2 if xi > 0 else 0)
            core_x2 = x2 - (overlap / 2 if xi < len(xs) - 1 else 0)
            core_y1 = y1 + (overlap / 2 if yi > 0 else 0)
            core_y2 = y2 - (overlap / 2 if yi < len(ys) - 1 else 0)
            for w in read(img.crop((x1, y1, x2, y2)), scale):
                cx, cy = w["x"] + x1 + w["w"] / 2, w["y"] + y1 + w["h"] / 2
                if core_x1 <= cx < core_x2 and core_y1 <= cy < core_y2:
                    out.append(dict(w, x=round(w["x"] + x1, 1), y=round(w["y"] + y1, 1)))
    return out


def crop_words(engine, img, box, scale=3.0, invert=True):
    """Kleinen Ausschnitt (z. B. Anzahl-Plakette) stark vergrößert lesen. box = (x1, y1, x2, y2)."""
    x1, y1, x2, y2 = [int(round(v)) for v in box]
    x1, y1 = max(0, x1), max(0, y1)
    x2, y2 = min(img.width, x2), min(img.height, y2)
    if x2 - x1 < 4 or y2 - y1 < 4:
        return []
    part = img.crop((x1, y1, x2, y2))
    old = (engine.scale, engine.invert)
    engine.scale, engine.invert = scale, invert
    try:
        ws = engine.words(part)
    finally:
        engine.scale, engine.invert = old
    return [dict(w, x=round(w["x"] + x1, 1), y=round(w["y"] + y1, 1), src="badge") for w in ws]


class TesseractOcr:
    name = "Tesseract"

    def __init__(self, cmd=None, lang="deu", scale=None, invert=True):
        import pytesseract
        self.pt = pytesseract
        cmd = cmd or shutil.which("tesseract") or r"C:\Program Files\Tesseract-OCR\tesseract.exe"
        if not os.path.exists(cmd) and not shutil.which(cmd):
            raise RuntimeError("Tesseract nicht gefunden")
        pytesseract.pytesseract.tesseract_cmd = cmd
        self.lang, self.scale, self.invert = lang, scale, invert

    def words(self, img: Image.Image):
        scale = self.scale or (2.0 if img.height < 1300 else 1.4)
        g = prepare(img, scale, self.invert)
        d = self.pt.image_to_data(g, lang=self.lang, config="--psm 11", output_type=self.pt.Output.DICT)
        out = []
        for i, t in enumerate(d["text"]):
            t = (t or "").strip()
            if not t or float(d["conf"][i]) < 30:
                continue
            out.append({"t": t, "x": round(d["left"][i] / scale, 1), "y": round(d["top"][i] / scale, 1),
                        "w": round(d["width"][i] / scale, 1), "h": round(d["height"][i] / scale, 1)})
        return out


def make_ocr(cfg):
    """Engine nach Konfiguration ("auto": Windows-OCR, sonst Tesseract)."""
    want = (cfg.get("ocr") or "auto").lower()
    errors = []
    if want in ("auto", "windows"):
        try:
            return WindowsOcr(cfg.get("ocr_lang", "de-DE"), cfg.get("ocr_scale"), cfg.get("ocr_invert", False))
        except Exception as e:
            errors.append(str(e))
    if want in ("auto", "tesseract"):
        try:
            return TesseractOcr(cfg.get("tesseract_cmd"), cfg.get("tesseract_lang", "deu"), cfg.get("ocr_scale"), True)
        except Exception as e:
            errors.append(str(e))
    raise RuntimeError(" / ".join(errors) or "Keine Texterkennung verfügbar")
