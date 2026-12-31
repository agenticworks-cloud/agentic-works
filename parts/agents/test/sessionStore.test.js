'use strict';
// Past sessions and their names, against throwaway directories and a fake Agent SDK. No real ~/.claude or ~/.codex.
// a run that stops before it prints 'SESSIONS OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const assert = require('assert');
const fs = require('fs'); const os = require('os'); const path = require('path'); const zlib = require('zlib');
const S = require('../src/sessionStore');

const NOW = Date.parse('2026-09-29T19:40:00Z');
const mk = () => fs.mkdtempSync(path.join(os.tmpdir(), 'perch-sessions-'));
const meta = (id, cwd, o) => JSON.stringify({ timestamp: '2026-09-29T12:00:00Z', ordinal: 0, type: 'session_meta', payload: Object.assign({ id, session_id: id, cwd, source: 'exec', thread_source: 'user', base_instructions: { text: 'x'.repeat(4000) } }, o) });
const msg = (role, text) => JSON.stringify({ type: 'response_item', payload: { type: 'message', role, content: [{ type: role === 'assistant' ? 'output_text' : 'input_text', text }] } });
const ENV = '<environment_context>\n  <cwd>/w</cwd>\n</environment_context>';
function rollout(home, day, id, lines, mtime) {
  const dir = path.join(home, 'sessions', ...day.split('-')); fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `rollout-${day}T12-00-00-${id}.jsonl`); fs.writeFileSync(f, lines.join('\n') + '\n');
  fs.utimesSync(f, mtime / 1000, mtime / 1000);
  return f;
}

