'use strict';
// Every account of a tab's group is out (note 232, "When every account is out"): one wait of a tab, from its first line
// to its last. The tab is idle for the page, keeps what is typed (Session's queue), and carries on by itself as soon as
// an account has room. CarryOn begins it, for a turn that was refused or for an idle tab's message, and asks it to look
// again whenever something changed; a HandOver sees what goes out at its end through.
//
// The tab's process stays. It may be in a turn all the while: that of a message queued behind the refused one, or one
// it begins by itself as a command in the background ends. Such a turn is held back until it shows that it is answered,
// as it is likely refused too. What it did with the refused turn's messages only the conversation's file can say, once
// the process is idle; what the file lacks goes at the wait's end.
//
// A wait is kept over a reload of the window (CarryOn.keep, restore), and goes on in the next (opens). An account that
// has room by then isn't gone on with, as no tab starts by itself as a window opens: it is offered.
const { randomBytes } = require('crypto');
const { ownerRefused } = require('./claudeAgent');
const { waitLine, waitText, offeredLine, modelName } = require('./groupWords');
const { typedEntry, heldIn, notHeld, backInBox, withoutWords, PASSES } = require('./handOver');

const MOVED = 60000;       // an account back this much sooner or later than the line says is worth no other line
// a process that says nothing for so long after a refused turn counts as idle, as it may never say so; and a turn that
// began and is silent for so long is shown, or it would hold the wait unseen
const SILENT_MS = 60000;
const LOST = "The messages queued in this tab couldn't be read back.";

// what tells the state of the process, not of a turn: the tab hears it at once
const STATES = new Set([...PASSES, 'model', 'mode', 'fast', 'context', 'commands', 'compacting', 'gatewayResolved', 'relay', 'usage', 'taken_back']);
// what shows that a turn is answered; a `text` behind a refusal doesn't
const ANSWERS = new Set(['delta', 'text', 'tool_start', 'tool_use', 'permission', 'question']);
const CARDS = new Set(['permission', 'question']);
// what comes in a turn only: behind the refused one, Claude Code begins the next without a word
const BEGINS = new Set([...ANSWERS, 'dequeued', 'refusal']);
// whether `ev` begins a turn where none runs. Of what an agent in the background says only a card does, as it is to be
// answered
const beginsTurn = (ev) => BEGINS.has(ev.kind) && (!ev.sub || CARDS.has(ev.kind));
// what an agent in the background said: its words and work, in no turn of the main conversation
const ofAgent = (ev) => !!ev.sub && !CARDS.has(ev.kind) && ev.kind !== 'refusal';
const refusedLimit = (ev) => ev.kind === 'limit' && ev.status === 'rejected';
// whether `turn` is one that has begun, not just the time after another
const hasBegun = (turn) => turn.begun || turn.held.some(beginsTurn);

class Waiting {
  /**
   * @param {CarryOn} onward  the tab's
   * @param {object} next  what the GroupHost chose: no account to go on with
   * @param {object} [turn]  the refused turn it is from; none for an idle tab's message:
   *   `on`: the account that refused it, `stoppedAt`: when; `carry`: whether Claude is told to carry on; `messages`:
   *   what its process was given, `first` the one that began the turn, null if none of the user's did
   */
  constructor(onward, next, { on, stoppedAt = 0, carry = false, first = null, messages = [] } = {}) {
    const { tab } = onward;
    this.onward = onward; this.tab = tab;
    this.since = this.last = tab.view.now();   // `last`: when the last message came
    this.stoppedAt = stoppedAt; this.on = on || tab.profile; this.carry = carry;
    this.next = next; this.first = first;
    this.asked = messages;       // those the file hasn't been asked for yet
    // the turn its process is in: { begun, refused, answered, shown, held }, `held` its events not shown so far; null
    // while it is idle. `begun` is false between a turn and the next, if there is one
    this.turn = null;
    this.gone = null;            // settles once the process let go is gone: till then it may write to the conversation
    this.reading = null;         // while the file is asked
    this.line = null;            // the line that stands: { nid, back, says }, as says() goes by it
    this.silent = null;          // the clock of SILENT_MS
    this.agentsWords = '';       // of the refusal of an agent in the background, if that is what was said last
    this.over = false;
    // ---- of one that a reload of the window went over
    this.opening = false;        // until its messages are shown again: till then nothing is looked at
    this.unlooked = false;       // until the first look at the accounts: one with room then is offered
    this.offered = false;        // while the tab waits for the user's yes
    this.reopened = false;       // whether `first` has a bubble as those queued have, as the conversation lacks it
    // what the user sent before that look, or while it is offered: that is their yes, and stands for the message that
    // carries on
    this.said = [];
  }
  /** Whether what ran in the background ended meanwhile, with its process. */
  get background() { return this.onward.ended; }

