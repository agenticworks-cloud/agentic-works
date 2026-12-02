# Gannet

Your GitHub repos as a tree in VS Code, the way a drive shows your files before any of them are downloaded.
Browse a repo's files without cloning it; when you want it, check it out into your workspace, and it pushes as the
account it came from.

## What you see

A cat icon in the activity bar, **Repos**, opens one sidebar with two sections: **Workspaces**, the directories you
keep checkouts in, on top, and **GitHub**, your repos grouped by owner, below.

```
REPOS                                [+ account] [⟳]
 WORKSPACES
  (unpin) ▸ (folder) /git               [🗑] [📁+]  (the unpin and 🗑 show on hover)
  (unpin) ▾ (folder) ~/isec             [🗑] [📁+]
            ▸ (cat) research      acme/research · 5 changed
              (file) notes.txt          [🗑]
          + Add Workspace…
 GITHUB
 ▾ (org) co-e                via co-sahn
   ▸ (cat) atlas           main ▾                (checked out once: its branch)
   ▸ ...                     312           (co-e's other repos, not in Recent)
 ▸ (person) co-sahn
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
  to organizations starts collapsed. **+** adds a VS Code account; **Hide Account** (right-click an account) keeps
  one out of the list and never signs anything out; **Hide Owner** (the open eye on hover, or right-click, on an organization or a `via` owner)
  keeps that owner out. Whatever you hid is listed under **Hidden**, the last row (only when something is
  hidden); the closed eye on one shows it again. The eye says what the row is, as on the PRs panel's rows.
  The accounts, and each one's recent repos and organizations, are kept on disk too, so a start draws these rows at
  once from the last fetch and fetches them again in the background, every account at once, drawing them again only if something changed.
- **Recent repos.** Under an owner come up to 10 repos: the ones you opened or checked out in Gannet first, then
  the ones checked out on this machine, most recently worked on first (the last commit, checkout, pull or staging
  in that checkout), then GitHub's recently pushed. Then **...**, the row with two cats: the rest of that owner's
  repos the account can reach, those not in Recent, and how many. When every one is in Recent, the row is not
  shown (until ⟳, after which it shows uncounted until opened, so new repos are found). The account's full list is fetched once and kept on disk, so later starts and other
  windows show it at once; the row's tooltip says when it was fetched. **⟳** marks every list stale, and the next
  opening fetches it again. To put a repo in Recent, drag it from under **...** onto its owner, or use its pin; to
  take one out, drag it onto **...**, or use its crossed-out pin. A repo taken out stays out until you open or
  check it out in Gannet again.
- **A repo's PRs.** The small window on a repo's line, on hover, opens the repo's tab in the main window. A row of
  links, **PRs** and **Commits**, has the tab's branch at its right: the PRs into it, the one changed last first,
  or its commits as GitHub has them. The branch is the one most open PRs go into until you pick another, with
  **Another branch…** for any of the repo's, and the pick is kept for the repo in
  `~/.config/agentic-works/repo-branches.json`; it never touches the folder. A click on a PR shows it,
  simplified, with **Open its chat** when the chat that made it is on this machine, and **Open on GitHub ↗**; a
  click on a commit shows its page, with its message and files. A PR's page or a commit's page is also what a chat
  is told you are looking at. The button is **PRs and Commits**, or **Commits** with the PRs part switched off.
  The design: [note 106](../../docs/notes/106-repo-panel.md) and
  [note 109](../../docs/notes/109-repo-branch-and-commits.md).
- **Checked out.** A repo checked out on this machine has a green Octocat. One checkout shows its branch, `main ▾`,
  and expands to its files on disk; several show **2 copies** and expand to one row per checkout. Hovering shows each
  checkout's path, its branch, and the account it pushes as; a repo only on GitHub says **Only on GitHub**.
- **Switching branches.** Click a checkout's branch for a list under the row: its local branches, the current one
  ticked, the one committed to last first; type to narrow them, to search origin's branches (**Fetch, then search
  again** fetches first), or to create a branch of that name. Git's error, if it refuses, shows in the list.
- **Files.** Folders have only an arrow; files have a file icon. Expanding a folder of a repo that is only on
  GitHub fetches just that folder. Files open read-only. A `.md` file opens as its rendered page, as it does from
  the Explorer; **Edit** in its tab row, or Ctrl+Shift+V (Cmd+Shift+V on a Mac), shows its text, and **Preview**
  turns it back. Files over 10 MB offer **Open on GitHub** instead.
- **Using it.** Clicking a row opens or toggles it; what is expanded is remembered across reloads. Right-click a
  row for its menu (Check Out, Check Out to…, Reveal, Add to Window, Push as This Account, Open on GitHub, Hide
  Account, Hide Owner). With the list focused, Up/Down move, Right/Left expand and collapse, Enter or Space clicks.
  While you scroll, the rows a row sits under (its owner, repo and folders, five at most) stay pinned at the top, as
  in VS Code's Explorer; clicking a pinned row scrolls to it.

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
[docs/notes/101-gannet.md](docs/notes/101-gannet.md).

Each workspace line also has a shield button (shown while the Agents part is on). It opens the workspace's
**Permissions** tab, where you switch what Claude tabs may do in that workspace's folders without asking; see
[note 108](../../docs/notes/108-permissions.md).

Each workspace is also a tree of its folders and files, closed at first: click its line to open it. A clone in it
shows with the cat, its repo and how many files are changed. Each folder opens one level at a time and at once;
the changed counts come a moment later, git being asked four repos at a time, so a folder of a hundred clones
does not wait for all of them. **Delete…** (the bin on hover, or right-click) deletes
a folder or file in it, or the workspace directory itself, which also takes it off the list; on a folder or a
workspace the bin says **Delete Recursively…**, as all that is in it goes too. It always asks first, in a box that
opens right under the line:

```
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
- Escape or **Cancel** closes the box and stops the check. After Delete, the box says it is moving it to the Trash;
  the line goes when it is done, or the box says what went wrong.

