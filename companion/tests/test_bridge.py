import base64
import json
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from wfhpc import config
from wfhpc.bridge import Bridge
from wfhpc.main import allowed_url, pick_geometry, version_tuple

PID = "0123456789abcdef01234567"
PROFILE = json.dumps({"Results": [{"DisplayName": "Test", "PlayerLevel": 24, "LoadOutInventory": {"XPInfo": [{"ItemType": "x", "XP": 1}]}}]})


class FakeHttp:
    def __init__(self, routes):
        self.routes, self.calls = routes, []

    def __call__(self, url, method="GET", headers=None, body=None, timeout=30):
        self.calls.append((method, url, json.loads(body) if body else None, headers or {}))
        for (m, part), resp in self.routes.items():
            if m == method and part in url:
                return resp(url, body) if callable(resp) else resp
        return 404, ""


def cfg(**kw):
    c = dict(config.DEFAULTS)
    c.update({"playerId": PID, "githubToken": "tok", **kw})
    return c


def gh_routes(extra=None):
    r = {
        ("GET", "/branches/data"): (200, "{}"),
        ("GET", "/contents/"): (200, json.dumps({"sha": "abc"})),
        ("PUT", "/contents/"): (200, "{}"),
        ("GET", "getProfileViewingData"): (200, PROFILE),
    }
    r.update(extra or {})
    return r


def test_profile_and_snapshot_upload():
    saved = []
    h = FakeHttp(gh_routes())
    b = Bridge(cfg(), saved.append, http_fn=h)
    r = b.get_profile()
    assert r["ok"] and r["data"]["Results"][0]["PlayerLevel"] == 24
    assert r["sync"]["status"] == "uploaded"
    put = [c for c in h.calls if c[0] == "PUT"][0]
    assert put[1].endswith("/contents/profile.json") and put[2]["sha"] == "abc" and put[2]["branch"] == "data"
    body = json.loads(base64.b64decode(put[2]["content"]))
    assert body["profile"]["Results"][0]["DisplayName"] == "Test" and body["fetchedAt"].endswith("Z")
    assert put[3]["Authorization"] == "Bearer tok"
    assert saved and saved[-1]["lastHash"]
    # Zweiter Abruf ohne Änderung: kein neuer Upload
    r2 = b.get_profile()
    assert r2["sync"]["status"] == "unchanged"
    assert len([c for c in h.calls if c[0] == "PUT"]) == 1


def test_profile_errors():
    assert not Bridge(cfg(playerId=""), http_fn=FakeHttp({})).get_profile()["ok"]
    r = Bridge(cfg(), http_fn=FakeHttp({("GET", "getProfile"): (403, "")})).get_profile()
    assert not r["ok"] and "403" in r["error"]
    r = Bridge(cfg(githubToken=""), http_fn=FakeHttp(gh_routes())).get_profile()
    assert r["ok"] and r["sync"]["status"] == "off"


def test_save_data_rules_and_conflict_retry():
    b = Bridge(cfg(), http_fn=FakeHttp(gh_routes()))
    assert b.save_data("evil.json", {})["error"] == "Datei nicht erlaubt"
    assert b.save_data("owned-parts.json", {"x": "y" * 300000})["error"] == "Daten zu groß"
    assert not Bridge(cfg(githubToken=""), http_fn=FakeHttp({})).save_data("owned-parts.json", {})["ok"]

    puts = []

    def put(url, body):
        puts.append(json.loads(body))
        return (409, "conflict") if len(puts) == 1 else (200, "{}")

    h = FakeHttp(gh_routes({("PUT", "/contents/"): put}))
    r = Bridge(cfg(), http_fn=h).save_data("owned-parts.json", {"parts": {"a": 1}, "name": "Ä"})
    assert r == {"ok": True} and len(puts) == 2
    assert json.loads(base64.b64decode(puts[1]["content"]).decode("utf-8"))["name"] == "Ä"


def test_creates_branch_if_missing():
    h = FakeHttp(gh_routes({("GET", "/branches/data"): (404, ""), ("GET", "/git/ref/heads/main"): (200, json.dumps({"object": {"sha": "m1"}})),
                            ("POST", "/git/refs"): (201, "{}")}))
    assert Bridge(cfg(), http_fn=h).save_data("owned-relics.json", {"counts": {}})["ok"]
    post = [c for c in h.calls if c[0] == "POST"][0]
    assert post[2] == {"ref": "refs/heads/data", "sha": "m1"}


