'use strict';
// A message is put together, then sent (note 232): Session's compose and dispatch, which every message goes through,
// and turnMessages, the messages a Claude tab's process has and hasn't answered. No model calls: the agents are fakes.
// a run that stops before it prints 'SEND PARTS OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
// every activation writes under HOME, so the run has a HOME of its own before anything is required, and no folder of a
// developer's
process.env.HOME = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'perch-parts-'));
for (const k of ['CLAUDE_CONFIG_DIR', 'AGENTIC_WORKS_USAGE_DIR', 'AGENTIC_WORKS_LIMITS_DIR', 'AWS_PROFILE', 'AWS_REGION']) delete process.env[k];
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { install, fakeView, flush, knobs } = require('./stubs');
const { filesBlock } = require('../src/chips');
const { blockOf } = require('../src/itemLines');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-parts-files-'));
const PIC = { mime: 'image/png', data: 'iVBORw0KGgo=', thumb: 'data:image/jpeg;base64,/9j/4AAQ' }, { thumb: THUMB, ...SENT } = PIC;
/** What went once with a message that carried nothing. */
const NOTHING = { handoff: false, records: 0, tldr: false, pack: '' };
const RECORD = 'For the record: PR acme/app#7 (https://github.com/acme/app/pull/7) was merged at 10:00.';
const TLDR = { lines: ['Ana asks you to check the rotated keys.'], count: 3, unit: 'message', to: '2026-12-24T09:00:00.000Z', at: '2026-12-24T09:01:00.000Z' };
/** Wait for what takes some ticks, up to two seconds; the assertion after it says if it never came */
const until = async (there) => { for (let i = 0; i < 400 && !there(); i++) await new Promise((r) => setTimeout(r, 5)); };
/** A file on disk, by its name. */
const file = (name) => { const f = path.join(dir, name); fs.writeFileSync(f, name); return f; };

/** A window of a new machine with one tab, of `kind`; `options` are install's. */
async function open({ kind = 'claude', ...options } = {}) {
  const m = install(undefined, options); await flush();
  const v = fakeView(); m.registered['perch.main'].resolveWebviewView(v.view); v.fire({ type: 'ready' }); await flush();
  v.fire({ type: 'new', kind });
  const sid = v.lastTabs().active, t = m.perch.get(sid);
  return {
    m, v, sid, t,
    /** Files dropped on the tab's box, for its next message: their ids there. */
    add(...files) { v.fire({ type: 'drop', sid, uris: files.map((f) => 'file://' + f) }); return t.chips.filter((c) => files.includes(c.path)).map((c) => c.id); },
    /** A message sent from the page, with the files (ids) and the pictures in it. */
    say(text, { chips, images } = {}) { v.fire({ type: 'send', sid, text, images, chips }); },
    /** What the page was told of the tab, of one kind. */
    events: (kind) => v.events(sid).filter((e) => e.kind === kind),
    /** The messages its process has and hasn't answered: the words of each, and whether a turn has taken it up. */
    entries: () => t.turnMessages.map((e) => [e.composed.text, e.up]),
    /** The file at `f` is the one in front in the window. */
    front(f) { m.ui.editor = { document: { uri: { scheme: 'file', fsPath: f }, languageId: 'javascript', getText: () => '' } }; },
  };
}

