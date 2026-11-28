"""Tests for .githooks/pre-push and scripts/configure_worktree.py (temp repos only, no network)."""
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
HOOK = ROOT / ".githooks" / "pre-push"
URL = "https://github.com/Koha9/lossless-lens.git"
OID = "1" * 40
ZERO = "0" * 40
BRANCH = "refs/heads/ma/lossless-lens"
TAG = "refs/tags/v0.3.0"


def run_hook(lines, remote="origin", url=URL, allow="1"):
    env = {k: v for k, v in os.environ.items() if k != "LOSSLESS_LENS_ALLOW_PUBLISH"}
    if allow is not None:
        env["LOSSLESS_LENS_ALLOW_PUBLISH"] = allow
    stdin = "".join(f"{lref} {loid} {rref} {ZERO}\n" for lref, loid, rref in lines)
    return subprocess.run(["sh", str(HOOK), remote, url], input=stdin, env=env,
                          capture_output=True, text=True).returncode


class PrePushHook(unittest.TestCase):
    def ok(self, *a, **k):
        self.assertEqual(run_hook(*a, **k), 0)

    def refused(self, *a, **k):
        self.assertNotEqual(run_hook(*a, **k), 0)

    def test_allows_publish_branch_with_any_local_ref(self):
        self.ok([("refs/heads/integration", OID, BRANCH)])
        self.ok([("refs/heads/ma/lossless-lens", OID, BRANCH)])

    def test_allows_release_tag(self):
        self.ok([(TAG, OID, TAG)])

    def test_allows_both_refs_together(self):
        self.ok([("refs/heads/integration", OID, BRANCH), (TAG, OID, TAG)])

    def test_default_refuses(self):
        self.refused([("refs/heads/integration", OID, BRANCH)], allow=None)
        self.refused([(TAG, OID, TAG)], allow=None)

    def test_switch_must_be_exactly_one(self):
        for value in ("0", "", "true", "2"):
            self.refused([(TAG, OID, TAG)], allow=value)

    def test_other_remote_refused(self):
        self.refused([(TAG, OID, TAG)], remote="upstream")
        self.refused([(TAG, OID, TAG)], url="https://example.com/x.git")

    def test_master_refused(self):
        self.refused([("refs/heads/master", OID, "refs/heads/master")])
        self.refused([("refs/heads/integration", OID, "refs/heads/master")])

    def test_other_branches_refused(self):
        self.refused([("refs/heads/integration", OID, "refs/heads/integration/ll-20261112")])
        self.refused([("refs/heads/x", OID, "refs/heads/ma/lossless-lens-2")])
        self.refused([("refs/heads/x", OID, "refs/heads/other")])

    def test_other_tags_refused(self):
        self.refused([("refs/tags/v0.3.1", OID, "refs/tags/v0.3.1")])
        self.refused([("refs/tags/v0.1.0", OID, "refs/tags/v0.1.0")])
        self.refused([(TAG, OID, "refs/tags/v0.3.0-rc1")])

    def test_deletions_refused(self):
        self.refused([("(delete)", ZERO, BRANCH)])
        self.refused([("(delete)", ZERO, TAG)])

    def test_one_bad_ref_refuses_whole_push(self):
        self.refused([(TAG, OID, TAG), ("refs/heads/m", OID, "refs/heads/master")])

    def test_empty_push_refused(self):
        self.refused([])


def git(cwd, *args):
    return subprocess.run(["git", "-C", str(cwd), *args], check=True, capture_output=True, text=True).stdout


class ConfigureWorktree(unittest.TestCase):
    def make_repo(self, temp, branch):
        repo = Path(temp) / "repo"
        (repo / "scripts").mkdir(parents=True)
        (repo / "scripts" / "configure_worktree.py").write_text(
            (ROOT / "scripts" / "configure_worktree.py").read_text(encoding="utf-8"), encoding="utf-8")
        git(repo, "init", "-q", "-b", branch)
        git(repo, "remote", "add", "origin", URL)
        git(repo, "remote", "add", "other", "https://example.com/o.git")
        return repo

    def run_script(self, repo):
        return subprocess.run([sys.executable, str(repo / "scripts" / "configure_worktree.py")],
                              capture_output=True, text=True)

    def test_configures_non_master(self):
        with tempfile.TemporaryDirectory() as temp:
            repo = self.make_repo(temp, "feature")
            self.assertEqual(self.run_script(repo).returncode, 0)
            self.assertEqual(git(repo, "config", "--get", "core.hooksPath").strip(), ".githooks")
            for remote in ("origin", "other"):
                self.assertEqual(git(repo, "remote", "get-url", "--push", remote).strip(), "DISABLED")
            self.assertIn(URL, git(repo, "remote", "get-url", "origin"))  # fetch URL untouched

    def test_refuses_master(self):
        with tempfile.TemporaryDirectory() as temp:
            repo = self.make_repo(temp, "master")
            self.assertNotEqual(self.run_script(repo).returncode, 0)
            self.assertEqual(subprocess.run(["git", "-C", str(repo), "config", "--get", "core.hooksPath"],
                                            capture_output=True).returncode, 1)


if __name__ == "__main__":
    unittest.main(verbosity=2)
