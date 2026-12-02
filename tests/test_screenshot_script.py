"""Browser lookup in scripts/screenshot.py (no browser is started)."""
import importlib.util
import os
from pathlib import Path
import tempfile
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("ll_screenshot", ROOT / "scripts" / "screenshot.py")
screenshot = importlib.util.module_from_spec(spec)
spec.loader.exec_module(screenshot)


class FindBrowserTests(unittest.TestCase):
    def test_windows_candidates_chrome_before_edge(self):
        env = {"PROGRAMFILES": r"C:\PF", "PROGRAMFILES(X86)": r"C:\PF86", "LOCALAPPDATA": r"C:\LA"}
        found = [Path(p) for p in screenshot.windows_browser_candidates(env)]
        self.assertEqual([p.name for p in found], ["chrome.exe"] * 3 + ["msedge.exe"] * 3)
        self.assertEqual(found[0], Path(r"C:\PF", "Google", "Chrome", "Application", "chrome.exe"))
        self.assertEqual(found[4], Path(r"C:\PF86", "Microsoft", "Edge", "Application", "msedge.exe"))

    def test_windows_candidates_skip_unset_roots(self):
        found = screenshot.windows_browser_candidates({"LOCALAPPDATA": r"C:\LA"})
        self.assertEqual(len(found), 2)

    def test_explicit_path_wins(self):
        with mock.patch.dict(os.environ, {"CHROME_BIN": "/env/chrome"}):
            self.assertEqual(screenshot.find_chrome("/arg/chrome"), "/arg/chrome")
            self.assertEqual(screenshot.find_chrome(), "/env/chrome")

    def test_windows_picks_first_installed(self):
        with tempfile.TemporaryDirectory() as temp:
            edge = Path(temp, "Microsoft", "Edge", "Application", "msedge.exe")
            edge.parent.mkdir(parents=True)
            edge.write_bytes(b"")
            env = {k: v for k, v in os.environ.items() if k != "CHROME_BIN"}
            env.update({"PROGRAMFILES": temp, "PROGRAMFILES(X86)": "", "LOCALAPPDATA": ""})
            # os.name is patched, so build no Path objects inside (pathlib would pick WindowsPath).
            with mock.patch.dict(os.environ, env, clear=True), mock.patch.object(screenshot.os, "name", "nt"):
                found = screenshot.find_chrome()
            self.assertEqual(Path(found), edge)

    def test_windows_missing_browser_exits(self):
        env = {"PROGRAMFILES": "", "PROGRAMFILES(X86)": "", "LOCALAPPDATA": ""}
        with mock.patch.dict(os.environ, env, clear=True), mock.patch.object(screenshot.os, "name", "nt"):
            with self.assertRaises(SystemExit):
                screenshot.find_chrome()

    def test_linux_uses_playwright_chromium(self):
        paths = ["/h/.cache/ms-playwright/chromium-1/chrome-linux64/chrome",
                 "/h/.cache/ms-playwright/chromium-2/chrome-linux64/chrome"]
        with mock.patch.dict(os.environ, {}, clear=True), mock.patch.object(screenshot.os, "name", "posix"), \
                mock.patch.object(screenshot.glob, "glob", return_value=paths):
            self.assertEqual(screenshot.find_chrome(), paths[-1])

    def test_leftover_dir_removed(self):
        with tempfile.TemporaryDirectory() as temp:
            leftover = Path(temp, "ll-shot-x")
            (leftover / "profile").mkdir(parents=True)
            (leftover / "profile" / "lockfile").write_bytes(b"")
            screenshot.remove_leftover(str(leftover), attempts=3, delay=0)
            self.assertFalse(leftover.exists())


if __name__ == "__main__":
    unittest.main(verbosity=2)
