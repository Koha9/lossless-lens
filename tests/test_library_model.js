"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {selectionSummary, toggleSelection, shiftRangeIds, applyTrackClick, clearSelection, invertSelection, meetsSuspiciousThreshold, resultLabel, summarizeResults} = require("../web/library-model.js");
const {readFileSync} = require("node:fs");
const vm = require("node:vm");

test("clear selection preserves the shared Set and safely repeats on an empty library", () => {
  const selected = new Set(["album/one", "album/disc/two"]);
  const alias = selected;
  assert.equal(clearSelection(selected), undefined);
  assert.strictEqual(selected, alias);
  assert.equal(alias.size, 0);
  clearSelection(selected);
  assert.equal(alias.size, 0);
  assert.deepEqual(selectionSummary([], selected), {count: 0, checked: false, indeterminate: false});
  toggleSelection(["new-scan"], alias, true);
  assert.equal(selected.has("new-scan"), true);
  clearSelection(alias);
  assert.equal(selected.size, 0);
});

test("invert selection complements the scanned scope and restores membership on a second inversion", () => {
  const ids = Object.freeze(["a", "b", "c"]);
  for (const initial of [[], ["a", "b", "c"], ["b"]]) {
    const selected = new Set([...initial, "outside"]);
    const alias = selected;
    assert.equal(invertSelection(ids, selected), undefined);
    assert.strictEqual(selected, alias);
    assert.deepEqual(new Set(selected), new Set([...ids.filter((id) => !initial.includes(id)), "outside"]));
    invertSelection(ids, selected);
    assert.deepEqual(selected, new Set([...initial, "outside"]));
  }
  const selected = new Set(["outside"]);
  invertSelection([], selected);
  assert.deepEqual(selected, new Set(["outside"]));
  assert.deepEqual(ids, ["a", "b", "c"]);
});

test("whole-library operations include search-hidden tracks and keep nested folder summaries consistent", () => {
  const tracks = ["album/root.flac", "album/disc/one.flac", "album/disc/bonus/two.flac", "other/three.flac"];
  const album = tracks.slice(0, 3);
  const disc = album.slice(1);
  const bonus = disc.slice(1);
  const visible = tracks.filter((id) => id.endsWith("root.flac"));
  const selected = new Set();
  const none = {count: 0, checked: false, indeterminate: false};
  const all = (count) => ({count, checked: true, indeterminate: false});
  const partial = (count) => ({count, checked: false, indeterminate: true});
  const summaries = () => [tracks, album, disc, bonus, visible].map((ids) => selectionSummary(ids, selected));
  assert.deepEqual(summaries(), [none, none, none, none, none]);
  toggleSelection(tracks, selected, true);
  assert.deepEqual(summaries(), [all(4), all(3), all(2), all(1), all(1)]);
  toggleSelection([disc[0]], selected, false);
  assert.deepEqual(summaries(), [partial(3), partial(2), partial(1), all(1), all(1)]);
  invertSelection(tracks, selected);
  assert.deepEqual(selected, new Set([disc[0]]));
  assert.deepEqual(summaries(), [partial(1), partial(1), partial(1), none, none]);
  invertSelection(tracks, selected);
  assert.deepEqual(summaries(), [partial(3), partial(2), partial(1), all(1), all(1)]);
  clearSelection(selected);
  assert.deepEqual(summaries(), [none, none, none, none, none]);
  invertSelection(tracks, selected);
  assert.deepEqual(summaries(), [all(4), all(3), all(2), all(1), all(1)]);
  toggleSelection(album, selected, false);
  assert.deepEqual(selected, new Set([tracks[3]]));
  assert.deepEqual(summaries(), [partial(1), none, none, none, none]);
});

test("classic browser script exposes the same pure API without DOM or Node globals", () => {
  const context = vm.createContext({});
  vm.runInContext(readFileSync(require.resolve("../web/library-model.js"), "utf8"), context);
  for (const name of ["clearSelection", "invertSelection", "selectionSummary", "toggleSelection", "shiftRangeIds", "applyTrackClick",
    "meetsSuspiciousThreshold", "resultLabel", "summarizeResults"]) {
    assert.equal(typeof context[name], "function", name);
  }
  const selected = new Set(["a"]);
  context.invertSelection(["a", "b"], selected);
  assert.deepEqual(selected, new Set(["b"]));
  const summary = context.selectionSummary(["a", "b"], selected);
  assert.equal(summary.count, 1);
  assert.equal(summary.checked, false);
  assert.equal(summary.indeterminate, true);
  context.clearSelection(selected);
  assert.equal(selected.size, 0);
});

