# 101 — Gannet: GitHub as a drive in VS Code

Built, 2026-11-25 (0.1.0); Workspaces built, 2026-11-25 (0.2.0); 0.3.0 (owners, workspace directories) built, 2026-11-25; 0.4.0 (one webview sidebar) built, 2026-11-25 (no PR: commits to `main`; the last commit with its plan is 8bc8c34); 0.4.1 (Hide Owner, Check Out Another Copy, the cat icon without its circle) built, 2026-11-25; 0.4.2 (a smaller cat, two cats on All repos, Reveal that works in a remote window) built, 2026-11-27; 0.5.0 (new folders not on GitHub yet) built, 2026-11-27 (no PR: commits to `main`; the last commit with its plan is d8e7785). 0.5.1 (a new folder named and placed in the sidebar, not in VS Code's boxes; Hide Owner's eye, a Hidden row to show them again) built, 2026-11-27; 0.5.2 (a spinning Loading repos… row until the first rows come, no lone Add folder… before the workspace list, no "private", a smaller eye) built, 2026-11-27. 0.5.3 (the sidebar titled GitHub) built, 2026-11-27; 0.5.4 (the cat in the activity bar) built, 2026-11-27; 0.5.5 (New Folder… always shown, Add Workspace…) built, 2026-11-27; 0.5.6 (this machine's checkouts in Recent, by local activity) built, 2026-11-27; 0.5.7 (a repo dragged or pinned between Recent and All repos) built, 2026-11-27. How to build, install and use it: [README.md](../../README.md).
Built on `main` with no PR (the first commits of a new repo); the build plan was last present at `0569daa`.
Workspaces were also built on `main` with no PR; their plan was last present at `701cd3b`.
0.3.0 was also built on `main` with no PR; its plan was last present at `6022bdf`.
The changes of 2026-11-28 are in Agentic Works' [note 104](../../../../docs/notes/104-gannet.md).

## Intent

VS Code's file explorer starts from the disk: a folder is opened, and it may happen to be a git repo. Gannet
starts from the other end — from what GitHub says is available to you — the way Google Drive shows your files
before any of them are downloaded. You browse a repo's files without having it locally, and when you want one,
you check it out. *(Sean)*

The why, as guessed and not corrected: Sean works across several GitHub accounts and orgs (seanahn, co-sahn and
the company's orgs), and finding a repo, then cloning it into the right place with the right account, takes too many
steps today. *(guess)*

### Goals

- A new VS Code extension, separate from Perch. *(Sean)*
- Several GitHub accounts, with a way to configure them. *(Sean)*
- Accounts come from the `gh` CLI (every account it is logged into) **and** from VS Code's GitHub login, through
  which more can be added. *(Sean)*
- The tree's root shows the most recently used repos; an **All repos** entry opens the full list of every repo
  you can reach. *(Sean)*
- A folder's contents are fetched from GitHub only when it is expanded, while the repo is only on GitHub. *(Sean)*
- Files of a repo not checked out open read-only. *(Sean)*
- Check out into one default folder, or into any location you pick. *(Sean)*
- A checked-out repo is added to the current workspace; no new window opens. *(Sean)*

### Non-goals

- Branch switching while browsing, pull requests, issues — "that's going too far". *(Sean)* Browsing shows the
  repo's default branch only.
- Editing or committing through GitHub's API. Editing happens after checkout, on disk. *(Sean)*
- Replacing VS Code's file explorer or its git support; after checkout, those take over. *(builder's call)*

### Anti-goals

- Gannet stores or prints a token. Tokens are read when needed (from `gh`, or from VS Code's session) and kept in
  memory only. *(builder's call, in line with how Sean's other extensions treat tokens)*
- Gannet changes `gh`'s setup or the machine-wide git configuration. The one exception is each checked-out
  repo's own `.git/config`, set up to push as its account (see Checkout). *(Sean chose the exception)*

## How it is made

Same setup as Perch, all builder's calls Sean has not objected to:

- Plain JavaScript, no bundler; Node's test runner with stubs of `vscode`; a Makefile with `test-offline`
  (no network) and `test` (live, against GitHub with a real account).
- Repo `/git/gannet`, `github.com/seanahn/gannet`; publisher `seanahn`, extension id `seanahn.gannet`; MIT.
- `extensionKind: ["workspace"]`: under Remote-SSH (seclab) it runs on the remote machine, so checkouts land
  there and the `gh` logins used are the remote machine's.
- GitHub's REST API over `fetch`, no Octokit.

## What the user sees

Its own icon in the activity bar holding one tree view: since 0.5.4 the GitHub cat the rows use (codicon github-alt
without its circle), titled **GitHub** (*Sean: "i can't use the cat icon for the gannet icon in the activity bar?"*);
until then a diving gannet titled **Gannet**.

```
GANNET                                   [+ account] [⟳]
▾ seanahn                               (gh)
  ▾ Recent
    ▸ seanahn/perch            ● local
    ▸ seanahn/rookery
    ▸ co-e/seclab-hub
  ▸ All repos  (143)
▾ co-sahn                               (VS Code)
  ▸ Recent
  ▸ All repos
```

### Accounts

- Each account is a top-level node, labelled with its login and where it came from: `gh` or `VS Code`.
- **From gh:** every github.com account `gh auth status` lists. The token for an account is read with
  `gh auth token --user <login>` each time it is needed after a restart, then kept in memory.
- **From VS Code:** `vscode.authentication` with the `github` provider and the `repo` scope; VS Code keeps the
  sign-in. The **+ account** button runs VS Code's GitHub sign-in, letting the user pick another account.
- The same login from both sources shows once; gh's token is preferred. *(builder's call)*
- **Configure:** a setting `repos.hiddenAccounts` (logins not to show), with a **Hide account** action on an
  account node that adds to it. Hiding never touches gh, nor VS Code's sign-in. An extension cannot sign out of
  VS Code's built-in GitHub session, and doing so would sign the account out of every extension using it
  (Copilot too), so for a VS Code account Hide is the whole of "remove"; the node's tooltip says to use VS Code's
  Accounts menu to sign out. *(builder's call)*
- github.com only for now; GitHub Enterprise hosts that gh knows about are left for later. *(builder's call)*

### Recent

- Up to 10 repos per account, most recent first. *(builder's call on the number)*
- "Recent" is made of two lists merged: repos the user opened, browsed into or checked out **in Gannet**
  (remembered per account in the extension's global state), then topped up with GitHub's own
  `GET /user/repos?sort=pushed`. *(builder's call — Sean said "most recently used"; GitHub cannot tell us
  what Sean used, only what was pushed)*

### All repos

- Expanding it fetches every repo the account can reach (`GET /user/repos`, owner + collaborator + org member,
  all pages), sorted by `owner/name`, shown as a flat list. *(builder's call; grouping by owner is possible
  later)*
- Fetched once per session and cached; the ⟳ button refreshes. *(0.3.0: cached on disk across sessions, see
  below)*
- Opening a repo from here puts it at the top of Recent.

### A repo node

- Label `owner/name`; description shows **● local** when checked out, and **archived** when so (**private** too until 0.5.2).
- Expanding a repo that is only on GitHub lists its root from GitHub; expanding a subfolder fetches that folder
  only then (`GET /repos/{owner}/{repo}/contents/{path}` on the default branch), cached for the session.
- Expanding a checked-out repo lists the files **on disk** instead, editable like any local file. *(guess Sean
  did not correct)*
- Actions on a repo node: **Check out**, **Check out to…**, **Open on GitHub**. A checked-out repo instead has
  **Reveal in Explorer** and **Add to workspace** (if it was removed from it). *(builder's call)*

### A file, before checkout

- Files and folders, on GitHub or on disk, look as in VS Code's own explorer: the file icon theme's icons, so no
  folder icons under Seti, and file icons lined up with the folders' expand arrows. *(Sean: "native vscode file
  explorer does not show folder icons")* Every such item carries its resource (a `gannet:` URI before checkout)
  and the File or Folder icon kind, which is what VS Code needs to do both.

- Clicking opens it in an editor, read-only, through a `gannet:` file system provider
  (`gannet://<login>/<owner>/<repo>/<path>`) that fetches the file's raw content on read.
- Binary files open the way VS Code opens any binary file. Files over 10 MB show a note instead and offer
  **Open on GitHub**. *(builder's call on the size)*

## Owners and workspace directories (0.3.0)

0.3.0 replaces how 0.2.0 grouped the tree, and replaces its Workspaces design. Where this section and the older
sections above or below disagree, this section wins. *(Sean, on seeing 0.2.0 on seclab: "not quite what i was
thinking of")*

```
GANNET
▾ WORKSPACES                                    [+]
    /git
    ~/github
▾ REPOS                                         [+ account] [⟳]
  ▾ co-e                     via co-sahn
      reliability-kit
      atlas                ~/ · /git            (green Octocat: checked out)
      ▸ All repos
  ▸ co-sahn
  ▸ co-tara             via co-sahn
  ▾ seanahn
      perch                  /git
      ▸ All repos
```

### The tree is grouped by owner

- The top-level nodes are **owners**, meaning the GitHub users and organizations whose repos an account can reach,
  labelled with the owner alone: `co-e`, `co-sahn`, `co-tara`, `seanahn`. There are no account nodes. *(Sean:
  "co-e, co-sahn, co-tara and seanahn nodes")* An owner reached through an account with another login says
  so in its description: `via co-sahn`. *(builder's call, in place of 0.3.0's first draft `co-e (co-sahn)`)*
- An owner reachable through two accounts gets two nodes, one per account, told apart by their `via`.
  *(builder's call)*
- **Which start expanded:** an account's organizations start expanded; the account's own login and other users'
  owners start collapsed, unless the account has no organizations, when its own login starts expanded. So
  `co-e` and `seanahn` open, `co-sahn` and `co-tara` closed. *(Sean: "collapse all others except for
  co-e"; the rule is the builder's)* Owner nodes carry ids, so VS Code remembers what Sean opens or closes
  after that.
- The owners shown for an account:
  - the account's own login;
  - its organizations (`GET /user/orgs`);
  - owners of repos it recently pushed to;
  - once its full repo list has been fetched, any other owner in that list (a repo you collaborate on).
  *(builder's call)*
- Order: by owner name, then by account (`co-e`, `co-sahn`, `co-tara`, `seanahn`), as Sean listed them.
  Owner names are compared ignoring case, as GitHub does. *(builder's call)*
- If `/user/orgs` fails for an account (a token without `read:org`, say), its owners still come from its repos;
  none of them starts expanded as an organization. *(builder's call)*
- Repo names drop the owner: `reliability-kit`, not `co-e/reliability-kit`. *(Sean)*
- **Each owner node lists its recent repos, then an All repos link** that expands to every repo of that owner the
  account can reach. *(Sean: "per owner")* Recent per owner works as before (repos used in Gannet first, then
  this machine's checkouts by local activity, then GitHub's recently pushed list), filtered to that owner, at most
  10.
  *(2026-11-28: the row reads **...**, and its tooltip says All repos; this note still calls it All repos:
  [note 104](../../../../docs/notes/104-gannet.md#dots))*
- **This machine's checkouts rank ahead of GitHub's pushed order (0.5.6).** *(Sean: "i have been mostly working on
  security-tools repo. why doesn't it show up as recent?" — in an organization, other people's pushes filled
  the 10.)* After the repos used in Gannet come the repos checked out on this machine that GitHub lists, most
  recently worked on first. "Worked on" is the newest modification time of the checkout's `.git/logs/HEAD`
  (commits, checkouts, pulls) and `.git/index` (staging, switching); a worktree's `.git` file is followed; a
  checkout with neither ranks last among them; several checkouts of one repo count by the newest. *(builder's
  call on the files; Sean agreed to "the latest git activity in the checkout")*
- **A repo moves between Recent and All repos (0.5.7).** *(Sean: "can we also drag and drop between recent and all?
  plus, a way to do that with icon?")*
  - **Into Recent:** drag a repo from All repos onto its own owner row, or use the pin hover button (Add to
    Recent) on an All repos row. It counts as used in Gannet: it goes to the top of Recent.
  - **Out of Recent:** drag a Recent repo onto its own owner's All repos row, or use the crossed-out pin (Remove
    from Recent). It stays out of Recent, whatever would bring it there (used in Gannet, a checkout here,
    GitHub's pushed list), until it is used in Gannet again: opened, checked out or added back. *(Sean chose
    this over only undoing the "used in Gannet" mark.)* The next repo in line takes its place.
  - Drops anywhere else do nothing: not onto another owner, not from Recent onto the owner. Taken-out repos are
    kept per account in global state (`gannet.recentOut`, lowercased, at most 500); they are not listed under
    Hidden, since All repos still shows them. No context-menu entries. *(builder's calls)* All repos is the account's full list,
  fetched once and shared by all its owner nodes, filtered to the owner.
- **"..." holds only what Recent doesn't (2026-12-01; in 1.1.29).** *(Sean: "the number should show left over repos except the
  pinned(recent). for eample, agenticworks-cloud should say 0, then the ... node itself should disappear")* The row
  lists and counts the owner's repos that are not in Recent; a repo pinned leaves it, one taken out of Recent comes
  back. With none left the row is not drawn, so a Recent repo can no longer be dragged onto it then: the crossed-out
  pin still takes it out. *(builder's calls)* The count comes only from a current list: before the account's full
  list is read, or when the kept one is stale after ⟳, the row shows uncounted, and opening it reads the list and
  redraws, so a repo created since is found; the tooltip says "The rest of this owner's repos the account can
  reach: those not in Recent".
- **The full list is cached on disk, once read.** Fetching every page takes long for an account that reaches many
  repos, so after the first fetch each account's list is kept in a file in Gannet's global storage and used on
  every later start, in every window, with no fetch. Only ⟳ fetches it again (and replaces the file); the
  tooltip on All repos says when it was fetched. *(Sean: "cache the list once read")* With the list on disk, the
  owners found in it (such as `co-tara`) show from the start. A repo created since shows in Recent once
  pushed to, and in All repos after ⟳. *(builder's call)*
- Account things live on the account's own node:
  - its source (`gh` or `VS Code`) in the tooltip;
  - **Hide account**;
  - a signed-out or rate-limit error in place of its children. A signed-out account lists no organizations, since
    they cannot be fetched.
  *(builder's call)*

- ⟳ marks every account's list stale: the next time All repos is opened it is fetched again and the file
  replaced; until then the owners, and the repos Recent filters by, still come from the old file. *(builder's call;
  build ruling: so after ⟳, Recent can still show a repo GitHub no longer lists until All repos is opened)*
- Recent keeps up to 50 used repos per account, so each owner still has its own used repos to show; each owner
  shows at most 10. *(builder's call)*
- Organizations show an organization icon, users a person icon. *(builder's call)*
- The repo view has no title, so no "Repos" heading shows above the owners. *(Sean: "we don't need 'repos' root
  node")*

### Checked-out repos

- A repo checked out anywhere on this machine has a **green Octocat** (`github-alt` coloured `charts.green`),
  instead of 0.2.0's clone icon. *(Sean)*
- Its description lists the workspaces it is checked out in, after archived (0.5.2 dropped **private**, *Sean:
  "remove the private after the repo names"*), e.g. `~/ · /git`. *(Sean:
  "each repo may say - <workspace>")* A checkout in a folder outside every workspace shows that folder's parent.
  *(2026-12-02: superseded. The row names no folder; the paths are in its tooltip. One checkout shows its branch,
  which switches it; several show **N copies**. See "A checkout's branch, from its row" below.)*
- **A repo can be checked out more than once**, into different folders. *(Sean)* This reverses 0.2.0's "one copy
  per repo".
- Expanding a repo:
  - with one checkout, it lists that checkout's files from disk;
  - with more than one, it lists one node per checkout (its path, e.g. `/git/seanahn-perch`), each expanding to its
    files;
  - with none, it lists the files on GitHub, as before.
  *(builder's call)*
- **Reveal in Explorer** and **Push as** act on one checkout. On a repo with more than one checkout they are on each
  checkout node. *(builder's call)*

### Workspaces are directories

- The **Workspaces** panel stays a separate view above the tree. It is a small settings panel: a list of
  directories that hold checkouts, e.g. `/git` and `~/github` locally, `~/` on seclab. *(Sean: "workspace can
  just be managing workspace directories … a little configuration panel on top")*
- A workspace node shows the directory (with `~` for home), with the full path as its tooltip. It does not expand.
  A directory that no longer exists shows **Missing**. *(builder's call)*
- **+** picks a directory and adds it; **Remove from list** forgets one and deletes nothing; **Reveal** shows it in
  the system's file manager. *(builder's call)*
- `.code-workspace` files are no longer workspaces, and Gannet no longer edits them. That drops the `jsonc-parser`
  dependency. *(builder's reading of "managing workspace directories", stated to Sean and not corrected)*
- Nothing is added to the list automatically, except once, on upgrading: 0.2.0's list carries over (its folders
  as they are, each workspace file replaced by its repo folder: the one set for it, else the folder most of its
  repos share, else the file's own folder), and so does the `gannet.checkoutFolder` folder
  (`~/github` by default) if it exists, so earlier users keep checking out there without being asked. The setting
  is then retired. *(builder's call)*
- A checkout belongs to the deepest listed workspace that contains it (with `~/` and `~/github` both listed,
  `~/github/perch` shows as `~/github`). *(builder's call)*
- The list stays per machine, in `machine.json`, as in 0.2.0.
- Every listed workspace is scanned on start for clones, by their `origin`. A
  workspace can hold several clones of one repo. Partial clones of dead windows are removed there too.

### Checking out

- **Check out** *(Sean)*:
  - **No workspace yet:** it asks for a directory, suggesting `~/github`, and saves it as a workspace. *(builder's
    guess, not corrected)* The question is a quick pick, "Where should Gannet check out repos?", with `~/github`
    (created if absent) and **Choose a folder…**, so no path is typed. *(builder's call)*
  - **One workspace:** the repo goes there, with no question.
  - **Several:** a quick pick of the workspaces chooses where; the first entry is the workspace that holds the
    most folders of this window. *(builder's call on the order)*
  - **Already checked out:** the quick pick is shown even with one workspace, so Sean decides where the next copy
    goes; it ends with **Other folder…**. *(Sean; builder's call on Other folder…)*
  - **Missing** workspaces are not offered; when every workspace is Missing, it is as if there were none.
    *(builder's call)*
- **Folder name:** the first free one of `<repo>`, `<owner>-<repo>`, `<repo>-2`, `<repo>-3`, … — so a second copy
  in the same workspace is `<owner>-<repo>` and a third `<repo>-2`, with no prompt. *(build ruling: the plan's
  test expected `<repo>-2` for the second copy; the order above stands)* A folder is never reused, by **Check out** or **Check out
  to…**: 0.1.0's "same repo already there: just remember and add it" is gone, since a checkout already there is
  already listed; the folder can be renamed later,
  since Gannet finds checkouts by their `origin`. *(Sean chose no prompt)*
- **Check out to…** still picks any folder for one checkout, without adding it to the list. *(builder's call)*
- Every copy pushes as the account it was checked out from. *(Sean, from 0.1.0)*
- After cloning, the folder is added to the open window, unless it already sits inside one of the window's
  folders (seclab, where the window is `~/`). *(as 0.2.0)* No window is ever opened.
- A checkout cut off by an extension restart is resumed by the next start of the same window's extension host,
  as in 0.2.0. The pending record names the target folder once it is chosen; if that folder already holds the
  clone when the job resumes (the restart came after the rename), the job only finishes setting it up and adding
  it, and never clones a copy. *(builder's call, from the builder check)*
- Unchanged from 0.1.0: the token is fetched before git runs (stop with the signed-out error if there is none),
  one clone at a time, progress with **Cancel**, and if VS Code refuses the folder a note offers **Add to
  workspace**.

```
 User            Tree               Workspaces list       git / Disk              This window
  |                |                      |                    |                        |
  |-- Check out -->|-- list ------------->|                    |                        |
  |                | [none / all Missing]  ask a directory (suggest ~/github), save it; [cancel] stop |
  |                | [one]   use it        |                    |                        |
  |                | [several, or already checked out]  quick pick of workspaces        |
  |<-- pick -------|                      |                    |                        |
  |                |-- first free name: <repo>, <owner>-<repo>, <repo>-2… ->|              |
  |                |-- pending {repo, account, target} in machine.json  |                       |
  |                |-- token; clone into a partial folder (queue, progress, Cancel), rename ->|    |
  |                | [fails / Cancel]  partial removed, git's error shown              |
  |                |-- push as the account; remember this checkout  |                       |
  |                |-- add to window, unless inside one of its folders --------------------->|
  |                | [refused]  note with Add to workspace;  then clear pending                 |
  |                | [restart after the rename]  resume finds the clone at target: set up + add, no new clone |
  |<-- green Octocat, "~/ · /git" ---------|                    |                        |
```

## One sidebar, drawn as a webview (0.4.0)

0.4.0 changes how Gannet is drawn, not what it does. 0.3.0's sidebar held two views, Workspaces and the repo tree,
so VS Code drew a header row above each: the owners sat under a `∨` row even with the tree's title empty. *(Sean:
"instead of all roots of the repos tree, no repos tree"; "the skills panel is done like that. some configuration
panel on top, then, trees below", pointing at Perch's Sessions panel)* Where this section and the sections above
disagree on how things look, this section wins; everything about what the tree holds, the checkout flow, caching
and workspaces stays as 0.3.0 describes.

**Loading (0.5.2).** Until the first rows come (GitHub is asked for every account first) the tree shows a spinning
**Loading repos…** row, and again after ⟳; the workspace panel stays empty until its list comes, never a lone
**Add folder…**. *(Sean: "no indication of the trees are being loaded up")*

```
GITHUB                               [+ account] [⟳]
  /git                                  [📂] [✕]     (buttons show on hover)
  ~/github                              [📂] [✕]
  ~/old                     Missing           [✕]
  + Add Workspace…
 ───────────────────────────────────────────────
 ▸ (org) bpmn2               via seanahn
 ▾ (org) co-e                via co-sahn
   ▸ (cat) reliability-kit                           (recent repos first)
   ▸ (cat) atlas           ~
   ▸ All repos               312
 ▾ (person) seanahn
   ▾ (green cat) perch       /git · ~/github       (two checkouts: one row each)
     ▾ /git/perch
       ▸ src                                       (folders: arrow only)
         (file) README.md                          (files: icon in the arrow's column)
     ▸ ~/github/perch
   ▸ All repos               143
```

### What it is

- **One view, a webview,** like Perch's Sessions panel. With one view in the container, VS Code merges its
  header into the **GITHUB** title (**GANNET** until 0.5.3), so there is no header row; **+ account** and **⟳** sit in that title. *(Sean)*
- **On top, the workspace directories** as a small configuration panel, not a tree: one row per directory (`~` for
  home, full path as tooltip), with **Reveal** and **✕ Remove from list** buttons
  that show on hover, **Missing** on a directory that is gone (Reveal is not offered there), and an **Add folder…**
  row at the end. *(0.5.5: **New Folder…** is always shown, the hover buttons keep their place so it never
  moves, and the last row reads **Add Workspace…**; Sean: "being able to add a new folder to a workspace is not
  obvious" and "the add a new folder that's shown is to add another workspace, right?")* A thin line separates it from the owners. *(Sean: "a little configuration panel on top")* The
  rules are 0.3.0's: a git repo is refused, removing deletes nothing, the list is per machine. *(builder's calls on
  the layout)*
  *(2026-11-28: the rows have no Reveal button; the button always shown reads **Create New Local Repo Folder…**;
  and two section headers, **Workspaces** and **GitHub**, stand in place of the thin line: Agentic Works'
  [note 104](../../../../docs/notes/104-gannet.md))*
  *(2026-12-02: Remove from List leads its line with the crossed-out pin, as Remove from Recent has, not ✕; Add
  Workspace…'s plus sits under the lines' arrows; see "A workspace's tree and Delete…")*
- **Reveal** shows the directory in VS Code's Explorer when it is one of the window's folders or inside one (seclab's
  `~`); otherwise in the system's file manager. A remote window (Remote-SSH) has no file manager to open, so there a
  directory outside the window's folders has no Reveal button, and the panel redraws its buttons when the window's
  folders change. *(Sean: "reveal in file manager does not do anything" on seclab; he chose "Explorer, else hide")*
  *(2026-11-28: the button is gone from the workspace rows, so nothing in the panel asks for this:
  [note 104](../../../../docs/notes/104-gannet.md#reveal))*
- **Below, the owners are the top-level rows,** with everything under them as 0.3.0's tree: an owner's
  recent repos, then All repos; under a repo its checkouts, folders and files; the same labels, descriptions, tooltips and expanded-at-start rules. *(Sean)*
- **Sticky scroll** *(2026-11-28)*: while the tree is scrolled, the parents of the row at the top stay pinned over
  it, as in VS Code's Explorer: [note 104](../../../../docs/notes/104-gannet.md#sticky-scroll).
- **Icons:**
  - folders have none, only the expand arrow; *(Sean, as in 0.3.0)*
  - every file has the same generic file icon, in the arrow's column, so files line up under the folders'
    arrows. A webview cannot use the file icon theme, so there is no per-type icon. *(Sean chose a generic icon
    over none)*
  - owners: an organization or a person icon; repos: the Octocat, green when checked out; errors: a warning
    icon. *(as 0.3.0)*
  - **All repos**: two small cats, one behind and above the other, drawn from the same codicon cat. *(Sean: "the
    all repos nodes, can we do small 2 cats icon?"; builder's call on the arrangement)*
  - icons are inline SVG in the page, like Perch's; no icon font or other dependency. *(builder's call)*
  - the repo icon is codicon `github-alt` itself, copied into the page (CC BY 4.0, credited in the code), the cat
    with no circle; 0.4.0 shipped a hand-drawn round GitHub mark by mistake. *(Sean: "somehow the circle on cat icon
    is back")* It draws at about 13 px inside the 16 px icon box, so labels stay aligned. *(Sean: "can
    you make the icon smaller"; builder's call on the size)*
- **A repo's tooltip does not repeat its name** (the row shows it). A repo only on GitHub says **Only on GitHub**; a
  checked-out one has a line per checkout: its path, its branch (`detached at <sha>` when no branch is checked
  out), and `pushes as <login>` when it pushes as an account, e.g. `/home/jovyan/atlas · main · pushes as
  co-sahn`. A checkout row's tooltip is its one line. The branch is read from the checkout's `.git` each time the
  row is drawn, following a worktree's `.git` file. *(Sean: "you already know the repo, remove the first line from
  tooltip and show the branch name if the repo is checked out"; builder's call on the line's format)*
- **Colours and fonts come from the VS Code theme** (sidebar background, list hover and selection, description
  colour, `charts.green`), so it looks like a native tree in any theme. *(builder's call)*

### How it behaves

- **Expanding** a row asks the extension for its children only then, as the tree did, so a remote folder is fetched
  when opened. Rows that start expanded (organizations, an own account without organizations) are fetched on
  first draw. A row being fetched shows a small spinner. *(builder's call)*
- **Expansion is remembered** per row, across hiding the sidebar and reloading the window. *(builder's call)*
- **Clicking** a row does what clicking its tree item did: open a file, open on GitHub, sign in, and so on.
  Clicking a row with children toggles it. *(builder's call)*
- **The cloud button** shows on hover on every repo row. On a repo not checked out it is **Check Out**; on one
  already checked out it is **Check Out Another Copy**, which runs the same Check Out: the quick pick of workspaces,
  with the next free folder name and Other folder…. *(Sean: "even if the repo is already checked out, the checkout
  icon should show up to checkout as a different folder"; 0.4.0 first had it only on repos not checked out)*
- **PRs** (a small window, 2026-11-28) shows on hover on every repo row, the rows pinned at the top included, with
  the PRs part on or off. It opens the repo's tab in the main window: a row of links, **PRs** and **Commits**, with
  the tab's branch at its right (kept per repo in `~/.config/agentic-works/repo-branches.json`); the open PRs into
  that branch or its commits, and a page for reading a PR or a commit. The PRs part's switch sets the button's title
  and where the tab opens: **PRs and Commits**, the tab opening on its PRs, while the part is on; **Commits**, the
  tab opening on Commits, while it is off. A PR's page or a commit's page is what a chat is told you are looking at.
  *(Sean: "on repo line, can we add one more icon"; the tab, its rules and its later stages are in note
  [106](../../../../docs/notes/106-repo-panel.md); the branch and Commits, 2026-11-29, in note
  [109](../../../../docs/notes/109-repo-branch-and-commits.md))*
- **Hide Owner** (an open-eye button on hover, *Sean: "can we have an eye icon instead?"*; it was a closed eye until
  *Sean, 2026-11-29: "the icon shows as a closed eye, use open eye"*: the eye says what the row is, as the PRs
  panel's do; or right-click; on an
  organization or another owner, the rows shown `via <account>`) leaves that owner
  out under every account, matched without case, and adds it to the `repos.hiddenOwners` setting; the
  **Hidden** row brings it back: a last top-level row, shown only when something is hidden, listing the hidden
  owners and then the hidden accounts as the settings name them, each with a closed-eye button (and right-click
  Show Owner / Show Account) that takes it out of the setting. *(Sean: "once i hide, there's no way to show it?";
  builder's call: accounts in the same row, since Hide Account had the same gap)* An account's own login is not an owner to hide: **Hide Account** does that. *(Sean: "add
  a way to hide for example bpmn2"; builder's calls on the setting and its scope)*
- **Right-click** shows VS Code's own context menu with the same entries, on the same kinds of row, as 0.3.0's
  tree: Check out, Check out to…, Reveal, Add to window, Push as, Open on GitHub, Hide account. VS Code's default
  Cut/Copy/Paste entries are left out. *(builder's call: native menus, so commands and their conditions are
  unchanged)*
- **Keyboard:** the list takes focus; Up/Down move, Right expands or goes to the first child, Left collapses or goes
  to the parent, Enter or Space does what a click does. The context-menu key is not supported (a webview cannot
  open VS Code's menu itself). *(builder's call)*
- **Refreshing** (⟳, a checkout, a workspace or account change) redraws from the top and keeps what was expanded;
  only ⟳ reads repo lists from GitHub again. *(as 0.3.0)*
- No search box, no drag and drop, no multi-select. *(non-goals: the tree had none)*
- A click or expand that names a row the extension no longer knows (it arrived just after a refresh) is ignored
  quietly; the page asks for each row's children at most once per redraw. Rows are 22 px high and indent 8 px a
  level, as VS Code's lists. The view's name is empty, so its title is just the container's, **GITHUB** since 0.5.3 (*Sean: "the title of gannet explorer, do not say gannet, say github"*; it was **GANNET**). *(builder's calls)*

### How it is made

- The tree's model stays: the code that decides an owner's children, a repo's label, description, icon, tooltip,
  click and context value is kept and tested as it is. The webview is only a new way to draw it: the extension
  turns each node into a row (id, label, description, tooltip, icon, colour, has-children, expanded-at-start,
  context value, click) and sends rows when the page asks for a row's children. *(builder's call: keeps 0.3.0's
  tests and behaviour)*
- Every row has a stable id, built from its parent's id and its own key, so expansion can be remembered and a
  right-click can name the row it was on. *(builder's call)*
- The Workspaces view and its tree code are removed; the panel is drawn from the same workspace list.

```
 Page (webview)             Extension                       GitHub / disk
   |-- ready ----------------->|                                |
   |<- workspaces + root rows -|-- owners (cache / API) ------->|
   |-- expand(id) ------------>|-- children of node id ------->|
   |<- rows(id) ---------------|                                |
   |-- right-click on row -> VS Code menu -> command(nodeId) -->|
   |                           |-- node lookup; checkout ------>|
   |<- redraw -----------------|  (tree changed)                |
   |-- expand(id) for each remembered expanded row ...          |
   |-- expand(id) fails -------|                                |
   |<- rows(id) = [error row] -|  (signed out, rate limit, 404: shown in place of the children, as 0.3.0) |
```

## New folders not on GitHub yet (0.5.0)

A repo often starts before it is on GitHub. For work repos only the git admins can create the GitHub repo, so you
work in a local folder until it is ready, and it may never be pushed at all. *(Sean)* Most people make that folder
by asking Claude; some will want to do it by hand from the workspace panel. *(Sean: "some ppl may want to do it
manually from the workspaces links in the gannet explorer")* Either way the folder should sit under the org it is
meant for. *(Sean: "visually the new folder should sit under one org, right?")*

```
GITHUB                               [+ account] [⟳]
  ~/github                   [+📁] [📂] [✕]          (buttons show on hover)
  + Add Workspace…
 ───────────────────────────────────────────────
 ▾ (org) co-e                via co-sahn
   ▾ (dim cat) newthing      not on GitHub yet · ~/github
       (file) notes.md
   ▸ (cat) atlas
   ▸ (two cats) All repos    312
```

### What it is

- **New Folder…** is a new hover button on each workspace directory in the panel (not on a Missing one). It opens a
  name box in place, just under that directory's row, as Explorer's New File does (*Sean: "can you do that in
  place without using vscode's text box on top?"*); Enter takes the name, Escape or clicking away cancels. Then, in the same
  place, it lists the owners the folder can go under, the owner rows the sidebar shows (*Sean: "owner choice in
  the sidebar too"*): Up/Down and Enter or a click pick one, Escape or clicking away cancels; with no account
  signed in it says to add one. Then it creates `<workspace>/<name>`, and shows it under that owner.
  *(Sean)*
  - The name is one folder name: not empty, no `/` or `\`, not `.` or `..`. The message under the name box says what
    is wrong as you type, and Enter does nothing until it is fixed. *(builder's call)*
  - **A folder of that name already there** (one Claude made, say) is adopted instead of created: the message under
    the box says `<name> exists: it will be put under an owner`, and the rest is the same, with no mkdir. A file of that
    name, a folder whose `origin` is already a GitHub repo, or one already recorded is refused with a message
    saying so. *(Sean chose adoption over listing unplaced folders: most new folders are made by asking Claude)*
    Since 2026-12-01 a GitHub clone or a recorded folder typed by name is picked instead, as below.
  - **The folders already there are listed** under the name box, so you see what the directory holds before naming
    a new one *(Sean, 2026-12-01: "can we show the list of folder and allow entering new folder? so that the user
    knows what folder are already there?")*. Each row is a folder of the directory, dot folders left out: a clone
    with the cat and its repo (`acme/devsecops`), one recorded under an owner with the dim cat and `not on
    GitHub yet · <owner>`, a plain one with the folder icon. Typing narrows the list to the names that hold what is
    typed, any case: the one named exactly first, then those it starts, then the rest; at most 10, with `N more: type
    to narrow` under them. Down and Up move through the list (Up from the first goes back to the name); Enter or a
    click picks the row, Enter with no row picked takes the name as before. The box's placeholder says `New folder
    name, or pick one below`. *(builder's calls: the order, the 10, the keys)*
    - **Picking a clone** puts its repo in Recent under its owner when it isn't shown there, as the pin button on
      a repo in All repos does; when it is shown there already it stays where it is *(Sean: "if an existing folder is
      chosen and if the folder is not already pinned (in the latest), pin it")*. Typing a clone's name exactly says
      `<name> is a clone of <owner>/<repo>: Enter adds it to Recent if it isn't there`, over the check's refusal. A
      clone of a repo no signed-in account lists says so and pins nothing. *(builder's calls)*
    - **Picking a recorded folder** does nothing more: its row is first under its owner already. Typed exactly, the
      message says `<name> is under <owner> already`. *(builder's call)*
    - **Picking a plain folder** takes its name and goes on to the owner list, as adopting it by name does.
    - The extension lists only a directory in the workspace list, and pins only one folder name in one; it reads
      each folder's `.git/config` and runs nothing in it, as the scan for clones does. *(builder's calls)*
  - The owner is picked from the owner rows the sidebar shows now, labelled as they are (`co-e  via co-sahn`);
    hidden accounts and owners are not offered. Escape at either question creates nothing. *(builder's call)*
  - The new folder is added to this window, as a checkout is, unless it already sits inside one of the window's
    folders (seclab's `~`). No new window opens. *(builder's call; Sean did not object)*
- **Gannet touches nothing in the folder:** no `git init`, no remote, no GitHub repo. It keeps its own record,
  per machine like the workspace list: the folder's path, and the owner row it was put under (the owner and the
  account it is reached through, as `co-e via co-sahn` is one row and `co-e via seanahn` another). The record is
  written before the folder is added to the window, since adding a folder can restart the extension. *(Sean chose this: "since we do not even know if the local repo will ever be pushed to remote")*
- **The row:** first under its owner, before the recent repos. Label: the folder name. Description: `not on
  GitHub yet · <workspace>`. Tooltip: the folder's path, and its branch if it is a git repo. Icon: the cat, dimmed
  (the description colour). It expands to the folder's files on disk, as a checkout does. The record keeps its
  own path: removing the workspace from the list does not drop it, and the description then shows the folder's
  parent (`~/old`). *(builder's calls,
  Sean agreed to the shape)*
- **Right-click** on it: Reveal, Add to Window, **Move to Owner…**, **Forget**. *(Sean)*

### Moving it to another org

- **Drag and drop:** a "not on GitHub yet" row can be dragged onto any owner row; owner rows highlight while it is
  over them, and dropping there moves it. Nothing else in the sidebar is draggable or a drop target. *(Sean: "maybe
  drag and drop or a new icon?", then "yes" to both ways)*
- **Move to Owner…** (right-click): a quick pick of the same owners (VS Code's, at the top), for the keyboard and for an owner scrolled far
  away. *(Sean)*
- Moving changes only Gannet's record (the owner and its account, from the row dropped on or picked); the folder
  stays where it is on disk. Dropping on its own row does nothing. *(builder's call)*
- **Forget** removes the record and the row, and leaves the folder on disk. *(Sean: "yes")*
- Repos that are on GitHub cannot be moved: their owner is GitHub's. *(builder's call)*

### When it reaches GitHub

- Gannet reads a recorded folder's `origin` each time it draws the folder's owner, expanded by hand or at start.
  - **No GitHub origin:** the dim row, as above.
  - **Origin `github.com/<owner>/<repo>`, but GitHub does not list that repo for any account yet** (no admin has
    created it, or the lists are older than it): the dim row stays, its description becoming `<owner>/<repo>, not
    on GitHub yet`. The folder never disappears from the sidebar while it waits. *(builder's call)*
  - **Origin listed by GitHub** (in an account's recently pushed or kept All repos list): the record is dropped and
    the folder is remembered as a checkout of that repo, so it shows as a normal green checkout under the remote's
    owner, as a repo you cloned yourself does, and the whole sidebar redraws so every row of that owner shows it.
    If the remote's owner is not the recorded one, it moves there by itself: GitHub is right. *(builder's call:
    "it will show up in the repos nodes", Sean)*
  - The checkout gets no push account and nothing is written to its `.git/config`: like a repo cloned by hand, it
    offers **Push as This Account**. *(builder's call: Gannet touches nothing in the folder)*
- A recorded folder that is gone from disk is dropped from the record quietly, as a missing checkout is.
  *(builder's call)*
- If its owner row is not shown (account hidden or signed out, owner hidden), the row is not shown either; the
  record is kept and the row comes back with the owner. *(builder's call)*
- A GitHub repo of the same name under the same owner is a different row until the folder's `origin` points at it.
  *(builder's call)*
- After ⟳ the next All repos opening fetches the lists again, so a repo an admin just created is found then.
- **⟳ also rescans the workspace directories** for clones, so a folder whose remote you have just set turns green
  without reloading the window. Today they are scanned only on start. *(builder's call; Sean did not object)*

### Not in this version

- Creating the GitHub repo, `git init`, setting a remote, or pushing. *(Sean: only admins can create work repos)*
- New Folder… from an owner's right-click (asking for the workspace instead). Moving a folder on disk. Showing
  unplaced folders anywhere but the list under the name box (2026-12-01).
- Other windows on the same machine read the same record but are not told of a change; they show it at their
  next redraw. *(builder's call)*

```
 Page (webview)            Extension                         Disk / settings
   |-- ws newFolder(path) ->|                                   |
   |                        |-- name box in place (checked as typed) |  Escape: nothing
   |                        |   exists? adopt; file/GitHub clone/recorded: refused
   |                        |-- owner list in place (the owner rows) |  Escape: nothing
   |                        |-- mkdir <ws>/<name> (unless adopted) ->|
   |                        |-- record {path, owner, account} ->|  (before the window changes)
   |                        |-- add to window (unless inside one; refused: the checkout's note)
   |<- reset; rows ---------|  (owner shows the new row first)  |
   |-- drag row onto owner row, or right-click Move to Owner… -> quick pick
   |   move(id, ownerRowId) |-- record.{owner, account} = target row ->|
   |   right-click Forget   |-- record removed (folder kept) -->|
   |<- reset; rows ---------|                                   |
   |-- expand owner (or drawn open) ->|-- origin of each recorded folder ->|
   |                        |   none: dim row; co-e/newthing not listed: dim row, "co-e/newthing, not on GitHub yet"
   |                        |   listed: drop record, remember as a checkout of co-e/newthing
   |<- reset; rows: green co-e/newthing under co-e, everywhere co-e shows
   |   (mkdir fails: name taken since the check, no permission: an error message, no record, nothing added)
   |   (folder gone from disk: record dropped quietly, no row)
```

Calls made while building it *(builder's calls)*:

- A folder that turns into a checkout redraws the tree at once; the sidebar drops the answer already on its way and
  the page asks again, so a dim row never lingers beside the green one.
- **Move to Owner…** leaves the folder's own owner row out of the pick.
- A folder that turns into a checkout of an older repo, one only All repos lists, is counted as used, so it shows at
  its owner's top level rather than only inside All repos.
- Reveal on a row (a new folder or a checkout) shows it in the Explorer when it is inside the window's folders, else
  in the file manager; in a remote window, which has none, it says to Add to Window instead.
- The name box already says no to a folder that is recorded under an owner, as well as after Enter.
- The extension checks the typed name each time it changes (the page asks, the extension answers); an answer for a
  name no longer in the box is dropped. A command call without a name still asks in VS Code's input box.
- ⟳ rescans every listed workspace for clones, so one made by hand since VS Code started shows without a reload.

## A checkout's branch, from its row (0.5.x)

A repo row's description named the folders it was checked out in, which the tooltip already lists. It now says what
the folder is on instead, and lets that be changed in place.

- **The row.** `archived` stays; no path. A repo checked out once shows that checkout's branch as a label, `main ▾`
  (a detached HEAD: its short sha; HEAD unreadable: nothing). Several checkouts show `2 copies`, not clickable; the
  tooltip has each path with its branch, as before. The branch is read from `.git/HEAD` (following a worktree's
  `.git` file) as the row is drawn: a file read, no git, so the row never waits; it is read again when the row is
  drawn after a switch. Nothing watches it. *(builder's call: synchronous over a later label)*
- **The drop-down.** Clicking the label opens a box under the row, as the Delete… box does: a filter, focused; then
  **Local**, the current branch first with ✓, the rest the one committed to last first (`for-each-ref
  --sort=-committerdate`), narrowed as you type. With text, **On GitHub**: up to 20 of the checkout's own
  `refs/remotes/origin/*` whose name holds it (any case), not origin/HEAD and not one with a same-named local branch;
  no network. It ends with **Fetch, then search again** (`git fetch origin`, "Fetching…", its error shown, then the
  list again). Last, when the text names no branch here or on origin and `git check-ref-format --branch` takes it,
  **Create '<name>' from <branch>**. Up/Down move, Enter picks, Escape or a click elsewhere closes.
- **Picking.** A local branch: `git switch -- <name>`; one only on origin: the same, and git makes the tracking
  branch, or, when git will not guess (another remote has the name), `git switch -c <name> --track origin/<name>`; a
  new one: `git switch -c <name>`. In the checkout's folder, with the part's runner (an argument list, no shell). When
  git refuses, its first lines show in the box and nothing changes; when it works the box closes, the repo's rows
  are drawn again, and the workspace folder holding the checkout is read again.
- **What the page may ask.** The page names only the row; the host finds the row's one checkout itself. A name is
  taken only when the host lists it again for its kind (local, on origin), or for a new branch when it is no branch
  yet and `check-ref-format` takes it as itself; a name starting with `-` never reaches git. (`src/branches.js`)

## A workspace's tree and Delete… (0.5.x)

Sean, 2026-12-01: "i don't think i use folderd under isec on the jupyter pod any more. i use the git repos directly
under the home directory. however, atm with my repos explorer, there's no way to delete the isec folder or a folder
under isec folder, in the workspaces, each workspace, we can make it as tree structure? by default collaped? then on
each node, we can add delete that deletes the folder/file, right?" And: "we prob need a confirmation dialog for the
deletion act regardless if the folder holds changes that are not pushed or not. hopefully, the user will delete only
the ~/isec/[a repo] instead of ~/isec."

Sean, 2026-12-02, on deleting `/git` (121 repos): "when i clikc the delete icon on a workspace on the repos explorer,
it takes forever to generate the list on what's not pushed, then it shows this giant ugly confirmation dialog.
suggest a better way". He chose a box in the Repos view, and: "the tooltip for trash icon, say Delete
recursively..., then, the remove from list icon, instead x, show unpin icon"; "+ Add Workspace... line is
indendated, alighn with the above lines >". Measured then: the size walk took 720 ms with the extension held; git
asked about every repo at once took 24 s, 22.8 s of it one repo (`/git/v8`, whose `git status` spends 23 s
refreshing a stale index that `--no-optional-locks` keeps it from saving).

```
 WORKSPACES
  (unpin) ▾ (folder) /git               [🗑] [📁+]
      ┌───────────────────────────────────────────┐
      │ Delete /git?                              │
      │ Goes to the Trash and leaves the          │
      │ Workspaces list.                          │
      │ 121 repos · over 27 GB                    │
      │ ⚠ 52 repos have work on no remote         │
      │   agentic-works    3 unpushed · 2 changed │
      │   …                                       │
      │   47 more                                 │
      │ ? 11 git couldn't read                    │
      │ ◌ Checking 120 of 121…                    │
      │ Type git to delete it:                    │
      │ [git                                    ] │
      │                         [Delete] [Cancel] │
      └───────────────────────────────────────────┘
            ▸ (cat) agentic-works   …
          + Add Workspace…
```

### What it is

- Each workspace line gets an arrow after its Remove (the crossed-out pin, as Remove from Recent has; ✕ until
  2026-12-02); a click on the line opens its tree, closed at first. The rows are the GitHub tree's disk rows (folders
  first, any case, hidden ones too), indented under the workspace's arrow. A folder with `.git` shows the cat, its
  origin's repo and `N changed` (from `git status`). Add Workspace…'s plus sits under the lines' arrows.
- **Delete…**: a bin on hover on each row of the tree and on the workspace line (not on the home folder, nor a
  missing one), and on a row's right-click menu. The bin's tooltip on a folder and on a workspace line is **Delete
  Recursively…**; on a file, **Delete…**. Remove stays **Remove from List**, which deletes nothing.
- It always asks, in a box that opens right under its line in the Repos view, not in VS Code's dialog; only one box
  is open at a time. At once it says what Delete does: "Goes to the Trash" (and, for a workspace, "and leaves the
  Workspaces list"); "Deleted for good" in a remote window, which has no trash; for a link, that only the link goes.
  Then the repo count, and the size once counted ("121 repos · over 27 GB"; "A file · 5 bytes"; "A folder · 12 KB").
- The check fills it in as git answers, eight repos at a time: "⚠ 52 repos have work on no remote", one line per repo
  (uncommitted files, commits no remote branch has), most unpushed commits first, then most changed files; the first
  five, then "47 more", which opens the rest; each line's tooltip is the repo's full path. Then "? 11 git couldn't
  read", listed the same way; a repo that has not answered in 10 s counts as not checked ("? 10 git couldn't read · 1
  not checked", each line saying which). "Checking 120 of 121…" while it runs. One clean clone: "A clone of X;
  nothing in it is uncommitted or unpushed."
- A worktree's branch is counted once, in its repo (Sean, 2026-12-02, after a read-only run on `/git` showed two
  worktrees repeating their repo's 586 and 56): deleting a worktree leaves its branch in its repo, so the worktree's
  line has only its uncommitted files, and commits its own detached HEAD alone holds. A repo's own checkout counts
  every local branch's commits no remote has, and its detached HEAD's. One clean worktree: "A worktree of ~/x, which
  keeps its commits; nothing in it is uncommitted.", and Delete is enough.
- **Delete** is on once every repo has answered or had its 10 s; a file, a link, or a folder with no repos is ready
  at once. The folder's own name (`git` for `/git`) is typed first only when something is at stake: a whole
  workspace, or a folder holding a repo with work on no remote, one git couldn't read, or one not checked. Delete
  stays off until the name matches; then Enter deletes too.
- Escape or **Cancel** closes the box and stops the check (its git processes are stopped). After Delete the box says
  "Moving to the Trash…" ("Deleting…" for good); the line goes when it is done, or the box says what went wrong, with
  **Close**. A refusal is said in the box too.
- After it: a workspace leaves the list; New Folder records inside it are forgotten; checkouts gone from disk are
  dropped; window folders inside it are taken out of the window; the sidebar redraws.

### Rules

- Only inside a listed workspace directory, or one itself (the page's message is checked by the sidebar, the path
  again by the box). Never the home folder or a folder holding it; never a folder holding this extension or
  `process.execPath` (the VS Code server on a remote machine); nothing not there.
- The Trash failing is said in the box; it does not fall back to deleting for good.
- git is read only, each with `--no-optional-locks`: `status --porcelain`; `symbolic-ref -q HEAD` (whether HEAD is
  detached); then `rev-list --count --branches [HEAD] --not --remotes`, HEAD only when detached; for a worktree, only
  when detached, `rev-list --count HEAD --not --branches --remotes`. Repos are looked for three folders down, not in
  `node_modules`, links not followed. Which ones are worktrees is read from disk before the check (`whoCounts`). At most eight repos are asked
  at once; one that has not answered in 10 s has its git stopped and counts as not checked, and holds up only its own
  place. The size walk gives way to the extension's other work every 2,000 entries, stops after 300,000 entries or
  3 s and says "over"; it and the check stop when the box closes.
- The extension decides (`src/deleteBox.js`, with `deleting.js`'s `checkRepos` and `boxModel`); the page draws what
  it is sent and sends back Delete (with the box's token and the name typed) or Cancel. Delete is checked again by
  the extension: the box open, ready, the name matching.

Calls made while building it *(builder's calls)*:

- The workspace tree's ids are `w:<path>/…`; the sidebar makes the root node when the page first asks for it, for a
  listed directory only.
- A workspace line's bin sits left of New Folder and shows on hover only, so the line looks as it did.
- "Unpushed" counts commits on any local branch that no remote-tracking branch has, so a branch never pushed counts.
- 2026-12-02, who counts a repo's branches (`whoCounts`): a checkout whose `.git` is a folder. A worktree (its `.git`
  a file) names its repo through its folder's `commondir`, compared by real path. A repo going with the folder that
  has no checkout of its own there (a bare repo beside its worktrees) is counted by its first worktree; a checkout
  whose `.git` names a git folder of its own elsewhere (a submodule's, `--separate-git-dir`) keeps its commits there.
  A worktree whose repo is gone names none, and git can't read it either. A repo with no commit yet counts 0, not
  unknown.
- 2026-12-02: "Delete Recursively…" in title case, as the panel's other tooltips; the right-click menu keeps one title,
  **Delete…**, for files and folders alike.
- The name is matched exactly, case and all. The box takes the focus when it opens (the name, when asked); clicking
  elsewhere does not close it, unlike New Folder's name box, as the check may take a while; opening New Folder closes
  it, and opening a box ends New Folder's name.
- The same bin again while its box checks keeps that box; another bin replaces it. A page drawn again (the view hidden
  and shown) gets the box again. A Delete… with no path at all has no line to open under: VS Code's error message.
- A repo whose `status` failed but whose unpushed commits are known is listed as at stake, not as unread.
- Deleting for good on a remote host no longer holds the extension: it is `fs.promises.rm`, as `rm -r` would.

## Checkout

- **Default folder:** setting `gannet.checkoutFolder`, default `~/github`. A repo goes to `<folder>/<repo>`; if
  that folder is taken by a different repo, `<folder>/<owner>-<repo>`. *(Sean: one folder by default;
  builder's call on the name and on clashes)*
- **Check out to…:** a folder picker; the repo is cloned into `<picked>/<repo>`.
- Cloning runs `git clone https://github.com/<owner>/<repo>.git` with the account's token passed for that one
  command in git's environment (`GIT_CONFIG_COUNT`/`KEY`/`VALUE`), never on the command line where other users
  of the machine could read it, and never in `.git/config`. The remote stays a plain https URL. *(builder's
  call; moved off the command line after review)*
- **The repo pushes as the account it came from.** *(Sean)* After the clone, Gannet writes, in that repo's
  `.git/config` only:
  - `credential.https://github.com.helper` first set empty (so the machine's helpers are skipped for this repo),
    then a Gannet helper, and `credential.https://github.com.username = <login>`;
  - for a **gh** account the helper answers git with `gh auth token --user <login>`, run each time git asks, so
    no token is stored and it works from any terminal; *(builder's call on the mechanism)*
  - for a **VS Code** account the token lives only in VS Code, so the helper is a small script shipped with
    Gannet that asks the running Gannet for it over a local socket readable only by the user. Pushes from
    VS Code work; from a terminal with VS Code closed they fail with a message saying to open VS Code or add
    the account to gh. *(builder's call)*
  - A repo recognised as local but not cloned by Gannet (found in the default folder) is left as it is, with a
    **Push as <login>** action on its node that writes the same settings. *(builder's call)*
  - Commit author (`user.name`, `user.email`) is not changed. *(builder's call)*
- If the account has no usable token, checkout stops before git runs, with the signed-out error.
- If the target folder already exists: the same repo (matching `origin`) is treated as already checked out and
  just remembered and added; anything else picks the `<owner>-<repo>` name, and if that is taken too, asks for a
  location.
- Progress shows in a notification with **Cancel**; cancelling stops git and removes the partial folder.
- One clone at a time; a second **Check out** waits in a queue. Git clones into `<target>.gannet-partial-<pid>`
  (the window's process) and is renamed when it succeeds. On start Gannet removes the partial folders in the
  checkout folder whose window is gone, never one another window is still filling. *(builder's call)*
- A checkout is kept in `machine.json` (with the process of the window doing it) until it is in its workspace, so one cut off by an extension restart is
  started again on the next start. *(builder's call, after review)*
- After a successful clone, the folder is appended to the current workspace with
  `vscode.workspace.updateWorkspaceFolders`; no new window. *(Sean)* Note: adding a second folder to a
  single-folder window turns it into an untitled multi-root workspace, and VS Code restarts extensions when
  that happens; Gannet must cope with being restarted right after a checkout.
- Where each repo was checked out is remembered (`machine.json`, per machine; 0.1.0's entries in global state
  are carried over once, and those not on this machine's disk dropped). On start Gannet also recognises
  clones already sitting in the default folder by their `origin` URL, so repos cloned by hand show as local.
  A remembered folder that no longer exists **on disk** is forgotten (not one that is merely missing from the
  workspace, since right after a restart the workspace may not list it yet). If `updateWorkspaceFolders`
  refuses, the repo stays checked out and remembered, and a note offers **Add to workspace**.

## Errors

- A gh account whose `gh auth token` fails, or any account whose token GitHub refuses (401): the account node
  shows **signed out**, with **Sign in** (VS Code accounts) or a note to run `gh auth login` (gh accounts).
- Rate limit (403/429 with the rate-limit headers): the node shows the error and when to try again.
- An org that enforces SAML SSO and has not authorized the token: GitHub answers 403 with an `X-GitHub-SSO`
  header. The node says the org needs authorizing, with **Authorize** opening the URL from that header. In All
  repos, such orgs' repos are simply missing (GitHub leaves them out); a 403 with the SSO header on any call is
  reported this way, never as a rate limit. *(builder's call — the company's orgs may enforce SSO)*
- The `gannet:` provider asks Accounts for the token itself, so a read-only editor restored after a restart
  works; if the token is gone it shows the signed-out error in place of the file.
- A repo the account cannot see any more (404): removed from Recent.
- Clone failure: git's last error line in the notification; the partial folder is removed.

## Build details

Rulings settled while planning the build, all builder's calls:

- VS Code ≥ 1.94, for `vscode.authentication.getAccounts`.
- Recent merges the repos used in Gannet (most recent first, only those GitHub still lists), then this machine's
  checkouts by local git activity (only those GitHub lists, matched ignoring case), then GitHub's `sort=pushed`
  list, without duplicates, at most 10.
- A folder of more than 1,000 entries (GitHub's contents API limit) ends with an item **More files — open on
  GitHub**. An empty repo expands to **Empty repository** and can still be checked out. Submodules and symlinks
  do not expand; a submodule opens its repo on GitHub.
- Clone sign-in is `http.https://github.com/.extraHeader=Authorization: Basic base64("x-access-token:<token>")`
  plus `credential.helper=` (so a refused token fails instead of quietly cloning as gh's active account), both in
  git's environment; git's error line is shown with the token masked. Needs git ≥ 2.31.
- A gh account's push helper, in the repo's `.git/config`:
  `!f() { test "$1" = get || exit 0; echo username=<login>; echo password=$(gh auth token --hostname github.com --user <login>); }; f`.
- A VS Code account's push helper is `!"<shim>" <login>`. The shim, `gannet-credential` in Gannet's global
  storage folder (a path that survives updates), is rewritten on every start to run the current VS Code's own
  Node (`ELECTRON_RUN_AS_NODE=1 <execPath>`) on `bin/gannet-credential.js`. Every VS Code window serves its own
  socket, `token-<pid>.sock` (0600, in `<global storage>/sockets`, 0700; under the temp folder if the path would
  be too long); the helper tries each, moving past a window that does not hold the account, and removes dead
  ones. The line protocol is `<login>` in, `ok <token>` or `err <message>` out.
- When the window cannot serve tokens — the socket fails, or on **Windows**, where this is not supported — a
  VS Code account's checkout gets no push settings at all (a warning says so) and is remembered with no account,
  so it uses the usual git sign-in and offers **Push as** later. gh accounts work everywhere.
- Repos found on disk but not cloned by Gannet are remembered with no account, and offer **Push as <login>**.
  Checking out a repo already local, from any account, only adds it to the workspace and keeps its push account.
- Hidden accounts are written to the user (global) settings.
- GitHub reports an empty repo's root as 404 "This repository is empty." (not 409), and lists a submodule inside
  a folder as a `file` with no `download_url`; both are recognised.
- **Push as** can be run again on a repo already set up: it clears the earlier helpers first. Repo names are
  matched without regard to case.
- A refused token is dropped from memory, and ⟳ drops every cached token, so `gh auth login` then ⟳ is enough.
- Recent's pool is one page (100) of GitHub's recently pushed repos plus All repos once opened; a repo used in
  Gannet but in neither is not shown until All repos is opened. A repo GitHub answers 404 for shows **No longer
  on GitHub** and leaves Recent. Tree items carry no ids, since a repo shows under both Recent and All repos.
- **Sign in** on a signed-out VS Code account runs VS Code's account picker. **Reveal in Explorer** reveals the
  folder in VS Code's explorer when it is a workspace folder, and in the system's file manager otherwise.
- Workspaces (0.2.0) — history: 0.3.0 replaced workspace files with directories, so most of this list no
  longer applies:
  - An edit to a workspace file follows the file's own indentation (tabs, or the width of its spaces) and line
    endings, so the lines it does not touch stay as they were.
  - A new window resumes only the checkouts whose window is gone, so opening a workspace while a checkout runs
    does not start it twice. An extension-host restart is a new process, so its cut-off checkouts are resumed.
  - **Add Workspace…** refuses a folder that is itself a git repo, so Check out never clones inside a repo.
  - On a workspace: an inline **Open in new window** button; **Open here** is not offered on this window's own
    workspace; **Set repo folder…** only on workspace files.
  - Workspace files are edited with `jsonc-parser` (`modify` + `applyEdits`), Gannet's one runtime dependency,
    so comments, trailing commas and other settings survive. A folder already listed, in either absolute or
    relative form, is not added twice; `uri` entries (remote folders) are ignored.
  - A workspace file's repo folder is the parent folder shared by the most of its folders, with ties going to the
    first such parent in the file. If there are no folders, or the file can't be read, it's the file's own folder.
  - This window's workspace is added to the stored list on activation, so other windows on the machine see it.
  - **Push as** on a repo in the Workspaces view asks which account first, since a folder there has none.
  - **New workspace…** writes `{"folders": [], "settings": {}}`, and refuses a name that already exists.
- Known gaps, left for later: **More files** links break for branch names
  with `/`; mixed-case logins may not reopen `gannet:` editors after a restart; partial folders outside the
  default checkout folder and the listed workspaces' folders are not cleaned; logins are not validated before being written into git config.
  From the Workspaces review: a workspace file starting with a byte-order mark cannot be read; after a fresh clone
  that lands outside a folder workspace the note says "already checked out"; two checkouts of one repo into two
  workspace files sharing a repo folder share one pending entry; drive-letter case is compared exactly on
  Windows; a workspace file is written in place rather than through a temporary file; repo nodes in Workspaces do
  not show **● local**; symlinked subfolders of a folder workspace are not listed; **New workspace…** with a name
  already taken shows the system's error.

## Flows

Expanding a folder of a repo that is only on GitHub, and opening a file:

```
 User          Tree view          Accounts        gh CLI        GitHub API        gannet: FS
  |                |                  |               |               |                 |
  |-- expand src/->|                  |               |               |                 |
  |                |-- token(login) ->|               |               |                 |
  |                |                  |-- auth token --user (first use) ->|             |
  |                |                  |<-- token -----|               |                 |
  |                |<-- token --------|               |               |                 |
  |                |-- GET contents/src (unless cached) -------------->|                 |
  |                | [200]            |               |               |                 |
  |                |<-- entries, sizes ---------------------------------|                |
  |<-- children ---|  (repo moves to top of Recent)  |               |                 |
  |                | [401]  account shown signed out  |               |                 |
  |                | [403 + X-GitHub-SSO]  "authorize org" with link   |                 |
  |                | [403/429 rate limit]  error + retry time         |                 |
  |-- click a.js ->| [size > 10 MB]  note + Open on GitHub             |                 |
  |                |-- open gannet://login/o/r/src/a.js ----------------------------------->|
  |                |                  |<-- token(login) ------------------------------------|
  |                |                  |-- token ----------------------------------------->|
  |                |                  |               |               |<-- GET raw ------|
  |                |                  |               |               |-- bytes -------->|
  |<-- read-only editor (or the error in its place) --------------------------------------|
```

Checking out, with the failures that matter most:

```
 User          Tree view          Accounts          git              Disk             Workspace
  |                |                  |               |                 |                  |
  |-- Check out -->|  (Check out to…: workspace list, or Other folder…)   |                  |
  |                |-- queue (one clone at a time)   |                 |                  |
  |                |-- token -------->|               |                 |                  |
  |                | [no token]  stop: signed-out error                 |                  |
  |                |<-- token --------|               |                 |                  |
  |                |-- pick target in the workspace's repo folder ------>|                  |
  |                | [same repo already there]  remember + add, no clone|                  |
  |                |-- clone into <target>.gannet-partial-<pid> (auth in env) ->|            |
  |<-- progress notification with Cancel             |                 |                  |
  |                | [success]        |               |                 |                  |
  |                |<-- exit 0 -------------------------|               |                  |
  |                |-- rename to <target> ------------------------------>|                  |
  |                |-- set repo's .git/config: push as <login> -------->|                  |
  |                |-- remember path; mark ● local   |                 |                  |
  |                |-- place in its workspace (this window: append) --------------------->|
  |                |                  |               |                 |  (extension host may restart)
  |<-- repo in Explorer, tree shows local files -----------------------------------------|
  |                | [refused]  note with Add to workspace             |                  |
  |                | [failure / Cancel]               |                 |                  |
  |                |<-- error line / killed -----------|               |                  |
  |                |-- remove <target>.gannet-partial-<pid> ------------>|                  |
  |<-- notification with git's error                |                 |                  |
  |                | [cut off by a restart]  next start: dead window's partial removed, checkout resumed
```

## Left to the builder

- Icons, wording of actions and notes, the activity-bar icon.
- Caching details and when caches expire, beyond "per session, ⟳ refreshes".
- How the tree is split into modules, and the tests' shape (offline stubs of `vscode`, `gh` and GitHub; one live
  test per flow above).
- README and Marketplace listing.
