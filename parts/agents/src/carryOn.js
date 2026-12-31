'use strict';
// How a tab that follows a group of profiles goes from one of its accounts to another (note 232, "Which account a
// message goes to", "A limit in the middle of a turn", "Going back" and "When every account is out"). Every tab has
// one, `tab.onward`, which leaves a tab that follows no group alone. Which account has room is the GroupHost's to say;
// the move itself is the tab's (moveTo, letGo), and in the middle of a turn a HandOver sees it through. With every
// account out the tab is in a Waiting till one has room.
//
// Once a turn went on by itself, its end is looked after too: however it ends, what became of its messages is asked of
// the conversation's file where nothing else can say it (left, settle).
const { randomUUID } = require('crypto');
const { active } = require('./accountMarks');
const { ownerRefused } = require('./claudeAgent');
const { movedLine, endedLine, modelName } = require('./groupWords');
const { modelFamily } = require('./models');
const { HandOver, settleLeft, WORK_ENDED } = require('./handOver');
const { Waiting } = require('./waiting');
const Store = require('./waitStore');

// how long a wait's file stays once VS Code says that the state without the wait is stored: it says so before the disk
// has it, and killed in between it gives the older state back
const GONE_MS = 60000;
const OWN_MS = 5 * 60000;   // how long the tab itself remembers a refusal: no account is tried more often than this

// what movedLine is told of the account a tab leaves, by that account's state. With room there, it is told why the
// other comes first
const WHY = { out: 'out', used: 'out', signedOut: 'signedOut', noModel: 'noModel', refused: 'own' };

// a limit that was held back is shown ahead of the first of these
const SHOW_LIMITS = new Set(['text', 'loginFailed', 'result', 'error', 'busy', 'refusal']);

// whether something runs in the tab's background, which a move ends
const backgroundRuns = (tab) => (tab.background || []).length > 0;

// Whether the tab stays on its `own` account though another was chosen (`how`): what runs in its background would end
// with the move, or the other is no better, being used up as its own is, or refused as its own was
function stays(tab, own, how) {
  const { is } = own.state;
  return (is === 'room' && backgroundRuns(tab)) || (how === 'credit' && is === 'used') || (how === 'try' && own.ready);
}

// Whether an account whose own reason was marked as its sign-in was `seen` (GroupHost.signInNow) can be tried again by
// how that `is` now: another window's mark was taken away before its time, or a login was written, or is there again
const signedInSince = (seen, is, now) => (!!seen.mark && !is.mark && now < seen.mark.until) || is.written > seen.written || (is.ready && !seen.ready);

// a message as the file of a waiting tab has it: one that a process was given with its ids, and what went with it. Of
// the tab's `tldr` only whether it is the one that went
const toItem = ({ qid, composed, ids, carried, went, recall }, first, tldr) => ({
  qid, composed, ...(ids && ids.length ? { ids, carried: { ...carried, tldr: !!carried.tldr && went.tldr === tldr }, ...(first ? { first } : {}), ...(recall ? { recall } : {}) } : {}),
});
// and read back. What went with it is what the tab has kept: another would have ended the wait
const fromItem = ({ qid, composed, ids, carried, recall }, { handoff, tldr }) => ({
  qid: qid || randomUUID(), composed, ...(ids && ids.length ? { ids, carried: carried || {}, went: { handoff, tldr }, up: false, ...(recall ? { recall } : {}) } : {}),
});

// the numbers `names` of `more` added to those of `to`
const add = (to, more, names) => { for (const k of names) if (typeof more[k] === 'number') to[k] = (to[k] || 0) + more[k]; };

