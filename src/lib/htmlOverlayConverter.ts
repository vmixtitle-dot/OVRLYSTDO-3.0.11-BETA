import type {
  OverlayElement,
  OverlayElementType,
  OverlayTemplate,
  ShapePoint,
} from "../types";
import {
  buildCssClipPath,
  createOverlayElement,
  isTextLikeElementType,
} from "./overlayEngine.ts";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function unescapeHtml(text: string): string {
  return text
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ");
}

function fmtNum(n: number, decimals = 2): number {
  if (!Number.isFinite(n)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round(n * factor) / factor;
}

function textAlignToFlexJustify(align: OverlayElement["textAlign"]): string {
  if (align === "left") return "flex-start";
  if (align === "right") return "flex-end";
  return "center";
}

function flexJustifyToTextAlign(justify: string | undefined): OverlayElement["textAlign"] {
  const j = (justify || "").toLowerCase().trim();
  if (j === "flex-start" || j === "start" || j === "left") return "left";
  if (j === "flex-end" || j === "end" || j === "right") return "right";
  return "center";
}

export function templateToEditableHtml(
  template: OverlayTemplate,
  options?: { title?: string }
): string {
  const stageW = template.width > 0 ? template.width : 1920;
  const stageH = template.height > 0 ? template.height : 1080;
  const title = options?.title?.trim() || template.name || "AI Scanned HTML Design";

  const layerMarkup = template.elements
    .map((el) => {
      const styles: string[] = [
        "position: absolute",
        `left: ${fmtNum(el.x)}%`,
        `top: ${fmtNum(el.y)}%`,
        `width: ${fmtNum(el.w)}%`,
        `height: ${fmtNum(el.h)}%`,
      ];

      if (typeof el.zOffset === "number" && el.zOffset !== 0) {
        styles.push(`z-index: ${10 + Math.round(el.zOffset)}`);
      }
      if (el.opacity !== 1) {
        styles.push(`opacity: ${fmtNum(el.opacity, 3)}`);
      }
      if (el.rotation && Math.abs(el.rotation) > 0.05) {
        styles.push(`transform: rotate(${fmtNum(el.rotation, 1)}deg)`);
      }

      const isText = isTextLikeElementType(el.type);
      const clipPath = !isText && el.type !== "image" ? buildCssClipPath(el) : undefined;
      if (clipPath) {
        styles.push(`clip-path: ${clipPath}`);
      }

      if (el.fillGradient) {
        styles.push(`background: ${el.fillGradient}`);
      } else if (el.fillColor && el.fillColor !== "transparent") {
        styles.push(`background-color: ${el.fillColor}`);
      }

      if (el.strokeWidth > 0 && el.strokeColor && el.strokeColor !== "transparent") {
        styles.push(
          `border: ${fmtNum(el.strokeWidth, 1)}px ${el.strokeStyle || "solid"} ${el.strokeColor}`
        );
      }

      if (el.type === "circle") {
        styles.push("border-radius: 50%");
      } else if (el.borderRadius > 0) {
        styles.push(`border-radius: ${fmtNum(el.borderRadius, 1)}px`);
      }

      if (el.shadowBlur && el.shadowBlur > 0) {
        styles.push(
          `box-shadow: 0px 4px ${fmtNum(el.shadowBlur, 1)}px ${
            el.shadowColor || "rgba(0,0,0,0.55)"
          }`
        );
      }

      const attrs: string[] = [
        `class="ov-layer ov-${escapeHtml(el.type)}"`,
        `data-layer-id="${escapeHtml(el.id)}"`,
        `data-layer-name="${escapeHtml(el.name)}"`,
        `data-layer-type="${escapeHtml(el.type)}"`,
      ];
      if (el.groupName) {
        attrs.push(`data-group="${escapeHtml(el.groupName)}"`);
      }
      if (el.bindingKey) {
        attrs.push(`data-binding="${escapeHtml(el.bindingKey)}"`);
      }
      if (!el.visible) {
        styles.push("display: none");
      }

      if (el.type === "image") {
        const fit = el.imageSizeMode || "contain";
        const src = el.imageUrl || "";
        return `    <div ${attrs.join(" ")} style="${styles.join("; ")}; overflow: hidden;">\n      <img src="${escapeHtml(
          src
        )}" alt="${escapeHtml(el.name)}" style="width: 100%; height: 100%; object-fit: ${escapeHtml(
          fit
        )}; display: block;" />\n    </div>`;
      }

      if (isText) {
        styles.push("display: flex");
        styles.push("align-items: center");
        styles.push(`justify-content: ${textAlignToFlexJustify(el.textAlign)}`);
        styles.push(`text-align: ${el.textAlign || "center"}`);
        styles.push(`color: ${el.textColor || "#ffffff"}`);
        styles.push(`font-family: ${el.fontFamily || "'Barlow Condensed', sans-serif"}`);
        styles.push(`font-size: ${fmtNum(el.fontSize || 32, 1)}px`);
        styles.push(
          `font-weight: ${
            el.fontWeight === "black"
              ? "900"
              : el.fontWeight === "bold"
                ? "700"
                : "400"
          }`
        );
        if (el.fontStyle === "italic") styles.push("font-style: italic");
        if (el.textDecoration && el.textDecoration !== "none") {
          styles.push(`text-decoration: ${el.textDecoration}`);
        }
        if (el.letterSpacing) styles.push(`letter-spacing: ${fmtNum(el.letterSpacing, 1)}px`);
        if (el.lineHeight) styles.push(`line-height: ${fmtNum(el.lineHeight, 2)}`);
        if (el.textTransform && el.textTransform !== "none") {
          styles.push(`text-transform: ${el.textTransform}`);
        }
        styles.push("white-space: nowrap");
        styles.push("overflow: hidden");

        const displayText = el.text ?? "";
        return `    <div ${attrs.join(" ")} style="${styles.join("; ")};">${escapeHtml(
          displayText
        )}</div>`;
      }

      return `    <div ${attrs.join(" ")} style="${styles.join("; ")};"></div>`;
    })
    .join("\n");

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <meta name="keyscore-category" content="${escapeHtml(template.category || "AI Scan HTML")}" />
  <meta name="keyscore-sport" content="${escapeHtml(template.sport || "general")}" />
  <title>${escapeHtml(title)}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 100%;
      height: 100%;
      background: transparent;
      overflow: hidden;
      font-family: 'Barlow Condensed', 'Inter', system-ui, sans-serif;
    }
    #overlay-viewport {
      position: relative;
      width: 100vw;
      height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: hidden;
    }
    #overlay-stage {
      position: relative;
      width: ${stageW}px;
      height: ${stageH}px;
      flex-shrink: 0;
      transform-origin: center center;
      overflow: hidden;
    }
    .ov-layer {
      position: absolute;
      box-sizing: border-box;
    }
  </style>
