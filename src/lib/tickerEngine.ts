import type { OverlayElement, TickerPreset, TickerRowItem } from "../types";

export const TICKER_PRESETS_STORAGE_KEY = "keyscoreocr_ticker_presets_v1";

export const TICKER_SEPARATORS: Array<{ id: string; label: string; value: string }> = [
  { id: "bullet", label: "Bullet (•)", value: "  •  " },
  { id: "pipe", label: "Pipe (|)", value: "  |  " },
  { id: "slash", label: "Slash (//)", value: "  //  " },
  { id: "dash", label: "Dash (—)", value: "  —  " },
  { id: "space", label: "Space", value: "     " },
];

export function createTickerRow(partial?: Partial<TickerRowItem>, idx = 0): TickerRowItem {
  return {
    id: partial?.id || `tr-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    logoUrl: typeof partial?.logoUrl === "string" && partial.logoUrl.trim() ? partial.logoUrl : undefined,
    text: typeof partial?.text === "string" ? partial.text : "",
  };
}

export function normalizeTickerItems(el?: Pick<OverlayElement, "tickerItems" | "text"> | null): TickerRowItem[] {
  if (el && Array.isArray(el.tickerItems) && el.tickerItems.length > 0) {
    return el.tickerItems.map((item, idx) => createTickerRow(item, idx));
  }
  const fallbackText = typeof el?.text === "string" ? el.text : "";
  if (fallbackText.trim()) {
    // Support splitting multi-line raw text if imported or entered quickly
    const parts = fallbackText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (parts.length > 0) {
      return parts.map((line, idx) => createTickerRow({ text: line }, idx));
    }
  }
  return [
    createTickerRow({ text: "BREAKING UPDATE: LIVE SCORE {{homeName}} {{homeScore}} - {{awayScore}} {{awayName}} ({{clock}})" }, 0),
    createTickerRow({ text: "FOLLOW LIVE STANDINGS & NEXT MATCH HIGHLIGHTS" }, 1),
  ];
}

export function buildActiveTickerSequence(
  items: TickerRowItem[],
  fallbackText = ""
): TickerRowItem[] {
  const valid = items.filter((row) => Boolean(row.logoUrl?.trim() || row.text.trim()));
  if (valid.length > 0) return valid;
  if (fallbackText.trim()) {
    return [createTickerRow({ id: "tr-fallback", text: fallbackText }, 0)];
  }
  return [createTickerRow({ id: "tr-empty", text: "LIVE TICKER" }, 0)];
}

export function syncTickerTextFromItems(
  items: TickerRowItem[],
  separator = "  •  "
): string {
  const active = items
    .map((r) => r.text.trim())
    .filter(Boolean);
  return active.join(separator);
}

export const MIN_TICKER_DURATION_SEC = 3;
export const MAX_TICKER_DURATION_SEC = 120;
export const DEFAULT_TICKER_DURATION_SEC = 28;
export const MIN_TICKER_SPEED_PCT = 5;
export const MAX_TICKER_SPEED_PCT = 100;

export function clampTickerDurationSec(durationSec: number): number {
  const num = Number(durationSec);
  const safe = Number.isFinite(num) ? num : DEFAULT_TICKER_DURATION_SEC;
  return Math.max(MIN_TICKER_DURATION_SEC, Math.min(MAX_TICKER_DURATION_SEC, safe));
}

/**
 * Converts user-friendly Speed Slider (5 = slowest 120s .. 100 = fastest 3s)
 * using a perceptual exponential curve so every step feels proportional.
 * Default 28s corresponds to ~43%.
 */
export function speedPercentToDurationSec(speedPct: number): number {
  const raw = Number(speedPct);
  const clamped = Math.max(
    MIN_TICKER_SPEED_PCT,
    Math.min(MAX_TICKER_SPEED_PCT, Number.isFinite(raw) ? raw : 45)
  );
  const norm = (clamped - MIN_TICKER_SPEED_PCT) / (MAX_TICKER_SPEED_PCT - MIN_TICKER_SPEED_PCT);
  const duration =
    MAX_TICKER_DURATION_SEC *
    Math.pow(MIN_TICKER_DURATION_SEC / MAX_TICKER_DURATION_SEC, norm);
  return Math.round(duration * 10) / 10;
}

export function durationSecToSpeedPercent(durationSec: number): number {
  const clamped = clampTickerDurationSec(durationSec);
  const norm =
    Math.log(clamped / MAX_TICKER_DURATION_SEC) /
    Math.log(MIN_TICKER_DURATION_SEC / MAX_TICKER_DURATION_SEC);
  const pct =
    MIN_TICKER_SPEED_PCT +
    norm * (MAX_TICKER_SPEED_PCT - MIN_TICKER_SPEED_PCT);
  return Math.max(MIN_TICKER_SPEED_PCT, Math.min(MAX_TICKER_SPEED_PCT, Math.round(pct)));
}

export function createDefaultTickerPresets(): TickerPreset[] {
  const now = Date.now();
  return [
    {
      id: "preset-1",
      name: "PRESET 1",
      speed: 28,
      direction: "left",
      separator: "  •  ",
      logoScalePct: 120,
      updatedAt: now,
      items: [
        createTickerRow({ id: "p1-r1", text: "LIVE BROADCAST: {{homeName}} {{homeScore}} - {{awayScore}} {{awayName}} | {{clock}}" }, 0),
        createTickerRow({ id: "p1-r2", text: "NEXT UPDATE: FULL-TIME STATS & HIGHLIGHTS" }, 1),
      ],
    },
    {
      id: "preset-2",
      name: "PRESET 2",
      speed: 36,
      direction: "left",
      separator: "  |  ",
      logoScalePct: 120,
      updatedAt: now,
      items: [
        createTickerRow({ id: "p2-r1", text: "KLASEMEN SEMENTARA: 1. GARUDA FC (24 PTS) | 2. NUSANTARA UNITED (21 PTS)" }, 0),
        createTickerRow({ id: "p2-r2", text: "3. RAJAWALI CITY (19 PTS) | 4. SAMUDERA PUTRA (16 PTS)" }, 1),
      ],
    },
    {
      id: "preset-3",
      name: "PRESET 3",
      speed: 24,
      direction: "left",
      separator: "  //  ",
      logoScalePct: 120,
      updatedAt: now,
      items: [
        createTickerRow({ id: "p3-r1", text: "BREAKING NEWS: OFFICIAL MATCHDAY LINEUPS CONFIRMED" }, 0),
        createTickerRow({ id: "p3-r2", text: "WEATHER REPORT: CLEAR CONDITIONS • TEMPERATURE 26°C" }, 1),
      ],
    },
    {
      id: "preset-4",
      name: "PRESET 4",
      speed: 45,
      direction: "left",
      separator: "  •  ",
      logoScalePct: 120,
      updatedAt: now,
      items: [
        createTickerRow({ id: "p4-r1", text: "OFFICIAL BROADCAST PARTNER — SPONSORED SEGMENT" }, 0),
        createTickerRow({ id: "p4-r2", text: "WATCH LIVE STREAM & REPLAY IN HD" }, 1),
      ],
    },
    {
      id: "preset-5",
      name: "PRESET 5",
      speed: 32,
      direction: "left",
      separator: "  •  ",
      logoScalePct: 120,
      updatedAt: now,
      items: [
        createTickerRow({ id: "p5-r1", text: "PLAYER OF THE MATCH VOTING NOW OPEN" }, 0),
        createTickerRow({ id: "p5-r2", text: "THANK YOU FOR WATCHING OVERLAY STUDIO BROADCAST" }, 1),
      ],
    },
  ];
}

export function loadTickerPresets(): TickerPreset[] {
  try {
    const raw = localStorage.getItem(TICKER_PRESETS_STORAGE_KEY);
    if (!raw) return createDefaultTickerPresets();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return createDefaultTickerPresets();
    }
    return parsed
      .filter((p) => p && typeof p.name === "string" && Array.isArray(p.items))
      .map((p, i) => ({
        id: String(p.id || `preset-${i + 1}`),
        name: String(p.name || `PRESET ${i + 1}`),
        speed: clampTickerDurationSec(Number(p.speed ?? DEFAULT_TICKER_DURATION_SEC)),
        direction: p.direction === "right" ? "right" : "left",
        separator: typeof p.separator === "string" ? p.separator : "  •  ",
        logoScalePct: Math.max(70, Math.min(180, Number(p.logoScalePct ?? 120))),
        updatedAt: Number(p.updatedAt || Date.now()),
        items: (p.items as TickerRowItem[]).map((it, idx) => createTickerRow(it, idx)),
      }));
  } catch {
    return createDefaultTickerPresets();
  }
}

export function saveTickerPresets(presets: TickerPreset[]): void {
  try {
    localStorage.setItem(TICKER_PRESETS_STORAGE_KEY, JSON.stringify(presets));
  } catch {
    // ignore quota errors
  }
}

export function upsertTickerPreset(
  presets: TickerPreset[],
  incoming: TickerPreset
): TickerPreset[] {
  const idx = presets.findIndex((p) => p.id === incoming.id);
  if (idx >= 0) {
    return presets.map((p, i) => (i === idx ? incoming : p));
  }
  return [...presets, incoming];
}

export function deleteTickerPreset(
  presets: TickerPreset[],
  presetId: string
): TickerPreset[] {
  return presets.filter((p) => p.id !== presetId);
}
