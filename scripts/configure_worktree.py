"""Protect this worktree: every remote pushurl=DISABLED, core.hooksPath=.githooks.

Cross-platform equivalent of configure_worktree.ps1. Run with the project interpreter:
  <PY> scripts/configure_worktree.py
Refuses on master. Only --worktree level config is written; fetch URLs are untouched.
"""
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def git(*args):
    return subprocess.run(["git", "-C", str(ROOT), *args], check=True, capture_output=True, text=True).stdout


def main():
    try:
        branch = git("branch", "--show-current").strip()
    except subprocess.CalledProcessError:
        branch = ""
    if not branch or branch == "master":
        print("REFUSED: configure only an authorized project worktree on a non-master branch.", file=sys.stderr)
        return 1
    git("config", "extensions.worktreeConfig", "true")
    for remote in git("remote").split():
        git("config", "--worktree", "--replace-all", f"remote.{remote}.pushurl", "DISABLED")
    git("config", "--worktree", "core.hooksPath", ".githooks")
    print(f"OK project worktree configured: {ROOT} ({branch})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
