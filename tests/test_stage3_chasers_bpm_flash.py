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
    assert guard('SpecialMaster 3.2 At 15') is None
    assert guard('SpecialMaster 3.2 At 300') is None
    assert guard('SpecialMaster 3.2 At 301')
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

        # 1. BPM set sends SpecialMaster 3.2 At 132 and updates mock.speed_bpm
        r_bpm = ask(ws, {"a": "bpm_set", "bpm": 132})
        assert r_bpm["ok"], r_bpm
        assert "SpecialMaster 3.2 At 132" in mock.received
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


def test_chaser_draft_guards():
    drafts = set()
    safety = {**DEFAULT_SAFETY, 'mode': 'store', 'allowed_scenes': ['1.101'], 'store_execs': ['1.102']}
    guard = make_guard(safety, chaser_draft_execs=drafts)

    # Without active draft: multi-cue store, /Overwrite, Delete Cue, Delete Executor /NC are blocked
    assert guard('Store Executor 1.102 Cue 2 /Source=Output /Use=Allforselected')
    assert guard('Store Executor 1.102 Cue 1 /Source=Output /Use=Allforselected /Overwrite')
    assert guard('Store Executor 1.102 Cue 1 /Source=Prog /Use=Active /CueOnly')
    assert guard('Delete Cue 2 Executor 1.102 /NC')
    assert guard('Delete Executor 1.102 /NC')

    # With 1.102 registered as active draft: permitted strictly for 1.102
    drafts.add('1.102')
    assert guard('Store Executor 1.102 Cue 2 /Source=Output /Use=Allforselected') is None
    assert guard('Store Executor 1.102 Cue 1 /Source=Output /Use=Allforselected /Overwrite') is None
    assert guard('Store Executor 1.102 Cue 1 /Source=Prog /Use=Active /CueOnly') is None
    assert guard('Delete Cue 2 Executor 1.102 /NC') is None
    assert guard('Delete Executor 1.102 /NC') is None
    assert guard('Goto Cue 2 Executor 1.102 Fade 0') is None
    assert guard('Off Executor 1.102') is None

    # Another executor outside store_execs or draft remains blocked
    assert guard('Delete Cue 2 Executor 1.101 /NC')
    assert guard('Delete Executor 1.101 /NC')
    drafts.add('1.199')
    assert guard('Delete Cue 2 Executor 1.199 /NC')
    assert guard('Store Executor 1.199 Cue 2 /Source=Output /Use=Allforselected')


def _seed_chaser_fixtures(cfg):
    _seed_two_scenes(cfg)
    cfg["fixtures"] = [
        {"id": 11, "label": "Bar 1", "type": "LED", "address": "1.001", "footprint": 4, "x": 0.2, "y": 0.2},
        {"id": 12, "label": "Bar 2", "type": "LED", "address": "1.005", "footprint": 4, "x": 0.5, "y": 0.2},
        {"id": 13, "label": "Bar 3", "type": "LED", "address": "1.009", "footprint": 4, "x": 0.8, "y": 0.2},
    ]


def test_chaser_generate_pattern_and_layering(bridge_cfg):
    with bridge_cfg(edit=_seed_chaser_fixtures) as (ws, mock, path):
        r_find = ask(ws, {"a": "scene_slot_find", "request": "gen-slot-1", "page": 1})
        assert r_find["ok"], r_find
        offer = until(ws, lambda m: (m.get("scene_slot") or {}).get("state") == "ready")["scene_slot"]

        r_gen = ask(
            ws,
            {
                "a": "chaser_generate",
                "label": "Волна баров",
                "page": 1,
                "exec": offer["exec"],
                "confirm": offer["exec"],
                "token": offer["token"],
                "direction": "forward",
                "step_fade": 15,
                "speed_master": "3.1",
                "steps": [
                    {"label": "#1", "items": [{"ids": [12, 13], "dim": 0}, {"ids": [11], "dim": 100}]},
                    {"label": "#2", "items": [{"ids": [11, 13], "dim": 0}, {"ids": [12], "dim": 100}]},
                    {"label": "#3", "items": [{"ids": [11, 12], "dim": 0}, {"ids": [13], "dim": 100}]},
                ],
            },
        )
        assert r_gen["ok"], r_gen
        ch = r_gen["scene"]
        ex = ch["exec"]
        assert ch["kind"] == "chaser"
        assert len(ch["chaser"]["steps"]) == 3
        assert f"Store Executor {ex} Cue 1 /Source=Prog /Use=Active /CueOnly" in mock.received
        assert f"Store Executor {ex} Cue 2 /Source=Prog /Use=Active /CueOnly" in mock.received
        assert f"Store Executor {ex} Cue 3 /Source=Prog /Use=Active /CueOnly" in mock.received
        assert f"Assign Executor {ex} /chaser=on" in mock.received
        assert f"StepFade 15 Executor {ex}" in mock.received


