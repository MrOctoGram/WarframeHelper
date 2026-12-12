import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from wfhpc import config, status


class FakeState:
    def __init__(self, snap):
        self._snap = snap

    def snapshot(self):
        return self._snap


class FakeWatcher:
    def __init__(self, snap, ok=True):
        self.state = FakeState(snap)
        self.ok = ok
        self.path = __file__


class FakeGame:
    def __init__(self, snap=None, session=None):
        self.watcher = FakeWatcher(snap)
        self.session = session or []
        self.enabled = None

    def set_enabled(self, on):
        self.enabled = on


class FakeApp:
    def __init__(self, game=None):
        self._cfg = dict(config.DEFAULTS, playerId="0123456789abcdef01234567")
        self._game = game
        self._inventur = None
        self._update = None
        self._icon = None
        self.saved = 0

    def _save(self):
        self.saved += 1


MISSION = {"in_mission": True, "mission": {"name": "Hydron (Sedna)", "type": "Verteidigung", "type_id": "MT_DEFENSE",
                                           "faction": "Grineer", "levels": "30-40", "elapsed": 412, "wave": 7, "relic_runs": 0}}


def test_status_ohne_spiel():
    st = status.build_status(FakeApp())
    assert st["ok"] and st["mission"] is None
    assert st["session"]["count"] == 0
    assert st["options"] == {"overlays": True, "overlayBar": True, "autoTrack": True}
    assert st["setup"]["playerId"] is True


def test_status_mission_und_bilanz():
    rounds = [{"relic": "Neo G9", "name": "Gara Prime Neuroptik", "plat": 18, "ducats": 65, "need": True},
              {"relic": "Neo G9", "name": "Forma Blaupause", "plat": None, "ducats": 0, "need": False}]
    st = status.build_status(FakeApp(FakeGame(MISSION, rounds)))
    m = st["mission"]
    assert m["name"] == "Hydron (Sedna)" and m["wave"] == 7 and m["elapsed"] == 412
    assert "Rotation" in m["detail"]
    s = st["session"]
    assert (s["count"], s["need"], s["plat"], s["ducats"]) == (2, 1, 18, 65)
    assert s["rows"][0]["need"] and "Gara" in s["rows"][0]["name"]
    assert st["game"]["log"] and st["game"]["inMission"]


def test_set_option_und_unbekannt():
    game = FakeGame()
    app = FakeApp(game)
    r = status.set_option(app, "overlays", False)
    assert r["ok"] and app._cfg["overlays"] is False and game.enabled is False and app.saved == 1
    assert not status.set_option(app, "githubToken", "x")["ok"]


def test_unbekannte_aktion():
    assert not status.run_action(FakeApp(), "format_c")["ok"]
