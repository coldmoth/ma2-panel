"""Tests for v3.5.0 Step 2: corner stages, heights, trusses, whole-hall scene_create, and programmer_clear."""
import json
from pathlib import Path

import pytest

from ma2panel.commands import ActionError, validate_hall, validate_height_z, validate_truss_payload
from ma2panel.show_plans import plan_path
from test_bridge import ask, bridge_cfg, until  # noqa: F401


def test_validate_hall_corners_shapes_heights_and_backward_compat():
    # Legacy hall without new optional fields still validates
    legacy = {"w": 18, "d": 24, "stage": "top", "stageDepth": 4}
    assert validate_hall(legacy) == legacy

    # All 4 corner stages with new optional fields
    for corner in ("top-left", "top-right", "bottom-left", "bottom-right"):
        for shape in ("rect", "diagonal", "arc"):
            h = {
                "w": 20,
                "d": 24,
                "stage": corner,
                "stageDepth": 6,
                "stageWidth": 7,
                "stageShape": shape,
                "ceilingHeight": 8.5,
                "stageHeight": 1.2,
            }
            out = validate_hall(h)
            assert out["stage"] == corner
            assert out["stageShape"] == shape
            assert out["ceilingHeight"] == 8.5
            assert out["stageHeight"] == 1.2

    # Reject invalid stage / shape / ceilingHeight / stageHeight / bools
    with pytest.raises(ActionError):
        validate_hall({**legacy, "stage": "center"})
    with pytest.raises(ActionError):
        validate_hall({**legacy, "stageShape": "triangle"})
    with pytest.raises(ActionError):
        validate_hall({**legacy, "ceilingHeight": 1.5})
    with pytest.raises(ActionError):
        validate_hall({**legacy, "ceilingHeight": 35})
    with pytest.raises(ActionError):
        validate_hall({**legacy, "stageHeight": -0.1})
    with pytest.raises(ActionError):
        validate_hall({**legacy, "stageHeight": 3.5})
    with pytest.raises(ActionError):
        validate_hall({**legacy, "ceilingHeight": True})
    assert validate_height_z(None) is None
    assert validate_height_z(5.25) == 5.25
    with pytest.raises(ActionError):
        validate_height_z(31)
    with pytest.raises(ActionError):
        validate_height_z(-1)


def test_hall_save_and_fixture_z_height(bridge_cfg):
    with bridge_cfg() as (ws, mock, path):
        corner_hall = {
            "w": 20,
            "d": 22,
            "stage": "top-left",
            "stageDepth": 6,
            "stageWidth": 7,
            "stageShape": "diagonal",
            "ceilingHeight": 9,
            "stageHeight": 1.1,
        }
        r = ask(ws, {"a": "hall_save", "hall": corner_hall})
        assert r["ok"], r
        saved = json.loads(path.read_text(encoding="utf-8"))["hall"]
        assert saved == corner_hall

        # Set fixture z via layout_save
        r2 = ask(ws, {"a": "layout_save", "pos": [{"id": 12, "x": 0.3, "y": 0.4, "z": 5.5}]})
        assert r2["ok"], r2
        f12 = next(f for f in json.loads(path.read_text(encoding="utf-8"))["fixtures"] if f["id"] == 12)
        assert f12["z"] == 5.5

        # Update fixture z via fixture_flag and then clear with null
        r3 = ask(ws, {"a": "fixture_flag", "id": 12, "z": 6.2})
        assert r3["ok"], r3
        f12 = next(f for f in json.loads(path.read_text(encoding="utf-8"))["fixtures"] if f["id"] == 12)
        assert f12["z"] == 6.2

        r4 = ask(ws, {"a": "fixture_flag", "id": 12, "z": None})
        assert r4["ok"], r4
        f12 = next(f for f in json.loads(path.read_text(encoding="utf-8"))["fixtures"] if f["id"] == 12)
        assert "z" not in f12

        # Invalid z rejected
        assert not ask(ws, {"a": "layout_save", "pos": [{"id": 12, "x": 0.3, "y": 0.4, "z": 40}]})["ok"]
        assert not ask(ws, {"a": "fixture_flag", "id": 12, "z": -2})["ok"]


