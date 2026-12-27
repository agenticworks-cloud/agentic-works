'use strict';
// A tab's past from the end of its file (src/claudeEnd.js, note 281), and its phase, kept with how far the file was read
// (claudePhase, src/sessionStore.js): made-up sessions in a temporary folder, read by the Agent SDK's own reader.
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readEnd, piecesOf, traceAt, ENDS } = require('../src/claudeEnd');
const S = require('../src/sessionStore');

const claude = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-end-')), dir = path.join(claude, 'projects', '-w');
fs.mkdirSync(dir, { recursive: true });
process.env.CLAUDE_CONFIG_DIR = claude;   // where the SDK's reader looks
const sdkOnce = import('@anthropic-ai/claude-agent-sdk');

let made = 0;
/** A session's id and its file, with these lines: records, or text as it is. */
function session(lines) {
  const id = `aaaaaaaa-1111-4222-8333-${String(++made).padStart(12, '0')}`, file = path.join(dir, id + '.jsonl');
  fs.writeFileSync(file, lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l) + '\n')).join(''));
  return { id, file };
}
const base = (type, uuid, parentUuid, more) => Object.assign({ type, uuid, parentUuid, isSidechain: false, sessionId: 's', timestamp: '2026-12-01T00:00:00.000Z' }, more);
const user = (uuid, parent, text = 'say ' + uuid, more) => base('user', uuid, parent, Object.assign({ message: { role: 'user', content: text } }, more));
const said = (uuid, parent, { id = 'm-' + uuid, block = { type: 'text', text: 'answer ' + uuid } } = {}) => base('assistant', uuid, parent, { message: { id, role: 'assistant', model: 'claude-opus-5-6', content: [block] } });
const compacted = (uuid, compactMetadata = {}, more) => base('system', uuid, null, Object.assign({ subtype: 'compact_boundary', content: 'Conversation compacted', compactMetadata }, more));
/** `n` turns, each of about `size` bytes, from `parent` on: u<name>1, a<name>1, … */
function turns(name, n, parent, size = 1000) {
  const out = []; let last = parent;
  for (let i = 1; i <= n; i++) { out.push(user(`u${name}${i}`, last, 'x'.repeat(size)), said(`a${name}${i}`, `u${name}${i}`)); last = `a${name}${i}`; }
  return out;
}
const ends = [10000, 40000];

/** What readEnd gives with ends of 10 and 40 KB, beside what the SDK makes of the whole file, and how many ends it took. */
async function read(lines) {
  const sdk = await sdkOnce, { id, file } = session(lines); let tries = 0;
  const whole = await sdk.getSessionMessages(id, { includeSystemMessages: true });
  const end = await readEnd({ getSessionMessages: (...a) => { tries++; return sdk.getSessionMessages(...a); } }, id, file, { ends });
  return { id, file, sdk, whole, end, tries, ids: whole.map((m) => m.uuid) };
}
/** The end was enough, at the `tries`th, and it is what the SDK shows of the whole. */
async function enough(lines, tries, first) {
  const r = await read(lines);
  assert.ok(r.end, 'the end is enough');
  assert.deepStrictEqual(r.end.messages, r.whole);
  assert.deepStrictEqual([r.tries, r.ids[0]], [tries, first]);
  return r;
}
/** No end was enough: a tab's transcript is the SDK's own, from the whole file. */
async function tooShort(lines) {
  const r = await read(lines);
  assert.strictEqual(r.end, null);
  assert.strictEqual(r.tries, 2);
  return r;
}

test('the end alone, when a compaction is in it', async () => {
  const r = await enough([...turns('a', 90, null), compacted('c1'), user('s1', 'c1', 'the summary'), ...turns('b', 2, 's1')], 1, 'c1');
  assert.deepStrictEqual(r.ids, ['c1', 's1', 'ub1', 'ab1', 'ub2', 'ab2']);
  assert.ok(r.end.records.length < 30, 'not the whole file');
});

