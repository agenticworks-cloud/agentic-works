"""Tests for installer/agentic-works-install.sh: the platform, VS Code, `code` on the PATH, the standalone four, Agentic Works,
its companions, GitHub, the settings and icons, and opening VS Code.

Each test runs the script in a subprocess with HOME in a temp dir and a PATH of only stubs (brew, apt-get, dnf,
sudo, code, curl, gh, ... each logging its argv to $STUB_LOG) plus the handful of system tools the script needs, so
"is it installed" is whatever the test puts on PATH. AGENTIC_WORKS_INSTALL_FAKE_OS picks the platform. The script run is a
copy stamped with a test version and SHA-256, as `make release` stamps it; AGENTIC_WORKS_INSTALL_HELPER points it at
installer/agentic-works-install-helper, which a python3 stub stands in for unless a test puts the real python3 on PATH.
The `.vsix` downloads go to a local HTTP server, with the real curl. One case runs under bash 3.2, the bash macOS
ships, in the bash:3.2 container (skipped without Docker). No network.
"""

from __future__ import annotations

import functools
import hashlib
import http.server
import json
import os
import re
import shutil
import signal
import sqlite3
import stat
import subprocess
import tempfile
import threading
import time
import unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
SCRIPT = HERE.parent / "agentic-works-install.sh"
HELPER = HERE.parent / "agentic-works-install-helper"
IMAGE = "bash:3.2"
DOWNLOAD = "https://code.visualstudio.com/download"

# The system tools the script may use; everything else on PATH is a stub.
SYSTEM = ("bash", "sh", "dirname", "uname", "mkdir", "chmod", "mv", "rm", "mktemp", "cat", "tr", "grep", "env",
          "id", "sha256sum", "shasum", "sleep", "cp", "readlink", "ls")
ALL_PRESENT = ("brew", "curl", "gpg", "code", "sudo", "apt-get", "dnf", "rpm", "gh", "python3", "xcode-select",
               "git", "claude")

VERSION = "1.2.3"  # what the test copy of the script is stamped with
VSIX = b"PK agentic-works 1.2.3, as released"
SHA = hashlib.sha256(VSIX).hexdigest()
COMPANIONS = ("anthropic.claude-code", "openai.chatgpt", "agenticworks.agentic-works-audio")
INSTALLED = f"agenticworks.agentic-works@{VERSION} anthropic.claude-code@2.0.1 openai.chatgpt@0.4.2 agenticworks.agentic-works-audio@1.0.0"

STUB = """#!/bin/sh
printf '%s\\n' "{name} $*" >> "$STUB_LOG"
{extra}exit 0
"""
# curl and gpg write something to their -o file, as the real ones do, so a downloaded key isn't empty.
WRITE_O = ('out="" prev=""; for a in "$@"; do [ "$prev" = -o ] && out=$a; prev=$a; done; '
           '[ -z "$out" ] || echo "${CURL_BODY:-stub}" > "$out"\n')
# code lists $CODE_EXTENSIONS (id@version words), notes when a .vsix it is given exists, and fails on $CODE_FAIL_ON.
# code --version says $CODE_VERSION_SAYS first (1.129.1 unless set), as VS Code's CLI says its version, and starts nothing.
# What the file $NOTE says when a window opens, and when a .vsix goes in, is kept in $NOTE_SAID.window and $NOTE_SAID.vsix,
# and what `code` was given for that window in $NOTE_SAID.args, an argument a line; with $NOTE_CLOSED set the .vsix's
# Agentic Works starts in that window at once, and removes the file and its folder.
CODE = r"""case " $* " in
  *" --version "*) printf '%s\n' "${CODE_VERSION_SAYS-1.129.1}" 0123456789abcdef0123456789abcdef01234567 x64
    exit "${CODE_VERSION_RC:-0}" ;;
  *" --list-extensions "*)
    for e in ${CODE_EXTENSIONS:-}; do
      case " $* " in *" --show-versions "*) echo "$e" ;; *) echo "${e%%@*}" ;; esac
    done
    exit 0 ;;
esac
[ -z "${NOTE_SAID:-}" ] || case " $* " in *" --new-window "*) printf '%s\n' "$@" > "$NOTE_SAID.args" ;; esac
if [ -f "${NOTE:-/nonexistent}" ]; then
  case " $* " in *" --new-window "*) cat "$NOTE" > "$NOTE_SAID.window" ;; *.vsix*) cat "$NOTE" > "$NOTE_SAID.vsix"
    [ -z "${NOTE_CLOSED:-}" ] || rm -r "${NOTE%/*}" ;; esac
fi
for a in "$@"; do case $a in *.vsix) [ -f "$a" ] && printf 'vsix-present %s\n' "$a" >> "$STUB_LOG"
  [ -z "${CODE_SLEEP:-}" ] || exec sleep "$CODE_SLEEP" ;; esac; done
[ -n "${PROFILE_MADE:-}" ] && case " $* " in *" --new-window "*) : > "$PROFILE_MADE"
  # the helper's --wait runs beside the window being opened, not after it: 5 s for it to say it is there
  i=0; while [ ! -f "$PROFILE_MADE.waited" ] && [ "$i" -lt 100 ]; do sleep 0.05; i=$((i + 1)); done
  [ ! -f "$PROFILE_MADE.waited" ] || printf 'window: the helper waits beside it\n' >> "$STUB_LOG" ;; esac
[ -n "${CODE_FAIL_ON:-}" ] && case "$*" in *"$CODE_FAIL_ON"*) [ -z "${CODE_FAIL_MSG:-}" ] || echo "$CODE_FAIL_MSG" >&2
  exit 1 ;; esac
"""
# sudo and brew "install ... <word>" put $STUB_INSTALLS/<word> on PATH (gh, unless a test adds more), as the real
# install would.
INSTALLS = ('case " $* " in *" install "*) for w in "$@"; do [ -f "${STUB_INSTALLS:-/nonexistent}/$w" ] && '
            '{ cat "$STUB_INSTALLS/$w" > "${0%/*}/$w"; chmod 755 "${0%/*}/$w"; }; done ;; esac\n')
# python3 (running the helper) prints $PY_SETTINGS_OUT / $PY_LAYOUT_OUT and exits $PY_SETTINGS_RC / $PY_LAYOUT_RC;
# it notes the AGENTIC_WORKS_VSCODE_USER_DIR it was given. vscode-profile prints $PY_PROFILE_OUT ("made") and exits
# $PY_PROFILE_RC, or "already set" once $PROFILE_MADE exists (which `code --new-window` makes, as VS Code would).
# vscode-profile --fill prints $PY_FILL_OUT ("filled") and exits $PY_FILL_RC; with --wait N it first gives
# $PROFILE_MADE N seconds to be there, and skips (2) when it isn't. vscode-running exits $PY_RUNNING_RC (0: a `code`
# run now opens its window in a VS Code already running), and vscode-untrusted $PY_UNTRUSTED_RC (2: VS Code may trust the
# folder). ai-icon prints $PY_AI_ICON_OUT (nothing: the company names no mark) and exits $PY_AI_ICON_RC.
PYTHON3 = r"""[ -z "${AGENTIC_WORKS_VSCODE_USER_DIR:-}" ] || printf 'user-dir %s\n' "$AGENTIC_WORKS_VSCODE_USER_DIR" >> "$STUB_LOG"
[ -z "${AGENTIC_WORKS_VSCODE_EXTENSIONS_DIR:-}" ] || printf 'extensions-dir %s\n' "$AGENTIC_WORKS_VSCODE_EXTENSIONS_DIR" >> "$STUB_LOG"
[ -z "${AGENTIC_WORKS_TERMINAL_BIN:-}" ] || printf 'terminal-bin %s\n' "$AGENTIC_WORKS_TERMINAL_BIN" >> "$STUB_LOG"
case "$*" in
  *vscode-layout*) [ -z "${PY_LAYOUT_OUT:-}" ] || printf '%s\n' "$PY_LAYOUT_OUT"; exit "${PY_LAYOUT_RC:-0}" ;;
  *vscode-no-onboarding*) echo added; exit 0 ;;
  *ai-icon*) [ -z "${PY_AI_ICON_OUT:-}" ] || printf '%s\n' "$PY_AI_ICON_OUT"; exit "${PY_AI_ICON_RC:-0}" ;;
  *vscode-running*) exit "${PY_RUNNING_RC:-0}" ;;
  *vscode-untrusted*) exit "${PY_UNTRUSTED_RC:-2}" ;;
  *vscode-profile*--fill*)
    w=""; prev=""; for a in "$@"; do [ "$prev" = --wait ] && w=$a; prev=$a; done
    if [ -n "$w" ]; then
      [ -z "${PROFILE_MADE:-}" ] || : > "$PROFILE_MADE.waited"
      i=0; while [ ! -f "${PROFILE_MADE:-/nonexistent}" ]; do
        [ "$i" -lt $((w * 20)) ] || { echo "VS Code didn't make it"; exit 2; }
        sleep 0.05; i=$((i + 1)); done
    fi
    printf '%s\n' "${PY_FILL_OUT:-filled}"; exit "${PY_FILL_RC:-0}" ;;
  *vscode-profile*) [ -f "${PROFILE_MADE:-/nonexistent}" ] && { echo "already set"; exit 0; }
    printf '%s\n' "${PY_PROFILE_OUT:-made}"; exit "${PY_PROFILE_RC:-0}" ;;
  *) [ -z "${PY_SETTINGS_OUT:-}" ] || printf '%s\n' "$PY_SETTINGS_OUT"; exit "${PY_SETTINGS_RC:-0}" ;;
esac
"""
# claude plugin ... sleeps $CLAUDE_PLUGIN_SLEEP seconds first when it is set: a skill pack step that hangs.
CLAUDE_SETTLED = r"""case "$1" in plugin) [ -z "${CLAUDE_PLUGIN_SLEEP:-}" ] || exec sleep "$CLAUDE_PLUGIN_SLEEP" ;; esac
case "$*" in
  "plugin list --json") printf '[{"id": "pstack@open-pstack", "enabled": false}, {"id": "superpowers@claude-plugins-official", "enabled": false}, {"id": "trivialpowers@trivialpowers-dev", "enabled": true}]\n' ;;
  "plugin marketplace list") printf 'trivialpowers-dev\nclaude-plugins-official\nopen-pstack\n' ;;
esac
"""
STUB_EXTRA = {
    "python3": PYTHON3,
    "xcode-select": '[ -z "${XCODE_SELECT_FAIL:-}" ] || exit 2\n',
    # claude has the three skill packs installed, Trivialpowers alone on (ensure_skill_packs finds nothing to do).
    "claude": CLAUDE_SETTLED,
    # git fails while $GIT_BROKEN is set.
    "git": '[ -z "${GIT_BROKEN:-}" ] || exit 1\n',
    "curl": '[ -n "${CURL_FAIL_ON:-}" ] && case "$*" in *"$CURL_FAIL_ON"*) exit 22 ;; esac\n' + WRITE_O,
    "gpg": WRITE_O,
    # rpm -q finds every package, except ones matching $RPM_MISSING.
    "rpm": '[ -n "${RPM_MISSING:-}" ] && case "$*" in "-q "*"$RPM_MISSING"*) exit 1 ;; esac\n',
    "code": CODE,
    # sudo -n -v (the keepalive during Homebrew's install) notes the pid of the loop running it. sudo tee reads what is
    # piped into it, as the real one does: one that ends sooner can break the installer's pipe on a busy computer.
    "sudo": ('[ "$*" = "-n -v" ] && printf \'keepalive-ppid %s\\n\' "$PPID" >> "$STUB_LOG"\n'
             '[ "$1" != tee ] || cat > /dev/null\n' + INSTALLS),
    "brew": INSTALLS,
    # pgrep finds VS Code running while the number in $VSCODE_OPEN_COUNT (a file) is above 0, counting it down each time.
    "pgrep": ('f=${VSCODE_OPEN_COUNT:-/nonexistent}; [ -f "$f" ] || exit 1; n=$(cat "$f"); [ "$n" -gt 0 ] || exit 1; '
              'echo $((n - 1)) > "$f"; exit 0\n'),
}
# gh: signed in while $GH_AUTH_FILE exists (the installer never runs `gh auth login`; the tests check it isn't).
GH = r"""#!/bin/sh
printf '%s\n' "gh $*" >> "$STUB_LOG"
case "$1 $2" in
  "auth status") [ -f "$GH_AUTH_FILE" ]; exit $? ;;
  "api user") echo octocat; exit 0 ;;
esac
exit 0
"""

# brew, as Homebrew's cask for VS Code goes: `install --cask visual-studio-code` puts VS Code in Applications
# ($MAC_APP_CODE is its own `code`) and links `code` into Homebrew's bin folder (here the stub's own). A `code` already
# there stops it, as Homebrew stops ("It seems there is already a Binary", and VS Code is taken out again);
# --no-binaries links none.
CASK = r"""case " $* " in *" install "*" visual-studio-code "*)
  link=1; case " $* " in *" --no-binaries "*) link="" ;; esac
  if [ -n "$link" ] && [ -e "${0%/*}/code" ]; then
    echo "Error: visual-studio-code: It seems there is already a Binary at '${0%/*}/code'." >&2
    exit 1
  fi
  mkdir -p "${MAC_APP_CODE%/*}"; cat "$VSCODE_CLI" > "$MAC_APP_CODE"; chmod 755 "$MAC_APP_CODE"
  [ -z "$link" ] || { cat "$VSCODE_CLI" > "${0%/*}/code"; chmod 755 "${0%/*}/code"; } ;;
esac
"""

# On Linux every `code` call starts with Agentic Works' own three folders (note 811); stub_log() drops them, so the
# tests of what is called read as before, and TestOwnVSCode reads raw_log() to check they are there.
OWN_FOLDERS = re.compile(r"^code --user-data-dir \S+/data --extensions-dir \S+/extensions --shared-data-dir \S+/shared( |$)")
MARK_LINE = re.compile(r"^  [✓–✗] ")

# A folder's workspace file, as Agentic Works writes it (src/workspaceFile.js), and one that other folders have joined.
NEW = '''// The window of Acme Works: VS Code keeps here which folders are open in it.
{
  "folders": [
    { "path": ".." }
  ]
}
'''
OTHERS = NEW.replace('{ "path": ".." }', '{ "path": ".." },\n    { "path": "/git/api" }')


def workspace_file(folder: Path, text: str = NEW) -> Path:
    file = folder / ".agents" / f"{folder.name}.code-workspace"
    file.parent.mkdir(exist_ok=True)
    file.write_text(text)
    return file
ANSI = re.compile(r"\x1b\[")


def _write_stubs(directory: Path, names: tuple[str, ...]) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    for name in names:
        path = directory / name
        path.write_text(GH if name == "gh" else STUB.format(name=name, extra=STUB_EXTRA.get(name, "")))
        path.chmod(0o755)


def stamp(dest: Path, version: str = VERSION, sha: str = SHA) -> Path:
    """A copy of the script with its placeholders filled in, as `make release` does."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(SCRIPT.read_text().replace("@AGENTIC_WORKS_VERSION@", version).replace("@AGENTIC_WORKS_SHA256@", sha))
    return dest


def _why_not(image: str = IMAGE) -> str:
    """'' when the image's container can run here, else why not."""
    if not shutil.which("docker"):
        return "docker is not installed"
    if subprocess.run(["docker", "info"], capture_output=True, timeout=60, check=False).returncode:
        return "the docker daemon is not reachable"
    if subprocess.run(["docker", "image", "inspect", image], capture_output=True, timeout=60, check=False).returncode:
        if subprocess.run(["docker", "pull", "-q", image], capture_output=True, timeout=300, check=False).returncode:
            return f"{image} can't be pulled"
    return ""


def _index(lines: list[str], needle: str) -> int:
    """The index of the first line containing needle, or -1."""
    return next((i for i, line in enumerate(lines) if needle in line), -1)


class _Installer(unittest.TestCase):
    """A temp HOME, a stubs dir and a system-tools dir per test."""

    def setUp(self) -> None:
        self.tmp = Path(tempfile.mkdtemp(prefix="agentic-works-install-test-"))
        self.addCleanup(shutil.rmtree, self.tmp, ignore_errors=True)
        self.home = self.tmp / "home"
        self.home.mkdir()
        self.log = self.tmp / "stub.log"
        self.log.touch()
        self.script = stamp(self.tmp / "dist" / "agentic-works-install.sh")
        self.gh_auth = self.tmp / "gh-auth"  # signed in to GitHub while this exists
        self.gh_auth.touch()
        self.installs = self.tmp / "installs"  # what sudo or brew "install" puts on PATH
        self.installs.mkdir()
        (self.installs / "gh").write_text(GH)
        self.apt = self.tmp / "apt"  # stands in for /etc/apt
        (self.apt / "sources.list.d").mkdir(parents=True)

    def _path(self, stubs: tuple[str, ...], real: tuple[str, ...]) -> str:
        stub_dir, sys_dir = self.tmp / "stubs", self.tmp / "sys"
        shutil.rmtree(stub_dir, ignore_errors=True)
        shutil.rmtree(sys_dir, ignore_errors=True)
        _write_stubs(stub_dir, stubs)
        sys_dir.mkdir()
        for name in SYSTEM + real:
            found = shutil.which(name)
            if found and not (sys_dir / name).exists():
                (sys_dir / name).symlink_to(found)
        return f"{stub_dir}:{sys_dir}"

    def env(self, os_name: str, stubs: tuple[str, ...], real: tuple[str, ...] = (), **extra: str) -> dict[str, str]:
        """stubs on PATH, and real: system tools used as they are (curl for the .vsix downloads)."""
        env = {
            "HOME": str(self.home),
            "PATH": self._path(stubs, real),
            "STUB_LOG": str(self.log),
            "AGENTIC_WORKS_INSTALL_FAKE_OS": os_name,
            "AGENTIC_WORKS_INSTALL_FAKE_ARCH": "x86_64",
            "AGENTIC_WORKS_INSTALL_TTY": "/dev/null",
            "AGENTIC_WORKS_INSTALL_APT_DIR": str(self.apt),
            "AGENTIC_WORKS_INSTALL_VSIX_URL": "http://127.0.0.1:9/nothing-listens-here.vsix",
            "AGENTIC_WORKS_INSTALL_HELPER": str(HELPER),
            "CODE_EXTENSIONS": INSTALLED,
            "GH_AUTH_FILE": str(self.gh_auth),
            "STUB_INSTALLS": str(self.installs),
            "TMPDIR": str(self.tmp),
            "SHELL": "/bin/bash",
            "TERM": "xterm",
        }
        env.update(extra)
        return env

    def tty(self, *answers: str) -> str:
        """A file of answers, one per line, for AGENTIC_WORKS_INSTALL_TTY."""
        path = self.tmp / "tty"
        path.write_text("".join(f"{answer}\n" for answer in answers))
        return str(path)

    def run_pipe(self, env: dict[str, str], *args: str, script: Path | None = None) -> tuple[int, str]:
        result = subprocess.run([shutil.which("bash"), str(script or self.script), *args], env=env,
                                stdin=subprocess.DEVNULL, capture_output=True, timeout=60, check=False)
        return result.returncode, (result.stdout + result.stderr).decode()

    def run_sourced(self, env: dict[str, str], probe: str, *args: str) -> tuple[int, str]:
        """Source the script (AGENTIC_WORKS_INSTALL_NO_MAIN=1), then run probe, a bash snippet; $1.. are args."""
        env = {**env, "AGENTIC_WORKS_INSTALL_NO_MAIN": "1"}
        result = subprocess.run([shutil.which("bash"), "-c", f'. "$0"; {probe}', str(self.script), *args], env=env,
                                stdin=subprocess.DEVNULL, capture_output=True, timeout=60, check=False)
        return result.returncode, (result.stdout + result.stderr).decode()

    def raw_log(self) -> list[str]:
        return self.log.read_text().splitlines()

    def stub_log(self) -> list[str]:
        """The stub log, Agentic Works' own folders taken out of `code` calls (OWN_FOLDERS)."""
        return [OWN_FOLDERS.sub("code ", line) for line in self.raw_log()]

    def logged(self, needle: str) -> list[str]:
        """The stub log lines containing needle."""
        return [line for line in self.stub_log() if needle in line]

    def opens(self) -> list[str]:
        """VS Code started: `code` with no arguments (the stub logs "code " for it)."""
        return [line for line in self.stub_log() if line in ("code ", "code --new-window")]

    def marks(self, out: str) -> list[str]:
        """The checklist's result lines, without their two-space indent."""
        return [line[2:] for line in out.splitlines() if MARK_LINE.match(line)]

    def leftovers(self) -> list[str]:
        """Downloaded .vsix files or their temp dirs still in TMPDIR."""
        return [p.name for p in self.tmp.iterdir() if "vsix" in p.name]

    def clt_stub(self, env: dict[str, str]) -> None:
        """xcode-select: --install creates $CLT_FILE (unless the CLT_NEVER env is set); -p succeeds once it exists."""
        (Path(env["PATH"].split(":")[0]) / "xcode-select").write_text(
            '#!/bin/sh\nprintf \'%s\\n\' "xcode-select $*" >> "$STUB_LOG"\n'
            'case "$1" in --install) [ -n "${CLT_NEVER:-}" ] || : > "$CLT_FILE" ;; -p) [ -f "$CLT_FILE" ]; exit $? ;; esac\n')

    # Cursor can put its own `code` command on the PATH, so `code .` opens Cursor. That isn't VS Code: Agentic Works would go
    # into Cursor and its settings into a file Cursor doesn't read (Sean, 2026-11-27). A `code` under a Cursor folder is passed over.
    def cursors_code(self) -> Path:
        """Cursor's own `code`, in Cursor's folder; run, it logs "cursor-code ..."."""
        code = self.tmp / "Cursor" / "resources" / "app" / "bin" / "code"
        code.parent.mkdir(parents=True, exist_ok=True)
        code.write_text(STUB.format(name="cursor-code", extra=CODE))
        code.chmod(0o755)
        return code

    def cursor_first(self, env: dict[str, str]) -> dict[str, str]:
        """Cursor's folder first on the PATH: `code` opens Cursor."""
        return {**env, "PATH": f"{self.cursors_code().parent}:{env['PATH']}"}

    # VS Code's own program is Contents/MacOS/Code in its app. With that folder on the PATH a Mac, to which Code and
    # code are one name, finds it as `code`. Whatever it is asked, it opens a window and ends when VS Code quits: the
    # installer waited at its first question (a user's Mac, 2026-12-28).
    def vscode_app(self, program: str = "Contents/MacOS") -> tuple[Path, Path]:
        """VS Code's app: its own program, found as `code` (run, it logs "the app itself ..."), and its command."""
        app = self.tmp / "Applications" / "Visual Studio Code.app"
        made = (app / program / "code", app / "Contents" / "Resources" / "app" / "bin" / "code")
        for path, name in zip(made, ("the app itself", "code")):
            path.parent.mkdir(parents=True)
            path.write_text(STUB.format(name=name, extra=CODE))
            path.chmod(0o755)
        return made

    def cask_brew(self, env: dict[str, str]) -> Path:
        """brew is Homebrew's cask for VS Code (CASK); returns where it puts VS Code's own `code`, for MAC_CODE."""
        app = self.tmp / "Applications" / "Visual Studio Code.app" / "Contents" / "Resources" / "app" / "bin" / "code"
        cli = self.tmp / "vscode-cli"
        cli.write_text(STUB.format(name="code", extra=CODE))
        (self.tmp / "stubs" / "brew").write_text(STUB.format(name="brew", extra=CASK))
        env.update(MAC_APP_CODE=str(app), VSCODE_CLI=str(cli))
        return app


