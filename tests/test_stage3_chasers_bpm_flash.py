import asyncio

import pytest

from ma2panel.commands import ActionError
from ma2panel.safety import DEFAULT_SAFETY, effective_speed_master, make_guard
from ma2panel.scene_runtime import confirm_chaser_scene, create_chaser
from test_bridge import FULL, ask, bridge_cfg, until  # noqa: F401


def test_speed_and_chaser_guards():
    safety = {**DEFAULT_SAFETY, 'mode': 'store', 'allowed_scenes': ['1.101'], 'store_execs': ['1.102']}
    guard = make_guard(safety)
    assert guard('SpecialMaster 3.1 At 120')
    safety['allow_speed'] = True
    assert guard('SpecialMaster 3.1 At 15') is None
    assert guard('SpecialMaster 3.1 At 300') is None
    assert guard('SpecialMaster 3.1 At 301')
    assert guard('Temp On Executor 1.101') is None
    assert guard('Flash Off Executor 1.103')
    assert guard('Copy Cue 1 Executor 1.101 At Cue 24 Executor 1.102 /CueOnly') is None
    assert guard('Copy Cue 1 Executor 1.101 At Cue 24 Executor 1.102 /CueOnly /Overwrite')
    assert guard('Assign Executor 1.102 /chaser=on') is None
    assert guard('Assign Executor 1.102 /speedmaster=speed1') is None
    assert guard('StepFade 100 Executor 1.102') is None
    assert guard('StepFade 101 Executor 1.102')
    assert effective_speed_master({'speed_master': {'id': '3.15'}})['cmd'] == 'SpecialMaster 3.15 At {bpm}'


def test_create_chaser_confirms_profile():
    lines = []
    async def send(line):
        lines.append(line)
        return 'Executor 1.102 Test Priority=Normal SoftLTP=On Chaser=On' if line.startswith('List ') else 'OK'
    asyncio.run(create_chaser(send, '1.102', 'Test', ['1.101', '1.103']))
    assert lines[-1] == 'List Executor 1.102'
    assert lines[1] == 'Copy Cue 1 Executor 1.103 At Cue 2 Executor 1.102 /CueOnly'
    async def bad(_):
        return 'Executor 1.102 Test Priority=Normal SoftLTP=On Chaser=Off'
    with pytest.raises(ActionError):
        asyncio.run(confirm_chaser_scene(bad, '1.102'))


def test_mock_chaser_and_flash_output():
    from ma2panel.mock import MockMA2

    mock = MockMA2('test', None)
    now = [0.0]
    mock.clock = lambda: now[0]
    mock.simulation = {1: {'dim': 0, 'rgb': [0, 0, 0]}, 2: {'dim': 20, 'rgb': [0, 0, 0]}}
    mock.sim_active = {}
    mock.sim_programmer = {}
    mock.sim_fade = None
    mock.sim_master = 100
    mock.sim_scenes = {'1.101': {1: {'dim': 50, 'rgb': [100, 0, 0]}},
                       '1.102': {1: {'dim': 80, 'rgb': [0, 0, 100]}},
                       '1.108': {2: {'dim': 100, 'rgb': [100, 80, 60]}}}
    mock._answer('Copy Cue 1 Executor 1.101 At Cue 1 Executor 1.107 /CueOnly')
    mock._answer('Copy Cue 1 Executor 1.102 At Cue 2 Executor 1.107 /CueOnly')
    mock._answer('SpecialMaster 3.1 At 120')
    mock._answer('Go Executor 1.107')
    assert mock.simulation_output()[1]['rgb'] == [100, 0, 0]
    now[0] = 0.5
    assert mock.simulation_output()[1]['rgb'] == [0, 0, 100]
    mock._answer('Flash On Executor 1.108')
    assert mock.simulation_output()[1]['dim'] == 0
    assert mock.simulation_output()[2]['dim'] == 100
    mock._answer('Flash Off Executor 1.108')
    assert mock.simulation_output()[1]['dim'] == 80


def _seed_two_scenes(cfg):
    cfg["scenes"] = [
        {"id": "s1", "identity": "a1" * 16, "exec": "1.101", "label": "Pianist"},
        {"id": "s2", "identity": "b2" * 16, "exec": "1.102", "label": "Rehearsal"},
    ]