test('the messages a compaction kept from before it: read back to the first of them', async () => {
  const kept = (uuids) => ({ preservedMessages: { anchorUuid: 's1', uuids, allUuids: ['gone-1', ...uuids] } });
  const after = [user('s1', 'c1', 'the summary'), ...turns('b', 2, 's1')];
  const near = await enough([...turns('a', 90, null), compacted('c1', kept(['ua90', 'aa90'])), ...after], 1, 'c1');
  assert.deepStrictEqual(near.ids, ['c1', 's1', 'ua90', 'aa90', 'ub1', 'ab1', 'ub2', 'ab2']);
  await enough([...turns('a', 90, null), compacted('c1', kept(['ua78', 'aa78', 'ua90', 'aa90'])), ...after], 2, 'c1');   // the first of them is further back
  await tooShort([...turns('a', 90, null), compacted('c1', kept(['ua5', 'aa90'])), ...after]);
  await tooShort([...turns('a', 90, null), compacted('c1', kept(['ua90', 'not-in-the-file'])), ...after]);
});

test('an older compaction, which names only the first and the last it kept', async () => {
  const kept = (headUuid, tailUuid) => ({ preservedSegment: { headUuid, anchorUuid: 's1', tailUuid } });
  const after = [user('s1', 'c1', 'the summary'), ...turns('b', 2, 's1')];
  const r = await enough([...turns('a', 90, null), compacted('c1', kept('ua89', 'aa90')), ...after], 1, 'c1');
  assert.deepStrictEqual(r.ids.slice(0, 6), ['c1', 's1', 'ua89', 'aa89', 'ua90', 'aa90']);
  await enough([...turns('a', 90, null), compacted('c1', kept('ua78', 'aa90')), ...after], 2, 'c1');
});