class CarryOn {
  constructor(tab) {
    this.tab = tab;
    // 'moving' from a refusal taken over, or a wait's end, until the next process has its messages; 'waiting' while
    // every account is out; 'offered' while one has room and the tab waits for the user's yes, after a reload; else ''
    this.state = '';
    this.run = null;         // the HandOver that sees to the one
    this.wait = null;        // and the Waiting to the other
    this.filed = null;       // `{ since }` of the wait that the tab's file or its state may have (keep)
    this.untaken = false;    // whether the tab's own box has what came back and no page has taken yet (boxed)
    // the last of them that was given up, `{ clicked }`, the page where the user did that (Session.at), if he did: what
    // was sent before that doesn't go after it (late)
    this.givenUp = null;
    // this tab's own marks (accountMarks.js), by the account's id. They hold whatever becomes of the window's, which a
    // reading can end: so no account is tried twice in five minutes by one tab
    this.own = new Map();
    this.away = new Set();   // the accounts it left as they couldn't be used: with room again, it is back on one of these
    // ---- of the running turn, until the tab is idle
    this.going = false;      // it went on after a refusal, or is about to
    this.conversations = []; // each conversation the tab was in since: their files say which messages were taken up
    this.stoppedAt = 0;      // when the limit came that stopped it last
    this.ended = false;      // a move in it ended work in the background
    this.untold = false;     // it did, and nobody was told of that yet: Claude is by the message that carries on
    this.telling = '';       // that message's id, till it is known whether it got there
    // the messages that go no more, though what became of them isn't settled yet, { messages, conversations }: those of
    // a turn that takes its course though the org refused it (copies), and those of a wait that the user ended
    this.unsent = null;
    this.ours = false;       // the message that carries on began what runs now
    this.limits = [];        // `limit` events held back, as a refusal may be behind them, whose line says it better
    this.parts = [];         // the results of its parts on the accounts before
    // the messages of which only the files can say whether a turn had them, { messages, conversations, gone } (leave):
    // a later run asks them, or the turn's end (settle)
    this.left = null;
    // ---- after it
    // the user ended a wait and has sent nothing since: the process stayed, and what it begins by itself, once refused,
    // is neither gone on with nor waited after
    this.calledOff = false;
    this.settling = null;    // while they are asked: { messages, conversations, telling, over }, `over` never fails
    this.unseen = [];        // the results not shown since the last that was: the next one shown has their cost (hides)
  }

  /**
   * The tab's next message is about to go. null when it can; else a promise that settles once it can go: what the turn
   * before left is where it belongs, or the tab has moved to another account of its group, and has said so if anything
   * was said in it before, and that the move ended what ran in its background.
   * @returns {Promise<void>|null}
   */
  before() {
    const { tab } = this, { profileGroups } = tab.view;
    if (tab.disposed) return null;   // closed as its message waited
    // the process that had those messages may not be gone either: none starts beside it
    if (this.settling) return this.settling.over.then(() => this.before());
    this.calledOff = false;          // from here on it is their word again
    if (tab.busy || this.wait) return null;   // the running turn's, or kept for the wait's end
    const next = profileGroups.choose(tab, { stays: (own, how) => this.stays(own, how) });
    // kept too: its line comes behind its bubble. A wait goes on by itself, so it is begun as a turn is: where another
    // window has the conversation, the message is held for that (Session.sendNow)
    if (next && next.how === 'wait') { if (!tab.takeIt()) this.waits(next); return null; }
    if (!next || !next.to || next.to === tab.profile) return null;   // its own account: it stays
    const [from, to] = [tab.profile, next.to].map((id) => next.accounts.find((a) => a.id === id)), { is, mark } = from.state;
    // none can run (`hold`): the message is held on the first, whose own note says why
    if (next.how !== 'hold' && (tab.agentSessionId || tab.periods.some((p) => p.said))) {
      const why = WHY[is] || (profileGroups.sooner(to.id, from.id) ? 'week' : this.away.has(to.id) ? 'room' : 'before');
      this.say(movedLine({ why, from, to, model: modelName(mark && mark.model), now: tab.view.now() }));
    }
    if (is !== 'room') this.away.add(from.id);
    // Claude isn't told of a move between turns
    if (backgroundRuns(tab)) tab.post({ kind: 'note', text: WORK_ENDED });
    tab.moveTo(to.id);
    return tab.letGo();
  }
  /**
   * A message that before() let go is where it goes: with its agent, back in the box, or kept for a wait. One that
   * began a wait and was nothing to send after all ends it.
   */
  sent() { if (this.wait) this.wait.settles(); }
  /** Whether the tab stays on its `own` account though another was chosen, `how` (GroupHost.choose). */
  stays(own, how) { return stays(this.tab, own, how); }
  /** A line of groupWords', as a note in the tab. */
  say({ nid, text, actions }) { this.tab.post({ kind: 'note', ...(nid ? { nid } : {}), text, ...(actions.length ? { actions } : {}) }); }

