import test from "node:test";
import assert from "node:assert/strict";
import { I18N, LANGUAGE_OPTIONS } from "./i18n";
import { classifyMediaFile, MEDIA_FILE_ACCEPT } from "./mediaUtils";
import {
  ALL_APP_SKINS,
  computeSkinStyle,
  DEFAULT_APP_SKIN,
  isColorDark,
  resolveInitialSkin,
  SKIN_CATALOG,
} from "./skinUtils";

test("I18N provides all 13 requested languages with dropdown options", () => {
  assert.equal(LANGUAGE_OPTIONS.length, 13);
  const expectedIds = [
    "en",
    "de",
    "es",
    "fr",
    "zh",
    "ko",
    "pt",
    "ru",
    "id",
    "th",
    "ar",
    "tr",
    "vi",
  ];
  for (const code of expectedIds) {
    assert.ok(
      LANGUAGE_OPTIONS.some((opt) => opt.id === code),
      `Missing language option: ${code}`
    );
    const tr = I18N[code as keyof typeof I18N];
    assert.ok(tr.navStudio.length > 0);
    assert.ok(tr.sports.baseball.length > 0);
    assert.ok(tr.sports.cricket.length > 0);
    assert.ok(tr.sports.hockey.length > 0);
    assert.ok(tr.sports.judo.length > 0);
    assert.ok(tr.sports.boxing.length > 0);
  }
});

test("classifyMediaFile identifies MP4, MOV, AVI, MPEG, MKV and image files accurately", () => {
  for (const ext of ["mp4", "mov", "avi", "mpeg", "mpg", "mkv", "webm", "wmv", "flv"]) {
    assert.equal(classifyMediaFile(`scoreboard.${ext}`, ""), "video");
    assert.ok(MEDIA_FILE_ACCEPT.includes(`.${ext}`));
  }
  assert.equal(classifyMediaFile("match.MOV", "video/quicktime"), "video");
  assert.equal(classifyMediaFile("snap.png", "image/png"), "image");
  assert.equal(classifyMediaFile("board.jpg", ""), "image");
});

test("computeSkinStyle produces valid contrast for default, 3d, light_gray, and custom skins", () => {
  const lightGray = computeSkinStyle("light_gray", true, {
    bg: "#000000",
    surface: "#000000",
    accent: "#10b981",
  });
  assert.equal(lightGray.isDarkSurface, false);

  const skin3d = computeSkinStyle("3d", true, {
    bg: "#000000",
    surface: "#000000",
    accent: "#10b981",
  });
  assert.equal(skin3d.isDarkSurface, true);
  assert.ok(skin3d.cssVars["--skin-panel-shadow"].includes("inset"));

  const customLight = computeSkinStyle("custom", true, {
    bg: "#f8fafc",
    surface: "#ffffff",
    accent: "#2563eb",
  });
  assert.equal(customLight.isDarkSurface, false);
  assert.equal(customLight.cssVars["--skin-text"], "#0f172a");
  assert.equal(isColorDark("#ffffff"), false);
  assert.equal(isColorDark("#0b0f17"), true);
});

test("SKIN_CATALOG includes Modern, Classic, Monochrome, Dark Grey, Light Grey, and extra broadcast skins", () => {
  assert.equal(SKIN_CATALOG.length, 11);
  assert.equal(ALL_APP_SKINS.length, 11);
  for (const expected of [
    "modern",
    "classic",
    "monochrome",
    "dark_gray",
    "light_gray",
    "emerald_arena",
    "crimson_broadcast",
    "midnight_cobalt",
  ] as const) {
    assert.ok(SKIN_CATALOG.some((s) => s.id === expected), `Missing skin: ${expected}`);
    assert.equal(resolveInitialSkin(expected), expected);
    const darkStyle = computeSkinStyle(expected, true, {
      bg: "#0b101b",
      surface: "#141d2e",
      accent: "#38bdf8",
    });
    assert.ok(darkStyle.cssVars["--skin-bg"]);
    assert.ok(darkStyle.cssVars["--skin-header-bg"]);
    assert.ok(darkStyle.cssVars["--skin-panel-bg"]);
    assert.ok(darkStyle.cssVars["--skin-accent-contrast"]);
  }
});

test("DEFAULT_APP_SKIN is dark_gray and resolveInitialSkin/resolveStartupSkin fall back cleanly", async () => {
  const { resolveStartupSkin } = await import("./skinUtils");
  assert.equal(DEFAULT_APP_SKIN, "dark_gray");
  assert.equal(resolveInitialSkin(null), "dark_gray");
  assert.equal(resolveInitialSkin("invalid"), "dark_gray");
  assert.equal(resolveStartupSkin(null), "dark_gray");
  assert.equal(resolveStartupSkin("modern"), "modern");
  assert.equal(resolveInitialSkin("default"), "default");
  assert.equal(resolveInitialSkin("light_gray"), "light_gray");
  assert.equal(resolveInitialSkin("custom"), "custom");
});
