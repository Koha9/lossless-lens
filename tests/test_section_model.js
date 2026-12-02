"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {SECTION_THRESHOLD_DB, frequencyOnLayer, pointerFrequency, valueAt, classifyDelta, computeSection, sectionTraceData, makeProjector, multiplyMatrices, screenToFrequency, nearestCurve, trimFutureKeyframes, trimFutureCameraKeyframes} = require("../web/section-model.js");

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

test("computeSection compares layer i with layer i-1, rounding so the readout matches the color", () => {
  const flat = (value) => curve([0, 10], () => value);
  const section = computeSection([flat(-10), flat(-9.5), flat(-9.51), flat(-10.01), flat(-10.5), flat(-10.5)], 5);
  assert.deepEqual(section.values, [-10, -9.5, -9.51, -10.01, -10.5, -10.5]);
  assert.deepEqual(section.segments.map((s) => [s.from, s.to, s.delta, s.kind]), [
    [0, 1, .5, "up"], [1, 2, -.01, "flat"], [2, 3, -.5, "down"], [3, 4, -.49, "flat"], [4, 5, 0, "flat"]]);
  // Floating-point noise around the boundary is rounded to 0.01 dB first.
  const noisy = computeSection([flat(-0.1), flat(0.4)], 5);
  assert.equal(noisy.segments[0].delta, .5);
  assert.equal(noisy.segments[0].kind, "up");
  assert.ok(Object.is(computeSection([flat(-1), flat(-1.001)], 5).segments[0].delta, 0));
});

test("computeSection breaks the polyline where a track has no value, with no fill-in", () => {
  const wide = curve(grid(97, .5), (f) => -f);        // 48 kHz Nyquist
  const narrow = curve(grid(45, .5), (f) => -f / 2);  // 22 kHz Nyquist
  const section = computeSection([wide, narrow, wide, null, wide], 30);
  assert.deepEqual(section.values, [-30, null, -30, null, -30]);
  assert.deepEqual(section.segments, [null, null, null, null]);
  const data = sectionTraceData(section);
  for (const kind of ["up", "down", "flat"]) assert.deepEqual(data[kind], {x: [], y: [], z: []});
  assert.deepEqual(data.points, {x: [30, 30, 30], y: [1, 3, 5], z: [-30, -30, -30]});
  // Below both Nyquists every layer is connected.
  const low = computeSection([wide, narrow], 10);
  assert.deepEqual(low.values, [-10, -5]);
  assert.equal(low.segments[0].kind, "up");
});

test("a single track has a value but no segments", () => {
  const section = computeSection([curve([0, 20], (f) => -f)], 4);
  assert.deepEqual(section.values, [-4]);
  assert.deepEqual(section.segments, []);
  const data = sectionTraceData(section);
  assert.deepEqual(data.up.x, []);
  assert.deepEqual(data.points, {x: [4], y: [1], z: [-4]});
  assert.deepEqual(computeSection([], 4), {f: 4, values: [], segments: []});
});

test("eight tracks: one solid-colored segment per adjacent pair, grouped by kind", () => {
  const levels = [-20, -18, -18.2, -25, -25.4, -10, null, -12];
  const curves = levels.map((level) => level === null ? curve([0, 5], () => -1) : curve([0, 22.05], () => level));
  const section = computeSection(curves, 12);
  assert.equal(section.values.length, 8);
  assert.equal(section.values[6], null); // 5 kHz Nyquist < 12 kHz
  assert.deepEqual(section.segments.map((s) => s && s.kind), ["up", "flat", "down", "flat", "up", null, null]);
  assert.deepEqual(section.segments.map((s) => s && s.delta), [2, -.2, -6.8, -.4, 15.4, null, null]);
  const data = sectionTraceData(section);
  assert.deepEqual(data.up, {x: [12, 12, null, 12, 12, null], y: [1, 2, null, 5, 6, null], z: [-20, -18, null, -25.4, -10, null]});
  assert.deepEqual(data.down, {x: [12, 12, null], y: [3, 4, null], z: [-18.2, -25, null]});
  assert.deepEqual(data.flat.y, [2, 3, null, 4, 5, null]);
  assert.deepEqual(data.points.y, [1, 2, 3, 4, 5, 6, 8]);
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