  // ---- in the middle of a turn
  /**
   * Something the tab's process says, before the tab hears it (Session.ensureAgent); what it tells of the account is
   * marked already (accountSaid). Returns whether it goes no further: a refusal that the turn goes on after, what the
   * process says while the tab moves, what the next one says of its messages as it ends, the result of a turn that
   * asked no model, and a limit held back.
   */
  takes(ev) {
    const { tab } = this, follows = () => !!tab.view.profileGroups.follows(tab), refused = ev.kind === 'refusal' && !ev.sub;
    if (refused && follows()) this.remember(ev.refusal);
    if (this.run) return this.run.hears(ev);
    if (this.wait) { if (this.wait.hears(ev)) return true; this.shows(ev); return false; }
    // where a move ended work in the background, the next process begins with a turn on that, which asks no model: its
    // result would pass for the end of the turn that goes on
    if (ev.unasked && follows()) { this.hides(ev); return true; }
    if (refused && this.goesOn(ev)) return true;
    if (this.going && ownerRefused(ev) && this.copies(ev)) return true;
    // the process it went on with has ended by itself: that a turn has all that still waited there is no news of them
    const dead = this.going && !!tab.agent && tab.agent.ended;
    if (dead && ev.kind === 'dequeued') return true;
    if (ev.kind === 'limit' && ev.status === 'rejected' && follows()) { this.limits.push(ev); return true; }
    if (SHOW_LIMITS.has(ev.kind)) for (const limit of this.limits.splice(0)) tab.post(limit);
    if (dead && ev.kind === 'busy' && !ev.busy) { this.died([ev], tab.turnMessages); return true; }
    this.shows(ev);
    return false;
  }
  /**
   * An event about to be shown. The result that ends the turn has the time, the cost and the tokens of all its parts.
   * A login refused in a turn that went on by itself puts no message back in the box: the conversation has the one that
   * it was refused to. And the turn's messages may be in each conversation the process goes into.
   */
  shows(ev) {
    if (ev.kind === 'loginFailed' && this.going) this.tab.turnText = [];
    if (ev.kind === 'session') {
      if (this.going) this.conversations.push(ev.id);
      if (this.leads(ev)) {   // the tab goes along: what the other one cost isn't this one's
        this.unseen = [];
        this.parts = this.parts.map(({ cost, costTurn, ...part }) => part);
      }
    }
    if (ev.kind !== 'result') return;
    const parts = this.parts.splice(0), unseen = this.unseen.splice(0);
    // a chat's first result gives no cost of its turn (ClaudeAgent): the sum of the others' would pass for the whole
    const lacks = [...parts, ...unseen, ev].some((x) => typeof x.cost === 'number' && typeof x.costTurn !== 'number');
    for (const x of unseen) add(ev, x, ['costTurn']);
    // the session's cost only grows, and one not shown may have come after this one
    if (typeof ev.cost === 'number') ev.cost = Math.max(ev.cost, ...unseen.map((x) => x.cost));
    for (const part of parts) {
      add(ev, part, ['duration_ms', 'costTurn']);
      if (part.usage) { ev.usage = { ...ev.usage }; add(ev.usage, part.usage, Object.keys(part.usage)); }
    }
    if (lacks) delete ev.costTurn;
    if (this.ours && ev.ok) this.telling = '';   // answered. Of a turn that failed, or was stopped, the files say it
    this.ours = false;
  }
  /**
   * Whether `ev` says that the process is in another conversation than the tab, as after a /clear. Its cost starts at
   * 0, and counts for that one alone. A copy, whose own id is the first it says, is the tab's own, gone on with; and
   * from one that was refused the tab goes back to its own, whatever ran behind it.
   */
  leads(ev) {
    const { agentSessionId, copying, ownerRefusal } = this.tab;
    if (ev.kind !== 'session' || !agentSessionId || ev.id === agentSessionId) return false;
    return !copying || (agentSessionId !== copying.of && !ownerRefusal);
  }
  /**
   * An event that isn't shown. A result's cost is kept for the next one shown, as an agent in the background may have
   * worked for hours; and the next process counts on from it. Like that of a turn's parts, it is lost over a reload.
   */
  hides(ev) {
    if (ev.kind !== 'result' || typeof ev.cost !== 'number') return;
    this.unseen.push(ev);
    this.tab.costSoFar = ev.cost;
    this.tab.view.persist();
  }

