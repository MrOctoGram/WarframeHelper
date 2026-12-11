"""Gespeicherten Rohdump neu auswerten (z. B. nach Verbesserungen an der Erkennung).

  python -m wfinventur.replay raw.json [inventory-names.json mods.json]
"""
import json
import sys

from .lexicon import Lexicon
from .results import evaluate, summary


def main(argv):
    raw = json.load(open(argv[0], encoding="utf-8"))
    names = json.load(open(argv[1] if len(argv) > 1 else "../data/inventory-names.json", encoding="utf-8"))["names"]
    mods = json.load(open(argv[2] if len(argv) > 2 else "../data/mods.json", encoding="utf-8"))["mods"]
    inv, entries, unmatched = evaluate(raw["stations"], Lexicon(names, mods))
    print(json.dumps(summary(inv), ensure_ascii=False, indent=1))
    print(f"{len(entries)} erkannt, {len(unmatched)} nicht zugeordnet")
    for u in unmatched[:80]:
        print("  ?", u["station"], u["text"], u.get("count"))


if __name__ == "__main__":
    main(sys.argv[1:])
