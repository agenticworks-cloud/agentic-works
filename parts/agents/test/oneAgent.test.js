'use strict';
// Never two agents on one conversation, whichever of two windows it is open in (note 225): what a window claims, and
// when it gives that back; what becomes of a chat whose conversation another window has. What takes both windows is
// checked over real ones, each a process of its own (twoWindows.js); the rest in this process, where another window is
// its claims alone. No model calls: the agents are fakes.
// a run that stops before it prints 'ONE AGENT OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { shortTmp } = require('./shortTmp');
// a HOME of its own before anything is required, no folder of a developer's, and never the real windows' sockets
process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-one-agent-'));
for (const k of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'AGENTIC_WORKS_USAGE_DIR', 'AGENTIC_WORKS_LIMITS_DIR', 'AWS_PROFILE', 'AWS_REGION']) delete process.env[k];
const SOCKETS = shortTmp('aw-oa-');
process.env.AW_WINDOWS_DIR = path.join(SOCKETS, 'w');
process.on('exit', () => fs.rmSync(SOCKETS, { recursive: true, force: true }));
process.env.PERCH_RESTORE_GRACE_MS = '40';   // the wait for VS Code to bring back editor tabs, shortened
process.env.PERCH_UNLOCK_DELAY_MS = '5';     // and the wait before a group that a chat's tab has left is unlocked
const { alone, row } = require('./aloneWindow');
const { open, closeAll, at, until, PROFILES, newHome } = require('./groupWindow');
const { fakeView, flush, knobs } = require('./stubs');
const { twoWindows } = require('./twoWindows');
const { createChatClaims } = require('../src/chatClaims');
const { handoffFile } = require('../src/handoff');
const { claim, heldIn, publishOpen } = require('../src/itemChats');
const { LastRead } = require('../src/lastRead');
const { GONE_MS } = require('../src/sharedTabs');
const Topic = require('../src/topic');

const same = assert.deepStrictEqual;

const windows = [];   // those of the check that runs, in this process (here)
/** One check, by its name, which a failure is told with. */
async function check(name, run) {
  try { await run(); } catch (e) { throw Object.assign(e, { check: name }); }
  for (const perch of windows.splice(0)) if (!perch.closing) perch.dispose();
}
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });
/** Asks again until `look` finds what it wants, for ten seconds at most. */
async function soon(look) {
  for (const end = Date.now() + 10000; ; await pause(5)) try { return await look(); } catch (e) { if (Date.now() > end) throw e; }
}

/** The claims there, as their files have them: { 'claude:<id>': [pid, sid] }. `dir` is the Claude folder. */
function claimsIn(dir) {
  const at = path.join(dir, 'agentic-works', 'chat-claims'), files = fs.existsSync(at) ? fs.readdirSync(at) : [];
  same(files.filter((f) => !/^[0-9a-f]{24}$/.test(f)), [], 'no lock is left');
  return Object.fromEntries(files.map((f) => JSON.parse(fs.readFileSync(path.join(at, f), 'utf8'))).map((c) => [`${c.kind}:${c.session}`, [c.pid, c.sid]]).sort());
}

/**
 * This window alone, with a folder for what windows keep beside Claude Code's projects. `claims()` are those there,
 * each by the tab that has it. `their` is another window's claims, works (browser)'s, which runs in the process that
 * began this test; it isn't joined to this one, unless a test says so. `tab(kind, id)` is a tab on a conversation that
 * is on record; its page is there.
 */
async function here(options) {
  const claudeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-claude-')), a = await alone({ meter: { claudeDir }, ...options }), { perch, ui } = a;
  windows.push(perch);
  const their = createChatClaims({ dir: path.join(claudeDir, 'agentic-works', 'chat-claims'), me: { pid: process.ppid, window: 'works', how: 'browser' } });
  const claims = () => Object.fromEntries(Object.entries(claimsIn(claudeDir)).map(([id, [pid, sid]]) => [id, pid === process.pid ? sid : 'theirs']));
  function opened(s) {
    const panel = ui.panels.at(-1); panel.fire({ type: 'ready' }); panel.fire({ type: 'frame', focused: 1 }); panel.got.length = 0;
    return Object.assign(s, { panel });
  }
  const tab = (kind = 'claude', id = 'on-record') => opened(perch.sessionTab(kind, id, { title: 'Release notes', location: 'editor' }).s);
  const chat = (kind = 'claude', name = 'Release notes') => opened(perch.addSession(kind, { name, location: 'editor' }));
  return { ...a, their, claims, tab, chat, claudeDir };
}
/** What was put in the box of its page since: the words, in order. */
const boxed = ({ panel }) => panel.got.filter((m) => m.type === 'event' && ['insert', 'line', 'append', 'fill'].includes(m.ev.kind)).map((m) => m.ev.text);
/** And the pictures. */
const shots = ({ panel }) => panel.got.flatMap((m) => m.takeBox?.shots || []);
const PIC = { mime: 'image/png', data: 'iVBORw0KGgo=', thumb: 'data:image/jpeg;base64,/9j/4AAQ' }, BACK = { ...PIC, name: 'image' };
/** What the chat says in notes that warn. */
const warned = (s) => s.history.filter((h) => h.kind === 'note' && h.level === 'warn').map((h) => h.text);
const sentTo = (s) => (s.agent ? s.agent.sent.map(String) : null);
const THEIRS = 'This chat is running in works (browser).', TASKS = [{ id: 'bg-1', description: 'npm test' }];

// ---- what a window claims, and when it gives it back

async function whatIsClaimed() {
  await check('a chat that is new, from its first message to its end', async () => {
    const { perch, chat, claims } = await here(), s = chat();
    same(claims(), {}, 'it has no conversation yet');
    s.send('one'); await flush(); const id = `claude:${s.agentSessionId}`; same(claims(), { [id]: s.id });
    // nothing that is done with the tab changes that
    perch.setTitle(s, 'Notes of 1.2'); perch.move(s.id, 'sidebar'); perch.move(s.id, 'editor'); same(claims(), { [id]: s.id });
    // on the other vendor it can come back to the one before, so it has both
    s.switchVendor('codex', {}); same(claims(), { [id]: s.id }); s.send('two'); await flush();
    const both = { [id]: s.id, [`codex:${s.agentSessionId}`]: s.id }; same(claims(), both);
    s.switchVendor('claude', {}); s.send('three'); await flush(); same(claims(), both); same(`claude:${s.agentSessionId}`, id);
    perch.closeSession(s.id); await flush(); same(claims(), {});
  });

  await check('one on record, with its first message', async () => {
    const { perch, tab, claims } = await here(), s = tab(), other = tab('codex', 'thread');
    same(claims(), {}, 'to look at it needs none');
    s.send('one'); await flush(); same(claims(), { 'claude:on-record': s.id });
    other.send('one'); await flush(); same(claims(), { 'claude:on-record': s.id, 'codex:thread': other.id });
    perch.dispose(); same(claims(), {}, 'the window goes');
  });

  // as long as its process may write to the conversation, that is no other window's: nor while one may that was let go
  // just before
  for (const [name, before] of [['a tab that closes', () => {}], ['one that closes right after a restart', (s) => s.restart()]]) await check(`${name} gives it back once its process has gone`, async () => {
    const { perch, tab, claims } = await here(), s = tab(); s.send('one'); await flush();
    let gone; knobs.keepDone = new Promise((r) => { gone = r; });
    try { before(s); perch.closeSession(s.id); await flush(); same(claims(), { 'claude:on-record': s.id }); gone(); await flush(); same(claims(), {}); } finally { delete knobs.keepDone; }
  });

  await check('after a /clear, the new one alone', async () => {
    const { tab, claims } = await here(), first = tab('codex', 'thread'), s = tab(); for (const x of [first, s]) x.send('one'); await flush();
    s.agent.cleared('after'); same(claims(), { 'claude:after': s.id, 'codex:thread': first.id });
  });

  // another account's organization refuses the conversation, so the tab goes on in a copy (note 230)
  await check('one gone on in a copy, both', async () => {
    const { tab, claims } = await here(), s = tab(); s.send('one'); await flush();
    s.restart(); s.goOnInCopy(); s.send('two'); await flush();
    const copy = s.agentSessionId, both = { 'claude:on-record': s.id, [`claude:${copy}`]: s.id }; assert.notStrictEqual(copy, 'on-record'); same(claims(), both);
    s.agent.finish(); s.leaveCopy({ of: 'on-record' }); same(claims(), { 'claude:on-record': s.id }, 'the copy was refused too');
  });

  // ⑂ on an answer: the copy is the new tab's, and what it was made of stays whose it is
  await check('a fork, its own copy', async () => {
    const { perch, their, tab, claims, m } = await here(), s = tab(); their.take({ kind: 'claude', id: 'on-record', sid: 't1' });
    await perch.forkAt(s.id, 'on-record', 'last-1'); await flush(); const fork = perch.sessions.at(-1); same([fork.agentSessionId, m.store.forked.length], ['on-record-fork', 1]);
    same(claims(), { 'claude:on-record': 'theirs' }); fork.send('one'); await flush(); same(claims(), { 'claude:on-record': 'theirs', 'claude:on-record-fork': fork.id }); same(sentTo(fork), ['one']);
  });
}

/** With the strip's button, a shared tab gives way to one of this window's own, in which an agent may run. */
async function openedHere() {
  /** A shared tab whose window went three minutes ago; and a press on the strip's button, with "two" in the box. */
  async function lost() {
    const a = await here({ at: Date.now() }), o = joins(a), { page } = a.opens(o, 't1'); a.goes(o, { dead: true }); await a.later(GONE_MS);
    const press = async (did) => { page.got.length = 0; page.fire({ type: 'frame', did }); for (let i = 0; i < 3; i++) await flush(); const ask = page.got.find((m) => 'giveBox' in m); if (ask) page.fire({ type: 'frame', box: { id: ask.giveBox, text: 'two', shots: [], files: [] } }); };
    return { ...a, page, press };
  }
  await check('Open It Here claims it as it opens', async () => {
    const { perch, their, claims, ui, page, press } = await lost(); their.take({ kind: 'claude', id: 'on-record', sid: 't1' });
    await press('openHere'); same([perch.sessions, page.disposed, ui.warnings], [[], false, [THEIRS]]); same(claims(), { 'claude:on-record': 'theirs' });
    their.drop('t1'); await press('openHere'); const [s] = perch.sessions; same([page.disposed, s.agent, s.prefill, s.anyway], [true, null, 'two', false]); same(claims(), { 'claude:on-record': s.id });
  });
  await check('one that a chat here has already isn\'t claimed by that', async () => {
    const { tab, claims, page, press } = await lost(); tab(); await press('openHere'); same([page.disposed, claims()], [true, {}]);
  });
  await check('Open Here Too goes past the claim', async () => {
    const { perch, their, claims, ui, page, press, later } = await lost(); their.take({ kind: 'claude', id: 'on-record', sid: 't1' }); publishOpen(perch.openTabsDir(), { pid: process.ppid, window: 'works', how: 'browser', sessions: ['on-record'], codex: [], tabs: [], claims: true, sharing: false });
    await later(); ui.answers.push('Open Here Too'); await press('openHereToo'); same([perch.sessions.map((s) => s.anyway), page.disposed], [[true], true]); same(claims(), { 'claude:on-record': 'theirs' });
    const [s] = perch.sessions; s.send('two'); await flush(); same([sentTo(s), claims(), ui.warnings.length], [['two'], { 'claude:on-record': 'theirs' }, 1]);
  });
}

// ---- the ways an agent starts, with the conversation another window's