def test_bpm_set_and_flash_lifecycle_and_disconnect(bridge_cfg):
    with bridge_cfg(edit=_seed_two_scenes) as (ws, mock, path):
        sc1 = {"id": "s1", "exec": "1.101"}
        sc2 = {"id": "s2", "exec": "1.102"}

        # 1. BPM set sends SpecialMaster 3.1 At 132 and updates mock.speed_bpm
        r_bpm = ask(ws, {"a": "bpm_set", "bpm": 132})
        assert r_bpm["ok"], r_bpm
        assert "SpecialMaster 3.1 At 132" in mock.received
        assert mock.speed_bpm == 132.0
        assert not ask(ws, {"a": "bpm_set", "bpm": 10})["ok"]
        assert not ask(ws, {"a": "bpm_set", "bpm": 400})["ok"]

        # 2. scene_kind_set updates scene kind and flash_mode
        r_kind = ask(ws, {"a": "scene_kind_set", "id": sc1["id"], "kind": "flash", "flash_mode": "flash"})
        assert r_kind["ok"], r_kind
        assert r_kind["scene"]["kind"] == "flash"
        assert r_kind["scene"]["flash_mode"] == "flash"

        # 3. Flash start, ping, stop
        r_start = ask(ws, {"a": "scene_flash_start", "id": sc1["id"]})
        assert r_start["ok"], r_start
        assert f"Flash On Executor {sc1['exec']}" in mock.received
        assert ask(ws, {"a": "scene_flash_ping", "id": sc1["id"]})["ok"]
        r_stop = ask(ws, {"a": "scene_flash_stop", "id": sc1["id"]})
        assert r_stop["ok"], r_stop
        assert f"Flash Off Executor {sc1['exec']}" in mock.received

        # 4. Temp mode on another scene + disconnect auto-release
        r_temp = ask(ws, {"a": "scene_flash_start", "id": sc2["id"], "mode": "temp"})
        assert r_temp["ok"], r_temp
        assert f"Temp On Executor {sc2['exec']}" in mock.received
    # Exiting context closes WebSocket -> disconnect cleanup must release Temp Off
    assert f"Temp Off Executor {sc2['exec']}" in mock.received


def test_chaser_create_play_layering_and_update(bridge_cfg):
    with bridge_cfg(edit=_seed_two_scenes) as (ws, mock, path):
        sc1 = {"id": "s1", "exec": "1.101"}
        sc2 = {"id": "s2", "exec": "1.102"}

        # Find a free slot on page 1
        r_find = ask(ws, {"a": "scene_slot_find", "request": "ch-slot-1", "page": 1})
        assert r_find["ok"], r_find
        offer = until(ws, lambda m: (m.get("scene_slot") or {}).get("state") == "ready")["scene_slot"]

        # Create native MA2 chaser from existing scenes sc1 + sc2
        r_create = ask(
            ws,
            {
                "a": "chaser_create",
                "label": "Бегущие огни",
                "page": 1,
                "exec": offer["exec"],
                "confirm": offer["exec"],
                "token": offer["token"],
                "source_scene_ids": [sc1["id"], sc2["id"]],
                "direction": "bounce",
                "step_fade": 30,
                "speed_master": "3.1",
            },
        )
        assert r_create["ok"], r_create
        ch_scene = r_create["scene"]
        ex = ch_scene["exec"]
        assert ch_scene["kind"] == "chaser"
        assert ch_scene["chaser"]["direction"] == "bounce"
        assert ch_scene["chaser"]["step_fade"] == 30.0
        assert f"Copy Cue 1 Executor {sc1['exec']} At Cue 1 Executor {ex} /CueOnly" in mock.received
        assert f"Copy Cue 1 Executor {sc2['exec']} At Cue 2 Executor {ex} /CueOnly" in mock.received
        assert f"Assign Executor {ex} /chaser=on" in mock.received
        assert f"Assign Executor {ex} /speedmaster=speed1" in mock.received
        assert f"StepFade 30 Executor {ex}" in mock.received

        # Start static scene sc1, then start chaser -> chaser layers without killing sc1
        assert ask(ws, {"a": "scene_go", "id": sc1["id"]})["ok"]
        assert sc1["exec"] in mock.running
        r_go = ask(ws, {"a": "scene_go", "id": ch_scene["id"]})
        assert r_go["ok"], r_go
        assert f"Go Executor {ex}" in mock.received
        assert sc1["exec"] in mock.running and ex in mock.running

        # Update chaser direction + step_fade live
        r_upd = ask(ws, {"a": "chaser_update", "id": ch_scene["id"], "direction": "random", "step_fade": 50})
        assert r_upd["ok"], r_upd
        assert f"StepFade 50 Executor {ex}" in mock.received
        assert r_upd["scene"]["chaser"]["direction"] == "random"
        assert r_upd["scene"]["chaser"]["step_fade"] == 50.0


def test_grand_master_live_readback_sets_ma2_fresh(bridge_cfg):
    def edit_dmx(cfg):
        cfg["fixtures"] = [
            {"id": 1, "label": "Head 1", "type": "DemoHead", "address": "1.001", "footprint": 4, "x": 0.5, "y": 0.5}
        ]
        cfg["dmx_map"] = {"DemoHead": {"dim": 1, "r": 2, "g": 3, "b": 4, "has": ["dim", "rgb"]}}

    settings = {
        **FULL,
        "dmx_seconds": 0.1,
        "safety": {**FULL["safety"], "mode": "full", "allow_fixture_read": True, "allow_master": True},
    }
    def setup_mock(mock):
        mock.grand_master = 78.5
        mock.dmx = {1: 200, 2: 100, 3: 50, 4: 25}

    with bridge_cfg(edit=edit_dmx, settings=settings, confirmed_profiles=True, mock_setup=setup_mock) as (ws, mock, path):
        msg = until(
            ws,
            lambda m: m.get("master") == 78.5
            and (m.get("values_meta") or {}).get("master", {}).get("source") == "ma2"
            and (m.get("values_meta") or {}).get("master", {}).get("freshness") == "fresh",
        )
        assert msg["master"] == 78.5
