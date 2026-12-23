'use strict';
// The parts' own hiding of secrets in their copies (note 721): parts/*/src/secretHide.js, the same bytes in the Teams,
// Email, Jira, Repos and Pull requests parts, with secretCheck.js beside it.
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const { hideText, hideCopy, hideTexts, notice, withNotice, holderFor } = require('../parts/teams/src/secretHide');
const { findSecrets, sha256Hex } = require('../parts/agents/src/secretCheck');

const j = (...p) => p.join('');
const K = j('AKIA', 'IOSFODNN7', 'EXAMPLE');
const S = j('q7Zk3VbN8x', 'Lm2RtYw9Hd', 'P4sGf6Jc5A', 'uE1oXn0Ba7');   // 40 characters the random rule finds
const h = () => 'k7q2xm';
const PH = (name) => '[secret ' + 'hidden: ' + name + ']';
const PHH = (name, handle) => '[secret ' + 'hidden: ' + name + ', handle ' + handle + ']';
const RANDOM = 'Random-looking string';

test('a named match is hidden with its handle, and held', () => {
  const r = hideCopy((hide) => hide('key ' + K, { from: 'Ann', time: 't' }), { handleOf: h, shim: '/s/aw-secret' });
  assert.ok(r.text.includes('key ' + PHH('AWS access key', 'k7q2xm')) && !r.text.includes(K));
  assert.deepStrictEqual(r.held, [{ handle: 'k7q2xm', value: K, rule: 'AWS access key', where: { from: 'Ann', time: 't' } }]);
});

test('the sample random string is one the random rule finds', () => {
  assert.deepStrictEqual(findSecrets('build ' + S).map((f) => f.name), [RANDOM]);
});

test('a random-looking string is hidden beside a named match, or after a secret word on its line', () => {
  for (const unit of ['id ' + K + '\nand ' + S, 'id ' + K + '\nsecret ' + S, 'secret key: ' + S, 'AWS_SECRET_ACCESS_KEY ' + S, 'My Password ' + S]) {
    const r = hideCopy((hide) => hide(unit), { handleOf: h });
    assert.ok(!r.text.includes(S), unit);
    assert.ok(r.held.some((x) => x.value === S && x.rule === RANDOM), unit);
  }
});

test('a secret word on an earlier line does not count', () => {
  const unit = 'the secret is below\n' + S;
  assert.strictEqual(hideText(unit, {}), unit);
});

test('a random-looking string alone is kept', () => {
  for (const unit of ['build ' + S, 'see https://x.test/a?t=' + S]) {
    const r = hideCopy((hide) => hide(unit), { handleOf: h });
    assert.strictEqual(r.text, unit);
    assert.deepStrictEqual(r.held, []);
  }
});

test("the user's exceptions are not hidden", () => {
  const unit = 'key ' + K;
  assert.strictEqual(hideText(unit, { exceptions: { ignore: [K], allowed: [] } }), unit);
  assert.strictEqual(hideText(unit, { exceptions: { ignore: [], allowed: [sha256Hex(K)] } }), unit);
  const r = hideCopy((hide) => hide(unit), { exceptions: { ignore: [], allowed: [sha256Hex(K)] } });
  assert.deepStrictEqual(r.held, []);
});

test('with no handleOf, the short placeholder', () => {
  assert.strictEqual(hideText('key ' + K, {}), 'key ' + PH('AWS access key'));
  const r = hideCopy((hide) => hide('key ' + K), {});
  assert.strictEqual(r.held[0].handle, null);
});

test('hiding twice changes nothing', () => {
  for (const o of [{}, { handleOf: h }]) {
    const x = 'id ' + K + '\nsecret ' + S + '\npassword: hunter2hunter2';
    const once = hideText(x, o);
    assert.notStrictEqual(once, x);
    assert.strictEqual(hideText(once, o), once);
  }
});

test('a value hidden once is hidden wherever else it appears in the copy', () => {
  const r = hideCopy((hide) => [hide('id ' + K + '\nsecret ' + S, { from: 'Ann' }), hide('> ' + S, { from: 'Bob' }), 'raw ' + K].join('\n'), { handleOf: (v) => (v === K ? 'aaaaaa' : 'bbbbbb') });
  assert.ok(!r.text.includes(S) && !r.text.includes(K));
  assert.ok(r.text.includes('> ' + PHH(RANDOM, 'bbbbbb')));
  assert.ok(r.text.includes('raw ' + PHH('AWS access key', 'aaaaaa')));
  assert.strictEqual(r.held.length, 2);
  assert.deepStrictEqual(r.held.find((x) => x.value === S).where, { from: 'Ann' });
});

