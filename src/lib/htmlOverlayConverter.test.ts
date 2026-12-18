import test from "node:test";
import assert from "node:assert/strict";
import {
  parseEditableHtmlToTemplate,
  templateToEditableHtml,
} from "./htmlOverlayConverter";
import { extractRegionsFromRgbaBuffer } from "./localImageToOverlay";
import { createOverlayElement } from "./overlayEngine";
import type { OverlayTemplate } from "../types";

test("templateToEditableHtml and parseEditableHtmlToTemplate round-trip shapes, polygons, logos, and text", () => {
  const tpl: OverlayTemplate = {
    id: "tpl-test-html",
    name: "Derby Scoreboard",
    sport: "futsal",
    category: "Sport Package",
    width: 1920,
    height: 1080,
    fps: 30,
    updatedAt: Date.now(),
    elements: [
      createOverlayElement("polygon", {
        id: "el-bg-wedge",
        name: "Background Wedge",
        x: 10,
        y: 80,
        w: 40,
        h: 10,
        fillColor: "#0f172a",
        fillGradient: "linear-gradient(135deg, #0f172a 0%, #1e3a8a 100%)",
        strokeColor: "#38bdf8",
        strokeWidth: 2,
        points: [
          { x: 4, y: 0 },
          { x: 100, y: 0 },
          { x: 96, y: 100 },
          { x: 0, y: 100 },
        ],
      }),
      createOverlayElement("image", {
        id: "el-home-logo",
        name: "Home Crest",
        x: 11,
        y: 81,
        w: 5,
        h: 8,
        imageUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
        imageSizeMode: "contain",
      }),
      createOverlayElement("text", {
        id: "el-score-text",
        name: "Score Display",
        x: 20,
        y: 82,
        w: 15,
        h: 6,
        text: "ARS 2 - 1 MCI",
        textColor: "#f8fafc",
        fontSize: 42,
        fontWeight: "black",
        textAlign: "center",
      }),
    ],
  };

  const html = templateToEditableHtml(tpl);
  assert.ok(html.includes("<!doctype html>"));
  assert.ok(html.includes("ARS 2 - 1 MCI"));
  assert.ok(html.includes("clip-path: polygon("));
  assert.ok(html.includes("data:image/png;base64,"));

  // Simulate user editing the HTML text & position before importing
  const editedHtml = html
    .replace("ARS 2 - 1 MCI", "LIV 3 - 0 CHE")
    .replace("left: 20%;", "left: 24%;");

  const imported = parseEditableHtmlToTemplate(editedHtml);
  assert.ok(imported, "Should parse edited HTML back into template");
  assert.equal(imported.name, "Derby Scoreboard");
  assert.equal(imported.elements.length, 3);

  const poly = imported.elements.find((e) => e.id === "el-bg-wedge");
  assert.equal(poly?.type, "polygon");
  assert.equal(poly?.points?.length, 4);
  assert.ok(poly?.fillGradient?.includes("linear-gradient"));

  const logo = imported.elements.find((e) => e.id === "el-home-logo");
  assert.equal(logo?.type, "image");
  assert.ok(logo?.imageUrl?.startsWith("data:image/png;base64,"));

  const score = imported.elements.find((e) => e.id === "el-score-text");
  assert.equal(score?.type, "text");
  assert.equal(score?.text, "LIV 3 - 0 CHE");
  assert.equal(score?.x, 24);
  assert.equal(score?.fontSize, 42);
  assert.equal(score?.fontWeight, "black");

  const appendedHtml = editedHtml.replace(
    "</body>",
    `<div class="ov-layer ov-text" style="left: 5%; top: 10%; width: 20%; height: 6%; color: #ffffff; font-size: 32px;">BONUS</div></body>`
  );
  const appendedParsed = parseEditableHtmlToTemplate(appendedHtml);
  assert.ok(appendedParsed);
  assert.ok(appendedParsed.elements.some((e) => e.text === "BONUS"));
});

