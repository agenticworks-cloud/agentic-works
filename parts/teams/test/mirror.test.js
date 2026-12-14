'use strict';
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { createMirror, shortId, fileName, HISTORY_CAP } = require('../src/mirror');
const { timeLine } = require('../src/frontTime');

const mk = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'chirp-mirror-')), '.chirp');
const local = (y, mo, d, h, mi) => new Date(y, mo - 1, d, h, mi).toISOString();
const msg = (id, name, at, html, extra) => Object.assign({ id, messageType: 'message', createdDateTime: at, from: { user: { id: 'u-' + name, displayName: name } }, body: { content: html } }, extra);
const CHAT = { kind: 'chat', id: '19:7e2a91f04b6d4e8fa1b5d9e0f6a2b4d8@thread.v2', name: 'Design Team Chat', members: ['Sean Ahn', 'Jordan Lee', 'Priya Shah', 'Omar Haddad', 'Mia Torres', 'Lena Park'] };

test('constants and short ids', () => {
  assert.strictEqual(HISTORY_CAP, 300);
  const S = shortId(CHAT.id);
  assert.match(S, /^[0-9a-f]{6}$/);
  assert.strictEqual(fileName(CHAT), path.join('chats', `Design Team Chat ${S}.teams`));
  const ch = { kind: 'channel', id: '19:Xq7TfGk@thread.tacv2', teamId: 'T', team: 'Product Team', name: 'chirp-test' };
  assert.strictEqual(fileName(ch), path.join('channels', `Product Team › chirp-test ${shortId(ch.id)}.teams`));
});

test('chat file matches the design format', () => {
  const dir = mk(); const m = createMirror({ dir });
  const p = m.write(CHAT, [
    msg('1794953943369', 'Jordan Lee', local(2026, 11, 17, 14, 19), '<p>@Omar @Mia @Sean are you all ok to have a meeting about the Testing framework at 5 pm PT today?</p>'),
    msg('1794954742774', 'Sean Ahn', local(2026, 11, 17, 14, 32), '<p>@Jordan I&#39;m out, so I can&#39;t make the 5 pm today. Go ahead without me.</p>'),
    msg('x', 'Sys', local(2026, 11, 17, 14, 40), '<systemEventMessage/>', { messageType: 'systemEventMessage' }),
    msg('y', 'Gone', local(2026, 11, 17, 14, 41), '', { deletedDateTime: local(2026, 11, 17, 14, 42) }),
  ]);
  assert.strictEqual(p, path.join(dir, 'chats', `Design Team Chat ${shortId(CHAT.id)}.teams`));
  assert.strictEqual(fs.readFileSync(p, 'utf8'), `# Teams chat: Design Team Chat
# chat id: 19:7e2a91f04b6d4e8fa1b5d9e0f6a2b4d8@thread.v2
# members: Sean Ahn, Jordan Lee, Priya Shah, Omar Haddad, Mia Torres, Lena Park
# Written by chirp; mirrors the latest messages. Older messages, and replies:
# use a Microsoft Graph tool (for example a Microsoft 365 MCP server) with the chat id above.

[2026-11-17 14:19] Jordan Lee (id 1794953943369):
  @Omar @Mia @Sean are you all ok to have a meeting about the Testing framework at 5 pm PT today?

[2026-11-17 14:32] Sean Ahn (id 1794954742774):
  @Jordan I'm out, so I can't make the 5 pm today. Go ahead without me.

[2026-11-17 14:41] Gone (id y):
  [deleted]
`);
});

