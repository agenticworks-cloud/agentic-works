# 511 — Repos: changes from 2026-11-28

Built, 2026-11-28, on a branch cut from 1.1.11; released in 1.1.18. Gannet is the Repos part, `parts/repos`. Its
design, with its changes up to 0.5.7 and most of those since, is in its own note,
[docs/notes/510-repos.design.md](510-repos.design.md), and the changes made to it as a
part before this date are in note [101](101-agentic-works.md), *Follow-ups*. This note holds the changes of that day:
what was asked, what was built and why, and what is still open. Perch's are in note [215](215-agents.changes.md).

| Change | Asked *(Sean, 2026-11-28)* | Where, under `parts/repos` |
| --- | --- | --- |
| [No Reveal button on a workspace row](#reveal) | "i want to remove the reveal icons from gannet workspace lines" | `workspacesHtml` in `media/page.js`, `src/sidebar.js` |
| [The new-folder button says what the folder is for](#new-folder) | "maybe Create New Local Repo Folder?" | `media/page.js`, `package.json` |
| [Workspaces and GitHub are two sections](#sections) | "is not obvious as a different section" | `src/page.js`, `media/page.js` |
| [A smaller cat in the activity bar](#cat) | "can we make it a little smaller?" | `media/cat.svg` |
| [Sticky scroll](#sticky-scroll) | "can we make the parent tree structure follow like what vscode file explorer does?" | `stickyChain` in `media/page.js`, `#sticky` in `src/page.js` |
| [**...** in place of All repos](#dots) | "can we do "..." instead of All repos" | `treeItem` in `src/tree.js` |

The panel after the first three and the last (as it is now: [README](../../parts/repos/README.md#what-you-see)):

```
REPOS                                [+ account] [⟳]
 WORKSPACES
  (folder) /git                         [📁+] [✕]    (✕ shows on hover)
  (folder) ~/github                     [📁+] [✕]
  + Add Workspace…
 GITHUB
 ▾ (org) contoso             via contoso-sean
   ▸ (cat) atlas           ~
   ▸ ...                     312           (all of contoso's repos)
 ▸ (person) seanahn
```

<a id="reveal"></a>

## No Reveal button on a workspace row

**Asked.** "i want to remove the reveal icons from gannet workspace lines" *(Sean)*.

**What was built.** The hover button that showed a workspace directory in the Explorer, or in the file manager, is
gone from the workspace rows. Hovering a row now shows only **Remove from List**. The page no longer sends `reveal`,
and the host no longer works out which rows could have one: `workspaceItems` in `src/sidebar.js` carries no `reveal`
flag, and `canReveal` is gone from `src/extension.js`.

**What stays.** A checkout's **Reveal**, in its row's menu, as before. The command `gannet.revealWorkspace` is still
registered, off the palette, with nothing in the panel that calls it ([still open](#open)).

<a id="new-folder"></a>

## The new-folder button says what the folder is for

**Asked.** The button's tooltip said **New Folder…**: "can we make it more obvious that it's creating a new folder
with the intention of making it a git local repo, in the tooltip? maybe Create New Local Repo Folder?" *(Sean)*.

**What was built.** The button that is always shown on a workspace row has the tooltip **Create New Local Repo
Folder…**, Sean's words. The command behind it, `gannet.newFolder`, has the same title, in
`parts/repos/package.json` and so in the root `package.json`, which is built from it. What the button does is as it
was: gannet's note, *New folders not on GitHub yet (0.5.0)*.

<a id="sections"></a>

## Workspaces and GitHub are two sections

**Asked.** With the Reveal button gone, the workspace part of the panel "is not obvious as a different section. make
it look better and also fix the new folder icon, it looks ugly" *(Sean, with a screenshot)*.

**What was built.**

- Two section headers, **Workspaces** over the directories and **GitHub** over the owners, drawn as VS Code draws a
  view's header: 22 px high, small bold capitals, the theme's `sideBarSectionHeader` colours, a line above the
  second. They replace the thin rule that separated the two (`.sec` in `src/page.js`). Since 2026-12-28 both start at
  the search box's edge, 8 px in, and so does an empty **Needs you** above them *(Sean: "workspaces and github lines
  can be aligned to left, right?")*; until then at 12 px, further in than the box and the words under it. The rows
  under them stay where they were *(my call)*. Branch `repos-headings`, from local main at `cfc5408c`, merged locally
  into main in `3de67191` and included in 1.1.62.
- Each workspace row leads with a folder icon, dimmed on a **Missing** one, so it reads as a folder and not as a row
  of the tree. *(Since 1.1.21 **Remove from List** leads it, and since 2026-12-01 an arrow comes before the folder,
  which opens the workspace's tree: [note 510](510-repos.design.md#a-workspaces-tree-and-delete-05x))*
- The new-folder button is VS Code's own `new-folder` icon, in place of a hand-drawn one, and the folder icon is its
  `folder`. Both are copied from `@vscode/codicons` (CC BY 4.0, credited in the code), as the cat is.

*(builder's calls: the two header words, a folder icon on each row, VS Code's own icons)*

<a id="cat"></a>

## A smaller cat in the activity bar

**Asked.** "the gannet icon on activity bar, can we make it a little smaller?" *(Sean)*.

**What was built.** `media/cat.svg` has a margin around the cat: its `viewBox` went from `0 0 24 24` to
`-2 -2 28 28`, so the cat is drawn at 24 of the icon's 28 units across, about 86% of what it was. The shape is
unchanged: codicon `github-alt` without its circle. *(builder's call on the size; `-3 -3 30 30` would make it 80%)*

<a id="sticky-scroll"></a>

## Sticky scroll

**Asked.** "gannet, when scrolling, can we make the parent tree structure follow like what vscode file explorer
does?" *(Sean)*.

**What was built.** While the tree is scrolled, the parents of the row at the top (its owner, the repo, the folders
above it) stay pinned at the top of the panel, each let go once the rows under it have scrolled past, as in VS
Code's Explorer.

- At most five rows are pinned, the outermost kept.
- A few pixels of scroll pin the whole open chain at once, as in the Explorer: each open parent slides under the
  ones already pinned.
- A pinned row has no hover buttons, and is neither dragged nor dropped on. Its right-click menu is the row's own.
- Clicking a pinned row scrolls the tree to that row, put where it was pinned, and focuses it.
- The pinned rows are a strip of no height over the tree, so the tree does not move as they come and go.
- The panel scrolls as one page, the Workspaces section with it; pinning starts when the tree's own top passes the
  top of the panel. *(Since 1.1.35 all of it scrolls under the file search's box, which stays in place:
  [note 510](510-repos.design.md#file-search-05x))*

**How.** `stickyChain(list, offset, h, max = 5)` in `media/page.js` takes the rows on screen, how far the tree is
scrolled and a row's height, and returns the rows to pin, outermost first: a parent is pinned while the first row
under the pinned ones is inside it. `#sticky` in `src/page.js` is the strip (`position: sticky`, no height). It is
drawn again only when the chain changes: on scroll, once a frame; on resize; and after each redraw of the tree.

*(builder's calls: five rows at most, no hover buttons on a pinned row, a click scrolls)*

<a id="dots"></a>

## **...** in place of All repos

**Asked.** "gannet, can we do "..." instead of All repos" *(Sean)*.

**What was built.** The last row under an owner, the one that opens every repo of that owner the account can reach,
reads **...** where it read **All repos**. It is the label alone that changed: the row keeps its two cats, its
count and its place, and a click on it and a drag onto it do what they did. *(Since 2026-12-01, in 1.1.29, it holds
and counts only the owner's repos not in Recent, goes when there are none, and its tooltip says that and not "All
repos": [note 510](510-repos.design.md#the-tree-is-grouped-by-owner))*

- **Three full stops, as Sean typed them**, and not the one-character ellipsis that **Add Workspace…** ends with.
  *(builder's call; the label is one string in `treeItem`)*
- **The tooltip names the row**, since the row no longer does: "All repos: every repo of this owner the account can
  reach", and under it, once the list is kept, "Fetched (when) — ⟳ fetches again", which was the whole tooltip
  before. *(builder's call)*
- **"All repos" is still the row's name** in gannet's note and in the code's comments. The page goes by the row's id
  (`…/all`) and context value (`group-all`), not by its label, so nothing else had to change.

<a id="open"></a>

## Still open

| | |
| --- | --- |
| **None of it has run in a VS Code window** | The tests are on the page's functions and its HTML. Sticky scroll was also tried by running the page's own script in a browser and scrolling it. The pictures Sean was offered, of the panel and of the cat, were drawn outside VS Code. *(In part since: the folder icon and the new-folder button were measured in a throwaway VS Code 1.148 for 1.1.22 (note [101](101-agentic-works.md), "A workspace line's icons, smaller and level"), and Sean's words of 2026-12-01 on the **...** row's count are about his own panel. No note says it of sticky scroll)* |
| **A row that reads only "..."** | The row's text is now three full stops and the count; "All repos" is in its tooltip, which a screen reader may or may not read. Not tried with one. Whether Sean wants the count kept beside the dots was not asked. *(The count is settled, 2026-12-01: he wants it, of the repos not in Recent ([note 510](510-repos.design.md#the-tree-is-grouped-by-owner)). The tooltip no longer says "All repos"; a screen reader is still not tried)* |
| **`gannet.revealWorkspace` has nothing that calls it** | The command is registered and kept off the palette; with the button gone, the panel never runs it. Remove it, or keep it for a menu |

## Verification

- `npm run -s check` and `npm run -s test:offline` in `parts/repos` pass (2026-11-28). `test/page.test.js` holds the
  cases for the rows, the headers, the icons, the cat and `stickyChain`; `test/sidebar.test.js` and
  `test/host.test.js` those for a panel that no longer reveals; `test/tree.test.js` and `test/rows.test.js` those
  for the row that reads **...** and its tooltip, watched to fail on the old label first.
- `node scripts/build-manifest.js --check` passes: the root `package.json` was built again for the command's new
  title.

## Where the rest is

- The design and its history: [gannet's note](510-repos.design.md), from *One sidebar, drawn
  as a webview (0.4.0)* on. It was changed only where it would otherwise be wrong: a dated line at each such place,
  with a link here.
- How to use it: [parts/repos/README.md](../../parts/repos/README.md), which describes the panel as these changes
  and the later ones left it. Its sketch also has the panel's title as it is now, **Repos**; it still said GitHub.
- A `.md` file clicked in the tree opens rendered, as one clicked in the Explorer does: note
  [105](105-markdown.md). That is a default Agentic Works gives to a setting of VS Code's, and no change under
  `parts/repos`: gannet opens a file with `vscode.open`, as before.