test("the last pass leaves the copy's placeholders as they are, a value that is one of their words too", () => {
  for (const o of [{ handleOf: h }, {}]) {
    const r = hideCopy((hide) => hide('password: assignment') + '\nthe assignment is done', o);
    const ph = o.handleOf ? PHH('Secret assignment', 'k7q2xm') : PH('Secret assignment');
    assert.deepStrictEqual(r.text.split('\n').slice(-2), ['password: ' + ph, 'the ' + ph + ' is done']);
    assert.deepStrictEqual(r.held.map((x) => x.value), ['assignment']);
  }
});

// a unit of HTML (a PR's body, cleaned) is read as the page shows it: tags off, entities decoded. What the rules find
// there is hidden in the HTML, and held as it reads
const PW = j('hunter', '2abc'), AMP = j('pa&', 'ss99');
const html = (unit, o = { handleOf: h }) => hideCopy((hide) => hide.html(unit, { from: 'Ann' }), o);
const body = (r) => r.text.split('\n').pop();

test('a value in HTML is hidden though a tag stands between its name and it', () => {
  const r = html('<p>password: <code>' + PW + '</code></p>');
  assert.strictEqual(body(r), '<p>password: <code>' + PHH('Secret assignment', 'k7q2xm') + '</code></p>');
  assert.deepStrictEqual(r.held, [{ handle: 'k7q2xm', value: PW, rule: 'Secret assignment', where: { from: 'Ann' } }]);
});

test('a value in HTML is held as it reads, its entities decoded', () => {
  for (const [unit, value] of [['<p>password: &quot;' + PW + '&quot;</p>', PW], ['<p>password: &#39;' + PW + '&#39;</p>', PW],
    ['<p>db: https://app:' + AMP.replace('&', '&amp;') + '@db.example.com/x</p>', AMP]]) {
    const r = html(unit);
    assert.deepStrictEqual(r.held.map((x) => x.value), [value], unit);
    assert.ok(!body(r).includes(value) && !body(r).includes(value.replace('&', '&amp;')), unit);
    assert.ok(body(r).includes(PHH(r.held[0].rule, 'k7q2xm')), unit);
  }
  assert.strictEqual(body(html('<p>password: &quot;' + PW + '&quot;</p>')), '<p>password: &quot;' + PHH('Secret assignment', 'k7q2xm') + '&quot;</p>');
});

test('a value in HTML split by a tag is hidden, the tags kept', () => {
  const r = html('<p>password: <b>hun</b>ter2abc</p>');
  assert.strictEqual(body(r), '<p>password: <b>' + PHH('Secret assignment', 'k7q2xm') + '</b></p>');
  assert.deepStrictEqual(r.held.map((x) => x.value), [PW]);
});

test("a value in an attribute is hidden there: a link's address", () => {
  const r = html('<p>see <a href="https://app:' + PW + '@db.example.com/">the database</a></p>');
  assert.strictEqual(body(r), '<p>see <a href="https://app:' + PHH('Password in a URL', 'k7q2xm') + '@db.example.com/">the database</a></p>');
  assert.deepStrictEqual(r.held.map((x) => x.value), [PW]);
});

test('in HTML a line ends where the page ends one, and a table row is one line', () => {
  assert.strictEqual(html('<p>password:</p><p>' + PW + '</p>').held.length, 0, 'two paragraphs: no assignment across them');
  assert.strictEqual(html('<p>token</p><p>' + S + '</p>').held.length, 0, 'a random-looking string alone on its line');
  assert.deepStrictEqual(html('<table><tr><td>token</td><td>' + S + '</td></tr></table>').held.map((x) => x.value), [S], 'after a secret word in its row');
});

