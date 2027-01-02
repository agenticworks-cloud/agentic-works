# 811 — A VS Code of its own

The installer from Agentic Works' website sets Agentic Works up in a VS Code of its own: the same VS Code program, with
its own settings folder and its own extensions folder. The user's own VS Code (its windows, `code` command, extensions,
settings and profiles) is not touched. **Built on Linux** (1.1.19); macOS is not
built: there the installer still uses the user's own VS Code, as in 1.1.18. The installer's note is 810 (*Linux: a VS
Code of its own*).

**The dock** (Linux, built 2026-11-29, 1.1.22): its windows show under its own icon in the dock, apart from VS Code's,
with no copy of the program: *The dock*, after *Built*.

**Out of memory** (Linux, built 2026-12-31): when Linux stops one program of a tab, VS Code and the other tabs stay
open: *When the memory runs out*, after *The dock*.

**Follow-up, designed and parked:** a copy of the VS Code program on Linux, so that its title bar and empty editor
could show its own picture (AW, or a company's logo) instead of VS Code's logo. A copy breaks the agent tabs' own
sandboxes on Ubuntu, so VS Code keeps its logo: *Its own picture*, at the end.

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
  the icon is the installer's, named and drawn as the company file says (as built, by `--name` and `--icon`).
- **Goal:** any company gets it the same way, through the installer.
- **Anti-goal:** anything that changes the user's own VS Code: its extensions (no uninstalls), settings, profiles,
  keybindings, recent folders or windows. A run that would, fails instead.
- **Anti-goal:** a second copy of the VS Code program. One VS Code installed; only the data is apart. *(Sean,
  2026-11-29, on a copy with its own Dock icon, which would need re-signing on a managed Mac: the plain second icon,
  "do that")* On a Mac the running instance may show as a second, ordinary VS Code tile in the Dock; the icon one
  clicks is still the installer's own, and the window titles carry the name. *(A copy on Linux, for a picture of its
  own, was designed and parked: Its own picture, at the end.)*
- **Not:** moving an older profile setup over. A rerun leaves an old profile where it is; the user deletes it
  (Profiles: Delete Profile…) if they want.
