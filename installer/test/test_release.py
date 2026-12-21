"""Tests for `make release`: dist/agentic-works-install.sh stamped and carrying its helper, and what stays out of the .vsix.

Needs `make release` to have run first (it builds the .vsix, which takes a while). Never runs release-publish.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import tempfile
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DIST = ROOT / "dist"
VERSION = json.loads((ROOT / "package.json").read_text())["version"]
VSIX = DIST / f"agentic-works-{VERSION}.vsix"
SCRIPT = DIST / "agentic-works-install.sh"


if not (SCRIPT.exists() and VSIX.exists()) and os.environ.get("AGENTIC_WORKS_REQUIRE_DIST") == "1":
    raise SystemExit("dist/ is missing: run `make release` (AGENTIC_WORKS_REQUIRE_DIST=1)")


@unittest.skipUnless(SCRIPT.exists() and VSIX.exists(), "run `make release` first")
class ReleaseTest(unittest.TestCase):
    def test_stamped_script_has_version_and_sha(self):
        text = SCRIPT.read_text()
        sha = hashlib.sha256(VSIX.read_bytes()).hexdigest()
        self.assertIn(f'AGENTIC_WORKS_VERSION="{VERSION}"', text)
        self.assertIn(f'AGENTIC_WORKS_SHA256="{sha}"', text)
        self.assertNotIn("@AGENTIC_WORKS_VERSION@", text)
        self.assertNotIn("@AGENTIC_WORKS_SHA256@", text)
        self.assertNotIn("@INLINED_HELPER@", text)

    def test_released_script_runs_its_inlined_helper(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            (tmp_path / "home").mkdir()
            (tmp_path / "tmp").mkdir()
            env = {**os.environ, "HOME": str(tmp_path / "home"), "TMPDIR": str(tmp_path / "tmp"), "NO_COLOR": "1"}
            env.pop("AGENTIC_WORKS_INSTALL_HELPER", None)
            copy = tmp_path / "run" / "agentic-works-install.sh"  # alone: no sibling helper
            copy.parent.mkdir()
            copy.write_bytes(SCRIPT.read_bytes())
            out = subprocess.run(["bash", str(copy), "--dry-run", "--skip", "vscode"], env=env,
                                 capture_output=True, text=True, stdin=subprocess.DEVNULL, timeout=60)
            self.assertNotIn("isn't beside this script", out.stdout + out.stderr)
            m = re.search(r"python3 (\S*agentic-works-install-helper\.\S+) ", out.stdout)
            self.assertIsNotNone(m, out.stdout)
            self.assertTrue(m.group(1).startswith(str(tmp_path / "tmp")), m.group(1))
            self.assertEqual(list((tmp_path / "tmp").glob("agentic-works-install-helper.*")), [], "removed on exit")

    def test_piped_script_ignores_a_decoy_helper_in_the_current_directory(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            for d in ("home", "tmp", "cwd"):
                (tmp_path / d).mkdir()
            marker = tmp_path / "decoy-ran"
            decoy = tmp_path / "cwd" / "agentic-works-install-helper"
            decoy.write_text(f"#!/bin/sh\ntouch {marker}\n")
            decoy.chmod(0o755)
            env = {**os.environ, "HOME": str(tmp_path / "home"), "TMPDIR": str(tmp_path / "tmp"), "NO_COLOR": "1"}
            env.pop("AGENTIC_WORKS_INSTALL_HELPER", None)
            with SCRIPT.open("rb") as f:
                out = subprocess.run(["bash", "-s", "--", "--dry-run", "--skip", "vscode"], env=env, stdin=f,
                                     cwd=tmp_path / "cwd", capture_output=True, text=True, timeout=60)
            self.assertFalse(marker.exists(), "the decoy ran")
            m = re.search(r"python3 (\S*agentic-works-install-helper\.\S+) ", out.stdout)
            self.assertIsNotNone(m, out.stdout)
            self.assertTrue(m.group(1).startswith(str(tmp_path / "tmp")), m.group(1))

    def test_release_assets_not_in_vsix(self):
        names = zipfile.ZipFile(VSIX).namelist()
        bad = [n for n in names if n.startswith(("extension/installer/", "extension/dist/"))]
        self.assertEqual(bad, [])


class ReleasePublishCheckTest(unittest.TestCase):
    """release-publish's refusals, through its release-publish-check prerequisite, in a scratch git repo holding a
    copy of the Makefile. release-publish itself (which runs gh) is only read, never run."""

    def git(self, cwd: Path, *args: str) -> str:
        return subprocess.run(["git", "-c", "user.name=t", "-c", "user.email=t@example.com", *args], cwd=cwd,
                              check=True, capture_output=True, text=True, timeout=60).stdout.strip()

    def scratch(self, tmp: Path) -> tuple[Path, Path, Path]:
        origin, public, repo = tmp / "origin.git", tmp / "public.git", tmp / "repo"
        for bare in (origin, public):
            self.git(tmp, "init", "-q", "--bare", str(bare))
        self.git(tmp, "init", "-q", str(repo))
        (repo / "Makefile").write_bytes((ROOT / "Makefile").read_bytes())
        self.git(repo, "add", "Makefile")
        self.git(repo, "commit", "-q", "-m", "one")
        return origin, public, repo

    def publish(self, repo: Path, public: Path, tree: str = "HEAD^{tree}") -> None:
        tip = self.git(repo, "ls-remote", str(public), "refs/heads/main").split()
        parent = ["-p", tip[0]] if tip else []
        commit = self.git(repo, "commit-tree", tree, *parent, "-m", "Published")
        self.git(repo, "push", "-q", str(public), f"{commit}:refs/heads/main")

    def check(self, repo: Path, public: Path) -> subprocess.CompletedProcess:
        return subprocess.run(["make", "--no-print-directory", "release-publish-check"], cwd=repo, capture_output=True,
                              env={**os.environ, "AGENTIC_WORKS_PUBLIC_REPO": str(public)}, text=True, timeout=60)

    def test_refuses_a_dirty_tree_or_an_unpushed_head(self):
        with tempfile.TemporaryDirectory() as tmp:
            origin, public, repo = self.scratch(Path(tmp))
            self.publish(repo, public)

            out = self.check(repo, public)  # no origin
            self.assertNotEqual(out.returncode, 0, out)
            self.assertIn("HEAD isn't in origin/main; land it through a PR", out.stdout + out.stderr)

            self.git(repo, "remote", "add", "origin", str(origin))
            self.git(repo, "push", "-q", "origin", "HEAD:refs/heads/main")
            self.git(repo, "fetch", "-q", "origin")
            out = self.check(repo, public)
            self.assertEqual(out.returncode, 0, out)

            (repo / "stray").write_text("x\n")  # untracked
            out = self.check(repo, public)
            self.assertNotEqual(out.returncode, 0, out)
            self.assertIn("uncommitted changes", out.stdout + out.stderr)

            self.git(repo, "add", "stray")
            self.git(repo, "commit", "-q", "-m", "two")  # committed, not pushed
            out = self.check(repo, public)
            self.assertNotEqual(out.returncode, 0, out)
            self.assertIn("HEAD isn't in origin/main", out.stdout + out.stderr)

    def test_refuses_a_head_that_origins_main_lacks(self):
        """main takes changes only through PRs, so the branch pushed for one (land) has HEAD before the PR's scan has
        passed. Once the PR's merge commit is on main, HEAD is in it."""
        with tempfile.TemporaryDirectory() as tmp:
            origin, public, repo = self.scratch(Path(tmp))
            self.publish(repo, public)
            self.git(repo, "remote", "add", "origin", str(origin))
            self.git(repo, "push", "-q", "origin", "HEAD:refs/heads/main")
            self.git(repo, "commit", "-q", "--allow-empty", "-m", "two")
            self.git(repo, "push", "-q", "origin", "HEAD:refs/heads/land")
            self.git(repo, "fetch", "-q", "origin")
            out = self.check(repo, public)
            self.assertNotEqual(out.returncode, 0, out)
            self.assertIn("HEAD isn't in origin/main", out.stdout + out.stderr)

            merge = self.git(repo, "commit-tree", "HEAD^{tree}", "-p", "origin/main", "-p", "HEAD", "-m",
                             "Merge pull request #1")
            self.git(repo, "push", "-q", "origin", f"{merge}:refs/heads/main")
            self.git(repo, "fetch", "-q", "origin")
            out = self.check(repo, public)
            self.assertEqual(out.returncode, 0, out)

    def test_refuses_files_publish_has_not_made_public(self):
        with tempfile.TemporaryDirectory() as tmp:
            origin, public, repo = self.scratch(Path(tmp))
            self.git(repo, "remote", "add", "origin", str(origin))
            self.git(repo, "push", "-q", "origin", "HEAD:refs/heads/main")
            self.git(repo, "fetch", "-q", "origin")

            out = self.check(repo, public)  # nothing published
            self.assertNotEqual(out.returncode, 0, out)
            self.assertIn("couldn't fetch the public repo's main", out.stdout + out.stderr)

            self.publish(repo, public)
            out = self.check(repo, public)
            self.assertEqual(out.returncode, 0, out)

            (repo / "README.md").write_text("two\n")
            self.git(repo, "add", "README.md")
            self.git(repo, "commit", "-q", "-m", "two")
            self.git(repo, "push", "-q", "origin", "HEAD:refs/heads/main")  # merged; Publish hasn't copied it
            self.git(repo, "fetch", "-q", "origin")
            out = self.check(repo, public)
            self.assertNotEqual(out.returncode, 0, out)
            self.assertIn("HEAD's files aren't public yet", out.stdout + out.stderr)

            self.publish(repo, public)
            later = self.git(repo, "commit-tree", "HEAD~1^{tree}", "-p", "HEAD", "-m", "three")
            self.git(repo, "push", "-q", "origin", f"{later}:refs/heads/main")
            self.git(repo, "fetch", "-q", "origin")
            self.publish(repo, public, f"{later}^{{tree}}")
            out = self.check(repo, public)
            self.assertEqual(out.returncode, 0, out)

    def test_publish_is_checked_and_targets_head(self):
        text = (ROOT / "Makefile").read_text()
        rule = re.search(r"^release-publish:(.*)\n((?:\t.*\n|  .*\n)+)", text, re.M)
        self.assertIsNotNone(rule, "no release-publish rule")
        self.assertIn("release-publish-check", rule.group(1).split())
        self.assertIn("node scripts/vsix-check.js dist/$(VSIX)", rule.group(2))
        self.assertIn("sh installer/build-release.sh $(VERSION) dist/$(VSIX)", rule.group(2))
        gh = [line for line in rule.group(2).splitlines() if "gh release create" in line]
        self.assertEqual(len(gh), 1, rule.group(2))
        self.assertIn('--target "$$(git rev-parse HEAD)"', rule.group(2))
        self.assertIn("--repo agenticworks-cloud/awp", gh[0])
        self.assertEqual(rule.group(2).splitlines()[-1].strip(),
                         "gh workflow run publish.yml --repo agenticworks-cloud/awp --ref main")

    def test_release_site_says_to_wait_for_publish(self):
        text = (ROOT / "Makefile").read_text()
        rule = re.search(r"^release-site:(.*)\n((?:\t.*\n|  .*\n)+)", text, re.M)
        self.assertIsNotNone(rule, "no release-site rule")
        self.assertIn("isn't public yet; wait for Publish to copy it (Actions, Publish, in "
                      "agenticworks-cloud/awp), then run this again", rule.group(2))
        self.assertNotIn("run make release-publish first", rule.group(2))


