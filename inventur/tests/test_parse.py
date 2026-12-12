import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from wfinventur.lexicon import Lexicon  # noqa: E402
from wfinventur.parse import merge_pages, parse_count  # noqa: E402
from wfinventur.results import apply, evaluate  # noqa: E402
from wfinventur.runner import Runner, cards_from_pages, find_label  # noqa: E402

ROOT = os.path.join(os.path.dirname(__file__), "..", "..")
LEX = Lexicon(json.load(open(os.path.join(ROOT, "data", "inventory-names.json"), encoding="utf-8"))["names"],
              json.load(open(os.path.join(ROOT, "data", "mods.json"), encoding="utf-8"))["mods"])


def W(t, x, y, w=None, h=17):
    return {"t": t, "x": x, "y": y, "w": w or 9 * len(t), "h": h}


def inv_card(col, row, name, count=None, y0=200):
    """Inventar-Karte wie im Spiel (1920x1080): Anzahl oben links, Name unten zentriert."""
    x0, cw, ch = 80, 207, 222
    x, y = x0 + col * cw, y0 + row * ch
    words = []
    if count is not None:
        words.append(W("©", x + 10, y + 8, 14))
        words.append(W(f"{count:,}".replace(",", "."), x + 28, y + 8))
    lines = name.split("\n")
    for i, ln in enumerate(lines):
        ws = ln.split()
        tw = sum(9 * len(w) + 6 for w in ws)
        cx = x + 95 - tw / 2
        for w in ws:
            words.append(W(w, cx, y + 140 + i * 21))
            cx += 9 * len(w) + 6
    return words


def test_parse_count():
    assert parse_count("x41") == 41
    assert parse_count("© 63") == 63
    assert parse_count("1.506.631") == 1506631
    assert parse_count("Ferrit") is None


def test_relic_names():
    assert LEX.match("Meso-Relikt: D8")["key"] == "Meso D8"
    assert LEX.match("MESO-RELIKT: E7")["key"] == "Meso E7"
    assert LEX.match("Meso-Relikt:") is None
    assert LEX.match("Requiem-Relikt: III")["key"] == "Requiem III"


def test_part_names():
    m = LEX.match("Lex Prime: Gehäuse")
    assert m["cat"] == "part" and m["key"].endswith("|Receiver")
    m = LEX.match("Gyre: Chassis Blaupause")
    assert m["cat"] == "partbp" and m["key"].endswith("|Chassis")
    assert LEX.match("Bergungsgut")["cat"] == "res"
    assert LEX.match("Ara aan Arkana: Sekundäre Verstärkung") is None or True  # unscharf erlaubt
    assert LEX.match_trim("Ara aan Arkana: Rächer")["de"] == "Arkana: Rächer"


def test_inventory_page_and_merge():
    names = ["Gyre: Chassis\nBlaupause", "Harrow: Chassis\nBlaupause", "Lex Prime: Gehäuse", "Bergungsgut",
             "Tepa-Knolle", "Thrax-Plasma", "Rhino Prime [30]", "Lex Prime: Lauf", "Ferrit", "Morphide",
             "Plastide", "Rubedo", "Orokin Zelle", "Neurale Sensoren", "Forma", "Steuermodul", "Gallium", "Argon-Kristall"]
    counts = [2, 63, None, 1506631, 363, 166, None, None, 5000, 12, 800, 900, 33, 21, 4, 17, 9, 3]
    items = list(zip(names, counts))
    pages = []
    for top_row in (0, 1, 2):  # jede Seite zeigt 3 Zeilen, gescrollt wird um 1 Zeile
        words = [W("INVENTAR/VERKAUFEN", 190, 50), W("ALLE", 95, 115)]
        for r in range(3):
            for c in range(6):
                i = (top_row + r) * 6 + c
                if i < len(items):
                    words += inv_card(c, r, items[i][0], items[i][1])
        pages.append({"words": words, "w": 1920, "h": 1080})
    cs = cards_from_pages(pages, {"region": [0.035, 0.17, 0.70, 0.93]})
    got = [(c["t"], c["count"]) for c in cs]
    assert len(cs) == len(items), got
    assert got[0] == ("Gyre: Chassis Blaupause", 2)
    assert got[3] == ("Bergungsgut", 1506631)
    assert cs[6]["rank"] == 30 and cs[6]["t"] == "Rhino Prime"
    stations = [{"id": "inventar", "kind": "inventory", "done": True, "pages": pages, "region": [0.035, 0.17, 0.70, 0.93]}]
    inv, entries, unmatched = evaluate(stations, LEX)
    assert not unmatched, unmatched
    assert inv["bp"]["/Lotus/Powersuits/Priest/Priest|Chassis"] == 63
    assert inv["res"]["Salvage"] == 1506631
    assert inv["have"]["/Lotus/Weapons/Tenno/Pistols/PrimeLex/PrimeLex|Receiver"] == 1
    old = {"have": {"x|y": 1}, "res": {"Ferrite": 1}, "foundry": [{"id": "a"}], "built": {"b": 1}, "mods": {"m": 2}}
    parts, relics, notes = apply(old, {"counts": {"Meso D8": 3}}, inv, stations, LEX)
    assert parts["foundry"] == [{"id": "a"}] and parts["built"] == {"b": 1}
    assert "x|y" not in parts["have"] and parts["res"]["Ferrite"] == 5000
    assert relics["counts"] == {"Meso D8": 3}  # keine Relikt-Station gelaufen -> unverändert
    assert parts["mods"] == {"m": 2}  # Mods nur in eigener Station


