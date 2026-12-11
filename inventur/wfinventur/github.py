"""Mehrere Dateien in einem Commit auf den Branch data schreiben (GitHub Git-Data-API, nur urllib)."""
from __future__ import annotations

import base64
import json
import time
import urllib.error
import urllib.request

API = "https://api.github.com"


class GitHubError(Exception):
    pass


class GitHub:
    def __init__(self, token: str, repo: str, branch: str = "data"):
        self.token, self.repo, self.branch = token.strip(), repo, branch

    def _req(self, method, path, body=None, accept="application/vnd.github+json"):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(f"{API}/repos/{self.repo}{path}", data=data, method=method, headers={
            "Authorization": f"Bearer {self.token}", "Accept": accept, "User-Agent": "WarframeInventur",
            "X-GitHub-Api-Version": "2022-11-28", **({"Content-Type": "application/json"} if data else {}),
        })
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                raw = r.read()
                return raw if accept.endswith("raw") else (json.loads(raw) if raw else {})
        except urllib.error.HTTPError as e:
            msg = e.read().decode("utf-8", "replace")[:300]
            raise GitHubError(f"{method} {path}: HTTP {e.code} {msg}") from None

    def read_json(self, name, ref):
        try:
            raw = self._req("GET", f"/contents/{name}?ref={ref}", accept="application/vnd.github.raw")
        except GitHubError as e:
            if "HTTP 404" in str(e):
                return None
            raise
        return json.loads(raw.decode("utf-8"))

    def check(self):
        """Token prüfen: Branch lesbar?"""
        self._req("GET", f"/git/ref/heads/{self.branch}")
        return True

    def update(self, build, message, attempts=4):
        """build(read) -> {dateiname: objekt}. read(name) liest den aktuellen Stand auf dem Branch.
        Bei gleichzeitiger Änderung (z. B. durch die App) wird alles neu gelesen und erneut versucht."""
        for i in range(attempts):
            ref = self._req("GET", f"/git/ref/heads/{self.branch}")
            head = ref["object"]["sha"]
            commit = self._req("GET", f"/git/commits/{head}")
            files = build(lambda name: self.read_json(name, head))
            tree = []
            for name, obj in files.items():
                text = json.dumps(obj, ensure_ascii=False, separators=(",", ":")) if not isinstance(obj, str) else obj
                blob = self._req("POST", "/git/blobs", {"content": base64.b64encode(text.encode("utf-8")).decode(), "encoding": "base64"})
                tree.append({"path": name, "mode": "100644", "type": "blob", "sha": blob["sha"]})
            new_tree = self._req("POST", "/git/trees", {"base_tree": commit["tree"]["sha"], "tree": tree})
            new_commit = self._req("POST", "/git/commits", {"message": message, "tree": new_tree["sha"], "parents": [head]})
            try:
                self._req("PATCH", f"/git/refs/heads/{self.branch}", {"sha": new_commit["sha"], "force": False})
                return new_commit["sha"]
            except GitHubError as e:
                if "HTTP 422" in str(e) and i < attempts - 1:
                    time.sleep(1.5 * (i + 1))
                    continue
                raise
        raise GitHubError("Branch hat sich ständig geändert, Upload abgebrochen")


def fetch_json(url, cache_path=None, timeout=60):
    """Datei aus dem Netz laden, bei Fehlern die zuletzt gespeicherte Kopie nehmen."""
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "WarframeInventur"})
        with urllib.request.urlopen(req, timeout=timeout) as r:
            raw = r.read()
        if cache_path:
            with open(cache_path, "wb") as fh:
                fh.write(raw)
        return json.loads(raw)
    except Exception:
        if cache_path:
            try:
                with open(cache_path, "rb") as fh:
                    return json.loads(fh.read())
            except OSError:
                pass
        raise
