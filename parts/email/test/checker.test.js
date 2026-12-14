'use strict';
const test = require('node:test'); const assert = require('node:assert');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { createChecker } = require('../src/checker');
const { createStore } = require('../src/store');

const MIN = 60000; const HOUR = 60 * MIN; const DAY = 24 * HOUR;
const T0 = Date.UTC(2026, 11, 6, 12, 0, 0);
const iso = (ms) => new Date(ms).toISOString();
const ME = 'sean@example.com';

const made = [];
function tmp() { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pigeon-checker-')); made.push(d); return path.join(d, 'email'); }
test.after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });

/** A Graph message as the delta reports it: from Ana, to him, received `ago` ms before T0. */
function msg(id, over = {}) {
  return Object.assign({
    id, conversationId: 'conv-' + id, receivedDateTime: iso(T0 - HOUR),
    from: { emailAddress: { name: 'Ana Silva', address: 'ana.silva@example.com' } },
    toRecipients: [{ emailAddress: { name: 'Sean', address: ME } }],
    subject: 'Acme order ' + id, bodyPreview: 'Please confirm ' + id, webLink: 'https://example.com/m/' + id,
  }, over);
}
/** What the store keeps for it. */
const recordOf = (m, state = 'counting') => ({
  id: m.id, conversationId: m.conversationId, receivedDateTime: m.receivedDateTime,
  from: { name: m.from.emailAddress.name, address: m.from.emailAddress.address },
  subject: m.subject, preview: m.bodyPreview, webLink: m.webLink, state,
});
const sentMsg = (conversationId, sentAt) => ({ id: 'sent-' + conversationId, conversationId, sentDateTime: iso(sentAt) });

/** A mail the test scripts: `deltas` is the queue of answers (a value or an Error), and each call is counted. */
function fakeMail() {
  const m = {
    addresses: [ME], deltas: [], headerMap: {}, sent: [],
    calls: { me: 0, delta: [], headers: [], sentSince: [] }, meError: null, hooks: {},
  };
  m.me = async () => { m.calls.me++; if (m.meError) throw m.meError; return m.addresses; };
  m.inboxDelta = async (from) => {
    m.calls.delta.push(from);
    const next = m.deltas.shift();
    if (next instanceof Error) throw next;
    return Object.assign({ changed: [], removed: [], deltaLink: 'delta-next' }, next);
  };
  m.headers = async (id) => { m.calls.headers.push(id); if (m.hooks.headers) await m.hooks.headers(id); return m.headerMap[id] || []; };
  m.sentSince = async (when) => { m.calls.sentSince.push(when); if (m.hooks.sentSince) await m.hooks.sentSince(when); return m.sent; };
  return m;
}
const expired = () => Object.assign(new Error('The delta link has expired'), { name: 'DeltaExpired' });

function setup() {
  const clock = { t: T0, now: () => clock.t };
  const store = createStore({ dir: tmp(), now: clock.now, watch: () => ({ close() {} }) });
  const mail = fakeMail();
  const checker = createChecker({ mail, store, now: clock.now, log: () => {} });
  const byId = () => Object.fromEntries(store.emails().map((r) => [r.id, r]));
  const states = () => Object.fromEntries(store.emails().map((r) => [r.id, r.state]));
  return { clock, store, mail, checker, byId, states };
}

test('the first check looks back 7 days and counts the email in Why', async () => {
  const { store, mail, checker, byId } = setup();
  const m = msg('a');
  mail.deltas.push({ changed: [m], deltaLink: 'delta-1' });
  assert.strictEqual(await checker.check(), 'checked');
  assert.deepStrictEqual(mail.calls.delta, [{ since: iso(T0 - 7 * DAY) }]);
  assert.strictEqual(mail.calls.me, 1);
  assert.deepStrictEqual(byId().a, Object.assign(recordOf(m), { changedAt: T0 }));
  assert.deepStrictEqual(mail.calls.sentSince, [m.receivedDateTime], 'read from its arrival, as it starts counting');
  assert.deepStrictEqual(store.check(), { since: iso(T0 - 7 * DAY), deltaLink: 'delta-1', lastChecked: T0, sentUntil: T0 });
});