test('the first message kept is one part of an answer: its other parts come too', async () => {
  // three tool calls of one answer, m-three; the compaction kept the last of them, and the first is just before the 10 KB
  // that are read first
  const call = (n, parent) => said('t' + n, parent, { id: 'm-three', block: { type: 'tool_use', id: 'tool-' + n, name: 'Read', input: { file_path: '/f' + n } } });
  const result = (n, size) => base('user', 'r' + n, 't' + n, { message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tool-' + n, content: 'y'.repeat(size) }] } });
  const bytes = (lines) => lines.reduce((n, l) => n + JSON.stringify(l).length + 1, 0);
  for (const kept of [{ preservedMessages: { anchorUuid: 's1', uuids: ['t3', 'r3'] } }, { preservedSegment: { headUuid: 't3', anchorUuid: 's1', tailUuid: 'r3' } }]) {
    const rest = (size) => [call(2, 't1'), call(3, 't2'), result(1, 10), result(2, 10), result(3, size), compacted('c1', kept), user('s1', 'c1', 'the summary'), said('z', 's1')];
    const last = rest(ends[0] - 100 - bytes(rest(0)));
    assert.ok(bytes(last) < ends[0] && bytes(last) + JSON.stringify(call(1, 'aa60')).length > ends[0], 'the second is in the first end, and the first is not');
    const r = await enough([...turns('a', 60, null), call(1, 'aa60'), ...last], 2, 'c1');
    assert.ok(r.ids.includes('t1') && r.ids.includes('t2'), 'the parts that the compaction does not name');
  }
});

test('taken back to before its last compaction, or never compacted: more is read, and in the end all', async () => {
  const back = [...turns('a', 90, null), compacted('c1'), user('s1', 'c1', 'the summary'), ...turns('b', 2, 's1'), user('n1', 'aa3', 'the other way'), said('n2', 'n1')];
  const r = await tooShort(back);
  assert.deepStrictEqual([r.ids[0], r.ids.slice(-3)], ['ua1', ['aa3', 'n1', 'n2']]);
  const shown = async (x) => (await S.loadTranscript('claude', x.id, { dir: '/w', sdk: x.sdk, claudeDir: claude })).events.filter((e) => e.kind === 'user').map((e) => e.text.slice(0, 20));
  assert.deepStrictEqual((await shown(r)).slice(-1), ['the other way']);
  await tooShort(turns('a', 90, null));
  // an end with nothing said in it
  assert.strictEqual((await tooShort([...turns('a', 5, null), ...Array.from({ length: 500 }, () => ({ type: 'custom-title', customTitle: 'x'.repeat(80), sessionId: 's' }))])).ids.length, 10);
  // short of the first end: the whole file is what was read, wherever the conversation begins
  assert.strictEqual((await enough(turns('a', 3, null), 1, 'ua1')).ids.length, 6);
  // taken back to its very start
  await enough([...turns('a', 90, null), user('n1', null, 'all over again'), said('n2', 'n1')], 1, 'n1');
  // taken back to between two compactions, both in the end
  await enough([...turns('a', 90, null), compacted('c1'), user('s1', 'c1', 'one'), said('k1', 's1'), compacted('c2'), user('s2', 'c2', 'two'), said('k2', 's2'), user('n1', 'k1', 'back'), said('n2', 'n1')], 1, 'c1');
});

test('a sub-agent\'s compaction is not the conversation\'s, and half a last line is no record', async () => {
  await enough([...turns('a', 90, null), compacted('c1'), user('s1', 'c1', 'the summary'), compacted('cs', {}, { isSidechain: true }), user('us', 'cs', 'a sub-agent\'s', { isSidechain: true }), said('z', 's1'), '{"type":"user","uuid":"half","parentUuid":"z","message":{"role":"us'], 1, 'c1');
});

test('loadTranscript: the end of a big file, its notices in their words; what the SDK says when the file can\'t be read', async () => {
  const sdk = await sdkOnce, asked = [];
  const notice = base('system', 'nt', 'ub1', { subtype: 'model_refusal_fallback', content: 'Another model answered.', originalModel: 'claude-opus-5-5', fallbackModel: 'claude-opus-4-8' });
  const { id, file } = session([...turns('a', 20, null, 500000), compacted('c1'), user('s1', 'c1', 'the summary'), user('ub1', 's1', 'go on'), notice, said('ab1', 'nt')]);
  assert.ok(fs.statSync(file).size > 2 * ENDS[0]);
  const api = { getSessionMessages: (x, o) => { asked.push(o); return sdk.getSessionMessages(x, o); } };
  const r = await S.loadTranscript('claude', id, { dir: '/w', sdk: api, claudeDir: claude });
  assert.deepStrictEqual(r, { events: [{ kind: 'user', text: 'the summary', queued: false }, { kind: 'user', text: 'go on', queued: false }, { kind: 'note', level: 'warn', text: 'Another model answered.' }, { kind: 'text', text: 'answer ab1' }], earlier: 0 });
  assert.deepStrictEqual((await S.loadTranscript('claude', id, { dir: '/w', sdk, claudeDir: claude, turns: true })).events.at(-1), { kind: 'turnEnd', at: 'ab1', session: 's' }, 'a tab\'s has its lines');
  assert.deepStrictEqual(asked.map((o) => !!o.sessionStore), [true], 'the SDK never reads the file itself');
  // every end is tried before the whole file: that one's size has room for the first alone
  assert.deepStrictEqual(ENDS.map((x) => x / 1048576), [4, 16, 64]);
  // an end that can't be read, or gives nothing: the SDK's own reading, from the tab's folder
  asked.length = 0;
  const failing = { getSessionMessages: async (x, o) => { asked.push(o); if (o.sessionStore) throw new Error('no stores'); return [{ type: 'user', uuid: 'u', message: { role: 'user', content: 'hi' } }]; } };
  assert.strictEqual((await S.loadTranscript('claude', id, { dir: '/w', sdk: failing, claudeDir: claude })).events[0].text, 'hi');
  assert.deepStrictEqual(asked[1], { dir: '/w', includeSystemMessages: true });
  const empty = session([]); asked.length = 0;
  await S.loadTranscript('claude', empty.id, { dir: '/w', sdk: { getSessionMessages: async (x, o) => { asked.push(o); return []; } }, claudeDir: claude });
  assert.deepStrictEqual(asked.map((o) => !!o.sessionStore), [true, false]);
});

test('piecesOf: whole lines, whatever their length, each piece with where it begins', async () => {
  const text = 'one\ntwo\n' + 'x'.repeat(50) + '\nfour\nhalf', { file } = session([text]);
  const got = async (from, piece) => { const out = []; for await (const p of piecesOf(file, from, { piece })) out.push([p.at, p.buf.toString()]); return out; };
  for (const piece of [1, 3, 8, 10, 1000]) {
    const pieces = await got(0, piece);
    assert.strictEqual(pieces.map((p) => p[1]).join(''), text.slice(0, -4), `pieces of ${piece}`);
    for (const [at, s] of pieces) assert.deepStrictEqual([text.slice(at, at + s.length), s.at(-1)], [s, '\n']);
  }
  assert.deepStrictEqual(await got(8, 1000), [[8, 'x'.repeat(50) + '\nfour\n']]);
  assert.notStrictEqual(await traceAt(file, 8), await traceAt(file, 4));
});

// ---- the phase
let calls = 0;
const skill = (name, args) => { const id = `sk-${++calls}`; return { id, call: said('w' + id, null, { block: { type: 'tool_use', id, name: 'Skill', input: Object.assign({ skill: name }, args ? { args } : {}) } }), result: base('user', 'r' + id, null, { message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'Launching skill' }] } }) }; };
const both = (...a) => { const s = skill(...a); return [s.call, s.result]; };
const ledgerCall = (plan) => said('l' + plan + ++calls, null, { block: { type: 'tool_use', id: 'b' + calls, name: 'Bash', input: { command: `cat /r/.superpowers/sdd/${plan}/progress.md` } } });
const ledger = (plan) => `/r/.superpowers/sdd/${plan}/progress.md`;
const add = (file, lines) => fs.appendFileSync(file, lines.map((l) => JSON.stringify(l) + '\n').join(''));
/** The place phases are kept, as the window's memory gives it back: a copy. */
const memory = () => { const m = new Map(), order = []; return { m, order, get: (id) => m.get(id), set: (id, v) => { order.push(id); m.set(id, JSON.parse(JSON.stringify(v))); } }; };
/** The older lines made to say Design, the last KB before `upTo` left as it is: a reading that goes on from there can't tell. */
function blank(file, upTo) { const h = fs.openSync(file, 'r+'), b = Buffer.alloc(upTo - 1024, 0x20); b.write(both('x:brainstorming').map((l) => JSON.stringify(l) + '\n').join('')); fs.writeSync(h, b, 0, b.length, 0); fs.closeSync(h); }

