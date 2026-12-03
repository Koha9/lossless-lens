"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {
  COMPARE_LIMIT_DEFAULT,
  COMPARE_LIMIT_MIN,
  COMPARE_LIMIT_MAX,
  COMPARE_LIMIT_WARN_THRESHOLD,
  SUSPICIOUS_THRESHOLD_DEFAULT,
  PLANE_OPACITY_MIN,
  PLANE_OPACITY_MAX,
  DIFF_OPACITY_MIN,
  DIFF_OPACITY_MAX,
  SECTION_COLORS_DEFAULT,
  TRACK_PALETTE,
  isValidCompareLimit,
  parseCompareLimit,
  clampCompareLimit,
  shouldWarnCompareLimit,
  parseSuspiciousThreshold,
  isValidHexColor,
  parseHexColor,
  normalizeSectionColors,
  hexToRgba,
  sectionColorCssVars,
  trackPaletteColor,
  spectrogramGridLayout
} = require("../web/settings-model.js");

test("compare limit constants match the v0.5.0 spec", () => {
  assert.equal(COMPARE_LIMIT_DEFAULT, 10);
  assert.equal(COMPARE_LIMIT_MIN, 1);
  assert.equal(COMPARE_LIMIT_MAX, 20);
  assert.equal(COMPARE_LIMIT_WARN_THRESHOLD, 10);
  assert.equal(SUSPICIOUS_THRESHOLD_DEFAULT, 35);
});

test("compare limit validation and parsing enforce 1–20 integer bounds and fall back safely", () => {
  for (const valid of [1, 4, 10, 11, 20, "1", "10", " 12 ", "20"]) {
    assert.equal(isValidCompareLimit(valid), true, String(valid));
    assert.equal(parseCompareLimit(valid), Number(String(valid).trim()));
  }
  for (const invalid of [0, -1, 21, 100, 1.5, NaN, Infinity, -Infinity, "", " ", "12px", "10.5", null, undefined, true, false, {}, []]) {
    assert.equal(isValidCompareLimit(invalid), false, String(invalid));
    assert.equal(parseCompareLimit(invalid), COMPARE_LIMIT_DEFAULT, String(invalid));
    assert.equal(parseCompareLimit(invalid, 8), 8, String(invalid));
  }
});

test("clampCompareLimit clamps numeric values to 1–20 and falls back on non-numeric input", () => {
  assert.equal(clampCompareLimit(0), 1);
  assert.equal(clampCompareLimit(-5), 1);
  assert.equal(clampCompareLimit(1), 1);
  assert.equal(clampCompareLimit(10), 10);
  assert.equal(clampCompareLimit(12.4), 12);
  assert.equal(clampCompareLimit(12.6), 13);
  assert.equal(clampCompareLimit(25), 20);
  assert.equal(clampCompareLimit("99"), 20);
  for (const bad of [null, undefined, "", "   ", "abc", NaN, Infinity, true, false]) {
    assert.equal(clampCompareLimit(bad), COMPARE_LIMIT_DEFAULT, String(bad));
  }
});

test("shouldWarnCompareLimit warns only for 11–20 and hides at <= 10 or invalid values", () => {
  for (let n = 1; n <= 10; n++) {
    assert.equal(shouldWarnCompareLimit(n), false, String(n));
    assert.equal(shouldWarnCompareLimit(String(n)), false, String(n));
  }
  for (let n = 11; n <= 20; n++) {
    assert.equal(shouldWarnCompareLimit(n), true, String(n));
    assert.equal(shouldWarnCompareLimit(String(n)), true, String(n));
  }
  for (const other of [0, -1, 21, "", " ", "abc", null, undefined, 10.5, 11.5]) {
    assert.equal(shouldWarnCompareLimit(other), false, String(other));
  }
});

test("parseSuspiciousThreshold validates 0–100 integers and falls back to 35", () => {
  assert.equal(parseSuspiciousThreshold(0), 0);
  assert.equal(parseSuspiciousThreshold("35"), 35);
  assert.equal(parseSuspiciousThreshold(100), 100);
  for (const bad of [-1, 101, 12.5, "", null, undefined, "abc", true]) {
    assert.equal(parseSuspiciousThreshold(bad), 35, String(bad));
  }
});

