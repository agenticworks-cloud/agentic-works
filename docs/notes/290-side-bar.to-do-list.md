# 290 — The Agentic Development side bar: a to-do list at its top

Back to [200](200-agents.md). How to use it is in the
[README](../../parts/agents/README.md#to-dos-at-the-top-of-the-side-bar).

A design, 2026-12-31, from a conversation with Sean on works5. What he said is marked *(Sean)*; what I proposed and he
said "yes" to, *(Sean, to my proposal)*; what I decided at the build, *(my call)*, for him to check.

Built on todo-list, from local main at `7c2b2d09f`, merged locally into main in `a2e67728` and included in 1.1.63.

## Why

Sean runs several tabs at once, one of which merges what the others make. "i do not want to add more works tabs when i
have something kicks in to my mind as todo. but, by the time, there's one available tab, i already forget what that was.
so the idea is a list of todo with a few words each, and a way to copy the words to clipboard. so that i can open an
idle works tab and pasted into its composer".

So it is a place to put a thought down in a second, and to take it from once a tab is free. It isn't a task manager.

## The title

The side bar reads **Agentic Development** *(Sean)*, where it read "AI: Sessions". VS Code writes a side bar's title as
its container's and its only view's, joined by a colon, but writes one alone where the two are the same. So both have
that name. The icon's tooltip says it too, and so does each text that sends you to the side bar's Rules tab.

## What it does

It is the first thing in the side bar *(Sean: "in the beginning")*, above the sessions and their tabs, also while the
side bar holds chats of its own. All of this is *(Sean, to my proposal)*:

| | |
| --- | --- |
| Add | Type a few words in the box and press Enter. The box stays ready for the next. A new one goes to the end |
| Copy | ⧉ puts the words on the clipboard. The line stays, and turns grey |
| Remove | × takes the line off. "Removed · Undo" stands in its place for a moment |
| Edit | Double-click the words. Enter or a click elsewhere keeps the new ones, Escape doesn't |
| Long words | Cut off in the list; the hover and the copy have them whole |

**One list for this computer,** the same in all of your VS Code windows and there after a restart. No agent is shown it.

**Left out:** dates, priorities, another order, sending a line straight into a tab.

At the build *(my calls)*:

- **Undo is there for eight seconds,** and for the last one removed. It puts the line back where it was, grey if it was.
- **Copy shows ✓ for a moment.** A grey line can be copied again; its words changed, it stays grey.
- **The keyboard does it all:** Tab goes from the words to ⧉ and ×, and Enter or F2 on the words edits them.
- **On a touch screen** the words wrap, as nothing there shows what is cut, and the buttons are larger.
- **A long list scrolls in itself,** so that it takes less than half of the side bar. One you add is scrolled to.
- **At most 500 characters** each, as one line of text.

## How it works

The list is a file, `~/.config/agentic-works/todo/list.json`, only for you to read. It has a folder of its own, so that
each window can follow the folder: a write replaces the file. `src/todoList.js` reads and changes it, with no VS Code
dependency.

```
 side bar's page            this window's host              list.json            another window
      | todo {do: add, text}      |                             |                      |
      |-------------------------->| read, change, write ------->|                      |
      |<--------------------------| todo {items}                |--- folder changed -->|
      |                           |                             |<------- read --------|
      | todo {do: copy, id}       |                             |                      |
      |-------------------------->| read; words to clipboard    |                      |
      |                           | mark as copied ------------>|--- folder changed -->|
      |<--------------------------| todo {items}                |                      |
      |                           |                             |                      |
      | todo {do: add, text}      |                             |                      |
      |-------------------------->| read: no list in the file   |                      |
      |<--------------------------| todo {error, back: text}    | (left as it is)      |
```

- **The page names a line by its id,** and the host copies the words that the file has. Each change is made on the file
  as it is then, so a window that is behind can't bring an old list back.
- **A file that can't be read** is said in the list's place, with its path, and is never written over. Words that
  couldn't be saved are quoted in a message and go back in the box, if it is empty. So do the new words of a line that
  another window removed meanwhile.
- **A clipboard that refuses** is said, and the line isn't marked as copied. The ✓ comes with the host's answer, once
  the words are on the clipboard.
- **Each line is changed in place,** never drawn anew. A click elsewhere ends an edit as the mouse goes down; were the
  lines drawn anew then, the button under the mouse would be gone before it is let go, and the click lost.
- **Only the side bar is sent the list or may change it,** not a chat's tab, here or in another window (`NOT_HERE` in
  `src/guestPages.js`).
- **While you edit a line,** a change from another window waits until you are done.

## Known limits

- Two windows that change the list in the same few milliseconds: the later write wins. One person doesn't do that.
- The list is per computer. A window on a remote machine has that machine's.
- With the folder `todo/` deleted while a window is open, that window shows other windows' changes only
  when its side bar comes back into view.
- Uninstalling leaves the file.