test('a held value is hidden elsewhere in the copy as HTML writes it, and as it is', () => {
  const r = hideCopy((hide) => [hide('db: https://app:' + AMP + '@db.example.com/x'), hide.html('<p><code>' + AMP.replace('&', '&amp;') + '</code></p>'),
    hide.html('<p>password: &quot;' + PW + '&quot;</p>'), 'raw ' + PW].join('\n'), { handleOf: (v) => (v === PW ? 'aaaaaa' : 'bbbbbb') });
  assert.deepStrictEqual(r.text.split('\n').slice(-4), ['db: https://app:' + PHH('Password in a URL', 'bbbbbb') + '@db.example.com/x',
    '<p><code>' + PHH('Password in a URL', 'bbbbbb') + '</code></p>', '<p>password: &quot;' + PHH('Secret assignment', 'aaaaaa') + '&quot;</p>', 'raw ' + PHH('Secret assignment', 'aaaaaa')]);
});

test('a held value inside a longer word stays', () => {
  const r = hideCopy((hide) => hide('id ' + K + '\nsecret ' + S) + '\n' + 'x' + S + 'y\n' + S + '1\n(' + S + ')', { handleOf: h });
  assert.ok(r.text.includes('x' + S + 'y') && r.text.includes(S + '1'));
  assert.ok(r.text.includes('(' + PHH(RANDOM, 'k7q2xm') + ')'));
});

test('the notice: four lines with a shim, two without, > in markdown', () => {
  const plain = notice({ shim: "/a/it's/aw-secret" });
  assert.strictEqual(plain.length, 4);
  assert.strictEqual(plain[0], '# Values shown as [secret hidden: <rule>, handle <h>] were kept out of this copy; the user sees them in the tab.');
  assert.strictEqual(plain[1], `# To use one, fetch it in the command itself: v="$('/a/it'\\''s/aw-secret' <h>)" || exit 1, then put "$v" where the`);
  assert.strictEqual(plain[2], '# value goes. A script can be given "$v" but cannot fetch a value itself. The user is asked first.');
  assert.strictEqual(plain[3], '# Do not read the message again through another tool to see a value.');
  const none = notice({});
  assert.deepStrictEqual(none, ['# Values shown as [secret hidden: <rule>] were kept out of this copy; the user sees them in the tab.', plain[3]]);
  assert.deepStrictEqual(notice({ shim: null, markdown: true }), none.map((l) => '> ' + l.slice(2)));
});

test('withNotice goes after the last leading # line, or after a Markdown title', () => {
  const n = notice({ shim: '/s' });
  assert.strictEqual(withNotice('# A\n# B\n\nbody\n', { shim: '/s' }), ['# A', '# B', ...n, '', 'body', ''].join('\n'));
  assert.strictEqual(withNotice('body\n', { shim: '/s' }), [...n, 'body', ''].join('\n'));
  const q = notice({ shim: '/s', markdown: true });
  assert.strictEqual(withNotice('# Title\n\nbody\n', { shim: '/s', markdown: true }), ['# Title', '', ...q, '', 'body', ''].join('\n'));
  assert.strictEqual(withNotice('# Title\nbody\n', { shim: '/s', markdown: true }), ['# Title', '', ...q, '', 'body', ''].join('\n'));
});

test('hideCopy adds the notice only when something was hidden', () => {
  const quiet = hideCopy((hide) => '# Chat\n\n' + hide('hello'), { handleOf: h, shim: '/s' });
  assert.strictEqual(quiet.text, '# Chat\n\nhello');
  const loud = hideCopy((hide) => '# Chat\n\n' + hide('key ' + K), { handleOf: h, shim: '/s' });
  assert.ok(loud.text.startsWith('# Chat\n' + notice({ shim: '/s' }).join('\n') + '\n\nkey '));
  const md = hideCopy((hide) => '# Page\n\n' + hide('key ' + K), { handleOf: h, shim: null, markdown: true });
  assert.ok(md.text.startsWith('# Page\n\n> Values shown as'));
});

test("a copy's notice and placeholders trip no rule", () => {
  const text = [...notice({ shim: '/home/u/.local/share/perch/bin/aw-secret' }), ...notice({ markdown: true }), PHH('AWS access key', 'k7q2xm'), PH(RANDOM)].join('\n');
  assert.deepStrictEqual(findSecrets(text), []);
});

