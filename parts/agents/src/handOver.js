'use strict';
// A turn goes on with the next account (note 232, "A limit in the middle of a turn"): the run that follows a refusal,
// up to the next process having its messages. To the user it stays one turn. CarryOn begins it, and hands it what the
// old process says meanwhile. Where the next account's org then refuses the conversation (note 230), another run
// follows, to a copy of it on that same account. The end of a wait (waiting.js) is a run too, from its move on; and one
// that finds every account out ends in a wait.
//
// Each message of the user's ends in one place: held by the conversation's file, sent to the next process, or back in
// the box; but for one they took back (×), which is dropped unless the file holds it. Which messages were taken up is
// asked of that file, once the old process is gone, and of nothing else. That process takes up what is queued within
// milliseconds of the refusal, maybe in another conversation (a /clear behind the turn); it can drop a message and say
// that a turn has it; and as it ends it says so of all that still wait. Nor does anything here wait for it to be idle:
// it may never say so.
const { randomUUID } = require('crypto');
const { movedLine, modelName, carryOnText } = require('./groupWords');
const { stateOf } = require('./profileGroups');

const ASKED_MS = 2000;    // for Claude Code's answers, all together, on what is asked back
const RESULT_MS = 1000;   // for the stopped turn's result, which has its numbers

// what the tab still hears of the old process, and what of the stopped turn is shown should it end after all
const PASSES = new Set(['background', 'note', 'allowed', 'secretFound', 'granted']);
const SHOWN = new Set(['limit', 'loginFailed', 'text', 'result']);

// the mark that each kind of refusal makes, and its line (movedLine)
const MARKS = { limit: 'refused', model: 'model', account: 'account' };
const lineOf = ({ of, code }) => ({ limit: 'limit', model: 'noModel' }[of] || (code === 'authentication_failed' ? 'signedOut' : 'own'));

// a turn's result with its numbers alone
const withoutWords = ({ error, ...result }) => result;

// said to the user where Claude isn't told of it
const WORK_ENDED = 'The work this chat left running in the background was ended by the move.';

const OFF = new Error('the run is off');
const words = (e) => (e && e.message) || e;

/** A message typed while it was kept in the tab (Session's queue), as the tab keeps a turn's (turnMessages). */
const typedEntry = ({ qid, composed }) => ({ composed, qid, ids: [], carried: {}, up: false });

/** Whether the files of these conversations have a message (`{ ids }`), of these. One that can't be read has none. */
async function heldIn(tab, messages, conversations) {
  const ids = messages.flatMap((m) => m.ids), held = new Set();
  for (const id of new Set(conversations)) {
    try { for (const x of await tab.holds(ids, id)) held.add(x); } catch (e) {
      tab.view.trace(`tab ${tab.id.slice(0, 8)}: which messages were taken up can't be read, so it counts as none: ${words(e)}`);
    }
  }
  return (message) => message.ids.some((id) => held.has(id));
}

// of messages that no turn has, those the user didn't take back (×). One they did goes nowhere, and its bubble goes now
function wanted(tab, messages) {
  for (const m of messages) if (m.recall && m.recall !== 'gone') { m.recall = 'gone'; tab.gone(m.qid, false, m.asker); }
  return messages.filter((m) => !m.recall);
}

/**
 * The file's word (`held`, as heldIn gives it) on messages whose process says no more of them. Those it holds are a
 * turn's, also for a × that came too late, and what went once with them is let go. Returns the others.
 */
function notHeld(tab, messages, held) {
  for (const m of messages) {
    if (m.recall === 'gone' || !held(m)) continue;
    if (m.recall === 'asked') { m.recall = 'late'; tab.late(m.qid, 'taken', m.asker); } else tab.started(m.qid);
    tab.delivered(m.carried, m.went);
  }
  return wanted(tab, messages.filter((m) => !held(m)));
}

