# A VS Code of its own, on Linux — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use trivialpowers:subagent-driven-development (recommended) or trivialpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** on Linux, the website installer sets Agentic Works up in a VS Code of its own (its own settings, extensions
and shared-data folders, a launcher command and a desktop icon) and never touches the user's own VS Code.

**Architecture:** every VS Code CLI call in `installer/agentic-works-install.sh` goes through one function,
`code_cmd`, which on Linux adds the three folders. A new `launcher` step writes a launcher script and a desktop
entry. The profile and standalone steps are left out on Linux. macOS keeps today's behaviour until its check is done.

**Tech Stack:** bash (3.2-safe, as the script is), Python 3 helper, `unittest` tests with stub commands
(`installer/test/test_install.py`).

**Spec:** `docs/notes/107-own-vscode.md` (installer design: `docs/notes/102-agentic-works-installer.md`)

The design holds every design decision; this plan holds build steps and code-level names only, and is deleted when the
work merges. If a decision changes during the build, change the design in the same commit.

## Global Constraints

- Linux only (ubuntu, debian, rhel, fedora). On macOS every behaviour, flag and test stays as it is today.
- The script still runs under macOS's /bin/bash 3.2 (`TestBash32`): no associative arrays, mapfile, `${x,,}`, `|&`.
- Public repo: no company names or private words (see the repo rules). Examples use "Acme Works".
- Nothing in the user's own VS Code changes: no write under `~/.config/Code`, `~/.vscode`, `~/.vscode-shared`; no
  `code` call without the three folders. `~/.vscode/argv.json` is never written.
- Folders, for a name N with slug S: root `${XDG_DATA_HOME:-$HOME/.local/share}/agentic-works/S`, then `data`,
  `extensions`, `shared` under it, given as `--user-data-dir`, `--extensions-dir`, `--shared-data-dir`.
