"""Ersetzt die Chrome-Erweiterung: Profil holen, auf GitHub sichern, Marktpreise abfragen.

Gleiche Logik wie extension/background.js, nur in Python. Das Programm läuft auf Toms PC,
deshalb antwortet api.warframe.com (Rechenzentrums-IPs werden geblockt, der Heimanschluss nicht).
"""
from __future__ import annotations

import base64
import datetime as dt
import hashlib
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request

from . import __version__

PROFILE_URL = "https://api.warframe.com/cdn/getProfileViewingData.php?playerId="
MARKET_URL = "https://api.warframe.market/v2/orders/item/{}/top"
UA = f"Mozilla/5.0 (Windows NT 10.0; Win64; x64) WarframeHelperPC/{__version__}"

# Nur diese Dateien darf die App auf dem Branch "data" speichern (wie in der Erweiterung).
SAVE_FILES = {
    "owned-relics.json": {"max": 200_000, "message": "Relikt-Bestand aktualisiert"},
    "owned-parts.json": {"max": 200_000, "message": "Teile-Bestand aktualisiert"},
    "market-prices.json": {"max": 300_000, "message": "Platin-Preise aktualisiert"},
    "watch.json": {"max": 400_000, "message": "Benachrichtigungs-Liste aktualisiert"},
    "push-subs.json": {"max": 50_000, "message": "Gerät für Benachrichtigungen"},
    "history.json": {"max": 400_000, "message": "Verlauf (Tages-Schnappschuss)"},
}
SLUG_RE = re.compile(r"^[a-z0-9_]+$")


def now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


class HttpError(Exception):
    def __init__(self, status: int, body: str = ""):
        super().__init__(f"HTTP {status}: {body[:200]}")
        self.status = status
        self.body = body


def http(url: str, method: str = "GET", headers: dict | None = None, body: bytes | None = None, timeout: float = 30):
    """Kleiner HTTP-Helfer. Gibt (Status, Text) zurück, wirft HttpError nur bei Netzwerkfehlern nicht."""
    req = urllib.request.Request(url, data=body, method=method, headers={"User-Agent": UA, **(headers or {})})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:
            return res.status, res.read().decode("utf-8")
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")


class GitHub:
    def __init__(self, token: str, repo: str, branch: str = "data", http_fn=http):
        self.token, self.repo, self.branch, self._http = token, repo, branch, http_fn

    def _req(self, path: str, method: str = "GET", payload: dict | None = None):
        status, text = self._http(
            f"https://api.github.com/repos/{self.repo}{path}",
            method=method,
            headers={
                "Authorization": f"Bearer {self.token}",
                "Accept": "application/vnd.github+json",
                "Content-Type": "application/json",
                "Cache-Control": "no-cache",
            },
            body=json.dumps(payload).encode("utf-8") if payload is not None else None,
        )
        if status >= 400 and status != 404:
            raise HttpError(status, text)
        return status, (json.loads(text) if text.strip() else {})

    def ensure_branch(self):
        status, _ = self._req(f"/branches/{urllib.parse.quote(self.branch)}")
        if status == 200:
            return
        _, main = self._req("/git/ref/heads/main")
        self._req("/git/refs", "POST", {"ref": f"refs/heads/{self.branch}", "sha": main["object"]["sha"]})

    def put_file(self, name: str, text: str, message: str):
        self.ensure_branch()
        status, existing = self._req(f"/contents/{name}?ref={urllib.parse.quote(self.branch)}")
        payload = {"message": message, "content": base64.b64encode(text.encode("utf-8")).decode("ascii"), "branch": self.branch}
        if status == 200 and existing.get("sha"):
            payload["sha"] = existing["sha"]
        try:
            self._req(f"/contents/{name}", "PUT", payload)
        except HttpError as e:
            if e.status != 409:
                raise
            # Jemand (z. B. das Handy oder die Inventur) hat zwischendurch gespeichert: SHA neu holen, einmal wiederholen.
            _, existing = self._req(f"/contents/{name}?ref={urllib.parse.quote(self.branch)}")
            payload["sha"] = existing.get("sha")
            self._req(f"/contents/{name}", "PUT", payload)


