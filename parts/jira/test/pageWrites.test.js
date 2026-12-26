'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { createPageWriter } = require('../src/pageWrites');
const { mapError } = require('../src/writes');
const { JiraError, ConfluenceUnavailable, Offline, Timeout } = require('../src/http');

const doc = (t) => ({ type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text: t }] }] });
const NOW = Date.parse('2026-01-01T12:00:00.000Z');
const ago = (ms) => new Date(NOW - ms).toISOString();
function fake(script) {
  const calls = [];
  const confluence = new Proxy({}, { get: (_, name) => async (...args) => {
    calls.push({ name, args });
    const q = script[name] || []; const r = q.length > 1 ? q.shift() : q[0];
    const v = typeof r === 'function' ? r(...args) : r;
    if (v instanceof Error) throw v;
    return v;
  } });
  const count = (n) => calls.filter((c) => c.name === n).length;
  return { confluence, calls, count };
}
const w = (f) => createPageWriter({ confluence: f.confluence, meId: 'acc-me', now: () => NOW });
const comment = (id, t, extra) => ({ id, kind: 'footer', authorId: 'acc-me', createdAt: ago(1000), version: 1, adf: doc(t), replies: [], ...extra });

test('savePage sends base+1 once and returns the new version', async () => {
  const f = fake({ updatePage: [{ id: '1001', version: { number: 13 } }] });
  const r = await w(f).savePage('1001', { title: 'T', adf: doc('x'), baseVersion: 12 });
  assert.deepStrictEqual(r, { ok: true, value: { version: 13 } });
  assert.strictEqual(f.count('updatePage'), 1);
  assert.deepStrictEqual(f.calls[0].args, ['1001', { title: 'T', adf: doc('x'), version: 13 }]);
  assert.strictEqual(f.calls.length, 1);
});
test('409 is a conflict and is never resent', async () => {
  const f = fake({ updatePage: [new JiraError(409, [])] });
  const r = await w(f).savePage('1001', { title: 'T', adf: doc('x'), baseVersion: 12 });
  assert.deepStrictEqual(r, { ok: false, kind: 'conflict', message: 'Changed in Confluence since you opened it' });
  assert.strictEqual(f.count('updatePage'), 1); assert.strictEqual(f.calls.length, 1);
});
test('title-only save when the body changed elsewhere is refused by the version check', async () => {
  const f = fake({ updatePage: [new JiraError(409, ['Version must be 14'])] });
  const wr = w(f);
  assert.strictEqual((await wr.savePage('1001', { title: 'New', adf: doc('same'), baseVersion: 12 })).kind, 'conflict');
  assert.strictEqual(f.count('updatePage'), 1);
});
test('timeout: reads version 13 by number, not latest', async () => {
  const f = fake({ updatePage: [new Timeout()], pageVersion: [{ number: 13, authorId: 'acc-me' }], pageAt: [{ title: 'T', adf: doc('x') }] });
  const r = await w(f).savePage('1001', { title: 'T', adf: doc('x'), baseVersion: 12 });
  assert.deepStrictEqual(r, { ok: true, value: { version: 13 } });
  assert.deepStrictEqual(f.calls.find((c) => c.name === 'pageVersion').args, ['1001', 13]);
  assert.deepStrictEqual(f.calls.find((c) => c.name === 'pageAt').args, ['1001', 13]);
  assert.strictEqual(f.count('updatePage'), 1);
});
test('timeout and version 13 is someone else’s → failed, no resend', async () => {
  const f = fake({ updatePage: [new Timeout()], pageVersion: [{ number: 13, authorId: 'acc-other' }] });
  const r = await w(f).savePage('1001', { title: 'T', adf: doc('x'), baseVersion: 12 });
  assert.deepStrictEqual([r.ok, r.kind], [false, 'failed']);
  assert.strictEqual(f.count('updatePage'), 1);
});
test('timeout, version 13 is mine but different content → failed; missing version → failed', async () => {
  const f = fake({ updatePage: [new Timeout()], pageVersion: [{ number: 13, authorId: 'acc-me' }], pageAt: [{ title: 'T', adf: doc('other') }] });
  assert.strictEqual((await w(f).savePage('1001', { title: 'T', adf: doc('x'), baseVersion: 12 })).ok, false);
  const g = fake({ updatePage: [new Timeout()], pageVersion: [null] });
  assert.strictEqual((await w(g).savePage('1001', { title: 'T', adf: doc('x'), baseVersion: 12 })).ok, false);
  assert.strictEqual(g.count('updatePage'), 1);
});
test('unexpected error after sending is read back too', async () => {
  const f = fake({ updatePage: [new Error('bad json')], pageVersion: [{ number: 13, authorId: 'acc-me' }], pageAt: [{ title: 'T', adf: doc('x') }] });
  assert.strictEqual((await w(f).savePage('1001', { title: 'T', adf: doc('x'), baseVersion: 12 })).ok, true);
});
test('a second save while one is pending is busy', async () => {
  let release; const gate = new Promise((r) => { release = r; });
  const f = fake({ updatePage: [() => gate] });
  const wr = w(f);
  const p1 = wr.savePage('1001', { title: 'T', adf: doc('x'), baseVersion: 12 });
  assert.strictEqual(wr.pending('1001'), true);
  const r2 = await wr.addComment('1001', doc('hi'));
  assert.deepStrictEqual([r2.ok, r2.kind], [false, 'busy']);
  assert.match(r2.message, /page/);
  assert.strictEqual(f.count('updatePage'), 1); assert.strictEqual(f.count('addFooterComment'), 0);
  release({ version: { number: 13 } }); assert.strictEqual((await p1).ok, true);
  assert.strictEqual(wr.pending('1001'), false);
});
test('400 is rejected with Confluence’s message and nothing else is sent', async () => {
  const f = fake({ updatePage: [new JiraError(400, ['Title already exists'])] });
  const r = await w(f).savePage('1001', { title: 'T', adf: doc('x'), baseVersion: 12 });
  assert.deepStrictEqual([r.ok, r.kind, r.message], [false, 'rejected', 'Title already exists']);
  assert.strictEqual(f.calls.length, 1);
});
test('messages say Confluence; 401 says Confluence; ConfluenceUnavailable is mapped', async () => {
  const f = fake({ updatePage: [new JiraError(401, [])] });
  assert.match((await w(f).savePage('1', { title: 'T', adf: doc('x'), baseVersion: 1 })).message, /^Confluence refused/);
  const g = fake({ updatePage: [new ConfluenceUnavailable(403)] });
  const r = await w(g).savePage('1', { title: 'T', adf: doc('x'), baseVersion: 1 });
  assert.deepStrictEqual([r.kind, r.message], ['failed', "Confluence isn't available with this sign-in"]);
  assert.strictEqual(g.count('pageVersion'), 0);
  assert.strictEqual(mapError(new JiraError(401, [])).message, 'Jira refused the sign-in (401); not saved');
  assert.strictEqual(mapError(new JiraError(503, []), 'write', 'Confluence').message, 'Confluence had a problem (503)');
});
test('offline write is failed and nothing is read back', async () => {
  const f = fake({ updatePage: [new Offline()] });
  assert.strictEqual((await w(f).savePage('1', { title: 'T', adf: doc('x'), baseVersion: 1 })).message, 'Offline');
  assert.strictEqual(f.calls.length, 1);
});

