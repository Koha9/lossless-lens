"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {SECTION_THRESHOLD_DB, frequencyOnLayer, pointerFrequency, valueAt, classifyDelta, selectBase, computeBaseSection, sectionOverlayGeometry, formatSectionFrequency, sectionFrequencyBadgeLayout, makeProjector, multiplyMatrices, screenToFrequency, nearestCurve, trimFutureKeyframes, trimFutureCameraKeyframes, cloneSceneCamera, cloneAspectRatio, captureSceneView, resolveSceneView, applySceneViewToLayout} = require("../web/section-model.js");

const near = (actual, expected, epsilon = 1e-9) => assert.ok(Math.abs(actual - expected) <= epsilon, `${actual} ≠ ${expected}`);
const grid = (count, step) => Array.from({length: count}, (_, k) => k * step);
const curve = (frequencies, fn) => ({frequencies, values: frequencies.map(fn)});

test("valueAt interpolates linearly on each curve's own grid", () => {
  const coarse = curve([0, 10, 20], (f) => -f);         // -1 dB per kHz
  const fine = curve(grid(41, .5), (f) => -2 * f);       // 0.5 kHz bins, -2 dB per kHz
  near(valueAt(coarse.frequencies, coarse.values, 5), -5);
  near(valueAt(coarse.frequencies, coarse.values, 12.5), -12.5);
  near(valueAt(fine.frequencies, fine.values, 5.25), -10.5);
  near(valueAt(fine.frequencies, fine.values, 0), 0);
  // Exact grid points return the stored value.
  assert.equal(valueAt([0, 1, 2], [-3, -7, -9], 1), -7);
  // Non-linear data: interpolation is between the two neighbouring bins only.
  near(valueAt([0, 1, 2, 3], [0, -10, -4, -4], 1.25), -8.5);
});

test("valueAt breaks above the Nyquist (last bin) and outside the grid", () => {
  const f = [0, 11.025, 22.05];
  const v = [-1, -2, -3];
  assert.equal(valueAt(f, v, 22.05), -3);   // exactly at Nyquist: still defined
  assert.equal(valueAt(f, v, 22.0501), null);
  assert.equal(valueAt(f, v, -0.1), null);
  assert.equal(valueAt(f, v, NaN), null);
  assert.equal(valueAt([], [], 1), null);
  assert.equal(valueAt([0, 1, 2], [0, null, -2], .5), null); // missing bin: no value, no fill
});

test("classifyDelta: >= +0.5 rises, <= -0.5 falls, |delta| < 0.5 is flat", () => {
  assert.equal(SECTION_THRESHOLD_DB, .5);
  assert.equal(classifyDelta(.5), "up");
  assert.equal(classifyDelta(.49), "flat");
  assert.equal(classifyDelta(0), "flat");
  assert.equal(classifyDelta(-.49), "flat");
  assert.equal(classifyDelta(-.5), "down");
  assert.equal(classifyDelta(12), "up");
  assert.equal(classifyDelta(-12), "down");
});

test("computeBaseSection compares every layer with the base, rounding so the readout matches the color", () => {
  const flat = (value) => curve([0, 10], () => value);
  // Base is layer 1 (-10 dB): +0.5 rises, -0.5 falls, ±0.49 and the -0.01 noise stay flat.
  const section = computeBaseSection([flat(-10), flat(-9.5), flat(-9.51), flat(-10.01), flat(-10.5), flat(-10.49), flat(-12)], 5, 0);
  assert.deepEqual(section.values, [-10, -9.5, -9.51, -10.01, -10.5, -10.49, -12]);
  assert.equal(section.baseIndex, 0);
  assert.equal(section.baseValue, -10);
  assert.deepEqual(section.deltas, [null, .5, .49, -.01, -.5, -.49, -2]);
  assert.deepEqual(section.kinds, ["base", "up", "flat", "flat", "down", "flat", "down"]);
  // Floating-point noise around the boundary is rounded to 0.01 dB first (0.4 - (-0.1) = 0.5).
  const noisy = computeBaseSection([flat(-0.1), flat(0.4), flat(-0.6)], 5, 0);
  assert.deepEqual(noisy.deltas, [null, .5, -.5]);
  assert.deepEqual(noisy.kinds, ["base", "up", "down"]);
  assert.ok(Object.is(computeBaseSection([flat(-1), flat(-1.001)], 5, 0).deltas[1], 0));
  // The base itself: kind "base", no delta, its own value kept. Any layer can be the base.
  const middle = computeBaseSection([flat(-3), flat(-6), flat(-9)], 5, 1);
  assert.deepEqual(middle.kinds, ["up", "base", "down"]);
  assert.deepEqual(middle.deltas, [3, null, -3]);
  assert.equal(middle.baseValue, -6);
});

