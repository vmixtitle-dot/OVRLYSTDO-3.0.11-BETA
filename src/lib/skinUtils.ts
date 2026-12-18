import type { AppSkin, CustomSkinColors } from "../types";

export const DEFAULT_APP_SKIN: AppSkin = "dark_gray";
export const DEFAULT_SKIN_STORAGE_KEY = "keyscoreocr_default_skin";

export const ALL_APP_SKINS: readonly AppSkin[] = [
  "3d",
  "modern",
  "classic",
  "monochrome",
  "dark_gray",
  "light_gray",
  "emerald_arena",
  "crimson_broadcast",
  "midnight_cobalt",
  "default",
  "custom",
] as const;

export function resolveInitialSkin(saved: string | null | undefined): AppSkin {
  if (saved && (ALL_APP_SKINS as readonly string[]).includes(saved)) {
    return saved as AppSkin;
  }
  return DEFAULT_APP_SKIN;
}

export function resolveStartupSkin(
  savedDefault: string | null | undefined
): AppSkin {
  return resolveInitialSkin(savedDefault);
}

export interface SkinMetaItem {
  id: AppSkin;
  labelEn: string;
  labelId: string;
  previewBg: string;
  previewPanel: string;
  previewAccent: string;
}

export const SKIN_CATALOG: SkinMetaItem[] = [
  { id: "3d", labelEn: "3D Studio", labelId: "Studio 3D", previewBg: "#0b101b", previewPanel: "#161f31", previewAccent: "#38bdf8" },
  { id: "modern", labelEn: "Modern", labelId: "Modern", previewBg: "#090d16", previewPanel: "#131b2c", previewAccent: "#06b6d4" },
  { id: "classic", labelEn: "Classic", labelId: "Klasik", previewBg: "#0e131f", previewPanel: "#182032", previewAccent: "#eab308" },
  { id: "monochrome", labelEn: "Monochrome", labelId: "Monokrom", previewBg: "#09090b", previewPanel: "#18181b", previewAccent: "#f4f4f5" },
  { id: "dark_gray", labelEn: "Dark Grey", labelId: "Dark Grey", previewBg: "#18191c", previewPanel: "#25272c", previewAccent: "#60a5fa" },
  { id: "light_gray", labelEn: "Light Grey", labelId: "Light Grey", previewBg: "#e5e7eb", previewPanel: "#f9fafb", previewAccent: "#0284c7" },
  { id: "emerald_arena", labelEn: "Emerald Arena", labelId: "Emerald Arena", previewBg: "#071310", previewPanel: "#10211c", previewAccent: "#10b981" },
  { id: "crimson_broadcast", labelEn: "Crimson Broadcast", labelId: "Crimson Broadcast", previewBg: "#130a0d", previewPanel: "#211216", previewAccent: "#ef4444" },
  { id: "midnight_cobalt", labelEn: "Midnight Cobalt", labelId: "Midnight Cobalt", previewBg: "#091024", previewPanel: "#111c3a", previewAccent: "#3b82f6" },
  { id: "default", labelEn: "Default", labelId: "Default", previewBg: "#0c111d", previewPanel: "#151d2e", previewAccent: "#38bdf8" },
  { id: "custom", labelEn: "Custom Color", labelId: "Kustom Warna", previewBg: "#1e1b4b", previewPanel: "#312e81", previewAccent: "#a855f7" },
];

export const DEFAULT_CUSTOM_SKIN: CustomSkinColors = {
  bg: "#0b101b",
  surface: "#141d2e",
  accent: "#38bdf8",
};

export interface CustomSkinSwatch {
  id: string;
  label: string;
  colors: CustomSkinColors;
}