  trace(line) { this.tab.view.trace(`tab ${this.tab.id.slice(0, 8)}: ${line}`); }

  // ---- what its process says
  /**
   * The process is in the refused turn still, or `between` it and the next, if there is one: it hasn't said it is idle.
   */
  runs(between) { this.nextTurn({ refused: !between }); }
  nextTurn({ refused = false } = {}) {
    this.turn = { begun: false, refused, answered: false, shown: false, held: [] };
    this.listens();
  }
  /**
   * The clock on a silent process, started anew by each word of the turn it is in, till that is refused; what works in
   * the background, or tells the process's state, is no word of it. None runs in a turn that is shown, till it is
   * refused: the user sees that the tab works, and can stop it.
   */
  listens() {
    const { turn } = this;
    clearTimeout(this.silent);
    if (this.over || !turn || (turn.shown && !turn.refused)) return;
    this.silent = setTimeout(() => {
      if (this.over || this.turn !== turn) return;
      if (!turn.refused && hasBegun(turn)) {
        this.trace('a turn that its process began says nothing: it is shown');
        this.shows();
        return;
      }
      this.trace("its process hasn't said that it is idle after a turn that is over: it counts as idle");
      this.idles({ kind: 'busy', busy: false });
    }, SILENT_MS);
    if (this.silent.unref) this.silent.unref();
  }