async function theWays() {
  for (const kind of ['claude', 'codex']) {
    await check(`a message in a ${kind} tab`, async () => {
      const { their, tab, claims, claudeDir } = await here(), s = tab(kind), file = path.join(claudeDir, 'notes.md'); fs.writeFileSync(file, 'x');
      their.take({ kind, id: 'on-record', sid: 't1' }); s.addChips([file]); const [chip] = s.chips;
      s.panel.fire({ type: 'send', sid: s.id, text: 'two', images: [PIC], chips: [chip.id] }); await flush();
      same([s.agent, s.busy, boxed(s), shots(s), s.chips.map((c) => c.path), warned(s)], [null, false, ['two'], [BACK], [file], [THEIRS]]); same(claims(), { [`${kind}:on-record`]: 'theirs' });
      // it goes as soon as that window has given the conversation back
      their.drop('t1'); s.send('two'); await flush(); same(sentTo(s), ['two']); same(claims(), { [`${kind}:on-record`]: s.id }); same(warned(s), [THEIRS]);
    });
  }

  // the claim is lost to another window while the tab's own agent is there still, as after the computer has slept
  await check('a message where an agent runs already', async () => {
    const { perch, their, tab, claims } = await here(), s = tab(); s.send('one'); await flush(); const { agent } = s;
    takenBy(their, perch); s.send('two'); await flush();
    same([s.agent, agent.disposed, agent.sent.map(String), boxed(s), warned(s)], [null, true, ['one'], ['two'], [THEIRS]]); same(claims(), { 'claude:on-record': 'theirs' });
  });

  // of a turn that runs just then the conversation may have a message, or not: only what it lacks comes back
  await check('and in the middle of a turn', async () => {
    const { perch, their, tab, m } = await here(), s = tab(); s.send('hold on'); await flush(); s.send('two'); s.send('three'); await flush(); const { agent } = s;
    m.store.holds = agent.ids.slice(0, 2); takenBy(their, perch); s.send('four'); await flush(); await soon(async () => same(boxed(s), ['four', 'three']));
    same([s.agent, s.busy, agent.disposed, warned(s)], [null, false, true, [THEIRS]]); same(m.store.holdsAsked.map(([id]) => id), ['on-record']);
  });

  await check('the next queued Codex turn', async () => {
    const { perch, their, tab } = await here(), s = tab('codex'); s.send('hold on'); await flush(); s.send('two', [PIC]); s.send('three', [PIC]); await flush(); const { agent } = s;
    takenBy(their, perch, 'codex'); agent.finish(); await flush();
    same([s.agent, s.busy, agent.sent.map(String), s.queue.length, boxed(s), shots(s), warned(s)], [null, false, ['hold on'], 0, ['two\n\nthree'], [BACK, BACK], [THEIRS]]);
  });

  // in the side bar a page has one box: the pictures of a chat that isn't in front there wait until it is
  await check('its pictures, in the side bar', async () => {
    const { perch, their, m } = await here(), v = fakeView(); m.registered['perch.main'].resolveWebviewView(v.view); v.fire({ type: 'ready' }); their.take({ kind: 'claude', id: 'on-record', sid: 't1' });
    const { s } = perch.sessionTab('claude', 'on-record', { title: 'Release notes', location: 'sidebar' }), of = { panel: v }; s.send('', [PIC]); await flush(); same(shots(of), [BACK]);
    const other = perch.addSession('claude', { location: 'sidebar' }); v.got.length = 0; s.send('', [PIC]); await flush(); same(shots(of), []);
    perch.closeSession(other.id); same(shots(of), [BACK]); assert.ok(v.got.findIndex((x) => x.active === s.id) < v.got.findIndex((x) => x.takeBox), 'once it is in front');
    perch.sendTabs(); same(v.got.filter((x) => x.takeBox).length, 1);
  });

  // a page in another window has its own pictures still, and gets the message back by its number
  await check('one that a page in another window wrote', async () => {
    const { perch, their, tab } = await here(), s = tab(), guest = { pid: 99, window: 'api', how: 'desktop', sent: [], send(msg) { guest.sent.push(msg); return true; } }, say = (msg) => perch.guests.said(guest, msg);
    their.take({ kind: 'claude', id: 'on-record', sid: 't1' });
    say({ t: 'open', page: null, next: 'k1', chat: s.id, have: null, puts: 0, csp: 'x', base: 'https://page.example', remotes: [], seen: { visible: true, active: true } }); say({ t: 'say', page: 'k1', msg: { type: 'ready' } }); guest.sent.length = 0;
    say({ t: 'say', page: 'k1', msg: { type: 'send', sid: s.id, text: 'two', images: [PIC], n: 1 }, front: null }); await flush();
    const events = guest.sent.map(({ msg }) => msg).filter((msg) => msg?.type === 'event').map(({ ev }) => ev);
    same(events.filter((ev) => ev.kind === 'insert'), [{ kind: 'insert', text: 'two', back: [1] }]); same(events.filter((ev) => ev.level === 'warn').map((ev) => ev.text), [THEIRS]);
    same([boxed(s), shots(s), warned(s)], [[], [], [THEIRS]]);
  });

  // no message goes with it, so there is none to say anything of: the next one does
  await check('a skill pack switched', async () => {
    const { perch, their, tab } = await here(), s = tab(); s.send('one'); await flush(); takenBy(their, perch);
    s.setPack('superpowers'); await flush(); same([s.agent, warned(s)], [null, []]);
    s.send('two'); await flush(); same([s.agent, boxed(s), warned(s)], [null, ['two'], [THEIRS]]);
  });

  await check('any other', async () => {
    const { their, tab, chat } = await here(), s = tab(); their.take({ kind: 'claude', id: 'on-record', sid: 't1' });
    same([s.ensureAgent(), s.agent, warned(s)], [null, null, [THEIRS]]); assert.ok(chat().ensureAgent(), 'a new chat has no conversation to claim');
  });

  await check('a message asks once, and a new chat as its conversation begins', async () => {
    const { perch, tab, chat } = await here(), s = tab(), other = chat(), { take } = perch.chatClaims, asked = []; perch.chatClaims.take = (x) => { asked.push(x.id); return take(x); };
    s.send('one'); await flush(); s.send('two'); await flush(); same([sentTo(s), asked.splice(0)], [['one', 'two'], ['on-record', 'on-record']]);
    other.send('one'); await flush(); same([sentTo(other), asked], [['one'], [other.agentSessionId]]);
  });
  // each window writes its claims anew every minute. One of ten minutes ago is of a window that has gone, whose number
  // is another program's by now; but not where this one is joined to that window
  await check('where the claim there has grown old', async () => {
    for (const joined of [false, true]) {
      const a = await here(), s = a.tab(); a.their.take({ kind: 'claude', id: 'on-record', sid: 't1' }); if (joined) joins(a);
      a.perch.now = () => Date.now() + 11 * 60000; s.send('two'); await flush(); same([sentTo(s), warned(s)], joined ? [null, [THEIRS]] : [['two'], []], `joined: ${joined}`);
    }
  });
  // a chat goes on then as it did before there were claims
  await check('where no claim can be written', async () => {
    const { perch, ui, tab } = await here(), s = tab(), dir = perch.chatClaimsDir(); fs.mkdirSync(path.dirname(dir), { recursive: true }); fs.writeFileSync(dir, 'x');
    s.send('one'); await flush(); s.send('two'); await flush(); same([sentTo(s), warned(s), ui.traces.filter((l) => l.includes("chat claims: can't write in")).length], [['one', 'two'], [], 1]);
  });
}

/** The conversation is that other window's from now on, as where this one's claim grew old while the computer slept. */
function takenBy(their, perch, kind = 'claude') {
  for (const f of fs.readdirSync(perch.chatClaimsDir())) fs.unlinkSync(path.join(perch.chatClaimsDir(), f));
  assert.ok(their.take({ kind, id: 'on-record', sid: 't1' }).ours);
}

/** A chat that goes on by itself with another of the user's accounts (note 232), its conversation another window's by
 *  then. The messages that were to go along are in the box again, with the note. */
async function anotherAccount() {
  const five = { of: 'limit', limit: 'five_hour', model: '', ends: at(24, 16, 0), code: '' }, WORDS = "You've hit your 5-hour limit";
  /** A window with a turn that runs on the first of two accounts, and one message behind it. The conversation has the
   *  turn's own message. `out`: the second account has no room. `takes()`: it is that other window's from now on, and
   *  `took()`: it was, and that window had a turn in it. */
  async function start({ out } = {}) {
    const g = await open({ labels: { a: 'personal', b: 'personal' } }), { perch } = g.m, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-claims-'));
    if (out) g.mark('b', 'five_hour', at(24, 17, 0));
    const claims = (pid, how) => createChatClaims({ dir, me: { pid, window: 'works', how } }), their = claims(process.ppid, 'browser'); perch.chatClaims = claims(process.pid, 'desktop');
    const t = g.tab(); await g.say(t, 'go'); await g.say(t, 'two'); const a = g.agent(t); g.store.holds = [a.ids[0]];
    const takes = () => { fs.readdirSync(dir).forEach((f) => fs.unlinkSync(path.join(dir, f))); assert.ok(their.take({ kind: 'claude', id: t.agentSessionId, sid: 't1' }).ours); };
    const took = () => { takes(); fs.appendFileSync(path.join(knobs.records, `${t.agentSessionId}.jsonl`), ['theirs'].map((text) => `${JSON.stringify({ kind: 'user', text, queued: false })}\n`).join('')); their.drop('t1'); };
    return { g, t, a, their, takes, took, drops: () => their.drop('t1') };
  }
  /** What is left of it here: its agents since, whether it works or waits, its box, and what it says last. */
  const left = ({ g, t }) => ({ runs: g.runs(t).length, agent: t.agent, busy: t.busy, state: t.onward.state, box: g.box(t), last: g.lines(t).at(-1) });
  const LEFT = { runs: 1, agent: null, busy: false, state: '', box: 'two', last: THEIRS };
  knobs.hold = true; knobs.results = true;
  try {
    await check('in the middle of a turn', async () => {
      const x = await start(); x.takes(); x.a.refuse(five, WORDS);
      await soon(async () => same(left(x), LEFT)); assert.ok(x.a.disposed);
    });
    // the process that ran at the limit stays while every account is out, and would go on with the first that is back
    await check('at the end of a wait, in the process that stayed', async () => {
      const x = await start({ out: true }); x.a.refuse(five, WORDS); await until(() => x.t.onward.state === 'waiting'); assert.ok(x.t.agent === x.a && !x.a.disposed);
      x.takes(); x.g.at(16, 1); await soon(async () => same(left(x), LEFT)); assert.ok(x.a.disposed);
    });
    // what is found meanwhile ends that process, and no wait: its messages are kept as they were
    await check('while it waits', async () => {
      const x = await start({ out: true }), { g, t } = x; x.a.refuse(five, WORDS); await until(() => t.onward.state === 'waiting');
      x.takes(); g.m.perch.publishOpen(true); await flush(); same([t.agent, x.a.disposed, t.onward.state, g.box(t), g.lines(t).at(-1)], [null, true, 'waiting', '', THEIRS]);
      g.at(16, 1); await soon(async () => same(left(x), LEFT));
    });
    // he is told there of the work that ends with that process, not again as the wait ends; Claude is, if it goes on
    await check('while it waits, with work in the background', async () => {
      const GOES = ({ g }) => g.at(16, 1), CANCEL = ({ t }) => t.onward.cancel(), GIVEN = (x) => { x.drops(); GOES(x); };
      for (const [ends, runs] of [[GOES, 1], [CANCEL, 1], [GIVEN, 2]]) {
        const x = await start({ out: true }), { g, t, a } = x; a.emit({ kind: 'background', tasks: TASKS }); a.refuse(five, WORDS); await until(() => t.onward.state === 'waiting');
        x.takes(); g.m.perch.publishOpen(true); await flush(); ends(x); await soon(async () => same([t.onward.state, g.runs(t).length], ['', runs]));
        same(g.lines(t).filter((l) => l.includes('in the background')), ['The work this chat left running in the background was ended.']); if (runs > 1) assert.match(g.runs(t)[1][1][0], / in the background /);
      }
    });
    // a wait goes on by itself, so it is begun as a turn is, with the claim: he is told at once, not as the wait ends
    await check('a message that would begin a wait', async () => {
      const x = await start(), { g, t, a } = x; a.finish(); a.finish(); await until(() => !t.busy); for (const id of ['a', 'b']) g.mark(id, 'five_hour', at(24, 16, 0)); x.takes();
      await g.say(t, 'three'); same(left(x), { ...LEFT, box: 'three' }); assert.ok(!fs.existsSync(path.join(g.m.perch.waitsDir, `${t.id}.json`)));
      x.drops(); await g.say(t, 'three'); same([t.onward.state, x.their.holder('claude', t.agentSessionId)?.pid], ['waiting', process.pid]);
    });
    // another window of the same saved state goes on with it (letsGo): then that process ends with the wait here, but
    // not in a turn that it began by itself, of which the tab shows nothing yet
    await check('while it waits, for that window to go on', async () => {
      const x = await start({ out: true }), { g, t, a } = x, idle = () => until(() => t.onward.state === 'waiting' && !t.onward.wait.turn && !t.onward.wait.reading), rests = () => t.rests(g.now() + 1, true);
      a.refuse(five, WORDS); await idle(); same([rests(), t.rests(g.now(), true)], [true, false]); a.emit({ kind: 'busy', busy: true }); same([t.busy, rests()], [false, false]); a.emit({ kind: 'busy', busy: false }); await idle(); same(rests(), true);
      t.yields('works (browser)'); await flush(); same([t.agent, a.disposed, t.onward.state, t.queue, g.box(t)], [null, true, '', [], '']); g.at(16, 1); await flush(); same([g.runs(t).length, t.agent, g.box(t)], [1, null, '']);
      // where that process had ended before, nothing is left of its turn either, which a wait would have gone on with
      const y = await start({ out: true }); y.a.refuse(five, WORDS); await until(() => y.t.onward.state === 'waiting'); y.takes(); y.g.m.perch.publishOpen(true); await flush(); same([y.t.agent, y.t.onward.going], [null, true]);
      y.t.yields('works (browser)'); same([y.t.onward.going, y.t.onward.state], [false, '']);
    });
    // and nothing is said to end where nothing runs: the move goes on, and its next process is the one refused
    await check('on its way to the other', async () => {
      let gone; const x = await start(), { g, t } = x; knobs.keepDone = new Promise((r) => { gone = r; });
      x.a.refuse(five, WORDS); await until(() => x.a.disposed); await g.say(t, 'three'); x.takes(); g.m.perch.publishOpen(true); same([t.onward.state, t.busy, t.queue.length, g.box(t)], ['moving', true, 1, '']);
      gone(); delete knobs.keepDone; await soon(async () => same(left(x), { ...LEFT, box: 'two\n\nthree' }));
    });

    // each conversation that such a turn was in may have his messages, a copy's too
    await check('once it is there', async () => {
      const x = await start(), { g, t } = x; x.a.refuse(five, WORDS); await until(() => g.runs(t).length === 2); t.onward.conversations.unshift('before'); g.store.holdsAsked = [];
      x.takes(); g.m.perch.publishOpen(true); await soon(async () => same(left(x), { ...LEFT, runs: 2 })); assert.ok(g.store.holdsAsked.some(([id]) => id === 'before'));
    });

    // what that window said there is read before the chat goes on, in a new process: the one that stayed doesn't know
    knobs.records = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-records-'));
    await check('at the end of a wait, with something new there', async () => {
      const x = await start({ out: true }), { g, t } = x; x.a.refuse(five, WORDS); await until(() => t.onward.state === 'waiting'); t.post({ kind: 'note', text: 'a note' }); await g.say(t, 'three'); x.took();
      let read; g.store.hold = new Promise((r) => { read = r; }); g.at(16, 1); await until(() => x.a.disposed); await flush(); await flush(); same(g.runs(t).length, 1); read(); delete g.store.hold;
      await soon(async () => same(g.runs(t).length, 2)); const [, [, sent]] = g.runs(t); same([sent.length, ...sent.slice(1), t.busy, g.box(t)], [3, 'two', 'three', true, '']);
      same(g.events(t).filter((e) => e.text && e.kind !== 'status').map((e) => e.text), ['go', 'theirs', 'two', 'a note', 'three', 'first@example.com has room again, and this tab carries on.']);
    });
  } finally { delete knobs.hold; delete knobs.results; delete knobs.keepDone; delete knobs.records; closeAll(); }
}