test('the phase is kept, and only what was added since is read', async () => {
  const kept = memory(), { id, file } = session([...both('x:writing-plans'), ...turns('a', 5, null)]);
  const read = () => S.claudePhase(id, { dir: '/w', claudeDir: claude, kept });
  assert.deepStrictEqual(await read(), { phase: 'Plan', skill: 'x:writing-plans' });
  const size = fs.statSync(file).size;
  assert.deepStrictEqual(kept.get(id), { at: size, trace: await traceAt(file, size), found: { phase: 'Plan', skill: 'x:writing-plans' }, ledgers: [] });
  blank(file, size);
  assert.deepStrictEqual(await read(), { phase: 'Plan', skill: 'x:writing-plans' }, 'nothing new');
  assert.strictEqual(kept.order.length, 1, 'and nothing to write');
  add(file, turns('b', 1, null));
  assert.deepStrictEqual(await read(), { phase: 'Plan', skill: 'x:writing-plans' }, 'new lines that say nothing of it');
  add(file, both('x:finishing-a-development-branch'));
  assert.deepStrictEqual(await read(), { phase: 'Finish', skill: 'x:finishing-a-development-branch' });
  assert.strictEqual(kept.get(id).at, fs.statSync(file).size);
  assert.deepStrictEqual(await S.claudePhase(id, { dir: '/w', claudeDir: claude }), { phase: 'Finish', skill: 'x:finishing-a-development-branch' }, 'nowhere to keep it: read all the same');
});

test('Build\'s ledgers go on from those kept, and of what a skill was given only the plan is', async () => {
  const kept = memory(), { id, file } = session([ledgerCall('old'), ...both('x:executing-plans', 'the secret word is swordfish, plan docs/plans/a.md please'), ledgerCall('a'), ...turns('a', 5, null)]);
  const read = () => S.claudePhase(id, { dir: '/w', claudeDir: claude, kept });
  assert.deepStrictEqual(await read(), { phase: 'Build', skill: 'x:executing-plans', args: 'the secret word is swordfish, plan docs/plans/a.md please', ledgers: [ledger('a'), ledger('old')] });
  assert.deepStrictEqual([kept.get(id).found, kept.get(id).ledgers], [{ phase: 'Build', skill: 'x:executing-plans', args: 'docs/plans/a.md' }, [ledger('a'), ledger('old')]]);
  blank(file, kept.get(id).at);
  add(file, [ledgerCall('b')]);
  assert.deepStrictEqual(await read(), { phase: 'Build', skill: 'x:executing-plans', args: 'docs/plans/a.md', ledgers: [ledger('b'), ledger('a'), ledger('old')] });
  // the ledgers named before a Build are its own once it comes, over two readings too
  const two = session([ledgerCall('a'), ...both('x:writing-plans')]);
  assert.deepStrictEqual(await S.claudePhase(two.id, { claudeDir: claude, kept }), { phase: 'Plan', skill: 'x:writing-plans' });
  add(two.file, both('x:executing-plans'));
  assert.deepStrictEqual(await S.claudePhase(two.id, { claudeDir: claude, kept }), { phase: 'Build', skill: 'x:executing-plans', ledgers: [ledger('a')] });
});

