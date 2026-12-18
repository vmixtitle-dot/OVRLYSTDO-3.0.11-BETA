import test from "node:test";
import assert from "node:assert/strict";
import {
  buildBindingContext,
  buildCssClipPath,
  computeElementAnimationValues,
  createDefaultControllerState,
  createOverlayElement,
  createStarterOverlayTemplates,
  findTemplateTickerElements,
  getDefaultShapePoints,
  hasCustomPolygonPoints,
  hasTickerElement,
  resolveOverlayElementText,
  resolvePrimaryTickerElement,
} from "./overlayEngine";
import type { BroadcastState } from "../types";

const MOCK_STATE: BroadcastState = {
  sessionId: "live",
  sport: "basketball",
  homeName: "TIGERS",
  homeCode: "TGR",
  homeColor: "#dc2626",
  awayName: "SHARKS",
  awayCode: "SHK",
  awayColor: "#2563eb",
  homeScore: "92",
  awayScore: "88",
  clock: "02:14",
  shotClock: "11",
  period: "4",
  homeFouls: "4",
  awayFouls: "3",
  roiValues: {
    homeScore: "92",
    awayScore: "88",
    clock: "02:14",
    shotClock: "11",
    period: "4",
    customStat: "77",
  },
  overlayTheme: "broadcast",
  showShotClock: true,
  showFouls: true,
  showPeriod: true,
  updatedAt: 1000,
};

test("resolveOverlayElementText binds standard and custom OCR fields with overrides", () => {
  const ctx = buildBindingContext(MOCK_STATE, { homeScore: "95" });
  const el = createOverlayElement("text", {
    text: "{{homeName}} {{homeScore}} - {{awayScore}} ({{customStat}})",
  });
  assert.equal(resolveOverlayElementText(el, ctx), "TIGERS 95 - 88 (77)");
});

test("editable polygon shape points produce custom CSS clip-path when reshaped", () => {
  const rect = createOverlayElement("rect");
  assert.equal(hasCustomPolygonPoints(rect.points), false);
  const reshaped = {
    ...rect,
    points: [
      { x: 10, y: 0 },
      { x: 100, y: 0 },
      { x: 90, y: 100 },
      { x: 0, y: 100 },
    ],
  };
  assert.equal(hasCustomPolygonPoints(reshaped.points), true);
  assert.equal(
    buildCssClipPath(reshaped),
    "polygon(10% 0%, 100% 0%, 90% 100%, 0% 100%)"
  );
  assert.equal(getDefaultShapePoints("triangle").length, 3);
});

test("computeElementAnimationValues interpolates timeline delay & duration for In and Out", () => {
  const el = createOverlayElement("rect", {
    animIn: {
      transition: "fly",
      delay: 0.5,
      duration: 1.0,
      easing: "linear",
      direction: "left",
      reverse: false,
    },
    animOut: {
      transition: "fade",
      delay: 0.2,
      duration: 0.8,
      easing: "linear",
      direction: "center",
      reverse: false,
    },
  });

  const beforeIn = computeElementAnimationValues(el, "in", 0.25);
  assert.equal(beforeIn.opacity, 0);
  assert.ok(beforeIn.transform.includes("translate3d(-140.00%, 0.00%, 0)"));

  const midIn = computeElementAnimationValues(el, "in", 1.0);
  assert.equal(midIn.opacity, 1);
  assert.ok(midIn.transform.includes("translate3d(-70.00%, 0.00%, 0)"));

  const endIn = computeElementAnimationValues(el, "in", 1.5);
  assert.ok(endIn.transform.includes("translate3d(0.00%, 0.00%, 0)"));

  const midOut = computeElementAnimationValues(el, "out", 0.6);
  assert.ok(Math.abs(midOut.opacity - 0.5) < 0.02);
});

test("starter templates and 8-slot Overlay Controller initialize cleanly with empty Dock", () => {
  const templates = createStarterOverlayTemplates();
  assert.ok(templates.length >= 4);
  const ctrl = createDefaultControllerState(templates, "live");
  assert.equal(ctrl.slots.length, 8);
  assert.equal(ctrl.slots[0].isLive, false);
  assert.equal(ctrl.slots[0].templateId, null);
  assert.equal(ctrl.previewTemplateId, null);
  assert.deepEqual(ctrl.dockTemplateIds, []);
  assert.equal(ctrl.titleEditorDockZone, "monitors-right");
  assert.equal(ctrl.autoSyncOcr, true);
});