def test_truss_crud_undo_and_plan_copy(bridge_cfg):
    # Direct payload validation
    assert validate_truss_payload({"label": "Фронт", "x1": 0.1, "y1": 0.2, "x2": 0.9, "y2": 0.2, "z": 5.5}) == {
        "label": "Фронт",
        "x1": 0.1,
        "y1": 0.2,
        "x2": 0.9,
        "y2": 0.2,
        "z": 5.5,
    }
    with pytest.raises(ActionError):
        validate_truss_payload({"label": "Bad", "x1": -0.1, "y1": 0.2, "x2": 0.9, "y2": 0.2})

    with bridge_cfg() as (ws, mock, path):
        # Default trusses list is empty in config
        assert ws.last_config.get("trusses") == []

        # Create truss t1
        r1 = ask(ws, {"a": "truss_save", "label": "Диагональ", "x1": 0.1, "y1": 0.35, "x2": 0.45, "y2": 0.1, "z": 5.5})
        assert r1["ok"], r1
        assert r1["truss"]["id"] == "t1"
        assert r1["truss"]["z"] == 5.5

        # Edit truss t1 preserving ID
        r2 = ask(ws, {"a": "truss_save", "id": "t1", "label": "Фронт-1", "x1": 0.15, "y1": 0.3, "x2": 0.5, "y2": 0.12, "z": 6.0})
        assert r2["ok"], r2
        assert r2["truss"]["id"] == "t1"
        assert r2["truss"]["label"] == "Фронт-1"

        # Undo reverts edit back to "Диагональ"
        hist = until(ws, lambda m: "history" in m and any(e.get("a") == "truss_save" for e in m["history"]))["history"]
        last_entry = [e for e in hist if e["a"] == "truss_save" and e["undo"]][-1]
        assert ask(ws, {"a": "undo", "n": last_entry["n"]})["ok"]
        saved_trusses = json.loads(path.read_text(encoding="utf-8"))["trusses"]
        assert len(saved_trusses) == 1 and saved_trusses[0]["label"] == "Диагональ"

        # Save fixture z too, then open a new show plan and plan_copy from "Mock show"
        assert ask(ws, {"a": "layout_save", "pos": [{"id": 12, "x": 0.25, "y": 0.3, "z": 4.8}]})["ok"]

        # Delete truss & undo delete
        assert ask(ws, {"a": "truss_delete", "id": "t1"})["ok"]
        assert json.loads(path.read_text(encoding="utf-8"))["trusses"] == []
        hist2 = until(ws, lambda m: "history" in m and any(e.get("a") == "truss_delete" for e in m["history"]))["history"]
        del_entry = [e for e in hist2 if e["a"] == "truss_delete" and e["undo"]][-1]
        assert ask(ws, {"a": "undo", "n": del_entry["n"]})["ok"]
        assert len(json.loads(path.read_text(encoding="utf-8"))["trusses"]) == 1

        # Create another show plan manually on disk to copy FROM
        shows_dir = path.parent / "shows"
        shows_dir.mkdir(exist_ok=True)
        other_plan = json.loads(path.read_text(encoding="utf-8"))
        other_plan["show"] = "Donor Show"
        other_plan["trusses"] = [{"id": "t9", "label": "Контровая", "x1": 0.2, "y1": 0.8, "x2": 0.8, "y2": 0.8, "z": 6.5}]
        for f in other_plan["fixtures"]:
            if f["id"] == 14:
                f["z"] = 7.2
        donor_file = plan_path(shows_dir, "Donor Show", write=True)
        donor_file.write_text(json.dumps(other_plan, ensure_ascii=False), encoding="utf-8")

        rc = ask(ws, {"a": "plan_copy", "from": "Donor Show"})
        assert rc["ok"], rc
        copied_cfg = json.loads(path.read_text(encoding="utf-8"))
        labels = [t["label"] for t in copied_cfg["trusses"]]
        assert "Диагональ" in labels and "Контровая" in labels
        f14 = next(f for f in copied_cfg["fixtures"] if f["id"] == 14)
        assert f14["z"] == 7.2


