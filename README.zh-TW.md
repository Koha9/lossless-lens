# LosslessLens

[English](README.md) | [简体中文](README.zh-CN.md) | **繁體中文** | [日本語](README.ja.md)

本機音訊篩查與頻譜比較工具。批次檢視歌曲中可能存在的有損轉碼、升頻和位元深度補零跡象，並在 2D / 3D 工作台中深入比較頻譜與時頻細節。

**[Windows 下載使用](#windows-下載使用無需-python)** · [從原始碼執行](#從原始碼執行) · [介面預覽](#介面預覽) · [使用指南（簡體中文）](docs/usage.md) · [命令列](#其他用法)

> 分數表示可疑特徵的強度，不是真偽機率。錄音頻寬、母帶濾波等也會觸發提示；未檢出異常不代表已確認是真正的無損來源。

## 功能

- **批次篩查**：遞迴掃描曲庫，依檔案或資料夾勾選，以多行程分析，逐首顯示分數、判斷依據與底部焦點技術資訊列；可展開 **Analysis progress details** 檢視進行中曲目與已處理 / 成功 / 失敗 / 未啟動數量。
- **2D / 3D 頻譜比較**：2D 與 3D 合併為同一選曲上限，**預設最多 10 首**，可在 **Settings** 中調整為 **1–20 首**；統一頻率、時間軸與色階，支援匯出 PNG。
- **圖例顯示開關**：直接在圖例透過眼睛開關控制單首曲目的顯示狀態，同步套用於 2D / 3D 頻譜圖與時頻分布圖，附 **Show all** 一鍵恢復，並支援按一下聚焦連動曲庫。
- **3D 互動式頻率截面**：游標移至 3D 頻譜上方即可檢視柔和半透明頻率截面虛影、邊角 `kHz` 頻率徽章，以及以高亮曲線為基準的逐曲目 `Δ dB` 讀數；截面平面、差分線與點的配色和透明度預設為柔和淡色，可在 **Settings** 即時調整。
- **可調整分區版面與 4 分組設定**：支援拖曳左右分欄與頻譜圖、時頻圖底邊共 3 條邊界，2D / 3D 圖表高度分別保存並於重新整理後保留（按兩下恢復單項預設）。**Settings** 對話方塊分為*歌曲分析與篩查（Analysis & screening）*、*圖表比較（Chart comparison）*、*3D 頻譜配色（3D spectrum colors）*、*工作區版面（Workspace layout）* 4 組卡片。
- **全庫選取與曲目整理**：全庫全選、清除勾選、全庫反選與 **Select suspicious** 均涵蓋所有已掃描曲目（含搜尋隱藏項）；可複製或移動所有已勾選曲目（或遞迴整個父目錄），執行前先預覽實際範圍，絕不覆寫既有檔案。
- **多格式與本機隱私**：支援 FLAC、WAV、AIFF、MP3、M4A、AAC、OGG、Opus 等（部分格式需 FFmpeg）。服務預設僅監聽 `127.0.0.1`（可透過 `--host` 按需開啟區網存取），圖表資源離線內建，音訊不上傳雲端，工作階段快取可減少重複分析。

## 介面預覽

**曲庫篩查與 2D 比較**

![曲庫分析狀態、精簡單列工具列、圖例顯隱開關、2D 疊加頻譜與 2×2 時頻分布圖](docs/images/2d-comparison.png)

**3D 斜向堆疊與頻率截面**

![3D 斜向堆疊頻譜、柔和淡色頻率截面虛影、邊角 kHz 頻率徽章、截面讀數與 3D 分層時頻圖](docs/images/3d-comparison.png)

**4 分組設定對話方塊**

![包含 Analysis & screening、Chart comparison、3D spectrum colors 與 Workspace layout 4 組卡片的 Settings 對話方塊](docs/images/settings-dialog.png)

截圖使用合成的 48 kHz / 24-bit 示範音訊（寬頻訊號、16 kHz 低通、16-bit 補零與溫和母帶滾降）。介面支援 English 與簡體中文，可在頁面右上角切換。

## Windows 下載使用（無需 Python）

1. 在[最新 Release](https://github.com/Koha9/lossless-lens/releases/latest)下載 **LosslessLens-windows-x64.zip**。
2. 將 zip **完整解壓縮**到任意資料夾（請勿在壓縮檔內直接執行）。
3. 按兩下 **LosslessLens.exe**，會開啟主控台視窗並自動啟動瀏覽器；在頁面輸入音樂資料夾後勾選曲目並點擊 **Analyze selected**。
4. 關閉主控台視窗即可結束。

SmartScreen 若提示未簽署，請點「其他資訊 → 仍要執行」。MP3/M4A/AAC/OGG 等格式可能需要將 [FFmpeg](docs/usage.md#音频格式与-ffmpeg) 加入 `PATH`。開發者可用 `.\build_onedir.ps1 -Zip` 自行打包，或推送 `v*` 標籤由 GitHub Actions 自動發布。

## 從原始碼執行

支援在 **macOS、Linux、Windows** 上不使用打包版直接執行。需要 **Python 3.10+**，建議使用 **Python 3.12**。

**方式 1：`venv + pip`（未安裝 Conda 時推薦）：**

```sh
git clone https://github.com/Koha9/lossless-lens.git
cd lossless-lens

# macOS / Linux（Linux 需先安裝系統 libsndfile，如 Ubuntu/Debian: sudo apt install -y python3-venv libsndfile1 ffmpeg）
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -U pip
python -m pip install -r requirements-web.txt
python web_app.py --folder ~/Music
```

```powershell
# Windows (PowerShell：直接呼叫 .venv 內的 python.exe，無需啟用 Activate.ps1)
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

三平台完整相依套件安裝（Linux `libsndfile`、三平台 FFmpeg）、無桌面 / SSH / WSL2、區網存取（`--host`）與常見排錯，請參閱**[macOS / Linux / Windows 完整原始碼執行指南（簡體中文）](docs/usage.md#从源码运行)**。

開啟主控台列印的位址（形如 `http://127.0.0.1:<port>`，連接埠由系統自動分配），勾選曲目後點擊 **Analyze selected** 或 **Compare**。首次掃描只列出檔案，不會自動分析。

- 將 `~/Music` 或 `D:\Music` 替換為音訊目錄（Windows 也支援 UNC 路徑）。常用參數：`--folder`（預設啟動目錄）、`--port`（預設 `0` 自動分配）、`--host 0.0.0.0`（選用區網存取，無密碼驗證，見[從區網存取（簡體中文）](docs/usage.md#从局域网访问)）、`--no-browser`（無桌面 / SSH / WSL2 必用）。
- SoundFile 無法解碼的格式需要 **FFmpeg / ffprobe**，設定方式請參閱[音訊格式與 FFmpeg（簡體中文）](docs/usage.md#音频格式与-ffmpeg)。
- 在終端機按 **Ctrl+C** 停止服務。關閉瀏覽器不會結束服務。

## 使用提示

1. 開啟 **Settings** 設定分析行程數、可疑勾選門檻、2D/3D 比較曲目上限（1–20 首）、3D 截面配色與透明度，或重設工作區預設分區大小。
2. 勾選曲目（**Select entire library**、**Clear selection**、**Invert entire library** 作用於全庫，含搜尋隱藏項），點擊 **Analyze selected**；展開 **Analysis progress details** 可檢視所有進行中的曲目與計數。
3. 點擊 **Compare** 在 **2D comparison** 或 **3D stacked** 模式檢視圖表：可透過圖例眼睛開關同步顯隱雙圖曲目、拖曳分隔條調整分區尺寸，或在 3D 頻譜上懸停檢視頻率截面與 `Δ dB` 讀數。
4. 點擊 **Select suspicious** 以分數不低於門檻的已分析曲目取代目前勾選（含搜尋隱藏項）。點擊 **Move / copy** 可處理**所有已勾選曲目**（不需先分析或達到門檻），或勾選 **Whole parent folder (all recursive contents)**，預覽實際範圍後確認執行；不覆寫既有目標，移動僅於完整複製成功後刪除來源檔案。

分析本身不會改寫音訊。圖表依每首曲目的峰值正規化，適合比較頻率分布，**無法比較絕對響度**。檔案整理規則、快取位置及評分說明請參閱[使用指南（簡體中文）](docs/usage.md)。

## 其他用法

```sh
# 批次分析 FLAC，匯出 CSV
conda run -n lossless-lens python flac_forensics.py "D:\Music\album" --csv report.csv

# 單一檔案的報告與圖表
conda run -n lossless-lens python flac_forensics.py "track.flac" --json report.json --spectrum spectrum.png --spectrogram spectrogram.png
```

- **Windows 目錄套件**：可建置不需 Python 的 Web 入口，請參閱[打包說明（簡體中文）](docs/usage.md#windows-打包)。
- **開發與 CI**：請參閱[開發說明（簡體中文）](docs/usage.md#开发与测试)與 [CI 說明（簡體中文）](docs/ci.md)。

## 專案說明

本專案包含大量 AI 輔助產生的程式碼，尚未經過全面審查。適合個人篩查與比較，不應將結果作為音源真偽的唯一依據。

## 版本與授權

- 查看版本：`python web_app.py --version` 或 `LosslessLens.exe --version`；頁面頁尾也會顯示目前版本。變更記錄見 [CHANGELOG.md](CHANGELOG.md)。
- 本專案以 [MIT 授權](LICENSE) 發布。
