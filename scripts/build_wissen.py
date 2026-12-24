"""Daten der Themenseiten Arkanas, Gegner und Bosse (app/themen-*.js).

Schreibt vier Dateien, zwei davon beschreibt scripts/wissen_sammeln.py (kompakt, werden erst beim Öffnen einer Themenseite geladen):
  data/wissen-arkana.json   {"source", "packs": [[Name, [gewöhnlich, ungewöhnlich, selten, legendär]]],
                             "arc": {Arkana-ID wie in arcanes.json: {"s0": [Wirkung Rang 0], "s": [Wirkung max. Rang], "v": Vosfor,
                               "p": [[Paket-Nr., Chance je Zug in %]], "src": [Quelle ...]}}}
                             Quelle: {"k": Art, "t": Text, "c": Chance %, "x": Anzahl, "rot": Rotation, "n": SolNode, "g": Gegner (engl.),
                                      "st": Ansehen, "rk": Rang, "hard": 1}
  data/wissen-gegner.json   {"source", "loot": [[Art, Verweis, Name]], "en": {Englischer Name: {"de", "f": Fraktion, "h", "a", "s", "img",
                               "sc": Scans, "pl": [Planeten], "txt": Beschreibung, "boss": [SolNode], "ml": [[Loot-Nr., %]], "rl": [...]}}}

Quellen: offizielle Drop-Tabelle über WFCD/warframe-drop-data, warframe-public-export-plus (Spieldaten und deutsche Texte),
npm @wfcd/items (Bilder), scripts/wiki_vendors.json (Händler mit eigener Währung, Wiki).
Läuft in der wöchentlichen Action nach build_items.py und build_arcanes.py (liest deren Ausgabe). Aufruf: python scripts/build_wissen.py [daten-ordner]
"""
import collections
import io
import json
import re
import sys
import tarfile
import urllib.request

import wissen_sammeln

DROPS = "https://raw.githubusercontent.com/WFCD/warframe-drop-data/main/data/all.json"
EXPORT = "https://registry.npmjs.org/warframe-public-export-plus/latest"
ITEMS = "https://registry.npmjs.org/@wfcd/items/latest"

# ---------- Laden ----------


def get(url):
    with urllib.request.urlopen(url, timeout=300) as r:
        return r.read()


def package(url, wanted):
    """Ausgewählte JSON-Dateien aus einem npm-Paket: {Dateiname ohne .json: Inhalt}."""
    meta = json.loads(get(url))
    out = {}
    with tarfile.open(fileobj=io.BytesIO(get(meta["dist"]["tarball"])), mode="r:gz") as tar:
        for m in tar:
            base = m.name.rsplit("/", 1)[-1]
            if base.endswith(".json") and wanted(m.name):
                out[base[:-5]] = json.load(tar.extractfile(m))
    return meta["version"], out


# ---------- Texte ----------
SMALL = {"Der", "Die", "Das", "Des", "Dem", "Den", "Von", "Vom", "Zu", "Zum", "Zur", "Im", "In", "Und", "An", "Am", "Auf", "Bis"}


def nice(s):
    """'ÜBERLEBEN' -> 'Überleben', 'KHUFU GESANDTER' -> 'Khufu Gesandter'; Artikel in der Mitte klein."""
    s = re.sub(r"\s+", " ", s or "").strip()
    if s.isupper() and len(s) > 4:
        w = s.title().split(" ")
        s = " ".join(x.lower() if i and x in SMALL else x for i, x in enumerate(w))
    return s


def clean(s):
    s = re.sub(r"<[^>]*>", "", (s or "").replace("\\n", " ").replace("\r", " ").replace("\n", " "))
    return re.sub(r"\s+", " ", s).strip()