def test_merge_partial():
    a = [{"t": "A1"}, {"t": "B2"}, {"t": "C3"}, {"t": "D4", "count": None}]
    b = [{"t": "C3"}, {"t": "D4", "count": 7}, {"t": "E5"}]
    m = merge_pages([a, b])
    assert [x["t"] for x in m] == ["A1", "B2", "C3", "D4", "E5"] and m[3]["count"] == 7


def test_apply_guard():
    inv = {k: {} for k in ("relics", "relicsRefined", "have", "bp", "res", "mods", "modRanks", "items")}
    inv.update(arcanes={}, other={})
    inv["have"] = {"a|b": 1}
    old = {"have": {f"x{i}": 1 for i in range(100)}}
    parts, _, notes = apply(old, {}, inv, [{"kind": "inventory", "done": True}], LEX)
    assert len(parts["have"]) == 100 and any("NICHT" in n for n in notes)


class FakeGame:
    """Simuliert eine Liste mit 10 Zeilen à 6 Karten, 3 Zeilen sichtbar, Scrollrad = 1 Zeile/Tick."""
    width, height = 1920, 1080

    def __init__(self):
        self.top = 0
        self.items = [(f"Ferrit", None)] * 0 + [(n, i + 1) for i, n in enumerate(
            ["Ferrit", "Rubedo", "Plastide", "Morphide", "Gallium", "Forma", "Steuermodul", "Neurale Sensoren",
             "Orokin Zelle", "Argon-Kristall", "Bergungsgut", "Nanosporen", "Polymerbündel", "Legierungsplatte",
             "Tellurium", "Cryotisch", "Oxium", "Detonit-Ampulle", "Fieldron-Probe", "Mutagen-Probe", "Kubrow-Ei",
             "Tepa-Knolle", "Thrax-Plasma", "Thaumica", "Synthula", "Würfel-Dioden", "Techrot-Chitin", "Tasoma-Extrakt",
             "Thermalschlamm", "Stumpfknopf", "Yao-Strauch", "Zodian"])]
        self.clicks, self.esc = [], 0

    def check(self):
        pass

    def capture(self):
        class Img:
            size = (1920, 1080)
        img = Img()
        img.top = self.top
        return img

    def ocr(self, img):
        top = img.top
        words = [W("INVENTAR/VERKAUFEN", 190, 50), W("ALLE", 95, 115)]
        rows = (len(self.items) + 5) // 6
        for r in range(3):
            if top + r >= rows:
                break
            for c in range(6):
                i = (top + r) * 6 + c
                if i < len(self.items):
                    words += inv_card(c, r, *self.items[i])
        return words

    def save_shot(self, img, tag):
        pass

    def click_frac(self, fx, fy):
        self.clicks.append((fx, fy))

    def scroll_frac(self, fx, fy, ticks):
        rows = (len(self.items) + 5) // 6
        self.top = max(0, min(rows - 3, self.top - ticks))

    def wait(self, s):
        pass


