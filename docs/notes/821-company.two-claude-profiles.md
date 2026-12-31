# 821 — Two Claude profiles from the company: its gateway and a sign-in

Back to [800](800-installing-and-company.md).

Written 2026-12-19 on works3, from local main at `bf991dc5`, and approved by Sean the same day ("yes"). **Built** on
works3, 2026-12-19 to 20: the company file's `signIn`, its profile in the Agents part, the sign-in step on Get started
and in VS Code's walkthrough, and the new order there and on the Connections page. There is no pull request: Sean
merged works3 locally into main in `3f40cea9`, and it is included in 1.1.50. The plan was
`docs/superpowers/plans/2026-12-19-two-claude-profiles.md`, deleted at the end; the last commit that changed it is
`aefe3f18`, which added it (`git show aefe3f18:docs/superpowers/plans/2026-12-19-two-claude-profiles.md`). Its calls
are under [The plan's calls](#the-plans-calls); the build's are in place below, each marked *(a call from the
build)*, and what it leaves open is under [Known limits](#known-limits). A reviewer read the design as its builder
would; what it asked is settled below, one point by Sean and the rest marked as my calls. How it reads for a company:
the README's [For a company's installer](../../README.md#for-a-companys-installer) (`signIn`) and
[First start](../../README.md#first-start). The step in a browser window, whose page ends with a code, was added on
2026-12-28 on branch `web-sign-in`, merged locally into main in `6d368bad` and included in 1.1.63 (note 230,
[A sign-in in a browser window](230-profiles.how-a-tab-connects.md#a-sign-in-in-a-browser-window)).

## Why

*(Sean, 2026-12-19: "for [the company's build], i realize the ai gateway maybe down sometimes, however, the claude
enterprise is always available, [his company email], for example, so maybe we setup both ai gateway claude enterprise
profiles as default?")*

- The company's AI gateway was down for about two weeks ("the service was down for like 2 weeks"). Meanwhile he ran on
  "claude enterprise and my personal profiles", both added by hand.
- The gateway gives nothing a Claude Enterprise sign-in doesn't: "nothing, enterprise is better, it's more of internal
  policy that ppl are supposed to use ai gateway as long as it's available".
- Today a company file gives one Claude profile, the gateway's (note 230, `ensureCompany`). A newcomer with no gateway
  key yet, or a gateway that's down, has no Claude that runs until they add a profile of their own, and Get started
  doesn't offer one.
- The sign-in is the company's single sign-on: "it's regular sso through ms ad to get logged in to claude enterprise,
  and, we already have other steps that require ms ad login and those steps share the same sso login".

## What Sean decided

- **Two profiles for everyone, from the start:** the company's sign-in profile (his: Claude Enterprise) and the
  gateway's, as today. "i just want to have 2 profiles by default for everyone, until they add more by themselves."
- **No automatic switching** between them, either way: "don't make it a hard automatic rule". A tab stays on its
  profile; the user moves it with the pill.
- **The sign-in profile is the first default:** "maybe the default profile for the first time ever should be the
  enterprise one as it has better chance to work for a new comer".
- **Get started, with a company file:** the sign-in is a step of its own, right after the email step and before the
  gateway's step, which stays as it is (of two mockups, "A"). GitHub moves from first to just before the skill pack:
  "we can also move the github step just before the agentic skill pack, right?". The order:
  1. Your email (the company's `steps.email`)
  2. **Sign in to <the profile>** (new; the company's `steps.signIn`)
  3. Connect <the gateway> (the company's `steps.gateway`), as today
  4. **Sign in to GitHub** (moved; first since 0.4.3)
  5. Agentic Development Skill Pack
  6. Connect your tools (since 2026-12-24 a step for each tool, *(Sean)*, [note 101](101-agentic-works.md)), Sign in to
     Teams, Connect Jira and Confluence, Check messages for secrets (gone since 2026-12-21, *(Sean)*, note 101), Search
     your code by meaning, Choose your parts, as today
- **The sign-in opens where the company's other sign-ins are:** in the company's own browser program, the one its
  gateway key and Teams sign in with, so a newcomer signs in to the company's single sign-on once (Sean: "yes", to
  whether it should; the same reason Teams got `teams.codeCommand` on 2026-11-28, "repeat code pasting flow twice?").
  Where the program can't run, the sign-in opens as any Claude sign-in does (note 230, *Where a sign-in opens*).
- **Installs from before:** the sign-in profile shows up for everyone, signed out, in every tab's list and on the
  Connections page, with Sign In: "but the new profile will show up, right? then, the connections page should show up
  as the connection is broken and i go sign in??". Nothing opens by itself: the Connections page never takes the editor
  (note 110: "tab offer it with a link"), and tabs on other profiles aren't broken.
- **One account, two profiles:** the company's sign-in profile may share its account with a profile of the user's own,
  so its sign-in works where the user already added that account by hand, and the user removes theirs when they like.
  Every other pair of profiles keeps rule 2 of note 230 ("sounds good"). Today Sean is the only one using the company's
  build ("everyone is jsut me as i'm the only one using it, right?"); the rule is for him and for anyone who adds the
  account by hand later.

## My calls, played back and approved ("looks good")

- **Where new tabs start.** Get started's sign-in step, once its sign-in passes, makes the sign-in profile the last
  used (`noteUsed`), as Connect Claude does for its profile today. A gateway key saved makes the gateway the last used
  only while no Claude profile is the last used yet. So someone who skips the sign-in starts on a gateway that works,
  not on a signed-out profile, and a sign-in done later in Get started still becomes the default. A sign-in started
  anywhere else (a tab's list, the Connections page) leaves the last used as it is; from then on today's rule applies
  (the profile of the last message sent, in any window).
- **The first run's tab.** With `gateway.openTabOnTalk`, a company installer's first run opens a Claude tab by itself
  (note 101, *No talk step*). It now opens on the profile new tabs start on (`lastUsed`), once that profile can run:
  the sign-in profile once signed in, the gateway's once ready. The Agents part says so with `perch.newTabReady`, in
  place of `perch.gatewayReady`; for a sign-in profile it reads false while a sign-in of its folder waits or the
  account it landed on is being checked, and is set once the verdict is in, so no tab opens on a login then refused *(a
  call from the build)*. The rest is as today: beside the page, one a first run, the retries. The field keeps its name.
  *(Since 2026-12-29 Get started's Done and its I'm done for now open a chat too, for anybody whose window has none:
  note 101, A chat at the end.)*
- **Locked, as the gateway's is:** the sign-in profile can't be renamed, changed or removed. Its name is the company
  file's; the gateway's keeps the company's name.
- **The check is the email.** The profile's account is the company email saved in Get started's email step. Rule 1
  checks it, and the account's ids are kept at its first passing sign-in, as for any sign-in profile. The company file
  doesn't name the organization: that would also catch a personal plan on a company address at its first sign-in,
  which is too rare to ask a company for an id.
- **`~/.claude`.** On a new machine the sign-in profile is the first Claude sign-in profile, so it runs from
  `~/.claude` (note 230, *A sign-in profile's folder*), and `claude` in a terminal runs on it too. Unless the gateway
  step's **Use for claude in the terminal too** is ticked: the gateway's token in `~/.claude/settings.json` outranks the
  login for a terminal `claude` (never for a tab, whose sign-in process clears it).
- **Two repos.** Agentic Works gets a general way for a company file to name a sign-in profile, its step, where its
  sign-in opens, GitHub's move and the shared-account rule. The company's build adds the entry to its company file, in
  a pull request in its own repo.

## The company file

```json
"signIn": {
  "name": "Claude Enterprise",
  "browserCommand": ["~/.local/bin/acme-sign-in-browser"]
},
"steps": { "signIn": "Sign in to Claude Enterprise" },
"notes": { "signIn": "Sign in with your Microsoft work account." }
```

- **`signIn`** (optional): an object whose `name` is the profile's name, a non-empty string of at most 200 characters
  (any profile's limit). Checked in both copies of `company.js` (`src/company.js`, `parts/agents/src/company.js`;
  identical today). A bad one is left out with a note, so the rest of the file still loads and the gateway keeps
  working *(my call: a bad `gateway` fails the file, but a second profile isn't worth losing the first)*.
- **`signIn.browserCommand`** (optional): the program the sign-in's page opens in, a non-empty array of strings, the
  program and its arguments, its first word a path (`~` expanded), as `gateway.keyCommand` and `teams.codeCommand` are.
  What it is given and answers: [Where the sign-in opens](#where-the-sign-in-opens). A bad one is left out with a note,
  and the sign-in opens as note 230 steers it.
- **It needs the `email` section:** the profile's account is the address the email step saves. Without the section,
  `signIn` is left out with a note *(my call)*.
- **`steps.signIn`:** the step's name; without it, `Sign in to <name>`. **`notes.signIn`:** the company's own text at
  the top of the step's details, as `notes` gives the other steps; it is kept under the step's id, `companySignIn`.
- **Older versions:** `validate` reads only the keys it knows, so an Agentic Works before this one ignores `signIn` and
  `steps.signIn`, and `notes.signIn` with a note. The company's file can carry them before the release that reads them.

## The profile

- **A second company profile** beside `company` (the gateway's): `company-sign-in` (`P.COMPANY_SIGN_IN_ID`), fixed as
  `company` is, with `vendor: 'claude'`, `way: 'signIn'`, `company: true`, named by `signIn.name`. It is kept in the
  list by `P.ensureCompanySignIn` (`parts/agents/src/profiles.js`), beside `ensureCompany`.
- **Where in the list:** just before the gateway's profile, wherever the user put that one, so on a new machine it is
  first and `lastUsed`'s fallback (the first in order) is it. A profile of the user's own with its name takes a number,
  as one with the gateway's name does today: the list can't hold two of one name (`cleanList` keeps the first) *(my
  call, from the builder check)*.
- **Its folder,** chosen when it is added, by note 230's rule for Add: `~/.claude` when no Claude sign-in profile uses
  it and it holds no login, else a folder of its own, linked into `~/.claude` as any is. It is kept in the profile,
  never left to the `~/.claude` default, since a locked profile can't be removed and added again to change it. It
  doesn't take a login it finds in `~/.claude`: the company email may not be saved yet when it is added *(my calls,
  from the builder check)*. `~/.claude`'s login is never replaced.
- **Its account,** in its entry in `profile-accounts.json`, machine-wide as the list is: the saved company email, set
  when the profile is added or when the email step first saves one, in any install. An email saved later that differs
  replaces it and drops the kept ids, so the next sign-in keeps new ones; a login on the old account then reads as on
  the wrong account, with Sign In. With no email kept, its Sign In opens no sign-in: from a tab, a row or the footer it
  says so, with a button that opens Get started at the email step, which an install that finished Get started doesn't
  open by itself *(my calls, from the builder check)*. Asked quietly it says nothing, and `perch.companySignIn`, Get
  started's, looks for the email itself first and answers `{ noEmail: true }`, for the step's own line *(a call from
  the build)*.
  - Its account only ever comes from the saved company email (`syncCompanyAccount`). With none kept, a landing that
    passes (Connect Claude's subscription way reusing the profile on `~/.claude`, say) is accepted and nothing is kept
    for it, and no reading takes the account its folder's login names, as other sign-in profiles' readings do
    (`adoptAccount`). Once the email is saved, that login is checked against it *(a call from the build)*.
- **Coming and going with the file.** A company file that loads without `signIn`, or no file, takes the profile off the
  list only: its folder, its login and its kept account stay, and nothing is signed out *(my call, from the builder
  check)*. Its tabs read as on a profile that's gone, as the gateway's do, and the last used is cleared if it was it. A
  file that doesn't load changes nothing (as at `ensureCompany`'s call in `extension.js` today).
  - It comes back under its fixed id, in the folder it had: its own
    (`~/.config/agentic-works/profiles/company-sign-in/claude`) while that is on disk, off Windows; else `~/.claude`,
    while no Claude sign-in profile has it and its login there is the account kept for the profile, by its ids; else a
    folder chosen as for a new one. So it takes `~/.claude`'s login back only when that is the very account kept for
    it; otherwise it signs in again *(a call from the build)*.
- **Locked:** no Rename, no Change, no Remove, as the gateway's (`removable: !p.company` already). Its row in a tab's
  list and on the Connections page is otherwise any sign-in profile's: signed out with Sign In, a refusal's text, or
  its reading. A rule-1 refusal's text leaves out its last sentence, "If <email> isn't this profile's account, remove
  the profile and add it again.": it can't be removed, and its account is the email Get started saved *(a call from the
  build)*. In its place it says "If <email> isn't your company email, change it in Get started's email step.", the way
  out of a mistyped email *(the final review)*.

## Get started

- **The order** with a company file becomes `email`, `companySignIn`, `claude` (the gateway's), `github`, `skillPack`,
  `tools`, `teams`, `jira`, `codebase`, `parts` (until 1.1.53 `secrets` came after `jira`; that step is gone, note
  101). The sign-in step shows only when the company file names a sign-in profile, and is the Agents part's, as
  `claude` is. Without a company file the order is unchanged. An earlier build's record (`carryOver`) counts the new
  step as done, as it does Connect Claude's: that record never had it, and the profile shows up signed out in the
  tabs' lists and on the Connections page instead (*Installs from before*).
- **The sign-in step:** Sign In and Not Now; after a refusal, where a private window can be opened, Sign In in a
  Private Window too, never after an account not confirmed in time, as note 230 offers it *(a call from the build)*.
  While it waits, `Signing in to <name>…` and where its page opened; then the answer's line, or none once it passes.
  Ticked once the profile is signed in on its account, or with Not Now. A refused sign-in leaves the step open, the
  first not done. Its waits and failures are a profile's Sign In's (note 230): one sign-in at a time, an account not
  confirmed in time, a terminal closed or a wait run out. No Cancel, as Connect Claude's Log In has none; closing the
  company program's window ends the sign-in *(my call, from the builder check)*. Its details
  (`media/getstarted/companySignIn.md`) say what the profile is, where the sign-in opens, that new tabs start on it, how
  it is ticked, and, first, the company's `notes.signIn`.
- **The step in a browser window** *(Sean, 2026-12-28; [note
  230](230-profiles.how-a-tab-connects.md#a-sign-in-in-a-browser-window))*. With VS Code in a browser, Sign In opens the
  page that ends with a code, and the step asks for it in its buttons' place: "Sign in on the page that opened, as
  <email>. / It ends with a code: copy it and paste it here.", the box, Continue, and under them Copy the link · Cancel.
  - A code pasted goes by itself, and "Checking the code…" shows meanwhile. What is wrong with one shows under the box,
    which stays; a refused one ends the sign-in, and its line is Claude Code's own, with Sign In back.
  - Cancel brings the buttons back, with no line. Then, and after a refused code, the keyboard is on Sign In. After a
    refused account there is no Sign In in a Private Window: Copy the link is for that.
  - In the VS Code app the step is as above.
- **The step and the Agents part** *(calls from the build)*:
  - Sign In runs `perch.companySignIn` quietly: the Agents part shows no notice of how it ended, its success line
    included, and the step says its own; where its page opened is still said, as for every sign-in: in the company's
    program only once it runs, so of one that can't start (not installed yet, its company file already there, say)
    the fallback alone says where the page opened *(the final review)*. Every other caller of a profile's Sign In keeps
    its notices.
  - Its answers, as the step's line: no company email kept, `Save your email in the step above first: <name> signs in
    with it.`, and the email step opens; its window closed, `The sign-in window was closed. Press Sign In to try
    again.`; another sign-in waiting, `Another sign-in is waiting, in the Claude login terminal. Finish it or close it,
    then press Sign In again.`; a refusal, its text; anything else, `The sign-in didn't finish. Press Sign In to try
    again.`
  - A file that names the profile on a machine where it wasn't added (Windows, with `~/.claude` taken: *The plan's
    calls*) answers `{ gone: true }`, and the line reads `<name> isn't set up on this machine, so it can't sign in
    here. Press Not Now to go on.`
  - Its tick is `perch.companySignedIn`, true only while the profile's kept account has an email and the profile can
    run (`profileReady`), so the step never ticks on a login nothing was checked against. It is false while a sign-in
    of the profile's folder waits or the account it landed on is being checked (`meter.signingIn`, `landingFolders`),
    and set once the verdict is in, since VS Code's walkthrough keeps a step ticked once its context was true.
  - Where its page opened is `perch.companySignInOpened`, set only for a sign-in in the profile's folder: where its
    page opened (your company's sign-in window, once its program runs; a browser's window; or your browser), and `''`
    once that sign-in ends.
  - In a browser window only, Sign In also passes `inPlace: true`, for the step to ask for the code.
    `perch.companySignInCode` says when: `wanted`, `checking` while one is checked, `''` once the sign-in is over. What
    is done in the step goes to `perch.companySignIn.request`, a command only the page uses: `{ type: 'code', code }`,
    `{ type: 'copyLink' }` or `{ type: 'cancel' }`. It answers `{ ok: true }`, or `{ text }`, what the step says. A code
    given is never logged *(2026-12-28)*.
  - There, `perch.companySignIn` has two more answers: `{ cancelled: true }`, with no line, and a `text` with `busy`,
    where the other sign-in waits. In the VS Code app the call and its answers are as they were.
  - A pass makes the profile the last used, as *Where new tabs start* says.
- **The gateway's step** is as today, except that a key saved, here or on the Connections page's row, makes the gateway
  the last used only while no Claude profile is, when the company names a sign-in profile; without one, exactly as
  today *(my call, from the builder check: one rule wherever a key is saved)*.
- **The first run's tab:** Get started's host still decides it (`maybeOpenTab`). On `perch.newTabReady`, the Agents
  part's word that the profile new tabs start on can run, it runs `agenticWorks.openFirstTab`, which asks the Agents
  part's `perch.openFirstTab` for a tab on that profile beside the page. They were `agenticWorks.newClaudeGatewayTab`
  and `perch.openGatewayTab`, on the gateway.
- **VS Code's own walkthrough** follows: its company copy of the GitHub step (`githubFirst`) moves to just after
  `connectClaude`, and it gets the sign-in step, `companySignIn`, before `connectClaude`, so first, while the company
  names a sign-in profile (the root's context `agenticWorks.companySignIn`). Its Sign In runs
  `agenticWorks.companySignIn`, which runs `perch.companySignIn` with its notices, as a tab's Sign In says them; with
  no email saved it warns, with Open Get Started. Its Not Now is `agenticWorks.companySignInNotNow`.
  - Its page (`media/walkthrough/company-sign-in.md`) is Get started's details with "your company's Claude profile"
    for the name, but for two sentences: it starts "**Your company's Claude profile** is one your company set up for
    you, beside its gateway's.", and its email is "the one you save in Get started's email step". The walkthrough has
    no email step, and its sign-in step is its first, so a word-for-word copy would name a step that isn't there, and
    call the profile a Claude profile twice *(a call from the build)*.
  - In a browser window its Sign In asks for the code in the box at the top of the window (note 230). Its page is one
    text for every window, the app's too, so it doesn't speak of the code *(2026-12-28)*.
  - The GitHub step's description no longer says first: "Sign in to GitHub before your company's tools: they may
    download through it, and the PRs tab shows the PRs waiting on you.", as its page says it comes before **Connect
    your tools**. Its id stays `githubFirst`, since VS Code keeps a step's tick by its id *(the final review)*.
- **The Connections page follows** too, since its rows come in Get started's order (note 110, call 25): with a company
  file, Claude's place first (a row per profile, the sign-in profile's among them), then GitHub, your tools, Teams and
  Jira (`src/connectionRows.js`) *(a call from the build)*. Since 1.1.51 the company file's own row goes before them
  all, where `agenticWorks.companySource` is set ([note 822](822-company.publishing-the-file.md)). A test reads both
  pages in one window and holds the rows' order to Get started's steps on the ids both have
  (`test/connections.test.js`).
- **Why GitHub can move.** Nothing before it needs GitHub: the email step and its git address don't use `gh`, a company
  installer puts the gateway's key helper in place itself, and the sign-in goes through the company's SSO. What needs
  it still comes after it: Connect your tools' downloads from GitHub releases (note 101, *GitHub first*) and the skill
  packs' repos. It went first on 2026-11-24 to take its sign-in out of the installer's terminal, which holds wherever
  the step is.

## Where the sign-in opens

- **Steered, as note 230 steers a sign-in that names an account:** every sign-in of the company's sign-in profile
  (Get started's step, a tab's Sign In, its Connections row, the footer's Log In, and Connect Claude's subscription Log
  In when the profile it reuses on `~/.claude` is this one *(a call from the build)*) runs `claude auth login` with
  `BROWSER` set to a script that hands the page's address to the window that started it. With the company's program
  it is steered even where no browser is known to steer to: the page is still handed over, and if the program doesn't
  open it, the window opens it with `vscode.env.openExternal`, in the system's browser, with the notice of a sign-in
  opened as before, saying why *(a call from the build)*.
- **With `signIn.browserCommand`,** the window then runs that program, not a browser. With no shell, no input, in a
  process group of its own, and with the email step's `env`, as `teams.codeCommand` runs. Its last two arguments are
  the page's address and the callback prefix: the `redirect_uri` the address names, which must be an
  `http://localhost:<port>/` or `http://127.0.0.1:<port>/` address. The program opens the page in its browser, where
  the company's single sign-on is kept, and catches the browser's request to the callback inside the browser.
  - It runs through the Agents part's own `parts/agents/src/signInProgram.js` (`startSignInProgram`), modelled on the
    root's `startCodeCommand` (`src/codeCommand.js`), not shared with it: the Agents part never requires root code
    (the repo copies what both need, as `company.js`), and this one reads the program's output, which the Teams one
    closes *(a call from the build)*.
- **Its answer** *(my calls)*:
  - Exit 0, the callback address on its output (its first line that starts with the prefix). The window requests that
    address itself, an HTTP GET to Claude Code's listener on localhost, which ends the sign-in as a browser would have.
    The address holds a one-time code: it is never logged, and never on a command line.
  - The GET goes over a plain socket (`net`), with `Host` and `Connection: close`, not through node's `http` module,
    which VS Code's proxy agent patches in the extension host, logging a request's whole address at Debug. The first
    byte back counts as answered; an error, a close with no answer, or no answer in 10 seconds as none *(a call from
    the build)*.
  - Exit 2 (its window closed, or no callback in time): the sign-in ends, as closing its terminal ends it, and the step
    says the window was closed.
  - Anything else (exit 3, no browser for the program; another exit; no program; a `redirect_uri` that isn't on
    localhost): the page opens as note 230 steers it, the email's browser profile or else a private window, with a
    notice saying why. A page that isn't an https page of claude.ai, claude.com or anthropic.com isn't given to the
    program and, as note 230 has it, isn't opened: the terminal still shows its link.
- The program is stopped once the sign-in is over (signed in, refused or ended), and after 15 minutes at most, the
  sign-in's own wait. One at a time, as sign-ins are. One that ends after its sign-in is over is ignored: no fallback,
  no request. Why a folder's last sign-in ended (its window closed, or not) is kept for that folder until a new sign-in
  starts there (`meter.endedWhy`) *(calls from the build)*.
- **Where nothing is steered** (Windows, a remote window and, with no company program, Linux with no display), there is
  no page to hand over, so it opens as before: Claude Code opens it.
- **VS Code in a browser** was one of those until 2026-12-28. Its sign-in now opens the page that ends with a code (note
  230), never in the company's program: that program's window would open on the server.
- A refused sign-in still offers **Sign In in a Private Window** (note 230), in the system's browser, never in the
  company's program.
- **The company's program** already takes a page and the address to catch, for another sign-in of the company's, so
  it is given this one as it is. Its browser profile is the one the gateway's key helper signs in with; with the new
  order, this step is the first sign-in there, so the single sign-on asks for the password here, and the gateway's key
  and Teams reuse it.

## One account, two profiles (rule 2)

- `judge({ want, landed, others })` (`parts/agents/src/profileAccounts.js`) refuses a login whose account another
  Claude sign-in profile has (rule 2), before rule 1 is checked. Now, when that other profile and the one signing in
  are the pair (the company's sign-in profile and a profile of the user's own), the other doesn't refuse the login if
  rule 1 accepts it for the profile signing in. If rule 1 doesn't, the login is refused as rule 2 refuses today: left
  in place, kept as refused, nothing signed out *(my call, from the builder check: leaving the pair out of `others`
  altogether would turn such a landing into a rule-1 refusal, which signs its folder out)*. So both profiles of the
  pair sign in on the shared account, and a sign-in that lands on another profile's account by mistake is still
  refused without a sign-out.
- **No `claude auth logout` on a folder whose account another profile also holds,** until note 230's live check shows
  that it ends that folder's login only. Remove of such a profile (the user's own, once the company's is signed in on
  the same account) removes its folder without the sign-out, and its question says why *(my call, from the builder
  check)*. The cost: where the login is in the Keychain (macOS), it stays there, unused.
- The reading that names the profile keeping a refused account (`extension.js`) treats the pair as the judging does.
- **What it costs** *(my call)*: a profile of the user's own on the company email, meant for a personal plan, that
  lands on the company's organization at its first sign-in passes, since rule 1 sees the right email and no ids yet.
  Rule 1 still catches every other address.

## Flows

A newcomer's sign-in step, from Get started:

```
 Get started          Agents part                 claude auth login             the company's program
 (sign-in step)       (profiles, accounts)        (a terminal, listening)       (its browser: claude.ai, SSO)
   |                    |                           |                             |
   |-- Sign In -------->|                           |                             |
   |                    | [no company email kept]   |                             |
   |<-- noEmail, quiet -|                           |                             |
   | its line ("Save your email in the step above first"); it opens the email step itself
   |                    | [email kept]              |                             |
   |                    |-- run: --email, BROWSER ->|                             |
   |<-- waiting --------|                           |                             |
   |                    |<-- the page's address ----|                             |
   |                    |-- run <page> <callback prefix>, the email env --------->|
   |<-- [it runs] ------|                           |                             |
   | "The page opened in your company's sign-in window." (not before it runs)     |
   |                    |                           |                             | [first in this browser: the SSO asks
   |                    |                           |                             |  for the password; the gateway key
   |                    |                           |                             |  and Teams later reuse it]
   |                    |<-- exit 0: the callback address ------------------------|
   |                    |-- GET it ---------------->|                             |
   |                    |<-- a login, its folder ---|                             |
   |                    | [judge: rule 1; rule 2, the pair let through once rule 1 passes]
   |                    | [passes]                  |                             |
   |                    | keeps the account's ids; last used = this profile       |
   |<-- signal: ticked -|                           |                             |
   | [first run, openTabOnTalk, it can run] asks for a tab on it, beside the page |
   |                    | [exit 2: window closed, or no callback in time]         |
   |<-- it ends --------|                           |                             |
   | "the window was closed"; Sign In again         |                             |
   |                    | [can't start, exit 3 or other, an odd address]          |
   |                    | the page opens as note 230 steers it (the email's browser profile, else private)
   |<-- where it opened, said by this alone (nothing said before, of one that can't start)
   |                    | [refused: rule 1, another account]                      |
   |                    | own folder: signed out; ~/.claude: left there, kept as refused
   |<-- refused --------|                           |                             |
   | which account landed and what to do; the step stays open: Sign In again, Not Now
```

On `~/.claude`, a refused login stays, and `claude` in a terminal runs on that account until a sign-in passes (note
230: Agentic Works never signs `~/.claude` out).

An install from before, whose user added the same account by hand as "Mine":

```
 Agents part                profiles list                 a tab's list,                       judge
 (a start, a click)         (and profile-accounts)        the Connections page                (rules 1, 2)
   |                          |                             |                                   |
   |-- the file has signIn -->|                             |                                   |
   |                          | adds it before the gateway's profile, signed out:               |
   |                          | its own folder (~/.claude is another profile's),                |
   |                          | its account the kept company email                              |
   |-- rows: <name>, Sign In ------------------------------>|                                   |
   |                          |                             | (nothing opens by itself)         |
   |<-- Sign In --------------------------------------------|                                   |
   | its folder linked into ~/.claude; claude auth login; the page in the company's program     |
   | [it lands on the account "Mine" has]                   |                                   |
   |-- judge(want, landed, others) ------------------------------------------------------------>|
   |<-- ok: "Mine" is the pair's, and rule 1 passes --------------------------------------------|
   | signed in, ids kept; "Mine" untouched; new tabs start where they did                       |
   | [it lands on the personal account another profile of theirs has]                           |
   |<-- refused as rule 2 is today: left in place, nothing signed out --------------------------|
   | [later the user removes "Mine"]                        |                                   |
   | Remove: no claude auth logout, another profile is on that account; its folder goes         |
```

## Goals, non-goals, anti-goals

- **Goals:** a newcomer gets a Claude that runs from Get started without a gateway key, signing in to the company's
  single sign-on once; everyone keeps the gateway's profile, as the company's policy wants; installs from before get
  the profile without losing anything of theirs.
- **Non-goals:** automatic switching, failover or a check of the gateway's health (Sean); a person's own profiles, such
  as a personal plan, which stay theirs to add; Codex; an install without a company file; naming the organization in
  the company file *(my call)*; a change to the company's browser program.
- **Anti-goals:** a page or tab that opens by itself on an install from before (note 110); refusing a user's own
  sign-in because of the company's profile; touching a profile of theirs (its icon, folder or account, or its name,
  but where it is the company profile's, as for the gateway's today); a sign-out that could end a login another profile
  shares; tabs moving between the two on their own; a company's name in this repo.

## Left to the builder, and what the build chose

- The sign-in profile's id, the step's id, the signals' names, the step's copy, and how its controls are shared with the
  Connections page's rows (root `src/signInControls.js` has the generic Connect Claude's). **Chosen:**
  `company-sign-in`; `companySignIn`; `perch.companySignedIn`, `perch.newTabReady` and `perch.companySignInOpened`,
  with the commands `perch.companySignIn` and `perch.companyEmailSaved`, hidden from the palette;
  `media/getstarted/companySignIn.md`. The step's control is the page's own (`src/getStartedPage.js`), and the
  profile's Connections row keeps a sign-in row's Sign In, so they share nothing. Since 2026-12-28 also
  `perch.companySignInCode` and `perch.companySignIn.request`, for a browser window's code; the command isn't in
  `package.json`, as `perch.skillPacks.request` isn't.
- Whether `ensureCompany` keeps both company profiles or gets a sibling for the second, and where the folder is chosen:
  it needs the disk, which the list's pure functions don't read. **Chosen:** a sibling, `P.ensureCompanySignIn`, pure;
  the Agents part's view chooses the folder (`companySignInEntry`).
- How a gateway key saved learns that no Claude profile is the last used yet (`setUpWalkthrough` in
  `parts/agents/src/profileUpgrade.js` marks Connect Claude's profile and calls `noteUsed`). **Chosen:** it is told
  that the company names a sign-in profile (`ctx.companySignIn`), and then leaves a last used that is listed as it is.
- How a sign-in is ended when the program's window closes. **Chosen:** exit 2 ends the sign-in and closes its terminal,
  as closing the terminal would (`closeSignIn` in `parts/agents/src/meterHost.js`), keeping `closed` as why it ended.
- The tests: the company file (both copies); the profiles list (add, order, the name clash, the folder, coming and
  going with the file, the lock); the account's email and its change; `judge`'s pair both ways, with rule 1 passing and
  failing; Remove on a shared account; the program's answers (0, 2, others, a wrong address), the callback's request
  and the fallback; the step order and the new step's states; a gateway key's `noteUsed`; the first run's tab on each
  profile; the walkthrough's manifest. **Built** in `test/company.test.js`, `test/getStarted.test.js`,
  `test/getStartedPage.test.js`, `test/stepDetails.test.js`, `test/connectionRows.test.js`,
  `test/connectionsPage.test.js`, `test/connections.test.js` (with the Connections page's order),
  `test/loader.test.js` and `test/manifest.test.js`, and the Agents part's `profiles`, `profileAccounts`,
  `profileUpgrade`, `signInProgram`, `host` and `page` tests.
- The docs: the README's company file fields and Get started order; note 101's steps table, order and this design's
  entry; note 230's company profiles, rule 2, Remove and list order, and *Where a sign-in opens*. **Done** at the
  build's end, with note 110's profile rows and order, and the Agents part's README.

## The plan's calls

*(My calls, writing the plan, 2026-12-19; for Sean to check. The build kept them.)*

- **The company file.** A `signIn.name` that is the company's own name (case-insensitive) is left out with a note: the
  gateway's profile has that name, and the list can't hold two. A bad `steps.signIn` fails the file, as a bad name for
  any other step does.
- **Windows.** Where `~/.claude` is another profile's or holds a login, the profile isn't added, and the output says so:
  a folder of its own isn't offered on Windows (note 230).
- **Where new tabs start on an install from before.** Added to a list that already held a Claude profile, with no last
  used recorded, the profile that was first becomes the last used, so new tabs start where they did. A last used that
  names no listed Claude profile counts as none, as it does when a gateway key is saved (`setUpWalkthrough`), so it
  doesn't send new tabs to the sign-in profile, signed out *(the final review)*. On a new machine nothing is recorded,
  and the sign-in profile, first, is where they start.
- **The account's email, in more than one install.** At a start, the saved email fills the profile's entry only when it
  has none, or replaces it when this install's saved email changed since this install last looked (a mark of its own).
  A save in Get started replaces a different email at once. So another install still holding an older address doesn't
  flip it back, and the kept ids stay.
- **The pair needs an email.** The pair's exception applies only when the profile signing in has an account email kept
  that the landing matches; with none kept, rule 2 refuses as today, nothing signed out.
- **The program's answers.** The `redirect_uri` must be `http://localhost:<port>/…` or `http://127.0.0.1:<port>/…`,
  with the slash after the port, so a callback line can't name another host. Any HTTP answer to the request counts as
  delivered (Claude Code's login then decides); no answer, like an exit 0 with no callback line, opens the page as note
  230 steers it. The program's output is read up to 64 KiB.
- **What it says.** Once the program runs (its spawn event, `started` in `signInProgram.js`): "the sign-in opened in
  your company's sign-in window. Sign in there as <email>." Not before: of a program that can't be started (not
  installed yet, its company file already there, say), only the fallback says where the page opened, so no two notices
  disagree *(the final review)*. A fallback says why: no browser for the program (exit 3), no sign-in given back, the
  callback not on this machine, or the program didn't open the page. Its window closed, from a tab's Sign In: "the
  sign-in window was closed, so <name> stays signed out." Sign In with no email saved, from a tab or the Connections
  page: a warning with Open Get Started, which opens the page at the email step; from Get started's step, a line saying
  to save it in the step above, and the email step opens.
- **VS Code's walkthrough step** is the same step as Get started's: its pass makes the profile the last used. Its title
  is "Sign in to your company's Claude": a walkthrough's title can't carry the profile's name.
- **Connect Claude's tick** (`perch.claudeConnected`) never comes from the company's sign-in profile: its fallback skips
  it. Connect Claude's subscription way still reuses the profile when it is on `~/.claude`, as it reuses any profile
  there.
- **Locked, in the rows.** Its Connections row has Sign In alone; Change… asked for anyway does nothing. Its icon is the
  company's, as the gateway's is. The gateway's budget shows on the gateway's profile only.
- **The first run's tab** shows a tab already open on its profile rather than opening a second, as it did for the
  gateway; its commands are renamed for the profile they now open on, `agenticWorks.openFirstTab` and
  `perch.openFirstTab` (both hidden from the palette).

## Known limits

- **The first run's tab, with the sign-in step skipped.** With nothing used yet, new tabs start on the sign-in profile,
  first in the list. A gateway made ready without Connect Claude's save (a key file an installer wrote) never becomes
  the last used, so a first run whose sign-in step is skipped opens no tab by itself: the profile new tabs start on is
  the sign-in profile, signed out. That is the default Sean chose, new tabs starting on the sign-in profile.
- **An installer's first tab** (`agents.firstStart.openClaudeTab`, note 230), for the same reason: it opens on Claude's
  last used only when that can run, here the sign-in profile, signed out. So it is Codex's if Codex is ready, else a
  Claude tab with no profile, where before it was on the gateway's profile once its key file was written.
- **Signing in again on a signed-in profile** turns `perch.companySignedIn` false while that sign-in waits and its
  account is checked, and `perch.newTabReady` too while the profile is the one new tabs start on; both are set again
  once the verdict is in. A step already ticked stays ticked: Get started keeps a step done, as VS Code's walkthrough
  does.

## Live checks, after the merge, for Sean

1. His own install: the profile shows up signed out, in a tab's list and on the Connections page; Sign In opens in the
   company's browser and lands on the account his own profile has; it signs in, and his own profile is untouched.
2. A first run in a fresh home folder: the steps' order; the sign-in step's single sign-on asks once, and the gateway's
   key doesn't ask again; the first tab opens on the sign-in profile.
3. The company's program on claude.ai's real sign-in: the page, any check claude.ai shows an automated browser, its
   Authorize page, and the callback reaching Claude Code.
4. Optional: note 230's check that `claude auth logout` in one folder ends that folder's login only, which would let
   Remove sign out a shared account's folder.