# ---------- Fraktionen ----------
RK = {
    "RK_GRINEER_FACTION": "GRINEER", "RK_GRINEER_KUVA_FACTION": "KUVA", "RK_CORPUS_FACTION": "CORPUS", "RK_CORPUS_AMALGAM_FACTION": "AMALGAM",
    "RK_INFESTED_FACTION": "INFESTED", "RK_INFESTED_DEIMOS_FACTION": "DEIMOS", "RK_OROKIN_FACTION": "OROKIN", "RK_SENTIENT_FACTION": "SENTIENT",
    "RK_NARMER_FACTION": "NARMER", "RK_MITW_FACTION": "MURMUR", "RK_ZARIMAN_FACTION": "ZARIMAN", "RK_LASRIA_FACTION": "SCALDRA",
    "RK_PROTOINFESTED_FACTION": "TECHROT", "RK_OROKIN_EMPIRE_FACTION": "ANARCH",
}
FAC = {"Grineer": "GRINEER", "Corpus": "CORPUS", "Infestation": "INFESTED", "Infested": "INFESTED", "Orokin": "OROKIN", "Sentient": "SENTIENT",
       "Narmer": "NARMER", "NarmerVeil": "NARMER", "MITW": "MURMUR", "Duviri": "DUVIRI", "Scaldra": "SCALDRA", "Techrot": "TECHROT", "Anarch": "ANARCH",
       "Orokin Empire": "ANARCH", "OrokinEmpire": "ANARCH", "Stalker": "STALKER"}

# ---------- Quellen der Arkanas ----------
# Offizielle deutsche Namen, soweit es sie gibt (Spieltexte); Rest sinngemäß.
OBJECTIVE = {
    "Arbitrations": ("arbi", "Schiedsgericht"),
    "Deep Archimedea Silver Rewards": ("archi", "Tiefe Archimede, Silber-Belohnung"),
    "Deep Archimedea Gold Rewards": ("archi", "Tiefe Archimede, Gold-Belohnung"),
    "Deep Archimedea Legendary Rewards": ("archi", "Tiefe Archimede, legendäre Belohnung"),
    "Temporal Archimedea Silver Rewards": ("tarchi", "Temporale Archimede, Silber-Belohnung"),
    "Temporal Archimedea Gold Rewards": ("tarchi", "Temporale Archimede, Gold-Belohnung"),
    "Temporal Archimedea Legendary Rewards": ("tarchi", "Temporale Archimede, legendäre Belohnung"),
    "Duviri Static Undercroft Portal": ("under", "Gruft-Portal in Duviri"),
    "Nokko: Critter Liberation Rewards": ("nokko", "Nightcap-Auftrag „Critter Liberation“"),
    "Nokko: Corporate Restructuring Rewards": ("nokko", "Nightcap-Auftrag „Corporate Restructuring“"),
    "Nokko: Corporate Restructuring": ("nokko", "Nightcap-Auftrag „Corporate Restructuring“"),
    "Nokko: Weed The Gardens Rewards": ("nokko", "Nightcap-Auftrag „Weed The Gardens“"),
    "The Descendia: Infernum 20 Triple Arcane Rewards": ("desc", "Die Abgründigkeit, Infernum 20"),
    "The Descendia: Infernum 6 and 13 Arcane Rewards": ("desc", "Die Abgründigkeit, Infernum 6 und 13"),
}
# Händler aus scripts/wiki_vendors.json, die Arkanas verkaufen
SHOPS = {"Arbitration Honors": "Vitus-Händler im Schiedsgericht (Relais)", "Archimedean Yonta": "Archimedes Yonta (Chrysalith, Zariman)", "Kaya": "Kaya (Höllvania Central Mall)",
         "Release Vestigial Motes": "Ordis (Drifter Camp)", "Unearth Citrine": "Otak (Necralisk)", "Roathe": "Roathe (Die Abgründigkeit)", "Acrithis": "Acrithis (Duviri)"}
CURRENCY = {"Standing": "Ansehen", "Credits": "Credits"}
# Update 45 (Tau): stehen noch nicht in der Drop-Tabelle, Quelle Wiki (24.12.2026)
FORNAX = ["Melee Scourge", "Shotgun Chipflip", "Secondary Dauntless", "Arcane Transposition"]
# Vosfor je Stück, wo die Spieldaten nichts angeben (Wiki, Module:Arcane/data, 24.12.2026)
VOSFOR = {"Shotgun Chipflip": 12, "Magus Aggress": 18, **{n: 24 for n in (
    "Melee Scourge", "Magus Phase", "Primary Darkshot", "Secondary Dauntless", "Secondary Targe", "Arcane Barricade", "Arcane Excision", "Arcane Glacier",
    "Arcane Investment", "Arcane Rapport", "Arcane Thermodynamic", "Arcane Transposition")}}
