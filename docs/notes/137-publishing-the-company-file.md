# 137 — Publishing the company file from your own setup

Proposal, 2026-12-20. Status: design approved by Sean the same day ("looks good"); built on branch works2, from main
`9e60bd6b`, the same day ([As built](#as-built)); merged locally into main in `cf09ef6b` and included in 1.1.51. The
plan was deleted after `496a33ea`;
`git show 496a33ea:docs/superpowers/plans/2026-12-20-publishing-the-company-file.md` prints it. Decisions are marked
*(Sean)*, his in that conversation, or *(my call)*, mine, for him to check. Follows the company file as the README's
[For a company's installer](../../README.md#for-a-companys-installer) describes it, and the installer of
[note 102](102-agentic-works-installer.md).

## Intent

Agentic Works is for companies to make their own: a company sets it up for its people with one file, the company
file. Today a person writes that file by hand. The way a company really comes to it is different: someone downloads
Agentic Works from the website, uses it on their own (individual mode, as now), likes it, and decides everyone at the
company should have it, set up the way they have come to use it. They may have brought back VS Code's Search button,
shown the status bar, switched a part off, or left a step of the walkthrough out. *(Sean)*

So Agentic Works keeps track, from a person's very first start, of what they change on a short list of things, and
**Publish** turns that, with whatever company file they started from, into a company file for everyone. *(Sean)*

## Goals

- **Anyone can publish.** There is no admin mode to switch on: whoever can write where the company keeps its file is,
  in effect, its admin. Where that is, and who may write there, is the company's business. *(Sean: "who is admin
  depends on where the person is allowed to publish")*
- **Tracked from the first start:** each install records the person's changes to the list below, from its first start
  to the moment they publish, with or without a company file. *(Sean)*
- **A short list, triaged:** only what is reasonable for a company to set, not every setting. *(Sean: "we will triage
  what makes reasonal. not everything")* The first list (my call, for Sean to trim or add to):
  - the parts on or off: Agents, Teams, Email, Jira & Confluence, PRs, Repos (`agenticWorks.*.enabled`);
  - the activity bar: which icons show and in what order, VS Code's own among them (Explorer, Search, Source Control,
    Run and Debug, Testing, Extensions) — what the company file's `activityBar` says today, taken from the person's
    window instead of written by hand;
  - the status bar shown or hidden (the installer hides it, `workbench.statusBar.visible`);
  - which of the walkthrough's optional steps the company's people see;
  - the icons that open a Claude tab (the New Claude Tab buttons, the + menu's Claude entry) shown or hidden, and so
    Codex's. *(Sean: "it's icons to open claude chat tab, for instance")*
- **One file, everything in it.** Publish writes a single file that holds the company file and every file it points
  to: icons, the key command's and sign-ins' scripts, skills, hooks. *(Sean: "publish should be everything. maybe a
  single file")*
- **Two ways to reach people,** the company's choice *(Sean)*:
  - the file put in place on each laptop, by an installer or a device-management tool such as Intune;
  - a network location (a shared path or an https address) each install checks at start, taking a newer version when
    one is published. The company can require that everyone is on one version of the file, or at least one version.
    *(Sean: "they may dictate that everyone to be on a version or at least a version")*
- **The person's own choice wins.** Where a person has changed something the company file also sets, theirs stays,
  through every later version of the company file. A company that wants its standard kept says so to its people;
  Agentic Works enforces nothing. *(Sean: "if theres conflict, personal choice wins. enforcement to company's standard
  will happen verbally")*

## Non-goals

- **Authoring what a developer writes.** The company's AI gateway, its tools (`mcpServers`), its domains and the
  scripts behind them (a key command, browser scripting with Playwright) stay a developer's work in the company file.
  Publish carries them through as they are and never edits them. *(Sean: "adding something like [the company's] AI
  gateway will need a developer as there's playwright scripting and all that")*
- **Everything VS Code can set:** theme, fonts, keybindings, other extensions stay the person's own. *(my call, from
  "not everything")*
- **Access control:** who may publish where, and who reads the file, is the file system's or the web server's.

## Anti-goals

- **A secret in a published file.** Nothing a person signed in with, saved or was given goes in: no key, token,
  cookie, account, email address, profile, repository list or chat. The file is meant to be copied to everyone.
- **A person's setup overwritten.** A new company file never takes back a change a person made.
- **A broken company file taking an install down.** An unreachable location, a damaged file or a version the install
  can't read leaves the person working with the last good file, or in individual mode.

## How it works

### What an install records

From its first start, each install keeps a small record of the listed things the person has changed, and to what:
the value they chose, not every step on the way. *(my call)* A change made back to the company file's value, or to
Agentic Works' own default without a company file, takes the entry out: the person then follows the company again.
*(my call)* It is a file beside the company file's copy in `~/.config/agentic-works/`, readable by its owner only.
*(my call)*

Agentic Works sets some of these itself, as the installer does the activity bar and the status bar: those settings
are Agentic Works', not the person's, and are not recorded. Only what the person changes after counts. *(my call)*

### Publish

**Agentic Works: Publish Company File**, in the Command Palette and on the Settings page (a link in the
`agenticWorks.companySource` setting's description). *(my call)* It shows what the file will hold, in plain words,
before writing: the sections carried from the company file it started from, and each of the person's changes going in,
each of which they can leave out. *(my call)* The file is made of:

1. the company file the install is using, if any, as it is, with every file it points to;
2. the person's recorded changes, over the company file's own values for the same things;
3. a version, one more than the file it started from, and when and from which Agentic Works it was published.

With no company file to start from, Publish asks for the company's name, which a company file needs, and makes one from
the changes alone. *(my call)*

It writes the file to a path the person picks, local or on a share, and remembers it as the next Publish's default.
*(my call)* Publishing to an https address is the company's own upload; Publish writes a file. *(my call)*

After a Publish the record stays as it is: the person's choices are still theirs. Where the install reads the file
just published, each entry now equal to the company file's value drops out, as any change back does. *(my call)*

### The single file

A zip archive: the company file (`company.json`) at its root, and the files it points to under their paths relative
to it, as they are beside it today. *(my call)* An install unpacks it into a folder of its own, checks it as the company
file is checked today, and only then uses it in place of the last one; the company file's relative paths then work as
now. *(my call)* Where an install is given a bare `company.json`, as today, it is read as today, from where it is
today: a location takes only the single file. *(my call, in the build)*

**What goes in:** every file the company file names by a path relative to its folder (icons, skills, hooks, a
command's script beside it). A `~/` or absolute path is left as written and not carried: `keyFiles` and `doneWhen` name
each person's own files, and a command may be a program installed on each laptop. The preview lists those as "must be
on each laptop already". *(my call)* Each carried text file goes through Agentic Works' secret check first; one that
holds a key or token stops the Publish, naming the file. *(my call, from the anti-goal)*

**Trust:** a published file carries programs every laptop runs (hooks, a key command), so whoever can write the
location can run code on every laptop: the same as whoever writes `company.json` today. Access to the location is the
company's, as Sean said; Agentic Works does not sign the file. A web location must be https. *(my call; Sean to
check)* Unpacking refuses a path outside its folder and stops past a size limit.

**Versions:** a whole number, the file's `version`, one more than the company file the publisher's install uses; a
bare `company.json` without one is 0. Two people publishing from the same version both write the next: the later file
wins, as any write to the location does. *(my call)* Publish writes the file beside its place and then renames it in,
so an install never reads half a file. *(my call)*

### How an install finds the company's file

A local setting names where the company's single file is: a path, local or on a share, or an https address. A bare
`company.json` has no setting and stays where it is today. *(my call, in the build)* The company puts that setting in
place as it does the file today (an installer, Intune). *(my call)*
At start an install with a network location reads it and takes a newer version; when the location can't be reached
(no VPN), it keeps the last good copy, and with none it runs in individual mode, saying why on the Connections page.
*(my call)*

The required version, exact or minimum, goes in the same local setting as the location, so an install knows it before
it fetches, and the company changes it as it puts the setting in place. *(my call)* An install whose copy doesn't meet
it keeps trying the location at each start and says on the Connections page that it is behind; it keeps working
meanwhile. That notice is all the enforcing Agentic Works does: the rest is the company's word. *(my call, from Sean's
"enforcement ... will happen verbally")* A location that answers with a sign-in page or an error is treated as
unreachable, and a newer file that fails its check is passed over for the last good copy; both are said on the
Connections page. *(my call)* An install reads a location's version from the archive's `company.json`, after
fetching the whole file: over https it sends the last ETag, so an unchanged file isn't fetched again. *(my call, in the
build)*

### Where the person's choice and the company's meet

For each listed thing: the person's recorded change if there is one, else the company file's value, else Agentic Works'
own default. A new company file changes what people follow, never what they chose. *(Sean)*

To tell the company's values from the person's, Agentic Works keeps what it last wrote for each listed thing; a value
that differs from that is the person's change. *(my call)* Parts and the status bar are user settings, written at
start. The activity bar is VS Code's own state, which an extension can't change in a running window: a new company
file's activity bar applies from VS Code's next start, as the company's `ai` icon does today, unless the person has
changed the bar, and the person's changes are read from that state at each start. *(my call)* The bar is one value:
a change to any icon makes the whole bar the person's. *(my call, in the build)*

The company file gains the fields for these (parts, status bar, steps left out, version, the activity bar read by
Agentic Works as well as the installer); an older Agentic Works ignores them, as it does unknown keys today. Which
walkthrough steps can be left out: those with Not Now today. *(my call)*

## Flows

Publishing, from an install that started with a developer's company file:

```
 person          Agentic Works              record of changes       company file (in use)     share / path
   |                   |                            |                        |                      |
   |-- Publish ------->|                            |                        |                      |
   |                   |-- read changes ----------->|                        |                      |
   |                   |-- read file and its files ------------------------->|                      |
   |                   | [no company file]: ask the company's name            |                      |
   |                   |-- secret check on each carried file                  |                      |
   |                   | [a key found]: stop, name the file                   |                      |
   |<-- what goes in, what must be on each laptop already; each change can be left out             |
   |-- confirm ------->|                            |                        |                      |
   |                   |-- write beside, then rename in: company.json + files + version N+1 ------->|
   |                   | [write fails]: say so; the location keeps the file it had                 |
   |<-- published, version N+1, where -------------|                        |                      |
```

An install at start, with a network location:

```
 install                 network location        last good copy        person's record     VS Code settings
   |                            |                       |                     |                    |
   |-- fetch the file (https: with its last ETag) ->|   |                     |                    |
   | [unchanged]: 304, keep the last good copy          |                     |                    |
   |<-- the single file; its company.json's version     |                     |                    |
   | [newer than the copy]      |                       |                     |                    |
   |-- unpack, check whole -------------------------->  | (replaced only if whole)                 |
   | [not newer]: keep the last good copy               |                     |                    |
   | [unreachable, sign-in page, or fails its check]: last good copy; Connections says so          |
   | [no copy at all]: individual mode; Connections says why                  |                    |
   | [copy below the required version]: Connections says it is behind; work goes on                |
   |-- read the person's changes -------------------------------------------->|                    |
   |-- write: person's change, else company's value, else default ------------------------------->|
   |   (activity bar: from VS Code's next start)        |                     |                    |
```

## Settled on approval

- The icons to hide are those that open a Claude tab, as guessed. *(Sean)*
- The first list stands as written; more is triaged later. *(Sean: "looks good")*

## As built

What was built on works2, with the calls made in the plan and during the build, all mine for Sean to check. The
README's [For a company's installer](../../README.md#for-a-companys-installer) says it for a company.

- **New fields** (`src/company.js`, the same in the Agents part): `version` (a whole number, 0 or more; absent is 0),
  `published` (`at`, `by`: when, and from which Agentic Works; Publish writes it), `parts` (`agents`, `email`, `jira`,
  `pullRequests`, `repos`, `teams`, each true or false), `statusBar` (true or false), `newTabs` (`claude`, `codex`,
  each true or false), `stepsOff`, and `activityBar`, read by Agentic Works too now. A bad value in one is dropped
  with a note; the rest loads. *(my call)*
- **Steps that can be left out** (`stepsOff`): `email`, `secrets`, `skillPack`, `claude`, `tools`, `codebase`, those
  with Not Now. A step left out is not shown, doesn't count toward the walkthrough's finish, and has no Connections
  row (that row filter is in `Connections.shown()`, `src/connections.js`). `[]` is a company value, every step shown;
  no `stepsOff` is no value, so a company can clear a list it gave before. *(my call)*
- **New settings,** all declared in `scripts/build-manifest.js`'s `OWN_SETTINGS`: the manifest builder refuses
  settings in `agentic-works.contributes.json`, and the Agents part's own hold only `agents.`-prefixed keys. *(my
  call)* Per person: `agenticWorks.agents.claudeTabButton` and `agenticWorks.agents.codexTabButton` (true by default;
  off hides the New Claude Tab or New Codex Tab buttons and menu entries, through context keys the Agents part sets;
  the Claude one also hides the New Claude Tab buttons inside Connect Claude and the gateway form, which arrived with
  [note 133](133-two-claude-profiles-from-the-company.md) *(my call, at the merge with main)*) and
  `agenticWorks.getStarted.stepsOff` (a list, `[]` by default). Machine-wide (`scope: machine`), put in place by
  the company: `agenticWorks.companySource` (where the single file is) and `agenticWorks.companyVersion` (`3` for
  exactly 3, `>=3` for 3 or later; anything else asks for nothing). *(my call)*
- **The record:** `~/.config/agentic-works/own-choices.json`, mode 0600, written to a temp file and renamed in. It
  holds `chosen`, the person's value for each tracked thing they changed, and `written`, what Agentic Works last
  wrote itself. Tracked: the six part switches, `workbench.statusBar.visible`, the two tab buttons, `stepsOff` and the
  activity bar. A value that equals what was written is Agentic Works' own, no choice; one that equals the company's
  value, or with the company setting nothing Agentic Works' default, takes the choice out, and the person follows the
  company again; any other is the person's choice. *(my call)* Agentic Works' default for the status bar is off (what
  the installer writes), not VS Code's on, so a bar turned on with no company value is the person's change and Publish
  carries it as `statusBar: true`. *(Sean, final review)* It is kept from the first start, with or without a
  company file. At each start the company's values go to the user settings the person hasn't chosen; `written` is in
  the file before each write, so another window's change event sees Agentic Works' own write. Each window reads the
  file afresh before it changes it: several windows share one record. *(my call)*
- **The single file:** a zip named `*.agenticworks`, written and read with Node's zlib (no new dependency), its
  `company.json` at the root. Unpacking refuses a path outside its folder and stops past 50 MB unpacked. *(my call)*
  An install unpacks into a top folder of mode 0700 (in `company.d`, also 0700); the files inside are 0644, or 0755
  for one carried with any exec bit (the zip's Unix mode), so a skill's script keeps running. *(my call; exec bit from
  the final review)*
  Carried: what `icons`, `skills[].source` and `hooks[].source` name by a path relative to the company file (a folder
  whole). Listed as "must be on each laptop already", not carried: a `~/` or absolute path there, the gateway's
  `keyFiles`, `keyCommand` and `budgetCommand`, the tools' commands and `doneWhen` files, `teams.codeCommand`, and a
  link that leads out of the company file's folder. *(my call)* Every text file going in, `company.json` too, goes
  through the Agents part's secret check; a key or token stops Publish, naming the file. A file the company file names
  beside it that isn't there stops Publish too. *(my call, in the build)* `jira.email` (the person's email, as the
  README defines it) is never carried, whatever the company file in use holds: it is each person's own. *(Sean, final
  review)* No other field of the company file is defined as a person's own value. Publish writes beside the path the
  person picks, then renames in, and keeps that path as the next Publish's default.
- **The activity bar in Publish:** with a company file, only the person's recorded change to the bar goes in, never
  the bar as it shows now, which may not have taken a newer company bar yet (that comes from VS Code's next start) or
  may lack an icon VS Code hid. With no company file, the bar as read now. *(my call, final review)*
- **The preview:** first a message of what always goes in and what doesn't: the company file's sections, the files
  beside it, what is left out as each person's own (`jira.email`), what must be on each laptop already, and the
  activity bar when it was needed and could not be read. Then a list of only the person's own changes, each ticked, to
  untick any to leave out. Without a company file it asks for the company's name. Then the save dialog. *(my call)*
  The command's window side (`src/publishCommand.js`: the message, the pick list, the save dialog) has no automated
  test: the test stub of VS Code has no pick list. `src/publish.js`, which it calls, is tested.
- **No rollback:** a company can't send its people back to an older version: an install takes only a newer one. To
  go back, republish the old setup as the next version. *(Sean, final review)*
- **Fetching** (`src/companySource.js`): the single file only, from a path (absolute or `~/`) or an `https://`
  address; a bare `company.json` stays where it is today (`~/.config/agentic-works/company.json`, or
  `AGENTIC_WORKS_COMPANY_FILE`). A `.json` path, another scheme, or a redirect away from https is refused with a
  reason. *(my call)* The whole file is fetched, in at most 10 s, with the last ETag kept in
  `~/.config/agentic-works/company.d/source.json`. A web page in answer (a sign-in page) or a file that isn't whole
  counts as unreachable. A file whose version is above the copy's is unpacked into a new folder, checked, renamed to
  `company.d/<version>-<random>`, and put in by renaming a new link `~/.config/agentic-works/company` over the old
  one. Where no link can be made or renamed over (Windows), the folder itself is renamed in, and a reader in between
  sees no copy for an instant. The copy before stays as the last good one; older ones go. *(my call)*
  `companyFile()` prefers `company/company.json` over `company.json`; `AGENTIC_WORKS_COMPANY_FILE` still wins over
  both. At start the fetch is waited on for at most 3 s; past that the install goes on with the copy it has and the
  fetch finishes in the background, a newer file then applying in full from the next start. *(my call)* With
  `agenticWorks.companySource` empty, a start removes the copy taken before (the link, or the folder put in where no
  link could be made) before the company file is read, and logs one line, so `company.json` is read again;
  `company.d` stays. A source cleared by mistake costs one download when it is set again. *(Sean, final review)*
  A location's reasons go to the output channel without a web address's query and fragment, as on the Connections
  page.
- **The activity bar:** read from VS Code's `state.vscdb`, read-only, by `src/activity-bar.py` (Python 3.6, standard
  library only; its copy of the installer's icon table is checked against the installer's by a test). One value for
  the whole bar, the shown icons in order. The first read, with nothing written yet, is the baseline, not a choice.
  *(my call)* A company bar the person hasn't overruled is handed to the same script, started detached: it waits for
  VS Code's main process (the extension host's parent, `process.ppid`) to exit, for up to 24 hours, then writes in
  one transaction. If the bar changed while it waited, it writes nothing, and the next start records that bar as the
  person's. One helper waits at a time: `~/.config/agentic-works/activity-bar.lock` holds its pid and its bar, and a
  start that wants another bar stops it and starts a new one. Not on Windows. *(my call)* The read (python, up to
  10 s) runs once the start is ready, so it never holds up the parts or the first start's pages. *(final review)*
- **The Connections row:** Company file, first among the rows, with a location set. It says "checking" and the
  place while the start's fetch is still out, "version N" when the copy is current, and when the location was passed
  over, why, and "using version N" or "individual mode". Below `agenticWorks.companyVersion` it adds "version N; the
  company asks for >=M". An https address shows its host only. *(my call)*

## Known limits and live checks

From the build, for Sean:

- **Live check:** that `process.ppid` is VS Code's main process on the desktop; code-server and remote windows differ.
  A wrong pid only means the helper writes early, VS Code overwrites it at exit, and the bar applies later or not at
  all.
- **Live check:** a part turned off may make VS Code mark its icon hidden, which Agentic Works then reads as the
  person's change to the bar.
- **Live check:** Windows is untested: the folder rename in place of a link, and the activity bar, which is neither
  read nor written there at start.
- Switching between the link and the folder fallback (a link that could not be made or renamed over) leaves no copy
  for an instant, and a reader then sees `company.json` or none.
- A 304 (unchanged) with no copy there gives no version on the Connections row.
- A part the company turns off may start and then stop once, at the start that applies it, and may bring up that
  part's confirm prompt; a "keep" there is recorded as the person's choice. *(Sean, final review: left as is)*
- The record has no lock across windows: two windows changing it at the same instant may lose one change.
- A missing or unreadable bar when VS Code has exited counts as the person's change; a VS Code pid used again by
  another program keeps the helper waiting up to 24 hours.
- A single file holding two names that differ only in case fails to unpack on macOS and Windows, and is passed over.
- With a location set and nothing checked yet, the Connections row says "Not checked yet".

## Left to the builder

- The record's format, and how each listed thing is noticed changing (settings through VS Code's configuration events;
  the activity bar's order and visibility from VS Code's own state, which no API reports, so read as the installer
  writes it).
- How the archive is read and checked, its size limit, and the names of the new settings and fields.
- The Settings page's Publish row and the preview's layout. The row was built as a link to the command in the
  `agenticWorks.companySource` setting's description.
