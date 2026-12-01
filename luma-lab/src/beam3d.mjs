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
