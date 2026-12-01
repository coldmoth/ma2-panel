import pytest
from ma2panel.mock import MockMA2
from ma2panel.commands import live_from_dmx
from ma2panel.focus import dmx_to_head_pos, deg_to_pct


def test_scene_mock_dmx_contains_head_attributes():
    fixture = {'id': 1, 'type': 'head', 'address': '1.001', 'footprint': 10}
    spec = {'dim': 1, 'r': 2, 'g': 3, 'b': 4, 'pos_channels': {
        'pan': {'coarse': 5, 'fine': 6, 'physfrom': -270, 'physto': 270},
        'tilt': {'coarse': 7, 'fine': 8, 'physfrom': -135, 'physto': 135},
        'zoom': {'coarse': 9}, 'focus': {'coarse': 10}}}
    cfg = {'fixtures': [fixture], 'dmx_map': {'head': spec}, 'scenes': [{'exec': '1.101'}]}
    mock = MockMA2('test', None)
    mock.configure_simulation(cfg)
    mock.sim_scenes['1.101'][1].update(dim=65, rgb=[100, 58, 20], pan=50, tilt=60, zoom=35, focus=20)
    mock._simulate('Goto Cue 1 Executor 1.101')
    dmx = mock._simulation_dmx()
    live = live_from_dmx([fixture], dmx, cfg['dmx_map'])[1]
    pos = dmx_to_head_pos(fixture, dmx, cfg['dmx_map'], cfg)
    assert live['dim'] == pytest.approx(65, abs=0.3)
    assert live['rgb'] == pytest.approx([100, 58, 20], abs=0.3)
    assert deg_to_pct('pan', pos['pan'], cfg) == pytest.approx(50, abs=0.1)
    assert deg_to_pct('tilt', pos['tilt'], cfg) == pytest.approx(60, abs=0.1)
    assert pos['zoom'] == pytest.approx(35, abs=0.3)
