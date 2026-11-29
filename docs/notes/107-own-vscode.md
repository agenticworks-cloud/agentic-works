# 107 — A VS Code of its own

The installer from Agentic Works' website sets Agentic Works up in a VS Code of its own: the same VS Code program, with
its own settings folder and its own extensions folder. The user's own VS Code (its windows, `code` command, extensions,
settings and profiles) is not touched. **Built on Linux** (branch `feat/own-vscode-linux`, after 1.1.18); macOS is not
built: there the installer is as in 1.1.18. The installer's note is 102 (*Linux: a VS Code of its own*).

## Asked

*(Sean, 2026-11-29)*

- After a company's installer refused to run because the user's own VS Code had standalone Perch: "so extensions
  install in ~/.vscode/extensions? for works, can we use a different directory than ~/.vscode? so that works does not
  interfere with vscode?"
- Of a separate folder versus a narrower check in a shared one: "option 2, i don't want ppl to lose vscode"; "with
  option 2, ppl can run code and works at the same time with different extensions, right?"
- How one gets in: "works command and icon" (a company's command, as `works` is for one company, and an icon).
- What it takes from the user's VS Code on its first start: "nothing at all".
- The profiles made before (a company's installer put Agentic Works into a VS Code profile in the user's own VS Code):
  "when they run works, nothing. but, let's delete the profile now". The two known ones were deleted that day.
- Who gets it: "any company"; and with no company: "if installing through agnetic works's website's installer, a
  separate vscode".

## What it is for

Until now (1.1.18) the installer put Agentic Works into the user's own VS Code: into their default profile, or with
`--profile NAME` into a profile of that name, its settings, keybindings and snippets copied from theirs. Profiles share
one extensions folder and one running VS Code, and the installer reaches into the user's setup: it uninstalls the
standalone Perch, chirp, jay, kestrel and Gannet, and a company's installer refuses to run beside them. On 2026-11-29
a profile setup also put the user's other windows, reopened by a VS Code that the installer started, into the company's
profile, and a VS Code updated on disk but still running made a second VS Code start on the same data.

A VS Code of its own ends all of that: the user keeps their VS Code exactly as it was and can use it at the same time
as Agentic Works, each with its own extensions.

## Goals, and what it is not

- **Goal:** the website's installer, with or without a company, sets Agentic Works up in a VS Code of its own and
  opens it. Its settings and extensions live in folders of its own; it starts with nothing from the user's VS Code.
- **Goal:** the user's own VS Code and Agentic Works' run at the same time, each with its own windows and extensions.
- **Goal:** two ways in: a command and an icon. A company's command (e.g. Acme's `acme-works`) is the company's own;
  the icon is the installer's, named and drawn as the company file says.
- **Goal:** any company gets it the same way, through the installer.
- **Anti-goal:** anything that changes the user's own VS Code: its extensions (no uninstalls), settings, profiles,
  keybindings, recent folders or windows. A run that would, fails instead.
- **Anti-goal:** a second copy of the VS Code program. One VS Code installed; only the data is apart. *(Sean,
  2026-11-29, on a copy with its own Dock icon, which would need re-signing on a managed Mac: the plain second icon,
  "do that")* On a Mac the running instance may show as a second, ordinary VS Code tile in the Dock; the icon one
  clicks is still the installer's own, and the window titles carry the name.
- **Not:** moving an older profile setup over. A rerun leaves an old profile where it is; the user deletes it
  (Profiles: Delete Profile…) if they want.
- **Not:** the Marketplace. Installing Agentic Works from the Marketplace into one's own VS Code stays possible and is
  not this note's.

## How it works

```
 user          launcher (command/icon)      VS Code program            Agentic Works' data      user's own VS Code
   |                  |                           |                    (settings, extensions)       (untouched)
   |-- icon / cmd --->|                           |                            |                        |
   |                  |-- code --user-data-dir D --extensions-dir E [folder] ->|                        |
   |                  |                           |-- reads/writes ----------->|                        |
   |                  |                           | [instance for D running]   |                        |
   |                  |                           |-- opens the window there   |                        |
   |                  |                           | [none running]             |                        |
   |                  |                           |-- starts a new instance on D, E                     |
   |<-- a window of Agentic Works' VS Code -------|                            |                        |
   |-- `code x` in its terminal ----------------->|  (its own: <root>/bin/code, first on its terminals' PATH)
   |-- `code x` in any other terminal --------------------------------------------------------------------->|
```

