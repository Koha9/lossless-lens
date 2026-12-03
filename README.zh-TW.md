# LosslessLens

[English](README.md) | [简体中文](README.zh-CN.md) | **繁體中文** | [日本語](README.ja.md)

本機音訊篩查與頻譜比較工具。批次檢視歌曲中可能存在的有損轉碼、升頻和位元深度補零跡象，再透過 2D / 3D 圖表比較細節。

**[Windows 下載使用](#windows-下載使用無需-python)** · [從原始碼執行](#從原始碼執行) · [使用指南（簡體中文）](docs/usage.md) · [命令列](#其他用法)

> 分數表示可疑特徵的強度，不是真偽機率。錄音頻寬、母帶濾波等也會觸發提示；未檢出異常不代表已確認是真正的無損來源。

## 功能

- **批次篩查**：遞迴掃描曲庫，依檔案或資料夾選取，以多行程分析，逐首顯示分數與判斷依據。
- **頻譜比較**：2D 最多比較 4 首，3D 最多 8 首；統一頻率、時間與色階，支援匯出 PNG。
- **全庫選取**：全庫全選、清除勾選與全庫反選，涵蓋所有已掃描曲目（含搜尋隱藏項），已選 / 總數為全庫計數。
- **分析進度詳情**：可展開列出所有正在處理的曲目，並顯示已處理、成功、失敗與未啟動數量。
- **曲目整理**：複製或移動所有已勾選曲目，也可選擇遞迴整個父目錄，執行前先預覽實際範圍。分數門檻只影響「勾選可疑」，不限制可整理的範圍；預設保留目錄結構，不覆寫既有檔案。
- **多格式支援**：FLAC、WAV、AIFF、MP3、M4A、AAC、OGG、Opus 等，部分格式需要 FFmpeg。
- **本機處理**：服務預設僅監聽 `127.0.0.1`（可用 `--host` 開啟區網存取），圖表資源隨相依套件提供，音訊不上傳雲端；工作階段快取可減少重複分析。

## 介面預覽

**曲庫篩查與 2D 比較**

![曲庫中的分析狀態、疊加頻譜及並排時頻圖](docs/images/2d-comparison.png)

**3D 斜向堆疊**

![多首曲目的三維頻譜與分層時頻圖](docs/images/3d-comparison.png)

截圖使用合成示範音訊，展示寬頻訊號、16 kHz 低通與 16-bit 補零特徵。介面支援 English 與簡體中文，可在頁面右上角切換。

## Windows 下載使用（無需 Python）

1. 在[最新 Release](https://github.com/Koha9/lossless-lens/releases/latest)下載 **LosslessLens-windows-x64.zip**。
2. 將 zip **完整解壓縮**到任意資料夾。
3. 按兩下 **LosslessLens.exe**，會出現黑色視窗並自動開啟瀏覽器；在頁面輸入音樂資料夾後選擇曲目進行分析。
4. 關閉黑色視窗即可結束。

SmartScreen 若提示未簽署，請點「其他資訊 → 仍要執行」。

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

三平台完整相依套件安裝（Linux `libsndfile`、macOS/Linux/Windows FFmpeg）、無桌面 / SSH / WSL2 執行方式與常見排錯，請參閱**[macOS / Linux / Windows 完整原始碼執行指南（簡體中文）](docs/usage.md#从源码运行)**。

開啟主控台列印的位址（形如 `http://127.0.0.1:<port>`，連接埠由系統自動分配），勾選曲目後點擊 **Analyze selected** 或 **Compare**。首次掃描只列出檔案，不會自動分析。

- 將 `~/Music` 或 `D:\Music` 替換為音訊目錄（Windows 也支援 UNC 路徑）。常用參數：`--folder`（預設啟動目錄）、`--port`（預設 `0` 自動分配）、`--host 0.0.0.0`（選用區網存取，無密碼驗證）、`--no-browser`（無桌面 / SSH / WSL2 必用）。
- SoundFile 無法解碼的格式需要 **FFmpeg / ffprobe**，設定方式請參閱[使用指南（簡體中文）](docs/usage.md#音频格式与-ffmpeg)。
- 在終端機按 **Ctrl+C** 停止服務。關閉瀏覽器不會結束服務。

## 使用提示

1. 在 **Settings** 中調整分析行程數與可疑曲目勾選門檻，儲存後生效。
2. 勾選曲目（**Select entire library**、**Clear selection**、**Invert entire library** 作用於全庫，含搜尋隱藏項），點擊 **Analyze selected**；展開 **Analysis progress details** 可查看所有進行中的曲目，以及已處理 / 成功 / 失敗 / 未啟動數量。
3. **Select suspicious** 以分數不低於門檻的已分析曲目取代目前勾選（含搜尋隱藏項）。門檻只影響此按鈕，不限制移動／複製範圍。
4. 開啟 **Move / copy**。它處理**所有已勾選曲目**，不需先分析，也不要求達到門檻。勾選 **Whole parent folder (all recursive contents)** 會整理每首曲目的完整父目錄（含封面、其他檔案與子目錄；掃描根目錄會被拒絕）；點擊 **Preview actual scope** 核對來源→目標路徑與數量後 **Confirm and execute**。既有目標不會合併或覆寫；移動會在完整複製成功後刪除來源檔案，請先檢視評分依據。

分析本身不會改寫音訊。圖表依每首曲目的峰值正規化，適合比較頻率分布，**無法比較絕對響度**。檔案整理規則、快取位置及評分說明請參閱[使用指南（簡體中文）](docs/usage.md)。

## 其他用法

```sh
# 批次分析 FLAC，匯出 CSV
conda run -n lossless-lens python flac_forensics.py "D:\Music\album" --csv report.csv

# 單一檔案的報告與圖表
conda run -n lossless-lens python flac_forensics.py "track.flac" --json report.json --spectrum spectrum.png --spectrogram spectrogram.png
```

- **Windows 目錄套件**：可建置不需 Python 的 Web 入口，請參閱[打包說明（簡體中文）](docs/usage.md#windows-打包)。
- **開發與測試**：請參閱[開發說明（簡體中文）](docs/usage.md#开发与测试)。

## 專案說明

本專案包含大量 AI 輔助產生的程式碼，尚未經過全面審查。適合個人篩查與比較，不應將結果作為音源真偽的唯一依據。

## 版本與授權

- 查看版本：`python web_app.py --version` 或 `LosslessLens.exe --version`（輸出 `LosslessLens 0.4.0`）；頁面頁尾也會顯示 `v0.4.0`。變更記錄見 [CHANGELOG.md](CHANGELOG.md)。
- 本專案以 [MIT 授權](LICENSE) 發布。
