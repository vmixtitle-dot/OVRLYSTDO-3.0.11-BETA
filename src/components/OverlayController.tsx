import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crosshair,
  ExternalLink,
  GripHorizontal,
  GripVertical,
  Layers,
  LayoutGrid,
  Monitor,
  Palette,
  Play,
  PowerOff,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  Type,
  X,
} from "lucide-react";
import type {
  AppLang,
  BroadcastState,
  OcrFieldKey,
  OverlayControllerState,
  OverlayTemplate,
  RoiBox,
} from "../types";
import { I18N } from "../lib/i18n";
import {
  buildBindingContext,
  extractTemplateEditableFields,
  removeTemplateIdFromDock,
  resolvePrimaryTickerElement,
  resolveTargetRoiIdForTitleField,
  type TemplateEditableField,
} from "../lib/overlayEngine";
import {
  normalizeNetworkPort,
  resolveNetworkHost,
  type NetworkHostMode,
} from "../lib/outputFormatter";
import { clampSidebarWidthPx } from "../lib/panelLayout";
import {
  DEFAULT_CONTROLLER_GRID_LAYOUT,
  getPanelAtZone,
  getZoneOrientation,
  moveOrSwapPanelInGrid,
  normalizeControllerGridLayout,
  resolveMonitorsRowTemplate,
  type ControllerGridLayout,
  type ControllerGridZone,
  type ControllerPanelId,
  type ControllerZoneOrientation,
} from "../lib/controllerGrid";
import { OverlayStagePreview } from "./OverlayElementView";

interface OverlayControllerProps {
  lang: AppLang;
  broadcastState: BroadcastState;
  templates: OverlayTemplate[];
  controller: OverlayControllerState;
  rois?: RoiBox[];
  customRoiNames?: Partial<Record<OcrFieldKey, string>>;
  networkRunning: boolean;
  networkPort: number;
  networkLanIps: string[];
  networkAllowLan?: boolean;
  networkHostMode?: NetworkHostMode;
  onChangeController: (next: OverlayControllerState) => void;
  onSyncOcrNow: () => void;
  onJumpToOcrRoi?: (roiId: OcrFieldKey | null, field: TemplateEditableField) => void;
  onOpenInDesigner: (templateId: string) => void;
  onOpenTickerEditor?: (templateId: string, elementId?: string | null) => void;
  onOpenTemplateGallery?: () => void;
}

type InputFilterCategory =
  | "all"
  | "live"
  | "scoreboard"
  | "scorebug"
  | "lower-third"
  | "timing";

const GRID_LAYOUT_STORAGE_KEY = "keyscore_controller_grid_layout_v1";
const SPLIT_STORAGE_KEY = "keyscore_controller_split_pct";
const LEFT_SIDEBAR_STORAGE_KEY = "keyscore_controller_left_col_px";
const RIGHT_SIDEBAR_STORAGE_KEY = "keyscore_controller_right_col_px";
const MONITOR_SIDE_STORAGE_KEY = "keyscore_controller_monitor_side_px";
const BAR_HEIGHT_STORAGE_KEY = "keyscore_controller_bar_h_px";

const DEFAULT_SPLIT_PCT = 48;
const MIN_SPLIT_PCT = 24;
const MAX_SPLIT_PCT = 76;
const DEFAULT_SIDE_PX = 256;
const DEFAULT_MONITOR_SIDE_PX = 252;
const DEFAULT_BAR_H_PX = 164;

const PANEL_LABELS: Record<ControllerPanelId, { en: string; id: string }> = {
  "ocr-sync": { en: "OCR Live Sync", id: "Sinkron OCR" },
  "title-editor": { en: "Title Editor", id: "Editor Teks" },
  "preview-monitor": { en: "Preview Monitor", id: "Monitor Preview" },
  "overlay-deck": { en: "Overlay 1-8 Deck", id: "Tombol Overlay" },
  "program-monitor": { en: "Program Monitor", id: "Monitor Program" },
  dock: { en: "Template Dock", id: "Dock Template" },
};

function clampSplitPct(pct: number): number {
  return Math.min(MAX_SPLIT_PCT, Math.max(MIN_SPLIT_PCT, pct));
}

function TickerShortcutIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" className={className}>
      <rect x="2" y="6" width="20" height="12" rx="1.5" />
      <path d="M5 12h7" strokeLinecap="round" />
      <path d="M14.5 9.5L17 12l-2.5 2.5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M18 9.5L20 12l-2 2.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function OverlayController({
  lang,
  broadcastState,
  templates,
  controller,
  rois = [],
  customRoiNames = {},
  networkRunning,
  networkPort,
  networkLanIps,
  networkAllowLan = true,
  networkHostMode = "auto-dhcp",
  onChangeController,
  onSyncOcrNow,
  onJumpToOcrRoi,
  onOpenInDesigner,
  onOpenTickerEditor,
  onOpenTemplateGallery,
}: OverlayControllerProps) {
  const t = I18N[lang];
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState<InputFilterCategory>("all");
  const [assignTargetSlot, setAssignTargetSlot] = useState<number>(1);
  const [syncFlash, setSyncFlash] = useState(false);
  const [previewReplayNonce, setPreviewReplayNonce] = useState(0);
  const [titleEditorSource, setTitleEditorSource] = useState<"preview" | "program">(
    "preview"
  );
  const [webOutModalOpen, setWebOutModalOpen] = useState(false);

  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth >= 1024 : true
  );

  const [gridLayout, setGridLayout] = useState<ControllerGridLayout>(() => {
    if (typeof window === "undefined") {
      return normalizeControllerGridLayout(null, controller.titleEditorDockZone);
    }
    try {
      const raw = window.localStorage.getItem(GRID_LAYOUT_STORAGE_KEY);
      if (raw) {
        return normalizeControllerGridLayout(JSON.parse(raw), controller.titleEditorDockZone);
      }
    } catch {
      // ignore invalid saved layout
    }
    return normalizeControllerGridLayout(null, controller.titleEditorDockZone);
  });

  const [draggingPanelId, setDraggingPanelId] = useState<ControllerPanelId | null>(null);
  const [hoverDropZone, setHoverDropZone] = useState<ControllerGridZone | null>(null);

  const [monitorSplitPct, setMonitorSplitPct] = useState<number>(() => {
    if (typeof window === "undefined") return DEFAULT_SPLIT_PCT;
    const saved = Number(window.localStorage.getItem(SPLIT_STORAGE_KEY));
    return Number.isFinite(saved) && saved > 0
      ? clampSplitPct(saved)
      : DEFAULT_SPLIT_PCT;
  });
  const [leftColWidthPx, setLeftColWidthPx] = useState<number>(() => {
    if (typeof window === "undefined") return DEFAULT_SIDE_PX;
    const saved = Number(window.localStorage.getItem(LEFT_SIDEBAR_STORAGE_KEY));
    return Number.isFinite(saved) && saved > 0
      ? clampSidebarWidthPx(saved, 210, 440)
      : DEFAULT_SIDE_PX;
  });
  const [rightColWidthPx, setRightColWidthPx] = useState<number>(() => {
    if (typeof window === "undefined") return DEFAULT_SIDE_PX;
    const saved = Number(window.localStorage.getItem(RIGHT_SIDEBAR_STORAGE_KEY));
    return Number.isFinite(saved) && saved > 0
      ? clampSidebarWidthPx(saved, 210, 440)
      : DEFAULT_SIDE_PX;
  });
  const [monitorSideWidthPx, setMonitorSideWidthPx] = useState<number>(() => {
    if (typeof window === "undefined") return DEFAULT_MONITOR_SIDE_PX;
    const saved = Number(window.localStorage.getItem(MONITOR_SIDE_STORAGE_KEY));
    return Number.isFinite(saved) && saved > 0
      ? clampSidebarWidthPx(saved, 180, 420)
      : DEFAULT_MONITOR_SIDE_PX;
  });
  const [barHeightPx, setBarHeightPx] = useState<number>(() => {
    if (typeof window === "undefined") return DEFAULT_BAR_H_PX;
    const saved = Number(window.localStorage.getItem(BAR_HEIGHT_STORAGE_KEY));
    return Number.isFinite(saved) && saved > 0
      ? clampSidebarWidthPx(saved, 110, 320)
      : DEFAULT_BAR_H_PX;
  });

  const [resizingTarget, setResizingTarget] = useState<
    "split" | "left-full" | "right-full" | "top-bar" | "bottom-bar" | null
  >(null);

  const layoutContainerRef = useRef<HTMLDivElement>(null);
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const mountTimeRef = useRef<number>(Date.now());
  const broadcastChannelRef = useRef<BroadcastChannel | null>(null);
  const dockCollapsed = Boolean(controller.dockCollapsed);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(GRID_LAYOUT_STORAGE_KEY, JSON.stringify(gridLayout));
  }, [gridLayout]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(
      SPLIT_STORAGE_KEY,
      String(Math.round(monitorSplitPct * 10) / 10)
    );
  }, [monitorSplitPct]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(LEFT_SIDEBAR_STORAGE_KEY, String(leftColWidthPx));
  }, [leftColWidthPx]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(RIGHT_SIDEBAR_STORAGE_KEY, String(rightColWidthPx));
  }, [rightColWidthPx]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(MONITOR_SIDE_STORAGE_KEY, String(monitorSideWidthPx));
  }, [monitorSideWidthPx]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(BAR_HEIGHT_STORAGE_KEY, String(barHeightPx));
  }, [barHeightPx]);

  useEffect(() => {
    if (!resizingTarget) return;

    const handlePointerMove = (e: PointerEvent) => {
      if (resizingTarget === "split") {
        const box = splitContainerRef.current?.getBoundingClientRect();
        if (!box || box.height <= 0) return;
        const pct = ((e.clientY - box.top) / box.height) * 100;
        setMonitorSplitPct(clampSplitPct(pct));
        return;
      }

      const rootBox = layoutContainerRef.current?.getBoundingClientRect();
      if (!rootBox || rootBox.width <= 0 || rootBox.height <= 0) return;

      if (resizingTarget === "left-full") {
        const maxAllow = Math.min(440, Math.max(240, rootBox.width - 420));
        setLeftColWidthPx(clampSidebarWidthPx(e.clientX - rootBox.left, 200, maxAllow));
      } else if (resizingTarget === "right-full") {
        const maxAllow = Math.min(440, Math.max(240, rootBox.width - 420));
        setRightColWidthPx(clampSidebarWidthPx(rootBox.right - e.clientX, 200, maxAllow));
      } else if (resizingTarget === "top-bar") {
        setBarHeightPx(clampSidebarWidthPx(e.clientY - rootBox.top, 110, 320));
      } else if (resizingTarget === "bottom-bar") {
        setBarHeightPx(clampSidebarWidthPx(rootBox.bottom - e.clientY, 110, 320));
      }
    };

    const handlePointerUp = () => setResizingTarget(null);
    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
      window.removeEventListener("pointercancel", handlePointerUp);
    };
  }, [resizingTarget]);

  const activePort = normalizeNetworkPort(networkPort, 1024);
  const activeHost = resolveNetworkHost({
    hostMode: networkHostMode,
    allowLan: networkAllowLan,
    lanIps: networkLanIps,
  });
  const rawSessionId = controller.sessionId || broadcastState.sessionId || "live";
  const sessionSlug = encodeURIComponent(rawSessionId);
  const openWebOutHref = `/overlay-out?session=${sessionSlug}`;
  const lanWebOutUrl = `http://${activeHost}:${activePort}/overlay-out?session=${sessionSlug}`;
  const webOutUrl =
    typeof window !== "undefined" && window.location?.origin
      ? `${window.location.origin}/overlay-out?session=${sessionSlug}`
      : lanWebOutUrl;

  // Persistent BroadcastChannel for real-time controller/template/score updates to Web Out
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    try {
      const bc = new BroadcastChannel("keyscore_overlay_out");
      broadcastChannelRef.current = bc;
      return () => {
        if (broadcastChannelRef.current === bc) {
          broadcastChannelRef.current = null;
        }
        bc.close();
      };
    } catch {
      // ignore BroadcastChannel failures
    }
  }, []);

  useEffect(() => {
    const bc = broadcastChannelRef.current;
    if (!bc) return;
    try {
      bc.postMessage({
        sessionId: rawSessionId,
        templates,
        controller,
        state: broadcastState,
      });
    } catch {
      // ignore BroadcastChannel failures
    }
  }, [rawSessionId, templates, controller, broadcastState]);

  const tplById = useMemo(() => {
    const map = new Map<string, OverlayTemplate>();
    for (const tpl of templates) map.set(tpl.id, tpl);
    return map;
  }, [templates]);

  const dockTemplates = useMemo(() => {
    const ids = new Set<string>(controller.dockTemplateIds || []);
    for (const s of controller.slots) {
      if (s.isLive && s.templateId) ids.add(s.templateId);
    }
    const ordered: OverlayTemplate[] = [];
    for (const id of ids) {
      const tpl = tplById.get(id);
      if (tpl) ordered.push(tpl);
    }
    return ordered;
  }, [controller.dockTemplateIds, controller.slots, tplById]);

  const previewTemplate =
    (controller.previewTemplateId && tplById.get(controller.previewTemplateId)) || null;

  const previewInputNumber = previewTemplate
    ? dockTemplates.findIndex((item) => item.id === previewTemplate.id) + 1
    : 0;

  const liveTemplateIds = useMemo(() => {
    const set = new Set<string>();
    for (const slot of controller.slots) {
      if (slot.isLive && slot.templateId) set.add(slot.templateId);
    }
    return set;
  }, [controller.slots]);

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dockTemplates.filter((item) => {
      const cat = item.category.toLowerCase();
      if (activeCategory === "live" && !liveTemplateIds.has(item.id)) return false;
      if (
        activeCategory === "scoreboard" &&
        cat !== "scoreboard" &&
        cat !== "sport package"
      ) {
        return false;
      }
      if (
        activeCategory === "scorebug" &&
        cat !== "scorebug" &&
        cat !== "news package"
      ) {
        return false;
      }
      if (
        activeCategory === "lower-third" &&
        cat !== "lower-third" &&
        cat !== "lower third"
      ) {
        return false;
      }
      if (
        activeCategory === "timing" &&
        cat !== "timing" &&
        cat !== "ticker" &&
        cat !== "timing & chrono" &&
        cat !== "fullscreen & ticker"
      ) {
        return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.sport.toLowerCase().includes(q) ||
        cat.includes(q)
      );
    });
  }, [dockTemplates, searchQuery, activeCategory, liveTemplateIds]);

  const assignedSlots = useMemo(
    () => controller.slots.filter((s) => s.templateId && tplById.has(s.templateId)),
    [controller.slots, tplById]
  );
  const activeLiveCount = assignedSlots.filter((s) => s.isLive).length;
  const primaryLiveSlot = assignedSlots.find((s) => s.isLive) || null;
  const primaryLiveTemplate =
    primaryLiveSlot && primaryLiveSlot.templateId
      ? tplById.get(primaryLiveSlot.templateId) || null
      : null;

  const previewLiveSlot = useMemo(() => {
    if (!previewTemplate) return null;
    const targetSlot = controller.slots.find((s) => s.slotIndex === assignTargetSlot);
    if (targetSlot?.templateId === previewTemplate.id && targetSlot.isLive) {
      return targetSlot;
    }
    return (
      controller.slots.find((s) => s.templateId === previewTemplate.id && s.isLive) ||
      null
    );
  }, [controller.slots, previewTemplate, assignTargetSlot]);

  const isPreviewLive = Boolean(previewLiveSlot);

  const liveContext = useMemo(
    () => buildBindingContext(broadcastState, controller.manualOverrides),
    [broadcastState, controller.manualOverrides]
  );

  const titleTargetTemplate =
    titleEditorSource === "program"
      ? primaryLiveTemplate || previewTemplate
      : previewTemplate || primaryLiveTemplate;

  const previewTickerEl = useMemo(
    () => resolvePrimaryTickerElement(previewTemplate),
    [previewTemplate]
  );

  const titleTargetTickerEl = useMemo(
    () => resolvePrimaryTickerElement(titleTargetTemplate),
    [titleTargetTemplate]
  );

  const editableTitleFields = useMemo(
    () =>
      titleTargetTemplate
        ? extractTemplateEditableFields(
            titleTargetTemplate,
            broadcastState,
            controller.manualOverrides
          )
        : [],
    [titleTargetTemplate, broadcastState, controller.manualOverrides]
  );

  const handleTitleFieldChange = (elementId: string, nextValue: string) => {
    onChangeController({
      ...controller,
      manualOverrides: {
        ...(controller.manualOverrides || {}),
        [`el:${elementId}`]: nextValue,
      },
      updatedAt: Date.now(),
    });
  };

  const handleResetTitleFields = () => {
    if (!titleTargetTemplate) return;
    const nextOverrides = { ...(controller.manualOverrides || {}) };
    for (const el of titleTargetTemplate.elements) {
      delete nextOverrides[`el:${el.id}`];
    }
    onChangeController({
      ...controller,
      manualOverrides: nextOverrides,
      updatedAt: Date.now(),
    });
  };

  const handleCopyWebOut = async (urlToCopy: string) => {
    try {
      await navigator.clipboard.writeText(urlToCopy);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleSelectPreview = (templateId: string, phase: "in" | "out" = "in") => {
    setPreviewReplayNonce((n) => n + 1);
    onChangeController({
      ...controller,
      previewTemplateId: templateId,
      previewPhase: phase,
      updatedAt: Date.now(),
    });
  };

  const handleSelectSlotLive = (slotIndex: number) => {
    setAssignTargetSlot(slotIndex);
    const targetSlot = controller.slots.find((s) => s.slotIndex === slotIndex);
    if (!targetSlot) return;

    const now = Date.now();
    if (!targetSlot.templateId && previewTemplate) {
      setPreviewReplayNonce((n) => n + 1);
      onChangeController({
        ...controller,
        previewPhase: "in",
        slots: controller.slots.map((s) =>
          s.slotIndex === slotIndex
            ? {
                ...s,
                templateId: previewTemplate.id,
                label: previewTemplate.name,
                isLive: true,
                lastTriggeredAt: now,
              }
            : s
        ),
        updatedAt: now,
      });
      return;
    }

    if (!targetSlot.templateId) return;
    if (previewTemplate && targetSlot.templateId === previewTemplate.id) {
      setPreviewReplayNonce((n) => n + 1);
    }
    onChangeController({
      ...controller,
      ...(previewTemplate && targetSlot.templateId === previewTemplate.id
        ? { previewPhase: "in" }
        : {}),
      slots: controller.slots.map((s) =>
        s.slotIndex === slotIndex
          ? { ...s, isLive: true, lastTriggeredAt: now }
          : s
      ),
      updatedAt: now,
    });
  };

  const handleDeactivateSlot = (slotIndex: number) => {
    const targetSlot = controller.slots.find((s) => s.slotIndex === slotIndex);
    if (!targetSlot) return;
    const now = Date.now();
    const shouldClearTemplate = !targetSlot.isLive && Boolean(targetSlot.templateId);
    onChangeController({
      ...controller,
      ...(previewTemplate && targetSlot.templateId === previewTemplate.id
        ? { previewPhase: "out" }
        : {}),
      slots: controller.slots.map((s) =>
        s.slotIndex === slotIndex
          ? shouldClearTemplate
            ? {
                ...s,
                templateId: null,
                label: `Overlay ${slotIndex}`,
                isLive: false,
                lastTriggeredAt: now,
              }
            : { ...s, isLive: false, lastTriggeredAt: now }
          : s
      ),
      updatedAt: now,
    });
  };

  const handleSelectTemplateOnSlot = (templateId: string, slotIndex: number) => {
    setAssignTargetSlot(slotIndex);
    const tpl = tplById.get(templateId);
    if (!tpl) return;
    const now = Date.now();
    setPreviewReplayNonce((n) => n + 1);
    onChangeController({
      ...controller,
      previewTemplateId: templateId,
      previewPhase: "in",
      slots: controller.slots.map((s) =>
        s.slotIndex === slotIndex
          ? {
              ...s,
              templateId,
              label: tpl.name,
              isLive: true,
              lastTriggeredAt: now,
            }
          : s
      ),
      updatedAt: now,
    });
  };

  const handleSendTemplateToOverlay = (
    tpl: OverlayTemplate,
    forceSlotIndex?: number
  ) => {
    const existingSlot = controller.slots.find((s) => s.templateId === tpl.id);
    const targetIdx =
      forceSlotIndex ?? (existingSlot ? existingSlot.slotIndex : assignTargetSlot);
    const now = Date.now();
    setPreviewReplayNonce((n) => n + 1);
    onChangeController({
      ...controller,
      previewTemplateId: tpl.id,
      previewPhase: "in",
      slots: controller.slots.map((s) =>
        s.slotIndex === targetIdx
          ? {
              ...s,
              templateId: tpl.id,
              label: tpl.name,
              isLive: true,
              lastTriggeredAt: now,
            }
          : s
      ),
      updatedAt: now,
    });
  };

  const handleTogglePreviewOverlay = () => {
    if (!previewTemplate) return;
    if (isPreviewLive) {
      const now = Date.now();
      setPreviewReplayNonce((n) => n + 1);
      onChangeController({
        ...controller,
        previewTemplateId: previewTemplate.id,
        previewPhase: "out",
        slots: controller.slots.map((s) =>
          s.templateId === previewTemplate.id && s.isLive
            ? { ...s, isLive: false, lastTriggeredAt: now }
            : s
        ),
        updatedAt: now,
      });
      return;
    }
    handleSendTemplateToOverlay(previewTemplate);
  };

  const handleQuickDemoLive = () => {
    const fallbackTpl = previewTemplate || dockTemplates[0] || templates[0];
    if (!fallbackTpl) return;
    const now = Date.now();
    setPreviewReplayNonce((n) => n + 1);
    onChangeController({
      ...controller,
      previewTemplateId: fallbackTpl.id,
      previewPhase: "in",
      dockTemplateIds: Array.from(
        new Set([...(controller.dockTemplateIds || []), fallbackTpl.id])
      ),
      slots: controller.slots.map((s) =>
        s.slotIndex === assignTargetSlot
          ? {
              ...s,
              templateId: fallbackTpl.id,
              label: fallbackTpl.name,
              isLive: true,
              lastTriggeredAt: now,
            }
          : s
      ),
      updatedAt: now,
    });
  };

  const handleRestartLiveAnimations = () => {
    const now = Date.now();
    setPreviewReplayNonce((n) => n + 1);
    onChangeController({
      ...controller,
      previewPhase: "in",
      slots: controller.slots.map((s) =>
        s.isLive ? { ...s, lastTriggeredAt: now } : s
      ),
      updatedAt: now,
    });
  };

  const handleAllOut = () => {
    const now = Date.now();
    setPreviewReplayNonce((n) => n + 1);
    onChangeController({
      ...controller,
      previewPhase: "out",
      slots: controller.slots.map((s) =>
        s.isLive ? { ...s, isLive: false, lastTriggeredAt: now } : s
      ),
      updatedAt: now,
    });
  };

  const triggerSyncNow = () => {
    onSyncOcrNow();
    setSyncFlash(true);
    setTimeout(() => setSyncFlash(false), 1400);
  };

  const handleDropToGridZone = (zone: ControllerGridZone) => {
    if (!draggingPanelId) return;
    const nextLayout = moveOrSwapPanelInGrid(gridLayout, draggingPanelId, zone);
    setGridLayout(nextLayout);
    if (
      draggingPanelId === "title-editor" &&
      (zone === "top-bar" ||
        zone === "bottom-bar" ||
        zone === "left-full" ||
        zone === "right-full" ||
        zone === "monitors-left" ||
        zone === "monitors-right")
    ) {
      onChangeController({
        ...controller,
        titleEditorDockZone: zone,
        updatedAt: Date.now(),
      });
    }
    setDraggingPanelId(null);
    setHoverDropZone(null);
  };

  const handleResetGrid = () => {
    setGridLayout(DEFAULT_CONTROLLER_GRID_LAYOUT);
    setMonitorSplitPct(DEFAULT_SPLIT_PCT);
    setLeftColWidthPx(DEFAULT_SIDE_PX);
    setRightColWidthPx(DEFAULT_SIDE_PX);
    setMonitorSideWidthPx(DEFAULT_MONITOR_SIDE_PX);
    setBarHeightPx(DEFAULT_BAR_H_PX);
    onChangeController({
      ...controller,
      titleEditorDockZone: "monitors-right",
      dockCollapsed: false,
      updatedAt: Date.now(),
    });
  };

  const toggleDockCollapsed = () => {
    onChangeController({
      ...controller,
      dockCollapsed: !dockCollapsed,
      updatedAt: Date.now(),
    });
  };

  const startPanelDrag = (
    e: React.DragEvent<HTMLElement>,
    panelId: ControllerPanelId
  ) => {
    e.stopPropagation();
    e.dataTransfer.effectAllowed = "move";
    try {
      e.dataTransfer.setData("text/plain", panelId);
    } catch {
      // ignore synthetic drag events
    }
    setDraggingPanelId(panelId);
  };

  const endPanelDrag = () => {
    setDraggingPanelId(null);
    setHoverDropZone(null);
  };

  const bindDirectPanelDrop = (zone: ControllerGridZone) => ({
    onDragOver: (e: React.DragEvent<HTMLElement>) => {
      if (!draggingPanelId) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      setHoverDropZone(zone);
    },
    onDrop: (e: React.DragEvent<HTMLElement>) => {
      if (!draggingPanelId) return;
      e.preventDefault();
      e.stopPropagation();
      handleDropToGridZone(zone);
    },
  });

  // ------------------------------------------------------------------
  // Unified Gridded Panel Renderers (Horizontal / Full-Vertical / Monitor / Dock)
  // ------------------------------------------------------------------

  const panelFrameStyle: React.CSSProperties = {
    background: "var(--skin-panel-bg)",
    boxShadow: "var(--skin-panel-shadow)",
  };

  const checkerboardBg =
    "linear-gradient(45deg, rgba(128,128,128,0.12) 25%, transparent 25%), linear-gradient(-45deg, rgba(128,128,128,0.12) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(128,128,128,0.12) 75%), linear-gradient(-45deg, transparent 75%, rgba(128,128,128,0.12) 75%)";

  const renderOcrSyncPanel = (
    zone: ControllerGridZone,
    orientation: ControllerZoneOrientation
  ) => {
    const isHorizontal = orientation === "horizontal";
    return (
      <aside
        data-testid="controller-slots-sidebar"
        data-panel-id="ocr-sync"
        data-grid-zone={zone}
        data-orientation={orientation}
        style={panelFrameStyle}
        {...bindDirectPanelDrop(zone)}
        className={`flex flex-col min-h-0 min-w-0 h-full rounded border border-[var(--skin-border)] overflow-hidden transition-opacity ${
          draggingPanelId === "ocr-sync" ? "opacity-55" : ""
        }`}
      >
        <div
          draggable
          data-testid="panel-drag-handle-ocr-sync"
          aria-label="Drag handle for OCR Live Sync panel"
          title={
            lang === "id"
              ? "Tarik ke petak mana saja (atas/bawah menyamping, kiri/kanan penuh, atau samping monitor)"
              : "Drag to any grid petak zone"
          }
          onDragStart={(e) => startPanelDrag(e, "ocr-sync")}
          onDragEnd={endPanelDrag}
          className="flex h-6 shrink-0 items-center justify-between border-b border-[var(--skin-border)] bg-[var(--skin-header-bg)] px-2 text-[10px] font-medium text-[var(--skin-text)] cursor-grab active:cursor-grabbing"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <GripVertical className="h-3 w-3 text-[var(--skin-muted)] shrink-0" />
            <SlidersHorizontal className="h-3 w-3 text-[var(--skin-accent)] shrink-0" />
            <span className="truncate font-semibold">OCR Live Sync</span>
          </div>
          <span className="font-mono text-[9.5px] text-[var(--skin-muted)] tabular-nums shrink-0">
            {activeLiveCount}/8 LIVE
          </span>
        </div>

        <div className="flex flex-1 min-h-0 flex-col gap-2 overflow-y-auto p-2">
          <div className="flex flex-wrap items-center justify-between gap-1.5 shrink-0">
            <label className="inline-flex cursor-pointer items-center gap-1 text-[9.5px] font-medium text-[var(--skin-text)]">
              <input
                type="checkbox"
                data-testid="controller-auto-sync-checkbox"
                checked={controller.autoSyncOcr}
                onChange={(e) =>
                  onChangeController({
                    ...controller,
                    autoSyncOcr: e.target.checked,
                    updatedAt: Date.now(),
                  })
                }
                className="accent-[var(--skin-accent)]"
              />
              <span>{t.ctrlAutoSyncLabel}</span>
            </label>

            <button
              type="button"
              data-testid="controller-sync-now-btn"
              onClick={triggerSyncNow}
              className="inline-flex items-center gap-1 rounded border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] px-1.5 py-0.5 text-[9.5px] font-medium text-[var(--skin-text)] hover:bg-[var(--skin-accent)] hover:text-[var(--skin-accent-contrast)] transition-colors"
            >
              <RefreshCw className={`h-2.5 w-2.5 ${syncFlash ? "animate-spin" : ""}`} />
              <span>{syncFlash ? "Synced!" : "Sync OCR"}</span>
            </button>
          </div>

          <div
            className={`grid gap-1.5 ${
              isHorizontal
                ? "grid-cols-2 sm:grid-cols-4 lg:grid-cols-7"
                : "grid-cols-1"
            }`}
          >
            {(
              [
                { key: "homeName", label: "Home Team" },
                { key: "awayName", label: "Away Team" },
                { key: "homeScore", label: "Home Score" },
                { key: "awayScore", label: "Away Score" },
                { key: "clock", label: "Game Clock" },
                { key: "period", label: "Period" },
                { key: "shotClock", label: "Shot Clock" },
              ] as const
            ).map((field) => {
              const overrideVal = controller.manualOverrides[field.key] || "";
              return (
                <div
                  key={field.key}
                  className={`flex ${
                    isHorizontal ? "flex-col gap-0.5" : "items-center gap-1.5"
                  } rounded border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] px-1.5 py-1`}
                >
                  <span
                    className={`${
                      isHorizontal ? "truncate" : "w-16 shrink-0"
                    } text-[9px] font-medium text-[var(--skin-muted)]`}
                  >
                    {field.label}
                  </span>
                  <input
                    type="text"
                    aria-label={field.label}
                    value={overrideVal}
                    placeholder={broadcastState[field.key] || "—"}
                    onChange={(e) =>
                      onChangeController({
                        ...controller,
                        manualOverrides: {
                          ...controller.manualOverrides,
                          [field.key]: e.target.value,
                        },
                        updatedAt: Date.now(),
                      })
                    }
                    className="min-w-0 w-full flex-1 rounded border border-[var(--skin-border)] bg-[var(--skin-bg)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--skin-text)] placeholder:text-[var(--skin-muted)]/60 focus:outline-none focus:border-[var(--skin-accent)]"
                  />
                </div>
              );
            })}
          </div>
        </div>
      </aside>
    );
  };

  const renderTitleEditorPanel = (
    zone: ControllerGridZone,
    orientation: ControllerZoneOrientation
  ) => {
    const isHorizontal = orientation === "horizontal" || orientation === "dock";
    return (
      <aside
        data-testid="controller-title-editor"
        data-panel-id="title-editor"
        data-grid-zone={zone}
        data-orientation={orientation}
        style={panelFrameStyle}
        {...bindDirectPanelDrop(zone)}
        className={`flex flex-col min-h-0 min-w-0 h-full rounded border border-[var(--skin-border)] overflow-hidden transition-opacity ${
          draggingPanelId === "title-editor" ? "opacity-55" : ""
        }`}
      >
        <div
          draggable
          data-testid="panel-drag-handle-title-editor"
          aria-label="Drag Title Editor onto workspace grid zones"
          title={
            lang === "id"
              ? "Tarik untuk memindahkan Title Editor ke petak mana saja"
              : "Drag Title Editor to any grid petak zone"
          }
          onDragStart={(e) => startPanelDrag(e, "title-editor")}
          onDragEnd={endPanelDrag}
          className="flex h-6 shrink-0 items-center justify-between gap-1 border-b border-[var(--skin-border)] bg-[var(--skin-header-bg)] px-1.5 text-[9.5px] font-medium text-[var(--skin-text)] cursor-grab active:cursor-grabbing"
        >
          <div className="flex items-center gap-1 min-w-0">
            <GripVertical className="h-3 w-3 text-[var(--skin-muted)] shrink-0" />
            <Type className="h-3 w-3 text-[var(--skin-accent)] shrink-0" />
            <span className="truncate font-semibold">Title Editor</span>
            <span className="rounded border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] px-1 font-mono text-[8.5px] text-[var(--skin-text)] tabular-nums">
              {editableTitleFields.length}
            </span>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setTitleEditorSource("preview")}
              className={`rounded px-1 py-0.5 text-[8.5px] font-semibold leading-none transition-colors ${
                titleEditorSource === "preview"
                  ? "bg-[var(--skin-accent)] text-[var(--skin-accent-contrast)]"
                  : "bg-[var(--skin-subpanel-bg)] text-[var(--skin-muted)] hover:text-[var(--skin-text)]"
              }`}
            >
              Pvw
            </button>
            <button
              type="button"
              onClick={() => setTitleEditorSource("program")}
              className={`rounded px-1 py-0.5 text-[8.5px] font-semibold leading-none transition-colors ${
                titleEditorSource === "program"
                  ? "bg-[var(--skin-accent)] text-[var(--skin-accent-contrast)]"
                  : "bg-[var(--skin-subpanel-bg)] text-[var(--skin-muted)] hover:text-[var(--skin-text)]"
              }`}
            >
              Out
            </button>
            <button
              type="button"
              title="Reset manual text overrides"
              onClick={handleResetTitleFields}
              className="rounded p-0.5 text-[var(--skin-muted)] hover:bg-[var(--skin-subpanel-bg)] hover:text-[var(--skin-text)]"
            >
              <RotateCcw className="h-2.5 w-2.5" />
            </button>
          </div>
        </div>

        {titleTargetTemplate && (
          <div className="flex items-center justify-between gap-1 border-b border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] px-1.5 py-0.5 text-[8.5px] text-[var(--skin-muted)]">
            <span className="truncate font-medium text-[var(--skin-text)]">
              {titleTargetTemplate.name}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              {titleTargetTickerEl && onOpenTickerEditor && (
                <button
                  type="button"
                  data-testid="controller-title-ticker-editor-btn"
                  onClick={() =>
                    onOpenTickerEditor(titleTargetTemplate.id, titleTargetTickerEl.id)
                  }
                  title={
                    lang === "id"
                      ? "Buka Ticker Editor untuk atur logo, baris teks & kecepatan"
                      : "Open Ticker Editor to configure logos, rows & scroll speed"
                  }
                  className="inline-flex items-center gap-0.5 rounded border border-emerald-500/50 bg-emerald-500/15 px-1.5 py-0.5 font-semibold text-emerald-300 hover:bg-emerald-500/25 transition-colors whitespace-nowrap leading-none"
                >
                  <TickerShortcutIcon className="h-2.5 w-2.5" />
                  <span>Ticker Editor</span>
                </button>
              )}
              <span className="shrink-0 font-mono">
                {editableTitleFields.length} {lang === "id" ? "baris" : "rows"}
              </span>
            </div>
          </div>
        )}

        <div
          className={`flex-1 min-h-0 overflow-y-auto p-1.5 ${
            isHorizontal
              ? "grid grid-cols-[repeat(auto-fill,minmax(205px,1fr))] gap-1.5 content-start"
              : "space-y-1.5"
          }`}
        >
          {editableTitleFields.map((field, idx) => {
            const matchedRoiId = resolveTargetRoiIdForTitleField(
              field,
              rois,
              customRoiNames
            );
            const matchedRoi = matchedRoiId
              ? rois.find((r) => r.id === matchedRoiId)
              : null;
            const roiDisplayLabel = matchedRoi
              ? customRoiNames[matchedRoi.id]?.trim() ||
                (lang === "id" ? matchedRoi.labelId : matchedRoi.label)
              : null;

            return (
              <div
                key={field.elementId}
                data-testid={`title-editor-row-${idx}`}
                className="rounded border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] p-1 space-y-1"
              >
                <div className="flex items-center justify-between gap-1 text-[8.5px]">
                  <div className="flex items-center gap-1 min-w-0">
                    <span className="truncate font-medium text-[var(--skin-text)]">
                      {field.label}
                    </span>
                    {field.bindingKey && (
                      <span className="shrink-0 rounded border border-[var(--skin-border)] bg-[var(--skin-bg)] px-1 font-mono text-[8px] text-[var(--skin-muted)]">
                        {field.bindingKey}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {field.type === "ticker" && titleTargetTemplate && onOpenTickerEditor && (
                      <button
                        type="button"
                        data-testid={`title-editor-ticker-btn-${idx}`}
                        onClick={() =>
                          onOpenTickerEditor(titleTargetTemplate.id, field.elementId)
                        }
                        title={
                          lang === "id"
                            ? "Buka di Ticker Editor (Logo, Teks Unlimited, Kecepatan)"
                            : "Open in Ticker Editor (Logos, Unlimited Text, Speed)"
                        }
                        className="inline-flex shrink-0 items-center gap-0.5 rounded border border-emerald-500/50 bg-emerald-500/15 px-1.5 py-0.5 text-[8px] font-semibold text-emerald-300 hover:bg-emerald-500/25 transition-colors"
                      >
                        <TickerShortcutIcon className="h-2.5 w-2.5" />
                        <span>Ticker Editor</span>
                      </button>
                    )}
                    <button
                      type="button"
                      data-testid={`title-editor-syncocr-${idx}`}
                      onClick={() => onJumpToOcrRoi?.(matchedRoiId, field)}
                      title={
                        roiDisplayLabel
                          ? `SyncOCR → ${roiDisplayLabel}`
                          : "SyncOCR → Open ROI & Binary Preview in OCR Studio"
                      }
                      className="inline-flex shrink-0 items-center gap-0.5 rounded border border-[var(--skin-border)] bg-[var(--skin-header-bg)] px-1.5 py-0.5 font-mono text-[8px] font-semibold text-[var(--skin-text)] hover:bg-[var(--skin-accent)] hover:text-[var(--skin-accent-contrast)] hover:border-[var(--skin-accent)] transition-colors"
                    >
                      <Crosshair className="h-2.5 w-2.5" />
                      <span>SyncOCR</span>
                    </button>
                  </div>
                </div>
                <input
                  type="text"
                  data-testid={`title-editor-input-${idx}`}
                  aria-label={field.label}
                  value={field.value}
                  onChange={(e) =>
                    handleTitleFieldChange(field.elementId, e.target.value)
                  }
                  className="w-full rounded border border-[var(--skin-border)] bg-[var(--skin-bg)] px-1.5 py-1 text-[10.5px] font-medium text-[var(--skin-text)] placeholder:text-[var(--skin-muted)]/60 focus:border-[var(--skin-accent)] focus:outline-none"
                />
              </div>
            );
          })}

          {editableTitleFields.length === 0 && (
            <div className="col-span-full flex h-full min-h-[60px] flex-col items-center justify-center text-center text-[9.5px] text-[var(--skin-muted)] px-2">
              <span>
                {titleTargetTemplate
                  ? lang === "id"
                    ? "Template ini belum memiliki layer teks."
                    : "This template has no editable text rows."
                  : lang === "id"
                    ? "Pilih template di Preview atau Dock untuk mengedit teks."
                    : "Select a template in Preview or Dock to edit text."}
              </span>
            </div>
          )}
        </div>
      </aside>
    );
  };

  const renderPreviewMonitorPanel = (
    zone: ControllerGridZone,
    orientation: ControllerZoneOrientation
  ) => {
    const isHorizontal = orientation === "horizontal";
    return (
      <section
        data-testid="controller-preview-monitor"
        data-panel-id="preview-monitor"
        data-grid-zone={zone}
        data-orientation={orientation}
        style={panelFrameStyle}
        {...bindDirectPanelDrop(zone)}
        className={`flex flex-col min-h-0 min-w-0 h-full rounded border border-[var(--skin-border)] overflow-hidden transition-opacity ${
          draggingPanelId === "preview-monitor" ? "opacity-55" : ""
        }`}
      >
        <div
          draggable
          data-testid="panel-drag-handle-preview-monitor"
          aria-label="Drag handle for Preview Monitor panel"
          title="Drag Preview Monitor to any grid petak"
          onDragStart={(e) => startPanelDrag(e, "preview-monitor")}
          onDragEnd={endPanelDrag}
          className="flex h-6 shrink-0 items-center justify-between gap-1.5 border-b border-[var(--skin-border)] bg-[var(--skin-header-bg)] px-1.5 text-[10px] font-medium text-[var(--skin-text)] cursor-grab active:cursor-grabbing"
        >
          <div className="flex items-center gap-1 min-w-0">
            <GripVertical className="h-3 w-3 text-[var(--skin-muted)] shrink-0" />
            <span className="h-1.5 w-1.5 rounded-full bg-[var(--skin-text)] opacity-80 shrink-0" />
            <span className="rounded border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] px-1 font-mono text-[9px] text-[var(--skin-text)] tabular-nums">
              {previewInputNumber > 0 ? previewInputNumber : "—"}
            </span>
            <span className="truncate">
              {previewTemplate ? previewTemplate.name : "Preview Monitor"}
            </span>
          </div>
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              data-testid="controller-preview-in-btn"
              onClick={() =>
                previewTemplate && handleSelectPreview(previewTemplate.id, "in")
              }
              className={`rounded px-1.5 py-0.5 text-[9px] font-semibold leading-none ${
                controller.previewPhase === "in"
                  ? "bg-[var(--skin-accent)] text-[var(--skin-accent-contrast)]"
                  : "bg-[var(--skin-subpanel-bg)] text-[var(--skin-muted)] hover:text-[var(--skin-text)]"
              }`}
            >
              IN
            </button>
            <button
              type="button"
              data-testid="controller-preview-out-btn"
              onClick={() =>
                previewTemplate && handleSelectPreview(previewTemplate.id, "out")
              }
              className={`rounded px-1.5 py-0.5 text-[9px] font-semibold leading-none ${
                controller.previewPhase === "out"
                  ? "bg-[var(--skin-accent)] text-[var(--skin-accent-contrast)] ring-1 ring-[var(--skin-text)]/50"
                  : "bg-[var(--skin-subpanel-bg)] text-[var(--skin-muted)] hover:text-[var(--skin-text)]"
              }`}
            >
              OUT
            </button>
            {previewTemplate && previewTickerEl && onOpenTickerEditor && (
              <button
                type="button"
                data-testid="controller-preview-ticker-editor-btn"
                title={
                  lang === "id"
                    ? "Buka Ticker Editor untuk template ini"
                    : "Open Ticker Editor for this template"
                }
                onClick={() =>
                  onOpenTickerEditor(previewTemplate.id, previewTickerEl.id)
                }
                className="inline-flex items-center gap-1 rounded border border-emerald-500/50 bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-semibold leading-none text-emerald-300 hover:bg-emerald-500/25 transition-colors whitespace-nowrap"
              >
                <TickerShortcutIcon className="h-2.5 w-2.5" />
                <span>Ticker Editor</span>
              </button>
            )}
            {previewTemplate && (
              <button
                type="button"
                title="Edit in Designer"
                onClick={() => onOpenInDesigner(previewTemplate.id)}
                className="rounded p-0.5 text-[var(--skin-muted)] hover:bg-[var(--skin-subpanel-bg)] hover:text-[var(--skin-text)]"
              >
                <Palette className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        <div
          className={`flex flex-1 min-h-0 min-w-0 items-center justify-center bg-[var(--skin-bg)] p-0.5 overflow-hidden ${
            isHorizontal ? "min-h-[76px]" : "min-h-[116px]"
          }`}
          style={isDesktop ? { containerType: "size" } : undefined}
        >
          <div
            data-testid="controller-preview-stage"
            className="relative shrink-0 overflow-hidden bg-[var(--skin-subpanel-bg)] aspect-video w-full"
            style={{
              ...(isDesktop
                ? {
                    width: "min(100cqw, calc(100cqh * 16 / 9))",
                    height: "min(100cqh, calc(100cqw * 9 / 16))",
                  }
                : {}),
              containerType: "inline-size",
              backgroundImage: checkerboardBg,
              backgroundSize: "16px 16px",
            }}
          >
            {previewTemplate ? (
              <OverlayStagePreview
                template={previewTemplate}
                broadcastState={broadcastState}
                manualOverrides={controller.manualOverrides}
                phase={controller.previewPhase}
                autoAnimate
                triggerKey={previewReplayNonce}
              />
            ) : (
              <div className="flex h-full items-center justify-center px-3 text-center text-[10px] text-[var(--skin-muted)]">
                {lang === "id"
                  ? "Kirim template dari Galeri untuk preview"
                  : "Send a template from Gallery to preview"}
              </div>
            )}
          </div>
        </div>

        <div className="flex h-5 shrink-0 items-center justify-between border-t border-[var(--skin-border)] bg-[var(--skin-header-bg)] px-1.5 text-[9.5px] text-[var(--skin-muted)]">
          <span className="font-semibold text-[var(--skin-text)]">
            PREVIEW · {controller.previewPhase.toUpperCase()}
          </span>
          <span className="font-mono tabular-nums truncate">
            {previewTemplate
              ? `${previewTemplate.category} · ${previewTemplate.elements.length}L`
              : "No source"}
          </span>
        </div>
      </section>
    );
  };

  const renderOverlayDeckPanel = (
    zone: ControllerGridZone,
    orientation: ControllerZoneOrientation
  ) => {
    const isHorizontal = orientation === "horizontal";
    return (
      <div
        data-testid="controller-overlay-deck"
        data-panel-id="overlay-deck"
        data-grid-zone={zone}
        data-orientation={orientation}
        style={panelFrameStyle}
        {...bindDirectPanelDrop(zone)}
        className={`flex flex-col justify-between gap-1 min-h-0 h-full overflow-y-auto rounded border border-[var(--skin-border)] p-1 transition-opacity ${
          draggingPanelId === "overlay-deck" ? "opacity-55" : ""
        }`}
      >
        <div className="space-y-1">
          <div
            draggable
            data-testid="panel-drag-handle-overlay-deck"
            aria-label="Drag handle for Overlay 1-8 Deck panel"
            title="Drag Overlay Deck to any grid petak"
            onDragStart={(e) => startPanelDrag(e, "overlay-deck")}
            onDragEnd={endPanelDrag}
            className="flex items-center justify-center gap-0.5 rounded border border-[var(--skin-border)] bg-[var(--skin-header-bg)] py-0.5 font-mono text-[8.5px] font-semibold uppercase tracking-wider text-[var(--skin-text)] cursor-grab active:cursor-grabbing"
          >
            <GripVertical className="h-2.5 w-2.5 text-[var(--skin-muted)]" />
            <span>Ovl</span>
          </div>

          <div
            data-testid="controller-center-overlay-buttons"
            className={`grid gap-1 ${
              isHorizontal ? "grid-cols-8" : "grid-cols-4 lg:grid-cols-2"
            }`}
          >
            {controller.slots.map((slot) => {
              const hasTpl = Boolean(
                slot.templateId && tplById.has(slot.templateId)
              );
              const isTarget = assignTargetSlot === slot.slotIndex;
              return (
                <button
                  key={slot.slotIndex}
                  type="button"
                  data-testid={`controller-center-overlay-${slot.slotIndex}`}
                  disabled={!hasTpl && !previewTemplate}
                  onClick={() => handleSelectSlotLive(slot.slotIndex)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    handleDeactivateSlot(slot.slotIndex);
                  }}
                  title={
                    slot.label
                      ? `Overlay ${slot.slotIndex}: ${slot.label} (Left-click: ON · Right-click: OFF)`
                      : `Left-click: Activate Overlay ${slot.slotIndex} · Right-click: Turn OFF`
                  }
                  className={`aspect-square w-full flex items-center justify-center rounded border font-mono text-[10.5px] font-semibold transition-colors disabled:opacity-35 ${
                    slot.isLive
                      ? "border-[var(--skin-accent)] bg-[var(--skin-accent)] text-[var(--skin-accent-contrast)] ring-1 ring-[var(--skin-text)]/50"
                      : isTarget
                        ? "border-[var(--skin-accent)] bg-[var(--skin-accent-soft)] text-[var(--skin-text)]"
                        : hasTpl
                          ? "border-[var(--skin-border)] bg-[var(--skin-header-bg)] text-[var(--skin-text)] hover:bg-[var(--skin-accent-soft)]"
                          : "border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] text-[var(--skin-muted)] hover:text-[var(--skin-text)]"
                  }`}
                >
                  {slot.slotIndex}
                </button>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          data-testid="controller-take-live-btn"
          disabled={!previewTemplate}
          onClick={handleTogglePreviewOverlay}
          title={
            isPreviewLive
              ? `Transition Out preview template from Overlay ${previewLiveSlot?.slotIndex}`
              : `Transition In preview template to Overlay ${assignTargetSlot}`
          }
          className={`w-full rounded border py-1.5 px-1 text-[9.5px] font-bold transition-colors disabled:opacity-35 whitespace-nowrap ${
            isPreviewLive
              ? "border-[var(--skin-text)] bg-[var(--skin-header-bg)] text-[var(--skin-text)] hover:bg-[var(--skin-accent)] hover:text-[var(--skin-accent-contrast)]"
              : "border-[var(--skin-accent)] bg-[var(--skin-accent)] text-[var(--skin-accent-contrast)] hover:opacity-90"
          }`}
        >
          {isPreviewLive
            ? `OUT ${previewLiveSlot?.slotIndex}`
            : `IN ${assignTargetSlot}`}
        </button>
      </div>
    );
  };

  const renderProgramMonitorPanel = (
    zone: ControllerGridZone,
    orientation: ControllerZoneOrientation
  ) => {
    const isHorizontal = orientation === "horizontal";
    return (
      <section
        data-testid="controller-program-monitor"
        data-panel-id="program-monitor"
        data-grid-zone={zone}
        data-orientation={orientation}
        style={panelFrameStyle}
        {...bindDirectPanelDrop(zone)}
        className={`flex flex-col min-h-0 min-w-0 h-full rounded border border-[var(--skin-border)] overflow-hidden transition-opacity ${
          draggingPanelId === "program-monitor" ? "opacity-55" : ""
        }`}
      >
        <div
          draggable
          data-testid="panel-drag-handle-program-monitor"
          aria-label="Drag handle for Program Monitor panel"
          title="Drag Program Monitor to any grid petak"
          onDragStart={(e) => startPanelDrag(e, "program-monitor")}
          onDragEnd={endPanelDrag}
          className="flex h-6 shrink-0 items-center justify-between gap-1.5 border-b border-[var(--skin-border)] bg-[var(--skin-header-bg)] px-1.5 text-[9.5px] font-medium text-[var(--skin-text)] cursor-grab active:cursor-grabbing"
        >
          <div className="flex items-center gap-1 min-w-0">
            <GripVertical className="h-3 w-3 text-[var(--skin-muted)] shrink-0" />
            <span
              className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                activeLiveCount > 0
                  ? "bg-[var(--skin-accent)] animate-pulse"
                  : "bg-[var(--skin-muted)]"
              }`}
            />
            <span className="truncate font-semibold">
              {primaryLiveTemplate
                ? `Program · ${primaryLiveTemplate.name}`
                : "Program · Web Out"}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0 font-mono text-[9px]">
            <span
              className={`rounded px-1.5 py-0.5 leading-none border ${
                activeLiveCount > 0
                  ? "border-[var(--skin-accent)] bg-[var(--skin-accent)] text-[var(--skin-accent-contrast)] font-semibold"
                  : "border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] text-[var(--skin-muted)]"
              }`}
            >
              {activeLiveCount > 0 ? `ON AIR · ${activeLiveCount}` : "STANDBY"}
            </span>
            <button
              type="button"
              onClick={() => setWebOutModalOpen(true)}
              title="Preview Live Web Out Window"
              className="rounded p-0.5 text-[var(--skin-muted)] hover:bg-[var(--skin-subpanel-bg)] hover:text-[var(--skin-text)]"
            >
              <Monitor className="h-3 w-3" />
            </button>
          </div>
        </div>

        <div
          className={`flex flex-1 min-h-0 min-w-0 items-center justify-center bg-[var(--skin-bg)] p-0.5 overflow-hidden ${
            isHorizontal ? "min-h-[76px]" : "min-h-[116px]"
          }`}
          style={isDesktop ? { containerType: "size" } : undefined}
        >
          <div
            data-testid="controller-program-stage"
            className="relative shrink-0 overflow-hidden bg-[var(--skin-subpanel-bg)] aspect-video w-full"
            style={{
              ...(isDesktop
                ? {
                    width: "min(100cqw, calc(100cqh * 16 / 9))",
                    height: "min(100cqh, calc(100cqw * 9 / 16))",
                  }
                : {}),
              containerType: "inline-size",
              backgroundImage: checkerboardBg,
              backgroundSize: "16px 16px",
            }}
          >
            {assignedSlots.map((slot) => {
              const tpl = slot.templateId ? tplById.get(slot.templateId) : null;
              if (!tpl) return null;
              return (
                <div
                  key={`prog-slot-${slot.slotIndex}`}
                  className="absolute inset-0 pointer-events-none"
                  style={{ zIndex: 10 + slot.slotIndex }}
                >
                  <OverlayStagePreview
                    template={tpl}
                    broadcastState={broadcastState}
                    manualOverrides={controller.manualOverrides}
                    phase={slot.isLive ? "in" : "out"}
                    autoAnimate
                    triggerKey={slot.lastTriggeredAt}
                    skipInitialOutAnimation={
                      !slot.isLive && mountTimeRef.current - slot.lastTriggeredAt > 1800
                    }
                  />
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex h-5 shrink-0 items-center justify-between gap-1.5 border-t border-[var(--skin-border)] bg-[var(--skin-header-bg)] px-1.5 text-[9.5px]">
          <div className="flex items-center gap-1.5 min-w-0 font-mono text-[var(--skin-muted)] tabular-nums truncate">
            <span className="truncate text-[var(--skin-text)]">
              {liveContext.homeName || "HOME"} {liveContext.homeScore || "0"}-
              {liveContext.awayScore || "0"} {liveContext.awayName || "AWAY"}
            </span>
            <span>|</span>
            <span className="text-[var(--skin-text)] font-semibold">
              {liveContext.clock || "00:00"}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-testid="controller-replay-btn"
              onClick={handleRestartLiveAnimations}
              disabled={activeLiveCount === 0}
              className="inline-flex items-center gap-0.5 rounded border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] px-1.5 py-0.5 text-[9px] font-medium text-[var(--skin-text)] hover:bg-[var(--skin-accent)] hover:text-[var(--skin-accent-contrast)] disabled:opacity-35 leading-none"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              <span>Replay</span>
            </button>
            <button
              type="button"
              onClick={handleTogglePreviewOverlay}
              disabled={!previewTemplate}
              title={
                isPreviewLive
                  ? `Transition Out from Overlay ${previewLiveSlot?.slotIndex}`
                  : `Transition In to Overlay ${assignTargetSlot}`
              }
              className={`inline-flex items-center justify-center rounded border px-1.5 py-0.5 disabled:opacity-35 leading-none ${
                isPreviewLive
                  ? "border-[var(--skin-accent)] bg-[var(--skin-accent)] text-[var(--skin-accent-contrast)] hover:opacity-90"
                  : "border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] text-[var(--skin-text)] hover:bg-[var(--skin-accent)] hover:text-[var(--skin-accent-contrast)]"
              }`}
            >
              <Play className="h-2.5 w-2.5 fill-current" />
            </button>
          </div>
        </div>
      </section>
    );
  };

  const renderDockPanel = (
    zone: ControllerGridZone,
    orientation: ControllerZoneOrientation
  ) => {
    const isHorizontalStrip = orientation === "horizontal";
    const isNarrowVertical =
      orientation === "vertical-full" || orientation === "vertical-monitor";

    if (dockCollapsed && orientation === "dock") {
      return (
        <div
          data-testid="controller-dock-collapsed-strip"
          onClick={toggleDockCollapsed}
          onContextMenu={(e) => {
            e.preventDefault();
            toggleDockCollapsed();
          }}
          title={
            lang === "id"
              ? "Klik atau klik kanan untuk membuka kembali Dock"
              : "Click or right-click to expand Dock"
          }
          className="flex w-9 shrink-0 cursor-pointer flex-col items-center justify-between border-l border-[var(--skin-border)] bg-[var(--skin-header-bg)] py-2 text-[var(--skin-text)] hover:bg-[var(--skin-subpanel-bg)] transition-colors"
        >
          <ChevronLeft className="h-3.5 w-3.5 text-[var(--skin-accent)] shrink-0" />
          <span
            data-testid="controller-dock-vertical-title"
            className="font-mono text-[10px] font-bold uppercase tracking-widest text-[var(--skin-text)] select-none"
            style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}
          >
            DOCK · {dockTemplates.length}
          </span>
          <Layers className="h-3.5 w-3.5 text-[var(--skin-muted)] shrink-0" />
        </div>
      );
    }

    return (
      <div
        data-testid="controller-dock-pane"
        data-panel-id="dock"
        data-grid-zone={zone}
        data-orientation={orientation}
        {...bindDirectPanelDrop(zone)}
        className={`flex flex-1 min-h-0 min-w-0 h-full flex-col overflow-hidden transition-opacity ${
          draggingPanelId === "dock" ? "opacity-55" : ""
        }`}
      >
        <aside
          data-testid="controller-library-sidebar"
          style={panelFrameStyle}
          className="flex flex-1 min-h-0 flex-col rounded border border-[var(--skin-border)] overflow-hidden"
        >
          <div
            data-testid="controller-dock-header"
            onContextMenu={(e) => {
              if (orientation === "dock") {
                e.preventDefault();
                toggleDockCollapsed();
              }
            }}
            title={
              lang === "id"
                ? "Tarik handle untuk pindahkan Dock ke petak lain · Klik kanan untuk lipat"
                : "Drag handle to move Dock to any petak · Right-click to collapse"
            }
            className="flex shrink-0 flex-wrap items-center justify-between gap-1 border-b border-[var(--skin-border)] bg-[var(--skin-header-bg)] px-1.5 py-1"
          >
            <div className="flex flex-wrap items-center gap-1">
              <span
                draggable
                data-testid="panel-drag-handle-dock"
                aria-label="Drag handle for Dock panel"
                title="Drag Dock panel to any grid petak"
                onDragStart={(e) => startPanelDrag(e, "dock")}
                onDragEnd={endPanelDrag}
                className="inline-flex items-center gap-1 rounded border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] px-1.5 py-0.5 text-[9px] font-semibold text-[var(--skin-text)] cursor-grab active:cursor-grabbing"
              >
                <GripVertical className="h-2.5 w-2.5 text-[var(--skin-muted)]" />
                <span>Dock</span>
              </span>

              {(
                [
                  { id: "all", label: `ALL (${dockTemplates.length})` },
                  { id: "live", label: `LIVE (${liveTemplateIds.size})` },
                  { id: "scoreboard", label: "SCOREBOARD" },
                  { id: "scorebug", label: "SCOREBUG" },
                  { id: "lower-third", label: "LOWER THIRD" },
                  { id: "timing", label: "TIMING" },
                ] as const
              ).map((tab) => {
                const active = activeCategory === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveCategory(tab.id)}
                    className={`rounded border px-1.5 py-0.5 text-[9.5px] font-medium tracking-wide transition-colors ${
                      active
                        ? "border-[var(--skin-accent)] bg-[var(--skin-accent)] text-[var(--skin-accent-contrast)] font-semibold"
                        : "border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] text-[var(--skin-muted)] hover:text-[var(--skin-text)]"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5">
              {onOpenTemplateGallery && (
                <button
                  type="button"
                  data-testid="controller-dock-add-templates-btn"
                  onClick={onOpenTemplateGallery}
                  title={
                    lang === "id"
                      ? "Buka Galeri Template untuk menambah template ke Dock"
                      : "Open Template Gallery to add templates"
                  }
                  className="inline-flex items-center gap-1.5 rounded-md border border-[var(--skin-accent)] bg-[var(--skin-accent)] px-3 py-1.5 text-xs font-bold tracking-wide text-[var(--skin-accent-contrast)] shadow-sm hover:opacity-90 transition-all whitespace-nowrap shrink-0"
                >
                  <LayoutGrid className="h-3.5 w-3.5 shrink-0" />
                  <span>+ Templates</span>
                </button>
              )}
              <div className="relative flex items-center">
                <Search className="pointer-events-none absolute left-1.5 h-2.5 w-2.5 text-[var(--skin-muted)]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter..."
                  className="w-24 sm:w-32 rounded border border-[var(--skin-border)] bg-[var(--skin-bg)] py-0.5 pl-5 pr-1.5 text-[10px] text-[var(--skin-text)] placeholder:text-[var(--skin-muted)]/60 focus:outline-none focus:border-[var(--skin-accent)]"
                />
              </div>
            </div>
          </div>

          <div
            className={
              isHorizontalStrip
                ? "flex flex-1 min-h-0 items-stretch gap-1.5 overflow-x-auto p-1.5"
                : `grid flex-1 min-h-0 auto-rows-max gap-1.5 overflow-y-auto p-1.5 content-start ${
                    isNarrowVertical
                      ? "grid-cols-1"
                      : "grid-cols-[repeat(auto-fill,minmax(160px,1fr))]"
                  }`
            }
          >
            {filteredTemplates.map((tpl) => {
              const inputNum = dockTemplates.findIndex((x) => x.id === tpl.id) + 1;
              const isPreviewing = previewTemplate?.id === tpl.id;
              const isLiveAnywhere = liveTemplateIds.has(tpl.id);
              const cardTickerEl = resolvePrimaryTickerElement(tpl);

              const headerClass = isLiveAnywhere
                ? "bg-[var(--skin-accent)] text-[var(--skin-accent-contrast)] font-semibold"
                : isPreviewing
                  ? "bg-[var(--skin-accent-soft)] text-[var(--skin-text)] font-medium"
                  : "bg-[var(--skin-header-bg)] text-[var(--skin-text)]";

              return (
                <div
                  key={tpl.id}
                  data-testid={`controller-tpl-card-${tpl.id}`}
                  className={`flex flex-col overflow-hidden rounded border bg-[var(--skin-subpanel-bg)] ${
                    isHorizontalStrip ? "w-44 shrink-0" : ""
                  } ${
                    isLiveAnywhere || isPreviewing
                      ? "border-[var(--skin-accent)]"
                      : "border-[var(--skin-border)]"
                  }`}
                >
                  <div
                    onClick={() => handleSelectPreview(tpl.id, "in")}
                    className={`flex h-5 shrink-0 cursor-pointer items-center justify-between gap-1 px-1.5 text-[9.5px] ${headerClass}`}
                  >
                    <div className="flex items-center gap-1 min-w-0">
                      <span className="font-mono tabular-nums opacity-75">
                        {inputNum}
                      </span>
                      <span className="truncate">{tpl.name}</span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {(isLiveAnywhere || isPreviewing) && (
                        <span
                          className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                            isLiveAnywhere
                              ? "bg-[var(--skin-accent)] ring-2 ring-[var(--skin-accent-soft)]"
                              : "bg-[var(--skin-muted)]"
                          }`}
                        />
                      )}
                      <button
                        type="button"
                        data-testid={`controller-dock-remove-${tpl.id}`}
                        aria-label={`Remove ${tpl.name} from Dock`}
                        title={
                          lang === "id"
                            ? "Hapus dari Dock Controller"
                            : "Remove template from Dock"
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          onChangeController(removeTemplateIdFromDock(controller, tpl.id));
                        }}
                        className="rounded p-0.5 opacity-70 hover:bg-[var(--skin-accent)] hover:text-[var(--skin-accent-contrast)] hover:opacity-100 transition-colors"
                      >
                        <Trash2 className="h-2.5 w-2.5" />
                      </button>
                    </div>
                  </div>

                  <div
                    onClick={() => handleSelectPreview(tpl.id, "in")}
                    className="relative aspect-video w-full shrink-0 cursor-pointer overflow-hidden bg-[var(--skin-bg)]"
                    style={{
                      backgroundImage: checkerboardBg,
                      backgroundSize: "12px 12px",
                    }}
                  >
                    <OverlayStagePreview
                      template={tpl}
                      broadcastState={broadcastState}
                      manualOverrides={controller.manualOverrides}
                      phase="in"
                    />
                  </div>

                  <div
                    className={`grid shrink-0 border-t border-[var(--skin-border)] bg-[var(--skin-header-bg)] text-[9.5px] ${
                      cardTickerEl && onOpenTickerEditor
                        ? "grid-cols-[1fr_1fr_auto_auto]"
                        : "grid-cols-[1fr_1fr_auto]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectPreview(tpl.id, "in")}
                      className="border-r border-[var(--skin-border)] py-0.5 font-medium text-[var(--skin-muted)] hover:bg-[var(--skin-subpanel-bg)] hover:text-[var(--skin-text)]"
                    >
                      Preview
                    </button>
                    <button
                      type="button"
                      data-testid={`controller-card-out-${tpl.id}`}
                      aria-pressed={isLiveAnywhere}
                      onClick={() => {
                        if (isLiveAnywhere) {
                          const now = Date.now();
                          setPreviewReplayNonce((n) => n + 1);
                          onChangeController({
                            ...controller,
                            ...(previewTemplate?.id === tpl.id
                              ? { previewPhase: "out" }
                              : {}),
                            slots: controller.slots.map((s) =>
                              s.templateId === tpl.id && s.isLive
                                ? { ...s, isLive: false, lastTriggeredAt: now }
                                : s
                            ),
                            updatedAt: now,
                          });
                        } else {
                          handleSendTemplateToOverlay(tpl, assignTargetSlot);
                        }
                      }}
                      className={`border-r border-[var(--skin-border)] py-0.5 font-semibold transition-colors ${
                        isLiveAnywhere
                          ? "bg-[var(--skin-accent)] text-[var(--skin-accent-contrast)] hover:opacity-90"
                          : "text-[var(--skin-text)] hover:bg-[var(--skin-accent)] hover:text-[var(--skin-accent-contrast)]"
                      }`}
                    >
                      {isLiveAnywhere ? "Out" : "Live"}
                    </button>
                    {cardTickerEl && onOpenTickerEditor && (
                      <button
                        type="button"
                        data-testid={`controller-card-ticker-btn-${tpl.id}`}
                        aria-label={`Open Ticker Editor for ${tpl.name}`}
                        title={
                          lang === "id"
                            ? "Buka di Ticker Editor"
                            : "Open in Ticker Editor"
                        }
                        onClick={() => onOpenTickerEditor(tpl.id, cardTickerEl.id)}
                        className="border-r border-[var(--skin-border)] px-1.5 py-0.5 text-emerald-300 bg-emerald-500/10 hover:bg-emerald-500/25 transition-colors"
                      >
                        <TickerShortcutIcon className="h-2.5 w-2.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      title="Edit in Designer"
                      onClick={() => onOpenInDesigner(tpl.id)}
                      className="px-1.5 py-0.5 text-[var(--skin-muted)] hover:bg-[var(--skin-subpanel-bg)] hover:text-[var(--skin-text)]"
                    >
                      <Palette className="h-2.5 w-2.5" />
                    </button>
                  </div>

                  <div
                    data-testid={`controller-card-ovl-grid-${tpl.id}`}
                    className="flex shrink-0 flex-col gap-0.5 border-t border-[var(--skin-border)] bg-[var(--skin-bg)] p-1"
                  >
                    {[
                      [1, 2, 3, 4],
                      [5, 6, 7, 8],
                    ].map((rowSlots, rowIdx) => (
                      <div
                        key={rowIdx}
                        data-testid={`controller-card-ovl-row-${rowIdx + 1}-${tpl.id}`}
                        className="grid grid-cols-4 gap-0.5"
                      >
                        {rowSlots.map((slotNum) => {
                          const slot = controller.slots.find(
                            (s) => s.slotIndex === slotNum
                          );
                          const isTplLiveHere =
                            slot?.templateId === tpl.id && slot.isLive;
                          const isTplAssignedHere = slot?.templateId === tpl.id;
                          return (
                            <button
                              key={slotNum}
                              type="button"
                              data-testid={`controller-card-${tpl.id}-ovl-${slotNum}`}
                              onClick={() => handleSelectTemplateOnSlot(tpl.id, slotNum)}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                handleDeactivateSlot(slotNum);
                              }}
                              title={`Overlay ${slotNum} (Left-click: Select/ON · Right-click: OFF)`}
                              className={`rounded py-0.5 font-mono text-[9px] font-medium leading-none transition-colors ${
                                isTplLiveHere
                                  ? "bg-[var(--skin-accent)] text-[var(--skin-accent-contrast)] font-bold ring-1 ring-[var(--skin-text)]/50"
                                  : isTplAssignedHere
                                    ? "bg-[var(--skin-accent-soft)] text-[var(--skin-text)]"
                                    : "bg-[var(--skin-subpanel-bg)] text-[var(--skin-muted)] hover:text-[var(--skin-text)]"
                              }`}
                            >
                              {slotNum}
                            </button>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}

            {filteredTemplates.length === 0 && (
              <div
                data-testid="controller-dock-empty"
                className="col-span-full flex w-full flex-col items-center justify-center gap-2 py-6 text-center text-[10.5px] text-[var(--skin-muted)]"
              >
                <Layers className="h-5 w-5 opacity-60" />
                <span>
                  {dockTemplates.length === 0
                    ? lang === "id"
                      ? "Dock masih kosong. Kirim template dari jendela Template Gallery."
                      : "Dock is empty. Send templates from the Template Gallery window."
                    : "No inputs match the current filter."}
                </span>
                {dockTemplates.length === 0 && onOpenTemplateGallery && (
                  <button
                    type="button"
                    data-testid="controller-dock-browse-templates-btn"
                    onClick={onOpenTemplateGallery}
                    className="rounded border border-[var(--skin-accent)] bg-[var(--skin-accent-soft)] px-3 py-1 text-[10px] font-semibold text-[var(--skin-text)] hover:bg-[var(--skin-accent)] hover:text-[var(--skin-accent-contrast)] transition-colors"
                  >
                    {lang === "id" ? "Buka Galeri Template" : "Browse Template Gallery"}
                  </button>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>
    );
  };

  const renderPanelById = (
    panelId: ControllerPanelId,
    zone: ControllerGridZone
  ) => {
    const orientation = getZoneOrientation(zone);
    switch (panelId) {
      case "ocr-sync":
        return renderOcrSyncPanel(zone, orientation);
      case "title-editor":
        return renderTitleEditorPanel(zone, orientation);
      case "preview-monitor":
        return renderPreviewMonitorPanel(zone, orientation);
      case "overlay-deck":
        return renderOverlayDeckPanel(zone, orientation);
      case "program-monitor":
        return renderProgramMonitorPanel(zone, orientation);
      case "dock":
        return renderDockPanel(zone, orientation);
    }
  };

  // Resolve current zone occupants
  const topBarPanel = getPanelAtZone(gridLayout, "top-bar");
  const bottomBarPanel = getPanelAtZone(gridLayout, "bottom-bar");
  const leftFullPanel = getPanelAtZone(gridLayout, "left-full");
  const rightFullPanel = getPanelAtZone(gridLayout, "right-full");
  const dockMainPanel = getPanelAtZone(gridLayout, "dock-main");
  const monitorsRowSpec = useMemo(
    () => resolveMonitorsRowTemplate(gridLayout, monitorSideWidthPx),
    [gridLayout, monitorSideWidthPx]
  );

  const renderDropPetakBox = (
    zone: ControllerGridZone,
    title: string,
    subtitle: string,
    extraClass = ""
  ) => {
    const currentOccupant = getPanelAtZone(gridLayout, zone);
    const occupantLabel = currentOccupant
      ? lang === "id"
        ? PANEL_LABELS[currentOccupant].id
        : PANEL_LABELS[currentOccupant].en
      : lang === "id"
        ? "Kosong"
        : "Empty";
    const isHovered = hoverDropZone === zone;
    const isSelf =
      draggingPanelId !== null && gridLayout[draggingPanelId] === zone;

    return (
      <div
        data-testid={`grid-drop-zone-${zone}`}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          e.dataTransfer.dropEffect = "move";
          setHoverDropZone(zone);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          handleDropToGridZone(zone);
        }}
        className={`pointer-events-auto flex flex-col items-center justify-center rounded-md border-2 border-dashed p-1.5 text-center transition-all ${
          isHovered
            ? "border-[var(--skin-accent)] bg-[var(--skin-accent)] text-[var(--skin-accent-contrast)] shadow-lg"
            : isSelf
              ? "border-[var(--skin-accent)] bg-[var(--skin-accent-soft)] text-[var(--skin-text)]"
              : "border-[var(--skin-border)] bg-[var(--skin-header-bg)]/90 text-[var(--skin-text)] hover:border-[var(--skin-accent)]"
        } ${extraClass}`}
      >
        <span className="text-[9.5px] font-bold leading-tight">{title}</span>
        <span className="text-[8.5px] opacity-75 leading-tight">{subtitle}</span>
        <span className="mt-0.5 rounded border border-current/25 px-1 py-0.2 font-mono text-[8px] opacity-85">
          {occupantLabel}
        </span>
      </div>
    );
  };

  return (
    <div
      data-testid="overlay-controller-root"
      className="flex flex-1 flex-col min-h-0 bg-[var(--skin-bg)] text-[var(--skin-text)] select-none overflow-hidden text-[10px]"
    >
      {/* Compact Monochrome Skin-Reactive Top Toolbar */}
      <div
        data-testid="controller-webout-bar"
        className="flex shrink-0 flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-1.5 border-b border-[var(--skin-border)] bg-[var(--skin-header-bg)] px-2 py-1"
      >
        <div className="flex flex-wrap items-center gap-1 w-full sm:w-auto sm:flex-1 min-w-0">
          <div className="inline-flex items-center gap-1 rounded border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--skin-text)] shrink-0">
            <Radio className="h-2.5 w-2.5 text-[var(--skin-accent)] shrink-0" />
            <span className="hidden sm:inline">Web Out</span>
          </div>

          <input
            type="text"
            readOnly
            aria-label={t.ctrlWebOutUrlLabel}
            data-testid="controller-webout-url-input"
            value={webOutUrl}
            onFocus={(e) => e.currentTarget.select()}
            className="min-w-[120px] sm:min-w-[180px] max-w-full sm:max-w-[360px] flex-1 rounded border border-[var(--skin-border)] bg-[var(--skin-bg)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--skin-text)] focus:outline-none focus:border-[var(--skin-accent)]"
          />

          <button
            type="button"
            data-testid="controller-copy-webout-btn"
            onClick={() => handleCopyWebOut(webOutUrl)}
            className="inline-flex items-center gap-1 rounded border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--skin-text)] hover:bg-[var(--skin-accent)] hover:text-[var(--skin-accent-contrast)] whitespace-nowrap shrink-0 transition-colors"
          >
            {copiedUrl ? (
              <Check className="h-2.5 w-2.5 text-[var(--skin-accent)]" />
            ) : (
              <Copy className="h-2.5 w-2.5 text-[var(--skin-muted)]" />
            )}
            <span>{copiedUrl ? t.copied : t.copyUrl}</span>
          </button>

          <button
            type="button"
            data-testid="controller-open-webout-btn"
            onClick={() => setWebOutModalOpen(true)}
            className="inline-flex items-center gap-1 rounded border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--skin-text)] hover:bg-[var(--skin-accent)] hover:text-[var(--skin-accent-contrast)] whitespace-nowrap shrink-0 transition-colors"
          >
            <Monitor className="h-2.5 w-2.5" />
            <span>Open Web Out</span>
          </button>

          <a
            href={openWebOutHref}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="controller-open-webout-link"
            title="Open /overlay-out in separate browser tab"
            aria-label="Open Web Out in New Tab"
            className="inline-flex items-center justify-center rounded border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] p-1 text-[var(--skin-muted)] hover:bg-[var(--skin-accent)] hover:text-[var(--skin-accent-contrast)] shrink-0 transition-colors"
          >
            <ExternalLink className="h-2.5 w-2.5" />
          </a>

          <span
            data-testid="controller-webout-port-badge"
            className="hidden xl:inline-flex items-center gap-1 rounded border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] px-1.5 py-0.5 font-mono text-[9px] text-[var(--skin-muted)] whitespace-nowrap"
            title={`LAN URL: ${lanWebOutUrl}`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                networkRunning ? "bg-[var(--skin-accent)]" : "bg-[var(--skin-muted)]"
              }`}
            />
            LAN {activeHost}:{activePort}
          </span>
        </div>

        {/* Center Digital Clock Badge + Live Status + Actions */}
        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-1.5 shrink-0">
          <div
            data-testid="controller-header-clock"
            className="inline-flex items-center gap-1.5 rounded border border-[var(--skin-border)] bg-[var(--skin-bg)] px-2 py-0.5 font-mono whitespace-nowrap"
            title="Live Broadcast Clock & Score Readout"
          >
            <span className="text-[11px] font-bold tracking-tight text-[var(--skin-text)] tabular-nums">
              {liveContext.clock || "00:00"}
            </span>
            <span className="text-[var(--skin-muted)]">·</span>
            <span className="text-[9.5px] font-medium text-[var(--skin-text)] tabular-nums">
              {liveContext.homeScore || "0"}-{liveContext.awayScore || "0"}
            </span>
            <span className="text-[9px] text-[var(--skin-muted)] tabular-nums">
              P{liveContext.period || "1"}
            </span>
          </div>

          <button
            type="button"
            onClick={handleRestartLiveAnimations}
            title="Replay IN transition on active overlays"
            className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[9.5px] font-semibold tracking-wide transition-colors whitespace-nowrap ${
              activeLiveCount > 0
                ? "border-[var(--skin-accent)] bg-[var(--skin-accent)] text-[var(--skin-accent-contrast)]"
                : "border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] text-[var(--skin-muted)] hover:text-[var(--skin-text)]"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                activeLiveCount > 0
                  ? "bg-[var(--skin-accent-contrast)] animate-pulse"
                  : "bg-[var(--skin-muted)]"
              }`}
            />
            <span>
              {activeLiveCount > 0
                ? `ON AIR · ${activeLiveCount} LIVE`
                : "WEB OUT STANDBY"}
            </span>
          </button>

          <div className="flex flex-wrap items-center gap-1">
            <select
              aria-label="Target Overlay Slot"
              value={assignTargetSlot}
              onChange={(e) => setAssignTargetSlot(Number(e.target.value))}
              className="rounded border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--skin-text)]"
            >
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={n}>
                  Target Ovl {n}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={triggerSyncNow}
              className="inline-flex items-center gap-1 rounded border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] px-2 py-0.5 text-[10px] font-medium text-[var(--skin-text)] hover:bg-[var(--skin-accent)] hover:text-[var(--skin-accent-contrast)] whitespace-nowrap transition-colors"
            >
              <RefreshCw
                className={`h-2.5 w-2.5 ${syncFlash ? "animate-spin" : ""}`}
              />
              <span>{syncFlash ? "Synced" : "Sync OCR"}</span>
            </button>

            <button
              type="button"
              data-testid="controller-all-out-btn"
              onClick={handleAllOut}
              className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[9.5px] font-medium whitespace-nowrap transition-colors ${
                activeLiveCount > 0
                  ? "border-[var(--skin-text)]/50 bg-[var(--skin-accent-soft)] text-[var(--skin-text)] hover:bg-[var(--skin-accent)] hover:text-[var(--skin-accent-contrast)]"
                  : "border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] text-[var(--skin-muted)] hover:text-[var(--skin-text)]"
              }`}
            >
              <PowerOff className="h-2.5 w-2.5" />
              <span>All Out</span>
            </button>

            <button
              type="button"
              data-testid="controller-reset-grid-btn"
              onClick={handleResetGrid}
              title={
                lang === "id"
                  ? "Kembalikan posisi petak panel ke default"
                  : "Reset controller panel grid positions"
              }
              className="inline-flex items-center gap-1 rounded border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] px-1.5 py-0.5 text-[9.5px] font-medium text-[var(--skin-muted)] hover:text-[var(--skin-text)] whitespace-nowrap transition-colors"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              <span className="hidden md:inline">Reset Grid</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Dynamic Gridded Controller Workspace */}
      <div
        ref={layoutContainerRef}
        className="relative flex flex-1 flex-col min-h-0 overflow-y-auto lg:overflow-hidden p-1.5 gap-1.5"
      >
        {/* 10-Zone Gridded Snap Overlay ("petak-petak") shown whenever ANY panel is dragged */}
        {draggingPanelId && (
          <div
            data-testid="controller-grid-drop-overlay"
            className="pointer-events-none absolute inset-0 z-30 flex flex-col gap-1.5 bg-[var(--skin-bg)]/85 p-2 backdrop-blur-[2px]"
          >
            {renderDropPetakBox(
              "top-bar",
              lang === "id" ? "Petak Atas Penuh" : "Top Full Width",
              lang === "id" ? "Menyamping penuh" : "Horizontal bar",
              "h-14 shrink-0"
            )}

            <div className="flex flex-1 min-h-0 gap-1.5">
              {renderDropPetakBox(
                "left-full",
                lang === "id" ? "Kiri Penuh" : "Left Full",
                lang === "id" ? "Penuh sampai bawah" : "Full height",
                "w-28 shrink-0"
              )}

              <div className="flex flex-1 flex-col gap-1.5 min-w-0">
                <div className="grid flex-1 min-h-0 grid-cols-[120px_minmax(0,1fr)_88px_minmax(0,1fr)_120px] gap-1.5">
                  {renderDropPetakBox(
                    "monitors-left",
                    lang === "id" ? "Kiri Monitor" : "Monitors Left",
                    lang === "id" ? "Setinggi monitor" : "Monitor height"
                  )}
                  {renderDropPetakBox(
                    "monitors-1",
                    lang === "id" ? "Monitor 1" : "Monitor 1",
                    lang === "id" ? "Petak monitor kiri" : "Left slot"
                  )}
                  {renderDropPetakBox(
                    "monitors-center",
                    lang === "id" ? "Tengah" : "Center",
                    lang === "id" ? "Petak tengah" : "Deck slot"
                  )}
                  {renderDropPetakBox(
                    "monitors-2",
                    lang === "id" ? "Monitor 2" : "Monitor 2",
                    lang === "id" ? "Petak monitor kanan" : "Right slot"
                  )}
                  {renderDropPetakBox(
                    "monitors-right",
                    lang === "id" ? "Kanan Monitor" : "Monitors Right",
                    lang === "id" ? "Setinggi monitor" : "Monitor height"
                  )}
                </div>

                {renderDropPetakBox(
                  "dock-main",
                  lang === "id" ? "Area Bawah Utama" : "Main Bottom Area",
                  lang === "id" ? "Petak Dock utama" : "Primary dock slot",
                  "h-28 shrink-0"
                )}
              </div>

              {renderDropPetakBox(
                "right-full",
                lang === "id" ? "Kanan Penuh" : "Right Full",
                lang === "id" ? "Penuh sampai bawah" : "Full height",
                "w-28 shrink-0"
              )}
            </div>

            {renderDropPetakBox(
              "bottom-bar",
              lang === "id" ? "Petak Bawah Penuh" : "Bottom Full Width",
              lang === "id" ? "Menyamping penuh" : "Horizontal bar",
              "h-14 shrink-0"
            )}
          </div>
        )}

        {/* TOP BAR HORIZONTAL SLOT */}
        {topBarPanel && (
          <>
            <div
              data-testid="grid-slot-top-bar"
              className="shrink-0 min-h-0"
              style={isDesktop ? { height: `${barHeightPx}px` } : undefined}
            >
              {renderPanelById(topBarPanel, "top-bar")}
            </div>
            <div
              role="separator"
              aria-orientation="horizontal"
              aria-label="Resize Top Bar height"
              onPointerDown={(e) => {
                if (!isDesktop) return;
                e.preventDefault();
                setResizingTarget("top-bar");
              }}
              onDoubleClick={() => setBarHeightPx(DEFAULT_BAR_H_PX)}
              className="hidden lg:flex h-1.5 shrink-0 cursor-row-resize items-center justify-center rounded bg-[var(--skin-border)]/40 hover:bg-[var(--skin-accent)]/40"
            >
              <div className="h-0.5 w-12 rounded-full bg-[var(--skin-muted)]/60" />
            </div>
          </>
        )}

        {/* MIDDLE FULL-HEIGHT SHELL: Optional Left-Full + Center Monitors/Dock + Optional Right-Full */}
        <div className="flex flex-1 min-h-0 flex-col lg:flex-row gap-1.5 overflow-y-auto lg:overflow-hidden">
          {leftFullPanel && (
            <>
              <div
                data-testid="grid-slot-left-full"
                className="shrink-0 min-h-[160px] lg:min-h-0"
                style={
                  isDesktop
                    ? {
                        width:
                          leftFullPanel === "overlay-deck"
                            ? "92px"
                            : `${leftColWidthPx}px`,
                      }
                    : undefined
                }
              >
                {renderPanelById(leftFullPanel, "left-full")}
              </div>
              <div
                role="separator"
                tabIndex={0}
                aria-orientation="vertical"
                aria-label="Resize left edge panel"
                data-testid="controller-sidebar-resizer"
                onPointerDown={(e) => {
                  if (!isDesktop) return;
                  e.preventDefault();
                  setResizingTarget("left-full");
                }}
                onDoubleClick={() => setLeftColWidthPx(DEFAULT_SIDE_PX)}
                className="hidden lg:flex w-1.5 shrink-0 cursor-col-resize items-center justify-center rounded bg-[var(--skin-border)]/40 hover:bg-[var(--skin-accent)]/40"
              >
                <div className="h-12 w-0.5 rounded-full bg-[var(--skin-muted)]/60" />
              </div>
            </>
          )}

          {/* CENTER AREA: Monitors Row (monitor-height aligned!) + Main Dock Slot */}
          <div
            ref={splitContainerRef}
            className={`flex flex-1 min-w-0 min-h-0 gap-1.5 overflow-y-auto lg:overflow-hidden ${
              dockCollapsed && isDesktop && dockMainPanel === "dock"
                ? "flex-row"
                : "flex-col"
            }`}
          >
            {monitorsRowSpec.slots.length > 0 && (
              <div
                data-testid="controller-monitors-pane"
                style={
                  isDesktop
                    ? {
                        ...(dockCollapsed && dockMainPanel === "dock"
                          ? { height: "100%", flex: "1 1 0%" }
                          : dockMainPanel
                            ? { height: `${monitorSplitPct}%` }
                            : { flex: "1 1 0%" }),
                        gridTemplateColumns: monitorsRowSpec.gridTemplateColumns,
                      }
                    : undefined
                }
                className="grid shrink-0 grid-cols-1 gap-1.5 min-h-[175px]"
              >
                {monitorsRowSpec.slots.map((slotItem) => (
                  <div
                    key={slotItem.zone}
                    data-testid={`grid-slot-${slotItem.zone}`}
                    className="min-h-0 min-w-0 h-full"
                  >
                    {renderPanelById(slotItem.panelId, slotItem.zone)}
                  </div>
                ))}
              </div>
            )}

            {monitorsRowSpec.slots.length > 0 &&
              dockMainPanel &&
              !(dockCollapsed && dockMainPanel === "dock") && (
                <div
                  role="separator"
                  tabIndex={0}
                  aria-orientation="horizontal"
                  aria-label="Resize monitors and dock"
                  data-testid="controller-split-resizer"
                  onPointerDown={(e) => {
                    if (!isDesktop) return;
                    e.preventDefault();
                    setResizingTarget("split");
                  }}
                  onDoubleClick={() => setMonitorSplitPct(DEFAULT_SPLIT_PCT)}
                  className="hidden lg:flex h-1.5 shrink-0 cursor-row-resize items-center justify-center rounded bg-[var(--skin-border)]/40 hover:bg-[var(--skin-accent)]/40"
                >
                  <div className="h-0.5 w-14 rounded-full bg-[var(--skin-muted)]/60" />
                </div>
              )}

            {dockMainPanel && (
              <div
                data-testid="grid-slot-dock-main"
                className={
                  dockCollapsed && dockMainPanel === "dock"
                    ? "flex shrink-0"
                    : "flex flex-1 min-h-0 min-w-0 flex-col"
                }
              >
                {renderPanelById(dockMainPanel, "dock-main")}
              </div>
            )}
          </div>

          {rightFullPanel && (
            <>
              <div
                role="separator"
                tabIndex={0}
                aria-orientation="vertical"
                aria-label="Resize right edge panel"
                onPointerDown={(e) => {
                  if (!isDesktop) return;
                  e.preventDefault();
                  setResizingTarget("right-full");
                }}
                onDoubleClick={() => setRightColWidthPx(DEFAULT_SIDE_PX)}
                className="hidden lg:flex w-1.5 shrink-0 cursor-col-resize items-center justify-center rounded bg-[var(--skin-border)]/40 hover:bg-[var(--skin-accent)]/40"
              >
                <div className="h-12 w-0.5 rounded-full bg-[var(--skin-muted)]/60" />
              </div>
              <div
                data-testid="grid-slot-right-full"
                className="shrink-0 min-h-[160px] lg:min-h-0"
                style={
                  isDesktop
                    ? {
                        width:
                          rightFullPanel === "overlay-deck"
                            ? "92px"
                            : `${rightColWidthPx}px`,
                      }
                    : undefined
                }
              >
                {renderPanelById(rightFullPanel, "right-full")}
              </div>
            </>
          )}
        </div>

        {/* BOTTOM BAR HORIZONTAL SLOT */}
        {bottomBarPanel && (
          <>
            <div
              role="separator"
              aria-orientation="horizontal"
              aria-label="Resize Bottom Bar height"
              onPointerDown={(e) => {
                if (!isDesktop) return;
                e.preventDefault();
                setResizingTarget("bottom-bar");
              }}
              onDoubleClick={() => setBarHeightPx(DEFAULT_BAR_H_PX)}
              className="hidden lg:flex h-1.5 shrink-0 cursor-row-resize items-center justify-center rounded bg-[var(--skin-border)]/40 hover:bg-[var(--skin-accent)]/40"
            >
              <div className="h-0.5 w-12 rounded-full bg-[var(--skin-muted)]/60" />
            </div>
            <div
              data-testid="grid-slot-bottom-bar"
              className="shrink-0 min-h-0"
              style={isDesktop ? { height: `${barHeightPx}px` } : undefined}
            >
              {renderPanelById(bottomBarPanel, "bottom-bar")}
            </div>
          </>
        )}
      </div>

      {/* Compact Monochrome Footer */}
      <footer className="flex h-6 shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--skin-border)] bg-[var(--skin-header-bg)] px-2 text-[9.5px] text-[var(--skin-muted)]">
        <div className="flex flex-wrap items-center gap-1.5 font-mono tabular-nums">
          <span className="font-semibold text-[var(--skin-text)]">
            1920×1080p60 Transparent
          </span>
          <span>·</span>
          <span>{dockTemplates.length} Dock Inputs</span>
          <span>·</span>
          <span className={activeLiveCount > 0 ? "text-[var(--skin-text)] font-semibold" : ""}>
            {activeLiveCount} Overlay{activeLiveCount === 1 ? "" : "s"} Live
          </span>
          <span>·</span>
          <span>OCR Auto-Sync: {controller.autoSyncOcr ? "ON" : "OFF"}</span>
        </div>
        <div className="flex items-center gap-1.5 font-mono tabular-nums">
          <span>Monitors: {Math.round(monitorSplitPct)}%</span>
          <span>·</span>
          <span>
            LAN: {activeHost}:{activePort}
          </span>
          <span>·</span>
          <span>Session: {rawSessionId}</span>
        </div>
      </footer>

      {/* Live Web Out Monitor Modal */}
      {webOutModalOpen && (
        <div
          data-testid="webout-preview-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Live Web Out Preview"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-6 backdrop-blur-xs"
        >
          <div
            style={panelFrameStyle}
            className="flex w-full max-w-5xl flex-col overflow-hidden rounded-lg border border-[var(--skin-border)] text-[var(--skin-text)] shadow-2xl"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--skin-border)] bg-[var(--skin-header-bg)] px-3 py-2">
              <div className="flex items-center gap-2 min-w-0">
                <Radio className="h-3.5 w-3.5 text-[var(--skin-accent)] shrink-0" />
                <span className="text-xs font-semibold truncate">
                  Web Out Live Monitor ({rawSessionId})
                </span>
                <span
                  className={`rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-semibold ${
                    activeLiveCount > 0
                      ? "border-[var(--skin-accent)] bg-[var(--skin-accent)] text-[var(--skin-accent-contrast)]"
                      : "border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] text-[var(--skin-muted)]"
                  }`}
                >
                  {activeLiveCount > 0 ? `ON AIR · ${activeLiveCount} LIVE` : "STANDBY"}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {activeLiveCount === 0 && (
                  <button
                    type="button"
                    data-testid="webout-modal-go-live-btn"
                    onClick={handleQuickDemoLive}
                    className="inline-flex items-center gap-1 rounded border border-[var(--skin-accent)] bg-[var(--skin-accent)] px-2 py-1 text-[10px] font-semibold text-[var(--skin-accent-contrast)] hover:opacity-90"
                  >
                    <Play className="h-3 w-3 fill-current" />
                    <span>
                      {lang === "id" ? "Tampilkan Overlay Live" : "Take Scoreboard Live"}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleCopyWebOut(webOutUrl)}
                  className="inline-flex items-center gap-1 rounded border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] px-2 py-1 text-[10px] font-medium text-[var(--skin-text)] hover:bg-[var(--skin-accent)] hover:text-[var(--skin-accent-contrast)]"
                >
                  {copiedUrl ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedUrl ? t.copied : t.copyUrl}</span>
                </button>
                <a
                  href={openWebOutHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] px-2 py-1 text-[10px] font-medium text-[var(--skin-text)] hover:bg-[var(--skin-accent)] hover:text-[var(--skin-accent-contrast)]"
                >
                  <ExternalLink className="h-3 w-3" />
                  <span>{t.openInNewTab}</span>
                </a>
                <button
                  type="button"
                  aria-label="Close Web Out Preview"
                  onClick={() => setWebOutModalOpen(false)}
                  className="rounded border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] p-1 text-[var(--skin-muted)] hover:text-[var(--skin-text)]"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="border-b border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] px-3 py-1.5 font-mono text-[10px] text-[var(--skin-muted)] flex flex-wrap items-center justify-between gap-2">
              <span className="truncate">OBS / vMix Browser Source URL: {webOutUrl}</span>
              <span>1920×1080p Alpha Transparent</span>
            </div>

            <div
              className="relative aspect-video w-full overflow-hidden bg-zinc-950"
              style={{
                backgroundImage: checkerboardBg,
                backgroundSize: "20px 20px",
              }}
            >
              <iframe
                data-testid="webout-preview-iframe"
                title="Web Out Live Preview"
                src={openWebOutHref}
                className="h-full w-full border-0 bg-transparent"
              />
              {activeLiveCount === 0 && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="rounded-md border border-[var(--skin-border)] bg-[var(--skin-header-bg)]/90 px-4 py-2 text-center text-[11px] text-[var(--skin-text)] shadow-lg">
                    {lang === "id"
                      ? "Output transparan aktif — tekan IN 1..8 atau tombol Tampilkan Overlay Live di atas."
                      : "Transparent output active — press IN 1..8 or Take Scoreboard Live above."}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