ACOLYTES = {"Angst", "Malice", "Mania", "Misery", "Torment", "Violence"}
NODE_KIND = {"Circulus": "lua", "Tyana Pass": "mirror", "Vesper Strait": "orphix", "Khufu Envoy": "orphix", "Mammon's Prospect": "orphix", "Erato": "orphix"}


def enemy_kind(n):
    if n in ACOLYTES:
        return "acolyte"
    if n.startswith("Eidolon "):
        return "eidolon"
    if "Void Angel" in n:
        return "angel"
    if n.startswith("Thrax"):
        return "thrax"
    if n.startswith("Sister Of Parvos"):
        return "ascension"
    if "Whisper" in n or "Suzerain" in n:
        return "cavia"
    if n.startswith("Hokra"):
        return "hokra"
    if n.startswith("H-09") or n.startswith("Scaldra"):
        return "holl"
    return "enemy"


def strip_enemy(n):
    """'Angst (Level 0 - 100)' -> 'Angst'; auch '(Special)' = gefangener Eidolon."""
    return re.sub(r"\s*\((Level|Special|Capture|Ascension)[^)]*\)", "", n).strip()


def qty(n):
    m = re.match(r"^(\d+)\s?[Xx] (.+)$", n)
    return (int(m[1]), m[2]) if m else (1, n)


