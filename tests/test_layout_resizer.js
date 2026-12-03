"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const LensLayout = require("../web/layout-resizer.js");

test("libraryWidth bounds enforce 240px min, 60vw/720px cap, and >= 360px right pane", () => {
  // Wide desktop: 720px cap wins over 60% (864) and main min (1440 - 6 - 360 = 1074).
  assert.deepEqual(LensLayout.libraryWidthBounds(1440), {min: 240, max: 720});
  assert.equal(LensLayout.clampLibraryWidth(180, 1440), 240);
  assert.equal(LensLayout.clampLibraryWidth(900, 1440), 720);
  assert.equal(LensLayout.clampLibraryWidth(480.6, 1440), 481);

  // Medium desktop: 60vw cap (600) vs main min (1000 - 6 - 360 = 634) -> 600 wins.
  assert.deepEqual(LensLayout.libraryWidthBounds(1000), {min: 240, max: 600});
  assert.equal(LensLayout.clampLibraryWidth(650, 1000), 600);

  // Tighter desktop: main >= 360px wins over 60vw (820 * 0.6 = 492, 820 - 6 - 360 = 454).
  assert.deepEqual(LensLayout.libraryWidthBounds(820), {min: 240, max: 454});
  assert.equal(LensLayout.clampLibraryWidth(500, 820), 454);
  assert.ok(820 - LensLayout.clampLibraryWidth(500, 820) - LensLayout.SPLITTER_WIDTH >= 360);

  // Very narrow viewport where 240 + 6 + 360 > viewportWidth degrades safely to 240 lower bound.
  assert.deepEqual(LensLayout.libraryWidthBounds(550), {min: 240, max: 240});
  assert.equal(LensLayout.clampLibraryWidth(400, 550), 240);
  assert.equal(LensLayout.clampLibraryWidth(100, 550), 240);

  // Invalid values return null.
  assert.equal(LensLayout.clampLibraryWidth(NaN, 1440), null);
  assert.equal(LensLayout.clampLibraryWidth("400", 1440), null);
});

test("spectrum and spectrogram height clamping enforces exact min/max bounds", () => {
  assert.equal(LensLayout.clampSpectrumHeight(100), 220);
  assert.equal(LensLayout.clampSpectrumHeight(220), 220);
  assert.equal(LensLayout.clampSpectrumHeight(512.4), 512);
  assert.equal(LensLayout.clampSpectrumHeight(1200), 900);
  assert.equal(LensLayout.clampSpectrumHeight(Infinity), null);

  assert.equal(LensLayout.clampSpectrogramHeight(120), 240);
  assert.equal(LensLayout.clampSpectrogramHeight(240), 240);
  assert.equal(LensLayout.clampSpectrogramHeight(760.6), 761);
  assert.equal(LensLayout.clampSpectrogramHeight(2000), 1400);
  assert.equal(LensLayout.clampSpectrogramHeight(null), null);
});

test("JSON parsing and normalization fall back invalid or out-of-range fields to null", () => {
  assert.deepEqual(LensLayout.parseLayoutJson(""), LensLayout.createEmptyLayout());
  assert.deepEqual(LensLayout.parseLayoutJson("{invalid json"), LensLayout.createEmptyLayout());
  assert.deepEqual(LensLayout.parseLayoutJson("null"), LensLayout.createEmptyLayout());
  assert.deepEqual(LensLayout.parseLayoutJson("[1, 2, 3]"), LensLayout.createEmptyLayout());

  const mixed = LensLayout.parseLayoutJson(JSON.stringify({
    libraryWidth: 510,
    spectrumHeight2d: 180,     // below 220 -> null
    spectrumHeight3d: 901,     // above 900 -> null
    spectrogramHeight2d: 640,  // valid
    spectrogramHeight3d: "570", // wrong type -> null
    extraKey: 999
  }));
  assert.deepEqual(mixed, {
    libraryWidth: 510,
    spectrumHeight2d: null,
    spectrumHeight3d: null,
    spectrogramHeight2d: 640,
    spectrogramHeight3d: null
  });

  // Out-of-range libraryWidth and spectrogramHeight fall back to null.
  const outOfRange = LensLayout.normalizeLayout({
    libraryWidth: 721,
    spectrumHeight2d: -10,
    spectrumHeight3d: true,
    spectrogramHeight2d: 239,
    spectrogramHeight3d: 1401
  });
  assert.deepEqual(outOfRange, LensLayout.createEmptyLayout());
  assert.equal(LensLayout.isDefaultLayout(outOfRange), true);

  // Round-trip serialization omits null fields.
  const serialized = LensLayout.serializeLayout(mixed);
  assert.deepEqual(JSON.parse(serialized), {libraryWidth: 510, spectrogramHeight2d: 640});
  assert.deepEqual(LensLayout.parseLayoutJson(serialized), mixed);
  assert.equal(LensLayout.isDefaultLayout(mixed), false);
});

