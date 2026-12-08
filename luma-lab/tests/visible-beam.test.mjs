import { test } from 'node:test';
import assert from 'node:assert/strict';
import { visibleHallBeamTarget } from '../src/beam3d.mjs';
import { visibleLitColor } from '../src/model.mjs';

test('ceiling upward beam has visible extent', () => {
  const hit = visibleHallBeamTarget({ origin: { x: 0.5, y: 0.5, z: 6 }, directionRad: 0, tiltDeg: 135, hall: { w: 18, d: 24, ceilingHeight: 6 } });
  assert.ok(hit.distance > 0);
});
test('dark lit color uses fallback', () => {
  assert.equal(visibleLitColor([0, 0, 0]), '#ede8ff');
});
