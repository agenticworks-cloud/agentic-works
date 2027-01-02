# 521 — A repo tab's branch, and its commits

A design, 2026-11-29, on the works2 branch. Sean approved it the same day, and it is built. It adds to the repo's tab
of note [520](520-repo-tab.panel.md): a branch under the tab's row of links decides which PRs (those into it) and which
commits (its own, from GitHub) the tab shows, and is kept per repo; a second link, **Commits**, lists the branch's
commits, each with a page like a PR's; and a PR's page or a commit's page is what a chat is told you are looking at,
so a chat can be asked what it is about. None of it touches the folder a repo is checked out in.

**Built on works2, 2026-11-29,** in 17 commits, 5494733 to 55bed1b, one or two for each of the build's tasks:

- the PRs part's `kestrel.repoPulls` with a `base`, and `kestrel.repoBases`: 5494733; its branch rule: 9f9d9c9;
- the Repos part's branch names and the file that keeps each repo's branch: f212977, 0d7e163;
- which branch a tab starts on and which it offers: 3283074, 6c70de0;
- the branch on the links row: 79a204b, 41e54be;
- Commits: 6082995, 48874be;
- a commit's page: c69bbcf, bc619a8;
- the repo line's button: fffb67c;
- the pages' files for the chat: ee2e566, e131b8d;
- the Agents part's repo tab: 52d8945, 55bed1b.

The last commit that still holds the build plan is 55bed1b. After it:

- the closing commit, c86da5c, deletes the plan, and this note says what was built;
- 7ebb354 names the repo tab in the Agents part's architecture note;
- the commit after 7ebb354 makes the fixes from the review of the whole branch: an empty repo reads as empty, the
  folder made for the branch file is the user's alone, and calls 39 to 42.

There is no PR: works2 was merged locally into main in `0698344b` (2026-11-29) and included in 1.1.22. The Repos part's
own README says what it does now: [README](../../parts/repos/README.md).

