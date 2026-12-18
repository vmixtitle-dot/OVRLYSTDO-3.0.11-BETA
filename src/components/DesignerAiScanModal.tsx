import { useMemo, useRef, useState } from "react";
import {
  Code2,
  Download,
  Eye,
  FileCode2,
  GripHorizontal,
  Image as ImageIcon,
  Layers,
  ScanLine,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import type { AppLang, OverlayTemplate, SportType } from "../types";
import {
  parseEditableHtmlToTemplate,
  templateToEditableHtml,
} from "../lib/htmlOverlayConverter";
import { convertImageDataUrlLocally } from "../lib/localImageToOverlay";
import { isTextLikeElementType } from "../lib/overlayEngine";

interface DesignerAiScanModalProps {
  open: boolean;
  lang: AppLang;
  sport: SportType;
  onClose: () => void;
  onImportTemplate: (template: OverlayTemplate) => void;
}

async function cropImageRegionsForScannedTemplate(
  tpl: OverlayTemplate,
  sourceDataUrl: string
): Promise<OverlayTemplate> {
  const needsCrop = tpl.elements.some((el) => el.type === "image" && !el.imageUrl);
  if (!needsCrop || typeof Image === "undefined") return tpl;
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = sourceDataUrl;
    });
    const nw = img.naturalWidth || img.width;
    const nh = img.naturalHeight || img.height;
    if (!nw || !nh) return tpl;

    const updated = tpl.elements.map((el) => {
      if (el.type !== "image" || el.imageUrl) return el;
      const sx = Math.max(0, Math.round((el.x / 100) * nw));
      const sy = Math.max(0, Math.round((el.y / 100) * nh));
      const sw = Math.max(4, Math.min(nw - sx, Math.round((el.w / 100) * nw)));
      const sh = Math.max(4, Math.min(nh - sy, Math.round((el.h / 100) * nh)));
      const canvas = document.createElement("canvas");
      canvas.width = sw;
      canvas.height = sh;
      const ctx = canvas.getContext("2d");
      if (!ctx) return el;
      ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
      return { ...el, imageUrl: canvas.toDataURL("image/png") };
    });
    return { ...tpl, elements: updated };
  } catch {
    return tpl;
  }
}