test("suspicious selection uses an inclusive adjustable score threshold and completed evidence", () => {
  assert.equal(meetsSuspiciousThreshold({status: "suspicious", score: 35}, 35), true);
  assert.equal(meetsSuspiciousThreshold({status: "suspicious", score: 75}, 80), false);
  assert.equal(meetsSuspiciousThreshold({status: "clear", score: 25}, 20), true);
  assert.equal(meetsSuspiciousThreshold({status: "clear", score: 0}, 0), true);
  for (const status of ["error", "queued", "running", "lossy", "inconclusive", "unanalysed"]) {
    assert.equal(meetsSuspiciousThreshold({status, score: 95}, 35), false);
    assert.equal(meetsSuspiciousThreshold({status, score: null}, 0), false);
  }
});
test("folder selection supports all descendants, mixed state and more than 8 files", () => {
  const ids = Array.from({length: 20}, (_, i) => String(i));
  const selected = new Set(["outside"]);
  toggleSelection(ids, selected, true);
  assert.deepEqual(selectionSummary(ids, selected), {count: 20, checked: true, indeterminate: false});
  toggleSelection(["1"], selected, false);
  assert.equal(selectionSummary(ids, selected).indeterminate, true);
  toggleSelection(ids, selected, false);
  assert.deepEqual([...selected], ["outside"]);
  assert.equal(selectionSummary([], selected).checked, false);
});
test("folder summary reports worst score without hiding unfinished or failed children", () => {
  const result = summarizeResults([{status: "clear", score: 0}, {status: "suspicious", score: 75},
    {status: "unanalysed", score: null}, {status: "error", score: null}]);
  assert.equal(result.score, 75);
  assert.equal(result.status, "suspicious");
  assert.match(result.label, /已分析 2\/4/);
  assert.match(result.label, /失败 1/);
  assert.match(result.label, /可疑 1/);
});
test("unknown, failed and unanalysed results do not become a zero score", () => {
  for (const status of ["inconclusive", "lossy", "error", "unanalysed", "queued", "running"]) {
    assert.equal(summarizeResults([{status, score: null}]).score, null);
    assert.doesNotMatch(resultLabel({status, score: null}), /0\/100/);
  }
  assert.match(resultLabel({status: "clear", score: 0}), /0\/100/);
});

// Visible rows as the tree view lists them: folder summaries interleaved with track rows.
const visibleRows = () => [
  {kind: "folder", id: "/A"}, {kind: "track", id: "a1"}, {kind: "track", id: "a2"},
  {kind: "folder", id: "/B"}, {kind: "folder", id: "/B/Disc 1"}, {kind: "track", id: "b1"},
  {kind: "track", id: "b2"}, {kind: "track", id: "c1"},
];

test("shift range checks every visible track from the anchor to the target", () => {
  const selected = new Set(["outside"]);
  let anchor = applyTrackClick(visibleRows(), selected, null, "a2", true, false);
  assert.equal(anchor, "a2");
  anchor = applyTrackClick(visibleRows(), selected, anchor, "b2", true, true);
  assert.equal(anchor, "a2", "shift+click keeps the anchor");
  assert.deepEqual(selected, new Set(["outside", "a2", "b1", "b2"]));
  assert.deepEqual(shiftRangeIds(visibleRows(), "a2", "b2"), ["a2", "b1", "b2"]);
});

test("shift range unchecks the whole range when the target is being unchecked", () => {
  const selected = new Set(["a1", "a2", "b1", "b2", "c1"]);
  let anchor = applyTrackClick(visibleRows(), selected, null, "a1", false, false);
  assert.deepEqual(selected, new Set(["a2", "b1", "b2", "c1"]));
  // Target b1 was checked, so its new state is unchecked and the range follows it.
  anchor = applyTrackClick(visibleRows(), selected, anchor, "b1", false, true);
  assert.equal(anchor, "a1");
  assert.deepEqual(selected, new Set(["b2", "c1"]));
});

test("reverse shift range with the anchor below the target covers the same span", () => {
  assert.deepEqual(shiftRangeIds(visibleRows(), "c1", "a2"), ["a2", "b1", "b2", "c1"]);
  const selected = new Set();
  const anchor = applyTrackClick(visibleRows(), selected, "c1", "a2", true, true);
  assert.equal(anchor, "c1");
  assert.deepEqual(selected, new Set(["a2", "b1", "b2", "c1"]));
  assert.deepEqual(shiftRangeIds(visibleRows(), "b1", "b1"), ["b1"]);
});

