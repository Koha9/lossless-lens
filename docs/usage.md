# LosslessLens 使用指南

[English overview](../README.md) · [简体中文首页](../README.zh-CN.md)

## 音频格式与 FFmpeg

Web UI 支持 FLAC、WAV/WAVE、AIFF/AIFC、MP3/MP2、M4A/M4B、AAC、OGG/OGA、Opus、WMA、APE、WavPack（WV）和 CAF。优先通过 SoundFile 解码；M4A、AAC、WMA、APE 等可能需要 FFmpeg 回退，实际支持情况取决于解码器构建和文件完整性。不支持加密音频。

让 `ffmpeg` 和 `ffprobe` 在 PATH 中可用，或在启动前指定 FFmpeg 路径，同目录放置 `ffprobe.exe`：

```powershell
$env:FLAC_FORENSICS_FFMPEG = "C:\Tools\ffmpeg\bin\ffmpeg.exe"
```

回退解码读取第一条音轨，保留采样率和声道数，临时保存为浮点 PCM。临时磁盘空间约为 `时长秒 × 采样率 × 声道数 × 8` 字节，处理后清理。并发解码会增加空间占用。

## 曲库与分析设置

界面默认使用英文，可在页面右上角切换为简体中文；选择会保存在当前浏览器。以下操作名称以中文界面为例。

- 支持目录树、列表、文件夹递归勾选和名称搜索。搜索只过滤显示，勾选文件夹及「全部文件」仍包含隐藏的子文件。
- 批量分析不限 2D / 3D 的对比数量。失败不阻断后续曲目；「停止后续分析」会等待正在处理的曲目完成。
- 「分析进程数」可设为 1–32，默认取逻辑 CPU 核心数与 4 中的较小值，1 为串行。更多进程会增加资源占用，不保证总是更快。
- 设置保存在当前浏览器，点击保存后应用。任务进行中可以查看设置，完成后再修改。
- 刷新页面或重新扫描会清除界面的分析状态；再次请求可复用本次服务会话的缓存。

## 评分与图表

Web 筛查综合高频截止、位深补零和高采样率低带宽特征，输出 0–100 的启发式特征评分，35 分及以上标为可疑，当前最高输出为 95。静音、过短音频、未知编码和已知有损格式单独标注，不给出同类评分。

绿色表示本次未检出明显特征，不代表确认来源真实。文件夹颜色取已完成子文件的最高评分，不代表整个文件夹都可疑。录音设备、老母带、低通滤波、DSP 和重采样都可能产生相似特征。

图表覆盖整首音频，使用最多 8192 点 Hann 窗、50% 重叠 FFT，按声道平均功率，避免反相声道抵消。频谱与时频图分别按每首曲目的峰值归一化，适合比较形状，不能比较绝对响度。

时频图聚合到最多 513 × 320 格，每格保留最大能量；3D 再聚合至最多 129 × 128 格。悬停数值是显示分辨率的数据。3D 高度表示曲目层，颜色表示相对功率。页面底部的读图说明也可随时查阅。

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

`python web_app.py --version` 或 `LosslessLens.exe --version` 输出 `LosslessLens 0.4.0`；页面页脚显示 `v0.4.0`。变更记录见 [CHANGELOG.md](../CHANGELOG.md)，许可证见 [LICENSE](../LICENSE)（MIT）。

## 开发与测试

使用项目 Conda 环境（`<env>` 见[命令行](#命令行)），JavaScript 测试另需 Node.js；完整检查命令见 [AGENTS.md](../AGENTS.md)：

```powershell
$PY = '<env>\python.exe'   # 例如 K:\DevEnv\conda\envs\lossless-lens\python.exe
& $PY -m pip install -r requirements-dev.txt
& $PY -m unittest discover -s tests -v
node --test tests/test_library_model.js tests/test_analysis_queue.js tests/test_i18n.js tests/test_section_model.js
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

```powershell
# 监听本机所有网卡
python web_app.py --folder D:\Music --host 0.0.0.0 --port 8765
# 只监听某一块网卡的局域网 IP
python web_app.py --folder D:\Music --host 192.168.1.20 --port 8765
```

打包版同样使用这些参数（`.\LosslessLens.exe --host 0.0.0.0 --port 8765`）。

- 启动时终端会逐行打印可在局域网访问的 URL（如 `http://192.168.1.20:8765`），在其他电脑的浏览器中打开即可。
- 只接受本机名、本机网卡 IPv4 地址（指定具体 IP 时只接受该 IP）以及 `localhost` / `127.0.0.1` 作为访问地址，其他 Host 返回 400。
- 用 `0.0.0.0` 监听时，自动打开的浏览器仍使用 `http://127.0.0.1:<端口>`。
- 不传 `--host` 时行为与以前完全一样，局域网无法访问。

**安全提示**：局域网访问没有口令。同一局域网内任何人都能浏览本机文件夹，也能通过整理功能移动或复制文件。只在可信的家庭或私有网络中使用，用完即关闭服务；不要在公共网络或把端口映射到公网时使用。

**Windows 防火墙**：其他电脑能否连上，还取决于 Windows 防火墙是否放行所用的 TCP 端口（上例为 8765）。首次启动时 Windows 可能弹窗询问，选择允许“专用网络”即可；如果没有弹窗或之前拒绝过，需要在“Windows Defender 防火墙 → 高级设置 → 入站规则”中为该端口新建允许规则。
