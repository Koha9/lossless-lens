# LosslessLens

[English](README.md) | **简体中文** | [繁體中文](README.zh-TW.md) | [日本語](README.ja.md)

本地音频筛查与频谱对比工具。批量查看歌曲中可能存在的有损转码、升采样和位深补零迹象，再用 2D / 3D 图表对比细节。

**[Windows 下载使用](#windows-下载使用无需-python)** · [从源码运行](#从源码运行) · [使用指南](docs/usage.md) · [命令行用法](docs/usage.md#命令行)

> 评分表示可疑特征强度，不是真伪概率。录音带宽、母带滤波等也会触发提示；未检出异常不等于确认真实无损。

## 功能

- **批量筛查**：递归扫描曲库，按文件或文件夹选择，多进程分析，逐首显示评分与判断依据。
- **频谱对比**：2D 最多对比 4 首，3D 最多 8 首；统一频率、时间与色阶，支持导出 PNG。
- **全库选择**：全库全选、清空勾选和全库反选，覆盖全部扫描曲目（含搜索隐藏项），已选 / 总数为全库计数。
- **分析进度详情**：可展开列出全部正在处理的曲目，并显示已处理、成功、失败和未启动数量。
- **曲目整理**：复制或移动全部已勾选曲目，也可选择递归整父目录，执行前先预览实际范围。评分阈值只影响「勾选可疑」，不限制可整理的范围；默认保留目录结构，不覆盖已有文件。
- **多格式支持**：FLAC、WAV、AIFF、MP3、M4A、AAC、OGG、Opus 等，部分格式需要 FFmpeg。
- **本机处理**：服务默认仅监听 `127.0.0.1`（可用 `--host` 开启局域网访问），图表资源随依赖提供，音频不上传云端；会话缓存减少重复分析。

## 界面预览

**曲库筛查与 2D 对比**

![曲库中的分析状态、叠加频谱和并排时频图](docs/images/2d-comparison.png)

**3D 斜向堆叠**

![多首曲目的三维频谱和分层时频图](docs/images/3d-comparison.png)

截图使用合成演示音频，展示宽频信号、16 kHz 低通和 16-bit 补零特征。界面支持 English 与简体中文，可在页面右上角切换。

## Windows 下载使用（无需 Python）

1. 在[最新 Release](https://github.com/Koha9/lossless-lens/releases/latest)下载 **LosslessLens-windows-x64.zip**。
2. 把 zip **完整解压**到任意文件夹（不要在压缩包内直接运行）。
3. 双击 **LosslessLens.exe**，会出现黑色窗口并自动打开浏览器；在页面输入音乐文件夹，选择曲目后点击“分析”。
4. 关闭黑色窗口即可退出。

若 SmartScreen 提示未签名，点击“更多信息 → 仍要运行”。MP3/M4A/OGG 等格式可能需要把 [FFmpeg](docs/usage.md#音频格式与-ffmpeg) 加入 PATH。开发者可用 `.\build_onedir.ps1 -Zip` 自行打包，或推送 `v*` 标签由 GitHub Actions 自动发布。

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

三平台完整依赖安装（Linux `libsndfile`、macOS/Linux/Windows FFmpeg）、无桌面 / SSH / WSL2 运行方式与常见排错，请查看**[macOS / Linux / Windows 完整源码运行指南](docs/usage.md#从源码运行)**。

打开控制台打印的地址（形如 `http://127.0.0.1:<port>`，端口由系统自动分配），勾选曲目后点击「分析所选」或「生成对比」。首次扫描只列出文件，不自动分析。

- 将 `~/Music` 或 `D:\Music` 替换为音频目录（Windows 也支持 UNC 路径）。常用参数：`--folder`（默认启动目录）、`--port`（默认 `0` 自动分配）、`--host 0.0.0.0`（可选局域网访问，无口令认证）、`--no-browser`（无桌面 / SSH / WSL2 必用）。
- SoundFile 无法解码的格式需要 **FFmpeg / ffprobe**，配置方法见[使用指南](docs/usage.md#音频格式与-ffmpeg)。
- 在终端按 **Ctrl+C** 停止服务。关闭浏览器不会退出服务。

## 使用提示

1. 在「设置」中调整分析进程数与可疑勾选阈值；点击保存后生效。
2. 勾选曲目（「全库全选」「清空勾选」「全库反选」作用于全库，含搜索隐藏项），点击「分析所选」；展开「分析进度详情」可查看全部活跃曲目及已处理 / 成功 / 失败 / 未启动数量。
3. 「勾选可疑」用评分不低于阈值的已分析曲目替换当前勾选（含搜索隐藏项）。阈值只影响此按钮，不限制移动／复制范围。
4. 点击「整理勾选」。它处理**全部已勾选曲目**，无需先分析，也不要求达到阈值。勾选「整父目录（递归包含全部文件）」会整理每首曲目的完整父目录（含封面、其他文件和子目录；扫描根目录会被拒绝）；点击「预览实际范围」核对源→目标路径与数量后「确认并执行」。已有目标不会合并或覆盖；移动会在完整复制成功后删除源文件，请先查看评分依据。

分析本身不改写音频。图表按每首曲目的峰值归一化，适合比较频率分布，**不能比较绝对响度**。文件整理规则、缓存位置和评分说明见[使用指南](docs/usage.md)。

## 其他用法

```sh
# 批量分析 FLAC，导出 CSV
conda run -n lossless-lens python flac_forensics.py "D:\Music\album" --csv report.csv

# 单文件报告与图表
conda run -n lossless-lens python flac_forensics.py "track.flac" --json report.json --spectrum spectrum.png --spectrogram spectrogram.png
```

- **Windows 目录包**：支持构建无需 Python 的 Web 入口，见[打包说明](docs/usage.md#windows-打包)。
- **开发与测试**：见[开发说明](docs/usage.md#开发与测试)。

## 项目说明

本项目包含大量 AI 辅助生成的代码，尚未经过全面审查。适合个人筛查与对比，不应将结果作为音源真伪的唯一依据。

## 版本与许可证

- 版本查看：`python web_app.py --version` 或 `LosslessLens.exe --version`（输出 `LosslessLens 0.4.0`）；页面页脚同样显示 `v0.4.0`。变更记录见 [CHANGELOG.md](CHANGELOG.md)。
- 本项目以 [MIT 许可证](LICENSE) 发布。
