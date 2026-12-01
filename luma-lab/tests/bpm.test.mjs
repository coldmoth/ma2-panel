import test from "node:test";
import assert from "node:assert/strict";
import { BPM_MIN, BPM_MAX, TAP_RESET_MS, clampBpm, formatBpm, scaleBpm, recordTap, beatPeriodMs } from "../src/bpm.mjs";

test("clampBpm enforces bounds and 0.1 rounding", () => {
  assert.equal(clampBpm(5), BPM_MIN);
  assert.equal(clampBpm(999), BPM_MAX);
  assert.equal(clampBpm(127.84), 127.8);
  assert.equal(clampBpm(Number.NaN), 120);
});

test("formatBpm renders integers cleanly and decimals with one place", () => {
  assert.equal(formatBpm(120), "120");
  assert.equal(formatBpm(128.5), "128.5");
  assert.equal(formatBpm(null), "—");
});

test("scaleBpm halves and doubles within bounds", () => {
  assert.equal(scaleBpm(120, 0.5), 60);
  assert.equal(scaleBpm(120, 2), 240);
  assert.equal(scaleBpm(20, 0.5), BPM_MIN);
  assert.equal(scaleBpm(200, 2), BPM_MAX);
});

test("recordTap computes BPM from tap intervals and resets after pause", () => {
  let state = recordTap([], 1000);
  assert.equal(state.bpm, null);
  assert.deepEqual(state.taps, [1000]);

  state = recordTap(state.taps, 1500);
  assert.equal(state.bpm, 120);

  state = recordTap(state.taps, 2000);
  assert.equal(state.bpm, 120);

  // Pause longer than TAP_RESET_MS resets sequence
  state = recordTap(state.taps, 2000 + TAP_RESET_MS + 100);
  assert.equal(state.bpm, null);
  assert.equal(state.taps.length, 1);

  // New tempo ~150 BPM (400ms interval)
  state = recordTap(state.taps, state.taps[0] + 400);
  assert.equal(state.bpm, 150);
});

test("beatPeriodMs converts BPM to millisecond period", () => {
  assert.equal(beatPeriodMs(120), 500);
  assert.equal(beatPeriodMs(60), 1000);
});
