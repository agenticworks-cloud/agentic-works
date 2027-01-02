# 810 — The Agentic Works installer

Built, 2026-11-23. Follows note [101](101-agentic-works.md) (*Follow-ups*). How to install: [README.md](../../README.md),
*Install*.

## Intent

Agentic Works exists because many people never get past installing VS Code and finding the right extensions; they pick an
editor that is one download instead (note 101, *Intent*). The installer closes that gap: **download one file, run
it, and VS Code opens with Agentic Works in place**, looking the way Agentic Works is meant to look. *(Sean)*

It is public and generic. A company that wants more (its own LLM gateway, MCP servers, sign-ins) layers its own
installer on top; a company's installer (kept outside this repo) is rebuilt that way, as a layer that runs this one
first. *(Sean)*

### Goals

- **One file, `agentic-works-install.sh`, for macOS and Linux** *(Sean)*: downloaded and run with `bash agentic-works-install.sh`.
  Linux means Ubuntu 22.04+ (and Debian-based), RHEL/Rocky 8 and 9, Fedora. *(distributions: my call, the set the
  company installer already handles plus Fedora)*
- Installs VS Code if it is missing, then Agentic Works and its companion extensions, then sets the look, then opens VS Code.
- Safe to rerun: a second run fixes what is missing and changes nothing that is in place.
- A ✓ / – / ✗ checklist while it runs, the same format as the company installer's (with no company wording).

### Non-goals

- Windows (later, or never). *(Sean)*
- Linux servers reached over Remote-SSH (headless, no desktop VS Code): the next iteration. *(Sean)* Linux here means a
  desktop where VS Code runs on the machine.
- Sign-ins (Claude, Codex, Teams, Jira) and per-part questions: each part signs itself in inside Agentic Works, with its own
  UI, and all parts are on (switched in Agentic Works: Settings). *(my call, Sean: "do as you wish")* GitHub too since
  0.4.3: the installer installs `gh` and Agentic Works' walkthrough signs it in (step 4b). Codebase search was asked here in 0.2.0–0.3.3; it is now off unless `--codebase-search`, and
  Agentic Works' walkthrough offers it (note 101) *(Sean, 2026-11-24)*.
- Anything company-specific: gateways, MCP servers, company apps.
- The Marketplace: Agentic Works is not published there. *(Sean: GitHub for now)* 1.1.18 to 1.1.37 were, by hand
  (note 101), and Sean unpublished them on 2026-12-11 (note 910).
- A graphical installer (`.pkg`, `.deb`): a `.sh` is fine on both systems. *(Sean)*

### Anti-goals

- Changing a working setup: an existing VS Code keeps its settings and its activity-bar layout; an already-set key
  is never overwritten.
- Leaving a half-installed Agentic Works that fails at start (for example beside the standalone five, see below).
- Needing a terminal skill beyond running one command.

## Where it comes from

Each GitHub release of `agenticworks-cloud/agentic-works` carries two assets: `agentic-works-install.sh` and `agentic-works-<version>.vsix`. *(Sean)*

- The download link is the release's `agentic-works-install.sh`,
  `https://github.com/agenticworks-cloud/agentic-works/releases/latest/download/agentic-works-install.sh`; the README
  points to the site's copy of it, `https://agenticworks.cloud/install` ([note 930](930-site.through-review.md)).
- The script installs **the `.vsix` of its own release** (its version is written into the script when the release
  is made), downloaded from the same release and checked against a SHA-256 also written into the script. *(my call:
  the script and the extension always match; a tampered or truncated download is refused)*
- Updating Agentic Works = downloading and running the newest installer; Agentic Works does not update itself while it comes from
  GitHub.
