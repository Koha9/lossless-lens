"""Take 1440x900 screenshots (zh + en) of the app using a local Chromium; no extra dependencies.

  <PY> scripts/screenshot.py --out <dir> [--label before|after] [--page home]
Starts web_app.py on 127.0.0.1 with --port 0 --no-browser over a temporary generated library,
captures <dir>/<page>-<zh|en>-1440x900-<label>.png, then stops the server and removes temp data.
Chromium: $CHROME_BIN or ~/.cache/ms-playwright/chromium-*/chrome-linux64/chrome.
Missing CJK font: set CHROME_FONTS (default ~/.cache/kac-fonts/usr/share/fonts). Missing OS libs: set CHROME_LIBS (default ~/anaconda3/envs/ll-chrome-libs/lib).
"""
import argparse
import glob
import os
from pathlib import Path
import re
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


def find_chrome():
    if os.environ.get("CHROME_BIN"):
        return os.environ["CHROME_BIN"]
    found = sorted(glob.glob(os.path.expanduser("~/.cache/ms-playwright/chromium-*/chrome-linux64/chrome")))
    if not found:
        sys.exit("Chromium not found; set CHROME_BIN")
    return found[-1]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("--label", default="after")
    ap.add_argument("--page", default="home")
    ap.add_argument("--wait", type=int, default=3000, help="ms virtual time budget before capture")
    args = ap.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    chrome = find_chrome()
    import numpy as np
    import soundfile as sf

    with tempfile.TemporaryDirectory(prefix="ll-shot-") as temp:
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
            for lang in ("zh", "en"):
                target = out / f"{args.page}-{lang}-1440x900-{args.label}.png"
                subprocess.run([chrome, "--headless=new", "--no-sandbox", "--disable-gpu",
                                f"--user-data-dir={temp}/profile-{lang}", "--window-size=1440,900",
                                f"--virtual-time-budget={args.wait}", f"--screenshot={target}",
                                f"http://127.0.0.1:{port}/?lang={LANGS[lang]}"],
                               check=True, capture_output=True, timeout=120,
                               env={**os.environ, "LD_LIBRARY_PATH": CHROME_LIBS,
                                    "FONTCONFIG_FILE": str(fonts_conf)})
                print("wrote", target, flush=True)
        finally:
            server.terminate()
            try:
                server.wait(10)
            except subprocess.TimeoutExpired:
                server.kill()
            print("server stopped", flush=True)


if __name__ == "__main__":
    main()
