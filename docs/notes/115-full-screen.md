# 115 — Full screen

Built, 2026-12-26, on works10, merged locally into main in `37c7925a` and included in 1.1.59. A picture's tab has the
words **Full Screen** in its tab row: the window fills the screen with that picture alone. **Exit Full Screen** in the
same place, or Esc, puts everything back.

## Asked

- Of a picture opened from a chat: "actually, is it possible to do real full screen?" *(Sean, 2026-12-26)*.
- He was told what VS Code allows (below) and offered a button on pictures, and was asked whether it was for pictures,
  any file or the chat: "picture first, later, we will work on supporting spreadsheets, so full screen mode will become
  more useful there" *(Sean, 2026-12-26)*.

## What VS Code allows

Read in VS Code 1.148's own code, and tried in a window (below).

- A page of an extension can't fill the screen by itself: VS Code gives its frame no `fullscreen` permission. Only VS
  Code's own video player has it. So it is the window that goes full screen.
- VS Code's **Zen Mode** does that, and hides the side bars, the panel and the status bar. The other editor groups stay,
  so the picture's group is expanded over them too, as a picture opened from Teams is
  ([note 310](310-teams.design.md)).
- `toggleZenMode` goes either way and doesn't say which. `exitZenMode` does nothing outside Zen Mode, so it is run
  first, and the toggle then always turns Zen Mode on. The buttons go by VS Code's own `inZenMode`.
- Zen Mode centres a lone editor in part of the screen's width (`zenMode.centerLayout`, on by default). That is switched
  off again once in, so the picture has the whole width.

## What was built

- `src/fullScreen.js`: in, out, and out by itself when the picture's tab is closed (and not only moved to another
  group). It is Agentic Works' own, in no part's switch, so it is on every picture VS Code shows, whatever opened it.
- `parts/teams/src/editorArea.js`: expanding a group and bringing the others back, taken out of Teams' `pictureTab.js`.
  There is one for the window: a picture that Teams expanded stays expanded after Exit Full Screen, and its **Close**
  ends both.
- The buttons and the key are in `agentic-works.contributes.json`.

The builder's calls:

- **Words, not icons**, as **Edit** and **Preview** are ([note 105](105-markdown.md)) and Teams' **Close** is. VS Code's
  full-screen icon is also the one on its own Unmaximize Group button, which is beside it whenever the group is
  expanded: two of the same icon. Esc is a command of its own (`escFullScreen`): VS Code writes a command's key beside
  its words, which wrapped over two lines and made the tab row taller.
- **Esc once**, as in a picture viewer; VS Code's own way out of Zen Mode is Esc twice. Only while full screen is on
  because of this button, with the picture in front, and not while the Command Palette is open.
- **The tab row stays**, with the way out in it. Someone who wants it gone sets `zenMode.showTabs` to `none`.
- His Zen Mode settings are left as they are: with `zenMode.fullScreen` off, the window keeps its size.

## A spreadsheet later

The code goes by the tab in front, not by its kind. A spreadsheet's tab needs its editor's id beside
`imagePreview.previewEditor` in the two buttons' `when`. Esc is another matter: in a grid it ends the editing of a cell,
so there it should leave full screen only when no cell is being edited.

## Seen in a window

VS Code 1.148 on a virtual display, with a home folder of its own and a small extension around `src/fullScreen.js`
(2026-12-26). The groups' places and sizes were read before and after:

- in, and out by the button, by Esc and by closing the tab: the groups, side bar and status bar came back as they were;
- a group he had expanded himself was still expanded afterwards;
- a lone picture had the whole width;
- Esc in the Command Palette closed the palette only.

## Still open

- **Not seen on a real screen, nor on a Mac or Windows.** The virtual display had no window manager, so the window
  didn't grow to the screen's edges there. Zen Mode asks for that itself.
- **Left VS Code's own way** (Zen Mode's command or its keys), the picture's group stays expanded over the others until
  the picture is closed or its tab double-clicked: VS Code tells an extension nothing of Zen Mode ending.
- **Someone who works in VS Code's centred layout** finds it off after full screen: VS Code doesn't tell an extension
  that it was on.
- A picture in a window of its own (a tab dragged out) has no Full Screen: Zen Mode is the main window's.