/**
 * Messages (`{ qid, composed, clicked }`) that go nowhere now are put back in the box, in order, and their bubbles go;
 * the one a turn was begun with has no `qid` on its bubble, which stays. The box takes words and files: a picture is
 * missed, and that is said. Returns how many are there: none that the user took back.
 */
function backInBox(tab, messages) {
  const back = wanted(tab, messages);
  const pictures = back.reduce((n, { clicked, composed: { by, images } }) => n + (tab.pageKeeps(by, clicked) ? 0 : images.length), 0);
  for (const m of back) m.boxed = true;   // so that one write takes them from the messages of the tab's file (CarryOn.keep)
  tab.putBack(back.map(({ qid, composed, clicked }) => ({ ...composed, qid, clicked })));
  if (pictures) tab.post({ kind: 'note', text: pictures === 1 ? "A picture couldn't go back in the box: add it again." : `${pictures} pictures couldn't go back in the box: add them again.` });
  return back.length;
}

/**
 * A turn that went on, or was to, is over, and of some of its messages (CarryOn's `left`) only the file can say what
 * became of them, once `gone`, that of their process, settles: those it doesn't hold are put back in the box.
 * `telling`: the id of the message that told Claude of work a move ended, if one did; the user is told where the file
 * lacks it.
 */
async function settleLeft(tab, { messages, conversations, gone, telling }) {
  await gone;
  const tells = telling ? [{ ids: [telling] }] : [];
  if (!(messages.length + tells.length) || tab.disposed) return;
  const held = await heldIn(tab, [...messages, ...tells], conversations);
  if (tab.disposed) return;
  if (!tells.every(held)) tab.post({ kind: 'note', text: WORK_ENDED });
  if (!messages.length) return;
  const back = backInBox(tab, notHeld(tab, messages, held));
  tab.view.trace(`tab ${tab.id.slice(0, 8)}: of ${messages.length} messages of a turn that is over the conversation has ${messages.filter(held).length}, and ${back} are back in the box`);
}

class HandOver {
  /**
   * @param {CarryOn} onward  the tab's
   * @param {object} refused  the event that begins the run: a refusal, `{ refusal, words }`; or an org's of the
   *   conversation (ownerRefused), an `error` or a `result`
   * @param {object|null} from  the account that refused, as GroupHost.accounts gives it; null for an org's
   * @param {object[]} heard  what the old process said and the tab hasn't heard, in order: the limits held back
   * @param {object} [ended]  for the end of a wait, with neither `refused` nor `from`: `{ wait, to, line }`, the wait
   *   (waiting.js), the account that it goes on with, and the line that says so
   */
  constructor(onward, refused, from, heard, ended) {
    const { tab } = onward, now = tab.view.now(), { profileGroups } = tab.view;
    this.onward = onward; this.tab = tab; this.heard = heard; this.ended = ended || null;
    this.grouped = !!profileGroups.follows(tab);   // a copy goes on in a tab that has left its group meanwhile, too
    // where a copy goes: it stays there. Its login may be gone by then: it is then an account that is left (move), with
    // no mark to name
    this.copy = refused && !from ? { id: tab.profile, name: tab.profileName(), state: {} } : null;
    this.orgs = this.copy && refused;            // and why there is to be one
    this.refusedOn = ended ? ended.wait.on : from ? from.id : tab.profile;   // the account that the stopped turn was on
    this.loginRefused = !!from && refused.refusal.code === 'authentication_failed';
    if (from) {
      // Its line goes by the mark that this refusal made, whatever else the account is by then. The tab's own mark for
      // it only where the window has none: it has neither the limit's name nor its end
      const { of } = refused.refusal, by = (marks) => stateOf({ ...from, ready: true, marks: marks.filter((m) => m.why === MARKS[of]) }, now);
      const state = [profileGroups.marksOf(from.id), from.marks].map(by).find((s) => s.mark) || from.state;
      this.leaves = { why: lineOf(refused.refusal), from: { ...from, state }, words: refused.words, model: modelName(state.mark && state.mark.model) };
      onward.stoppedAt = now;
    }
    if (ended) onward.stoppedAt = ended.wait.stoppedAt;
    this.stoppedAt = onward.stoppedAt;           // for a copy, the limit's still: that is what stopped the conversation
    // The message that began the stopped turn, if one of the user's did. Settled now, as `up` can come to be said of
    // one that no turn took (Session.unqueue with no process). Nothing was taken up by one that an org refused
    this.first = ended ? ended.wait.first : (from ? tab.turnMessages.find((m) => m.up) : !onward.ours && tab.turnMessages[0]) || null;
    // the message that carries on goes ahead; also once `first` is held
    this.carries = ended ? ended.wait.carry : onward.ours || !this.first;
    this.said = ended ? ended.wait.said : [];    // sent by the user in that message's place
    this.asked = []; this.back = new Set();      // the messages queued there, and those that Claude Code gave back
    this.gone = ended ? ended.wait.gone : null;  // settles once the process let go last is gone
    this.given = false;                          // whether it was given up
    this.result = this.orgs && refused.kind === 'result' ? refused : null;   // the stopped turn's
    this.hasResult = new Promise((r) => { this.gotResult = r; });
    this.off = new Promise((r) => { this.close = r; });
    this.chose = null;                           // what the GroupHost chose last (next)
  }