test('a skill whose result comes after the reading counts at the next one; a call long without one holds nothing up', async () => {
  const kept = memory(), wait = skill('x:executing-plans'), later = skill('x:writing-plans'), { id, file } = session([...both('x:brainstorming'), ...turns('a', 5, null), wait.call, later.call, later.result]);
  const read = () => S.claudePhase(id, { dir: '/w', claudeDir: claude, kept });
  assert.strictEqual((await read()).phase, 'Plan');
  assert.strictEqual(kept.get(id).at, fs.readFileSync(file).indexOf(JSON.stringify(wait.call)), 'from the call on, the next time');
  add(file, [wait.result]);
  assert.strictEqual((await read()).phase, 'Build');
  assert.strictEqual(kept.get(id).at, fs.statSync(file).size);
  const lost = session([skill('x:executing-plans').call, ...turns('a', 5, null, 1000000)]);
  assert.strictEqual(await S.claudePhase(lost.id, { claudeDir: claude, kept }), null);
  assert.strictEqual(kept.get(lost.id).at, fs.statSync(lost.file).size, 'a call that far back gets no result any more');
  // near the end of a file of several pieces, it still does
  const far = skill('x:executing-plans'), big = session([...turns('a', 10, null, 1000000), far.call]), readBig = () => S.claudePhase(big.id, { claudeDir: claude, kept });
  assert.strictEqual(await readBig(), null);
  add(big.file, [far.result]);
  assert.deepStrictEqual(await readBig(), { phase: 'Build', skill: 'x:executing-plans' });
});

test('a slash command sets it too, in the main conversation alone', async () => {
  const slash = (name, more) => user('u' + ++calls, null, `<command-name>/${name}</command-name>\n<command-args></command-args>`, more);
  const { id } = session([slash('x:writing-plans'), slash('x:brainstorming', { isSidechain: true })]);
  assert.deepStrictEqual(await S.claudePhase(id, { claudeDir: claude }), { phase: 'Plan', skill: 'x:writing-plans' });
});

test('a skill and its result in different pieces of a big file', async () => {
  const s = skill('x:writing-plans'), { id } = session([s.call, ...turns('a', 5, null, 1000000), s.result, ...turns('b', 5, null, 1000000)]);
  assert.deepStrictEqual(await S.claudePhase(id, { claudeDir: claude }), { phase: 'Plan', skill: 'x:writing-plans' });
});

test('a file that was cut since is read from its start', async () => {
  const kept = memory(), rest = [...both('x:brainstorming'), ...turns('a', 6, null)], { id, file } = session([...both('x:writing-plans'), ...turns('b', 5, null), ...rest]);
  const read = () => S.claudePhase(id, { dir: '/w', claudeDir: claude, kept });
  await read();
  const was = kept.get(id);
  fs.writeFileSync(file, rest.map((l) => JSON.stringify(l) + '\n').join(''));   // as trimming does (note 280)
  add(file, turns('c', 20, null));
  assert.ok(fs.statSync(file).size > was.at, 'longer than it was, by now');
  assert.strictEqual((await read()).phase, 'Design');
  assert.strictEqual(kept.get(id).at, fs.statSync(file).size);
  fs.writeFileSync(file, JSON.stringify(user('u', null)) + '\n');
  assert.strictEqual(await read(), null, 'shorter than what was read');
});

test('one session is read at a time, in the order asked, and one that fails doesn\'t stop the next', async () => {
  const kept = memory(), big = session([...turns('a', 5, null, 1000000), ...both('x:writing-plans')]), small = session(both('x:brainstorming')), bad = session(both('x:brainstorming'));
  const broken = Object.assign(memory(), { get() { throw new Error('made up'); } });
  const got = await Promise.all([S.claudePhase(big.id, { claudeDir: claude, kept }), S.claudePhase(bad.id, { claudeDir: claude, kept: broken }), S.claudePhase(small.id, { claudeDir: claude, kept })]);
  assert.deepStrictEqual(got.map((x) => x && x.phase), ['Plan', undefined, 'Design']);
  assert.deepStrictEqual(kept.order, [big.id, small.id]);
});