test("computeElementAnimationValues supports multi-slot stacking and extended GT transitions", async () => {
  const { computeDraggedAnimationTiming } = await import("./overlayEngine");

  const el = createOverlayElement("rect", { id: "slot-el" });
  const splitRes = computeElementAnimationValues(el, "in", 0.5, {
    storyboard: "TransitionIn",
    slotAnimations: [
      {
        id: "s1",
        elementId: "slot-el",
        storyboard: "TransitionIn",
        slot: 1,
        transition: "split",
        delay: 0,
        duration: 1.0,
        easing: "linear",
        direction: "left",
        reverse: false,
      },
      {
        id: "s2",
        elementId: "slot-el",
        storyboard: "TransitionIn",
        slot: 2,
        transition: "fade",
        delay: 0,
        duration: 1.0,
        easing: "linear",
        direction: "center",
        reverse: false,
      },
    ],
  });
  assert.equal(splitRes.extraClip, "inset(0% 25% 0% 25%)");
  assert.equal(splitRes.opacity, 0.5);

  const clockRes = computeElementAnimationValues(el, "in", 0.3, {
    storyboard: "TransitionIn",
    slotAnimations: [
      {
        id: "s3",
        elementId: "slot-el",
        storyboard: "TransitionIn",
        slot: 1,
        transition: "clock",
        delay: 0,
        duration: 1.0,
        easing: "linear",
        direction: "center",
        reverse: false,
      },
    ],
  });
  assert.ok(clockRes.extraClip?.startsWith("polygon("));

  const moved = computeDraggedAnimationTiming("move", 0.2, 0.5, 0.3);
  assert.deepEqual(moved, { delay: 0.5, duration: 0.5 });

  const resizedLeft = computeDraggedAnimationTiming("resize-left", 0.4, 0.6, -0.2);
  assert.deepEqual(resizedLeft, { delay: 0.2, duration: 0.8 });

  const resizedRight = computeDraggedAnimationTiming("resize-right", 0.4, 0.6, 0.25);
  assert.deepEqual(resizedRight, { delay: 0.4, duration: 0.85 });
});

test("reorderOverlayElements, isTextLikeElementType, credit roll, and MS Word text formatting work cleanly", async () => {
  const {
    formatElementDisplayText,
    isTextLikeElementType,
    reorderOverlayElements,
  } = await import("./overlayEngine");

  assert.equal(isTextLikeElementType("text"), true);
  assert.equal(isTextLikeElementType("ticker"), true);
  assert.equal(isTextLikeElementType("credit"), true);
  assert.equal(isTextLikeElementType("rect"), false);

  const a = createOverlayElement("rect", { id: "el-a", name: "Layer A" });
  const b = createOverlayElement("text", { id: "el-b", name: "Layer B" });
  const c = createOverlayElement("credit", { id: "el-c", name: "Credit Roll" });
  assert.equal(c.tickerDirection, "up");
  assert.ok((c.text || "").includes("\n"));

  const movedDown = reorderOverlayElements([a, b, c], 0, 2);
  assert.deepEqual(movedDown.map((e) => e.id), ["el-b", "el-c", "el-a"]);

  const movedUp = reorderOverlayElements(movedDown, 2, 0);
  assert.deepEqual(movedUp.map((e) => e.id), ["el-a", "el-b", "el-c"]);

  const { renameOverlayElement } = await import("./overlayEngine");
  const renamed = renameOverlayElement(movedUp, "el-a", "  Main Score Box  ");
  assert.equal(renamed[0].name, "Main Score Box");
  assert.equal(renameOverlayElement(renamed, "el-a", "   ")[0].name, "Main Score Box");

  const ctx = buildBindingContext(MOCK_STATE);
  const formatted = createOverlayElement("text", {
    text: "line one\n{{homeName}} win",
    listStyle: "number",
    textTransform: "capitalize",
  });
  assert.equal(formatElementDisplayText(formatted, ctx), "1. Line One\n2. TIGERS Win");
});

