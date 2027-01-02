# Agentic Works

One VS Code extension with six parts:

- **Agents** (Claude Code and Codex): their sessions as editor tabs, side by side, any number of them.
- **Teams**: Microsoft Teams chats and channels, each conversation in a tab.
- **Email**: the emails that need you, counted on the activity bar until you reply or clear them, each thread in a
  tab with a reply box. It signs in with Teams' Microsoft sign-in.
- **Jira & Confluence**: tickets and pages in tabs, with the space tree and your own work in the sidebar.
- **PRs**: your open pull requests in a panel tab, with their checks and reviews, and the chat that made each one.
- **Repos**: your GitHub accounts' repos in the sidebar, to browse on GitHub, check out where you keep them, and pull
  and push as the account they belong to. Above them, the pull requests that need you and those asking for your review.

Agents (the Perch icon), Teams, Email, Jira & Confluence and Repos (the GitHub icon) each have their own icon in the
activity bar; PRs is a tab in the bottom panel. Each part but Email was a separate extension before (Perch, chirp,
jay, kestrel and Gannet); Agentic Works carries their histories under `parts/agents`, `parts/teams`, `parts/jira`,
`parts/pull-requests` and `parts/repos`. Email was made in Agentic Works, in `parts/email`.

## Install

In a terminal:

```sh
curl -fsSL https://agenticworks.cloud/install | bash
```