  /** The process said something. Returns whether the tab isn't to hear it. */
  hears(ev) {
    const { tab } = this, { agent } = tab;
    if (agent && agent.ended && ev.kind === 'dequeued') return true;   // said of all that still waited there: no news
    if (STATES.has(ev.kind)) return false;
    // the words of an agent's own refusal, which come right behind it (ClaudeAgent): the wait's line says it
    const { agentsWords } = this;
    this.agentsWords = ev.kind === 'refusal' && ev.sub ? ev.words : '';
    if (agentsWords && ev.kind === 'text' && ev.sub && ev.text === agentsWords) return true;
    // a /clear queued behind the refused turn: in another conversation it can't carry on this one's
    if (ev.kind === 'session' && tab.agentSessionId && ev.id !== tab.agentSessionId) { this.elsewhere(); return true; }
    if (ownerRefused(ev)) { this.onward.hides(ev); if (this.turn) { this.turn.refused = true; this.listens(); } return true; }
    if (ev.kind === 'error') return false;
    if (ev.kind === 'busy') { if (ev.busy) this.begins(); else this.idles(ev); return true; }
    if (!this.turn && beginsTurn(ev)) this.begins();
    const { turn } = this;
    // told while it is idle: a limit is marked already, and a result is late, of a turn that counts as over
    if (!turn) { this.onward.hides(ev); return ev.kind === 'result' || refusedLimit(ev); }
    if (ev.sub && !CARDS.has(ev.kind)) return this.keeps(ev);
    // Between two turns, or behind a refusal, it may be an agent in the background, whose results and thoughts come
    // with no mark: its work, for hours maybe, is no word of a turn
    if (!turn.refused && (beginsTurn(ev) || hasBegun(turn))) this.listens();
    if (ev.kind === 'refusal') { this.refuses(); return true; }
    if (ev.kind === 'loginFailed') { tab.relogin = true; return true; }   // its process holds that login
    if (ev.kind === 'result') return this.ends(ev);
    if (CARDS.has(ev.kind) || (ANSWERS.has(ev.kind) && !turn.refused)) { turn.answered = true; this.shows(); }
    return this.keeps(ev);
  }
  // an event of the running turn: shown if that is, but for a limit, as a refusal may be behind it; else held
  keeps(ev) {
    const { turn } = this;
    if (turn.refused && !CARDS.has(ev.kind)) {
      if (ofAgent(ev)) turn.held.push(ev);
      return true;
    }
    if (turn.shown && !refusedLimit(ev)) { this.shows(); return false; }
    turn.held.push(ev);
    return true;
  }
  begins() {
    const { turn } = this;
    if (turn && (turn.begun || turn.shown)) return;
    this.nextTurn(); this.turn.begun = true;
    if (turn) this.turn.held = turn.held;   // what works in the background may have spoken before it
    if (!this.tab.busy) this.tab.turnFrom = this.tab.view.now();   // what it answers was sent now (accountSaid)
  }
  // The running turn is shown from here on, all of it, in its order: the tab works
  shows() {
    const { tab, turn } = this, { turnFrom } = tab;
    turn.shown = true;
    if (!tab.busy) { tab.post({ kind: 'busy', busy: true }); tab.turnFrom = turnFrom; }
    for (const ev of turn.held.splice(0)) { this.onward.shows(ev); tab.post(ev); }
    this.listens();
  }
  refuses() {
    const { turn, tab } = this;
    turn.refused = true; turn.held = turn.held.filter(ofAgent);
    this.listens();
    if (!turn.answered) return;
    // it had begun to answer: this is the turn to carry on
    this.carry = true; this.stoppedAt = tab.view.now(); this.on = tab.ranOn;
    tab.view.persist();
  }
  // a turn's result. The next may begin with no other word, and is held back anew
  ends(ev) {
    const { tab, turn, onward } = this;
    // one that asked no model has nothing to show, as Claude Code begins where an agent in the background ends behind a
    // refusal
    if (!turn.refused && !ev.unasked) this.shows();
    const told = turn.shown;
    this.nextTurn(); this.turn.held = turn.held;   // what an agent said, which is shown once the process is idle
    if (!told || ev.unasked) { onward.hides(ev); return true; }
    if (!turn.refused) return false;
    onward.shows(ev); tab.post(withoutWords(ev));
    return true;
  }
  idles(ev) {
    const { tab, turn } = this, { agent } = tab;
    this.turn = null;
    if (turn) this.leaves(turn);
    if (tab.busy) tab.post(ev);
    if (this.over || tab.agent !== agent) return;   // a restart that waited for this has let it go
    if (agent && agent.ended) { tab.restart(); return; }   // as the next message would; idle() is told
    this.read();
  }
  /**
   * What is held of `turn`, which says no more: what an agent said is shown, as nothing else tells it. What was said
   * after a turn, with no other behind it, too, as in any idle tab; a limit is marked already. As it is about to be
   * idle, Claude Code says of messages no turn named that one had them (`dequeued`): that alone begins none.
   */
  leaves(turn) {
    const begun = turn.refused || turn.begun || turn.held.some((x) => beginsTurn(x) && x.kind !== 'dequeued');
    for (const x of turn.held) {
      if (begun ? ofAgent(x) : x.kind !== 'dequeued' && !refusedLimit(x)) { this.onward.shows(x); this.tab.post(x); }
    }
  }
  elsewhere() {
    const { tab, turn } = this;
    this.trace('its process is in another conversation now: it is let go');
    this.turn = null;
    if (turn) this.leaves({ ...turn, begun: true });
    if (tab.busy) tab.post({ kind: 'busy', busy: false });
    tab.letGo();
  }
  /** The tab is idle. With `gone`, a promise, as its process is let go: for whatever reason, the wait goes on. */
  idle(gone) {
    const { tab, onward } = this, { agent } = tab;
    if (!gone) return;
    // Claude is told at the wait's end. What ended with a process that ended by itself wasn't ended by the move
    if (agent && (tab.background || []).length) { onward.ended = true; if (!agent.ended) onward.untold = true; }
    const { turn } = this;
    this.turn = null;
    if (turn) this.leaves({ ...turn, begun: true });
    this.gone = Promise.all([this.gone, gone]);
    this.read();
    // an account may have room already: the turn that ended may have been all that kept it. Once what let the process
    // go is through: it may have more to do in this step
    queueMicrotask(() => this.onward.look());
  }

