'use strict';
// A limit in the middle of a turn, in a tab that follows a group of profiles (note 232): its process ends, another
// starts on the next account in the same conversation, and the turn goes on, as one turn to the user. No message is
// lost, and none is sent twice. No model calls: the agents are fakes.
// a run that stops before it prints 'GROUPS CARRY ON OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
// every activation writes under HOME, so the run has a HOME of its own before anything is required (each machine of
// groupWindow.js another), and no folder of a developer's
process.env.HOME = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'perch-carry-'));
for (const k of ['CLAUDE_CONFIG_DIR', 'AGENTIC_WORKS_USAGE_DIR', 'AGENTIC_WORKS_LIMITS_DIR', 'AWS_PROFILE', 'AWS_REGION']) delete process.env[k];
const assert = require('assert');
const fs = require('fs'), path = require('path');
const { flush, knobs } = require('./stubs');
const { open, closeAll, at, until, NAMES } = require('./groupWindow');
const { filesBlock } = require('../src/chips');
const { blockOf } = require('../src/itemLines');
const { moveToAdded } = require('../src/profilePanel');

const PIC = { mime: 'image/png', data: 'iVBORw0KGgo=', thumb: 'data:image/jpeg;base64,/9j/4AAQ' }, { thumb: THUMB, ...SENT } = PIC;
const RECORD = (time) => `For the record: PR acme/app#7 (https://github.com/acme/app/pull/7) was merged at ${time}.`;
const TLDR = { lines: ['Ana asks you to check the rotated keys.'], count: 3, unit: 'message', to: '2026-12-24T09:00:00.000Z', at: '2026-12-24T09:01:00.000Z' };
/** A promise that settles once `open` is called. */
const gate = () => { let open; const shut = new Promise((r) => { open = r; }); return { shut, open }; };
/** Time for what must not happen. */
const settled = async () => { for (let i = 0; i < 20; i++) await flush(); };
/** Until tab `t` has had `n` agents. */
const agents = (g, t, n) => until(() => g.runs(t).length === n);
/** The tab's last turn is through. */
const idle = (t) => until(() => !t.busy && !t.onward.state);
/** A message sent from the page, with pictures and files (`more`: { images, chips }). */
const send = async (g, t, text, more) => { g.v.fire({ type: 'send', sid: t.id, text, ...more }); await flush(); };
/** The words, notes and ends of turns the page was given for the tab, and each change of whether it works, in order. */
const said = (g, t) => {
  let busy = false;
  return g.events(t).flatMap((e) => {
    if (e.kind !== 'busy') return ['note', 'text', 'result'].includes(e.kind) ? [[e.kind, e.text || e.error]] : [];
    const turned = e.busy !== busy; busy = e.busy;
    return turned ? [['busy', busy]] : [];
  });
};
/** Account `id`'s login goes unseen: what is drawn goes by what was read of it a moment before. */
const goesUnseen = (g, id) => { const { perch } = g.m, p = perch.profileOf(id); perch.profileProblem(p); perch.profileWarns.get(id).at = Infinity; fs.rmSync(path.join(perch.signInFolder(p), '.credentials.json')); };
/** The agent's results have these numbers, as Claude Code's do. */
const counts = (agent, duration_ms, costTurn, cost, usage) => { const { emit } = agent; agent.emit = (ev) => emit(ev.kind === 'result' ? { ...ev, duration_ms, costTurn, cost, usage } : ev); };