test("computeBaseSection without a base, or with the base above its Nyquist, leaves points uncompared", () => {
  const wide = curve(grid(97, .5), (f) => -f);        // 48 kHz Nyquist
  const narrow = curve(grid(45, .5), (f) => -f / 2);  // 22 kHz Nyquist
  for (const base of [-1, undefined, 7, 1.5]) {
    const none = computeBaseSection([wide, narrow], 10, base);
    assert.equal(none.baseIndex, -1);
    assert.equal(none.baseValue, null);
    assert.deepEqual(none.deltas, [null, null]);
    assert.deepEqual(none.kinds, ["none", "none"]);
  }
  // Base (narrow) has no value at 30 kHz: the others are not compared, the base has no point.
  const missing = computeBaseSection([wide, narrow, wide], 30, 1);
  assert.equal(missing.baseIndex, 1);
  assert.equal(missing.baseValue, null);
  assert.deepEqual(missing.values, [-30, null, -30]);
  assert.deepEqual(missing.kinds, ["none", null, "none"]);
  assert.deepEqual(missing.deltas, [null, null, null]);
  const geometry = sectionOverlayGeometry(missing, -120);
  assert.equal(geometry.baseLine, null);
  assert.deepEqual(geometry.stems, []);
  assert.deepEqual(geometry.points.map((p) => [p.index, p.kind]), [[0, "none"], [2, "none"]]);
});

test("a track above its Nyquist or hidden has no point and no delta, with no fill-in", () => {
  const wide = curve(grid(97, .5), (f) => -f);        // 48 kHz Nyquist
  const narrow = curve(grid(45, .5), (f) => -f / 2);  // 22 kHz Nyquist
  const section = computeBaseSection([wide, narrow, wide, null, curve(grid(97, .5), (f) => -f - 1)], 30, 0);
  assert.deepEqual(section.values, [-30, null, -30, null, -31]);
  assert.deepEqual(section.kinds, ["base", null, "flat", null, "down"]);
  assert.deepEqual(section.deltas, [null, null, 0, null, -1]);
  const geometry = sectionOverlayGeometry(section, -100);
  assert.deepEqual(geometry.points.map((p) => p.at), [[30, 1, -30], [30, 3, -30], [30, 5, -31]]);
  assert.deepEqual(geometry.stems.map((s) => [s.index, s.kind, s.from, s.to]), [
    [2, "flat", [30, 3, -30], [30, 3, -30]], [4, "down", [30, 5, -30], [30, 5, -31]]]);
  // Below both Nyquists every layer has a value.
  const low = computeBaseSection([wide, narrow], 10, 0);
  assert.deepEqual(low.values, [-10, -5]);
  assert.deepEqual(low.kinds, ["base", "up"]);
});

test("a single track is its own base; no tracks give an empty section", () => {
  const section = computeBaseSection([curve([0, 20], (f) => -f)], 4, 0);
  assert.deepEqual(section.values, [-4]);
  assert.deepEqual(section.kinds, ["base"]);
  const geometry = sectionOverlayGeometry(section, -90);
  assert.deepEqual(geometry.stems, []);
  assert.deepEqual(geometry.points, [{index: 0, kind: "base", at: [4, 1, -4]}]);
  assert.deepEqual(computeBaseSection([], 4, -1), {f: 4, values: [], baseIndex: -1, baseValue: null, deltas: [], kinds: []});
  assert.equal(sectionOverlayGeometry(null, -90), null);
});

test("selectBase: the curve under the pointer, sticky off the curves, cleared outside the plot", () => {
  const curves = [{}, {}, null, {}];
  // On a curve: that curve, whatever the mode or the previous base.
  assert.equal(selectBase({hitIndex: 1, previous: 3, inside: true, curves}), 1);
  assert.equal(selectBase({hitIndex: 1, previous: 3, inside: true, mode: "none", curves}), 1);
  // Off the curves: sticky keeps the previous base, none drops it.
  assert.equal(selectBase({hitIndex: -1, previous: 3, inside: true, curves}), 3);
  assert.equal(selectBase({hitIndex: -1, previous: 3, inside: true, mode: "sticky", curves}), 3);
  assert.equal(selectBase({hitIndex: -1, previous: 3, inside: true, mode: "none", curves}), -1);
  assert.equal(selectBase({hitIndex: -1, previous: -1, inside: true, curves}), -1);
  // Leaving the plot clears it in both modes, even on a stale hit.
  assert.equal(selectBase({hitIndex: 1, previous: 3, inside: false, curves}), -1);
  assert.equal(selectBase({hitIndex: -1, previous: 3, inside: false, mode: "none", curves}), -1);
  // A hidden or vanished curve is never a base.
  assert.equal(selectBase({hitIndex: -1, previous: 2, inside: true, curves}), -1);
  assert.equal(selectBase({hitIndex: 2, previous: 0, inside: true, curves}), 0);
  assert.equal(selectBase({hitIndex: -1, previous: 9, inside: true, curves}), -1);
  assert.equal(selectBase({hitIndex: -1, previous: 1, inside: true, curves: []}), -1);
  assert.equal(selectBase(), -1);
});