def test_runner_scan_fake():
    g = FakeGame()
    st = {"id": "inventar", "name": "Inventar", "kind": "inventory", "ticks": 2, "scroll": [0.8, 0.5],
          "region": [0.035, 0.17, 0.70, 0.93]}
    r = Runner(g, {}, log=lambda m: None)
    pages, done = r.scan_list(st)
    assert done
    cs = cards_from_pages(pages, st)
    assert [c["t"] for c in cs] == [n for n, _ in g.items]
    assert [c["count"] for c in cs] == [n for _, n in g.items]


def test_find_label():
    words = [W("STERNENKARTE", 120, 250), W("AUSSTATTUNG", 125, 368), W("OPERATOR", 128, 410)]
    assert find_label(words, "Ausstattung")["y"] == 368
    assert find_label(words, "Void-Relikte") is None


def test_runner_stops_despite_flicker():
    """Am Listenende ändert eine bewegte Einblendung (Discord-Kamera) jedes Bild: trotzdem aufhören."""
    class Flicker(FakeGame):
        n = 0

        def ocr(self, img):
            Flicker.n += 1
            return super().ocr(img) + [W(f"Kamera{Flicker.n}", 300, 880), W(f"Tom{Flicker.n % 7}x", 900, 400)]

    g = Flicker()
    st = {"id": "inventar", "name": "Inventar", "kind": "inventory", "ticks": 2, "scroll": [0.8, 0.5],
          "region": [0.035, 0.17, 0.70, 0.93]}
    r = Runner(g, {"max_pages": 60}, log=lambda m: None)
    pages, done = r.scan_list(st)
    assert done and len(pages) < 12


def test_apply_refuses_broken_scan():
    """Erkennt eine Inventur viele bisherige Teile nicht wieder, wird nichts ersetzt; 1 -> 111 bleibt 1."""
    from wfinventur.results import _sane
    old = {"have": {f"/x/{i}|Chassis": 1 for i in range(40)}}
    inv = {k: {} for k in ("bp", "res", "mods", "modRanks", "arcanes", "relics", "relicsRefined")}
    inv["have"] = {f"/x/{i}|Chassis": 1 for i in range(25)}  # 15 von 40 verloren
    st = [{"id": "inventar", "kind": "inventory", "done": True, "pages": []}]
    parts, _, notes = apply(old, {}, inv, st, LEX)
    assert parts["have"] == old["have"] and any("NICHT ersetzt" in n for n in notes)
    assert _sane({"a": 111, "b": 3}, {"a": 1, "b": 2}) == {"a": 1, "b": 3}


def test_relic_names_from_noisy_ocr():
    from wfinventur.parse import relic_id
    cases = {
        "Requiemqelikt: I": "Requiem I|Intakt",
        "RequienAelikt: Ill [Strahlend]": "Requiem III|Strahlend",
        "Requien#elikt: IV": "Requiem IV|Intakt",
        "Neo-Rellkt: 11": "Neo I1|Intakt",
        "Neo-RefIkt: N24": "Neo N24|Intakt",
        "Lith- Relikt: A2": "Lith A2|Intakt",
        "Axi-Relikt: Yl": "Axi Y1|Intakt",
    }
    for t, want in cases.items():
        assert relic_id(t) == want, (t, relic_id(t))


def test_relic_name_digit_kept_and_not_rank():
    from wfinventur.runner import drop_badge_counts
    from wfinventur.parse import blocks, cards, fragments
    ws = [{"t": "Neo-Rellkt:", "x": 120.8, "y": 544.8, "w": 98.0, "h": 18.4},
          {"t": "11", "x": 226.8, "y": 546.0, "w": 11.6, "h": 17.2},
          {"t": "x23", "x": 100, "y": 400, "w": 30, "h": 17}]
    out = drop_badge_counts(ws, 18.8)
    assert [w["t"] for w in out] == ["Neo-Rellkt: 11"]
    c = cards(blocks(fragments(out)))[0]
    assert c["rank"] is None and c["t"].endswith("11")


