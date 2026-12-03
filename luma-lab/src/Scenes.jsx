import ScenesDesk from "./ScenesDesk.jsx";
import { useLanguage } from "./Language.jsx";
import { errorMessage } from "./errors.mjs";
import React, { useEffect, useId, useRef, useState } from "react";
import { Badge } from "@astryxdesign/core/Badge";
import { Button } from "@astryxdesign/core/Button";
import { Card } from "@astryxdesign/core/Card";
import { CheckboxInput } from "@astryxdesign/core/CheckboxInput";
import { TextInput } from "@astryxdesign/core/TextInput";
import { Popover } from "@astryxdesign/core/Popover";
import { SegmentedControl, SegmentedControlItem } from "@astryxdesign/core/SegmentedControl";
import { Action, Range, Empty, Modal, useStored } from "./ui.jsx";
import { Icon } from "./Icons.jsx";
import { bridge, sceneLaunchAction, groupPlaybackScenes } from "./client.mjs";
import { sceneActive } from "./model.mjs";
import { ChaserBuilderModal, useFlashHold } from "./ChaserBuilderModal.jsx";
export { ChaserBuilderModal };
const colors = [
  ["#f6b76c", "#ac5779"],
  ["#4c83ff", "#7966ed"],
  ["#a77bff", "#ff6aa5"],
  ["#f1dbb1", "#9a798c"],
  ["#ff5e77", "#a8558e"],
  ["#31a3a6", "#707ac4"],
];
const stoppingIds = new Set();
const stoppingTimers = new Map();
const stoppingListeners = new Set();
let launchingId = null;
let launchingTimer = null;

function notifyStopping() {
  stoppingListeners.forEach((fn) => fn());
}

function markSceneLaunching(id) {
  launchingId = id;
  clearTimeout(launchingTimer);
  launchingTimer = setTimeout(() => {
    launchingId = null;
    launchingTimer = null;
    notifyStopping();
  }, 1800);
  notifyStopping();
}

function clearSceneLaunching(id = null) {
  if (id !== null && launchingId !== id) return;
  clearTimeout(launchingTimer);
  launchingTimer = null;
  if (launchingId !== null) {
    launchingId = null;
    notifyStopping();
  }
}

function markSceneStopping(id, fadeSeconds = 0) {
  clearSceneLaunching(id);
  stoppingIds.add(id);
  clearTimeout(stoppingTimers.get(id));
  const waitMs = Math.max(4000, Math.round((Number(fadeSeconds || 0) + 3.5) * 1000));
  stoppingTimers.set(
    id,
    setTimeout(() => {
      stoppingTimers.delete(id);
      if (stoppingIds.delete(id)) notifyStopping();
    }, waitMs),
  );
  notifyStopping();
}

function clearSceneStopping(id) {
  clearTimeout(stoppingTimers.get(id));
  stoppingTimers.delete(id);
  if (stoppingIds.delete(id)) notifyStopping();
}

function useSceneTransitions(state) {
  const [, bump] = useState(0);
  useEffect(() => {
    const fn = () => bump((n) => n + 1);
    stoppingListeners.add(fn);
    return () => stoppingListeners.delete(fn);
  }, []);
  useEffect(() => {
    for (const id of [...stoppingIds]) {
      if (sceneActive(state, id) === false) {
        clearSceneStopping(id);
      }
    }
    if (launchingId && sceneActive(state, launchingId) === true) {
      clearSceneLaunching(launchingId);
    }
  }, [state.running, state.running_meta]);
  useEffect(() => {
    for (const id of [...stoppingIds]) {
      clearSceneStopping(id);
    }
    clearSceneLaunching();
  }, [state.config?.show]);
  return { stopping: stoppingIds, launching: launchingId };
}

