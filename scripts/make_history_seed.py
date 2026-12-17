"""Einmalig: Verlauf der ersten Tage aus der Git-Geschichte des Branches data nachbauen (Dez 2026).

Die App speichert ab jetzt jeden Tag einen kleinen Schnappschuss (history.json auf data). Für die Tage davor
gibt es nur die alten Stände von profile.json, owned-relics.json und owned-parts.json in Git. Dieses Skript rechnet
daraus je Tag dieselben Kennzahlen wie app/history.js und schreibt data/history-seed.json.

Aufruf (im Repo, Branch data muss geholt sein):  python3 scripts/make_history_seed.py
"""
import json
import subprocess
import sys
from datetime import datetime, timezone, timedelta
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REF = "origin/data"


def git(*args: str) -> str:
    return subprocess.run(["git", *args], cwd=ROOT, check=True, capture_output=True, text=True).stdout


def file_at(sha: str, name: str):
    try:
        return json.loads(git("show", f"{sha}:{name}"))
    except Exception:
        return None


def berlin_day(iso: str) -> str:
    t = datetime.fromisoformat(iso)
    # Berlin im Dezember = UTC+1
    return (t.astimezone(timezone.utc) + timedelta(hours=1)).strftime("%Y-%m-%d")


def main() -> None:
    items = json.loads((ROOT / "data/items.json").read_text())["items"]
    # Letzter Commit je Tag (Berliner Zeit)
    days: dict[str, str] = {}
    for line in git("log", "--reverse", "--format=%H %cI", REF).splitlines():
        sha, when = line.split(" ", 1)
        days[berlin_day(when)] = sha
    out = {}
    prev_done: set[str] = set()
    for day, sha in sorted(days.items()):
        prof = file_at(sha, "profile.json")
        if not prof:
            continue
        r = (prof.get("profile") or {}).get("Results", [{}])[0]
        xp = {e["ItemType"]: e["XP"] for e in (r.get("LoadOutInventory") or {}).get("XPInfo", [])}
        parts = file_at(sha, "owned-parts.json") or {}
        relics = file_at(sha, "owned-relics.json") or {}
        built = parts.get("built") or {}
        done, prog, earned = set(), 0, 0
        for it in items:
            base, per = (1000, 200) if it["frame"] else (500, 100)
            x = xp.get(it["id"])
            rank = min(it["cap"], int((x / base) ** 0.5)) if x else 0
            earned += rank * per
            if x is not None and rank >= it["cap"]:
                done.add(it["id"])
            elif x is not None or built.get(it["id"]):
                prog += 1
        snap = {
            "mr": r.get("PlayerLevel", 0),
            "done": len(done),
            "progress": prog,
            "missing": len(items) - len(done) - prog,
            "earned": earned,
            "relics": sum((relics.get("counts") or {}).values()),
            "parts": sum((parts.get("have") or {}).values()),
        }
        if prev_done:
            snap["gained"] = sorted(done - prev_done)
        prev_done = done
        out[day] = snap
    dest = ROOT / "data/history-seed.json"
    dest.write_text(json.dumps({"source": "Git-Geschichte des Branches data (Profil, Relikte, Teile)", "days": out}, ensure_ascii=False, indent=1) + "\n")
    print(f"{len(out)} Tage -> {dest}", file=sys.stderr)


if __name__ == "__main__":
    main()