test("shift click falls back to a plain click when the anchor is not visible", () => {
  // Anchor hidden by search or a collapsed folder, never set, or removed by a rescan.
  const filtered = visibleRows().filter((row) => row.id !== "a1");
  for (const anchor of ["a1", null, undefined, "gone"]) {
    assert.equal(shiftRangeIds(filtered, anchor, "b2"), null);
    const selected = new Set(["a1"]);
    const next = applyTrackClick(filtered, selected, anchor, "b2", true, true);
    assert.equal(next, "b2", "the clicked track becomes the new anchor");
    assert.deepEqual(selected, new Set(["a1", "b2"]));
  }
  // Only visible tracks between the anchor and the target are affected.
  const selected = new Set();
  applyTrackClick(visibleRows().filter((row) => row.id !== "b1"), selected, "a2", "b2", true, true);
  assert.deepEqual(selected, new Set(["a2", "b2"]));
});

test("folder rows never join a shift range and cannot be an anchor or target", () => {
  const rows = visibleRows();
  assert.deepEqual(shiftRangeIds(rows, "a1", "c1"), ["a1", "a2", "b1", "b2", "c1"]);
  assert.equal(shiftRangeIds(rows, "/A", "b1"), null);
  assert.equal(shiftRangeIds(rows, "a1", "/B"), null);
  const selected = new Set();
  applyTrackClick(rows, selected, "a1", "c1", true, true);
  for (const folder of ["/A", "/B", "/B/Disc 1"]) assert.equal(selected.has(folder), false, folder);
});

test("plain and ctrl clicks toggle only the clicked track and move the anchor", () => {
  const selected = new Set(["a1"]);
  const anchor = applyTrackClick(visibleRows(), selected, "a1", "c1", true, false);
  assert.equal(anchor, "c1");
  assert.deepEqual(selected, new Set(["a1", "c1"]));
  const rows = Object.freeze(visibleRows());
  assert.equal(applyTrackClick(rows, selected, "c1", "a1", false, false), "a1");
  assert.deepEqual(selected, new Set(["c1"]));
});

// R-3 / U-3: chart and legend linking.
const {folderKeysFor, trackMatchesQuery, applyChartClick, highlightStyles} = require("../web/library-model.js");

test("folder keys list every ancestor folder of a track, outermost first", () => {
  assert.deepEqual(folderKeysFor("Album B/Disc 1/04 Track.flac"), ["/Album B", "/Album B/Disc 1"]);
  assert.deepEqual(folderKeysFor("Album A\\Sub\\01.flac"), ["/Album A", "/Album A/Sub"], "Windows separators");
  assert.deepEqual(folderKeysFor("root.flac"), [], "a track in the scanned root has no folder");
});

test("search matching ignores case and surrounding spaces", () => {
  const track = {relative_path: "Album B/Disc 1/04 Upscaled.flac"};
  assert.equal(trackMatchesQuery(track, "  disc 1 "), true);
  assert.equal(trackMatchesQuery(track, ""), true);
  assert.equal(trackMatchesQuery(track, "album a"), false);
});

test("plain chart clicks never change the selection; Ctrl, Cmd or Shift clicks toggle one track", () => {
  const selected = new Set(["a"]);
  assert.equal(applyChartClick(selected, "b"), false);
  assert.equal(applyChartClick(selected, "a", {ctrlKey: false, shiftKey: false}), false);
  assert.deepEqual(selected, new Set(["a"]), "plain click leaves state.selected unchanged");
  assert.equal(applyChartClick(selected, "b", {ctrlKey: true}), true);
  assert.deepEqual(selected, new Set(["a", "b"]));
  assert.equal(applyChartClick(selected, "a", {shiftKey: true}), true);
  assert.deepEqual(selected, new Set(["b"]));
  assert.equal(applyChartClick(selected, "b", {metaKey: true}), true);
  assert.deepEqual(selected, new Set());
});

test("highlight styles thicken one trace and fade the rest, or reset everything", () => {
  assert.deepEqual(highlightStyles(["a", "b", "c"], "b", 2), {widths: [2, 4.4, 2], opacities: [.22, 1, .22]});
  for (const none of [null, undefined, "gone"]) {
    assert.deepEqual(highlightStyles(["a", "b"], none, 3), {widths: [3, 3], opacities: [1, 1]});
  }
  assert.deepEqual(highlightStyles([], "a", 1), {widths: [], opacities: []});
});