def test_chaser_live_draft_capture_preview_delete_commit_and_cancel(bridge_cfg):
    with bridge_cfg(edit=_seed_chaser_fixtures) as (ws, mock, path):
        # 1. Start draft, capture 1 step, then cancel -> deletes temporary executor cleanly
        r_find1 = ask(ws, {"a": "scene_slot_find", "request": "draft-slot-1", "page": 1})
        assert r_find1["ok"], r_find1
        offer1 = until(ws, lambda m: (m.get("scene_slot") or {}).get("state") == "ready")["scene_slot"]

        r_start1 = ask(
            ws,
            {
                "a": "chaser_draft_start",
                "page": 1,
                "exec": offer1["exec"],
                "confirm": offer1["exec"],
                "token": offer1["token"],
                "scope": "selected",
                "fixture_ids": [11, 12, 13],
            },
        )
        assert r_start1["ok"], r_start1
        ex1 = offer1["exec"]
        assert ask(ws, {"a": "chaser_draft_capture"})["ok"]
        assert f"Store Executor {ex1} Cue 1 /Source=Output /Use=Allforselected" in mock.received
        assert ex1 in mock.rows

        r_cancel = ask(ws, {"a": "chaser_draft_cancel"})
        assert r_cancel["ok"], r_cancel
        assert f"Delete Executor {ex1} /NC" in mock.received
        assert ex1 not in mock.rows

        # 2. Start a second draft, record steps, overwrite, preview, remove, add from scene, commit
        r_find2 = ask(ws, {"a": "scene_slot_find", "request": "draft-slot-2", "page": 1})
        assert r_find2["ok"], r_find2
        offer2 = until(ws, lambda m: (m.get("scene_slot") or {}).get("request") == "draft-slot-2" and m["scene_slot"].get("state") == "ready")["scene_slot"]
        ex2 = offer2["exec"]

        assert ask(
            ws,
            {
                "a": "chaser_draft_start",
                "page": 1,
                "exec": ex2,
                "confirm": ex2,
                "token": offer2["token"],
                "scope": "selected",
                "fixture_ids": [11, 12],
            },
        )["ok"]

        assert ask(ws, {"a": "chaser_draft_capture", "label": "Первый"})["ok"]
        assert ask(ws, {"a": "chaser_draft_capture", "label": "Второй"})["ok"]
        r_ov = ask(ws, {"a": "chaser_draft_capture", "overwrite_cue": 2, "label": "Второй обновлён"})
        assert r_ov["ok"], r_ov
        assert f"Store Executor {ex2} Cue 2 /Source=Output /Use=Allforselected /Overwrite" in mock.received

        assert ask(ws, {"a": "chaser_draft_preview", "cue": 1})["ok"]
        assert f"Goto Cue 1 Executor {ex2} Fade 0" in mock.received
        assert ask(ws, {"a": "chaser_draft_preview", "cue": None})["ok"]
        assert f"Off Executor {ex2}" in mock.received

        r_rm = ask(ws, {"a": "chaser_draft_remove_step", "cue": 2})
        assert r_rm["ok"], r_rm
        assert f"Delete Cue 2 Executor {ex2} /NC" in mock.received
        assert len(r_rm["chaser_draft"]["steps"]) == 1

        r_add = ask(ws, {"a": "chaser_draft_add_scene", "scene_id": "s1"})
        assert r_add["ok"], r_add
        assert f"Copy Cue 1 Executor 1.101 At Cue 3 Executor {ex2} /CueOnly" in mock.received
        assert len(r_add["chaser_draft"]["steps"]) == 2

        r_commit = ask(
            ws,
            {
                "a": "chaser_draft_commit",
                "label": "Живой чейзер",
                "direction": "bounce",
                "step_fade": 25,
                "speed_master": "3.1",
            },
        )
        assert r_commit["ok"], r_commit
        sc = r_commit["scene"]
        assert sc["kind"] == "chaser"
        assert sc["exec"] == ex2
        assert len(sc["chaser"]["steps"]) == 2
        assert f"Assign Executor {ex2} /chaser=on" in mock.received
        assert f'Label Executor {ex2} "Живой чейзер"' in mock.received

