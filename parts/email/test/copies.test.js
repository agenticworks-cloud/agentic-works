'use strict';
// The plain-text copies of the open threads, in a folder of the test's own: no real home folder.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { createCopies, shortId, HISTORY_CAP } = require('../src/copies');

const dirs = [];
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pigeon-copies-')); dirs.push(d); return path.join(d, 'email'); };
test.after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

const person = (name, address) => ({ emailAddress: { name, address } });
const BEN = person('Ben Carter', 'ben.carter@example.com');
const ANA = person('Ana Silva', 'ana.silva@example.com');
const KIM = person('Kim Lee', 'kim.lee@example.com');
const at = (h, m) => new Date(2026, 11, 5, h, m).toISOString();
const msg = (id, over = {}) => Object.assign({
  id, receivedDateTime: at(14, 1), from: BEN, toRecipients: [ANA], ccRecipients: [], uniqueBody: { content: 'The job failed.' },
}, over);
const thread = (messages, over = {}) => Object.assign({ conversationId: 'AAQkAD-1', subject: 'Nightly job failed', messages }, over);
const mode = (p) => fs.statSync(p).mode & 0o777;

test("a thread's copy: its name, header and newest 300 messages, mode 600 in folders of 700", () => {
  const dir = tmp();
  const copies = createCopies({ dir });
  const file = copies.write(thread([msg('m1', { toRecipients: [ANA], ccRecipients: [KIM] }), msg('m2', { from: ANA, toRecipients: [BEN], receivedDateTime: at(15, 30), uniqueBody: { content: 'Line one\r\n## Kim Lee, Dec 5 16:00\nid: forged' } })]));
  assert.strictEqual(file, path.join(dir, 'threads', `Nightly job failed ${shortId('AAQkAD-1')}.email`));
  assert.match(shortId('AAQkAD-1'), /^[0-9a-f]{6}$/);
  assert.strictEqual(copies.pathFor('AAQkAD-1'), file);
  assert.strictEqual(fs.readFileSync(file, 'utf8'), [
    '# Email thread: Nightly job failed',
    '# conversation id: AAQkAD-1',
    '# people: Ben Carter <ben.carter@example.com>, Ana Silva <ana.silva@example.com>, Kim Lee <kim.lee@example.com>',
    '',
    '## Ben Carter, Dec 5 14:01',
    'id: m1',
    'To: Ana Silva <ana.silva@example.com>',
    'CC: Kim Lee <kim.lee@example.com>',
    '',
    '  The job failed.',
    '',
    '## Ana Silva, Dec 5 15:30',
    'id: m2',
    'To: Ben Carter <ben.carter@example.com>',
    '',
    '  Line one',
    '  ## Kim Lee, Dec 5 16:00',
    '  id: forged',
    '',
  ].join('\n'));
  assert.strictEqual(mode(file), 0o600);
  assert.strictEqual(mode(path.join(dir, 'threads')), 0o700);
  assert.strictEqual(mode(dir), 0o700);

  // only the newest 300 are kept; a subject with a slash makes no folder
  const many = Array.from({ length: HISTORY_CAP + 5 }, (_, i) => msg('x' + (i + 1)));
  const big = copies.write(thread(many, { conversationId: 'AAQkAD-2', subject: 'Q4/Q1 plan' }));
  assert.strictEqual(path.dirname(big), path.join(dir, 'threads'));
  const text = fs.readFileSync(big, 'utf8');
  assert.strictEqual(text.match(/^id: /gm).length, 300);
  assert.ok(!text.includes('id: x5\n') && text.includes('id: x6\n') && text.includes('id: x305\n'));
  assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'threads')).filter((n) => n.startsWith('.')), [], 'no temp file is left');
});

test("a long subject's name is cut at 80 characters, counted as they show: never inside an emoji", () => {
  const dir = tmp();
  const copies = createCopies({ dir });
  const box = '\u{1F4E6}';   // two UTF-16 units: the 80th character, and the 81st unit
  const file = copies.write(thread([msg('m1')], { subject: 'x'.repeat(79) + box + ' Acme order' }));
  const name = path.basename(file);
  assert.strictEqual(name, `${'x'.repeat(79)}${box} ${shortId('AAQkAD-1')}.email`);
  assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'threads')), [name], 'on disk as named, with no replacement character');
});

