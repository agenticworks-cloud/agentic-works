# 230 — Profiles: how a tab connects, picked in its footer

Proposal, 2026-12-03. Status: design approved by Sean the same day; built, 2026-12-04, on branch `feat/profiles`
([Built](#built)). [A profile's icon](#a-profiles-icon), proposed 2026-12-05, is built, 2026-12-06, on branch `works6`
from `main` at `1a9191d`, merged locally into main in `760da70` (2026-12-06)
and included in 1.1.38. [Where a sign-in opens](#where-a-sign-in-opens), added 2026-12-18, is built the same day on
branch `works2` from `main` at `48ab0d3c`, merged locally into main in `b313fe08` and included in 1.1.48
([Built](#built)). [A sign-in in a browser window](#a-sign-in-in-a-browser-window), added 2026-12-28, is built the same
day on branch `web-sign-in`, merged locally into main in `6d368bad` ([Built](#built)). A second company profile, a
sign-in beside the gateway's, is [note
821](821-company.two-claude-profiles.md)'s, built on works3 on 2026-12-19 to 20 and included in 1.1.50; where it
changes this note's rules, they say so. The plan's decisions and the build's are under
[Build rulings](#build-rulings). Written against Agentic Works 1.1.33: "today" below, and the line numbers before
[Build rulings](#build-rulings), are that code's. How a user works with profiles: the README's
[Profiles, in the footer](../../parts/agents/README.md#profiles-in-the-footer).

## Why

Today a tab connects in one of a few fixed ways. A Claude tab's footer pill reads `sub`, `API`, `key` or `gw`. A Codex
tab is on ChatGPT, an OpenAI key or Bedrock, the same for every tab. The machine has one Claude login, Claude Code's own
in `~/.claude`. Sean wants to use the Claude Enterprise his company provides beside his own subscription, and pick
between them in a tab *(Sean: "the motivation for this is to be able to use claude enterprise provided by [the
company]")*.

So the fixed ways become profiles: named ways to connect, picked in the footer *(Sean: "instead of hard-coded sub, gw,
or api, there will be profiles. a profile contains how to connect")*.

## What Sean decided

- **The footer** shows the mark of the model the tab is on, then the profile pill *(Sean: "i want to show the current
  model icon instead, such as claude, codex or [the company's], then, the profile switch pill")*. Today the mark is the
  other vendor's, for "Continue on…".
- **The mark** is not clickable *(Sean, 2026-12-05: "can you make the icon not clickable, the one below the
  composer")*.
- **The pill**, clicked, lists the profiles; the last entry adds one *(Sean: "when the pill is clicked, it will show
  list of profiles. the last entry will be to add your own")*.
- **Renaming** happens in that list as well, in the profile's row, with a ✎ right after its name *(Sean, 2026-12-05,
  who had not found the Connections page's Rename: "atm there is no way to rename llm profiles, suggest"; then, of my
  suggestion: "isn't it better to have the edit button after the names? and will it show the editor in place?"; and
  to the description in The footer: "looks good")*.
- **The order** of that list is the user's: a row is dragged up or down, as a tab is in VS Code, or moved a place with
  Alt+↑/↓, the company's profile too. It is one order for the machine, which the Connections page's rows and a new
  tab's first pick follow *(Sean, 2026-12-05: "how can we change orders of the profile from the composer", then, to
  that suggestion of mine: "company profile movable too")*.
- **Connections** opens from that list as well: a plug at the end of `＋ Add a profile…`'s row opens the Connections
  page at the tab's profile *(Sean, 2026-12-05: "can we have the connections(power plug) icon on the same line of Add
  profile from the composer?")*.
- **Adding** happens from that list: a name, then a sign-in *(Sean: "from the list, i'll create a new profile, i name
  it, and log in to claude with [his company account]")*.
- **A company build** comes with the company's profile, named after the company *(Sean: "for [the company's build],
  there will be a pre-installed profile named [after the company]")*. Claude Enterprise is not among its profiles; the
  user adds it *(Sean: "we will not configure claude enterprise by default. i'll add the profile later")*. Since
  2026-12-19 a company file can bring a sign-in profile too ([note 821](821-company.two-claude-profiles.md)).
- **A fresh install** has no personal profile until the user adds and names one *(Sean: "when you install fresh [the
  company's build], there will be no personal profile until the user add one and names it")*. Sean's install, upgraded,
  has one *(Sean: "for this instance, there will be already claude(personal) configured")*.
- **Switching** continues the conversation. On the same vendor it behaves as changing the connection does today; on the
  other vendor it is today's hand-off, [note 222](222-tab.switching-vendors.md) *(Sean: "it's continuation. if
  the backend vendor does not change from the current model, it's the old behavior of just changing the model. if
  different vendor, the current continuation behavior to anohter vendor")*.
- **A new tab** starts on the profile last used. The very first time, the walkthrough has put the user on the company's
  gateway profile *(Sean: "the last one the user was using, as part of the walkthrough, you're already on [the
  company's] ai gateway, if truely first time")*. Since 2026-12-19, where the company file names a sign-in profile, it
  is that one *(Sean, note 821)*.
- **The Connections page** (note 110) shows the profiles the user added *(Sean: "the user added connections should
  show up in the connections page")*.
- **From the two mockups**, guesses of mine that Sean agreed to *(Sean: "looks good")*:
  - Codex's ways are profiles in the same list, so the pill replaces "Continue on…".
  - Add offers the ways there are today, for both vendors.
  - A Claude sign-in runs Claude Code's own sign-in in a terminal.
  - A sign-in profile shares everything but the login *(my suggestion, when Sean asked "suggest?")*.
  - The profiles are rows of the Connections page, in the pill's order, where the Claude row is. Rename and Remove are
    on the ones the user added, and Add is there too.
- **An Enterprise seat's footer** reads the percent of its monthly spend limit left, as the other readings show a
  percent *(Sean, 2026-12-05, offered that or the amounts: "read 97%")*. See Usage readings.
- **A sign-in not used for a while** reads signed in, not signed out. Its access token has run out, and Claude Code
  renews it with the next message sent on it. Until then there is no new reading, and the footer does not say `log in`
  *(Sean, 2026-12-05, when `claude (personal)` read signed out after another profile was signed in again: "atm
  claude(personal) says signed out, but we do support more than 1 claude connections with different profiles,
  right?"; then, to that suggestion of mine: "yes")*. It shows the last reading, dimmed, or `—` where there never was
  one *(builder's call)*. The 5-hour window, once it has ended since that reading, counts as started over, 100% left,
  as Codex's does *(Sean, 2026-12-28, to that proposal of mine: "yes")*. See Usage readings.
- **A sign-in that is signed out, or refused,** reads `log in` in the footer, whatever was read before *(Sean,
  2026-12-28, to that proposal of mine: "do as you suggest")*. The footer kept the last reading, dimmed, which came to
  read `5h 100%` once the window was over, as if nothing had been used. The price I named: a refusal that passes by
  itself shows `log in` too, until the next reading, up to 5 minutes later. See Usage readings.
- **A sign-in that lands on the wrong account is refused** *(Sean, 2026-12-05)*. A profile added for a new personal
  account was signed in as his company account: Claude Code's sign-in opened the browser profile used last, claude.ai
  there was still signed in as the company account from another profile's sign-in that morning, and it approved that
  account in four seconds, with no login page. The panel then said the new profile was signed in as the company
  account. Of my three ways to catch it, Sean took two: a profile's sign-in that lands on an account another profile
  already has is refused, and a sign-in profile names its account's email, which the sign-in is given and must land on
  *(Sean: "fixes #1 and #2"; then, to the description in [The account a sign-in lands
  on](#the-account-a-sign-in-lands-on): "let's do what you suggest")*. The third, a line on the panel only, he left
  out. Agentic Works can't choose the account the browser approves; it can only check the login once it lands.
- **A sign-in opens where its account is** *(Sean, 2026-12-18)*. Signing a profile in landed on his company account
  again: Chrome opened the sign-in in its profile used last, his company's, where claude.ai was signed in as that
  account, and the check refused it, as built. To "i see, that was gap last time, how can we handle this better?" I
  suggested opening the sign-in in the browser profile signed in to the profile's account, else in a private window,
  else as before with a notice naming the account; saying where it opened; offering a private window's sign-in when one
  still lands on the wrong account; and keeping the check behind it all. Sean: "yes". See [Where a sign-in
  opens](#where-a-sign-in-opens).
- **In a browser window, a sign-in ends with a code** *(Sean, 2026-12-28)*. With VS Code in a browser and Agentic Works
  on a server, his sign-in ended at "localhost refused to connect": the page Claude Code opens comes back to the machine
  it runs on, and his browser was on another one. I proposed to open Claude Code's other page there, which ends with a
  code, and to ask for that code. Sean: "that's only for [the company's build] is running as web, right?"; then, to the
  description: "yes". And while it was built: "make sure that whatever changes we made so far in this session for web
  vscode, do not affect normal thick vscode". See [A sign-in in a browser window](#a-sign-in-in-a-browser-window).
- **A profile's icon** *(Sean, 2026-12-05: "atm the icon for an LLM profile is determined by the target, claude or
  codex, except for the one configured from company profile: [the company's] icon. for user defined profiles, can we
  allow using [the company's] icon as well? i want to change [his Enterprise profile's] cursor to [the company's] icon.
  And, i want to also provide AWS icon, both static/animated for Bedrock profile")*. Each profile the user added has an
  icon: its way's when it is made, Claude's, Codex's or, for Bedrock, a cube that turns and pulses orange while its tab
  works; the user picks another on Change…, not in Add *(Sean: "when a new profile is created, it will detect if it's
  claude, codex or bedrock, and default to respective icons. but, the user can still override the profile's icon. i
  intend to provide more icons later"; then "we will have a page like Add a new profile, where you change the icon",
  and of two mockups, "A"; and to the description, "looks good")*. See [A profile's icon](#a-profiles-icon).

## Goals, non-goals, anti-goals

Goals:

- In one window: a tab on Claude Enterprise, signed in with the company's SSO; a tab on the personal subscription; a
  tab on the company's gateway.
- A tab moved between them keeps its conversation.
- A profile the user adds can be seen, and fixed, on the Connections page.

Non-goals:

- Profiles for terminal `claude`: it keeps `~/.claude`, and Connect Claude's box for the terminal (note 101).
- A company file that lists profiles other than its gateway's (Claude Enterprise included): the user adds them. Since
  2026-12-19 it can name one more, a sign-in ([note 821](821-company.two-claude-profiles.md)).
- Sharing profiles between machines.
- A second ChatGPT account for Codex *(my call: Claude Enterprise doesn't need one, and leaving it out leaves Codex's
  folder as it is)*.
- A cost reading per profile for API keys and Bedrock: it stays what it is today, every conversation on the machine *(my
  call: one per profile needs a record of which profile ran each turn)*.
- A warning when a conversation moves from one account to another *(my call: switching between the gateway and the
  subscription doesn't warn today either)*.

Anti-goals (a failure even if it works):

- Agentic Works storing, copying or passing on a claude.ai login. Anthropic's terms don't let a third-party app hold
  one. Each login stays where Claude Code's own sign-in put it.
- A tab losing its conversation on a switch.
- A personal profile the user never added and never used in Agentic Works; signing `~/.claude` in or out behind the
  user's back.
- Breaking terminal `claude`, which reads some of the files profiles use.
- The company's gateway tabs working any worse than today.

## What there is today

- **A Claude tab's backend** is `gateway` (on the gateway) plus `own`:
  - `''`: follows the window;
  - `'subscription'`, `'api'` (Bedrock) or `'apiKey'`.

  Both are kept with the tab (workspaceState `perch.sessions.v1`). `claudeLaunch()` turns them into its process's
  settings (src/extension.js:1123-1147).
- **The window's backend** is flipped by Agents: Switch Claude Backend (Subscription / API), which flips
  `env.CLAUDE_CODE_USE_BEDROCK` in `~/.claude/settings.json` (src/meterHost.js:196-214). Tabs whose `own` is `''`
  follow it.
- **Connect Claude** records the way it set up, machine-wide (`perch.claude.connection`), and new Claude tabs start on
  it (src/claudeConnections.js:128, src/extension.js:4083). With a company file it offers the company's gateway only.
  It is Get started's step, its control on the Connections page (root src/signInControls.js), and a command.
- **Codex's backend** is one for every tab: `perch.codex.backend` in globalState, `chatgpt`, `api` or `bedrock`
  (src/meterHost.js:14, 97). The OpenAI key is in VS Code's secret storage. A thread can't cross between OpenAI and
  Bedrock, so the next message starts a new one (src/codexAgent.js:118-199). [Note
  222](222-tab.switching-vendors.md) proposed fixing that with its hand-off text ("A side effect: crossing
  providers within Codex"). It isn't built.
- **Changing a Claude tab's backend** ends its process after the turn; the next message resumes the session on the new
  backend, and the prompt cache starts over (`setBackendChoice`, src/extension.js:1377-1391). Changing the model is
  live.
- **The footer** starts with the other vendor's mark: a menu, "Continue on <vendor>", of its models, each with its
  efforts. Then comes the backend pill (src/webview.js:1933-1976).
- **The Connections page** has two rows from this part, `claude` and `codex` (src/extension.js:2873-2945). The root
  places them (src/connectionRows.js:25-26).
- **The usage meter** reads the subscription's login (`~/.claude/.credentials.json`, or the macOS Keychain) to ask
  `api.anthropic.com/api/oauth/usage` (src/meter.js:6-7, 243-267). Its cost reading counts every conversation in
  `~/.claude/projects`.
- **Log in to Claude** runs `claude auth login` in a terminal and waits up to 15 minutes for the login to appear, one
  sign-in at a time (src/meterHost.js:20, 251, 296). A message sent on the subscription with no login waits for it.
- **The merged-PR note.** When a pull request a session made is merged, the session is told: with its next message
  when its tab is open, else by a headless run (`perch.notePrMerged`, src/extension.js:1289, 2412).
- **Fresh or not:** an install counts as having run before when globalState has keys of this part
  (src/extension.js:1602, the test note 710's switch uses). Note 811 runs Agentic Works in a VS Code of its
  own beside the user's, so a machine can have two installs, each with its own globalState and secret storage.
- **Claude Code's folder.** Claude Code keeps one login per config folder (`CLAUDE_CONFIG_DIR`, default `~/.claude`):
  on Linux in `<folder>/.credentials.json`, on macOS in a Keychain entry named after the folder. The folder also holds
  the conversations (`projects/`), settings, memory and history. The account is in `<folder>/.claude.json`, or in
  `~/.claude.json` for the default folder. Much of this part already takes `CLAUDE_CONFIG_DIR` (src/sessionStore.js:40,
  src/handoff.js:203, src/permissions.js:142 and 313, src/explorer.js). Codex keeps its login in `~/.codex/auth.json`
  (src/codexAuth.js:4-11).
- **What Claude Code signs in with.** The first of these it finds wins: a cloud that is switched on (Bedrock, Vertex,
  Foundry or another), `ANTHROPIC_AUTH_TOKEN`, `ANTHROPIC_API_KEY`, an `apiKeyHelper`, `CLAUDE_CODE_OAUTH_TOKEN`, a
  Console account that `ANTHROPIC_PROFILE` names (Anthropic's tools keep those in `~/.config/anthropic`) or a federated
  identity (another sign-in service's token, taken by a rule of the organization's; two variables set it, or it is kept
  there too; seen 2026-12-24), then the folder's login.
- **Whose session it is.** A session is stamped with the account that made it. An org with limited data retention
  refuses to resume another account's session, but allows a fork of it (seen in the code of Claude Code 2.1.332, the
  VS Code extension's, and of 2.1.321, the one the Agent SDK bundles, which the build read its words from).

## The design

### A profile

A profile is a name and a way to connect, for the whole machine *(my call: the folders it signs in with are
machine-wide, so the list that names them is too)*. The list lives in `~/.config/agentic-works/profiles.json`, with no
secrets in it, together with which profiles were last used *(my call)*.

The ways, each as it is today:

| Vendor | Way | What the profile holds |
|---|---|---|
| Claude | Claude sign-in | a Claude Code folder with a login of its own |
| Claude | AI gateway | a gateway file: the company's preset, or one of its own |
| Claude | Anthropic API key | a key file, mode 600: today's, or one of its own |
| Claude | Bedrock | an AWS profile and region |
| Codex | ChatGPT sign-in | Codex's own login, in `~/.codex`; one such profile at most |
| Codex | OpenAI API key | a key file of its own, mode 600 |
| Codex | Bedrock | as Codex's Bedrock today |

- **Names** are unique, ignoring case, not empty, and at most 200 characters wherever the UI writes one (Add, Rename,
  Change…).
- **Order:** the user's, as the footer's list sets it (The footer), the company's profile movable too *(Sean,
  2026-12-05)*. Until then, and for a profile that comes later: the company's first, then the rest in the order they
  were added *(my call)*. The company's sign-in profile, when it comes, goes just before the company's, wherever that
  is (note 821).
- **Groups:** a Claude sign-in can have a label, and those with the same one are a group
  ([note 232](232-profiles.groups.md)). Beside the list, in `~/.config/agentic-works/`, are `profile-labels.json`, the
  labels and the Due date switches, and `limits/`, which account is out and until when.
- **Keys and settings** live in files and in the list, not in one VS Code's storage, so every install on the machine
  has them *(my call)*. The OpenAI key moves out of VS Code's secret storage into a file of its own, as the Anthropic
  key is kept. Bedrock's profile and region move from globalState into the profile.
- **Tabs:** a tab holds its profile's id. A Codex tab gets one too, so two Codex tabs can be on different profiles. A
  saved segment (note 222) records its profile. A Claude tab still saves `gateway` and `own` beside the id, from its
  profile's way, so a build without profiles reads the tab as before.
- **A tab's process** runs as a tab with a backend of its own does today: its profile's settings are given to it,
  whatever `~/.claude/settings.json` says. On Bedrock, the models that file names for it are among them (2026-12-24).
- **A Claude sign-in's process** has none of the variables that outrank a login (`ANTHROPIC_AUTH_TOKEN`,
  `ANTHROPIC_API_KEY`, `CLAUDE_CODE_OAUTH_TOKEN`, and since 2026-12-25 `ANTHROPIC_PROFILE` and
  `ANTHROPIC_FEDERATION_RULE_ID`) and no `apiKeyHelper`, so it uses the login *(my call)*.
- **Every Claude profile's process** runs on its own way's credentials only, and on no cloud but a Bedrock profile's
  Bedrock. An Anthropic API key profile's has no other token (`ANTHROPIC_AUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`), no
  `ANTHROPIC_BASE_URL` and no `apiKeyHelper`, so its key goes only to Anthropic's API. An AI gateway profile's has no
  key or token but its file's, so none that is exported, or saved by Claude Code's own `/login`, rides along to the
  gateway, nor a claude.ai token. A key or a token named in `~/.claude/settings.json`, or in a folder's own settings,
  isn't used in place of the profile's (since 2026-12-25).
- **Bedrock is ready**, for Claude and Codex alike, when the machine has AWS credentials: `AWS_BEARER_TOKEN_BEDROCK`,
  `AWS_ACCESS_KEY_ID` or `AWS_PROFILE` in the environment, or `~/.aws/credentials` or `~/.aws/config`. An exported
  `ANTHROPIC_API_KEY` isn't one.
- **The window's backend goes**, with Agents: Switch Claude Backend (Subscription / API): no tab follows the window
  any more *(my call)*. Codex's one backend goes too, with its commands: Agents: Switch Codex Backend (ChatGPT / API
  key), Agents: Set OpenAI API Key for Codex… and Agents: Forget the OpenAI API Key for Codex. A key is set with Add
  or Change…, and goes with Remove.

### The profiles there are

- **The company's profile** exists when there is a company file. It is an AI gateway profile with the company's
  gateway: its file, its addresses and its budget ([note 231](231-profiles.gateway-budget.md)). It is named after the
  company file's `name` *(my call: of the file's names, that is the short one)*, and it can't be renamed or removed.
- **The company's sign-in profile** (since 2026-12-19,
  [note 821](821-company.two-claude-profiles.md)) exists when the company file names
  one (`signIn`, with its `email` section): a Claude sign-in profile, id `company-sign-in`, named by `signIn.name`,
  whose account is the company email saved in Get started's email step, never typed in Add. It can't be renamed or
  removed, as the company's can't, nor changed: its Connections row has Sign In alone. Added, it goes just before the
  company's profile, so on a new machine it is first, and new tabs start on it. Its sign-in opens in the company's
  own program where the file names one ([Where a sign-in opens](#where-a-sign-in-opens)), and it may share its
  account with one profile of the user's own (rule 2,
  [The account a sign-in lands on](#the-account-a-sign-in-lands-on)).
- **A fresh install** has only the company's profiles (its gateway's, and its sign-in profile where the file names
  one), or none without a company file. A login already in `~/.claude`, a saved key or AWS credentials don't make one:
  the user adds them.
- **An upgrade** makes the profiles that its tabs and Connect Claude were on, and the one Codex's backend setting
  names (below), and no others: a login no tab used makes none *(my call, from "no personal profile until the user add
  one")*.
  - Each install on the machine does this once, at its first start with profiles. A profile already listed for the
    same way, with the same login, file or key, is reused, not made twice.
  - A window's saved tabs move to profiles at that window's first start. A tab whose way has no profile yet makes it
    then.
  - A tab whose way has nothing to run with (no login, no key) still gets its profile, which shows signed out.
  - The last-used profile is Connect Claude's recorded way, else where the last Claude tab was put.
  - Codex's backend, when it was set (`perch.codex.backend`), makes its profile too, which becomes Codex's last used,
    so new Codex tabs go on where they went.
  - The profile Connect Claude was on is marked as the walkthrough's, so Get started's tick follows it.

  | A tab, or Connect Claude, was on | Its profile |
  |---|---|
  | the company's gateway | the company's |
  | another gateway file | `AI gateway`, on that file |
  | the subscription: its own, the window's, or Connect Claude's | `claude (personal)`, on `~/.claude` (Sean's name) |
  | Connect Claude's Anthropic API key | `Anthropic API key`, on today's key file |
  | Bedrock: its own, or the window's | `Bedrock`, with Connect Claude's profile and region, else the settings' |
  | Codex on ChatGPT | `codex`, on `~/.codex` |
  | Codex on an OpenAI key | `OpenAI API key`, the key moved to its file |
  | Codex on Bedrock | `Codex on Bedrock` |

- **Connect Claude** (Get started's step, its control on the page, and the command) sets up the walkthrough's profile
  *(my call)*. It takes the first of these:
  - for the gateway, with a company file that can be used, the company's: its key, as today;
  - a listed Claude profile of the way picked, on the same login, file, key, or AWS profile and region, so none is made
    twice;
  - the walkthrough's own profile, when it is of that way and not the company's: it is edited to the new choice, and
    its tabs take that up as after Change…;
  - else a new profile of that way, named as in the table above.

  What it set up carries the walkthrough's mark, whoever added it, and becomes Claude's last used (a gateway, where the
  company file names a sign-in profile, only while no Claude profile is: New tabs, below). One profile has the mark at
  a time; the one that had it stays listed, with its login, file or key. The company's Change… on the Connections page
  is Connect Claude, so a key saved there does the same.
- **A tab whose vendor has no profile**, such as a new tab, the installer's first tab (src/firstTab.js), or a
  session reopened from the list: the tab opens with its pill's list open on Add, for that vendor *(my call)*. Add
  offers a login already on the machine, `~/.claude`'s or `~/.codex`'s, so a name is all it takes.

### The footer

```
 Today:     [Codex mark]  sub ▾   usage  index  sub-agents         Design  4.4d 42%  fable 95%
 Proposed:  [company mark]  Acme ▾   usage  index  sub-agents      Design  27.1d 86%
```

- **The mark** is the icon of the tab's profile ([A profile's icon](#a-profiles-icon)): the company's (`icons.claude`)
  on the company's profiles; on another, its way's (Claude's, Codex's or, on Bedrock, the cube) or the one picked on
  its Change…. It stays still while the tab works, when the tab's icon and the working line's move (note 101)
  *(Sean, 2026-12-09)*; until then it moved as they do, whatever the icon. Until 2026-12-06 it was the vendor's mark,
  the company's on the company's profile, and only the company's moved.

  It is a picture only: no tooltip, not in the tab order, and a click opens nothing; the pill has the list *(Sean,
  2026-12-05)*. Until then a click opened the pill's list *(my call)*.
- **The pill** reads the profile's name. A long name is cut short, with the full name in the tooltip. It shows ⚠ when
  the connection has a problem, as `gw ⚠` does today. A tab with no profile reads `no profile`, with no ⚠: having
  none is a state, not a problem.
- **The list** has every profile of both vendors. Each shows its mark and its way in grey; the tab's profile is ticked.
  `＋ Add a profile…` comes after them, and `＋ New group…` last, once two Claude sign-ins can have a label.
  - A group has a row of its own, with its accounts under it, each saying how it stands in place of its way
    ([note 232](232-profiles.groups.md#the-footers-list)).
  - A profile of the other vendor opens a submenu of the models that profile runs, each with its efforts, as Continue
    on… does today. They are asked for as the submenu opens, and until they come it shows `default` alone. Clicking
    the profile's name itself takes the model and effort the tab last had on that profile; else, for Claude, those
    last chosen there in any tab; else the vendor's default *(my call)*. The submenu's `default` is the vendor's
    default. While a turn runs, these are disabled ("Once this turn has ended"), as today.
  - A profile of the same vendor has no submenu. Picked while a turn runs, it applies after the turn, as today. A
    model, an effort or fast mode picked in the meantime is for that profile: until the tab has moved, its process runs
    on as it was (2026-12-24: [note 213](213-agents.quality-and-open-work.md), *Backend-correct tabs*, 8).
  - **Renaming** *(Sean, 2026-12-05)*, on every profile but the company's, as on the Connections page:
    - A ✎ sits right after the name. It shows when the pointer is on the row or the row has the focus. F2 on the
      focused row does the same, as in VS Code's Explorer.
    - The name becomes a text field in its row, the whole name selected, and the list stays open.
    - Enter saves. Escape puts the name back and keeps the list open. A click outside closes the list and keeps the
      old name.
    - As it is typed, a name that can't be used says why under the field: taken (ignoring case), empty, or over 200
      characters. Enter does nothing until it is fixed.
    - Saved, the tabs on the profile stay on it and nothing restarts. The new name shows in the row, the pill, the
      Connections page and other windows. One that can't be saved, because the profiles file can't be written say,
      comes back, and the row says why.
    - It works while a turn runs, as it switches nothing.
  - **Moving** *(Sean, 2026-12-05)*, on every profile, the company's too:
    - A row is dragged up or down, as a tab is in VS Code. Past 4 pixels it is a drag, not a click: the row dims, and a
      line shows where it would land. Let go, it is there, and the list stays open. A press that moves less is a
      click, which picks the profile, as ever.
    - Alt+↑ and Alt+↓ move the focused row one place, as they move a line in the editor. The arrows alone still move
      the focus.
    - `＋ Add a profile…` stays below them: a row let go below it goes last of the profiles.
    - A profile's models don't open while a row is dragged, and any open close. Escape stops the drag: the row stays
      where it was, and the list stays open.
    - Saved, the new order shows in every window's list and on the Connections page, and a new tab with no last-used
      profile takes its vendor's first. Nothing restarts, and the tabs stay on their profiles. A move that can't be
      saved comes back: the list goes back to the order saved, and the row says why.
    - It works while a turn runs, on a row the turn disables too, as it switches nothing.
  - **The plug** at the end of `＋ Add a profile…`'s row opens the Connections page at the tab's profile row, as the
    Sessions view's Connections button opens it for the active tab *(Sean, 2026-12-05)*. It is there while Agentic
    Works' page is.

    ```
       [mark]  Acme                  AI gateway
       [mark]  claude (personal) ✎   Claude sign-in       ← the pointer on this row
     ✓ [mark]  enterprise            Claude sign-in
       [mark]  codex                 ChatGPT sign-in   ›
       ＋ Add a profile…                           [plug]
     after clicking ✎:
       [mark]  [claude (personal)▏]  Claude sign-in
               Enter saves · Escape cancels
     codex dragged up, the pointer on Acme's upper half:
     ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━  ← where it would land
       [mark]  Acme                  AI gateway
       [mark]  claude (personal)     Claude sign-in
     ✓ [mark]  enterprise            Claude sign-in
       [mark]  codex                 ChatGPT sign-in   ›  ← dimmed until let go
       ＋ Add a profile…                           [plug]
    ```
- **The reading on the right** follows the way: a sign-in's own limits, the gateway's budget, or today's cost reading
  for an API key or Bedrock.
- **The usage panel's Backend line** reads `Profile: <name>, <way>`.

### A profile's icon

Proposed 2026-12-05 (What Sean decided); built, 2026-12-06, on branch `works6` from `main` at `1a9191d`, merged locally
into main in `760da70` (2026-12-06) and included in 1.1.38 ([Built](#built)). The README tells it under
[Profiles, in the footer](../../parts/agents/README.md#profiles-in-the-footer). The plan's calls, and the rulings made
while it was built, are under [Build rulings](#build-rulings), "A profile's icon". Until it was built, a tab's mark
followed its vendor: the company's mark on the company's profile, Claude's on any other Claude profile, and Codex's, or
the company's `icons.codex`, on a Codex profile (The footer; note 101). Sean wants the company's mark on a profile of
his own, a Bedrock profile to have a mark of its own that moves while its tab works, and, with many profiles, to tell
them apart by their icons, with more icons to come.

- **Goals.** Sean's Enterprise sign-in shows the company's mark, still and drawn, wherever its tabs' mark shows. A
  Bedrock profile shows the cube, still and turning. Another icon later is one entry and its drawing.
- **Non-goals.** Picking an icon in Add *(Sean: "A")*. Another icon for the company's profile. The vendor's own places,
  the New Claude Tab and New Codex Tab buttons, the + menu and the past-sessions list, which stand for the vendor
  rather than a profile *(my call)*; since 1.1.38 the + menu lists the profiles, each with its icon
  ([note 221](221-tab.new-fork-and-copy.md)), and since 2026-12-27 the past sessions have the vendor's own icon, not the
  company's mark (note 101). An icon from a file of the user's *(my call)*. An icon on the
  Connections page's rows *(my call)*.
- **Anti-goals.** Agentic Works shipping a mark of Claude's, OpenAI's, AWS's or a company's: the vendors' marks still
  come from their installed extensions, the company's from its company file, and Agentic Works ships only drawings of
  its own. An older install losing, or refusing, the profiles list over an icon. A tab restarting, or a turn stopping,
  because its icon changed.
- **The icons**, in the order they are offered *(my call, from Sean's "can we allow using [the company's] icon as
  well?" and "AWS icon, both static/animated for Bedrock profile")*:

  | Icon | Still | While its tab works | Offered when |
  |---|---|---|---|
  | Claude's | Claude Code's own, as today | the splash breathing and fading, as today | Claude Code is installed |
  | Codex's | the company's `icons.codex` where its file has one, else the Codex extension's knot, as today | that mark drawn with `icons.working`, else the knot drawn, as today | either is there |
  | The cube | Agentic Works' own (The cube, below) | turning, pulsing orange | always |
  | The company's | `icons.claude` | the company's drawing, `icons.working`, in step with the company's profile's tabs | the company file has `icons.claude` |

  Where a moving form can't be made, or the company file names no drawing, the tab spins while it works, as today.
- **A profile starts on its way's** *(Sean: "when a new profile is created, it will detect if it's claude, codex or
  bedrock, and default to respective icons")*: Claude's for a Claude sign-in, an AI gateway or an Anthropic API key;
  Codex's for the ChatGPT sign-in or an OpenAI API key; the cube for Bedrock, Claude's or Codex's. The company's
  profile shows the company's mark, as today, and nothing else can be picked for it *(my call: Sean said "user defined
  profiles")*. So does its sign-in profile (note 821).
- **The user can pick another** *(Sean: "the user can still override the profile's icon")*. Any icon fits any profile,
  the other vendor's mark included *(my call)*. Nothing is kept for a profile until one is picked, and picking its way's
  own keeps nothing again, so it goes on following its way: profiles there are now show their ways' icons from the
  first start with this build, a Bedrock one the cube, and a profile whose way Connect Claude changes takes the new
  way's *(my calls)*.
- **An icon that can't be shown** here, because Claude Code or the Codex extension isn't installed, or the company file
  is gone or has no `icons.claude`, shows as its way's; with that missing too, as today: the tab strip's letter, no
  icon on the editor tab, and the spinner while it works. The pick is still kept, and shows again where it can *(my
  call)*.
- **It is changed on Change…** *(Sean: "we will have a page like Add a new profile, where you change the icon"; then,
  of two mockups, "A": on Change… only, not in Add)*. Change… comes to every profile the user added, on its row on the
  Connections page: beside a Claude sign-in's Sign In, beside ChatGPT's Log In and Device Code, and beside Connect
  Claude's control on the walkthrough's *(my call)*. For a sign-in and ChatGPT its details read "Opens this profile's
  name and icon, to change them." ("name, icon and label" for one that can have a label, note 232); for the rest, as
  today. The panel, "Change a Profile", is the name, then an **Icon** row, then the way's form:
  - The row has a tile for each icon offered here, still, its name under it: `Claude`, `Codex`, `Bedrock` (the cube;
    until 2026-12-07 it read `Cube`), and the company file's `name` for the company's. The way's own also reads `default`. The profile's icon is the one picked. The row
    is a radio group, the arrows moving the pick, as in any.
  - A sign-in's form is a line, its account fixed: "Claude sign-in, as <account>. To sign in as another account, remove
    the profile and add it again." ChatGPT's: "ChatGPT sign-in." Changing the account is still Remove, then Add.
  - On the walkthrough's, the way's form is a line too: "Its way is changed with Connect Claude, on its row." *(my
    call: Connect Claude's save also keeps terminal `claude` in step, which this panel's doesn't)*.
  - A Save that changes only the name or the icon keeps them at once and checks nothing, as Rename does: `Saved
    <name>.` One that changes the way's settings (a key typed, a gateway's address or models, Bedrock's AWS profile or
    region), or changes nothing at all, checks them as today, and keeps the name and the icon with them or not at all
    *(my call: a failed check stops a Save today, Save anyway being offered for some answers only, so it would hold up
    a new icon)*. Where the way's form is a line (a sign-in's, ChatGPT's, the walkthrough's), Save checks nothing.
  - The icon is written only when it was picked in this panel, so a Save that only renames leaves a pick this install
    can't show as it is *(my call)*. Picking the way's own deletes the profile's entry, a write as any.
  - Save writes the list first, then the icon. When the list can't be written, or a check stops the Save, nothing is
    kept, the icon neither, and the panel says why, as today; so too for a profile removed meanwhile, or a check that
    answers after the panel has closed. When only the icon can't be written, the rest stays saved, the panel says
    `Saved <name>, but its icon could not be kept: <why>.`, and its tabs keep the icon they show.
- **Where it shows** *(my call; Sean: "looks good")*: the tab's icon on its editor tab, its badge in the sidebar's tab
  strip, the footer's mark, the head of the working line, and the profile's row in the pill's list. Since 1.1.38 its
  row in the "+" list too (note 221), and since 2026-12-28 the button that opens the Claude chat of a Teams chat, a
  ticket or another item, for the profile a new chat would open on ([note 224](224-tab.open-chat.md)).
  - While the tab works, the editor tab and the working line show it moving. The footer's mark did too, for every icon
    *(my call: one rule)*, until 2026-12-09; it stays still since *(Sean)*. The tab strip keeps the still icon, with
    its pulsing dot, and the list's rows are still.
  - In step: a window's editor tabs on one icon move together. A tab's editor tab and its page are pictures VS Code
    runs apart, so for an icon that is one file for every tab (Claude's splash, the cube) the two can be apart by part
    of a turn *(my call: they are far apart on screen, and keeping them together would start every turning tab over
    whenever one starts)*. The company's drawing and Codex's knot start over together at each start, as today.
  - A change shows at once, in every window, on the profile's tabs and in every list, mid-turn too. Nothing restarts,
    and no turn stops *(my call: as a switch already shows at once in a tab's icon)*.
- **Where it is kept** *(my call; Sean: "looks good")*: in a file of its own beside the list,
  `~/.config/agentic-works/profile-icons.json`, by profile id, as an account is in `profile-accounts.json`. Installs
  1.1.34 to 1.1.37 write `profiles.json` with only the fields they know, and would refuse a list of a new `version`, so
  the list keeps its shape. Every window watches the file, as it watches the list.
  - An entry names one icon. One this install doesn't know, from a later build, shows as its way's, and is kept as it
    is.
  - A file there that can't be read is never written over. A window keeps the icons it last read from it, as it keeps
    the list; one that starts while it can't be read shows the ways' icons.
  - Two windows writing it in the same instant can lose one's pick, as for the list and the accounts file *(known
    gap)*.
  - Remove deletes the profile's entry. One left behind does nothing.
  - An install without this shows the icons it showed before, so two installs side by side can differ *(known gap)*.
- **The cube** *(Sean, of a picture of a cube in outline: "with no color, just black and white, similar to [the
  company's] or codex icons, and maybe rotating with color pulsating?"; then, of four mockups, "c": it turns and pulses
  orange)*: Agentic Works' own drawing of a cube in outline, seen from above, its top face showing.
  - Still: its nearest upright edge in the middle, so it is symmetric. Lines 1.5 wide on a 24 square, round at their
    ends and joins, nothing filled, in VS Code's icon grey, `#424242` for a light theme and `#c5c5c5` for a dark one, as
    the other tabs' icons are.
  - While its tab works: a quarter turn about its upright axis every 1.2 seconds, always the same way. A quarter turn
    ends on the picture it starts from, so it turns without a seam. With each quarter turn its lines go from the grey to
    orange, `#ff9900`, and back, easing in and out (a Bézier of 0.42, 0, 0.58, 1), fullest halfway.
  - Drawn as the mockup was: half its width 6, its middle at 12, seen from an elevation of atan(1/√2), about 35.3°. Each
    frame is the outline, a hexagon, and the three edges from the near top corner. Frames are every 2.5° from 45° to
    135°, with two a hair either side of 90°, where two corners are equally near and swap, so the turn doesn't jump
    there.
  - It ships with Agentic Works: a still and a moving file for each kind of theme. Every tab showing it shows that one
    file, so a window's tabs turn in step, and a tab that starts working joins in where the others are *(my call, as
    Claude's splash does: the cube has no first stroke to begin with)*.
- **More icons** come later *(Sean: "i intend to provide more icons later")*. Each is one entry in one list (its name,
  its still and moving files for each kind of theme, and when it is offered), so adding one is that entry and its
  drawing. Each is a drawing of Agentic Works' own, as the cube is.

### Switching

- **Same vendor:** `setProfile` (src/extension.js). After the turn the process ends, and the next message resumes the
  session on the new profile. A Claude tab takes the model and effort it last had on that profile, else those last
  chosen there in any tab, else the profile's default *(my call; today it is per backend)*. A Codex tab keeps its own:
  every Codex profile runs Codex's one model list. Its note: "This tab is on <profile> from the next message; the
  conversation continues, the prompt cache starts over." While the move waits for a turn, picking the profile the tab
  runs on calls it off, and the tab says it stays.
- **By itself:** a tab that follows a group of Claude sign-ins moves among them with no pick, at a limit and as it sends
  a message, and keeps its model and effort ([note 232](232-profiles.groups.md#which-account-a-message-goes-to)).
- **Between two Claude sign-ins:** the conversations are shared (below), so the new account resumes the same session.
  If its org refuses another account's session, the tab resumes the session as a fork: a copy, under the new account.
  - It says so: "<profile> can't continue another account's conversation, so this tab continues a copy of it."
  - The message is sent again, to the copy, by itself. The original stays as it was. Messages queued behind it go
    back in the box.
  - The copy is the tab's conversation from then on. Its name goes with it. What pointed at the original (an item's
    chat, a merged PR's note) finds the tab, and an item reopened after the tab is closed resumes the copy.
  - If the copy is refused too, the tab says so, and the message goes back in the box *(my call)*.
- **Other vendor:** [note 222](222-tab.switching-vendors.md)'s hand-off, run with the new profile's settings.
- **Where a thread can't cross**, the tab hands the conversation over as text, as between vendors, instead of starting
  empty, as note 222 proposed *(my call)*. That happens to Codex between OpenAI and Bedrock, or when the provider
  refuses the thread's encrypted reasoning (`crossOver` and `crossRefused`, src/extension.js). It is still a
  same-vendor pick: no model submenu, and after the turn. The thread goes over whole, with the hand-offs it got, so
  nothing said in the tab is dropped; what doesn't fit goes in a file of its own, as note 222's hand-off does.
- **Back to an earlier segment** (note 222's Claude → Codex → Claude) resumes that segment on the profile picked now,
  with the rules above: a Claude segment as a same-vendor switch, a copy if refused; a Codex segment on another
  provider gets the conversation as text *(my call)*.
- **The new profile isn't signed in** (no login, or one expired or refused) at the next message: the message waits,
  and the tab says so with that profile's Sign In, as a message on the subscription waits for Log in to Claude today.
  The message goes back in the box; when the login lands, Perch says so, and the user sends it again *(my call)*.
- **The tab's profile is gone** (removed in another window): the next message waits, and the pill's list opens *(my
  call)*. While the profiles file can't be read, every profile reads as gone: the note says the file can't be read,
  with its path, and nothing opens.
- **Resuming elsewhere.** A session reopened from the sessions list onto a profile whose org refuses it continues as a
  copy too. A headless run into a session is never forked: if refused, it is skipped and logged *(my call: a note put
  in a copy would be lost)*.
  - A tab's topic is asked on the tab's profile.
  - A merged PR's note goes into its tab, when one is open, with the tab's next message. With none open, a headless
    run takes it, on the Claude profile last used, else on the machine's own settings.

### New tabs

With [note 221](221-tab.new-fork-and-copy.md), "+" opens a list like the footer's, to pick a new tab's profile, model
and effort. The ⋯ menu's and the Command Palette's New Claude Tab and New Codex Tab start as below.

- **New Claude Tab** starts on the Claude profile last used, and **New Codex Tab** on the Codex profile last used.
  "Last used" means the profile of the last message sent, in any window *(my call, from "the last one the user was
  using")*. With none noted, a new tab takes its vendor's first profile in the list's order, the user's (The footer).
- **While no Claude profile is noted** as last used (a message, Connect Claude and the upgrade note one), a new Claude
  tab goes first where it went before profiles: Connect Claude's way, else an earlier build's choice of the gateway
  for new tabs, else the gateway when `agents.claude.defaultBackend` names it.
- **The walkthrough.** Its Connect Claude step makes its profile the last used, so new Claude tabs start there: on a
  company install, on the company's gateway. Since 2026-12-19, with a company file that names a sign-in profile, Get
  started's sign-in step makes that profile the last used once its sign-in passes, and a gateway key saved makes the
  company's the last used only while no Claude profile is (note 821).
- **The installer's first tab** opens on Claude's profile last used (else its first listed) when it can start now;
  else on Codex's, when that can; else it is a Claude tab with no profile, its list open on Add. Nothing else counts:
  not a key in the environment, a gateway file no profile uses, or `agents.claude.defaultBackend`. On a fresh company
  install whose gateway has no key yet, the first tab is the last kind; and so it is where the company file names a
  sign-in profile, once the gateway's key file is written too, while that profile, the one new tabs start on, is signed
  out ([note 821](821-company.two-claude-profiles.md#known-limits), *An installer's
  first tab*). It doesn't move once Connect Claude has run: its next message opens the list.

### Adding a profile

- **Where.** `＋ Add a profile…`, in the pill's list and on the Connections page, opens Connect Claude's panel
  (src/connectClaude.js) as "Add a Profile" *(my call: one panel, already tested)*.
  - The pill's was `＋ Add your own…` until 2026-12-23, which doesn't say what it adds. It has the page's name now *(my
    suggestion, once he had found that name confusing in the "+" list; Sean, 2026-12-23: "yes"; built on plus-no-add,
    merged locally into main in `f5a9dec2` and included in 1.1.57)*.
  - The "+" list had one too, from 1.1.38 until 2026-12-23 ([note 221](221-tab.new-fork-and-copy.md#the-list)).
- **The panel** asks for a name first, then the way: Claude's ways, then Codex's, whichever tab it was opened from.
  Each has today's form and check. ChatGPT sign-in is offered only while no profile has it. Codex on Bedrock is
  checked for AWS credentials on this machine (an exported Anthropic API key isn't one).
- **Saved** when its check passes, or, for a sign-in, when Sign In… is pressed. Closing the panel before then saves
  nothing. Where a check can't tell (a gateway's unexpected answer, no AWS CLI, no AWS credentials for Codex), Save
  anyway saves it unchecked.
- **A Claude sign-in's Sign In…** makes the profile's folder, then opens a terminal running `claude auth login` with
  `CLAUDE_CONFIG_DIR` set to it, as the profile's process gets it. On Linux and macOS the line typed into the shell
  carries that environment itself (through `/usr/bin/env`), so what the shell's startup files export, or a tmux server
  holds, can't sign another folder in. The browser does the rest, SSO included.
  - Agentic Works waits for the login, as Log in to Claude does, and reads the account's email from the folder's
    `.claude.json`.
  - If the terminal is closed with no login, the wait runs out, or Claude Code refuses the sign-in (a company's managed
    settings forcing its org, say), the profile stays, signed out, with Sign In on its Connections row. The terminal
    shows Claude Code's own words.
  - One sign-in waits at a time, as today; another Sign In meanwhile says so.
  - The panel asks for the account's email first, and the login has to land on it, on an account no other profile
    has: [The account a sign-in lands on](#the-account-a-sign-in-lands-on). Until 2026-12-05 an account that another
    profile already signed in with was allowed, and nothing special happened.
- **Which tab moves.** A profile added from a tab's pill: that tab moves to it once it's connected, as if picked. A
  profile added from the page: no tab moves *(my call)*.
  - Connected means: a key, gateway or Bedrock profile once its check has passed; ChatGPT once its login is there; a
    Claude sign-in once its login lands, or at once with Use This Login. A sign-in whose wait runs out moves no tab.
  - Saved anyway, a profile moves no tab: the panel says the tab stays until the profile is picked in its footer.
  - A tab working on a turn moves after it within its vendor. To the other vendor it stays, and says to pick the
    profile once the turn has ended.
  - An Add does what it was started for, though the panel turns to another Add while its sign-in waits.
- **Change…** opens the same panel, titled "Change a Profile", on one profile's form: its name and way filled in, the
  way fixed. It is there for a gateway, a key, and Bedrock, Claude's or Codex's. Saved, a change to what a Claude
  process starts with (the gateway, the key, Bedrock's settings) restarts the tabs on the profile, after a turn that
  runs; the conversation goes on. A key typed there goes in the profile's key file; a profile with none gets one of
  its own. The company's profile has Connect Claude's form instead. Since 2026-12-06 Change… is on every profile the
  user added, with an Icon row; a sign-in's, ChatGPT's and the walkthrough's show a line in place of a form, so only
  their name and icon change there ([A profile's icon](#a-profiles-icon)), and a Claude sign-in's label
  ([note 232](232-profiles.groups.md)). Until then a sign-in and ChatGPT had only their Sign In and Log In.

### A sign-in profile's folder

- **Which folder.** The first Claude sign-in profile runs from `~/.claude`: the upgrade's `claude (personal)`, or the
  first one added while no profile uses `~/.claude`. If `~/.claude` already holds a login, Add says whose, and offers to
  use it, or to sign in in a folder of its own, so `~/.claude`'s login is never replaced *(my call)*. It holds one when
  its login reads, or when `~/.claude.json` names an account (on macOS the read fails while the Keychain is locked).
  Every other Claude sign-in profile gets `~/.config/agentic-works/profiles/<id>/claude/`. The company's sign-in
  profile's folder is chosen by that rule when it is added, never taking a login it finds in `~/.claude`, and is then
  kept: it can't be removed and added again. Coming back after a company file without it, it takes the folder it had
  (note 821).
- **Shared by links.** That folder shares everything in `~/.claude` through symbolic links, except what is the
  account's, which is its own: its login (`.credentials.json`), its `.claude.json`, and the other own entries under
  [Build rulings](#build-rulings) (tokens, the organization's settings, the account's caches, live sessions, locks,
  telemetry). Shared:
  - CLAUDE.md, and settings.json with its hooks and permissions;
  - skills, agents, commands and plugins;
  - the conversations (`projects/`), file history, todos and history.

  Something new in `~/.claude` is linked at the next start of a tab on the profile *(my suggestion, agreed)*.
- **The profile's `.claude.json`** is its own, since it holds the account. At each start, Agentic Works copies into it
  what the user set up in `~/.claude.json`, never the account *(my call: Claude Code keeps both in one file)*:
  - the MCP servers, user scope and local scope;
  - each project's trust and allowed tools.
- **MCP servers that sign in with OAuth.** Claude Code keeps those sign-ins with its login (the build confirmed this,
  under [Build rulings](#build-rulings)), so a new profile starts with them signed out. They are signed in again under
  it, when Claude Code asks. Agentic Works doesn't copy them *(my call: they are in the login's file)*.
- **On macOS** Claude Code keeps each folder's login in a Keychain entry named after the folder, so nothing changes
  there.

### The account a sign-in lands on

Added 2026-12-05 (What Sean decided). Claude Code's sign-in opens claude.ai in the browser profile used last, and
claude.ai approves the account already signed in there; it shows a login page only when none is. So the login that
comes back can be any account that browser profile holds. These rules catch it after it lands. Since 2026-12-18 a
sign-in opens, where it can, in the browser profile of the account it is for, or where no account is signed in
([Where a sign-in opens](#where-a-sign-in-opens)); these rules still check every login that lands. The README tells it
under [Profiles, in the footer](../../parts/agents/README.md#profiles-in-the-footer). The rulings made while it was
built (2026-12-05) are in place below, each marked *(build ruling)*.

- **A sign-in profile names its account.** Add a Profile's Claude sign-in asks for an **Account email** beside the
  name. Sign In… needs it, and it is checked to look like an email. Use This Login doesn't ask: the profile takes the
  account `~/.claude` holds, checked against the other profiles as a landed login is (rule 2 below). The email is
  not a login, and nothing secret. The company's sign-in profile's account is the company email Get started saved,
  and follows it; with none saved, its Sign In opens nothing and says so (note 821).
  - Sign In… keeps the email once the profile is saved and before the terminal opens, so the sign-in is checked
    against it. If it can't be written, the profile is taken off the list again and the panel says why: a profile
    without its account would sign in unchecked by rule 1 *(build ruling)*.
  - Use This Login, passing, keeps the account `~/.claude` names, with its ids, as a passing sign-in does; when
    `~/.claude.json` names none, the profile takes it at its first reading (Profiles from before 2026-12-05, below).
    Refused, nothing is saved, and the panel says so in its own words, since nothing was signed in: "~/.claude is
    signed in as ops@acme.example, which Acme Enterprise already uses, so it can't be added as Personal." *(build
    ruling)*.
- **Where it is kept.** In a file of its own beside the list, `~/.config/agentic-works/profile-accounts.json`, by
  profile id, not in `profiles.json` *(my call)*. An older install that writes the list keeps only the fields it
  knows, and would drop an account kept there; the profile would then take whatever its folder holds as its account,
  which defeats the check. A newer install's list stays readable to an older one, so no version change. Remove deletes
  the profile's entry.
- **An account** is a login in an organization: the account id and the organization id from `oauthAccount` in the
  folder's `.claude.json`, with the email. One email can be in two organizations, a personal plan and a company's
  Enterprise seat, say, and those are two accounts, so two profiles on one email are allowed *(my call)*. The kept
  account is the email; the ids are recorded with it from the first login that lands and passes.
- **Every sign-in is given it.** Sign In… on the panel, Sign In on a Connections row, a tab's Sign In, the footer's
  Log In and Log in to Claude, on a profile with an account, all run `claude auth login --email <account>`.
  claude.ai's login page, when it shows, then comes up with the email filled in. It changes nothing when the browser
  is already signed in. Connect Claude's own subscription Log In, and the footer's Log In under a tab with no sign-in
  profile, sign `~/.claude` in for the sign-in profile Connect Claude sets up there (`claude (personal)`, reused or
  made), so they are given that profile's account when it has one, and the login that lands is checked as that
  profile's. A refusal there is said in Connect Claude's panel, or as a warning, and nothing is connected or saved; with
  no such profile made yet, the login is checked against the other profiles only (rule 2), and none is made. Until the
  final review this was ruled the other way, as if they signed in for no profile; they don't *(build ruling, reversed
  in the final review)*.
  - With `~/.claude` signed in already, Connect Claude's Log In connects at once, as before, unless that login's
    account is another profile's (rule 2, as Use This Login checks it). Connected so, the profile it sets up would be
    on that account: one made for it takes it at its first reading. A sign-in opens instead, as when signed out, for
    another account to land in its place, and the panel says why: "~/.claude is signed in as ops@acme.example, which
    Acme Enterprise already uses. Sign in as another account in the terminal that opened; this panel notes it when you
    are done." It is the press a refusal there asks for, after logging out in the browser *(merge ruling)*.
  - Since 2026-12-18 that login is also checked against the account kept for the profile set up (rule 1), as a landed
    login is: a login refused there stays in `~/.claude`, which is never signed out, so Log In, and Log In in a
    Private Window, would otherwise connect the refused account. A sign-in opens instead: "~/.claude is signed in as
    other@example.com, not me@example.com. Sign in as me@example.com in the terminal that opened; this panel notes it
    when you are done." *(my call, from the final review of Where a sign-in opens)*
- **The landed login is checked.** Once a sign-in's login lands (a login there that wasn't there before, as today),
  Agentic Works reads `.claude.json`'s `oauthAccount`, once that file has been written at or after the login: Claude
  Code writes the login first and the account a moment later. It waits up to 30 seconds *(my call)*.
  - "After the login" is after the landed `.credentials.json`'s own time, on the file system's clock, not after the
    terminal opened: a start of another tab rewriting the old account into `.claude.json` meanwhile would otherwise
    read as the landed account, and refuse, and sign out, a right login. Where there is no such file (macOS keeps the
    login in the Keychain), it is the time the login was seen, less one poll *(build ruling)*.
  - So that nothing else writes it meanwhile, a start doesn't copy `~/.claude.json`'s servers and trust into a
    folder's `.claude.json` while that folder's sign-in waits or its account is being checked; the next start does
    *(build ruling)*.
  - The folder's usage reading, which its row on the Connections page goes by, is asked as the login lands, whether or
    not a tab is on the profile, and again once a refused login has been signed out, so that the row doesn't say
    connected on the refused login's reading *(2026-12-24, built on works9, merged locally into main in `ab62ebfd` and
    included in 1.1.57)*.

  The login is wrong when:
  1. its email isn't the profile's account (compared ignoring case), or, the ids being recorded, its account or
     organization id isn't the recorded one; or
  2. another Claude sign-in profile has the same account (account and organization ids): the account that profile
     names with its ids, or, for one that names none yet or only its email, the account its folder's login is for.
     That folder counts only while it holds a login: a signed-out folder's `.claude.json` may still name the account
     it had *(build ruling)*. Since 2026-12-19 one pair may share an account: the company's sign-in profile and a
     profile of the user's own ([note 821](821-company.two-claude-profiles.md)). The
     other of the pair doesn't refuse a login that rule 1 accepts for the profile signing in, which must have an
     account email kept that the login matches; otherwise rule 2 refuses it as above, as it does for any other two.
- **An account that can't be read** (the file isn't written in time, can't be read, or names no account): the login is
  not counted, and not signed out, since it may be right. The profile reads as on an unconfirmed account, like signed
  out, and doesn't run, even when its folder names its own account: its tabs' messages wait with Sign In, the footer
  reads `log in`, and the panel or row says the account couldn't be confirmed, with Sign In *(my call)*. A sign-in that
  passes settles it, and a new sign-in opening clears it to plain signed out *(final review)*.
- **A wrong login is refused.**
  - Refused by rule 1 in a folder of its own, it is signed out at once with Claude Code's own sign-out for that folder,
    as Remove does (`logoutRun`), so no process runs on it. If the sign-out fails, runs out of time, or the folder is a
    link (never signed out through), the login stays, and the profile reads as on the wrong account (below).
  - Refused by rule 2, it is left in place, not signed out, until the scope of `claude auth logout` at Anthropic is
    checked live (below): a rule-2 sign-out happens just when another profile is on that account, and a sign-out wider
    than the folder would end that profile's login too. The profile reads as on the wrong account *(final review
    ruling)*. The cost: a duplicate login stays on disk, never run, until Sign In or Remove.
  - In `~/.claude` it is left in place, since terminal `claude` uses it and Agentic Works never signs `~/.claude` out;
    the profile reads as on the wrong account.
  - A refused login left in place, either way, is recorded in the profile's entry in `profile-accounts.json` as
    `refused`, the account and organization ids it is on, whichever rule refused it. Rule 1 alone can't see a rule-2
    refusal at a reading, so without it such a profile would read signed in. A sign-in of the profile that passes
    writes its entry anew, without it *(build ruling)*.
  - The profile stays, signed out or on the wrong account, and doesn't run. No tab moves to it, and its Sign In stays
    offered. A profile that was signed in before, to its own account, is no longer on it: that login was replaced when
    the wrong one landed.
  - A profile removed while its sign-in waited is neither signed out (its folder is Remove's), nor kept for, nor told
    *(build ruling)*.
  - The panel, or the row, says what landed and what to do: which account it landed on, and the profile that has it
    (rule 2) or the account the profile wants (rule 1); that claude.ai in the browser is signed in as that account;
    and to log out there, or switch to the profile's account, then press Sign In again. Example: "The sign-in landed
    on ops@acme.example, which Acme Enterprise already uses, so Personal stays signed out. claude.ai in your browser
    is signed in as that account: log out there, or sign in as me@example.com, then press Sign In again." A rule-1
    refusal adds, since the account kept may be the mistake: " If me@example.com isn't this profile's account, remove
    the profile and add it again." *(final review)*. The company's sign-in profile can't be removed, and its account is
    the email Get started saved, so its refusal adds in its place " If <email> isn't your company email, change it in
    Get started's email step." (note 821).
  - The Add panel and Connect Claude's panel say it in the panel. A sign-in started from a tab, the footer or a row
    says it as a warning, "Perch: " and the sentence, as the success message is said; never both *(final review)*.
  - That sentence, or the one for an account not read in time, is kept for the row and the panel, and is the reason a
    tab's held message gives while the profile is signed out. It shows only while the profile reads signed out or on
    the wrong account, and goes once a new sign-in of it has opened, or one passes: a stale refusal under a working
    profile would mislead *(build ruling)*.
- **A profile on the wrong account doesn't run.** Whenever a profile's login is read (a start, the meter, the
  Connections page), a folder whose account isn't the profile's, or is the account it was refused on, reads as on the
  wrong account: like signed out, its tabs' messages wait with Sign In, and the footer reads `log in`. The row says
  `Signed in as <other>, not <account>.`; on a refused account that matches the profile's own email (or with none
  kept), `Signed in as <other>, which <profile> already uses.`, naming the profile that keeps that account, else
  `Signed in as <other>, another profile's account.` *(build ruling)*. This covers `~/.claude`, a sign-out that
  failed, a link, and a login changed outside Agentic Works (terminal `claude /login` in that folder). Rule 2 is
  checked only as a login lands, not at every reading; at a reading it shows only through the recorded `refused`.
- **Profiles from before 2026-12-05** have no account. Each takes, once, the account its folder's login is for at its
  first reading; one with no login gets it at its next sign-in, from the login that lands, which is checked against
  the other profiles only (rule 2). Two found on the same account then are left as they are *(my call)*; the next
  sign-in of either is checked as above.
  - It takes only an account written at or after its login, as a landed login's is read: an older `.claude.json` may
    still name the account before it. It skips the account it was refused on (keeping `refused` in what it writes), a
    folder whose `.claude.json` names an account with no login there, a folder whose sign-in waits or is being
    checked, and a profile whose last sign-in's refusal still stands. Adopting a refused or stale account would bless
    the wrong one *(build ruling)*.
  - On macOS, with the login in the Keychain and no `.credentials.json` to date it, that test effectively never
    passes, so an older profile there gets its account at its next sign-in. Until then rule 1 doesn't protect it;
    rule 2 still does *(build ruling)*. The profile that led to this was signed in again to its own account the same
  day, before any of it was built, so none of Sean's profiles share an account.
- **Changing the account** is Remove, then Add *(my call)*: Rename keeps the account, and so does a sign-in profile's
  Change…, which says so ([A profile's icon](#a-profiles-icon)). Until 2026-12-06 a sign-in profile had no Change….
- **Not covered:** Codex's ChatGPT sign-in (one profile only), and gateway, key and Bedrock profiles, which have no
  browser sign-in.
- **The plan's rulings** (2026-12-05): when both rules hold, the refusal names the other profile (rule 2). The
  panel's words: `An account email is needed.`; `That doesn't look like an email.`; for an account not read in
  time, `Signed in, but the account couldn't be confirmed, so <name> stays signed out. Press Sign In again.`; a
  signed-out row with an account reads `Signed out (<account>).` The field is `Account email`, its placeholder
  `you@example.com`. The email is kept as typed, trimmed.
- **Left to check live,** with real accounts: that `claude auth logout` in one folder ends that folder's login only,
  and never another profile's login to the same account; and that `--email` fills claude.ai's login page. The first
  gates turning a rule-2 refusal's sign-out back on: until it is checked, rule 2 records `refused` and signs nothing
  out *(final review ruling)*.
- **Known gaps, left as they are** (2026-12-05):
  - A process already running isn't checked again when a refused login lands in its folder: one signed out (rule 1,
    a folder of its own) loses it, but after any refused login left in place (`~/.claude`, rule 2, a link, a sign-out
    that failed) a running tab goes on sending on the refused account until it restarts.
  - Another window's start can still rewrite a folder's `.claude.json` while this window checks a login landing
    there: a start leaves it alone only in the window doing the check. An old account written after the login could be
    read as the landed one, and refuse a right login.
  - Two windows writing `profile-accounts.json` at the same moment can drop one's entry: a typed email lost leaves
    that profile unchecked by rule 1 until its next sign-in. There is no lock across windows.
  - If Claude Code rewrote `.claude.json` before `.credentials.json` on a re-sign-in to the same account, the account
    would read as unconfirmed (not signed out) instead of passing; on macOS an old account written within the one
    poll before the login was seen could still count.
  - A refusal of a sign-in Connect Claude's panel started is said only in that panel: closed, or turned to Add's form,
    while the sign-in waits, nothing says it. A warning then would *(final review, minor)*.
  - A rule-2 refusal, and any in `~/.claude`, says the profile "stays signed out", though its login is left in place:
    "won't use it" would be truer *(final review, minor)*.

### Where a sign-in opens

Added 2026-12-18 (What Sean decided). The rules above catch a wrong login once it lands. This keeps most of them from
landing: where it can, Agentic Works opens Claude Code's sign-in page itself, in the browser profile signed in to the
account the sign-in is for, else in a private window, where no account is signed in to claude.ai. The rules still check
every login that lands.

- **Which sign-ins.** Every sign-in that names an account: Sign In… in the Add panel, Sign In on a Connections row, a
  tab's Sign In, the footer's Log In, and Connect Claude's Log In for a profile with an account. One that names none
  opens as before, unless it is a private window's sign-in (below).
- **The company's sign-in profile** (since 2026-12-19,
  [note 821](821-company.two-claude-profiles.md)). With the company file's
  `signIn.browserCommand`, its page goes to that program, not a browser, wherever a page can be handed over, even with
  no browser here to steer to. The program opens it in the browser where the company's other sign-ins are, and gives
  back the callback's address, which the window requests itself, as the browser would have; its window closed ends
  the sign-in. Where it doesn't open the page, the page opens as below, with a notice saying why. Its Sign In in a
  Private Window opens as below, never in the program.
- **The page, handed over.** Claude Code opens its sign-in page with the program `BROWSER` names, when that is set,
  passing the page's address as its one argument. A path with a space in it works; a program with words after it
  doesn't (checked with Claude Code 2.1.352). A sign-in that is steered runs with `BROWSER` set to a script made for
  that sign-in, in a folder of its own that only the user can read, under the extension's storage folder rather than the
  system's temporary folder, which may not allow running programs *(my call)*. The script writes the address there and
  ends. The window that started the sign-in reads it, opens it, and deletes the folder when the sign-in is over; a
  folder left by a window that closed meanwhile goes at a later sign-in, once it is a day old.
  - `BROWSER` is on the typed line only. The terminal's own environment doesn't get it, since its shell outlives the
    sign-in and a later program run there would hand its page to a script no one reads *(my call)*.
  - An address that isn't an https page of claude.ai, claude.com or anthropic.com isn't opened. The terminal still
    shows its link, and the notice of a sign-in opened as before names the account *(my call)*.
  - No page handed over within 15 seconds (a Claude Code that doesn't use `BROWSER`, say, or a script that couldn't
    run): the notice of a sign-in opened as before, once, and the output says why. A page that comes later is still
    opened *(my call)*.
  - A browser that can't be told, or no folder to be had for the script, and the sign-in opens as before, with that
    notice; the output says why *(my call)*.
  - One sign-in at a time still: any sign-in pressed while the first asks which browser to open is told one is
    waiting, as while its terminal is open: a tab's or a row's Sign In, the footer's Log In, the Add panel's Sign In…
    (nothing is saved) and its Sign In in a Private Window, and Connect Claude's Log In. A Remove of that profile
    meanwhile, or a window closed meanwhile, opens no terminal after *(my call)*.
- **Which browser.** The one the system opens https pages with.
  - On Linux, the handler of `x-scheme-handler/https` (`xdg-mime`, else `xdg-settings`), run as its desktop file's
    `Exec` says.
  - On macOS, LaunchServices' https handler (Safari when none is set), run with `open -n -b <bundle id> --args`.
  - Steered: Chrome, Chromium, Edge and Brave, on Linux as a package, a snap or a Flatpak, and on macOS. Firefox is
    steered on Linux only, and only to a private window, since its profiles have no account to match. Other release
    channels (Beta, Dev, Canary) and other browsers open as before *(my call)*.
- **Which window.**
  1. The browser profile signed in to the account's email, compared ignoring case. That is the profile whose account in
     the browser's `Local State` (`profile.info_cache`, its `user_name`) is that email, opened with
     `--profile-directory`. claude.ai there is most likely signed in as that account, or shows its login page with that
     account's Google sign-in at hand.
  2. Else a private window: incognito in Chrome and Chromium and a private window in Brave (`--incognito`), InPrivate in
     Edge (`--inprivate`), a private window in Firefox (`--private-window`). No account is signed in to claude.ai there,
     so its login page shows, the email filled in.
- **Where it isn't steered, it opens as before:** Claude Code opens it. That is so on Windows *(my call)*; in a remote
  window, where the browser isn't on the machine the sign-in runs on; on Linux with no display; in Safari or any other
  browser; and when the browser can't be told. VS Code in a browser (`code serve-web` on a tablet, say) was one of these
  until 2026-12-28, and has [a way of its own](#a-sign-in-in-a-browser-window) since.
- **It says where it opened** *(my wording)*.
  - Steered to a profile: "Perch: the sign-in opened in Chrome's Personal profile. Sign in there as me@example.com."
  - Steered to a private window: "Perch: the sign-in opened in a Chrome incognito window, where no account is signed
    in. Sign in there as me@example.com."
  - Opened as before: "Perch: sign in as me@example.com. If claude.ai in your browser is signed in as another account,
    log out there first, or open the link the terminal shows in a private window."
  - Given to the company's program (note 821): "Perch: the sign-in opened in your company's sign-in window. Sign in
    there as me@example.com."
- **A browser that doesn't start** (its program isn't there, or it ends with an error within a moment) leaves the page
  to the system, opened as VS Code opens a link, with the opened-as-before notice *(my call)*.
- **Still on the wrong account.** A refused sign-in, where a private window can be opened, offers **Sign In in a
  Private Window**. It is a button on the warning that says the refusal, beside the verdict in the Add panel, and, as
  **Log In in a Private Window**, beside the verdict in Connect Claude's panel and in Agentic Works' own Connect Claude
  controls (Get started, the Connections page). It runs that sign-in again, in a private window whichever profile
  matches. It is offered for every refusal, of a sign-in that named an account or not, but not for an account that
  couldn't be read *(my call)*.
  - In the Add panel it is for the profile that was refused, once, and in the form it was offered in: a panel turned to
    another Add or a Change… drops it, the button with it, as does another Add pressed in that form (Sign In… again, Use
    This Login, another way). Pressed while another sign-in waits, the panel says so and offers it again; for a
    profile removed meanwhile, the panel says it is no longer listed; one that fails is said under Sign In…
    *(my calls)*.
  - The warning's button, pressed once its profile is removed, says the profile is no longer listed and opens nothing.
    Pressed after the profile has had another sign-in, it opens one all the same, which can be closed: a sign-in
    opened and closed unfinished since ends the refusal too, and the retry is still wanted then *(my calls)*.
- **Left to check live:** a steered sign-in in Chrome on Linux, both to a matching profile and to incognito; Firefox's
  private window; every macOS path; Edge and Brave. And these, which the build can't tell:
  - Incognito or InPrivate turned off by policy (a company's, often): Chrome then ignores `--incognito` and opens the
    page in the profile used last, the first failure again, under a notice that says no account is signed in there.
    No policy is read: neither the machine's, in its policy files, nor a profile's own, pushed with its account.
  - A private window already open and signed in to claude.ai: private windows share one session while any is open,
    so the private window's sign-in lands on that account, until those windows are closed or logged out.
  - A page handed to a browser already running: the program ends at once, as it passes the page on. An older Chromium
    that ends with an error then would have the page opened a second time, by VS Code.
  - An older `claude` set in `agents.claude.executable`, which may not use `BROWSER` (covered by the 15-second notice).

### A sign-in in a browser window

Added 2026-12-28 (What Sean decided). With VS Code in a browser, Agentic Works runs on a server, and the browser is on
the person's own computer. The page Claude Code opens comes back to `localhost`, which is then the wrong machine. Claude
Code also writes a link, meant for a browser on another computer: its page ends with a code to paste back. In such a
window Agentic Works runs the sign-in without a terminal, opens that page in the person's browser, and asks for the
code.

- **Where.** With VS Code in a browser (`vscode.env.uiKind` is `Web`) and its server on Linux or macOS: `takesCode`, in
  `parts/agents/src/meterHost.js`, and in the root's `src/signInActions.js` for what its pages say. The VS Code app
  never does it, on the person's own computer or over SSH: its sign-ins, their words and their buttons are as they were
  *(Sean)*. A server on Windows opens the terminal, as before *(my call)*.
- **Which sign-ins.** Every Claude sign-in there: Get started's step
  ([note 821](821-company.two-claude-profiles.md#get-started)), a tab's Sign In, the footer's Log In, a Connections
  row's Sign In, the Add panel's Sign In…, Connect Claude's Log In, and VS Code's walkthrough. ChatGPT's has Device Code
  for this.
- **The run** (`parts/agents/src/signInCode.js`) is `claude auth login` with the arguments, the folder and the
  environment its terminal would have, with no shell, in a process group of its own. `BROWSER` is `true`, the program
  that does nothing, so that the page Claude Code opens by itself opens nowhere *(my call)*. Its page is the first https
  address it writes that is on claude.ai, claude.com or anthropic.com, whose path ends in `/oauth/authorize`, and that
  doesn't come back to this machine. Until it is there the status bar says "Opening Claude's sign-in page…" *(my
  call)*. With none in 15 seconds, or once Claude Code ends without one, the sign-in runs in its terminal as before, and
  the output says why *(my call)*.
- **The page** opens with `vscode.env.openExternal`, in a new tab of the person's browser. VS Code asks first whether to
  open the site, unless it is trusted. Whatever comes of it, the place that asks for the code is shown again after it:
  VS Code's question takes the keyboard and gives it back to a web view's outer frame only, so a code pasted there went
  nowhere (seen in VS Code 1.151.1). Get started's page then puts the keyboard in the code's box *(my call)*. The
  question's Configure Trusted Domains shows a list in the place of the box at the top of the window. So a box out of
  sight counts as closed only once VS Code is done with the page.
- **Back from the page,** the first time, Get started's page puts the keyboard in the box once more *(my call)*. With
  the server 25 to 90 ms away, the new tab sometimes comes in front just as VS Code gives the keyboard back. Get
  started's page then never gets it, and a code pasted goes nowhere: 14 of 45 tries in Chrome 150. From 158 on, Chrome
  lets no sandboxed frame, as VS Code's web views are, take the keyboard by itself (its policy
  `focus-without-user-activation`). There the page asks for it (`focusPage`), and VS Code gives it as Get started's tab
  is shown again, unless another editor is the active one: in Chromium 159, 18 of 90 tries needed that, and all 90 codes
  went in.
- **The code** is asked for by Get started's step when Sign In was pressed there, else by a box at the top of the window
  (`parts/agents/src/codeBox.js`): "Sign in on the page that opened, as me@example.com. It ends with a code: copy it and
  paste it here."
  - A code pasted goes by itself. One typed goes with Enter, or with Continue in the step *(my call)*.
  - A code is two parts with one `#` between them. Anything else isn't given to Claude Code: "That isn't the whole code.
    Copy all of it, the # in the middle included, and paste it again.", its text selected, so that the next paste takes
    its place *(my call)*. What Claude Code says of a code while it waits for another is shown the same way.
  - Get started's step has **Cancel**. The box closed ends the sign-in, as closing its terminal does; so does another
    box in its place, which VS Code doesn't tell apart from Esc *(my call)*. Once the login is there, either comes too
    late: Claude Code still has its account to write.
  - The step's box goes after Cancel or a refusal, and the keyboard, if it was there, is then on Sign In *(my call)*. A
    screen reader reads what to do with the box, and what becomes of a code as it comes.
- **Copy the link,** in both places, is for a browser signed in to claude.ai with another account: opened in a private
  window, the page asks who signs in. It stands in for Sign In in a Private Window, which needs a browser on the machine
  Agentic Works runs on, and isn't offered here. In the step it puts the keyboard in the box too, for the code that
  comes next *(my call)*.
- **Its end.** Claude Code writes the login, then its account, then ends. A login seen is left 5 seconds for that, and
  after an end with no login seen yet one is looked for 10 seconds more *(my calls)*. The account is then checked as
  every sign-in's is. Cancel, the box closed, a Remove of its profile, the window closing, and the 15 minutes any
  sign-in has, all stop Claude Code.
- **Not signed in.** A refused code ends Claude Code, and its own words say why ("Couldn't log in: That code wasn't
  accepted. …"); Sign In starts a new one. All it wrote since the code is passed on, up to 600 characters, as a
  company's managed settings refuse an account in several lines; nothing is when any part of the code is in it *(my
  call)*. A sign-in that is over by itself without a word, its 15 minutes run out say, is told of too, as no terminal
  shows it: "Perch: the sign-in didn't finish. Sign in again." *(my call)*. Get started and the panels have their own
  line for it.
- **One at a time still.** Another sign-in meanwhile brings back the place that waits, and says where it is: "in the box
  at the top of the window", or "in Get started".
- **The code and the link** are used once: they are in no output, notice or command line, and are kept nowhere. Why a
  code was refused is told to the person, not to the output.
- **The company's program** (`signIn.browserCommand`, note 821) isn't used in a browser window: its own window would
  open on the server *(my call)*.
- **The words.** Where the app names a terminal, the panels, the Connections page and Connect Claude name the browser,
  or the page that opens *(my wording)*.
- **Checked** 2026-12-28, with no real account. The module, with Claude Code 2.1.351 and 2.1.358 in a container with no
  network and a made-up Anthropic: the link, half a code, a good one in `~/.claude` and in a folder of its own, a
  refused one, an account that managed settings refuse, and a stop. The window, with real clicks and keys in VS Code
  1.151.1 in a hidden browser (Chromium 159, and Chrome 150 for the keyboard) and a stand-in for Claude Code, the server
  beside the browser and 60 ms away from it: the step, the box, each answer to VS Code's question, Cancel, two sign-ins
  at once, the page reloaded, and the terminal when no page comes. The VS Code app, with the same clicks on `main` and
  on this branch: the step with a browser profile of that account, with none, and with no browser that can be steered;
  two sign-ins at once; its terminal closed; another account; a folder of its own; and what its pages say. What is
  shown, the notices, the terminals, what the browser is given and Claude Code's command line came out the same.
- **Left to check live:** the page that shows the code, on a real account, and the paste of a real code.
- **Known limits:**
  - The window's page reloaded ends a sign-in that waits: Sign In again.
  - An extension host killed outright leaves Claude Code waiting until the server stops.
  - A panel says "Sign in on the page that opens" before the sign-in starts, so it also says so when the terminal opens
    after all.
  - VS Code's own walkthrough has one text for every window, the app's too, so its page doesn't speak of the code.
  - A company's own tool whose sign-in comes back to `localhost` has the same trouble in a browser window. That is the
    tool's to change, not part of this.

### The Connections page

- **Rows.** The Agents part answers `perch.connectionState` with a row per profile, in the pill's order, instead of
  `claude` and `codex`. A row carries:
  - the profile's name, vendor and way, and whether it is the company's;
  - its state, as today's rows say it for that way (`wayState`, src/extension.js). A sign-in row reads `Signed in as
    <email>`, and the ChatGPT row `Signed in with ChatGPT`. Since 2026-12-05 a sign-in row also shows the profile's
    account when signed out, and `Signed in as <other>, not <account>` on the wrong account ([The account a sign-in
    lands on](#the-account-a-sign-in-lands-on)).

  A group's accounts stand in a box, whose Rename, Remove Group and choice of order run `perch.groupAction`, as a row's
  buttons run `perch.profileAction` ([note 232](232-profiles.groups.md#the-label-and-the-connections-page)).
- **Place.** The page puts the profile rows where `claude` is in its order, and Codex's own place goes (`pageRows`,
  root src/connectionRows.js). With no profile yet, `＋ Add a profile…` stands there alone. Until Agents first
  answers, and while it isn't running, doesn't answer in time, or is an older part, today's `claude` and `codex`
  rows show there instead, with their controls.
- **Controls:**
  - the way's own controls, as today: Sign In (the terminal sign-in, or in a browser window [the one that ends with a
    code](#a-sign-in-in-a-browser-window)), Codex's Log In and Device Code, and the gateway's, the key's and Bedrock's,
    which are Change…;
  - on the walkthrough's profile, Connect Claude's control instead of its way's;
  - Change… on every profile the user added ([A profile's icon](#a-profiles-icon)): after Sign In, after Log In and
    Device Code, and after Connect Claude's control, it is the quieter button, for the name and the icon only;
  - Rename and Remove on the profiles the user added;
  - on the company's sign-in profile, Sign In alone (note 821);
  - `＋ Add a profile…` after the profile rows.
- **What it stopped** reads `<n> Claude tabs on this profile`, for this window's tabs.
- **The Sessions view's Connections button** opens the page at the active tab's profile row, or at none. The plug in
  the footer's list does the same for its own tab.
- **Get started's Connect Claude** ticks on the walkthrough's profile; with none marked, on Claude's last used, else
  its first listed; with no Claude profile, not at all. It ticks as today: a gateway once its key's check has passed,
  any other way when it can start a process now. A key in the environment no longer ticks it. Since 2026-12-19 the
  company's sign-in profile is left out of that fallback: its sign-in is a step of its own (note 821).

### Rename and Remove

- **Rename** changes the name only; tabs keep the profile's id. It is on the Connections page's rows, and in the
  footer's list (The footer).
- **Remove** asks first, saying how many of this window's tabs are on the profile, and what goes. Then it deletes only
  what the profile made for itself, in `~/.config/agentic-works/profiles/<id>/` *(my call)*:
  - a folder of its own. This window's processes on the profile end first: a turn running there stops, as closing its
    tab would, and the question says so. The folder is settled as a start settles it, so what a run made there moves
    into `~/.claude`; if something can't be moved, the profile stays and Remove names it. Then the folder is signed
    out with Claude Code's own sign-out for that folder, so a macOS Keychain entry goes too. Then its own files and its
    links are deleted, never what the links point at;
  - a key file or gateway file of its own.

  A folder that is itself a link is not signed out: only the link goes, and Remove says so. Nor is a folder of its own
  whose account another Claude sign-in profile is on, such as the company's sign-in profile sharing a user's account
  (rule 2's pair, note 821): a sign-out could end that profile's login too, so the folder goes without one, and the
  question says why. Where that login is in the Keychain (macOS), it stays there, unused. Today's files stay,
  because terminal `claude` may read them: `~/.claude`'s and `~/.codex`'s logins,
  `~/.config/agentic-works/anthropic-key` and the gateway file. A profile on them is only taken off the list.
  Conversations stay: they are in `~/.claude/projects`. A tab on a removed profile waits at its next message, with
  the pill's list open. Once the profile is off the list, its entry in `profile-icons.json` goes too
  ([A profile's icon](#a-profiles-icon)), and its label; one that can't be deleted is said in the output, and the rest
  of Remove is done.

### Usage readings

- **A sign-in profile:** the meter asks the usage endpoint with that profile's login (its folder's credentials, or its
  Keychain entry), as it does today for `~/.claude`, with one reading per profile. An Enterprise seat billed per use
  answers with no windows, only its spend this period. The footer then reads the percent of its monthly spend limit
  left (What Sean decided), and the money is in its hover. With neither a window nor a spend limit, the footer shows
  `—`, and the line under each answer shows the tab's own tokens. Until 2026-12-05 such an answer read as unexpected,
  and the footer showed `—` for every Enterprise seat.
- **A sign-in not used for a while** (What Sean decided): its access token runs out hours after its last use, and
  Claude Code renews it with the next message sent on it. Until then the meter makes no reading. The footer shows the
  last one, dimmed, or `—` where there never was one, and its hover says why. The Connections row reads signed in, with
  that as its note. Each profile's login is its own: signing one in leaves the others as they were.
- **A sign-in signed out or refused** (What Sean decided): a login that is missing, that Anthropic refuses, or that can
  no longer be renewed reads signed out on the Connections page, with Sign In. The footer reads `log in`, whatever was
  read before, and its hover says why. The usage panel it opens offers **log in**, and still has the last reading, with
  its age *(builder's call)*. Until 2026-12-28 the footer read `log in` only where there never was a reading; else it
  showed the last one, dimmed, and for a login gone altogether the panel offered **refresh**, which could bring nothing.
  - A login refused stays refused until it is let in, or another is there: no network, a wait, or its token running out
    says nothing of it *(builder's call)*. The price: a refusal that would have passed by itself, but whose token runs
    out first, reads `log in` until a message renews the login, as nothing is asked with a token that has run out.
  - **log in**, in the footer or the panel, asks for the reading where a login has come since, and opens no sign-in: one
    made in a terminal of the user's, in the Keychain or in a folder of its own, which nothing tells the window of, or
    one Claude Code has renewed. The login refused, still there, and one on another account than the profile's, or on
    one not confirmed: a sign-in, as ever *(builder's call)*.
- **A window that has ended since the reading** (What Sean decided) has started over, as Codex's has: 100% left, "window
  has started over" in the hover and in the panel. The week goes by its own reset as the 5-hour window does, and all
  this holds for every reading shown, whatever kept a newer one away: a sign-in not used, a refusal's wait, a server
  that can't be reached, or, in the panel, a sign-in signed out *(builder's call)*. Until 2026-12-28 the footer kept the
  old percentage, so a sign-in used up in the evening still read red the next morning, its window long over. The reading
  itself stays as it was read, in the file too: the profile groups go by when its week resets
  ([note 232](232-profiles.groups.md)). What the account has used elsewhere since, on another computer or on claude.ai,
  the meter can't know: the dimmed look and the age in the hover say how old the reading is.
- **The company's gateway:** its budget ([note 231](231-profiles.gateway-budget.md)), shown on the company's profile. It
  is read while any tab runs through the company's gateway file, a profile of the user's on that file included, since
  that spends the same key. Another gateway: none.
- **An API key or Bedrock:** today's cost reading.
- **Codex:** as today.

### One reading for every window

Built on branch `works2` from `main` at `c77dbfe`, merged locally into main in `de30e51` (2026-12-07) and included in
1.1.38.

Until 2026-12-07 every VS Code window asked the usage endpoint for itself, for each sign-in it showed, on its timer
and at every turn's end, and each window kept its own wait after a refusal. With a few windows open the endpoint
refused them all, and a sign-in not yet read showed "Claude usage unavailable: the usage endpoint is rate limiting
requests". What Sean decided: one asker per sign-in for all the windows, a refusal every window honours, and "5min
old fresh enough", so a turn's end no longer asks.

- **One file per sign-in** in `~/.config/agentic-works/usage/` (`AGENTIC_WORKS_USAGE_DIR` overrides): `claude.json`
  for `~/.claude`, `claude-<16 hex of the SHA-256 of its path>.json` for a folder of its own, its owner's only. It
  holds the last reading and when it was made, when it was last asked and answered, the error if any, the login that was
  refused, told by when its token runs out, and a refusal's wait (its end and its length). Written whole, at once.
- **Asking.** A window asks only when the reading is due: the last ask, by any window, 5 minutes ago (the poll
  setting), with 2 s of slack for a timer firing early; with no reading yet, 15 s ago. It first takes the claim, `<file>.asking`,
  made with O_EXCL; a window that finds it taken waits for the answer instead. A claim 30 s old was left by a
  window gone, and is taken over (my call: the endpoint answers within 10 s).
- **What asks.** A window's timer and a window opening, when due. Refresh, Check all on the Connections page, the
  credentials file changing, a change of `agents.meter.mode` and a Sign In ask whatever the age, unless an ask begun
  after them (after the credentials file was written, for its change) has already answered, by any window. One that
  finds another window asking tries again each second, for up to 35 s (past a claim left by a window gone), once that
  one is done (my call: a Sign In's login may be newer than the ask under way). A turn's end asks nothing.
  - A Sign In asks as its login lands, also where that is `~/.claude` *(since 2026-12-28; builder's call)*. On Linux
    that file's change asked already, and the two still come to one request. On macOS, where the login is in the
    Keychain, and while the window counts cost, nothing did: the reading came with the next poll, up to 5 minutes later,
    and the footer would have gone on reading `log in` until then.
- **A refusal** (429) is written to the file: no window asks until its wait ends, Refresh and Sign In included. The
  wait doubles from 1 minute to 30, or is as long as `Retry-After` says when that is longer, even beyond 30, up to a
  day (my call: a bad date would otherwise hold every window for days). A reading ends it.
- **Every window watches the folder** and shows a new reading or a new wait at once (100 ms after the last change).
  If the watch fails (the folder deleted, say) it stops, and the window takes in the file at its next ask.
- **During a wait** the footer shows the last reading, dimmed and in italics; its hover gives the reading's age and
  the time of the next try. A sign-in never read shows `—`, and the line under each answer the tab's own tokens.
- **Moving in** (my call): the reading a window kept in VS Code's storage (`perch.meter.limits`) is copied into
  `claude.json` when that file has no reading, and removed from storage once the file has one.
- **A folder that can't be written:** the window asks alone, with its own reading and wait, as before; each ask
  tries the folder again.
- Unchanged: the Codex reading, cost mode, the `pollMinutes` setting.

## Flows

Adding a Claude sign-in profile with a folder of its own, from a tab's pill, and the sign-in that doesn't finish:

```
 Tab footer     Add a profile panel    Agents part           Profile folder      Terminal               Browser
   |            (Connect Claude's)          |                       |            (claude auth login)    (claude.ai, SSO)
   |-- Add a profile… ->|                   |                       |                  |                     |
   |                    |-- name "Claude Enterprise", Claude sign-in, Sign In… -->|    |                     |
   |                    |                   |-- make it: links to ~/.claude, all but the account's own        |
   |                    |                   |-- profiles.json += it (waiting for a sign-in)                   |
   |                    |                   |-- open, CLAUDE_CONFIG_DIR=<folder> ----->|                     |
   |                    |                   |                       |                  |-- sign in -------->|
   |                    |                   |                       |                  |<-- login ----------|
   |                    |                   |                       |<-- the login: .credentials.json        |
   |                    |                   |                       |    (on macOS, its Keychain entry)       |
   |                    |                   |-- sees the login; the email from <folder>/.claude.json         |
   |<-- the pill lists it; this tab moves to it from its next message                  |                     |
   |                    |                   | [closed, timed out, or refused]          |                     |
   |                    |                   |-- Connections row: signed out, with Sign In; the profile is kept |
```

A sign-in that lands on the wrong account (2026-12-05; [The account a sign-in lands on](#the-account-a-sign-in-lands-on)):

```
 Panel, row or tab  Agents part                 Profile folder        Terminal                    Browser (profile used last)
   |                     |                            |               (claude auth login          (claude.ai)
   |                     |                            |                --email <account>)              |
   | [Add: name, Account email, Sign In…]             |                      |                         |
   |                     |-- profiles.json += it; profile-accounts.json += its email                  |
   |                     |-- make the folder -------->|                      |                         |
   |-- Sign In (or Sign In…, a tab's Sign In, Log In) ->|                    |                         |
   |                     |-- open, CLAUDE_CONFIG_DIR=<folder> -------------->|                         |
   |                     |                            |                      |-- authorize ----------->|
   |                     |                            |                      | [nobody signed in: login page, email filled in]
   |                     |                            |                      | [signed in as another account: approved as it]
   |                     |                            |                      |<-- login ---------------|
   |                     |                            |<-- .credentials.json, then .claude.json's account
   |                     |-- sees a new login; waits (30 s) for .claude.json written at or after .credentials.json
   |                     | [account unreadable: not counted, not signed out]                        |
   |<-- couldn't confirm the account; Sign In; no tab moves                  |                         |
   |                     |-- rule 1: the profile's email (and recorded ids)? rule 2: another profile's account?
   |                     | [its account, no other profile's]                 |                         |
   |<-- signed in as <account>; the ids recorded; the tab asked from moves to it                       |
   |                     | [rule 1, a folder of its own]                     |                         |
   |                     |-- claude auth logout ----->| (login gone, ended at Anthropic)               |
   |<-- landed on <other>, not <account>: log out of claude.ai, press Sign In again (or Remove and Add);
   |    no tab moves; the footer reads log in; from a tab, the footer or a row, as a warning           |
   |                     | [rule 2, ~/.claude, a link, or the sign-out failed]                      |
   |                     |-- profile-accounts.json: its entry's refused = the landed account's ids  |
   |<-- the same; the row reads Signed in as <other>, not <account> (or which <profile> already uses);|
   |    its tabs wait with Sign In                                            |                         |
   |                     | [terminal closed or the wait ran out: as in the first flow]               |
```

A sign-in that opens where its account is (2026-12-18; [Where a sign-in opens](#where-a-sign-in-opens)), and the
browser that doesn't start:

```
 Panel, row or tab  Agents part                  Its folder              Terminal                 Browser (the
   |                     |                        (extension storage)    (claude auth login       account's profile,
   |                     |                              |                 --email <account>)      else private)
   |-- Sign In --------->|                              |                       |                       |
   |                     |-- which browser and profile: xdg-mime or LaunchServices, Local State's accounts
   |                     | [not steered: Windows, remote, the web, Safari, others]                      |
   |<-- opened as before: "sign in as <account>; another account there: log out, or a private window"
   |                     |-- make it: sign-in-*/open-page ->|                   |                       |
   |                     |-- open, BROWSER=<open-page> on the typed line only ->|                       |
   |                     |                              |<-- open-page <page> --|                       |
   |                     |<-- <page>, looked for -------|                       |                       |
   |                     | [not an https page of claude.ai, claude.com or anthropic.com: not opened;   |
   |                     |  that, or no page in 15 s: the opened-as-before notice]                     |
   |                     |-- <browser> --profile-directory=<dir> (or --incognito, ...) <page> --------->|
   |<-- "the sign-in opened in Chrome's <name> profile (or a private window). Sign in there as <account>."
   |                     | [the browser doesn't start: VS Code opens <page>; the opened-as-before notice]
   |                     |                              |                       |<-- login -------------|
   |                     |-- the account checked, as in the flow above; its folder dropped              |
   |                     | [refused, and a private window can be opened]       |                       |
   |<-- the refusal, with Sign In in a Private Window: the same sign-in, its page in a private window      |
```

A sign-in in a browser window (2026-12-28; [A sign-in in a browser window](#a-sign-in-in-a-browser-window)), and a code
that is refused:

```
 Get started's step,  Agents part                    claude auth login              The person's browser
 or the box on top    (on the server)                (no terminal, BROWSER=true)    (claude.ai)
   |-- Sign In --------->|                                 |                              |
   |                     |-- run: --email <account> ------>|                              |
   |                     |<-- the link to the page that ends with a code                  |
   |                     | [no link in 15 s, or it ended: the terminal, as in the first flow]
   |                     |-- openExternal: a new tab, once VS Code's question is answered ->|
   |<-- asks for the code; shown again after that question |                              |-- sign in: a code
   |-- the code -------->|                                 |                              |
   |<-- [not two parts with one #: said so, and nothing given]                            |
   |                     |-- the code -------------------->|                              |
   |<-- [it says something of the code, and still waits: that, and asked for again]       |
   |                     |<-- the login, then its account, then its end                   |
   |                     |-- the account checked, as in the second flow                   |
   |<-- signed in; nothing is asked for any more           |                              |
   |                     |<-- [the code refused: its end, and why]                        |
   |<-- why, in its own words; Sign In starts a new one    |                              |
   |-- [Cancel, or the box closed] ->|-- stop ------------>|                              |
```

Moving a tab between two Claude sign-ins, and the org that refuses another account's session:

```
 Tab footer          Session (Agents part)        claude (personal) process     Claude Enterprise process
   |                       |                               |                     (CLAUDE_CONFIG_DIR=<its folder>)
   |-- pick Claude Enterprise ->|                          |                               |
   |                       | [a turn runs: after it]       |                               |
   |                       |-- end ----------------------->|                               |
   |<-- note: on Claude Enterprise from the next message   |                               |
   |-- next message ------>|                               |                               |
   |                       | [not signed in: the message waits, with Sign In]              |
   |                       |-- start, resume <session> (projects/ is shared) -------------->|
   |                       | [its org takes it]                                            |
   |                       |<-- answer, in the same session --------------------------------|
   |                       | [refused: another account's session, limited retention]       |
   |                       |<-- refusal ----------------------------------------------------|
   |                       |-- start, resume <session> as a fork; send the message again -->|
   |<-- note: continues a copy; then the answer ---------------------------------------------|
   |                       | [the fork refused too: say so; the message back in the box]   |
```

Moving a tab to the other vendor's profile; a Codex tab between OpenAI and Bedrock goes the same way, without the model
pick, after the turn:

```
 Tab footer             Session (Agents part)       Hand-off (note 222)       Codex, as the profile says
   |                          |                             |                  (~/.codex, a key, or Bedrock)
   |-- pick codex › model, effort ->|                       |                          |
   |                          | [a turn runs: disabled until it ends]                  |
   |                          |-- end the Claude process    |                          |
   |-- next message --------->|-- the discussion as text -->|                          |
   |                          |<-- the text (40K; the rest in a file) --|              |
   |                          |-- new thread: the text, then the message ------------->|
   |<-- answer -----------------------------------------------------------------------|
```

Changing a profile's icon (2026-12-05; [A profile's icon](#a-profiles-icon)), and an icon that can't be kept:

```
 Connections page   Agents part            Change a Profile      profile-icons.json      Other windows
   |                (this window)                 |              (beside the list)      (their Agents part)
   |                      |                       |                     |                      |
   |-- Change… ---------->|                       |                     |                      |
   |                      |-- open it ----------->|                     |                      |
   |                      |                       | the name, the icons offered (its own picked), the way's form or a line
   |                      |                       | another icon picked; Save                  |
   |                      |<-- Save --------------|                     |                      |
   |                      | [the way's settings changed, or nothing did: checked as today; refused, nothing is kept]
   |                      | [only the name or the icon changed: nothing checked]               |
   |                      |-- profiles.json: the name; the way's settings, if changed (a Claude tab restarts only then)
   |                      | [the list can't be written: nothing is kept, the icon neither; the panel says why, as today]
   |                      |-- its entry: the icon; written whole ------>|                      |
   |                      | [kept]                |                     |                      |
   |                      |-- Saved <name>. ----->|                     |-- changed ---------->|
   |                      |-- its tabs and lists here: the icon at once, mid-turn too          |-- theirs too
   |                      | [the file can't be read, or written: left as it is]                |
   |                      |-- Saved, but -------->|                     |                      |
   |                      |                       | "Saved <name>, but its icon could not be kept: <why>."
   |                      |                       | its tabs keep the icon they show           |
```

## Constraints

- **Anthropic's terms:** Agentic Works never stores, copies or passes on a claude.ai login: no `setup-token`, no
  `CLAUDE_CODE_OAUTH_TOKEN`. The meter reads a login only as it does today, to ask the usage endpoint.
- **Managed settings:** a company's managed settings (`forceLoginOrgUUID`, `forceLoginMethod`) apply to every Claude
  Code on the machine, so to every profile. Where a company forces its org, a personal sign-in is refused. That is not
  worked around.
- **Tests** never touch the real `~/.claude`, `~/.claude.json`, `~/.codex` or `~/.config/agentic-works`: they use a
  temporary home.
- **This repo is public:** examples use Acme, and no company or person is named.

## My calls, for Sean to check

1. The company's profile is named after the company file's `name`, and can't be renamed or removed.
2. An upgrade makes profiles only for what its tabs and Connect Claude were on, and Codex's backend setting, with the
   table's names. A fresh install makes none from logins or keys already on the machine.
3. A tab whose vendor has no profile opens Add, which offers the login already on the machine.
4. The window's backend, and Agents: Switch Claude Backend, go; so do Codex's one backend and its commands, the
   OpenAI key's two included. Every tab is on a profile, Codex tabs included.
5. Keys and settings move into files and the list, so every install on the machine has them; the OpenAI key leaves VS
   Code's secret storage.
6. The other vendor's profiles open a model › effort submenu, as Continue on… does. The mark beside the pill opened the
   same list, until Sean made it not clickable (What Sean decided).
7. "Last used" is the profile of the last message sent, per vendor, in any window.
8. When an org refuses another account's session, the tab continues a copy and sends the message again. Where a Codex
   thread can't cross providers, the conversation is handed over as text instead of starting empty.
9. Add is Connect Claude's panel with a name. A profile added from a tab's pill moves that tab to it once connected.
10. The first Claude sign-in profile runs from `~/.claude`. Remove deletes only what a profile made for itself, so
    `~/.claude`'s login, `~/.codex`'s and today's key and gateway files stay.
11. A sign-in profile's `.claude.json` gets the user's MCP servers and project trust copied in at each start. OAuth
    sign-ins of MCP servers are made again under each profile.
12. Left out: a second ChatGPT account, a cost reading per profile, a warning when a conversation changes accounts.
13. (2026-12-05) A wrong login in a folder of its own is signed out at once, not kept for the user to look at; in
    `~/.claude` it is kept, and the profile reads as on the wrong account. Since the final review only a rule-1
    refusal is signed out; a rule-2 one is kept, as `refused`, until `claude auth logout`'s scope is checked live.
14. (2026-12-05) Profiles from before then take the account their login is for now, once; two found on one account
    are left as they are until either signs in again. Changing a profile's account is Remove, then Add.
15. (2026-12-05) A profile whose folder holds another account than its own doesn't run, wherever that login came
    from.
16. (2026-12-05) The account email is kept in `profile-accounts.json`, beside the list, so an older install writing
    the list can't drop it, and the list needs no new version.
17. (2026-12-05) An account is a login in an organization: one email on a personal plan and on a company's seat makes
    two accounts, and two profiles on it are allowed.
18. (2026-12-05) A login whose account can't be read within 30 seconds is neither counted nor signed out; the profile
    reads as unconfirmed, and doesn't run, until a sign-in of it passes (final review).
19. (2026-12-05, built) A landed login's account counts only when written at or after the login's own file, and a
    start leaves a folder's `.claude.json` alone while its sign-in is checked, so an old account can't refuse a right
    login.
20. (2026-12-05, built) A refused login left in place is recorded as `refused`, and the profile reads as on the wrong
    account until a sign-in of it passes.
21. (2026-12-05, built) An older profile takes only an account written after its login, never a refused one; on macOS
    it waits for its next sign-in.
22. (2026-12-05, built) The company's profile keeps the company's mark; nothing else can be picked for it.
23. (2026-12-05, built) The icons are Claude's, Codex's, the cube and the company's (where its file has one), in that
    order, and any of them fits any profile, the other vendor's mark included.
24. (2026-12-05, built) Nothing is kept for a profile until an icon is picked, and picking its way's keeps nothing
    again: Bedrock profiles there are now show the cube, and a profile Connect Claude moves to another way takes that
    way's. An icon that can't be shown here shows as its way's.
25. (2026-12-05, built) Change… on every profile the user added, the sign-ins', ChatGPT's and the walkthrough's
    included; on the walkthrough's it has the name and the icon only. Its Save writes the icon only when one was picked
    there.
26. (2026-12-05, built) The icon shows on the editor tab, the tab strip, the footer's mark, the working line and the
    pill's list; the vendor's buttons, the + menu, the past-sessions list and the Connections page's rows show what
    they do today. The footer's mark moves while its tab works for every icon, not only for the company's. Changed
    since, both in 1.1.38: the footer's mark stays still *(Sean, 2026-12-09)*, and the + menu's rows show the icons
    (note 221).
27. (2026-12-05, built) It is kept in `profile-icons.json`, beside the list, so `profiles.json` keeps its shape and
    its version.
28. (2026-12-05, built) A window's tabs on the cube turn in step, and a tab that starts working joins in where the
    others are. A tab's page, its working line and (until 2026-12-09) its footer's mark, can be apart from its editor
    tab by part of a turn, as with Claude's splash.
29. (2026-12-05, built) A Change… Save that changes only the name or the icon checks nothing, as Rename doesn't; one
    that changes the way's settings, or nothing at all, checks them as today.
30. (2026-12-07, built, merged locally into main in `22b6cbd`, included in 1.1.38) The cube's tile reads `Bedrock`,
    not `Cube` *(Sean, of
    the Change a Profile panel: "the cube is for bedrock"; the tiles are named for what each icon stands for, as
    Claude's and Codex's are)*. Any icon still fits any profile (23).
31. (2026-12-18) [Where a sign-in opens](#where-a-sign-in-opens): steered on Linux and macOS only, Windows opening as
    before. Steered: Chrome, Chromium, Edge and Brave in their stable channels, and Firefox on Linux to a private
    window only. The script that hands the page over lives in the extension's storage folder, and `BROWSER` is on the
    sign-in's typed line only. A page that isn't Anthropic's isn't opened. A browser that doesn't start leaves the page
    to the system. The three notices are in my words. **Sign In in a Private Window** is offered for every refusal
    where a private window can be opened, of a sign-in that named an account or not; in the Add panel once, for the
    refused profile, in the form it was offered in. A browser that can't be told, or no folder for the script, opens as
    before; a second press while the browser is asked is told one waits. From the final review: Connect Claude's held
    login judged by rule 1 too; no page in 15 seconds, or one that isn't Anthropic's, named as opened as before; a
    warning's button for a removed profile says so; the button on Agentic Works' own Connect Claude controls.
32. (2026-12-28) [A sign-in in a browser window](#a-sign-in-in-a-browser-window): with the server on Linux or macOS
    only, Windows opening its terminal as before. `BROWSER` is a program that does nothing. No page that ends with a
    code in 15 seconds, or Claude Code ended without one, and the terminal opens as before. A code is two parts with one
    `#`, and one pasted goes by itself. The box at the top closed ends the sign-in. 5 seconds for Claude Code to end
    once its login is seen, 10 for a login to be seen once it has ended. The place that asks is shown again once VS Code
    is done with the page. The company's program isn't used there. A refusal's words passed on whole, up to 600
    characters; a sign-in over by itself without a word told of; the status bar until the page is there; the keyboard on
    Sign In after Cancel or a refusal. The words are mine.

## Left to the builder

- The shape of `profiles.json` and its ids, and how windows and installs reading it at once stay in step.
- The exact refusal Claude Code gives for another account's session, and how a fork is asked for.
- Which files Claude Code saves by writing a new file over the old one, which turns a link into a file of the
  profile's own. For those, `~/.claude` and the profile must stay in step: a change made under one shows under the
  other.
- How the waiting message (today's in `send()` and `canRun`) learns of profiles.
- Links on Windows, if Agentic Works runs there.
- Each profile's model list, loaded with its own folder.
- The wording of the notes and of the panel.
- The order of the work. Mine: Claude's profiles first (the footer, switching, the page, the upgrade), then Codex
  tabs' own profiles.
- For [A profile's icon](#a-profiles-icon) (2026-12-05): what was left here is settled under
  [Build rulings](#build-rulings), "A profile's icon".

## Build rulings

The plan's decisions (2026-12-03) and the build's (to 2026-12-04), kept here because the plan was deleted once the
work was built ([Built](#built)). They settle "Left to the builder" where they can. Where the build changed what the
design says above, the design says it now.

**The list and its file**

- `profiles.json` is `{ "version": 1, "profiles": [...], "last": { "claude": <id>, "codex": <id> } }`. A profile's id
  is `p-` and 8 hex digits; the company's is `company`.
  - A profile holds its name, vendor and way, and what its way needs: a folder, a gateway file, a key file, or an AWS
    profile and region. `made` names what it made for itself. `company` and `walkthrough` mark the company's profile
    and Connect Claude's.
  - Paths in it are kept as `~/…`, written with `/` on Windows too; `~\…` is read back as well.
- Windows and installs stay in step. Each change reads the file again, then writes it whole: a temp file, flushed to
  disk, renamed over it. Every window watches its folder. A file that can't be read is never written over; the list in
  memory stays until the file reads again. A change that changes nothing writes nothing.
- There is no lock between windows: two windows that write the list in the same instant each read it before the
  other's write, and one of the two changes is lost. That is accepted: a person changes the list in one window at a
  time, and each write is whole.
- Two installs that share a HOME but not a company file share one profile list, and the one without a company file
  takes the company's profiles off at each start. Give one of them its own list with `PERCH_PROFILES_FILE`.
- The file reads as a list only when it is an object whose `profiles`, if there, is an array, and whose `version`, if
  there, is 1. Anything else can't be read. An empty file, or one of spaces only, reads as a missing one does: an
  empty list. The error reads `profiles.json could not be read: <path>`.
- A later build that changes the file's shape, a new profile field included, bumps `version`. Older installs then
  leave the file alone, rather than drop what they don't know.
- Reading drops a profile with an unknown way or no name, a repeated id, and a name already taken.
- Names: `A profile needs a name.`, `"<name>" is taken.` and `A profile's name can be at most 200 characters.` A name
  the upgrade would take twice gets a number, as `claude (personal) 2`. A profile of the user's with the company's
  name, in any case, gets a number too, as `Acme 2`: the company file names the company's profile, and it can't be
  renamed.
- A profile's name is at most 200 characters wherever the UI writes one: Add, Rename and Change…. A longer name written
  in the file by hand still loads, and the Connections page may cut it; a change that doesn't name it keeps it.
- With no last-used profile, or one removed since, a new tab takes the vendor's first profile in the list's order.
- The list refuses a second ChatGPT sign-in profile.
- Files that hold keys or an account are mode 600; folders Agentic Works makes are mode 700.
- Files that hold keys, an account or the list are flushed to disk before they are put in place.
- A message never fails because the list can't be written: only its "last used" goes unnoted. At start, and as tabs
  are restored, a list that can't be written is logged, and the rest goes on.
- A tab whose way has no profile yet, because the list can't be read or written, keeps its way and is saved as an
  older build saves it. Its next message makes the profile, or waits with `This tab's profile can't be set up: <why>.
  Fix the profiles file, then send the message again.` This holds for Claude and Codex tabs alike, and for new tabs.

**What a profile runs with**

- A sign-in's process has `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN` and `CLAUDE_CODE_OAUTH_TOKEN` set to empty, in
  its environment and in its flag settings, with `apiKeyHelper` empty and the gateway's variables cleared. So neither
  an exported key nor a machine-wide gateway outranks its login. Since 2026-12-25 `ANTHROPIC_PROFILE` and
  `ANTHROPIC_FEDERATION_RULE_ID` are empty too, so no Console account the machine names does either
  ([note 213](213-agents.quality-and-open-work.md), *Backend-correct tabs*, 12).
- Each Claude profile's process runs on its own way's credentials only, and where its way is. Every cloud Claude Code
  can run on is switched off for it (`CLAUDE_CODE_USE_VERTEX=0`, `CLAUDE_CODE_USE_FOUNDRY=0` and the others), but
  Bedrock for a Bedrock profile, and one that a gateway's file sets itself. Until 2026-12-24 only Bedrock and Vertex
  were ([note 213](213-agents.quality-and-open-work.md), *Backend-correct tabs*, 6).
  - An Anthropic API key profile's also clears `ANTHROPIC_AUTH_TOKEN`, `CLAUDE_CODE_OAUTH_TOKEN`, `ANTHROPIC_BASE_URL`
    and `apiKeyHelper`, so its key goes only to Anthropic's API, whatever the environment or `~/.claude/settings.json`
    say.
  - An AI gateway profile's has no key or token but its file's, since the relay passes every header on to the gateway:
    `CLAUDE_CODE_OAUTH_TOKEN` is blank, and so is `ANTHROPIC_AUTH_TOKEN` or `ANTHROPIC_API_KEY` where the file has the
    other alone. With a token alone its settings have an `apiKeyHelper` that prints it (2026-12-25): beside a blank key
    Claude Code sends the key its own `/login` saved, if any, but a helper goes before that one.
  - These values are in the process's environment and in its flag settings, its key or its gateway's token among them.
    The `env` block of `~/.claude/settings.json`, or of a folder's own settings, goes over the environment, and only the
    flag settings go over that. Settings with a key in them are given as a file that only the user can read, never as an
    argument. Until 2026-12-25 a key was in the environment only, so one named in either file went in its place
    ([note 213](213-agents.quality-and-open-work.md), *Backend-correct tabs*, 9). A headless run beside a tab, a
    plugin command run for a profile, and its model list are given the same.
- A Bedrock profile's process runs the models `~/.claude/settings.json` names in its `env` block, over any the machine
  exports, unless that file or an export has `claude` in a terminal go to a gateway or another cloud: the names are that
  one's then (2026-12-24: [note 213](213-agents.quality-and-open-work.md), *Backend-correct tabs*, 4).
- The models the machine exports (`ANTHROPIC_MODEL` and the like) count for a sign-in, an API key and Bedrock, unless
  its exports have `claude` go to a gateway or another cloud: they are that one's then (2026-12-25, the same place). A
  Bedrock id counts on Bedrock only.
- The request headers of the machine's own Claude Code (`ANTHROPIC_CUSTOM_HEADERS`, in `~/.claude/settings.json` or
  exported), one of which can be a key, go along with a profile's requests only where that Claude Code sends them too:
  to Anthropic, to Bedrock or to the same gateway. For any other profile's process, and in the Sign In terminal, the
  variable is blank; a Bedrock profile's keeps Bedrock's own (`X-Amzn-Bedrock-…`, a guardrail's say). A gateway's own
  file sets the header its tabs send (2026-12-25: [note 213](213-agents.quality-and-open-work.md), *Backend-correct
  tabs*, 11).
- A sign-in's process, and its Sign In terminal, run without `CLAUDE_SECURESTORAGE_CONFIG_DIR`. It is removed, not
  set to empty, which to Claude Code means `~/.claude`. So the folder alone decides which login is used, and the
  meter reads the same one. Someone who set it on purpose for their default login loses that.
- A sign-in on `~/.claude` runs without `CLAUDE_CONFIG_DIR`, as Claude Code's default folder. One exported into VS
  Code is still inherited: see "Undecided, for Sean", below.
- On Linux and macOS, the Sign In terminal's typed line carries the sign-in's environment itself, through
  `/usr/bin/env`: the `CLAUDE_CONFIG_DIR` the profile's process gets (for `~/.claude`, as this window has it, or
  removed), `CLAUDE_SECURESTORAGE_CONFIG_DIR` removed, and Bedrock and Vertex off and `ANTHROPIC_CUSTOM_HEADERS` blank,
  there and in its `--settings`. It then signs in the folder the profile's process uses, whatever the shell's startup
  files export or a tmux server holds. The terminal's own environment says the same, from the same values. On Windows
  the terminal runs the program with no shell, in that environment.
- A profile's Sign In, and its sign-out, leave the machine's Console account alone *(2026-12-25)*. `/login` in a
  terminal can sign `claude` in to the Anthropic Console, and keeps that account in `~/.config/anthropic`, whatever
  `CLAUDE_CONFIG_DIR` says. Each sign-in Claude Code makes takes that account away, and each sign-out ends it at
  Anthropic too. So a profile's Sign In, Remove, and a wrong login signed out again all signed that `claude` out. For
  a folder of its own, they now look for Console accounts in that folder, where there are none (`ANTHROPIC_CONFIG_DIR`
  in their `--settings`).
  - The Sign In of `~/.claude` itself still takes it away, as `claude auth login` in a terminal does: it signs that
    `claude` in.
  - The typed line says it in its settings only. macOS keeps 1,024 bytes of a line that arrives before the shell reads
    it. This one has some 900 with a home folder's path of 40 characters and an email address of 50.
  - Tried with Claude Code 2.1.321 on Linux, in a network of its own, with a made-up account saved as `/login` saves
    it: used as it is, named by `ANTHROPIC_PROFILE`, beside a federated identity, and kept in another folder. It was
    gone after each sign-in and sign-out before, and is there after each now.
- Bedrock's readiness, for both vendors and wherever it is asked (a message's start, Get started's tick, a Connections
  row, Add and Change…), counts AWS credentials only: `AWS_BEARER_TOKEN_BEDROCK`, `AWS_ACCESS_KEY_ID` or `AWS_PROFILE`
  in the environment, or `~/.aws/credentials` or `~/.aws/config`. An exported `ANTHROPIC_API_KEY` doesn't count. A
  headless run with no profile runs on the machine's own settings: off Bedrock, an exported key still lets it run, as
  Claude Code uses it there. Where `~/.claude/settings.json` pins a gateway, it runs off that one, with none of its
  keys, and an exported key counts only with no login in `~/.claude` (2026-12-25:
  [note 213](213-agents.quality-and-open-work.md), *Backend-correct tabs*, 9).
- A sign-in's folder of its own is made ready before each start, and before its Sign In. If that fails, nothing
  starts: the tab says why, and the message goes back in the box. An entry that fails on its own is logged, and the
  start goes on.
- A sign-in's start records whether Claude Code's settings pin the machine to the gateway, as every way off the
  gateway does, so on a pinned machine its tab isn't restarted at each message.
- The company's profile finds its gateway file as today. The upgrade's `AI gateway` profile keeps the file the
  window's setting named (`agents.claude.gatewayEnv`, else `~/.config/gateway-claude/env`).
- A Codex Bedrock profile holds no settings of its own: they are read as today, from the `agents.codex.bedrock.*`
  settings, the environment, and the `env` block of Claude Code's own settings files, where a machine set up for
  Claude on Bedrock has its region and AWS profile. One of these files being saved as it is read is no change: what it
  said when last whole counts (2026-12-24). Until then a turn that started at that moment went to the default region
  (`us-east-1`), with no AWS profile, and the next one back.
- Each profile's model list:
  - a gateway's is the gateway's own list (`GET /v1/models`, asked with its file's address and key), else the file's
    names;
  - a sign-in's on `~/.claude` is the window's one, loaded as the window starts, as a process of that sign-in starts;
  - a sign-in's with a folder of its own is loaded once with that folder;
  - an API key's is loaded once on that key (until 2026-12-24 it was the window's);
  - Bedrock's is loaded with Bedrock's settings;
  - every Codex profile's is Codex's one list.

  A profile's own list is loaded only when it is wanted: a tab's own profile's as the tab opens, another's when its
  submenu opens. Drawing a tab never loads another profile's. It is loaded again once a process of the profile would
  start with something else (its key, Bedrock's AWS profile, region or model names, the settings that keep it off a
  gateway the machine pins), or when it couldn't be had ([note 213](213-agents.quality-and-open-work.md),
  *Backend-correct tabs*, 7). While one loads, the window's stands in for it, but not on Bedrock, whose models have
  names of their own.
- The model and effort last used on a profile are kept per install (globalState `perch.claude.choiceByProfile`). The
  choices kept per backend before profiles are not carried over: a profile starts from the tab's own model.
- A Codex process never inherits `CODEX_API_KEY` or `OPENAI_API_KEY`, the headless run beside a tab included, since an
  exported key would bill a ChatGPT or Bedrock profile's turns to an API account. A key profile's key is given to it.
  An OpenAI key profile whose file is empty falls back to `OPENAI_API_KEY`, given explicitly, as before profiles.
- Each Codex turn starts on its profile as it is when the turn starts, a queued turn included. A profile that can't
  run one then holds the message, and the rest of the queue goes back in the box too.

**A sign-in's folder**

- Its own entries are its login, its account file and the account's other files below. Everything else in
  `~/.claude` is linked, again at each start of a tab on the profile. The rule: everything is linked but what is tied
  to the account, its organization, a token, a remote or cloud session, a daemon or server, a lock, or telemetry and
  usage. The conversations and their side files, and the user's setup, stay shared.
- Only a profile's folder is prepared or removed: its path, resolved as the kernel sees it, must be exactly
  `<profiles folder>/<id>/claude`, where `<id>` is one name (not `.` or `..`) and the profiles folder,
  `~/.config/agentic-works/profiles`, is resolved the same way. Anything else is refused, and nothing is changed: a
  folder outside the profiles folder, the profiles folder itself, a profile's own folder (its key files sit beside
  `claude/`), or a folder inside `claude/`. To prepare, a `~/…` spelling is joined to the home first, which takes `..`
  by text; the folder is then resolved as the kernel sees it (`..` taken through links), and the checks and every
  operation use that one path. To remove, a path with `..` is refused, and the folder's parent is resolved, so a
  folder that is itself a link goes alone.
- A second check refuses, again changing nothing, a folder that `~/.claude` runs into. The way to `~/.claude` is
  followed name by name, as the kernel follows it, through every link of its chain; more than 40 links (the kernel's
  own limit on Linux), as in a loop, is refused as a way that can't be told. The folder is refused when a place on
  that way lies inside it (a link at any hop, or a folder the way passes through), or when the way's end is the
  folder, lies inside it or holds it. This is by name and by device and inode, so another spelling of the same place,
  such as a different case on a case-insensitive volume, or a bind mount, is caught too. A `~/.claude` that is itself a
  link to a folder is read through.
- What the folder made merges into `~/.claude`'s entry as the kernel sees it, through any link at any level (to a
  dotfiles repository, or to another disk). When that can't be done, the folder's entry stays, is not linked, and is
  reported; what was already copied into `~/.claude` stays there, since a duplicate loses nothing. It can't be done
  for:
  - a child that can't be read. A child counts as not there only on `ENOENT`; any other error from `lstat`, `readdir`,
    `readlink`, `stat` or `open` on it fails the entry, as for the children of a folder without the search right;
  - a dangling link, or a file where a folder is;
  - something that is neither a file nor a folder, such as a FIFO, a socket or a device: only regular files are
    copied;
  - a destination that is the profile's folder, lies inside it or holds it, at any level (say a `~/.claude` entry, or
    a child of one, linking into the folder), since what goes there is deleted with the folder's entry. A folder is
    compared by name and by device and inode. A file is compared by the folder it is in, not by its inode: a file
    hard-linked to `~/.claude`'s (as `cp -al` makes) is a second name of it, with the same time, so nothing is copied,
    and the entry is linked.
- A folder the move makes in `~/.claude` is made 700, filled, then given its source's mode with `chmod`, which the
  umask doesn't cut, so a read-only one is filled before it becomes read-only. If filling it fails, it stays 700, and
  it is still 700 once a later start finishes filling it (700 is the safer mode). Removing (an entry after its move, or
  the whole folder) first gives any folder there that lacks it its owner's write right, never read or search: one the
  owner can list and search (555, say) empties, and one whose children can't be listed or looked up makes the removal
  fail, and they stay.
- A link the folder made inside a directory is carried over when `~/.claude` has nothing by that name, and dropped
  otherwise. One that points inside the entry being moved points at the same place in `~/.claude`'s entry: a relative
  link that only goes down, through no link, keeps its text; any other gets that place, as `~/.claude/<entry>/…`, for
  an absolute target. So it still leads there once the profile is removed. Any other link gets an absolute target: the
  place it pointed at, its folder resolved and its last name kept. A link whose place can't be told fails the entry.
- An entry that fails stays as it was and the rest go on. A folder is removed only when it is a profile's folder, and
  never when the second check above refuses it (for a link, the folder the link is in), as when the profiles folder is
  a link into `~/.claude`. `isDefaultFolder` gives false for a path that can't be resolved. `accountEmail` reads
  `~/.claude.json` for `~/.claude`, and otherwise `.claude.json` in the folder resolved as the kernel sees it; it
  gives nothing for a path that can't be resolved.
- When Claude Code has replaced a link with a file, the next start compares the two:
  - a file newer than `~/.claude`'s goes over it, through a temp file, keeping the mode of `~/.claude`'s, and the link
    comes back;
  - an older one is dropped, and the link comes back.

  A directory made in the folder moves its new entries into `~/.claude`'s, then is linked. No list of such files is
  kept: any of them is treated so.
- An entry Claude Code made in the folder that `~/.claude` lacks (not an own entry, not a link) moves into `~/.claude`,
  then is linked, so sharing goes both ways. Otherwise a profile started before `~/.claude` had `projects/` would keep
  its conversations to itself, and a later switch to a profile on `~/.claude` (or a gateway, API key or Bedrock
  profile, which run on `~/.claude`) could not resume them. While `~/.claude` does not exist, the entry stays and moves
  at a later start. `projects/` itself is made in `~/.claude` at a profile's start where it is missing, and linked: a
  conversation kept in one account's folder until its next start couldn't go on with another account (note 232).
- Copied into its `.claude.json` at each start: `mcpServers`, and each project's `mcpServers`, `allowedTools`,
  `hasTrustDialogAccepted`, `enabledMcpjsonServers` and `disabledMcpjsonServers`.
- Files are opened so that nothing waits on a FIFO or writes through a link:
  - `.claude.json`, the folder's or `~/.claude.json`, is read only when it is a regular file: it is opened without
    waiting (`O_NONBLOCK`) and checked with `fstat` before it is read. Anything else, such as a FIFO, is taken as
    unreadable: the account files are left as they are, and `accountEmail` gives nothing.
  - A file is written over another through a temp file beside it, `<file>.<pid>.tmp`, renamed over it once whole: the
    profile's `.claude.json`, and a newer file the move carries into `~/.claude`. The temp file is always made new
    (`O_EXCL`), so anything already at that name, such as a FIFO or a link, fails that write at once instead of making
    it wait or being written through. The file it would go over stays as it was; for the move, the entry fails. What
    was at the temp name is then removed (a link itself, never what it points at; a folder there stays), so the next
    start's write goes through.
- Where Claude Code keeps an MCP server's OAuth sign-in: in the login, under `mcpOAuth` in `.credentials.json` (or the
  Keychain entry). The bundled binary reads `mcpOAuth` from the same store as the login, never from `.claude.json`
  (`(await zn().readAsync())?.mcpOAuth`, `S?.mcpOAuth?.[H]`), and builds that file's path as `join(configDir,
  ".credentials.json")`. It is not linked, and nothing is copied from it.
- The own entries, from the `hc` set of config-folder names in the bundled Claude Code (2.1.321, in
  `@anthropic-ai/claude-agent-sdk` 0.3.321, a list of what is not copied into a runner's host config). A new Claude
  Code may add files, so the list is checked again on each upgrade. By reason:
  - the login and the account file, with its snapshots: `.credentials.json`, `.claude.json`, `.claude.json.backup`,
    `backups` (rotating snapshots of `.claude.json`, so a shared folder would mix accounts' snapshots);
  - tokens: `.session_ingress_token`, `.oauth_token`, `.api_key` (read beside the login) and `hfi-auth.json` (cleaned up
    with it);
  - the organization's settings and limits: `remote-settings.json` and `policy-limits.json` with `.signature.json` and
    `.signature-iat.json` (`["policy-limits.json","remote-settings.json"].flatMap((e)=>[sig(e),sigiat(e)])`),
    `policy-limits.json.stamp.json` (holds the signed-in identity's hash), `remote-settings.json.synced-at` (Claude Code
    logs "sync stamp path is a symlink; not writing through it"), `remote-settings-consent.json` and
    `remote-settings-helper-consent` (the consent to apply them);
  - caches bound to the account: `mcp-needs-auth-cache.json` (MCP servers waiting for a sign-in, claude.ai connectors
    among them), `mcp-discovery-cache`, `statsig` (older; the feature-flag cache now is `cachedGrowthBookFeatures` in
    `.claude.json`), `state` (holds `unattended-serving-consent.json`, `device-unbound-creates.json`) and
    `stats-cache.json`;
  - remote and cloud sessions, servers, daemons and the live sessions: `remote`, `remote-control`, `teams`, `ccr`,
    `ccr-home-seed.json`, `bridge-spawn`, `server-sessions.json`, `seed-admin`, `daemon`, `jobs`, `sessions`,
    `systemd`, `shares`, `file-transfers`, `active-time.json`. A lock or live session of one tab must not move into
    `~/.claude` when a second tab starts, which is why `sessions` and the locks are own;
  - locks: `computer-use.lock`, `server.lock`;
  - telemetry and usage: `telemetry`, `usage-data`, `feedback`, `feedback-bundles`, `uploads`.

  Besides the list, a name guard: an entry whose name holds `token`, `credential`, `secret` or `auth` (any case), or
  ends in `.lock` or `.pid`, is own whatever the list says. An own entry found as a link into `~/.claude` is removed at
  the next start, so a list that grows takes effect on folders that exist.
- Not carried to another home: if Claude Code won't copy an entry to another home when it seeds one, it isn't shared
  into another account's folder either. These are the tail of the same `hc` set, right before
  `pc=new Set(["settings.json","settings.local.json","claude.md"])`: `image-cache`, `paste-cache`, `file-transfers`,
  `mcp-skill-archives`, `stats-cache.json`, `computer-use.lock`, `server.lock`, `api-dumps`, `chrome`, `downloads`,
  `local-settings`, `project-settings`, `remote`, `remote-control`, `scratch`, `seed-admin`, `storage-v2`, `systemd`,
  and last `_O`, which is `.cc-writes` (`stagingDir: join(dirname(settingsFile), _O)`, the staging folder of settings
  and task writes in progress, so it must not move into `~/.claude` mid-write). All are own, and so is `antproto.json`,
  listed with `.claude.json.backup`, `server-sessions.json` and `stats-cache.json` beside the pattern
  `^\.host-config-snapshot-([A-Za-z0-9_.]{1,64})-(\d+)-[A-Za-z0-9]{6}$`. The name guard also takes any name starting
  with `.claude.json` (backups, and the temp files of an atomic write of the account file) or `.host-config-snapshot-`.
- Shared, from the `hc` set: `projects`, `todos`, `file-history`, `plans`, `shell-snapshots`, `history.jsonl`, `ide`,
  `tasks`, `session-env`, `loop.md`, `logs`, `debug`, `traces`, `startup-perf`, `dump-prompts`,
  `gh-pr-status-cache.json` (the gh login's, not Claude's), `cache`, and `local` (the local install of Claude Code).
  Nothing is left undecided.
- On Windows, Add offers a Claude sign-in only on `~/.claude`. A folder of its own needs links, which Windows allows
  only to an administrator or in developer mode.

**Switching**

- Claude Code's refusal is matched by "This session belongs to another account" (its code `session_owner`), as an
  error or a failed result, as read in Claude Code 2.1.321, the one the Agent SDK bundles. The copy is asked for with
  the SDK's `forkSession` beside `resume`, once per message.
- The copy's session id reaches the tab as a new session's does, and the tab resumes the copy from then on, with no
  second copy. A named tab's name goes to the copy. An open tab is found by the original's id too, here and in other
  windows, and the records of items that name the original move to the copy.
- When the copy is refused too: `<profile> refused a copy of this conversation too, so nothing was sent.` A tab with
  no profile is named `Claude` there. The message, and those queued, go back in the box.
- A message sent again after a refusal shows twice in the tab: once refused, once sent.
- If Claude refuses another account's session or Codex refuses another provider's thread, file chips travel with the
  retry. When those messages go back to the composer, their file chips return to the draft.
- A headless run for a session with no open tab runs on the Claude profile last used, else on the machine's own
  settings. Refused, it is logged with the session's id and skipped.
- Continue on a profile of the other vendor lands on that profile while it is listed, for a new conversation and for a
  return to an earlier segment alike. One removed meanwhile lands where the tab left that vendor, else on its last
  used, and the tab says so: `The profile picked is gone (removed in another window, say), so this tab <where>. Pick
  another in the footer.`
- The switch's model: the profile's name takes the one last used there, as the design says; the submenu's `default`
  takes the vendor's default; a model, that model. Agents: Continue This Tab in Codex… and in Claude… still ask.
- Between OpenAI and Bedrock, a pick hands over after the turn, as text, without the model pick. So does a Codex turn
  that starts on a provider other than its thread's.
  - The thread goes whole: its discussion as recorded, with the hand-offs it got as they came. On a return from
    Claude, what was said since follows it.
  - What doesn't fit goes in a file named with a number never used before in that tab (`<tab>-w<N>-whole.md`), so a
    later crossing never overwrites what an earlier thread was told to read.
  - A thread's provider is known only once a turn has run on it. A thread opened from the sessions list, or saved by
    an older build, may be refused once, then handed over, and its message shows twice.
  - A thread whose record can't be read holds the message, and the note names the way out: put the tab back on a
    profile of the provider the thread was made on.
  - A return to an earlier Codex segment on the other provider says the old thread can't go on there.
- A hand-off's divider names where each part was said: a Claude profile by its name, a Codex service by its own.
- Messages put back in the box come back as text: their images are dropped, as for a refused login or a stopped turn.

**Messages that wait**

In each case the message goes back in the box, and the user sends it again.

- No profile: `This tab has no profile yet. Pick one in the footer, or add one, then send the message again.` The
  pill's list opens, on Add.
- Its profile gone: `This tab's profile is gone. Pick another in the footer, then send the message again.` The list
  opens. While the file can't be read: `This tab's profile can't be found: profiles.json could not be read: <path>.
  Fix the file, then send the message again.` Nothing opens.
  - One removed in another window as the message goes counts too: the list is read once more as the profile is noted as
    last used (2026-12-24). Until then such a message went out on the machine's own settings.
- Its profile being removed: `<name> is being removed. Pick another profile in the footer, then send the message
  again.` The list opens.
- A profile that can't start now: `This tab is on <name>: <why> <what to do>, then send the message again.`, with its
  way in:
  - a Claude sign-in: Sign In;
  - a gateway: Open the File, the profile's own file;
  - an Anthropic API key: Connect Claude…;
  - Claude's Bedrock: Open settings.json;
  - ChatGPT: Log In and Device Code, saying so when Codex has refused the login;
  - an OpenAI key: where to save one, its file, or `OPENAI_API_KEY`;
  - Codex's Bedrock: the AWS settings it needs, with Use ChatGPT.
- A login Claude Code refuses: `<name>'s login no longer works: <why>. Sign in again, then send the message again.`,
  with Sign In.
- Buttons on notes from before profiles act only where they still apply.
  - Log In signs in the tab's sign-in profile, or says it is signed in already. On a tab with no profile it opens the
    list. It never signs `~/.claude` in by itself.
  - Leave the Gateway takes the tab off it, onto no profile, and opens the list.
  - Use Subscription and Use API / Bedrock put the tab on that way's profile.
- The footer's Log In, and Agents: Log in to Claude (subscription), sign in the profile of the tab they are under (the
  active tab, for the command) when it is a sign-in; otherwise `~/.claude`, as before.

**Keys**

- The OpenAI key's file is `~/.config/agentic-works/openai-key`. The key moves there from VS Code's secret storage,
  then is deleted from secret storage.
  - The move runs at each start while secret storage holds the key, not only at the upgrade.
  - It writes the file, mode 600, only when the file is missing or empty, and deletes the secret only once the file
    is written. A missing file is made without replacing one another install made meanwhile; that one is then read as
    a file found there.
  - A file with the same key: the secret is deleted, and nothing is written. A file with another key is left as it
    is, the secret kept, and that is logged: two installs, each with its own secret storage, never overwrite each
    other's key.
  - When secret storage can't be read, the log says only `Secret storage can't be read (<why>); an OpenAI key there,
    if any, stays there.`, once per start.
- A key or gateway that a profile was added with is kept in `~/.config/agentic-works/profiles/<id>/`, as
  `anthropic-key`, `openai-key` or `gateway.env`. Change… writes a key into the profile's key file, or into one of its
  own there when it has none.
- Key and gateway files are written through a temp file in the same folder, mode 600 from the start, flushed to disk,
  renamed over the file. A file that is a link keeps pointing where it did: its target is written. A sign-in folder's
  own files are written another way, never through a link, since a link there could lead to `~/.claude`'s account
  file.
- Add checks an OpenAI key against `https://api.openai.com/v1/models`. A key is trimmed before its check and its save.

**The upgrade**

- It runs once per install, marked by globalState `perch.profiles.upgraded`. Whether the install ran before is read
  first, since the mark would count.
- It marks Connect Claude's profile as the walkthrough's: the company's when that was the gateway with a company file.
- It makes the Codex profile of `perch.codex.backend` when that was set, whatever its value, and notes it as Codex's
  last used. Unset makes none.
- Connect Claude's recorded way, and an earlier build's choice of the gateway for new tabs, steer new Claude tabs only
  until a Claude profile is noted as last used.

**Adding and changing a profile**

- Add from the Connections page moves no tab. The panel lists Name, then Claude's ways, then Codex's.
- "Connected", for the tab Add was opened from: a key, gateway or Bedrock profile once its check has passed; ChatGPT
  once its login is there; a Claude sign-in once its login lands, or at once with Use This Login. A sign-in whose wait
  runs out moves no tab, nor does a profile removed during that wait. The move is a pick: within the vendor as the
  list picks; to the other vendor with the model last used there.
- A tab working on a turn: within its vendor it moves after the turn. To the other vendor it stays, with `<name> is
  added. This tab is working, so it stays where it is: pick <name> in the footer once the turn has ended.`
- Save anyway moves no tab. Its texts: `Added <name>, unchecked.`, or for Codex's Bedrock `Added <name>, though no AWS
  credentials were found.`; then, from a tab, `The tab it was added from stays where it is until <name> is picked in
  its footer.` Change… says `Saved <name>, unchecked.` and `Saved <name>, though no AWS credentials were found.`
- A check that answers after the panel has closed, or turned to another mode, is dropped, and nothing is saved. So is
  one of Connect Claude's own; a subscription login that lands meanwhile is still recorded.
- Add's gateway form has the model names today's gateway form has; a gateway saved anyway keeps them.
- Change…, titled "Change a Profile", is there for a gateway, an Anthropic API key, Claude's Bedrock, an OpenAI key and
  Codex's Bedrock, and since 2026-12-06 for every profile the user added (A profile's icon, below). The name may
  change, checked against the others'. A key left empty keeps the one saved, which is checked again, unless the Save
  changes only the name or the icon.
- Change… restarts a Claude tab on the profile only when what its process starts with has changed: the gateway's
  variables, the key, or Bedrock's AWS profile and region.
  - Between turns at once: `<name> changed, so this tab takes it up from the next message; the conversation
    continues, the prompt cache starts over.`
  - During a turn, after it: `<name> changed. This tab takes it up after the current turn.`
  - A rename restarts nothing. A Codex tab takes the change at its next turn.
  - A gateway's file changed in any other way (Connect Claude's form, Change… in another window, by hand) reaches each
    tab on it as its next message is sent, and the tab says so (2026-12-23: [note 101](101-agentic-works.md), *A new
    gateway key reaches the tabs already open*). So does a change to the models named for Bedrock in
    `~/.claude/settings.json`, on each Bedrock tab (2026-12-24), and a new Anthropic API key, on each tab on that key
    (2026-12-25: [note 213](213-agents.quality-and-open-work.md), *Backend-correct tabs*, 10).
- The company's Change… is Connect Claude's own panel, where the company's key is set. Saved, it sets up the company's
  profile as Connect Claude does, its mark and Claude's last used included.

**The Connections page**

- A profile's row is `profile:<id>`. A Claude sign-in's line reads `Signed in as <email>`, ChatGPT's `Signed in with
  ChatGPT` (Agents doesn't read Codex's login file for an account), and the others `Connected with <…>`.
  - A sign-in's email shows only while it is connected and its account file names one.
  - A Bedrock row names the profile's own region. Without AWS credentials (an exported Anthropic API key isn't one) it
    is signed out, with `No AWS credentials were found on <host>.`
  - A gateway row takes the company gateway's name when it is the company's profile, or when its address is one of
    the company file's.
- The walkthrough's row has Connect Claude's control instead of its way's buttons, with Rename and Remove when it can
  be removed. The other rows have:
  - Sign In, for a Claude sign-in: "Runs Claude Code's sign-in for this profile, in a terminal.";
  - Log In and Device Code, for ChatGPT, with today's Codex texts;
  - Change…, for the rest, which opens the panel on that way's form: "Opens this profile's form, to change it and
    check it."

  Since 2026-12-06 a sign-in's, ChatGPT's and the walkthrough's rows (the company's excepted) also have Change…, after
  their own controls, with "Opens this profile's name and icon, to change them." (A profile's icon, below); for a
  profile that can have a label (note 232), "Opens this profile's name, icon and label, to change them."
- What it stopped: `<n> Claude tabs on this profile`, or `<n> Codex tabs on this profile`, and `1 Claude tab on this
  profile` for one. With nothing from Agents: `New messages in Claude tabs.` or `New messages in Codex tabs.`
- Before Agents first answers, and after it has run past its time to answer, Claude's place shows today's `claude` and
  `codex` rows ("Not checked yet", "didn't answer in time"), with their live controls. A timeout drops the profile
  rows, and which one was open. So does an Agents that is on but not running, or an older part, which answers with
  those rows. A running Agents with no profile shows `＋ Add a profile…` alone, in Claude's place.
- The Sessions view's Connections button opens the page at the active tab's profile row, or at no row for a tab with
  none. The row is picked even before the page has drawn it, while Agents' answer may still bring it.
- Profile names wrap anywhere, so a long one shows whole, in its row and its details. A name keeps a width of about
  6em, so it never shrinks to a letter per line beside a long status.
- A row's buttons act only while the row is on the page and Agents runs. An action a profile hasn't, or one there
  isn't, does nothing, and the output says so.

**Rename and Remove**

- Rename trims the name. The same name does nothing. The name is checked against the list as it is typed, and again
  as the file is written. The company's profile has neither Rename nor Remove, nor has its sign-in profile (note 821).
- Renaming in the footer's list *(my calls)*:
  - The ✎ is a button in the name's box, so it sits after the name; a long name is cut and the ✎ kept. It is not in the
    Tab order and is hidden from screen readers, as a button inside a menu item isn't announced: the row gives F2 as
    its shortcut (`aria-keyshortcuts`) instead. Its tooltip reads `Rename this profile (F2)`.
  - The field takes the name's place, the row's way still beside it, and the line under it reads `Enter saves · Escape
    cancels`, or why the name can't be used, with a ⚠. The list keeps its width while the field is open. Starting closes
    a submenu open beside another row.
  - The page checks with the host's three rules and words (profiles.js `nameError`); a page test holds them alike.
    The host checks again, against the list as it is then: Rename on the Connections page and the list share that
    (`renameTo`).
  - The page sends `renameProfile` with the id and the trimmed name, and shows the name in the row at once. The host
    answers the page that asked with `profileRenamed`, with an error or none. Saved, the tabs message carries the name
    to the pill, the Connections page's rows and other windows. Not saved, the row puts back the name the list has and
    says why under it: `The name could not be saved: <the store's reason>.`, or the check's reason (taken, empty, too
    long, no longer listed). The output says it as well.
  - The field's keys are its own: they don't reach the row or the list, where Enter and space pick, the arrows move
    and Escape closes. A click in the field or its row picks nothing. Clicking another row picks it, as ever, and the
    name typed isn't saved. One row at a time: another's ✎ or F2 puts the first back.
  - While the field is open the list isn't drawn again; what came meanwhile, a turn starting or a profile added in
    another window, is drawn once it is done. Whenever the list is drawn again, the focus stays on the same profile's
    row, or on Add, instead of going to the first row.
  - A row a turn disables, the other vendor's, can still be renamed. The arrows reach it, though Enter and › still do
    nothing there, and the pointer reaches it for its ✎, which isn't dimmed with the rest of the row. A click on it
    now leaves the list open.
  - The Connections page's Rename is as it was: its box and its messages.
- Remove deletes a folder only when it is exactly `profiles/<id>/claude` of a sign-in that made it, and a key or
  gateway file only when it is directly in `profiles/<id>/` and the profile made it. A profile naming anything else
  (`~/.claude`, Connect Claude's key, a list written by hand) is only taken off the list.
- Its question says what goes, as the folder is then: its own, a link (only the link goes), or not its own (only that
  entry goes). If what goes has changed by the time it is answered, in another window say, it asks again.
- One Remove of a profile at a time: another meanwhile does nothing.
- While a folder goes, no process starts on it: a message on it waits, as above, and Sign In, merge notes and model
  lists on it wait too. This window's runs on it end first: its tabs' processes, its sign-in terminal and its
  headless runs. Other windows' processes are not ended.
- The folder is settled before the sign-out: what runs made there moves into `~/.claude`. If that fails, or leaves an
  entry that is neither the profile's own nor a link, the profile stays, and Remove names what is left. With no
  `~/.claude`, a folder holding anything a run made can't be settled, and Remove says so.
- A folder not there yet is made by the settle, then signed out, so a Keychain item left for its path goes too.
- The sign-out runs `<the sign-in's program> --settings <every cloud off> auth logout`, with `CLAUDE_CONFIG_DIR` set to
  the folder and a sign-in's environment (every cloud off there too, the variables that outrank a login blanked,
  `CLAUDE_SECURESTORAGE_CONFIG_DIR` removed), for 15 s at most. A failure is logged, and the removal goes on. It leaves
  the machine's Console account alone (What a profile runs with).
  - *Every cloud, and Claude Code's own kind of gateway, since 2026-12-24.* Only Bedrock and Vertex were off before.
    With another one on, Foundry say, Claude Code forgets the login here and says it has logged out, but doesn't end it
    at Anthropic, where it stays good.
  - Tried with Claude Code 2.1.321 on Linux, in a network of its own, with a made-up login and a stand-in for
    Anthropic: each of the six clouds and that gateway, switched on in `~/.claude/settings.json` and by an export.
    Before, the login wasn't ended in 9 of those 14; now it is in all of them.
- No sign-out runs through a link: only when `profiles/<id>/claude` is not a link and is exactly the profile's own
  folder. For a link, only the link goes, and Remove says so.
- When Remove stops, it says what it had done by then, as `It stays in the list, but it has been signed out and the
  turn running on it was stopped: Sign In on its row signs it in again.`
- A Remove in one window, while another window's process still runs on that profile, can leave its folder behind,
  recreated and unlisted, to delete by hand.

**Usage readings**

- A sign-in profile's reading is of its own folder's login: `.credentials.json` there, or, on macOS, the Keychain item
  Claude Code names after the folder. That is `Claude Code-credentials`; for a folder other than the default, then `-`
  and the first 8 hex digits of the SHA-256 of the folder as `CLAUDE_CONFIG_DIR` gives it, NFC-normalized.
- `security` gets 2000 ms, as Claude Code's own probe does. A reading found, or found missing (exit 44), is kept 5 s;
  any other failure, such as a timeout or a locked Keychain, 60 s. Only what the meter uses is kept, never the refresh
  token.
- Such a failure says nothing of whether a login is there, so it isn't read as signed out *(since 2026-12-28; builder's
  call)*: "the login in the macOS Keychain could not be read". The last reading stays, dimmed, with refresh, and the
  Connections row reads `Not checked yet`, with that as its reason; it read signed out. Where there never was a reading
  the footer still reads `log in`. The pill still says signed out, and holds a message, until the Keychain is read
  again, within a minute; the row of a group's account says so too.
- A folder's reading is asked for when a tab on it shows, if the reading is due ([One reading for every
  window](#one-reading-for-every-window)). A turn's end asks nothing (until 2026-12-07 it did, at most once a minute
  per folder).
- The pill's ⚠ reads a profile at most every 5 s, so drawing tabs runs no `security` each time. A send reads afresh,
  and the pill then shows what it found.
- The gateway budget is read while any tab runs through the window's gateway file, and shows on the company's profile.
- **An answer with no window** (seen 2026-12-05 for an Enterprise seat billed per use). Every window field was null and
  `limits` was empty. The spend this period was in `extra_usage`: `monthly_limit` and `used_credits` in minor units of
  `currency`, `utilization` its percent used, `decimal_places`, and `is_enabled`. That is the block Claude Code 2.1.337
  reads; its schema says `is_enabled` "is false while extra usage cannot cover sends". The answer also had a newer
  `spend` block with the same figures, which Claude Code doesn't read, so neither does the meter. Rulings (mine):
  - Windows come first, from `limits` or, when that list is empty, from the window fields; only an answer with no
    window reads the spend. A personal plan's extra usage beyond its windows is not shown.
  - The share is `utilization` rounded to a whole percent, else worked out from the amounts, so left and used add up to
    100. This matches the percent Anthropic's own answer gives. The gateway budget floors its share left instead.
  - The footer reads the percent alone, with no countdown, since the answer gives no date. It is amber under 25% left
    and red under 10%, as a window is. The hover reads "Monthly spend: 91% left, $454.50 of $500.00 ($45.50 used)", or
    "9% used, $45.50 of $500.00" when the display setting is `used`. The panel's row is titled `limit` rather than
    `window`, and its resets cell reads "not reported".
  - While `is_enabled` is false the reading is red, whatever is left. The hover and the panel say spending is off.
  - A spend with no limit, or none at all, with no window either, is an answer with no limits: `—`, and "the plan
    reports no limits" in the hover. It is no longer an unexpected answer, so the Connections page reads the login as
    connected. A body that names none of `limits`, `five_hour`, `seven_day` or `extra_usage` is still unexpected.
  - Money is formatted in en-US for the currency given; with no currency Intl knows, the figure alone.
- **A login not used for a while** (seen 2026-12-05). `~/.claude`'s access token had run out 8 hours after it was
  written, with nothing running on it, while another profile's own folder was signed in again. That sign-in wrote only
  its own folder's file. Rulings (mine):
  - The login is idle when its access token is past `expiresAt` and it can be renewed: `refreshToken` is a non-empty
    string, and `refreshTokenExpiresAt` is not past. That field is in ms, as `expiresAt` is; a file without it
    (`~/.claude`'s had none) counts as renewable. With no refresh token, or one past its time, the error stays
    `token-expired`, as does a 401 or 403.
  - The meter asks nothing with a token past its time, renewable or not. The extension never renews a login itself,
    since a renewal rotates the refresh token under Claude Code. The reading comes back at the first ask after Claude
    Code has renewed the login. Until 2026-12-07 the end of the next turn on that login made one; a turn's end asks
    nothing now ([One reading for every window](#one-reading-for-every-window)).
  - The words: idle reads "this login hasn't been used for a while; Claude Code renews it with the next message sent
    on it". `token-expired` now reads "the Claude login has expired or was refused; sign in again". It read "…; run
    Claude Code once to refresh it", which no longer fits, since a login Claude Code can renew now reads idle.
  - The footer shows the last reading, dimmed, or `—` where there never was one, and its hover and the panel give the
    idle line. The panel offers refresh, not log in.
  - The Connections row is connected: `Signed in as <email>` when the account file has one, with the idle line as its
    note. A connected row starts closed, so the note shows when the row is opened.
  - A send is not held. A send checks only that a login is there (`profileReady`), so Claude Code gets the message
    and renews the login. That is also so for a login that can no longer be renewed or that Anthropic refuses: the
    message goes, and Claude Code's error shows in the tab, rather than the wait that Switching describes.
  - A refresh token revoked elsewhere reads idle, since the meter can't tell without using it. The next message sent
    on it finds out, in the tab.
- A known limit: Claude Code 2.1.332, the VS Code extension's, can split a large login into encrypted `-overflow-`
  Keychain items. The meter reads such a login as signed out, as it read `~/.claude`'s before profiles, and so the
  footer reads `log in`. The bundled 2.1.321 can't read them either.

**The footer and Connect Claude**

- The pill's name is cut at 16 characters' width.
- Without a profile to run on, the pill reads `no profile` for none picked yet, `profile gone` for one removed,
  `profiles unreadable` while the file can't be read, or the way's name for a way whose profile can't be set up yet.
  Each but the first shows ⚠, and the tooltip says why.
- When the list opens for a tab with no profile, `＋ Add a profile…` has the focus.
- The pill's order is the Connections page's: the user's (The footer's order and its plug, below). Until 2026-12-05 it
  was the company's first wherever the file had it, then the rest as they were added.
- An open list is drawn again when the profiles change. A pick of a profile gone since says so.
- Long names are cut or wrap in the list's rows and in the usage panel's Profile cell.
- The other vendor's submenu asks for its models each time it opens.
- One profile carries the walkthrough's mark. With two marked (two installs' upgrades, say), the first in the list's
  order counts, as on the Connections page.
- Connect Claude logs which profile it set up, by name and id, and whether it made, reused or edited it.
- When the list can't be written, Connect Claude still records its way and says Saved, as before profiles: the login,
  key or file is saved. No profile is set up, so the tick and new tabs follow what they did before, and the log says
  why.
- Get started's tick: on the walkthrough's profile; with none marked, Claude's last used, else its first listed (the
  company's on a company install); with no Claude profile, none.
  - A gateway profile ticks once its key's check has passed: checked for this key, not refused, not still checking.
    One on a file of its own ticks once something has checked its key (the Connections page, a tab's send, a save);
    nothing checks it just for the tick.
  - Any other way ticks when it can start a process now, read afresh: Bedrock with AWS credentials only.
  - A key in the environment no longer ticks it, for an API key or for Bedrock.
- The installer's first tab reads only each vendor's last used profile, else its first listed. A key in the
  environment, a gateway file no profile uses, and `agents.claude.defaultBackend` no longer count.
- The description of `agents.claude.defaultBackend` says Connect Claude ends it too.

**The footer's order and its plug** (2026-12-05, my calls)

- The order is the file's: `profiles` in `profiles.json`, as shown. No field is added, so `version` stays 1. An older
  build reads the file as before, the company's first and the rest in the user's order, and its own changes (a rename,
  a profile added or removed, the company's renamed) keep the order. A company profile that comes, or comes back, is put
  first; a profile added goes last. The company's sign-in profile, coming or coming back, goes just before the
  company's, wherever that is (note 821).
- The page sends `moveProfile` with the profile's id and `before`, the id of the profile it now goes before, or null
  for last. The host judges it on the list as it is then (`moveTo`, beside `renameTo`) and answers the page that asked
  with `profileMoved`, with an error or none: `That profile is no longer listed.` for either profile gone, or `The
  order could not be saved: <the store's reason>.`. A move to where it is writes nothing. The output says
  `profiles: <id> moved before <id>`, or `moved last`.
- The list shows a move at once. While moves are out, the host's tabs messages don't draw the list over them; once the
  last answer has come, it is drawn from the host's list, which puts back a move not saved, and that row says why. A
  list closed meanwhile forgets them, and one opened again follows the host at once.
- A drag starts once the main button's press has moved 4 px either way. Only the pointer that pressed counts, and its
  row holds it (pointer capture), so the drag goes on outside the list. The line goes where the pointer is, above or
  below a row's middle; where the row would land in its own place there is no line, and letting go there moves
  nothing. The click the browser sends after a drag is dropped, so nothing is picked. A list drawn again while a row is
  pressed, before it drags, forgets the press; while a row is dragged the list isn't drawn again, and what came
  meanwhile is drawn when the drag ends, a pointer the browser takes back (`pointercancel`) included.
- A drag puts back a name being typed in another row, unsaved. A name being typed keeps its field's keys and pointer:
  its row neither drags nor moves.
- The rows select no text (`user-select: none`), so a drag selects none; a name being typed is still selected in its
  field.
- The line is drawn in `--vscode-list-dropBetweenBackground`, VS Code's colour for a drop between a list's items, else
  the focus border.
- Every profile's row takes the focus, a row a turn disables too, and `aria-keyshortcuts` names `Alt+ArrowUp
  Alt+ArrowDown`, after `F2` on the rows that rename. Alt with an arrow does nothing on Add or a model's row.
- The plug is a button at the end of Add's row: `Connections, at this tab's profile` in its tooltip, `Connections` for
  screen readers. ArrowRight on Add reaches it, ArrowLeft goes back, Enter or space opens the page; it isn't in the Tab
  order, as the ✎ isn't. The page sends `openConnections` with its tab's id, and the host opens the page as the Sessions
  view's button does (`openConnections`, given that tab): at its profile's row, at none for a tab with none or gone.
  Each page is told `connectionsPage` with `has`: when it is ready, while Agentic Works' page is there, and whenever
  that changes (as perch.connectionsPage does); an open list is drawn again.
- Known limits: a long list doesn't scroll as a row is dragged to its edge (Alt+↑/↓ make long moves). Two installs that
  share a HOME, one without the company file, still take the company's profile off and put it back first at each
  start, so its place is lost there. On touch, a drag the browser takes for a scroll moves nothing.

**A profile's icon** (2026-12-06, the plan's calls)

- The file, `~/.config/agentic-works/profile-icons.json`, is an object by profile id, each entry `{ "icon": "<id>" }`.
  The ids are `claude`, `codex`, `cube` and `company`. An entry that names no icon is dropped as the file is read; one
  with fields this install doesn't know is kept as it is when another profile's entry is written. It is written whole,
  for its owner only, as the accounts file is.
- Agentic Works' own drawings are one list, the cube its only entry: each its id, its name, and its still and moving
  files for a light and a dark theme, in the part's `media/`. They are offered after Codex's and before the company's,
  and always, since they ship with the part. A later drawing is one more entry and its files.
- The cube's files are made by `scripts/cubeIcon.js`, kept in the repo and not shipped. A test holds the shipped files
  to what it makes, and its frames to the drawing described.
- Save takes an icon this install knows, offered here or not. "Picked in this panel" is a tile clicked, or reached with
  the arrows. The pick holds until a Save keeps it or the panel shows another profile, and meanwhile the panel shows it
  in place of the profile's icon.
- What changes the way's settings: a key typed that differs from the saved one (an Anthropic, an OpenAI or a gateway's
  key); a gateway's address that differs from its file's, or a model name that differs from its file's, one emptied
  included; Bedrock's AWS profile or region as the form reads them, against those it was filled with (the profile's
  own, else Connect Claude's, else the default region), or a form that can't be read. Codex's Bedrock has none, and a
  line form none: its Save never checks. An emptied model name counts because Save writes it into the gateway's file,
  clearing it.
- A Save goes in this order: the check first, for one whose settings changed (or nothing did); then the list is
  written; then the icon is kept; and only then does the panel show the profile as it now is, its icon included, and
  say what was saved.
- A sign-in with no account kept reads "Claude sign-in. To sign in as another account, remove the profile and add it
  again." The walkthrough's line comes first, whatever the profile's way. The walkthrough's profile is the first
  marked, as the Connections page's rows pick it.
- On the Connections page, the walkthrough's row has Change… after Connect Claude's control, and its details the name
  and icon text. Where the company's profile holds that control, its row has no Change…: the company's profile isn't
  changed there. Change… is the quieter button beside another, and the main one alone, as today. Connect Claude's
  control counts as another, so on the walkthrough's row Change… is the quieter button.
- When the icon can't be kept after another text, such as "Saved <name>, though no AWS credentials were found.", the
  panel adds " Its icon could not be kept: <why>." The output says it too, as it does when Remove can't delete a
  profile's entry; the rest of Remove is done.
- The Icon row's tiles show the editor tabs' still files, the theme's light or dark one. The pages draw a profile's
  places from one mark per icon, tinted as the vendors' marks are today: Claude's in its orange, the rest in the text
  colour.
- A tab with no profile shows its vendor's icon, where that is offered, as today.
- The panel's words: the row's label is `Icon`, and a line form's button `Save`. The line under the title reads
  "Change its name, its icon, or its settings. Its way stays: for another way, add a profile.", and on a line form
  "Change its name, or its icon.", or for one that can have a label (note 232) "Change its name, its icon or its
  label." For a profile no longer listed, the Icon row is hidden, as the name is.
- Known gap: Change…'s panel may read only the folders it was opened with. An icon whose files appear elsewhere
  meanwhile (a company file changed, a vendor's extension installed) shows a broken tile until the panel opens again.

**Undecided, for Sean.** A `~/.claude` sign-in's process and its Sign In terminal still inherit a `CLAUDE_CONFIG_DIR`
exported into VS Code, while the meter reads `~/.claude` and its default Keychain item. That was so before profiles.
There are two ways out:

- follow the environment's folder for the default profile, the meter included: the profile on `~/.claude` then runs
  on, and reads, the folder the environment names;
- or drop the variable for that profile, so `~/.claude` means `~/.claude` for its process, its Sign In and the meter.
  Other parts of Agentic Works read the variable too: the sessions list, hand-offs, permissions, the explorer's
  skills, agents, commands and MCP servers, and the secret check's hooks. This way out has to drop it there as well, or
  the sessions list misses that profile's conversations. Terminal `claude` still uses the exported folder.

Until one is chosen, a user who exports `CLAUDE_CONFIG_DIR` into VS Code sees `~/.claude`'s reading for that profile.
Request headers set in that folder's `settings.json` go with every tab that reads it, whomever they are for
([note 213](213-agents.quality-and-open-work.md), *Backend-correct tabs*, 11).
The Sign In terminal gives `CLAUDE_CONFIG_DIR` exactly as that profile's process gets it, so whichever way is chosen,
the two follow it together.

**Left to check live.** The tests stand in for Claude Code, Codex, the Keychain and the page. These need the real
ones, with Sean's accounts, on his machines, in a real window, so he checks:

- ~~what the usage endpoint answers for a Claude Enterprise login~~: checked 2026-12-05. A seat billed per use answers
  with no window, only its spend this period (Usage readings, in the build rulings). Still to see: a seat with its
  spending off (`is_enabled` false), and whether its sends are then refused, as the reading says;
- whether his org refuses another account's session, and that the copy then works;
- on a Mac, the Keychain entry Claude Code makes for a folder of its own;
- after a copy, that the next message goes on in the copy with no second copy, that is, that the first `session_id`
  of a real `--fork-session` run is the copy's; and that the refused message isn't written into the original's
  transcript;
- whether Codex writes a refused turn's input into the old thread's rollout. If it does, the whole hand-off ends with
  that unanswered message, and the message is sent again: it shows twice, and nothing is lost;
- ~~that the real `claude auth logout` takes `--settings` before `auth`, and ends without a prompt~~: tried 2026-12-24,
  on Linux, with 2.1.321 (Remove, in the build rulings). Still to see: that on a Mac it removes that folder's Keychain
  item;
- that after Remove's sign-out, the folder goes in one Remove;
- the Connections page in its 440px column with Jira connected, and in a narrow editor pane: names wrap, and none
  collapses;
- whether Claude Code keeps transcript files open. That decides how much is lost when a start settles an entry
  `~/.claude` lacked while another tab's process on the same profile writes into it;
- the Sign In terminal on Windows: the program run with no shell, in the sign-in's environment, and the login landing
  in the profile's folder;
- renaming in the footer's list, in a real window: the ✎ after the name on hover and on focus, F2 reaching the page
  rather than one of VS Code's own F2 bindings, the field's height and the list's width while it is open, and the ✎ on
  a row a turn disables;
- moving in the footer's list, in a real window: the drag and its line, the click after it picking nothing, a drag
  let go outside the webview, Alt+↑/↓ reaching the page rather than VS Code's own bindings, and the plug's look at the
  end of Add's row;
- a profile's icon, in a real window: the cube turning on an editor tab (VS Code running the `.svg`'s own animation
  there) and at the head of the working line (the footer's mark stays still since 2026-12-09); its lines at 16 px on
  a light and a dark theme; the Icon row's arrows; and two windows taking a pick from each other.

## Built

Built on branch `feat/profiles` from 2026-12-03 to 2026-12-04, from `main` at `22b2f8e` (Agentic Works 1.1.33).
Merged locally at `c532aa2` and included in 1.1.34. The plan, `docs/superpowers/plans/2026-12-03-profiles.md`,
was deleted after commit `bdce964`, the last that has it. The README describes [Profiles, in the footer](../../parts/agents/README.md#profiles-in-the-footer).

An Enterprise seat's monthly spend (Usage readings, in the build rulings) was built on `fix/enterprise-spend-reading`
from `main` at `c002be1`, merged locally into main in `b22e445` (2026-12-05) and included in 1.1.35.

The footer's mark as a picture only (What Sean decided; The footer; my call 6) was built on
`fix/footer-mark-not-clickable` from `main` at `c002be1`, merged locally into main in `aa45fda` (2026-12-05) and
included in 1.1.36.

Renaming in the footer's list (What Sean decided; The footer; Rename and Remove, in the build rulings) was built on
`feat/profile-rename-in-list` from `main` at `c274955`, merged locally into main in `3782f8c` (2026-12-05) and
included in 1.1.37.

A sign-in not used for a while reading signed in (What Sean decided; Usage readings, in the design and in the build
rulings) was built on `fix/idle-sign-in-reads-signed-in` from `main` at `16adf19`, merged locally into main in
`10af59a` (2026-12-05) and included in 1.1.37.

The user's order in the footer's list, and its plug (What Sean decided; The footer; The footer's order and its plug,
in the build rulings) were built on `works4` from local `main` at `5005464`, merged locally into main in `1a7bb95`
(2026-12-05) and included in 1.1.38.

The account a sign-in lands on (What Sean decided; The account a sign-in lands on; my calls 13-21) was built on
`feat/sign-in-account` from `main` at `5005464`, merged locally into main in `455f78e` (2026-12-05) and included
in 1.1.38. Its plan, `docs/superpowers/plans/2026-12-05-sign-in-account.md`, was deleted after commit `c1d8d1a`, the
last that has it. At the merge, Connect Claude's Log In with `~/.claude` already on another profile's account was made
to open a sign-in instead of connecting (`571d16a`; Every sign-in is given it, above): the Important item the final
review left open.

A profile's icon (What Sean decided; A profile's icon; my calls 22-29; A profile's icon, in the build rulings) was
built on `works6` on 2026-12-06, from `main` at `1a9191d`; merged locally into main in `760da70` (2026-12-06) and
included in 1.1.38. The plan,
`docs/superpowers/plans/2026-12-06-profile-icons.md`, was deleted after commit `819c6dc`, the last that has it.

A sign-in opens where its account is (What Sean decided; Where a sign-in opens; my call 31) was built on `works2` on
2026-12-18, from `main` at `48ab0d3c`, merged locally into main in `b313fe08` and included in 1.1.48, from this
note, test first, without a plan. Its final review's one Important item, Connect Claude's held login judged by rule
1 as well (Every sign-in is given it, above), and its Minor items were fixed on the branch before the merge; what it
raised that the build can't tell is under Left to check live.

The company's sign-in profile (The profiles there are; rule 2's pair; Remove; Where a sign-in opens) was built on
`works3` on 2026-12-19 to 20, from local `main` at `bf991dc5`, merged locally into main in `3f40cea9` (2026-12-20)
and included in 1.1.50. Its design, the calls made building it and its plan's record are in
[note 821](821-company.two-claude-profiles.md).

A window that has ended since the reading (What Sean decided; Usage readings) was built on `old-readings` on 2026-12-28,
from local `main` at `12aea6586`, without a plan, with the PR list read again after a merge
([note 520](520-repo-tab.panel.md)); merged locally into main in `edc91428` and included in 1.1.61.

The footer's `log in` for a sign-in signed out or refused (What Sean decided; Usage readings, in the design and in the
build rulings) was built on `footer-log-in` on 2026-12-28, from local `main` at `a0e7a1583`, without a plan; merged
locally into main in `bf8370cf` and included in 1.1.61.

A sign-in in a browser window (What Sean decided; A sign-in in a browser window; my call 32) was built on `web-sign-in`
on 2026-12-28, from local `main` at `cfc5408ca`, without a plan, with Get started's step
([note 821](821-company.two-claude-profiles.md#get-started)); merged locally into main in `6d368bad`.
Its review found nothing that changes in the VS Code app. Its two Important items (VS Code's list of trusted domains in
the box's place, which ended the sign-in; a refusal of several lines, of which only the last was passed on) and its six
Minor ones were fixed on the branch.