test('holderFor with no service: short form, nothing sent; the service arriving gets every key again', () => {
  const holder = holderFor(undefined);
  assert.deepStrictEqual(holder.hiding(), { exceptions: { ignore: [], allowed: [] }, handleOf: null, shim: null });
  const held = [{ handle: null, value: K, rule: 'AWS access key', where: { from: 'Ann', time: 't' } }];
  holder.hold('a', 'Chat one', held);
  holder.hold('b', 'Chat two', held);
  holder.release('b');

  const calls = [];
  let listener = null;
  const service = {
    shim: '/s/aw-secret', handleOf: h, exceptions: () => ({ ignore: ['x'], allowed: ['y'] }),
    hold: (key, items) => calls.push(['hold', key, items]), release: (key) => calls.push(['release', key]),
  };
  const use = { value: undefined, onDidChange: (fn) => { listener = fn; return { dispose() { listener = null; } }; }, dispose() { throw new Error('the part owns use'); } };
  const holder2 = holderFor(use);
  holder2.hold('a', 'Chat one', held);
  assert.deepStrictEqual(calls, []);
  use.value = service;
  listener(service);
  assert.deepStrictEqual(holder2.hiding(), { exceptions: { ignore: ['x'], allowed: ['y'] }, handleOf: h, shim: '/s/aw-secret' });
  assert.deepStrictEqual(calls, [['hold', 'a', [{ handle: null, value: K, rule: 'AWS access key', where: { item: 'Chat one', from: 'Ann', time: 't' } }]]]);
  holder2.hold('c', 'Chat three', held);
  assert.strictEqual(calls.length, 2);
  holder2.release('c');
  assert.deepStrictEqual(calls[2], ['release', 'c']);
  holder2.releaseAll();
  assert.deepStrictEqual(calls.slice(3), [['release', 'a']]);
  listener(undefined);
  assert.deepStrictEqual(holder2.hiding(), { exceptions: { ignore: [], allowed: [] }, handleOf: null, shim: null });
  holder2.dispose();
  assert.strictEqual(listener, null);
});

test('holderFor reads the exceptions each time, and a service already there is used', () => {
  let ex = { ignore: [], allowed: [] };
  const service = { shim: null, handleOf: null, exceptions: () => ex, hold() {}, release() {} };
  const holder = holderFor({ value: service, onDidChange: () => ({ dispose() {} }), dispose() {} });
  assert.deepStrictEqual(holder.hiding().exceptions, { ignore: [], allowed: [] });
  ex = { ignore: ['q'], allowed: [] };
  assert.deepStrictEqual(holder.hiding().exceptions, { ignore: ['q'], allowed: [] });
  assert.strictEqual(holder.hiding().shim, null);
  assert.strictEqual(holder.hiding().handleOf, null);
});

test('a service with no shim (no global storage): the short placeholder and the notice of two lines', () => {
  const service = { shim: null, handleOf: null, exceptions: () => ({ ignore: [], allowed: [] }), hold() {}, release() {} };
  const holder = holderFor({ value: service, onDidChange: () => ({ dispose() {} }), dispose() {} });
  const r = hideCopy((hide) => '# Chat\n\n' + hide('key ' + K), holder.hiding());
  assert.strictEqual(r.text, ['# Chat', ...notice({}), '', 'key ' + PH('AWS access key')].join('\n'));
  assert.deepStrictEqual(r.held.map((x) => x.handle), [null]);
  const md = hideCopy((hide) => '# Page\n\n' + hide('key ' + K), { ...holder.hiding(), markdown: true });
  assert.strictEqual(md.text, ['# Page', '', ...notice({ markdown: true }), '', 'key ' + PH('AWS access key')].join('\n'));
});

// A value over 4,096 characters is hidden with the short placeholder: no holder keeps one, neither the window nor a
// part, so it gets no handle (note 721, How much a window holds). The runs are made up here: SHA-256 chained from a
// seed, in base64url, which the random rule finds whole
const run = (n, seed) => {
  let s = '', x = seed;
  while (s.length < n) { x = crypto.createHash('sha256').update(x).digest('base64url'); s += x; }
  return s.slice(0, n);
};
const AT = run(4096, 'at'), OVER = run(4097, 'over');

test('the long sample runs are ones the random rule finds whole', () => {
  for (const v of [AT, OVER]) assert.deepStrictEqual(findSecrets('token ' + v).map((f) => [f.name, f.value === v]), [[RANDOM, true]]);
});