- `make release` builds the `.vsix` and writes its version, its SHA-256 and the helper into a copy of the script,
  in `dist/`. `make release-publish` has VirusTotal scan the `.vsix`
  ([note 921](921-release.scans-by-others.md#the-scan-of-each-release)), then creates the GitHub release with both
  (`gh release create`), since 1.1.38 in the private repo, and starts Publish, which copies it to the public one
  ([note 910](910-repo.going-public.md#releases)). Publishing a release is Sean's action.
- Agentic Works Audio goes by its own version, `<V>` in `parts/agents/audio/package.json` (note 260). With no tag
  `agentic-works-audio-v<V>` yet, `make release` builds `dist/agentic-works-audio-<V>.vsix` and checks that it holds
  the recorder's libraries and the engine, and `make release-publish` publishes it first, before the GitHub release.
  With the tag there and its files changed since, the release stops until its version is raised in
  `parts/agents/audio/package.json`; with nothing changed, nothing of it is built or published.

## What it does, in order

1. **Platform.** macOS (arm64, x86_64), or Linux by `/etc/os-release`; anything else stops with the supported list.
   Run with `sudo` (root, with `SUDO_USER` someone else), it stops here too: `✗ Platform: Run it without sudo: bash
   agentic-works-install.sh — it asks for your password when it needs it.` (VS Code's settings, the PATH block and the
   extensions would otherwise go to root). Root itself (a container) runs as below.
2. **VS Code.** If `code` is missing: macOS — Homebrew (`brew install --cask visual-studio-code`), installing
   Homebrew first if needed; Ubuntu/Debian — Microsoft's apt repository; RHEL/Rocky/Fedora — Microsoft's yum
   repository; a repository already listed by any apt source (as VS Code's own package adds one) is not added
   again. Then make sure `code` is on the PATH for this run and for new terminals (one marked block in the
   login profile, as the company installer does). An existing VS Code is used as it is.

   *(1.1.4, 1.1.14)* A `code` that opens Cursor is never taken for VS Code: `find_code` passes over one that lives, or
   links, under a Cursor folder, and the step says "The code command on your PATH opens Cursor; Agentic Works uses VS
   Code's own." Where such a one comes before any of VS Code's on the PATH, `code` is left to it. On macOS the cask
   goes in with `--no-binaries`: no `code` link in Homebrew's bin folder, where it could come before Cursor's, and
   where on an Intel Mac Cursor's own would stop Homebrew ("It seems there is already a Binary"); VS Code's CLI is
   found inside the app. And nothing goes on the PATH, for the run or for new terminals: `– code on the PATH: your
   code command opens Cursor; left as it is`, on every run. What isn't covered: note 101, *A Cursor `code` command is
   never taken for VS Code*.

   *(2026-12-29; built on the branch `code-command`, from local main at `971036b5`, merged locally into main in
   `3d91bebf` and included in 1.1.63)* Nor is VS Code's app itself taken for its command. The app's own program is
   `Contents/MacOS/Code`. With that folder on the PATH a Mac, to which `Code` and `code` are one name, finds it as
   `code`. Whatever it is asked, it opens a window and ends when VS Code quits: on a user's Mac the installer waited at
   its first question. `find_code` takes the command inside that same app, `Contents/Resources/app/bin/code`, and passes
   over an app that has none. A link to the app's program is known for one where `readlink -f` is there (macOS 12.3 and
   later). New terminals get the command too. Its folder goes first on the PATH, in the usual block, whether that block
   is there already or not, and also where the folder is on the PATH after the app's. What runs after the login profile,
   such as `~/.zshrc`, can still put the app first again. So the step says on every run what `code` is, and "where one
   still doesn't, take that code off your PATH". Checked with a real VS Code on Linux, its app's folders laid out so:
   the installer before this opened a window and waited, this one ran to its end, and `code` in a new login shell was
   the command.
2a. **The profile** *(1.1.9–1.1.12)*, only with `--profile <name>` (step name `profile`), and since 1.1.19 only on
   macOS (on Linux the flag is refused: *Linux: a VS Code of its own*, below). Agentic Works, its
   companions, the look and the icons then go into a VS Code profile of that name, and the user's own profile is left
   as it is. The step runs before any extension goes in, and a failure stops the run there, with exit status 1, so
   nothing lands in the user's own profile. With VS Code closed, the helper makes the profile, with the user's
   settings, keybindings, tasks and snippets copied in. With VS Code open, a window opened on the name makes it (on
   `--folder <dir>` or its workspace file when given; with `--trust-folder`, not in Restricted Mode), and the helper
   puts the user's settings and the look in as VS Code makes it. Since 2026-12-24 a text file in that window says that
   Agentic Works is still being installed (*A note in the early window*, below). Lines: `✓ Profile Acme Works (made,
   with your settings)`, `✓ Profile Acme Works (already)`, `✓ Profile Acme Works (made in a window VS Code opened on it,
   with your settings; on <folder>)`, `✗ Profile Acme Works: VS Code didn't make it in the window opened on it; quit VS
   Code and rerun`, `✗ Profile Acme Works: couldn't make it; see <log>`. Why it is done this way, and what was found
   about VS Code's instances, windows and trusted folders on the way: *A profile of its own, and how VS Code's instances
   work*, below.

   *(1.1.13)* The helper needs python3. A Mac with VS Code installed, no Homebrew and no Command Line Tools has only
   Apple's placeholder (`/usr/bin/python3` opens Apple's install dialog and does nothing), and the step that asks for
   the tools, git's, comes later: until 1.1.12 the run stopped here, `✗ Profile Acme Works: python3 is not installed;
   run xcode-select --install (or brew install python), then run the installer again`, and every later step with it.
   Now the step brings the tools itself, then goes on:
   - with Homebrew, whose installer brings them with nothing to answer, when this run installs Homebrew anyway (no
     `brew`, no `gh`, the GitHub step not skipped: what the first lines already announce and ask the password for):
     `python3 needs Apple's Command Line Tools, which come with Homebrew`;
   - else with Apple's own installer window, waited for as the git step does (`apple_installs_clt`, shared by both
     steps): `python3 needs Apple's Command Line Tools; Apple's installer window opens next`, `waiting for Apple's
     install to finish`.

   Lines when it can't: `✗ Profile Acme Works: finish the Command Line Tools install Apple opened, then run the
   installer again`; `✗ Profile Acme Works: python3 needs Apple's Command Line Tools, and their install couldn't be
   started; see <log>`; `✗ Profile Acme Works: python3 needs Apple's Command Line Tools, which come with Homebrew,
   which needs an administrator account; see <log>` (Homebrew's own reason). *(my calls: Homebrew only when this run
   installs it anyway; no Apple window after a Homebrew that couldn't be installed, since someone who isn't an
   administrator would wait ten minutes for a window that asks for one too; without `--profile` nothing changes: the
   git step asks Apple for the tools and the GitHub step installs Homebrew after, two waits; Settings and Icons still
   skip with the python3 note when python3 doesn't run.)* Checked with stand-ins only (`TestApplePython`, seven tests,
   each watched failing first): taking the tools off a real Mac needs its password. That Homebrew's installer brings
   the tools is read in its script, not run. `AGENTIC_WORKS_INSTALL_APPLE_PYTHON3` (test seam) is the path taken for a
   Mac's own python3.
3. **The standalone five** (since 1.1.19 only on macOS: on Linux, Agentic Works' own extensions folder has none of
   them). If any of `seanahn.perch`, `seanahn.chirp`, `seanahn.jay`, `seanahn.kestrel-prs`, `seanahn.gannet` is
   installed, Agentic Works' matching parts would fail to start (the same command ids twice). The installer lists them and
   asks: **Uninstall them and use Agentic Works** (default) / **Stop**. Their settings, files under `~/.chirp` and `~/.jay`,
   and agent sessions stay; only the extensions go. *(my call)* Their `perch.*`, `chirp.*`, `jay.*`, `kestrel.*` and `gannet.*`
   settings are copied to Agentic Works' `agents.*`, `teams.*`, `jira.*`, `pullRequests.*` and `repos.*` by each part on its first
   start (note 101, *Renamed parts and settings*); the installer writes no part settings itself. VS Code deletes an
   extension's global storage folder when it uninstalls it, so before uninstalling Gannet the installer copies its
   `machine.json` (its folders and checkouts) into Agentic Works' global storage, unless one is there already
   (note 101, *Gannet as the Repos part*). **Stop** skips steps 4–7 (Agentic Works, GitHub, the look,
   the icons, opening VS Code) and exits 1 — GitHub too, since gh is for Agentic Works' PRs panel; a VS Code installed in step 2 stays, which is harmless. With no terminal to
   ask on (a pipe, a layer), the run stops the same way unless `--yes` was given, which answers Uninstall. If an
   uninstall fails, Agentic Works is not installed (a clash is worse than no Agentic Works) and the run says which one is left.
4. **Agentic Works.** If the same version is installed: `✓ (already)`. An older one: upgrade, then, with VS Code open,
   end the run with "Reload your local VS Code windows to use Agentic Works <version>; Remote windows aren't affected."
   (since 1.1.3; on Linux "Reload Agentic Works' windows to use Agentic Works <version>."). A newer one (an old
   installer run again): leave it and say so. *(my call)*
   Otherwise download the release's `.vsix` (on Ubuntu/Debian, installing curl first if a minimal system has none),
   check its SHA-256, `code --install-extension`. A download that fails (network, proxy, a missing release) or does
   not match is `✗`, the file deleted, nothing installed. Right after this step, the company's mark goes on the AI
   activity bar (step 6, *the company's mark*). Then install the
   companions by id from the Marketplace if missing: `anthropic.claude-code`, `openai.chatgpt` (Perch runs their
   `claude` and `codex`) and `agenticworks.agentic-works-audio` (Agentic Works Audio, the microphone). *(my call:
   explicitly, rather than trusting a `.vsix`'s extension pack to pull them; in practice the `.vsix`'s extension pack
   has already installed them, so the line is usually `✓ Companions (already)`)* With Agentic Works Audio in and the
   old `seanahn.perch-audio` installed too, the step uninstalls the old one without asking (it never fails the step; the
   line says it was removed, or that it is still installed, naming the log, which is then kept, and that Agentic Works
   Audio removes it when it starts; a dry run
   shows the removal without making it). A companion that cannot be installed (the Marketplace blocked, say) is `✗`
   with its name; Agentic Works still works, but Perch's tabs need Claude Code or ChatGPT to run an agent, which the line says. With
   the Marketplace blocked, Agentic Works' own install fails too (VS Code fetches its extension pack, the companions, as it
   installs the `.vsix`): `✗ Agentic Works: VS Code couldn't install it; it also fetches Claude Code, ChatGPT and Agentic Works
   Audio from the Marketplace, which may be unreachable from here — see <log>`, and the companions' line then
   leaves out "Agentic Works still works".
4.5. **Claude Code's command-line tool** *(Sean, 2026-11-24; for 0.4)*. The Claude Code extension is not the
   `claude` command, so a terminal (and an Agentic Works terminal tab) has none. The step is `✓ Claude Code CLI (already)`
   when `claude` resolves on the PATH or `~/.local/bin/claude` exists. Otherwise it downloads Anthropic's own installer,
   `https://claude.ai/install.sh`, to a temp file with `curl` and then runs it with `bash` (downloaded first, never
   piped, as Homebrew's is; on Ubuntu/Debian curl is installed first when a minimal system has none), confirms
   `~/.local/bin/claude` exists, and says `✓ Claude Code CLI (installed)`; else `✗ Claude Code CLI: couldn't be
   installed; see <log>`. Anthropic's installer runs as the user, without sudo; only the curl install before it does,
   and is in the up-front sudo list when the claude step will run (final review, 0.4). For new terminals, `~/.local/bin`
   goes into Agentic Works' marked PATH block in the login profile (inside the block that is there, the PATH step's,
   never the Homebrew step's; a block of its own only when there is none) unless `ORIG_PATH` already holds it. A dry run
   prints the two commands. `--skip claude` leaves it out; `AGENTIC_WORKS_INSTALL_CLAUDE_INSTALLER` (a test seam)
   replaces the URL. Skipped, with no line, when the standalone-five question was answered Stop, like git, the skill
   packs, GitHub and Homebrew (Companions, Settings and Icons say `skipped — Agentic Works was not installed`).
4a. **git, for real** *(Sean, 2026-11-24; built in 0.4.0)*. Claude Code, Codex and the PRs part expect a working `git`,
   and before 0.4.0 it only arrived as a side effect (Apple's Command Line Tools through Homebrew's installer; a
   dependency of the `gh` package on RHEL/Fedora, and probably on Debian/Ubuntu). The installer checks that
   `git --version` actually runs (on macOS `/usr/bin/git` is a stub that opens Apple's install dialog until the Command
   Line Tools are installed) and installs it when not: the Command Line Tools (`xcode-select --install`, or Homebrew's
   `brew install git` when Homebrew is already there) on macOS, the distro's `git` package on Linux (`apt-get update`,
   then `DEBIAN_FRONTEND=noninteractive apt-get install -y git`, as the other apt installs; `dnf install -y git`; listed
   in the up-front sudo list). Git counts as working when `git --version` exits 0; on macOS, `/usr/bin/git` is not run
   at all while `xcode-select -p` fails (it would open Apple's dialog) and counts as missing. Without Homebrew on a Mac
   the step runs `xcode-select --install` and waits for `xcode-select -p` (600 s, `AGENTIC_WORKS_INSTALL_CLT_WAIT`;
   polled every 5 s): `✗ git: finish the Command Line Tools install Apple opened, then run the installer again` when it
   doesn't come (up to 1.1.63 "then run git --version", after which the skill packs were still missing; *my call*).
   Lines: `✓ git (already)`, `✓ git (installed)`, `✗ git: couldn't be installed; see <log>`. A checklist line of its
   own, after Claude Code's and before the skill packs' (step 3b); `AGENTIC_WORKS_INSTALL_GIT` (a test seam) is the git
   path taken as found. Skipped, with no line, when the standalone-five question was answered Stop.
   **Homebrew on the PATH** *(built in 0.4.0)* (macOS only, step name `homebrew`, after GitHub): when this run installed
   Homebrew or anything through it, or Homebrew is there and `code`, `gh` or `git` resolves inside its bin directory,
   the login profile gets `# added by agentic-works-install: Homebrew`, `[ -x <brew> ] && eval "$(<brew> shellenv)"`,
   `# end agentic-works-install`, unless the profile already has a `brew shellenv` line or `ORIG_PATH` already holds the
   directory (`✓ Homebrew on the PATH (already)`). No line at all when Homebrew wasn't involved.
3b. **Skill packs** *(Sean, 2026-12-06; note 251, Installing)*. After Claude Code and git (step 4a) are ensured, the
   three packs (Trivialpowers, Superpowers, pstack) are installed for Claude Code and, where it can, for Codex, and only
   Trivialpowers is left on. Claude Code: `claude plugin marketplace add <repo>` where `claude plugin marketplace list`
   lacks the marketplace, `claude plugin install <id>` where `claude plugin list --json` lacks the plugin, then `claude
   plugin disable` for `superpowers@claude-plugins-official` and `pstack@open-pstack` unless the list says they are
   off, and `claude plugin enable trivialpowers@trivialpowers-dev` if it is listed off. Codex 0.159.0: `codex plugin
   marketplace add <repo>` and `codex plugin add <id>` for Trivialpowers' (`superpowers@superpowers-dev`) and pstack,
   where `codex plugin list --json --marketplace <its marketplace>` lacks it (each marketplace read alone: Codex's whole
   list, signed in to ChatGPT, can first download its remote plugin catalog for a minute and more; note 251, What was
   tried, 12);
   it has no disable command, so `enabled = false` is set in `[plugins."pstack@open-pstack"]` of
   `$CODEX_HOME/config.toml` (`~/.codex`), that key only (an existing key keeps its indent and trailing comment), in bash (no `sed`, `awk` or python3
   needed); a symlinked file is followed, 40 links at most (a loop is a warning, "couldn't write"), its mode and line
   endings kept, and no temp file is left. Where the id is in the file in another spelling, its table holds a multi-line
   array, inline table or string, or `enabled` is a quoted key there (`"enabled" = true`, which a second `enabled` would
   make twice), the file is left and a warning says so (the extension's `setPluginEnabled` refuses the same). A re-run turns the two off again. Superpowers has no Codex plugin id yet, so
   a line says it is left out for Codex. The `codex` used is one on the PATH, else the ChatGPT extension's own
   (`openai.chatgpt-*/bin/*/codex` in Agentic Works' extensions folder on Linux, `~/.vscode/extensions` otherwise);
   with neither `claude` nor `codex` the step is `–`. **Every failure is a warning**: a line under the step
   (`warning: claude plugin install … failed`), the step still `✓` with "N warning(s)", exit status unchanged, and the
   log it names kept when the run ends; an
   unreadable plugin list leaves that program's packs as they are. The ids and repos are shell constants
   (`SKILLPACKS_*`) that a test compares with `parts/agents/src/skillPacks.js`. `--skip skillpacks` leaves it out; a
   dry run prints the commands. Skipped, with no line, when the standalone-five question was answered Stop. *(Codex's
   list read one marketplace at a time, and a log that a line names kept: Sean's upgrade to 1.1.40 sat at the step's
   Codex line, 2026-12-12; built on `skill-packs-hang` from local `main` at `ca5fc66`, merged locally into main in
   `58eeb0e0` and included in 1.1.42)*
   **git's step comes first** *(2026-12-31; Sean said yes to it)*: `claude` and `codex` fetch a pack's repository with
   git. Up to 1.1.63 this step ran just before git's. A computer without git then got a warning for each pack
   (`claude`'s lines in the log say `Executable not found in $PATH: "git"`), none of the packs, and then git; only a
   second run of the installer added them. Seen in containers without git, on Ubuntu 24.04 and on Rocky Linux 8, 9 and
   10: five warnings each. With git's step first, git and every pack came in with no warning, on Ubuntu 24.04, Rocky
   Linux 9 and Fedora 45. On a Mac whose git is still Apple's placeholder, the old order had `claude` open Apple's
   dialog for the Command Line Tools before git's step could open it and wait for it (not tried on such a Mac). Where
   git can't be installed, the packs still warn and the run goes on *(my call)*. Built on branch `git-before-packs`,
   from local main at `fe7f5992`, merged locally into main in `c6c96cc8` and included in 1.1.64.
4b. **GitHub, for the PRs panel.** kestrel reads pull requests through the GitHub CLI and cannot sign in by itself, so:
   install `gh` if missing (Homebrew; GitHub's apt repository on Ubuntu/Debian; on RHEL/Rocky GitHub's rpm
   repository, added and then `dnf install gh` without `--repo gh-cli`, which GitHub's page gives but which hides
   the system repositories that gh's `git` comes from; on Fedora, Fedora's own `gh`). No sign-in question
   *(since 0.4.3; Sean, 2026-11-24: "gh auth login, why can't we put this as the first step of the walkthrough?")*:
   signed in, the line under ✓ says `signed in as <login>`; not signed in, it says `sign in from Agentic Works'
   walkthrough in VS Code (Sign in to GitHub)`, and the walkthrough's GitHub step runs the sign-in (note 101).
   Before 0.4.3 this step asked "Sign in to GitHub now…? [Y/n]" and ran `gh auth login --web`.
5. **The look** (note 101, *Follow-ups*), in the user settings file, each key once, and only if not already set; a
   settings file with comments is never rewritten (the lines are printed instead). A value of the user's own stays,
   and so does VS Code's default, once put back *(2026-12-23; below, "Put back to VS Code's default")*.
   - `"chat.disableAIFeatures": true` — VS Code's built-in Copilot off; Agentic Works' tabs take its place;
   - `"workbench.startupEditor": "none"` — no Welcome page;
   - `"workbench.secondarySideBar.defaultVisibility": "hidden"` — Claude Code's and ChatGPT's own chat views stay
     closed;
   - `"workbench.activityBar.location": "top"`;
   - `"workbench.editor.enablePreview": false` — a file opened from the Explorer gets a tab of its own, rather than
     taking the place of the one before it (1.1.16);
   - `"workbench.editor.closeEmptyGroups": false` — the group whose last file closes stays, empty, so the Claude tab
     keeps its place on the right rather than spreading over the editor area; a new Claude tab goes back into the
     group the last one left (1.1.16; note 101);
   - `"workbench.editor.doubleClickTabToToggleEditorGroupSizes": "maximize"` — a double-click on a tab hides the other
     groups, and a second one brings them back; so does a page opening in one of them *(Sean, 2026-12-22; merged
     locally into main in `5f7d89ef` and included in 1.1.55)*. VS Code's own value, `expand`, only narrows them, which
     left a strip of the group beside a chat;
   - `"workbench.statusBar.visible": false` — no status bar *(Sean, 2026-12-19; 1.1.50)*. View > Appearance > Status Bar
     turns it back on, for good (up to 1.1.55, only until the next run of the installer). It took with it VS Code's git
     branch, problem counts, cursor position and notifications bell, and Agents' own uses of it: a spinner while code
     search or voice input moves to its new folder, two short notes ("Prompt copied…", "Noted the merge of…"), and
     codebase search's indexing progress, which the footer's index panel and its pill show instead (note 241);
   - `"workbench.layoutControl.enabled": false` — no layout icons at the title bar's right (Customize Layout and the
     toggles for the side bars and the panel) *(Sean, 2026-12-22; 1.1.54)*. Layout Controls in the title bar's
     right-click menu turns them back on, for good too;
   - (0.3.2–0.3.9 also set `"agents.firstStart.openClaudeTab": true`, one Claude tab on first start. No longer: the
     walkthrough's first step opened a Claude or Codex tab when the user clicked it *(Sean, 2026-11-24)*, until 1.1.47,
     which has no such step (note 101, *No talk step*). A company's
     installer may still set it.)
   - `"agents.codebaseIndex.enabled": true` — the agents' `codebase_search` tool, only with `--codebase-search`.
     Otherwise it stays off (its default) and the walkthrough's "Search your code by meaning" step offers it
     *(Sean, 2026-11-24: "by default turn it off and decide during walk through"; 0.2.0–0.3.3 asked here, default
     yes; `--no-codebase-search` is still accepted and does nothing)*. When it is added, the step says search by
     meaning is one command away, **Agents: Install Codebase Search by Meaning**, which the installer does not run.
     When it was asked for but the user has turned it off, it stays off, and the step says so, with the command that
     turns it on: **Agents: Toggle Codebase Search** *(2026-12-23)*.
   - `"teams.signIn.clientId"` and `"teams.signIn.tenant"` — a company's own Microsoft app for the Teams sign-in
     (note 101, *Follow-ups*, "a company's own Microsoft app"), only with `--teams-app <clientId>:<tenant>`. Both
     are added only when neither is set, so a client id never meets another app's tenant. The installer checks the
     shape (a GUID, a colon, then a GUID or a domain) before any step runs; the helper checks it again. Nothing is
     asked: a company's own setup passes its IDs, and Agentic Works' repo and installer name none. *(0.3.0)*

   **Put back to VS Code's default** *(2026-12-23)*. From a menu, the title bar's right-click or the Settings editor,
   VS Code takes a setting put back to its default out of the file rather than write it (read in 1.148's code), so it
   looks like one never written, and every run wrote ours again: the status bar and the layout icons, turned back on,
   were hidden by each update (found 2026-12-22). So the installer keeps the names of the settings it wrote, or found
   there, and one gone from the file since is the user's doing and isn't written again *(my call)*:
   - It holds for the look above and for codebase search, which a company's setup may ask for at every run. The Teams
     app's pair and the terminal's `code` (note 811) are still written whenever they are absent, as the sign-in and the
     terminal need them *(my call)*.
   - The names are beside the settings they are about, in Agentic Works' storage there
     (`globalStorage/agenticworks.agentic-works/installer.json`, `{ "settings": [names] }`), so each `--profile` has
     its own. VS Code deletes the user's own with the rest of that storage once Agentic Works is uninstalled, and a
     profile's with the profile.
   - A settings file deleted, or with nothing in it, starts over: the whole look is written. One left with `{}`
     doesn't, as that is what taking out every line of the look leaves.
   - A record that can't be read counts as none; one that can't be written is a line in the log.
   - An installer from before the record left none. The status bar is kept all the same, from Agentic Works' own
     notes of what the person changed ([note 822](822-company.publishing-the-file.md)): since 1.1.55 a record for each
     install (`own-choices/<id>.json`), of which those that name this VS Code's User folder count; and the one of
     1.1.51 to 1.1.54 (`own-choices.json`), which names none. Any other look setting put back before the first run
     with the record is written once more, and holds from then on.

   Built on the branch `four-fixes`, from local main at `0d8532a0`, merged locally into main in `99206757` and included
   in 1.1.56.
6. **The icons.** Only on a VS Code **that has never been started**: `User/globalStorage/state.vscdb` is absent, or has
   no `workbench.activity.pinnedViewlets2` entry yet (the `code` CLI may create the file without one). Then write
   `workbench.activity.pinnedViewlets2` so the bar shows Explorer, Search, Extensions, Perch, Teams, Email, Jira &
   Confluence, and hides Source Control, Run and Debug, Testing, and the Claude Code and Codex containers (hidden,
   not removed), and record `agenticWorks.installer.layoutWritten` in the same transaction, as the company installer's helper does. An existing
   VS Code keeps its own layout, and the checklist says how to hide icons by hand. VS Code running during the run:
   the icons step is skipped with "quit VS Code and rerun" (VS Code would overwrite the file on exit); the other
   steps go through the `code` CLI and are fine. *(my calls: never undo someone's own layout)*
   **A company's own icons.** When the company file (`~/.config/agentic-works/company.json`, or
   `AGENTIC_WORKS_COMPANY_FILE`; one Agentic Works reads, a JSON object with a `name`) has an `activityBar`, a list
   of `explorer`, `search`, `scm`, `debug`, `testing`, `extensions`, `ai`, `teams`, `email`, `jira` and `repos`, the bar
   shows those, in that order, each once. The others of those eleven are hidden, and so are the Claude Code and Codex
   containers; other extensions' icons are left to VS Code. A company whose people open their files from the Repos tab
   names `["repos", "ai", "teams", "jira", "extensions"]`; one without GitHub keeps Explorer and Search, which have what
   Repos doesn't (new file, rename, replace, Outline, Timeline), or leaves the key out for the default. The line under
   the step names the icons, `the company file's activity bar: repos, ai, teams, jira, extensions`. An `activityBar`
   that isn't such a list (not a list, empty, or a name not among the eleven; they are lower-case, so `Explorer` isn't
   one) gets the default icons, and the line says why. Like the rest of the step it is written only on a VS Code never
   started, with the exception just below. *(2026-12-05; my calls: names rather than VS Code's ids, and the default left
   as it was)* Merged locally into main in `244c62f` (2026-12-05) and included in 1.1.36. It was the installer's alone,
   so a company file changed later moved nobody's icons; since 1.1.51 Agentic Works reads it too, and puts a new one in
   for VS Code's next start, unless the person has changed theirs ([note 822](822-company.publishing-the-file.md)).
   **VS Code's own icons give way to a company's in a place of Agentic Works' own (2026-12-29).** Such a place is a
   setup's profile (`--profile`), or on Linux Agentic Works' own VS Code (note 811). It has VS Code's icons already when
   it was opened before this step ran there: VS Code was open during the run and made the profile itself, or a run
   stopped half way. The step then said "VS Code already has an icon layout; leaving it as it is.", on every later run
   too. On a user's Mac a company's profile so kept Explorer, Search, Source Control and Run and Debug. Agentic Works'
   own change waits for VS Code to quit, which closing a Mac's windows doesn't do, for 24 hours at most, and leaves
   Claude Code's and Codex's icons and the title bar as they are (note 822).
   The step now writes there as well, once, all it writes but the window's size, when these three hold:
   - the place is Agentic Works' own;
   - the company file names the icons, with a valid `activityBar`;
   - the person hasn't changed them. That is told as Agentic Works tells it at a start, from what it noted for that
     install in `own-choices/` (note 822). Where it has noted nothing of them, as before its first start there, the
     profile may be one somebody used before. They count as VS Code's own then only when they are as VS Code starts a
     new place: its five first, in its order (Explorer, Search, Source Control, Run and Debug, Extensions), and none
     hidden of the icons that a company file can name. Agentic Works itself takes whatever it finds at its first start
     for nobody's choice, and puts a company's in at the next quit.

   What the step wrote it also notes in Agentic Works' record, once that has the icons, as Agentic Works notes its own
   writes. Else a start that goes by a newer company file would take them for the person's. VS Code's entries for other
   extensions' icons stay as they are, and with VS Code open the step says to quit it and rerun. Without a company's
   `activityBar` nothing changed: a person may give `--profile` a profile they used before, and Agentic Works would take
   the installer's icons there for the person's own. *(my calls)* The helper also looks for the company file where
   Agentic Works does now, a published one's copy first (note 822), for the mark below too: with the installer's own
   file read instead, an older list could go over the one in use. `test/installerIcons.test.js` runs both programs on
   the records they can meet, and holds the two rules together.
   Replayed in a real VS Code, 1.148 on Linux, with throwaway homes, set up as on a Mac. A profile that VS Code had made
   itself while a run was stuck: right from the first start after the next install. A second install after a quit, with
   Agentic Works' helper still waiting before it, or its wait run out: right too. Source Control hidden with a
   right-click before the second install: every icon stayed as it was. Hidden before the first, in a profile used
   before: the step left the icons, and Agentic Works put the company's in at the next quit. Not tried on a Mac.
   *(Sean, 2026-12-29: "i see all icons show up, explorer search, etc, that we wanted to remove. how?", then "yes" to
   this change)* Built on the branch `profile-icons`, from local main at `0f111562`;
   merged locally into main in `f4ed848b` and included in 1.1.63. In the same write, an editor's title bar is left with
   Agents' two buttons alone, **Agents: New Tab…** and **Agents: Sessions…**: the others' command ids are added to
   `EditorTitle` in `menu.hiddenCommands`, which is where VS Code keeps a right-click hide (there is no setting).
   Whatever is already listed stays; a value that isn't that JSON is left alone. Those hidden are Claude Code's and
   Codex's "open" buttons, which they put on every editor's title bar (`claude-vscode.editor.openLast`,
   `claude-vscode.terminal.open`, `chatgpt.openSidebar`; their diff buttons stay), and VS Code's Split Editor
   (`workbench.action.splitEditor`: Split Editor Right, or Down when splits go down), Unlock Group
   (`workbench.action.unlockEditorGroup`) and Lock Group (`workbench.action.lockEditorGroup`). On a Claude or Codex tab,
   Split Editor only opened an empty group, as VS Code shows a webview once, and Unlock Group, there because Agents
   locks a group that holds only those tabs (note 520), undid the lock with a click; Lock Group is its twin in a
   floating window. A hide holds for every editor's title bar, a file's too: Ctrl+\ and a tab's right-click menu still
   split, and the Command Palette still locks and unlocks a group. *(0.5.13; Sean, 2026-11-25: the buttons showed on the
   Get started page. Sean, 2026-12-19: Agents' two buttons alone; my call: Lock Group with Unlock Group)* Also in the
   same write, the panel's Debug Console tab is hidden, as Run and Debug's icon is: an entry
   `{"id": "workbench.panel.repl", "pinned": false, "visible": false}` in `workbench.panel.pinnedPanels`, the panel's
   own list of tabs, kept by the same part of VS Code as the activity bar's icons (a right-click on the tab writes
   the same; there is no setting). The panel's other tabs are VS Code's to show; entries already there stay, and a
   value that isn't that JSON is left alone. The checklist line reads "activity bar, editor title bar and panel
   trimmed". *(Sean, 2026-11-29)*
   In the same step, and so once, the first window is made maximized: a fresh install otherwise opens one about 60%
   of the screen, too narrow for the walkthrough's detail column beside the side bar. On that same never-started VS
   Code, `windowsState` is added to `User/globalStorage/storage.json` (mode 0 with a size to un-maximize to), only
   when absent *(Sean, 2026-11-24; tried on Ubuntu/X11: without it 60%, with it maximized)*. For a profile just made
   in a VS Code used before, the last window's state there is made maximized (*The first window's size*, below)
   *(Sean, 2026-12-24)*.
   "VS Code is running" means the VS Code of this user data directory: its `code.lock` names a live process. A scan
   for any `code` process skipped the step whenever another VS Code was open, as in every test run beside one's own
   (2026-11-24).
   And on every run and any VS Code, **the company's mark on the AI activity bar** (note 101): when a company file
   (`~/.config/agentic-works/company.json`, or `AGENTIC_WORKS_COMPANY_FILE`) names one in `icons.ai`, the helper's
   `ai-icon` copies its light file over each installed Agentic Works' `parts/agents/media/ai.svg` (on Linux, in
   Agentic Works' own extensions folder), so VS Code's first start shows it. Agentic Works does the same as it starts.
   Its line is `✓ AI icon (the company's mark, <file>)`, `(already)`, `– AI icon: <why>` (a bad entry, no Agentic
   Works, or one too old for it) or `✗` with the log. There is no line without a company file, or with one that names
   no mark. `--skip icons` leaves it out too. A company's own installer writes its company file before it runs this
   one. *(2026-11-29)* On Linux the launcher runs this step too, each time before it starts VS Code (*Linux: a VS Code
   of its own*, Launcher). *(2026-12-06)*
   It runs right after the Agentic Works step (step 4), its line just under that one, not after the icons: a run
   stopped later, by Ctrl-C or at a step that hangs, still has the mark in, for the VS Code started after it. Without
   python3 then, it runs again after the Icons step, for a Mac whose python3 comes during the run (Apple's tools, with
   the git step or Homebrew); without python3 then either, it is left to Agentic Works, whose second start shows the
   mark. *(Sean, 2026-12-12: "in the activity bar, why is the sessions icon go back to the old perch icon? we just
   restarted after installing from the local server". A run stopped at the skill packs had not reached this step, then
   near the end, and the window a company's setup opened after it read the bird. Then yes to running it right after
   Agentic Works.)* Merged locally into main in `60b9a013` (2026-12-12) and included in 1.1.41.
7. **Open VS Code** (not when run as root, not with `--dry-run` or `--no-open`), since 1.1.3 after a first install only
   (note 101, *The installer opens VS Code only on a first install*). Agentic Works' first start opens the PRs tab and
   its Get started walkthrough (note 101, *First start*). With `--profile`, it opens in that profile (`code --profile
   <name>`), and not at all when the Profile step already opened a window (step 2a).

Flags: `--dry-run` (print what would be done), `--skip <step>` (`vscode path launcher profile standalone extension
companions claude git skillpacks github homebrew settings icons open`), `--yes` (answer the standalone-five question
with Uninstall; needed with no terminal), `--no-open` (do not open VS Code at the end), `--codebase-search` (codebase
search on; off otherwise), `--teams-app <clientId>:<tenant>` (the Teams sign-in's company app, step 5; a malformed value
is a usage error, exit 2), `--help`. Exit status 0 when no step failed, else 1. *(my call)*

And four for a profile (1.1.9–1.1.12; step 2a, and *A profile of its own, and how VS Code's instances work*):
`--profile <name>`, `--folder <dir>`, `--trust-folder` and `--window-mark <file>`. A usage error, exit 2: a name that
isn't letters, digits, spaces, dots, dashes and underscores, up to 40; a folder that isn't there or isn't an absolute
path; a mark that isn't an absolute path; `--trust-folder` without `--folder`; and on Linux, since 1.1.19, `--profile`
itself, where the other three work without it (*Linux: a VS Code of its own*, below).

**OpenSSL 3 on Fedora.** Fedora 45 ships OpenSSL 4, and VS Code's rpm does not depend on `libssl.so.3`, which its
extension signature check (vsce-sign) needs: without it every `code --install-extension` fails with "Signature
verification failed". So on Fedora the VS Code step checks `rpm -q --whatprovides 'libssl.so.3()(64bit)'` and, when
nothing provides it, runs `dnf install -y 'libssl.so.3()(64bit)'` (openssl3-libs), after a fresh install and over an
existing VS Code alike; a failure is `✗` and names `dnf install openssl3-libs`.

**Administrator rights.** When a step that is going to run installs something system-wide, the run asks for the
sudo password once, after the Platform line, and first lists exactly what this run adds system-wide, only the items
that will happen: Homebrew (macOS); curl and ca-certificates, gnupg (a minimal Ubuntu/Debian); Microsoft's VS Code
package repository and its signing key, and VS Code; OpenSSL 3 (Fedora, for VS Code's extension signature checks); git (Linux, when it will be installed);
GitHub's gh package repository and its signing key, and gh. The lines say it too: `✓ VS Code (installed, with
OpenSSL 3 for VS Code's extension signature checks)` on a fresh Fedora 45, `✓ GitHub (added GitHub's package
repository, installed gh; …)`. Homebrew's installer runs `sudo` itself and can take longer than sudo's timestamp,
so while it runs a background `sudo -n -v` loop keeps it fresh; the loop ends as soon as the install does (or the
run is stopped).

**On a Mac without admin rights,** Homebrew cannot be installed: the VS Code step is `✗ VS Code: Homebrew needs an
administrator account; …` with the official download link, and the run continues with an existing `code` if there
is one; a missing `gh` is then `✗ GitHub: gh comes through Homebrew, which needs an administrator account; …`. (The
account counts as not an administrator when the up-front `sudo -v` fails.)

## Linux: a VS Code of its own (1.1.19)

Design: note 811. On Linux every run sets Agentic Works up in a VS Code of its own; macOS is as above.

- **Folders.** `${XDG_DATA_HOME:-~/.local/share}/agentic-works/<slug>/` with `data` (`--user-data-dir`), `extensions`
  (`--extensions-dir`), `shared` (`--shared-data-dir`), `bin/code`, `icon.png` (or `icon.svg`) and
  `agentic-works-install-helper` (the launcher's, below). The slug is `--name`'s in
  lowercase, each run of other characters a dash; "Agentic Works" without `--name`. Every `code` call goes through
  `code_argv`, which adds the three folders; a test fails on a `"$CODE"` used anywhere else. The helper gets
  `AGENTIC_WORKS_VSCODE_USER_DIR`, `AGENTIC_WORKS_VSCODE_EXTENSIONS_DIR` and `AGENTIC_WORKS_TERMINAL_BIN`.
- **Steps.** `vscode path launcher extension companions claude git skillpacks github settings icons open`: no Profile or
  Standalone line (`--skip profile|standalone` still parse); `--profile` exits 2 ("--profile is gone on Linux: …;
  update the command that ran this"). The reload hint and "VS Code is open" look only at its own instance
  (`vscode-running`, which asks its own data folder's socket).
- **Launcher** (after Agentic Works): `~/.local/bin/<slug>`, with the `code` found written in (else the first non-Cursor
  `code` on the PATH, never its own `bin/code`; else "VS Code isn't installed"), `--print-folders` (`data=`,
  `extensions=`, `shared=`), and VS Code started with `SNAP_INSTANCE_NAME=<slug>` (the dock, note 811: its windows'
  class is then `<slug>_code`); `<root>/bin/code`, which runs it; the desktop entry
  `~/.local/share/applications/<slug>.desktop`, with `StartupWMClass=<slug>_code`, its icon `--icon`'s PNG or SVG
  (copied in as `icon.png` or `icon.svg`; the other kind is removed after the entry is written), else Agentic Works'
  own from its newest installed extension, else `vscode`; and, where there is a `systemctl`, systemd's rule for when the
  memory runs out, a few small files in `~/.local/share/systemd/user/` (note 811, *When the memory runs out*).
  `~/.local/bin` goes on the PATH as for Claude. A
  `~/.local/bin/<slug>` the installer didn't write is left alone: `✗ Launcher: … is another command; run the
  installer with another --name`. No `…/agentic-works/*/bin/code` is ever taken for VS Code. Files are written only
  when they differ: `✓ Launcher (<slug> and its icon)` or `(already)`. When it replaces a launcher without
  `SNAP_INSTANCE_NAME` (1.1.19 to 1.1.21's) while its VS Code runs, the run ends `Quit <name> and start it again, to
  use Agentic Works <version> with its windows under its own icon in the dock.` in place of the reload line.
  Before the launcher starts VS Code, when the company file (`AGENTIC_WORKS_COMPANY_FILE`, else
  `~/.config/agentic-works/company.json`) is there, it runs `ai-icon` (step 6) on its extensions folder, with python3
  from the PATH and `<root>/agentic-works-install-helper`, the helper the step keeps there (this installer's own,
  written when it differs, and counted in the Launcher line). It prints nothing, and VS Code starts whatever that
  does; without the company file, that copy or a python3 it runs nothing. So a `.vsix` installed by hand while
  its VS Code is closed shows the company's mark from its first window (note 101). *(Sean, 2026-12-06)*
- **Settings** also adds `terminal.integrated.env.linux`: `<root>/bin` first on the PATH, so `code` in its terminals
  opens in it, and `"CHROME_DESKTOP": null`, so an Electron program started from one doesn't take its windows' class
  (VS Code takes `SNAP_INSTANCE_NAME` out of a terminal itself). The value 1.1.19 to 1.1.21's installer wrote (PATH
  alone, exactly) is replaced; any other is the user's and is kept.
- **Open:** on a first install only, through the launcher (`--disable-workspace-trust` with `--trust-folder`, then
  `--folder` or its workspace file, as with a profile: *What the installer does with it*, below); a rerun opens nothing.
  As root: "Running as root, so VS Code is not opened. To start it: <launcher> --no-sandbox".
- Flags: `--name <name>` (the profile-name rule, with a letter or digit in it; since 1.1.47 not one whose folder
  Agentic Works keeps for itself, such as `jira`: [note 131](131-folders-under-one-name.md)) and `--icon <file>` (a PNG,
  or an SVG: an `<svg` element in it; made absolute). `--folder`, `--trust-folder` and `--window-mark` work without
  `--profile`.

## How it is built

A company's installer (kept outside this repo: a script and its helper, tested on Ubuntu
22.04/24.04 and Rocky 8/9 in containers) already does steps 1, 2, 5, 6 and parts of 4, with the checklist, rerun
safety, bash 3.2 compatibility for macOS and stub-based tests. *(Sean: build on it)*

- Its **generic half moves into the Agentic Works repo** as `installer/agentic-works-install.sh` and `installer/agentic-works-install-helper`
  (Python, stdlib only, for the settings merge and `state.vscdb`), with their tests in `installer/test/`, rewritten
  without anything company-specific.
- `agentic-works-install.sh` is **one file** when downloaded: the release step inlines the helper (as a here-document the
  script writes to a temp file and runs with the system `python3`). *(my call: one download, nothing else fetched
  except the `.vsix`)* The inlined copy is used before an `agentic-works-install-helper` beside the script: run as
  `curl | bash`, the script's own directory is unknown and that lookup would search the current directory, where a
  planted file would run. A source-tree script uses the one beside it; `AGENTIC_WORKS_INSTALL_HELPER` overrides both.
- **Which Python.** Without a usable `python3`, the settings and icons steps are `–` with a note saying how to
  install it. On macOS, only `/usr/bin/python3` needs Command Line Tools (`xcode-select -p`): that shim opens
  Apple's install dialog when they are missing, so it is not run then; any other `python3` (Homebrew's) counts as
  it is. With `--profile`, which can't go on without python3, the Profile step brings the tools itself (step 2a,
  1.1.13). The helper runs on Python 3.6 (stdlib only), so RHEL 8's `dnf install python3` is enough; and on RHEL with
  no `python3` command at all, the installer uses `/usr/libexec/platform-python` (dnf's own 3.6), which every RHEL 8
  has. No minimum version is checked.
- **A company's installer becomes a layer**: it downloads a pinned release's `agentic-works-install.sh` and runs it with
  `--no-open`, and **never** `--yes` (note 101: `--yes` would answer the standalone-five uninstall for the user). A
  company installer refuses a machine it wasn't meant for rather than migrating it. It checks the layer's exit status,
  then runs its own steps (the company file, MCP servers, sign-ins, token files) and opens VS Code itself. That is a
  separate change in the company's own repo, after this one ships. Since Agentic Works ships through GitHub releases for
  now, a company installer switches when the first release exists, not when Agentic Works reaches the Marketplace (note
  101's *Installers that set up the four today* is updated to match). *(my call)*

## Flows

A fresh Mac:

```
 user            agentic-works-install.sh          Homebrew / apt / dnf     GitHub release        VS Code (code CLI)
   |                    |                          |                       |                      |
   |-- bash it -------->|                          |                       |                      |
   |                    |-- platform ok            |                       |                      |
   |                    |-- code missing: Homebrew missing → install it; then the VS Code cask ->|   |
   |                    |-- PATH block in the login profile (once)         |                      |
   |                    |-- code --list-extensions: none of the five --------------------------->|
   |                    |-- python3? [no: settings and icons skipped, with a note]                |
   |                    |-- download agentic-works-x.vsix ---------------------->  |                      |
   |                    |<-- file; SHA-256 matches  |                      |                      |
   |                    |-- --install-extension agentic-works, claude-code, chatgpt,              |
   |                    |   agentic-works-audio; rm perch-audio --------------------------------->|
   |                    |-- Claude Code's CLI, git, the skill packs: what is missing              |
   |                    |-- gh missing: install it (signed in later, in the walkthrough)        |
   |                    |-- settings: the look (none set before)           |                      |
   |                    |-- state.vscdb absent: write the icon layout      |                      |
   |<-- ✓ checklist (platform, VS Code, PATH, Agentic Works, companions, Claude Code CLI, git, skill packs, GitHub,
   |    Homebrew on the PATH, settings, icons); Done: 12 ✓ 0 – 0 ✗
   |                    |-- open VS Code ------------------------------------------------------> |
   |                    |                                    [Agentic Works first start: PRs tab opens]   |
```

The failure that matters most — the standalone five are installed (macOS, step 3):

```
 user            agentic-works-install.sh                                    VS Code (code CLI)
   |                    |-- code --list-extensions --------------------->|
   |                    |<-- seanahn.perch, seanahn.jay, … --------------|
   |<-- "Agentic Works replaces Perch and jay. Uninstall them and use Agentic Works? [Y/n]"
   | [Y]                |-- --uninstall-extension each; then Agentic Works ----->|
   | [n]                |-- ✗ Agentic Works: stopped — Agentic Works would clash with Perch and jay; uninstall …
   | [no terminal]      |-- ✗ Agentic Works: Perch and jay would clash with Agentic Works, and there is no terminal …
   |                    |   steps 4–7 skipped; VS Code (if just installed) stays; exit 1
```

A download that fails its check: the `.vsix` is deleted, never installed, `✗ Agentic Works: the download did not match its
checksum — run the installer again`; the other steps still run, and the exit status is 1.

## A profile of its own, and how VS Code's instances work (1.1.9–1.1.12)

*(Sean, 2026-11-28: "can we add detailed finding, how this works to notes/102? also add UML sequence diagarams in
ascii on how the vscode instances work")*

A company's setup wants Agentic Works in a VS Code profile of its own ("Acme Works" below), in one new window, on
the folder the setup made, with that folder trusted and Get started showing, whether VS Code is open or closed when
the setup runs. With VS Code closed that was simple. With VS Code open it took four releases, each stopped by
something about how VS Code treats a second `code` call, its profiles or its trusted folders. This section records
what was found, how the installer uses it, and what is left. Note 101's *Follow-ups* has an entry for each release.
Since 1.1.19 the installer does this on macOS alone; on Linux it refuses `--profile` (*Linux: a VS Code of its own*,
above).

**How each fact is known.** *Seen*: watched on VS Code 1.129.1 on Linux (x64), on a hidden X display (Xvfb) with
throwaway homes, 2026-11-27 and 2026-11-28. *Code*: read in that version's own files, `bin/code` and, under
`resources/app/out`, `cli.js`, `main.js`, `vs/code/node/cliProcessMain.js` and the workbench's bundle; they are
minified, so what is quoted are the names that survive (methods, channels, files). *Not tried* says so. Nothing here
was tried on macOS, with the snap's VS Code, or with a portable one.

### Release by release

What came up with VS Code open, a company's setup around the installer:

| Release | Added | What came up |
|---|---|---|
| 1.1.9 | `--profile` | Two new windows: one on the profile, with Get started; then the setup's own, on its folder, in Restricted Mode. *(Sean, 2026-11-27: "it started 2 new vscode, first one looks good, second one has trust issue")* |
| 1.1.10 | `--folder`, `--window-mark` | One new window, on the folder, in Restricted Mode with VS Code's own walkthrough; and, on VS Code's very first launch, its "Welcome to VS Code" Copilot sign-in. *(Sean, 2026-11-28: "i got 2 of these windows")* |
| 1.1.11 | the welcome turned off first | The same window without the welcome: still in Restricted Mode, still VS Code's own walkthrough. *(Sean, 2026-11-28: "still 2 new vscode instances"; the other one was the test's own stand-in for an open VS Code)* |
| 1.1.12 | `--trust-folder`, `--skip-welcome`, the check that a running VS Code will take the call, the settings put in as the profile is made | One new window: on the folder, not restricted, Get started showing, the look there from the start. |
| 1.1.13 | the Profile step brings Apple's Command Line Tools when a Mac's python3 is only the placeholder (step 2a) | Nothing new with VS Code open. The comments that said "every window until it quits" say it right. |

### How VS Code's instances work

**`code` is a launcher.** *(code)* `/usr/bin/code` is a shell script (`bin/code`) that runs VS Code's own binary as
plain Node (`ELECTRON_RUN_AS_NODE=1`) on `cli.js`, which decides what the call is:

- `--version`: `cli.js` prints it. Nothing starts *(seen)*.
- `--install-extension`, `--uninstall-extension`, `--list-extensions`, `--update-extensions`, `--locate-extension`
  (and `--install-source`, `--add-mcp`, `--telemetry`): done in that same process (`cliProcessMain.js`), on the
  files. A running VS Code is never asked; it notices the change *(seen: Agentic Works installed this way started in
  the open window, with no reload)*.
- Anything else: `cli.js` starts the app (the same binary, without `ELECTRON_RUN_AS_NODE`) as a detached process
  with its output dropped, and returns at once; it waits only with `--wait`, `--verbose` or `--status`. On macOS it
  goes through `open -n -g -a` *(code; not tried)*.

**One main process for each user data folder.** *(code)* The folder is `--user-data-dir` when given; else
`$VSCODE_PORTABLE/user-data`; else `$VSCODE_APPDATA/Code`; else `~/Library/Application Support/Code` on macOS, and
`$XDG_CONFIG_HOME/Code` or `~/.config/Code` on Linux. A process of the app first reads
`User/globalStorage/storage.json` (its windows, and the list of profiles), then tries to become that folder's main
process by listening on a socket named after the folder and its own version:

- Linux with `XDG_RUNTIME_DIR` set: `$XDG_RUNTIME_DIR/vscode-<sha256 of the folder's path, 8 hex>-<the version's
  first four characters>-main.sock`; for 1.129.1 it ends `-1.12-main.sock` *(seen: the name worked out this way was
  the socket of a running 1.129.1)*.
- macOS, or no `XDG_RUNTIME_DIR`: `<the folder>/<the version's first four characters>-main.sock` *(code; not
  tried)*.
- So 1.120 to 1.129 all look for `1.12`, and 1.130 will look for `1.13`.

Then one of three things:

- **Nobody listens there.** This process is the main process. It writes its process number, in plain digits, into
  `<the folder>/code.lock`, reads the rest of its state, and opens its windows.
- **Somebody listens** (`EADDRINUSE`). It connects, calls `start(args, env)` on the `launch` channel, which hands its
  arguments and its environment to the main process, and exits. The main process opens the window. (When that takes
  more than 10 s, it warns that the running VS Code isn't responding.)
- **The socket's file is there with nobody behind it**, left by a crash (`ECONNREFUSED`). It deletes the file and
  tries again, as the first.

**`code.lock` is no test of that.** *(code)* The main process writes the lock once it has the socket, and deletes it
when it shuts down *(seen: gone within seconds of a SIGTERM)*. A crash leaves it, naming a process that is gone, or
later some other process. Nothing reads it to decide the hand-over. A lock naming a live process says a VS Code
probably runs on this folder; it doesn't say that a `code` run now will reach it.

**Out of reach.** A `code` that works out another socket name than the running VS Code listens on finds nobody, and
starts a second main process on the same user data folder. *Seen* with another `XDG_RUNTIME_DIR`; in that run the
extension ended up missing from the profile. From the name, the same follows once an update has put a version on disk
whose first four characters differ, 1.130 beside a running 1.129 *(code; not tried: there was no such version yet)*.
It happened on 2026-11-29 ([note 811](811-install.own-vscode.md), *What it is for*).

In the diagrams, `[opts]` are the options of that `code` call (`--disable-workspace-trust`, `--skip-welcome`),
`DIR` is a folder and `NAME` a profile; a line in `[…]` is a condition.

A start: no VS Code runs on this user data folder.

```
 shell           code (script, cli.js)           new VS Code process          the socket, code.lock         its windows
   |                       |                              |                             |                        |
   |-- code [opts] DIR --->|                              |                             |                        |
   |                       |-- start the app, detached -->|                             |                        |
   |<-- returns -----------|                              |                             |                        |
   |                       |                              | reads storage.json: the     |                        |
   |                       |                              | profiles are listed in it   |                        |
   |                       |                              |-- listen on the socket ---->|                        |
   |                       |                              |<-- nobody has it -----------|                        |
   |                       |                              | so it is the main process   |                        |
   |                       |                              |-- its pid into code.lock -->|                        |
   |                       |                              | reads its state, with the   |                        |
   |                       |                              | trusted folders in it       |                        |
   |                       |                              |-- open DIR; options = [opts] ----------------------->|
   |                       |                              | [later, from inside: File > New Window, Open Folder] |
   |                       |                              |-- open it; options = [opts] again ------------------>|
   |                       |                              | [quit] deletes code.lock    |                        |
```

The hand-over: a VS Code runs on this user data folder, and `code` reaches it.

```
  code             second VS Code process       the socket         main process (running)                  its windows
    |                         |                      |                        |                                 |
    | $ code [opts] DIR       |                      |                        |                                 |
    |-- start the app ------->|                      |                        |                                 |
    | returns                 |                      |                        |                                 |
    |                         |-- listen ----------->|                        |                                 |
    |                         |<-- EADDRINUSE -------|                        |                                 |
    |                         |-- connect; launch.start(args, env) ---------->|                                 |
    |                         |                      |                        |-- open DIR; options = [opts] -->|
    |                         |<-- done --------------------------------------|                                 |
    |                         x exits                |                        |                                 |
    |                                                |                        | [later, from inside it]         |
    |                                                |                        |-- open it; options = its own -->|
```

Out of reach: a VS Code runs on this user data folder, and `code` looks for it under another name.

```
  code             second VS Code process         the socket name it works out         the first main process
    |                         |                                 |                                 |
    | $ code DIR              |                                 |                                 | listens on another
    |-- start the app ------->|                                 |                                 |
    |                         |-- listen ---------------------->|                                 |
    |                         |<-- nobody has it ---------------|                                 |
    |                         | so it is a main process too: its pid goes over the first's        |
    |                         | in code.lock, it read the same storage.json, and it opens         |
    |                         | DIR in a window of its own      |                                 |
    |                         |                                 |                                 | never hears of it
```

A socket file left by a crash: no second VS Code, and no failure.

```
   new VS Code process                     a socket file, left by a crash
            |                                             |
            |-- listen ---------------------------------->|
            |<-- EADDRINUSE ------------------------------|
            |-- connect --------------------------------->|
            |<-- ECONNREFUSED: nobody listens ------------|
            |-- delete the file; listen again ----------->|
            |<-- nobody has it ---------------------------|
            | a start like any other                      |
```

### Which options a window gets

`--disable-workspace-trust` and `--skip-welcome` are read by each window from its own arguments *(code: the
workbench's `disableWorkspaceTrust` and `skipWelcome`)*. Whose arguments those are depends on who opened the window:

- **A window opened by a `code` call** gets that call's. On a hand-over, the main process builds the window's
  configuration from its own arguments with the call's laid over them, and the call's say something for every on/off
  option: the parser fills each one not given with `false`. So the call decides, both ways *(code, seen)*.
- **A window VS Code opens by itself**, which is the window of its own start and any window opened from inside it
  (File > New Window, Open Folder), gets the arguments VS Code was started with *(code, seen)*.

Seen on 2026-11-28 with `--disable-workspace-trust`: every folder new and untrusted, a small extension reporting
`vscode.workspace.isTrusted` from each window, one main process in each case.

| VS Code was started | The window | Trusted? |
|---|---|---|
| with the option | the one it started on | yes (trust is off) |
| | one opened from inside it | yes |
| | one opened by a later `code --new-window`, no option | no: Restricted Mode |
| with no option | the one it started on | no |
| | one opened from inside it | no |
| | one opened by a later `code --disable-workspace-trust --new-window` | yes |
| | one opened from inside that window | no |
| | one opened by a later `code --new-window`, no option | no |

"Opened from inside" was an extension calling `vscode.openFolder` with `forceNewWindow`; that File > New Window and
Open Folder go the same way is from the code. The windows VS Code brings back when it starts weren't tried. Seen the
same day: a window keeps its option through a reload, and when a folder is added to it (`code --add`), and loses it
when another folder is opened in it.

What follows for the installer:

- Given on a call that a running VS Code takes, the two options hold for the one window that call opens. That is
  what is wanted.
- Given on a call that turns out to be a start, they hold for that VS Code's own window and for every window opened
  from inside it until it quits: workspace trust would be off for whatever folder the user opens next from the menu.
  So the installer has to know the call will be handed over before it gives them.

1.1.12's own notes and comments say "every window until it quits". That was a reading of the code; the check above,
made after the release, found the exception, the windows that later `code` calls open. The reason for knowing first
stands. The installer's and the tests' comments say it right from 1.1.13.

### Trusted folders

- **Where** *(code, seen)*. The key `content.trust.model.key`, with the value `{"uriTrustInfo":[{"uri":…,
  "trusted":true}]}`, in the storage VS Code shares between its profiles: on 1.129,
  `~/.vscode-shared/sharedStorage/state.vscdb` (`--shared-data-dir` moves it); on older versions,
  `User/globalStorage/state.vscdb`. An entry written into the first before a start made the folder open trusted; one
  written only into the second didn't.
- **When it is read** *(seen)*. When VS Code starts, and not again. An entry written beside a running VS Code didn't
  count for a window opened afterwards; after a quit and a start with no option, the same folder opened trusted.
- **When it is written** *(code; not tried)*. When the user trusts or distrusts a folder, VS Code stores the whole
  list it holds under the key (`saveTrustInfo`), so an entry written beside it since it started is gone.
- **Whether VS Code asks** *(seen on 1.148, 2026-12-24)*. Not by itself, since 1.126 (June 2026):
  `security.workspace.trust.startupPrompt` is `never`, where it was `once`. A folder it doesn't trust opens in
  Restricted Mode with a thin banner (`security.workspace.trust.banner`), and the command "Workspaces: Manage Workspace
  Trust" opens the page with the Trust button. Those settings are for the whole application: VS Code reads them from the
  user's own `settings.json` only, not from a profile's. It does ask before it opens a file from outside in a window
  whose folder it trusts ("Do you want to allow untrusted files in this workspace?").
- **What Restricted Mode does to Agentic Works** *(seen)*. Up to 1.1.57 VS Code leaves it off: an extension with code
  that doesn't declare `capabilities.untrustedWorkspaces` in its `package.json` is off in an untrusted folder. So no
  Get started, and VS Code shows its own walkthrough instead. Since then (`works8`, merged locally into main in
  `376740ca` and included in 1.1.58) it says that it is off, with a button to trust the folder:
  [note 101](101-agentic-works.md#a-folder-vs-code-doesnt-trust-2026-12-24).

### Profiles

- A window opened with `--profile NAME` is on the profile of that name, and VS Code makes one when there is none
  (`createNamedProfile`), in a folder under `User/profiles` named with an id of its choosing *(code, seen)*.
- Profiles are listed in `User/globalStorage/storage.json` (`userDataProfiles`: a `location` and a `name` each). A
  running VS Code writes that file from what it holds, so a profile written beside it is lost *(seen, 2026-11-27)*.
  With VS Code closed, a folder and a line written there are a profile at its next start *(seen)*.
- `code --profile NAME --install-extension …` refuses a name that isn't listed: `Profile 'NAME' not found.`
  *(code)*. So the profile has to be there before any extension goes in.
- When a running VS Code makes a profile for a new window *(seen, 2026-11-28, timed with inotify)*: the profile's
  folder appears about 0.1 s before `storage.json` lists it; the window reads the profile's `settings.json` once,
  about 0.1 s after it is listed (about 0.5 s after `code` was called), and watches the file only from about a second
  later. A `settings.json` written in between isn't applied until the file is written again.
- Each profile has its own state, so it starts with a fresh walkthrough *(seen)*.

### The first-launch welcome

On a brand-new home's first VS Code, a "Welcome to VS Code" window asks to sign in to Copilot. The setting behind it,
`workbench.welcomePage.experimentalOnboarding`, is for the whole application: VS Code reads it from the user's own
`settings.json`, whatever profile the window is on *(seen: the welcome shows without the line there, and not with
it)*. `--skip-welcome` stops it too, with VS Code's startup page and its own walkthrough, for the window that gets
the option *(code)*.

### The first window's size

VS Code keeps its windows' places and sizes in `windowsState` in `User/globalStorage/storage.json`, whatever profile
they are on, and a new window gets the first of these that applies *(code; seen on 1.148)*:

1. for a folder or a workspace listed in `openedWindows`, the state listed;
2. with no other window open, the last window's state (`lastActiveWindow`);
3. VS Code's own size, in the middle of the screen (1440x900 on a folder, 1200x800 without one), or what
   `window.newWindowDimensions` says. That setting is for the whole application, and for this VS Code reads only the
   user's own `settings.json`: in a profile's it does nothing.

A quit writes the last window, and lists the windows only when two or more were open. A plain start reopens the last
one and those listed. A Mac's maximized window is written as a normal one of that size *(code)*.

So a profile's first window opened at the size of the person's last window in a VS Code used before and closed, and
opens at VS Code's own size in one that is open. Since 2026-12-24 the Icons step makes `lastActiveWindow` maximized, at
the place and size it had, and lists that window as it was when it isn't listed. The profile's first window opens
maximized (2), and the person's own come back at their own sizes (1), also when the person starts VS Code before the
setup does.

- **Not the setup's folder, listed as a maximized window.** A plain start reopens what is listed. A person who started
  VS Code before the setup did got that folder in a window on their own profile, and the setup's
  `code --profile NAME DIR` then went to that window: nothing opened on the profile *(tried)*.
- **VS Code open: as before.** Only the setting in the user's own `settings.json` would maximize that window, and with
  it every new window of theirs.

*(Sean, 2026-12-24: "is it possible to maximize the vscode when it's first time ever installation", then yes to it for
VS Code closed; my call: the last window's state rather than the folder's)* Built on branch `first-window-mac`, from
local main at `a9eb48a1`, merged locally into main in `d7fa28ac` and included in 1.1.58.

### A note in the early window (2026-12-24)

With VS Code open, the window that makes the profile is there before Agentic Works is in: empty, with no word, for half
a minute to a minute and more, while the extensions are downloaded *(24 to 75 s here)*. Somebody's first run of a
company's build looked broken for that *(Sean, 2026-12-24: "on first run, it showed empty screen")*, and he approved a
fix by which "the early window explains itself: it says [the product] is still being installed". Built on `works8`,
from local main at `ee6b3eba`, merged locally into main in `376740ca` and included in 1.1.58.

- **A text file opens in that window**, beside the folder, in a tab with its name: `Installing Acme Works` (the
  profile's), in `~/.config/agentic-works/installing/`. It says:

  ```
  Acme Works is still being installed.

  Leave this window open: Acme Works starts in it by itself, in a minute or two.
  The terminal where you started the installation shows how far it is.
  ```

- **Agentic Works closes the tab** once its first start has opened its own pages, and removes the file, its line in
  File > Open Recent and its folder (`src/installNote.js`). In a folder VS Code doesn't trust it does so once its notice
  is up. Only the window that shows the note does this: a run may still be going on, and says in the note how it went. A
  note whose tab was closed by hand goes a day later, at any window's start.
- **What the person writes is never taken for ours.** The installer lets nobody write to the note (mode 0400). While
  something is typed in it, its tab stays. VS Code asks before it saves that, with Auto Save on too *(seen)*: "Failed to
  save 'Installing Acme Works': File is read-only", with a button Overwrite. That button lets the user write to the file
  from then on *(code)*, so it is theirs, and neither Agentic Works nor a later run touches it. Nor does either touch
  another file there: VS Code proposes the note's folder for a new file that is saved in that window *(seen)*.
- **The file doesn't go on saying what is no longer so.** A run that ends with the file still there writes it anew, and
  VS Code shows the new text by itself *(seen)*: that Acme Works isn't installed, that the terminal says why, and to run
  the same command again; or, with Agentic Works in, how to reload the window. A run that is stopped does the same
  (Ctrl-C, or its terminal closed). The next run, with that window still open, has it say again that Acme Works is being
  installed.
- **Not where VS Code would ask.** In a window whose folder VS Code trusts, a file from outside brings up a question
  (*Trusted folders*, above). A window with no folder it puts in Restricted Mode *(seen)*. So the file goes along only
  with `--folder`, when the window gets `--disable-workspace-trust` or the helper's `vscode-untrusted` says that VS Code
  surely doesn't trust the folder. That reads both of VS Code's lists; where there is none, or one that can't be read,
  it says that VS Code may. In any other window nothing opens, as before.

*(my calls: a file and its tab; its place and its words; the three ends; nothing where VS Code would ask; nobody may
write to it; the day)*

### What the installer does with it

Four flags, for a setup around the installer (`--profile` alone works for anyone):

- `--profile <name>`: the extensions (`code --profile`), the look and the icons go into that profile. A name is
  letters, digits, spaces, dots, dashes and underscores, up to 40.
- `--folder <dir>` (an absolute path, there): with VS Code open, the window that makes the profile opens on it. Since
  2027-01-01 it opens on the folder's workspace file when there is one, `<dir>/.agents/<its name>.code-workspace`: a
  company's window is on that, so that repositories from anywhere can join it ([note
  151](151-window.one-for-every-repository.md#company)).
- `--trust-folder` (only with `--folder`): that window opens the folder trusted. For a setup that made the folder
  itself, and so vouches for it. Trust is off for the whole window then. So with it a workspace file opens only while it
  names nothing but its own folder, and else the folder does *(my call)*.
- `--window-mark <file>` (an absolute path): made when the run opened a window, so the setup opens no other.

**VS Code closed.** The helper's `vscode-profile NAME` finds no `code.lock` naming a live process, and makes the
profile by files: a folder `User/profiles/agentic-works-<8 hex of the name's sha256>`, the user's `settings.json`,
`keybindings.json`, `tasks.json` and `snippets` copied in, and a line in `storage.json`. The lock is enough for this
choice: one left by a crash, naming some other live process, only sends the run down the other path, where nothing
answers on the socket and no option is given *(seen: one window, trusted, Get started)*. A setup runs the installer
with `--no-open`, so the installer opens nothing; the setup then calls `code --profile NAME DIR` with no option. That
call is a start, and a start reads the trusted folders, the setup's entry among them. (Run by hand, without
`--no-open`, the installer opens `code --profile NAME` itself after a first install.)

```
  a company's setup             installer                           helper                        VS Code
          |                         |                                  |                             |
          | makes DIR; trusts it    |                                  |                             |
          | (writes state.vscdb)    |                                  |                             |
          |-- runs it, --no-open -->|                                  |                             |
          |                         |-- vscode-profile NAME ---------->|                             |
          |                         |                                  | no live code.lock: makes it |
          |                         |                                  | by files: a folder, a line  |
          |                         |                                  | in storage.json; the user's |
          |                         |                                  | settings, keybindings,      |
          |                         |                                  | tasks, snippets copied in   |
          |                         |<-- 0: made, with your settings --|                             |
          |                         | code --profile NAME              |                             |
          |                         |   --install-extension VSIX       |                             |
          |                         |   (cli.js, on the files)         |                             |
          |                         |-- vscode-settings -------------->|                             |
          |                         |                                  | the look, into the profile  |
          |                         |-- vscode-layout ---------------->|                             |
          |                         |                                  | the icons, into the profile |
          |                         | opens nothing (--no-open);       |                             |
          |                         | makes no window mark             |                             |
          |<-- exit 0 --------------|                                  |                             |
          |-- code --profile NAME DIR   (no option; this call is a start) -------------------------->|
          |                         |                                  |                             | a start: it reads
          |                         |                                  |                             | the trust. One
          |                         |                                  |                             | window: trusted,
          |                         |                                  |                             | Get started
```

**VS Code open.** `vscode-profile NAME` says so (exit status 2), and VS Code has to make the profile itself, in a
window opened on the name. In order:

1. `vscode-no-onboarding`: the first-launch welcome off, in the user's own settings.
2. The check: `code --version`, which starts nothing, and then the helper's `vscode-running --code-version
   <version>`, which works out the socket's name as VS Code does, in the installer's own environment, and connects
   to it, waiting 2 s at most (VS Code takes no notice of a connection opened and closed, *seen*). Something
   answers: the window gets `--skip-welcome`, and `--disable-workspace-trust` when `--folder` and `--trust-folder`
   were given; and the note is written, if the window may have it (*A note in the early window*, above). Nothing
   answers, `code` gives no version, or `VSCODE_PORTABLE`, `VSCODE_APPDATA` or `VSCODE_DEV` is set (other data):
   neither option and no note, and the window opens as it did before 1.1.12.
3. `code [options] --profile NAME --new-window DIR [note]`, run behind, with the workspace file in place of DIR when it
   opens on that; the window mark is made.
4. Beside it, `vscode-profile NAME --fill --look --wait 30`. Every 0.01 s it looks for the one new folder under
   `User/profiles` that `storage.json` doesn't list yet, and writes `settings.json` into it: the user's own, with
   the look's keys added where absent. That is before the window reads it. Once the profile is listed, it copies
   keybindings, tasks and snippets where the profile's own are blank. Should the profile turn out to be another
   folder, the file is taken back. No profile within 30 s (`AGENTIC_WORKS_INSTALL_PROFILE_WAIT`): the step fails,
   `VS Code didn't make it in the window opened on it; quit VS Code and rerun`.
5. The extensions go in with `code --profile NAME --install-extension`, on the files, and Agentic Works starts in
   the open window: Get started. The note's tab closes, and its file goes.
6. The Settings step writes the profile's `settings.json` once more (`vscode-settings --rewrite <seconds>`), not
   before the window has had 10 s (`AGENTIC_WORKS_INSTALL_SETTLE`): a window that missed the early write reads this
   one.
7. Nothing else is opened: not by the installer, which opened that window, and not by the setup, which finds the
   mark. A note that is still there as the run ends says how it went.

```
 installer                                 helper                   VS Code (running)        new window
     |                                        |                             |                     |
     |-- vscode-profile NAME ---------------->|                             |                     |
     |<-- 2: VS Code is running --------------|                             |                     |
     |-- vscode-no-onboarding --------------->|                             |                     |
     |                                        | welcome off, in the user's  |                     |
     |                                        | own settings.json           |                     |
     | code --version: V (starts nothing)     |                             |                     |
     |-- vscode-running --code-version V ---->|                             |                     |
     |                                        |-- connect to the socket --->|                     |
     |                                        |<-- accepted ----------------|                     |
     |<-- 0: running -------------------------|                             |                     |
     | [0] opts = --skip-welcome              |                             |                     |
     |     --disable-workspace-trust;         |                             |                     |
     |     writes NOTE                        |                             |                     |
     | [2, or no V] opts = none, no NOTE      |                             |                     |
     |-- code [opts] --profile NAME --new-window DIR [NOTE] & ------------->|                     |
     | makes the window mark                  |                             |                     |
     |-- vscode-profile NAME --fill --look -->|                             |                     |
     |                                        |                             | makes NAME: a new   |
     |                                        |                             | folder in profiles  |
     |                                        | sees it: settings.json in,  |                     |
     |                                        | the user's own + the look   |                     |
     |                                        |                             | lists NAME in       |
     |                                        |                             | storage.json        |
     |                                        |                             |-- open DIR -------->|
     |                                        |                             |                     | options = [opts]:
     |                                        |                             |                     | not Restricted, no
     |                                        |                             |                     | welcome; it reads
     |                                        |                             |                     | settings.json, and
     |                                        |                             |                     | shows NOTE in a tab
     |                                        | sees NAME listed: copies    |                     |
     |                                        | keybindings, tasks and      |                     |
     |                                        | snippets                    |                     |
     |<-- 0: filled --------------------------|                             |                     |
     | code --profile NAME                    |                             |                     |
     |   --install-extension VSIX             |                             |                     |
     |   (cli.js, on the files)               |                             |                     |
     |                                        |                             |                     | Agentic Works starts
     |                                        |                             |                     | with no reload: Get
     |                                        |                             |                     | started; closes
     |                                        |                             |                     | NOTE and removes it
     |-- vscode-settings --rewrite S -------->|                             |                     |
     |                                        | after S s: settings.json    |                     |
     |                                        | written again               |                     |
     |                                        |                             |                     | reads it again
     | opens no window: it opened one         |                             |                     |
```

**Why the socket, and not the lock** *(review, 2026-11-28)*. A first version of 1.1.12 gave the options when
`code.lock` named a live process called `code`. That can be so while the `code` call still becomes a start (a lock a
crash left, or a VS Code out of reach), and options given to a start hold for that VS Code's own window and every
window opened from inside it. The socket is VS Code's own test for the hand-over, so the installer asks what the
`code` call is about to ask, a moment earlier.

**Before 1.1.12** the same run ended in Restricted Mode:

```
 installer (1.1.10, 1.1.11)                             VS Code (running)          new window
              |                                                 |                       |
              | (the setup has written DIR into the trusted     |                       |
              | folders, beside the running VS Code)            |                       |
              |-- code --profile NAME --new-window DIR -------->|                       |
              |                                                 | makes NAME, empty     |
              |                                                 |-- open DIR ---------->|
              |                                                 |                       | DIR isn't in the trusted
              |                                                 |                       | folders it read when it
              |                                                 |                       | started: Restricted Mode
              | code --profile NAME --install-extension VSIX    |                       |
              |                                                 |                       | Agentic Works is off in
              |                                                 |                       | Restricted Mode: no Get
              |                                                 |                       | started; VS Code's own
              |                                                 |                       | walkthrough instead
              | the look into the profile's settings.json,      |                       |
              | after the window read it                        |                       |
```

**What a setup around the installer does:**

- makes its folder, and writes it into VS Code's trusted folders, where it counts from VS Code's next start;
- puts what Agentic Works reads when it starts (the company file, its skills, the Get started request) in place
  before it runs the installer, because Agentic Works starts in that window as soon as it is installed;
- runs the installer with `--profile NAME --folder DIR --trust-folder --window-mark FILE --no-open`, and never
  `--yes`;
- afterwards calls `code --profile NAME DIR`, with no option, unless the mark is there. With `folder` in the company
  file, it makes DIR's workspace file along with DIR, and opens that (the README, *A command that opens the company's
  folder*).

### Checked

- At the release, under Xvfb with VS Code 1.129.1 and throwaway homes. VS Code open: one new window, on the folder,
  not restricted, Get started showing, the look there from the start. VS Code closed: one window, the same, VS Code
  started with neither option. A lock left naming another process: the same. VS Code open but out of `code`'s reach
  (another `XDG_RUNTIME_DIR`): neither option in any process.
- After the release, 2026-11-28: the table in *Which options a window gets*.
- The first window's size, 2026-12-24, under Xvfb with VS Code 1.148.0 and throwaway homes, by the state VS Code logs
  for each window. A VS Code never started, and one closed with one window open or with two: the profile's first window
  maximized, and the person's own folder, opened after it, at its own size. The person starting VS Code first: their
  windows as they were, and the profile's at VS Code's own size. Not tried on a Mac.
- The note, 2026-12-24, under Xvfb with VS Code 1.148.0 and throwaway homes: the installer run as on a Mac beside an
  open VS Code, the `.vsix` coming slowly from a local server.
  - With `--trust-folder`: the note was in the window 1.5 s after the run started, with no question and no banner. Then
    came Get started, and 0.2 s later the tab was closed and the file gone.
  - A folder VS Code doesn't trust, without `--trust-folder`: the note, with no question; then Agentic Works' notice
    (note 101), the tab closed, the file gone. A folder it trusts: no note and no question.
  - A download that failed, and Ctrl-C: the text changed as the run ended. Run again with that window open: "still being
    installed", then Get started. VS Code quit first, and started after the second run: its windows came back, the
    note's tab closed, and the note was gone from File > Open Recent.
  - Words typed over the note, with Auto Save on: VS Code asked, and the tab, the words and a new file saved beside the
    note were all there at the end.
  - Another window of Agentic Works started while a run was going on: the note stayed, and said how the run ended.
  - Not tried on a Mac. The installer's tests, run whole with bash 3.2.57, a Mac's version: all pass.
- In the tests (`installer/test/`): the socket's name for a version, a data folder and a runtime folder; a socket
  that answers, one nobody listens on, a lock alone; the Profile step's lines; the options given and not given; the
  windows' states after the Icons step, and those it leaves alone; the note given and not given, its words while a run
  goes on and after one that ended, failed or was stopped, and VS Code's lists of trusted folders. The tab and the file
  going, and what stays: `test/installNote.test.js` and `test/off.test.js`. 113 deliberate breaks of the note's code,
  one at a time: each fails one of them.

### Left

- Workspace trust stays off in that window until VS Code restarts or the window opens another folder, so a folder
  added to its workspace meanwhile isn't asked about either *(seen: `code --add`)*.
- Should VS Code quit in the moment between the check and the launch, the call is a start, and the options hold for
  that VS Code's own window and every window opened from inside it until it quits.
- A VS Code out of `code`'s reach: `code` starts a second one on the same data, as before 1.1.12. The installer
  can't tell that from a lock a crash left, where all goes well, so it says nothing.
- A rerun beside a running VS Code: the profile is there, so the installer opens no window, and the setup's own, with
  no option, opens in Restricted Mode unless VS Code has started since the folder was trusted. Agentic Works then says
  that it is off, with a button to trust the folder (note 101).
- A window without the note is as empty as before until Agentic Works is in: one opened with no `--folder`, or on a
  folder VS Code trusts already and the setup doesn't vouch for.
- With `--trust-folder`, and the folder already open in a window that trusts it: VS Code opens no other window on it. It
  sends the note to that one, and asks about it there. The Profile step fails then, as before the note, and says to quit
  VS Code and run it again *(seen)*.
- A run that is killed outright, or a Mac that loses its power, leaves the note saying that Acme Works is still being
  installed, until the next run or until Agentic Works starts in that window.
- With `--skip settings` there is no second write of `settings.json`, so settings that went in late show only after
  a reload.
- The Icons step is still skipped while VS Code runs, and says so on each run. A company's icons then come from Agentic
  Works, once VS Code has quit (note 822). Claude Code's and Codex's icons and the title bar's other buttons stay until
  a run with VS Code closed (step 6).
- The user's snippets aren't copied where VS Code made the profile's snippets folder first.
- The profile's first window isn't maximized when VS Code is open: during the run, or by the time the setup's `code`
  comes. Nor when the last window was on a screen that is gone and two or more are left: VS Code drops that state
  *(code)*.
- Not tried: the snap's VS Code (it is given a runtime folder of its own, so the helper should find no socket and the
  window open with neither option); a portable VS Code (other data than the installer writes to); macOS (the socket's
  place and the `open -a` start are from the code).

## Settled while planning (2026-11-23)

- Files: `installer/agentic-works-install.sh` (bash 3.2-safe) and `installer/agentic-works-install-helper` (Python, stdlib only: the
  settings merge and `state.vscdb`), carved from the company installer's generic half; tests in `installer/test/` with
  Python's `unittest` (no extra dependency) and the company installer's stub-on-PATH harness.
- Step names for `--skip`: `vscode path launcher profile standalone extension companions claude git skillpacks github
  homebrew settings icons open`.
- Release URL `https://github.com/agenticworks-cloud/agentic-works/releases/download/v<version>/agentic-works-<version>.vsix`; the script
  carries `@AGENTIC_WORKS_VERSION@` / `@AGENTIC_WORKS_SHA256@`, stamped by `make release`; an unstamped script refuses the Agentic Works step.
- `make release` writes `dist/agentic-works-<version>.vsix` and `dist/agentic-works-install.sh` (the helper inlined as a
  here-document written to a temp file at start); `make release-test` runs the release tests on it, failing rather
  than skipping without `dist/`. `make release-publish` creates the GitHub release with `gh`, tagged at HEAD
  (`--target`), since 1.1.38 in the private repo, from where Publish copies it to the public one (note 910);
  `release-publish-check` refuses unless the tree is clean, HEAD is in origin's main (main takes
  changes only through PRs, so the branch pushed for one isn't enough) and a commit on the public repo's main has
  HEAD's files (note 910), and the publish refuses a stale `dist/` (version, checksum or `.vsix` not matching, a file
  in the `.vsix` that HEAD hasn't, or an installer HEAD's files don't make), and a `.vsix` that VirusTotal flags or has
  no answer on, unless `SCAN=skip` (note 921) — Sean's action, never run by the build or the tests.
- Agentic Works Audio (note 260): while its version `<V>` has no tag `agentic-works-audio-v<V>`, `make release` also
  builds `dist/agentic-works-audio-<V>.vsix` and checks that it holds the recorder's libraries and the engine, and
  `make release-publish` publishes it before the GitHub release; with the tag there and its files changed since, the
  release stops until its version is raised in `parts/agents/audio/package.json`; with nothing changed, nothing of it is
  built or published.
- On macOS, only `/usr/bin/python3` needs Command Line Tools (see *How it is built*, *Which Python*).
- Package signing keys are fetched from the vendors' URLs and not pinned by fingerprint, as the vendors' own
  instructions do (fingerprints rotate).
- Fedora uses Microsoft's yum repository with `dnf`. As root (containers), `code` calls get `--user-data-dir` and
  VS Code is not opened, as in the company installer.
- The icon layout also hides every activity-bar container of an installed `openai.chatgpt` (its Codex views).

Built: branch feat/installer; the plan's last commit: da560f2.

## Left to the builder (settled)

- The generic half was copied out of the company installer and trimmed; nothing is shared between the two repos.
- The release step: `make release`, `installer/build-release.sh`, the assets `agentic-works-install.sh` and
  `agentic-works-<version>.vsix`.
- The repository setup commands are the company installer's, except gh on RHEL (no `--repo gh-cli`) and gh on Fedora
  (Fedora's own package).

## Verification

**Containers** (`make release`, `dist/` served locally, `AGENTIC_WORKS_INSTALL_VSIX_URL` pointed at it; each image ran
`bash agentic-works-install.sh --yes --no-open` twice, as root, with no terminal):

| Image | Run 1 | Run 2 |
|---|---|---|
| ubuntu:22.04 | 7 ✓ 1 – 0 ✗, exit 0 | `✓ (already)` but GitHub, exit 0 |
| ubuntu:24.04 | 7 ✓ 1 – 0 ✗, exit 0 | `✓ (already)` but GitHub, exit 0 |
| rockylinux:8 | 7 ✓ 1 – 0 ✗, exit 0 | `✓ (already)` but GitHub, exit 0 |
| rockylinux:9 | 7 ✓ 1 – 0 ✗, exit 0 | `✓ (already)` but GitHub, exit 0 |
| fedora:latest (45) | 7 ✓ 1 – 0 ✗, exit 0 | `✓ (already)` but GitHub, exit 0 |

The one `–` is `GitHub: run \`gh auth login\``, expected with no terminal (since 0.4.3 GitHub is ✓
instead, with a line saying to sign in from the walkthrough). Afterwards every profile held
agenticworks.agentic-works, anthropic.claude-code, openai.chatgpt and seanahn.perch-audio, settings.json the four keys, and
state.vscdb the layout. The runs found three faults, fixed before these results: gh on Rocky (`--repo gh-cli`),
OpenSSL 3 on Fedora 45, and Rocky 8's Python 3.6. The helper's tests also run in `python:3.6-slim`.

**Left for a real Mac run** (Sean's):

- A Mac with no VS Code: one run gives the look described, the icons trimmed, Agentic Works' PRs tab on first start.
  *(Run on 2026-11-28 with 1.1.13 and 1.1.14, through a company's setup: VS Code went in and one window opened with Get
  started. The look and the icons aren't in that record: note 101, A Cursor `code` command is never taken for VS Code.)*
- A Mac with a used VS Code: its settings and layout are unchanged; only missing keys added.
- A Mac with the standalone five: the question, both answers.

A `.vsix` that does not match its checksum is refused in the tests (`test_checksum_mismatch_refuses`); a release
copy with one byte changed has not been tried by hand.

## Parked

- The sudo keep-alive loop survives a SIGKILL of the installer and keeps sudo's timestamp fresh every 50 s until
  logout; every catchable exit kills it. Fix: `kill -0 $$` in the loop's condition.
- The `release-publish-check` test picks up the user's global git config (commit signing, hooks), so it can fail on
  such a machine.
- After a failed `sudo -v` on Linux, later sudo calls may prompt again.
- `--skip extension` with Agentic Works installed drops "Agentic Works works" from a companion's failure line.
- Smaller: a relative `AGENTIC_WORKS_VSCODE_USER_DIR` gave a traceback (since 1.1.9 the helper says why and exits 1);
  `ID_LIKE` also accepts Amazon Linux, Oracle Linux and old Mint; two `apt-get update`s; Flatpak VS Code on Fedora gets
  openssl3-libs it does not need; `dist/release-notes.md` is left in `dist/`.