export function DesignerAiScanModal({
  open,
  lang,
  sport,
  onClose,
  onImportTemplate,
}: DesignerAiScanModalProps) {
  const [pos, setPos] = useState(() => ({
    x: typeof window !== "undefined" ? Math.max(24, Math.round((window.innerWidth - 760) / 2)) : 120,
    y: typeof window !== "undefined" ? Math.max(24, Math.round((window.innerHeight - 620) / 2)) : 60,
  }));

  const [imagePreviewUrl, setImagePreviewUrl] = useState<string | null>(null);
  const [imageMimeType, setImageMimeType] = useState<string>("image/png");
  const [templateName, setTemplateName] = useState<string>("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [missingApiKey, setMissingApiKey] = useState(false);

  const [htmlCode, setHtmlCode] = useState<string>("");
  const [scannedTemplate, setScannedTemplate] = useState<OverlayTemplate | null>(null);
  const [viewMode, setViewMode] = useState<"preview" | "code">("preview");

  const imageInputRef = useRef<HTMLInputElement>(null);
  const htmlInputRef = useRef<HTMLInputElement>(null);

  const parsedPreviewTemplate = useMemo(() => {
    if (!htmlCode.trim()) return scannedTemplate;
    return parseEditableHtmlToTemplate(htmlCode, templateName.trim() || "Imported HTML Design") || scannedTemplate;
  }, [htmlCode, scannedTemplate, templateName]);

  const layerStats = useMemo(() => {
    const els = parsedPreviewTemplate?.elements || [];
    let shapes = 0;
    let logos = 0;
    let texts = 0;
    for (const el of els) {
      if (el.type === "image") logos++;
      else if (isTextLikeElementType(el.type)) texts++;
      else shapes++;
    }
    return { total: els.length, shapes, logos, texts };
  }, [parsedPreviewTemplate]);

  if (!open) return null;

  const startDrag = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button")) return;
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = pos.x;
    const origY = pos.y;
    const onMove = (ev: PointerEvent) => {
      const maxX = typeof window !== "undefined" ? Math.max(40, window.innerWidth - 260) : 1200;
      const maxY = typeof window !== "undefined" ? Math.max(40, window.innerHeight - 120) : 800;
      setPos({
        x: Math.max(8, Math.min(maxX, origX + (ev.clientX - startX))),
        y: Math.max(8, Math.min(maxY, origY + (ev.clientY - startY))),
      });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const handleGeminiScan = async () => {
    if (!imagePreviewUrl) return;
    setBusy(true);
    setErrorMsg(null);
    setMissingApiKey(false);
    try {
      const res = await fetch("/api/overlay/ai-scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: imagePreviewUrl,
          mimeType: imageMimeType,
          templateName: templateName.trim() || undefined,
          sport,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        code?: string;
        error?: string;
        template?: OverlayTemplate;
        html?: string;
      };
      if (!res.ok || !data.ok || !data.template) {
        if (data.code === "MISSING_API_KEY" || res.status === 503) {
          setMissingApiKey(true);
        }
        setErrorMsg(data.error || "AI Scan failed.");
        return;
      }

      const hydrated = await cropImageRegionsForScannedTemplate(data.template, imagePreviewUrl);
      const generatedHtml = templateToEditableHtml(hydrated, {
        title: templateName.trim() || hydrated.name,
      });
      setScannedTemplate(hydrated);
      setHtmlCode(generatedHtml);
      setViewMode("preview");
      if (!templateName.trim()) {
        setTemplateName(hydrated.name);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Network error.");
    } finally {
      setBusy(false);
    }
  };

  const handleLocalScanToHtml = async () => {
    if (!imagePreviewUrl) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const localTpl = await convertImageDataUrlLocally(
        imagePreviewUrl,
        templateName.trim() || "Scanned HTML Design",
        sport
      );
      const generatedHtml = templateToEditableHtml(localTpl, {
        title: templateName.trim() || localTpl.name,
      });
      setScannedTemplate(localTpl);
      setHtmlCode(generatedHtml);
      setViewMode("preview");
      if (!templateName.trim()) {
        setTemplateName(localTpl.name);
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Local image scan failed.");
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadHtml = () => {
    if (!htmlCode.trim()) return;
    const blob = new Blob([htmlCode], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const slug = (templateName.trim() || "ai-scanned-design")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    a.href = url;
    a.download = `${slug || "ai-scanned-design"}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportClick = () => {
    const targetTpl =
      (htmlCode.trim()
        ? parseEditableHtmlToTemplate(htmlCode, templateName.trim() || "Imported HTML Design")
        : null) || scannedTemplate;

    if (!targetTpl || targetTpl.elements.length === 0) {
      setErrorMsg(
        lang === "id"
          ? "Desain HTML belum memiliki layer yang valid untuk diimpor."
          : "No valid HTML design layers detected to import."
      );
      return;
    }

    onImportTemplate({
      ...targetTpl,
      name: templateName.trim() || targetTpl.name,
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-label="AI Scan Image to HTML Design"
      data-testid="designer-ai-scan-modal"
      style={{
        left: `${pos.x}px`,
        top: `${pos.y}px`,
        width: "min(760px, calc(100vw - 24px))",
        maxHeight: "calc(100vh - 28px)",
      }}
      className="fixed z-50 flex flex-col overflow-hidden rounded-xl border border-[var(--skin-border)] [background:var(--skin-panel-bg)] text-[var(--skin-text)] shadow-2xl backdrop-blur-md"
    >
      {/* Draggable Title Bar */}
      <div
        onPointerDown={startDrag}
        data-testid="ai-scan-drag-header"
        className="flex items-center justify-between gap-2 border-b border-[var(--skin-border)] bg-[var(--skin-header-bg)] px-4 py-2.5 cursor-move select-none"
      >
        <div className="flex items-center gap-2 min-w-0">
          <GripHorizontal className="h-4 w-4 text-[var(--skin-muted)] shrink-0" />
          <ScanLine className="h-4 w-4 text-sky-400 shrink-0" />
          <h2 className="text-xs font-bold truncate">
            {lang === "id"
              ? "AI Scan — Konversi JPG / PNG ke Desain HTML & Import"
              : "AI Scan — JPG / PNG to Editable HTML Design & Import"}
          </h2>
        </div>
        <button
          type="button"
          disabled={busy}
          aria-label="Close AI Scan"
          onClick={onClose}
          className="rounded border border-[var(--skin-border)] p-1 hover:bg-[var(--skin-subpanel-bg)] shrink-0"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto space-y-3 p-4 text-[11px]">
        <p className="text-[10.5px] text-[var(--skin-muted)]">
          {lang === "id"
            ? "Masukkan gambar JPG/PNG untuk dipindai menjadi kode desain HTML (shape, logo/gambar ter-crop, dan teks yang terbaca), atau buka langsung file .HTML desain untuk diedit dan di-import ke Designer."
            : "Upload a JPG/PNG overlay image to scan into a standalone HTML design (shapes, cropped logos, and readable text), or open an existing .HTML design file to preview, edit, and import into the Designer."}
        </p>

        {/* Hidden inputs */}
        <input
          ref={imageInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/*"
          data-testid="ai-scan-file-input"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setImageMimeType(file.type || "image/png");
            if (!templateName.trim()) {
              setTemplateName(file.name.replace(/\.[^.]+$/, ""));
            }
            const reader = new FileReader();
            reader.onload = () => {
              if (typeof reader.result === "string") {
                setImagePreviewUrl(reader.result);
                setErrorMsg(null);
                setMissingApiKey(false);
              }
            };
            reader.readAsDataURL(file);
            e.target.value = "";
          }}
        />
        <input
          ref={htmlInputRef}
          type="file"
          accept=".html,.htm,text/html"
          data-testid="ai-scan-html-file-input"
          className="sr-only"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            file.text().then((rawHtml) => {
              const parsed = parseEditableHtmlToTemplate(
                rawHtml,
                file.name.replace(/\.[^.]+$/, "")
              );
              if (!parsed) {
                setErrorMsg(
                  lang === "id"
                    ? "File HTML tidak memiliki elemen desain yang dapat dibaca."
                    : "Could not detect valid overlay design layers inside this HTML file."
                );
                return;
              }
              setHtmlCode(rawHtml);
              setScannedTemplate(parsed);
              setTemplateName(parsed.name);
              setErrorMsg(null);
              setMissingApiKey(false);
              setViewMode("preview");
            });
            e.target.value = "";
          }}
        />

        {/* Upload & Name Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="ai-scan-upload-image-btn"
            onClick={() => imageInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] px-3 py-1.5 text-[10.5px] font-semibold hover:opacity-85"
          >
            <ImageIcon className="h-3.5 w-3.5 text-sky-400" />
            <span>{lang === "id" ? "Pilih Gambar JPG / PNG..." : "Choose JPG / PNG..."}</span>
          </button>

          <button
            type="button"
            data-testid="ai-scan-open-html-btn"
            onClick={() => htmlInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] px-3 py-1.5 text-[10.5px] font-semibold hover:opacity-85"
          >
            <FileCode2 className="h-3.5 w-3.5 text-emerald-400" />
            <span>{lang === "id" ? "Buka File HTML..." : "Open HTML File..."}</span>
          </button>

          <input
            type="text"
            aria-label="Design Name"
            value={templateName}
            onChange={(e) => setTemplateName(e.target.value)}
            placeholder={lang === "id" ? "Nama desain HTML..." : "HTML design name..."}
            className="min-w-[180px] flex-1 rounded border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] px-2.5 py-1.5 text-[10.5px] text-[var(--skin-text)]"
          />

          <button
            type="button"
            data-testid="ai-scan-start-btn"
            disabled={!imagePreviewUrl || busy}
            onClick={() => void handleGeminiScan()}
            className="inline-flex items-center gap-1.5 rounded bg-[var(--skin-accent)] px-3 py-1.5 text-[10.5px] font-bold text-[var(--skin-accent-contrast)] hover:opacity-90 disabled:opacity-45"
          >
            <ScanLine className="h-3.5 w-3.5" />
            <span>
              {busy
                ? lang === "id"
                  ? "Memindai..."
                  : "Scanning..."
                : lang === "id"
                  ? "Scan ke Desain HTML"
                  : "Scan Image to HTML"}
            </span>
          </button>
        </div>

        {/* Source Image Preview (shown before HTML is generated, or compact beside it) */}
        {imagePreviewUrl && !htmlCode && (
          <div className="overflow-hidden rounded-lg border border-[var(--skin-border)] bg-[#0b101b]">
            <img
              src={imagePreviewUrl}
              alt="AI Scan source preview"
              className="max-h-56 w-full object-contain"
            />
          </div>
        )}

        {/* Explicit Error + Local Pixel Fallback Option */}
        {errorMsg && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-[10.5px] text-rose-200">
            <span className="flex-1">{errorMsg}</span>
            {imagePreviewUrl && (
              <button
                type="button"
                data-testid="ai-scan-local-fallback-btn"
                disabled={busy}
                onClick={() => void handleLocalScanToHtml()}
                className="inline-flex items-center gap-1.5 rounded border border-amber-400/50 bg-amber-500/20 px-2.5 py-1 text-[10px] font-semibold text-amber-200 hover:bg-amber-500/30 shrink-0"
              >
                <Wand2 className="h-3 w-3" />
                <span>
                  {missingApiKey
                    ? lang === "id"
                      ? "Konversi Lokal ke HTML (Tanpa AI)"
                      : "Convert Locally to HTML (Offline)"
                    : lang === "id"
                      ? "Coba Konversi Lokal ke HTML"
                      : "Try Local HTML Conversion"}
                </span>
              </button>
            )}
          </div>
        )}

        {/* Converted HTML Preview / Editor */}
        {htmlCode && (
          <div
            data-testid="ai-scan-html-result"
            className="space-y-2 rounded-lg border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-3 text-[10px] font-mono text-[var(--skin-muted)]">
                <span className="inline-flex items-center gap-1 font-semibold text-[var(--skin-text)]">
                  <Layers className="h-3.5 w-3.5 text-sky-400" />
                  <span>{layerStats.total} layers</span>
                </span>
                <span>Shapes: {layerStats.shapes}</span>
                <span>Logo/Img: {layerStats.logos}</span>
                <span>Text: {layerStats.texts}</span>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  data-testid="ai-scan-tab-preview"
                  onClick={() => setViewMode("preview")}
                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-medium ${
                    viewMode === "preview"
                      ? "border-[var(--skin-accent)] bg-[var(--skin-accent)] text-[var(--skin-accent-contrast)]"
                      : "border-[var(--skin-border)] text-[var(--skin-muted)] hover:text-[var(--skin-text)]"
                  }`}
                >
                  <Eye className="h-3 w-3" />
                  <span>Preview HTML</span>
                </button>
                <button
                  type="button"
                  data-testid="ai-scan-tab-code"
                  onClick={() => setViewMode("code")}
                  className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-medium ${
                    viewMode === "code"
                      ? "border-[var(--skin-accent)] bg-[var(--skin-accent)] text-[var(--skin-accent-contrast)]"
                      : "border-[var(--skin-border)] text-[var(--skin-muted)] hover:text-[var(--skin-text)]"
                  }`}
                >
                  <Code2 className="h-3 w-3" />
                  <span>Kode HTML</span>
                </button>
                <button
                  type="button"
                  data-testid="ai-scan-download-html-btn"
                  onClick={handleDownloadHtml}
                  className="inline-flex items-center gap-1 rounded border border-[var(--skin-border)] px-2 py-0.5 text-[10px] font-medium text-[var(--skin-text)] hover:bg-[var(--skin-header-bg)]"
                >
                  <Download className="h-3 w-3 text-sky-400" />
                  <span>Download .HTML</span>
                </button>
              </div>
            </div>

            {viewMode === "preview" ? (
              <div
                className="relative aspect-video w-full overflow-hidden rounded border border-[var(--skin-border)] bg-[#0b101b]"
                style={{
                  backgroundImage:
                    "linear-gradient(45deg, #131d2f 25%, transparent 25%), linear-gradient(-45deg, #131d2f 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #131d2f 75%), linear-gradient(-45deg, transparent 75%, #131d2f 75%)",
                  backgroundSize: "16px 16px",
                }}
              >
                <iframe
                  title="AI Scanned HTML Design Preview"
                  data-testid="ai-scan-html-iframe"
                  sandbox="allow-scripts"
                  srcDoc={htmlCode}
                  className="h-full w-full border-0 pointer-events-none"
                />
              </div>
            ) : (
              <textarea
                aria-label="Editable HTML Design Code"
                data-testid="ai-scan-html-textarea"
                value={htmlCode}
                onChange={(e) => setHtmlCode(e.target.value)}
                rows={12}
                spellCheck={false}
                className="w-full rounded border border-[var(--skin-border)] bg-[#090d14] p-2.5 font-mono text-[10.5px] leading-relaxed text-zinc-100 focus:outline-none focus:ring-1 focus:ring-sky-400"
              />
            )}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between gap-2 border-t border-[var(--skin-border)] bg-[var(--skin-header-bg)] px-4 py-2.5">
        <div className="text-[10px] text-[var(--skin-muted)]">
          {htmlCode
            ? lang === "id"
              ? "Klik Import untuk memuat shape, logo & teks HTML ke kanvas Designer."
              : "Click Import to load HTML shapes, logos & text onto the Designer canvas."
            : imagePreviewUrl
              ? lang === "id"
                ? "Klik 'Scan ke Desain HTML' untuk memproses gambar."
                : "Click 'Scan Image to HTML' to convert the image."
              : lang === "id"
                ? "Unggah gambar JPG/PNG atau buka file .HTML."
                : "Upload a JPG/PNG image or open an .HTML design file."}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded border border-[var(--skin-border)] px-3 py-1 text-[10.5px] hover:bg-[var(--skin-subpanel-bg)]"
          >
            {lang === "id" ? "Tutup" : "Close"}
          </button>
          <button
            type="button"
            data-testid="ai-scan-import-btn"
            disabled={busy || (!htmlCode.trim() && !scannedTemplate)}
            onClick={handleImportClick}
            className="inline-flex items-center gap-1.5 rounded bg-emerald-500 px-3.5 py-1 text-[10.5px] font-bold text-slate-950 hover:bg-emerald-400 disabled:opacity-40"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>{lang === "id" ? "Import ke Designer" : "Import to Designer"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