| | |
| --- | --- |
| [Asked](#asked) | Sean's words, in order |
| [What it is for](#why) | |
| [Goals, and what it is not](#goals) | |
| [What it stands on](#today) | The code as it was before this build |
| [The tab's branch](#branch) | |
| [The links](#links) | |
| [The PR list](#list) | |
| [Commits](#commits) | |
| [A commit's page](#commit) | |
| [What the chat is told](#chat) | |
| [After a reload](#reload) | |
| [Which part does what](#parts) | |
| [The flows](#flows) | Two diagrams |
| [The builder's calls](#calls) | Every decision here that is not Sean's, for him to check |

<a id="asked"></a>

## Asked

Sean, with a tab whose header read `/git/<repo> ▾ · main`: "there's no way to switch branch on the panel atm". Then,
in order:

1. "main, develop, master branches? bigger topic is per repo we do not know what the team considers a main branch
   is. so once you switch the branch, it should be remembered"
2. "nothing else, other than the PR list should change. and, can we also have commits? do the multiple tabs on top,
   no tab looking, use links"
3. Shown two readings, A (the folder's branch: picking one checks it out) and B (the tab's branch: picking one only
   changes what the tab shows): "A, it's the target branch that PRs are made to". A was taken then as a switch of
   the folder; items 9 to 11 set that right.
4. Asked what the tab shows once an agent has moved the folder onto a feature branch: "if the feature branch does
   not have its own PRs made from another branch, the PR list will be empty"
5. "the default branch is not the target branch for PR often at [his company]. so per repo, the last branch the user
   switched to is checked in to somewhere in filesystem", and then: "i meant, when the panel is closed and opened
   up later, the panel should be on the branch"
6. "nothing much, i just want to be able to look at commits, click on a commit to go in the the commit page just
   like PR, then, be able to ask "what's it about" on claude chat. so the commit panel should be IDE context as
   well"
7. Shown a second mockup (the commit list, a commit's page, a chat asking about it) with the guesses under
   [Commits](#commits), [A commit's page](#commit) and [What the chat is told](#chat): "looks good"
8. Asked what a repo that is not checked out should show: "huh? a repo wihtot local checkout still has multiple
   branches on github?"
9. Asked whether a switch should also fetch a branch the folder does not have yet: "switching to a different branch
   on the page should not affect what's on local file system"
10. "oh right, that's the confusion you had. the layout should not have path to local file system, then", and then:
    "or maybe just to show what local checkout are there, but, no effect on drop down"
11. "wait we can still show the file path as it opened from the github explorer, right? and the branch on the panel
    is purely to decide which PRs or commits we want to show on the panel"
12. Shown two places for the branch on today's header, A (at the right of the row of links) and B (by the repo's
    name): "A"

Asked along the way and done on the same branch, outside this design: the tab is named for the repo alone (note 520,
"The tab's name"), and **Hide Owner** in the Repos sidebar shows an open eye (the Repos part's note 510; a crossed-out
pin since 1.1.38).

<a id="why"></a>

## What it is for

Each team picks its own main line, the branch its PRs go into: main, develop, master or another. Agentic Works cannot
tell which, and GitHub's default branch is often not it *(Sean)*. Before, the tab listed every open PR of the repo, into
whatever branch. With this, the tab is about one branch, picked on the tab and kept for the repo: the PRs into it and
its commits, a commit to be read on a page and asked about in a chat. The folder the repo is checked out in plays no
part: it may be on any branch, an agent's feature branch say, and the header says which, as now.

<a id="goals"></a>

## Goals, and what it is not

**Goals:**

1. A branch on the tab decides which PRs (those into it) and which commits (its own) the tab shows, and nothing else
   *(Sean: "the branch on the panel is purely to decide which PRs or commits we want to show on the panel")*.
2. Every repo's tab has it, checked out or not, over the repo's branches on GitHub *(Sean)*.
3. It is kept per repo, in a file: a tab closed and opened again later, in any window, is on it *(Sean)*.
4. **Commits** lists the branch's commits; a click opens a commit's page, like a PR's *(Sean)*.
5. A PR's page or a commit's page is what a chat is told you are looking at *(Sean)*.

**Not:**

- Nothing is done to the folder: no checkout, no fetch, no pull *(Sean: "switching to a different branch on the page
  should not affect what's on local file system")*.
- The checkouts in the header play no part in the branch *(Sean: "no effect on drop down")*: the folder's branch is
  not offered for being the folder's, and the chooser of copies changes the header alone, as now.
- Nothing else in Agentic Works goes by the branch *(Sean: "nothing else, other than the PR list should change")*:
  not New Chat Here, not the PRs panel at the bottom, not the PRs part's rules.
- No diff in the tab. No making, renaming or deleting of branches.
- Git worktrees still get no line (note 520).

**A failure, even if it works:**

- Anything that changes the folder: its branch, its files, or what its git has fetched.
- A tab that names one branch and shows another's PRs or commits.
- A tab that opens again on another branch than the one last picked for its repo.
- A chat told of a page that is not the one shown.
- Links that look like tabs *(Sean: "no tab looking, use links")*.

<a id="today"></a>

## What it stands on

The code as it was before this build:

- **The way in** is the button on a repo's line in the Repos sidebar (note 520, "The buttons and the panel"), titled
  **PRs** and drawn while the PRs part is on, or a click on a line in the PRs panel. Note 520's rule for the button:
  its title names what the tab holds, and a tab that would hold nothing has no button.
- **The header** (`headerOf` in `parts/repos/src/repoPanel.js`): the repo's name, and on a line of its own under it
  the chosen copy's path and the branch that folder is on, read from the copy's `.git/HEAD` on each draw (`branchOf`
  in `localRepos.js`; `detached at 4e2f9a1` for a detached head), or `only on GitHub` for a repo that is not checked
  out. A repo with two or more copies has a chooser of copies in the path's place; it changes the header alone and
  is not kept.
- **The list** is the PRs part's `kestrel.repoPulls` (`REPO_PULLS_QUERY` in `parts/pull-requests/src/github.js`): the
  repo's open PRs, into any branch, at most 30, the one changed last first. **The PR page** is `kestrel.pullPage`.
- **What the tab keeps:** the account it reads with, per repo, in the window's own state, forgotten when the tab is
  closed by hand; and in the page's saved state, the repo and a PR's number, for after a reload.
- **When it is read:** when opened, on the refresh button, by the minute while in view, and 10 s on while GitHub
  works out a PR's merge state (note 520, "When it is read"). Only the latest request is drawn.
- **The Repos part** has a GitHub client of its own (`src/github.js`, REST), which reads a repo's default branch
  today.
- **What a chat is told** (`WEBVIEW_FILES` and `ideContext()` in `parts/agents/src/extension.js`): when a webview tab
  of a known kind was last in front, its extension's command names a file with what the tab shows, and each message
  carries `Active file: <path> (<label>)`, the label fixed for each kind. A Jira ticket, a Teams conversation and a
  Confluence page work this way; the repo's tab is not in the list. The command is asked when the tabs change, and
  answers for its tab while that is open and on screen. With no file named, a message carries the file last in front
  that is still on screen, if any: a text file, or one shown rendered. A repo tab that moves from its list to a page
  is no change of tab, so it would not be asked.
- **Agentic Works' own files** are kept in `~/.config/agentic-works/`: the company file, the API key.
- **Note 520 planned a row of links** under the header, `PRs   Settings`, on a repo that is checked out, and none on
  one that is not *(Sean then: "there won't be tabs as it will be only PR tab")*. Settings was its stage 2, never built:
  Permissions and Search took its place ([The links](#links)).

<a id="branch"></a>

## The tab's branch

```
 acme/widgets                                                          ⟳   Open on GitHub ↗
 /git/widgets ▾ · fix-token-cache
 ──────────────────────────────────────────────────────────────────────────────────────────
 PRs · Commits
 into develop ▾
```

- **On a line of its own under the row of links:** `into develop ▾` while the PRs are shown, `on develop ▾` while the
  commits are, at the line's left, whatever the tab's width (call 43). It sits apart from the header's second line,
  which is the folder's: here the folder is on fix-token-cache, and the tab shows develop. Until 2026-12-15 it stood
  at the row's right *(Sean, "A")*; then Sean, seeing it squeezed there in a narrow tab: "PRs or Commits, maybe it
  makes sense to show the into and the dropdown branch name as the next line?" *(built on works3, merged locally into
  main in `e1298ea1` and included in 1.1.45)*.
- **It decides which PRs and commits the tab shows, and nothing else** *(Sean)*. Picking one never touches the
  folder, and the header's line changes only as the folder does. *(Since 2026-12-24 that line also has the ↓ that pulls
  the folder's own branch, whichever the tab shows: note [510](510-repos.design.md), "The arrow that pulls".)*
- **The same on every repo,** checked out or not *(Sean)*.
- **Kept per repo** *(Sean: "per repo, the last branch the user switched to is checked in to somewhere in
  filesystem"; "when the panel is closed and opened up later, the panel should be on the branch")*: in
  `~/.config/agentic-works/repo-branches.json`, as `{"acme/widgets": "develop"}`, by the repo's name in lower case,
  written when a branch is picked and read when a tab opens *(builder's call)*. Every window and every VS Code of the
  user's reads the same file. A tab already open in another window keeps what it shows until it is opened again
  *(builder's call)*.
- **Before any pick,** the tab is on the branch most open PRs go into, and on a repo with no open PR on GitHub's
  default branch *(builder's call, as GitHub's default is often not the team's main line, Sean)*. Nothing is written
  until a branch is picked. It is settled once as the tab opens, and again after a reload, so the tab does not move
  between branches while PRs come and go. With the counts not read the tab starts on the default branch; with the
  default not read either, it names no branch, lists nothing and says why, with **Try again** *(builder's calls)*.
- **What it offers** *(builder's call)*: main, develop and master, those of them the repo has on GitHub *(Sean's
  three)*; every branch an open PR goes into, with how many, so that a team's own main line shows without being
  named; GitHub's default branch; the kept one. Last, **Another branch…** opens VS Code's quick pick over all the
  repo's branches on GitHub, to type a name into; one that cannot read them says why, and the branch stays as it
  was. The folder's branch is not offered for being the folder's *(Sean: "no effect on drop down")*.
- **A kept branch GitHub no longer has,** deleted after a release say: the tab stays on it, says "develop isn't on
  GitHub." in place of the list, and the chooser picks another. The Repos part reads that GitHub still has it when
  the tab opens, on the refresh button and with each reading of Commits *(builder's calls)*. It says so only when
  the repo itself was read in the same moment: a repo the account can't read answers "not found" for every
  branch, and then the tab gives that reason instead *(builder's call)*. Nor does it ever say so of the repo's
  default branch, which GitHub does not let anyone delete: an empty repo, with no commits yet, answers "not found"
  for every branch, its default too, and its tab says "No open PRs into main." and, on Commits, "acme/widgets has
  no commits yet." *(builder's call)*.
- **A file that cannot be read or written:** the tab works as without it, and a pick holds for that tab alone.
  Nothing is shown for it *(builder's call)*.

<a id="links"></a>

## The links

- **`PRs · Commits` at the left of the row under the header,** on every repo's tab, checked out or not *(Sean: "do
  the multiple tabs on top, no tab looking, use links")*. The one shown is plain text in bold, the other a link. No
  tab shapes, no bar under the one shown. This replaces note 520's "a repo that is not checked out has no row of
  links". Note 520's Settings never came; Permissions and Search join the row on a repo that is checked out (below).
- **On a PR's page and a commit's page** the row gives way to the page's own back link, **← PRs** or **← Commits**,
  as the PR page has now, and the branch goes with it: a page is one PR or one commit, and its own line names its
  branch *(builder's call)*.
- **The button on a repo's line** is titled **PRs and Commits**, and with the PRs part off **Commits**, drawn then
  too, the tab opening on Commits: note 520's rule that the title names what the tab holds *(builder's call)*.
- **Permissions** joins the row after Commits since 2026-12-06, on a repo with a copy here while the Agents part is
  on, and the button then says so: note [710](710-permissions.per-folder.md), [In the repo's
  tab](710-permissions.per-folder.md#repotab).
- **Search** follows it since 2026-12-09 (included in 1.1.38), on the same repos: note
  [241](241-search.across-repos.md), *Switches*. The button's title doesn't name it. While either is shown the branch's
  line is gone: they are about the copy the header names, not a branch.

<a id="list"></a>

## The PR list

- **The open PRs into the tab's branch** *(Sean)*, the one changed last first, at most 30. All else is as in note
  520: the state words, a click on a line, reading again.
- With none: "No open PRs into develop." *(builder's call; Sean: "if the feature branch does not have its own PRs
  made from another branch, the PR list will be empty")*

<a id="commits"></a>

## Commits

```
 acme/widgets                                                          ⟳   Open on GitHub ↗
 /git/widgets ▾ · fix-token-cache
 ──────────────────────────────────────────────────────────────────────────────────────────
 PRs · Commits
 on develop ▾
 Cache the token per account (#47)
 lee committed 2 hours ago                                                          4e2f9a1
 Read the gears once (#44)
 mina committed yesterday                                                           9f8e7d6
 Bump the cache size
 you committed 3 days ago                                                           5c4b3a2
 Merge branch 'main' into develop
 lee committed last week                                                            0d1e2f3
 More commits on GitHub ↗
```

- **For looking** *(Sean: "nothing much, i just want to be able to look at commits")*.
- **The branch's commits as GitHub has them,** newest first *(Sean, "looks good")*: at most 30, as the PR list, with
  a last line that opens the branch's commits on GitHub *(Sean, "looks good")*.
- **A commit as GitHub lists it** *(Sean, 2026-12-16: "the github's shape", with GitHub's own list of PRs; "looks
  good" to the mockup; built on works3, merged locally into main in `d873650e` and included in 1.1.46)*: the first line
  of the message, in bold; under it a grey line with who and when, `lee committed 2 hours ago`, and the short hash at
  its right. It is the same at every width, as a PR is in the PR list (note [520](520-repo-tab.panel.md), calls 57 to
  60). Until then a line was the short hash, the message, who and when, in columns *(Sean, "looks good")*.
- **A click anywhere on a line opens the commit's page** *(Sean: "click on a commit to go in the the commit page
  just like PR")*. To the keyboard a line is a button, as in the PR list.
- **Who:** the author's GitHub login when GitHub knows it, else the name in the commit; "you" for the account the
  tab reads with *(builder's call)*. The page's file for a chat never says "you": it writes the login as it is,
  since the chat's agent reads it, not the tab's user *(builder's call)*.
- Read again as the PR list is: when opened, on the refresh button, by the minute while in view *(builder's call)*, and
  since 2026-12-28 after a merge or an update branch made on a PR's page (note [520](520-repo-tab.panel.md#list)).

<a id="commit"></a>

## A commit's page

```
 ← Commits                                                             #47 · Open on GitHub ↗
 Cache the token per account (#47)  4e2f9a1
 lee committed to develop 2 hours ago · +84 −12 in 3 files
 ──────────────────────────────────────────────────────────────────────────────────────────
   Each account keeps its own token, read once and kept until it runs out, rather than one
   read for every call.
   src/token.js                                                                   +60 −8
   src/accounts.js                                                                +12 −4
   test/token.test.js                                                             +12 −0
```

- **Like a PR's page** *(Sean)*: it takes the list's place in the tab, and **← Commits** goes back.
- **Kept** *(Sean, "looks good")*: the first line of the message as the title, with the short hash; who committed it
  to which branch, and when; the size of the change; the rest of the message; the files, each with its counts. The
  branch is the tab's, the one the commit was opened from *(builder's call)*.
- **Left out:** the diff *(Sean, "looks good")*; comments on the commit, its parents and its signature *(builder's
  call)*.
- **`#47`,** when the commit came from a PR, opens that PR's page in the tab; **Open on GitHub ↗** opens the commit
  *(Sean, "looks good")*. The commit and the PRs it came from are two readings: a commit read without its PRs shows
  its page without `#47` *(builder's call)*.
- The message is drawn as the plain text git keeps, its line breaks kept. A commit with many files shows the first
  ones and a line saying how many more, each on GitHub *(builder's call)*.
- **Ask,** in a footer pinned to the bottom, opens the commit's own Claude chat, while the Agents part is running
  (since 1.1.31, reading **Ask** since 1.1.32: note [224](224-tab.open-chat.md)).

<a id="chat"></a>

## What the chat is told

- **A repo tab that shows a commit's page or a PR's page is what a chat's message is told you are looking at,** as
  a Jira ticket or a Confluence page is now *(Sean: "so the commit panel should be IDE context as well"; the PR's
  page too, Sean, "looks good")*. The block reads `Active file: <path> (commit)`, or `(PR)`: the label comes with the
  Repos part's answer, where today each kind has one *(builder's call)*.
- **Which repo tab:** the one last in front, while it is open and on screen, as a Jira ticket's tab is *(builder's
  call)*. A chat in the side bar or in another editor group, where Claude tabs open, has the page beside it; a chat
  tab in the repo tab's own group hides it, and its messages then name no page, as with a Jira ticket today.
- **The Repos part writes what the page shows into a file** and names it through a command; the Agents part's list
  of webview tabs gets the repo's tab. For a commit: the repo, the hash, its address on GitHub, who and when, the
  branch, the message, the files with their counts, its PR. For a PR: what its page shows, written from the page the
  tab drew, so the PRs part is not asked again. That is a line for each thing the page shows, the checks, the
  reviewers and who merged it among them, and the count of earlier comments when the timeline is cut. The agent
  reads the diff itself when it needs it *(Sean, "looks good")*.
- **A move within the tab counts:** from the list to a page, from one page to another, and back. No tab changes
  then, so the Repos part tells the Agents part, which asks again as it does when the tabs change *(builder's
  call)*. Leaving a page drops its file at once, while the next view is still being read, so a message sent in
  between names no page *(builder's call)*.
- **An answer for a page already left** (← Commits, or another commit clicked) is dropped as the tab drops it now:
  not drawn, no file, no word to the Agents part *(builder's call)*.
- **The lists are not told** *(builder's call)*: only a page is one thing to ask about. A message with no page to
  name, the list in front, a page still being read or a file that could not be written, is told what it would be
  with any other tab in front: the file last in front that is still on screen, if any, and never a page that is not
  the one shown *(builder's call)*.
- **A path with a control character is never named to a chat.** The path goes into the chat's message inside
  `<ide_context>`, so an answer's path counts only when it is a non-empty string with none of `\x00`–`\x1f` and
  `\x7f`, as the label is checked *(builder's call)*.
- **Two repo tabs on pages,** in two groups: the one last in front counts, as among the other tabs a chat is told of
  *(builder's call)*.
- The files are kept under `~/.cache/agentic-works/copies/repos/` (an older version keeps them in
  `~/.cache/agentic-works/repo-pages/`), readable by the user alone, one per page, written again each time the page is
  read *(builder's calls)*. Since 1.1.42 what looks like a secret is hidden in them, and a page's file is deleted once
  no tab that has shown it is open, in any window: note [721](721-secrets.copies.md).
- **Two copies beside them, for the agents' skill** *(note 250)*: `current-pr.md` and `current-commit.md` at the top
  of `~/.cache/agentic-works/` (an older version's are in its `repo-pages/`), the page file of the PR or the commit in
  front, with a last `#` line `# Brought to the front: <UTC time>` after the title, so an agent can tell the newest
  of the six "current" copies. A page is brought to the front when its tab is made active (even when its page was
  already on screen in another editor group), when the page in front of the tab changes, when the window gets its focus
  back with that tab the active editor, and when a page the user picked arrives in the tab in front, though it is the
  page already shown. It is copied then only when the window has the focus, the tab was made active, or the user picked
  that page: the tab's own PR or commit link, or a command that opens the tab on a PR. VS Code makes a tab active only
  for the user's own move, so a tab made active is copied whatever focus the window reports, and one made active before
  its page is there picks that page; a tab restored or created active isn't made active *(my call, from the final
  review: a tab made active in a window reporting no focus wasn't copied)*. A pick is tied to the page it asked for,
  and is dropped when the tab moves to another page; the copy that the picked page's arrival makes spends it, and a
  copy that cannot be written leaves it *(my call)*. A page back after a read or a page file's write that failed, with
  the tab still on the same page, is not brought to the front: its copy keeps its time *(my call)*. A page read again
  keeps the copy's time, when the copy holds the same page: the first line's `# PR #12 in owner/repo:` (or
  `# Commit abc1234 in owner/repo:`) matches, so a retitled PR is still the same page *(my call)*. Another page's copy,
  perhaps made by another window, is left as it is. A copy that cannot be read from the page file is not made, and the
  old one stays *(my call)*.
- **Closing a tab keeps the copies; switching the part off removes both,** and none is written after that, however the
  other tabs are closed or brought in front *(my call)*.

<a id="reload"></a>

## After a reload

- The tab comes back on what it showed: the PR list, a PR, Commits or a commit *(builder's call)*. The page keeps
  which, and the PR's number or the commit's hash, each checked to be just that when it comes back, as the repo and
  the number are now. Since 2026-12-06 it comes back on Permissions too, for the copy it showed (note 710, [In the
  repo's tab](710-permissions.per-folder.md#repotab)), and since 2026-12-09 on Search, likewise.
- Its branch is the one the file keeps for the repo, or with none, the one a tab starts on before any pick, settled
  again then.
- After VS Code's **Restart Extensions** it comes back in the same way, by itself, since 2027-01-01: note 520, [After
  the extensions restart](520-repo-tab.panel.md#restarted).

<a id="parts"></a>

## Which part does what

| What | Part |
| --- | --- |
| The branch on the tab and the file it is kept in, the links and the repo line's button, Commits and a commit's page, the files for the chat | Repos |
| The open PRs into one branch (`kestrel.repoPulls` takes it), and which branches open PRs go into, with how many | PRs |
| The repo's tab among the webview tabs a chat is told of, its label from the answer; a command to be told that the page in front changed | Agents |

- **Read by the Repos part,** with its own GitHub client and the account the tab reads with: Commits, a commit's
  page and its PRs, which of main, develop and master the repo has, its default branch, whether it still has the
  kept branch, and the list behind **Another branch…**. So Commits work with the PRs part switched off *(builder's
  call)*.
- **A part switched off:** without the PRs part, the repo line's button is titled **Commits** and opens the tab on
  Commits; the PR list says the PRs part is not running, as now; the branch offers main, develop and master, the
  default and **Another branch…**, and starts on the default. Without the Agents part there is no chat to tell, and
  the Repos part's word to it goes nowhere.

<a id="flows"></a>

## The flows

Opening a repo's tab with no branch kept and picking one, with GitHub not answering and the file not written:

```
 You             repo tab (Repos)            repo-branches.json         PRs part                     GitHub
  |                      |                            |                     |                           |
  |-- opens the tab ---->|                            |                     |                           |
  |                      |-- acme/widgets's branch? ->|                     |                           |
  |                      |<-- none kept --------------|                     |                           |
  |                      |-- its default branch; main, develop, master? ------------------------------->|
  |                      |<-- main; of the three, main and develop -------------------------------------|
  |                      |-- where do open PRs go? ------------------------>|                           |
  |                      |                            |                     |-- open PRs -------------->|
  |                      |<-- develop 12, main 1 ---------------------------|                           |
  |                      | [none kept: where most open PRs go, develop, once per opening; no counts: main]
  |                      |-- the open PRs into develop -------------------->|                           |
  |                      |                            |                     |-- open PRs into develop ->|
  |                      |<-- them -----------------------------------------|                           |
  |<-- PRs · Commits, into develop ▾, its PRs         |                     |                           |
  |-- Another branch… -->|                            |                     |                           |
  |                      |-- all its branches --------------------------------------------------------->|
  |                      |<-- main, develop, release, … ------------------------------------------------|
  |                      | [cannot be read: the quick pick says why, and the branch stays develop]      |
  |<-- a quick pick of them                           |                     |                           |
  |-- release ---------->|                            |                     |                           |
  |                      |-- acme/widgets: release -->|                     |                           |
  |                      | [written: opened again later, in any window, on release]                     |
  |                      | [cannot be written: release for this tab alone]  |                           |
  |                      |-- the open PRs into release -------------------->|                           |
  |                      |                            |                     |-- open PRs into release ->|
  |                      |                            |                     | [GitHub cannot be read]   |
  |                      |<-- the reason -----------------------------------|                           |
  |<-- into release ▾ still; the reason, with Try again                     |                           |
  |                      | [read: into release ▾ and its PRs; on Commits, release's commits]            |
  |                      | [kept: on it at once; the Repos part reads that GitHub still has it]         |
  |                      | [the folder, its branch and its .git: neither read for this nor touched]     |
```

Opening a commit and asking about it:

```
 You           repo tab (Repos)                        GitHub                  Agents part, a Claude chat
  |                    |                                  |                                 |
  |-- Commits -------->|                                  |                                 |
  |                    |-- develop's commits ------------>|                                 |
  |                    |<-- 30, newest first -------------|                                 |
  |<-- the commits ----|                                  |                                 |
  |-- 4e2f9a1 -------->|                                  |                                 |
  |                    |-- the page in front changed -------------------------------------->|
  |                    |<-- which file? ----------------------------------------------------|
  |                    |-- none yet ------------------------------------------------------->|
  |                    | [a message sent meanwhile names no page]                           |
  |                    |-- commit 4e2f9a1 --------------->|                                 |
  |                    |<-- message, files ---------------|                                 |
  |                    |-- its PRs ---------------------->|                                 |
  |                    |<-- #47 --------------------------|                                 |
  |<-- its page -------|                                  |                                 |
  |                    | [writes its file, ~/.cache/agentic-works/copies/repos/…]           |
  |                    |-- the page in front changed -------------------------------------->|
  |                    |<-- which file? ----------------------------------------------------|
  |                    |-- the commit's file, (commit) ------------------------------------>|
  |-- to the chat, in another group ------------------------------------------------------->|
  |                    | [a change of tab: asked again; the repo tab still on screen, the same file]
  |-- "what's it about" ------------------------------------------------------------------->|
  |                    | [the chat's message carries Active file: … (commit)]               |
  |<-- the agent's answer ------------------------------------------------------------------|
  |                    | [the chat in the repo tab's own group hides it: no page named]     |
  |                    | [the commit cannot be read: the page's line for it, Try again; no file]
  |                    | [its PRs cannot be read: the page without #47]                     |
  |                    | [the answer comes after the page was left: dropped, no file, no word]
  |                    | [the file cannot be written: no page named]                        |
```

<a id="calls"></a>

## The builder's calls

Every decision here that is not Sean's, for him to check:

1. The branch is kept in `~/.config/agentic-works/repo-branches.json`, by the repo's name in lower case. A tab open in
   another window keeps what it shows until it is opened again.
2. Before any pick, a tab is on the branch most open PRs go into, or with no open PR on GitHub's default branch,
   settled once per opening; nothing is written until a pick. With the counts not read, the default; with the
   default not read either, no branch, the reason and Try again.
3. The chooser offers main, develop and master that the repo has, every branch an open PR goes into with how many,
   GitHub's default branch, the kept one, and **Another branch…**, a quick pick over all the repo's branches on
   GitHub, which says why when it cannot read them. Not the folder's branch.
4. A kept branch GitHub no longer has: the tab stays on it and says so; checked when the tab opens, on the refresh
   button and with each reading of Commits.
5. A file that cannot be read or written: the tab works without it, a pick holds for that tab alone, nothing shown.
6. The repo line's button is titled **PRs and Commits**, and with the PRs part off **Commits**, drawn then too and
   opening the tab on Commits.
7. On a page, the row of links, and the branch with it, gives way to the back link.
8. "No open PRs into …" and "… isn't on GitHub." for the empty cases.
9. Who, on a commit: the GitHub login, else the name in the commit, never "ghost"; "you" for the tab's account. The
   page's file for the chat writes the login as it is, never "you".
10. Commits are read again as the PR list is.
11. A commit's page leaves out comments, parents and the signature; a long list of files is cut, with a count; its
    branch is the tab's; a commit read without its PRs has no `#47`.
12. The chat: the lists are not told; the repo tab last in front, while on screen, counts, as a Jira ticket's does;
    the Repos part tells the Agents part each time the page in front changes; leaving a page drops its file at once;
    an answer for a page already left is dropped; a message with no page to name is told what it would be with any
    other tab in front; the label, `(commit)` or `(PR)`, comes with the answer; a PR's file is written from the page
    the tab drew; the files are kept under `~/.cache/agentic-works/copies/repos/`, readable by the user alone, written
    again with each reading.
13. After a reload the tab comes back on the same list or page, on the branch the file keeps.
14. Commits, a commit's page and the repo's branches are read by the Repos part, so Commits work with the PRs part
    off.

Made while planning the build, for the same check:

15. **What a branch name is:** one git allows. That means:
    - 1 to 255 characters;
    - no space (the ASCII one; other whitespace is allowed, as git allows it), no control character, and none of
      `~ ^ : ? * [ \`;
    - no `..`, `@{` or `//`;
    - not beginning with `-` or `/`;
    - no part beginning with `.` or ending with `.lock`;
    - not ending with `/` or `.`.

    Anything else is no branch, whether it comes from the file, from GitHub or from the page. The page can pick only a
    branch the tab offered.
16. **The file:**
    - It is a JSON object of each repo's name, in lower case, to its branch.
    - It is written whole to a temporary file, which is then renamed over the old one. Only the user can read it.
    - A key in another case is still that repo's, and an entry that is no branch is passed over.
    - A file that is there but is not a JSON object keeps nothing, and it is never written over.
17. **Counting where open PRs go:**
    - The count is over the 100 most recently updated open PRs (call 40).
    - A tie goes to GitHub's default branch, then to the name that comes first in order.
    - With the PRs part switched off, nothing is counted and nothing is waited for.
    - After a reload, the tab waits for the PRs part to start, as its PR list does. Both waits share the one wait.
18. **The chooser:**
    - **Its order:**
      1. main, develop and master, those of them GitHub has;
      2. the other branches open PRs go into, the most first;
      3. the default branch;
      4. the kept branch;
      5. the branch shown.

      Each branch comes once.
    - **How each reads:** the branch shown reads as its name alone. The others read as `develop · 12 PRs` (or
      `1 PR`), or as the name alone when no open PR goes into them.
    - **Another branch…** comes last. After it, the chooser shows the tab's branch again.
    - **Its quick pick** is headed "Which branch of acme/widgets?" and shows as busy while GitHub is read. It offers
      at most 1000 branches, in GitHub's order.
    - **When the branches can't be read,** the quick pick has one line, "Couldn't read acme/widgets's branches", with
      the reason. Picking it changes nothing.
19. **When a branch isn't on GitHub:** only when GitHub says so, either that it has no branch by that name or that the
    branch was renamed, and only when the repo itself was read in the same moment. A reading that fails says nothing
    about it, and a repo the account can't read gives its own reason, not "isn't on GitHub." Nor is the repo's
    default branch ever said not to be on GitHub (call 39). Commits are read the same way. A pick reads again which
    branches GitHub has, as the refresh button does.
20. **Commits:**
    - 30 lines, newest first, as GitHub gives them.
    - When GitHub gave 30, a last line, **More commits on GitHub ↗**, opens the branch's commits there.
    - With none: "No commits on develop."
    - A line's time is when the commit was committed. Who it names is the author.
21. **A commit's page:**
    - **The files** are those GitHub lists on its first page, at most 300. The first 50 are shown, then "and 12 more
      files on GitHub ↗", the number being the files GitHub listed less those shown.
    - **The size:** when GitHub has more pages of files, it reads "300+ files", and the last line "and 250+ more files
      on GitHub ↗" (call 41).
    - **Its PR:** of the PRs GitHub links to the commit, the merged one into the tab's branch; failing that, the first
      merged one; with none merged, there is no `#47`. For a commit off its default branch, GitHub links open PRs
      too, a release PR say. An open PR is never taken for the commit's own.
22. **What the tab says when the Repos part can't read GitHub:**
    - not signed in: "This tab reads GitHub with gh. Sign in with `gh auth login` as lee."
    - behind SSO: "acme needs SSO authorization.", with GitHub's link.
    - out of requests: "GitHub's limit is used up; it resets at 3:45 PM.", or "…; try again later." when GitHub gives
      no time.
    - an empty repo: "acme/widgets has no commits yet.", on Commits, while its PR list says "No open PRs into main.";
      neither says that its branch isn't on GitHub (call 39).
    - not found: "GitHub has no acme/widgets that lee can read."
    - anything else: GitHub's own words.

    With no branch, the reason given is the one from reading the default branch.
23. **What the page keeps for after a reload:** the repo, plus at most one of these: a PR's number, `view:
    'commits'`, or a commit's hash (7 to 40 of 0-9 and a-f). Anything else closes the tab, as a bad number does now.
    *(Since then also `view: 'permissions'` or `view: 'search'`, each with its copy's path in `copy`. Since 2027-01-01
    the host makes these words and keeps them as well, and the page saves what it is given: note 520, [After the
    extensions restart](520-repo-tab.panel.md#restarted).)*
24. **The pages' files:**
    - **Where:** `~/.cache/agentic-works/copies/repos/<owner>/<name>/commit-<first 12 of the hash>.md`, and
      `…/pr-<number>.md` for a PR. The owner and the name are in lower case.
    - **Who can read them:** the folders are 0700 and the files 0600.
    - **How they are written:** each goes to a temporary file, which is then renamed over the old one. A name that
      would land outside the folder is refused.
    - **What they hold:** Markdown. A title line, then a line for each thing the page shows. Then, for a commit, the
      message and the files, with "and N more files" when the page cuts them. For a PR, a line each for its address,
      state, author, size and commits, and for its checks, its reviewers and who merged it, each when the page shows
      it, and "N earlier comments on GitHub" when the timeline is cut; then the description and comments, as the
      cleaned HTML the tab drew. The author is written as the login, never "you".
25. **The chat:**
    - The label is the one in the Repos part's answer when that is 1 to 40 letters and spaces. Otherwise it is the
      repo tab's own label, "GitHub page".
    - The Repos part tells the Agents part (`perch.frontChanged`) whenever its answer would change, including when
      another repo tab comes in front.

Made during the build, for the same check:

26. **The branch rule is written twice,** in the Repos part (`branchStore.js`) and in the PRs part (`repoView.js`),
    the same rule each time, each copy's comment naming the other. The parts share no code. The cost is two copies
    to keep in step.
27. **The Repos part's files go under the `home` its activation is given,** which is the user's home by default:
    `.config/agentic-works/repo-branches.json` and `.cache/agentic-works`. Its tests pass a home of their
    own and so never touch the real one.
28. **A pick draws "reading…" at once,** with the new branch in the chooser, before it reads. Otherwise the old
    branch's list would stand under the new branch's name, which is this note's failure "a tab that names one branch
    and shows another's PRs". The cost is a brief "reading…" on each pick. Since 2026-12-15 the list kept for the new
    branch, when there is one, stands in its place, with when it was read (note 520, [The PR
    list](520-repo-tab.panel.md#list)); never the old branch's.
29. **On a commit's page, "and N more files" counts the files GitHub listed less those drawn.** The page is cut at
    50, so with 62 listed it reads 12.
30. **"No space" in a branch name is the ASCII space,** as in git's own check. A tab, a newline and the like are
    already control characters. Other Unicode whitespace is allowed, a no-break space say, since git and GitHub
    accept it. Both copies agree. The cost is that a name with such a space can be kept and picked.
31. **A branch counts as missing only when the repo was read in the same moment.** GitHub answers "not found" for
    any branch of a repo the account can't read, and kept branches are per repo, not per account. Without this, a
    kept branch of a repo no longer readable would say "develop isn't on GitHub." where the PR or commit reading
    has the real reason. A branch other than the default that is gone from a readable repo is still reported; the
    default never counts as missing, since an empty repo answers "not found" for it too (call 39).
32. **A pick, from the chooser or from the quick pick, adds its name to the chooser's options before the tab draws.**
    A quick pick can name a branch the chooser doesn't list, and a select with no matching option shows its first
    one, which names another branch. The next drawing would include it anyway, so there is no cost.
33. **Commits read the repo beside the branch and the list,** for call 31's rule. They say "isn't on GitHub." only
    when GitHub has no such branch, the repo was read, and the list did not fail for the repo being empty: an empty
    repo's list gives "acme/widgets has no commits yet." first (call 39). Otherwise a failed list gives its reason in
    the words of call 22. This matters more with the PRs part off, when a tab opens on Commits. The cost is one more
    GitHub request for each reading of Commits.
34. **The tab hands GitHub addresses to VS Code's `openExternal` as strings,** where the rest of the part passes a
    `Uri`. A `Uri` is encoded again, which breaks `=`, `&`, `+` and `#` in the PRs search address and in branch
    names; VS Code 1.148.0 keeps a string as given. The cost, if a later VS Code refused strings, is links that
    fail, which the tests' stubs would not show.
35. **A tab that never settled its branch settles on its next reading,** even one nobody asked for. A first reading
    cut short by a pick or a move would otherwise leave the tab with no branch for good. The cost is one more
    settling on some later reading. Since 2026-12-28 a ⟳ or a pick that is cut short, by a PR opened or a merge just
    over (note [520](520-repo-tab.panel.md#list)), leaves its settling to the next list or Commits, which is then not
    drawn from memory. A PR's or a commit's page opened meanwhile is of no branch, and doesn't wait for it. Before, the
    tab could go on listing a branch that GitHub no longer had, with the chooser's counts as they were, until the next
    ⟳.
36. **A commit names its author** by GitHub login, or "you" for the tab's account, and otherwise by the name in the
    commit, never "ghost". A commit with no login is one by an email not linked to GitHub, not by a deleted user. This
    holds for the Commits lines, the commit's page and the page's file, whose By line writes the login as it is,
    never "you", since the chat's agent reads it. PR lines are as before. The cost is that a commit by a deleted
    account shows its git name.
37. **An answer's path is used only when it is a non-empty string with no control character** (`\x00`–`\x1f`,
    `\x7f`), whatever the kind of tab. The path goes into the agent's message inside `<ide_context>`, where one with
    a line break and a closing tag could put in text of its own; it is the reason the label is checked too. The
    existing kinds' paths were not checked before. The cost is that a file whose path has a control character is
    not named to a chat, and no real path has one.
38. **A PR's file has a line for each thing its page shows,** as call 24 says, and not only five. Besides the
    address, state, author, size and commits, that is the checks, the reviewers and who merged it, each when the
    page shows it, and "N earlier comments on GitHub" when the timeline is cut. Without the count, an agent reading
    the file would take a cut timeline for the whole one. The cost is a few more lines in each PR's file.

Made in the review of the whole branch, for the same check:

39. **An empty repo reads as empty, never as a missing branch.** GitHub reads a repo with no commits, and gives its
    default branch, but answers "not found" for every branch and "Git Repository is empty." for its commits. So the
    default branch never counts as missing, and Commits give the list's own reason, "acme/widgets has no commits
    yet.", whatever GitHub says of the branch; the PR list says "No open PRs into main." Call 22's words were
    written for this case. Without this, a new repo would read as though its branch was deleted, and the tab would
    say one thing as it opens and another on a refresh. The cost is that a readable repo whose default branch is
    gone for some other reason does not say it "isn't on GitHub"; but GitHub does not let anyone delete the default
    branch, and a renamed one changes what GitHub gives as the default.
40. **Where open PRs go is counted over the 100 most recently updated open PRs,** as the PRs part's query orders
    them; this note, the PRs part's note and its code's comments called them the newest before. The count follows
    the PRs people are working on: the words were wrong, not the code. The cost, on a repo with more than 100 open
    PRs, is that the counts come from the PRs updated last, not those opened last.
41. **With more than one page of files on GitHub, a commit's page ends "and 250+ more files on GitHub ↗",** and its
    file "and 250+ more files on GitHub", as the size reads "300+ files". "and 250 more" would undercount whenever
    GitHub has more than 300. A commit with one page of files still reads "and 12 more files on GitHub ↗". The cost
    is one character of copy.
42. **The branch chooser stays a native select that picks on `change`.** In Chromium, Up and Down on a closed select
    fire `change`, so each press picks a branch, and the drawing that follows drops the focus. Opening the list
    first, with Alt+Down or Space, browses without picking. That is the native control's own way; a pick put off
    until the list closes, or a control of our own, is beyond this build and could break picking with the mouse. The
    cost is that a keyboard user arrowing through the closed chooser picks each branch in turn and loses the focus
    after the first, and that arrowing onto **Another branch…** opens its quick pick.

Made on 2026-12-15, moving the branch under the row:

43. **The branch's line stands under the row of links at every width, at its left.** Sean asked for it from a
    narrow tab. Moving it there only when the row runs out of room would put the chooser in two places, by the tab's
    width; the header's path and branch have had a line of their own at every width since 2026-11-29 (Sean: side by
    side "looks very cramped"). The cost is one more line above the list on a wide tab.