- Default name "Agentic Works" (slug `agentic-works`).
- Secrets never go in argv, logs or output (unchanged).
- Tests: `make test` from the repo root (it runs the installer's Python tests too).

## Review Focus

- A name with spaces or capitals ("Acme Works"): one slug (`acme-works`) everywhere — folders, launcher, desktop
  file — and the desktop entry's Name keeps the spaces. Pinned in Task 1 and Task 3.
- A rerun after the first run: no second launcher block in the shell profile, the desktop file rewritten the same,
  no window opened. Pinned in Task 3 and Task 4.
- The user's own VS Code running: the reload hint and the open step look only at the instance on Agentic Works'
  folders (its `code.lock`), never `pgrep code`. Pinned in Task 2.
- The `code` the launcher was written with is gone (VS Code reinstalled elsewhere): the launcher finds `code` on the
  PATH again (never Cursor's), or prints `VS Code isn't installed; install it from https://code.visualstudio.com/download`
  and exits 1. Pinned in Task 3.
- An old company installer passing `--profile` on Linux: exit 2 with a message to update, before anything runs.
  Pinned in Task 1.

---

### Task 1: The folders, `--name`, `--icon`, and one way to call VS Code

**Files:**
- Modify: `installer/agentic-works-install.sh` (globals near line 64; `code_version`, `code_cli`,
  `installed_extensions`, `run_helper`, `parse_args`, `usage`)
- Test: `installer/test/test_install.py` (new class `TestOwnVSCode(_Installer)`)

**Interfaces:**
- Produces (script globals, set by `set_own_folders`, called in `main` right after `check_platform`):
  `OWN=1` on Linux, `0` on macOS; `NAME` (default `Agentic Works`); `SLUG`; `OWN_ROOT`, `OWN_DATA`, `OWN_EXT`,
  `OWN_SHARED`; `ICON_FILE` (from `--icon`, or empty).
- Produces: `slug_of NAME` → prints the slug: lowercase, every run of characters other than `a-z0-9` → one `-`,
  leading/trailing `-` dropped.
- Produces: `code_cmd ARGS...` → runs `"$CODE"` with, on Linux, `--user-data-dir "$OWN_DATA" --extensions-dir
  "$OWN_EXT" --shared-data-dir "$OWN_SHARED"` first; on macOS, today's `CODE_DATA`/`PROFILE` options. stdin from
  `/dev/null`. `code_cli` becomes `run code_cmd …`'s equivalent (logged, dry-run aware); `installed_extensions` and
  `code_version` use `code_cmd`.
- Produces: `run_helper` passes `AGENTIC_WORKS_VSCODE_USER_DIR=$OWN_DATA/User` and
  `AGENTIC_WORKS_VSCODE_EXTENSIONS_DIR=$OWN_EXT` on Linux (the root `CODE_DATA` case is replaced by these).

- [ ] **Step 1: Write the failing tests** in `TestOwnVSCode`:
  - `test_slug`: via `run_sourced`, `slug_of "Agentic Works"` → `agentic-works`; `"Acme Works"` → `acme-works`;
    `"  A.B_c  "` → `a-b-c`.
  - `test_every_code_call_has_the_three_folders`: an ubuntu run with `--no-open` and the `code` stub; every
    `code …` line in the stub log contains `--user-data-dir {root}/data --extensions-dir {root}/extensions
    --shared-data-dir {root}/shared` with root `{home}/.local/share/agentic-works/agentic-works`.
  - `test_name_sets_the_folders`: `--name "Acme Works"` → the same, root ending `agentic-works/acme-works`.
  - `test_xdg_data_home`: `XDG_DATA_HOME={tmp}/xdg` → root `{tmp}/xdg/agentic-works/agentic-works`.
  - `test_no_bare_code_call_in_the_source`: reading `SCRIPT`, every line with `"$CODE"` is inside `code_cmd`,
    `find_code`, `is_cursor`, the launcher template (Task 3) or a `printf` message; a regex over function bodies,
    failing with the offending line numbers.
  - `test_profile_refused_on_linux`: ubuntu, `--profile X` → rc 2, output contains
    `--profile is gone on Linux: Agentic Works has a VS Code of its own; update the command that ran this`,
    and the stub log is empty. On macOS `--profile X` still parses (existing `TestProfile` stays green).
  - `test_bad_name_and_icon`: `--name ""` and `--name` with `/` → rc 2; `--icon` of a file that isn't a PNG (first
    bytes not `\x89PNG`) or isn't there → rc 2.
  - `test_helper_gets_the_folders`: the python3 stub logs its env; the settings call sees both overrides above.
- [ ] **Step 2: Run them to see them fail**
  Run: `cd installer && python3 -m unittest test.test_install.TestOwnVSCode -v`
  Expected: FAIL / ERROR (no `slug_of`, no folders in the calls).
- [ ] **Step 3: Implement** `slug_of`, `set_own_folders`, `code_cmd`; route `code_version`, `code_cli`,
  `installed_extensions`, `run_helper` through them; `--name` (same rule as `profile_name_ok`), `--icon` (absolute or
  relative path to an existing PNG, made absolute); `--profile` on Linux refused after `detect_platform` (parse it,
  then refuse in `set_own_folders` before any step); `usage` lists `--name`/`--icon` and says `--profile` is macOS-only.
  Make the folders (`mkdir -p`) in `set_own_folders` unless `--dry-run`.
- [ ] **Step 4: Run the tests**
  Run: `cd installer && python3 -m unittest test.test_install -v 2>&1 | tail -5`
  Expected: `OK` — existing Linux tests whose expected `code` lines change get the folders in their expectations
  (update them; don't weaken them).
- [ ] **Step 5: Commit** — `git commit -m "Installer: on Linux, every VS Code call uses Agentic Works' own folders"`

### Task 2: Linux leaves the profile and standalone steps out; the reload hint looks at its own instance

**Files:**
- Modify: `installer/agentic-works-install.sh` (`ensure_profile`, `check_standalone`, `vscode_open`,
  `ensure_agentic_works` line ~930, `STEP_NAMES`)
- Test: `installer/test/test_install.py` (`TestOwnVSCode`; `TestStandalone`/`TestVSCodeOpen` Linux cases)

**Interfaces:**
- Consumes: `OWN`, `code_cmd`, `run_helper`.
- Produces: `own_running` → true when the helper's `vscode-running` says the instance on `OWN_DATA` runs (exit 0).
  On Linux `vscode_open` is `own_running`; on macOS it stays as it is.
- `STEP_NAMES` gains `launcher` after `path`; on Linux `profile` and `standalone` are still accepted by `--skip`
  (old callers) and do nothing.

- [ ] **Step 1: Write the failing tests:**
  - `test_linux_has_no_profile_or_standalone_line`: ubuntu run with `seanahn.perch@0.9.0` in `CODE_EXTENSIONS` →
    no checklist line starting `Profile` or `Standalone`, no `--uninstall-extension` in the stub log, rc 0.
  - `test_user_vscode_running_is_not_ours`: the pgrep stub says VS Code runs; ours has no `code.lock` → no reload
    line, no "Close its local windows" question.
  - `test_reload_when_ours_runs`: a `code.lock` in `OWN_DATA` naming the test's own pid, Agentic Works upgraded from
    1.0.0 → the reload line, reworded `Reload Agentic Works' windows to use Agentic Works {VERSION}.` (on Linux).
  - Move the Linux cases of `TestStandalone` and `TestVSCodeOpen` that assume the standalone step to `fake_os="macos"`
    where they test macOS behaviour; delete Linux-only ones the design drops.
- [ ] **Step 2: Run, expect FAIL.** `cd installer && python3 -m unittest test.test_install.TestOwnVSCode -v`
- [ ] **Step 3: Implement** the `OWN` branches; `own_running` via `run_helper vscode-running`.
- [ ] **Step 4: Run all installer tests.** Expected: `OK`.
- [ ] **Step 5: Commit** — `"Installer: on Linux, no profile or standalone step; the reload hint is about its own VS Code"`

### Task 3: The launcher step: a command, `--print-folders`, and a desktop icon

**Files:**
- Modify: `installer/agentic-works-install.sh` (new `ensure_launcher`, called after `ensure_agentic_works` so the
  icon can come from the installed extension; `main`)
- Test: `installer/test/test_install.py` (`TestLauncher(_Served)`)

**Interfaces:**
- Consumes: `SLUG`, `NAME`, `OWN_*`, `ICON_FILE`, `CODE` (absolute, from `find_code`), `ensure_claude_path`
  (puts `~/.local/bin` on the PATH block; reused, not copied).
- Produces: `LAUNCHER=$HOME/.local/bin/$SLUG`, an executable bash script that:
  - with `--print-folders` prints exactly three lines `data=…`, `extensions=…`, `shared=…` and exits 0;
  - else runs the `code` written in (absolute), or if it's gone the first non-Cursor `code` on the PATH, with the
    three folders and `"$@"`; with none, prints the message in Review Focus and exits 1.
- Produces: `$DESKTOP=${XDG_DATA_HOME:-$HOME/.local/share}/applications/$SLUG.desktop`:
  `Type=Application`, `Name=$NAME`, `Exec="$LAUNCHER" %F`, `Icon=$OWN_ROOT/icon.png` (or `vscode` when there is no
  icon), `Terminal=false`, `Categories=Development;IDE;`. `icon.png` is `--icon`'s file, else `media/icon.png` from
  `$OWN_EXT/agenticworks.agentic-works-*/` (the newest), else none.
- Checklist line: `✓ Launcher (<slug> and its icon)`, `– Launcher (already)` when both files are byte-identical to
  what would be written. Not on macOS (no line). Dry run: says what it would write.

- [ ] **Step 1: Write the failing tests:**
  - `test_writes_launcher_and_desktop_entry` (contents as above; mode 0755; `Name=Acme Works` with `--name`).
  - `test_print_folders`: running the launcher with `--print-folders` prints the three lines.
  - `test_launcher_passes_arguments`: running it with `-r /x` → stub log `code --user-data-dir … -r /x`.
  - `test_launcher_finds_code_again`: written with a `code` then removed; another `code` stub on PATH is used; a
    Cursor-folder `code` (`cursors_code()`) is not; with none, the message and rc 1.
  - `test_icon_from_flag_and_from_extension`: `--icon` copied; without it, the installed extension's
    `media/icon.png` copied; with neither, `Icon=vscode`.
  - `test_rerun_already`: second run → `– Launcher (already)` and one `~/.local/bin` PATH block in `.bashrc`/profile.
- [ ] **Step 2: Run, expect FAIL.** `cd installer && python3 -m unittest test.test_install.TestLauncher -v`
- [ ] **Step 3: Implement `ensure_launcher`.** The launcher template is a here-document with the paths quoted
  through `printf %q`; `find_code`'s Cursor check is copied into it as a small loop over `type -ap code`.
- [ ] **Step 4: Run all installer tests.** Expected: `OK`.
- [ ] **Step 5: Commit** — `"Installer: on Linux, a launcher command and a desktop icon for its own VS Code"`

### Task 4: Opening it

**Files:**
- Modify: `installer/agentic-works-install.sh` (`open_vscode`)
- Test: `installer/test/test_install.py` (`TestOwnVSCode`)

**Interfaces:**
- Consumes: `LAUNCHER`, `FOLDER`, `TRUST_FOLDER`, `WINDOW_MARK`, `AGENTIC_WORKS_FRESH`.
- On Linux: a first install (Agentic Works wasn't in `OWN_EXT`) runs `"$LAUNCHER" [--disable-workspace-trust]
  [FOLDER]` in the background, then makes `WINDOW_MARK` if given. `--folder`/`--trust-folder` no longer need
  `--profile` on Linux. A rerun opens nothing. As root: prints
  `Running as root, so VS Code is not opened. To start it: <launcher> --no-sandbox`. Dry run: `Would open: $ <launcher> …`.

- [ ] **Step 1: Write the failing tests:** `test_first_install_opens_through_the_launcher` (stub log shows the
  folders and `FOLDER`, mark file made), `test_rerun_opens_nothing`, `test_root_message`, `test_dry_run_open`.
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** the Linux branch of `open_vscode`.
- [ ] **Step 4: Run `make test` from the repo root.** Expected: all green.
- [ ] **Step 5: Commit** — `"Installer: on Linux, the first install opens its own VS Code through the launcher"`

### Task 5: Check it in a real VS Code, then make the notes say what was built

**Files:**
- Modify: `docs/notes/107-own-vscode.md`, `docs/notes/102-agentic-works-installer.md`, `docs/notes/101-agentic-works.md`
  (an entry, "not released"), `installer/agentic-works-install.sh` header comment
- Delete: this plan

- [ ] **Step 1: Real run, throwaway.** HOME=/tmp/ownvs/home2, DISPLAY=:97, `XDG_RUNTIME_DIR` of its own; a
  "user" VS Code started first with plain `code` in that HOME; then the installer from a `make release-test` build
  (or the source tree with a local .vsix server), `--name "Acme Works"`. Check: a second instance beside the first;
  `agentic-works`'s window has Agentic Works, the user one doesn't; `~/.config/Code`, `~/.vscode`, `~/.vscode-shared`
  of that HOME unchanged by the run (compare a `find -newer` stamp); `code` typed in the second instance's terminal
  opens in the second instance; the desktop file passes `desktop-file-validate` if installed. Kill only the
  processes whose `/proc/PID/environ` HOME is the throwaway one.
- [ ] **Step 2: Notes.** 107: "Checked on Linux" gets the terminal result; the builder's calls get every ruling from
  the build; "Not built" lists macOS. 102: the Linux steps, flags and folders. 101: an entry. Grep the diff for
  company words by hand.
- [ ] **Step 3: Record in 107** the PR (or merge commit) and the SHA of the last commit with this plan; link 107 ↔
  102 (the installer's "README").
- [ ] **Step 4: Delete this plan; `make test`; commit** — `"Own VS Code on Linux: notes say what was built"`.