def main(out="data"):
    print("Lade Spieldaten …")
    ver, X = package(EXPORT, lambda n: "/supplementals/" not in n and (n.rsplit("/", 1)[-1].startswith("Export") or n.endswith(("dict.de.json", "dict.en.json"))))
    iver, W = package(ITEMS, lambda n: n.endswith(("/Enemy.json", "/Arcanes.json", "/Fish.json", "/Misc.json", "/Resources.json")))
    A = json.loads(get(DROPS))
    de, en = X["dict.de"], X["dict.en"]
    mods = json.load(open(f"{out}/mods.json", encoding="utf-8"))["mods"]
    source = f"offizielle Drop-Tabelle (WFCD/warframe-drop-data), warframe-public-export-plus {ver}, @wfcd/items {iver}"
    dump = lambda name, obj: json.dump({"source": source, **obj}, open(f"{out}/{name}.json", "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
    ctx = Ctx(X, W, A, de, en, mods)
    ctx.arcanes = json.load(open(f"{out}/arcanes.json", encoding="utf-8"))["arcanes"]
    ctx.vendors = json.load(open("scripts/wiki_vendors.json", encoding="utf-8"))["v"]
    geg = gegner(ctx)
    dump("wissen-gegner", geg)
    arc = arkana(ctx)
    for e in arc["arc"].values():  # Verweis nur auf Gegner, die eine Seite haben
        for r in e.get("src", []):
            if r.get("g") and r["g"] not in geg["en"]:
                del r["g"]
    dump("wissen-arkana", arc)
    images = {i["uniqueName"]: i["imageName"] for n in ("Misc", "Resources", "Fish") for i in W.get(n, []) if i.get("imageName")}
    dump("wissen-natur", wissen_sammeln.natur(ctx, images))
    dump("wissen-syndikate", wissen_sammeln.syndikate(ctx, {i["name"].lower(): i["id"] for i in json.load(open(f"{out}/items.json", encoding="utf-8"))["items"]},
                                                        json.load(open(f"{out}/resources.json", encoding="utf-8"))["res"]))
    print(f"{len(arc['arc'])} Arkanas, {len(geg['en'])} Gegner")


class Ctx:
    def __init__(self, X, W, A, de, en, mods):
        self.X, self.W, self.A, self.de, self.en, self.mods = X, W, A, de, en, mods
        self.names = {}      # interne ID -> Textschlüssel
        for n, d in X.items():
            if n.startswith("Export") and isinstance(d, dict):
                for k, v in d.items():
                    if isinstance(v, dict) and isinstance(v.get("name"), str):
                        self.names.setdefault(k, v["name"])
        self.recipes = X["ExportRecipes"]
        # Bauteil -> (Item, Teil wie in farm.json), wie in build_missions.py
        self.owner = {}
        for rec in self.recipes.values():
            item = rec.get("resultType", "")
            iname = en.get(self.names.get(item, ""), "")
            for ing in rec.get("ingredients") or []:
                c = ing["ItemType"]
                cn = en.get(self.names.get(c, ""), "")
                if (c.endswith("Component") or "/Recipes/" in c) and iname and cn.startswith(iname + " "):
                    self.owner.setdefault(c, (item, cn[len(iname) + 1:]))
        # Englischer Name -> deutscher Name (Ressourcen und Gegenstände zuerst)
        self.by_en = {}
        for n in ["ExportResources", "ExportGear", "ExportArcanes", "ExportUpgrades", "ExportWeapons", "ExportWarframes"]:
            for v in X[n].values():
                e = clean(en.get(v.get("name"), ""))
                d = nice(clean(de.get(v.get("name"), "")))
                if e and d:
                    self.by_en.setdefault(e.lower(), d)
        # "Planet/Knoten" (englisch) -> SolNode
        self.node = {}
        for k, r in X["ExportRegions"].items():
            self.node.setdefault((en.get(r["systemName"], ""), en.get(r["name"], "").lower()), k)

    def t(self, key):
        return nice(clean(self.de.get(key) or self.en.get(key) or ""))

    def uid_name(self, uid):
        """Deutscher Name einer internen ID; Blaupausen heißen '<Ergebnis> Blaupause'."""
        if uid in self.names:
            return self.t(self.names[uid])
        rec = self.recipes.get(uid)
        if rec and rec["resultType"] in self.names:
            return f"{self.t(self.names[rec['resultType']])} Blaupause"
        return ""

    def ref(self, uid):
        """Verweis wie in missions.json: '~/…' = Mod, '<Item>|<Teil>' = Bauteil, '<Item>' = Item."""
        if uid.startswith("/Lotus/Upgrades/Mods/"):
            return uid.replace("/Lotus/Upgrades/Mods/", "~/")
        if uid in self.owner:
            return "|".join(self.owner[uid])
        rec = self.recipes.get(uid)
        if rec:
            res = rec["resultType"]
            return "|".join(self.owner[res]) if res in self.owner else res
        return uid if uid.startswith(("/Lotus/Weapons/", "/Lotus/Powersuits/")) else None

    def node_name(self, k):
        r = self.X["ExportRegions"][k]
        return f"{self.t(r['name'])} ({self.t(r['systemName'])})"


# ---------- Arkanas ----------
def arkana(c):
    A, en = c.A, c.en
    # Bei doppelten Namen gewinnt der Eintrag mit Werten; angezeigt wird die ID aus arcanes.json
    names = {x["name"].lower(): x["uniqueName"] for x in sorted(c.W["Arcanes"], key=lambda x: bool(x.get("levelStats"))) if x.get("rarity")}
    src = collections.defaultdict(list)

    def add(item, rec):
        n, name = qty(item)
        uid = names.get(name.lower())
        if not uid:
            return
        rec = {k: v for k, v in rec.items() if v not in (None, "", 0)}
        if n > 1:
            rec["x"] = n
        src[uid].append(rec)

    for planet, nodes in A["missionRewards"].items():
        for node, m in nodes.items():
            hard = "(Hard)" in node or m["gameMode"] == "Hard"
            base = re.sub(r" \((Hard|Caches|Extra)\)", "", node)
            k = c.node.get((planet, base.lower())) or c.node.get((planet + " Proxima", base.lower()))
            mode, text = "mission", (c.node_name(k) if k else f"{base} ({planet})")
            if base in NODE_KIND:
                mode = NODE_KIND[base]
            elif planet == "Duviri":
                tier = re.search(r"Tier (\d)", base)
                mode, text = "circuit", f"Der Rundkurs, Stufe {tier[1]}" if tier else "Der Rundkurs, weitere Stufen"
            elif planet == "Höllvania":
                mode, text = "holl", {"Antivirus Bounty": "Antivirus-Auftrag", "Exterminate: Scaldra": "Auslöschung gegen Scaldra", "Exterminate: Techrot": "Auslöschung gegen Techrot"}.get(base, base)
            elif planet == "Perita":
                mode, text = "perita", f"Die Perita-Rebellion: {base}"
            if "(Caches)" in node:
                text += ", versteckte Lager"
            if "(Extra)" in node:
                text += ", Zusatzbelohnung"
            r = m["rewards"]
            for rot, l in (r.items() if isinstance(r, dict) else [("", r)]):
                for x in l:
                    add(x["itemName"], {"k": mode, "t": text, "c": x["chance"], "rot": rot, "n": k, "hard": 1 if hard else 0})
    for t in A["transientRewards"]:
        name = t["objectiveName"]
        hard = "(Steel Path)" in name
        kind, text = OBJECTIVE.get(name.replace(" (Steel Path)", ""), ("other", name))
        for x in t["rewards"]:
            add(x["itemName"], {"k": kind, "t": text, "c": x["chance"], "rot": x.get("rotation"), "hard": 1 if hard else 0})
    for t in A["modLocations"]:
        for x in t["enemies"]:
            raw, n = x["enemyName"], strip_enemy(x["enemyName"])
            ch = round(float(x["enemyModDropChance"] or 0) * (x["chance"] or 0) / 100, 3)
            text = enemy_de(c, n)
            if "(Special)" in raw:
                text += ", gefangen"
            elif n.startswith("Eidolon "):
                text += ", getötet"
            add(t["modName"], {"k": enemy_kind(n), "t": text, "c": ch, "g": n, "hard": 1 if "Steel Path" in raw else 0})
    for t in A["deimosRewards"]:
        lv = re.search(r"Level (\d+) - (\d+) (.+)", t["bountyLevel"])
        if "Vault" not in t["bountyLevel"]:
            continue
        name = "Isolationsgewölbe" + (" (Arkana-Auftrag)" if "Arcana" in lv[3] else "")
        best = {}
        for rot, l in t["rewards"].items():
            for x in l:
                stage = "Abschluss" if x["stage"] == "Final Stage" else "Etappe " + re.sub(r"[^\d]+.*$", "", re.sub(r"^\D+", "", x["stage"]))
                key = (x["itemName"], stage)
                b = best.setdefault(key, {"k": "vault", "t": f"{name}, Stufe {lv[1]}–{lv[2]}, {stage}", "c": 0, "rots": set()})
                b["c"] = max(b["c"], x["chance"])
                b["rots"].add(rot)
        for (item, _), b in best.items():
            rots = "/".join(sorted(b.pop("rots")))
            add(item, {**b, "rot": "" if rots == "A/B/C" else rots})
    # Händler mit Ansehen: direkt aus den Spieldaten (Rang als Zahl)
    for tag, s in c.X["ExportSyndicates"].items():
        if tag.startswith("RadioLegion"):
            continue
        for f in s.get("favours") or []:
            uid = f["storeItem"].replace("/StoreItems", "", 1)
            if uid in names.values():
                src[uid].append({"k": "syn", "t": c.t(s["name"]), "st": f["standingCost"], "rk": f["requiredLevel"], "syn": tag})
    # Händler mit eigener Währung (und Ansehen, wo die Spieldaten nichts sagen) aus dem Wiki
    for vname, v in c.vendors.items():
        for name, art, cost, _, rank in v["off"]:
            uid = names.get(name.lower()) if art == "Arcane" else None
            if not uid or (v["cur"] == "Standing" and any(r["k"] == "syn" for r in src[uid])) or vname == "Operational Supply":
                continue
            pay = cost if isinstance(cost, dict) else {v["cur"]: cost}
            src[uid].append({"k": "shop", "t": SHOPS.get(vname, vname), "pay": [[n, CURRENCY.get(cur) or c.by_en.get(cur.lower()) or cur] for cur, n in pay.items()],
                             **({"rk": rank} if rank else {})})
    for name in FORNAX:
        if name.lower() in names:
            src[names[name.lower()]] += [{"k": "fornax", "t": "Kopfgelder auf Fornax, Stählerner Pfad", "c": 25, "hard": 1},
                                         {"k": "shop", "t": "Helamek (Elder Rustgarden, Fornax)", "pay": [[5000, "Ansehen"]]}]
    for name in ("Melee Crescendo", "Melee Duplicate"):  # fehlt in der aufbereiteten Drop-Tabelle, Quelle Wiki „Netracells“
        if name.lower() in names:
            src[names[name.lower()]].append({"k": "netra", "t": "Netrazelle", "c": 10})
    # Arkana-Pakete von Loid (und Roathe): drei Züge je Paket, Chance je Seltenheit
    packs, inpack = [], collections.defaultdict(list)
    ORDER = ["COMMON", "UNCOMMON", "RARE", "LEGENDARY"]
    for k, p in c.X["ExportBoosterPacks"].items():
        if "ArcanePack" not in k:
            continue
        w = p["rarityWeightsPerRoll"][0]
        cnt = collections.Counter(x["Rarity"] for x in p["components"])
        packs.append([re.sub(r"^Kollektion: ", "", c.t(p["name"])), [round(w.get(o, 0) * 100, 1) for o in ORDER]])
        for x in p["components"]:
            inpack[x["Item"]].append([len(packs) - 1, round(100 * w.get(x["Rarity"], 0) / cnt[x["Rarity"]], 2)])
    out = {}
    for x in c.arcanes:
        uid = names.get(x["n"].lower())
        if not uid:
            continue
        xa = c.X["ExportArcanes"].get(uid, {})
        e = {}
        if xa.get("distillPointValue") or VOSFOR.get(x["n"]):
            e["v"] = xa.get("distillPointValue") or VOSFOR[x["n"]]
        lv = xa.get("levelStats") or []
        if lv:
            e["s0"], e["s"] = stat_text(c, lv[0]), stat_text(c, lv[-1])
        if inpack.get(uid):
            e["p"] = inpack[uid]
        # Gleiche Quelle mit mehreren Rotationen zu einer Zeile zusammenfassen
        merged = {}
        for r in src.get(uid, []):
            key = (r["k"], r["t"], r.get("hard"), r.get("x"), r.get("rk"))
            m = merged.get(key)
            if not m:
                merged[key] = dict(r)
            else:
                m["c"] = max(m.get("c", 0), r.get("c", 0))
                rots = {*(m.get("rot") or "").split("/"), *(r.get("rot") or "").split("/")} - {""}
                if rots:
                    m["rot"] = "/".join(sorted(rots))
        if merged:
            e["src"] = sorted(merged.values(), key=lambda r: -(r.get("c") or 0))
        out[x["id"]] = e
    return {"packs": packs, "arc": out}


def stat_text(c, entries):
    """Offizieller deutscher Text eines Rangs, Platzhalter |NAME| gefüllt. Die Wiederbelebungs-Zeile bleibt außen vor."""
    def fill(e):
        if not isinstance(e, dict):
            return str(e)
        t = c.de.get(e["tag"]) or c.en.get(e["tag"]) or ""
        sub = {k.lower(): fill(v) for k, v in (e.get("sub") or {}).items()}
        for _ in range(3):
            t = re.sub(r"\|(\w+)\|", lambda m: sub.get(m[1].lower(), m[0]), t)
        if re.fullmatch(r"/Lotus/\S+", t):
            t = c.de.get(t, t)
        return t
    out = []
    for e in entries:
        if "BonusRevive" in e.get("tag", ""):
            continue
        t = fill(e)
        t = re.sub(r"/Lotus/Language/[\w/]+", lambda m: c.de.get(m[0], m[0]), t)
        out.append(re.sub(r"(\d)\.(\d)", r"\1,\2", clean(t)))
    return out


# ---------- Gegner ----------
def enemy_index(c):
    if hasattr(c, "_eidx"):
        return c._eidx
    idx = collections.defaultdict(list)
    for uid, a in c.X["ExportEnemies"]["avatars"].items():
        n = clean(c.en.get(a["name"], ""))
        if n and not a.get("isFrivolous"):
            idx[n].append((uid, a))
    c._eidx = idx
    c._elow = {n.lower(): n for n in idx}
    return idx


def enemy_de(c, n):
    idx = enemy_index(c)
    k = c._elow.get(n.lower())
    fixed = {"Sister Of Parvos": "Schwester von Parvos"}
    return clean(c.de.get(idx[k][0][1]["name"], "")) if k else fixed.get(n, n)


def side(a):
    """Fraktion für Schwächen. Hüllen mehrteiliger Corpus-Bosse (Hyenas, Raptoren) tragen fälschlich das Grineer-Kennwort."""
    rk, own = RK.get(a.get("factionResistanceKeyword")), FAC.get(a["faction"])
    return own if rk == "GRINEER" and own == "CORPUS" else rk or own


def gegner(c):
    X, A = c.X, c.A
    idx = enemy_index(c)
    systems = {s["index"]: c.t(s["name"]) for s in X["ExportSystems"] if s.get("name")}
    # Welche Fraktion kommt auf welchem Planeten vor (gegen veraltete Kodex-Angaben)
    fac_on = collections.defaultdict(set)
    node_fac = {"FC_GRINEER": {"GRINEER", "KUVA"}, "FC_CORPUS": {"CORPUS", "AMALGAM"}, "FC_INFESTATION": {"INFESTED", "DEIMOS"}, "FC_OROKIN": {"OROKIN"},
                "FC_SENTIENT": {"SENTIENT"}, "FC_NARMER": {"NARMER"}, "FC_MITW": {"MURMUR"}, "FC_SCALDRA": {"SCALDRA"}, "FC_TECHROT": {"TECHROT"}}
    for r in X["ExportRegions"].values():
        for fc in {r.get("faction"), r.get("secondaryFaction")}:
            fac_on[r["systemIndex"]] |= node_fac.get(fc, set())
    wf = {}
    for e in c.W["Enemy"]:
        wf.setdefault(e["uniqueName"], e)
    # Boss je Mission
    boss = collections.defaultdict(list)
    ag, av = X["ExportEnemies"]["agents"], X["ExportEnemies"]["avatars"]
    for node, r in X["ExportRegions"].items():
        if r["missionType"] != "MT_ASSASSINATION":
            continue
        for a in (ag.get(r.get("vipAgent"), {}).get("avatarTypes") or {}).values():
            n = clean(c.en.get(av.get(a, {}).get("name"), ""))
            if n and node not in boss[n]:
                boss[n].append(node)
    for n, node in {"Mutalist Alad V": "SolNode705", "Jordas Golem": "SolNode701", "Lieutenant Lech Kril": "SolNode144"}.items():
        if n in idx and node in X["ExportRegions"] and node not in boss[n]:
            boss[n].append(node)

    loot, lidx = [], {}

    def loot_id(kind, ref, name):
        key = (kind, ref or name)
        if key not in lidx:
            lidx[key] = len(loot)
            loot.append([kind, ref, name])
        return lidx[key]

    modref = {m["n"].lower(): (m["id"], m["de"]) for m in c.mods}
    arcref = {}
    for x in c.W["Arcanes"]:
        if x.get("rarity"):
            arcref[x["name"].lower()] = (x["uniqueName"].replace("/Lotus/Upgrades/CosmeticEnhancers/", "~/"), clean(c.de.get(c.names.get(x["uniqueName"], ""), x["name"])))
    bp = {}
    for uid, rec in c.recipes.items():
        res = rec["resultType"]
        nm = clean(c.en.get(c.names.get(res, ""), ""))
        if nm:
            bp.setdefault(f"{nm} Blueprint".lower(), (c.ref(uid), c.uid_name(uid)))
            bp.setdefault(nm.lower(), (c.ref(uid), c.uid_name(uid)))
    ml, rl = collections.defaultdict(dict), collections.defaultdict(dict)
    endo = collections.defaultdict(float)

    def put(table, enemy, i, pct):
        n = c._elow.get(strip_enemy(enemy).lower())
        if n and pct > 0:
            table[n][i] = max(table[n].get(i, 0), round(pct, 3))

    seen_endo = set()
    for t in A["enemyModTables"]:
        dc = float(t["enemyModDropChance"] or 0)
        n = c._elow.get(strip_enemy(t["enemyName"]).lower())
        for m in t["mods"]:
            name = m["modName"]
            pct = dc * (m["chance"] or 0) / 100
            q = re.match(r"^([\d,]+) Endo$", name)
            if q:
                if n and (n, name) not in seen_endo:
                    seen_endo.add((n, name))
                    endo[n] += int(q[1].replace(",", "")) * pct / 100
                continue
            _, base = qty(name)
            if base.lower() in modref:
                put(ml, t["enemyName"], loot_id("m", *modref[base.lower()]), pct)
            elif base.lower() in arcref:
                put(ml, t["enemyName"], loot_id("a", *arcref[base.lower()]), pct)
    for t in A["blueprintLocations"]:
        for x in t["enemies"]:
            ref, name = bp.get(t["itemName"].lower(), (None, c.by_en.get(t["itemName"].lower())))
            if not name:
                continue
            put(rl, x["enemyName"], loot_id("i" if ref else "r", ref or t["itemName"], name), float(x["enemyItemDropChance"] or 0) * (x["chance"] or 0) / 100)
    for t in A["resourceByAvatar"] + A["additionalItemByAvatar"]:
        for x in t["items"]:
            count, base = qty(x["item"])
            base = re.sub(r" (Pack|Bundle)$", "", base) if base.lower() not in c.by_en else base
            if base == "Region Resource":
                continue  # „Planeten-Ressource“ sagt nichts Konkretes
            if base.lower() in modref:
                put(ml, t["source"], loot_id("m", *modref[base.lower()]), x["chance"] or 0)
                continue
            name = c.by_en.get(base.lower())
            if name:
                put(rl, t["source"], loot_id("r", base, name), x["chance"] or 0)

    out = {}
    for n, l in idx.items():
        a0 = [x for x in l if x[1].get("faction") not in ("TENNO", "Tenno", "Prey", "Neutral", "NEUTRAL", "None", "ENEMY", "Dummy", "Special", "Ash", "Garuda", "Red Veil")]
        if not a0:
            continue
        groups = collections.Counter(side(a) for _, a in a0)
        fac = groups.most_common(1)[0][0]
        if not fac:
            continue
        dcs = X["ExportEnemies"]["damageControllers"]
        stat = collections.Counter((a["health"], (dcs.get(a["damageController"]) or {}).get("armor", 0), (dcs.get(a["damageController"]) or {}).get("shield", 0)) for _, a in a0)
        h, arm, sh = stat.most_common(1)[0][0]
        name = nice(clean(c.de.get(a0[0][1]["name"], ""))) or n
        e = {"de": name, "f": fac, "h": h}
        if arm:
            e["a"] = arm
        if sh:
            e["s"] = sh
        sc = max(a["codexScansRequired"] for _, a in a0)
        if sc:
            e["sc"] = sc
        w = next((wf[u] for u, _ in a0 if u in wf), None)
        if w:
            e["img"] = w["imageName"]
            pl = [systems[i] for i in systems if systems[i] and w["regionBits"] >> i & 1 and (fac in fac_on[i] or fac in ("STALKER", "ZARIMAN", "DUVIRI", "ANARCH"))]
            if pl:
                e["pl"] = pl
        txt = next((clean(c.de.get(a.get("description"), "")) for _, a in a0 if a.get("description")), "")
        if txt and txt != name:
            e["txt"] = txt[:420]
        if boss.get(n):
            e["boss"] = boss[n]
        for key, tab in (("ml", ml), ("rl", rl)):
            if tab.get(n):
                e[key] = sorted(([i, p] for i, p in tab[n].items()), key=lambda x: -x[1])[:24]
        if endo.get(n, 0) >= 1:
            e["endo"] = round(endo[n])
        # Ohne Fundort, Beute und Bild ist der Eintrag wertlos (Szenen-Figuren, Test-Gegner)
        if not (e.get("ml") or e.get("rl") or e.get("boss") or (e.get("pl") and e.get("img"))):
            continue
        out[n] = e
    return {"loot": loot, "en": dict(sorted(out.items()))}


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else "data")
