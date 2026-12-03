"use strict";
// R-2 / R-7: pure settings validation, 20+ track palette, and 2D spectrogram grid layout.
// No DOM or Plotly access here so every rule runs directly in Node tests.

const LensSettings = (() => {
  const COMPARE_LIMIT_DEFAULT = 10;
  const COMPARE_LIMIT_MIN = 1;
  const COMPARE_LIMIT_MAX = 20;
  const COMPARE_LIMIT_WARN_THRESHOLD = 10;

  const SUSPICIOUS_THRESHOLD_DEFAULT = 35;
  const SUSPICIOUS_THRESHOLD_MIN = 0;
  const SUSPICIOUS_THRESHOLD_MAX = 100;

  // R-6 (v0.5.0): softened 3D frequency-section plane, difference, and reference defaults.
  // Track curve colors stay automatic in TRACK_PALETTE and are never exposed in Settings.
  const PLANE_OPACITY_MIN = 0.02;
  const PLANE_OPACITY_MAX = 0.30;
  const DIFF_OPACITY_MIN = 0.20;
  const DIFF_OPACITY_MAX = 1.00;
  const SECTION_COLORS_DEFAULT = Object.freeze({
    planeColor: "#9ab6d6",
    planeOpacity: 0.07,
    diffOpacity: 0.78,
    upColor: "#e07878",
    downColor: "#6c96e0",
    flatColor: "#7d8a92",
    baseColor: "#cfd9df"
  });
  const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

  // First 8 entries preserve the original palette; 9–20 extend coverage to 20 tracks with
  // high contrast on #151c21 while staying clear of 3D section red/blue/gray/white tones.
  const TRACK_PALETTE = Object.freeze([
    "#b8f078", "#68c8f2", "#d7a0ec", "#ffbd7a",
    "#ff849b", "#65dfcc", "#d7d99c", "#a4afff",
    "#f4d35e", "#5ee09e", "#f29cb8", "#78d6e8",
    "#e5a96b", "#c299ff", "#98e67e", "#f0a3dc",
    "#7ce0b8", "#e6c873", "#8cc4f0", "#d4b895"
  ]);

  function parseStrictInteger(value) {
    if (typeof value === "number") return Number.isInteger(value) ? value : null;
    if (typeof value === "string") {
      const trimmed = value.trim();
      if (!/^[+-]?\d+$/.test(trimmed)) return null;
      const parsed = Number(trimmed);
      return Number.isSafeInteger(parsed) ? parsed : null;
    }
    return null;
  }

  function isValidCompareLimit(value) {
    const parsed = parseStrictInteger(value);
    return parsed !== null && parsed >= COMPARE_LIMIT_MIN && parsed <= COMPARE_LIMIT_MAX;
  }

  function parseCompareLimit(value, fallback = COMPARE_LIMIT_DEFAULT) {
    const parsed = parseStrictInteger(value);
    if (parsed === null || parsed < COMPARE_LIMIT_MIN || parsed > COMPARE_LIMIT_MAX) return fallback;
    return parsed;
  }

  function clampCompareLimit(value, fallback = COMPARE_LIMIT_DEFAULT) {
    if (value === null || value === undefined || typeof value === "boolean") return fallback;
    if (typeof value === "string" && !value.trim()) return fallback;
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return fallback;
    return Math.min(COMPARE_LIMIT_MAX, Math.max(COMPARE_LIMIT_MIN, Math.round(numeric)));
  }

  function shouldWarnCompareLimit(value) {
    const parsed = parseCompareLimit(value, null);
    return parsed !== null && parsed > COMPARE_LIMIT_WARN_THRESHOLD;
  }

  function parseSuspiciousThreshold(value, fallback = SUSPICIOUS_THRESHOLD_DEFAULT) {
    const parsed = parseStrictInteger(value);
    if (parsed === null || parsed < SUSPICIOUS_THRESHOLD_MIN || parsed > SUSPICIOUS_THRESHOLD_MAX) return fallback;
    return parsed;
  }

  function clampNumber(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function roundOpacity(value) {
    const rounded = Math.round(value * 100) / 100;
    return Object.is(rounded, -0) ? 0 : rounded;
  }

  function isValidHexColor(value) {
    return typeof value === "string" && HEX_COLOR_RE.test(value.trim());
  }

  function parseHexColor(value, fallback) {
    return isValidHexColor(value) ? value.trim().toLowerCase() : fallback;
  }

  function parseOpacity(value, min, max, fallback) {
    if (typeof value !== "number" && (typeof value !== "string" || !value.trim())) return fallback;
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return fallback;
    return roundOpacity(clampNumber(numeric, min, max));
  }

  function normalizeSectionColors(raw) {
    const source = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    return {
      planeColor: parseHexColor(source.planeColor, SECTION_COLORS_DEFAULT.planeColor),
      planeOpacity: parseOpacity(source.planeOpacity, PLANE_OPACITY_MIN, PLANE_OPACITY_MAX, SECTION_COLORS_DEFAULT.planeOpacity),
      diffOpacity: parseOpacity(source.diffOpacity, DIFF_OPACITY_MIN, DIFF_OPACITY_MAX, SECTION_COLORS_DEFAULT.diffOpacity),
      upColor: parseHexColor(source.upColor, SECTION_COLORS_DEFAULT.upColor),
      downColor: parseHexColor(source.downColor, SECTION_COLORS_DEFAULT.downColor),
      flatColor: parseHexColor(source.flatColor, SECTION_COLORS_DEFAULT.flatColor),
      baseColor: parseHexColor(source.baseColor, SECTION_COLORS_DEFAULT.baseColor)
    };
  }

  function hexToRgba(hex, alpha, fallbackHex = SECTION_COLORS_DEFAULT.planeColor) {
    const safeHex = parseHexColor(hex, fallbackHex);
    const r = parseInt(safeHex.slice(1, 3), 16);
    const g = parseInt(safeHex.slice(3, 5), 16);
    const b = parseInt(safeHex.slice(5, 7), 16);
    const a = Number.isFinite(alpha) ? roundOpacity(clampNumber(alpha, 0, 1)) : 1;
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }

  function sectionColorCssVars(raw) {
    const colors = normalizeSectionColors(raw);
    const planeStrokeOpacity = roundOpacity(clampNumber(colors.planeOpacity * 4.85, 0.12, 0.85));
    const flatOpacity = roundOpacity(clampNumber(colors.diffOpacity * 0.87, 0.15, 1.00));
    const baseLineOpacity = roundOpacity(clampNumber(colors.diffOpacity * 0.92, 0.15, 1.00));
    return {
      "--section-plane-color": colors.planeColor,
      "--section-plane-fill": hexToRgba(colors.planeColor, colors.planeOpacity, SECTION_COLORS_DEFAULT.planeColor),
      "--section-plane-stroke": hexToRgba(colors.planeColor, planeStrokeOpacity, SECTION_COLORS_DEFAULT.planeColor),
      "--section-up": colors.upColor,
      "--section-down": colors.downColor,
      "--section-flat": colors.flatColor,
      "--section-base": colors.baseColor,
      "--section-diff-opacity": String(colors.diffOpacity),
      "--section-flat-opacity": String(flatOpacity),
      "--section-base-line-opacity": String(baseLineOpacity)
    };
  }

  function hslToHex(h, s, l) {
    const hue = ((h % 360) + 360) % 360;
    const sat = s / 100;
    const light = l / 100;
    const c = (1 - Math.abs(2 * light - 1)) * sat;
    const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
    const m = light - c / 2;
    let r = 0, g = 0, b = 0;
    if (hue < 60) [r, g, b] = [c, x, 0];
    else if (hue < 120) [r, g, b] = [x, c, 0];
    else if (hue < 180) [r, g, b] = [0, c, x];
    else if (hue < 240) [r, g, b] = [0, x, c];
    else if (hue < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    const hex = (channel) => Math.round((channel + m) * 255).toString(16).padStart(2, "0");
    return `#${hex(r)}${hex(g)}${hex(b)}`;
  }

  function trackPaletteColor(index) {
    const i = Number.isInteger(index) && index >= 0 ? index : 0;
    if (i < TRACK_PALETTE.length) return TRACK_PALETTE[i];
    // Golden-angle progression for indices beyond the 20 built-in colors.
    const hue = ((i - TRACK_PALETTE.length) * 137.508 + 52) % 360;
    const light = 72 + ((i % 3) - 1) * 5;
    return hslToHex(hue, 68, light);
  }

  // Adaptive 2D spectrogram subplot geometry. Keeps physical inter-row spacing uniform (~52 px)
  // and caps total gap ratio so every subplot domain satisfies 0 <= bottom < top <= 1 for 1–20+ tracks.
  function spectrogramGridLayout(count, {mobile = false, rowHeightPx = 250, basePaddingPx = 70, marginVerticalPx = 100, rowGapPx = 52} = {}) {
    const total = Number.isInteger(count) && count > 0 ? count : 0;
    if (total === 0) {
      return {columns: 1, rows: 0, xGap: 0, yGap: 0, plotHeight: rowHeightPx + basePaddingPx, titleOffset: 0, cells: []};
    }
    const columns = mobile || total === 1 ? 1 : 2;
    const rows = Math.ceil(total / columns);
    const plotHeight = rows * rowHeightPx + basePaddingPx;
    const innerHeight = Math.max(120, plotHeight - marginVerticalPx);
    const xGap = columns === 1 ? 0 : 0.06;
    const maxSafeYGap = rows === 1 ? 0 : Math.min(0.13, 0.30 / (rows - 1));
    const yGap = rows === 1 ? 0 : Math.min(maxSafeYGap, rowGapPx / innerHeight);
    const width = (1 - xGap * (columns - 1)) / columns;
    const height = (1 - yGap * (rows - 1)) / rows;
    const titleOffset = rows === 1 ? 0.045 : Math.min(0.026, 8 / innerHeight);

    const cells = [];
    for (let i = 0; i < total; i++) {
      const column = i % columns;
      const row = Math.floor(i / columns);
      const x0 = column * (width + xGap);
      const x1 = column === columns - 1 ? 1 : x0 + width;
      const y1 = 1 - row * (height + yGap);
      const y0 = row === rows - 1 ? 0 : Math.max(0, y1 - height);
      cells.push({
        index: i,
        row,
        column,
        xDomain: [x0, x1],
        yDomain: [y0, y1],
        titleX: x0,
        titleY: y1 + titleOffset,
        isLeft: column === 0,
        isBottom: i + columns >= total
      });
    }
    return {columns, rows, xGap, yGap, plotHeight, titleOffset, cells};
  }

  return {
    COMPARE_LIMIT_DEFAULT,
    COMPARE_LIMIT_MIN,
    COMPARE_LIMIT_MAX,
    COMPARE_LIMIT_WARN_THRESHOLD,
    SUSPICIOUS_THRESHOLD_DEFAULT,
    SUSPICIOUS_THRESHOLD_MIN,
    SUSPICIOUS_THRESHOLD_MAX,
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
  };
})();

if (typeof module !== "undefined") module.exports = LensSettings;
