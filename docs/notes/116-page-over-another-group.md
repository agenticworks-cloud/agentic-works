# 116 — A page drawn over another group after a restart

Built, 2026-12-27, on stray-page, merged locally into main in `e04c8a07` and included in 1.1.61. After a restart with
one editor group expanded over the others, a hidden group's page was drawn over the top left corner of the expanded one.
Agentic Works now sets the groups right by itself, half a second after the page opens.

## Asked

- With a picture of a Claude tab under the corner of a Teams chat: "when i restart, the screen comes up like this"
  *(Sean, 2026-12-27)*.
- He was told the cause (below) and offered the fix, for which "yes" *(Sean, 2026-12-27)*.

## The cause

VS Code's own bug, seen in 1.148 with a small extension alone, without Agentic Works (2026-12-27).

- A double-click on a tab expands its group over the others: the installer sets that up
  ([note 810](810-install.installer.md)). VS Code writes it down when it quits, `"maximized": true` on the one group and
  `"visible": false` on the others, and brings the window back so.
- It restores the front tab of a hidden group too. When that is a page of an extension, its frame is shown without a
  look at whether the group is: at the group's corner, and at the size a frame has before anything lays it out,
  300 × 150.
- It stays there until the groups are brought back. Expanding one again then hides the page as it should, until the next
  restart.

## What was built

`src/strayPage.js`. Every page a part gets back passes through Agentic Works' own function for that (`trackSerializers`
in `src/extension.js`), so no part has anything of it. Since 2026-12-30 the script goes into the page by way of
`src/pageScript.js`, with the keyboard's ([note 150](150-window.in-front-and-keyboard.md)).

1. Before the page's own scripts goes a small one, under the same nonce. Half a second after the page opens it looks at
   the window it is in, and tells Agentic Works if that is exactly 300 × 150.
2. Agentic Works then runs `toggleMaximizeEditorGroup` twice: the groups come back, and the one is expanded again. Once
   a window is enough, however many pages say so.

The builder's calls:

- **The page's size, not the groups'.** VS Code doesn't tell an extension whether a group is expanded. To find out is to
  toggle it and compare the sizes (`parts/teams/src/editorArea.js`), which anyone with two groups side by side would see
  as a jump at each start. The page's size is wrong only when there is something to mend.
- **The group stays expanded**, as he left it.

## Seen in a window

VS Code 1.148 on a virtual display, with a home folder of its own and a small extension around `src/strayPage.js`
(2026-12-27). The pages' places and sizes were read after each start:

- quit with a group expanded, and started again, twice: the hidden group's page is gone from the corner, and the group
  still expanded;
- the same without the fix: the page is there, 300 wide, for as long as the window was watched;
- quit with two groups side by side: nothing was toggled, and both came back as they were.

## Known limits

- The page is there for about half a second first.
- Only a page of Agentic Works' own tells. When the hidden group's front tab is a picture or another extension's page,
  VS Code draws that over the corner as before.
- If VS Code changes the size of a frame that isn't laid out, nothing is mended, and nothing else changes.
