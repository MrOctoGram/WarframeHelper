"""EE.log von Warframe live mitlesen.

Nur lesen: Die Datei schreibt das Spiel selbst (%LOCALAPPDATA%\\Warframe\\EE.log). Wir öffnen sie
zum Lesen, springen ans Ende und werten jede neue Zeile aus. Aus den Zeilen entsteht ein kleiner
Zustand (Mission, Riss-Stufe, Welle, Zeit, Relikt-Bildschirm), und für wichtige Momente gibt es
Ereignisse, auf die Overlays reagieren.
"""
from __future__ import annotations

import os
import re
import threading
import time

TIERS = {"VoidT1": "Lith", "VoidT2": "Meso", "VoidT3": "Neo", "VoidT4": "Axi", "VoidT5": "Requiem", "VoidT6": "Omnia"}

MISSION_TYPES = {
    "MT_DEFENSE": "Verteidigung", "MT_SURVIVAL": "Überleben", "MT_EXTERMINATION": "Auslöschung",
    "MT_CAPTURE": "Gefangennahme", "MT_SABOTAGE": "Sabotage", "MT_RESCUE": "Rettung", "MT_SPY": "Spionage",
    "MT_INTEL": "Spionage", "MT_MOBILE_DEFENSE": "Mobile Verteidigung", "MT_TERRITORY": "Abfangen",
    "MT_EXCAVATE": "Ausgrabung", "MT_EXCAVATION": "Ausgrabung", "MT_ARTIFACT": "Störung", "MT_DISRUPTION": "Störung",
    "MT_EVACUATION": "Verteidigung (Bergung)", "MT_ASSASSINATION": "Attentat", "MT_HIVE": "Hive",
    "MT_RETRIEVAL": "Verschleppung", "MT_ASSAULT": "Angriff", "MT_ALCHEMY": "Alchemie", "MT_VOID_CASCADE": "Void-Kaskade",
    "MT_VOID_FLOOD": "Void-Flut", "MT_VOID_ARMAGEDDON": "Void-Armageddon", "MT_CORRUPTION": "Void-Flut",
    "MT_ARENA": "Arena", "MT_JUNCTION": "Knotenpunkt", "MT_PVP": "Konklave", "MT_LANDSCAPE": "Freie Welt",
    "MT_RAILJACK": "Railjack", "MT_DEFAULT": "Mission", "MT_ENDLESS_CAPTURE": "Erbe-Ernte",
}

FACTIONS = {"FC_GRINEER": "Grineer", "FC_CORPUS": "Corpus", "FC_INFESTATION": "Infested", "FC_OROKIN": "Orokin",
            "FC_SENTIENT": "Sentients", "FC_NARMER": "Narmer", "FC_MITW": "Murmur", "FC_SCALDRA": "Scaldra",
            "FC_TECHROT": "Techrot", "FC_CORRUPTED": "Orokin"}

# Endlos-Missionen: Belohnung alle 5 Minuten / 5 Wellen, Reihenfolge A, A, B, C, dann wieder A, A, B, C
ROTATION = "AABC"

_TS = re.compile(r"^!?(\d+\.\d+)\s+(\w+)\s+\[\w+\]:\s?(.*)$")
_INFO_KV = re.compile(r"^\s*\"?(missionType|faction|minEnemyLevel|maxEnemyLevel|location|levelOverride|descText)\"?\s*[=:]\s*\"?([^\",]*)\"?,?\s*$")
_SQUAD = re.compile(r"AddSquadMember: .*squadCount=(\d+)")
_PLAY_INPUT = "filter /Lotus/Types/Player/"  # Steuerung wieder beim Spieler (Pausenmenü zu)
_REWARD = re.compile(r"VoidProjections: local player gets reward (\S+)")
_RELIC_CHOICE = re.compile(r"dass du ((?:Lith|Meso|Neo|Axi|Requiem)-Relikt: [\w]+)(?: \[([^\]]+)\])?")
_RELIC_CHOICE_EN = re.compile(r"(?:want to|sure you want to) (?:use|equip)?\s*((?:Lith|Meso|Neo|Axi|Requiem) [A-Z]\d+) Relic(?: \[([^\]]+)\])?", re.I)


def default_path():
    base = os.environ.get("LOCALAPPDATA") or os.path.expanduser("~\\AppData\\Local")
    return os.path.join(base, "Warframe", "EE.log")


