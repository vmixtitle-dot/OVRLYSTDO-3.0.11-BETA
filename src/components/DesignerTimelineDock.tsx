import React, { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Diamond,
  ExternalLink,
  Film,
  GripHorizontal,
  Minimize2,
  Pause,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  SkipBack,
  SkipForward,
  Sparkles,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import type {
  AnimationEasingType,
  OverlayElement,
  OverlayKeyframe,
  OverlayStoryboardAnimation,
  OverlayTemplate,
  StoryboardType,
} from "../types";
import {
  ANIMATION_EASINGS,
  computeDraggedAnimationTiming,
  getElementStoryboardAnimations,
  getTemplateTimelineLength,
} from "../lib/overlayEngine";
import {
  findKeyframeNearTime,
  type DraftKeyframePose,
} from "../lib/keyframeEngine";

interface DesignerTimelineDockProps {
  template: OverlayTemplate;
  activeStoryboard: StoryboardType;
  selectedElementId: string | null;
  currentTimeSec: number | null;
  isPlaying: boolean;
  loop: boolean;
  collapsed: boolean;
  isFloating: boolean;
  dockedHeightPx: number;
  showAnimPopup: boolean;
  activeAutoPresetName?: string | null;
  draftKeyframePoses?: Record<string, DraftKeyframePose>;
  onToggleCollapse: () => void;
  onToggleFloating: () => void;
  onDockedHeightChange: (h: number) => void;
  onToggleAnimPopup: () => void;
  onOpenAnimPopupForElement: (elementId: string) => void;
  onStoryboardChange: (sb: StoryboardType) => void;
  onTimeChange: (t: number | null) => void;
  onTogglePlay: () => void;
  onResetTime: () => void;
  onToggleLoop: () => void;
  onFpsChange: (fps: number) => void;
  onAddKeyframeForSelected: () => void;
  onMoveKeyframeTime: (keyframeId: string, nextTimeSec: number) => void;
  onUpdateKeyframeEasing: (keyframeId: string, easing: AnimationEasingType) => void;
  onDeleteKeyframe: (keyframeId: string) => void;
  onAddSlotAnimation: (elementId: string) => void;
  onDragSlotAnimationTiming: (
    elementId: string,
    animId: string,
    slot: 1 | 2 | 3,
    delay: number,
    duration: number
  ) => void;
  onSelectElement: (elementId: string) => void;
  onAutoAnimate: () => void;
  onChangeElementTimelineColor?: (elementId: string, color: string | undefined) => void;
}

interface BarDragState {
  mode: "move" | "resize-left" | "resize-right";
  elementId: string;
  anim: OverlayStoryboardAnimation;
  startClientX: number;
  origDelay: number;
  origDuration: number;
}

interface KeyframeDragState {
  keyframe: OverlayKeyframe;
  startClientX: number;
  origTime: number;
  moved: boolean;
}

const LEFT_COL_WIDTH = 220;

const TIMELINE_CUSTOM_SWATCHES = [
  "#0ea5e9",
  "#10b981",
  "#f59e0b",
  "#ef4444",
  "#ec4899",
  "#8b5cf6",
  "#14b8a6",
  "#f97316",
  "#6366f1",
  "#84cc16",
];

const STORYBOARD_BAR_STYLE: Record<StoryboardType, string> = {
  TransitionIn: "bg-emerald-700/85 border-emerald-500 text-white",
  TransitionOut: "bg-rose-700/85 border-rose-500 text-white",
  DataChangeIn: "bg-sky-700/85 border-sky-500 text-white",
  DataChangeOut: "bg-amber-700/85 border-amber-500 text-white",
};

export const DesignerTimelineDock: React.FC<DesignerTimelineDockProps> = ({
  template,
  activeStoryboard,
  selectedElementId,
  currentTimeSec,
  isPlaying,
  loop,
  collapsed,
  isFloating,
  dockedHeightPx,
  showAnimPopup,
  activeAutoPresetName,
  draftKeyframePoses,
  onToggleCollapse,
  onToggleFloating,
  onDockedHeightChange,
  onToggleAnimPopup,
  onOpenAnimPopupForElement,
  onStoryboardChange,
  onTimeChange,
  onTogglePlay,
  onResetTime,
  onToggleLoop,
  onFpsChange,
  onAddKeyframeForSelected,
  onMoveKeyframeTime,
  onUpdateKeyframeEasing,
  onDeleteKeyframe,
  onAddSlotAnimation,
  onDragSlotAnimationTiming,
  onSelectElement,
  onAutoAnimate,
  onChangeElementTimelineColor,
}) => {
  const [pxPerSec, setPxPerSec] = useState(260);
  const [barDrag, setBarDrag] = useState<BarDragState | null>(null);
  const [kfDrag, setKfDrag] = useState<KeyframeDragState | null>(null);
  const [trackColorMenu, setTrackColorMenu] = useState<{
    elementId: string;
    x: number;
    y: number;
  } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!trackColorMenu) return;
    const close = () => setTrackColorMenu(null);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, [trackColorMenu]);

  const [floatRect, setFloatRect] = useState<{ x: number; y: number; w: number; h: number }>(() => {
    const vw = typeof window !== "undefined" ? window.innerWidth : 1440;
    const vh = typeof window !== "undefined" ? window.innerHeight : 900;
    const w = Math.min(960, Math.max(540, vw - 120));
    const h = 250;
    return {
      x: Math.max(40, Math.round((vw - w) / 2)),
      y: Math.max(120, vh - h - 36),
      w,
      h,
    };
  });

  useEffect(() => {
    if (!isFloating) return;
    const onWinResize = () => {
      setFloatRect((prev) => {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const w = Math.min(prev.w, Math.max(460, vw - 32));
        const h = Math.min(prev.h, Math.max(140, vh - 80));
        return {
          x: Math.max(8, Math.min(vw - w - 8, prev.x)),
          y: Math.max(48, Math.min(vh - h - 24, prev.y)),
          w,
          h,
        };
      });
    };
    window.addEventListener("resize", onWinResize);
    return () => window.removeEventListener("resize", onWinResize);
  }, [isFloating]);

  const fps = template.fps || 24;
  const playheadSec = currentTimeSec ?? 0;
  const currentFrame = Math.round(playheadSec * fps);
  const totalDuration = Math.max(
    2.5,
    getTemplateTimelineLength(template, activeStoryboard)
  );

  const selectedElement: OverlayElement | null =
    template.elements.find((e) => e.id === selectedElementId) || null;

  const activeKeyframeAtPlayhead = selectedElement
    ? findKeyframeNearTime(template.keyframes, activeStoryboard, selectedElement.id, playheadSec)
    : undefined;

  const hasDraftForSelected = Boolean(
    selectedElement &&
      draftKeyframePoses?.[selectedElement.id] &&
      draftKeyframePoses[selectedElement.id].storyboard === activeStoryboard &&
      Math.abs(draftKeyframePoses[selectedElement.id].time - playheadSec) <= 0.045
  );

  useEffect(() => {
    if (!barDrag) return;
    const onPointerMove = (e: PointerEvent) => {
      const deltaPx = e.clientX - barDrag.startClientX;
      const deltaSec = deltaPx / pxPerSec;
      const { delay, duration } = computeDraggedAnimationTiming(
        barDrag.mode,
        barDrag.origDelay,
        barDrag.origDuration,
        deltaSec
      );
      onDragSlotAnimationTiming(
        barDrag.elementId,
        barDrag.anim.id,
        barDrag.anim.slot,
        delay,
        duration
      );
    };
    const onPointerUp = () => setBarDrag(null);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [barDrag, onDragSlotAnimationTiming, pxPerSec]);

  useEffect(() => {
    if (!kfDrag) return;
    const onPointerMove = (e: PointerEvent) => {
      const deltaPx = e.clientX - kfDrag.startClientX;
      if (Math.abs(deltaPx) < 3 && !kfDrag.moved) return;
      const nextTime = Math.max(0, Number((kfDrag.origTime + deltaPx / pxPerSec).toFixed(2)));
      if (!kfDrag.moved) {
        setKfDrag((prev) => (prev ? { ...prev, moved: true } : null));
      }
      onMoveKeyframeTime(kfDrag.keyframe.id, nextTime);
      onTimeChange(nextTime);
    };
    const onPointerUp = () => setKfDrag(null);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
    };
  }, [kfDrag, onMoveKeyframeTime, onTimeChange, pxPerSec]);

  const startDockedResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const startY = e.clientY;
    const origH = dockedHeightPx;
    const onMove = (ev: PointerEvent) => {
      const dy = startY - ev.clientY;
      onDockedHeightChange(Math.max(110, Math.min(420, origH + dy)));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const startFloatingMove = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button, select, input")) return;
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = floatRect.x;
    const origY = floatRect.y;
    const onMove = (ev: PointerEvent) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      setFloatRect((prev) => ({
        ...prev,
        x: Math.max(8, Math.min(vw - prev.w - 8, origX + (ev.clientX - startX))),
        y: Math.max(48, Math.min(vh - 80, origY + (ev.clientY - startY))),
      }));
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const startFloatingResizeEdge = (
    edge: "n" | "s" | "w" | "e" | "se",
    e: React.PointerEvent
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const orig = floatRect;
    const onMove = (ev: PointerEvent) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      let { x, y, w, h } = orig;
      if (edge.includes("e")) {
        w = Math.max(480, Math.min(vw - orig.x - 8, orig.w + dx));
      }
      if (edge.includes("s")) {
        h = Math.max(140, Math.min(vh - orig.y - 24, orig.h + dy));
      }
      if (edge === "w") {
        const rightEdge = orig.x + orig.w;
        const nw = Math.max(480, Math.min(rightEdge - 8, orig.w - dx));
        w = nw;
        x = rightEdge - nw;
      }
      if (edge === "n") {
        const bottomEdge = orig.y + orig.h;
        const nh = Math.max(140, Math.min(bottomEdge - 48, orig.h - dy));
        h = nh;
        y = bottomEdge - nh;
      }
      setFloatRect({ x, y, w, h });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const handleRulerScrub = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = Math.max(0, e.clientX - rect.left);
    const t = Math.min(totalDuration, Number((relX / pxPerSec).toFixed(3)));
    onTimeChange(t);
  };

  const stepFrame = (dir: -1 | 1) => {
    const step = 1 / fps;
    onTimeChange(
      Math.max(0, Math.min(totalDuration, Number((playheadSec + dir * step).toFixed(3))))
    );
  };

  const timeTicks: number[] = [];
  for (let s = 0; s <= totalDuration; s += 0.5) {
    timeTicks.push(Number(s.toFixed(1)));
  }
  const trackWidthPx = Math.max(760, totalDuration * pxPerSec + 100);

  return (
    <section
      aria-label="Animation Timeline"
      data-testid="designer-timeline-dock"
      data-floating={isFloating ? "true" : "false"}
      style={
        isFloating
          ? {
              left: `${floatRect.x}px`,
              top: `${floatRect.y}px`,
              width: `${floatRect.w}px`,
              height: collapsed ? "auto" : `${floatRect.h}px`,
            }
          : undefined
      }
      className={
        isFloating
          ? "fixed z-30 [background:var(--skin-panel-bg)] backdrop-blur-sm border border-[var(--skin-border)] text-[var(--skin-text)] rounded-md shadow-2xl flex flex-col select-none overflow-hidden"
          : "border-t border-[var(--skin-border)] [background:var(--skin-panel-bg)] text-[var(--skin-text)] flex flex-col shrink-0 select-none z-10 relative"
      }
    >
      {/* Top Vertical Resize Strip when Docked & Expanded */}
      {!isFloating && !collapsed && (
        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize Timeline Height"
          title="Drag up or down to resize timeline height"
          onPointerDown={startDockedResize}
          className="h-1.5 w-full cursor-ns-resize bg-[var(--skin-header-bg)] hover:opacity-80 transition-colors flex items-center justify-center border-b border-[var(--skin-border)]"
        >
          <span className="w-10 h-0.5 rounded-full bg-[var(--skin-muted)]/60" />
        </div>
      )}

      {/* Transport Header */}
      <div
        onPointerDown={isFloating ? startFloatingMove : undefined}
        className={`flex flex-wrap items-center justify-between gap-2 border-b border-[var(--skin-border)] bg-[var(--skin-header-bg)] px-2.5 py-1 text-[10px] ${
          isFloating ? "cursor-move" : ""
        }`}
      >
        {/* Left: Collapse, Animations Popup, Auto Animate, Storyboard */}
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          {isFloating && (
            <GripHorizontal className="w-3.5 h-3.5 text-[var(--skin-muted)] shrink-0" />
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? "Expand Timeline" : "Collapse Timeline"}
            className="inline-flex items-center gap-1 font-semibold text-[var(--skin-text)] hover:opacity-80"
          >
            <Film className="w-3 h-3" />
            <span>Timeline</span>
            {collapsed ? (
              <ChevronUp className="w-3 h-3" />
            ) : (
              <ChevronDown className="w-3 h-3" />
            )}
          </button>

          <button
            type="button"
            data-testid="timeline-animations-menu-btn"
            onClick={onToggleAnimPopup}
            aria-label="Animations Menu"
            aria-expanded={showAnimPopup}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[9.5px] font-medium border transition-colors whitespace-nowrap ${
              showAnimPopup
                ? "bg-[var(--skin-accent)] border-[var(--skin-accent)] text-[var(--skin-accent-contrast)]"
                : "bg-[var(--skin-subpanel-bg)] border-[var(--skin-border)] text-[var(--skin-text)] hover:opacity-85"
            }`}
          >
            <Sparkles className="w-2.5 h-2.5" />
            <span>Animations</span>
          </button>

          <button
            type="button"
            data-testid="auto-animate-button"
            onClick={onAutoAnimate}
            title={
              activeAutoPresetName
                ? `Auto Animate (${activeAutoPresetName}) — click again for another preset`
                : "Automatically generate staggered animations for all layers"
            }
            className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[9.5px] font-medium border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] text-[var(--skin-text)] hover:opacity-85 whitespace-nowrap"
          >
            <Wand2 className="w-2.5 h-2.5" />
            <span>Auto Animate</span>
            {activeAutoPresetName && (
              <span className="ml-0.5 px-1 rounded bg-[var(--skin-header-bg)] text-[8.5px] text-[var(--skin-muted)]">
                {activeAutoPresetName}
              </span>
            )}
          </button>

          <select
            aria-label="Timeline Storyboard"
            data-testid="timeline-storyboard-select"
            value={activeStoryboard}
            onChange={(e) => onStoryboardChange(e.target.value as StoryboardType)}
            className="rounded border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] px-1.5 py-0.5 text-[9.5px] font-medium text-[var(--skin-text)]"
          >
            <option value="TransitionIn">TransitionIn</option>
            <option value="TransitionOut">TransitionOut</option>
            <option value="DataChangeIn">DataChangeIn</option>
            <option value="DataChangeOut">DataChangeOut</option>
          </select>
        </div>

        {/* Center/Right: Transport, Keyframe Capture, Timecode/FPS, Zoom, Pop Out */}
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={onResetTime}
            title="Reset Playhead"
            aria-label="Reset Playhead"
            className="rounded border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] p-0.5 text-[var(--skin-text)] hover:opacity-80"
          >
            <RotateCcw className="w-2.5 h-2.5" />
          </button>
          <button
            type="button"
            onClick={() => stepFrame(-1)}
            title="Step Back 1 Frame"
            aria-label="Step Back 1 Frame"
            className="rounded border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] p-0.5 text-[var(--skin-text)] hover:opacity-80"
          >
            <SkipBack className="w-2.5 h-2.5" />
          </button>
          <button
            type="button"
            data-testid="timeline-play-toggle"
            onClick={onTogglePlay}
            className="inline-flex items-center gap-1 rounded bg-[var(--skin-accent)] px-2 py-0.5 text-[9.5px] font-semibold text-[var(--skin-accent-contrast)] hover:opacity-90"
          >
            {isPlaying ? <Pause className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}
            <span>{isPlaying ? "Pause" : "Play"}</span>
          </button>
          <button
            type="button"
            onClick={() => stepFrame(1)}
            title="Step Forward 1 Frame"
            aria-label="Step Forward 1 Frame"
            className="rounded border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] p-0.5 text-[var(--skin-text)] hover:opacity-80"
          >
            <SkipForward className="w-2.5 h-2.5" />
          </button>
          <button
            type="button"
            onClick={onToggleLoop}
            title="Toggle Loop"
            aria-label="Toggle Loop"
            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[9.5px] ${
              loop
                ? "border-[var(--skin-accent)] bg-[var(--skin-accent)] text-[var(--skin-accent-contrast)] font-medium"
                : "border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] text-[var(--skin-muted)] hover:text-[var(--skin-text)]"
            }`}
          >
            <Repeat className="w-2.5 h-2.5" />
            <span>Loop</span>
          </button>
          <button
            type="button"
            onClick={() => onTimeChange(null)}
            title="Return Stage to Live Resting View"
            className={`rounded border px-1.5 py-0.5 text-[9.5px] ${
              currentTimeSec === null
                ? "border-[var(--skin-accent)] bg-[var(--skin-accent)] text-[var(--skin-accent-contrast)] font-medium"
                : "border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] text-[var(--skin-text)] hover:opacity-85"
            }`}
          >
            Live Rest
          </button>

          {/* + Keyframe / Update KF button */}
          <button
            type="button"
            data-testid="add-keyframe-button"
            disabled={!selectedElement}
            onClick={onAddKeyframeForSelected}
            title={
              selectedElement
                ? hasDraftForSelected
                  ? `Record moved pose of ${selectedElement.name} as keyframe at ${playheadSec.toFixed(2)}s`
                  : activeKeyframeAtPlayhead
                    ? `Update keyframe on ${selectedElement.name} at ${playheadSec.toFixed(2)}s`
                    : `Add keyframe for ${selectedElement.name} at ${playheadSec.toFixed(2)}s`
                : "Select a layer to add keyframes"
            }
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-medium border transition-colors whitespace-nowrap disabled:opacity-40 ${
              hasDraftForSelected
                ? "bg-[var(--skin-accent)] border-[var(--skin-accent)] text-[var(--skin-accent-contrast)] animate-pulse"
                : activeKeyframeAtPlayhead
                  ? "bg-[var(--skin-header-bg)] border-[var(--skin-accent)] text-[var(--skin-text)]"
                  : "bg-[var(--skin-subpanel-bg)] border-[var(--skin-border)] text-[var(--skin-text)] hover:opacity-85"
            }`}
          >
            <Diamond className="w-2.5 h-2.5 fill-current" />
            <span>
              {hasDraftForSelected
                ? "Record KF"
                : activeKeyframeAtPlayhead
                  ? "Update KF"
                  : "+ Keyframe"}
            </span>
          </button>

          {activeKeyframeAtPlayhead && (
            <select
              aria-label="Active Keyframe Easing"
              value={activeKeyframeAtPlayhead.easing || "cubic-in-out"}
              onChange={(e) =>
                onUpdateKeyframeEasing(
                  activeKeyframeAtPlayhead.id,
                  e.target.value as AnimationEasingType
                )
              }
              className="rounded border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] px-1 py-0.5 text-[9.5px] text-[var(--skin-text)]"
              title="Interpolation easing arriving at this keyframe"
            >
              {ANIMATION_EASINGS.map((ease) => (
                <option key={ease.id} value={ease.id}>
                  KF: {ease.label}
                </option>
              ))}
            </select>
          )}

          {/* Timecode + Frame + FPS */}
          <span className="font-mono text-[9.5px] text-[var(--skin-muted)] tabular-nums px-1">
            {playheadSec.toFixed(2)}s / {totalDuration.toFixed(1)}s · F{currentFrame}
          </span>
          <select
            aria-label="Timeline FPS"
            value={fps}
            onChange={(e) => onFpsChange(Number(e.target.value) || 24)}
            className="rounded border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] px-1 py-0.5 font-mono text-[9.5px] text-[var(--skin-text)]"
          >
            {[24, 25, 30, 50, 60].map((v) => (
              <option key={v} value={v}>
                {v} fps
              </option>
            ))}
          </select>

          {/* Zoom Ruler */}
          <div className="flex items-center gap-0.5 border-l border-[var(--skin-border)] pl-1">
            <button
              type="button"
              aria-label="Zoom Out Timeline"
              onClick={() => setPxPerSec((p) => Math.max(120, p - 40))}
              className="p-0.5 text-[var(--skin-muted)] hover:text-[var(--skin-text)]"
            >
              <ZoomOut className="w-2.5 h-2.5" />
            </button>
            <button
              type="button"
              aria-label="Zoom In Timeline"
              onClick={() => setPxPerSec((p) => Math.min(520, p + 40))}
              className="p-0.5 text-[var(--skin-muted)] hover:text-[var(--skin-text)]"
            >
              <ZoomIn className="w-2.5 h-2.5" />
            </button>
          </div>

          {/* Pop Out / Dock Floating Window */}
          <button
            type="button"
            data-testid="timeline-popout-btn"
            aria-label={isFloating ? "Dock Timeline" : "Pop Out Timeline"}
            title={isFloating ? "Dock Timeline back to bottom" : "Pop Out Timeline as floating window"}
            onClick={onToggleFloating}
            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] border ${
              isFloating
                ? "border-[var(--skin-accent)] bg-[var(--skin-accent)] text-[var(--skin-accent-contrast)]"
                : "border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] text-[var(--skin-text)] hover:opacity-85"
            }`}
          >
            {isFloating ? (
              <>
                <Minimize2 className="w-2.5 h-2.5" />
                <span>Dock</span>
              </>
            ) : (
              <>
                <ExternalLink className="w-2.5 h-2.5" />
                <span>Pop Out</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Expandable Track Grid */}
      {!collapsed && (
        <div
          ref={scrollRef}
          style={isFloating ? undefined : { height: `${dockedHeightPx}px`, maxHeight: `${dockedHeightPx}px` }}
          className={`${isFloating ? "flex-1" : "shrink-0"} overflow-auto relative bg-[var(--skin-bg)]`}
        >
          <div style={{ minWidth: `${LEFT_COL_WIDTH + trackWidthPx}px` }} className="relative">
            {/* Time Ruler Row */}
            <div className="sticky top-0 z-20 flex h-5 border-b border-[var(--skin-border)] bg-[var(--skin-header-bg)]">
              <div
                style={{ width: `${LEFT_COL_WIDTH}px` }}
                className="sticky left-0 z-30 shrink-0 px-2.5 flex items-center justify-between text-[9.5px] font-semibold text-[var(--skin-text)] border-r border-[var(--skin-border)] bg-[var(--skin-header-bg)]"
              >
                <span>Layer / Track</span>
                <span className="font-mono text-[var(--skin-muted)]">{activeStoryboard}</span>
              </div>
              <div
                style={{ width: `${trackWidthPx}px` }}
                onClick={handleRulerScrub}
                className="relative shrink-0 h-full cursor-pointer"
              >
                {timeTicks.map((sec) => (
                  <div
                    key={sec}
                    style={{ left: `${sec * pxPerSec}px` }}
                    className="absolute top-0 bottom-0 border-l border-[var(--skin-border)] pl-1 text-[9.5px] font-mono text-[var(--skin-muted)] leading-5 pointer-events-none"
                  >
                    {sec.toFixed(1)}s
                  </div>
                ))}
              </div>
            </div>

            {/* Element Animation + Keyframe Rows */}
            {template.elements.map((el) => {
              const anims = getElementStoryboardAnimations(template, el, activeStoryboard);
              const elKfs = (template.keyframes || [])
                .filter((k) => k.storyboard === activeStoryboard && k.elementId === el.id)
                .sort((a, b) => a.time - b.time);
              const elDraft = draftKeyframePoses?.[el.id];
              const hasDraft = Boolean(elDraft && elDraft.storyboard === activeStoryboard);
              const isSelected = el.id === selectedElementId;
              const showKfTrack = isSelected || elKfs.length > 0 || hasDraft;
              const customColor = el.timelineColor;

              const openColorMenu = (e: React.MouseEvent) => {
                e.preventDefault();
                e.stopPropagation();
                onSelectElement(el.id);
                setTrackColorMenu({
                  elementId: el.id,
                  x: e.clientX,
                  y: e.clientY,
                });
              };

              return (
                <div key={`tl-row-${el.id}`} className="border-b border-[var(--skin-border)]/70">
                  {/* Primary Animation Slot Track */}
                  <div
                    data-testid={`timeline-track-row-${el.id}`}
                    onClick={() => onSelectElement(el.id)}
                    onContextMenu={openColorMenu}
                    className={`flex h-6 items-stretch ${
                      isSelected ? "bg-[var(--skin-header-bg)]" : "hover:bg-[var(--skin-subpanel-bg)]/70"
                    }`}
                  >
                    <div
                      style={{ width: `${LEFT_COL_WIDTH}px` }}
                      className="sticky left-0 z-10 shrink-0 px-2.5 flex items-center justify-between gap-1.5 border-r border-[var(--skin-border)] [background:var(--skin-panel-bg)]"
                    >
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0 border border-[var(--skin-border)]"
                          style={{
                            backgroundColor: customColor || "var(--skin-muted)",
                          }}
                          title="Right-click row to set custom timeline color"
                        />
                        <span className="truncate text-[10px] font-medium text-[var(--skin-text)]">
                          {el.name}
                        </span>
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {elKfs.length > 0 && (
                          <span className="text-[9px] font-mono px-1 rounded bg-[var(--skin-subpanel-bg)] text-[var(--skin-text)] border border-[var(--skin-border)]">
                            {elKfs.length} KF
                          </span>
                        )}
                        <button
                          type="button"
                          title="Add / Edit Animation Slots"
                          aria-label={`Edit animation for ${el.name}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectElement(el.id);
                            onAddSlotAnimation(el.id);
                          }}
                          className="rounded p-0.5 text-[var(--skin-muted)] hover:bg-[var(--skin-header-bg)] hover:text-[var(--skin-text)]"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    <div
                      style={{ width: `${trackWidthPx}px` }}
                      onClick={handleRulerScrub}
                      className="relative shrink-0 h-full cursor-pointer"
                    >
                      {anims.map((anim) => {
                        const leftPx = Math.max(0, anim.delay * pxPerSec);
                        const widthPx = Math.max(24, anim.duration * pxPerSec);
                        return (
                          <div
                            key={anim.id}
                            data-testid={`timeline-bar-${el.id}-s${anim.slot}`}
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              onSelectElement(el.id);
                              onOpenAnimPopupForElement(el.id);
                            }}
                            onContextMenu={openColorMenu}
                            onPointerDown={(e) => {
                              if (e.button === 2) return;
                              e.stopPropagation();
                              onSelectElement(el.id);
                              setBarDrag({
                                mode: "move",
                                elementId: el.id,
                                anim,
                                startClientX: e.clientX,
                                origDelay: anim.delay,
                                origDuration: anim.duration,
                              });
                            }}
                            title={`${el.name} · Slot ${anim.slot}: ${anim.transition} (Delay ${anim.delay.toFixed(2)}s, Dur ${anim.duration.toFixed(2)}s) — drag to move, right-click for track color`}
                            style={{
                              left: `${leftPx}px`,
                              width: `${widthPx}px`,
                              ...(customColor
                                ? {
                                    backgroundColor: `${customColor}cc`,
                                    borderColor: customColor,
                                    color: "#ffffff",
                                  }
                                : {}),
                            }}
                            className={`absolute top-0.5 bottom-0.5 rounded-sm border flex items-center justify-between px-1 text-[9.5px] font-mono cursor-grab ${
                              customColor ? "text-white" : STORYBOARD_BAR_STYLE[activeStoryboard]
                            }`}
                          >
                            <span
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                onSelectElement(el.id);
                                setBarDrag({
                                  mode: "resize-left",
                                  elementId: el.id,
                                  anim,
                                  startClientX: e.clientX,
                                  origDelay: anim.delay,
                                  origDuration: anim.duration,
                                });
                              }}
                              className="h-full w-1.5 -ml-1 cursor-ew-resize rounded-l bg-white/25 hover:bg-white/60 shrink-0"
                            />
                            <span className="truncate px-1">
                              S{anim.slot}·{anim.transition}
                            </span>
                            <span
                              onPointerDown={(e) => {
                                e.stopPropagation();
                                onSelectElement(el.id);
                                setBarDrag({
                                  mode: "resize-right",
                                  elementId: el.id,
                                  anim,
                                  startClientX: e.clientX,
                                  origDelay: anim.delay,
                                  origDuration: anim.duration,
                                });
                              }}
                              className="h-full w-1.5 -mr-1 cursor-ew-resize rounded-r bg-white/25 hover:bg-white/60 shrink-0"
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Keyframe Diamond Sub-Track */}
                  {showKfTrack && (
                    <div className="flex h-5 items-stretch bg-[var(--skin-subpanel-bg)] border-t border-[var(--skin-border)]/50">
                      <div
                        style={{ width: `${LEFT_COL_WIDTH}px` }}
                        className="sticky left-0 z-10 shrink-0 pl-5 pr-2.5 flex items-center justify-between gap-1 border-r border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)]"
                      >
                        <button
                          type="button"
                          onClick={() => onSelectElement(el.id)}
                          className="flex items-center gap-1 text-[9.5px] text-[var(--skin-muted)] hover:text-[var(--skin-text)] truncate"
                        >
                          <Diamond className="w-2.5 h-2.5 fill-current shrink-0" />
                          <span className="truncate">Keyframes</span>
                        </button>
                        <span className="text-[9px] font-mono text-[var(--skin-muted)]">
                          {elKfs.length} KF
                        </span>
                      </div>

                      <div
                        style={{ width: `${trackWidthPx}px` }}
                        onClick={handleRulerScrub}
                        className="relative shrink-0 cursor-pointer"
                      >
                        {elKfs.length >= 2 && (
                          <div
                            className="absolute top-1/2 -translate-y-1/2 h-0.5 rounded-full bg-zinc-500/50 border border-zinc-400/50 pointer-events-none"
                            style={{
                              left: `${elKfs[0].time * pxPerSec}px`,
                              width: `${Math.max(4, (elKfs[elKfs.length - 1].time - elKfs[0].time) * pxPerSec)}px`,
                            }}
                          />
                        )}

                        {elKfs.map((kf, kfIdx) => {
                          const isAtPlayhead = Math.abs(kf.time - playheadSec) <= 0.045;
                          return (
                            <div
                              key={kf.id}
                              style={{ left: `${Math.max(8, kf.time * pxPerSec)}px` }}
                              className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 group/kf flex items-center z-10"
                            >
                              <button
                                type="button"
                                data-testid={`kf-diamond-${el.id}-${kfIdx}`}
                                aria-label={`Keyframe ${kfIdx + 1} for ${el.name} at ${kf.time.toFixed(2)}s`}
                                title={`${el.name} Keyframe @ ${kf.time.toFixed(2)}s (X:${kf.x.toFixed(1)}%, Y:${kf.y.toFixed(1)}%, Rot:${kf.rotation}°, Op:${kf.opacity}) — click to jump, drag to move`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectElement(el.id);
                                  onTimeChange(kf.time);
                                }}
                                onPointerDown={(e) => {
                                  e.stopPropagation();
                                  onSelectElement(el.id);
                                  setKfDrag({
                                    keyframe: kf,
                                    startClientX: e.clientX,
                                    origTime: kf.time,
                                    moved: false,
                                  });
                                }}
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  onDeleteKeyframe(kf.id);
                                }}
                                className={`p-0.5 rounded transition-transform hover:scale-125 ${
                                  isAtPlayhead
                                    ? "text-amber-300 ring-1 ring-amber-400/70 bg-amber-500/20"
                                    : "text-amber-300/80"
                                }`}
                              >
                                <Diamond className="w-2.5 h-2.5 fill-current" />
                              </button>
                              <button
                                type="button"
                                aria-label={`Delete keyframe ${kfIdx + 1} on ${el.name}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onDeleteKeyframe(kf.id);
                                }}
                                className="hidden group-hover/kf:flex ml-0.5 p-0.5 rounded bg-zinc-700 text-zinc-100 hover:bg-zinc-500"
                              >
                                <X className="w-2 h-2" />
                              </button>
                            </div>
                          );
                        })}

                        {hasDraft &&
                          elDraft &&
                          !findKeyframeNearTime(elKfs, activeStoryboard, el.id, elDraft.time) && (
                            <div
                              style={{ left: `${Math.max(8, elDraft.time * pxPerSec)}px` }}
                              title="Pose changed on canvas — click Record KF to save keyframe"
                              className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 text-zinc-200 pointer-events-none animate-pulse"
                            >
                              <Diamond className="w-2.5 h-2.5" />
                            </div>
                          )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {/* Full-Height Scrubbing Playhead */}
            {currentTimeSec !== null && (
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-sky-400/90 pointer-events-none z-20"
                style={{ left: `${LEFT_COL_WIDTH + playheadSec * pxPerSec}px` }}
              >
                <div className="w-2.5 h-2 -ml-[4px] bg-sky-400 rounded-b-sm" />
              </div>
            )}
          </div>
        </div>
      )}

      {/* Floating Window Edge & Corner Resize Handles */}
      {isFloating && !collapsed && (
        <>
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize Floating Timeline Top Edge"
            onPointerDown={(e) => startFloatingResizeEdge("n", e)}
            className="absolute -top-1 left-2 right-2 h-2 cursor-ns-resize hover:bg-zinc-500/40 z-30"
          />
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize Floating Timeline Bottom Edge"
            onPointerDown={(e) => startFloatingResizeEdge("s", e)}
            className="absolute -bottom-1 left-2 right-2 h-2 cursor-ns-resize hover:bg-zinc-500/40 z-30"
          />
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize Floating Timeline Left Edge"
            onPointerDown={(e) => startFloatingResizeEdge("w", e)}
            className="absolute top-2 bottom-2 -left-1 w-2 cursor-ew-resize hover:bg-zinc-500/40 z-30"
          />
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize Floating Timeline Right Edge"
            onPointerDown={(e) => startFloatingResizeEdge("e", e)}
            className="absolute top-2 bottom-2 -right-1 w-2 cursor-ew-resize hover:bg-zinc-500/40 z-30"
          />
          <div
            aria-label="Resize Floating Timeline"
            title="Drag to resize timeline popup"
            onPointerDown={(e) => startFloatingResizeEdge("se", e)}
            className="absolute bottom-0 right-0 w-4 h-4 cursor-nwse-resize z-30 flex items-end justify-end p-0.5 text-zinc-400"
          >
            <svg viewBox="0 0 12 12" className="w-3 h-3">
              <path d="M11 3L3 11M11 7L7 11" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </div>
        </>
      )}

      {/* Right-Click Track Custom Color Context Menu */}
      {trackColorMenu && onChangeElementTimelineColor && (
        <div
          data-testid="timeline-color-menu"
          onClick={(e) => e.stopPropagation()}
          style={{
            left: `${Math.min(
              typeof window !== "undefined" ? window.innerWidth - 210 : trackColorMenu.x,
              trackColorMenu.x
            )}px`,
            top: `${Math.min(
              typeof window !== "undefined" ? window.innerHeight - 140 : trackColorMenu.y,
              trackColorMenu.y
            )}px`,
          }}
          className="fixed z-50 w-48 rounded-md border border-[var(--skin-border)] [background:var(--skin-panel-bg)] p-2 shadow-2xl text-[10px] text-[var(--skin-text)]"
        >
          <div className="mb-1.5 font-semibold">Custom Track Color</div>
          <div className="grid grid-cols-5 gap-1.5 mb-2">
            {TIMELINE_CUSTOM_SWATCHES.map((hex) => (
              <button
                key={hex}
                type="button"
                aria-label={`Set timeline color ${hex}`}
                onClick={() => {
                  onChangeElementTimelineColor(trackColorMenu.elementId, hex);
                  setTrackColorMenu(null);
                }}
                className="h-5 w-full rounded border border-white/25 hover:scale-105 transition-transform"
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
          <div className="flex items-center justify-between gap-1.5 border-t border-[var(--skin-border)] pt-1.5">
            <label className="inline-flex items-center gap-1 cursor-pointer">
              <input
                type="color"
                aria-label="Custom timeline track color picker"
                defaultValue={
                  template.elements.find((e) => e.id === trackColorMenu.elementId)
                    ?.timelineColor || "#0ea5e9"
                }
                onChange={(e) =>
                  onChangeElementTimelineColor(trackColorMenu.elementId, e.target.value)
                }
                className="h-5 w-6 cursor-pointer rounded border border-[var(--skin-border)] bg-transparent p-0"
              />
              <span className="text-[9.5px] text-[var(--skin-muted)]">Picker</span>
            </label>
            <button
              type="button"
              onClick={() => {
                onChangeElementTimelineColor(trackColorMenu.elementId, undefined);
                setTrackColorMenu(null);
              }}
              className="rounded border border-[var(--skin-border)] px-1.5 py-0.5 text-[9.5px] hover:bg-[var(--skin-subpanel-bg)]"
            >
              Reset
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
