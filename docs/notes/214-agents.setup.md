# 214 — Agents: setting it up, step by step

Guide, 2026-10-29, for Perch 0.7.11, brought up to date on 2026-12-22 for
Agentic Works 1.1.54, whose Agents part Perch now is. From a bare VS Code
to the working layout — files in the middle, Perch tabs in a locked group
on the right — with a profile for each vendor. The reference for every
item is the [README](../../parts/agents/README.md); this note is the order
to do things in.

Perch's commands are now `Agents: …`, its settings `agents.…`, and its
icon in the activity bar **Agentic Development**. The picture in 3b is from
before profiles ([note 230](230-profiles.how-a-tab-connects.md)); its table
says where it differs.

## 1. VS Code

- **VS Code 1.94 or later**, which the installer below puts in where there
  is none. Desktop VS Code, or code-server in a browser: both work.
- **Where Perch runs is where the workspace is.** Under Remote-SSH, Dev
  Containers or code-server, Agentic Works, the agents and codebase search
  run on the remote machine, with the logins and files there; the local
  machine shows the window. Only dictation's recorder (Agentic Works Audio)
  runs locally, since the microphone is there.
- For a remote, connect first (`Remote-SSH: Connect to Host…`) and open
  the folder or `.code-workspace` there; then do the steps below in that
  window, so the extensions install on the remote.

## 2. The extensions

**With the installer** (a Mac or a Linux desktop), in a terminal:

```
curl -fsSL https://agenticworks.cloud/install | bash
```

It installs **Agentic Works** and the three companions in its extension
pack — **Agentic Works Audio** (dictation's recorder, which must be on the
local machine), and the vendors' extensions, **Claude Code**
(`anthropic.claude-code`) and **ChatGPT** (`openai.chatgpt`), whose
programs Perch runs. On a Mac it offers to uninstall a standalone Perch,
which would clash; on Linux it makes a VS Code of its own, started with
`agentic-works`, and leaves yours as it is. Run again, it updates
([note 810](810-install.installer.md)).