// ---- a claim that is found lost as the window writes its claims again, each minute

async function lostWhileAway() {
  await check('to another window', async () => {
    const { perch, their, tab, claims } = await here(), s = tab(), other = tab('claude', 'another'); for (const x of [s, other]) x.send('one'); await flush(); const { agent } = s;
    perch.publishOpen(true); same([s.agent, warned(s)], [agent, []], 'it has its claim');
    takenBy(their, perch); perch.publishOpen(true); same([s.agent, agent.disposed, warned(s)], [null, true, [THEIRS]]); same(claims(), { 'claude:on-record': 'theirs' });
    same([other.agent, warned(other)], [null, []], 'and the other one, to nobody'); same([s.backs, s.onward.settling], [0, null], 'nothing of his was on its way');
    perch.publishOpen(true); same(warned(s), [THEIRS], 'once');
  });
  await check('to nobody', async () => {
    const { perch, tab, claims } = await here(), s = tab(); s.send('one'); await flush(); const { agent } = s;
    for (const f of fs.readdirSync(perch.chatClaimsDir())) fs.unlinkSync(path.join(perch.chatClaimsDir(), f));
    perch.publishOpen(true); same([s.agent, agent.disposed, warned(s)], [null, true, []]); same(claims(), {});
    s.send('two'); await flush(); same(sentTo(s), ['two']); same(claims(), { 'claude:on-record': s.id });
  });
  // the tab went on to the other vendor since: what runs there is another conversation's
  await check('one that the tab is on no more', async () => {
    const { perch, their, tab } = await here(), s = tab(); s.send('one'); await flush(); s.switchVendor('codex', {}); s.send('two'); await flush(); const { agent } = s;
    const thread = s.agentSessionId; takenBy(their, perch); their.drop('none'); assert.ok(perch.chatClaims.take({ kind: 'codex', id: thread, sid: s.id }).ours);
    perch.publishOpen(true); same([s.agent, agent.disposed, warned(s)], [agent, false, []]);
  });
}

// ---- what another window has said in the conversation since the tab read it

/** A turn on each of these words, as a record has it. */
const saidIn = (...words) => words.flatMap((text) => [{ kind: 'user', text, queued: false }, { kind: 'text', text: `answer to ${text}` }]);
/** As here(), with what is said on record: `wrote(...words)`: another window had a turn on each of them since, and
 *  `loses()`: this one's claims are gone, and nobody's. */
