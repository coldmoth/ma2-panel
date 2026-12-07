"""Regression tests for real grandMA2 3.9 hall bugs reported on LUMA v3.6.0-beta.2."""
import asyncio
import json
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from ma2panel import bridge
from ma2panel.commands import ActionError, parse_executors_meta
from ma2panel.link import PROMPT
from ma2panel.safety import effective_safety, make_guard
from ma2panel.scene_runtime import confirm_chaser_scene, confirm_desk_scene, grand_probe_command
from ma2panel.scenes import merge_scenes
from test_bridge import CONFIG, FULL, ask, bridge_cfg, ready, scene_frame, until


REAL_MA2_LIST_EXECUTOR = (
    "[Channel]>Executing : List Executor 1.1 Thru 1.200\r\n"
    "Exec   1.1  No.=1.1 Name=FRONT PAR 1 Sequence=Seq 39(2) Width=1 SwopProtect=off Chaser=off Priority=Normal PlaybackMaster=Pb None\r\n"
    "Exec 1.101  No.=1.101 Name=COLOR WINDOW Sequence=Seq 42(8) Width=1 Chaser=on Priority=Normal PlaybackMaster=Pb None\r\n"
    "[Channel]>"
)


def test_prompt_regex_accepts_ma2_mode_and_destination_prompts():
    for sample in (
        b"OK\r\n[Channel]>",
        b"OK\r\n[Fixture]>/",
        b"OK\r\nFixture>",
        b"OK\r\nRoot/LiveSetup>",
        b"OK\r\nBlindEdit[Fixture]>",
        b"OK\r\nAdmin[Channel]>",
        b"OK\r\n[Fixture] LiveSetup>",
        b"OK\r\n[LayoutSelection]>",
    ):
        assert PROMPT.search(sample), sample
    for non_prompt in (
        b"OK\r\n",
        b"Error #14: OBJECT DOES NOT EXIST\r\n",
        b"Exec 1.101 Name=Test Chaser=on\r\n",
        b"> not a prompt",
    ):
        assert not PROMPT.search(non_prompt), non_prompt


def test_confirm_chaser_and_desk_scene_accept_real_ma2_39_without_soft_ltp():
    async def run():
        async def send_chaser(cmd):
            assert cmd == "List Executor 1.101"
            return (
                "Executing : List Executor 1.101\r\n"
                "Exec 1.101  No.=1.101 Name=COLOR WINDOW Sequence=Seq 42(8) Width=1 Chaser=on Priority=Normal PlaybackMaster=Pb None\r\n"
                "[Fixture]>"
            )

        await confirm_chaser_scene(send_chaser, "1.101")

        async def send_desk(cmd):
            assert cmd == "List Executor 1.1"
            return (
                "BlindEdit[Fixture]>Executing : List Executor 1.1\r\n"
                "Exec   1.1  No.=1.1 Name=FRONT PAR 1 Sequence=Seq 39(2) Width=1 SwopProtect=off Chaser=off Priority=Normal PlaybackMaster=Pb None\r\n"
                "BlindEdit[Fixture]>"
            )

        await confirm_desk_scene(send_desk, "1.1")

        # Chaser on a desk scene still refuses so the operator runs it as a chaser
        with pytest.raises(ActionError):
            await confirm_desk_scene(send_chaser, "1.101")

        # Missing executor still surfaces scene_missing_on_desk
        async def send_missing(_cmd):
            return "Error #14: OBJECT DOES NOT EXIST\r\n[Fixture]>"

        with pytest.raises(ActionError) as exc:
            await confirm_chaser_scene(send_missing, "1.101")
        assert exc.value.code == "scene_missing_on_desk"

    asyncio.run(run())


def test_parse_executors_meta_and_merge_scenes_detect_desk_source_and_chaser():
    parsed = parse_executors_meta(REAL_MA2_LIST_EXECUTOR)
    assert parsed == [
        ("1.1", "FRONT PAR 1", {"source": "desk"}),
        ("1.101", "COLOR WINDOW", {"source": "desk", "kind": "chaser"}),
    ]
    merged, added = merge_scenes([], parsed)
    assert added == 2
    by_exec = {s["exec"]: s for s in merged}
    assert by_exec["1.1"]["source"] == "desk"
    assert by_exec["1.1"].get("kind") is None
    assert by_exec["1.101"]["source"] == "desk"
    assert by_exec["1.101"]["kind"] == "chaser"

    # Re-importing upgrades scenes that were previously imported without source/kind
    legacy = [{"id": "old-1", "identity": "a" * 32, "exec": "1.101", "label": "OLD"}]
    upgraded, added2 = merge_scenes(legacy, parsed)
    assert added2 == 1
    up_by_exec = {s["exec"]: s for s in upgraded}
    assert up_by_exec["1.101"]["source"] == "desk"
    assert up_by_exec["1.101"]["kind"] == "chaser"
    assert up_by_exec["1.101"]["label"] == "COLOR WINDOW"


