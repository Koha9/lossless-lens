"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {translate, resolveLanguage} = require("../web/i18n.js");

test("language choice prefers a supported query, then saved preference, then English", () => {
  assert.equal(resolveLanguage("zh-CN", "en"), "zh-CN");
  assert.equal(resolveLanguage("unsupported", "zh-CN"), "zh-CN");
  assert.equal(resolveLanguage(null, null), "en");
});

test("static interface text and accessible labels have English translations", () => {
  const html = fs.readFileSync(path.join(__dirname, "../web/index.html"), "utf8");
  const texts = html.split(/<[^>]+>/).map(text => text.trim());
  const attributes = [...html.matchAll(/(?:title|aria-label|placeholder|alt)="([^"]+)"/g)].map(match => match[1]);
  const missing = [...texts, ...attributes].filter(text => /\p{Script=Han}/u.test(text)
    && text !== "简体中文" && translate(text, "en") === text);
  assert.deepEqual(missing, []);
});

test("dynamic scores, progress, evidence and transfer errors are localized", () => {
  for (const source of [
    "详情",
    "勾选可疑 · ≥ 35 分", "已分析 3/5 · 可疑 2 · 最高 95 · 失败 1 · 分析中",
    "分析完成 · 已处理 3 / 3 · 失败 0。结果已标在文件树上，点击「详情」查看依据。",
    "已显示 3 首曲目 · 全曲分析 · 拖动图表旋转视角", "曲目 2",
    "约 16.11 kHz 出现持续高频截止；截止特征强度 100%。",
    "100.00% 的非零样本落在 16-bit 网格上，疑似高位深补零。",
    "目标已存在，未执行任何文件操作：D:\\Review\\a.flac",
    "无法分析 a.flac：文件在分析过程中发生变化，请重试。",
    "已复制：D:\\Music\\a.flac → D:\\Review\\a.flac"
  ]) {
    assert.equal(/\p{Script=Han}/u.test(translate(source, "en")), false, source);
    assert.equal(translate(source, "zh-CN"), source);
  }
});

test("localization preserves filenames, dollar signs and numeric values", () => {
  assert.equal(translate("目标已存在，未执行任何文件操作：D:\\音楽\\test$&.flac", "en"),
    "Destination already exists; no transfers were performed: D:\\音楽\\test$&.flac");
  assert.equal(translate("  设置  ", "en"), "  Settings  ");
  assert.equal(translate("01 - Broadband.flac", "en"), "01 - Broadband.flac");
  for (const name of ["constructor", "toString", "__proto__"]) assert.equal(translate(name, "en"), name);
});

test("scope confirmation, lifecycle counts and recovery paths localize in both languages", () => {
  for (const source of [
    "已选 2 / 5 首", "整理勾选 · 2 首", "整理勾选",
    "本次处理全部 2 首勾选曲目（含搜索隐藏项），无需分析或达到评分阈值。",
    "取消选择", "反选", "分析进度详情", "确认并执行",
    "分析中 · 已处理 2 / 6 · 成功 1 · 失败 1 · 未启动 2",
    "停止中（等待在途请求） · 已处理 2 / 6 · 成功 1 · 失败 1 · 未启动 2",
    "操作单元 1 · 文件 6 · 目录 2 · 354744 B",
    "影响音频 3 · 文件 6 · 目录 2 · 354744 B",
    "移动完成 0 项 · 未完成 1 项。详细结果见操作弹窗。",
    "已复制，部分源残留：D:/albumA → D:/review/albumA；PermissionError: injected；恢复清单：D:/review/journal.json",
    "源残留：D:/albumA/one.flac", "目标残留：D:/review/albumA",
    "已复制，源文件未删除：D:/albumA → D:/review/albumA；PermissionError: injected；恢复清单：D:/review/journal.json",
    "范围或目标已变化，请重新预览：目标已存在或重复：D:/review/albumA"
  ]) {
    assert.equal(/\p{Script=Han}/u.test(translate(source, "en")), false, source);
    assert.equal(translate(source, "zh-CN"), source);
  }
});

test("chart focus and legend controls are localized", () => {
  for (const source of [
    "在频谱图中显示这条曲线", "在频谱图中隐藏这条曲线", "曲目层 3",
    "显示曲线：01 Intro.flac", "隐藏曲线：01 Intro.flac",
    "01 Intro.flac · 单击在文件列表中定位；Ctrl / Shift + 单击切换勾选",
    "焦点曲目「05 Lowpass 16k.flac」被搜索过滤，清空搜索后可在列表中看到。"
  ]) {
    assert.equal(/\p{Script=Han}/u.test(translate(source, "en")), false, source);
    assert.equal(translate(source, "zh-CN"), source);
  }
  assert.equal(translate("隐藏曲线：$1 专辑.flac", "en"), "Hide curve: $1 专辑.flac", "file names stay verbatim");
});