class TestVSCode(_Installer):
    def test_dry_run_ubuntu_installs_vscode(self) -> None:
        for os_name in ("ubuntu", "debian"):
            with self.subTest(os=os_name):
                rc, out = self.run_pipe(self.env(os_name, ("sudo", "apt-get", "python3")), "--dry-run")
                self.assertEqual(rc, 0, out)
                lines = out.splitlines()
                prereqs = _index(lines, "apt-get install -y curl ca-certificates gnupg")
                key = _index(lines, "https://packages.microsoft.com/keys/microsoft.asc")
                dearmor = _index(lines, "gpg --batch --yes --dearmor")
                repo = _index(lines, "https://packages.microsoft.com/repos/code stable main")
                code = _index(lines, "apt-get install -y code")
                self.assertTrue(0 <= prereqs < key < dearmor < repo < code, out)
                self.assertIn("/etc/apt/sources.list.d/vscode.list", out)
                self.assertIn("  ✓ VS Code (dry run)", out)
                self.assertIn("--install-extension", out)
                self.assertIn("apt-get install -y gh", out)
                self.assertRegex(out, r"\nDone: \d+ ✓  0 –  0 ✗\n")
                self.assertEqual(self.stub_log(), [], "a dry run changes nothing")

    def test_ubuntu_with_curl_and_gpg_installs_no_prerequisites(self) -> None:
        rc, out = self.run_pipe(self.env("ubuntu", ("sudo", "apt-get", "curl", "gpg")), "--dry-run")
        self.assertEqual(rc, 0, out)
        self.assertNotIn("ca-certificates", out)
        self.assertNotIn("gnupg", out)
        self.assertIn("apt-get install -y code", out)

    def test_rhel_and_fedora_use_the_yum_repo(self) -> None:
        for os_name in ("rhel", "fedora"):
            with self.subTest(os=os_name):
                rc, out = self.run_pipe(self.env(os_name, ("sudo", "dnf", "rpm", "curl")), "--dry-run")
                self.assertEqual(rc, 0, out)
                lines = out.splitlines()
                key = _index(lines, "rpm --import https://packages.microsoft.com/keys/microsoft.asc")
                repo = _index(lines, "baseurl=https://packages.microsoft.com/yumrepos/vscode")
                code = _index(lines, "dnf install -y code")
                self.assertTrue(0 <= key < repo < code, out)
                self.assertIn("/etc/yum.repos.d/vscode.repo", out)
                self.assertNotIn("apt-get", out)
                self.assertNotIn("yum install", out)

    def test_macos_installs_homebrew_then_cask(self) -> None:
        rc, out = self.run_pipe(self.env("macos", ("curl",)), "--dry-run")
        self.assertEqual(rc, 0, out)
        lines = out.splitlines()
        homebrew = _index(lines, "https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh")
        cask = _index(lines, "brew install --cask visual-studio-code")
        self.assertTrue(0 <= homebrew < cask, out)
        self.assertIn("NONINTERACTIVE=1", out)

        rc, out = self.run_pipe(self.env("macos", ("curl", "brew")), "--dry-run")  # Homebrew there already
        self.assertEqual(rc, 0, out)
        self.assertNotIn("Homebrew/install", out)
        self.assertIn("brew install --cask visual-studio-code", out)

    def test_existing_code_is_used(self) -> None:
        for os_name in ("macos", "ubuntu", "debian", "rhel", "fedora"):
            with self.subTest(os=os_name):
                self.log.write_text("")
                rc, out = self.run_pipe(self.env(os_name, ALL_PRESENT))
                self.assertEqual(rc, 0, out)
                self.assertIn("  ✓ VS Code (already)", out)
                installs = [line for line in self.stub_log() if line.split()[0] in ("brew", "apt-get", "dnf", "rpm")
                            and not line.startswith("rpm -q ") or line.startswith("sudo ")]
                self.assertEqual(installs, [], out)

    def test_fedora_without_libssl3_gets_it(self) -> None:
        """Fedora 45 ships OpenSSL 4; VS Code's extension signature check (vsce-sign) needs libssl.so.3."""
        ssl = "libssl.so.3()(64bit)"
        self.log.write_text("")
        rc, out = self.run_pipe(self.env("fedora", ALL_PRESENT, RPM_MISSING="libssl.so.3"))
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ VS Code (installed OpenSSL 3, for VS Code's extension signature checks)", out)
        self.assertEqual(self.logged(f"sudo dnf install -y {ssl}"), [f"sudo dnf install -y {ssl}"], out)
        self.assertIn("Some installs need administrator rights", out)  # one sudo prompt up front covers it

        # A fresh install: VS Code, then libssl.so.3.
        rc, out = self.run_pipe(self.env("fedora", ("sudo", "dnf", "rpm", "curl"), RPM_MISSING="libssl.so.3"),
                                "--dry-run")
        self.assertEqual(rc, 0, out)
        lines = out.splitlines()
        self.assertTrue(0 <= _index(lines, "dnf install -y code") < _index(lines, "dnf install -y libssl.so.3"), out)

    def test_fedora_libssl3_install_fails(self) -> None:
        env = self.env("fedora", ALL_PRESENT, RPM_MISSING="libssl.so.3")
        (Path(env["PATH"].split(":")[0]) / "sudo").write_text("#!/bin/sh\nexit 1\n")  # sudo dnf install fails
        rc, out = self.run_pipe(env)
        self.assertEqual(rc, 1, out)
        self.assertIn("  ✗ VS Code: libssl.so.3 couldn't be installed, and without it VS Code installs no extensions;", out)

    def test_libssl3_only_checked_on_fedora(self) -> None:
        for os_name in ("ubuntu", "rhel"):
            with self.subTest(os=os_name):
                self.log.write_text("")
                rc, out = self.run_pipe(self.env(os_name, ALL_PRESENT, RPM_MISSING="libssl.so.3"))
                self.assertEqual(rc, 0, out)
                self.assertEqual(self.logged("libssl"), [], out)

    def no_admin(self, env: dict[str, str]) -> dict[str, str]:
        """sudo -v fails, as it does for a Mac account that isn't an administrator."""
        (Path(env["PATH"].split(":")[0]) / "sudo").write_text('#!/bin/sh\n[ "$1" = -v ] && exit 1\nexit 0\n')
        return env

    def test_mac_without_admin(self) -> None:
        """Homebrew can't be installed: VS Code is ✗ with the download page, the run goes on, exit 1."""
        env = self.no_admin(self.env("macos", ("curl", "sudo"), CURL_FAIL_ON="Homebrew"))
        rc, out = self.run_pipe(env, "--skip", "github", "--skip", "claude", "--skip", "git")
        self.assertEqual(rc, 1, out)
        failed = [line for line in out.splitlines() if line.startswith("  ✗ VS Code: ")]
        self.assertEqual(len(failed), 1, out)
        self.assertTrue(failed[0].startswith("  ✗ VS Code: Homebrew needs an administrator account; see "), failed)
        self.assertIn(DOWNLOAD, failed[0])
        self.assertNotIn("brew install", "\n".join(self.stub_log()))
        lines = out.splitlines()
        self.assertGreater(_index(lines, "code on the PATH"), _index(lines, "  ✗ VS Code: "), out)  # went on
        self.assertRegex(out, r"\nDone: \d+ ✓  \d+ –  1 ✗\n")
        self.assertIn("Details of what failed: ", out)

    def test_mac_without_admin_vscode_there(self) -> None:
        """VS Code installed, gh missing, no administrator account: the GitHub line says why, as VS Code's would."""
        env = self.no_admin(self.env("macos", ("curl", "sudo", "code"), CURL_BODY="exit 1"))
        rc, out = self.run_pipe(env, "--skip", "claude", "--skip", "git")
        self.assertEqual(rc, 1, out)
        self.assertIn("  ✓ VS Code (already)", out)
        failed = [mark for mark in self.marks(out) if mark.startswith("✗ GitHub: ")]
        self.assertEqual(len(failed), 1, out)
        self.assertTrue(failed[0].startswith("✗ GitHub: gh comes through Homebrew, which needs an administrator "
                                             "account; see "), failed)

        # With administrator rights, but a Homebrew install that fails: no word of administrators.
        rc, out = self.run_pipe(self.env("macos", ("curl", "sudo", "code"), CURL_BODY="exit 1"),
                                "--skip", "claude", "--skip", "git")
        failed = [mark for mark in self.marks(out) if mark.startswith("✗ GitHub: ")]
        self.assertTrue(failed[0].startswith("✗ GitHub: gh comes through Homebrew, which couldn't be installed; see "),
                        failed)

    def test_homebrew_script_failure(self) -> None:
        """The downloaded Homebrew installer exits 1: the line says so and points at the log, not at admin rights."""
        env = self.env("macos", ("curl", "sudo"), CURL_BODY="exit 1")
        rc, out = self.run_pipe(env, "--skip", "github", "--skip", "claude", "--skip", "git")
        self.assertEqual(rc, 1, out)
        failed = [line for line in out.splitlines() if line.startswith("  ✗ VS Code: ")]
        self.assertEqual(len(failed), 1, out)
        self.assertIn("Homebrew couldn't be installed", failed[0])
        self.assertIn(f"see {self.tmp}/agentic-works-install-log.", failed[0])
        self.assertIn(DOWNLOAD, failed[0])
        self.assertNotIn("administrator", failed[0])

    def ours(self) -> list[int]:
        """The pids of processes still running with this test's STUB_LOG in their environment."""
        found = []
        for proc in Path("/proc").iterdir():
            try:
                if proc.name.isdigit() and str(self.log).encode() in (proc / "environ").read_bytes():
                    found.append(int(proc.name))
            except OSError:
                pass
        return found

    def test_sudo_kept_alive_while_homebrew_installs(self) -> None:
        """Homebrew's installer runs sudo itself, and can outlast sudo's timestamp: a background `sudo -n -v` loop
        runs while it does, and is gone (with its sleep) once it has finished, or the run is stopped."""
        env = self.env("macos", ("curl", "sudo"), CURL_BODY="sleep 1")
        rc, out = self.run_pipe(env, "--skip", "github", "--skip", "claude", "--skip", "git")
        self.assertEqual(rc, 1, out)  # this Homebrew gives no brew
        loops = {line.split()[1] for line in self.logged("keepalive-ppid ")}
        self.assertEqual(len(loops), 1, self.stub_log())
        log = self.stub_log()
        self.assertLess(_index(log, "sudo -v"), _index(log, "keepalive-ppid"), log)  # after the one prompt
        self.assertEqual(self.ours(), [], "the keepalive or its sleep outlived the run")

        # Stopped (SIGTERM) while Homebrew installs: cleanup ends the loop.
        self.log.write_text("")
        proc = subprocess.Popen([shutil.which("bash"), str(self.script), "--skip", "github", "--skip", "claude",
                                 "--skip", "git"], env={**env, "CURL_BODY": "sleep 2"}, stdin=subprocess.DEVNULL,
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            for _ in range(100):
                if self.logged("keepalive-ppid"):
                    break
                time.sleep(0.05)
            self.assertTrue(self.logged("keepalive-ppid"), self.stub_log())
            proc.send_signal(signal.SIGTERM)
            self.assertEqual(proc.wait(timeout=10), 143)
        finally:
            if proc.poll() is None:
                proc.kill()
                proc.wait()
        time.sleep(0.2)
        self.assertEqual(self.ours(), [], "the keepalive or its sleep outlived the run")

        # A dry run, or root (no sudo): no loop.
        self.log.write_text("")
        self.run_pipe(env, "--dry-run", "--skip", "github", "--skip", "claude", "--skip", "git")
        self.run_sourced(env, 'id() { echo 0; }; main --skip github --skip claude --skip git')
        self.assertEqual(self.logged("keepalive-ppid"), [])

    def test_existing_microsoft_source_is_kept(self) -> None:
        """An apt source for VS Code's repo already there (code's own postinst writes one): no second one, whose
        different keyring would make apt fail with "Conflicting values set for option Signed-By"."""
        sources = (
            ("sources.list.d/vscode.sources", "Types: deb\nURIs: https://packages.microsoft.com/repos/code\n", False),
            ("sources.list.d/vscode.list", "deb [arch=amd64] https://packages.microsoft.com/repos/code stable main\n",
             False),
            ("sources.list", "deb http://archive.ubuntu.com/ubuntu noble main\n"
                             "deb https://packages.microsoft.com/repos/code stable main\n", False),
            ("sources.list", "# deb https://packages.microsoft.com/repos/code stable main\n", True),  # commented out
        )
        for name, text, adds in sources:
            with self.subTest(source=name, adds=adds):
                shutil.rmtree(self.apt)
                (self.apt / "sources.list.d").mkdir(parents=True)
                (self.apt / name).write_text(text)
                rc, out = self.run_pipe(self.env("ubuntu", ("sudo", "apt-get", "gh")), "--dry-run")
                self.assertEqual(rc, 0, out)
                self.assertIn("apt-get install -y code", out)
                self.assertEqual("microsoft.asc" in out, adds, out)
                self.assertEqual("/etc/apt/sources.list.d/vscode.list" in out, adds, out)
                self.assertEqual("gnupg" in out, adds, out)
                self.assertIn("apt-get install -y curl ca-certificates", out)  # Agentic Works' download needs curl

        # curl there already: nothing to install first.
        rc, out = self.run_pipe(self.env("ubuntu", ("sudo", "apt-get", "gh", "curl")), "--dry-run")
        self.assertNotIn("ca-certificates", out)

    def disclosed(self, out: str) -> list[str] | None:
        """The system-wide changes listed before the sudo prompt; None when there was no prompt."""
        lines = out.splitlines()
        head = _index(lines, "Some installs need administrator rights")
        if head < 0:
            return None
        self.assertTrue(lines[head].endswith("This run adds, system-wide:"), lines[head])
        items = []
        for line in lines[head + 1:]:
            if not line.startswith("  - "):
                break
            items.append(line[4:])
        return items

    def test_system_wide_changes_are_listed_before_sudo(self) -> None:
        ms, gh_repo = ("Microsoft's VS Code package repository and its signing key",
                       "GitHub's gh package repository and its signing key")
        ssl = "OpenSSL 3 (Fedora, for VS Code's extension signature checks)"
        cases = (
            ("ubuntu, nothing there", "ubuntu", ("sudo", "apt-get"), {},
             ["curl and ca-certificates", "gnupg", ms, "VS Code", gh_repo, "gh"]),
            ("debian, gh only", "debian", ("sudo", "apt-get", "curl", "code"), {}, [gh_repo, "gh"]),
            ("debian, no curl, Agentic Works there", "debian", ("sudo", "apt-get", "code", "gh"), {}, None),
            # the claude step: Anthropic's installer runs without sudo, but the curl it is downloaded with is a system install
            ("debian, no curl, claude missing", "debian", ("sudo", "apt-get", "code", "gh", "git"), {},
             ["curl and ca-certificates"]),
            ("debian, no curl, Agentic Works older", "debian", ("sudo", "apt-get", "code", "gh"),
             {"CODE_EXTENSIONS": "agenticworks.agentic-works@1.0.0"}, ["curl and ca-certificates"]),
            ("rhel, VS Code only", "rhel", ("sudo", "dnf", "rpm", "curl", "gh"), {}, [ms, "VS Code"]),
            ("rhel, gh only", "rhel", ("sudo", "dnf", "rpm", "curl", "code"), {},
             ["GitHub's gh package repository and its signing key (with dnf's config-manager plugin)", "gh"]),
            ("fedora 45, nothing there", "fedora", ("sudo", "dnf", "rpm", "curl"), {"RPM_MISSING": "libssl.so.3"},
             [ms, "VS Code", ssl, "gh"]),
            ("fedora 45, VS Code there", "fedora", ALL_PRESENT, {"RPM_MISSING": "libssl.so.3"}, [ssl]),
            ("macos, no Homebrew", "macos", ("curl", "sudo"), {}, ["Homebrew"]),
            ("macos, Homebrew there", "macos", ("curl", "sudo", "brew"), {}, None),
            ("everything there", "ubuntu", ALL_PRESENT, {}, None),
            ("git only (ubuntu)", "ubuntu", tuple(n for n in ALL_PRESENT if n != "git"), {}, ["git"]),
            ("git only (rhel)", "rhel", tuple(n for n in ALL_PRESENT if n != "git"), {}, ["git"]),
            ("git only, --skip git", "ubuntu", tuple(n for n in ALL_PRESENT if n != "git"), {}, None),
            ("git broken", "ubuntu", ALL_PRESENT, {"GIT_BROKEN": "1"}, ["git"]),
            ("macos, git missing, Homebrew there", "macos", tuple(n for n in ALL_PRESENT if n != "git"), {}, None),
            ("--skip github", "debian", ("sudo", "apt-get", "curl", "code"), {}, None),
        )
        for name, os_name, stubs, extra, want in cases:
            with self.subTest(name):
                self.log.write_text("")
                args = ("--skip", "github") if name == "--skip github" else ()
                if name == "git only, --skip git":
                    args = ("--skip", "git")
                if "claude missing" not in name:
                    stubs = stubs + tuple(n for n in ("git", "claude") if n not in stubs and not name.startswith("git"))
                rc, out = self.run_pipe(self.env(os_name, stubs, **extra), *args)
                self.assertEqual(self.disclosed(out), want, out)

        # The ubuntu case with Microsoft's repository already a source: neither it nor gnupg is added.
        (self.apt / "sources.list.d" / "vscode.list").write_text("deb https://packages.microsoft.com/repos/code stable main\n")
        rc, out = self.run_pipe(self.env("ubuntu", ("sudo", "apt-get")))
        self.assertEqual(self.disclosed(out), ["curl and ca-certificates", "VS Code", "git", gh_repo, "gh"], out)

    # A Mac with Homebrew and everything but VS Code; the run goes to the end without a download.
    MAC = tuple(name for name in ALL_PRESENT if name != "code")
    MAIN = "MAC_CODE=$1; main --no-open --skip extension --skip companions"

    def test_mac_with_cursors_code_gets_vscode_without_homebrews_code_link(self) -> None:
        """`code` opens Cursor: Homebrew's cask would link VS Code's `code` into its own folder, which can come first on
        the PATH. VS Code is installed without that link, and is found in Applications."""
        env = self.cursor_first(self.env("macos", self.MAC))
        app = self.cask_brew(env)
        rc, out = self.run_sourced(env, self.MAIN, str(app))
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.logged("brew install"), ["brew install --cask --no-binaries visual-studio-code"], out)
        self.assertIn("  ✓ VS Code (installed)\n", out)
        self.assertFalse((self.tmp / "stubs" / "code").exists(), "no code link in Homebrew's folder")
        self.assertEqual([l for l in self.stub_log() if l.startswith("cursor-code")], [], "Cursor is never run")
        self.assertTrue(any(l.startswith("code --list-extensions") for l in self.stub_log()), "VS Code's own is asked")

    def test_mac_with_cursors_code_in_homebrews_folder_gets_vscode(self) -> None:
        """An Intel Mac: Cursor's `code` link and Homebrew share /usr/local/bin. Homebrew's cask stops at a `code` already
        there and takes VS Code out again (seen on the test Mac, 2026-11-28: "✗ VS Code: the install didn't give a 'code'
        command"), so the cask is installed without its link."""
        env = self.env("macos", self.MAC, real=("readlink",))
        link = self.tmp / "stubs" / "code"
        link.symlink_to(self.cursors_code())
        app = self.cask_brew(env)
        rc, out = self.run_sourced(env, self.MAIN, str(app))
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.logged("brew install"), ["brew install --cask --no-binaries visual-studio-code"], out)
        self.assertIn("  ✓ VS Code (installed)\n", out)
        self.assertEqual(os.readlink(link), str(self.cursors_code()), "Cursor's link is as it was")
        self.assertEqual([l for l in self.stub_log() if l.startswith("cursor-code")], [], "Cursor is never run")

    def test_mac_without_cursor_gets_homebrews_code_link_as_before(self) -> None:
        env = self.env("macos", self.MAC)
        app = self.cask_brew(env)
        rc, out = self.run_sourced(env, self.MAIN, str(app))
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.logged("brew install"), ["brew install --cask visual-studio-code"], out)
        self.assertIn("  ✓ VS Code (installed)\n", out)
        self.assertTrue((self.tmp / "stubs" / "code").exists(), "Homebrew's code link")

    def test_mac_dry_run_with_cursors_code_shows_the_cask_without_its_link(self) -> None:
        rc, out = self.run_pipe(self.cursor_first(self.env("macos", ("curl", "brew"))), "--dry-run")
        self.assertEqual(rc, 0, out)
        self.assertIn("brew install --cask --no-binaries visual-studio-code", out)
        self.assertIn("  – code on the PATH: your code command opens Cursor; left as it is\n", out)

    def test_cursors_code_is_passed_over_for_vscodes(self) -> None:
        rc, out = self.run_pipe(self.cursor_first(self.env("ubuntu", ALL_PRESENT)))
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ VS Code (already)", out)
        self.assertIn("The code command on your PATH opens Cursor; Agentic Works uses VS Code's own.", out)
        self.assertEqual([l for l in self.stub_log() if l.startswith("cursor-code")], [], "Cursor is never run")
        self.assertTrue(any(l.startswith("code --list-extensions") for l in self.stub_log()), "VS Code's own is asked")

    def test_only_cursor_there_installs_vscode(self) -> None:
        (self.installs / "code").write_text(STUB.format(name="code", extra=CODE))
        (self.installs / "code").chmod(0o755)
        rc, out = self.run_pipe(self.cursor_first(self.env("ubuntu", ("sudo", "apt-get", "curl", "gpg", "gh"))),
                                "--skip", "extension", "--skip", "companions")
        self.assertIn("  ✓ VS Code (installed)", out)
        self.assertEqual([l for l in self.stub_log() if l.startswith("cursor-code")], [], "Cursor is never run")

    def check_vscodes_command_is_asked(self, first: Path, stubs: tuple[str, ...] = MAC) -> None:
        """A Mac with the folder `first` ahead on the PATH."""
        env = self.env("macos", stubs)
        rc, out = self.run_sourced({**env, "PATH": f"{first}:{env['PATH']}"}, self.MAIN, "/no/such/code")
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.logged("the app itself"), [], out)
        self.assertIn("  ✓ VS Code (already)\n", out)
        self.assertTrue(any(l.startswith("code --list-extensions") for l in self.stub_log()), out)

    def test_vscodes_app_itself_is_never_run_for_its_command(self) -> None:
        self.check_vscodes_command_is_asked(self.vscode_app()[0].parent)

    def test_a_link_to_vscodes_app_itself_isnt_run_for_its_command_either(self) -> None:
        links = self.tmp / "links"
        links.mkdir()
        (links / "code").symlink_to(self.vscode_app()[0])
        self.check_vscodes_command_is_asked(links)

    def test_vscodes_app_itself_is_known_however_the_path_spells_its_folder(self) -> None:
        self.check_vscodes_command_is_asked(self.vscode_app("contents/macos")[0].parent)

    def test_an_app_that_has_no_command_is_passed_over(self) -> None:
        program, command = self.vscode_app()
        command.unlink()
        self.check_vscodes_command_is_asked(program.parent, ALL_PRESENT)  # with another `code` after it

    def test_fresh_fedora_names_openssl3(self) -> None:
        (self.installs / "code").write_text(STUB.format(name="code", extra=CODE))
        rc, out = self.run_pipe(self.env("fedora", ("sudo", "dnf", "rpm", "curl", "gh"), RPM_MISSING="libssl.so.3"),
                                "--skip", "extension", "--skip", "companions")
        self.assertIn("  ✓ VS Code (installed, with OpenSSL 3 for VS Code's extension signature checks)", out)

        # Without the need: just "installed".
        self.log.write_text("")
        rc, out = self.run_pipe(self.env("fedora", ("sudo", "dnf", "rpm", "curl", "gh")),
                                "--skip", "extension", "--skip", "companions")
        self.assertIn("  ✓ VS Code (installed)\n", out)

    def test_install_that_gives_no_code_fails(self) -> None:
        rc, out = self.run_pipe(self.env("ubuntu", ("sudo", "apt-get", "curl", "gpg")))
        self.assertEqual(rc, 1, out)
        self.assertIn("  ✗ VS Code: ", out)
        installs = [line for line in self.stub_log() if line.startswith("sudo ") and "apt-get install -y code" in line]
        self.assertEqual(len(installs), 1, self.stub_log())


class TestPlatform(_Installer):
    def test_unsupported_os_exits_1(self) -> None:
        rc, out = self.run_pipe(self.env("windows", ALL_PRESENT))
        self.assertEqual(rc, 1, out)
        for name in ("macOS", "Ubuntu 22.04+", "Debian", "RHEL/Rocky 8 and 9", "Fedora"):
            self.assertIn(name, out)
        self.assertEqual(self.stub_log(), [])

    def test_os_release_mapping(self) -> None:
        cases = (
            ('ID=ubuntu\nVERSION_ID="24.04"\n', "ubuntu"),
            ('ID=ubuntu\nVERSION_ID="22.04"\n', "ubuntu"),
            ('ID=ubuntu\nVERSION_ID="20.04"\n', "unsupported"),
            ('ID=debian\nVERSION_ID="12"\n', "debian"),
            ('ID=linuxmint\nID_LIKE="ubuntu debian"\nVERSION_ID="21.3"\n', "debian"),
            ('ID=pop\nID_LIKE="ubuntu debian"\nVERSION_ID="22.04"\n', "debian"),
            ('ID="rocky"\nID_LIKE="rhel centos fedora"\nVERSION_ID="9.4"\n', "rhel"),
            ('ID="rhel"\nVERSION_ID="8.10"\n', "rhel"),
            ('ID="centos"\nID_LIKE="rhel fedora"\nVERSION_ID="7"\n', "unsupported"),
            ('ID=fedora\nVERSION_ID=41\n', "fedora"),
            ('ID=arch\n', "unsupported"),
        )
        release = self.tmp / "os-release"
        env = self.env("ubuntu", ())
        for text, want in cases:
            with self.subTest(release=text):
                release.write_text(text)
                rc, out = self.run_sourced(env, 'os_from_release "$1" || echo unsupported', str(release))
                self.assertEqual(out.strip().splitlines()[-1], want, out)

    def test_sudo_is_refused(self) -> None:
        """`sudo bash agentic-works-install.sh`: stop at Platform, before anything is installed as root for someone else."""
        rc, out = self.run_sourced(self.env("ubuntu", ALL_PRESENT, SUDO_USER="alice"), 'id() { echo 0; }; main')
        self.assertEqual(rc, 1, out)
        self.assertIn("  ✗ Platform: Run it without sudo: bash agentic-works-install.sh — it asks for your password when it "
                      "needs it.\n", out)
        self.assertEqual([mark.split(":")[0] for mark in self.marks(out)], ["✗ Platform"], out)
        self.assertRegex(out, r"\nDone: 0 ✓  0 –  1 ✗\n")
        self.assertEqual(self.stub_log(), [])

        # Root itself (a container, or sudo from root): runs as before.
        for extra in ({}, {"SUDO_USER": "root"}):
            with self.subTest(extra=extra):
                self.log.write_text("")
                rc, out = self.run_sourced(self.env("ubuntu", ALL_PRESENT, **extra), 'id() { echo 0; }; main')
                self.assertEqual(rc, 0, out)
                self.assertIn("  ✓ Platform (ubuntu, x86_64)", out)

    def test_platform_line(self) -> None:
        rc, out = self.run_pipe(self.env("fedora", ALL_PRESENT, AGENTIC_WORKS_INSTALL_FAKE_ARCH="aarch64"))
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ Platform (fedora, arm64)", out)


class TestPath(_Installer):
    """ensure_path: one marked block in the login profile, only when `code` isn't on the PATH already."""

    PROBE = ('MAC_CODE=$1; main --skip vscode --skip extension --skip companions --skip claude --skip git '
             '--skip github --skip homebrew')

    def mac_app(self) -> Path:
        code = self.tmp / "Applications" / "Visual Studio Code.app" / "Contents" / "Resources" / "app" / "bin" / "code"
        code.parent.mkdir(parents=True)
        code.write_text("#!/bin/sh\n")
        code.chmod(0o755)
        return code

    def test_path_block_once(self) -> None:
        code = self.mac_app()
        env = self.env("macos", ("brew",), SHELL="/bin/zsh")
        for run in (1, 2):
            rc, out = self.run_sourced(env, self.PROBE, str(code))
            self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ code on the PATH (.zprofile) (already)", out)
        text = (self.home / ".zprofile").read_text()
        self.assertEqual(text.count("# added by agentic-works-install"), 1, text)
        self.assertEqual(text.count("# end agentic-works-install"), 1, text)
        self.assertIn(str(code.parent), text)
        self.assertFalse((self.home / ".profile").exists())

        # The block works: a login shell reading it finds `code`.
        check = subprocess.run([shutil.which("bash"), "-c", f'PATH=/usr/bin:/bin; . "{self.home}/.zprofile"; '
                                'command -v code'], capture_output=True, timeout=30, check=False)
        self.assertEqual(check.stdout.decode().strip(), str(code), check)

    def test_homebrew_code_gets_brew_shellenv(self) -> None:
        env = self.env("macos", ("brew", "code"), SHELL="/bin/zsh")
        rc, out = self.run_sourced(env, 'ORIG_PATH=/usr/bin:/bin; main --skip vscode --skip claude --skip git --skip github --skip homebrew')
        self.assertEqual(rc, 0, out)
        text = (self.home / ".zprofile").read_text()
        self.assertIn(f'eval "$({self.tmp}/stubs/brew shellenv)"', text)

    HOMEBREW_BLOCK = ('# added by agentic-works-install: Homebrew\n[ -x /opt/homebrew/bin/brew ] && '
                      'eval "$(/opt/homebrew/bin/brew shellenv)"\n# end agentic-works-install\n')

    def test_homebrew_block_alone_does_not_count_as_the_path_block(self) -> None:
        code = self.mac_app()
        (self.home / ".zprofile").write_text(self.HOMEBREW_BLOCK)
        rc, out = self.run_sourced(self.env("macos", ("brew",), SHELL="/bin/zsh"), self.PROBE, str(code))
        self.assertEqual(rc, 0, out)
        self.assertNotIn("code on the PATH (.zprofile) (already)", out)
        text = (self.home / ".zprofile").read_text()
        self.assertTrue(text.startswith(self.HOMEBREW_BLOCK), text)
        self.assertEqual(text.splitlines().count("# added by agentic-works-install"), 1, text)
        self.assertIn(str(code.parent), text.split(self.HOMEBREW_BLOCK, 1)[1])

    def test_local_bin_goes_in_the_path_block_not_the_homebrew_block(self) -> None:
        path_block = '# added by agentic-works-install\nexport PATH="/opt/code/bin:$PATH"\n# end agentic-works-install\n'
        for name, text in (("homebrew first", self.HOMEBREW_BLOCK + path_block),
                           ("homebrew last", path_block + self.HOMEBREW_BLOCK)):
            with self.subTest(name):
                (self.home / ".profile").write_text(text)
                env = self.env("ubuntu", tuple(n for n in ALL_PRESENT if n != "claude"),
                               CURL_BODY='mkdir -p "$HOME/.local/bin"; : > "$HOME/.local/bin/claude"')
                rc, out = self.run_pipe(env)
                self.assertEqual(rc, 0, out)
                got = (self.home / ".profile").read_text()
                lines = got.splitlines()
                local = next(i for i, line in enumerate(lines) if "/.local/bin" in line)
                start = lines.index("# added by agentic-works-install")
                self.assertEqual(lines[start + 1], 'export PATH="/opt/code/bin:$PATH"', lines)
                self.assertEqual(local, start + 2, lines)
                self.assertEqual(lines[local + 1], "# end agentic-works-install", lines)
                self.assertEqual(len([l for l in lines if "/.local/bin" in l]), 1, got)
                (self.home / ".local" / "bin" / "claude").unlink()

    def test_code_on_the_path_leaves_the_profile_alone(self) -> None:
        # (--skip launcher: the launcher puts ~/.local/bin on the PATH, as the Claude step does)
        rc, out = self.run_pipe(self.env("ubuntu", ALL_PRESENT), "--skip", "launcher")
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ code on the PATH (already)", out)
        self.assertFalse((self.home / ".profile").exists())
        self.assertFalse((self.home / ".bash_profile").exists())

    CURSOR_LINE = "  – code on the PATH: your code command opens Cursor; left as it is\n"

    def test_a_code_that_opens_cursor_stays_the_code_on_the_path(self) -> None:
        """`code` opens Cursor (Sean, 2026-11-28: "most ppl use cursor"): VS Code's folder goes on the PATH neither for
        the run nor for new terminals, where it would come before Cursor's. VS Code's own is run by its full path."""
        code = self.mac_app()
        env = self.cursor_first(self.env("macos", ("brew",), SHELL="/bin/zsh"))
        rc, out = self.run_sourced(env, self.PROBE + "; type -p code", str(code))
        self.assertEqual(rc, 0, out)
        self.assertIn(self.CURSOR_LINE, out)
        self.assertEqual(out.splitlines()[-1], str(self.cursors_code()), "the run's own PATH is as it was")
        self.assertFalse((self.home / ".zprofile").exists(), "no block for new terminals")
        self.assertRegex(out, r"\nDone: \d+ ✓  \d+ –  0 ✗\n")

    def test_a_code_that_opens_cursor_is_said_on_every_run(self) -> None:
        """Agentic Works' block is in the profile from the Claude step (~/.local/bin): the line isn't "already" for that."""
        code = self.mac_app()
        block = '# added by agentic-works-install\nexport PATH="$HOME/.local/bin:$PATH"\n# end agentic-works-install\n'
        (self.home / ".zprofile").write_text(block)
        env = self.cursor_first(self.env("macos", ("brew",), SHELL="/bin/zsh"))
        rc, out = self.run_sourced(env, self.PROBE, str(code))
        self.assertEqual(rc, 0, out)
        self.assertIn(self.CURSOR_LINE, out)
        self.assertEqual((self.home / ".zprofile").read_text(), block)

    def test_cursors_code_after_vscodes_changes_nothing(self) -> None:
        """`code` opens VS Code, with a Cursor `code` further down the PATH: as without Cursor."""
        env = self.env("ubuntu", ALL_PRESENT)
        env["PATH"] = f"{env['PATH']}:{self.cursors_code().parent}"
        rc, out = self.run_pipe(env)
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ code on the PATH (already)", out)
        self.assertNotIn("Cursor", out)

    # `code` is VS Code's app itself: the command inside that app goes first in new terminals, whatever the login
    # profile and the PATH hold already. What runs after the profile, such as ~/.zshrc, can still put the app first
    # again: the step says what to do then.
    APP_LINE = "      Your code command is VS Code's app itself: "

    def app_first(self) -> tuple[dict[str, str], Path, Path]:
        """A Mac where `code` is VS Code's app itself: the environment, the app's folder on the PATH, the command."""
        program, command = self.vscode_app()
        env = self.env("macos", ("brew",), SHELL="/bin/zsh")
        return {**env, "PATH": f"{program.parent}:{env['PATH']}"}, program.parent, command.resolve()

    def code_of_a_new_terminal(self, *path: Path) -> str:
        """What `code` is once a login shell has read the profile, the folders of `path` first on its PATH before."""
        login = f'PATH="{":".join(map(str, path))}:/usr/bin:/bin"; . "{self.home}/.zprofile"; command -v code'
        check = subprocess.run([shutil.which("bash"), "-c", login], capture_output=True, timeout=30, check=False)
        return check.stdout.decode().strip()

    def test_new_terminals_get_vscodes_command_where_code_is_its_app_itself(self) -> None:
        env, folder, command = self.app_first()
        rc, out = self.run_sourced(env, self.PROBE + "; type -p code", "/no/such/code")
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ code on the PATH (.zprofile)\n", out)
        self.assertEqual(out.splitlines()[-1], str(command), "the run's own PATH")
        self.assertEqual(self.code_of_a_new_terminal(folder), str(command))

    def test_a_code_that_is_vscodes_app_itself_is_said_on_every_run(self) -> None:
        env, folder, _ = self.app_first()
        for mark in ("(.zprofile)", "(.zprofile) (already)"):
            rc, out = self.run_sourced(env, self.PROBE, "/no/such/code")
            self.assertEqual(rc, 0, out)
            self.assertIn(f"{self.APP_LINE}{folder}/code\n", out)
            self.assertIn("take that code off your PATH", out)
            said = [line for line in self.marks(out) if "code on the PATH" in line]
            self.assertEqual(said, [f"✓ code on the PATH {mark}"], "the step ends once")
        self.assertEqual((self.home / ".zprofile").read_text().count("export PATH"), 1, "one line, also after two runs")

    def test_a_link_to_vscodes_command_inside_its_app_isnt_the_app_itself(self) -> None:
        """Most Macs' `code`: what Homebrew links, and VS Code's own "Install 'code' command in PATH"."""
        links = self.tmp / "links"
        links.mkdir()
        (links / "code").symlink_to(self.vscode_app()[1])
        env = self.env("macos", ("brew",), SHELL="/bin/zsh")
        rc, out = self.run_sourced({**env, "PATH": f"{links}:{env['PATH']}"}, self.PROBE, "/no/such/code")
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ code on the PATH (already)\n", out)
        self.assertNotIn("app itself", out)
        self.assertFalse((self.home / ".zprofile").exists())

    def test_a_code_that_opens_cursor_stays_first_where_vscodes_app_itself_comes_after_it(self) -> None:
        rc, out = self.run_sourced(self.cursor_first(self.app_first()[0]), self.PROBE, "/no/such/code")
        self.assertEqual(rc, 0, out)
        self.assertIn(self.CURSOR_LINE, out)
        self.assertNotIn("app itself", out)
        self.assertFalse((self.home / ".zprofile").exists())

    def test_vscodes_command_goes_first_where_the_block_is_there_already(self) -> None:
        """Agentic Works' block is in the profile from the Claude step (~/.local/bin)."""
        env, folder, command = self.app_first()
        local = 'export PATH="$HOME/.local/bin:$PATH"\n'
        (self.home / ".zprofile").write_text(f"# added by agentic-works-install\n{local}# end agentic-works-install\n")
        rc, out = self.run_sourced(env, self.PROBE, "/no/such/code")
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.code_of_a_new_terminal(folder), str(command))
        text = (self.home / ".zprofile").read_text()
        self.assertIn(local, text)
        self.assertEqual(text.count("# added by agentic-works-install"), 1, text)

    def test_vscodes_command_goes_first_where_its_folder_is_on_the_path_after_the_apps(self) -> None:
        env, folder, command = self.app_first()
        rc, out = self.run_sourced({**env, "PATH": f"{env['PATH']}:{command.parent}"}, self.PROBE, "/no/such/code")
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.code_of_a_new_terminal(folder, command.parent), str(command))

    def test_vscodes_command_goes_first_where_the_line_for_it_is_commented_out(self) -> None:
        env, folder, command = self.app_first()
        (self.home / ".zprofile").write_text(f'# export PATH="{command.parent}:$PATH"\n')
        rc, out = self.run_sourced(env, self.PROBE, "/no/such/code")
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.code_of_a_new_terminal(folder), str(command))

    def test_an_app_that_has_no_command_puts_nothing_on_the_path(self) -> None:
        env, _, command = self.app_first()
        command.unlink()
        rc, out = self.run_sourced(env, self.PROBE, "/no/such/code")
        self.assertEqual(rc, 0, out)
        self.assertIn("  – code on the PATH: VS Code isn't installed\n", out)
        self.assertFalse((self.home / ".zprofile").exists())

    def test_a_dry_run_only_shows_the_line_that_puts_vscodes_command_first(self) -> None:
        env, _, command = self.app_first()
        rc, out = self.run_sourced(env, self.PROBE + " --dry-run", "/no/such/code")
        self.assertEqual(rc, 0, out)
        self.assertIn(f'      export PATH="{command.parent}:$PATH"\n', out)
        self.assertFalse((self.home / ".zprofile").exists())

    def test_a_profile_that_cant_be_written_is_said_where_code_is_vscodes_app_itself(self) -> None:
        (self.home / ".zprofile").mkdir()
        rc, out = self.run_sourced(self.app_first()[0], self.PROBE, "/no/such/code")
        self.assertEqual(rc, 1, out)
        self.assertIn(f"  ✗ code on the PATH: couldn't write {self.home}/.zprofile\n", out)

    def test_bash_profile_when_there(self) -> None:
        code = self.mac_app()
        (self.home / ".bash_profile").write_text("# mine\n")
        rc, out = self.run_sourced(self.env("macos", ("brew",)), self.PROBE, str(code))
        self.assertEqual(rc, 0, out)
        self.assertIn("# added by agentic-works-install", (self.home / ".bash_profile").read_text())
        self.assertFalse((self.home / ".profile").exists())


