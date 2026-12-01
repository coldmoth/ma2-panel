from ma2panel.mock import MockMA2


def test_committed_mock_exposes_output_without_local_files():
    desk = MockMA2('qa', None)
    desk.configure_simulation({'fixtures': [{'id': 1}]})
    desk._reply('Fixture 1'); desk._reply('At 25')
    assert desk.simulation_output()[1]['dim'] == 25


def test_simulation_ltp_scene_overrides_older_programmer_freeze_off():
    desk = MockMA2('qa', None)
    desk.configure_simulation({
        'fixtures': [{'id': 1}, {'id': 2}],
        'scenes': [{'id': 'warm', 'exec': '1.101'}, {'id': 'blue', 'exec': '1.102'}],
    })
    desk.sim_scenes['1.101'][1].update(dim=70, pan=62, tilt=35, rgb=[100, 30, 10])
    desk.sim_scenes['1.102'][1].update(dim=90, pan=40, tilt=75, rgb=[0, 0, 100])

    # Manual overrides before any scene runs (dim=0, pan, tilt, color)
    desk._reply('Fixture 1')
    desk._reply('At 0')
    desk._reply('Attribute "Pan" At -135')   # 25% of [-270, 270]
    desk._reply('Attribute "Tilt" At -67.5') # 25% of [-135, 135]
    desk._reply('Attribute "ColorRGB1" At 0')
    before = desk.simulation_output()[1]
    assert before['dim'] == 0 and before['pan'] == 25 and before['tilt'] == 25 and before['rgb'] == [0, 100, 100]

    # Launching a scene takes LTP ownership of stored attributes
    desk._reply('Goto Cue 1 Executor 1.101 Fade 0')
    scene_out = desk.simulation_output()[1]
    assert scene_out['dim'] == 70
    assert scene_out['pan'] == 62
    assert scene_out['tilt'] == 35
    assert scene_out['rgb'] == [100, 30, 10]

    # A newer manual tweak overrides only the edited attribute(s), starting from live scene RGB
    desk._reply('Fixture 1')
    desk._reply('At 20')
    desk._reply('Attribute "ColorRGB3" At 80')
    tweaked = desk.simulation_output()[1]
    assert tweaked['dim'] == 20
    assert tweaked['pan'] == 62 and tweaked['tilt'] == 35
    assert tweaked['rgb'] == [100, 30, 80]

    # Launching another scene takes LTP ownership again over the newer manual tweak
    desk._reply('Goto Cue 1 Executor 1.102 Fade 0')
    desk._reply('Off Executor 1.101')
    second_out = desk.simulation_output()[1]
    assert second_out['dim'] == 90 and second_out['pan'] == 40 and second_out['tilt'] == 75 and second_out['rgb'] == [0, 0, 100]

    # Stopping the active scene exposes un-cleared programmer values until ClearAll (MA2 Freeze=Off)
    desk._reply('Off Executor 1.102')
    stopped = desk.simulation_output()[1]
    assert stopped['dim'] == 20 and stopped['pan'] == 25 and stopped['tilt'] == 25 and stopped['rgb'] == [100, 30, 80]

    desk._reply('ClearAll')
    cleared = desk.simulation_output()[1]
    assert cleared['dim'] == 0 and cleared['pan'] == 50 and cleared['tilt'] == 50 and cleared['rgb'] == [100, 100, 100]
