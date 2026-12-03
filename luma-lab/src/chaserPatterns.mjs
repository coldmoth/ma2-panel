import { clamp } from "./model.mjs";

export const MAX_CHASER_STEPS = 24;

export const DEFAULT_COLOR_SWATCHES = [
  { id: "red", label: "Red", rgb: [100, 8, 12] },
  { id: "amber", label: "Amber", rgb: [100, 52, 0] },
  { id: "gold", label: "Warm", rgb: [100, 82, 42] },
  { id: "green", label: "Green", rgb: [10, 100, 28] },
  { id: "cyan", label: "Cyan", rgb: [0, 92, 100] },
  { id: "blue", label: "Blue", rgb: [12, 32, 100] },
  { id: "violet", label: "Violet", rgb: [56, 18, 100] },
  { id: "magenta", label: "Magenta", rgb: [100, 12, 68] },
  { id: "white", label: "White", rgb: [100, 100, 100] },
];

export function autoOrderFixtures(fixtures = [], trusses = [], mode = "auto") {
  const valid = (fixtures || []).filter((f) => f && !f.missing && Number.isInteger(f.id));
  if (valid.length <= 1) return valid.map((f) => f.id);

  const byLeftRight = (a, b) =>
    (Number.isFinite(a.x) ? a.x : 0.5) - (Number.isFinite(b.x) ? b.x : 0.5) ||
    (Number.isFinite(a.y) ? a.y : 0.5) - (Number.isFinite(b.y) ? b.y : 0.5) ||
    a.id - b.id;

  const byFrontBack = (a, b) =>
    (Number.isFinite(a.y) ? a.y : 0.5) - (Number.isFinite(b.y) ? b.y : 0.5) ||
    (Number.isFinite(a.x) ? a.x : 0.5) - (Number.isFinite(b.x) ? b.x : 0.5) ||
    a.id - b.id;

  const byId = (a, b) => a.id - b.id;

  const sameTruss =
    valid[0].truss_id != null &&
    valid.every((f) => f.truss_id === valid[0].truss_id && Number.isFinite(f.truss_t));

  if (mode === "id") {
    return [...valid].sort(byId).map((f) => f.id);
  }
  if (mode === "left-right") {
    return [...valid].sort(byLeftRight).map((f) => f.id);
  }
  if (mode === "front-back") {
    return [...valid].sort(byFrontBack).map((f) => f.id);
  }
  if (mode === "clockwise") {
    const cx = valid.reduce((s, f) => s + (Number.isFinite(f.x) ? f.x : 0.5), 0) / valid.length;
    const cy = valid.reduce((s, f) => s + (Number.isFinite(f.y) ? f.y : 0.5), 0) / valid.length;
    const angleOf = (f) => {
      const a = Math.atan2((Number.isFinite(f.y) ? f.y : 0.5) - cy, (Number.isFinite(f.x) ? f.x : 0.5) - cx);
      // Start at 9 o'clock (-PI) and sweep clockwise in screen coordinates (y down)
      return (a + Math.PI + 2 * Math.PI) % (2 * Math.PI);
    };
    return [...valid]
      .sort((a, b) => angleOf(a) - angleOf(b) || byLeftRight(a, b))
      .map((f) => f.id);
  }
  if (mode === "truss" || (mode === "auto" && sameTruss)) {
    const trussOrder = new Map();
    const sortedTrusses = [...(trusses || [])].sort((a, b) => {
      const ax = ((a.x1 ?? 0) + (a.x2 ?? 0)) / 2;
      const bx = ((b.x1 ?? 0) + (b.x2 ?? 0)) / 2;
      const ay = ((a.y1 ?? 0) + (a.y2 ?? 0)) / 2;
      const by = ((b.y1 ?? 0) + (b.y2 ?? 0)) / 2;
      return ay - by || ax - bx;
    });
    sortedTrusses.forEach((tr, idx) => trussOrder.set(tr.id, idx));
    return [...valid]
      .sort((a, b) => {
        const ta = a.truss_id != null ? (trussOrder.get(a.truss_id) ?? 999) : 1000;
        const tb = b.truss_id != null ? (trussOrder.get(b.truss_id) ?? 999) : 1000;
        if (ta !== tb) return ta - tb;
        if (a.truss_id != null && b.truss_id != null && Number.isFinite(a.truss_t) && Number.isFinite(b.truss_t)) {
          const diff = a.truss_t - b.truss_t;
          if (Math.abs(diff) > 1e-6) return diff;
        }
        return byLeftRight(a, b);
      })
      .map((f) => f.id);
  }
  return [...valid].sort(byLeftRight).map((f) => f.id);
}