class TestFlags(_Installer):
    def test_checklist_lines_when_piped(self) -> None:
        rc, out = self.run_pipe(self.env("ubuntu", ALL_PRESENT))
        self.assertEqual(rc, 0, out)
        self.assertNotIn("\r", out)
        self.assertIsNone(ANSI.search(out), out)
        lines = [line for line in out.splitlines() if line.startswith("  ") and not line.startswith("      ")]
        marks = [line for line in lines if MARK_LINE.match(line)]
        self.assertGreaterEqual(len(marks), 3, out)
        self.assertEqual(len(lines), 2 * len(marks), out)
        for begin, end in zip(lines[::2], lines[1::2]):
            self.assertTrue(begin.startswith("  … "), out)
            self.assertTrue(end[4:].startswith(begin[4:]), (begin, end))
        self.assertEqual([mark.split(" (")[0] for mark in self.marks(out)],
                         ["✓ Platform", "✓ VS Code", "✓ code on the PATH", "✓ Agentic Works", "✓ Launcher", "✓ Companions", "✓ Claude Code CLI",
                          "✓ git", "✓ Skill packs", "✓ GitHub", "✓ Settings", "✓ Icons"], out)
        self.assertRegex(out, r"\nDone: 12 ✓  0 –  0 ✗\n")

    def test_skip_marks_the_step(self) -> None:
        rc, out = self.run_pipe(self.env("ubuntu", ("sudo", "apt-get")), "--skip", "vscode", "--dry-run")
        self.assertEqual(rc, 0, out)
        self.assertIn("  – VS Code: skipped (--skip vscode)", out)
        self.assertNotIn("apt-get install -y code", out)

    def test_every_step_name_and_flag_is_accepted(self) -> None:
        names = "vscode path launcher profile standalone extension companions claude git skillpacks github homebrew settings icons open".split()
        skips = tuple(arg for name in names for arg in ("--skip", name))
        for os_name in ("ubuntu", "macos"):
            with self.subTest(os=os_name):
                rc, out = self.run_pipe(self.env(os_name, ALL_PRESENT), "--yes", "--no-open", *skips)
                self.assertEqual(rc, 0, out)
                # Some steps have no line: open, and those of the other system. launcher runs after extension.
                said = [name for name in re.findall(r"\(--skip (\w+)\)", out) if name != "launcher"]
                self.assertEqual(said, [name for name in names if name in said], "the names, in the order the steps run")
                self.assertIn("skillpacks", said, out)

    def test_unknown_skip_name_is_refused(self) -> None:
        rc, out = self.run_pipe(self.env("macos", ALL_PRESENT), "--skip", "nonsense")
        self.assertEqual(rc, 2, out)
        self.assertIn("nonsense", out)

    def test_teams_app_shape_is_checked(self) -> None:
        for args in (("--teams-app",), ("--teams-app", "x:y"), ("--teams-app", "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d"),
                     ("--teams-app", "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d:not a domain")):
            with self.subTest(args):
                self.log.write_text("")
                rc, out = self.run_pipe(self.env("macos", ALL_PRESENT), *args)
                self.assertEqual(rc, 2, out)
                self.assertIn("--teams-app", out)
                self.assertEqual(self.stub_log(), [], "nothing run")

    def test_help(self) -> None:
        rc, out = self.run_pipe(self.env("macos", ALL_PRESENT), "--help")
        self.assertEqual(rc, 0, out)
        for text in ("--dry-run", "--skip", "--yes", "--no-open", "--teams-app <clientId>:<tenant>", "--profile <name>",
                     "vscode path launcher profile standalone extension companions claude git skillpacks github homebrew settings icons open"):
            self.assertIn(text, out)
        self.assertEqual(self.stub_log(), [])


class TestBash32(_Installer):
    """The --dry-run ubuntu case under bash 3.2, in the bash:3.2 container."""

    @classmethod
    def setUpClass(cls) -> None:
        why = _why_not()
        if why:
            raise unittest.SkipTest(f"bash 3.2 container unavailable: {why}")

    def test_bash32(self) -> None:
        stubs = self.tmp / "stubs"
        _write_stubs(stubs, ("sudo", "apt-get", "python3"))
        cmd = ["docker", "run", "--rm", "-i", "-v", f"{self.script.parent}:/s:ro", "-v", f"{stubs}:/stubs:ro"]
        for name, value in {
            "HOME": "/tmp/h",
            "PATH": "/stubs:/usr/local/bin:/usr/bin:/bin",
            "STUB_LOG": "/tmp/stub.log",
            "AGENTIC_WORKS_INSTALL_FAKE_OS": "ubuntu",
            "AGENTIC_WORKS_INSTALL_HELPER": "/s/agentic-works-install-helper",
        }.items():
            cmd += ["-e", f"{name}={value}"]
        script = 'mkdir -p /tmp/h; echo "bash=$BASH_VERSION"; bash /s/agentic-works-install.sh --dry-run; echo "rc=$?"'
        cmd += [IMAGE, "bash", "-c", script]
        result = subprocess.run(cmd, capture_output=True, timeout=120, check=False, stdin=subprocess.DEVNULL)
        out = (result.stdout + result.stderr).decode()
        self.assertIn("bash=3.2", out)
        self.assertIn("rc=0", out)
        for bad in ("unbound variable", "syntax error", "bad substitution", "command not found"):
            self.assertNotIn(bad, out)
        self.assertIn("apt-get install -y code", out)
        self.assertIn("--install-extension", out)
        self.assertIn("apt-get install -y gh", out)
        self.assertIn("apt-get install -y git", out)
        self.assertIn("https://claude.ai/install.sh", out)
        self.assertIn("$ python3 /s/agentic-works-install-helper vscode-layout", out)
        self.assertRegex(out, r"\nDone: 12 ✓  0 –  0 ✗\n")


class TestPython36(unittest.TestCase):
    """The helper's tests under Python 3.6, RHEL 8's python3, in the python:3.6-slim container."""

    PY36 = "python:3.6-slim"

    @classmethod
    def setUpClass(cls) -> None:
        why = _why_not(cls.PY36)
        if why:
            raise unittest.SkipTest(f"Python 3.6 container unavailable: {why}")

    def test_helper_suite_on_python36(self) -> None:
        cmd = ["docker", "run", "--rm", "-v", f"{HERE.parent}:/w/installer:ro", "-w", "/w",
               "-e", "PYTHONDONTWRITEBYTECODE=1", self.PY36,
               "sh", "-c", 'python3 --version; python3 -m unittest installer/test/test_helper.py; echo "rc=$?"']
        result = subprocess.run(cmd, capture_output=True, timeout=300, check=False, stdin=subprocess.DEVNULL)
        out = (result.stdout + result.stderr).decode()
        self.assertIn("Python 3.6", out)
        self.assertIn("rc=0", out, out)
        self.assertRegex(out, r"\nOK\b", out)


class _Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args: object) -> None:  # keep the test output clean
        pass


class _Served(_Installer):
    """A local HTTP server for the .vsix downloads: good.vsix (matches SHA), bad.vsix (doesn't); others 404."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.served = Path(tempfile.mkdtemp(prefix="agentic-works-install-served-"))
        (cls.served / "good.vsix").write_bytes(VSIX)
        (cls.served / "bad.vsix").write_bytes(VSIX + b"!")
        handler = functools.partial(_Quiet, directory=str(cls.served))
        cls.server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        threading.Thread(target=cls.server.serve_forever, daemon=True).start()
        cls.url = f"http://127.0.0.1:{cls.server.server_address[1]}"

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()
        shutil.rmtree(cls.served, ignore_errors=True)

    STUBS = ("code", "sudo", "gh", "git", "claude")

    def served_env(self, path: str = "good.vsix", **extra: str) -> dict[str, str]:
        """ubuntu, VS Code and gh in place, the real curl, the .vsix from the local server."""
        return self.env("ubuntu", self.STUBS, real=("curl",), AGENTIC_WORKS_INSTALL_VSIX_URL=f"{self.url}/{path}", **extra)

    def vsix_installs(self) -> list[str]:
        return [line for line in self.logged("--install-extension") if line.endswith(".vsix")]


class TestOwnVSCode(_Served):
    """On Linux, Agentic Works' own VS Code (note 811): every `code` call carries its three folders, under
    ${XDG_DATA_HOME:-~/.local/share}/agentic-works/<slug>; the user's own VS Code is never called."""

    def own_env(self, **extra: str) -> dict[str, str]:
        extra.setdefault("CODE_EXTENSIONS", "")
        return self.env("ubuntu", self.STUBS + ("python3",), real=("curl",),
                        AGENTIC_WORKS_INSTALL_VSIX_URL=f"{self.url}/good.vsix", **extra)

    def folders(self, root: Path) -> str:
        return f"--user-data-dir {root}/data --extensions-dir {root}/extensions --shared-data-dir {root}/shared"

    def code_calls(self) -> list[str]:
        return [line for line in self.raw_log() if line.startswith("code ")]

    def assert_all_own(self, root: Path) -> None:
        calls = self.code_calls()
        self.assertTrue(calls, self.stub_log())
        for call in calls:
            self.assertTrue(call.startswith("code " + self.folders(root)), call)

    def test_slug(self) -> None:
        for name, slug in (("Agentic Works", "agentic-works"), ("Acme Works", "acme-works"), ("  A.B_c  ", "a-b-c")):
            with self.subTest(name=name):
                rc, out = self.run_sourced(self.own_env(), 'slug_of "$1"', name)
                self.assertEqual((rc, out), (0, slug + "\n"))

    def test_every_code_call_has_the_three_folders(self) -> None:
        rc, out = self.run_pipe(self.own_env(), "--no-open")
        self.assertEqual(rc, 0, out)
        self.assert_all_own(self.home / ".local" / "share" / "agentic-works" / "agentic-works")

    def test_name_sets_the_folders(self) -> None:
        rc, out = self.run_pipe(self.own_env(), "--no-open", "--name", "Acme Works")
        self.assertEqual(rc, 0, out)
        self.assert_all_own(self.home / ".local" / "share" / "agentic-works" / "acme-works")

    def test_xdg_data_home(self) -> None:
        rc, out = self.run_pipe(self.own_env(XDG_DATA_HOME=str(self.tmp / "xdg")), "--no-open")
        self.assertEqual(rc, 0, out)
        self.assert_all_own(self.tmp / "xdg" / "agentic-works" / "agentic-works")

    def test_helper_gets_the_folders(self) -> None:
        rc, out = self.run_pipe(self.own_env(), "--no-open")
        self.assertEqual(rc, 0, out)
        root = self.home / ".local" / "share" / "agentic-works" / "agentic-works"
        self.assertIn(f"user-dir {root}/data/User", self.stub_log())
        self.assertIn(f"extensions-dir {root}/extensions", self.stub_log())

    def test_no_bare_code_call_in_the_source(self) -> None:
        # "$CODE" is run only inside code_cmd; elsewhere it may only be named (find_code sets it, messages show it)
        allowed = ("code_argv", "find_code", "is_cursor", "launcher_text")
        bad, func = [], ""
        for n, line in enumerate(SCRIPT.read_text().splitlines(), 1):
            m = re.match(r"^([a-z_]+)\(\) \{", line)
            if m:
                func = m.group(1)
            code = line.split("  #")[0]
            if '"$CODE"' in code and func not in allowed and not re.search(r"printf|step_say|CODE=|dirname", code):
                bad.append(f"{n}: {line.strip()}")
        self.assertEqual(bad, [])

    def test_profile_refused_on_linux(self) -> None:
        rc, out = self.run_pipe(self.own_env(), "--profile", "X")
        self.assertEqual(rc, 2, out)
        self.assertIn("--profile is gone on Linux: Agentic Works has a VS Code of its own; update the command that ran this", out)
        self.assertEqual(self.raw_log(), [])

    def test_linux_has_no_profile_or_standalone_line(self) -> None:
        rc, out = self.run_pipe(self.own_env(CODE_EXTENSIONS="seanahn.perch@0.9.0"), "--no-open")
        self.assertEqual(rc, 0, out)
        self.assertEqual([m for m in self.marks(out) if m[2:].startswith(("Profile", "Standalone"))], [], out)
        self.assertEqual(self.logged("--uninstall-extension"), [])
        for step in ("profile", "standalone"):  # old callers' --skip still parses
            rc, out = self.run_pipe(self.own_env(), "--no-open", "--skip", step)
            self.assertEqual(rc, 0, out)

    RELOAD = f"Reload Agentic Works' windows to use Agentic Works {VERSION}."

    def upgrade_env(self, running: str, **extra: str) -> dict[str, str]:
        count = self.tmp / "vscode-open"
        count.write_text("9")  # pgrep: the user's own VS Code runs
        return self.own_env(CODE_EXTENSIONS=("seanahn.perch@0.9.0 agenticworks.agentic-works@1.0.0 " +
                                             " ".join(f"{c}@1.0.0" for c in COMPANIONS)),
                            VSCODE_OPEN_COUNT=str(count), PY_RUNNING_RC=running,
                            AGENTIC_WORKS_INSTALL_TTY=self.tty("", ""), **extra)

    def test_user_vscode_running_is_not_ours(self) -> None:
        env = self.upgrade_env("2")
        env["PATH"] = self._path(self.STUBS + ("python3", "pgrep"), ("curl",))
        rc, out = self.run_pipe(env, "--no-open")
        self.assertEqual(rc, 0, out)
        self.assertNotIn("Reload", out)
        self.assertNotIn("Close its local windows", out)
        self.assertEqual(self.logged("pgrep"), [])

    def test_reload_when_ours_runs(self) -> None:
        rc, out = self.run_pipe(self.upgrade_env("0"), "--no-open")
        self.assertEqual(rc, 0, out)
        self.assertIn(f"✓ Agentic Works (upgraded from 1.0.0 to {VERSION})", out)
        self.assertIn(self.RELOAD, out)
        self.assertIn(f"python3 {HELPER} vscode-running --code-version 1.129.1", self.stub_log())

    QUIT = f"Quit Acme Works and start it again, to use Agentic Works {VERSION} with its windows under its own icon in the dock."

    def test_quit_and_start_again_when_its_launcher_is_from_before_the_dock(self) -> None:
        """The dock (note 811): a VS Code that a launcher from before it started keeps VS Code's window class until it
        is started again; a reload isn't enough. The line names the app to quit."""
        name = ("--name", "Acme Works")
        rc, out = self.run_pipe(self.own_env(), "--no-open", *name)
        self.assertEqual(rc, 0, out)
        launcher = self.launcher("acme-works")
        old = "".join(l for l in launcher.read_text().splitlines(keepends=True) if "SNAP_INSTANCE_NAME" not in l)
        for running, said in (("0", True), ("2", False)):
            with self.subTest(running=running):
                launcher.write_text(old)
                rc, out = self.run_pipe(self.upgrade_env(running), "--no-open", *name)
                self.assertEqual(rc, 0, out)
                self.assertEqual(self.QUIT in out, said, out)
                self.assertNotIn(self.RELOAD, out)
        # its launcher already names its windows: a reload, as before
        rc, out = self.run_pipe(self.upgrade_env("0"), "--no-open", *name)
        self.assertEqual(rc, 0, out)
        self.assertNotIn(self.QUIT, out)
        self.assertIn(self.RELOAD, out)

    def test_no_quit_line_when_the_new_launcher_could_not_be_written(self) -> None:
        """The quit line promises the dock after a restart: only once the launcher that gives it is written."""
        name = ("--name", "Acme Works")
        rc, out = self.run_pipe(self.own_env(), "--no-open", *name)
        self.assertEqual(rc, 0, out)
        launcher = self.launcher("acme-works")
        launcher.write_text("".join(l for l in launcher.read_text().splitlines(keepends=True)
                                    if "SNAP_INSTANCE_NAME" not in l))
        launcher.chmod(0o555)  # it can't be written
        try:
            rc, out = self.run_pipe(self.upgrade_env("0"), "--no-open", *name)
        finally:
            launcher.chmod(0o755)
        self.assertEqual(rc, 1, out)
        self.assertIn(f"couldn't write {launcher}", out)
        self.assertNotIn(self.QUIT, out)

    # ---- the launcher step (Task 3 of note 811's Linux build)

    PNG = b"\x89PNG\r\n\x1a\n fake"

    def own_root(self, slug: str = "agentic-works") -> Path:
        return self.home / ".local" / "share" / "agentic-works" / slug

    def launcher(self, slug: str = "agentic-works") -> Path:
        return self.home / ".local" / "bin" / slug

    def desktop(self, slug: str = "agentic-works") -> Path:
        return self.home / ".local" / "share" / "applications" / f"{slug}.desktop"

    def run_launcher(self, env: dict[str, str], *args: str, slug: str = "agentic-works") -> tuple[int, str]:
        result = subprocess.run([str(self.launcher(slug)), *args], env=env, stdin=subprocess.DEVNULL,
                                capture_output=True, timeout=30, check=False)
        return result.returncode, (result.stdout + result.stderr).decode()

    def test_writes_launcher_and_desktop_entry(self) -> None:
        rc, out = self.run_pipe(self.own_env(), "--no-open", "--name", "Acme Works")
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ Launcher (acme-works and its icon)", out)
        launcher = self.launcher("acme-works")
        self.assertTrue(os.access(launcher, os.X_OK))
        self.assertEqual(launcher.stat().st_mode & 0o777, 0o755)
        entry = self.desktop("acme-works").read_text().splitlines()
        self.assertEqual(entry[0], "[Desktop Entry]")
        for line in ("Type=Application", "Name=Acme Works", f'Exec="{launcher}" %F', "Icon=vscode",
                     "Terminal=false", "Categories=Development;IDE;"):
            self.assertIn(line, entry)
        lines = out.splitlines()
        self.assertLess(_index(lines, "✓ Agentic Works"), _index(lines, "✓ Launcher"))

    def test_launcher_names_its_windows(self) -> None:
        """The dock (note 811): the launcher starts VS Code with SNAP_INSTANCE_NAME, its slug, so VS Code names its
        windows' class <slug>_code; one already set (another launcher's, say) is replaced."""
        rc, out = self.run_pipe(self.own_env(), "--no-open", "--name", "Acme Works")
        self.assertEqual(rc, 0, out)
        envs = (self.own_env(), self.own_env(SNAP_INSTANCE_NAME="other-works"))  # each writes the stubs again: first
        (self.tmp / "stubs" / "code").write_text('#!/bin/sh\nprintf "%s\\n" "code ${SNAP_INSTANCE_NAME-unset}" >> "$STUB_LOG"\n')
        self.log.write_text("")
        for env in envs:
            rc, out = self.run_launcher(env, "x", slug="acme-works")
            self.assertEqual(rc, 0, out)
        self.assertEqual(self.raw_log(), ["code acme-works", "code acme-works"])

    def test_desktop_entry_claims_its_windows(self) -> None:
        """The dock (note 811): GNOME's dock shows a window under the desktop entry whose StartupWMClass is the window's
        class, so its windows show under its icon, apart from the user's own VS Code's."""
        rc, out = self.run_pipe(self.own_env(), "--no-open", "--name", "Acme Works")
        self.assertEqual(rc, 0, out)
        self.assertIn("StartupWMClass=acme-works_code", self.desktop("acme-works").read_text().splitlines())

    def test_print_folders(self) -> None:
        rc, out = self.run_pipe(self.own_env(), "--no-open")
        self.assertEqual(rc, 0, out)
        root = self.own_root()
        rc, out = self.run_launcher(self.own_env(), "--print-folders")
        self.assertEqual((rc, out), (0, f"data={root}/data\nextensions={root}/extensions\nshared={root}/shared\n"))

    def test_launcher_passes_arguments(self) -> None:
        rc, out = self.run_pipe(self.own_env(), "--no-open")
        self.assertEqual(rc, 0, out)
        self.log.write_text("")
        rc, out = self.run_launcher(self.own_env(), "-r", "/x y")
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.raw_log(), [f"code {self.folders(self.own_root())} -r /x y"])

    def test_launcher_finds_code_again(self) -> None:
        env = self.own_env()
        rc, out = self.run_pipe(env, "--no-open")
        self.assertEqual(rc, 0, out)
        (self.tmp / "stubs" / "code").unlink()  # VS Code gone from where the launcher was written with it
        self.log.write_text("")
        again = self.tmp / "again"
        again.mkdir()
        (again / "code").write_text(STUB.format(name="code-again", extra=""))
        (again / "code").chmod(0o755)
        cursor = self.cursor_first({**env, "PATH": f"{again}:{env['PATH']}"})
        rc, out = self.run_launcher(cursor, "x")
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.raw_log(), [f"code-again {self.folders(self.own_root())} x"])  # not Cursor's
        (again / "code").unlink()
        rc, out = self.run_launcher(cursor, "x")
        self.assertEqual(rc, 1, out)
        self.assertIn("VS Code isn't installed; install it from https://code.visualstudio.com/download", out)

    def test_code_in_its_terminal_is_its_own(self) -> None:
        """`code` in Agentic Works' terminals: <root>/bin/code, first on their PATH (the settings step), is the launcher."""
        env = self.own_env()
        rc, out = self.run_pipe(env, "--no-open")
        self.assertEqual(rc, 0, out)
        shim = self.own_root() / "bin" / "code"
        self.assertIn(f"terminal-bin {shim.parent}", self.stub_log())
        self.log.write_text("")
        result = subprocess.run([str(shim), "x"], env=env, stdin=subprocess.DEVNULL, capture_output=True,
                                timeout=30, check=False)
        self.assertEqual(result.returncode, 0, result)
        self.assertEqual(self.raw_log(), [f"code {self.folders(self.own_root())} x"])
        # VS Code gone: the launcher, run as that `code` and first on the PATH, never finds itself
        (self.tmp / "stubs" / "code").unlink()
        result = subprocess.run([str(shim), "x"], env={**env, "PATH": f"{shim.parent}:{env['PATH']}"},
                                stdin=subprocess.DEVNULL, capture_output=True, timeout=30, check=False)
        self.assertEqual(result.returncode, 1, result)
        self.assertIn(b"VS Code isn't installed", result.stderr)

    def test_rerun_from_its_own_terminal(self) -> None:
        """Rerun where <root>/bin is first on the PATH (its own terminal): the launcher keeps VS Code's own `code`."""
        env = self.own_env()
        rc, out = self.run_pipe(env, "--no-open")
        self.assertEqual(rc, 0, out)
        written = self.launcher().read_text()
        shim = self.own_root() / "bin"
        rc, out = self.run_pipe({**env, "PATH": f"{shim}:{env['PATH']}"}, "--no-open")
        self.assertEqual(rc, 0, out)
        self.assertNotIn(f"code={shim}/code", self.launcher().read_text())
        self.assertEqual(self.launcher().read_text(), written)
        self.assertIn("  ✓ Launcher (already)", out)

    def test_launcher_never_replaces_another_command(self) -> None:
        mine = "#!/bin/sh\necho mine\n"
        other = self.launcher("acme-works")
        other.parent.mkdir(parents=True)
        other.write_text(mine)
        rc, out = self.run_pipe(self.own_env(), "--no-open", "--name", "Acme Works")
        self.assertEqual(rc, 1, out)
        self.assertIn(f"  ✗ Launcher: {other} is another command; run the installer with another --name", out)
        self.assertEqual(other.read_text(), mine)

    # ---- the company's mark on the AI activity bar, put in by the launcher as it starts VS Code (note 811)

    BIRD = "<svg>the bird, as shipped</svg>\n"
    MARK = "<svg>the company's mark</svg>\n"

    def company_mark(self) -> None:
        """A company file naming icons.ai, as a company's installer writes it before this one runs."""
        folder = self.home / ".config" / "agentic-works"
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "mark.svg").write_text(self.MARK)
        (folder / "company.json").write_text(json.dumps({"name": "Example", "icons": {"ai": "mark.svg"}}))

    def ai_icons(self, *versions: str) -> list[Path]:
        """Agentic Works installed in its own extensions folder, each with the bird as its AI icon, as a .vsix has it."""
        icons = []
        for version in versions:
            media = self.own_root() / "extensions" / f"agenticworks.agentic-works-{version}" / "parts" / "agents" / "media"
            media.mkdir(parents=True)
            (media / "ai.svg").write_text(self.BIRD)
            icons.append(media / "ai.svg")
        return icons

    def test_launcher_step_keeps_the_helper(self) -> None:
        """The launcher runs the helper's ai-icon as it starts VS Code: the launcher step keeps a copy of the helper in
        its folder, written again when it differs."""
        rc, out = self.run_pipe(self.own_env(), "--no-open")
        self.assertEqual(rc, 0, out)
        kept = self.own_root() / "agentic-works-install-helper"
        self.assertEqual(kept.read_bytes(), HELPER.read_bytes())
        kept.write_text("an older helper")
        rc, out = self.run_pipe(self.own_env(), "--no-open")
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ Launcher (agentic-works and its icon)", out)
        self.assertEqual(kept.read_bytes(), HELPER.read_bytes())
        rc, out = self.run_pipe(self.own_env(), "--no-open")
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ Launcher (already)", out)

    def test_launcher_puts_the_mark_in_before_vscode(self) -> None:
        """With a company file, the launcher runs the kept helper's ai-icon on its own extensions folder before it
        starts VS Code, and says nothing of it; with none, or for --print-folders, it runs no python3."""
        rc, out = self.run_pipe(self.own_env(), "--no-open")
        self.assertEqual(rc, 0, out)
        root = self.own_root()
        self.log.write_text("")
        rc, out = self.run_launcher(self.own_env(), "x")
        self.assertEqual((rc, out, self.raw_log()), (0, "", [f"code {self.folders(root)} x"]))
        self.company_mark()
        self.log.write_text("")
        rc, out = self.run_launcher(self.own_env(PY_AI_ICON_OUT="the company's mark, mark.svg"), "x")
        self.assertEqual((rc, out), (0, ""))
        self.assertEqual(self.raw_log(), [f"python3 {root}/agentic-works-install-helper ai-icon",
                                          f"extensions-dir {root}/extensions", f"code {self.folders(root)} x"])
        self.log.write_text("")
        rc, out = self.run_launcher(self.own_env(), "--print-folders")
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.raw_log(), [])

    def test_first_window_reads_the_mark(self) -> None:
        """A hand install (`<slug> --install-extension … --force` with its VS Code closed) puts the bird back; the next
        start through the launcher copies the company's mark over each installed Agentic Works' AI icon before VS Code
        reads it. The real helper, kept by the launcher step, on the real python3."""
        rc, out = self.run_pipe(self.own_env(), "--no-open")
        self.assertEqual(rc, 0, out)
        self.company_mark()
        icons = self.ai_icons("1.1.36", "1.1.37")
        env = self.env("ubuntu", self.STUBS, real=("python3",))
        # code notes the AI icon that its window would read as it starts
        (self.tmp / "stubs" / "code").write_text(f'#!/bin/sh\nprintf "code reads %s\\n" "$(cat {icons[1]})" >> "$STUB_LOG"\n')
        self.log.write_text("")
        rc, out = self.run_launcher(env, "x")
        self.assertEqual((rc, out), (0, ""))
        self.assertEqual(self.raw_log(), ["code reads " + self.MARK.strip()])
        self.assertEqual([icon.read_text() for icon in icons], [self.MARK, self.MARK])

    def test_launcher_starts_vscode_whatever_the_icon_step_does(self) -> None:
        """The icon step never keeps VS Code from starting and prints nothing: a helper that fails, no python3, no kept
        helper."""
        rc, out = self.run_pipe(self.own_env(), "--no-open")
        self.assertEqual(rc, 0, out)
        self.company_mark()
        root = self.own_root()
        for case in ("the helper fails", "no python3", "no kept helper"):
            with self.subTest(case=case):
                if case == "the helper fails":
                    env = self.own_env(PY_AI_ICON_OUT="Traceback (most recent call last):", PY_AI_ICON_RC="1")
                elif case == "no python3":
                    env = self.env("ubuntu", self.STUBS)
                else:
                    env = self.own_env()
                    (root / "agentic-works-install-helper").unlink()
                self.log.write_text("")
                rc, out = self.run_launcher(env, "x")
                self.assertEqual((rc, out), (0, ""))
                self.assertEqual(self.raw_log()[-1:], [f"code {self.folders(root)} x"])
                self.assertEqual(bool(self.logged("python3")), case == "the helper fails")

    def test_icon_from_flag_and_from_extension(self) -> None:
        icon = self.tmp / "mine.png"
        icon.write_bytes(self.PNG)
        rc, out = self.run_pipe(self.own_env(), "--no-open", "--icon", str(icon))
        self.assertEqual(rc, 0, out)
        self.assertEqual((self.own_root() / "icon.png").read_bytes(), self.PNG)
        self.assertIn(f"Icon={self.own_root()}/icon.png", self.desktop().read_text().splitlines())
        # without --icon: Agentic Works' own, from the newest one installed
        (self.own_root() / "icon.png").unlink()
        for version, body in (("1.1.9", b"\x89PNG old"), ("1.1.18", b"\x89PNG new")):
            media = self.own_root() / "extensions" / f"agenticworks.agentic-works-{version}" / "media"
            media.mkdir(parents=True)
            (media / "icon.png").write_bytes(body)
        rc, out = self.run_pipe(self.own_env(), "--no-open")
        self.assertEqual(rc, 0, out)
        self.assertEqual((self.own_root() / "icon.png").read_bytes(), b"\x89PNG new")
        self.assertIn(f"Icon={self.own_root()}/icon.png", self.desktop().read_text().splitlines())

    SVG = b'<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"/>\n'

    def test_svg_icon(self) -> None:
        """--icon takes an SVG too (a company's mark, drawn as one): it is copied in as icon.svg, and a PNG one goes."""
        png, svg = self.tmp / "mine.png", self.tmp / "mark.svg"
        png.write_bytes(self.PNG)
        svg.write_bytes(self.SVG)
        rc, out = self.run_pipe(self.own_env(), "--no-open", "--icon", str(png))
        self.assertEqual(rc, 0, out)
        rc, out = self.run_pipe(self.own_env(), "--no-open", "--icon", str(svg))
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ Launcher (agentic-works and its icon)", out)
        self.assertEqual((self.own_root() / "icon.svg").read_bytes(), self.SVG)
        self.assertFalse((self.own_root() / "icon.png").exists())
        self.assertIn(f"Icon={self.own_root()}/icon.svg", self.desktop().read_text().splitlines())
        rc, out = self.run_pipe(self.own_env(), "--no-open", "--icon", str(svg))
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ Launcher (already)", out)
        rc, out = self.run_pipe(self.own_env(), "--no-open", "--icon", str(png))
        self.assertEqual(rc, 0, out)
        self.assertFalse((self.own_root() / "icon.svg").exists())
        self.assertIn(f"Icon={self.own_root()}/icon.png", self.desktop().read_text().splitlines())
        # an SVG, then no --icon: Agentic Works' own PNG, and the SVG goes
        rc, out = self.run_pipe(self.own_env(), "--no-open", "--icon", str(svg))
        self.assertEqual(rc, 0, out)
        media = self.own_root() / "extensions" / "agenticworks.agentic-works-1.1.22" / "media"
        media.mkdir(parents=True)
        (media / "icon.png").write_bytes(b"\x89PNG own")
        rc, out = self.run_pipe(self.own_env(), "--no-open")
        self.assertEqual(rc, 0, out)
        self.assertEqual((self.own_root() / "icon.png").read_bytes(), b"\x89PNG own")
        self.assertFalse((self.own_root() / "icon.svg").exists())
        self.assertIn(f"Icon={self.own_root()}/icon.png", self.desktop().read_text().splitlines())

    def test_a_failed_launcher_step_keeps_the_icon_its_entry_shows(self) -> None:
        """The other kind's icon goes only once the desktop entry no longer shows it."""
        png, svg = self.tmp / "mine.png", self.tmp / "mark.svg"
        png.write_bytes(self.PNG)
        svg.write_bytes(self.SVG)
        rc, out = self.run_pipe(self.own_env(), "--no-open", "--icon", str(png))
        self.assertEqual(rc, 0, out)
        self.launcher().write_text("#!/bin/sh\necho mine\n")  # another command where its launcher was
        rc, out = self.run_pipe(self.own_env(), "--no-open", "--icon", str(svg))
        self.assertEqual(rc, 1, out)
        self.assertIn("is another command", out)
        self.assertIn(f"Icon={self.own_root()}/icon.png", self.desktop().read_text().splitlines())
        self.assertEqual((self.own_root() / "icon.png").read_bytes(), self.PNG)

    def test_svg_file(self) -> None:
        """What --icon takes as an SVG: an <svg element in it, whatever comes before; nothing else."""
        for text, ok in (('<svg xmlns="http://www.w3.org/2000/svg"/>', True),
                         ('<?xml version="1.0"?>\n<!-- a mark -->\n<svg\n  viewBox="0 0 1 1"/>\n', True),
                         ("<svg>", True), ("<svg/>", True), ("text", False), ("<svgfoo/>", False),
                         ("<html>text</html>", False), ("", False)):
            with self.subTest(text=text):
                f = self.tmp / "f.svg"
                f.write_text(text)
                rc, out = self.run_sourced(self.own_env(), 'if svg_file "$1"; then echo yes; else echo no; fi', str(f))
                self.assertEqual((rc, out), (0, "yes\n" if ok else "no\n"))

    def test_rerun_already(self) -> None:
        env = self.own_env()
        rc, out = self.run_pipe(env, "--no-open")
        self.assertEqual(rc, 0, out)
        rc, out = self.run_pipe(env, "--no-open")
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ Launcher (already)", out)
        bashrc = (self.home / ".profile").read_text()
        self.assertEqual(bashrc.count(f'*":{self.home}/.local/bin:"*'), 1, bashrc)

    def test_dry_run_writes_no_launcher(self) -> None:
        rc, out = self.run_pipe(self.own_env(), "--dry-run")
        self.assertEqual(rc, 0, out)
        self.assertIn(f"would write {self.launcher()} and {self.desktop()}", out)
        self.assertFalse(self.launcher().exists())
        self.assertFalse(self.own_root().exists())

    # ---- when the memory runs out (note 811): systemd leaves the rest of its VS Code open

    # systemctl fails when $SYSTEMCTL_FAIL is set (no user session), and notes how many of the rule's files are there.
    SYSTEMCTL = ('n=0; for f in "$HOME"/.local/share/systemd/user/*/50-out-of-memory.conf; do [ -f "$f" ] && n=$((n + 1)); done\n'
                 'printf \'rule files %s\\n\' "$n" >> "$STUB_LOG"\n[ -z "${SYSTEMCTL_FAIL:-}" ] || exit 1\n')

    def systemd_env(self, **extra: str) -> dict[str, str]:
        """own_env, on a system with systemd."""
        env = self.own_env(**extra)
        stub = self.tmp / "stubs" / "systemctl"
        stub.write_text(STUB.format(name="systemctl", extra=self.SYSTEMCTL))
        stub.chmod(0o755)
        return env

    def rules(self, base: Path | None = None) -> dict[str, str]:
        """The rule's files: each folder's name, and what its file says, without comments."""
        user = (base or self.home / ".local" / "share") / "systemd" / "user"
        return {f.parent.name: "".join(l for l in f.read_text().splitlines(keepends=True) if not l.startswith("#"))
                for f in user.glob("*/*")}

    SCOPE, SERVICE = "[Scope]\nOOMPolicy=continue\n", "[Service]\nOOMPolicy=continue\n"
    ACME_RULES = {"app-acme\\x2dworks_code-.scope.d": SCOPE, "app-acme-works_code-.scope.d": SCOPE,
                  "app-gnome-acme\\x2dworks-.scope.d": SCOPE, "app-acme\\x2dworks@.service.d": SERVICE}

    def test_one_program_out_of_memory_leaves_the_rest_open(self) -> None:
        """A rule for each name its groups of programs can have, then one reload, once all are written; a rerun writes
        and reloads nothing, and one that differs is written again."""
        name = ("--no-open", "--name", "Acme Works")
        rc, out = self.run_pipe(self.systemd_env(), *name)
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ Launcher (acme-works and its icon)", out)
        self.assertEqual(self.rules(), self.ACME_RULES)
        self.assertEqual([l for l in self.raw_log() if l.startswith(("systemctl", "rule files"))],
                         ["systemctl --user daemon-reload", "rule files 4"])
        self.log.write_text("")
        rc, out = self.run_pipe(self.systemd_env(), *name)
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ Launcher (already)", out)
        self.assertEqual(self.logged("systemctl"), [])
        for folder in self.ACME_RULES:
            with self.subTest(folder=folder):
                (self.home / ".local/share/systemd/user" / folder / "50-out-of-memory.conf").write_text("[Scope]\n")
                self.log.write_text("")
                rc, out = self.run_pipe(self.systemd_env(), *name)
                self.assertEqual(rc, 0, out)
                self.assertIn("  ✓ Launcher (acme-works and its icon)", out)
                self.assertEqual(self.rules(), self.ACME_RULES)
                self.assertEqual(self.logged("systemctl"), ["systemctl --user daemon-reload"])

    def test_every_dash_of_the_name_is_escaped_in_the_rule(self) -> None:
        rc, out = self.run_pipe(self.systemd_env(), "--no-open", "--name", "A B 2")
        self.assertEqual(rc, 0, out)
        self.assertEqual(sorted(self.rules()), sorted(("app-a\\x2db\\x2d2_code-.scope.d", "app-a-b-2_code-.scope.d",
                                                       "app-gnome-a\\x2db\\x2d2-.scope.d", "app-a\\x2db\\x2d2@.service.d")))

    def test_the_rule_goes_where_the_desktop_entry_goes(self) -> None:
        rc, out = self.run_pipe(self.systemd_env(XDG_DATA_HOME=str(self.tmp / "xdg")), "--no-open", "--name", "Acme Works")
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.rules(self.tmp / "xdg"), self.ACME_RULES)
        self.assertEqual(self.rules(), {})

    def test_the_rule_never_fails_the_step(self) -> None:
        """No user session to reload: the files count from the next sign-in. A folder that can't be written is said."""
        rc, out = self.run_pipe(self.systemd_env(SYSTEMCTL_FAIL="1"), "--no-open", "--name", "Acme Works")
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ Launcher (acme-works and its icon)", out)
        self.assertNotIn("couldn't write", out)
        self.assertEqual(self.rules(), self.ACME_RULES)
        shutil.rmtree(self.home / ".local/share/systemd")
        (self.home / ".local/share/systemd").write_text("a file, not a folder")
        self.log.write_text("")
        rc, out = self.run_pipe(self.systemd_env(), "--no-open", "--name", "Acme Works")
        self.assertEqual(rc, 0, out)
        said = f"couldn't write systemd's rule in {self.home}/.local/share/systemd/user: out of memory, all of Acme Works may close"
        self.assertEqual(out.count(said), 1, out)
        self.assertIn("  ✓ Launcher (already)", out)
        self.assertEqual(self.logged("systemctl"), [])

    def test_one_rule_that_cant_be_written_keeps_none_of_the_others_back(self) -> None:
        user = self.home / ".local/share/systemd/user"
        user.mkdir(parents=True)
        (user / "app-acme-works_code-.scope.d").write_text("a file, not a folder")
        name = ("--no-open", "--name", "Acme Works")
        rest = {k: v for k, v in self.ACME_RULES.items() if k != "app-acme-works_code-.scope.d"}
        for reloads in (["systemctl --user daemon-reload"], []):  # the first run, and a rerun
            self.log.write_text("")
            rc, out = self.run_pipe(self.systemd_env(), *name)
            self.assertEqual(rc, 0, out)
            self.assertEqual(out.count("couldn't write systemd's rule"), 1, out)
            self.assertEqual(self.rules(), rest)
            self.assertEqual(self.logged("systemctl"), reloads)

    def test_a_rule_the_user_switched_off_stays_off(self) -> None:
        """A link to /dev/null, systemd's way to switch a file off: nothing to write, on every run."""
        name = ("--no-open", "--name", "Acme Works")
        self.run_pipe(self.systemd_env(), *name)
        file = self.home / ".local/share/systemd/user/app-acme\\x2dworks_code-.scope.d/50-out-of-memory.conf"
        file.unlink()
        file.symlink_to("/dev/null")
        self.log.write_text("")
        rc, out = self.run_pipe(self.systemd_env(), *name)
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ Launcher (already)", out)
        self.assertEqual(self.logged("systemctl"), [])
        self.assertTrue(file.is_symlink())

    def test_a_name_with_no_dash_has_three_rules(self) -> None:
        rc, out = self.run_pipe(self.systemd_env(), "--no-open", "--name", "Acme")
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.rules(), {"app-acme_code-.scope.d": self.SCOPE, "app-gnome-acme-.scope.d": self.SCOPE,
                                        "app-acme@.service.d": self.SERVICE})

    def test_no_rule_without_systemd_or_on_a_mac(self) -> None:
        rc, out = self.run_pipe(self.own_env(), "--no-open")
        self.assertEqual(rc, 0, out)
        self.assertFalse((self.home / ".local/share/systemd").exists())
        rc, out = self.run_pipe({**self.systemd_env(), "AGENTIC_WORKS_INSTALL_FAKE_OS": "macos"}, "--no-open")
        self.assertEqual(rc, 0, out)
        self.assertFalse((self.home / ".local/share/systemd").exists())
        self.assertEqual(self.logged("systemctl"), [])

    def test_dry_run_names_the_rule_and_writes_none(self) -> None:
        rc, out = self.run_pipe(self.systemd_env(), "--dry-run")
        self.assertEqual(rc, 0, out)
        self.assertIn(f"would write systemd's rule for when the memory runs out in {self.home}/.local/share/systemd/user", out)
        self.assertFalse((self.home / ".local/share/systemd").exists())
        self.assertEqual(self.logged("systemctl"), [])
        rc, out = self.run_pipe(self.own_env(), "--dry-run")
        self.assertNotIn("systemd's rule", out)

    # ---- opening it (Task 4)

    def test_first_install_opens_through_the_launcher(self) -> None:
        folder = self.tmp / "works"
        folder.mkdir()
        mark = self.tmp / "mark"
        rc, out = self.run_pipe(self.own_env(), "--folder", str(folder), "--trust-folder", "--window-mark", str(mark))
        self.assertEqual(rc, 0, out)
        self.assertIn(f"Opening Agentic Works' VS Code.", out)
        self.assertEqual(self.raw_log()[-1], f"code {self.folders(self.own_root())} --disable-workspace-trust {folder}")
        self.assertTrue(mark.exists())

    def test_first_install_opens_the_folders_workspace_file(self) -> None:
        # a company's window is on a file in its folder, so that repositories from anywhere can be in it (note 151)
        folder = self.tmp / "my works"
        folder.mkdir()
        file = workspace_file(folder)
        rc, out = self.run_pipe(self.own_env(), "--folder", str(folder), "--trust-folder", "--dry-run")
        self.assertEqual(rc, 0, out)
        self.assertIn(f"Would open Agentic Works' VS Code: $ {self.launcher()} --disable-workspace-trust '{file}'\n", out)
        rc, out = self.run_pipe(self.own_env(), "--folder", str(folder), "--trust-folder")
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.raw_log()[-1], f"code {self.folders(self.own_root())} --disable-workspace-trust {file}")

    def test_first_install_vouches_for_no_other_folder(self) -> None:
        folder = self.tmp / "works"
        folder.mkdir()
        file = workspace_file(folder, OTHERS)
        for args, opens in ((("--trust-folder",), f"--disable-workspace-trust {folder}"), ((), str(file))):
            with self.subTest(args):
                shutil.rmtree(self.home / ".local", ignore_errors=True)
                rc, out = self.run_pipe(self.own_env(), "--folder", str(folder), *args)
                self.assertEqual(rc, 0, out)
                self.assertEqual(self.raw_log()[-1], f"code {self.folders(self.own_root())} {opens}")

    def test_rerun_opens_nothing(self) -> None:
        env = self.own_env(CODE_EXTENSIONS=INSTALLED)
        rc, out = self.run_pipe(env)
        self.assertEqual(rc, 0, out)
        self.assertEqual([l for l in self.raw_log() if l == f"code {self.folders(self.own_root())}"], [])
        self.assertNotIn("Opening", out)

    def test_root_message(self) -> None:
        rc, out = self.run_sourced(self.own_env(), 'id() { echo 0; }; main')
        self.assertEqual(rc, 0, out)
        self.assertIn(f"Running as root, so VS Code is not opened. To start it: {self.launcher()} --no-sandbox\n", out)

    def test_dry_run_open(self) -> None:
        rc, out = self.run_pipe(self.own_env(), "--dry-run")
        self.assertEqual(rc, 0, out)
        self.assertIn(f"Would open Agentic Works' VS Code: $ {self.launcher()}\n", out)

    def test_bad_name_and_icon(self) -> None:
        (self.tmp / "not.png").write_text("text")
        (self.tmp / "not.svg").write_text("<html>text</html>")
        for args in (("--name", ""), ("--name", "a/b"), ("--name", "_"), ("--name", ". -"), ("--icon", str(self.tmp / "not.png")),
                     ("--icon", str(self.tmp / "not.svg")), ("--icon", str(self.tmp / "missing.png"))):
            with self.subTest(args=args):
                rc, out = self.run_pipe(self.own_env(), *args)
                self.assertEqual(rc, 2, out)
                self.assertNotIn("unknown option", out)

    def test_a_kept_folders_name_is_refused(self) -> None:
        # the flavor's folder is ~/.local/share/agentic-works/<slug>, beside the folders Agentic Works keeps there (note 131)
        for name in ("Jira", "codeindex", "Voice", "secret check", "Secret-Windows", "copies open", "Windows"):
            with self.subTest(name=name):
                rc, out = self.run_pipe(self.own_env(), "--no-open", "--name", name)
                self.assertEqual(rc, 2, out)
                self.assertIn(f"agentic-works-install: --name {name} would share a folder Agentic Works keeps in "
                              "~/.local/share/agentic-works; choose another name\n", out)
        rc, out = self.run_pipe(self.own_env(), "--no-open", "--name", "Acme Works")
        self.assertEqual(rc, 0, out)


