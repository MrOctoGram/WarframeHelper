import io
import os
import sys

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from wfhpc import updater


def test_asset_url_only_from_github():
    rel = {"assets": [{"name": "WarframeHelperPC.exe", "browser_download_url": "https://github.com/MrOctoGram/WarframeHelper/releases/download/pc-app/WarframeHelperPC.exe"}]}
    assert updater.asset_url(rel).endswith("/WarframeHelperPC.exe")
    assert updater.asset_url({"assets": [{"name": "WarframeHelperPC.exe", "browser_download_url": "https://evil.example/x.exe"}]}) is None
    assert updater.asset_url({}) is None


class FakeRes(io.BytesIO):
    def __init__(self, data):
        super().__init__(data)
        self.headers = {"Content-Length": str(len(data))}

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


def test_download_checks_exe(tmp_path, monkeypatch):
    monkeypatch.setattr(updater, "MIN_SIZE", 10)
    dest = str(tmp_path / "W.new.exe")
    seen = []
    updater.download("https://github.com/x", dest, lambda d, t: seen.append((d, t)), opener=lambda req, timeout: FakeRes(b"MZ" + b"x" * 100))
    assert open(dest, "rb").read(2) == b"MZ" and seen[-1] == (102, 102)
    with pytest.raises(ValueError):
        updater.download("https://github.com/x", str(tmp_path / "bad.exe"), opener=lambda req, timeout: FakeRes(b"<html>" + b"x" * 100))
    assert not os.path.exists(str(tmp_path / "bad.exe")) and not os.path.exists(str(tmp_path / "bad.exe.part"))


def test_swap_script_waits_replaces_restarts():
    s = updater.swap_script(r"C:\A\W.exe", r"C:\A\W.new.exe", [11, 22])
    assert 'PID eq 11' in s and 'PID eq 22' in s
    assert 'move /Y "C:\\A\\W.new.exe" "C:\\A\\W.exe"' in s
    assert s.index("move") < s.index('start "" "C:\\A\\W.exe" --updated')
    assert "(" not in s.split(":mv")[1]  # keine Klammer-Blöcke (verzögerte Auswertung)