  trace(line) { this.tab.view.trace(`tab ${this.tab.id.slice(0, 8)}: ${line}`); }

  /** The whole run. What is queued is asked back before this returns. */
  async go() {
    try { await this.steps(); } catch (e) {
      if (this.given || this.tab.disposed) return;
      if (e !== OFF) this.trace(`going on with another account failed: ${words(e)}`);
      this.giveUp();
    }
  }
  async steps() {
    const { tab, copy, ended } = this;
    if (ended) tab.post({ kind: 'busy', busy: true });
    else if (copy) this.trace(`${copy.id}'s organization refused the conversation: it is to go on there in a copy`);
    else {
      this.trace(`${this.leaves.from.id} refused the turn (${this.leaves.why}): it is to go on with another account`);
      await this.wait(this.askBack(), ASKED_MS);
      this.trace(`${this.back.size} of ${this.asked.length} queued messages were given back`);
    }
    for (let to = copy || (ended && ended.to) || this.next(); to; to = this.next()) {
      if (to !== copy) this.move(to);
      if (tab.agent || (ended && to === ended.to)) { if (!copy && !ended) await this.wait(this.hasResult, RESULT_MS); await this.letGo(); }
      // the user took back all there was to go on with
      if (!this.carries && !tab.turnMessages.length && !tab.queue.length) { this.giveUp(); return; }
      if (!tab.claudeStartHeld()) {
        if (!tab.mayRun()) { this.giveUp(); return; }   // the conversation is another window's by now (note 225)
        if (tab.lastRead.isOld()) await this.wait(tab.lastRead.again());   // or was meanwhile
        if (to === copy) tab.goOnInCopy();
        this.start();
        return;
      }
      // its login went meanwhile, say: the one after it. Why isn't quoted, as those words name the account
      this.trace(`${to.id} can't start`);
      this.onward.mark(to.id, { why: 'account', code: 'authentication_failed' });
      this.leaves = { why: 'signedOut', from: to };
    }
    if (!this.onward.waitsFor(this.chose)) { this.end(); return; }
    if (tab.agent) await this.wait(this.hasResult, RESULT_MS);
    this.waits();
  }
  /**
   * The end of a wait, in the process that stayed: it is on the account that has room, in this conversation, and gets
   * all of it now, unless that is another window's by now. Was it that meanwhile, a new one that knows all of it does.
   */
  goHere() {
    if (!this.tab.mayRun()) { this.giveUp(); return; }
    if (this.tab.lastRead.isOld()) { this.go(); return; }
    try { this.onward.say(this.ended.line); this.start(); } catch (e) {
      this.trace(`going on after the wait failed: ${words(e)}`);
      this.giveUp();
    }
  }