test("parseEditableHtmlToTemplate parses generic HTML/CSS files with px coordinates and <style> rules", () => {
  const genericHtml = `<!doctype html>
  <html>
    <head>
      <title>Custom Lower Third</title>
      <style>
        .banner { background-color: #111827; border: 2px solid #f59e0b; border-radius: 10px; }
        .headline { color: #fef08a; font-size: 48px; font-weight: bold; }
      </style>
    </head>
    <body>
      <div class="banner" style="position:absolute; left:192px; top:864px; width:960px; height:108px;"></div>
      <img src="https://example.com/club.png" alt="Club Logo" style="position:absolute; left:210px; top:875px; width:96px; height:86px;" />
      <h1 class="headline" style="position:absolute; left:330px; top:880px; width:700px; height:72px;">BREAKING NEWS</h1>
    </body>
  </html>`;

  const parsed = parseEditableHtmlToTemplate(genericHtml);
  assert.ok(parsed);
  assert.equal(parsed.name, "Custom Lower Third");
  assert.equal(parsed.elements.length, 3);

  const shape = parsed.elements[0];
  assert.equal(shape.type, "rect");
  assert.equal(shape.x, 10); // 192 / 1920 * 100
  assert.equal(shape.y, 80); // 864 / 1080 * 100
  assert.equal(shape.w, 50);
  assert.equal(shape.h, 10);
  assert.equal(shape.fillColor, "#111827");
  assert.equal(shape.strokeColor, "#f59e0b");

  const img = parsed.elements[1];
  assert.equal(img.type, "image");
  assert.equal(img.imageUrl, "https://example.com/club.png");

  const text = parsed.elements[2];
  assert.equal(text.type, "text");
  assert.equal(text.text, "BREAKING NEWS");
  assert.equal(text.textColor, "#fef08a");
  assert.equal(text.fontSize, 48);
});

test("extractRegionsFromRgbaBuffer detects shape plates and high-variance logo regions cleanly", () => {
  const width = 128;
  const height = 72;
  const rgba = new Uint8ClampedArray(width * height * 4);

  // Fill transparent background
  rgba.fill(0);

  // Paint a wide uniform dark-blue scoreboard bar in the lower-third
  for (let y = 52; y < 66; y++) {
    for (let x = 20; x < 108; x++) {
      const i = (y * width + x) * 4;
      rgba[i] = 15;
      rgba[i + 1] = 23;
      rgba[i + 2] = 60;
      rgba[i + 3] = 255;
    }
  }

  // Paint a compact bright striped badge above-left
  for (let y = 10; y < 26; y++) {
    for (let x = 10; x < 24; x++) {
      const i = (y * width + x) * 4;
      const stripe = (x + y) % 2 === 0;
      rgba[i] = stripe ? 255 : 20;
      rgba[i + 1] = stripe ? 240 : 20;
      rgba[i + 2] = stripe ? 80 : 30;
      rgba[i + 3] = 255;
    }
  }

  // Paint a compact multi-hue red/blue emblem with low luminance contrast
  for (let y = 10; y < 26; y++) {
    for (let x = 92; x < 108; x++) {
      const i = (y * width + x) * 4;
      const half = x < 100;
      rgba[i] = half ? 220 : 20;
      rgba[i + 1] = 45;
      rgba[i + 2] = half ? 45 : 220;
      rgba[i + 3] = 255;
    }
  }

  const regions = extractRegionsFromRgbaBuffer(rgba, width, height);
  assert.ok(regions.length >= 3);
  const hasShape = regions.some((r) => r.kind === "shape" && r.wPct > 40);
  const logoRegions = regions.filter((r) => r.kind === "image" && r.wPct < 25);
  assert.ok(hasShape, "Should detect wide uniform bar as shape");
  assert.ok(logoRegions.length >= 2, "Should detect both multi-tone and multi-hue badges as image/logo");
});