  // The main conversation was refused. Whether the turn goes on with another account: that then begins in this same
  // step, as the rest of what the process has to say may follow in it. Not one the user stopped, nor one during which
  // they picked another place for the tab. An account's own reason, a login that ended say, is for the user to hear,
  // unless the turn went on by itself already: then nobody may be there. Nor any after they ended a wait, until they
  // send something. With every account out it goes on after a wait, and is taken over for that
  goesOn(ev) {
    const { tab } = this;
    if (this.calledOff || tab.stopping || tab.moveWhenIdle || (ev.refusal.of === 'account' && !this.going)) return false;
    const next = tab.view.profileGroups.choose(tab, { peek: true });
    if (!this.goesTo(next) && !this.waitsFor(next)) return false;
    if (!this.going) this.conversations = [tab.agentSessionId];
    this.going = true;
    this.moves(ev, next.accounts.find((a) => a.id === tab.profile)).go();
    return true;
  }
  /** Whether `next`, the GroupHost's choice, is an account to go on with in the middle of a turn. */
  goesTo(next) { return !!next && (next.how === 'room' || next.how === 'credit') && next.to !== this.tab.profile; }
  /**
   * Whether by `next`, the GroupHost's choice, there is an account to wait for. Once the turn goes on by itself that is
   * also one to be signed in, where none can run, and one whose own reason refused it a moment ago. A wait goes on
   * while none can run, whatever began it.
   */
  waitsFor(next) {
    if (!next) return false;
    if (next.how === 'wait') return true;
    if (next.how === 'hold') return this.going || !!this.wait;
    const { mark } = next.accounts.find((a) => a.id === next.to).state;
    return next.how === 'try' && this.going && !!mark && mark.why === 'account';
  }
  /** The tab waits from here on, as `next` says; `turn`: the refused turn it is from, if one (Waiting). */
  waits(next, turn) {
    this.state = 'waiting'; this.wait = new Waiting(this, next, turn); this.filed = {};
    this.keep();
    return this.wait;
  }
  /**
   * `wait` is over: what it kept goes to the account `next` gives. Any account's refusal is now gone on after, or
   * waited after, as in a turn that went on by itself. The process that stayed does where it runs on that account,
   * unless a message sent by hand would replace it (Session.outdated), or whether it would can't be told. But a Bypass
   * that waits replaces none with work in its background, which would end, unless a message was typed in the wait: it
   * starts with the user's next. An error before the wait hands over leaves it as it was, to look again.
   */
  resumes(wait, next) {
    const { tab } = this, { agent } = tab, [from, to] = [tab.profile, next.to].map((id) => next.accounts.find((a) => a.id === id));
    const run = new HandOver(this, null, null, [], { wait, to, line: endedLine({ from, to, how: next.how }) });
    let here = !!agent && !agent.ended && to === from && tab.ranOn === to.id;
    try {
      const old = here ? tab.outdated() : null;
      if (old) here = !!old.bypass && backgroundRuns(tab) && tab.queue.every((m) => m.ids);
    } catch (e) {
      here = false;
      tab.view.trace(`tab ${tab.id.slice(0, 8)}: whether its process can go on can't be told, so another does: ${(e && e.message) || e}`);
    }
    wait.handsOver(next);
    this.going = true; this.conversations = [tab.agentSessionId];
    this.run = run; this.state = 'moving';
    if (here) run.goHere(); else run.go();
  }
  // The account that the turn went on with has an org that refuses it the conversation, as another account's (note
  // 230): a copy of it goes on there. Refused that too, the tab is back on its own session, and the turn is over.
  // Neither in a turn the user stopped, or during which they picked another place for the tab: that takes its course.
  // Its own messages are kept from a copy that a turn behind it may go on in
  copies(ev) {
    const { tab } = this, { copying } = tab;
    if (copying) tab.leaveCopy(copying);
    if (this.telling) { this.telling = ''; this.untold = true; }   // it didn't get there
    if (tab.stopping || tab.moveWhenIdle) {
      this.unsent = this.unsent || { messages: [], conversations: [] };
      // the result drops them from the turn's, as answered. After an error none does, and no turn comes behind it
      if (ev.kind === 'result') this.unsent.messages.push(...tab.turnMessages.filter((m) => m.up));
      this.tellWork();
      return false;
    }
    const run = this.moves(ev, null);
    if (copying) { run.giveUp(); tab.noCopy(); } else run.go();
    return true;
  }
  // a run is under way from here on
  moves(ev, from) {
    if (this.unsent) { this.settle({ ...this.unsent, conversations: [...this.unsent.conversations, ...this.conversations] }); this.unsent = null; }
    this.run = new HandOver(this, ev, from, this.limits.splice(0));
    this.state = 'moving';
    return this.run;
  }

