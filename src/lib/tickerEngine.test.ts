import test from "node:test";
import assert from "node:assert/strict";
import {
  buildActiveTickerSequence,
  createDefaultTickerPresets,
  createTickerRow,
  deleteTickerPreset,
  durationSecToSpeedPercent,
  normalizeTickerItems,
  speedPercentToDurationSec,
  syncTickerTextFromItems,
  upsertTickerPreset,
} from "./tickerEngine";
import { createOverlayElement } from "./overlayEngine";

test("normalizeTickerItems & syncTickerTextFromItems support unlimited rows with leading logos", () => {
  const items = [
    createTickerRow({
      id: "r1",
      logoUrl: "data:image/png;base64,AAA",
      text: "BARIS PERTAMA: PERTANDINGAN DIMULAI DENGAN SKOR SEMENTARA 2-1",
    }),
    createTickerRow({
      id: "r2",
      logoUrl: "data:image/png;base64,BBB",
      text: "BARIS KEDUA: JADWAL BERIKUTNYA PUKUL 19:30 WIB",
    }),
  ];

  const el = createOverlayElement("ticker", {
    tickerItems: items,
    text: syncTickerTextFromItems(items, "  •  "),
  });

  const normalized = normalizeTickerItems(el);
  assert.equal(normalized.length, 2);
  assert.equal(normalized[0].logoUrl, "data:image/png;base64,AAA");
  assert.equal(normalized[1].logoUrl, "data:image/png;base64,BBB");
  assert.ok(el.text?.includes("BARIS PERTAMA"));
  assert.ok(el.text?.includes("BARIS KEDUA"));
});

test("speedPercentToDurationSec and durationSecToSpeedPercent convert smoothly across 5% (120s) to 100% (3s)", () => {
  const ultraSlowSec = speedPercentToDurationSec(5);
  const slowSec = speedPercentToDurationSec(20);
  const fastSec = speedPercentToDurationSec(100);
  assert.ok(ultraSlowSec > slowSec && slowSec > fastSec, "Higher speed % should mean shorter loop duration");
  assert.equal(ultraSlowSec, 120);
  assert.equal(fastSec, 3);
  assert.equal(durationSecToSpeedPercent(120), 5);
  assert.equal(durationSecToSpeedPercent(3), 100);
});

test("ticker preset CRUD helpers upsert and delete presets cleanly", () => {
  let presets = createDefaultTickerPresets();
  assert.equal(presets.length, 5);

  const customPreset = {
    id: "preset-custom",
    name: "PRESET 6",
    speed: 9,
    direction: "left" as const,
    separator: "  |  ",
    logoScalePct: 120,
    updatedAt: Date.now(),
    items: [createTickerRow({ text: "CUSTOM HEADLINE" }, 0)],
  };

  presets = upsertTickerPreset(presets, customPreset);
  assert.equal(presets.length, 6);
  assert.equal(presets[5].name, "PRESET 6");

  // Update existing preset
  presets = upsertTickerPreset(presets, { ...customPreset, name: "PRESET SPONSOR" });
  assert.equal(presets.length, 6);
  assert.equal(presets[5].name, "PRESET SPONSOR");

  presets = deleteTickerPreset(presets, "preset-custom");
  assert.equal(presets.length, 5);

  // buildActiveTickerSequence keeps logo-only rows intact
  const seq = buildActiveTickerSequence([
    createTickerRow({ logoUrl: "data:image/png;base64,LOGO" }, 0),
    createTickerRow({ text: "" }, 1),
  ]);
  assert.equal(seq.length, 1);
  assert.equal(seq[0].logoUrl, "data:image/png;base64,LOGO");
});