test("normalizeRotationDeg and crop clip-path helpers clamp and wrap cleanly", async () => {
  const {
    buildElementCropClipPath,
    hasElementCrop,
    normalizeElementCrop,
    normalizeRotationDeg,
  } = await import("./overlayEngine");

  assert.equal(normalizeRotationDeg(0), 0);
  assert.equal(normalizeRotationDeg(270), -90);
  assert.equal(normalizeRotationDeg(-270), 90);
  assert.equal(normalizeRotationDeg(375), 15);

  assert.equal(hasElementCrop(undefined), false);
  assert.equal(buildElementCropClipPath({ top: 0, right: 0, bottom: 0, left: 0 }), undefined);

  const clamped = normalizeElementCrop({ top: 12.34, right: 99, bottom: -5, left: 10 });
  assert.deepEqual(clamped, { top: 12.3, right: 45, bottom: 0, left: 10 });
  assert.equal(hasElementCrop(clamped), true);
  assert.equal(buildElementCropClipPath(clamped), "inset(12.3% 45% 0% 10%)");
});

test("Format, Effects, Styles, and Arrange pure helpers work accurately", async () => {
  const {
    alignElementOnStage,
    applyStylePresetToElement,
    buildStaticTransformCss,
    cropBoundsToEdges,
    cropEdgesToBounds,
    dockElementOnStage,
    reorderElementStep,
    resolveAnchorTransformOrigin,
  } = await import("./overlayEngine");

  assert.equal(resolveAnchorTransformOrigin("TopLeft"), "0% 0%");
  assert.equal(resolveAnchorTransformOrigin("BottomRight"), "100% 100%");
  assert.equal(resolveAnchorTransformOrigin(undefined), "50% 50%");

  const bounds = cropEdgesToBounds({ left: 10, top: 5, right: 15, bottom: 20 });
  assert.deepEqual(bounds, { x0: 10, y0: 5, x1: 85, y1: 80 });
  const edges = cropBoundsToEdges(bounds);
  assert.deepEqual(edges, { left: 10, top: 5, right: 15, bottom: 20 });

  const box = createOverlayElement("rect", { id: "box-1", x: 10, y: 10, w: 20, h: 10 });
  assert.deepEqual(alignElementOnStage(box, "center"), { x: 40 });
  assert.deepEqual(alignElementOnStage(box, "bottom"), { y: 90 });
  assert.deepEqual(dockElementOnStage(box, "fill"), { x: 0, y: 0, w: 100, h: 100 });
  assert.deepEqual(dockElementOnStage(box, "right"), { x: 80, y: 0, h: 100 });

  const elA = createOverlayElement("rect", { id: "a" });
  const elB = createOverlayElement("rect", { id: "b" });
  const elC = createOverlayElement("rect", { id: "c" });
  assert.deepEqual(reorderElementStep([elA, elB, elC], "a", "forward").map((e) => e.id), ["b", "a", "c"]);
  assert.deepEqual(reorderElementStep([elA, elB, elC], "a", "front").map((e) => e.id), ["b", "c", "a"]);
  assert.deepEqual(reorderElementStep([elA, elB, elC], "c", "back").map((e) => e.id), ["c", "a", "b"]);

  const styled = applyStylePresetToElement(box, "basic-cobalt-sheen");
  assert.equal(styled.strokeWidth, 2);
  assert.equal(styled.borderRadius, 2);

  const txEl = createOverlayElement("rect", {
    rotateX: 15,
    rotateY: -10,
    rotation: 20,
    skewX: 5,
    skewY: -3,
    flipH: true,
    flipV: false,
  });
  const tf = buildStaticTransformCss(txEl);
  assert.ok(tf.includes("perspective(900px)"));
  assert.ok(tf.includes("rotateX(15.0deg)"));
  assert.ok(tf.includes("rotateY(-10.0deg)"));
  assert.ok(tf.includes("skew(5.0deg, -3.0deg)"));
  assert.ok(tf.includes("scale(-1, 1)"));

  const { DESIGNER_STYLE_PRESETS, parseImportedTemplateJson } = await import("./overlayEngine");
  assert.equal(DESIGNER_STYLE_PRESETS.filter((p) => p.category === "Basic").length, 8);
  assert.equal(DESIGNER_STYLE_PRESETS.filter((p) => p.category === "Studio Monochrome").length, 8);

  const validTpl = parseImportedTemplateJson(
    JSON.stringify({ name: "My Bug", sport: "basketball", elements: [box] })
  );
  assert.ok(validTpl);
  assert.equal(validTpl?.name, "My Bug");
  assert.equal(validTpl?.elements.length, 1);
  assert.equal(parseImportedTemplateJson("{bad-json"), null);
  assert.equal(parseImportedTemplateJson(JSON.stringify({ name: "Missing elements" })), null);
});

