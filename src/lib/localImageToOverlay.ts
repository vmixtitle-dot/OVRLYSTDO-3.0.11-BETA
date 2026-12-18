import type { OverlayElement, OverlayTemplate, SportType } from "../types";
import { createOverlayElement } from "./overlayEngine";

export interface ExtractedRegion {
  xPct: number;
  yPct: number;
  wPct: number;
  hPct: number;
  dominantHex: string;
  secondaryHex: string;
  colorVariance: number;
  aspectRatio: number;
  kind: "shape" | "image";
  fillRatio: number;
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
  );
}

/**
 * Deterministic grid-connected foreground extractor over RGBA pixel buffer.
 * Identifies dominant backdrop color (or alpha transparency), groups active
 * foreground regions into bounding boxes, and classifies flat plates as shapes
 * vs multi-colored emblems/badges as cropped image/logo layers.
 */
export function extractRegionsFromRgbaBuffer(
  rgba: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number
): ExtractedRegion[] {
  if (width < 4 || height < 4 || rgba.length < width * height * 4) {
    return [];
  }

  // Sample 4 corners to infer background color (or transparent background)
  const cornerCoords = [
    [1, 1],
    [width - 2, 1],
    [1, height - 2],
    [width - 2, height - 2],
  ];
  let bgR = 0;
  let bgG = 0;
  let bgB = 0;
  let bgA = 0;
  for (const [cx, cy] of cornerCoords) {
    const idx = (cy * width + cx) * 4;
    bgR += rgba[idx];
    bgG += rgba[idx + 1];
    bgB += rgba[idx + 2];
    bgA += rgba[idx + 3];
  }
  bgR /= cornerCoords.length;
  bgG /= cornerCoords.length;
  bgB /= cornerCoords.length;
  bgA /= cornerCoords.length;
  const transparentBg = bgA < 40;

  // Downsample into a 64x36 grid for fast, resolution-independent region detection
  const cols = Math.min(64, width);
  const rows = Math.min(36, height);
  const cellW = width / cols;
  const cellH = height / rows;

  const activeGrid = new Uint8Array(cols * rows);
  const cellColors: Array<[number, number, number]> = new Array(cols * rows);
  const cellMinLum = new Float32Array(cols * rows);
  const cellMaxLum = new Float32Array(cols * rows);
  const cellMinR = new Uint8Array(cols * rows);
  const cellMaxR = new Uint8Array(cols * rows);
  const cellMinG = new Uint8Array(cols * rows);
  const cellMaxG = new Uint8Array(cols * rows);
  const cellMinB = new Uint8Array(cols * rows);
  const cellMaxB = new Uint8Array(cols * rows);

  for (let gy = 0; gy < rows; gy++) {
    const py0 = Math.floor(gy * cellH);
    const py1 = Math.min(height, Math.max(py0 + 1, Math.floor((gy + 1) * cellH)));
    for (let gx = 0; gx < cols; gx++) {
      const px0 = Math.floor(gx * cellW);
      const px1 = Math.min(width, Math.max(px0 + 1, Math.floor((gx + 1) * cellW)));
      let sR = 0;
      let sG = 0;
      let sB = 0;
      let sA = 0;
      let nPx = 0;
      let minL = 255;
      let maxL = 0;
      let minR = 255;
      let maxR = 0;
      let minG = 255;
      let maxG = 0;
      let minB = 255;
      let maxB = 0;

      for (let py = py0; py < py1; py++) {
        for (let px = px0; px < px1; px++) {
          const idx = (py * width + px) * 4;
          const pr = rgba[idx];
          const pg = rgba[idx + 1];
          const pb = rgba[idx + 2];
          const pa = rgba[idx + 3];
          sR += pr;
          sG += pg;
          sB += pb;
          sA += pa;
          nPx++;
          if (pa > 36) {
            const lum = 0.299 * pr + 0.587 * pg + 0.114 * pb;
            if (lum < minL) minL = lum;
            if (lum > maxL) maxL = lum;
            if (pr < minR) minR = pr;
            if (pr > maxR) maxR = pr;
            if (pg < minG) minG = pg;
            if (pg > maxG) maxG = pg;
            if (pb < minB) minB = pb;
            if (pb > maxB) maxB = pb;
          }
        }
      }

      const r = sR / Math.max(1, nPx);
      const g = sG / Math.max(1, nPx);
      const b = sB / Math.max(1, nPx);
      const a = sA / Math.max(1, nPx);
      const cIdx = gy * cols + gx;
      cellColors[cIdx] = [r, g, b];
      cellMinLum[cIdx] = minL;
      cellMaxLum[cIdx] = maxL;
      cellMinR[cIdx] = minR;
      cellMaxR[cIdx] = maxR;
      cellMinG[cIdx] = minG;
      cellMaxG[cIdx] = maxG;
      cellMinB[cIdx] = minB;
      cellMaxB[cIdx] = maxB;

      if (transparentBg) {
        if (a > 36) activeGrid[cIdx] = 1;
      } else {
        const diff = Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB);
        if (a > 36 && diff > 48) {
          activeGrid[cIdx] = 1;
        }
      }
    }
  }

  // Connected-component labeling (8-way adjacency) on the downsampled grid
  const visited = new Uint8Array(cols * rows);
  const regions: ExtractedRegion[] = [];
  const dirs = [
    [-1, -1],
    [0, -1],
    [1, -1],
    [-1, 0],
    [1, 0],
    [-1, 1],
    [0, 1],
    [1, 1],
  ];

  for (let sy = 0; sy < rows; sy++) {
    for (let sx = 0; sx < cols; sx++) {
      const startIdx = sy * cols + sx;
      if (!activeGrid[startIdx] || visited[startIdx]) continue;

      const queue: number[] = [startIdx];
      visited[startIdx] = 1;
      let minX = sx;
      let maxX = sx;
      let minY = sy;
      let maxY = sy;
      let count = 0;
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let minLum = 255;
      let maxLum = 0;
      let rMin = 255;
      let rMax = 0;
      let gMin = 255;
      let gMax = 0;
      let bMin = 255;
      let bMax = 0;
      let darkRgb: [number, number, number] = [15, 23, 42];
      let brightRgb: [number, number, number] = [248, 250, 252];

      while (queue.length > 0) {
        const cur = queue.pop()!;
        const cx = cur % cols;
        const cy = Math.floor(cur / cols);
        minX = Math.min(minX, cx);
        maxX = Math.max(maxX, cx);
        minY = Math.min(minY, cy);
        maxY = Math.max(maxY, cy);
        count++;

        const [cr, cg, cb] = cellColors[cur];
        sumR += cr;
        sumG += cg;
        sumB += cb;
        const cMinL = cellMinLum[cur];
        const cMaxL = cellMaxLum[cur];
        if (cMinL < minLum) {
          minLum = cMinL;
          darkRgb = [cr, cg, cb];
        }
        if (cMaxL > maxLum) {
          maxLum = cMaxL;
          brightRgb = [cr, cg, cb];
        }
        if (cellMinR[cur] < rMin) rMin = cellMinR[cur];
        if (cellMaxR[cur] > rMax) rMax = cellMaxR[cur];
        if (cellMinG[cur] < gMin) gMin = cellMinG[cur];
        if (cellMaxG[cur] > gMax) gMax = cellMaxG[cur];
        if (cellMinB[cur] < bMin) bMin = cellMinB[cur];
        if (cellMaxB[cur] > bMax) bMax = cellMaxB[cur];

        for (const [dx, dy] of dirs) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
          const nIdx = ny * cols + nx;
          if (activeGrid[nIdx] && !visited[nIdx]) {
            visited[nIdx] = 1;
            queue.push(nIdx);
          }
        }
      }

      if (count < 2) continue;

      const boxCells = (maxX - minX + 1) * (maxY - minY + 1);
      const xPct = Math.round(((minX / cols) * 100) * 10) / 10;
      const yPct = Math.round(((minY / rows) * 100) * 10) / 10;
      const wPct = Math.round((((maxX - minX + 1) / cols) * 100) * 10) / 10;
      const hPct = Math.round((((maxY - minY + 1) / rows) * 100) * 10) / 10;
      const fillRatio = count / Math.max(1, boxCells);
      const colorVariance = maxLum - minLum;
      const rgbSpread = (rMax - rMin) + (gMax - gMin) + (bMax - bMin);
      const aspectRatio = wPct / Math.max(0.5, hPct);

      // Classify square/compact high-variance or multi-hue areas as logos/images; wide uniform plates as shapes
      const isLogoLike =
        ((colorVariance > 55 || rgbSpread > 130) && aspectRatio < 2.4 && wPct < 24 && hPct < 36) ||
        (fillRatio < 0.72 && (colorVariance > 70 || rgbSpread > 140) && wPct < 35);

      regions.push({
        xPct,
        yPct,
        wPct,
        hPct,
        dominantHex: rgbToHex(sumR / count, sumG / count, sumB / count),
        secondaryHex: rgbToHex(
          colorVariance > 50 ? brightRgb[0] : darkRgb[0],
          colorVariance > 50 ? brightRgb[1] : darkRgb[1],
          colorVariance > 50 ? brightRgb[2] : darkRgb[2]
        ),
        colorVariance: Math.round(colorVariance),
        aspectRatio: Math.round(aspectRatio * 100) / 100,
        kind: isLogoLike ? "image" : "shape",
        fillRatio: Math.round(fillRatio * 100) / 100,
      });
    }
  }

  // Largest background plates first, smaller badges/logos on top
  regions.sort((a, b) => b.wPct * b.hPct - a.wPct * a.hPct);
  return regions.slice(0, 18);
}