test('each check carries on from the last delta link', async () => {
  const { clock, store, mail, checker } = setup();
  mail.deltas.push({ deltaLink: 'delta-1' }, { deltaLink: 'delta-2' });
  await checker.check();
  clock.t = T0 + 2 * MIN;
  assert.strictEqual(await checker.check(), 'checked');
  assert.deepStrictEqual(mail.calls.delta[1], { deltaLink: 'delta-1' });
  assert.strictEqual(mail.calls.me, 1, 'his addresses are asked once per checker');
  assert.deepStrictEqual(store.check(), { since: iso(T0 - 7 * DAY), deltaLink: 'delta-2', lastChecked: T0 + 2 * MIN, sentUntil: T0 + 2 * MIN });
  assert.deepStrictEqual(mail.calls.sentSince, [], 'nothing counts, so Sent Items is not read');
});

test('an email that left the Inbox stops counting; moved back, it is judged afresh; a cleared one stays cleared',
  async () => {
    const { clock, store, mail, checker, states } = setup();
    const a = msg('a'); const b = msg('b');
    mail.deltas.push({ changed: [a, b] });
    await checker.check();
    store.clear(b.conversationId);
    clock.t += 2 * MIN;
    mail.deltas.push({ removed: ['a', 'b', 'unknown'] });
    await checker.check();
    assert.deepStrictEqual(states(), { a: 'gone', b: 'cleared' });
    clock.t += 2 * MIN;
    mail.deltas.push({ changed: [a, b] });
    await checker.check();
    assert.deepStrictEqual(states(), { a: 'counting', b: 'cleared' });
    assert.strictEqual(mail.calls.headers.filter((id) => id === 'a').length, 2, 'judged again, headers and all');
    assert.strictEqual(mail.calls.headers.filter((id) => id === 'b').length, 1, 'a cleared record is not judged');
  });

test('a gone email that no longer counts stays gone, with no write', async () => {
  const { clock, mail, checker, byId } = setup();
  const a = msg('a');
  mail.deltas.push({ changed: [a] }, { removed: ['a'] });
  await checker.check();
  clock.t += 2 * MIN; await checker.check();
  const before = byId().a;
  clock.t += 2 * MIN;
  mail.deltas.push({ changed: [Object.assign({}, a, { toRecipients: [] })] });
  await checker.check();
  assert.deepStrictEqual(byId().a, before);
  assert.strictEqual(before.state, 'gone');
});

test('his reply or forward on the thread since it arrived answers it; one from before does not', async () => {
  const { clock, mail, checker, byId, states } = setup();
  const a = msg('a', { receivedDateTime: iso(T0 - 3 * HOUR) });
  const b = msg('b', { receivedDateTime: iso(T0 - 3 * HOUR) });
  const c = msg('c', { receivedDateTime: iso(T0 - 3 * HOUR) });
  mail.sent = [sentMsg(a.conversationId, T0 - 2 * HOUR), sentMsg(b.conversationId, T0 - 4 * HOUR)];
  mail.deltas.push({ changed: [a, b] });
  await checker.check();
  assert.deepStrictEqual(states(), { b: 'counting' }, 'answered before it ever counted: no record at all');
  assert.deepStrictEqual(mail.calls.sentSince, [a.receivedDateTime]);

  // c counts first; he answers it later, and the next check puts it answered
  mail.sent = [];
  clock.t += 2 * MIN;
  mail.deltas.push({ changed: [c] });
  await checker.check();
  assert.strictEqual(byId().c.state, 'counting');
  mail.sent = [sentMsg(c.conversationId, T0 + MIN)];
  clock.t += 2 * MIN;
  mail.deltas.push({});
  await checker.check();
  assert.deepStrictEqual(states(), { b: 'counting', c: 'answered' });
  assert.strictEqual(mail.calls.sentSince.at(-1), iso(T0 + 2 * MIN - 5 * MIN), 'the last check, less 5 minutes');
});

test('a new email on an answered thread counts on its own', async () => {
  const { clock, mail, checker, states } = setup();
  const first = msg('first', { conversationId: 'conv-x', receivedDateTime: iso(T0 - 3 * HOUR) });
  mail.deltas.push({ changed: [first] });
  await checker.check();
  mail.sent = [sentMsg('conv-x', T0 - 2 * HOUR)];
  clock.t += 2 * MIN;
  mail.deltas.push({});
  await checker.check();
  assert.deepStrictEqual(states(), { first: 'answered' });
  const second = msg('second', { conversationId: 'conv-x', receivedDateTime: iso(T0 + MIN) });
  clock.t += 2 * MIN;
  mail.deltas.push({ changed: [second] });
  await checker.check();
  assert.deepStrictEqual(states(), { first: 'answered', second: 'counting' });
});