</head>
<body>
  <div id="overlay-viewport">
    <div id="overlay-stage" data-width="${stageW}" data-height="${stageH}">
${layerMarkup}
    </div>
  </div>
  <script>
    (function fitOverlayStage() {
      var stage = document.getElementById("overlay-stage");
      if (!stage) return;
      function resize() {
        var scale = Math.min(window.innerWidth / ${stageW}, window.innerHeight / ${stageH});
        stage.style.transform = "scale(" + scale + ")";
      }
      window.addEventListener("resize", resize);
      resize();
    })();
  </script>
</body>
</html>
`;
}

function parseStyleDeclarations(styleText: string): Record<string, string> {
  const map: Record<string, string> = {};
  if (!styleText) return map;
  let current = "";
  let parenDepth = 0;
  let quote: string | null = null;
  const decls: string[] = [];

  for (let i = 0; i < styleText.length; i++) {
    const ch = styleText[i];
    if (quote) {
      current += ch;
      if (ch === quote && styleText[i - 1] !== "\\") quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === "(") parenDepth++;
    else if (ch === ")" && parenDepth > 0) parenDepth--;
    if (ch === ";" && parenDepth === 0) {
      if (current.trim()) decls.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  if (current.trim()) decls.push(current.trim());

  for (const decl of decls) {
    const colon = decl.indexOf(":");
    if (colon <= 0) continue;
    const key = decl.slice(0, colon).trim().toLowerCase();
    const val = decl.slice(colon + 1).trim();
    if (key) map[key] = val;
  }
  return map;
}

function parseCssRuleBlocks(html: string): Map<string, Record<string, string>> {
  const rules = new Map<string, Record<string, string>>();
  const styleBlocks = html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi);
  for (const match of styleBlocks) {
    const css = match[1] || "";
    const ruleRegex = /([^{}]+)\{([^{}]+)\}/g;
    let rm: RegExpExecArray | null;
    while ((rm = ruleRegex.exec(css)) !== null) {
      const selectorGroup = rm[1].trim();
      const body = parseStyleDeclarations(rm[2]);
      for (const sel of selectorGroup.split(",")) {
        const cleanSel = sel.trim();
        if (!cleanSel) continue;
        rules.set(cleanSel, { ...(rules.get(cleanSel) || {}), ...body });
      }
    }
  }
  return rules;
}

function parseAttributes(attrString: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([a-zA-Z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  let m: RegExpExecArray | null;
  while ((m = attrRegex.exec(attrString)) !== null) {
    const key = m[1].toLowerCase();
    const val = m[2] ?? m[3] ?? m[4] ?? "";
    attrs[key] = unescapeHtml(val);
  }
  return attrs;
}

function parseCssPercentOrPx(
  val: string | undefined,
  axisPixels: number
): number | null {
  if (!val) return null;
  const clean = val.trim().toLowerCase();
  if (clean.endsWith("%")) {
    const n = parseFloat(clean.slice(0, -1));
    return Number.isFinite(n) ? n : null;
  }
  if (clean.endsWith("px")) {
    const n = parseFloat(clean.slice(0, -2));
    return Number.isFinite(n) ? (n / axisPixels) * 100 : null;
  }
  if (clean === "0") return 0;
  return null;
}

function parseCssPxNumber(val: string | undefined): number | null {
  if (!val) return null;
  const m = val.trim().match(/(-?\d+(?:\.\d+)?)/);
  if (!m) return null;
  const n = parseFloat(m[1]);
  return Number.isFinite(n) ? n : null;
}

function parsePolygonClipPath(clipPath: string | undefined): ShapePoint[] | undefined {
  if (!clipPath) return undefined;
  const m = clipPath.match(/polygon\(([^)]+)\)/i);
  if (!m) return undefined;
  const pts: ShapePoint[] = [];
  for (const pair of m[1].split(",")) {
    const parts = pair.trim().split(/\s+/);
    if (parts.length >= 2) {
      const x = parseFloat(parts[0].replace("%", ""));
      const y = parseFloat(parts[1].replace("%", ""));
      if (Number.isFinite(x) && Number.isFinite(y)) {
        pts.push({
          x: Math.max(0, Math.min(100, fmtNum(x, 2))),
          y: Math.max(0, Math.min(100, fmtNum(y, 2))),
        });
      }
    }
  }
  return pts.length >= 3 ? pts : undefined;
}

function parseBorderCss(styles: Record<string, string>): {
  strokeWidth: number;
  strokeColor: string;
} {
  const border = styles["border"] || "";
  if (!border || border === "none" || border === "0") {
    return {
      strokeWidth: Math.max(0, parseCssPxNumber(styles["border-width"]) ?? 0),
      strokeColor: styles["border-color"] || "transparent",
    };
  }
  const widthMatch = border.match(/(\d+(?:\.\d+)?)px/i);
  const strokeWidth = widthMatch ? parseFloat(widthMatch[1]) : 1;
  const colorMatch = border.match(
    /(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)|hsla?\([^)]+\)|[a-zA-Z]+)$/i
  );
  const strokeColor = colorMatch ? colorMatch[1] : "#38bdf8";
  return { strokeWidth, strokeColor };
}

interface ParsedHtmlNode {
  tag: string;
  attrs: Record<string, string>;
  innerHtml: string;
  rawText: string;
  hasChildBoxes: boolean;
}

const SELF_CLOSING_TAGS = new Set(["img", "br", "hr", "input", "meta", "link"]);

function extractRenderableHtmlElements(bodyHtml: string): ParsedHtmlNode[] {
  const nodes: ParsedHtmlNode[] = [];
  const rootHtml = bodyHtml
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
    .replace(/<head\b[^>]*>[\s\S]*?<\/head>/gi, "");

  const stack: Array<{
    tag: string;
    attrs: Record<string, string>;
    startInner: number;
    hasChildBoxes: boolean;
  }> = [];

  const tagRegex = /<(\/?)([a-zA-Z][a-zA-Z0-9-]*)([^>]*?)(\/?)>/g;
  let m: RegExpExecArray | null;
  while ((m = tagRegex.exec(rootHtml)) !== null) {
    const isClosing = m[1] === "/";
    const tag = m[2].toLowerCase();
    const attrStr = m[3] || "";
    const isSelfClose = m[4] === "/" || SELF_CLOSING_TAGS.has(tag);

    if (tag === "script" || tag === "style" || tag === "head" || tag === "meta" || tag === "link") {
      continue;
    }

    if (!isClosing && isSelfClose) {
      if (tag === "img") {
        const attrs = parseAttributes(attrStr);
        if (stack.length > 0 && (stack[stack.length - 1].attrs.class || "").includes("ov-image")) {
          // Handled as child of .ov-image wrapper
        } else {
          nodes.push({
            tag: "img",
            attrs,
            innerHtml: "",
            rawText: "",
            hasChildBoxes: false,
          });
        }
      }
      continue;
    }

    if (!isClosing) {
      const attrs = parseAttributes(attrStr);
      if (stack.length > 0) {
        stack[stack.length - 1].hasChildBoxes = true;
      }
      stack.push({
        tag,
        attrs,
        startInner: m.index + m[0].length,
        hasChildBoxes: false,
      });
    } else {
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].tag === tag) {
          const popped = stack.splice(i, 1)[0];
          const innerHtml = rootHtml.slice(popped.startInner, m.index);
          const id = (popped.attrs.id || "").toLowerCase();
          if (
            popped.tag === "html" ||
            popped.tag === "body" ||
            id === "overlay-viewport" ||
            id === "overlay-stage"
          ) {
            break;
          }
          const rawText = unescapeHtml(
            innerHtml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim()
          );
          nodes.push({
            tag: popped.tag,
            attrs: popped.attrs,
            innerHtml,
            rawText,
            hasChildBoxes: popped.hasChildBoxes,
          });
          break;
        }
      }
    }
  }

  // Filter out pure container wrappers that wrap children without explicit ov-layer
  return nodes.filter((node) => {
    const cls = node.attrs.class || "";
    if (cls.includes("ov-layer") || node.attrs["data-layer-type"]) return true;
    if (node.tag === "img") return Boolean(node.attrs.src);
    if (node.hasChildBoxes) {
      // Keep wrapper only if it explicitly renders a background/border box
      const style = parseStyleDeclarations(node.attrs.style || "");
      return Boolean(style["background"] || style["background-color"] || style["border"]);
    }
    return Boolean(node.rawText || node.attrs.style || node.attrs.class);
  });
}

export function parseEditableHtmlToTemplate(
  htmlSource: string,
  fallbackName = "Imported HTML Design"
): OverlayTemplate | null {
  if (!htmlSource || typeof htmlSource !== "string") return null;
  const trimmed = htmlSource.trim();
  if (!trimmed.includes("<") || !trimmed.includes(">")) return null;

  const titleMatch = trimmed.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  const titleName = titleMatch ? unescapeHtml(titleMatch[1]).trim() : "";
  const categoryMatch = trimmed.match(
    /<meta\b[^>]*name=["']keyscore-category["'][^>]*content=["']([^"']*)["'][^>]*>/i
  );
  const sportMatch = trimmed.match(
    /<meta\b[^>]*name=["']keyscore-sport["'][^>]*content=["']([^"']*)["'][^>]*>/i
  );
  const stageMetaMatch = trimmed.match(
    /<div\b[^>]*id=["']overlay-stage["']([^>]*)>/i
  );
  const stageAttrs = stageMetaMatch ? parseAttributes(stageMetaMatch[1]) : {};
  const stageW = Math.max(320, Number(stageAttrs["data-width"] || 1920) || 1920);
  const stageH = Math.max(240, Number(stageAttrs["data-height"] || 1080) || 1080);

  const cssRules = parseCssRuleBlocks(trimmed);
  const bodyMatch = trimmed.match(/<body\b[^>]*>([\s\S]*?)<\/body>/i);
  const bodyHtml = bodyMatch ? bodyMatch[1] : trimmed;

  const rawNodes = extractRenderableHtmlElements(bodyHtml);
  const elements: OverlayElement[] = [];

  rawNodes.forEach((node, idx) => {
    const mergedStyles: Record<string, string> = {};
    if (cssRules.has(node.tag)) Object.assign(mergedStyles, cssRules.get(node.tag));
    if (node.attrs.class) {
      for (const cls of node.attrs.class.split(/\s+/)) {
        if (cls && cssRules.has(`.${cls}`)) {
          Object.assign(mergedStyles, cssRules.get(`.${cls}`));
        }
      }
    }
    if (node.attrs.id && cssRules.has(`#${node.attrs.id}`)) {
      Object.assign(mergedStyles, cssRules.get(`#${node.attrs.id}`));
    }
    Object.assign(mergedStyles, parseStyleDeclarations(node.attrs.style || ""));

    const xPct = parseCssPercentOrPx(mergedStyles["left"], stageW);
    const yPct = parseCssPercentOrPx(mergedStyles["top"], stageH);
    const wPct = parseCssPercentOrPx(mergedStyles["width"], stageW);
    const hPct = parseCssPercentOrPx(mergedStyles["height"], stageH);

    // Embedded image detection
    const nestedImgMatch = node.innerHtml.match(/<img\b([^>]*)>/i);
    const imgAttrs =
      node.tag === "img"
        ? node.attrs
        : nestedImgMatch
          ? parseAttributes(nestedImgMatch[1])
          : null;
    const imgSrc = imgAttrs?.src || "";

    const dataType = (node.attrs["data-layer-type"] || "").toLowerCase();
    const polygonPts = parsePolygonClipPath(mergedStyles["clip-path"]);
    const backgroundRaw = mergedStyles["background"] || "";
    const bgColorRaw = mergedStyles["background-color"] || "";
    const hasGradient = /gradient\(/i.test(backgroundRaw);
    const fillGradient = hasGradient ? backgroundRaw : undefined;
    const fillColor = !hasGradient
      ? bgColorRaw ||
        (backgroundRaw && !backgroundRaw.includes("url(") ? backgroundRaw : "") ||
        "transparent"
      : "#0f172a";

    const radiusRaw = mergedStyles["border-radius"] || "";
    const isCircleRadius = radiusRaw.includes("50%") || parseCssPxNumber(radiusRaw) === 9999;
    const { strokeWidth, strokeColor } = parseBorderCss(mergedStyles);
    const borderRadius = isCircleRadius ? 0 : Math.max(0, parseCssPxNumber(radiusRaw) ?? 0);

    let rotation = 0;
    const rotMatch = (mergedStyles["transform"] || "").match(/rotate\((-?\d+(?:\.\d+)?)deg\)/i);
    if (rotMatch) rotation = parseFloat(rotMatch[1]) || 0;

    const opacity =
      mergedStyles["opacity"] !== undefined && Number.isFinite(parseFloat(mergedStyles["opacity"]))
        ? Math.max(0, Math.min(1, parseFloat(mergedStyles["opacity"])))
        : 1;

    const displayNone = (mergedStyles["display"] || "").toLowerCase() === "none";

    // Determine element type
    let elType: OverlayElementType = "rect";
    if (
      dataType === "rect" ||
      dataType === "circle" ||
      dataType === "triangle" ||
      dataType === "wedge" ||
      dataType === "polygon" ||
      dataType === "text" ||
      dataType === "ticker" ||
      dataType === "credit" ||
      dataType === "image"
    ) {
      elType = dataType;
    } else if (imgSrc) {
      elType = "image";
    } else if (polygonPts) {
      elType = "polygon";
    } else if (isCircleRadius) {
      elType = "circle";
    } else if (node.rawText) {
      elType = "text";
    }

    const defaultW = elType === "text" ? 26 : 18;
    const defaultH = elType === "text" ? 7 : 10;
    const x = xPct ?? fmtNum(6 + (idx % 4) * 4, 1);
    const y = yPct ?? fmtNum(10 + Math.floor(idx / 4) * 12, 1);
    const w = wPct ?? defaultW;
    const h = hPct ?? defaultH;

    // Skip empty invisible divs with no style, no image, no text
    const hasVisual =
      elType === "image" ||
      isTextLikeElementType(elType) ||
      Boolean(fillGradient) ||
      (fillColor !== "transparent" && fillColor !== "none") ||
      strokeWidth > 0 ||
      Boolean(polygonPts);
    if (!hasVisual) return;

    const fwRaw = (mergedStyles["font-weight"] || "").toLowerCase();
    const fontWeight: OverlayElement["fontWeight"] =
      fwRaw === "900" || fwRaw === "black" || node.tag === "h1"
        ? "black"
        : fwRaw === "400" || fwRaw === "normal"
          ? "normal"
          : "bold";

    const alignRaw =
      mergedStyles["text-align"] || flexJustifyToTextAlign(mergedStyles["justify-content"]);
    const textAlign: OverlayElement["textAlign"] =
      alignRaw === "left" || alignRaw === "right" ? alignRaw : "center";

    const name =
      node.attrs["data-layer-name"] ||
      imgAttrs?.alt ||
      (isTextLikeElementType(elType) && node.rawText
        ? node.rawText.slice(0, 28)
        : `HTML ${elType.toUpperCase()} ${elements.length + 1}`);

    const zIdxRaw = parseInt(mergedStyles["z-index"] || "", 10);
    const zOffset = Number.isFinite(zIdxRaw) ? zIdxRaw - 10 : 0;

    elements.push(
      createOverlayElement(elType, {
        id: node.attrs["data-layer-id"] || `html-el-${Date.now().toString(36)}-${idx}`,
        name,
        groupName: node.attrs["data-group"] || "HTML Import",
        bindingKey: node.attrs["data-binding"] || undefined,
        x: Math.max(-10, Math.min(98, fmtNum(x, 2))),
        y: Math.max(-10, Math.min(98, fmtNum(y, 2))),
        w: Math.max(1, Math.min(100, fmtNum(w, 2))),
        h: Math.max(1, Math.min(100, fmtNum(h, 2))),
        rotation: fmtNum(rotation, 1),
        opacity: fmtNum(opacity, 3),
        visible: !displayNone,
        zOffset,
        fillColor: elType === "image" ? "transparent" : fillColor,
        fillGradient,
        strokeColor,
        strokeWidth: fmtNum(strokeWidth, 1),
        borderRadius: fmtNum(borderRadius, 1),
        points: polygonPts,
        imageUrl: elType === "image" ? imgSrc : undefined,
        imageSizeMode:
          elType === "image"
            ? (mergedStyles["object-fit"] as OverlayElement["imageSizeMode"]) || "contain"
            : undefined,
        text: isTextLikeElementType(elType) ? node.rawText : undefined,
        textColor: mergedStyles["color"] || "#ffffff",
        fontFamily: mergedStyles["font-family"] || "'Barlow Condensed', sans-serif",
        fontSize: Math.max(10, Math.min(200, parseCssPxNumber(mergedStyles["font-size"]) ?? 32)),
        fontWeight,
        fontStyle: (mergedStyles["font-style"] || "").toLowerCase() === "italic" ? "italic" : "normal",
        textDecoration: (mergedStyles["text-decoration"] || "").toLowerCase().includes("underline")
          ? "underline"
          : "none",
        textAlign,
        letterSpacing: parseCssPxNumber(mergedStyles["letter-spacing"]) ?? 0,
        lineHeight: parseFloat(mergedStyles["line-height"] || "") || 1.1,
      })
    );
  });

  if (elements.length === 0) return null;

  return {
    id: `tpl-html-${Date.now().toString(36)}`,
    name: (titleName || fallbackName).slice(0, 80),
    sport: (sportMatch?.[1] as OverlayTemplate["sport"]) || "general",
    category: categoryMatch?.[1]?.trim() || "HTML Design",
    width: stageW,
    height: stageH,
    fps: 24,
    elements,
    updatedAt: Date.now(),
  };
}
