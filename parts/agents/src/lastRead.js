'use strict';
// What a tab knows of its conversations: each as its file stood when the tab last read it, or ended a turn of its own
// there. While this window has no claim on one (chatClaims.js), another window may write in it. So once the claim is
// new, and the file isn't as the tab knew it, the tab reads the conversation again before an agent goes on with it
// (note 225, "Never two agents on one conversation"): an agent here on the old copy ends, and what the other window did
// stands in the transcript ahead of the next message. Where both had the very same chat, and the other has it no more,
// the tab reads it then (catchUp).

class LastRead {
  /**
   * @param {Session} tab
   * @param {(kind: string, id: string, was: object|undefined) => object|null} fileNow  sessionStore.recordNow's
   */
  constructor(tab, fileNow) {
    this.tab = tab; this.fileNow = fileNow;
    this.files = new Map();   // '<kind>:<id>' -> the file, as fileNow gave it; none for one that couldn't be read
    this.unsure = false;      // whether another window may have written in the tab's own since (PerchView.claimChat)
  }

  knows(kind, id) { const key = `${kind}:${id}`; this.files.set(key, this.fileNow(kind, id, this.files.get(key))); }
  /** Whether the file isn't as the tab knew it: that is said of one that it has read, and that is there. */
  differs(kind, id) {
    const key = `${kind}:${id}`, was = this.files.get(key), now = this.fileNow(kind, id, was);
    return !!now && this.files.has(key) && ['file', 'size', 'time'].some((x) => now[x] !== was?.[x]);
  }

  /** What `read` gives of a conversation. The tab knows it as it is before that: what comes meanwhile may be missed. */
  async reads(kind, id, read) {
    this.knows(kind, id);
    try { return await read(); } catch (e) { this.files.delete(`${kind}:${id}`); throw e; }
  }
  /** A turn of the tab's own is over. Where another window's may be there too, that isn't known by it. */
  ended() { const { kind, agentSessionId: id } = this.tab; if (!this.unsure) this.knows(kind, id); }
  /** `write` is this window's own doing, outside of a turn, as a name is: no news to the tab. */
  async writes(kind, id, write) {
    const news = this.differs(kind, id);
    await write();
    if (!news) this.knows(kind, id);
  }

  /** Whether the tab is to read its conversation again (again) before an agent goes on with it. */
  isOld() {
    const { kind, agentSessionId: id } = this.tab;
    this.unsure = this.unsure && this.differs(kind, id);
    return this.unsure;
  }
  /**
   * Another window had the tab's chat too, and has it no more (OtherWindows): what was said there shows here now, with
   * nothing sent for it. Not where the chat doesn't rest here, as the reading ends what runs: there his next message
   * has it read. One that he sends meanwhile goes after it.
   */
  catchUp() {
    const { tab } = this;
    if (!tab.rests() || !this.differs(tab.kind, tab.agentSessionId)) return;
    const reading = tab.sendWait = this.again();
    reading.then(() => { if (tab.sendWait === reading) tab.sendWait = null; });
  }
  /**
   * The conversation is read again, as in a tab that comes back after a reload (Session.readPast). An agent here on the
   * old copy ends first: what it still writes is read too, and what of the user's messages isn't there goes back in the
   * box. What is open in the tab stays, behind what was read, and so do the notes at its end, which say how the chat
   * goes on. Where it can't be read, all stays as it was. It never fails, as a message waits for it; and what comes to
   * the file as it is read doesn't have the message wait for another reading.
   */
  async again() {
    const { tab } = this;
    this.unsure = false;
    try { await this.anew(); } catch (e) { tab.view.trace(`tab ${tab.id.slice(0, 8)}: what is new in its conversation can't be shown: ${(e && e.message) || e}`); }
  }
  async anew() {
    const { tab } = this, { agent } = tab;
    tab.givesWay(null);
    await Promise.all([tab.goneOf(agent), tab.onward.settling?.over]);
    tab.turnLines = [];   // no turn runs
    const was = tab.history, { resumed } = tab, said = was.findLastIndex((h) => h.kind !== 'note' && h.kind !== 'tldr' && !tab.isOpen(h));
    // a card that waits for no answer is on record, as is where the tab went to the other vendor
    const stays = was.filter((h, i) => (tab.isOpen(h) ? !h.async : i > said && h !== resumed && h.level !== 'warn' && !h.vendor));
    tab.history = [];
    const read = tab.readPast(was), note = tab.resumed;
    tab.history.push(...stays);
    await read;
    if (tab.resumed === note) {
      tab.history = [...was.filter((h) => !stays.includes(h)), ...tab.history.filter((h) => h !== note)];
      return;
    }
    tab.costSoFar = null;   // it counts what the other window spent: its next turn's own cost can't be told
    if (tab.kind === 'claude') { tab.phase = null; tab.loadPhase(tab.agentSessionId); }
  }
}

module.exports = { LastRead };
