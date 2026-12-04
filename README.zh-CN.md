# LosslessLens

[English](README.md) | **简体中文** | [繁體中文](README.zh-TW.md) | [日本語](README.ja.md)

本地音频筛查与频谱对比工具。批量查看歌曲中可能存在的有损转码、升采样和位深补零迹象，并在 2D / 3D 工作台中深入对比频谱与时频细节。

**[Windows 下载使用](#windows-下载使用无需-python)** · [从源码运行](#从源码运行) · [界面预览](#界面预览) · [使用指南](docs/usage.md) · [命令行用法](docs/usage.md#命令行)

> 评分表示可疑特征强度，不是真伪概率。录音带宽、母带滤波等也会触发提示；未检出异常不等于确认真实无损。

## 功能

- **批量筛查**：递归扫描曲库，按文件或文件夹勾选，多进程分析，逐首显示评分、判断依据与底部焦点技术信息条；可展开「分析进度详情」查看实时活跃曲目与已处理 / 成功 / 失败 / 未启动数量。
- **2D / 3D 频谱对比**：2D 与 3D 合并为同一选曲上限，**默认最多 10 首**，可在「设置」中调整为 **1–20 首**；统一频率、时间轴与色阶，支持导出 PNG。
- **图例显隐开关**：在图例中直接开关单首曲目的显示状态，同步控制 2D / 3D 频谱图与时频分布图，提供「全部显示」一键恢复，并支持单击聚焦联动曲库。
- **3D 交互式频率截面**：悬停 3D 频谱即可查看柔和半透明频率截面虚影、边角 `kHz` 频率徽章以及以高亮曲线为基准的逐曲目 `Δ dB` 读数；截面平面、差分线与点的配色和透明度默认柔和淡雅，可在「设置」实时调整。
- **可调节分区布局与 4 分组设置**：支持拖拽左右分栏与频谱图、时频图底边共 3 条边界，2D / 3D 图表高度分别持久化并在刷新后保留（双击恢复单项默认）。「设置」弹窗分为*歌曲分析与筛查*、*图表对比*、*3D 频谱配色*、*工作区布局* 4 组卡片。
- **全库选择与曲目整理**：全库全选、清空勾选、全库反选与「勾选可疑」均覆盖全部扫描曲目（含搜索隐藏项）；可复制或移动全部已勾选曲目（或勾选递归整父目录），执行前先预览实际范围，绝不覆盖已有文件。
- **多格式与本机隐私**：支持 FLAC、WAV、AIFF、MP3、M4A、AAC、OGG、Opus 等（部分格式需 FFmpeg）。服务默认仅监听 `127.0.0.1`（可通过 `--host` 按需开启局域网访问），图表资源离线内置，音频不上传云端，会话缓存避免重复分析。

## 界面预览

**曲库筛查与 2D 对比**

![曲库分析结果、紧凑单行工具栏、图例显隐开关、2D 叠加频谱与 2×2 时频分布图](docs/images/2d-comparison.png)

**3D 斜向堆叠与频率截面**

![3D 斜向堆叠频谱、柔和淡色频率截面虚影、边角 kHz 频率徽章、截面读数与 3D 分层时频图](docs/images/3d-comparison.png)

**4 分组设置弹窗**

![包含歌曲分析与筛查、图表对比、3D 频谱配色与工作区布局 4 组卡片的设置弹窗](docs/images/settings-dialog.png)

截图使用合成的 48 kHz / 24-bit 演示音频（宽频信号、16 kHz 低通、16-bit 补零与温和母带衰减）。界面支持 English 与简体中文，可在页面右上角切换。

## Windows 下载使用（无需 Python）

1. 在[最新 Release](https://github.com/Koha9/lossless-lens/releases/latest)下载 **LosslessLens-windows-x64.zip**。
2. 把 zip **完整解压**到任意文件夹（不要在压缩包内直接运行）。
3. 双击 **LosslessLens.exe**，会打开控制台窗口并自动启动浏览器；在页面输入音乐文件夹，勾选曲目后点击「分析所选」。
4. 关闭控制台窗口即可退出。

若 SmartScreen 提示未签名，点击「更多信息 → 仍要运行」。MP3/M4A/AAC/OGG 等格式可能需要将 [FFmpeg](docs/usage.md#音频格式与-ffmpeg) 加入 `PATH`。开发者可用 `.\build_onedir.ps1 -Zip` 自行打包，或推送 `v*` 标签由 GitHub Actions 自动发布。

## 从源码运行

支持在 **macOS、Linux、Windows** 上不使用打包版直接运行。需要 **Python 3.10+**，推荐 **Python 3.12**。

**方式 1：`venv + pip`（未安装 Conda 时推荐）：**

```sh
git clone https://github.com/Koha9/lossless-lens.git
cd lossless-lens

# macOS / Linux（Linux 需先装系统 libsndfile，如 Ubuntu/Debian: sudo apt install -y python3-venv libsndfile1 ffmpeg）
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -U pip
python -m pip install -r requirements-web.txt
python web_app.py --folder ~/Music
```

```powershell
# Windows (PowerShell：直接调用 .venv 内的 python.exe，无需启用 Activate.ps1)
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -U pip
.\.venv\Scripts\python.exe -m pip install -r requirements-web.txt
.\.venv\Scripts\python.exe web_app.py --folder "D:\Music"
```

**方式 2：Conda / Miniforge：**

```sh
conda env create -f environment.yml
conda run -n lossless-lens python -m pip install -r requirements-web.txt
conda run --no-capture-output -n lossless-lens python web_app.py --folder ~/Music
```

三平台完整依赖安装（Linux `libsndfile`、三平台 FFmpeg）、无桌面 / SSH / WSL2、局域网访问（`--host`）与常见排错，请查看**[macOS / Linux / Windows 完整源码运行指南](docs/usage.md#从源码运行)**。

打开控制台打印的地址（形如 `http://127.0.0.1:<port>`，端口由系统自动分配），勾选曲目后点击「分析所选」或「生成对比」。首次扫描只列出文件，不自动分析。

- 将 `~/Music` 或 `D:\Music` 替换为音频目录（Windows 也支持 UNC 路径）。常用参数：`--folder`（默认启动目录）、`--port`（默认 `0` 自动分配）、`--host 0.0.0.0`（可选局域网访问，无口令认证，见[从局域网访问](docs/usage.md#从局域网访问)）、`--no-browser`（无桌面 / SSH / WSL2 必用）。
- SoundFile 无法解码的格式需要 **FFmpeg / ffprobe**，配置方法见[音频格式与 FFmpeg](docs/usage.md#音频格式与-ffmpeg)。
- 在终端按 **Ctrl+C** 停止服务。关闭浏览器不会退出服务。

## 使用提示

1. 打开「设置」配置分析进程数、可疑勾选阈值、2D/3D 对比曲目上限（1–20 首）、3D 截面配色与透明度，或重置工作区默认分区大小。
2. 勾选曲目（「全库全选」「清空勾选」「全库反选」作用于全库，含搜索隐藏项），点击「分析所选」；展开「分析进度详情」可查看全部活跃曲目与计数。
3. 点击「生成对比」在 **2D 对比**或 **3D 斜向堆叠**模式查看图表：可用图例眼睛开关同步显隐双图曲目、拖拽分割条调节分区尺寸，或在 3D 频谱上悬停查看频率截面与 `Δ dB` 读数。
4. 点击「勾选可疑」用评分不低于阈值的已分析曲目替换当前勾选（含搜索隐藏项）。点击「整理勾选」可处理**全部已勾选曲目**（无需先分析或达到阈值），或勾选「整父目录（递归包含全部文件）」，预览实际范围后确认执行；不覆盖已有目标，移动仅在完整复制成功后删除源文件。

分析本身不改写音频。图表按每首曲目的峰值归一化，适合比较频率分布，**不能比较绝对响度**。文件整理规则、缓存位置和评分说明见[使用指南](docs/usage.md)。

## 其他用法

```sh
# 批量分析 FLAC，导出 CSV
conda run -n lossless-lens python flac_forensics.py "D:\Music\album" --csv report.csv

# 单文件报告与图表
conda run -n lossless-lens python flac_forensics.py "track.flac" --json report.json --spectrum spectrum.png --spectrogram spectrogram.png
```

- **Windows 目录包**：支持构建无需 Python 的 Web 入口，见[打包说明](docs/usage.md#windows-打包)。
- **开发与 CI**：见[开发与测试](docs/usage.md#开发与测试)与 [CI 说明](docs/ci.md)。

## 项目说明

本项目包含大量 AI 辅助生成的代码，尚未经过全面审查。适合个人筛查与对比，不应将结果作为音源真伪的唯一依据。

## 版本与许可证

- 版本查看：`python web_app.py --version` 或 `LosslessLens.exe --version`；页面页脚同样显示当前版本。变更记录见 [CHANGELOG.md](CHANGELOG.md)。
- 本项目以 [MIT 许可证](LICENSE) 发布。