(async () => {
  // ---- names and times
  assert.deepStrictEqual([S.cleanTitle('  fix   the\n flush\tbug '), S.cleanTitle(''), S.cleanTitle(null), S.cleanTitle(undefined), S.cleanTitle(' \n ')], ['fix the flush bug', '', '', '', '']);
  assert.strictEqual(S.cleanTitle('a'.repeat(200)).length, S.MAX_TITLE);
  assert.strictEqual(S.cleanTitle('a'.repeat(S.MAX_TITLE - 1) + ' b'), 'a'.repeat(S.MAX_TITLE - 1), 'a cut that lands on a space does not leave it behind');
  const M = 60000, H = 60 * M, D = 24 * H;
  assert.deepStrictEqual([0, 59000, M, 59 * M, H, 23 * H, D, 29 * D, 30 * D, 364 * D, 365 * D, 800 * D, -5000].map((d) => S.ago(NOW - d, NOW)), ['now', 'now', '1m', '59m', '1h', '23h', '1d', '29d', '1mo', '12mo', '1y', '2y', 'now']);

  // ---- the start of a Codex rollout
  assert.deepStrictEqual(S.parseRolloutHead([meta('t1', '/w'), msg('developer', 'rules'), msg('user', ENV), msg('user', 'hello  there'), msg('assistant', 'hi'), msg('user', 'second')].join('\n')), { id: 't1', cwd: '/w', first: 'hello  there' }, 'the first thing the user wrote, not the environment block Codex writes in the user\'s role');
  assert.strictEqual(S.parseRolloutHead([meta('t1', '/w'), msg('user', 'fix this\n\n<ide_context>\nActive file: a.js\n</ide_context>')].join('\n')).first, 'fix this', 'the IDE context Perch attaches is not part of the name');
  assert.strictEqual(S.parseRolloutHead([meta('t1', '/w'), msg('user', ENV)].join('\n')).first, '', 'a thread in which nothing was said');
  assert.strictEqual(S.parseRolloutHead([meta('t1', '/w', { source: { subagent: { thread_spawn: { parent_thread_id: 't0' } } } }), msg('user', 'go')].join('\n')), null, 'a sub-agent\'s thread is not the user\'s');
  assert.strictEqual(S.parseRolloutHead([meta('t1', '/w', { thread_source: 'agent' }), msg('user', 'go')].join('\n')), null);
  assert.strictEqual(S.parseRolloutHead([meta('t1', '/w', { thread_source: undefined }), msg('user', 'go')].join('\n')).first, 'go', 'an older rollout does not say whose it is');
  for (const bad of ['', 'not json', msg('user', 'hello'), '{"type":"session_meta"}']) assert.strictEqual(S.parseRolloutHead(bad), null);
  assert.strictEqual(S.parseRolloutHead([meta('t1', '/w'), '{"torn', msg('user', 'ok')].join('\n')).first, 'ok', 'a torn line is skipped');

  // ---- Codex threads of a directory
  const home = mk();
  assert.deepStrictEqual(S.listCodex({ dir: '/w', home }), [], 'no Codex records at all');
  rollout(home, '2026-09-27', 'aaa', [meta('aaa', '/w'), msg('user', ENV), msg('user', 'oldest one')], NOW - 2 * D);
  rollout(home, '2026-09-29', 'bbb', [meta('bbb', '/w'), msg('user', ENV), msg('user', 'newest one')], NOW - M);
  rollout(home, '2026-09-28', 'ccc', [meta('ccc', '/elsewhere'), msg('user', 'another project')], NOW - D);
  rollout(home, '2026-09-28', 'ddd', [meta('ddd', '/w', { source: { subagent: {} } }), msg('user', 'spawned')], NOW - D);
  rollout(home, '2026-09-28', 'eee', [meta('eee', '/w'), msg('user', ENV)], NOW - D);
  rollout(home, '2026-09-28', 'fff', [meta('fff', '/w'), msg('user', 'x'.repeat(300))], NOW - 3 * H);
  fs.writeFileSync(path.join(home, 'sessions', '2026', '09', '28', 'rollout-broken.jsonl'), 'garbage\n');
  let got = S.listCodex({ dir: '/w', home });
  assert.deepStrictEqual(got.map((s) => [s.kind, s.id, s.title, s.named, s.updatedAt]), [['codex', 'bbb', 'newest one', false, NOW - M], ['codex', 'fff', 'x'.repeat(S.MAX_TITLE), false, NOW - 3 * H], ['codex', 'aaa', 'oldest one', false, NOW - 2 * D]], 'this directory\'s own threads, newest first');
  assert.deepStrictEqual(S.listCodex({ dir: '/w', home, limit: 2 }).map((s) => s.id), ['bbb', 'fff']);
  assert.deepStrictEqual(got.map((s) => path.relative(home, s.file)), ['sessions/2026/09/29/rollout-2026-09-29T12-00-00-bbb.jsonl', 'sessions/2026/09/28/rollout-2026-09-28T12-00-00-fff.jsonl', 'sessions/2026/09/27/rollout-2026-09-27T12-00-00-aaa.jsonl'], 'each with the file it is read from');
  assert.deepStrictEqual(got.map((s) => s.size), got.map((s) => fs.statSync(s.file).size), 'and how big that is (note 280)');
  assert.deepStrictEqual(S.listCodex({ home }).map((s) => s.id), ['bbb', 'fff', 'ccc', 'aaa'], 'every directory, when none is given');

  // a first message further in than the instructions are long is still found
  rollout(home, '2026-09-26', 'ggg', [meta('ggg', '/w', { base_instructions: { text: 'y'.repeat(100000) } }), msg('user', 'after long instructions')], NOW - 5 * D);
  assert.strictEqual(S.listCodex({ dir: '/w', home }).pop().title, 'after long instructions');

  // ---- Codex names: one line per naming, the last one wins
  assert.strictEqual(S.codexNames(home).size, 0);
  assert.strictEqual(await S.renameSession('codex', 'aaa', '  Flush   bug ', { home, now: NOW }), 'Flush bug');
  const index = path.join(home, 'session_index.jsonl');
  assert.strictEqual(fs.readFileSync(index, 'utf8'), '{"id":"aaa","thread_name":"Flush bug","updated_at":"2026-09-29T19:40:00.000Z"}\n', 'written the way Codex writes it');
  fs.appendFileSync(index, '{"id":"bbb","thread_name":"Named by Codex","updated_at":"2026-09-29T19:41:00Z"}');    // no line break after it
  await S.renameSession('codex', 'aaa', 'Flush bug, again', { home, now: NOW });
  assert.deepStrictEqual(fs.readFileSync(index, 'utf8').split('\n').map((l) => l && JSON.parse(l).thread_name), ['Flush bug', 'Named by Codex', 'Flush bug, again', ''], 'appended on a line of its own; nothing is rewritten');
  fs.appendFileSync(index, '{"torn\n{"id":"zzz","thread_name":"   "}\n{"thread_name":"no id"}\n');
  assert.deepStrictEqual([...S.codexNames(home)], [['aaa', 'Flush bug, again'], ['bbb', 'Named by Codex']]);
  got = S.listCodex({ dir: '/w', home });
  assert.deepStrictEqual(got.map((s) => [s.id, s.title, s.named]), [['bbb', 'Named by Codex', true], ['fff', 'x'.repeat(S.MAX_TITLE), false], ['aaa', 'Flush bug, again', true], ['ggg', 'after long instructions', false]], 'a name replaces the first message, and does not change the order');
  const fresh = path.join(mk(), 'not-there-yet');
  await S.renameSession('codex', 'aaa', 'first name', { home: fresh, now: NOW });
  assert.deepStrictEqual([...S.codexNames(fresh)], [['aaa', 'first name']], 'the index is made if it is missing');

  // ---- Claude, through the Agent SDK
  const calls = [];
  const sdk = {
    listSessions: async (o) => { calls.push(['list', o]); return [
      { sessionId: 'c-1', summary: 'Perch session name and loading', customTitle: 'Perch session name and loading', lastModified: NOW - 2 * M, firstPrompt: 'how do i change the session name', fileSize: 90000000 },
      { sessionId: 'c-2', summary: 'continue', lastModified: NOW - 4 * H, fileSize: 70000 },
      { sessionId: 'c-3', summary: '', firstPrompt: ' only a \n first prompt ', lastModified: NOW - 9 * D },
      { sessionId: 'c-4', summary: '', lastModified: NOW },
      { summary: 'no id', lastModified: NOW },
    ]; },
    renameSession: async (...a) => { calls.push(['rename', ...a]); },
  };
  // each with the file Claude Code keeps it in: under projects/, in the folder named for the directory it ran in, else found
  // in whichever project folder has it (a long path's folder name is shortened); '' when none has
  const claudeHome = mk();
  const proj = (name, id) => { const d = path.join(claudeHome, 'projects', name); fs.mkdirSync(d, { recursive: true }); const f = path.join(d, id + '.jsonl'); fs.writeFileSync(f, '{}\n'); return f; };
  const f1 = proj('-w', 'c-1'), f2 = proj('-w-shortened-abc123', 'c-2');
  assert.deepStrictEqual(await S.listClaude({ dir: '/w', limit: 7, sdk, claudeHome }), [
    { kind: 'claude', id: 'c-1', title: 'Perch session name and loading', named: true, updatedAt: NOW - 2 * M, file: f1, size: 90000000 },
    { kind: 'claude', id: 'c-2', title: 'continue', named: false, updatedAt: NOW - 4 * H, file: f2, size: 70000 },
    { kind: 'claude', id: 'c-3', title: 'only a first prompt', named: false, updatedAt: NOW - 9 * D, file: '', size: undefined },
  ], 'a session with nothing to call it is left out; each with its size, where the SDK says it');
  // a file holding a title and no conversation, which `claude -p` told to keep no session has left,
  // is no session, and takes no place among the newest asked for (Sean, 2026-12-22: 1,655 of them hid a day's sessions)
  {
    const stub = (i) => ({ sessionId: 'stub-' + i, summary: 'Title only', customTitle: 'Title only', lastModified: NOW - i, fileSize: 110 });
    const real = (id, o) => Object.assign({ sessionId: id, summary: id, lastModified: NOW - M, fileSize: 9000000, createdAt: NOW - H }, o);
    const rows = [stub(1), stub(2), real('r-1'), stub(3), stub(4), real('r-2', { firstPrompt: 'hi' }), real('r-3')], asked = [];
    const many = { listSessions: async (o) => { asked.push(o); return rows.slice(0, o.limit); } }, ids = async (limit) => (await S.listClaude({ dir: '/w', limit, sdk: many, claudeHome })).map((x) => x.id);
    assert.deepStrictEqual([await ids(2), asked.splice(0)], [['r-1', 'r-2'], [{ dir: '/w', limit: 2 }, { dir: '/w' }]], 'the newest two sessions; all are asked for once any was left out');
    assert.deepStrictEqual([await ids(9), asked.splice(0)], [['r-1', 'r-2', 'r-3'], [{ dir: '/w', limit: 9 }]], 'all of them there already: not asked again');
    // kept: a small file with a first message or a start, and a large one the SDK, reading its ends, found neither in
    rows.splice(0, 9, real('small-said', { fileSize: 300, createdAt: undefined, firstPrompt: 'hi' }), real('small-began', { fileSize: 300 }), real('large', { createdAt: undefined }), real('size not told', { createdAt: undefined, fileSize: undefined }));
    assert.deepStrictEqual([await ids(4), asked.length], [['small-said', 'small-began', 'large', 'size not told'], 1]);
    // the newest and the oldest asked for are sessions, as a tab in use is the newest, with one of a title alone between
    // them: all are asked for still
    asked.splice(0);
    rows.splice(0, 9, real('in use'), stub(5), real('closed-1'), real('closed-2'));
    assert.deepStrictEqual([await ids(3), asked.splice(0)], [['in use', 'closed-1', 'closed-2'], [{ dir: '/w', limit: 3 }, { dir: '/w' }]], 'one of a title alone, neither first nor last');
    // from 64 KB a file is kept though the SDK found neither in it (it reads 64 KB at each end); a byte under, left out
    rows.splice(0, 9, real('64 KB', { createdAt: undefined, fileSize: 65536 }), real('a byte under', { createdAt: undefined, fileSize: 65535 }));
    assert.deepStrictEqual([await ids(9), asked.splice(0)], [['64 KB'], [{ dir: '/w', limit: 9 }]], 'kept from 64 KB');
  }
  assert.strictEqual(S.claudeProjectDir('/git/my.repo_x', claudeHome), path.join(claudeHome, 'projects', '-git-my-repo-x'), 'the folder name: every character but letters and digits a dash');
  assert.deepStrictEqual(calls.pop(), ['list', { dir: '/w', limit: 7 }]);
  assert.strictEqual(await S.renameSession('claude', 'c-2', ' TLT  flush ', { dir: '/w', sdk }), 'TLT flush');
  assert.deepStrictEqual(calls.pop(), ['rename', 'c-2', 'TLT flush', { dir: '/w' }]);

  // ---- both together
  const both = await S.listSessions({ dir: '/w', home, sdk });
  assert.deepStrictEqual(both.sessions.map((s) => s.kind + ':' + s.id), ['codex:bbb', 'claude:c-1', 'codex:fff', 'claude:c-2', 'codex:aaa', 'codex:ggg', 'claude:c-3'], 'one list, newest first');
  assert.deepStrictEqual(both.failed, []);
  const half = await S.listSessions({ dir: '/w', home, sdk: { listSessions: async () => { throw new Error('no claude'); } } });
  assert.deepStrictEqual([half.sessions.map((s) => s.id), half.failed], [['bbb', 'fff', 'aaa', 'ggg'], ['claude']], 'one agent\'s records failing does not hide the other\'s');

  // ---- forking: a Claude session copied into a new one, through the Agent SDK; Codex's SDK has no way to
  const forks = [];
  const fsdk = { forkSession: async (id, o) => { forks.push([id, o]); return { sessionId: 'c-9' }; } }, claudeDir = path.join(home, 'no-claude');
  assert.deepStrictEqual(await S.forkSession('claude', 'c-2', { dir: '/w', sdk: fsdk, claudeDir, title: '  gate run  (fork) ' }), { id: 'c-9', title: 'gate run (fork)' });
  assert.deepStrictEqual(forks.pop(), ['c-2', { dir: '/w', title: 'gate run (fork)' }], 'the whole conversation, under the new name');
  assert.deepStrictEqual(await S.forkSession('claude', 'c-2', { dir: '/w', sdk: fsdk, claudeDir, title: 'gate run (fork)', upTo: 'a-7' }), { id: 'c-9', title: 'gate run (fork)' });
  assert.deepStrictEqual(forks.pop(), ['c-2', { dir: '/w', title: 'gate run (fork)', upToMessageId: 'a-7' }], 'up to and including that message (note 221)');
  await assert.rejects(S.forkSession('codex', 'x', { dir: '/w' }), /Codex sessions cannot be forked here/);
  await assert.rejects(S.forkSession('claude', '', { dir: '/w', sdk: fsdk }), /has not started yet/);
  await assert.rejects(S.forkSession('claude', 'c-2', { dir: '/w', sdk: {} }), /cannot fork a session/);

  // ---- what cannot be named
  calls.length = 0;
  await assert.rejects(S.renameSession('claude', 'c-1', '  \n ', { sdk }), /cannot be empty/);
  await assert.rejects(S.renameSession('codex', '', 'x', { home }), /has not started/);
  await assert.rejects(S.renameSession('gemini', 'g', 'x', { home }), /Unknown agent/);
  await assert.rejects(S.renameSession('claude', 'c-1', 'x', { sdk: { renameSession: async () => { throw new Error('Session c-1 not found'); } } }), /not found/, 'a failure to write is the caller\'s to report');
  assert.deepStrictEqual(calls, [], 'nothing is written for a name that is refused');

  // ---- the transcript of a past session, as the events a live one produces
  const U = (content, o) => Object.assign({ type: 'user', message: { role: 'user', content }, parent_tool_use_id: null }, o);
  const A = (content, o) => Object.assign({ type: 'assistant', message: { role: 'assistant', content }, parent_tool_use_id: null }, o);
  const long = 'z'.repeat(5000);
  assert.deepStrictEqual(S.claudeEvents([
    U('plain words'),
    U([{ type: 'text', text: '<system-reminder>\nnot the user\n</system-reminder>' }, { type: 'image', source: {} }, { type: 'text', text: ' look at this ' }]),
    A([{ type: 'thinking', thinking: '' }, { type: 'thinking', thinking: 'hm' }, { type: 'text', text: 'Checking.' }, { type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'ls' } }, { type: 'tool_use', id: 't2', name: 'Write', input: { content: long } }]),
    U([{ type: 'tool_result', tool_use_id: 't1', content: 'a\nb' }, { type: 'tool_result', tool_use_id: 't2', is_error: true, content: [{ type: 'text', text: long }, { type: 'image' }] }]),
    U([{ type: 'text', text: 'inside a sub-agent' }], { parent_tool_use_id: 't9' }),
    U('<command-name>/compact</command-name>\n<command-message>compact</command-message>\n<command-args>keep the plan</command-args>'),
    U('<local-command-stdout>Compacted</local-command-stdout>'),
    U([{ type: 'image', source: {} }]),
    A([{ type: 'text', text: 'one' }, { type: 'text', text: 'two' }]),
    { type: 'system', message: { content: 'boundary' } }, null, { type: 'user' },
  ]), [
    { kind: 'user', text: 'plain words', queued: false },
    { kind: 'user', text: 'look at this', queued: false, images: 1 },
    { kind: 'thinking', text: 'hm' }, { kind: 'tool_use', id: 't1', name: 'Bash', input: { command: 'ls' } }, { kind: 'tool_use', id: 't2', name: 'Write', input: JSON.stringify({ content: long }, null, 1).slice(0, 2000) + '…' }, { kind: 'text', text: 'Checking.' },
    { kind: 'tool_result', id: 't1', isError: false, text: 'a\nb', truncated: false }, { kind: 'tool_result', id: 't2', isError: true, text: long.slice(0, 4000), truncated: true },
    { kind: 'user', text: '/compact keep the plan', queued: false },
    { kind: 'user', text: '', queued: false, images: 1 },
    { kind: 'text', text: 'one\ntwo' },
  ], 'what Claude Code wrote in the user\'s name is not shown as the user\'s; sealed thinking is not shown as empty');

  const item = (payload) => JSON.stringify({ type: 'response_item', payload });
  const roll = [meta('hhh', '/w'), msg('developer', 'rules'), msg('user', ENV), msg('user', 'fix this\n\n<ide_context>\nActive file: a.js\n</ide_context>'),
    item({ type: 'reasoning', summary: [], encrypted_content: 'sealed' }), item({ type: 'reasoning', summary: [{ type: 'summary_text', text: 'thinking aloud' }] }),
    item({ type: 'function_call', name: 'shell', call_id: 'c1', arguments: '{"command":["ls"]}' }), item({ type: 'function_call_output', call_id: 'c1', output: 'a.js' }),
    item({ type: 'custom_tool_call', name: 'exec', call_id: 'c2', input: 'text(1)' }), item({ type: 'custom_tool_call_output', call_id: 'c2', output: [{ type: 'input_text', text: 'Output:\n' }, { type: 'input_text', text: long }] }),
    JSON.stringify({ type: 'event_msg', payload: { type: 'agent_message', message: 'Done.' } }), '{"torn',
    item({ type: 'message', role: 'user', content: [{ type: 'input_image', image_url: 'data:' }] }), msg('assistant', 'Done.')];
  const expected = [
    { kind: 'user', text: 'fix this', queued: false, tag: 'a.js' }, { kind: 'thinking', text: 'thinking aloud' },
    { kind: 'tool_use', id: 'c1', name: 'shell', input: { command: ['ls'] } }, { kind: 'tool_result', id: 'c1', isError: false, text: 'a.js', truncated: false },
    { kind: 'tool_use', id: 'c2', name: 'exec', input: 'text(1)' }, { kind: 'tool_result', id: 'c2', isError: false, text: ('Output:\n' + long).slice(0, 4000), truncated: true },
    { kind: 'user', text: '', queued: false, images: 1 }, { kind: 'text', text: 'Done.' },
  ];
  assert.deepStrictEqual(S.codexEvents(roll.join('\n')), expected, 'each thing once: Codex records a message both as an item and as an event');
  assert.deepStrictEqual([S.codexEvents(''), S.codexEvents(null), S.claudeEvents(null)], [[], [], []]);

// ---- note 221: each turn of a record ends with a line, which knows the turn's last message
const CM = (type, content, uuid, o) => Object.assign({ type, uuid, session_id: 's-1', parent_tool_use_id: null, message: { role: type, content } }, o);
const turns = [
  CM('assistant', [{ type: 'text', text: 'the end of a turn cut short' }], 'a0'),
  CM('user', 'first', 'u1'),
  CM('assistant', [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'ls' } }], 'a1'),
  CM('user', [{ type: 'tool_result', tool_use_id: 't1', content: 'x' }], 'r1'),
  CM('assistant', [{ type: 'text', text: 'done' }], 'a2'),
  CM('assistant', [{ type: 'text', text: 'a sub-agent' }], 'z9', { parent_tool_use_id: 't1' }),
  CM('user', 'second', 'u2'),
];
assert.deepStrictEqual(S.claudeEvents(turns, null, { turns: true }), [
  { kind: 'text', text: 'the end of a turn cut short' }, { kind: 'turnEnd', at: 'a0', session: 's-1' },
  { kind: 'user', text: 'first', queued: false }, { kind: 'tool_use', id: 't1', name: 'Bash', input: { command: 'ls' } },
  { kind: 'tool_result', id: 't1', isError: false, text: 'x', truncated: false }, { kind: 'text', text: 'done' },
  { kind: 'turnEnd', at: 'a2', session: 's-1' },
  { kind: 'user', text: 'second', queued: false }, { kind: 'turnEnd', at: 'u2', session: 's-1' },
], "a turn ends before the next prompt, and at the end; never at a sub-agent's message");
assert(!S.claudeEvents(turns).some((e) => e.kind === 'turnEnd'), 'only when asked');
// ---- note 630: the TL;DR block sent ahead of his words is drawn again as the TL;DR it was
{
  const IL = require('../src/itemLines');
  const t = { lines: ['Ben Carter asks about the Acme invoice.', 'Ana Silva has not answered.'], count: 12, unit: 'message', to: '2026-12-17T14:01:00.000Z' };
  const block = IL.blockOf(t), label = IL.labelOf(t);
  const shown = { kind: 'tldr', lines: t.lines, label };
  const ide = '\n\n<ide_context>\nActive file: docs/notes/129.md (markdown)\nCursor: line 7\n</ide_context>';
  const sent = [CM('user', 'About X.\n\n' + block + '\n\nwhat now?', 'u1'), CM('assistant', [{ type: 'text', text: 'soon' }], 'a1')];
  assert.deepStrictEqual(S.claudeEvents(sent), [shown, { kind: 'user', text: 'About X.\n\nwhat now?', queued: false }, { kind: 'text', text: 'soon' }], 'the block, then his words without it');
  assert.deepStrictEqual(S.claudeEvents(sent, null, { turns: true }), [shown, { kind: 'user', text: 'About X.\n\nwhat now?', queued: false }, { kind: 'text', text: 'soon' }, { kind: 'turnEnd', at: 'a1', session: 's-1' }], 'one turnEnd, after the text');
  assert.deepStrictEqual(S.claudeEvents([CM('assistant', [{ type: 'text', text: 'before' }], 'a0'), CM('user', block + '\n\nnext', 'u2')], null, { turns: true }),
    [{ kind: 'text', text: 'before' }, { kind: 'turnEnd', at: 'a0', session: 's-1' }, shown, { kind: 'user', text: 'next', queued: false }, { kind: 'turnEnd', at: 'u2', session: 's-1' }], 'the earlier turn ends before the block');
  assert.deepStrictEqual(S.claudeEvents([CM('user', block + '\n\nwhy?' + ide, 'u3')]), [shown, { kind: 'user', text: 'why?', queued: false, tag: '129.md' }], 'IDE context after his words keeps its tag');
  assert.deepStrictEqual(S.claudeEvents([CM('user', 'hello\n\nthere', 'u4')]), [{ kind: 'user', text: 'hello\n\nthere', queued: false }], 'no block: as before');
  assert.deepStrictEqual(S.claudeEvents([CM('user', '<tldr_ahead>x</tldr_ahead>\n\nhi', 'u5')]).map((e) => e.kind), ['user'], 'not in the shape: not drawn');
}
assert.deepStrictEqual(S.codexEvents([msg('user', 'a'), msg('assistant', 'A'), msg('user', 'b')].join('\n'), { turns: true }),
  [{ kind: 'user', text: 'a', queued: false }, { kind: 'text', text: 'A' }, { kind: 'turnEnd' }, { kind: 'user', text: 'b', queued: false }, { kind: 'turnEnd' }]);
{ const sdk = { getSessionMessages: async () => [CM('user', 'hi', 'u1'), CM('assistant', [{ type: 'text', text: 'yo' }], 'a1')] }, claudeDir = path.join(home, 'no-claude');
  assert.deepStrictEqual((await S.loadTranscript('claude', 's-1', { dir: '/w', sdk, claudeDir, turns: true })).events,
    [{ kind: 'user', text: 'hi', queued: false }, { kind: 'text', text: 'yo' }, { kind: 'turnEnd', at: 'a1', session: 's-1' }], 'read for a tab: with its lines');
  assert.strictEqual((await S.loadTranscript('claude', 's-1', { dir: '/w', sdk, claudeDir })).events.length, 2, 'read for anything else: as before'); }
