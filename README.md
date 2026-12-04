# LosslessLens

**English** | [简体中文](README.zh-CN.md) | [繁體中文](README.zh-TW.md) | [日本語](README.ja.md)

A local audio screening and spectrum comparison tool. Scan a music library for signs of lossy transcoding, upsampling and padded bit depth, then inspect and compare tracks in 2D or 3D.

**[Download for Windows](#download-for-windows-no-python-needed)** · [From source](#quick-start-from-source) · [Screenshots](#screenshots) · [Usage guide (Chinese)](docs/usage.md) · [Command line](#other-ways-to-use-it)

> Scores measure suspicious features, not authenticity probabilities. Recording bandwidth and mastering filters can produce similar signs. A clean result does not prove a genuine lossless source.

## Features

- **Batch screening:** scan folders recursively, select files or folders, analyze with multiple processes, inspect per-track evidence and a focused technical metadata bar, and expand **Analysis progress details** for live processed / succeeded / failed / not-started counts.
- **2D & 3D spectrum comparison:** compare up to **10 tracks by default** (unified 2D/3D limit, adjustable **1–20** in Settings), align axes and color scales, and export PNG images.
- **Legend visibility switches:** toggle individual tracks directly in the legend to show or hide them across both spectrum and spectrogram in 2D and 3D, with a **Show all** reset and click-to-focus library highlighting.
- **Interactive 3D frequency section:** hover over the 3D spectrum to inspect a translucent frequency slice with a corner `kHz` badge and per-track `Δ dB` readout relative to the highlighted reference curve; section plane, difference and reference colors/opacity use soft defaults and can be customized live in Settings.
- **Resizable workspace & grouped Settings:** drag the sidebar divider or the bottom edge of either chart to resize panels (2D and 3D heights persist separately across refreshes; double-click to reset). Settings are organized into four cards: *Analysis & screening*, *Chart comparison*, *3D spectrum colors*, and *Workspace layout*.
- **Whole-library selection & organization:** select all, clear, invert or **Select suspicious** across the entire library (including search-hidden tracks), then copy or move checked tracks—or recursively their whole parent folders—with a scope preview first. Existing files are never overwritten.
- **Multiple formats & local-first privacy:** supports FLAC, WAV, AIFF, MP3, M4A, AAC, OGG, Opus and more (some formats require FFmpeg). Runs locally on `127.0.0.1` by default (optional LAN access via `--host`), bundles chart assets offline, never uploads audio, and caches results per session.

## Screenshots

**Library screening and 2D comparison**

![Library results, compact toolbar, legend visibility switches, overlaid 2D spectra and 2x2 spectrograms](docs/images/2d-comparison.png)

**Stacked 3D comparison with frequency section**

![Stacked 3D spectra with soft section plane, corner kHz badge, reference delta readout and layered 3D spectrograms](docs/images/3d-comparison.png)

**Grouped Settings dialog**

![Settings dialog with four cards: Analysis & screening, Chart comparison, 3D spectrum colors and Workspace layout](docs/images/settings-dialog.png)

Screenshots use synthetic 48 kHz / 24-bit demo audio (broadband, 16 kHz low-pass, 16-bit padded and warm master). The interface supports English and Simplified Chinese; switch languages in the header.

## Download for Windows (no Python needed)

1. Download **LosslessLens-windows-x64.zip** from the [latest release](https://github.com/Koha9/lossless-lens/releases/latest).
2. Extract the **whole zip** to any folder (do not run it from inside the zip).
3. Double-click **LosslessLens.exe**. A console window opens and your browser launches the app. Enter your music folder, select tracks and click **Analyze selected**.
4. Close the console window to quit.

If Windows SmartScreen warns that the app is unsigned, click **More info → Run anyway**. MP3/M4A/AAC/OGG and similar formats may require [FFmpeg](docs/usage.md#音频格式与-ffmpeg) on `PATH`. Developers can build the zip with `.\build_onedir.ps1 -Zip`, or push a `v*` tag to have GitHub Actions publish it.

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

See the **[full macOS / Linux / Windows source guide (Chinese)](docs/usage.md#从源码运行)** for per-platform dependencies (`libsndfile`, FFmpeg), headless/SSH/WSL2 usage, LAN access (`--host`), and troubleshooting.

Open the address printed in the console (e.g. `http://127.0.0.1:<port>`; the port is chosen automatically), select tracks and click **Analyze selected** or **Compare**. The initial scan lists files without analyzing them.

- Replace `~/Music` or `D:\Music` with your audio folder (UNC paths work on Windows). Common flags: `--folder` (default: current directory), `--port` (default: `0` auto-pick), `--host 0.0.0.0` (optional LAN access, no authentication—see [LAN access guide (Chinese)](docs/usage.md#从局域网访问)), `--no-browser` (for headless/SSH/WSL2).
- Formats SoundFile cannot decode require **FFmpeg / ffprobe**; see the [format guide (Chinese)](docs/usage.md#音频格式与-ffmpeg).
- Press **Ctrl+C** in the terminal to stop the server. Closing the browser does not stop it.

## Workflow

1. Open **Settings** to configure analysis workers, suspicious selection threshold, unified comparison track limit (1–20), 3D section colors/opacity, or reset workspace panel sizes.
2. Select tracks (**Select entire library**, **Clear selection**, and **Invert entire library** cover the whole library, including search-hidden tracks) and click **Analyze selected**. Expand **Analysis progress details** to inspect active tracks and counts.
3. Click **Compare** to inspect tracks in **2D comparison** or **3D stacked** mode. Use the eye switches in the legend to toggle tracks across both charts, drag panel dividers to adjust layout, or hover the 3D spectrum to read frequency-section deltas.
4. Click **Select suspicious** to replace the selection with analyzed tracks at or above the threshold (including hidden search results). Open **Move / copy** to organize **all checked tracks** (no analysis or threshold required) or recursively their **Whole parent folder (all recursive contents)**, preview the exact scope, then confirm. Existing targets are never overwritten, and moves delete sources only after a complete copy succeeds.

Analysis does not rewrite audio. Charts normalize each track to its own peak and **cannot compare absolute loudness**. Transfer rules, caching, and scoring details are covered in the [usage guide (Chinese)](docs/usage.md).

## Other ways to use it

```sh
# Recursively analyze FLAC files and export CSV
conda run -n lossless-lens python flac_forensics.py "D:\Music\album" --csv report.csv

# Save an individual report and plots
conda run -n lossless-lens python flac_forensics.py "track.flac" --json report.json --spectrum spectrum.png --spectrogram spectrogram.png
```

- **Windows bundle:** build a standalone Web entry point without Python; see [build instructions (Chinese)](docs/usage.md#windows-打包).
- **Development & CI:** see [test instructions (Chinese)](docs/usage.md#开发与测试) and [CI guide (Chinese)](docs/ci.md).

## Project note

Much of this project was developed with AI assistance and has not undergone a comprehensive review. Use it for personal screening and comparison rather than as the sole evidence of a recording's authenticity.

## Version and license

- Check the installed version with `python web_app.py --version` or `LosslessLens.exe --version`; the app footer displays the same version. See the [changelog](CHANGELOG.md).
- Released under the [MIT License](LICENSE).
