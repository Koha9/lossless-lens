# LosslessLens 使用指南

[English](../README.md) · [简体中文](../README.zh-CN.md) · [繁體中文](../README.zh-TW.md) · [日本語](../README.ja.md)

## 从源码运行

以下指南适用于在 **macOS、Linux、Windows** 上不使用打包版、直接从源码运行 LosslessLens。

- **Python 版本**：需要 **Python 3.10+**，推荐 **Python 3.12**（与 CI 验证版本一致）。
- **获取源码**：
  ```sh
  git clone https://github.com/Koha9/lossless-lens.git
  cd lossless-lens
  ```
- **依赖说明**：`requirements-web.txt` 已自动引用 `requirements.txt`，包含全部核心音频分析与 Web 界面依赖（Plotly 前端脚本随 Python 包本地提供，图表渲染无需联网）。`environment.yml` 仅包含核心分析依赖，使用 Conda 创建环境后需额外安装 `requirements-web.txt`。

### macOS

适用于 Apple Silicon（M 系列）与 Intel Mac。

**系统音频依赖**：PyPI 的 `soundfile` macOS 安装包通常已自带 `libsndfile`，FLAC、WAV、AIFF、OGG 可直接解码。如需解码 M4A、AAC、ALAC、MP3、WMA、APE 等格式，推荐安装 FFmpeg：

```bash
brew install ffmpeg
```

#### 路线 1：`venv + pip`（推荐未安装 Conda 的用户）

> Homebrew 提供的 Python 3.12 默认启用了 PEP 668（`externally-managed-environment`），请务必在 `venv` 虚拟环境中安装依赖，不要直接全局 `pip install`。

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -U pip
python -m pip install -r requirements-web.txt
python web_app.py --folder ~/Music
```

#### 路线 2：Conda / Miniforge

```bash
conda env create -f environment.yml
conda run -n lossless-lens python -m pip install -r requirements-web.txt
# 如需在环境内提供 FFmpeg（可选）：
# conda install -n lossless-lens -c conda-forge ffmpeg
conda run --no-capture-output -n lossless-lens python web_app.py --folder ~/Music
```

**macOS 注意事项**：
- Apple Silicon 上 Homebrew 默认位于 `/opt/homebrew/bin`（Intel 为 `/usr/local/bin`）。如果从非登录 Shell 启动找不到 `ffmpeg`，可在启动前指定：
  ```bash
  export FLAC_FORENSICS_FFMPEG=/opt/homebrew/bin/ffmpeg
  ```
- 使用 `--host 0.0.0.0` 开启局域网访问时，如果 macOS 防火墙弹出“是否允许 Python 接收传入网络连接”，请选择 **允许**。

### Linux

适用于 Ubuntu / Debian、Fedora、Arch Linux 及 WSL2 / 无桌面服务器。

**系统音频依赖（必读）**：Linux 上 PyPI 的 `soundfile` wheel **依赖系统共享库 `libsndfile`**。未安装时会在启动或解码音频时报错 `OSError: sndfile library not found`。Ubuntu 24.04 等系统默认也不包含 `python3-venv` 并启用了 PEP 668。请先按发行版安装系统依赖（同时安装 `ffmpeg` 用于 M4A/AAC/MP3/WMA/APE 等格式回退解码）：

```bash
# Ubuntu / Debian
sudo apt update && sudo apt install -y python3-venv libsndfile1 ffmpeg

# Fedora（ffmpeg 通常需启用 RPM Fusion 源）
sudo dnf install -y libsndfile ffmpeg

# Arch Linux
sudo pacman -S --needed libsndfile ffmpeg
```

#### 路线 1：`venv + pip`（推荐未安装 Conda 的用户）

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -U pip
python -m pip install -r requirements-web.txt
python web_app.py --folder ~/Music
```

#### 路线 2：Conda / Miniforge

如果没有 root 权限无法安装系统包，可直接从 `conda-forge` 在环境内安装 `libsndfile` 与 `ffmpeg`：

```bash
conda env create -f environment.yml
conda install -n lossless-lens -c conda-forge libsndfile ffmpeg
conda run -n lossless-lens python -m pip install -r requirements-web.txt
conda run --no-capture-output -n lossless-lens python web_app.py --folder ~/Music
```

