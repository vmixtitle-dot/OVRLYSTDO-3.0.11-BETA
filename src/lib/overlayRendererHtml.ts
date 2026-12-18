import type { OverlayControllerState, OverlayTemplate } from "../types";

export function computeTemplateStructureSignature(
  tpl: Pick<OverlayTemplate, "id" | "width" | "height" | "elements" | "animations" | "keyframes"> | null | undefined
): string {
  if (!tpl) return "none";
  return JSON.stringify({
    id: tpl.id,
    w: tpl.width,
    h: tpl.height,
    els: tpl.elements || [],
    anims: tpl.animations || [],
    kfs: tpl.keyframes || [],
  });
}

export function shouldAcceptIncomingController(
  currentCtrl: Pick<OverlayControllerState, "updatedAt"> | null | undefined,
  incomingCtrl: Pick<OverlayControllerState, "updatedAt"> | null | undefined
): boolean {
  if (!incomingCtrl) return false;
  if (!currentCtrl) return true;
  const curAt = Number(currentCtrl.updatedAt || 0);
  const incAt = Number(incomingCtrl.updatedAt || 0);
  if (curAt > 0 && incAt > 0 && incAt < curAt) {
    return false;
  }
  return true;
}

export function shouldRetriggerSlotTransition(
  existingLive: boolean,
  existingLastTriggeredAt: number,
  nextLive: boolean,
  nextTriggeredAt: number
): { phaseChanged: boolean; retriggered: boolean; shouldAnimate: boolean } {
  const phaseChanged = existingLive !== nextLive;
  const retriggered =
    !phaseChanged &&
    nextLive &&
    nextTriggeredAt > 0 &&
    nextTriggeredAt > existingLastTriggeredAt;
  return {
    phaseChanged,
    retriggered,
    shouldAnimate: phaseChanged || retriggered,
  };
}

export function buildOverlayOutHtml(sessionId: string): string {
  const safeSession = sessionId.replace(/[^a-zA-Z0-9_-]/g, "") || "live";
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>OVERLAY STUDIO v3.0.6 beta - Web Out (${safeSession})</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: transparent !important;
    font-family: 'Barlow Condensed', 'Oswald', system-ui, -apple-system, Segoe UI, sans-serif;
  }
  #stage-wrap {
    position: relative;
    width: 100vw;
    height: 100vh;
    overflow: hidden;
  }
  #stage {
    position: absolute;
    left: 0;
    top: 0;
    width: 1920px;
    height: 1080px;
    transform-origin: top left;
    will-change: transform;
    backface-visibility: hidden;
    transform-style: preserve-3d;
    pointer-events: none;
  }
  .slot-layer {
    position: absolute;
    inset: 0;
    backface-visibility: hidden;
  }
  .ov-el {
    position: absolute;
    overflow: visible;
    will-change: transform, opacity, clip-path;
    backface-visibility: hidden;
  }
  .ov-text {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    line-height: 1.05;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
  }
  .ov-ticker-viewport {
    display: block;
    width: 100%;
    overflow: hidden;
    white-space: nowrap;
  }
  .ov-ticker-track {
    display: inline-flex;
    align-items: center;
    flex-shrink: 0;
    width: max-content;
    padding-left: 100%;
    white-space: nowrap;
    will-change: transform;
    backface-visibility: hidden;
    transform: translate3d(0, 0, 0);
    animation: none;
  }
  .ov-ticker-item {
    display: inline-flex;
    align-items: center;
    flex-shrink: 0;
  }
  .ov-ticker-logo {
    width: auto;
    max-width: 4.5em;
    object-fit: contain;
    margin-right: 12px;
    flex-shrink: 0;
    display: inline-block;
  }
  .ov-ticker-sep {
    opacity: 0.65;
    white-space: pre;
  }
  .ov-credit-wrap {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
  }
  .ov-credit-track {
    width: 100%;
    white-space: pre-wrap;
    will-change: transform;
    backface-visibility: hidden;
    transform: translate3d(0, 0, 0);
    animation: none;
  }
</style>
</head>
<body>
  <div id="stage-wrap">
    <div id="stage" data-target-fps="60"></div>
  </div>