test('a value over 4,096 characters is hidden with no handle, wherever it stands', () => {
  // still among the values hidden (a tab names them in its note), and hidden wherever else it stands whole
  const r = hideTexts(['token ' + AT, 'token ' + OVER, 'and ' + OVER], { handleOf: h });
  assert.deepStrictEqual(r.texts, ['token ' + PHH(RANDOM, 'k7q2xm'), 'token ' + PH(RANDOM), 'and ' + PH(RANDOM)]);
  assert.deepStrictEqual(r.held.map((x) => [x.value.length, x.handle]), [[4096, 'k7q2xm'], [4097, null]]);
  // a copy: the notice, since something was hidden
  const c = hideCopy((hide) => '# Chat\n\n' + hide('token ' + OVER) + '\nagain ' + OVER, { handleOf: h, shim: '/s' });
  assert.strictEqual(c.text, ['# Chat', ...notice({ shim: '/s' }), '', 'token ' + PH(RANDOM), 'again ' + PH(RANDOM)].join('\n'));
  assert.deepStrictEqual(c.held.map((x) => [x.value === OVER, x.handle]), [[true, null]]);
  assert.strictEqual(body(html('<p>token ' + OVER + '</p>')), '<p>token ' + PH(RANDOM) + '</p>');
  assert.strictEqual(hideText('token ' + OVER, { handleOf: h }), 'token ' + PH(RANDOM));
  assert.strictEqual(hideText('token ' + AT, { handleOf: h }), 'token ' + PHH(RANDOM, 'k7q2xm'));
});

test('holderFor keeps no value over 4,096 characters, and sends none', () => {
  const calls = [];
  let listener = null;
  const service = { shim: null, handleOf: h, exceptions: () => ({}), hold: (key, items) => calls.push([key, items.map((x) => x.value.length)]), release() {} };
  const holder = holderFor({ value: service, onDidChange: (fn) => { listener = fn; return { dispose() {} }; }, dispose() {} });
  holder.hold('a', 'Chat', [{ handle: null, value: OVER, rule: RANDOM, where: {} }, { handle: 'k7q2xm', value: AT, rule: RANDOM, where: {} }]);
  listener(service);   // the service again: each key sent again, from what the part keeps
  assert.deepStrictEqual(calls, [['a', [4096]], ['a', [4096]]]);
});

test('the copies are byte for byte the same', () => {
  const read = (p, f) => fs.readFileSync(path.join(__dirname, '..', 'parts', p, 'src', f));
  for (const p of ['teams', 'email', 'jira', 'repos', 'pull-requests']) assert.ok(read('agents', 'secretCheck.js').equals(read(p, 'secretCheck.js')), p + ' secretCheck.js');
  for (const p of ['email', 'jira', 'repos', 'pull-requests', 'agents']) assert.ok(read('teams', 'secretHide.js').equals(read(p, 'secretHide.js')), p + ' secretHide.js');
});

const S2 = [...S].reverse().join('');
const S3 = S.slice(20) + S.slice(0, 20);
const S4 = S.slice(10) + S.slice(0, 10);

test('hideTexts: the answer is one unit', () => {
  const r = hideTexts(['key ' + K, 'and ' + S]);
  assert.deepStrictEqual(r.texts, ['key ' + PH('AWS access key'), 'and ' + PH(RANDOM)]);
  assert.deepStrictEqual(r.held.map((x) => x.value), [K, S]);
});

test('hideTexts: no named find, no random one hidden', () => {
  assert.deepStrictEqual(hideTexts(['and ' + S]), { texts: ['and ' + S], held: [] });
});

test('hideTexts: ids stay, with keepIds', () => {
  const texts = ['key ' + K, '| id: ' + S, '"driveId": "' + S2 + '"', 'item_id=' + S3, 'key_id: ' + S4];
  const r = hideTexts(texts, { keepIds: true });
  assert.deepStrictEqual(r.texts.slice(1, 4), texts.slice(1, 4));
  assert.strictEqual(r.texts[4], 'key_id: ' + PH(RANDOM));
  assert.strictEqual(hideTexts(texts).texts[1], '| id: ' + PH(RANDOM));
  assert.strictEqual(hideTexts(['| id: ' + K], { keepIds: true }).texts[0], '| id: ' + PH('AWS access key'));
});

