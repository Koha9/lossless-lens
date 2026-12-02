# Lossless Lens 项目地图

给编码 agent 的入口。开工先读本文；规格和重要决定在仓库 `docs/`（`docs/specs/`、ADR），以仓库内容为准。

## 项目结构
- `web_app.py`：FastAPI 应用入口（`--folder`、`--port`、`--no-browser`、`--version`）。
- `lossless_lens_version.py`：版本号唯一来源 `__version__`，其他文件不得写死版本号。
- `web_analysis.py`、`web_forensics.py`、`flac_forensics.py`、`audio_formats.py`：分析与音频格式识别。
- `file_operations.py`、`session_cache.py`：整理/文件操作与会话缓存。
- `web/`：原生 JavaScript 前端（`app.js`、`index.html`、`i18n.js`、`library-model.js`、`analysis-queue.js`、`styles.css`、`workspace.css`）。
- `tests/`：Python（unittest）与 JS（`node --test`）测试。
- `scripts/`：检查与工具脚本（`project_check.py`、`configure_worktree.py`/`.ps1`、`test_pre_push.py`、`screenshot.py`）。
- `.githooks/pre-push`：可选的推送保护钩子（默认不启用，见下文）；`.github/workflows/`：CI 与 Release。
- `docs/`：使用、CI、发布说明；`packaging/`、`build_onedir.ps1`：Windows 打包；`README*.md`：多语言说明。

## 技术栈约束
- 后端 FastAPI，前端原生 JavaScript；不引入前端框架或打包器，不新增依赖（确需时先问 bot）。
- Python 3.12；JS 测试用 Node.js。
- UI 只做局部改进，保留现有交互，不重设计；界面改动附前后截图。

## 开发流程（Orca：项目 bot + worker）
只有两层：项目 bot（PM，不写代码，只派 worker）和 worker。进度与待决定事项只记在 Orca 事项里。

1. **接收·判档**：bot 复述需求和"做完的标准"，判档 S（小改动，直接一个切片）、M（功能，先需求收敛）、R（发布）。
2. **需求收敛（仅 M）**：调查 worker 只读带回现状和 2–3 种做法 → bot 提 2–4 道带推荐答案的选择题 → 必要时原型 worker 在一次性分支上做样品 → bot 写一页规格 `docs/specs/<名字>.md`（目标、不做什么、验收条目、允许改的路径、切片列表）。
3. **切片开发**：每个切片一条事项、一个独立 worktree。
   - 开发 worker：写代码和测试 → 本地跑完整检查 → 推功能分支 → 开 PR → 盯 CI，红了自己修。
   - 审核 worker（新会话）：只看规格、任务说明和 `gh pr diff`，不看开发汇报；重跑完整检查，核对越界路径、删弱测试、界面截图；结论 pass / fail / unverified。
   - fail 发回原开发 worker 返工，最多 3 轮；仍不过就停下交给主人。
4. **合并·回看**：主人合并 PR 后，bot 关事项、清 worktree，更新规格里的切片状态；下一切片默认串行，从最新 master 切出。
5. **发布（R）**：发布 worker 做版本号、CHANGELOG、发布说明，走同样的 PR 流程；验收 worker（新会话）逐条核对需求和 CI 打包产物。

退回需求收敛：规格有歧义或做不到；方向变了；审核 3 轮不过；主人看了 PR 说"不是我要的"。

### 三道人工门（只有这三处要主人点头）
1. **门 1**：确认规格（M 档）。
2. **门 2**：合并 PR（主人在 GitHub 上合并）。
3. **门 3**：合并发布 PR，并同意打 tag；之后 bot 推 tag，跑 Release 工作流并核对产物。

另外必须先问主人：改变已有行为、删除远端分支。其余取舍由 bot 决定并记在事项里。

### 谁开 PR 谁负责
- 开发 worker 可以推自己的功能分支、开 PR。
- 你开的 PR 归你，直到 CI 三项检查全绿（`Checks (ubuntu-latest)`、`Checks (windows-latest)`、`Windows package`）、审核意见处理完，再汇报。用 `gh pr checks <n> --watch` 等 CI。
- 普通 push：不 force push，不直接推 master，不删远端分支，不自己合并 PR，不自己打 tag。

### 任务说明六项
bot 派活时写明：目标（指向规格）；验收条目（每条附可执行命令或可观察结果）；允许改的路径（其余不碰，审核对 diff 核对）；禁止事项；环境（解释器绝对路径与检查命令）；PR 归属。

