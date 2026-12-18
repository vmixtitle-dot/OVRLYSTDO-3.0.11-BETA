import test from "node:test";
import assert from "node:assert/strict";
import {
  ALL_CONTROLLER_GRID_ZONES,
  ALL_CONTROLLER_PANELS,
  DEFAULT_CONTROLLER_GRID_LAYOUT,
  getPanelAtZone,
  getZoneOrientation,
  moveOrSwapPanelInGrid,
  normalizeControllerGridLayout,
  resolveMonitorsRowTemplate,
} from "./controllerGrid";

test("default controller grid layout assigns every panel cleanly without collisions", () => {
  const zones = new Set(Object.values(DEFAULT_CONTROLLER_GRID_LAYOUT));
  assert.equal(zones.size, ALL_CONTROLLER_PANELS.length);
  assert.equal(DEFAULT_CONTROLLER_GRID_LAYOUT["ocr-sync"], "left-full");
  assert.equal(DEFAULT_CONTROLLER_GRID_LAYOUT["title-editor"], "monitors-right");
  assert.equal(DEFAULT_CONTROLLER_GRID_LAYOUT["preview-monitor"], "monitors-1");
  assert.equal(DEFAULT_CONTROLLER_GRID_LAYOUT["overlay-deck"], "monitors-center");
  assert.equal(DEFAULT_CONTROLLER_GRID_LAYOUT["program-monitor"], "monitors-2");
  assert.equal(DEFAULT_CONTROLLER_GRID_LAYOUT.dock, "dock-main");
});

test("moveOrSwapPanelInGrid moves panels to empty petak zones and swaps when occupied", () => {
  // Move dock into empty top-bar -> horizontal bar
  const movedTop = moveOrSwapPanelInGrid(
    DEFAULT_CONTROLLER_GRID_LAYOUT,
    "dock",
    "top-bar"
  );
  assert.equal(movedTop.dock, "top-bar");
  assert.equal(getPanelAtZone(movedTop, "dock-main"), null);
  assert.equal(getPanelAtZone(movedTop, "top-bar"), "dock");

  // Move preview-monitor onto occupied right-full (empty) -> preview-monitor goes right-full
  const movedRight = moveOrSwapPanelInGrid(
    movedTop,
    "preview-monitor",
    "right-full"
  );
  assert.equal(movedRight["preview-monitor"], "right-full");

  // Swap program-monitor (at monitors-2) with title-editor (at monitors-right)
  const swapped = moveOrSwapPanelInGrid(
    movedRight,
    "program-monitor",
    "monitors-right"
  );
  assert.equal(swapped["program-monitor"], "monitors-right");
  assert.equal(swapped["title-editor"], "monitors-2");

  // No duplicate zones ever
  assert.equal(new Set(Object.values(swapped)).size, ALL_CONTROLLER_PANELS.length);
});

test("getZoneOrientation classifies horizontal, full-height, monitor-height, and dock zones", () => {
  assert.equal(getZoneOrientation("top-bar"), "horizontal");
  assert.equal(getZoneOrientation("bottom-bar"), "horizontal");
  assert.equal(getZoneOrientation("left-full"), "vertical-full");
  assert.equal(getZoneOrientation("right-full"), "vertical-full");
  assert.equal(getZoneOrientation("monitors-left"), "vertical-monitor");
  assert.equal(getZoneOrientation("monitors-right"), "vertical-monitor");
  assert.equal(getZoneOrientation("monitors-1"), "monitor-slot");
  assert.equal(getZoneOrientation("monitors-center"), "monitor-slot");
  assert.equal(getZoneOrientation("monitors-2"), "monitor-slot");
  assert.equal(getZoneOrientation("dock-main"), "dock");
  assert.equal(ALL_CONTROLLER_GRID_ZONES.length, 10);
});

test("normalizeControllerGridLayout deduplicates invalid/colliding saved layouts", () => {
  const broken = {
    "ocr-sync": "top-bar",
    "title-editor": "top-bar", // duplicate collision
    dock: "unknown-zone",
  };
  const normalized = normalizeControllerGridLayout(broken);
  assert.equal(normalized["ocr-sync"], "top-bar");
  assert.equal(new Set(Object.values(normalized)).size, ALL_CONTROLLER_PANELS.length);

  const migrated = normalizeControllerGridLayout(null, "left-full");
  assert.equal(migrated["title-editor"], "left-full");
  assert.equal(migrated["ocr-sync"], "monitors-right");
});

test("resolveMonitorsRowTemplate computes dynamic column tracks for active monitor-row panels", () => {
  const row = resolveMonitorsRowTemplate(DEFAULT_CONTROLLER_GRID_LAYOUT, 260);
  assert.deepEqual(
    row.slots.map((s) => `${s.zone}:${s.panelId}`),
    [
      "monitors-1:preview-monitor",
      "monitors-center:overlay-deck",
      "monitors-2:program-monitor",
      "monitors-right:title-editor",
    ]
  );
  assert.equal(
    row.gridTemplateColumns,
    "minmax(0, 1fr) 76px minmax(0, 1fr) 260px"
  );
});