def test_scene_create_whole_hall_without_selection_and_seamless_clear(bridge_cfg):
    def mark_service(cfg):
        for f in cfg["fixtures"]:
            if f["id"] == 1:
                f["service"] = True
            if f["id"] == 2:
                f["missing"] = True

    with bridge_cfg(mark_service) as (ws, mock, path):
        # Populate programmer / shown via aim + dim (with request_id since dim is in SLIDERS)
        assert ask(ws, {"a": "select_fixtures", "ids": [12]})["ok"]
        assert ask(ws, {"a": "aim", "pan": 15, "tilt": 10})["ok"]
        assert ask(ws, {"a": "dim", "v": 80, "request_id": "dim-1"})["ok"]
        # Clear UI selection so selection is EMPTY before recording!
        assert ask(ws, {"a": "clear"})["ok"]
        before = len(mock.received)

        # Record scene with EMPTY selection (default scope="all", explicit clear_after=True as sent by LUMA)
        r = ask(ws, {"a": "scene_create", "label": "Весь зал", "page": 2, "exec": "2.150", "confirm": "2.150", "clear_after": True})
        assert r["ok"], r

        cmds = mock.received[before:]
        # Fixture selection line excludes service (#1) and missing (#2), includes normal fixtures (e.g. #3, #12)
        fix_line = next(c for c in cmds if c.startswith("Fixture "))
        selected_nums = [int(n) for n in fix_line.removeprefix("Fixture ").split(" + ")]
        assert 1 not in selected_nums
        assert 2 not in selected_nums
        assert 3 in selected_nums and 12 in selected_nums

        # Seamless Goto Cue 1 Fade 0 followed immediately by ClearAll
        assert "Goto Cue 1 Executor 2.150 Fade 0" in cmds
        assert "ClearAll" in cmds
        assert cmds.index("Goto Cue 1 Executor 2.150 Fade 0") < cmds.index("ClearAll")

        # Broadcasted shown is cleared
        shown_frame = until(ws, lambda m: "shown" in m and m["shown"] == {})
        assert shown_frame["shown"] == {}

        # Explicit scope="selected" with empty selection is refused
        r_sel = ask(ws, {"a": "scene_create", "label": "Только выбор", "page": 2, "exec": "2.151", "confirm": "2.151", "scope": "selected"})
        assert not r_sel["ok"]


def test_scene_create_store_mode_respects_allowed_fixtures_and_skips_goto_clear_when_unplayable(bridge_cfg):
    settings = {
        "safety": {
            "mode": "store",
            "allowed_fixtures": [12, 14],
            "allowed_scenes": ["1.101"],
            "store_execs": ["2.150"],
        }
    }
    with bridge_cfg(settings=settings) as (ws, mock, path):
        # Empty selection works with scope="all", restricted to allowed_fixtures=[12, 14]
        before = len(mock.received)
        r = ask(ws, {"a": "scene_create", "label": "Store Only", "page": 2, "exec": "2.150", "confirm": "2.150", "clear_after": True})
        assert r["ok"], r
        cmds = mock.received[before:]
        assert "Fixture 12 + 14" in cmds
        # 2.150 is NOT in allowed_scenes -> must NOT send Goto or ClearAll (would darken hall!)
        assert not any(c.startswith("Goto Cue 1 Executor 2.150") for c in cmds)
        assert "ClearAll" not in cmds