  // ---- the messages
  // Those its process was given: `asked` until the file was read, then the ones it lacked, which stand in the tab's
  // queue with the ids they went under
  sent() { return this.tab.queue.filter((m) => m.ids); }
  /** How many messages are queued, for the page: not the one that the stopped turn began with, whose bubble isn't. */
  queued() { return [...this.asked, ...this.tab.queue].filter((m) => m !== this.first || this.reopened).length; }
  /**
   * The file is asked which of them it has. It is read once the process is idle or gone, and once more before anything
   * goes out: a process that stayed may have written since. (`then`; where another is to start, its run reads it.)
   */
  async read(then = () => this.look()) {
    const { tab, onward } = this, reading = this.reading = {}, on = () => this.reading === reading && !this.over;
    try {
      await this.gone;
      if (!on()) return;
      const { telling } = onward, tells = telling ? [{ ids: [telling] }] : [];
      const held = await heldIn(tab, [...this.asked, ...this.sent(), ...tells], onward.conversations);
      if (!on()) return;
      if (this.turn) { this.reading = null; return; }   // it works again: at its end
      if (telling) { onward.telling = ''; if (!tells.every(held)) onward.untold = true; }
      const all = [...this.asked, ...this.sent()];      // without those taken back meanwhile
      if (this.first && all.includes(this.first) && held(this.first)) this.carry = true;
      tab.turnMessages = all;                           // where what became of a message is noted
      const left = notHeld(tab, all, held);
      this.asked = []; tab.turnMessages = [];
      if (all.length) this.trace(`the conversation has ${all.filter(held).length} of the ${all.length} messages that the waiting tab's process was given`);
      this.reading = null;
      this.changes((queue) => [...left, ...queue.filter((m) => !all.includes(m))]);
      if (!this.over) then();
    } catch (e) {
      if (this.reading === reading) this.reading = null;
      this.trace(`what the waiting tab's messages came to can't be told: ${(e && e.message) || e}`);
    }
  }
  /**
   * Every change of the tab's queue in a wait: `change` is given the queue, and returns the next one. A wait that is
   * left with nothing to go out is over, without a word.
   */
  changes(change) {
    const { tab } = this;
    tab.queue = change(tab.queue);
    this.settles();
    if (!this.over) this.onward.keep();
    tab.view.sendTabs();
  }
  /** Whether there is something to wait for, and then its line, which comes behind the first message's bubble. */
  settles() {
    if (this.over || this.opening) return;
    if (!this.carry && !this.asked.length && !this.tab.queue.length) this.finish();
    else if (!this.line && this.next) this.says(this.next);
  }
  /** `message`, which the user has just sent, was queued. Where an account is offered, or may be, it is their yes. */
  typed(message) {
    this.last = this.tab.view.now();
    if (this.unlooked || this.offered) this.said.push(message);
    if (this.offered) this.resume();
  }