  /**
   * Whether the run is still wanted. It is asked after each wait, and as something changes (CarryOn.look). While the
   * labels can't be read nothing says that the group is gone, so it goes on; with no account to choose (next), it ends.
   */
  on() {
    const { grouped, tab } = this, { profileGroups } = tab.view;
    return !this.given && !tab.disposed && (!grouped || !!profileGroups.follows(tab) || !profileGroups.readable());
  }
  // every wait of the run, `ms` at most where that is given; the tab's closing ends it, and the run's being given up
  async wait(what, ms) {
    let timer = null, got;
    const late = ms ? [new Promise((r) => { timer = setTimeout(r, ms); if (timer.unref) timer.unref(); })] : [];
    try { got = await Promise.race([what, this.off, ...late]); } finally { clearTimeout(timer); }
    if (!this.on()) throw OFF;
    return got;
  }

  /** The old process said something. Returns whether the tab isn't to hear it. */
  hears(ev) {
    if (PASSES.has(ev.kind)) return false;
    if (ev.kind === 'error') this.trace('its process gave an error on its way out');   // its words can name the account
    this.heard.push(ev);
    if (ev.kind === 'result' && !this.result && this.here().includes(ev)) { this.result = ev; this.gotResult(); }
    if (ev.kind === 'busy' && !ev.busy) this.gotResult();   // none is to come
    return true;
  }

  // what the process said in the tab's conversation: a /clear queued behind the refused turn takes it to another
  here() {
    const at = this.heard.findIndex((ev) => this.onward.leads(ev));
    return at < 0 ? this.heard : this.heard.slice(0, at);
  }

  // Every message still queued there, at once, the last one first: a turn that begins meanwhile takes from the queue's
  // head, and what goes again was then typed after it
  askBack() {
    const { agent, turnMessages } = this.tab;
    this.asked = turnMessages.filter((m) => !m.up && m.qid);
    return Promise.all([...this.asked].reverse().map(async (m) => {
      try { if ((await agent.unqueue(m.qid)).ok) this.back.add(m); } catch (_) { /* not given back */ }
    }));
  }

  // the account to go on with, chosen anew: more may be marked by now, or one may turn out to be signed out
  next() {
    const next = this.chose = this.tab.view.profileGroups.choose(this.tab);
    return this.onward.goesTo(next) ? next.accounts.find((a) => a.id === next.to) : null;
  }
  move(to) {
    const { tab, ended, leaves } = this;
    this.trace(`${tab.profile} → ${to.id}`);
    this.onward.say(leaves ? movedLine({ ...leaves, to, now: tab.view.now() }) : ended.line);
    if (to.id !== tab.profile) { this.onward.away.add(tab.profile); tab.moveTo(to.id); }
  }

  // The tab's process ends. What Session.letGo empties is read first, and what the turn's end would have done for that
  // process is done now; a skill pack picked meanwhile waits for the end (packWhenIdle)
  endProcess() {
    const { tab, result } = this, { agent, copying, restartWhenIdle } = tab;
    if (!agent) return;
    if (result && typeof result.cost === 'number') tab.costSoFar = result.cost;   // what the next process counts from
    // nothing shows the results behind it, of a process that is let go
    for (const ev of this.here()) if (ev.kind === 'result' && ev !== result) this.onward.hides(ev);
    // what ran in the background of one that has ended by itself didn't end by the move
    if ((tab.background || []).length) { this.onward.ended = true; if (!agent.ended) this.onward.untold = true; }
    if (copying && copying.of && tab.agentSessionId && tab.agentSessionId !== copying.of) tab.view.itemsCopied(copying.of, tab.agentSessionId);
    this.gone = Promise.all([this.gone, tab.letGo({ working: true })]);
    if (typeof restartWhenIdle === 'string') tab.post({ kind: 'note', text: restartWhenIdle });   // the move does it
  }
  // the old process is let go, and the file asked which of the turn's messages it has: the others go again
  async letGo() {
    const { tab, onward } = this;
    this.endProcess();
    await this.wait(this.gone);
    const all = tab.turnMessages, tells = onward.telling ? [{ ids: [onward.telling] }] : [];
    const held = await this.wait(heldIn(tab, [...all, ...tells], onward.conversations));
    if (this.first && held(this.first)) this.carries = true;
    if (!tells.every(held)) onward.untold = true;
    onward.telling = '';
    tab.turnMessages = notHeld(tab, all, held); onward.left = null;
    this.trace(`its process has ended; the conversation has ${all.filter(held).length} of the turn's ${all.length} messages`);
  }