def test_live_luma_auto_connects_without_manual_only_lockup(tmp_path, monkeypatch):
    captured = []
    monkeypatch.setattr(bridge, "register_api", lambda app, c, local: captured.append(c))
    cfg = json.loads(Path(CONFIG).read_text())
    cfg["ma2"]["export_dir"] = str(tmp_path)
    bridge.create_app(
        cfg,
        mock=False,
        config_path=str(tmp_path / "config.json"),
        settings={"safety": {"mode": "full"}},
        live_luma=True,
    )
    c = captured[0]
    try:
        assert c.link.manual_only is False
        assert c.link.manual is False
    finally:
        bridge.log.removeHandler(c.diag_handler)


def test_imported_desk_fader_scene_and_chaser_launch_and_track_panel_running(tmp_path, monkeypatch):
    captured = []
    monkeypatch.setattr(bridge, "register_api", lambda app, c, local: captured.append(c))
    cfg = json.loads(Path(CONFIG).read_text())
    cfg["ma2"]["export_dir"] = str(tmp_path)
    cfg["scenes"] = [
        {"id": "front1", "identity": "1" * 32, "exec": "1.1", "label": "FRONT PAR 1", "source": "desk"},
        {"id": "ch1", "identity": "2" * 32, "exec": "1.101", "label": "COLOR WINDOW", "source": "desk", "kind": "chaser"},
    ]
    bridge.create_app(
        cfg,
        mock=True,
        config_path=str(tmp_path / "config.json"),
        settings={**FULL, "poll_seconds": 0},
    )
    c = captured[0]
    c.link.state = "logged_in"
    c.link._writer = SimpleNamespace(is_closing=lambda: False)
    c.state["show"] = {"name": "Mock show", "source": "ma2"}

    async def scenario():
        sent = []

        async def fake_send(line, **kw):
            sent.append(line)
            if line == "ListVar":
                return True, "Global : $SHOWFILE = Mock show\r\n"
            if line == "List Executor 1.1":
                return True, "Exec 1.1 No.=1.1 Name=FRONT PAR 1 Sequence=Seq 39(2) Width=1 Chaser=off Priority=Normal\r\n"
            if line == "List Executor 1.101":
                return True, "Exec 1.101 No.=1.101 Name=COLOR WINDOW Sequence=Seq 42(8) Width=1 Chaser=on Priority=Normal\r\n"
            return True, "OK\r\n"

        c.link.send = fake_send
        ws = object()
        c.sessions[ws] = {"selection": [], "base": None}

        res1 = await c.handle(ws, json.dumps(scene_frame(c.config_msg()["config"], {"a": "scene_go", "id": "front1"})))
        assert res1["ok"], res1
        assert "Executor 1.1 At 100" in sent
        assert "Goto Cue 1 Executor 1.1 Fade 0" in sent
        assert c.scenes_msg()["panel_running"] == {"front1": True}

        res2 = await c.handle(ws, json.dumps(scene_frame(c.config_msg()["config"], {"a": "scene_go", "id": "ch1"})))
        assert res2["ok"], res2
        assert "Go Executor 1.101" in sent
        assert c.scenes_msg()["panel_running"] == {"front1": True, "ch1": True}

        res3 = await c.handle(ws, json.dumps(scene_frame(c.config_msg()["config"], {"a": "scene_off", "id": "front1"})))
        assert res3["ok"], res3
        assert "Off Executor 1.1" in sent
        assert c.scenes_msg()["panel_running"] == {"ch1": True}

    try:
        asyncio.run(scenario())
    finally:
        bridge.log.removeHandler(c.diag_handler)


