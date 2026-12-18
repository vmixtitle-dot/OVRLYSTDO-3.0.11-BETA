import test from "node:test";
import assert from "node:assert/strict";
import {
  buildOverlayOutHtml,
  computeTemplateStructureSignature,
  shouldAcceptIncomingController,
  shouldRetriggerSlotTransition,
} from "./overlayRendererHtml";
import type { OverlayTemplate } from "../types";

function makeMinimalTemplate(overrides: Partial<OverlayTemplate> = {}): OverlayTemplate {
  return {
    id: "tpl-scorebug",
    name: "Scorebug",
    sport: "basketball",
    category: "scoreboard",
    width: 1920,
    height: 1080,
    elements: [
      {
        id: "el-1",
        name: "Clock",
        type: "text",
        x: 10,
        y: 5,
        w: 15,
        h: 6,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        fillColor: "transparent",
        strokeColor: "transparent",
        strokeWidth: 0,
        borderRadius: 0,
        bindingKey: "clock",
        text: "10:00",
        animIn: {
          transition: "fade",
          delay: 0,
          duration: 0.45,
          easing: "cubic-out",
          direction: "center",
          reverse: false,
        },
        animOut: {
          transition: "fade",
          delay: 0,
          duration: 0.35,
          easing: "cubic-out",
          direction: "center",
          reverse: false,
        },
      },
    ],
    animations: [
      {
        id: "anim-in",
        elementId: "el-1",
        storyboard: "TransitionIn",
        slot: 1,
        transition: "fade",
        duration: 0.45,
        delay: 0,
        easing: "cubic-out",
        direction: "center",
        reverse: false,
      },
    ],
    keyframes: [],
    updatedAt: 1000,
    ...overrides,
  };
}

test("computeTemplateStructureSignature ignores updatedAt timestamps when visual structure matches", () => {
  const serverBootTpl = makeMinimalTemplate({ updatedAt: 1700000000001 });
  const clientBootTpl = makeMinimalTemplate({ updatedAt: 1700000005999 });
  assert.equal(
    computeTemplateStructureSignature(serverBootTpl),
    computeTemplateStructureSignature(clientBootTpl)
  );

  const modifiedTpl = makeMinimalTemplate({
    updatedAt: 1700000000001,
    elements: [
      {
        ...serverBootTpl.elements[0],
        x: 140,
      },
    ],
  });
  assert.notEqual(
    computeTemplateStructureSignature(serverBootTpl),
    computeTemplateStructureSignature(modifiedTpl)
  );
});

test("shouldAcceptIncomingController rejects stale non-zero updatedAt payloads", () => {
  assert.equal(shouldAcceptIncomingController(null, { updatedAt: 500 }), true);
  assert.equal(shouldAcceptIncomingController({ updatedAt: 1000 }, { updatedAt: 950 }), false);
  assert.equal(shouldAcceptIncomingController({ updatedAt: 1000 }, { updatedAt: 1000 }), true);
  assert.equal(shouldAcceptIncomingController({ updatedAt: 1000 }, { updatedAt: 1250 }), true);
  assert.equal(shouldAcceptIncomingController({ updatedAt: 1000 }, null), false);
});

test("shouldRetriggerSlotTransition only retriggers live slots on strictly newer trigger timestamps", () => {
  // Entering live triggers phaseChanged
  assert.deepEqual(shouldRetriggerSlotTransition(false, 1000, true, 2000), {
    phaseChanged: true,
    retriggered: false,
    shouldAnimate: true,
  });

  // Stale SSE/bootstrap payload arriving with older lastTriggeredAt while live must NOT retrigger
  assert.deepEqual(shouldRetriggerSlotTransition(true, 2000, true, 1500), {
    phaseChanged: false,
    retriggered: false,
    shouldAnimate: false,
  });

  // Identical trigger timestamp on OCR clock tick must NOT retrigger
  assert.deepEqual(shouldRetriggerSlotTransition(true, 2000, true, 2000), {
    phaseChanged: false,
    retriggered: false,
    shouldAnimate: false,
  });

  // Explicit Replay button bumps lastTriggeredAt forward while staying live -> retriggers
  assert.deepEqual(shouldRetriggerSlotTransition(true, 2000, true, 2500), {
    phaseChanged: false,
    retriggered: true,
    shouldAnimate: true,
  });

  // Taking slot OUT triggers phaseChanged
  assert.deepEqual(shouldRetriggerSlotTransition(true, 2500, false, 2600), {
    phaseChanged: true,
    retriggered: false,
    shouldAnimate: true,
  });
});

test("buildOverlayOutHtml uses single rAF loop, monotonic trigger check, and diffed text updates", () => {
  const html = buildOverlayOutHtml("live");
  assert.ok(html.includes("performance.now()"));
  assert.ok(html.includes("requestAnimationFrame(rafStep)"));
  assert.ok(!html.includes("setInterval(stepAnimations"), "Must not spawn extra rAF loops via setInterval");
  assert.ok(html.includes("nextTrig > existing.lastTriggeredAt"));
  assert.ok(html.includes("if (node.dataset.lastText !== nextTxt)"));
  assert.ok(html.includes("latestControllerUpdatedAt"));
  assert.ok(html.includes("preserveSettledLive"));
});

test("buildOverlayOutHtml starts ticker off-screen (padding-left 100%, flex-start) and runs smooth 60fps rAF compositor loop", () => {
  const html = buildOverlayOutHtml("live");
  assert.ok(html.includes('data-target-fps="60"'));
  assert.ok(html.includes(".ov-ticker-viewport"));
  assert.ok(html.includes("padding-left: 100%"));
  assert.ok(html.includes("animation: none;"));
  assert.ok(!html.includes("@keyframes tickerSlide"), "Ticker must not use CSS keyframes alongside 60fps rAF");
  assert.ok(html.includes('el.type === "ticker" ? "flex-start"'));
  assert.ok(html.includes('entry.el.querySelectorAll(".ov-ticker-track, .ov-credit-track")'));
  assert.ok(html.includes("applyScrollTransform"));
  assert.ok(html.includes("Math.max(3, Math.min(120, num))"));
  assert.ok(html.includes("anyActive || liveCount > 0"));
  assert.ok(html.includes("prevProgressByElId"));
});