test("eight tracks: deltas against the highlighted base, overlay plane, base line, stems and points", () => {
  const levels = [-20, -18, -18.2, -25, -25.4, -10, null, -12];
  const curves = levels.map((level) => level === null ? curve([0, 5], () => -1) : curve([0, 22.05], () => level));
  const section = computeBaseSection(curves, 12, 1); // base: layer 2 at -18 dB
  assert.equal(section.values.length, 8);
  assert.equal(section.values[6], null); // 5 kHz Nyquist < 12 kHz
  assert.deepEqual(section.kinds, ["down", "base", "flat", "down", "down", "up", null, "up"]);
  assert.deepEqual(section.deltas, [-2, null, -.2, -7, -7.4, 8, null, 6]);
  const geometry = sectionOverlayGeometry(section, -120);
  assert.deepEqual(geometry.plane, [[12, .5, -120], [12, 8.5, -120], [12, 8.5, 0], [12, .5, 0]]);
  assert.deepEqual(geometry.baseLine, [[12, .5, -18], [12, 8.5, -18]]);
  assert.deepEqual(geometry.stems.map((s) => [s.index, s.kind]), [[0, "down"], [2, "flat"], [3, "down"], [4, "down"], [5, "up"], [7, "up"]]);
  for (const stem of geometry.stems) {
    assert.deepEqual(stem.from, [12, stem.index + 1, -18]);
    assert.deepEqual(stem.to, [12, stem.index + 1, levels[stem.index]]);
  }
  assert.deepEqual(geometry.points.map((p) => p.at[1]), [1, 2, 3, 4, 5, 6, 8]);
  assert.equal(geometry.points.find((p) => p.kind === "base").index, 1);
  // Moving the base re-colors everything against the new reference.
  assert.deepEqual(computeBaseSection(curves, 12, 5).kinds, ["down", "down", "down", "down", "down", "base", null, "down"]);
});