test("2D and 3D chart heights read and write independently with proper defaults", () => {
  let layout = LensLayout.createEmptyLayout();
  assert.equal(LensLayout.getSpectrumHeight(layout, "2d"), 350);
  assert.equal(LensLayout.getSpectrumHeight(layout, "3d"), 460);
  assert.equal(LensLayout.getSpectrogramHeight(layout, "2d", 570), 570);
  assert.equal(LensLayout.getSpectrogramHeight(layout, "2d", 820), 820);
  assert.equal(LensLayout.getSpectrogramHeight(layout, "3d", 820), 570);

  layout = LensLayout.setBoundarySize(layout, "spectrum", 430, {mode: "2d"});
  layout = LensLayout.setBoundarySize(layout, "spectrum", 610, {mode: "3d"});
  layout = LensLayout.setBoundarySize(layout, "spectrogram", 520, {mode: "2d"});
  layout = LensLayout.setBoundarySize(layout, "spectrogram", 780, {mode: "3d"});

  assert.equal(LensLayout.getSpectrumHeight(layout, "2d"), 430);
  assert.equal(LensLayout.getSpectrumHeight(layout, "3d"), 610);
  assert.equal(LensLayout.getSpectrogramHeight(layout, "2d", 820), 520);
  assert.equal(LensLayout.getSpectrogramHeight(layout, "3d", 820), 780);
});

test("single boundary reset only clears the target boundary/mode and full reset clears all", () => {
  let layout = {
    libraryWidth: 520,
    spectrumHeight2d: 410,
    spectrumHeight3d: 580,
    spectrogramHeight2d: 490,
    spectrogramHeight3d: 720
  };

  // Resetting 2D spectrum leaves 3D spectrum and everything else intact.
  const afterSpec2d = LensLayout.resetBoundary(layout, "spectrum", "2d");
  assert.equal(afterSpec2d.spectrumHeight2d, null);
  assert.equal(afterSpec2d.spectrumHeight3d, 580);
  assert.equal(afterSpec2d.libraryWidth, 520);
  assert.equal(afterSpec2d.spectrogramHeight2d, 490);
  assert.equal(afterSpec2d.spectrogramHeight3d, 720);
  // Original object was not mutated.
  assert.equal(layout.spectrumHeight2d, 410);

  // Resetting 3D spectrogram leaves 2D spectrogram intact.
  const afterGram3d = LensLayout.resetBoundary(afterSpec2d, "spectrogram", "3d");
  assert.equal(afterGram3d.spectrogramHeight3d, null);
  assert.equal(afterGram3d.spectrogramHeight2d, 490);

  // Resetting library leaves chart heights intact.
  const afterLib = LensLayout.resetBoundary(afterGram3d, "library");
  assert.equal(afterLib.libraryWidth, null);
  assert.equal(afterLib.spectrumHeight3d, 580);

  // Full reset clears all 5 fields.
  const cleared = LensLayout.resetAllLayout();
  assert.deepEqual(cleared, LensLayout.createEmptyLayout());
  assert.equal(LensLayout.isDefaultLayout(cleared), true);
});

test("applied library width clamps on viewport resize and degrades on <= 780px viewports", () => {
  const layout = {libraryWidth: 680};
  // Full desktop: keeps 680.
  assert.equal(LensLayout.resolveAppliedLibraryWidth(layout, 1440), 680);
  // Shrunk desktop: clamps so right pane stays >= 360px (900 - 6 - 360 = 534 < 540).
  assert.equal(LensLayout.resolveAppliedLibraryWidth(layout, 900), 534);
  // Narrow viewport <= 780px: returns null so single-column CSS takes over.
  assert.equal(LensLayout.isNarrowViewport(780), true);
  assert.equal(LensLayout.isNarrowViewport(781), false);
  assert.equal(LensLayout.resolveAppliedLibraryWidth(layout, 780), null);
  assert.equal(LensLayout.resolveAppliedLibraryWidth(layout, 720), null);
  // Default (null) stays null on wide screens so CSS default applies.
  assert.equal(LensLayout.resolveAppliedLibraryWidth(LensLayout.createEmptyLayout(), 1440), null);
});

test("spectrogram 620px column threshold crossing detection", () => {
  assert.equal(LensLayout.crossedSpectrogramColumnThreshold(680, 590), true);
  assert.equal(LensLayout.crossedSpectrogramColumnThreshold(590, 650), true);
  assert.equal(LensLayout.crossedSpectrogramColumnThreshold(700, 620), false);
  assert.equal(LensLayout.crossedSpectrogramColumnThreshold(500, 619), false);
  assert.equal(LensLayout.crossedSpectrogramColumnThreshold(0, 700), false);
  assert.equal(LensLayout.crossedSpectrogramColumnThreshold(NaN, 700), false);
});