class Bridge:
    """Die Funktionen, die die Web-App über die Brücke aufruft. cfg ist ein dict, save_cfg speichert es."""

    def __init__(self, cfg: dict, save_cfg=lambda cfg: None, http_fn=http, sleep=time.sleep):
        self.cfg, self._save, self._http, self._sleep = cfg, save_cfg, http_fn, sleep

    def _github(self) -> GitHub:
        return GitHub(self.cfg["githubToken"], self.cfg["repo"], self.cfg.get("branch") or "data", self._http)

    # --- Profil -----------------------------------------------------------------------
    def get_profile(self, fresh: bool = False) -> dict:
        pid = (self.cfg.get("playerId") or "").strip().lower()
        if not re.match(r"^[0-9a-f]{24}$", pid):
            return {"ok": False, "error": "Keine gültige Account-ID hinterlegt. Bitte im PC-Programm unter Einstellungen eintragen."}
        status, text = self._http(PROFILE_URL + pid, headers={"Cache-Control": "no-cache"})
        if status != 200:
            return {"ok": False, "error": f"Warframe-Server antwortet mit {status}"}
        try:
            data = json.loads(text)
        except ValueError:
            return {"ok": False, "error": "Warframe-Server lieferte keine gültigen Daten"}
        try:
            sync = self._upload_snapshot(text)
        except Exception as e:  # Sichern ist Zusatz, das Profil gibt es trotzdem
            sync = {"status": "error", "message": str(e)}
        return {"ok": True, "fetchedAt": now_iso(), "data": data, "sync": sync}

    def _upload_snapshot(self, text: str) -> dict:
        if not self.cfg.get("githubToken"):
            return {"status": "off", "message": "Kein GitHub-Token hinterlegt, Stand wird nicht fürs Handy gesichert."}
        digest = hashlib.sha256(text.encode("utf-8")).hexdigest()
        if digest == self.cfg.get("lastHash"):
            return {"status": "unchanged", "message": "Keine Änderung seit dem letzten Sichern.", "lastSync": self.cfg.get("lastSync")}
        fetched = now_iso()
        payload = '{"fetchedAt":"%s","profile":%s}' % (fetched, text)
        self._github().put_file("profile.json", payload, f"Profil aktualisiert ({fetched})")
        self.cfg["lastHash"], self.cfg["lastSync"] = digest, fetched
        self._save(self.cfg)
        return {"status": "uploaded", "message": "Stand fürs Handy gesichert.", "lastSync": fetched}

    # --- Speichern --------------------------------------------------------------------
    def save_data(self, file: str, content) -> dict:
        rule = SAVE_FILES.get(file)
        if not rule:
            return {"ok": False, "error": "Datei nicht erlaubt"}
        if not self.cfg.get("githubToken"):
            return {"ok": False, "error": "Kein GitHub-Token hinterlegt"}
        text = json.dumps(content, ensure_ascii=False, separators=(",", ":"))
        if len(text) > rule["max"]:
            return {"ok": False, "error": "Daten zu groß"}
        try:
            self._github().put_file(file, text, rule["message"])
        except Exception as e:
            return {"ok": False, "error": str(e)}
        return {"ok": True}

    # Ab 0.6.0: Die Web-App führt Änderungen selbst zusammen und braucht dafür Inhalt + SHA (app/store.js).
    def data_get(self, file: str) -> dict:
        if file not in SAVE_FILES:
            return {"ok": False, "error": "Datei nicht erlaubt"}
        if not self.cfg.get("githubToken"):
            return {"ok": False, "error": "Kein GitHub-Token hinterlegt"}
        try:
            gh = self._github()
            status, meta = gh._req(f"/contents/{file}?ref={urllib.parse.quote(gh.branch)}")
            if status == 404:
                return {"ok": True, "text": "", "sha": None}
            text = base64.b64decode(meta.get("content") or "").decode("utf-8")
            return {"ok": True, "text": text, "sha": meta.get("sha")}
        except Exception as e:
            return {"ok": False, "error": str(e)}

    def data_put(self, file: str, text: str, sha) -> dict:
        rule = SAVE_FILES.get(file)
        if not rule:
            return {"ok": False, "error": "Datei nicht erlaubt"}
        if not self.cfg.get("githubToken"):
            return {"ok": False, "error": "Kein GitHub-Token hinterlegt"}
        if not isinstance(text, str) or len(text) > rule["max"]:
            return {"ok": False, "error": "Daten zu groß"}
        try:
            json.loads(text)
        except ValueError:
            return {"ok": False, "error": "Keine gültigen Daten"}
        gh = self._github()
        payload = {"message": rule["message"], "content": base64.b64encode(text.encode("utf-8")).decode("ascii"), "branch": gh.branch}
        if sha:
            payload["sha"] = sha
        try:
            gh.ensure_branch()
            gh._req(f"/contents/{file}", "PUT", payload)
        except HttpError as e:
            if e.status in (409, 422):  # jemand war schneller: App liest neu und führt erneut zusammen
                return {"ok": False, "conflict": True}
            return {"ok": False, "error": str(e)}
        except Exception as e:
            return {"ok": False, "error": str(e)}
        return {"ok": True}

    # --- Marktpreise ------------------------------------------------------------------
    def market_prices(self, slugs) -> dict:
        out = {}
        for slug in list(slugs or [])[:150]:
            if not isinstance(slug, str) or not SLUG_RE.match(slug):
                continue
            try:
                status, text = self._http(MARKET_URL.format(slug), headers={"Platform": "pc", "Language": "en"}, timeout=15)
                if status == 200:
                    d = json.loads(text).get("data") or {}
                    sell = sorted(o["platinum"] for o in d.get("sell") or [])
                    buy = sorted((o["platinum"] for o in d.get("buy") or []), reverse=True)
                    out[slug] = {"sell": sell[0] if sell else None, "buy": buy[0] if buy else None}
                else:
                    out[slug] = None
            except Exception:
                out[slug] = None
            self._sleep(0.35)  # warframe.market erlaubt ~3 Abfragen pro Sekunde
        return {"ok": True, "prices": out, "at": now_iso()}
