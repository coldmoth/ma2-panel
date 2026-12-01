import { test } from 'node:test';
import assert from 'node:assert/strict';
import { intersectHallBeam3D } from '../src/beam3d.mjs';
const hall = { w: 18, d: 24, ceilingHeight: 6 };
const hit = (tiltDeg, origin = { x: .5, y: .5, z: 3 }, directionRad = 0) => intersectHallBeam3D({ origin, directionRad, tiltDeg, hall });
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6);
test('down and diagonal rays intersect floor or nearest wall', () => {
  const down = hit(0); assert.equal(down.surface, 'floor'); near(down.x, .5); near(down.distance, 3);
  const floor = hit(45); assert.equal(floor.surface, 'floor'); near(floor.x, 12 / 18);
  const wall = hit(45, { x: .95, y: .5, z: 3 }); assert.equal(wall.surface, 'wall-right'); assert.ok(wall.z > 0);
});
test('horizontal, upward and negative rays hit the actual surface', () => {
  const horizontal = hit(90); assert.equal(horizontal.surface, 'wall-right'); near(horizontal.z, 3);
  const wall = hit(120, { x: .9, y: .5, z: 3 }); assert.equal(wall.surface, 'wall-right'); assert.ok(wall.z > 3);
  const ceiling = hit(135); assert.equal(ceiling.surface, 'ceiling'); near(ceiling.z, 6);
  const negative = hit(-90); assert.equal(negative.surface, 'wall-left'); near(negative.z, 3);
});
test('outward rays at boundaries have zero distance', () => {
  for (const [origin, tilt, direction, surface] of [
    [{x:.5,y:.5,z:0}, 0, 0, 'floor'], [{x:.5,y:.5,z:6}, 135, 0, 'ceiling'], [{x:0,y:.5,z:3}, 90, Math.PI, 'wall-left'],
  ]) { const result = hit(tilt, origin, direction); assert.equal(result.surface, surface); assert.equal(result.distance, 0); }
});