test("C1 folder badges, help tips and the format note are localized", () => {
  for (const source of ["最高 0", "可疑 2 · 最高 75", "失败 1", "分析中", "已分析", "未分析",
    "包含子文件夹 · 常见无损 / 有损音频\n.flac / .wav / .mp3", "包含子文件夹 · M4A / AAC 等格式需安装 FFmpeg\n.flac / .wav"]) {
    assert.equal(/\p{Script=Han}/u.test(translate(source, "en")), false, source);
    assert.equal(translate(source, "zh-CN"), source);
  }
  assert.equal(translate("可疑 2 · 最高 75", "en"), "Suspicious 2 · Max 75");
  assert.equal(translate("包含子文件夹 · 常见无损 / 有损音频\n.flac / .wav", "en"), "Includes subfolders · Lossless / lossy audio\n.flac / .wav",
    "the extension list stays verbatim");
  assert.equal(translate("采样率 / 位深或编码", "en"), "采样率 / 位深或编码", "the unused legacy entry is gone");
});

test("R-4 section readout against the highlighted reference is localized", () => {
  for (const source of [
    "基准", "高于基准", "低于基准", "接近基准", "基准：01 Intro",
    "未选基准：指向一条曲线", "基准曲线在此频率无值（高于其 Nyquist），不作比较",
    "在 3D 频谱上移动鼠标查看截面；指向一条曲线即以它为基准。", "高于 Nyquist", "曲线已隐藏"
  ]) {
    assert.equal(/\p{Script=Han}/u.test(translate(source, "en")), false, source);
    assert.equal(translate(source, "zh-CN"), source);
  }
  assert.equal(translate("基准：$1 专辑", "en"), "Reference: $1 专辑", "file names stay verbatim");
});

test("R-2 and R-7 grouped settings and unified compare limit text are localized", () => {
  for (const source of [
    "歌曲分析与筛查",
    "图表对比",
    "对比曲目上限",
    "超过 10 首时曲线和图例会难以辨认，3D 渲染也可能变慢。",
    "当前任务进行中，分析进程数暂不可改，其余前端设置仍可保存。",
    "保存后立即生效（进程数对后续分析生效）。此偏好保存在当前浏览器。",
    "批量分析不限数量 · 对比最多 10 首",
    "对比最多 12 首，请减少勾选",
    "设置已保存 · 4 个分析进程 · 可疑勾选阈值 ≥ 35 分 · 对比上限 12 首。"
  ]) {
    assert.equal(/\p{Script=Han}/u.test(translate(source, "en")), false, source);
    assert.equal(translate(source, "zh-CN"), source);
  }
});

test("v0.5.0 R-3 legend visibility toggles, show-all button and all-hidden empty state are localized", () => {
  for (const source of [
    "在图表中显示此曲目",
    "在图表中隐藏此曲目",
    "显示曲目：01 Intro.flac",
    "隐藏曲目：01 Intro.flac",
    "全部显示",
    "恢复显示全部隐藏曲目",
    "当前图表曲目已全部隐藏，点击上方图例开关或「全部显示」恢复。",
    "当前图表曲目已全部隐藏，无法导出"
  ]) {
    assert.equal(/\p{Script=Han}/u.test(translate(source, "en")), false, source);
    assert.equal(translate(source, "zh-CN"), source);
  }
  assert.equal(translate("隐藏曲目：$1 专辑.flac", "en"), "Hide track: $1 专辑.flac", "file names stay verbatim");
  assert.equal(translate("显示曲目：$1 专辑.flac", "en"), "Show track: $1 专辑.flac", "file names stay verbatim");
  assert.equal(translate("全部显示", "en"), "Show all");
});

test("v0.5.0 R-6 3D spectrum colors settings group is localized", () => {
  for (const source of [
    "3D 频谱配色",
    "仅调整 3D 截面平面、差分线与基准点颜色和透明度；曲目曲线保持自动配色。",
    "高于基准",
    "低于基准",
    "接近基准",
    "基准线与点",
    "截面平面色",
    "平面透明度",
    "差分与点透明度",
    "恢复默认配色"
  ]) {
    assert.equal(/\p{Script=Han}/u.test(translate(source, "en")), false, source);
    assert.equal(translate(source, "zh-CN"), source);
  }
  assert.equal(translate("3D 频谱配色", "en"), "3D spectrum colors");
  assert.equal(translate("恢复默认配色", "en"), "Reset 3D colors");
});

test("v0.5.0 R-1 layout splitters and workspace layout settings group are localized", () => {
  for (const source of [
    "工作区布局",
    "拖拽左侧分栏或图表底边可调节分区大小，2D / 3D 高度分别保留；双击分割条可恢复单项默认。",
    "恢复默认分区大小",
    "已恢复默认分区大小",
    "调节左侧曲库宽度（拖拽调大小，双击恢复默认）",
    "拖拽调节左侧曲库宽度，双击恢复默认",
    "调节频率响应图高度（拖拽调大小，双击恢复默认）",
    "拖拽调节频率响应图高度，双击恢复默认",
    "调节时频分布图高度（拖拽调大小，双击恢复默认）",
    "拖拽调节时频分布图高度，双击恢复默认"
  ]) {
    assert.equal(/\p{Script=Han}/u.test(translate(source, "en")), false, source);
    assert.equal(translate(source, "zh-CN"), source);
  }
  assert.equal(translate("工作区布局", "en"), "Workspace layout");
  assert.equal(translate("恢复默认分区大小", "en"), "Reset workspace layout");
});