**From a `.vsix`** (a remote, which the installer doesn't set up, or a VS
Code you set up yourself): take it from the
[releases page](https://github.com/agenticworks-cloud/agentic-works/releases),
uninstall a standalone Perch (`seanahn.perch`), then `code
--install-extension agentic-works-<version>.vsix`, or on a VS Code server
`~/.vscode-server/cli/servers/Stable-*/server/bin/code-server
--install-extension agentic-works-<version>.vsix`. VS Code fetches the
companions with it from the Marketplace, where Agentic Works itself isn't.
Agentic Works Audio goes on the local side: missing there, it installs
from the Extensions view.

Then **Developer: Reload Window**. The first start opens **Get started**,
which goes through the sign-ins. Press **Ctrl+Alt+P** (Cmd+Alt+P on a
Mac): `Agents: Open` shows the tab last used or, with none open, the
sessions list, which starts a new tab of either kind at the top. The
Agentic Development icon in the activity bar has this folder's past
sessions and a **+**.

A missing vendor program shows as a message in the tab, not a failure:
`agents.claude.executable` and `agents.codex.executable` point Perch at a
`claude` or `codex` elsewhere if the extensions' own are not wanted.

## 3. The window: files in the middle, Perch on the right

The target: Explorer on the left; an editor group in the middle for
files; a second group on the right holding only Perch tabs, locked, so a
file opened from the Explorer never lands among the sessions; the
terminal panel below.

1. **Tabs as editor tabs.** `agents.newTabs` is `editor` by default: each
   session is a native editor tab with its profile's icon, like a file.
   (`sidebar` puts them under the Agentic Development icon instead; both
   can be used at once, and `Agents: Move Tab to the Editor Area` / `…to
   the Sidebar` move a tab without touching its session.)
2. **Make the right-hand group.** Open a file, then start a Perch tab
   (**Ctrl+Alt+P** → New Claude tab or New Codex tab, or `Agents: New
   Tab…`). It opens beside the editor. If it opened in the same group,
   drag its tab to the right edge of the editor area until the drop zone
   shows a second group, or use **View: Move Editor into Next Group**.
3. **The lock.** A group that holds only Perch tabs is locked by Perch
   itself, the way a terminal's is (`agents.lockGroup`, on by default):
   files from the Explorer go to the group beside it. When the last Perch
   tab leaves a group that still has files, Perch takes the lock off.
   Nothing to do by hand, and **do not lock the files group**: VS Code
   opens a file in the most recent unlocked group, so with both groups
   locked every Explorer click makes a third group. (**View: Unlock
   Editor Group** undoes a lock set by hand.)
4. **More tabs.** The **+** in the editor title bar of the Perch group, or
   `Agents: New Tab…`, lists the profiles (section 4): the one picked
   starts the next session in that group. Tabs can be dragged, split and
   reordered like files; closing the editor tab closes the session (its
   record stays; the **+** lists the last five closed under **Go back
   to**, and its **All sessions…** has the rest).
5. **Widths.** Drag the sash between the groups; a Perch tab is happy at
   a third of the window. Toggle the terminal with Ctrl+` (the panel sits
   under both groups).
6. **It survives a reload.** VS Code puts the groups and tabs back where
   they were, and each tab resumes its session: the transcript is read
   back from the vendor's own record, so Perch keeps no copy.

## 3b. The window, annotated

![The working layout: Explorer, files in the middle, a locked group of Perch tabs on the right, the terminal below](214-window.png)

The numbers, left to right and top to bottom. Everything from 4 on is
Perch's; 1–3, 26 and 27 are VS Code's.

| # | What it is | What it does |
| --- | --- | --- |
| 1 | The Explorer | The workspace's folders. A file opened here goes to the middle group, never into the Perch group, which is locked. |
| 2 | The editor group in the middle | Files. The group Explorer opens land in. |
| 3 | The lock on the Perch group's title bar | VS Code's mark of a locked group, set by Perch for a group that holds only its tabs (`agents.lockGroup`). The files group (2) carries no lock: that is what sends Explorer clicks to it. |
| 4 | The Perch group's tab row | One tab per session, each with its profile's icon: Claude's, Codex's, a cube for Bedrock, or the company's mark (**Change…** on the Connections page picks another). It moves while the tab works; a company's mark, as its company file's `icons.working` draws it, else as VS Code's spinner. Drag, split and reorder like files; closing the tab closes the session. |
| 5 | The Perch group's title-bar icons | **+** lists the profiles, to start a new tab here, and under them this folder's last sessions, to go back to one (the clock beside it in the picture is gone: `Agents: Sessions…` is in the `…` menu); the `…` menu has also *Continue This Tab in …* and *Hand Off Last Answer to Another Tab…*. |
| 6 | The transcript | The conversation, read back from the vendor's own record after a reload. Code blocks and commands have a copy button. |
| 7 | A message of yours | On the right, with the IDE-context tag when one was sent. |
| 8 | A tool call | One card per call (`Bash · …`), its command and its output; a failed one says so. Sub-agents show as lines and a count. |
| 9 | The result line | What the turn cost: time, tokens in, cached, out, and on a Claude tab the price (`≈` at list prices; without it, the gateway's own figure). It now ends in two buttons: copy the answer and, on a Claude tab, fork from here. |
| 10 | The composer | Enter sends, Shift+Enter breaks a line; paste an image to attach it. |
| 11 | **+** | In the picture, a **+**; now a paperclip. Add files or folders to the message, each a chip above the box; typing `@` lists them too. |
| 12 | **/** | Slash commands, read from Claude Code; typing `/` opens the same list. |
| 13 | The ring | How full the context window is: amber at 80 %, red at 95 %. |
| 14 | The clock | Minutes until the prompt cache goes cold (an hour on a subscription, five on an API key or Bedrock). |
| 15 | The model pill | Model and effort: a list of models, each with a **›** to its efforts. Since the picture, `↯` beside it turns fast mode on, on a Claude model that has it. |
| 16 | **IDE context** | Send the active file and selection with the message; remembered per tab. |
| 17 | The bolt | Permission mode: Ask, Edits, Plan, Auto, Bypass, and **Permissions…**, what the tab may do without asking (a Codex tab shows its sandbox behind a shield instead). |
| 18 | The microphone | Dictation, once set up; it records on the local machine. |
| 19 | Send | Stop while the tab works. |
| 20 | The tab's mark | In the picture, the other vendor's, from before profiles. Now the icon of the tab's profile, as on its tab (4) but still, a picture that opens nothing: the pill (21) has the list. |
| 21 | The profile pill | In the picture, `sub`, from before profiles. Now the tab's profile by name, ⚠ while it can't run: a list of every profile, both vendors', each choice this tab's own, and **＋ Add a profile…**. A profile of the other vendor opens **Continue on** it: its models, each with its effort levels; the conversation is handed over as text. |
| 22 | **usage** | In the picture, a pill; taken out since, as the compact reading (25) opens the same panel: the profile, the plan as the vendor reports it, each window and when it was read, refresh or log in. |
| 23 | **index** | Codebase search: the machine's switch, each folder's state and switch, and how far indexing is (`index 3/12`). |
| 24 | **sub-agents** | This session's usage, thread by thread. After it there is now a pill for the chat's skill pack ([note 251](251-skills.packs.md)). |
| 25 | The compact reading | The plan's windows (5-hour, weekly, per model) in colour, or a company gateway's budget ([note 231](231-profiles.gateway-budget.md)); it opens the usage panel. |
| 26 | The terminal panel | VS Code's; where **Sign In** (Claude) and **Device Code** (Codex) run the vendors' sign-ins. Codex's **Log In** needs only the browser. |
| 27 | The status bar | VS Code's and other extensions', and codebase search's while it indexes. The installer hides the bar. |

## 4. Profiles, per vendor

Each tab runs on a profile: a named way to connect, picked in its
footer ([note 230](230-profiles.how-a-tab-connects.md)). Perch runs the
agents on the logins on the machine with the workspace — Claude Code's
(`~/.claude`, and a sign-in profile's own folder) and Codex's
(`~/.codex/auth.json`). It copies nothing; a fresh remote has neither.

A tab whose vendor has no profile yet holds its first message, puts it
back in the box, and opens the footer's list on **＋ Add a profile…**.
That, there or on the Connections page, opens **Add a
Profile**: a name, then the way, with its form and its check. The
profile pill (21) opens the list of every profile, both vendors'. Each choice is **this tab's own**: two tabs can
run on different profiles side by side, and `claude` in a terminal
keeps `~/.claude`. The Connections page shows each profile's state and
its controls: Sign In, Log In, Device Code, Change…, Rename and Remove.

### Claude, a Claude sign-in

Add → **Claude sign-in**. With a login in `~/.claude` that no profile
uses, **Use This Login** adds it as it is. **Sign In…**, with the
account's email, runs `claude auth login` in a terminal for the profile's
folder: `~/.claude` while it is free and signed out, else a folder of its
own that shares the rest of `~/.claude` through links. It runs the
`claude` the tabs run, off Bedrock and Vertex even if
`~/.claude/settings.json` says otherwise; on Linux and macOS the line it
types names the folder itself, so a shell's own `CLAUDE_CONFIG_DIR` can't
send the login elsewhere. Signing a folder of its own in, or out with
**Remove**, leaves the login of `claude` in a terminal as it is, a Console
account included. Sign in in the browser, a company's SSO
included ([which window it opens in](230-profiles.how-a-tab-connects.md#where-a-sign-in-opens)).
Perch notices when the login lands, and refuses another account's.
A tab on a sign-in with no login holds its message and offers **Sign
In**; send the message again once it lands. The footer then shows that
login's windows (5-hour, weekly), which open the usage panel. The tab
runs on that login: a key, a token or a Console account
(`ANTHROPIC_PROFILE`) named in `~/.claude/settings.json` or exported is
for `claude` in a terminal.

### Claude, an Anthropic API key

Add → **Anthropic API key**: paste the key. It is checked with
Anthropic, then kept in a file of the profile's own, readable by you
alone. The key Connect Claude saves, in
`~/.config/agentic-works/anthropic-key`, is a profile too. A new key
saved for the profile, there or in **Change…**, reaches its open tabs
with their next message. A tab on it runs on that key alone: another key
or token, exported or named in `~/.claude/settings.json`, isn't used in
its place, and `ANTHROPIC_BASE_URL`, another cloud's switch or an
`apiKeyHelper` there doesn't change where it goes.

### Claude, Amazon Bedrock

Add → **Bedrock**: an AWS profile and region, checked with the AWS CLI's
list of Anthropic models (**Save anyway** saves it unchecked when the
CLI is missing). The credentials are on the workspace machine: an AWS
profile or `~/.aws` credentials, or `AWS_*` variables (an exported
`ANTHROPIC_API_KEY` isn't one). With none, the first message is held
back, and the note opens `~/.claude/settings.json`.

If the account hasn't Claude Code's default models, name the ones it has
in the `env` block of that file: `ANTHROPIC_MODEL` for the default,
`ANTHROPIC_DEFAULT_OPUS_MODEL` and the like for what "Opus" and the
others mean, `ANTHROPIC_DEFAULT_HAIKU_MODEL` for small work too, and
`CLAUDE_CODE_SUBAGENT_MODEL` for sub-agents. Name Opus's with the
default: a running tab put back on default asks for Opus. The names are
for every Bedrock profile; with profiles in two parts of the world, leave
out the region's prefix (`claude-opus-4-8`, not
`us.anthropic.claude-opus-4-8`), and Claude Code adds each one's.

An open tab restarts for a change with its next message, and its model
menu follows. Names in a file that also sets up a gateway or another
cloud are for that, and Bedrock tabs take none of them. Nor does any tab
off a gateway take names exported beside that gateway's address. With
Bedrock's switch (`CLAUDE_CODE_USE_BEDROCK`) on beside that address or
cloud, though, `claude` goes to Bedrock, and the names are Bedrock's.

Request headers set for `claude` in a terminal
(`ANTHROPIC_CUSTOM_HEADERS`, in that file or exported) go with a Bedrock
tab's requests only when that `claude` is on Bedrock too. Amazon
Bedrock's own, such as a guardrail's
(`X-Amzn-Bedrock-GuardrailIdentifier`), always do
([note 213](213-agents.quality-and-open-work.md), *Backend-correct
tabs*, 11).

### Claude, through a gateway

A gateway is an Anthropic-compatible endpoint reached with
`ANTHROPIC_BASE_URL` and a token (a company's LLM proxy, say). Its
variables live in a file of yours, written as a shell reads it:

```
export ANTHROPIC_BASE_URL=https://gateway.example/llm-api
export ANTHROPIC_AUTH_TOKEN=…        # or ANTHROPIC_API_KEY
export ANTHROPIC_MODEL=…             # optional: the gateway's model names
export ANTHROPIC_DEFAULT_OPUS_MODEL=…
export ANTHROPIC_CUSTOM_HEADERS="x-team: acme
x-project: demo"                     # optional: request headers, one a line
```

A company's install comes with the company's gateway profile, on
`~/.config/gateway-claude/env` by default (`agents.claude.gatewayEnv`),
and may bring a sign-in of the company's beside it
([note 821](821-company.two-claude-profiles.md)).
Add → **AI gateway** makes another, on a file of its own: the address,
the key and, folded away, the model names, checked with the gateway
before it is saved. `Agents: New Claude Tab on the Gateway` opens a tab
on the window's gateway. A tab whose file is missing or incomplete
holds its first message and offers **Open the File**. Nothing is
written to `~/.claude/settings.json`, and a key named there, or an
`apiKeyHelper`'s, doesn't go to the gateway. Nor do request headers
(`ANTHROPIC_CUSTOM_HEADERS`), unless that file, or an export, sets up the
same gateway's address beside them: a header the gateway needs goes in
the gateway's own file. The token stays in its file, but for a copy only
you can read that a tab's process is given while it runs
([note 213](213-agents.quality-and-open-work.md), *Backend-correct
tabs*, 9). Under a remote the file lives on the remote. The model menu is
the gateway's list, else the file's names; the line under each answer
says which model the gateway actually used and what it charged or, with
`≈`, what the tokens come to at list prices.

### Codex, ChatGPT login

Add → **ChatGPT sign-in**, one such profile at most; with `~/.codex`
logged in already, **Use This Login**. A tab on it with no login holds
its message and offers **Log In**: `codex login` on the workspace
machine opens ChatGPT's sign-in in your browser, returning to a local
port that VS Code forwards from a remote. Without forwarding, **Device
Code** runs `codex login --device-auth` in a terminal: a link and a
one-time code (ChatGPT must allow device-code sign-in: Settings →
Security and login → App security). **Give each machine its own login —
never copy `~/.codex/auth.json` between machines**: two copies share one
session and the first to refresh it logs the other out.

### Codex, OpenAI API key

Add → **OpenAI API key**: paste the key. It is checked with OpenAI, then
kept in a file of the profile's own, readable by you alone. **Change…**
on the Connections page replaces it, and **Remove** deletes the file. A
key an earlier version kept in VS Code's secret storage moves to
`~/.config/agentic-works/openai-key`. No plan limits apply, only the
account's bill.

### Codex, Amazon Bedrock

Add → **Bedrock**, under Codex: checked for AWS credentials on the
workspace machine, as for Claude (**Save anyway** saves it without). The
region and profile come from `agents.codex.bedrock.region` /
`.profile`, else from the environment or the `env` block of
`~/.claude/settings.json`; `agents.codex.bedrock.endpoint` chooses the
runtime endpoint (default) or Mantle.

### Checking

Under a tab, the footer shows the profile pill, with ⚠ while the profile
can't run, and the compact reading, which opens the panel with the
profile, the plan as the vendor reports it, each window and when it was
read. The Connections page shows each profile's state. `Agents:
Sessions…` lists this folder's sessions, both vendors', with the way each
went.

## 5. Optional

- **Dictation.** `Agents: Set Up Voice Input` installs the speech model (a
  private Python environment) on the workspace machine, or on the local
  one when that has an NVIDIA GPU (`agents.voice.runOn`); Agentic Works
  Audio on the local machine records. The microphone button in the
  composer, or `Agents: Start or Finish Dictation`.
- **Codebase search.** Off by default, and not on Windows. `Agents: Toggle
  Codebase Search` turns it on for the machine: the repositories in the
  Repos sidebar's workspaces, and the window's folders; put a
  `.codebaseignore` at a repository root first for what to leave out
  (`security_scripts/` style directories, vendored template libraries).
  Keywords work at once on the machine's `python3`; `Agents: Install
  Codebase Search by Meaning` adds the embedding model (about 300 MB). The
  footer's **index** shows each folder's state and switches it on or off.
- **IDE context.** The toggle in the composer sends the active file and
  selection with each message; remembered per tab.
- **Permission modes and sandboxes.** The mode pill in the composer:
  Claude's Ask, Edits, Plan, Auto and Bypass, Codex's sandbox
  (`agents.codex.sandboxMode`; its approval policy is
  `agents.codex.approvalPolicy`). What a Claude tab does without asking
  is set per folder ([note 710](710-permissions.per-folder.md)).

## 6. Under a remote, in short

Install Agentic Works' `.vsix` in the remote's window so it lands on the
remote; log in on the remote (the browser login is forwarded; Device Code
when it is not); keep the gateway file on the remote; expect the index
under the remote's `~/.cache/codebase-index/`. Agentic Works Audio alone
belongs to the local machine.