- **Data.** Three folders per name, each given to `code`: a settings folder (`--user-data-dir`: settings,
  keybindings, state), an extensions folder (`--extensions-dir`) and a shared-data folder (`--shared-data-dir`). The
  third is VS Code 1.148's, kept in `~/.vscode-shared` for every VS Code of the user: it holds the recently opened
  list and workspace trust, so without its own folder the two would share them. VS Code's `~/.vscode/argv.json`
  (start-up options) is the user's and is only read, never written. One VS Code program, from the installer's VS
  Code step as today.
- **The name.** "Agentic Works" without a company; a company's installer gives its own. The name
  is in the folders' path, the icon's label and the window titles' setting, so two names never share data.
- **The launcher.** One small script the installer writes, which runs `code` with the two folders and passes its
  arguments on (a folder, a file, `-r`). The icon runs it; a company's command runs it last.
- **The icon.** Linux: a desktop entry in the app launcher. macOS: an app in ~/Applications, put in the Dock once
  (what one company's installer does today for itself, moved into this one). Named and drawn from the company file
  (its name and icon), else Agentic Works' own.
- **First start.** Nothing from the user's VS Code. The installer puts Agentic Works, its companions, its settings and
  its activity-bar icons into the new folders, as its steps do today for a VS Code never started; then opens the window
  with Get started.
- **Steps that go.** `--profile` and the profile step; the standalone step (uninstalling the user's Perch, chirp, jay,
  kestrel and Gannet): with its own extensions folder none of them is in the way.
- **A company's installer.** Runs the website's installer with its name, then its own steps (sign-ins, helpers) into
  the same folders, and opens through the launcher. Its check that refuses a laptop set up before looks only at what
  would clash in its own folders, never at the user's VS Code.
- **Reruns.** Each step checks first, as today. A rerun opens where the user left off (`-r` through the launcher); a
  first run opens the company's folder with Get started, as a company sets.

```
 company cmd         website installer              VS Code (Agentic Works' data)
   |                        |                                 |
   |-- install --name N --->|                                 |
   |                        |-- VS Code program (if missing)  |
   |                        |-- extensions, settings, icons into D, E ---------->|
   |                        |-- launcher + icon for N         |
   |                        | [a step fails]                  |
   |<-- checklist, exit 1; user's own VS Code unchanged       |
   |<-- checklist ----------|                                 |
   |-- company steps into D, E (sign-ins, helpers) ---------->|
   |-- launcher [first run: folder, Get started | later: -r] ->|-- window
```

Failure paths: a failed step leaves the user's own VS Code unchanged and is filled in by a rerun; a launcher whose
`code` is gone finds VS Code again or says it isn't installed; an Agentic Works instance already running on the same
folders gets the new window (VS Code's own single-instance lock per settings folder).

## The builder's calls

Settled while writing this note (Claude's calls, for Sean to check):

- **Checks first.** The "to check" list below is the first piece of work, a throwaway run on Linux and on the test
  Mac, before anything is built. A check that fails comes back to Sean before the design goes on.
- **One way to call VS Code.** Every `code` call in the installer and in a company's steps goes through one function
  that adds the two folders; a test fails on any call without them. That is what keeps the user's VS Code untouched,
  rather than a rule to remember. The VS Code step itself only installs the program, as today, and changes no data.
- **`code` by path.** The launcher runs the `code` the installer found (an absolute path, written into it), and finds
  it again if that one is gone; it says so plainly when there is no VS Code at all.
- **What a company gets.** The installer takes `--name NAME` and `--icon FILE` (a PNG; the installer makes the Mac's
  icns from it). It doesn't read the company file itself; the extension still does. The launcher answers
  `--print-folders` with the two folders, so a company's steps write into the same ones.
- **A failed step.** As today: the checklist says which, the run goes on, the exit status is 1, and a company's steps
  still run after it. A rerun fills in what is missing, including half-filled folders.
- **Standalone extensions in the user's VS Code** are fine beside it: they are not in Agentic Works' extensions
  folder. A company's refusal looks only at Agentic Works' own folders (and its own older shell lines, if it has any).
- **Linux first** *(Sean, 2026-11-29: "forget about mac for now, let's build it to run enough on ubuntu")*. On
  Linux the installer always sets up a VS Code of its own; on macOS it stays as 1.1.18 until the Mac check.
- **Folders on Linux:** `${XDG_DATA_HOME:-~/.local/share}/agentic-works/<slug>/` with `data`, `extensions` and
  `shared`. The slug is the name in lowercase, each run of other characters a dash ("Acme Works" → `acme-works`).
  The name follows the old profile-name rule (letters, digits, spaces, dots, dashes, underscores; up to 40), with a
  letter or digit in it (final review: `--name _` had no folder name).
- **The launcher on Linux** is `~/.local/bin/<slug>` (`agentic-works` with no name), with `~/.local/bin` put on the
  PATH as the Claude step already does. If the `code` written into it is gone, it takes the first `code` on the PATH
  that isn't Cursor's, else says VS Code isn't installed. `--print-folders` prints `data=`, `extensions=` and
  `shared=` lines.
- **The icon on Linux** is a desktop entry, `~/.local/share/applications/<slug>.desktop`. Its picture is `--icon`'s
  PNG, else Agentic Works' own from its installed extension, else VS Code's (`vscode`). Its windows still group under
  VS Code's class (accepted).
- **On Linux the profile and standalone steps aren't shown.** `--skip profile` and `--skip standalone` are still
  accepted and do nothing. `--profile` exits 2 and says to update the command that ran it. `--folder` and
  `--trust-folder` work without it.
- **The reload hint and VS Code being open** are about Agentic Works' own instance only (its `code.lock`), never any
  `code` process.
- **Opening:** the website installer opens through the launcher after a first install only, on `--folder` if given;
  a rerun opens nothing (a company's command opens `-r` itself). As root it prints the launcher command with
  `--no-sandbox`.
- **`code` in its terminals** *(the check failed; Sean, 2026-11-29: "add it")*. A terminal of a local VS Code window
  gets no `VSCODE_IPC_HOOK_CLI`, so a `code` typed there finds the user's VS Code. So the launcher step also writes
  `<root>/bin/code`, a two-line script that runs the launcher, and the settings step puts that folder first on the
  PATH of Agentic Works' own terminals: `"terminal.integrated.env.linux": {"PATH": "<root>/bin:${env:PATH}"}`, in its
  own settings only, added when absent like the other keys. The installer hands the folder to the helper in the
  environment (`AGENTIC_WORKS_TERMINAL_BIN`). Neither the installer (a rerun from that terminal) nor the launcher,
  looking for VS Code again, takes any name's `…/agentic-works/*/bin/code` for VS Code (the final review found the
  loop it made). Not
  covered: a shell start-up file that puts another folder with a `code` in it before that one.
- **A command that is already there.** The launcher step writes `~/.local/bin/<slug>` only when it is missing or
  written by the installer; anything else (`--name Claude` meeting Claude Code's command) is `✗ Launcher: … is
  another command; run the installer with another --name`. So a company whose own command is called like the slug
  (`acme-works` for "Acme Works") puts its command elsewhere or names it otherwise (final review).
- **Not built:** an uninstall. Removing the two folders, the launcher and the icon is enough; the note says how when
  it is built.

## Left to the builder

- The folders' places on each platform, and whether the name in a path is the name or a slug of it.
- The `--name` option's spelling and what the launcher is called; how an old company installer's `--profile` is
  answered (an error that says to update, most likely).
- **Checked on Linux** (2026-11-29, VS Code 1.148, a throwaway home on a virtual display): with a "user" VS Code
  open, `code` with the three folders started a second instance beside it, and a later call with the same folders
  opened its window in that second instance, not in a third or in the user's. Both instances' windows have the same
  window class (`com.microsoft.vscode`); `--class` is ignored, so on Linux their windows group under VS Code's icon,
  as on a Mac's Dock (accepted). `code` in a terminal of the second instance opened in the user's VS Code (a task
  run in its terminal, the same environment); with `<root>/bin/code` first on its terminals' PATH (above) it opens in
  its own (rechecked the same way).
- **To check in a real VS Code before relying on it**, on macOS (on Linux all done):
  - a `code` with another `--user-data-dir` starts a second instance beside a running one, and later calls with the
    same folders reach that instance, not the user's;
  - `code` typed in an Agentic Works terminal goes to Agentic Works' instance;
  - on macOS the second instance's Dock tile (a plain second VS Code tile is accepted); on Linux, whether its
    windows group under the desktop entry's icon (the window class);
  - what a VS Code update does with both running (macOS replaces the app and restarts one);
  - sign-ins: gh is shared (good); what of VS Code's own secret storage and Settings Sync (off is fine).
- What moves out of a company's own installer: its Dock app and its window logic move to the installer's
  launcher and icon.

## Still open

- macOS: the checks above, then the same build there (an app in ~/Applications as the icon, the icns from
  `--icon`).
- A company's side: its command using `--name` and the launcher, and dropping `--profile`.

## Built

Linux: PR #PR, last commit with the plan 2c1e1d7 (`docs/superpowers/plans/2026-11-29-own-vscode-linux.md`).
How to run the installer: [README](../../README.md); its steps: note 102.