test('headers are read only for emails that pass the cheaper checks', async () => {
  const { mail, checker, states } = setup();
  const changed = [];
  for (let i = 0; i < 10; i++) changed.push(msg('bot' + i, { from: { emailAddress: { name: 'Alerts', address: 'noreply@example.com' } } }));
  for (let i = 0; i < 10; i++) changed.push(msg('event' + i, { '@odata.type': '#microsoft.graph.eventMessageRequest' }));
  for (let i = 0; i < 10; i++) changed.push(msg('cc' + i, { toRecipients: [{ emailAddress: { address: 'kim.lee@example.com' } }] }));
  for (let i = 0; i < 10; i++) changed.push(msg('person' + i));
  changed.push(msg('mine', { from: { emailAddress: { name: 'Sean', address: 'SEAN@example.com' } } }));
  mail.headerMap.person3 = [{ name: 'List-Id', value: '<team.example.com>' }];
  mail.headerMap.person4 = [{ name: 'Auto-Submitted', value: 'auto-replied' }];
  mail.deltas.push({ changed });
  await checker.check();
  assert.strictEqual(mail.calls.headers.length, 10);
  assert.ok(mail.calls.headers.every((id) => id.startsWith('person')));
  const counting = Object.keys(states()).sort();
  assert.deepStrictEqual(counting, ['person0', 'person1', 'person2', 'person5', 'person6', 'person7', 'person8', 'person9']);
});

test("a message whose headers Microsoft won't give (403, 404) counts as having none: the check goes on, the link moves",
  async () => {
    const { store, mail, checker, states } = setup();
    const gerr = (status) => Object.assign(new Error('no headers'), { name: 'GraphError', status });
    const failing = { b: gerr(403), c: gerr(404) };
    mail.hooks.headers = async (id) => { if (failing[id]) throw failing[id]; };
    mail.deltas.push({ changed: [msg('a'), msg('b'), msg('c'), msg('d')], deltaLink: 'delta-1' });
    assert.strictEqual(await checker.check(), 'checked');
    assert.deepStrictEqual(states(), { a: 'counting', b: 'counting', c: 'counting', d: 'counting' });
    assert.strictEqual(store.check().deltaLink, 'delta-1');

    // any other failure still fails the check, which keeps its link for the next one
    mail.hooks.headers = async (id) => { if (id === 'e') throw gerr(500); };
    mail.deltas.push({ changed: [msg('e')], deltaLink: 'delta-2' });
    await assert.rejects(checker.check({ force: true }), { name: 'GraphError', status: 500 });
    assert.strictEqual(store.check().deltaLink, 'delta-1');
  });

test('Sent Items is read from the last check, and from its arrival only for an email that starts counting',
  async () => {
    const { clock, store, mail, checker } = setup();
    const old = msg('old', { receivedDateTime: iso(T0 - 21 * DAY) });
    store.put(recordOf(old));
    store.setCheck({ since: iso(T0 - 30 * DAY), deltaLink: 'delta-1', lastChecked: T0 - 2 * MIN, sentUntil: T0 - 2 * MIN });
    mail.deltas.push({});
    await checker.check();
    assert.deepStrictEqual(mail.calls.sentSince, [iso(T0 - 7 * MIN)], 'one read, from the last check less 5 minutes');

    clock.t += 2 * MIN;
    const fresh = msg('fresh', { receivedDateTime: iso(T0 - 2 * HOUR) });
    mail.deltas.push({ changed: [fresh] });
    await checker.check();
    assert.strictEqual(mail.calls.sentSince.length, 2, 'one read per check, however many count');
    assert.strictEqual(mail.calls.sentSince[1], fresh.receivedDateTime, 'the older of the two');
  });

test('an expired delta link starts again from the oldest email that counts; one no longer there is gone; '
  + 'answered and cleared stay', async () => {
  const { store, mail, checker, states } = setup();
  const x = msg('x', { receivedDateTime: iso(T0 - 9 * DAY) });
  const y = msg('y', { receivedDateTime: iso(T0 - 8 * DAY) });
  store.put(recordOf(x)); store.put(recordOf(y));
  store.put(recordOf(msg('z'), 'answered')); store.put(recordOf(msg('w'), 'cleared'));
  store.setCheck({ since: iso(T0 - 30 * DAY), deltaLink: 'old-link', lastChecked: T0 - 5 * DAY, sentUntil: T0 - 5 * DAY });
  mail.deltas.push(expired(), { changed: [x], deltaLink: 'fresh-link' });
  await checker.check();
  assert.deepStrictEqual(mail.calls.delta, [{ deltaLink: 'old-link' }, { since: iso(T0 - 9 * DAY) }]);
  assert.deepStrictEqual(states(), { x: 'counting', y: 'gone', z: 'answered', w: 'cleared' });
  assert.strictEqual(store.check().deltaLink, 'fresh-link');
});