**无桌面环境 / SSH 远程 / WSL2**：
- 无图形桌面、通过 SSH 连接或使用 WSL2 时，务必附加 `--no-browser`，避免服务端尝试唤起本地浏览器。
- **远程 SSH 推荐用本地端口转发**（服务端保持默认仅监听 `127.0.0.1`，无需对外开放无认证端口）：
  ```bash
  # 在远程 Linux 主机启动
  python web_app.py --folder ~/Music --port 8765 --no-browser

  # 在本地电脑建立 SSH 隧道，然后在本地浏览器打开 http://127.0.0.1:8765
  ssh -L 8765:127.0.0.1:8765 user@remote-host
  ```
- 如果确实需要在局域网直接访问（`--host 0.0.0.0 --port 8765 --no-browser`），请按所用防火墙放行对应 TCP 端口，例如：
  ```bash
  # Ubuntu / Debian (UFW)
  sudo ufw allow 8765/tcp

  # Fedora / RHEL (firewalld)
  sudo firewall-cmd --add-port=8765/tcp
  ```
- WSL2 中附加 `--no-browser` 启动后，可直接在 Windows 宿主机浏览器打开终端打印的 `http://127.0.0.1:<port>`。

### Windows

支持 PowerShell 与命令提示符（CMD）。PyPI 的 `soundfile` Windows wheel 已内置 `libsndfile`，无需额外安装该共享库。

#### 路线 1：`venv + pip`（推荐未安装 Conda 的用户）

在 PowerShell 中，直接调用虚拟环境内的 `.\.venv\Scripts\python.exe` 执行命令，**无需运行 `Activate.ps1`**，可绕过 PowerShell 默认执行策略（`ExecutionPolicy`）禁止脚本激活的报错：

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -U pip
.\.venv\Scripts\python.exe -m pip install -r requirements-web.txt
.\.venv\Scripts\python.exe web_app.py --folder "D:\Music"
```

> 若未安装 `py` 启动器，将首行 `py -3.12` 替换为 `python`。在 CMD 中同样可以直接运行 `.venv\Scripts\python.exe`，或先执行 `.venv\Scripts\activate.bat` 激活后再运行 `python`。

#### 路线 2：Conda / Miniforge

```powershell
conda env create -f environment.yml
conda run -n lossless-lens python -m pip install -r requirements-web.txt
conda run --no-capture-output -n lossless-lens python web_app.py --folder "D:\Music"
```

**Windows 安装 FFmpeg（可选，用于 M4A/AAC/MP3/WMA/APE 等格式）**：

任选一种方式安装后**重开终端**使 `PATH` 生效，或通过环境变量手动指定路径：

```powershell
# 方式 1：使用包管理器（任选其一）
winget install Gyan.FFmpeg
# choco install ffmpeg
# scoop install ffmpeg