test("extractTemplateEditableFields matches template text layers and supports live per-element overrides", async () => {
  const { extractTemplateEditableFields } = await import("./overlayEngine");

  const tpl = {
    id: "tpl-3-rows",
    name: "News Lower Third",
    sport: "general" as const,
    category: "News Package",
    width: 1920,
    height: 1080,
    updatedAt: 1000,
    elements: [
      createOverlayElement("rect", { id: "bg-box", name: "Panel" }),
      createOverlayElement("text", { id: "row-title", name: "Headline", text: "BREAKING NEWS" }),
      createOverlayElement("text", { id: "row-sub", name: "Description", text: "Live from Jakarta" }),
      createOverlayElement("text", { id: "row-score", name: "Score", text: "{{homeScore}}" }),
    ],
  };

  const initialFields = extractTemplateEditableFields(tpl, MOCK_STATE, {});
  assert.equal(initialFields.length, 3);
  assert.deepEqual(
    initialFields.map((f) => f.label),
    ["Headline", "Description", "Score"]
  );
  assert.equal(initialFields[0].value, "BREAKING NEWS");
  assert.equal(initialFields[2].value, "92");
  assert.equal(initialFields[0].isOverridden, false);

  const overrides = {
    "el:row-title": "SPECIAL REPORT",
    "el:row-sub": "Final Quarter Update",
    "el:row-score": "99",
  };
  const updatedFields = extractTemplateEditableFields(tpl, MOCK_STATE, overrides);
  assert.equal(updatedFields[0].value, "SPECIAL REPORT");
  assert.equal(updatedFields[0].isOverridden, true);
  assert.equal(updatedFields[1].value, "Final Quarter Update");
  assert.equal(updatedFields[2].value, "99");

  const ctx = buildBindingContext(MOCK_STATE, overrides);
  assert.equal(resolveOverlayElementText(tpl.elements[1], ctx), "SPECIAL REPORT");
  assert.equal(resolveOverlayElementText(tpl.elements[3], ctx), "99");
});

test("expanded template catalog ships 16+ templates across Sport, News, Lower Third, Timing, and Fullscreen tabs", async () => {
  const { normalizeTemplateCategory, TEMPLATE_CATEGORY_TABS } = await import("./templateCatalog");
  const templates = createStarterOverlayTemplates();
  assert.ok(templates.length >= 16);

  const expectedCategories = [
    "Sport Package",
    "News Package",
    "Lower Third",
    "Timing & Chrono",
    "Fullscreen & Ticker",
  ];
  for (const cat of expectedCategories) {
    assert.ok(
      TEMPLATE_CATEGORY_TABS.some((t) => t.id === cat),
      `Missing category tab: ${cat}`
    );
    assert.ok(
      templates.some((tpl) => normalizeTemplateCategory(tpl.category) === cat),
      `No template found for category: ${cat}`
    );
  }
});
test("addTemplateIdToDock, removeTemplateIdFromDock, and getTemplateStoryboardMaxDurationSec work cleanly", async () => {
  const {
    addTemplateIdToDock,
    getTemplateStoryboardMaxDurationSec,
    removeTemplateIdFromDock,
  } = await import("./overlayEngine");

  const templates = createStarterOverlayTemplates();
  let ctrl = createDefaultControllerState(templates, "live");
  ctrl = {
    ...ctrl,
    dockTemplateIds: addTemplateIdToDock(ctrl.dockTemplateIds, templates[0].id),
    previewTemplateId: templates[0].id,
    slots: ctrl.slots.map((s) =>
      s.slotIndex === 1 ? { ...s, templateId: templates[0].id, isLive: true } : s
    ),
  };
  assert.deepEqual(ctrl.dockTemplateIds, [templates[0].id]);
  assert.deepEqual(addTemplateIdToDock(ctrl.dockTemplateIds, templates[0].id), [templates[0].id]);

  const removed = removeTemplateIdFromDock(ctrl, templates[0].id);
  assert.deepEqual(removed.dockTemplateIds, []);
  assert.equal(removed.previewTemplateId, null);
  assert.equal(removed.slots[0].templateId, null);
  assert.equal(removed.slots[0].isLive, false);

  const dur = getTemplateStoryboardMaxDurationSec(templates[0], "TransitionIn");
  assert.ok(dur > 0.1);
});