@unittest.skipUnless(SCRIPT.exists() and VSIX.exists(), "run `make release` first")
class ReleaseSiteTest(unittest.TestCase):
    """make release-site makes a branch in awp whose one change is site/install, only for the published installer."""

    def git(self, repo: Path, *args: str) -> str:
        return subprocess.run(["git", "-C", str(repo), "-c", "user.email=t@example.com", "-c", "user.name=t", *args],
                              capture_output=True, text=True, check=True).stdout

    def site(self, tmp: Path, installer: bytes = b"old installer\n") -> Path:
        repo = tmp / "awp"
        repo.mkdir()
        self.git(repo, "init", "-q", "-b", "main")
        (repo / "site").mkdir()
        (repo / "site" / "install").write_bytes(installer)
        (repo / "site" / "install").chmod(0o755)
        self.git(repo, "add", "site/install")
        self.git(repo, "commit", "-q", "-m", "site")
        self.git(repo, "checkout", "-q", "-b", "other")
        # other differs from main (a file, and another site/install), so a recipe using HEAD for main fails
        (repo / "extra.txt").write_text("extra\n")
        (repo / "site" / "install").write_bytes(b"other's installer\n")
        self.git(repo, "add", "extra.txt", "site/install")
        self.git(repo, "commit", "-q", "-m", "other")
        return repo

    def run_site(self, repo: Path, published: Path) -> subprocess.CompletedProcess:
        env = {**os.environ, "GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@example.com", "GIT_COMMITTER_NAME": "t",
               "GIT_COMMITTER_EMAIL": "t@example.com", "AGENTIC_WORKS_PUBLISHED_INSTALLER": str(published)}
        return subprocess.run(["make", "-s", "release-site", f"REPO={repo}"], cwd=ROOT, env=env,
                              capture_output=True, text=True, timeout=60)

    def branches(self, repo: Path) -> list[str]:
        return self.git(repo, "branch", "--format=%(refname:short)").split()

    def test_release_site_makes_a_branch_with_the_installer(self):
        with tempfile.TemporaryDirectory() as tmp:
            repo = self.site(Path(tmp))
            before = (self.git(repo, "rev-parse", "HEAD"), self.git(repo, "status", "--porcelain"))
            out = self.run_site(repo, SCRIPT)
            self.assertEqual(out.returncode, 0, out.stdout + out.stderr)
            self.assertIn(f"Made site-install-{VERSION}: push it and open a PR.", out.stdout)
            branch = f"site-install-{VERSION}"
            shown = subprocess.run(["git", "-C", str(repo), "show", f"{branch}:site/install"], capture_output=True,
                                   check=True).stdout
            self.assertEqual(shown, SCRIPT.read_bytes())
            self.assertTrue(self.git(repo, "ls-tree", branch, "site/install").startswith("100755 "))
            self.assertEqual(self.git(repo, "rev-parse", f"{branch}^"), self.git(repo, "rev-parse", "main"))
            self.assertEqual(self.git(repo, "diff", "--name-only", "main", branch).strip(), "site/install")
            self.assertEqual(self.git(repo, "log", "-1", "--format=%s", branch).strip(),
                             f"install: Agentic Works {VERSION}")
            self.assertEqual(self.git(repo, "branch", "--show-current").strip(), "other")
            self.assertEqual((self.git(repo, "rev-parse", "HEAD"), self.git(repo, "status", "--porcelain")), before)
            self.assertEqual(list((repo / ".git").glob("*index*")), [repo / ".git" / "index"])

    def test_release_site_twice_says_the_branch_exists(self):
        with tempfile.TemporaryDirectory() as tmp:
            repo = self.site(Path(tmp))
            self.assertEqual(self.run_site(repo, SCRIPT).returncode, 0)
            again = self.run_site(repo, SCRIPT)
            self.assertNotEqual(again.returncode, 0)
            self.assertIn(f"site-install-{VERSION} exists already.", again.stdout + again.stderr)
            self.assertEqual(list((repo / ".git").glob("*index*")), [repo / ".git" / "index"])

    def test_release_site_when_site_already_has_it(self):
        with tempfile.TemporaryDirectory() as tmp:
            repo = self.site(Path(tmp), SCRIPT.read_bytes())
            out = self.run_site(repo, SCRIPT)
            self.assertEqual(out.returncode, 0, out.stdout + out.stderr)
            self.assertIn(f"site/install is already {VERSION}'s.", out.stdout)
            self.assertEqual(sorted(self.branches(repo)), ["main", "other"])
            self.assertEqual(list((repo / ".git").glob("*index*")), [repo / ".git" / "index"])

    def test_release_site_refuses_a_main_without_site(self):
        # before the switch-over (note 138): main has no site/, so a branch adding site/install alone would be wrong
        with tempfile.TemporaryDirectory() as tmp:
            repo = Path(tmp) / "awp"
            repo.mkdir()
            self.git(repo, "init", "-q", "-b", "main")
            (repo / "README.md").write_text("Example\n")
            self.git(repo, "add", "README.md")
            self.git(repo, "commit", "-q", "-m", "first")
            # a site/ elsewhere than main, so a recipe reading HEAD instead of main fails
            self.git(repo, "checkout", "-q", "-b", "other")
            (repo / "site").mkdir()
            (repo / "site" / "index.html").write_text("<p>Example</p>\n")
            self.git(repo, "add", "site/index.html")
            self.git(repo, "commit", "-q", "-m", "other")
            before = (self.git(repo, "for-each-ref"), self.git(repo, "count-objects", "-v"))
            out = self.run_site(repo, SCRIPT)
            self.assertNotEqual(out.returncode, 0, out.stdout + out.stderr)   # the recipe's exit 1; make's is 2
            self.assertIn("main has no site/ yet: merge the site's files first (note 138).", out.stdout)
            self.assertEqual((self.git(repo, "for-each-ref"), self.git(repo, "count-objects", "-v")), before)
            self.assertEqual(list((repo / ".git").glob("*index*")), [repo / ".git" / "index"])

    def test_release_site_refuses_an_installer_that_is_not_the_published_one(self):
        with tempfile.TemporaryDirectory() as tmp:
            repo = self.site(Path(tmp))
            published = Path(tmp) / "published.sh"
            published.write_bytes(SCRIPT.read_bytes() + b"# rebuilt since\n")
            out = self.run_site(repo, published)
            self.assertNotEqual(out.returncode, 0, out.stdout)
            self.assertIn("differs from the published", out.stdout + out.stderr)
            self.assertEqual(sorted(self.branches(repo)), ["main", "other"])


if __name__ == "__main__":
    unittest.main()
