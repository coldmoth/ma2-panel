import pytest
from ma2panel.commands import ActionError, build
from ma2panel.mock import MockMA2
from ma2panel.safety import effective_safety, make_guard
from test_bridge import ask, until
from test_safety import LIVE, bridge_cfg  # noqa: F401


def test_fader_validation_and_mock():
    cfg = {"scenes": [{"id": "s", "exec": "1.101"}]}
    assert build({"a": "scene_fader", "id": "s", "v": 40}, cfg) == ["Executor 1.101 At 40"]
    with pytest.raises(ActionError):
        build({"a": "scene_fader", "id": "s", "v": 101}, cfg)
    guard = make_guard(effective_safety(LIVE))
    assert guard("Executor 1.101 At 40") is None
    assert guard("Executor 1.102 At 40")
    assert guard("Executor 1.101 At 101")
    mock = MockMA2("panel", None)
    mock.cues["1.101"] = {1: {12: {"dim": 80}}}
    mock.running.add("1.101")
    mock._answer("Executor 1.101 At 50")
    assert mock.output()[12]["dim"] == 40


def test_fader_broadcast(bridge_cfg):
    with bridge_cfg(settings=LIVE) as (ws, mock, _):
        ws.send_json({"a": "scene_fader", "id": "pianist", "v": 35})
        until(ws, lambda m: m.get("faders", {}).get("pianist") == 35)
        assert "Executor 1.101 At 35" in mock.received


def test_layers_and_probe_cache(bridge_cfg):
    from test_bridge import FULL
    with bridge_cfg(settings=FULL, edit=lambda cfg: cfg["scenes"].extend([{"id": "rehearsal", "exec": "1.102", "label": "Rehearsal"}, {"id": "third", "exec": "1.103", "label": "Third"}]), mock_setup=lambda mock: (mock.rows.update({"1.103": "Third"}), mock.cues.update({"1.103": {1: {}}}))) as (ws, mock, _):
        assert ask(ws, {"a": "scene_kind_set", "id": "rehearsal", "kind": "layer"})["ok"]
        assert ask(ws, {"a": "scene_go", "id": "pianist"})["ok"]
        count = sum(x == "List Executor 1.101" for x in mock.received)
        assert count and any("PANELSCENE" in x for x in mock.received)
        assert ask(ws, {"a": "scene_go", "id": "pianist"})["ok"]
        assert sum(x == "List Executor 1.101" for x in mock.received) == count
        assert ask(ws, {"a": "scene_go", "id": "rehearsal"})["ok"]
        assert {"1.101", "1.102"} <= mock.running
        assert ask(ws, {"a": "scene_kind_set", "id": "rehearsal", "kind": "layer"})["ok"]
        assert ask(ws, {"a": "scene_go", "id": "pianist"})["ok"]
        assert sum(x == "List Executor 1.101" for x in mock.received) > count
        assert "1.102" in mock.running
        assert ask(ws, {"a": "scene_go", "id": "third"})["ok"]
        assert "1.101" not in mock.running and {"1.102", "1.103"} <= mock.running
        assert ask(ws, {"a": "scene_off", "id": "rehearsal"})["ok"]
        assert "1.102" not in mock.running


def test_show_plan_accepts_layer_kind():
    from ma2panel.show_plans import validate_auto_plan

    plan = {
        "show": "Concert",
        "fixtures": [],
        "groups": [],
        "scenes": [{"id": "s1", "exec": "1.101", "label": "Layer", "kind": "layer"}],
        "presets": [],
        "attrs": {},
    }
    validate_auto_plan(plan, plan)


def test_scene_color_validation():
    from ma2panel.show_plans import validate_auto_plan
    plan = {"show": "Concert", "fixtures": [], "groups": [], "scenes": [{"id": "s", "exec": "1.101", "label": "S", "color": "#ff5e77"}], "presets": [], "attrs": {}}
    validate_auto_plan(plan, plan)
    plan["scenes"][0]["color"] = "red"
    with pytest.raises(Exception, match="scenes.color"):
        validate_auto_plan(plan, plan)


def test_scene_color_and_reorder(bridge_cfg):
    import json
    with bridge_cfg(edit=lambda cfg: cfg["scenes"].append({"id": "second", "exec": "1.102", "label": "Second"})) as (ws, mock, path):
        assert ask(ws, {"a": "scene_kind_set", "id": "pianist", "color": "#FF5E77"})["scene"]["color"] == "#ff5e77"
        assert not ask(ws, {"a": "scene_kind_set", "id": "pianist", "color": "bad"})["ok"]
        assert "color" not in ask(ws, {"a": "scene_kind_set", "id": "pianist", "color": ""})["scene"]
        for ids in (["pianist"], ["pianist", "pianist"], ["pianist", "unknown"]):
            assert not ask(ws, {"a": "scene_reorder", "ids": ids})["ok"]
        assert ask(ws, {"a": "scene_reorder", "ids": ["second", "pianist"]})["ok"]
        assert [s["id"] for s in ws.last_config["scenes"]] == ["second", "pianist"]
        assert [s["id"] for s in json.loads(path.read_text())["scenes"]] == ["second", "pianist"]


def test_scene_create_metadata(bridge_cfg):
    import json
    with bridge_cfg() as (ws, mock, path):
        action = {"a": "scene_create", "label": "New", "page": 2, "exec": "2.101", "confirm": "2.101", "kind": "bad"}
        before = list(mock.received)
        assert not ask(ws, action)["ok"]
        assert mock.received == before
        action.update(kind="layer", color="#ad79ff")
        assert ask(ws, action)["ok"]
        scene = next(s for s in json.loads(path.read_text())["scenes"] if s["exec"] == "2.101")
        assert scene["kind"] == "layer" and scene["color"] == "#ad79ff"