  /** Whether a message sent now is kept in the tab: for the next process, or while the tab waits. */
  keeps() { return !!this.state; }
  /** Every change of the tab's queue (`change`: the queue as it is => as it is to be) while messages are kept there. */
  changes(change) {
    const { tab, wait } = this;
    if (wait) { wait.changes(change); return; }
    tab.queue = change(tab.queue);
    this.keep();
    tab.view.sendTabs();
  }
  /** `message`, which the user has just sent, is kept in the tab (changes). */
  typed(message) { if (this.wait) this.wait.typed(message); }
  /** How many of the user's messages a waiting tab has queued. */
  queued() { return this.wait ? this.wait.queued() : 0; }
  /** For the page, what the tab waits for: `{ text, offered }`, or null. */
  view() { return this.wait ? this.wait.view() : null; }
  /**
   * Something changed that may make room, or the clock went on. A tab on its way to another account asks only whether
   * it still follows a group.
   */
  look() {
    const { tab, run, wait } = this;
    try {
      if (run) { if (!run.on()) this.stop(); } else if (wait) wait.look();
    } catch (e) { tab.view.trace(`tab ${tab.id.slice(0, 8)}: whether an account has room can't be told: ${(e && e.message) || e}`); }
  }
  /** The wait goes on with an account that has room, if one has. */
  resume() { if (this.wait) this.wait.resume(); }
  /** The user ends the wait. Returns whether there was one. */
  cancel() {
    if (!this.wait) return false;
    this.wait.cancel();
    return true;
  }
  /** The user ends what the tab does by itself. Returns whether there was something: a turn on its way to a process. */
  stop() {
    if (!this.run) return false;
    this.run.giveUp();
    return true;
  }

  // ---- where another window goes on with the chat (Session.yields)
  /**
   * Whether that window, opened at `began` on what this one had saved, has all that the tab waits with, if it does, and
   * waits with it too (`waits`). What it can't have, a message that was sent since or a turn that the process is in, is
   * this one's to see through.
   */
  rests(began, waits) { const { wait } = this; return !wait || (waits && !wait.turn && wait.last < began); }
  /**
   * The wait is over here, with its messages: they are that window's, `said` by name, as the tab's file is from now on,
   * by the id that the chat has in both. So that is neither written nor removed here.
   */
  yields(said) {
    const { tab, wait } = this;
    this.filed = null;
    if (!wait) return;
    wait.closes(`It goes on in ${said}.`);
    for (const { qid } of tab.queue.splice(0)) tab.gone(qid, true);
    this.reset();
  }

