"use strict";

const $ = (id) => document.getElementById(id);
const t = LensI18n.translate;
const setText = LensI18n.text;
LensI18n.init();
const colorscale = [[0, "#121725"], [.22, "#20334f"], [.45, "#286686"], [.65, "#37a6a2"], [.84, "#a8dd75"], [1, "#ffe59a"]];
const state = {tracks: [], selected: new Set(), data: new Map(), errors: new Map(), displayed: [], mode: "2d", busy: false, cameraRevision: 0};
state.reports = new Map();
state.pending = new Set();
state.activeIds = new Set();
state.analysisWorkers = 1;
state.settingsReady = false;
state.settingsSaving = false;
state.suspiciousThreshold = LensSettings.SUSPICIOUS_THRESHOLD_DEFAULT;
state.compareLimit = LensSettings.COMPARE_LIMIT_DEFAULT;
const SECTION_COLORS_STORAGE_KEY = "lossless-lens-3d-colors";
const SECTION_COLOR_INPUT_IDS = [
  "color-section-up",
  "color-section-down",
  "color-section-flat",
  "color-section-base",
  "color-section-plane",
  "opacity-section-plane",
  "opacity-section-diff"
];
state.sectionColors = LensSettings.normalizeSectionColors(null);
state.layout = LensLayout.createEmptyLayout();
let pendingLayoutReset = false;
state.transferRunning = false;
state.transferDone = false;
state.stopRequested = false;
state.analyzing = false;
state.libraryView = "tree";
state.expandedFolders = new Set();
state.selectionAnchor = null;
state.focusId = null; // R-3: track focused from a chart or the legend.
state.hiddenIds = new Set(); // R-3: tracks hidden in both 2D/3D spectrum and spectrogram.
state.highlightId = null; // U-3: track highlighted while hovering its legend item.
state.infos = new Map(); // R-5: analysis `info` per track id, kept by both Analyze selected and Compare.
state.lastClickedId = null; // R-5: last track clicked in the list; the info bar falls back to it.
let folderBadges = [];
let pendingShiftClick = false;
try { if (localStorage.getItem("flac-library-view") === "list") state.libraryView = "list"; } catch { /* Storage can be disabled. */ }
const plotConfig = {responsive: true, displaylogo: false, scrollZoom: true, modeBarButtonsToRemove: ["select2d", "lasso2d", "toImage"], doubleClick: "reset"};
let renderPending = false;
let renderPromise = null;
let libraryRenderPending = false;

function scheduleLibraryRender() {
  if (libraryRenderPending) return;
  libraryRenderPending = true;
  requestAnimationFrame(() => { libraryRenderPending = false; renderLibrary(); });
}