  // ---- over a reload of the window
  /**
   * The wait goes on in a window that opens, once `past`, the tab's transcript, is read or can't be: what the
   * conversation lacks of the messages is shown again behind it, then the line. `lost`: their file couldn't be read.
   */
  async opens(past, lost) {
    const { tab, onward } = this;
    try { await past; } catch (_) { /* the tab goes on without it */ }
    if (this.over || tab.disposed) return;
    this.trace(`it waited as its window went, with ${lost ? "messages that can't be read back" : `${this.asked.length + tab.queue.length} messages`}`);
    if (lost) tab.post({ kind: 'note', text: LOST });
    // the process that went with the window may have taken some up until the last moment
    await this.read(() => {});
    if (this.over || tab.disposed) return;
    this.opening = false;
    this.settles();
    if (this.over) return;
    this.showsAgain();
    tab.view.sendTabs();
    onward.look();
  }
  // The bubbles of the messages that came over the reload, each with its ×; one typed since has its own, behind them
  showsAgain() {
    const { tab } = this, has = new Set(tab.history.filter((h) => h.kind === 'user' && h.qid).map((h) => h.qid));
    const typed = tab.history.filter((h) => h.kind === 'user' && h.qid && h.queued);
    for (const { qid, composed } of tab.queue) if (!has.has(qid)) tab.showWaiting(qid, composed);
    this.reopened = true;
    if (!typed.length || tab.queue.every((m) => has.has(m.qid))) return;
    tab.history = [...tab.history.filter((h) => !typed.includes(h)), ...typed];
    tab.view.replay(tab);
  }
  /** What the tab keeps of the wait, beside its messages. `carry`: as it is now, where it is on its way out (run). */
  saved(carry = this.carry) {
    const { tab, onward } = this, { since, stoppedAt, on } = this, { ended, untold, telling, conversations } = onward;
    const runs = (tab.background || []).length > 0, elsewhere = conversations.some((id) => id && id !== tab.agentSessionId);
    return {
      since, stoppedAt, on, carry, background: ended || runs,
      // that ended before, and nobody is still to be told; who was told in a message that may not have got there; and
      // the conversations that may have the messages, where the tab's own isn't the only one
      ...(ended && !runs && !untold ? { told: true } : {}), ...(telling ? { telling } : {}), ...(elsewhere ? { conversations } : {}),
    };
  }

  // ---- which account
  // with work in the background of an account that has room, or is used up as the other is, the tab stays there
  choose(o) {
    const stays = (own, how) => how !== 'try' && this.onward.stays(own, how);
    return this.tab.view.profileGroups.choose(this.tab, { ...o, stays });
  }
  /**
   * Something changed, or the clock went on: whether an account can go on now. While the labels can't be read the tab
   * stays as it is, and while its process is in a turn.
   */
  look() {
    const { tab, onward } = this, { profileGroups } = tab.view;
    if (this.over || this.opening || !profileGroups.readable()) return;
    if (!profileGroups.follows(tab)) { this.cancel(); return; }
    if (this.offered && !this.said.length) return;   // till the user acts
    onward.lookAgain();
    if (this.settling()) return;
    const next = this.choose({ peek: true });
    if (onward.waitsFor(next)) this.says(next);
    else if (this.unlooked && !this.said.length) this.offers(next);
    else this.resume();
  }
  // Whether nothing can go out yet: its process is in a turn, or idle, and the file is being read. One that was let go
  // is waited for by the run that follows, as the tab works again then
  settling() { return !!this.turn || (!!this.reading && !!this.tab.agent); }
  /** The wait ends if an account can go on: that is chosen afresh. */
  resume() {
    if (this.over || this.opening || this.settling()) return;
    if (this.tab.agent && this.asked.length + this.sent().length) this.read(() => this.goes()); else this.goes();
  }
  goes() {
    const { onward } = this, next = this.choose();
    if (!next) { this.look(); return; }   // it follows no group now, or that can't be read
    if (onward.waitsFor(next)) { this.says(next); return; }
    onward.resumes(this, next);
  }
  /** The run that goes on with `next` is made (CarryOn.resumes), and has the messages from here on. */
  handsOver(next) {
    const { tab } = this, sent = this.sent();
    this.trace(`the wait is over: it goes on with ${next.to} (${next.how})`);
    this.closes();
    // those its process was given are the turn's; what was typed stays in the queue, as in any run
    tab.turnMessages = [...this.asked, ...sent];
    tab.queue = tab.queue.filter((m) => !sent.includes(m));
  }

