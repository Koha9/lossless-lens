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
# Fixture values only: the hook derives the branch from HEAD and the tag from lossless_lens_version.py.
BRANCH_NAME = "feature/publish"
BRANCH = f"refs/heads/{BRANCH_NAME}"
VERSION = "1.2.3"
TAG = f"refs/tags/v{VERSION}"


def git(cwd, *args):
    return subprocess.run(["git", "-C", str(cwd), *args], check=True, capture_output=True, text=True).stdout


class HookRepo:
    """Temp git repo (no remote access) the hook runs in, with a chosen HEAD and version file."""

    def __init__(self, temp):
        self.path = Path(temp) / "hookrepo"
        self.path.mkdir()
        git(self.path, "init", "-q", "-b", BRANCH_NAME)
        self.set_version(VERSION)

    def set_version(self, version, text=None):
        target = self.path / "lossless_lens_version.py"
        if version is None and text is None:
            target.unlink(missing_ok=True)
        else:
            target.write_text(text if text is not None else
                              f'"""Version."""\n\n__version__ = "{version}"\n', encoding="utf-8")

    def checkout(self, name):
        git(self.path, "symbolic-ref", "HEAD", f"refs/heads/{name}")

    def detach(self):
        git(self.path, "-c", "user.name=t", "-c", "user.email=t@example.invalid",
            "commit", "-q", "--allow-empty", "-m", "fixture")
        git(self.path, "checkout", "-q", "--detach")


def run_hook(lines, remote="origin", url=URL, allow="1", repo=None):
    env = {k: v for k, v in os.environ.items() if k != "LOSSLESS_LENS_ALLOW_PUBLISH"}
    if allow is not None:
        env["LOSSLESS_LENS_ALLOW_PUBLISH"] = allow
    stdin = "".join(f"{lref} {loid} {rref} {ZERO}\n" for lref, loid, rref in lines)
    return subprocess.run(["sh", str(HOOK), remote, url], input=stdin, env=env, cwd=repo.path,
                          capture_output=True, text=True).returncode


class PrePushHook(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.repo = HookRepo(temp.name)

    def ok(self, *a, **k):
        self.assertEqual(run_hook(*a, repo=self.repo, **k), 0)

    def refused(self, *a, **k):
        self.assertNotEqual(run_hook(*a, repo=self.repo, **k), 0)

    def test_allows_publish_branch_with_any_local_ref(self):
        self.ok([("refs/heads/integration", OID, BRANCH)])
        self.ok([(BRANCH, OID, BRANCH)])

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
        self.refused([("refs/heads/x", OID, f"{BRANCH}-2")])
        self.refused([("refs/heads/x", OID, "refs/heads/feature")])
        self.refused([("refs/heads/x", OID, "refs/heads/other")])
        self.refused([(BRANCH, OID, f"refs/tags/{BRANCH_NAME}")])

    def test_other_tags_refused(self):
        self.refused([("refs/tags/v1.2.4", OID, "refs/tags/v1.2.4")])
        self.refused([("refs/tags/v1.0.0", OID, "refs/tags/v1.0.0")])
        self.refused([(TAG, OID, "refs/tags/v1.2.3-rc1")])
        self.refused([(TAG, OID, "refs/tags/1.2.3")])
        self.refused([(TAG, OID, f"refs/heads/v{VERSION}")])

    def test_deletions_refused(self):
        self.refused([("(delete)", ZERO, BRANCH)])
        self.refused([("(delete)", ZERO, TAG)])

    def test_one_bad_ref_refuses_whole_push(self):
        self.refused([(TAG, OID, TAG), ("refs/heads/m", OID, "refs/heads/master")])

    def test_empty_push_refused(self):
        self.refused([])

    # New rules: branch follows HEAD, tag follows lossless_lens_version.py.
    def test_branch_follows_checked_out_branch(self):
        self.repo.checkout("other-work")
        self.ok([("refs/heads/other-work", OID, "refs/heads/other-work")])
        self.refused([("refs/heads/x", OID, BRANCH)])

    def test_master_or_main_checked_out_allows_no_branch(self):
        for name in ("master", "main"):
            self.repo.checkout(name)
            self.refused([(f"refs/heads/{name}", OID, f"refs/heads/{name}")])
            self.refused([("refs/heads/x", OID, BRANCH)])
            self.ok([(TAG, OID, TAG)])  # the release tag is still allowed from master

    def test_detached_head_allows_no_branch(self):
        self.repo.detach()
        self.refused([("HEAD", OID, BRANCH)])
        self.refused([("HEAD", OID, "refs/heads/HEAD")])
        self.ok([(TAG, OID, TAG)])

    def test_tag_follows_version_file(self):
        self.repo.set_version("2.0.1")
        self.ok([("refs/tags/v2.0.1", OID, "refs/tags/v2.0.1")])
        self.refused([(TAG, OID, TAG)])

    def test_version_with_single_quotes(self):
        self.repo.set_version(None, text="__version__ = '3.4.5'\n")
        self.ok([("refs/tags/v3.4.5", OID, "refs/tags/v3.4.5")])

    def test_missing_or_unreadable_version_allows_no_tag(self):
        for text in (None, "VERSION = '1.2.3'\n", "__version__ = ''\n", "__version__ = get()\n",
                     "__version__ = '*'\n"):
            with self.subTest(text=text):
                self.repo.set_version(None, text=text)
                self.refused([(TAG, OID, TAG)])
                self.refused([("refs/tags/v", OID, "refs/tags/v")])
                self.refused([("refs/tags/v*", OID, "refs/tags/v*")])
                self.ok([("refs/heads/x", OID, BRANCH)])  # branch rule unaffected

    def test_real_version_module_is_parsed(self):
        sys.path.insert(0, str(ROOT))
        try:
            from lossless_lens_version import __version__
        finally:
            sys.path.pop(0)
        self.repo.set_version(None, text=(ROOT / "lossless_lens_version.py").read_text(encoding="utf-8"))
        tag = f"refs/tags/v{__version__}"
        self.ok([(tag, OID, tag)])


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