class TestProfile(_Served):
    """--profile NAME (2026-11-27, for a company's setup beside the user's own VS Code): the extensions, settings and
    icons go into that VS Code profile, and the user's default profile is left as it is. The profile is made by the
    helper with VS Code closed; with VS Code open (it would lose a profile written beside it) a window opened on the
    name makes it, and the helper, waiting beside it, puts the user's settings and the look in as it does."""

    NAME = "Acme Works"

    def window_env(self, **extra: str) -> dict[str, str]:
        """VS Code open: the helper skips making the profile, and `code --new-window` makes it."""
        return self.profile_env(PY_PROFILE_RC="2", PY_PROFILE_OUT="VS Code is running",
                                PROFILE_MADE=str(self.tmp / "made"), **extra)

    def profile_env(self, **extra: str) -> dict[str, str]:
        return self.env("macos", self.STUBS + ("python3",), real=("curl",), AGENTIC_WORKS_INSTALL_VSIX_URL=f"{self.url}/good.vsix",
                        CODE_EXTENSIONS="", **extra)

    def code_calls(self) -> list[str]:
        return [line for line in self.stub_log() if line.startswith("code ")]

    def test_everything_goes_into_the_profile(self) -> None:
        rc, out = self.run_pipe(self.profile_env(PY_PROFILE_OUT="made, with your settings"), "--profile", self.NAME)
        self.assertEqual(rc, 0, out)
        lines = out.splitlines()
        self.assertTrue(_index(lines, "✓ code on the PATH") < _index(lines, "✓ Profile Acme Works (made, with your settings)")
                        < _index(lines, "✓ Agentic Works"), out)
        calls = [c for c in self.code_calls() if "--install-extension" in c or "--list-extensions" in c]
        self.assertTrue(calls, self.stub_log())
        for call in calls:
            self.assertTrue(call.startswith("code --profile Acme Works "), call)
        helper = [line for line in self.stub_log() if line.startswith("python3 ")]
        self.assertEqual(helper, [f"python3 {HELPER} vscode-profile Acme Works",
                                  f"python3 {HELPER} --profile Acme Works vscode-settings",
                                  f"python3 {HELPER} --profile Acme Works vscode-layout"])
        self.assertIn("code --profile Acme Works", self.code_calls(), "a first install opens VS Code on the profile")

    def test_already_there(self) -> None:
        made = self.tmp / "made"
        made.touch()
        rc, out = self.run_pipe(self.profile_env(PROFILE_MADE=str(made)), "--profile", self.NAME)
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ Profile Acme Works (already)", out)

    def test_vscode_open_makes_it_in_a_window(self) -> None:
        made = self.tmp / "made"
        env = self.profile_env(PY_PROFILE_RC="2", PY_PROFILE_OUT="VS Code is running", PROFILE_MADE=str(made),
                               PY_FILL_OUT="filled")
        rc, out = self.run_pipe(env, "--profile", self.NAME, "--no-open")
        self.assertEqual(rc, 0, out)
        # --skip-welcome: that window only (VS Code is running), so it shows none of VS Code's own walkthroughs
        self.assertIn("code --profile Acme Works --skip-welcome --new-window", self.code_calls())
        helper = [line for line in self.stub_log() if line.startswith("python3 ") and "vscode-profile" in line]
        self.assertEqual(helper, [f"python3 {HELPER} vscode-profile Acme Works",
                                  f"python3 {HELPER} vscode-profile Acme Works --fill --look --wait 30"])
        self.assertIn("  ✓ Profile Acme Works (made in a window VS Code opened on it, with your settings)", out)
        lines = self.stub_log()
        self.assertLess(_index(lines, "--new-window"), _index(lines, "--install-extension"))

    def test_the_helper_waits_beside_the_window_being_opened(self) -> None:
        # the window reads its profile's settings about half a second after `code` is run, a good half second before
        # `code` returns (VS Code 1.129, 2026-11-28): a helper run after it would be too late with them
        rc, out = self.run_pipe(self.window_env(), "--profile", self.NAME, "--no-open")
        self.assertEqual(rc, 0, out)
        self.assertIn("window: the helper waits beside it", self.stub_log())

    def test_a_fill_that_fails_doesnt_stop_the_run(self) -> None:
        rc, out = self.run_pipe(self.window_env(PY_FILL_RC="1"), "--profile", self.NAME, "--no-open")
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ Profile Acme Works (made in a window VS Code opened on it)", out)
        self.assertTrue(self.logged("--install-extension"))

    def test_settings_are_written_again_for_the_window_opened(self) -> None:
        # that window misses a settings.json written before it watches the file, about a second after it opens,
        # until the file is written again: the settings step does, once the window has had its settle time
        rc, out = self.run_pipe(self.window_env(AGENTIC_WORKS_INSTALL_SETTLE="0"), "--profile", self.NAME, "--no-open")
        self.assertEqual(rc, 0, out)
        self.assertIn(f"python3 {HELPER} --profile Acme Works vscode-settings --rewrite 0", self.stub_log())

    def test_settings_wait_out_what_is_left_of_the_windows_ten_seconds(self) -> None:
        began = time.monotonic()
        rc, out = self.run_pipe(self.window_env(), "--profile", self.NAME, "--no-open")
        took = time.monotonic() - began
        self.assertEqual(rc, 0, out)
        (call,) = [line for line in self.stub_log() if "vscode-settings" in line]
        left = re.search(r" vscode-settings --rewrite ([0-9]+)$", call)
        self.assertTrue(left, call)
        # ten seconds from the window, less what the steps since took (the whole run took `took`; bash counts in seconds)
        self.assertLessEqual(int(left.group(1)), 10, call)
        self.assertGreaterEqual(int(left.group(1)), 10 - took - 1, call)

    def test_a_settle_time_with_a_zero_in_front_is_a_number_too(self) -> None:
        # bash reads 08 as an octal number, which it isn't: the run ended there
        rc, out = self.run_pipe(self.window_env(AGENTIC_WORKS_INSTALL_SETTLE="08"), "--profile", self.NAME, "--no-open")
        self.assertEqual(rc, 0, out)
        (call,) = [line for line in self.stub_log() if "vscode-settings" in line]
        self.assertRegex(call, r" vscode-settings --rewrite [0-8]$")
        self.assertIn("  ✓ Settings", out)

    def test_skipping_the_settings_keeps_the_look_out_of_the_profile_too(self) -> None:
        # --skip settings: none of the look's settings are written, by the settings step or as the profile is made
        rc, out = self.run_pipe(self.window_env(), "--profile", self.NAME, "--no-open", "--skip", "settings")
        self.assertEqual(rc, 0, out)
        helper = [line for line in self.stub_log() if line.startswith("python3 ")]
        self.assertIn(f"python3 {HELPER} vscode-profile Acme Works --fill --wait 30", helper)
        self.assertEqual([line for line in helper if "--look" in line or "vscode-settings" in line], [])
        self.assertIn("  ✓ Profile Acme Works (made in a window VS Code opened on it, with your settings)", out)

    def test_the_window_that_makes_it_starts_without_vscodes_welcome(self) -> None:
        # the window starts before the profile has settings (Copilot off among them): on VS Code's very first launch it
        # showed VS Code's welcome, a Copilot sign-in (Sean, 2026-11-27: "we already turned off the copilot. check how
        # it came back"; "have the installer add that one line")
        made = self.tmp / "made"
        env = self.profile_env(PY_PROFILE_RC="2", PY_PROFILE_OUT="VS Code is running", PROFILE_MADE=str(made))
        rc, out = self.run_pipe(env, "--profile", self.NAME, "--no-open")
        self.assertEqual(rc, 0, out)
        lines = self.stub_log()
        self.assertGreaterEqual(_index(lines, "vscode-no-onboarding"), 0, lines)
        self.assertLess(_index(lines, "vscode-no-onboarding"), _index(lines, "--new-window"))

    def test_vscode_closed_leaves_the_users_settings(self) -> None:
        rc, out = self.run_pipe(self.profile_env(PY_PROFILE_OUT="made"), "--profile", self.NAME, "--no-open")
        self.assertEqual(rc, 0, out)
        self.assertFalse([line for line in self.stub_log() if "vscode-no-onboarding" in line])

    def test_vscode_open_makes_it_in_a_window_on_the_folder(self) -> None:
        # one window, not two: a company's setup that opens a folder after has it opened in the window that makes the
        # profile, and learns so from the mark (2026-11-27)
        made, mark, folder = self.tmp / "made", self.tmp / "opened", self.tmp / "works"
        folder.mkdir()
        env = self.profile_env(PY_PROFILE_RC="2", PY_PROFILE_OUT="VS Code is running", PROFILE_MADE=str(made),
                               PY_FILL_OUT="filled")
        rc, out = self.run_pipe(env, "--profile", self.NAME, "--no-open", "--folder", str(folder),
                                "--window-mark", str(mark))
        self.assertEqual(rc, 0, out)
        self.assertEqual([c for c in self.code_calls() if "--disable-workspace-trust" in c], [], "not without --trust-folder")
        self.assertIn(f"code --profile Acme Works --skip-welcome --new-window {folder}", self.code_calls())
        self.assertTrue(mark.is_file())
        self.assertIn(f"  ✓ Profile Acme Works (made in a window VS Code opened on it, with your settings; on {folder})", out)

    def test_a_folder_the_setup_vouches_for_opens_trusted(self) -> None:
        # a folder VS Code doesn't trust opens in Restricted Mode, where Agentic Works is off and VS Code shows its own
        # walkthrough instead of Get started (Sean, 2026-11-28: "we can't get a new vscode with [the] walkthrough
        # screen?"). VS Code, running, reads no trust written beside it; --disable-workspace-trust holds for that
        # window only
        folder = self.tmp / "works"
        folder.mkdir()
        rc, out = self.run_pipe(self.window_env(), "--profile", self.NAME, "--no-open", "--folder", str(folder),
                                "--trust-folder")
        self.assertEqual(rc, 0, out)
        note = self.home / ".config" / "agentic-works" / "installing" / "Installing Acme Works"
        self.assertIn(f"code --profile Acme Works --skip-welcome --disable-workspace-trust --new-window {folder} {note}",
                      self.code_calls())

    def test_the_windows_flags_wait_for_a_vscode_that_surely_runs(self) -> None:
        # asked last, right before the window: what `code` is given holds for that window alone only while a VS Code
        # runs to take it
        folder = self.tmp / "works"
        folder.mkdir()
        rc, out = self.run_pipe(self.window_env(), "--profile", self.NAME, "--no-open", "--folder", str(folder),
                                "--trust-folder")
        self.assertEqual(rc, 0, out)
        lines = self.stub_log()
        # VS Code finds the one running by a socket named after its version: the helper is told which `code` is on disk
        self.assertEqual([line for line in lines if "vscode-running" in line],
                         [f"python3 {HELPER} vscode-running --code-version 1.129.1"])
        self.assertEqual([line for line in lines if "--version" in line and line.startswith("code ")], ["code --profile Acme Works --version"])
        self.assertLess(_index(lines, "vscode-no-onboarding"), _index(lines, "code --profile Acme Works --version"))
        self.assertLess(_index(lines, "code --profile Acme Works --version"), _index(lines, "vscode-running"))
        self.assertLess(_index(lines, "vscode-running"), _index(lines, "--new-window"))

    def test_a_code_that_says_no_version_gets_none_of_the_windows_flags(self) -> None:
        # without it the helper can't tell where this `code` looks for a VS Code already running
        folder = self.tmp / "works"
        folder.mkdir()
        for says in ("", "Unknown version", "1.129.1 (user setup)", "1.129.1; rm -rf x"):
            with self.subTest(says=says):
                self.log.write_text("")
                (self.tmp / "made").unlink() if (self.tmp / "made").exists() else None
                rc, out = self.run_pipe(self.window_env(CODE_VERSION_SAYS=says), "--profile", self.NAME, "--no-open",
                                        "--folder", str(folder), "--trust-folder")
                self.assertEqual(rc, 0, out)
                self.assertIn(f"code --profile Acme Works --new-window {folder}", self.code_calls())
                self.assertEqual([c for c in self.code_calls() if "--skip-welcome" in c or "--disable-workspace-trust" in c], [])
                self.assertEqual(self.logged("vscode-running"), [], "nothing to ask the helper with")

    def test_a_code_that_fails_to_say_its_version_gets_none_of_the_windows_flags(self) -> None:
        folder = self.tmp / "works"
        folder.mkdir()
        rc, out = self.run_pipe(self.window_env(CODE_VERSION_SAYS="", CODE_VERSION_RC="1"), "--profile", self.NAME,
                                "--no-open", "--folder", str(folder), "--trust-folder")
        self.assertEqual(rc, 0, out)
        self.assertIn(f"code --profile Acme Works --new-window {folder}", self.code_calls())
        self.assertEqual([c for c in self.code_calls() if "--skip-welcome" in c or "--disable-workspace-trust" in c], [])

    def test_a_vscode_that_may_not_be_running_gets_none_of_the_windows_flags(self) -> None:
        # code.lock outlives a VS Code that crashed, and the `code` of an update on disk doesn't find the VS Code still
        # running: `code` then starts a VS Code, though the helper said one runs. Options given to a VS Code being
        # started hold for its own window and every window opened from inside it until it quits, and one of them turns
        # Restricted Mode off
        folder = self.tmp / "works"
        folder.mkdir()
        rc, out = self.run_pipe(self.window_env(PY_RUNNING_RC="2"), "--profile", self.NAME, "--no-open",
                                "--folder", str(folder), "--trust-folder")
        self.assertEqual(rc, 0, out)
        self.assertIn(f"code --profile Acme Works --new-window {folder}", self.code_calls())
        self.assertEqual([c for c in self.code_calls() if "--skip-welcome" in c or "--disable-workspace-trust" in c], [])
        self.assertIn(f"  ✓ Profile Acme Works (made in a window VS Code opened on it, with your settings; on {folder})", out)

    def test_vscode_closed_gets_none_of_the_windows_flags(self) -> None:
        # given to a VS Code that isn't running they would hold for its own window and every window opened from inside
        # it, until it quits
        folder = self.tmp / "works"
        folder.mkdir()
        rc, out = self.run_pipe(self.profile_env(PY_PROFILE_OUT="made"), "--profile", self.NAME, "--folder", str(folder),
                                "--trust-folder")
        self.assertEqual(rc, 0, out)
        self.assertIn("code --profile Acme Works", self.code_calls(), "VS Code is opened, as before")
        self.assertEqual([c for c in self.code_calls() if "--skip-welcome" in c or "--disable-workspace-trust" in c], [])

    def test_the_window_that_made_the_profile_is_the_one_opened(self) -> None:
        made = self.tmp / "made"
        env = self.profile_env(PY_PROFILE_RC="2", PY_PROFILE_OUT="VS Code is running", PROFILE_MADE=str(made),
                               PY_FILL_OUT="filled")
        rc, out = self.run_pipe(env, "--profile", self.NAME)
        self.assertEqual(rc, 0, out)
        opens = [c for c in self.code_calls() if not any(w in c for w in ("--install-extension", "--list-extensions",
                                                                          "--uninstall-extension", "--version"))]
        self.assertEqual(opens, ["code --profile Acme Works --skip-welcome --new-window"], self.code_calls())

    def test_no_window_no_mark(self) -> None:
        mark, folder = self.tmp / "opened", self.tmp / "works"
        folder.mkdir()
        rc, out = self.run_pipe(self.profile_env(PY_PROFILE_OUT="made"), "--profile", self.NAME, "--no-open",
                                "--folder", str(folder), "--window-mark", str(mark))
        self.assertEqual(rc, 0, out)
        self.assertFalse(mark.exists())
        self.assertFalse([c for c in self.code_calls() if "--new-window" in c])

    # A company's window is on a workspace file in its folder, so that repositories from anywhere can be in it (note 151)

    def test_the_window_opens_on_the_folders_workspace_file(self) -> None:
        env = self.note_env()
        file = workspace_file(self.folder)
        rc, out = self.run_note(env, "--trust-folder")
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.said("args").splitlines()[-5:],
                         ["--skip-welcome", "--disable-workspace-trust", "--new-window", str(file), str(self.note)])
        self.assertIn(f"  ✓ Profile Acme Works (made in a window VS Code opened on it, with your settings; on {self.folder})", out)

    def test_a_folder_given_with_a_slash_has_its_workspace_file_too(self) -> None:
        env = self.note_env()
        file = workspace_file(self.folder)
        rc, out = self.run_pipe(env, "--profile", self.NAME, "--no-open", "--folder", f"{self.folder}/")
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.said("args").splitlines()[-2:], ["--new-window", str(file)])

    def test_vs_code_asks_about_the_others_a_workspace_file_names(self) -> None:
        # with no --trust-folder the window is under VS Code's trust like any other. The folder not trusted, nor is the
        # window: so the note goes along as with the folder
        env = self.note_env(PY_UNTRUSTED_RC="0")
        file = workspace_file(self.folder, OTHERS)
        rc, out = self.run_note(env)
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.said("args").splitlines()[-3:], ["--new-window", str(file), str(self.note)])
        self.assertEqual([line for line in self.stub_log() if "vscode-untrusted" in line],
                         [f"python3 {HELPER} vscode-untrusted {self.folder}"])

    def test_the_setup_vouches_for_the_folder_and_for_no_other_in_its_workspace_file(self) -> None:
        # trust off holds for the whole window, and so for each folder in it
        for text in (OTHERS, OTHERS.replace("\n", " "), '{"folders": [{"path": "/git/api"}]}', "", "not JSON"):
            with self.subTest(text):
                (self.tmp / "made").unlink() if (self.tmp / "made").exists() else None
                env = self.note_env()
                workspace_file(self.folder, text)
                rc, out = self.run_note(env, "--trust-folder")
                self.assertEqual(rc, 0, out)
                self.assertEqual(self.said("args").splitlines()[-4:],
                                 ["--disable-workspace-trust", "--new-window", str(self.folder), str(self.note)])

    def test_another_files_name_isnt_the_windows(self) -> None:
        env = self.note_env()
        file = workspace_file(self.folder)
        file.rename(file.parent / "other.code-workspace")
        file.mkdir()
        (self.folder / file.name).write_text(NEW)   # one of the user's own, and not where the window's is
        for args in ((), ("--trust-folder",)):
            (self.tmp / "made").unlink() if (self.tmp / "made").exists() else None
            rc, out = self.run_note(env, *args)
            self.assertEqual(rc, 0, out)
            opened = self.said("args").splitlines()
            self.assertEqual(opened[opened.index("--new-window") + 1], str(self.folder))

    # The window that makes the profile opens before Agentic Works is in, and was empty until then, for a minute and more
    # (Sean, 2026-12-24: "on first run, it showed empty screen"). A text file opens in it, which says what it waits for

    def note_env(self, **extra: str) -> dict[str, str]:
        """window_env, the note's path and words known to the stand-in for VS Code; a new folder for the window."""
        self.note = self.home / ".config" / "agentic-works" / "installing" / "Installing Acme Works"
        self.folder = self.tmp / "my works"
        self.folder.mkdir(exist_ok=True)
        return self.window_env(NOTE=str(self.note), NOTE_SAID=str(self.tmp / "said"), **extra)

    def run_note(self, env: dict[str, str], *args: str) -> tuple[int, str]:
        return self.run_pipe(env, "--profile", self.NAME, "--no-open", "--folder", str(self.folder), *args)

    def said(self, when: str) -> str:
        """What the note said then, "window" or "vsix"; "" when there was none. "args": what `code` was given."""
        file = self.tmp / f"said.{when}"
        return file.read_text() if file.exists() else ""

    WAITS = "Acme Works is still being installed."
    IN = "Acme Works is installed."
    OUT = "Acme Works isn't installed: the installation ended before it was in."

    def test_the_early_window_says_what_it_waits_for(self) -> None:
        rc, out = self.run_note(self.note_env(), "--trust-folder")
        self.assertEqual(rc, 0, out)
        self.assertIn(f"code --profile Acme Works --skip-welcome --disable-workspace-trust --new-window {self.folder} {self.note}",
                      self.code_calls())
        self.assertEqual(self.said("args").splitlines()[-2:], [str(self.folder), str(self.note)], "each is one argument")
        self.assertEqual(self.said("window").splitlines()[0], self.WAITS)
        self.assertEqual(self.said("vsix"), self.said("window"), "until Agentic Works is in")
        self.assertEqual(self.logged("vscode-untrusted"), [], "that window asks nothing: trust is off in it")
        for line in self.said("window").splitlines():
            self.assertLessEqual(len(line), 100, "an editor doesn't wrap it")

    def test_nobody_may_write_to_the_note(self) -> None:
        # VS Code asks before it saves what was typed in a file that can't be written to; and Agentic Works, which removes
        # the note, tells it by this from a file of the person's own (src/installNote.js)
        self.home = self.tmp / "a home"
        self.home.mkdir()
        rc, out = self.run_note(self.note_env(), "--trust-folder")
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.said("window").splitlines()[0], self.WAITS)
        self.assertEqual(self.note.read_text().splitlines()[0], self.IN, "the run itself still brings it up to date")
        modes = {p.name: stat.S_IMODE(p.stat().st_mode) for p in (self.note, self.note.parent, self.note.parent.parent)}
        self.assertEqual(modes, {"Installing Acme Works": 0o400, "installing": 0o700, "agentic-works": 0o700})
        self.assertEqual([p.name for p in self.home.iterdir()], [".config"], "nothing beside it")

    def test_what_the_person_wrote_over_the_note_stays(self) -> None:
        # VS Code asked, they went on, and VS Code made it a file that can be written to
        for made in (False, True):
            with self.subTest(profile_there=made):
                env = self.note_env(CODE_FAIL_ON=".vsix")
                self.note.parent.mkdir(parents=True, exist_ok=True)
                self.note.write_text("the person's own words\n")
                if made:
                    (self.tmp / "made").touch()
                rc, out = self.run_note(env, "--trust-folder")
                self.assertEqual(rc, 1, out)
                self.assertEqual(self.note.read_text(), "the person's own words\n")
                self.assertEqual(self.logged("Installing Acme Works"), [], "and no window is opened on it")

    def test_a_run_that_ends_with_the_note_still_there_says_how_it_went(self) -> None:
        # Agentic Works closes it as it starts in that window: still there, it hasn't
        rc, out = self.run_note(self.note_env(), "--trust-folder")
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.note.read_text().splitlines()[0], self.IN)
        self.assertIn("Reload Window", self.note.read_text())
        self.assertNotIn("still being", self.note.read_text())

    def test_a_run_that_ends_without_agentic_works_says_so_in_the_window(self) -> None:
        rc, out = self.run_note(self.note_env(CODE_FAIL_ON=".vsix"), "--trust-folder")
        self.assertEqual(rc, 1, out)
        self.assertEqual(self.said("window").splitlines()[0], self.WAITS)
        self.assertEqual(self.note.read_text().splitlines()[0], self.OUT)
        self.assertIn("Run the same command there again.", self.note.read_text())

    def test_a_step_that_fails_after_agentic_works_is_in_leaves_it_installed(self) -> None:
        rc, out = self.run_note(self.note_env(PY_SETTINGS_RC="1"), "--trust-folder")
        self.assertEqual(rc, 1, out)
        self.assertEqual(self.note.read_text().splitlines()[0], self.IN)

    def test_a_note_agentic_works_closed_stays_gone(self) -> None:
        rc, out = self.run_note(self.note_env(NOTE_CLOSED="1"), "--trust-folder")
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.said("vsix").splitlines()[0], self.WAITS)
        self.assertFalse(self.note.parent.exists())
        self.assertNotIn("No such file", out)

    def test_a_run_stopped_says_so_in_the_window(self) -> None:
        # Ctrl-C, its terminal closed, or ended by another program, while VS Code installs Agentic Works
        for stop in (signal.SIGINT, signal.SIGHUP, signal.SIGTERM):
            with self.subTest(stop.name):
                self.log.write_text("")
                shutil.rmtree(self.home / ".config", ignore_errors=True)
                (self.tmp / "made").unlink() if (self.tmp / "made").exists() else None
                env = self.note_env(CODE_SLEEP="30")
                proc = subprocess.Popen([shutil.which("bash"), str(self.script), "--profile", self.NAME, "--no-open", "--folder",
                                         str(self.folder), "--trust-folder"], env=env, stdin=subprocess.DEVNULL,
                                        stdout=subprocess.PIPE, stderr=subprocess.STDOUT, start_new_session=True)
                try:
                    until = time.monotonic() + 30
                    while time.monotonic() < until and not self.logged("vsix-present"):
                        time.sleep(0.05)
                    self.assertTrue(self.logged("vsix-present"), "the .vsix never went in")
                    self.assertEqual(self.note.read_text().splitlines()[0], self.WAITS)
                    os.killpg(proc.pid, stop)
                    out = proc.communicate(timeout=30)[0].decode()
                finally:
                    if proc.poll() is None:
                        os.killpg(proc.pid, signal.SIGKILL)
                        proc.communicate()
                self.assertNotEqual(proc.returncode, 0, out)
                self.assertEqual(self.note.read_text().splitlines()[0], self.OUT)

    def test_no_note_where_vs_code_would_ask_about_it(self) -> None:
        # in a window whose folder VS Code trusts, it asks before it opens a file from elsewhere
        env = self.note_env()
        rc, out = self.run_note(env)
        self.assertEqual(rc, 0, out)
        lines = self.stub_log()
        self.assertIn(f"code --profile Acme Works --skip-welcome --new-window {self.folder}", lines)
        self.assertEqual([line for line in lines if "vscode-untrusted" in line], [f"python3 {HELPER} vscode-untrusted {self.folder}"])
        self.assertLess(_index(lines, "vscode-untrusted"), _index(lines, "--new-window"))
        self.assertFalse(self.note.parent.exists())

    def test_a_folder_vs_code_doesnt_trust_gets_the_note(self) -> None:
        rc, out = self.run_note(self.note_env(PY_UNTRUSTED_RC="0"))
        self.assertEqual(rc, 0, out)
        self.assertIn(f"code --profile Acme Works --skip-welcome --new-window {self.folder} {self.note}", self.code_calls())
        self.assertEqual(self.said("window").splitlines()[0], self.WAITS)

    def test_no_note_without_a_folder_or_a_vscode_that_surely_runs(self) -> None:
        # with no folder a file from elsewhere puts the whole window in Restricted Mode; and a VS Code being started
        # reads the trust written for the folder, and would ask
        env = self.note_env(PY_UNTRUSTED_RC="0")
        rc, out = self.run_pipe(env, "--profile", self.NAME, "--no-open")
        self.assertEqual(rc, 0, out)
        self.assertIn("code --profile Acme Works --skip-welcome --new-window", self.code_calls())
        self.assertEqual(self.logged("vscode-untrusted"), [])
        for extra in ({"PY_RUNNING_RC": "2"}, {"CODE_VERSION_SAYS": ""}):
            for args in ((), ("--trust-folder",)):
                with self.subTest((extra, args)):
                    self.log.write_text("")
                    (self.tmp / "made").unlink()
                    rc, out = self.run_note({**env, **extra}, *args)
                    self.assertEqual(rc, 0, out)
                    self.assertIn(f"code --profile Acme Works --new-window {self.folder}", self.code_calls())
        self.assertFalse(self.note.parent.exists())

    def test_no_note_with_vscode_closed_or_in_a_dry_run(self) -> None:
        self.note_env()
        for args in ((), ("--dry-run",)):
            rc, out = self.run_note(self.profile_env(PY_PROFILE_OUT="made"), "--trust-folder", *args)
            self.assertEqual(rc, 0, out)
            self.assertFalse((self.home / ".config").exists())

    def check_no_note(self, words: str) -> None:
        """The note can't be written: the window opens without it, and what went wrong is in the log, not on the screen."""
        for extra, ends in (({}, 0), ({"CODE_FAIL_ON": ".vsix"}, 1)):  # the log is kept when a step fails
            (self.tmp / "made").unlink() if (self.tmp / "made").exists() else None
            rc, out = self.run_note(self.note_env(**extra), "--trust-folder")
            self.assertEqual(rc, ends, out)
            self.assertEqual(self.said("args").splitlines()[-1], str(self.folder))
            self.assertNotIn(words, out)
        kept = re.search(r"^Details of what failed: (.+)$", out, re.M)
        self.assertTrue(kept, out)
        self.assertIn(words.lower(), Path(kept.group(1)).read_text().lower())

    def test_a_note_whose_folder_cant_be_made_isnt_given(self) -> None:
        (self.home / ".config").mkdir()
        (self.home / ".config" / "agentic-works").write_text("a file, where the folder goes")
        self.check_no_note("mkdir")

    def test_a_note_that_cant_be_written_isnt_given(self) -> None:
        note = self.home / ".config" / "agentic-works" / "installing" / "Installing Acme Works"
        note.mkdir(parents=True)  # a folder, where the file goes
        self.check_no_note("Is a directory")

    def test_a_rerun_brings_the_note_of_the_run_before_up_to_date(self) -> None:
        # that window may still be open, saying that Agentic Works isn't installed
        env = self.note_env()
        self.note.parent.mkdir(parents=True)
        self.note.write_text(f"{self.OUT}\n")
        self.note.chmod(0o400)
        (self.tmp / "made").touch()
        rc, out = self.run_note(env, "--trust-folder")
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ Profile Acme Works (already)", out)
        self.assertEqual(self.said("vsix").splitlines()[0], self.WAITS)
        self.assertEqual(self.note.read_text().splitlines()[0], self.IN)
        # a dry run says nothing in it
        self.note.unlink()
        self.note.write_text(f"{self.OUT}\n")
        self.note.chmod(0o400)
        rc, out = self.run_note(env, "--trust-folder", "--dry-run")
        self.assertEqual((rc, self.note.read_text()), (0, f"{self.OUT}\n"), out)

    def test_folder_must_be_a_folder(self) -> None:
        for args in (["--folder", str(self.tmp / "nowhere")], ["--folder", "relative"], ["--folder"],
                     ["--window-mark"], ["--window-mark", "relative"]):
            rc, out = self.run_pipe(self.profile_env(), "--profile", self.NAME, *args)
            self.assertEqual(rc, 2, (args, out))

    def test_trust_folder_needs_a_folder(self) -> None:
        rc, out = self.run_pipe(self.profile_env(), "--profile", self.NAME, "--trust-folder")
        self.assertEqual(rc, 2, out)
        self.assertIn("--trust-folder needs --folder", out)
        self.assertEqual(self.stub_log(), [], "nothing run")

    def test_window_that_never_makes_it_stops_the_run(self) -> None:
        env = self.profile_env(PY_PROFILE_RC="2", PY_PROFILE_OUT="VS Code is running", AGENTIC_WORKS_INSTALL_PROFILE_WAIT="1")
        rc, out = self.run_pipe(env, "--profile", self.NAME, "--no-open")
        self.assertEqual(rc, 1, out)
        self.assertRegex(out, r"  ✗ Profile Acme Works: VS Code didn't make it")
        self.assertRegex(out, r"  ✗ Agentic Works: .*profile")
        self.assertIn(f"python3 {HELPER} vscode-profile Acme Works --fill --look --wait 1", self.stub_log())
        self.assertEqual(self.logged("--install-extension"), [], "nothing goes into the default profile")

    def test_helper_failure_stops_the_run(self) -> None:
        rc, out = self.run_pipe(self.profile_env(PY_PROFILE_RC="1"), "--profile", self.NAME)
        self.assertEqual(rc, 1, out)
        self.assertRegex(out, r"  ✗ Profile Acme Works: couldn't make it; see ")
        self.assertEqual(self.logged("--install-extension"), [])
        self.assertEqual([c for c in self.code_calls() if c.startswith("code --profile Acme Works") and "-extension" not in c], [])

    def test_dry_run_prints_and_runs_nothing(self) -> None:
        rc, out = self.run_pipe(self.profile_env(), "--profile", self.NAME, "--dry-run")
        self.assertEqual(rc, 0, out)
        self.assertIn(f"$ python3 {HELPER} vscode-profile 'Acme Works'", out)
        self.assertIn("  ✓ Profile Acme Works (dry run)", out)
        self.assertEqual([line for line in self.stub_log() if line.startswith("python3 ")], [])

    def test_name_shape_is_checked(self) -> None:
        for args in (("--profile",), ("--profile", ""), ("--profile", "a/b"), ("--profile", "x" * 41), ("--profile", " lead")):
            with self.subTest(args):
                self.log.write_text("")
                rc, out = self.run_pipe(self.profile_env(), *args)
                self.assertEqual(rc, 2, out)
                self.assertIn("--profile", out)
                self.assertEqual(self.stub_log(), [], "nothing run")

    def test_no_profile_no_step(self) -> None:
        rc, out = self.run_pipe(self.profile_env())
        self.assertEqual(rc, 0, out)
        self.assertNotIn("Profile", out)
        self.assertEqual([line for line in self.stub_log() if "--profile" in line or "vscode-profile" in line], [])