async function onRecord(options) {
  const file = path.join(knobs.records = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-records-')), 'on-record.jsonl');
  const wrote = (...words) => { fs.appendFileSync(file, saidIn(...words).map((ev) => `${JSON.stringify(ev)}\n`).join('')); };
  wrote('one'); const a = await here(options), loses = () => { for (const f of fs.readdirSync(a.perch.chatClaimsDir())) fs.unlinkSync(path.join(a.perch.chatClaimsDir(), f)); };
  return { ...a, file, wrote, loses };
}
/** What the chat's page shows, by the words of each line, once it was told everything again last. */
function shown({ panel }) {
  const told = panel.got.filter((m) => m.type === 'event').map((m) => m.ev);
  return told.slice(told.findLastIndex((ev) => ev.kind === 'clear') + 1).filter((ev) => ['user', 'text', 'note', 'tldr'].includes(ev.kind)).map((ev) => ev.text);
}
const turns = (...words) => words.flatMap((x) => [x, `answer to ${x}`]);

async function readsAgain() {
  // the file is looked at by its place, its size and its time. That it isn't there says nothing of what is in it, and
  // of one that couldn't be read nobody knows what is new
  await check('what is new in a file', async () => {
    const AT = { file: '/r/c1.jsonl', size: 5, time: 1 }; let now = AT; const r = new LastRead({ kind: 'claude', agentSessionId: 'c1' }, () => now), knows = (x) => { now = x; r.knows('claude', 'c1'); }, is = (x) => { now = x; return r.differs('claude', 'c1'); };
    same(is(AT), false, 'never read'); knows(AT); same([AT, { ...AT }, null].map(is), [false, false, false]); same([{ file: '/s/c1.jsonl' }, { size: 6 }, { time: 2 }].map((x) => is({ ...AT, ...x })), [true, true, true]); knows(null); same(is(AT), true, 'there since');
    // what comes as it is read may be missed
    const reading = (does) => { now = AT; return r.reads('claude', 'c1', async () => { now = { ...AT, size: 6 }; return does(); }); }; same([await reading(() => 'all of it'), is(now)], ['all of it', true]);
    await assert.rejects(reading(() => { throw new Error('unreadable'); }), /unreadable/); same(is({ ...AT, size: 7 }), false);
    // what the window writes itself, a name say, is no news, but what stood there before that may be
    const writes = () => r.writes('claude', 'c1', async () => { now = { ...now, size: now.size + 1 }; }); knows(AT); await writes(); same(is(now), false); now = { ...now, time: 3 }; await writes(); same(is(now), true);
  });
  try {
    for (const kind of ['claude', 'codex']) await check(`it comes before the next message, in a ${kind} tab`, async () => {
      const { tab, wrote, m, claims } = await onRecord(), s = tab(kind); await flush(); same(shown(s), turns('one'));
      // what he sends while it is read keeps its place
      wrote('theirs'); s.send('two'); s.send('three'); same([sentTo(s), claims()], [null, { [`${kind}:on-record`]: s.id }], 'it is this one\'s first');
      await soon(async () => same(shown(s), turns('one', 'theirs', 'two', 'three'))); same([sentTo(s), m.store.loads.length], [['two', 'three'], 2]); same(m.store.phaseLoads.map(([id]) => id), kind === 'claude' ? ['on-record', 'on-record'] : []);
    });
    // one that has no name yet: with that, too, the window would know its file
    await check('of a chat that began here, too', async () => {
      const { chat, loses } = await onRecord(), s = chat('claude', ''); s.send('one'); await flush(); loses(); fs.appendFileSync(path.join(knobs.records, `${s.agentSessionId}.jsonl`), `${JSON.stringify({ kind: 'user', text: 'theirs', queued: false })}\n`);
      s.send('two'); await soon(async () => same(shown(s), [...turns('one'), 'theirs', ...turns('two')]));
    });
    // as with a claude in a terminal, say, which heeds no claim
    await check('once, though more comes each time', async () => {
      const { tab, wrote, m } = await onRecord(), s = tab(); await flush(); let loads = 0; m.store.loads.push = () => { if (++loads < 20) wrote('more'); }; wrote('theirs'); s.send('two'); await soon(async () => same(sentTo(s), ['two'])); same(loads, 1);
    });
    await check('with its pictures and its files, of the page that wrote it', async () => {
      const { perch, tab, wrote, claudeDir } = await onRecord(), s = tab(), [mine, more] = ['notes.md', 'more.md'].map((f) => path.join(claudeDir, f)), front = path.join(claudeDir, 'front.md'); for (const f of [mine, more, front]) fs.writeFileSync(f, 'x'); await flush();
      let lists = 0; Object.assign(perch, { searchOn: () => true, searchUsable: true }); perch.codeIndex.files = async () => { lists++; return { files: [{ path: front, start: 1, end: 9, score: 1 }] }; };
      wrote('theirs'); s.addChips([mine]); s.panel.fire({ type: 'send', sid: s.id, text: 'two is a longer one', images: [PIC], chips: [s.chips[0].id] }); s.addChips([more]); await soon(async () => assert.ok(sentTo(s)));
      same([s.agent.images, s.chips.map((c) => c.path), lists], [[[{ mime: PIC.mime, data: PIC.data }]], [more], 1]); assert.match(sentTo(s)[0], /^two is a longer one\n[^]*@\S*notes\.md[^]*<codebase_files>[^]*front\.md:1-9/);
      // one of another window's page has its own box, and what was in front there
      const box = { chips: [], atOffer: new Map() }, other = tab('claude', 'on-record'); await flush(); perch.chatClaims.drop(s.id); wrote('theirs'); other.addChips([mine], box); other.ide = true;
      other.send('three', [], [box.chips[0].id], undefined, { by: 'k1#1', box, front: { what: 'front.md', tag: 'front.md', block: '\nIN FRONT', file: front } }); await soon(async () => assert.ok(sentTo(other)));
      assert.match(sentTo(other)[0], /^three\n[^]*@\S*notes\.md[^]*IN FRONT/); same([box.chips, other.history.find((h) => h.text === 'three').by], [[], 'k1#1']);
    });
    // which is every chat that is this window's alone
    await check('with nothing new there, it goes at once', async () => {
      const { tab, m } = await onRecord(), s = tab(); await flush(); s.send('two'); same(sentTo(s), ['two']); await flush(); same([shown(s), m.store.loads.length], [turns('one', 'two'), 1]);
      same(m.store.looks.map(([kind, id, o]) => [kind, id, o.dir]), Array(m.store.looks.length).fill(['claude', 'on-record', process.cwd()]));
    });
    await check('nor are the turns of its own, or the name he gives it', async () => {
      const { perch, tab, loses, m } = await onRecord(), s = tab(); await flush(); await perch.setTitle(s, 'Notes of 1.2'); assert.match(fs.readFileSync(path.join(knobs.records, 'on-record.jsonl'), 'utf8'), /Notes of 1\.2/);
      s.send('two'); same(sentTo(s), ['two']); await flush(); const { agent } = s; loses(); s.send('three'); same([s.agent === agent, sentTo(s), m.store.loads.length], [true, ['two', 'three'], 1]);
    });
    // it can be cut as another process starts on it
    await check('a record that is shorter than it was', async () => {
      const { file, tab, wrote } = await onRecord(), s = tab(); await flush(); fs.writeFileSync(file, ''); wrote('1'); s.send('two'); await soon(async () => same(shown(s), turns('1', 'two')));
    });

    await check('an agent on the old copy ends first', async () => {
      const { tab, wrote, loses, m } = await onRecord(), s = tab(); s.send('two'); await flush(); const { agent } = s; let gone; knobs.keepDone = new Promise((r) => { gone = r; });
      try {
        loses(); wrote('theirs'); s.send('three'); await flush(); same([agent.disposed, sentTo(s), m.store.loads.length], [true, null, 1]);
        // it may write till it has gone
        wrote('at its end'); gone(); await soon(async () => same(shown(s), turns('one', 'two', 'theirs', 'at its end', 'three')));
      } finally { delete knobs.keepDone; }
      same([agent.sent.map(String), sentTo(s)], [['two'], ['three']]);
    });
    await check('and what it had of his is back in the box, unless it is there', async () => {
      const { tab, wrote, loses, m } = await onRecord(), s = tab(); s.send('hold on'); s.send('two'); await flush(); m.store.holds = s.agent.ids.slice(0, 1); loses(); wrote('theirs'); s.panel.got.length = 0;
      // which that says first
      let says; m.store.holdHolds = new Promise((r) => { says = r; }); s.send('three'); await soon(async () => assert.ok(m.store.holdsAsked)); await flush(); same([m.store.loads.length, sentTo(s)], [1, null]); says();
      await soon(async () => same(shown(s), ['one', 'answer to one', 'hold on', ...turns('theirs', 'three')])); same([boxed(s), sentTo(s)], [['two'], ['three']]);
    });
    // they were written for the turn that ends here
    await check('and so are those that wait for a Codex turn', async () => {
      const { tab, wrote, loses } = await onRecord(), s = tab('codex'); s.send('hold on'); await flush(); s.send('two', [PIC]); s.send('three'); await flush(); same(s.queue.length, 2); s.panel.got.length = 0;
      loses(); wrote('theirs'); s.send('four'); await soon(async () => same(sentTo(s), ['four'])); same([boxed(s), shots(s), s.queue], [['two\n\nthree'], [BACK], []]);
    });
    // what ran in the background ends with its process: it says so, and that stands there still once all is read
    await check('and the work that it left running in the background', async () => {
      const ENDED = 'The work this chat left running in the background was ended.';
      for (const [lost, says] of [[(a) => a.loses(), []], [(a) => { takenBy(a.their, a.perch); a.perch.publishOpen(true); }, [ENDED, THEIRS]]]) {
        const a = await onRecord(), s = a.tab(); s.send('two'); await flush(); s.post({ kind: 'background', tasks: TASKS }); s.panel.got.length = 0; lost(a); same(shown(s), says);
        a.their.drop('t1'); a.wrote('theirs'); s.send('three'); await soon(async () => same(shown(s), [...turns('one', 'two', 'theirs'), ENDED, ...turns('three')]));
      }
    });

    // a turn that began by itself since doesn't say that the tab has read it
    await check('a turn that was queued goes on, and the next message reads', async () => {
      const { tab, wrote, loses } = await onRecord(), s = tab('codex'); s.send('hold on'); await flush(); s.send('two'); loses(); wrote('theirs'); s.agent.finish(); await flush(); same(sentTo(s), ['hold on', 'two']);
      s.send('three'); await soon(async () => same(shown(s), ['one', 'answer to one', 'hold on', ...turns('theirs'), 'answer to hold on', ...turns('two', 'three')])); same(sentTo(s), ['three']);
    });
    await check('of a chat that has been on both vendors, all', async () => {
      const { tab, wrote } = await onRecord(), s = tab(); await flush(); s.switchVendor('codex', {}); s.send('two'); await flush(); s.switchVendor('claude', {}); await flush();
      // what is new in this vendor's record stands with the rest of that; and the switch, once
      const [there, back] = s.history.filter((h) => h.vendor).map((h) => h.text), mode = s.history.at(-1).text; assert.match(mode, /^Mode: /); wrote('theirs'); s.send('three'); await soon(async () => assert.ok(sentTo(s)));
      same(shown(s), [...turns('one', 'theirs'), there, ...turns('two'), back, mode, ...turns('three')]);
    });

    await check('what stands at the end of it already', async () => {
      const { perch, their, tab, wrote } = await onRecord(), s = tab(); await flush(); their.take({ kind: 'claude', id: 'on-record', sid: 't1' }); s.send('two'); await flush(); same(shown(s), [...turns('one'), THEIRS]);
      // a note that says how it goes on stays, and what goes with the message; that it is another window's is over
      their.drop('t1'); wrote('theirs'); s.post({ kind: 'tldr', text: 'In short' }); s.post({ kind: 'note', text: 'This chat goes on with claude (work).' });
      s.send('two'); await soon(async () => same(shown(s), [...turns('one', 'theirs'), 'In short', 'This chat goes on with claude (work).', ...turns('two')])); assert.ok(perch.sessions.includes(s));
    });
    await check('a question that waits for no answer, once', async () => {
      const { file, tab, wrote } = await onRecord(), s = tab('codex'), ASKS = { kind: 'question', id: 'q1', async: true, questions: [{ question: 'Which one?', options: [{ label: 'a' }] }] };
      fs.appendFileSync(file, `${JSON.stringify(ASKS)}\n`); await flush(); s.post(ASKS); wrote('theirs'); s.send('two'); await soon(async () => assert.ok(sentTo(s))); same(s.history.filter((h) => h.kind === 'question').length, 1);
    });
    // of the pictures in a conversation the tab has small ones of those that he put there here
    await check('the pictures of each message', async () => {
      const { file, tab } = await onRecord(), s = tab(), MORE = { ...PIC, thumb: `${PIC.thumb}AA==` }; await flush(); for (const pics of [[], [PIC], [MORE]]) { s.send('look', pics); await flush(); } same(s.history.filter((h) => h.text === 'look').map((h) => h.thumbs), [undefined, [PIC.thumb], [MORE.thumb]]); s.restart(); s.view.chatClaims.drop(s.id);
      fs.writeFileSync(file, [['look'], ['look', 1], ['theirs', 1], ['look', 1]].map(([text, images]) => `${JSON.stringify({ kind: 'user', text, queued: false, images })}\n`).join('')); s.send('two'); await soon(async () => assert.ok(sentTo(s)));
      same(s.history.filter((h) => h.images).map((h) => [h.text, h.thumbs]), [['look', [PIC.thumb]], ['theirs', undefined], ['look', [MORE.thumb]]]);
    });
    // Claude Code counts the cost of the whole conversation: what the other window spent isn't this one's next turn's
    await check('its cost and its phase are what they are there', async () => {
      const { tab, wrote, m } = await onRecord(), s = tab(); s.send('two'); await flush(); s.post({ kind: 'result', ok: true, cost: 1.5 }); s.phase = { phase: 'Design', skill: 'brainstorming' }; s.restart(); s.view.chatClaims.drop(s.id);
      s.send('three'); same([s.agent.o.costBefore, s.phase.phase], [1.5, 'Design'], 'nothing is new'); await flush(); s.restart(); s.view.chatClaims.drop(s.id);
      wrote('theirs'); m.store.transcripts['on-record'] = { events: [{ kind: 'text', text: 'theirs' }], earlier: 0, phase: { phase: 'Build', skill: 'executing-plans' } }; s.send('four'); await soon(async () => assert.ok(sentTo(s))); await flush(); same([s.agent.o.costBefore, s.phase.phase], [undefined, 'Build']);
    });
    await check('one that can\'t be read', async () => {
      const { tab, wrote, m } = await onRecord(), s = tab(); await flush(); s.panel.got.length = 0; Object.assign(s, { costSoFar: 1.5, phase: { phase: 'Design', skill: 'brainstorming' } }); s.post({ kind: 'note', text: 'a note' }); wrote('theirs'); m.store.transcripts['on-record'] = new Error('unreadable'); let read; m.store.hold = new Promise((r) => { read = r; });
      s.send('two'); await soon(async () => same(m.store.loads.length, 2)); s.post({ kind: 'note', text: 'said meanwhile' }); read(); delete m.store.hold; await soon(async () => same(shown(s), ['a note', 'said meanwhile', ...turns('two')]));
      same(s.history.filter((h) => h.text).map((h) => h.text), [...turns('one'), 'a note', 'said meanwhile', ...turns('two')]); same([s.agent.o.costBefore, s.phase.phase], [1.5, 'Design']);
      // nor could it be as the tab came: then it goes as it always did
      const { tab: another, m: m2 } = await onRecord(); m2.store.transcripts['on-record'] = new Error('unreadable'); const t = another(); await flush(); t.send('two'); same([sentTo(t), m2.store.loads.length], [['two'], 1]);
      // whatever goes wrong on the way, the message goes
      const { perch, ui, ...x } = await onRecord(), u = x.tab(), { replay } = perch; await flush(); x.wrote('theirs'); perch.replay = () => { perch.replay = replay; throw new Error('no page'); };
      u.send('two'); await soon(async () => same(sentTo(u), ['two'])); assert.ok(ui.traces.some((l) => l.endsWith("what is new in its conversation can't be shown: no page")));
    });
    await check('while it is read for the first time', async () => {
      const { tab, wrote, m } = await onRecord(); let read; m.store.hold = new Promise((r) => { read = r; }); const s = tab(); await flush();
      // as it was then it goes at once, and its line stands behind what comes
      s.send('two'); same(sentTo(s), ['two']); s.restart(); s.view.chatClaims.drop(s.id); wrote('theirs'); s.send('three'); await flush(); same(m.store.loads.length, 2); read(); delete m.store.hold;
      await soon(async () => assert.ok(sentTo(s))); same(shown(s), turns('one', 'two', 'theirs', 'three'));
    });
    // that reading may have what stood there before: its lines aren't the ones that are shown
    for (const [name, periods] of [['nor is anything there twice', undefined], ['in a chat that has been on both vendors either', [{ kind: 'codex', resume: 'thread', said: true }, { kind: 'claude', resume: 'on-record', said: true }]]]) await check(name, async () => {
      let other, first, then; const reads = [new Promise((r) => { other = r; }), new Promise((r) => { first = r; }), new Promise((r) => { then = r; })], CHAT = { id: 'c9', kind: 'claude', title: 'Release notes', titled: true, resume: 'on-record', location: 'sidebar', periods };
      const { perch, m, wrote } = await onRecord({ past: { hold: reads[periods ? 0 : 1], transcripts: { thread: { events: saidIn('before'), earlier: 0 } } }, state: { 'perch.sessions.v1': { active: 'c9', counters: {}, sessions: [CHAT] } } }), s = perch.get('c9'), { loads } = m.store;
      if (periods) { m.store.hold = reads[1]; other(); } await soon(async () => same(loads.at(-1)[1], 'on-record')); const n = loads.length; m.store.hold = reads[2]; wrote('theirs'); s.send('two'); await soon(async () => same(loads.length, n + 1)); delete m.store.hold;
      for (const [comes, ...words] of [[first, 'one'], [then, 'one', 'theirs']]) { m.store.transcripts['on-record'] = { events: saidIn(...words), earlier: 0 }; comes(); for (let i = 0; i < 4; i++) await flush(); } await soon(async () => same(sentTo(s), ['two']));
      same(s.history.filter((h) => h.text && !h.vendor).map((h) => h.text), [...(periods ? turns('before') : []), ...turns('one', 'theirs', 'two')]);
    });
    await check('a tab that is closed meanwhile', async () => {
      const { perch, tab, wrote, m, claims } = await onRecord(), s = tab(); await flush(); let read; m.store.hold = new Promise((r) => { read = r; }); wrote('theirs'); s.send('two'); await flush(); perch.closeSession(s.id); read(); for (let i = 0; i < 4; i++) await flush();
      same([s.agent, claims()], [null, {}]);
    });
  } finally { delete knobs.records; }
}

// ---- the button under the note

const SHOW = { id: 'showHere', label: 'Show It Here' }, TOO = { id: 'openHereToo', label: 'Open Here Too' }, NO_MORE = 'No other window is running this chat now. Send your message again.';
/** What the chat said last in a note that warns: its words, and its buttons. */
const lastNote = (s) => { const { text, actions = [] } = s.history.filter((h) => h.kind === 'note' && h.level === 'warn').at(-1); return [text, ...actions]; };
/** Another window, joined to this one, that has the conversation in its chat t1: works (browser), as `their` is. */
const joins = (a, kind = 'claude', x) => a.office(process.ppid, { how: 'browser', list: [row({ sid: 't1', kind, conversations: [`${kind}:on-record`] })], ...x });

/**
 * A chat here that has just been refused, as that window has the conversation: `s` is its tab, in the third column,
 * and `first` one that was there before it, in the first. In its page he presses the note's button (press), and
 * `asked()` is by what numbers the page was asked for its box since, which it gives with `box(id, x)`. `mine()` is
 * what is open here then: the chats, and the shared tabs.
 */
async function refused({ kind = 'claude', first, ...options } = {}) {
  const a = await here(options), o = joins(a, kind); if (first) a.tab('claude', first).panel.viewColumn = 1; a.their.take({ kind, id: 'on-record', sid: 't1' });
  const s = a.tab(kind); s.panel.viewColumn = 3; s.send('two'); await flush(); s.panel.got.length = 0;
  const press = async () => { s.panel.fire({ type: 'noteAction', sid: s.id, action: 'showHere' }); await flush(); };
  const asked = () => s.panel.got.splice(0).flatMap((m) => ('giveBox' in m ? [m.giveBox] : []));
  const box = async (id, x) => { s.panel.fire({ type: 'frame', box: { id, text: 'two', shots: [], files: [], ...x } }); await flush(); };
  const mine = () => [a.perch.sessions.map((x) => x.id), a.tabs.all().map((t) => t.sid)];
  return { ...a, o, s, press, asked, box, mine };
}
/** From now on a message of four words or more waits for a list of files that go with it. What is given has it come. */
function searches(perch) {
  let comes; Object.assign(perch, { searchOn: () => true, searchUsable: true }); perch.codeIndex.files = () => new Promise((r) => { comes = () => r(null); });
  return () => comes();
}
/** What the shared tab on that chat gets in its box, once its page is there. */
function inShared({ tabs, o, pageCame, starts }) {
  pageCame(o, 't1'); starts(o, 't1');
  return [o.sent.filter((m) => m.t === 'add').map(({ text, files }) => text || files), tabs.get('t1').panel.got.flatMap((m) => m.takeBox?.shots || [])];
}

async function itsNote() {
  for (const [name, x, wants] of [['that is joined', {}, [THEIRS, SHOW]], ["whose number isn't this one's", { same: false, number: 2 }, [THEIRS, TOO]]]) await check(`a window ${name}`, async () => {
    const a = await here(), s = a.tab(); joins(a, 'claude', x); a.their.take({ kind: 'claude', id: 'on-record', sid: 't1' }); s.send('two'); await flush(); same(lastNote(s), wants);
  });
  await check("one that isn't joined", async () => {
    const { their, tab } = await here(), s = tab(); their.take({ kind: 'claude', id: 'on-record', sid: 't1' }); s.send('two'); await flush(); same(lastNote(s), [THEIRS, TOO]);
  });
  // its claim is just being written; two seconds on it is one that was left like that, and counts for nothing
  await check('one that nobody can tell', async () => {
    const { perch, their, tab } = await here(), s = tab(), dir = perch.chatClaimsDir(); their.take({ kind: 'claude', id: 'on-record', sid: 't1' }); const [file] = fs.readdirSync(dir); fs.writeFileSync(path.join(dir, file), '');
    s.send('two'); await flush(); same([lastNote(s), boxed(s)], [['This chat is running in another window.'], ['two']]);
    fs.utimesSync(path.join(dir, file), new Date(Date.now() - 3000), new Date(Date.now() - 3000)); s.send('two'); await flush(); same(sentTo(s), ['two']);
  });
}

async function showItHere() {
  await check('the chat that has it, in place of the tab', async () => {
    const x = await refused({ kind: 'codex' }), { s, claudeDir } = x, notes = path.join(claudeDir, 'notes.md'); fs.writeFileSync(notes, 'x');
    await x.press(); const [id] = x.asked(); same(x.mine(), [[s.id], []], 'its box first'); await x.box(id, { text: 5 }); same(x.mine(), [[s.id], []], 'what no box is');
    await x.box(id, { shots: [PIC], files: [notes], caret: true }); same([x.mine(), s.panel.disposed], [[[], ['t1']], true]); const { panel } = x.tabs.get('t1'); same([panel.viewColumn, panel.active], [3, true]);
    same(inShared(x), [['two', [notes]], [PIC]]); same(x.claims(), { 'codex:on-record': 'theirs' });
  });
  // though a new one would open in the first; and what is empty is no line in the box there
  await check('in its column', async () => {
    const x = await refused({ first: 'another' }); await x.press(); await x.box(x.asked()[0], { text: ' ' }); same([x.perch.column(), x.tabs.get('t1').panel.viewColumn, ...inShared(x)], [1, 3, [], []]);
  });
  await check('not for a tab that he closes just then', async () => {
    const x = await refused(), pressed = x.press(); x.perch.closeSession(x.s.id); await pressed; await flush(); same(x.mine(), [[], []]);
  });

  // in the side bar he may have gone to another chat since: the page's box is that one's then
  await check('from the side bar', async () => {
    const a = await here(), { perch, m, their, tabs } = a, v = fakeView(); m.registered['perch.main'].resolveWebviewView(v.view); v.fire({ type: 'ready' }); joins(a); their.take({ kind: 'claude', id: 'on-record', sid: 't1' });
    const { s } = perch.sessionTab('claude', 'on-record', { title: 'Release notes', location: 'sidebar' }); s.send('two'); await flush(); const other = perch.addSession('claude', { location: 'sidebar' }); v.got.length = 0;
    v.fire({ type: 'noteAction', sid: s.id, action: 'showHere' }); await flush(); const at = v.got.findIndex((x) => 'giveBox' in x), { active } = v.got.slice(0, at).findLast((x) => x.type === 'tabs'); same(active, s.id);
    v.fire({ type: 'frame', box: { id: v.got[at].giveBox, text: 'two', shots: [], files: [] } }); await flush(); same([perch.sessions.map((x) => x.id), tabs.all().map((t) => t.sid)], [[other.id], ['t1']]);
  });

  // the note may be hours old by the time that he presses its button
  await check('no other window has it any more', async () => {
    const x = await refused(); x.their.drop('t1'); await x.press(); same([x.asked(), x.ui.infos, x.mine()], [[], [NO_MORE], [[x.s.id], []]]);
  });
  await check("that window isn't joined any more", async () => {
    const x = await refused(); x.goes(x.o); await x.press(); await x.later(); same([x.asked(), lastNote(x.s), warned(x.s).length, x.mine()], [[], [THEIRS, TOO], 2, [[x.s.id], []]]);
    // one whose connection has just broken is joined again a moment later
    x.goes(joins(x)); await x.press(); joins(x); await x.later(); same([x.asked().length, warned(x.s).length], [1, 2]);
  });
  await check('nor once the box is there', async () => {
    for (const [does, says, told] of [[(x) => x.goes(x.o), [THEIRS, TOO], []], [(x) => x.their.drop('t1'), [THEIRS, SHOW], [NO_MORE]]]) {
      const x = await refused(); await x.press(); const [id] = x.asked(); does(x); await x.box(id); same([x.mine(), lastNote(x.s), x.ui.infos], [[[x.s.id], []], says, told]);
    }
  });

  // one that he sends as the box is asked for comes back to it behind the answer
  await check('a message that he sends just then', async () => {
    const x = await refused(), { s } = x; await x.press(); const [id] = x.asked(); s.panel.fire({ type: 'send', sid: s.id, text: 'three' }); await x.box(id); same(boxed(s), ['three']);
    const [again] = x.asked(); same([x.mine(), again > id], [[[s.id], []], true]); s.panel.fire({ type: 'frame' }); await x.box(id); same(x.mine(), [[s.id], []], 'an answer of before'); await x.box(again, { text: 'two\n\nthree' }); same(x.mine(), [[], ['t1']]); same(inShared(x), [['two\n\nthree'], []]);
    // and one that waits, here for a list of files that go with it, is waited for, whichever came first
    for (const asks of ['before', 'after']) {
      const y = await refused(), lists = searches(y.perch), send = () => y.s.send('three is a longer one'); if (asks === 'after') send(); await y.press();
      if (asks === 'before') { const [early] = y.asked(); send(); await y.box(early); } same([y.asked(), y.mine()], [[], [[y.s.id], []]], asks); lists(); for (let i = 0; i < 4; i++) await flush(); const got = boxed(y.s), [then] = y.asked(); same([got, typeof then], [['three is a longer one'], 'number'], asks);
    }
    // so is what the one had on its way back as it ended
    const z = await refused(); let sent, back; z.s.sendWait = new Promise((r) => { sent = r; }); await z.press(); z.s.sendWait = null; z.s.onward.settling = { over: new Promise((r) => { back = r; }) }; sent(); await flush(); same(z.asked(), []);
    z.s.onward.settling = null; back(); await flush(); same(z.asked().length, 1);
  });
  // so are those that its process had, till that has gone and the conversation says which it lacks
  await check('messages that are on their way back', async () => {
    const a = await here(), s = a.tab(); s.send('hold on'); await flush(); s.send('two'); await flush(); let gone; knobs.keepDone = new Promise((r) => { gone = r; });
    try {
      a.m.store.holds = [s.agent.ids[0]]; takenBy(a.their, a.perch); joins(a); s.send('three'); await flush(); same(boxed(s), ['three']); s.panel.got.length = 0;
      s.panel.fire({ type: 'noteAction', sid: s.id, action: 'showHere' }); await flush(); same(s.panel.got.filter((m) => 'giveBox' in m), []); gone();
      await soon(async () => assert.ok(s.panel.got.some((m) => 'giveBox' in m))); same(boxed(s), ['two']); assert.ok(s.panel.got.findIndex((m) => m.ev?.kind === 'insert') < s.panel.got.findIndex((m) => 'giveBox' in m));
    } finally { delete knobs.keepDone; }
  });

  // what runs or waits in the tab is his to end: that chat is shown beside it
  for (const [name, text, tasks] of [['a turn that runs here', 'hold on', []], ['a task in the background', 'one', TASKS]]) await check(`with ${name} still`, async () => {
    const a = await here(), s = a.tab(); s.send(text); await flush(); s.post({ kind: 'background', tasks }); joins(a); takenBy(a.their, a.perch); s.panel.got.length = 0; s.panel.fire({ type: 'noteAction', sid: s.id, action: 'showHere' }); await flush();
    same([a.perch.sessions, a.tabs.all().map((t) => t.sid), s.busy, s.background, s.panel.got.filter((m) => 'giveBox' in m)], [[s], ['t1'], !tasks.length, tasks, []]);
  });
  await check('with a wait for an account', async () => {
    const x = await refused(); x.s.onward.state = 'waiting'; await x.press(); same([x.asked(), x.mine()], [[], [[x.s.id], ['t1']]]);
  });

  // pressed in another window's page of the chat, that window shows it
  await check('in the page of another window', async () => {
    const x = await refused(), guest = { pid: 99, window: 'api', how: 'desktop', sent: [], send(msg) { guest.sent.push(msg); return true; } }, say = (msg) => x.perch.guests.said(guest, msg);
    say({ t: 'open', page: null, next: 'k1', chat: x.s.id, have: null, puts: 0, csp: 'x', base: 'https://page.example', remotes: [], seen: { visible: true, active: true } }); say({ t: 'say', page: 'k1', msg: { type: 'ready' } });
    say({ t: 'say', page: 'k1', msg: { type: 'noteAction', sid: x.s.id, action: 'showHere' } }); await flush();
    same([guest.sent.filter((m) => m.t === 'ask').map(({ ask, args }) => [ask, args]), x.asked(), x.mine()], [[['showChat', { pid: process.ppid, sid: 't1' }]], [], [[x.s.id], []]]);
  });

  // two windows can have the very same chats, each by the same id. What is kept by that is the other window's too
  await check('of the chat that this one is, too', async () => {
    const files = async (tabs) => {
      const x = await refused(), { s, perch } = x, kept = [Topic.ruleFile(s.id), handoffFile(s.id, 1), path.join(perch.waitsDir, `${s.id}.json`)];
      for (const f of kept) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, 'x'); } s.onward.filed = { since: 1 };
      publishOpen(perch.openTabsDir(), { pid: process.ppid, window: 'works', how: 'browser', sessions: ['on-record'], codex: [], tabs: tabs(s.id), sharing: true });
      const due = []; perch.later = (ms, does) => { due.push(does); }; await x.press(); await x.box(x.asked()[0]); same(x.mine(), [[], ['t1']]); await flush(); for (const does of due) does(); return kept.map((f) => fs.existsSync(f) && fs.readFileSync(f, 'utf8'));
    };
    same(await files((id) => [id]), ['x', 'x', 'x']); same(await files(() => ['t1']), [false, false, false]);
  });
}