test('hideTexts: a session or a cookie is not an id', () => {
  const values = [S, S2, S3, S4];
  const r = hideTexts(['key ' + K, 'JSESSIONID=' + S, 'PHPSESSID=' + S2, 'sessionId: ' + S3, 'cookie_id: ' + S4], { keepIds: true });
  values.forEach((v, i) => assert.ok(!r.texts[i + 1].includes(v), r.texts[i + 1]));
  assert.strictEqual(hideTexts(['key ' + K, S], { keepIds: true, fields: [null, 'sessionId'] }).texts[1], PH(RANDOM));
  assert.strictEqual(hideTexts(['key ' + K, 'messageId: ' + S], { keepIds: true }).texts[1], 'messageId: ' + S);
});

test("hideTexts: a field's own value", () => {
  const r = hideTexts(['key ' + K, S, S2], { keepIds: true, fields: [null, 'id', 'secretId'] });
  assert.deepStrictEqual(r.texts, ['key ' + PH('AWS access key'), S, PH(RANDOM)]);
});

test('hideTexts: known values, and every other whole occurrence', () => {
  const known = [{ value: S2, rule: RANDOM, handle: 'abcdef' }];
  const r = hideTexts(['key ' + K, 'again ' + K, 'see ' + S2], { known });
  assert.strictEqual(r.texts[1], 'again ' + PH('AWS access key'));
  assert.strictEqual(r.texts[2], 'see ' + PHH(RANDOM, 'abcdef'));
  // not whole: a letter before it makes one longer run, which no rule hides on its own here
  assert.deepStrictEqual(hideTexts(['x' + S2], { known }), { texts: ['x' + S2], held: [] });
  assert.deepStrictEqual(r.held.map((x) => [x.value, x.handle]), [[K, null], [S2, 'abcdef']]);
});

test('hideTexts: an emoji before the key', () => {
  assert.strictEqual(hideTexts(['\u{1F511} ' + K]).texts[0], '\u{1F511} ' + PH('AWS access key'));
});

test('hideTexts: a placeholder read back stays', () => {
  // a held value that is a word of the placeholder (`handle`, `abcdef`) is not hidden inside it
  const back = 'was ' + PHH('AWS access key', 'abcdef');
  const known = [{ value: 'abcdef', rule: RANDOM, handle: 'zzzzzz' }, { value: 'handle', rule: RANDOM, handle: 'yyyyyy' }];
  const r = hideTexts(['key ' + K, back, 'and abcdef'], { known });
  assert.strictEqual(r.texts[1], back);
  assert.strictEqual(r.texts[2], 'and ' + PHH(RANDOM, 'zzzzzz'));
});

test('hideTexts: handles and exceptions', () => {
  const r = hideTexts(['key ' + K, 'and ' + S], { handleOf: (v) => (v === K ? 'kkkkkk' : 'ssssss'), exceptions: { allowed: [sha256Hex(S)] } });
  assert.deepStrictEqual(r.texts, ['key ' + PHH('AWS access key', 'kkkkkk'), 'and ' + S]);
});

test("hideTexts: a known value the user's exceptions cover stays, as a find they cover does", () => {
  const known = [{ value: S2, rule: RANDOM, handle: 'abcdef' }];
  // Not a secret (its SHA-256 in allowed), and an ignore expression matching it in full
  for (const exceptions of [{ ignore: [], allowed: [sha256Hex(S2)] }, { ignore: [S2], allowed: [] }]) {
    assert.deepStrictEqual(hideTexts(['see ' + S2], { known, exceptions }), { texts: ['see ' + S2], held: [] }, JSON.stringify(exceptions));
    const r = hideTexts(['key ' + K, 'and ' + S2], { known, exceptions });
    assert.deepStrictEqual(r.texts, ['key ' + PH('AWS access key'), 'and ' + S2], JSON.stringify(exceptions));
    assert.deepStrictEqual(r.held.map((x) => x.value), [K]);
  }
  // another value's exceptions change nothing
  assert.strictEqual(hideTexts(['see ' + S2], { known, exceptions: { ignore: [S], allowed: [sha256Hex(S)] } }).texts[0], 'see ' + PHH(RANDOM, 'abcdef'));
});