  // ---- over a reload of the window
  /** What the tab keeps of its wait (Session.toState), also while that hands over to a process; null for none. */
  saved() {
    const { run, wait } = this;
    if (wait) return wait.saved();
    return run && run.ended ? run.ended.wait.saved(run.carries) : null;
  }
  /**
   * The tab's file and its state have the wait as it is now, the file first. A window can go at any moment, and the
   * next may find the state as it was before: so the file outlives the wait and says that it is over (restore), or
   * the wait would come back and send by itself. The file goes a while after the state without the wait is stored
   * (unfileAfter), once each message is where it belongs: with a process at the wait's end, or in the box, whose words
   * and files it has till a page takes them (boxed), as nothing else keeps those. Where it can't be written an older
   * one goes too: that has what was taken back since, and what was sent.
   */
  keep() {
    const { tab, run, wait, unsent, settling } = this, { view } = tab, ended = run && run.ended ? run.ended.wait : null, live = wait || ended;
    if (tab.disposed || !this.filed) return;   // the window goes: it all stays as it is
    // a new one each time: what an earlier one waits for is over
    const filed = this.filed = { since: live ? live.since : this.filed.since };
    const first = wait ? wait.first : ended ? run.first : null, given = wait ? wait.asked : tab.turnMessages;
    const lots = live ? [{ messages: [...given, ...tab.queue], conversations: this.conversations }] : [settling, unsent].filter(Boolean);
    // one that was taken back stays only where the conversation may have it all the same, and none that is in a box
    const stays = (m) => !m.boxed && (!m.recall || (m.recall === 'asked' && m.ids.length));
    const messages = lots.flatMap((lot) => lot.messages.filter(stays).map((m) => toItem(m, m === first, tab.tldr)));
    const conversations = lots.flatMap((lot) => lot.conversations).filter(Boolean);
    const box = this.untaken ? { text: tab.prefill, files: tab.chips.map((c) => c.path) } : null;
    const telling = live ? '' : (settling && settling.telling) || (unsent && this.telling) || '';
    try {
      Store.save(view.waitsDir, tab.id, {
        ...filed, ...(live ? {} : { over: true }), ...(telling ? { telling } : {}),
        conversations, ...((messages.length || box) && tab.tldr ? { tldr: tab.tldr } : {}), messages, ...(box ? { box } : {}),
      });
    } catch (e) {
      view.trace(`tab ${tab.id.slice(0, 8)}: what is queued can't be kept over a reload: ${(e && e.message) || e}`);
      this.drop();
    }
    const stored = view.persist();
    if (!live && !messages.length && !telling && !box) this.unfileAfter(stored);
  }
  /**
   * Messages are back in the box each was written in (Session.putBack). What is in the tab's own while that has no page
   * there, words and files, is in the tab's file till the page has taken it, for days maybe (note 225). A tab that has
   * no file gets one for that.
   */
  boxed() {
    const { tab } = this, page = tab.view.surface(tab);
    if ((page && page.ready) || !(tab.prefill || tab.chips.length)) return;
    this.untaken = true;
    this.filed = this.filed || { since: tab.view.now() };
    this.keep();
  }
  /** The tab's own page has what waited in its box. */
  taken() {
    if (!this.untaken) return;
    this.untaken = false;
    this.keep();
  }
  /** The tab is closed: its file says that the wait is over, until unfileAfter. */
  discard() {
    const { tab } = this;
    if (!this.filed) return;
    this.filed = { ...this.filed };   // what waits to remove it is over
    try { Store.save(tab.view.waitsDir, tab.id, { ...this.filed, over: true, messages: [] }); } catch (_) { this.drop(); }
  }
  /**
   * The tab's file, with nothing in it that is still to go anywhere, goes GONE_MS after `stored`, a promise, unless it
   * has something new by then. If that fails, or the window goes sooner, the next one's start settles it (restore; for
   * a closed tab WaitStore.sweep).
   */
  unfileAfter(stored) {
    const { filed, tab } = this;
    if (!filed) return;
    Promise.resolve(stored).then(() => tab.view.later(GONE_MS, () => { if (this.filed === filed && this.drop()) this.filed = null; }), () => {});
  }
  drop() {
    const { tab } = this;
    try { Store.drop(tab.view.waitsDir, tab.id); return true; } catch (e) { tab.view.trace(`tab ${tab.id.slice(0, 8)}: the file of what was queued can't be removed: ${(e && e.message) || e}`); return false; }
  }
  /**
   * The tab is back in a window that opens, with `saved`, if it waited, once `past`, its transcript, is read. Where its
   * file has no such wait, or says that it is over, the window went as one began or ended: the file's messages go in
   * the box, but for those that the conversation has. What was in the box already, for a page to take, is there again
   * first, and nothing is asked about it. A wait with no file goes on without its messages. Of what a turn that went on
   * by itself keeps, the marks of the tab's own alone are gone.
   */
  restore(saved, past) {
    const { tab } = this, { view, agentSessionId } = tab, kept = Store.load(view.waitsDir, tab.id), waited = !!saved && typeof saved === 'object' && tab.kind === 'claude';
    if (!kept && !waited) return;
    const items = kept ? kept.messages : [];
    if (kept && kept.tldr) tab.tldr = kept.tldr;   // before fromItem: it is the one that went
    const messages = items.map((m) => fromItem(m, tab));
    this.filed = { since: (kept || saved).since };
    if (kept && kept.box) {
      view.trace(`tab ${tab.id.slice(0, 8)}: what no page had taken is in its box again`);
      tab.prefill = kept.box.text; tab.addChips(kept.box.files);
      this.untaken = !!(tab.prefill || tab.chips.length);   // a file may be gone by now
    }
    if (!waited || (kept && (kept.over || kept.since !== saved.since))) {
      view.trace(`tab ${tab.id.slice(0, 8)}: ${messages.length} messages of a wait that is over go in the box`);
      this.settle({ messages: messages.map((m) => (m.ids ? m : { ...m, ids: [], carried: {} })), conversations: [...kept.conversations, agentSessionId].filter(Boolean), telling: kept.telling });
      return;
    }
    const { since, on, telling, told, background } = saved, stoppedAt = Number(saved.stoppedAt) || 0, given = messages.filter((m) => m.ids);
    // a stopped turn whose messages are lost is carried on as it is, if the conversation has begun
    const carry = !!saved.carry || (!kept && !!stoppedAt && !!agentSessionId);
    this.state = 'waiting'; this.going = !!stoppedAt;
    this.conversations = Array.isArray(saved.conversations) ? saved.conversations : [agentSessionId];
    this.ended = !!background; this.untold = this.ended && !told; this.telling = telling || '';
    this.wait = Object.assign(new Waiting(this, null, { on, stoppedAt, carry, first: messages[items.findIndex((m) => m.first)] || null, messages: given }), { opening: true, unlooked: true });
    if (since) this.wait.since = since;
    tab.queue = messages.filter((m) => !m.ids);
    this.wait.opens(past, !kept).catch((e) => view.trace(`tab ${tab.id.slice(0, 8)}: its wait can't go on: ${(e && e.message) || e}`));
  }

