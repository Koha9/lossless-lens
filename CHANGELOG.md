# Changelog

## 0.3.0 - 2026-11-29

### 新增 / Added
- 曲库选择：全库全选、清空与反选，选择范围不再局限于当前可见的曲目。
- 分析进度详情：并发分析时显示每个任务的生命周期与进度快照。
- 整父目录整理：按整个父目录整理曲目，附带整理预览；来源目录消失时要求重新预览，并同步缓存。
- 版本标识：`--version` 命令行参数、`/api/config` 返回的 `version` 字段，以及页面页脚的版本号（版本号的唯一定义处为 `lossless_lens_version.py`）。
- MIT 许可证（`LICENSE`），Windows 压缩包内一并附带。
- CI：对 PR 与 `master` 运行 Windows / Ubuntu 检查（含 FFmpeg），通过后构建并验证 Windows 压缩包，标签推送时发布。

### 变更 / Changed
- 可疑判定阈值现在只影响“勾选可疑”，不再限制整理范围。
- Windows 打包版在管道输出时统一使用 UTF-8，中文帮助文字不再依赖系统默认编码。
- 更新文档与发布材料。

## 0.1.0

首个公开版本，详见 [v0.1.0 标签](https://github.com/Koha9/lossless-lens/releases/tag/v0.1.0)。