# 方式 2：手动解压后在当前终端指定路径（同目录保留 ffprobe.exe）
$env:FLAC_FORENSICS_FFMPEG = "C:\Tools\ffmpeg\bin\ffmpeg.exe"
```

**Windows 端口提示**：默认 `--port 0` 由系统自动分配空闲端口，可避开 Hyper-V / WinNAT 保留端口区间导致的 `WinError 10013` 绑定失败。

### 常用启动参数与运行说明

| 参数 | 默认值 | 说明 |
| --- | --- | --- |
| `--folder <路径>` | 当前工作目录 | 初始扫描的音频文件夹（递归扫描）；Windows 也支持 UNC 路径 |
| `--port <端口>` | `0`（自动选端口） | 监听端口；`0` 表示由操作系统自动选择空闲端口，可避开 Windows 保留端口 |
| `--host <地址>` | `127.0.0.1` | 监听地址；默认仅本机可访问。设为 `0.0.0.0` 或本机局域网 IP 可允许局域网访问（**无口令认证**，见[从局域网访问](#从局域网访问)） |
| `--no-browser` | 关闭（自动打开） | 启动后不自动打开浏览器；无桌面 Linux、SSH 远程或 WSL2 环境请开启 |
| `--version` | — | 打印版本号（如 `LosslessLens <版本号>`）并退出 |

- **停止服务**：在终端按 **Ctrl+C** 正常停止服务并清理会话临时目录；**仅关闭浏览器不会停止服务**。
- **工作目录必须可写**：会话缓存和 FFmpeg 临时文件建在**启动时的当前工作目录**下的 `.lossless-lens-*` 子目录中，`--folder` 不改变缓存位置。请从有写入权限的目录启动。

### 常见排查

- **Linux 报 `OSError: sndfile library not found`**：安装系统 `libsndfile1`（Ubuntu/Debian）或 `libsndfile`（Fedora/Arch），或通过 `conda-forge` 安装 `libsndfile`。
- **`pip install` 报 `externally-managed-environment`（PEP 668）**：macOS Homebrew Python 与 Ubuntu 24.04+ 禁止直接向系统 Python 装包，请先按上文创建并激活 `.venv`。
- **PowerShell 报无法加载 `Activate.ps1` / `ExecutionPolicy`**：无需激活脚本，直接执行 `.\.venv\Scripts\python.exe ...` 即可。
- **已安装 FFmpeg 但仍提示缺少 FFmpeg**：确认 `ffmpeg` 与 `ffprobe` 在当前终端的 `PATH` 中，或显式设置 `FLAC_FORENSICS_FFMPEG` 指向 `ffmpeg` 可执行文件后重启服务。
- **Windows 报 `WinError 10013` 或端口被占用**：省略 `--port` 或显式传 `--port 0` 自动分配端口，或换用其他未占用的端口号。

## 音频格式与 FFmpeg

Web UI 支持 FLAC、WAV/WAVE、AIFF/AIFC、MP3/MP2、M4A/M4B、AAC、OGG/OGA、Opus、WMA、APE、WavPack（WV）和 CAF。优先通过 SoundFile 解码；M4A、AAC、WMA、APE 等可能需要 FFmpeg 回退，实际支持情况取决于解码器构建和文件完整性。不支持加密音频。

让 `ffmpeg` 和 `ffprobe` 在 PATH 中可用，或在启动前通过 `FLAC_FORENSICS_FFMPEG` 指定 FFmpeg 可执行文件完整路径（同目录保留 `ffprobe`，Windows 为 `ffprobe.exe`）：

```bash
# macOS / Linux (bash / zsh)
export FLAC_FORENSICS_FFMPEG="/opt/homebrew/bin/ffmpeg"   # Linux 常见路径为 /usr/bin/ffmpeg
```

```powershell
# Windows (PowerShell)
$env:FLAC_FORENSICS_FFMPEG = "C:\Tools\ffmpeg\bin\ffmpeg.exe"
```

```cmd
:: Windows (CMD)
set FLAC_FORENSICS_FFMPEG=C:\Tools\ffmpeg\bin\ffmpeg.exe
```

回退解码读取第一条音轨，保留采样率和声道数，临时保存为浮点 PCM。临时磁盘空间约为 `时长秒 × 采样率 × 声道数 × 8` 字节，处理后清理。并发解码会增加空间占用。

## 曲库、工作区与设置

界面默认使用英文，可在页面右上角切换为简体中文；选择会保存在当前浏览器。以下操作名称以中文界面为例。

- **曲库浏览与焦点信息**：支持目录树、列表、文件夹递归勾选和名称搜索。搜索只过滤显示，勾选文件夹及全库选择按钮仍包含隐藏的子文件。单击曲目、图例或曲线可在曲库定位并在左下角显示焦点技术信息条（编码、采样率、位深、声道、时长、平均码率、文件大小）。
- **批量分析与队列**：批量分析不限对比上限。失败不阻断后续曲目；「停止后续分析」会等待正在处理的曲目完成。刷新页面或重新扫描会清除界面的分析状态，再次请求可复用本次服务会话的缓存。
- **可调节分区边界**：左侧曲库与工作台分栏、频率响应图底边、时频分布图底边共 **3 条边界**均支持鼠标拖拽与键盘方向键调节。尺寸持久化到浏览器 `localStorage`（2D 与 3D 图表高度分别记忆），刷新保留；双击分割条可恢复该边界默认，宽度 `<= 780px` 时自动隐藏手柄退回单列堆叠。
- **4 分组设置弹窗**：点击顶部「设置」打开固定顶栏/底栏、中间可滚动的 4 组卡片弹窗，前端偏好保存在浏览器 `localStorage` 中，保存后立即生效（任务进行中仅锁定分析进程数，其余前端设置仍可修改）：
  1. **歌曲分析与筛查**：「分析进程数」可设为 `1–32`（默认取逻辑 CPU 核心数与 4 中的较小值，1 为串行）；「可疑曲目勾选阈值」为 `0–100`（默认 `35`）。
  2. **图表对比**：2D 与 3D 合并为同一「对比曲目上限」，默认 `10` 首，可设 `1–20` 首。输入超过 `10` 时弹窗内会显示提示（曲线与图例可能拥挤、3D 渲染可能变慢）；调低上限不清空现有勾选与当前图表。
  3. **3D 频谱配色**：调整 3D 截面平面色、平面透明度、高于/低于/接近基准色、基准线与点色及差分与点透明度（默认柔和淡色），拖动时实时预览，取消可回滚，提供「恢复默认配色」；曲目曲线保持自动配色。
  4. **工作区布局**：提供「恢复默认分区大小」一键重置全部 3 条边界。

## 评分与图表

Web 筛查综合高频截止、位深补零和高采样率低带宽特征，输出 0–100 的启发式特征评分，35 分及以上标为可疑，当前最高输出为 95。静音、过短音频、未知编码和已知有损格式单独标注，不给出同类评分。

绿色表示本次未检出明显特征，不代表确认来源真实。文件夹颜色取已完成子文件的最高评分，不代表整个文件夹都可疑。录音设备、老母带、低通滤波、DSP 和重采样都可能产生相似特征。

图表覆盖整首音频，使用最多 8192 点 Hann 窗、50% 重叠 FFT，按声道平均功率，避免反相声道抵消。频谱与时频图分别按每首曲目的峰值归一化，适合比较形状，不能比较绝对响度。

时频图聚合到最多 513 × 320 格，每格保留最大能量；3D 再聚合至最多 129 × 128 格。悬停数值是显示分辨率的数据。3D 高度表示曲目层，颜色表示相对功率。页面底部的读图说明也可随时查阅。

- **图例显隐开关**：频谱图上方图例为每首曲目提供独立的眼睛开关，显隐状态在 2D / 3D 间共享并**同时控制频谱图与时频分布图**（2D 时频图仅渲染可见曲目并自动重排；3D 时频图隐藏对应层、保持层号不变并自动将色标挂到第一条可见曲目）。有隐藏曲目时图例末尾出现「全部显示」按钮，全部隐藏时显示空态提示；重新「生成对比」默认恢复全部显示。单击图例曲名可聚焦定位，Ctrl / Shift + 单击切换勾选。
- **3D 频率截面**：在 3D 频谱上移动鼠标即可显示柔和半透明频率截面虚影、边角 `kHz` 频率徽章（保留 2 位小数）与下方截面读数；指向某条曲线即以它为基准，显示其余曲目相对基准的 `Δ dB`（高于 / 低于 / 接近基准）并与图例高亮联动。按住拖动旋转视角时，冻结的截面虚影与角标随视角同步跟随。

## 勾选与文件整理

「可疑曲目勾选阈值」为 0–100 的整数，默认 35，只影响「勾选可疑」，不限制移动／复制范围，不改变分析评分、颜色或判断依据。

「勾选可疑」用评分大于或等于阈值的已分析曲目替换当前勾选，包含搜索隐藏项，排除无评分、失败和未分析曲目。「整理勾选」中的移动／复制处理全部已勾选曲目（包含搜索隐藏项），无需分析、成功报告或达到评分阈值；单曲模式不连带封面等其他文件。

弹窗默认复制，默认保留目录结构。以扫描根目录 `D:\Music\Artist` 为例：

| 源文件相对路径 | 保留结构 | 不保留结构 |
| --- | --- | --- |
| `A\B\1.flac` | `TARGET\A\B\1.flac` | `TARGET\1.flac` |
| `A\C\2.flac` | `TARGET\A\C\2.flac` | `TARGET\2.flac` |

目标目录需要完整本地路径或 UNC 路径，不额外套上 `Artist` 这一层。目标文件已存在，或扁平存放产生重名时，会在执行前阻止整批操作，不覆盖文件。

单曲模式执行中逐首报告结果，某首失败后继续处理其他曲目。未完成副本会尝试清理，清理失败会明确提示。移动会在完整复制及元数据保存成功后删除源文件；删除失败时保留两份并报告「已复制，源文件未删除」。成功移动的曲目从当前曲库和图表移除。

文件整理期间无法扫描或分析。源文件在分析后发生变化，不限制整理，无需为整理重新分析；预览后范围、源文件或目标发生变化时，会拒绝执行，须重新预览并核对实际范围。若请求中断，请核对源目录与目标目录，再决定如何处理剩余文件。

## 会话缓存

缓存和 FFmpeg 临时文件位于**启动工作目录**下随机命名的 `.lossless-lens-*` 子目录，`--folder` 不改变缓存位置。启动目录必须可写。缓存保存显示分辨率的完整分析数据，不保存原始 PCM 或完整 STFT；内存保留最近 12 首完整结果。

缓存按路径、大小和纳秒修改时间校验，文件变化或缓存损坏时重建；保持相同大小和修改时间的外部修改无法被识别。缓存随分析曲目数增长。

在终端按 Ctrl+C 正常退出会删除本次会话目录；关闭浏览器不会停止服务。强制结束、崩溃或断电可能留下目录，确认对应服务已停止后可手动删除。

## 命令行

CLI 的文件夹扫描以 FLAC 为目标；Web 的多格式扩展不改变命令行入口。

本文用 `<env>` 表示项目 Conda 环境目录：用 `conda env create -f environment.yml` 创建（默认环境名 `lossless-lens`，可加 `-n <名称>` 自定名称），`conda env list` 可查看路径。`environment.yml` 早期版本的环境名是 `flac-forensics`：已建好的旧环境可以继续使用，命令里换成旧环境的路径或名称即可；也可以用 `conda env create -f environment.yml` 重新建一个 `lossless-lens` 环境。命令直接调用 `<env>\python.exe`，无需激活环境；本仓库开发机为 `K:\DevEnv\conda\envs\lossless-lens\python.exe`（见 [AGENTS.md](../AGENTS.md)）。

```powershell
$PY = '<env>\python.exe'   # 例如 K:\DevEnv\conda\envs\lossless-lens\python.exe
# 批量分析；不指定 --csv 时写入音频文件夹中的 flac_analysis.csv
& $PY flac_forensics.py "D:\Music\album" --csv report.csv