// ---- a second agent, once he has said yes to one

const OLDER = 'This chat is running in api.', TOO_NOW = 'This chat can run here too now. Send your message again.';
const asking = (where) => `This chat is open in ${where}. Opening it here too starts a second agent on the same conversation.`;
/** What a third window, api, writes of itself each minute where it is of 1.1.60: Claude's sessions in its tabs, by
 *  their ids. `dir` is the folder that it writes that in; its process is one that is always there. */
function older(dir, ...sessions) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '1.json'), JSON.stringify({ pid: 1, window: 'api', sessions, at: Date.now() }));
}
/** He presses Open Here Too in the page of `s`, and gives this `answer` if he is asked: [what he was asked, told]. */
async function pressToo({ ui, later }, s, answer) {
  ui.answers = answer ? [answer] : []; ui.warnings.length = ui.infos.length = 0;
  s.panel.fire({ type: 'noteAction', sid: s.id, action: TOO.id }); await later(); await flush();
  return [[...ui.warnings], [...ui.infos]];
}

async function openHereToo() {
  // it says nothing of claims, so that it has a chat open counts as one. Before 1.1.60 it said so in another folder
  for (const [name, dir] of [['a window of 1.1.60', (perch) => perch.openTabsDir()], ['one from before that', (perch) => perch.oldRecordsDir('openTabs')]]) await check(name, async () => {
    const a = await here(), { perch, ui, claims } = a, s = a.tab(); older(dir(perch), 'another'); assert.ok(perch.claimChat(s) === null); perch.chatClaims.drop(s.id);
    older(dir(perch), 'another', 'on-record'); s.send('two'); await flush(); same([s.agent, boxed(s), lastNote(s), claims()], [null, ['two'], [OLDER, TOO], {}]);
    same(perch.heldElsewhere(s), { said: 'api', pid: 1, sid: '', can: false }, 'which of its chats has it, it says nothing of');
    same(await pressToo(a, s), [[asking('api')], []]); same(ui.buttons.at(-1)[1], ['Open Here Too']); s.send('two'); await flush(); same([s.agent, warned(s).length], [null, 2], 'he has said no');
    // his yes is for all that he sends in the tab from then on, and he isn't asked again
    same(await pressToo(a, s, 'Open Here Too'), [[asking('api')], [TOO_NOW]]); same([s.agent, warned(s).length], [null, 2]);
    s.send('two'); await flush(); same([sentTo(s), claims()], [['two'], { 'claude:on-record': s.id }]); s.restart(); s.send('three'); await flush(); same([sentTo(s), warned(s).length], [['three'], 2]);
    same(await pressToo(a, s), [[], [TOO_NOW]], 'the old button');
  });

  // it may have opened the chat since, and nothing that runs here ends for that
  await check('while something runs here', async () => {
    const { perch, tab } = await here(), s = tab(); s.send('hold on'); await flush(); const { agent } = s; older(perch.openTabsDir(), 'on-record');
    s.send('hold two'); await flush(); agent.finish(); agent.finish(); await flush(); s.post({ kind: 'background', tasks: TASKS }); s.send('three'); await flush(); same([s.agent === agent, agent.sent.map(String), warned(s)], [true, ['hold on', 'hold two', 'three'], []]);
    s.post({ kind: 'background', tasks: [] }); s.send('four'); await flush(); same([s.agent, agent.disposed, boxed(s), lastNote(s)], [null, true, ['four'], [OLDER, TOO]]);
  });

  for (const kind of ['claude', 'codex']) await check(`a window that isn't joined, in a ${kind} tab`, async () => {
    try {
      const a = await onRecord(), { perch, their, wrote, claims } = a, id = `${kind}:on-record`, s = a.tab(kind); await flush(); their.take({ kind, id: 'on-record', sid: 't1' }); s.send('two'); await flush(); same(lastNote(s), [THEIRS, TOO]);
      same(await pressToo(a, s, 'Open Here Too'), [[asking('works (browser)')], [TOO_NOW]]);
      // what that window has said there is read first, and the claim stays that one's
      wrote('theirs'); s.send('two'); await soon(async () => same(shown(s), turns('one', 'theirs', 'two'))); s.send('three'); await flush(); same([sentTo(s), claims()], [['two', 'three'], { [id]: 'theirs' }]);
      // nor does it end what runs here to find its own claim lost to that one again
      their.drop('t1'); s.send('four'); await flush(); same(claims(), { [id]: s.id }); const { agent } = s; takenBy(their, perch, kind); perch.publishOpen(true); same([s.agent === agent, agent.disposed, warned(s)], [true, false, []]);
    } finally { delete knobs.records; }
  });
  await check('one that runs it, where an older one has it open too', async () => {
    const a = await here(), s = a.tab(); older(a.perch.openTabsDir(), 'on-record'); joins(a); a.their.take({ kind: 'claude', id: 'on-record', sid: 't1' }); s.send('two'); await flush(); same(lastNote(s), [THEIRS, SHOW]);
  });

  // it is looked at twice before he is asked: a connection that has just broken is there again a moment later
  await check('one that is joined by then', async () => {
    for (const joined of ['before', 'after']) {
      const a = await here(), s = a.tab(); a.their.take({ kind: 'claude', id: 'on-record', sid: 't1' }); s.send('two'); await flush();
      if (joined === 'before') joins(a); const pressed = pressToo(a, s, 'Open Here Too'); if (joined === 'after') joins(a); same(await pressed, [[], []], joined); same([lastNote(s), s.anyway], [[THEIRS, SHOW], false], joined);
    }
  });
  await check('no window has it any more', async () => {
    const a = await here(), s = a.tab(); a.their.take({ kind: 'claude', id: 'on-record', sid: 't1' }); s.send('two'); await flush(); a.their.drop('t1');
    // which has a tab on it still, and would claim it first
    publishOpen(a.perch.openTabsDir(), { pid: process.ppid, window: 'works', how: 'browser', sessions: ['on-record'], codex: [], tabs: ['t1'], claims: true, sharing: false }); same(await pressToo(a, s, 'Open Here Too'), [[], [NO_MORE]]); same(s.anyway, false);
  });
  await check('nor once he has said yes', async () => {
    for (const [does, note, told] of [[(a) => joins(a), [THEIRS, SHOW], []], [(a) => a.their.drop('t1'), [THEIRS, TOO], [NO_MORE]]]) {
      const a = await here(), s = a.tab(); let yes; a.their.take({ kind: 'claude', id: 'on-record', sid: 't1' }); s.send('two'); await flush();
      same(await pressToo(a, s, new Promise((r) => { yes = r; })), [[asking('works (browser)')], []]); does(a); yes('Open Here Too'); await flush(); same([lastNote(s), a.ui.infos, s.anyway], [note, told, false]);
    }
  });

  // he is asked where he pressed it
  await check('in the page of another window', async () => {
    const a = await here(), s = a.tab(), guest = { pid: 99, window: 'api', how: 'desktop', sent: [], send(msg) { guest.sent.push(msg); return true; } }, say = (msg) => a.perch.guests.said(guest, msg);
    a.their.take({ kind: 'claude', id: 'on-record', sid: 't1' }); s.send('two'); await flush();
    say({ t: 'open', page: null, next: 'k1', chat: s.id, have: null, puts: 0, csp: 'x', base: 'https://page.example', remotes: [], seen: { visible: true, active: true } }); say({ t: 'say', page: 'k1', msg: { type: 'ready' } });
    say({ t: 'say', page: 'k1', msg: { type: 'noteAction', sid: s.id, action: TOO.id } }); await a.later(); const asked = guest.sent.filter((m) => m.t === 'ask');
    same([asked.map(({ ask, args }) => [ask, args.text, args.modal, args.buttons]), a.ui.warnings], [[['message', asking('works (browser)'), true, ['Open Here Too']]], []]);
  });
}

