"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {
  COMPARE_LIMIT_DEFAULT,
  COMPARE_LIMIT_MIN,
  COMPARE_LIMIT_MAX,
  COMPARE_LIMIT_WARN_THRESHOLD,
  SUSPICIOUS_THRESHOLD_DEFAULT,
  TRACK_PALETTE,
  isValidCompareLimit,
  parseCompareLimit,
  clampCompareLimit,
  shouldWarnCompareLimit,
  parseSuspiciousThreshold,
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