# 单文件 FLAC / WAV，按需输出 JSON 与图表
& $PY flac_forensics.py "track.flac" --json report.json --spectrum spectrum.png --spectrogram spectrogram.png
```

批量失败文件也写入 CSV，包含 `status=error` 和原因；程序继续处理其余文件，最后返回非零退出码。

核心依赖见 [requirements.txt](../requirements.txt)。

## Windows 打包

先按首页安装 Web 依赖，停止正在运行的 LosslessLens 服务，再从项目根目录执行：

```powershell
.\build_onedir.ps1 -Python '<env>\python.exe'   # 例如 K:\DevEnv\conda\envs\lossless-lens\python.exe
```

`-Python` 填项目环境解释器的绝对路径（`<env>` 见[命令行](#命令行)）。脚本检查依赖和 exe 启动，使用所选环境的原生 DLL；打包工具、缓存及暂存产物位于 `build` 下。

最终输出为 `dist\LosslessLens`，分发时复制**整个目录**，不能只复制 exe。目标机器无需 Python 或 Conda；FFmpeg / ffprobe 不随包提供。该目录包提供 Web 入口，不包含 CLI 绘图功能。

```powershell
Set-Location .\dist\LosslessLens
.\LosslessLens.exe --folder "D:\Music" --port 19000
```

## 版本

`python web_app.py --version` 或 `LosslessLens.exe --version` 会输出当前版本号（如 `LosslessLens <版本号>`），页面页脚同步显示当前版本；版本号唯一来源为 [lossless_lens_version.py](../lossless_lens_version.py)。变更记录见 [CHANGELOG.md](../CHANGELOG.md)，许可证见 [LICENSE](../LICENSE)（MIT）。

## 开发与测试

使用项目 Conda 环境（`<env>` 见[命令行](#命令行)），JavaScript 测试另需 Node.js；完整检查与 CI 说明见 [AGENTS.md](../AGENTS.md) 与 [docs/ci.md](ci.md)：

```powershell
$PY = '<env>\python.exe'   # 例如 K:\DevEnv\conda\envs\lossless-lens\python.exe
& $PY -m pip install -r requirements-dev.txt
& $PY scripts/project_check.py
# 或分项运行：
& $PY -m unittest discover -s tests -v
node --test tests/test_library_model.js tests/test_analysis_queue.js tests/test_i18n.js tests/test_section_model.js tests/test_settings_model.js tests/test_layout_resizer.js
```

后端入口为 [web_app.py](../web_app.py)，分析和评分分别位于 [web_analysis.py](../web_analysis.py)、[web_forensics.py](../web_forensics.py)，文件整理位于 [file_operations.py](../file_operations.py)，前端位于 [web](../web)。

## 全库选择、分析详情和整父目录整理

- 「取消选择 / Clear selection」清空全部扫描曲目；「反选 / Invert selection」作用于全库，包括搜索隐藏项和目录全部后代。连续反选两次恢复原选择。无选择时取消按钮禁用；空库或任务忙时两按钮禁用。
- 「分析进度详情 / Analysis progress details」可用鼠标或键盘 Space 展开/收起，列出全部并发活跃曲目的相对路径。计数显示已处理/总数、成功、失败、未启动；已处理=成功+失败。没有单文件百分比。「停止后续分析」停止领取新曲目，等待在途请求完成；再次分析创建新一轮，计数重新开始。进程数在设置中调整。
- 整理弹窗默认仍为单曲复制。「整父目录（递归包含全部文件）」必须显式勾选，对移动和复制均有效。以所选音频的直接父目录为单位，去重同目录，合并祖先覆盖范围，保留目录本身名称和内部结构，包括其他音频、图片、隐藏文件和子目录。扫描根目录一律阻止。
- 输入目标后点击「预览实际范围」，核对服务端返回的绝对源→目标、影响音频数、全部文件/目录数和字节数，然后「确认并执行」。修改目标、处理方式、目录模式或结构选项会清除预览。预览后源或目标变化也会拒绝执行，须重新预览；已有目标不合并、不覆盖。
- 按操作单元报告成功/未完成。目录复制失败保留源；完整复制并校验后才删源。删除失败明确显示源残留、目标残留及恢复清单，部分移走的音频（含未勾选）从曲库、选择、图表和缓存清除；仍留在源的曲目可继续查看。copy 不清理曲库。
- 请求断开或服务中止时，不把请求未完成当作成功；核对源、目标及目标父目录的 `.lossless-lens-transfer-*.json` 恢复清单。先保存需要的副本，再由用户决定处理残留；不会自动覆盖或继续删除。传输中不能关闭弹窗；结束后 Escape 关闭并返回整理按钮。

### 用临时曲库复现（Windows）

以下仅生成新的临时测试文件，不指向真实曲库。在项目根目录 PowerShell 执行（需已创建项目环境；`$PY` 换成你的 `<env>\python.exe`，见[命令行](#命令行)）：

```powershell
$PY = 'K:\DevEnv\conda\envs\lossless-lens\python.exe'
$trialRoot = Join-Path $env:TEMP ("ll-ui-trial-" + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $trialRoot | Out-Null
@'
import sys
from pathlib import Path
import numpy as np
import soundfile as sf
root = Path(sys.argv[1])
for name in ['albumA/one.flac', 'albumA/two.flac', 'albumA/sub/three.flac', 'albumB/four.flac', 'root.flac']:
    p = root / name
    p.parent.mkdir(parents=True, exist_ok=True)
    sf.write(p, .3*np.sin(2*np.pi*440*np.arange(44100*3)/44100), 44100, subtype='PCM_24')
for name in ['albumA/cover.jpg', 'albumA/.hidden', 'albumA/sub/notes.txt']:
    (root/name).write_bytes(b'fixture companion')
(root/'bad.wav').write_bytes(b'broken audio')
'@ | & $PY - $trialRoot
& $PY web_app.py --folder $trialRoot --port 0 --no-browser
```

1. 打开终端输出的 127.0.0.1 URL。搜索 `one` 后反选，应勾选全库 6 项；再反选回到零。勾选目录、部分后代、反选两次，核对全选和目录部分勾选。切换中英文；空文件夹及分析中核对禁用状态。
2. 设置 2 个分析进程，全选分析并展开详情，观察两个活跃路径；停止后等待排空，再分析，最终 6 项中 5 成功、1 坏音频失败，无遗留活跃项。
3. 对比 albumA 两首直接子曲目以建立图表缓存；仅保留 one 的选择，保持默认阈值 35。打开整理，确认目录模式默认关闭。启用目录模式，目标使用试验根目录之外的新空路径，预览应为 albumA 一个单元、3 个影响音频、6 文件、2 目录。copy 后源和列表仍在，递归逐文件比较字节。
4. 改用另一个新目标，move albumA；其未勾选音频也应从列表/图表消失。选 root.flac 启用目录模式应报扫描根错误；可另造一轮试验验证预览后新增文件或创建同名目标会阻止执行。阈值不影响此整理流程。
5. 在 1440×900、390×844 检查弹窗滚动、长路径换行、错误可见性；用 Tab/Space 操作、Escape 退出弹窗。正常退出服务后只清理自己生成的试验目录和目标。

### 全库勾选与 API 兼容

曲库「全库全选」「清空勾选」「全库反选」覆盖全部扫描曲目，包括搜索隐藏项；已选 / 总数为全库计数。目录复选框只控制该目录及其子文件，部分选择显示半选状态。整理对象是打开弹窗时的全部勾选集合；整父目录模式仍扩展到父目录的完整内容，必须核对预览。

有勾选即可打开整理弹窗。分析、扫描或其他任务进行中可填写选项，等待结束后才能预览与执行；执行中禁止重复提交和关闭弹窗。

`POST /api/tracks/transfer/preview` 与 `POST /api/tracks/transfer` 的 `threshold` 字段保留整数 0–100（默认 35）的输入兼容校验，但不参与准入、对象筛选或预览令牌绑定。所有有效扫描 ID 均可整理；空 `track_ids` 仍返回 422，未知 ID 返回 404。路径安全、互斥、预览有效性、不覆盖和失败保源规则保持有效。

## 从局域网访问

默认只监听 `127.0.0.1`，只有本机能打开。要让局域网里的其他电脑访问，用 `--host` 指定监听地址，并用 `--port` 指定一个固定端口（端口固定后，其他电脑的地址和防火墙规则都不用每次改）：

```bash
# macOS / Linux：监听本机所有网卡
python web_app.py --folder ~/Music --host 0.0.0.0 --port 8765
# 无桌面环境请同时加上 --no-browser
python web_app.py --folder ~/Music --host 0.0.0.0 --port 8765 --no-browser
# 只监听某一块网卡的局域网 IP
python web_app.py --folder ~/Music --host 192.168.1.20 --port 8765
```

```powershell
# Windows (PowerShell)：监听本机所有网卡
python web_app.py --folder "D:\Music" --host 0.0.0.0 --port 8765
# 只监听某一块网卡的局域网 IP
python web_app.py --folder "D:\Music" --host 192.168.1.20 --port 8765
```

打包版同样使用这些参数（`.\LosslessLens.exe --host 0.0.0.0 --port 8765`）。

- 启动时终端会逐行打印可在局域网访问的 URL（如 `http://192.168.1.20:8765`），在其他电脑的浏览器中打开即可。
- 只接受本机名、本机网卡 IPv4 地址（指定具体 IP 时只接受该 IP）以及 `localhost` / `127.0.0.1` 作为访问地址，其他 Host 返回 400。
- 用 `0.0.0.0` 监听时，自动打开的浏览器仍使用 `http://127.0.0.1:<端口>`。
- 不传 `--host` 时行为与以前完全一样，局域网无法访问。

**安全提示**：局域网访问没有口令。同一局域网内任何人都能浏览本机文件夹，也能通过整理功能移动或复制文件。只在可信的家庭或私有网络中使用，用完即关闭服务；不要在公共网络或把端口映射到公网时使用。如果远程主机支持 SSH，优先使用 `ssh -L 8765:127.0.0.1:8765 user@remote-host` 转发而保持服务仅监听 `127.0.0.1`。

**各平台防火墙设置**：
- **Windows**：首次启动时 Windows Defender 防火墙可能弹窗询问，选择允许“专用网络”即可；若未弹窗或曾拒绝，请在“Windows Defender 防火墙 → 高级设置 → 入站规则”中为所选 TCP 端口（上例为 `8765`）新建允许规则。
- **macOS**：首次以 `--host 0.0.0.0` 启动时，若应用防火墙弹窗询问是否允许 `python` 接收传入连接，点击“允许”；也可在“系统设置 → 网络 → 防火墙 → 选项”中调整。
- **Linux**：按系统防火墙放行对应 TCP 端口，例如 Ubuntu / Debian 执行 `sudo ufw allow 8765/tcp`，Fedora / RHEL 执行 `sudo firewall-cmd --add-port=8765/tcp`（如需重启保留，加 `--permanent` 后执行 `sudo firewall-cmd --reload`）。
