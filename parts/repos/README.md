# Gannet

Your GitHub repos as a tree in VS Code, the way a drive shows your files before any of them are downloaded.
Browse a repo's files without cloning it; when you want it, check it out where you keep your repos, and it pushes as the
account it came from.

## What you see

A cat icon in the activity bar, **Repos**, opens one sidebar with two sections: **Workspaces**, the directories you
keep checkouts in, on top, and **GitHub**, your repos grouped by owner, below. While the PRs part is on and `gh` has an
account, two folders come first, for the pull requests that wait on you:

- **Needs you:** those that ask for your review by name, and your own that need something from you (conflicts, failed
  CI, changes requested, a branch to update, or ready to merge). The cat's badge is how many. ✓ clears a row until
  something new happens on its pull request. Each of the two kinds has a switch, in the Rules tab of the AI Agents side
  bar and among [Pull Requests' settings](../pull-requests/README.md#settings). Off, its pull requests leave this folder
  and the badge, and nothing else, and the folder's line says "1 rule off"
  ([note 613](../../docs/notes/613-needs-you.rule-switches.md)).
- **Review requests:** every open one that asks for your review: **You**, by name, then **Your teams**, with those that
  bots opened in a folder of their own.

A click opens the pull request's page in its repo's tab ([note 512](../../docs/notes/512-repos.review-requests.md)).
The icon after its title, when you hover the row or always on a touch screen, opens the pull request's Claude chat
without the page ([note 224](../../docs/notes/224-tab.open-chat.md)).

```
REPOS                                           [⟳]
 WORKSPACES
  (unpin) ▸ (folder) /git               [📁+] [⚙]  (the unpin shows on hover; always, on a touch screen)
  (unpin) ▾ (folder) ~/isec             [📁+] [⚙]
            ▸ (cat) research      acme/research · 5 changed
              (file) notes.txt          [🗑]
          + Add Workspace…
 GITHUB                              ＋ Add Account…
 ▾ (org) contoso             via contoso-sean
   ▸ (cat) atlas           main ▾ ↓              (checked out once: its branch; ↓ pulls GitHub's newer commits)
   ▸ ...                     312           (contoso's other repos, not in Recent)
 ▸ (person) contoso-sean
 ▾ (person) seanahn
   ▾ (green cat) perch       2 copies              (checked out twice: one row each)
     ▾ /git/perch
       ▸ src
         (file) README.md
     ▸ ~/github/perch
   ▸ ...                     143
```

- **Owners.** Each account you are signed in to, each organization it belongs to, and every other owner it can
  reach repos of (shown `via <account>`) is a top-level row. Organizations start expanded; an account that belongs
  to organizations starts collapsed. **＋ Add Account…**, on the GITHUB line, adds another account, a personal one say:
  the Connections page opens with GitHub's sign-in begun, and `gh` holds the account, so the PRs tab has it too. `gh`
  and git keep using the account they used, and the page's **Remove** takes an added one away again. Without `gh`
  2.40 or later, VS Code signs the account in, for Repos alone. **Hide Account** (right-click an account) keeps
  one out of the list and never signs anything out; **Hide Owner** (the open eye on hover, or right-click, on an organization or a `via` owner)
  keeps that owner out. Whatever you hid is listed under **Hidden**, the last row (only when something is
  hidden); the closed eye on one shows it again. The eye says what the row is, as on the PRs panel's rows.
  The accounts, and each one's recent repos and organizations, are kept on disk too, so a start draws these rows at
  once from the last fetch and fetches them again in the background, every account at once, drawing them again only if
  something changed. What GitHub can't be asked for then stays as it was.
- **Recent repos.** Under an owner come the pinned repos, however many: the ones you opened or checked out in
  Gannet first, then the ones checked out on this machine, most recently worked on first (the last commit,
  checkout, pull or staging in that checkout). A copy on this machine is pinned unless you unpin it. GitHub's
  recently pushed repos fill the list up to 10, and none come when the pinned ones are 10 or more. Then **...**, the
  row with two cats: the rest of that owner's repos the account can reach, those not in Recent, with the copies
  taken out of it, and how many. When every one is in Recent, the row is not
  shown (until ⟳, after which it shows uncounted until opened, so new repos are found). The account's full list is fetched once and kept on disk, so later starts and other
  windows show it at once; the row's tooltip says when it was fetched. **⟳** marks every list stale, and the next
  opening fetches it again. To put a repo in Recent, drag it from under **...** onto its owner, or use its pin; to
  take one out, drag it onto **...**, or use its crossed-out pin. The pin is on the line of a repo that isn't checked
  out, and at the top of the tab of one that is, for the copy chosen there; it is in the line's right-click menu too. A
  repo with two or more copies also has it on each copy's line: one unpinned goes under the repo's row in **...**, and
  the repo stays in Recent with the others; dragging the repo's row moves all the copies it shows. What you take out
  stays out until you pin it again; a new checkout is pinned, and a repo with no copy here comes back when you open or
  check it out in Gannet. A copy's pin is kept for this machine.
- **A repo's PRs.** The small window on a repo's line, on hover, opens the repo's tab in the main window. On a
  checked-out repo's line it is the only button, so that the branch and its ▾ keep their place; the copy's pin,
  **Check Out Another Copy** and, while the window hasn't the copy, [**Add to Window**](#checking-out) are at the top of
  the tab, beside ⟳ and **Open on GitHub ↗**. A row of
  links, **PRs** and **Commits**, has the tab's branch on a line under it: the PRs into it, the one changed last
  first, or its commits as GitHub has them, each in GitHub's shape: its title, then a grey line with who and when.
  The branch is the one most open PRs go into until you pick another, with **Another branch…** for any of the
  repo's, and the pick is kept for the repo in
  `~/.config/agentic-works/repo-branches.json`; it never touches the folder. The PRs show at once as last read,
  under a grey "as of 09:12 · checking…", while they are read again; the lists are kept per account, repo and branch
  in the part's storage folder, so they outlive a closed tab and a reload. A click on a PR shows it,
  simplified, with **Open on GitHub ↗**; a click on a commit shows its page, with its message and files. The icon at
  the foot of both, the one a new Claude chat would open with, opens the PR's or commit's Claude chat, for a PR the one
  that made it, else a new one, and says so beside it while that chat is being looked for, or when it is in front
  already
  ([note 224](../../docs/notes/224-tab.open-chat.md)). On both pages, a click on a link to a Jira ticket or
  a Confluence page of the Jira part's site opens it in the Jira part, or in the browser when the Jira part can't
  (Ctrl/Cmd-click still opens the browser), and a ticket key of a project the Jira part knows, in the title, the
  description, a comment or a commit's message, is a link to the ticket
  ([note 411](../../docs/notes/411-jira.links.md)). A PR's page or a commit's page is also what a chat
  is told you are looking at. The button is **PRs and Commits**, or **Commits** with the PRs part switched off. On a
  repo with a copy here, while the Agents part is on, it is **PRs, Commits and Permissions** (**Commits and
  Permissions** with the PRs part off): the row's shield is gone into it, and a third page, **Permissions**, shows
  the chosen copy's switches in the tab, with a chooser when the repo has several copies; see
  [note 710](../../docs/notes/710-permissions.per-folder.md#repotab). The design:
  [note 520](../../docs/notes/520-repo-tab.panel.md) and
  [note 521](../../docs/notes/521-repo-tab.branch-and-commits.md).
- **Checked out.** A repo checked out on this machine has a green Octocat. One checkout shows its branch, `main ▾`,
  and expands to its files on disk; several show **2 copies** and expand to one row per checkout. In a narrow side bar
  a long name is cut short first, then the branch, and the ▾ always shows, as does the ↓. Hovering shows each
  checkout's path, its branch, and the account it pushes as; a repo only on GitHub says **Only on GitHub**.
- **Pulling.** While GitHub has newer commits for a checkout's branch, a ↓ stands after the branch, or at the end of a
  checkout's own row, and says on hover how many; the repo's tab has it too, with the number written out. Click it: it
  fetches, then moves the branch forward, and does nothing else. If commits of your own or files you changed are in the
  way, a box says which, and nothing is changed. GitHub is asked when the rows are listed, every 10 minutes while they
  show, and on **⟳**. The pull is signed in as the account the repo is listed under, so it works where `origin` is an
  SSH address too. The design is in
  [note 510](../../docs/notes/510-repos.design.md#the-arrow-that-pulls-2026-12-24).
- **Switching branches.** Click a checkout's branch for a list under the row: its local branches, the current one
  ticked, the one committed to last first; type to narrow them, to search origin's branches (**Fetch, then search
  again** fetches first), or to create a branch of that name. Git's error, if it refuses, shows in the list.
- **Files.** Folders have only an arrow; files have a file icon. Expanding a folder of a repo that is only on
  GitHub fetches just that folder. Files open read-only. A `.md` file opens as its rendered page, as it does from
  the Explorer; **Edit** in its tab row, or Ctrl+Shift+V (Cmd+Shift+V on a Mac), shows its text, and **Preview**
  turns it back. Files over 10 MB offer **Open on GitHub** instead.
- **Using it.** Clicking a row opens or toggles it; what is expanded is remembered across reloads. Right-click a
  row for its menu (Check Out, Check Out to…, Reveal, Add to Window or Remove from Window, Push as This Account, Add to
  Recent or Remove from Recent, Open on GitHub, Hide Account, Hide Owner), or a workspace's line for Remove from List.
  A row's buttons show on hover and on the selected row; on a touch screen, which can't hover, they are always there.
  With the list focused, Up/Down move, Right/Left expand and collapse, Enter or Space clicks.
  While you scroll, the rows a row sits under (its owner, repo and folders, five at most) stay pinned at the top, as
  in VS Code's Explorer; clicking a pinned row scrolls to it.
- **Git colours.** A checkout's files and folders look as they do in VS Code's Explorer: a changed file has its name
  in the theme's git colour and its letter (M, A, U, and so on) at the row's end, an ignored one is grey, and a
  folder with changes inside takes their colour and a faint dot. They follow VS Code's own settings,
  `git.decorations.enabled`, `explorer.decorations.colors` and `explorer.decorations.badges`. The rows a checkout
  shows, and when git is asked, are in
  [note 510](../../docs/notes/510-repos.design.md#git-colours-on-files-and-folders-05x).

## File search

Search file contents from the box at the top of Repos. Click a workspace, local folder or checked-out repo to
set the scope. Click × beside the scope to search all listed workspaces. Use `Aa`, `ab` and `.*` for match
case, whole word and regular expressions. The ellipsis reveals comma-separated include and exclude globs, such
as `*.md` or `test/**`. Prefix a pattern with `./` to anchor it at the search root.

Results appear in Repos, grouped by checkout and file. Expand a file to see its matches and click a line to
open it in the editor. Search honors ignore files and VS Code's `files.exclude` and `search.exclude` settings, and
skips `.git`. It searches hidden files and folders, such as `.github` or `.env.example`, only inside git checkouts,
found up to four folders below each folder searched. Elsewhere, as in `~/.ssh` or another tool's home folder, it
skips them; pick a hidden folder as the scope to search inside it. It shows up to 2,000 matches. Clear the box or
press Escape to return to the tree.

## Workspaces

The **Workspaces** section on top lists the directories you keep checkouts in on this machine, such as `/git` and
`~/github` locally or `~/` on a remote machine. **Add Workspace…** adds a directory to the list (not a repo itself).
Each directory always shows **Create New Local Repo Folder…** (the folder with a plus); hovering it also shows
**Remove from List** (the crossed-out pin at its start), which forgets it and deletes nothing. A directory that
is gone shows **Missing**. Each machine has its own list, and every listed directory is scanned on start for
clones. Upgrading from 0.2.0 carries its list over once, with each workspace file replaced by its repo folder,
plus `~/github` if it exists. A machine with no directories yet starts, once, with the ones that hold repos: `/git` on
Linux, then the folders one level under your home folder (`~/code`, `~/Developer`, …; not hidden ones or `~/Library`),
and your home folder itself when none do or it holds a repo directly. The design, with the reasons behind each rule:
[docs/notes/510-repos.design.md](../../docs/notes/510-repos.design.md).

Each workspace line also has a gear, **Settings**, which opens the workspace's tab. Under the workspace's name come
**Permissions**, where you switch what Claude tabs may do in that workspace's folders without asking, and **Codebase
search**, both while the Agents part is on ([note 710](../../docs/notes/710-permissions.per-folder.md)); then, last,
**Delete** (below). Your home folder can't be deleted, so its tab has no Delete, and with the Agents part off its line
has no gear.

A shield is on each copy's row, the rows a repo with several copies has under it (shown while the Agents part is on);
a repo with one copy has its switches behind the repo row's one button. The shield opens its repo's tab on
**Permissions** with that copy chosen ([note 710](../../docs/notes/710-permissions.per-folder.md#repotab)); a copy has
no Permissions tab of its own. There its five
switches (read, edit, delete, git commit, git push) say where each value comes from, the workspace's or this copy's,
and **Back to** drops the copy's own value.
A shield in the sidebar's title bar opens the central Permissions tab, where the web, commands, Jira, Confluence,
Teams, … and sub-agents are set for every tab ([note 710](../../docs/notes/710-permissions.per-folder.md#split)).

Each workspace is also a tree of its folders and files, closed at first: click its line to open it. A clone in it
shows with the cat, its repo and how many files are changed. Each folder opens one level at a time and at once;
the changed counts come a moment later, git being asked four repos at a time, so a folder of a hundred clones
does not wait for all of them. **Add to Chat** (right-click a folder or file) adds it to the Agents chat tab used
last, as a chip with the next message, and brings that tab to the front; with no tab open, it opens a Claude tab in
the file's repo, or its workspace ([note 223](../../docs/notes/223-tab.adding-files.md)). **Delete…** (the bin
on hover, or right-click) deletes a folder or file in it; on a folder the bin says **Delete Recursively…**, as all
that is in it goes too. The workspace directory itself is deleted from its tab: **Delete Recursively…**, last there,
which also takes it off the list and closes the tab. It always asks first, in a box that opens right under the row,
or in the tab under the button:

```
  /git

  Permissions   …
  Codebase search   …

  Delete
  Moves /git and everything in it to the Trash, and takes it off the Workspaces list.
  [Delete Recursively…]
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
```

- At once, where it goes: to the Trash on your own machine, or **for good** in a remote window, which has no trash;
  for a link, only the link. Then how many repos it holds and its size, counted without holding anything up.
- Then, as git answers about its repos, eight at a time: those with work that is on no remote (uncommitted files,
  commits no remote branch has), most unpushed commits first, then most changed files; the first five, then **N
  more**, which opens the rest. Hover one for its full path. Then those git couldn't read. A repo that hasn't
  answered in 10 seconds counts as not checked, so one slow repo doesn't hold up the box. For one clean clone, the
  box says nothing in it is unpushed.
- A worktree's branch is counted once, in its repo: deleting a worktree leaves its branch there, so the worktree
  lists only its uncommitted files (and commits on no branch, from a detached HEAD). For one clean worktree, the box
  says its repo keeps its commits, and **Delete** is enough.
- **Delete** is there once every repo has answered or had its 10 seconds, and at once for a file, a link or a folder
  with no repos. For a whole workspace, or a folder holding work on no remote or a repo that couldn't be checked,
  type its name first (`git` for `/git`); then **Delete**, or Enter.
- Escape or **Cancel** closes the box and stops the check, as closing a workspace's tab does. After Delete, the box
  says it is moving it to the Trash; the row goes when it is done (a workspace leaves the list and its tab closes),
  or the box says what went wrong.

Several rows at once: click one, then Shift+click another for the rows between, or Ctrl+click (Cmd on a Mac) to add
or take out one; on the GitHub side, Shift+↑/↓ too, and Escape goes back to one row. A selection stays in one
workspace, local copy or new folder. **Delete…** (the bin, the menu, or the Delete key on the GitHub side) then opens
one box for them all: "Delete 18 files?", what they are and their size, the first ten names and **N more**, any repos
in them with work on no remote, any with unsaved changes in an editor, and a count to type when something is at
stake. The rows go one by one ("Moving 7 of 18 to the Trash…"); one that fails doesn't stop the rest, and the box
then says which couldn't go and why.

The GitHub side has the same **Delete…** on a repo's local copy: its folders and files, and the copy itself
(**Delete Local Copy…** on a copy's row, or on a repo with one copy, which stays listed as on GitHub only). Nothing
on GitHub is deleted.

**Rename…** (F2 on the GitHub side, or the menu, just above Delete…) turns the row's name into a text box in place,
with the name before its extension selected: Enter renames, Escape or a click elsewhere leaves it. The line under it
says what is wrong as you type (a name already taken, a `/`). It is VS Code's own file rename, so an editor open on
the file follows it; nothing runs git.

It never deletes or renames your home folder or a folder holding it, anything outside the listed workspaces and the
local copies and new folders Repos lists, or the folder VS Code itself runs from; the box says so.

## New folders

For a repo that is not on GitHub yet (often a work repo that only the git admins can create), click **Create New
Local Repo Folder…** (the folder with a plus) on a workspace directory. Type a name in the box that opens under it
(Enter to take it, Escape to cancel), then pick the owner it is meant for from the list that opens in the same place;
Gannet creates the folder and shows it as a dim row first under that owner, "not on GitHub yet". A name that is already
a plain folder there is adopted, not created. The folder joins the window as [a checkout](#checking-out) does. Gannet
never runs git in it; it only records which owner the folder belongs to, on this machine.

Under the box, the folders already in the directory are listed, narrowed as you type; Down and Up move through
them and Enter or a click picks one. A plain folder picked goes on to the owner list, as one typed by name does; a
clone picked becomes a copy of its repo, pinned, when it isn't shown in Recent under its owner; one already under
an owner needs nothing.

Drag the row onto another owner, or right-click **Move to Owner…**, to move it; right-click **Forget** drops the
row and keeps the folder. Reveal, Add to Window and Remove from Window work on it as on a checkout. Once the folder's
origin names a repo GitHub lists, it shows as an ordinary checkout under that repo's owner. ⟳ also rescans the
workspaces, so a clone you made by hand shows up. The design:
[docs/notes/510-repos.design.md](../../docs/notes/510-repos.design.md).

## Checking out

**Check Out** (the cloud icon on a repo, or right-click) clones the repo. A repo already checked out has the cloud icon
at the top of its tab, as **Check Out Another Copy**; right-click still has **Check Out**. Where the copy goes:

- with **no workspace yet**, it asks where Gannet should check out repos — `~/github` or a folder you choose — and
  adds that directory to Workspaces;
- with **one workspace**, it goes there, with no question;
- with **several**, or when the repo is **already checked out**, a quick pick chooses the workspace (the one
  holding this window's folders first, and which ones already have a copy), ending with **Other folder…** when
  there is a copy.

The folder is the first free one of `<repo>`, `<owner>-<repo>`, `<repo>-2`, `<repo>-3`, …, with no prompt, so a repo
can be checked out more than once. **Check Out to…** picks any folder for one checkout. No new window opens.

In a window on a workspace, which a company's is, the copy joins the window, so that VS Code's Explorer, search and
Source Control have it too. Nothing reloads, and chats that are working go on. VS Code writes the copy's path into the
workspace's file, so git shows a file that is kept in a repository as changed. VS Code may ask whether you trust the
copy's files. After **No** it stays out of the window: the window reloads, and chats that are working stop. To be asked
once and no more, trust the folder that your copies are in: **Workspaces: Manage Workspace Trust**, then **Add Folder**.
**Remove from Window**, in its row's right-click menu, takes a copy out of the window again and leaves it on the disk.
The design is in [note 151](../../docs/notes/151-window.one-for-every-repository.md#joins).

Any other window stays as it is. **Add to Window**, at the top of the repo's tab and in its row's right-click menu, adds
a copy that isn't in the window. To add a folder to a window of one folder, VS Code makes the window an untitled
workspace, and opens that workspace at every start from then on. The window reloads, and the chats open in it close;
they are in Sessions. So a box says that and asks first. If VS Code then asks whether you trust the folder's files and
you say **No**, Agentic Works is off in that window until you trust the folder. VS Code lets go of such a workspace when
you close its window, with another window open, and choose **Don't Save**. The design is in
[note 510](../../docs/notes/510-repos.design.md#add-to-window-2026-12-31).

A checked-out repo is set up, in its own `.git/config` only, to push as the account you checked it out with:

- for a **gh** account, git asks `gh auth token --user <login>` each time, so it works from any terminal;
- for a **VS Code** account, git asks the running VS Code through a small helper; pushing from a terminal while
  VS Code is closed tells you to open VS Code, or add the account to gh.

Gannet stores no token anywhere, and changes neither gh's setup nor your machine-wide git config. Repos you cloned
yourself into a listed workspace show as checked out; **Push as This Account** sets them up the same way.

A clone whose address has a name of your own for GitHub, such as `git@github.com-work:acme/app.git`, shows as checked
out too, when `HostName` in your `~/.ssh/config` says that the name is `github.com`. Your pushes from it go on using
ssh, with that name's key.

Under Remote-SSH, Gannet runs on the remote machine: checkouts land there, with that machine's gh logins.

## Settings

| Setting | Default | |
|---|---|---|
| `repos.hiddenAccounts` | `[]` | Logins not shown. |
| `repos.hiddenOwners` | `[]` | Organizations and other owners not shown. |

## Development

```
make test-offline   # no network
make test           # plus a live run against GitHub with gh's logins
make install        # symlink into VS Code's extension folders
make package        # gannet-<version>.vsix
```

The design, and why it is the way it is: [docs/notes/510-repos.design.md](../../docs/notes/510-repos.design.md); a
repo's tab and its PRs: [note 520](../../docs/notes/520-repo-tab.panel.md). The folders and files it writes (the PR and
commit pages, the git helper's shim) are named for Agentic Works: [note
131](../../docs/notes/131-folders-under-one-name.md).