def test_programmer_clear_sends_clearall_and_clears_state(bridge_cfg):
    with bridge_cfg() as (ws, mock, path):
        assert ask(ws, {"a": "select_fixtures", "ids": [12]})["ok"]
        assert ask(ws, {"a": "aim", "pan": 20, "tilt": -10})["ok"]
        # Regular `clear` still only clears UI selection without sending ClearAll
        before_clear = len(mock.received)
        assert ask(ws, {"a": "clear"})["ok"]
        assert "ClearAll" not in mock.received[before_clear:]

        # Re-select and send aim, then call `programmer_clear`
        assert ask(ws, {"a": "select_fixtures", "ids": [12]})["ok"]
        assert ask(ws, {"a": "aim", "pan": 25, "tilt": 5})["ok"]
        before_prog = len(mock.received)
        r = ask(ws, {"a": "programmer_clear"})
        assert r["ok"], r
        assert "ClearAll" in mock.received[before_prog:]
        shown_frame = until(ws, lambda m: "shown" in m and m["shown"] == {})
        assert shown_frame["shown"] == {}

        # Selection was cleared too, so a subsequent aim without re-selecting fails
        assert not ask(ws, {"a": "aim", "pan": 0})["ok"]


def test_truss_fixture_binding_sync_undo_delete_and_plan_copy(bridge_cfg):
    with bridge_cfg() as (ws, mock, path):
        # Create truss t1
        r1 = ask(ws, {"a": "truss_save", "label": "Фронт", "x1": 0.1, "y1": 0.2, "x2": 0.9, "y2": 0.2, "z": 5.5})
        assert r1["ok"], r1
        tid = r1["truss"]["id"]

        # Reject invalid truss_id or out-of-range truss_t
        assert not ask(ws, {"a": "layout_save", "pos": [{"id": 12, "x": 0.1, "y": 0.2, "truss_id": "t999", "truss_t": 0.5}]})["ok"]
        assert not ask(ws, {"a": "layout_save", "pos": [{"id": 12, "x": 0.1, "y": 0.2, "truss_id": tid, "truss_t": 1.5}]})["ok"]

        # Bind fixtures #12, #13, #14 along t1
        rb = ask(
            ws,
            {
                "a": "layout_save",
                "pos": [
                    {"id": 12, "x": 0.1, "y": 0.2, "z": 5.5, "truss_id": tid, "truss_t": 0.0},
                    {"id": 13, "x": 0.5, "y": 0.2, "z": 5.5, "truss_id": tid, "truss_t": 0.5},
                    {"id": 14, "x": 0.9, "y": 0.2, "z": 5.5, "truss_id": tid, "truss_t": 1.0},
                ],
            },
        )
        assert rb["ok"], rb

        # Move & rotate truss to diagonal + change height Z -> all 3 fixtures recalculate atomically
        rm = ask(ws, {"a": "truss_save", "id": tid, "label": "Фронт", "x1": 0.2, "y1": 0.3, "x2": 0.6, "y2": 0.7, "z": 6.2})
        assert rm["ok"], rm
        cfg = json.loads(path.read_text(encoding="utf-8"))
        by_id = {f["id"]: f for f in cfg["fixtures"]}
        assert by_id[12]["x"] == pytest.approx(0.2) and by_id[12]["y"] == pytest.approx(0.3) and by_id[12]["z"] == 6.2
        assert by_id[13]["x"] == pytest.approx(0.4) and by_id[13]["y"] == pytest.approx(0.5) and by_id[13]["z"] == 6.2
        assert by_id[14]["x"] == pytest.approx(0.6) and by_id[14]["y"] == pytest.approx(0.7) and by_id[14]["z"] == 6.2

        # Single Undo reverts BOTH truss AND bound fixtures atomically
        hist = until(ws, lambda m: "history" in m and any(e.get("a") == "truss_save" for e in m["history"]))["history"]
        last_truss = [e for e in hist if e["a"] == "truss_save" and e["undo"]][-1]
        assert ask(ws, {"a": "undo", "n": last_truss["n"]})["ok"]
        cfg_undo = json.loads(path.read_text(encoding="utf-8"))
        by_id_undo = {f["id"]: f for f in cfg_undo["fixtures"]}
        assert by_id_undo[13]["x"] == pytest.approx(0.5) and by_id_undo[13]["y"] == pytest.approx(0.2) and by_id_undo[13]["z"] == 5.5

        # Detach fixture #14 via truss_id: null -> preserves x, y, z and stops following truss
        rd = ask(ws, {"a": "layout_save", "pos": [{"id": 14, "x": 0.9, "y": 0.2, "z": 5.5, "truss_id": None, "truss_t": None}]})
        assert rd["ok"], rd
        assert ask(ws, {"a": "truss_save", "id": tid, "label": "Фронт", "x1": 0.1, "y1": 0.4, "x2": 0.9, "y2": 0.4, "z": 5.8})["ok"]
        cfg_after = json.loads(path.read_text(encoding="utf-8"))
        by_id_after = {f["id"]: f for f in cfg_after["fixtures"]}
        assert "truss_id" not in by_id_after[14] and "truss_t" not in by_id_after[14]
        assert by_id_after[14]["y"] == pytest.approx(0.2) and by_id_after[14]["z"] == 5.5
        assert by_id_after[12]["y"] == pytest.approx(0.4) and by_id_after[12]["z"] == 5.8
        assert by_id_after[13]["y"] == pytest.approx(0.4) and by_id_after[13]["z"] == 5.8

        # Delete truss -> bound fixtures stay at their coordinates, just detached; undo restores binding
        assert ask(ws, {"a": "truss_delete", "id": tid})["ok"]
        cfg_del = json.loads(path.read_text(encoding="utf-8"))
        assert cfg_del["trusses"] == []
        by_id_del = {f["id"]: f for f in cfg_del["fixtures"]}
        assert "truss_id" not in by_id_del[12] and by_id_del[12]["y"] == pytest.approx(0.4) and by_id_del[12]["z"] == 5.8
        assert "truss_id" not in by_id_del[13] and by_id_del[13]["x"] == pytest.approx(0.5)

        hist_del = until(ws, lambda m: "history" in m and any(e.get("a") == "truss_delete" for e in m["history"]))["history"]
        del_entry = [e for e in hist_del if e["a"] == "truss_delete" and e["undo"]][-1]
        assert ask(ws, {"a": "undo", "n": del_entry["n"]})["ok"]
        cfg_restored = json.loads(path.read_text(encoding="utf-8"))
        assert len(cfg_restored["trusses"]) == 1
        by_id_res = {f["id"]: f for f in cfg_restored["fixtures"]}
        assert by_id_res[12]["truss_id"] == tid and by_id_res[12]["truss_t"] == 0.0

        # plan_copy carries over truss_id/truss_t mapped to newly created truss ID
        shows_dir = path.parent / "shows"
        shows_dir.mkdir(exist_ok=True)
        donor = json.loads(path.read_text(encoding="utf-8"))
        donor["show"] = "Donor Bind Show"
        donor["trusses"] = [{"id": "t7", "label": "Контра", "x1": 0.2, "y1": 0.8, "x2": 0.8, "y2": 0.8, "z": 6.4}]
        for f in donor["fixtures"]:
            if f["id"] == 14:
                f["x"], f["y"], f["z"] = 0.5, 0.8, 6.4
                f["truss_id"], f["truss_t"] = "t7", 0.5
            else:
                f.pop("truss_id", None)
                f.pop("truss_t", None)
        plan_path(shows_dir, "Donor Bind Show", write=True).write_text(json.dumps(donor, ensure_ascii=False), encoding="utf-8")

        rc = ask(ws, {"a": "plan_copy", "from": "Donor Bind Show"})
        assert rc["ok"], rc
        copied = json.loads(path.read_text(encoding="utf-8"))
        kontra = next(t for t in copied["trusses"] if t["label"] == "Контра")
        f14_copied = next(f for f in copied["fixtures"] if f["id"] == 14)
        assert f14_copied["truss_id"] == kontra["id"]
        assert f14_copied["truss_t"] == pytest.approx(0.5)