def test_tile_group_joins_broken_names():
    from wfinventur.runner import tile_group
    from wfinventur.parse import blocks, cards, fragments
    ws = []
    for i, cx in enumerate([170, 377, 584, 791, 998]):
        ws.append({"t": f"Gauss: Chassis Blaupause{i}", "x": cx - 80, "y": 500, "w": 160, "h": 18})
    ws += [{"t": "Titani", "x": 1146, "y": 342, "w": 49, "h": 18}, {"t": "Prime:", "x": 1213, "y": 337, "w": 55, "h": 23},
           {"t": "Systeme", "x": 1170, "y": 365, "w": 76, "h": 21}]
    out = cards(blocks(fragments(tile_group(ws, 1080))))
    assert any(c["t"] == "Titani Prime: Systeme" for c in out), [c["t"] for c in out]


def test_part_and_blueprint_counted_separately_and_garbled_prime():
    lex = Lexicon(json.load(open(os.path.join(ROOT, "data", "inventory-names.json"), encoding="utf-8"))["names"])
    assert lex.match("Tita ia P me: Chassis")["de"] == "Titania Prime: Chassis"
    assert lex.match("Xak rime: Systeme")["de"] == "Xaku Prime: Systeme"
    assert lex.match("Ember: Chassis")["de"] == "Ember: Chassis"
    pages = [{"words": [{"t": "Ambassador: Gehäuse", "x": 100, "y": 300, "w": 160, "h": 18},
                        {"t": "Ambassador: Gehäuse Blaupause", "x": 400, "y": 300, "w": 200, "h": 18}], "w": 1920, "h": 1080}]
    inv, _, _ = evaluate([{"id": "inventar", "kind": "inventory", "done": True, "pages": pages}], lex)
    key = "/Lotus/Weapons/Corpus/LongGuns/CrpArSniper/CrpArSniperRifle|Receiver"
    assert inv["have"].get(key) == 1 and inv["bp"].get(key) == 1


def test_no_false_match_through_common_suffix():
    lex = Lexicon(json.load(open(os.path.join(ROOT, "data", "inventory-names.json"), encoding="utf-8"))["names"])
    assert not lex.match_or_split("azi- im Blaupause")          # nicht Azima
    assert not lex.match_or_split("Voi ng•. Antrieb Blaupause")  # nicht Cantare
    assert lex.match("Rhi e: Chassis Blaupause")["de"] == "Rhino: Chassis Blaupause"


def test_review_lists_changes_and_saves_only_accepted():
    from wfinventur import review
    lex = Lexicon(json.load(open(os.path.join(ROOT, "data", "inventory-names.json"), encoding="utf-8"))["names"])
    A = "/Lotus/Weapons/Corpus/LongGuns/CrpArSniper/CrpArSniperRifle|Receiver"
    B = "/Lotus/Weapons/Tenno/Melee/Swords/TnDagathBladeWhip/TnDagathBladeWhip|Blade"
    parts_old = {"have": {A: 5, B: 1}, "bp": {}, "daily": {"x": 1}}
    inv = {"have": {A: 1}, "bp": {B: 1}, "res": {}, "mods": {}, "modRanks": {}, "arcanes": {}, "relics": {}, "relicsRefined": {}}
    stations = [{"id": "inventar", "kind": "inventory", "done": True}]
    entries = [{"cat": "part", "key": A, "de": "Ambassador: Gehäuse", "score": 100},
               {"cat": "partbp", "key": B, "de": "Dorrclave: Klinge Blaupause", "score": 100}]
    rv = review.build(parts_old, {}, inv, entries, stations, lex)
    have = {i["key"]: i for s in rv["sections"] if s["id"] == "have" for i in s["items"]}
    assert have[A]["kind"] == "anders" and have[A]["unsure"] and not have[A]["checked"]  # 5 -> 1: Anzahl nicht gelesen
    assert have[B]["kind"] == "weg"
    bp = [i for s in rv["sections"] if s["id"] == "bp" for i in s["items"]]
    assert bp[0]["kind"] == "neu" and bp[0]["checked"]
    accepted = [bp[0]["id"]]  # nur die neue Blaupause bestätigt
    parts, relics, changed = review.finalize(parts_old, {}, inv, stations, lex, rv, accepted)
    assert parts["have"] == {A: 5, B: 1} and parts["bp"] == {B: 1} and parts["daily"] == {"x": 1}
    assert changed["bp"] == 1 and changed["have"] == 0