// ---- two windows with the very same chats, each by the same id: the one that began first lets go of them

/** works (browser), which was opened on what this window had saved, a moment after it: its list has these tabs. */
const twin = (a, tabs, x) => a.office(4712, { how: 'browser', began: a.perch.began + 1, list: tabs.map((s) => row({ sid: s.id, conversations: s.conversations() })), ...x });

/** What a chat doesn't rest with. Each is his or the agent's to end, as what it gives does. */
const BUSY = {
  'a turn': async (s) => { s.send('hold on'); await flush(); return () => s.agent.finish(); },
  'a prompt': async (s) => { s.send('one'); await flush(); s.agent.emit({ kind: 'permission', id: 'p1', tool: 'Bash', input: { command: 'make' } }); s.agent.o.askPermission({ id: 'p1' }); return () => s.answerPermission('p1', 'allow'); },
  'a task in the background': async (s) => { s.send('one'); await flush(); s.agent.emit({ kind: 'background', tasks: [{ id: 'b1', description: 'npm run dev' }] }); return () => s.agent.emit({ kind: 'background', tasks: [] }); },
  'a message on its way': async (s) => { s.send('one'); await flush(); return onItsWay(s); },
};
/** A message that waits for such a list: what is given has that come. */
function onItsWay(s) { const comes = searches(s.view); s.send('two is a longer one'); return comes; }

async function letsGo() {
  for (const kind of ['claude', 'codex']) await check(`an idle one of ${kind}'s`, async () => {
    const a = await here(), { perch, ui, claims, others } = a, s = a.tab(kind), other = a.tab(kind, 'another'), OTHER = { [`${kind}:another`]: other.id }, BOTH = { ...OTHER, [`${kind}:on-record`]: s.id };
    /** What the window has written of itself: its tabs, and their conversations. */
    const wrote = () => { const w = JSON.parse(fs.readFileSync(path.join(perch.openTabsDir(), `${process.pid}.json`), 'utf8')); return [w.tabs, [...w.sessions, ...w.codex]]; }, REST = [[other.id], ['another']], ALL = [[s.id, other.id], ['on-record', 'another']];
    for (const x of [s, other]) x.send('one'); await flush(); const { agent } = s, lines = s.history.length; let stored = 0; perch.persist = () => { stored++; }; same([claims(), wrote()], [BOTH, ALL]);
    twin(a, [s]); await soon(() => same(claims(), OTHER)); same([s.agent, agent.disposed, other.agent.disposed, perch.sessions, stored, wrote()], [null, true, false, [s, other], 0, REST]);
    same([s.history.length, ui.infos, ui.warnings], [lines, [], []], 'without a word');
    // as something asks for the conversation here, the window has the chat again, and the others are told; but not
    // while another has the conversation
    const { changed } = others; let told = 0; others.changed = () => { told++; }; a.their.take({ kind, id: 'on-record', sid: 't1' }); same([s.takeIt().said, told, wrote()], ['works (browser)', 0, REST]);
    a.their.drop('t1'); same([s.takeIt(), told, wrote()], [null, 1, ALL]); others.changed = changed;
    // what he writes in it all the same goes, as in any, and then it is let go again
    s.send('hold two'); await flush(); await a.later(); same([sentTo(s), claims()], [['hold two'], BOTH]); s.agent.finish(); await soon(() => same([s.agent, claims(), wrote()], [null, OTHER, REST])); same(warned(s), []);
  });

  // it is let go as soon as the end of that has come
  for (const [what, does] of Object.entries(BUSY)) await check(`not with ${what}`, async () => {
    const a = await here(), s = a.tab(), ends = await does(s), { agent } = s; twin(a, [s]); await a.later(); await flush(); same([s.agent === agent, agent.disposed, a.claims()], [true, false, { 'claude:on-record': s.id }]);
    ends(); await soon(() => same([s.agent, agent.disposed, a.claims()], [null, true, {}])); same(boxed(s), []);
  });
  // where that ends with nothing said of it, as a message that is held after all, it is found within a minute
  await check('nor with one that is held then', async () => {
    const a = await here(), { perch } = a, s = a.tab(); s.send('one'); await flush(); const { agent } = s, comes = onItsWay(s); twin(a, [s]); await a.later(); perch.removingFolder = () => true; comes(); await soon(() => same(boxed(s), ['two is a longer one']));
    await a.later(); same(s.agent === agent, true); perch.publishOpen(true); await soon(() => same([s.agent, a.claims()], [null, {}]));
  });

  await check('its conversation, once its process has gone', async () => {
    const start = async (does) => {
      const a = await here(), s = a.tab(); let gone; s.send('one'); await flush(); knobs.keepDone = new Promise((r) => { gone = r; }); if (does) does(s); twin(a, [s]); await a.later(); a.others.changed(); await a.later();
      delete knobs.keepDone; same([s.agent, a.claims()], [null, { 'claude:on-record': s.id }]); return { ...a, s, gone };
    };
    // the others are told of it then: till then they have the chat in this window's list
    for (const does of [undefined, (s) => s.restart(), (s) => { s.restart(); s.restart(); }]) {
      const { s, gone, claims, others } = await start(does), { changed } = others; let told = 0; others.changed = () => { told++; changed(); }; assert.ok(s.lastGone); gone(); await soon(() => same(claims(), {})); same([told, s.lastGone], [1, null]);
    }
    const b = await here(), t = b.tab(); t.send('one'); await flush(); t.restart(); await flush(); same([t.lastGone, b.claims()], [null, { 'claude:on-record': t.id }], 'it had gone before'); twin(b, [t]); await soon(() => same(b.claims(), {}));
    // nor under the next one, which a message has begun meanwhile, or while that one has still to go
    const { s, gone, claims } = await start(), HELD = { 'claude:on-record': s.id }; s.send('hold two'); await flush(); gone(); await flush(); await pause(10); same([sentTo(s), claims()], [['hold two'], HELD]);
    const c = await start(), OURS = { 'claude:on-record': c.s.id }; let last; c.s.send('hold two'); await flush(); knobs.keepDone = new Promise((r) => { last = r; }); c.s.agent.finish(); await soon(() => same(c.s.agent, null)); delete knobs.keepDone;
    c.gone(); await flush(); await pause(10); same([!!c.s.lastGone, c.claims()], [true, OURS]); last(); await soon(() => same([c.s.lastGone, c.claims()], [null, {}]));
  });

  // Ask made it for a ticket, and nothing has been said in it: no ticket is held for a chat that the other goes on with
  await check('the ticket that it was made for', async () => {
    const a = await here(), { perch } = a, KEY = 'jira:DEMO-1', held = () => heldIn(perch.claimsDir(), KEY)?.held.pid; await a.m.commands['perch.openItemChat']({ key: KEY, name: 'DEMO-1' });
    const [s] = perch.sessions; same(held(), process.pid); twin(a, [s]); await soon(() => same(held(), undefined)); perch.publishOpen(true); same([held(), perch.holdClaim(s), s.itemKey], [undefined, true, KEY]);
    // once something is done with it here it holds that again, till it is let go; what another window has claimed by
    // then isn't given back with it
    s.takeIt(); perch.publishOpen(true); same(held(), process.pid); await soon(() => same(held(), undefined)); claim(perch.claimsDir(), KEY, { pid: process.ppid, window: 'works' }); perch.closeSession(s.id); same(held(), process.ppid);
  });

  // its messages, and the file that they are kept in, are that window's too
  await check('one that waits for an account', async () => {
    const g = await open({ labels: { a: 'personal', b: 'personal' } }), t = g.tab(), file = path.join(g.m.perch.waitsDir, `${t.id}.json`), stored = () => fs.readFileSync(file, 'utf8');
    for (const id of ['a', 'b']) g.mark(id, 'five_hour', at(24, 16, 0)); await g.say(t, 'one'); await until(() => t.onward.state === 'waiting'); const now = g.now(); same([t.rests(now, true), t.rests(now + 1, true)], [false, true]);
    // not where that window doesn't wait with it, as he has ended the wait there, say; nor with a message that he has
    // added since it began, which is this window's alone
    same(t.rests(now + 1, false), false); g.at(15, 56); await g.say(t, 'two'); same([t.rests(now + 1, true), t.rests(g.now() + 1, true)], [false, true]);
    const kept = stored(); t.yields('works (browser)'); same([t.onward.wait, t.onward.state, t.queue, g.bubbles(t), g.box(t), t.toRow().waits, stored()], [null, '', [], [], '', '', kept]);
    const line = t.history.findLast((h) => h.kind === 'note'); same([line.actions, line.done], [undefined, 'It goes on in works (browser).']);
    g.at(16, 5); await flush(); same([g.runs(t), stored()], [[], kept]); await g.say(t, 'three'); same(g.runs(t).map(([, sent]) => sent), [['three']]);
  });
  await check('one that has waited', async () => {
    const g = await open({ labels: { a: 'personal', b: 'personal' } }), t = g.tab(), { perch } = g.m, file = path.join(perch.waitsDir, `${t.id}.json`), later = []; perch.later = (ms, does) => { later.push(does); };
    for (const id of ['a', 'b']) g.mark(id, 'five_hour', at(24, 16, 0)); await g.say(t, 'one'); await until(() => t.onward.state === 'waiting'); t.onward.cancel(); await until(() => later.length); assert.ok(fs.existsSync(file));
    t.yields('works (browser)'); later.forEach((does) => does()); assert.ok(fs.existsSync(file), 'it may have one by now');
  });
  // what he writes in it here is for that window then: a second wait would be kept in the same file as that one's
  await check('a message for one that waits there', async () => {
    const waits = (a, s) => twin(a, [s], { list: [row({ sid: s.id, conversations: s.conversations(), waits: 'waits until 4:00 PM' })] }), a = await here(), s = a.tab(); waits(a, s);
    s.send('two'); await flush(); same([s.agent, boxed(s), lastNote(s), a.claims()], [null, ['two'], [THEIRS, SHOW], {}]); s.panel.fire({ type: 'noteAction', sid: s.id, action: SHOW.id }); await flush(); assert.ok(s.panel.got.some((m) => 'giveBox' in m)); same(a.ui.infos, []);
    s.runAnyway(); s.send('hold two'); await flush(); same([sentTo(s), warned(s).length], [['hold two'], 1], 'he has said yes to an agent here');
    // a skill pack that he picks starts none here, in the moment before the one that it had is let go
    const c = await here(), p = c.tab(); p.send('one'); await flush(); const { agent } = p; waits(c, p); p.setPack('superpowers'); same([p.agent, agent.disposed, warned(p)], [null, true, []]);
    // nothing that runs here ends for that, and one that waits here as well goes on with what it has
    const b = await here(), t = b.tab(); t.send('hold on'); await flush(); waits(b, t); t.send('two'); await flush(); same([sentTo(t), warned(t)], [['hold on', 'two'], []]);
    const g = await open({ labels: { a: 'personal', b: 'personal' } }), u = g.tab(); for (const id of ['a', 'b']) g.mark(id, 'five_hour', at(24, 16, 0)); await g.say(u, 'one'); await until(() => u.onward.state === 'waiting');
    g.m.perch.others.waiting = () => ({ pid: process.ppid, window: 'works', how: 'browser', sid: u.id }); g.at(16, 1); await until(() => g.runs(u).length); same([g.runs(u), g.box(u)], [[['a', ['one']]], '']);
  });
}

