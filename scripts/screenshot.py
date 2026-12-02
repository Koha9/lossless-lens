"""Take 1440x900 screenshots (zh + en) of the app using a local Chromium; no extra dependencies.

  <PY> scripts/screenshot.py --out <dir> [--label before|after] [--page home]
Starts web_app.py on 127.0.0.1 with --port 0 --no-browser over a temporary generated library,
captures <dir>/<page>-<zh|en>-1440x900-<label>.png, then stops the server and removes temp data.
Browser: --chrome PATH, else $CHROME_BIN, else on Linux ~/.cache/ms-playwright/chromium-*/chrome-linux64/chrome,
on Windows the usual Chrome / Edge install paths (Program Files, Program Files (x86), %LOCALAPPDATA%).
Missing CJK font: set CHROME_FONTS (default ~/.cache/kac-fonts/usr/share/fonts). Missing OS libs: set CHROME_LIBS (default ~/anaconda3/envs/ll-chrome-libs/lib).
"""
import argparse
import glob
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
LANGS = {"zh": "zh-CN", "en": "en"}
# Optional dir with libnss3/libnspr4/libasound (e.g. a conda-forge env) when the OS lacks them.
CHROME_LIBS = os.environ.get("CHROME_LIBS", os.path.expanduser("~/anaconda3/envs/ll-chrome-libs/lib"))

# Directory with a CJK font (Chinese UI needs one); a fontconfig file pointing at it is generated per run.
CHROME_FONTS = os.environ.get("CHROME_FONTS", os.path.expanduser("~/.cache/kac-fonts/usr/share/fonts"))


def windows_browser_candidates(env=None):
    """Usual per-machine and per-user install paths of Chrome, then Edge (Windows only)."""
    env = os.environ if env is None else env
    roots = [env.get(name) for name in ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA")]
    roots = [root for root in roots if root]
    apps = (("Google", "Chrome", "chrome.exe"), ("Microsoft", "Edge", "msedge.exe"))
    return [os.path.join(root, vendor, product, "Application", exe) for vendor, product, exe in apps for root in roots]


def find_chrome(explicit=None):
    if explicit:
        return explicit
    if os.environ.get("CHROME_BIN"):
        return os.environ["CHROME_BIN"]
    if os.name == "nt":
        for candidate in windows_browser_candidates():
            if os.path.isfile(candidate):
                return candidate
        sys.exit("Chrome / Edge not found; pass --chrome or set CHROME_BIN")
    found = sorted(glob.glob(os.path.expanduser("~/.cache/ms-playwright/chromium-*/chrome-linux64/chrome")))
    if not found:
        sys.exit("Chromium not found; set CHROME_BIN")
    return found[-1]


def remove_leftover(path, attempts=40, delay=.5):
    """Retry deleting the temp dir that TemporaryDirectory could not remove (locked files on Windows)."""
    for _ in range(attempts):
        if not os.path.exists(path):
            return
        shutil.rmtree(path, ignore_errors=True)
        time.sleep(0 if not os.path.exists(path) else delay)
    if os.path.exists(path):
        sys.exit(f"could not remove temp dir {path}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--label", default="after")
    ap.add_argument("--page", default="home")
    ap.add_argument("--wait", type=int, default=3000, help="ms virtual time budget before capture")
    ap.add_argument("--chrome", help="browser executable (Chrome / Chromium / Edge); overrides CHROME_BIN")
    args = ap.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    chrome = find_chrome(args.chrome)
    import numpy as np
    import soundfile as sf

    # Windows: browser helper processes may hold the profile lockfile briefly after exit.
    with tempfile.TemporaryDirectory(prefix="ll-shot-", ignore_cleanup_errors=True) as temp:
        lib = Path(temp) / "library"
        lib.mkdir()
        t = np.arange(48000) / 48000
        sf.write(lib / "tone-a.flac", .2 * np.sin(2 * np.pi * 440 * t), 48000)
        sf.write(lib / "tone-b.flac", .2 * np.sin(2 * np.pi * 3000 * t), 48000)
        fonts_conf = Path(temp) / "fonts.conf"
        fonts_conf.write_text(
            f'<?xml version="1.0"?><fontconfig><include ignore_missing="yes">/etc/fonts/fonts.conf</include>'
            f'<dir>{CHROME_FONTS}</dir><cachedir>{temp}/fc-cache</cachedir></fontconfig>')
        log = open(Path(temp) / "server.log", "w+")
        server = subprocess.Popen(
            [sys.executable, str(ROOT / "web_app.py"), "--folder", str(lib), "--port", "0", "--no-browser"],
            cwd=ROOT, stdout=log, stderr=subprocess.STDOUT, text=True,
            env={**os.environ, "LOSSLESS_LENS_REAL_AI": "0", "LOSSLESS_LENS_EXTERNAL_ACTIONS": "0"})
        try:
            port = None
            for _ in range(100):
                log.seek(0)
                m = re.search(r"127\.0\.0\.1:(\d+)", log.read())
                if m:
                    port = int(m.group(1))
                    break
                if server.poll() is not None:
                    sys.exit("server exited:\n" + Path(log.name).read_text())
                time.sleep(.2)
            if not port:
                sys.exit("no port found in server output:\n" + Path(log.name).read_text())
            print(f"server pid={server.pid} port={port}", flush=True)
            # Linux Chromium gets the extra libs and CJK fontconfig; Windows browsers use system fonts.
            browser_env = dict(os.environ) if os.name == "nt" else {
                **os.environ, "LD_LIBRARY_PATH": CHROME_LIBS, "FONTCONFIG_FILE": str(fonts_conf)}
            for lang in ("zh", "en"):
                target = out / f"{args.page}-{lang}-1440x900-{args.label}.png"
                subprocess.run([chrome, "--headless=new", "--no-sandbox", "--disable-gpu",
                                f"--user-data-dir={temp}/profile-{lang}", "--window-size=1440,900",
                                f"--virtual-time-budget={args.wait}", f"--screenshot={target}",
                                f"http://127.0.0.1:{port}/?lang={LANGS[lang]}"],
                               check=True, capture_output=True, timeout=120, env=browser_env)
                print("wrote", target, flush=True)
        finally:
            server.terminate()
            try:
                server.wait(10)
            except subprocess.TimeoutExpired:
                server.kill()
            log.close()  # Windows cannot delete the temp dir while the log is open
            print("server stopped", flush=True)
    remove_leftover(temp)


if __name__ == "__main__":
    main()