(async () => {
  const W = require('../src/groupWords'), BOTH = { a: 'personal', b: 'personal' }, FIRST = NAMES.a, SECOND = NAMES.b, FOUR = at(24, 16, 0);
  const five = { of: 'limit', limit: 'five_hour', model: '', ends: FOUR, code: '' }, WORDS = "You've hit your 5-hour limit · resets 4pm";
  const LINE = `${FIRST} hit its 5-hour limit and is out until 4:00 PM. This tab carries on with ${SECOND}.`, CARRY = W.carryOnText({ stoppedAt: at(24, 15, 54), now: at(24, 15, 54), background: false });
  knobs.hold = true; knobs.results = true;   // a turn lasts until finish(), and ends with its result
  const start = async (labels = BOTH) => { const g = await open({ labels }), t = g.tab(); await g.say(t, 'go'); return { g, t, a: g.agent(t) }; };

  // one turn to the user: the line in place of the refusal's words, Working… all along, one end
  { const { g, t, a } = await start(), was = t.agentSessionId; g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await until(() => g.runs(t).length === 2);
    assert.deepStrictEqual([g.runs(t)[1], g.lines(t), g.busy(t), a.disposed, t.agentSessionId], [['b', [CARRY]], [LINE], [true], true, was]);
    assert.ok(!g.events(t).some((e) => String(e.text).includes(WORDS) || /rate limit/.test(String(e.text))), 'none of its words');
    g.agent(t).finish(); assert.deepStrictEqual([g.busy(t), g.events(t).filter((e) => e.kind === 'result').length, g.host.marksOf('a').length, t.onward.state, t.onward.going], [[true, false], 1, 1, '', false]);
    // the limit over, it is back on the first with its next message, and says so
    g.at(16, 1); await g.say(t, 'later'); assert.deepStrictEqual([t.profile, g.lines(t).pop()], ['a', `${FIRST} has room again, so this tab is back on it.`]); }

  // queued messages: those the file holds aren't sent again; the others are, in order, whatever Claude Code said
  { const { g, t, a } = await start(); await g.say(t, 'two'); await g.say(t, 'three'); await g.say(t, 'four'); knobs.givesBack = 1; g.store.holds = [a.ids[0], a.ids[2]]; a.refuse(five, WORDS); await until(() => g.runs(t).length === 2);
    assert.deepStrictEqual([g.runs(t)[1][1], g.bubbles(t)], [[CARRY, 'two', 'four'], ['go', 'two', 'three', 'four']]);
    assert.ok(g.agent(t).ids.every((x) => !a.ids.includes(x)), 'each under a new id'); }

  // typed while the process ends: after those before it, once
  { const { g, t, a } = await start(); await g.say(t, 'two'); let end; knobs.keepDone = new Promise((r) => { end = r; }); g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await until(() => a.disposed); await g.say(t, 'late'); assert.strictEqual(g.runs(t).length, 1, 'nothing starts before it is gone'); end(); await until(() => g.runs(t).length === 2);
    assert.deepStrictEqual(g.runs(t)[1][1], [CARRY, 'two', 'late']); }

  // refused there too: the next, each account tried once; then a login that ended unseen, passed over with its line
  { const { g, t, a } = await start({ ...BOTH, c: 'personal' }); a.refuse(five, WORDS); await until(() => g.runs(t).length === 2); g.agent(t).refuse({ of: 'account', limit: '', model: '', ends: 0, code: 'authentication_failed' }, 'Failed to authenticate'); await until(() => g.runs(t).length === 3);
    assert.deepStrictEqual([g.runs(t).map(([id]) => id), g.lines(t)[1]], [['a', 'b', 'c'], `${SECOND} is signed out. This tab carries on with third@example.com.`]); }

  // marks that can't be written, and one ended at once by a reading: no account is tried twice in five minutes
  { const { g, t, a } = await start(); g.noLimits(); a.refuse(five, WORDS); await until(() => g.runs(t).length === 2); g.read('a', { session: 0 }); g.agent(t).refuse(five, WORDS); await flush(); assert.strictEqual(g.runs(t).length, 2); }

  // as today: set to one account, in no group, with nobody signed in any more, an account's own refusal, and one that
  // passes (null: the words alone)
  for (const [labels, prepare, refusal, text] of [[BOTH, (t) => { t.alone = true; }, five, WORDS], [{}, () => {}, five, WORDS], [BOTH, (t, g) => { g.signOut('a'); g.signOut('b'); }, five, WORDS], [BOTH, () => {}, { of: 'account', limit: '', model: '', ends: 0, code: 'account_on_hold' }, 'On hold.'], [BOTH, () => {}, null, 'Too many requests.']]) {
    const { g, t, a } = await start(labels); prepare(t, g); a.refuse(refusal, text); await flush();
    assert.deepStrictEqual([g.runs(t).length, g.busy(t).pop(), g.events(t).some((e) => e.kind === 'text' && e.text === text)], [1, false, true]); }

  // ---- which refusals are taken over
  const THIRD = NAMES.c, THREE = { ...BOTH, c: 'personal' }, week = { ...five, limit: 'seven_day', ends: at(27, 8, 0) };
  const reason = (of, code) => ({ of, limit: '', model: '', ends: 0, code }), REJECTED = { kind: 'limit', status: 'rejected', limit: 'five_hour', ends: FOUR, credits: false, code: '' };

  // with every account out by a limit the tab waits (below); by a model that none has, a turn ends as today
  const LACKS = reason('model', 'model_not_found'), LACKED = `${FIRST} doesn't have Opus. This tab carries on with ${SECOND}.`;
  // nor does one wait for an account that was refused for its own reason, in a turn that hasn't gone on by itself
  { const { g, t, a } = await start(); a.finish(); g.host.refused('a', reason('account', 'account_on_hold')); await g.say(t, 'again'); g.agent(t).refuse(LACKS, WORDS); await settled();
    assert.deepStrictEqual([g.runs(t).map(([id]) => id), t.onward.state, g.busy(t).pop(), said(g, t).some(([, text]) => text === WORDS)], [['a', 'b'], '', false, true]); }

  // a sub-agent's alone marks its account, and the turn goes on
  { const { g, t, a } = await start(); a.emit(REJECTED); a.emit({ kind: 'refusal', refusal: five, words: WORDS, sub: true }); await settled();
    assert.deepStrictEqual([g.runs(t).length, g.host.marksOf('a').length, t.onward.own.size, t.onward.state, t.onward.going, g.lines(t)], [1, 1, 0, '', false, ['rate limit: rejected']]);
    a.finish(); assert.deepStrictEqual(g.busy(t), [true, false]); }

  // a model no account has: tried once on each, then Claude Code's words. Where the tab's model isn't known, only the
  // tab itself can tell that they lack it, until another is picked
  for (const [known, pick] of [[true, (t) => t.setModel('haiku')], [false, (t) => t.setModel('haiku')], [false, (t) => t.choose('fable', '')]]) {
    const { g, t, a } = await start(), NONE = 'There is no such model.';
    if (!known) g.host.modelOn = () => '';
    a.refuse(reason('model', 'model_not_found'), NONE); await agents(g, t, 2); g.agent(t).refuse(reason('model', 'model_not_found'), NONE); await settled();
    assert.deepStrictEqual([g.runs(t).map(([id]) => id), said(g, t).filter(([kind]) => kind !== 'busy')], [['a', 'b'], [['note', `${FIRST} doesn't have ${known ? 'Opus' : 'this model'}. This tab carries on with ${SECOND}.`], ['text', NONE], ['result', NONE]]]);
    assert.deepStrictEqual([g.busy(t), g.host.marksOf('a').length, t.onward.own.has('a')], [[true, false], known ? 1 : 0, !known]);
    pick(t); await g.say(t, 'again'); assert.strictEqual(g.runs(t).pop()[0], 'a');
  }

  // not a turn the user stopped, nor one during which they picked another account's row, or the group's from outside
  // it, though the account it gave them is used up by now: the tab goes where they said
  { const { g, t, a } = await start(); a.interrupt = () => {}; g.v.fire({ type: 'stop', sid: t.id }); a.refuse(five, WORDS); await settled();
    assert.deepStrictEqual([g.runs(t).length, g.busy(t), t.profile, t.onward.going, g.host.marksOf('a').length], [1, [true, false], 'a', false, 1]); }
  // but the turn of a message that was queued as they pressed Stop is: Claude Code goes to it from the stopped turn's
  // result, and says neither that it is idle nor that it works again. A refusal ahead of that result is still the
  // stopped turn's
  for (const refusedToo of [false, true]) {
    const { g, t, a } = await start(); await g.say(t, 'two'); const [, two] = t.turnMessages; a.interrupt = () => {}; g.v.fire({ type: 'stop', sid: t.id });
    if (refusedToo) for (let i = 0; i < 2; i++) a.emit({ kind: 'refusal', refusal: five, words: WORDS, sub: false }); assert.deepStrictEqual([t.onward.state, t.onward.going], ['', false]);
    a.emit({ kind: 'result', ok: false, duration_ms: 1, error: 'error_during_execution' }); a.waiting = []; a.waitingIds = []; a.taken(two.qid);
    g.store.holds = a.ids.slice(); a.refuse(five, WORDS); await agents(g, t, 2); assert.deepStrictEqual([g.runs(t)[1], g.busy(t)], [['b', [CARRY]], [true]], String(refusedToo)); }
  for (const [from, pick, to] of [['a', { id: 'b' }, 'b'], ['c', { group: 'personal' }, 'a']]) {
    const g = await open({ labels: BOTH }), t = g.tab(); t.setProfile(from); await g.say(t, 'go'); g.v.fire({ type: 'setProfile', sid: t.id, ...pick }); g.read('a', { session: 100 }); g.agent(t).refuse(five, WORDS); await settled();
    assert.deepStrictEqual([g.runs(t).map(([id]) => id), g.busy(t), t.profile, t.onward.going, said(g, t).some(([, text]) => text === WORDS)], [[from], [true, false], to, false, true]); }

  // a turn that Claude Code began by itself (a command in the background ended) is: no message of the user's is in it
  { const { g, t, a } = await start(); a.finish(); a.begin('a command ended'); a.refuse(five, WORDS); await agents(g, t, 2); assert.deepStrictEqual([g.runs(t)[1][1], g.bubbles(t)], [[CARRY], ['go']]); }

  // an account's own reason, once the tab goes on by itself: in Claude Code's words, or that it is signed out. With no
  // account left it is said as today, and what the tab itself knew of it goes with the turn
  { const { g, t, a } = await start(THREE); g.store.holds = [a.ids[0]]; a.refuse(LACKS, WORDS); await agents(g, t, 2); g.agent(t).refuse(reason('account', 'oauth_org_not_allowed'), 'Failed to authenticate: Your organization has turned this off. Ask it.'); await agents(g, t, 3);
    assert.strictEqual(g.lines(t)[1], `${SECOND} was refused: Your organization has turned this off. This tab carries on with ${THIRD}.`);
    const own = () => [...t.onward.own].flatMap(([id, marks]) => marks.map((m) => `${id} ${m.why}`)).sort(); assert.deepStrictEqual(own(), ['b account']);
    g.agent(t).refuse(reason('account', 'authentication_failed'), 'Failed to authenticate: The login was revoked'); await settled();
    assert.deepStrictEqual([g.runs(t).length, g.busy(t), g.lines(t)[2], g.box(t)], [3, [true, false], `${THIRD}'s login no longer works: The login was revoked. Sign in again.`, '']);
    assert.deepStrictEqual([own(), g.host.marksOf('b').length, g.host.marksOf('c').length], [[], 1, 1]); }

  // ---- the event on a limit that comes ahead of a refusal
  // with none behind it (a /compact refused by a limit) it marks, and is shown as today, just before what comes next;
  // what only tells the tab's state isn't that. One that says a limit is near is shown at once
  { const { g, t, a } = await start(); a.emit(REJECTED); a.emit({ kind: 'context', percent: 3, used: 3, max: 100 }); assert.deepStrictEqual([g.host.marksOf('a').length, g.lines(t)], [1, []]);
    a.finish(); assert.deepStrictEqual([g.runs(t).length, said(g, t)], [1, [['busy', true], ['note', 'rate limit: rejected'], ['text', 'answer to go'], ['result', undefined], ['busy', false]]]);
    a.begin('more'); a.emit({ ...REJECTED, status: 'allowed_warning' }); assert.strictEqual(g.lines(t).pop(), 'rate limit: allowed_warning'); }
  // it comes ahead of whatever is shown next, or ends the turn
  { const { g, t, a } = await start(); for (const ev of [{ kind: 'refusal', refusal: five, words: WORDS, sub: true }, { kind: 'loginFailed', text: 'Failed to authenticate' }, { kind: 'text', text: 'A word.' }, { kind: 'error', text: 'it went wrong' }, { kind: 'result', ok: false, duration_ms: 1 }, { kind: 'busy', busy: false }]) {
    a.emit(REJECTED); const n = g.lines(t).length; a.emit(ev); assert.strictEqual(g.lines(t)[n], 'rate limit: rejected', ev.kind); } }
  // in a tab that follows no group it is shown at once too, and a refusal there leaves the tab no marks of its own
  for (const labels of [BOTH, {}]) { const { g, t, a } = await start(labels); t.alone = true; a.emit(REJECTED); assert.deepStrictEqual(g.lines(t), ['rate limit: rejected']); a.refuse(five, WORDS); await settled(); assert.strictEqual(t.onward.own.size, 0); }

  // ---- the numbers: refused at the second account too, by another limit: two lines, and one result with the time, the
  // cost and the tokens of all three parts. The first part's result comes behind its refusal, and is waited for
  { const { g, t, a } = await start(THREE), { emit } = a, behind = []; a.finish(); await g.say(t, 'again'); g.store.holds = a.ids.slice();
    a.emit = (ev) => { if (ev.kind === 'result' || ev.kind === 'busy') behind.push(ev); else emit(ev); };
    a.refuse(five, WORDS); await until(() => t.profile === 'b'); await new Promise((r) => setTimeout(r, 20)); assert.strictEqual(a.disposed, false);
    a.emit = emit; counts(a, 1000, 0.1, 0.5, { input: 1, cache_read: 2, cache_write: 3, output: 4 }); for (const ev of behind) a.emit(ev);
    await agents(g, t, 2); const b = g.agent(t); assert.strictEqual(b.o.costBefore, 0.5);
    counts(b, 200, 0.02, 0.52, { input: 10, cache_read: 20, output: 40 }); b.refuse(week, "You've hit your weekly limit"); await agents(g, t, 3);
    const c = g.agent(t); counts(c, 30, 0.003, 0.523, { input: 100, cache_read: 200, cache_write: 300, output: 400 }); await g.say(t, 'next'); c.finish();
    const results = () => g.events(t).filter((e) => e.kind === 'result').slice(1), [end] = results();
    assert.deepStrictEqual([results().length, end.ok, end.duration_ms, end.costTurn.toFixed(4), end.cost, end.usage, t.costSoFar], [1, true, 1230, '0.1230', 0.523, { input: 111, cache_read: 222, cache_write: 303, output: 444 }, 0.523]);
    assert.deepStrictEqual(g.lines(t), [LINE, `${SECOND} hit its weekly limit and is out until Sunday 8:00 AM. This tab carries on with ${THIRD}.`]);
    // the next turn has its own, right behind it too
    c.finish(); assert.deepStrictEqual([results()[1].duration_ms, results()[1].usage.input], [30, 100]); }
  // the result of a chat's first turn has the chat's cost, and no `costTurn`: a part like that, whichever it is, leaves
  // the cost of the whole turn unsaid, as after any first turn. The rest is there. A part that gives no cost at all is
  // in the next one's, which counts from the last that was given
  for (const [whole, ...parts] of [[undefined, [undefined, 5], [2, 7]], [undefined, [undefined, 5], [1, 6], [1, 7]], [undefined, [undefined, undefined], [undefined, 5], [2, 7]], [undefined, [1, 5], [undefined, 7]], [2, [undefined, undefined], [2, 7]]]) {
    const { g, t } = await start(THREE); for (const [i, [costTurn, cost]] of parts.entries()) { const last = i === parts.length - 1; counts(g.agent(t), 10, costTurn, cost, { input: 1 }); if (last) g.agent(t).finish(); else { g.agent(t).refuse(five, WORDS); await agents(g, t, i + 2); } }
    const { duration_ms, costTurn, cost, usage } = g.events(t).find((e) => e.kind === 'result'); assert.deepStrictEqual([costTurn, cost, duration_ms, usage.input], [whole, 7, 10 * parts.length, parts.length], JSON.stringify(parts)); }

  // a turn that went on and ends with no result leaves nothing to the next: its process died, or its account's profile
  // is being removed, which ends the process at once, with no word of its own any more
  for (const ends of [(g, b) => { b.ended = true; b.emit({ kind: 'error', text: 'it crashed' }); b.emit({ kind: 'busy', busy: false }); }, async (g, b) => { b.emit(REJECTED); b.interrupt = () => {}; await require('../src/profileActions').endProfileRuns(g.m.perch, g.m.perch.profileOf('b')); }]) {
    const { g, t, a } = await start(THREE); counts(a, 1000, 0.1, 0.1, { input: 1 }); a.refuse(five, WORDS); await agents(g, t, 2); await ends(g, g.agent(t)); assert.deepStrictEqual([t.busy, t.onward.going], [false, false]);
    await g.say(t, 'next'); const next = g.agent(t); counts(next, 30, 0.003, 0.103, { input: 100 }); next.finish(); const { duration_ms, usage } = g.events(t).filter((e) => e.kind === 'result').pop();
    assert.deepStrictEqual([g.runs(t).length, duration_ms, usage, g.lines(t).includes('rate limit: rejected')], [3, 30, { input: 100 }, false]); }

  // ---- what goes to the next process
  // a first message the file doesn't hold goes again as the turn's beginning, ahead of the others, and nothing is said
  // of a stop. Each can be asked back from there, and the working time goes on
  { const { g, t, a } = await start(), since = t.busySince; await g.say(t, 'two'); a.refuse(five, WORDS); await agents(g, t, 2);
    assert.deepStrictEqual([g.runs(t)[1][1], g.bubbles(t), t.turnMessages.map((m) => [m.composed.text, m.up, !!m.qid]), t.busySince, t.periods.map((p) => p.profile)], [['go', 'two'], ['go', 'two'], [['go', true, true], ['two', false, true]], since, ['b']]); }

  // also where it holds a queued one, as a turn took that up: whose bubble is an ordinary one then, whatever was said
  { const { g, t, a } = await start(); await g.say(t, 'two'); const [, { qid }] = t.turnMessages; g.store.holds = [a.ids[1]]; a.unqueue = async () => ({ ok: false, why: 'taken' }); a.refuse(five, WORDS); await agents(g, t, 2);
    assert.deepStrictEqual([g.runs(t)[1][1], g.events(t).filter((e) => e.kind === 'dequeued' && e.qid === qid).length, t.history.find((h) => h.text === 'two').queued], [['go'], 1, false]); }

  // the old process can begin its next turn in the midst of being asked, with what is first in its queue: that is asked
  // back last, so that what goes again was typed after what a turn has taken up
  { const { g, t, a } = await start(), { unqueue } = a; for (const text of ['two', 'three', 'four']) await g.say(t, text); g.store.holds = [a.ids[0]];
    a.unqueue = (qid) => { const r = unqueue.call(a, qid); if (a.waiting.length === 2) { g.store.holds.push(a.ids[a.sent.map(String).indexOf(String(a.waiting.shift()))]); a.waitingIds.shift(); } return r; };
    a.refuse(five, WORDS); await agents(g, t, 2); assert.deepStrictEqual(g.runs(t)[1][1], [CARRY, 'three', 'four']); }

  // a file that can't be read holds nothing: that is in the output
  { const { g, t, a } = await start(); g.store.holds = [a.ids[0]]; g.store.failHolds = 'EIO: it broke'; a.refuse(five, WORDS); await agents(g, t, 2); assert.deepStrictEqual([g.runs(t)[1][1], g.m.ui.traces.filter((l) => l.includes('EIO: it broke')).length], [['go'], 1]); }

  // one that went again is asked for by each id it went under: the first may be what the file has, read by now
  for (const under of [0, 1]) { const { g, t, a } = await start(THREE); g.store.failHolds = 'EIO: it broke'; a.refuse(five, WORDS); await agents(g, t, 2); const b = g.agent(t); g.store.failHolds = ''; g.store.holds = [[a, b][under].ids[0]]; b.refuse(five, WORDS); await agents(g, t, 3); assert.deepStrictEqual(g.runs(t).slice(1), [['b', ['go']], ['c', [CARRY]]]); }

  // it is asked for the messages of the turn that was refused, in the conversation the tab is on
  { const { g, t, a } = await start(); a.finish(); await g.say(t, 'again'); g.store.holds = a.ids.slice(); a.refuse(five, WORDS); await agents(g, t, 2);
    assert.deepStrictEqual([g.store.holdsAsked, g.runs(t)[1][1]], [[[t.agentSessionId, [a.ids[1]], { dir: t.workdir() }]], [CARRY]]); }

  // a /clear and a message queued behind it: the old process runs the /clear at once, and is in another conversation
  // then. The tab stays where the stopped turn is, and both go again, behind the message that carries on
  { const { g, t, a } = await start(), was = t.agentSessionId; await g.say(t, '/clear'); await g.say(t, 'after'); g.store.holds = [a.ids[0]]; a.unqueue = async () => ({ ok: false, why: 'taken' });
    a.refuse(five, WORDS); a.taken(t.turnMessages[1].qid); a.cleared('elsewhere'); a.emit({ kind: 'result', ok: true, duration_ms: 500 }); await agents(g, t, 2); const b = g.agent(t);
    assert.deepStrictEqual([t.agentSessionId, b.o.resume, g.runs(t)[1][1], g.store.holdsAsked.map(([id, ids]) => [id, ids])], [was, was, [CARRY, '/clear', 'after'], [[was, a.ids]]]);
    b.finish(); b.cleared('fresh'); const { duration_ms, costTurn } = g.events(t).find((e) => e.kind === 'result'); assert.deepStrictEqual([t.agentSessionId, duration_ms, costTurn], ['fresh', 2, undefined]); }

  // refused again in the turn that the message that carries on began, two of the user's still queued behind it, or the
  // first of them taken up in that turn, and then not asked back: it goes ahead again. Not once it was answered, and
  // that first one refused
  for (const [takenUp, answered] of [[false, false], [true, false], [false, true]]) {
    const { g, t, a } = await start(THREE); await g.say(t, 'two'); await g.say(t, 'three'); g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await agents(g, t, 2); const b = g.agent(t), asked = [], { unqueue } = b; b.unqueue = (qid) => { asked.push(qid); return unqueue.call(b, qid); };
    if (takenUp) b.taken(b.waitingIds[0]); if (answered) b.finish();
    b.refuse(five, WORDS); await agents(g, t, 3); assert.deepStrictEqual([g.runs(t).slice(1), asked.length], [[['b', [CARRY, 'two', 'three']], ['c', [...(answered ? [] : [CARRY]), 'two', 'three']]], takenUp || answered ? 1 : 2]); }

  // work in the background ends with the process: Claude is told so, at a second move too, and not in a later turn. The
  // time in the message is the refusal's
  { const { g, t, a } = await start(THREE), over = gate(), told = (background, stoppedAt) => W.carryOnText({ stoppedAt, now: stoppedAt, background });
    g.store.holds = [a.ids[0]]; a.emit({ kind: 'background', tasks: [{ id: 'bg-1', description: 'npm test' }] }); knobs.keepDone = over.shut; a.refuse(five, WORDS); await until(() => a.disposed); g.at(15, 56); over.open(); delete knobs.keepDone; await agents(g, t, 2);
    g.agent(t).refuse(five, WORDS); await agents(g, t, 3); assert.deepStrictEqual(g.runs(t).slice(1), [['b', [told(true, at(24, 15, 54))]], ['c', [told(true, at(24, 15, 56))]]]);
    g.agent(t).finish(); g.at(16, 30); await g.say(t, 'next'); const again = g.agent(t); g.store.holds = [again.ids[0]]; again.refuse({ ...five, ends: at(24, 21, 0) }, WORDS); await agents(g, t, 5);
    assert.deepStrictEqual(g.runs(t).slice(3), [['a', ['next']], ['b', [told(false, at(24, 16, 30))]]]); }

  // what went once with the turn's first message: held, it has been said; not held, it goes again with it. A sentence
  // for the record that came in during the turn is said with the next that goes
  for (const held of [true, false]) {
    const { g, t, a } = await start(); a.finish(); g.v.fire({ type: 'setPack', sid: t.id, pack: 'pstack' }); t.handoff = { text: 'EARLIER', fits: true, messages: 1 }; t.records.push(RECORD('10:00')); g.m.perch.showTldr(t, TLDR);
    await g.say(t, 'again'); const was = g.agent(t), n = g.runs(t).length, whole = (records) => new RegExp(`^EARLIER\n\n${[records, blockOf(TLDR)].map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\n\n')}\n\nagain\n\n<skill_pack>\n[^]*pstack`);
    assert.match(String(was.sent[0]), whole(RECORD('10:00'))); t.records.push(RECORD('10:05'));
    g.store.holds = held ? was.ids.slice() : []; was.refuse(five, WORDS); await agents(g, t, n + 1); const [first, ...more] = g.runs(t)[n][1], left = () => [t.handoff, t.records, t.recordsGone, t.tldr, t.packTold];
    if (held) assert.deepStrictEqual([first, left()], [CARRY, [null, [RECORD('10:05')], 1, null, 'pstack']]); else assert.match(first, whole(`${RECORD('10:00')} ${RECORD('10:05')}`));
    g.agent(t).finish(); assert.deepStrictEqual([more, left()], [[], [null, held ? [RECORD('10:05')] : [], held ? 1 : 2, null, 'pstack']]); }
  // a sentence counts once: one that went with a queued message, wherever that is in the queue, is let go as the turn
  // before it ends, and not again by the file's word. One that came in since has gone with none, and is still there
  { const { g, t, a } = await start(); await g.say(t, 'two'); t.records.push(RECORD('10:00')); await g.say(t, 'three'); await g.say(t, 'four'); a.finish(); t.records.push(RECORD('10:05')); assert.deepStrictEqual([a.sent.slice(1).map(String), t.records], [['two', `${RECORD('10:00')}\n\nthree`, 'four'], [RECORD('10:05')]]);
    g.store.holds = a.ids.slice(); a.refuse(five, WORDS); await agents(g, t, 2); assert.deepStrictEqual([g.runs(t)[1][1], t.records, t.recordsGone], [[CARRY], [RECORD('10:05')], 1]); }

  // behind the message that carries on stands word of another skill pack, where the stopped turn couldn't be told, and
  // nothing else
  { const { g, t, a } = await start(); a.finish(); g.v.fire({ type: 'setPack', sid: t.id, pack: 'pstack' }); t.setIde(true); g.m.ui.editor = { document: { uri: { scheme: 'file', fsPath: path.join(g.m.home, 'one.js') }, languageId: 'javascript', getText: () => '' } };
    await g.say(t, '/compact'); const was = g.agent(t), n = g.runs(t).length; g.store.holds = was.ids.slice(); was.refuse(five, WORDS); await agents(g, t, n + 1); const [told] = g.runs(t)[n][1];
    assert.ok(told.startsWith(`${CARRY}\n\n<skill_pack>\n`) && told.endsWith('\n</skill_pack>') && told.includes('pstack'), told); g.agent(t).finish(); assert.strictEqual(t.packTold, 'pstack'); }

  // pictures and files go along, with a message that goes again and with one typed meanwhile, whose bubble has them
  { const { g, t, a } = await start(), notes = path.join(g.m.home, 'notes.txt'), over = gate(); fs.writeFileSync(notes, 'notes'); await send(g, t, 'two', { images: [PIC] });
    g.store.holds = [a.ids[0]]; knobs.keepDone = over.shut; a.refuse(five, WORDS); await until(() => a.disposed);
    g.v.fire({ type: 'drop', sid: t.id, uris: [`file://${notes}`] }); await send(g, t, 'late', { images: [PIC, PIC], chips: t.chips.map((c) => c.id) }); const { qid, ...late } = g.events(t).filter((e) => e.kind === 'user').pop();
    assert.deepStrictEqual([late, !!qid, t.chips], [{ kind: 'user', text: 'late', queued: true, images: 2, thumbs: [THUMB, THUMB], tag: 'notes.txt' }, true, []]);
    over.open(); await agents(g, t, 2); const b = g.agent(t);
    assert.deepStrictEqual([b.sent.map(String), b.images], [[CARRY, 'two', `late${filesBlock('claude', [notes])}`], [[], [SENT], [SENT, SENT]]]);
    assert.deepStrictEqual([g.bubbles(t), t.thumbs, t.kept, t.queuedClaudeSends.get(t.history.find((h) => h.qid === qid)).chips.map((c) => c.path)], [['go', 'two', 'late'], [], [[THUMB], [THUMB, THUMB]], [notes]]); }

  // ---- messages typed meanwhile
  // nothing starts for them; one is taken back with ×; the topic is asked for, and the profile noted as used, once they
  // go, for the last of them and on the account they go to
  { const { g, t, a } = await start(), over = gate(), { perch } = g.m, topics = [], used = []; perch.nameTopic = async (s, text) => { topics.push([text, s.profile]); }; perch.noteProfileUsed = (id) => { used.push(id); };
    g.store.holds = [a.ids[0]]; knobs.keepDone = over.shut; a.refuse(five, WORDS); await until(() => a.disposed); for (const text of ['late', 'later', 'last']) await g.say(t, text);
    assert.deepStrictEqual([g.runs(t).length, topics, used, g.bubbles(t), t.toTab().queued], [1, [], [], ['go', 'late', 'later', 'last'], 0]);
    g.v.fire({ type: 'unqueue', sid: t.id, qid: g.events(t).find((e) => e.text === 'later').qid }); await flush(); assert.deepStrictEqual(g.bubbles(t), ['go', 'late', 'last']);
    over.open(); await agents(g, t, 2); assert.deepStrictEqual([g.runs(t)[1][1], topics, used, t.queue], [[CARRY, 'late', 'last'], [['last', 'b']], ['b'], []]);
    g.agent(t).finish(); g.agent(t).finish(); g.agent(t).finish(); assert.deepStrictEqual([g.busy(t), g.events(t).filter((e) => e.kind === 'dequeued').length, t.turnMessages], [[true, false], 2, []]); }

  // a Stop drops none of them, as it does Codex's: each is in the box, or was sent
  { const { g, t, a } = await start(), asked = gate(); await g.say(t, 'two'); a.unqueue = () => asked.shut; a.refuse(five, WORDS); await g.say(t, 'late'); g.v.fire({ type: 'stop', sid: t.id }); asked.open({ ok: true }); await until(() => g.box(t));
    assert.deepStrictEqual(['two', 'late'].map((text) => [g.box(t).split('\n\n'), ...g.runs(t).slice(1).map(([, sent]) => sent)].filter((there) => there.includes(text)).length), [1, 1]); }

  // a command typed then goes behind another message, so Claude Code runs it, though a conversation from before a
  // switch still waits to go ahead of the first: its file stays for the next message
  { const g = await open({ labels: BOTH }), t = g.tab(), notes = path.join(g.m.home, 'notes.txt'), over = gate(); fs.writeFileSync(notes, 'notes'); t.handoff = { text: 'EARLIER', fits: true, messages: 1 }; await g.say(t, 'go'); const a = g.agent(t);
    knobs.keepDone = over.shut; a.refuse(five, WORDS); await until(() => a.disposed); g.v.fire({ type: 'drop', sid: t.id, uris: [`file://${notes}`] }); await send(g, t, '/compact', { chips: t.chips.map((c) => c.id) });
    over.open(); await agents(g, t, 2); assert.deepStrictEqual([g.runs(t)[1][1], t.chips.map((c) => c.path)], [['EARLIER\n\ngo', '/compact'], [notes]]); }

  // with nothing in it, its only file gone, one is not kept
  { const { g, t, a } = await start(), notes = path.join(g.m.home, 'gone.txt'), over = gate(); fs.writeFileSync(notes, 'notes'); g.v.fire({ type: 'drop', sid: t.id, uris: [`file://${notes}`] }); fs.rmSync(notes);
    knobs.keepDone = over.shut; a.refuse(five, WORDS); await until(() => a.disposed); await send(g, t, '', { chips: t.chips.map((c) => c.id) }); assert.deepStrictEqual([g.lines(t).pop(), t.queue], ['1 file not found, so nothing was sent', []]); over.open(); await agents(g, t, 2); assert.deepStrictEqual(g.runs(t)[1][1], ['go']); }

  // ---- while the old process ends
  // what it says of its background passes, a note, a call it allowed, and a secret found. A further refusal marks, that
  // there was an error is in the output, without its words, which can name the account, and that a turn took a message
  // up is the file's to say
  { const { g, t, a } = await start(), asked = gate(); await g.say(t, 'two'); g.store.holds = [a.ids[0]]; a.unqueue = () => asked.shut; a.refuse(five, WORDS); const before = g.events(t).length;
    for (const ev of [{ kind: 'note', text: 'a note' }, { kind: 'allowed', tool: 'Bash', input: { command: 'ls' }, from: 'user' }, { kind: 'secretFound', outcome: 'unchecked', tool: 'Bash', rules: [], why: 'time' }, { kind: 'background', tasks: [{ id: 'bg-1', description: 'npm test' }] },
      { kind: 'dequeued', qid: t.turnMessages[1].qid }, { kind: 'busy', busy: true }, { kind: 'context', percent: 90, used: 90, max: 100 }, { ...REJECTED, limit: 'seven_day' }, { kind: 'refusal', refusal: week, words: 'Weekly.', sub: false }, { kind: 'text', text: 'Weekly.' }, { kind: 'error', text: 'it went wrong' }]) a.emit(ev);
    assert.deepStrictEqual([g.events(t).slice(before).map((e) => e.kind), t.background.length, g.host.marksOf('a').map((m) => m.limit).sort(), ['it went wrong', 'its process gave an error on its way out'].map((x) => g.m.ui.traces.filter((l) => l.includes(x)).length)], [['note', 'note', 'note'], 1, ['five_hour', 'seven_day'], [0, 1]]);
    asked.open({ ok: true }); await agents(g, t, 2); assert.deepStrictEqual([g.runs(t)[1][1], g.busy(t)], [[W.carryOnText({ stoppedAt: g.now(), now: g.now(), background: true }), 'two'], [true]]); }

  // each step is in the output, with the ids of the tab and the accounts: no address, and no words of a message
  { const { g, t, a } = await start(), over = gate(); await g.say(t, 'two'); await g.say(t, 'three'); knobs.givesBack = 1; knobs.keepDone = over.shut; g.store.holds = [a.ids[0]]; const { traces } = g.m.ui, n = traces.length;
    a.refuse(five, WORDS); await until(() => a.disposed); await g.say(t, 'late'); over.open(); await agents(g, t, 2);
    assert.deepStrictEqual(traces.slice(n).flatMap((l) => l.split(`tab ${t.id.slice(0, 8)}: `).slice(1)), ['a refused the turn (limit): it is to go on with another account', '1 of 2 queued messages were given back', 'a → b',
      "its process has ended; the conversation has 1 of the turn's 3 messages", 'it goes on with b: told to carry on, 2 messages again, 1 typed meanwhile']); }

  // nothing it does is waited for without end: not its word on what is queued, nor its result, nor that it is gone
  { const { g, t, a } = await start(), { emit } = a; await g.say(t, 'two'); g.m.perch.letGoMs = 20; knobs.keepDone = new Promise(() => {}); g.store.holds = [a.ids[0]]; a.unqueue = () => new Promise(() => {}); a.emit = (ev) => { if (ev.kind !== 'result' && ev.kind !== 'busy') emit(ev); };
    a.refuse(five, WORDS); await agents(g, t, 2); assert.deepStrictEqual([g.runs(t)[1][1], g.m.ui.traces.filter((l) => /hasn't ended/.test(l)).length], [[CARRY, 'two'], 1]); }
  // nor does it end the run that it can't be asked for what is queued
  { const { g, t, a } = await start(); await g.say(t, 'two'); g.store.holds = [a.ids[0]]; a.unqueue = async () => { throw new Error('no such request'); }; a.refuse(five, WORDS); await agents(g, t, 2); assert.deepStrictEqual(g.runs(t)[1], ['b', [CARRY, 'two']]); }

  // closed on the way: nothing starts, whichever wait it was in, nothing is said, and the wait's clock is stopped
  { const { setTimeout: set, clearTimeout: clear } = global, clocks = new Set(); global.setTimeout = (f, ms, ...more) => { const x = set(f, ms, ...more); if (ms === 2000) clocks.add(x); return x; }; global.clearTimeout = (x) => { clocks.delete(x); clear(x); };
    for (const where of ['asking back', 'ending', 'asking the file']) {
      closeAll();   // no earlier window's clock is counted with this one's
      const { g, t, a } = await start(), over = gate(); let there = where === 'asking back'; await g.say(t, 'two'); if (there) a.unqueue = () => over.shut; else if (where === 'ending') knobs.keepDone = over.shut; else t.holds = async () => { there = true; await over.shut; return new Set(a.ids); };
      clocks.clear(); a.refuse(five, WORDS); await until(() => there || (knobs.keepDone && a.disposed)); const lines = g.lines(t); assert.strictEqual(clocks.size, where === 'asking back' ? 1 : 0);
      g.v.fire({ type: 'close', sid: t.id }); const steps = g.m.ui.traces.length; await settled(); assert.strictEqual(clocks.size, 0, where);
      over.open({ ok: true }); await settled(); assert.deepStrictEqual([g.runs(t).length, a.disposed, g.lines(t), g.m.ui.traces.slice(steps)], [1, true, lines, []], where); }
    Object.assign(global, { setTimeout: set, clearTimeout: clear }); }

  // what a turn's end would have done waits for it, or is done now where the next process has what it was for: a copy
  // that has an id of its own is its items' chat, and the note of a restart is given
  { const { g, t, a } = await start(), copied = []; g.m.perch.itemsCopied = (...args) => { copied.push(args); };
    t.copying = { of: 'the original' }; t.restartWhenIdle = 'This tab restarted.'; g.v.fire({ type: 'setPack', sid: t.id, pack: 'pstack' }); const takesUp = g.lines(t); g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await agents(g, t, 2);
    assert.deepStrictEqual([copied, g.lines(t), t.pack === 'pstack'], [[['the original', t.agentSessionId]], [...takesUp, LINE, 'This tab restarted.'], false]);
    g.agent(t).finish(); assert.deepStrictEqual([t.pack, copied.length, g.lines(t).filter((l) => l === 'This tab restarted.').length], ['pstack', 1, 1]); }
  { const { g, t, a } = await start(), copied = []; g.m.perch.itemsCopied = (...args) => { copied.push(args); }; t.copying = { of: t.agentSessionId }; a.refuse(five, WORDS); await agents(g, t, 2); assert.deepStrictEqual(copied, [], 'not a copy yet'); }

  // ---- nothing to go on with after all
  // the other account turns out signed out only as the next is chosen: the turn ends as in no group. What Claude Code
  // gave back is in the box, once, its file too, with what was typed meanwhile behind it. A picture can't be put there
  { const plain = await start({}), { g, t, a } = await start(); plain.a.refuse(LACKS, WORDS); goesUnseen(g, 'b'); a.refuse(LACKS, WORDS); assert.strictEqual(t.onward.state, 'moving'); await idle(t);
    assert.deepStrictEqual([said(g, t), g.runs(t).length, a.disposed, t.onward.going, g.store.holdsAsked], [said(plain.g, plain.t), 1, false, false, undefined]); }
  for (const pictures of [1, 3]) {
    const { g, t, a } = await start(), notes = path.join(g.m.home, 'notes.txt'), asked = gate(), { unqueue } = a; fs.writeFileSync(notes, 'notes'); await g.say(t, 'two');
    g.v.fire({ type: 'drop', sid: t.id, uris: [`file://${notes}`] }); await send(g, t, 'three', { images: Array(pictures).fill(PIC), chips: t.chips.map((c) => c.id) }); assert.deepStrictEqual(t.chips, []); a.unqueue = (qid) => asked.shut.then(() => unqueue.call(a, qid));
    a.refuse(LACKS, WORDS); await g.say(t, 'late'); g.signOut('b'); asked.open(); await idle(t);
    assert.deepStrictEqual([g.runs(t).length, g.box(t), t.chips.map((c) => c.path), g.bubbles(t), g.busy(t), t.turnMessages, t.queue], [1, 'two\n\nthree\n\nlate', [notes], ['go'], [true, false], [], []]);
    assert.strictEqual(g.lines(t).pop(), pictures === 1 ? "A picture couldn't go back in the box: add it again." : "3 pictures couldn't go back in the box: add them again."); }
  // what one that was given back had along never got there: it goes with the next message
  { const { g, t, a } = await start(), asked = gate(), { unqueue } = a; await g.say(t, 'two'); t.records.push(RECORD('10:00')); await g.say(t, 'three'); await g.say(t, 'four'); a.unqueue = (qid) => asked.shut.then(() => unqueue.call(a, qid)); a.refuse(LACKS, WORDS); g.signOut('b'); asked.open(); await idle(t); assert.strictEqual(g.box(t), 'two\n\nthree\n\nfour');
    await g.say(t, 'again'); assert.deepStrictEqual([g.runs(t).length, a.sent.map(String)], [1, ['go', 'two', `${RECORD('10:00')}\n\nthree`, 'four', `${RECORD('10:00')}\n\nagain`]]); }
  // so with one that wasn't given back, or that the process had as it ended by itself, unless the file has it. What the
  // refused turn's own message had along isn't said again
  for (const ended of [false, true]) for (const held of [false, true]) for (const had of ['go', 'three']) {
    const g = await open({ labels: BOTH }), t = g.tab(), asked = gate(); for (const text of ['go', 'two', 'three', 'four']) { if (text === had) t.records.push(RECORD('10:00')); await g.say(t, text); }
    const a = g.agent(t); g.store.holds = a.ids.slice(0, held ? 4 : 1); a.unqueue = () => asked.shut; a.refuse(LACKS, WORDS); g.signOut('b'); if (ended) { a.ended = true; a.emit({ kind: 'error', text: 'it crashed' }); a.emit({ kind: 'busy', busy: false }); }
    asked.open({ ok: false, why: 'taken' }); await idle(t); await settled(); const box = g.box(t); await g.say(t, 'again');
    assert.deepStrictEqual([box, g.runs(t).length, String(g.agent(t).sent.at(-1))], [held ? '' : 'two\n\nthree\n\nfour', ended ? 2 : 1, held || had === 'go' ? 'again' : `${RECORD('10:00')}\n\nagain`], `${ended} ${held} ${had}`); }
  // it isn't gone on with on the refused account either, which has room again as it was signed in anew
  { const { g, t, a } = await start(), asked = gate(); a.unqueue = () => asked.shut; await g.say(t, 'two'); a.refuse(five, WORDS); g.signIn('a'); asked.open({ ok: true }); await idle(t); assert.deepStrictEqual([g.runs(t).length, g.lines(t), g.box(t)], [1, ['rate limit: rejected'], 'two']); }

  // Claude Code can drop a message, and say a turn took it up: the file settles it here too, once the process is idle.
  // Between the refused turn and that of a message it did take up it may have been idle for a moment, or not (its word
  // of it left out): neither is the turn's end. Refused again in that one, now with an account to go on with, the run
  // settles them itself, and nothing asks later
  const dropped = async (moment) => {
    const { g, t, a } = await start(), { emit } = a; await g.say(t, 'two'); await g.say(t, 'three'); const [, two] = t.turnMessages; a.unqueue = async () => ({ ok: false, why: 'taken' }); g.store.holds = [a.ids[0]]; goesUnseen(g, 'b');
    if (!moment) a.emit = (ev) => { if (ev.kind !== 'busy') emit(ev); };
    a.refuse(LACKS, WORDS); a.emit = emit; a.waiting = []; a.waitingIds = []; return { g, t, a, takesUp: () => { a.taken(two.qid); a.begin('two'); } }; };
  { const { g, t, a } = await dropped(true); g.store.holds.push(a.ids[1]); await until(() => g.box(t)); assert.deepStrictEqual([g.runs(t).length, t.busy, g.box(t), g.bubbles(t), g.store.holdsAsked.length], [1, false, 'three', ['go', 'two'], 1]);
    await g.say(t, 'next'); a.finish(); await settled(); assert.deepStrictEqual([t.busy, g.box(t), g.store.holdsAsked.length], [false, '', 1], 'once'); }
  { const { g, t } = await dropped(true), asked = gate(), bubbles = () => t.history.filter((h) => h.kind === 'user').length; t.holds = () => asked.shut; await idle(t); g.v.fire({ type: 'close', sid: t.id }); asked.open(new Set()); await settled(); assert.strictEqual(bubbles(), 3, 'closed as it is asked: nothing of the tab changes'); }
  for (const moment of [false, true]) {
    { const { g, t, a, takesUp } = await dropped(moment); takesUp(); await until(() => !t.onward.state); await settled(); assert.deepStrictEqual([t.busy, g.box(t), g.busy(t)], [true, '', [true]], String(moment));
      g.store.holds.push(a.ids[1]); a.finish(); await until(() => g.box(t)); assert.deepStrictEqual([g.runs(t).length, t.busy, g.box(t), g.bubbles(t)], [1, false, 'three', ['go', 'two']]); }
    { const { g, t, a, takesUp } = await dropped(moment); takesUp(); await until(() => !t.onward.state); g.store.holds.push(a.ids[1]); g.signIn('b'); a.refuse(LACKS, WORDS); await agents(g, t, 2); assert.deepStrictEqual([g.runs(t)[1], g.store.holdsAsked.length], [['b', [CARRY, 'three']], 1]);
      g.agent(t).finish(); g.agent(t).finish(); await settled(); assert.deepStrictEqual([t.busy, g.box(t), g.store.holdsAsked.length], [false, '', 1]); }
  }
  // or the tab lets that process go in the middle of a turn, the account's profile being removed: it may write to the
  // file till it is gone, so that is asked then, or in letGoMs where it doesn't end
  for (const ends of [true, false]) {
    const { g, t, a, takesUp } = await dropped(false), { perch } = g.m, over = gate(); takesUp(); await until(() => !t.onward.state); a.interrupt = () => {}; knobs.keepDone = over.shut; if (!ends) { perch.letGoMs = 20; g.store.holds.push(a.ids[1]); }
    await require('../src/profileActions').endProfileRuns(perch, perch.profileOf('a')); assert.deepStrictEqual([a.disposed, t.busy, t.onward.going], [true, false, false]);
    if (ends) { await settled(); assert.deepStrictEqual([g.store.holdsAsked, g.box(t)], [undefined, ''], 'not yet'); g.store.holds.push(a.ids[1]); over.open(); }
    await until(() => g.box(t)); assert.deepStrictEqual([g.box(t), g.bubbles(t), g.store.holdsAsked.length], ['three', ['go', 'two'], 1], String(ends)); }
  // a /clear that it ran meanwhile: the tab follows it there now, and both files are asked
  { const { g, t, a } = await start(), was = t.agentSessionId; await g.say(t, '/clear'); await g.say(t, 'after'); a.unqueue = async () => ({ ok: false, why: 'taken' }); goesUnseen(g, 'b'); g.store.holds = a.ids.slice(0, 2);
    a.refuse(LACKS, WORDS); a.waiting = []; a.waitingIds = []; a.cleared('elsewhere'); a.begin('/clear'); await until(() => !t.onward.state); a.finish(); await until(() => g.box(t)); assert.deepStrictEqual([t.agentSessionId, g.store.holdsAsked.map(([id]) => id), g.box(t)], ['elsewhere', [was, 'elsewhere'], 'after']); }
  // what a run left is asked for in each conversation the tab was in since, at the end as by a later run, whatever was
  // said of it. Here `one` was taken up ahead of a /clear, `two` behind it, where the next run went nowhere either,
  // `three` behind one more, and `four` and `five` were dropped, though a turn that had `four` is said to have ended,
  // so that its bubble stays. The later run is for a message typed since: that is no one's left, and goes again as its
  // turn's beginning
  for (const again of [false, true]) {
    const { g, t, a } = await start(), files = {}, { emit } = a, nowhere = async (...texts) => { for (const text of texts) await g.say(t, text); g.signIn('b'); goesUnseen(g, 'b'); a.refuse(LACKS, WORDS); await until(() => !t.onward.state); a.running = true; };
    t.holds = async (ids, id) => new Set(ids.filter((x) => (files[id] || []).includes(x))); a.unqueue = async () => ({ ok: false, why: 'taken' }); a.emit = (ev) => { if (ev.kind !== 'busy') emit(ev); };
    await nowhere('one', 'three'); files[t.agentSessionId] = a.ids.slice(0, 2); a.cleared('second'); await nowhere('two', 'four', 'five'); files.second = [a.ids[3]]; a.cleared('third'); files.third = [a.ids[2]];
    a.taken(t.turnMessages.find((m) => m.composed.text === 'four').qid); a.emit({ kind: 'result', ok: true, duration_ms: 1 }); a.emit = emit; assert.deepStrictEqual([g.runs(t).length, t.busy, g.box(t)], [1, true, '']);
    if (again) { await g.say(t, 'last'); a.taken(t.turnMessages.find((m) => m.composed.text === 'last').qid); g.signIn('b'); a.refuse(five, WORDS); await agents(g, t, 2); assert.deepStrictEqual(g.runs(t)[1], ['b', ['four', 'five', 'last']]); } else { a.emit({ kind: 'busy', busy: false }); await until(() => g.box(t)); assert.deepStrictEqual([g.box(t), t.history.filter((h) => h.kind === 'user').map((h) => [h.text, h.queued])], ['four\n\nfive', ['go', 'one', 'three', 'two', 'four'].map((text) => [text, false])]); } }

  // or its login goes while the process before ends: the account after it, with a line; with none left the turn ends,
  // and what the file doesn't hold is in the box: the turn's own message too, whose bubble stays, and a queued one,
  // whose bubble goes, though Claude Code said that the refused turn had answered it
  for (const [labels, held] of [[THREE, true], [BOTH, true], [BOTH, false]]) {
    const { g, t, a } = await start(labels), over = gate(), { emit } = a; await g.say(t, 'two'); const [, two] = t.turnMessages; a.emit = (ev) => { if (ev.kind === 'result') emit({ kind: 'dequeued', qid: two.qid }); emit(ev); };
    g.store.holds = held ? [a.ids[0]] : []; knobs.keepDone = over.shut; a.refuse(LACKS, WORDS); await until(() => a.disposed); await g.say(t, 'late'); g.signOut('b'); over.open();
    if (labels === THREE) { await agents(g, t, 2); assert.deepStrictEqual([g.runs(t)[1], g.lines(t)], [['c', [CARRY, 'two', 'late']], [LACKED, `${SECOND} is signed out. This tab carries on with ${THIRD}.`]]); continue; }
    await idle(t); assert.deepStrictEqual([g.runs(t).length, g.box(t), g.bubbles(t), t.history.filter((h) => h.kind === 'user').length, t.agent, t.onward.going, t.turnMessages, t.queue], [1, held ? 'two\n\nlate' : 'go\n\ntwo\n\nlate', ['go'], 1, null, false, [], []]);
    assert.deepStrictEqual(said(g, t), [['busy', true], ['note', LACKED], ['text', WORDS], ['result', WORDS], ['busy', false]]); }

  // a login refused in a turn that went on by itself puts nothing in the box: the conversation has the message whose
  // turn it was, a queued one's too, and also where the process before it took that one up as the tab was to move. So
  // the note asks for a sign-in, and not for the message again, as it does in a turn that didn't go on; and so does the
  // line of the wait, where every account is signed out
  { const REFUSED = [reason('account', 'authentication_failed'), 'Failed to authenticate: The login was revoked'], note = (name) => `${name}'s login no longer works: The login was revoked. Sign in again.`;
    { const { g, t, a } = await start(); a.refuse(...REFUSED); await settled(); assert.deepStrictEqual([g.runs(t).length, g.box(t), g.lines(t)], [1, 'go', [`${note(FIRST).slice(0, -1)}, then send the message again. The message is back in the box.`]]); }
    for (const held of [true, false]) {
      const { g, t, a } = await start(); await g.say(t, 'two'); g.store.holds = held ? [a.ids[0]] : []; a.refuse(LACKS, WORDS); await agents(g, t, 2); const b = g.agent(t); b.finish(); assert.deepStrictEqual(t.turnMessages.map((m) => [m.composed.text, m.up]), [['two', true]]);
      b.refuse(...REFUSED); await idle(t); assert.deepStrictEqual([g.runs(t).length, g.box(t), g.bubbles(t), g.lines(t)[1]], [2, '', ['go', 'two'], note(SECOND)]); }
    { const { g, t, a } = await start(), { emit } = a, asked = gate(); await g.say(t, 'two'); const [, two] = t.turnMessages; g.store.holds = a.ids.slice(); a.unqueue = () => asked.shut;
      a.emit = (ev) => { if (ev.kind !== 'busy') emit(ev); }; a.refuse(LACKS, WORDS); a.waiting = []; a.waitingIds = []; a.taken(two.qid); a.begin('two'); a.emit = emit; a.refuse(...REFUSED);
      g.signOut('b'); asked.open({ ok: false, why: 'taken' }); await until(() => t.onward.state === 'waiting'); await settled(); assert.deepStrictEqual([g.runs(t).length, g.box(t), g.bubbles(t), g.lines(t)], [1, '', ['go', 'two'], ['Both accounts are signed out. This tab carries on by itself once one is signed in.']]); }
    // where the file doesn't hold it and no process is left, it is in the box, once; and none is left with that login
    { const { g, t, a } = await start(THREE), over = gate(); a.refuse(LACKS, WORDS); await agents(g, t, 2); const b = g.agent(t); knobs.keepDone = over.shut; b.refuse(...REFUSED); await until(() => b.disposed); g.signOut('c'); over.open(); await idle(t);
      assert.deepStrictEqual([g.runs(t), g.box(t), g.bubbles(t), g.lines(t), t.relogin], [[['a', ['go']], ['b', ['go']]], 'go', ['go'], [LACKED, `${SECOND} is signed out. This tab carries on with ${THIRD}.`, note(SECOND)], false]); } }

  // ---- a move that ends on the way
  // stopped on the way: nothing starts, the queued words are back in the box
  for (const [how, act] of [['Stop', (g, t) => g.v.fire({ type: 'stop', sid: t.id })], ['another row', (g, t) => g.v.fire({ type: 'setProfile', sid: t.id, id: 'c' })], ['Remove Group', (g) => g.host.remove('personal')], ['closed', (g, t) => g.v.fire({ type: 'close', sid: t.id })]]) {
    const { g, t, a } = await start(); await g.say(t, 'two'); let end; knobs.keepDone = new Promise((r) => { end = r; }); g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await until(() => a.disposed); await act(g, t); end(); await flush();
    assert.strictEqual(g.runs(t).length, 1, how); if (how !== 'closed') assert.deepStrictEqual([g.box(t), t.busy], ['two', false], how); }

  const STOP = (g, t) => g.v.fire({ type: 'stop', sid: t.id }), PICK = (id) => (g, t) => g.v.fire({ type: 'setProfile', sid: t.id, id }), CLOSE = (g, t) => g.v.fire({ type: 'close', sid: t.id });
  const ON = (name) => `This tab is on ${name} from the next message; the conversation continues, the prompt cache starts over.`, ENDED = 'The work this chat left running in the background was ended by the move.';
  /**
   * A tab whose turn on the first account was refused with `texts` queued behind it, and that is on its way to the
   * next, its old process waited for: for its answers on what is queued ('asked'), or for its end ('ending'). `through`
   * ends that wait. `held`: how many of the turn's messages the file has; `first` is done before the refusal, `by`.
   */
  const moving = async (where, { texts = ['two'], labels = BOTH, held = 1, first = () => {}, by = five } = {}) => {
    const { g, t, a } = await start(labels), wait = gate(); for (const text of texts) await g.say(t, text); g.store.holds = a.ids.slice(0, held); first(g, t, a);
    if (where === 'asked') a.unqueue = () => wait.shut; else knobs.keepDone = wait.shut;
    a.refuse(by, WORDS); if (where === 'ending') await until(() => a.disposed); return { g, t, a, through: async () => { wait.open({ ok: true }); await settled(); } }; };
  /** × on the bubble with `text`; and what a page, by its `events`, was told of that bubble since, in order. */
  const qidOf = (g, t, text) => g.events(t).find((e) => e.kind === 'user' && e.text === text).qid, CROSS = (g, t, text) => g.v.fire({ type: 'unqueue', sid: t.id, qid: qidOf(g, t, text) });
  const told = (g, t, text, events = g.events(t)) => events.filter((e) => e.kind !== 'user' && e.qid === qidOf(g, t, text)).map((e) => (e.kind === 'dequeued' ? 'taken up' : !e.ok ? e.why : e.quiet ? 'put back' : 'taken back'));

  // the same while the messages are still being asked back: that process is let go too, as it would go on with them
  for (const [how, act] of [['Stop', STOP], ['another row', PICK('c')], ['Remove Group', (g) => g.host.remove('personal')], ['closed', CLOSE]]) {
    const { g, t, a, through } = await moving('asked'); assert.strictEqual(a.disposed, false); act(g, t); await through(); assert.deepStrictEqual([g.runs(t).length, a.disposed, g.lines(t).includes(LINE)], [1, true, false], how);
    if (how !== 'closed') assert.deepStrictEqual([g.box(t), g.bubbles(t), g.busy(t), t.onward.state, t.onward.going, t.turnMessages], ['two', ['go'], [true, false], '', false, []], how); }

  // for the page the turn ends at once, with the numbers of all its parts and not the words of its error, though the
  // last part's own aren't there yet. The box waits for the file, which the old process writes till it is gone
  for (const late of [false, true]) {
    const { g, t, a } = await start(THREE), over = gate(); await g.say(t, 'two'); counts(a, 1000, 0.1, 0.5, { input: 1 }); g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await agents(g, t, 2); const b = g.agent(t), { emit } = b;
    if (late) b.emit = (ev) => { if (ev.kind !== 'result' && ev.kind !== 'busy') emit(ev); }; else counts(b, 200, 0.02, 0.52, { input: 10 }); knobs.keepDone = over.shut; b.refuse(five, WORDS); if (!late) await until(() => b.disposed); STOP(g, t);
    const { duration_ms, costTurn, usage, ok } = g.events(t).find((e) => e.kind === 'result'); assert.deepStrictEqual([duration_ms, costTurn, usage, ok], late ? [1000, 0.1, { input: 1 }, false] : [1200, 0.1 + 0.02, { input: 11 }, false]);
    assert.deepStrictEqual(said(g, t).filter(([kind]) => kind !== 'note'), [['busy', true], ['result', undefined], ['busy', false]]); assert.deepStrictEqual([b.disposed, g.store.holdsAsked.length, g.box(t), g.bubbles(t)], [true, 1, '', ['go', 'two']]);
    over.open(); await settled(); assert.deepStrictEqual([g.store.holdsAsked.length, g.box(t), g.bubbles(t), g.runs(t).length], [2, 'two', ['go'], 2]); }

  // a pick says what one in an idle tab does. One of the account the tab is on, or on its way to, ends the move as any
  // other does: from then on the tab is where the user put it. The next message goes there
  for (const [where, id, name] of [['ending', 'b', SECOND], ['asked', 'a', FIRST], ['asked', 'b', SECOND], ['ending', 'c', THIRD]]) {
    const { g, t, through } = await moving(where), { grants } = t; t.grants = { rules: ['Bash(ls)'], folders: [] }; PICK(id)(g, t); await through();
    assert.deepStrictEqual([g.runs(t).length, t.profile, t.alone, t.grants, g.box(t), t.busy, g.lines(t)], [1, id, id !== 'c', grants, 'two', false, [...(where === 'ending' ? [LINE] : []), ON(name)]], `${where} ${id}`);
    await g.say(t, 'next'); assert.deepStrictEqual(g.runs(t)[1], [id, ['next']]); }
  // not one of the group's own row: the tab follows it already
  for (const where of ['asked', 'ending']) { const { g, t, through } = await moving(where); g.v.fire({ type: 'setProfile', sid: t.id, group: 'personal' }); await through(); assert.deepStrictEqual([g.runs(t).slice(1), g.box(t), g.lines(t)], [[['b', [CARRY, 'two']]], '', [LINE]], where); }

  // a message sent before the process is gone: the words are in the box by then, and it goes out after that, alone. An
  // Always from before the Stop still holds
  { const { g, t, through } = await moving('ending'); t.grants = { rules: ['Bash(ls)'], folders: [] }; STOP(g, t); await g.say(t, 'next'); await settled(); assert.deepStrictEqual([g.runs(t).length, g.box(t)], [1, '']);
    await through(); assert.deepStrictEqual([g.runs(t).slice(1), g.box(t), g.bubbles(t), g.agent(t).o.grants], [[['b', ['next']]], 'two', ['go', 'next'], { rules: ['Bash(ls)'], folders: [] }]); }
  // that wait is the same behind a turn that Claude Code began by itself, which leaves no message
  { const { g, t, a } = await start(), over = gate(); a.finish(); a.begin('of its own'); knobs.keepDone = over.shut; a.refuse(five, WORDS); await until(() => a.disposed); STOP(g, t); await g.say(t, 'next'); await settled(); assert.strictEqual(g.runs(t).length, 1);
    over.open(); await settled(); assert.deepStrictEqual([g.runs(t).slice(1), g.box(t), g.store.holdsAsked], [[['b', ['next']]], '', undefined]); }
  // one sent before the Stop, whose turn hadn't come (it waits for the files that go with it), is in the box as those
  // that were kept are, behind them, also where its turn comes before the process is gone
  for (const early of [false, true]) {
    const { g, t, through } = await moving('ending'), listed = gate(); t.wantsFileList = () => true; g.m.perch.codeIndex.files = () => listed.shut; await send(g, t, 'late', { images: [PIC] }); STOP(g, t);
    if (early) { listed.open(null); await settled(); assert.strictEqual(g.box(t), ''); } await through(); listed.open(null); await settled();
    assert.deepStrictEqual([g.runs(t).length, g.box(t).split(/\s+/), g.bubbles(t), g.lines(t).pop(), t.busy], [1, ['two', 'late'], ['go'], "A picture couldn't go back in the box: add it again.", false]);
    t.wantsFileList = () => false; await g.say(t, 'next'); assert.deepStrictEqual(g.runs(t)[1][1], ['next']); }
  // its files are in the box all along, its turn never having come: one that is taken off there meanwhile stays off
  for (const off of [false, true]) {
    const { g, t, through } = await moving('ending'), listed = gate(), notes = path.join(g.m.home, 'notes.txt'); fs.writeFileSync(notes, 'notes'); t.wantsFileList = () => true; g.m.perch.codeIndex.files = () => listed.shut;
    g.v.fire({ type: 'drop', sid: t.id, uris: [`file://${notes}`] }); await send(g, t, 'late', { chips: t.chips.map((c) => c.id) }); STOP(g, t); listed.open(null); await settled();
    if (off) g.v.fire({ type: 'chipRemove', sid: t.id, id: t.chips[0].id }); await through();
    assert.deepStrictEqual([g.box(t).split(/\s+/), t.chips.map((c) => c.path)], [['two', 'late'], off ? [] : [notes]], String(off)); }

  // a first message that the file doesn't hold is in the box too, ahead of the others, and its bubble is still there
  { const { g, t, through } = await moving('ending', { held: 0 }); await g.say(t, 'late'); STOP(g, t); await through(); assert.deepStrictEqual([g.box(t), g.bubbles(t)], ['go\n\ntwo\n\nlate', ['go']]); }

  // closed before the file has said it: nothing more happens. And what is to go with the tab's next message since then,
  // a TL;DR, or the conversation where it was switched to Codex, isn't let go for what went with the one that is held
  { const { g, t, through } = await moving('ending'); STOP(g, t); CLOSE(g, t); const n = g.events(t).length, steps = g.m.ui.traces.length; await through(); assert.deepStrictEqual([g.runs(t).length, g.events(t).length, g.m.ui.traces.slice(steps)], [1, n, []]); }
  { const g = await open({ labels: BOTH }), t = g.tab(), over = gate(); t.handoff = { text: 'EARLIER', fits: true, messages: 1 }; g.m.perch.showTldr(t, TLDR); await g.say(t, 'go'); await g.say(t, 'two'); const a = g.agent(t); g.store.holds = [a.ids[0]]; knobs.keepDone = over.shut; a.refuse(five, WORDS); await until(() => a.disposed); STOP(g, t);
    const lines = ['Ben asks for another look.']; g.m.perch.showTldr(t, { ...TLDR, lines }); assert.ok(t.switchVendor('codex', { handoff: { text: 'SINCE', fits: true, inlineMessages: 1, messages: 1 } })); over.open(); await settled(); assert.deepStrictEqual([t.handoff.text, t.tldr.lines, g.box(t)], ['SINCE', lines, 'two']); }

  // ---- a message taken back (×) as its turn moves
  // it waits for the file's word: held, a turn has it, as today; else its bubble goes, and it isn't sent, nor in the
  // box where the move ends there. The page is told once
  for (const where of ['asked', 'ending']) for (const held of [2, 1]) for (const stop of [false, true]) {
    const { g, t, through } = await moving(where, { texts: ['two', 'three'], held }), has = held === 2, what = `${where} ${held} ${stop}`; CROSS(g, t, 'two'); await settled(); assert.deepStrictEqual(told(g, t, 'two'), [], what); if (stop) STOP(g, t); await through();
    assert.deepStrictEqual([g.runs(t).slice(1), g.box(t), told(g, t, 'two')], [stop ? [] : [['b', [CARRY, 'three']]], stop ? 'three' : '', [has ? 'taken' : 'taken back']], what); assert.deepStrictEqual(g.bubbles(t), ['go', ...(has ? ['two'] : []), ...(stop ? [] : ['three'])], what); }
  // each of several
  { const { g, t, through } = await moving('ending', { texts: ['two', 'three'] }); CROSS(g, t, 'two'); CROSS(g, t, 'three'); await through(); assert.deepStrictEqual([g.runs(t)[1][1], told(g, t, 'two'), told(g, t, 'three')], [[CARRY], ['taken back'], ['taken back']]); }
  // also one pressed once the move was ended, before the file has said it
  for (const held of [2, 1]) { const { g, t, through } = await moving('ending', { texts: ['two', 'three'], held }); STOP(g, t); CROSS(g, t, 'two'); await through(); assert.deepStrictEqual([g.box(t), told(g, t, 'two')], ['three', [held === 2 ? 'taken' : 'taken back']]); }
  // of a turn's own message too, pressed as that turn began: with nothing else there, the move ends
  { const { g, t, a } = await start(); await g.say(t, 'two'); const qid = qidOf(g, t, 'two'); a.finish(); g.store.holds = [a.ids[0]]; g.v.fire({ type: 'unqueue', sid: t.id, qid }); a.refuse(five, WORDS); await idle(t); await settled();
    assert.deepStrictEqual([g.runs(t).length, g.box(t), g.busy(t), told(g, t, 'two')], [1, '', [true, false], ['taken up', 'taken back']]); }

  // pressed a moment before the refusal, it meets the move at Claude Code, which gives the message back once, to
  // either, and tells the other that a turn has it: the user took it back, whoever got it. Unless a turn does have it:
  // both are told so, and the file has it
  for (const to of ['the ×', 'the move', 'a turn']) for (const there of [true, false]) {
    const { g, t, a } = await start(), { unqueue } = a, has = to === 'a turn', what = `${to} ${there}`; await g.say(t, 'two'); await g.say(t, 'three'); g.store.holds = a.ids.slice(0, has ? 2 : 1);
    if (has) { a.waiting.shift(); a.waitingIds.shift(); } else if (to === 'the move') a.unqueue = async () => { a.unqueue = unqueue; return { ok: false, why: 'taken' }; };
    CROSS(g, t, 'two'); a.refuse(there ? five : LACKS, WORDS); if (there) await agents(g, t, 2); else { goesUnseen(g, 'b'); await idle(t); } await settled();
    assert.deepStrictEqual([g.runs(t).slice(1), g.box(t), told(g, t, 'two')], [there ? [['b', [CARRY, 'three']]] : [], there ? '' : 'three', [has ? 'taken' : 'taken back']], what); assert.deepStrictEqual(g.bubbles(t), ['go', ...(has ? ['two'] : []), ...(there ? ['three'] : [])], what); }
  // its answer to the × is as late as can be, behind the file's word: the page isn't told again
  for (const has of [true, false]) { const { g, t, a } = await start(), { unqueue } = a, late = gate(); await g.say(t, 'two'); g.store.holds = a.ids.slice(0, has ? 2 : 1); a.unqueue = async () => { a.unqueue = unqueue; await late.shut; return { ok: false, why: 'taken' }; };
    CROSS(g, t, 'two'); a.refuse(five, WORDS); await agents(g, t, 2); late.open(); await settled(); assert.deepStrictEqual(told(g, t, 'two'), [has ? 'taken' : 'taken back']); }

  // one that Claude Code couldn't take back runs, as the page was told: it goes along
  { const { g, t, a } = await start(); await g.say(t, 'two'); g.store.holds = [a.ids[0]]; knobs.unqueue = 'unsupported'; CROSS(g, t, 'two'); await settled(); a.refuse(five, WORDS); await agents(g, t, 2); delete knobs.unqueue; assert.deepStrictEqual([g.runs(t)[1][1], told(g, t, 'two')], [[CARRY, 'two'], ['unsupported']]); }

  // ---- the next account's org refuses the conversation (note 230)
  /**
   * The process ends by itself, as the real one's run does: `text` as an error, each message that still waits there
   * said to be taken up, idle.
   */
  const ends = (x, text) => { const { waitingIds } = x; Object.assign(x, { held: null, running: false, waiting: [], waitingIds: [] }); x.emit({ kind: 'error', text }); x.ended = true; for (const qid of waitingIds) x.taken(qid); x.emit({ kind: 'busy', busy: false }); };
  const errors = (g, t) => g.events(t).filter((e) => e.kind === 'error').map((e) => e.text), DEAD = 'Claude Code process exited with code 1';
  const REFUSAL = 'This session belongs to another account, so nothing was sent. Send a message to choose which account to use.';
  const COPY = `${SECOND} can't continue another account's conversation, so this tab continues a copy of it.`, COPY_TOO = `${SECOND} refused a copy of this conversation too, so nothing was sent.`;
  // a copy of it on that same account gets the same messages, the time of the stop in them the limit's, and none is in
  // the box. The items' chat is the copy once it has answered. Claude Code may end with the refusal, or give it as the
  // turn's answer; refused a second time, the tab is back on its own session, and what the file doesn't hold is in the
  // box
  for (const [held, inResult, again] of [[1, false, false], [0, false, false], [1, true, false], [1, false, true], [0, false, true], [0, true, true]]) {
    const { g, t, a } = await start(THREE), was = t.agentSessionId, copied = [], what = `${held} ${inResult} ${again}`, sent = [held ? CARRY : 'go', 'two']; g.m.perch.itemsCopied = (...x) => { copied.push(x); };
    const refuses = (x) => { if (!inResult) { ends(x, REFUSAL); return; } Object.assign(x, { held: null, running: false, waiting: [], waitingIds: [] }); x.emit({ kind: 'result', ok: false, duration_ms: 1, error: REFUSAL }); x.emit({ kind: 'busy', busy: false }); };
    await g.say(t, 'two'); g.store.holds = a.ids.slice(0, held); a.refuse(five, WORDS); await agents(g, t, 2); g.at(15, 56); refuses(g.agent(t)); await agents(g, t, 3); const c = g.agent(t);
    assert.deepStrictEqual([g.runs(t).slice(1), c.o.resume, c.o.fork, g.box(t), g.bubbles(t), g.lines(t), errors(g, t), g.busy(t)], [[['b', sent], ['b', sent]], was, true, '', ['go', 'two'], [LINE, COPY], [], [true]], what);
    if (!again) { c.finish(); c.finish(); await settled(); assert.deepStrictEqual([t.agentSessionId === was, copied, t.periods[0].copyOf, g.box(t), g.busy(t)], [false, [[was, t.agentSessionId]], [was], '', [true, false]], what); continue; }
    refuses(c); await settled(); assert.deepStrictEqual([g.runs(t).length, t.agentSessionId, t.copying, copied, t.periods[0].copyOf, g.box(t), g.bubbles(t), g.lines(t), errors(g, t), g.busy(t)], [3, was, null, [], undefined, held ? 'two' : 'go\n\ntwo', ['go'], [LINE, COPY, COPY_TOO], [], [true, false]], what);
    await g.say(t, 'next'); const { o } = g.agent(t); assert.deepStrictEqual([o.resume, o.fork, g.runs(t).pop()], [was, undefined, ['b', ['next']]], what); }
  // that is so in a tab that has left its group since, too. And it is stopped on its way as any move is: no copy then
  { const { g, t, a } = await start(); await g.say(t, 'two'); g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await agents(g, t, 2); g.host.remove('personal'); ends(g.agent(t), REFUSAL); await agents(g, t, 3); assert.deepStrictEqual([g.runs(t).slice(2), g.agent(t).o.fork, g.box(t)], [[['b', [CARRY, 'two']]], true, '']); }
  for (const [how, act] of [['Stop', STOP], ['another row', PICK('c')], ['Remove Group', (g) => g.host.remove('personal')]]) {
    const { g, t, a } = await start(), was = t.agentSessionId, over = gate(); await g.say(t, 'two'); g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await agents(g, t, 2); knobs.keepDone = over.shut; ends(g.agent(t), REFUSAL); await until(() => !t.agent); act(g, t); over.open(); await settled();
    assert.deepStrictEqual([g.runs(t).length, t.agentSessionId, t.copying, g.box(t), g.busy(t), errors(g, t), g.lines(t).includes(COPY)], [2, was, null, 'two', [true, false], [], false], how); }
  // no copy after a Stop, or a pick of another account, which the tab goes to: nothing was sent, so all is in the box
  for (const [act, on, notes] of [[STOP, 'b', []], [PICK('c'), 'c', [`This tab moves to ${THIRD} after the current turn; the conversation continues, the prompt cache starts over.`, ON(THIRD)]]]) {
    const { g, t, a } = await start(); await g.say(t, 'two'); a.refuse(five, WORDS); await agents(g, t, 2); const b = g.agent(t); b.interrupt = () => {}; act(g, t); ends(b, REFUSAL); await settled(); assert.deepStrictEqual([g.runs(t).length, t.profile, t.copying, g.box(t), g.lines(t), t.busy], [2, on, null, 'go\n\ntwo', [LINE, ...notes], false]); }

  // where Claude Code gives the refusal as the turn's answer, it goes on: with `next`, what was queued is its next
  // turn, which ends the same way
  const refusesOn = (x, { next } = {}) => {
    const { waitingIds } = x, refused = () => x.emit({ kind: 'result', ok: false, duration_ms: 1, error: REFUSAL }); Object.assign(x, { held: null, running: false, waiting: [], waitingIds: [] });
    refused(); if (next) { for (const qid of waitingIds) x.taken(qid); refused(); } x.emit({ kind: 'busy', busy: false }); };
  // what goes once with a message didn't get there with one refused so: it goes with the next
  for (const [act, on] of [[STOP, 'b'], [PICK('c'), 'c']]) {
    const g = await open({ labels: BOTH }), t = g.tab(); t.handoff = { text: 'EARLIER', fits: true, messages: 1 }; g.m.perch.showTldr(t, TLDR); t.records.push(RECORD('10:00')); await g.say(t, 'go'); await g.say(t, 'two'); g.agent(t).refuse(five, WORDS); await agents(g, t, 2);
    const b = g.agent(t); b.interrupt = () => {}; act(g, t); refusesOn(b); await settled(); assert.deepStrictEqual([g.runs(t).length, t.profile, g.box(t), t.busy, (t.handoff || {}).text, t.records], [2, on, 'go\n\ntwo', false, 'EARLIER', [RECORD('10:00')]]);
    await g.say(t, 'next'); assert.strictEqual(String(g.agent(t).sent.pop()), `EARLIER\n\n${RECORD('10:00')}\n\n${blockOf(TLDR)}\n\nnext`); }
  // the message whose turn the user stopped is in the box; what was queued behind it, which nobody stopped, goes on in
  // a copy. Stopped as well, no copy is made. A stopped turn that Claude was told to carry on leaves nothing
  for (const [held, box] of [[0, 'go'], [1, '']]) for (const again of [false, true]) {
    const { g, t, a } = await start(); await g.say(t, 'two'); await g.say(t, 'three'); g.store.holds = a.ids.slice(0, held); a.refuse(five, WORDS); await agents(g, t, 2); const b = g.agent(t), { taken } = b; b.interrupt = () => {}; STOP(g, t);
    if (again) b.taken = (qid) => { taken.call(b, qid); STOP(g, t); }; refusesOn(b, { next: true }); await settled();
    assert.deepStrictEqual([g.runs(t).slice(2), g.box(t), g.busy(t)], again ? [[], [box, 'two', 'three'].filter(Boolean).join('\n\n'), [true, false]] : [[['b', ['two', 'three']]], box, [true]], `${held} ${again}`); if (!again) assert.strictEqual(g.agent(t).o.fork, true); }
  // its account can't start by then: it is the next one's, on the session itself. With none left the tab says what the
  // org said, as it does in a turn that didn't go on, and what the file doesn't hold is in the box
  for (const refuses of [(x) => ends(x, REFUSAL), refusesOn]) for (const labels of [THREE, BOTH]) {
    const { g, t, a } = await start(labels), was = t.agentSessionId, over = gate(); await g.say(t, 'two'); g.store.holds = [a.ids[0]]; a.refuse(labels === THREE ? five : LACKS, WORDS); await agents(g, t, 2); knobs.keepDone = over.shut; refuses(g.agent(t)); await until(() => !t.agent); g.signOut('b'); over.open(); await settled();
    const said = g.events(t).filter((e) => e.kind === 'error' || e.kind === 'result').map((e) => e.text || e.error);
    if (labels === THREE) assert.deepStrictEqual([g.runs(t).slice(2), g.agent(t).o.resume, g.agent(t).o.fork, g.lines(t), g.box(t), said, g.busy(t)], [[['c', [CARRY, 'two']]], was, undefined, [LINE, `${SECOND} is signed out. This tab carries on with ${THIRD}.`], '', [], [true]]);
    else assert.deepStrictEqual([g.runs(t).length, t.agentSessionId, g.lines(t), g.box(t), said, g.busy(t)], [2, was, [LACKED], 'two', [REFUSAL], [true, false]]); }

  // ---- the next process ends by itself
  // before it took anything up: its error is shown, the turn is over, and once it is gone each message is back in the
  // box, once. That it said a turn has them, as it ended, proves nothing. The same for one that never came up
  { const { g, t, a } = await start(), over = gate(); await g.say(t, 'two'); g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await agents(g, t, 2); knobs.keepDone = over.shut; ends(g.agent(t), DEAD);
    assert.deepStrictEqual([errors(g, t), g.busy(t), t.onward.going], [[DEAD], [true, false], false]); await settled(); assert.deepStrictEqual([g.box(t), g.store.holdsAsked.length], ['', 1]); over.open(); await settled(); assert.deepStrictEqual([g.runs(t).length, g.box(t), g.bubbles(t), told(g, t, 'two')], [2, 'two', ['go'], ['put back']]);
    await g.say(t, 'next'); assert.deepStrictEqual(g.runs(t)[2], ['b', ['next']]); }
  { const { g, t, a } = await start(); await g.say(t, 'two'); knobs.failStart = DEAD; a.refuse(five, WORDS); await agents(g, t, 2); await until(() => g.box(t)); assert.deepStrictEqual([g.runs(t).length, g.box(t), g.bubbles(t), errors(g, t), g.busy(t)], [2, 'go\n\ntwo', ['go'], [DEAD], [true, false]]); }
  // in its second message's turn, with a third behind it: the file has the second
  { const { g, t, a } = await start(); await g.say(t, 'two'); await g.say(t, 'three'); g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await agents(g, t, 2); const b = g.agent(t); b.finish(); g.store.holds.push(b.ids[1]); ends(b, DEAD); await settled(); assert.deepStrictEqual([g.runs(t).length, g.box(t), g.bubbles(t), g.busy(t)], [2, 'three', ['go', 'two'], [true, false]]); }
  // taken back with × there a moment before
  { const { g, t, a } = await start(); await g.say(t, 'two'); await g.say(t, 'three'); g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await agents(g, t, 2); const b = g.agent(t); b.unqueue = async () => ({ ok: false, why: 'taken' }); CROSS(g, t, 'two'); ends(b, DEAD); await settled(); assert.deepStrictEqual([g.box(t), told(g, t, 'two')], ['three', ['taken back']]); }
  // or the one before it does, as the tab is about to move: it moves; with no account to go on with it is as above
  for (const there of [true, false]) {
    const { g, t, a, through } = await moving('asked', { held: 0, by: there ? five : LACKS }); if (!there) goesUnseen(g, 'b'); ends(a, DEAD); await through(); assert.deepStrictEqual([g.runs(t).slice(1), g.box(t), g.bubbles(t), g.busy(t)], [there ? [['b', ['go', 'two']]] : [], there ? '' : 'go\n\ntwo', there ? ['go', 'two'] : ['go'], there ? [true] : [true, false]], String(there)); }

  // ---- an error in the move itself
  // it is in the output, and ends the move wherever it comes: the tab isn't left on Working…. At the last step the next
  // process may have some of the messages: it is let go too, and the file says which. `late` was typed meanwhile. The
  // work that the move ended is told to the user unless the file has the message that told Claude of it
  { const breaks = () => { throw new Error('it broke'); }, GOES = W.carryOnText({ stoppedAt: at(24, 15, 54), now: at(24, 15, 54), background: true });
    const cannotSend = (which, kept) => (g, t) => { const { ensureAgent } = t; t.ensureAgent = function (...args) { const x = ensureAgent.apply(this, args), { send: takes } = x; x.send = function (text, ...more) { if (String(text) !== which) return takes.call(this, text, ...more); if (kept) g.store.holds.push(...this.ids); return breaks(); }; return x; }; };
    for (const [what, first, sent, box] of [['its line', (g, t) => { t.onward.say = breaks; }, null, 'two\n\nlate'], ['the process', (g, t) => { t.ensureAgent = breaks; }, null, 'two\n\nlate'], ['the first', cannotSend(GOES), [], 'two\n\nlate'],
      ['the second', cannotSend('two'), [GOES], 'two\n\nlate'], ['the last', cannotSend('late'), [GOES, 'two'], 'two\n\nlate'], ['the last, the file has those before it', cannotSend('late', true), [GOES, 'two'], 'late']]) {
      const { g, t, a, through } = await moving('asked', { first }); a.emit({ kind: 'background', tasks: [{ id: 'bg-1', description: 'npm test' }] }); await g.say(t, 'late'); await through();
      assert.deepStrictEqual([g.runs(t).slice(1), g.box(t), g.busy(t), t.onward.state, a.disposed, t.agent, g.m.ui.traces.filter((l) => l.includes('it broke')).length, g.lines(t).filter((l) => l === ENDED).length], [sent ? [['b', sent]] : [], box, [true, false], '', true, null, 1, box === 'late' ? 0 : 1], what); } }

  // ---- the profile of an account is removed as the tab moves
  { const remove = (g, id) => g.m.perch.updateProfiles((l) => require('../src/profiles').removeProfile(l, id).list, 'a test'), endRuns = (g, id) => require('../src/profileActions').endProfileRuns(g.m.perch, g.m.perch.profileOf(id));
    // of the one it leaves, whose process is still there: the turn stops, as any turn on it does, and says why
    { const { g, t, a, through } = await moving('asked', { labels: THREE }); await endRuns(g, 'a'); assert.deepStrictEqual([a.disposed, t.busy], [true, false]); await through(); assert.deepStrictEqual([g.runs(t).length, g.box(t), g.busy(t), g.lines(t)], [1, 'two', [true, false], [`${FIRST} is being removed, so the turn running here has stopped.`]]); }
    // so does the turn that went on, on the account it went on with: what the file lacks by the end is in the box
    { const { g, t, a } = await start(THREE), over = gate(); await g.say(t, 'two'); g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await agents(g, t, 2); knobs.keepDone = over.shut; await endRuns(g, 'b'); await settled(); assert.deepStrictEqual([g.box(t), t.busy], ['', false]);
      over.open(); await settled(); assert.deepStrictEqual([g.runs(t).length, g.box(t), g.lines(t)[1]], [2, 'two', `${SECOND} is being removed, so the turn running here has stopped.`]); }
    // that process told to end already: the turn goes on, but not alone, with one account left; nor where the one
    // removed is the one it moves to
    for (const [id, labels, goes] of [['a', THREE, true], ['a', BOTH, false], ['b', THREE, false]]) { const { g, t, through } = await moving('ending', { labels }); await endRuns(g, id); remove(g, id); await through(); assert.deepStrictEqual([g.runs(t).slice(1), g.box(t), g.busy(t)], goes ? [[['b', [CARRY, 'two']]], '', [true]] : [[], 'two', [true, false]], `${id} ${goes}`); } }

  // ---- what an Always allows as the tab moves goes along
  { const { g, t, a, through } = await moving('asked'); a.emit({ kind: 'granted', updates: [{ type: 'addRules', behavior: 'allow', destination: 'session', rules: [{ toolName: 'Bash', ruleContent: 'npm test' }] }] }); await through(); assert.deepStrictEqual(g.agent(t).o.grants, { rules: ['Bash(npm test)'], folders: [] }); }

  // ---- work in the background that a move ended, and that Claude isn't told of: the user is, once
  { const works = (g, t, a) => a.emit({ kind: 'background', tasks: [{ id: 'bg-1', description: 'npm test' }] }), times = (g, t) => g.lines(t).filter((l) => l === ENDED).length;
    // given up, whether the move had ended it or that does. A pick's own line comes after
    for (const where of ['asked', 'ending']) { const { g, t, through } = await moving(where, { first: works }); STOP(g, t); assert.strictEqual(times(g, t), 1, where); await through(); assert.strictEqual(times(g, t), 1, where); }
    { const { g, t, through } = await moving('asked', { first: works }); PICK('c')(g, t); await through(); assert.deepStrictEqual(g.lines(t), [ENDED, ON(THIRD)]); }
    // at a second move, whose first had told Claude: only of what ran on the second account. Where the first's message
    // never got there, of both, in one line
    for (const [again, has] of [[false, true], [true, true], [false, false], [true, false]]) { const { g, t, a } = await start(THREE), over = gate(); works(g, t, a); g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await agents(g, t, 2); const b = g.agent(t); if (has) g.store.holds.push(b.ids[0]); if (again) works(g, t, b); knobs.keepDone = over.shut; b.refuse(five, WORDS); await until(() => b.disposed); STOP(g, t); over.open(); await settled(); assert.deepStrictEqual([times(g, t), g.runs(t).length], [again || !has ? 1 : 0, 2]); }
    // the message that tells Claude must have got there: a turn has answered it, or the file has it. It hasn't where
    // the org refused the conversation, whatever the file has: then the copy is told, or, with no copy, the user
    const TOLD = W.carryOnText({ stoppedAt: at(24, 15, 54), now: at(24, 15, 54), background: true });
    const told = async (labels = BOTH) => { const { g, t, a } = await start(labels); await g.say(t, 'two'); works(g, t, a); g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await agents(g, t, 2); return { g, t, a, b: g.agent(t) }; };
    for (const has of [false, true]) for (const [what, act, n] of [['refused too', (g, t, c) => ends(c, REFUSAL), 1], ['stopped as it starts', null, 1], ['answered', (g, t, c) => { c.finish(); c.finish(); }, 0], ['crashed', (g, t, c) => ends(c, DEAD), 1]]) {
      const { g, t, b } = await told(), over = gate(); if (has) g.store.holds.push(b.ids[0]); if (!act) knobs.keepDone = over.shut; ends(b, REFUSAL); if (act) { await agents(g, t, 3); assert.deepStrictEqual([g.runs(t)[2][1], times(g, t)], [[TOLD, 'two'], 0]); act(g, t, g.agent(t)); } else { await until(() => !t.agent); STOP(g, t); over.open(); }
      await settled(); assert.deepStrictEqual([times(g, t), g.busy(t)], [n, [true, false]], `${what} ${has}`); }
    for (const refuses of [(x) => ends(x, REFUSAL), refusesOn]) { const { g, t, b } = await told(); b.interrupt = () => {}; STOP(g, t); refuses(b); await settled(); assert.deepStrictEqual([g.runs(t).length, times(g, t)], [2, 1]); }
    // nor where the process ends before it took that message up, or its turn ends with no answer; the file says it once
    // that process is gone
    for (const has of [true, false]) for (const [what, act] of [['crash', (g, t, b) => ends(b, DEAD)], ['no answer', (g, t, b) => { Object.assign(b, { waiting: [], waitingIds: [], held: null }); b.emit({ kind: 'result', ok: false, duration_ms: 1 }); b.emit({ kind: 'busy', busy: false }); }],
      ['no answer, and one to what was behind it', (g, t, b) => { b.held = null; b.emit({ kind: 'result', ok: false, duration_ms: 1 }); b.taken(b.waitingIds.shift()); b.begin(b.waiting.shift()); b.finish(); }], ['let go', (g, t) => t.restart()]]) {
      const { g, t, b } = await told(), over = gate(); if (has) g.store.holds.push(b.ids[0]); knobs.keepDone = over.shut; act(g, t, b); if (!what.startsWith('no answer')) { await settled(); assert.strictEqual(times(g, t), 0, what); } over.open(); await settled(); assert.strictEqual(times(g, t), has ? 0 : 1, `${what} ${has}`); }
    // at the move after that one, the next message tells Claude; once the first is known to have, the user isn't told
    for (const has of [true, false]) { const { g, t, b } = await told(THREE); if (has) g.store.holds.push(b.ids[0]); b.refuse(five, WORDS); await agents(g, t, 3); assert.deepStrictEqual([g.runs(t)[2][1][0], times(g, t)], [TOLD, 0]); ends(g.agent(t), DEAD); await settled(); assert.strictEqual(times(g, t), has ? 0 : 1, `next ${has}`); }
    // an answer is enough: the file isn't asked
    { const { g, t, b } = await told(); b.finish(); b.finish(); await settled(); assert.deepStrictEqual([times(g, t), g.store.holdsAsked.length], [0, 1]); }
    // the account chosen can't start, and nobody is left
    { const { g, t, through } = await moving('ending', { first: works, by: LACKS }); g.signOut('b'); await through(); assert.deepStrictEqual([times(g, t), g.box(t), g.busy(t)], [1, 'two', [true, false]]); }
    // the turn's first message goes again as its beginning, and says nothing of a stop
    { const { g, t, through } = await moving('ending', { held: 0, first: works }); await through(); assert.deepStrictEqual([g.runs(t)[1], g.lines(t)], [['b', ['go', 'two']], [LINE, ENDED]]); }
    // not of work that ended with a process that ended by itself, nor at a pick by hand in an idle tab
    { const { g, t, a, through } = await moving('asked', { first: works }); ends(a, DEAD); STOP(g, t); await through(); assert.deepStrictEqual([times(g, t), g.box(t)], [0, 'two']); }
    { const { g, t, a } = await start(); works(g, t, a); a.finish(); PICK('b')(g, t); assert.deepStrictEqual(g.lines(t), [ON(SECOND)]); } }

  // each step is in the output here too, with no words of a message
  { const { g, t, a } = await start(), over = gate(); await g.say(t, 'two'); knobs.keepDone = over.shut; g.store.holds = [a.ids[0]]; const { traces } = g.m.ui, n = traces.length; a.refuse(five, WORDS); await until(() => a.disposed); await g.say(t, 'late'); STOP(g, t); over.open(); await settled();
    assert.deepStrictEqual(traces.slice(n).flatMap((l) => l.split(`tab ${t.id.slice(0, 8)}: `).slice(1)), ['a refused the turn (limit): it is to go on with another account', '1 of 1 queued messages were given back', 'a → b',
      'the move is given up', 'of 3 messages of a turn that is over the conversation has 1, and 2 are back in the box']); }

  // ---- the tab's own marks
  // the line names the limit, though the tab's own mark, which doesn't, ends a moment after the window's
  { const { g, t, a } = await start(); let ms = 0; g.m.perch.now = () => g.now() + ms++; a.refuse({ ...five, ends: at(24, 15, 55) }, WORDS); await agents(g, t, 2);
    assert.deepStrictEqual(g.lines(t), [`${FIRST} hit its 5-hour limit and is out until 3:59 PM. This tab carries on with ${SECOND}.`]); }
  // and it names the one that refused this turn, though the account refused another tab for a reason of its own
  { const { g, t, a } = await start(); g.host.refused('a', reason('account', 'account_on_hold')); a.refuse(five, WORDS); await agents(g, t, 2); assert.deepStrictEqual([g.host.marksOf('a').length, g.lines(t)], [2, [LINE]]); }

  // they hold for five minutes, in this tab alone, whatever a reading says; till then an account that was signed in
  // again, or that answered another tab, has room
  for (const [what, act, back] of [['a reading', () => {}, false], ['five minutes later', (g) => g.at(16, 0), true], ['signed in again', (g) => g.signIn('a'), true], ['another signed in again', (g) => g.signIn('c'), false],
    ['an answer to another tab', async (g, t) => { const other = g.tab(); other.setProfile('a', { alone: true }); g.at(15, 55); await g.say(other, 'hi'); g.agent(other).finish(); g.v.fire({ type: 'activate', id: t.id }); }, true]]) {
    const { g, t, a } = await start(); g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await agents(g, t, 2); g.agent(t).finish(); g.read('a', { session: 0 }); assert.strictEqual(g.host.choose({ kind: 'claude', profile: 'a', alone: false, model: '' }, { peek: true }).to, 'a');
    await act(g, t); await g.say(t, 'next'); assert.deepStrictEqual(g.runs(t).map(([id]) => id), back ? ['a', 'b', 'a'] : ['a', 'b'], what); }
  // one model's limit is no other's: on another the first account has room, and a refusal there leaves both marks
  { const { g, t, a } = await start(), marks = () => t.onward.own.get('a').map((m) => [m.why, m.model, m.until - g.now()]), limitOf = (model) => ({ ...week, limit: `seven_day_${model}`, model });
    a.refuse(limitOf('opus'), WORDS); await agents(g, t, 2); assert.deepStrictEqual(marks(), [['refused', 'opus', 300000]]); g.agent(t).finish();
    t.setModel('haiku'); g.at(15, 56); await g.say(t, 'next'); g.agent(t).refuse(limitOf('haiku'), WORDS); await agents(g, t, 4); assert.deepStrictEqual([g.runs(t).map(([id]) => id), marks()], [['a', 'b', 'a', 'b'], [['refused', 'opus', 180000], ['refused', 'haiku', 300000]]]); }

  // the second account is used up by a reading made during the turn, or as the old process ended, and has refused
  // nothing: it is gone on with, and its answer ends that mark, as what it answers went out after it. That holds of a
  // queued message too, typed before
  for (const ending of [false, true]) {
    const { g, t, a } = await start(), over = gate(), usedUp = () => { g.read('b', { session: 100 }); g.at(15, 55); }; await g.say(t, 'two'); if (!ending) usedUp();
    g.store.holds = [a.ids[0]]; knobs.keepDone = over.shut; a.refuse(five, WORDS); await until(() => a.disposed); if (ending) usedUp(); over.open(); await agents(g, t, 2); const b = g.agent(t);
    assert.deepStrictEqual([g.runs(t)[1][0], g.host.marksOf('b').length], ['b', 1]); b.taken(b.waitingIds[0]); b.finish(); assert.strictEqual(g.host.marksOf('b').length, 0); }

  // ---- every account is out: the tab waits, and carries on by itself
  // both out (b by a mark, until Monday): the tab waits, its process stays, and it carries on by itself on the first
  // back
  const waiting = async () => { const s = await start(); s.g.mark('b', 'seven_day', at(28, 21, 0)); await s.g.say(s.t, 'two'); s.g.store.holds = [s.a.ids[0]]; s.a.refuse(five, WORDS); await until(() => s.t.onward.state === 'waiting'); return s; };
  const WAIT = `Both accounts are out. ${FIRST} is back at 4:00 PM, and this tab carries on by itself then.`, AFTER = (same) => W.carryOnText({ stoppedAt: at(24, 15, 54), now: at(24, 16, 1), waited: true, same });
  // a wait that ends on the same account: the same process, each message once, under a new id
  { const { g, t, a } = await waiting(); assert.deepStrictEqual([g.lines(t), g.actions(t).pop(), t.busy, a.disposed, t.toTab().queued, t.onward.view()], [[WAIT], [{ id: 'groupCancel', label: 'Cancel' }], false, false, 1, { text: 'waits until 4:00 PM', offered: false }]);
    await g.say(t, 'three'); assert.deepStrictEqual([g.runs(t), g.bubbles(t), t.toTab().queued], [[['a', ['go', 'two']]], ['go', 'two', 'three'], 2]);
    g.at(16, 0); assert.strictEqual(t.onward.state, 'waiting'); g.at(16, 1); await until(() => a.sent.length === 5);
    assert.deepStrictEqual([a.sent.slice(2).map(String), new Set(a.ids).size, t.busy, g.lines(t).pop()], [[AFTER(true), 'two', 'three'], 5, true, `${FIRST} has room again, and this tab carries on.`]); }
  // … on another account: a new process there. What made room doesn't matter: a reading, a sign-in, a label, another
  // model
  for (const room of [(g) => g.read('b', { weekly_all: 0 }), (g) => g.signIn('b'), (g) => g.host.setLabel('c', 'personal')]) { const { g, t, a } = await waiting(); await room(g); await until(() => g.runs(t).length === 2); assert.deepStrictEqual([a.disposed, g.runs(t)[1][1].length, g.runs(t)[1][1][1]], [true, 2, 'two']);
    assert.strictEqual(g.runs(t)[1][1][0], W.carryOnText({ stoppedAt: at(24, 15, 54), now: g.now(), waited: true, same: false }));
    // from there it is back on the first, which it left as that was out
    g.agent(t).finish(); g.agent(t).finish(); assert.strictEqual(t.busy, false);
    g.at(16, 1); await g.say(t, 'later'); assert.deepStrictEqual([t.profile, g.lines(t).pop()], ['a', `${FIRST} has room again, so this tab is back on it.`]); }
  // an idle tab's message that finds all out: the same wait, and it alone goes out
  { const g = await open({ labels: BOTH }), t = g.tab(); g.mark('a', 'five_hour', FOUR); g.mark('b', 'seven_day', at(28, 21, 0)); await g.say(t, 'one'); assert.deepStrictEqual([g.lines(t), g.runs(t)], [[WAIT], []]); g.at(16, 1); await until(() => g.runs(t).length); assert.deepStrictEqual(g.runs(t), [['a', ['one']]]); }
  // ended by the user: what was queued is back in the box, nothing goes out later
  for (const act of [(g, t) => g.press(t, 'groupCancel'), (g, t) => g.v.fire({ type: 'stop', sid: t.id }), (g, t) => g.v.fire({ type: 'setProfile', sid: t.id, id: 'b' }), (g, t) => g.v.fire({ type: 'switchVendor', sid: t.id, kind: 'codex', profile: 'p-chatgpt' }), (g) => g.host.remove('personal')]) { const { g, t } = await waiting(); await act(g, t); g.at(16, 1); await flush(); assert.deepStrictEqual([g.box(t), t.onward.state, g.runs(t)[0][1].length], ['two', '', 2]); }

  /** The buttons under the tab's lines that can still be pressed; and what stands in their place where it is over. */
  const buttons = (t) => t.history.filter((e) => e.kind === 'note' && e.actions).flatMap((e) => e.actions.map((x) => x.id)), done = (t) => t.history.filter((e) => e.kind === 'note' && e.done).map((e) => e.done);
  const MONDAY = at(28, 21, 0), EIGHT = at(24, 20, 0), CANCEL = 'groupCancel', works = (a) => a.emit({ kind: 'background', tasks: [{ id: 'bg-1', description: 'npm test' }] });
  const LOGIN = [reason('account', 'authentication_failed'), 'Failed to authenticate: The login was revoked'], times = (g, t) => g.lines(t).filter((l) => l === ENDED).length;
  const sentBehind = (a) => a.sent.slice(2).map(String);
  /** A tab that waits from a message: every account of its group is out as `texts` are sent to it. */
  const outAll = async (texts) => { const g = await open({ labels: BOTH }), t = g.tab(); g.mark('a', 'five_hour', FOUR); g.mark('b', 'seven_day', MONDAY); for (const text of texts) await g.say(t, text); return { g, t }; };

  // the page is idle all the while, the stopped turn's numbers are there without its words, and the working time and
  // the page's Working… start anew at the end
  { const { g, t, a } = await start(); g.mark('b', 'seven_day', MONDAY); counts(a, 1000, 0.1, 0.5, { input: 1 }); a.refuse(five, WORDS); await until(() => t.onward.state === 'waiting');
    assert.deepStrictEqual(said(g, t), [['busy', true], ['note', WAIT], ['result', undefined], ['busy', false]]); assert.deepStrictEqual([g.events(t).find((e) => e.kind === 'result').duration_ms, t.costSoFar, buttons(t)], [1000, 0.5, [CANCEL]]);
    await settled(); const before = Date.now(); g.at(16, 1); await until(() => a.sent.length === 2); assert.deepStrictEqual([g.busy(t), t.busySince >= before, buttons(t), done(t), a.sent.map(String)], [[true, false, true], true, [], [], ['go', 'go']]);
    a.finish(); await settled(); assert.deepStrictEqual([g.busy(t), t.onward.state, t.onward.going, t.onward.own.get('a').some((m) => m.why === 'account')], [[true, false, true, false], '', false, false]); }

  // a turn Claude Code starts by itself in a wait: refused, nothing of it shows, and the wait goes on, with the later
  // time
  for (const from of ['a turn', 'a message']) {
    const { g, t, a } = from === 'a turn' ? await waiting() : await (async () => { const s = await start(); s.a.finish(); s.g.mark('a', 'five_hour', FOUR); s.g.mark('b', 'seven_day', MONDAY); await s.g.say(s.t, 'two'); return s; })(); await settled();
    const shown = g.events(t).length; a.begin('a command ended'); a.emit(REJECTED); await settled(); assert.deepStrictEqual([g.events(t).slice(shown).map((e) => e.kind).filter((k) => k !== 'status'), t.busy], [[], false], from);
    a.refuse(five, WORDS, { event: false }); await settled(); assert.deepStrictEqual([g.events(t).slice(shown).map((e) => e.kind).filter((k) => k !== 'status'), t.onward.state, a.sent.length, g.box(t)], [[], 'waiting', from === 'a turn' ? 2 : 1, ''], from);
    g.at(16, 1); await until(() => a.sent.length > 2 || (from !== 'a turn' && a.sent.length > 1)); assert.strictEqual(a.sent.map(String).pop(), 'two'); }
  // answered, it is shown, in its order, and ends the mark; the tab carries on at its end, not before. The page hears
  // it is at work with the first sign of an answer, and what came before that comes behind it
  { const { g, t, a } = await waiting(); await settled(); const shown = g.events(t).length; g.at(15, 55); a.begin('a command ended'); a.emit({ kind: 'thinking', text: 'Hm.' }); await settled(); assert.deepStrictEqual([t.busy, g.events(t).slice(shown).some((e) => e.kind === 'thinking')], [false, false]);
    a.emit({ kind: 'delta', text: 'ans' }); assert.deepStrictEqual([t.busy, g.events(t).slice(shown).map((e) => e.kind).filter((k) => k !== 'status' && k !== 'session')], [true, ['busy', 'thinking', 'delta']]); g.signIn('b'); await settled(); assert.deepStrictEqual([t.onward.state, a.sent.length], ['waiting', 2]);
    a.finish(); await until(() => a.sent.length > 2); assert.deepStrictEqual([g.host.marksOf('a').length, a.sent.slice(2).map(String), g.busy(t)], [0, [W.carryOnText({ stoppedAt: at(24, 15, 54), now: g.now(), waited: true, same: true }), 'two'], [true, false, true, false, true]]); }
  // a tool that starts is such a sign, and so is a whole answer
  for (const sign of [{ kind: 'tool_start', name: 'Bash' }, { kind: 'tool_use', id: 'u1', name: 'Bash', input: { command: 'ls' } }, { kind: 'text', text: 'answered' }]) { const { t, a } = await waiting(); await settled(); a.begin('a command ended'); assert.strictEqual(t.busy, false); a.emit(sign); assert.strictEqual(t.busy, true, sign.kind); }
  // one that has answered and is refused after that is the one to carry on: at the end, though the wait came from a
  // message
  { const { g, t, a } = await start(); a.finish(); g.mark('a', 'five_hour', FOUR); g.mark('b', 'seven_day', MONDAY); await g.say(t, 'two'); a.begin('a command ended'); a.emit({ kind: 'delta', text: 'ans' }); g.at(15, 56); a.refuse(five, WORDS); await settled();
    assert.deepStrictEqual([t.busy, t.onward.state, said(g, t).filter(([, text]) => text === WORDS || /rate limit/.test(text))], [false, 'waiting', []]); g.at(16, 1); await until(() => a.sent.length === 3); assert.deepStrictEqual(a.sent.slice(1).map(String), [W.carryOnText({ stoppedAt: at(24, 15, 56), now: at(24, 16, 1), waited: true, same: true }), 'two']); }
  // a card it asks is a sign too; and a turn that ends with no answer and no refusal is shown as any
  { const { g, t, a } = await waiting(); await settled(); a.begin('a command ended'); t.pending.set('p1', () => {}); a.emit({ kind: 'permission', id: 'p1', tool: 'Bash', input: { command: 'ls' } }); assert.deepStrictEqual([t.busy, g.events(t).filter((e) => e.kind === 'permission').length], [true, 1]); }
  { const { g, t, a } = await waiting(); await settled(); const n = g.events(t).filter((e) => e.kind === 'result').length; a.begin('a command ended'); a.held = null; a.running = false; a.emit({ kind: 'result', ok: false, duration_ms: 1, error: 'it stopped' }); a.emit({ kind: 'busy', busy: false }); await settled(); assert.deepStrictEqual([g.events(t).filter((e) => e.kind === 'result').slice(n).map((e) => e.error), t.busy, t.onward.state], [['it stopped'], false, 'waiting']); }

  // one that asked no model has nothing to show: Claude Code begins such a turn as an agent in the background ends
  // behind a refusal, and it succeeds with no answer. What that agent said is shown once the process is idle, and the
  // wait goes on. One that did ask is shown as any
  {
    const none = { kind: 'result', ok: true, duration_ms: 2, turns: 0, unasked: true }, words = { kind: 'text', text: 'from the agent', sub: 'agent-1' };
    const shown = async (before, result) => {
      const { g, t, a } = await waiting(); await settled(); const n = g.events(t).length;
      a.begin('an agent ended'); for (const ev of before) a.emit(ev);
      a.held = null; a.running = false; a.emit(result); a.emit({ kind: 'busy', busy: false }); await settled();
      const seen = g.events(t).slice(n).filter((e) => ['busy', 'result', 'text'].includes(e.kind)).map((e) => (e.kind === 'busy' ? e.busy : e.kind)), { state } = t.onward;
      g.at(16, 1); await until(() => a.sent.length === 4); assert.strictEqual(String(a.sent[3]), 'two'); return [seen, state];
    };
    assert.deepStrictEqual(await shown([], none), [[], 'waiting']);
    assert.deepStrictEqual(await shown([words], none), [['text'], 'waiting']);
    assert.deepStrictEqual(await shown([words], { ...none, unasked: undefined }), [[true, 'text', 'result', false], 'waiting']);
    // behind a turn that is shown, it neither ends that nor shows the tab at work again
    assert.deepStrictEqual(await shown([{ kind: 'text', text: 'It is done.' }, { kind: 'result', ok: true, duration_ms: 1 }], none), [[true, 'text', 'result', false], 'waiting']);
    // nor is it the end of one that is shown
    assert.deepStrictEqual(await shown([{ kind: 'text', text: 'It is done.' }], none), [[true, 'text', false], 'waiting']);
    // what an agent said is shown once, however the turn behind it goes: ended, with Claude Code saying just before it
    // is idle that a turn had a message; refused, before its words or after them; with no result; or with the process
    // in another conversation, or let go
    const five2 = { kind: 'refusal', refusal: five, words: WORDS, sub: false }, idle = { kind: 'busy', busy: false }, failed = { kind: 'result', ok: false, duration_ms: 1, error: WORDS };
    for (const [name, evs] of Object.entries({
      settled: [words, none, { kind: 'dequeued', qid: 'x' }, idle], refused: [words, five2, failed, idle], behind: [five2, words, failed, idle], 'no result': [words, five2, idle],
      silent: [words, { kind: 'busy', busy: true }, idle], next: [words, five2, failed, { kind: 'dequeued', qid: 'x' }, five2, failed, idle], cleared: [words, { kind: 'session', id: 'another' }],
      // its thoughts come with no mark; the refusal's words behind the refusal are the turn's own, and aren't shown
      unmarked: [none, { kind: 'thinking', text: 'from the agent' }, { kind: 'dequeued', qid: 'x' }, idle], "the refusal's": [words, five2, { kind: 'text', text: WORDS }, failed, idle], "the turn's": [words, five2, { kind: 'thinking', text: 'Hm.' }, failed, idle],
    })) {
      const { g, t, a } = await waiting(); await settled(); const n = g.events(t).length;
      a.begin('an agent ended'); a.held = null; a.running = false; for (const ev of evs) a.emit({ ...ev }); await settled();
      const seen = g.events(t).slice(n).filter((e) => ['busy', 'result', 'text', 'thinking', 'dequeued'].includes(e.kind)).map((e) => e.text || e.kind);
      assert.deepStrictEqual([seen, t.onward.state], [['from the agent'], 'waiting'], name);
    }
    { const { g, t, a } = await waiting(); await settled(); a.begin('an agent ended'); a.emit({ ...words }); t.restart(); await settled(); assert.strictEqual(g.events(t).filter((e) => e.text === 'from the agent').length, 1); }
  }
  // the cost of a turn that isn't shown is that of the next result shown, once, and is what the next process counts from:
  // an agent in the background may have worked for hours. In a wait, of a turn that asked no model, and of a refused one
  {
    const worth = (ev, costTurn, cost) => ({ ...ev, costTurn, cost }), none = { kind: 'result', ok: true, duration_ms: 2, unasked: true }, failed = { kind: 'result', ok: false, duration_ms: 1, error: WORDS };
    const results = (g, t) => g.events(t).filter((e) => e.kind === 'result').map((e) => [e.costTurn && e.costTurn.toFixed(2), e.cost]), refusal = { kind: 'refusal', refusal: five, words: WORDS, sub: false };
    // by a limit or its account's org; and of one that comes once the process counts as idle
    for (const evs of [[worth(none, 2, 2.5)], [refusal, worth(failed, 2, 2.5)], [worth({ ...failed, error: REFUSAL }, 2, 2.5)], [refusal, { kind: 'busy', busy: false }, worth(failed, 2, 2.5)]]) {
      const { g, t, a } = await waiting(); await settled(); const n = results(g, t).length;
      a.begin('an agent ended'); a.held = null; a.running = false; for (const ev of [...evs, { kind: 'busy', busy: false }]) a.emit(ev); await settled();
      assert.deepStrictEqual([results(g, t).length - n, t.costSoFar], [0, 2.5]);
      g.at(16, 1); await until(() => a.sent.length === 4); counts(a, 10, 0.5, 3, {}); a.finish(); await settled(); a.finish(); await settled();
      assert.deepStrictEqual([results(g, t)[n], results(g, t).slice(n + 1).every(([x]) => x === '0.50'), t.costSoFar], [['2.50', 3], true, 3]);
    }
    // … also where the turn goes on in another process
    { const { g, t, a } = await waiting(); await settled(); const n = results(g, t).length; a.begin('an agent ended'); a.held = null; a.running = false; a.emit(worth(none, 2, 2.5)); a.emit({ kind: 'busy', busy: false }); g.signIn('c'); g.host.setLabel('c', 'personal'); await agents(g, t, 2);
      const c = g.agent(t); assert.strictEqual(c.o.costBefore, 2.5); counts(c, 10, 0.5, 3, {}); c.finish(); await settled(); assert.deepStrictEqual([results(g, t)[n], t.costSoFar], [['2.50', 3], 3]); }
    // after a move, on the process that begins with it, and behind the refused turn, as the tab moves: with the stopped
    // turn's own, which came first though it is shown later
    { const { g, t, a } = await start(THREE); a.emit(refusal); a.emit(worth(failed, 0.1, 0.5)); a.emit(worth(none, 2, 2.5)); a.emit({ kind: 'dequeued', qid: 'x' }); a.emit(worth(failed, 0.25, 2.75)); await agents(g, t, 2); const b = g.agent(t), { emit } = b;
      assert.strictEqual(b.o.costBefore, 2.75); b.emit(worth(none, 1, 3.75)); assert.deepStrictEqual([results(g, t), t.costSoFar], [[], 3.75]);
      counts(b, 10, 0.5, 4.25, {}); b.finish(); assert.deepStrictEqual([results(g, t), t.costSoFar], [[['3.85', 4.25]], 4.25]); b.emit = emit; await g.say(t, 'next'); counts(b, 10, 0.5, 4.75, {}); b.finish(); assert.deepStrictEqual(results(g, t)[1], ['0.50', 4.75]); }
    // stopped on the way, or with no account to go on with: the one line has all of it, and none is shown for the other
    { const { g, t, a } = await start(), over = gate(); knobs.keepDone = over.shut; a.emit(refusal); a.emit(worth(failed, 0.1, 0.5)); a.emit(worth(none, 2, 2.5)); await until(() => a.disposed); STOP(g, t); over.open(); await settled(); assert.deepStrictEqual([results(g, t), t.costSoFar], [[['2.10', 2.5]], 2.5]); }
    { const { g, t, a } = await start(); g.mark('b', 'seven_day', MONDAY); a.emit(refusal); a.emit(worth(failed, 0.1, 0.5)); a.emit(worth(none, 2, 2.5)); a.emit({ kind: 'busy', busy: false }); await until(() => t.onward.state === 'waiting'); await settled(); assert.deepStrictEqual([results(g, t).length, t.costSoFar], [1, 2.5]);
      g.at(16, 1); await until(() => a.sent.length > 1); counts(a, 10, 0.5, 3, {}); a.finish(); await settled(); assert.deepStrictEqual([results(g, t).map(([x]) => Number(x)).reduce((x, y) => x + y).toFixed(2), t.costSoFar], ['2.60', 3]); }
    // a turn that no account can go on with, its process there still or ended by itself: shown is the turn's alone
    // (the other is found to lack the model while Claude Code is asked for a queued message)
    for (const ended of [false, true]) { const { g, t, a } = await start(), asked = gate(), { unqueue } = a; await g.say(t, 'two'); a.unqueue = () => asked.shut; Object.assign(a, { held: null, running: false });
      a.emit({ kind: 'refusal', refusal: LACKS, words: 'No model.', sub: false }); assert.strictEqual(t.onward.state, 'moving'); a.emit(worth(failed, 0.1, 0.5)); a.emit(worth(none, 2, 2.5)); a.emit({ kind: 'busy', busy: false }); a.ended = ended;
      g.host.refused('b', LACKS, { model: 'claude-opus-resolved' }); asked.open({ ok: true }); await settled(); a.unqueue = unqueue; assert.deepStrictEqual([results(g, t), t.busy, t.onward.state, g.runs(t).length, t.costSoFar], [[['0.10', 0.5]], false, '', 1, 2.5]);
      await g.say(t, 'three'); counts(g.agent(t), 10, 0.5, 3, {}); g.agent(t).finish(); assert.deepStrictEqual(results(g, t)[1], ['2.50', 3]); }
    // between two turns: with the next one's; and where it can't be told, no line gives a part of it for the whole
    for (const [mine, line] of [[2, '2.50'], [undefined, undefined]]) { const { g, t, a } = await start(); a.finish(); const n = results(g, t).length; a.emit(worth(none, mine, 2.5)); assert.deepStrictEqual([results(g, t).length, t.costSoFar], [n, 2.5]); await g.say(t, 'two'); counts(a, 10, 0.5, 3, {}); a.finish(); assert.deepStrictEqual(results(g, t)[n], [line, 3]); }

    // a /clear behind the refused turn: the old process is in another conversation from there on, whose cost starts at
    // 0, and nothing of that one counts in the conversation the tab stays in
    const behind = (a, { stopped = worth(failed, 0.1, 5) } = {}) => { Object.assign(a, { held: null, running: false }); for (const ev of [refusal, stopped, stopped && worth(none, 2, 7), { kind: 'session', id: 'elsewhere' }, worth({ ...failed, ok: true }, 0, 0.01), refusal, worth(failed, 0.01, 0.02), { kind: 'busy', busy: false }]) if (ev) a.emit({ ...ev }); };
    // … on a move, also where the stopped turn's own result never came
    { const { g, t, a } = await start(), was = t.agentSessionId; behind(a); await agents(g, t, 2); const b = g.agent(t); assert.deepStrictEqual([b.o.resume, b.o.costBefore, t.costSoFar], [was, 7, 7]);
      counts(b, 10, 0.5, 7.5, {}); b.finish(); assert.deepStrictEqual([results(g, t), t.costSoFar], [[['2.60', 7.5]], 7.5]); }
    { const { g, t, a } = await start(); behind(a, { stopped: null }); await agents(g, t, 2); const b = g.agent(t); assert.deepStrictEqual([b.o.costBefore, t.costSoFar], [undefined, null]); counts(b, 10, 0.5, 5.5, {}); b.finish(); assert.deepStrictEqual(results(g, t), [['0.50', 5.5]]); }
    // … on a move that is stopped
    { const { g, t, a } = await start(), over = gate(); knobs.keepDone = over.shut; behind(a, { stopped: null }); await until(() => a.disposed); STOP(g, t); over.open(); await settled(); assert.deepStrictEqual([results(g, t), t.busy, t.costSoFar], [[], false, null]); }
    { const { g, t, a } = await start(), was = t.agentSessionId; g.mark('b', 'seven_day', MONDAY); behind(a, { stopped: null }); await until(() => t.onward.state === 'waiting'); await settled(); assert.deepStrictEqual([t.agentSessionId, results(g, t).filter(([, cost]) => cost), t.costSoFar], [was, [], null]); }
    { const { g, t, a } = await start(), over = gate(); knobs.keepDone = over.shut; behind(a); await until(() => a.disposed); STOP(g, t); over.open(); await settled(); assert.deepStrictEqual([results(g, t), t.costSoFar], [[['2.10', 7]], 7]); }
    // … where the tab waits then, and where it waits already
    { const { g, t, a } = await start(), was = t.agentSessionId; g.mark('b', 'seven_day', MONDAY); behind(a); await until(() => t.onward.state === 'waiting'); await settled(); assert.deepStrictEqual([t.agentSessionId, results(g, t), t.costSoFar], [was, [['0.10', 5]], 7]);
      g.at(16, 1); await agents(g, t, 2); const b = g.agent(t); assert.strictEqual(b.o.costBefore, 7); counts(b, 10, 0.5, 7.5, {}); b.finish(); await settled(); assert.deepStrictEqual([results(g, t)[1], t.costSoFar], [['2.50', 7.5], 7.5]); }
    { const { g, t, a } = await waiting(); await settled(); a.begin('an agent ended'); behind(a); await settled(); assert.deepStrictEqual([t.onward.state, t.costSoFar], ['waiting', 7]); }
    // … where no account can go on with the turn: the tab hears it all then, and goes along to the new conversation
    for (const ended of [false, true]) { const { g, t, a } = await start(), asked = gate(); await g.say(t, 'two'); a.unqueue = () => asked.shut; Object.assign(a, { held: null, running: false });
      for (const ev of [{ kind: 'refusal', refusal: LACKS, words: 'No model.', sub: false }, worth(failed, 0.1, 5), worth(none, 2, 7), { kind: 'session', id: 'elsewhere' }, worth(none, 0.2, 0.2), worth({ ...failed, ok: true }, 0.1, 0.3), { kind: 'busy', busy: false }]) a.emit({ ...ev });
      a.ended = ended; g.host.refused('b', LACKS, { model: 'claude-opus-resolved' }); asked.open({ ok: true }); await settled(); assert.deepStrictEqual([t.onward.state, t.agentSessionId, results(g, t), t.costSoFar], ['', 'elsewhere', [['0.10', 5], ['0.30', 0.3]], 0.3]); }
    // … and where its process is let go by then, as the next account can't start: the tab stays where it was
    { const { g, t, a } = await start(), was = t.agentSessionId, over = gate(); knobs.keepDone = over.shut; Object.assign(a, { held: null, running: false });
      for (const ev of [{ ...refusal, refusal: LACKS }, { kind: 'session', id: 'elsewhere' }, { kind: 'text', text: 'said elsewhere' }, worth({ ...failed, ok: true }, 0.01, 0.01), { kind: 'busy', busy: false }]) a.emit({ ...ev });
      await until(() => a.disposed); g.signOut('b'); over.open(); await settled(); assert.deepStrictEqual([t.onward.state, t.agentSessionId, results(g, t), g.events(t).filter((e) => e.text === 'said elsewhere').length, t.busy, t.costSoFar], ['', was, [], 0, false, null]); }
    // the tab goes along with a /clear: what the old conversation cost, not shown yet or stored, isn't the new one's.
    // Nor is that of a turn that went on, where a plan is approved with its context cleared: only its time is
    { const { g, t, a } = await start(); a.finish(); a.emit(worth(none, 2, 2.5)); const n = results(g, t).length; await g.say(t, '/clear'); a.cleared('fresh'); assert.deepStrictEqual([t.agentSessionId, t.costSoFar], ['fresh', 0]); counts(a, 10, 0.01, 0.01, {}); a.finish(); assert.deepStrictEqual([results(g, t)[n], t.costSoFar], [['0.01', 0.01], 0.01]); }
    { const { g, t, a } = await start(); a.emit(refusal); a.emit({ ...worth(failed, 0.1, 5), duration_ms: 1000 }); await agents(g, t, 2); const b = g.agent(t); b.cleared('fresh'); counts(b, 10, 0.5, 0.5, {}); b.finish(); assert.deepStrictEqual([results(g, t), g.events(t).find((e) => e.kind === 'result').duration_ms], [[['0.50', 0.5]], 1010]); }
    // the first id that a tab hears of, and a copy's, take it to no other conversation: all of the turn's costs count
    { const { g, t, a } = await start(); t.agentSessionId = null; a.emit(refusal); a.emit(worth(failed, 0.1, 0.1)); await agents(g, t, 2); const b = g.agent(t); counts(b, 10, 0.5, 0.6, {}); b.finish(); assert.deepStrictEqual([!!t.agentSessionId, results(g, t)], [true, [['0.60', 0.6]]]); }
    { const { g, t, a } = await start(), was = t.agentSessionId; g.store.holds = [a.ids[0]]; a.emit(refusal); a.emit(worth(failed, 0.1, 5)); await agents(g, t, 2); refusesOn(g.agent(t)); await agents(g, t, 3); const c = g.agent(t); counts(c, 10, 0.5, 5.5, {}); c.finish(); assert.deepStrictEqual([c.o.fork, t.agentSessionId === was, results(g, t)], [true, false, [['0.60', 5.5]]]); }
    // but a /clear behind the copy's first turn does: that turn has its cost, and the new conversation's starts at 0
    { const { g, t, a } = await start(); g.store.holds = [a.ids[0]]; a.emit(refusal); a.emit(worth(failed, 0.1, 5)); await agents(g, t, 2); refusesOn(g.agent(t)); await agents(g, t, 3); const c = g.agent(t); assert.strictEqual(c.o.fork, true);
      c.emit(worth({ ...failed, ok: true }, 0.5, 5.5)); c.emit(worth(none, 2, 7.5)); assert.deepStrictEqual([results(g, t), t.costSoFar], [[['0.60', 5.5]], 7.5]);
      c.cleared('fresh'); assert.deepStrictEqual([t.agentSessionId, t.costSoFar], ['fresh', 0]); counts(c, 10, 0.01, 0.01, {}); c.finish(); assert.deepStrictEqual([results(g, t)[1], t.costSoFar], [['0.01', 0.01], 0.01]); }
  }
  // the words of an agent's own refusal, which come right behind it, aren't shown in a tab that waits: neither behind a
  // refused turn, nor after one, nor while the process is idle. What it says else is, and what another says, the same
  // words too
  {
    const sub = (text) => ({ kind: 'text', text, sub: true }), refused = [{ kind: 'refusal', refusal: five, words: WORDS, sub: true }, sub(WORDS)], five2 = { kind: 'refusal', refusal: five, words: WORDS, sub: false }, failed = { kind: 'result', ok: false, duration_ms: 1, error: WORDS }, idle = { kind: 'busy', busy: false };
    const all = [sub('before'), ...refused, sub('after'), sub(WORDS)];
    for (const [name, evs] of Object.entries({ 'behind a refusal': [five2, ...all, failed, idle], 'after the turn': [five2, failed, ...all, idle], 'before it': [...all, five2, failed, idle], idle: [five2, failed, idle, ...all], 'no words': [five2, failed, sub('before'), { ...refused[0], words: '' }, sub('after'), sub(WORDS), idle], 'other words': [five2, failed, refused[0], sub('before'), sub('after'), sub(WORDS), idle], "behind the turn's own": [sub('before'), sub('after'), five2, sub(WORDS), failed, idle] })) {
      const { g, t, a } = await waiting(); await settled(); const n = g.events(t).length;
      a.begin('an agent works'); Object.assign(a, { held: null, running: false }); for (const ev of evs) a.emit({ ...ev }); await settled();
      assert.deepStrictEqual(g.events(t).slice(n).filter((e) => e.kind === 'text').map((e) => e.text), ['before', 'after', WORDS], name);
    }
  }
  // nor has the one that the next account's process begins with, where the move ended work in the background: the turn
  // goes on behind it, and refused there too before Claude was told of that work, the account after tells it
  { const { g, t, a } = await start({ ...BOTH, c: 'personal' }), empty = { kind: 'result', ok: true, duration_ms: 100, turns: 0, unasked: true }, results = () => g.events(t).filter((e) => e.kind === 'result').length;
    a.emit({ kind: 'background', tasks: [{ id: 'x', type: 'bash', description: 'server' }] }); g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await agents(g, t, 2); const b = g.agent(t);
    b.emit(empty); assert.deepStrictEqual([results(), g.busy(t), t.onward.ours, !!t.onward.telling], [0, [true], true, true]);
    b.refuse({ ...five, ends: at(24, 20, 0) }, WORDS); await agents(g, t, 3); assert.deepStrictEqual(g.runs(t)[2], ['c', [W.carryOnText({ stoppedAt: at(24, 15, 54), now: at(24, 15, 54), background: true })]]);
    g.agent(t).finish(); assert.deepStrictEqual([results(), g.busy(t)], [1, [true, false]]); }
  // a tab that follows no group hears it, as before
  { const { g, t, a } = await start({}); a.emit({ kind: 'result', ok: true, duration_ms: 1, turns: 0, unasked: true }); assert.strictEqual(g.events(t).filter((e) => e.kind === 'result').length, 1); a.finish(); }
  // the turn was sent as it began, not as it is shown: an answer to it doesn't end a mark made in between
  { const { g, t, a } = await waiting(); await settled(); g.at(15, 55); a.begin('a command ended'); g.at(15, 56); g.host.refused('a', five); g.at(15, 57); a.emit({ kind: 'delta', text: 'ans' }); a.finish(); await settled(); assert.deepStrictEqual([t.onward.state, a.sent.length, t.busy], ['waiting', 2, false]); }
  // refused by the account's org, or as its login ended, it shows nothing of its own either, only the line on that; and
  // the process with that login is replaced at the end, on the same account too
  { const { g, t, a } = await waiting(); await settled(); const shown = said(g, t).length; a.begin('a command ended'); a.held = null; a.running = false; a.emit({ kind: 'result', ok: false, duration_ms: 1, error: REFUSAL }); a.emit({ kind: 'busy', busy: false }); await settled(); assert.deepStrictEqual([said(g, t).slice(shown), t.onward.state], [[], 'waiting']); }
  { const { g, t, a } = await waiting(); await settled(); const shown = said(g, t).length; a.begin('a command ended'); a.refuse(...LOGIN); await settled(); assert.deepStrictEqual([said(g, t).slice(shown), t.onward.state], [[['note', `${FIRST} is signed out, and ${SECOND} is out until Monday 9:00 PM. This tab carries on by itself on Monday 9:00 PM.`]], 'waiting']); g.signIn('a'); await agents(g, t, 2); assert.deepStrictEqual([a.disposed, g.runs(t)[1]], [true, ['a', [W.carryOnText({ stoppedAt: at(24, 15, 54), now: g.now(), waited: true, same: true }), 'two']]]); }
  // Cancel just as it is refused: what it had said before that isn't shown
  { const { g, t, a } = await waiting(); await settled(); a.begin('a command ended'); a.emit({ kind: 'thinking', text: 'Hm.' }); a.emit({ kind: 'refusal', refusal: five, words: WORDS, sub: false }); STOP(g, t); assert.strictEqual(g.events(t).some((e) => e.kind === 'thinking'), false); }
  // nothing goes into such a turn, though another account has room by then, from a message too; nor into one that
  // begins while the file is asked at the wait's end
  { const { g, t, a } = await start(); a.finish(); g.mark('a', 'five_hour', FOUR); g.mark('b', 'seven_day', MONDAY); await g.say(t, 'two'); a.begin('a command ended'); g.signIn('b'); await settled(); assert.deepStrictEqual([t.onward.state, a.disposed], ['waiting', false]); a.finish(); await until(() => t.onward.state === ''); assert.strictEqual([a.sent, ...g.runs(t).slice(1).map(([, x]) => x)].flat().map(String).filter((x) => x === 'two').length, 1); }
  { const { g, t, a } = await waiting(), asked = gate(), { holds } = t; await settled(); t.holds = () => asked.shut; g.at(16, 1); await settled(); a.begin('a command ended'); asked.open(new Set([a.ids[0]])); await settled(); assert.deepStrictEqual([t.onward.state, a.sent.length], ['waiting', 2]); t.holds = holds; a.finish(); await until(() => a.sent.length === 4); assert.deepStrictEqual(a.sent.slice(2).map(String), [AFTER(true), 'two']); }

  // another account back sooner than the one named: a new line says so, and the old one loses its Cancel, with no word
  // in its place, for the page and in what is replayed
  { const { g, t } = await waiting(); await settled(); const [{ nid }] = g.events(t).filter((e) => e.kind === 'note'); g.host.refused('b', { ...week, ends: at(24, 15, 59) }); await settled();
    assert.strictEqual(t.onward.state, 'waiting'); assert.deepStrictEqual([g.lines(t), buttons(t), done(t)], [[WAIT, WAIT.replace(FIRST, SECOND).replace('4:00 PM', '3:59 PM')], [CANCEL], []]);
    assert.deepStrictEqual(g.events(t).filter((e) => e.kind === 'noteDone').map(({ kind, nid: of, text }) => [kind, of, text]), [['noteDone', nid, undefined]]); assert.deepStrictEqual(t.onward.view(), { text: 'waits until 3:59 PM', offered: false }); }
  // the first one back 30 seconds later: no new line; two minutes later than the line says: one. Past midnight: none
  { const { g, t } = await waiting(); await settled(); const later = (ms) => { g.host.refused('a', { ...five, ends: FOUR + ms }); return g.lines(t).length; }; assert.deepStrictEqual([later(30000), later(60000), later(120000), g.lines(t).pop(), buttons(t)], [1, 1, 2, WAIT.replace('4:00', '4:02'), [CANCEL]]); }
  { const { g, t } = await outAll(['one']), n = g.lines(t).length; g.host.refused('a', { ...five, ends: at(25, 4, 0) }); assert.strictEqual(g.lines(t).length, n + 1); g.at(0, 5, 25); assert.deepStrictEqual([g.lines(t).length, t.onward.state, t.onward.view().text], [n + 1, 'waiting', 'waits until 4:00 AM']); }
  // what is wrong with an account changed: a new line too
  { const { g, t } = await waiting(); await settled(); g.signOut('b'); g.host.tick(); assert.deepStrictEqual([g.lines(t).length, g.lines(t).pop(), g.actions(t).pop().map((x) => x.id)], [2, `${FIRST} is out until 4:00 PM, and ${SECOND} is signed out. This tab carries on by itself at 4:00 PM.`, ['profileSignIn:b', CANCEL]]); }

  // the model is named only where each account is out for one alone
  { const g = await open({ labels: BOTH }), t = g.tab(); t.setModel('fable'); g.mark('a', 'five_hour', FOUR); g.host.refused('b', { ...week, limit: 'seven_day_overage_included', model: 'fable' }); await g.say(t, 'one'); assert.deepStrictEqual(g.lines(t), [WAIT]); }
  // from a message: with nobody signed in any more the tab waits on
  { const { g, t } = await outAll(['one']); g.signOut('a'); g.signOut('b'); g.host.tick(); assert.deepStrictEqual([t.onward.state, g.lines(t).pop(), g.box(t)], ['waiting', 'Both accounts are signed out. This tab carries on by itself once one is signed in.', '']); g.signIn('b'); await agents(g, t, 1); assert.deepStrictEqual(g.runs(t), [['b', ['one']]]); }
  // and its end is one of a turn that goes on by itself: an account's own reason is waited after, and what the file has
  // of it by then doesn't go again
  { const { g, t } = await outAll(['one']); g.at(16, 1); await agents(g, t, 1); const a = g.agent(t); t.agentSessionId = 'sess-one'; g.store.holds = [a.ids[0]]; a.refuse(reason('account', 'account_on_hold'), 'On hold.'); await until(() => t.onward.state === 'waiting'); await settled(); g.signIn('b'); await agents(g, t, 2); assert.deepStrictEqual(g.runs(t)[1], ['b', [W.carryOnText({ stoppedAt: at(24, 16, 1), now: g.now(), waited: true, same: false })]]); }

  // only Fable is out: the line names it, and another model picked in either way carries on at once
  for (const pick of [(t) => t.setModel('haiku'), (t) => t.choose('haiku', '')]) {
    const fable = { ...week, limit: 'seven_day_overage_included', model: 'fable' }, { g, t, a } = await start(); a.finish(); t.setModel('fable'); await settled(); await g.say(t, 'two'); g.host.refused('b', fable); g.store.holds = [a.ids[1]]; a.refuse(fable, WORDS); await until(() => t.onward.state === 'waiting');
    assert.match(g.lines(t).pop(), /^Both accounts are out of Fable\. .* or now on another model\.$/); await settled(); pick(t); await until(() => a.sent.length === 3); assert.deepStrictEqual([a.disposed, t.onward.state, g.lines(t).pop()], [false, '', `${FIRST} has room again, and this tab carries on.`]); }

  // both signed out while the turn goes on by itself: the line for that, and it carries on once one is signed in, in
  // this window or another. Where that is the one its process is on, the process is replaced, as it holds the refused
  // login
  for (const [id, other] of [['a', false], ['b', false], ['a', true], ['b', true]]) {
    const { g, t, a } = await start(), two = other ? await open({ beside: g }) : null, what = `${id} ${other}`; g.m; await g.say(t, 'two'); g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await agents(g, t, 2); const b = g.agent(t); g.store.holds.push(b.ids[0]);
    g.host.refused('a', LOGIN[0]); g.signOut('a'); b.refuse(...LOGIN); await until(() => t.onward.state === 'waiting');
    assert.deepStrictEqual([g.lines(t).pop(), g.actions(t).pop().map((x) => x.id), t.onward.view().text, b.disposed], [`Both accounts are signed out. This tab carries on by itself once one is signed in.`, ['profileSignIn:a', CANCEL], 'waits for a sign-in', false], what); await settled(); g.host.tick(); assert.strictEqual(t.onward.state, 'waiting');
    if (two) { two.signIn(id); g.m.perch.profileWarns.clear(); g.host.readMarks(['a', 'b'].map((x) => g.host.signInOf(g.m.perch.profileOf(x)))); g.at(16, 0); } else g.signIn(id);
    await agents(g, t, 3); assert.deepStrictEqual([b.disposed, g.runs(t)[2][0], g.runs(t)[2][1].length, g.box(t), t.relogin], [true, id, 2, '', false], what); }
  // … also where none can run as the turn is refused, and nothing is tried
  { const { g, t, a } = await start(); g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await agents(g, t, 2); g.signOut('a'); g.signOut('b'); g.agent(t).refuse(...LOGIN); await settled(); assert.deepStrictEqual([t.onward.state, g.lines(t).pop()], ['waiting', 'Both accounts are signed out. This tab carries on by itself once one is signed in.']); }
  // each sign of a sign-in elsewhere is enough: the window's mark is gone, a login was written, or one is there again
  { const elsewhere = async (seen, is) => { const { g, t, a } = await start(); g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await agents(g, t, 2); g.mark('a', 'seven_day', MONDAY); const { host } = g, { marksOf } = host; let now = seen; host.signInNow = () => now; host.marksOf = function (id) { return id === 'b' ? [] : marksOf.call(this, id); };
      g.agent(t).refuse(...LOGIN); await until(() => t.onward.state === 'waiting'); await settled(); host.tick(); assert.strictEqual(t.onward.state, 'waiting'); now = is; host.tick(); await settled(); return t.onward.state; };
    const mark = { until: at(24, 17, 0) }, seen = { mark, written: 5, ready: true };
    assert.deepStrictEqual([await elsewhere(seen, { ...seen, mark: null }), await elsewhere(seen, { ...seen, written: 6 }), await elsewhere({ ...seen, ready: false }, seen)], ['', '', '']); assert.strictEqual(await elsewhere({ ...seen, mark: { until: at(24, 15, 54) } }, { ...seen, mark: null }), 'waiting', 'a mark whose time was over'); }
  // … though the marks can't be written: by when its login was
  { const { g, t, a } = await start(), two = await open({ beside: g }); g.m; g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await agents(g, t, 2); g.mark('a', 'seven_day', MONDAY); g.agent(t).refuse(...LOGIN); await until(() => t.onward.state === 'waiting'); await settled(); g.host.tick(); assert.strictEqual(t.onward.state, 'waiting');
    const { marksOf } = g.host; g.host.marksOf = function (id) { return id === 'b' ? [] : marksOf.call(this, id); }; assert.deepStrictEqual(t.onward.own.get('b').map((m) => m.why), ['account']); two.signIn('b'); g.host.tick(); await agents(g, t, 3); assert.strictEqual(g.runs(t)[2][0], 'b'); }
  // … or in a terminal, which no window hears of: also by when its login was, once the window's mark on it is over
  { const { g, t, a } = await start(), { perch } = g.m, later = new Date(Date.now() + 10000); g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await agents(g, t, 2); g.mark('a', 'seven_day', MONDAY); g.agent(t).refuse(...LOGIN); await until(() => t.onward.state === 'waiting'); await settled();
    g.at(17, 0); await settled(); assert.deepStrictEqual([t.onward.state, g.host.marksOf('b').length], ['waiting', 0]); fs.utimesSync(path.join(perch.signInFolder(perch.profileOf('b')), '.credentials.json'), later, later); g.host.tick(); await agents(g, t, 3); assert.deepStrictEqual(g.runs(t).map(([id]) => id), ['a', 'b', 'b']); }
  // a login that has just landed, and isn't judged yet, ends no wait, nor is it said: it may be another account's
  { const { g, t, a } = await start(), { perch } = g.m, folder = perch.signInFolder(perch.profileOf('b')); g.signOut('b'); g.mark('b', 'five_hour', FOUR); a.refuse(five, WORDS); await until(() => t.onward.state === 'waiting'); await settled(); const n = g.lines(t).length;
    const dir = require('../src/gateway').expandHome(folder, g.m.home); perch.landingFolders = new Set([dir]); g.host.answered('b', { model: '', sentAt: g.now() + 1 }); fs.writeFileSync(path.join(dir, '.credentials.json'), JSON.stringify({ claudeAiOauth: { accessToken: 'made-up' } })); perch.profileWarns.clear(); g.host.tick(); await settled(); assert.deepStrictEqual([t.onward.state, g.lines(t).length], ['waiting', n]);
    perch.landingFolders.clear(); g.signIn('b'); await agents(g, t, 2); assert.strictEqual(g.runs(t)[1][0], 'b'); }
  { const { g, t } = await waiting(), { perch } = g.m; await settled(); perch.landingFolders = new Set([perch.signInFolder(perch.profileOf('b'))]); g.host.tick(); assert.deepStrictEqual([t.onward.state, g.lines(t)], ['waiting', [WAIT]]); }

  // from a message, with work in the background, and the other account back first: the work ends with the move, said
  // once. Where its own account is back it stays there, and the work goes on, though the other comes first in the group
  { const { g, t, a } = await start(); works(a); a.finish(); g.mark('a', 'five_hour', FOUR); g.mark('b', 'seven_day', MONDAY); await g.say(t, 'two'); assert.strictEqual(t.onward.state, 'waiting'); g.signIn('b'); await agents(g, t, 2); assert.deepStrictEqual([g.runs(t)[1], times(g, t), a.disposed], [['b', ['two']], 1, true]); }
  { const { g, t, a } = await start(); g.mark('a', 'five_hour', FOUR); a.finish(); await g.say(t, 'on b'); const b = g.agent(t); works(b); b.finish(); g.mark('b', 'five_hour', FOUR); await g.say(t, 'two'); assert.strictEqual(t.onward.state, 'waiting'); g.at(16, 1); await until(() => t.busy); assert.deepStrictEqual([g.runs(t).map(([id]) => id), b.sent.map(String), times(g, t)], [['a', 'b'], ['on b', 'two'], 0]); }

  // × takes back one that is queued here; on the only one of a wait that a message began, the wait is over without a
  // word
  { const { g, t, a } = await waiting(); await g.say(t, 'three'); CROSS(g, t, 'two'); await settled(); assert.deepStrictEqual([g.bubbles(t), t.toTab().queued, t.onward.state], [['go', 'three'], 1, 'waiting']); g.at(16, 1); await until(() => a.sent.length === 4); assert.deepStrictEqual(a.sent.slice(2).map(String), [AFTER(true), 'three']); }
  { const { g, t, a } = await waiting(); CROSS(g, t, 'two'); await settled(); assert.deepStrictEqual([t.onward.state, g.box(t), t.toTab().queued], ['waiting', '', 0]); g.at(16, 1); await until(() => a.sent.length === 3); assert.strictEqual(String(a.sent[2]), AFTER(true)); }
  { const { g, t } = await outAll(['one', 'two']); CROSS(g, t, 'one'); await settled(); assert.strictEqual(t.onward.state, 'waiting'); CROSS(g, t, 'two'); await settled(); assert.deepStrictEqual([t.onward.state, buttons(t), done(t), g.lines(t), g.box(t)], ['', [], [], [WAIT], '']); g.at(16, 1); await settled(); assert.deepStrictEqual(g.runs(t), []); }
  // a message with nothing in it, its only file gone, begins no wait
  { const g = await open({ labels: BOTH }), t = g.tab(), notes = path.join(g.m.home, 'gone.txt'); g.mark('a', 'five_hour', FOUR); g.mark('b', 'seven_day', MONDAY); fs.writeFileSync(notes, 'notes'); g.v.fire({ type: 'drop', sid: t.id, uris: [`file://${notes}`] }); fs.rmSync(notes);
    await send(g, t, '', { chips: t.chips.map((c) => c.id) }); await settled(); assert.deepStrictEqual([t.onward.state, g.lines(t)], ['', ['1 file not found, so nothing was sent']]); }

  // a skill pack picked in a wait waits for the turn's real end, as in a busy tab; the process stays till then
  { const { g, t, a } = await waiting(), n = g.lines(t).length; g.v.fire({ type: 'setPack', sid: t.id, pack: 'pstack' }); await settled(); assert.deepStrictEqual([a.disposed, t.packWhenIdle, g.lines(t).slice(n)], [false, 'pstack', ['This chat takes it up after the current work.']]);
    g.at(16, 1); await until(() => a.sent.length === 4); assert.strictEqual(t.packWhenIdle, 'pstack'); a.finish(); a.finish(); await settled(); assert.deepStrictEqual([t.pack, t.packWhenIdle, a.disposed], ['pstack', null, true]); }
  // one picked during the refused turn does too; and a wait that is cancelled is the end of the work
  { const { g, t, a } = await start(); g.mark('b', 'seven_day', MONDAY); g.v.fire({ type: 'setPack', sid: t.id, pack: 'pstack' }); g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await until(() => t.onward.state === 'waiting'); await settled(); assert.deepStrictEqual([t.packWhenIdle, a.disposed], ['pstack', false]); STOP(g, t); await settled(); assert.deepStrictEqual([t.pack, t.packWhenIdle, a.disposed], ['pstack', null, true]); }

  // a message queued behind the refused turn that the process still runs, refused too: the file is read once it is
  // idle, and not before; and a file that names one only by the wait's end: it isn't sent again, and its bubble is an
  // ordinary one
  { const { g, t, a } = await start(), { emit } = a; g.mark('b', 'seven_day', MONDAY); await g.say(t, 'two'); await g.say(t, 'three'); const [, two] = t.turnMessages; a.unqueue = async (qid) => ({ ok: qid !== two.qid, why: 'taken' }); g.store.holds = [a.ids[0]];
    a.emit = (ev) => { if (ev.kind !== 'busy') emit(ev); }; a.refuse(five, WORDS); a.waiting = []; a.waitingIds = []; a.running = true; await until(() => t.onward.state === 'waiting'); a.taken(two.qid); a.begin('two'); await settled(); assert.deepStrictEqual([g.store.holdsAsked, t.toTab().queued, t.busy], [undefined, 2, false]);
    g.store.holds.push(a.ids[1]); a.emit = emit; a.refuse(five, WORDS, { event: false }); await settled(); assert.deepStrictEqual([g.store.holdsAsked.length, t.toTab().queued, g.events(t).filter((e) => e.kind === 'text').length, t.history.find((h) => h.text === 'two').queued], [1, 1, 0, false]);
    g.at(16, 1); await until(() => a.sent.length === 5); assert.deepStrictEqual(a.sent.slice(3).map(String), [AFTER(true), 'three']); }
  { const { g, t, a } = await waiting(); await g.say(t, 'three'); await settled(); g.store.holds.push(a.ids[1]); g.at(16, 1); await until(() => a.sent.length === 4); await settled(); assert.deepStrictEqual([a.sent.slice(2).map(String), g.bubbles(t), t.history.find((h) => h.text === 'two').queued], [[AFTER(true), 'three'], ['go', 'two', 'three'], false]); }
  // one typed before the file was read goes behind those that it lacks, in the box as well
  for (const cancelled of [false, true]) { const { g, t, a } = await start(), asked = gate(), { holds } = t; g.mark('b', 'seven_day', MONDAY); await g.say(t, 'two'); t.holds = () => asked.shut; a.refuse(five, WORDS); await until(() => t.onward.state === 'waiting'); await g.say(t, 'three'); asked.open(new Set([a.ids[0]])); await settled(); t.holds = holds; g.store.holds = [a.ids[0]]; if (cancelled) { STOP(g, t); await settled(); assert.strictEqual(g.box(t), 'two\n\nthree'); continue; } g.at(16, 1); await until(() => a.sent.length === 5); assert.deepStrictEqual(a.sent.slice(2).map(String), [AFTER(true), 'two', 'three']); }
  // and by the time the user ends it: it isn't in the box
  { const { g, t, a } = await waiting(); await g.say(t, 'three'); await settled(); g.store.holds.push(a.ids[1]); STOP(g, t); await settled(); assert.deepStrictEqual([g.box(t), g.bubbles(t)], ['three', ['go', 'two']]); }
  // the message the turn began with isn't in the file: it goes again as the turn's beginning, or is in the box, its
  // bubble still there, ahead of the rest
  { const { g, t, a } = await start(); g.mark('b', 'seven_day', MONDAY); await g.say(t, 'two'); a.refuse(five, WORDS); await until(() => t.onward.state === 'waiting'); await settled(); assert.strictEqual(t.toTab().queued, 1); g.at(16, 1); await until(() => a.sent.length === 4); assert.deepStrictEqual([a.sent.slice(2).map(String), g.bubbles(t)], [['go', 'two'], ['go', 'two']]); }
  { const { g, t, a } = await start(); g.mark('b', 'seven_day', MONDAY); await g.say(t, 'two'); a.refuse(five, WORDS); await until(() => t.onward.state === 'waiting'); STOP(g, t); await settled(); assert.deepStrictEqual([g.box(t), g.bubbles(t), buttons(t), done(t), a.disposed], ['go\n\ntwo', ['go'], [], ['Cancelled.'], false]); }
  // what goes once with a message, held by none, goes again with it; held, it isn't sent again
  for (const held of [true, false]) { const g = await open({ labels: BOTH }), t = g.tab(); t.handoff = { text: 'EARLIER', fits: true, messages: 1 }; t.records.push(RECORD('10:00')); await g.say(t, 'go'); await g.say(t, 'two'); const a = g.agent(t); g.mark('b', 'seven_day', MONDAY); g.store.holds = held ? [a.ids[0]] : []; a.refuse(five, WORDS); await until(() => t.onward.state === 'waiting'); await settled(); assert.deepStrictEqual([(t.handoff || {}).text, t.records.length], held ? [undefined, 0] : ['EARLIER', 1]);
    g.at(16, 1); await until(() => a.sent.length === 4); assert.deepStrictEqual(a.sent.slice(2).map(String), held ? [AFTER(true), 'two'] : [`EARLIER\n\n${RECORD('10:00')}\n\ngo`, 'two']); }

  // a /clear and a message behind the refused turn: the process is in another conversation, and is let go. The tab
  // keeps its own, and at the end a new process there gets the message that carries on, the /clear, then the other
  { const { g, t, a } = await start(), was = t.agentSessionId, ran = gate(); g.mark('b', 'seven_day', MONDAY); await g.say(t, '/clear'); await g.say(t, 'after'); g.store.holds = [a.ids[0]]; a.unqueue = async () => ({ ok: false, why: 'taken' });
    a.emit = ((emit) => (ev) => { if (ev.kind !== 'busy') emit(ev); })(a.emit); a.refuse(five, WORDS); await until(() => t.onward.state === 'waiting'); a.taken(t.onward.wait.asked[1].qid); knobs.keepDone = ran.shut; a.cleared('elsewhere'); assert.strictEqual(a.disposed, true); await settled(); assert.deepStrictEqual([g.store.holdsAsked, t.agentSessionId], [undefined, was]);
    ran.open(); delete knobs.keepDone; await settled(); g.at(16, 1); await agents(g, t, 2); assert.deepStrictEqual([g.agent(t).o.resume, g.runs(t)[1], t.onward.state], [was, ['a', [AFTER(true), '/clear', 'after']], '']); }
  // so it is where that came before the wait
  { const { g, t, a } = await start(), was = t.agentSessionId; g.mark('b', 'seven_day', MONDAY); await g.say(t, '/clear'); g.store.holds = [a.ids[0]]; a.unqueue = async () => ({ ok: false, why: 'taken' }); a.refuse(five, WORDS); a.cleared('elsewhere'); await until(() => t.onward.state === 'waiting'); await settled(); assert.deepStrictEqual([a.disposed, t.agentSessionId, t.toTab().queued, buttons(t)], [true, was, 1, [CANCEL]]); }

  // it is on its way all the while, wherever it is kept: with the turn, with the wait till that turn is over, or in the
  // queue. What he picks by then is for the conversation that comes of it (note 225, chatPicks.js). Not once it is back
  // in the box
  { const { g, t, a } = await start(), { emit } = a, is = () => [...[t.turnMessages, t.onward.wait?.asked || [], t.queue].map((all) => all.some((m) => m.composed.text === '/clear')), t.clearing?.composed.text], all = [is()]; g.mark('b', 'seven_day', MONDAY); await g.say(t, '/clear'); all.push(is());
    g.store.holds = [a.ids[0]]; a.emit = (ev) => { if (ev.kind !== 'busy') emit(ev); }; a.refuse(five, WORDS); await until(() => t.onward.state === 'waiting'); all.push(is()); emit({ kind: 'busy', busy: false }); await settled(); all.push(is()); STOP(g, t); await settled(); all.push(is());
    assert.deepStrictEqual([all, g.box(t)], [[[false, false, false, undefined], [true, false, false, '/clear'], [false, true, false, '/clear'], [false, false, true, '/clear'], [false, false, false, undefined]], '/clear']); }

  // the end by `credit`, an account used up that has refused nothing: its line says no more than that. The same where
  // another model is picked that no account has: Claude Code says so, and nothing is waited for
  { const { g, t } = await waiting(); await settled(); g.read('b', { weekly_all: 0, session: 100 }); await agents(g, t, 2); assert.deepStrictEqual([g.runs(t)[1][0], g.lines(t)], ['b', [WAIT, `This tab carries on with ${SECOND}.`]]); }
  { const fable = { ...week, limit: 'seven_day_overage_included', model: 'fable' }, { g, t, a } = await start(); t.setModel('fable'); for (const id of ['a', 'b']) g.host.refused(id, { ...LACKS, code: 'model_not_found' }, { model: 'claude-haiku-resolved' }); g.host.refused('b', fable); g.store.holds = [a.ids[0]]; a.refuse(fable, WORDS); await until(() => t.onward.state === 'waiting'); await settled();
    t.setModel('haiku'); await until(() => a.sent.length === 2); assert.strictEqual(g.lines(t).pop(), `This tab carries on with ${FIRST}.`); a.refuse(LACKS, 'No such model.'); await settled(); assert.deepStrictEqual([t.onward.state, t.busy, said(g, t).slice(-3).map(([, text]) => text)], ['', false, ['No such model.', 'No such model.', false]]); }

  // the process goes for another cause, its profile's key say: the tab waits on, and the end starts a new one, told
  // that the work in the background ended. A mode picked, with its work, and Cancel instead: the user is told, once
  for (const cancelled of [false, true]) { const { g, t, a } = await waiting(); works(a); await settled(); t.restart(); await settled(); assert.deepStrictEqual([a.disposed, t.onward.state, buttons(t), times(g, t), g.box(t)], [true, 'waiting', [CANCEL], 0, '']);
    if (cancelled) { STOP(g, t); await settled(); assert.deepStrictEqual([times(g, t), g.box(t)], [1, 'two']); continue; } g.at(16, 1); await agents(g, t, 2); assert.deepStrictEqual([g.runs(t)[1], times(g, t)], [['a', [W.carryOnText({ stoppedAt: at(24, 15, 54), now: at(24, 16, 1), waited: true, same: true, background: true }), 'two']], 0]); }
  // an account had room by then, and only a turn of the process's own kept the tab: it carries on at once, at work as
  // the process ends
  { const { g, t, a } = await waiting(), over = gate(); await settled(); a.begin('a command ended'); g.signIn('b'); await settled(); assert.strictEqual(t.onward.state, 'waiting'); knobs.keepDone = over.shut; t.restart(); await settled(); assert.deepStrictEqual([t.onward.state, t.busy, g.runs(t).length], ['moving', true, 1]); over.open(); delete knobs.keepDone; await agents(g, t, 2); assert.strictEqual(g.runs(t)[1][1][1], 'two'); }
  // the wait cancelled as that process still ends: what was typed is in the box at once, and the next message waits
  // till it is gone, as it may still write to the conversation
  { const { g, t, a } = await start(), over = gate(); a.finish(); g.mark('a', 'five_hour', FOUR); g.mark('b', 'seven_day', MONDAY); await g.say(t, 'two'); knobs.keepDone = over.shut; t.restart(); await settled(); STOP(g, t); assert.strictEqual(g.box(t), 'two'); g.signIn('a'); await g.say(t, 'next'); await settled(); assert.strictEqual(g.runs(t).length, 1); over.open(); delete knobs.keepDone; await agents(g, t, 2); assert.ok(String(g.runs(t)[1][1][0]).endsWith('next')); }
  // a restart that waited for the turn's end is made as the wait begins, and said
  { const { g, t, a } = await start(); g.mark('b', 'seven_day', MONDAY); await g.say(t, 'two'); t.restartWhenIdle = 'This tab restarted.'; g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await until(() => t.onward.state === 'waiting'); await settled(); assert.deepStrictEqual([a.disposed, g.lines(t), t.toTab().queued], [true, [WAIT, 'This tab restarted.'], 1]); g.at(16, 1); await agents(g, t, 2); assert.deepStrictEqual(g.runs(t)[1], ['a', [AFTER(true), 'two']]); }
  // one that ends by itself: its error is shown, and the tab waits on. The work that ended with it ended by no move
  { const { g, t, a } = await waiting(); works(a); await settled(); ends(a, DEAD); await settled(); assert.deepStrictEqual([errors(g, t), t.onward.state, t.agent, g.busy(t)], [[DEAD], 'waiting', null, [true, false]]); STOP(g, t); await settled(); assert.deepStrictEqual([times(g, t), g.box(t)], [0, 'two']); }
  // in a turn that is shown: it says then that a turn has all that still waited there, and each is queued as before
  { const { g, t, a } = await start(); g.mark('b', 'seven_day', MONDAY); await g.say(t, 'two'); await g.say(t, 'three'); a.unqueue = async () => ({ ok: false, why: 'taken' }); g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await until(() => t.onward.state === 'waiting');
    a.begin('a command ended'); a.emit({ kind: 'delta', text: 'ans' }); assert.strictEqual(t.busy, true); ends(a, DEAD); await settled(); assert.deepStrictEqual([t.history.filter((h) => h.queued).map((h) => h.text), t.toTab().queued, t.busy], [['two', 'three'], 2, false]); }
  // the machine's gateway pin came or went in the meantime: the process is replaced, as a message sent by hand does it
  { const { g, t, a } = await waiting(); await settled(); t.pinChanged = () => t.agent === a; g.at(16, 1); await agents(g, t, 2); assert.deepStrictEqual([a.disposed, g.runs(t)[1]], [true, ['a', [AFTER(true), 'two']]]); }

  // Cancel while a turn that Claude Code began is held back: the tab shows it, at work, and its end. Refused after all,
  // it begins no other wait, as the user has ended this one, until they send something
  for (const refusedToo of [false, true]) { const { g, t, a } = await waiting(); await settled(); a.begin('a command ended'); await settled(); assert.strictEqual(t.busy, false); STOP(g, t); await settled(); assert.deepStrictEqual([t.busy, g.box(t), a.interrupted, buttons(t)], [true, 'two', 0, []]);
    if (refusedToo) a.refuse(five, WORDS, { event: false }); else a.finish(); await settled(); assert.deepStrictEqual([g.busy(t), t.onward.state, a.sent.length, g.events(t).some((e) => e.kind === 'text' && e.text === WORDS)], [[true, false, true, false], '', 2, refusedToo], String(refusedToo));
    // nor does a later one that it begins there
    a.begin('another command ended'); a.refuse(five, WORDS, { event: false }); await settled(); assert.deepStrictEqual([t.busy, t.onward.state, a.sent.length], [false, '', 2]);
    g.at(16, 1); await settled(); assert.strictEqual(a.sent.length, 2); g.mark('a', 'five_hour', at(24, 17, 0)); await g.say(t, 'next'); assert.strictEqual(t.onward.state, 'waiting'); }
  // × on the only message isn't their word on that: the turn held back then, refused, is waited after as in an idle tab
  { const { g, t, a } = await start(); a.finish(); g.mark('a', 'five_hour', FOUR); g.mark('b', 'seven_day', MONDAY); await g.say(t, 'two'); a.begin('a command ended'); await settled(); CROSS(g, t, 'two'); await settled(); assert.deepStrictEqual([t.busy, t.onward.state], [true, '']);
    a.refuse(five, WORDS, { event: false }); await until(() => t.onward.state === 'waiting'); g.at(16, 1); await until(() => a.sent.length === 2); assert.deepStrictEqual([String(a.sent[1]), g.box(t)], [AFTER(true), '']); }
  // Stop in a turn that is shown there stops it as well
  { const { g, t, a } = await waiting(); await settled(); a.begin('a command ended'); a.emit({ kind: 'delta', text: 'ans' }); STOP(g, t); await settled(); assert.deepStrictEqual([a.interrupted, t.busy, t.onward.state, g.box(t)], [1, false, '', 'two']); }
  // a message that the process may still have when the user ends the wait: it is in one place once that one is idle
  for (const has of [true, false]) { const { g, t, a } = await start(); g.mark('b', 'seven_day', MONDAY); await g.say(t, 'two'); const [, two] = t.turnMessages; a.unqueue = async () => ({ ok: false, why: 'taken' }); g.store.holds = [a.ids[0]]; a.emit = ((emit) => (ev) => { if (ev.kind !== 'busy' || a.over) emit(ev); })(a.emit); a.refuse(five, WORDS); a.waiting = []; a.waitingIds = [];
    await until(() => t.onward.state === 'waiting'); await g.say(t, 'late'); a.taken(two.qid); a.begin('two'); STOP(g, t); await settled(); assert.deepStrictEqual([g.box(t), t.busy], ['', true]); if (has) g.store.holds.push(a.ids[1]); a.over = true; a.finish(); await settled(); assert.deepStrictEqual([g.box(t), t.busy, a.sent.length], [has ? 'late' : 'two\n\nlate', false, 2], String(has)); }

  // … also where the user sends another meanwhile, and that one is refused: it alone is waited with
  { const { g, t, a } = await start(); g.mark('b', 'seven_day', MONDAY); await g.say(t, 'two'); const [, two] = t.turnMessages; a.unqueue = async () => ({ ok: false, why: 'taken' }); g.store.holds = [a.ids[0]]; a.emit = ((emit) => (ev) => { if (ev.kind !== 'busy' || a.over) emit(ev); })(a.emit); a.refuse(five, WORDS); a.waiting = []; a.waitingIds = [];
    await until(() => t.onward.state === 'waiting'); await g.say(t, 'late'); a.taken(two.qid); a.begin('two'); g.store.holds.push(a.ids[1]); STOP(g, t); await g.say(t, 'next'); a.over = true; a.refuse(five, WORDS, { event: false }); await until(() => t.onward.state === 'waiting'); await settled(); assert.deepStrictEqual([g.box(t), t.toTab().queued, g.bubbles(t)], ['late', 1, ['go', 'two', 'next']]);
    g.at(16, 1); await until(() => a.sent.length === 5); assert.deepStrictEqual(a.sent.slice(3).map(String), [AFTER(true), 'next']); }

  // the account just moved to can't start, and the one before it is out: the tab waits, with the line. What the move
  // ended in the background is told to Claude at the end of the wait, or, after Cancel, to the user
  for (const cancelled of [false, true]) { const { g, t, through } = await moving('ending', { first: (x, y, a) => works(a) }); g.signOut('b'); await through(); assert.deepStrictEqual([t.onward.state, g.lines(t), t.busy, g.box(t), times(g, t)], ['waiting', [LINE, `${FIRST} is out until 4:00 PM, and ${SECOND} is signed out. This tab carries on by itself at 4:00 PM.`], false, '', 0]);
    if (cancelled) { g.press(t, CANCEL); await settled(); assert.deepStrictEqual([times(g, t), g.box(t), t.onward.state], [1, 'two', '']); continue; }
    g.at(16, 1); await agents(g, t, 2); assert.deepStrictEqual([g.runs(t)[1], times(g, t)], [['a', [W.carryOnText({ stoppedAt: at(24, 15, 54), now: at(24, 16, 1), waited: true, same: true, background: true }), 'two']], 0]); }
  // the account chosen at a wait's end can't start either, as its login goes while the process before ends: it waits
  // again
  { const { g, t, a } = await waiting(), over = gate(); await settled(); knobs.keepDone = over.shut; g.signIn('b'); await until(() => a.disposed); g.signOut('b'); over.open(); delete knobs.keepDone; await until(() => t.onward.state === 'waiting'); await settled(); assert.deepStrictEqual([t.busy, g.runs(t).length, buttons(t), g.box(t), t.toTab().queued], [false, 1, ['profileSignIn:b', CANCEL], '', 1]);
    g.at(16, 1); await agents(g, t, 2); assert.deepStrictEqual([g.runs(t)[1], g.busy(t)], [['a', [AFTER(true), 'two']], [true, false, true, false, true]]); }

  // the message that told Claude of ended work never got there, as its turn was refused: the next one tells it
  for (const has of [true, false]) { const { g, t, a } = await start(); works(a); g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await agents(g, t, 2); const b = g.agent(t); if (has) g.store.holds.push(b.ids[0]); b.refuse({ ...five, ends: EIGHT }, WORDS); await until(() => t.onward.state === 'waiting'); await settled(); STOP(g, t); await settled(); assert.deepStrictEqual([times(g, t), t.onward.telling, t.onward.untold], [has ? 0 : 1, '', false], String(has)); }

  // a refusal in a turn the user stopped, or during which they picked another place, every account out: Claude Code's
  // words, no wait. An account's own reason in a turn that didn't go on by itself: the same
  for (const act of [STOP, PICK('c')]) { const { g, t, a } = await start(); g.mark('b', 'seven_day', MONDAY); a.interrupt = () => {}; act(g, t); a.refuse(five, WORDS); await settled(); assert.deepStrictEqual([t.onward.state, t.busy, g.events(t).some((e) => e.kind === 'text' && e.text === WORDS), buttons(t)], ['', false, true, []]); }
  { const { g, t, a } = await start(); g.mark('b', 'seven_day', MONDAY); a.refuse(reason('account', 'account_on_hold'), 'On hold.'); await settled(); assert.deepStrictEqual([t.onward.state, g.events(t).some((e) => e.kind === 'text' && e.text === 'On hold.')], ['', true]); }

  // closed while it waits: nothing starts at 4:01 PM, and nothing is said
  for (const make of [waiting, () => outAll(['one'])]) { const { g, t } = await make(); await settled(); const lines = g.lines(t), n = g.runs(t).length, sent = g.runs(t).flatMap(([, x]) => x).length; CLOSE(g, t); g.at(16, 1); await settled(); assert.deepStrictEqual([g.runs(t).length, g.runs(t).flatMap(([, x]) => x).length, g.lines(t)], [n, sent, lines]); }

  { const { g, t, a } = await waiting(), asked = gate(); await settled(); t.holds = () => asked.shut; g.at(16, 1); await settled(); CLOSE(g, t); asked.open(new Set()); await settled(); assert.deepStrictEqual([g.runs(t).length, a.sent.length], [1, 2], 'closed as the file is asked at its end'); }

  // the labels can't be read: the tab waits on, whatever else happens, and looks once they can be
  { const { g, t, a } = await waiting(), text = fs.readFileSync(g.labelsFile, 'utf8'); await settled(); fs.writeFileSync(g.labelsFile, '{'); g.host.readLabels(); g.at(16, 1); await settled(); assert.deepStrictEqual([t.onward.state, a.sent.length, buttons(t), g.box(t)], ['waiting', 2, [CANCEL], '']); fs.writeFileSync(g.labelsFile, text); g.host.readLabels(); await until(() => a.sent.length === 4); }
  // a tab on its way to another account notices at once that its group is gone, not when the wait it is in ends; but
  // not that the labels can't be read
  for (const act of [(g) => g.host.remove('personal'), (g) => g.host.setLabel('b', '')]) { const { g, t, through } = await moving('ending'); act(g); assert.deepStrictEqual([t.busy, t.onward.state], [false, '']); await through(); assert.deepStrictEqual([g.box(t), g.runs(t).length], ['two', 1]); }
  { const { g, t, through } = await moving('ending'), text = fs.readFileSync(g.labelsFile, 'utf8'); fs.writeFileSync(g.labelsFile, '{'); g.host.readLabels(); assert.strictEqual(t.onward.state, 'moving'); fs.writeFileSync(g.labelsFile, text); g.host.readLabels(); await through(); await agents(g, t, 2); }
  // nor does one whose list can't be read from then on give up: it goes where it has said, whatever moment that is
  { const { g, t, through } = await moving('ending'); fs.writeFileSync(g.labelsFile, '{'); g.host.readLabels(); await through(); await agents(g, t, 2); assert.deepStrictEqual([g.host.follows(t), g.runs(t)[1], g.lines(t), g.box(t), t.onward.state], [null, ['b', [CARRY, 'two']], [LINE], '', '']); }
  // with no account said yet there is none to go on with, as in no group: Claude Code's words, and the queued ones in
  // the box. The same where the one it was on its way to can't start any more
  { const { g, t, a, through } = await moving('asked'); fs.writeFileSync(g.labelsFile, '{'); g.host.readLabels(); await through(); await settled(); assert.deepStrictEqual([g.runs(t).length, a.disposed, g.lines(t).includes(LINE), g.events(t).some((e) => e.kind === 'text' && e.text === WORDS), g.box(t), t.busy, t.onward.state], [1, false, false, true, 'two', false, '']); }
  { const { g, t, through } = await moving('ending'); fs.writeFileSync(g.labelsFile, '{'); g.host.readLabels(); g.signOut('b'); await through(); assert.deepStrictEqual([g.runs(t).length, g.box(t), t.busy, t.onward.state], [1, 'two', false, '']); }
  // read again, with the tab's group gone from it: as with Remove Group
  { const { g, t, through } = await moving('ending'); fs.writeFileSync(g.labelsFile, '{'); g.host.readLabels(); assert.deepStrictEqual([t.busy, t.onward.state], [true, 'moving']); fs.writeFileSync(g.labelsFile, JSON.stringify({ version: 1, labels: {} })); g.host.readLabels(); assert.deepStrictEqual([t.busy, t.onward.state], [false, '']); await through(); assert.deepStrictEqual([g.runs(t).length, g.box(t)], [1, 'two']); }
  // the group's own row changes nothing in a wait; the tab's own account's row ends it, and says no more than it does
  // in an idle tab. A command that switches it to Codex ends it as well
  { const { g, t } = await waiting(); await settled(); const n = g.events(t).length; g.v.fire({ type: 'setProfile', sid: t.id, group: 'personal' }); await settled(); assert.deepStrictEqual([t.onward.state, g.events(t).length], ['waiting', n]); PICK('a')(g, t); await settled(); assert.deepStrictEqual([t.onward.state, t.alone, g.lines(t), g.box(t), done(t), buttons(t)], ['', true, [WAIT], 'two', ['Cancelled.'], []]); }
  { const { g, t } = await waiting(); await settled(); assert.ok(t.switchVendor('codex', {})); await settled(); assert.deepStrictEqual([t.kind, t.onward.state, g.box(t), t.toTab().queued], ['codex', '', 'two', 0]); }

  // the topic is asked for, and the profile noted as used, as the messages go out; a picture and a file go along
  { const g = await open({ labels: BOTH }), t = g.tab(), topics = [], notes = path.join(g.m.home, 'notes.txt'); fs.writeFileSync(notes, 'notes'); g.m.perch.nameTopic = async (s, text) => { topics.push([text, s.profile]); }; g.mark('a', 'five_hour', FOUR); g.mark('b', 'seven_day', MONDAY); g.v.fire({ type: 'drop', sid: t.id, uris: [`file://${notes}`] }); await send(g, t, 'one', { images: [PIC], chips: t.chips.map((c) => c.id) }); await settled(); assert.deepStrictEqual([topics, t.busy, g.events(t).filter((e) => e.kind === 'user' || e.kind === 'note').map((e) => e.kind)], [[], false, ['user', 'note']]);
    g.at(16, 1); await agents(g, t, 1); assert.deepStrictEqual([topics, g.agent(t).images, g.runs(t)[0][1]], [[['one', 'a']], [[SENT]], [`one${filesBlock('claude', [notes])}`]]); }
  // Stop while the wait's end is on its way to another account: as for any move
  { const { g, t, a } = await waiting(), over = gate(); await settled(); knobs.keepDone = over.shut; g.signIn('b'); await until(() => a.disposed); assert.deepStrictEqual([t.busy, t.onward.state, g.lines(t).pop()], [true, 'moving', `${SECOND} has room again, and this tab carries on with it.`]); STOP(g, t); over.open(); await settled(); assert.deepStrictEqual([g.runs(t).length, g.box(t), t.busy, g.events(t).filter((e) => e.kind === 'result').length], [1, 'two', false, 1]); }
  // a message sent before Cancel, whose turn hadn't come (it waits for its files), goes back in the box
  { const { g, t } = await waiting(), listed = gate(); await settled(); t.wantsFileList = () => true; g.m.perch.codeIndex.files = () => listed.shut; await send(g, t, 'late'); g.press(t, CANCEL); await settled(); listed.open(null); await settled(); assert.deepStrictEqual([g.box(t).split(/\s+/), t.onward.state, g.runs(t).length], [['two', 'late'], '', 1]); }

  // Claude Code may never say that it is idle: a minute after the refused turn's result the tab goes by the file
  { const { setTimeout: set } = global, clocks = []; global.setTimeout = (f, ms, ...more) => (ms === 60000 ? (clocks.push(f), set(() => {}, 0)) : set(f, ms, ...more));
    try { const { g, t, a } = await start(), { emit } = a; g.mark('b', 'seven_day', MONDAY); g.store.holds = [a.ids[0]]; await g.say(t, 'two'); a.emit = (ev) => { if (ev.kind !== 'busy') emit(ev); }; a.refuse(five, WORDS); await until(() => t.onward.state === 'waiting'); await settled(); g.at(16, 1); await settled(); assert.deepStrictEqual([t.onward.state, a.sent.length], ['waiting', 2]); a.emit = emit; for (const f of clocks) f(); await until(() => a.sent.length === 4); assert.strictEqual(t.onward.state, ''); } finally { global.setTimeout = set; } }

  // … and a turn there that falls silent holds no wait for ever. `pass` lets the clock's minute go by, if it runs
  { const { setTimeout: set, clearTimeout: clear } = global, clocks = new Set(), pass = async () => { for (const c of [...clocks]) { clocks.delete(c); c.f(); } await settled(); };
    global.setTimeout = (f, ms, ...more) => { if (ms !== 60000) return set(f, ms, ...more); const c = { f, unref() {} }; clocks.add(c); return c; }; global.clearTimeout = (x) => { if (!clocks.delete(x)) clear(x); };
    // each of these blocks counts the clocks of its own window alone: the earlier ones are disposed of first
    const own = async (make = waiting) => { closeAll(); const s = await make(); await settled(); clocks.clear(); s.shown = said(s.g, s.t).length; s.a.begin('a command ended'); await settled(); return s; }, refusal = (a) => a.emit({ kind: 'refusal', refusal: five, words: WORDS, sub: false });
    const idles = (a) => { a.held = null; a.running = false; a.emit({ kind: 'busy', busy: false }); };
    /** A wait that a message began, in a tab whose process is there. */
    const message = async () => { closeAll(); const { g, t, a } = await start(); a.finish(); g.mark('a', 'five_hour', FOUR); g.mark('b', 'seven_day', MONDAY); await g.say(t, 'two'); return { g, t, a }; };
    try {
      // refused, and then neither a result nor idle: it is over, and nothing of it shows
      { const { g, t, a, shown } = await own(); refusal(a); g.at(16, 1); await settled(); assert.deepStrictEqual([t.onward.state, a.sent.length], ['waiting', 2]); await pass(); assert.deepStrictEqual([t.onward.state, sentBehind(a), said(g, t).slice(shown).filter(([, x]) => x === WORDS)], ['', [AFTER(true), 'two'], []]); }
      // … nor is its result shown, should it come after all; and a turn in the background that goes on speaking is no
      // word of it
      { const { g, t, a, shown } = await own(); refusal(a); a.emit({ kind: 'tool_use', id: 'x', name: 'Bash', input: {}, sub: 'agent-1' }); assert.strictEqual(clocks.size, 1); const [clock] = clocks; a.emit({ kind: 'delta', text: 'more', sub: 'agent-1' }); assert.ok(clocks.has(clock)); await pass(); assert.strictEqual(t.onward.state, 'waiting'); a.emit({ kind: 'result', ok: false, duration_ms: 1, error: WORDS }); idles(a); await settled(); assert.deepStrictEqual([said(g, t).slice(shown), t.busy, t.onward.state], [[], false, 'waiting']); }
      // begun, and silent: it is shown, whether or not an account has room, and Stop works
      for (const room of [true, false]) { const { g, t, a, shown } = await own(); a.emit({ kind: 'thinking', text: 'Hm.' }); if (room) g.signIn('b'); await settled(); assert.strictEqual(t.busy, false); await pass(); assert.deepStrictEqual([t.busy, t.onward.state, g.events(t).some((e) => e.kind === 'thinking'), clocks.size, a.disposed], [true, 'waiting', true, 0, false]);
        if (!room) { STOP(g, t); await settled(); assert.deepStrictEqual([a.interrupted, t.onward.state, g.box(t)], [1, '', 'two']); continue; } a.finish(); await until(() => t.onward.state === ''); await until(() => t.busy); assert.strictEqual([a, ...(g.agent(t) === a ? [] : [g.agent(t)])].flatMap((x) => x.sent.map(String)).filter((x) => x === 'two').length, 2); assert.ok(said(g, t).slice(shown).some(([k, x]) => k === 'busy' && x === false)); }
      // a word of it starts the clock anew, so one that speaks in time isn't shown by it
      { const { t, a } = await own(), [first] = clocks; a.emit({ kind: 'thinking', text: 'Hm.' }); assert.deepStrictEqual([clocks.size, clocks.has(first)], [1, false]); a.emit({ kind: 'delta', text: 'ans' }); assert.deepStrictEqual([t.busy, clocks.size], [true, 0]); await pass(); assert.deepStrictEqual([t.busy, t.onward.state], [true, 'waiting']); a.finish(); }
      // … also behind what an agent in the background said, which goes with it
      { const { g, t, a } = await own(message); a.emit({ kind: 'delta', text: 'ans' }); a.emit({ kind: 'result', ok: true, duration_ms: 1 }); a.emit({ kind: 'tool_use', id: 'x', name: 'Bash', input: {}, sub: 'agent-1' }); idles(a); a.emit({ kind: 'busy', busy: true }); await settled(); assert.deepStrictEqual([t.busy, clocks.size], [false, 1]); await pass(); assert.deepStrictEqual([t.busy, t.onward.state, g.events(t).some((e) => e.kind === 'tool_use')], [true, 'waiting', true]); a.finish(); }
      { const { g, t, a } = await own(message); a.emit({ kind: 'delta', text: 'ans' }); a.emit({ kind: 'result', ok: true, duration_ms: 1 }); a.emit({ kind: 'tool_use', id: 'x', name: 'Bash', input: {}, sub: 'agent-1' }); a.emit({ kind: 'busy', busy: true }); await pass(); assert.deepStrictEqual([t.busy, t.onward.state, g.events(t).some((e) => e.kind === 'tool_use')], [true, 'waiting', true]); a.finish(); }
      // shown by the clock and then refused: its marks are made and the wait goes on, with nothing to carry on as it
      // had answered nothing; one that had is the one to carry on. Neither leaves the tab at work, though its end never
      // comes
      for (const answered of [false, true]) { const { g, t, a } = await own(message); await pass(); assert.strictEqual(t.busy, true); if (answered) a.emit({ kind: 'delta', text: 'ans' }); g.at(15, 56); refusal(a); assert.deepStrictEqual([t.busy, t.onward.state, clocks.size], [true, 'waiting', 1]); await pass(); assert.deepStrictEqual([t.busy, t.onward.state, g.box(t)], [false, 'waiting', '']);
        g.at(16, 2); await until(() => a.sent.length > 1); assert.deepStrictEqual(a.sent.slice(1).map(String), [...(answered ? [W.carryOnText({ stoppedAt: at(24, 15, 56), now: at(24, 16, 2), waited: true, same: true })] : []), 'two']); }
      // between two turns: one that is answered, and no word of idle. The tab is idle then for the page too. A queued
      // message's turn that begins there without a word of its own is one that has begun; an agent in the background,
      // or word of a limit, is none
      { const { g, t, a } = await own(message); a.emit({ kind: 'delta', text: 'ans' }); a.emit({ kind: 'result', ok: true, duration_ms: 1 }); assert.deepStrictEqual([t.busy, clocks.size], [true, 1]); await pass(); assert.deepStrictEqual([g.busy(t).slice(0, 4), t.onward.state], [[true, false, true, false], 'waiting']); }
      { const { t, a } = await own(); a.emit({ kind: 'result', ok: false, duration_ms: 1 }); const [clock] = clocks; a.emit({ kind: 'dequeued', qid: 'x' }); assert.deepStrictEqual([clocks.size, clocks.has(clock)], [1, false]); await pass(); assert.deepStrictEqual([t.busy, t.onward.state], [true, 'waiting']); a.finish(); }
      { const { t, a } = await own(message); a.emit({ kind: 'delta', text: 'ans' }); a.emit({ kind: 'result', ok: false, duration_ms: 1 }); a.emit({ kind: 'delta', text: 'x', sub: 'agent-1' }); a.emit(REJECTED); await pass(); assert.deepStrictEqual([t.busy, t.onward.state], [false, 'waiting']); }
      // what an agent in the background says while the process is idle begins no turn: it is shown at once, but for its
      // refusal, and the tab carries on once there is room. A card of its is one to answer, in a tab at work
      for (const ev of [{ kind: 'tool_use', id: 'x', name: 'Bash', input: {}, sub: 'agent-1' }, { kind: 'refusal', refusal: five, words: WORDS, sub: 'agent-1' }]) { const { g, t, a } = await message(); await settled(); clocks.clear(); a.emit(ev); await settled(); assert.deepStrictEqual([clocks.size, t.busy, t.onward.state, g.events(t).filter((e) => e.kind === 'tool_use').length], [0, false, 'waiting', ev.kind === 'tool_use' ? 1 : 0], ev.kind);
        g.at(16, 1); await until(() => a.sent.length > 1); assert.deepStrictEqual([a.sent.slice(1).map(String), t.onward.state], [['two'], ''], ev.kind); }
      { const { g, t, a } = await message(); await settled(); a.emit({ kind: 'permission', id: 'p', tool: 'Bash', input: {}, sub: 'agent-1' }); await settled(); assert.deepStrictEqual([t.busy, t.onward.state, g.events(t).some((e) => e.kind === 'permission')], [true, 'waiting', true]); idles(a); g.at(16, 1); await until(() => a.sent.length > 1); assert.deepStrictEqual(a.sent.slice(1).map(String), ['two']); }
      // nor does what comes without that mark between two turns: the process counts as idle, and what it said is shown
      for (const ev of [{ kind: 'stderr', text: 'a warning' }, { kind: 'thinking', text: 'Hm.' }, { kind: 'tool_result', id: 'x', text: 'done' }, { kind: 'tool_use', id: 'x', name: 'Bash', input: {}, sub: 'agent-1' }, { ...REJECTED, status: 'allowed_warning' }]) { const { g, t, a } = await own(message), n = () => g.events(t).filter((e) => (ev.status ? e.kind === 'status' && e.text === 'rate limit: allowed_warning' : e.kind === ev.kind)).length; a.emit({ kind: 'delta', text: 'ans' }); a.emit({ kind: 'result', ok: true, duration_ms: 1 }); a.emit(ev); a.emit(REJECTED); await pass(); assert.deepStrictEqual([t.busy, t.onward.state, n(), g.events(t).some((e) => e.text === 'rate limit: rejected')], [false, 'waiting', 1, false], ev.kind); }
      // that a turn has a message isn't shown once that turn ended with no word of its own: the file says it
      { const { g, t, a } = await own(message); a.emit({ kind: 'delta', text: 'ans' }); a.emit({ kind: 'result', ok: true, duration_ms: 1 }); a.emit({ kind: 'dequeued', qid: 'x' }); idles(a); await settled(); assert.deepStrictEqual([t.busy, g.events(t).some((e) => e.kind === 'dequeued' && e.qid === 'x')], [false, false]); }
      // an agent at work in the background, whose results and thoughts come with no mark, keeps no clock from its end,
      // though the process says all the while that it works: neither between two turns, nor behind a refusal
      for (const refused of [false, true]) { const { g, t, a } = await own(message), n = () => g.events(t).filter((e) => e.kind === 'tool_result' || e.kind === 'thinking').length; if (refused) refusal(a); else { a.emit({ kind: 'delta', text: 'ans' }); a.emit({ kind: 'result', ok: true, duration_ms: 1 }); } const [clock] = clocks;
        for (const id of ['x', 'y', 'z']) { a.emit({ kind: 'thinking', text: 'Hm.' }); a.emit({ kind: 'tool_result', id, text: 'done' }); } g.at(16, 1); await settled(); assert.deepStrictEqual([clocks.size, clocks.has(clock), t.onward.state, a.sent.length], [1, true, 'waiting', 1]); await pass(); await until(() => a.sent.length > 1); assert.deepStrictEqual([a.sent.slice(1).map(String), t.onward.state, n()], [['two'], '', refused ? 0 : 6]); }
      // that it works, said again in one turn, begins no other: a refused one stays that, and a shown one is shown
      { const { t, a } = await own(message); refusal(a); a.emit({ kind: 'busy', busy: true }); a.emit({ kind: 'text', text: WORDS }); assert.strictEqual(t.busy, false); a.finish(); }
      { const { g, t, a } = await own(message); a.emit({ kind: 'delta', text: 'ans' }); a.emit({ kind: 'result', ok: true, duration_ms: 1 }); a.emit({ kind: 'delta', text: 'more' }); a.emit({ kind: 'busy', busy: true }); a.emit({ kind: 'thinking', text: 'Hm.' }); assert.deepStrictEqual([t.busy, g.events(t).some((e) => e.kind === 'thinking')], [true, true]); a.finish(); }
      // an org's refusal of the conversation starts it anew too, also in a turn that is shown
      { const { t, a } = await own(message); a.emit({ kind: 'delta', text: 'ans' }); assert.strictEqual(clocks.size, 0); a.emit({ kind: 'error', text: 'This session belongs to another account.' }); assert.strictEqual(clocks.size, 1); await pass(); assert.deepStrictEqual([t.busy, t.onward.state], [false, 'waiting']); }
      // Cancel, and the tab closed, stop the clock
      for (const act of [STOP, CLOSE]) for (const refused of [false, true]) { const { g, t, a } = await own(); if (refused) refusal(a); assert.strictEqual(clocks.size, 1); act(g, t); assert.strictEqual(clocks.size, 0); a.finish(); }
    } finally { Object.assign(global, { setTimeout: set, clearTimeout: clear }); } }

  // a switch to Codex while a turn is held back: the wait ends, the turn is shown, and it is said that the tab works
  { const { g, t, a } = await waiting(); await settled(); a.begin('a command ended'); await settled(); const { infos } = g.m.ui, n = infos.length; g.v.fire({ type: 'switchVendor', sid: t.id, kind: 'codex', profile: 'p-chatgpt' }); await settled(); assert.deepStrictEqual([infos.slice(n), t.kind, t.busy, t.onward.state, g.box(t)], [[`Perch: "${t.title}" is working. Switch once its turn has ended.`], 'claude', true, '', 'two']); }
  // … also where a message sent while the conversation is read began another wait
  { const { g, t, a } = await waiting(), read = gate(), { infos } = g.m.ui; await settled(); const { prepareHandoff } = t; t.prepareHandoff = async function (...o) { await read.shut; return prepareHandoff.apply(this, o); }; g.v.fire({ type: 'switchVendor', sid: t.id, kind: 'codex', profile: 'p-chatgpt' }); await settled(); assert.strictEqual(t.onward.state, ''); await g.say(t, 'three'); await until(() => t.onward.state === 'waiting'); a.begin('a command ended'); await settled(); const n = infos.length; read.open(); await until(() => infos.length > n); assert.deepStrictEqual([infos.slice(n), t.kind, t.busy, t.onward.state], [[`Perch: "${t.title}" is working. Switch once its turn has ended.`], 'claude', true, '']); }

  // whether the process that stayed can go on can't be told: another takes its place. Nor does an error as the wait's
  // end is made ready lose anything: the tab waits on, and looks again
  { const { g, t, a } = await waiting(); await settled(); t.pinChanged = () => { throw new Error('no settings'); }; g.at(16, 1); await settled(); delete t.pinChanged; await agents(g, t, 2); assert.deepStrictEqual([a.disposed, g.runs(t)[1], t.onward.state], [true, ['a', [AFTER(true), 'two']], '']); }
  { const { g, t, a } = await waiting(); await settled(); t.headersChanged = () => { throw new Error('no launch'); }; g.at(16, 1); await settled(); delete t.headersChanged; await agents(g, t, 2); assert.deepStrictEqual([a.disposed, g.runs(t)[1], t.onward.state], [true, ['a', [AFTER(true), 'two']], '']); }
  // whatever the next message would go to a new process for has the wait's end start one: the machine's own request
  // headers aren't this account's any more, say. With nothing changed the process stays
  for (const changed of [true, false]) { const { g, t, a } = await waiting(); await settled(); const { meter } = g.m.perch.meter, file = meter.settingsPath = path.join(g.m.home, '.claude', 'settings.json'); fs.writeFileSync(file, JSON.stringify({ env: changed ? { ANTHROPIC_BASE_URL: 'https://gw.acme.example', ANTHROPIC_CUSTOM_HEADERS: 'x-team: made-up' } : { OTHER: '1' } })); assert.strictEqual(t.pinChanged(), false); g.at(16, 1);
    if (!changed) { await until(() => a.sent.length === 4); assert.deepStrictEqual([a.disposed, g.runs(t).length], [false, 1]); continue; } await until(() => t.onward.state === ''); assert.deepStrictEqual([a.disposed, g.runs(t).length], [true, 2]); assert.deepStrictEqual([g.runs(t)[1], g.agent(t).o.env.ANTHROPIC_CUSTOM_HEADERS], [['a', [AFTER(true), 'two']], '']); }
  // what a message sent by hand says of it is as before: nothing of a login refused, and of the gateway's pin alone
  // that it changed, not that work in the background ended
  for (const [make, line] of [[(t) => { t.relogin = true; }, []], [(t) => { t.pinChanged = () => true; }, ["Claude Code's gateway settings changed, so this tab restarts on its own backend; the conversation continues, the prompt cache starts over."]]]) { const { g, t, a } = await start(); works(a); a.finish(); await settled(); make(t); const n = g.lines(t).length; await g.say(t, 'two'); await agents(g, t, 2); assert.deepStrictEqual([a.disposed, g.lines(t).slice(n)], [true, line]); }
  { const { g, t, a } = await waiting(); await settled(); await g.say(t, 'three'); const { follows } = g.host; let n = 0; g.host.follows = function (x) { if (t.onward.wait && new Error().stack.includes('new HandOver')) { n++; throw new Error('no'); } return follows.call(this, x); };
    g.at(16, 1); await settled(); assert.deepStrictEqual([n > 0, t.onward.state, t.toTab().queued, buttons(t)], [true, 'waiting', 2, [CANCEL]]); delete g.host.follows; g.host.tick(); await until(() => a.sent.length === 5); assert.deepStrictEqual(a.sent.slice(2).map(String), [AFTER(true), 'two', 'three']); }

  // what an earlier run left is the wait's from its beginning: sent at its end and answered, it is asked for no more,
  // and doesn't come back in the box where the file can't be read by then
  { const { g, t, a, takesUp } = await dropped(false); takesUp(); await until(() => !t.onward.state); assert.strictEqual(t.onward.left.messages.length, 2); g.mark('b', 'five_hour', EIGHT); fs.writeFileSync(path.join(require('../src/gateway').expandHome(g.m.perch.signInFolder(g.m.perch.profileOf('b')), g.m.home), '.credentials.json'), JSON.stringify({ claudeAiOauth: { accessToken: 'made-up' } })); g.m.perch.profileWarns.clear();
    g.store.holds.push(a.ids[1]); a.refuse(five, WORDS); await until(() => t.onward.state === 'waiting'); await settled(); assert.strictEqual(t.toTab().queued, 1, 'the one that no turn had'); t.setModel('haiku'); g.at(16, 1); await until(() => a.sent.length === 5); assert.deepStrictEqual(a.sent.slice(3).map(String), [AFTER(true), 'three']);
    g.store.failHolds = 'no file'; a.finish(); a.finish(); await settled(); assert.deepStrictEqual([t.busy, g.box(t), t.onward.left], [false, '', null]); }

  // × where the wait began with no process left, as the account moved to couldn't start: it takes the message back at
  // once
  { const { g, t, through } = await moving('ending'); g.signOut('b'); await through(); assert.deepStrictEqual([t.onward.state, t.agent, t.toTab().queued], ['waiting', null, 1]); CROSS(g, t, 'two'); await settled(); assert.deepStrictEqual([told(g, t, 'two'), g.bubbles(t), t.toTab().queued], [['taken back'], ['go'], 0]); g.at(16, 1); await agents(g, t, 2); assert.deepStrictEqual(g.runs(t)[1], ['a', [AFTER(true)]]); }

  // while the file is asked at the wait's end: what is typed goes behind, a × still counts, and Cancel ends it
  for (const act of ['typed', '×', 'Cancel']) { const { g, t, a } = await waiting(), asked = gate(), { holds } = t; await g.say(t, 'three'); await settled(); t.holds = () => asked.shut; g.at(16, 1); await settled(); assert.strictEqual(t.onward.state, 'waiting');
    if (act === 'typed') await g.say(t, 'four'); else if (act === '×') CROSS(g, t, 'two'); else g.press(t, CANCEL); await settled(); t.holds = holds; asked.open(new Set([a.ids[0]])); await settled();
    if (act === 'Cancel') { assert.deepStrictEqual([a.sent.length, g.box(t), t.onward.state], [2, 'two\n\nthree', '']); continue; }
    const goes = act === 'typed' ? ['two', 'three', 'four'] : ['three']; await until(() => a.sent.length === 3 + goes.length); assert.deepStrictEqual([sentBehind(a), g.box(t)], [[AFTER(true), ...goes], ''], act); }

  // an account that couldn't start, as it was signed out, is signed in in another window: that it is ready says so,
  // where no login is in a file and no mark was made, as on macOS
  { const { g, t, through } = await moving('ending'); g.signOut('b'); await through(); assert.strictEqual(t.onward.state, 'waiting'); const [mark] = t.onward.own.get('b'); assert.deepStrictEqual([mark.seen.ready, mark.seen.mark], [false, null]); const { statSync } = fs; fs.statSync = function (p, ...more) { if (String(p).endsWith('.credentials.json')) throw new Error('in the Keychain'); return statSync.call(this, p, ...more); };
    try { const two = await open({ beside: g }); two.signIn('b'); g.m.perch.profileWarns.clear(); assert.strictEqual(g.host.signInNow('b').ready, true); assert.strictEqual(g.host.signInNow('b').written, 0); g.host.tick(); await agents(g, t, 2); assert.strictEqual(g.runs(t)[1][0], 'b'); } finally { fs.statSync = statSync; } }

  // a mode picked in a wait is told to the process, which stays, and the wait goes on; a new one starts in it
  for (const other of [false, true]) { const { g, t, a } = await waiting(); await settled(); g.v.fire({ type: 'setMode', sid: t.id, value: 'plan' }); await settled(); assert.deepStrictEqual([a.modes, a.disposed, t.onward.state, buttons(t)], [['plan'], false, 'waiting', [CANCEL]]); if (other) { g.signIn('b'); await agents(g, t, 2); assert.strictEqual(g.agent(t).o.permissionMode, 'plan'); } else { g.at(16, 1); await until(() => a.sent.length === 4); assert.strictEqual(a.disposed, false); } }
  // … but for Bypass, which that process can't be put in (note 211): the wait's end starts another, on the same account too
  const BYPASS = 'bypassPermissions', pickBypass = async (g, t) => { g.v.fire({ type: 'setMode', sid: t.id, value: BYPASS }); await settled(); }, box = (t) => { const { mode, modeNext } = t.toTab(); return [mode, modeNext]; };
  for (const other of [false, true]) { const { g, t, a } = await waiting(); await settled(); await pickBypass(g, t); assert.deepStrictEqual([a.modes, a.disposed, t.onward.state, box(t)], [[BYPASS], false, 'waiting', [BYPASS, undefined]]);
    if (other) g.signIn('b'); else g.at(16, 1); await agents(g, t, 2); assert.deepStrictEqual([a.sent.length, a.disposed, g.runs(t)[1][0], g.runs(t)[1][1][1], g.agent(t).o.permissionMode, g.agent(t).o.resume, box(t)], [2, true, other ? 'b' : 'a', 'two', BYPASS, t.agentSessionId, [BYPASS, undefined]]);
    assert.deepStrictEqual(g.lines(t), [WAIT, other ? `${SECOND} has room again, and this tab carries on with it.` : `${FIRST} has room again, and this tab carries on.`]); }
  // … nor where that would end work in the background though nobody has sent anything: the process there goes on, and
  // Bypass waits on, as the chat says. With a message typed in the wait, or another reason for a new process, it ends;
  // and with another account, which that process can't go on with
  for (const [typed, key, other] of [[false, false], [true, false], [false, true], [false, false, true]]) { const { g, t, a } = await waiting(), BEHIND = 'Bypass starts with your next message, and ends the work running in the background.', BACK = `${FIRST} has room again, and this tab carries on.`;
    await settled(); works(a); await pickBypass(g, t); assert.deepStrictEqual([box(t), g.lines(t)], [['default', BYPASS], [WAIT, BEHIND]]); if (typed) await g.say(t, 'three'); if (key) t.keyChanged = () => true;
    if (other) { g.signIn('b'); await agents(g, t, 2); await settled(); assert.deepStrictEqual([a.sent.length, a.disposed, g.runs(t)[1][0], g.runs(t)[1][1][1], g.agent(t).o.permissionMode, box(t), g.lines(t).slice(-1)], [2, true, 'b', 'two', BYPASS, [BYPASS, undefined], [`${SECOND} has room again, and this tab carries on with it.`]]); continue; }
    g.at(16, 1);
    if (!typed && !key) { await until(() => a.sent.length === 4); await settled(); assert.deepStrictEqual([sentBehind(a), a.disposed, g.runs(t).length, box(t), g.lines(t)], [[AFTER(true), 'two'], false, 1, ['default', BYPASS], [WAIT, BEHIND, BACK]]); continue; }
    await agents(g, t, 2); await settled(); assert.deepStrictEqual([a.sent.length, a.disposed, g.runs(t)[1], g.agent(t).o.permissionMode, box(t), g.lines(t)], [2, true, ['a', [W.carryOnText({ stoppedAt: at(24, 15, 54), now: at(24, 16, 1), waited: true, same: true, background: true }), 'two', ...(typed ? ['three'] : [])]], BYPASS, [BYPASS, undefined], [WAIT, BEHIND, BACK]], `${typed} ${key}`); }
  // … and a turn that goes on with another account goes on in it, picked since it began. The chat has said that it waits,
  // and says it no more as it moves
  { const { g, t, a } = await start(); await pickBypass(g, t); assert.deepStrictEqual(box(t), ['default', BYPASS]); g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await agents(g, t, 2); assert.deepStrictEqual([g.agent(t).o.permissionMode, t.busy, box(t)], [BYPASS, true, [BYPASS, undefined]]);
    assert.deepStrictEqual(g.lines(t), ['Bypass starts with your next message after the current work. For Bypass now, press Stop with nothing queued, then send a message.', LINE]); }

  // each step is in the output, with ids only
  { const { g, t, a } = await start(), { traces } = g.m.ui; g.mark('b', 'seven_day', MONDAY); await g.say(t, 'two'); g.store.holds = [a.ids[0]]; const n = traces.length; a.refuse(five, WORDS); await until(() => t.onward.state === 'waiting'); await settled(); g.at(16, 1); await until(() => a.sent.length === 4);
    assert.deepStrictEqual(traces.slice(n).flatMap((l) => l.split(`tab ${t.id.slice(0, 8)}: `).slice(1)), ['a refused the turn (limit): it is to go on with another account', '1 of 1 queued messages were given back', 'no account can go on with the turn: it waits (wait, a is back first)',
      "the conversation has 1 of the 2 messages that the waiting tab's process was given", "the conversation has 0 of the 1 messages that the waiting tab's process was given", 'the wait is over: it goes on with a (room)', 'it goes on with a: told to carry on, 1 messages again, 0 typed meanwhile']); }

  // ---- a wait over a reload of the window
  // a reload keeps it. The time come while the window was closed: Continue, and a message sent then goes after those
  // queued
  { const { g, t } = await waiting(); const r = await g.reload(), u = r.same(t); assert.deepStrictEqual([u.onward.state, r.lines(u).pop(), u.toTab().queued], ['waiting', WAIT, 1]);
    const late = await r.reload({ at: [18, 0] }), x = late.same(t); assert.deepStrictEqual([x.onward.state, late.lines(x).pop(), late.runs(x)], ['offered', `${FIRST} has room again.`, []]);
    const said = await late.reload(), y = said.same(t); await said.say(y, 'go on'); assert.deepStrictEqual(said.runs(y), [['a', ['two', 'go on']]]);
    late.press(x, 'groupContinue'); await until(() => late.runs(x).length); assert.strictEqual(late.runs(x)[0][1].length, 2); }

  const CONTINUE = 'groupContinue', UNREAD = "The messages queued in this tab couldn't be read back.", OFFER = `${FIRST} has room again.`;
  const Store = require('../src/waitStore'), waitsOf = (g) => g.m.perch.waitsDir, fileOf = (g, t) => path.join(waitsOf(g), `${t.id}.json`), exists = (g, t) => fs.existsSync(fileOf(g, t));
  /** Whether the tab's file has something of a wait still, or for the tab's box, not only that it is over. */
  const filed = (g, t) => { const kept = Store.load(waitsOf(g), t.id); return kept ? !kept.over || !!kept.telling || kept.messages.length > 0 || !!kept.box : exists(g, t); };
  /** What it has: for the tab's box, and the messages that are to go somewhere yet, by their words; null for none. */
  const onDisk = (g, t) => { const kept = Store.load(waitsOf(g), t.id); return kept && [kept.box, kept.messages.map((m) => m.composed.text)]; };
  /** The window goes, its processes with it. The conversation has a record to read back, if the tab has one. */
  const goes = (g, t) => { const id = t.agentSessionId, { transcripts } = g.store; if (id && !transcripts[id]) transcripts[id] = { events: [{ kind: 'text', text: 'a word' }], earlier: 0 }; g.m.perch.dispose(); };
  /** … and is opened again (`o`: as for g.reload): that window, and its tab for `t`. */
  const again = async (g, t, o) => { goes(g, t); const r = await g.reload(o); await settled(); return { r, u: r.same(t) }; };
  /** The queued bubbles of a tab that have a ×, as the page has them. */
  const crosses = (g, t) => { const all = g.events(t), over = new Set(all.filter((e) => e.kind === 'dequeued' || e.kind === 'unqueued').map((e) => e.qid)); return all.filter((e) => e.kind === 'user' && e.queued && e.qid && !over.has(e.qid)).map((e) => e.text); };
  const carried = (at0, o) => W.carryOnText({ stoppedAt: at(24, 15, 54), now: at0, waited: true, same: true, ...o });

  // the bubbles are there again behind what the conversation has, then the line, with a Cancel that works; nothing is
  // sent as the window opens. An account has room only later: the tab carries on by itself then, each message once
  { const { g, t } = await waiting(); await g.say(t, 'three'); await settled(); g.store.transcripts = { [t.agentSessionId]: { events: [{ kind: 'user', text: 'go' }, { kind: 'text', text: 'a word' }], earlier: 0 } };
    const { r, u } = await again(g, t); assert.deepStrictEqual([r.events(u).filter((e) => ['user', 'text', 'note'].includes(e.kind)).map((e) => e.text), crosses(r, u), r.actions(u), u.busy, r.runs(u), u.onward.view()], [['go', 'a word', 'two', 'three', WAIT], ['two', 'three'], [[{ id: CANCEL, label: 'Cancel' }]], false, [], { text: 'waits until 4:00 PM', offered: false }]);
    await r.say(u, 'four'); r.at(16, 1); await agents(r, u, 1); assert.deepStrictEqual([r.runs(u), r.agent(u).o.resume, r.lines(u).pop(), crosses(r, u), filed(r, u)], [[['a', [carried(at(24, 16, 1)), 'two', 'three', 'four']]], t.agentSessionId, `${FIRST} has room again, and this tab carries on.`, ['two', 'three', 'four'], false]); }
  // one that Claude Code had taken up just before the window went, which the tab didn't know yet, isn't sent again, nor
  // shown twice; also where that is known only as the wait ends
  for (const late of [false, true]) { const { g, t, a } = await waiting(); await g.say(t, 'three'); await settled(); if (!late) g.store.holds.push(a.ids[1]); const { r, u } = await again(g, t); assert.deepStrictEqual(crosses(r, u), late ? ['two', 'three'] : ['three']);
    r.store.holds = [a.ids[0], a.ids[1]]; r.at(16, 1); await agents(r, u, 1); await settled(); assert.deepStrictEqual(r.runs(u)[0][1], [carried(at(24, 16, 1)), 'three'], String(late)); }
  // the window goes before the file was asked: the message that the turn began with is among them. Where the
  // conversation lacks it, it has a bubble again and begins the turn anew; else the turn is carried on
  for (const has of [true, false]) { const { g, t, a } = await start(); g.mark('b', 'seven_day', MONDAY); await g.say(t, 'two'); t.holds = () => new Promise(() => {}); g.store.holds = has ? [a.ids[0]] : []; a.refuse(five, WORDS); await until(() => t.onward.state === 'waiting');
    const { r, u } = await again(g, t); assert.deepStrictEqual([crosses(r, u), u.toTab().queued], has ? [['two'], 1] : [['go', 'two'], 2]); r.at(16, 1); await agents(r, u, 1); assert.deepStrictEqual(r.runs(u)[0][1], has ? [carried(at(24, 16, 1)), 'two'] : ['go', 'two'], String(has)); }
  // a × just before the window went counts, though the file hadn't been asked for the message yet
  { const { g, t, a } = await start(); g.mark('b', 'seven_day', MONDAY); await g.say(t, 'two'); await g.say(t, 'three'); t.holds = () => new Promise(() => {}); g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await until(() => t.onward.state === 'waiting'); CROSS(g, t, 'two'); const { r, u } = await again(g, t); assert.deepStrictEqual([crosses(r, u), r.box(u)], [['three'], '']); }
  // pictures and files go along, and what went once with a message goes with it again
  { const g = await open({ labels: BOTH }), t = g.tab(), notes = path.join(g.m.home, 'notes.txt'); fs.writeFileSync(notes, 'notes'); g.mark('a', 'five_hour', FOUR); g.mark('b', 'seven_day', MONDAY); g.v.fire({ type: 'drop', sid: t.id, uris: [`file://${notes}`] });
    await send(g, t, 'look', { images: [PIC], chips: t.chips.map((c) => c.id) }); const { r, u } = await again(g, t); assert.deepStrictEqual([crosses(r, u), r.events(u).find((e) => e.kind === 'user').thumbs], [['look'], [THUMB]]); r.at(16, 1); await agents(r, u, 1);
    assert.deepStrictEqual([r.runs(u), r.agent(u).images, u.onward.state], [[['a', [`look${filesBlock('claude', [notes])}`]]], [[SENT]], '']); }
  for (const held of [true, false]) { const g = await open({ labels: BOTH }), t = g.tab(); t.handoff = { text: 'EARLIER', fits: true, messages: 1 }; t.records.push(RECORD('10:00')); await g.say(t, 'go'); await g.say(t, 'two'); const a = g.agent(t); g.mark('b', 'seven_day', MONDAY); t.holds = () => new Promise(() => {}); g.store.holds = held ? [a.ids[0]] : []; a.refuse(five, WORDS); await until(() => t.onward.state === 'waiting');
    const { r, u } = await again(g, t); r.at(16, 1); await agents(r, u, 1); assert.deepStrictEqual(r.runs(u)[0][1], held ? [carried(at(24, 16, 1)), 'two'] : [`EARLIER\n\n${RECORD('10:00')}\n\ngo`, 'two'], String(held)); }

  // nor does it go once more where the conversation has that message after all, though a × came for it
  { const { g, t, a } = await start(); g.mark('b', 'seven_day', MONDAY); t.records.push(RECORD('10:00')); await g.say(t, 'two'); assert.strictEqual(a.sent[1], `${RECORD('10:00')}\n\ntwo`); t.holds = () => new Promise(() => {}); g.store.holds = [...a.ids]; a.refuse(five, WORDS); await until(() => t.onward.state === 'waiting'); CROSS(g, t, 'two');
    const { r, u } = await again(g, t); await r.say(u, 'three'); r.at(16, 1); await agents(r, u, 1); assert.deepStrictEqual(r.runs(u)[0][1], [carried(at(24, 16, 1)), 'three']); }

  // with something in the background as the window goes: Claude is told that it ended, or, after Cancel, the user,
  // once. Work that ended by itself was no move's: the user isn't told, as without a reload
  for (const cancelled of [false, true]) { const { g, t, a } = await waiting(); await settled(); works(a); const { r, u } = await again(g, t); if (cancelled) { r.press(u, CANCEL); await settled(); assert.deepStrictEqual([times(r, u), r.box(u), filed(r, u)], [1, 'two', false]); continue; }
    r.at(16, 1); await agents(r, u, 1); assert.deepStrictEqual([r.runs(u)[0][1], times(r, u)], [[carried(at(24, 16, 1), { background: true }), 'two'], 0]); }
  { const { g, t, a } = await waiting(); await settled(); works(a); ends(a, DEAD); await settled(); const { r, u } = await again(g, t); r.press(u, CANCEL); await settled(); assert.deepStrictEqual([times(r, u), r.box(u)], [0, 'two']); }
  { const { g, t, a } = await waiting(); await settled(); works(a); t.restart(); await settled(); const { r, u } = await again(g, t); r.at(16, 1); await agents(r, u, 1); assert.strictEqual(r.runs(u)[0][1][0], carried(at(24, 16, 1), { background: true })); }
  // that Claude was told may not be known yet as the window goes: the file says it, after a reload too
  for (const has of [true, false]) { const { g, t, a } = await start(THREE); await g.say(t, 'two'); works(a); g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await agents(g, t, 2); const b = g.agent(t); g.mark('c', 'five_hour', EIGHT); t.holds = () => new Promise(() => {}); if (has) g.store.holds.push(b.ids[0]); b.refuse(five, WORDS); await until(() => t.onward.state === 'waiting');
    const { r, u } = await again(g, t); STOP(r, u); await settled(); assert.strictEqual(times(r, u), has ? 0 : 1, String(has)); }

  // the time came while the window was closed: it is offered, over another reload too, whatever else changes; Continue
  // is what a wait's end is, and its line loses its button
  { const { g, t } = await waiting(), one = await again(g, t, { at: [18, 0] }), { r, u } = await again(one.r, t); r.at(18, 30); r.signIn('b'); await settled();
    assert.deepStrictEqual([u.onward.state, r.lines(u), r.actions(u), u.onward.view(), u.busy, crosses(r, u), r.runs(u)], ['offered', [OFFER], [[{ id: CONTINUE, label: 'Continue' }]], { text: 'waits for you', offered: true }, false, ['two'], []]);
    r.press(u, CONTINUE); await agents(r, u, 1); assert.deepStrictEqual([r.runs(u), buttons(u), filed(r, u), u.toState().wait], [[['a', [carried(at(24, 18, 30)), 'two']]], [], false, undefined]); r.agent(u).finish(); r.agent(u).finish(); await settled(); assert.deepStrictEqual([r.busy(u), u.onward.state], [[true, false], '']); }
  // what was typed at the offer goes in place of the message that carries on, and the user hears of the work that
  // ended; taken back on the way, that message goes after all
  { const { g, t, a } = await waiting(); await settled(); works(a); const { r, u } = await again(g, t, { at: [18, 0] }); await r.say(u, 'go on'); assert.deepStrictEqual([r.runs(u), times(r, u), u.onward.state], [[['a', ['two', 'go on']]], 1, '']); }
  { const { g, t } = await waiting(), { r, u } = await again(g, t, { at: [18, 0] }), asked = gate(), { holds } = u; u.holds = async (...o) => { await asked.shut; return holds.apply(u, o); }; r.v.fire({ type: 'send', sid: u.id, text: 'go on' }); await settled(); assert.strictEqual(u.onward.state, 'moving'); CROSS(r, u, 'go on'); asked.open(); await agents(r, u, 1); assert.deepStrictEqual(r.runs(u)[0][1], [carried(at(24, 18, 0)), 'two']); }
  // the account ran out meanwhile: Continue, or a message, gives the waiting line again, and the wait goes on as any,
  // with the message that carries on ahead
  for (const typed of [false, true]) { const { g, t } = await waiting(), { r, u } = await again(g, t, { at: [18, 0] }); r.mark('a', 'five_hour', EIGHT); await settled(); assert.strictEqual(u.onward.state, 'offered'); if (typed) await r.say(u, 'go on'); else r.press(u, CONTINUE); await settled();
    assert.deepStrictEqual([u.onward.state, r.lines(u), buttons(u), r.runs(u)], ['waiting', [OFFER, WAIT.replace('4:00', '8:00')], [CANCEL], []]); r.at(20, 1); await agents(r, u, 1); assert.deepStrictEqual(r.runs(u)[0][1], [carried(at(24, 20, 1)), 'two', ...(typed ? ['go on'] : [])]); }
  // another row, Stop, a switch to Codex and Remove Group end it as they do a wait
  for (const act of [PICK('b'), STOP, (g, t) => g.v.fire({ type: 'switchVendor', sid: t.id, kind: 'codex', profile: 'p-chatgpt' }), (g) => g.host.remove('personal')]) { const { g, t } = await waiting(), { r, u } = await again(g, t, { at: [18, 0] }); act(r, u); await settled(); assert.deepStrictEqual([r.box(u), u.onward.state, buttons(u).filter((x) => x.startsWith('group')), r.runs(u), filed(r, u)], ['two', '', [], [], false]); }
  // an account that is only used up has no room again: the line says no more than that; and a pack picked waits
  { const { g, t } = await waiting(); await settled(); g.read('b', { weekly_all: 0, session: 100 }, { session: MONDAY }); await settled(); assert.strictEqual(t.onward.state, ''); }
  { assert.strictEqual(W.offeredLine({ to: { id: 'a', name: FIRST }, how: 'credit' }).text, `This tab can carry on with ${FIRST}.`); const { g, t } = await waiting(), { r, u } = await again(g, t, { at: [18, 0] }); r.v.fire({ type: 'setPack', sid: u.id, pack: 'pstack' }); await settled(); assert.deepStrictEqual([u.packWhenIdle, u.onward.state, u.agent], ['pstack', 'offered', null]); }

  // × on a bubble from before the reload: from a turn the wait goes on; from a message, on the only one, it is over
  { const { g, t } = await waiting(), { r, u } = await again(g, t); CROSS(r, u, 'two'); await settled(); assert.deepStrictEqual([u.onward.state, crosses(r, u), u.toTab().queued], ['waiting', [], 0]); const { r: s, u: v } = await again(r, t); assert.deepStrictEqual([v.onward.state, crosses(s, v), s.lines(v)], ['waiting', [], [WAIT]]); }
  for (const o of [undefined, { at: [18, 0] }]) { const { g, t } = await outAll(['one']), { r, u } = await again(g, t, o); assert.strictEqual(u.onward.state, o ? 'offered' : 'waiting'); CROSS(r, u, 'one'); await settled(); assert.deepStrictEqual([u.onward.state, buttons(u), filed(r, u), r.box(u)], ['', [], false, '']); r.at(18, 1); await settled(); assert.deepStrictEqual(r.runs(u), []); }

  // the group removed while the window was closed: the queue is in the box, nothing goes out
  { const { g, t } = await waiting(); await settled(); const two = await open({ beside: g }); goes(g, t); two.host.remove('personal'); const r = await g.reload(), u = r.same(t); await settled(); assert.deepStrictEqual([r.box(u), u.onward.state, r.bubbles(u), filed(r, u)], ['two', '', [], false]); r.at(18, 0); await settled(); assert.deepStrictEqual(r.runs(u), []); }
  // the labels can't be read as it opens: the messages are there, and the first look is made once they can be
  { const { g, t } = await waiting(); await settled(); const labels = fs.readFileSync(g.labelsFile); goes(g, t); fs.writeFileSync(g.labelsFile, '{'); const r = await g.reload({ at: [18, 0] }), u = r.same(t); await settled(); assert.deepStrictEqual([u.onward.state, crosses(r, u), r.lines(u), u.onward.view()], ['waiting', ['two'], [], null]); fs.writeFileSync(g.labelsFile, labels); r.host.readLabels(); await settled(); assert.deepStrictEqual([u.onward.state, r.lines(u), r.runs(u)], ['offered', [OFFER], []]); }

  // before the past is read: nothing is looked at, what is typed goes behind, and is a yes where an account has room;
  // Cancel puts all in the box, in order. The past can't be read: the same without it
  for (const [o, act] of [[{}, 'typed'], [{ at: [18, 0] }, 'typed'], [{}, 'Stop'], [{}, 'fails']]) { const { g, t } = await waiting(); await settled(); goes(g, t); const read = gate();
    const opening = g.reload({ ...o, hold: read.shut, ...(act === 'fails' ? { transcripts: { [t.agentSessionId]: new Error('no record') } } : {}) }), r = await opening.first, u = r.same(t); r.host.tick(); await settled(); assert.deepStrictEqual([u.onward.state, u.toTab().queued, crosses(r, u), r.runs(u)], ['waiting', 1, [], []]);
    if (act === 'typed') await r.say(u, 'go on'); if (act === 'Stop') STOP(r, u); read.open(); await opening; await settled();
    if (act === 'Stop') { assert.deepStrictEqual([r.box(u), u.onward.state, crosses(r, u), r.lines(u)], ['two', '', [], []]); continue; }
    if (o.at) { await agents(r, u, 1); assert.deepStrictEqual([r.runs(u), r.bubbles(u)], [[['a', ['two', 'go on']]], ['two', 'go on']]); continue; }
    assert.deepStrictEqual([crosses(r, u), r.lines(u).pop(), r.runs(u)], [act === 'typed' ? ['two', 'go on'] : ['two'], WAIT, []], act); r.at(16, 1); await agents(r, u, 1); assert.strictEqual(r.runs(u)[0][1][0], carried(at(24, 16, 1))); }

  // no file is left by a tab that is closed, nor by a wait that ended by itself, by Cancel or by a pick; while it waits
  // there is one, its owner's only
  for (const [what, act] of [['closed', CLOSE], ['by itself', (g) => g.at(16, 1)], ['Cancel', (g, t) => g.press(t, CANCEL)], ['a pick', PICK('b')]]) { const { g, t } = await waiting(); assert.strictEqual(filed(g, t), true); await settled(); assert.strictEqual(fs.statSync(fileOf(g, t)).mode & 0o777, 0o600); act(g, t); await settled(); await until(() => !filed(g, t)); assert.deepStrictEqual([fs.readdirSync(waitsOf(g)).filter((n) => n.startsWith(t.id)), t.toState().wait], [[`${t.id}.json`], what === 'closed' ? t.onward.saved() : undefined], what); }
  // the window goes as the wait hands over: all is there again, and offered; and as Cancel still asks the file: in the
  // box
  { const { g, t } = await waiting(), over = gate(); await g.say(t, 'three'); await settled(); knobs.keepDone = over.shut; g.signIn('b'); await until(() => t.onward.state === 'moving'); await g.say(t, 'late'); const { r, u } = await again(g, t); assert.deepStrictEqual([u.onward.state, crosses(r, u), r.runs(u), r.lines(u)], ['offered', ['two', 'three', 'late'], [], [`${SECOND} has room again.`]]); over.open(); }
  { const { g, t } = await waiting(); await g.say(t, 'three'); await settled(); t.holds = () => new Promise(() => {}); STOP(g, t); await settled(); assert.deepStrictEqual([t.onward.state, g.box(t)], ['', '']); const { r, u } = await again(g, t); assert.deepStrictEqual([r.box(u), u.onward.state, filed(r, u), r.runs(u)], ['two\n\nthree', '', false, []]); }
  // … as the tab had switched to Codex; and where no page has taken the box yet, it is there after one more reload
  { const { g, t } = await waiting(); await settled(); t.holds = () => new Promise(() => {}); g.v.fire({ type: 'switchVendor', sid: t.id, kind: 'codex', profile: 'p-chatgpt' }); await until(() => t.kind === 'codex'); const { r, u } = await again(g, t); assert.deepStrictEqual([u.kind, r.box(u), filed(r, u), r.store.holdsAsked[0][0]], ['codex', 'two', false, t.left.claude.resume]); }
  { const { g, t } = await waiting(); await settled(); g.m.perch.sidebar.ready = false; STOP(g, t); await settled(); assert.deepStrictEqual([t.prefill, filed(g, t)], ['two', true]); const { r, u } = await again(g, t); assert.deepStrictEqual([r.box(u), filed(r, u)], ['two', false]); }
  { const { g, t } = await waiting(); await settled(); g.m.perch.sidebar.ready = false; STOP(g, t); await settled(); g.v.fire({ type: 'ready' }); await settled(); assert.deepStrictEqual([g.box(t), filed(g, t)], ['two', false]); }

  // waits/ can't be written: the output says so, the wait goes on in the window; after a reload, from a turn, it waits
  // on without the messages, and from a message it is over. The same with a file that can't be read
  for (const broken of ['folder', 'file']) for (const from of ['a turn', 'a message']) { const dir = path.join(process.env.HOME, 'a file'), { g, t } = from === 'a turn' ? await waiting() : await outAll(['one']); await settled(); const { traces } = g.m.ui;
    if (broken === 'folder') { fs.writeFileSync(dir, ''); g.m.perch.waitsDir = dir; await g.say(t, 'three'); assert.ok(traces.some((l) => l.includes("what is queued can't be kept over a reload"))); assert.deepStrictEqual([t.onward.state, t.toTab().queued], ['waiting', 2]); fs.rmSync(fileOf({ m: { perch: { waitsDir: path.join(g.m.context.globalStorageUri.fsPath, 'waits') } } }, t)); } else fs.writeFileSync(fileOf(g, t), '[{"qid":');
    const { r, u } = await again(g, t); assert.deepStrictEqual([r.lines(u), u.onward.state, crosses(r, u), r.runs(u)], from === 'a turn' ? [[UNREAD, WAIT], 'waiting', [], []] : [[UNREAD], '', [], []], `${broken}, ${from}`);
    r.at(16, 1); if (from === 'a turn') { await agents(r, u, 1); assert.deepStrictEqual(r.runs(u)[0][1], [carried(at(24, 16, 1))]); } else { await settled(); assert.deepStrictEqual(r.runs(u), []); } }

  // a file of another window's tab is there after a start, and this window's own however old; one of no tab, 91 days
  // old, is gone
  { const { g, t } = await waiting(); await settled(); const dir = waitsOf(g), days = (n) => new Date(g.now() - n * 86400000), put = (id, n) => { Store.save(dir, id, { since: 1, messages: [] }); fs.utimesSync(path.join(dir, `${id}.json`), days(n), days(n)); }; put('other-window', 89); put('no-tab', 91); fs.utimesSync(fileOf(g, t), days(91), days(91));
    const { r, u } = await again(g, t); assert.deepStrictEqual([!!Store.load(dir, 'other-window'), !!Store.load(dir, 'no-tab'), crosses(r, u)], [true, false, ['two']]); Store.drop(dir, 'other-window'); }

  // what a wait's state says is the same after it: when it began, the account that refused the turn (the tab was on its
  // way to another), and which conversations may have the messages
  { const { g, t, through } = await moving('ending'); g.signOut('b'); await through(); assert.deepStrictEqual([t.onward.state, t.profile], ['waiting', 'b']); g.at(15, 58); const { r, u } = await again(g, t); assert.deepStrictEqual([u.onward.saved(), u.onward.saved().since], [t.onward.saved(), at(24, 15, 54)]); r.at(16, 1); await agents(r, u, 1); assert.deepStrictEqual(r.runs(u), [['a', [carried(at(24, 16, 1)), 'two']]]); }
  { const { g, t } = await waiting(); t.onward.conversations.push('a-copy'); await g.say(t, 'three'); const { r } = await again(g, t); assert.deepStrictEqual(r.store.holdsAsked.map(([id]) => id), [t.agentSessionId, 'a-copy']); }
  // an account's own reason is waited after there too, as the turn had gone on by itself
  { const { g, t, a } = await start(), HOLD = reason('account', 'account_on_hold'); g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await agents(g, t, 2); g.agent(t).refuse(HOLD, 'On hold.'); await until(() => t.onward.state === 'waiting'); await settled(); g.host.refused('a', HOLD); const { u } = await again(g, t, { at: [16, 2] }); assert.strictEqual(u.onward.state, 'waiting'); }
  // a turn of Claude Code's own had answered, and was refused, just before the window went: that is the one to carry on
  { const { g, t, a } = await start(); a.finish(); g.mark('a', 'five_hour', FOUR); g.mark('b', 'seven_day', MONDAY); await g.say(t, 'two'); await settled(); a.begin('a command ended'); a.emit({ kind: 'delta', text: 'ans' }); a.emit({ kind: 'refusal', refusal: five, words: WORDS, sub: false }); const { r, u } = await again(g, t); r.at(16, 1); await agents(r, u, 1); assert.deepStrictEqual(r.runs(u)[0][1], [carried(at(24, 16, 1)), 'two']); }
  // Cancel as the process was in a turn that may have the messages, which the window ended: they are in the box
  { const { g, t, a } = await start(); g.mark('b', 'seven_day', MONDAY); await g.say(t, 'two'); g.store.holds = [a.ids[0]]; a.emit = ((emit) => (ev) => { if (ev.kind !== 'busy') emit(ev); })(a.emit); a.refuse(five, WORDS); await until(() => t.onward.state === 'waiting'); a.begin('two'); STOP(g, t); await settled(); assert.ok(t.onward.unsent); const { r, u } = await again(g, t); assert.deepStrictEqual([r.box(u), filed(r, u)], ['two', false]); }
  // … and a /clear queued behind it ran meanwhile: the conversation that the tab was in then is asked too
  { const { g, t, a } = await start(), id = t.agentSessionId; g.mark('b', 'seven_day', MONDAY); await g.say(t, 'two'); g.store.holds = [a.ids[0]]; a.emit = ((emit) => (ev) => { if (ev.kind !== 'busy') emit(ev); })(a.emit); a.refuse(five, WORDS); await until(() => t.onward.state === 'waiting'); a.begin('two'); STOP(g, t); await settled(); a.emit({ kind: 'session', id: 'cleared' }); assert.strictEqual(t.agentSessionId, 'cleared');
    const { r } = await again(g, t); assert.deepStrictEqual(r.store.holdsAsked.map(([x]) => x), [id, 'cleared']); }
  // the file is asked still as the window goes, and answers after that: nothing is done there any more
  { const { g, t } = await waiting(), asked = gate(); await settled(); t.holds = () => asked.shut; STOP(g, t); goes(g, t); asked.open(new Set()); await settled(); assert.strictEqual(filed(g, t), true); const r = await g.reload(), u = r.same(t); assert.strictEqual(r.box(u), 'two'); }
  // from a message, no page there to take the box
  { const { g, t } = await outAll(['one']); g.m.perch.sidebar.ready = false; STOP(g, t); await settled(); assert.strictEqual(filed(g, t), true); const { r, u } = await again(g, t); assert.deepStrictEqual([r.box(u), filed(r, u)], ['one', false]); }
  // a later change can't be written: what was taken back since doesn't come back with an older file
  { const { g, t } = await waiting(); await g.say(t, 'three'); await settled(); const { save } = Store; Store.save = () => { throw new Error('no room'); }; try { CROSS(g, t, 'two'); await settled(); } finally { Store.save = save; } const { r, u } = await again(g, t); assert.deepStrictEqual([crosses(r, u), r.lines(u)], [[], [UNREAD, WAIT]]); }
  // no file, and what became of the turn's first message wasn't known: the turn is carried on all the same. From a
  // message, in a tab that has a conversation, nothing is; one typed before that is said is waited with
  { const { g, t, a } = await start(); g.mark('b', 'seven_day', MONDAY); t.holds = () => new Promise(() => {}); g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await until(() => t.onward.state === 'waiting'); goes(g, t); Store.drop(waitsOf(g), t.id); const r = await g.reload(), u = r.same(t); r.at(16, 1); await agents(r, u, 1); assert.deepStrictEqual(r.runs(u)[0][1], [carried(at(24, 16, 1))]); }
  for (const act of ['none', 'typed', 'typed ×']) { const { g, t, a } = await start(), read = gate(); a.finish(); g.mark('a', 'five_hour', FOUR); g.mark('b', 'seven_day', MONDAY); await g.say(t, 'two'); goes(g, t); Store.drop(waitsOf(g), t.id); const opening = g.reload({ hold: read.shut }), r = await opening.first, u = r.same(t);
    if (act !== 'none') await r.say(u, 'go on'); if (act === 'typed ×') { CROSS(r, u, 'go on'); await settled(); } read.open(); await opening; await settled(); assert.deepStrictEqual([r.lines(u), u.onward.state, crosses(r, u), r.box(u)], act === 'typed' ? [[UNREAD, WAIT], 'waiting', ['go on'], ''] : [[UNREAD], '', [], ''], act); }
  // a tab that has been on both vendors: the bubbles come behind what is read back of each
  { const { g, t } = await waiting(); await settled(); t.periods.unshift({ kind: 'codex', resume: 'thread-1', said: true }); g.m.perch.persist(); goes(g, t); const read = gate(), opening = g.reload({ hold: read.shut }), r = await opening.first, u = r.same(t); await settled(); assert.deepStrictEqual([u.periods.length, crosses(r, u)], [2, []]); read.open(); await opening; await settled(); assert.deepStrictEqual([crosses(r, u), r.lines(u).pop()], [['two'], WAIT]); }
  // Continue, with a login that has just landed on the account and isn't judged yet: the tab waits for it
  { const { g, t } = await waiting(), { r, u } = await again(g, t, { at: [18, 0] }), { perch } = r.m; perch.landingFolders = new Set([perch.signInFolder(perch.profileOf('a'))]); r.press(u, CONTINUE); await settled(); assert.deepStrictEqual([u.onward.state, buttons(u).includes(CANCEL), buttons(u).includes(CONTINUE), r.runs(u)], ['waiting', true, false, []]); }
  // the account can't start after all, and there is none to wait for: all is in the box, and no file is left
  { const { g, t } = await waiting(); await settled(); const { r, u } = await again(g, t, { at: [18, 0] }), asked = gate(); r.host.signedIn('b'); r.host.refused('b', LACKS, { model: 'claude-opus-resolved' }); u.holds = () => asked.shut; r.press(u, CONTINUE); await settled(); assert.strictEqual(u.onward.state, 'moving'); goesUnseen(r, 'a'); asked.open(new Set()); await settled(); assert.deepStrictEqual([r.box(u), u.onward.state, u.busy, r.runs(u), filed(r, u)], ['two', '', false, [], false]); }
  // the user stopped the tab as it went on after the wait, and the window went before the file had said what became of
  // the messages: the wait is over there too, and they are in the box
  { const { g, t } = await waiting(); await settled(); t.letGo(); await settled(); t.holds = () => new Promise(() => {}); g.at(16, 1); await until(() => t.onward.state === 'moving'); await g.say(t, 'three'); STOP(g, t); assert.strictEqual(t.onward.state, '');
    const { r, u } = await again(g, t); assert.deepStrictEqual([u.onward.state, r.lines(u).includes(OFFER), r.box(u).split(/\n+/), r.runs(u), filed(r, u)], ['', false, ['two', 'three'], [], false]); }
  // a × behind Cancel, on a message that no process was given: it doesn't come back with the others
  { const { g, t } = await waiting(); await g.say(t, 'three'); await g.say(t, 'four'); await settled(); t.holds = () => new Promise(() => {}); STOP(g, t); CROSS(g, t, 'three'); const { r, u } = await again(g, t); assert.deepStrictEqual(r.box(u).split(/\n+/), ['two', 'four']); }
  // … and one sent while the tab was moving, which came too late for that (Session.send), is among them
  { const { g, t } = await waiting(); await g.say(t, 'three'); await settled(); t.holds = () => new Promise(() => {}); const id = t.agentSessionId; STOP(g, t); t.onward.late({ text: 'late', images: [], chips: [] }); g.agent(t).emit({ kind: 'session', id: 'cleared' }); const { r, u } = await again(g, t); assert.deepStrictEqual([r.box(u).split(/\n+/), r.store.holdsAsked.map(([x]) => x)], [['two', 'three', 'late'], [id, 'cleared']]); }
  // none of it could be written: once the tab has carried on, no wait is left for the next window
  { const { g, t } = await waiting(); await settled(); const { save } = Store; Store.save = () => { throw new Error('no room'); }; try { await g.say(t, 'three'); g.at(16, 1); await until(() => t.onward.state === '' && !t.onward.wait); await settled(); } finally { Store.save = save; }
    const { r, u } = await again(g, t); assert.deepStrictEqual([u.onward.state, r.lines(u).includes(UNREAD)], ['', false]); }

  // ---- the window gone between two writes of a wait's end
  // The file is written at once, the tab's state a moment later: the next window can find an older one of either.
  const STATE = 'perch.sessions.v1';
  /** The file and the state of `t` after each write that `act` makes, in order. */
  const written = async (g, t, act) => {
    const { save, drop } = Store, { memento } = g.m, { update } = memento, shots = [];
    const shot = () => shots.push({ file: exists(g, t) ? fs.readFileSync(fileOf(g, t), 'utf8') : null, state: memento.get(STATE) });
    const then = (f) => (...a) => { const r = f(...a); shot(); return r; };
    Store.save = then(save); Store.drop = then(drop); memento.update = then(update);
    try { await act(g, t); await settled(); } finally { Object.assign(Store, { save, drop }); memento.update = update; }
    return shots.filter((x, i) => !i || JSON.stringify(x) !== JSON.stringify(shots[i - 1]));
  };
  /** The window opened with `shot` on the disk: that window, and its tab for `t`. */
  const from = async (g, t, { file, state }, o) => {
    if (file === null) Store.drop(waitsOf(g), t.id); else fs.writeFileSync(fileOf(g, t), file);
    g.m.memento.update(STATE, state);
    const r = await g.reload(o); await settled();
    return { r, u: r.same(t) };
  };
  // A wait that is over isn't taken up again, whichever of the two is older: no line, and nothing sent by itself. What
  // isn't settled is in the box
  const ENDS = {
    Cancel: (g, t) => g.press(t, CANCEL),
    'a pick': PICK('b'),
    'by itself': (g) => g.at(16, 1),
    closed: CLOSE,
  };
  for (const [what, act] of Object.entries(ENDS)) {
    const { g, t } = await waiting(); await settled();
    const older = g.m.memento.get(STATE), all = await written(g, t, act);
    const over = (x) => !!x.file && !!JSON.parse(x.file).over, wait = ({ state }) => (state.sessions.find((s) => s.id === t.id) || {}).wait;
    goes(g, t);
    // from the first write that ends it, till the state is stored; and the file's word beside the state as it was, as
    // that may be stored later
    const shots = [{ file: all.find(over).file, state: older }, ...all.slice(all.findIndex((x) => over(x) || !wait(x)))];
    assert.ok(wait(shots[0]), what);
    const last = shots[shots.length - 1], back = last.state.sessions.find((s) => s.id === t.id);
    assert.deepStrictEqual([over(last), back && back.wait], [true, undefined], what);
    for (const [i, shot] of shots.entries()) {
      const { r, u } = await from(g, t, shot, { at: [16, 2] }), at0 = `${what}, write ${i + 1} of ${shots.length}`;
      if (!u) { assert.ok(what === 'closed' && !shot.state.sessions.length, at0); continue; }
      r.mark('a', 'five_hour', EIGHT); r.at(20, 1); await settled();
      assert.deepStrictEqual([u.onward.state, r.lines(u), r.runs(u)], ['', [], []], at0);
      assert.ok(['', ...(JSON.parse(shot.file || '{"messages":[]}').messages.length ? ['two'] : [])].includes(r.box(u)), at0);
      await until(() => !filed(r, u));
    }
  }
  // … Cancel before the conversation's file has answered: the message is in the box, once
  { const { g, t } = await waiting(); await settled();
    t.holds = () => new Promise(() => {});
    const [first] = await written(g, t, ENDS.Cancel); goes(g, t);
    const { r, u } = await from(g, t, first);
    assert.deepStrictEqual([u.onward.state, r.lines(u), r.box(u)], ['', [], 'two']); }
  // … and with no page there to take the box
  { const { g, t } = await outAll(['one']); await settled();
    g.m.perch.sidebar.ready = false;
    const [first] = await written(g, t, STOP); goes(g, t);
    const { r, u } = await from(g, t, first);
    assert.deepStrictEqual([u.onward.state, r.lines(u), r.box(u)], ['', [], 'one']); }
  // … in a tab whose conversation is another by the time it is taken: what is in the box is asked of neither
  { const { g, t } = await waiting(); await settled();
    g.m.perch.sidebar.ready = false; g.press(t, CANCEL); await settled();
    g.agent(t).emit({ kind: 'session', id: 'cleared' });
    const { r, u } = await again(g, t);
    assert.deepStrictEqual([t.prefill, r.box(u), r.store.holdsAsked], ['two', 'two', undefined]); }
  // the file of a wait that has just begun, with a state that knows of none: its messages are in the box, but for those
  // that a conversation has, and each that may have them is asked
  { const { g, t, a } = await start(), older = g.m.memento.get(STATE), id = t.agentSessionId;
    g.mark('b', 'seven_day', MONDAY); await g.say(t, 'two'); t.holds = () => new Promise(() => {});
    a.refuse(five, WORDS); await until(() => t.onward.state === 'waiting');
    t.onward.conversations.push('a-copy'); await g.say(t, 'three');
    g.store.holds = [a.ids[0]];
    const file = fs.readFileSync(fileOf(g, t), 'utf8'); goes(g, t);
    const { r, u } = await from(g, t, { file, state: older });
    assert.deepStrictEqual([u.onward.state, r.box(u).split(/\n+/)], ['', ['two', 'three']]);
    assert.deepStrictEqual([...new Set(r.store.holdsAsked.map(([x]) => x))], [id, 'a-copy']); }
  // the next wait's file, with the state of the one before: that one isn't taken for it
  { const { g, t } = await waiting(); await settled();
    const older = g.m.memento.get(STATE);
    g.press(t, CANCEL); await settled(); g.at(15, 57); await g.say(t, 'next'); await settled();
    assert.strictEqual(t.onward.state, 'waiting');
    const file = fs.readFileSync(fileOf(g, t), 'utf8'); goes(g, t);
    const { r, u } = await from(g, t, { file, state: older }); r.at(16, 1); await settled();
    assert.deepStrictEqual([u.onward.state, r.runs(u), r.box(u)], ['', [], 'next']); }
  // the state can't be stored: the file stays, and says it to the next window
  { const { g, t } = await waiting(); await settled();
    const { memento } = g.m, { update } = memento;
    const refused = Promise.reject(new Error('not stored')); refused.catch(() => {});
    memento.update = (k, v) => (k === STATE ? refused : update(k, v));
    g.press(t, CANCEL); await settled(); memento.update = update; goes(g, t);
    assert.strictEqual(Store.load(waitsOf(g), t.id).over, true);
    const r = await g.reload(), u = r.same(t); await settled();
    assert.deepStrictEqual([u.onward.state, r.lines(u), filed(r, u)], ['', [], false]); }
  // a wait that began meanwhile, or a message that came late, keeps its file though the state is stored only now
  for (const next of ['a wait', 'a late message']) {
    const { g, t } = await waiting(), stored = gate(); await settled();
    const { memento } = g.m, { update } = memento;
    memento.update = (k, v) => (k === STATE ? stored.shut.then(() => update(k, v)) : update(k, v));
    g.press(t, CANCEL); await settled(); memento.update = update;
    if (next === 'a wait') await g.say(t, 'next'); else { g.m.perch.sidebar.ready = false; t.onward.late({ text: 'next', images: [], chips: [] }); }
    await settled(); stored.open(); await settled();
    assert.deepStrictEqual(onDisk(g, t), next === 'a wait' ? [undefined, ['next']] : [{ text: 'next', files: [] }, []], next);
  }

  // ---- how long the file outlives the wait
  // VS Code says that a state is stored before the disk has it: killed right after that, it gives the older one back
  for (const [what, act] of Object.entries(ENDS)) {
    const { g, t } = await waiting(); await settled();
    const older = g.m.memento.get(STATE);
    act(g, t); await settled(); goes(g, t);
    assert.strictEqual(exists(g, t), true, what);
    g.m.memento.update(STATE, older);
    const r = await g.reload({ at: [16, 2] }), u = r.same(t); await settled();
    assert.deepStrictEqual([u.onward.state, r.lines(u), r.runs(u)], ['', [], []], what);
    r.mark('a', 'five_hour', EIGHT); r.at(20, 1); await settled();
    assert.deepStrictEqual([u.onward.state, r.lines(u), r.runs(u)], ['', [], []], what);
  }
  /** Runs `f` with the clocks of a minute held: `pass()` lets the minute go by, `held()` says how many are set. */
  const minutes = async (f) => {
    const { setTimeout: set, clearTimeout: clear } = global, clocks = new Set();
    global.setTimeout = (what, ms, ...more) => {
      if (ms !== 60000) return set(what, ms, ...more);
      const c = { what, unref() { c.unrefs = true; } }; clocks.add(c); return c;
    };
    global.clearTimeout = (x) => { if (!clocks.delete(x)) clear(x); };
    const pass = async () => { for (const c of [...clocks]) { clocks.delete(c); c.what(); } await settled(); };
    closeAll();   // an earlier window's file would be dropped by a clock counted here
    try { await f({ pass, clocks }); } finally { Object.assign(global, { setTimeout: set, clearTimeout: clear }); }
  };
  // a minute later it is gone, by a clock that holds no window open
  for (const [what, act] of Object.entries(ENDS)) await minutes(async ({ pass, clocks }) => {
    const { g, t } = await waiting(); await settled(); clocks.clear();
    act(g, t); await settled();
    assert.deepStrictEqual([exists(g, t), clocks.size > 0, [...clocks].every((c) => c.unrefs)], [true, true, true], what);
    await pass();
    assert.strictEqual(exists(g, t), false, what);
  });
  // not a file that a new wait has by then, a message that came late, or the tab's closing: that has a minute of its
  // own
  for (const next of ['a wait', 'a late message', 'closed']) await minutes(async ({ pass, clocks }) => {
    const { g, t } = await waiting(); await settled(); clocks.clear();
    g.press(t, CANCEL); await settled();
    const [first] = clocks; clocks.delete(first);
    if (next === 'a wait') await g.say(t, 'next');
    if (next === 'a late message') { g.m.perch.sidebar.ready = false; t.onward.late({ text: 'next', images: [], chips: [] }); }
    if (next === 'closed') CLOSE(g, t);
    await settled(); first.what();
    assert.strictEqual(exists(g, t), true, next);
    if (next !== 'closed') return;
    await pass();
    assert.strictEqual(exists(g, t), false);
  });
  // no clock outlives the window, also where the state is stored only as it goes: a later one has the file
  for (const late of [false, true]) for (const act of [ENDS.Cancel, CLOSE]) await minutes(async ({ clocks }) => {
    const { g, t } = await waiting(), stored = gate(); await settled(); clocks.clear();
    const { memento } = g.m, { update } = memento;
    if (late) memento.update = (k, v) => stored.shut.then(() => update(k, v));
    act(g, t); await settled(); goes(g, t); stored.open(); await settled();
    assert.deepStrictEqual([clocks.size, exists(g, t)], [0, true], String(late));
  });
  // nor one that still has something: a wait's, messages that are still asked for, or the id of what Claude was told
  for (const what of ['a wait', 'messages', 'telling']) await minutes(async ({ pass, clocks }) => {
    const { g, t } = await waiting(); await settled(); clocks.clear();
    t.holds = () => new Promise(() => {});
    if (what === 'telling') { CROSS(g, t, 'two'); await settled(); t.onward.telling = 'told'; }
    if (what === 'a wait') { CROSS(g, t, 'two'); await settled(); } else g.press(t, CANCEL);
    await settled(); await pass();
    const kept = Store.load(waitsOf(g), t.id);
    assert.deepStrictEqual([!!kept, kept && kept.over, kept && kept.messages.length, kept && kept.telling],
      [true, what !== 'a wait', what === 'messages' ? 1 : 0, what === 'telling' ? 'told' : ''], what);
  });
  // the state can't be stored: the file stays past that minute
  await minutes(async ({ pass }) => {
    const { g, t } = await waiting(); await settled();
    const refused = Promise.reject(new Error('not stored')); refused.catch(() => {});
    g.m.memento.update = () => refused;
    g.press(t, CANCEL); await settled(); await pass();
    assert.strictEqual(exists(g, t), true);
  });

  // ---- what else goes along
  // the TL;DR that went with a message which no turn had, or is to go with a queued one, goes with it after the reload
  for (const queued of [false, true]) {
    const g = await open({ labels: BOTH }), t = g.tab();
    if (queued) g.mark('a', 'five_hour', FOUR);
    g.mark('b', 'seven_day', MONDAY); g.m.perch.showTldr(t, TLDR); await g.say(t, 'go');
    if (!queued) { g.agent(t).refuse(five, WORDS); await until(() => t.onward.state === 'waiting'); }
    await settled();
    const { r, u } = await again(g, t); r.at(16, 1); await agents(r, u, 1);
    assert.deepStrictEqual(r.runs(u)[0][1], [`${blockOf(TLDR)}\n\ngo`], String(queued));
  }
  // one that the conversation has is let go, but not another that the tab was given since
  for (const since of [false, true]) {
    const g = await open({ labels: BOTH }), t = g.tab(), other = { ...TLDR, lines: ['Ben asks for another look.'] };
    g.mark('b', 'seven_day', MONDAY); g.m.perch.showTldr(t, TLDR); await g.say(t, 'go');
    g.store.holds = [g.agent(t).ids[0]]; t.holds = () => new Promise(() => {});
    g.agent(t).refuse(five, WORDS); await until(() => t.onward.state === 'waiting');
    if (since) { g.m.perch.showTldr(t, other); await g.say(t, 'two'); }
    const { u } = await again(g, t);
    assert.deepStrictEqual(u.tldr && u.tldr.lines, since ? other.lines : null, String(since));
  }

  // Claude was told of the work that a move ended, in a message that may not have got there; then Cancel, and the
  // window gone before the file has said so, or while the process is in a turn still: the user is told, once, where it
  // didn't
  for (const how of ['asked', 'one sent late', 'in a turn']) for (const has of [false, true]) {
    const { g, t, a } = await start(THREE), turn = how === 'in a turn'; if (turn) await g.say(t, 'two');
    works(a); g.store.holds = [a.ids[0]]; a.refuse(five, WORDS); await agents(g, t, 2);
    const b = g.agent(t); g.mark('c', 'five_hour', EIGHT);
    if (has) g.store.holds.push(b.ids[0]);
    t.holds = () => new Promise(() => {});
    if (turn) b.emit = ((emit) => (ev) => { if (ev.kind !== 'busy') emit(ev); })(b.emit);
    b.refuse(five, WORDS); await until(() => t.onward.state === 'waiting');
    if (turn) b.begin('a command ended');
    g.press(t, CANCEL); await settled();
    assert.deepStrictEqual([times(g, t), !!t.onward.unsent, !!t.onward.settling], [0, turn, !turn]);
    // a message that came late is settled behind it: it is still to be asked for
    if (how === 'one sent late') t.onward.late({ text: 'late', images: [], chips: [] });
    const one = await again(g, t), at0 = `${how}, ${has}`;
    assert.deepStrictEqual([times(one.r, one.u), filed(one.r, one.u)], [has ? 0 : 1, false], at0);
    const two = await again(one.r, t);
    assert.strictEqual(times(two.r, two.u), 0, at0);
  }

  // Continue pressed twice, and with a message in the same step, before it or behind: each goes once
  for (const how of ['twice', 'then a message', 'a message, then']) {
    const { g, t } = await waiting(), { r, u } = await again(g, t, { at: [18, 0] });
    const line = r.events(u).find((e) => e.kind === 'note' && (e.actions || []).some((x) => x.id === CONTINUE));
    const press = () => r.v.fire({ type: 'noteAction', sid: u.id, action: CONTINUE, nid: line.nid });
    const send = () => r.v.fire({ type: 'send', sid: u.id, text: 'go on' });
    for (const act of { twice: [press, press], 'then a message': [press, send], 'a message, then': [send, press] }[how]) act();
    await agents(r, u, 1); await settled();
    const sent = r.runs(u).flatMap(([, texts]) => texts);
    assert.deepStrictEqual([r.runs(u).length, sent.filter((x) => x === 'two').length, sent.filter((x) => x === 'go on').length], [1, 1, how === 'twice' ? 0 : 1], how);
    assert.ok(sent.filter((x) => x.startsWith('[From Agentic Works')).length <= 1, how);
  }
  // a picture on a message that the process had already goes again with it
  for (const has of [false, true]) {
    const { g, t, a } = await start(); g.mark('b', 'seven_day', MONDAY);
    await send(g, t, 'look', { images: [PIC] });
    g.store.holds = has ? [...a.ids] : [a.ids[0]];
    t.holds = () => new Promise(() => {});
    a.refuse(five, WORDS); await until(() => t.onward.state === 'waiting');
    const { r, u } = await again(g, t); r.at(16, 1); await agents(r, u, 1);
    assert.deepStrictEqual(r.runs(u)[0][1], [carried(at(24, 16, 1)), ...(has ? [] : ['look'])], String(has));
    assert.deepStrictEqual(r.agent(u).images.filter((x) => x && x.length), has ? [] : [[SENT]], String(has));
  }

  // each step of a reload is in the output, with ids only
  { const { g, t } = await waiting(); await settled(); const { r, u } = await again(g, t, { at: [18, 0] }); assert.deepStrictEqual(r.m.ui.traces.flatMap((l) => l.split(`tab ${u.id.slice(0, 8)}: `).slice(1)), ['it waited as its window went, with 1 messages', "the conversation has 0 of the 1 messages that the waiting tab's process was given", 'a can go on as the window opens (room): that is offered']); }

  // ---- messages that a page of another window wrote (note 225), among those of the tab's own page
  const THERE = { block: '\n\n<ide_context>\nActive file: web.js\n</ide_context>', tag: 'web.js', what: 'file web.js', file: '/work/web.js' };
  /**
   * Page `key` of tab `t` in another window, web.js in front there. `was`: that page before this window was opened
   * again, which goes on. `say`: a message from it, with a file added to its box (`file`) and pictures (`images`), if
   * any; `cross`: × on a bubble; `stop`: Stop; `clicks`: whatever else he does there, as the page sends it; `runs`: a
   * command of its window, by its name; `draw`: the page is drawn anew; `close`: it goes; `gone`: its window goes.
   * `events`: all it was told, of which `back` is what came back to its box, `lines` the user's messages, and `order`
   * how what came back and the bubbles that went follow each other. `files`: those in its box now. `waits`: its
   * messages that no line showed as it was opened, by their numbers. `answers`: what came of what its window was asked
   * last.
   */
  const elsewhere = (g, t, was, key = 'k1') => {
    const { guests } = g.m.perch, file = path.join(g.m.home, 'theirs.txt'), sent = [], page = { file, stamp: '', n: was ? was.n : 0, adds: was ? was.adds : 0 }; fs.writeFileSync(file, 'notes');
    const other = { pid: key === 'k1' ? 4711 : 4712, version: '1.2.0', number: 1, window: 'works', how: 'browser', same: true, send: (m) => { sent.push(JSON.parse(JSON.stringify(m))); return true; } };
    const tell = (msg) => guests.said(other, msg), says = (msg) => tell({ t: 'say', page: key, msg: { sid: t.id, ...msg }, front: THERE }), box = () => guests.get(key)?.box || { chips: [] };
    const events = () => sent.filter((m) => m.t === 'post' && m.msg.type === 'event').map((m) => m.msg.ev);
    tell({ t: 'open', page: was ? key : null, have: was ? was.stamp : null, puts: 0, next: was ? 'k2' : key, chat: t.id, csp: 'https://web', base: 'https://web/r', remotes: [], seen: { visible: true, active: true } });
    const { stamp, waits } = sent.find((m) => m.t === 'page'); Object.assign(page, { stamp, waits }); if (!was) says({ type: 'ready' });
    return Object.assign(page, { events,
      say(text, { file: added, images = [] } = {}) { if (added) tell({ t: 'add', page: key, n: ++page.adds, files: [file] }); page.n += 1; says({ type: 'send', text, images, n: page.n, chips: box().chips.map((c) => c.id) }); },
      cross: (qid) => says({ type: 'unqueue', qid }), stop: () => says({ type: 'stop' }), clicks: says, runs: (run) => tell({ t: 'do', page: key, run, args: {} }), answers: (value) => tell({ t: 'answer', id: sent.filter((m) => m.t === 'ask').pop().id, value }), draw: () => says({ type: 'ready' }), close: () => tell({ t: 'close', page: key }), gone: () => guests.gone(other), files: () => box().chips.map((c) => c.path),
      back: () => events().filter((ev) => ev.kind === 'insert'), lines: () => events().filter((ev) => ev.kind === 'user'),
      order: () => events().map((ev) => ev.kind).filter((kind) => kind === 'insert' || kind === 'unqueued'),
    });
  };

  // one that goes nowhere after all goes back to its page, with its file; once that has gone, to the tab's own box, in
  // the order written. So where the tab follows no group any more, as it moves or waits, where no account can go on
  // after all, and where the next process ends by itself or its org refuses a copy too
  const ungrouped = async ({ g, through }) => { g.host.remove('personal'); await through(); };
  for (const [how, where, { by, first }, end] of [
    ...['ending', 'asked'].map((at_) => [`no group, ${at_}`, at_, {}, ungrouped]),
    ['no account after all', 'asked', { by: LACKS }, async ({ g, through }) => { g.signOut('b'); await through(); }],
    ['the next process ends', 'ending', {}, async ({ g, t, through }) => { await through(); await agents(g, t, 2); ends(g.agent(t), DEAD); await settled(); }],
    ['a copy refused too', 'ending', {}, async ({ g, t, through }) => { await through(); for (const n of [2, 3]) { await agents(g, t, n); ends(g.agent(t), REFUSAL); await settled(); } }],
    ['no group for a wait', 'asked', { first: (g) => g.mark('b', 'seven_day', MONDAY) }, async (x) => { await x.through(); assert.strictEqual(x.t.onward.state, 'waiting'); await ungrouped(x); }],
  ]) for (const closed of [false, true]) {
    let page; const x = await moving(where, { by, first: (g, t) => { page = elsewhere(g, t); page.say('theirs', { file: true }); if (first) first(g); } }), { g, t } = x;
    page.say('later'); await g.say(t, 'last'); if (closed) page.close(); await end(x);
    assert.deepStrictEqual([g.box(t), t.chips.map((c) => c.path), g.bubbles(t), t.busy], closed ? ['two\n\ntheirs\n\nlater\n\nlast', [page.file], ['go'], false] : ['two\n\nlast', [], ['go'], false], `${how} ${closed}`);
    if (!closed) assert.deepStrictEqual([page.back(), page.files(), page.order()[0]], [[{ kind: 'insert', text: 'theirs\n\nlater', back: [1, 2] }], [page.file], 'insert'], how);
  }

  // ---- what he takes back himself goes to the box of the page where he clicked, whoever wrote it (note 225)
  const CANCELS = { type: 'noteAction', action: CANCEL }, STOPS = { type: 'stop' }, PICKS = (id) => ({ type: 'setProfile', id }), CODEX = { type: 'switchVendor', kind: 'codex', profile: 'p-chatgpt' };
  /**
   * A tab that is on its way to another account (`where`, as moving has it), or waits for one ('a wait'), with a
   * message of each of its three pages (`on`): `two` of its own, `theirs` of k1, with a file and a picture, and `more`
   * of k3. `boxes`: what each page has back in its box, in that order: the words, the files, and which of its own
   * messages that ends, by their numbers. `bubbles`: the user's messages that each still shows.
   */
  const three = async (where) => {
    const waits = where === 'a wait', on = {}, x = await moving(waits ? 'asked' : where, { first: (g, t) => {
      Object.assign(on, { own: { clicks: (msg) => g.v.fire({ ...msg, sid: t.id }) }, k1: elsewhere(g, t), k3: elsewhere(g, t, null, 'k3') });
      on.k1.say('theirs', { file: true, images: [PIC] }); on.k3.say('more'); if (waits) g.mark('b', 'seven_day', MONDAY);
    } }), { g, t } = x, theirs = [on.k1, on.k3];
    if (waits) { await x.through(); assert.strictEqual(t.onward.state, 'waiting'); }
    const has = (page) => [page.back().map((ev) => ev.text).join(), page.files(), page.back().flatMap((ev) => ev.back || [])];
    const shows = (page) => { const gone = page.events().filter((ev) => ev.kind === 'unqueued').map((ev) => ev.qid); return page.lines().filter((ev) => !gone.includes(ev.qid)).map((ev) => ev.text); };
    return { ...x, on, boxes: () => [[g.box(t), t.chips.map((c) => c.path), []], ...theirs.map(has)], bubbles: () => [g.bubbles(t), ...theirs.map(shows)] };
  };
  const ALL = 'two\n\ntheirs\n\nmore', NOTHING = ['', [], []];
  for (const [how, where, act, to] of [
    // on the page that wrote one of them, on another that did, and on the tab's own
    ...['k1', 'k3', 'own'].flatMap((to) => [['Cancel', 'a wait', CANCELS], ['Stop', 'ending', STOPS], ['Stop', 'asked', STOPS]].map(([how, where, msg]) => [how, where, ({ on }) => on[to].clicks(msg), to])),
    // whatever else ends one: in the footer's list, and Stop by the keyboard, in the window of the page or in this one
    ...Object.entries({ Stop: STOPS, 'another account': PICKS('b'), 'New group…': { type: 'newGroup', name: 'mine', ids: ['a', 'c'] }, 'Continue in Codex': CODEX }).map(([how, msg]) => [how, 'a wait', ({ on }) => on.k3.clicks(msg), 'k3']),
    ['another account', 'ending', ({ on }) => on.k3.clicks(PICKS('c')), 'k3'],
    // a profile that he adds from that list, once the panel has it connected: in that page's window, or in this one
    ['a profile added', 'a wait', async ({ on }) => { on.k3.clicks({ type: 'addProfile' }); await settled(); on.k3.answers('c'); }, 'k3'],
    ['a profile added', 'a wait', ({ g, t }) => moveToAdded(g.m.perch, t.id, { id: 'c' }), 'own'],
    ['Stop by the keyboard', 'a wait', ({ on }) => on.k3.runs('stop'), 'k3'], ['Stop by the keyboard', 'a wait', ({ g }) => g.m.commands['perch.stop'](), 'own'],
    // and what ends it only once a model is picked, as a command has it
    ['Continue in Codex, picked', 'a wait', ({ g }) => { g.m.picks.push((i) => i.value === ''); return g.m.commands['perch.continueInCodex'](); }, 'own'],
    ['Continue in Codex, picked', 'a wait', ({ g, t }) => g.m.perch.continueIn('codex', { sid: t.id, model: '' }, g.m.perch.uiOf('k3')), 'k3'],
    // that page has gone by the time they come, as the conversation's file is read first: they go as by themselves
    ['Cancel', 'a wait', ({ on }) => { on.k3.clicks(CANCELS); on.k3.close(); }, 'none'], ['Stop', 'ending', ({ on }) => { on.k3.stop(); on.k3.close(); }, 'none'],
    // by itself, each goes to the page that wrote it, whatever he did in the chat last
    ['Remove Group', 'a wait', ({ g, on }) => { on.k3.clicks({ type: 'setIde', value: true }); g.host.remove('personal'); }, 'each'],
  ]) {
    const x = await three(where), { file } = x.on.k1; await act(x); await x.through();
    assert.deepStrictEqual([x.boxes(), x.bubbles(), x.g.lines(x.t).includes("A picture couldn't go back in the box: add it again.")], {
      own: [[[ALL, [file], []], NOTHING, NOTHING], [['go'], ['go'], ['go']], true],
      k1: [[NOTHING, [ALL, [file], [1]], NOTHING], [['go'], ['go'], ['go']], false],
      k3: [[NOTHING, NOTHING, [ALL, [file], [1]]], [['go'], ['go'], ['go']], true],
      none: [[['two\n\nmore', [], []], ['theirs', [file], [1]], NOTHING], [['go'], ['go'], ['go', 'two', 'theirs', 'more']], false],
      each: [[['two', [], []], ['theirs', [file], [1]], ['more', [], [1]]], [['go'], ['go'], ['go']], false],
    }[to], `${how}, ${where}, ${to}`);
  }
  // so with one whose turn hadn't come as he stopped the move, or the wait: it is back behind those that were kept
  for (const [where, to] of ['ending', 'a wait'].flatMap((x) => [[x, 'own'], [x, 'k1']])) {
    const waits = where === 'a wait'; let page; const { g, t, through } = await moving(waits ? 'asked' : where, { first: (g, t) => { page = elsewhere(g, t); page.say('theirs'); if (waits) g.mark('b', 'seven_day', MONDAY); } }), listed = gate(); if (waits) await through();
    t.wantsFileList = () => true; g.m.perch.codeIndex.files = () => listed.shut; assert.strictEqual(t.onward.state, waits ? 'waiting' : 'moving');
    page.say('slow', { file: true }); if (to === 'k1') page.stop(); else STOP(g, t); await through(); listed.open(null); await settled();
    assert.deepStrictEqual([g.box(t), t.chips.map((c) => c.path), page.back()], to === 'k1' ? ['', [], [{ kind: 'insert', text: 'two\n\ntheirs', back: [1] }, { kind: 'insert', text: 'slow', back: [2] }]] : ['two\n\ntheirs slow', [page.file], []], `${where} ${to}`);
    if (to === 'k1') assert.deepStrictEqual(page.files(), [page.file]); }
  // and with a wait that they began themselves, no account having room: no process was asked for them
  for (const to of ['own', 'k1']) {
    const g = await open({ labels: BOTH }), t = g.tab(), page = elsewhere(g, t); g.mark('a', 'five_hour', FOUR); g.mark('b', 'seven_day', MONDAY);
    page.say('theirs', { file: true }); await g.say(t, 'two'); await settled(); assert.deepStrictEqual([t.onward.state, g.runs(t)], ['waiting', []]);
    if (to === 'k1') page.clicks(CANCELS); else g.press(t, CANCEL); await settled();
    assert.deepStrictEqual([[g.box(t), t.chips.map((c) => c.path)], [page.back(), page.files()], g.bubbles(t)], to === 'k1' ? [['', []], [[{ kind: 'insert', text: 'theirs\n\ntwo', back: [1] }], [page.file]], []] : [['theirs\n\ntwo', [page.file]], [[], []], []], to); }

  // over a reload of the window they are that page's still, as the file says whose each is, or nothing, which is the
  // tab's own page's: the page goes on under its key, and has them back as the wait ends by itself. With no page there
  // by then they go to the tab's own box
  for (const there of [true, false]) {
    let was; const { g, t, through } = await moving('asked', { first: (g, t) => { was = elsewhere(g, t); was.say('theirs', { file: true }); g.mark('b', 'seven_day', MONDAY); } }); await through(); was.say('later'); await g.say(t, 'last');
    assert.deepStrictEqual(Store.load(waitsOf(g), t.id).messages.map((m) => m.composed.by), [undefined, 'k1#1', 'k1#2', undefined]);
    const { r, u } = await again(g, t), page = there ? elsewhere(r, u, was) : null, whose = (events) => events.filter((e) => e.kind === 'user').map((e) => [e.text, e.by]);
    for (const events of [r.events(u), ...(there ? [page.lines()] : [])]) assert.deepStrictEqual(whose(events), [['two', undefined], ['theirs', 'k1#1'], ['later', 'k1#2'], ['last', undefined]]);
    r.host.remove('personal'); await settled(); assert.deepStrictEqual([r.box(u), u.chips.map((c) => c.path)], there ? ['two\n\nlast', []] : ['two\n\ntheirs\n\nlater\n\nlast', [was.file]], String(there));
    if (there) assert.deepStrictEqual([page.back(), page.files()], [[{ kind: 'insert', text: 'theirs\n\nlater', back: [1, 2] }], [was.file]]); }
  // it can be back before the window has read what was said before, and shown them. Which of its messages those are is
  // told with the page, or it would take them for ones that it is through with; and of each, then, its line, or that a
  // turn has it. So where the wait was over, and only the file can say what became of them
  for (const cancelled of [false, true]) {
    let was; const { g, t, a, through } = await moving('asked', { first: (g, t) => { was = elsewhere(g, t); was.say('theirs'); was.say('more'); g.mark('b', 'seven_day', MONDAY); } }); await through(); was.say('later'); await g.say(t, 'last');
    if (cancelled) { t.holds = () => new Promise(() => {}); g.press(t, CANCEL); await settled(); } const theirs = [2, 3].map((i) => a.ids[i]); goes(g, t); g.store.holds.push(theirs[0]);
    const read = gate(), asked = gate(), opening = g.reload({ hold: read.shut, holdHolds: asked.shut }), r = await opening.first, u = r.same(t), page = elsewhere(r, u, was); assert.deepStrictEqual([page.waits, page.lines().map((e) => e.by)], [[1, 2, 3], []], String(cancelled));
    read.open(); await opening; asked.open(); await settled(); page.gone(); const { waits } = elsewhere(r, u, was);
    assert.deepStrictEqual([page.events().filter((e) => e.kind === 'dequeued').length, page.lines().map((e) => e.by), page.back(), waits], cancelled ? [1, [], [{ kind: 'insert', text: 'more\n\nlater', back: [2, 3] }], []] : [1, [undefined, 'k1#2', 'k1#3', undefined], [], []], String(cancelled)); }
  // with no other window there yet, as the first thing that this one does once it has started, they go to the tab's own
  // box. The page that comes then is told of none that waits, and of no line of them, and has nothing back
  { let was; const { g, t, a, through } = await moving('asked', { first: (g, t) => { was = elsewhere(g, t); was.say('theirs', { file: true }); was.say('more'); g.mark('b', 'seven_day', MONDAY); } }); await through(); was.say('later'); await g.say(t, 'last');
    t.holds = () => new Promise(() => {}); g.press(t, CANCEL); await settled(); goes(g, t); const r = await g.reload(), u = r.same(t); await settled(); const page = elsewhere(r, u, was);
    assert.deepStrictEqual([r.box(u), u.chips.map((c) => c.path), filed(r, u), page.waits, page.lines(), page.back(), page.files()], ['two\n\ntheirs\n\nmore\n\nlater\n\nlast', [was.file], false, [], [], [], []]); }
  // over by itself while the tab's own page isn't drawn, the file keeps what waits for it, and nothing of what that
  // page has back: after one more reload it isn't in the tab's box as well
  for (const closed of [false, true]) {
    const { g, t } = await waiting(), page = elsewhere(g, t); page.say('theirs', { file: true }); await settled(); g.m.perch.sidebar.ready = false; if (closed) page.close(); g.host.remove('personal'); await settled();
    assert.deepStrictEqual([page.back(), t.prefill, onDisk(g, t)], closed ? [[], 'two\n\ntheirs', [{ text: 'two\n\ntheirs', files: [page.file] }, []]] : [[{ kind: 'insert', text: 'theirs', back: [1] }], 'two', [{ text: 'two', files: [] }, []]]);
    const { r, u } = await again(g, t); assert.deepStrictEqual([r.box(u), u.chips.map((c) => c.path), filed(r, u)], closed ? ['two\n\ntheirs', [page.file], false] : ['two', [], false]); }

  // taken back with × on that page, whoever wrote it, as the turn moves: the page is told how that went once the file
  // has said it. On the tab's own the bubble goes, or is an ordinary one, as its turn has started
  for (const where of ['asked', 'ending']) for (const text of ['two', 'theirs']) for (const held of [3, 1]) {
    let page; const { g, t, through } = await moving(where, { first: (g, t, a) => { page = elsewhere(g, t); page.say('theirs'); g.store.holds = a.ids.slice(0, held); } });
    page.cross(qidOf(g, t, text)); await through(); assert.deepStrictEqual([told(g, t, text, page.events()), told(g, t, text)], held === 3 ? [['taken'], ['taken up']] : [['taken back'], ['put back']], `${where} ${text} ${held}`); }

  // pictures: that page has those of its messages till a turn begins with them. Of any other the tab says that they are
  // missed: its own page's, the turn's own message's, and all where he stopped it in another page, or that page is gone
  for (const [to, closed] of [['k1', false], ['own', false], ['k1', true]]) {
    const g = await open({ labels: BOTH }), t = g.tab(), page = elsewhere(g, t), over = gate(), pics = (n) => Array(n).fill(PIC), all = 'go\n\ntwo\n\nthree\n\nlate', there = to === 'k1' && !closed; page.say('go', { images: pics(3) }); page.say('two', { images: pics(4) }); await send(g, t, 'three', { images: pics(2) }); const a = g.agent(t);
    knobs.keepDone = over.shut; a.refuse(five, WORDS); await until(() => a.disposed); page.say('late', { images: pics(1) }); if (to === 'k1') page.stop(); else STOP(g, t); if (closed) page.close(); over.open(); await settled();
    assert.deepStrictEqual([g.box(t), page.back(), g.lines(t).pop()], [there ? '' : all, there ? [{ kind: 'insert', text: all, back: [1, 2, 3] }] : [], `${there ? 5 : 10} pictures couldn't go back in the box: add them again.`], `${to} ${closed}`); }

  // kept for another account and refused there, by its org: it goes again to the copy as it was, with what was in front
  // where it was written, never with what is here
  { const { g, t, through } = await moving('ending', { texts: [] }), page = elsewhere(g, t), HERE = { document: { uri: { scheme: 'file', fsPath: '/work/app/office.js' }, languageId: 'javascript', getText: () => '' } }; t.ide = true; g.m.ui.editor = HERE; page.say('theirs');
    await through(); await agents(g, t, 2); ends(g.agent(t), REFUSAL); await agents(g, t, 3); const sent = [CARRY, `theirs${THERE.block}`];
    assert.deepStrictEqual([g.runs(t).slice(1), page.lines().slice(1).map((ev) => [ev.text, ev.by, ev.tag])], [[['b', sent], ['b', sent]], [['theirs', 'k1#1', 'web.js']]]); }

  // ---- what came back to the tab's own box is on disk till its page has it (note 225). Once the window was opened
  // again that page isn't drawn till the user shows it, for days maybe, while a page of another window goes on with the
  // chat
  /** What stands in the tab's own box: the words its page was given, those that wait for that page, and the files. */
  const inBox = (g, t) => [g.box(t), t.prefill, t.chips.map((c) => c.path)];
  /** The tab's own page is drawn. */
  const draw = async (g) => { g.v.fire({ type: 'ready' }); await settled(); };
  /**
   * A tab that waited with the message `two` and the user's files `names`, till he stopped that in its own window, or
   * `end` did, its page not drawn: all is back in its own box. The first account has room again at 4 PM. `page`: k1, of
   * another window.
   */
  const undrawn = async ({ names = ['notes.txt', 'plan.txt'], end = ({ g, t }) => STOP(g, t) } = {}) => {
    const { g, t, a } = await start(), files = names.map((name) => path.join(g.m.home, name)); for (const f of files) fs.writeFileSync(f, 'notes');
    g.mark('b', 'seven_day', MONDAY); g.v.fire({ type: 'drop', sid: t.id, uris: files.map((f) => `file://${f}`) });
    await send(g, t, 'two', { chips: t.chips.map((c) => c.id) }); g.store.holds = [a.ids[0]];
    a.refuse(five, WORDS); await until(() => t.onward.state === 'waiting'); await settled();
    const x = { g, t, page: elsewhere(g, t), files }; g.m.perch.sidebar.ready = false; await end(x); await settled();
    return x;
  };
  /** On Monday evening, both accounts having room again, k1's message `one` is refused where it went: that agent. */
  const refusedAgain = async ({ g, t, page }) => {
    g.at(21, 5, 28); page.say('one'); await settled(); const was = g.agent(t);
    g.store.holds = [...g.store.holds, ...was.ids]; was.refuse({ ...five, ends: at(28, 23, 0) }, WORDS); return was;
  };

  // whatever goes on in the chat meanwhile, it is there after a restart, once
  for (const [what, act] of Object.entries({
    'nothing more': () => {},
    'a page of another window drawn': ({ page }) => page.draw(),
    '× on a queued message': async ({ g, page }) => { g.at(16, 5); page.say('one'); await settled(); page.say('more'); await settled(); page.cross(page.lines().pop().qid); },
    'a move': async (x) => { const was = await refusedAgain(x); await until(() => x.g.agent(x.t) !== was); },
    'a move given up': async (x) => { const over = gate(); knobs.keepDone = over.shut; const was = await refusedAgain(x); await until(() => was.disposed); x.page.stop(); over.open(); },
    'a message too late for a move that was over by itself': ({ t }) => { t.onward.givenUp = null; t.onward.late({ text: 'late', images: [], chips: [], by: 'k1#9' }); },
    'a wait': ({ page }) => page.say('one'),
  })) {
    const x = await undrawn(), { g, t, files } = x, queued = what === 'a wait' ? ['one'] : []; await act(x); await settled();
    const disk = onDisk(g, t), { r, u } = await again(g, t);
    assert.deepStrictEqual([inBox(r, u), u.onward.state, u.queue.map((m) => m.composed.text), disk, onDisk(r, u)],
      [['two', '', files], queued.length ? 'waiting' : '', queued, [{ text: 'two', files }, queued], [undefined, queued]], what);
  }
  // so after restart after restart, that page never drawn, with files and without. Once it is drawn it has them, and no
  // later one brings them again
  for (const names of [undefined, []]) {
    let { g, t, files } = await undrawn({ names });
    for (const n of [1, 2]) {
      const { r, u } = await again(g, t, { drawn: false }); [g, t] = [r, u];
      assert.deepStrictEqual([inBox(g, t), onDisk(g, t)], [['', 'two', files], [{ text: 'two', files }, []]], `restart ${n}`);
    }
    await draw(g); assert.deepStrictEqual([inBox(g, t), onDisk(g, t)], [['two', '', files], [undefined, []]]);
    const { r, u } = await again(g, t); assert.deepStrictEqual(inBox(r, u), ['', '', []]);
  }
  // it is drawn behind the chat that he types in, say: they leave the keyboard there (`back`), before a restart and
  // after one. A tab that a click shows has it
  for (const restarted of [false, true]) for (const shown of [false, true]) {
    let { g, t } = await undrawn(); if (restarted) { const { r, u } = await again(g, t, { drawn: false }); [g, t] = [r, u]; } if (shown) g.m.perch.focusTab(t);
    const drawn = async () => { await draw(g); return g.events(t).filter((e) => e.kind === 'fill' || e.kind === 'caret'); };
    assert.deepStrictEqual([await drawn(), await drawn()], [[{ kind: 'fill', text: 'two', ...(shown ? {} : { back: [] }) }], []], `${restarted} ${shown}`);
  }
  // the file stays as long as they wait, however long that is, and goes a minute after
  await minutes(async ({ pass }) => {
    const { g, t, files } = await undrawn(); await pass(); assert.deepStrictEqual(onDisk(g, t), [{ text: 'two', files }, []]);
    await draw(g); assert.deepStrictEqual(onDisk(g, t), [undefined, []]); await pass(); assert.strictEqual(exists(g, t), false);
  });
  // what comes back there later is behind them, with no wait or move too
  {
    const { g, t, page, files } = await undrawn(); g.at(16, 5); page.say('one'); await settled(); page.close();
    g.agent(t).emit({ kind: 'loginFailed', text: 'Failed to authenticate: The login was revoked' });
    assert.deepStrictEqual([inBox(g, t), onDisk(g, t)], [['', 'two one', files], [{ text: 'two one', files }, []]]);
    const { r, u } = await again(g, t); assert.deepStrictEqual(inBox(r, u), ['two one', '', files]);
  }
  // a file alone waits there as words do: till the page is drawn, or that file is no more
  for (const gone of [false, true]) {
    const { g, t } = await outAll(['one']), page = elsewhere(g, t); page.say('', { file: true }); CROSS(g, t, 'one'); await settled();
    g.m.perch.sidebar.ready = false; page.close(); STOP(g, t); await settled(); const { r, u } = await again(g, t, { drawn: false });
    for (const x of [[g, t], [r, u]]) assert.deepStrictEqual([inBox(...x), onDisk(...x)], [['', '', [page.file]], [{ text: '', files: [page.file] }, []]]);
    if (gone) fs.rmSync(page.file); const two = await again(r, u, { drawn: !gone });
    assert.deepStrictEqual([inBox(two.r, two.u), onDisk(two.r, two.u)], [['', '', gone ? [] : [page.file]], [undefined, []]], String(gone));
  }
  // with messages that are still asked for in the same file: all that no conversation has is back, in the order it was
  {
    const { g, t, page, files } = await undrawn(); g.at(16, 5); page.say('one'); await settled(); page.say('more'); await settled();
    const { ids } = g.agent(t); t.holds = () => new Promise(() => {}); g.agent(t).refuse({ ...five, ends: EIGHT }, WORDS); await until(() => t.onward.state === 'waiting');
    page.stop(); page.close(); await settled(); assert.deepStrictEqual(onDisk(g, t), [{ text: 'two', files }, ['one', 'more']]);
    g.store.holds = ids.slice(0, -1); const { r, u } = await again(g, t); assert.deepStrictEqual([inBox(r, u), onDisk(r, u)], [['two more', '', files], [undefined, []]]);
  }
  // one that went there as the page that wrote it was away stays, though that page is back by now, under its key, and
  // has had another back since, of a turn that no account could go on with
  {
    const { g, t } = await waiting(), was = elsewhere(g, t); was.say('theirs', { file: true }); await settled(); g.m.perch.sidebar.ready = false; was.close(); STOP(g, t); await settled();
    const page = elsewhere(g, t, was); g.at(21, 5, 28); page.say('one'); page.say('more'); await settled(); const [[on]] = g.runs(t).slice(-1);
    g.agent(t).refuse(LACKS, WORDS); g.signOut(on === 'a' ? 'b' : 'a'); await settled(); assert.deepStrictEqual([page.back().map((ev) => ev.text), t.onward.state], [['more'], '']);
    const { r, u } = await again(g, t); assert.deepStrictEqual(inBox(r, u), ['two\n\ntheirs', '', [was.file]]);
  }
  // the window gone between any two writes as a wait ends there with two messages, one that came too late settled
  // behind them: each is in the box once
  {
    let shots; const { g, t, files } = await undrawn({ end: async ({ g, t }) => { await g.say(t, 'three'); await settled(); shots = await written(g, t, () => { STOP(g, t); t.onward.late({ text: 'late', images: [], chips: [] }); }); } }); goes(g, t);
    const has = shots.map(({ file }) => JSON.parse(file)); assert.ok(has.some((x) => x.box && x.messages.length) && has.some((x) => !x.box), 'both ways in the file');
    for (const [i, shot] of shots.entries()) {
      const { r, u } = await from(g, t, shot), [text, waits, paths] = inBox(r, u);
      assert.deepStrictEqual([text.split(/\s+/), waits, paths], [['two', 'three', ...(/\blate\b/.test(shot.file) ? ['late'] : [])], '', files], `write ${i + 1} of ${shots.length}`);
    }
  }
  // the TL;DR that is to go with the words goes with them still; and the file says when the wait began that they are of
  {
    const g = await open({ labels: BOTH }), t = g.tab(); g.mark('a', 'five_hour', FOUR); g.mark('b', 'seven_day', MONDAY); g.m.perch.showTldr(t, TLDR);
    await g.say(t, 'one'); g.at(15, 58); g.m.perch.sidebar.ready = false; STOP(g, t); await settled(); assert.strictEqual(Store.load(waitsOf(g), t.id).since, at(24, 15, 54));
    const { r, u } = await again(g, t); assert.deepStrictEqual([inBox(r, u), u.tldr && u.tldr.lines], [['one', '', []], TLDR.lines]);
  }
  // the file of a version before this one has such words among its messages, and is read as ever; so is one whose `box`
  // is none (waitStore.test.js has the others)
  for (const box of [undefined, { text: 'x', files: [1] }]) {
    const { g, t, files } = await undrawn(); goes(g, t);
    const composed = { text: 'two', images: [], chips: files.map((file, i) => ({ id: `c${i}`, path: file, dir: false })), body: 'two', tag: '', files: [], front: null, own: false };
    fs.writeFileSync(fileOf(g, t), JSON.stringify({ since: 1, over: true, conversations: [t.agentSessionId], messages: [{ qid: 'q1', composed }], box }));
    const r = await g.reload(), u = r.same(t); await settled(); assert.deepStrictEqual(inBox(r, u), ['two', '', files], JSON.stringify(box));
  }
  // the tab closed, what waited for its page goes with it, though the window opens with a state that has the tab yet
  await minutes(async ({ pass }) => { const { g, t } = await undrawn(); CLOSE(g, t); await settled(); assert.deepStrictEqual(onDisk(g, t), [undefined, []]); await pass(); assert.strictEqual(exists(g, t), false); });
  {
    const { g, t } = await undrawn(), state = g.m.memento.get(STATE); CLOSE(g, t); await settled(); goes(g, t);
    const { r, u } = await from(g, t, { file: fs.readFileSync(fileOf(g, t), 'utf8'), state }); assert.deepStrictEqual(inBox(r, u), ['', '', []]);
  }
  // they are in the box before the window that opens is set up, and it draws its tabs only once it is
  {
    const { GroupHost } = require('../src/groupHost'), { view } = GroupHost.prototype, ready = [], { g, t, files } = await undrawn();
    GroupHost.prototype.view = function (...a) { ready.push(!!this.perch.profilesReady); return view.apply(this, a); };
    try { const { r, u } = await again(g, t); assert.deepStrictEqual([inBox(r, u), new Set(ready)], [['two', '', files], new Set([true])]); } finally { GroupHost.prototype.view = view; }
  }
  // a page that is drawn again, with nothing that waits for it, writes nothing; and that something waits there again is
  // in the output, without its words
  { const { g, t } = await waiting(); await settled(); assert.deepStrictEqual(await written(g, t, () => draw(g)), []); }
  { const { g, t } = await undrawn(), { r, u } = await again(g, t); assert.deepStrictEqual(r.m.ui.traces.flatMap((l) => l.split(`tab ${u.id.slice(0, 8)}: `).slice(1)), ['what no page had taken is in its box again', '0 messages of a wait that is over go in the box']); }

  // ---- Claude Code's own wait at a limit is off in a tab that follows a group, and in no other
  { const waits = []; for (const [labels, alone] of [[BOTH, false], [BOTH, true], [{}, false]]) { const g = await open({ labels }), t = g.tab(); t.alone = alone; await g.say(t, 'go'); waits.push(!!g.agent(t).o.noLimitWait); }
    assert.deepStrictEqual(waits, [true, false, false]); }

  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
  console.log('GROUPS CARRY ON OK');
})().catch((e) => { console.error('GROUPS CARRY ON FAILED:', e.stack || e.message); process.exit(1); });