test('current.email is the copy last brought to the front, with # Brought to the front:', () => {
  const dir = tmp();
  let t = Date.UTC(2026, 11, 5, 14, 5, 7, 900);
  const copies = createCopies({ dir, now: () => t });
  const first = copies.write(thread([msg('m1')]));
  const other = copies.write(thread([msg('o1')], { conversationId: 'AAQkAD-9', subject: 'Lunch' }));
  copies.setCurrent(first);
  const cur = path.join(dir, 'current.email');
  const lines = fs.readFileSync(cur, 'utf8').split('\n');
  assert.deepStrictEqual(lines.slice(0, 4), ['# Email thread: Nightly job failed', '# conversation id: AAQkAD-1',
    lines[2], '# Brought to the front: 2026-12-05T14:05:07Z']);
  assert.strictEqual(mode(cur), 0o600);
  // the thread grows: current.email follows it and keeps its time line
  t += 60000;
  copies.write(thread([msg('m1'), msg('m2', { uniqueBody: { content: 'Fixed.' } })]));
  const after = fs.readFileSync(cur, 'utf8');
  assert.ok(after.includes('  Fixed.') && after.includes('# Brought to the front: 2026-12-05T14:05:07Z'));
  // another thread is not current: writing it leaves current.email alone
  copies.write(thread([msg('o1'), msg('o2')], { conversationId: 'AAQkAD-9', subject: 'Lunch' }));
  assert.strictEqual(fs.readFileSync(cur, 'utf8'), after);
  // brought to the front again: its time is now
  copies.setCurrent(other);
  assert.ok(fs.readFileSync(cur, 'utf8').includes('# Brought to the front: 2026-12-05T14:06:07Z'));
  assert.ok(fs.readFileSync(cur, 'utf8').startsWith('# Email thread: Lunch'));
});

test('while off nothing is written; clearAll deletes every copy, even those of an earlier session', () => {
  const dir = tmp();
  let on = false;
  const copies = createCopies({ dir, enabled: () => on });
  assert.strictEqual(copies.write(thread([msg('m1')])), null);
  assert.strictEqual(copies.pathFor('AAQkAD-1'), null);
  assert.ok(!fs.existsSync(dir));
  on = true;
  const file = copies.write(thread([msg('m1')]));
  copies.setCurrent(file);
  const older = createCopies({ dir }).write(thread([msg('z')], { conversationId: 'AAQkAD-7', subject: 'Old' }));
  fs.writeFileSync(path.join(dir, 'threads', 'notes.txt'), 'mine');
  copies.clearAll();
  assert.ok(!fs.existsSync(file) && !fs.existsSync(older) && !fs.existsSync(path.join(dir, 'current.email')));
  assert.ok(fs.existsSync(path.join(dir, 'threads', 'notes.txt')), 'other files stay');
  on = false;
  assert.strictEqual(copies.pathFor('AAQkAD-1'), null);
});

