'use strict';
const test = require('node:test'); const assert = require('node:assert');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { addRule } = require('../src/addRule');
const { createStore } = require('../src/store');

const MIN = 60000; const HOUR = 60 * MIN; const DAY = 24 * HOUR;
const T0 = Date.UTC(2026, 11, 6, 12, 0, 0);
const iso = (ms) => new Date(ms).toISOString();
const ME = 'sean@example.com';
const NOTICES = 'notifications@acmecharge.example';

const made = [];
function tmp() { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pigeon-addrule-')); made.push(d); return path.join(d, 'email'); }
test.after(() => { for (const d of made) fs.rmSync(d, { recursive: true, force: true }); });

const PASS = [{ name: 'Authentication-Results', value: 'spf=pass; dkim=pass; compauth=pass reason=100' }];
const FAIL = [{ name: 'Authentication-Results', value: 'spf=fail; compauth=fail reason=000' }];

/** The one email as Microsoft gives it: a notice from outside, in the Inbox, confirmed, received an hour before T0. */
function msg(over = {}) {
  return Object.assign({
    id: 'a', conversationId: 'conv-a', receivedDateTime: iso(T0 - HOUR),
    from: { emailAddress: { name: 'Acme Charge', address: NOTICES } },
    toRecipients: [{ emailAddress: { name: 'Sean', address: ME } }],
    subject: 'Rate change at your station', bodyPreview: 'At 12:06 pm', webLink: 'https://example.com/m/a',
    parentFolderId: 'inbox-id', isDraft: false, internetMessageHeaders: PASS,
  }, over);
}
const sentMsg = (conversationId, sentAt) => ({ id: 'sent-' + sentAt, conversationId, sentDateTime: iso(sentAt) });
const failure = (name, status) => Object.assign(new Error(name), { name, status });

/** A store in a temp folder and a mail the test scripts: `message` and `sent` are a value or an Error. */
function setup() {
  const dir = tmp();
  const clock = { t: T0 };
  const store = createStore({ dir, now: () => clock.t });
  store.account('u1');
  const mail = {
    email: msg(), sent: [], hooks: {}, calls: { message: [], sentSince: [] },
    async message(id) {
      mail.calls.message.push(id);
      if (mail.hooks.message) await mail.hooks.message();
      if (mail.email instanceof Error) throw mail.email;
      return mail.email;
    },
    async sentSince(from) {
      mail.calls.sentSince.push(from);
      if (mail.hooks.sentSince) await mail.hooks.sentSince();
      if (mail.sent instanceof Error) throw mail.sent;
      return mail.sent;
    },
  };
  const add = (over = {}) => addRule(Object.assign(
    { mail, store, emailId: 'a', inboxId: 'inbox-id', mine: new Set([ME]), now: () => clock.t }, over));
  const records = () => store.emails().sort((x, y) => x.id.localeCompare(y.id));
  const rules = () => store.rules().list;
  return { dir, clock, store, mail, add, records, rules };
}

test("the rule takes Microsoft's address and subject, and the email is in, by the rule", async () => {
  const { mail, add, records, rules } = setup();
  mail.email = msg({ subject: 'RE: Rate change at your station',
    from: { emailAddress: { name: 'Acme Charge', address: 'Notifications@AcmeCharge.example' } } });
  const { outcome, key } = await add();
  assert.strictEqual(outcome, 'in');
  assert.match(key, /^[0-9a-f]{40}$/);
  assert.deepStrictEqual(rules(), [{ key, address: 'Notifications@AcmeCharge.example',
    subject: 'Rate change at your station', start: iso(T0 - 5 * MIN), made: T0 }]);
  assert.deepStrictEqual(records(), [{
    id: 'a', conversationId: 'conv-a', receivedDateTime: iso(T0 - HOUR),
    from: { name: 'Acme Charge', address: 'Notifications@AcmeCharge.example' },
    subject: 'RE: Rate change at your station', preview: 'At 12:06 pm', webLink: 'https://example.com/m/a',
    state: 'counting', rule: key, changedAt: T0,
  }]);
  assert.deepStrictEqual(mail.calls, { message: ['a'], sentSince: [iso(T0 - HOUR)] });
});

test('the rule and the record keep the subject as the secret check hides it', async () => {
  const { mail, add, records, rules } = setup();
  mail.email = msg({ subject: 'Your code 4321', bodyPreview: 'Use 4321' });
  await add({ hide: (t) => t.replace('4321', '****') });
  assert.strictEqual(rules()[0].subject, 'Your code ****');
  assert.deepStrictEqual([records()[0].subject, records()[0].preview], ['Your code ****', 'Use ****']);
});

test("from outside, an unconfirmed sender is put in marked; a sender from inside isn't judged", async () => {
  for (const headers of [FAIL, [], undefined]) {
    const { mail, add, records } = setup();
    mail.email = msg({ internetMessageHeaders: headers });
    assert.strictEqual((await add()).outcome, 'in');
    assert.strictEqual(records()[0].unconfirmed, true);
  }
  const confirmed = setup();
  await confirmed.add();
  assert.ok(!('unconfirmed' in confirmed.records()[0]));
  const inside = setup();
  inside.mail.email = msg({ internetMessageHeaders: FAIL,
    from: { emailAddress: { name: 'Alerts', address: 'alerts@example.com' } } });
  assert.strictEqual((await inside.add()).outcome, 'in');
  assert.ok(!('unconfirmed' in inside.records()[0]));
});

test("the rule's start is the last check's start less 5 minutes, or now's with no check", async () => {
  const without = setup();
  await without.add();
  assert.strictEqual(without.rules()[0].start, iso(T0 - 5 * MIN));
  const checked = setup();
  checked.store.setCheck({ since: iso(T0 - 7 * DAY), deltaLink: 'd', lastChecked: T0 - 8 * MIN, sentUntil: T0 - 8 * MIN });
  await checked.add();
  assert.strictEqual(checked.rules()[0].start, iso(T0 - 13 * MIN));
});

test("the rule's start and the start point go by the time at Microsoft, which the read of the email tells", async () => {
  const added = async ({ since = iso(T0 - 7 * DAY), lastChecked, sentUntil, received = T0 - HOUR }) => {
    const w = setup();
    let heard = false;
    w.mail.email = msg({ receivedDateTime: iso(received) });
    w.mail.hooks.message = async () => { heard = true; };
    if (lastChecked) w.store.setCheck({ since, deltaLink: 'd', lastChecked, sentUntil });
    const { outcome } = await w.add({ now: () => (heard ? T0 : T0 + 3 * HOUR) });
    return [outcome, w.rules()[0].start];
  };
  // the last check's, though this computer's clock was 3 hours off as it was made
  for (const off of [3 * HOUR, -3 * HOUR]) {
    assert.deepStrictEqual(await added({ lastChecked: T0 - 8 * MIN + off, sentUntil: T0 - 8 * MIN }), ['in', iso(T0 - 13 * MIN)]);
  }
  // now's, when the last check has no time, or one still to come, or there was none
  for (const last of [{ lastChecked: T0 + 3 * HOUR }, { lastChecked: T0 + 3 * HOUR, sentUntil: T0 + 3 * HOUR }, {}]) {
    assert.deepStrictEqual(await added(last), ['in', iso(T0 - 5 * MIN)]);
  }
  assert.deepStrictEqual(await added({ received: T0 - 7 * DAY + MIN }), ['in', iso(T0 - 5 * MIN)], '7 days back from the time there');
});

test('the rule is made, the email kept out: it has left the Inbox', async () => {
  const { mail, add, records, rules } = setup();
  mail.email = msg({ parentFolderId: 'archive-id' });
  const { outcome, key } = await add();
  assert.strictEqual(outcome, 'left');
  assert.deepStrictEqual(rules().map((r) => r.key), [key]);
  assert.deepStrictEqual(records(), []);
  assert.deepStrictEqual(mail.calls.sentSince, []);
});

test('the rule is made, the email kept out: it came before the start point', async () => {
  // with no check the start point is 7 days back; with one, its own
  for (const [since, received] of [[null, T0 - 7 * DAY - MIN], [T0 - 2 * DAY, T0 - 3 * DAY]]) {
    const { store, mail, add, records, rules } = setup();
    if (since) store.setCheck({ since: iso(since), deltaLink: 'd', lastChecked: T0 - MIN, sentUntil: T0 - MIN });
    mail.email = msg({ receivedDateTime: iso(received) });
    const { outcome, key } = await add();
    assert.strictEqual(outcome, 'before');
    assert.deepStrictEqual(rules().map((r) => r.key), [key]);
    assert.deepStrictEqual(records(), []);
    assert.deepStrictEqual(mail.calls.sentSince, []);
  }
});

for (const state of ['cleared', 'answered']) {
  test(`the rule is made, the email kept out: its record is ${state}`, async () => {
    const { store, mail, add, records, rules } = setup();
    for (const id of ['c', 'b']) store.put({ id, conversationId: 'conv-' + id, state: 'counting' });
    store.put({ id: 'a', conversationId: 'conv-a', state });   // c's file is read before a's
    const before = records();
    const { outcome, key } = await add();
    assert.strictEqual(outcome, state);
    assert.deepStrictEqual(rules().map((r) => r.key), [key]);
    assert.deepStrictEqual(records(), before);
    assert.deepStrictEqual(mail.calls.sentSince, []);
  });
}

test('the rule is made, the email kept out: it was answered, as Sent Items says', async () => {
  const { mail, add, records, rules } = setup();
  mail.sent = [sentMsg('conv-other', T0 - MIN), sentMsg('conv-a', T0 - 30 * MIN)];
  const { outcome, key } = await add();
  assert.strictEqual(outcome, 'answered');
  assert.deepStrictEqual(rules().map((r) => r.key), [key]);
  assert.deepStrictEqual(records(), []);
});

test('a message sent on another thread, or on its thread before it arrived, is no answer', async () => {
  const { mail, add } = setup();
  mail.sent = [sentMsg('conv-other', T0 - MIN), sentMsg('conv-a', T0 - 2 * HOUR)];
  assert.strictEqual((await add()).outcome, 'in');
});

test('cleared in another window while Sent Items was read: it stays out, and the line says so', async () => {
  const { store, mail, add, records } = setup();
  mail.hooks.sentSince = async () => store.put({ id: 'a', conversationId: 'conv-a', state: 'cleared' });
  assert.strictEqual((await add()).outcome, 'cleared');
  assert.strictEqual(records()[0].state, 'cleared');
});

test('nothing is made when the email is gone (404)', async () => {
  const { mail, add, records, rules } = setup();
  mail.email = failure('GraphError', 404);
  assert.deepStrictEqual(await add(), { outcome: 'gone', key: null });
  assert.deepStrictEqual([rules(), records()], [[], []]);
});

test("nothing is made of an email that can't have a rule: a meeting message, his own, a draft, no sender", async () => {
  const cases = [
    { '@odata.type': '#microsoft.graph.eventMessageRequest' },
    { from: { emailAddress: { name: 'Sean', address: 'SEAN@example.com' } } },
    { isDraft: true },
    { from: null },
    { from: {} },
    { from: { emailAddress: { name: 'Nobody' } } },
  ];
  for (const over of cases) {
    const { mail, add, records, rules } = setup();
    mail.email = msg(over);
    assert.deepStrictEqual(await add(), { outcome: 'cannot', key: null }, JSON.stringify(over));
    assert.deepStrictEqual([rules(), records()], [[], []]);
    assert.deepStrictEqual(mail.calls.sentSince, []);
  }
});

test('nothing is made when Microsoft is out of reach', async () => {
  const errors = [failure('Offline'), failure('GraphError', 401), failure('GraphError', 429), failure('GraphError', 503), failure('Other', 404)];
  for (const e of errors) {
    const { mail, add, records, rules } = setup();
    mail.email = e;
    assert.deepStrictEqual(await add(), { outcome: 'unreachable', key: null }, `${e.name} ${e.status}`);
    assert.deepStrictEqual([rules(), records()], [[], []]);
  }
  const { mail, add, records, rules } = setup();
  mail.sent = failure('GraphError', 503);
  assert.deepStrictEqual(await add(), { outcome: 'unreachable', key: null });
  assert.deepStrictEqual([rules(), records()], [[], []]);
});

test("a read that fails with nothing to tell why (the sign-in's own failure, which may be anything): 'unreachable'", async () => {
  const { mail, add, records, rules } = setup();
  mail.hooks.message = async () => { throw undefined; };
  assert.deepStrictEqual(await add(), { outcome: 'unreachable', key: null });
  assert.deepStrictEqual([rules(), records()], [[], []]);
});

test("the sign-in over while a read is out: 'stale', nothing written", async () => {
  const cases = [
    ['message', {}],
    ['message', { email: failure('SignInNeeded') }],
    ['message', { email: msg({ parentFolderId: 'archive-id' }) }],
    ['sentSince', {}],
    ['sentSince', { sent: failure('SignInNeeded') }],
  ];
  for (const [read, script] of cases) {
    const { mail, add, records, rules } = setup();
    Object.assign(mail, script);
    let over = false;
    mail.hooks[read] = async () => { over = true; };
    assert.deepStrictEqual(await add({ alive: () => !over }), { outcome: 'stale', key: null }, read);
    assert.deepStrictEqual([rules(), records()], [[], []]);
    if (read === 'message') assert.deepStrictEqual(mail.calls.sentSince, []);
  }
});

test("the sign-in over as the record is read again, after Sent Items: 'stale', no rule file and no record", async () => {
  const { dir, store, add, records } = setup();
  let reads = 0;
  const counted = Object.assign({}, store, { emails: () => { reads++; return store.emails(); } });
  assert.deepStrictEqual(await add({ store: counted, alive: () => reads < 2 }), { outcome: 'stale', key: null });
  assert.strictEqual(reads, 2, 'over at the second read');
  assert.deepStrictEqual([fs.existsSync(path.join(dir, 'rules')), records()], [false, []]);
});

test("no account in the folder as the rule is written (signed out in another window): 'stale', no record", async () => {
  const { dir, add, records } = setup();
  fs.rmSync(path.join(dir, 'account.json'));
  assert.deepStrictEqual(await add(), { outcome: 'stale', key: null });
  assert.deepStrictEqual([fs.existsSync(path.join(dir, 'rules')), records()], [false, []]);
});

test('the same rule twice: one file, one record', async () => {
  const { dir, clock, add, records, rules } = setup();
  const first = await add();
  clock.t += MIN;
  const second = await add();
  assert.deepStrictEqual(second, { outcome: 'in', key: first.key });
  assert.strictEqual(fs.readdirSync(path.join(dir, 'rules')).length, 1);
  assert.strictEqual(records().length, 1);
  assert.deepStrictEqual(rules().map((r) => [r.start, r.made]), [[iso(T0 - 4 * MIN), T0 + MIN]], 'written afresh');
});

test('an email that already has a counting or a gone record is put in by the rule', async () => {
  for (const state of ['counting', 'gone']) {
    const { store, add, records } = setup();
    store.put({ id: 'a', conversationId: 'conv-a', receivedDateTime: iso(T0 - HOUR), state });
    const { outcome, key } = await add();
    assert.strictEqual(outcome, 'in', state);
    assert.deepStrictEqual(records().map((r) => [r.state, r.rule]), [['counting', key]], state);
  }
});