  over() { this.onward.state = ''; this.onward.run = null; }
  // what was typed meanwhile
  typed() { return this.tab.queue.splice(0).map(typedEntry); }
  // a result of the stopped turn, or another word of its process, as the tab hears it when the turn doesn't go on
  tell(ev) { if (ev.unasked) this.onward.hides(ev); else { this.onward.shows(ev); this.tab.post(ev); } }

  // the next process and all it gets, in one step: nothing typed meanwhile comes between
  start() {
    const { tab, onward } = this, now = tab.view.now(), again = tab.turnMessages.slice();
    const carries = this.carries && !tab.queue.some((m) => this.said.includes(m)), typed = this.typed();
    tab.turnMessages.push(...typed);   // before any goes: an error on the way finds them all there (giveUp)
    this.over();
    if (this.result) { onward.parts.push(this.result); this.result = null; }
    onward.ours = carries;
    if (!carries) onward.tellWork();   // the turn begins anew, and nothing is said to Claude of a stop
    tab.markPeriod(); tab.turnFrom = now;
    const agent = tab.ensureAgent();
    if (carries) {
      const text = carryOnText({ stoppedAt: this.stoppedAt, now, waited: !!this.ended, same: !!this.ended && tab.profile === this.refusedOn, background: onward.ended });
      const id = agent.send(text + tab.packTell(text, false), [], undefined, { unseen: true });
      if (onward.untold) { onward.untold = false; onward.telling = id; }
    }
    // each with an id to ask it back by, also the one that began a turn, which had none
    for (const entry of [...again, ...typed]) {
      const { composed } = entry;
      if (typed.includes(entry) && composed.images.length) tab.keep(composed.images.map((i) => i.thumb));
      tab.dispatch(composed, { qid: entry.qid || randomUUID(), unseen: true, entry });
    }
    onward.keep();   // they are the process's now
    if (typed.length) { tab.view.noteProfileUsed(tab.profile); tab.askTopic(typed[typed.length - 1].composed.text); }
    this.trace(`it goes on with ${tab.profile}: ${carries ? 'told to carry on, ' : ''}${again.length} messages again, ${typed.length} typed meanwhile`);
  }

