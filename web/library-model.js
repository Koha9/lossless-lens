"use strict";
// Shared pure selection/result rules; also exercised in Node without a browser.
function selectionSummary(ids, selected) {
  const count = ids.filter((id) => selected.has(id)).length;
  return {count, checked: ids.length > 0 && count === ids.length, indeterminate: count > 0 && count < ids.length};
}
function toggleSelection(ids, selected, checked) {
  for (const id of ids) { if (checked) selected.add(id); else selected.delete(id); }
}
function clearSelection(selected) {
  selected.clear();
}
function invertSelection(ids, selected) {
  for (const id of ids) { if (selected.has(id)) selected.delete(id); else selected.add(id); }
}
// Shift+click range over the visible rows (search and folder collapse applied), tracks only.
// rows: [{kind: "track" | "folder", id}] in display order. Returns null when the anchor or
// target is missing from the visible tracks, so the caller treats the click as a plain click.
function shiftRangeIds(rows, anchorId, targetId) {
  const ids = rows.filter((row) => row.kind === "track").map((row) => row.id);
  const from = anchorId == null ? -1 : ids.indexOf(anchorId);
  const to = ids.indexOf(targetId);
  if (from < 0 || to < 0) return null;
  return ids.slice(Math.min(from, to), Math.max(from, to) + 1);
}
// Applies a track click to `selected` and returns the new anchor. A plain (or Ctrl) click sets
// only the target to `checked` and makes it the anchor; Shift+click sets the whole visible range
// to `checked` and keeps the anchor, or acts as a plain click when the anchor is not visible.
function applyTrackClick(rows, selected, anchorId, targetId, checked, shift) {
  const range = shift ? shiftRangeIds(rows, anchorId, targetId) : null;
  toggleSelection(range || [targetId], selected, checked);
  return range ? anchorId : targetId;
}
// Folder keys ("/A", "/A/B") that contain a track, matching the tree keys built in app.js.
function folderKeysFor(relativePath) {
  const parts = String(relativePath).split(/[\\/]/).slice(0, -1);
  return parts.map((_, i) => `/${parts.slice(0, i + 1).join("/")}`);
}
// The library search: case-insensitive substring match on the relative path.
function trackMatchesQuery(track, query) {
  return track.relative_path.toLocaleLowerCase().includes(String(query).trim().toLocaleLowerCase());
}
// A click on a chart curve or legend item always focuses the track. Only Ctrl (Cmd) or Shift
// toggles its selection; a plain click leaves `selected` untouched. Returns whether it toggled.
function applyChartClick(selected, id, modifiers = {}) {
  const toggle = Boolean(modifiers.ctrlKey || modifiers.metaKey || modifiers.shiftKey);
  if (toggle) toggleSelection([id], selected, !selected.has(id));
  return toggle;
}
// Per-trace line widths and opacities for hover highlighting: the highlighted track is thicker,
// the others fade. With no (or an unknown) highlight every trace keeps its base style.
function highlightStyles(ids, highlightId, baseWidth, {factor = 2.2, dim = .22} = {}) {
  const active = highlightId != null && ids.includes(highlightId);
  return {widths: ids.map((id) => active && id === highlightId ? baseWidth * factor : baseWidth),
    opacities: ids.map((id) => !active || id === highlightId ? 1 : dim)};
}
// R-5: track information. `info` is the analysis result's info block; sizes come from the scan.
// Every formatter returns "—" for a missing or unusable value.
const MISSING = "—";
function finiteNumber(value) {
  if (value == null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
// Average file bitrate in kbps: size × 8 / duration (container, tags and artwork included).
function averageKbps(sizeBytes, durationSec) {
  const size = finiteNumber(sizeBytes);
  const seconds = finiteNumber(durationSec);
  return size === null || size < 0 || seconds === null || seconds <= 0 ? null : size * 8 / seconds / 1000;
}
function formatKbps(kbps) {
  return Number.isFinite(kbps) && kbps >= 0 ? `${Math.round(kbps)} kbps` : MISSING;
}
function formatSize(bytes) {
  const size = finiteNumber(bytes);
  if (size === null || size < 0) return MISSING;
  if (size < 1024) return `${Math.round(size)} B`;
  if (size < 1048576) return `${Math.round(size / 1024)} KB`;
  if (size < 1073741824) return `${(size / 1048576).toFixed(1)} MB`;
  return `${(size / 1073741824).toFixed(2)} GB`;
}
// m:ss, as the summary table has always shown it (minutes keep counting past an hour).
function formatDuration(seconds) {
  const value = finiteNumber(seconds);
  if (value === null || value < 0) return MISSING;
  const total = Math.round(value);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
// Lossy sources carry no bit depth (null), so they show "—".
function formatBitDepth(bits) {
  return Number.isInteger(bits) && bits > 0 ? `${bits} bit` : MISSING;
}
function formatSampleRate(hz) {
  const value = finiteNumber(hz);
  return value !== null && value > 0 ? `${Number((value / 1000).toFixed(3))} kHz` : MISSING;
}
// Chinese source labels; the interface translates them.
function channelLabel(channels) {
  if (!Number.isInteger(channels) || channels < 1) return MISSING;
  return channels === 1 ? "单声道" : channels === 2 ? "立体声" : `${channels} 声道`;
}
const CODEC_NAMES = {MPEG_LAYER_III: "MP3", MPEG_LAYER_II: "MP2", MPEG_LAYER_I: "MP1", MP3: "MP3", MP2: "MP2",
  VORBIS: "Vorbis", OPUS: "Opus", WMAV1: "WMA", WMAV2: "WMA", WMAPRO: "WMA Pro", WMALOSSLESS: "WMA Lossless",
  WAVPACK: "WavPack", AAC: "AAC", ALAC: "ALAC", FLAC: "FLAC", APE: "APE", ALAW: "A-law", ULAW: "μ-law",
  FLOAT: "PCM float", DOUBLE: "PCM float"};
// Container format plus codec, e.g. "FLAC", "WAV · PCM", "M4A · AAC", "MP3". The codec is left out
// when it repeats the format, for PCM inside FLAC (libsndfile reports FLAC as PCM_n) and when the
// codec is unknown (the backend's "未知编码" or any non-identifier text).
function codecLabel(info) {
  if (!info) return MISSING;
  const format = String(info.format ?? "").trim().toUpperCase();
  const subtype = String(info.subtype ?? "").trim().toUpperCase();
  let codec = CODEC_NAMES[subtype];
  if (!codec && /^PCM(_|$)/.test(subtype)) codec = /^PCM_F/.test(subtype) ? "PCM float" : "PCM";
  if (!codec && /^[A-Z0-9_]+$/.test(subtype)) codec = subtype;
  if (!format) return codec || MISSING;
  if (!codec || codec.toUpperCase() === format || (format === "FLAC" && codec === "PCM")) return format;
  return `${format} · ${codec}`;
}
// All display values for one track. Without `info` (not analyzed) only the size is known.
function trackInfoFields(info, sizeBytes) {
  const size = formatSize(sizeBytes);
  if (!info) return {codec: MISSING, sampleRate: MISSING, bitDepth: MISSING, channels: MISSING, duration: MISSING, bitrate: MISSING, size};
  return {codec: codecLabel(info), sampleRate: formatSampleRate(info.sample_rate), bitDepth: formatBitDepth(info.bit_depth),
    channels: channelLabel(info.channels), duration: formatDuration(info.duration_sec),
    bitrate: formatKbps(averageKbps(sizeBytes, info.duration_sec)), size};
}
function meetsSuspiciousThreshold(result, threshold) {
  return ["clear", "suspicious"].includes(result.status) && Number.isFinite(result.score) && result.score >= threshold;
}
function resultLabel(result) {
  const labels = {unanalysed: "未分析", queued: "等待分析", running: "正在分析…", error: "分析失败 · 可重试",
    inconclusive: "证据不足", lossy: "已知有损格式 · 不适用", clear: "未检测出明显特征", suspicious: "检测出可疑特征"};
  return `${labels[result.status] || "未知状态"}${Number.isFinite(result.score) ? ` · ${result.score}/100` : ""}`;
}
function summarizeResults(results) {
  const completed = results.filter((r) => ["clear", "suspicious", "lossy", "inconclusive"].includes(r.status));
  const scored = completed.filter((r) => Number.isFinite(r.score));
  const worst = scored.reduce((a, b) => !a || b.score > a.score ? b : a, null);
  const failures = results.filter((r) => r.status === "error").length;
  const suspicious = results.filter((r) => r.status === "suspicious").length;
  const pending = results.some((r) => ["queued", "running"].includes(r.status));
  const status = worst?.status || (pending ? "running" : failures ? "error" : completed.length ? "inconclusive" : "unanalysed");
  return {status, score: worst?.score ?? null,
    label: `已分析 ${completed.length}/${results.length}${suspicious ? ` · 可疑 ${suspicious}` : ""}${worst ? ` · 最高 ${worst.score}` : ""}${failures ? ` · 失败 ${failures}` : ""}${pending ? " · 分析中" : ""}`};
}
// R-3 (v0.5.0): shared visibility helpers for 2D/3D spectrum and spectrogram charts.
function asHiddenSet(hiddenIds) {
  if (hiddenIds instanceof Set) return hiddenIds;
  return hiddenIds ? new Set(hiddenIds) : new Set();
}
function visibleDisplayedTracks(displayed, hiddenIds) {
  const hidden = asHiddenSet(hiddenIds);
  const visible = [];
  if (!Array.isArray(displayed)) return visible;
  displayed.forEach((track, index) => {
    if (!hidden.has(track.id)) visible.push({track, index});
  });
  return visible;
}
function firstVisibleTrackIndex(displayed, hiddenIds) {
  const hidden = asHiddenSet(hiddenIds);
  if (!Array.isArray(displayed)) return -1;
  for (let i = 0; i < displayed.length; i++) {
    if (!hidden.has(displayed[i].id)) return i;
  }
  return -1;
}
function allTracksHidden(displayed, hiddenIds) {
  return Array.isArray(displayed) && displayed.length > 0 && firstVisibleTrackIndex(displayed, hiddenIds) < 0;
}
function hiddenDisplayedCount(displayed, hiddenIds) {
  const hidden = asHiddenSet(hiddenIds);
  if (!Array.isArray(displayed)) return 0;
  let count = 0;
  for (const track of displayed) if (hidden.has(track.id)) count++;
  return count;
}
function effectiveHighlightId(highlightId, displayedIds, hiddenIds) {
  if (highlightId == null) return null;
  const hidden = asHiddenSet(hiddenIds);
  if (hidden.has(highlightId)) return null;
  return Array.isArray(displayedIds) && displayedIds.includes(highlightId) ? highlightId : null;
}
function pruneHiddenIds(displayedIds, hiddenIds) {
  if (!(hiddenIds instanceof Set)) return;
  const valid = new Set(displayedIds || []);
  for (const id of [...hiddenIds]) if (!valid.has(id)) hiddenIds.delete(id);
}
if (typeof module !== "undefined") module.exports = {selectionSummary, toggleSelection, shiftRangeIds, applyTrackClick, folderKeysFor, trackMatchesQuery, applyChartClick, highlightStyles, clearSelection, invertSelection, meetsSuspiciousThreshold, resultLabel, summarizeResults,
  averageKbps, formatKbps, formatSize, formatDuration, formatBitDepth, formatSampleRate, channelLabel, codecLabel, trackInfoFields,
  visibleDisplayedTracks, firstVisibleTrackIndex, allTracksHidden, hiddenDisplayedCount, effectiveHighlightId, pruneHiddenIds};