<script>
(function () {
  var sessionId = ${JSON.stringify(safeSession)};
  var stage = document.getElementById("stage");

  function fitStage() {
    var scale = Math.min(window.innerWidth / 1920, window.innerHeight / 1080);
    var offsetX = (window.innerWidth - 1920 * scale) / 2;
    var offsetY = (window.innerHeight - 1080 * scale) / 2;
    stage.style.transform = "translate3d(" + offsetX + "px," + offsetY + "px,0) scale(" + scale + ")";
  }
  fitStage();
  window.addEventListener("resize", function () {
    fitStage();
    measureAllTickers();
  });

  var currentData = {
    templates: [],
    controller: null,
    state: null
  };

  function applyEasingProgress(t, easing) {
    var clamped = Math.max(0, Math.min(1, t));
    if (easing === "linear") return clamped;
    if (easing === "cubic-in") return Math.pow(clamped, 3);
    if (easing === "cubic-in-out" || easing === "ease-in-out") {
      return clamped < 0.5
        ? 4 * clamped * clamped * clamped
        : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
    }
    if (easing === "bounce-out") {
      var n1 = 7.5625, d1 = 2.75;
      if (clamped < 1 / d1) return n1 * clamped * clamped;
      if (clamped < 2 / d1) { var y1 = clamped - 1.5 / d1; return n1 * y1 * y1 + 0.75; }
      if (clamped < 2.5 / d1) { var y2 = clamped - 2.25 / d1; return n1 * y2 * y2 + 0.9375; }
      var y3 = clamped - 2.625 / d1;
      return n1 * y3 * y3 + 0.984375;
    }
    if (easing === "elastic-out") {
      if (clamped === 0 || clamped === 1) return clamped;
      return Math.pow(2, -10 * clamped) * Math.sin((clamped * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
    }
    if (easing === "back-out") {
      var c1 = 1.70158, c3 = c1 + 1;
      return 1 + c3 * Math.pow(clamped - 1, 3) + c1 * Math.pow(clamped - 1, 2);
    }
    return 1 - Math.pow(1 - clamped, 3);
  }

  function getDirectionOffset(direction, reverse, distance) {
    var sx = distance != null ? distance : 140;
    var sy = distance != null ? distance : 120;
    var diag = distance != null ? distance : 120;
    var map = {
      "top-left": [-diag, -diag],
      "top": [0, -sy],
      "top-right": [diag, -diag],
      "left": [-sx, 0],
      "center": [0, 0],
      "right": [sx, 0],
      "bottom-left": [-diag, diag],
      "bottom": [0, sy],
      "bottom-right": [diag, diag]
    };
    var d = map[direction || "bottom"] || [0, sy];
    return reverse ? [-d[0], -d[1]] : d;
  }

  function getElementStoryboardAnims(tpl, el, storyboard) {
    var list = (tpl && Array.isArray(tpl.animations))
      ? tpl.animations.filter(function (a) { return a.storyboard === storyboard && a.elementId === el.id; })
          .sort(function (a, b) { return (a.slot || 1) - (b.slot || 1); })
      : [];
    if (list.length > 0) return list;
    if (storyboard === "TransitionIn" || storyboard === "TransitionOut") {
      var spec = storyboard === "TransitionIn" ? el.animIn : el.animOut;
      if (spec && spec.transition && spec.transition !== "none") return [spec];
    }
    return [];
  }

  function evaluateKeyframes(elId, keyframes, storyboard, timeSec) {
    if (!Array.isArray(keyframes) || keyframes.length === 0) return null;
    var list = keyframes.filter(function (k) { return k.elementId === elId && k.storyboard === storyboard; })
      .sort(function (a, b) { return a.time - b.time; });
    if (list.length === 0) return null;
    if (timeSec <= list[0].time) {
      return { x: list[0].x, y: list[0].y, w: list[0].w, h: list[0].h, rotation: list[0].rotation || 0, opacity: list[0].opacity != null ? list[0].opacity : 1 };
    }
    var last = list[list.length - 1];
    if (timeSec >= last.time) {
      return { x: last.x, y: last.y, w: last.w, h: last.h, rotation: last.rotation || 0, opacity: last.opacity != null ? last.opacity : 1 };
    }
    for (var i = 0; i < list.length - 1; i++) {
      var a = list[i], b = list[i + 1];
      if (timeSec >= a.time && timeSec <= b.time) {
        var span = Math.max(0.0001, b.time - a.time);
        var p = applyEasingProgress((timeSec - a.time) / span, b.easing || "cubic-in-out");
        return {
          x: a.x + (b.x - a.x) * p,
          y: a.y + (b.y - a.y) * p,
          w: a.w + (b.w - a.w) * p,
          h: a.h + (b.h - a.h) * p,
          rotation: (a.rotation || 0) + ((b.rotation || 0) - (a.rotation || 0)) * p,
          opacity: (a.opacity != null ? a.opacity : 1) + ((b.opacity != null ? b.opacity : 1) - (a.opacity != null ? a.opacity : 1)) * p
        };
      }
    }
    return null;
  }

  function getStoryboardMaxSec(tpl, el, storyboard) {
    var maxSec = 0.05;
    var anims = getElementStoryboardAnims(tpl, el, storyboard);
    anims.forEach(function (a) {
      if (a && a.transition !== "none") {
        maxSec = Math.max(maxSec, Math.max(0, Number(a.delay || 0)) + Math.max(0.01, Number(a.duration || 0.4)));
      }
    });
    if (tpl && Array.isArray(tpl.keyframes)) {
      tpl.keyframes.forEach(function (k) {
        if (k.elementId === el.id && k.storyboard === storyboard) {
          maxSec = Math.max(maxSec, Math.max(0, Number(k.time || 0)));
        }
      });
    }
    return maxSec;
  }

  function evaluateElementAtTime(tpl, el, storyboard, timeSec) {
    var kf = evaluateKeyframes(el.id, tpl ? tpl.keyframes : null, storyboard, timeSec);
    var px = kf ? kf.x : el.x;
    var py = kf ? kf.y : el.y;
    var pw = kf ? kf.w : el.w;
    var ph = kf ? kf.h : el.h;
    var baseRot = kf ? kf.rotation : (el.rotation || 0);
    var baseOp = el.visible === false ? 0 : (kf ? kf.opacity : (el.opacity != null ? el.opacity : 1));
    var isOut = storyboard === "TransitionOut" || storyboard === "DataChangeOut";
    var specs = getElementStoryboardAnims(tpl, el, storyboard).filter(function (s) { return s && s.transition !== "none"; });

    if (specs.length === 0) {
      return {
        x: px, y: py, w: pw, h: ph,
        opacity: (isOut && storyboard === "TransitionOut") ? 0 : baseOp,
        transform: "rotate(" + baseRot + "deg)",
        clipPath: ""
      };
    }

    var tx = 0, ty = 0, sx = 1, sy = 1, rot = baseRot, op = baseOp, clip = "";
    for (var i = 0; i < specs.length; i++) {
      var spec = specs[i];
      if (spec.transition === "hidden") { op = 0; continue; }
      var delay = Math.max(0, Number(spec.delay || 0));
      var dur = Math.max(0.01, Number(spec.duration || 0.45));
      var rawT = Math.max(0, Math.min(1, (timeSec - delay) / dur));
      var effEase = (spec.transition === "bounce" && spec.easing === "linear") ? "bounce-out" : (spec.easing || "cubic-out");
      var eased = applyEasingProgress(rawT, effEase);
      var vis = isOut ? (1 - eased) : eased;
      if (spec.reverse) vis = 1 - vis;
      var inv = 1 - vis;
      var cVis = Math.max(0, Math.min(1, vis));
      var hiddenPct = ((1 - cVis) * 100).toFixed(2);
      var off = getDirectionOffset(spec.direction, false, spec.distance);
      var tr = spec.transition;

      if (tr === "cut") {
        op *= vis >= 0.5 ? 1 : 0;
      } else if (tr === "fade" || tr === "dissolve") {
        op *= cVis;
      } else if (tr === "flash") {
        op *= (vis < 0.35 ? Math.max(0, vis / 0.35) : 1);
      } else if (tr === "fly" || tr === "scroll" || tr === "push" || tr === "pan" || tr === "conveyor") {
        tx += off[0] * inv; ty += off[1] * inv;
        if ((tr === "fly" || tr === "push") && vis <= 0.02) op = 0;
      } else if (tr === "bounce") {
        var over = (vis > 0 && vis < 1) ? Math.sin(vis * Math.PI * 2.5) * 8 * inv : 0;
        tx += off[0] * inv + over * 0.3;
        ty += off[1] * inv - Math.abs(over);
        op *= Math.max(0, Math.min(1, vis * 1.4));
      } else if (tr === "zoom" || tr === "flyThrough") {
        var ss = tr === "flyThrough" ? 1.65 : 0.2;
        var s = Math.max(0.01, ss + (1 - ss) * vis);
        sx *= s; sy *= s;
        op *= tr === "flyThrough" ? Math.max(0, Math.min(1, vis * 1.15)) : (vis <= 0.01 ? 0 : 1);
      } else if (tr === "zoomFade") {
        var sz = 0.65 + 0.35 * vis;
        sx *= sz; sy *= sz; op *= cVis;
      } else if (tr === "expand" || tr === "box") {
        if (spec.centerAxis === "X") sx *= Math.max(0.02, vis);
        else if (spec.centerAxis === "Y") sy *= Math.max(0.02, vis);
        else if (spec.direction === "left" || spec.direction === "right") sx *= Math.max(0.02, vis);
        else { sx *= Math.max(0.02, vis); sy *= Math.max(0.02, vis); }
        op *= Math.max(0, Math.min(1, vis * 1.6));
      } else if (tr === "flip" || tr === "cube" || tr === "switch") {
        if (spec.direction === "top" || spec.direction === "bottom") sy *= Math.max(0.02, Math.abs(vis));
        else sx *= Math.max(0.02, Math.abs(vis));
        op *= Math.max(0, Math.min(1, vis * 1.1));
      } else if (tr === "rotate" || tr === "vortex" || tr === "orbit" || tr === "ferrisWheel") {
        var spin = tr === "vortex" ? -360 : tr === "ferrisWheel" ? -180 : (spec.reverse ? -90 : 90);
        rot += spin * inv;
        var rs = (tr === "orbit" || tr === "vortex") ? (0.35 + 0.65 * vis) : (0.4 + 0.6 * vis);
        sx *= rs; sy *= rs; op *= cVis;
      } else if (tr === "shape" || tr === "ripple") {
        clip = "circle(" + (cVis * 75).toFixed(2) + "% at 50% 50%)";
      } else if (tr === "split" || tr === "doors" || tr === "curtains" || tr === "window") {
        var halfS = ((1 - cVis) * 50).toFixed(2);
        clip = (spec.direction === "top" || spec.direction === "bottom")
          ? "inset(" + halfS + "% 0% " + halfS + "% 0%)"
          : "inset(0% " + halfS + "% 0% " + halfS + "%)";
        if (vis <= 0.001) op = 0;
      } else if (tr === "clock") {
        if (cVis <= 0.01) op = 0;
        else if (cVis < 0.25) clip = "polygon(50% 50%, 50% 0%, " + ((cVis / 0.25) * 50 + 50).toFixed(1) + "% 0%)";
        else if (cVis < 0.5) clip = "polygon(50% 50%, 50% 0%, 100% 0%, 100% " + (((cVis - 0.25) / 0.25) * 100).toFixed(1) + "%)";
        else if (cVis < 0.75) clip = "polygon(50% 50%, 50% 0%, 100% 0%, 100% 100%, " + (100 - ((cVis - 0.5) / 0.25) * 100).toFixed(1) + "% 100%)";
        else if (cVis < 0.99) clip = "polygon(50% 50%, 50% 0%, 100% 0%, 100% 100%, 0% 100%, 0% " + (100 - ((cVis - 0.75) / 0.25) * 100).toFixed(1) + "%)";
      } else {
        if (vis <= 0.001) op = 0;
        if (spec.direction === "center") {
          var halfC = ((1 - cVis) * 50).toFixed(2);
          clip = spec.centerAxis === "Y" ? "inset(" + halfC + "% 0% " + halfC + "% 0%)"
            : spec.centerAxis === "X" ? "inset(0% " + halfC + "% 0% " + halfC + "%)"
            : "inset(" + halfC + "% " + halfC + "% " + halfC + "% " + halfC + "%)";
        } else if (spec.direction === "top") clip = "inset(0% 0% " + hiddenPct + "% 0%)";
        else if (spec.direction === "bottom") clip = "inset(" + hiddenPct + "% 0% 0% 0%)";
        else if (spec.direction === "right") clip = "inset(0% 0% 0% " + hiddenPct + "%)";
        else if (spec.direction === "top-left") clip = "inset(0% " + hiddenPct + "% " + hiddenPct + "% 0%)";
        else if (spec.direction === "top-right") clip = "inset(0% 0% " + hiddenPct + "% " + hiddenPct + "%)";
        else if (spec.direction === "bottom-left") clip = "inset(" + hiddenPct + "% " + hiddenPct + "% 0% 0%)";
        else if (spec.direction === "bottom-right") clip = "inset(" + hiddenPct + "% 0% 0% " + hiddenPct + "%)";
        else clip = "inset(0% " + hiddenPct + "% 0% 0%)";
      }
    }

    return {
      x: px, y: py, w: pw, h: ph,
      opacity: Math.max(0, Math.min(1, op)),
      transform: "translate3d(" + tx.toFixed(2) + "%," + ty.toFixed(2) + "%,0) scale(" + sx.toFixed(3) + "," + sy.toFixed(3) + ") rotate(" + rot.toFixed(2) + "deg)",
      clipPath: clip
    };
  }

  function resolveAnchorOrigin(anchor) {
    var map = {
      TopLeft: "0% 0%", TopCenter: "50% 0%", TopRight: "100% 0%",
      MiddleLeft: "0% 50%", Center: "50% 50%", MiddleRight: "100% 50%",
      BottomLeft: "0% 100%", BottomCenter: "50% 100%", BottomRight: "100% 100%"
    };
    return map[anchor || "Center"] || "50% 50%";
  }

  function composeNodeTransform(el, baseTf) {
    var parts = [];
    var rx = Number(el.rotateX || 0), ry = Number(el.rotateY || 0);
    if (rx !== 0 || ry !== 0) {
      parts.push("perspective(900px)");
      if (rx !== 0) parts.push("rotateX(" + rx.toFixed(1) + "deg)");
      if (ry !== 0) parts.push("rotateY(" + ry.toFixed(1) + "deg)");
    }
    if (baseTf) parts.push(baseTf);
    var skx = Number(el.skewX || 0), sky = Number(el.skewY || 0);
    if (skx !== 0 || sky !== 0) parts.push("skew(" + skx.toFixed(1) + "deg," + sky.toFixed(1) + "deg)");
    if (el.flipH || el.flipV) parts.push("scale(" + (el.flipH ? -1 : 1) + "," + (el.flipV ? -1 : 1) + ")");
    return parts.join(" ");
  }

  function applyNodeEval(node, ev, model, cache) {
    var geomKey = ev.x + "|" + ev.y + "|" + ev.w + "|" + ev.h;
    if (!cache || cache.lastGeomKey !== geomKey) {
      node.style.left = ev.x + "%";
      node.style.top = ev.y + "%";
      node.style.width = ev.w + "%";
      node.style.height = ev.h + "%";
      if (cache) cache.lastGeomKey = geomKey;
    }
    var opStr = String(ev.opacity);
    if (!cache || cache.lastOp !== opStr) {
      node.style.opacity = opStr;
      if (cache) cache.lastOp = opStr;
    }
    var tfStr = model ? composeNodeTransform(model, ev.transform) : ev.transform;
    if (!cache || cache.lastTf !== tfStr) {
      node.style.transform = tfStr;
      if (cache) cache.lastTf = tfStr;
    }
    var clipStr = ev.clipPath || "";
    if (!cache || cache.lastClip !== clipStr) {
      node.style.clipPath = clipStr;
      if (cache) cache.lastClip = clipStr;
    }
  }

  function buildContext(state, overrides) {
    var s = state || {};
    var ctx = Object.assign({
      homeName: s.homeName || "HOME",
      homeCode: s.homeCode || "HME",
      awayName: s.awayName || "AWAY",
      awayCode: s.awayCode || "AWY",
      homeScore: s.homeScore != null ? String(s.homeScore) : "0",
      awayScore: s.awayScore != null ? String(s.awayScore) : "0",
      clock: s.clock || "00:00",
      shotClock: s.shotClock != null ? String(s.shotClock) : "24",
      period: s.period != null ? String(s.period) : "1",
      homeFouls: s.homeFouls != null ? String(s.homeFouls) : "0",
      awayFouls: s.awayFouls != null ? String(s.awayFouls) : "0",
      sport: String(s.sport || "BASKETBALL").toUpperCase()
    }, s.roiValues || {});
    if (overrides) {
      Object.keys(overrides).forEach(function (k) {
        if (overrides[k] != null) {
          if (k.indexOf("el:") === 0 || String(overrides[k]).trim() !== "") {
            ctx[k] = String(overrides[k]);
          }
        }
      });
    }
    return ctx;
  }

  function resolveText(el, ctx) {
    var elKey = "el:" + el.id;
    if (Object.prototype.hasOwnProperty.call(ctx, elKey)) {
      var customVal = ctx[elKey] || "";
      return customVal.replace(/\\{\\{\\s*([a-zA-Z0-9_-]+)\\s*\\}\\}/g, function (_, k) {
        return Object.prototype.hasOwnProperty.call(ctx, k) ? ctx[k] : "{{" + k + "}}";
      });
    }
    if (el.bindingKey && Object.prototype.hasOwnProperty.call(ctx, el.bindingKey)) {
      if (!el.text || el.text.indexOf("{{") === -1) return ctx[el.bindingKey] || "";
    }
    var raw = el.text || "";
    return raw.replace(/\\{\\{\\s*([a-zA-Z0-9_-]+)\\s*\\}\\}/g, function (_, k) {
      return Object.prototype.hasOwnProperty.call(ctx, k) ? ctx[k] : "{{" + k + "}}";
    });
  }

  function getShapePoints(el) {
    if (Array.isArray(el.points) && el.points.length >= 3) return el.points;
    if (el.type === "triangle") return [{x:50,y:0},{x:100,y:100},{x:0,y:100}];
    if (el.type === "wedge") return [{x:0,y:0},{x:100,y:100},{x:0,y:100}];
    return null;
  }

  var renderedSlots = {};
  var templateSigCache = {};
  var rafTickerId = 0;
  var fallbackIntervalId = 0;
  var lastStepMs = 0;
  var latestControllerUpdatedAt = 0;
  var latestStateUpdatedAt = 0;

  function getTemplateVisualSig(tpl) {
    if (!tpl) return "none";
    var cacheKey = String(tpl.id || "") + ":" + String(tpl.updatedAt || "");
    if (templateSigCache[cacheKey]) return templateSigCache[cacheKey];
    var computed = JSON.stringify({
      id: tpl.id,
      w: tpl.width,
      h: tpl.height,
      els: tpl.elements || [],
      anims: tpl.animations || [],
      kfs: tpl.keyframes || []
    });
    templateSigCache[cacheKey] = computed;
    return computed;
  }

  function clampTickerDuration(raw, fallback) {
    var num = Number(raw);
    if (!isFinite(num) || num <= 0) return fallback;
    return Math.max(3, Math.min(120, num));
  }

  function measureScrollCtrl(sc) {
    if (!sc || !sc.viewport || !sc.track) return;
    if (sc.kind === "ticker") {
      sc.viewportSize = sc.viewport.clientWidth || 1;
      sc.trackSize = sc.track.scrollWidth || sc.viewportSize;
    } else {
      sc.viewportSize = sc.viewport.clientHeight || 1;
      sc.trackSize = sc.track.scrollHeight || sc.viewportSize;
    }
  }

  function applyScrollTransform(sc) {
    if (!sc || !sc.track) return;
    if (sc.trackSize <= 0 || sc.viewportSize <= 0) {
      measureScrollCtrl(sc);
    }
    if (sc.kind === "ticker") {
      var total = Math.max(1, sc.trackSize);
      var x = sc.direction === "right" ? -(1 - sc.progress) * total : -sc.progress * total;
      sc.track.style.transform = "translate3d(" + x.toFixed(3) + "px,0,0)";
    } else {
      var totalY = Math.max(1, sc.viewportSize + sc.trackSize);
      var y = sc.viewportSize - sc.progress * totalY;
      sc.track.style.transform = "translate3d(0," + y.toFixed(3) + "px,0)";
    }
  }

  function measureAllTickers() {
    Object.keys(renderedSlots).forEach(function (idxKey) {
      var entry = renderedSlots[idxKey];
      if (!entry || !entry.nodes) return;
      entry.nodes.forEach(function (item) {
        if (item.scrollCtrl) {
          measureScrollCtrl(item.scrollCtrl);
          applyScrollTransform(item.scrollCtrl);
        }
      });
    });
  }

  function runAnimationStep() {
    var nowMs = performance.now();
    var dt = lastStepMs > 0 ? Math.min(0.05, Math.max(0, (nowMs - lastStepMs) / 1000)) : (1 / 60);
    lastStepMs = nowMs;
    var anyActive = false;
    var liveCount = 0;
    Object.keys(renderedSlots).forEach(function (idxKey) {
      var entry = renderedSlots[idxKey];
      if (!entry) return;
      if (entry.lastLive) liveCount++;
      var entryAnimating = false;
      entry.nodes.forEach(function (item) {
        if (item.animRun) {
          var run = item.animRun;
          var elapsed = Math.max(0, (nowMs - run.startWallMs) / 1000);
          var t = Math.min(elapsed, run.maxSec);
          var ev = evaluateElementAtTime(entry.tpl, item.model, run.storyboard, t);
          applyNodeEval(item.node, ev, item.model, item);
          if (elapsed < run.maxSec) {
            anyActive = true;
            entryAnimating = true;
          } else {
            item.animRun = null;
          }
        }
        if (item.scrollCtrl && (entry.lastLive || entryAnimating)) {
          var sc = item.scrollCtrl;
          sc.progress = (sc.progress + dt / Math.max(3, sc.durationSec)) % 1;
          applyScrollTransform(sc);
        }
      });
      if (!entryAnimating && !entry.lastLive && entry.el) {
        entry.el.style.display = "none";
      }
    });
    if (stage) {
      stage.dataset.liveCount = String(liveCount);
    }
    var shouldRunLoop = anyActive || liveCount > 0;
    if (!shouldRunLoop && fallbackIntervalId) {
      clearInterval(fallbackIntervalId);
      fallbackIntervalId = 0;
    }
    return shouldRunLoop;
  }

  function rafStep() {
    rafTickerId = 0;
    if (runAnimationStep()) {
      rafTickerId = requestAnimationFrame(rafStep);
    } else {
      lastStepMs = 0;
    }
  }

  function ensureTicker() {
    if (!rafTickerId) {
      if (!lastStepMs) lastStepMs = performance.now();
      rafTickerId = requestAnimationFrame(rafStep);
    }
    if (!fallbackIntervalId) {
      fallbackIntervalId = setInterval(function () {
        if (lastStepMs > 0 && performance.now() - lastStepMs > 250) {
          runAnimationStep();
        }
      }, 250);
    }
  }

  function resolveRawTemplateText(rawStr, el, ctx) {
    var out = String(rawStr || "").replace(/\{\{([^}]+)\}\}/g, function (_, k) {
      var trimmed = String(k || "").trim();
      return ctx[trimmed] != null ? String(ctx[trimmed]) : "";
    });
    if (el.textTransform === "uppercase") out = out.toUpperCase();
    else if (el.textTransform === "lowercase") out = out.toLowerCase();
    else if (el.textTransform === "capitalize") out = out.replace(/\b\w/g, function (c) { return c.toUpperCase(); });
    return out;
  }

  function populateTickerTrack(trackEl, el, ctx, fallbackText) {
    var rawItems = Array.isArray(el.tickerItems) && el.tickerItems.length > 0
      ? el.tickerItems.filter(function (it) { return it && ((it.logoUrl && it.logoUrl.trim()) || (it.text && it.text.trim())); })
      : [];
    var items = rawItems.length > 0 ? rawItems : [{ id: "fb", text: fallbackText || "" }];
    var sep = typeof el.tickerSeparator === "string" ? el.tickerSeparator : "  •  ";
    var logoScale = Number(el.tickerLogoHeightPct || 120);
    var logoEm = ((logoScale / 100) * 1.15).toFixed(2) + "em";

    var structureSig = JSON.stringify(items.map(function (it) {
      return it.logoUrl ? String(it.logoUrl).trim() : "";
    })) + "|" + sep + "|" + logoEm;

    if (trackEl.dataset.structureSig === structureSig && trackEl.children.length === items.length) {
      for (var u = 0; u < items.length; u++) {
        var rowEl = trackEl.children[u];
        var nextRowTxt = resolveRawTemplateText(items[u].text, el, ctx);
        var txtSpan = rowEl ? rowEl.querySelector(".ov-ticker-txt") : null;
        if (txtSpan) {
          if (txtSpan.textContent !== nextRowTxt) txtSpan.textContent = nextRowTxt;
        } else if (nextRowTxt && rowEl) {
          var newTxtSpan = document.createElement("span");
          newTxtSpan.className = "ov-ticker-txt";
          newTxtSpan.textContent = nextRowTxt;
          var sepChild = rowEl.querySelector(".ov-ticker-sep");
          if (sepChild) rowEl.insertBefore(newTxtSpan, sepChild);
          else rowEl.appendChild(newTxtSpan);
        }
      }
      return;
    }

    trackEl.dataset.structureSig = structureSig;
    trackEl.innerHTML = "";
    for (var i = 0; i < items.length; i++) {
      var row = items[i];
      var itemSpan = document.createElement("span");
      itemSpan.className = "ov-ticker-item";
      if (row.logoUrl && String(row.logoUrl).trim()) {
        var logoImg = document.createElement("img");
        logoImg.className = "ov-ticker-logo";
        logoImg.src = row.logoUrl;
        logoImg.alt = "";
        logoImg.style.height = logoEm;
        itemSpan.appendChild(logoImg);
      }
      var rowTxt = resolveRawTemplateText(row.text, el, ctx);
      if (rowTxt) {
        var txtNode = document.createElement("span");
        txtNode.className = "ov-ticker-txt";
        txtNode.textContent = rowTxt;
        itemSpan.appendChild(txtNode);
      }
      if (i < items.length - 1) {
        var sepNode = document.createElement("span");
        sepNode.className = "ov-ticker-sep";
        sepNode.textContent = sep;
        itemSpan.appendChild(sepNode);
      }
      trackEl.appendChild(itemSpan);
    }
  }

  function buildElementNode(el, ctx) {
    var wrap = document.createElement("div");
    wrap.className = "ov-el";
    wrap.dataset.elId = el.id;
    wrap.style.transition = "none";
    wrap.style.left = el.x + "%";
    wrap.style.top = el.y + "%";
    wrap.style.width = el.w + "%";
    wrap.style.height = el.h + "%";
    wrap.style.transformOrigin = resolveAnchorOrigin(el.anchor);
    if (el.zOffset) wrap.style.zIndex = String(10 + Math.round(el.zOffset));
    if (el.compositingMode && el.compositingMode !== "normal") wrap.style.mixBlendMode = el.compositingMode;
    if (el.reflection && el.reflection !== "none") {
      var refGrad = el.reflection === "strong" ? "20%, rgba(255,255,255,0.5)" : el.reflection === "medium" ? "40%, rgba(255,255,255,0.34)" : "60%, rgba(255,255,255,0.18)";
      wrap.style.webkitBoxReflect = "below 2px linear-gradient(to bottom, transparent " + refGrad + ")";
    }

    var target = document.createElement("div");
    target.style.cssText = "position:relative;width:100%;height:100%;";
    if (el.boundingMode === "clip") target.style.overflow = "hidden";
    if (el.boundingMode && el.boundingMode !== "none" && el.boundingInsets) {
      var bi = el.boundingInsets;
      target.style.padding = (bi.top||0) + "px " + (bi.right||0) + "px " + (bi.bottom||0) + "px " + (bi.left||0) + "px";
    }
    var hasCrop = el.crop && ((el.crop.top || 0) > 0 || (el.crop.right || 0) > 0 || (el.crop.bottom || 0) > 0 || (el.crop.left || 0) > 0);
    if (hasCrop) {
      target.style.clipPath = "inset(" + (el.crop.top || 0) + "% " + (el.crop.right || 0) + "% " + (el.crop.bottom || 0) + "% " + (el.crop.left || 0) + "%)";
      if ((el.cropFeather || 0) > 0) {
        var f = Math.min(40, Number(el.cropFeather || 0));
        var mCss = "linear-gradient(to right, transparent " + (el.crop.left||0) + "%, black " + ((el.crop.left||0)+f) + "%, black " + (100-(el.crop.right||0)-f) + "%, transparent " + (100-(el.crop.right||0)) + "%), linear-gradient(to bottom, transparent " + (el.crop.top||0) + "%, black " + ((el.crop.top||0)+f) + "%, black " + (100-(el.crop.bottom||0)-f) + "%, transparent " + (100-(el.crop.bottom||0)) + "%)";
        target.style.maskImage = mCss;
        target.style.webkitMaskImage = mCss;
      }
    } else if (el.maskType === "circle") {
      target.style.clipPath = "circle(50% at 50% 50%)";
    } else if (el.maskType === "rounded") {
      target.style.clipPath = "inset(0% round 16px)";
    } else if (el.maskType === "vignette") {
      target.style.maskImage = target.style.webkitMaskImage = "radial-gradient(ellipse at center, black 55%, transparent 100%)";
    } else if (el.maskType === "fade-top") {
      target.style.maskImage = target.style.webkitMaskImage = "linear-gradient(to bottom, transparent 0%, black 35%, black 100%)";
    } else if (el.maskType === "fade-bottom") {
      target.style.maskImage = target.style.webkitMaskImage = "linear-gradient(to top, transparent 0%, black 35%, black 100%)";
    } else if (el.maskType === "fade-left") {
      target.style.maskImage = target.style.webkitMaskImage = "linear-gradient(to right, transparent 0%, black 35%, black 100%)";
    } else if (el.maskType === "fade-right") {
      target.style.maskImage = target.style.webkitMaskImage = "linear-gradient(to left, transparent 0%, black 35%, black 100%)";
    }
    wrap.appendChild(target);

    var isText = el.type === "text" || el.type === "ticker" || el.type === "credit";
    var pts = getShapePoints(el);
    var customPoly = pts && (el.type === "polygon" || el.type === "triangle" || el.type === "wedge" || (pts.length !== 4 || pts.some(function(p, i){ var d=[[0,0],[100,0],[100,100],[0,100]][i]; return Math.abs(p.x-d[0])>0.1 || Math.abs(p.y-d[1])>0.1; })));
    var strokeStyle = el.strokeStyle || "solid";
    var rx = el.radiusX != null ? el.radiusX : (el.borderRadius || 0);
    var ry = el.radiusY != null ? el.radiusY : (el.borderRadius || 0);
    var radCss = (el.type === "circle" || el.geometry === "pill") ? "9999px" : (rx === ry ? rx + "px" : rx + "px / " + ry + "px");

    if (!isText && el.type !== "image") {
      if (customPoly && pts) {
        var clip = "polygon(" + pts.map(function(p){ return p.x + "% " + p.y + "%"; }).join(",") + ")";
        var box = document.createElement("div");
        box.style.width = "100%";
        box.style.height = "100%";
        box.style.background = el.fillGradient || el.fillColor || "#27272a";
        box.style.clipPath = clip;
        target.appendChild(box);
        if (el.strokeWidth > 0 && el.strokeColor && el.strokeColor !== "transparent") {
          var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
          svg.setAttribute("viewBox", "0 0 100 100");
          svg.setAttribute("preserveAspectRatio", "none");
          svg.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible";
          var poly = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
          poly.setAttribute("points", pts.map(function(p){ return p.x + "," + p.y; }).join(" "));
          poly.setAttribute("fill", "none");
          poly.setAttribute("stroke", el.strokeColor);
          poly.setAttribute("stroke-width", String(el.strokeWidth));
          poly.setAttribute("stroke-linejoin", el.strokeCorners === "sharp" ? "miter" : "round");
          if (strokeStyle === "dashed") poly.setAttribute("stroke-dasharray", "6 4");
          else if (strokeStyle === "dotted") poly.setAttribute("stroke-dasharray", "2 3");
          poly.setAttribute("vector-effect", "non-scaling-stroke");
          svg.appendChild(poly);
          target.appendChild(svg);
        }
      } else {
        target.style.background = el.fillGradient || el.fillColor || "#27272a";
        target.style.borderRadius = radCss;
        if (el.strokeWidth > 0 && el.strokeColor && el.strokeColor !== "transparent") {
          target.style.border = el.strokeWidth + "px " + strokeStyle + " " + el.strokeColor;
        }
      }
      if (el.shadowBlur > 0) {
        wrap.style.filter = "drop-shadow(0 6px " + el.shadowBlur + "px " + (el.shadowColor || "rgba(0,0,0,0.45)") + ")";
      }
    } else if (el.type === "image") {
      if (el.imageUrl) {
        var img = document.createElement("img");
        img.src = el.imageUrl;
        img.style.cssText = "width:100%;height:100%;object-fit:" + (el.imageSizeMode || "contain") + ";border-radius:" + radCss + ";";
        target.appendChild(img);
      }
    } else {
      var textHasBackdrop = Boolean(el.fillGradient) || (Boolean(el.fillColor) && el.fillColor !== "transparent") || (el.strokeWidth > 0 && Boolean(el.strokeColor) && el.strokeColor !== "transparent");
      if (textHasBackdrop) {
        var tBg = document.createElement("div");
        tBg.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;";
        tBg.style.background = el.fillGradient || el.fillColor || "transparent";
        tBg.style.borderRadius = radCss;
        if (el.strokeWidth > 0 && el.strokeColor && el.strokeColor !== "transparent") {
          tBg.style.border = el.strokeWidth + "px " + strokeStyle + " " + el.strokeColor;
        }
        target.appendChild(tBg);
      }
      var textDiv = document.createElement("div");
      textDiv.className = "ov-text";
      textDiv.style.position = "relative";
      textDiv.style.zIndex = "1";
      if (el.rtl) textDiv.dir = "rtl";
      textDiv.style.fontFamily = el.fontFamily || "system-ui,sans-serif";
      textDiv.style.fontSize = (el.fontSize || 36) + "px";
      textDiv.style.fontWeight = el.fontWeight === "black" ? "900" : el.fontWeight === "bold" ? "700" : "400";
      textDiv.style.fontStyle = el.fontStyle || "normal";
      textDiv.style.textDecoration = el.textDecoration || "none";
      if (el.textTransform && el.textTransform !== "none") textDiv.style.textTransform = el.textTransform;
      if (el.letterSpacing != null) textDiv.style.letterSpacing = el.letterSpacing + "em";
      if (el.lineHeight != null) textDiv.style.lineHeight = String(el.lineHeight);
      if (el.textPadding != null) textDiv.style.padding = el.type === "ticker" ? "0px" : ("0 " + el.textPadding + "px");
      textDiv.style.color = el.textColor || "#ffffff";
      if (el.textBgColor) textDiv.style.backgroundColor = el.textBgColor;
      if (el.textOutlineWidth && el.textOutlineWidth > 0) {
        textDiv.style.webkitTextStroke = el.textOutlineWidth + "px " + (el.textOutlineColor || "#000000");
      }
      textDiv.style.justifyContent = el.type === "ticker" ? "flex-start" : (el.textAlign === "left" ? "flex-start" : el.textAlign === "right" ? "flex-end" : "center");
      textDiv.style.alignItems = el.verticalAlign === "top" ? "flex-start" : el.verticalAlign === "bottom" ? "flex-end" : "center";
      textDiv.style.textAlign = el.type === "ticker" ? "left" : (el.textAlign || "center");
      if (el.shadowBlur > 0) {
        textDiv.style.textShadow = "0 2px " + el.shadowBlur + "px " + (el.shadowColor || "rgba(0,0,0,0.5)");
      }
      var initTxt = resolveText(el, ctx);
      wrap.dataset.lastText = initTxt;
      if (el.type === "ticker") {
        var viewport = document.createElement("div");
        viewport.className = "ov-ticker-viewport";
        var span = document.createElement("span");
        span.className = "ov-ticker-track";
        var initSpeed = clampTickerDuration(el.tickerSpeed, 28);
        span.style.animation = "none";
        populateTickerTrack(span, el, ctx, initTxt);
        wrap.dataset.lastTickerSig = JSON.stringify({
          items: el.tickerItems || null,
          txt: initTxt,
          spd: initSpeed,
          dir: el.tickerDirection || "left",
          sep: el.tickerSeparator || "  •  ",
          lh: el.tickerLogoHeightPct || 120
        });
        viewport.appendChild(span);
        textDiv.appendChild(viewport);
      } else if (el.type === "credit") {
        var cWrap = document.createElement("div");
        cWrap.className = "ov-credit-wrap";
        var cTrack = document.createElement("div");
        cTrack.className = "ov-credit-track";
        var initCreditSpeed = clampTickerDuration(el.tickerSpeed, 24);
        cTrack.style.animation = "none";
        cTrack.textContent = initTxt;
        cWrap.appendChild(cTrack);
        textDiv.appendChild(cWrap);
      } else {
        if (el.wordWrap) textDiv.style.whiteSpace = "pre-wrap";
        textDiv.textContent = initTxt;
      }
      target.appendChild(textDiv);
    }

    return wrap;
  }

  function createScrollCtrlForNode(el, wrap) {
    if (el.type === "ticker") {
      var vp = wrap.querySelector(".ov-ticker-viewport");
      var tr = wrap.querySelector(".ov-ticker-track");
      if (vp && tr) {
        return {
          kind: "ticker",
          viewport: vp,
          track: tr,
          durationSec: clampTickerDuration(el.tickerSpeed, 28),
          direction: el.tickerDirection === "right" ? "right" : "left",
          progress: 0,
          viewportSize: 0,
          trackSize: 0
        };
      }
    } else if (el.type === "credit") {
      var cvp = wrap.querySelector(".ov-credit-wrap");
      var ctr = wrap.querySelector(".ov-credit-track");
      if (cvp && ctr) {
        return {
          kind: "credit",
          viewport: cvp,
          track: ctr,
          durationSec: clampTickerDuration(el.tickerSpeed, 24),
          direction: "up",
          progress: 0,
          viewportSize: 0,
          trackSize: 0
        };
      }
    }
    return null;
  }

  function startStoryboardForEntry(entry, storyboard) {
    if (entry.el) {
      entry.el.style.display = "block";
      if (storyboard === "TransitionIn") {
        var tracks = entry.el.querySelectorAll(".ov-ticker-track, .ov-credit-track");
        for (var ti = 0; ti < tracks.length; ti++) {
          tracks[ti].style.animation = "none";
        }
      }
    }
    var nowMs = performance.now();
    entry.nodes.forEach(function (item) {
      if (storyboard === "TransitionIn" && item.scrollCtrl) {
        item.scrollCtrl.progress = 0;
        measureScrollCtrl(item.scrollCtrl);
        applyScrollTransform(item.scrollCtrl);
      }
      var maxSec = getStoryboardMaxSec(entry.tpl, item.model, storyboard);
      var ev0 = evaluateElementAtTime(entry.tpl, item.model, storyboard, 0);
      applyNodeEval(item.node, ev0, item.model, item);
      item.animRun = {
        storyboard: storyboard,
        startWallMs: nowMs,
        maxSec: maxSec
      };
    });
    ensureTicker();
  }

  function syncScene() {
    var ctrl = currentData.controller;
    var templates = currentData.templates || [];
    var ctx = buildContext(currentData.state, ctrl ? ctrl.manualOverrides : null);
    var slots = (ctrl && Array.isArray(ctrl.slots)) ? ctrl.slots : [];

    var tplById = {};
    templates.forEach(function (t) { tplById[t.id] = t; });

    slots.forEach(function (slot) {
      var idx = slot.slotIndex;
      var tpl = slot.templateId ? tplById[slot.templateId] : null;
      var existing = renderedSlots[idx];
      var sig = getTemplateVisualSig(tpl);

      if (!tpl) {
        if (existing && existing.el && existing.el.parentNode) {
          existing.el.parentNode.removeChild(existing.el);
        }
        delete renderedSlots[idx];
        return;
      }

      if (!existing || existing.sig !== sig) {
        var nextLiveInit = Boolean(slot.isLive);
        var nextTrigInit = Number(slot.lastTriggeredAt || 0);
        var preserveSettledLive = Boolean(
          existing &&
          existing.tpl &&
          existing.tpl.id === tpl.id &&
          existing.lastLive &&
          nextLiveInit &&
          nextTrigInit <= existing.lastTriggeredAt
        );
        var prevProgressByElId = {};
        if (preserveSettledLive && existing && existing.nodes) {
          existing.nodes.forEach(function (oldItem) {
            if (oldItem.scrollCtrl && oldItem.model) {
              prevProgressByElId[oldItem.model.id] = oldItem.scrollCtrl.progress;
            }
          });
        }
        if (existing && existing.el && existing.el.parentNode) {
          existing.el.parentNode.removeChild(existing.el);
        }
        var layer = document.createElement("div");
        layer.className = "slot-layer";
        layer.style.zIndex = String(10 + idx);
        layer.style.display = nextLiveInit ? "block" : "none";
        var nodes = [];
        tpl.elements.forEach(function (el) {
          var node = buildElementNode(el, ctx);
          var scrollCtrl = createScrollCtrlForNode(el, node);
          if (scrollCtrl && Object.prototype.hasOwnProperty.call(prevProgressByElId, el.id)) {
            scrollCtrl.progress = prevProgressByElId[el.id];
          }
          var evInit;
          if (preserveSettledLive) {
            evInit = evaluateElementAtTime(tpl, el, "TransitionIn", getStoryboardMaxSec(tpl, el, "TransitionIn"));
          } else if (nextLiveInit) {
            evInit = evaluateElementAtTime(tpl, el, "TransitionIn", 0);
          } else {
            evInit = { x: el.x, y: el.y, w: el.w, h: el.h, opacity: 0, transform: "rotate(" + (el.rotation || 0) + "deg)", clipPath: "" };
          }
          var nodeItem = { model: el, node: node, animRun: null, scrollCtrl: scrollCtrl };
          applyNodeEval(node, evInit, el, nodeItem);
          layer.appendChild(node);
          nodes.push(nodeItem);
        });
        stage.appendChild(layer);
        renderedSlots[idx] = {
          sig: sig,
          tpl: tpl,
          el: layer,
          nodes: nodes,
          lastLive: nextLiveInit,
          lastTriggeredAt: nextTrigInit
        };
        nodes.forEach(function (ni) {
          if (ni.scrollCtrl) {
            measureScrollCtrl(ni.scrollCtrl);
            applyScrollTransform(ni.scrollCtrl);
          }
        });
        if (nextLiveInit && !preserveSettledLive) {
          startStoryboardForEntry(renderedSlots[idx], "TransitionIn");
        } else {
          if (nextLiveInit) ensureTicker();
          runAnimationStep();
        }
      } else {
        var nextLive = Boolean(slot.isLive);
        var nextTrig = Number(slot.lastTriggeredAt || 0);
        var phaseChanged = existing.lastLive !== nextLive;
        var retriggered = !phaseChanged && nextLive && nextTrig > 0 && nextTrig > existing.lastTriggeredAt;
        existing.nodes.forEach(function (item) {
          var el = item.model;
          var node = item.node;
          var textChanged = false;
          if (el.type === "text" || el.type === "ticker" || el.type === "credit") {
            var nextTxt = resolveText(el, ctx);
            if (el.type === "ticker") {
              var nextSpd = clampTickerDuration(el.tickerSpeed, 28);
              var nextSig = JSON.stringify({
                items: el.tickerItems || null,
                txt: nextTxt,
                spd: nextSpd,
                dir: el.tickerDirection || "left",
                sep: el.tickerSeparator || "  •  ",
                lh: el.tickerLogoHeightPct || 120
              });
              if (node.dataset.lastTickerSig !== nextSig) {
                textChanged = true;
                node.dataset.lastTickerSig = nextSig;
                node.dataset.lastText = nextTxt;
                var trEl = node.querySelector(".ov-ticker-track");
                if (trEl) {
                  trEl.style.animation = "none";
                  populateTickerTrack(trEl, el, ctx, nextTxt);
                  if (item.scrollCtrl) {
                    item.scrollCtrl.durationSec = nextSpd;
                    item.scrollCtrl.direction = el.tickerDirection === "right" ? "right" : "left";
                    measureScrollCtrl(item.scrollCtrl);
                  }
                }
              }
            } else if (node.dataset.lastText !== nextTxt) {
              textChanged = true;
              node.dataset.lastText = nextTxt;
              if (el.type === "text") {
                var tEl = node.querySelector(".ov-text");
                if (tEl) tEl.textContent = nextTxt;
              } else {
                var crEl = node.querySelector(".ov-credit-track");
                if (crEl) {
                  crEl.textContent = nextTxt;
                  if (item.scrollCtrl) measureScrollCtrl(item.scrollCtrl);
                }
              }
            }
          }
          if (!phaseChanged && !retriggered && nextLive && textChanged) {
            var hasDcIn = getElementStoryboardAnims(existing.tpl, el, "DataChangeIn").length > 0 ||
              (Array.isArray(existing.tpl.keyframes) && existing.tpl.keyframes.some(function (k) {
                return k.elementId === el.id && k.storyboard === "DataChangeIn";
              }));
            if (hasDcIn) {
              item.animRun = {
                storyboard: "DataChangeIn",
                startWallMs: performance.now(),
                maxSec: getStoryboardMaxSec(existing.tpl, el, "DataChangeIn")
              };
              ensureTicker();
            }
          }
        });
        if (phaseChanged || retriggered) {
          existing.lastLive = nextLive;
          existing.lastTriggeredAt = Math.max(existing.lastTriggeredAt, nextTrig);
          startStoryboardForEntry(existing, nextLive ? "TransitionIn" : "TransitionOut");
        } else if (nextTrig > existing.lastTriggeredAt) {
          existing.lastTriggeredAt = nextTrig;
        }
      }
    });
  }

  function applyPayload(data) {
    try {
      if (!data || typeof data !== "object") return;
      if (data.templates) currentData.templates = data.templates;
      if (data.controller) {
        var incCtrlAt = Number(data.controller.updatedAt || 0);
        if (!currentData.controller || latestControllerUpdatedAt === 0 || incCtrlAt === 0 || incCtrlAt >= latestControllerUpdatedAt) {
          currentData.controller = data.controller;
          if (incCtrlAt > latestControllerUpdatedAt) latestControllerUpdatedAt = incCtrlAt;
        }
      }
      if (data.state) {
        var incStateAt = Number(data.state.updatedAt || 0);
        if (!currentData.state || latestStateUpdatedAt === 0 || incStateAt === 0 || incStateAt >= latestStateUpdatedAt) {
          currentData.state = data.state;
          if (incStateAt > latestStateUpdatedAt) latestStateUpdatedAt = incStateAt;
        }
      }
      syncScene();
    } catch (e) {}
  }

  function fetchBootstrap() {
    return fetch("/api/overlay-out/" + encodeURIComponent(sessionId) + "/bootstrap", { cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) { if (d) applyPayload(d); })
      .catch(function () {});
  }

  fetchBootstrap();

  if (typeof BroadcastChannel !== "undefined") {
    try {
      var bc = new BroadcastChannel("keyscore_overlay_out");
      bc.onmessage = function (ev) {
        var msg = ev && ev.data;
        if (msg && (!msg.sessionId || msg.sessionId === sessionId)) {
          applyPayload(msg);
        }
      };
    } catch (e) {}
  }

  var pollTimer = null;
  if (typeof EventSource !== "undefined") {
    var es = new EventSource("/api/overlay-out/" + encodeURIComponent(sessionId) + "/stream");
    es.onmessage = function (ev) {
      try {
        applyPayload(JSON.parse(ev.data));
      } catch (e) {}
    };
    es.onerror = function () {
      if (!pollTimer) {
        pollTimer = setInterval(fetchBootstrap, 1800);
      }
    };
  } else {
    pollTimer = setInterval(fetchBootstrap, 1500);
  }
})();
</script>
</body>
</html>`;
}