test("trackPaletteColor provides at least 20 distinct hex colors and never returns undefined", () => {
  assert.ok(TRACK_PALETTE.length >= 20, `expected >= 20 palette colors, got ${TRACK_PALETTE.length}`);
  const hexPattern = /^#[0-9a-f]{6}$/i;
  const first20 = Array.from({length: 20}, (_, i) => trackPaletteColor(i));
  for (const color of first20) {
    assert.match(color, hexPattern);
  }
  assert.equal(new Set(first20.map((c) => c.toLowerCase())).size, 20, "first 20 colors must be distinct");

  // Avoid 3D section red/blue/gray/white semantic colors.
  const reserved = new Set(["#ff3b3b", "#2f6dff", "#8a9399", "#ffffff", "#e07878", "#6c96e0", "#7d8a92", "#cfd9df"]);
  for (const color of first20) {
    assert.equal(reserved.has(color.toLowerCase()), false, `palette color ${color} collides with 3D section color`);
  }

  // Fallback beyond 20 tracks and invalid indices still produce valid non-empty hex colors.
  for (const index of [20, 21, 25, 40, 100, -1, null, undefined, NaN]) {
    const color = trackPaletteColor(index);
    assert.equal(typeof color, "string");
    assert.match(color, hexPattern, `index=${index} got ${color}`);
  }
});

test("spectrogramGridLayout produces strictly valid, non-overlapping domains for 1–20 tracks in 1-col and 2-col modes", () => {
  const eps = 1e-12;
  for (const mobile of [false, true]) {
    for (let count = 1; count <= 20; count++) {
      const grid = spectrogramGridLayout(count, {mobile});
      const expectedColumns = mobile || count === 1 ? 1 : 2;
      const expectedRows = Math.ceil(count / expectedColumns);
      assert.equal(grid.columns, expectedColumns);
      assert.equal(grid.rows, expectedRows);
      assert.equal(grid.cells.length, count);
      assert.ok(grid.plotHeight > 0 && Number.isFinite(grid.plotHeight));
      assert.ok(grid.yGap >= 0 && grid.yGap <= 0.13);

      for (const cell of grid.cells) {
        const [x0, x1] = cell.xDomain;
        const [y0, y1] = cell.yDomain;
        assert.ok(x0 >= -eps && x1 <= 1 + eps && x1 - x0 > 0.01,
          `invalid xDomain for mobile=${mobile} count=${count} cell=${cell.index}: [${x0}, ${x1}]`);
        assert.ok(y0 >= -eps && y1 <= 1 + eps && y1 - y0 > 0.01,
          `invalid yDomain for mobile=${mobile} count=${count} cell=${cell.index}: [${y0}, ${y1}]`);
      }

      // Within each column, rows go strictly top-to-bottom without overlapping.
      for (let col = 0; col < grid.columns; col++) {
        const colCells = grid.cells.filter((c) => c.column === col).sort((a, b) => a.row - b.row);
        for (let k = 1; k < colCells.length; k++) {
          const upper = colCells[k - 1];
          const lower = colCells[k];
          assert.ok(lower.yDomain[1] < upper.yDomain[0] + eps,
            `overlap between row ${upper.row} and ${lower.row} (mobile=${mobile}, count=${count})`);
          assert.ok(lower.titleY < upper.yDomain[0] + eps,
            `title collides with upper row (mobile=${mobile}, count=${count})`);
        }
      }
    }
  }
  assert.deepEqual(spectrogramGridLayout(0).cells, []);
});

test("3D section color defaults and bounds match the v0.5.0 R-6 spec", () => {
  assert.deepEqual(SECTION_COLORS_DEFAULT, {
    planeColor: "#9ab6d6",
    planeOpacity: 0.07,
    diffOpacity: 0.78,
    upColor: "#e07878",
    downColor: "#6c96e0",
    flatColor: "#7d8a92",
    baseColor: "#cfd9df"
  });
  assert.equal(PLANE_OPACITY_MIN, 0.02);
  assert.equal(PLANE_OPACITY_MAX, 0.30);
  assert.equal(DIFF_OPACITY_MIN, 0.20);
  assert.equal(DIFF_OPACITY_MAX, 1.00);
});

