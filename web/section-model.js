"use strict";
// R-4: pure helpers for the 3D spectrum frequency section. No DOM or Plotly access here, so the
// rules run in Node: interpolation, differences against the base (highlighted) curve, base
// selection, overlay geometry and the screen <-> data projection used to follow the pointer and
// pick the nearest curve.

const LensSection = (() => {
  // Neutral band for differences against the base: |delta| < SECTION_THRESHOLD_DB is "flat".
  const SECTION_THRESHOLD_DB = 0.5;

  // dB of one curve at frequency f by linear interpolation on its own frequency grid (ascending).
  // Returns null outside the grid (above the track's Nyquist), or when a neighbouring bin is null.
  function valueAt(frequencies, values, f) {
    const n = frequencies?.length ?? 0;
    if (!n || !Number.isFinite(f) || f < frequencies[0] || f > frequencies[n - 1]) return null;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (frequencies[mid] <= f) lo = mid; else hi = mid;
    }
    if (frequencies[lo] === f) return Number.isFinite(values[lo]) ? values[lo] : null;
    if (frequencies[hi] === f) return Number.isFinite(values[hi]) ? values[hi] : null;
    const a = values[lo], b = values[hi];
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
    const span = frequencies[hi] - frequencies[lo];
    return span > 0 ? a + (f - frequencies[lo]) / span * (b - a) : a;
  }

  // Differences are rounded to 0.01 dB before classification, so the readout (two decimals) and
  // the color always agree: +0.50 is "up", +0.49 is "flat", -0.50 is "down".
  function roundDelta(delta) {
    const rounded = Math.round(delta * 100) / 100;
    return Object.is(rounded, -0) ? 0 : rounded;
  }
  function classifyDelta(delta, threshold = SECTION_THRESHOLD_DB) {
    if (delta >= threshold) return "up";
    if (delta <= -threshold) return "down";
    return "flat";
  }

  // Base selection for the section (R-4, owner decision 2026-12-03): the base is the curve under
  // the pointer. Off the curves the previous base stays ("sticky") while the pointer is inside the
  // plot; mode "none" drops it instead. Leaving the plot always clears it, and a base whose curve
  // is gone (hidden, or the track list changed) is dropped. Returns a layer index or -1.
  function selectBase({hitIndex = -1, previous = -1, inside = false, mode = "sticky", curves = []} = {}) {
    if (!inside) return -1;
    const usable = (index) => Number.isInteger(index) && index >= 0 && index < curves.length && Boolean(curves[index]);
    if (usable(hitIndex)) return hitIndex;
    return mode === "sticky" && usable(previous) ? previous : -1;
  }

  // curves: one entry per track layer in display order, {frequencies, values} or null (hidden).
  // Every layer is compared with the base layer: delta = layer - base, rounded to 0.01 dB.
  // Returns {f, values, baseIndex, baseValue, deltas, kinds}. values[i] is the dB of layer i+1 or
  // null (above its Nyquist, or hidden). kinds[i] is null without a value, "base" for the base
  // layer, "up" / "down" / "flat" against the base, or "none" when there is no base value at f
  // (no base chosen, or f above the base's Nyquist). deltas[i] is set only for up/down/flat.
  function computeBaseSection(curves, f, baseIndex = -1, threshold = SECTION_THRESHOLD_DB) {
    const values = curves.map((curve) => curve ? valueAt(curve.frequencies, curve.values, f) : null);
    const base = Number.isInteger(baseIndex) && baseIndex >= 0 && baseIndex < values.length ? baseIndex : -1;
    const baseValue = base >= 0 ? values[base] : null;
    const deltas = values.map((value, i) => value === null || baseValue === null || i === base ? null : roundDelta(value - baseValue));
    const kinds = values.map((value, i) => {
      if (value === null) return null;
      if (i === base) return "base";
      return deltas[i] === null ? "none" : classifyDelta(deltas[i], threshold);
    });
    return {f, values, baseIndex: base, baseValue, deltas, kinds};
  }

  // Overlay geometry in data coordinates (x = f, y = layer, z = dB) for the screen overlay: the
  // position plane across every layer and the full dB range, the base dB line on that plane, one
  // stem per compared point down/up to the base dB, and the points. Layer i sits at y = i + 1.
  function sectionOverlayGeometry(section, floor, top = 0) {
    if (!section) return null;
    const {f, values, kinds, baseValue} = section;
    const count = values.length;
    const low = .5, high = count + .5;
    const plane = [[f, low, floor], [f, high, floor], [f, high, top], [f, low, top]];
    const baseLine = baseValue === null ? null : [[f, low, baseValue], [f, high, baseValue]];
    const stems = [], points = [];
    values.forEach((value, i) => {
      if (value === null) return;
      const kind = kinds[i];
      if (baseValue !== null && kind !== "base") stems.push({index: i, kind, from: [f, i + 1, baseValue], to: [f, i + 1, value]});
      points.push({index: i, kind, at: [f, i + 1, value]});
    });
    return {plane, baseLine, stems, points};
  }

  // Screen projection for an orthographic (or perspective) gl3d camera. cameraParams holds
  // column-major 4x4 model/view/projection matrices and dataScale maps data units to scene
  // units, as Plotly itself does for 3D annotations. width/height: canvas size in CSS pixels.
  // Returns null when the inputs are unusable, so callers can fall back.
  function multiplyMatrices(a, b) {
    const out = new Array(16).fill(0);
    for (let column = 0; column < 4; column++) for (let row = 0; row < 4; row++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[4 * k + row] * b[4 * column + k];
      out[4 * column + row] = sum;
    }
    return out;
  }
  function isMatrix(m) { return m != null && m.length === 16 && Array.prototype.every.call(m, Number.isFinite); }
  function makeProjector(cameraParams, dataScale, width, height) {
    if (!cameraParams || !isMatrix(cameraParams.model) || !isMatrix(cameraParams.view) || !isMatrix(cameraParams.projection)) return null;
    if (!dataScale || dataScale.length < 3 || ![0, 1, 2].every((i) => Number.isFinite(dataScale[i]) && dataScale[i] !== 0)) return null;
    if (!(width > 0 && height > 0)) return null;
    const m = multiplyMatrices(cameraParams.projection, multiplyMatrices(cameraParams.view, cameraParams.model));
    const [sx, sy, sz] = [dataScale[0], dataScale[1], dataScale[2]];
    // Rows 0, 1 and 3 of the combined matrix, with the data scale folded in.
    const r0 = [m[0] * sx, m[4] * sy, m[8] * sz, m[12]], r1 = [m[1] * sx, m[5] * sy, m[9] * sz, m[13]], r3 = [m[3] * sx, m[7] * sy, m[11] * sz, m[15]];
    function ndc(x, y, z) {
      const w = r3[0] * x + r3[1] * y + r3[2] * z + r3[3];
      return [(r0[0] * x + r0[1] * y + r0[2] * z + r0[3]) / w, (r1[0] * x + r1[1] * y + r1[2] * z + r1[3]) / w];
    }
    function toScreen(x, y, z) {
      const p = ndc(x, y, z);
      return [(p[0] + 1) / 2 * width, (1 - p[1]) / 2 * height];
    }
    return {ndc, toScreen, width, height};
  }

  // Frequency under the pointer: the x of the point where the pointer's view ray meets the
  // vertical plane through the middle layer (y = midLayer). When that plane is seen nearly edge-on
  // (top or side views) the floor plane (z = floor) is used instead. Pixel coordinates are
  // relative to the canvas. Returns null when neither plane gives a usable answer.
  function screenToFrequency(projector, px, py, {midLayer, floor, xSpan = 1, zSpan = 1, ySpan = 1}) {
    const s = [2 * px / projector.width - 1, 1 - 2 * py / projector.height];
    const solve = (origin, alongX, other) => {
      const c = projector.ndc(...origin), a = projector.ndc(...alongX), b = projector.ndc(...other);
      const ax = a[0] - c[0], ay = a[1] - c[1], bx = b[0] - c[0], by = b[1] - c[1];
      const det = ax * by - ay * bx;
      const norm = Math.hypot(ax, ay) * Math.hypot(bx, by);
      const quality = norm > 0 ? Math.abs(det) / norm : 0;
      const u = det ? ((s[0] - c[0]) * by - (s[1] - c[1]) * bx) / det : NaN;
      return {quality, f: u * xSpan};
    };
    const wall = solve([0, midLayer, floor], [xSpan, midLayer, floor], [0, midLayer, floor + zSpan]);
    const ground = solve([0, midLayer, floor], [xSpan, midLayer, floor], [0, midLayer + ySpan, floor]);
    const best = wall.quality >= ground.quality * .5 ? wall : ground;
    return best.quality > 1e-3 && Number.isFinite(best.f) ? best.f : null;
  }

  // Distance from a pixel to a screen segment, and where on the segment (0..1) the closest point is.
  function segmentDistance(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, length = dx * dx + dy * dy;
    const t = length > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length)) : 0;
    return {distance: Math.hypot(px - (ax + t * dx), py - (ay + t * dy)), t};
  }
  // Nearest curve to a pixel, measured to the projected polyline of each layer (layer i at
  // y = i + 1). curves entries are {frequencies, values} or null (hidden, not pickable).
  // Points above maxFrequency (outside the drawn axis range) are not pickable.
  // Returns {index, distance, frequency} when the nearest curve is within maxDistance pixels, else
  // null; frequency is that of the closest point on the curve.
  function nearestCurve(projector, curves, px, py, maxDistance, maxFrequency = Infinity) {
    let best = null;
    curves.forEach((curve, index) => {
      if (!curve) return;
      const {frequencies, values} = curve;
      let previous = null, previousFrequency = 0;
      for (let k = 0; k < frequencies.length && frequencies[k] <= maxFrequency; k++) {
        if (!Number.isFinite(values[k])) { previous = null; continue; }
        const point = projector.toScreen(frequencies[k], index + 1, values[k]);
        const near = previous ? segmentDistance(px, py, previous[0], previous[1], point[0], point[1]) : {distance: Math.hypot(px - point[0], py - point[1]), t: 1};
        if (near.distance <= maxDistance && (!best || near.distance < best.distance)) {
          best = {index, distance: near.distance, frequency: previous ? previousFrequency + near.t * (frequencies[k] - previousFrequency) : frequencies[k]};
        }
        previous = point;
        previousFrequency = frequencies[k];
      }
    });
    return best;
  }

  // Frequency on the vertical plane of one layer (y = layer) under the pointer, or null when that
  // plane is seen nearly edge-on.
  function frequencyOnLayer(projector, px, py, layer, {floor, xSpan = 1, zSpan = 1}) {
    const s = [2 * px / projector.width - 1, 1 - 2 * py / projector.height];
    const c = projector.ndc(0, layer, floor), a = projector.ndc(xSpan, layer, floor), b = projector.ndc(0, layer, floor + zSpan);
    const ax = a[0] - c[0], ay = a[1] - c[1], bx = b[0] - c[0], by = b[1] - c[1];
    const det = ax * by - ay * bx, norm = Math.hypot(ax, ay) * Math.hypot(bx, by);
    if (!(norm > 0) || Math.abs(det) / norm <= 1e-3) return null;
    return ((s[0] - c[0]) * by - (s[1] - c[1]) * bx) / det * xSpan;
  }

  // Section frequency for a pointer pixel. On a curve (within hitPx), f is solved on that curve's
  // layer plane, so the section passes through the point under the pointer (the closest curve
  // point is used if that plane is edge-on). Elsewhere f comes from the middle layer plane.
  // f is clamped to [0, xMax] so the section keeps following outside the axis range.
  // Returns {f, hit}; f is null only when no plane gives an answer.
  function pointerFrequency(projector, curves, px, py, {floor, xMax, hitPx}) {
    const count = curves.length;
    const hit = nearestCurve(projector, curves, px, py, hitPx, xMax);
    const spans = {floor, xSpan: xMax, zSpan: -floor, ySpan: count};
    let f = hit ? frequencyOnLayer(projector, px, py, hit.index + 1, spans) ?? hit.frequency
      : screenToFrequency(projector, px, py, {midLayer: (count + 1) / 2, ...spans});
    if (f !== null) f = Math.min(xMax, Math.max(0, f));
    return {f, hit};
  }

  // Plotly gl3d drag-delay workaround. Every restyle/react sets camera.mode, and that setter queues
  // a camera keyframe at now + 500 ms; filtered-vector then drops rotation input stamped earlier,
  // so a drag starts late. These helpers drop keyframes later than `now` from one filtered vector
  // ({_time, _state, _velocity, dimension}) or from every component of camera.view._active.
  // The newest keyframe that is not in the future, and at least one keyframe, are always kept.
  // Anything that does not look like a filtered vector is left untouched. Returns frames removed.
  function trimFutureKeyframes(vector, now) {
    const time = vector?._time, stateValues = vector?._state, velocity = vector?._velocity;
    const dimension = vector?.dimension;
    if (!Array.isArray(time) || !Array.isArray(stateValues) || !Array.isArray(velocity)) return 0;
    if (!Number.isInteger(dimension) || dimension <= 0 || !Number.isFinite(now)) return 0;
    if (stateValues.length !== time.length * dimension || velocity.length !== time.length * dimension) return 0;
    let removed = 0;
    while (time.length > 1 && time[time.length - 1] > now) {
      time.pop();
      stateValues.length -= dimension;
      velocity.length -= dimension;
      removed++;
    }
    return removed;
  }
  function trimFutureCameraKeyframes(active, now) {
    if (!active || typeof active !== "object") return 0;
    let removed = 0;
    for (const key of Object.keys(active)) removed += trimFutureKeyframes(active[key], now);
    return removed;
  }

  // 3D scene camera & orthographic zoom preservation helpers. Plotly's gl3d scene closes over the
  // initial gd.layout reference in initializeGLPlot and also omits scene.aspectratio (orthographic
  // zoom) from its uirevision preservation list, so Plotly.react + later Plotly.restyle can snap
  // the scene back to stale camera/zoom values unless the live view is explicitly synced.
  function cloneVector3(value) {
    if (!value || typeof value !== "object") return null;
    const {x, y, z} = value;
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
    return {x, y, z};
  }
  function cloneSceneCamera(camera) {
    if (!camera || typeof camera !== "object") return null;
    const eye = cloneVector3(camera.eye);
    if (!eye) return null;
    const out = {eye};
    const center = cloneVector3(camera.center);
    if (center) out.center = center;
    const up = cloneVector3(camera.up);
    if (up) out.up = up;
    const projType = camera.projection?.type;
    if (projType === "orthographic" || projType === "perspective") out.projection = {type: projType};
    return out;
  }
  function cloneAspectRatio(aspectratio) {
    const vec = cloneVector3(aspectratio);
    if (!vec || !(vec.x > 0 && vec.y > 0 && vec.z > 0)) return null;
    return vec;
  }
  function captureSceneView(scene, fallbackSceneLayout = null) {
    let rawCamera = null;
    try { rawCamera = scene?.getCamera?.() ?? null; } catch { rawCamera = null; }
    let camera = cloneSceneCamera(rawCamera) || cloneSceneCamera(fallbackSceneLayout?.camera);
    if (camera && scene?.camera?.mode === "turntable") {
      camera = {...camera, up: {x: 0, y: 0, z: 1}};
    }
    let rawAspect = null;
    try { rawAspect = scene?.glplot?.getAspectratio?.() ?? null; } catch { rawAspect = null; }
    const aspectratio = cloneAspectRatio(rawAspect) || cloneAspectRatio(fallbackSceneLayout?.aspectratio);
    if (!camera && !aspectratio) return null;
    return {camera, aspectratio};
  }
  function resolveSceneView({revision, plotRevision = null, savedEntry = null, liveView = null, defaultCamera = null, defaultAspectRatio = null} = {}) {
    const hasRevision = revision !== undefined && revision !== null && revision !== "";
    const fromLive = hasRevision && plotRevision === revision ? liveView : null;
    const fromSaved = hasRevision && savedEntry && savedEntry.revision === revision ? savedEntry.view : null;
    const camera = cloneSceneCamera(fromLive?.camera) || cloneSceneCamera(fromSaved?.camera) || cloneSceneCamera(defaultCamera);
    const aspectratio = cloneAspectRatio(fromLive?.aspectratio) || cloneAspectRatio(fromSaved?.aspectratio) || cloneAspectRatio(defaultAspectRatio);
    return {camera, aspectratio};
  }
  function applySceneViewToLayout(sceneLayout, view) {
    if (!sceneLayout || typeof sceneLayout !== "object" || !view || typeof view !== "object") return false;
    let changed = false;
    const camera = cloneSceneCamera(view.camera);
    if (camera) {
      sceneLayout.camera = camera;
      changed = true;
    }
    const aspectratio = cloneAspectRatio(view.aspectratio);
    if (aspectratio) {
      sceneLayout.aspectratio = aspectratio;
      sceneLayout.aspectmode = "manual";
      changed = true;
    }
    return changed;
  }

  // R-5 (v0.5.0): format the active 3D section frequency in kHz with two decimal places, matching
  // the Frequency (kHz) axis unit.
  function formatSectionFrequency(freqKhz) {
    if (typeof freqKhz !== "number" || !Number.isFinite(freqKhz)) return "";
    const rounded = Math.round(freqKhz * 100) / 100;
    const normalized = Object.is(rounded, -0) ? 0 : rounded;
    return `${normalized.toFixed(2)} kHz`;
  }

  // Pick the highest corner (smallest screen y) of the projected section plane for the frequency
  // badge, preferring the top edge (planePts[2], planePts[3], z = 0 dB) unless an inverted camera
  // puts a bottom corner higher. Ties within Y_EPS pick the rightmost corner (larger x).
  // Sizing uses a fixed monospace character estimate so 60fps redraws never call getBBox().
  const BADGE_CHAR_WIDTH_PX = 6.8;
  const BADGE_PAD_X_PX = 6;
  const BADGE_HEIGHT_PX = 20;
  const BADGE_OFFSET_X_PX = 4;
  const BADGE_OFFSET_Y_PX = 4;
  const BADGE_VIEWPORT_MARGIN_PX = 6;
  const BADGE_CORNER_Y_EPS = 0.5;

  function isScreenPoint(point) {
    return Array.isArray(point) && point.length >= 2 && Number.isFinite(point[0]) && Number.isFinite(point[1]);
  }
  function pickHigherCorner(a, b) {
    if (Math.abs(a[1] - b[1]) <= BADGE_CORNER_Y_EPS) return a[0] >= b[0] ? a : b;
    return a[1] < b[1] ? a : b;
  }
  function sectionFrequencyBadgeLayout(planePts, label, viewportWidth, viewportHeight) {
    if (!Array.isArray(planePts) || planePts.length < 4) return null;
    const corners = planePts.slice(0, 4);
    if (!corners.every(isScreenPoint)) return null;
    if (typeof label !== "string" || !label.trim()) return null;
    if (!(Number.isFinite(viewportWidth) && viewportWidth > 0 && Number.isFinite(viewportHeight) && viewportHeight > 0)) return null;

    const topBest = pickHigherCorner(corners[2], corners[3]);
    const bottomBest = pickHigherCorner(corners[0], corners[1]);
    const anchor = bottomBest[1] < topBest[1] - BADGE_CORNER_Y_EPS ? bottomBest : topBest;

    const width = Math.ceil(label.length * BADGE_CHAR_WIDTH_PX + BADGE_PAD_X_PX * 2);
    const height = BADGE_HEIGHT_PX;
    const cx = (corners[0][0] + corners[1][0] + corners[2][0] + corners[3][0]) / 4;
    const dx = anchor[0] - cx;
    const rawX = dx > 1 ? anchor[0] + BADGE_OFFSET_X_PX
      : dx < -1 ? anchor[0] - width - BADGE_OFFSET_X_PX
      : anchor[0] - width / 2;
    const rawY = anchor[1] - height - BADGE_OFFSET_Y_PX;

    const minX = viewportWidth >= width + BADGE_VIEWPORT_MARGIN_PX * 2 ? BADGE_VIEWPORT_MARGIN_PX : 0;
    const maxX = Math.max(minX, viewportWidth - width - minX);
    const minY = viewportHeight >= height + BADGE_VIEWPORT_MARGIN_PX * 2 ? BADGE_VIEWPORT_MARGIN_PX : 0;
    const maxY = Math.max(minY, viewportHeight - height - minY);
    const x = Math.round(Math.min(maxX, Math.max(minX, rawX)) * 10) / 10;
    const y = Math.round(Math.min(maxY, Math.max(minY, rawY)) * 10) / 10;
    const textX = Math.round((x + width / 2) * 10) / 10;
    const textY = Math.round((y + height / 2) * 10) / 10;
    return {x, y, width, height, textX, textY, anchor: [anchor[0], anchor[1]], label};
  }

  return {SECTION_THRESHOLD_DB, frequencyOnLayer, pointerFrequency, valueAt, roundDelta, classifyDelta, selectBase, computeBaseSection, sectionOverlayGeometry, formatSectionFrequency, sectionFrequencyBadgeLayout, makeProjector, multiplyMatrices, screenToFrequency, nearestCurve, trimFutureKeyframes, trimFutureCameraKeyframes, cloneSceneCamera, cloneAspectRatio, captureSceneView, resolveSceneView, applySceneViewToLayout};
})();
if (typeof module !== "undefined") module.exports = LensSection;