test('an expired delta link starts from an hour before the last check when that is older, never before since',
  async () => {
    const { store, mail, checker } = setup();
    store.put(recordOf(msg('x', { receivedDateTime: iso(T0 - 2 * HOUR) })));
    store.setCheck({ since: iso(T0 - 7 * DAY), deltaLink: 'l', lastChecked: T0 - 3 * HOUR, sentUntil: T0 - 3 * HOUR });
    mail.deltas.push(expired(), { changed: [] });
    await checker.check();
    assert.deepStrictEqual(mail.calls.delta[1], { since: iso(T0 - 4 * HOUR) });

    store.setCheck({ since: iso(T0 - 7 * DAY), deltaLink: 'l', lastChecked: T0 - 6 * DAY - 23 * HOUR, sentUntil: T0 });
    mail.deltas.push(expired(), { changed: [] });
    await checker.check({ force: true });
    assert.deepStrictEqual(mail.calls.delta[3], { since: iso(T0 - 7 * DAY) }, 'not before since');
  });

test('a counting email is gone only once the fresh read succeeded', async () => {
  const { store, mail, checker, states } = setup();
  store.put(recordOf(msg('y', { receivedDateTime: iso(T0 - 2 * DAY) })));
  store.setCheck({ since: iso(T0 - 30 * DAY), deltaLink: 'old', lastChecked: T0 - 5 * DAY, sentUntil: T0 - 5 * DAY });
  mail.deltas.push(expired(), new Error('boom'));
  await assert.rejects(checker.check(), /boom/);
  assert.deepStrictEqual(states(), { y: 'counting' });
  assert.strictEqual(store.check().deltaLink, 'old');
});

test('an email received before the first start never counts', async () => {
  const { mail, checker, states } = setup();
  mail.deltas.push({ changed: [msg('old', { receivedDateTime: iso(T0 - 7 * DAY - MIN) }), msg('fine', { receivedDateTime: iso(T0 - 7 * DAY + MIN) })] });
  await checker.check();
  assert.deepStrictEqual(states(), { fine: 'counting' });
  assert.deepStrictEqual(mail.calls.headers, ['fine']);
});

test('a window skips its check when another checked under a minute ago', async () => {
  const { clock, store, mail, checker } = setup();
  store.setCheck({ since: iso(T0 - 7 * DAY), deltaLink: 'd', lastChecked: T0 - 59999, sentUntil: T0 - 59999 });
  assert.strictEqual(await checker.check(), 'skipped');
  assert.deepStrictEqual([mail.calls.me, mail.calls.delta.length], [0, 0]);
  assert.strictEqual(store.check().lastChecked, T0 - 59999, 'a skip writes nothing');
  clock.t = T0 + 1;
  mail.deltas.push({});
  assert.strictEqual(await checker.check(), 'checked', 'a minute old is no longer fresh');
});

test('Check Now checks even when another window checked under a minute ago', async () => {
  const { store, mail, checker } = setup();
  store.setCheck({ since: iso(T0 - 7 * DAY), deltaLink: 'd', lastChecked: T0 - 10000, sentUntil: T0 - 10000 });
  mail.deltas.push({ deltaLink: 'd2' });
  assert.strictEqual(await checker.check({ force: true }), 'checked');
  assert.deepStrictEqual(mail.calls.delta, [{ deltaLink: 'd' }]);
  assert.strictEqual(store.check().lastChecked, T0);
});

test('a check does not undo a clear made while it ran', async () => {
  const { store, mail, checker, states } = setup();
  const a = msg('a', { receivedDateTime: iso(T0 - 3 * HOUR) });
  store.put(recordOf(a));
  store.setCheck({ since: iso(T0 - 7 * DAY), deltaLink: 'd', lastChecked: T0 - 2 * MIN, sentUntil: T0 - 2 * MIN });
  mail.sent = [sentMsg(a.conversationId, T0 - HOUR)];
  mail.hooks.sentSince = async () => { store.clear(a.conversationId); };
  mail.deltas.push({});
  await checker.check();
  assert.deepStrictEqual(states(), { a: 'cleared' }, 'his answer arrived, but he cleared it first');

  const b = msg('b', { receivedDateTime: iso(T0 - 3 * HOUR) });
  store.put(recordOf(b));
  mail.sent = [sentMsg(b.conversationId, T0 - HOUR)];
  mail.hooks.sentSince = null;
  mail.hooks.headers = async () => { store.clear(b.conversationId); };
  mail.deltas.push({ changed: [msg('c')] });
  await checker.check({ force: true });
  assert.deepStrictEqual(states(), { a: 'cleared', b: 'cleared', c: 'counting' }, 'cleared while headers were read');
});

