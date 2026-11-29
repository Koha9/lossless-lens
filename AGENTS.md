# Lossless Lens 项目地图

给编码 agent 的入口：先读本文，再按需读管理目录里的规范。

## 项目结构
- `web_app.py`：FastAPI 应用入口（`--folder`、`--port`、`--no-browser`）。
- `web_analysis.py`、`web_forensics.py`、`flac_forensics.py`、`audio_formats.py`：分析与音频格式识别。
- `file_operations.py`、`session_cache.py`：整理/文件操作与会话缓存。
- `web/`：原生 JavaScript 前端（`app.js`、`index.html`、`i18n.js`、`library-model.js`、`analysis-queue.js`、`styles.css`、`workspace.css`）。
- `tests/`：Python（unittest）与 JS（`node --test`）测试。
- `scripts/`：环境与检查脚本（`configure_worktree.py`/`.ps1`、`project_check.py`、`test_pre_push.py`、`screenshot.py`）；`.githooks/`：pre-push 保护；`.github/`：CI。
- `docs/`：使用与 CI 文档；`packaging/`、`build_onedir.ps1`：Windows 打包；`README*.md`：多语言说明。

## 技术栈约束
- 后端 FastAPI，前端原生 JavaScript；不引入前端框架或打包器，不新增依赖（确需时先升级 pm）。
- Python 3.12；JS 测试用 Node.js。
- UI 只做局部改进，保留现有交互，不重设计。

## 管理规范
管理目录即任务头的 `mgmt_root`，开工前先读其中：
- `project/conventions.md`：公共规范（合并与推送、任务流程）。
- `project/environment.md`：环境、安装、常用命令、冒烟与完整检查、约束落实。
- 本任务契约与 owns 范围；只改 owns 内的路径，越界先升级，不改契约绕过。
- 解释器路径、管理脚本命令一律以 `environment.md` 为准（见 environment.md），不用裸 `python`/`pip`。

## 环境与检查
- 新 worktree 先运行配置脚本 `scripts/configure_worktree.py`（解释器见 environment.md）：设置每个 remote 的 `pushurl=DISABLED` 与 `core.hooksPath=.githooks`；仅用于已授权的项目 worktree。
- 冒烟：`<项目解释器> scripts/project_check.py --smoke`。
- 完整本地检查：`<项目解释器> scripts/project_check.py`（语法/差异、全部 Python/JS 测试、应用装配与冒烟）。
- 新增 JS 测试需登记到 `scripts/project_check.py`（只归 baseline）；新增 Python 测试放 `tests/test_*.py` 自动收集。
- 本机没有 FFmpeg 时编解码集成测试会被跳过，由 CI 补足。
- 不提交 `.conda-env`；不依赖 Kandev Copy files。

## 真实调用与额度
- `LOSSLESS_LENS_REAL_AI`、`LOSSLESS_LENS_EXTERNAL_ACTIONS` 默认关闭，只能用显式环境变量打开；检查入口在其开启时拒绝运行。
- 本项目额度为 0，当前没有真实 AI 调用入口。
- 新增任何外部调用先升级 pm，不能因设置开关自行执行。

## 推送与合并
- push 地址为 `DISABLED`；pre-push 钩子只在 `LOSSLESS_LENS_ALLOW_PUBLISH=1` 下放行，且仅由 pm 推送 `ma/lossless-lens` 和 `v0.3.0`（ADR-0001）。
- 不 force push；不直接改 master，master 只经 GitHub PR 合并；不部署。
- 开发者与审核者不推送、不开 PR、不改 push 地址或钩子；`scripts/`、`.githooks/` 归 baseline。

## 安全与运行
- 只用临时生成的曲库测试，绝不访问用户真实曲库做文件操作。
- 手动启动服务：`--port 0 --no-browser`，只监听 127.0.0.1，记录实际端口与进程，退出时清理自建临时资源和进程。
- 测试与冒烟用 TestClient 与 tempfile，不开端口。
- 不删除已有任务、worktree 或分支；时间取系统时钟。
- 结论只用 pass/fail/unverified，部分完成写 partial。