def test_poll_running_backs_off_when_real_ma2_omits_running_column(tmp_path, monkeypatch):
    captured = []
    monkeypatch.setattr(bridge, "register_api", lambda app, c, local: captured.append(c))
    cfg = json.loads(Path(CONFIG).read_text())
    cfg["ma2"]["export_dir"] = str(tmp_path)
    cfg["scenes"] = [
        {"id": f"s{i}", "identity": f"{i:032x}", "exec": f"1.{i}", "label": f"Scene {i}", "source": "desk"}
        for i in range(1, 15)
    ]
    bridge.create_app(
        cfg,
        mock=True,
        config_path=str(tmp_path / "config.json"),
        settings={**FULL, "poll_seconds": 0.02},
    )
    c = captured[0]
    c.link.state = "logged_in"
    c.link._writer = SimpleNamespace(is_closing=lambda: False)
    c.state["show"] = {"name": "Mock show", "source": "ma2"}

    async def scenario():
        list_calls = []

        async def fake_send(line, **kw):
            if line == "ListVar":
                return True, "Global : $SHOWFILE = Mock show\r\n"
            if line.startswith("List Executor "):
                list_calls.append(line)
                ex = line.split()[-1]
                return True, f"Exec {ex} No.={ex} Name=Scene Sequence=Seq 1(2) Width=1 Chaser=off Priority=Normal\r\n"
            return True, "OK\r\n"

        c.link.send = fake_send
        task = asyncio.create_task(c.poll_running())
        try:
            await asyncio.sleep(0.08)
            # Only 1 executor probed — stopped immediately once MA2 3.9 format had no running column!
            assert len(list_calls) == 1, list_calls
        finally:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)

    try:
        asyncio.run(scenario())
    finally:
        bridge.log.removeHandler(c.diag_handler)


def test_blackout_release_returns_heads_home_and_clears_playbacks(bridge_cfg):
    with bridge_cfg() as (ws, mock, _path):
        mock.grand_master = 80.0
        mock.programmer = {12: {"dim": 75, "pan": 20, "tilt": 80}}
        mock.sim_programmer = {12: {"dim": 75, "pan": 20, "tilt": 80}}
        assert ask(ws, {"a": "scene_go", "id": "pianist"})["ok"]
        assert "1.101" in mock.running

        before = len(mock.received)
        res = ask(ws, {"a": "blackout", "release": True})
        assert res["ok"], res
        sent = mock.received[before:]
        assert "SpecialMaster 2.1 At 0" in sent
        assert "ClearAll" in sent
        assert "Off Executor 1.101" in sent
        assert mock.grand_master == 0
        assert "1.101" not in mock.running
        assert mock.sim_programmer == {}


def test_show_dirty_and_optional_save_show_after_scene_create(bridge_cfg):
    with bridge_cfg(settings={"safety": {"mode": "full", "allow_show_save": True}}) as (ws, mock, _path):
        assert ask(ws, {"a": "select_fixtures", "ids": [12]})["ok"]
        # Store without save_show -> show_dirty becomes True
        ws.send_json({"a": "scene_create", "exec": "1.120", "confirm": "1.120", "page": 1, "label": "DirtyScene"})
        seen_dirty = False
        while True:
            m = ws.receive_json()
            if m.get("status", {}).get("show_dirty") is True:
                seen_dirty = True
            if m.get("a") == "scene_create" and "ok" in m:
                assert m["ok"], m
                break
        assert seen_dirty

        # Explicit show_save clears show_dirty
        ws.send_json({"a": "show_save"})
        seen_clean = False
        while True:
            m = ws.receive_json()
            if "status" in m and m["status"].get("show_dirty") is False:
                seen_clean = True
            if m.get("a") == "show_save" and "ok" in m:
                assert m["ok"], m
                break
        assert seen_clean

        # Store with save_show=True runs SaveShow automatically and keeps show_dirty False
        before = len(mock.received)
        ws.send_json({"a": "scene_create", "exec": "1.121", "confirm": "1.121", "page": 1, "label": "AutoSaved", "save_show": True})
        last_dirty = None
        while True:
            m = ws.receive_json()
            if "status" in m and "show_dirty" in m["status"]:
                last_dirty = m["status"]["show_dirty"]
            if m.get("a") == "scene_create" and "ok" in m:
                assert m["ok"], m
                assert m.get("show_saved") is True
                break
        assert last_dirty is False
        assert "SaveShow" in mock.received[before:]


def test_grand_master_probe_allowed_with_allow_master_and_runs_before_sleep():
    safety = effective_safety({"safety": {"mode": "store", "allow_master": True}})
    guard = make_guard(safety)
    assert guard(grand_probe_command("0" * 16)) is None