  // ---- its line
  /**
   * The line on what is waited for: another once a different account is back first, or its time or what is wrong with
   * an account isn't as the line says. Not for the words alone, which change as a day ends. None on a login that has
   * just landed: it may be refused in a moment.
   */
  says(next) {
    const { tab, line } = this, { view } = tab;
    if (line && !this.offered && next.accounts.some((a) => a.landing)) return;
    // whatever was offered is so no more, and a message sent at it is one of those queued
    this.unlooked = this.offered = false; this.said = []; this.onward.state = 'waiting';
    const { accounts, back } = next, marks = accounts.map((a) => a.state.mark);
    const model = marks.every((m) => m && m.model) ? modelName(marks[0].model) : '';
    const says = JSON.stringify([accounts.map(({ id, state: { is, mark } }) => [id, is === 'used' ? 'out' : is, (mark && mark.code) || '']), back && back.id, model]);
    if (line && line.says === says && (!back || Math.abs(back.ends - line.back.ends) <= MOVED)) return;
    this.unsays();
    const nid = `group-${randomBytes(6).toString('hex')}`;
    this.line = { nid, says, back, accounts };
    this.onward.say({ nid, ...waitLine({ accounts, back, model, now: view.now() }) });
    view.sendTabs();
  }
  /** The window opened and `next` can go on: the tab goes on with it once the user says so (resume, typed). */
  offers(next) {
    const { tab, onward } = this, { accounts, how } = next, to = accounts.find((a) => a.id === next.to), nid = `group-${randomBytes(6).toString('hex')}`;
    this.trace(`${to.id} can go on as the window opens (${how}): that is offered`);
    this.unsays();
    this.unlooked = false; this.offered = true; onward.state = 'offered';
    this.line = { nid, says: '', back: null, accounts };
    onward.say({ nid, ...offeredLine({ to, how }) });
    tab.view.sendTabs();
  }
  // the line that stands loses its buttons, for `text`, if any
  unsays(text) {
    const { tab, line } = this;
    if (!line) return;
    const note = tab.history.find((e) => e.kind === 'note' && e.nid === line.nid);
    if (note) { delete note.actions; if (text) note.done = text; }
    tab.view.sendEvent(tab.id, { kind: 'noteDone', nid: line.nid, ...(text ? { text } : {}) });
    this.line = null;
  }
  /**
   * For the page: what the tab waits for, in a few words. null before its line. `offered`: whether it waits for a yes.
   */
  view() { const { offered } = this; return this.line && { text: waitText({ ...this.line, offered, now: this.tab.view.now() }), offered }; }

  // ---- how it ends
  closes(text) { this.over = true; clearTimeout(this.silent); this.unsays(text); this.onward.wait = null; this.onward.state = ''; }
  /** The user ends it: what is queued goes back in the box, and nothing goes out. */
  cancel() {
    this.trace('the wait is ended');
    this.onward.givenUp = { clicked: this.tab.clicked }; this.onward.calledOff = true;
    this.finish('Cancelled.');
  }
  finish(text) {
    const { tab, onward, turn } = this, { conversations } = onward, unread = this.asked.length > 0, asks = unread || this.sent().length > 0;
    const messages = [...this.asked, ...tab.queue.map((m) => (m.ids ? m : typedEntry(m)))];
    for (const m of messages) m.clicked = tab.clicked;
    this.closes(text);
    tab.queue = [];
    onward.tellWork();
    const { telling } = onward;
    onward.reset();
    if (turn) this.shows();   // its process is in one
    // that turn may have some of them: they are settled as it ends, or as a later one there goes on
    if (turn && unread) Object.assign(onward, { unsent: { messages, conversations }, telling });
    else if (asks || telling) onward.settle({ messages, conversations, gone: this.gone, telling });
    else {
      backInBox(tab, messages);
      // no process starts beside that one
      if (this.gone) onward.settle({ messages: [], conversations, gone: this.gone });
    }
    onward.keep();
    tab.takePack();
    tab.view.sendTabs();
  }
  /** The tab is closed. */
  close() { this.over = true; clearTimeout(this.silent); }
}

module.exports = { Waiting };
