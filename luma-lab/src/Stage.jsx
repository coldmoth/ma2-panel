import { useLanguage } from "./Language.jsx";
import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { ButtonGroup } from "@astryxdesign/core/ButtonGroup";
import { Popover } from "@astryxdesign/core/Popover";
import { Switch } from "@astryxdesign/core/Switch";
import { deskOnline } from "./client.mjs";
import { DesignGlyph } from "./DesignGlyphs.jsx";
import { availableGroupIds, isLocal } from "./FixturesWorkspace.jsx";
import { Icon } from "./Icons.jsx";
import { project, unproject, fixtureKind, fixtureAngle, stageRect, stageViewBox, rgbToHex, displayValues, clamp, headBeamGeometry, DEFAULT_HALL } from "./model.mjs";

const sizes = {
  head: [24, 24],
  par: [18, 18],
  bar: [34, 8],
  fresnel: [22, 22],
  profile: [24, 24],
  washer: [24, 20],
  generic: [20, 20],
};

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 4;
const PIVOT_X = 470;
const PIVOT_Y = 280;

export default function Stage({
  state,
  top,
  setTop,
  ids,
  setIds,
  beams,
  setBeams,
  onSelect,
  editing = false,
  onPlace,
  onPreview,
  onClear,
  locked = false,
  visuals = {},
  groupOptions,
  onSelectGroup,
  selectionReady,
  clearReady,
  draftIds,
  onStartDraft,
  onCancelDraft,
  onApplyDraft,
  selection = state.selected,
}) {
  const { t } = useLanguage();
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState([0, 0]);
  const [ghost, setGhost] = useState(null);
  const [detail, setDetail] = useState(null);
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [viewOpen, setViewOpen] = useState(false);
  const [candidate, setCandidate] = useState(null);
  const [fittedViewBox, setFittedViewBox] = useState(null);

  const groupPopupId = useId();
  const groupToggle = useRef(null);
  const groupPopup = useRef(null);
  const multiToggle = useRef(null);
  const viewToggle = useRef(null);
  const draftControls = useRef(null);
  const detailsPanel = useRef(null);
  const wasPicking = useRef(false);

  const drag = useRef(null);
  const pointers = useRef(new Map());
  const pinch = useRef(null);
  const pinchEndedAt = useRef(-Infinity);
  const zoomRef = useRef(zoom);
  const offsetRef = useRef(offset);
  zoomRef.current = zoom;
  offsetRef.current = offset;

  const svg = useRef(null);
  const viewport = useRef(null);
  const geometry = useRef(null);
  const detailOpener = useRef(null);
  const gestureCallbacks = useRef({ onPreview });
  gestureCallbacks.current = { onPreview };

  const hall = state.config?.hall ?? DEFAULT_HALL;
  const fixtures = state.config?.fixtures || [];
  const positioned = fixtures.filter((f) => Number.isFinite(f.x) && Number.isFinite(f.y));
  const blackoutActive = state.status?.blackout?.phase === "active";

  const z = zoom;
  const off = offset;
  const box = (fittedViewBox || stageViewBox(hall, top, positioned)).split(" ").map(Number);
  const area = viewport.current?.getBoundingClientRect();
  const editorScale = area ? Math.min(area.width / box[2], area.height / box[3]) * z : 1;
  const touchTarget = matchMedia("(any-pointer: coarse)").matches;

  const p = (x, y) => project(x, y, top, hall);
  const polygon = (x, y, w, h) =>
    [p(x, y), p(x + w, y), p(x + w, y + h), p(x, y + h)].map((v) => v.join(",")).join(" ");
  const [ax, ay, aw, ah] = stageRect(hall);
  const label = p(ax + aw / 2, ay + ah / 2);

  useLayoutEffect(() => {
    let disposed = false;
    function fit() {
      if (disposed || !viewport.current) return;
      const { width, height } = viewport.current.getBoundingClientRect();
      const base = stageViewBox(hall, top, editing ? [] : positioned).split(" ").map(Number);
      const b = { x: base[0], y: base[1], width: base[2], height: base[3] };
      if (width <= 40 || height <= 40 || !b.width || !b.height) return;
      // A single native SVG scale based on static room + fixtures + ID bounds (never dynamic beams).
      // Keep margins in CSS pixels, independent of projection and window size.
      const margin = editing ? 72 : 34;
      const scale = Math.min((width - margin) / b.width, (height - margin) / b.height);
      const w = width / scale;
      const h = height / scale;
      const next = [b.x + (b.width - w) / 2, b.y + (b.height - h) / 2, w, h].join(" ");
      setFittedViewBox((previous) => (previous === next ? previous : next));
    }
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(viewport.current);
    document.fonts.ready.then(fit);
    return () => {
      disposed = true;
      observer.disconnect();
    };
  }, [editing, hall, top, fixtures, ids]);

  function clientToSvgPoint(clientX, clientY) {
    if (!svg.current) return { x: PIVOT_X, y: PIVOT_Y };
    const ctm = svg.current.getScreenCTM();
    if (!ctm) return { x: PIVOT_X, y: PIVOT_Y };
    const pt = svg.current.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    return pt.matrixTransform(ctm.inverse());
  }

  function point(e) {
    return clientToSvgPoint(e.clientX, e.clientY);
  }

  function localPoint(e) {
    const pt = svg.current.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    return pt.matrixTransform(geometry.current.getScreenCTM().inverse());
  }

  function zoomAround(nextZoom, anchorX = PIVOT_X, anchorY = PIVOT_Y) {
    const prevZ = zoomRef.current;
    const prevOff = offsetRef.current;
    const clampedZ = clamp(nextZoom, ZOOM_MIN, ZOOM_MAX);
    const ratio = clampedZ / prevZ;
    const nextOff = [
      anchorX - PIVOT_X - (anchorX - PIVOT_X - prevOff[0]) * ratio,
      anchorY - PIVOT_Y - (anchorY - PIVOT_Y - prevOff[1]) * ratio,
    ];
    zoomRef.current = clampedZ;
    offsetRef.current = nextOff;
    setZoom(clampedZ);
    setOffset(nextOff);
  }

  function resetView() {
    zoomRef.current = 1;
    offsetRef.current = [0, 0];
    setZoom(1);
    setOffset([0, 0]);
  }

  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    function onWheel(e) {
      if (drag.current || pinch.current) return;
      e.preventDefault();
      const speed = e.ctrlKey || e.metaKey ? 0.009 : 0.0016;
      const factor = Math.exp(-e.deltaY * speed);
      const anchor = clientToSvgPoint(e.clientX, e.clientY);
      zoomAround(zoomRef.current * factor, anchor.x, anchor.y);
    }
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  function values(f) {
    return state.status?.mock === true &&
      state.simulation?.[f.id] &&
      deskOnline(state.status) &&
      state.status.readiness?.show?.state === "matched"
      ? {
          ...state.simulation[f.id],
          source: "simulation",
        }
      : displayValues(state, f.id);
  }

  function cancelGesture() {
    const d = drag.current;
    drag.current = null;
    pinch.current = null;
    pointers.current.clear();
    setGhost(null);
    gestureCallbacks.current.onPreview?.(null);
    if (d?.kind === "pan") setOffset(d.offset);
    if (d && svg.current?.hasPointerCapture(d.pointerId)) {
      svg.current.releasePointerCapture(d.pointerId);
    }
  }

  useEffect(() => {
    const escape = (e) => {
      if (e.key === "Escape" && drag.current) {
        e.preventDefault();
        cancelGesture();
      }
    };
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("keydown", escape);
      gestureCallbacks.current.onPreview?.(null);
    };
  }, []);

  function begin(e, kind, f) {
    if (pinch.current || drag.current || !e.isPrimary) return;
    if (e.pointerType !== "touch" && e.button !== 0) return;
    if (kind !== "pan" && (!editing || locked)) return;
    if (kind === "pan" && editing && locked) return;
    e.preventDefault();
    e.stopPropagation();
    const q = localPoint(e);
    const center = f && p(f.x, f.y);
    drag.current = {
      kind,
      f,
      pointerId: e.pointerId,
      start: point(e),
      local: q,
      client: [e.clientX, e.clientY],
      offset: offsetRef.current,
      angle: f && fixtureAngle(f, visuals[f.id] || fixtureKind(f), hall),
      bearing: center && Math.atan2(q.y - center[1], q.x - center[0]),
    };
    svg.current?.setPointerCapture(e.pointerId);
  }

  function startPinchFromPointers() {
    const pts = [...pointers.current.values()];
    if (pts.length < 2) return;
    // Cancel any active single-finger drag cleanly before starting pinch.
    const d = drag.current;
    if (d) {
      drag.current = null;
      setGhost(null);
      gestureCallbacks.current.onPreview?.(null);
    }
    const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
    const mid = clientToSvgPoint((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
    pinch.current = {
      dist: Math.max(10, dist),
      mid,
      zoom: zoomRef.current,
      offset: offsetRef.current,
    };
  }

  function handleSvgPointerDown(e) {
    if (e.pointerType === "touch") {
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.current.size === 2) {
        e.preventDefault();
        startPinchFromPointers();
        return;
      }
      if (pointers.current.size > 2) return;
    }
    if (e.target.closest("[data-fixture], [data-rotation]")) return;
    begin(e, "pan");
  }

  function move(e) {
    if (pointers.current.has(e.pointerId)) {
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch.current && pointers.current.size >= 2) {
        const pts = [...pointers.current.values()];
        const dist = Math.max(10, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
        const mid = clientToSvgPoint((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
        const nextZ = clamp(pinch.current.zoom * (dist / pinch.current.dist), ZOOM_MIN, ZOOM_MAX);
        const gx = (pinch.current.mid.x - PIVOT_X - pinch.current.offset[0]) / pinch.current.zoom;
        const gy = (pinch.current.mid.y - PIVOT_Y - pinch.current.offset[1]) / pinch.current.zoom;
        const nextOff = [
          mid.x - PIVOT_X - gx * nextZ,
          mid.y - PIVOT_Y - gy * nextZ,
        ];
        zoomRef.current = nextZ;
        offsetRef.current = nextOff;
        setZoom(nextZ);
        setOffset(nextOff);
        return;
      }
    }
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    if (Math.hypot(e.clientX - d.client[0], e.clientY - d.client[1]) < 5 && !d.moved) return;
    d.moved = true;
    if (d.kind === "pan") {
      const q = point(e);
      const nextOff = [d.offset[0] + q.x - d.start.x, d.offset[1] + q.y - d.start.y];
      offsetRef.current = nextOff;
      setOffset(nextOff);
      return;
    }
    const q = localPoint(e);
    const center = p(d.f.x, d.f.y);
    if (d.kind === "rotate") {
      let angle = d.angle + ((Math.atan2(q.y - center[1], q.x - center[0]) - d.bearing) * 180) / Math.PI;
      angle = ((angle % 360) + 360) % 360;
      const rot = e.shiftKey ? (Math.round(angle / 15) * 15) % 360 : (Math.round(angle * 10) / 10) % 360;
      d.pos = { id: d.f.id, x: d.f.x, y: d.f.y, rot };
    } else {
      const [x, y] = unproject(center[0] + q.x - d.local.x, center[1] + q.y - d.local.y, top, hall);
      d.pos = { id: d.f.id, x, y };
    }
    setGhost(d.pos);
    onPreview?.(d.pos);
  }

  function finish(e) {
    if (pointers.current.has(e.pointerId)) {
      pointers.current.delete(e.pointerId);
      if (pinch.current && pointers.current.size < 2) {
        pinch.current = null;
        pinchEndedAt.current = performance.now();
        if (svg.current?.hasPointerCapture(e.pointerId)) {
          svg.current.releasePointerCapture(e.pointerId);
        }
        return;
      }
    }
    const d = drag.current;
    if (!d || d.pointerId !== e.pointerId) return;
    drag.current = null;
    if (d.pos) {
      onPlace?.({ id: d.f.id, x: d.f.x, y: d.f.y, rot: d.f.rot ?? null, icon: d.f.icon ?? null, ...d.pos });
      if (!selection.includes(d.f.id)) onSelect(d.f.id, false);
    } else if (d.kind === "move") {
      choose(d.f, e);
    } else if (d.kind === "pan" && !d.moved) {
      if (editing) onClear?.();
      setDetail(null);
    }
    setGhost(null);
    onPreview?.(null);
    if (svg.current?.hasPointerCapture(e.pointerId)) {
      svg.current.releasePointerCapture(e.pointerId);
    }
  }

  function headDirection(f, v) {
    const spec = state.config?.attrs?.pan;
    if (v.pan == null || !spec) return null;
    const base = Math.atan2((ay + ah / 2 - f.y) * (hall?.d || 1), (ax + aw / 2 - f.x) * (hall?.w || 1));
    return base + (((v.pan - (f.beam?.home ?? 50)) / 100) * (spec.max - spec.min) * Math.PI) / 180 * (f.beam?.invert ? -1 : 1);
  }

  function nearby(f, e) {
    const m = geometry.current?.getScreenCTM();
    const radius = editing && m ? 30 / Math.hypot(m.a, m.b) : 38;
    const q = editing && Number.isFinite(e?.clientX) && e.clientX !== 0 ? localPoint(e) : null;
    const anchor = q ? [q.x, q.y] : p(f.x, f.y);
    return positioned.filter((g) => Math.hypot(...p(g.x, g.y).map((v, i) => v - anchor[i])) < radius);
  }

  const pickingMany = draftIds !== undefined;
  const selectable = positioned.length > 0;
  const busy = state.selecting;
  const candidates = detail && fixtures.filter((f) => detail.includes(f.id) && (editing || !f.missing));

  useEffect(() => {
    if (groupsOpen) groupPopup.current?.focus();
  }, [groupsOpen]);

  useEffect(() => {
    if (!groupsOpen) return;
    function closeOutside(event) {
      if (!groupPopup.current?.contains(event.target) && !groupToggle.current?.contains(event.target)) {
        setGroupsOpen(false);
      }
    }
    document.addEventListener("pointerdown", closeOutside, true);
    document.addEventListener("focusin", closeOutside, true);
    return () => {
      document.removeEventListener("pointerdown", closeOutside, true);
      document.removeEventListener("focusin", closeOutside, true);
    };
  }, [groupsOpen]);

  useLayoutEffect(() => {
    if (pickingMany) {
      const first = svg.current?.querySelector('.stage-fixture[aria-disabled="false"]');
      (first || draftControls.current)?.focus();
    } else if (wasPicking.current) {
      setDetail(null);
      setCandidate(null);
      multiToggle.current?.focus();
    }
    wasPicking.current = pickingMany;
  }, [pickingMany]);

  useEffect(() => {
    if (detail && !editing) detailsPanel.current?.querySelector(".detail-fixtures button")?.focus();
  }, [detail, editing]);

  function closeDetail(restoreFocus = true) {
    setDetail(null);
    setCandidate(null);
    if (restoreFocus) detailOpener.current?.focus();
  }

  function choose(f, e) {
    if (performance.now() - pinchEndedAt.current < 260) return;
    if (!editing) {
      if (busy || f.missing || !selectable) return;
      // Keyboard activation names a single fixture. For pointer input, test the actual hit areas.
      const choices =
        e.detail > 0
          ? [...svg.current.querySelectorAll("[data-hall-hit]")]
              .flatMap((hit) => {
                const { left, top: hitTop, right, bottom } = hit.getBoundingClientRect();
                if (e.clientX < left || e.clientX > right || e.clientY < hitTop || e.clientY > bottom) return [];
                return [
                  {
                    id: Number(hit.parentElement.dataset.fixture),
                    distance: Math.hypot(e.clientX - (left + right) / 2, e.clientY - (hitTop + bottom) / 2),
                  },
                ];
              })
              .sort((a, b) => a.distance - b.distance)
          : [];
      const nearest = choices[0];
      const ambiguous = choices.filter((choice) => choice.distance - nearest.distance < 8);
      if (ambiguous.length > 1) {
        detailOpener.current = e.currentTarget;
        setCandidate(null);
        setDetail(ambiguous.map((choice) => choice.id));
        return;
      }
      closeDetail(false);
      onSelect(nearest?.id ?? f.id, e.shiftKey);
      return;
    }

    const close = nearby(f, e);
    if (Number.isFinite(e.clientX) && e.clientX !== 0 && close.length) {
      const q = localPoint(e);
      const distance = (g) => Math.hypot(p(g.x, g.y)[0] - q.x, p(g.x, g.y)[1] - q.y);
      f = close.reduce((best, g) => (distance(g) < distance(best) ? g : best), f);
    }
    onSelect(f.id, e.shiftKey);
    if (close.length > 1) {
      detailOpener.current = svg.current.querySelector(`[data-fixture="${f.id}"]`);
      setDetail(close.map((g) => g.id));
    } else closeDetail(false);
  }

  function glyph(f, context = "plan") {
    const kind = visuals[f.id] || fixtureKind(f);
    const [w, h] = sizes[kind];
    const v = values(f);
    const rawDim = typeof v.dim === "number" ? clamp(v.dim, 0, 100) : null;
    const isLit = editing ? !f.missing : !f.missing && !blackoutActive && rawDim !== null && rawDim > 0;
    const activeColor = v.rgb ? rgbToHex(v.rgb) : "#c4b0ff";
    const strokeColor = f.missing
      ? "#5f5d70"
      : editing
        ? v.rgb
          ? rgbToHex(v.rgb)
          : "#b49cfa"
        : isLit
          ? activeColor
          : "#6c728c";
    return (
      <DesignGlyph
        kind={kind}
        context={context}
        variant="B"
        lit={context === "catalog" ? !f.missing : isLit}
        dim={editing || context === "catalog" ? 85 : rawDim ?? 0}
        width={context === "plan" ? w : kind === "bar" ? 48 : kind === "par" ? 28 : 36}
        height={context === "plan" ? h : kind === "bar" ? 11 : kind === "par" ? 28 : 36}
        style={{
          color: strokeColor,
          "--dl-solid": "#171a26",
          "--dl-surface": "#121520",
        }}
      />
    );
  }

  const stageCenter = p(ax + aw / 2, ay + ah / 2);
  const beamModels =
    beams && !blackoutActive
      ? positioned
          .map((f) => {
            const v = values(f);
            const kind = visuals[f.id] || fixtureKind(f);
            if (typeof v.dim !== "number" || v.dim <= 0 || f.missing) return null;
            const shownF = ghost?.id === f.id ? { ...f, ...ghost } : f;
            const [sx, sy] = p(shownF.x, shownF.y);
            const color = v.rgb ? rgbToHex(v.rgb) : "#b89ff5";
            const level = clamp(v.dim / 100, 0, 1);
            const staleFactor = v.source === "last" ? 0.34 : 1;

            if (kind === "bar") {
              const baseAngle = fixtureAngle(shownF, kind, hall);
              const washAngle = Number.isFinite(shownF.rot)
                ? baseAngle
                : baseAngle === 90 && shownF.x < 0.5
                  ? -90
                  : baseAngle === 0 && shownF.y > 0.5
                    ? 180
                    : baseAngle;
              return {
                id: f.id,
                mode: "bar",
                sx,
                sy,
                color,
                opacity: level * 0.8 * staleFactor,
                washAngle,
              };
            }

            if (kind === "head") {
              if (v.pan == null || v.tilt == null) return null;
              const direction = headDirection(shownF, v);
              if (direction == null) return null;
              const tiltSpec = state.config?.attrs?.tilt || { min: -135, max: 135 };
              const tiltSpan = (tiltSpec.max ?? 135) - (tiltSpec.min ?? -135);
              const tiltDeg =
                tiltSpan !== 0
                  ? (tiltSpec.min ?? -135) + (clamp(v.tilt, 0, 100) / 100) * tiltSpan
                  : ((clamp(v.tilt, 0, 100) - 50) / 50) * 135;
              const absDeg = Math.abs(tiltDeg);
              const effectiveDir = tiltDeg < 0 ? direction + Math.PI : direction;
              // Physically: 0° points straight down (reach=0), reaches max horizontal throw at 90°,
              // then shortens again past 90° as the head tilts up toward the ceiling.
              let reach;
              let floorSpotOpacity = 1;
              if (absDeg < 1.5) {
                reach = 0;
              } else if (absDeg <= 90) {
                reach = 0.46 * Math.sin((absDeg * Math.PI) / 180);
                floorSpotOpacity = absDeg <= 72 ? 1 : clamp(1 - (absDeg - 72) / 22, 0, 1);
              } else {
                const upNorm = clamp((absDeg - 90) / Math.max(25, Math.abs(tiltSpec.max ?? 135) - 90), 0, 1);
                reach = 0.46 * (1 - 0.72 * Math.pow(upNorm, 1.1));
                floorSpotOpacity = 0;
              }
              const [tx, ty] =
                reach === 0
                  ? [sx, sy]
                  : p(
                      clamp(shownF.x + Math.cos(effectiveDir) * reach, 0.02, 0.98),
                      clamp(shownF.y + Math.sin(effectiveDir) * reach, 0.02, 0.98),
                    );
              const zoomNorm = typeof v.zoom === "number" ? clamp(v.zoom, 0, 100) / 100 : 0.35;
              const dist = Math.hypot(tx - sx, ty - sy);
              const startHalf = 2.8 + zoomNorm * 5.2;
              const endHalf = clamp(9 + zoomNorm * 34 + dist * (0.05 + zoomNorm * 0.14), 9, 50);
              const blur = Number((1.6 + zoomNorm * 8.4).toFixed(2));
              const zoomDiffusion = 1 - zoomNorm * 0.24;
              const upwardFade = absDeg > 90 ? 1 - clamp((absDeg - 90) / 60, 0, 0.32) : 1;
              const geom = headBeamGeometry(sx, sy, tx, ty, { startHalf, endHalf });
              const spotRadius = Math.round(geom ? geom.r1 : 10 + zoomNorm * 22);
              return {
                id: f.id,
                mode: "head",
                sx,
                sy,
                tx,
                ty,
                spotRadius,
                floorSpotOpacity,
                blur,
                color,
                opacity: level * 0.84 * zoomDiffusion * upwardFade * staleFactor,
                geom,
              };
            }

            // Static fixtures: PAR, Fresnel, Washer, Profile, Generic
            const dir = Number.isFinite(shownF.rot)
              ? ((shownF.rot - 90) * Math.PI) / 180
              : Math.atan2(stageCenter[1] - sy, stageCenter[0] - sx);
            const ux = Math.cos(dir);
            const uy = Math.sin(dir);
            if (kind === "profile") {
              const throwDist = 76;
              const tx = sx + ux * throwDist;
              const ty = sy + uy * throwDist;
              const geom = headBeamGeometry(sx, sy, tx, ty, { startHalf: 4.5, endHalf: 19 });
              if (!geom) return null;
              return {
                id: f.id,
                mode: "profile",
                sx,
                sy,
                tx,
                ty,
                color,
                opacity: level * 0.68 * staleFactor,
                geom,
              };
            }

            const haloRadius = kind === "washer" ? 44 : kind === "fresnel" ? 40 : 35;
            const puffDist = kind === "washer" ? 50 : kind === "fresnel" ? 54 : 46;
            const tx = sx + ux * puffDist;
            const ty = sy + uy * puffDist;
            const geom = headBeamGeometry(sx, sy, tx, ty, {
              startHalf: kind === "washer" ? 10 : 7,
              endHalf: kind === "washer" ? 28 : 23,
            });
            return {
              id: f.id,
              mode: "wash",
              sx,
              sy,
              cx: sx + ux * 12,
              cy: sy + uy * 12,
              haloRx: haloRadius,
              haloRy: top ? haloRadius : Math.round(haloRadius * 0.82),
              color,
              opacity: level * 0.74 * staleFactor,
              geom,
            };
          })
          .filter(Boolean)
      : [];

  return (
    <section
      className={`stage-card ${editing ? "stage-editing" : "stage-hall"}`}
      aria-label={t("hall.plan")}
      data-shortcut-layer={pickingMany ? "hall-draft" : undefined}
    >
      {editing && (
        <div className="stage-heading">
          <div className="stage-label">
            <i />
            <b>{t("hall.fixtureLayout")}</b>
            <span>{t("hall.dimensions", { width: hall?.w || "—", depth: hall?.d || "—" })}</span>
          </div>
          <div className="stage-tools">
            <div className="segments">
              <button className={!top ? "active" : ""} aria-pressed={!top} onClick={() => setTop(false)}>
                {t("hall.perspective")}
              </button>
              <button className={top ? "active" : ""} aria-pressed={top} onClick={() => setTop(true)}>
                {t("hall.top")}
              </button>
            </div>
          </div>
        </div>
      )}
      <div ref={viewport} className="stage-viewport">
        <svg
          ref={svg}
          viewBox={fittedViewBox || stageViewBox(hall, top, positioned)}
          preserveAspectRatio="xMidYMid meet"
          aria-label={t("hall.interactivePlan")}
          onPointerDown={handleSvgPointerDown}
          onPointerMove={move}
          onPointerUp={finish}
          onPointerCancel={cancelGesture}
          onLostPointerCapture={() => {
            if (drag.current) cancelGesture();
          }}
        >
          <defs>
            <linearGradient id="floor" x2=".12" y2="1">
              <stop stopColor="#181c2c" />
              <stop offset="1" stopColor="#10131f" />
            </linearGradient>
            <filter id="beamBlur" x="-60%" y="-60%" width="220%" height="220%">
              <feGaussianBlur stdDeviation="3.2" />
            </filter>
            <filter id="washBlur" x="-70%" y="-70%" width="240%" height="240%">
              <feGaussianBlur stdDeviation="4.4" />
            </filter>
            <filter id="barWashBlur" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="2.6" />
            </filter>
            <filter id="barSoftBlur" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="3.2" />
            </filter>
            {positioned.map((f) => {
              const c = values(f).rgb ? rgbToHex(values(f).rgb) : "#b89ff5";
              return (
                <React.Fragment key={f.id}>
                  <linearGradient id={`bar-wash-${f.id}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={c} stopOpacity="0.68" />
                    <stop offset="38%" stopColor={c} stopOpacity="0.26" />
                    <stop offset="76%" stopColor={c} stopOpacity="0.06" />
                    <stop offset="100%" stopColor={c} stopOpacity="0" />
                  </linearGradient>
                  <radialGradient id={`spot-${f.id}`} cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor={c} stopOpacity="0.52" />
                    <stop offset="48%" stopColor={c} stopOpacity="0.18" />
                    <stop offset="100%" stopColor={c} stopOpacity="0" />
                  </radialGradient>
                </React.Fragment>
              );
            })}
            {beamModels.map((item) => {
              if (!item.geom && item.mode !== "head") return null;
              const isWash = item.mode === "wash";
              return (
                <React.Fragment key={`beam-defs-${item.id}`}>
                  {item.mode === "head" && (
                    <filter id={`head-blur-${item.id}`} x="-90%" y="-90%" width="280%" height="280%">
                      <feGaussianBlur stdDeviation={item.blur ?? 3.2} />
                    </filter>
                  )}
                  {item.geom && (
                    <linearGradient
                      id={`beam-${item.id}`}
                      gradientUnits="userSpaceOnUse"
                      x1={item.geom.grad.x1}
                      y1={item.geom.grad.y1}
                      x2={item.geom.grad.x2}
                      y2={item.geom.grad.y2}
                    >
                      <stop offset="0%" stopColor={item.color} stopOpacity={isWash ? "0.42" : "0.68"} />
                      <stop offset="44%" stopColor={item.color} stopOpacity={isWash ? "0.15" : "0.26"} />
                      <stop offset="80%" stopColor={item.color} stopOpacity={isWash ? "0.04" : "0.08"} />
                      <stop offset="100%" stopColor={item.color} stopOpacity="0" />
                    </linearGradient>
                  )}
                </React.Fragment>
              );
            })}
          </defs>
          <g
            ref={geometry}
            data-hall-geometry
            transform={`translate(${off[0]} ${off[1]}) translate(${PIVOT_X} ${PIVOT_Y}) scale(${z}) translate(${-PIVOT_X} ${-PIVOT_Y})`}
          >
            {!top && (
              <polygon
                points={`${p(0, 0)} ${p(1, 0)} ${p(1, 0)[0]},${p(1, 0)[1] - 38} ${p(0, 0)[0]},${p(0, 0)[1] - 38}`}
                fill="#191b2b"
                stroke="#2e334c"
                strokeWidth="1.25"
              />
            )}
            <polygon data-room points={polygon(0, 0, 1, 1)} fill="url(#floor)" stroke="#2e344e" strokeWidth="1.25" />
            <g stroke="#ffffff" strokeOpacity=".038">
              {Array.from({ length: 9 }, (_, i) => (
                <React.Fragment key={i}>
                  <path d={`M${p(i / 8, 0)}L${p(i / 8, 1)}`} />
                  <path d={`M${p(0, i / 8)}L${p(1, i / 8)}`} />
                </React.Fragment>
              ))}
            </g>
            <polygon
              data-stage-area
              points={polygon(ax, ay, aw, ah)}
              fill="#b49cfa"
              fillOpacity=".06"
              stroke="#b49cfa"
              strokeOpacity=".28"
              strokeDasharray="5 5"
            />
            <text
              x={label[0]}
              y={label[1]}
              textAnchor="middle"
              fill="#c4b5e8"
              fillOpacity="0.46"
              fontSize="11"
              fontWeight="600"
              letterSpacing="5"
            >
              {t("hall.stageLabel")}
            </text>
            <g pointerEvents="none">
              {beamModels.map((item) => {
                if (item.mode === "bar") {
                  return (
                    <g
                      data-bar-glow={item.id}
                      key={item.id}
                      transform={`translate(${item.sx} ${item.sy}) rotate(${item.washAngle})`}
                      opacity={item.opacity}
                    >
                      <path
                        d="M -17 2 L 17 2 L 30 56 Q 0 64 -30 56 Z"
                        fill={`url(#bar-wash-${item.id})`}
                        filter="url(#barWashBlur)"
                      />
                      <rect
                        x="-16"
                        y="-2.5"
                        width="32"
                        height="5"
                        rx="2.5"
                        fill={item.color}
                        opacity="0.55"
                        filter="url(#barSoftBlur)"
                      />
                    </g>
                  );
                }

                if (item.mode === "head" || item.mode === "profile") {
                  const baseR = item.spotRadius ?? item.geom?.r1 ?? 16;
                  const spotRx = Math.round(baseR * (top ? 1.08 : 1.24));
                  const spotRy = Math.round(baseR * (top ? 1.08 : 0.74));
                  const blurFilter = item.mode === "head" ? `url(#head-blur-${item.id})` : "url(#beamBlur)";
                  const floorSpot = item.mode === "head" ? (item.floorSpotOpacity ?? 1) : 1;
                  return (
                    <g key={item.id} opacity={item.opacity}>
                      <circle cx={item.sx} cy={item.sy} r="12" fill={`url(#spot-${item.id})`} opacity="0.65" />
                      {item.geom ? (
                        <path
                          data-beam={item.id}
                          d={item.geom.d}
                          fill={`url(#beam-${item.id})`}
                          filter={blurFilter}
                        />
                      ) : (
                        <ellipse
                          data-beam={item.id}
                          cx={item.sx}
                          cy={item.sy}
                          rx={Math.round(spotRx * 1.15)}
                          ry={Math.round(spotRy * 1.15)}
                          fill={`url(#spot-${item.id})`}
                          filter={blurFilter}
                        />
                      )}
                      {floorSpot > 0 && (
                        <ellipse
                          cx={item.tx}
                          cy={item.ty}
                          rx={spotRx}
                          ry={spotRy}
                          fill={`url(#spot-${item.id})`}
                          opacity={floorSpot}
                        />
                      )}
                    </g>
                  );
                }

                return (
                  <g key={item.id} data-beam={item.id} opacity={item.opacity}>
                    <ellipse
                      cx={item.cx}
                      cy={item.cy}
                      rx={item.haloRx}
                      ry={item.haloRy}
                      fill={`url(#spot-${item.id})`}
                    />
                    {item.geom && (
                      <path
                        d={item.geom.d}
                        fill={`url(#beam-${item.id})`}
                        filter="url(#washBlur)"
                        opacity="0.72"
                      />
                    )}
                  </g>
                );
              })}
            </g>
            {(editing
              ? [...positioned].sort((a, b) => Number(selection.includes(a.id)) - Number(selection.includes(b.id)))
              : positioned
            ).map((f) => {
              const kind = visuals[f.id] || fixtureKind(f);
              const [w, h] = sizes[kind];
              const v = values(f);
              const shownF = ghost?.id === f.id ? { ...f, ...ghost } : f;
              const [sx, sy] = p(shownF.x, shownF.y);
              const on = selection.includes(f.id);
              const rawHit = (touchTarget ? 22 : kind === "par" ? 13 : 16) / editorScale;
              const hit = editing ? rawHit : Math.min(22, rawHit);
              const rawHeadDir = !editing && kind === "head" ? headDirection(shownF, v) : null;
              const headDir =
                rawHeadDir != null && typeof v.tilt === "number" && v.tilt < 50
                  ? rawHeadDir + Math.PI
                  : rawHeadDir;
              const angle =
                fixtureAngle(shownF, kind, hall) +
                (headDir != null ? (headDir * 180) / Math.PI + 90 : 0);
              const isLit = !editing && !f.missing && !blackoutActive && typeof v.dim === "number" && v.dim > 0;
              const glowColor = v.rgb ? rgbToHex(v.rgb) : "#b89ff5";
              const hitW = editing || touchTarget ? hit * 2 : kind === "bar" ? 46 : 34;
              const hitH = editing || touchTarget ? hit * 2 : kind === "bar" ? 22 : 38;
              const barRad = (angle * Math.PI) / 180;
              const idY =
                kind === "bar"
                  ? Math.round(Math.abs(Math.sin(barRad)) * (w / 2) + Math.abs(Math.cos(barRad)) * (h / 2) + 12)
                  : 24;
              return (
                <g
                  key={f.id}
                  data-fixture={f.id}
                  data-kind={kind}
                  data-missing={!editing && f.missing ? "" : undefined}
                  role="button"
                  tabIndex={!editing && f.missing ? -1 : 0}
                  aria-disabled={!editing && (busy || f.missing || !selectable)}
                  aria-label={`${f.label || f.id}, ID ${f.id}`}
                  aria-pressed={on}
                  className={`stage-fixture ${on ? "selected" : ""}`}
                  transform={`translate(${sx} ${sy})`}
                  onClick={(e) => {
                    if (!editing || e.detail === 0) choose(f, e);
                  }}
                  onKeyDown={(e) => {
                    if (["Enter", " "].includes(e.key)) {
                      e.preventDefault();
                      choose(f, e);
                    }
                  }}
                  onPointerDown={(e) => {
                    if (editing) begin(e, "move", f);
                  }}
                >
                  <title>
                    {f.label} ·{" "}
                    {v.source === "simulation"
                      ? t("hall.mockModel")
                      : v.source === "readback"
                        ? t("hall.readback")
                        : v.source === "last"
                          ? t("hall.lastKnown")
                          : t("evidence.unconfirmed")}
                  </title>
                  <rect
                    data-hall-hit={!editing && !f.missing ? "" : undefined}
                    x={-hitW / 2}
                    y={-hitH / 2}
                    width={hitW}
                    height={hitH}
                    rx="8"
                    transform={kind === "bar" ? `rotate(${angle})` : undefined}
                    fill={on ? "rgba(180, 156, 250, 0.16)" : "transparent"}
                    stroke={candidate === f.id ? "#f7de9e" : on ? "#c1a5ff" : "none"}
                    strokeWidth={candidate === f.id || (on && pickingMany) ? 2 : 1.5}
                  />
                  {isLit && !beams && (
                    <circle
                      cx="0"
                      cy="0"
                      r={kind === "bar" ? 14 : 15}
                      fill={`url(#spot-${f.id})`}
                      opacity={clamp(v.dim / 100, 0.18, 0.85)}
                      pointerEvents="none"
                    />
                  )}
                  <g transform={`rotate(${angle}) translate(${-w / 2} ${-h / 2})`}>{glyph(f)}</g>
                  {ids && (
                    <text
                      x="0"
                      y={idY}
                      textAnchor="middle"
                      fontSize="10"
                      fontWeight={on ? "700" : "600"}
                      fill={on ? "#efe6ff" : isLit ? glowColor : "#969cb8"}
                      fillOpacity={on ? 1 : isLit ? 0.92 : 0.88}
                    >
                      {f.id}
                    </text>
                  )}
                </g>
              );
            })}
            {editing &&
              selection.length === 1 &&
              positioned
                .filter((f) => selection.includes(f.id))
                .map((f) => {
                  const shown = ghost?.id === f.id ? { ...f, ...ghost } : f;
                  const [x, y] = p(shown.x, shown.y);
                  const angle = fixtureAngle(shown, visuals[f.id] || fixtureKind(f), hall);
                  const scale = editorScale;
                  const radius = 42 / scale;
                  const r = (angle * Math.PI) / 180;
                  const hx = x + Math.sin(r) * radius;
                  const hy = y - Math.cos(r) * radius;
                  return (
                    <g key={f.id} data-rotation={f.id} className="rotation-control">
                      <path d={`M${x},${y}L${hx},${hy}`} stroke="#d4b7ff" strokeWidth={1 / scale} pointerEvents="none" />
                      <g
                        transform={`translate(${hx} ${hy})`}
                        role="slider"
                        tabIndex={locked ? -1 : 0}
                        aria-label={t("hall.rotateFixture")}
                        aria-description={t("hall.rotateKeys")}
                        aria-valuemin={0}
                        aria-valuemax={360}
                        aria-valuenow={angle}
                        aria-disabled={locked}
                        onPointerDown={(e) => begin(e, "rotate", f)}
                        onKeyDown={(e) => {
                          if (!locked && ["ArrowLeft", "ArrowDown", "ArrowRight", "ArrowUp"].includes(e.key)) {
                            e.preventDefault();
                            e.stopPropagation();
                            const delta = (e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 1) * (e.shiftKey ? 15 : 0.1);
                            onPlace?.({ id: f.id, x: f.x, y: f.y, rot: Math.round(((angle + delta + 360) % 360) * 10) / 10 });
                          }
                        }}
                      >
                        <circle r={22 / scale} fill="transparent" />
                        <circle r={8 / scale} fill="#d4b7ff" stroke="#20192e" strokeWidth={2 / scale} pointerEvents="none" />
                        <text x={13 / scale} y={-10 / scale} fontSize={11 / scale} fill="#f0e4ff" pointerEvents="none">
                          {angle.toFixed(1)}°
                        </text>
                      </g>
                    </g>
                  );
                })}
          </g>
        </svg>

        {!state.config && (
          <div className="stage-empty">{t(state.status?.mock ? "hall.connectingMock" : "hall.connectingDesk")}</div>
        )}

        {/* Cluster 1 (Top-Right): Multi + View Popover (Hall mode only) */}
        {!editing && (
          <div className="stage-floating-top">
            {onStartDraft && (
              <button
                ref={multiToggle}
                type="button"
                className={`stage-pill ${pickingMany ? "active" : ""}`}
                aria-pressed={pickingMany}
                title={t("hall.multiSelect")}
                disabled={pickingMany || busy || !selectable}
                onClick={() => {
                  closeDetail(false);
                  setGroupsOpen(false);
                  setViewOpen(false);
                  onStartDraft();
                }}
              >
                {pickingMany ? `✓ ${t("hall.multiShort")}` : t("hall.multiShort")}
              </button>
            )}
            {viewOpen && (
              <span
                data-shortcut-layer="hall-view"
                style={{
                  position: "fixed",
                  width: 0,
                  height: 0,
                  overflow: "hidden",
                  pointerEvents: "none",
                }}
              >
                <button
                  type="button"
                  data-shortcut-dismiss
                  tabIndex={-1}
                  aria-label={t("common.close")}
                  onClick={() => {
                    setViewOpen(false);
                    viewToggle.current?.focus();
                  }}
                />
              </span>
            )}
            <Popover
              isOpen={viewOpen}
              onOpenChange={setViewOpen}
              placement="below"
              alignment="end"
              presentation="popover"
              padding={3}
              width={272}
              label={t("hall.viewOptions")}
              className="stage-view-popover"
              content={
                viewOpen ? (
                  <div className="stage-view-menu">
                    <div className="stage-view-section">
                      <span className="stage-view-label">{t("hall.projection")}</span>
                      <ButtonGroup label={t("hall.projection")} size="sm" className="stage-view-segments">
                        <Button
                          label={t("hall.perspective")}
                          variant={!top ? "primary" : "secondary"}
                          size="sm"
                          aria-pressed={!top}
                          onClick={() => setTop(false)}
                        />
                        <Button
                          label={t("hall.top")}
                          variant={top ? "primary" : "secondary"}
                          size="sm"
                          aria-pressed={top}
                          onClick={() => setTop(true)}
                        />
                      </ButtonGroup>
                    </div>
                    <div className="stage-view-switches">
                      <Switch
                        label={t("hall.showIdsLabel")}
                        labelPosition="start"
                        labelSpacing="spread"
                        size="sm"
                        width="100%"
                        value={ids}
                        onChange={setIds}
                      />
                      <Switch
                        label={t("hall.showBeamsLabel")}
                        labelPosition="start"
                        labelSpacing="spread"
                        size="sm"
                        width="100%"
                        value={beams}
                        onChange={setBeams}
                      />
                    </div>
                    <small className="stage-view-footnote">
                      {state.status?.mock ? t("hall.mockLightingHint") : t("hall.liveLightingHint")}
                    </small>
                  </div>
                ) : null
              }
            >
              {(triggerProps) => (
                <button
                  {...triggerProps}
                  ref={(node) => {
                    viewToggle.current = node;
                    if (typeof triggerProps.ref === "function") triggerProps.ref(node);
                    else if (triggerProps.ref) triggerProps.ref.current = node;
                  }}
                  type="button"
                  className={`stage-pill ${viewOpen ? "active" : ""}`}
                >
                  <span>{t("hall.view")}</span>
                  <Icon name="chevronDown" size={13} />
                </button>
              )}
            </Popover>
          </div>
        )}

        {/* Cluster 2 (Bottom-Right): Compact Zoom Controls (− 100% +) in BOTH Hall & Layout */}
        <div className="zoom-controls" aria-label={t("hall.plan")}>
          <button
            type="button"
            aria-label={t("hall.zoomOut")}
            onClick={() => zoomAround(zoomRef.current / 1.2)}
          >
            <Icon name="minus" size={14} />
          </button>
          <button
            type="button"
            className="zoom-reset-btn"
            aria-label={t("common.resetView")}
            title={t("common.resetView")}
            onClick={resetView}
          >
            {Math.round(z * 100)}%
          </button>
          <button
            type="button"
            aria-label={t("hall.zoomIn")}
            onClick={() => zoomAround(zoomRef.current * 1.2)}
          >
            <Icon name="plus" size={14} />
          </button>
        </div>

        {groupsOpen && groupOptions && (
          <div
            ref={groupPopup}
            id={groupPopupId}
            tabIndex={-1}
            role="region"
            className="local-detail hall-popup hall-groups"
            data-shortcut-layer="hall-groups"
            aria-label={t("hall.groups")}
          >
            <div>
              <b>{t("hall.groups")}</b>
              <button
                data-shortcut-dismiss
                aria-label={t("common.close")}
                onClick={() => {
                  setGroupsOpen(false);
                  groupToggle.current?.focus();
                }}
              >
                <Icon name="close" size={16} />
              </button>
            </div>
            <div className="hall-group-list">
              {groupOptions.map((group) => {
                const available = availableGroupIds(group, fixtures).length;
                const total = group.fixtures?.length || 0;
                return (
                  <button
                    key={group.id}
                    data-hall-group={group.id}
                    disabled={!selectable || busy || available === 0}
                    onClick={async () => {
                      setGroupsOpen(false);
                      await onSelectGroup(group);
                      if (document.activeElement === document.body) groupToggle.current?.focus();
                    }}
                  >
                    <strong>{group.label}</strong>
                    <small>
                      {t(isLocal(group) ? "fixtures.localGroup" : "fixtures.consoleGroup")} ·{" "}
                      {t("shell.fixtureCount", { count: total })}
                    </small>
                    {available !== total && <small>{t("hall.availableCount", { count: available })}</small>}
                  </button>
                );
              })}
            </div>
            {!groupOptions.length && <small>{t("hall.noGroups")}</small>}
          </div>
        )}

        {candidates?.length > 0 && (
          <div
            ref={detailsPanel}
            className={`local-detail ${editing ? "" : "hall-popup hall-candidates"}`}
            data-shortcut-layer="local-area"
            role="region"
            aria-label={t(editing ? "hall.zoomedArea" : "hall.chooseFixture")}
          >
            <div>
              <b>{t(editing ? "hall.preciseSelection" : "hall.chooseFixture")}</b>
              <button data-shortcut-dismiss aria-label={t("hall.closeArea")} onClick={() => closeDetail()}>
                <Icon name="close" size={16} />
              </button>
            </div>
            <div className="detail-fixtures">
              {candidates.map((f) => (
                <button
                  key={f.id}
                  aria-label={editing ? t("hall.pickFixtureId", { id: f.id }) : `${f.label || f.id}, ID ${f.id}`}
                  aria-pressed={selection.includes(f.id)}
                  disabled={!editing && (busy || !selectable)}
                  onFocus={() => !editing && setCandidate(f.id)}
                  onBlur={() => setCandidate(null)}
                  onPointerEnter={() => !editing && setCandidate(f.id)}
                  onPointerLeave={(e) => {
                    if (document.activeElement !== e.currentTarget) setCandidate(null);
                  }}
                  onClick={(e) => {
                    onSelect(f.id, e.shiftKey);
                    if (!editing) closeDetail();
                  }}
                >
                  {glyph(f, "catalog")}
                  <span>
                    {!editing && <strong>{f.label || f.id}</strong>}ID {f.id}
                  </span>
                </button>
              ))}
            </div>
            {editing && <small>{t("hall.areaHint")}</small>}
          </div>
        )}
      </div>

      {pickingMany && (
        <div className="hall-draft" ref={draftControls} tabIndex={-1}>
          <output aria-live="polite">{t("hall.draftCount", { count: draftIds.length })}</output>
          <div className="hall-draft-actions">
            <button className="hall-tool" data-shortcut-dismiss disabled={busy} onClick={onCancelDraft}>
              {t("common.cancel")}
            </button>
            <button
              className="hall-tool hall-apply"
              disabled={busy}
              onClick={async () => {
                if (!(await onApplyDraft())) draftControls.current?.focus();
              }}
            >
              {t(busy ? "inspector.confirmingSelection" : "hall.applySelection")}
            </button>
          </div>
        </div>
      )}

      {editing && (
        <div className="stage-footer">
          <span>
            <kbd>Shift</kbd> {t("hall.gestureHint")}
          </span>
          <div>
            <button aria-pressed={ids} className={ids ? "on" : ""} onClick={() => setIds(!ids)}>
              ID
            </button>
            <button aria-pressed={beams} className={beams ? "on" : ""} onClick={() => setBeams(!beams)}>
              {t("hall.beams")}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