test("hex validation and normalizeSectionColors fall back on invalid values and clamp opacities", () => {
  for (const valid of ["#000000", "#FFFFFF", "#9ab6d6", " #Ab12Cd "]) {
    assert.equal(isValidHexColor(valid), true, valid);
  }
  for (const invalid of ["", "#fff", "#12345", "#1234567", "9ab6d6", "#gggggg", "rgb(1,2,3)", null, undefined, 123, {}]) {
    assert.equal(isValidHexColor(invalid), false, String(invalid));
    assert.equal(parseHexColor(invalid, "#112233"), "#112233");
  }
  assert.equal(parseHexColor(" #E07878 ", "#000000"), "#e07878");

  assert.deepEqual(normalizeSectionColors(null), SECTION_COLORS_DEFAULT);
  assert.deepEqual(normalizeSectionColors(undefined), SECTION_COLORS_DEFAULT);
  assert.deepEqual(normalizeSectionColors([]), SECTION_COLORS_DEFAULT);
  assert.deepEqual(normalizeSectionColors("invalid"), SECTION_COLORS_DEFAULT);

  // Valid custom values are normalized; out-of-range opacities are clamped; bad hexes fall back.
  assert.deepEqual(normalizeSectionColors({
    planeColor: "#FF8800",
    planeOpacity: 0.99,
    diffOpacity: 0.05,
    upColor: "#123",
    downColor: "#00aaee",
    flatColor: "not-a-color",
    baseColor: "#AABBCC"
  }), {
    planeColor: "#ff8800",
    planeOpacity: 0.30,
    diffOpacity: 0.20,
    upColor: SECTION_COLORS_DEFAULT.upColor,
    downColor: "#00aaee",
    flatColor: SECTION_COLORS_DEFAULT.flatColor,
    baseColor: "#aabbcc"
  });

  // Lower clamp and non-numeric opacity fallback (including booleans / empty strings / arrays).
  assert.deepEqual(normalizeSectionColors({
    planeOpacity: -1,
    diffOpacity: 2.5
  }), {
    ...SECTION_COLORS_DEFAULT,
    planeOpacity: 0.02,
    diffOpacity: 1.00
  });
  for (const bad of [null, undefined, "", "   ", "abc", NaN, Infinity, true, false, [], {}]) {
    const normalized = normalizeSectionColors({planeOpacity: bad, diffOpacity: bad});
    assert.equal(normalized.planeOpacity, SECTION_COLORS_DEFAULT.planeOpacity, String(bad));
    assert.equal(normalized.diffOpacity, SECTION_COLORS_DEFAULT.diffOpacity, String(bad));
  }
});

test("hexToRgba and sectionColorCssVars compute derived plane/flat/base-line opacities cleanly", () => {
  assert.equal(hexToRgba("#9ab6d6", 0.07), "rgba(154, 182, 214, 0.07)");
  assert.equal(hexToRgba("#FFFFFF", 1), "rgba(255, 255, 255, 1)");
  assert.equal(hexToRgba("#000000", -0.5), "rgba(0, 0, 0, 0)");
  assert.equal(hexToRgba("#000000", 5), "rgba(0, 0, 0, 1)");
  assert.equal(hexToRgba("bad", 0.5, "#102030"), "rgba(16, 32, 48, 0.5)");

  // Default softened palette CSS variable mapping.
  assert.deepEqual(sectionColorCssVars(), {
    "--section-plane-color": "#9ab6d6",
    "--section-plane-fill": "rgba(154, 182, 214, 0.07)",
    "--section-plane-stroke": "rgba(154, 182, 214, 0.34)",
    "--section-up": "#e07878",
    "--section-down": "#6c96e0",
    "--section-flat": "#7d8a92",
    "--section-base": "#cfd9df",
    "--section-diff-opacity": "0.78",
    "--section-flat-opacity": "0.68",
    "--section-base-line-opacity": "0.72"
  });

  // Extremes: planeStrokeOpacity clamps to [0.12, 0.85]; flat/baseLine scale proportionally.
  const low = sectionColorCssVars({planeColor: "#102030", planeOpacity: 0.02, diffOpacity: 0.20});
  assert.equal(low["--section-plane-fill"], "rgba(16, 32, 48, 0.02)");
  assert.equal(low["--section-plane-stroke"], "rgba(16, 32, 48, 0.12)");
  assert.equal(low["--section-diff-opacity"], "0.2");
  assert.equal(low["--section-flat-opacity"], "0.17");
  assert.equal(low["--section-base-line-opacity"], "0.18");

  const high = sectionColorCssVars({planeColor: "#102030", planeOpacity: 0.30, diffOpacity: 1.00});
  assert.equal(high["--section-plane-fill"], "rgba(16, 32, 48, 0.3)");
  assert.equal(high["--section-plane-stroke"], "rgba(16, 32, 48, 0.85)");
  assert.equal(high["--section-diff-opacity"], "1");
  assert.equal(high["--section-flat-opacity"], "0.87");
  assert.equal(high["--section-base-line-opacity"], "0.92");
});