DEF_WAVES = 3  # Verteidigung: Belohnung alle 3 Wellen (Toms Test 12.12.2026)


def rotation(n_done):
    """Rotation der nächsten Belohnung, wenn schon n_done Belohnungen verteilt wurden."""
    return ROTATION[n_done % 4]


def relic_key(text):
    """'Meso-Relikt: V15' -> 'Meso V15'"""
    m = re.match(r"(Lith|Meso|Neo|Axi|Requiem)-?\s*(?:Relikt|Relic)?:?\s*(\w+)", text.strip(), re.I)
    return f"{m.group(1).capitalize()} {m.group(2)}" if m else None


class LogState:
    """Wertet EE.log-Zeilen aus. feed(zeile) -> Liste von Ereignissen (dicts mit "type")."""

    def __init__(self, clock=time.time):
        self.clock = clock
        self.mission = None      # aktuelle/zuletzt gewählte Mission
        self.selected = None     # in der Sternenkarte gewählt, noch nicht gestartet
        self.in_mission = False
        self.relic_screen = False
        self.chosen_relic = None
        self._info = None        # gerade gelesener MissionInfo-Block
        self._pending_load = False
        self._picker_at = -1e9
        self.squad = 1           # Spieler im Trupp (1 = allein)

    # ---------------------------------------------------------------------------------------
    def snapshot(self):
        m = dict(self.mission or {})
        if m.get("started"):
            m["elapsed"] = self.elapsed()
            m["paused_now"] = bool(m.get("paused_since"))
        return {"in_mission": self.in_mission, "mission": m or None, "selected": self.selected,
                "relic_screen": self.relic_screen, "chosen_relic": self.chosen_relic}

    def elapsed(self):
        """Missionszeit wie im Spiel: Wanduhr seit Start minus Pausen (Pausenmenü allein = Spiel steht)."""
        m = self.mission or {}
        if not m.get("started"):
            return None
        now = self.clock()
        p = m.get("paused", 0.0) + (now - m["paused_since"] if m.get("paused_since") else 0.0)
        return max(0, int(now - m["started"] - p))

    def _pause_end(self):
        m = self.mission
        if m and m.get("paused_since"):
            m["paused"] = m.get("paused", 0.0) + max(0.0, self.clock() - m["paused_since"])
            m["paused_since"] = None

    def _new_mission(self, name, node=None):
        tier = None
        m = re.search(r" - (Lith|Meso|Neo|Axi|Requiem|Omnia) (?:Riss|Fissure)", name)
        if m:
            tier = m.group(1)
        return {"name": name, "node": node, "tier": tier, "type": None, "faction": None, "levels": None,
                "started": None, "wave": 0, "rewards": 0, "relic_runs": 0}

    def feed(self, line):
        line = line.rstrip("\r\n")
        ev = []
        # Mehrzeiliger MissionInfo-Block nach "... with MissionInfo:"
        if self._info is not None:
            if _TS.match(line):
                self._close_info(ev)
            else:
                m = _INFO_KV.match(line)
                if m:
                    self._info[m.group(1)] = m.group(2).strip()
                return ev
        m = _TS.match(line)
        if not m:
            return ev
        msg = m.group(3)

        if "ThemedSquadOverlay.lua: Cached mission name=" in msg:
            raw = msg.split("Cached mission name=", 1)[1].strip()
            node = None
            n = re.match(r"^(.*) \(([A-Za-z]+\d+[\w]*)\)$", raw)
            if n:
                raw, node = n.group(1), n.group(2)
            self.selected = self._new_mission(raw, node)
            ev.append({"type": "mission_select", "mission": dict(self.selected)})
        elif "ThemedSquadOverlay.lua: Mission name:" in msg:
            name = msg.split("Mission name:", 1)[1].strip()
            sel = self.selected if self.selected and self.selected["name"] == name else self._new_mission(name)
            self.mission = dict(sel)
            self._pending_load = True
        elif ("Host loading {" in msg or "Client loaded {" in msg) and "with MissionInfo" in msg:
            if not self.mission:
                self.mission = self._new_mission("Mission")
            j = re.search(r'"voidTier":"(VoidT\d)"', msg)
            if j:
                self.mission["tier"] = TIERS.get(j.group(1), self.mission.get("tier"))
            self._info = {}
            self._pending_load = True
            self.in_mission = True
            self.mission.update(started=None, wave=0, rewards=0, relic_runs=0)
        elif "LoadLevelMsg received. Client joining mission" in msg:
            if not self.mission or self.mission.get("started"):
                self.mission = dict(self.selected) if self.selected else self._new_mission("Mission")
            j = re.search(r'"voidTier":"(VoidT\d)"', msg)
            if j:
                self.mission["tier"] = TIERS.get(j.group(1))
            self._pending_load = True
        elif msg.startswith("OnSquadMissionLoad "):
            if "/PlayerShip/" in msg or "/Hub/" in msg or "/TennoHub" in msg:
                if self.in_mission:
                    ev.append({"type": "left_mission", "mission": dict(self.mission or {})})
                self.in_mission = False
                self.relic_screen = False
                self.selected = None  # alte Auswahl gilt nicht für die nächste Relikt-Auswahl
                self._pending_load = False
                ev.append({"type": "ship"})
            elif self.mission:
                self.in_mission = True
                self.mission["started"] = None
                self.mission["wave"] = 0
                self.mission["rewards"] = 0
                self._pending_load = True
        elif "AddSquadMember:" in msg:
            q = _SQUAD.search(msg)
            if q:
                self.squad = int(q.group(1))
        elif "MatchingService::LeaveSquad" in msg or "MatchingService::SquadSessionDeleted" in msg:
            self.squad = 1
        elif "CmdShowPauseMenu" in msg:
            # Allein steht das Spiel samt Missionsuhr, solange das Pausenmenü offen ist
            if self.in_mission and self.mission and self.mission.get("started") and self.squad <= 1 and not self.mission.get("paused_since"):
                self.mission["paused_since"] = self.clock()
        elif _PLAY_INPUT in msg and "InitMapping" in msg:
            self._pause_end()
        elif "Progress.lua: ProgressScreenClosed" in msg:
            # Ladebildschirm weg: jetzt läuft die Mission (Uhr startet)
            if self.in_mission and self.mission and not self.mission.get("started"):
                self.mission["started"] = self.clock()
                self.mission["paused"], self.mission["paused_since"] = 0.0, None
                self._pending_load = False
                ev.append({"type": "mission_start", "mission": dict(self.mission)})
        elif "WaveDefend.lua: Defense wave:" in msg:
            n = re.search(r"Defense wave:\s*(\d+)", msg)
            if n and self.mission:
                w = int(n.group(1))
                self.mission["wave"] = w
                # Belohnung nach Welle 3, 6, 9, ... (seit 2025, vorher alle 5 Wellen)
                self.mission["rewards"] = (w - 1) // DEF_WAVES
                ev.append({"type": "wave", "wave": w, "rotation": rotation((w - 1) // DEF_WAVES)})
        elif "SurvivalReward.lua: RewardUtilities: Gave reward tier" in msg and self.mission:
            self.mission["rewards"] += 1
            # Überleben: Belohnung kommt genau alle 5:00 Spielzeit -> Uhr daran ausrichten
            if self.mission.get("type_id") == "MT_SURVIVAL" and self.mission.get("started"):
                target = self.mission["rewards"] * 300
                el = self.elapsed()
                if el is not None and abs(el - target) <= 120:
                    self._pause_end()
                    self.mission["paused"] = self.mission.get("paused", 0.0) + (el - target)
            ev.append({"type": "reward_round", "count": self.mission["rewards"]})
        elif "Dialog::CreateOkCancel(" in msg and ("Relikt" in msg or "Relic" in msg):
            c = _RELIC_CHOICE.search(msg) or _RELIC_CHOICE_EN.search(msg)
            if c:
                key = relic_key(c.group(1))
                self.chosen_relic = {"key": key, "refine": (c.group(2) or "").capitalize() or None}
                ev.append({"type": "relic_chosen", **self.chosen_relic})
        elif "ThemedProjectionManager.lua: PopulateInventoryGrid" in msg:
            now = self.clock()
            if now - self._picker_at < 5:
                return ev
            self._picker_at = now
            tier = (self.mission or {}).get("tier") if self.in_mission else (self.selected or {}).get("tier")
            ev.append({"type": "relic_picker", "tier": tier})
        elif "ThemedProjectionManager.lua: We got all the votes" in msg:
            ev.append({"type": "relic_picker_closed"})
        elif "VoidProjections: OpenVoidProjectionRewardScreenRMI" in msg:
            self.relic_screen = True
            ev.append({"type": "relic_screen_open"})
        elif "ProjectionRewardChoice.lua: Got rewards" in msg:
            self.relic_screen = True
            if self.mission:
                self.mission["relic_runs"] = self.mission.get("relic_runs", 0) + 1
            ev.append({"type": "relic_rewards", "chosen_relic": self.chosen_relic})
        elif _REWARD.search(msg):
            ev.append({"type": "relic_reward_own", "path": _REWARD.search(msg).group(1)})
        elif "ProjectionRewardChoice.lua: Relic reward screen shut down" in msg or "CloseVoidProjectionRewardScreen" in msg:
            if self.relic_screen:
                ev.append({"type": "relic_screen_close"})
            self.relic_screen = False
        elif "EndOfMatch.lua: Mission Succeeded" in msg or "EndOfMatch.lua: Mission Failed" in msg:
            ok = "Succeeded" in msg
            ev.append({"type": "mission_end", "success": ok, "mission": dict(self.mission or {})})
        elif "ExtractionTimer.lua: EOM: All players extracting" in msg:
            ev.append({"type": "extracting"})
        return ev

    def _close_info(self, ev):
        info, self._info = self._info, None
        if not self.mission:
            return
        mt = info.get("missionType")
        if mt:
            self.mission["type"] = MISSION_TYPES.get(mt, mt.replace("MT_", "").replace("_", " ").title())
            self.mission["type_id"] = mt
        if info.get("faction"):
            self.mission["faction_id"] = info["faction"]
            self.mission["faction"] = FACTIONS.get(info["faction"], info["faction"].replace("FC_", "").title())
        try:
            lo, hi = int(info.get("minEnemyLevel")), int(info.get("maxEnemyLevel"))
            self.mission["levels"] = f"{lo}–{hi}"
        except (TypeError, ValueError):
            pass
        if info.get("location"):
            self.mission["node"] = self.mission.get("node") or info["location"].replace("_ActiveMission", "")
        ev.append({"type": "mission_info", "mission": dict(self.mission)})


class LogWatcher(threading.Thread):
    """Liest EE.log nach. Neue Ereignisse gehen an on_event(ev, state)."""

    def __init__(self, on_event, path=None, interval=0.4, log=print):
        super().__init__(daemon=True, name="EELog")
        self.path = path or default_path()
        self.on_event = on_event
        self.interval = interval
        self.log = log
        self.state = LogState()
        self.stop_flag = threading.Event()
        self.ok = False

    def warmup(self, f, size):
        """Die letzten ~2 MB lesen, um den aktuellen Zustand zu kennen (ohne Ereignisse auszulösen)."""
        f.seek(max(0, size - 2_000_000))
        if size > 2_000_000:
            f.readline()
        for line in f:
            self.state.feed(line.decode("utf-8", "replace"))
        # Laufzeit einer schon laufenden Mission kennen wir nicht genau: ab jetzt zählen
        if self.state.in_mission and self.state.mission and not self.state.mission.get("started"):
            self.state.mission["started"] = time.time()

    def run(self):
        pos = None
        buf = b""
        while not self.stop_flag.is_set():
            try:
                size = os.path.getsize(self.path)
            except OSError:
                self.ok = False
                pos = None
                self.stop_flag.wait(3)
                continue
            try:
                with open(self.path, "rb") as f:
                    if pos is None or size < pos:
                        # Spiel neu gestartet (Datei neu) oder erster Start
                        if pos is None:
                            self.warmup(f, size)
                            pos = f.tell()
                        else:
                            self.state = LogState()
                            pos = 0
                        self.ok = True
                        self.on_event({"type": "log_ready"}, self.state)
                    if size > pos:
                        f.seek(pos)
                        data = f.read(size - pos)
                        pos += len(data)
                        buf += data
                        *lines, buf = buf.split(b"\n")
                        for raw in lines:
                            for ev in self.state.feed(raw.decode("utf-8", "replace")):
                                try:
                                    self.on_event(ev, self.state)
                                except Exception as e:  # Overlay-Fehler dürfen das Lesen nicht stoppen
                                    self.log(f"EE.log-Ereignis {ev.get('type')}: {e}")
            except OSError as e:
                self.log(f"EE.log nicht lesbar: {e}")
            self.stop_flag.wait(self.interval)

    def stop(self):
        self.stop_flag.set()
