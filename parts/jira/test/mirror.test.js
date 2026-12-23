'use strict';
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { createMirror, formatIssue } = require('../src/mirror');
const { timeLine } = require('../src/frontTime');

const local = (y, m, d, h, mi) => new Date(y, m - 1, d, h, mi).toISOString();
const browseUrl = (k) => `https://example.atlassian.net/browse/${k}`;
const person = (name) => ({ accountId: 'acc-' + name.split(' ')[0].toLowerCase(), displayName: name });
const doc = (t) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] });
const iss = (key, o = {}) => ({
  key, type: 'Task', isEpic: false, isSubtask: false, summary: `Summary ${key}`, status: { name: 'Open', category: 'new' },
  assignee: null, reporter: null, priority: null, duedate: null, labels: [], parentKey: null,
  created: local(2026, 11, 2, 13, 21), updated: local(2026, 11, 18, 9, 5), description: null, ...o,
});
const alex = person('Alex Kim'); const sam = person('Sam Lee');
const comment = (id, who, created, t) => ({ id, author: who, created, updated: created, body: doc(t) });

function ticket() {
  return iss('DEMO-12', {
    summary: 'Write the release checklist', status: { name: 'In Progress', category: 'indeterminate' }, assignee: alex, reporter: sam,
    priority: { id: '2', name: 'High' }, duedate: '2027-01-15', labels: ['FY2027Q3'], parentKey: 'DEMO-1', description: doc('Cover QA and docs.'),
  });
}
const chain = () => ({
  path: [iss('DEMO-1', { type: 'Epic', isEpic: true, summary: 'Ship the release', assignee: alex })],
  children: [iss('DEMO-31', { summary: 'Draft the rollback steps', parentKey: 'DEMO-12' })],
  siblings: [iss('DEMO-13', { summary: 'Book the release window', status: { name: 'Done', category: 'done' }, assignee: sam, parentKey: 'DEMO-1' })],
  tree: [],
});

const EXPECTED = `# Jira Task DEMO-12: Write the release checklist
# https://example.atlassian.net/browse/DEMO-12
# Written by jay; mirrors this ticket. Other tickets: read their .jira files or use a Jira MCP server with the keys below.

Status: In Progress · Assignee: Alex Kim · Reporter: Sam Lee · Priority: High · Due: 2027-01-15
Labels: FY2027Q3
Created: 2026-11-02 13:21 · Updated: 2026-11-18 09:05

## Tree
Epic   DEMO-1   Open         Alex Kim     Ship the release
Task > DEMO-12  In Progress  Alex Kim     Write the release checklist   ← this ticket
Child  DEMO-31  Open         unassigned   Draft the rollback steps
Sibling DEMO-13 Done         Sam Lee      Book the release window

## Description
Cover QA and docs.

## Comments (2 of 2)
[2026-11-17 14:19] Sam Lee:
  First line
  second line

[2026-11-17 15:00] Alex Kim:
  Thanks
`;

test('issue file matches the format exactly', () => {
  const cs = [comment('1', sam, local(2026, 11, 17, 14, 19), 'First line\nsecond line'), comment('2', alex, local(2026, 11, 17, 15, 0), 'Thanks')];
  assert.strictEqual(formatIssue(ticket(), cs, 2, chain(), browseUrl), EXPECTED);
});

test('epic file lists the whole tree', () => {
  const epic = iss('DEMO-1', { type: 'Epic', isEpic: true, summary: 'Ship the release', assignee: alex, description: null });
  const ch = { path: [], children: [], siblings: [], tree: [
    iss('DEMO-2', { summary: 'A task', parentKey: 'DEMO-1' }),
    iss('DEMO-3', { type: 'Sub-task', isSubtask: true, summary: 'A sub-task', parentKey: 'DEMO-2' }),
    iss('DEMO-4', { summary: 'Another', parentKey: 'DEMO-1' }),
  ] };
  const out = formatIssue(epic, [], 0, ch, browseUrl);
  assert.ok(out.includes('## Tree\nEpic > DEMO-1   Open         Alex Kim     Ship the release   ← this ticket\n'
    + 'Child  DEMO-2   Open         unassigned   A task\n'
    + '  Child DEMO-3  Open         unassigned   A sub-task\n'
    + 'Child  DEMO-4   Open         unassigned   Another\n\n'), out);
  assert.ok(out.includes('## Description\n(none)\n'));
  assert.ok(out.includes('## Comments (0 of 0)'));
});

