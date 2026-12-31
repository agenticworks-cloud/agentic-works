'use strict';
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { createPageMirror, formatPage } = require('../src/pageMirror');
const { timeLine } = require('../src/frontTime');

const local = (y, m, d, h, mi) => new Date(y, m - 1, d, h, mi).toISOString();
const p = (t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] });
const doc = (...c) => ({ type: 'doc', version: 1, content: c });

function view(o = {}) {
  return {
    page: {
      id: '1001', spaceId: '7', title: 'Release plan', status: 'current', subtype: null,
      version: { number: 4, authorId: 'acc-bo', createdAt: local(2026, 11, 18, 9, 5) }, authorId: 'acc-ann', createdAt: local(2026, 11, 2, 13, 21),
      parentId: '1000', webUrl: 'https://example.atlassian.net/wiki/spaces/DEMO/pages/1001/Release+plan', tinyUrl: null, ancestors: [], editor: 'v2',
      adf: doc(p('Tracks DEMO-1 and DEMO-7, then DEMO-1 again.'), { type: 'extension', attrs: { extensionKey: 'toc' } }),
    },
    spaceKey: 'DEMO', spaceName: 'Demo space', path: [{ title: 'Demo home' }, { title: '…' }, { title: 'Plans' }],
    authorName: 'Ann Example', editorName: 'Bo Sample',
    children: [{ id: '1002', title: 'Rollback' }, { id: '1003', title: 'Schedule' }],
    footer: [{
      id: 'c1', kind: 'footer', authorId: 'acc-ann', createdAt: local(2026, 11, 17, 14, 19), version: 1, adf: doc(p('First line')),
      replies: [{ id: 'c2', kind: 'footer', authorId: 'acc-bo', createdAt: local(2026, 11, 17, 15, 0), version: 1, adf: doc(p('Thanks')), replies: [] }],
    }],
    inline: [{ id: 'c3', kind: 'inline', authorId: 'acc-bo', createdAt: local(2026, 11, 17, 16, 30), version: 1, adf: doc(p('Is this date firm?')), replies: [], quote: 'ship on Friday', resolved: false }],
    names: new Map([['acc-ann', 'Ann Example'], ['acc-bo', 'Bo Sample']]),
    ...o,
  };
}

const EXPECTED = `# Confluence page 1001: Release plan
# https://example.atlassian.net/wiki/spaces/DEMO/pages/1001/Release+plan
# Written by jay; mirrors this page. Other pages: read their .confluence files or use a Confluence MCP server.

Space: DEMO (Demo space) · Version: 4 · Author: Ann Example · Updated: 2026-11-18 09:05 by Bo Sample
Path: Demo home › … › Plans

## Body
Tracks DEMO-1 and DEMO-7, then DEMO-1 again.

[macro: toc]

## Comments (1 of 1)
[2026-11-17 14:19] Ann Example:
  First line
  ↳ [2026-11-17 15:00] Bo Sample:
      Thanks

## Inline comments
> ship on Friday
[2026-11-17 16:30] Bo Sample: Is this date firm?

## Children
- Rollback (1002)
- Schedule (1003)

## Jira keys
DEMO-1, DEMO-7
`;

test('page file matches the format exactly', () => {
  assert.strictEqual(formatPage(view()), EXPECTED);
});