class TestVSCodeOpen(_Served):
    """VS Code open while extensions change (2026-11-27): asked once to close its local windows when the standalone
    extensions go (they'd clash with Agentic Works); an update only says to reload the local windows; a Remote window
    (the same app here, so not told apart) is never waited for. VS Code is opened only by a first install."""
    # (the standalone step is macOS's: on Linux, Agentic Works has a VS Code of its own; note 811)

    def served_env(self, path: str = "good.vsix", **extra: str) -> dict[str, str]:
        return self.env("macos", self.STUBS, real=("curl",), AGENTIC_WORKS_INSTALL_VSIX_URL=f"{self.url}/{path}", **extra)


    def open_env(self, times: int, installed: str = "seanahn.perch@0.9.0", **extra: str) -> dict[str, str]:
        count = self.tmp / "vscode-open"
        count.write_text(str(times))
        env = self.env("macos", self.STUBS + ("pgrep",), real=("curl",), AGENTIC_WORKS_INSTALL_VSIX_URL=f"{self.url}/good.vsix",
                       VSCODE_OPEN_COUNT=str(count), CODE_EXTENSIONS=(installed + " " + " ".join(f"{c}@1.0.0" for c in COMPANIONS)).strip())
        env.update(extra)
        return env

    WAIT = "VS Code is open on this computer. Close its local windows (a Remote window can stay), then press Enter."
    RELOAD = f"Reload your local VS Code windows to use Agentic Works {VERSION}; Remote windows aren't affected."

    def test_standalone_asks_once_then_goes_on(self) -> None:
        rc, out = self.run_pipe(self.open_env(9, AGENTIC_WORKS_INSTALL_TTY=self.tty("y", "")))
        self.assertEqual(rc, 0, out)
        self.assertEqual(out.count(self.WAIT), 1, out)
        self.assertLess(out.index(self.WAIT), out.index("✓ Standalone extensions (uninstalled Perch)"))
        self.assertIn(self.RELOAD, out)  # still open (a Remote window, say): its local windows to reload

    def test_standalone_closed_no_question(self) -> None:
        rc, out = self.run_pipe(self.open_env(0, AGENTIC_WORKS_INSTALL_TTY=self.tty("y")))
        self.assertEqual(rc, 0, out)
        self.assertNotIn(self.WAIT, out)
        self.assertNotIn(self.RELOAD, out)

    def test_standalone_no_terminal_goes_on(self) -> None:
        rc, out = self.run_pipe(self.open_env(9, AGENTIC_WORKS_INSTALL_TTY=str(self.tmp / "no-tty")), "--yes")
        self.assertEqual(rc, 0, out)
        self.assertNotIn(self.WAIT, out)
        self.assertIn(self.RELOAD, out)

    def test_upgrade_never_asks_and_opens_nothing(self) -> None:
        for times, reload in ((9, True), (0, False)):
            with self.subTest(open=bool(times)):
                self.log.write_text("")
                rc, out = self.run_pipe(self.open_env(times, "agenticworks.agentic-works@1.0.0", AGENTIC_WORKS_INSTALL_TTY=self.tty("")))
                self.assertEqual(rc, 0, out)
                self.assertIn(f"✓ Agentic Works (upgraded from 1.0.0 to {VERSION})", out)
                self.assertNotIn(self.WAIT, out)
                self.assertEqual(self.RELOAD in out, reload, out)
                self.assertEqual(self.opens(), [])

    def test_first_install_opens_plain_code(self) -> None:
        # plain `code`, as starting it from the dock does: VS Code brings back the windows it had, each with its
        # layout; --new-window gave an empty window, whose layout VS Code doesn't keep
        rc, out = self.run_pipe(self.open_env(0, ""))
        self.assertEqual(rc, 0, out)
        self.assertIn(f"✓ Agentic Works (installed {VERSION})", out)
        self.assertEqual(self.opens(), ["code "], self.stub_log())
        for args in (("--no-open",), ("--skip", "open"), ("--dry-run",)):
            with self.subTest(args=args):
                self.log.write_text("")
                rc, out = self.run_pipe(self.open_env(0, ""), *args)
                self.assertEqual(rc, 0, out)
                self.assertEqual(self.opens(), [])
        self.assertRegex(out, r"Would open VS Code: \$ \S*/code\n")  # the dry run shows it, with no --new-window


class TestStandalone(_Served):
    """check_standalone: the four standalone extensions go before Agentic Works comes, or Agentic Works doesn't come."""
    # (the standalone step is macOS's: on Linux, Agentic Works has a VS Code of its own; note 811)

    def served_env(self, path: str = "good.vsix", **extra: str) -> dict[str, str]:
        return self.env("macos", self.STUBS, real=("curl",), AGENTIC_WORKS_INSTALL_VSIX_URL=f"{self.url}/{path}", **extra)


    def test_no_standalone_no_question(self) -> None:
        rc, out = self.run_pipe(self.env("macos", ALL_PRESENT, AGENTIC_WORKS_INSTALL_TTY=self.tty("n")))
        self.assertEqual(rc, 0, out)
        self.assertNotIn("Agentic Works replaces", out)
        self.assertNotIn("Standalone", out)
        self.assertEqual(self.logged("--uninstall-extension"), [])

    def test_standalone_yes_uninstalls_then_installs(self) -> None:
        installed = "seanahn.perch@0.9.0 Seanahn.Jay@0.5.0 " + " ".join(f"{c}@1.0.0" for c in COMPANIONS)
        cases = (
            ("answered Y", self.tty("y"), ()),
            ("answered Enter", self.tty(""), ()),
            ("--yes, no terminal", str(self.tmp / "no-tty"), ("--yes",)),
        )
        for name, tty, args in cases:
            with self.subTest(name):
                self.log.write_text("")
                rc, out = self.run_pipe(self.served_env(CODE_EXTENSIONS=installed, AGENTIC_WORKS_INSTALL_TTY=tty), *args)
                self.assertEqual(rc, 0, out)
                if args:
                    self.assertNotIn("[Y/n]", out)
                else:
                    self.assertIn("      Agentic Works replaces Perch and jay. Uninstall them and use Agentic Works? [Y/n]", out)
                self.assertIn("  ✓ Standalone extensions (uninstalled Perch and jay)", out)
                self.assertIn(f"  ✓ Agentic Works (installed {VERSION})", out)
                log = self.stub_log()
                perch = _index(log, "--uninstall-extension seanahn.perch")
                jay = _index(log, "--uninstall-extension seanahn.jay")
                ext = _index(log, "vsix-present ")
                self.assertTrue(0 <= perch < jay < ext, log)
                self.assertNotIn("chirp", "\n".join(self.logged("--uninstall-extension")))
                self.assertEqual(self.leftovers(), [])

    def test_standalone_stop_skips_the_rest(self) -> None:
        installed = f"seanahn.kestrel-prs@0.2.0 seanahn.chirp@0.3.0"
        rc, out = self.run_pipe(self.served_env(CODE_EXTENSIONS=installed, AGENTIC_WORKS_INSTALL_TTY=self.tty("n")))
        self.assertEqual(rc, 1, out)
        self.assertIn("Agentic Works replaces chirp and kestrel. Uninstall them and use Agentic Works? [Y/n]", out)
        ext = [mark for mark in self.marks(out) if mark.startswith("✗ Agentic Works: ")]
        self.assertEqual(len(ext), 1, out)
        self.assertIn("stopped", ext[0])
        self.assertEqual([mark.split(":")[0].split(" (")[0] for mark in self.marks(out)],
                         ["✓ Platform", "✓ VS Code", "✓ code on the PATH", "✗ Agentic Works", "– Companions",
                          "– Settings", "– Icons"], out)
        self.assertIn("  – Companions: skipped — Agentic Works was not installed", out)
        self.assertIn("  – Settings: skipped — Agentic Works was not installed", out)
        self.assertIn("  – Icons: skipped — Agentic Works was not installed", out)
        self.assertEqual(self.opens(), [])  # nor is VS Code opened
        self.assertEqual(self.logged("--install-extension"), [])
        self.assertEqual(self.logged("--uninstall-extension"), [])
        self.assertEqual([line for line in self.stub_log() if line.startswith("gh ")], [])
        self.assertRegex(out, r"\nDone: 3 ✓  3 –  1 ✗\n")

    def test_standalone_gannet_is_replaced_too(self) -> None:
        rc, out = self.run_pipe(self.served_env(CODE_EXTENSIONS="seanahn.gannet@0.5.7", AGENTIC_WORKS_INSTALL_TTY=self.tty("n")))
        self.assertEqual(rc, 1, out)
        self.assertIn("Agentic Works replaces Gannet. Uninstall them and use Agentic Works? [Y/n]", out)

    def test_standalone_gannet_state_is_kept(self) -> None:
        # VS Code deletes an extension's global storage when it is uninstalled: Gannet's machine.json is copied first
        storage = self.home / "Library" / "Application Support" / "Code" / "User" / "globalStorage"
        (storage / "seanahn.gannet").mkdir(parents=True)
        (storage / "seanahn.gannet" / "machine.json").write_text('{"gannet.workspaces": ["/git"]}')
        rc, out = self.run_pipe(self.served_env(CODE_EXTENSIONS="seanahn.gannet@0.5.7"), "--yes")
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ Standalone extensions (uninstalled Gannet)", out)
        self.assertEqual(self.logged("--uninstall-extension"), ["code --uninstall-extension seanahn.gannet"])
        self.assertEqual((storage / "agenticworks.agentic-works" / "machine.json").read_text(), '{"gannet.workspaces": ["/git"]}')
        # Agentic Works' own is never replaced
        (storage / "seanahn.gannet" / "machine.json").write_text('{"gannet.workspaces": ["/other"]}')
        rc, out = self.run_pipe(self.served_env(CODE_EXTENSIONS="seanahn.gannet@0.5.7"), "--yes")
        self.assertEqual(rc, 0, out)
        self.assertEqual((storage / "agenticworks.agentic-works" / "machine.json").read_text(), '{"gannet.workspaces": ["/git"]}')

    def test_no_terminal_without_yes_stops(self) -> None:
        env = self.served_env(CODE_EXTENSIONS="seanahn.jay@0.5.0", AGENTIC_WORKS_INSTALL_TTY=str(self.tmp / "no-tty"))
        rc, out = self.run_pipe(env)
        self.assertEqual(rc, 1, out)
        self.assertNotIn("[Y/n]", out)
        ext = [mark for mark in self.marks(out) if mark.startswith("✗ Agentic Works: ")]
        self.assertEqual(len(ext), 1, out)
        self.assertIn("jay", ext[0])
        self.assertIn("--yes", ext[0])
        self.assertEqual(self.logged("--uninstall-extension"), [])
        self.assertEqual(self.logged("--install-extension"), [])

        # A terminal that gives no answer (end of input) is not a yes either.
        self.log.write_text("")
        rc, out = self.run_pipe({**env, "AGENTIC_WORKS_INSTALL_TTY": "/dev/null"})
        self.assertEqual(rc, 1, out)
        self.assertEqual(self.logged("--uninstall-extension"), [])

    def test_failed_uninstall_installs_no_agentic_works(self) -> None:
        env = self.served_env(CODE_EXTENSIONS="seanahn.perch@0.9.0 seanahn.jay@0.5.0",
                              CODE_FAIL_ON="--uninstall-extension seanahn.jay")
        rc, out = self.run_pipe(env, "--yes")
        self.assertEqual(rc, 1, out)
        ext = [mark for mark in self.marks(out) if mark.startswith("✗ Agentic Works: ")]
        self.assertEqual(len(ext), 1, out)
        self.assertIn("couldn't uninstall jay", ext[0])
        self.assertNotIn("Perch", ext[0])
        self.assertEqual(self.logged("--install-extension"), [])
        self.assertIn("  – Companions: skipped — Agentic Works was not installed", out)
        self.assertNotIn("GitHub", out)