test('addComment ok', async () => {
  const f = fake({ footerComments: [[]], addFooterComment: [comment('c1', 'hi')] });
  const r = await w(f).addComment('1001', doc('hi'));
  assert.strictEqual(r.ok, true); assert.strictEqual(r.value.id, 'c1');
});
test('addComment timeout: finds my new comment, ignores old and others', async () => {
  const old = comment('c0', 'hi'); const other = comment('c2', 'hi', { authorId: 'acc-x' });
  const f = fake({ footerComments: [[old], [old, other, comment('c3', 'hi')]], addFooterComment: [new Timeout()] });
  const r = await w(f).addComment('1001', doc('hi'));
  assert.strictEqual(r.ok, true); assert.strictEqual(r.value.id, 'c3'); assert.strictEqual(f.count('addFooterComment'), 1);
});
test('addComment timeout without a match is failed, no resend', async () => {
  const f = fake({ footerComments: [[], [comment('c3', 'hi', { createdAt: ago(10 * 60 * 1000) })]], addFooterComment: [new Timeout()] });
  assert.strictEqual((await w(f).addComment('1001', doc('hi'))).ok, false);
  assert.strictEqual(f.count('addFooterComment'), 1);
});
test('reply timeout looks in the parent’s replies', async () => {
  const parent = (replies) => comment('p1', 'q', { replies });
  const f = fake({ inlineComments: [[parent([])], [parent([comment('r1', 'yes', { kind: 'inline' })])]], reply: [new Timeout()] });
  const r = await w(f).reply('1001', 'p1', 'inline', doc('yes'));
  assert.strictEqual(r.ok, true); assert.strictEqual(r.value.id, 'r1');
  assert.deepStrictEqual(f.calls.find((c) => c.name === 'reply').args, ['p1', 'inline', doc('yes')]);
  assert.strictEqual(f.count('reply'), 1); assert.strictEqual(f.count('footerComments'), 0);
});
// ---- sent again, by Retry or by its button: the first try may have gone out, its answer lost (as writes.test.js)
const SINCE = NOW - 60000;   // the newest comment there was at the first try
const there = (id, after, o) => comment(id, 'hi', { createdAt: new Date(SINCE + after).toISOString(), ...o });
const OTHERS = [there('o1', 0), there('o2', 1000, { authorId: 'acc-x' }), there('o3', 1000, { authorId: null }), there('o4', 1000, { adf: doc('ho') })];
const elsewhere = comment('p0', 'q', { replies: [there('o5', 1000)] });   // his, with its words, in another thread
for (const [name, op, send, those] of [
  ['a comment', 'addFooterComment', (wr, since) => wr.addComment('1001', doc('hi'), since), (list) => ({ footerComments: [[elsewhere, ...list]] })],
  ['a reply', 'reply', (wr, since) => wr.reply('1001', 'p1', 'inline', doc('hi'), since), (list) => ({ inlineComments: [[elsewhere, comment('p1', 'q', { replies: list })]] })],
]) {
  const again = async (script, since = SINCE) => { const f = fake({ [op]: [comment('new', 'hi')], ...script }); return [await send(w(f), since), f.count(op)]; };
  const his = there('c9', 1000), sent = [{ ok: true, value: comment('new', 'hi') }, 1];
  test(`${name} sent again is looked for first: his, with its words, in its place, since the first try, and nothing is sent`, async () => {
    assert.deepStrictEqual(await again(those([...OTHERS, his])), [{ ok: true, value: his }, 0]);
    assert.deepStrictEqual(await again(those([his]), 0), [{ ok: true, value: his }, 0], 'there was none at the first try');
  });
  test(`${name} sent again goes out when the first try is not there, and is read back as any`, async () => {
    for (const c of OTHERS) {
      assert.deepStrictEqual(await again(those([c])), sent, c.id);
      assert.deepStrictEqual(await again({ ...those([c]), [op]: [new Timeout()] }), [{ ok: false, kind: 'failed', message: 'Timed out; not confirmed' }, 1], c.id);
    }
  });
  test(`${name} sent again isn't, while the first try can't be looked for; nor is it said not to be sent`, async () => {
    for (const [e, message] of [[new Offline(), 'Offline'], [new JiraError(503, []), 'Confluence had a problem (503)']]) {
      for (const since of [SINCE, 0]) assert.deepStrictEqual(await again({ footerComments: [e], inlineComments: [e] }, since), [{ ok: false, kind: 'failed', message }, 0]);
    }
  });
  test(`${name} at its first try is not looked for: the same words again are another`, async () => {
    const f = fake({ [op]: [comment('new', 'hi')], ...those([his]) });
    assert.deepStrictEqual([await send(w(f)), f.count(op)], sent);
  });
}
test('a reply sent again to a comment that is gone goes out, for Confluence to answer', async () => {
  const f = fake({ footerComments: [[]], reply: [new JiraError(404, ['Not found'])] });
  assert.deepStrictEqual(await w(f).reply('1001', 'p1', 'footer', doc('hi'), SINCE), { ok: false, kind: 'rejected', message: 'Not found' });
});
test('editComment refuses another author’s comment; nothing sent', async () => {
  const f = fake({ comment: [comment('c1', 'a', { authorId: 'acc-other' })] });
  const r = await w(f).editComment('1001', 'c1', 'footer', doc('b'), 1, doc('a'));
  assert.deepStrictEqual([r.ok, r.kind], [false, 'rejected']);
  assert.strictEqual(f.count('editComment'), 0);
});
test('editComment conflict when the body changed; sends base+1 otherwise', async () => {
  const f = fake({ comment: [comment('c1', 'changed')] });
  assert.strictEqual((await w(f).editComment('1001', 'c1', 'footer', doc('b'), 1, doc('a'))).kind, 'conflict');
  assert.strictEqual(f.count('editComment'), 0);
  const g = fake({ comment: [comment('c1', 'a')], editComment: [comment('c1', 'b', { version: 2 })] });
  const r = await w(g).editComment('1001', 'c1', 'footer', doc('b'), 1, doc('a'));
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(g.calls.find((c) => c.name === 'editComment').args, ['c1', 'footer', doc('b'), 2]);
});
test('editComment timeout re-reads and accepts a matching body; 409 is conflict', async () => {
  const f = fake({ comment: [comment('c1', 'a'), comment('c1', 'b', { version: 2 })], editComment: [new Timeout()] });
  assert.strictEqual((await w(f).editComment('1001', 'c1', 'footer', doc('b'), 1, doc('a'))).ok, true);
  assert.strictEqual(f.count('editComment'), 1);
  const g = fake({ comment: [comment('c1', 'a')], editComment: [new JiraError(409, [])] });
  assert.strictEqual((await w(g).editComment('1001', 'c1', 'footer', doc('b'), 1, doc('a'))).kind, 'conflict');
});
