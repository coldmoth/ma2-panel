import test from "node:test";
import assert from "node:assert/strict";
import {
  hexToPercentRgb, moveColorItem, buildColorMatrixPreview,
  autoOrderFixtures,
  reverseOrder,
  moveOrderItem,
  toggleClickOrder,
  stepIndexAtBeat,
  buildDimmerPatternSteps,
  buildColorPatternSteps,
  buildGroupPatternSteps,
} from "../src/chaserPatterns.mjs";

test("autoOrderFixtures sorts along shared truss, left-right, front-back, clockwise, and ID", () => {
  const trusses = [{ id: "t1", x1: 0.1, y1: 0.2, x2: 0.9, y2: 0.8 }];
  const onTruss = [
    { id: 14, x: 0.8, y: 0.7, truss_id: "t1", truss_t: 0.9 },
    { id: 11, x: 0.2, y: 0.25, truss_id: "t1", truss_t: 0.1 },
    { id: 13, x: 0.5, y: 0.5, truss_id: "t1", truss_t: 0.5 },
  ];
  assert.deepEqual(autoOrderFixtures(onTruss, trusses, "auto"), [11, 13, 14]);
  assert.deepEqual(autoOrderFixtures(onTruss, trusses, "id"), [11, 13, 14]);

  const square = [
    { id: 4, x: 0.2, y: 0.8 }, // bottom-left
    { id: 2, x: 0.8, y: 0.2 }, // top-right
    { id: 1, x: 0.2, y: 0.2 }, // top-left
    { id: 3, x: 0.8, y: 0.8 }, // bottom-right
  ];
  assert.deepEqual(autoOrderFixtures(square, [], "left-right"), [1, 4, 2, 3]);
  assert.deepEqual(autoOrderFixtures(square, [], "front-back"), [1, 2, 4, 3]);
  assert.deepEqual(autoOrderFixtures(square, [], "clockwise"), [1, 2, 3, 4]);
  assert.deepEqual(reverseOrder([1, 2, 3]), [3, 2, 1]);
  assert.deepEqual(moveOrderItem([1, 2, 3], 1, -1), [2, 1, 3]);
  assert.deepEqual(toggleClickOrder([1, 3], 2), [1, 3, 2]);
  assert.deepEqual(toggleClickOrder([1, 3, 2], 3), [1, 2]);
});

test("buildDimmerPatternSteps builds single, tail2, odd_even, edges_in, center_out, and build", () => {
  const ids = [10, 20, 30, 40];
  const single = buildDimmerPatternSteps(ids, { pattern: "single", activeLevel: 100, baseLevel: 10 });
  assert.equal(single.steps.length, 4);
  assert.deepEqual(single.steps[0].items, [
    { ids: [20, 30, 40], dim: 10 },
    { ids: [10], dim: 100 },
  ]);
  assert.equal(single.previewFrames[1][20].dim, 100);
  assert.equal(single.previewFrames[1][10].dim, 10);

  const oddEven = buildDimmerPatternSteps(ids, { pattern: "odd_even", activeLevel: 80, baseLevel: 0 });
  assert.equal(oddEven.steps.length, 2);
  assert.deepEqual(oddEven.steps[0].items[1].ids, [10, 30]);
  assert.deepEqual(oddEven.steps[1].items[1].ids, [20, 40]);

  const edgesIn = buildDimmerPatternSteps(ids, { pattern: "edges_in" });
  assert.equal(edgesIn.steps.length, 2);
  assert.deepEqual(edgesIn.steps[0].items[1].ids, [10, 40]);
  assert.deepEqual(edgesIn.steps[1].items[1].ids, [20, 30]);

  const centerOut = buildDimmerPatternSteps(ids, { pattern: "center_out" });
  assert.deepEqual(centerOut.steps[0].items[1].ids, [20, 30]);
  assert.deepEqual(centerOut.steps[1].items[1].ids, [10, 40]);

  const tail2 = buildDimmerPatternSteps(ids, { pattern: "tail2" });
  assert.equal(tail2.steps.length, 4);
  assert.deepEqual(tail2.steps[3].items[1].ids, [40, 10]);

  const build = buildDimmerPatternSteps(ids, { pattern: "build" });
  assert.equal(build.steps.length, 5);
  assert.deepEqual(build.steps[3].items[0].ids, [10, 20, 30, 40]);
  assert.equal(build.steps[4].items[0].dim, 0);
});