export async function convertImageDataUrlLocally(
  imageDataUrl: string,
  templateName = "Local HTML Scan",
  sport: SportType | "general" = "general"
): Promise<OverlayTemplate> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = reject;
    el.src = imageDataUrl;
  });

  const nw = img.naturalWidth || img.width || 1280;
  const nh = img.naturalHeight || img.height || 720;

  const sampleW = Math.min(320, nw);
  const sampleH = Math.min(180, nh);
  const canvas = document.createElement("canvas");
  canvas.width = sampleW;
  canvas.height = sampleH;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context unavailable.");
  }
  ctx.drawImage(img, 0, 0, sampleW, sampleH);
  const imgData = ctx.getImageData(0, 0, sampleW, sampleH);
  const regions = extractRegionsFromRgbaBuffer(imgData.data, sampleW, sampleH);

  const elements: OverlayElement[] = [];

  if (regions.length === 0) {
    elements.push(
      createOverlayElement("image", {
        id: `local-img-${Date.now().toString(36)}`,
        name: "Full Scanned Graphic",
        x: 5,
        y: 5,
        w: 90,
        h: 90,
        imageUrl: imageDataUrl,
        imageSizeMode: "contain",
      })
    );
  } else {
    regions.forEach((reg, idx) => {
      if (reg.kind === "image") {
        const sx = Math.max(0, Math.round((reg.xPct / 100) * nw));
        const sy = Math.max(0, Math.round((reg.yPct / 100) * nh));
        const sw = Math.max(4, Math.min(nw - sx, Math.round((reg.wPct / 100) * nw)));
        const sh = Math.max(4, Math.min(nh - sy, Math.round((reg.hPct / 100) * nh)));
        const cropCanvas = document.createElement("canvas");
        cropCanvas.width = sw;
        cropCanvas.height = sh;
        const cropCtx = cropCanvas.getContext("2d");
        let croppedUrl = imageDataUrl;
        if (cropCtx) {
          cropCtx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
          croppedUrl = cropCanvas.toDataURL("image/png");
        }
        elements.push(
          createOverlayElement("image", {
            id: `local-logo-${Date.now().toString(36)}-${idx}`,
            name: `Logo / Badge ${idx + 1}`,
            groupName: "Local Pixel Scan",
            x: reg.xPct,
            y: reg.yPct,
            w: reg.wPct,
            h: reg.hPct,
            imageUrl: croppedUrl,
            imageSizeMode: "contain",
          })
        );
      } else {
        elements.push(
          createOverlayElement("rect", {
            id: `local-shape-${Date.now().toString(36)}-${idx}`,
            name: `Shape Plate ${idx + 1}`,
            groupName: "Local Pixel Scan",
            x: reg.xPct,
            y: reg.yPct,
            w: reg.wPct,
            h: reg.hPct,
            fillColor: reg.dominantHex,
            strokeColor: reg.secondaryHex,
            strokeWidth: 1,
            borderRadius: 6,
          })
        );
      }
    });
  }

  return {
    id: `tpl-local-scan-${Date.now().toString(36)}`,
    name: templateName.trim() || "Local HTML Scan",
    sport,
    category: "HTML Design",
    width: 1920,
    height: 1080,
    fps: 24,
    elements,
    updatedAt: Date.now(),
  };
}