test('a failed check keeps what it wrote, leaves the delta link, and asks for his addresses again', async () => {
  const { clock, store, mail, checker, states } = setup();
  store.setCheck({ since: iso(T0 - 7 * DAY), deltaLink: 'd', lastChecked: T0 - 10 * MIN, sentUntil: T0 - 10 * MIN });
  mail.meError = new Error('offline');
  await assert.rejects(checker.check(), /offline/);
  mail.meError = null;
  mail.deltas.push({ changed: [msg('a')], removed: [], deltaLink: 'd2' });
  mail.hooks.sentSince = async () => { throw new Error('sent failed'); };
  await assert.rejects(checker.check(), /sent failed/);
  assert.strictEqual(mail.calls.me, 2, 'a failed me() is not cached');
  assert.deepStrictEqual(store.check(), { since: iso(T0 - 7 * DAY), deltaLink: 'd', lastChecked: T0 - 10 * MIN, sentUntil: T0 - 10 * MIN });
  assert.deepStrictEqual(states(), {}, 'nothing counted before Sent Items was read');

  mail.hooks.sentSince = null;
  mail.deltas.push({ changed: [msg('a')], deltaLink: 'd2' });
  clock.t += MIN;
  await checker.check();
  assert.deepStrictEqual(mail.calls.delta.at(-1), { deltaLink: 'd' });
  assert.deepStrictEqual(states(), { a: 'counting' });
  assert.strictEqual(mail.calls.me, 2, 'asked once more, then kept');
});

test('a message with no sender name keeps an empty name', async () => {
  const { mail, checker, byId } = setup();
  mail.deltas.push({ changed: [msg('a', { from: { emailAddress: { address: 'ana.silva@example.com' } } })] });
  await checker.check();
  assert.deepStrictEqual(byId().a.from, { name: '', address: 'ana.silva@example.com' });
});

test('a check whose sign-in is over by the end of any of its asks writes nothing from then on, and ends quietly', async () => {
  // what was written before: the email that left the Inbox is gone once the delta is read, while the sign-in is current
  const before = { me: 'counting', inboxDelta: 'counting', headers: 'gone', sentSince: 'gone' };
  for (const at of Object.keys(before)) {
    const clock = { t: T0, now: () => clock.t };
    const store = createStore({ dir: tmp(), now: clock.now, watch: () => ({ close() {} }) });
    store.put(recordOf(msg('old')));               // counting since an earlier check
    const mail = fakeMail();
    mail.deltas.push({ changed: [msg('a')], removed: ['old'], deltaLink: 'delta-1' });
    let live = true;
    const ask = mail[at];
    mail[at] = async (...a) => { const r = await ask(...a); live = false; return r; };   // the sign-in ends as this ask is answered
    const checker = createChecker({ mail, store, now: clock.now, log: () => {}, alive: () => live });
    assert.strictEqual(await checker.check(), 'stale', at);
    assert.deepStrictEqual(store.emails().map((r) => [r.id, r.state]), [['old', before[at]]], at + ': nothing written after');
    assert.strictEqual(store.check(), null, at);
  }
});

test('a record keeps the hidden subject and preview', async () => {
  const K = ['AKIA', 'IOSFODNN7', 'EXAMPLE'].join('');
  const hide = (x) => x.split(K).join('[secret ' + 'hidden: AWS access key]');
  const { store, mail } = setup();
  const checker = createChecker({ mail, store, now: () => T0, hide });
  mail.deltas.push({ changed: [msg('k', { subject: 'Key ' + K, bodyPreview: 'use ' + K })], deltaLink: 'd' });
  await checker.check();
  const r = store.emails().find((x) => x.id === 'k');
  assert.strictEqual(r.subject, 'Key [secret ' + 'hidden: AWS access key]');
  assert.strictEqual(r.preview, 'use [secret ' + 'hidden: AWS access key]');
});