test("extractTemplateEditableFields collects referencedKeys and resolveTargetRoiIdForTitleField resolves SyncOCR targets", async () => {
  const {
    extractTemplateEditableFields,
    resolveTargetRoiIdForTitleField,
  } = await import("./overlayEngine");

  const tpl = {
    id: "tpl-sync-check",
    name: "Sync Check",
    sport: "basketball" as const,
    category: "Sport Package",
    width: 1920,
    height: 1080,
    updatedAt: 1000,
    elements: [
      createOverlayElement("text", {
        id: "t1",
        name: "Home Score",
        text: "{{homeScore}}",
        bindingKey: "homeScore",
      }),
      createOverlayElement("text", {
        id: "t2",
        name: "Scoreline",
        text: "{{homeName}} {{homeScore}} - {{awayScore}}",
      }),
      createOverlayElement("text", {
        id: "t3",
        name: "Game Timer",
        text: "TIME {{clock}}",
      }),
      createOverlayElement("text", {
        id: "t4",
        name: "Bonus Stat",
        text: "{{custom_foul}}",
      }),
    ],
  };

  const fields = extractTemplateEditableFields(tpl, MOCK_STATE, {});
  assert.deepEqual(fields[0].referencedKeys, ["homeScore"]);
  assert.deepEqual(fields[1].referencedKeys, ["homeName", "homeScore", "awayScore"]);
  assert.deepEqual(fields[2].referencedKeys, ["clock"]);

  const rois = [
    { id: "homeScore", label: "Home Score", enabled: true },
    { id: "awayScore", label: "Away Score", enabled: true },
    { id: "clock", label: "Clock", enabled: true },
    { id: "custom_1", label: "Custom 1", enabled: true },
  ];
  const customNames = { custom_1: "Custom Foul" };

  assert.equal(resolveTargetRoiIdForTitleField(fields[0], rois, customNames), "homeScore");
  assert.equal(resolveTargetRoiIdForTitleField(fields[1], rois, customNames), "homeScore");
  assert.equal(resolveTargetRoiIdForTitleField(fields[2], rois, customNames), "clock");
  assert.equal(resolveTargetRoiIdForTitleField(fields[3], rois, customNames), "custom_1");
});

test("ticker template helpers detect ticker elements and resolve preferred ticker target", () => {
  const templates = createStarterOverlayTemplates();
  const basketball = templates.find((t) => t.id === "tpl-basketball-gt");
  const matchTicker = templates.find((t) => t.id === "tpl-match-ticker");
  const newsTicker = templates.find((t) => t.id === "tpl-news-headline-ticker");

  assert.equal(hasTickerElement(null), false);
  assert.equal(hasTickerElement(basketball), false);
  assert.equal(resolvePrimaryTickerElement(basketball), null);

  assert.equal(hasTickerElement(matchTicker), true);
  assert.equal(findTemplateTickerElements(matchTicker).length, 1);
  assert.equal(resolvePrimaryTickerElement(matchTicker)?.id, "ticker-txt");

  assert.equal(hasTickerElement(newsTicker), true);
  assert.equal(resolvePrimaryTickerElement(newsTicker)?.id, "nht-tick-txt");

  const multiTickerTpl = {
    ...matchTicker!,
    elements: [
      ...matchTicker!.elements,
      createOverlayElement("ticker", { id: "ticker-secondary", name: "Secondary Ticker" }),
    ],
  };
  assert.equal(findTemplateTickerElements(multiTickerTpl).length, 2);
  assert.equal(resolvePrimaryTickerElement(multiTickerTpl, "ticker-secondary")?.id, "ticker-secondary");
  assert.equal(resolvePrimaryTickerElement(multiTickerTpl, "non-existent")?.id, "ticker-txt");
});