function message(text, kind = "") {
  setText($("status"), text);
  $("status").className = `status ${kind}`;
}
function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) setText(node, text);
  return node;
}
function escapePlotText(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
}
function shortName(name, size = 40) {
  const stem = name.replace(/\.(flac|wav|wave|aiff?|aifc|mp[23]|m4[ab]|aac|og[ag]|opus|wma|ape|wv|caf)$/i, "");
  return stem.length > size ? `${stem.slice(0, size - 1)}…` : stem;
}
async function api(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(typeof error.detail === "string" ? error.detail : `请求失败 (${response.status})`);
  }
  return response.json();
}
async function applyAnalysisWorkers(workers) {
  const settings = await api("/api/settings", {method: "PUT", headers: {"Content-Type": "application/json"},
    body: JSON.stringify({analysis_workers: workers})});
  state.analysisWorkers = settings.analysis_workers;
  $("analysis-workers").value = String(state.analysisWorkers);
}
function updateCompareLimitWarning() {
  $("compare-limit-warning").hidden = !LensSettings.shouldWarnCompareLimit($("compare-limit").value);
}
function loadSavedSectionColors() {
  try {
    const raw = localStorage.getItem(SECTION_COLORS_STORAGE_KEY);
    if (raw) return LensSettings.normalizeSectionColors(JSON.parse(raw));
  } catch { /* Storage can be disabled or contain invalid JSON. */ }
  return LensSettings.normalizeSectionColors(null);
}
function applySectionColors(colors) {
  const vars = LensSettings.sectionColorCssVars(colors);
  const rootStyle = document.documentElement.style;
  for (const [name, value] of Object.entries(vars)) rootStyle.setProperty(name, value);
}
function formatPercent(ratio) {
  return `${Math.round(ratio * 100)}%`;
}
function syncSectionColorReadouts(colors) {
  $("color-section-up-hex").textContent = colors.upColor;
  $("color-section-down-hex").textContent = colors.downColor;
  $("color-section-flat-hex").textContent = colors.flatColor;
  $("color-section-base-hex").textContent = colors.baseColor;
  $("color-section-plane-hex").textContent = colors.planeColor;
  $("opacity-section-plane-value").textContent = formatPercent(colors.planeOpacity);
  $("opacity-section-diff-value").textContent = formatPercent(colors.diffOpacity);
}
function populateSectionColorInputs(colors) {
  const normalized = LensSettings.normalizeSectionColors(colors);
  $("color-section-up").value = normalized.upColor;
  $("color-section-down").value = normalized.downColor;
  $("color-section-flat").value = normalized.flatColor;
  $("color-section-base").value = normalized.baseColor;
  $("color-section-plane").value = normalized.planeColor;
  $("opacity-section-plane").value = String(normalized.planeOpacity);
  $("opacity-section-diff").value = String(normalized.diffOpacity);
  syncSectionColorReadouts(normalized);
}
function readSectionColorInputs() {
  return LensSettings.normalizeSectionColors({
    upColor: $("color-section-up").value,
    downColor: $("color-section-down").value,
    flatColor: $("color-section-flat").value,
    baseColor: $("color-section-base").value,
    planeColor: $("color-section-plane").value,
    planeOpacity: $("opacity-section-plane").value,
    diffOpacity: $("opacity-section-diff").value
  });
}
function previewSectionColorInputs() {
  const preview = readSectionColorInputs();
  syncSectionColorReadouts(preview);
  applySectionColors(preview);
}
function loadSavedLayout() {
  try {
    return LensLayout.parseLayoutJson(localStorage.getItem(LensLayout.STORAGE_KEY));
  } catch { /* Storage can be disabled or contain invalid JSON. */ }
  return LensLayout.createEmptyLayout();
}
function saveLayout(layout) {
  try {
    if (LensLayout.isDefaultLayout(layout)) localStorage.removeItem(LensLayout.STORAGE_KEY);
    else localStorage.setItem(LensLayout.STORAGE_KEY, LensLayout.serializeLayout(layout));
  } catch { /* Optional preferences. */ }
}
function defaultSpectrogramHeight(mode = state.mode) {
  if (mode === "3d") return LensLayout.SPECTROGRAM_DEFAULT_3D;
  if (!state.displayed.length) return 400;
  const visibleCount = visibleDisplayedTracks(state.displayed, state.hiddenIds).length;
  const mobile = $("spectrogram-plot").clientWidth < LensLayout.SPECTROGRAM_TWO_COL_THRESHOLD;
  return LensSettings.spectrogramGridLayout(visibleCount, {mobile}).plotHeight;
}
function updateSplitterAria(layout = state.layout) {
  const libSplitter = $("splitter-library");
  if (libSplitter) {
    const bounds = LensLayout.libraryWidthBounds(window.innerWidth);
    const libRect = document.querySelector(".library")?.getBoundingClientRect();
    const libValue = libRect && libRect.width > 0 ? Math.round(libRect.width) : (layout.libraryWidth ?? bounds.min);
    libSplitter.setAttribute("aria-valuemin", String(bounds.min));
    libSplitter.setAttribute("aria-valuemax", String(bounds.max));
    libSplitter.setAttribute("aria-valuenow", String(libValue));
  }
  const specSplitter = $("splitter-spectrum");
  if (specSplitter) {
    const specRect = $("spectrum-plot")?.getBoundingClientRect();
    const specValue = specRect && specRect.height > 0 ? Math.round(specRect.height) : LensLayout.getSpectrumHeight(layout, state.mode);
    specSplitter.setAttribute("aria-valuemin", String(LensLayout.SPECTRUM_HEIGHT_MIN));
    specSplitter.setAttribute("aria-valuemax", String(LensLayout.SPECTRUM_HEIGHT_MAX));
    specSplitter.setAttribute("aria-valuenow", String(specValue));
  }
  const gramSplitter = $("splitter-spectrogram");
  if (gramSplitter) {
    const gramRect = $("spectrogram-plot")?.getBoundingClientRect();
    const gramValue = gramRect && gramRect.height > 0 ? Math.round(gramRect.height) : LensLayout.getSpectrogramHeight(layout, state.mode, defaultSpectrogramHeight());
    gramSplitter.setAttribute("aria-valuemin", String(LensLayout.SPECTROGRAM_HEIGHT_MIN));
    gramSplitter.setAttribute("aria-valuemax", String(LensLayout.SPECTROGRAM_HEIGHT_MAX));
    gramSplitter.setAttribute("aria-valuenow", String(gramValue));
  }
}
function applyLibraryWidth(layout = state.layout) {
  const workspace = document.querySelector(".workspace");
  if (!workspace) return;
  const applied = LensLayout.resolveAppliedLibraryWidth(layout, window.innerWidth);
  if (applied !== null) workspace.style.setProperty("--library-width", `${applied}px`);
  else workspace.style.removeProperty("--library-width");
  updateSplitterAria(layout);
}
function applyChartHeights(layout = state.layout, mode = state.mode) {
  const spectrumPlot = $("spectrum-plot");
  if (spectrumPlot) spectrumPlot.style.height = `${LensLayout.getSpectrumHeight(layout, mode)}px`;
  const spectrogramPlot = $("spectrogram-plot");
  if (spectrogramPlot) {
    const autoHeight = defaultSpectrogramHeight(mode);
    spectrogramPlot.style.height = `${LensLayout.getSpectrogramHeight(layout, mode, autoHeight)}px`;
  }
  updateSplitterAria(layout);
}
function applyLayoutSizes(layout = state.layout) {
  applyLibraryWidth(layout);
  applyChartHeights(layout, state.mode);
}
let plotResizeFrame = 0;
let pendingPlotResize = {spectrum: false, spectrogram: false};
function resizeDisplayedPlots({spectrum = false, spectrogram = false} = {}) {
  if (!window.Plotly || !state.displayed.length || allTracksHidden(state.displayed, state.hiddenIds)) return;
  if (spectrum) {
    const plot = $("spectrum-plot");
    if (plot && !$("spectrum-stage").hidden && plot.data) {
      if (state.mode === "3d") syncSceneView("spectrum-plot");
      Promise.resolve(Plotly.Plots.resize(plot)).then(() => {
        if (state.mode === "3d") {
          trimFutureCamera("spectrum-plot");
          scheduleOverlayRedraw();
        }
      }).catch(() => {});
      if (state.mode === "3d") scheduleOverlayRedraw();
    }
  }
  if (spectrogram) {
    const plot = $("spectrogram-plot");
    if (plot && !plot.hidden && plot.data) {
      if (state.mode === "3d") syncSceneView("spectrogram-plot");
      Promise.resolve(Plotly.Plots.resize(plot)).then(() => {
        if (state.mode === "3d") trimFutureCamera("spectrogram-plot");
      }).catch(() => {});
    }
  }
}
function schedulePlotResize(targets) {
  if (targets.spectrum) pendingPlotResize.spectrum = true;
  if (targets.spectrogram) pendingPlotResize.spectrogram = true;
  if (plotResizeFrame) return;
  plotResizeFrame = requestAnimationFrame(() => {
    plotResizeFrame = 0;
    const next = pendingPlotResize;
    pendingPlotResize = {spectrum: false, spectrogram: false};
    resizeDisplayedPlots(next);
  });
}
function syncPlotsAfterLibraryWidthChange(beforePlotWidth) {
  if (!state.displayed.length || allTracksHidden(state.displayed, state.hiddenIds)) return;
  const afterPlotWidth = $("spectrogram-plot").clientWidth;
  if (state.mode === "2d" && LensLayout.crossedSpectrogramColumnThreshold(beforePlotWidth, afterPlotWidth)) {
    scheduleRender().catch(renderError);
  } else {
    resizeDisplayedPlots({spectrum: true, spectrogram: true});
  }
}
function resetAllWorkspaceLayout() {
  const beforePlotWidth = $("spectrogram-plot").clientWidth;
  pendingLayoutReset = false;
  state.layout = LensLayout.resetAllLayout();
  saveLayout(state.layout);
  applyLayoutSizes(state.layout);
  syncPlotsAfterLibraryWidthChange(beforePlotWidth);
  setText($("layout-reset-feedback"), "已恢复默认分区大小");
}
function rollbackSettingsPreviews() {
  applySectionColors(state.sectionColors);
  if (pendingLayoutReset) {
    pendingLayoutReset = false;
    const beforePlotWidth = $("spectrogram-plot").clientWidth;
    applyLayoutSizes(state.layout);
    syncPlotsAfterLibraryWidthChange(beforePlotWidth);
  }
}
function updateSettingsControls() {
  const locked = !state.settingsReady || state.settingsSaving;
  $("open-settings").disabled = locked;
  $("analysis-workers").disabled = locked || state.busy;
  for (const id of ["suspicious-threshold", "compare-limit", ...SECTION_COLOR_INPUT_IDS, "reset-3d-colors", "restore-settings", "save-settings"]) $(id).disabled = locked;
  $("reset-workspace-layout").disabled = state.settingsSaving;
  for (const id of ["close-settings", "cancel-settings"]) $(id).disabled = state.settingsSaving;
  setText($("save-settings"), state.settingsSaving ? "正在保存…" : "保存设置");
  setText($("settings-note"), state.settingsSaving ? "正在保存设置…" : state.busy
    ? "当前任务进行中，分析进程数暂不可改，其余前端设置仍可保存。"
    : "保存后立即生效（进程数对后续分析生效）。此偏好保存在当前浏览器。");
}
function openSettings() {
  pendingLayoutReset = false;
  setText($("layout-reset-feedback"), "");
  $("analysis-workers").value = String(state.analysisWorkers);
  $("suspicious-threshold").value = String(state.suspiciousThreshold);
  $("compare-limit").value = String(state.compareLimit);
  populateSectionColorInputs(state.sectionColors);
  updateCompareLimitWarning();
  $("settings-error").hidden = true;
  updateSettingsControls();
  $("settings-dialog").showModal();
}
async function saveSettings() {
  if (!state.settingsReady || state.settingsSaving) return;
  const workers = state.busy ? state.analysisWorkers : Number($("analysis-workers").value);
  const threshold = LensSettings.parseSuspiciousThreshold($("suspicious-threshold").value, null);
  const compareLimit = LensSettings.parseCompareLimit($("compare-limit").value, null);
  if (threshold === null || compareLimit === null) return;
  const sectionColors = readSectionColorInputs();
  const workersChanged = !state.busy && workers !== state.analysisWorkers;
  state.settingsSaving = true;
  $("settings-error").hidden = true;
  if (workersChanged) setBusy(true);
  else updateSettingsControls();
  try {
    if (workersChanged) await applyAnalysisWorkers(workers);
    state.suspiciousThreshold = threshold;
    state.compareLimit = compareLimit;
    state.sectionColors = sectionColors;
    applySectionColors(state.sectionColors);
    if (pendingLayoutReset) {
      const beforePlotWidth = $("spectrogram-plot").clientWidth;
      pendingLayoutReset = false;
      state.layout = LensLayout.resetAllLayout();
      saveLayout(state.layout);
      applyLayoutSizes(state.layout);
      syncPlotsAfterLibraryWidthChange(beforePlotWidth);
    }
    try {
      if (workersChanged) localStorage.setItem("flac-analysis-workers", String(state.analysisWorkers));
      localStorage.setItem("flac-suspicious-threshold", String(state.suspiciousThreshold));
      localStorage.setItem("flac-compare-limit", String(state.compareLimit));
      localStorage.setItem(SECTION_COLORS_STORAGE_KEY, JSON.stringify(state.sectionColors));
    } catch { /* Optional preferences. */ }
    $("settings-dialog").close();
    updateSelection();
    if (!state.busy || workersChanged) {
      message(`设置已保存 · ${state.analysisWorkers} 个分析进程 · 可疑勾选阈值 ≥ ${state.suspiciousThreshold} 分 · 对比上限 ${state.compareLimit} 首。`);
    }
  } catch (error) {
    setText($("settings-error"), error.message);
    $("settings-error").hidden = false;
    $("settings-error").scrollIntoView({block: "nearest"});
  } finally {
    state.settingsSaving = false;
    if (workersChanged) setBusy(false);
    else updateSettingsControls();
    if (!$("settings-dialog").open) $("open-settings").focus();
  }
}
function setBusy(value) {
  state.busy = value;
  $("scan-button").disabled = value;
  $("folder").disabled = value;
  $("clear-selection").disabled = value;
  $("mode-2d").disabled = value;
  $("mode-3d").disabled = value;
  $("interface-language").disabled = value;
  updateSettingsControls();
  updateTransferControls();
  updateSelection();
  renderLibrary();
}
function updateSelection() {
  renderFocusInfo();
  $("clear-selection").disabled = state.busy || !state.selected.size;
  $("invert-selection").disabled = state.busy || !state.tracks.length;
  const matches = suspiciousTracks();
  const selectedTracks = state.tracks.filter((track) => state.selected.has(track.id));
  $("select-suspicious").disabled = state.busy || !matches.length;
  setText($("select-suspicious"), `勾选可疑 · ≥ ${state.suspiciousThreshold} 分`);
  $("transfer-tracks").disabled = !selectedTracks.length;
  setText($("transfer-tracks"), `整理勾选${selectedTracks.length ? ` · ${selectedTracks.length} 首` : ""}`);
  const max = state.compareLimit;
  setText($("selection-count"), `已选 ${selectedTracks.length} / ${state.tracks.length} 首`);
  setText($("selection-help"), `批量分析不限数量 · 对比最多 ${max} 首`);
  let compareBlocked = "";
  if (state.busy) compareBlocked = "任务进行中，完成后可生成对比";
  else if (!state.selected.size) compareBlocked = "先勾选要对比的曲目";
  else if (state.selected.size > max) compareBlocked = `对比最多 ${max} 首，请减少勾选`;
  $("compare").disabled = Boolean(compareBlocked);
  if (compareBlocked) LensI18n.attribute($("compare"), "title", compareBlocked);
  else $("compare").removeAttribute("title");
  if (!state.busy && state.selected.size > max) setText($("selection-help"), compareBlocked);
  setText($("compare"), `生成对比${state.selected.size ? ` · ${state.selected.size} 首` : ""} ↗`);
  $("analyze-selected").disabled = state.busy || !state.selected.size;
  setText($("analyze-selected"), `分析所选${state.selected.size ? ` · ${state.selected.size} 首` : ""}`);
  $("stop-analysis").hidden = !state.analyzing;
  $("stop-analysis").disabled = state.stopRequested;
  setText($("stop-analysis"), state.stopRequested ? "等待正在处理的曲目完成…" : "停止后续分析");
  const all = selectionSummary(state.tracks.map((t) => t.id), state.selected);
  $("select-all").checked = all.checked;
  $("select-all").indeterminate = all.indeterminate;
  $("select-all").disabled = state.busy || !state.tracks.length;
  for (const {badge, ids, checkbox} of folderBadges) {
    const selected = selectionSummary(ids, state.selected);
    // U-9: the selection count reads "✓2" so it cannot be mistaken for the "analyzed n/m" badge.
    badge.textContent = selected.count ? `✓${selected.count}` : "";
    badge.classList.toggle("has-selection", selected.count > 0);
    LensI18n.attribute(badge, "title", `已选 ${selected.count} / ${ids.length} 首（含子文件夹）`);
    checkbox.checked = selected.checked;
    checkbox.indeterminate = selected.indeterminate;
    checkbox.disabled = state.busy;
  }
}
function suspiciousTracks() {
  return state.tracks.filter((track) => meetsSuspiciousThreshold(reportFor(track.id), state.suspiciousThreshold));
}
function selectSuspicious() {
  if (state.busy) return;
  const matches = suspiciousTracks();
  state.selected = new Set(matches.map((track) => track.id));
  renderLibrary();
  message(`已勾选 ${matches.length} 首评分 ≥ ${state.suspiciousThreshold} 分的曲目（含搜索隐藏项），已替换之前的勾选。`);
}
function transferOperation() {
  return document.querySelector('input[name="transfer-operation"]:checked').value;
}
function transferBody() {
  return {track_ids: state.transferTracks.map(track => track.id),
    target_folder: $("transfer-target").value.trim(), operation: transferOperation(),
    keep_structure: $("keep-structure").checked, folder_mode: $("folder-mode").checked,
    threshold: state.suspiciousThreshold};
}
function updateTransferControls() {
  for (const node of $("transfer-form").querySelectorAll("input, button")) {
    node.disabled = state.transferRunning || (state.transferDone && node.tagName === "INPUT");
  }
  $("transfer-busy").hidden = !state.busy || state.transferRunning;
  $("preview-transfer").disabled = state.busy || state.transferRunning || state.transferDone || !$("transfer-target").value.trim();
  $("execute-transfer").disabled = state.busy || state.transferRunning || state.transferDone || !state.transferPreview;
}
function updateTransferPreview() {
  state.transferPreview = null;
  $("transfer-preview").replaceChildren();
  setText($("transfer-totals"), "输入变更后需重新预览，再确认执行。");
  $("transfer-error").hidden = true;
  setText($("transfer-status"), "");
  setText($("execute-transfer"), "确认并执行");
  setText($("transfer-summary"), `本次处理全部 ${state.transferTracks.length} 首勾选曲目（含搜索隐藏项），无需分析或达到评分阈值。`);
  setText($("transfer-root"), `相对路径根目录：${state.folder}（目标路径不包含该根目录的名称）`);
  setText($("transfer-mode-help"), $("folder-mode").checked
    ? "整目录递归包含其他音频、图片、隐藏文件和子目录；完整复制后才删除源。扫描根目录不可整理。"
    : "仅处理所选音频；复制保留源，移动在完整复制后删除源文件。");
  updateTransferControls();
}
async function previewTransfer() {
  if (state.busy || state.transferRunning || state.transferDone) return;
  state.transferRunning = true;
  state.transferPreview = null;
  setBusy(true);
  updateTransferControls();
  $("transfer-error").hidden = true;
  try {
    const body = transferBody();
    const preview = await api("/api/tracks/transfer/preview", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)});
    state.transferPreview = {body, preview};
    $("transfer-preview").replaceChildren();
    for (const unit of preview.units) {
      const li = element("li");
      li.append(element("p", "transfer-path", `${unit.source} → ${unit.destination}`),
        element("p", "", `影响音频 ${unit.affected_track_ids.length} · 文件 ${unit.file_count} · 目录 ${unit.directory_count} · ${unit.total_bytes} B`));
      $("transfer-preview").append(li);
    }
    const n = preview.totals;
    setText($("transfer-totals"), `操作单元 ${n.units} · 文件 ${n.files} · 目录 ${n.directories} · ${n.bytes} B`);
  } catch (error) {
    setText($("transfer-error"), error.message);
    $("transfer-error").hidden = false;
  } finally {
    state.transferRunning = false;
    setBusy(false);
    updateTransferControls();
  }
}
function openTransfer() {
  if (state.transferRunning || $("transfer-dialog").open) return;
  state.transferTracks = state.tracks.filter((track) => state.selected.has(track.id));
  if (!state.transferTracks.length) return;
  state.transferDone = false;
  $("folder-mode").checked = false;
  $("keep-structure").checked = true;
  $("operation-copy").checked = true;
  $("transfer-error").hidden = true;
  setText($("transfer-status"), "");
  $("transfer-results").replaceChildren();
  updateTransferControls();
  updateTransferPreview();
  $("transfer-dialog").showModal();
}
async function executeTransfer() {
  if (state.busy || state.transferRunning || state.transferDone || !state.transferPreview) return;
  const {body: confirmed, preview} = state.transferPreview;
  if (JSON.stringify(confirmed) !== JSON.stringify(transferBody())) { updateTransferPreview(); return; }
  const body = {...confirmed, preview_token: preview.preview_token};
  const operation = body.operation;
  const verb = operation === "move" ? "移动" : "复制";
  state.transferRunning = true;
  setBusy(true);
  updateTransferControls();
  $("transfer-error").hidden = true;
  setText($("transfer-status"), `正在${verb} ${body.track_ids.length} 首曲目…`);
  try {
    const response = await api("/api/tracks/transfer", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify(body)});
    state.transferDone = true;
    const moved = new Set(response.removed_track_ids);
    for (const id of moved) {
      state.selected.delete(id);
      state.reports.delete(id);
      state.infos.delete(id);
      state.errors.delete(id);
      state.data.delete(id);
      state.pending.delete(id);
      state.activeIds.delete(id);
      state.hiddenIds.delete(id);
      if (state.highlightId === id) state.highlightId = null;
      if (state.focusId === id) state.focusId = null;
      if (state.lastClickedId === id) state.lastClickedId = null;
    }
    state.tracks = state.tracks.filter((track) => !moved.has(track.id));
    state.displayed = state.displayed.filter((track) => !moved.has(track.id));
    pruneHiddenIds(state.displayed.map((track) => track.id), state.hiddenIds);
    setText($("track-count"), state.tracks.length);
    const failed = response.results.filter((item) => !["copied", "moved"].includes(item.status)).length;
    const text = `${verb}完成 ${response.results.length - failed} 项 · 未完成 ${failed} 项`;
    setText($("transfer-status"), text);
    for (const item of response.results) {
      const label = {copied: "已复制", moved: "已移动", copied_not_removed: body.folder_mode ? "已复制，部分源残留" : "已复制，源文件未删除", error: "失败"}[item.status];
      $("transfer-results").append(element("li", item.error ? "operation-error" : "", `${label}：${item.source} → ${item.destination}${item.error ? `；${item.error}` : ""}`));
    }
    for (const item of response.results) {
      if (!item.error) continue;
      for (const [key, label] of [["remaining_sources", "源残留"], ["residual_targets", "目标残留"]]) {
        for (const path of item[key] || []) $("transfer-results").append(element("li", "transfer-path", `${label}：${path}`));
      }
    }
    scheduleRender().catch(renderError);
    message(`${text}。详细结果见操作弹窗。`, failed ? "error" : "");
  } catch (error) {
    state.transferPreview = null;
    setText($("transfer-error"), error.message);
    $("transfer-error").hidden = false;
    setText($("transfer-status"), "请求未完成，请核对源目录和目标目录后再重试。");
  } finally {
    state.transferRunning = false;
    setBusy(false);
    updateTransferControls();
  }
}
function paintResult(node, result) {
  node.dataset.analysisStatus = result.status;
  if (result.score !== null && result.score !== undefined) {
    const score = Math.max(0, Math.min(100, result.score));
    const hue = score < 35 ? 145 - score : 55 * (100 - score) / 65;
    node.style.setProperty("--result-color", `hsl(${hue} 78% 72%)`);
    node.style.setProperty("--result-bg", `hsl(${hue} 70% 45% / ${.07 + score / 100 * .23})`);
  }
}
function reportFor(id) {
  if (state.activeIds.has(id)) return {status: "running", score: null};
  if (state.pending.has(id)) return {status: "queued", score: null};
  if (state.errors.has(id)) return {status: "error", score: null};
  return state.reports.get(id) || {status: "unanalysed", score: null};
}
function showReport(track) {
  const report = state.reports.get(track.id);
  setText($("report-title"), track.name);
  setText($("report-path"), track.relative_path);
  renderInfoFields($("report-info"), track);
  setText($("report-verdict"), resultLabel(reportFor(track.id)));
  $("report-reasons").replaceChildren();
  const reasons = state.errors.has(track.id) ? [state.errors.get(track.id)] : (report?.reasons || ["勾选此文件，点击「分析所选」。"]);
  for (const reason of reasons) $("report-reasons").append(element("li", "", reason));
  $("report-dialog").showModal();
}
// R-5: one compact line of track information. Analyzed tracks show every field; others show
// their analysis status and the file size from the scan.
const INFO_FIELDS = [["codec", "编码 / 格式"], ["sampleRate", "采样率"], ["bitDepth", "位深（有损格式无位深）"], ["channels", "声道"],
  ["duration", "时长"], ["bitrate", "平均码率 = 文件大小 × 8 / 时长"], ["size", "文件大小"]];
