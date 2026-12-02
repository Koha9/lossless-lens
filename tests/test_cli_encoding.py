"""web_app.py --help must not crash when stdout is a cp1252 pipe (source runs on Windows)."""
import io
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import web_app  # noqa: E402


class HelpEncodingTests(unittest.TestCase):
    def run_cli(self, *args):
        env = {k: v for k, v in os.environ.items() if k not in {"PYTHONUTF8", "PYTHONIOENCODING"}}
        env["PYTHONIOENCODING"] = "cp1252"  # what a cp1252 console gives a piped child
        env["PYTHONUTF8"] = "0"
        env["COLUMNS"] = "80"  # fixed help wrapping width
        with tempfile.TemporaryDirectory() as tmp:
            return subprocess.run([sys.executable, str(ROOT / "web_app.py"), *args], cwd=tmp,
                                  capture_output=True, timeout=60, env=env)

    def test_help_on_cp1252_pipe(self):
        result = self.run_cli("--help")
        self.assertEqual(result.returncode, 0, result.stderr.decode("utf-8", "replace"))
        self.assertNotIn(b"UnicodeEncodeError", result.stderr)
        # Text is unchanged, only encoded as UTF-8: it matches argparse's own help verbatim.
        parser = web_app.build_parser()
        parser.prog = "web_app.py"
        with mock.patch.dict(os.environ, {"COLUMNS": "80"}):
            expected = parser.format_help()
        out = result.stdout.decode("utf-8").replace("\r\n", "\n")
        self.assertEqual(out, expected)
        self.assertIn("默认音频文件夹", out)

    def test_version_on_cp1252_pipe(self):
        result = self.run_cli("--version")
        self.assertEqual(result.returncode, 0)
        self.assertEqual(result.stdout.decode("utf-8").strip(), f"LosslessLens {web_app.__version__}")

    def fake_stream(self, encoding):
        return io.TextIOWrapper(io.BytesIO(), encoding=encoding)

    def test_reconfigures_non_utf8_streams(self):
        out, err = self.fake_stream("cp1252"), self.fake_stream("cp1252")
        with mock.patch.object(sys, "stdout", out), mock.patch.object(sys, "stderr", err):
            web_app.use_utf8_stdio()
        self.assertEqual((out.encoding, err.encoding), ("utf-8", "utf-8"))

    def test_frozen_exe_streams_untouched(self):
        out, err = self.fake_stream("cp1252"), self.fake_stream("cp1252")
        with mock.patch.object(sys, "stdout", out), mock.patch.object(sys, "stderr", err), \
                mock.patch.object(sys, "frozen", True, create=True):
            web_app.use_utf8_stdio()
        self.assertEqual((out.encoding, err.encoding), ("cp1252", "cp1252"))

    def test_missing_streams_ignored(self):
        with mock.patch.object(sys, "stdout", None), mock.patch.object(sys, "stderr", None):
            web_app.use_utf8_stdio()


if __name__ == "__main__":
    unittest.main(verbosity=2)
