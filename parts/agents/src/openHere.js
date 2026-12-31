'use strict';
// From a tab on another window's chat to one of this window's own, and back (note 225). Once nothing reaches the chat
// of a shared tab (sharedTabs.js), the button in its strip opens the conversation in a tab of this window's own: Open
// It Here, or Open Here Too. And where another window has the conversation of a chat of this window's own, so that
// nothing here may run on it (PerchView.claimChat), the chat says so in a note, whose button shows that window's chat
// in place of the tab: Show It Here. What was in the box goes along each time. Where that chat can't be shown here, the
// note's button is Open Here Too: after a yes, an agent may run in the tab beside the other window's.
const { isWords, isText, isFlag, isCount, isObject, areTexts, every, maybe, misfit } = require('./fits');
const { windowSaid } = require('./windowLink');

const HERE = { id: 'openHere', label: 'Open It Here' }, TOO = { id: 'openHereToo', label: 'Open Here Too' };   // the strip's buttons
const SHOW = { id: 'showHere', label: 'Show It Here' };   // the note's, or TOO
const NO_MORE = 'No other window is running this chat now. Send your message again.';
const TOO_NOW = 'This chat can run here too now. Send your message again.';

/** What a page says is in its box, and what fits each field: its words, its pictures, its files by their paths, and
 *  whether it has the keyboard. */
const BOX = { id: isCount, text: isWords, shots: every((x) => isObject(x) && isText(x.mime) && isText(x.data)), files: areTexts, caret: maybe(isFlag) };

/** What a chat says as another window has its conversation, `held` (PerchView.heldBy), and its button; none where it
 *  can't be told which window that is, as is so for a moment. */
const heldNote = ({ said, pid, can }) => ({ kind: 'note', level: 'warn', text: `This chat is running in ${said}.`, ...(pid ? { actions: [can ? SHOW : TOO] } : {}) });

/** He is asked, in the window of the click, before an agent runs on a conversation that the window `said` has open:
 *  true once he says yes. */
const agrees = async (ui, said) => !!await ui.message({ level: 'warn', modal: true, buttons: [TOO.label],
  text: `This chat is open in ${said}. Opening it here too starts a second agent on the same conversation.` });

/**
 * What those buttons do, for the shared tabs of `view`, this window's PerchView: `tabs` by their chats, and what
 * sharedTabs.js has for one. `lists()` is what the offices have said of their chats, `elsewhere(tab)` the window that
 * has its chat open by what the windows write of themselves, `sync(tab)` has it show how things stand, `boxOf` asks
 * for what is in its page's box, `open` opens one, `keep(tab, what)` puts something in its box, and `takeIn(tab, box)`
 * what was in another. `look` is after how many ms how things stand is looked at again, and `log` takes a line.
 * - openHere(tab, { anyway }): the strip's button.
 * - showHere(s, ui), openToo(s, ui): the note's, pressed in a page of chat `s`; `ui` is what a click there opens
 *   (PerchView.uiOf).
 * - boxSaid(box): the page of a chat of this window's own says what is in its box.
 */