class TestAgenticWorks(_Served):
    """ensure_agentic_works: the release's .vsix, version-aware, SHA-256 checked."""

    def test_same_version_already(self) -> None:
        rc, out = self.run_pipe(self.served_env())
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ Agentic Works (already)", out)
        self.assertEqual(self.logged("--install-extension"), [])

    def test_older_version_upgraded(self) -> None:
        installed = "agenticworks.agentic-works@1.1.9 " + " ".join(f"{c}@1.0.0" for c in COMPANIONS)
        rc, out = self.run_pipe(self.served_env(CODE_EXTENSIONS=installed))
        self.assertEqual(rc, 0, out)
        self.assertIn(f"  ✓ Agentic Works (upgraded from 1.1.9 to {VERSION})\n", out)
        self.assertNotIn("Reload", out)  # VS Code isn't open here; when it is, the summary says so (TestVSCodeOpen)
        installs = self.vsix_installs()
        self.assertEqual(len(installs), 1, self.stub_log())
        self.assertTrue(installs[0].endswith(f"/agentic-works-{VERSION}.vsix"), installs)
        self.assertEqual(len(self.logged("vsix-present ")), 1, self.stub_log())  # the file was there for code
        self.assertEqual(self.leftovers(), [])  # and is gone after

    def test_newer_agentic_works_is_left_alone(self) -> None:
        installed = "agenticworks.agentic-works@1.10.0 " + " ".join(f"{c}@1.0.0" for c in COMPANIONS)  # 1.10 > 1.2
        rc, out = self.run_pipe(self.served_env(CODE_EXTENSIONS=installed))
        self.assertEqual(rc, 0, out)
        self.assertIn(f"  – Agentic Works: 1.10.0 is newer than this installer's {VERSION}; left as is", out)
        self.assertEqual(self.logged("--install-extension"), [])

    def test_prerelease_counts_as_its_release(self) -> None:
        installed = f"agenticworks.agentic-works@{VERSION}-beta.1 " + " ".join(f"{c}@1.0.0" for c in COMPANIONS)
        rc, out = self.run_pipe(self.served_env(CODE_EXTENSIONS=installed))
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ Agentic Works (already)", out)
        for a, b, want in (("1.2.3-beta.1", "1.2.3", "eq"), ("1.2.3", "1.2.4-rc.9", "lt"), ("1.10.0", "1.9.9", "gt")):
            rc, out = self.run_sourced(self.served_env(), 'version_cmp "$1" "$2"', a, b)
            self.assertEqual(out.strip(), want, (a, b))

    def test_curl_installed_for_the_download(self) -> None:
        """Ubuntu/Debian with VS Code but no curl (a minimal system): curl goes in, under the one sudo prompt, before
        the .vsix download."""
        (self.installs / "curl").write_text(f'#!/bin/sh\nexec {shutil.which("curl")} "$@"\n')
        for os_name in ("ubuntu", "debian"):
            with self.subTest(os=os_name):
                self.log.write_text("")
                shutil.rmtree(self.tmp / "stubs", ignore_errors=True)
                env = self.env(os_name, ("code", "sudo", "apt-get", "gh", "git", "claude"), AGENTIC_WORKS_INSTALL_VSIX_URL=f"{self.url}/good.vsix",
                               CODE_EXTENSIONS=" ".join(f"{c}@1.0.0" for c in COMPANIONS))
                rc, out = self.run_pipe(env)
                self.assertEqual(rc, 0, out)
                self.assertIn("Some installs need administrator rights", out)
                self.assertIn(f"  ✓ Agentic Works (installed {VERSION})", out)
                log = self.stub_log()
                curl = _index(log, "sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y curl ca-certificates")
                self.assertTrue(0 <= _index(log, "sudo -v") < curl < _index(log, "vsix-present "), log)

        # A dry run with nothing installed plans curl once, not in each step that needs it.
        rc, out = self.run_pipe(self.env("ubuntu", ("sudo", "apt-get")), "--dry-run")
        self.assertEqual(rc, 0, out)
        self.assertEqual(len([line for line in out.splitlines() if "apt-get install -y curl" in line]), 1, out)

    def test_checksum_case_does_not_matter(self) -> None:
        stamp(self.script, sha=SHA.upper())
        rc, out = self.run_pipe(self.served_env(CODE_EXTENSIONS=" ".join(f"{c}@1.0.0" for c in COMPANIONS)))
        self.assertEqual(rc, 0, out)
        self.assertIn(f"  ✓ Agentic Works (installed {VERSION})", out)

    def test_interrupted_install_leaves_nothing(self) -> None:
        """Ctrl-C (SIGINT to the process group) while code installs the .vsix: its temp dir still goes."""
        env = self.served_env(CODE_EXTENSIONS="", CODE_SLEEP="30")
        proc = subprocess.Popen([shutil.which("bash"), str(self.script)], env=env, stdin=subprocess.DEVNULL,
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
        try:
            for _ in range(200):
                if self.logged("vsix-present"):
                    break
                time.sleep(0.05)
            self.assertTrue(self.logged("vsix-present"), self.stub_log())
            self.assertTrue(self.leftovers())  # there while code runs
            os.killpg(proc.pid, signal.SIGINT)
            self.assertEqual(proc.wait(timeout=10), 130)
        finally:
            if proc.poll() is None:
                os.killpg(proc.pid, signal.SIGKILL)
                proc.wait()
        self.assertEqual(self.leftovers(), [])

    def test_fresh_install(self) -> None:
        installed = " ".join(f"{c}@1.0.0" for c in COMPANIONS)
        rc, out = self.run_pipe(self.served_env(CODE_EXTENSIONS=installed))
        self.assertEqual(rc, 0, out)
        self.assertIn(f"  ✓ Agentic Works (installed {VERSION})", out)
        self.assertNotIn("Reload", out)  # only an upgrade replaces a running Agentic Works
        self.assertEqual(len(self.vsix_installs()), 1, self.stub_log())
        self.assertEqual(self.leftovers(), [])

    def test_checksum_mismatch_refuses(self) -> None:
        rc, out = self.run_pipe(self.served_env("bad.vsix", CODE_EXTENSIONS=""))
        self.assertEqual(rc, 1, out)
        self.assertIn("  ✗ Agentic Works: the download did not match its checksum — run the installer again", out)
        self.assertEqual(self.vsix_installs(), [])
        self.assertEqual(self.logged("vsix-present"), [])
        self.assertEqual(self.leftovers(), [])
        self.assertIn("  ✓ Companions (installed", out)  # the run goes on

    def test_marketplace_blocked(self) -> None:
        """Installing Agentic Works' .vsix makes VS Code fetch its extension pack (the companions) from the Marketplace; with
        the Marketplace blocked that install fails: the Agentic Works line says it may be the Marketplace, and the
        Companions line doesn't claim Agentic Works works."""
        gallery = ("Error while installing extensions: Failed Installing Extensions: anthropic.claude-code "
                   "(getaddrinfo ENOTFOUND marketplace.visualstudio.com)")
        rc, out = self.run_pipe(self.served_env(CODE_EXTENSIONS="", CODE_FAIL_ON="--install-extension",
                                                CODE_FAIL_MSG=gallery))
        self.assertEqual(rc, 1, out)
        ext = [mark for mark in self.marks(out) if mark.startswith("✗ Agentic Works: ")]
        self.assertEqual(len(ext), 1, out)
        self.assertTrue(ext[0].startswith("✗ Agentic Works: VS Code couldn't install it; it also fetches Claude Code, "
                                            "ChatGPT and Agentic Works Audio from the Marketplace, which may be unreachable "
                                            "from here — see "), ext)
        companions = [mark for mark in self.marks(out) if mark.startswith("✗ Companions: ")]
        self.assertEqual(len(companions), 1, out)
        self.assertIn("Perch's tabs need Claude Code or ChatGPT to run an agent", companions[0])
        self.assertNotIn("Agentic Works works", companions[0])
        self.assertIn(gallery, Path(out.split("Details of what failed: ")[1].split()[0]).read_text())

    def test_download_failure_reported(self) -> None:
        rc, out = self.run_pipe(self.served_env("missing.vsix", CODE_EXTENSIONS=""))
        self.assertEqual(rc, 1, out)
        failed = [mark for mark in self.marks(out) if mark.startswith("✗ Agentic Works: ")]
        self.assertEqual(len(failed), 1, out)
        self.assertIn("couldn't download", failed[0])
        self.assertIn(f"{self.url}/missing.vsix", failed[0])
        self.assertEqual(self.vsix_installs(), [])
        self.assertEqual(self.leftovers(), [])

    def test_unstamped_script_refuses(self) -> None:
        rc, out = self.run_pipe(self.served_env(CODE_EXTENSIONS=""), script=SCRIPT)
        self.assertEqual(rc, 1, out)
        failed = [mark for mark in self.marks(out) if mark.startswith("✗ Agentic Works: ")]
        self.assertEqual(len(failed), 1, out)
        self.assertIn("run a released installer", failed[0])
        self.assertEqual(self.vsix_installs(), [])

    def test_dry_run_downloads_nothing(self) -> None:
        rc, out = self.run_pipe(self.served_env(CODE_EXTENSIONS=""), "--dry-run")
        self.assertEqual(rc, 0, out)
        self.assertIn(f"{self.url}/good.vsix", out)
        self.assertIn("  ✓ Agentic Works (dry run)", out)
        self.assertEqual(self.logged("--install-extension"), [])
        self.assertEqual(self.leftovers(), [])

    def test_root_uses_the_user_data_dir(self) -> None:
        """As root on Linux every code call gets --user-data-dir (the CLI refuses without one): Agentic Works' own."""
        rc, out = self.run_sourced(self.served_env(CODE_EXTENSIONS=""), 'id() { echo 0; }; main')
        self.assertEqual(rc, 0, out)
        calls = [line for line in self.raw_log() if line.startswith("code ")]
        self.assertTrue(calls, self.raw_log())
        for line in calls:
            self.assertIn(f"--user-data-dir {self.home}/.local/share/agentic-works/agentic-works/data ", line)


class TestCompanions(_Installer):
    def test_companions_installed_when_missing(self) -> None:
        installed = f"agenticworks.agentic-works@{VERSION} OpenAI.chatgpt@0.4.2"  # listed case doesn't matter
        rc, out = self.run_pipe(self.env("ubuntu", ALL_PRESENT, CODE_EXTENSIONS=installed))
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ Companions (installed anthropic.claude-code, agenticworks.agentic-works-audio)", out)
        installs = [line.split()[-1] for line in self.logged("--install-extension")]
        self.assertEqual(installs, ["anthropic.claude-code", "agenticworks.agentic-works-audio"])

    def test_companion_failure_noted(self) -> None:
        env = self.env("ubuntu", ALL_PRESENT, CODE_EXTENSIONS=f"agenticworks.agentic-works@{VERSION}",
                       CODE_FAIL_ON="--install-extension openai.chatgpt")
        rc, out = self.run_pipe(env)
        self.assertEqual(rc, 1, out)
        failed = [mark for mark in self.marks(out) if mark.startswith("✗ Companions: ")]
        self.assertEqual(len(failed), 1, out)
        self.assertTrue(failed[0].startswith("✗ Companions: openai.chatgpt "), failed)
        self.assertIn("; Agentic Works works, but Perch's tabs need Claude Code or ChatGPT", failed[0])
        installs = [line.split()[-1] for line in self.logged("--install-extension")]
        self.assertEqual(installs, list(COMPANIONS))  # the others still went in

        # the audio companion alone failing says nothing about agents.
        self.log.write_text("")
        rc, out = self.run_pipe({**env, "CODE_FAIL_ON": "--install-extension agenticworks.agentic-works-audio"})
        failed = [mark for mark in self.marks(out) if mark.startswith("✗ Companions: ")]
        self.assertTrue(failed[0].startswith("✗ Companions: agenticworks.agentic-works-audio "), failed)
        self.assertNotIn("ChatGPT", failed[0])

    OLD = "seanahn.perch-audio@0.3.5"
    NEW = "agenticworks.agentic-works-audio"
    REMOVED = "removed seanahn.perch-audio, which Agentic Works Audio replaces"

    def with_old(self, extensions: str, **more: str) -> dict[str, str]:
        return self.env("ubuntu", ALL_PRESENT, CODE_EXTENSIONS=extensions, **more)

    def test_old_audio_removed_once_the_new_one_is_in(self) -> None:
        rc, out = self.run_pipe(self.with_old(f"agenticworks.agentic-works@{VERSION} anthropic.claude-code@2.0.1 "
                                              f"openai.chatgpt@0.4.2 {self.OLD}"))
        self.assertEqual(rc, 0, out)
        self.assertIn(f"  ✓ Companions (installed {self.NEW}; {self.REMOVED})", out)
        self.assertEqual([l.split()[-1] for l in self.logged("--uninstall-extension")], ["seanahn.perch-audio"])

    def test_old_audio_kept_when_the_new_one_fails(self) -> None:
        rc, out = self.run_pipe(self.with_old(f"agenticworks.agentic-works@{VERSION} anthropic.claude-code@2.0.1 "
                                              f"openai.chatgpt@0.4.2 {self.OLD}",
                                              CODE_FAIL_ON=f"--install-extension {self.NEW}"))
        self.assertEqual(rc, 1, out)
        self.assertEqual(self.logged("--uninstall-extension"), [])

    def test_old_audio_removed_when_both_are_there(self) -> None:
        rc, out = self.run_pipe(self.with_old(f"{INSTALLED} {self.OLD}"))
        self.assertEqual(rc, 0, out)
        self.assertIn(f"  ✓ Companions ({self.REMOVED})", out)
        self.assertEqual(len(self.logged("--uninstall-extension")), 1)

    def test_old_audio_removal_failing_is_only_noted(self) -> None:
        rc, out = self.run_pipe(self.with_old(f"{INSTALLED} {self.OLD}",
                                              CODE_FAIL_ON="--uninstall-extension seanahn.perch-audio"))
        self.assertEqual(rc, 0, out)
        line = [l for l in out.splitlines() if l.startswith("  ✓ Companions")]
        self.assertEqual(len(line), 1, out)
        self.assertIn("seanahn.perch-audio is still installed (see ", line[0])
        self.assertIn("): Agentic Works Audio removes it when it starts", line[0])

    def test_old_audio_note_keeps_the_log_it_names(self) -> None:
        rc, out = self.run_pipe(self.with_old(f"{INSTALLED} {self.OLD}",
                                              CODE_FAIL_ON="--uninstall-extension seanahn.perch-audio"))
        self.assertEqual(rc, 0, out)
        log = Path(re.search(r"still installed \(see (\S+)\)", out).group(1))
        self.assertTrue(log.is_file(), f"{log} is gone, though the note names it:\n{out}")
        self.assertIn("--uninstall-extension seanahn.perch-audio", log.read_text())

    def test_old_audio_removal_in_a_dry_run(self) -> None:
        rc, out = self.run_pipe(self.with_old(f"{INSTALLED} {self.OLD}"), "--dry-run")
        self.assertEqual(rc, 0, out)
        self.assertRegex(out, r"\$ .*--uninstall-extension seanahn\.perch-audio")
        self.assertIn("  ✓ Companions (dry run)", out)
        self.assertEqual(self.logged("--uninstall-extension"), [])

    def test_no_vscode_skips_both(self) -> None:
        rc, out = self.run_pipe(self.env("ubuntu", ("gh",)), "--skip", "vscode")
        self.assertIn("  – Agentic Works: VS Code isn't installed", out)
        self.assertIn("  – Companions: VS Code isn't installed", out)


class TestGitHub(_Installer):
    """ensure_github: gh for kestrel's PRs panel; never a sign-in (Agentic Works' walkthrough signs in)."""

    def test_gh_installed_when_missing(self) -> None:
        no_gh = tuple(name for name in ALL_PRESENT if name != "gh")
        cases = (
            ("ubuntu", ("https://cli.github.com/packages/githubcli-archive-keyring.gpg",
                        "/usr/share/keyrings/githubcli-archive-keyring.gpg",
                        "https://cli.github.com/packages stable main", "/etc/apt/sources.list.d/github-cli.list",
                        "apt-get install -y gh"), ("--dearmor",)),
            ("debian", ("https://cli.github.com/packages stable main", "apt-get install -y gh"), ()),
            ("rhel", ("dnf install -y dnf-command\\(config-manager\\)",
                      "dnf config-manager --add-repo https://cli.github.com/packages/rpm/gh-cli.repo",
                      "dnf install -y gh"), ("apt-get", "--repo")),  # --repo gh-cli would hide git, which gh needs
            ("fedora", ("dnf install -y gh",), ("config-manager", "apt-get")),
            ("macos", ("brew install gh",), ("apt-get", "dnf")),
        )
        for os_name, want, never in cases:
            with self.subTest(os=os_name):
                rc, out = self.run_pipe(self.env(os_name, no_gh), "--dry-run")
                self.assertEqual(rc, 0, out)
                lines = out.splitlines()
                github = _index(lines, "… GitHub")
                self.assertGreaterEqual(github, 0, out)
                indexes = [_index(lines[github:], text) for text in want]
                self.assertTrue(all(i >= 0 for i in indexes) and indexes == sorted(indexes), (want, out))
                for text in never:
                    self.assertNotIn(text, "\n".join(lines[github:]))
                self.assertNotIn("gh auth login", out)

        # For real: gh goes in, and is signed in already.
        self.log.write_text("")
        rc, out = self.run_pipe(self.env("ubuntu", no_gh))
        self.assertEqual(rc, 0, out)
        self.assertEqual(len(self.logged("sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y gh")), 1)
        self.assertIn("  ✓ GitHub (added GitHub's package repository, installed gh; signed in as octocat)", out)

        # With GitHub's repository a source already (or on Fedora, from its own): no "added".
        for os_name, source in (("ubuntu", True), ("fedora", False)):
            with self.subTest(os=os_name):
                if source:
                    (self.apt / "sources.list.d" / "github-cli.list").write_text(
                        "deb https://cli.github.com/packages stable main\n")
                rc, out = self.run_pipe(self.env(os_name, no_gh))
                self.assertEqual(rc, 0, out)
                self.assertIn("  ✓ GitHub (installed gh; signed in as octocat)", out)
        rc, out = self.run_pipe(self.env("rhel", no_gh))
        self.assertIn("  ✓ GitHub (added GitHub's package repository, installed gh; signed in as octocat)", out)

    def test_github_apt_source_already_there(self) -> None:
        (self.apt / "sources.list.d" / "github-cli.list").write_text(
            "deb [signed-by=/etc/apt/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main\n")
        rc, out = self.run_pipe(self.env("ubuntu", tuple(n for n in ALL_PRESENT if n != "gh")), "--dry-run")
        self.assertEqual(rc, 0, out)
        self.assertNotIn("githubcli-archive-keyring.gpg", out)
        self.assertIn("apt-get install -y gh", out)

    def test_gh_signed_in_no_question(self) -> None:
        rc, out = self.run_pipe(self.env("ubuntu", ALL_PRESENT, AGENTIC_WORKS_INSTALL_TTY=self.tty("n")))
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ GitHub (already)\n      signed in as octocat\n", out)
        self.assertNotIn("Sign in to GitHub", out)
        self.assertEqual(self.logged("gh auth login"), [])
        self.assertNotIn("credential helper", out)  # this run signed nothing in

    def test_gh_not_signed_in_no_question(self) -> None:
        """Not signed in: no question and no `gh auth login`, with a terminal or with --yes and none."""
        self.gh_auth.unlink()
        tty = self.tty("y", "y")
        no_tty = str(self.tmp / "no-tty")
        for args, env in (((), {"AGENTIC_WORKS_INSTALL_TTY": tty}), (("--yes",), {"AGENTIC_WORKS_INSTALL_TTY": no_tty})):
            with self.subTest(args=args):
                self.log.write_text("")
                rc, out = self.run_pipe(self.env("ubuntu", ALL_PRESENT, **env), *args)
                self.assertEqual(rc, 0, out)
                self.assertIn("  ✓ GitHub (already)\n"
                              "      sign in from Agentic Works' walkthrough in VS Code (Sign in to GitHub)\n", out)
                self.assertNotIn("[Y/n]", out.split("… GitHub")[-1])
                self.assertEqual(self.logged("gh auth login"), [])
                self.assertNotIn("credential helper", out)

        # gh installed by this run, not signed in: the line says what was installed, then where to sign in.
        self.log.write_text("")
        rc, out = self.run_pipe(self.env("fedora", tuple(n for n in ALL_PRESENT if n != "gh")))
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ GitHub (installed gh)\n"
                      "      sign in from Agentic Works' walkthrough in VS Code (Sign in to GitHub)\n", out)
        self.assertEqual(self.logged("gh auth login"), [])


class TestClaudeCLI(_Installer):
    """ensure_claude: Anthropic's installer, downloaded and then run, puts claude in ~/.local/bin."""

    NO_CLAUDE = tuple(name for name in ALL_PRESENT if name != "claude")
    FAKE_INSTALL = 'mkdir -p "$HOME/.local/bin"; : > "$HOME/.local/bin/claude"'
    LOCAL_BIN = "/.local/bin"

    def profile(self) -> str:
        path = self.home / ".profile"
        return path.read_text() if path.exists() else ""

    def test_already_on_the_path(self) -> None:
        rc, out = self.run_pipe(self.env("ubuntu", ALL_PRESENT))
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ Claude Code CLI (already)", out)
        self.assertEqual(self.logged("claude.ai"), [])
        marks = [mark.split(" (")[0] for mark in self.marks(out)]
        self.assertTrue(marks.index("✓ Companions") + 1 == marks.index("✓ Claude Code CLI") ==
                        marks.index("✓ git") - 1 == marks.index("✓ Skill packs") - 2, out)

    def test_already_in_local_bin(self) -> None:
        claude = self.home / ".local" / "bin" / "claude"
        claude.parent.mkdir(parents=True)
        claude.write_text("#!/bin/sh\n")
        rc, out = self.run_pipe(self.env("ubuntu", self.NO_CLAUDE))
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ Claude Code CLI (already)", out)
        self.assertEqual(self.logged("claude.ai"), [])
        self.assertIn(f"{self.home}{self.LOCAL_BIN}", self.profile())  # and new terminals find it

    def test_installed_through_a_downloaded_script(self) -> None:
        env = self.env("ubuntu", self.NO_CLAUDE, CURL_BODY=self.FAKE_INSTALL)
        rc, out = self.run_pipe(env)
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ Claude Code CLI (installed)", out)
        curl = self.logged("curl ")
        self.assertEqual(len(curl), 1, curl)
        self.assertRegex(curl[0], r"^curl -fsSL -o \S+ https://claude\.ai/install\.sh$")
        self.assertTrue((self.home / ".local" / "bin" / "claude").exists())
        self.assertEqual(self.logged("sudo"), [], "needs no sudo")
        text = self.profile()
        self.assertEqual(text.count("# added by agentic-works-install"), 1, text)
        self.assertIn(f'export PATH="{self.home}{self.LOCAL_BIN}:$PATH"', text)
        self.assertEqual([p.name for p in self.tmp.iterdir() if "claude" in p.name], [], "temp file removed")

        # A login shell reading the block finds claude.
        check = subprocess.run([shutil.which("bash"), "-c", f'PATH=/usr/bin:/bin; . "{self.home}/.profile"; '
                                'command -v claude'], capture_output=True, timeout=30, check=False)
        self.assertEqual(check.stdout.decode().strip(), str(self.home / ".local/bin/claude"), check)

        # A rerun: already, and the profile is left alone.
        rc, out = self.run_pipe(env)
        self.assertIn("  ✓ Claude Code CLI (already)", out)
        self.assertEqual(self.profile(), text)

    def test_installer_url_seam(self) -> None:
        env = self.env("ubuntu", self.NO_CLAUDE, CURL_BODY=self.FAKE_INSTALL,
                       AGENTIC_WORKS_INSTALL_CLAUDE_INSTALLER="http://127.0.0.1:9/install.sh")
        rc, out = self.run_pipe(env)
        self.assertEqual(rc, 0, out)
        self.assertEqual(len(self.logged("http://127.0.0.1:9/install.sh")), 1)
        self.assertEqual(self.logged("claude.ai"), [])

    def test_failure_is_reported(self) -> None:
        for name, extra in (("the script makes no claude", {"CURL_BODY": "exit 0"}),
                            ("the script fails", {"CURL_BODY": "exit 3"}),
                            ("the download fails", {"CURL_FAIL_ON": "claude.ai"})):
            with self.subTest(name):
                # (--skip launcher: it puts ~/.local/bin on the PATH itself)
                rc, out = self.run_pipe(self.env("ubuntu", self.NO_CLAUDE, **extra), "--skip", "launcher")
                self.assertEqual(rc, 1, out)
                self.assertRegex(out, r"  ✗ Claude Code CLI: couldn't be installed; see \S+agentic-works-install-log")
                self.assertNotIn(f"{self.home}{self.LOCAL_BIN}", self.profile())
                self.assertEqual([p.name for p in self.tmp.iterdir() if "claude" in p.name], [])

    def test_dry_run_prints_the_commands(self) -> None:
        rc, out = self.run_pipe(self.env("ubuntu", self.NO_CLAUDE), "--dry-run")
        self.assertEqual(rc, 0, out)
        lines = out.splitlines()
        download = _index(lines, "curl -fsSL -o ")
        claude = _index(lines[download + 1:], "bash ")
        self.assertTrue(any("https://claude.ai/install.sh" in line for line in lines), out)
        self.assertGreaterEqual(claude, 0, out)
        self.assertIn("  ✓ Claude Code CLI (dry run)", out)
        self.assertEqual([line for line in self.stub_log() if line.startswith(("curl", "sudo"))], [])
        self.assertFalse((self.home / ".local").exists())

    def test_skip_claude(self) -> None:
        rc, out = self.run_pipe(self.env("ubuntu", self.NO_CLAUDE), "--skip", "claude")
        self.assertEqual(rc, 0, out)
        self.assertIn("  – Claude Code CLI: skipped (--skip claude)", out)
        self.assertEqual(self.logged("claude.ai"), [])

    def test_local_bin_already_on_the_path_adds_nothing(self) -> None:
        bin_dir = self.home / ".local" / "bin"
        env = self.env("ubuntu", self.NO_CLAUDE, CURL_BODY=self.FAKE_INSTALL)
        rc, out = self.run_sourced(env, f'ORIG_PATH="{bin_dir}:$ORIG_PATH"; main')
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ Claude Code CLI (installed)", out)
        self.assertNotIn(self.LOCAL_BIN, self.profile())

    def test_local_bin_goes_inside_the_existing_block(self) -> None:
        (self.home / ".profile").write_text("# mine\n\n# added by agentic-works-install\n"
                                            'export PATH="/opt/code/bin:$PATH"\n# end agentic-works-install\n# after\n')
        env = self.env("ubuntu", self.NO_CLAUDE, CURL_BODY=self.FAKE_INSTALL)
        rc, out = self.run_pipe(env)
        self.assertEqual(rc, 0, out)
        lines = self.profile().splitlines()
        self.assertEqual(lines.count("# added by agentic-works-install"), 1, lines)
        self.assertEqual(lines.count("# end agentic-works-install"), 1, lines)
        local = next(i for i, line in enumerate(lines) if self.LOCAL_BIN in line)
        self.assertTrue(lines.index("# added by agentic-works-install") < local < lines.index("# end agentic-works-install"), lines)
        self.assertEqual(lines[-1], "# after")

    def test_stopped_at_the_standalone_four_skips_it(self) -> None:
        rc, out = self.run_pipe(self.env("macos", self.NO_CLAUDE, CODE_EXTENSIONS="seanahn.chirp@0.3.0",
                                         AGENTIC_WORKS_INSTALL_TTY=self.tty("n")))
        self.assertEqual(rc, 1, out)
        self.assertNotIn("Claude Code CLI", out)
        self.assertEqual(self.logged("claude.ai"), [])


class TestGit(_Installer):
    """ensure_git (step 4a): `git --version` has to run; and Homebrew's shellenv for a Homebrew-installed tool."""

    NO_GIT = tuple(name for name in ALL_PRESENT if name != "git")

    def git_stubs(self, env: dict[str, str], clt: bool = True) -> None:
        self.clt_stub(env)

    def test_git_present_already(self) -> None:
        rc, out = self.run_pipe(self.env("ubuntu", ALL_PRESENT))
        self.assertEqual(rc, 0, out)
        marks = [mark.split(" (")[0] for mark in self.marks(out)]
        self.assertEqual(marks[marks.index("✓ Companions") + 1:marks.index("✓ GitHub")],
                         ["✓ Claude Code CLI", "✓ git", "✓ Skill packs"], out)
        self.assertIn("  ✓ git (already)", out)
        self.assertEqual(self.logged("install -y git"), [])
        self.assertIn("git --version", self.stub_log())

    def test_git_missing_linux_installs_package(self) -> None:
        for os_name, pm in (("ubuntu", "apt-get"), ("rhel", "dnf"), ("debian", "apt-get"), ("fedora", "dnf")):
            with self.subTest(os=os_name):
                self.log.write_text("")
                rc, out = self.run_pipe(self.env(os_name, self.NO_GIT))
                self.assertEqual(rc, 0, out)
                if pm == "apt-get":  # updated first, and never asking: as the other apt installs are
                    self.assertEqual(self.logged("apt-get"), ["sudo apt-get update",
                                     "sudo env DEBIAN_FRONTEND=noninteractive apt-get install -y git"], out)
                else:
                    self.assertEqual(self.logged(f"sudo {pm} install -y git"), [f"sudo {pm} install -y git"], out)
                self.assertIn("  ✓ git (installed)", out)
                self.assertIn("  - git\n", out)  # the up-front list of what this run adds system-wide

    def test_git_install_failure(self) -> None:
        env = self.env("ubuntu", self.NO_GIT)
        (Path(env["PATH"].split(":")[0]) / "sudo").write_text("#!/bin/sh\nexit 1\n")
        rc, out = self.run_pipe(env)
        self.assertEqual(rc, 1, out)
        self.assertRegex(out, r"  ✗ git: couldn't be installed; see \S+agentic-works-install-log")

    def test_broken_git_is_installed_over(self) -> None:
        rc, out = self.run_pipe(self.env("ubuntu", ALL_PRESENT, GIT_BROKEN="1"))
        self.assertEqual(rc, 0, out)
        self.assertEqual(len(self.logged("apt-get install -y git")), 1, out)

    def test_dry_run_prints_the_install(self) -> None:
        rc, out = self.run_pipe(self.env("ubuntu", self.NO_GIT), "--dry-run")
        self.assertEqual(rc, 0, out)
        self.assertIn("apt-get install -y git", out)
        self.assertIn("  ✓ git (dry run)", out)

    def test_macos_apple_git_without_clt_is_not_run(self) -> None:
        rc, out = self.run_pipe(self.env("macos", ALL_PRESENT, AGENTIC_WORKS_INSTALL_GIT="/usr/bin/git", XCODE_SELECT_FAIL="1"),
                                "--skip", "settings", "--skip", "icons")
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.logged("brew install git"), [f"brew install git"])
        self.assertEqual(self.logged("git --version"), [], "the shim would open Apple's dialog")
        self.assertIn("  ✓ git (installed)", out)

    def test_macos_apple_git_with_clt_is_run(self) -> None:
        rc, out = self.run_pipe(self.env("macos", ALL_PRESENT, AGENTIC_WORKS_INSTALL_GIT="/usr/bin/git"))
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.logged("brew install git"), [])
        self.assertIn("  ✓ git (already)", out)

    def test_macos_git_without_brew_waits_for_clt(self) -> None:
        no_brew = tuple(name for name in self.NO_GIT if name != "brew")
        clt = self.tmp / "clt"
        env = self.env("macos", no_brew, AGENTIC_WORKS_INSTALL_CLT_WAIT="3", CLT_FILE=str(clt))
        self.git_stubs(env)
        rc, out = self.run_pipe(env)
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.logged("xcode-select --install"), ["xcode-select --install"])
        self.assertIn("  ✓ git (installed)", out)

        # Apple's dialog never finishes: the wait ends, and says what to do. The steps after it run.
        clt.unlink()
        env = self.env("macos", no_brew, AGENTIC_WORKS_INSTALL_CLT_WAIT="2", CLT_FILE=str(clt), CLT_NEVER="1")
        self.git_stubs(env)
        started = time.time()
        rc, out = self.run_pipe(env)
        self.assertEqual(rc, 1, out)
        self.assertLess(time.time() - started, 20)
        marks = [mark.split(" (")[0] for mark in self.marks(out)]
        after = marks.index("✓ Claude Code CLI") + 1
        self.assertEqual(marks[after:after + 3],
                         ["✗ git: finish the Command Line Tools install Apple opened, then run the installer again",
                          "✓ Skill packs", "✓ GitHub"], out)
        self.assertRegex(out, r"\nDone: \d+ ✓  0 –  1 ✗\n")

    def test_macos_git_with_clt_and_no_brew_is_already(self) -> None:
        no_brew = tuple(name for name in ALL_PRESENT if name != "brew")
        rc, out = self.run_pipe(self.env("macos", no_brew))
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ git (already)", out)

    def test_brew_shellenv_when_gh_came_from_brew(self) -> None:
        stubs = tuple(name for name in ALL_PRESENT if name not in ("brew", "gh"))
        env = self.env("macos", stubs, SHELL="/bin/zsh")
        brew_dir = self.tmp / "brewbin"
        _write_stubs(brew_dir, ("brew",))
        env["PATH"] = f"{brew_dir}:{env['PATH']}"
        rc, out = self.run_sourced(env, 'ORIG_PATH=/usr/bin:/bin; main')
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.logged("brew install gh"), ["brew install gh"])
        self.assertIn("  ✓ Homebrew on the PATH (.zprofile)", out)
        text = (self.home / ".zprofile").read_text()
        self.assertTrue(text.endswith(f'# added by agentic-works-install: Homebrew\n[ -x {brew_dir}/brew ] && '
                                      f'eval "$({brew_dir}/brew shellenv)"\n# end agentic-works-install\n'), text)

    def test_brew_shellenv_once(self) -> None:
        stubs = tuple(name for name in ALL_PRESENT if name not in ("brew", "gh"))
        env = self.env("macos", stubs, SHELL="/bin/zsh")
        brew_dir = self.tmp / "brewbin"
        _write_stubs(brew_dir, ("brew",))
        env["PATH"] = f"{brew_dir}:{env['PATH']}"
        for _ in (1, 2):
            rc, out = self.run_sourced(env, 'ORIG_PATH=/usr/bin:/bin; main')
            self.assertEqual(rc, 0, out)
        self.assertEqual((self.home / ".zprofile").read_text().count("brew shellenv"), 1)
        self.assertIn("  ✓ Homebrew on the PATH (already)", out)

    def test_brew_resolved_tool_gets_shellenv(self) -> None:
        """Homebrew wasn't used this run, but git resolves inside its bin directory: new terminals need the line."""
        env = self.env("macos", tuple(name for name in ALL_PRESENT if name not in ("brew", "git")), SHELL="/bin/zsh")
        brew_dir = self.tmp / "brewbin"
        _write_stubs(brew_dir, ("brew", "git"))
        env["PATH"] = f"{brew_dir}:{env['PATH']}"
        rc, out = self.run_sourced(env, 'ORIG_PATH=/usr/bin:/bin; main')
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.logged("brew install"), [])
        self.assertIn("brew shellenv", (self.home / ".zprofile").read_text())

    def test_no_homebrew_line_without_homebrew(self) -> None:
        rc, out = self.run_pipe(self.env("ubuntu", ALL_PRESENT))
        self.assertNotIn("Homebrew on the PATH", out)
        rc, out = self.run_sourced(self.env("macos", tuple(name for name in ALL_PRESENT if name != "brew")),
                                   'ORIG_PATH=/usr/bin:/bin; main')
        self.assertNotIn("Homebrew on the PATH", out)

    def test_skip_git_and_homebrew(self) -> None:
        rc, out = self.run_pipe(self.env("ubuntu", self.NO_GIT), "--skip", "git", "--skip", "homebrew")
        self.assertEqual(rc, 0, out)
        self.assertIn("  – git: skipped (--skip git)", out)
        self.assertEqual(self.logged("install -y git"), [])
        rc, out = self.run_sourced(self.env("macos", ALL_PRESENT), 'ORIG_PATH=/usr/bin:/bin; main --skip homebrew')
        self.assertIn("  – Homebrew on the PATH: skipped (--skip homebrew)", out)

    def test_stopped_at_the_standalone_four_skips_git(self) -> None:
        rc, out = self.run_pipe(self.env("macos", self.NO_GIT, CODE_EXTENSIONS="seanahn.chirp@0.3.0",
                                         AGENTIC_WORKS_INSTALL_TTY=self.tty("n")))
        self.assertEqual(rc, 1, out)
        self.assertNotIn("git", "\n".join(self.marks(out)))
        self.assertEqual(self.logged("install -y git"), [])


