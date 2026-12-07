import asyncio
import re

import pytest

from ma2panel.commands import dmx_read_chunks
from ma2panel.diagnostic_upload import PANEL_VERSION_PATTERN
from ma2panel.scene_runtime import confirm_manual_scene, confirm_chaser_scene
from ma2panel.commands import ActionError


def test_read_chunks_pack_gaps_and_respect_universe():
    fixtures = [{'address': '1.001', 'footprint': 9}, {'address': '1.011', 'footprint': 9},
                {'address': '1.510', 'footprint': 3}, {'address': '2.001', 'footprint': 4}]
    assert dmx_read_chunks(fixtures, chunk_size=12) == [(1, 12), (13, 7), (510, 3), (513, 4)]


@pytest.mark.parametrize('version', ['3.6.0-beta.2+abcdef1', '3.6.0-rc.1+abcdef1'])
def test_prerelease_version(version):
    assert re.fullmatch(PANEL_VERSION_PATTERN, version)


@pytest.mark.parametrize('confirm', [confirm_manual_scene, confirm_chaser_scene])
def test_missing_executor(confirm):
    async def send(_):
        return 'WARNING, NO OBJECTS FOUND'
    with pytest.raises(ActionError) as err:
        asyncio.run(confirm(send, '1.101'))
    assert err.value.code == 'scene_missing_on_desk'
