export const BPM_MIN = 15;
export const BPM_MAX = 300;
export const TAP_RESET_MS = 2500;
export const TAP_WINDOW = 5;

export function clampBpm(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 120;
  const clamped = Math.max(BPM_MIN, Math.min(BPM_MAX, num));
  return Math.round(clamped * 10) / 10;
}

export function formatBpm(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  const rounded = Math.round(value * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function scaleBpm(current, factor) {
  const base = typeof current === "number" && Number.isFinite(current) ? current : 120;
  return clampBpm(base * factor);
}

export function recordTap(taps = [], now = performance.now()) {
  const prev = Array.isArray(taps) ? taps : [];
  if (prev.length > 0 && now - prev[prev.length - 1] > TAP_RESET_MS) {
    return { taps: [now], bpm: null };
  }
  const next = [...prev, now].slice(-TAP_WINDOW);
  if (next.length < 2) {
    return { taps: next, bpm: null };
  }
  const intervals = [];
  for (let i = 1; i < next.length; i++) {
    const dt = next[i] - next[i - 1];
    if (dt > 50) intervals.push(dt);
  }
  if (!intervals.length) {
    return { taps: next, bpm: null };
  }
  const avgMs = intervals.reduce((acc, v) => acc + v, 0) / intervals.length;
  return { taps: next, bpm: clampBpm(60000 / avgMs) };
}

export function beatPeriodMs(bpm) {
  const safe = typeof bpm === "number" && Number.isFinite(bpm) ? clampBpm(bpm) : 120;
  return Math.round(60000 / safe);
}