// a turn's end is no entry: the newest `limit` entries, and the count of those before them, leave it out; one still closes
// the turn the cut starts in (a record cut short)
{ const sdk = { getSessionMessages: async () => [CM('user', 'hi', 'u1'), CM('assistant', [{ type: 'text', text: 'yo' }], 'a1'), CM('user', 'again', 'u2'), CM('assistant', [{ type: 'text', text: 'more' }], 'a2')] }, claudeDir = path.join(home, 'no-claude');
  const read = async (limit) => { const r = await S.loadTranscript('claude', 's-1', { dir: '/w', sdk, claudeDir, turns: true, limit }); return [r.events, r.earlier]; };
  const end1 = { kind: 'turnEnd', at: 'a1', session: 's-1' }, second = [{ kind: 'user', text: 'again', queued: false }, { kind: 'text', text: 'more' }, { kind: 'turnEnd', at: 'a2', session: 's-1' }];
  assert.deepStrictEqual(await read(3), [[{ kind: 'text', text: 'yo' }, end1, ...second], 1], 'three entries, the cut turn closed; one before them');
  assert.deepStrictEqual(await read(2), [second, 2], 'two entries: the turn before them gone, its end with it');
  assert.deepStrictEqual(await read(0), [[], 4]); }

  rollout(home, '2026-09-25', 'hhh', roll, NOW - 6 * D);
  assert.deepStrictEqual(await S.loadTranscript('codex', 'hhh', { home }), { events: expected, earlier: 0 });
  assert.deepStrictEqual(await S.loadTranscript('codex', 'hhh', { home, limit: 3 }), { events: expected.slice(5), earlier: 5 }, 'the most recent, and how many came before');
  assert.deepStrictEqual(await S.loadTranscript('codex', 'hh', { home }), { events: [], earlier: 0 }, 'an id is matched whole');
  assert.deepStrictEqual(await S.loadTranscript('codex', 'gone', { home: path.join(home, 'nowhere') }), { events: [], earlier: 0 });
  // a thread's whole record, read at once (a thread handed over whole, note 230): none for a thread with no file, or no
  // sessions folder at all. Asked to tell them apart (strict), a sessions folder that can't be listed is not "no record"
  assert.deepStrictEqual([S.codexTranscript('hhh', { home }), S.codexTranscript('hhh', { home, strict: true })], [expected, expected]);
  assert.deepStrictEqual([S.codexTranscript('gone', { home, strict: true }), S.codexTranscript('gone', { home: path.join(home, 'nowhere'), strict: true })], [[], []]);
  if (process.getuid && process.getuid() !== 0) {   // root lists an unreadable folder all the same
    for (const dir of [path.join(home, 'sessions'), path.join(home, 'sessions', '2026', '09')]) {
      fs.chmodSync(dir, 0o000);
      try {
        assert.deepStrictEqual(S.codexTranscript('hhh', { home }), [], 'unlisted reads as none, as it always has');
        assert.throws(() => S.codexTranscript('hhh', { home, strict: true }), /EACCES/, dir);
      } finally { fs.chmodSync(dir, 0o755); }
    }
    assert.deepStrictEqual(S.codexTranscript('hhh', { home, strict: true }), expected);
  }
  const asked = [];
  const reader = { getSessionMessages: async (...a) => { asked.push(a); return [U('hi'), A([{ type: 'text', text: 'hello' }])]; } };
  assert.deepStrictEqual(await S.loadTranscript('claude', 'c-1', { dir: '/w', sdk: reader, claudeDir: path.join(home, 'no-claude') }), { events: [{ kind: 'user', text: 'hi', queued: false }, { kind: 'text', text: 'hello' }], earlier: 0 });
  assert.deepStrictEqual(asked, [['c-1', { dir: '/w', includeSystemMessages: true }]], 'with the system records too: where Claude Code\'s notices were said');
  assert.deepStrictEqual(await S.loadTranscript('claude', '', { sdk: reader }), { events: [], earlier: 0 });
  await assert.rejects(S.loadTranscript('claude', 'c-1', { sdk: { getSessionMessages: async () => { throw new Error('unreadable'); } } }), /unreadable/);
  // a session that has moved into a worktree. Claude Code moves a session's record into the worktree's own project folder
  // when the session enters one (EnterWorktree). The Agent SDK finds a session from a folder only in that folder's records
  // (and its repository's worktrees'), and from no folder in all of them, as this stand-in does. Asked from the folder the
  // session began in, a tab's, it is found all the same; a session found from the tab's folder is still asked from there.
  {
    const kept = { 'c-moved': '/u/repo/.claude/worktrees/wt', 'c-home': '/u' };   // session -> the folder its record is under
    const found = (id, o) => !!kept[id] && (!o || !o.dir || o.dir === kept[id]);
    const said = [];
    const missing = (id) => { throw new Error(`Session ${id} not found`); };
    const moved = {
      getSessionMessages: async (id, o) => { said.push(['messages', id, o]); return found(id, o) ? [U('hi ' + id), A([{ type: 'text', text: 'hello' }])] : []; },
      getSessionInfo: async (id, o) => { said.push(['info', id, o]); return found(id, o) ? { sessionId: id, customTitle: 'log/telemetry' } : undefined; },
      renameSession: async (id, title, o) => { said.push(['rename', id, o]); if (!found(id, o)) missing(id); },
      forkSession: async (id, o) => { said.push(['fork', id, o]); if (!found(id, o)) missing(id); return { sessionId: 'c-fork' }; },
      deleteSession: async (id, o) => { said.push(['delete', id, o]); if (!found(id, o)) missing(id); },
    };
    const noClaude = path.join(home, 'no-claude');
    for (const id of ['c-moved', 'c-home']) {
      assert.deepStrictEqual((await S.loadTranscript('claude', id, { dir: '/u', sdk: moved, claudeDir: noClaude })).events, [{ kind: 'user', text: 'hi ' + id, queued: false }, { kind: 'text', text: 'hello' }], id + ': its transcript, asked from the tab\'s folder');
      assert.deepStrictEqual(await S.titleOf('claude', id, { dir: '/u', sdk: moved }), { title: 'log/telemetry', named: true }, id + ': its title');
      assert.strictEqual(await S.renameSession('claude', id, 'telemetry', { dir: '/u', sdk: moved }), 'telemetry', id + ': renamed');
      assert.deepStrictEqual(await S.forkSession('claude', id, { dir: '/u', sdk: moved, claudeDir: noClaude }), { id: 'c-fork', title: '' }, id + ': forked');
      await S.deleteSession('claude', id, { dir: '/u', sdk: moved, claudeDir: noClaude });
    }
    const asks = (verb, id) => said.filter((c) => c[0] === verb && c[1] === id).map((c) => c[2] && c[2].dir);
    assert.deepStrictEqual(['messages', 'rename', 'fork', 'delete'].map((v) => asks(v, 'c-home')), [['/u'], ['/u'], ['/u'], ['/u']], 'found from the tab\'s folder: asked from there, once');
    assert.deepStrictEqual(['rename', 'fork', 'delete'].map((v) => asks(v, 'c-moved')), [[undefined], [undefined], [undefined]], 'moved: what changes it is asked once, from no folder');
    assert.deepStrictEqual((await S.loadTranscript('claude', 'c-gone', { dir: '/u', sdk: moved, claudeDir: noClaude })).events, [], 'no record anywhere: nothing, as before');
    assert.strictEqual(await S.titleOf('claude', 'c-gone', { dir: '/u', sdk: moved }), null);
    await assert.rejects(S.renameSession('claude', 'c-gone', 'x', { dir: '/u', sdk: moved }), /not found/, 'no record anywhere: the SDK\'s own failure');
  }
  // a name that holds the context block a tab adds to what it sends. Claude Code's /rename takes what follows it as the
  // name, and a tab added its block after a bare /rename (Sean, 2026-12-01: the "tenant isolation" tab), so the record's
  // name was the block. Such a name is not the user's: the title is the record's without the block, and a named tab gives
  // its record its name again (syncTitle). A first prompt is shown without the block too.
  {
    const BLOCK = '<ide_context>\nActive file: notes/x.md (markdown)\nCursor: line 10\n</ide_context>';
    const FLAT = 'auth work <ide_context> Active file: notes/x.md (markdown) Cursor: line 10 </ide_context>';   // newer Claude Code makes a name one line
    const rows = {
      'c-block': { customTitle: BLOCK, summary: BLOCK, firstPrompt: 'let\'s pick up the import\n\n' + BLOCK },
      'c-after': { customTitle: FLAT, summary: FLAT, firstPrompt: 'hi' },
      'c-clean': { customTitle: 'auth work', summary: 'auth work', firstPrompt: 'hi\n\n' + BLOCK },
      'c-first': { summary: 'fix the import\n\n' + BLOCK, firstPrompt: 'fix the import\n\n' + BLOCK },
    };
    const sdk = {
      getSessionInfo: async (id) => rows[id] && Object.assign({ sessionId: id }, rows[id]),
      listSessions: async () => Object.keys(rows).map((id) => Object.assign({ sessionId: id, lastModified: NOW }, rows[id])),
    };
    const want = { 'c-block': ['let\'s pick up the import', false], 'c-after': ['auth work', false], 'c-clean': ['auth work', true], 'c-first': ['fix the import', false] };
    for (const id of Object.keys(rows)) assert.deepStrictEqual(await S.titleOf('claude', id, { dir: '/w', sdk }), { title: want[id][0], named: want[id][1] }, id);
    assert.deepStrictEqual((await S.listClaude({ dir: '/w', sdk, claudeHome: mk() })).map((r) => [r.id, r.title, r.named]), Object.keys(rows).map((id) => [id, ...want[id]]), 'the list says the same');
  }
  // the phase across compactions: the SDK returns only what follows the last compact_boundary, so the phase is read from
  // the session's own file, main conversation only (a sub-agent's records are isSidechain), a Skill call once its result is ok
  {
    const claudeDir = mk(), proj = path.join(claudeDir, 'projects', '-w'); fs.mkdirSync(proj, { recursive: true });
    try {
      const rec = (o) => JSON.stringify(Object.assign({ isSidechain: false, sessionId: 'c-cmp' }, o));
      const skill = (id, name, side) => rec({ type: 'assistant', isSidechain: !!side, message: { role: 'assistant', content: [{ type: 'tool_use', id, name: 'Skill', input: { skill: name } }] } });
      const result = (id, error, side) => rec({ type: 'user', isSidechain: !!side, message: { role: 'user', content: [Object.assign({ type: 'tool_result', tool_use_id: id, content: error ? 'Unknown skill' : 'Launching skill' }, error ? { is_error: true } : {})] }, toolUseResult: { success: !error } });
      fs.writeFileSync(path.join(proj, 'c-cmp.jsonl'), [
        JSON.stringify({ type: 'api-request-shape', shape: { tools: [{ name: 'Skill', description: 'skills' }] } }),   // the tool list names Skill too
        rec({ type: 'user', message: { role: 'user', content: '<command-name>/trivialpowers:brainstorming</command-name>\n<command-message>brainstorming</command-message>\n<command-args>the flush fix</command-args>' } }),
        skill('s1', 'trivialpowers:writing-plans'), result('s1'),
        skill('s2', 'trivialpowers:finishing-a-development-branch'), result('s2', true),   // failed: does not count
        skill('s3', 'trivialpowers:executing-plans'),                                        // no result yet: does not count
        rec({ type: 'system', subtype: 'compact_boundary', content: 'Conversation compacted', parentUuid: null }),
        skill('s4', 'trivialpowers:subagent-driven-development', true), result('s4', false, true),   // a sub-agent's own
        rec({ type: 'user', message: { role: 'user', content: 'go on with the plan' } }),
        rec({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text: 'Mentions "Skill" in passing.' }] } }),
      ].join('\n') + '\n');
      const after = [U('go on with the plan'), A([{ type: 'text', text: 'Mentions "Skill" in passing.' }])];   // what the SDK returns: after the boundary
      const sdk = { getSessionMessages: async () => after };
      const r = await S.loadTranscript('claude', 'c-cmp', { dir: '/w', sdk, claudeDir });
      assert.deepStrictEqual(Object.keys(r), ['events', 'earlier'], 'the phase is asked for by itself: its search never holds the transcript up');
      assert.deepStrictEqual(r.events, [{ kind: 'user', text: 'go on with the plan', queued: false }, { kind: 'text', text: 'Mentions "Skill" in passing.' }], 'the transcript is what the SDK returns');
      assert.deepStrictEqual(await S.claudePhase('c-cmp', { dir: '/w', claudeDir }), { phase: 'Plan', skill: 'trivialpowers:writing-plans' }, 'the last workflow skill before the boundary');
      assert.deepStrictEqual(await S.claudePhase('c-cmp', { dir: '/elsewhere', claudeDir }), { phase: 'Plan', skill: 'trivialpowers:writing-plans' }, 'the file found in another project folder');
      fs.writeFileSync(path.join(proj, 'c-none.jsonl'), rec({ type: 'user', message: { role: 'user', content: 'hello' } }) + '\n');
      assert.deepStrictEqual([await S.claudePhase('c-none', { dir: '/w', claudeDir }), await S.claudePhase('c-gone', { dir: '/w', claudeDir }), await S.claudePhase('../-w/c-cmp', { dir: '/w', claudeDir })], [null, undefined, undefined], 'no workflow skill; no file; no session id');
    } finally { fs.rmSync(claudeDir, { recursive: true, force: true }); }
  }

  // ---- a Claude session's usage, thread by thread: the main thread from the session's file, each sub-agent from its own
  // under <id>/subagents/ with a meta file naming it; a response counts once however many records carry it
  {
    const claudeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-claude-usage-'));
    try {
      const proj = path.join(claudeDir, 'projects', '-w'); fs.mkdirSync(path.join(proj, 'c-u', 'subagents'), { recursive: true });
      const rec = (o) => JSON.stringify(Object.assign({ sessionId: 'c-u', timestamp: '2026-10-27T10:00:00Z' }, o));
      const usage = (i, r, w, o) => ({ input_tokens: i, cache_read_input_tokens: r, cache_creation_input_token_cost: 0, cache_creation_input_tokens: w, output_tokens: o });
      const asst = (id, model, u, extra) => rec(Object.assign({ type: 'assistant', uuid: 'u-' + id + '-' + u.output_tokens, message: { id, model, usage: u, content: [{ type: 'text', text: 'x' }] } }, extra));
      fs.writeFileSync(path.join(proj, 'c-u.jsonl'), [
        rec({ type: 'user', uuid: 'p1', message: { role: 'user', content: 'first prompt' }, timestamp: '2026-10-27T09:00:00Z' }),
        asst('msg_1', 'claude-opus-5-5', usage(10, 1000, 200, 5), { effort: 'max' }),
        asst('msg_1', 'claude-opus-5-5', usage(10, 1000, 200, 50), { effort: 'max' }),             // the same response, a block later: counts once, at 50 out
        rec({ type: 'user', uuid: 'r1', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'toolu_a', content: 'done' }] } }),   // a tool's result, no turn
        rec({ type: 'user', uuid: 'm1', isMeta: true, message: { role: 'user', content: [{ type: 'text', text: 'injected context' }] } }),           // Claude Code's, no turn
        rec({ type: 'user', uuid: 'p2', message: { role: 'user', content: [{ type: 'text', text: 'second prompt' }] } }),
        asst('msg_2', 'claude-fable-5-1', usage(20, 2000, 0, 100), { effort: 'high' }),
        asst('<none>', '<synthetic>', usage(0, 0, 0, 0)),                                           // Claude Code's own words: no model's
        rec({ type: 'user', uuid: 'p3', message: { role: 'user', content: '<local-command-stdout>Compacted</local-command-stdout>' } }),   // not the user's
        rec({ type: 'system', subtype: 'informational', content: 'x', uuid: 's1' }),
        '{"torn', '',
      ].join('\n'));
      const sub = (agent, prompt, u, model) => {
        fs.writeFileSync(path.join(proj, 'c-u', 'subagents', 'agent-' + agent + '.jsonl'), [
          rec({ type: 'user', uuid: 'sp-' + agent, isSidechain: true, agentId: agent, message: { role: 'user', content: prompt }, timestamp: '2026-10-27T09:30:00Z' }),
          asst('msg_' + agent, model, u, { isSidechain: true, agentId: agent, effort: 'low', timestamp: '2026-10-27T09:31:00Z' }),
        ].join('\n'));
      };
      sub('aaa1', 'find the gateway code', usage(5, 500, 0, 40), 'claude-fable-5-1');
      fs.writeFileSync(path.join(proj, 'c-u', 'subagents', 'agent-aaa1.meta.json'), JSON.stringify({ agentType: 'general-purpose', description: 'Find the gateway code', toolUseId: 'toolu_a' }));
      sub('bbb2', 'count the tests', usage(3, 0, 0, 7), 'claude-haiku-4-5');
      fs.writeFileSync(path.join(proj, 'c-u', 'subagents', 'agent-bbb2.meta.json'), JSON.stringify({ agentType: 'Explore', toolUseId: 'toolu_b' }));   // no result for toolu_b yet: still at it
      sub('ccc3', 'no meta file', usage(1, 0, 0, 1), 'claude-haiku-4-5');
      const u = await S.claudeSessionUsage('c-u', { claudeDir });
      assert.deepStrictEqual(u.main, { thread: 'c-u', model: 'claude-fable-5-1', effort: 'high', turns: 2, tokens: { input: 3230, cached: 3000, output: 150 },
        models: [{ model: 'claude-opus-5-5', turns: 1 }, { model: 'claude-fable-5-1', turns: 1 }],
        spent: [{ model: 'claude-opus-5-5', input: 1210, cached: 1000, write: 200, output: 50 }, { model: 'claude-fable-5-1', input: 2020, cached: 2000, write: 0, output: 100 }] },
        'two prompts, two turns, each to its model; the response counted once at its largest figures; input counts every token sent');
      assert.deepStrictEqual(u.subagents.map((s) => [s.name, s.nickname || null, s.thread, s.state, s.model, s.effort, s.turns, s.tokens]), [
        ['Find the gateway code', 'general-purpose', 'aaa1', 'finished', 'claude-fable-5-1', 'low', 1, { input: 505, cached: 500, output: 40 }],
        ['Explore', null, 'bbb2', 'active', 'claude-haiku-4-5', 'low', 1, { input: 3, cached: 0, output: 7 }],
        ['ccc3', null, 'ccc3', 'active', 'claude-haiku-4-5', 'low', 1, { input: 1, cached: 0, output: 1 }],
      ], 'named by the meta file, finished when the parent has its result, the rest at it');
      assert.deepStrictEqual([u.subagents[0].first, u.subagents[0].last], [Date.parse('2026-10-27T09:30:00Z'), Date.parse('2026-10-27T09:31:00Z')]);
      assert.deepStrictEqual([await S.claudeSessionUsage('c-none', { claudeDir }), await S.claudeSessionUsage('../x', { claudeDir }), await S.claudeSessionUsage('c-u', { claudeDir: path.join(claudeDir, 'nowhere') })], [null, null, null]);
      assert.deepStrictEqual((await S.claudeThreadUsage([])).summary, { model: '', effort: '', turns: 0, tokens: { input: 0, cached: 0, output: 0 } });
      // a prompt that comes twice counts once, by its time and words: a copy has another uuid for it than what was trimmed off the first session
      const said = (uuid, at, text) => rec({ type: 'user', uuid, timestamp: `2026-10-27T09:0${at}:00Z`, message: { role: 'user', content: text } }), turns = async (...l) => (await S.claudeThreadUsage(l)).summary.turns;
      assert.deepStrictEqual([await turns(said('a', 1, 'go on'), said('b', 1, 'go on')), await turns(said('a', 1, 'go on'), said('b', 2, 'go on'), said('c', 2, 'and then?'))], [1, 3]);
      // the same session trimmed (note 280): its older parts in dated files beside it, the first zipped, a response across the
      // two, and the first prompt in the session's own file too, as a compaction may keep it
      const ID = 'aaaaaaaa-1111-4222-8333-444444444444', ID2 = 'bbbbbbbb-1111-4222-8333-444444444444', live = path.join(proj, ID + '.jsonl'), text = (...l) => l.join('\n') + '\n';
      for (const end of ['', '.jsonl']) fs.renameSync(path.join(proj, 'c-u' + end), path.join(proj, ID + end)); const all = fs.readFileSync(live, 'utf8').split('\n');
      const first = live + '.until-2026-10-26.gz', second = live + '.until-2026-10-27', others = path.join(proj, ID2 + '.jsonl.until-2026-10-26');
      fs.writeFileSync(first, zlib.gzipSync(text(...all.slice(0, 2)))); fs.writeFileSync(second, text(...all.slice(2, 6))); fs.writeFileSync(others, text(all[5]));
      fs.writeFileSync(live, [all[0], ...all.slice(6)].join('\n'));
      assert.deepStrictEqual(await S.claudeSessionUsage(ID, { claudeDir }), { ...u, main: { ...u.main, thread: ID } }, 'what it was before');
      fs.writeFileSync(first, 'no zip');
      assert.deepStrictEqual((await S.claudeSessionUsage(ID, { claudeDir })).main.turns, 2, 'a part that can\'t be read: what the rest says');
      // deleting the session deletes its parts, and no other's; one that isn't deleted keeps them
      const sdk = (deleteSession) => ({ deleteSession });
      await assert.rejects(S.deleteSession('claude', ID, { claudeDir, sdk: sdk(async () => { throw new Error('no'); }) }), /no/); assert.ok(fs.existsSync(second));
      await S.deleteSession('claude', ID, { claudeDir, sdk: sdk(async () => fs.rmSync(live)) }); assert.deepStrictEqual(fs.readdirSync(proj).sort(), [ID, ID2 + '.jsonl.until-2026-10-26']);
      // and one that Claude Code has still, wherever it keeps it, is asked of the SDK; one that can't say is an error, not a no
      const info = { getSessionInfo: async (id) => (id === 'c-v' ? { sessionId: id } : undefined) };
      assert.deepStrictEqual([await S.claudeKnows('c-v', { sdk: info }), await S.claudeKnows('c-u', { sdk: info })], [true, false]); await assert.rejects(S.claudeKnows('c-v', { sdk: {} }));
    } finally { fs.rmSync(claudeDir, { recursive: true, force: true }); }
  }

  // ---- Claude Code's notice that the model's safeguards refused a response and another model answered (Opus 5.5 to Opus 4.8,
  // cyber, as on 2026-10-20). The SDK gives a system record's place without its words, so they are read from the session's file
  {
    const claudeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-claude-dir-'));
    try {
      const proj = path.join(claudeDir, 'projects', '-w'); fs.mkdirSync(proj, { recursive: true });
      fs.mkdirSync(path.join(claudeDir, 'projects', '-other'));
      const NOTICE = "Opus 5.5's safeguards flagged this session. Opus 4.8 is answering instead, or you can edit and retry with Opus 5.5.\n\nDetails: `[cyber]`";
      const rec = (o) => JSON.stringify(Object.assign({ parentUuid: 'p', isSidechain: false, sessionId: 'c-2', timestamp: '2026-10-20T17:25:39.000Z' }, o));
      fs.writeFileSync(path.join(proj, 'c-2.jsonl'), [
        rec({ type: 'user', uuid: 'u1', message: { role: 'user', content: 'scan this' } }),
        rec({ type: 'system', subtype: 'informational', level: 'notice', uuid: 's1', content: "Opus 5.5's safeguards stopped the response above · continuing once with that noted" }),
        rec({ type: 'system', subtype: 'model_refusal_fallback', level: 'warning', uuid: 's2', trigger: 'refusal', direction: 'retry', scope: 'session', originalModel: 'claude-opus-5-5', fallbackModel: 'claude-opus-4-8', apiRefusalCategory: 'cyber', content: NOTICE }),
        rec({ type: 'system', subtype: 'model_refusal_fallback', uuid: 's3', scope: 'local', originalModel: 'claude-opus-5-5', fallbackModel: 'claude-opus-4-8', content: '' }),
        rec({ type: 'user', uuid: 'u2', message: { role: 'user', content: 'what is a "model_refusal_fallback"?' } }),
        '{"torn":"model_refusal_fallback"', '',
      ].join('\n'));
      assert.deepStrictEqual([...await S.claudeNotices('c-2', { claudeDir })], [['s2', NOTICE], ['s3', "claude-opus-5-5's safeguards stopped a response, and claude-opus-4-8 answered it instead."]],
        'the fallback notices only, in Claude Code\'s words, else in perch\'s; a torn line, and the name said in text, are passed over');
      assert.deepStrictEqual([(await S.claudeNotices('c-9', { claudeDir })).size, (await S.claudeNotices('../-w/c-2', { claudeDir })).size, (await S.claudeNotices('c-2', { claudeDir: path.join(claudeDir, 'nowhere') })).size], [0, 0, 0],
        'no such session, a name that is not an id, no projects');
      // as the SDK gives a system record: its place, not its words. The refused response itself is not in the conversation it gives
      const Sys = (uuid) => ({ type: 'system', uuid, session_id: 'c-2', parent_tool_use_id: null, parent_agent_id: null });
      const reader2 = { getSessionMessages: async () => [U('scan this'), Sys('s1'), Sys('s2'), A([{ type: 'text', text: 'Done.' }]), Sys('s9')] };
      assert.deepStrictEqual(await S.loadTranscript('claude', 'c-2', { dir: '/w', sdk: reader2, claudeDir }), { events: [
        { kind: 'user', text: 'scan this', queued: false }, { kind: 'note', level: 'warn', text: NOTICE }, { kind: 'text', text: 'Done.' },
      ], earlier: 0 }, 'the notice where it was said; any other system record says nothing');
    } finally { fs.rmSync(claudeDir, { recursive: true, force: true }); }
  }

    // the IDE context perch attaches is shown as a tag, as on a live message, never as text
  assert.deepStrictEqual(S.splitIde('what model am i using?\n\n<ide_context>\nActive file: docs/notes/821.md (markdown)\nCursor: line 167\n</ide_context>'), { text: 'what model am i using?', tag: '821.md' });
  assert.deepStrictEqual(S.splitIde('why?\n\n<ide_context>\nActive file: src/a.js (javascript)\nSelection: lines 3-4\n```javascript\nconst a = 1;\n```\n</ide_context>'), { text: 'why?', tag: 'a.js:3-4' });
  assert.deepStrictEqual(S.splitIde('one line\n\n<ide_context>\nActive file: /tmp/x.py\nSelection: lines 7-7 (first 12000 characters)\n</ide_context>'), { text: 'one line', tag: 'x.py:7' });
  assert.deepStrictEqual([S.splitIde('plain'), S.splitIde(''), S.splitIde(undefined)], [{ text: 'plain' }, { text: '' }, { text: '' }]);
  // and so are the files added to a message (note 223), whichever vendor's form, ahead of the IDE context's tag
  const FILES = '\n\n<attached_files>\nThe user attached these files and folders to this message; read any whose contents are not included.\n@/a/b.txt\n@"/x y/z"\n</attached_files>';
  assert.deepStrictEqual(S.splitIde('see' + FILES), { text: 'see', tag: 'b.txt, z' });
  // the file list (note 241, step 4): a past message is shown without it
  const LIST = '\n\n<codebase_files>\nFiles that may be relevant, found by searching this message by meaning:\nsrc/a.js:10-40\n</codebase_files>';
  assert.deepStrictEqual(S.splitIde('where do retries back off?' + LIST), { text: 'where do retries back off?' });
  assert.deepStrictEqual(S.splitIde('why?\n\n<ide_context>\nActive file: src/a.js (javascript)\nCursor: line 2\n</ide_context>' + LIST), { text: 'why?', tag: 'a.js' });
  assert.deepStrictEqual(S.splitIde('see' + FILES + LIST), { text: 'see', tag: 'b.txt, z' });
  assert.deepStrictEqual(S.splitIde('see' + FILES + '\n\n<ide_context>\nActive file: src/a.js (javascript)\nCursor: line 2\n</ide_context>'), { text: 'see', tag: 'b.txt, z · a.js' });
  assert.deepStrictEqual(S.splitIde('\n\n<attached_files>\nThe user attached these files and folders to this message, one absolute path per line: read them.\n/q r/s.pdf\n</attached_files>'), { text: '', tag: 's.pdf' }, 'a message of files alone, Codex\'s form');
  assert.deepStrictEqual(S.claudeEvents([{ type: 'user', message: { role: 'user', content: FILES } }]), [{ kind: 'user', text: '', queued: false, tag: 'b.txt, z' }], 'a Claude message of files alone is still a message');
  assert.deepStrictEqual(S.codexEvents(JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: FILES }, { type: 'input_text', text: '<environment_context>x</environment_context>' }] } })), [{ kind: 'user', text: '', queued: false, tag: 'b.txt, z' }], 'and a Codex one, while Codex\'s own blocks stay out');
  assert.strictEqual(S.parseRolloutHead([JSON.stringify({ type: 'session_meta', payload: { id: 't9', cwd: '/w', source: 'cli' } }), JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'fix this' + FILES }] } })].join('\n')).first, 'fix this', 'nor part of a thread\'s name');
  assert.deepStrictEqual(S.claudeEvents([{ type: 'user', message: { role: 'user', content: 'hangs\n\n<ide_context>\nActive file: docs/notes/658.md (markdown)\nCursor: line 7\n</ide_context>' } }]), [{ kind: 'user', text: 'hangs', queued: false, tag: '658.md' }], 'a Claude record too');
  // the agent told of a skill pack switch (note 251): words never read back as the user's, after the IDE context or alone
  const PACK = '\n\n<skill_pack>\n[From the editor, not from the user: the skill pack pstack was switched on for this chat.]\n</skill_pack>';
  assert.deepStrictEqual(S.splitIde('go on' + PACK), { text: 'go on' });
  assert.deepStrictEqual(S.splitIde('/trivialpowers:brainstorming x' + PACK), { text: '/trivialpowers:brainstorming x' });
  assert.deepStrictEqual(S.splitIde('go on\n\n<ide_context>\nActive file: src/a.js (javascript)\nCursor: line 2\n</ide_context>' + PACK), { text: 'go on', tag: 'a.js' });
  assert.deepStrictEqual(S.splitIde('see' + FILES + PACK), { text: 'see', tag: 'b.txt, z' });
  assert.deepStrictEqual(S.claudeEvents([{ type: 'user', message: { role: 'user', content: 'go on' + PACK } }]), [{ kind: 'user', text: 'go on', queued: false }], 'a Claude record');
  assert.deepStrictEqual(S.codexEvents(JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'go on' + PACK }] } })), [{ kind: 'user', text: 'go on', queued: false }], 'a Codex record');
  assert.strictEqual(S.parseRolloutHead([JSON.stringify({ type: 'session_meta', payload: { id: 't9', cwd: '/w', source: 'cli' } }), JSON.stringify({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: 'fix this' + PACK }] } })].join('\n')).first, 'fix this', 'nor a thread\'s name');

  // ---- what a Codex thread does that its SDK does not stream: sub-agents and questions asked without waiting, as the rollout records them
  {
    const ev = (payload) => ({ type: 'event_msg', payload });
    const it = (payload) => ({ type: 'response_item', payload });
    const act = (kind, agent_path) => ev({ type: 'item_completed', thread_id: 'root', item: { type: 'SubAgentActivity', id: 'c', kind, agent_thread_id: 'x', agent_path } });
    const said = (author, type) => it({ type: 'agent_message', author, recipient: '/root', content: [{ type: 'input_text', text: 'Message Type: ' + type + '\nTask name: /root\nSender: ' + author + '\nPayload:\n' }, { type: 'encrypted_content', encrypted_content: 'gAAAA' }] });
    const call = (name, args, call_id = 'k') => it({ type: 'function_call', name, namespace: 'collaboration', arguments: JSON.stringify(args), call_id });
    const sub = (name, state, thread) => Object.assign({ kind: 'subagent', name, state }, thread ? { thread } : {});
    assert.deepStrictEqual(S.collabEvent(act('started', '/root/desk_audio')), sub('desk_audio', 'started', 'x'), 'a sub-agent by its path under the root, with its own thread');
    assert.deepStrictEqual(S.collabEvent(ev({ type: 'item_completed', item: { type: 'SubAgentActivity', kind: 'started', agent_path: '/root/a' } })), sub('a', 'started'), 'a start that names no thread');
    assert.deepStrictEqual([act('interacted', '/root/a'), act('completed', '/root/a'), act('interrupted', '/root/a/b'), act('started', '/root'), act('bogus', '/root/a')].map(S.collabEvent),
      [sub('a', 'active', 'x'), sub('a', 'finished', 'x'), sub('a/b', 'interrupted', 'x'), null, null], 'each kind names its thread (one started earlier is first heard of by a follow-up); the root itself, and kinds not known, are nothing');
    assert.deepStrictEqual([said('/root/a', 'MESSAGE'), said('/root/a', 'FINAL_ANSWER')].map(S.collabEvent), [sub('a', 'reported'), sub('a', 'answered')], 'its reports: their words are sealed, only that they came');
    assert.strictEqual(S.collabEvent(it({ type: 'agent_message', author: '/root', recipient: '/root/a', content: [] })), null, 'the root\'s own messages to it are not its reports');
    assert.deepStrictEqual([S.collabEvent(call('followup_task', { target: 'a', message: 'gAAAA' })), S.collabEvent(call('wait_agent', { timeout_ms: 10000 }))], [sub('a', 'tasked'), sub('', 'waiting')]);
    assert.deepStrictEqual([call('spawn_agent', { task_name: 'a' }), call('send_message', { target: 'a' }), call('list_agents', {}), call('followup_task', {})].map(S.collabEvent), [null, null, null, null], 'said by the activity that follows, or nothing to say');
    const q = call('request_user_input_async', { questions: [{ title: 'Where should replies play?', options: ['Default output', 'I will say'] }, { title: 'Anything else?' }, { title: '  ' }, null, { title: 'Mixed?', options: [{ label: 'One', description: 'the first' }, { label: ' ' }, 7] }] }, 'call_q');
    assert.deepStrictEqual(S.collabEvent(q), { kind: 'question', id: 'call_q', async: true, questions: [
      { question: 'Where should replies play?', options: [{ label: 'Default output' }, { label: 'I will say' }], multiSelect: false },
      { question: 'Anything else?', options: [], multiSelect: false },
      { question: 'Mixed?', options: [{ label: 'One', description: 'the first' }], multiSelect: false },
    ] }, 'Codex\'s questions as the card takes them; a question with no text is none');
    assert.deepStrictEqual([S.collabEvent(call('request_user_input_async', { questions: [] })), S.collabEvent(null), S.collabEvent({}), S.collabEvent(it({ type: 'function_call', name: 'followup_task', arguments: 'not json' }))], [null, null, null, null]);
    // read back later: the lifecycle in place, the collaboration calls and their outputs not as tool calls, a question as it was asked
    const lines = [meta('mmm', '/w'), msg('user', 'go'),
      call('spawn_agent', { task_name: 'a' }, 's1'), act('started', '/root/a'), it({ type: 'function_call_output', call_id: 's1', output: '{"task_name":"/root/a"}' }),
      q, it({ type: 'function_call_output', call_id: 'call_q', output: '{"accepted":true}' }),
      said('/root/a', 'MESSAGE'), call('send_message', { target: 'a' }, 's2'), act('interacted', '/root/a'), it({ type: 'function_call_output', call_id: 's2', output: '' }),
      call('wait_agent', { timeout_ms: 10000 }, 'w1'), it({ type: 'function_call_output', call_id: 'w1', output: '{"message":"Wait completed.","timed_out":false}' }),
      act('completed', '/root/a'), said('/root/a', 'FINAL_ANSWER'), it({ type: 'function_call', name: 'shell', call_id: 'c9', arguments: '{"command":["ls"]}' }), msg('assistant', 'All done.')].map((x) => (typeof x === 'string' ? x : JSON.stringify(x)));
    assert.deepStrictEqual(S.codexEvents(lines.join('\n')), [
      { kind: 'user', text: 'go', queued: false },
      sub('a', 'started', 'x'),
      { kind: 'answered', questions: S.collabEvent(q).questions, answers: null },
      sub('a', 'reported'),
      sub('a', 'finished', 'x'),
      { kind: 'tool_use', id: 'c9', name: 'shell', input: { command: ['ls'] } },
      { kind: 'text', text: 'All done.' },
    ], 'the root\'s messages to it, its waits, and its final answer (which follows its end) are not lines of the transcript');
  }

  // ---- what a sub-agent's own file says of it: the model and effort of each turn, and what the turns cost
  {
    let turnNo = 0; const turn = (model, effort) => JSON.stringify({ type: 'turn_context', payload: { turn_id: 't' + (++turnNo), model, effort } });   // each its own turn, as in a thread
    const cost = (i, c, o) => JSON.stringify({ type: 'token_usage_record', payload: { usage: { input_tokens: i, cached_input_tokens: c, output_tokens: o } } });
    const nick = (n) => JSON.stringify({ type: 'session_meta', payload: { id: 'c1', parent_thread_id: 'r', agent_nickname: n } });
    const t = new S.UsageTally();
    assert.deepStrictEqual([t.feed(''), t.feed('{"type":"event_msg","payload":{"type":"token_count"}}'), t.feed('not json turn_context'), t.feed(JSON.stringify({ type: 'turn_context', payload: {} })), t.feed(JSON.stringify({ type: 'token_usage_record', payload: {} }))], [false, false, false, false, false], 'lines that say nothing of it');
    assert.deepStrictEqual(t.summary(), { model: '', effort: '', turns: 0, tokens: { input: 0, cached: 0, output: 0 } });
    assert.deepStrictEqual([t.feed(nick('Popper')), t.feed(nick('Popper')), t.feed(turn('gpt-6.1-sol', 'ultra')), t.feed(cost(1000, 900, 50))], [true, false, true, true]);
    assert.deepStrictEqual(t.summary(), { model: 'gpt-6.1-sol', effort: 'ultra', turns: 1, tokens: { input: 1000, cached: 900, output: 50 }, nickname: 'Popper' });
    t.feed(turn('gpt-5.6-sol', 'low')); t.feed(cost(500, 0, 25)); t.feed(cost(-5, 'x', null));
    assert.deepStrictEqual(t.summary(), { model: 'gpt-5.6-sol', effort: 'low', turns: 2, tokens: { input: 1500, cached: 900, output: 75 }, nickname: 'Popper', models: [{ model: 'gpt-6.1-sol', turns: 1 }, { model: 'gpt-5.6-sol', turns: 1 }] },
      'moved to another model: the latest, and each with its turns; a count that is not a number is nothing');
    assert.deepStrictEqual(S.rolloutUsage([nick('A'), turn('m', 'high'), cost(1, 2, 3)].join('\n')), { model: 'm', effort: 'high', turns: 1, tokens: { input: 1, cached: 2, output: 3 }, nickname: 'A' });
    assert.deepStrictEqual([S.rolloutUsage(''), S.rolloutUsage(null)], [{ model: '', effort: '', turns: 0, tokens: { input: 0, cached: 0, output: 0 } }, { model: '', effort: '', turns: 0, tokens: { input: 0, cached: 0, output: 0 } }]);
    // read back later: each sub-agent's end line is given what its thread's file says, the thread named by the start before it
    const act = (kind, agent_path, agent_thread_id) => JSON.stringify({ type: 'event_msg', payload: { type: 'item_completed', item: { type: 'SubAgentActivity', id: 'c', kind, agent_thread_id, agent_path } } });
    const root = [act('started', '/root/a', 'c1'), act('completed', '/root/a'), act('started', '/root/b', 'c2'), act('interrupted', '/root/b'), act('started', '/root/a', 'c3'), act('completed', '/root/a'), act('started', '/root/d', 'c4'), act('completed', '/root/d'), act('completed', '/root/never')].join('\n');
    const files = { c1: 'f1', c2: 'f2', c3: 'f3' };
    const texts = { f1: [nick('One'), turn('gpt-6.1-sol', 'ultra'), cost(10, 0, 1)].join('\n'), f2: [turn('gpt-5.6-sol', 'low'), cost(20, 0, 2)].join('\n'), f3: 'nothing of it' };
    const reads = [];
    const events = S.addSubagentUsage(S.codexEvents(root), '/h', { find: (th) => files[th] || null, read: (f) => { reads.push(f); if (!(f in texts)) throw new Error('gone'); return texts[f]; } });
    assert.deepStrictEqual(events.map((e) => [e.name, e.state, e.info || null]), [
      ['a', 'started', null], ['a', 'finished', { model: 'gpt-6.1-sol', effort: 'ultra', turns: 1, tokens: { input: 10, cached: 0, output: 1 }, nickname: 'One' }],
      ['b', 'started', null], ['b', 'interrupted', { model: 'gpt-5.6-sol', effort: 'low', turns: 1, tokens: { input: 20, cached: 0, output: 2 } }],
      ['a', 'started', null], ['a', 'finished', null],
      ['d', 'started', null], ['d', 'finished', null],
      ['never', 'finished', null],
    ], 'a name used again takes the later thread; a file that says nothing, or is not found, or an end with no start, gives nothing');
    assert.deepStrictEqual(reads, ['f1', 'f2', 'f3'], 'each file once');
    assert.deepStrictEqual(S.addSubagentUsage([], '/h'), [], 'nothing to give');

    // a window: turns and tokens inside it; a turn before it still names the model, a record after it says nothing
    const stamp = (iso, rec) => JSON.stringify(Object.assign({ timestamp: iso }, JSON.parse(rec)));
    const life = [stamp('2026-10-09T10:00:00Z', turn('gpt-5.6-sol', 'low')), stamp('2026-10-09T10:01:00Z', cost(900, 800, 90)),
      stamp('2026-10-12T16:33:19Z', turn('gpt-6.1-sol', 'ultra')), stamp('2026-10-12T16:33:25Z', cost(241, 240, 3)),
      stamp('2026-10-13T09:00:00Z', turn('gpt-7-sol', 'high')), stamp('2026-10-13T09:00:05Z', cost(5, 0, 1))].join('\n');
    const loose = life + '\n' + cost(1, 0, 0);       // and a record with no stamp
    assert.deepStrictEqual(S.rolloutUsage(loose, { since: Date.parse('2026-10-12T16:30:08Z'), until: Date.parse('2026-10-12T16:34:16Z') }),
      { model: 'gpt-6.1-sol', effort: 'ultra', turns: 1, tokens: { input: 242, cached: 240, output: 3 } }, 'its turn in the window; an unstamped record counts; a later model is not this one');
    assert.deepStrictEqual(S.rolloutUsage(loose, { since: Date.parse('2026-10-12T00:00:00Z'), until: Date.parse('2026-10-12T01:00:00Z') }),
      { model: 'gpt-5.6-sol', effort: 'low', turns: 0, tokens: { input: 1, cached: 0, output: 0 } }, 'nothing in the window but an unstamped count: the model it was on then');

    // read back with the root's file: each end counts the turn it ended in, up to itself, as the live line did
    const at = (iso, rec) => stamp(iso, typeof rec === 'string' ? rec : JSON.stringify(rec));
    const task = (iso) => at(iso, { type: 'event_msg', payload: { type: 'task_started', turn_id: 'k' } });
    const rootLines = [
      task('2026-10-09T09:59:00Z'), at('2026-10-09T09:59:30Z', act('started', '/root/cap', 'old')), at('2026-10-09T10:02:00Z', act('completed', '/root/cap', 'old')),
      task('2026-10-12T16:30:08Z'), at('2026-10-12T16:33:18Z', act('interacted', '/root/cap', 'old')), at('2026-10-12T16:34:10Z', act('completed', '/root/cap', 'old')),
      at('2026-10-12T16:34:12Z', act('completed', '/root/gone', 'missing')),
    ].join('\n');
    assert.deepStrictEqual(S.subagentEnds(rootLines), [
      { name: 'cap', thread: 'old', since: Date.parse('2026-10-09T09:59:00Z'), until: Date.parse('2026-10-09T10:02:00Z') },
      { name: 'cap', thread: 'old', since: Date.parse('2026-10-12T16:30:08Z'), until: Date.parse('2026-10-12T16:34:10Z') },
      { name: 'gone', thread: 'missing', since: Date.parse('2026-10-12T16:30:08Z'), until: Date.parse('2026-10-12T16:34:12Z') },
    ]);
    const back = S.addSubagentUsage(S.codexEvents(rootLines), '/h', { text: rootLines, find: (th) => (th === 'old' ? 'fo' : null), read: () => life });
    assert.deepStrictEqual(back.filter((e) => e.state === 'finished').map((e) => [e.name, e.info || null]), [
      ['cap', { model: 'gpt-5.6-sol', effort: 'low', turns: 1, tokens: { input: 900, cached: 800, output: 90 } }],
      ['cap', { model: 'gpt-6.1-sol', effort: 'ultra', turns: 1, tokens: { input: 241, cached: 240, output: 3 } }],
      ['gone', null],
    ], 'the same sub-agent ending in two turns: each end its own turn\'s model and cost, not the thread\'s whole life');
    // an end the root's file does not have where the events do is given nothing, rather than another end's figures
    const odd = [{ kind: 'subagent', name: 'other', state: 'finished', thread: 'old' }];
    assert.deepStrictEqual(S.addSubagentUsage(odd, '/h', { text: rootLines, find: () => 'fo', read: () => life })[0].info, undefined);
  }

  // ---- a turn is counted once, a fork's copy of its parent's history is not its own, and the tokens are kept by model.
  // Seen on 2026-10-12: one thread's 74 sub-agents held 390 copied contexts against 161 of their own (every forked one
  // showed a turn more than it had, on its parent's model), and 21 of the thread's 205 turns recorded their context twice.
  {
    const rec = (ordinal, type, payload) => JSON.stringify({ ordinal, type, payload });
    const ctx = (ordinal, turn_id, model, effort) => rec(ordinal, 'turn_context', { turn_id, model, effort });
    const use = (ordinal, i, c, w, o) => rec(ordinal, 'token_usage_record', { usage: { input_tokens: i, cached_input_tokens: c, cache_write_input_tokens: w, output_tokens: o } });
    const fork = [
      rec(0, 'session_meta', { id: 'kid', forked_from_id: 'root', subagent_history_start_ordinal: 5, agent_path: '/root/kid', agent_nickname: 'Zeno' }),
      rec(1, 'session_meta', { id: 'root', agent_nickname: 'not this one' }),   // the parent's, copied
      ctx(3, 'parent-turn', 'gpt-5.6-sol', 'max'),                               // the parent's turn, copied
      ctx(6, 'k1', 'gpt-6.1-sol', 'ultra'), use(7, 1000, 800, 100, 50),
      ctx(8, 'k1', 'gpt-6.1-sol', 'ultra'), use(9, 500, 400, 0, 20),            // the same turn's context again, after a compaction
      ctx(10, 'k2', 'gpt-6.1-sol', 'ultra'), use(11, 100, 0, 0, 5),
    ];
    const t = new S.UsageTally(); for (const l of fork) t.feed(l);
    assert.deepStrictEqual(t.summary(), { model: 'gpt-6.1-sol', effort: 'ultra', turns: 2, tokens: { input: 1600, cached: 1200, output: 75 }, nickname: 'Zeno' },
      'its own two turns on its own model: not its parent\'s copied turn, not a turn twice, not its parent\'s name');
    assert.deepStrictEqual(t.spent(), [{ model: 'gpt-6.1-sol', input: 1600, cached: 1200, write: 100, output: 75 }], 'the cache writes too, for pricing');
    // a main thread: nothing copied; a request before any turn named a model; a move to another model
    const main = new S.UsageTally();
    for (const l of [rec(0, 'session_meta', { id: 'root' }), use(1, 10, 0, 0, 1), ctx(2, 'r1', 'gpt-5.6-sol', 'max'), use(3, 100, 50, 0, 10), ctx(4, 'r2', 'gpt-6.1-sol', 'max'), use(5, 200, 100, 20, 20)]) main.feed(l);
    assert.deepStrictEqual(main.spent(), [{ model: '', input: 10, cached: 0, write: 0, output: 1 }, { model: 'gpt-5.6-sol', input: 100, cached: 50, write: 0, output: 10 }, { model: 'gpt-6.1-sol', input: 200, cached: 100, write: 20, output: 20 }],
      'each request under the model of the turn it is in');
    assert.deepStrictEqual([main.summary().turns, main.summary().models], [2, [{ model: 'gpt-5.6-sol', turns: 1 }, { model: 'gpt-6.1-sol', turns: 1 }]]);
  }

  // ---- a session's usage, thread by thread, read from a sessions tree: what the footer's table shows
  {
    const home = mk(), T = Date.parse('2026-10-12T10:00:00Z');
    const at = (iso, o) => JSON.stringify(Object.assign({ timestamp: iso }, o));
    const act = (iso, kind, agent_path, agent_thread_id, ordinal) => at(iso, Object.assign(ordinal === undefined ? {} : { ordinal }, { type: 'event_msg', payload: { type: 'item_completed', item: { type: 'SubAgentActivity', id: 'x', kind, agent_path, agent_thread_id } } }));
    const ctx = (turn_id, model, effort, ordinal) => JSON.stringify(Object.assign(ordinal === undefined ? {} : { ordinal }, { type: 'turn_context', payload: { turn_id, model, effort } }));
    const use = (i, c, o, ordinal) => JSON.stringify(Object.assign(ordinal === undefined ? {} : { ordinal }, { type: 'token_usage_record', payload: { usage: { input_tokens: i, cached_input_tokens: c, output_tokens: o } } }));
    rollout(home, '2026-10-12', 'root-1', [meta('root-1', '/w'), ctx('r1', 'gpt-6.1-sol', 'max'), use(1000, 900, 10),
      act('2026-10-12T10:01:00Z', 'started', '/root/alpha', 'kid-a'), act('2026-10-12T10:02:00Z', 'started', '/root/beta', 'kid-b'), act('2026-10-12T10:03:00Z', 'started', '/root/gone', 'kid-gone'),
      act('2026-10-12T10:05:00Z', 'completed', '/root/alpha', 'kid-a'), act('2026-10-12T11:00:00Z', 'interacted', '/root/alpha', 'kid-a')], T);
    rollout(home, '2026-10-12', 'kid-a', [JSON.stringify({ ordinal: 0, type: 'session_meta', payload: { id: 'kid-a', subagent_history_start_ordinal: 3, agent_nickname: 'Euler' } }),
      act('2026-10-12T09:00:00Z', 'started', '/root/old', 'kid-old', 1),          // the parent's history, copied: not a sub-agent of this one
      ctx('r0', 'gpt-5.6-sol', 'max', 2),
      ctx('a1', 'gpt-6.1-sol', 'ultra', 3), use(300, 200, 30, 4),
      act('2026-10-12T10:04:00Z', 'started', '/root/alpha/deep', 'kid-deep', 5)], T);
    rollout(home, '2026-10-12', 'kid-b', [ctx('b1', 'gpt-6-luna', 'medium'), use(50, 0, 5)], T);
    rollout(home, '2026-10-11', 'kid-deep', [ctx('d1', 'gpt-6-luna', 'low'), use(7, 0, 1)], T - 86400000);   // another day's folder
    rollout(home, '2026-10-12', 'kid-old', [ctx('o1', 'gpt-6-luna', 'low'), use(999, 0, 99)], T);
    const u = await S.sessionUsage('root-1', { home });
    assert.deepStrictEqual(u.main, { thread: 'root-1', model: 'gpt-6.1-sol', effort: 'max', turns: 1, tokens: { input: 1000, cached: 900, output: 10 }, spent: [{ model: 'gpt-6.1-sol', input: 1000, cached: 900, write: 0, output: 10 }] });
    const hm = (iso) => Date.parse(iso);
    assert.deepStrictEqual(u.subagents.map((s) => [s.name, s.thread, s.state, s.first, s.last, s.model, s.turns, s.tokens.input, s.nickname || '', !!s.missing]), [
      ['alpha', 'kid-a', 'active', hm('2026-10-12T10:01:00Z'), hm('2026-10-12T11:00:00Z'), 'gpt-6.1-sol', 1, 300, 'Euler', false],
      ['beta', 'kid-b', 'started', hm('2026-10-12T10:02:00Z'), hm('2026-10-12T10:02:00Z'), 'gpt-6-luna', 1, 50, '', false],
      ['gone', 'kid-gone', 'started', hm('2026-10-12T10:03:00Z'), hm('2026-10-12T10:03:00Z'), '', 0, 0, '', true],
      ['alpha/deep', 'kid-deep', 'started', hm('2026-10-12T10:04:00Z'), hm('2026-10-12T10:04:00Z'), 'gpt-6-luna', 1, 7, '', false],
    ], 'in the order first heard of, each as it last was; one a sub-agent started, after; a file not found said so; a fork\'s copied history names no sub-agent of its own');
    assert.deepStrictEqual(u.subagents[0].spent, [{ model: 'gpt-6.1-sol', input: 300, cached: 200, write: 0, output: 30 }]);
    assert.strictEqual(await S.sessionUsage('nobody', { home }), null, 'a session whose file is not found');
    const reads = [];
    const v = await S.sessionUsage('root-1', { home, read: async (f) => { reads.push(path.basename(f)); if (/kid-b/.test(f)) throw new Error('gone'); return fs.readFileSync(f, 'utf8'); } });
    assert.deepStrictEqual([v.subagents.find((s) => s.name === 'beta').missing, reads], [true, ['rollout-2026-10-12T12-00-00-root-1.jsonl', 'rollout-2026-10-12T12-00-00-kid-a.jsonl', 'rollout-2026-10-12T12-00-00-kid-b.jsonl', 'rollout-2026-10-11T12-00-00-kid-deep.jsonl']],
      'a file that cannot be read is as one not found; each file read once, and only the files of the session\'s threads');
  }
  // ---- Codex's code mode: a script's commands shown as commands, each with its output
  {
    const line = (o) => JSON.stringify({ type: 'response_item', payload: o });
    const text = [
      line({ type: 'custom_tool_call', name: 'exec', call_id: 'c1', input: 'const r = await Promise.allSettled([\n tools.exec_command({cmd:"pwd","max_output_tokens":4000}),\n tools.exec_command({cmd:"git status --short","workdir":"/w"})\n]); for (let i=0;i<r.length;i++) text({i,...r[i]});' }),
      line({ type: 'custom_tool_call_output', call_id: 'c1', output: [{ type: 'input_text', text: 'Script completed\nWall time 0.2 seconds\nOutput:\n' }, { type: 'input_text', text: '{"i":1,"status":"fulfilled","value":{"exit_code":1,"output":"fatal: not a repo"}}' }, { type: 'input_text', text: '{"i":0,"status":"fulfilled","value":{"exit_code":0,"output":"/w"}}' }] }),
      line({ type: 'custom_tool_call', name: 'exec', call_id: 'c2', input: 'text(await tools.exec_command({cmd:"echo \\"hi\\""}));' }),
      line({ type: 'custom_tool_call_output', call_id: 'c2', output: 'Script completed\nOutput:\n{"chunk_id":"x","exit_code":0,"output":"hi"}' }),
    ].join('\n');
    const ev = S.codexEvents(text).map((e) => [e.kind, e.id, e.name || '', e.input ? e.input.command : e.text, e.isError === undefined ? '' : e.isError]);
    assert.deepStrictEqual(ev, [
      ['tool_use', 'c1#0', 'shell', 'pwd', ''], ['tool_use', 'c1#1', 'shell', 'git status --short', ''],
      ['tool_result', 'c1#0', '', '/w', false], ['tool_result', 'c1#1', '', 'fatal: not a repo', true],
      ['tool_use', 'c2#0', 'shell', 'echo "hi"', ''], ['tool_result', 'c2#0', '', 'hi', false],
    ]);
  }

  // ---- a group's move (note 232): which messages the conversation's file holds, and the one that carries it on
  {
    const W = require('../src/groupWords.js');
    const claudeDir = mk(), proj = path.join(claudeDir, 'projects', '-w'); fs.mkdirSync(proj, { recursive: true });
    const SID = 'c-held', where = { dir: '/w', claudeDir };
    const file = (lines) => fs.writeFileSync(path.join(proj, SID + '.jsonl'), lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n') + '\n');
    const CM = (type, content, uuid, o) => Object.assign({ type, uuid, session_id: 's-1', parent_tool_use_id: null, message: { role: type, content } }, o);
    const NOW = new Date(2026, 11, 24, 15, 54).getTime();

    // a message is in the conversation by its own id, by the one it was taken up with, or as one taken up between two steps
    file([
      { type: 'user', uuid: 'm-1', mergedSendUuids: ['m-2', 'm-3'], message: { role: 'user', content: 'x' } },
      { type: 'attachment', uuid: 'q-0', attachment: { type: 'queued_command', prompt: 'y', source_uuid: 'm-4' } },
      { type: 'queue-operation', operation: 'remove', commandUuid: 'm-5' },
      { type: 'assistant', uuid: 'm-6', message: { role: 'assistant', content: [{ type: 'text', text: 'm-7' }] } },
    ]);
    assert.deepStrictEqual([...await S.claudeHolds(SID, ['m-1', 'm-2', 'm-3', 'm-4', 'm-5', 'm-6', 'm-7', 'm-8'], where)].sort(), ['m-1', 'm-2', 'm-3', 'm-4'], "the queue's own record proves nothing");
    assert.deepStrictEqual([(await S.claudeHolds('no-such-session', ['m-1'], where)).size, (await S.claudeHolds(SID, [], where)).size], [0, 0]);
    // a sub-agent's line counts too; a torn line, a parent's id and what is no id are passed over
    file([
      '{"type":"user","uuid":"t-1"',
      '"t-4"',
      { type: 'user', uuid: 's-9', isSidechain: true, message: { role: 'user', content: 'x' } },
      { type: 'user', uuid: 'u-2', parentUuid: 't-2', message: { role: 'user', content: 't-3' } },
      { type: 'attachment', uuid: 'q-1', parentUuid: 't-5' },
    ]);
    assert.deepStrictEqual([...await S.claudeHolds(SID, [undefined, 7, '', 't-1', 't-2', 't-3', 't-4', 't-5', 'q-1', 's-9'], where)], ['s-9']);
    assert.strictEqual((await S.claudeHolds('../-w/' + SID, ['s-9'], where)).size, 0, "a session's id names a file: nothing else does");
    // an id named before the record that counts, as a queued message's is; and a last line with no newline behind it
    file([
      { type: 'queue-operation', operation: 'enqueue', commandUuid: 'm-8' },
      { type: 'user', uuid: 'm-8', message: { role: 'user', content: 'x' } },
    ]);
    assert.deepStrictEqual([...await S.claudeHolds(SID, ['m-8'], where)], ['m-8']);
    fs.writeFileSync(path.join(proj, SID + '.jsonl'), '{"type":"queue-operation"}\n' + JSON.stringify({ type: 'user', uuid: 'm-9', message: { role: 'user', content: 'x' } }));
    assert.deepStrictEqual([...await S.claudeHolds(SID, ['m-9'], where)], ['m-9']);
    // none only when there is no file: one that can't be read says so
    fs.mkdirSync(path.join(proj, 'c-dir.jsonl'));
    await assert.rejects(S.claudeHolds('c-dir', ['m-1'], where), { code: 'EISDIR' });
    const readFile = fs.promises.readFile;   // the file gone between finding it and reading it
    fs.promises.readFile = async () => { throw Object.assign(new Error('gone'), { code: 'ENOENT' }); };
    try { assert.strictEqual((await S.claudeHolds(SID, ['m-9'], where)).size, 0); } finally { fs.promises.readFile = readFile; }

    // read back: the message that carries on is a line, the refusal before it isn't shown, and the turn is one
    const refused = { type: 'assistant', uuid: 'r', message: { role: 'assistant', model: '<synthetic>', content: [{ type: 'text', text: "You've hit your 5-hour limit · resets 4pm" }] } };
    const on = CM('user', W.carryOnText({ stoppedAt: NOW, now: NOW }), 'c');
    const LINE = 'A usage limit stopped this conversation at 3:54 PM. It carried on with another account.';
    assert.deepStrictEqual(S.claudeEvents([CM('user', 'go', 'u'), CM('assistant', [{ type: 'text', text: 'half' }], 'a'), refused, on, CM('assistant', [{ type: 'text', text: 'rest' }], 'b')], null, { turns: true }).map((e) => [e.kind, e.text]),
      [['user', 'go'], ['text', 'half'], ['note', LINE], ['text', 'rest'], ['turnEnd', undefined]]);
    const both = CM('user', W.carryOnText({ stoppedAt: NOW, now: NOW }) + '\nand the tests?', 'd');
    assert.deepStrictEqual(S.claudeEvents([CM('user', 'go', 'u'), refused, CM('user', 'queued', 'q'), refused, both]).map((e) => [e.kind, e.text]), [['user', 'go'], ['user', 'queued'], ['note', LINE], ['user', 'and the tests?']], 'queued ones refused too, and one taken up with it');
    assert.deepStrictEqual(S.claudeEvents([CM('user', 'go', 'u'), refused]).map((e) => e.kind), ['user', 'text'], 'a refusal nothing followed is shown as today');

    const read = (list) => S.claudeEvents(list, null, { turns: true }).map((e) => (e.kind === 'turnEnd' ? ['turnEnd', e.at] : [e.kind, e.text]));
    const answer = (text, uuid) => CM('assistant', [{ type: 'text', text }], uuid);
    const REFUSAL = refused.message.content[0].text;
    assert.deepStrictEqual(read([CM('user', 'go', 'u'), refused, CM('user', 'queued', 'q'), { ...refused, uuid: 'r2' }, both, answer('done', 'b')]),
      [['user', 'go'], ['user', 'queued'], ['note', LINE], ['user', 'and the tests?'], ['text', 'done'], ['turnEnd', 'b']], 'one turn, from the stop to its real end');
    assert.deepStrictEqual(read([CM('user', 'go', 'u'), answer('half', 'a'), refused, on]), [['user', 'go'], ['text', 'half'], ['note', LINE], ['turnEnd', 'c']]);
    assert.deepStrictEqual(read([CM('user', 'go', 'u'), answer('half', 'a'), refused, CM('user', 'next', 'n')]),
      [['user', 'go'], ['text', 'half'], ['text', REFUSAL], ['turnEnd', 'r'], ['user', 'next'], ['turnEnd', 'n']], 'nothing carried it on: as today');
    // a real answer closes what came before it: an earlier refusal stays, and turns end as ever
    assert.deepStrictEqual(read([CM('user', 'go', 'u'), refused, CM('user', 'again', 'v'), answer('ok', 'a'), CM('user', 'more', 'w'), { ...refused }, on, answer('rest', 'b'), CM('user', 'last', 'x')]),
      [['user', 'go'], ['text', REFUSAL], ['turnEnd', 'r'], ['user', 'again'], ['text', 'ok'], ['turnEnd', 'a'], ['user', 'more'], ['note', LINE], ['text', 'rest'], ['turnEnd', 'b'], ['user', 'last'], ['turnEnd', 'x']]);
    // refused again on the next account; and a later turn ends as ever
    assert.deepStrictEqual(read([CM('user', 'go', 'u'), refused, on, refused, CM('user', on.message.content, 'c2'), answer('rest', 'b'), CM('user', 'last', 'x')]),
      [['user', 'go'], ['note', LINE], ['note', LINE], ['text', 'rest'], ['turnEnd', 'b'], ['user', 'last'], ['turnEnd', 'x']]);
    // the queued ones behind the message are a record of their own, each a block: one turn still, until it is answered
    const queued = CM('user', [{ type: 'text', text: 'and the tests?\n' }, { type: 'text', text: 'then push\n' }], 'q2');
    assert.deepStrictEqual(read([CM('user', 'go', 'u'), refused, on, queued, answer('done', 'b'), CM('user', 'last', 'x')]),
      [['user', 'go'], ['note', LINE], ['user', 'and the tests?\nthen push'], ['text', 'done'], ['turnEnd', 'b'], ['user', 'last'], ['turnEnd', 'x']]);
    assert.deepStrictEqual(read([CM('user', 'go', 'u'), refused, on, answer('done', 'b'), queued]).map((e) => e[0]), ['user', 'note', 'text', 'turnEnd', 'user', 'turnEnd'], 'answered: the next ends it as ever');
    // a sub-agent's records are no answer of the main conversation, and carry nothing on
    assert.deepStrictEqual(read([CM('user', 'go', 'u'), refused, CM('assistant', [{ type: 'text', text: 'sub' }], 'z', { parent_tool_use_id: 't' }), on]).map((e) => e[0]), ['user', 'note', 'turnEnd']);
    assert.deepStrictEqual(read([CM('user', 'go', 'u'), refused, CM('user', on.message.content, 'z', { parent_tool_use_id: 't' })]).map((e) => e[0]), ['user', 'text', 'turnEnd']);

    // behind the message: the skill pack a new process is told, then the user's words with their pictures and files
    const PACK = '\n\n<skill_pack>\n[From the editor, not from the user: the skill pack pstack was switched on for this chat.]\n</skill_pack>';
    const FILES = '<attached_files>\nThe user attached these files and folders to this message; read any whose contents are not included.\n@/a/b.txt\n</attached_files>';
    const carried = on.message.content + PACK;
    assert.deepStrictEqual(S.claudeEvents([CM('user', carried, 'c')]), [{ kind: 'note', text: LINE }]);
    assert.deepStrictEqual(S.claudeEvents([CM('user', carried + '\nand the tests?', 'c')]), [{ kind: 'note', text: LINE }, { kind: 'user', text: 'and the tests?', queued: false }]);
    assert.deepStrictEqual(S.claudeEvents([CM('user', [{ type: 'text', text: carried }, { type: 'image', source: {} }, { type: 'text', text: 'see\n\n' + FILES }], 'c')]),
      [{ kind: 'note', text: LINE }, { kind: 'user', text: 'see', queued: false, images: 1, tag: 'b.txt' }]);
    assert.deepStrictEqual(S.claudeEvents([CM('user', carried + '\n' + FILES, 'c')]), [{ kind: 'note', text: LINE }, { kind: 'user', text: '', queued: false, tag: 'b.txt' }]);
    // typed behind by the user: theirs, and no refusal is hidden for it
    assert.deepStrictEqual(S.claudeEvents([refused, CM('user', on.message.content + ' what does this mean?', 'c')]).map((e) => e.kind), ['text', 'user']);

    // a handoff reads the same conversation: the message is nobody's words, and the stopped turn stays one
    const H = require('../src/handoff');
    assert.deepStrictEqual(H.turnsOf(S.claudeEvents([CM('user', 'go', 'u'), answer('half', 'a'), refused, on, answer('rest', 'b')])).map((t) => [t.user, t.items.map((i) => i.text)]), [['go', ['half', 'rest']]]);
  }

  // ---- the file of a conversation as it is now, by which a tab knows that another window has written in it (note 225)
  {
    const same = assert.deepStrictEqual, claudeDir = mk(), home = mk(), T = (min) => NOW + min * 60000;
    const claude = (id, o) => S.recordNow('claude', id, { dir: '/w', claudeDir, ...o }), codex = (id, o) => S.recordNow('codex', id, { dir: '/w', home, ...o });
    const put = (file, text, at) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); fs.utimesSync(file, at / 1000, at / 1000); return file; };
    const session = path.join(claudeDir, 'projects', '-w', 'c-1.jsonl');
    same([claude('c-1'), codex('t-1')], [null, null]);
    put(session, 'one\n', T(0)); same(claude('c-1'), { file: session, size: 4, time: T(0) }); put(session, 'one\ntwo\n', T(1)); same(claude('c-1'), { file: session, size: 8, time: T(1) });
    // it moves with its folder; and an id is no path
    const moved = path.join(claudeDir, 'projects', '-elsewhere', 'c-1.jsonl'); fs.mkdirSync(path.dirname(moved)); fs.renameSync(session, moved); same(claude('c-1'), { file: moved, size: 8, time: T(1) });
    same([claude('../-elsewhere/c-1'), claude(''), claude(null)], [null, null, null]);

    const thread = rollout(home, '2026-09-28', 't-1', ['one'], T(0)), was = codex('t-1'); same(was, { file: thread, size: 4, time: T(0) }); put(thread, 'one\ntwo\n', T(1));
    // where it was it is looked at, and Claude's in the folder of its directory, with no look at all the others; and
    // looked for where it is there no more
    const { readdirSync } = fs; put(session, 'one\n', T(3)); fs.readdirSync = () => { throw new Error('all are looked through'); };
    let now; try { now = [codex('t-1', { was }), claude('c-1')]; } finally { fs.readdirSync = readdirSync; } same(now, [{ file: thread, size: 8, time: T(1) }, { file: session, size: 4, time: T(3) }]);
    fs.unlinkSync(thread); const other = rollout(home, '2026-09-27', 't-1', ['one'], T(2)); same(codex('t-1', { was }), { file: other, size: 4, time: T(2) }); same(codex('t-2', { was: null }), null);
  }

process.exitCode = 0;   // it got here: the 1 set at the top is cleared
console.log('SESSIONS OK');
})().catch((e) => { console.error('SESSIONS FAILED:', e.stack || e.message); process.exit(1); });