  /** The user is told, once, of the work that a move ended, where Claude can't be. */
  tellWork() {
    if (!this.untold) return;
    this.untold = false; this.telling = '';   // the line is of all there was
    this.tab.post({ kind: 'note', text: WORK_ENDED });
  }

  // ---- what became of the turn's messages, where only the files can say it
  /**
   * That is so of these from now on, whatever the process says of them. With `gone`, a promise, that process is told to
   * end, or has ended: it may write to the conversation until `gone` settles. So is it of what went once with them: no
   * turn's end lets go of that, and it goes with the next message, unless the files have it by then (delivered).
   */
  leave(messages, gone) {
    this.left = { messages: [...messages], conversations: this.conversations, gone };
    for (const { carried } of messages) this.tab.undelivered(carried);
  }
  /** What the tab keeps of its messages, beside those in its queue: of the running turn's, and of one that is over. */
  messages() {
    const of = (x) => (x ? x.messages : []);
    return [...this.tab.turnMessages, ...(this.wait ? this.wait.asked : []), ...of(this.unsent), ...of(this.left), ...of(this.settling)];
  }
  /** So of the one whose bubble is `qid`. */
  message(qid) { return this.messages().find((m) => m.qid === qid); }
  /** Whether what became of message `m`, of the running turn's or one that is over, is the files' to say. */
  unsettled(m) { return this.keeps() || [this.unsent, this.left, this.settling].some((x) => !!x && x.messages.includes(m)); }
  // The files say it: what no turn had is put back in the box. One lot after the other, so that it is there in order
  settle(left) {
    const { tab, settling: before } = this, of = before || { messages: [], conversations: [], telling: '' };
    const lot = { messages: [...of.messages, ...left.messages], conversations: [...of.conversations, ...left.conversations], telling: left.telling || of.telling };
    const settled = async () => {
      if (before) await before.over;
      try { await settleLeft(tab, left); } catch (e) { tab.view.trace(`tab ${tab.id.slice(0, 8)}: what a turn left could not be put back in the box: ${(e && e.message) || e}`); }
      if (this.settling !== lot) return;
      this.settling = null;
      this.keep();
    };
    this.settling = lot; lot.over = settled();
  }
  /**
   * `composed` was sent while the tab was moving, and the move was given up before that message's turn came
   * (Session.send): it goes back in the box behind those that were kept.
   */
  late(composed) {
    this.settle({ messages: [{ ...this.givenUp, composed: { body: composed.text, files: [], ...composed }, qid: '', ids: [], carried: {}, up: false }], conversations: [] });
    this.keep();
  }
  /**
   * The tab's process has ended by itself, in a turn that went on or was about to. The tab hears `said`, the last of
   * what it says, and is idle, with its error. It is let go here, as the next message would do it: what it had is then
   * settled (`messages`, taken before the tab is idle).
   */
  died(said, messages) {
    const { tab } = this, { agent } = tab;
    this.leave(messages, tab.goneOf(agent));
    for (const ev of said) if (ev.unasked) this.hides(ev); else if (ev.kind !== 'dequeued') { this.shows(ev); tab.post(ev); }
    if (tab.agent === agent) tab.restart();
  }