That is the latest release's `agentic-works-install.sh`; it is also on the
[releases page](https://github.com/agenticworks-cloud/agentic-works/releases), where the notes of each release after
1.1.62 link to VirusTotal's malware scan of its `.vsix`. [SECURITY.md](SECURITY.md#checking-a-release) says how to check
a release yourself. The design is [docs/notes/101-agentic-works.md](docs/notes/101-agentic-works.md), the installer's
[docs/notes/810-install.installer.md](docs/notes/810-install.installer.md).

Run it without `sudo`: it asks for your password when it needs it, after listing what it adds system-wide. It:

- installs VS Code if it is missing (Homebrew on macOS, Microsoft's package repository on Linux) and puts `code` on
  the PATH;
- offers to uninstall the standalone Perch, chirp, jay, kestrel and Gannet extensions, which would clash with Agentic Works;
- installs Agentic Works (checked against its SHA-256) and its companions, Claude Code, ChatGPT and Agentic Works Audio;
- installs the GitHub CLI, for the PRs panel (you sign in to GitHub from the Get started page, not the terminal);
- sets the look (Copilot off, no Welcome page, the activity bar on top) without overwriting a setting you made or
  bringing back one you undid, and trims the activity-bar icons and the Claude Code and Codex buttons on editor title
  bars, on a VS Code that has never been started;
- opens VS Code, where Agentic Works' first start opens its Get started page (again any time: Agentic Works: Get Started).

On Linux it sets Agentic Works up in a VS Code of its own: the same VS Code program, with its own settings,
extensions and recent folders under `~/.local/share/agentic-works/<name>/`, so your own VS Code is left exactly as it
is (nothing uninstalled there) and both can run at once. You start it with the `agentic-works` command
(`~/.local/bin`) or its icon in the app launcher; its windows show under that icon in the dock, apart from VS Code's,
and `code` in its own terminals opens in it. If a command in one tab uses up the computer's memory and Linux stops it,
the other tabs stay open: the installer puts a rule for that in `~/.local/share/systemd/user/`. The design:
[docs/notes/811-install.own-vscode.md](docs/notes/811-install.own-vscode.md).

It prints a ✓ / – / ✗ checklist and is safe to run again; a second run changes nothing that is in place. Running
the newest installer is also how Agentic Works is updated.

| Flag | |
|---|---|
| `--dry-run` | print each command instead of running it |
| `--skip <step>` | leave a step out (repeatable): `vscode path launcher standalone extension companions claude git skillpacks github homebrew settings icons open` |
| `--yes` | answer yes to uninstalling the standalone four (needed with no terminal) |
| `--no-open` | don't open VS Code at the end |
| `--codebase-search` | turn codebase search on in Claude and Codex tabs (off otherwise; the Get started page offers it) |
| `--teams-app <clientId>:<tenant>` | sign Teams in with your company's own Microsoft app: its Application (client) ID, then the Directory (tenant) ID or domain, from your IT team (written to `teams.signIn.clientId` and `teams.signIn.tenant` only when neither is set) |
| `--name <name>` | Linux: the name of its own VS Code ("Agentic Works" otherwise): its folders, command (`acme-works` for "Acme Works") and icon |
| `--icon <file>` | Linux: the icon's picture, a PNG or an SVG (Agentic Works' own otherwise) |
| `--help` | the options |

Supported: macOS (arm64, x86_64); Ubuntu 22.04+ and Debian-based Linux; RHEL/Rocky 8 and 9; Fedora, on a desktop
where VS Code runs. Not Windows, and not a server reached over Remote-SSH. The design:
[docs/notes/810-install.installer.md](docs/notes/810-install.installer.md).

## Switching parts on and off

Open **Settings → Agentic Works** (the gear on the AI Agents view, or **Agentic Works: Settings** in the
Command Palette). The first section holds one switch per part, all on by default:

| Part | Switch |
|---|---|
| Agents (Claude Code and Codex) | `agenticWorks.agents.enabled` |
| Email | `agenticWorks.email.enabled` |
| Jira & Confluence | `agenticWorks.jira.enabled` |
| PRs | `agenticWorks.pullRequests.enabled` |
| Repos | `agenticWorks.repos.enabled` |
| Teams | `agenticWorks.teams.enabled` |

A switch takes effect at once, with no reload. A part that is off shows no icon, panel tab or commands; its open
tabs close, and come back when you switch it on again. If an agent's turn is running, Agentic Works asks before stopping it.
Switching Teams, Email, Jira & Confluence or Repos off also deletes the copies of the item in front that agents read
(`current.teams`, `current.email`, `current.jira`, `current.confluence`, `current-pr.md` and `current-commit.md`, at
the top of `~/.cache/agentic-works/`; the parts' other copies are in its `copies/` folder), so an agent doesn't answer
from a part that is off; a window where the part is still on writes its copy again when an item comes to the front
there. Uninstalling Agentic Works removes the secret check on what tools return (its program, and its entries in
Claude Code's `~/.claude/settings.json`), Agentic Works' own skill (unless you edited it), those six copies of the
item in front, beside them the lists of what needs you (`needs-you.teams`, `needs-you.email`) and the names of your
Teams chats (`chat-names.teams`), and any Claude key a window left in `launches/` there as it was killed; the
company's skills stay. If **Keep sign-ins in VS Code** is on, turn it off first: that puts the sign-ins back into their
files, and without it those tools need a new sign-in. Uninstall then deletes the old folders (`~/.chirp`, `~/.jay`,
`~/.cache/perch`, `~/.cache/kestrel`, `~/.local/share/perch`) once nothing older is installed or running.
The copies of your repositories' skills and commands that Claude chats are given, and the answers kept of their MCP
servers, are in `~/.cache/agentic-works/repos/`, and what was found out about their skills for Cursor is in
`~/.config/agentic-works/cursor-skills.json`. Uninstalling leaves both; you can delete them. It leaves your to-do list
too, in `~/.config/agentic-works/todo/`.
A part that fails to start is reported once and left off; the others keep working. Each part's own settings
follow in a section of their own, under the part's name: `agents.*`, `teams.*`, `email.*`, `jira.*`, `pullRequests.*`
and `repos.*`, and its commands are listed as **Agents: …**, **Teams: …**, **Email: …**, **Jira: …**,
**Pull Requests: …** and **Repos: …**.

**Needs you**, the list of what waits on you in a part's side bar, has switches of its own. The **Rules** tab of the AI
Agents side bar has one for each of Agentic Works' rules that put something in that list in Teams, Email, Jira,
Confluence and Repos, and one for each rule the AI goes by ([note 613](docs/notes/613-needs-you.rule-switches.md)).

**Chats of your other windows.** A chat runs in the VS Code window that its tab is in. Another window on the same
machine, such as VS Code on the web opened on your tablet, lists it, says whether it waits for you, and shows and drives
it in a shared tab. When the chat's window closes or restarts, the chat stops; the shared tab says so, keeps what you
typed, and goes on once that window is back. Both windows need a version of Agentic Works that can do this. Set
`agents.otherWindows.enabled` to false to switch it off
([the Agents part's README](parts/agents/README.md#chats-of-your-other-windows)).

The first section also has `agenticWorks.sideBar.keep`, off by default. VS Code hides the side bar when its edge is
dragged under the minimum width, and the window then starts without it until you press Ctrl+B. With the setting on,
a side bar dragged closed on one of Agentic Works' views comes back at once, on that view (at the minimum width: drag
it wider from there). Ctrl+B, the activity bar and View → Appearance still hide it, and the bottom panel is left as
VS Code has it. An installer that sets a company's people up may set it for them.

There too is `agenticWorks.keepSignIns`, off by default: it keeps the long-lived part of your sign-ins in VS Code's
storage, for the tools whose [`keep`](docs/notes/140-sign-ins.kept-in-vs-code.md#company-file) says they can.

Email's are new; the others were `perch.*`, `chirp.*`, `jay.*`, `kestrel.*` and `gannet.*` in the standalone
extensions. On its first start each of those parts copies any value you set under the old name to the new one, at
the same level (user, workspace or folder), unless the new one is already set there; the old entries stay in your
`settings.json`, unused, for you to delete.

## First start

On its very first start Agentic Works opens the PRs tab once and then a terminal, so the bottom panel shows, and its
**Get started** page in an editor tab. Open the page again any time with **Agentic Works: Get Started** in the Command Palette. It is Agentic Works' own
page, with each step's controls in place. A step shows while its part is on. Without a company file the steps run:
Connect Claude, Agentic Development Skill Pack, Sign in to Teams, Connect Jira and Confluence, Sign in to GitHub,
Search your code by meaning, Choose your parts. With one: Your email, Sign in to <the company's sign-in profile>,
Connect Claude, Sign in to GitHub, Agentic Development Skill Pack, a Connect step for each of the company's tools (its
`mcpServers`, in the file's order), Sign in to Teams, Connect Jira and Confluence, Search your code by meaning, Choose
your parts. Your email appears only when the company file has an `email`, and the sign-in only when it has a `signIn`
([note 821](docs/notes/821-company.two-claude-profiles.md)). A tool whose sign-in is the one Teams or Jira uses stands
for that step too, which then isn't shown. The first step not yet done is open, the others closed with their tick, and
a step once done stays done. VS Code's own walkthrough is still there as a fallback, on the Welcome page.

Until every step shown has been done or dismissed with Not Now, each start opens the page again. Once they all have,
the walkthrough is finished on that machine, for good: it is recorded in `~/.config/agentic-works/get-started-finished`,
and no start opens the page by itself again, in any app or profile there. A sign-in or key that stops working later
shows on the Connections page. Delete the file and the page comes back at each start until every step shown is done
or dismissed again.

To stop before that, click **I'm done for now. I'll do the rest later.** under the steps. The page closes and the
Connections page opens in its place, and the walkthrough counts as finished: no start opens it by itself again. The
sign-ins left are on the Connections page; the other steps (such as the skill pack, code search and the parts) are where
they were, on **Agentic Works: Get Started**.

While the page is in front, a step you complete shows its part in the side bar: Sign in to GitHub shows Repos, the
company's sign-in, Connect Claude and the skill pack show Perch, Teams and Jira their own, and so does a tool's step
that stands for one of those two. Not Now doesn't, nor does a step done before the page opened. When the last step is
done the side bar shows Repos. The page keeps the keyboard. While you are in another tab, such as a chat, a step done
only gets its tick.

**Done**, in Choose your parts, also opens an empty chat beside the page when the window has no chat tab, Claude or
Codex. **I'm done for now** does too, beside the Connections page. It is a Claude tab, or a Codex tab when only Codex is
ready to use, and the keyboard is in its message box. With no profile yet, its list of profiles is open instead, to add
one.

**Agentic Works: Connections**, also in the Command Palette, is the page to come back to when a connection has dropped.
It shows a row for each connection of the parts that are on (Claude, GitHub, your tools, Teams, Jira and Confluence,
Codex), in Get started's order. A row says how that connection is now, why when it isn't connected, what it stopped
when it is lost, and what its Sign In does, and has its sign-in controls in place. **Check all** asks every service
now, and the top line says when the page last checked. The Teams, Jira and Confluence, Pull Requests and Repos views
link to it with **All connections…** while their connection is lost; the title bar of the AI Agents view always
has a **Connections** button (the plug) that opens it at the Claude row. More GitHub accounts, a personal one say, are
added there too: **＋ Add a GitHub account…**, or **＋ Add Account…** on the GITHUB line in Repos. Repos and the PRs tab
then have both, `gh` and git keep using the first, and **Remove** takes an added one away again. The page's design:
[note 110](docs/notes/110-connections.md).

## For a company's installer

A company can set Agentic Works up for its people by writing one file, `~/.config/agentic-works/company.json` (the
`AGENTIC_WORKS_COMPANY_FILE` environment variable overrides the path). Agentic Works reads it at start; an invalid file is noted in
the Agentic Works output channel and ignored. Two installs that share a HOME but not a company file share one profile
list, and the one without a company file takes the company's profiles off at each start: give one of them its own list
with `PERCH_PROFILES_FILE`, the list file's path (`~/.config/agentic-works/profiles.json` by default). The company
file's fields:

The file is rejected as a whole if anything in it is invalid (the Agentic Works output channel names the offending value,
such as `mcpServers[1].connect.kind`); unknown keys are ignored, and `~` expands in key files, commands and `doneWhen`
files. Required keys are marked **required**.

- `name` (**required**): the company's name.
- `title` (optional): a non-empty string; the Get started page reads "Get started with <title>" (default Agentic Works).
- `folder` (optional): the folder your people open VS Code on, such as `~/work`: an absolute path, or one from `~/`.
  Agentic Works then keeps their window on a workspace file in it, `~/work/.agents/work.code-workspace`: a window on a
  file takes repositories from anywhere, and a window on a folder doesn't. A window on the folder goes over to the file
  by itself as VS Code starts, with its tabs ([note 151](docs/notes/151-window.one-for-every-repository.md)). What a
  command of your own that opens the folder has to do is [below](#a-command-that-opens-the-companys-folder). A bad
  value is dropped with a note, as `jira`'s is.
- `steps` (optional): `email`, `signIn`, `gateway` and `tools`, each an optional non-empty string. The first three name
  that step of the Get started page (defaults Your email, Sign in to <`signIn`'s name>, Connect Claude). `tools` names
  the tools' row on the Connections page (default Connect your tools): on Get started each tool has its own step, named
  Connect and the tool's `name`. A `talk` is still checked the same way, so an older file keeps loading, and names
  nothing: the talk step is gone.
- `notes` (optional): the company's own text at the top of a step's details, such as how its people get GitHub
  access: keys `github`, `email`, `signIn`, `gateway`, `tools`, `teams`, `jira`, `secrets`, `codebase`, `parts`; each
  markdown of up to 2000 characters, rendered like Agentic Works' own (escaped, https links only). The `tools` one is on
  every tool's step, and the `teams` or `jira` one on the tool's step that stands for that part's. A bad one is ignored
  with a note. A `talk` note is still read, and shown nowhere.
- `email` (optional): `domain` (**required**, such as `example.com`), `env` (an upper-case environment variable
  name, not one the system uses) and `example` (the name part shown in grey before `@<domain>`, such as `first.last`;
  `your.name` without one). The Get started page then has an email step, its first: a box showing
  `<example>@<domain>` in grey, **Save** (only an address on that domain; a bare name gets `@<domain>`) and **Not Now**. The address stays in Agentic Works' own storage,
  is never logged, starts the Jira step's email, is the account of the `signIn` profile, and goes in `env` to the
  gateway's `keyCommand`, to `teams.codeCommand` and `teams.timeOff`'s program, to `signIn.browserCommand` and to the
  `command` sign-ins of `mcpServers` (their environment, never their command line), so they can fill it in.
  With `gitOrgs`, a list of the company's GitHub organizations (such as `["acme-co"]`), each **Save** also has git
  (2.36 or later) commit as the address in their repos, over https or ssh: the address goes in
  `~/.config/agentic-works/company.gitconfig`, which the global git config includes for those repos (an `[includeIf
  "hasconfig:remote.*.url:…"]` for each organization and form of remote, at its end), and it becomes git's default
  too when git has no address at all. A line under the box says what git does with it. An address saved before is
  set this way once, at a start. To undo it, delete those sections and that file, and the `user.email` too if the
  line said it became git's default.
  A bad section is dropped with a note, as `jira`'s is.
- `icons` (optional): the company's own mark in place of a vendor's, keyed `claude` or `codex`: an `.svg` or `.png`
  file beside the company file (or a `~/` path), or `{ "light": …, "dark": … }` for light and dark themes. The Agents
  pages (the New Claude Tab buttons, the + menu, the footer) show its shape in the theme's text colour, and the
  editor tabs show the file itself. A Claude tab shows the mark only while it is on the gateway: on its subscription
  or API it shows Claude's own icon, as the Claude Code extension has it. Keyed `ai` (an `.svg` only), the mark takes
  the bird's place on the activity bar from VS Code's next start, or from its first when the company file is there
  before Agentic Works' installer runs. An update is given the mark as it lands, and on Linux the command that starts
  its own VS Code puts it in first, so a `.vsix` installed by hand shows it too. A window that still shows the
  other icon offers a reload. Keyed `working` (an `.svg` only, as it moves), the company's drawing of its
  mark is the icon of a tab showing that mark while its agent works, and heads the working line above the tab's
  message box. The tabs drawing it in a window draw in step: one that starts working starts them all over, its first
  letter first. A working tab showing Claude's own icon shows Claude's splash breathing in both places, made from
  Claude Code's icon; any other working tab shows a spinner.
  A bad entry is dropped with a note; the rest stay.
- `activityBar` (optional): the activity bar's icons, in order, from `explorer`, `search`, `scm`, `debug`, `testing`,
  `extensions`, `ai`, `teams`, `email`, `jira` and `repos`, such as `["repos", "ai", "teams", "jira", "extensions"]`.
  The others of those are hidden, and so are Claude Code's and Codex's; other extensions' icons are left to VS Code.
  Without it the installer shows Explorer, Search, Extensions, AI, Teams, Email and Jira, and leaves Repos to VS
  Code. The installer writes it only on a VS Code that has never started, as the rest of its icons, so write the
  company file before running the installer. Where Agentic Works has a place of its own (a profile given with
  `--profile`, or its own VS Code on Linux), a later run with VS Code closed still writes a company's icons there, as
  long as the person hasn't changed the ones it has. A bad value gets those default icons, and the installer's Icons
  step says why. Agentic Works reads it too: a bar the person hasn't changed takes it from VS Code's next start (macOS
  and Linux, with `python3`).
- `parts` (optional): which parts are on, such as `{ "repos": false }`; keys `agents`, `email`, `jira`,
  `pullRequests`, `repos`, `teams`, each true or false. `statusBar` (optional): true shows VS Code's status bar,
  false hides it. `newTabs` (optional): `{ "claude": false }` hides the New Claude Tab buttons and menu entries, and
  `codex` Codex's. `stepsOff` (optional): Get started steps left out, from `email`, `secrets`, `skillPack`,
  `claude`, `tools` (every tool's step) and `codebase`; a step left out isn't shown, doesn't count, and has no
  Connections row. `keepSignIns` (optional): true turns on the setting `agenticWorks.keepSignIns`, which keeps the
  long-lived part of the tools' sign-ins in VS Code's storage, for each tool with a `keep` (below).
  `trimTranscripts` (optional): whether a big old Claude transcript is trimmed to its last days
  ([note 280](docs/notes/280-sessions.trim-transcripts.md)), such as
  `{ "enabled": true, "days": 14, "megabytes": 50 }`. Each of the three can be left out: it is off without `enabled`,
  `days` is 7, which is the least it can be, and `megabytes` 20, with 5 the least. All of these go to the matching
  setting at start, unless the person has changed that setting: theirs wins
  ([note 822](docs/notes/822-company.publishing-the-file.md)). A bad value is dropped with a note, as `jira`'s is.
- `version` and `published` (optional): the file's version, a whole number (0 without one), and `{ "at", "by" }`,
  when and from which Agentic Works it was published. Publish writes both.
- `gateway` (optional): `name` (**required**), `baseUrls` (**required**, a non-empty list of http(s) URLs, tried in
  order, so a VPN address can come first), `keyPage` (**required**, an http(s) URL where a person makes a key), and
  optional `requiredModel`, `env` (strings; a key without `requiredModel` is saved all the same, each of `env`'s model
  names it doesn't list set to the first chat model it has), `keyFiles` (other places the key is saved), `terminal` (true, so
  terminal `claude` is set up by default too), `openTabOnTalk` (true: on the first start a company installer asks for,
  Get started opens a Claude tab by itself, empty, beside the page, on the profile new tabs start on, once it can run:
  the `signIn` profile once signed in, the gateway's once ready; named for the talk step it once belonged to) and
  `routerPrefixes` (non-empty strings: the gateway's model names that start with one are its routers, which pick a
  model for each request, and get a menu group of their own; none by default), and `keyCommand` (a non-empty array of
  strings, the program and its arguments, its first word an absolute path or starting with `~/`: a key helper that
  prints a fresh key on stdout and nothing else, progress and errors on stderr; exit 0 with a key, 2 when the person
  didn't finish signing in, anything else a failure). With a `keyCommand`, **Get a key** runs it (no shell, stdin
  closed, at most 12 minutes) and checks and saves the key it prints; when it can't, the step says why (the helper's
  last stderr line, key-shaped words masked), with **Try again** and the manual way (the key page, the key field,
  **Check and save**).
- `jira` (optional): `site` (an https URL, the company's Atlassian site) and `email` (the person's email), each
  optional, filled in on the Connect Jira and Confluence step so only an API token is left to type. Publish never
  carries `email`: it is each person's own. A user-level
  `jira.site` setting wins over the file's site. Never a token: any other key is ignored. Unlike the rest of the
  file, a bad value here is dropped with a note in the Agentic Works output channel, and the rest of the file still loads.
- `teams` (optional): `codeCommand`, `rooms` and `timeOff`. `codeCommand` is a non-empty array of strings, the program
  and its arguments, its first word an absolute path or starting with `~/`. It names a program that opens Microsoft's
  page for the Teams sign-in code in a browser the company's other sign-ins share, so Microsoft doesn't ask the person
  to sign in again. The Get started page's **Copy code & open** copies the code and runs the program (no shell, no
  input or output, at most 20 minutes). The page's URL is its last argument, and the code is in
  `AGENTIC_WORKS_DEVICE_CODE`, never on its command line, so the program can fill it in. It is stopped once the code
  stops waiting (signed in, cancelled or run out). Exit 0, or 2 when the window was closed, ends quietly. If the
  program can't be started or fails, Microsoft's page opens in the browser instead. `rooms`, text of 1 to 100
  characters, says how the names of the company's meeting rooms start in its directory, such as `"Room-"`: the
  Calendar tab's **New meeting** then offers them. It fills in the setting `teams.calendar.rooms`, whose own value
  wins. `timeOff` is what the company files days off in: `name`, 1 to 40 characters, and `command`, a program as
  `codeCommand` is. The Calendar tab then shows the person's days off and the company's holidays, and has a **Time
  off** form. The program answers one JSON question a run, on its input and output: [note
  314](docs/notes/314-teams.time-off.md#the-program) says which. Its `page` (optional) is the https address of the
  company's own page for asking. The program's windows open on the computer Agentic Works runs on, so in a window whose
  person is at another one (VS Code in a browser, or a remote window) **Time off** opens that page in their browser, in
  place of the form. Each is optional, and a bad value is dropped with a note, as `jira`'s is.
- `signIn` (optional; it needs `email`): a second Claude profile from the company, beside the gateway's, signed in on
  the address the email step saves, such as the company's Claude Enterprise. `name` (**required**: 1 to 200
  characters, not the company's `name`, which the gateway's profile has) names it. `browserCommand` (optional: a
  non-empty array of strings, the program and its arguments, its first word an absolute path or starting with `~/`)
  names the program its sign-in page opens in: the browser the company's other sign-ins share, so its single sign-on
  asks once. Everyone with the file gets the profile, signed out, just before the gateway's in the list. It can't be
  renamed or removed, as the gateway's can't, nor changed; on a new machine it is first, and new tabs start on it. Get
  started has its step after the email step. The program is run with no shell and no input, the address in `email.env`;
  its last two arguments are the sign-in page's address and the callback prefix (the page's `redirect_uri`, on this
  machine). It opens the page, catches its browser's request to the callback, prints that address on a line of its own
  and exits 0, and Agentic Works requests it, which ends the sign-in; exit 2 means its window was closed, or no callback
  came in time, and ends the sign-in; anything else, or no program, and the page opens in the browser as any Claude
  sign-in's does. It is stopped once the sign-in is over, and after 15 minutes at most. With VS Code in a browser it
  isn't run: the page opens in a new tab and ends with a code, which Get started asks for. The profile may share its
  account with one of the person's own, whose Remove then signs nothing out. A bad `signIn` is dropped with a note, as
  `jira`'s is, and a bad `browserCommand` alone, the page then opening in the browser. Its design:
  [note 821](docs/notes/821-company.two-claude-profiles.md).
- `topic` (optional): how a tab's topic is picked, the few words that show what it is working on while it works.
  `rule` is text of 1 to 500 characters, such as `"Start with the Jira key when the message has one."`. `words` is
  the most words a topic may have, a whole number from 2 to 12 (4 by default). Both are optional, and both are added
  after Agentic Works' own question to the small model that names the topic; where they disagree, the company's wins.
  A person can give a tab its own rule by telling the tab, and Agentic Works' `agentic-works-topic` skill saves it.
  The tab's rule comes after the company's and wins over it, and so do its `words`. A person can leave the company's
  rule out with the setting `agents.topic.companyRule`. The Rules tab of the AI Agents side bar lists the rules for the
  tab in front, each with a switch. A bad value is dropped with a note, as `jira`'s is.
- `needsYou` (optional): what in Teams and Email matters to the company's people and what doesn't, in words. Its
  `rule` is text of 1 to 1,000 characters, such as `"All-hands mail never needs a reply."`, and the small model that
  writes Needs you's TL;DRs, and takes out what asks nothing, goes by it. It brings in nothing that Needs you
  leaves out, and in Teams a question, and a one-to-one you haven't read, stay whatever it says. A person can have a
  rule of their own by telling any tab, and Agentic Works' `agentic-works-needs-you` skill saves it: it comes after the
  company's and wins over it. A person can leave the company's rule out with the setting
  `agents.needsYouTldr.companyRule`. The Rules tab of the AI Agents side bar lists both, each with a switch. A bad
  value is dropped with a note, as `jira`'s is.
  Its design: [note 612](docs/notes/612-needs-you.in-your-own-words.md).
- `mcpServers` (optional): a list of servers with distinct ids, each `{ id, name, about, register, connect }`.
  - `id` (**required**): letters, digits, `_` or `-`. `name` and `about` (**required**): strings.
  - `register` (**required**) is what Claude Code is given: `{ "type": "http", "url", "headers" }` or
    `{ "type": "stdio", "command", "args", "env" }`. `${token}` may appear only in a `tokenPage` server's http
    `headers` or stdio `env`, never in a URL, a command or its args.
  - `connect` (optional, default `none`) says how the server is signed in; `kind` is one of:

    | `kind` | Keys |
    | --- | --- |
    | `tokenPage` | `page`: an http(s) URL to open; the person pastes the token |
    | `command` | `command`: a non-empty array, the sign-in command run in a terminal; `doneWhen.file` (required): the file that appears once signed in |
    | `mcpTool` | `tool`: the server's own sign-in tool; `args` and `complete`: the arguments of the first and second call; `doneWhen.file`; needs a `stdio` `register` |
    | `none` | nothing to sign in |

    Any kind may also have `doneWhen` and a `check` that must pass before the row counts as connected. A `check` is
    one of three shapes: `{ "method", "url", "body" }` (a request), `{ "mcpTool", "args" }` (a tool call that needs
    the sign-in) or `{ "command": [ ... ] }` (a status command). A `command` row's check runs only once its
    `doneWhen.file` exists; before that the row says it isn't signed in yet. A `command` or `mcpTool` row may have
    `button` (1 to 40 characters), the label of its button in place of **Connect**; a bad one is ignored with a note.
    A `command` row may have `screen`, `true` when its sign-in shows a window on the computer Agentic Works runs on. A
    window whose person is at another computer (VS Code in a browser, or a remote window) then leaves the server out of
    Get started, Connect Your Tools and the Connections page until it is signed in there ([note
    314](docs/notes/314-teams.time-off.md#in-a-window-whose-person-is-at-another-computer)).

    `keep` (optional, with `doneWhen`) says that the tool can work with a sign-in kept in VS Code's storage: the file
    `doneWhen` names then holds only the next hour's token ([note 140](docs/notes/140-sign-ins.kept-in-vs-code.md)). It
    has two keys. `renew` (required) is a command, a non-empty array of strings whose first word is an absolute path or
    starts with `~/`. It gets the whole sign-in on its standard input and prints the renewed one, whole, on its standard
    output; nothing secret is in its arguments or its environment. Read the standard input itself: on Linux it can't be
    opened by the name `/dev/stdin`. The sign-in says when its token ends in `expires_at` (seconds since 1970), or else
    the token is a JWT, which says it in `exp`. The command exits 0 when done, 2 when the service refused the sign-in, 3
    when the service can't be reached, and anything else means the command itself doesn't work; no answer in 60 s counts
    as 3. `from` (optional) is the first version of the tool that can work with such a file, as the tool's server
    reports it, such as `"0.3.0"`. The server is started once to ask it, so `from` needs a `register` of the type
    `stdio` whose `command` is a path, absolute or starting with `~/`: a server found by its name, such as one run by
    `npx`, `uvx` or `docker`, can't be asked, and its sign-in stays in its file. A sign-in stays in its file when the
    renew command's program isn't there, when the sign-in says no end (neither `expires_at` nor a JWT's `exp`), and
    when the tool's version is older than `from` or not known. A bad `keep` is dropped whole with a note, and so is one
    with any other key, or whose `doneWhen.file` isn't an absolute path or one starting with `~/`; of two servers that
    name one file, the first one's counts. The tool itself has to do what
    [the note's "What a tool has to do"](docs/notes/140-sign-ins.kept-in-vs-code.md#contract) says.
  - `install` (optional): where the server's program comes from when it isn't there yet:
    `{ "github": { "repo": "owner/name", "tag": "latest", "assets": { "darwin-arm64": "<asset>", "darwin-x64": …,
    "linux-x64": …, "linux-arm64": … } }, "to": "~/.local/bin/<name>" }`. `tag` is `latest` (the default) or a
    release tag; `assets` names the release asset for each platform (a file name: no `/`, not starting with `-`);
    `to` is where it goes (`~` expands). When `to`, or a `stdio` `command` that is a path, is missing, **Connect**
    first downloads this computer's asset with `gh release download` (the person's GitHub sign-in, so a private
    repository works), puts it at `to` with mode 0755, then signs in. Not signed in to GitHub: the row says so, with
    a **Sign In to GitHub** button. A platform with no asset: the row says so.
- `skills` (optional): agent skills that come with the company's tools, each `{ "id", "source" }`. `id` is the
  skill's name (lowercase letters, digits and single hyphens, at most 64); `source` is a folder holding `SKILL.md`
  (`~` expands; a relative path is from the company file's folder). At each start Agentic Works copies each to
  `~/.claude/skills/<id>/` (Claude Code) and `~/.agents/skills/<id>/` (Codex), and records what it copied in
  `~/.config/agentic-works/skills.json`. It replaces or removes only a copy still as it left it: one the user edited, or a
  folder of that name it never wrote, is left alone, with a line in the Agentic Works output channel. A skill dropped from
  the file is removed at the next start. A source holding a link isn't used. An entry with `"default": false` is off
  until the user turns it on: the Skills tab of the AI Agents side bar lists the company's skills with a switch on each,
  so a user can turn any of them, on by default or not, on or off. The choices are kept in
  `~/.config/agentic-works/skill-choices.json` and applied at once.
- `hooks` (optional): the company's own Claude Code hooks, each `{ "id", "event", "matcher", "source", "timeout" }`.
  `id` is named as a skill's is, and appears once; `event` is a Claude Code hook event (`PreToolUse`, `PostToolUse`,
  `SessionStart` and the rest); `matcher` (optional) is the tool pattern Claude Code matches, such as
  `mcp__mail__respond`; `source` is a `.js` file (`~` expands; a relative path is from the company file's folder);
  `timeout` (optional) is in seconds, 1 to 600, 10 by default. Each Claude tab's process is given each hook in its
  launch settings, after its skill pack's: Claude Code runs the file with VS Code's own Node, the hook's JSON on its
  stdin, and takes what it prints as it takes any command hook's output, so a `PreToolUse` hook can rewrite a call's
  input (`updatedInput`) or refuse it (`permissionDecision: "deny"`). A missing file, or a missing Node, lets the call
  through. The terminal `claude` and Codex tabs aren't given them. Its design: [note 820](docs/notes/820-company.hooks.md).
- `skillCatalog` (optional, on one entry of `mcpServers`): `true` marks that server as the company's skill catalog, a
  server through which a task finds and fetches the company's skills as it needs them, rather than a set copied at each
  start. The Skills tab gives it one node, "<company>'s skills", with one switch, on unless the user turns it off; the
  server's row in the MCP tab has the same one. On, the server is registered for Claude Code as any connected row is;
  with no token yet, Connect your tools opens on it. Off, Agentic Works takes its own entry out of `~/.claude.json` (an
  entry of that name it didn't write is left), keeps the token, and doesn't register it again until it is turned back
  on. A chat sees the change from its next start. Codex tabs have it only with `codex` (below). What the server offers,
  and where a fetched skill goes, is the company's.
- `skillList` (optional, on the skill catalog, whose `register` must be `http`):
  `{ "url": "https://…", "open": [...] }`, where the catalog's whole list can be read. Agentic Works fetches it with a
  GET and the register's headers (the saved token in them; a redirect to another server is followed without them),
  expecting a JSON array of `{ name, description, semanticVersion, category }`, and keeps the newest version of each
  name. With the catalog on, the Skills tab shows them under its node by `category`, each group closed at first: the
  groups named in `open`, then the rest by name. One that the chat in front has itself, from a repository of the user's,
  the folder it works in or the user's own, is grey, unless its `SKILL.md` has an older `version`. The URL may not hold
  `${token}`.

  Agentic Works' own skills (its `skills/` folder, today `agentic-works-items`, `agentic-works-needs-you`
  ([note 612](docs/notes/612-needs-you.in-your-own-words.md)), `agentic-works-search`
  ([note 242](docs/notes/242-search.everywhere.md)), `agentic-works-todo`
  ([note 290](docs/notes/290-side-bar.to-do-list.md)) and `agentic-works-topic`) are copied the same way at every start,
  with a company file or without one, and recorded in `~/.config/agentic-works/own-skills-2.json` (begun as a copy of
  an older version's `own-skills.json`). A copy you edited, or a folder of that name Agentic Works never wrote, is left
  alone.
  A company `skills` entry with one of those ids is dropped with a note, and the file stays valid.
- `codex` (optional, on the skill catalog, whose `register` must be `http` and whose `connect` must be `tokenPage`):
  gives that server to Codex tabs too, while the user is signed in to it and its switch is on. `{}` is
  enough: Codex then has the tools that the server marks as only reading (`readOnlyHint`), to look things up in the
  company's docs. `instructions` (optional) tells Codex what the server is for, in 1 to 160 characters on one line:
  Codex shows its model no more, so name the tool to look things up with. Without it Codex is given the server's own, if
  it has any. `skills` (optional) lets Codex get a skill and work by it:
  `{ "search": "find_skills", "from": "https://tools.example.com/skills/${name}" }`. `search` is the server's tool that
  finds skills, given to Codex whether it is marked or not; in a Claude tab, Claude is told beside its answer which of
  the skills found the chat has itself, and to use those ([note 253](docs/notes/253-skills.from-repos.md#catalog)).
  `from` is an `https://` address with `${name}` after its
  host: a GET of it, with the register's headers, answers with that skill's zip or with the zip's address. It may not
  hold `${token}`. What Codex reads from the server goes to OpenAI or to Bedrock, as what Claude reads goes to
  Anthropic or to your gateway. Nothing is written in the user's own Codex settings, and `codex` in a terminal isn't
  given the server. A wrong value is dropped with a note, and the server stays as it was for Claude. Its design:
  [note 823](docs/notes/823-company.servers-in-codex.md).
- `secretFilter` (optional, on an entry of `mcpServers`): `true` puts Agentic Works' `aw-mcp-filter` in front of that
  server, so what the secret check's rules find in its answers is hidden before an agent reads it
  ([note 722](docs/notes/722-secrets.mcp-answers.md)). Only a server started as a command (a `stdio` `register`)
  can have it; on any other, the file is invalid. **Connect your tools** then gives Claude Code the filtered entry in
  place of the server's own: the filter's program, with the server's command and arguments after `--` and its `env`
  as it was. An entry of the server's own that Agentic Works wrote before moves to the filtered one by itself, at the
  next window start or when its row is checked, and back the same way when `secretFilter` is taken out. On Windows
  there is no filter, and Claude Code is given the server's own entry. Uninstalling Agentic Works puts the server's
  own entry back.

```json
{
  "name": "Example Co",
  "gateway": {
    "name": "Example gateway",
    "baseUrls": ["https://gateway.example.com", "https://gateway.vpn.example.com"],
    "keyPage": "https://keys.example.com",
    "requiredModel": "example-model",
    "keyFiles": ["~/.config/example/key"],
    "terminal": true,
    "routerPrefixes": ["example-router"]
  },
  "mcpServers": [
    {
      "id": "wiki",
      "name": "Wiki",
      "about": "Search the company wiki.",
      "register": { "type": "http", "url": "https://wiki.example.com/mcp", "headers": { "Authorization": "Bearer ${token}" } },
      "connect": {
        "kind": "tokenPage",
        "page": "https://wiki.example.com/tokens",
        "check": { "method": "GET", "url": "https://wiki.example.com/api/me" }
      }
    }
  ]
}
```

What Agentic Works does with it (the design and what was built: [note 101](docs/notes/101-agentic-works.md), the 0.4 and 0.5 bullets under Follow-ups):

- **Your email**, with `email`, is the Get started page's first step, and, with `signIn`, the company's sign-in comes
  next, since it signs in with that address. **Sign in to GitHub** comes just after Connect Claude, before the tools'
  steps (without a company file it comes later), since a server's `install` downloads through that sign-in.
- The page's heading reads "Get started with" and the company's `title`; its email, sign-in and Claude steps are named
  by `steps.email`, `steps.signIn` and `steps.gateway`, and each tool's by the tool's `name`.
- **Connect Claude** offers the company's gateway only. The other ways (a Claude subscription, an Anthropic API key,
  AWS Bedrock, and Codex's ChatGPT login, OpenAI API key or Bedrock) are a tab's footer away, whenever the person
  likes. With `gateway.terminal`, `claude` in the terminal uses the same connection, and its address in `~/.claude/settings.json` follows whichever of `baseUrls` answers.
- Each MCP server has a step of its own, **Connect** and its `name`, which signs it in the way `connect` says, checks
  it, and registers it with Claude Code. **Agentic Works: Connect Your Tools** and the Connections page have them all
  in one list.

One sign-in can serve two uses: point `teams.signIn.tokenFile` or `jira.signIn.tokenFile` at the file the matching
server's sign-in writes (its `doneWhen.file`). That server's step then stands for the Teams or Jira one, which isn't
shown: signing in there does both.

**Publish** makes the company file from a person's own setup
([note 822](docs/notes/822-company.publishing-the-file.md)). From its first start, each install keeps track of
what the person changes among the parts, the status bar, the activity bar, the Get started steps left out, the New
Claude and Codex Tab buttons and the trimming of old transcripts, in `~/.config/agentic-works/own-choices/`: a file for
each VS Code profile, or for each browser VS Code is opened in. They are read together at each start, as two of them may
share their settings. The status bar counts as off by default, as the installer leaves it, so turning it on is a change.
With a company file, the activity bar that goes in is the person's recorded change to it, not the bar as it shows now.
**Agentic Works: Publish Company File** (in the Command Palette, a button at the top of the Connections page, and
linked from the `agenticWorks.companySource` setting) shows what will go in, lets the person untick any of their
changes, and writes one file, such as `acme.agenticworks`: a zip of the company file in use, the files it names beside
it (icons, skills, hooks), and those changes, with the next `version`. A key or token in any file it carries, or a
file it names that isn't there, stops it. A `~/` or absolute path, or one outside the company file's folder, is not
carried: it must be on each laptop already. `jira.email` is left out: it is each person's own. A file's exec bit goes
with it, so a skill's script still runs. When there is no company file, or its `icons` have neither `claude`
nor `ai`, Publish asks for the company's icon: an `.svg`, with another for dark themes if wanted, or none.

Put that file on each laptop, or at a location every install reads, with two machine settings put in place as the
company file is (an installer, Intune):

- `agenticWorks.companySource`: the path of the `.agenticworks` file (local or on a share), or an `https://` address,
  such as `https://tools.example.com/acme.agenticworks`. At each start Agentic Works fetches it (at most 10 s, with
  the last ETag), and takes it when its `version` is newer, unpacked into `~/.config/agentic-works/company/`, which
  comes before `company.json`. When the location can't be reached, answers with a web page, or holds a broken file,
  the last copy taken stays in use; with none, individual mode. A bare `company.json` stays where it is today. With
  the setting cleared, the next start removes that copy, and `company.json` is read again.
- `agenticWorks.companyVersion`: the version the company asks for, `3` for exactly 3 or `>=3` for 3 or later. An
  install below it keeps working, and its Connections page says it is behind.

The Connections page's Company file row says which version is in use, and why a location was passed over. Whatever
the company file says, a change the person made stays theirs. A company can't roll back: an install takes only a
newer version. To go back, republish the old setup as the next version.

A company installer runs Agentic Works' installer (`agentic-works-install.sh`) with `--no-open` and **never** `--yes`, which would
answer the standalone-four uninstall for the user. It refuses a machine it wasn't meant for rather than migrating it.

### A command that opens the company's folder

With `folder` in the company file, a command of your own that opens that folder (`~/work`, say):

- opens `~/work/.agents/work.code-workspace` when that is there, else the folder. One that still names the folder works
  too: its window goes over to the file, or closes itself when the file's window is open already. Each takes two or
  three seconds.
- writes the file as well when it makes the folder for the first time, so that a new computer starts on it:
  `{ "folders": [{ "path": ".." }] }`. The folder itself has to come first in it, or the file is left alone. It is in
  `.agents`, as Codex lets no chat write there. Agentic Works' installer opens it too, in place of the folder given with
  `--folder`.
- counts `.agents` as its own, when nothing but the file is in it, where it looks at what is in the folder, before it
  trusts it for instance.
- takes a window on the file for the one on the folder, where it looks for that. VS Code calls it "work (Workspace)".

## Build and install

```sh
make deps       # npm ci for Agentic Works and every part
make test       # Agentic Works' tests and each part's, then a check that package.json matches the parts
make install    # symlink this checkout into your VS Code extension folders; then reload the window
make package    # build agentic-works-<version>.vsix
```

`make test` runs up to eight test files at a time, half as many as the machine has cores; `make test JOBS=1` runs them
one by one. `make test-live` adds the Agents part's live tests, one tiny turn through each agent with your real logins.

## Adding a part

A part is a folder under `parts/` with a `part.json` beside its own `package.json`:

```json
{ "id": "demo", "title": "Demo", "entry": "src/extension.js", "needs": [] }
```

Run `make manifest`: the root `package.json` is generated from the parts (never edit it by hand), and the new
part gets its switch and its views with no other file edited. Then `make test`, which finds the part's tests by the
`test:offline` script in its `package.json`, or else its `test` script. A part whose `test:offline` runs them side by
side, as Agents' does, names its files in `testFiles`, beside its scripts.

## Companion extensions

Installing Agentic Works also installs, through its extension pack:

- **Claude Code** and **ChatGPT**: the Agents part runs the `claude` and `codex` programs they ship.
- **Agentic Works Audio** (`agenticworks.agentic-works-audio`): dictation's recording companion, which runs on your
  own machine even when VS Code is attached to a remote one. It replaces Perch Audio, and removes it when it finds
  it.

## Issues

Agentic Works takes issues, not pull requests: its changes come from its maintainer. To report a problem or ask for
something, [open an issue](https://github.com/agenticworks-cloud/agentic-works/issues). A vulnerability is reported
privately: see [SECURITY.md](SECURITY.md), which also says how to check a release and everything Agentic Works
connects to.

## Licence

MIT. See [LICENSE](LICENSE).

## Design

How each part came to be as it is, what was asked, decided, built and checked, is in the notes, which
[docs/notes/000-notes.md](docs/notes/000-notes.md) lists by area. The first to read is
[note 101](docs/notes/101-agentic-works.md): what Agentic Works is, how it was built, and what was verified.