function renderInfoFields(node, track) {
  node.replaceChildren();
  const info = state.infos.get(track.id);
  const fields = trackInfoFields(info, track.size_bytes);
  const items = info ? INFO_FIELDS.map(([key, title]) => [key === "bitrate" && fields.bitrate !== "—" ? `平均 ${fields.bitrate}` : fields[key], title])
    : [[resultLabel({status: reportFor(track.id).status}), "分析状态"], [fields.size, "文件大小"]];
  for (const [value, title] of items) {
    const item = element("span", "info-field", value);
    LensI18n.attribute(item, "title", title);
    node.append(item);
  }
  node.classList.toggle("is-unanalysed", !info);
}
// The info bar under the file list follows the focused track (R-3), else the last clicked one.
function renderFocusInfo() {
  const bar = $("focus-info");
  const track = state.tracks.find((item) => item.id === state.focusId)
    || state.tracks.find((item) => item.id === state.lastClickedId);
  bar.hidden = !track;
  if (!track) return;
  const focused = track.id === state.focusId;
  bar.classList.toggle("is-focused", focused);
  bar.style.setProperty("--focus-color", focused ? trackColor(track.id) : "transparent");
  setText($("focus-info-name"), track.name);
  $("focus-info-name").title = track.relative_path;
  renderInfoFields($("focus-info-fields"), track);
}
function trackRow(track, compact = false) {
  const row = element("div", compact ? "track-row compact-track" : "track-row");
  row.dataset.trackId = track.id;
  row.title = track.relative_path;
  if (track.id === state.focusId) {
    row.classList.add("is-focused");
    row.style.setProperty("--focus-color", trackColor(track.id));
  }
  const label = element("label", "track-selection");
  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.checked = state.selected.has(track.id);
  checkbox.disabled = state.busy;
  checkbox.setAttribute("aria-label", track.relative_path);
  // `change` carries no modifier keys, so remember Shift from the pointer press that causes it.
  label.addEventListener("mousedown", (event) => {
    pendingShiftClick = event.shiftKey;
    if (event.shiftKey) event.preventDefault(); // No text selection on Shift+click.
  });
  checkbox.addEventListener("keydown", () => { pendingShiftClick = false; });
  checkbox.addEventListener("change", () => {
    const shift = pendingShiftClick;
    pendingShiftClick = false;
    state.lastClickedId = track.id;
    state.selectionAnchor = applyTrackClick(shift ? visibleLibraryRows() : [], state.selected,
      state.selectionAnchor, track.id, checkbox.checked, shift);
    if (shift) renderLibrary();
    else updateSelection();
  });
  const copy = element("span", "track-copy");
  const name = element("span", "track-name", compact ? track.name : shortName(track.name, 100));
  copy.append(name);
  if (!compact) copy.append(element("span", "track-meta", `${track.name.split(".").pop().toUpperCase()} · ${(track.size_bytes / 1048576).toFixed(1)} MB`));
  const result = reportFor(track.id);
  paintResult(row, result);
  const compactLabels = {clear: "未见异常", suspicious: "可疑", lossy: "有损编码"};
  const compactLabel = compactLabels[result.status];
  const status = element("span", "analysis-badge", compact && compactLabel
    ? `${compactLabel}${Number.isFinite(result.score) ? ` ${result.score}` : ""}`
    : resultLabel(result));
  LensI18n.attribute(status, "title", resultLabel(result));
  copy.append(status);
  label.append(checkbox, copy);
  const details = element("button", "evidence-button", "详情");
  details.type = "button";
  LensI18n.attribute(details, "aria-label", `分析详情：${track.relative_path}`);
  details.addEventListener("click", () => { state.lastClickedId = track.id; renderFocusInfo(); showReport(track); });
  row.append(label, details);
  return row;
}
// U-9: the folder badge shows only the key fact; the full summary stays in its title.
function folderBadgeText(results) {
  const statuses = results.map((r) => r.status);
  if (statuses.some((s) => s === "queued" || s === "running")) return "分析中";
  const scores = results.filter((r) => ["clear", "suspicious", "lossy", "inconclusive"].includes(r.status) && Number.isFinite(r.score)).map((r) => r.score);
  const suspicious = statuses.filter((s) => s === "suspicious").length;
  if (scores.length) return `${suspicious ? `可疑 ${suspicious} · ` : ""}最高 ${Math.max(...scores)}`;
  const failures = statuses.filter((s) => s === "error").length;
  if (failures) return `失败 ${failures}`;
  return statuses.some((s) => s !== "unanalysed") ? "已分析" : "未分析";
}
function visibleLibraryRows() {
  return [...$("track-list").querySelectorAll(".track-row, .folder-summary")]
    // checkVisibility() also excludes rows inside closed <details> (content-visibility: hidden).
    .filter((row) => row.checkVisibility ? row.checkVisibility() : row.getClientRects().length > 0)
    .map((row) => row.classList.contains("track-row") ? {kind: "track", id: row.dataset.trackId} : {kind: "folder", id: row.title});
}
function makeTree(tracks) {
  const root = {folders: new Map(), tracks: [], ids: [], key: ""};
  for (const track of tracks) {
    const parts = track.relative_path.split(/[\\/]/);
    let node = root;
    node.ids.push(track.id);
    for (const part of parts.slice(0, -1)) {
      if (!node.folders.has(part)) node.folders.set(part, {name: part, key: `${node.key}/${part}`, folders: new Map(), tracks: [], ids: []});
      node = node.folders.get(part);
      node.ids.push(track.id);
    }
    node.tracks.push(track);
  }
  return root;
}
function renderLibrary() {
  const query = $("search").value.trim().toLocaleLowerCase();
  const tracks = state.tracks.filter((t) => trackMatchesQuery(t, query));
  const allFolders = new Map();
  function collect(node) { allFolders.set(node.key, node); for (const child of node.folders.values()) collect(child); }
  collect(makeTree(state.tracks));
  const list = $("track-list");
  const scrollTop = list.scrollTop;
  const tree = state.libraryView === "tree";
  list.replaceChildren();
  folderBadges = [];
  list.classList.toggle("tree-view", tree);
  $("tree-actions").hidden = !tree;
  for (const view of ["tree", "list"]) {
    $(`view-${view}`).classList.toggle("active", state.libraryView === view);
    $(`view-${view}`).setAttribute("aria-pressed", String(state.libraryView === view));
  }
  if (!tracks.length) list.append(element("p", "library-empty", state.tracks.length ? "没有匹配的曲目，试试其他关键词。" : "此文件夹内没有可用音频。请检查路径后重新扫描。"));
  if (!tree) {
    tracks.forEach((track) => list.append(trackRow(track)));
  } else {
    function appendNode(node, parent) {
      for (const child of node.folders.values()) {
        const details = element("details", "tree-folder");
        details.open = Boolean(query) || state.expandedFolders.has(child.key);
        const summary = element("summary", "folder-summary");
        summary.title = child.key.slice(1);
        const badge = element("span", "folder-count");
        const ids = allFolders.get(child.key).ids;
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        LensI18n.attribute(checkbox, "aria-label", `选择文件夹 ${child.key.slice(1)}（含全部子文件）`);
        checkbox.addEventListener("click", (event) => event.stopPropagation());
        checkbox.addEventListener("keydown", (event) => event.stopPropagation());
        checkbox.addEventListener("change", () => {
          toggleSelection(ids, state.selected, checkbox.checked);
          renderLibrary();
        });
        const copy = element("span", "folder-copy");
        copy.append(element("span", "folder-name", child.name));
        const aggregate = summarizeResults(ids.map(reportFor));
        paintResult(summary, aggregate);
        const status = element("span", "analysis-badge", folderBadgeText(ids.map(reportFor)));
        LensI18n.attribute(status, "title", aggregate.label);
        copy.append(status);
        LensI18n.attribute(summary, "title", `${child.key.slice(1)} · 勾选包含全部子文件（含搜索隐藏项）；颜色取已完成文件中的最高评分`);
        summary.append(checkbox, copy, badge);
        folderBadges.push({badge, ids, checkbox});
        details.append(summary);
        const children = element("div", "tree-children");
        appendNode(child, children);
        details.append(children);
        // Register after setting open, and ignore detached nodes' queued events.
        details.addEventListener("toggle", () => {
          if (query || !details.isConnected) return;
          if (details.open) state.expandedFolders.add(child.key);
          else state.expandedFolders.delete(child.key);
        });
        parent.append(details);
      }
      node.tracks.forEach((track) => parent.append(trackRow(track, true)));
    }
    appendNode(makeTree(tracks), list);
  }
  updateSelection();
  list.scrollTop = scrollTop;
}
function setLibraryView(view) {
  state.libraryView = view;
  try { localStorage.setItem("flac-library-view", view); } catch { /* Optional preference only. */ }
  renderLibrary();
}
async function scan() {
  if (state.busy) return;
  setBusy(true);
  message("正在扫描音频文件夹…", "busy");
  try {
    const result = await api("/api/scan", {method: "POST", headers: {"Content-Type": "application/json"}, body: JSON.stringify({folder: $("folder").value.trim()})});
    state.tracks = result.tracks;
    state.folder = result.folder;
    state.selected = new Set();
    state.focusId = null;
    state.lastClickedId = null;
    state.hiddenIds.clear();
    state.highlightId = null;
    state.expandedFolders.clear();
    state.data.clear();
    state.errors.clear();
    state.reports.clear();
    state.infos.clear();
    clearTimeout(progressHideTimer);
    $("analysis-progress").hidden = true;
    state.displayed = [];
    savedSceneViews.clear();
    state.cameraRevision++;
    $("folder").value = result.folder;
    updateFolderTitle();
    $("search").value = "";
    setText($("track-count"), result.tracks.length);
    await scheduleRender();
    message(result.tracks.length ? `找到 ${result.tracks.length} 首曲目。勾选文件或文件夹，点击「分析所选」。` : "没有找到支持的音频文件，请更换文件夹。");
  } catch (error) {
    message(error.message, "error");
  } finally {
    setBusy(false);
  }
}
const PROGRESS_HIDE_MS = 3000;
let progressHideTimer = 0;
async function analyzeSelected() {
  if (state.busy || !state.selected.size) return;
  const tracks = state.tracks.filter((t) => state.selected.has(t.id));
  state.pending = new Set(tracks.map((t) => t.id));
  state.stopRequested = false;
  state.analyzing = true;
  setBusy(true);
  clearTimeout(progressHideTimer);
  $("analysis-progress").hidden = false;
  $("analysis-meter").max = tracks.length;
  $("analysis-meter").value = 0;
  function progress(snapshot) {
    state.activeIds = new Set(snapshot.active.map(({item}) => item.id));
    state.stopRequested = snapshot.status === "stopping" || snapshot.status === "stopped";
    const label = {idle: "未开始", running: "分析中", stopping: "停止中（等待在途请求）", stopped: "已停止", completed: "分析完成"}[snapshot.status];
    const text = `${label} · 已处理 ${snapshot.completed} / ${snapshot.total} · 成功 ${snapshot.succeeded} · 失败 ${snapshot.failed} · 未启动 ${snapshot.notStarted}`;
    $("analysis-meter").value = snapshot.completed;
    $("analysis-active").replaceChildren();
    for (const {item} of snapshot.active) $("analysis-active").append(element("li", "transfer-path", `${item.relative_path} · 正在处理`));
    if (!snapshot.active.length) $("analysis-active").append(element("li", "", "没有正在处理的曲目。"));
    message(text, snapshot.failed ? "error" : state.analyzing ? "busy" : "");
    updateSelection();
    scheduleLibraryRender();
  }
  state.analysisRun = createAnalysisRun(tracks, state.analysisWorkers, async (track) => {
    try {
      const data = await api(`/api/tracks/${track.id}/analysis`);
      state.reports.set(track.id, data.forensics);
      state.infos.set(track.id, data.info);
      state.errors.delete(track.id);
    } catch (error) {
      state.reports.delete(track.id);
      state.infos.delete(track.id);
      state.errors.set(track.id, error.message);
      throw error;
    } finally { state.pending.delete(track.id); }
  }, progress);
  try { await state.analysisRun.start(); }
  finally {
    state.pending.clear();
    state.activeIds.clear();
    state.analyzing = false;
    setBusy(false);
    progress(state.analysisRun.getSnapshot());
    // U-1: the status line keeps the final counts; the progress box collapses shortly after.
    progressHideTimer = setTimeout(() => { $("analysis-progress").hidden = true; }, PROGRESS_HIDE_MS);
  }
}