export function reverseOrder(ids = []) {
  return [...ids].reverse();
}

export function moveOrderItem(ids = [], index, delta) {
  const target = index + delta;
  if (index < 0 || index >= ids.length || target < 0 || target >= ids.length) return ids;
  const next = [...ids];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

export function toggleClickOrder(ids = [], fid) {
  if (!Number.isInteger(fid)) return ids;
  if (ids.includes(fid)) return ids.filter((id) => id !== fid);
  return [...ids, fid];
}

export function stepIndexAtBeat(beatIndex, stepCount, direction = "forward") {
  if (stepCount <= 0) return 0;
  const i = Math.max(0, Math.floor(beatIndex));
  if (direction === "backward") {
    return (((-i) % stepCount) + stepCount) % stepCount;
  }
  if (direction === "bounce" && stepCount > 1) {
    const cycle = 2 * stepCount - 2;
    const k = i % cycle;
    return k < stepCount ? k : cycle - k;
  }
  if (direction === "random") {
    return ((i * 1103515245 + 12345) & 0x7fffffff) % stepCount;
  }
  return i % stepCount;
}

function uniqueIds(ids) {
  const seen = new Set();
  const out = [];
  for (const raw of ids || []) {
    const id = Number(raw);
    if (Number.isInteger(id) && id > 0 && !seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

function colorProps(colorRgb, colorPreset) {
  if (colorPreset && /^\d+\.\d+$/.test(String(colorPreset).trim())) {
    return { preset: String(colorPreset).trim() };
  }
  if (Array.isArray(colorRgb) && colorRgb.length === 3) {
    return { rgb: colorRgb.map((c) => Math.round(clamp(Number(c) || 0, 0, 100) * 10) / 10) };
  }
  return {};
}

export function buildDimmerPatternSteps(
  orderedIds = [],
  { pattern = "single", activeLevel = 100, baseLevel = 0, colorRgb = null, colorPreset = null } = {},
) {
  const ids = uniqueIds(orderedIds);
  if (ids.length < 2) return { steps: [], previewFrames: [] };
  const active = Math.round(clamp(Number(activeLevel), 0, 100) * 10) / 10;
  const base = Math.round(clamp(Number(baseLevel), 0, 100) * 10) / 10;
  const color = colorProps(colorRgb, colorPreset);
  const previewRgb = Array.isArray(colorRgb) && colorRgb.length === 3 ? colorRgb : null;

  let activeGroups = [];
  const n = ids.length;
  if (pattern === "odd_even") {
    activeGroups = [
      ids.filter((_, idx) => idx % 2 === 0),
      ids.filter((_, idx) => idx % 2 === 1),
    ];
  } else if (pattern === "tail2" && n >= 3) {
    const count = Math.min(n, MAX_CHASER_STEPS);
    for (let i = 0; i < count; i++) {
      activeGroups.push([ids[i], ids[(i + 1) % n]]);
    }
  } else if (pattern === "edges_in" || pattern === "center_out") {
    if (n === 2) {
      activeGroups = [[ids[0]], [ids[1]]];
    } else {
      const pairs = [];
      let lo = 0;
      let hi = n - 1;
      while (lo <= hi && pairs.length < MAX_CHASER_STEPS) {
        pairs.push(lo === hi ? [ids[lo]] : [ids[lo], ids[hi]]);
        lo++;
        hi--;
      }
      activeGroups = pattern === "center_out" ? pairs.reverse() : pairs;
    }
  } else if (pattern === "build") {
    const maxActive = Math.min(n, MAX_CHASER_STEPS - 1);
    for (let i = 0; i < maxActive; i++) {
      activeGroups.push(ids.slice(0, i + 1));
    }
    activeGroups.push([]); // clean reset beat before looping
  } else {
    // "single"
    const count = Math.min(n, MAX_CHASER_STEPS);
    for (let i = 0; i < count; i++) {
      activeGroups.push([ids[i]]);
    }
  }

  const steps = [];
  const previewFrames = [];
  activeGroups.slice(0, MAX_CHASER_STEPS).forEach((actList, idx) => {
    const actSet = new Set(actList);
    const restList = ids.filter((id) => !actSet.has(id));
    const items = [];
    if (restList.length > 0) {
      items.push({ ids: restList, dim: base, ...color });
    }
    if (actList.length > 0) {
      items.push({ ids: actList, dim: active, ...color });
    }
    steps.push({ label: `#${idx + 1}`, items });
    const frame = {};
    for (const id of ids) {
      frame[id] = {
        dim: actSet.has(id) ? active : base,
        ...(previewRgb ? { rgb: previewRgb } : {}),
      };
    }
    previewFrames.push(frame);
  });

  return { steps, previewFrames };
}

export function buildColorPatternSteps(
  orderedIds = [],
  { pattern = "all", colors = [], includeDim = false, dimLevel = 100 } = {},
) {
  const ids = uniqueIds(orderedIds);
  const palette = (colors || []).filter(
    (c) => c && ((Array.isArray(c.rgb) && c.rgb.length === 3) || (c.preset && /^\d+\.\d+$/.test(String(c.preset)))),
  );
  if (ids.length < 1 || palette.length < 2) return { steps: [], previewFrames: [] };

  const dimObj = includeDim ? { dim: Math.round(clamp(Number(dimLevel), 0, 100) * 10) / 10 } : {};
  const previewDim = includeDim ? clamp(Number(dimLevel), 0, 100) : 100;
  const steps = [];
  const previewFrames = [];
  const n = ids.length;
  const cCount = palette.length;

  const entryColor = (entry) => colorProps(entry.rgb, entry.preset);
  const entryPreviewRgb = (entry) => (Array.isArray(entry.rgb) && entry.rgb.length === 3 ? entry.rgb : [100, 100, 100]);

  if (pattern === "odd_even" && n >= 2) {
    const evenIds = ids.filter((_, idx) => idx % 2 === 0);
    const oddIds = ids.filter((_, idx) => idx % 2 === 1);
    const count = Math.min(cCount, MAX_CHASER_STEPS);
    for (let s = 0; s < count; s++) {
      const cA = palette[s % cCount];
      const cB = palette[(s + 1) % cCount];
      steps.push({
        label: `#${s + 1}`,
        items: [
          { ids: evenIds, ...dimObj, ...entryColor(cA) },
          { ids: oddIds, ...dimObj, ...entryColor(cB) },
        ],
      });
      const frame = {};
      evenIds.forEach((id) => {
        frame[id] = { dim: previewDim, rgb: entryPreviewRgb(cA) };
      });
      oddIds.forEach((id) => {
        frame[id] = { dim: previewDim, rgb: entryPreviewRgb(cB) };
      });
      previewFrames.push(frame);
    }
  } else if (pattern === "wave" && n >= 2) {
    const baseC = palette[0];
    const accentC = palette[1];
    const count = Math.min(n, MAX_CHASER_STEPS);
    for (let s = 0; s < count; s++) {
      const actId = ids[s];
      const restIds = ids.filter((id) => id !== actId);
      const items = [];
      if (restIds.length > 0) items.push({ ids: restIds, ...dimObj, ...entryColor(baseC) });
      items.push({ ids: [actId], ...dimObj, ...entryColor(accentC) });
      steps.push({ label: `#${s + 1}`, items });
      const frame = {};
      restIds.forEach((id) => {
        frame[id] = { dim: previewDim, rgb: entryPreviewRgb(baseC) };
      });
      frame[actId] = { dim: previewDim, rgb: entryPreviewRgb(accentC) };
      previewFrames.push(frame);
    }
  } else if (pattern === "shift" && n >= 2) {
    const count = Math.min(Math.max(n, cCount), MAX_CHASER_STEPS);
    for (let s = 0; s < count; s++) {
      // Group fixtures sharing the same color index in this step for compact MA2 commands
      const buckets = new Map();
      const frame = {};
      ids.forEach((id, idx) => {
        const ci = (((idx - s) % cCount) + cCount) % cCount;
        if (!buckets.has(ci)) buckets.set(ci, []);
        buckets.get(ci).push(id);
        frame[id] = { dim: previewDim, rgb: entryPreviewRgb(palette[ci]) };
      });
      const items = [...buckets.entries()].map(([ci, bucketIds]) => ({
        ids: bucketIds,
        ...dimObj,
        ...entryColor(palette[ci]),
      }));
      steps.push({ label: `#${s + 1}`, items });
      previewFrames.push(frame);
    }
  } else {
    // "all"
    const count = Math.min(cCount, MAX_CHASER_STEPS);
    for (let s = 0; s < count; s++) {
      const entry = palette[s];
      steps.push({
        label: entry.label || `#${s + 1}`,
        items: [{ ids, ...dimObj, ...entryColor(entry) }],
      });
      const frame = {};
      ids.forEach((id) => {
        frame[id] = { dim: previewDim, rgb: entryPreviewRgb(entry) };
      });
      previewFrames.push(frame);
    }
  }

  return { steps, previewFrames };
}

export function buildGroupPatternSteps(
  groupIdsList = [],
  groups = [],
  fixtures = [],
  { activeLevel = 100, baseLevel = 0, colorRgb = null, colorPreset = null } = {},
) {
  const validFixtureIds = new Set((fixtures || []).filter((f) => f && !f.missing).map((f) => f.id));
  const resolved = [];
  const allScope = [];
  const allSeen = new Set();

  for (const gid of (groupIdsList || []).slice(0, MAX_CHASER_STEPS)) {
    const grp = (groups || []).find((g) => g.id === gid);
    if (!grp) continue;
    const gIds = uniqueIds(grp.fixtures).filter((id) => validFixtureIds.has(id));
    if (gIds.length === 0) continue;
    resolved.push({ id: grp.id, label: grp.label || grp.id, ids: gIds });
    for (const fid of gIds) {
      if (!allSeen.has(fid)) {
        allSeen.add(fid);
        allScope.push(fid);
      }
    }
  }

  if (resolved.length < 2 || allScope.length === 0) {
    return { steps: [], previewFrames: [], scopeIds: [] };
  }

  const active = Math.round(clamp(Number(activeLevel), 0, 100) * 10) / 10;
  const base = Math.round(clamp(Number(baseLevel), 0, 100) * 10) / 10;
  const color = colorProps(colorRgb, colorPreset);
  const previewRgb = Array.isArray(colorRgb) && colorRgb.length === 3 ? colorRgb : null;

  const steps = [];
  const previewFrames = [];
  for (const entry of resolved) {
    const actSet = new Set(entry.ids);
    const restIds = allScope.filter((id) => !actSet.has(id));
    const items = [];
    if (restIds.length > 0) {
      items.push({ ids: restIds, dim: base, ...color });
    }
    items.push({ ids: entry.ids, dim: active, ...color });
    steps.push({ label: entry.label, items });
    const frame = {};
    for (const fid of allScope) {
      frame[fid] = {
        dim: actSet.has(fid) ? active : base,
        ...(previewRgb ? { rgb: previewRgb } : {}),
      };
    }
    previewFrames.push(frame);
  }

  return { steps, previewFrames, scopeIds: allScope };
}

export function hexToPercentRgb(hex) {
  if (typeof hex !== "string" || !/^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(hex)) return [100, 100, 100];
  const h = hex.slice(1);
  const full = h.length === 3 ? [...h].map(c => c + c).join("") : h;
  return [0, 2, 4].map(i => Math.round(parseInt(full.slice(i, i + 2), 16) * 100 / 255));
}

export function moveColorItem(list, index, delta) {
  const copy = Array.isArray(list) ? [...list] : [];
  const target = index + delta;
  if (!Number.isInteger(index) || !Number.isInteger(delta) || index < 0 || index >= copy.length || target < 0 || target >= copy.length) return copy;
  copy.splice(target, 0, copy.splice(index, 1)[0]);
  return copy;
}

export function buildColorMatrixPreview(pattern, colors, fixtureCount = 6) {
  const count = Number.isFinite(fixtureCount) ? Math.max(0, Math.min(8, Math.floor(fixtureCount))) : 6;
  const ids = Array.from({ length: count }, (_, i) => i + 1);
  return buildColorPatternSteps(ids, { pattern, colors, includeDim: true, dimLevel: 100 }).previewFrames.slice(0, 6).map(frame => ids.map(id => frame[id]?.rgb || [100, 100, 100]));
}