// Orthographic test camera: column-major matrices like Plotly's cameraParams.
const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function rotationX(angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1];
}
function rotationZ(angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

test("makeProjector folds model/view/projection and the data scale; rejects missing internals", () => {
  const projector = makeProjector({model: identity, view: identity, projection: identity}, [.1, .5, .01], 200, 100);
  assert.deepEqual(projector.toScreen(0, 0, 0), [100, 50]);
  assert.deepEqual(projector.toScreen(10, 0, 0), [200, 50]);   // x * 0.1 = 1 NDC → right edge
  assert.deepEqual(projector.toScreen(0, 2, 0), [100, 0]);     // y * 0.5 = 1 NDC → top edge
  assert.deepEqual(multiplyMatrices(rotationZ(.3), identity), rotationZ(.3));
  assert.equal(makeProjector(undefined, [1, 1, 1], 10, 10), null);
  assert.equal(makeProjector({model: identity, view: identity}, [1, 1, 1], 10, 10), null);
  assert.equal(makeProjector({model: identity, view: identity, projection: identity}, undefined, 10, 10), null);
  assert.equal(makeProjector({model: identity, view: identity, projection: identity}, [1, 1, 1], 0, 10), null);
});

test("screenToFrequency inverts the projection on the middle layer plane in any view", () => {
  const options = {midLayer: 4.5, floor: -120, xSpan: 48, zSpan: 120, ySpan: 8};
  for (const [tilt, turn] of [[-1.1, .5], [-.7, -.4], [-1.4, 1.2], [-.3, .9]]) {
    const view = multiplyMatrices(rotationX(tilt), rotationZ(turn));
    const projector = makeProjector({model: identity, view, projection: identity}, [1 / 48, 1 / 8, 1 / 120], 900, 460);
    for (const f of [0, 6, 17.5, 30, 47]) for (const z of [-100, -60, -5]) {
      const [px, py] = projector.toScreen(f, 4.5, z);
      near(screenToFrequency(projector, px, py, options), f, 1e-6);
    }
  }
});

test("screenToFrequency falls back to the floor plane when the middle plane is edge-on", () => {
  // Looking straight down (top view): the vertical plane collapses to a line.
  const projector = makeProjector({model: identity, view: identity, projection: identity}, [1 / 48, 1 / 8, 1 / 120], 900, 460);
  const [px, py] = projector.toScreen(20, 2, -120);
  near(screenToFrequency(projector, px, py, {midLayer: 4.5, floor: -120, xSpan: 48, zSpan: 120, ySpan: 8}), 20, 1e-6);
});

test("nearestCurve picks the closest projected layer only within the pixel threshold", () => {
  const view = multiplyMatrices(rotationX(-1.1), rotationZ(.5));
  const projector = makeProjector({model: identity, view, projection: identity}, [1 / 24, 1 / 4, 1 / 120], 800, 400);
  const frequencies = grid(49, .5);
  const curves = [curve(frequencies, (f) => -10 - f), curve(frequencies, (f) => -40 - f), null, curve(grid(23, .5), (f) => -20)];
  const onSecond = projector.toScreen(8.25, 2, -48.25);
  const hit = nearestCurve(projector, curves, onSecond[0], onSecond[1], 8);
  assert.equal(hit.index, 1);
  assert.ok(hit.distance < 1e-6);
  assert.equal(nearestCurve(projector, curves, onSecond[0] + 3, onSecond[1] + 3, 8).index, 1);
  // A hidden layer (null) is never picked; far from every curve returns null.
  const hiddenSpot = projector.toScreen(5, 3, -20);
  assert.notEqual(nearestCurve(projector, curves, hiddenSpot[0], hiddenSpot[1], 1)?.index, 2);
  assert.equal(nearestCurve(projector, curves, -500, -500, 8), null);
  // The fourth curve stops at 11 kHz: no pick beyond its last point.
  const beyond = projector.toScreen(20, 4, -20);
  assert.equal(nearestCurve(projector, [null, null, null, curves[3]], beyond[0], beyond[1], 8), null);
  // Points beyond the drawn frequency range are not pickable either.
  const high = projector.toScreen(20, 1, -30);
  assert.equal(nearestCurve(projector, [curves[0]], high[0], high[1], 8).index, 0);
  assert.equal(nearestCurve(projector, [curves[0]], high[0], high[1], 8, 16), null);
});

// Default-like orthographic view with 6 layers, as in the review report.
function sixLayerScene() {
  const view = multiplyMatrices(rotationX(-1.1), rotationZ(.5));
  const projector = makeProjector({model: identity, view, projection: identity}, [1 / 48, 1 / 6, 1 / 120], 900, 460);
  const frequencies = grid(97, .5); // 0..48 kHz
  const curves = Array.from({length: 6}, (_, i) => curve(frequencies, (f) => -5 - 15 * i - f / 2));
  return {projector, curves, options: {floor: -120, xMax: 48, hitPx: 8}};
}

test("frequencyOnLayer solves on the given layer plane, front and back, in any view", () => {
  for (const [tilt, turn] of [[-1.1, .5], [-.7, -.4], [-1.3, 1.1]]) {
    const view = multiplyMatrices(rotationX(tilt), rotationZ(turn));
    const projector = makeProjector({model: identity, view, projection: identity}, [1 / 48, 1 / 6, 1 / 120], 900, 460);
    for (const layer of [1, 3.5, 6]) for (const f of [0, 10, 15.9, 18, 47]) {
      const [px, py] = projector.toScreen(f, layer, -55);
      near(frequencyOnLayer(projector, px, py, layer, {floor: -120, xSpan: 48, zSpan: 120}), f, 1e-6);
    }
  }
  // Edge-on plane (top view): no answer instead of a wild value.
  const top = makeProjector({model: identity, view: identity, projection: identity}, [1 / 48, 1 / 6, 1 / 120], 900, 460);
  assert.equal(frequencyOnLayer(top, 450, 230, 3, {floor: -120, xSpan: 48, zSpan: 120}), null);
});

test("pointerFrequency: a pointer on layer 1, 4 or 6 gives the frequency of the pointed point", () => {
  const {projector, curves, options} = sixLayerScene();
  for (const [layer, f] of [[1, 10], [4, 15.9], [6, 18], [6, .2], [1, 47.5]]) {
    const value = valueAt(curves[layer - 1].frequencies, curves[layer - 1].values, f);
    const [px, py] = projector.toScreen(f, layer, value);
    const result = pointerFrequency(projector, curves, px, py, options);
    assert.equal(result.hit.index, layer - 1);
    near(result.f, f, 1e-6);
    near(result.hit.frequency, f, 1e-6);
    // The middle-plane answer would be elsewhere for front and back layers.
    assert.ok(Math.abs(screenToFrequency(projector, px, py, {midLayer: 3.5, floor: -120, xSpan: 48, zSpan: 120, ySpan: 6}) - f) > .5);
  }
  // A few pixels off the curve: still that layer, f from that layer's plane under the pointer.
  const [px, py] = projector.toScreen(12, 4, -56);
  const off = pointerFrequency(projector, curves, px, py - 3, options);
  assert.equal(off.hit.index, 3);
  near(off.f, frequencyOnLayer(projector, px, py - 3, 4, {floor: -120, xSpan: 48, zSpan: 120}), 1e-9);
  assert.ok(Math.abs(off.f - 12) < .5);
});

test("pointerFrequency uses the middle plane off the curves and clamps to [0, xMax]", () => {
  const {projector, curves, options} = sixLayerScene();
  const [mx, my] = projector.toScreen(20, 3.5, -115);
  const middle = pointerFrequency(projector, curves, mx, my, options);
  assert.equal(middle.hit, null);
  near(middle.f, 20, 1e-6);
  // Beyond either end of the frequency axis the section stays at the nearest end instead of freezing.
  const [lx, ly] = projector.toScreen(-15, 3.5, -115);
  const low = pointerFrequency(projector, curves, lx, ly, options);
  assert.equal(low.hit, null);
  assert.equal(low.f, 0);
  const [hx, hy] = projector.toScreen(70, 3.5, -115);
  assert.equal(pointerFrequency(projector, curves, hx, hy, options).f, 48);
  // Far outside the scene in screen space: still a clamped value.
  for (const [x, y] of [[0, 0], [899, 459], [0, 459], [899, 0]]) {
    const f = pointerFrequency(projector, curves, x, y, options).f;
    assert.ok(f >= 0 && f <= 48, String(f));
  }
});

// Filtered vector as Plotly's gl3d camera stores it: one time per keyframe, `dimension` values each.
const vector = (times, dimension = 2) => ({dimension, _time: [...times],
  _state: times.flatMap((t) => Array.from({length: dimension}, (_, k) => t * 10 + k)),
  _velocity: times.flatMap((t) => Array.from({length: dimension}, (_, k) => -(t * 10 + k)))});

test("trimFutureKeyframes drops only keyframes later than now, with their state and velocity", () => {
  const v = vector([100, 200, 300, 800, 900]);
  assert.equal(trimFutureKeyframes(v, 350), 2);
  assert.deepEqual(v._time, [100, 200, 300]);
  assert.deepEqual(v._state, [1000, 1001, 2000, 2001, 3000, 3001]);
  assert.deepEqual(v._velocity, [-1000, -1001, -2000, -2001, -3000, -3001]);
  // A keyframe exactly at now is not in the future.
  const exact = vector([100, 350], 3);
  assert.equal(trimFutureKeyframes(exact, 350), 0);
  assert.deepEqual(exact._time, [100, 350]);
  assert.equal(exact._state.length, 6);
  // Nothing in the future: unchanged.
  const past = vector([1, 2, 3]);
  assert.equal(trimFutureKeyframes(past, 10), 0);
  assert.deepEqual(past, vector([1, 2, 3]));
});

test("trimFutureKeyframes keeps at least one keyframe", () => {
  const v = vector([500, 1000]);
  assert.equal(trimFutureKeyframes(v, 0), 1);
  assert.deepEqual(v._time, [500]);
  assert.deepEqual(v._state, [5000, 5001]);
  const single = vector([500]);
  assert.equal(trimFutureKeyframes(single, 0), 0);
  assert.deepEqual(single._time, [500]);
});

test("trimFutureKeyframes leaves anything that is not a consistent filtered vector untouched", () => {
  for (const value of [null, undefined, 0, "x", {}, {_time: [1, 900]}, {dimension: 2, _time: [1, 900], _state: [0, 0, 0, 0]}]) {
    const before = JSON.stringify(value);
    assert.equal(trimFutureKeyframes(value, 10), 0);
    assert.equal(JSON.stringify(value), before);
  }
  const badDimension = {...vector([1, 900]), dimension: 0};
  assert.equal(trimFutureKeyframes(badDimension, 10), 0);
  assert.deepEqual(badDimension._time, [1, 900]);
  // State length that does not match time × dimension: do not guess.
  const mismatched = vector([1, 900]);
  mismatched._state.pop();
  assert.equal(trimFutureKeyframes(mismatched, 10), 0);
  assert.deepEqual(mismatched._time, [1, 900]);
  const v = vector([1, 900]);
  assert.equal(trimFutureKeyframes(v, NaN), 0);
  assert.deepEqual(v._time, [1, 900]);
});

test("trimFutureCameraKeyframes trims every camera component and skips foreign entries", () => {
  // Plotly's turntable mode setter queues lookAt at now and now + 500 ms.
  const now = 1000;
  const active = {center: vector([0, now, now + 500], 3), up: vector([0, now, now + 500], 3),
    rotation: vector([0, now + 500], 4), distance: vector([0], 1), note: "not a vector", empty: null};
  assert.equal(trimFutureCameraKeyframes(active, now + 1), 3);
  assert.deepEqual(active.center._time, [0, now]);
  assert.deepEqual(active.up._time, [0, now]);
  assert.deepEqual(active.rotation._time, [0]);
  assert.equal(active.rotation._state.length, 4);
  assert.deepEqual(active.distance._time, [0]);
  assert.equal(active.note, "not a vector");
  for (const missing of [null, undefined, 42, "camera"]) assert.equal(trimFutureCameraKeyframes(missing, now), 0);
});

test("formatSectionFrequency formats kHz to two decimal places and rejects non-finite values", () => {
  assert.equal(formatSectionFrequency(16.05), "16.05 kHz");
  assert.equal(formatSectionFrequency(16.054), "16.05 kHz");
  assert.equal(formatSectionFrequency(16.055), "16.06 kHz");
  assert.equal(formatSectionFrequency(0), "0.00 kHz");
  assert.equal(formatSectionFrequency(-0), "0.00 kHz");
  assert.equal(formatSectionFrequency(-0.001), "0.00 kHz");
  assert.equal(formatSectionFrequency(48), "48.00 kHz");
  assert.equal(formatSectionFrequency(192), "192.00 kHz");
  for (const bad of [NaN, Infinity, -Infinity, null, undefined, "16.05"]) {
    assert.equal(formatSectionFrequency(bad), "");
  }
});

test("sectionFrequencyBadgeLayout picks the highest top corner, breaks ties rightward, and handles inverted views", () => {
  // Normal view: plane[2] is higher (smaller y) than plane[3]; bottom corners plane[0..1] are lower.
  const normal = [[300, 320], [420, 300], [420, 110], [300, 135]];
  const normalLayout = sectionFrequencyBadgeLayout(normal, "16.05 kHz", 900, 460);
  assert.ok(normalLayout);
  assert.deepEqual(normalLayout.anchor, [420, 110]);
  assert.equal(normalLayout.label, "16.05 kHz");
  assert.ok(normalLayout.width > 50 && normalLayout.height === 20);
  assert.ok(normalLayout.x > 420, "outward offset to the right when anchor is right of centroid");
  assert.ok(normalLayout.y + normalLayout.height < 110, "placed slightly above the top corner");
  near(normalLayout.textX, normalLayout.x + normalLayout.width / 2, 0.2);
  near(normalLayout.textY, normalLayout.y + normalLayout.height / 2, 0.2);

  // Normal view where left top corner (plane[3]) is higher than plane[2].
  const leftHigher = [[300, 300], [420, 320], [420, 140], [300, 100]];
  const leftLayout = sectionFrequencyBadgeLayout(leftHigher, "12.50 kHz", 900, 460);
  assert.deepEqual(leftLayout.anchor, [300, 100]);
  assert.ok(leftLayout.x + leftLayout.width < 300, "outward offset to the left when anchor is left of centroid");

  // Symmetric top corners (same y within 0.5 px): pick the corner with larger x.
  const symmetric = [[260, 310], [460, 310], [460, 120.2], [260, 120]];
  const symLayout = sectionFrequencyBadgeLayout(symmetric, "8.00 kHz", 900, 460);
  assert.deepEqual(symLayout.anchor, [460, 120.2]);

  // Inverted view (camera upside down): bottom corner plane[0] has smaller y than top edge.
  const inverted = [[220, 75], [340, 95], [340, 310], [220, 290]];
  const invLayout = sectionFrequencyBadgeLayout(inverted, "20.00 kHz", 900, 460);
  assert.deepEqual(invLayout.anchor, [220, 75]);

  // Inverted symmetric bottom corners: pick larger x among bottom corners.
  const invertedSym = [[220, 75], [340, 75.3], [340, 300], [220, 300]];
  const invSymLayout = sectionFrequencyBadgeLayout(invertedSym, "20.00 kHz", 900, 460);
  assert.deepEqual(invSymLayout.anchor, [340, 75.3]);

  // Flat/top-down projection where top and bottom coincide: top edge stays preferred.
  const topDown = [[200, 150], [360, 150], [360, 150], [200, 150]];
  const flatLayout = sectionFrequencyBadgeLayout(topDown, "4.25 kHz", 900, 460);
  assert.deepEqual(flatLayout.anchor, [360, 150]);
});

test("sectionFrequencyBadgeLayout clamps strictly inside the SVG viewport and rejects bad inputs", () => {
  // Near top-right edge: must stay within [6, width - 6] and [6, height - 6].
  const topRight = [[820, 200], [895, 180], [895, 8], [820, 28]];
  const clampedTR = sectionFrequencyBadgeLayout(topRight, "192.00 kHz", 900, 460);
  assert.ok(clampedTR.x >= 6 && clampedTR.x + clampedTR.width <= 900 - 6);
  assert.ok(clampedTR.y >= 6 && clampedTR.y + clampedTR.height <= 460 - 6);

  // Near top-left edge (off-screen negative coordinates).
  const topLeft = [[-10, 160], [60, 180], [60, 10], [-10, -20]];
  const clampedTL = sectionFrequencyBadgeLayout(topLeft, "0.00 kHz", 900, 460);
  assert.equal(clampedTL.x, 6);
  assert.equal(clampedTL.y, 6);

  // Below bottom edge.
  const bottom = [[400, 520], [500, 520], [500, 490], [400, 490]];
  const clampedBottom = sectionFrequencyBadgeLayout(bottom, "10.00 kHz", 900, 460);
  assert.ok(clampedBottom.y + clampedBottom.height <= 460 - 6);

  // Tiny viewport narrower than badge: stays finite and non-negative.
  const tiny = sectionFrequencyBadgeLayout([[20, 20], [30, 20], [30, 10], [20, 10]], "16.05 kHz", 40, 16);
  assert.equal(tiny.x, 0);
  assert.equal(tiny.y, 0);

  // Invalid inputs return null.
  assert.equal(sectionFrequencyBadgeLayout(null, "16.05 kHz", 900, 460), null);
  assert.equal(sectionFrequencyBadgeLayout([[0, 0], [1, 1]], "16.05 kHz", 900, 460), null);
  assert.equal(sectionFrequencyBadgeLayout([[0, 0], [1, 1], [NaN, 0], [0, 1]], "16.05 kHz", 900, 460), null);
  assert.equal(sectionFrequencyBadgeLayout([[0, 0], [1, 1], [1, 0], [0, 1]], "", 900, 460), null);
  assert.equal(sectionFrequencyBadgeLayout([[0, 0], [1, 1], [1, 0], [0, 1]], "16.05 kHz", 0, 460), null);
  assert.equal(sectionFrequencyBadgeLayout([[0, 0], [1, 1], [1, 0], [0, 1]], "16.05 kHz", 900, -10), null);
});

test("cloneSceneCamera and cloneAspectRatio deep-copy valid values and reject invalid inputs", () => {
  const cam = {eye: {x: -1.2, y: -1.8, z: 0.9}, center: {x: 0.1, y: -0.2, z: 0.3}, up: {x: 0, y: 0, z: 1}, projection: {type: "orthographic"}};
  const cloned = cloneSceneCamera(cam);
  assert.deepEqual(cloned, cam);
  cam.eye.x = 99;
  cam.center.y = 99;
  cam.projection.type = "perspective";
  assert.equal(cloned.eye.x, -1.2);
  assert.equal(cloned.center.y, -0.2);
  assert.equal(cloned.projection.type, "orthographic");

  // Optional center/up/projection omitted or unknown projection ignored.
  assert.deepEqual(cloneSceneCamera({eye: {x: 1, y: 2, z: 3}, projection: {type: "custom"}}), {eye: {x: 1, y: 2, z: 3}});
  for (const bad of [null, undefined, {}, {eye: null}, {eye: {x: NaN, y: 0, z: 1}}, {eye: {x: 1, y: Infinity, z: 0}}]) {
    assert.equal(cloneSceneCamera(bad), null);
  }

  const aspect = {x: 2.8, y: 1.7, z: 1.3};
  const clonedAspect = cloneAspectRatio(aspect);
  assert.deepEqual(clonedAspect, aspect);
  aspect.x = 100;
  assert.equal(clonedAspect.x, 2.8);
  for (const bad of [null, undefined, {}, {x: 0, y: 1, z: 1}, {x: -1, y: 1, z: 1}, {x: 1, y: NaN, z: 1}, {x: 1, y: 1, z: Infinity}]) {
    assert.equal(cloneAspectRatio(bad), null);
  }
});

test("captureSceneView reads live gl3d camera + orthographic aspectratio and falls back safely", () => {
  const turntableScene = {
    camera: {mode: "turntable"},
    getCamera: () => ({eye: {x: -0.7, y: -1.6, z: -2.2}, center: {x: 0.2, y: 0.1, z: -0.1}, up: {x: -0.25, y: 0.31, z: 0.91}, projection: {type: "orthographic"}}),
    glplot: {getAspectratio: () => ({x: 2.9, y: 1.77, z: 1.37})}
  };
  const captured = captureSceneView(turntableScene);
  assert.deepEqual(captured, {
    camera: {eye: {x: -0.7, y: -1.6, z: -2.2}, center: {x: 0.2, y: 0.1, z: -0.1}, up: {x: 0, y: 0, z: 1}, projection: {type: "orthographic"}},
    aspectratio: {x: 2.9, y: 1.77, z: 1.37}
  });

  // Orbit mode keeps the exact rolled up vector verbatim.
  const orbitScene = {
    camera: {mode: "orbit"},
    getCamera: () => ({eye: {x: 1, y: 2, z: 3}, center: {x: 0, y: 0, z: 0}, up: {x: 0.6, y: 0.8, z: 0}, projection: {type: "orthographic"}}),
    glplot: {getAspectratio: () => ({x: 2.1, y: 1.2, z: 0.9})}
  };
  assert.deepEqual(captureSceneView(orbitScene).camera.up, {x: 0.6, y: 0.8, z: 0});

  // Throwing/missing live internals fall back to layout scene values.
  const brokenScene = {
    getCamera: () => { throw new Error("context lost"); },
    glplot: {getAspectratio: () => { throw new Error("context lost"); }}
  };
  const fallback = {
    camera: {eye: {x: 1.1, y: -2.2, z: 1.3}, projection: {type: "orthographic"}},
    aspectratio: {x: 2.4, y: 1.4, z: 1.1}
  };
  assert.deepEqual(captureSceneView(brokenScene, fallback), fallback);
  assert.equal(captureSceneView(null, null), null);
});

test("resolveSceneView preserves live/saved 3D view within the same revision and resets on revision change", () => {
  const defaultCamera = {eye: {x: 1.65, y: -2.0, z: 1.15}, projection: {type: "orthographic"}};
  const defaultAspectRatio = {x: 1.8, y: 1.1, z: 0.85};
  const liveView = {
    camera: {eye: {x: 2.1, y: -1.3, z: 0.2}, center: {x: -0.1, y: 0.4, z: 0.05}, up: {x: 0, y: 0, z: 1}, projection: {type: "orthographic"}},
    aspectratio: {x: 3.2, y: 1.95, z: 1.5}
  };
  const savedView = {
    camera: {eye: {x: -1.0, y: -1.9, z: -1.8}, center: {x: 0, y: 0, z: 0}, up: {x: 0, y: 0, z: 1}, projection: {type: "orthographic"}},
    aspectratio: {x: 2.6, y: 1.6, z: 1.25}
  };

  // Same revision with active plot: liveView wins over savedEntry and defaults.
  const fromLive = resolveSceneView({
    revision: "3d-1", plotRevision: "3d-1",
    savedEntry: {revision: "3d-1", view: savedView},
    liveView, defaultCamera, defaultAspectRatio
  });
  assert.deepEqual(fromLive, liveView);
  assert.notEqual(fromLive.camera, liveView.camera);
  assert.notEqual(fromLive.aspectratio, liveView.aspectratio);

  // Same revision after hide-all purged the plot (plotRevision is null): savedEntry restores camera + zoom.
  const fromSaved = resolveSceneView({
    revision: "3d-1", plotRevision: null,
    savedEntry: {revision: "3d-1", view: savedView},
    liveView: null, defaultCamera, defaultAspectRatio
  });
  assert.deepEqual(fromSaved, savedView);

  // Partial live view fills missing aspectratio from savedEntry.
  const merged = resolveSceneView({
    revision: "3d-1", plotRevision: "3d-1",
    savedEntry: {revision: "3d-1", view: savedView},
    liveView: {camera: liveView.camera, aspectratio: null},
    defaultCamera, defaultAspectRatio
  });
  assert.deepEqual(merged, {camera: liveView.camera, aspectratio: savedView.aspectratio});

  // New cameraRevision (reset-camera / layer-gap / compare / mode switch): drops both live and saved views.
  const reset = resolveSceneView({
    revision: "3d-2", plotRevision: "3d-1",
    savedEntry: {revision: "3d-1", view: savedView},
    liveView, defaultCamera, defaultAspectRatio
  });
  assert.deepEqual(reset, {camera: defaultCamera, aspectratio: defaultAspectRatio});
});

test("applySceneViewToLayout writes cloned camera and manual aspectratio into gd.layout.scene", () => {
  const sceneLayout = {
    camera: {eye: {x: 1.65, y: -2, z: 1.15}, projection: {type: "orthographic"}},
    aspectmode: "auto",
    aspectratio: {x: 1.8, y: 1.1, z: 0.85}
  };
  const view = {
    camera: {eye: {x: 0.5, y: -2.5, z: 0.8}, center: {x: 0.1, y: 0.2, z: 0.3}, up: {x: 0, y: 0, z: 1}, projection: {type: "orthographic"}},
    aspectratio: {x: 3.0, y: 1.8, z: 1.4}
  };
  assert.equal(applySceneViewToLayout(sceneLayout, view), true);
  assert.deepEqual(sceneLayout.camera, view.camera);
  assert.deepEqual(sceneLayout.aspectratio, view.aspectratio);
  assert.equal(sceneLayout.aspectmode, "manual");
  // Cloned so mutating source view does not mutate layout.
  view.camera.eye.x = -99;
  view.aspectratio.x = 99;
  assert.equal(sceneLayout.camera.eye.x, 0.5);
  assert.equal(sceneLayout.aspectratio.x, 3.0);

  // Invalid inputs leave target untouched and return false.
  assert.equal(applySceneViewToLayout(null, view), false);
  assert.equal(applySceneViewToLayout(sceneLayout, null), false);
  assert.equal(applySceneViewToLayout(sceneLayout, {camera: null, aspectratio: null}), false);
});