- **Not:** the Marketplace. Installing Agentic Works from the Marketplace into one's own VS Code is not this note's. It
  stayed possible until 2026-12-11, when Sean unpublished it there ([note 910](910-repo.going-public.md#releases)).

## How it works

```
 user          launcher (command/icon)      VS Code program            Agentic Works' data      user's own VS Code
   |                  |                           |                    (settings, extensions)       (untouched)
   |-- icon / cmd --->|                           |                            |                        |
   |                  |-- [company file] its AI icon into E (ai-icon) -------->|                        |
   |                  |-- code --user-data-dir D --extensions-dir E            |                        |
   |                  |   --shared-data-dir S [folder] ----------------------->|                        |
   |                  |                           |-- reads/writes ----------->|                        |
   |                  |                           | [instance for D running]   |                        |
   |                  |                           |-- opens the window there   |                        |
   |                  |                           | [none running]             |                        |
   |                  |                           |-- starts a new instance on D, E, S                  |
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
  is in the folders' path, the icon's label and, since the dock, the windows' class, so two names never share data. (A
  setting for the window titles was planned and isn't built.)
- **The launcher.** One small script the installer writes, which runs `code` with the three folders and passes its
  arguments on (a folder, a file, `-r`). The icon runs it; a company's command runs it last. With a company file, it
  first puts the company's AI icon in, as the installer does, so a `.vsix` installed by hand shows it from its first
  window (note 101, *Its own VS Code's launcher*; Sean, 2026-12-06).
- **The icon.** Linux: a desktop entry in the app launcher. macOS: an app in ~/Applications, put in the Dock once
  (what one company's installer does today for itself, moved into this one). Named and drawn from the company file
  (its name and icon; as built, from `--name` and `--icon`, which a company's installer gives), else Agentic Works'
  own.
- **First start.** Nothing from the user's VS Code. The installer puts Agentic Works, its companions, its settings and
  its activity-bar icons into the new folders, as its steps do today for a VS Code never started; then opens the window
  with Get started.
- **Steps that go.** `--profile` and the profile step; the standalone step (uninstalling the user's Perch, chirp, jay,
  kestrel and Gannet): with its own extensions folder none of them is in the way.
- **A company's installer.** Runs the website's installer with its name, then its own steps (sign-ins, helpers) into
  the same folders, and opens through the launcher. Its check that refuses a laptop set up before looks only at what
  would clash in its own folders, never at the user's VS Code.
- **Reruns.** Each step checks first, as today. A rerun opens where the user left off (`-r` through the launcher; as
  built a company's command does that, and the installer's own rerun opens nothing: *Opening*, below); a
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
  that adds the three folders; a test fails on any call without them. That is what keeps the user's VS Code untouched,
  rather than a rule to remember. The VS Code step itself only installs the program, as today, and changes no data.
- **`code` by path.** The launcher runs the `code` the installer found (an absolute path, written into it), and finds
  it again if that one is gone; it says so plainly when there is no VS Code at all.
- **What a company gets.** The installer takes `--name NAME` and `--icon FILE` (a PNG, from which the installer makes
  the Mac's icns; on Linux since the dock an SVG too). It doesn't read the company file for them; the extension still
  does. (Its helper reads the file's `icons.ai` since 1.1.21 and its `activityBar` since 1.1.36: note 810, step 6.) The
  launcher answers `--print-folders` with the three folders, so a company's steps write into the same ones.
- **A failed step.** As today: the checklist says which, the run goes on, the exit status is 1, and a company's steps
  still run after it. A rerun fills in what is missing, including half-filled folders.
- **Standalone extensions in the user's VS Code** are fine beside it: they are not in Agentic Works' extensions
  folder. A company's refusal looks only at Agentic Works' own folders (and its own older shell lines, if it has any).
- **Linux first** *(Sean, 2026-11-29: "forget about mac for now, let's build it to run enough on ubuntu")*. On
  Linux the installer always sets up a VS Code of its own; on macOS it stays as 1.1.18 until the Mac check.
- **Folders on Linux:** `${XDG_DATA_HOME:-~/.local/share}/agentic-works/<slug>/` with `data`, `extensions` and
  `shared`. The slug is the name in lowercase, each run of other characters a dash ("Acme Works" → `acme-works`).
  The name follows the old profile-name rule (letters, digits, spaces, dots, dashes, underscores; up to 40), with a
  letter or digit in it (final review: `--name _` had no folder name). Since 1.1.47 a name whose folder Agentic Works
  keeps for itself, such as `jira`, is refused ([note 131](131-folders-under-one-name.md)).
- **The launcher on Linux** is `~/.local/bin/<slug>` (`agentic-works` with no name), with `~/.local/bin` put on the
  PATH as the Claude step already does. If the `code` written into it is gone, it takes the first `code` on the PATH
  that isn't Cursor's, else says VS Code isn't installed. `--print-folders` prints `data=`, `extensions=` and
  `shared=` lines. Since 2026-12-06 it runs the installer helper's `ai-icon` before it starts VS Code, from a copy the
  launcher step keeps in `<root>` (note 810, Launcher).
- **The icon on Linux** is a desktop entry, `~/.local/share/applications/<slug>.desktop`. Its picture is `--icon`'s
  PNG or SVG, else Agentic Works' own from its installed extension, else VS Code's (`vscode`). Its windows grouped
  under VS Code's class (accepted then); since the dock they have one of their own: *The dock*.
- **On Linux the profile and standalone steps aren't shown.** `--skip profile` and `--skip standalone` are still
  accepted and do nothing. `--profile` exits 2 and says to update the command that ran it. `--folder` and
  `--trust-folder` work without it.
- **The reload hint and VS Code being open** are about Agentic Works' own instance only (its socket; its `code.lock` for
  the Icons step), never any `code` process.
- **Opening:** the website installer opens through the launcher after a first install only, on `--folder` if given, or
  that folder's workspace file ([note 810](810-install.installer.md)); a rerun opens nothing (a company's command opens
  `-r` itself). As root it prints the launcher command with `--no-sandbox`.
- **`code` in its terminals** *(the check failed; Sean, 2026-11-29: "add it")*. A terminal of a local VS Code window
  gets no `VSCODE_IPC_HOOK_CLI`, so a `code` typed there finds the user's VS Code. So the launcher step also writes
  `<root>/bin/code`, a two-line script that runs the launcher, and the settings step puts that folder first on the
  PATH of Agentic Works' own terminals: `"terminal.integrated.env.linux": {"PATH": "<root>/bin:${env:PATH}"}` (since
  the dock with `"CHROME_DESKTOP": null` beside it), in its
  own settings only, added when absent like the other keys. The installer hands the folder to the helper in the
  environment (`AGENTIC_WORKS_TERMINAL_BIN`). Neither the installer (a rerun from that terminal) nor the launcher,
  looking for VS Code again, takes any name's `…/agentic-works/*/bin/code` for VS Code (the final review found the
  loop it made). Not
  covered: a shell start-up file that puts another folder with a `code` in it before that one.
- **A command that is already there.** The launcher step writes `~/.local/bin/<slug>` only when it is missing or
  written by the installer; anything else (`--name Claude` meeting Claude Code's command) is `✗ Launcher: … is
  another command; run the installer with another --name`. So a company whose own command is called like the slug
  (`acme-works` for "Acme Works") puts its command elsewhere or names it otherwise (final review).
- **Not built:** an uninstall. Removing `<root>`, the launcher, the icon and the folders of *When the memory runs
  out* is enough; the note says how when it is built.

## Left to the builder

- The folders' places on each platform, and whether the name in a path is the name or a slug of it. *(Settled for
  Linux, above: a slug.)*
- The `--name` option's spelling and what the launcher is called; how an old company installer's `--profile` is
  answered (an error that says to update, most likely). *(Settled for Linux, above: `~/.local/bin/<slug>`, and that
  error, exit 2.)*
- **Checked on Linux** (2026-11-29, VS Code 1.148, a throwaway home on a virtual display): with a "user" VS Code
  open, `code` with the three folders started a second instance beside it, and a later call with the same folders
  opened its window in that second instance, not in a third or in the user's. Both instances' windows have the same
  window class (`com.microsoft.vscode`); `--class` is ignored, so on Linux their windows group under VS Code's icon,
  as on a Mac's Dock (accepted then; *The dock* gives them a class of their own). `code` in a terminal of the second
  instance opened in the user's VS Code (a task run in its terminal, the same environment); with `<root>/bin/code`
  first on its terminals' PATH (above) it opens in its own (rechecked the same way).
- **To check in a real VS Code before relying on it**, on macOS (on Linux all done):
  - a `code` with another `--user-data-dir` starts a second instance beside a running one, and later calls with the
    same folders reach that instance, not the user's;
  - `code` typed in an Agentic Works terminal goes to Agentic Works' instance;
  - on macOS the second instance's Dock tile (a plain second VS Code tile is accepted); on Linux they didn't group
    under the desktop entry's icon until *The dock*;
  - what a VS Code update does with both running (macOS replaces the app and restarts one);
  - sign-ins: gh is shared (good); what of VS Code's own secret storage and Settings Sync (off is fine).
- What moves out of a company's own installer: its Dock app and its window logic move to the installer's
  launcher and icon.

## Still open

- macOS: the checks above, then the same build there (an app in ~/Applications as the icon, the icns from
  `--icon`).
- A company's side: its command using `--name` and the launcher, and dropping `--profile`.

## Built

Linux: PR #3, last commit with the plan 2c1e1d7 (`docs/superpowers/plans/2026-11-29-own-vscode-linux.md`).
How to run the installer: [README](../../README.md); its steps: note 810.

## The dock (Linux)

*Asked and built 2026-11-29 (branch `feat/dock-icon`; included in 1.1.22).*

### Asked

*(Sean, 2026-11-29)*

- Of a screenshot of Ubuntu's dock, a company's VS Code of its own open and one VS Code icon in the dock: "is it
  possible to show AW icon on the dock, on linux?", "or [the company's] icon if it's [the company's]".
- "so, we will have vscode and [the company's] icons seperately on dock?" Shown that on his screen (a desktop entry
  of its own, a VS Code started with the name below): "yes" to building it, the company's mark its icon in the dock
  and in the app grid.

### What it is for

GNOME's dock shows a window under the desktop entry whose `StartupWMClass` is the window's class (X11's `WM_CLASS`).
Every VS Code window had VS Code's class, `com.microsoft.VSCode`, so Agentic Works' windows showed under VS Code's
icon: one dock item for both VS Codes, and its own icon never showed while it ran.

### How it works

```
 user       launcher                   VS Code (its instance)             GNOME's dock              its entry
   |            |                                 |                             |                       |
   |-- icon --->|                                 |                             |                       |
   |            |-- SNAP_INSTANCE_NAME=<slug> --->|                             |                       |
   |            |                                 |-- a window: <slug>_code --->|                       |
   |            |                                 |                             |-- StartupWMClass? --->|
   |            |                                 |                             |<-- <slug>_code -------|
   |<-- a dock item of its own: its name and icon, beside VS Code's ------------|                       |
   |            |                                 |-- the extension host drops both names; then the parts start
   |            |                                 |-- its terminals: "CHROME_DESKTOP": null (VS Code drops SNAP_*)
```

- **The class.** VS Code 1.148 names its windows' class `<SNAP_INSTANCE_NAME>_<applicationName>` when
  `SNAP_INSTANCE_NAME` is set, as a snap's VS Code is (to match the snap's entry, `code_code.desktop`); else
  `linuxDesktopName`, `com.microsoft.VSCode`. VS Code's `applicationName` is `code` (the launcher runs only `code`,
  never `code-insiders`). It does so through Electron's desktop name, which Electron keeps in `CHROME_DESKTOP` in
  VS Code's main process: `<slug>_code.desktop`.
- **The launcher** exports `SNAP_INSTANCE_NAME=<slug>`, in place of any value, before it runs VS Code, and the desktop
  entry says `StartupWMClass=<slug>_code`. "Acme Works": `acme-works_code`.
- **Only an instance's start counts.** A launcher call that a running instance answers changes nothing, and Reload
  Window keeps the class. The installer's first open goes through the launcher. A company's command that starts
  VS Code itself, not through the launcher, sets the variable itself. An installer that replaces a launcher from
  before the dock (1.1.19 to 1.1.21) while its VS Code runs says `Quit <name> and start it again, to use Agentic
  Works <version> with its windows under its own icon in the dock.` in place of the reload line.
- **Nothing else gets them.** What VS Code starts inherits both. A VS Code started with `SNAP_INSTANCE_NAME` (the
  user's own, say, started from Agentic Works' terminal) would take the class. Electron takes its windows' class from
  `CHROME_DESKTOP`, so an Electron program that doesn't set a desktop name of its own (a VS Code or Cursor with no
  entry in `/usr/share/applications`, say) would too (from Electron's code; not checked with such a program). Either
  way its windows would show under Agentic Works' icon. So:
  - **its terminals:** VS Code takes `SNAP*` out of a terminal's environment itself, and the settings step's
    `terminal.integrated.env.linux` has `"CHROME_DESKTOP": null` beside the PATH (VS Code takes a variable set to
    null out). The value 1.1.19 to 1.1.21's installer wrote, PATH alone and exactly, is replaced; any other is the
    user's;
  - **the extension host:** Agentic Works takes out `SNAP_INSTANCE_NAME`, and the `CHROME_DESKTOP` made of it, first
    when it starts (`src/windowClass.js`), before it starts any part, so the agents, the helpers and git don't get
    them. One with `SNAP` beside it is a snap's, and stays; a `CHROME_DESKTOP` of another name stays.
- **Its icon** is the desktop entry's: `--icon` takes an SVG as well as a PNG (a company's mark, drawn as it wants
  its icon), copied in as `<root>/icon.svg`. The picture of the other kind is removed once the entry no longer shows
  it, so a failed step leaves the entry's picture in place.

### Checked

*(2026-11-29, Ubuntu 24.04, VS Code 1.148 from Microsoft's deb)*

- **The class follows the variable.** On a virtual display, a VS Code on folders of its own: no variable,
  `com.microsoft.vscode`, `com.microsoft.VSCode`; `SNAP_INSTANCE_NAME=<name>`, `<name>_code` for both.
- **The dock follows the class.** On Sean's screen (GNOME on X11), such a VS Code and a desktop entry with that
  `StartupWMClass`: a dock item of its own, with the entry's name and icon, beside VS Code's.
- **Who gets them.** On a virtual display, a VS Code started with `SNAP_INSTANCE_NAME=probe-works`: its extension
  host (a probe extension) had both it and `CHROME_DESKTOP=probe-works_code.desktop`; its terminal (a task) had
  `CHROME_DESKTOP` but no `SNAP_INSTANCE_NAME`; with `"CHROME_DESKTOP": null` in the terminal setting, neither.
- **Who reads `SNAP_INSTANCE_NAME`.** GLib and GIO, GTK 3 and 4, GDK, xdg-utils and Chrome don't. Firefox does, only
  when it names Firefox (Mozilla bug 1791442); Ubuntu's Firefox is a snap, and snapd sets its own.
- **Chrome and `CHROME_DESKTOP`.** Chrome started with `CHROME_DESKTOP=probe-works_code.desktop` kept its own class,
  `google-chrome`.

### Not covered

- **What VS Code's own main process starts** besides its terminals and the extension host, such as the browser a link
  opens (`xdg-open`), still gets both (harmless for the browser: Chrome and Firefox above).
- **Another extension** that starts a program before Agentic Works starts (once VS Code's start-up is done) gives it
  both; after that, the extension host's environment no longer has them.
- **VS Code as a snap** (`/snap/bin/code`): snapd sets the variable, so its windows still go under the snap's icon.
- **Wayland:** unchecked. GNOME matches a Wayland window's app ID against `StartupWMClass` the same way.
- **An instance started before this**, by 1.1.19 to 1.1.21's launcher: VS Code's class until it is quit and started
  again. The installer run that replaces the launcher says so once; a later run doesn't know which launcher started
  the instance that runs, and says nothing more.

### The builder's calls

*(Claude's, for Sean to check)*

- **`SNAP_INSTANCE_NAME`**, a snap's variable, is the one way VS Code gives that needs no root and no copy: `--class`
  is ignored, and `linuxDesktopName` counts only with its entry in `/usr/share/applications` (*Its own picture*,
  Checked). Being a snap's, it is taken back out of what Agentic Works starts.
- **`code` written in,** not read from the program's `product.json`: the launcher only runs a `code`, VS Code's.
- **An SVG the company draws:** the installer copies it as it is; drawing a one-color logo on the tile (*Its own
  picture*) isn't built.
- **The desktop entry keeps its name,** `<slug>.desktop`, and claims the class with `StartupWMClass`, rather than
  being renamed `<slug>_code.desktop` after the class (the final review's thought): a new name would drop the
  user's pin of it in the dock, and GNOME matches by `StartupWMClass`.
- **The terminal setting stays, for `CHROME_DESKTOP`.** VS Code takes `SNAP*` out of its terminals itself; the final
  review found `CHROME_DESKTOP` gets through, which the checks above bore out.
- **The quit line** is said only once the new launcher is written and only while its VS Code runs; it takes the
  reload line's place, as a quit and start does what a reload would.

## When the memory runs out (Linux)

*Built 2026-12-31 (branch `memory-rule`).*
Merged locally into main in `58bd1726` and
included in 1.1.63.

### Asked

*(Sean, 2026-12-31)* His VS Code of its own closed by itself, with every tab: "it seems work has crashed. maybe oom?" It
was. Offered a setting that leaves the rest open, tried on his computer first: "do as you suggest". Offered the same in
the installer, for everybody on Linux: "yes".

### What it is for

A test in one tab started programs that grew until the computer had no memory left. Linux stopped one of them, as it
should. systemd then closed the whole group that program was in: VS Code, with every tab and what each was doing. That
is its default for an app (`OOMPolicy=stop`), and nothing on the screen says why the window went.

### How it works

```
 a tab's command       Linux                 systemd (the user's)            VS Code and the other tabs
   |-- grows ---------->|                       |                                  |
   |<-- stopped --------| [no memory left]      |                                  |
   |                    |-- one was stopped --->|                                  |
   |                    |                       | [OOMPolicy=stop, its default]    |
   |                    |                       |-- closes the whole group ------->| all gone
   |                    |                       | [OOMPolicy=continue, this rule]  |
   |                    |                       |-- notes it in the journal        | still open
```

- **The groups.** An own VS Code is two of systemd's groups. Electron makes one for its main program, which has the
  tabs and their commands. The other is the one that the desktop started the icon in, which keeps the windows' pages.
- **The rule** is a small file, `50-out-of-memory.conf`, in a folder named after each group's name up to the number that
  changes with each start. systemd reads it for every such group. A dash in the slug is `\x2d` there. For "Acme Works"
  (a slug with no dash has one folder fewer: the first two are the same):

  | Folder | The group |
  | --- | --- |
  | `app-acme\x2dworks_code-.scope.d` | VS Code, its tabs and their commands |
  | `app-acme-works_code-.scope.d` | the same, from an Electron before September 2026, which left the dash as it was |
  | `app-gnome-acme\x2dworks-.scope.d` | the windows' pages, started from the icon in GNOME |
  | `app-acme\x2dworks@.service.d` | the same in KDE Plasma |

- **Where:** `${XDG_DATA_HOME:-~/.local/share}/systemd/user/`, systemd's place for what a program installed in the home
  folder brings. A file of the same name in the same folder in `~/.config/systemd/user/` is the user's, and wins. A
  link in the file's place (one to `/dev/null` switches it off) is the user's too, and stays.
- **When:** in the launcher step, each file only when it differs, then `systemctl --user daemon-reload` once. It counts
  at once, also for a VS Code that is open.

### Checked

*(2026-12-31, Ubuntu 24.04, systemd 255, VS Code 1.148)*

- **A real VS Code**, set up by this installer under a made-up name on a virtual display, its group limited to 3 GB,
  with an extension that starts a program that grows. Without the rule VS Code closed, both times; with it, it stayed
  open and only that program was stopped, all three times.
- **The four names:** systemd took the rule for a group of each, at once for groups already running; another app's group
  kept its default. GNOME's and VS Code's names are those seen on Sean's computer, KDE's is from its source (KIO).

### Not covered

- **systemd-oomd**, which Ubuntu and Fedora run beside the kernel: when memory stays short for a while it stops a whole
  group itself, and this rule doesn't change that. Since 2026-12-31 each tab's agent has a group of its own
  ([note 211](211-agents.architecture.md#a-group-for-each-tab-linux)), so that a tab which fills the memory goes alone.
- **The reload switches systemd-oomd's watch off** on Ubuntu 24.04, until the next login or `systemctl daemon-reload` of
  the system. Any `systemctl --user daemon-reload` does, whoever runs it: the user's systemd then reports its root
  group, which has the same path as the one Ubuntu has watched, as not to be watched. *(systemd 255: its source, and
  seen in a container)* The step reloads only when it has written a rule, so at the first install, not at each update.
- **VS Code started from a terminal:** its windows' pages stay in the terminal's group, which has the default. Its tabs
  and their commands are covered. Not tried.
- **Another desktop**, or a KDE that starts its apps in a group named another way: the windows' pages stay in a group
  with the default.
- **`XDG_DATA_HOME` set in the shell's own files only:** the rule goes where that says, and systemd, which doesn't know
  of it, looks in `~/.local/share`.
- **systemd 252 without the setting** (Debian 12, say) closes the group all the same; systemd has it since 253, and Red
  Hat put it into its 252. Older ones (Ubuntu 22.04) close nothing. *(from systemd's source; not tried)*
- **The user's own VS Code** is not touched, here either. Only with the name "Code", whose launcher and icon would
  already take its place, would its groups have the rule too.

### The builder's calls

*(Claude's, for Sean to check)*

- **It never fails the step.** The launcher works without the rule, so a file that can't be written is a line under the
  step (the others are written, and count), and a reload that fails (no user session) is only in the log:
  systemd reads the files at the next sign-in.
- **No check of systemd's version:** one that doesn't know the setting ignores it, and the file is there after an
  upgrade.
- **It can go one day.** Chromium's main program asks for such a group by itself since November 2026, and takes the
  windows' pages into it. VS Code 1.151 has a Chromium from before that.

## Its own picture: a copy of the program (Linux)

*Designed 2026-11-29 and parked the same day: nothing of it is built, and VS Code keeps its logo (Why it is parked,
below). The rest is the design as it stood, kept so that it can be picked up again without redoing its checks.*

### Asked

*(Sean, 2026-11-29)*

- Of a company's VS Code of its own, with VS Code's logo at the top left of its title bar: "is it possible to show
  [the company's] icon instead of the vscode icon at the top left corner?" Of three ways (change that file in the
  system VS Code; a copy of VS Code of its own; the native title bar, which shows no icon at all): "option 2".
- "even for agentic works install for an indivisual, change the icon to AW, create a new icon" ("AE" in the message,
  then "I meant AW"). Of four drawings: "D", the monogram.
- Of a company's own: "why can't [the company's VS Code] use [its] icon, again?" Shown its logo in white on the same
  dark tile as D, with the logo faint as the watermark: "yes".
- Of how the copy works (below: made from the system VS Code, refreshed after its updates, the system VS Code when
  no copy can be made, Linux only): "looks good".
- Shown that a copy breaks the agent tabs' own sandboxes on Ubuntu, and the ways on (Why it is parked): "let's just
  document it and leave it with the original app icon".

### Why it is parked

A copy started from the app icon breaks the agent tabs' own sandboxes on Ubuntu. The design's anti-goal, a weaker
sandbox, had looked at Chromium's sandbox only.

- **Ubuntu's rule follows what VS Code starts.** Ubuntu 24.04 lets a program make user namespaces only if its AppArmor
  profile allows them (`kernel.apparmor_restrict_unprivileged_userns = 1`). VS Code's profile, `vscode`, is for
  `/usr/share/code{/bin,}/code` alone, and what VS Code starts inherits it: its extension host, its terminals, the
  agents. A copy at `<root>/vscode` starts without it, and so does everything the copy starts.
- **The agents need them.** Codex's sandbox on Linux is bubblewrap ([the agents part's
  README](../../parts/agents/README.md)), and Claude Code's optional sandbox uses it too. In a copy every Codex command
  would fail. Perch's offer to run Codex without a sandbox wouldn't appear either: it looks only for
  `No permissions to create a new namespace`, and this failure says `setting up uid map: Permission denied`. It would
  also look intermittent: a VS Code that the installer opens from a terminal inside VS Code inherits the profile and
  works; after the next start from the icon it doesn't.
- **Checked** (2026-11-29, on the same laptop as *Checked*, below): `bwrap --ro-bind / / true` works from a terminal
  in VS Code. Started through `systemd-run --user`, as an icon starts it, it stops with
  `bwrap: setting up uid map: Permission denied`. Started there through `aa-exec -p vscode`, it works. There,
  `kernel.apparmor_restrict_unprivileged_unconfined` is 0.
- **The ways on,** none taken:
  - **A copy that is root's** (Claude's pick): with the sudo it already asks for to install VS Code, the installer puts
    the copy in `/opt/agentic-works/` with an AppArmor profile like VS Code's own, and an apt hook makes it afresh, as
    root, after each VS Code update. Both sandboxes work, and nothing the user can write gets past Ubuntu's rule. It
    costs root's files in `/opt`, `/etc/apparmor.d` and `/etc/apt/apt.conf.d` (the hook is a small root script run
    after every apt install) and more work than the rest of the design; and it is for apt alone, so Fedora and RHEL
    keep VS Code's logo.
  - **The user's copy, with that profile for its path** (sudo once): simpler, but anything running as the user could
    put a program at that path and get past Ubuntu's rule.
  - **No copy where user namespaces are restricted:** no picture on a default Ubuntu 24.04.
  - **Accept it,** and teach Perch the AppArmor message so that Codex tabs offer to run without a sandbox: a weaker
    sandbox, the anti-goal.
  - **Start the copy under VS Code's profile** (`aa-exec -p vscode`): no sudo, and it works today, but it is a way
    around Ubuntu's rule, one that `kernel.apparmor_restrict_unprivileged_unconfined = 1` closes. Left out.

### What it is for

A VS Code of its own shows VS Code's logo at the top left of its title bar, and again as the watermark of an empty
editor. Both are image files inside the VS Code program (`resources/app/out/media/`); VS Code has no setting for
them, and an extension can't change them. On Linux the one program is the user's VS Code too: changing its files
changes theirs, needs root, and the next update puts them back. A copy of the program, used only by Agentic Works'
VS Code, can carry pictures of its own: AW without a company, or a company's logo.

### Goals, and what it is not

- **Goal:** on Linux, every VS Code of its own shows its own picture where VS Code draws its logo: the title bar's
  top-left icon, the empty editor's watermark, and VS Code's first-start sign-in dialog (which shows the same file).
  Without a company that is AW (D, below); with one, the company's logo.
- **Goal:** the copy follows the system VS Code. Every update the package manager installs reaches Agentic Works'
  VS Code at its next start; there is no download, check or update of its own.
- **Goal, as before:** the user's own VS Code is untouched: its program, files, windows and icon.
- **Anti-goal:** a VS Code of its own that doesn't open. When no copy can be made or used, the launcher runs the
  system VS Code as in 1.1.19 (with VS Code's logo), and its log says why.
- **Anti-goal:** a weaker sandbox. The copy runs with Chromium's sandbox, as the system VS Code does; `--no-sandbox`
  stays for root only, as today.
- **Not:** the dock and the taskbar. Its windows still group under VS Code's (accepted above). VS Code names its
  windows' class after a desktop entry only if that entry is in `/usr/share/applications`, which needs root. The
  window's own icon (`resources/linux/code.png`) isn't changed either: GNOME shows the desktop entry's. *(Since built
  without a copy, through another name VS Code reads: The dock, above.)*
- **Not:** macOS. VS Code's title bar there has no app icon, and the copy stays an anti-goal there (above); its
  empty editor keeps VS Code's watermark.
- **Not:** any file VS Code's own check covers (`product.json`'s `checksums`). Only image files change, so VS Code
  never says its installation "appears to be corrupt".
- **Accepted:** the copy is the user's to write, as its extensions folder already is; a program running as the user
  could change it, as it can already change an extension. The system VS Code stays root's.

### The pictures

- **AW: D, the monogram.** One zigzag stroke is both letters: the A's right leg is the W's first stroke, and the A has
  its crossbar. Round ends and joins. The stroke runs through today's five colors left to right (`#f6b93b`,
  `#e57373`, `#ba68c8`, `#4fc3f7`, `#81c784`), on today's dark tile (`#1f2a36`, a rounded square). As drawn for
  Sean, in a 256 square: the tile 240 wide with corners of 56; the stroke 22 wide through (36,184) (72.8,72)
  (109.6,184) (146.4,110) (183.2,184) (220,72), and the crossbar from (47.8,148) to (97.8,148).
- **AW is Agentic Works' icon everywhere** *(Claude's call)*: the extension's own `media/icon.png` (the Marketplace,
  the Extensions view) becomes D too, in place of today's hub with five dots. The parts' own listing icons stay.
- **A company's logo.** Its installer passes the logo in one color: `--icon`, an SVG or a PNG on a transparent
  ground. The installer draws it white, centered on the same dark tile, for the title bar and the app launcher; and
  alone for the watermark. Every company's VS Code then looks like a sibling of Agentic Works'. *(The look: Sean's
  "yes". Taking one color and drawing the tile: Claude's call. A company's file for the Claude tab, `icons.claude`
  in the company file, is already such a logo.)*
- **The watermark** is drawn as VS Code draws its own, one file per kind of theme (its `letterpress-*.svg`): black at
  30% on dark themes, black at 5% on light ones, `#3C3C3C` on high-contrast dark and `#d9d9d9` on high-contrast
  light. AW's watermark is D's stroke and crossbar alone; a company's, its logo alone.

### How it works

- **The copy:** `<root>/vscode/` (`<root>` is the name's folder, `…/agentic-works/<slug>/`). It copies the system
  VS Code's program folder: two up from the real path of the `code` the launcher runs, `/usr/share/code` from
  Microsoft's deb and rpm packages. In the copy:
  - `chrome-sandbox` is a link to the system's, which the package made root's and setuid. A copy the user owns can't
    be either, and without one Chromium refuses to start (*Checked*).
  - The pictures replace `resources/app/out/media/code-icon.svg` and the four `letterpress-*.svg` in that folder, and
    `vscode-icon.svg` there too (the logo of VS Code's separate sessions window, not shown while AI features are off).
  - A stamp file records what it was made from: the source folder, its version and commit (`resources/app/package.json`,
    `product.json`), and the pictures' checksum.
- **Its pictures:** `<root>/pictures/`, `icon.svg` and the four watermarks, written by the installer: AW's, or drawn
  from the company's `--icon`. The desktop entry shows `<root>/pictures/icon.svg` (in place of `<root>/icon.png`).
- **The launcher, at each start** (after `--print-folders`, which is answered first as today):
  - It finds the system VS Code as today: the `code` written in, else the first on the PATH that is neither Cursor's
    nor any name's own.
  - **The copy is current** (its stamp matches the system VS Code and the pictures): it runs the copy's own
    `<root>/vscode/bin/code` with the three folders and its arguments.
  - **The copy is out of date or missing, and no instance of this name is running** (its `code.lock`): under a lock,
    so that two starts don't copy at once, it makes the copy afresh in `<root>/vscode.new`, puts it in place of
    `<root>/vscode`, removes the old one, and runs it. A running instance never has its files changed.
  - **Out of date, with an instance running:** it runs the copy as it is, and the running instance opens the window;
    the new copy waits for a start with none running. With no copy at all yet, it runs the system VS Code.
  - **No copy can be made** (no room, a source it can't read, no sandbox it could use): it removes what it began,
    writes why to `<root>/launcher.log`, and runs the system VS Code with the three folders, as in 1.1.19.
- **The installer's launcher step** writes `<root>/pictures/`, the launcher and the desktop entry, then has the
  launcher make the copy, so the logic is in one place. The line says what happened:
  `✓ Launcher (<slug>, its icon and its copy of VS Code)`; a copy that couldn't be made is said on that line with
  why, and is not a failed step: the launcher runs the system VS Code until a copy can be made.
- **Disk:** about 1.1 GB per name (VS Code 1.148), twice that while a copy is being made.
- **A side gain:** an update of the system VS Code no longer changes files under a running Agentic Works VS Code; it
  gets the update at its next start.

```
 user            launcher                    system VS Code          copy                   Agentic Works' VS Code
 (icon, command) (~/.local/bin/<slug>)       (/usr/share/code)       (<root>/vscode)        (an instance on D, E, S)
   |                   |                            |                       |                          |
   |-- start --------->|                            |                       |                          |
   |                   |-- version, commit -------->|                       |                          |
   |                   |-- stamp ------------------------------------------>|                          |
   |                   | [current]                  |                       |                          |
   |                   |-- bin/code --user-data-dir D --extensions-dir E --shared-data-dir S [args] -->|-- window
   |                   | [out of date or missing; no instance of this name running]                    |
   |                   |-- copy the folder to <root>/vscode.new <----------|                          |
   |                   |-- link chrome-sandbox to the system's; pictures; stamp                        |
   |                   |-- vscode.new in place of vscode ----------------->|                          |
   |                   |-- bin/code ... ------------------------------------>|-- starts the instance ->|-- window
   |                   | [out of date; an instance running]                 |                          |
   |                   |-- bin/code ... (the copy as it is) ---------------->|-- the running instance opens the window
```

```
 user            launcher                    system VS Code          copy
   |                   |                            |                       |
   |-- start --------->|                            |                       |
   |                   | [no copy, and one can't be made: no room, unreadable source, no usable sandbox]
   |                   |-- remove <root>/vscode.new; why to <root>/launcher.log                         |
   |                   |-- code --user-data-dir D ... ->|-- window, with VS Code's logo (as in 1.1.19)  |
```

```
 company command      website installer                     launcher                  copy
   |                        |                                    |                        |
   |-- install --name N --icon LOGO -->|                         |                        |
   |                        |-- pictures: AW's, or LOGO on the tile, to <root>/pictures/  |
   |                        |-- launcher; desktop entry showing pictures/icon.svg         |
   |                        |-- make the copy ------------------>|-- copy, link, pictures ->|
   |                        |<-- made, or why not ---------------|                        |
   |<-- checklist: ✓ Launcher (N, its icon and its copy of VS Code), or why not           |
```

### Checked

*(2026-11-29: Ubuntu 24.04, VS Code 1.148 from Microsoft's deb, throwaway runs on a virtual display, started through
`systemd-run --user` as an app icon's start is)*

- **A plain copy doesn't start.** Started like this, a copy of the program folder in the user's home stops with "The
  SUID sandbox helper binary was found, but is not configured correctly. Rather than run without sandboxing I'm
  aborting now." Ubuntu restricts the user namespaces Chromium's sandbox needs
  (`kernel.apparmor_restrict_unprivileged_userns = 1`) and allows them by an AppArmor profile only to
  `/usr/share/code{/bin,}/code`. The copy's `chrome-sandbox` is the user's and not setuid. `CHROME_DEVEL_SANDBOX`
  is ignored.
- **With its `chrome-sandbox` a link to the system's**, the copy starts sandboxed, with no sudo: its renderer runs in
  a PID namespace of its own, with seccomp on.
- **The pictures show.** In that copy, a replaced `code-icon.svg` shows at the top left of the title bar and in the
  first-start sign-in dialog; replaced `letterpress-*.svg` show in the empty editor. No "corrupt" warning:
  `product.json`'s checksums cover none of them.
- **A logo drawn on the tile renders in both places.** A company's one-color logo, drawn on the tile as an `<image>`
  (a data URL) through a color filter, renders in VS Code's title bar (Chromium, as a CSS background, as VS Code
  uses the file) and through gdk-pixbuf, which GNOME's app launcher uses.
- **A check run from VS Code's terminal lies.** A process started from a terminal inside VS Code inherits VS Code's
  AppArmor profile, so a copy started from there runs even where an icon's start fails. Checks go through
  `systemd-run --user`.
- **Some files can't be copied.** Some of the program folder is root's alone (`resources/app/node-compile-cache/*`, a
  cache). The copy goes on without them.
- **The window class doesn't follow.** `product.json`'s `linuxDesktopName` is used only when
  `/usr/share/applications/<it>.desktop` exists; without it the class is `code`. Renaming the program or
  `package.json`'s `name` doesn't change it.

### The builder's calls

Settled while writing this (Claude's calls; Sean hadn't checked them when it was parked):

- **A copy per name**, each with its own pictures. A laptop with both Agentic Works' own and a company's has two.
- **The launcher holds the copy's logic,** and the installer has the launcher make it: one place, tested once.
- **Only images change** in the copy (`code-icon.svg`, the four `letterpress-*.svg` and `vscode-icon.svg`), plus the
  `chrome-sandbox` link; never `product.json` or anything its checksums cover.
- **When a copy is used:** only when its sandbox can work: the system's `chrome-sandbox` root's and setuid (then
  linked), or user namespaces not restricted (no `kernel.apparmor_restrict_unprivileged_userns`, or 0). Otherwise
  the system VS Code, as in 1.1.19. *(Not enough on Ubuntu: Why it is parked.)*
- **A copy is replaced only with no instance of this name running,** under a lock.
- **`--icon` becomes the company's logo in one color** (an SVG or a PNG on a transparent ground), drawn by the
  installer; today it is a ready PNG for the desktop entry, and no company passes one yet.
- **D is Agentic Works' icon everywhere,** the extension's `media/icon.png` included.
- **A copy that can't be made is said, not failed:** the launcher line says why, and the exit status stays 0.
- **macOS is unchanged.**

### Left to the builder

- How the installer carries AW's pictures: taken from the newest installed Agentic Works, as today's icon is (the
  launcher step runs after the extension step), or inlined into the release, as the helper is.
- The PNG of D for `media/icon.png` (128 px or more), made from the SVG.
- The logo's size on the tile (a company's file may carry its own margin), and how a PNG logo is drawn.
- The lock, the log, how often a copy that failed is tried again (not a full copy at every start), whether a long
  copy shows something while it runs, and a check for room before copying.
- Note 810's Linux section, when this is built.

### To check, before relying on it

- GNOME's app grid and dock show `<root>/pictures/icon.svg` (gdk-pixbuf drew it; the shell itself isn't checked).
- After `apt upgrade` of VS Code, a start from the icon refreshes the copy and opens; how long the copy takes.
- Debian and Fedora: whether their packages' `chrome-sandbox` is setuid, and whether user namespaces are restricted.

### If it is picked up again

Besides the blocker, the builder check found these. Claude's calls on some are marked; Sean hadn't checked them when
it was parked.

- **The license, first.** VS Code's license forbids changing Microsoft's notices in the program. Whether replacing its
  logo images in a copy on the user's own machine is fine needs a check. Open: whether that check gates building, any
  release, or only the website installer's default; for the last, the copy needs a switch. *(Claude's call: build,
  and check before a release.)*
- **Without a copy,** D as the extension's icon and the desktop entry's, and a company's logo drawn on the tile, touch
  none of VS Code's files and could ship alone.
- **The source, checked rather than worked out from the path.** The Snap's `code` (`/snap/bin/code`, what Ubuntu's App
  Center installs) resolves to `/usr/bin/snap`, so "two up from its real path" is `/usr`. Its real program folder
  (`/snap/code/current/usr/share/code`) runs inside the snap's own environment, and a copy of it is unchecked.
  *(Claude's call: a Snap install gets no copy.)*
- **The program the open window came from.** VS Code's socket is named by the version's first four characters (the
  helper's `_main_socket`), so from 1.149 to 1.150 a `code` of the other version doesn't find the running VS Code and
  starts a second one on the same data, as on 2026-11-29 (*What it is for*, at the top). The system VS Code can be
  running beside an older copy (after a failed refresh, or left from 1.1.19), so with an instance running the launcher
  runs the program that instance came from, not "the copy as it is". *(Claude's call.)* The installer's `own_running`
  has the mirror problem: it asks the system `code --version`, so it can miss an older copy that is running.
- **A copy that doesn't start:** a `noexec` home, fapolicyd on a managed RHEL or Rocky, a skipped file that mattered,
  or a misjudged sandbox. By then the launcher has `exec`'d the copy's `bin/code`, which hands off and exits 0: no
  window, no fallback, nothing in `launcher.log`. The launcher has to know that the copy starts.
- **An update during a copy** mixes versions under the first one's stamp. Reading the version and commit again after
  copying catches it. *(Claude's call.)*
- **A rerun while it is open,** the usual way to update, from its own terminal: the copy waits for a start with none
  running, and the launcher line needs words for that.
- **An out-of-date copy that can't be refreshed** is the likeliest copy that can't be made (a refresh needs room for a
  second one): whether the old one is kept, unused, or removed to make room. The second diagram has only "no copy".
- **The diagrams lack** `--print-folders` answered first, the lock, removing the old copy, an instance running with no
  copy (the system VS Code), the exit when VS Code isn't installed, how the launcher learns that an instance is running
  (`code.lock`), and the sandbox test. The launcher's steps lack the test too: whether it runs only when copying or at
  every start (a current copy whose sandbox has since stopped working).
- **A company's side:** its installer passes its logo with `--icon`, the one-color file it already has for the Claude
  tab.
- **The dock,** if wanted: a copy whose `product.json` names no desktop entry gives its windows the class `code`
  (checked on X11), and a desktop entry with `StartupWMClass=code` might then group them under its own icon. Not
  checked: GNOME's grouping, Wayland, or what else that name drives.
