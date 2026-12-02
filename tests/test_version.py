import os
import re
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

from fastapi.testclient import TestClient

import lossless_lens_version
import web_app

ROOT = Path(__file__).resolve().parent.parent


class VersionTests(unittest.TestCase):
    def test_version_value(self):
        self.assertEqual(lossless_lens_version.__version__, "0.3.0")

    def test_version_literal_only_in_version_module(self):
        hits = []
        for path in ROOT.rglob("*"):
            rel = path.relative_to(ROOT)
            if path.suffix not in {".py", ".js", ".html"} or rel.parts[0] in {"tests", ".git", "node_modules"}:
                continue
            if any(part.startswith(".") for part in rel.parts) or path.name.startswith("test_"):
                continue  # scripts/test_pre_push.py (baseline) uses v0.3.0 as a tag fixture
            if re.search(r"0\.3\.0", path.read_text(encoding="utf-8", errors="ignore")):
                hits.append(rel.as_posix())
        self.assertEqual(hits, ["lossless_lens_version.py"])

    def test_cli_version_from_other_cwd(self):
        with tempfile.TemporaryDirectory() as tmp:
            result = subprocess.run([sys.executable, str(ROOT / "web_app.py"), "--version"],
                                    cwd=tmp, capture_output=True, text=True, timeout=60)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(len(result.stdout.strip().splitlines()), 1)
        self.assertIn("0.3.0", result.stdout)

    def test_help_lists_version(self):
        # Help text is Chinese. Run the child in UTF-8 mode, like the frozen exe
        # (build_onedir.ps1 --python-option 'X utf8'); otherwise a piped stdout on
        # English Windows runners uses cp1252 and argparse raises UnicodeEncodeError.
        env = {**os.environ, "PYTHONUTF8": "1"}
        result = subprocess.run([sys.executable, str(ROOT / "web_app.py"), "--help"],
                                capture_output=True, encoding="utf-8", env=env, timeout=60)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn("--version", result.stdout)

    def test_version_module_has_no_file_lookups(self):
        source = (ROOT / "lossless_lens_version.py").read_text(encoding="utf-8")
        for token in ("open(", "subprocess", "importlib.metadata", "VERSION"):
            self.assertNotIn(token, source)

    def test_api_config_version(self):
        with tempfile.TemporaryDirectory() as tmp:
            with TestClient(web_app.create_app(Path(tmp))) as client:
                body = client.get("/api/config").json()
        self.assertEqual(body["version"], "0.3.0")
        for key in ("default_folder", "max_2d", "max_3d", "analysis_workers", "supported_extensions", "ffmpeg_available"):
            self.assertIn(key, body)


if __name__ == "__main__":
    unittest.main()
