"use strict";
// R-1 (v0.5.0): pure workspace layout persistence, range clamping, viewport resize safety,
// and single/all boundary resets. No DOM or Plotly access here so every rule runs in Node tests.

const LensLayout = (() => {
  const STORAGE_KEY = "lossless-lens-layout";
  const LAYOUT_FIELDS = Object.freeze([
    "libraryWidth",
    "spectrumHeight2d",
    "spectrumHeight3d",
    "spectrogramHeight2d",
    "spectrogramHeight3d"
  ]);

  const NARROW_BREAKPOINT = 780;
  const SPLITTER_WIDTH = 6;

  const LIBRARY_MIN = 240;
  const LIBRARY_MAX = 720;
  const LIBRARY_MAX_RATIO = 0.6;
  const MAIN_MIN = 360;

  const SPECTRUM_HEIGHT_MIN = 220;
  const SPECTRUM_HEIGHT_MAX = 900;
  const SPECTRUM_DEFAULT_2D = 350;
  const SPECTRUM_DEFAULT_3D = 460;

  const SPECTROGRAM_HEIGHT_MIN = 240;
  const SPECTROGRAM_HEIGHT_MAX = 1400;
  const SPECTROGRAM_DEFAULT_3D = 570;

  const SPECTROGRAM_TWO_COL_THRESHOLD = 620;
  const KEYBOARD_STEP = 16;
  const KEYBOARD_STEP_LARGE = 48;

  function createEmptyLayout() {
    return {
      libraryWidth: null,
      spectrumHeight2d: null,
      spectrumHeight3d: null,
      spectrogramHeight2d: null,
      spectrogramHeight3d: null
    };
  }

  function isNarrowViewport(viewportWidth) {
    return typeof viewportWidth === "number" && Number.isFinite(viewportWidth) && viewportWidth <= NARROW_BREAKPOINT;
  }

  function libraryWidthBounds(viewportWidth, splitterWidth = SPLITTER_WIDTH) {
    if (typeof viewportWidth !== "number" || !Number.isFinite(viewportWidth) || viewportWidth <= 0) {
      return {min: LIBRARY_MIN, max: LIBRARY_MAX};
    }
    const safeSplitter = typeof splitterWidth === "number" && Number.isFinite(splitterWidth) && splitterWidth >= 0
      ? splitterWidth
      : SPLITTER_WIDTH;
    const maxByRatio = Math.min(LIBRARY_MAX, Math.floor(viewportWidth * LIBRARY_MAX_RATIO));
    const maxByMain = Math.floor(viewportWidth - safeSplitter - MAIN_MIN);
    const max = Math.max(LIBRARY_MIN, Math.min(maxByRatio, maxByMain));
    return {min: LIBRARY_MIN, max};
  }

  function clampLibraryWidth(width, viewportWidth, splitterWidth = SPLITTER_WIDTH) {
    if (typeof width !== "number" || !Number.isFinite(width)) return null;
    const {min, max} = libraryWidthBounds(viewportWidth, splitterWidth);
    return Math.min(max, Math.max(min, Math.round(width)));
  }

  function clampSpectrumHeight(height) {
    if (typeof height !== "number" || !Number.isFinite(height)) return null;
    return Math.min(SPECTRUM_HEIGHT_MAX, Math.max(SPECTRUM_HEIGHT_MIN, Math.round(height)));
  }

  function clampSpectrogramHeight(height) {
    if (typeof height !== "number" || !Number.isFinite(height)) return null;
    return Math.min(SPECTROGRAM_HEIGHT_MAX, Math.max(SPECTROGRAM_HEIGHT_MIN, Math.round(height)));
  }

  function parseStoredDimension(value, min, max) {
    if (typeof value !== "number" || !Number.isFinite(value)) return null;
    if (value < min || value > max) return null;
    return Math.round(value);
  }

  function normalizeLayout(raw) {
    const source = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    return {
      libraryWidth: parseStoredDimension(source.libraryWidth, LIBRARY_MIN, LIBRARY_MAX),
      spectrumHeight2d: parseStoredDimension(source.spectrumHeight2d, SPECTRUM_HEIGHT_MIN, SPECTRUM_HEIGHT_MAX),
      spectrumHeight3d: parseStoredDimension(source.spectrumHeight3d, SPECTRUM_HEIGHT_MIN, SPECTRUM_HEIGHT_MAX),
      spectrogramHeight2d: parseStoredDimension(source.spectrogramHeight2d, SPECTROGRAM_HEIGHT_MIN, SPECTROGRAM_HEIGHT_MAX),
      spectrogramHeight3d: parseStoredDimension(source.spectrogramHeight3d, SPECTROGRAM_HEIGHT_MIN, SPECTROGRAM_HEIGHT_MAX)
    };
  }

  function parseLayoutJson(text) {
    if (typeof text !== "string" || !text.trim()) return createEmptyLayout();
    try {
      return normalizeLayout(JSON.parse(text));
    } catch {
      return createEmptyLayout();
    }
  }

  function serializeLayout(layout) {
    const normalized = normalizeLayout(layout);
    const compact = {};
    for (const field of LAYOUT_FIELDS) {
      if (normalized[field] !== null) compact[field] = normalized[field];
    }
    return JSON.stringify(compact);
  }

  function isDefaultLayout(layout) {
    const normalized = normalizeLayout(layout);
    return LAYOUT_FIELDS.every((field) => normalized[field] === null);
  }

  function heightFieldFor(chart, mode = "2d") {
    const is3d = mode === "3d";
    if (chart === "spectrum") return is3d ? "spectrumHeight3d" : "spectrumHeight2d";
    if (chart === "spectrogram") return is3d ? "spectrogramHeight3d" : "spectrogramHeight2d";
    return null;
  }

  function getSpectrumHeight(layout, mode = "2d") {
    const normalized = normalizeLayout(layout);
    const field = heightFieldFor("spectrum", mode);
    if (field && normalized[field] !== null) return normalized[field];
    return mode === "3d" ? SPECTRUM_DEFAULT_3D : SPECTRUM_DEFAULT_2D;
  }

  function getSpectrogramHeight(layout, mode = "2d", autoHeight2d = 320) {
    const normalized = normalizeLayout(layout);
    const field = heightFieldFor("spectrogram", mode);
    if (field && normalized[field] !== null) return normalized[field];
    return mode === "3d" ? SPECTROGRAM_DEFAULT_3D : autoHeight2d;
  }

  function resolveAppliedLibraryWidth(layout, viewportWidth, splitterWidth = SPLITTER_WIDTH) {
    if (isNarrowViewport(viewportWidth)) return null;
    const normalized = normalizeLayout(layout);
    if (normalized.libraryWidth === null) return null;
    return clampLibraryWidth(normalized.libraryWidth, viewportWidth, splitterWidth);
  }

  function setBoundarySize(layout, boundary, value, {mode = "2d", viewportWidth, splitterWidth = SPLITTER_WIDTH} = {}) {
    const next = normalizeLayout(layout);
    if (boundary === "library") {
      const clamped = clampLibraryWidth(value, viewportWidth, splitterWidth);
      if (clamped !== null) next.libraryWidth = clamped;
      return next;
    }
    if (boundary === "spectrum") {
      const clamped = clampSpectrumHeight(value);
      const field = heightFieldFor("spectrum", mode);
      if (clamped !== null && field) next[field] = clamped;
      return next;
    }
    if (boundary === "spectrogram") {
      const clamped = clampSpectrogramHeight(value);
      const field = heightFieldFor("spectrogram", mode);
      if (clamped !== null && field) next[field] = clamped;
      return next;
    }
    return next;
  }

  function resetBoundary(layout, boundary, mode = "2d") {
    const next = normalizeLayout(layout);
    if (boundary === "library") {
      next.libraryWidth = null;
      return next;
    }
    const field = heightFieldFor(boundary, mode);
    if (field) next[field] = null;
    return next;
  }

  function resetAllLayout() {
    return createEmptyLayout();
  }

  function crossedSpectrogramColumnThreshold(beforeWidth, afterWidth, threshold = SPECTROGRAM_TWO_COL_THRESHOLD) {
    if (typeof beforeWidth !== "number" || typeof afterWidth !== "number") return false;
    if (!Number.isFinite(beforeWidth) || !Number.isFinite(afterWidth) || beforeWidth <= 0 || afterWidth <= 0) return false;
    return (beforeWidth < threshold) !== (afterWidth < threshold);
  }

  return {
    STORAGE_KEY,
    LAYOUT_FIELDS,
    NARROW_BREAKPOINT,
    SPLITTER_WIDTH,
    LIBRARY_MIN,
    LIBRARY_MAX,
    LIBRARY_MAX_RATIO,
    MAIN_MIN,
    SPECTRUM_HEIGHT_MIN,
    SPECTRUM_HEIGHT_MAX,
    SPECTRUM_DEFAULT_2D,
    SPECTRUM_DEFAULT_3D,
    SPECTROGRAM_HEIGHT_MIN,
    SPECTROGRAM_HEIGHT_MAX,
    SPECTROGRAM_DEFAULT_3D,
    SPECTROGRAM_TWO_COL_THRESHOLD,
    KEYBOARD_STEP,
    KEYBOARD_STEP_LARGE,
    createEmptyLayout,
    isNarrowViewport,
    libraryWidthBounds,
    clampLibraryWidth,
    clampSpectrumHeight,
    clampSpectrogramHeight,
    normalizeLayout,
    parseLayoutJson,
    serializeLayout,
    isDefaultLayout,
    heightFieldFor,
    getSpectrumHeight,
    getSpectrogramHeight,
    resolveAppliedLibraryWidth,
    setBoundarySize,
    resetBoundary,
    resetAllLayout,
    crossedSpectrogramColumnThreshold
  };
})();

if (typeof module !== "undefined") module.exports = LensLayout;