(async () => {
  // a turn lasts until finish(), and ends with its result
  knobs.hold = true; knobs.results = true;

  // ---- put together: what goes with the words is read then, and the whole of it is plain data
  {
    const { m, t, add, events, front } = await open({ config: { ideContext: true } });
    const notes = file('notes.txt'), one = file('one.js'), two = file('two.js');
    add(notes); front(one);
    const picked = t.chips.slice(), composed = t.compose('what is this?', [PIC], picked, null);
    assert.deepStrictEqual([composed.text, composed.own, t.chips, t.agent], ['what is this?', false, [], null], 'its files are gone from the tab, and it needs no agent');
    front(two); t.ensureAgent();
    t.dispatch(JSON.parse(JSON.stringify(composed)));   // as one kept in a file comes back
    const a = t.agent, tag = 'notes.txt · one.js';
    assert.deepStrictEqual([a.sent.map(String), a.images, a.shownAs], [[`what is this?${filesBlock('claude', [notes])}\n\n<ide_context>\nActive file: ${one} (javascript)\n</ide_context>`], [[SENT]], [{ text: 'what is this?', tag }]], 'the file that was in front as it was written');
    assert.deepStrictEqual(events('user'), [{ kind: 'user', text: 'what is this?', queued: false, images: 1, tag, thumbs: [THUMB] }]);
    // what is needed of it later: the file in front, for the item a first turn reads, and the message as typed, for one
    // that is refused
    const { text, offered, chips } = t.turnSent;
    assert.deepStrictEqual([t.itemScan, text, offered, chips], [{ reads: [], front: one }, 'what is this?', [PIC], picked]);
    // the same message once read back, whatever goes with it
    const list = { answer: { files: [{ path: one, start: 1, end: 9, score: 0.5 }] } }, copies = [composed, t.compose('one more', [], [], null), t.compose('where is it all drawn', [], [], list), t.compose('/compact', [], [], null)];
    m.ui.editor = undefined; t.ide = false; copies.push(t.compose('bare', [], [], null));
    for (const c of copies) assert.deepStrictEqual(JSON.parse(JSON.stringify(c)), c);
    assert.deepStrictEqual(copies.map((c) => c.own), [false, false, false, true, false], 'whether it is one of Claude Code\'s own commands');
    m.perch.dispose();
  }
  // one that another window's page wrote says so, with what was in front there: also read back from a file, on its
  // line, and in what is kept of it for a refusal. With nothing in front there, it says that
  for (const there of [{ block: '\n\n<ide_context>\nActive file: web.js\n</ide_context>', tag: 'web.js', what: 'file web.js', file: '/work/app/web.js' }, null]) {
    const { m, t, events, front } = await open({ config: { ideContext: true } }); front(file('one.js'));
    const composed = t.compose('and this?', [], [], null, { by: 'k1#2', box: { chips: [] }, front: there }), by = 'k1#2', tag = there ? 'web.js' : undefined;
    assert.deepStrictEqual([composed.by, composed.there, JSON.parse(JSON.stringify(composed))], [by, there, composed]);
    t.ensureAgent(); t.dispatch(JSON.parse(JSON.stringify(composed)));
    assert.deepStrictEqual([t.agent.sent.map(String), t.agent.shownAs], [['and this?' + (there ? there.block : '')], [{ text: 'and this?', tag, by }]]);
    const [line] = events('user'); assert.deepStrictEqual(line, { kind: 'user', text: 'and this?', queued: false, ...(there ? { tag } : {}), by });
    assert.deepStrictEqual(t.turnSent, { text: 'and this?', offered: [], chips: [], by, there, shown: line });
    m.perch.dispose();
  }

  // ---- what its process has and hasn't answered: the message a turn began with, and those queued behind it
  {
    const { m, t, say, events, entries } = await open();
    assert.deepStrictEqual(t.turnMessages, []);
    say('one'); say('two');
    const a = t.agent, [one, two] = t.turnMessages, line = events('user')[1];
    assert.deepStrictEqual(entries(), [['one', true], ['two', false]]);
    assert.deepStrictEqual([one.ids, two.ids], a.ids.map((id) => [id]), 'each by the id it went under');
    assert.ok(line.queued && line.qid); assert.deepStrictEqual([one.qid, two.qid], ['', line.qid], 'and by its bubble\'s, where it was queued');
    a.finish(); assert.deepStrictEqual([entries(), t.turnMessages[0] === two], [[['two', true]], true]);
    a.finish(); assert.deepStrictEqual(entries(), []);

    // a turn that has taken up several answers them all; the one that still waits isn't answered. An idle tab has none
    for (const text of ['three', 'four', 'five', 'six']) say(text);
    const [, four, five] = t.turnMessages;
    for (const { qid } of [four, five]) a.emit({ kind: 'dequeued', qid });
    assert.deepStrictEqual(entries(), [['three', true], ['four', true], ['five', true], ['six', false]]);
    a.emit({ kind: 'result', ok: true, duration_ms: 1, models: [] }); assert.deepStrictEqual(entries(), [['six', false]]);
    a.emit({ kind: 'busy', busy: false }); assert.deepStrictEqual(entries(), []);
    m.perch.dispose();
  }
  // a turn that fails has answered what it took up, too
  { const { m, t, say, entries } = await open(); knobs.results = 'fail'; say('one'); say('two'); t.agent.finish(); knobs.results = true; assert.deepStrictEqual(entries(), [['two', true]]); m.perch.dispose(); }
  // a turn that is over before send returns leaves none
  { const { m, t, say } = await open(); knobs.hold = false; say('one'); knobs.hold = true; assert.deepStrictEqual([t.agent.ids.length, t.busy, t.turnMessages], [1, false, []]); m.perch.dispose(); }
  // a Codex tab has none: what waits there is in its own queue
  { const { m, t, say } = await open({ kind: 'codex' }); say('one'); say('two'); assert.deepStrictEqual([t.turnMessages, t.queue.map((q) => q.message.text)], [[], ['two']]); m.perch.dispose(); }

  // ---- sent again, to the next process: the same messages under new ids, no second bubble, and one entry each
  {
    const { m, t, say, events, entries } = await open();
    say('one', { images: [PIC] }); say('two', { images: [PIC, PIC] });
    const was = t.agent, [one, two] = t.turnMessages, { qid } = two, again = (entry, id) => t.dispatch(entry.composed, { qid: id, unseen: true, entry });
    t.letGo({ working: true }); const a = t.ensureAgent(), { taken } = a;
    a.taken = () => {};   // Claude Code says that a turn has the first only as that turn begins, not as it is sent
    again(one, 'q-one'); again(two, qid);
    assert.deepStrictEqual([a.sent.map(String), a.images, a.shownAs, a.waitingIds], [was.sent.map(String), was.images, was.shownAs, [qid]]);
    assert.deepStrictEqual([events('user').map((e) => e.text), t.thumbs], [['one', 'two'], []]);
    assert.deepStrictEqual([t.turnMessages.length, t.turnMessages[0] === one, t.turnMessages[1] === two], [2, true, true]);
    assert.deepStrictEqual([one.ids, two.ids], [0, 1].map((i) => [was.ids[i], a.ids[i]])); assert.strictEqual(new Set([...was.ids, ...a.ids]).size, 4);
    assert.deepStrictEqual([one.qid, two.qid, entries()], ['q-one', qid, [['one', false], ['two', false]]]);
    a.taken = taken; a.taken('q-one'); assert.deepStrictEqual(entries(), [['one', true], ['two', false]]);
    a.finish(); assert.deepStrictEqual(entries(), [['two', true]]);
    // one that never went before, sent without the page being told: an entry of its own
    t.dispatch(t.compose('three', [PIC], [], null), { qid: 'q-three', unseen: true });
    assert.deepStrictEqual([entries(), t.turnMessages[1].qid, a.waitingIds, events('user').length, t.thumbs], [[['two', true], ['three', false]], 'q-three', ['q-three'], 2, []]);
    // nor is one that begins a turn, in an idle tab, taken up before Claude Code says so
    a.finish(); a.finish(); a.taken = () => {}; assert.strictEqual(t.busy, false);
    t.dispatch(t.compose('four', [], [], null), { qid: 'q-four', unseen: true }); assert.deepStrictEqual(entries(), [['four', false]]);
    a.emit({ kind: 'dequeued', qid: 'q-four' }); assert.deepStrictEqual(entries(), [['four', true]]);
    m.perch.dispose();
  }

  // ---- what goes with a message once: the conversation before a switch, sentences for the record, the TL;DR, and word
  // of another skill pack
  {
    const { m, v, sid, t, say } = await open({ kind: 'codex' }), last = () => t.turnMessages[t.turnMessages.length - 1].carried, sent = () => String(t.agent.sent[t.agent.sent.length - 1]);
    say('hi'); t.agent.finish(); assert.ok(t.switchVendor('claude', { handoff: { text: 'EARLIER', fits: true, messages: 1 } }));
    say('one'); say('two');
    const [one, two] = t.turnMessages;
    assert.deepStrictEqual([one.carried, two.carried, t.agent.sent.map(String)], [{ ...NOTHING, handoff: true }, NOTHING, ['EARLIER\n\none', 'two']]);
    // not answered by the process it went to, it goes again with the first message the next one gets, whichever that is
    t.letGo({ working: true }); t.ensureAgent();
    for (const e of [two, one]) t.dispatch(e.composed, { qid: `q-${e.composed.text}`, unseen: true, entry: e });
    assert.deepStrictEqual([one.carried, two.carried, t.agent.sent.map(String)], [NOTHING, { ...NOTHING, handoff: true }, ['EARLIER\n\ntwo', 'one']]);
    t.agent.finish(); t.agent.finish();
    // a slash command takes none of what waits, or it would not be run: the message after it does
    t.records.push(RECORD); m.perch.showTldr(t, TLDR);
    say('/compact'); assert.deepStrictEqual([last(), sent()], [NOTHING, '/compact']); t.agent.finish();
    say('three'); assert.deepStrictEqual([last(), sent()], [{ ...NOTHING, records: 1, tldr: true }, `${RECORD}\n\n${blockOf(TLDR)}\n\nthree`]); t.agent.finish();
    t.records.push(RECORD); t.records.push(RECORD); say('four'); assert.deepStrictEqual(last(), { ...NOTHING, records: 2 }); t.agent.finish();
    v.fire({ type: 'setPack', sid, pack: 'pstack' });
    say('/compact'); assert.deepStrictEqual(last(), NOTHING); t.agent.finish();
    say('five'); assert.deepStrictEqual([last(), /^five\n\n<skill_pack>\n[^]*pstack/.test(sent())], [{ ...NOTHING, pack: 'pstack' }, true]);
    // a turn that failed told it of no pack: the message after it does, and that once
    knobs.results = 'fail'; t.agent.finish(); knobs.results = true;
    say('six'); assert.deepStrictEqual(last(), { ...NOTHING, pack: 'pstack' }); t.agent.finish(); say('seven'); assert.deepStrictEqual(last(), NOTHING);
    m.perch.dispose();
  }
  // a command behind a conversation handed over isn't one that Claude Code runs: it takes its files, as any message
  {
    const { m, t, add, say } = await open({ kind: 'codex' }), notes = file('notes.txt');
    say('hi'); t.agent.finish(); t.switchVendor('claude', { handoff: { text: 'EARLIER', fits: true, messages: 1 } });
    say('/compact', { chips: add(notes) }); assert.deepStrictEqual([t.agent.sent.map(String), t.chips], [[`EARLIER\n\n/compact${filesBlock('claude', [notes])}`], []]);
    say('/compact', { chips: add(notes) }); assert.deepStrictEqual([String(t.agent.sent[1]), t.chips.map((c) => c.path), t.turnMessages[1].composed.chips], ['/compact', [notes], []], 'once that has gone, it is one: its files stay for the next message');
    m.perch.dispose();
  }
  // also once the process that had the conversation has died in that turn: the conversation goes ahead of the command,
  // to the next process, so the message is put together only when that is there
  {
    const { m, t, add, say } = await open({ kind: 'codex' }), notes = file('notes.txt');
    say('hi'); t.agent.finish(); t.switchVendor('claude', { handoff: { text: 'EARLIER', fits: true, messages: 1 } }); say('one');
    const a = t.agent; a.ended = true; a.emit({ kind: 'error', text: 'it crashed' }); a.emit({ kind: 'busy', busy: false });
    say('/compact', { chips: add(notes) }); assert.deepStrictEqual([t.agent !== a, t.agent.sent.map(String), t.chips], [true, [`EARLIER\n\n/compact${filesBlock('claude', [notes])}`], []]);
    m.perch.dispose();
  }
  // and Codex has no such commands: a message that begins with a slash takes its files there
  { const { m, t, add, say } = await open({ kind: 'codex' }), notes = file('notes.txt'); say('/compact', { chips: add(notes) }); assert.deepStrictEqual([t.agent.sent.map(String), t.chips], [[`/compact${filesBlock('codex', [notes])}`], []]); m.perch.dispose(); }

  // ---- its process gone, nothing waits for an answer, unless the turn goes on in the next
  for (const [how, left, act] of [
    ['restart', [], ({ t }) => t.restart()],
    ['let go, the turn going on', [['one', true], ['two', false]], ({ t }) => t.letGo({ working: true })],
    ['restart once it is let go', [], ({ t }) => { t.letGo({ working: true }); t.restart(); }],
    ['the tab closed', [], ({ v, sid }) => v.fire({ type: 'close', sid })],
  ]) { const w = await open(); w.say('one'); w.say('two'); act(w); assert.deepStrictEqual(w.entries(), left, how); w.m.perch.dispose(); }

  // ---- taken back with ×: its message is gone from the process, and its entry with it
  {
    const { m, v, sid, t, say, events, entries } = await open();
    say('one'); say('two'); say('three');
    v.fire({ type: 'unqueue', sid, qid: t.turnMessages[1].qid }); await until(() => events('unqueued').length);
    assert.deepStrictEqual([entries(), t.agent.waitingIds], [[['one', true], ['three', false]], [t.turnMessages[1].qid]]);
    m.perch.dispose();
  }
  // a × that came too late, a turn having taken the message up: its entry stays till that turn has answered. `dequeued`
  // may come behind the agent's answer to the ×, or not at all, as from the real one, which then has the bubble on its
  // list no longer (ClaudeAgent.unqueue)
  for (const says of [true, false]) {
    const { m, v, sid, t, say, events, entries } = await open();
    say('one'); say('two'); say('three');
    const a = t.agent, { qid } = t.turnMessages[1];
    a.unqueue = async () => ({ ok: false, why: 'taken' });
    v.fire({ type: 'unqueue', sid, qid }); await until(() => events('unqueued').length);
    assert.deepStrictEqual([events('unqueued')[0].ok, entries().map(([text]) => text)], [false, ['one', 'two', 'three']]);
    if (says) { a.emit({ kind: 'dequeued', qid }); assert.deepStrictEqual(entries(), [['one', true], ['two', true], ['three', false]]); }
    a.emit({ kind: 'result', ok: true, duration_ms: 1, models: [] }); assert.deepStrictEqual(entries(), [['three', false]]);
    m.perch.dispose();
  }
  // put back in the box, as when the gateway refused the key and Claude Code gives the message back: its entry goes as
  // well. One it doesn't give back it has yet to answer
  {
    const { m, t, say, events, entries } = await open();
    say('one'); say('two'); say('three');
    const a = t.agent, { interrupt, unqueue } = a, [, , { qid: stays }] = t.turnMessages; let left;
    a.unqueue = async (qid) => (qid === stays ? { ok: false, why: 'unsupported' } : unqueue.call(a, qid));
    a.interrupt = () => { left = entries(); interrupt.call(a); };
    a.emit({ kind: 'gatewayRefused', status: 401, message: 'no such key' }); await until(() => events('insert').length);
    assert.deepStrictEqual([left, events('insert')[0].text], [[['one', true], ['three', false]], 'one\n\ntwo']);
    m.perch.dispose();
  }

  // ---- nothing left to send, its only file gone: said, and what waits to go once goes with the next message
  {
    const { m, t, add, say, events } = await open({ kind: 'codex' }), gone = file('gone.txt');
    say('hi'); t.agent.finish(); t.switchVendor('claude', { handoff: { text: 'EARLIER', fits: true, messages: 1 } });
    t.records.push(RECORD); m.perch.showTldr(t, TLDR);
    const chips = add(gone); fs.rmSync(gone);
    say('', { chips }); assert.deepStrictEqual([events('note').pop().text, t.agent.sent, t.turnMessages, t.chips, events('user').length], ['1 file not found, so nothing was sent', [], [], [], 1]);
    say('next'); assert.deepStrictEqual([t.agent.sent.map(String), t.turnMessages[0].carried], [[`EARLIER\n\n${RECORD}\n\n${blockOf(TLDR)}\n\nnext`], { ...NOTHING, handoff: true, records: 1, tldr: true }]);
    // a picture is enough to send, its file gone or not
    const left = add(file('gone.txt')); fs.rmSync(gone); say('', { chips: left, images: [PIC] });
    assert.deepStrictEqual([t.agent.sent[1], t.agent.images[1], t.agent.shownAs[1]], ['', [SENT], { text: '', tag: '1 file not found' }]);
    // no words, no picture and no file make no message, and no file is missed
    const notes = events('note').length; assert.deepStrictEqual([t.compose('', [], [], null), events('note').length], [null, notes]);
    m.perch.dispose();
  }

  // ---- a tab whose oldest lines go as new ones come, past the 2000 it keeps: a queued message is still known by its
  // bubble, and has its file back with its words when the turn it waits on is refused
  {
    const { m, t, add, say, events } = await open(), notes = file('notes.txt');
    for (let i = 0; i < 2100; i++) t.post({ kind: 'text', text: `line ${i}` });
    say('one'); say('two', { chips: add(notes) });
    const a = t.agent, line = events('user')[1];
    assert.ok(t.history.length < 2100 && line.qid); assert.strictEqual(t.turnMessages[1].qid, line.qid);
    a.ended = true; a.emit({ kind: 'error', text: 'This session belongs to another account, so nothing was sent.' }); a.emit({ kind: 'busy', busy: false });
    assert.deepStrictEqual([events('insert').pop().text, t.chips.map((c) => c.path), t.agent !== a && t.agent.sent.map(String)], ['two', [notes], ['one']]);
    m.perch.dispose();
  }

  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
  console.log('SEND PARTS OK');
})().catch((e) => { console.error('SEND PARTS FAILED:', e.stack || e.message); process.exit(1); });