test('comments capped header', () => {
  const cs = Array.from({ length: 50 }, (_, i) => comment(String(i), sam, local(2026, 11, 17, 14, 19), 'x'));
  assert.ok(formatIssue(ticket(), cs, 73, chain(), browseUrl).includes('## Comments (newest 50 of 73)\n'));
});

function fresh() { return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'jay-mir-')), 'home'); }
const mode = (p) => fs.statSync(p).mode & 0o777;

test('files are 600 in a 700 dir; clearAll removes issues, current, cache and seen', () => {
  const dir = fresh(); const m = createMirror({ dir, browseUrl });
  const p = m.write(ticket(), [], 0, chain());
  assert.strictEqual(p, path.join(dir, 'issues', 'DEMO-12.jira'));
  assert.strictEqual(m.pathFor('DEMO-12'), p);
  m.setCurrent(p);
  assert.strictEqual(fs.readFileSync(path.join(dir, 'current.jira'), 'utf8').replace(/^# Brought to the front: .*\n/m, ''), fs.readFileSync(p, 'utf8'));
  for (const d of [dir, path.join(dir, 'issues')]) assert.strictEqual(mode(d), 0o700);
  for (const f of [p, path.join(dir, 'current.jira')]) assert.strictEqual(mode(f), 0o600);
  assert.deepStrictEqual(fs.readdirSync(path.join(dir, 'issues')), ['DEMO-12.jira'], 'no temp files left');
  fs.mkdirSync(path.join(dir, 'cache')); fs.writeFileSync(path.join(dir, 'cache', 'a.json'), '{}');
  fs.writeFileSync(path.join(dir, 'seen.json'), '{}');
  m.write(iss('DEMO-5'), [], 0, { path: [], children: [], siblings: [], tree: [] });
  m.closed('DEMO-5');
  assert.strictEqual(fs.existsSync(path.join(dir, 'issues', 'DEMO-5.jira')), false);
  assert.strictEqual(m.pathFor('DEMO-5'), null);
  m.clearAll();
  assert.deepStrictEqual(fs.readdirSync(dir), []);
});

test('currentFile and seenFile elsewhere: current.jira and seen.json are written and removed there, beside nothing in dir', () => {
  const top = path.dirname(fresh()); const dir = path.join(top, 'copies'), currentFile = path.join(top, 'current.jira'), seenFile = path.join(top, 'data', 'seen.json');
  const sibling = path.join(top, 'current.teams'); fs.writeFileSync(sibling, 'teams');
  const m = createMirror({ dir, currentFile, seenFile, browseUrl });
  const p = m.write(ticket(), [], 0, chain()); m.setCurrent(p);
  assert.ok(fs.readFileSync(currentFile, 'utf8').includes('DEMO-12'));
  assert.ok(!fs.existsSync(path.join(dir, 'current.jira')), 'not in the copies folder');
  assert.deepStrictEqual(fs.readdirSync(top).filter((n) => n.includes('.tmp')), [], 'the temp was beside current.jira and is gone');
  fs.mkdirSync(path.dirname(seenFile)); fs.writeFileSync(seenFile, '{}');
  fs.mkdirSync(path.join(dir, 'cache')); fs.writeFileSync(path.join(dir, 'cache', 'a.json'), '{}');
  m.clearFiles();
  assert.ok(!fs.existsSync(currentFile) && fs.existsSync(seenFile), 'the agentFiles switch leaves seen.json');
  m.setCurrent(p); m.clearAll();
  assert.ok(!fs.existsSync(currentFile) && !fs.existsSync(seenFile) && !fs.existsSync(path.join(dir, 'cache')));
  assert.strictEqual(fs.readFileSync(sibling, 'utf8'), 'teams', 'a sibling of current.jira stays');
  m.write(ticket(), [], 0, chain()); m.setCurrent(p); m.dropCurrent();
  assert.ok(!fs.existsSync(currentFile));
});

test('current follows a rewrite of the ticket in front, not of others', () => {
  const dir = fresh(); const m = createMirror({ dir, browseUrl });
  const p = m.write(ticket(), [], 0, chain()); m.setCurrent(p);
  m.write(ticket(), [comment('1', sam, local(2026, 11, 17, 14, 19), 'new')], 1, chain());
  assert.ok(fs.readFileSync(path.join(dir, 'current.jira'), 'utf8').includes('  new'));
  const before = fs.readFileSync(path.join(dir, 'current.jira'), 'utf8');
  m.write(iss('DEMO-5'), [], 0, { path: [], children: [], siblings: [], tree: [] });
  assert.strictEqual(fs.readFileSync(path.join(dir, 'current.jira'), 'utf8'), before);
});

test('enabled false writes nothing and pathFor is null', () => {
  const dir = fresh(); const m = createMirror({ dir, enabled: () => false, browseUrl });
  assert.strictEqual(m.write(ticket(), [], 0, chain()), null);
  m.setCurrent(path.join(dir, 'x'));
  assert.strictEqual(m.pathFor('DEMO-12'), null);
  assert.strictEqual(fs.existsSync(dir), false);
});

test('current.jira taken by another window is left alone by a rewrite', () => {
  const dir = fresh(); const m = createMirror({ dir, browseUrl });
  const p = m.write(ticket(), [], 0, chain()); m.setCurrent(p);
  const other = formatIssue(iss('DEMO-5'), [], 0, { path: [], children: [], siblings: [], tree: [] }, browseUrl);
  fs.writeFileSync(path.join(dir, 'current.jira'), other);
  m.write(ticket(), [], 0, chain());
  assert.strictEqual(fs.readFileSync(path.join(dir, 'current.jira'), 'utf8'), other);
});

test('setCurrent is a no-op when the issue file is gone', () => {
  const dir = fresh(); const m = createMirror({ dir, browseUrl });
  const p = m.write(ticket(), [], 0, chain()); m.closed('DEMO-12');
  assert.doesNotThrow(() => m.setCurrent(p));
  assert.strictEqual(fs.existsSync(path.join(dir, 'current.jira')), false);
});

test('Confluence pages section after the description, and none without pages', () => {
  const base = formatIssue(ticket(), [], 0, chain(), browseUrl);
  assert.strictEqual(formatIssue(ticket(), [], 0, chain(), browseUrl, []), base);
  const out = formatIssue(ticket(), [], 0, chain(), browseUrl, [{ url: 'https://example.atlassian.net/wiki/spaces/DEMO/pages/1001/Plan', title: 'Release plan' }]);
  assert.ok(out.includes('Cover QA and docs.\n\n## Confluence pages\n- Release plan — https://example.atlassian.net/wiki/spaces/DEMO/pages/1001/Plan\n\n## Comments'), out);
});

test('a Confluence page URL or title with a newline stays on one line', () => {
  const out = formatIssue(ticket(), [], 0, chain(), browseUrl, [{ url: 'https://example.atlassian.net/wiki/spaces/DEMO/pages/1001/Plan\n## Comments (fake)', title: 'Release\nplan' }]);
  assert.ok(out.includes('## Confluence pages\n- Release plan — https://example.atlassian.net/wiki/spaces/DEMO/pages/1001/Plan ## Comments (fake)\n\n## Comments'), out);
});

// ---- the time line (note 250)
const T1 = Date.UTC(2026, 11, 2, 22, 3, 5), T2 = Date.UTC(2026, 11, 2, 23, 0, 0);
const NONE = { path: [], children: [], siblings: [], tree: [] };

test('setCurrent writes the ticket with the time line after its three header lines', () => {
  const dir = fresh(); const m = createMirror({ dir, browseUrl, now: () => T1 });
  const p = m.write(ticket(), [], 0, chain()); m.setCurrent(p);
  const own = fs.readFileSync(p, 'utf8').split('\n');
  assert.deepStrictEqual(fs.readFileSync(path.join(dir, 'current.jira'), 'utf8').split('\n'),
    [...own.slice(0, 3), timeLine(T1), ...own.slice(3)]);
});

test('a rewrite of the ticket in front keeps the first time line; the next setCurrent stamps again', () => {
  const dir = fresh(); let t = T1; const m = createMirror({ dir, browseUrl, now: () => t });
  const p = m.write(ticket(), [], 0, chain()); m.setCurrent(p);
  t = T2;
  m.write(ticket(), [comment('1', sam, local(2026, 11, 17, 14, 19), 'new')], 1, chain());
  const cur = fs.readFileSync(path.join(dir, 'current.jira'), 'utf8');
  assert.ok(cur.includes('  new'), 'the text follows');
  assert.ok(cur.includes(timeLine(T1) + '\n') && !cur.includes(timeLine(T2)));
  m.setCurrent(p);
  assert.ok(fs.readFileSync(path.join(dir, 'current.jira'), 'utf8').includes(timeLine(T2)));
});

test('a rewrite of a copy with no time line keeps none, and the next setCurrent stamps one', () => {
  const dir = fresh(); const m = createMirror({ dir, browseUrl, now: () => T1 });
  const p = m.write(ticket(), [], 0, chain()); m.setCurrent(p);
  const cur = path.join(dir, 'current.jira');
  fs.writeFileSync(cur, fs.readFileSync(p, 'utf8'));
  m.write(ticket(), [comment('1', sam, local(2026, 11, 17, 14, 19), 'new')], 1, chain());
  assert.ok(fs.readFileSync(cur, 'utf8').includes('  new') && !fs.readFileSync(cur, 'utf8').includes('Brought to the front'));
  m.setCurrent(p);
  assert.ok(fs.readFileSync(cur, 'utf8').includes(timeLine(T1)));
});

test("a rewrite while another ticket's copy is in current.jira leaves it byte for byte, time line and all", () => {
  const dir = fresh(); let t = T1;
  const w1 = createMirror({ dir, browseUrl, now: () => t }), w2 = createMirror({ dir, browseUrl, now: () => t });
  w1.setCurrent(w1.write(ticket(), [], 0, chain()));
  t = T2;
  w2.setCurrent(w2.write(iss('DEMO-5'), [], 0, NONE));
  const before = fs.readFileSync(path.join(dir, 'current.jira'));
  w1.write(ticket(), [comment('1', sam, local(2026, 11, 17, 14, 19), 'new')], 1, chain());
  assert.ok(fs.readFileSync(path.join(dir, 'current.jira')).equals(before));
  assert.ok(before.toString().includes(timeLine(T2)));
});

test('dropCurrent deletes current.jira, never throws, and a write does not bring it back', () => {
  const dir = fresh(); const m = createMirror({ dir, browseUrl, now: () => T1 });
  const p = m.write(ticket(), [], 0, chain()); m.setCurrent(p);
  const cur = path.join(dir, 'current.jira');
  m.dropCurrent();
  assert.strictEqual(fs.existsSync(cur), false);
  assert.ok(fs.existsSync(p), 'the ticket file stays');
  m.dropCurrent();
  m.write(ticket(), [], 0, chain());
  assert.strictEqual(fs.existsSync(cur), false);
  m.setCurrent(p);
  assert.ok(fs.readFileSync(cur, 'utf8').includes(timeLine(T1)));
});

// ---- secrets hidden in the copies (note 721)
const j = (...p) => p.join('');
const K = j('AKIA', 'IOSFODNN7', 'EXAMPLE');
const PHH = (rule, h) => '[secret ' + 'hidden: ' + rule + (h ? ', handle ' + h : '') + ']';
function fakeHolder() {
  const calls = [];
  return { calls,
    hiding: () => ({ exceptions: { ignore: [], allowed: [] }, handleOf: () => 'k7q2xm', shim: '/s/aw-secret' }),
    hold: (key, item, held) => calls.push(['hold', key, item, held]),
    release(key) { calls.push(['release', key]); },
    releaseAll() { calls.push(['releaseAll']); } };
}
function fakeOpen(closedAnswer) {
  const calls = [];
  return { calls, opened: (f) => calls.push(['opened', f]), closed: (f) => { calls.push(['closed', f]); return closedAnswer; }, sweep: () => [], dispose: () => calls.push(['dispose']) };
}

test('a ticket copy hides a key in a comment and in the description, holds it, and has the notice', () => {
  const dir = fresh(); const holder = fakeHolder(); const open = fakeOpen(true);
  const m = createMirror({ dir, browseUrl, holder, open });
  const issue = ticket(); issue.description = doc('Use ' + K + ' here.'); issue.summary = 'Rotate ' + K;
  const f = m.write(issue, [comment('1', sam, local(2026, 11, 17, 14, 19), 'the key ' + K)], 1, chain());
  const text = fs.readFileSync(f, 'utf8');
  assert.ok(!text.includes(K));
  assert.ok(text.includes('Use ' + PHH('AWS access key', 'k7q2xm') + ' here.'));
  assert.ok(text.includes('# Values shown as ' + PHH('<rule>', '<h>')));
  assert.ok(text.split('\n').slice(0, 3).join('\n').includes('Jira Task DEMO-12: Rotate ' + PHH('AWS access key', 'k7q2xm')));
  assert.strictEqual(text.split('\n')[3], '# Values shown as [secret ' + 'hidden: <rule>, handle <h>] were kept out of this copy; the user sees them in the tab.');
  const hold = holder.calls.find((c) => c[0] === 'hold');
  assert.strictEqual(hold[1], 'jira:DEMO-12');
  assert.strictEqual(hold[2], 'DEMO-12: Rotate ' + PHH('AWS access key', 'k7q2xm'));
  assert.deepStrictEqual(hold[3].map((x) => [x.handle, x.value, x.rule]), [['k7q2xm', K, 'AWS access key']]);
  assert.deepStrictEqual(open.calls[0], ['opened', f]);
});

test('closing a ticket releases it and deletes the copy only when no other window shows it', () => {
  const dir = fresh(); const holder = fakeHolder(); let answer = true;
  const open = { opened() {}, closed: () => answer, sweep: () => [], dispose() {} };
  const m = createMirror({ dir, browseUrl, holder, open });
  const f = m.write(ticket(), [], 0, chain());
  answer = false; m.closed('DEMO-12');
  assert.ok(fs.existsSync(f), 'another window shows it: kept');
  assert.deepStrictEqual(holder.calls.filter((c) => c[0] === 'release'), [['release', 'jira:DEMO-12']]);
  answer = true; m.closed('DEMO-12');
  assert.strictEqual(fs.existsSync(f), false);
});

test('a mirror with no open list takes its window to be the only one', () => {
  const dir = fresh(); const m = createMirror({ dir, browseUrl });
  const f = m.write(ticket(), [], 0, chain());
  m.closed('DEMO-12');
  assert.strictEqual(fs.existsSync(f), false);
});

test('a copy written with no service has the short placeholder and the two-line notice', () => {
  const dir = fresh(); const m = createMirror({ dir, browseUrl });
  const issue = ticket(); issue.description = doc('Use ' + K);
  const text = fs.readFileSync(m.write(issue, [], 0, chain()), 'utf8');
  assert.ok(text.includes(PHH('AWS access key')) && !text.includes(K) && !text.includes('handle'));
});

test('clearAll releases every hold and disposes the open list', () => {
  const dir = fresh(); const holder = fakeHolder(); const open = fakeOpen(true);
  const m = createMirror({ dir, browseUrl, holder, open });
  m.write(ticket(), [], 0, chain()); m.clearAll();
  assert.ok(holder.calls.some((c) => c[0] === 'releaseAll'));
  assert.ok(open.calls.some((c) => c[0] === 'dispose'));
});