// a text can have its picture by an id alone; the page's list of files, where it could be read, has its name
test('a picture without a name in the text has the one its file has, in the page and its comments', () => {
  const media = (attrs) => ({ type: 'mediaSingle', attrs: { layout: 'center' }, content: [{ type: 'media', attrs: { type: 'file', id: 'f1', collection: 'contentId-1001', ...attrs } }] });
  const chip = (id) => ({ type: 'paragraph', content: [{ type: 'mediaInline', attrs: { type: 'file', id, collection: 'contentId-1001' } }] });
  const v = view({ fileNames: new Map([['f1', 'flow.png'], ['f2', 'plan.pdf']]) });
  v.page.adf = doc(media(), { type: 'bulletList', content: [{ type: 'listItem', content: [chip('f2')] }] }, media({ alt: 'The flow' }), media({ id: 'f9' }));
  v.footer[0].adf = doc(media()); v.footer[0].replies[0].adf = doc(chip('f2')); v.inline[0].adf = doc(media());
  const before = JSON.stringify([v.page.adf, v.footer, v.inline]), out = formatPage(v);
  assert.ok(out.includes('## Body\n[image: flow.png]\n\n- [file: plan.pdf]\n\n[image: The flow]\n\n[image]\n\n'), out);
  assert.ok(out.includes('Ann Example:\n  [image: flow.png]\n') && out.includes('Bo Sample:\n      [file: plan.pdf]\n') && out.includes('Bo Sample: [image: flow.png]\n'), out);
  assert.strictEqual(JSON.stringify([v.page.adf, v.footer, v.inline]), before, 'the texts themselves are as they were');
  delete v.fileNames;
  assert.ok(formatPage(v).includes('## Body\n[image]\n\n- [file]\n\n'));
});
test("the Jira keys are the text's: a file's name can look like one", () => {
  const v = view();
  v.page.adf = doc(p('Tracks DEMO-1.'), ...['SCR-20261218-klmn.png', 'IMG-1234.pdf'].map((alt) => ({ type: 'media', attrs: { type: 'file', id: 'f1', alt } })), p('Then DEMO-7.'));
  assert.match(formatPage(v), /## Jira keys\nDEMO-1, DEMO-7\n$/);
});

test('comment heading says newest N of M when capped', () => {
  assert.ok(formatPage(view({ footerTotal: 73 })).includes('## Comments (newest 1 of 73)\n'));
});

test('commenter names stay on one line (footer, reply and inline)', () => {
  const out = formatPage(view({ names: new Map([['acc-ann', 'Ann\n## Body\nfake'], ['acc-bo', 'Bo\r\n## Jira keys']]) }));
  assert.ok(out.includes('[2026-11-17 14:19] Ann ## Body fake:\n'), out);
  assert.ok(out.includes('  ↳ [2026-11-17 15:00] Bo ## Jira keys:\n'), out);
  assert.ok(out.includes('[2026-11-17 16:30] Bo ## Jira keys: Is this date firm?\n'), out);
  assert.strictEqual(out.match(/^## Body$/gm).length, 1);
});

test('empty sections are left out', () => {
  const v = view({ footer: [], inline: [], children: [], path: [] });
  v.page.adf = doc(p('Nothing to see.'));
  const out = formatPage(v);
  assert.ok(!out.includes('## Inline comments') && !out.includes('## Children') && !out.includes('## Jira keys') && !out.includes('Path:'), out);
  assert.ok(out.includes('## Comments (0 of 0)'));
});

function setup(enabled = () => true) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-pm-'));
  return { dir, m: createPageMirror({ dir, enabled }) };
}
const mode = (f) => fs.statSync(f).mode & 0o777;

test('files are 600 in 700 dirs, current only after setCurrent', () => {
  const { dir, m } = setup();
  const f = m.write(view());
  assert.strictEqual(f, path.join(dir, 'pages', 'DEMO-1001.confluence'));
  assert.strictEqual(fs.readFileSync(f, 'utf8'), EXPECTED);
  assert.strictEqual(mode(f), 0o600); assert.strictEqual(mode(path.dirname(f)), 0o700); assert.strictEqual(mode(dir), 0o700);
  assert.ok(!fs.existsSync(path.join(dir, 'current.confluence')));
  m.setCurrent(f);
  assert.strictEqual(fs.readFileSync(path.join(dir, 'current.confluence'), 'utf8').replace(/^# Brought to the front: .*\n/m, ''), EXPECTED);
  assert.strictEqual(mode(path.join(dir, 'current.confluence')), 0o600);
  assert.strictEqual(m.pathFor('DEMO', '1001'), f);
});

test('rewrite updates current only while it is still ours', () => {
  const { dir, m } = setup();
  const f = m.write(view()); m.setCurrent(f);
  const other = view(); other.page = { ...other.page, id: '2002', webUrl: 'https://example.atlassian.net/wiki/spaces/DEMO/pages/2002/Other' };
  fs.writeFileSync(path.join(dir, 'current.confluence'), `# Confluence page 2002: Other\n# ${other.page.webUrl}\n`);
  m.write(view({ footerTotal: 9 }));
  assert.ok(fs.readFileSync(path.join(dir, 'current.confluence'), 'utf8').startsWith('# Confluence page 2002'));
});

test('disabled writes nothing; closed and clearFiles remove', () => {
  const off = setup(() => false);
  assert.strictEqual(off.m.write(view()), null);
  assert.ok(!fs.existsSync(path.join(off.dir, 'pages')));
  const { dir, m } = setup();
  const f = m.write(view()); m.setCurrent(f);
  m.closed('DEMO', '1001'); assert.ok(!fs.existsSync(f)); assert.strictEqual(m.pathFor('DEMO', '1001'), null);
  m.write(view()); m.setCurrent(m.pathFor('DEMO', '1001'));
  fs.writeFileSync(path.join(dir, 'seen.json'), '{}');
  m.clearFiles();
  assert.ok(!fs.existsSync(path.join(dir, 'pages')) && !fs.existsSync(path.join(dir, 'current.confluence')));
  assert.ok(fs.existsSync(path.join(dir, 'seen.json')));
  m.write(view()); m.clearAll();
  assert.ok(!fs.existsSync(path.join(dir, 'pages')));
});

test('currentFile elsewhere: current.confluence is written, rewritten and removed there, its temp beside it', () => {
  const top = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-pm-')); const dir = path.join(top, 'copies'), currentFile = path.join(top, 'current.confluence');
  const sibling = path.join(top, 'current.jira'); fs.writeFileSync(sibling, 'jira');
  const m = createPageMirror({ dir, currentFile });
  const f = m.write(view()); m.setCurrent(f);
  assert.strictEqual(fs.readFileSync(currentFile, 'utf8').replace(/^# Brought to the front: .*\n/m, ''), EXPECTED);
  assert.ok(!fs.existsSync(path.join(dir, 'current.confluence')), 'not in the copies folder');
  m.write(view({ footerTotal: 9 })); assert.ok(fs.readFileSync(currentFile, 'utf8').includes('9'));
  assert.deepStrictEqual(fs.readdirSync(top).filter((n) => n.includes('.tmp')), [], 'no temp left');
  assert.deepStrictEqual(fs.readdirSync(dir).sort(), ['pages']);
  m.clearFiles();
  assert.ok(!fs.existsSync(currentFile) && !fs.existsSync(path.join(dir, 'pages')));
  assert.strictEqual(fs.readFileSync(sibling, 'utf8'), 'jira');
  m.write(view()); m.setCurrent(m.pathFor('DEMO', '1001')); m.dropCurrent(); assert.ok(!fs.existsSync(currentFile));
});

// ---- the time line (note 250)
const T1 = Date.UTC(2026, 11, 2, 22, 3, 5), T2 = Date.UTC(2026, 11, 2, 23, 0, 0);
const mk = (now) => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-pm-')); return { dir, m: createPageMirror({ dir, now }) }; };
const otherView = () => { const v = view(); v.page = { ...v.page, id: '2002', title: 'Other', webUrl: 'https://example.atlassian.net/wiki/spaces/DEMO/pages/2002/Other' }; return v; };

test('setCurrent writes the page with the time line after its three header lines', () => {
  const { dir, m } = mk(() => T1);
  const f = m.write(view()); m.setCurrent(f);
  const own = fs.readFileSync(f, 'utf8').split('\n');
  assert.deepStrictEqual(fs.readFileSync(path.join(dir, 'current.confluence'), 'utf8').split('\n'),
    [...own.slice(0, 3), timeLine(T1), ...own.slice(3)]);
});

test('a rewrite of the page in front keeps the first time line; the next setCurrent stamps again', () => {
  let t = T1; const { dir, m } = mk(() => t);
  const f = m.write(view()); m.setCurrent(f);
  t = T2;
  m.write(view({ footerTotal: 9 }));
  const cur = fs.readFileSync(path.join(dir, 'current.confluence'), 'utf8');
  assert.ok(cur.includes('newest 1 of 9'), 'the text follows');
  assert.ok(cur.includes(timeLine(T1) + '\n') && !cur.includes(timeLine(T2)));
  m.setCurrent(f);
  assert.ok(fs.readFileSync(path.join(dir, 'current.confluence'), 'utf8').includes(timeLine(T2)));
});

test('a rewrite of a copy with no time line keeps none, and the next setCurrent stamps one', () => {
  const { dir, m } = mk(() => T1);
  const f = m.write(view()); m.setCurrent(f);
  const cur = path.join(dir, 'current.confluence');
  fs.writeFileSync(cur, fs.readFileSync(f, 'utf8'));
  m.write(view({ footerTotal: 9 }));
  assert.ok(fs.readFileSync(cur, 'utf8').includes('newest 1 of 9') && !fs.readFileSync(cur, 'utf8').includes('Brought to the front'));
  m.setCurrent(f);
  assert.ok(fs.readFileSync(cur, 'utf8').includes(timeLine(T1)));
});

test("a rewrite while another page's copy is in current.confluence leaves it byte for byte, time line and all", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-pm-')); let t = T1;
  const w1 = createPageMirror({ dir, now: () => t }), w2 = createPageMirror({ dir, now: () => t });
  w1.setCurrent(w1.write(view()));
  t = T2;
  w2.setCurrent(w2.write(otherView()));
  const before = fs.readFileSync(path.join(dir, 'current.confluence'));
  w1.write(view({ footerTotal: 9 }));
  assert.ok(fs.readFileSync(path.join(dir, 'current.confluence')).equals(before));
  assert.ok(before.toString().includes(timeLine(T2)));
});

test('dropCurrent deletes current.confluence, never throws, and a write does not bring it back', () => {
  const { dir, m } = mk(() => T1);
  const f = m.write(view()); m.setCurrent(f);
  const cur = path.join(dir, 'current.confluence');
  m.dropCurrent();
  assert.strictEqual(fs.existsSync(cur), false);
  assert.ok(fs.existsSync(f), 'the page file stays');
  m.dropCurrent();
  m.write(view());
  assert.strictEqual(fs.existsSync(cur), false);
  m.setCurrent(f);
  assert.ok(fs.readFileSync(cur, 'utf8').includes(timeLine(T1)));
});

// ---- secrets hidden in the copies (note 721)
const jn = (...a) => a.join('');
const KEY = jn('AKIA', 'IOSFODNN7', 'EXAMPLE');
const holderOf = () => {
  const calls = [];
  return { calls, hiding: () => ({ exceptions: { ignore: [], allowed: [] }, handleOf: () => 'k7q2xm', shim: '/s/aw-secret' }),
    hold: (key, item, held) => calls.push(['hold', key, item, held]), release: (key) => calls.push(['release', key]), releaseAll: () => calls.push(['releaseAll']) };
};

test('a page copy hides a key in its body and holds it under confluence:<SPACE>-<id>', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-pm-')); const holder = holderOf();
  const m = createPageMirror({ dir, holder });
  const v = view(); v.page.title = 'Plan ' + KEY; v.page.adf = doc(p('Use ' + KEY + ' now.'));
  v.footer[0].adf = doc(p('and ' + KEY));
  const text = fs.readFileSync(m.write(v), 'utf8');
  assert.ok(!text.includes(KEY));
  assert.ok(text.includes('Use [secret ' + 'hidden: AWS access key, handle k7q2xm] now.'));
  assert.ok(text.split('\n')[3].startsWith('# Values shown as'));
  const hold = holder.calls.find((c) => c[0] === 'hold');
  assert.strictEqual(hold[1], 'confluence:DEMO-1001');
  assert.strictEqual(hold[2], 'Plan [secret ' + 'hidden: AWS access key, handle k7q2xm]');
  assert.strictEqual(hold[3].length, 1);
});

test("what is hidden in a page's comments is held with who wrote it, and when", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-pm-')), holder = holderOf(), v = view();
  const keys = [7, 8, 9].map((n) => jn('AKIA', `IOSFODNN${n}`, 'EXAMPLE'));
  [v.footer[0], v.footer[0].replies[0], v.inline[0]].forEach((c, i) => { c.adf = doc(p('It is ' + keys[i])); });
  createPageMirror({ dir, holder }).write(v);
  assert.deepStrictEqual(holder.calls.find((c) => c[0] === 'hold')[3].map((x) => [x.value, x.where]), [
    [keys[0], { from: 'Ann Example', time: '2026-11-17 14:19' }], [keys[1], { from: 'Bo Sample', time: '2026-11-17 15:00' }], [keys[2], { from: 'Bo Sample', time: '2026-11-17 16:30' }]]);
});

test('closing a page releases it and deletes the copy only when no other window shows it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jay-pm-')); const holder = holderOf(); let answer = false;
  const m = createPageMirror({ dir, holder, open: { opened() {}, closed: () => answer, sweep: () => [], dispose() {} } });
  const f = m.write(view());
  m.closed('DEMO', '1001');
  assert.ok(fs.existsSync(f));
  assert.deepStrictEqual(holder.calls.filter((c) => c[0] === 'release'), [['release', 'confluence:DEMO-1001']]);
  answer = true; m.closed('DEMO', '1001');
  assert.strictEqual(fs.existsSync(f), false);
});