  /**
   * The tab is idle: what was the running turn's is over. With `gone` it is so because its process was let go: what had
   * become of the messages of a turn that went on settles once the process has ended. While it waits nothing is over.
   */
  idle(gone) {
    if (this.wait) { this.wait.idle(gone); return; }
    const { unsent, telling } = this;
    if ((gone && this.going) || (!this.left && (unsent || telling))) this.leave(this.tab.turnMessages, gone);
    const { left } = this;
    if (unsent) { left.messages.unshift(...unsent.messages); left.conversations = [...unsent.conversations, ...left.conversations]; }
    if (gone && left && !left.gone) left.gone = gone;
    this.reset();
    if (left && (left.gone || left.messages.length || telling)) this.settle({ ...left, telling });
  }
  /** Nothing of a turn that went on by itself is left. */
  reset() {
    Object.assign(this, { going: false, conversations: [], ended: false, untold: false, telling: '', unsent: null, ours: false, limits: [], parts: [], left: null });
    this.forget('account');   // the window's mark, for an hour, holds from here
  }
  /** The tab is closed. */
  close() {
    if (this.run) this.run.close();
    if (this.wait) this.wait.close();
  }

  // ---- the tab's own marks
  // what a refusal of the main conversation tells the tab itself, whatever the window makes of it
  remember({ of, model, code }) {
    const { tab } = this, id = tab.ranOn, on = tab.view.profileGroups.modelOn(tab, id);
    if (of === 'limit') this.mark(id, { why: 'refused', model: model ? modelFamily(on) : '' });
    // the window can't mark that the account lacks a model it doesn't know
    else if (of === 'model' && !on) this.mark(id, { why: 'model' });
    else if (of === 'account' && this.going) this.mark(id, { why: 'account', code });
  }
  /** Marks account `id`: until the tab is idle where the account itself is refused, else for five minutes. */
  mark(id, { why, model = '', code = '' }) {
    const now = this.tab.view.now(), until = why === 'account' ? Infinity : now + OWN_MS;
    this.own.set(id, [...active(this.own.get(id) || [], now), { limit: '', says: '', model, why, at: now, ends: 0, until, code, over: 0, by: '', eased: false,
      ...(why === 'account' ? { seen: this.tab.view.profileGroups.signInNow(id) } : {}) }]);
  }
  /**
   * A tab that waits lets go of what an account refused it for by itself once that one was signed in again: in another
   * window, as this one's clears it at once (GroupHost.signedIn).
   */
  lookAgain() {
    const { view } = this.tab, now = view.now();
    for (const [id, marks] of this.own) {
      if (!marks.some((m) => m.seen)) continue;
      const is = view.profileGroups.signInNow(id);
      this.own.set(id, marks.filter((m) => !m.seen || !signedInSince(m.seen, is, now)));
    }
  }
  forget(why) { for (const [id, marks] of this.own) this.own.set(id, marks.filter((m) => m.why !== why)); }
  /** Another model was picked in the tab: that an account lacks the one before says nothing of it. */
  modelPicked() { this.forget('model'); }
}

module.exports = { CarryOn };