## 环境（Windows）
- 项目解释器：`K:\DevEnv\conda\envs\lossless-lens\python.exe`（conda 环境，基于 `environment.yml` 加 `requirements-dev.txt`）。命令里写绝对路径，不用裸 `python`/`pip`。
- 不自己建环境、不装软件；缺 FFmpeg、pwsh 7 等工具时交给 Windows-Server 安装。
- `scripts/test_pre_push.py`（完整检查的一部分）需要 PATH 里有 `sh`：在 PowerShell 中先把 `C:\Program Files\Git\usr\bin` 加到本进程 PATH 前面。
- FFmpeg 装在 `K:\Tools\ffmpeg\ffmpeg-9.1-full_build\bin`，已加入系统 PATH，但已在运行的进程（重启 Orca 前）看不到；本地检查前同样加到本进程 PATH 前面，否则编解码测试会被跳过。
- 不提交 `.conda-env` 等本地环境文件。
- 截图（Windows）：`& $PY scripts/screenshot.py --out <目录> --label before|after`。脚本用合成音频临时曲库启动应用（127.0.0.1、`--port 0`），输出 1440×900 中英两张图，结束后停服务、删临时目录。浏览器自动找本机 Chrome，其次 Edge；也可用 `--chrome <exe>` 或 `CHROME_BIN` 指定。截图放 worktree 外（如 `$env:TEMP`），不提交。

## 检查
在仓库根目录运行（PowerShell）：

```powershell
$PY = 'K:\DevEnv\conda\envs\lossless-lens\python.exe'
$env:PATH = 'C:\Program Files\Git\usr\bin;K:\Tools\ffmpeg\ffmpeg-9.1-full_build\bin;' + $env:PATH
& $PY scripts/project_check.py --smoke   # 冒烟：静态资源、扫描、真实 FLAC 分析
& $PY scripts/project_check.py           # 完整检查：语法/差异、全部 Python/JS 测试、应用装配
& $PY -m unittest tests.test_version -v  # 单个测试模块（未装 pytest，用 unittest）
```

- 新增 Python 测试放 `tests/test_*.py` 自动收集；新增 JS 测试需登记到 `scripts/project_check.py`。
- 本机没有 FFmpeg 时编解码集成测试会被跳过，由 CI 补足。
- 子进程测试涉及中文输出时显式用 UTF-8（`PYTHONUTF8=1`、`encoding="utf-8"`），Windows runner 默认编码是 cp1252。
- CI 详情见 `docs/ci.md`；合并门禁就是 CI 三项加 `project_check.py`。

## 推送保护（默认不启用）
- 主人已决定暂不开推送保护：worktree 不设 `pushurl=DISABLED`，不设 `core.hooksPath=.githooks`，worker 正常推功能分支。
- `.githooks/pre-push` 与 `scripts/configure_worktree.py`/`.ps1`、`scripts/test_pre_push.py` 保留在仓库中，但默认不用；不要自行运行 `configure_worktree` 给工作中的 worktree 禁推。
- `project_check.py` 的推送保护检查（push 地址为 `DISABLED`、`core.hooksPath=.githooks`）只在 `LOSSLESS_LENS_PUSH_GUARD=1` 时执行。CI 在一次性检出中设置该变量并配置禁推地址和钩子，保持原有检查；本地默认不设。

## 真实调用与额度
- `LOSSLESS_LENS_REAL_AI`、`LOSSLESS_LENS_EXTERNAL_ACTIONS` 默认关闭且必须保持关闭；`project_check.py` 在它们开启时总是拒绝运行。
- 本项目额度为 0，当前没有真实 AI 调用入口。新增任何外部调用先问 bot，不能因设置开关自行执行。

## 安全与运行
- 只用临时生成的曲库（合成音频 + 临时目录）测试，绝不访问用户真实曲库做文件操作。
- 手动启动服务：`--port 0 --no-browser`，只监听 127.0.0.1，记录实际端口与进程，退出时清理自建临时资源和进程。
- 测试与冒烟用 TestClient 与 tempfile，不开端口。
- 不删、不弱化已有测试，复跑时不改测试选择参数。
- 不删除别人的任务、worktree 或分支；时间取系统时钟。
- 结论只用 pass / fail / unverified（写原因），部分完成写 partial。
