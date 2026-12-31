# 150 — Whether the window is in front, and where its keyboard is

Built on the branch `window-in-front`, from local main at `e5686d9b3`, on 2026-12-30.
Merged locally into main in `3bcebcf6` and included in 1.1.63.

Agentic Works' own tabs and side bars say when they have the keyboard. With that, two things that VS Code gets wrong are
put right for every part at once: whether its window is in front, and the keyboard in a tab that opens.

## Asked

A chat's number stayed after he had visited it, and the cause was VS Code's word on its window
([note 620](620-needs-you.teams.md#a-visit-clears-the-number-and-so-does-a-click-on-it-2026-12-30)). Of what that left
over, he was told:

- while VS Code has the focus wrong, every part looks for news four times less often, and a meeting's dialog may not
  come up;
- a chat, an email or a ticket that opens in place of the last one doesn't get the keyboard until he clicks in it.

"do as you suggest" *(Sean, 2026-12-30)*: both here, and the third, "20+" on a busy chat's line, in note 620.

## The causes

Both are VS Code's own. The numbers are from 1.148.0 on Linux, a window of its own with made-up chats, emails and
tickets.

- **"Not in front", wrongly.** As the window comes to the front, VS Code looks once whether its page has the keyboard.
  If the page doesn't yet, `vscode.window.state.focused` stays false until he leaves and comes back again: after 36 of
  320 returns. It is as often wrong with the keyboard in a terminal as with it in a page.
- **"In front", wrongly:** 20 times of 320 after the window had lost the keyboard. That isn't mended here.
- **The keyboard, nowhere.** VS Code gives a new tab the keyboard at once, while its page is still on the way, and sees
  to it once more 50 ms later. A page that comes in between (36 to 42 ms, when measured) replaces the empty one that
  had the keyboard. Then nothing has it, and VS Code takes that for him having gone elsewhere. A slower page gets it.
  Of 33 items opened from a side bar, 7 heard a key. VS Code mended this in 1.150: it gives the page the keyboard once
  it is there.

## What was built

**Lines in every page** (`src/pageScript.js`). Before a page's own scripts goes a small one, under the same nonce. What
it says comes to Agentic Works alone, not to the part: a part may take a word it doesn't know for something he did in
that tab. [Note 116](116-page-over-another-group.md)'s look at a page's size goes the same way now.

**Who has the keyboard** (`src/keyboard.js`). Each page says when it has the keyboard and when it hasn't any more. As
the window comes to the front the page's own document can say no at first, just as VS Code's does, so it is asked again
a quarter of a second later.

**Whether the window is in front.** The parts ask VS Code, as before, and get a corrected answer. The window is in
front when one of these is so:

1. VS Code says it is.
2. One of Agentic Works' pages has the keyboard.
3. He has clicked or typed outside of a page (a terminal, a file, VS Code's own lists) while VS Code said "no". It tells
   of that (`window.state.active`), for 40 to 70 seconds after his last click or key. If a page then loses the keyboard,
   and not by that click, he has gone.

The third says that he was there just now, not that he still is: he may have clicked and gone. So the corrected state
has a second word, `sure`, which goes by the first two alone. What counts as read or seen goes by that: a chat in Teams,
a ticket or a page in Jira & Confluence. So does which of them was the last he looked at (`current.teams`,
`current.jira`, `current.confluence`). The rest goes by all three: how often news is looked for, a meeting's dialog, and
the PR or commit he looked at last, whose copy is made only as he comes back or clicks.

A part that asks gets the answer as it is at that moment. The parts are told of a change as well: at once when it is VS
Code's own word, and a second later when only a page or a click shows it, as the keyboard also goes from one page to the
next.

**The keyboard in a tab that he opens.** Its page says that it hasn't got it. If that is still so 75 ms later, with the
tab in front and no other of our pages having it, VS Code is asked to give it to the tab in front
(`workbench.action.focusActiveEditorGroup`), once. From VS Code 1.150 on that is left to VS Code.

**A meeting's dialog.** Agentic Works Audio shows it, an extension of its own that gets VS Code's word and not the
corrected one. Teams tells it now whether he is here, with each reminder and with each look at the answers. Audio is
1.1.2 for that. With either of the two older, it is as it was.

```
 VS Code                     A page of ours             Agentic Works                The parts
   | [he comes back to the window]                          |                           |
   |-- "not in front", wrongly ---------------------------->|                           |
   |-- the keyboard ------------>|-- I have it ------------>| asked: in front           |
   |                             |                          | [a second later, still]   |
   |                             |                          |-- the window is in front->| look for news now
   | [he goes to another program: VS Code has no more to say]                           |
   |                             |-- I lost it ------------>| asked: not in front       |

 VS Code                     The new tab's page         Agentic Works                A part
   |<----------------------------------------------------------- open this ticket ------|
   |-- the keyboard, at once --->| (still empty)            |                           |
   |-- the ticket's page ------->| [within 50 ms: the keyboard is nowhere]              |
   |                             |-- I haven't got it ----->| [75 ms later: still not]  |
   |<-- the keyboard to the tab in front -------------------|                           |
   |---------------------------->|-- I have it ------------>|                           |
```

The builder's calls:

- **In one place, for all parts.** `createWebviewPanel`, `registerWebviewViewProvider`, `state` and
  `onDidChangeWindowState` are replaced on the VS Code object that Agentic Works alone has, as the serializers are
  already (note 116). The other way is some 25 places in seven parts, and every new page would have to think of it. One
  that can't be replaced is logged and stays VS Code's own; the event is replaced only where `state` is.
- **A tab on a chat with Claude or Codex is left out of the keyboard's part.** It has a box in which Enter sends what is
  typed, and it sees to its own keyboard. No chat with people, email, ticket or page puts the keyboard in a box as it
  opens, so a key meant for somewhere else sends nothing.
- **A click counts only where VS Code said "no" as it was made.** `active` stays on for 40 to 70 seconds after his
  last click or key, so by itself it says little: he may have clicked and gone. While a long task runs in the window it
  stays on for as long as that takes, he there or not.
- **The parts aren't told when only `sure` changes.** He goes from a terminal to a page and back all day, and with each
  move every part would look for news at once.
- **From 1.150 on VS Code isn't asked for the keyboard,** by its version alone. It has its own rule then, and leaves the
  keyboard where he went in the meantime.

## Checked

VS Code 1.148.0, as on Sean's computer, and 1.151.1, each on a hidden display, with made-up services, real clicks and
real keys (2026-12-30):

- **The keyboard in what he opens:** 33 chats, emails and tickets, each from its side bar in place of the last one. A
  key reached all 33, in both versions. In 1.148.0 it had been 7.
- **VS Code's word wrong, made so on purpose,** in both versions: with the keyboard in a page the corrected word is
  right at once, and again as he leaves. In a terminal it is wrong while he only looks, and right from his first key on.
- **VS Code's word wrong by itself,** in 1.148.0 on a busy computer: after 23 of 160 returns with the keyboard in a
  page, and the corrected one after none. With it in a terminal both were wrong after 16 of 160. (On a quiet computer VS
  Code's was right each of 160 times, in both versions.)
- **He clicks in a terminal while VS Code's word is wrong, and goes to another program,** in both versions: what comes
  into the chat in front of the window stays unread until he is back in it. Before `sure`, it was marked read.
- **A meeting's dialog while VS Code's word is wrong,** in 1.148.0: it comes up as the meeting starts, and for one that
  has started without him a second after he is back. So it does with Agentic Works Audio and without it. On main, with
  it, it came up in neither case.
- **The numbers of note 620,** "20+" among them, in 1.148.0: a visit, a click on the number and a chat he opens, with VS
  Code's word right and wrong.

Not tried: a Mac.

## Known limits

- **VS Code's "in front" while he is away isn't corrected.** News is looked for as often as if he were there, and a
  message that comes into the chat in front is marked read.
- **He comes back to a file or a terminal and only reads:** where VS Code's word is wrong, it stays so until he clicks
  or types there. If he had done so already in the last minute or so, before he went or before he turned to a page, his
  next click doesn't show either, until VS Code has seen him do nothing outside of a page for 40 to 70 seconds.
- **He clicks or types in a terminal while VS Code's word is wrong, and leaves:** the window counts as in front for 40
  to 70 seconds more (longer while a notebook's cells run). News is looked for as often as if he were there, and a
  meeting's dialog can come up in that window and not in the other one of VS Code that he went to. Nothing is marked
  read or seen.
- **He works in a file or a terminal while VS Code's word is wrong:** what comes into the chat beside it stays unread
  until he goes to the chat. A ticket or a page that changes keeps its mark until he opens it again or comes back to the
  window.
- **Up to VS Code 1.149, a new tab can take the keyboard back** from a terminal, the Command Palette or another
  extension's box, when he goes there in the tab's first moments.
- **From VS Code 1.150 on, an item that he opens right before he goes to another program** has no keyboard when he is
  back, until he clicks in it: VS Code gives it only where he still is as the page comes. That is so without Agentic
  Works' part in it too.
- **A tab that VS Code brings back after a restart** and shows later, or a page it doesn't keep while hidden (Connect
  Your Tools, the PRs view), can still come up without the keyboard.
- **Other extensions' pages and tabs** are as they were.
