const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

export function intersectHallBeam3D({ origin, directionRad, tiltDeg, hall }) {
  const w = hall?.w || 18, d = hall?.d || 24;
  const h = Number.isFinite(hall?.ceilingHeight) ? clamp(hall.ceilingHeight, 2, 30) : 6;
  const o = [clamp(origin.x, 0, 1) * w, clamp(origin.y, 0, 1) * d, clamp(origin.z ?? 0, 0, h)];
  const theta = Math.abs(tiltDeg) * Math.PI / 180;
  const dir = directionRad + (tiltDeg < 0 ? Math.PI : 0);
  const v = [Math.sin(theta) * Math.cos(dir), Math.sin(theta) * Math.sin(dir), -Math.cos(theta)];
  const bounds = [w, d, h];
  const names = [["wall-left", "wall-right"], ["wall-front", "wall-back"], ["floor", "ceiling"]];
  const eps = 1e-6;
  const result = (p, distance, surface) => ({ x: clamp(p[0], 0, w) / w, y: clamp(p[1], 0, d) / d, z: clamp(p[2], 0, h), distance, surface });
  for (let i = 0; i < 3; i++) {
    if (o[i] <= eps && v[i] < -eps) return result(o, 0, names[i][0]);
    if (o[i] >= bounds[i] - eps && v[i] > eps) return result(o, 0, names[i][1]);
  }
  let best = null;
  for (let i = 0; i < 3; i++) for (let side = 0; side < 2; side++) {
    if (Math.abs(v[i]) < 1e-12) continue;
    const t = ((side ? bounds[i] : 0) - o[i]) / v[i];
    if (t <= eps || (best && t >= best.distance)) continue;
    const p = o.map((x, j) => x + t * v[j]);
    if (p.every((x, j) => x >= -eps && x <= bounds[j] + eps)) best = result(p, t, names[i][side]);
  }
  return best;
}

export function visibleHallBeamTarget({ origin, directionRad, tiltDeg, hall, minThrowM = 2.2 }) {
  const hit = intersectHallBeam3D({ origin, directionRad, tiltDeg, hall });
  const h = Number.isFinite(hall?.ceilingHeight) ? clamp(hall.ceilingHeight, 2, 30) : 6;
  if (hit && !(origin.z >= h - 1e-4 && Math.abs(tiltDeg) > 90) && hit.distance >= 0.25) return hit;
  const w = hall?.w || 18, d = hall?.d || 24;
  const x = clamp(origin.x, 0, 1) * w, y = clamp(origin.y, 0, 1) * d;
  const dir = directionRad + (tiltDeg < 0 ? Math.PI : 0);
  let dx = Math.cos(dir), dy = Math.sin(dir);
  // At a boundary, turn inward so the fallback has a visible extent.
  if ((x <= 1e-6 && dx < 0) || (x >= w - 1e-6 && dx > 0)) dx = -dx;
  if ((y <= 1e-6 && dy < 0) || (y >= d - 1e-6 && dy > 0)) dy = -dy;
  const tx = dx > 1e-9 ? (w - x) / dx : dx < -1e-9 ? -x / dx : Infinity;
  const ty = dy > 1e-9 ? (d - y) / dy : dy < -1e-9 ? -y / dy : Infinity;
  const distance = Math.min(minThrowM, tx, ty);
  return { x: (x + dx * distance) / w, y: (y + dy * distance) / d, z: clamp(origin.z ?? 0, 0, h), distance, surface: "grazing" };
}