class TestApplePython(_Installer):
    """A Mac's own python3 is a placeholder until Apple's Command Line Tools are there: run, it opens Apple's install
    dialog and does nothing. --profile's step needs python3 and comes before git's, the one that asks Apple for the
    tools: on a Mac with VS Code and neither Homebrew nor the tools, the run stopped there (2026-11-28). The Profile
    step brings the tools itself: with Homebrew, which has nothing to answer, when this run installs Homebrew anyway
    (for gh); else from Apple's own installer window, waited for."""

    NAME = "Acme Works"
    MAC = ("code", "sudo", "curl", "claude", "python3", "xcode-select")  # VS Code is there; no Homebrew, no gh
    NEVER_RAN = "Apple's placeholder was run: it opens Apple's install dialog"

    def mac(self, stubs: tuple[str, ...] = MAC, **extra: str) -> dict[str, str]:
        """A Mac without the tools: the python3 on the PATH is taken for Apple's placeholder, and git is Apple's too."""
        seams = {"CLT_FILE": str(self.tmp / "clt"), "AGENTIC_WORKS_INSTALL_CLT_WAIT": "3",
                 "AGENTIC_WORKS_INSTALL_GIT": "/usr/bin/git"}
        env = self.env("macos", stubs, **{**seams, **extra})
        env["AGENTIC_WORKS_INSTALL_APPLE_PYTHON3"] = str(Path(env["PATH"].split(":")[0]) / "python3")
        self.clt_stub(env)
        return env

    def homebrew(self, env: dict[str, str]) -> dict[str, str]:
        """Homebrew's installer, as curl downloads it: brew on the PATH and, as the real one does on a Mac without
        them, Apple's Command Line Tools."""
        stubs, made = env["PATH"].split(":")[0], self.tmp / "homebrew"
        _write_stubs(made, ("brew",))
        env["CURL_BODY"] = f'cat "{made}/brew" > "{stubs}/brew"; chmod 755 "{stubs}/brew"; : > "$CLT_FILE"'
        return env

    def python3_calls(self) -> list[str]:
        return [line for line in self.stub_log() if line.startswith("python3 ")]

    def first_python3(self) -> int:
        """Where in the stub log python3 first ran."""
        return next(i for i, line in enumerate(self.stub_log()) if line.startswith("python3 "))

    def test_the_tools_come_with_homebrew_when_this_run_installs_it_anyway(self) -> None:
        rc, out = self.run_pipe(self.homebrew(self.mac()), "--profile", self.NAME)
        self.assertEqual(rc, 0, out)
        self.assertIn("      python3 needs Apple's Command Line Tools, which come with Homebrew\n", out)
        self.assertIn("  ✓ Profile Acme Works (made)\n", out)
        self.assertEqual(len(self.logged("Homebrew/install")), 1, self.stub_log())
        self.assertEqual(self.logged("xcode-select --install"), [], "no window of Apple's to answer")
        self.assertLess(_index(self.stub_log(), "Homebrew/install"), self.first_python3(), self.NEVER_RAN)
        self.assertEqual(self.python3_calls()[0], f"python3 {HELPER} vscode-profile Acme Works")
        # the steps after find them there: git is Apple's, and gh comes through the Homebrew just installed
        self.assertIn("  ✓ git (already)\n", out)
        self.assertEqual(self.logged("brew install"), ["brew install gh"])
        self.assertEqual([mark for mark in self.marks(out) if mark.startswith("✗")], [], out)

    def test_apples_installer_when_homebrew_isnt_coming(self) -> None:
        cases = (("gh is there", self.MAC + ("gh",), ()),
                 ("the GitHub step is skipped", self.MAC, ("--skip", "github")),
                 ("Homebrew is there", self.MAC + ("brew",), ()))
        for name, stubs, args in cases:
            with self.subTest(name):
                self.log.write_text("")
                (self.tmp / "clt").unlink(missing_ok=True)
                rc, out = self.run_pipe(self.mac(stubs), "--profile", self.NAME, *args)
                self.assertEqual(rc, 0, out)
                self.assertIn("      python3 needs Apple's Command Line Tools; Apple's installer window opens next\n", out)
                self.assertEqual(self.logged("xcode-select --install"), ["xcode-select --install"])
                self.assertEqual(self.logged("Homebrew/install"), [], "Homebrew isn't installed for the tools alone")
                self.assertLess(_index(self.stub_log(), "xcode-select --install"), self.first_python3(), self.NEVER_RAN)
                self.assertIn("  ✓ Profile Acme Works (made)\n", out)
                self.assertIn("  ✓ git (already)\n", out)

    def test_apples_install_not_finished_stops_the_run(self) -> None:
        env = self.mac(self.MAC + ("gh",), CLT_NEVER="1", AGENTIC_WORKS_INSTALL_CLT_WAIT="2")
        started = time.time()
        rc, out = self.run_pipe(env, "--profile", self.NAME)
        self.assertEqual(rc, 1, out)
        self.assertLess(time.time() - started, 20)
        why = "finish the Command Line Tools install Apple opened, then run the installer again"
        self.assertIn(f"  ✗ Profile Acme Works: {why}\n", out)
        self.assertIn(f"  ✗ Agentic Works: there is no VS Code profile Acme Works to install into ({why})\n", out)
        self.assertEqual(self.python3_calls(), [], self.NEVER_RAN)
        self.assertEqual(self.logged("--install-extension"), [], "nothing goes into the user's own profile")

    def test_apples_installer_that_doesnt_start_stops_the_run(self) -> None:
        env = self.mac(self.MAC + ("gh",))
        (Path(env["PATH"].split(":")[0]) / "xcode-select").write_text(
            '#!/bin/sh\nprintf \'%s\\n\' "xcode-select $*" >> "$STUB_LOG"\nexit 1\n')
        started = time.time()
        rc, out = self.run_pipe(env, "--profile", self.NAME)
        self.assertEqual(rc, 1, out)
        self.assertLess(time.time() - started, 3, "nothing to wait for")
        self.assertRegex(out, r"  ✗ Profile Acme Works: python3 needs Apple's Command Line Tools, and their install "
                              r"couldn't be started; see \S+agentic-works-install-log")
        self.assertEqual(self.python3_calls(), [], self.NEVER_RAN)

    def test_homebrew_that_cant_be_installed_stops_the_run(self) -> None:
        # an account that isn't an administrator: no window of Apple's after it, which would ask for one too
        env = self.mac(CURL_BODY="exit 1")
        (Path(env["PATH"].split(":")[0]) / "sudo").write_text('#!/bin/sh\n[ "$1" = -v ] && exit 1\nexit 0\n')
        rc, out = self.run_pipe(env, "--profile", self.NAME)
        self.assertEqual(rc, 1, out)
        self.assertRegex(out, r"  ✗ Profile Acme Works: python3 needs Apple's Command Line Tools, which come with "
                              r"Homebrew, which needs an administrator account; see \S+agentic-works-install-log")
        self.assertEqual(self.logged("xcode-select --install"), [])
        self.assertEqual(self.python3_calls(), [], self.NEVER_RAN)
        self.assertRegex(out, r"  ✗ Agentic Works: there is no VS Code profile Acme Works to install into \(python3 needs")

    def test_dry_run_prints_how_the_tools_come(self) -> None:
        for name, stubs, shown in (("with Homebrew", self.MAC, "Homebrew/install/HEAD/install.sh"),
                                   ("from Apple", self.MAC + ("gh",), "$ xcode-select --install")):
            with self.subTest(name):
                self.log.write_text("")
                rc, out = self.run_pipe(self.mac(stubs), "--profile", self.NAME, "--dry-run")
                self.assertEqual(rc, 0, out)
                lines = out.splitlines()
                begun, ended = _index(lines, "… Profile Acme Works"), _index(lines, "  ✓ Profile Acme Works (dry run)")
                self.assertTrue(0 <= begun < _index(lines, shown) < ended, out)
                self.assertTrue(begun < _index(lines, f"$ python3 {HELPER} vscode-profile 'Acme Works'") < ended, out)
                self.assertEqual([line for line in self.stub_log() if not line.startswith(("xcode-select -p", "code "))],
                                 [], "a dry run changes nothing")

    def test_the_ai_icon_waits_for_the_python3_this_run_brings(self) -> None:
        """The AI icon's step comes right after Agentic Works', before the git step brings Apple's tools (and with them
        python3): it is tried again after the look's steps, so the company's mark still goes in, once."""
        company = self.home / ".config" / "agentic-works" / "company.json"
        company.parent.mkdir(parents=True)
        company.write_text('{"name": "Acme Works"}')
        rc, out = self.run_pipe(self.mac(self.MAC + ("gh",), PY_AI_ICON_OUT="the company's mark, mark.svg"))
        self.assertEqual(rc, 0, out)
        self.assertLess(_index(self.stub_log(), "xcode-select --install"), self.first_python3(), self.NEVER_RAN)
        self.assertEqual(self.python3_calls(), [f"python3 {HELPER} {sub}" for sub in ("vscode-settings", "vscode-layout",
                                                                                    "ai-icon")], out)
        self.assertIn("  ✓ AI icon (the company's mark, mark.svg)\n", out)

    def test_a_python3_that_isnt_apples_placeholder_brings_nothing(self) -> None:
        # none at all (not on a Mac as Apple ships it, nor on Linux): as before, the step says to install one
        # (macOS only: --profile is gone on Linux, note 811)
        for os_name, how in (("macos", "install it (Homebrew: brew install python)"),):
            with self.subTest(os=os_name):
                self.log.write_text("")
                stubs = tuple(name for name in self.MAC if name != "python3") + ("gh", "git", "apt-get")
                rc, out = self.run_pipe(self.env(os_name, stubs), "--profile", self.NAME)
                self.assertEqual(rc, 1, out)
                self.assertIn(f"  ✗ Profile Acme Works: python3 is not installed; {how}, then run the installer again\n", out)
                self.assertEqual(self.logged("xcode-select --install") + self.logged("Homebrew/install"), [])


class TestLook(_Installer):
    """apply_settings and apply_icons through the helper, then open_vscode."""

    def python3_calls(self) -> list[str]:
        return [line for line in self.stub_log() if line.startswith("python3 ")]

    def test_settings_and_icons_applied(self) -> None:
        rc, out = self.run_pipe(self.env("ubuntu", ALL_PRESENT))
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.python3_calls(), [f"python3 {HELPER} vscode-settings",
                                                f"python3 {HELPER} vscode-layout"])
        self.assertIn("  ✓ Settings (added to settings.json)", out)
        self.assertIn("  ✓ Icons (activity bar, editor title bar and panel trimmed)", out)
        lines = out.splitlines()
        self.assertTrue(_index(lines, "✓ GitHub") < _index(lines, "✓ Settings") < _index(lines, "✓ Icons"), out)

        # Exit 2: skipped, the helper's reason as the detail; exit 1: failed.
        self.log.write_text("")
        env = self.env("ubuntu", ALL_PRESENT, PY_LAYOUT_RC="2",
                       PY_LAYOUT_OUT="VS Code is running: quit VS Code and rerun.", PY_SETTINGS_RC="1")
        rc, out = self.run_pipe(env)
        self.assertEqual(rc, 1, out)
        self.assertIn("  – Icons: VS Code is running: quit VS Code and rerun\n", out)
        failed = [mark for mark in self.marks(out) if mark.startswith("✗ Settings: ")]
        self.assertEqual(len(failed), 1, out)
        self.assertIn("see ", failed[0])
        self.log.write_text("")
        rc, out = self.run_pipe({**env, "PY_SETTINGS_RC": "3", "PY_SETTINGS_OUT": "half a thought"})
        self.assertEqual(rc, 1, out)
        self.assertIn("  ✗ Settings: couldn't write VS Code's settings; see ", out)
        self.assertNotIn("half a thought", out)

        # --dry-run prints the helper's commands and runs neither.
        self.log.write_text("")
        rc, out = self.run_pipe(self.env("ubuntu", ALL_PRESENT), "--dry-run")
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.python3_calls(), [])
        self.assertIn(f"$ python3 {HELPER} vscode-settings", out)
        self.assertIn(f"$ python3 {HELPER} vscode-layout", out)
        self.assertIn("  ✓ Settings (dry run)", out)
        self.assertIn("  ✓ Icons (dry run)", out)

        # What the helper says after writing the icons (the company file's activity bar, or why it wasn't used) goes
        # under the Icons line.
        self.log.write_text("")
        env = self.env("ubuntu", ALL_PRESENT, PY_LAYOUT_OUT="the company file's activity bar: repos, ai")
        rc, out = self.run_pipe(env)
        self.assertEqual(rc, 0, out)
        lines = out.splitlines()
        at = _index(lines, "✓ Icons (activity bar, editor title bar and panel trimmed)")
        self.assertEqual(lines[at + 1], "      the company file's activity bar: repos, ai", out)

    def test_the_company_mark_on_the_ai_bar(self) -> None:
        """A company file: the helper's ai-icon right after Agentic Works is installed, into Agentic Works' own folders
        (note 101), so that a run stopped later still leaves the mark in; a line only when the helper says something.
        No company file, or --skip icons: not asked."""
        company = self.home / ".config" / "agentic-works" / "company.json"
        settings, layout, ai_icon = (f"python3 {HELPER} {sub}" for sub in ("vscode-settings", "vscode-layout", "ai-icon"))
        rc, out = self.run_pipe(self.env("ubuntu", ALL_PRESENT, PY_AI_ICON_OUT="the company's mark, mark.svg"))
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.python3_calls(), [settings, layout], "no company file")
        self.assertNotIn("AI icon", out)

        company.parent.mkdir(parents=True)
        company.write_text('{"name": "Acme Works"}')
        for extra, line, want_rc in [
            ({}, None, 0),  # the company names no mark: the helper says nothing, nor does the checklist
            ({"PY_AI_ICON_OUT": "the company's mark, mark.svg"}, "  ✓ AI icon (the company's mark, mark.svg)\n", 0),
            ({"PY_AI_ICON_OUT": "already set"}, "  ✓ AI icon (already)\n", 0),
            ({"PY_AI_ICON_OUT": "the Agentic Works installed here is too old to show it", "PY_AI_ICON_RC": "2"},
             "  – AI icon: the Agentic Works installed here is too old to show it\n", 0),
            ({"PY_AI_ICON_OUT": "half a thought", "PY_AI_ICON_RC": "1"},
             "  ✗ AI icon: couldn't put the company's mark in; see ", 1),
        ]:
            with self.subTest(extra=extra):
                self.log.write_text("")
                rc, out = self.run_pipe(self.env("ubuntu", ALL_PRESENT, **extra))
                self.assertEqual(rc, want_rc, out)
                self.assertEqual(self.python3_calls(), [ai_icon, settings, layout])
                log = self.stub_log()
                after = log[log.index(ai_icon) + 1:log.index(ai_icon) + 4]
                self.assertTrue(any(re.fullmatch(r"extensions-dir \S+/extensions", entry) for entry in after), after)
                self.assertNotIn("half a thought", out)
                if line is None:
                    self.assertNotIn("AI icon", out)
                else:
                    self.assertIn(line, out)
                    lines = out.splitlines()
                    self.assertEqual(_index(lines, " AI icon"), _index(lines, " Agentic Works (") + 1, out)

        # where the company file says, as Agentic Works reads it (AGENTIC_WORKS_COMPANY_FILE)
        elsewhere = self.tmp / "elsewhere.json"
        company.rename(elsewhere)
        self.log.write_text("")
        rc, out = self.run_pipe(self.env("ubuntu", ALL_PRESENT, AGENTIC_WORKS_COMPANY_FILE=str(elsewhere)))
        self.assertEqual((rc, self.python3_calls()), (0, [ai_icon, settings, layout]), out)
        elsewhere.rename(company)

        # --dry-run: the command, not run; --skip icons: not asked either
        self.log.write_text("")
        rc, out = self.run_pipe(self.env("ubuntu", ALL_PRESENT), "--dry-run")
        self.assertEqual((rc, self.python3_calls()), (0, []), out)
        self.assertIn(f"$ python3 {HELPER} ai-icon", out)
        self.assertIn("  ✓ AI icon (dry run)", out)
        self.log.write_text("")
        rc, out = self.run_pipe(self.env("ubuntu", ALL_PRESENT, PY_AI_ICON_OUT="the company's mark, mark.svg"),
                                "--skip", "icons")
        self.assertEqual((rc, self.python3_calls()), (0, [settings]), out)
        self.assertNotIn("AI icon", out)

    def test_a_run_stopped_later_leaves_the_mark_in(self) -> None:
        """Ctrl-C at a later step (here the skill packs, hanging) still leaves the company's mark in, for the VS Code
        started after it (Sean, 2026-12-12: the bird came back after a run stopped there)."""
        company = self.home / ".config" / "agentic-works" / "company.json"
        company.parent.mkdir(parents=True)
        company.write_text('{"name": "Acme Works"}')
        env = self.env("ubuntu", ALL_PRESENT, PY_AI_ICON_OUT="the company's mark, mark.svg", CLAUDE_PLUGIN_SLEEP="30")
        proc = subprocess.Popen([shutil.which("bash"), str(self.script)], env=env, stdin=subprocess.DEVNULL,
                                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)
        try:
            for _ in range(200):
                if self.logged("claude plugin"):
                    break
                time.sleep(0.05)
            self.assertTrue(self.logged("claude plugin"), self.stub_log())
            os.killpg(proc.pid, signal.SIGINT)
            self.assertEqual(proc.wait(timeout=10), 130)
        finally:
            if proc.poll() is None:
                os.killpg(proc.pid, signal.SIGKILL)
                proc.wait()
        # the mark is in; the settings and the icon layout, whose steps come after the skill packs', are not
        self.assertEqual(self.python3_calls(), [f"python3 {HELPER} ai-icon"], self.stub_log())

    def test_codebase_search_flag(self) -> None:
        """Off unless --codebase-search (Agentic Works' walkthrough offers it); never asked; --no-codebase-search still accepted."""
        question = "Turn on codebase search"
        hint = "to search by meaning too, run Agents: Install Codebase Search by Meaning"
        for label, args, on in [
            ("default", (), False),
            ("--codebase-search", ("--codebase-search",), True),
            ("--no-codebase-search (0.2.0-0.3.3)", ("--no-codebase-search",), False),
        ]:
            with self.subTest(label):
                self.log.write_text("")
                env = self.env("ubuntu", ALL_PRESENT, AGENTIC_WORKS_INSTALL_TTY=self.tty("y"),
                               PY_SETTINGS_OUT="codebase search added" if on else "")
                rc, out = self.run_pipe(env, *args)
                self.assertEqual(rc, 0, out)
                want = f"python3 {HELPER} vscode-settings" + (" --codebase-search" if on else "")
                self.assertEqual(self.python3_calls()[0], want, out)
                self.assertNotIn(question, out)
                self.assertEqual(hint in out, on, out)

    def test_codebase_search_asked_for_and_left_off_says_so(self) -> None:
        """It was turned off in VS Code, which a run keeps: said under the step, not that it is there or was added."""
        why = "      codebase search stays off, as it was turned off in VS Code; to turn it on, run Agents: Toggle Codebase Search there\n"
        for said, step in [
            ("already set; codebase search left off", "  ✓ Settings (already)\n"),
            ("codebase search left off", "  ✓ Settings (added to settings.json)\n"),
        ]:
            with self.subTest(said):
                rc, out = self.run_pipe(self.env("ubuntu", ALL_PRESENT, PY_SETTINGS_OUT=said), "--codebase-search")
                self.assertEqual(rc, 0, out)
                self.assertIn(step + why, out)
                self.assertNotIn("codebase search is on", out)

    def test_teams_app_reaches_the_settings_step(self) -> None:
        """--teams-app goes to the helper as given; without it, no --teams-app."""
        app = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d:contoso.onmicrosoft.com"
        rc, out = self.run_pipe(self.env("ubuntu", ALL_PRESENT), "--teams-app", app, "--no-codebase-search")
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.python3_calls()[0], f"python3 {HELPER} vscode-settings --teams-app {app}")
        self.assertIn("  ✓ Settings (added to settings.json)", out)
        self.log.write_text("")
        rc, out = self.run_pipe(self.env("ubuntu", ALL_PRESENT), "--teams-app", app, "--dry-run")
        self.assertEqual(rc, 0, out)
        self.assertIn(f"$ python3 {HELPER} vscode-settings --teams-app {app}", out)
        self.log.write_text("")
        rc, out = self.run_pipe(self.env("ubuntu", ALL_PRESENT, AGENTIC_WORKS_INSTALL_TTY=str(self.tmp / "no-tty")))
        self.assertEqual(rc, 0, out)
        self.assertNotIn("--teams-app", self.python3_calls()[0])

    def test_helper_found_beside_the_script(self) -> None:
        """Without AGENTIC_WORKS_INSTALL_HELPER, the helper next to the script is used, as in a clone."""
        env = self.env("ubuntu", ALL_PRESENT)
        del env["AGENTIC_WORKS_INSTALL_HELPER"]
        rc, out = self.run_pipe(env, script=SCRIPT)  # unstamped: Agentic Works fails, the rest goes on
        self.assertEqual(rc, 1, out)
        self.assertEqual(self.python3_calls()[0], f"python3 {HELPER} vscode-settings")
        self.assertIn("  ✓ Settings (added to settings.json)", out)

        self.log.write_text("")
        rc, out = self.run_pipe(env)  # the stamped copy has no helper beside it
        self.assertEqual(rc, 1, out)
        self.assertEqual(self.python3_calls(), [])
        self.assertIn("  ✗ Settings: ", out)

    def test_used_vscode_keeps_settings(self) -> None:
        """The real helper: a used VS Code's own keys and its icon layout stay as they are (on Linux, Agentic Works'
        own VS Code, used before)."""
        user = self.home / ".local" / "share" / "agentic-works" / "agentic-works" / "data" / "User"
        user.mkdir(parents=True)
        settings = user / "settings.json"
        settings.write_text(json.dumps({"editor.fontSize": 15, "workbench.startupEditor": "welcomePage"}))
        (user / "globalStorage").mkdir()
        con = sqlite3.connect(user / "globalStorage" / "state.vscdb")
        con.execute("CREATE TABLE ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB)")
        con.execute("INSERT INTO ItemTable VALUES ('workbench.activity.pinnedViewlets2', '[]')")
        con.commit()
        con.close()
        stubs = tuple(name for name in ALL_PRESENT if name != "python3")
        env = self.env("ubuntu", stubs, real=("python3",))
        rc, out = self.run_pipe(env)
        self.assertEqual(rc, 0, out)
        data = json.loads(settings.read_text())
        self.assertEqual(data["editor.fontSize"], 15)
        self.assertEqual(data["workbench.startupEditor"], "welcomePage")
        self.assertIs(data["chat.disableAIFeatures"], True)
        self.assertEqual(data["workbench.activityBar.location"], "top")
        self.assertIn("  ✓ Settings (added to settings.json)", out)
        self.assertIn("  – Icons: VS Code already has an icon layout; leaving it as it is\n", out)

        self.assertIn("right-click", out)  # how to hide one by hand

        # A second run: nothing to add.
        rc, out = self.run_pipe(env)
        self.assertIn("  ✓ Settings (already)", out)

        # The status bar turned back on: VS Code takes its key out of the file, and the next update leaves it so.
        self.assertIs(data.pop("workbench.statusBar.visible"), False)
        settings.write_text(json.dumps(data))
        rc, out = self.run_pipe(env)
        self.assertEqual(rc, 0, out)
        self.assertIn("  ✓ Settings (already)", out)
        self.assertEqual(json.loads(settings.read_text()), data)

        # A settings file with comments: not rewritten; the lines to add are printed under the step.
        text = '{\n  // mine\n  "editor.fontSize": 15\n}\n'
        settings.write_text(text)
        rc, out = self.run_pipe(env)
        self.assertEqual(rc, 0, out)
        self.assertEqual(settings.read_text(), text)
        lines = out.splitlines()
        skipped = _index(lines, "  – Settings: ")
        self.assertGreaterEqual(skipped, 0, out)
        self.assertIn("Add these lines yourself", lines[skipped])
        under = [line.strip() for line in lines[skipped + 1:skipped + 5] if line.startswith("      ")]
        self.assertIn('"chat.disableAIFeatures": true,', under, out)


    def test_linux_leaves_the_users_vscode_as_it_is(self) -> None:
        """The real helper on Linux (note 811): the user's own settings and state stay byte for byte; the look and the
        icons go into Agentic Works' own VS Code."""
        user = self.home / ".config" / "Code" / "User"
        (user / "globalStorage").mkdir(parents=True)
        (user / "settings.json").write_text(json.dumps({"editor.fontSize": 15}))
        con = sqlite3.connect(user / "globalStorage" / "state.vscdb")
        con.execute("CREATE TABLE ItemTable (key TEXT UNIQUE ON CONFLICT REPLACE, value BLOB)")
        con.commit()
        con.close()
        before = {p: p.read_bytes() for p in user.rglob("*") if p.is_file()}
        stubs = tuple(name for name in ALL_PRESENT if name != "python3")
        rc, out = self.run_pipe(self.env("ubuntu", stubs, real=("python3",)))
        self.assertEqual(rc, 0, out)
        self.assertEqual({p: p.read_bytes() for p in user.rglob("*") if p.is_file()}, before)
        own = json.loads((self.home / ".local/share/agentic-works/agentic-works/data/User/settings.json").read_text())
        self.assertEqual(own["workbench.activityBar.location"], "top")
        self.assertNotIn("editor.fontSize", own)  # nothing from the user's own
        self.assertIn("  ✓ Icons", out)

    def test_no_python3_skips_settings_and_icons(self) -> None:
        """macOS's /usr/bin/python3 without the Command Line Tools would open Apple's install dialog: not run.
        Any other python3 (Homebrew's) runs without them."""
        # The shim, no Command Line Tools: both skipped, the shim never run. AGENTIC_WORKS_INSTALL_PYTHON3 stands in for
        # what `command -v python3` finds, since a stub can't live at /usr/bin.
        env = self.env("macos", ALL_PRESENT, XCODE_SELECT_FAIL="1", AGENTIC_WORKS_INSTALL_PYTHON3="/usr/bin/python3")
        rc, out = self.run_pipe(env)
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.python3_calls(), [], self.stub_log())
        self.assertEqual(self.logged("xcode-select -p"), ["xcode-select -p"] * 2)
        for label in ("Settings", "Icons"):
            skipped = [mark for mark in self.marks(out) if mark.startswith(f"– {label}: ")]
            self.assertEqual(len(skipped), 1, out)
            self.assertTrue(skipped[0].startswith(f"– {label}: python3 is not installed; "), skipped)
            self.assertIn("xcode-select --install", skipped[0])
            self.assertIn("brew install python", skipped[0])

        # Homebrew's python3 (anywhere but /usr/bin): runs, the Command Line Tools not asked about.
        self.log.write_text("")
        rc, out = self.run_pipe(self.env("macos", ALL_PRESENT, XCODE_SELECT_FAIL="1"))
        self.assertEqual(rc, 0, out)
        self.assertEqual(len(self.python3_calls()), 2, self.stub_log())
        self.assertEqual(self.logged("xcode-select"), [])
        self.assertIn("  ✓ Settings (added to settings.json)", out)

        # No python3 at all on a Mac: how to get one.
        self.log.write_text("")
        stubs = tuple(name for name in ALL_PRESENT if name != "python3")
        rc, out = self.run_pipe(self.env("macos", stubs))
        self.assertEqual(rc, 0, out)
        self.assertIn("  – Settings: python3 is not installed; install it (Homebrew: brew install python), "
                      "then run the installer again\n", out)
        self.assertIn("  – Icons: python3 is not installed; ", out)

        # No python3 at all, on Linux.
        self.log.write_text("")
        rc, out = self.run_pipe(self.env("fedora", stubs))
        self.assertEqual(rc, 0, out)
        self.assertIn("  – Settings: python3 is not installed; install it, then run the installer again\n", out)
        self.assertIn("  – Icons: python3 is not installed; ", out)

        # RHEL 8 without python3: its system platform-python (3.6) runs the helper.
        self.log.write_text("")
        platform_python = self.tmp / "platform-python"
        platform_python.write_text('#!/bin/sh\nprintf \'platform-python %s\\n\' "$*" >> "$STUB_LOG"\n')
        platform_python.chmod(0o755)
        for os_name, used in (("rhel", True), ("fedora", False)):
            with self.subTest(os=os_name):
                self.log.write_text("")
                rc, out = self.run_pipe(self.env(os_name, stubs, AGENTIC_WORKS_INSTALL_PLATFORM_PYTHON=str(platform_python)))
                self.assertEqual(rc, 0, out)
                if used:
                    self.assertEqual(len(self.logged("platform-python ")), 2, self.stub_log())
                    self.assertIn("  ✓ Settings (added to settings.json)", out)
                    self.assertIn("  ✓ Icons (activity bar, editor title bar and panel trimmed)", out)
                else:
                    self.assertEqual(self.logged("platform-python "), [])
                    self.assertIn("  – Settings: python3 is not installed; ", out)

        # The shim with the Command Line Tools there (xcode-select -p succeeds): it is a real python3, and used.
        # Probed through python_ok alone, since the seam's /usr/bin/python3 is this machine's own, not a stub.
        self.log.write_text("")
        env = self.env("macos", ALL_PRESENT, AGENTIC_WORKS_INSTALL_PYTHON3="/usr/bin/python3")
        rc, out = self.run_sourced(env, 'OS=macos; python_ok && echo "ok $PYTHON"')
        self.assertEqual(out.strip(), "ok /usr/bin/python3", out)
        self.assertEqual(self.logged("xcode-select"), ["xcode-select -p"])

    def test_update_opens_nothing(self) -> None:
        # Agentic Works already there: an update or a repair; VS Code, if open, keeps its windows (2026-11-27)
        for args in ((), ("--dry-run",)):
            with self.subTest(args=args):
                self.log.write_text("")
                rc, out = self.run_pipe(self.env("ubuntu", ALL_PRESENT), *args)
                self.assertEqual(rc, 0, out)
                self.assertEqual(self.opens(), [])
                self.assertNotIn("Opening VS Code", out)
                self.assertNotIn("Would open VS Code", out)

    def test_root_does_not_open(self) -> None:
        rc, out = self.run_sourced(self.env("ubuntu", ALL_PRESENT), 'id() { echo 0; }; main')
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.opens(), [])
        self.assertIn("--no-sandbox", out)  # how to start it
        # The helper edits the user data dir the code calls use: Agentic Works' own (note 811).
        self.assertEqual(self.logged("user-dir "), [f"user-dir {self.home}/.local/share/agentic-works/agentic-works/data/User"] * 2)

    def test_rerun_is_all_already(self) -> None:
        env = self.env("ubuntu", ALL_PRESENT, PY_SETTINGS_OUT="already set", PY_LAYOUT_OUT="already set")
        self.run_pipe(env)  # the first run writes the launcher
        rc, out = self.run_pipe(env)
        self.assertEqual(rc, 0, out)
        marks = [mark for mark in self.marks(out) if not mark.startswith("✓ Platform ")]
        self.assertEqual(len(marks), 11, out)
        for mark in marks:
            self.assertTrue(mark.startswith("✓ ") and mark.endswith(" (already)"), mark)
        self.assertRegex(out, r"\nDone: 12 ✓  0 –  0 ✗\n")