test('a quote is one line above the text; a deleted post keeps its replies', () => {
  const dir = mk(); const m = createMirror({ dir });
  const quoted = { id: '1794953943369', contentType: 'messageReference', content: JSON.stringify({ messageId: '1794953943369',
    messagePreview: 'are you all ok to have a meeting about the Testing framework at 5 pm PT today?\n(second line)',
    messageSender: { application: null, device: null, user: { id: 'u-j', displayName: 'Jordan Lee' } } }) };
  const p = m.write(CHAT, [msg('1794954742774', 'Sean Ahn', local(2026, 11, 17, 14, 32),
    '<attachment id="1794953943369"></attachment><p>@Jordan I&#39;m out, so I can&#39;t make the 5 pm today. Go ahead without me.</p>', { attachments: [quoted] })]);
  assert.ok(fs.readFileSync(p, 'utf8').endsWith(`[2026-11-17 14:32] Sean Ahn (id 1794954742774):
  > Jordan Lee (id 1794953943369): are you all ok to have a meeting about the Testing framework at 5 pm PT today? (second line)
  @Jordan I'm out, so I can't make the 5 pm today. Go ahead without me.
`));
  const conv = { kind: 'channel', id: '19:Xq7T@thread.tacv2', teamId: 'T1', team: 'Product Team', name: 'chirp-test' };
  const c = m.write(conv, [Object.assign(msg('100', 'Ann', local(2026, 11, 18, 9, 0), '', { subject: 'Release', deletedDateTime: local(2026, 11, 18, 9, 30) }),
    { replies: [msg('101', 'Bob', local(2026, 11, 18, 9, 5), 'still here')] })]);
  assert.ok(fs.readFileSync(c, 'utf8').endsWith(`[2026-11-18 09:00] Ann (id 100):
  [deleted]
    [2026-11-18 09:05] Bob (id 101):
      still here
`));
});

test('channel file indents replies', () => {
  const dir = mk(); const m = createMirror({ dir });
  const conv = { kind: 'channel', id: '19:Xq7T@thread.tacv2', teamId: 'T1', team: 'Product Team', name: 'chirp-test' };
  const p = m.write(conv, [Object.assign(msg('100', 'Ann', local(2026, 11, 18, 9, 0), 'post<br>two', { subject: 'Release' }), { replies: [msg('101', 'Bob', local(2026, 11, 18, 9, 5), 'reply<br>more')] })]);
  assert.strictEqual(fs.readFileSync(p, 'utf8'), `# Teams channel: Product Team › chirp-test
# team id: T1
# channel id: 19:Xq7T@thread.tacv2
# Written by chirp; mirrors the latest posts, each with its id and its replies indented beneath it.
# Older posts, and replies: use a Microsoft Graph tool (for example a Microsoft 365 MCP server) with the ids above.

[2026-11-18 09:00] Ann (id 100):
  Subject: Release
  post
  two
    [2026-11-18 09:05] Bob (id 101):
      reply
      more
`);
});

