# 510 — Repos: GitHub as a drive in VS Code

Built, 2026-11-25 (0.1.0); Workspaces built, 2026-11-25 (0.2.0); 0.3.0 (owners, workspace directories) built, 2026-11-25; 0.4.0 (one webview sidebar) built, 2026-11-25 (no PR: commits to `main`; the last commit with its plan is 4b91108e); 0.4.1 (Hide Owner, Check Out Another Copy, the cat icon without its circle) built, 2026-11-25; 0.4.2 (a smaller cat, two cats on All repos, Reveal that works in a remote window) built, 2026-11-27; 0.5.0 (new folders not on GitHub yet) built, 2026-11-27 (no PR: commits to `main`; the last commit with its plan is de3a4f65). 0.5.1 (a new folder named and placed in the sidebar, not in VS Code's boxes; Hide Owner's eye, a Hidden row to show them again) built, 2026-11-27; 0.5.2 (a spinning Loading repos… row until the first rows come, no lone Add folder… before the workspace list, no "private", a smaller eye) built, 2026-11-27. 0.5.3 (the sidebar titled GitHub) built, 2026-11-27; 0.5.4 (the cat in the activity bar) built, 2026-11-27; 0.5.5 (New Folder… always shown, Add Workspace…) built, 2026-11-27; 0.5.6 (this machine's checkouts in Recent, by local activity) built, 2026-11-27; 0.5.7 (a repo dragged or pinned between Recent and All repos) built, 2026-11-27; git colours on files and folders (0.5.x, no version of its own) built, 2026-12-07, on branch `works3` from `main` at `2ab86762` with no PR, merged locally into main in `66bc90a` and included in 1.1.38; its plan last at `a609946c`. How to build, install and use it: [README.md](../../parts/repos/README.md).
Built on `main` with no PR (the first commits of a new repo); the build plan was last present at `0be55bfc`.
Workspaces were also built on `main` with no PR; their plan was last present at `0fa71446`.
0.3.0 was also built on `main` with no PR; its plan was last present at `4c817886`.
The changes of 2026-11-28 are in [note 511](511-repos.changes.md).
Since Agentic Works 1.1.0 (2026-11-27) it is that extension's Repos part, `parts/repos`, not one of its own: note
[101](101-agentic-works.md), "Gannet as the Repos part".

## Intent

VS Code's file explorer starts from the disk: a folder is opened, and it may happen to be a git repo. Gannet
starts from the other end — from what GitHub says is available to you — the way Google Drive shows your files
before any of them are downloaded. You browse a repo's files without having it locally, and when you want one,
you check it out. *(Sean)*

The why, as guessed and not corrected: Sean works across several GitHub accounts and orgs (seanahn, contoso-sean and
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
- A checked-out repo is added to the current workspace; no new window opens. *(Sean)* *(Since 2026-12-31 only when you
  ask for it: [Add to Window](#add-to-window-2026-12-31). Since 2027-01-01 by itself again, in a window on a workspace:
  [note 151](151-window.one-for-every-repository.md#joins).)*

### Non-goals

- Branch switching while browsing, pull requests, issues — "that's going too far". *(Sean)* Browsing shows the
  repo's default branch only. *(Since then: a repo has a tab with its PRs and commits, note
  [520](520-repo-tab.panel.md), and a checkout's branch is switched from its row, 2026-12-02, below)*
- Editing or committing through GitHub's API. Editing happens after checkout, on disk. *(Sean)*
- Replacing VS Code's file explorer or its git support; after checkout, those take over. *(builder's call)* *(Since
  2026-12-24 a ↓ on a copy's row brings its branch up to date: "The arrow that pulls", below)*

### Anti-goals

- Gannet stores or prints a token. Tokens are read when needed (from `gh`, or from VS Code's session) and kept in
  memory only. *(builder's call, in line with how Sean's other extensions treat tokens)*
- Gannet changes `gh`'s setup or the machine-wide git configuration. The one exception is each checked-out
  repo's own `.git/config`, set up to push as its account (see Checkout). *(Sean chose the exception)*

## How it is made

Same setup as Perch, all builder's calls Sean has not objected to:

- Plain JavaScript, no bundler; tests that are plain Node scripts, with stubs of `vscode`; a Makefile with
  `test-offline` (no network) and `test` (live, against GitHub with a real account).
- Repo `/git/gannet`, `github.com/seanahn/gannet`; publisher `seanahn`, extension id `seanahn.gannet` *(until 1.1.0:
  now in Agentic Works' repo and extension, its settings `repos.…`, its command and view ids still `gannet.…`)*; MIT.
- `extensionKind: ["workspace"]`: under Remote-SSH (devbox) it runs on the remote machine, so checkouts land
  there and the `gh` logins used are the remote machine's.
- GitHub's REST API over `fetch`, no Octokit.

## What the user sees

*(Much of this section was replaced: owners stand in place of accounts, and a repo can be checked out more than once,
since [0.3.0](#owners-and-workspace-directories-030); the view is a webview with its own icons since
[0.4.0](#one-sidebar-drawn-as-a-webview-040). As it looks now: [README.md](../../parts/repos/README.md#what-you-see).)*

Its own icon in the activity bar holding one tree view: since 0.5.4 the GitHub cat the rows use (codicon github-alt
without its circle), titled **GitHub** (*Sean: "i can't use the cat icon for the gannet icon in the activity bar?"*;
**Repos** since 1.1.2); until then a diving gannet titled **Gannet**.

```
GANNET                                   [+ account] [⟳]
▾ seanahn                               (gh)
  ▾ Recent
    ▸ seanahn/perch            ● local
    ▸ seanahn/rookery
    ▸ contoso/devbox-hub
  ▸ All repos  (143)
▾ contoso-sean                          (VS Code)
  ▸ Recent
  ▸ All repos
```

### Accounts

- Each account is a top-level node, labelled with its login and where it came from: `gh` or `VS Code`.
- **From gh:** every github.com account `gh auth status` lists. The token for an account is read with
  `gh auth token --user <login>` each time it is needed after a restart, then kept in memory. *(Since 2026-12-29 it is
  read again when GitHub refuses it: [A token that runs out](#a-token-that-runs-out-2026-12-29).)*
- **From VS Code:** `vscode.authentication` with the `github` provider and the `repo` scope; VS Code keeps the
  sign-in. The **+ account** button runs VS Code's GitHub sign-in, letting the user pick another account.
  *(Since 2026-12-29 **＋ Add Account…**, on the GITHUB line, stands in its place and signs the account in to gh, on
  the Connections page, so that the PRs tab has it too. VS Code signs one in only without a gh that can hold it. [Note
  110](110-connections.md#github-accounts) has the design.)*
- The same login from both sources shows once; gh's token is preferred. *(builder's call)*
- **Configure:** a setting `repos.hiddenAccounts` (logins not to show), with a **Hide account** action on an
  account node that adds to it. Hiding never touches gh, nor VS Code's sign-in. An extension cannot sign out of
  VS Code's built-in GitHub session, and doing so would sign the account out of every extension using it
  (Copilot too), so for a VS Code account Hide is the whole of "remove"; the node's tooltip says to use VS Code's
  Accounts menu to sign out. *(builder's call)* *(Since 2026-12-29 an account added to gh has **Remove** on the
  Connections page, which signs it out of gh on this computer: same section of note 110.)*
- github.com only for now; GitHub Enterprise hosts that gh knows about are left for later. *(builder's call)*

### Recent

- Up to 10 repos per account, most recent first. *(builder's call on the number; 2026-12-05: every pinned repo,
  GitHub's filling up to 10: "Pins per copy" below)*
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
  **Reveal in Explorer** and **Add to workspace** (if it was removed from it). *(builder's call)* *(The second is
  **Add to Window** now, and in the repo's tab too: [Add to Window](#add-to-window-2026-12-31).)*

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
sections above or below disagree, this section wins. *(Sean, on seeing 0.2.0 on devbox: "not quite what i was
thinking of")*

```
GANNET
▾ WORKSPACES                                    [+]
    /git
    ~/github
▾ REPOS                                         [+ account] [⟳]
  ▾ contoso                  via contoso-sean
      reliability-kit
      atlas                ~/ · /git            (green Octocat: checked out)
      ▸ All repos
  ▸ contoso-sean
  ▸ contoso-team        via contoso-sean
  ▾ seanahn
      perch                  /git
      ▸ All repos
```

### The tree is grouped by owner

- The top-level nodes are **owners**, meaning the GitHub users and organizations whose repos an account can reach,
  labelled with the owner alone: `contoso`, `contoso-sean`, `contoso-team`, `seanahn`. There are no account nodes. *(Sean:
  "contoso, contoso-sean, contoso-team and seanahn nodes")* An owner reached through an account with another login says
  so in its description: `via contoso-sean`. *(builder's call, in place of 0.3.0's first draft `contoso (contoso-sean)`)*
- An owner reachable through two accounts gets two nodes, one per account, told apart by their `via`.
  *(builder's call)*
- **Which start expanded:** an account's organizations start expanded; the account's own login and other users'
  owners start collapsed, unless the account has no organizations, when its own login starts expanded. So
  `contoso` and `seanahn` open, `contoso-sean` and `contoso-team` closed. *(Sean: "collapse all others except for
  contoso"; the rule is the builder's)* Owner nodes carry ids, so VS Code remembers what Sean opens or closes
  after that.
- The owners shown for an account:
  - the account's own login;
  - its organizations (`GET /user/orgs`);
  - owners of repos it recently pushed to;
  - once its full repo list has been fetched, any other owner in that list (a repo you collaborate on).
  *(builder's call)*
- Order: by owner name, then by account (`contoso`, `contoso-sean`, `contoso-team`, `seanahn`), as Sean listed them.
  Owner names are compared ignoring case, as GitHub does. *(builder's call)*
- If `/user/orgs` fails for an account (a token without `read:org`, say), its owners still come from its repos;
  none of them starts expanded as an organization. *(builder's call)* *(Since 2026-12-23 only when GitHub refuses: after
  any other failure the organizations last read stand,
  [below](#organizations-github-cant-be-asked-for-stay-2026-12-23).)*
- Repo names drop the owner: `reliability-kit`, not `contoso/reliability-kit`. *(Sean)*
- **Each owner node lists its recent repos, then an All repos link** that expands to every repo of that owner the
  account can reach. *(Sean: "per owner")* Recent per owner works as before (repos used in Gannet first, then
  this machine's checkouts by local activity, then GitHub's recently pushed list), filtered to that owner, at most
  10. *(2026-12-05: the 10 only limits GitHub's: "Pins per copy" below)*
  *(2026-11-28: the row reads **...**, and its tooltip says All repos; this note still calls it All repos:
  [note 511](511-repos.changes.md#dots))*
- **This machine's checkouts rank ahead of GitHub's pushed order (0.5.6).** *(Sean: "i have been mostly working on
  acme-tools repo. why doesn't it show up as recent?" — in an organization, other people's pushes filled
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
    this over only undoing the "used in Gannet" mark.)* The next repo in line takes its place. *(2026-12-05: a
    checked-out repo's copies go out one by one: "Pins per copy" below)*
  - Drops anywhere else do nothing: not onto another owner, not from Recent onto the owner. Taken-out repos are
    kept per account in global state (`gannet.recentOut`, lowercased, at most 500); they are not listed under
    Hidden, since All repos still shows them. No context-menu entries *(until 2026-12-13: "Buttons a finger can
    reach", below)*. *(builder's calls)* All repos is the account's full list,
  fetched once and shared by all its owner nodes, filtered to the owner.
- **"..." holds only what Recent doesn't (2026-12-01; in 1.1.29).** *(Sean: "the number should show left over repos except the
  pinned(recent). for eample, agenticworks-cloud should say 0, then the ... node itself should disappear")* The row
  lists and counts the owner's repos that are not in Recent; a repo pinned leaves it, one taken out of Recent comes
  back. With none left the row is not drawn, so a Recent repo can no longer be dragged onto it then: the crossed-out
  pin still takes it out. *(builder's calls)* The count comes only from a current list: before the account's full
  list is read, or when the kept one is stale after ⟳, the row shows uncounted, and opening it reads the list and
  redraws, so a repo created since is found; the tooltip says "The rest of this owner's repos the account can
  reach: those not in Recent". *(2026-12-05: and the copies taken out of Recent: "Pins per copy" below)*
- **Pins per copy, and every pinned repo in Recent (2026-12-05).** *(Asked: "i want local copies shown up as
  pinned(recent) by default unless it's explicitely unipinned. and, among, ones not checked out, show recent ones
  from github until unpinned", "if the list is already more than or equals to 10, no recent ones from github", and,
  of a repo with two copies, "don't we need to have the unpin icon on those 2 copies instead of [the repo's] node?")*
  - **Recent** is the pinned repos, however many: those used in Gannet (opened, checked out, pinned by the button or
    a drag, a clone picked in New Folder's list), then those with a copy on this machine pinned, most recently worked
    on first; then GitHub's recently pushed while fewer than 10, so none when the pinned ones are 10 or more. A copy
    is pinned unless it was unpinned, and a new checkout is pinned. A repo checked out here with every copy unpinned
    comes from no source, used or pushed.
  - **The buttons.** A repo row with one copy or none has the pin (crossed out in Recent) on the row; one with two or
    more copies has it on each copy row, by where its repo row sits, and none on its own row. Dragging a repo row
    moves all the copies it shows; a copy row is not dragged. *(builder's call)* *(2026-12-22: a repo with one copy has
    its pin in its tab: "One button on a checked-out repo's row", below)*
  - **A repo shows where its copies are:** in Recent with its pinned copies, and in **...** with the others (asked:
    "it will show up in the hidden node, right?"), so one partly pinned is in both, and counted in **...**. A row
    showing one copy stands for it, as a repo with one copy does: its branch, its files, the commands for one copy,
    the branch drop-down and a file search in it all act on that copy. The **...** tooltip says "those not in
    Recent, and copies taken out of it".
  - **Kept** per account and repo in the machine's file (`gannet.copiesOut`, by path): the paths are this
    machine's, and global state is shared by the machines Remote-SSH reaches. A repo with no copy here still goes
    out as a whole (`gannet.recentOut`, as in 0.5.7), and comes back when used. One out as a whole that has copies
    here has all of them out, a new one too, as before; pinning one puts the repo back with that copy only, the
    others staying out. Unpinning the last copy does not take the repo out as a whole, so another machine's copies
    stay pinned. *(builder's calls)*
  - **Picking a clone** in New Folder's list makes it a copy of its repo when it isn't one yet (cloned in a terminal
    since the last scan), and pins that copy unless it is shown in Recent already. *(builder's call)*
  - Built on works4, merged locally into main in `fb877bb` (2026-12-05) and included in 1.1.38.
- **The full list is cached on disk, once read.** Fetching every page takes long for an account that reaches many
  repos, so after the first fetch each account's list is kept in a file in Gannet's global storage and used on
  every later start, in every window, with no fetch. Only ⟳ fetches it again (and replaces the file); the
  tooltip on All repos says when it was fetched. *(Sean: "cache the list once read")* With the list on disk, the
  owners found in it (such as `contoso-team`) show from the start. A repo created since shows in Recent once
  pushed to, and in All repos after ⟳. *(builder's call)*
- Account things live on the account's own node:
  - its source (`gh` or `VS Code`) in the tooltip;
  - **Hide account**;
  - a signed-out or rate-limit error in place of its children. A signed-out account lists no organizations, since
    they cannot be fetched *(since 1.1.33 only after ⟳, or with nothing kept from before: "Loading", below)*.
  *(builder's call)*

- ⟳ marks every account's list stale: the next time All repos is opened it is fetched again and the file
  replaced; until then the owners, and the repos Recent filters by, still come from the old file. *(builder's call;
  build ruling: so after ⟳, Recent can still show a repo GitHub no longer lists until All repos is opened)*
- Recent keeps up to 50 used repos per account, so each owner still has its own used repos to show; each owner
  shows at most 10. *(builder's call; 2026-12-05: all of its pinned ones, GitHub's filling up to 10)*
- Organizations show an organization icon, users a person icon. *(builder's call)*
- The repo view has no title, so no "Repos" heading shows above the owners. *(Sean: "we don't need 'repos' root
  node")* *(2026-11-28: a section header, **GitHub**, does: [note 511](511-repos.changes.md#sections))*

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
  directories that hold checkouts, e.g. `/git` and `~/github` locally, `~/` on devbox. *(Sean: "workspace can
  just be managing workspace directories … a little configuration panel on top")*
- A workspace node shows the directory (with `~` for home), with the full path as its tooltip. It does not expand
  *(until 2026-12-01: "A workspace's tree and Delete…", below)*.
  A directory that no longer exists shows **Missing**. *(builder's call)*
- **+** picks a directory and adds it; **Remove from List** forgets one and deletes nothing; **Reveal** shows it in
  the system's file manager *(until 2026-11-28: [note 511](511-repos.changes.md#reveal))*. *(builder's call)*
- `.code-workspace` files are no longer workspaces, and Gannet no longer edits them. That drops the `jsonc-parser`
  dependency. *(builder's reading of "managing workspace directories", stated to Sean and not corrected)*
- Nothing is added to the list automatically, except once, on upgrading: 0.2.0's list carries over (its folders
  as they are, each workspace file replaced by its repo folder: the one set for it, else the folder most of its
  repos share, else the file's own folder), and so does the `gannet.checkoutFolder` folder
  (`~/github` by default) if it exists, so earlier users keep checking out there without being asked. The setting
  is then retired. *(builder's call)* *(Since 1.1.1 an empty list also starts, once, with the folders that hold git
  repos, else home: note [101](101-agentic-works.md), "Default directories for Repos")*
- A checkout belongs to the deepest listed workspace that contains it (with `~/` and `~/github` both listed,
  `~/github/perch` shows as `~/github`). *(builder's call)*
- The list stays per machine, in `machine.json`, as in 0.2.0.
- Every listed workspace is scanned on start for clones, by their `origin`, which may have a
  [name of the user's own for GitHub](#a-name-of-your-own-for-github-2026-12-31). A
  workspace can hold several clones of one repo. Partial clones of dead windows are removed there too.

### Checking out

- **Check out** *(Sean)*:
  - **No workspace yet:** it asks for a directory, suggesting `~/github`, and saves it as a workspace. *(builder's
    guess, not corrected)* The question is a quick pick, "Where should Repos check out repos?", with `~/github`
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
- After cloning, a window on a workspace gets the folder, unless it sits inside one of its folders already
  ([note 151](151-window.one-for-every-repository.md#joins)). Any other window is left as it is:
  [Add to Window](#add-to-window-2026-12-31). No window is ever opened. *(Until 2026-12-31 the folder was added to the
  open window, whichever that was.)*
- A checkout cut off by an extension restart is resumed by the next start of the same window's extension host,
  as in 0.2.0. The pending record names the target folder once it is chosen; if that folder already holds the
  clone when the job resumes (the restart came after the rename), the job only finishes setting it up, and never
  clones a copy. *(builder's call, from the builder check)*
- Unchanged from 0.1.0: the token is fetched before git runs (stop with the signed-out error if there is none),
  one clone at a time, and progress with **Cancel**.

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
  |                |-- push as the account; remember this checkout; clear pending                |
  |                | [restart after the rename]  resume finds the clone at target: set up, no new clone |
  |<-- green Octocat, "~/ · /git" ---------|                    |                        |
  |                |       [a window on a workspace]  the folder joins it (note 151) ------>|
  |-- [a window on a folder]  Add to Window, if you want it in the Explorer --------------->|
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
**Add folder…**. *(Sean: "no indication of the trees are being loaded up")* *(2026-12-02, in 1.1.33: only a first start
and ⟳ wait for GitHub. The accounts, and each one's organizations and recently pushed repos, are kept on disk
(`accounts.json`, `owners-<login>.json`), so a later start draws the owners at once from the last fetch, fetches them
again behind, and draws them again only if something changed; an account that fetch fails for keeps its rows, and since
2026-12-23 [its organizations](#organizations-github-cant-be-asked-for-stay-2026-12-23) when only they can't be read)*

An early look (as it is now: [README.md](../../parts/repos/README.md#what-you-see)):

```
GITHUB                               [+ account] [⟳]
  /git                                  [📂] [✕]     (buttons show on hover)
  ~/github                              [📂] [✕]
  ~/old                     Missing           [✕]
  + Add Workspace…
 ───────────────────────────────────────────────
 ▸ (org) bpmn2               via seanahn
 ▾ (org) contoso             via contoso-sean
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
  header into the **REPOS** title (**GANNET** until 0.5.3, **GITHUB** until 1.1.2), so there is no header row;
  **+ account** and **⟳** sit in that title *(Sean)*, and since 1.1.38, while the Agents part is on, a shield that
  opens the central Permissions tab (note [710](710-permissions.per-folder.md#copytab)). *(Since 2026-12-29 **+
  account** is gone from it: **＋ Add Account…** is at the right end of the GITHUB line, always shown. Sean: "can we have
  a link from the repos sidebar, maybe on the GITHUB line".)*
- **On top, the workspace directories** as a small configuration panel, not a tree: one row per directory (`~` for
  home, full path as tooltip), with **Reveal** and **✕ Remove from list** buttons
  that show on hover, **Missing** on a directory that is gone (Reveal is not offered there), and an **Add folder…**
  row at the end. *(0.5.5: **New Folder…** is always shown, the hover buttons keep their place so it never
  moves, and the last row reads **Add Workspace…**; Sean: "being able to add a new folder to a workspace is not
  obvious" and "the add a new folder that's shown is to add another workspace, right?")* A thin line separates it from the owners. *(Sean: "a little configuration panel on top")* The
  rules are 0.3.0's: a git repo is refused, removing deletes nothing, the list is per machine. *(builder's calls on
  the layout)*
  *(2026-11-28: the rows have no Reveal button; the button always shown reads **Create New Local Repo Folder…**;
  and two section headers, **Workspaces** and **GitHub**, stand in place of the thin line: [note
  511](511-repos.changes.md))* *(2026-12-02: Remove from List leads its line with the crossed-out pin, as Remove from
  Recent has, not ✕; Add Workspace…'s plus sits under the lines' arrows; see "A workspace's tree and Delete…")*
  *(2026-12-13: a gear, **Settings**, at the line's end: [Its Delete in its tab](#ws-delete-tab))*
- **Reveal** shows the directory in VS Code's Explorer when it is one of the window's folders or inside one (devbox's
  `~`); otherwise in the system's file manager. A remote window (Remote-SSH) has no file manager to open, so there a
  directory outside the window's folders has no Reveal button, and the panel redraws its buttons when the window's
  folders change. *(Sean: "reveal in file manager does not do anything" on devbox; he chose "Explorer, else hide")*
  *(2026-11-28: the button is gone from the workspace rows, so nothing in the panel asks for this:
  [note 511](511-repos.changes.md#reveal))*
- **Below, the owners are the top-level rows,** with everything under them as 0.3.0's tree: an owner's
  recent repos, then All repos; under a repo its checkouts, folders and files; the same labels, descriptions, tooltips and expanded-at-start rules. *(Sean)*
- **Sticky scroll** *(2026-11-28)*: while the tree is scrolled, the parents of the row at the top stay pinned over
  it, as in VS Code's Explorer: [note 511](511-repos.changes.md#sticky-scroll).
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
- **Arrow, icon and name close together** *(2026-12-06)*: a row's icon sits right against its arrow's 16 px column,
  and its name 4 px after the icon. Where that column holds the row's only icon (a file) or there is none (a folder in
  a workspace), the name is 4 px after the column, so the two names still line up. A workspace's line drops the same
  4 px after Remove's slot, so its arrow stays under a GitHub row's icon and Add Workspace…'s plus under the arrows;
  what lines up with its folder or its name (the hints and the folders and owners to pick under the name box, the
  Delete… box) moves with it, as do the boxes under a row of either tree. Tighter than VS Code's own trees. *(Sean:
  "there's bigger spaces between the collapse/expand icons and the node icon and the node name, compact them";
  builder's call on the sizes, the 4 px a file already had: before, 4 px after the arrow's column and 6 px after an
  icon)*
- **Buttons a finger can reach** *(2026-12-13)*: on a screen that can't hover (a tablet's: CSS `@media (hover:
  none)`), whatever a hover shows is always there: a workspace line's **Remove from List**, and each
  row's buttons (its pin, its tab, Check Out, Hide Owner, its bin). The selected row shows its buttons too, with a
  mouse as well, as VS Code's own trees do; a pinned row (sticky scroll) still has none, and its letter or dot stays at
  its end. The right-click menu has what it lacked: **Remove from List** on a workspace's line, missing or not, and
  **Add to Recent** or **Remove from Recent** on a row with a pin. The row's context says which (`gannetPin`), so the
  menu offers the one its button shows. A long press opens that menu only where the touch browser makes it a
  right-click, which is untried on a device; a repo row can be dragged, and a long press on it may start a drag.
  *(Sean, in VS Code for the web on his tablet: "the unpin icon on the workspaces repo in the repos sidebar cannot
  work on a tablet as they show up only when the mouse is hovered over", then "yes" to always showing them on a touch
  screen and on the selected row, with the long-press menu; builder's calls: the media query, not a script that looks
  for touch; the menu entries after the check-out ones)* A laptop with a touch screen and a trackpad can hover, so
  there a finger still reaches a row's buttons by selecting it (a tap), and a workspace line's Remove from List by the
  menu. The page test checks each top-level rule here that shows something only on hover has its twin in the `(hover:
  none)` block, and Agentic Works' `test/touchButtons.test.js` does the same for every part's pages (note
  [101](101-agentic-works.md), *Buttons a finger can reach*); neither sees a button a script
  shows on hover. Built on `touch-buttons`, from local main at `df640d08`; merged locally into main in `61d32b07`
  (2026-12-13) and included in 1.1.42.
- **A repo's tooltip does not repeat its name** (the row shows it). A repo only on GitHub says **Only on GitHub**; a
  checked-out one has a line per checkout: its path, its branch (`detached at <sha>` when no branch is checked
  out), and `pushes as <login>` when it pushes as an account, e.g. `/home/jovyan/atlas · main · pushes as
  contoso-sean`. A checkout row's tooltip is its one line. The branch is read from the checkout's `.git` each time the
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
  *(2026-12-22: the row has it only on a repo not checked out; **Check Out Another Copy** is in the repo's tab: "One
  button on a checked-out repo's row", below)*
- **PRs** (a small window, 2026-11-28) shows on hover on every repo row, with the PRs part on or off; the rows sticky
  scroll holds at the top have no buttons. It opens the repo's tab in the main window: a row of links, **PRs** and
  **Commits**, with the tab's branch on a line under it (at its right until 2026-12-15; kept per repo in
  `~/.config/agentic-works/repo-branches.json`); the open PRs into
  that branch or its commits, and a page for reading a PR or a commit. The PRs part's switch sets the button's title
  and where the tab opens: **PRs and Commits**, the tab opening on its PRs, while the part is on; **Commits**, the
  tab opening on Commits, while it is off. *(On a repo with a copy here, while the Agents part is on, two more links:
  **Permissions**, 2026-12-06, which the title names too, "PRs, Commits and Permissions" (note
  [710](710-permissions.per-folder.md#repotab)), and **Search**, 2026-12-09 (note
  [241](241-search.across-repos.md)))* A PR's page or a commit's page is what a chat is told you are looking at.
  *(Sean: "on repo line, can we add one more icon"; the tab, its rules and its later stages are in note
  [520](520-repo-tab.panel.md); the branch and Commits, 2026-11-29, in note
  [521](521-repo-tab.branch-and-commits.md))*
- **Hide Owner** (a crossed-out pin button on hover, since *Sean, 2026-12-10: "use pin/unpin icons for everything"*,
  in 1.1.38: the pin says what a click does, as a repo's; until then an eye, *Sean: "can we have an eye icon
  instead?"*, closed, then open from *Sean, 2026-11-29: "the icon shows as a closed eye, use open eye"*: the eye said
  what the row is, as the PRs panel's do; or right-click; on an
  organization or another owner, the rows shown `via <account>`) leaves that owner
  out under every account, matched without case, and adds it to the `repos.hiddenOwners` setting; the
  **Hidden** row brings it back: a last top-level row, shown only when something is hidden, listing the hidden
  owners and then the hidden accounts as the settings name them, each with a pin button (a closed eye until then; and
  right-click Show Owner / Show Account) that takes it out of the setting. *(Sean: "once i hide, there's no way to
  show it?"; builder's call: accounts in the same row, since Hide Account had the same gap)* An account's own login is
  not an owner to hide: **Hide Account** does that. *(Sean: "add
  a way to hide for example bpmn2"; builder's calls on the setting and its scope)*
- **Right-click** shows VS Code's own context menu with the same entries, on the same kinds of row, as 0.3.0's
  tree: Check out, Check out to…, Reveal, Add to window, Push as, Open on GitHub, Hide account. VS Code's default
  Cut/Copy/Paste entries are left out. *(builder's call: native menus, so commands and their conditions are
  unchanged)* *(2026-12-13: and Remove from List on a workspace's line, Add to Recent or Remove from Recent on a row
  with a pin: "Buttons a finger can reach", above)* *(2027-01-01: Remove from Window in place of Add to Window on a copy
  that is one of the window's folders: [note 151](151-window.one-for-every-repository.md#out))*
- **Keyboard:** the list takes focus; Up/Down move, Right expands or goes to the first child, Left collapses or goes
  to the parent, Enter or Space does what a click does. The context-menu key is not supported (a webview cannot
  open VS Code's menu itself). *(builder's call)*
- **Refreshing** (⟳, a checkout, a workspace or account change) redraws from the top and keeps what was expanded;
  only ⟳ reads repo lists from GitHub again. *(as 0.3.0)*
- No search box, no drag and drop, no multi-select. *(non-goals: the tree had none)* *(All three since: dragging in
  0.5.0 and 0.5.7, "File search" in 1.1.35, several rows selected in 1.1.38, each in its place in this note)*
- A click or expand that names a row the extension no longer knows (it arrived just after a refresh) is ignored
  quietly; the page asks for each row's children at most once per redraw. Rows are 22 px high and indent 8 px a
  level, as VS Code's lists. The view's name is empty, so its title is just the container's, **REPOS** since 1.1.2,
  **GITHUB** from 0.5.3 (*Sean: "the title of gannet explorer, do not say gannet, say github"*; before that it was
  **GANNET**). *(builder's calls)*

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
 ▾ (org) contoso             via contoso-sean
   ▾ (dim cat) newthing      not on GitHub yet · ~/github
       (file) notes.md
   ▸ (cat) atlas
   ▸ (two cats) All repos    312
```

### What it is

- **New Folder…** is a new hover button on each workspace directory in the panel (not on a Missing one), always shown
  since 0.5.5, and titled **Create New Local Repo Folder…** since 2026-11-28 ([note
  511](511-repos.changes.md#new-folder)). It opens a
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
      clone of a repo no signed-in account lists says so and pins nothing. *(builder's calls; 2026-12-05: the
      clone becomes a copy of its repo, and that copy is pinned: "Pins per copy")*
    - **Picking a recorded folder** does nothing more: its row is first under its owner already. Typed exactly, the
      message says `<name> is under <owner> already`. *(builder's call)*
    - **Picking a plain folder** takes its name and goes on to the owner list, as adopting it by name does.
    - The extension lists only a directory in the workspace list, and pins only one folder name in one; it reads
      each folder's `.git/config` and runs nothing in it, as the scan for clones does. *(builder's calls)*
  - The owner is picked from the owner rows the sidebar shows now, labelled as they are (`contoso  via contoso-sean`);
    hidden accounts and owners are not offered. Escape at either question creates nothing. *(builder's call)*
  - The folder joins a window on a workspace, as a checkout does, and any other window is left as it is ([note
    151](151-window.one-for-every-repository.md#joins)). No new one opens.
- **Gannet touches nothing in the folder:** no `git init`, no remote, no GitHub repo. It keeps its own record,
  per machine like the workspace list: the folder's path, and the owner row it was put under (the owner and the
  account it is reached through, as `contoso via contoso-sean` is one row and `contoso via seanahn` another). *(Sean
  chose this: "since we do not even know if the local repo will ever be pushed to remote")*
- **The row:** first under its owner, before the recent repos. Label: the folder name. Description: `not on
  GitHub yet · <workspace>`. Tooltip: the folder's path, and its branch if it is a git repo. Icon: the cat, dimmed
  (the description colour). It expands to the folder's files on disk, as a checkout does. The record keeps its
  own path: removing the workspace from the list does not drop it, and the description then shows the folder's
  parent (`~/old`). *(builder's calls,
  Sean agreed to the shape)*
- **Right-click** on it: Reveal, Add to Window, **Move to Owner…**, **Forget**. *(Sean)*

### Moving it to another org

- **Drag and drop:** a "not on GitHub yet" row can be dragged onto any owner row; owner rows highlight while it is
  over them, and dropping there moves it. Nothing else in the sidebar is draggable or a drop target *(until 0.5.7: a
  repo moves between Recent and All repos, above)*. *(Sean: "maybe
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
  without reloading the window. Until 0.5.0 they were scanned only on start. *(builder's call; Sean did not object)*

### Not in this version

- Creating the GitHub repo, `git init`, setting a remote, or pushing. *(Sean: only admins can create work repos)*
- New Folder… from an owner's right-click (asking for the workspace instead). Moving a folder on disk. Showing
  unplaced folders anywhere but the list under the name box and, as any folder, their workspace's tree (both
  2026-12-01).
- Other windows on the same machine read the same record but are not told of a change; they show it at their
  next redraw. *(builder's call)*

```
 Page (webview)            Extension                         Disk / settings
   |-- ws newFolder(path) ->|                                   |
   |                        |-- name box in place (checked as typed) |  Escape: nothing
   |                        |   exists? adopt; file/GitHub clone/recorded: refused
   |                        |-- owner list in place (the owner rows) |  Escape: nothing
   |                        |-- mkdir <ws>/<name> (unless adopted) ->|
   |                        |-- record {path, owner, account} ->|
   |<- reset; rows ---------|  (owner shows the new row first)  |
   |-- drag row onto owner row, or right-click Move to Owner… -> quick pick
   |   move(id, ownerRowId) |-- record.{owner, account} = target row ->|
   |   right-click Forget   |-- record removed (folder kept) -->|
   |<- reset; rows ---------|                                   |
   |-- expand owner (or drawn open) ->|-- origin of each recorded folder ->|
   |                        |   none: dim row; contoso/newthing not listed: dim row, "contoso/newthing, not on GitHub yet"
   |                        |   listed: drop record, remember as a checkout of contoso/newthing
   |<- reset; rows: green contoso/newthing under contoso, everywhere contoso shows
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
  drawn after a switch. Nothing watches it. *(builder's call: synchronous over a later label)* *(2026-12-24: a switch
  made in a terminal shows within a minute too: "The arrow that pulls", below)*
- **A long name or branch.** The branch takes at most half the row. The row's buttons keep their width and always
  fit: when the name, the branch and the buttons are more than the row holds, the branch gives way first, then the
  name, each cut with an ellipsis (Sean, 2026-12-06, of a repo whose hover buttons were missing: "the branch it's on
  is very long"). So on hover a long branch may shrink to nothing; it is back when the pointer leaves. A workspace's
  line, whose buttons always show, is the same: a long name is cut and its buttons stay. *(CSS: the buttons
  `flex: none`; the branch's shrink factor a thousand times the name's)* *(2026-12-13: on a touch screen, and on the
  selected row, the buttons are always there, so there a long branch stays cut: "Buttons a finger can reach", above)*
  *(2026-12-22: on a repo's row a long name gives way before the branch, which never loses its ▾: "One button on a
  checked-out repo's row", below)*
- **The drop-down.** Clicking the label opens a box under the row, as the Delete… box does: a filter, focused; then
  **Local**, the current branch first with ✓, the rest the one committed to last first (`for-each-ref
  --sort=-committerdate`), narrowed as you type. With text, **On GitHub**: up to 20 of the checkout's own
  `refs/remotes/origin/*` whose name holds it (any case), not origin/HEAD and not one with a same-named local branch;
  no network. It ends with **Fetch, then search again** (`git fetch origin`, "Fetching…", its error shown, then the
  list again; since 2026-12-24 as the account the repo is listed under: "The arrow that pulls", below). Last, when the
  text names no branch here or on origin and `git check-ref-format --branch` takes it, **Create '<name>' from
  <branch>**. Up/Down move, Enter picks, Escape or a click elsewhere closes.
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
- **Delete…**: a bin on hover on each row of the tree, and on a row's right-click menu. The bin's tooltip on a folder
  is **Delete Recursively…**; on a file, **Delete…**. Until 2026-12-13 the workspace line had a bin too (not the home
  folder's, nor a missing one's), titled Delete Recursively…; a workspace's own Delete… is now in its tab ([Its
  Delete in its tab](#ws-delete-tab)). Remove stays **Remove from List**, which deletes nothing.
- It always asks, in a box that opens right under its row in the Repos view (a workspace's own, in its tab), not in
  VS Code's dialog; only one box is open at a time. At once it says what Delete does: "Goes to the Trash" (and, for
  a workspace, "and leaves the Workspaces list"); "Deleted for good" in a remote window, which has no trash; for a
  link, that only the link goes.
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
  "Moving to the Trash…" ("Deleting…" for good); the row goes when it is done, or the box says what went wrong, with
  **Close**. A refusal is said in the box too.
- After it: a workspace leaves the list, and its tab closes; New Folder records inside it are forgotten; checkouts
  gone from disk are dropped; window folders inside it are taken out of the window; the sidebar redraws.

### Rules

- Only inside a listed workspace directory, or one itself (the page's message is checked by the sidebar, the path
  again by the box); since 2026-12-05 also in a local copy or new folder Repos lists (the next section's Rules).
  Never the home folder or a folder holding it; never a folder holding this extension or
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
- *(Until 2026-12-13.)* A workspace line's bin sits left of New Folder and shows on hover only, so the line looks as
  it did.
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
  and shown) gets the box again. A Delete… that names no row has no line to open under: VS Code's error message
  (since 2026-12-13 a bare path too, which only a workspace's line sent).
- A repo whose `status` failed but whose unpushed commits are known is listed as at stake, not as unread.
- Deleting for good on a remote host no longer holds the extension: it is `fs.promises.rm`, as `rm -r` would.

<a id="ws-delete-tab"></a>

### Its Delete in its tab (2026-12-13)

Sean, 2026-12-13, at the sidebar's Workspaces: "i realize the folders for workspaces, ppl will rarely delete a folder
recursively right there. can we move the trash icon function into the permissions panel? then, the shield icons can
change to configuration or something, right?" Then "yes" to doing it on the workspace lines only, and "looks good" to a
mockup of the line and the tab. Built on `works3`, from local main at `df640d08`; merged locally into main in `6a0090c1`
(2026-12-13) and included in 1.1.42.

```
 WORKSPACES
  (unpin) ▾ (folder) /git                     [📁+] [⚙]
            ▸ (cat) agentic-works   …               [🗑]
```

- **The line** (`/git`, `~/code`, `~`) keeps Remove from List (on hover, at its start) and New Folder. Its bin goes,
  and its shield is a gear, **Settings**, which opens the workspace's tab (note 710's [Where they are
  set](710-permissions.per-folder.md#ui)) *(the gear and its name are my call)*. The gear stays with the
  Agents part off, when the tab holds only Delete, so home's line, whose tab has no Delete, has none then *(my
  call)*. A Missing workspace's line has only Remove from List.
- **The tab**, one per workspace and named for it, is headed with its name (`/git`), where it said `Permissions —
  /git`. Permissions and Codebase search come first, as before, while the Agents part is on, then **Delete**, last
  *(my call)*: "Moves /git and everything in it to the Trash, and takes it off the Workspaces list." ("Deletes /git
  and everything in it for good, …" in a remote window *(my call)*), and **Delete Recursively…**, which opens the box
  under it. It is the sidebar's box, with the same check and the same name to type, and the check starts on the
  click. Home's tab, and that of a folder holding home, has no Delete.
- **After it**, the workspace leaves the list and its tab closes *(my call)*.
- **What stays**: the bins in a workspace's tree, and the shields on the GitHub side's copy rows and in the title bar.

Calls made while building it *(builder's calls)*:

- Still one box at a time. The extension's box is drawn where it was opened: in the sidebar for a row, in the
  workspace's tab for a workspace (`w:<path>`); the place it leaves is told it closed. A row's Delete… with the tab's
  box open moves the box to the sidebar, and the tab's Delete Recursively… moves it back. The sidebar's New Folder
  and rename boxes and the tab's box, being in different places, leave each other open. *(Since 2026-12-31 Add to Window
  asks in this one box too, from a row's menu. What it asks in a repo's tab is that page's own, and closes no other
  box.)*
- Closing the tab closes its box and stops its check; a delete under way goes on, and a failure is shown when the
  tab is opened again.
- The tab is told whether its workspace can be deleted and whether a delete is for good; the extension checks again,
  by the box's own rules (above). The tab's Delete and Cancel carry the box's token, as the sidebar's do.
- The box's drawing moved into `media/deletebox.js` and `media/deletebox.css`, which the sidebar and the tab both
  load; the tab's page allows no inline style, so the box's place there comes from its CSS. The sidebar draws as
  before.
- `gannet.delete` with a bare path, which only a workspace's line sent, is VS Code's error message now.
- A workspace whose folder went while its tab was open is no longer listed, so its tab does nothing, Delete included.

## Several rows, Delete… on the GitHub side, and Rename… (0.5.x)

Designed and built 2026-12-05 on `works2` (Repos 0.5.7, no release); no PR: commits on `works2`; the last commit
with its plan is aa886b3. Merged locally into main in `6744854` (2026-12-05), with main's pins per copy: a copy
row's pin goes before its bin, in one group of buttons (`a11cec1`). Included in 1.1.38. Left open: a copy deleted
while unpinned keeps its mark in the machine's file, so a new copy at the same path starts out unpinned, unless Repos
checks it out, which pins it.

Sean, 2026-12-05: "when i want to delete something, i'm already looking at the github side. so, let's add the same
delete on that side if the repo has local copy and support rename as well". The case that brought it: "i wanted to
delete vsix files, many of them in bulk except for a couple of latest versions. so we need to support one file
selection, range selection and deletion through that, as well". These are the release packages in the root of Agentic
Works' own copy: 18 of them from 1.1.13 to 1.1.32, about 195 MB, git-ignored, with 1.1.33 and 1.1.35 to keep. He
agreed to the playback of selecting and Delete… ("looks good, what about renaming?") and then to Rename…'s ("looks
good"). He asked "but for deletion, do we use right click?" The answer: both the bin and the menu, as the Workspaces
trees already have.

```
 ▾ agentic-works  main ▾
     agentic-works-1.1.13.vsix     ← click                ┐
     agentic-works-1.1.14.vsix                            │ selected
     …                                                    │ (highlighted)
     agentic-works-1.1.32.vsix     ← Shift+click   [🗑]   ┘
       ┌────────────────────────────────────────────┐
       │ Delete 18 files?                           │
       │ They go to the Trash. 18 files · 195 MB    │
       │   agentic-works-1.1.13.vsix                │
       │   …                                        │
       │   agentic-works-1.1.22.vsix                │
       │   8 more                                   │
       │                           [Delete] [Cancel]│
       └────────────────────────────────────────────┘
     agentic-works-1.1.33.vsix
     [agentic-works-1.1.35.vsix        ]   ← F2: "agentic-works-1.1.35" selected
     Enter renames · Escape cancels
```

### What it is

**Local rows** are the rows that stand for a path on this machine:
- in a workspace's tree, its folders and files;
- on the GitHub side, the folders and files of a repo's local copy, under a repo with one copy or under each copy's
  row when it has several;
- on the GitHub side, the folders and files of a new folder (one not on GitHub yet);
- a copy's own row (a repo with several copies) and a new folder's own row.

Selecting several rows and Delete… are for these rows. Rename… is for all of them except a copy's own row and a new
folder's own row. None of these are local rows: a repo that is only on GitHub, its files, a repo's row, an owner, an
account.

A selection's **place** is the workspace, local copy or new folder its rows are in. A copy's or new folder's own row
is a place by itself.

**Selecting**

- A click selects one row and does what a click does today: a file opens, a folder opens or closes.
- Shift+click selects the local rows from the last one clicked to this one, in the order shown. Ctrl+click (Cmd on a
  Mac) adds or drops one local row and opens nothing. *(Ctrl+click: my guess, as in VS Code's Explorer, not
  corrected.)*
- Shift+↑/↓ extends the selection from the keyboard, and ↑/↓ alone moves to one row, as today. *(My guess, not
  corrected.)*
- With several rows selected, Escape goes back to the focused row alone. *(My call.)*
- The keys work on the GitHub side, where rows already take the keyboard: ↑/↓, Shift+↑/↓, F2, Delete and Escape. In
  the Workspaces trees, which don't take the keyboard today, rows are selected with the mouse, and the bin and the
  menu (Rename… included) work as on the GitHub side. *(My call, after the builder check: Sean deletes from the
  GitHub side, and keys there would need a new focus model.)*
- A selection stays inside one place. *(My call, made while writing: without it, a range over a repo with several
  copies could take in a second copy whole.)* Shift or Ctrl on a row in another place, or on a row that is not
  local, selects that row alone, as a plain click does.
- There is one selection at a time, in one section: the Workspaces trees or the GitHub side. *(My call.)* It is
  kept by row, as the focused row and the open folders are: through the tree being drawn or read again, and the
  view being hidden and shown. A row that goes leaves it.
- The page tells the extension which rows are selected, as it changes; the extension finds their place itself. The
  menu's Delete… and Rename… reach the extension with one row from VS Code, and the extension acts on the selection
  when that row is in it. *(My call.)*
- Selected rows have VS Code's list selection colours, and the focused row keeps its outline.

**Delete…**

- Every local row gets the Workspaces trees' Delete…: the bin on hover, and Delete… on the right-click menu. The
  bin's tooltip is as today: **Delete Recursively…** on a folder, **Delete…** on a file; the menu says Delete… for
  both.
- On a copy's own row, the bin and the menu say **Delete Local Copy…**. *(My call.)* A repo with one copy has
  **Delete Local Copy…** on its right-click menu and no bin. *(My guess, not corrected.)* Both delete the copy on this
  machine; nothing on GitHub is touched.
- Three ways delete the whole selection: the bin on a selected row, Delete… on a selected row's right-click menu, or
  the Delete key (Cmd+Backspace on a Mac). *(The key: my guess, not corrected.)* The bin or a right-click on a row
  outside the selection makes that row the selection first, as in VS Code's Explorer. *(My call.)*
- One box covers them all. It is the same box, opened under the row whose bin or menu was used; for the key, under
  the focused row.
  - It says how many and what: "Delete 18 files?", "Delete 2 folders and 16 files?".
  - It says where they go: "They go to the Trash.", or "Deleted for good" in a remote window.
  - It gives their size once counted: "18 files · 195 MB".
  - It names them, as VS Code's Explorer does: up to ten, then "8 more", which opens the rest, as the box's lists of
    repos do. *(My reading of Sean's "do what VS code's own one does", below. The mockup Sean first agreed to had no
    names.)*
  - As VS Code's Explorer does, it says when any of them has unsaved changes in an editor: "⚠ 2 of them have unsaved
    changes in an editor, which go too." Delete stays ready. *(The same reading.)*
  - A row inside a selected folder goes with its folder and is counted once.
  - What it deletes is fixed when it opens: the extension holds those paths. If the selection changes while the box
    is open, the box closes as Cancel does, so nothing goes that isn't highlighted. *(My call, after the builder
    check.)*
- The check runs over every repo in the selected folders, as it does for one folder.
  - The copy a row sits in is not asked about its own work: uncommitted or untracked files there count as nothing at
    stake, as in VS Code's Explorer, which doesn't look at git when it deletes. *(Sean, 2026-12-05, asked whether
    the copy's own uncommitted files should be guarded: "let's not make it too complicated. people will most likely
    delete files that are not git tracked. do what VS code's own one does".)*
  - Delete is ready at once for files alone, and for folders with no repos.
  - Something is at stake when a folder holds a repo with work on no remote, one git couldn't read, or one not
    checked. Then the count is typed first: "Type 18 to delete them". *(My guess, not corrected.)*
  - One row deletes as today, with today's wording; its name is typed when something is at stake.
- After Delete the box counts them as they go: "Moving 7 of 18 to the Trash…". Once it starts there is no cancel.
  *(My call.)*
- When it is done, the extension says which went. The page drops those rows, empties the selection, and moves the
  focus to the row after the last one, since only the page knows the order rows are shown in. *(My call.)*
- If some can't go, the box says how many went and, for each one that didn't, its name and why, with Close. It
  stays under the row the focus moved to, since its own row may have gone. Nothing that went is put back. *(My
  calls.)*
- Then, as today, once every path has gone and the box has said so:
  - checkouts gone from disk are dropped;
  - New Folder records inside are forgotten;
  - window folders inside are taken out of the window, last, since that can restart the extensions. *(My call: last,
    so a restart can't cut the deleting short.)*
- A repo whose last copy went shows as only on GitHub. It stays in Recent, as a repo just used, rather than moving
  away under the box. *(My call.)*

**Rename…** *(my calls; Sean agreed to them as first played back, and those marked "after the builder check" came
later)*

- It is on one local row, but not on a copy's own row or a new folder's own row.
- It is refused, with the reason on the line under the box, on a folder whose path others know. That is a folder
  that is, or holds, any of these: a local copy or a new folder Gannet lists (in a workspace's tree, a copy is a
  plain folder row), a listed workspace directory, or a folder open in the window. *(My call, after the builder
  check: the same reason as leaving out a copy's own row.)*
- F2 opens it, or **Rename…** on the right-click menu, just above Delete…. From the menu, the extension tells the
  page to open the box. It is off when more than one row is selected. There is no hover icon, so the bin stays the
  only one there.
- The name turns into a text box in the row. For a file, the part before the extension is selected
  (`agentic-works-1.1.35` of `agentic-works-1.1.35.vsix`); for a folder, the whole name. This is as in VS Code's
  Explorer.
- The line under it says "Enter renames · Escape cancels", or what is wrong: the name is empty, contains `/`, is `.`
  or `..`, or is already taken in that folder. The row's own name in another case is fine.
- Enter renames once the name is fine. Escape, or a click elsewhere, leaves the name as it was. That's how a profile
  is renamed in the Agents footer's list.
- The rename is VS Code's own file rename, so an editor open on the file, or on a file in the folder, follows it, as
  when renaming in the Explorer. Nothing runs git. A remote window renames the same way.
- After it, the extension draws the folder again and sends the row's new id; the row's id holds its name. The row
  moves to its place in the folder's order (folders first, then by name), still selected and focused. A folder's
  open state, and its open rows inside, move with it.
- While the box is open, the tree being drawn again keeps it, with the typed name and the cursor, as the page's
  other boxes are kept. *(My call.)*
- When the rename fails (the name taken meanwhile, no permission, the file gone), the line says why and the typed
  name stays. The extension checks the likely reasons first. VS Code's file rename says only whether it worked, so
  a failure with no reason known says "VS Code didn't rename it." *(My call.)*

**Not in this round**

- Renaming a local copy's own folder, a new folder's, or a workspace directory. The window's folders, the Agents tabs'
  past sessions and permissions, and some of Gannet's own records know these by their path, so they need more than a
  rename.
- Anything only on GitHub. Nothing on GitHub is ever deleted or renamed.
- Renaming several at once; undo (the Trash keeps what went); cut, copy and paste; moving by drag; Select All.
- A selection across both sections, or across places.
- The keys in the Workspaces trees (see Selecting).
- Add to Chat on the GitHub side's rows. With several rows selected, Add to Chat is off. *(My call.)* Adding them
  all is a follow-up.
- A workspace's own line stays as it is: its bin, no right-click menu, and no part in a selection. *(Its bin went
  into its tab on 2026-12-13: [Its Delete in its tab](#ws-delete-tab); the same day its right-click got Remove from
  List: "Buttons a finger can reach", above.)*

### Rules

- Delete… and Rename… act only inside a listed workspace directory, as today, or inside a local copy or new folder
  that Gannet lists, wherever it is. *(My call: a copy outside every workspace can be deleted, and renamed in, from
  the GitHub side.)*
- Everything else stands:
  - never the home folder or a folder holding it;
  - never a folder holding this extension or VS Code's server;
  - the sidebar checks the page's request, and the box checks it again (Delete), as does the rename itself (Rename).
- The page names rows, not paths, and the extension finds each row's path itself. The extension also checks that a
  selection is in one place.
- For several rows, the extension checks the box's Delete again: the box is open and ready, and the count is typed
  where asked. It checks each path again before that one goes.

### Build rulings

Made while planning the build, 2026-12-05 *(my calls)*:

- Selecting:
  - ↑/↓, ← and → move the selection with the focus, as in VS Code's Explorer. Shift+click and Ctrl+click open
    nothing.
  - Shift or Ctrl on a row in another place, or on a row that is not local, acts as a plain click: that row alone,
    and it opens. Shift+↑/↓ onto such a row selects it alone. Shift+↑/↓ extends from the last row clicked, or from
    the focused row when that one isn't shown.
  - Ctrl+click on the only selected row leaves none selected; the focus stays on it.
  - Closing a folder drops the selected rows inside it, and a folder drawn again without a row drops that row, so
    Delete never takes a row that isn't highlighted. The selection is kept in the page's saved state, with each
    row's parent, as the focus and the open rows are.
  - The Delete key, F2 and Escape act only on a selection on the GitHub side. With rows selected in a Workspaces
    tree, they do nothing in the GitHub tree. The Delete key acts only when every selected row is local; on any other
    selection it does nothing. F2 renames the focused row, when no more than one row is selected. Keys typed in a box
    in the tree (the branch drop-down, the Delete… box, the rename box) are that box's: Delete and Backspace there
    never delete rows, and the arrows never move the selection.
  - A right-click on a row outside the selection selects it (on the GitHub side, the focus goes to it too). The page
    draws the rows again on the next tick, so VS Code reads the row's menu first. A row selected among several says
    so in its menu context (`gannetMany`), which turns Rename… and Add to Chat off.
  - Selected rows have the list's inactive selection colours, and the active ones while the GitHub tree has the
    focus; the focused row's outline shows only then. The Workspaces trees never take the keyboard, so their
    selection is drawn in the inactive colours.
- One box at a time: the Delete… box, the rename box and New Folder's name box each close the others when they
  open. A row's Delete… box closes when the selection changes, unless it is deleting. A workspace's own box (in its
  tab since 2026-12-13) belongs to no selection, and a click elsewhere leaves it open, as before.
- The Delete… box:
  - A request naming a row the extension doesn't know (the tree is being drawn again) does nothing.
  - When it opens, every path is checked; the first that fails (gone meanwhile, or outside the rules) refuses the
    whole box, with its reason.
  - It names each row by its base name, in the order shown, with its full path as the tooltip; a repo at stake is
    named by its folder's name.
  - Several rows' facts: "2 folders and 16 files · 3 repos · 195 MB", the repos only when there are any. A link
    counts as a file. Their size is one count, with one row's limits (300,000 entries or 3 seconds, then "over").
  - The unsaved-changes line shows for one row too: "⚠ It has unsaved changes in an editor, which go too." for a
    file; "⚠ 2 files in it have unsaved changes in an editor, which go too." ("⚠ 1 file in it has…") for a folder.
    For several rows it counts the rows that are, or hold, a file with unsaved changes ("⚠ 1 of them has…").
  - "Moving 7 of 18 to the Trash…" counts the one being moved; for good, "Deleting 7 of 18…".
  - The report says "15 of 18 went to the Trash." (or "15 of 18 were deleted for good."). Then "Couldn't delete 3:"
    and each one's name and why, every one of them, with no "N more". A path that fails its check just before it
    goes is one of these, with the check's reason.
  - One row that fails its check just before it goes says "Can't delete: " and the reason; one the disk or the Trash
    refuses says "Could not delete <path>: <why>", as before.
  - When none went, the selection and the focus stay. A report with no row left to stand under (the view was
    reloaded) shows under the focused row.
- After deleting, only when something went, in this order (a step that fails is logged, and the rest still run):
  - the page is told which rows went, then the box says its last word;
  - a workspace itself leaves the Workspaces list;
  - New Folder records inside are forgotten;
  - a repo whose last copy went is touched in Recent, with the account that lists it, found as Pin finds it, even
    when it was in All repos before;
  - the copies Repos remembers are read again;
  - the tree is drawn again;
  - window folders are taken out, last.
- Rename…:
  - The name is used as typed: only an empty or blank one is refused. The line shows a refusal as soon as the box
    opens. While the name is a text box, the row's description and buttons are hidden.
  - The line under it says, as each name is checked: "Type a name.", "A name can't contain /." ("A name can't contain
    / or \\." on Windows, where `\` is refused too), `"." can't be a name.`, `".." can't be a name.`, "X is already
    taken in this folder.", and "Renaming…" while VS Code renames.
  - A refusal reads "Can't rename: it is a local copy Repos lists." ("it holds a local copy Repos lists."). Likewise
    "a new folder Repos lists", "a listed workspace", and "it is open in this window." ("it holds a folder open in
    this window."). Outside the rules it gives Delete's reasons.
  - When VS Code says no: "X is already taken in this folder.", "It is not there any more.", "No permission to rename
    it.", or else "VS Code didn't rename it."
  - The row's own name: Enter closes the box and renames nothing.
  - After a rename the extension sends the row's new id, then draws the whole tree again, as after a delete, so every
    row showing that folder follows.
- The menu: Rename… just above Delete…, in the same group; Delete Local Copy… in Delete…'s place.

Made while building, 2026-12-05 *(my calls)*:

- Escape when the focused row isn't selected (it was just Ctrl+clicked off) keeps the last selected row alone and
  moves the focus to it; "back to the focused row alone" can't hold when that row isn't selected.
- F2 with no row selected renames the focused row, as after a delete, when the selection is emptied and the focus
  has moved on. With one selected, it renames that row.
- A row named twice in a request counts once.
- Delete Local Copy… also shows on a copy Repos found by scanning, with no login remembered for it: it is still a
  local copy Repos lists.
- Deleting a workspace from its line leaves the GitHub tree's focus and selection as they were.
- Delete Local Copy… on a repo with one copy: the repo's row stays where it is (drawn again as only on GitHub), so
  the page is not told it went and the focus stays on it.
- Every listed workspace among several rows that went leaves the Workspaces list, not only a workspace deleted alone.
- Rows pinned at the top while scrolling are drawn selected as in the tree, and say so in their menu, but have no bin:
  a click on a pinned row scrolls to it.
- While "Renaming…", the name can't be edited, and another box (Delete…, New Folder's name) doesn't close the rename
  under way, so its answer is always shown. A rename of a row the extension no longer knows says "It is not there
  any more."; the row's own name closes the box.

### How it flows

Deleting a selection on the GitHub side, with the failure that matters most:

```
 User               Repos page             Sidebar (extension)        Delete box (extension)      disk / Trash
  |                     |                          |                           |                         |
  |-- click 1.1.13 ---->| selects it; opens it     |                           |                         |
  |-- Shift+click 1.1.32 ->| selects 18, one place |                           |                         |
  |                     |-- selection [18 ids] --->|  (kept for the menu)      |                         |
  |-- Delete key ------>|-- delete [18 row ids] -->|                           |                         |
  |  (or the bin; or Delete… on the menu, which VS Code sends with one row: the selection it is in)     |
  |                     |                          |-- one place? each row's path, by the rules          |
  |                     |                          | [across places, or a row outside the rules: refused, the box says why]
  |                     |                          |-- open(18 paths; rows in a selected folder folded in) ->|
  |                     |<-- box: "Delete 18 files?", ten names, "8 more", size as counted; unsaved editors
  |                     |                          |                           |-- size walk ----------->|
  |                     |                          |                           |-- git, 8 repos at a time (folders' repos)
  |<-- box under the focused row; files alone: Delete ready at once            |                         |
  |                     |  [at stake: "Type 18 to delete them"]                |                         |
  |-- Delete ---------->|-- delete (token, typed) ->|-- check again: open, ready, typed ->|               |
  |                     |<-- "Moving 7 of 18 to the Trash…" -------------------|-- each path again, then |
  |                     |                          |                           |   to the Trash -------->|
  |                     |                          |                           | [all went]              |
  |                     |<-- which went ------------------------------------------|                      |
  |                     | drops their rows, empties the selection, focus on the next row                 |
  |                     |                          |-- then: checkouts dropped, New Folder records forgotten,
  |                     |                          |   window folders taken out last; the tree drawn again
  |                     |                          |                           | [3 couldn't go]         |
  |                     |<-- box under the focused row: "15 went to the Trash"; each of the 3 with why; Close
```

Renaming one row:

```
 User            Repos page                    Sidebar (extension)            VS Code (file rename)
  |                  |                                 |                                |
  |-- F2 ----------->| the name becomes a text box,    |                                |
  |                  | "agentic-works-1.1.35" selected |                                |
  |-- Rename… (menu) ------------ VS Code, one row --->|-- open the box on that row     |
  |                  |<-- rename box (row id) ---------|                                |
  |-- types -------->|-- is the name fine? ----------->|-- the row's path, by the rules; not a folder others know
  |                  |<-- fine / what is wrong --------|  [refused: "Holds a local copy…"; the line says so]
  |                  | the line under says it          |                                |
  |-- Enter -------->|-- rename (row id, name) ------->|-- checked again; the likely failures first
  |                  |                                 |-- rename (old → new) --------->|
  |                  |                                 | [done]                         | open editors follow
  |                  |                                 |-- the folder drawn again       |
  |                  |<-- the row's new id: in its place, selected and focused, open state moved
  |                  |                                 | [taken meanwhile, refused, or VS Code says no]
  |                  |<-- the line says why ("VS Code didn't rename it." when no reason is known);
  |                  |    the typed name stays          |                                |
```

### How it is checked

- Page tests:
  - selecting with a click, Shift+click, Ctrl+click and Shift+↑/↓;
  - a selection kept to one place;
  - the bin, the menu and the key on a selection and outside it;
  - the box's wording for several rows, its names and "N more", and the count to type;
  - the rename box: its selected part, its messages, Enter, Escape and a click elsewhere.
- Extension tests:
  - rows outside the rules refused;
  - a copy outside every workspace allowed;
  - a selection across places refused;
  - several paths checked again before they go;
  - some failing while the rest go;
  - unsaved editors among them said, and a copy's own uncommitted files not asked about;
  - a rename through VS Code's file rename;
  - a rename's failures.
- The tests: `localRows`, `deleting`, `deleteBox`, `renaming`, `select`, `page`, `sidebar` and `host` (in
  `test/`, run by `make test-offline`).
- While building, headless page checks (Playwright, no window) clicked and typed through the selection, the box for
  several rows, pinned rows and the rename box; they were scratch and are not kept. Three things they alone pinned
  are for the checks in VS Code: a deleted workspace line leaving the GitHub tree's focus, a busy rename kept when
  another box opens, and pinned rows with no bin.
- In VS Code itself: the vsix case above; a rename of an open file, the editor following it; Delete Local Copy… on a
  copy's row; Cmd+click on a Mac; Rename… and Add to Chat off with several selected; and a rename that changes only
  the case (`a.txt` to `A.txt`) on a Mac or Windows, where the disk ignores case and VS Code might call the name
  taken.

## File search (0.5.x)

File contents searched from Repos, as VS Code's Search view searches them, with the results staying in Repos.

- **The box.** "Search files" at the top; `Aa`, `ab`, `.*` for match case, whole word, regular expression; the
  ellipsis shows include and exclude globs, comma-separated, `./` anchoring one at the scope's root.
- **The scope.** Every listed workspace, or the row clicked: a workspace row is that workspace, a GitHub repo row the
  checkouts it shows ("Pins per copy"), a checkout, new-folder or folder row that folder; × goes back to all
  workspaces. The page names only
  the row; the host finds its folders.
- **The results** take the tree's place, by checkout, then file; a line opens its file at the match, from the host's
  own last results (the page sends ids). Up to 2,000 matches; a new search, or a cleared box, cancels the one running.
- **How.** VS Code's bundled ripgrep, else `rg` on PATH: `--json --no-config --no-require-git --crlf`, fixed strings
  unless a regular expression or whole word, `.git` skipped, ignore files honored. A scope inside another is walked
  once, unless a hidden folder lies between them (rg would skip it): then it is walked on its own, and a line both
  walks reach shows once. (`src/fileSearch.js`)
- **Left out** (2026-12-05). Searching every workspace walked all of a home folder in the list, hidden entries
  included: lines of `~/.jira/credentials.json`, agent session transcripts and the like showed in Repos, and a search
  of `~` and `/git` for a word in no repo took 20 to 28 s. Leaving out only what is hidden at the top of the home
  folder still showed the home folders inside it: a sandbox's `.jira/credentials.json`, a copied `.ssh`, a browser
  profile. Now the same search takes 2 to 3 s and reaches none of them, and:
  - **Hidden files and folders are searched in git checkouts only**, where they are the repo's own (`.github`,
    `.vscode`, `.env.example`) and VS Code searches them; elsewhere rg skips them (no `--hidden`), unless one is picked
    as the scope (the workspace tree lists hidden folders). A checkout is a searched folder, or a folder above it,
    holding `.git` (a folder, or a worktree's file); or a folder holding one up to four folders below a searched folder
    in none, not inside a hidden folder or `node_modules`, nor through a symlink, nor inside another checkout: 124
    under `~` and `/git`, found in about 20 ms (five folders down: 55 ms, six: 100 ms, and no more found). The home
    folder and the folders above it never count: a home kept in git, for dotfiles, would make everything in it a
    checkout.
  - **How rg is told.** It runs from the drive's root with an ignore file (`--ignore-file`, in the temp folder, removed
    when rg ends) of `!/<checkout>/**/.*` lines, glob characters escaped, then `/<home>/.*`: rg matches an ignore
    file's lines from the folder it runs in, and a line that allows a hidden entry lifts the hidden rule for it. A
    checkout's own ignore files still win, as rg ranks a file it is given below them: a gitignored `.worktrees/` stays
    out. Without the file (no checkout, or it can't be written), no hidden file is searched. Checked against ripgrep
    15.0.0, VS Code's here and on a remote host; not on Windows, where only checkouts on the first searched folder's
    drive would be allowed.
  - What is hidden at the top of the home folder is also dropped from what rg finds, unless the scope is inside it.
  - VS Code's `files.exclude` and `search.exclude` (the latter over the former), the window's values, the globs set to
    `true`: one with a `when` clause can't be told here and is left out. A glob is anchored at the scope's root unless
    it starts with `**` or `/`, as VS Code does; a `**/name` one also goes to rg, which then skips those folders.

The search was merged locally into main in `c002be1` and included in Agentic Works 1.1.35, which still searches hidden
files everywhere. What is left out was merged locally into main in `0c9a606` (2026-12-05) and included in 1.1.36.

## Git colours on files and folders (0.5.x)

Built: branch `works3` from `main` at `2ab86762`, 2026-12-07; no PR: merged locally into main in `66bc90a` and
included in 1.1.38; the plan's last commit: a609946c. The README's paragraph on it:
[README.md](../../parts/repos/README.md).

A checkout's files and folders look as they do in VS Code's Explorer. A changed file has its name in the theme's git
colour and its letter at the row's end; an ignored one is grey; a folder with changes inside takes their colour and a
faint dot. *(Sean, 2026-12-06: "vscode's explorer shows files in grey when they are git ignored and changed filed show
up in green or something. can we do similar things?"; asked what should differ from the Explorer: "no"; the mockup
approved 2026-12-07)*

VS Code colours its own trees itself. This sidebar is a webview, so the page draws the colours, from a `git status`
the part runs. That covers every checkout the sidebar lists, whether or not the window has it open.

### What a row shows

As VS Code's Git extension draws them (read from VS Code 1.148's own code):

- **A file**: its name in a colour and, at the row's end, a letter in the same colour. Each colour is the theme's
  `gitDecoration.…`:

  | git says | letter | colour |
  |---|---|---|
  | changed in the working tree, or its type changed | M (T) | `modifiedResourceForeground` |
  | changed and staged, nothing since | M | `stageModifiedResourceForeground` |
  | added (staged), or added with `git add -N` | A | `addedResourceForeground` |
  | renamed or copied (staged) | R (C) | `renamedResourceForeground` |
  | untracked, or in an untracked folder | U | `untrackedResourceForeground` |
  | in conflict (both changed, added by us, deleted by them, …) | ! | `conflictingResourceForeground` |
  | ignored, or in an ignored folder | none | `ignoredResourceForeground` |

  A file git reports twice (staged, then changed again) shows its working tree's state; a conflict wins over both.
  A deleted file has no row. A path git doesn't list takes the state of the nearest folder above it, in its own
  checkout, that git lists as untracked or ignored, and none if there is no such folder. git lists an ignored file
  inside an untracked folder on its own, so it is grey there, as in the Explorer. A rename or a copy shows on its new
  name; a file renamed or added, then changed, shows M; a type change that is only staged shows nothing, as in the Git
  extension. *(builder's calls)*
- **A folder with changes inside** shows its name in their colour and, at its end, a faint dot: VS Code's
  `circle-filled` at 40% opacity, with the tooltip "Contains emphasized items". Changes means anything in the table
  but ignored, and not a deletion. Where there are several kinds, the colour goes in this order: a conflict, then a
  change, then a staged change, then added, renamed, untracked *(builder's call: the Explorer takes whichever it
  comes to first)*.
  - **An untracked folder** looks the same: the untracked colour and the dot, with U on each file inside. The
    Explorer's git lists the files one by one, so the folder only has the dot.
  - **An ignored folder** is grey, with no dot, and so is everything in it but a checkout of its own (below).
- **A submodule's folder** shows S in `submoduleResourceForeground`, whatever git says of the submodule; with changes
  inside it, the dot in that colour instead of the S. The Explorer does both.
- **A checkout's own line** is that folder: it shows the dot and colour when anything in it changed, open or closed,
  as an Explorer root folder does.
- **Only the name is coloured.** The icon, the description ("3 changed", "via `<account>`") and the branch label
  stay as they are.
- **A selected row** in the focused list takes the selection's colour for its name and its letter or dot too, as the
  Explorer's does; a selection in a list without the focus keeps the git colour, as VS Code's. *(builder's call)*
- **The letter's tooltip** names the state in the Git extension's words ("Modified", "Untracked", …).
  *(builder's call)*
- **On hover**, the row's buttons come in before the letter or dot, which stays at the end, as in the Source Control
  view. The letter keeps its width as the buttons do: when the row is short, the branch gives way first, then the
  name. *(builder's call, in the mockup)* A row being renamed shows neither colour nor letter. *(builder's call)*
  *(2026-12-22: on a row with a branch, the button takes the dot's or the S's place while the pointer is there: "One
  button on a checked-out repo's row", below)*

### Which rows

- **In a workspace's tree:** every folder and file inside a checkout, and the checkout's own line (`gannet  3
  changed`).
- **In the GitHub tree:**
  - a copy's line;
  - a repo's line when it stands for its only copy (its files are right under it);
  - a folder not on GitHub yet (the dim cat) that is a git repo;
  - the folders and files under any of these.
- **Not coloured:**
  - an owner's line, All repos and Hidden;
  - a repo's line with several copies (each copy's own line is coloured);
  - a repo only on GitHub, and its files, browsed from GitHub;
  - a workspace's own line, such as `/git`, which is a list entry, not a repo, even when repos in it have changes;
  - Add Workspace…;
  - the file search results.

  *(builder's calls, shown in the mockup)*
- **A folder in no checkout** has no colour, as the Explorer. A workspace directory that is itself a checkout has the
  rows in it coloured, not its own line. A checkout around a workspace directory isn't looked for, as VS Code by
  default doesn't open a repo in a parent folder (`git.openRepositoryInParentFolders`); nor is one around a copy's
  line in the GitHub tree, so a copy that is a submodule shows no S there. *(builder's calls)*
- **A checkout inside another** shows as any checkout: a worktree in a folder its repo ignores (as `.worktrees/`), a
  repo cloned inside a repo, a submodule. Its line and what is in it take their colours from its own `git status`,
  not the outer checkout's grey or untracked colour; a submodule keeps its S, as above. A folder holding `.git` (a
  folder, or a worktree's `.git` file) is a checkout of its own, as the Workspaces tree already marks it.
  - Its changes stop at its own line. The outer checkout's folders and line show only the outer's own changes, as
    the outer's "N changed" counts only them. The outer's git counts a changed submodule as one of its own changes,
    so that one does reach the outer's folders and line, in the colour the outer's git gives it.
  - Here the sidebar parts from the Explorer, which shows a worktree in `.worktrees/` grey unless a file from it is
    open (VS Code doesn't open worktrees as repos of their own by default). *(Sean, 2026-12-07, asked whether his
    worktrees there should show their own colours, their changes stopping at their own lines: "do as you suggest")*

### When the colours come and change

- **Rows first.** The rows are drawn at once, as now, in the colours the page already holds for their checkout.
  Colours travel apart from rows: each answer sends the page that checkout's colours, and the page colours every row
  of it wherever it shows, its own lines included. *(builder's call: drawing a list again to recolour one line
  would draw a whole owner's list again)* A checkout keeps the colours it has until a new answer comes, so nothing
  flickers. The page draws the colours at most once a frame, so many answers at once (a listing's, the sidebar shown
  again) draw the rows once. *(builder's call)*
- **A checkout with a row open** (its line, or a folder in it, in either tree) is watched while the sidebar shows.
  - The page tells the sidebar when a row opens or closes; before this it only asked for the rows it hadn't got.
  - A save, a file an agent writes, a `git add` or commit, or a branch switch in a terminal asks git again 2 s later,
    with whatever else came meanwhile. For a checkout whose git answers quickly, the colours are right within a few
    seconds, as in the Explorer.
  - The watch ends when no row of the checkout is open, or when the sidebar is hidden. The page tells the sidebar
    which rows are open only once every open row it shows has its rows again. So a redraw (⟳, a GitHub row read for
    the first time) keeps the watch: the sidebar keeps the open rows it had meanwhile. A row opened is watched once
    its rows are in; a row closed stops being watched at once, unless a listing is still coming. One slow listing
    anywhere (a GitHub owner after ⟳ on a slow network) holds back the page's report until it answers; nothing
    already watched stops meanwhile. *(builder's calls; the last is a limit)*
  - A workspace whose folder is itself a checkout is watched while its line is open, since its rows are the
    checkout's, though its line takes no colour. *(builder's call)*
  - A workspace whose folder is gone shows as missing when it is opened; once its folder is back, it opens as before.
    *(builder's call)*
- **While watched, an open folder whose files come or go is drawn again**, so a file an agent writes shows, with its
  U. The watch is there anyway, and before this the sidebar's rows didn't follow the disk. *(builder's call)*
- **What the watch sees** *(builder's calls)*:
  - the checkout's folder, through VS Code's own file watcher, which skips what `files.watcherExclude` skips
    (`node_modules`' insides, by default);
  - from git's own folder, only what changes git's answer: `index`, `HEAD`, the branch refs and `packed-refs`. A
    worktree's git folder is inside its main repo's `.git`. The rest (objects, logs, locks, the fsmonitor daemon's
    cookies) is left out, so a run never sets off its own watch;
  - a change to a file, or inside a folder, the last answer listed as ignored asks nothing, so a build, a log or `npm
    install` doesn't; a change to a `.gitignore` does;
  - a worktree whose `.git` file points to a git folder that isn't there has only its folder watched; one whose
    `commondir` names a folder that isn't there has its folder and its own git folder watched, as though that were
    its repo's own. *(builder's call)*
- **A checkout whose line alone shows** (closed) isn't watched, so a workspace of a hundred repos doesn't mean a
  hundred watchers. It is asked:
  - when its line is listed, unless it answered in the last 30 s, as the "N changed" count is today;
  - when the window comes back into focus, under the same 30 s rule. That means focus regained after it was lost, not
    VS Code noticing the user active again in a window that kept focus *(builder's call)*;
  - after the part's own git commands on it: branch switch, check out, rename, delete. Each checkout holding a path the
    command touched is asked (a rename: both names; a delete: what went; a check out: the new copy's folder; a switch:
    the copy), and one whose folder went is forgotten *(builder's call)*;
  - on ⟳.
- **A watched checkout is asked on those occasions too.** So if its watch never starts (no file watches left, a disk
  that sends no changes), its colours still come, as a closed line's do. Nothing says the watch failed.
  *(builder's call)*
- **Nothing is asked while the sidebar is hidden.** Showing it again counts as focus. Runs waiting for their turn,
  and a run due to follow one going, are dropped too. A checkout something came for while hidden is asked at its
  next listing, or at the next focus while its line shows, however recent its answer. One marked so (hidden, or ⟳)
  that is listed while its run is going gets one more run after it. *(builder's calls)* The watch stops while the
  sidebar is hidden, so a change made meanwhile goes unseen: showing it again, or opening it again after it was
  closed, asks at once the checkouts that were watched when it was hidden, however recent their answers. Turning
  `git.decorations.enabled` back on asks the open rows' checkouts the same way. *(builder's call)*
- **A workspace line's "N changed"** is drawn again 300 ms after its count moves, with any other that moved meanwhile.
  *(builder's call: the counts were drawn when a folder's last one came, and a slow repo, now paced, would hold them
  back for minutes)*

### What git is asked

- **One run per checkout, which also gives its "N changed" count:** `git --no-optional-locks -C <dir> status
  --porcelain=v2 -z --untracked-files=normal --ignored=traditional`. The count is the entries that aren't ignored,
  as it was the lines of `git status --porcelain` before, so the colours add no git runs to what the counts ask.
  *(builder's call)*
- **An untracked or ignored folder comes as one entry**, and what is under it takes its state. A `node_modules` of a
  hundred thousand files costs one line. Checked with git 2.43:
  - `? newdir/` for an untracked folder, with `! newdir/x.log` for an ignored file in it;
  - `! node_modules/`, and `! logs/` for a folder holding only ignored files;
  - `? inner/` for a repo cloned inside;
  - a rename with its old path, `MM` for staged and changed again, and a path with a space.
- **Asking writes nothing.** With no optional locks, asking never writes to the repo, and VS Code's own git asks the
  same way. It never holds a lock another git command needs, such as an agent's or one in a terminal.
- **One queue for the colours and the counts**, four at a time, as the counts have today.
- **Paced by how long git takes** *(builder's calls)*:
  - one run at a time per checkout; a change that comes during a run makes one more after it, a listing or the focus
    nothing more;
  - a checkout isn't asked again sooner than ten times as long as its last run took, from one run's start to the
    next's; asked sooner, it is asked once that time comes, not dropped. ⟳ asks at once. `/git/v8`'s status took
    23 s, refreshing a stale index that no optional locks keeps git from saving. A repo like that still gets its
    colours, and is asked about every four minutes;
  - a run that hasn't answered in 60 s is stopped as stuck. Its checkout keeps the colours it had, and is asked
    again on ⟳, or on an occasion 10 minutes on;
  - ⟳ ends every wait, and asks every checkout listed after it at once. That holds while a slow run is going: the
    next run starts when that one ends, not paced by it, and a run stopped as stuck at that moment doesn't make it
    wait 10 minutes *(builder's call)*;
  - a stuck run's 10 minutes count from when it was stopped *(builder's call)*.
- **A run that fails** shows no colours for that checkout: git won't start, the folder is no longer a repo, or git
  refuses a folder another user owns. The checkout is asked again on the same occasions, paced the same way. After a
  failed run nothing is known to be ignored, so any change in the checkout asks again *(builder's call)*. No
  message, as the Explorer: git failing, not starting or being stopped shows none. A fault in the part's own code
  (reading git's answer, drawing the rows again) is written to the Repos output channel, with its stack.
  *(builder's call)*
- **A late answer** for a checkout whose folder is gone (deleted or renamed while git ran) is dropped, whether git
  answered or failed: the checkout's colours are forgotten, on the page too, and only its pace is kept. An answer
  that comes while its rows are being drawn again (a redraw) is kept and sent with them. A checkout forgotten while
  its run is going (its folder gone) and asked again gets one run after that one; the answer of the run it was
  forgotten in isn't kept. *(builder's calls)*
- **With `git.decorations.enabled` off**, a repo's line asks git only about its own checkout, for its count; the
  checkout it sits in, asked only for colours, isn't asked. *(builder's call)*
- **Past 10,000 entries** the rest show no colour, as VS Code's `git.statusLimit`; the count counts them all.
  *(builder's call)*
- **Submodules** are read from the checkout's `.gitmodules`, as the Git extension reads them. *(builder's call)*

### Settings

VS Code's own switches, read as the Explorer reads them. A change shows at once. *(builder's call; Sean: as the
Explorer)*

- `git.decorations.enabled` off: no colours, letters or dots, and git is not asked for them. A workspace line's "N
  changed" is still asked when the line is listed, as before.
- `explorer.decorations.colors` off: no colours on the names; the letters and dots stay, in their colours, as in the
  Explorer.
- `explorer.decorations.badges` off: no letters or dots; the colours stay.

### How it flows

Opening a checkout's line, then a file changing in it:

```
 User         Repos page               Sidebar (extension)                           git              file watch
  |               |                            |                                     |                    |
  |               |<-- the checkout's line ----|-- status of the checkout ---------->|                    |
  |               |                            |<-- M README.md, ? docs/new/ ... ----|                    |
  |               |<-- its colours ------------|                                     |                    |
  |               | a dot on the checkout's line                                     |                    |
  |-- opens it -->|-- open: the checkout ----->|-- watch the checkout ----------------------------------->|
  |               |<-- its rows, from disk ----| (answered just now: not asked)      |                    |
  |               | drawn in the colours it holds: M on README.md, a dot on docs     |                    |
  | (an agent writes docs/notes/203.md)        |                                     |                    |
  |               |                            |<-- changed: docs/notes/203.md ---------------------------|
  |               |                            | (2 s, folding in what else comes)   |                    |
  |               |                            |-- status of the checkout ---------->|                    |
  |               |                            |<-- ... ? docs/notes/203.md ---------|                    |
  |               |<-- its colours ------------|                                     |                    |
  |               |<-- docs/notes' rows again -|                                     |                    |
  |               | 203.md shows, with U; a dot on notes and docs                    |                    |
  |-- closes it ->|-- closed: the checkout --->|-- no row of it open: stop ------------------------------>|
```

When git is slow, stuck or fails, the failures that matter most:

```
 Repos page               Sidebar (extension)                           git
  |                               |                                     |
  | rows, in the colours          |-- status of /git/v8 --------------->| (a stale index: 23 s)
  | last known                    |                                     |
  |                               |<-- the answer ----------------------|
  |<-- its colours ---------------| [not asked again for 10 x 23 s,     |
  |                               | about 4 minutes; ⟳ asks at once]    |
  |                               |-- status of another checkout ------>| (a disk that hangs)
  |                               | [no answer in 60 s] stopped; colours kept;
  |                               | asked again on ⟳, or after 10 minutes
  |                               |-- status of a third --------------->|
  |                               |<-- exit 128: not a repo ------------| (or "dubious ownership", or git won't start)
  |<-- the third's colours: none -|                                     |
  | (nothing else changes; no message)                                  |
```

### How it is checked

- **Parsing:** porcelain v2 `-z`:
  - an ordinary entry, a rename or copy (two paths), each conflict kind, untracked and ignored;
  - paths with a space, a newline or non-ASCII;
  - an untracked or ignored folder covering what is under it, and an ignored file inside an untracked folder.
- **Mapping:**
  - each git state's letter and colour, the working tree over the index, a conflict over both;
  - a folder's dot and its colour by the order above; an untracked folder's dot; none for ignored or deleted;
  - a submodule's S, and its dot when changed inside;
  - a checkout inside another: its own colours, not the outer one's grey, and not passed up;
  - the rows that are not coloured;
  - the count, from the same answer.
- **The page:**
  - a coloured name, the letter or dot at the end, after the buttons on hover;
  - a checkout's colours reaching its line wherever it shows;
  - each setting off;
  - opening and closing rows reported.
- **Pace and freshness, on a fake clock:**
  - a burst of watch events makes one run, 2 s after the first; one run at a time per checkout;
  - a slow checkout asked no sooner than ten times its last run; a stuck one stopped at 60 s, colours kept, asked
    again after 10 minutes or on ⟳;
  - changes in git's folder other than `index`, `HEAD` and the refs, and in ignored folders, ask nothing;
  - the watch ends with the checkout's last open row once the page's report is whole, a redraw keeps it, and it ends
    when the sidebar is hidden;
  - focus asks the closed lines older than 30 s;
  - an answer for a checkout whose folder is gone is dropped, one that comes during a redraw is kept; a failed run
    drops the colours.
- **Real git:** one test runs real git in a temp repo (`GIT_CONFIG_GLOBAL=/dev/null`, `GIT_CONFIG_NOSYSTEM=1`), so
  the flags and the output they give are pinned to the git that runs here.

### Not in this version

- Colours in the file search results.
- A workspace's own line coloured for the repos in it.
- Acting on a state from the sidebar (stage, discard, open the change): the Source Control view does that.

## Checkout

*(0.1.0's, with one default folder. Since 0.3.0 the listed workspaces stand in its place, also for the clones found and
the partial folders removed on start; the setting is retired, and a folder already there is never reused:
[Checking out](#checking-out).)*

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
    **Push as This Account** action on its node that writes the same settings. *(builder's call)*
  - Commit author (`user.name`, `user.email`) is not changed. *(builder's call)*
- If the account has no usable token, checkout stops before git runs, with the signed-out error.
- If the target folder already exists: the same repo (matching `origin`) is treated as already checked out and
  just remembered and added; anything else picks the `<owner>-<repo>` name, and if that is taken too, asks for a
  location.
- Progress shows in a notification with **Cancel**; cancelling stops git and removes the partial folder.
- One clone at a time; a second **Check out** waits in a queue. Git clones into `<target>.agentic-works-partial-<pid>`
  (the window's process; an older version's was `.gannet-partial-<pid>`) and is renamed when it succeeds. On start
  Gannet removes the partial folders in the checkout folder whose window is gone, never one another window is still
  filling. *(builder's call)*
- A checkout is kept in `machine.json` (with the process of the window doing it) until it is done, so one cut off by an
  extension restart is started again on the next start. *(builder's call, after review)*
- After a successful clone, the folder is appended to the current workspace with
  `vscode.workspace.updateWorkspaceFolders`; no new window. *(Sean)* Note: adding a second folder to a
  single-folder window turns it into an untitled multi-root workspace, and VS Code restarts extensions when
  that happens; Gannet must cope with being restarted right after a checkout. *(Until 2026-12-31: VS Code also opens
  that workspace at every start from then on, so the folder is added only when you ask for it:
  [Add to Window](#add-to-window-2026-12-31).)*
- Where each repo was checked out is remembered (`machine.json`, per machine; 0.1.0's entries in global state
  are carried over once, and those not on this machine's disk dropped). On start Gannet also recognises
  clones already sitting in the default folder by their `origin` URL, so repos cloned by hand show as local.
  A remembered folder that no longer exists **on disk** is forgotten (not one that is merely missing from the
  workspace, since right after a restart the workspace may not list it yet). If `updateWorkspaceFolders`
  refuses, the repo stays checked out and remembered, and a note offers **Add to workspace**. *(Until 2026-12-31, as
  above.)*

## Errors

- A gh account whose `gh auth token` fails, or any account whose token GitHub refuses (401): the account node
  shows **signed out**, with **Sign in** (VS Code accounts) or a note to run `gh auth login` (gh accounts). *(Since
  2026-12-29 a refused one is asked for once more first: [A token that runs out](#a-token-that-runs-out-2026-12-29).)*
- Rate limit (403/429 with the rate-limit headers): the node shows the error and when to try again. *(Since 2026-12-23
  the secondary limit too, for too much at once. It may be a 403 with calls left in the hour, told from a refusal by its
  words or its `Retry-After`; the time shown is that one, or none, not the hour's reset.)*
- An org that enforces SAML SSO and has not authorized the token: GitHub answers 403 with an `X-GitHub-SSO`
  header. The node says the org needs authorizing, with **Authorize** opening the URL from that header. In All
  repos, such orgs' repos are simply missing (GitHub leaves them out); a 403 with the SSO header on any call is
  reported this way, never as a rate limit. *(builder's call — the company's orgs may enforce SSO)*
- The `gannet:` provider asks Accounts for the token itself, so a read-only editor restored after a restart
  works; if the token is gone it shows the signed-out error in place of the file.
- A repo the account cannot see any more (404): removed from Recent.
- GitHub not reached (no network): "Could not reach GitHub: <why>", in a warning row in place of the children, or in
  place of the file being opened. Rows already drawn stay, and nothing tries again by itself; ⟳ does, and with no
  network it leaves each account only its own row, with that error under it. A start draws the owners as last kept
  ("Loading", above). While an account is in error, the GitHub section starts with **All connections…**, which opens
  the Connections page (since 1.1.23). The rest: [note 110](110-connections.md#repos).
- Clone failure: git's last error line in the notification; the partial folder is removed.

### Organizations GitHub can't be asked for stay (2026-12-23)

An account's recently pushed repos and its organizations are read together. Until then any failure of the second read, a
rate limit or an outage say, was taken for "in none", in the sidebar and on disk. So an organization with no repo pushed
lately went from the sidebar, and was missing at the next start too, until a later read worked.

- **Only a refusal means none:** a 403 that is neither a limit nor SSO. By
  [GitHub's documentation](https://docs.github.com/en/rest/orgs/orgs#list-organizations-for-the-authenticated-user)
  that is the answer to a token without `read:org`, such as those of VS Code's own sign-in, which Repos asks for `repo`
  alone. For these "none" is kept, as before, so that a start draws at once.
- **After any other failure the organizations known so far stand:** those this window has read, else those kept on disk.
  The repos read beside them are drawn all the same.
- **Nothing is saved then,** so a failure is never kept as an answer. With none kept yet, the next time the rows are
  drawn afresh they wait for GitHub, as at a first start.

*(The rules are my calls.)* **Known limits:**

- When a first start can't read the organizations, one with no repo pushed lately is missing, and nothing says so,
  until ⟳, a new window, or the next thing that draws the rows afresh, such as a checkout or a pin.
- An organization missing from an answer that did come still goes. By
  [GitHub's documentation](https://docs.github.com/en/rest/authentication/authenticating-to-the-rest-api) a list can
  leave out an organization that requires SSO the token isn't authorized for, and give its id only in a header
  (`X-GitHub-SSO: partial-results`). It doesn't say whether the list of organizations does so, and Repos reads that
  header on a refusal (403) only, not on a list that came.

Built on the branch `four-fixes`, from local main at `0d8532a0`, merged locally into main in `99206757` and included
in 1.1.56.

### A token that runs out (2026-12-29)

Since gh 2.108.0, of 2026-12-16, the token of a new sign-in runs out after a few hours, and gh gets another by itself
when it is next run. A copy of the token is good only until then
([GitHub's words on it](https://github.com/cli/cli/issues/15361)). Repos read an account's token once and kept it for as
long as the window was open. So after those hours GitHub refused it, and the account read "Signed out" here and on the
Connections page until ⟳, though gh had a good one by then. A check out or a pull was refused with the old one too. Macs
meet this first, as Homebrew has the newest gh. The PRs tab already asked gh again ([note 530](530-prs.design.md)).

Sean said "yes" to the first of these rules; the others are my calls:

- **A token GitHub refuses is asked for once more** (`get` in `src/github.js`). If another comes, the question is sent
  again with it, all else as it was. If none does, or GitHub refuses that one too, the account is signed out, as before.
  Nothing but a refusal (401) has a token asked for again.
- **Once for all who were refused** (`token` in `src/accounts.js`). Repos asks GitHub several things at a time, so a
  token that has run out is refused several times over. They all wait for one run of gh, and whoever is refused later is
  given what it brought.
- **git is given a token read right before:** for a check out, for a pull and its files, and for the branch list's
  fetch. Reading one takes some 50 ms, where a git that was refused would have to be run again from its start. A push
  from the terminal never had the trouble, as git asks gh for a token each time.

What gh 2.108.0 does, by its source; the first and the third were tried too, with the real one and a made-up GitHub:

- When the token has run out, or has less than ten minutes left, `gh auth token` gets a new one and gives that. The old
  one may end before its time then, so any gh that is run can be what ends the one Repos has.
- When GitHub can't be reached for a new one, it gives the old one.
- When GitHub won't renew it, it fails, then and from then on. The account reads "Signed out", as it should.

**Known limits:**

- Git LFS files that take longer to come than the token has left, ten minutes or more, may be refused partway. The pull
  or the check out has to be started again then *(inferred)*.
- An account that does read "Signed out" stays so until ⟳, a new window, or a sign-in on the Connections page, as
  before.

Built on works8, from local main at `67c10807`; merged locally into main in `ed522b0a` and included in 1.1.63.

## Build details

Rulings settled while planning the build, all builder's calls:

- VS Code ≥ 1.94, for `vscode.authentication.getAccounts`.
- Recent merges the repos used in Gannet (most recent first, only those GitHub still lists), then this machine's
  checkouts by local git activity (only those GitHub lists, matched ignoring case), then GitHub's `sort=pushed`
  list, without duplicates, at most 10. *(2026-12-05: only GitHub's stop at 10: "Pins per copy")*
- A folder of more than 1,000 entries (GitHub's contents API limit) ends with an item **More files — open on
  GitHub**. An empty repo expands to **Empty repository** and can still be checked out. Submodules and symlinks
  do not expand; a submodule opens its repo on GitHub.
- Clone sign-in is `http.https://github.com/.extraHeader=Authorization: Basic base64("x-access-token:<token>")`
  plus `credential.helper=` (so a refused token fails instead of quietly cloning as gh's active account), both in
  git's environment; git's error line is shown with the token masked. Needs git ≥ 2.31. Since 2026-12-24 a check out
  deletes Git LFS's logs from the new copy: where the user has it go on past a file it can't download, it logs git's
  environment there, the sign-in included. Where the user has it keep its files outside the copy (`lfs.storage`), its
  logs are there and stay. A clone gives up too once nothing has come from GitHub for five minutes.
- A gh account's push helper, in the repo's `.git/config`:
  `!f() { test "$1" = get || exit 0; echo username=<login>; echo password=$(gh auth token --hostname github.com --user <login>); }; f`.
- A VS Code account's push helper is `!"<shim>" <login>`. The shim, `agentic-works-credential` in the part's
  global storage folder (a path that survives updates; the old `gannet-credential` stays while a checkout may still
  run it), is rewritten on every start to run the current VS Code's own Node (`ELECTRON_RUN_AS_NODE=1 <execPath>`) on
  `bin/gannet-credential.js`. Every VS Code window serves its own
  socket, `token-<pid>.sock` (0600, in `<global storage>/sockets`, 0700; under the temp folder if the path would
  be too long); the helper tries each, moving past a window that does not hold the account, and removes dead
  ones. The line protocol is `<login>` in, `ok <token>` or `err <message>` out.
- When the window cannot serve tokens — the socket fails, or on **Windows**, where this is not supported — a
  VS Code account's checkout gets no push settings at all (a warning says so) and is remembered with no account,
  so it uses the usual git sign-in and offers **Push as** later. gh accounts work everywhere.
- Repos found on disk but not cloned by Gannet are remembered with no account, and offer **Push as This Account**.
  Checking out a repo already local, from any account, only adds it to the workspace and keeps its push account
  *(until 0.3.0, where it makes another copy: [Checking out](#checking-out))*.
- Hidden accounts are written to the user (global) settings.
- GitHub reports an empty repo's root as 404 "This repository is empty." (not 409), and lists a submodule inside
  a folder as a `file` with no `download_url`; both are recognised.
- **Push as** can be run again on a repo already set up: it clears the earlier helpers first. Repo names are
  matched without regard to case.
- A refused token is dropped from memory, and ⟳ drops every cached token, so `gh auth login` then ⟳ is enough. *(Since
  2026-12-29 the question is asked again by itself when gh has another:
  [A token that runs out](#a-token-that-runs-out-2026-12-29).)*
- Recent's pool is one page (100) of GitHub's recently pushed repos plus All repos once opened; a repo used in
  Gannet but in neither is not shown until All repos is opened. A repo GitHub answers 404 for shows **No longer
  on GitHub** and leaves Recent. Tree items carry no ids, since a repo shows under both Recent and All repos *(since
  0.4.0 every row has one, built from its parent's)*.
- **Sign in** on a signed-out VS Code account runs VS Code's account picker. **Reveal in Explorer** reveals the
  folder in VS Code's explorer when it is a workspace folder or inside one, and in the system's file manager
  otherwise; in a remote window, which has none, a message says to add it to the window.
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
  listed workspaces are not cleaned; logins are not validated before being written into git config.
  From the Workspaces review (0.2.0's; the gaps of workspace files went with them in 0.3.0): a workspace file starting
  with a byte-order mark cannot be read; after a fresh clone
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
  |                | [401]            |               |               |                 |
  |                |-- was refused -->|               |               |                 |
  |                |                  |-- read anew ->|               |                 |
  |                |                  |<-- token -----|               |                 |
  |                |<-- token --------|               |               |                 |
  |                |-- GET again, if it is another ------------------>|                 |
  |                | [401 again, or no other]  account shown signed out                 |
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

Checking out, with the failures that matter most, as 0.2.0 did it (as it is now: [Checking out](#checking-out)):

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
  |                |-- clone into <target>.agentic-works-partial-<pid> (auth in env) ->|     |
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
  |                |-- remove <target>.agentic-works-partial-<pid> ----->|                  |
  |<-- notification with git's error                |                 |                  |
  |                | [cut off by a restart]  next start: dead window's partial removed, checkout resumed
```

## Left to the builder

*(Settled since, in the sections above, the code and the [README](../../parts/repos/README.md); since 1.1.0 it ships
inside Agentic Works.)*

- Icons, wording of actions and notes, the activity-bar icon.
- Caching details and when caches expire, beyond "per session, ⟳ refreshes".
- How the tree is split into modules, and the tests' shape (offline stubs of `vscode`, `gh` and GitHub; one live
  test per flow above).
- README and Marketplace listing.

## The side bar's view at a start (2026-12-15)

`gannet.main` is registered through `toldSideBar` (`src/sideBarTell.js`, Agentic Works' own copied byte for byte), so
it tells Agentic Works when it shows or hides, and a start that opens the Explorer opens it again (note
101, *The side bar's view at a start*). On its own, without that service, the provider is registered as it is.

## One button on a checked-out repo's row (2026-12-22)

*(Sean, with a picture of the sidebar, about 190 px wide: "we need to do something on those 3 icons they hide the branch
selection combo. do we want to combine the 3 and handle that in the main window tab?", then "yes" to the proposal; what
was settled while building is marked my call.)* With the pointer on a repo's row, its pin, its tab's button and Check
Out took a third of the row, and the branch gave way to them first. Of ten made-up repos at that width, seven then lost
the whole branch, and none showed its ▾, which opens the list of branches.

```
 before      ▸ widgets-pl…  d            [unpin] [tab] [check out]
 since       ▸ widgets…  deve… ▾                             [tab]

 the repo's tab
  acme/widgets-platform          [unpin]  [check out]  ⟳  Open on GitHub ↗
  /git/widgets-platform · develop
```

- **The row.** A repo with a copy here has one button, the one that opens its tab. The copy's pin and **Check Out
  Another Copy** are in the tab, two clicks where it was one, and in the row's right-click menu as before. A repo not
  checked out keeps its three: it has no branch to hide, and Check Out is the main thing to do there. Under a repo with
  several copies, each copy's row keeps its pin, shield and bin.
- **Switching branches stays on the row.** The branch in the tab picks which PRs and commits show, and never touches
  the folder (note [521](521-repo-tab.branch-and-commits.md)).
- **What is cut on a short row:** first a repo's long name, of ten letters or more, down to about its first eight, or
  what the side bar has room for (six at 190 px, three at VS Code's narrowest, 170 px); then the branch's name, down to
  about a letter; then a shorter name. The ▾ and the button never are, and the branch still takes at most half the row.
  *(my call: where the name stops. The proposal said the name is cut first, and its picture had both cut; with no floor
  a long branch would leave nothing of the name.)* *(2026-12-24: a ↓ after the ▾ is never cut either, and beside one a
  long name gives up some of those letters when the branch has none left to give: "The arrow that pulls", below)*
- **The ▾ stays where it is when the pointer comes** *(my call)*. A row with a branch keeps the button's 22 px free
  while it shows no button: were the branch pushed aside as the button came in, a click meant for the ▾ would land on
  the button. So at rest a name is cut 22 px sooner than before. A changed repo's dot stands in that place, and gives it
  to the button while the pointer is on the row; on the selected row, and on a touch screen, it stands beside the
  button. A pinned row (sticky scroll), which has no button, keeps the place too, its dot in it.
- **In the tab,** the header's buttons start with the chosen copy's pin, **Remove from Recent** (crossed out) or **Add
  to Recent**, and **Check Out Another Copy**, on every page, a PR's and a commit's too. Both act for the tab's account.
  The pin is that copy's alone, and follows a change made elsewhere. Check Out asks where, as it does whenever a copy is
  here already, and the tab stays on its copy.
- **Only where a row says the same** *(my call)*: a copy here, an account for the tab, and the repo in that account's
  own list (`listedIn` in `src/tree.js`). A repo the account doesn't list, opened from a PR say, is never in its Recent,
  so a pin there would be wrong; its tab has neither button.
- **A narrow tab** *(Sean's yes to the first; the rest my call)*: where the name would have under 14 em beside the
  buttons, they go to a line of their own under it. Narrower still, **Open on GitHub ↗** goes whole to a line under the
  icons, and the chooser of copies, which says whose pin it is, is cut to the tab's width.
- **A tab back after a reload** may be drawn before the part has its tree. It has no pin then, and is drawn again once
  the tree is there.

Checked in headless Chrome on the part's own pages, with a stand-in for the host: the sidebar at 170, 190, 240 and
300 px, with a mouse and as a touch screen, and the tab at 220, 320 and 560 px. Every ▾ was whole, nothing moved when
the pointer came, a click where the ▾ stood opened the list of branches, and one on the button opened the tab. Not yet
seen in VS Code. Built on `one-row-icon`, from local main at `a1ae756f`, merged locally into main in `360bd126`
(2026-12-23) and included in 1.1.55.

## The arrow that pulls (2026-12-24)

*(Sean: "now i realize there's no way to do git pull or fetch remote"; then, of a ↓ that only showed, with Pull and
Fetch in the repo's tab and in the row's menu: "but if we're going to show the down arrow, why can't we use it to pull
and fetch?"; then "yes" to the design here. What was settled while building is marked my call.)* Repos left pulling to
VS Code's Source Control. The installer hides that view (note [810](810-install.installer.md)), and its Pull covers only
the repos open in the window. Nothing showed that a copy was out of date either, so one was read while it was 117
commits behind.

```
 the sidebar
 ▸ widgets   develop ▾ ↓      GitHub has newer commits. Hovered: "117 commits behind. Click to pull."
 ▸ gadgets   main ▾           nothing newer, so no arrow

 clicked, when it can't pull
 ▸ widgets   develop ▾ ↓
   Not pulled: develop has 2 commits of its own, so it can't just move forward.     ×
     1a2b3c4 Keep the token for each account
     5d6e7f8 Say why a read failed
   Nothing here was changed. Merge or rebase it in a terminal.

 the repo's tab
 acme/widgets                                   [unpin]  [check out]  ⟳  Open on GitHub ↗
 /git/widgets · develop ↓ 117 commits behind
```

- **The arrow is the button** *(Sean)*. It shows whenever GitHub has newer commits, not only on a hover. A click fetches
  and moves the branch forward, and the arrow goes. There is no Pull or Fetch beside it or in the row's menu. The branch
  list keeps **Fetch, then search again**, which finds new branches. It answers as soon as git is done, and the ↓
  follows *(my call)*.
- **Nothing is fetched or pulled without a click.** By itself Repos only asks GitHub questions.
- **A pull only moves the branch forward** *(Sean)*: `git merge --ff-only`, so no merge commit and no rebase. Some of
  the user's git settings get past that option, so the merge is run without them. `merge.autoStash`, or `--autostash` in
  a branch's `mergeOptions`, stashes; `--squash` there leaves the branch where it was; `-s ours` there, or
  `pull.twohead` set to `ours`, makes a merge commit that drops GitHub's changes. Nor does a pull overwrite a file git
  ignores, as git's own default would. The branch's log in git (`git reflog`) says `pull: Fast-forward`, as after git's
  own pull *(my calls)*.
- **All it needs from GitHub is got first** *(my calls)*. git writes a merge's files before it moves the branch. When it
  can't get one, it stops with some files new and the branch where it was, and then refuses to try again because of
  those files. That could happen with files kept in Git LFS, and in a partial clone, which gets a file's contents only
  when they are needed. So a pull gets those after the fetch, as the same account, before any file is written. Git LFS's
  come eight at a time, as many as it gets by itself. Only one of the eight is ever of 32 MB or more, as git holds a
  file whole in memory while it goes through. The first that can't be had ends the pull, and the box says so at once. A
  copy that keeps only some of its folders gets only theirs. The merge is to the very commit all this was got for: when
  another program has fetched a newer one here by then, it is got for that one first.
- **When it can't, a box under the row says why,** and your files and branch stay as they are *(Sean)*. What it says
  *(my calls)*:
  - the branch has commits of its own, one made while it pulled among them: how many, and the newest three;
  - files are in the way: how many you changed and how many git doesn't track, the first five by name, and what to do
    with them. It is "at least 99" when there are too many for git to list;
  - another git is at work in the copy: which file says so, and that it has to be done first;
  - anything else: git's own words, in English where git has them, the token never among them. What a failed fetch did
    bring is left out of them, and so is git's progress, as they would hide the reason.

  Its last line says that nothing here was changed. When git's merge fails, that is looked up: each file of the update
  is compared with what it was right before. If git stopped halfway, the line names the files git had changed, the first
  five, to be undone in a terminal. What you had changed before is never among them, as you would be told to undo your
  own work.

  It closes with ×, with Escape, with a new click on the ↓, when the branch is switched and when nothing is left to get.
  It shows only where the ↓ was clicked: under that row, or in that tab *(my calls)*.
- **Where the ↓ is** *(my calls)*: on a repo's row that stands for its one copy, right after the ▾; under a repo with
  several copies, on each copy's own row, at its end. A workspace's lines and a folder not on GitHub yet have none.
- **In the repo's tab** it stands after the chosen copy's branch, with the number written out *(Sean)*, on every page
  *(my call)*. Its box is in the header, so it is in sight however far the page is scrolled. Escape doesn't close it.
- **Its room comes from the branch's name** *(Sean)*, down to about a letter, and from a long repo name only after that
  *(my call)*. The ▾ and the ↓ are never cut, and stay where they are when the pointer comes.
- **When GitHub is asked** *(Sean: when the sidebar loads, every 10 minutes while it is open, and on ⟳)*. The rest is my
  call:
  - only about the copies listed under an open row, while the sidebar shows, and about the copy of a repo's tab in view;
  - about a copy at most once in 10 minutes, except on ⟳, and about four copies at a time;
  - when it can't be reached, what was known stays, and it is asked again a minute later. When the account is out of
    calls, it isn't asked before the time it gives, except on ⟳. Neither is said anywhere, as nothing was clicked.
- **After a pull, a commit or a switch in a terminal** a copy is read again with its next git colours, and one with a ↓
  each minute as well. A row whose copy is on another branch than it says is drawn again within a minute *(my calls)*.
- **What is asked** *(my call)*. GitHub is told the newest commit known here and asked for the branch's; "the same" is
  an answer it doesn't count. Only for a newer one is it asked how many commits lie between. When it can't say, the ↓ is
  there without a number: "GitHub has newer commits".
- **Which branch on GitHub** *(my calls)*: the one of the same name on origin, whichever of origin's the upstream is. A
  branch cut from another one of origin's, and not on GitHub itself, goes with that one, "3 commits behind develop",
  until it has commits of its own. There is no ↓ on a detached HEAD, on a branch that is only here, or on one whose
  upstream is on another remote, a fork's or a pull request's. These last two are read from the copy's settings: git
  itself says they have no upstream, and then a branch of origin's with the same name would be taken for theirs. The
  branch the ↓ is about is always fetched, also where the copy's settings leave it out.
- **As the account the repo is listed under** *(Sean)*. Its token goes in git's environment, as at a check out, and for
  that one command GitHub's HTTPS address stands in for origin's. So a copy whose `origin` is an SSH address pulls too,
  and its settings stay as they are. With no token, or an origin that isn't on GitHub, git goes by its own settings. The
  branch list's fetch is signed in the same way now *(my call)*. Since 2026-12-29 the token is read anew each time
  ([A token that runs out](#a-token-that-runs-out-2026-12-29)).
- **The token goes no further than it has to** *(my calls)*:
  - It is sent to that one repo's address, in place of any header the user's own settings have for GitHub.
  - No git that is given it runs the copy's hooks, which would find it in their environment, nor the program a copy can
    have git ask which files changed (`core.fsmonitor`). Nor does it tidy up the copy after the fetch, which can run
    programs too, long after the pull is over. The merge does all of that, and isn't given the token. Submodules, which
    are other repos, are left out of the fetch.
  - Of the filters git puts files through, only Git LFS's is given it. Git LFS has to ask git for it, as a credential:
    when a download fails, it writes every variable whose name begins with `GIT_` in a log in the copy. It is told once,
    since it would try a token that GitHub refuses for ever.
  - When GitHub refuses it, the pull fails and says whose it was: "GitHub refused the sign-in of lee." git opens no
    window to ask for a password, which GitHub doesn't take any more: the program behind the window would be given the
    token too.
- **While it pulls** *(my calls)*, a spinner is in the arrow's place, and "pulling…" in the tab. A pull may take as long
  as it needs. git gives up on GitHub once nothing at all has come for five minutes, and Git LFS does so by itself after
  about as long. One under way when the window closes is stopped, with the programs git started for it. The branch is
  looked at once more right before the merge, and nothing is merged if it was switched in a terminal meanwhile. The pull
  is over when git is, even if a hook of the repo's left a program running.

One store does it for the window (`src/behind.js`), so the sidebar and the tabs always say the same. What a pull needs
besides the commits is got in `src/pullFiles.js`. The words are in `src/pullWords.js`, and git's sign-in, which a check
out uses too, in `src/signIn.js`.

```
 User         Sidebar or tab              behind.js                           git               GitHub
  |                 |                         |                                |                   |
  |                 |-- a copy's row shows -->|-- its branch, and what is here>|                   |
  |                 |                         |-- the branch's newest commit? (once in 10 min) --->|
  |                 |                         |<-- [the same, not counted]  no arrow --------------|
  |                 |                         |<-- [a newer one]  how many between? -------------->|
  |                 |<-- 117 commits behind --|<-- 117 --------------------------------------------|
  |-- clicks ↓ ---->|-- pull ---------------->|-- fetch origin, as the row's account ------------->|
  |                 |<-- pulling… ------------|                                |                   |
  |                 |                         | [refused, not reached, gone silent]                |
  |                 |<-- Not pulled: why -----|                                |                   |
  |                 |                         | [fetched]                      |                   |
  |                 |                         |-- what Git LFS or a partial clone still lacks ---->|
  |                 |<-- Not pulled: why -----| [not to be had]                |                   |
  |                 |                         | [all of it here]               |                   |
  |                 |                         |-- merge --ff-only ------------>|                   |
  |                 |                         | [commits of its own, files in the way]             |
  |                 |<-- Not pulled: which ---| (nothing here changed)         |                   |
  |                 |                         | [moved forward]                |                   |
  |                 |<-- nothing to get ------|                                |                   |
  | the arrow goes  |                         |                                |                   |
```

**Known limits:**

- A pull leaves submodules on the commits they were on, as `git pull` does. `git submodule update` in a terminal moves
  them.
- When git stops halfway for a reason of its own, such as a full disk, the box says so and leaves the undoing to you.
- Some 10 ms lie between the last look at the branch and the merge. A branch switched to in that time is moved forward
  instead, if it can be.
- Programs that the user's own git settings name can still see the token: one that carries files for Git LFS, one that
  Git LFS asks for a sign-in to another server, `core.alternateRefsCommand`, and from git 2.54 on a hook named there.
- With no token and an SSH address, git waits on a line that has gone silent for as long as ssh does.
- With a git older than 2.41, a file that only the update puts in Git LFS isn't got first. The merge gets it, with git's
  own sign-in, and stops halfway if that fails. A copy that keeps only some of its folders then gets the files of all.
- An update that moves Git LFS's files to another server (`.lfsconfig`) can be refused, as its new files are looked for
  where the old ones are. A `git pull` in a terminal gets it.
- A repo's row with several copies says nothing until it is opened; each copy's own row does.

**How it was checked.** The tests run real git, with a bare repo in GitHub's place: which branch, the count, when GitHub
is asked, and each way a pull is refused, with nothing changed. They pass with git 2.39, 2.43, 2.47 and 2.53, on Linux.
In headless Chrome, on the part's own pages with a stand-in for the host: the sidebar at 170, 190, 240 and 300 px, by
mouse and by touch, and the tab at 320, 420 and 560 px. The ▾ and the ↓ stood in the same place at rest and hovered, no
row was too wide, and the clicks and keys did what is said here. Against a server here that goes silent, before its
first answer or halfway through, git gave up when it should, and it waited for one that was only slow. Eight files of
150 MB each in Git LFS took 172 MB of memory at the most, where all eight together took 1,261 MB. Over a thousand
made-up updates were pulled into made-up copies, some with another git at work or a folder that can't be written, and
each box was held against what was on disk before and after. The one thing ever wrong was a count, one off after a merge
that had stopped halfway where a folder had become a file. The pull was tried against GitHub itself too, on throwaway
copies of two public repos whose `origin` was an SSH address with no key to it, one with a file of 208 MB in Git LFS.
Both pulled, and with a token GitHub refuses both stayed as they were, files and branch. The token was in none of their
files after. Then in a VS Code 1.148 window, on Linux and a hidden display, with a stand-in for GitHub: the count on
the hover, a pull from a row and one from the tab, a commit of its own and a changed file in the way, each box closed
again, and a ↓ that came with ⟳. Not tried on macOS or Windows.

Built on `works8`, from local main at `728fca6e`, merged locally into main in `376740ca` and included in 1.1.58.

## A name of your own for GitHub (2026-12-31)

*Built 2026-12-31 (branch `ssh-nickname`).*
Merged locally into main in `81c2810f` and
included in 1.1.63.

A repo cloned by hand in a listed workspace wasn't shown as checked out, so the cloud button made a second copy of it.
*(Sean: "we already had" it there, "why is that?")* Its origin was `git@github.com-work:acme/app.git`. That host is a
name from `~/.ssh/config`, the usual way to give each of two GitHub accounts its own key, and Repos took
`github.com` alone for GitHub. Offered to have it look such names up: "yes".

- **Over ssh** (`git@host:owner/repo`, `ssh://git@host/owner/repo`, also without `git@`) the host is looked up in
  `~/.ssh/config`. When the first `HostName` that holds for it is `github.com`, the clone is that repo's copy, as any
  other: listed, with its count behind GitHub and its arrow that pulls, and named in the boxes that ask before a delete.
- `ssh.github.com`, GitHub's own host for ssh over port 443, counts as GitHub too, as an address or as a `HostName`.
- **The file is read, `ssh -G` isn't asked:** that would run the commands a `Match exec` names, for each clone in a
  workspace *(my call)*. Read are `Host` with its patterns and `!`, `HostName` with `%h`, and `Include`. It is read
  again each time, in about a millisecond, and only for an address whose host isn't GitHub's own.
- **A `Match`** that may hold for the name and has a `HostName` leaves open where ssh goes, so the clone isn't taken for
  GitHub's: a copy not listed does less harm than another server's repo taken for one of GitHub's *(my call)*.
- An address that starts `https://` goes past ssh's config, so there the host is `github.com` or it is no GitHub repo.
- `src/sshNames.js`, asked by `parseOrigin` in `src/localRepos.js`; tests in `test/sshNames.test.js`.

**Known limits:**

- A name given under a `Match` with more to it than `all`, in the computer's own `/etc/ssh/ssh_config`, or in another
  file that git is told to use (`core.sshCommand`), isn't known. Nor is one in an `Include` with a pattern in a folder's
  name, with brackets, or with a variable such as `${HOME}`.
- A config with a mistake that ssh refuses is read all the same: the clone is listed, though a push from it fails.
- A name given in git's settings instead (`url.<address>.insteadOf`) isn't known.
- The Agents part's code search and repo skills take two copies of one repo for two repos when one has the name and the
  other doesn't.

## Add to Window (2026-12-31)

*Built 2026-12-31 (branch `second-window`).*
Merged locally into main in `2a3de2f0` and included in 1.1.64. *(Since 2027-01-01 a checkout joins a window on
a workspace by itself, and a company's window is on one: [note 151](151-window.one-for-every-repository.md).
What is said here of a window on a folder still holds.)*

A checkout was added to the window it was made in, as [first designed](#goals). In a window of one folder VS Code does
more than add it. It makes the window an "Untitled (Workspace)" and restarts its extensions: chats that are working
there stop, and the extensions' tabs stand there and no longer answer. From then on it opens that workspace at every
start, beside the window you asked for, with the same tabs in both. Sean came upon one hours after the checkout that had
made it: "i have another vscode running?", then "why do i have it? i killed it earlier". Offered that a checkout leaves
the window as it is, and that the repo gets a button to add it to the window when you want that: "yes".

```
 the repo's tab, while the window hasn't the copy
  acme/widgets                   [unpin]  [check out]  ⟳  Add to Window  Open on GitHub ↗
  /git/widgets · main

 clicked, in a window of one folder
  acme/widgets                   [unpin]  [check out]  ⟳  Add to Window  Open on GitHub ↗
  /git/widgets · main
            Add /git/widgets to this window?
            The window becomes an untitled workspace, which VS Code opens at every
            start until you save or discard it.
            It reloads, and the chats open in it close. Open them again from Sessions.
                                                          [Add to Window]  [Cancel]
```

- **Repos adds no folder to a window on a folder by itself** *(Sean)*, whichever way a repo is checked out, nor when a
  checkout that was cut off goes on after a restart. **Create New Local Repo Folder…** did the same to the window, and
  doesn't any more either *(my call)*. The new copy shows in the sidebar, and no message comes *(my call)*.
- **Where the button is** *(my calls)*: in the header of the repo's tab, on every page, for the chosen copy while it is
  in none of the window's folders; and in the right-click menu of a row that stands for one copy, or for a folder not on
  GitHub yet. It isn't on the row, where buttons hid the branch: "One button on a checked-out repo's row", above. It has
  the one name everywhere, where the menu said **Add to Workspace**.
- **It asks first where VS Code does more than add the folder** *(my call)*, and says what that is:
  - **A window of one folder, or of none:** both lines of the picture. In a browser: "The window becomes an untitled
    workspace.", as only the app opens one by itself, and "It reloads, and all its tabs and terminals close. Open its
    chats again from Sessions."
  - **A workspace with no folder in it:** "The window reloads, so chats that are working stop."
  - **A workspace with a folder,** saved or untitled: nothing is asked, and the folder is added at once, after the
    others. VS Code may have its question about trust. After a No there the folder goes out again ([note
    151](151-window.one-for-every-repository.md#trust)).
- **After the yes the window loads itself again** *(my call)*, and is back 2 to 4 seconds later. On the desktop VS Code
  itself only restarts the extensions. Their tabs stay, heard by nobody: a click in the repo's tab did nothing, and a
  message sent in a chat came back to its box. Loaded again, the repo's tab is on the page it was on, and the Teams,
  Email and Jira tabs are as they were, with what was typed in them. Files, terminals and the programs running in them
  stay throughout. Over SSH and in a browser VS Code loads the window again by itself.
- **The chats' tabs close then,** since the extensions know nothing of them in the new workspace. The chats are in
  Sessions, and the folder's own window has their tabs again at its next start. The accounts that the repos' tabs read
  with do go along: they are written where every window reads, with the folders that the window is to have, and the
  first window of those folders to start takes them, however late.
- **Where VS Code doesn't trust the folder yet,** it asks that by itself after the yes: "Do you trust the authors of the
  files in this folder?" A checkout brought that question as well while it added the folder. After **Yes** all goes on
  as above, also where the question stood for long. After **No** the folder is there, and the window is in VS Code's
  Restricted Mode, with Agentic Works off: its tabs stand unheard, and the Agents view has **Trust This Folder…**.
  Once you trust it there the window loads itself again, and its tabs are back.
- **The box** is the one that Delete… asks in, under the row, or in the tab under its buttons. It goes with either of
  its buttons and with Escape. In the sidebar it goes too as another row is selected. In the tab it does with another
  copy or another page, and once there is nothing left to ask; a ⟳ leaves it *(my calls)*.
- **The second click of a double click goes nowhere** *(my call)*. As the box closes, what was under it comes up under
  the mouse: a row's button, or a pull request's line. So it is for Delete…'s box in the sidebar as well.
- **The window has the folder already** *(my calls)*: one of its own folders is shown in the Explorer instead. *(Since
  2027-01-01 neither the tab nor the menu offers it for one.)* A copy inside one of them, in a window on `~` say, has no
  button in its tab, and the menu still adds it as a folder of its own.
- **When VS Code refuses,** a message says so, with **Add to Window** again.

`addAsks` in `src/extension.js` works out what there is to ask. `src/joining.js` adds the folder where that is nothing.
The sidebar's box is the host's (`ask` in `src/deleteBox.js`). In the tab the page asks by itself, with what the host
sent in the header (`add`). `src/addedFolder.js` hands the accounts over and loads the window again.

**What VS Code does with an untitled workspace,** read in the code of 1.148 and 1.151:

- It is a workspace of its own to VS Code, also when a window becomes one. The extensions find nothing there of what
  they kept in `workspaceState`. In the app the window's tabs and terminals go on in it. In a browser it begins with
  none.
- At every start the app opens each one it still keeps, beside what it was asked to open, over SSH too. In a browser
  none is opened by itself.
- It lets go of one when it is saved as a file, or when its window is closed and **Don't Save** is chosen. On Linux and
  Windows it doesn't ask when that was the last window, and keeps it; so it does when VS Code is quit or killed.

**How it was checked.** With made-up repos and real clicks and keys, in the app (1.148) and in a browser (1.151's
server): a checkout leaves the window as it was; the box in the tab and under the row, by the mouse and the keyboard;
then the yes, and what is left of a file, a Teams chat with half a sentence typed, an email, a ticket, the repo's tab, a
program in a terminal and two chats. In the app also the windows at the next start: one after a checkout, two after the
yes, as the box says. And there, with VS Code's trust on, its question answered with Yes, at once and after 70 seconds,
and with No, the folder trusted a minute later. The box was drawn at widths from 170 to 760 px. Over SSH it is read in
VS Code's code, not seen.

**Known limits:**

- A chat doesn't come along into the untitled workspace by itself. It would then be open in two windows at the next
  start, in the workspace and in the folder's own.
- After VS Code's own **Add Folder to Workspace…** a repo's tab and the chats still stand there unheard on the desktop,
  until **Developer: Reload Window**. The tabs of Teams, Email and Jira, and a workspace's, come back by themselves once
  they are in front (note 520, [After the extensions restart](520-repo-tab.panel.md#restarted)).
- The untitled workspaces that checkouts made before stay until they are closed that way. Repos doesn't look for them.
- What a yes wrote for the window stays when that window never starts, as when it is closed with VS Code's question
  open. The next window with just those folders is then loaded once more as it starts.
- VS Code's Explorer, search and Source Control show the window's folders alone, so not a copy that isn't added. Nor is
  it among the folders that a Codex chat may write in by itself. Such a chat can still ask Codex to leave its sandbox
  for it, and Codex's own automatic review may say yes: it did twice on 2026-12-29, for a file in a copy that wasn't in
  the window. Repos' own sidebar shows its files with git's colours and searches it, and a chat opened from a pull
  request still works in the repo's copy.