# A claude that keeps what is installed in $PACKS_DIR/claude-*: `plugin list --json` prints claude-list, `plugin marketplace
# list` prints claude-markets; an install of an id matching $CLAUDE_FAIL_ON fails; every call is logged. `plugin
# marketplace add` fetches the repo with git, as the real one does, and fails where there is none.
FAKE_CLAUDE = r"""#!/bin/sh
printf '%s\n' "claude $*" >> "$STUB_LOG"
case "$*" in
  "plugin list --json") cat "$PACKS_DIR/claude-list" 2> /dev/null || echo '[]'; exit 0 ;;
  "plugin marketplace list") cat "$PACKS_DIR/claude-markets" 2> /dev/null || echo 'No marketplaces configured'; exit 0 ;;
  "plugin marketplace add "*) git clone "$4" > /dev/null 2>&1 || { echo 'Executable not found in $PATH: "git"' >&2; exit 1; } ;;
  "plugin install "*) [ -n "${CLAUDE_FAIL_ON:-}" ] && case "$*" in *"$CLAUDE_FAIL_ON"*)
    echo "Failed to install plugin" >&2; exit 1 ;; esac ;;
esac
exit 0
"""
# A codex that does the same with codex-list (`{ "installed": [{ "pluginId": ... }] }`, after a warning line, as the
# real one prints) and codex-markets, and whose `plugin add <id>` writes `[plugins."<id>"] enabled = true` to $CODEX_HOME/config.toml.
# `plugin list --json --marketplace <m>` prints the plugins of codex-list whose id ends in `@<m>` (an object each, on one
# line, as the tests write them), and fails for the marketplace named by $CODEX_LIST_FAIL_ON. Its `plugin marketplace
# add` needs git too.
FAKE_CODEX = r"""#!/bin/sh
printf '%s\n' "codex $*" >> "$STUB_LOG"
case "$*" in
  "plugin list --json") echo "WARNING: proceeding, even though we could not create PATH aliases"
    cat "$PACKS_DIR/codex-list" 2> /dev/null || echo '{"installed": []}'; exit 0 ;;
  "plugin list --json --marketplace "*) echo "WARNING: proceeding, even though we could not create PATH aliases"
    [ "${CODEX_LIST_FAIL_ON:-}" = "$5" ] && { echo "Error: failed to load marketplace $5" >&2; exit 1; }
    found="" nl='
'
    set -f; IFS=$nl
    for e in $(tr '{}' '\n\n' < "$PACKS_DIR/codex-list" 2> /dev/null | grep -F "@$5\""); do found="$found${found:+, }{$e}"; done
    printf '{"installed": [%s], "available": []}\n' "$found"; exit 0 ;;
  "plugin marketplace list") cat "$PACKS_DIR/codex-markets" 2> /dev/null || echo 'No marketplaces'; exit 0 ;;
  "plugin marketplace add "*) git clone "$4" > /dev/null 2>&1 || { echo "Error: failed to run git" >&2; exit 1; } ;;
  "plugin add "*) [ -n "${CODEX_FAIL_ON:-}" ] && case "$*" in *"$CODEX_FAIL_ON"*) echo "Error: no" >&2; exit 1 ;; esac
    printf '\n[plugins."%s"]\nenabled = true\n' "$3" >> "${CODEX_HOME:-$HOME/.codex}/config.toml" ;;
esac
exit 0
"""
CLAUDE_IDS = ("trivialpowers@trivialpowers-dev", "superpowers@claude-plugins-official", "pstack@open-pstack")
CLAUDE_REPOS = ("agenticworks-cloud/trivialpowers", "anthropics/claude-plugins-official", "ericlitman/open-pstack")


class TestSkillPacks(_Installer):
    """ensure_skill_packs (note 251, Installing): the three packs installed for Claude Code and Codex, Trivialpowers alone on."""

    def setUp(self) -> None:
        super().setUp()
        self.packs = self.tmp / "packs"
        self.packs.mkdir()
        self.codex_home = self.tmp / "codex-home"
        self.codex_home.mkdir()

    def make_env(self, claude: bool = True, codex: bool = False, os_name: str = "ubuntu", without: tuple[str, ...] = (),
                 **extra: str) -> dict[str, str]:
        stubs = tuple(n for n in ALL_PRESENT if n not in ("claude", *without))
        self.no_claude = not claude  # the Claude Code CLI step then has nothing to install: run_pipe skips it
        env = self.env(os_name, stubs, PACKS_DIR=str(self.packs), CODEX_HOME=str(self.codex_home), **extra)
        stub_dir = Path(env["PATH"].split(":")[0])
        for name, present, text in (("claude", claude, FAKE_CLAUDE), ("codex", codex, FAKE_CODEX)):
            if present:
                (stub_dir / name).write_text(text)
                (stub_dir / name).chmod(0o755)
        return env

    def run_pipe(self, env: dict[str, str], *args: str, script: Path | None = None) -> tuple[int, str]:
        extra = ("--skip", "claude") if getattr(self, "no_claude", False) and "claude" not in args else ()
        return super().run_pipe(env, *args, *extra, script=script)

    def listing(self, *entries: tuple[str, bool]) -> None:
        (self.packs / "claude-list").write_text(json.dumps([{"id": i, "version": "1", "scope": "user", "enabled": on}
                                                          for i, on in entries], indent=2))

    def calls(self, program: str = "claude") -> list[str]:
        """What the installer asked the program, apart from reading its lists."""
        return [line for line in self.raw_log() if line.startswith(f"{program} ") and " list" not in line]

    def test_fresh_machine_installs_three_and_leaves_trivialpowers_on(self) -> None:
        rc, out = self.run_pipe(self.make_env())
        self.assertEqual(rc, 0, out)
        for repo, pack_id in zip(CLAUDE_REPOS, CLAUDE_IDS):
            self.assertIn(f"claude plugin marketplace add {repo}", self.calls())
            self.assertIn(f"claude plugin install {pack_id}", self.calls())
        self.assertEqual(self.calls(), [
            "claude plugin marketplace add agenticworks-cloud/trivialpowers",
            "claude plugin install trivialpowers@trivialpowers-dev",
            "claude plugin marketplace add anthropics/claude-plugins-official",
            "claude plugin install superpowers@claude-plugins-official",
            "claude plugin marketplace add ericlitman/open-pstack",
            "claude plugin install pstack@open-pstack",
            "claude plugin disable superpowers@claude-plugins-official",
            "claude plugin disable pstack@open-pstack",
        ])
        self.assertRegex(out, r"  ✓ Skill packs \(installed trivialpowers, superpowers, pstack; turned off superpowers, pstack\)")
        self.assertEqual(self.calls("codex"), [], "no codex: nothing for it")
        self.assertIn("Codex", out)

    def test_marks_follow_the_claude_step(self) -> None:
        rc, out = self.run_pipe(self.make_env())
        names = [mark.split(" (")[0].split(":")[0] for mark in self.marks(out)]
        after = names.index("✓ Claude Code CLI") + 1
        self.assertEqual(names[after:after + 3], ["✓ git", "✓ Skill packs", "✓ GitHub"], out)

    # claude and codex fetch a pack's repository with git. With the git step after this one, a computer without git got
    # none of the packs, five warnings, and git: only a second run added them (Rocky Linux and Ubuntu, 2026-12-31).
    def test_a_missing_git_is_installed_before_the_packs(self) -> None:
        (self.installs / "git").write_text(STUB.format(name="git", extra=""))  # there once sudo or brew "installs" it
        for os_name in ("ubuntu", "debian", "rhel", "fedora", "macos"):
            with self.subTest(os=os_name):
                (self.codex_home / "config.toml").unlink(missing_ok=True)
                rc, out = self.run_pipe(self.make_env(codex=True, os_name=os_name, without=("git",)))
                self.assertEqual(rc, 0, out)
                self.assertIn("  ✓ git (installed)", out)
                self.assertIn("  ✓ Skill packs (installed trivialpowers, superpowers, pstack, superpowers/Codex, "
                              "pstack/Codex; turned off superpowers, pstack, pstack/Codex)", out)
                self.assertNotIn("warning:", out)

    def test_apples_tools_are_there_before_the_packs(self) -> None:
        """A Mac's own git without Apple's tools is a placeholder: run by claude, it would open Apple's dialog itself."""
        env = self.make_env(os_name="macos", without=("brew",), AGENTIC_WORKS_INSTALL_GIT="/usr/bin/git",
                            AGENTIC_WORKS_INSTALL_CLT_WAIT="3", CLT_FILE=str(self.tmp / "clt"))
        self.clt_stub(env)
        rc, out = self.run_pipe(env)
        self.assertEqual(rc, 0, out)
        self.assertEqual([line for line in self.stub_log() if line.startswith(("xcode-select --install", "git clone"))],
                         ["xcode-select --install", *(f"git clone {repo}" for repo in CLAUDE_REPOS)], out)

    def test_a_git_that_cannot_be_installed_leaves_the_packs_to_warn(self) -> None:
        env = self.make_env(codex=True, without=("git",))
        (Path(env["PATH"].split(":")[0]) / "sudo").write_text("#!/bin/sh\nexit 1\n")
        rc, out = self.run_pipe(env)
        self.assertEqual(rc, 1, out)
        marks = [re.split(r" \(|;", mark)[0] for mark in self.marks(out)]
        after = marks.index("✓ Claude Code CLI") + 1
        self.assertEqual(marks[after:after + 3], ["✗ git: couldn't be installed", "✓ Skill packs", "✓ GitHub"], out)
        for program, repos in (("claude", CLAUDE_REPOS), ("codex", (CLAUDE_REPOS[0], CLAUDE_REPOS[2]))):
            for repo in repos:
                self.assertIn(f"warning: {program} plugin marketplace add {repo} failed", out)
        self.assertRegex(out, r"✓ Skill packs \(5 warnings; see ")

    def test_nothing_to_do_when_installed_and_set(self) -> None:
        self.listing((CLAUDE_IDS[0], True), (CLAUDE_IDS[1], False), (CLAUDE_IDS[2], False))
        (self.packs / "claude-markets").write_text("\n".join(f"  ❯ {i.split('@')[1]}" for i in CLAUDE_IDS) + "\n")
        rc, out = self.run_pipe(self.make_env())
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.calls(), [], out)
        self.assertIn("  ✓ Skill packs (already)", out)

    def test_installed_but_on_is_turned_off_and_trivialpowers_enabled(self) -> None:
        self.listing((CLAUDE_IDS[0], False), (CLAUDE_IDS[1], True), (CLAUDE_IDS[2], True))
        (self.packs / "claude-markets").write_text("\n".join(i.split("@")[1] for i in CLAUDE_IDS) + "\n")
        rc, out = self.run_pipe(self.make_env())
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.calls(), [
            "claude plugin disable superpowers@claude-plugins-official",
            "claude plugin disable pstack@open-pstack",
            "claude plugin enable trivialpowers@trivialpowers-dev",
        ])

    def test_a_failed_install_warns_and_the_run_goes_on(self) -> None:
        rc, out = self.run_pipe(self.make_env(CLAUDE_FAIL_ON="superpowers@"))
        self.assertEqual(rc, 0, out)
        self.assertIn("warning: claude plugin install superpowers@claude-plugins-official failed", out)
        calls = self.calls()
        self.assertIn("claude plugin install pstack@open-pstack", calls)
        self.assertNotIn("claude plugin disable superpowers@claude-plugins-official", calls)
        self.assertIn("claude plugin disable pstack@open-pstack", calls)
        self.assertRegex(out, r"✓ Skill packs .*1 warning")
        self.assertRegex(out, r"\nDone: \d+ ✓  0 –  0 ✗\n")
        self.assertIn("✓ GitHub", out)  # the steps after it ran

    def test_a_warning_keeps_the_log_it_names(self) -> None:
        rc, out = self.run_pipe(self.make_env(CLAUDE_FAIL_ON="superpowers@"))
        self.assertEqual(rc, 0, out)
        named = re.search(r"failed \(see (\S+)\)", out)
        self.assertIsNotNone(named, out)
        log = Path(named.group(1))
        self.assertTrue(log.is_file(), f"{log} is gone, though the warning names it:\n{out}")
        self.assertIn("$ claude plugin install superpowers@claude-plugins-official\nFailed to install plugin", log.read_text())

    def test_an_unreadable_list_warns_and_changes_nothing(self) -> None:
        (self.packs / "claude-list").write_text("not json")
        rc, out = self.run_pipe(self.make_env())
        self.assertEqual(rc, 0, out)
        self.assertIn("warning: couldn't read claude's plugin list", out)
        self.assertEqual(self.calls(), [])

    def test_skip_and_dry_run(self) -> None:
        rc, out = self.run_pipe(self.make_env(), "--skip", "skillpacks")
        self.assertEqual(rc, 0, out)
        self.assertIn("  – Skill packs: skipped (--skip skillpacks)", out)
        self.assertEqual(self.calls(), [])
        rc, out = self.run_pipe(self.make_env(codex=True), "--dry-run")
        self.assertEqual(rc, 0, out)
        self.assertEqual([line for line in self.raw_log() if line.startswith(("claude", "codex"))], [])
        self.assertIn("claude plugin install pstack@open-pstack", out)
        self.assertIn("claude plugin disable pstack@open-pstack", out)
        self.assertIn("codex plugin add pstack@open-pstack", out)
        self.assertIn("  ✓ Skill packs (dry run)", out)
        self.assertEqual(list(self.codex_home.iterdir()), [])

    def test_skipping_git_still_gets_the_packs(self) -> None:
        """--skip git leaves out git's own step alone: the packs are fetched with the git that is there."""
        rc, out = self.run_pipe(self.make_env(), "--skip", "git")
        self.assertEqual(rc, 0, out)
        self.assertIn("  – git: skipped (--skip git)", out)
        self.assertIn("  ✓ Skill packs (installed trivialpowers, superpowers, pstack; turned off superpowers, pstack)", out)

    def test_without_claude_or_codex_the_step_says_so(self) -> None:
        rc, out = self.run_pipe(self.make_env(claude=False))
        self.assertEqual(rc, 0, out)
        self.assertRegex(out, r"  – Skill packs: neither claude nor codex was found")

    def test_codex_installs_two_and_turns_pstack_off_in_its_config(self) -> None:
        (self.codex_home / "config.toml").write_text('model = "x"\n\n[projects."/a"]\ntrust_level = "trusted"\n')
        rc, out = self.run_pipe(self.make_env(claude=False, codex=True))
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.calls("codex"), [
            "codex plugin marketplace add agenticworks-cloud/trivialpowers",
            "codex plugin add superpowers@superpowers-dev",
            "codex plugin marketplace add ericlitman/open-pstack",
            "codex plugin add pstack@open-pstack",
        ])
        config = (self.codex_home / "config.toml").read_text()
        self.assertEqual(config, 'model = "x"\n\n[projects."/a"]\ntrust_level = "trusted"\n\n'
                                 '[plugins."superpowers@superpowers-dev"]\nenabled = true\n\n'
                                 '[plugins."pstack@open-pstack"]\nenabled = false\n')
        self.assertIn("Superpowers has no Codex plugin", out)

    def test_codex_config_edit_touches_only_that_key(self) -> None:
        text = ('# mine\r\n[plugins."pstack@open-pstack"]\r\nenabled = true\r\nother = 1\r\n\r\n'
                '[plugins."superpowers@superpowers-dev"]\r\nenabled = true\r\n')
        (self.codex_home / "config.toml").write_bytes(text.encode())
        (self.packs / "codex-list").write_text(json.dumps({"installed": [
            {"pluginId": "pstack@open-pstack", "name": "pstack", "enabled": True},
            {"pluginId": "superpowers@superpowers-dev", "name": "superpowers", "enabled": True}]}))
        (self.packs / "codex-markets").write_text("superpowers-dev\nopen-pstack\n")
        rc, out = self.run_pipe(self.make_env(claude=False, codex=True))
        self.assertEqual(rc, 0, out)
        self.assertEqual(self.calls("codex"), [])
        self.assertEqual((self.codex_home / "config.toml").read_bytes().decode(), text.replace(
            'open-pstack"]\r\nenabled = true', 'open-pstack"]\r\nenabled = false', 1))

    def test_codex_config_key_added_to_a_table_without_one(self) -> None:
        (self.codex_home / "config.toml").write_text('[plugins."pstack@open-pstack"]\nother = 1\n\n[x]\ny = 2\n')
        (self.packs / "codex-list").write_text(json.dumps({"installed": [{"pluginId": "pstack@open-pstack"}, {"pluginId": "superpowers@superpowers-dev"}]}))
        (self.packs / "codex-markets").write_text("superpowers-dev\nopen-pstack\n")
        rc, out = self.run_pipe(self.make_env(claude=False, codex=True))
        self.assertEqual((self.codex_home / "config.toml").read_text(),
                         '[plugins."pstack@open-pstack"]\nother = 1\nenabled = false\n\n[x]\ny = 2\n', out)

    def test_codex_config_other_spelling_is_left_and_warned(self) -> None:
        text = "[plugins.'pstack@open-pstack']\nenabled = true\n"
        (self.codex_home / "config.toml").write_text(text)
        (self.packs / "codex-list").write_text(json.dumps({"installed": [{"pluginId": "pstack@open-pstack"}, {"pluginId": "superpowers@superpowers-dev"}]}))
        (self.packs / "codex-markets").write_text("superpowers-dev\nopen-pstack\n")
        rc, out = self.run_pipe(self.make_env(claude=False, codex=True))
        self.assertEqual(rc, 0, out)
        self.assertEqual((self.codex_home / "config.toml").read_text(), text)
        self.assertRegex(out, r"warning: pstack@open-pstack is in \S+config\.toml in a spelling")

    def codex_ready(self, config: bytes) -> Path:
        """Both Codex plugins installed and their marketplaces added; config.toml is `config`."""
        path = self.codex_home / "config.toml"
        path.write_bytes(config)
        (self.packs / "codex-list").write_text(json.dumps({"installed": [{"pluginId": "pstack@open-pstack"}, {"pluginId": "superpowers@superpowers-dev"}]}))
        (self.packs / "codex-markets").write_text("superpowers-dev\nopen-pstack\n")
        return path

    def test_codex_config_mode_and_symlink_are_kept(self) -> None:
        real = self.tmp / "dotfiles" / "codex.toml"
        real.parent.mkdir()
        real.write_bytes(b'[plugins."pstack@open-pstack"]\nenabled = true\n')
        real.chmod(0o600)
        link = self.codex_home / "config.toml"
        link.symlink_to(real)
        (self.packs / "codex-list").write_text(json.dumps({"installed": [{"pluginId": "pstack@open-pstack"}, {"pluginId": "superpowers@superpowers-dev"}]}))
        (self.packs / "codex-markets").write_text("superpowers-dev\nopen-pstack\n")
        rc, out = self.run_pipe(self.make_env(claude=False, codex=True))
        self.assertEqual(rc, 0, out)
        self.assertTrue(link.is_symlink(), "still a link")
        self.assertEqual(real.read_text(), '[plugins."pstack@open-pstack"]\nenabled = false\n')
        self.assertEqual(real.stat().st_mode & 0o777, 0o600)
        self.assertEqual([p.name for p in real.parent.iterdir()], ["codex.toml"], "no temp file left")

        plain = self.codex_ready(b'[plugins."pstack@open-pstack"]\nenabled = true\n')
        link.unlink()
        plain.write_bytes(b'[plugins."pstack@open-pstack"]\nenabled = true\n')
        plain.chmod(0o600)
        rc, out = self.run_pipe(self.make_env(claude=False, codex=True))
        self.assertEqual(plain.stat().st_mode & 0o777, 0o600)
        self.assertEqual([p.name for p in self.codex_home.iterdir()], ["config.toml"])

    def test_codex_config_crlf_without_final_newline_stays_valid_toml(self) -> None:
        path = self.codex_ready(b'[x]\r\ny = 1\r\n\r\n[plugins."pstack@open-pstack"]\r\nother = 2')
        rc, out = self.run_pipe(self.make_env(claude=False, codex=True))
        self.assertEqual(rc, 0, out)
        data = path.read_bytes()
        self.assertEqual(data, b'[x]\r\ny = 1\r\n\r\n[plugins."pstack@open-pstack"]\r\nother = 2\r\nenabled = false')
        try:
            import tomllib
        except ImportError:  # Python before 3.11
            return
        self.assertEqual(tomllib.loads(data.decode())["plugins"]["pstack@open-pstack"], {"other": 2, "enabled": False})

    def test_codex_config_with_multiline_values_is_left_and_warned(self) -> None:
        for name, body in (("array", b'args = [\n  "a",\n]\n'), ("string", b'note = """\n[x]\n"""\n'),
                           ("literal", b"note = '''\nx\n'''\n")):
            with self.subTest(name):
                text = b'[plugins."pstack@open-pstack"]\n' + body
                path = self.codex_ready(text)
                rc, out = self.run_pipe(self.make_env(claude=False, codex=True))
                self.assertEqual(rc, 0, out)
                self.assertEqual(path.read_bytes(), text)
                self.assertRegex(out, r"warning: pstack@open-pstack is in \S+config\.toml in a spelling or a table")

    def test_codex_config_keeps_indent_and_comment(self) -> None:
        path = self.codex_ready(b'[plugins."pstack@open-pstack"]\n  enabled = true # mine\nk = [1, 2]\n')
        rc, out = self.run_pipe(self.make_env(claude=False, codex=True))
        self.assertEqual(path.read_text(), '[plugins."pstack@open-pstack"]\n  enabled = false # mine\nk = [1, 2]\n', out)

    def test_codex_config_quoted_enabled_key_is_left_and_warned(self) -> None:
        # `"enabled"` is the same key as `enabled`: a second one would make the file invalid TOML
        for name, line in (("double", b'"enabled" = true\n'), ("single", b"'enabled'=true\n")):
            with self.subTest(name):
                text = b'[plugins."pstack@open-pstack"]\n' + line
                path = self.codex_ready(text)
                rc, out = self.run_pipe(self.make_env(claude=False, codex=True))
                self.assertEqual(rc, 0, out)
                self.assertEqual(path.read_bytes(), text)
                self.assertRegex(out, r"warning: pstack@open-pstack is in \S+config\.toml in a spelling or a table")

    def test_codex_config_symlink_loop_is_a_warning(self) -> None:
        link, other = self.codex_home / "config.toml", self.codex_home / "loop.toml"
        link.symlink_to(other)
        other.symlink_to(link)
        (self.packs / "codex-list").write_text(json.dumps({"installed": [{"pluginId": "pstack@open-pstack"}, {"pluginId": "superpowers@superpowers-dev"}]}))
        (self.packs / "codex-markets").write_text("superpowers-dev\nopen-pstack\n")
        rc, out = self.run_pipe(self.make_env(claude=False, codex=True))
        self.assertEqual(rc, 0, out)
        self.assertRegex(out, r"warning: couldn't write \S+config\.toml")
        self.assertTrue(link.is_symlink() and other.is_symlink(), "left as they were")

    def test_codex_failure_warns_and_skips_its_switch(self) -> None:
        rc, out = self.run_pipe(self.make_env(claude=False, codex=True, CODEX_FAIL_ON="pstack@"))
        self.assertEqual(rc, 0, out)
        self.assertIn("warning: codex plugin add pstack@open-pstack failed", out)
        self.assertNotIn("pstack", (self.codex_home / "config.toml").read_text())

    def test_codex_list_is_read_for_the_packs_marketplaces_only(self) -> None:
        """Codex's whole list, signed in to ChatGPT, first downloads its remote plugin catalog wherever its copy is over 3
        hours old: 165 MB, about 90 s, with nothing on the screen turning (Sean, upgrading to 1.1.40, 2026-12-12; note 251).
        One marketplace's list is read from what is on disk."""
        self.codex_ready(b'[plugins."pstack@open-pstack"]\nenabled = false\n')
        rc, out = self.run_pipe(self.make_env(claude=False, codex=True))
        self.assertEqual(rc, 0, out)
        self.assertEqual([line for line in self.raw_log() if line.startswith("codex plugin list")],
                         ["codex plugin list --json --marketplace superpowers-dev",
                          "codex plugin list --json --marketplace open-pstack"])
        self.assertEqual(self.calls("codex"), [], "both found installed in their marketplaces' lists: nothing added")

    def test_codex_list_unreadable_for_one_marketplace_warns_and_changes_nothing(self) -> None:
        path = self.codex_ready(b'[plugins."pstack@open-pstack"]\nenabled = true\n')
        rc, out = self.run_pipe(self.make_env(claude=False, codex=True, CODEX_LIST_FAIL_ON="open-pstack"))
        self.assertEqual(rc, 0, out)
        self.assertIn("warning: couldn't read codex's plugin list, so Codex's packs are left as they are", out)
        self.assertEqual(self.calls("codex"), [])
        self.assertEqual(path.read_bytes(), b'[plugins."pstack@open-pstack"]\nenabled = true\n', "pstack not turned off")

    def test_codex_found_in_the_chatgpt_extension(self) -> None:
        ext = self.home / ".local" / "share" / "agentic-works" / "agentic-works" / "extensions"
        codex = ext / "openai.chatgpt-26.1.0-linux-x64" / "bin" / "linux-x86_64" / "codex"
        codex.parent.mkdir(parents=True)
        codex.write_text(FAKE_CODEX)
        codex.chmod(0o755)
        rc, out = self.run_pipe(self.make_env(claude=False))
        self.assertEqual(rc, 0, out)
        self.assertIn("codex plugin add pstack@open-pstack", self.calls("codex"))

    def test_shell_constants_match_skillPacks_js(self) -> None:
        """The ids and sources repeated in the script are the ones parts/agents/src/skillPacks.js has (they can't drift).
        PACKS is in display order and the script keeps its own install order, so each list is compared sorted; tstack has
        no plugin of its own, so only the packs without a base count."""
        node = shutil.which("node")
        if not node:
            self.skipTest("node is not installed")
        js = HERE.parents[1] / "parts" / "agents" / "src" / "skillPacks.js"
        probe = ("const s=require(process.argv[1]);const P=s.PACKS.filter(p=>!p.base);const ids=P.map(p=>p.id);"
                 "const cl=P.map(p=>s.installArgs(p.id).map(a=>a[3]||a[2]));"   # [repo, id]
                 "const cx=P.filter(p=>p.codex).map(p=>s.codexInstallArgs(p.id).map(a=>a[3]||a[2]));"
                 "console.log(JSON.stringify({claude:cl.map(([r,i])=>i+'|'+r),codex:cx.map(([r,i])=>i+'|'+r),"
                 "claudeOff:P.filter(p=>s.disableArgs(p.id)).map(p=>s.disableArgs(p.id)[2]),"
                 "codexOff:ids.map(s.codexOffId).filter(Boolean),"
                 "claudeOn:P.filter(p=>!s.disableArgs(p.id)).map(p=>p.plugin+'@'+p.marketplace)}))")
        want = json.loads(subprocess.run([node, "-e", probe, str(js)], capture_output=True, check=True, timeout=60).stdout)
        rc, out = self.run_sourced(self.env("ubuntu", ALL_PRESENT),
                                   'echo "$SKILLPACKS_CLAUDE"; echo "$SKILLPACKS_CODEX"; echo "$SKILLPACKS_CLAUDE_OFF"; echo "$SKILLPACKS_CODEX_OFF"; echo "$SKILLPACKS_CLAUDE_ON"')
        self.assertEqual(rc, 0, out)
        got = [line.split() for line in out.splitlines()]
        self.assertEqual([sorted(g) for g in got], [sorted(want[k]) for k in ("claude", "codex", "claudeOff", "codexOff", "claudeOn")])


if __name__ == "__main__":
    unittest.main()