// ---- and the later one shows what was said there by then

/** works (desktop), which this window was opened in place of: it has the chats of these tabs, and those of `has(…)`
 *  from then on. `reads()` is how often a conversation was read here. */
function former(a, ...tabs) {
  const list = (all) => all.map((s) => row({ sid: s.id, conversations: s.conversations() })), o = a.office(4710, { began: a.perch.began - 1, list: list(tabs) });
  return { o, has: (...all) => a.says(o, { t: 'chats', list: list(all) }), reads: () => a.m.store.loads.length };
}

async function catchesUp() {
  try {
    for (const kind of ['claude', 'codex']) await check(`what was said there, of ${kind}'s`, async () => {
      const a = await onRecord(), s = a.tab(kind), other = a.tab(kind, 'another'), { has, reads } = former(a, s, other), file = path.join(a.claudeDir, 'notes.md'); fs.writeFileSync(file, 'x'); s.addChips([file]); await flush(); same(shown(s), turns('one'));
      // as long as it is one of that window's chats its turn may run there. Then all is here, with nothing sent for it,
      // and nothing claimed. What is in the box stays
      a.wrote('theirs'); has(s, other); await flush(); same([shown(s), reads()], [turns('one'), 2]); has(other); await soon(async () => same(shown(s), turns('one', 'theirs')));
      same([reads(), s.agent, a.claims(), s.chips.map((c) => c.path), boxed(s), s.sendWait], [3, null, {}, [file], [], null]);
    });
    await check('in a page of another window too', async () => {
      const a = await onRecord(), s = a.tab(), { has } = former(a, s), file = path.join(a.claudeDir, 'notes.md'), guest = { pid: 99, window: 'api', how: 'desktop', sent: [], send(msg) { guest.sent.push(msg); return true; } }, say = (msg) => a.perch.guests.said(guest, msg); fs.writeFileSync(file, 'x'); await flush();
      say({ t: 'open', page: null, next: 'k1', chat: s.id, have: null, puts: 0, csp: 'x', base: 'https://page.example', remotes: [], seen: { visible: true, active: true } }); for (const msg of [{ type: 'ready' }, { type: 'drop', sid: s.id, uris: [`file://${file}`] }]) say({ t: 'say', page: 'k1', msg });
      const got = () => guest.sent.filter((m) => m.t === 'post' && m.page === 'k1').map((m) => m.msg), files = () => got().findLast((m) => m.type === 'tabs').tabs[0].chips.map((c) => c.path); same([shown({ panel: { got: got() } }), files()], [turns('one'), [file]]);
      a.wrote('theirs'); has(); await soon(async () => same(shown({ panel: { got: got() } }), turns('one', 'theirs'))); same(files(), [file]);
    });

    // Claude Code writes in the file after a turn of this window's own, too. That is no reason to end its process
    await check('once, and only what is new', async () => {
      const a = await onRecord(), s = a.tab(), { has, reads } = former(a, s); await flush(); has(); await flush(); same(reads(), 1, 'nothing is'); a.wrote('ours'); has(); await flush(); same(reads(), 1, 'it had the chat no more');
      has(s); has(); await soon(() => same(reads(), 2)); a.wrote('ours'); has(); await flush(); same(reads(), 2);
    });
    await check('ahead of a message that he sends as it is read', async () => {
      const a = await onRecord(), s = a.tab(), { has, reads } = former(a, s); let read; await flush(); a.m.store.hold = new Promise((r) => { read = r; }); a.wrote('theirs'); has(); s.send('two'); has(s); has(); s.send('three'); await flush(); same([sentTo(s), reads()], [null, 2]);
      read(); await soon(async () => same(shown(s), turns('one', 'theirs', 'two', 'three'))); same([sentTo(s), reads(), s.sendWait], [['two', 'three'], 2, null]);
      // one that waits on for its list of files has the next go after it all the same
      const b = await onRecord(), t = b.tab(), its = former(b, t), comes = searches(b.perch); await flush(); b.wrote('theirs'); its.has(); t.send('two is a longer one'); await soon(() => same(shown(t), turns('one', 'theirs'))); await flush(); t.send('three'); await flush(); same(sentTo(t), null);
      comes(); await soon(async () => same(shown(t).filter((x) => !/^answer/.test(x)), ['one', 'theirs', 'two is a longer one', 'three']));
    });

    // the reading ends what runs here: there it waits for his next message
    for (const [what, does] of Object.entries({ ...BUSY, 'an agent at work beside that one': async (s) => { s.runAnyway(); return BUSY['a turn'](s); } })) await check(`not with ${what}`, async () => {
      const a = await onRecord(), s = a.tab(), { has, reads } = former(a, s); await flush(); const ends = await does(s), { agent } = s; a.wrote('theirs'); has(); await flush(); same([s.agent === agent, agent.disposed, reads()], [true, false, 1]);
      ends(); await flush(); same([s.agent === agent, agent.disposed, reads()], [true, false, 1]);
    });
    await check('nor while it waits for an account', async () => {
      const g = await open({ labels: { a: 'personal', b: 'personal' } }), t = g.tab(); let read = 0; for (const id of ['a', 'b']) g.mark(id, 'five_hour', at(24, 16, 0)); await g.say(t, 'one'); await until(() => t.onward.state === 'waiting');
      Object.assign(t.lastRead, { differs: () => true, again: async () => { read++; } }); t.lastRead.catchUp(); same(read, 0); t.onward.cancel(); t.lastRead.catchUp(); same(read, 1);
    });

    // its turn ended with it, and what that had done by then is on record
    await check('as that window has gone', async () => {
      const a = await onRecord(), s = a.tab(), { o, reads } = former(a, s); await flush(); a.wrote('theirs'); a.goes(o); await flush(); same(reads(), 1, 'its connection broke'); a.goes(o, { dead: true }); await soon(async () => same(shown(s), turns('one', 'theirs')));
    });
  } finally { delete knobs.records; }
}

// ---- over two windows, each a process