  // Every account is out: for the page the turn is over, with its numbers and none of its error's words, and the tab
  // waits (waiting.js). The process stays, if it is there still. What it said behind the refused turn is of the next
  // one: the wait hears it
  waits() {
    const { tab, onward, heard, first, stoppedAt } = this, { agent } = tab, messages = tab.turnMessages, last = this.result || onward.parts.pop();
    this.over();
    // the wait's from here on, as the turn's end lets them go; and what went once with them goes by the file's word.
    // What an earlier run left (end) is among them: it is the wait that asks for it
    tab.turnMessages = []; onward.left = null;
    Object.assign(tab, { handoffSent: false, recordsSent: 0, tldrSent: false, packSending: null });
    if (agent && (this.loginRefused || heard.some((ev) => ev.kind === 'loginFailed'))) tab.relogin = true;
    const wait = onward.waits(this.chose, { on: this.refusedOn, stoppedAt, carry: this.carries, first, messages });
    this.trace(`no account can go on with the turn: it waits (${this.chose.how}${this.chose.back ? `, ${this.chose.back.id} is back first` : ''})`);
    // its own result, or what shows that none is to come: idle, or in another conversation by now
    const end = heard.findIndex((ev) => ev.kind === 'result' || (ev.kind === 'busy' && !ev.busy) || onward.leads(ev));
    if (agent) wait.runs(end >= 0 && heard[end].kind === 'result');
    wait.settles();
    if (last) this.tell(withoutWords(last));
    onward.ours = false;
    tab.post({ kind: 'busy', busy: false });
    if (!agent) { wait.read(); return; }
    const behind = end < 0 ? [] : heard.slice(heard[end].kind === 'result' ? end + 1 : end);
    for (const ev of [...heard.slice(0, Math.max(end, 0)).filter((x) => x.kind === 'error'), ...behind]) {
      if (tab.agent !== agent || wait.over) return;
      if (!wait.hears(ev)) this.tell(ev);
    }
  }

  // Nothing to go on with: the turn ends as in a tab that follows no group
  end() {
    const { tab, onward, heard } = this, { agent } = tab, typed = this.typed();
    this.over();
    // The process stays, if it is there still. The tab hears all it said, in its order, and from now on the rest. Of
    // whether it works only the last word counts: idle for a moment, it may be in the next message's turn by now, and
    // that isn't over
    const busy = heard.map((ev) => ev.kind).lastIndexOf('busy'), said = heard.filter((ev, i) => ev.kind !== 'busy' || i === busy);
    let back = [];
    if (agent && agent.ended) onward.died(said, [...tab.turnMessages, ...typed]);
    else if (agent) {
      back = [...this.asked.filter((m) => this.back.has(m)), ...typed];
      onward.leave(this.asked.filter((m) => !this.back.has(m)));
      for (const m of back) tab.forget(m.qid);   // before the result lets go of what went once with one of them
      for (const ev of said) this.tell(ev);
    } else {
      const here = this.here(), last = here.findIndex((ev) => ev.kind === 'result');
      back = [...tab.turnMessages, ...typed];
      for (const ev of last < 0 ? here : here.slice(0, last + 1)) if (SHOWN.has(ev.kind)) this.tell(ev);
      if (this.orgs) this.tell(this.orgs);   // why there was to be a copy: nothing else says it
      onward.tellWork();
      tab.post({ kind: 'busy', busy: false });
      tab.relogin = false;   // no process holds that login
    }
    this.trace(`the turn isn't gone on with: ${backInBox(tab, back)} messages are back in the box`);
    onward.keep();
  }

  /**
   * The run ends where it is: the user said so (CarryOn.stop), the tab follows no group any more, or something went
   * wrong. For the page the turn is over at once. The process there, the old one or the next, is let go: it would go on
   * with what it has. What became of the messages the file says once it is gone, those typed meanwhile among them. They
   * are a list of their own from here on, as the tab's is emptied (CarryOn.leave).
   */
  giveUp() {
    const { tab, onward } = this, { clicked } = tab, messages = [...tab.turnMessages, ...this.typed()];
    this.given = true; this.close();
    this.endProcess(); this.over();
    for (const m of messages) m.clicked = clicked;
    onward.givenUp = { clicked };
    onward.leave(messages, this.gone);
    this.trace('the move is given up');
    // the numbers of the turn's parts, the last one's where they came, and none of the words of its error
    const last = this.result || onward.parts.pop();
    if (last) this.tell(withoutWords(last));
    onward.tellWork();
    tab.post({ kind: 'busy', busy: false });
    onward.keep();   // no wait is left to go on with after a reload
  }
}

module.exports = { HandOver, typedEntry, heldIn, notHeld, backInBox, settleLeft, withoutWords, PASSES, WORK_ENDED };