test("buildColorPatternSteps builds dimmer-free color chases and optional dim", () => {
  const ids = [1, 2, 3, 4];
  const colors = [
    { label: "Red", rgb: [100, 0, 0] },
    { label: "Blue", rgb: [0, 0, 100] },
  ];
  const all = buildColorPatternSteps(ids, { pattern: "all", colors, includeDim: false });
  assert.equal(all.steps.length, 2);
  assert.equal("dim" in all.steps[0].items[0], false);
  assert.deepEqual(all.steps[0].items[0].rgb, [100, 0, 0]);

  const wave = buildColorPatternSteps(ids, { pattern: "wave", colors, includeDim: true, dimLevel: 75 });
  assert.equal(wave.steps.length, 4);
  assert.equal(wave.steps[2].items[1].ids[0], 3);
  assert.equal(wave.steps[2].items[1].dim, 75);
  assert.deepEqual(wave.steps[2].items[1].rgb, [0, 0, 100]);

  const shift = buildColorPatternSteps(ids, { pattern: "shift", colors });
  assert.equal(shift.steps.length, 4);
  assert.deepEqual(shift.previewFrames[0][1].rgb, [100, 0, 0]);
  assert.deepEqual(shift.previewFrames[0][2].rgb, [0, 0, 100]);
  assert.deepEqual(shift.previewFrames[1][1].rgb, [0, 0, 100]);
  assert.deepEqual(shift.previewFrames[1][2].rgb, [100, 0, 0]);
});

test("buildGroupPatternSteps expands ordered groups into steps with clean scope", () => {
  const fixtures = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4, missing: true }];
  const groups = [
    { id: "g1", label: "Left", fixtures: [1, 4] },
    { id: "g2", label: "Right", fixtures: [2, 3] },
  ];
  const res = buildGroupPatternSteps(["g1", "g2"], groups, fixtures, { activeLevel: 90, baseLevel: 5 });
  assert.deepEqual(res.scopeIds, [1, 2, 3]);
  assert.equal(res.steps.length, 2);
  assert.deepEqual(res.steps[0].items, [
    { ids: [2, 3], dim: 5 },
    { ids: [1], dim: 90 },
  ]);
  assert.equal(stepIndexAtBeat(0, 3, "bounce"), 0);
  assert.equal(stepIndexAtBeat(2, 3, "bounce"), 2);
  assert.equal(stepIndexAtBeat(3, 3, "bounce"), 1);
  assert.equal(stepIndexAtBeat(1, 3, "backward"), 2);
});


test("color queue helpers and matrix", () => {
  assert.deepEqual(hexToPercentRgb("#f08"), [100, 0, 53]);
  assert.deepEqual(hexToPercentRgb("#123456"), [7, 20, 34]);
  assert.deepEqual(hexToPercentRgb("invalid"), [100, 100, 100]);
  const list = [1, 2, 3];
  assert.deepEqual(moveColorItem(list, 1, 1), [1, 3, 2]);
  assert.deepEqual(moveColorItem(list, 0, -1), list);
  assert.deepEqual(list, [1, 2, 3]);
  const colors = [{rgb: [100, 0, 0]}, {rgb: [0, 0, 100]}];
  const matrix = buildColorMatrixPreview("wave", colors, 8);
  assert.equal(matrix.length, 6);
  assert.equal(matrix[0].length, 8);
  assert.deepEqual(matrix[0][0], colors[1].rgb);
  assert.deepEqual(buildColorMatrixPreview("all", [], 6), []);
});

test("color builder translations exist in both languages", async () => {
  const {en, ru} = await import("../src/messages.mjs");
  for (const lang of [en, ru]) for (const key of ["patColorAllDesc", "patColorOddEvenDesc", "patColorWaveDesc", "patColorShiftDesc", "colorQueue", "clearQueue", "colorQueueHint", "addColor", "customColor", "addCustom", "ma2Presets", "colorOnlyMode", "colorDimMode", "colorDimHint", "moveColorLeft", "moveColorRight", "removeColor", ...["red", "amber", "gold", "green", "cyan", "blue", "violet", "magenta", "white"].map(x => `swatch.${x}`)]) assert.ok(lang[`chaser.${key}`], key);
});