async function compare() {
  if (state.busy || !state.selected.size) return;
  const ids = [...state.selected];
  if (ids.length > state.compareLimit) return;
  setBusy(true);
  const results = new Array(ids.length);
  let completed = 0;
  try {
    await runAnalysisQueue(ids, state.analysisWorkers, async (id, i) => {
      const track = state.tracks.find((t) => t.id === id);
      state.activeIds.add(id);
      scheduleLibraryRender();
      message(`正在准备对比 ${completed} / ${ids.length}：${track.name} · 首次读取将覆盖整首音频`, "busy");
      try {
        // The server caches by file size and modification time. Request every
        // comparison so replacing a file cannot silently reuse stale plots.
        const data = await api(`/api/tracks/${id}`);
        state.data.set(id, data);
        state.reports.set(id, data.forensics);
        state.infos.set(id, data.info);
        state.errors.delete(id);
        results[i] = data;
      } catch (error) {
        state.errors.set(id, error.message);
        state.reports.delete(id);
        state.infos.delete(id);
        state.data.delete(id);
      } finally {
        completed++;
        state.activeIds.delete(id);
        scheduleLibraryRender();
      }
    });
    state.displayed = results.filter(Boolean);
    state.hiddenIds.clear();
    state.highlightId = null;
    savedSceneViews.clear();
    state.cameraRevision++;
    // Only retain the active selection in the browser; the server has an LRU.
    for (const id of state.data.keys()) if (!state.selected.has(id)) state.data.delete(id);
    await scheduleRender();
    const count = state.displayed.length;
    const failures = ids.length - count;
    const silent = state.displayed.filter((d) => d.summary.silent).length;
    message(failures ? `${count} 首已显示，${failures} 首分析失败。左侧可查看具体原因，重新生成可重试。` : `已显示 ${count} 首曲目 · 全曲分析 · ${state.mode === "2d" ? "统一坐标与色阶" : "拖动图表旋转视角"}${silent ? ` · ${silent} 首为静音` : ""}`, failures ? "error" : "");
  } catch (error) {
    message(`图表渲染失败：${error.message}。可尝试 2D 模式。`, "error");
  } finally {
    setBusy(false);
  }
}
function setMode(mode) {
  if (state.busy || state.mode === mode) return;
  state.mode = mode;
  savedSceneViews.clear();
  state.cameraRevision++;
  for (const value of ["2d", "3d"]) {
    $(`mode-${value}`).classList.toggle("active", mode === value);
    $(`mode-${value}`).setAttribute("aria-pressed", String(mode === value));
  }
  $("three-controls").hidden = mode !== "3d";
  updateSelection();
  scheduleRender().catch(renderError);
}
const savedSceneViews = new Map();
function currentSceneRevision(mode = state.mode) {
  return `${mode}-${state.cameraRevision}`;
}
function readLiveSceneView(id) {
  try {
    const plot = $(id);
    if (!plot) return null;
    const scene = plot._fullLayout?.scene?._scene;
    const fallback = plot._fullLayout?.scene || plot.layout?.scene || null;
    return LensSection.captureSceneView(scene, fallback);
  } catch {
    return null;
  }
}
function syncSceneView(id) {
  if (state.mode !== "3d") return null;
  const plot = $(id);
  const revision = currentSceneRevision("3d");
  if (!plot?.layout?.scene || plot.layout.uirevision !== revision) return null;
  const view = readLiveSceneView(id);
  if (!view) return null;
  LensSection.applySceneViewToLayout(plot.layout.scene, view);
  savedSceneViews.set(id, {revision, view});
  return view;
}
function resolvePlotSceneView(id, revision, defaultCamera, defaultAspectRatio) {
  const plot = $(id);
  const plotRevision = plot?.layout?.uirevision ?? null;
  const liveView = plotRevision === revision ? readLiveSceneView(id) : null;
  const savedEntry = savedSceneViews.get(id) ?? null;
  if (savedEntry && savedEntry.revision !== revision) savedSceneViews.delete(id);
  return LensSection.resolveSceneView({revision, plotRevision, savedEntry, liveView, defaultCamera, defaultAspectRatio});
}
function commonLayout() {
  return {paper_bgcolor: "#151c21", plot_bgcolor: "#151c21", font: {family: '"Segoe UI", "Microsoft YaHei", sans-serif', color: "#a8b6b0", size: 10}, margin: {l: 65, r: 30, t: 30, b: 55}, showlegend: false, hoverlabel: {bgcolor: "#202b30", font: {color: "#e5ebe7"}}, uirevision: currentSceneRevision(), autosize: true};
}
function axis(title, range) {
  return {title: {text: t(title), font: {size: 11}, standoff: 12}, range, gridcolor: "#2a343a", zerolinecolor: "#39463f", linecolor: "#39463f", tickfont: {size: 10}, automargin: true};
}
// 3D axes without the spike lines that follow the pointer.
function sceneAxis(title, range) { return {...axis(title, range), showspikes: false}; }
function camera() { return {eye: {x: 1.65, y: -2.0, z: 1.15}, projection: {type: "orthographic"}}; }
function ranges() {
  const data = state.displayed;
  const nyquist = Math.max(...data.map((d) => d.info.sample_rate / 2000));
  return {frequency: Number($("frequency-limit").value) ? Math.min(nyquist, Number($("frequency-limit").value)) : nyquist,
    floor: -Number($("db-range").value), relativeTime: $("time-mode").value === "relative",
    time: $("time-mode").value === "relative" ? 100 : Math.max(...data.map((d) => d.info.duration_sec))};
}
function visibilityIcon(visible) {
  const svg = svgNode("svg", {viewBox: "0 0 16 16", width: "15", height: "15", "aria-hidden": "true", focusable: "false"});
  if (visible) {
    svg.append(
      svgNode("path", {d: "M1.5 8s2.4-4 6.5-4 6.5 4 6.5 4-2.4 4-6.5 4-6.5-4-6.5-4Z", fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-linejoin": "round"}),
      svgNode("circle", {cx: "8", cy: "8", r: "2.1", fill: "currentColor"})
    );
  } else {
    svg.append(
      svgNode("path", {d: "M2.1 5.6C3.5 4.4 5.5 3.8 8 3.8c3.6 0 6 2.8 6.5 4.2-.4 1-1.3 2.1-2.5 3M9.8 11.9c-.6.2-1.2.3-1.8.3-3.6 0-6-2.8-6.5-4.2.3-.7.9-1.6 1.7-2.4", fill: "none", stroke: "currentColor", "stroke-width": "1.4", "stroke-linecap": "round"}),
      svgNode("path", {d: "M2.5 2.5l11 11", fill: "none", stroke: "currentColor", "stroke-width": "1.6", "stroke-linecap": "round"})
    );
  }
  return svg;
}
function renderLegendAndSummary() {
  $("legend").replaceChildren();
  $("summary-body").replaceChildren();
  state.displayed.forEach((d, i) => {
    const hidden = state.hiddenIds.has(d.id);
    const item = element("div", "legend-item");
    item.dataset.trackId = d.id;
    item.style.setProperty("--track-color", LensSettings.trackPaletteColor(i));
    item.classList.toggle("is-hidden", hidden);
    item.classList.toggle("is-focused", d.id === state.focusId);
    item.classList.toggle("is-highlighted", !hidden && d.id === state.highlightId);
    // R-3: dedicated visibility toggle controls both spectrum and spectrogram in 2D/3D.
    const toggle = element("button", "legend-toggle");
    toggle.type = "button";
    toggle.setAttribute("aria-pressed", String(!hidden));
    LensI18n.attribute(toggle, "title", hidden ? "在图表中显示此曲目" : "在图表中隐藏此曲目");
    LensI18n.attribute(toggle, "aria-label", `${hidden ? "显示曲目" : "隐藏曲目"}：${d.name}`);
    toggle.append(visibilityIcon(!hidden));
    toggle.addEventListener("click", () => toggleTrackCurve(d.id));
    const label = element("button", "legend-label");
    label.type = "button";
    label.append(element("span", "swatch"));
    // 3D layer numbers are shown apart from the file name, which may carry its own number.
    if (state.mode === "3d") {
      const layer = element("span", "legend-layer", String(i + 1));
      LensI18n.attribute(layer, "title", `曲目层 ${i + 1}`);
      label.append(layer);
    }
    label.append(element("span", "legend-name", shortName(d.name, 60)));
    LensI18n.attribute(label, "title", `${d.name} · 单击在文件列表中定位；Ctrl / Shift + 单击切换勾选`);
    label.addEventListener("mousedown", (event) => { if (event.shiftKey) event.preventDefault(); });
    label.addEventListener("click", (event) => chartTrackClick(d.id, event));
    item.addEventListener("mouseenter", () => {
      if (state.hiddenIds.has(d.id)) return;
      highlightTrack(d.id);
    });
    // R-4: back to the section base (sticky highlight) when there is one, else no highlight.
    item.addEventListener("mouseleave", () => {
      if (state.hiddenIds.has(d.id)) return;
      highlightTrack(sectionState.hoverId);
    });
    item.append(toggle, label);
    $("legend").append(item);
    const swatch = element("span", "swatch");
    swatch.style.background = LensSettings.trackPaletteColor(i);
    const row = document.createElement("tr");
    const name = element("td", "", shortName(d.name, 48));
    name.prepend(swatch.cloneNode());
    name.title = d.name;
    const info = trackInfoFields(d.info, state.tracks.find((track) => track.id === d.id)?.size_bytes);
    row.append(name, ...[info.codec, info.sampleRate, info.bitDepth, info.channels, info.duration, info.bitrate, info.size]
      .map((value) => element("td", "", value)),
      element("td", "", d.summary.silent ? "静音" : `${(d.summary.edge_99_hz / 1000).toFixed(2)} kHz`),
      element("td", "", d.summary.cutoff_hz ? `${(d.summary.cutoff_hz / 1000).toFixed(2)} kHz` : "未检测到"));
    $("summary-body").append(row);
  });
  if (hiddenDisplayedCount(state.displayed, state.hiddenIds) > 0) {
    const showAll = element("button", "secondary-button legend-show-all", "全部显示");
    showAll.type = "button";
    LensI18n.attribute(showAll, "title", "恢复显示全部隐藏曲目");
    showAll.addEventListener("click", showAllDisplayedTracks);
    $("legend").append(showAll);
  }
}
async function drawSpectrum(context) {
  const r = context.ranges;
  const is3d = context.mode === "3d";
  const traces = context.data.map((d, i) => {
    const basic = {name: escapePlotText(shortName(d.name, 65)), meta: d.id, x: d.spectrum.frequency_khz, line: {color: LensSettings.trackPaletteColor(i), width: spectrumLineWidth(is3d)}, mode: "lines", connectgaps: false,
      visible: state.hiddenIds.has(d.id) ? false : true};
    // R-4: no hover label in 3D; hover events still drive the fallback when camera internals are missing.
    if (is3d) return {...basic, type: "scatter3d", y: d.spectrum.frequency_khz.map(() => i + 1), z: d.spectrum.relative_db, hoverinfo: "none"};
    return {...basic, type: "scatter", y: d.spectrum.relative_db, hovertemplate: "%{x:.3f} kHz<br>%{y:.1f} dB<extra>%{fullData.name}</extra>"};
  });
  const layout = commonLayout();
  if (is3d) {
    const view = resolvePlotSceneView("spectrum-plot", layout.uirevision, camera(), {x: 1.8, y: context.gap, z: .85});
    layout.scene = {xaxis: sceneAxis("Frequency (kHz)", [0, r.frequency]), yaxis: {...sceneAxis("曲目", [.5, context.data.length + .5]), tickvals: context.data.map((_, i) => i + 1), ticktext: context.data.map((d) => escapePlotText(shortName(d.name, 16)))}, zaxis: sceneAxis("Relative magnitude (dB)", [r.floor, 0]), camera: view.camera, aspectmode: "manual", aspectratio: view.aspectratio, bgcolor: "#151c21"};
    layout.margin = {l: 10, r: 10, t: 5, b: 10};
    prepareSection(context);
  } else {
    savedSceneViews.delete("spectrum-plot");
    layout.xaxis = axis("Frequency (kHz)", [0, r.frequency]);
    layout.yaxis = axis("Relative magnitude (dB)", [r.floor, 3]);
    layout.hovermode = "closest";
    layout.dragmode = "pan";
  }
  if (!is3d) prepareSection(null);
  $("spectrum-plot").style.height = `${LensLayout.getSpectrumHeight(state.layout, context.mode)}px`;
  await Plotly.react("spectrum-plot", traces, layout, plotConfig);
  updateSplitterAria();
  if (is3d) {
    trimFutureCamera("spectrum-plot");
    syncSceneView("spectrum-plot");
  }
  bindChartClicks("spectrum-plot");
  bindSpectrumSection();
  if (state.highlightId) applySpectrumHighlight();
}
// Peak aggregation for 3D, with no interpolation across missing buckets.
function reduceHeatmap(d, maxRows = 129, maxColumns = 128) {
  const source = d.spectrogram;
  const rows = source.frequency_khz.length, columns = source.time_sec.length;
  const rowStep = Math.ceil(rows / maxRows), columnStep = Math.ceil(columns / maxColumns);
  const z = [], frequencies = [], times = [];
  for (let c = 0; c < columns; c += columnStep) {
    const end = Math.min(columns, c + columnStep) - 1;
    times.push((source.time_sec[c] + source.time_sec[end]) / 2);
  }
  for (let row = 0; row < rows; row += rowStep) {
    const end = Math.min(rows, row + rowStep) - 1;
    frequencies.push((source.frequency_khz[row] + source.frequency_khz[end]) / 2);
    const values = [];
    for (let c = 0; c < columns; c += columnStep) {
      let peak = null;
      for (let y = row; y <= end; y++) for (let x = c; x < Math.min(columns, c + columnStep); x++) {
        const v = source.relative_db[y][x];
        if (v !== null && (peak === null || v > peak)) peak = v;
      }
      values.push(peak);
    }
    z.push(values);
  }
  return {frequency_khz: frequencies, time_sec: times, relative_db: z};
}
async function drawSpectrogram(context) {
  const r = context.ranges, is3d = context.mode === "3d", count = context.data.length;
  const layout = commonLayout(), traces = [];
  const timeTitle = r.relativeTime ? "Track progress (%)" : "Time (s)";
  const mobile = $("spectrogram-plot").clientWidth < 620;
  const visibleItems = is3d ? null : visibleDisplayedTracks(context.data, state.hiddenIds);
  const grid = is3d ? null : LensSettings.spectrogramGridLayout(visibleItems.length, {mobile});
  const colorbar = {title: {text: "dB", side: "top"}, thickness: 9, len: .92, outlinewidth: 0, tickfont: {size: 9}, x: 1.015};
  if (is3d) {
    const colorbarIndex = firstVisibleTrackIndex(context.data, state.hiddenIds);
    const view = resolvePlotSceneView("spectrogram-plot", layout.uirevision, camera(), {x: 1.8, y: 1.1, z: context.gap});
    layout.scene = {xaxis: sceneAxis(timeTitle, [0, r.time]), yaxis: sceneAxis("Frequency (kHz)", [0, r.frequency]), zaxis: {...sceneAxis("曲目层", [.7, count + .35]), tickvals: context.data.map((_, i) => i + 1), ticktext: context.data.map((_, i) => t(`曲目 ${i + 1}`))}, camera: view.camera, aspectmode: "manual", aspectratio: view.aspectratio, bgcolor: "#151c21"};
    layout.margin = {l: 10, r: 55, t: 10, b: 15};
    context.data.forEach((d, i) => {
      const s = reduceHeatmap(d);
      const times = s.time_sec.map((v) => r.relativeTime ? v / d.info.duration_sec * 100 : v);
      const name = escapePlotText(shortName(d.name, 60));
      traces.push({type: "surface", name, meta: d.id, visible: !state.hiddenIds.has(d.id), x: times, y: s.frequency_khz,
        z: s.relative_db.map((row) => row.map((v) => v === null ? null : i + 1)), surfacecolor: s.relative_db,
        colorscale, cmin: r.floor, cmax: 0, showscale: i === colorbarIndex, colorbar,
        opacity: context.opacity, connectgaps: false,
        lighting: {ambient: 1, diffuse: 0, specular: 0, roughness: 1, fresnel: 0},
        // R-4: no hover label or pointer-following contour lines in 3D; clicks still focus the track.
        hoverinfo: "none", contours: {x: {highlight: false}, y: {highlight: false}, z: {highlight: false}}});
    });
  } else {
    savedSceneViews.delete("spectrogram-plot");
    layout.annotations = [];
    layout.margin = {l: 60, r: 66, t: 45, b: 55};
    layout.coloraxis = {colorscale, cmin: r.floor, cmax: 0, colorbar};
    layout.dragmode = "pan";
    visibleItems.forEach(({track: d, index: origIndex}, vIdx) => {
      const s = d.spectrogram;
      const times = s.time_sec.map((v) => r.relativeTime ? v / d.info.duration_sec * 100 : v);
      const name = escapePlotText(shortName(d.name, 60));
      const suffix = vIdx === 0 ? "" : String(vIdx + 1);
      const cell = grid.cells[vIdx];
      // U-10: axis titles only on the left column (y) and on the lowest subplot of each column (x).
      layout[`xaxis${suffix}`] = {...axis(cell.isBottom ? timeTitle : "", [0, r.time]), domain: cell.xDomain, anchor: `y${suffix}`, ...(vIdx ? {matches: "x"} : {})};
      layout[`yaxis${suffix}`] = {...axis(cell.isLeft ? "Frequency (kHz)" : "", [0, r.frequency]), domain: cell.yDomain, anchor: `x${suffix}`, ...(vIdx ? {matches: "y"} : {})};
      layout.annotations.push({text: escapePlotText(shortName(d.name, mobile ? 36 : 32)), x: cell.titleX, y: cell.titleY, xref: "paper", yref: "paper", xanchor: "left", yanchor: "bottom", showarrow: false, font: {size: 10, color: LensSettings.trackPaletteColor(origIndex)}});
      traces.push({type: "heatmap", name, meta: d.id, x: times, y: s.frequency_khz, z: s.relative_db,
        xaxis: `x${suffix}`, yaxis: `y${suffix}`, coloraxis: "coloraxis", zsmooth: false, connectgaps: false, hoverongaps: false,
        hovertemplate: `%{x:.2f} ${r.relativeTime ? "%" : "s"}<br>%{y:.2f} kHz<br>%{z:.0f} dB<extra>${name}</extra>`});
    });
  }
  const defaultHeight = is3d ? LensLayout.SPECTROGRAM_DEFAULT_3D : grid.plotHeight;
  $("spectrogram-plot").style.height = `${LensLayout.getSpectrogramHeight(state.layout, context.mode, defaultHeight)}px`;
  await Plotly.react("spectrogram-plot", traces, layout, plotConfig);
  updateSplitterAria();
  if (is3d) {
    trimFutureCamera("spectrogram-plot");
    syncSceneView("spectrogram-plot");
  }
  bindChartClicks("spectrogram-plot");
}
// R-3: chart clicks focus a track. Plotly.purge drops gd.on listeners, so the flag is reset there.
const chartModifiers = {ctrlKey: false, metaKey: false, shiftKey: false};
function bindChartClicks(id) {
  const plot = $(id);
  if (plot.lensClickBound) return;
  plot.lensClickBound = true;
  plot.on("plotly_click", (event) => {
    const point = event?.points?.[0];
    if (!point) return;
    // R-4: 3D spectrum clicks are handled by the DOM click listener (see bindSpectrumSection).
    if (id === "spectrum-plot" && state.mode === "3d") return;
    const trackId = point.data?.meta ?? state.displayed[point.curveNumber]?.id;
    // 3D clicks carry no DOM event, so fall back to the modifiers of the last pointer press.
    chartTrackClick(trackId, event.event || chartModifiers);
  });
  // Sync live 3D camera & orthographic zoom back into gd.layout so subsequent restyles/reacts
  // never snap back to a stale layout object left over from Plotly gl3d's initial closure.
  plot.on("plotly_relayout", () => {
    if (state.mode === "3d") syncSceneView(id);
  });
}
const pressedPlots = new Set();
for (const id of ["spectrum-plot", "spectrogram-plot"]) {
  $(id).addEventListener("pointerdown", (event) => {
    for (const key of Object.keys(chartModifiers)) chartModifiers[key] = event[key];
    // A press may start a 3D rotation: drop the camera lock left by earlier restyles, and hold
    // section/highlight restyles (each one would lock the camera again) until the button is up.
    trimFutureCamera(id);
    pressedPlots.add(id);
    if (id === "spectrum-plot") holdSectionUpdates();
  }, true);
}
function releasePressedPlots() {
  if (pressedPlots.size) {
    const ids = [...pressedPlots];
    pressedPlots.clear();
    if (state.mode === "3d") {
      for (const id of ids) syncSceneView(id);
    }
  }
  releaseSectionUpdates();
}
for (const type of ["pointerup", "pointercancel"]) window.addEventListener(type, releasePressedPlots, true);
window.addEventListener("blur", releasePressedPlots);
// Plotly gl3d drag-delay workaround: each restyle/react queues a camera keyframe 500 ms ahead and
// rotation input before it is dropped. Removes those future keyframes (Plotly internals; missing
// pieces leave the camera untouched). See LensSection.trimFutureCameraKeyframes.
function trimFutureCamera(id) {
  try {
    const plot = $(id);
    const active = plot?._fullLayout?.scene?._scene?.camera?.view?._active;
    if (active) LensSection.trimFutureCameraKeyframes(active, performance.now());
  } catch { /* Internals changed: keep Plotly's own behaviour. */ }
}
function trackColor(id) {
  const index = state.displayed.findIndex((d) => d.id === id);
  return index >= 0 ? LensSettings.trackPaletteColor(index) : "var(--accent)";
}
// Click on a chart curve or legend item: always focus; Ctrl/Cmd/Shift also toggles the selection.
function chartTrackClick(id, modifiers) {
  if (!state.tracks.some((track) => track.id === id)) return;
  const toggled = !state.busy && applyChartClick(state.selected, id, modifiers);
  focusTrack(id);
  if (toggled) updateSelection();
}
function focusTrack(id) {
  const track = state.tracks.find((item) => item.id === id);
  if (!track) return;
  state.focusId = id;
  for (const key of folderKeysFor(track.relative_path)) state.expandedFolders.add(key);
  renderLibrary();
  for (const item of $("legend").querySelectorAll(".legend-item")) item.classList.toggle("is-focused", item.dataset.trackId === id);
  const row = $("track-list").querySelector(`.track-row[data-track-id="${CSS.escape(id)}"]`);
  if (row) row.scrollIntoView({block: "nearest", inline: "nearest"});
  reportHiddenFocus();
}
let focusHint = null;
function reportHiddenFocus() {
  const track = state.tracks.find((item) => item.id === state.focusId);
  if (track && !trackMatchesQuery(track, $("search").value)) {
    focusHint = `焦点曲目「${track.name}」被搜索过滤，清空搜索后可在列表中看到。`;
    message(focusHint);
  } else if (focusHint) {
    // Drop the hint once the focused track is listed again, unless another message replaced it.
    if ($("status").firstChild?.lensSource === focusHint) message("");
    focusHint = null;
  }
}
// R-3 (v0.5.0): legend switch hides or shows one track across both 2D/3D spectrum and spectrogram.
function toggleTrackCurve(id) {
  if (state.hiddenIds.has(id)) {
    state.hiddenIds.delete(id);
  } else {
    state.hiddenIds.add(id);
    if (state.highlightId === id) state.highlightId = null;
    if (sectionState.hoverId === id || sectionState.ids[sectionState.baseIndex] === id) {
      sectionState.hoverId = null;
      sectionState.baseIndex = -1;
      sectionState.key = null;
      sectionState.section = null;
      sectionState.fallbackPick = null;
    }
  }
  scheduleRender().catch(renderError);
}
function showAllDisplayedTracks() {
  if (!state.hiddenIds.size) return;
  state.hiddenIds.clear();
  scheduleRender().catch(renderError);
}
function spectrumLineWidth(is3d) { return is3d ? 3 : 1.5; }
// Reusable highlight: emphasises one visible track in the legend and on the 2D/3D spectrum
// (thicker line, other lines faded). Hidden or missing tracks resolve to null so visible curves
// are never dimmed. highlightTrack(null) restores everything.
function highlightTrack(id) {
  const next = effectiveHighlightId(id, state.displayed.map((d) => d.id), state.hiddenIds);
  if (state.highlightId === next) return;
  state.highlightId = next;
  for (const item of $("legend").querySelectorAll(".legend-item")) item.classList.toggle("is-highlighted", item.dataset.trackId === state.highlightId);
  applySpectrumHighlight();
}
function applySpectrumHighlight() {
  const plot = $("spectrum-plot");
  if (!plot.data?.length) return;
  const indices = plot.data.map((_, i) => i);
  const ids = plot.data.map((trace) => trace.meta);
  const activeId = effectiveHighlightId(state.highlightId, ids, state.hiddenIds);
  const {widths, opacities} = highlightStyles(ids, activeId, spectrumLineWidth(state.mode === "3d"));
  const is3d = state.mode === "3d";
  if (is3d) syncSceneView("spectrum-plot");
  Plotly.restyle(plot, {"line.width": widths, opacity: opacities}, indices).catch(() => {}).finally(() => {
    if (is3d) trimFutureCamera("spectrum-plot");
  });
}
// R-4: 3D spectrum frequency section. The pointer position is projected back onto the
// Frequency axis with the scene camera (Plotly internals), so the section follows the pointer
// anywhere in the scene and after rotation. Without those internals the section falls back to
// the x of the hovered curve point. Section math lives in section-model.js.
// Owner decision 2026-12-03: every track is compared with the base, the highlighted curve under
// the pointer; off the curves the last base stays (sticky). The section is drawn in an SVG overlay
// through the camera projection, so the gl3d scene is never restyled for it.
const SECTION_HIT_PX = 8; // Hover highlight and 3D click pick a curve within this many pixels.
const SECTION_STEPS = 2000; // f is quantized to 1/2000 of the axis; an unchanged step is not redrawn.
const SECTION_BASE_MODE = "sticky";
const SVG_NS = "http://www.w3.org/2000/svg";
const sectionState = {ids: [], curves: [], count: 0, xMax: 0, floor: 0, baseIndex: -1, key: null, section: null,
  pointer: null, frame: 0, overlayFrame: 0, overlayStill: 0, overlaySignature: "", hoverId: null, warned: false, down: null, fallbackPick: null, updates: 0, pressed: false};
// Resets the section for a new 3D spectrum, or for 2D (context null). The base is cleared too.
function prepareSection(context) {
  const is3d = Boolean(context);
  $("section-readout").hidden = !is3d;
  // The plot is about to be replaced with plain styles: drop the base highlight without a restyle.
  if (sectionState.hoverId && state.highlightId === sectionState.hoverId) {
    state.highlightId = null;
    for (const item of $("legend").querySelectorAll(".legend-item")) item.classList.remove("is-highlighted");
  }
  Object.assign(sectionState, {key: null, section: null, hoverId: null, fallbackPick: null, baseIndex: -1});
  if (!is3d) {
    Object.assign(sectionState, {ids: [], curves: [], count: 0});
    drawSectionOverlay();
    return;
  }
  Object.assign(sectionState, {ids: context.data.map((d) => d.id), count: context.data.length,
    curves: context.data.map((d) => state.hiddenIds.has(d.id) ? null : {frequencies: d.spectrum.frequency_khz, values: d.spectrum.relative_db}),
    xMax: context.ranges.frequency, floor: context.ranges.floor});
  renderSectionReadout(null);
  drawSectionOverlay();
  if (sectionState.pointer) scheduleSectionFrame();
}
// Plotly internals used for the projection. Any missing piece disables the projection path.
function spectrumSceneInternals(plot) {
  const scene = plot?._fullLayout?.scene?._scene;
  const glplot = scene?.glplot;
  return glplot ? {cameraParams: glplot.cameraParams, dataScale: scene.dataScale, canvas: glplot.canvas} : null;
}
function spectrumProjector() {
  try {
    const internals = spectrumSceneInternals($("spectrum-plot"));
    const rect = internals?.canvas?.getBoundingClientRect?.();
    const projector = rect ? LensSection.makeProjector(internals.cameraParams, internals.dataScale, rect.width, rect.height) : null;
    if (projector) return {projector, rect};
  } catch { /* Treated as unavailable below. */ }
  if (!sectionState.warned) {
    sectionState.warned = true;
    console.warn("Lossless Lens: Plotly 3D camera internals are unavailable; the frequency section follows hovered curve points only, without the overlay.");
  }
  return null;
}
function scheduleSectionFrame() {
  if (!sectionState.pressed && !sectionState.frame) sectionState.frame = requestAnimationFrame(sectionFrame);
}
// While a button is held over the 3D spectrum the section stays at its current f and no highlight
// restyle runs; following resumes with the next mousemove after release. The overlay keeps being
// redrawn for the new camera (see scheduleOverlayRedraw).
function holdSectionUpdates() {
  sectionState.pressed = true;
  if (sectionState.frame) cancelAnimationFrame(sectionState.frame);
  sectionState.frame = 0;
}
function releaseSectionUpdates() {
  if (!sectionState.pressed) return;
  sectionState.pressed = false;
  pressedPlots.delete("spectrum-plot");
  if (state.mode === "3d") syncSceneView("spectrum-plot");
  // The pointer left the plot during the press: clear the section as mouseleave would have.
  if (!sectionState.pointer) scheduleSectionFrame();
}
function nextSectionBase(hitIndex) {
  return LensSection.selectBase({hitIndex, previous: sectionState.baseIndex, inside: Boolean(sectionState.pointer),
    mode: SECTION_BASE_MODE, curves: sectionState.curves});
}
function sectionFrame() {
  sectionState.frame = 0;
  if (sectionState.pressed || !sectionState.count || state.mode !== "3d") return;
  // A render in progress replaces the plot; try again afterwards.
  if (renderPromise) { scheduleSectionFrame(); return; }
  const pointer = sectionState.pointer;
  if (!pointer) { setSectionBase(-1); showSection(null); return; }
  const found = spectrumProjector();
  if (!found) {
    // Fallback: apply the curve and x recorded by plotly_hover here, outside Plotly's event
    // (a restyle inside it breaks Plotly's redraw). Moving well away from that point keeps the
    // base (sticky) but forgets the pick.
    const pick = sectionState.fallbackPick;
    if (pick?.pending) {
      pick.pending = false;
      setSectionBase(nextSectionBase(sectionState.ids.indexOf(pick.id)));
      if (Number.isFinite(pick.f)) showSection(pick.f);
    } else if (pick && Math.hypot(pointer.x - pick.x, pointer.y - pick.y) > 2 * SECTION_HIT_PX) {
      sectionState.fallbackPick = null;
      setSectionBase(nextSectionBase(-1));
      if (sectionState.section) showSection(sectionState.section.f);
    }
    return;
  }
  const px = pointer.x - found.rect.left, py = pointer.y - found.rect.top;
  // On a curve the section goes through the pointed point; elsewhere the middle layer plane is
  // used. f is clamped to the axis range, so the section always follows the pointer.
  const {f, hit} = LensSection.pointerFrequency(found.projector, sectionState.curves, px, py,
    {floor: sectionState.floor, xMax: sectionState.xMax, hitPx: SECTION_HIT_PX});
  setSectionBase(nextSectionBase(hit ? hit.index : -1));
  if (f !== null) showSection(f);
}
// The base curve is highlighted through the shared legend highlight (R-3 / U-3).
function setSectionBase(index) {
  const candidateId = index >= 0 ? sectionState.ids[index] ?? null : null;
  const valid = index >= 0 && Boolean(sectionState.curves[index]) && Boolean(candidateId) && !state.hiddenIds.has(candidateId);
  const nextIndex = valid ? index : -1;
  sectionState.baseIndex = nextIndex;
  const id = valid ? candidateId : null;
  if (sectionState.hoverId === id) return;
  const previous = sectionState.hoverId;
  sectionState.hoverId = id;
  if (id) highlightTrack(id);
  else if (previous && state.highlightId === previous) highlightTrack(null);
}
function showSection(f) {
  const step = f === null ? null : Math.round(f / sectionState.xMax * SECTION_STEPS);
  const key = step === null ? null : `${step}|${sectionState.baseIndex}`;
  if (key === sectionState.key) return;
  sectionState.key = key;
  sectionState.section = step === null ? null
    : LensSection.computeBaseSection(sectionState.curves, step * sectionState.xMax / SECTION_STEPS, sectionState.baseIndex);
  renderSectionReadout(sectionState.section);
  drawSectionOverlay();
  sectionState.updates++;
}
function svgNode(tag, attributes) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  return node;
}
// Position plane, base dB line, stems and points, projected with the current camera. Always on
// top of the scene (no depth), hence the faint plane and the outlined points (workspace.css).
function drawSectionOverlay() {
  const overlay = $("section-overlay");
  const section = state.mode === "3d" && sectionState.count ? sectionState.section : null;
  const geometry = LensSection.sectionOverlayGeometry(section, sectionState.floor);
  const found = geometry && spectrumProjector();
  if (!found) { overlay.replaceChildren(); return; }
  const stage = overlay.getBoundingClientRect();
  const offsetX = found.rect.left - stage.left, offsetY = found.rect.top - stage.top;
  const at = ([x, y, z]) => {
    const [sx, sy] = found.projector.toScreen(x, y, z);
    return [Math.round((sx + offsetX) * 10) / 10, Math.round((sy + offsetY) * 10) / 10];
  };
  const line = (from, to, className) => {
    const [a, b] = [at(from), at(to)];
    return svgNode("line", {class: className, x1: a[0], y1: a[1], x2: b[0], y2: b[1]});
  };
  const planePts = geometry.plane.map((point) => at(point));
  const nodes = [svgNode("polygon", {class: "section-plane", points: planePts.map((point) => point.join(",")).join(" ")})];
  if (geometry.baseLine) nodes.push(line(...geometry.baseLine, "section-base-line"));
  for (const stem of geometry.stems) nodes.push(line(stem.from, stem.to, `section-stem is-${stem.kind}`));
  for (const point of geometry.points) {
    const [cx, cy] = at(point.at);
    nodes.push(svgNode("circle", {class: `section-point is-${point.kind}`, cx, cy, r: point.kind === "base" ? 5.5 : 4}));
  }
  // R-5 (v0.5.0): render corner frequency badge last so lines/stems never cross over the text.
  const freqLabel = LensSection.formatSectionFrequency(section.f);
  const badge = LensSection.sectionFrequencyBadgeLayout(planePts, freqLabel, stage.width, stage.height);
  if (badge) {
    const group = svgNode("g", {class: "section-freq-badge"});
    const labelNode = svgNode("text", {x: badge.textX, y: badge.textY, "text-anchor": "middle", "dominant-baseline": "central"});
    labelNode.textContent = badge.label;
    group.append(svgNode("rect", {x: badge.x, y: badge.y, width: badge.width, height: badge.height}), labelNode);
    nodes.push(group);
  }
  overlay.replaceChildren(...nodes);
}
// Rotation, zoom and resizes move the projection: redraw once per frame with the new camera.
// The gl3d camera keeps easing for a few frames after the last relayout event, so frames go on
// until the camera has been still for OVERLAY_SETTLE_FRAMES in a row.
const OVERLAY_SETTLE_FRAMES = 3;
function overlayCameraSignature() {
  try {
    const internals = spectrumSceneInternals($("spectrum-plot"));
    const params = internals?.cameraParams;
    const rect = internals?.canvas?.getBoundingClientRect?.();
    return params ? [params.view, params.projection, params.model].map((m) => Array.prototype.join.call(m ?? [], ",")).join("|") + `|${rect?.left},${rect?.top},${rect?.width},${rect?.height}` : "";
  } catch { return ""; }
}
function scheduleOverlayRedraw() {
  if (!sectionState.section) return;
  sectionState.overlayStill = 0;
  if (sectionState.overlayFrame) return;
  const step = () => {
    sectionState.overlayFrame = 0;
    if (!sectionState.section) return;
    const signature = overlayCameraSignature();
    if (signature !== sectionState.overlaySignature) {
      sectionState.overlaySignature = signature;
      sectionState.overlayStill = 0;
      drawSectionOverlay();
    } else sectionState.overlayStill++;
    if (sectionState.overlayStill < OVERLAY_SETTLE_FRAMES) sectionState.overlayFrame = requestAnimationFrame(step);
  };
  sectionState.overlayFrame = requestAnimationFrame(step);
}
function renderSectionReadout(section) {
  const box = $("section-values");
  if (!section) {
    const hint = element("span", "section-hint");
    setText(hint, "在 3D 频谱上移动鼠标查看截面；指向一条曲线即以它为基准。");
    box.replaceChildren(hint);
    return;
  }
  const nodes = [element("span", "section-frequency", `f = ${section.f.toFixed(3)} kHz`)];
  const nameOf = (i) => state.displayed.find((item) => item.id === sectionState.ids[i])?.name ?? "";
  if (section.baseIndex < 0) nodes.push(element("span", "section-hint", "未选基准：指向一条曲线"));
  else {
    const base = element("span", "section-base", `基准：${shortName(nameOf(section.baseIndex), 24)}`);
    base.style.setProperty("--track-color", LensSettings.trackPaletteColor(section.baseIndex));
    base.title = nameOf(section.baseIndex);
    nodes.push(base);
    if (section.baseValue === null) nodes.push(element("span", "section-hint", "基准曲线在此频率无值（高于其 Nyquist），不作比较"));
  }
  const words = {up: "高于基准", down: "低于基准", flat: "接近基准"};
  section.values.forEach((value, i) => {
    const kind = section.kinds[i];
    const cell = element("span", `section-track${value === null ? " is-missing" : ""}${i === section.baseIndex ? " is-base" : ""}`);
    cell.style.setProperty("--track-color", LensSettings.trackPaletteColor(i));
    cell.title = nameOf(i);
    const db = element("span", "section-db", value === null ? "—" : `${value.toFixed(1)} dB`);
    if (value === null) LensI18n.attribute(db, "title", sectionState.curves[i] ? "高于 Nyquist" : "曲线已隐藏");
    cell.append(element("span", "legend-layer", String(i + 1)), element("span", "section-track-name", shortName(nameOf(i), 18)), db);
    if (i === section.baseIndex) cell.append(element("span", "section-delta is-base", "基准"));
    else if (section.deltas[i] !== null) {
      const delta = element("span", `section-delta is-${kind}`, `Δ ${section.deltas[i] > 0 ? "+" : ""}${section.deltas[i].toFixed(2)}`);
      LensI18n.attribute(delta, "title", words[kind]);
      cell.append(delta);
    }
    nodes.push(cell);
  });
  box.replaceChildren(...nodes);
}
// DOM listeners survive Plotly.react/purge; the Plotly event bindings are restored per plot.
function bindSpectrumSection() {
  const plot = $("spectrum-plot");
  if (plot.lensSectionBound) return;
  plot.lensSectionBound = true;
  plot.on("plotly_hover", (event) => {
    if (state.mode !== "3d" || !sectionState.count || spectrumProjector()) return;
    const point = event?.points?.[0];
    if (!point || point.curveNumber >= sectionState.count) return;
    const id = sectionState.ids[point.curveNumber] ?? null;
    const pointer = sectionState.pointer;
    // Only record here; sectionFrame applies it in the next animation frame (no restyle inside
    // Plotly's own hover event).
    if (!id || !pointer) return;
    sectionState.fallbackPick = {id, f: point.x, x: pointer.x, y: pointer.y, pending: true};
    scheduleSectionFrame();
  });
  // No plotly_unhover handling: sectionFrame forgets the fallback pick instead.
  plot.on("plotly_relayouting", scheduleOverlayRedraw);
  plot.on("plotly_relayout", scheduleOverlayRedraw);
}
{
  const plot = $("spectrum-plot");
  plot.addEventListener("mousemove", (event) => {
    if (state.mode !== "3d" || !sectionState.count) return;
    if (event.buttons) return; // Rotating or panning: the camera is changing.
    releaseSectionUpdates(); // In case the release happened where no pointerup reached us.
    sectionState.pointer = {x: event.clientX, y: event.clientY};
    scheduleSectionFrame();
  });
  plot.addEventListener("mouseleave", () => {
    sectionState.pointer = null;
    scheduleSectionFrame();
  });
  plot.addEventListener("wheel", scheduleOverlayRedraw, {passive: true});
  if (typeof ResizeObserver === "function") new ResizeObserver(scheduleOverlayRedraw).observe(plot);
  plot.addEventListener("pointerdown", (event) => { sectionState.down = {x: event.clientX, y: event.clientY}; }, true);
  // 3D click: the nearest curve within SECTION_HIT_PX, as R-3 clicks (plain focuses; Ctrl/Shift toggles).
  // Plotly's own plotly_click is ignored for the 3D spectrum (see bindChartClicks).
  plot.addEventListener("click", (event) => {
    if (state.mode !== "3d" || !sectionState.count) return;
    const down = sectionState.down;
    if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > 4) return; // A drag, not a click.
    const found = spectrumProjector();
    if (found) {
      const hit = LensSection.nearestCurve(found.projector, sectionState.curves, event.clientX - found.rect.left, event.clientY - found.rect.top, SECTION_HIT_PX, sectionState.xMax);
      if (hit) chartTrackClick(sectionState.ids[hit.index], event);
      return;
    }
    // Fallback: the curve Plotly last reported under the pointer, if the click is near that spot.
    const pick = sectionState.fallbackPick;
    if (pick && Math.hypot(event.clientX - pick.x, event.clientY - pick.y) <= SECTION_HIT_PX) chartTrackClick(pick.id, event);
  });
}
function purgeCharts() {
  prepareSection(null);
  for (const id of ["spectrum-plot", "spectrogram-plot"]) {
    Plotly.purge(id);
    $(id).lensClickBound = false;
    $(id).lensSectionBound = false;
  }
}
function updateExportButtons() {
  const noVisible = !state.displayed.length || allTracksHidden(state.displayed, state.hiddenIds);
  for (const id of ["export-spectrum", "export-spectrogram"]) {
    const button = $(id);
    button.disabled = noVisible;
    if (noVisible && state.displayed.length) LensI18n.attribute(button, "title", "当前图表曲目已全部隐藏，无法导出");
    else button.removeAttribute("title");
  }
}
async function scheduleRender() {
  renderPending = true;
  if (renderPromise) return renderPromise;
  // All callers await the same completion; each frame keeps one data snapshot.
  renderPromise = Promise.resolve().then(async () => {
    while (renderPending) {
      renderPending = false;
      const hasData = state.displayed.length > 0;
      const allHidden = allTracksHidden(state.displayed, state.hiddenIds);
      $("charts").hidden = !hasData;
      $("empty-state").hidden = hasData;
      $("spectrum-stage").hidden = !hasData || allHidden;
      $("splitter-spectrum").hidden = !hasData || allHidden;
      $("spectrum-empty").hidden = !hasData || !allHidden;
      $("spectrogram-plot").hidden = !hasData || allHidden;
      $("splitter-spectrogram").hidden = !hasData || allHidden;
      $("spectrogram-empty").hidden = !hasData || !allHidden;
      setText($("spectrogram-caption"), state.mode === "3d"
        ? "Frequency — Time · 高度代表曲目层，颜色代表相对功率"
        : "Frequency — Time · 相同频率、时间范围与色阶");
      renderLegendAndSummary();
      updateExportButtons();
      if (hasData && !allHidden) {
        const context = {data: [...state.displayed], mode: state.mode,
          ranges: ranges(), gap: Number($("layer-gap").value), opacity: Number($("opacity").value)};
        await drawSpectrum(context);
        await drawSpectrogram(context);
      } else {
        if (hasData && allHidden && state.mode === "3d") {
          syncSceneView("spectrum-plot");
          syncSceneView("spectrogram-plot");
        } else if (!hasData) {
          savedSceneViews.clear();
        }
        purgeCharts();
      }
    }
  }).finally(() => { renderPromise = null; });
  return renderPromise;
}
function renderError(error) { message(`图表渲染失败：${error.message}。请尝试切换 2D。`, "error"); }
async function exportChart(id, filename) {
  if (!state.displayed.length || allTracksHidden(state.displayed, state.hiddenIds)) return;
  const button = id === "spectrum-plot" ? $("export-spectrum") : $("export-spectrogram");
  button.disabled = true;
  setText(button, "生成 PNG…");
  try {
    if (renderPromise) await renderPromise;
    if (!state.displayed.length || allTracksHidden(state.displayed, state.hiddenIds)) return;
    const plot = $(id);
    const liveView = state.mode === "3d" ? syncSceneView(id) : null;
    // Export an independent figure with identifying legends. The live camera
    // and zoom are retained, and the user's active plot is not changed.
    const layout = {...plot.layout, showlegend: true,
      title: {text: `${id === "spectrum-plot" ? "Frequency spectrum" : "Spectrogram"} · ${state.mode.toUpperCase()} · per-track relative dB`, font: {size: 18}, x: .5, y: .99, xanchor: "center", yanchor: "top"},
      margin: {...plot.layout.margin, t: 100, b: 160},
      legend: {orientation: "h", y: -.18, x: 0, font: {size: 11}}};
    if (layout.scene) {
      layout.scene = {...layout.scene};
      LensSection.applySceneViewToLayout(layout.scene, liveView);
      if (!layout.scene.camera && plot._fullLayout?.scene?.camera) layout.scene.camera = plot._fullLayout.scene.camera;
    }
    // The R-4 section overlay is an SVG beside the plot, so it is not part of the exported figure.
    const figure = {data: plot.data.map((trace) => ({...trace, showlegend: true})), layout};
    const url = await Plotly.toImage(figure, {format: "png", width: 1600, height: Math.max(850, plot.clientHeight * 1.4 + 180), scale: 1});
    $("export-image").src = url;
    $("export-download").href = url;
    $("export-download").download = `${filename}.png`;
    setText($("export-title"), `${id === "spectrum-plot" ? "频谱" : "时频图"} · PNG 预览`);
    $("export-dialog").showModal();
  } catch (error) { message(`导出失败：${error.message}`, "error"); }
  finally { setText(button, "导出 PNG ↓"); updateExportButtons(); }
}
$("interface-language").addEventListener("change", () => {
  LensI18n.setLanguage($("interface-language").value);
  renderLibrary();
  scheduleRender().catch(renderError);
});
$("scan-form").addEventListener("submit", (event) => { event.preventDefault(); scan(); });
// U-11: long folder paths are cut off in the input; hovering shows the full path.
function updateFolderTitle() { LensI18n.attribute($("folder"), "title", $("folder").value); }
$("folder").addEventListener("input", updateFolderTitle);
$("search").addEventListener("input", () => {
  renderLibrary();
  reportHiddenFocus();
});
$("view-tree").addEventListener("click", () => setLibraryView("tree"));
$("view-list").addEventListener("click", () => setLibraryView("list"));
$("expand-folders").addEventListener("click", () => {
  function visit(node) { for (const child of node.folders.values()) { state.expandedFolders.add(child.key); visit(child); } }
  visit(makeTree(state.tracks));
  renderLibrary();
});
$("collapse-folders").addEventListener("click", () => {
  state.expandedFolders.clear();
  $("search").value = "";
  renderLibrary();
});
$("clear-selection").addEventListener("click", () => {
  if (state.busy) return;
  clearSelection(state.selected);
  renderLibrary();
  updateSelection();
  message("已清空选择，当前图表仍显示上一次对比结果。勾选曲目后可重新生成。");
});
$("invert-selection").addEventListener("click", () => {
  if (state.busy) return;
  invertSelection(state.tracks.map(track => track.id), state.selected);
  renderLibrary();
});
$("preview-transfer").addEventListener("click", previewTransfer);
$("select-all").addEventListener("change", () => {
  toggleSelection(state.tracks.map((t) => t.id), state.selected, $("select-all").checked);
  renderLibrary();
});
$("analyze-selected").addEventListener("click", analyzeSelected);
$("select-suspicious").addEventListener("click", selectSuspicious);
$("transfer-tracks").addEventListener("click", openTransfer);
$("transfer-form").addEventListener("submit", (event) => { event.preventDefault(); executeTransfer(); });
for (const id of ["close-transfer", "cancel-transfer"]) $(id).addEventListener("click", () => $("transfer-dialog").close());
$("transfer-dialog").addEventListener("cancel", (event) => { if (state.transferRunning) event.preventDefault(); });
$("transfer-dialog").addEventListener("close", () => { ($("transfer-tracks").disabled ? $("search") : $("transfer-tracks")).focus(); });
for (const id of ["transfer-target", "keep-structure", "operation-copy", "operation-move", "folder-mode"]) $(id).addEventListener("input", updateTransferPreview);
$("open-settings").addEventListener("click", openSettings);
$("settings-form").addEventListener("submit", (event) => { event.preventDefault(); saveSettings(); });
$("compare-limit").addEventListener("input", updateCompareLimitWarning);
$("compare-limit").addEventListener("change", updateCompareLimitWarning);
for (const id of SECTION_COLOR_INPUT_IDS) {
  $(id).addEventListener("input", previewSectionColorInputs);
  $(id).addEventListener("change", previewSectionColorInputs);
}
$("reset-3d-colors").addEventListener("click", () => {
  populateSectionColorInputs(LensSettings.SECTION_COLORS_DEFAULT);
  applySectionColors(LensSettings.SECTION_COLORS_DEFAULT);
});
$("reset-workspace-layout").addEventListener("click", resetAllWorkspaceLayout);
for (const id of ["close-settings", "cancel-settings"]) $(id).addEventListener("click", () => {
  rollbackSettingsPreviews();
  $("settings-dialog").close();
});
$("settings-dialog").addEventListener("cancel", (event) => {
  if (state.settingsSaving) { event.preventDefault(); return; }
  rollbackSettingsPreviews();
});
$("settings-dialog").addEventListener("close", rollbackSettingsPreviews);
$("restore-settings").addEventListener("click", () => {
  if (!state.busy) $("analysis-workers").value = String(state.defaultAnalysisWorkers);
  $("suspicious-threshold").value = String(LensSettings.SUSPICIOUS_THRESHOLD_DEFAULT);
  $("compare-limit").value = String(LensSettings.COMPARE_LIMIT_DEFAULT);
  populateSectionColorInputs(LensSettings.SECTION_COLORS_DEFAULT);
  applySectionColors(LensSettings.SECTION_COLORS_DEFAULT);
  updateCompareLimitWarning();
  if (!LensLayout.isDefaultLayout(state.layout)) {
    const beforePlotWidth = $("spectrogram-plot").clientWidth;
    pendingLayoutReset = true;
    applyLayoutSizes(LensLayout.createEmptyLayout());
    syncPlotsAfterLibraryWidthChange(beforePlotWidth);
  }
});
$("stop-analysis").addEventListener("click", () => { state.analysisRun?.stop(); });
$("close-report").addEventListener("click", () => $("report-dialog").close());
$("compare").addEventListener("click", compare);
$("mode-2d").addEventListener("click", () => setMode("2d"));
$("mode-3d").addEventListener("click", () => setMode("3d"));
for (const id of ["frequency-limit", "db-range", "time-mode", "layer-gap", "opacity"]) {
  $(id).addEventListener("change", () => { state.cameraRevision++; scheduleRender().catch(renderError); });
}
$("reset-camera").addEventListener("click", () => { state.cameraRevision++; scheduleRender().catch(renderError); });
$("export-spectrum").addEventListener("click", () => exportChart("spectrum-plot", `flac-spectrum-${state.mode}`));
$("export-spectrogram").addEventListener("click", () => exportChart("spectrogram-plot", `flac-spectrogram-${state.mode}`));
for (const button of document.querySelectorAll(".chart-hidden-empty .legend-show-all")) {
  button.addEventListener("click", showAllDisplayedTracks);
}
$("close-export").addEventListener("click", () => $("export-dialog").close());
// R-1 (v0.5.0): pointer drag, double-click reset, and keyboard resizing for the 3 workspace boundaries.
function initSplitters() {
  const specs = [
    {id: "splitter-library", boundary: "library", axis: "x"},
    {id: "splitter-spectrum", boundary: "spectrum", axis: "y"},
    {id: "splitter-spectrogram", boundary: "spectrogram", axis: "y"}
  ];
  for (const {id, boundary, axis} of specs) {
    const handle = $(id);
    if (!handle) continue;
    let drag = null;
    const isVertical = axis === "x";
    const bodyClass = isVertical ? "is-resizing-col" : "is-resizing-row";

    function currentDimension() {
      if (boundary === "library") return document.querySelector(".library").getBoundingClientRect().width;
      return $(boundary === "spectrum" ? "spectrum-plot" : "spectrogram-plot").getBoundingClientRect().height;
    }

    function applyLiveValue(rawValue) {
      if (boundary === "library") {
        const clamped = LensLayout.clampLibraryWidth(rawValue, window.innerWidth);
        if (clamped === null) return null;
        document.querySelector(".workspace").style.setProperty("--library-width", `${clamped}px`);
        handle.setAttribute("aria-valuenow", String(clamped));
        schedulePlotResize({spectrum: true, spectrogram: true});
        return clamped;
      }
      const clamped = boundary === "spectrum"
        ? LensLayout.clampSpectrumHeight(rawValue)
        : LensLayout.clampSpectrogramHeight(rawValue);
      if (clamped === null) return null;
      $(boundary === "spectrum" ? "spectrum-plot" : "spectrogram-plot").style.height = `${clamped}px`;
      handle.setAttribute("aria-valuenow", String(clamped));
      schedulePlotResize(boundary === "spectrum" ? {spectrum: true} : {spectrogram: true});
      return clamped;
    }

    function endDrag(event) {
      if (!drag || (event && drag.pointerId !== event.pointerId)) return;
      const finished = drag;
      drag = null;
      handle.classList.remove("is-dragging");
      document.body.classList.remove(bodyClass);
      try {
        if (handle.hasPointerCapture?.(finished.pointerId)) handle.releasePointerCapture(finished.pointerId);
      } catch { /* Pointer capture may already be released. */ }
      if (!finished.moved || !Number.isFinite(finished.lastValue)) return;
      state.layout = LensLayout.setBoundarySize(state.layout, boundary, finished.lastValue, {
        mode: state.mode,
        viewportWidth: window.innerWidth
      });
      saveLayout(state.layout);
      if (boundary === "library") {
        applyLibraryWidth(state.layout);
        syncPlotsAfterLibraryWidthChange(finished.startPlotWidth);
      } else {
        updateSplitterAria(state.layout);
        resizeDisplayedPlots(boundary === "spectrum" ? {spectrum: true} : {spectrogram: true});
      }
    }

    handle.addEventListener("pointerdown", (event) => {
      if (event.button !== 0) return;
      if (boundary === "library" && LensLayout.isNarrowViewport(window.innerWidth)) return;
      event.preventDefault();
      handle.focus({preventScroll: true});
      const startSize = currentDimension();
      if (!Number.isFinite(startSize) || startSize <= 0) return;
      drag = {
        pointerId: event.pointerId,
        startPos: isVertical ? event.clientX : event.clientY,
        startSize,
        startPlotWidth: $("spectrogram-plot").clientWidth,
        moved: false,
        lastValue: null
      };
      handle.classList.add("is-dragging");
      document.body.classList.add(bodyClass);
      try { handle.setPointerCapture(event.pointerId); } catch { /* Synthetic events may not support capture. */ }
    });

    handle.addEventListener("pointermove", (event) => {
      if (!drag || drag.pointerId !== event.pointerId) return;
      const delta = (isVertical ? event.clientX : event.clientY) - drag.startPos;
      if (!drag.moved && Math.abs(delta) < 2) return;
      drag.moved = true;
      drag.lastValue = applyLiveValue(drag.startSize + delta);
    });

    handle.addEventListener("pointerup", endDrag);
    handle.addEventListener("pointercancel", endDrag);

    handle.addEventListener("dblclick", (event) => {
      if (boundary === "library" && LensLayout.isNarrowViewport(window.innerWidth)) return;
      event.preventDefault();
      const beforePlotWidth = $("spectrogram-plot").clientWidth;
      state.layout = LensLayout.resetBoundary(state.layout, boundary, state.mode);
      saveLayout(state.layout);
      if (boundary === "library") {
        applyLibraryWidth(state.layout);
        syncPlotsAfterLibraryWidthChange(beforePlotWidth);
      } else {
        applyChartHeights(state.layout, state.mode);
        resizeDisplayedPlots(boundary === "spectrum" ? {spectrum: true} : {spectrogram: true});
      }
    });

    handle.addEventListener("keydown", (event) => {
      if (boundary === "library" && LensLayout.isNarrowViewport(window.innerWidth)) return;
      const decKey = isVertical ? "ArrowLeft" : "ArrowUp";
      const incKey = isVertical ? "ArrowRight" : "ArrowDown";
      if (event.key !== decKey && event.key !== incKey) return;
      event.preventDefault();
      const step = event.shiftKey ? LensLayout.KEYBOARD_STEP_LARGE : LensLayout.KEYBOARD_STEP;
      const delta = event.key === incKey ? step : -step;
      const beforePlotWidth = $("spectrogram-plot").clientWidth;
      const startSize = currentDimension();
      if (!Number.isFinite(startSize) || startSize <= 0) return;
      state.layout = LensLayout.setBoundarySize(state.layout, boundary, startSize + delta, {
        mode: state.mode,
        viewportWidth: window.innerWidth
      });
      saveLayout(state.layout);
      if (boundary === "library") {
        applyLibraryWidth(state.layout);
        syncPlotsAfterLibraryWidthChange(beforePlotWidth);
      } else {
        applyChartHeights(state.layout, state.mode);
        resizeDisplayedPlots(boundary === "spectrum" ? {spectrum: true} : {spectrogram: true});
      }
    });
  }
}
initSplitters();
state.layout = loadSavedLayout();
applyLayoutSizes(state.layout);
let resizeTimer;
window.addEventListener("resize", () => {
  applyLibraryWidth(state.layout);
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    applyLibraryWidth(state.layout);
    scheduleRender().catch(renderError);
  }, 180);
});
(async () => {
  state.sectionColors = loadSavedSectionColors();
  applySectionColors(state.sectionColors);
  populateSectionColorInputs(state.sectionColors);
  try {
    if (!window.Plotly) throw new Error("图表库未能加载。请确认已安装 requirements-web.txt，然后刷新页面。");
    const config = await api("/api/config");
    if (config.version) { const versionLabel = $("app-version"); versionLabel.textContent = `v${config.version}`; versionLabel.hidden = false; }
    state.analysisWorkers = config.analysis_workers;
    try {
      const saved = localStorage.getItem("flac-suspicious-threshold");
      state.suspiciousThreshold = LensSettings.parseSuspiciousThreshold(saved, LensSettings.SUSPICIOUS_THRESHOLD_DEFAULT);
      const savedLimit = localStorage.getItem("flac-compare-limit");
      state.compareLimit = LensSettings.parseCompareLimit(savedLimit, LensSettings.COMPARE_LIMIT_DEFAULT);
    } catch { /* Optional preference. */ }
    $("suspicious-threshold").value = String(state.suspiciousThreshold);
    $("compare-limit").min = String(LensSettings.COMPARE_LIMIT_MIN);
    $("compare-limit").max = String(LensSettings.COMPARE_LIMIT_MAX);
    $("compare-limit").value = String(state.compareLimit);
    updateCompareLimitWarning();
    state.defaultAnalysisWorkers = config.default_analysis_workers;
    setText($("analysis-workers-default"), `默认 ${state.defaultAnalysisWorkers} 个进程（根据 CPU 核心数，上限为 4）。可设置 1–${config.max_analysis_workers}。`);
    $("analysis-workers").max = String(config.max_analysis_workers);
    $("analysis-workers").value = String(state.analysisWorkers);
    let savedWorkers;
    try { savedWorkers = Number(localStorage.getItem("flac-analysis-workers")); } catch { /* Optional preference. */ }
    if (Number.isInteger(savedWorkers) && savedWorkers >= 1 && savedWorkers <= config.max_analysis_workers && savedWorkers !== state.analysisWorkers) {
      try { await applyAnalysisWorkers(savedWorkers); }
      catch (error) { message(`未能恢复分析进程数：${error.message}`, "error"); }
    }
    state.settingsReady = true;
    $("folder").value = config.default_folder;
    updateFolderTitle();
    // U-6: the format note lives in the "?" tip; a missing FFmpeg stays visible as a warning.
    const formatHelp = config.ffmpeg_available ? "包含子文件夹 · 常见无损 / 有损音频" : "包含子文件夹 · M4A / AAC 等格式需安装 FFmpeg";
    for (const name of ["title", "aria-label"]) LensI18n.attribute($("format-help"), name, `${formatHelp}\n${config.supported_extensions.join(" / ")}`);
    $("format-warning").hidden = Boolean(config.ffmpeg_available);
    await scan();
  } catch (error) { message(error.message, "error"); }
})();