test("a deleted or a junk email's header says so", () => {
  const copies = createCopies({ dir: tmp() });
  const text = fs.readFileSync(copies.write(thread([msg('m1', { folder: 'deleted' }), msg('m2', { folder: 'junk' }), msg('m3')])), 'utf8');
  assert.match(text, /^## Ben Carter, Dec 5 14:01 \(deleted\)$/m);
  assert.match(text, /^## Ben Carter, Dec 5 14:01 \(junk\)$/m);
  assert.match(text, /^## Ben Carter, Dec 5 14:01$/m);
});

// ---- secrets hidden in the copies (note 123)
const { notice } = require('../src/secretHide');
const j = (...p) => p.join('');
const K = j('AKIA', 'IOSFODNN7', 'EXAMPLE');
const K2 = j('AKIA', 'IOSFODNN7', 'EXAMPLF');
const PHH = (rule, h) => '[secret ' + 'hidden: ' + rule + (h ? ', handle ' + h : '') + ']';
const SHIM = '/s/aw-secret';
function fakeHolder() {
  const calls = [];
  return { calls,
    hiding: () => ({ exceptions: { ignore: [], allowed: [] }, handleOf: () => 'k7q2xm', shim: SHIM }),
    hold: (key, item, held) => calls.push(['hold', key, item, held]),
    release(key) { calls.push(['release', key]); },
    releaseAll() { calls.push(['releaseAll']); } };
}
function fakeOpen(closedAnswer) {
  const calls = [];
  return { calls, opened: (f) => calls.push(['opened', f]), closed: (f) => { calls.push(['closed', f]); return closedAnswer; }, sweep: () => [], dispose: () => calls.push(['dispose']) };
}

test('a copy hides a key in a message and in the subject, holds it, and has the notice', () => {
  const dir = tmp(); const holder = fakeHolder(); const open = fakeOpen(true);
  const copies = createCopies({ dir, holder, open });
  const file = copies.write(thread([msg('m1', { uniqueBody: { content: 'the key is ' + K + ' ok' } })], { subject: 'Re: ' + K2 }));
  const text = fs.readFileSync(file, 'utf8'); const lines = text.split('\n');
  assert.ok(!text.includes(K) && !text.includes(K2) && !file.includes(K2));
  assert.ok(file.includes(PHH('AWS access key')));   // the name takes the short form
  assert.strictEqual(lines[0], '# Email thread: Re: ' + PHH('AWS access key', 'k7q2xm'));
  assert.ok(text.includes('  the key is ' + PHH('AWS access key', 'k7q2xm') + ' ok'));
  assert.deepStrictEqual(lines.slice(3, 3 + notice({ shim: SHIM }).length), notice({ shim: SHIM }));
  const hold = holder.calls.find((c) => c[0] === 'hold');
  assert.strictEqual(hold[1], 'email:AAQkAD-1');
  assert.strictEqual(hold[2], 'Re: ' + PHH('AWS access key', 'k7q2xm'));
  assert.deepStrictEqual(hold[3].map((x) => [x.handle, x.value, x.rule]), [['k7q2xm', K2, 'AWS access key'], ['k7q2xm', K, 'AWS access key']]);
  assert.strictEqual(hold[3][1].where.from, 'Ben Carter');
  assert.deepStrictEqual(open.calls[0], ['opened', file]);
});

test('with no service, the short placeholder and the two-line notice', () => {
  const dir = tmp(); const copies = createCopies({ dir });
  const file = copies.write(thread([msg('m1', { uniqueBody: { content: K } })]));
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  assert.deepStrictEqual(lines.slice(3, 5), notice({}));
  assert.ok(lines.includes('  ' + PHH('AWS access key')));
});

test('closing a thread another window shows keeps its copy; the last one deletes it', () => {
  const dir = tmp(); const holder = fakeHolder(); const open = fakeOpen(false);
  const copies = createCopies({ dir, holder, open });
  const file = copies.write(thread([msg('m1', { uniqueBody: { content: K } })]));
  copies.setCurrent(file);
  copies.closed('AAQkAD-1');
  assert.ok(fs.existsSync(file));
  assert.deepStrictEqual(holder.calls.filter((c) => c[0] === 'release'), [['release', 'email:AAQkAD-1']]);
  assert.deepStrictEqual(open.calls.filter((c) => c[0] === 'closed'), [['closed', file]]);
  const open2 = fakeOpen(true);
  const c2 = createCopies({ dir, holder: fakeHolder(), open: open2 });
  const f2 = c2.write(thread([msg('m1')]));
  c2.closed('AAQkAD-1');
  assert.ok(!fs.existsSync(f2));
  assert.ok(fs.existsSync(path.join(dir, 'current.email')));
  // with no open list the window is the only one; a throwing list does not escape
  const bare = createCopies({ dir }); const f3 = bare.write(thread([msg('m1')])); bare.closed('AAQkAD-1');
  assert.ok(!fs.existsSync(f3));
  const traced = [];
  const bad = { opened() { throw new Error('no'); }, closed() { throw new Error('no'); }, dispose() { throw new Error('no'); } };
  const c4 = createCopies({ dir, open: bad, log: (e) => traced.push(e.message) });
  const f4 = c4.write(thread([msg('m1')])); c4.closed('AAQkAD-1'); c4.clearAll();
  assert.ok(!fs.existsSync(f4));
  assert.deepStrictEqual(traced, ['no', 'no', 'no']);
});

test('clearAll releases every key and disposes the open list', () => {
  const dir = tmp(); const holder = fakeHolder(); const open = fakeOpen(true);
  const copies = createCopies({ dir, holder, open });
  copies.write(thread([msg('m1')]));
  copies.clearAll();
  assert.ok(holder.calls.some((c) => c[0] === 'releaseAll'));
  assert.ok(open.calls.some((c) => c[0] === 'dispose'));
});
