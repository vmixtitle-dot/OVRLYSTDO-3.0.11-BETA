import type { TitleEditorDockZone } from "../types";

export type ControllerPanelId =
  | "ocr-sync"
  | "title-editor"
  | "preview-monitor"
  | "overlay-deck"
  | "program-monitor"
  | "dock";

export type ControllerGridZone =
  | "top-bar"
  | "bottom-bar"
  | "left-full"
  | "right-full"
  | "monitors-left"
  | "monitors-1"
  | "monitors-center"
  | "monitors-2"
  | "monitors-right"
  | "dock-main";

export type ControllerZoneOrientation =
  | "horizontal"
  | "vertical-full"
  | "vertical-monitor"
  | "monitor-slot"
  | "dock";

export type ControllerGridLayout = Record<ControllerPanelId, ControllerGridZone>;

export const ALL_CONTROLLER_PANELS: readonly ControllerPanelId[] = [
  "ocr-sync",
  "title-editor",
  "preview-monitor",
  "overlay-deck",
  "program-monitor",
  "dock",
] as const;

export const ALL_CONTROLLER_GRID_ZONES: readonly ControllerGridZone[] = [
  "top-bar",
  "bottom-bar",
  "left-full",
  "right-full",
  "monitors-left",
  "monitors-1",
  "monitors-center",
  "monitors-2",
  "monitors-right",
  "dock-main",
] as const;

export const DEFAULT_CONTROLLER_GRID_LAYOUT: ControllerGridLayout = {
  "ocr-sync": "left-full",
  "title-editor": "monitors-right",
  "preview-monitor": "monitors-1",
  "overlay-deck": "monitors-center",
  "program-monitor": "monitors-2",
  dock: "dock-main",
};

export function isValidControllerPanelId(val: unknown): val is ControllerPanelId {
  return (
    typeof val === "string" &&
    (ALL_CONTROLLER_PANELS as readonly string[]).includes(val)
  );
}

export function isValidControllerGridZone(val: unknown): val is ControllerGridZone {
  return (
    typeof val === "string" &&
    (ALL_CONTROLLER_GRID_ZONES as readonly string[]).includes(val)
  );
}

export function getZoneOrientation(
  zone: ControllerGridZone
): ControllerZoneOrientation {
  switch (zone) {
    case "top-bar":
    case "bottom-bar":
      return "horizontal";
    case "left-full":
    case "right-full":
      return "vertical-full";
    case "monitors-left":
    case "monitors-right":
      return "vertical-monitor";
    case "monitors-1":
    case "monitors-center":
    case "monitors-2":
      return "monitor-slot";
    case "dock-main":
    default:
      return "dock";
  }
}

export function getPanelAtZone(
  layout: ControllerGridLayout,
  zone: ControllerGridZone
): ControllerPanelId | null {
  for (const panelId of ALL_CONTROLLER_PANELS) {
    if (layout[panelId] === zone) return panelId;
  }
  return null;
}

export function moveOrSwapPanelInGrid(
  layout: ControllerGridLayout,
  panelId: ControllerPanelId,
  targetZone: ControllerGridZone
): ControllerGridLayout {
  const currentZone = layout[panelId];
  if (currentZone === targetZone) return layout;

  const occupant = getPanelAtZone(layout, targetZone);
  const next: ControllerGridLayout = { ...layout };
  next[panelId] = targetZone;
  if (occupant && occupant !== panelId) {
    next[occupant] = currentZone;
  }
  return next;
}

export function normalizeControllerGridLayout(
  saved?: Partial<Record<string, unknown>> | null,
  legacyTitleZone?: TitleEditorDockZone
): ControllerGridLayout {
  const result: Partial<ControllerGridLayout> = {};
  const usedZones = new Set<ControllerGridZone>();

  if (saved && typeof saved === "object") {
    for (const panelId of ALL_CONTROLLER_PANELS) {
      const candidate = saved[panelId];
      if (isValidControllerGridZone(candidate) && !usedZones.has(candidate)) {
        result[panelId] = candidate;
        usedZones.add(candidate);
      }
    }
  } else if (legacyTitleZone && isValidControllerGridZone(legacyTitleZone)) {
    // Respect legacy titleEditorDockZone when migrating old saves
    const migrated = moveOrSwapPanelInGrid(
      DEFAULT_CONTROLLER_GRID_LAYOUT,
      "title-editor",
      legacyTitleZone
    );
    return migrated;
  }

  for (const panelId of ALL_CONTROLLER_PANELS) {
    if (result[panelId]) continue;
    const preferred = DEFAULT_CONTROLLER_GRID_LAYOUT[panelId];
    if (!usedZones.has(preferred)) {
      result[panelId] = preferred;
      usedZones.add(preferred);
      continue;
    }
    const fallbackZone = ALL_CONTROLLER_GRID_ZONES.find((z) => !usedZones.has(z));
    if (fallbackZone) {
      result[panelId] = fallbackZone;
      usedZones.add(fallbackZone);
    }
  }

  return result as ControllerGridLayout;
}

export function getMonitorSlotTrackSize(
  panelId: ControllerPanelId,
  zone: ControllerGridZone,
  sidePanelWidthPx: number
): string {
  if (zone === "monitors-left" || zone === "monitors-right") {
    if (panelId === "overlay-deck") return "84px";
    return `${Math.round(sidePanelWidthPx)}px`;
  }
  if (panelId === "overlay-deck") {
    return "76px";
  }
  if (panelId === "preview-monitor" || panelId === "program-monitor") {
    return "minmax(0, 1fr)";
  }
  if (panelId === "dock") {
    return "minmax(240px, 1.1fr)";
  }
  return `minmax(200px, ${Math.round(sidePanelWidthPx)}px)`;
}

export function resolveMonitorsRowTemplate(
  layout: ControllerGridLayout,
  sidePanelWidthPx: number
): {
  slots: Array<{ zone: ControllerGridZone; panelId: ControllerPanelId; track: string }>;
  gridTemplateColumns: string;
} {
  const orderedZones: ControllerGridZone[] = [
    "monitors-left",
    "monitors-1",
    "monitors-center",
    "monitors-2",
    "monitors-right",
  ];
  const slots: Array<{ zone: ControllerGridZone; panelId: ControllerPanelId; track: string }> = [];
  for (const z of orderedZones) {
    const p = getPanelAtZone(layout, z);
    if (p) {
      slots.push({
        zone: z,
        panelId: p,
        track: getMonitorSlotTrackSize(p, z, sidePanelWidthPx),
      });
    }
  }
  return {
    slots,
    gridTemplateColumns:
      slots.length > 0 ? slots.map((s) => s.track).join(" ") : "minmax(0, 1fr)",
  };
}
