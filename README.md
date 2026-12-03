# LosslessLens

**English** | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | [日本語](README.ja.md)

A local audio screening and spectrum comparison tool. Scan a music library for signs of lossy transcoding, upsampling and padded bit depth, then compare tracks in 2D or 3D.

**[Download for Windows](#download-for-windows-no-python-needed)** · [From source](#quick-start-from-source) · [Usage guide (Chinese)](docs/usage.md) · [Command line](#other-ways-to-use-it)

> Scores measure suspicious features, not authenticity probabilities. Recording bandwidth and mastering filters can produce similar signs. A clean result does not prove a genuine lossless source.

## Features

- **Batch screening:** scan folders recursively, select tracks or albums, analyze with multiple processes and inspect per-track evidence.
- **Spectrum comparison:** compare up to 4 tracks in 2D or 8 in 3D, align axes and color scales, and export PNG images.
- **Whole-library selection:** select all, clear or invert across the entire library, including tracks hidden by search; the selected/total count covers the whole library.
- **Analysis progress details:** expandable details list every track being processed, with processed, succeeded, failed and not-started counts.
- **Library organization:** copy or move every checked track (or, optionally, its whole parent folder recursively) with a preview of the real scope first. The score threshold only affects **Select suspicious**, not what can be organized. Existing files are never overwritten.
- **Multiple formats:** FLAC, WAV, AIFF, MP3, M4A, AAC, OGG, Opus and more. Some formats require FFmpeg.
- **Local processing:** the server listens on `127.0.0.1` by default (use `--host` for optional LAN access), charts use bundled resources, audio stays off the cloud, and session caching avoids repeat analysis.

## Screenshots

**Library screening and 2D comparison**

![Library results, overlaid spectra and side-by-side spectrograms](docs/images/2d-comparison.png)

**Stacked 3D comparison**

![Three-dimensional spectra and layered spectrograms](docs/images/3d-comparison.png)

Screenshots use synthetic audio illustrating broadband, a 16 kHz low-pass filter and 16-bit padding. The interface supports English and Simplified Chinese; switch languages in the header.

## Download for Windows (no Python needed)

1. Download **LosslessLens-windows-x64.zip** from the [latest release](https://github.com/Koha9/lossless-lens/releases/latest).
2. Extract the **whole zip** to any folder (do not run it from inside the zip).
3. Double-click **LosslessLens.exe**. A black window opens and your browser shows the app. Enter your music folder in the page, select tracks and click **Analyze**.
4. Close the black window to quit.

If Windows SmartScreen warns that the app is unsigned, click **More info → Run anyway**. MP3/M4A/OGG and similar formats may need [FFmpeg](docs/usage.md#音频格式与-ffmpeg) on PATH. Developers can build the zip with `.\build_onedir.ps1 -Zip`, or push a `v*` tag to have GitHub Actions publish it.

## Quick start (from source)

Runs on **macOS, Linux, and Windows** without the packaged bundle. Requires **Python 3.10+** (Python 3.12 recommended).

**Option 1 — `venv + pip` (recommended if you do not use Conda):**

```sh
git clone https://github.com/Koha9/lossless-lens.git
cd lossless-lens

# macOS / Linux (on Linux, install system libsndfile first, e.g.: sudo apt install -y python3-venv libsndfile1 ffmpeg)
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -U pip
python -m pip install -r requirements-web.txt
python web_app.py --folder ~/Music
```

```powershell
# Windows (PowerShell — calls .venv directly, no Activate.ps1 execution policy needed)
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -U pip
.\.venv\Scripts\python.exe -m pip install -r requirements-web.txt
.\.venv\Scripts\python.exe web_app.py --folder "D:\Music"
```

**Option 2 — Conda / Miniforge:**

```sh
conda env create -f environment.yml
conda run -n lossless-lens python -m pip install -r requirements-web.txt
conda run --no-capture-output -n lossless-lens python web_app.py --folder ~/Music
```

See the **[full macOS / Linux / Windows source guide (Chinese)](docs/usage.md#从源码运行)** for per-platform system dependencies (`libsndfile`, FFmpeg), headless/SSH/WSL2 usage, and troubleshooting.

Open the address printed in the console (e.g. `http://127.0.0.1:<port>`; the port is chosen automatically), select tracks and click **Analyze selected** or **Compare**. The initial scan lists files without analyzing them.

- Replace `~/Music` or `D:\Music` with your audio folder (UNC paths work on Windows). Common flags: `--folder` (default: current directory), `--port` (default: `0` auto-pick), `--host 0.0.0.0` (optional LAN access, no authentication), `--no-browser` (for headless/SSH/WSL2).
- Formats SoundFile cannot decode require **FFmpeg / ffprobe**. See the [format guide (Chinese)](docs/usage.md#音频格式与-ffmpeg).
- Press **Ctrl+C** in the terminal to stop the server. Closing the browser does not stop it.

## Workflow

1. Open **Settings** to set the analysis process count and the suspicious threshold, then save.
2. Select tracks (use **Select entire library**, **Clear selection** or **Invert entire library** for the whole library, including search-hidden tracks) and click **Analyze selected**. Expand **Analysis progress details** to see every active track and the processed / succeeded / failed / not-started counts.
3. **Select suspicious** replaces the selection with analyzed tracks scoring at or above the threshold, including those hidden by search. The threshold only affects this button; it does not limit what you can move or copy.
4. Open **Move / copy**. It handles **all checked tracks** and needs neither analysis nor a score threshold. Tick **Whole parent folder (all recursive contents)** to take each track's entire parent folder (including covers, other files and subfolders; the scan root is refused), click **Preview actual scope**, check the source → target paths and counts, then **Confirm and execute**. Existing targets are never merged or overwritten, and a move deletes the source only after a complete copy succeeds; review the evidence first.

Analysis does not rewrite audio. Charts normalize each track to its own peak and **cannot compare absolute loudness**. Transfer rules, cache behavior and scoring are covered in the [usage guide (Chinese)](docs/usage.md).

## Other ways to use it

```sh
# Recursively analyze FLAC files and export CSV
conda run -n lossless-lens python flac_forensics.py "D:\Music\album" --csv report.csv

# Save an individual report and plots
conda run -n lossless-lens python flac_forensics.py "track.flac" --json report.json --spectrum spectrum.png --spectrogram spectrogram.png
```

- **Windows bundle:** build a Web entry point that runs without Python; see [build instructions (Chinese)](docs/usage.md#windows-打包).
- **Development:** see [test instructions (Chinese)](docs/usage.md#开发与测试).

## Project note

Much of this project was developed with AI assistance and has not undergone a comprehensive review. Use it for personal screening and comparison, rather than as the sole evidence of a recording's authenticity.

## Version and license

- Check the version with `python web_app.py --version` or `LosslessLens.exe --version` (prints `LosslessLens 0.4.0`); the app footer also shows `v0.4.0`. See the [changelog](CHANGELOG.md).
- Released under the [MIT License](LICENSE).
