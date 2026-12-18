import React, { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Gauge,
  GripHorizontal,
  ImagePlus,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import type { AppLang, OverlayElement, TickerPreset, TickerRowItem } from "../types";
import {
  DEFAULT_TICKER_DURATION_SEC,
  MAX_TICKER_SPEED_PCT,
  MIN_TICKER_SPEED_PCT,
  TICKER_SEPARATORS,
  buildActiveTickerSequence,
  clampTickerDurationSec,
  createTickerRow,
  deleteTickerPreset,
  durationSecToSpeedPercent,
  loadTickerPresets,
  normalizeTickerItems,
  saveTickerPresets,
  speedPercentToDurationSec,
  syncTickerTextFromItems,
  upsertTickerPreset,
} from "../lib/tickerEngine";

interface DesignerTickerEditorModalProps {
  open: boolean;
  lang: AppLang;
  element: OverlayElement | null;
  onClose: () => void;
  onApplyTicker: (patch: {
    tickerItems: TickerRowItem[];
    text: string;
    tickerSpeed: number;
    tickerDirection: "left" | "right";
    tickerSeparator: string;
    tickerLogoHeightPct: number;
  }) => void;
}

export function DesignerTickerEditorModal({
  open,
  lang,
  element,
  onClose,
  onApplyTicker,
}: DesignerTickerEditorModalProps) {
  const [pos, setPos] = useState<{ x: number; y: number }>(() => {
    if (typeof window === "undefined") return { x: 110, y: 68 };
    const w = Math.min(920, window.innerWidth - 32);
    return {
      x: Math.max(16, Math.round((window.innerWidth - w) / 2)),
      y: Math.max(48, Math.round((window.innerHeight - 600) / 2)),
    };
  });
  const dragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const [presets, setPresets] = useState<TickerPreset[]>(() => loadTickerPresets());
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [presetNameDraft, setPresetNameDraft] = useState<string>("");
  const [rows, setRows] = useState<TickerRowItem[]>(() => normalizeTickerItems(element));
  const [durationSec, setDurationSec] = useState<number>(() =>
    clampTickerDurationSec(Number(element?.tickerSpeed ?? DEFAULT_TICKER_DURATION_SEC))
  );
  const [direction, setDirection] = useState<"left" | "right">(() =>
    element?.tickerDirection === "right" ? "right" : "left"
  );
  const [separator, setSeparator] = useState<string>(
    () => element?.tickerSeparator ?? "  •  "
  );
  const [logoScalePct, setLogoScalePct] = useState<number>(() =>
    Math.max(70, Math.min(180, Number(element?.tickerLogoHeightPct ?? 120)))
  );
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const rowFileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // Sync state when modal opens or active ticker element changes
  useEffect(() => {
    if (!open) return;
    setRows(normalizeTickerItems(element));
    setDurationSec(
      clampTickerDurationSec(Number(element?.tickerSpeed ?? DEFAULT_TICKER_DURATION_SEC))
    );
    setDirection(element?.tickerDirection === "right" ? "right" : "left");
    setSeparator(element?.tickerSeparator ?? "  •  ");
    setLogoScalePct(Math.max(70, Math.min(180, Number(element?.tickerLogoHeightPct ?? 120))));
    setPresets(loadTickerPresets());
    setStatusNote(null);
  }, [open, element?.id]);

  useEffect(() => {
    if (!open) return;
    const handleMove = (e: PointerEvent) => {
      if (!dragRef.current) return;
      const dx = e.clientX - dragRef.current.startX;
      const dy = e.clientY - dragRef.current.startY;
      const maxX = Math.max(16, window.innerWidth - 360);
      const maxY = Math.max(16, window.innerHeight - 120);
      setPos({
        x: Math.max(8, Math.min(maxX, dragRef.current.origX + dx)),
        y: Math.max(8, Math.min(maxY, dragRef.current.origY + dy)),
      });
    };
    const handleUp = () => {
      dragRef.current = null;
    };
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
    };
  }, [open]);

  if (!open) return null;

  const startDrag = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("button,input,select,textarea")) return;
    e.preventDefault();
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
    };
  };

  const handleLoadPreset = (preset: TickerPreset) => {
    setActivePresetId(preset.id);
    setPresetNameDraft(preset.name);
    setRows(preset.items.map((item, idx) => createTickerRow(item, idx)));
    setDurationSec(
      clampTickerDurationSec(Number(preset.speed || DEFAULT_TICKER_DURATION_SEC))
    );
    setDirection(preset.direction === "right" ? "right" : "left");
    setSeparator(preset.separator ?? "  •  ");
    setLogoScalePct(Math.max(70, Math.min(180, Number(preset.logoScalePct ?? 120))));
    setStatusNote(
      lang === "id"
        ? `Preset "${preset.name}" dimuat (${preset.items.length} baris).`
        : `Loaded preset "${preset.name}" (${preset.items.length} rows).`
    );
  };

  const handleAddPreset = () => {
    const nextIdx = presets.length + 1;
    const cleanName = presetNameDraft.trim() || `PRESET ${nextIdx}`;
    const newPreset: TickerPreset = {
      id: `preset-${Date.now().toString(36)}`,
      name: cleanName.toUpperCase(),
      speed: durationSec,
      direction,
      separator,
      logoScalePct,
      items: rows.map((r, idx) => createTickerRow(r, idx)),
      updatedAt: Date.now(),
    };
    const nextList = upsertTickerPreset(presets, newPreset);
    setPresets(nextList);
    saveTickerPresets(nextList);
    setActivePresetId(newPreset.id);
    setPresetNameDraft("");
    setStatusNote(
      lang === "id"
        ? `Preset baru "${newPreset.name}" disimpan.`
        : `Saved new preset "${newPreset.name}".`
    );
  };

  const handleOverwriteActivePreset = () => {
    if (!activePresetId) return;
    const existing = presets.find((p) => p.id === activePresetId);
    if (!existing) return;
    const updated: TickerPreset = {
      ...existing,
      name: (presetNameDraft.trim() || existing.name).toUpperCase(),
      speed: durationSec,
      direction,
      separator,
      logoScalePct,
      items: rows.map((r, idx) => createTickerRow(r, idx)),
      updatedAt: Date.now(),
    };
    const nextList = upsertTickerPreset(presets, updated);
    setPresets(nextList);
    saveTickerPresets(nextList);
    setStatusNote(
      lang === "id"
        ? `Preset "${updated.name}" diperbarui.`
        : `Updated preset "${updated.name}".`
    );
  };

  const handleDeletePreset = () => {
    if (!activePresetId) {
      setStatusNote(
        lang === "id"
          ? "Pilih preset di sebelah kiri untuk dihapus."
          : "Select a preset on the left to delete."
      );
      return;
    }
    const target = presets.find((p) => p.id === activePresetId);
    const nextList = deleteTickerPreset(presets, activePresetId);
    setPresets(nextList);
    saveTickerPresets(nextList);
    setActivePresetId(null);
    setPresetNameDraft("");
    setStatusNote(
      lang === "id"
        ? `Preset "${target?.name || ""}" dihapus.`
        : `Deleted preset "${target?.name || ""}".`
    );
  };

  const handleAddRow = () => {
    setRows((prev) => [...prev, createTickerRow({ text: "" }, prev.length)]);
  };

  const handleRemoveRow = (id: string) => {
    setRows((prev) => {
      if (prev.length <= 1) {
        return [createTickerRow({ text: "" }, 0)];
      }
      return prev.filter((r) => r.id !== id);
    });
  };

  const handleMoveRow = (idx: number, delta: -1 | 1) => {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= rows.length) return;
    setRows((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, moved);
      return copy;
    });
  };

  const handleRowTextChange = (id: string, value: string) => {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, text: value } : r)));
  };

  const handleRowLogoUpload = (id: string, file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        const dataUrl = reader.result;
        setRows((prev) =>
          prev.map((r) => (r.id === id ? { ...r, logoUrl: dataUrl } : r))
        );
      }
    };
    reader.readAsDataURL(file);
  };

  const handleClearRowLogo = (id: string) => {
    setRows((prev) =>
      prev.map((r) => (r.id === id ? { ...r, logoUrl: undefined } : r))
    );
  };

  const handleApply = (closeAfter = true) => {
    const sanitized = rows.map((r, i) => createTickerRow(r, i));
    const combinedText =
      syncTickerTextFromItems(sanitized, separator) || "LIVE TICKER";
    onApplyTicker({
      tickerItems: sanitized,
      text: combinedText,
      tickerSpeed: durationSec,
      tickerDirection: direction,
      tickerSeparator: separator,
      tickerLogoHeightPct: logoScalePct,
    });
    if (closeAfter) {
      onClose();
    } else {
      setStatusNote(
        lang === "id"
          ? "Ticker diterapkan ke kanvas Designer!"
          : "Ticker applied to Designer canvas!"
      );
    }
  };

  const speedPercent = durationSecToSpeedPercent(durationSec);
  const previewSeq = buildActiveTickerSequence(rows, "LIVE TICKER");
  const logoCount = rows.filter((r) => Boolean(r.logoUrl)).length;

  return (
    <div
      role="dialog"
      aria-label="Ticker Editor"
      data-testid="designer-ticker-editor-modal"
      style={{
        left: `${pos.x}px`,
        top: `${pos.y}px`,
        width: "min(960px, calc(100vw - 24px))",
        maxHeight: "calc(100vh - 28px)",
      }}
      className="fixed z-50 flex flex-col overflow-hidden rounded-xl border border-[var(--skin-border)] [background:var(--skin-panel-bg)] text-[var(--skin-text)] shadow-2xl backdrop-blur-md"
    >
      {/* Draggable Header Bar */}
      <div
        onPointerDown={startDrag}
        data-testid="ticker-editor-drag-header"
        className="flex items-center justify-between gap-2 border-b border-[var(--skin-border)] bg-[var(--skin-header-bg)] px-4 py-2.5 cursor-move select-none"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <GripHorizontal className="h-4 w-4 text-[var(--skin-muted)] shrink-0" />
          <span className="text-xs font-extrabold tracking-wide uppercase">
            TICKER EDITOR
          </span>
          <span className="rounded border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] px-2 py-0.5 font-mono text-[10px] text-[var(--skin-muted)] truncate">
            {element ? element.name : lang === "id" ? "Ticker Baru" : "New Ticker Layer"}
          </span>
        </div>
        <button
          type="button"
          aria-label="Close Ticker Editor"
          onClick={onClose}
          className="rounded border border-[var(--skin-border)] p-1 hover:bg-[var(--skin-subpanel-bg)] shrink-0"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Main Content: Left Preset Sidebar + Middle Preset/Speed Stack + Right Rows */}
      <div className="flex-1 overflow-y-auto p-3.5">
        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-[270px_minmax(0,1fr)]">
          {/* LEFT PANEL: TICKER PRESET + CONTROLS (Matches attached wireframe layout) */}
          <div className="flex flex-col gap-2.5 rounded-lg border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] p-2.5">
            <div className="rounded border border-[var(--skin-border)] bg-[var(--skin-header-bg)] px-3 py-2 text-center text-xs font-extrabold tracking-wider uppercase">
              TICKER PRESET
            </div>

            <div className="grid grid-cols-[1fr_108px] gap-2 items-start">
              {/* Preset Slots Column */}
              <div className="flex flex-col gap-1.5 max-h-64 overflow-y-auto pr-0.5">
                {presets.length === 0 ? (
                  <div className="rounded border border-dashed border-[var(--skin-border)] px-2 py-4 text-center text-[10px] text-[var(--skin-muted)]">
                    {lang === "id" ? "Belum ada preset" : "No presets saved"}
                  </div>
                ) : (
                  presets.map((preset) => {
                    const isActive = activePresetId === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        data-testid={`ticker-preset-btn-${preset.id}`}
                        onClick={() => handleLoadPreset(preset)}
                        className={`w-full rounded border px-2.5 py-2 text-center text-[10.5px] font-bold tracking-wide transition-colors truncate ${
                          isActive
                            ? "border-sky-400 bg-sky-500/20 text-sky-100"
                            : "border-[var(--skin-border)] bg-[var(--skin-header-bg)] text-[var(--skin-text)] hover:opacity-85"
                        }`}
                        title={`${preset.name} (${preset.items.length} rows)`}
                      >
                        {preset.name}
                      </button>
                    );
                  })
                )}
              </div>

              {/* Action Stack: ADD PRESET, DEL PRESET, TICKER SPEED */}
              <div className="flex flex-col gap-2">
                <input
                  type="text"
                  aria-label="Preset Name"
                  value={presetNameDraft}
                  onChange={(e) => setPresetNameDraft(e.target.value)}
                  placeholder={lang === "id" ? "Nama preset..." : "Preset name..."}
                  className="w-full rounded border border-[var(--skin-border)] bg-[#0b0e14] px-2 py-1 text-[10px] text-zinc-100 placeholder:text-zinc-500"
                />

                <button
                  type="button"
                  data-testid="ticker-add-preset-btn"
                  onClick={handleAddPreset}
                  className="w-full rounded border border-[var(--skin-border)] bg-[var(--skin-header-bg)] px-2 py-1.5 text-[10px] font-bold tracking-wide hover:bg-emerald-500/20 hover:border-emerald-400/60"
                >
                  ADD PRESET
                </button>

                {activePresetId && (
                  <button
                    type="button"
                    data-testid="ticker-update-preset-btn"
                    onClick={handleOverwriteActivePreset}
                    className="inline-flex w-full items-center justify-center gap-1 rounded border border-sky-500/40 bg-sky-500/15 px-2 py-1 text-[9.5px] font-semibold text-sky-200 hover:bg-sky-500/25"
                  >
                    <Save className="h-3 w-3" />
                    <span>UPDATE</span>
                  </button>
                )}

                <button
                  type="button"
                  data-testid="ticker-del-preset-btn"
                  onClick={handleDeletePreset}
                  className="w-full rounded border border-[var(--skin-border)] bg-[var(--skin-header-bg)] px-2 py-1.5 text-[10px] font-bold tracking-wide hover:bg-rose-500/20 hover:border-rose-400/60"
                >
                  DEL PRESET
                </button>

                {/* TICKER SPEED Control Block */}
                <div
                  data-testid="ticker-speed-control"
                  className="mt-1 rounded border border-[var(--skin-border)] bg-[var(--skin-header-bg)] p-2 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-[9px] font-bold uppercase tracking-wide">
                    <span className="inline-flex items-center gap-1">
                      <Gauge className="h-3 w-3 text-sky-400" />
                      <span>TICKER SPEED</span>
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="Ticker Speed"
                    data-testid="ticker-speed-slider"
                    min={MIN_TICKER_SPEED_PCT}
                    max={MAX_TICKER_SPEED_PCT}
                    step={1}
                    value={speedPercent}
                    onChange={(e) =>
                      setDurationSec(speedPercentToDurationSec(Number(e.target.value)))
                    }
                    className="w-full accent-sky-400"
                  />
                  <div className="flex items-center justify-between font-mono text-[9px] text-[var(--skin-muted)]">
                    <span>{speedPercent}%</span>
                    <span>{durationSec}s/loop</span>
                  </div>
                  <div className="grid grid-cols-3 gap-1 pt-0.5">
                    {[
                      { label: "90s", sec: 90 },
                      { label: "60s", sec: 60 },
                      { label: "36s", sec: 36 },
                    ].map((quick) => {
                      const activeQuick = Math.abs(durationSec - quick.sec) < 0.6;
                      return (
                        <button
                          key={quick.sec}
                          type="button"
                          data-testid={`ticker-speed-quick-${quick.sec}`}
                          onClick={() => setDurationSec(quick.sec)}
                          title={
                            lang === "id"
                              ? `Atur durasi lambat ${quick.label} per putaran`
                              : `Set slow crawl ${quick.label} per loop`
                          }
                          className={`rounded border px-1 py-0.5 font-mono text-[8.5px] font-semibold transition-colors ${
                            activeQuick
                              ? "border-sky-400 bg-sky-500/20 text-sky-200"
                              : "border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] text-[var(--skin-muted)] hover:text-[var(--skin-text)]"
                          }`}
                        >
                          {quick.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Extra Broadcast Motion Controls (Direction, Separator, Logo Size) */}
            <div className="mt-1 grid grid-cols-2 gap-1.5 border-t border-[var(--skin-border)] pt-2 text-[10px]">
              <div className="flex flex-col gap-1">
                <span className="text-[9.5px] font-semibold text-[var(--skin-muted)]">
                  {lang === "id" ? "Arah Gerak" : "Direction"}
                </span>
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    data-testid="ticker-dir-left"
                    onClick={() => setDirection("left")}
                    className={`inline-flex items-center justify-center gap-1 rounded border px-1.5 py-1 text-[9.5px] font-semibold ${
                      direction === "left"
                        ? "border-sky-400 bg-sky-500/20 text-sky-100"
                        : "border-[var(--skin-border)] bg-[var(--skin-header-bg)] text-[var(--skin-muted)]"
                    }`}
                  >
                    <ArrowLeft className="h-2.5 w-2.5" />
                    <span>Left</span>
                  </button>
                  <button
                    type="button"
                    data-testid="ticker-dir-right"
                    onClick={() => setDirection("right")}
                    className={`inline-flex items-center justify-center gap-1 rounded border px-1.5 py-1 text-[9.5px] font-semibold ${
                      direction === "right"
                        ? "border-sky-400 bg-sky-500/20 text-sky-100"
                        : "border-[var(--skin-border)] bg-[var(--skin-header-bg)] text-[var(--skin-muted)]"
                    }`}
                  >
                    <span>Right</span>
                    <ArrowRight className="h-2.5 w-2.5" />
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <span className="text-[9.5px] font-semibold text-[var(--skin-muted)]">
                  {lang === "id" ? "Pemisah Baris" : "Separator"}
                </span>
                <select
                  aria-label="Ticker Row Separator"
                  value={separator}
                  onChange={(e) => setSeparator(e.target.value)}
                  className="rounded border border-[var(--skin-border)] bg-[#0b0e14] px-1.5 py-1 text-[10px] text-zinc-100"
                >
                  {TICKER_SEPARATORS.map((sepOpt) => (
                    <option key={sepOpt.id} value={sepOpt.value}>
                      {sepOpt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="col-span-2 flex items-center gap-2 pt-0.5">
                <span className="text-[9.5px] font-semibold text-[var(--skin-muted)] shrink-0">
                  {lang === "id" ? "Ukuran Logo:" : "Logo Size:"}
                </span>
                <input
                  type="range"
                  aria-label="Logo Size Percentage"
                  min={70}
                  max={180}
                  step={5}
                  value={logoScalePct}
                  onChange={(e) => setLogoScalePct(Number(e.target.value))}
                  className="flex-1 accent-sky-400"
                />
                <span className="font-mono text-[9.5px] w-9 text-right">{logoScalePct}%</span>
              </div>
            </div>

            {statusNote && (
              <div className="rounded border border-sky-500/30 bg-sky-500/10 px-2 py-1 text-[10px] text-sky-200">
                {statusNote}
              </div>
            )}
          </div>

          {/* RIGHT PANEL: LIVE TICKER PREVIEW + SEQUENTIAL LOGO/TEXT ROWS */}
          <div className="flex flex-col gap-2.5 min-w-0">
            {/* Live Scrolling Preview Bar */}
            <div className="rounded-lg border border-[var(--skin-border)] bg-[#090d16] p-2">
              <div className="mb-1 flex items-center justify-between text-[9.5px] font-semibold text-zinc-400">
                <span>
                  {lang === "id"
                    ? "Preview Berjalan (Baris 1 → Baris 2 → dst)"
                    : "Live Scrolling Preview (Row 1 → Row 2 → ...)"}
                </span>
                <span className="font-mono text-sky-400">
                  {previewSeq.length} {lang === "id" ? "item" : "items"} • {durationSec}s
                </span>
              </div>
              <div
                data-testid="ticker-editor-live-preview"
                className="relative flex h-9 w-full items-center overflow-hidden rounded border border-zinc-800 bg-[#0f172a] text-xs font-semibold text-slate-100"
              >
                <div className="block w-full overflow-hidden whitespace-nowrap">
                  <div
                    key={`${direction}-${durationSec}`}
                    className="keyscore-ticker-track items-center"
                    style={{
                      animationName:
                        direction === "right" ? "keyscore-ticker-right" : "keyscore-ticker-left",
                      animationDuration: `${durationSec}s`,
                      animationTimingFunction: "linear",
                      animationIterationCount: "infinite",
                    }}
                  >
                    {previewSeq.map((row, idx) => (
                      <span
                        key={`prev-${row.id}-${idx}`}
                        className="inline-flex items-center shrink-0"
                      >
                        {row.logoUrl && (
                          <img
                            src={row.logoUrl}
                            alt=""
                            style={{
                              height: `${((logoScalePct / 100) * 18).toFixed(0)}px`,
                              width: "auto",
                              maxWidth: "68px",
                              objectFit: "contain",
                            }}
                            className="mr-2 shrink-0"
                          />
                        )}
                        {row.text && <span>{row.text}</span>}
                        {idx < previewSeq.length - 1 && (
                          <span className="opacity-60 whitespace-pre">{separator}</span>
                        )}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Rows Editor (ADD IMAGE + Unlimited Text Input per row) */}
            <div className="flex flex-col gap-2 max-h-[340px] overflow-y-auto pr-1">
              {rows.map((row, idx) => (
                <div
                  key={row.id}
                  data-testid={`ticker-row-${idx}`}
                  className="flex items-stretch gap-2 rounded-lg border border-[var(--skin-border)] bg-[var(--skin-subpanel-bg)] p-2"
                >
                  {/* Hidden PNG Logo File Input */}
                  <input
                    ref={(node) => {
                      rowFileInputRefs.current[row.id] = node;
                    }}
                    type="file"
                    accept="image/png,image/webp,image/svg+xml,image/*"
                    data-testid={`ticker-row-image-input-${idx}`}
                    className="sr-only"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        handleRowLogoUpload(row.id, file);
                      }
                      e.target.value = "";
                    }}
                  />

                  {/* Left Column: ADD IMAGE button or Logo PNG Preview */}
                  <div className="relative flex w-24 shrink-0 flex-col items-center justify-center">
                    <button
                      type="button"
                      data-testid={`ticker-row-add-image-${idx}`}
                      onClick={() => rowFileInputRefs.current[row.id]?.click()}
                      title={
                        lang === "id"
                          ? "Masukkan logo PNG di awal baris ini"
                          : "Add PNG logo at start of this ticker row"
                      }
                      className="flex h-full min-h-[46px] w-full flex-col items-center justify-center gap-1 rounded border border-[var(--skin-border)] bg-[var(--skin-header-bg)] px-1.5 py-1.5 text-[10px] font-bold tracking-wide hover:border-sky-400/70"
                    >
                      {row.logoUrl ? (
                        <img
                          src={row.logoUrl}
                          alt={`Row ${idx + 1} logo`}
                          className="max-h-9 max-w-[78px] object-contain"
                        />
                      ) : (
                        <>
                          <ImagePlus className="h-3.5 w-3.5 text-sky-400" />
                          <span>ADD IMAGE</span>
                        </>
                      )}
                    </button>
                    {row.logoUrl && (
                      <button
                        type="button"
                        aria-label={`Remove logo row ${idx + 1}`}
                        data-testid={`ticker-row-clear-image-${idx}`}
                        onClick={() => handleClearRowLogo(row.id)}
                        className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-600 text-[9px] font-bold text-white shadow hover:bg-rose-500"
                        title={lang === "id" ? "Hapus Logo" : "Remove Logo"}
                      >
                        ×
                      </button>
                    )}
                  </div>

                  {/* Unlimited Text Input */}
                  <div className="flex flex-1 flex-col gap-1 min-w-0">
                    <div className="flex items-center justify-between text-[9.5px] text-[var(--skin-muted)]">
                      <span className="font-mono font-bold text-[var(--skin-text)]">
                        #{idx + 1} {lang === "id" ? `Baris ${idx + 1}` : `Row ${idx + 1}`}
                      </span>
                      <span className="font-mono">{row.text.length} chars</span>
                    </div>
                    <textarea
                      rows={2}
                      data-testid={`ticker-row-text-${idx}`}
                      aria-label={`Ticker Row ${idx + 1} Text`}
                      value={row.text}
                      onChange={(e) => handleRowTextChange(row.id, e.target.value)}
                      placeholder={
                        lang === "id"
                          ? `Masukkan teks ticker baris ${idx + 1} (panjang unlimited)...`
                          : `Enter unlimited ticker text for row ${idx + 1}...`
                      }
                      className="w-full resize-y rounded border border-zinc-400/50 bg-zinc-100 px-2.5 py-1.5 text-xs font-semibold text-zinc-950 placeholder:text-zinc-500 focus:outline-none focus:ring-2 focus:ring-sky-400"
                    />
                  </div>

                  {/* Row Reorder & Delete Controls */}
                  <div className="flex flex-col justify-between gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMoveRow(idx, -1)}
                      aria-label={`Move row ${idx + 1} up`}
                      className="rounded border border-[var(--skin-border)] bg-[var(--skin-header-bg)] p-1 hover:opacity-85 disabled:opacity-30"
                      title={lang === "id" ? "Geser Atas" : "Move Up"}
                    >
                      <ArrowUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === rows.length - 1}
                      onClick={() => handleMoveRow(idx, 1)}
                      aria-label={`Move row ${idx + 1} down`}
                      className="rounded border border-[var(--skin-border)] bg-[var(--skin-header-bg)] p-1 hover:opacity-85 disabled:opacity-30"
                      title={lang === "id" ? "Geser Bawah" : "Move Down"}
                    >
                      <ArrowDown className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveRow(row.id)}
                      aria-label={`Delete row ${idx + 1}`}
                      data-testid={`ticker-row-delete-${idx}`}
                      className="rounded border border-rose-500/40 bg-rose-500/15 p-1 text-rose-300 hover:bg-rose-500/30"
                      title={lang === "id" ? "Hapus Baris" : "Delete Row"}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Add Row Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                data-testid="ticker-add-row-btn"
                onClick={handleAddRow}
                className="inline-flex items-center gap-1.5 rounded border border-sky-500/50 bg-sky-500/15 px-3 py-1.5 text-[10.5px] font-bold text-sky-200 hover:bg-sky-500/25"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>{lang === "id" ? "Tambah Baris (+ Add Row)" : "Add Row"}</span>
              </button>
              <span className="text-[10px] text-[var(--skin-muted)]">
                {lang === "id"
                  ? "Urutan tampil: Baris 1 (Logo + Teks) → Baris 2 → Baris 3 → berulang mulus."
                  : "Playback sequence: Row 1 (Logo + Text) → Row 2 → Row 3 → seamless loop."}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--skin-border)] bg-[var(--skin-header-bg)] px-4 py-2.5 text-[10px]">
        <div className="font-mono text-[var(--skin-muted)]">
          {rows.length} {lang === "id" ? "baris" : "rows"} • {logoCount} PNG logo • {speedPercent}% ({durationSec}s)
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-[var(--skin-border)] px-3 py-1.5 text-[10.5px] hover:bg-[var(--skin-subpanel-bg)]"
          >
            {lang === "id" ? "Tutup" : "Close"}
          </button>
          <button
            type="button"
            data-testid="ticker-apply-only-btn"
            onClick={() => handleApply(false)}
            className="rounded border border-sky-500/50 bg-sky-500/20 px-3 py-1.5 text-[10.5px] font-semibold text-sky-200 hover:bg-sky-500/30"
          >
            {lang === "id" ? "Terapkan" : "Apply"}
          </button>
          <button
            type="button"
            data-testid="ticker-apply-btn"
            onClick={() => handleApply(true)}
            className="rounded bg-emerald-500 px-3.5 py-1.5 text-[10.5px] font-bold text-slate-950 hover:bg-emerald-400"
          >
            {lang === "id" ? "Terapkan & Tutup" : "Apply & Close"}
          </button>
        </div>
      </div>
    </div>
  );
}
