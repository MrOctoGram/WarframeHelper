import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "inventur"))

from wfhpc.eelog import LogState, relic_key, rotation  # noqa: E402
from wfhpc.game import bar_lines, fmt_time, reward_blocks, summary_lines  # noqa: E402

# Gekürzte, anonymisierte Zeilen im Format von EE.log (deutscher Client)
LOG = """\
100.000 Script [Info]: ThemedProjectionManager.lua: PopulateInventoryGrid
100.100 Script [Info]: ThemedProjectionManager.lua: PopulateInventoryGrid
101.000 Script [Info]: Dialog.lua: Dialog::CreateOkCancel(description=Bist du dir sicher, dass du Meso-Relikt: V15 [STRAHLEND] für diese Mission auswählen willst?, leftItem=/Menu/Confirm_Item_Ok, rightItem=/Menu/Confirm_Item_Cancel)
101.500 Script [Info]: ThemedSquadOverlay.lua: Cached mission name=Io (Jupiter) - Meso Riss (SolNode125)
110.000 Script [Info]: ThemedSquadOverlay.lua: Mission name: Io (Jupiter) - Meso Riss
110.001 Script [Info]: ThemedSquadOverlay.lua: Host loading {"difficulty":"","voidTier":"VoidT2","quest":"","name":"SolNode125_ActiveMission"} with MissionInfo:
info={
    missionType=MT_DEFENSE
    faction=FC_CORPUS
    location=SolNode125
    minEnemyLevel=23
    maxEnemyLevel=25
}

110.100 Sys [Info]: OnSquadMissionLoad /Lotus/Levels/Proc/Corpus/CorpusGasCityDefense/abc.lp, from lobby=1
118.000 Script [Info]: Progress.lua: ProgressScreenClosed
130.000 Script [Info]: WaveDefend.lua: Defense wave: 1
400.000 Script [Info]: WaveDefend.lua: Defense wave: 6
500.000 Sys [Info]: VoidProjections: local player gets reward /Lotus/StoreItems/Types/Recipes/Weapons/WeaponParts/PrimeBowGrip
500.200 Script [Info]: ProjectionRewardChoice.lua: Got rewards
515.000 Script [Info]: ProjectionRewardChoice.lua: Relic reward screen shut down
600.000 Script [Info]: EndOfMatch.lua: Mission Succeeded
610.000 Sys [Info]: OnSquadMissionLoad /Lotus/Levels/Proc/PlayerShip/AeAu.lp, from lobby=0
"""


def run(text):
    now = [0.0]
    st = LogState(clock=lambda: now[0])
    events = []
    for line in text.splitlines():
        if line[:1].isdigit():
            now[0] = float(line.split()[0])
        events += st.feed(line)
    return st, events, now


def test_mission_flow():
    st, ev, _ = run(LOG)
    types = [e["type"] for e in ev]
    assert types.count("relic_picker") == 1  # doppelte Zeile nur einmal
    chosen = next(e for e in ev if e["type"] == "relic_chosen")
    assert chosen["key"] == "Meso V15" and chosen["refine"] == "Strahlend"
    info = next(e for e in ev if e["type"] == "mission_info")["mission"]
    assert info["type"] == "Verteidigung" and info["faction"] == "Corpus" and info["levels"] == "23–25"
    assert info["tier"] == "Meso"
    assert "mission_start" in types and "relic_rewards" in types and "relic_screen_close" in types
    own = next(e for e in ev if e["type"] == "relic_reward_own")
    assert own["path"].endswith("PrimeBowGrip")
    assert types[-1] == "ship" and "left_mission" in types
    assert not st.in_mission


def test_bar_during_mission():
    st, _, now = run(LOG.split("500.000")[0])
    now[0] = 418.0
    snap = st.snapshot()
    l1, l2 = bar_lines(snap)
    assert "Io (Jupiter) - Meso Riss" in l1 and "Corpus 23–25" in l1
    assert "Welle 6" in l2 and "Welle 6: Rotation A" in l2 and "5:00" in l2


def test_survival_rotation_text():
    snap = {"in_mission": True, "mission": {"name": "Mot (Void)", "type": "Überleben", "type_id": "MT_SURVIVAL", "elapsed": 11 * 60}}
    l1, l2 = bar_lines(snap)
    assert "bei 15:00 Rotation B" in l2
    assert bar_lines({"in_mission": False, "mission": None})[0] == "WarframeHelper"


def test_helpers():
    assert relic_key("Meso-Relikt: V15") == "Meso V15"
    assert "".join(rotation(i) for i in range(8)) == "AABCAABC"
    assert fmt_time(65) == "1:05" and fmt_time(3725) == "1:02:05"


