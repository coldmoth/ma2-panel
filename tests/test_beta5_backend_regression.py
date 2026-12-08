from ma2panel.commands import dmx_read_chunks, parse_executors_meta


def test_chaser_import_formats():
    kv = 'Exec 1.101 Name=Chase Chaser=yes Priority=Normal'
    table = ('           No.    Name  Sequence  Width  SoftLTP  Chaser  Priority  OffTime\n'
             'Exec 1.101 1.101  Chase Seq       1      On       On      Normal    Default\n')
    assert parse_executors_meta(kv)[0][2]['kind'] == 'chaser'
    assert parse_executors_meta(table)[0][2]['kind'] == 'chaser'


def test_fixture_packing_keeps_heads_whole():
    fixtures = [{'address': f'1.{a:03}', 'footprint': 17} for a in (82, 99, 116, 133, 150)]
    chunks = dmx_read_chunks(fixtures, chunk_size=32)
    for fixture in fixtures:
        start = int(fixture['address'].split('.')[1])
        assert any(a <= start and a + n >= start + 17 for a, n in chunks)


def test_chaser_import_preserves_explicit_layer_and_flash():
    from ma2panel.scenes import merge_scenes
    existing = [
        {'id': 'a', 'exec': '1.101', 'label': 'A', 'kind': 'scene'},
        {'id': 'b', 'exec': '1.102', 'label': 'B', 'kind': 'layer'},
        {'id': 'c', 'exec': '1.103', 'label': 'C', 'kind': 'flash'},
    ]
    incoming = [(x['exec'], x['label'], {'kind': 'chaser'}) for x in existing]
    result, _ = merge_scenes(existing, incoming)
    assert [s['kind'] for s in result] == ['chaser', 'layer', 'flash']


def test_rgbw_white_channel_and_descending_pan_phys_range():
    from ma2panel.commands import live_from_dmx
    from ma2panel.fixtures import parse_fixture_type
    from ma2panel.focus import dmx_to_head_pos

    xml = '''<MA><Module>
      <ChannelType attribute="PAN" coarse="1" fine="2">
        <ChannelFunction from="0" to="100" physfrom="270" physto="-270"/>
      </ChannelType>
      <ChannelType attribute="TILT" coarse="3" fine="4">
        <ChannelFunction from="0" to="100" physfrom="-130" physto="130"/>
      </ChannelType>
      <ChannelType attribute="DIM" coarse="6"/>
      <ChannelType attribute="COLORRGB1" coarse="9"/>
      <ChannelType attribute="COLORRGB2" coarse="10"/>
      <ChannelType attribute="COLORRGB3" coarse="11"/>
      <ChannelType attribute="COLORRGB5" coarse="12"/>
    </Module></MA>'''
    spec = parse_fixture_type(xml)
    assert spec['w'] == 12
    assert not spec.get('color_unsupported')
    fixture = {'id': 12, 'type': 'Oxygen', 'address': '1.116'}
    # Pan -150 deg in ascending -270..270 => norm = (-150 + 270) / 540 = 0.22222 -> raw16 = 14563
    raw16 = round((-150.0 + 270.0) / 540.0 * 65535)
    dmx = {
        116: raw16 >> 8, 117: raw16 & 0xFF,
        118: 128, 119: 0,
        121: 255, 124: 0, 125: 0, 126: 0, 127: 255,
    }
    live = live_from_dmx([fixture], dmx, {'Oxygen': spec})
    assert live[12] == {'dim': 100.0, 'rgb': [100.0, 100.0, 100.0]}
    pos = dmx_to_head_pos(fixture, dmx, {'Oxygen': spec})
    assert abs(pos['pan'] - (-150.0)) < 0.05


def test_relay_422_does_not_jam_queue(tmp_path, monkeypatch):
    import uuid
    from ma2panel.diagnostic_upload import UploadError, Uploader
    from ma2panel import diagnostic_relay

    calls = []
    class FakeRelay:
        def put(self, report_id, report):
            calls.append(report_id)
            if len(calls) == 1:
                raise UploadError('relay_rejected')
            return {'report_id': report_id, 'state': 'sent', 'number': 77}

    monkeypatch.setattr(diagnostic_relay, 'Relay', FakeRelay)
    up = Uploader(tmp_path / 'upload.json', tmp_path / 'missing.json')
    r1, r2 = str(uuid.uuid4()), str(uuid.uuid4())
    assert up.enqueue(r1, lambda: {'a': 1})['ok']
    res1 = up.retry()
    assert res1['error'] == 'relay_rejected'
    assert up.retry() is None  # auto_send disabled after permanent rejection
    enq2 = up.enqueue(r2, lambda: {'a': 2})
    assert enq2['ok'], enq2  # never jammed with 'busy'
    res2 = up.retry()
    assert res2['ok'] and res2['state'] == 'sent' and res2['number'] == 77


from test_bridge import ask, bridge_cfg, until  # noqa: F401


def test_legacy_chaser_auto_upgrade_and_auto_bpm_120(bridge_cfg, monkeypatch):
    from ma2panel import bridge as bridge_mod

    captured_state = []
    orig_reg = bridge_mod.register_api

    def wrap_reg(app, c, local):
        captured_state.append(c.state)
        return orig_reg(app, c, local)

    monkeypatch.setattr(bridge_mod, 'register_api', wrap_reg)

    def edit(cfg):
        cfg['scenes'] = [
            {'id': 's1', 'identity': 'a1' * 16, 'exec': '1.101', 'label': 'Base'},
            {'id': 's2', 'identity': 'b2' * 16, 'exec': '1.102', 'label': 'COLOR STAGE'},
        ]

    with bridge_cfg(edit=edit) as (ws, mock, path):
        # Simulate real hall startup where bpm is still unknown (None)
        captured_state[-1]['bpm'] = None
        # Mark 1.102 as a desk chaser while panel config still has kind unset (legacy import)
        mock.playback_options['1.102'] = {'Priority': 'Normal', 'SoftLTP': 'On', 'Chaser': 'On'}
        mock.speed_bpm = 0.0
        res = ask(ws, {'a': 'scene_go', 'id': 's2'})
        assert res['ok'], res
        assert 'SpecialMaster 3.2 At 120' in mock.received
        assert 'Go Executor 1.102' in mock.received
        assert mock.received.index('SpecialMaster 3.2 At 120') < mock.received.index('Go Executor 1.102')
        assert mock.speed_bpm == 120.0
        assert captured_state[-1]['bpm'] == 120.0
        saved = __import__('json').loads(path.read_text())
        s2 = next(s for s in saved['scenes'] if s['id'] == 's2')
        assert s2['kind'] == 'chaser'