def test_market_prices():
    data = {"data": {"sell": [{"platinum": 12}, {"platinum": 9}], "buy": [{"platinum": 5}, {"platinum": 7}]}}
    h = FakeHttp({("GET", "/orders/item/ash_prime_set/top"): (200, json.dumps(data)), ("GET", "/orders/item/gone/top"): (404, "")})
    r = Bridge(cfg(), http_fn=h, sleep=lambda s: None).market_prices(["ash_prime_set", "gone", "Bad Slug!", 5])
    assert r["ok"] and r["prices"] == {"ash_prime_set": {"sell": 9, "buy": 7}, "gone": None}
    assert h.calls[0][3]["Platform"] == "pc"


def test_config_roundtrip_and_validate(tmp_path):
    p = tmp_path / "c.json"
    c = config.load(str(p))
    c["playerId"] = PID
    config.save(c, str(p))
    assert config.load(str(p))["playerId"] == PID
    assert config.validate({"playerId": "xyz"})[1]
    assert config.validate({"playerId": PID.upper(), "repo": "a/b"})[0]["playerId"] == PID
    assert config.validate({"playerId": "", "repo": "kein repo"})[1]
    inv = tmp_path / "inv.json"
    inv.write_text(json.dumps({"token": " t1 "}), encoding="utf-8")
    assert config.inventur_token(str(inv)) == "t1"


def test_helpers():
    app = "https://mroctogram.github.io/WarframeHelper/"
    assert allowed_url("https://mroctogram.github.io/WarframeHelper/#/plan", app)
    assert not allowed_url("https://mroctogram.github.io/Other/", app)
    assert not allowed_url("https://evil.example/WarframeHelper/", app)
    assert not allowed_url(None, app)
    assert version_tuple("0.10.0") > version_tuple("0.9.3")

    class S:
        def __init__(self, x, y, w, h):
            self.x, self.y, self.width, self.height = x, y, w, h

    screens = [S(0, 0, 1920, 1080), S(1920, 0, 1920, 1080)]
    g = pick_geometry({"window": None}, screens)
    assert g["x"] >= 1920 and g["maximized"]
    g = pick_geometry({"window": {"x": 100, "y": 100, "width": 900, "height": 700}}, screens)
    assert g["x"] == 100 and not g["maximized"]
    # gespeicherter Platz auf einem Bildschirm, den es nicht mehr gibt -> neu wählen
    g = pick_geometry({"window": {"x": 5000, "y": 100, "width": 900, "height": 700}}, screens[:1])
    assert g["x"] == 40


def test_data_get_and_put_with_sha():
    content = base64.b64encode(json.dumps({"have": {"a": 1}}).encode()).decode()
    h = FakeHttp({("GET", "/contents/owned-parts.json"): (200, json.dumps({"sha": "s1", "content": content})), **gh_routes()})
    b = Bridge(cfg(), http_fn=h)
    r = b.data_get("owned-parts.json")
    assert r == {"ok": True, "text": json.dumps({"have": {"a": 1}}), "sha": "s1"}
    assert b.data_put("owned-parts.json", '{"have":{"a":2}}', "s1") == {"ok": True}
    put = [c for c in h.calls if c[0] == "PUT"][0]
    assert put[2]["sha"] == "s1" and json.loads(base64.b64decode(put[2]["content"])) == {"have": {"a": 2}}
    assert not b.data_get("profile.json")["ok"]  # nur erlaubte Dateien
    assert not b.data_put("owned-parts.json", "kein json", None)["ok"]


def test_data_put_reports_conflict_instead_of_overwriting():
    h = FakeHttp(gh_routes({("PUT", "/contents/"): (409, "sha mismatch")}))
    b = Bridge(cfg(), http_fn=h)
    assert b.data_put("owned-parts.json", "{}", "alt") == {"ok": False, "conflict": True}
    assert len([c for c in h.calls if c[0] == "PUT"]) == 1  # kein blindes Überschreiben