It never deletes your home folder or a folder holding it, anything outside the listed workspaces, or the folder VS
Code itself runs from; the box says so.

## New folders

For a repo that is not on GitHub yet (often a work repo that only the git admins can create), click **Create New
Local Repo Folder…** (the folder with a plus) on a workspace directory. Type a name in the box that opens under it (Enter to take it, Escape to
cancel), then pick the owner it is meant for from the list that opens in the same place; Gannet creates the folder,
adds it to the window, and shows it as a dim row first under that owner, "not on GitHub yet". A name that is
already a plain folder there is adopted, not created. Gannet never runs git in it; it only records which owner the
folder belongs to, on this machine.

Under the box, the folders already in the directory are listed, narrowed as you type; Down and Up move through
them and Enter or a click picks one. A plain folder picked goes on to the owner list, as one typed by name does; a
clone picked is put in Recent under its owner when it isn't shown there; one already under an owner needs nothing.

Drag the row onto another owner, or right-click **Move to Owner…**, to move it; right-click **Forget** drops the
row and keeps the folder. Reveal and Add to Window work on it as on a checkout. Once the folder's origin names a
repo GitHub lists, it shows as an ordinary checkout under that repo's owner. ⟳ also rescans the workspaces, so a
clone you made by hand shows up. The design: [docs/notes/101-gannet.md](docs/notes/101-gannet.md).

## Checking out

**Check Out** (the cloud icon on a repo, or right-click) clones the repo; on a repo already checked out the
cloud icon is **Check Out Another Copy**:

- with **no workspace yet**, it asks where Gannet should check out repos — `~/github` or a folder you choose — and
  adds that directory to Workspaces;
- with **one workspace**, it goes there, with no question;
- with **several**, or when the repo is **already checked out**, a quick pick chooses the workspace (the one
  holding this window's folders first, and which ones already have a copy), ending with **Other folder…** when
  there is a copy.

The folder is the first free one of `<repo>`, `<owner>-<repo>`, `<repo>-2`, `<repo>-3`, …, with no prompt, so a repo
can be checked out more than once. **Check Out to…** picks any folder for one checkout. The new folder is added to
this window unless it already sits inside one of the window's folders; no new window opens.

A checked-out repo is set up, in its own `.git/config` only, to push as the account you checked it out with:

- for a **gh** account, git asks `gh auth token --user <login>` each time, so it works from any terminal;
- for a **VS Code** account, git asks the running VS Code through a small helper; pushing from a terminal while
  VS Code is closed tells you to open VS Code, or add the account to gh.

Gannet stores no token anywhere, and changes neither gh's setup nor your machine-wide git config. Repos you cloned
yourself into a listed workspace show as checked out; **Push as This Account** sets them up the same way.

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

The design, and why it is the way it is: [docs/notes/101-gannet.md](docs/notes/101-gannet.md); a repo's tab and its
PRs: [note 106](../../docs/notes/106-repo-panel.md).