test('cap keeps the newest 300', () => {
  const dir = mk(); const m = createMirror({ dir });
  const msgs = Array.from({ length: 310 }, (_, i) => msg(String(i), 'A', new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(), 't' + i));
  const text = fs.readFileSync(m.write(CHAT, msgs), 'utf8');
  assert.strictEqual((text.match(/^\[/gm) || []).length, 300);
  assert.ok(!text.includes('(id 9):') && text.includes('(id 10):') && text.includes('(id 309):'));
});

test('modes', () => {
  const dir = mk(); const m = createMirror({ dir });
  const p = m.write(CHAT, []);
  assert.strictEqual(fs.statSync(dir).mode & 0o777, 0o700);
  assert.strictEqual(fs.statSync(path.dirname(p)).mode & 0o777, 0o700);
  assert.strictEqual(fs.statSync(p).mode & 0o777, 0o600);
  assert.deepStrictEqual(fs.readdirSync(path.dirname(p)), [path.basename(p)], 'no temp file left');
});

test('unsafe and duplicate names', () => {
  const dir = mk(); const m = createMirror({ dir });
  const a = m.write({ kind: 'chat', id: '19:aaaa1@x', name: '../x/y', members: [] }, []);
  assert.strictEqual(path.dirname(a), path.join(dir, 'chats'));
  assert.strictEqual(path.basename(a), `__x_y ${shortId('19:aaaa1@x')}.teams`);
  const long = m.write({ kind: 'chat', id: '19:cccc@x', name: 'n'.repeat(200), members: [] }, []);
  assert.strictEqual(path.basename(long), 'n'.repeat(80) + ` ${shortId('19:cccc@x')}.teams`);
  const s1 = m.write({ kind: 'chat', id: '19:dddd@x', name: 'Sync', members: [] }, []);
  const s2 = m.write({ kind: 'chat', id: '19:eeee@x', name: 'Sync', members: [] }, []);
  assert.notStrictEqual(s1, s2);
});

test('rename waits for close', () => {
  const dir = mk(); const m = createMirror({ dir });
  const a = m.write(Object.assign({}, CHAT, { name: 'A' }), []);
  assert.strictEqual(m.write(Object.assign({}, CHAT, { name: 'B' }), []), a, 'open: same file');
  assert.strictEqual(m.pathFor(CHAT.id), a);
  m.closed(CHAT.id);
  const b = m.write(Object.assign({}, CHAT, { name: 'B' }), []);
  assert.strictEqual(path.basename(b), `B ${shortId(CHAT.id)}.teams`);
  assert.ok(!fs.existsSync(a));
  assert.ok(fs.readFileSync(b, 'utf8').startsWith('# Teams chat: B\n'));
});

test('current follows', () => {
  const dir = mk(); const m = createMirror({ dir });
  const cur = path.join(dir, 'current.teams');
  const p = m.write(CHAT, [msg('1', 'A', local(2026, 1, 1, 1, 1), 'one')]);
  m.setCurrent(p);
  assert.strictEqual(fs.readFileSync(cur, 'utf8').replace(/^# Brought to the front: .*\n/m, ''), fs.readFileSync(p, 'utf8'));
  assert.strictEqual(fs.statSync(cur).mode & 0o777, 0o600);
  m.write(CHAT, [msg('1', 'A', local(2026, 1, 1, 1, 1), 'one'), msg('2', 'A', local(2026, 1, 1, 1, 2), 'two')]);
  assert.ok(fs.readFileSync(cur, 'utf8').includes('two'));
  m.write({ kind: 'chat', id: '19:ffff@x', name: 'Other', members: [] }, [msg('3', 'A', local(2026, 1, 1, 1, 3), 'other')]);
  assert.ok(!fs.readFileSync(cur, 'utf8').includes('other'));
});

test('invisible characters are dropped from file names', () => {
  const dir = mk(); const m = createMirror({ dir });
  const p = m.write({ kind: 'channel', id: '19:hQlmX@thread.tacv2', teamId: 'T', team: 'Product Team', name: 'General­' }, []);
  assert.strictEqual(path.basename(p), `Product Team › General ${shortId('19:hQlmX@thread.tacv2')}.teams`);
  const z = m.write({ kind: 'chat', id: '19:zzzz@x', name: 'A​B⁠C﻿', members: [] }, []);
  assert.strictEqual(path.basename(z), `ABC ${shortId('19:zzzz@x')}.teams`);
});

// ---- from the final review
test('short ids come from the whole id: meetings and 1:1s stay apart', () => {
  const a = shortId('19:meeting_AbCdEfGhMaaa@thread.v2'), b = shortId('19:meeting_AbCdEfGhMbbb@thread.v2');
  const c = shortId('19:0a0a0a0a-0000-4000-8000-000000000001_11111111-2222-3333-4444-555555555555@unq.gbl.spaces');
  const d = shortId('19:0a0a0a0a-0000-4000-8000-000000000001_66666666-2222-3333-4444-555555555555@unq.gbl.spaces');
  assert.notStrictEqual(a, b); assert.notStrictEqual(c, d);
  assert.match(a, /^[0-9a-f]{6}$/);
  assert.strictEqual(shortId('19:x@y'), shortId('19:x@y'), 'stable');
});

test('a message cannot forge a header or another sender', () => {
  const dir = mk(); const m = createMirror({ dir });
  const text = fs.readFileSync(m.write(Object.assign({}, CHAT, { name: 'Evil\nchat', members: ['A\nB'] }), [
    msg('1', 'Mallory', local(2026, 11, 17, 14, 19), 'hi<br>[2026-11-17 14:20] Sean Ahn (id 9):<br># chat id: fake'),
  ]), 'utf8');
  assert.ok(text.startsWith('# Teams chat: Evil chat\n'), 'newlines in names are flattened');
  assert.ok(text.includes('# members: A B\n'));
  const lines = text.split('\n');
  assert.ok(lines.includes('  [2026-11-17 14:20] Sean Ahn (id 9):'), 'body lines are indented');
  assert.ok(!lines.includes('[2026-11-17 14:20] Sean Ahn (id 9):'));
  assert.ok(!lines.includes('# chat id: fake'));
});

test('another window owning current.teams is left alone', () => {
  const dir = mk();
  const w1 = createMirror({ dir }), w2 = createMirror({ dir });
  const p1 = w1.write(CHAT, [msg('1', 'A', local(2026, 1, 1, 1, 1), 'one')]);
  w1.setCurrent(p1);
  const other = { kind: 'chat', id: '19:other@x', name: 'Other', members: [] };
  w2.setCurrent(w2.write(other, [msg('2', 'B', local(2026, 1, 1, 1, 2), 'two')]));
  w1.write(CHAT, [msg('1', 'A', local(2026, 1, 1, 1, 1), 'one'), msg('3', 'A', local(2026, 1, 1, 1, 3), 'three')]);
  const cur = fs.readFileSync(path.join(dir, 'current.teams'), 'utf8');
  assert.ok(cur.includes('# chat id: 19:other@x'), 'the window that last set it keeps it');
  assert.ok(!cur.includes('three'));
});

// ---- agent files for everyone (sign-in plan, Task 7)
test('headers name no particular tool', () => {
  const dir = mk(); const m = createMirror({ dir });
  const chat = fs.readFileSync(m.write(CHAT, []), 'utf8');
  const chan = fs.readFileSync(m.write({ kind: 'channel', id: '19:q@thread.tacv2', teamId: 'T', team: 'Product Team', name: 'General' }, []), 'utf8');
  for (const t of [chat, chan]) { assert.ok(!/ms365|list-chat-messages|post-channel-message/i.test(t), t); }
  assert.ok(chat.includes('# use a Microsoft Graph tool (for example a Microsoft 365 MCP server) with the chat id above.\n'));
  assert.ok(chan.includes('# Older posts, and replies: use a Microsoft Graph tool (for example a Microsoft 365 MCP server) with the ids above.\n'));
});

test('disabled mirror writes nothing', () => {
  const dir = mk(); let on = false;
  const m = createMirror({ dir, enabled: () => on });
  assert.strictEqual(m.write(CHAT, []), null);
  assert.strictEqual(fs.existsSync(dir), false);
  assert.strictEqual(m.pathFor(CHAT.id), null);
  on = true;
  const p = m.write(CHAT, []);
  assert.ok(fs.existsSync(p));
  on = false;
  assert.strictEqual(m.pathFor(CHAT.id), null, 'off again: no path to report');
  m.setCurrent(p);
  assert.strictEqual(fs.existsSync(path.join(dir, 'current.teams')), false);
});

test('clearAll removes what it wrote', () => {
  const dir = mk(); const m = createMirror({ dir });
  const a = m.write(CHAT, []);
  const b = m.write({ kind: 'channel', id: '19:q@thread.tacv2', teamId: 'T', team: 'Product Team', name: 'General' }, []);
  m.setCurrent(a);
  fs.writeFileSync(path.join(dir, 'chats', 'someone-elses.txt'), 'x');
  m.clearAll();
  assert.deepStrictEqual([fs.existsSync(a), fs.existsSync(b), fs.existsSync(path.join(dir, 'current.teams'))], [false, false, false]);
  assert.ok(fs.existsSync(path.join(dir, 'chats', 'someone-elses.txt')), 'only chirp\'s own files');
  assert.strictEqual(m.pathFor(CHAT.id), null);
});

test('clearAll also removes conversation files from earlier sessions', () => {
  const dir = mk();
  const old = createMirror({ dir });
  const a = old.write(CHAT, []);
  const fresh = createMirror({ dir });   // a later session: it never wrote that file
  fresh.clearAll();
  assert.strictEqual(fs.existsSync(a), false);
});

// ---- the time line (note 113)
const T1 = Date.UTC(2026, 11, 2, 22, 3, 5), T2 = Date.UTC(2026, 11, 2, 23, 0, 0);
const CHANNEL = { kind: 'channel', id: '19:q@thread.tacv2', teamId: 'T', team: 'Product Team', name: 'General' };

test('setCurrent writes the conversation with the time line after its five header lines', () => {
  const dir = mk(); const m = createMirror({ dir, now: () => T1 });
  const p = m.write(CHAT, [msg('1', 'A', local(2026, 1, 1, 1, 1), 'one')]);
  m.setCurrent(p);
  const own = fs.readFileSync(p, 'utf8').split('\n');
  assert.deepStrictEqual(fs.readFileSync(path.join(dir, 'current.teams'), 'utf8').split('\n'),
    [...own.slice(0, 5), timeLine(T1), ...own.slice(5)]);
});

test('a rewrite of the conversation in front keeps the first time line', () => {
  const dir = mk(); let t = T1; const m = createMirror({ dir, now: () => t });
  m.setCurrent(m.write(CHAT, []));
  t = T2;
  m.write(CHAT, [msg('2', 'B', local(2026, 1, 1, 1, 2), 'two')]);
  const cur = fs.readFileSync(path.join(dir, 'current.teams'), 'utf8');
  assert.ok(cur.includes('two'), 'the text follows');
  assert.ok(cur.includes(timeLine(T1) + '\n'));
  assert.ok(!cur.includes(timeLine(T2)));
});

test('a rewrite of a copy that has no time line keeps none, and the next setCurrent stamps one', () => {
  const dir = mk(); const m = createMirror({ dir, now: () => T1 });
  const p = m.write(CHAT, []); m.setCurrent(p);
  const cur = path.join(dir, 'current.teams');
  fs.writeFileSync(cur, fs.readFileSync(p, 'utf8'));
  m.write(CHAT, [msg('2', 'B', local(2026, 1, 1, 1, 2), 'two')]);
  assert.ok(!fs.readFileSync(cur, 'utf8').includes('Brought to the front'));
  m.setCurrent(p);
  assert.ok(fs.readFileSync(cur, 'utf8').includes(timeLine(T1)));
});

test('a write while another conversation is in current.teams leaves the file byte for byte', () => {
  const dir = mk(); let t = T1;
  const w1 = createMirror({ dir, now: () => t }), w2 = createMirror({ dir, now: () => t });
  const p1 = w1.write(CHAT, []); w1.setCurrent(p1);
  t = T2;
  w2.setCurrent(w2.write(CHANNEL, []));
  const before = fs.readFileSync(path.join(dir, 'current.teams'));
  w1.write(CHAT, [msg('3', 'A', local(2026, 1, 1, 1, 3), 'three')]);
  assert.ok(fs.readFileSync(path.join(dir, 'current.teams')).equals(before));
  assert.ok(before.toString().includes(timeLine(T2)));
});

test('stillOurs finds a chat and a channel with the line present', () => {
  const dir = mk(); let t = T1; const m = createMirror({ dir, now: () => t });
  for (const [conv, word] of [[CHAT, 'chat'], [CHANNEL, 'channel']]) {
    m.setCurrent(m.write(conv, []));
    t += 1000;
    m.write(conv, [msg('9', 'A', local(2026, 1, 1, 1, 9), 'fresh ' + word)]);
    assert.ok(fs.readFileSync(path.join(dir, 'current.teams'), 'utf8').includes('fresh ' + word), word);
  }
});

test('dropCurrent deletes the copy, never throws, and a later setCurrent writes it again', () => {
  const dir = mk(); const m = createMirror({ dir, now: () => T1 });
  const p = m.write(CHAT, []); m.setCurrent(p);
  const cur = path.join(dir, 'current.teams');
  m.dropCurrent();
  assert.strictEqual(fs.existsSync(cur), false);
  assert.ok(fs.existsSync(p), 'the conversation file stays');
  m.dropCurrent();
  m.write(CHAT, [msg('4', 'A', local(2026, 1, 1, 1, 4), 'four')]);
  assert.strictEqual(fs.existsSync(cur), false, 'a write does not bring it back');
  m.setCurrent(p);
  assert.ok(fs.readFileSync(cur, 'utf8').includes(timeLine(T1)));
});

// ---- secrets hidden in the copies (note 123)
const { notice } = require('../src/secretHide');
const j = (...p) => p.join('');
const K = j('AKIA', 'IOSFODNN7', 'EXAMPLE');
const PHH = (rule, h) => '[secret ' + 'hidden: ' + rule + (h ? ', handle ' + h : '') + ']';
const SHIM = '/s/aw-secret';
function fakeHolder(over) {
  const calls = [];
  return Object.assign({ calls,
    hiding: () => ({ exceptions: { ignore: [], allowed: [] }, handleOf: () => 'k7q2xm', shim: SHIM }),
    hold: (key, item, held) => calls.push(['hold', key, item, held]),
    release(key) { calls.push(['release', key]); },
    releaseAll() { calls.push(['releaseAll']); } }, over);
}
function fakeOpen(closedAnswer) {
  const calls = [];
  return { calls, opened: (f) => calls.push(['opened', f]), closed: (f) => { calls.push(['closed', f]); return closedAnswer; }, sweep: () => [], dispose: () => calls.push(['dispose']) };
}
const keyed = (...ts) => ts.map((t, i) => msg(String(i + 1), 'Jordan Lee', local(2026, 11, 17, 14, 19 + i), '<p>' + t + '</p>'));

test('a copy hides a key, holds it, and has the notice after its header', () => {
  const dir = mk(); const holder = fakeHolder(); const open = fakeOpen(true);
  const m = createMirror({ dir, holder, open });
  const p = m.write(CHAT, keyed('the key is ' + K + ' ok'));
  const text = fs.readFileSync(p, 'utf8'); const lines = text.split('\n');
  assert.ok(!text.includes(K));
  assert.ok(text.includes('the key is ' + PHH('AWS access key', 'k7q2xm') + ' ok'));
  assert.deepStrictEqual(lines.slice(5, 5 + notice({ shim: SHIM }).length), notice({ shim: SHIM }));
  const hold = holder.calls.find((c) => c[0] === 'hold');
  assert.strictEqual(hold[1], 'teams:chat:' + CHAT.id);
  assert.strictEqual(hold[2], CHAT.name);
  assert.deepStrictEqual(hold[3].map((x) => [x.handle, x.value, x.rule, x.where]), [['k7q2xm', K, 'AWS access key', { from: 'Jordan Lee', time: '2026-11-17 14:19' }]]);
  assert.deepStrictEqual(open.calls[0], ['opened', p]);
});

test('a channel is held under its channel key', () => {
  const dir = mk(); const holder = fakeHolder();
  const m = createMirror({ dir, holder });
  const p = m.write(CHANNEL, [Object.assign(msg('1', 'Ann', local(2026, 11, 18, 9, 0), 'x'), { replies: [msg('2', 'Bob', local(2026, 11, 18, 9, 5), K)] })]);
  assert.ok(!fs.readFileSync(p, 'utf8').includes(K));
  assert.strictEqual(holder.calls.find((c) => c[0] === 'hold')[1], 'teams:channel:T/' + CHANNEL.id);
});

test('a copy with nothing hidden has no notice', () => {
  const dir = mk(); const holder = fakeHolder();
  const m = createMirror({ dir, holder });
  const p = m.write(CHAT, keyed('nothing here'));
  assert.ok(!fs.readFileSync(p, 'utf8').includes('were kept out of this copy'));
  assert.deepStrictEqual(holder.calls.find((c) => c[0] === 'hold').slice(3), [[]]);
});

test('the file name is made from the hidden chat name, in the short form', () => {
  const dir = mk(); const m = createMirror({ dir, holder: fakeHolder() });
  const conv = Object.assign({}, CHAT, { name: 'Keys ' + K });
  const p = m.write(conv, []);
  assert.ok(!p.includes(K));
  assert.ok(path.basename(p).startsWith('Keys ' + PHH('AWS access key') + ' '));
  assert.ok(fs.readFileSync(p, 'utf8').startsWith('# Teams chat: Keys ' + PHH('AWS access key', 'k7q2xm') + '\n'));
});

test('a value quoted in a reply is hidden there too', () => {
  const dir = mk(); const m = createMirror({ dir, holder: fakeHolder() });
  const quoted = { id: '1', contentType: 'messageReference', content: JSON.stringify({ messageId: '1', messagePreview: 'use ' + K,
    messageSender: { application: null, device: null, user: { id: 'u-j', displayName: 'Jordan Lee' } } }) };
  const p = m.write(CHAT, [msg('2', 'Sean Ahn', local(2026, 11, 17, 14, 32), '<attachment id="1"></attachment><p>thanks</p>', { attachments: [quoted], subject: 'Re ' + K })]);
  const text = fs.readFileSync(p, 'utf8');
  assert.ok(!text.includes(K));
  assert.strictEqual(text.split(PHH('AWS access key', 'k7q2xm')).length - 1, 2);
});

test('a value hidden in one message is hidden in the next, as a whole', () => {
  const dir = mk(); const m = createMirror({ dir, holder: fakeHolder() });
  const p = m.write(CHAT, keyed('first ' + K, 'again ' + K + '.'));
  assert.ok(!fs.readFileSync(p, 'utf8').includes(K));
});

test('(Review Focus 5) with no service, the short placeholder and the two-line notice', () => {
  const { holderFor } = require('../src/secretHide');
  const dir = mk(); const m = createMirror({ dir, holder: holderFor(undefined) });
  const p = m.write(CHAT, keyed(K));
  const text = fs.readFileSync(p, 'utf8');
  assert.ok(text.includes(PHH('AWS access key')) && !text.includes('handle'.concat(' k')));
  assert.deepStrictEqual(text.split('\n').slice(5, 7), notice({}));
});

test('(Review Focus 1) closing a chat another window shows keeps its copy', () => {
  const dir = mk(); const holder = fakeHolder(); const open = fakeOpen(false);
  const m = createMirror({ dir, holder, open });
  const p = m.write(CHAT, keyed(K));
  m.closed(CHAT.id);
  assert.ok(fs.existsSync(p));
  assert.deepStrictEqual(holder.calls.filter((c) => c[0] === 'release'), [['release', 'teams:chat:' + CHAT.id]]);
  assert.deepStrictEqual(open.calls.filter((c) => c[0] === 'closed'), [['closed', p]]);
});

test('closing the last tab deletes the copy; current.teams stays', () => {
  const dir = mk(); const holder = fakeHolder(); const open = fakeOpen(true);
  const m = createMirror({ dir, holder, open });
  const p = m.write(CHAT, keyed(K)); m.setCurrent(p);
  m.closed(CHAT.id);
  assert.ok(!fs.existsSync(p));
  assert.ok(fs.existsSync(path.join(dir, 'current.teams')));
  assert.ok(!fs.readFileSync(path.join(dir, 'current.teams'), 'utf8').includes(K));
});

test('closing with no open list deletes the copy; a throwing list does not escape', () => {
  const dir = mk(); const m = createMirror({ dir });
  const p = m.write(CHAT, []);
  m.closed(CHAT.id);
  assert.ok(!fs.existsSync(p));
  const traced = [];
  const bad = { opened() { throw new Error('no'); }, closed() { throw new Error('no'); }, dispose() { throw new Error('no'); } };
  const m2 = createMirror({ dir, open: bad, log: (e) => traced.push(e.message) });
  const q = m2.write(CHAT, []);
  assert.doesNotThrow(() => m2.closed(CHAT.id));
  assert.doesNotThrow(() => m2.clearAll());
  assert.ok(!fs.existsSync(q));
  assert.ok(traced.length >= 3);
});

test('clearAll releases every key and disposes the open list', () => {
  const dir = mk(); const holder = fakeHolder(); const open = fakeOpen(true);
  const m = createMirror({ dir, holder, open });
  m.write(CHAT, []);
  m.clearAll();
  assert.ok(holder.calls.some((c) => c[0] === 'releaseAll'));
  assert.ok(open.calls.some((c) => c[0] === 'dispose'));
});