export const CUSTOM_SKIN_SWATCHES: CustomSkinSwatch[] = [
  {
    id: "obsidian-mono",
    label: "Cobalt Slate",
    colors: { bg: "#0b101b", surface: "#151e30", accent: "#38bdf8" },
  },
  {
    id: "graphite-studio",
    label: "Emerald Broadcast",
    colors: { bg: "#0d131a", surface: "#16202a", accent: "#10b981" },
  },
  {
    id: "ash-contrast",
    label: "Indigo Arena",
    colors: { bg: "#101220", surface: "#1a1f33", accent: "#818cf8" },
  },
  {
    id: "daylight-mono",
    label: "Daylight Studio",
    colors: { bg: "#e8eef5", surface: "#ffffff", accent: "#0284c7" },
  },
];

export function normalizeHex(hex: string, fallback = "#18181b"): string {
  const cleaned = hex.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(cleaned)) return cleaned.toLowerCase();
  if (/^#[0-9a-fA-F]{3}$/.test(cleaned)) {
    const [, r, g, b] = cleaned;
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  return fallback;
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const safe = normalizeHex(hex);
  const num = parseInt(safe.slice(1), 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const lin = [r, g, b].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

export function isColorDark(hex: string): boolean {
  return relativeLuminance(hex) < 0.34;
}

export function mixHex(hexA: string, hexB: string, ratioB: number): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const t = Math.max(0, Math.min(1, ratioB));
  const r = Math.round(a.r + (b.r - a.r) * t);
  const g = Math.round(a.g + (b.g - a.g) * t);
  const bl = Math.round(a.b + (b.b - a.b) * t);
  return `#${[r, g, bl].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

export interface ComputedSkinStyle {
  isDarkSurface: boolean;
  cssVars: Record<string, string>;
}

export function computeSkinStyle(
  skin: AppSkin,
  darkMode: boolean,
  custom: CustomSkinColors
): ComputedSkinStyle {
  if (skin === "light_gray") {
    return {
      isDarkSurface: false,
      cssVars: {
        "--skin-bg": "#e5e7eb",
        "--skin-header-bg": "#f3f4f6",
        "--skin-panel-bg": "#ffffff",
        "--skin-subpanel-bg": "#eef0f4",
        "--skin-border": "#cbd5e1",
        "--skin-text": "#0f172a",
        "--skin-muted": "#475569",
        "--skin-accent": "#0284c7",
        "--skin-accent-contrast": "#ffffff",
        "--skin-accent-soft": "rgba(2, 132, 199, 0.12)",
        "--skin-panel-shadow": "0 1px 3px rgba(15, 23, 42, 0.07)",
        "--skin-btn-shadow": "none",
      },
    };
  }

  if (skin === "dark_gray") {
    return {
      isDarkSurface: true,
      cssVars: {
        "--skin-bg": "#18191c",
        "--skin-header-bg": "#202226",
        "--skin-panel-bg": "#25272c",
        "--skin-subpanel-bg": "#1b1d21",
        "--skin-border": "#363941",
        "--skin-text": "#e4e6eb",
        "--skin-muted": "#9ca3af",
        "--skin-accent": "#60a5fa",
        "--skin-accent-contrast": "#09111e",
        "--skin-accent-soft": "rgba(96, 165, 250, 0.16)",
        "--skin-panel-shadow": "0 2px 10px rgba(0, 0, 0, 0.35)",
        "--skin-btn-shadow": "none",
      },
    };
  }

  if (skin === "monochrome") {
    if (darkMode) {
      return {
        isDarkSurface: true,
        cssVars: {
          "--skin-bg": "#09090b",
          "--skin-header-bg": "#111113",
          "--skin-panel-bg": "#161619",
          "--skin-subpanel-bg": "#0d0d10",
          "--skin-border": "#2a2a2f",
          "--skin-text": "#fafafa",
          "--skin-muted": "#a1a1aa",
          "--skin-accent": "#f4f4f5",
          "--skin-accent-contrast": "#09090b",
          "--skin-accent-soft": "rgba(244, 244, 245, 0.12)",
          "--skin-panel-shadow": "0 2px 12px rgba(0, 0, 0, 0.45)",
          "--skin-btn-shadow": "none",
        },
      };
    }
    return {
      isDarkSurface: false,
      cssVars: {
        "--skin-bg": "#f4f4f5",
        "--skin-header-bg": "#ffffff",
        "--skin-panel-bg": "#ffffff",
        "--skin-subpanel-bg": "#e4e4e7",
        "--skin-border": "#d4d4d8",
        "--skin-text": "#09090b",
        "--skin-muted": "#52525b",
        "--skin-accent": "#18181b",
        "--skin-accent-contrast": "#ffffff",
        "--skin-accent-soft": "rgba(24, 24, 27, 0.1)",
        "--skin-panel-shadow": "0 1px 3px rgba(0, 0, 0, 0.06)",
        "--skin-btn-shadow": "none",
      },
    };
  }

  if (skin === "modern") {
    if (darkMode) {
      return {
        isDarkSurface: true,
        cssVars: {
          "--skin-bg": "#070b14",
          "--skin-header-bg": "#0e1525",
          "--skin-panel-bg": "linear-gradient(155deg, #131c31 0%, #0d1424 100%)",
          "--skin-subpanel-bg": "#0a101d",
          "--skin-border": "#1f2e4d",
          "--skin-text": "#f0f6ff",
          "--skin-muted": "#8da4c8",
          "--skin-accent": "#06b6d4",
          "--skin-accent-contrast": "#03161b",
          "--skin-accent-soft": "rgba(6, 182, 212, 0.16)",
          "--skin-panel-shadow": "0 10px 28px -12px rgba(2, 6, 23, 0.8), inset 0 1px 0 rgba(125, 211, 252, 0.12)",
          "--skin-btn-shadow": "none",
        },
      };
    }
    return {
      isDarkSurface: false,
      cssVars: {
        "--skin-bg": "#eef4fa",
        "--skin-header-bg": "#ffffff",
        "--skin-panel-bg": "#ffffff",
        "--skin-subpanel-bg": "#e2ecf6",
        "--skin-border": "#cbd5e1",
        "--skin-text": "#0f172a",
        "--skin-muted": "#475569",
        "--skin-accent": "#0891b2",
        "--skin-accent-contrast": "#ffffff",
        "--skin-accent-soft": "rgba(8, 145, 178, 0.12)",
        "--skin-panel-shadow": "0 4px 16px -6px rgba(15, 23, 42, 0.1)",
        "--skin-btn-shadow": "none",
      },
    };
  }

  if (skin === "classic") {
    if (darkMode) {
      return {
        isDarkSurface: true,
        cssVars: {
          "--skin-bg": "#0e131e",
          "--skin-header-bg": "#151c2c",
          "--skin-panel-bg": "#182133",
          "--skin-subpanel-bg": "#111726",
          "--skin-border": "#2d384f",
          "--skin-text": "#f5f3ee",
          "--skin-muted": "#a8a29e",
          "--skin-accent": "#eab308",
          "--skin-accent-contrast": "#1a1402",
          "--skin-accent-soft": "rgba(234, 179, 8, 0.16)",
          "--skin-panel-shadow": "0 2px 10px rgba(0, 0, 0, 0.38)",
          "--skin-btn-shadow": "none",
        },
      };
    }
    return {
      isDarkSurface: false,
      cssVars: {
        "--skin-bg": "#f5f2eb",
        "--skin-header-bg": "#fcfaf5",
        "--skin-panel-bg": "#ffffff",
        "--skin-subpanel-bg": "#ede8dc",
        "--skin-border": "#d6cfc2",
        "--skin-text": "#1c1917",
        "--skin-muted": "#57534e",
        "--skin-accent": "#b45309",
        "--skin-accent-contrast": "#ffffff",
        "--skin-accent-soft": "rgba(180, 83, 9, 0.11)",
        "--skin-panel-shadow": "0 1px 4px rgba(28, 25, 23, 0.08)",
        "--skin-btn-shadow": "none",
      },
    };
  }

  if (skin === "emerald_arena") {
    return {
      isDarkSurface: true,
      cssVars: {
        "--skin-bg": "#07120f",
        "--skin-header-bg": "#0c1c18",
        "--skin-panel-bg": "#10241e",
        "--skin-subpanel-bg": "#091713",
        "--skin-border": "#1f3d34",
        "--skin-text": "#ecfdf5",
        "--skin-muted": "#86b5a5",
        "--skin-accent": "#10b981",
        "--skin-accent-contrast": "#021810",
        "--skin-accent-soft": "rgba(16, 185, 129, 0.16)",
        "--skin-panel-shadow": "0 4px 16px rgba(0, 0, 0, 0.38)",
        "--skin-btn-shadow": "none",
      },
    };
  }

  if (skin === "crimson_broadcast") {
    return {
      isDarkSurface: true,
      cssVars: {
        "--skin-bg": "#12090c",
        "--skin-header-bg": "#1b0f13",
        "--skin-panel-bg": "#211318",
        "--skin-subpanel-bg": "#150b0f",
        "--skin-border": "#3c212a",
        "--skin-text": "#fef2f2",
        "--skin-muted": "#c29aa3",
        "--skin-accent": "#ef4444",
        "--skin-accent-contrast": "#ffffff",
        "--skin-accent-soft": "rgba(239, 68, 68, 0.18)",
        "--skin-panel-shadow": "0 4px 16px rgba(0, 0, 0, 0.42)",
        "--skin-btn-shadow": "none",
      },
    };
  }

  if (skin === "midnight_cobalt") {
    return {
      isDarkSurface: true,
      cssVars: {
        "--skin-bg": "#080f23",
        "--skin-header-bg": "#0e1836",
        "--skin-panel-bg": "#121f45",
        "--skin-subpanel-bg": "#0a132c",
        "--skin-border": "#24396b",
        "--skin-text": "#eff6ff",
        "--skin-muted": "#93b0df",
        "--skin-accent": "#3b82f6",
        "--skin-accent-contrast": "#ffffff",
        "--skin-accent-soft": "rgba(59, 130, 246, 0.18)",
        "--skin-panel-shadow": "0 6px 20px rgba(2, 6, 23, 0.52)",
        "--skin-btn-shadow": "none",
      },
    };
  }

  if (skin === "3d") {
    if (darkMode) {
      return {
        isDarkSurface: true,
        cssVars: {
          "--skin-bg": "#0b101b",
          "--skin-header-bg": "#101726",
          "--skin-panel-bg": "linear-gradient(160deg, #161f31 0%, #101725 100%)",
          "--skin-subpanel-bg": "#0d1320",
          "--skin-border": "#26324a",
          "--skin-text": "#f1f5f9",
          "--skin-muted": "#94a3b8",
          "--skin-accent": "#38bdf8",
          "--skin-accent-contrast": "#051423",
          "--skin-accent-soft": "rgba(56, 189, 248, 0.14)",
          "--skin-panel-shadow":
            "0 12px 26px -12px rgba(2, 6, 23, 0.78), 0 2px 6px rgba(2, 6, 23, 0.4), inset 0 1px 0 rgba(148, 163, 184, 0.12)",
          "--skin-btn-shadow":
            "0 2px 0 rgba(2, 6, 23, 0.48), inset 0 1px 0 rgba(148, 163, 184, 0.12)",
        },
      };
    }
    return {
      isDarkSurface: false,
      cssVars: {
        "--skin-bg": "#e7edf5",
        "--skin-header-bg": "#f7f9fc",
        "--skin-panel-bg": "linear-gradient(160deg, #ffffff 0%, #f1f5fa 100%)",
        "--skin-subpanel-bg": "#ecf1f7",
        "--skin-border": "#cbd5e1",
        "--skin-text": "#0f172a",
        "--skin-muted": "#475569",
        "--skin-accent": "#0284c7",
        "--skin-accent-contrast": "#ffffff",
        "--skin-accent-soft": "rgba(2, 132, 199, 0.10)",
        "--skin-panel-shadow":
          "0 10px 22px -10px rgba(15, 23, 42, 0.13), 0 2px 4px rgba(15, 23, 42, 0.06), inset 0 1px 0 rgba(255, 255, 255, 0.9)",
        "--skin-btn-shadow":
          "0 1px 0 rgba(15, 23, 42, 0.10), inset 0 1px 0 rgba(255, 255, 255, 0.85)",
      },
    };
  }

  if (skin === "custom") {
    const bg = normalizeHex(custom.bg, DEFAULT_CUSTOM_SKIN.bg);
    const surface = normalizeHex(custom.surface, DEFAULT_CUSTOM_SKIN.surface);
    const accent = normalizeHex(custom.accent, DEFAULT_CUSTOM_SKIN.accent);
    const surfaceIsDark = isColorDark(surface);
    const bgIsDark = isColorDark(bg);
    const border = surfaceIsDark
      ? mixHex(surface, "#ffffff", 0.14)
      : mixHex(surface, "#0f172a", 0.16);
    const subpanel = surfaceIsDark
      ? mixHex(surface, "#000000", 0.25)
      : mixHex(surface, "#0f172a", 0.05);
    const text = surfaceIsDark ? "#f1f5f9" : "#0f172a";
    const muted = surfaceIsDark ? "#94a3b8" : "#475569";
    const accentContrast = isColorDark(accent) ? "#ffffff" : "#051423";
    const { r, g, b } = hexToRgb(accent);

    return {
      isDarkSurface: surfaceIsDark,
      cssVars: {
        "--skin-bg": bg,
        "--skin-header-bg": bgIsDark
          ? mixHex(bg, "#ffffff", 0.03)
          : mixHex(bg, "#ffffff", 0.35),
        "--skin-panel-bg": surface,
        "--skin-subpanel-bg": subpanel,
        "--skin-border": border,
        "--skin-text": text,
        "--skin-muted": muted,
        "--skin-accent": accent,
        "--skin-accent-contrast": accentContrast,
        "--skin-accent-soft": `rgba(${r}, ${g}, ${b}, 0.14)`,
        "--skin-panel-shadow": surfaceIsDark
          ? "0 4px 16px rgba(0, 0, 0, 0.28)"
          : "0 1px 3px rgba(0, 0, 0, 0.08)",
        "--skin-btn-shadow": "none",
      },
    };
  }

  // Default skin
  if (darkMode) {
    return {
      isDarkSurface: true,
      cssVars: {
        "--skin-bg": "#0c111d",
        "--skin-header-bg": "#111827",
        "--skin-panel-bg": "#151d2e",
        "--skin-subpanel-bg": "#0e1523",
        "--skin-border": "#26324a",
        "--skin-text": "#eef2f7",
        "--skin-muted": "#94a3b8",
        "--skin-accent": "#38bdf8",
        "--skin-accent-contrast": "#051423",
        "--skin-accent-soft": "rgba(56, 189, 248, 0.14)",
        "--skin-panel-shadow": "none",
        "--skin-btn-shadow": "none",
      },
    };
  }

  return {
    isDarkSurface: false,
    cssVars: {
      "--skin-bg": "#eff4fa",
      "--skin-header-bg": "#ffffff",
      "--skin-panel-bg": "#ffffff",
      "--skin-subpanel-bg": "#e9eff7",
      "--skin-border": "#cbd5e1",
      "--skin-text": "#0f172a",
      "--skin-muted": "#475569",
      "--skin-accent": "#0284c7",
      "--skin-accent-contrast": "#ffffff",
      "--skin-accent-soft": "rgba(2, 132, 199, 0.09)",
      "--skin-panel-shadow": "none",
      "--skin-btn-shadow": "none",
    },
  };
}