/** The two windows of one home, whose claims and records are there too, as on one machine; with `desk`, a third. */
async function overTwo(run, { office, web, desk, home = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-both-')), ...more } = {}) {
  const claudeDir = path.join(home, '.claude'), meter = { claudeDir };
  const all = await twoWindows({ home, office: { meter, ...office }, web: { meter, ...web }, ...(desk && { desk: { meter, ...desk } }), ...more });
  try { await run({ ...all, claims: () => claimsIn(claudeDir) }); } catch (e) { await all.close().catch(() => { /* e says more */ }); throw e; }
  await all.close();
}
/** A tab of that window's own on a conversation, its page there. */
const ownTab = (win, kind, id) => win.run((w, k, x) => { const { s } = w.perch.sessionTab(k, x, { title: 'Release notes', location: 'editor' }); w.fire(s.id, { type: 'ready' }); w.fire(s.id, { type: 'frame', focused: 1 }); return s.id; }, kind, id);
const says = (win, sid, text) => win.run((w, id, t) => w.fire(id, { type: 'send', text: t }), sid, text);
/** What chat `sid` has there: how many agents it had, what the last was sent, and what was put in the box. */
const has = (win, sid) => win.run((w, id) => {
  const s = w.perch.get(id), { created } = require('./stubs'), put = w.got(id).filter((m) => m.type === 'event' && m.ev.kind === 'insert').map((m) => m.ev.text);
  return { agents: created.filter((x) => x.o.resume === s.agentSessionId).length, sent: s.agent ? s.agent.sent.map(String) : null, box: put, notes: s.history.filter((h) => h.level === 'warn').map((h) => h.text) };
}, sid);

async function overWindows() {
  await check('the tab of one is closed', () => overTwo(async ({ office, web, claims }) => {
    const theirs = await office.run((w) => w.chat({ title: 'Release notes', say: 'one' })), id = await office.run((w, x) => w.perch.get(x).agentSessionId, theirs), mine = await ownTab(web, 'claude', id);
    same(claims(), { [`claude:${id}`]: [office.pid, theirs] });
    await says(web, mine, 'two'); same(await has(web, mine), { agents: 0, sent: null, box: ['two'], notes: ['This chat is running in works (desktop).'] });
    await office.run((w, x) => { w.perch.closeSession(x); }, theirs); await soon(async () => same(claims(), {}));
    await says(web, mine, 'two'); same((await has(web, mine)).sent, ['two']); same(claims(), { [`claude:${id}`]: [web.pid, mine] });
    // the tab there, opened again, is the one refused now
    const again = await ownTab(office, 'claude', id); await says(office, again, 'three'); same(await has(office, again), { agents: 0, sent: null, box: ['three'], notes: [THEIRS] });
    // and with the window gone nobody has it
    await web.kill(); await says(office, again, 'three'); same((await has(office, again)).sent, ['three']); same(claims(), { [`claude:${id}`]: [office.pid, again] }); await web.start();
  }));

  // the claims are kept to all the same, and there is no chat to show
  await check('the setting off in the other', () => overTwo(async ({ office, web, claims }) => {
    const theirs = await office.run((w) => w.chat({ title: 'Release notes', say: 'one' })), id = await office.run((w, x) => w.perch.get(x).agentSessionId, theirs), mine = await ownTab(web, 'claude', id);
    await says(web, mine, 'two'); same(await has(web, mine), { agents: 0, sent: null, box: ['two'], notes: ['This chat is running in works (desktop).'] });
    await web.run((w, x) => { w.ui.answers.push('Open Here Too'); w.fire(x, { type: 'noteAction', action: 'openHereToo' }); }, mine); await web.until((w, x) => w.perch.get(x).anyway, mine);
    await says(web, mine, 'two'); same((await has(web, mine)).sent, ['two']); same([claims(), await office.run((w, x) => w.perch.get(x).agent.sent.map(String), theirs)], [{ [`claude:${id}`]: [office.pid, theirs] }, ['one']]);
  }, { office: { config: { 'otherWindows.enabled': false } } }));

  // the note's button, in the tab's page as it is, its script run
  for (const kind of ['claude', 'codex']) await check(`Show It Here, of ${kind}'s`, () => overTwo(async ({ office, web, home }) => {
    const theirs = await office.run((w, k) => w.chat({ kind: k, title: 'Release notes', say: 'one' }), kind), id = await office.run((w, x) => w.perch.get(x).agentSessionId, theirs), notes = path.join(home, 'works', 'notes.md'); fs.writeFileSync(notes, 'x');
    await web.until((w, x) => w.perch.others.list().some(({ rows }) => rows.some((r) => r.sid === x)), theirs);
    const got = await web.run(async (w, k, x, file) => {
      const { s } = w.perch.sessionTab(k, x, { title: 'Release notes', location: 'editor' }), page = w.page(s.id), all = async () => { for (let i = 0; i < 20; i++) { await page.settled(); await new Promise(setImmediate); } }; await all(); page.focus(); await all();
      w.fire(s.id, { type: 'drop', uris: [`file://${file}`] }); page.type('two'); await page.paste('cat'); page.key('Enter'); await all();
      const [button, ...more] = page.$$('.status.warn button'), before = { box: page.box(), notes: page.$$('.status.warn').map((n) => n.textContent), more: more.length };
      page.type('two, and more'); button.click(); while (!w.perch.others.tabs.all().length) await new Promise(setImmediate);   // its page is there from its first word on
      const [shared] = w.perch.others.tabs.all(); w.page(shared.sid); return { ...before, sid: shared.sid, own: w.perch.sessions.length };
    }, kind, id, notes);
    same(got, { box: ['two', ['image'], ['notes.md']], notes: ['This chat is running in works (desktop).Show It Here'], more: 0, sid: theirs, own: 0 });
    await web.until((w, x) => w.page(x).$('#input') && w.page(x).box().every((there) => there.length), theirs); same(await web.run((w, x) => [w.page(x).box(), w.page(x).lines()], theirs), [['two, and more', ['image'], ['notes.md']], ['one']]);
    // what is sent there goes to the chat's own agent
    await web.run(async (w, x) => { w.page(x).key('Enter'); await w.page(x).settled(); }, theirs); await office.until((w, x) => w.perch.get(x).agent.sent.length === 2, theirs);
    same(await web.run(() => require('./stubs').created.length), 0);
  }));

  await check('what one has said in it, in the other', () => overTwo(async ({ office, web, claims }) => {
    const lines = (win, sid) => win.run((w, id) => w.perch.get(id).history.filter((h) => ['user', 'text'].includes(h.kind)).map((h) => h.text), sid);
    const theirs = await office.run((w) => w.chat({ kind: 'codex', title: 'Release notes', say: 'one' })), id = await office.run((w, x) => w.perch.get(x).agentSessionId, theirs), mine = await ownTab(web, 'codex', id); await soon(async () => same(await lines(web, mine), turns('one')));
    await says(office, theirs, 'two'); await office.run((w, x) => { w.perch.closeSession(x); }, theirs); await soon(async () => same(claims(), {}));
    await says(web, mine, 'three'); await soon(async () => same(await lines(web, mine), turns('one', 'two', 'three'))); same((await has(web, mine)).sent, ['three']);
  }));
  // written in a page that the other window shows; the new lines are of neither, but of claude in a terminal, say
  await check('and for a message from a page there', () => overTwo(async ({ office, web, home }) => {
    const file = path.join(home, 'records', 'on-record.jsonl'); fs.writeFileSync(file, `${JSON.stringify({ kind: 'user', text: 'one', queued: false })}\n`); const sid = await ownTab(office, 'claude', 'on-record');
    await web.until((w, x) => w.perch.others.list().some(({ rows }) => rows.some((r) => r.sid === x)), sid); await web.run((w, pid, x) => { w.perch.others.open(pid, x); w.page(x); }, office.pid, sid); await web.until((w, x) => w.page(x).$('#input') && w.page(x).lines().length === 1, sid);
    fs.appendFileSync(file, `${JSON.stringify({ kind: 'user', text: 'theirs', queued: false })}\n`); await web.run((w, x) => { w.page(x).type('two'); w.page(x).key('Enter'); }, sid);
    await web.until((w, x) => w.page(x).answers().includes('answer to two'), sid); same(await web.run((w, x) => [w.page(x).lines(), w.page(x).box()], sid), [['one', 'theirs', 'two'], ['', [], []]]); same((await has(office, sid)).sent, ['two']);
  }));

  // the browser's window hears that a pull request was merged that a chat of the desktop's made. His next message there
  // has it, wherever that is written, and the two windows say nothing of it to each other
  for (const [name, on] of [['a merge, for the chat of the other', true], ['and with the setting off there', false]]) await check(name, () => overTwo(async ({ office, web }) => {
    const theirs = await office.run((w) => w.chat({ title: 'Release notes', say: 'one' })), id = await office.run((w, x) => w.perch.get(x).agentSessionId, theirs), LINE = 'acme/app#12 was merged (then)', ALSO = 'acme/app#13 was merged (then)';
    const hears = (win, n) => win.run(async (w, session, url) => { w.perch.prSearch = async () => ({ id: session }); return (await w.commands['perch.notePrMerged'](url)).result; }, id, `https://github.com/acme/app/pull/${n}`);
    const last = async (n, text) => assert.match((await has(office, theirs)).sent.at(-1), new RegExp(`^For the record: PR acme/app#${n} \\(\\S+/pull/${n}\\) was merged at \\d\\d:\\d\\d\\.\\n\\n${text}$`));
    /** His messages in the chat, and its lines on merges. */
    const shows = () => office.run((w, x) => w.perch.get(x).history.filter((h) => h.kind === 'user' || h.merged).map((h) => h.text.replace(/\d\d:\d\d/, 'then')), theirs);
    if (on) { await web.until((w, x) => w.perch.others.list().some(({ rows }) => rows.some((r) => r.sid === x)), theirs); await web.run((w, pid) => { const end = w.perch.others.office(pid), { send } = end; w.over = []; end.send = (m) => { w.over.push(m); return send(m); }; }, office.pid); }
    same([await hears(web, 12), await shows()], ['kept', ['one']]); await says(office, theirs, 'two'); await last(12, 'two'); same(await shows(), ['one', LINE, 'two']);
    // the desktop's hears of the next by itself as well: its line is there at once, and no second one with the message
    same([await hears(web, 13), await hears(office, 13), await hears(office, 13)], ['kept', 'duplicate', 'duplicate']); same(await shows(), ['one', LINE, 'two', ALSO]);
    await says(office, theirs, 'three'); await last(13, 'three'); same(await shows(), ['one', LINE, 'two', ALSO, 'three']);
    if (!on) return;
    same([await hears(web, 14), await web.run((w) => w.over)], ['kept', []]); await web.run((w, pid, x) => { w.perch.others.open(pid, x); w.page(x); }, office.pid, theirs); await web.until((w, x) => w.page(x).$('#input') && w.page(x).lines().length === 3, theirs);
    await web.run((w, x) => { w.page(x).type('four'); w.page(x).key('Enter'); }, theirs); await office.until((w, x) => w.perch.get(x).agent.sent.length === 4, theirs); await last(14, 'four'); same((await shows()).slice(5), ['acme/app#14 was merged (then)', 'four']);
  }, { office: { config: { 'otherWindows.enabled': on } } }));

  // the browser's window is opened on what the desktop's had saved, as beside one whose browser went without a word:
  // the same chats, by the same ids. Of its tabs, brought back by VS Code, each has a page once he goes to it
  const second = async (web, ...sids) => {
    await web.quit(); await web.start({ of: 'office' });
    await web.run((w, ids) => { for (const id of ids) { w.restorePanel(id, 'Release notes'); w.fire(id, { type: 'ready' }); } }, sids);
  };
  await check('the same chats in both', () => overTwo(async ({ office, web, claims }) => {
    // of the three that the desktop's had, one never had a message, and so no process either
    const [idle, works] = await office.run((w) => [w.chat({ title: 'Release notes', say: 'one' }), w.chat({ title: 'Login page', say: 'hold on' }), w.chat({ title: 'Tidy the tests' })]); await second(web, idle, works);
    const claimed = () => Object.fromEntries(Object.values(claims()).map(([pid, sid]) => [sid, pid])), rows = () => web.run((w, pid) => w.perch.others.list().find((x) => x.pid === pid).rows.map((r) => r.sid), office.pid);
    const own = await office.run((w) => w.chat({ title: 'Notes of 1.2', say: 'one' })); await soon(async () => same([await rows(), claimed()], [[works, own], { [works]: office.pid, [own]: office.pid }]));
    await says(web, idle, 'two'); await soon(async () => same(await has(web, idle), { agents: 1, sent: ['two'], box: [], notes: [] }));
    same([await office.run((w, x) => [w.perch.get(x).agent, w.ui.warnings], idle), await web.run((w) => w.ui.warnings)], [[null, []], []], 'one agent in all, and no question');
    // one with a turn that runs there is let go at its end
    await says(web, works, 'two'); same(await has(web, works), { agents: 0, sent: null, box: ['two'], notes: ['This chat is running in works (desktop).'] });
    await office.run((w, x) => { w.perch.get(x).agent.finish(); }, works); await soon(async () => same([await rows(), claimed()], [[own], { [idle]: web.pid, [own]: office.pid }])); await says(web, works, 'two'); await soon(async () => same((await has(web, works)).sent, ['two']));
    // opened again, the desktop's is the later one
    await office.kill(); await office.start(); await web.until((w, ids) => ids.every((id) => !w.perch.get(id).agent), [idle, works]); same(Object.values(claimed()).filter((pid) => pid === web.pid), []);
    await office.run((w, x) => { w.restorePanel(x, 'Release notes'); w.fire(x, { type: 'ready' }); }, idle); await says(office, idle, 'three'); await soon(async () => same(await has(office, idle), { agents: 1, sent: ['three'], box: [], notes: [] }));
  }));
  // what the first has let go of is out of its list, which a third window at his desk shows, and out of what it writes
  // of itself, whatever he does with it in the later one
  await check('what he closes in the later one stays closed', () => overTwo(async ({ office, web, desk, home, claims }) => {
    const [closed, cleared, used] = await office.run((w) => ['Release notes', 'Login page', 'Notes of 1.2'].map((title) => w.chat({ title, say: 'one' }))); await second(web, closed, cleared, used);
    // one that the later window never had is there all along; its new name has the first one's list come
    const own = await office.run((w) => w.chat({ title: 'Tidy the tests', say: 'one' })), its = await office.run((w, ids) => Object.fromEntries(ids.map((id) => [id, w.perch.get(id).agentSessionId])), [closed, cleared, used, own]);
    const record = () => { const { sessions, codex, tabs } = JSON.parse(fs.readFileSync(path.join(home, '.claude', 'agentic-works', 'open-tabs', `${office.pid}.json`), 'utf8')); return { sessions, codex, tabs }; };
    let n = 0; const stands = async (...tabs) => {
      const title = `Tidy the tests, ${++n}`; await office.run((w, x, name) => { w.perch.setTitle(w.perch.get(x), name); }, own, title);
      await soon(async () => { const rows = await desk.run((w, pid) => w.perch.others.groups().find((x) => x.pid === pid).rows, office.pid); same([rows.map((r) => r.sid), rows.at(-1).title, record()], [tabs, title, { sessions: tabs.map((x) => its[x]), codex: [], tabs }]); });
    };
    await soon(() => same([record().tabs, claims()], [[own], { [`claude:${its[own]}`]: [office.pid, own] }])); await stands(own);
    // closed there, and in one another conversation begun
    await says(web, cleared, 'two'); await web.until((w, x) => !!w.perch.get(x).agent, cleared); await web.run((w, x, y) => { w.perch.get(x).agent.cleared('after-clear'); w.perch.closeSession(y); }, cleared, closed);
    await office.until((w, pid, x, y) => { const { rows } = w.perch.others.list().find((o) => o.pid === pid); return rows.some((r) => r.sid === x && r.conversations[0] === 'claude:after-clear') && !rows.some((r) => r.sid === y); }, web.pid, cleared, closed); await stands(own);
    // so a click there on what one was, and a Delete of the other, find nobody in their way
    same(await web.run(async (w, x, y) => {
      w.perch.resumeSession({ kind: 'claude', id: x, title: 'Login page', updatedAt: 1 }); const asked = w.ui.warnings.length; w.ui.answers.push('Delete'); await w.perch.deletePast({ kind: 'claude', id: y, title: 'Release notes', updatedAt: 1 });
      return [w.perch.sessions.at(-1).agentSessionId, w.perch.others.tabs.all().length, asked, w.store.deleted.map(([, id]) => id), w.ui.errors];
    }, its[cleared], its[closed]), [its[cleared], 0, 0, [its[closed]], []]);
    // a message in the first: it has that one again, till it rests; not with one that is for the later one's agent
    await says(office, used, 'hold two'); await stands(used, own); await office.run((w, x) => { w.perch.get(x).agent.finish(); }, used); await soon(() => same([record().tabs, claims()[`claude:${its[used]}`]], [[own], undefined]));
    await says(web, used, 'three'); await web.until((w, x) => !!w.perch.get(x).agent, used); await says(office, used, 'four'); await soon(async () => same((await has(office, used)).notes, [THEIRS])); await stands(own);
    await web.quit(); await office.until((w, pid) => !w.perch.others.list().some((o) => o.pid === pid), web.pid); await stands(own);
  }, { desk: {} }));
  // the shared tab that comes in place of the own one has the same id as that had
  await check('Show It Here, of the same chat', () => overTwo(async ({ office, web }) => {
    const sid = await office.run((w) => w.chat({ title: 'Release notes', say: 'hold on' })); await second(web, sid); await web.until((w, x) => w.perch.others.list().some(({ rows }) => rows.some((r) => r.sid === x)), sid);
    const got = await web.run(async (w, x) => {
      const page = w.page(x), all = async () => { for (let i = 0; i < 20; i++) { await page.settled(); await new Promise(setImmediate); } }; await all(); page.type('two'); page.key('Enter'); await all();
      const box = page.box(); page.$('.status.warn button').click(); while (!w.perch.others.tabs.all().length) await new Promise(setImmediate); w.page(x); return [box, w.perch.sessions.length, w.perch.others.tabs.all().map((t) => t.sid)];
    }, sid);
    same(got, [['two', [], []], 0, [sid]]); await web.until((w, x) => w.page(x).$('#input') && w.page(x).box()[0], sid); same(await web.run((w, x) => [w.page(x).box(), w.page(x).lines()], sid), [['two', [], []], ['hold on']]);
    await web.run((w, x) => { w.page(x).key('Enter'); }, sid); await office.until((w, x) => w.perch.get(x).agent.sent.length === 2, sid); same([(await has(office, sid)).sent, await web.run(() => require('./stubs').created.length)], [['hold on', 'two'], 0]);
  }));
  await check('and one that waits for an account', () => overTwo(async ({ office, web }) => {
    const HOUR = 3600000, sid = await office.run((w, ends) => {
      for (const id of ['a', 'b']) w.perch.profileGroups.refused(id, { of: 'limit', limit: 'five_hour', model: '', ends, code: '' }, { model: '' });
      return w.chat({ title: 'Release notes', say: 'one' });
    }, Date.now() + HOUR), waits = (w, x) => w.perch.get(x).toRow().waits;
    await office.until(waits, sid); await second(web, sid); await web.until(waits, sid); await office.until((w, x) => !w.perch.get(x).toRow().waits, sid);
    // an account has room again, as each of the windows finds out by itself
    for (const x of [office, web]) await x.run((w, ms) => { w.perch.now = () => Date.now() + ms; w.perch.profileGroups.tick(); }, 2 * HOUR);
    await web.until((w, x) => !!w.perch.get(x).agent, sid); same([(await has(web, sid)).sent, await office.run((w, x) => [w.perch.get(x).agent, require('./stubs').created.length], sid)], [['one'], [null, 0]]);
  }, { home: newHome({ a: 'personal', b: 'personal' }, []), profiles: PROFILES }));

  await check('both at once', () => overTwo(async ({ office, web }) => {
    const wins = [office, web];
    for (let i = 0; i < 30; i++) {
      const kind = i % 2 ? 'codex' : 'claude', id = `round-${i}`, tabs = await Promise.all(wins.map((x) => ownTab(x, kind, id)));
      await Promise.all(wins.map((x, n) => says(x, tabs[n], 'one'))); const got = await Promise.all(wins.map((x, n) => has(x, tabs[n])));
      same(got.map((x) => x.agents).sort(), [0, 1], id); const [no] = got.filter((x) => !x.agents); same([no.box, no.notes.length], [['one'], 1], id);
    }
  }));
}

(async () => {
  await whatIsClaimed();
  await openedHere();
  await theWays();
  await anotherAccount();
  await lostWhileAway();
  await readsAgain();
  await itsNote();
  await showItHere();
  await openHereToo();
  await letsGo();
  await catchesUp();
  await overWindows();

  console.log('ONE AGENT OK');
  process.exitCode = 0;
})().catch((e) => { console.error(`FAILED: ${e.check || ''}\n`, e); process.exit(1); });