function createOpenHere(view, { tabs, lists, elsewhere, sync, boxOf, open, keep, takeIn, look, log }) {
  let asked = { id: 0 };   // the last question for what is in the box of an own chat's page: { id, take }

  /**
   * The strip's button is pressed: the chat's conversation opens in this window, in place of the tab. `anyway`: an
   * agent may run on it in a window that this one can't join, so he is asked first. What the strip says is up to a
   * second old, and he and the page both take their time to answer. So how things stand is looked at now, and after
   * each answer: nothing opens where the tab has another button by then, or none, or he has closed it.
   */
  async function openHere(tab, { anyway }) {
    const stands = () => {
      if (tabs.get(tab.sid) !== tab) return false;
      sync(tab);
      return JSON.parse(tab.strip)?.button?.id === (anyway ? TOO : HERE).id;
    };
    if (tab.asking || !stands()) return;
    if (anyway) {
      tab.asking = true;
      const yes = await agrees(view.here, windowSaid(elsewhere(tab) || tab.record));
      tab.asking = false;
      if (!yes || !stands()) return;
    }
    boxOf(tab, (box) => { if (stands()) moveHere(tab, box, anyway); }, { waits: true });   // a page that shows the button is there to answer
  }

  /**
   * The conversation goes on in this window, with all that was in the tab's box and that waited for it, and the tab
   * closes. Where a chat has the conversation already, one of this window's own or of a window that is joined, that one
   * comes to the front and gets the box at its end: there are never two agents on one conversation unasked. Else a new
   * tab resumes it, where this one is, as a click on it in the Sessions list does. That claims the conversation as it
   * opens, unless he has said `anyway`: where another window has it after all, he is told so, and all stays as it is.
   * The tab's own chat may be in a list still that is older than the word that it was closed.
   */
  function moveHere(tab, { text, shots, files }, anyway) {
    const { kind, conversation: id, title, folder: dir } = tab.record, { viewColumn: column } = tab.panel;
    const box = { words: [text, ...tab.adds.map((x) => x.text || '')].filter((x) => x.trim()), shots: [...tab.box.shots, ...shots], files: [...files, ...tab.adds.flatMap((x) => x.files || [])] };
    const has = (row) => row.sid !== tab.sid && row.conversations.includes(`${kind}:${id}`), mine = view.owner(kind, id);
    const [there] = mine ? [] : lists().flatMap(({ end, rows }) => rows.filter(has).map((row) => ({ end, row })));
    if (there) hand(open(there.end, there.row.sid, { row: there.row, column }), box);
    else {
      const claims = !mine && !anyway, held = claims && view.claimChat({ id: tab.sid, kind, agentSessionId: id });
      if (held) { view.here.message({ level: 'warn', text: heldNote(held).text }); return; }
      const { s } = view.sessionTab(kind, id, { title, dir, column, location: 'editor' });
      if (claims) view.claimChat(s);   // by its own id from here on
      if (anyway) s.runAnyway();
      view.takeBox(s, box);
    }
    tab.panel.dispose();
  }

  /** What was in the box of another tab goes to the end of that of the shared tab `to`. */
  function hand(to, { words, shots, files }) {
    for (const text of words) keep(to, { text, how: 'line' });
    takeIn(to, { text: '', shots, files });
  }

  /**
   * The chat that has the conversation of `s` comes in place of the tab, with what was in the box there; beside it
   * where something runs or waits in the tab, which is his to end. The note is as old as it is by the time he presses
   * its button, and the page takes its time to answer: so how things stand is looked at first, and once the box is
   * there. In another window's page of the chat, that window shows the other one.
   */
  async function showHere(s, ui) {
    const held = await holderOf(s);
    if (!held?.can) { sayNow(s, ui); return; }
    if (ui !== view.here) { ui.showChat({ pid: held.pid, sid: held.sid }); return; }
    if (s.works || s.onward.state) { view.others.open(held.pid, held.sid); return; }
    const box = await boxOfOwn(s), now = view.heldElsewhere(s);
    const to = now && view.others.open(now.pid, now.sid, { column: view.panels.get(s.id)?.panel.viewColumn });
    if (!to) { sayNow(s, ui); return; }
    hand(to, { ...box, words: [box.text].filter((x) => x.trim()) });
    view.closeSession(s.id);
  }

  /**
   * Once he has said yes, an agent may run on the conversation of `s` here, beside the one of a window whose chat can't
   * be shown here. How things stand is looked at before he is asked, and again once he has answered: where the chat can
   * be shown by then, or no window has it, he is told that, and all stays as it is. His message is in the box, and is
   * his to send.
   */
  async function openToo(s, ui) {
    const stands = (held) => { const does = !!held && !held.can; if (!does) sayNow(s, ui); return does; };
    if (!s.anyway) {
      const held = await holderOf(s);
      if (!stands(held) || !await agrees(ui, held.said) || !stands(view.heldElsewhere(s))) return;
      s.runAnyway();
    }
    ui.message({ level: 'info', text: TOO_NOW });
  }

  /** The window that has the conversation of `s`, as PerchView.heldElsewhere gives it. One that isn't joined is looked
   *  at again a moment later: a connection that has just broken is there again by then. */
  async function holderOf(s) {
    const held = view.heldElsewhere(s);
    if (!held || view.others.office(held.pid)) return held;
    await new Promise((done) => { setTimeout(done, look); });
    return view.heldElsewhere(s);
  }

  /** The chat can't be shown here: he is told how things stand by now. */
  function sayNow(s, ui) {
    const held = view.heldElsewhere(s);
    if (held) s.post(heldNote(held)); else ui.message({ level: 'info', text: NO_MORE });
  }

  /**
   * What is in the box of the page of `s`, this window's own. In the side bar the page has the box of the chat in
   * front. A message that he sent is refused, and comes back there: what is on its way is waited for, and with one
   * that crossed the question the page is asked again. Where he has closed the tab nobody answers, and nothing comes
   * of it.
   */
  async function boxOfOwn(s) {
    for (;;) {
      while (s.sendWait || s.onward.settling) await Promise.allSettled([s.sendWait, s.onward.settling?.over]);
      const { backs } = s;
      view.activate(s.id);
      const box = await new Promise((take) => {
        asked = { id: asked.id + 1, take };
        view.postTo(s.id, s, { type: 'frame', giveBox: asked.id });
      });
      if (s.backs === backs && !s.sendWait) return box;
    }
  }

  function boxSaid(box) {
    const field = misfit(BOX, box);
    if (field) log(`left what is in the box of a page here: its ${field} doesn't fit`);
    else if (box.id === asked.id) asked.take(box);
  }

  return { openHere, showHere, openToo, boxSaid };
}

module.exports = { HERE, TOO, SHOW, BOX, agrees, heldNote, createOpenHere };