export function LiveSceneBar({ state, slots = [], persistent = false, inert = false }) {
  const { t } = useLanguage();
  const { stopping, launching } = useSceneTransitions(state);
  const offBlock = bridge.blockReason("scene_off");
  const scenes = state.config?.scenes || [];
  let activeScenes = scenes.filter(
    (scene) => sceneActive(state, scene.id) === true || stopping.has(scene.id),
  );
  if (!activeScenes.length && launching) {
    const nextScene = scenes.find((scene) => scene.id === launching);
    if (nextScene) activeScenes = [nextScene];
  }
  if (!activeScenes.length && !persistent) return null;
  async function stopScene(scene) {
    if (stopping.has(scene.id)) return;
    markSceneStopping(scene.id, state.config?.scene_fade);
    try {
      await bridge.action({
        a: "scene_off",
        id: scene.id,
        scene_identity: scene.identity,
        config_revision: state.config.revision,
      });
    } catch (e) {
      clearSceneStopping(scene.id);
      bridge.report(e);
    }
  }
  const isLive = activeScenes.length > 0;
  return (
    <div
      className={`live-scenes-bar ${persistent ? "persistent" : ""} ${isLive ? "live" : "idle"}`.trim()}
      role="region"
      aria-label={t("scenes.onAir")}
      inert={inert}
    >
      <span className="live-scenes-badge">
        <i className="live-pulse" aria-hidden="true" />
        <span>{isLive ? t("scenes.onAir") : t("scenes.standby")}</span>
      </span>
      {isLive ? (
        <div className="live-scenes-list">
          {activeScenes.map((scene) => {
            const index = scenes.indexOf(scene);
            const label = scene.label || t("scenes.unnamed", { index: index + 1 });
            const slot = slots.indexOf(scene.id) + 1;
            const isStopping = stopping.has(scene.id);
            const isSwitching = launching === scene.id && sceneActive(state, scene.id) !== true;
            return (
              <div className="live-scene-pill" key={scene.id}>
                {slot > 0 && <kbd title={t("shortcuts.sceneSlot", { slot })}>{slot}</kbd>}
                <span className="live-scene-name" title={`Executor ${scene.exec}`}>
                  <b>{label}</b>
                  <small>{scene.exec}</small>
                </span>
                <button
                  type="button"
                  className="live-stop-btn"
                  disabled={!!offBlock || isStopping || isSwitching}
                  title={errorMessage(offBlock, t) ?? t("scenes.stopName", { name: label })}
                  aria-label={t("scenes.stopName", { name: label })}
                  onClick={() => stopScene(scene)}
                >
                  <Icon name="stop" size={9} />
                  <span>{isStopping ? t("scenes.stopping") : t("scenes.stop")}</span>
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <span className="live-scenes-idle-text">{t("scenes.idleAir")}</span>
      )}
    </div>
  );
}
export const SCENE_COLOR_SWATCHES = ["#f6b76c", "#ff5e77", "#ff6aa5", "#ad79ff", "#6e91ff", "#3ccbb1", "#4ad97b", "#e8edf8"];

export function SceneCardSettings({ scene, disabled }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState(scene.label || "");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pendingEdit, setPendingEdit] = useState(false);
  const renameBlock = bridge.blockReason("scene_rename");
  const deleteBlock = bridge.blockReason("scene_delete");
  async function editScene(action) {
    setPendingEdit(true);
    try {
      await bridge.action(action);
      setEditing(false);
      setConfirmDelete(false);
      setOpen(false);
    } catch (e) { bridge.report(e); }
    finally { setPendingEdit(false); }
  }
  const kind = scene.kind || "scene";
  const flashMode = scene.flash_mode || "temp";
  const kindBlock = bridge.blockReason("scene_kind_set");

  async function updateKind(patch) {
    try {
      await bridge.action({ a: "scene_kind_set", id: scene.id, ...patch });
    } catch (e) {
      bridge.report(e);
    }
  }

  return (
    <Popover
      isOpen={open}
      onOpenChange={(next) => { setOpen(next); if (!next) { setEditing(false); setConfirmDelete(false); } }}
      placement="below"
      alignment="end"
      presentation="popover"
      padding={3}
      width={320}
      label={t("scenes.cardSettings")}
      className="scene-settings-popover"
      content={
        open ? (
          <div className="scene-settings-menu">
            {editing ? <div className="scene-settings-row">
              <TextInput label={t("scenes.menuRename")} value={label} onChange={setLabel} onEnter={() => { if (!pendingEdit && !renameBlock && label.trim() && !label.includes('"')) editScene({ a: "scene_rename", id: scene.id, label: label.trim() }); }} />
              {label.includes('"') && <small className="field-err">{t("scenes.recordNoQuotes")}</small>}
              <div className="scene-settings-actions"><Button size="sm" variant="primary" label={t("common.save")} isDisabled={pendingEdit || !!renameBlock || !label.trim() || label.includes('"')} onClick={() => editScene({ a: "scene_rename", id: scene.id, label: label.trim() })} />
              <Button size="sm" variant="ghost" label={t("common.cancel")} onClick={() => setEditing(false)} /></div>
            </div> : <Button size="sm" variant="ghost" label={t("scenes.menuRename")} isDisabled={disabled || !!renameBlock} title={errorMessage(renameBlock, t) || undefined} onClick={() => { setLabel(scene.label || ""); setEditing(true); setConfirmDelete(false); }} />}
            {confirmDelete ? <div className="scene-settings-row">
              <div className="scene-settings-actions"><Button size="sm" variant="destructive" label={t("scenes.menuConfirmRemove")} isDisabled={pendingEdit || !!deleteBlock} onClick={() => editScene({ a: "scene_delete", id: scene.id, desk: false })} />
              <Button size="sm" variant="ghost" label={t("common.cancel")} onClick={() => setConfirmDelete(false)} /></div>
            </div> : <Button size="sm" variant="destructive" label={t("scenes.menuRemove")} isDisabled={disabled || !!deleteBlock} title={errorMessage(deleteBlock, t) || undefined} onClick={() => { setConfirmDelete(true); setEditing(false); }} />}
            <div className="scene-settings-row">
              <span>{t("scenes.cardSettings")}</span>
              <SegmentedControl
                value={kind}
                onChange={(next) => updateKind({ kind: next })}
                label={t("scenes.cardSettings")}
                layout="fill"
                size="sm"
                isDisabled={disabled || !!kindBlock}
              >
                <SegmentedControlItem value="scene" label={t("scenes.kindScene")} />
                <SegmentedControlItem value="layer" label={t("scenes.kindLayer")} />
                <SegmentedControlItem value="flash" label="Flash" />
                <SegmentedControlItem value="chaser" label={t("scenes.kindChaser")} />
              </SegmentedControl>
            </div>
            <div className="scene-settings-row"><span>{t("scenes.colorTag")}</span><div className="scene-color-swatches">{["", ...SCENE_COLOR_SWATCHES].map(color => <button key={color} type="button" className="scene-color-swatch" style={color ? { background: color } : undefined} aria-label={color || t("scenes.colorAuto")} title={color || t("scenes.colorAuto")} aria-pressed={(scene.color || "") === color} disabled={disabled || !!kindBlock} onClick={() => updateKind({ color })}>{!color && "A"}</button>)}</div></div>
            <div className="scene-settings-row">
              <span>{t("scenes.flashModeLabel")}</span>
              <SegmentedControl
                value={flashMode}
                onChange={(next) => updateKind({ flash_mode: next })}
                label={t("scenes.flashModeLabel")}
                layout="fill"
                size="sm"
                isDisabled={disabled || !!kindBlock}
              >
                <SegmentedControlItem value="temp" label={t("scenes.flashModeTemp")} />
                <SegmentedControlItem value="flash" label={t("scenes.flashModeFlash")} />
              </SegmentedControl>
            </div>
          </div>
        ) : null
      }
    >
      <button
        type="button"
        className="scene-card-gear"
        disabled={disabled}
        title={t("scenes.cardSettings")}
        aria-label={t("scenes.cardSettings")}
        aria-expanded={open}
      >
        <Icon name="more" size={13} />
      </button>
    </Popover>
  );
}

export function SceneCards({ state, slots, full = false, filter = "all" }) {
  const { t } = useLanguage();
  const [pending, setPending] = useState(null);
  const { stopping } = useSceneTransitions(state);
  const { startFlash, stopFlash, isFlashing } = useFlashHold(state);
  const goBlock = bridge.blockReason("scene_go"),
    offBlock = bridge.blockReason("scene_off"),
    flashBlock = bridge.blockReason("scene_flash_start"),
    chaserUpdateBlock = bridge.blockReason("chaser_update"),
    unusedBlock = null;
  async function run(a, scene) {
    if (a === "scene_off") {
      if (stopping.has(scene.id)) return;
      markSceneStopping(scene.id, state.config?.scene_fade);
      try {
        await bridge.action({ a, id: scene.id, scene_identity: scene.identity, config_revision: state.config.revision });
      } catch (e) {
        clearSceneStopping(scene.id);
        bridge.report(e);
      }
      return;
    }
    clearSceneStopping(scene.id);
    markSceneLaunching(scene.id);
    setPending(scene.id);
    try {
      await bridge.action({ a, id: scene.id, scene_identity: scene.identity, config_revision: state.config.revision });
    } catch (e) {
      clearSceneLaunching(scene.id);
      bridge.report(e);
    } finally {
      setPending(null);
    }
  }
  async function updateChaser(scene, patch) {
    try {
      await bridge.action({ a: "chaser_update", id: scene.id, ...patch });
    } catch (e) {
      bridge.report(e);
    }
  }
  const allScenes = state.config?.scenes || [];
  const scenes =
    filter === "all"
      ? allScenes
      : allScenes.filter((sc) => (sc.kind || "scene") === filter);
  if (!allScenes.length)
    return (
      <Empty title={t("scenes.empty")}>
        {t("scenes.emptyHint")}
      </Empty>
    );
  return (
    <div className={`scene-grid ${full ? "full" : ""}`}>
      {scenes.map((scene) => {
        const i = allScenes.indexOf(scene);
        const kind = scene.kind || "scene";
        const flashMode = scene.flash_mode || "temp";
        const active = sceneActive(state, scene.id),
          flashing = isFlashing(scene.id),
          palette =
            kind === "flash"
              ? ["#ffb84d", "#ff6b35"]
              : kind === "chaser"
                ? ["#38d6c4", "#7b61ff"]
                : colors[i % colors.length],
          slot = slots.indexOf(scene.id) + 1,
          label = scene.label || t("scenes.unnamed", { index: i + 1 }),
          isStopping = stopping.has(scene.id);
        const stepCount = scene.chaser?.steps?.length || 0;
        const chaserDir = scene.chaser?.direction || "forward";
        const chaserFade = Number(scene.chaser?.step_fade ?? 0);

        if (kind === "flash") {
          return (
            <Card
              key={scene.id}
              data-scene-kind="flash"
              data-scene-id={scene.id}
              className={`scene-card is-flash ${flashing ? "active is-flashing" : ""}`}
              style={{ "--scene-a": palette[0], "--scene-b": palette[1], ...(scene.color ? { "--scene-accent": scene.color } : {}) }}
            >
              <button
                type="button"
                className="scene-launch scene-flash-pad"
                disabled={!!flashBlock}
                aria-pressed={flashing}
                aria-label={`${label} · ${t("scenes.flashHold")}`}
                title={
                  errorMessage(flashBlock, t) ??
                  t("scenes.flashBtnTitle", {
                    mode: t(flashMode === "flash" ? "scenes.flashModeFlash" : "scenes.flashModeTemp"),
                    name: label,
                  })
                }
                onPointerDown={(e) => {
                  if (e.button !== 0 && e.pointerType === "mouse") return;
                  e.preventDefault();
                  e.currentTarget.setPointerCapture?.(e.pointerId);
                  startFlash(scene, flashMode);
                }}
                onPointerUp={() => stopFlash(scene.id)}
                onPointerCancel={() => stopFlash(scene.id)}
                onLostPointerCapture={() => stopFlash(scene.id)}
                onKeyDown={(e) => {
                  if ((e.key === " " || e.key === "Enter") && !e.repeat) {
                    e.preventDefault();
                    startFlash(scene, flashMode);
                  }
                }}
                onKeyUp={(e) => {
                  if (e.key === " " || e.key === "Enter") {
                    e.preventDefault();
                    stopFlash(scene.id);
                  }
                }}
              >
                <div className="scene-art scene-art-flash">
                  <div className={`scene-flash-glyph ${flashing ? "active" : ""}`}>
                    <Icon name="zap" size={28} />
                  </div>
                  {slot > 0 && (
                    <kbd className="scene-hotkey" title={t("shortcuts.sceneSlot", { slot })}>
                      {slot}
                    </kbd>
                  )}
                  <span className="scene-kind-chip flash">
                    {t(flashMode === "flash" ? "scenes.flashModeFlash" : "scenes.flashModeTemp")}
                  </span>
                </div>
                <div className="scene-info">
                  <div className="scene-title-row">
                    <b>{label}</b>
                  </div>
                  <span>
                    <i className={flashing ? "active-dot flash-dot" : "inactive-dot"} />
                    {flashing ? t("scenes.flashHolding") : t("scenes.flashHold")}
                  </span>
                </div>
              </button>
              <div className={`scene-detail ${!full ? "compact" : ""} ${flashing ? "is-live" : ""}`}>
                <span className="scene-detail-meta">Executor {scene.exec}</span>
                {full && <SceneCardSettings scene={scene} disabled={false} />}
              </div>
            </Card>
          );
        }

        return (
          <Card
            key={scene.id}
            data-scene-kind={kind}
            data-scene-id={scene.id}
            className={`scene-card ${kind === "chaser" ? "is-chaser" : kind === "layer" ? "is-layer" : ""} ${active === true ? "active" : ""} ${flashing ? "is-flashing" : ""}`}
            style={{ "--scene-a": palette[0], "--scene-b": palette[1], ...(scene.color ? { "--scene-accent": scene.color } : {}) }}
          >
            <button
              type="button"
              className="scene-launch"
              disabled={!!(sceneLaunchAction(scene, active) === "scene_off" ? offBlock : goBlock) || pending !== null}
              aria-label={t("scenes.play", { name: label })}
              onClick={() => run(sceneLaunchAction(scene, active), scene)}
              title={errorMessage(goBlock, t) ?? t("scenes.executorHint", { executor: scene.exec })}
            >
              <div className="scene-art">
                <svg viewBox="0 0 180 92" aria-hidden="true">
                  <defs>
                    <linearGradient id={`scene-${i}`} x2=".3" y2="1">
                      <stop stopColor={palette[0]} stopOpacity=".48" />
                      <stop offset="1" stopColor={palette[1]} stopOpacity="0" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M20 16H160L176 80H4Z"
                    fill="#141722"
                    stroke="#a1a0b6"
                    strokeOpacity=".16"
                  />
                  <path
                    d={`M29 10 95 81H7Z M82 10 139 81H41Z M145 10 175 81H89Z`}
                    fill={`url(#scene-${i})`}
                  />
                  <ellipse
                    cx="85"
                    cy="75"
                    rx="59"
                    ry="8"
                    fill={palette[0]}
                    opacity=".13"
                  />
                  {[29, 82, 145].map((x) => (
                    <rect
                      key={x}
                      x={x - 4}
                      y="7"
                      width="8"
                      height="4"
                      rx="1"
                      fill={palette[0]}
                    />
                  ))}
                </svg>
                {slot > 0 && <kbd className="scene-hotkey" title={t("shortcuts.sceneSlot", { slot })}>{slot}</kbd>}
                {kind === "layer" && <span className="scene-kind-chip layer"><Icon name="layers" size={11} />{t("scenes.kindLayer")}</span>}
                {kind === "chaser" && (
                  <span className="scene-kind-chip chaser">
                    <Icon name="repeat" size={11} />
                    <span>{stepCount > 0 ? t("scenes.chaserStepsCount", { count: stepCount }) : t("scenes.kindChaser")}</span>
                  </span>
                )}
                <span className="scene-play">
                  <Icon name={kind === "chaser" ? "repeat" : "play"} size={14} />
                </span>
              </div>
              <div className="scene-info">
                <div className="scene-title-row">
                  <b>{label}</b>
                  {slot > 0 && !full && (
                    <kbd className="scene-inline-key" title={t("shortcuts.sceneSlot", { slot })}>
                      {slot}
                    </kbd>
                  )}
                </div>
                <span>
                  <i className={flashing ? "active-dot flash-dot" : active === true ? "active-dot" : active === false ? "inactive-dot" : "unknown-dot"} />
                  {flashing
                    ? t("scenes.flashHolding")
                    : isStopping
                      ? t("scenes.stopping")
                      : pending === scene.id
                        ? t("scenes.pending")
                        : active === true
                          ? t("scenes.active")
                          : active === false
                            ? t("scenes.inactive")
                            : t("scenes.unknown")}
                </span>
              </div>
            </button>
            {full && kind === "chaser" && (
              <div className="scene-chaser-controls">
                <SegmentedControl
                  value={chaserDir}
                  onChange={(next) => updateChaser(scene, { direction: next })}
                  label={t("scenes.chaserDirection")}
                  layout="fill"
                  size="sm"
                  isDisabled={!!chaserUpdateBlock}
                >
                  <SegmentedControlItem value="forward" label="→" />
                  <SegmentedControlItem value="backward" label="←" />
                  <SegmentedControlItem value="bounce" label="⇄" />
                  <SegmentedControlItem value="random" label="⚡" />
                </SegmentedControl>
                <Range
                  label={t("scenes.chaserStepFade")}
                  value={chaserFade}
                  min={0}
                  max={100}
                  step={5}
                  suffix="%"
                  disabled={!!chaserUpdateBlock}
                  onCommit={(val) => updateChaser(scene, { step_fade: val })}
                />
              </div>
            )}
            <div className={`scene-detail ${!full ? "compact" : ""} ${active === true || isStopping || flashing ? "is-live" : ""}`}>
              <span className="scene-detail-meta">
                {full
                  ? `Executor ${scene.exec}`
                  : active === true || isStopping
                    ? t("scenes.onAir")
                    : scene.exec}
              </span>
              <div className="scene-detail-actions">
                <button
                  type="button"
                  className={`scene-flash-bolt ${flashing ? "active" : ""}`}
                  data-scene-flash={scene.id}
                  disabled={!!flashBlock}
                  aria-pressed={flashing}
                  title={
                    errorMessage(flashBlock, t) ??
                    t("scenes.flashBtnTitle", {
                      mode: t(flashMode === "flash" ? "scenes.flashModeFlash" : "scenes.flashModeTemp"),
                      name: label,
                    })
                  }
                  aria-label={t("scenes.flashBtnTitle", {
                    mode: t(flashMode === "flash" ? "scenes.flashModeFlash" : "scenes.flashModeTemp"),
                    name: label,
                  })}
                  onPointerDown={(e) => {
                    if (e.button !== 0 && e.pointerType === "mouse") return;
                    e.preventDefault();
                    e.stopPropagation();
                    e.currentTarget.setPointerCapture?.(e.pointerId);
                    startFlash(scene, flashMode);
                  }}
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    stopFlash(scene.id);
                  }}
                  onPointerCancel={(e) => {
                    e.stopPropagation();
                    stopFlash(scene.id);
                  }}
                  onLostPointerCapture={() => stopFlash(scene.id)}
                  onClick={(e) => e.stopPropagation()}
                >
                  <Icon name="zap" size={12} />
                </button>
                <button
                  type="button"
                  className={`scene-stop-btn ${active === true || isStopping ? "is-live" : "is-idle"} ${!full && active !== true && !isStopping ? "is-ghost-slot" : ""}`}
                  tabIndex={!full && active !== true && !isStopping ? -1 : undefined}
                  aria-hidden={!full && active !== true && !isStopping ? true : undefined}
                  disabled={!!offBlock || isStopping || pending !== null || (!full && active !== true && !isStopping)}
                  title={errorMessage(offBlock, t) ?? t("scenes.stopName", { name: label })}
                  aria-label={t("scenes.stopName", { name: label })}
                  onClick={() => run("scene_off", scene)}
                >
                  <Icon name="stop" size={9} />
                  <span>{isStopping ? t("scenes.stopping") : t("scenes.stop")}</span>
                </button>
                {full && <SceneCardSettings scene={scene} disabled={pending !== null} />}
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}

export function HallScenesPanel({
  state,
  slots = [],
  compact = false,
  onRecord,
  onCreateChaser,
  onShortcuts,
  onAllScenes,
  inert = false,
}) {
  const { t } = useLanguage();
  const [pending, setPending] = useState(null);
  const { stopping, launching } = useSceneTransitions(state);
  const { startFlash, stopFlash, isFlashing } = useFlashHold(state);
  const goBlock = bridge.blockReason("scene_go");
  const offBlock = bridge.blockReason("scene_off");
  const flashBlock = bridge.blockReason("scene_flash_start");
  const scenes = state.config?.scenes || [];

  const liveScenes = scenes.filter(
    (scene) => sceneActive(state, scene.id) === true || stopping.has(scene.id),
  );
  const displayLive = liveScenes.length
    ? liveScenes
    : launching
      ? scenes.filter((s) => s.id === launching)
      : [];

  async function toggleScene(scene, isActive) {
    if (isActive) {
      if (stopping.has(scene.id) || offBlock || pending !== null) return;
      markSceneStopping(scene.id, state.config?.scene_fade);
      try {
        await bridge.action({
          a: "scene_off",
          id: scene.id,
          scene_identity: scene.identity,
          config_revision: state.config.revision,
        });
      } catch (e) {
        clearSceneStopping(scene.id);
        bridge.report(e);
      }
      return;
    }
    if (goBlock || pending !== null) return;
    clearSceneStopping(scene.id);
    markSceneLaunching(scene.id);
    setPending(scene.id);
    try {
      await bridge.action({
        a: "scene_go",
        id: scene.id,
        scene_identity: scene.identity,
        config_revision: state.config.revision,
      });
    } catch (e) {
      clearSceneLaunching(scene.id);
      bridge.report(e);
    } finally {
      setPending(null);
    }
  }

  return (
    <section
      className={`hall-scenes-panel ${compact ? "compact" : "side"}`}
      aria-label={t("scenes.quick")}
      inert={inert || undefined}
    >
      <div className="hall-scenes-head">
        <div className="hall-scenes-title">
          <span className="hall-scenes-eyebrow">
            {compact ? t("hall.scenesOneTap") : t("scenes.quick")}
          </span>
          {!compact && <Badge variant="neutral" label={String(scenes.length)} />}
          {compact && displayLive.length > 0 && (
            <span className="hall-scenes-live-pill" role="status">
              <i className="live-pulse" aria-hidden="true" />
              <span>
                {displayLive[0].label || t("scenes.unnamed", { index: scenes.indexOf(displayLive[0]) + 1 })}
              </span>
            </span>
          )}
        </div>
        {compact ? (
          onAllScenes ? (
            <button type="button" className="text-button hall-scenes-more" onClick={onAllScenes}>
              {t("scenes.all")} <Icon name="arrow" size={13} />
            </button>
          ) : (
            <span className="hall-scenes-hint">{t("hall.tapFixtureHint")}</span>
          )
        ) : (
          onAllScenes && (
            <button type="button" className="text-button hall-scenes-more" onClick={onAllScenes}>
              {t("scenes.all")} <Icon name="arrow" size={13} />
            </button>
          )
        )}
      </div>

      {!compact && displayLive.length > 0 && (
        <div className="hall-live-strip" role="status">
          <div className="hall-live-strip-info">
            <i className="live-pulse" aria-hidden="true" />
            <span className="hall-live-strip-name">
              {displayLive[0].label || t("scenes.unnamed", { index: scenes.indexOf(displayLive[0]) + 1 })}
            </span>
          </div>
          <button
            type="button"
            className="hall-live-stop-btn"
            disabled={Boolean(offBlock || stopping.has(displayLive[0].id) || pending !== null)}
            title={
              errorMessage(offBlock, t) ??
              t("scenes.stopName", {
                name: displayLive[0].label || t("scenes.unnamed", { index: scenes.indexOf(displayLive[0]) + 1 }),
              })
            }
            onClick={() => toggleScene(displayLive[0], true)}
          >
            <Icon name="stop" size={9} />
            <span>{stopping.has(displayLive[0].id) ? t("scenes.stopping") : t("scenes.stopShort")}</span>
          </button>
        </div>
      )}

      {!scenes.length ? (
        <div className="hall-scenes-empty">
          <strong>{t("scenes.empty")}</strong>
          <small>{t("scenes.emptyHint")}</small>
        </div>
      ) : (
        <div className={`hall-scenes-grid ${compact ? "compact" : "side"}`}>
          {scenes.map((scene, i) => {
            const kind = scene.kind || "scene";
            const flashMode = scene.flash_mode || "temp";
            const active = sceneActive(state, scene.id);
            const isLive = active === true;
            const flashing = isFlashing(scene.id);
            const isStopping = stopping.has(scene.id);
            const isPending = pending === scene.id;
            const palette =
              kind === "flash"
                ? ["#ffb84d", "#ff6b35"]
                : kind === "chaser"
                  ? ["#38d6c4", "#7b61ff"]
                  : kind === "layer"
                    ? ["#4cc9f0", "#4361ee"]
                    : colors[i % colors.length];
            const slot = slots.indexOf(scene.id) + 1;
            const label = scene.label || t("scenes.unnamed", { index: i + 1 });

            if (kind === "flash") {
              return (
                <button
                  key={scene.id}
                  type="button"
                  data-hall-scene={scene.id}
                  data-scene-kind="flash"
                  className={`hall-scene-tile is-flash ${flashing ? "active is-flashing" : ""}`}
                  style={{ "--scene-a": palette[0], "--scene-b": palette[1], ...(scene.color ? { "--scene-accent": scene.color } : {}) }}
                  disabled={Boolean(flashBlock)}
                  aria-pressed={flashing}
                  aria-label={`${label} · ${t("scenes.flashHold")}`}
                  title={
                    errorMessage(flashBlock, t) ??
                    t("scenes.flashBtnTitle", {
                      mode: t(flashMode === "flash" ? "scenes.flashModeFlash" : "scenes.flashModeTemp"),
                      name: label,
                    })
                  }
                  onPointerDown={(e) => {
                    if (e.button !== 0 && e.pointerType === "mouse") return;
                    e.preventDefault();
                    e.currentTarget.setPointerCapture?.(e.pointerId);
                    startFlash(scene, flashMode);
                  }}
                  onPointerUp={() => stopFlash(scene.id)}
                  onPointerCancel={() => stopFlash(scene.id)}
                  onLostPointerCapture={() => stopFlash(scene.id)}
                  onKeyDown={(e) => {
                    if ((e.key === " " || e.key === "Enter") && !e.repeat) {
                      e.preventDefault();
                      startFlash(scene, flashMode);
                    }
                  }}
                  onKeyUp={(e) => {
                    if (e.key === " " || e.key === "Enter") {
                      e.preventDefault();
                      stopFlash(scene.id);
                    }
                  }}
                >
                  <div className="hall-scene-tile-top">
                    <Icon name="zap" size={13} className="hall-scene-kind-icon flash" />
                    <span className="hall-scene-name">{label}</span>
                    {slot > 0 && (
                      <kbd className="scene-inline-key" title={t("shortcuts.sceneSlot", { slot })}>
                        {slot}
                      </kbd>
                    )}
                  </div>
                  <div className="hall-scene-tile-bottom">
                    <span className={`hall-scene-state ${flashing ? "is-live" : ""}`}>
                      {flashing ? `⚡ ${t("scenes.flashHolding")}` : t("scenes.flashHold")}
                    </span>
                    <span className="hall-scene-mode-tag">
                      {t(flashMode === "flash" ? "scenes.flashModeFlash" : "scenes.flashModeTemp")}
                    </span>
                  </div>
                </button>
              );
            }

            const disabled = isLive
              ? Boolean(offBlock || isStopping || pending !== null)
              : Boolean(goBlock || pending !== null);
            const stepCount = scene.chaser?.steps?.length || 0;
            return (
              <div
                key={scene.id}
                className={`hall-scene-tile-wrap ${kind === "chaser" ? "is-chaser" : kind === "layer" ? "is-layer" : ""} ${flashing ? "is-flashing" : ""}`}
                style={{ "--scene-a": palette[0], "--scene-b": palette[1], ...(scene.color ? { "--scene-accent": scene.color } : {}) }}
              >
                <button
                  type="button"
                  data-hall-scene={scene.id}
                  data-scene-kind={kind}
                  className={`hall-scene-tile ${kind === "chaser" ? "is-chaser" : kind === "layer" ? "is-layer" : ""} ${isLive ? "active" : ""} ${isStopping ? "stopping" : ""} ${flashing ? "is-flashing" : ""}`}
                  disabled={disabled}
                  aria-pressed={isLive}
                  aria-label={isLive ? t("scenes.stopName", { name: label }) : t("scenes.play", { name: label })}
                  title={
                    errorMessage(isLive ? offBlock : goBlock, t) ??
                    t("scenes.executorHint", { executor: scene.exec })
                  }
                  onClick={() => toggleScene(scene, isLive)}
                >
                  <div className="hall-scene-tile-top">
                    {kind === "chaser" ? (
                      <Icon name="repeat" size={12} className="hall-scene-kind-icon chaser" />
                    ) : kind === "layer" ? (
                      <Icon name="layers" size={12} className="hall-scene-kind-icon layer" />
                    ) : (
                      <span className="hall-scene-dot" aria-hidden="true" />
                    )}
                    <span className="hall-scene-name">{label}</span>
                    {slot > 0 && (
                      <kbd className="scene-inline-key" title={t("shortcuts.sceneSlot", { slot })}>
                        {slot}
                      </kbd>
                    )}
                  </div>
                  <div className="hall-scene-tile-bottom">
                    {flashing ? (
                      <span className="hall-scene-state is-live">⚡ {t("scenes.flashHolding")}</span>
                    ) : isLive || isStopping ? (
                      <>
                        <span className="hall-scene-state is-live">
                          {isStopping ? t("scenes.stopping") : `● ${t("scenes.onAir")}`}
                        </span>
                        {!isStopping && (
                          <span className="hall-scene-stop-tag">
                            <Icon name="stop" size={8} />
                            <span>{t("scenes.stopShort")}</span>
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="hall-scene-state">
                        {isPending
                          ? t("scenes.pending")
                          : kind === "chaser" && stepCount > 0
                            ? t("scenes.chaserBadge", { count: stepCount })
                            : t("hall.sceneTapPlay")}
                      </span>
                    )}
                  </div>
                </button>
                <button
                  type="button"
                  className={`hall-scene-flash-btn ${flashing ? "active" : ""}`}
                  data-hall-flash={scene.id}
                  disabled={Boolean(flashBlock)}
                  aria-pressed={flashing}
                  title={
                    errorMessage(flashBlock, t) ??
                    t("scenes.flashBtnTitle", {
                      mode: t(flashMode === "flash" ? "scenes.flashModeFlash" : "scenes.flashModeTemp"),
                      name: label,
                    })
                  }
                  aria-label={t("scenes.flashBtnTitle", {
                    mode: t(flashMode === "flash" ? "scenes.flashModeFlash" : "scenes.flashModeTemp"),
                    name: label,
                  })}
                  onPointerDown={(e) => {
                    if (e.button !== 0 && e.pointerType === "mouse") return;
                    e.preventDefault();
                    e.stopPropagation();
                    e.currentTarget.setPointerCapture?.(e.pointerId);
                    startFlash(scene, flashMode);
                  }}
                  onPointerUp={(e) => {
                    e.stopPropagation();
                    stopFlash(scene.id);
                  }}
                  onPointerCancel={(e) => {
                    e.stopPropagation();
                    stopFlash(scene.id);
                  }}
                  onLostPointerCapture={() => stopFlash(scene.id)}
                  onClick={(e) => e.stopPropagation()}
                >
                  <Icon name="zap" size={11} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {!compact && (onRecord || onCreateChaser || onShortcuts) && (
        <div className="hall-scenes-footer">
          {onRecord && (
            <Button
              label={t("scenes.recordScene")}
              variant="primary"
              size="sm"
              icon={<Icon name="plus" size={14} />}
              onClick={onRecord}
            />
          )}
          {onCreateChaser && (
            <Button
              label={t("scenes.kindChaser")}
              variant="secondary"
              size="sm"
              icon={<Icon name="repeat" size={14} />}
              onClick={onCreateChaser}
            />
          )}
          {onShortcuts && (
            <Button
              label={t("scenes.keysShort")}
              variant="secondary"
              size="sm"
              icon={<Icon name="keyboard" size={14} />}
              onClick={onShortcuts}
            />
          )}
        </div>
      )}
    </section>
  );
}
let slotRequestSeq = 0;

export function RecordSceneModal({ state, onClose }) {
  const { t } = useLanguage();
  const nameId = useId();
  const pageId = useId();
  const fixtures = state.config?.fixtures || [];
  const selectedFixtures = fixtures.filter((f) => state.selected.includes(f.id) && !f.missing);
  const storeExecs = state.status?.safety?.store || [];
  const allowedFixtureIds = state.status?.safety?.fixtures || [];
  const mode = state.status?.safety?.mode;
  const hallFixtures = fixtures.filter(
    (f) => !f.missing && !f.service && (mode === "full" || allowedFixtureIds.includes(f.id)),
  );
  const storePages = [...new Set(storeExecs.map((ex) => Number(String(ex).split(".")[0])).filter((n) => Number.isInteger(n) && n >= 1 && n <= 999))].sort((a, b) => a - b);
  const defaultPage = storePages[0] || Number(state.config?.pages?.[0]?.n) || 1;
  const [name, setName] = useState("");
  const [kind, setKind] = useState("scene");
  const [page, setPage] = useState(defaultPage);
  const [onlySelected, setOnlySelected] = useState(false);
  const [requestId, setRequestId] = useState(null);
  const [localError, setLocalError] = useState("");
  const [saving, setSaving] = useState(false);
  const activeRequest = useRef(null);
  const consumed = useRef(false);

  useEffect(() => {
    if (onlySelected && selectedFixtures.length === 0) {
      setOnlySelected(false);
    }
  }, [onlySelected, selectedFixtures.length]);

  const slot = requestId && state.sceneSlot?.request === requestId ? state.sceneSlot : null;
  const findBlock = bridge.blockReason("scene_slot_find");
  const createBlock = bridge.blockReason("scene_create");
  const highlightBusy = state.status?.highlight?.state && state.status.highlight.state !== "idle";
  const trimmedName = name.trim();
  const hasQuotes = trimmedName.includes('"');
  const pageInt = Number(page);
  const validPage = Number.isInteger(pageInt) && pageInt >= 1 && pageInt <= 999;

  function cancelOffer(req = activeRequest.current) {
    if (!req || consumed.current) return;
    activeRequest.current = null;
    if (bridge.state.connected && !bridge.blockReason("scene_slot_cancel")) {
      bridge.action({ a: "scene_slot_cancel", request: req }).catch(() => {});
    }
  }

  useEffect(() => {
    return () => {
      cancelOffer();
    };
  }, []);

  async function findSlot() {
    setLocalError("");
    if (!validPage) {
      setLocalError(t("scenes.recordInvalidPage"));
      return;
    }
    if (findBlock) {
      setLocalError(errorMessage(findBlock, t));
      return;
    }
    cancelOffer();
    const nextReq = `luma-slot-${Date.now()}-${++slotRequestSeq}`;
    consumed.current = false;
    activeRequest.current = nextReq;
    setRequestId(nextReq);
    try {
      await bridge.action({ a: "scene_slot_find", request: nextReq, page: pageInt });
    } catch (e) {
      activeRequest.current = null;
      setLocalError(errorMessage(e, t) || e.message || String(e));
    }
  }

  async function recordScene(event) {
    event.preventDefault();
    setLocalError("");
    if (!trimmedName || hasQuotes) {
      setLocalError(t(hasQuotes ? "scenes.recordNoQuotes" : "scenes.recordNameRequired"));
      return;
    }
    if (onlySelected && !selectedFixtures.length) {
      setLocalError(t("scenes.recordSelectFixtures"));
      return;
    }
    if (!onlySelected && !hallFixtures.length) {
      setLocalError(t("scenes.recordNoHallFixtures"));
      return;
    }
    if (highlightBusy) {
      setLocalError(t("scenes.recordHighlightActive"));
      return;
    }
    if (slot?.state !== "ready" || !slot.exec || !slot.token) {
      setLocalError(t("scenes.recordFindFirst"));
      return;
    }
    setSaving(true);
    const offerPage = Number(String(slot.exec).split(".")[0]) || pageInt;
    const payload = {
      a: "scene_create",
      ...(kind !== "scene" ? { kind } : {}),
      label: trimmedName,
      page: offerPage,
      exec: slot.exec,
      confirm: slot.exec,
      token: slot.token,
      scope: onlySelected ? "selected" : "all",
      clear_after: true,
    };
    try {
      if (onlySelected) {
        await bridge.control(payload);
      } else {
        await bridge.action(payload);
      }
      if (bridge.state.selected.length > 0) {
        bridge.forgetSelection();
      }
      consumed.current = true;
      activeRequest.current = null;
      onClose();
    } catch (e) {
      consumed.current = true;
      activeRequest.current = null;
      setRequestId(null);
      setLocalError(e.err || errorMessage(e, t) || e.message || String(e));
    } finally {
      setSaving(false);
    }
  }

  const searching = slot?.state === "searching";
  const readyOffer = slot?.state === "ready" && slot.exec && slot.token;
  const targetCount = onlySelected ? selectedFixtures.length : hallFixtures.length;
  const canRecord =
    !saving &&
    !createBlock &&
    !highlightBusy &&
    targetCount > 0 &&
    Boolean(trimmedName) &&
    !hasQuotes &&
    Boolean(readyOffer);

  return (
    <Modal title={t("scenes.recordTitle")} onClose={() => { cancelOffer(); onClose(); }}>
      <form className="record-scene-form" onSubmit={recordScene}>
        <p className="muted">{t("scenes.recordIntro")}</p>
        {(findBlock || createBlock) && (
          <div className="record-scene-alert" role="alert">
            {errorMessage(findBlock || createBlock, t)}
          </div>
        )}
        {highlightBusy && (
          <div className="record-scene-alert" role="alert">
            {t("scenes.recordHighlightActive")}
          </div>
        )}
        <div className="record-scene-selection">
          <span>{t("scenes.recordSelected")}</span>
          {onlySelected ? (
            <strong>
              {t("shell.fixtureCount", { count: selectedFixtures.length })}
              <small>
                {" · "}
                {selectedFixtures.slice(0, 4).map((f) => `#${f.id} ${f.label}`).join(", ")}
                {selectedFixtures.length > 4 ? ` +${selectedFixtures.length - 4}` : ""}
              </small>
            </strong>
          ) : hallFixtures.length > 0 ? (
            <strong data-record-scope="all">
              {t("scenes.recordWholeHall", { count: hallFixtures.length })}
            </strong>
          ) : (
            <strong className="warn">{t("scenes.recordNoHallFixtures")}</strong>
          )}
          <div className="record-scene-scope-toggle">
            <CheckboxInput
              label={t("scenes.recordOnlySelected", { count: selectedFixtures.length })}
              value={onlySelected}
              isDisabled={saving || selectedFixtures.length === 0}
              onChange={setOnlySelected}
            />
          </div>
        </div>
        <SegmentedControl value={kind} onChange={setKind} label={t("scenes.kindLabel")} layout="fill" size="sm"><SegmentedControlItem value="scene" label={t("scenes.kindScene")} /><SegmentedControlItem value="layer" label={t("scenes.kindLayer")} /><SegmentedControlItem value="flash" label="Flash" /></SegmentedControl>
        <div className="record-scene-grid">
          <label htmlFor={nameId}>
            <span>{t("scenes.recordName")}</span>
            <input
              id={nameId}
              type="text"
              maxLength={30}
              autoComplete="off"
              disabled={saving}
              placeholder={t("scenes.recordNamePlaceholder")}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            {hasQuotes && <small className="field-err">{t("scenes.recordNoQuotes")}</small>}
          </label>
          <label htmlFor={pageId}>
            <span>{t("scenes.recordPage")}</span>
            <input
              id={pageId}
              type="number"
              min={1}
              max={999}
              step={1}
              disabled={saving || searching}
              value={page}
              onChange={(e) => {
                const next = e.target.value;
                setPage(next === "" ? "" : Number(next));
                if (activeRequest.current) {
                  cancelOffer();
                  setRequestId(null);
                }
              }}
            />
            {mode === "store" && storePages.length > 0 && (
              <small className="muted">{t("scenes.recordAllowedPages", { pages: storePages.join(", ") })}</small>
            )}
          </label>
        </div>

        <div className="record-slot-box" role="status" aria-live="polite">
          <div className="record-slot-row">
            <div>
              <span className="record-slot-label">{t("scenes.recordTargetSlot")}</span>
              {readyOffer ? (
                <strong className="record-slot-exec">Executor {slot.exec}</strong>
              ) : searching ? (
                <span className="record-slot-status">
                  {t("scenes.recordSearching", { checked: slot.checked || 0, total: slot.total || 0 })}
                </span>
              ) : (
                <span className="record-slot-status">{t("scenes.recordNoSlotYet")}</span>
              )}
            </div>
            <Action
              type="button"
              disabled={saving || searching || !!findBlock || !validPage}
              onClick={findSlot}
            >
              <Icon name="search" size={14} />
              {readyOffer ? t("scenes.recordSearchAgain") : t("scenes.recordFindSlot")}
            </Action>
          </div>
          {readyOffer && <small className="record-slot-safe">{t("scenes.recordNoOverwriteHint")}</small>}
          {slot?.state === "error" && (
            <p className="record-scene-err" role="alert">{slot.err || t("error.action_failed")}</p>
          )}
        </div>

        {localError && (
          <div className="record-scene-err" role="alert">{localError}</div>
        )}

        <div className="record-scene-actions">
          <Action type="button" onClick={() => { cancelOffer(); onClose(); }}>
            {t("common.cancel")}
          </Action>
          <Action type="submit" variant="primary" disabled={!canRecord}>
            <Icon name="check" size={14} />
            {saving ? t("scenes.recording") : t("scenes.recordConfirm")}
          </Action>
        </div>
      </form>
    </Modal>
  );
}

export default function Scenes({ state, slots, onRecord, onCreateChaser, onClassicEditor, onShortcuts }) {
  const { t } = useLanguage();
  const [filter, setFilter] = useState("all");
  const [viewMode, setViewMode] = useStored("scenesViewMode", "cards");
  const recordBlock = bridge.blockReason("scene_slot_find") || bridge.blockReason("scene_create");
  const chaserBlock = bridge.blockReason("scene_slot_find") || bridge.blockReason("chaser_create");
  const allScenes = state.config?.scenes || [];
  return (
    <>
      <div className="section-heading">
        <div>
          <h2>
            {t("scenes.library")} <span>{allScenes.length}</span>
          </h2>
          <p>{t("scenes.readback")}</p>
        </div>
        <div className="button-row">
          <Action onClick={onShortcuts}>
            <Icon name="keyboard" />
            {t("scenes.assignKeys")}
          </Action>
          {onCreateChaser && (
            <Action
              title={errorMessage(chaserBlock, t)}
              onClick={onCreateChaser}
            >
              <Icon name="repeat" />
              {t("scenes.createChaser")}
            </Action>
          )}
          <Action
            variant="primary"
            title={errorMessage(recordBlock, t)}
            onClick={onRecord}
          >
            <Icon name="plus" />
            {t("scenes.recordScene")}
          </Action>
          {onClassicEditor && (
            <button type="button" className="text-button classic-fallback-btn" onClick={onClassicEditor}>
              {t("scenes.classicEditor")}
              <Icon name="arrow" size={13} />
            </button>
          )}
        </div>
      </div>
      {viewMode === "cards" && <LiveSceneBar state={state} slots={slots} persistent />}
      <div className="scenes-toolbar-row">
        <SegmentedControl
          value={filter}
          onChange={setFilter}
          label={t("scenes.library")}
          size="sm"
        >
          <SegmentedControlItem value="all" label={t("scenes.filterAll")} />
          <SegmentedControlItem value="scene" label={t("scenes.filterScenes")} />
          <SegmentedControlItem value="layer" label={t("scenes.filterLayers")} />
          <SegmentedControlItem value="chaser" label={t("scenes.filterChasers")} />
          <SegmentedControlItem value="flash" label={t("scenes.filterFlash")} />
        </SegmentedControl>
        <SegmentedControl value={viewMode} onChange={setViewMode} label={t("scenes.viewLabel")} size="sm"><SegmentedControlItem value="cards" label={t("scenes.viewCards")} /><SegmentedControlItem value="desk" label={t("scenes.viewDesk")} /></SegmentedControl>
      </div>
      {viewMode === "desk" ? <ScenesDesk state={state} filter={filter} /> : <>
      <div className="scene-fade">
        <Range
          label={t("scenes.fade")}
          value={state.config?.scene_fade ?? null}
          max={30}
          step={0.5}
          suffix={` ${t("common.secondsUnit")}`}
          disabled={!bridge.ready("scene_fade")}
          onCommit={(fade) =>
            bridge
              .action({ a: "scene_fade", fade })
              .catch((e) => bridge.report(e))
          }
        />
        <p>
          {t("scenes.fadeHint")}
        </p>
      </div>
      {filter === "all" && groupPlaybackScenes(allScenes).length > 1 ? groupPlaybackScenes(allScenes).map(group => <section className="scenes-group" key={group.key}><div className="scenes-group-head"><h3>{t({ scene: "scenes.filterScenes", layer: "scenes.filterLayers", flash: "scenes.filterFlash", chaser: "scenes.filterChasers" }[group.kind])}</h3><Badge variant="neutral" label={String(group.scenes.length)} /></div><SceneCards state={state} slots={slots} filter={group.kind} full /></section>) : <SceneCards state={state} slots={slots} filter={filter} full />}
      </>}
    </>
  );
}