def test_reward_blocks():
    w, h = 1920, 1080
    words = [
        {"t": "PARIS", "x": 400, "y": 450, "w": 70, "h": 20}, {"t": "PRIME", "x": 476, "y": 450, "w": 70, "h": 20},
        {"t": "GRIFF", "x": 440, "y": 474, "w": 70, "h": 20},
        {"t": "FORMA", "x": 800, "y": 450, "w": 80, "h": 20}, {"t": "BLAUPAUSE", "x": 790, "y": 474, "w": 110, "h": 20},
        {"t": "Chat", "x": 10, "y": 1000, "w": 40, "h": 20},
    ]
    bl = reward_blocks(words, w, h)
    texts = [b["t"] for b in bl]
    assert "PARIS PRIME GRIFF" in texts and "FORMA BLAUPAUSE" in texts and not any("Chat" in t for t in texts)


def test_summary():
    rounds = [{"relic": "Meso V15", "name": "Paris Prime Griff", "plat": 4, "ducats": 25, "need": True},
              {"relic": "Meso V15", "name": "Forma Blaupause", "plat": None, "ducats": None, "need": False},
              {"relic": "Axi D6", "name": "Paris Prime Griff", "plat": 4, "ducats": 25, "need": True}]
    head, used, rows = summary_lines(rounds)
    assert head.startswith("3 Relikte") and "~8 Platin" in head and "50 Dukaten" in head
    assert used == "Meso V15 ×2, Axi D6 ×1"
    assert rows[0][0] == "★ Paris Prime Griff ×2" and rows[1][1] == "–"


def test_picker_before_start_has_no_stale_tier():
    st, ev, now = run(LOG)
    ev2 = st.feed("700.000 Script [Info]: ThemedProjectionManager.lua: PopulateInventoryGrid")
    pick = [e for e in ev2 if e["type"] == "relic_picker"]
    assert pick and pick[0]["tier"] is None  # vor dem Start: Stufe unbekannt -> alle Stufen


def test_client_defense_and_merged_names():
    from wfhpc.game import merged_names
    snap = {"in_mission": True, "mission": {"name": "X", "type_id": "MT_DEFENSE", "elapsed": 60, "wave": 0, "relic_runs": 1}}
    assert "Runde 2" in bar_lines(snap)[1] and "Welle 6" in bar_lines(snap)[1]
    b = [{"t": "Caliban", "x": 1255, "y": 414, "h": 18, "bottom": 433}, {"t": "Chassis", "x": 1391, "y": 414, "h": 18, "bottom": 433},
         {"t": "Blaupause", "x": 1324, "y": 436, "h": 24, "bottom": 459}, {"t": "Nervo Prime", "x": 1091, "y": 412, "h": 47, "bottom": 459}]
    assert [m["t"] for m in merged_names(b, 1920)] == ["Caliban Chassis Blaupause"]


SURV = """\
10.000 Net [Info]: AddSquadMember: Tester, mm=abc, squadCount=1
20.000 Script [Info]: ThemedSquadOverlay.lua: Mission name: Mot (Void)
20.001 Script [Info]: ThemedSquadOverlay.lua: Host loading {"name":"SolNode4_ActiveMission"} with MissionInfo:
info={
    missionType=MT_SURVIVAL
    faction=FC_OROKIN
}

20.100 Sys [Info]: OnSquadMissionLoad /Lotus/Levels/Proc/Orokin/OrokinTowerSurvival/abc.lp, from lobby=1
30.000 Script [Info]: Progress.lua: ProgressScreenClosed
100.000 Sys [Info]: Executing command: /EE/Editor/ToolMenus/Commands/CmdShowPauseMenu
160.000 Input [Info]: InitMapping for all devices with bindings /Configs/EE.cfg/LotusWindows_KeyBindings and filter /Lotus/Types/Player/TennoInputFilter
"""


def test_pause_alone_stops_clock():
    st, _, now = run(SURV)
    now[0] = 190.0
    # 160 s seit Start, davon 60 s Pausenmenü allein -> 100 s Spielzeit
    assert st.snapshot()["mission"]["elapsed"] == 100


def test_pause_in_squad_keeps_clock():
    st, _, now = run(SURV.replace("squadCount=1", "squadCount=3"))
    now[0] = 190.0
    assert st.snapshot()["mission"]["elapsed"] == 160


def test_pause_open_freezes_clock():
    st, _, now = run(SURV.split("160.000")[0])
    now[0] = 130.0
    snap = st.snapshot()["mission"]
    assert snap["elapsed"] == 70 and snap["paused_now"]


def test_survival_reward_resyncs_clock():
    text = SURV + "345.000 Script [Info]: SurvivalReward.lua: RewardUtilities: Gave reward tier A\n"
    st, _, now = run(text)
    # Wanduhr sagt 255 s, Spiel gibt die 1. Belohnung aber erst bei 5:00 -> Uhr zeigt 300
    now[0] = 345.0
    assert st.snapshot()["mission"]["elapsed"] == 300
