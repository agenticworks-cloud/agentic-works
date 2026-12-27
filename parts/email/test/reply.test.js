'use strict';
// The reply (note 320): who it answers and goes to, the line above the box, and a replier that never sends one twice.
// createReplier runs against a fake mail with no waiting (sleep and now injected); the tab's side (the pending reply in
// the real store, a window reloading, a Retry) runs through Threads on a temp folder. No network, no real home folder.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('node:fs'); const os = require('node:os'); const path = require('node:path');
const { install } = require('./vscodeStub');
const { ui, vscode } = install();
const { replyTarget, recipients, replyLine, createReplier } = require('../src/reply');
const { textToHtml } = require('../src/html');
const { Threads } = require('../src/thread');
const { createStore } = require('../src/store');

const tick = () => new Promise((r) => setImmediate(r));
const settle = async () => { for (let i = 0; i < 12; i++) await tick(); };
const MEDIA = vscode.Uri.file(path.join(__dirname, '..'));
const T0 = new Date(2026, 11, 5, 14, 0).getTime();
const MIN = 60000;
const iso = (ms) => new Date(ms).toISOString();
const dirs = [];
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'pigeon-reply-')); dirs.push(d); return d; };
test.after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

const person = (name, address) => ({ emailAddress: { name, address } });
const HIM = person('Sam Hart', 'sam.hart@example.com');
const BEN = person('Ben Carter', 'ben.carter@example.com');
const ANA = person('Ana Silva', 'ana.silva@example.com');
const KIM = person('Kim Lee', 'kim.lee@example.com');
const CY = person('Cy Dunn', 'cy.dunn@example.com');
const DEE = person('Dee Fox', 'dee.fox@example.com');
const ALERTS = person('Alerts', 'noreply@example.com');
const mine = new Set(['sam.hart@example.com']);
const clock = (h, m) => iso(new Date(2026, 11, 5, h, m).getTime());

const msg = (id, over = {}) => Object.assign({
  id, conversationId: 'conv-1', receivedDateTime: iso(T0 - 30 * MIN), sentDateTime: iso(T0 - 31 * MIN),
  from: ANA, toRecipients: [HIM], ccRecipients: [], replyTo: [], subject: 'Nightly job failed',
  uniqueBody: { content: 'The job failed.' }, webLink: 'https://example.com/m/' + id, parentFolderId: 'inbox', attachments: [],
}, over);
const addr = (list) => list.map((p) => p.emailAddress.address);

// ---- who the reply answers

function headersOf(table) {
  const read = [];
  const fn = async (id) => { read.push(id); return table[id] || []; };
  fn.read = read;
  return fn;
}

test("the reply answers the newest email from a person, his own included, not an alerting system's", async () => {
  const list = [msg('m1', { from: BEN }), msg('m2', { from: ANA }), msg('m3', { from: ALERTS }),
    msg('m4', { from: person('Build', 'builds@example.com') })];
  const h = headersOf({ m4: [{ name: 'List-Id', value: '<builds.example.com>' }] });
  assert.strictEqual((await replyTarget(list, h, mine)).id, 'm2');
  // newest first, and only as far as needed: m3's sender already says automated, m1 is never read
  assert.deepStrictEqual(h.read, ['m4', 'm2']);
  // his own message needs no headers at all
  const own = headersOf({});
  assert.strictEqual((await replyTarget([...list, msg('m5', { from: HIM, toRecipients: [ANA] })], own, mine)).id, 'm5');
  assert.deepStrictEqual(own.read, []);
  // an own message under an alert is still the answer
  assert.strictEqual((await replyTarget([msg('m6', { from: HIM }), msg('m7', { from: ALERTS })], headersOf({}), mine)).id, 'm6');
});

test('with no email from a person left on the thread, the box gives way to Open in Outlook', async () => {
  const list = [msg('m1', { from: ALERTS }), msg('m2', { from: person('Build', 'builds@example.com') })];
  const h = headersOf({ m2: [{ name: 'Auto-Submitted', value: 'auto-generated' }] });
  assert.strictEqual(await replyTarget(list, h, mine), null);
  assert.strictEqual(await replyTarget([], h, mine), null);
});

// ---- who it goes to, and the line

const ben = msg('b1', { from: BEN, toRecipients: [ANA, CY, DEE, HIM], ccRecipients: [KIM], receivedDateTime: clock(14, 1) });

test('the line names the message and who it goes to', () => {
  const people = recipients(ben, { all: true, addresses: mine });
  const now = T0;
  assert.strictEqual(replyLine(ben, people, { now }).line,
    "Replying to Ben Carter's email of 14:01 · To: Ben Carter, Ana Silva, +2 · CC: Kim Lee");
  assert.strictEqual(replyLine(ben, people, { now }).title,
    'To: Ben Carter <ben.carter@example.com>, Ana Silva <ana.silva@example.com>, Cy Dunn <cy.dunn@example.com>, '
    + 'Dee Fox <dee.fox@example.com>\nCC: Kim Lee <kim.lee@example.com>');
  const anaNewer = msg('a2', { from: ANA, receivedDateTime: clock(14, 20) });
  assert.strictEqual(replyLine(anaNewer, recipients(anaNewer, { all: true, addresses: mine }), { newer: true, now }).line.split(' · ')[0],
    "Now replying to Ana Silva's newer email of 14:20");
  // no CC, no CC part; a sender with no name shows as the address; Reply is the sender alone
  const bare = msg('c1', { from: person('', 'pat@example.com'), receivedDateTime: clock(14, 5) });
  assert.strictEqual(replyLine(bare, recipients(bare, { all: false, addresses: mine }), { now }).line,
    "Replying to pat@example.com's email of 14:05 · To: pat@example.com");
  // three in CC: two names and +1
  const many = msg('c2', { ccRecipients: [KIM, CY, DEE], receivedDateTime: clock(14, 5) });
  assert.strictEqual(replyLine(many, recipients(many, { all: true, addresses: mine }), { now }).line.split(' · ')[2], 'CC: Kim Lee, Cy Dunn, +1');
});

test('his own email is "your email", on another day with its date', () => {
  const own = msg('o1', { from: HIM, toRecipients: [ANA, BEN], ccRecipients: [], sentDateTime: iso(new Date(2026, 11, 3, 9, 5).getTime()), receivedDateTime: undefined });
  const people = recipients(own, { all: true, addresses: mine });
  assert.strictEqual(replyLine(own, people, { mine: true, now: T0 }).line, 'Replying to your email of Dec 3, 09:05 · To: Ana Silva, Ben Carter');
  assert.strictEqual(replyLine(own, people, { mine: true, newer: true, now: T0 }).line.split(' · ')[0], 'Now replying to your newer email of Dec 3, 09:05');
});

test('Reply goes to Reply-To when there is one; Reply all leaves him out', () => {
  const m = msg('r1', { from: ANA, replyTo: [KIM], toRecipients: [HIM, BEN, KIM], ccRecipients: [CY, HIM] });
  assert.deepStrictEqual(addr(recipients(m, { all: false, addresses: mine }).to), ['kim.lee@example.com']);
  assert.deepStrictEqual(recipients(m, { all: false, addresses: mine }).cc, []);
  const all = recipients(m, { all: true, addresses: mine });
  assert.deepStrictEqual(addr(all.to), ['kim.lee@example.com', 'ben.carter@example.com']);   // once each, Reply-To first
  assert.deepStrictEqual(addr(all.cc), ['cy.dunn@example.com']);
  // no Reply-To: the sender
  const plain = msg('r2', { from: ANA, toRecipients: [HIM, BEN], ccRecipients: [KIM] });
  assert.deepStrictEqual(addr(recipients(plain, { all: false, addresses: mine }).to), ['ana.silva@example.com']);
  const plainAll = recipients(plain, { all: true, addresses: mine });
  assert.deepStrictEqual([addr(plainAll.to), addr(plainAll.cc)], [['ana.silva@example.com', 'ben.carter@example.com'], ['kim.lee@example.com']]);
  // his address in any case, and a copy of him among the Reply-To
  const upper = msg('r3', { from: ANA, toRecipients: [person('Sam', 'SAM.HART@example.com'), BEN] });
  assert.deepStrictEqual(addr(recipients(upper, { all: true, addresses: mine }).to), ['ana.silva@example.com', 'ben.carter@example.com']);
});

test('his own message offers Reply all only', () => {
  const own = msg('o1', { from: HIM, toRecipients: [ANA, BEN], ccRecipients: [KIM], replyTo: [HIM] });
  for (const all of [true, false]) {
    const r = recipients(own, { all, addresses: mine });
    assert.deepStrictEqual([addr(r.to), addr(r.cc)], [['ana.silva@example.com', 'ben.carter@example.com'], ['kim.lee@example.com']]);
  }
});

// ---- the replier

const gerr = (status, message, retryAfterMs) => Object.assign(new Error(message || 'Graph error ' + status), { name: 'GraphError', status, retryAfterMs });
const named = (name, message) => Object.assign(new Error(message || name), { name });

/** A fake mail and a replier with no waiting: its clock moves by what it sleeps. `errors` are what the next replies
 *  throw (null: goes through); `appearAfter { n, text }` makes his reply show on the thread once the replier has slept n
 *  times; `onSleep(n)` runs after each sleep, `onRead(n)` within each look's read; `readAt` is when each look read the
 *  thread, `postedAt` when each POST left, from T0. */
function rig({ errors = [] } = {}) {
  const clock = { t: T0 };
  const mail = { posts: [], sleeps: [], errors, sent: [], readFails: false, reads: 0, hold: null, readAt: [], postedAt: [], onSleep: null, onRead: null };
  mail.reply = async (id, { beforePost, ...o }) => {
    if (beforePost && beforePost() === false) throw named('NotPosted');   // as graph.js does, just before it leaves
    mail.posts.push({ id, ...o }); mail.postedAt.push(clock.t - T0);
    if (mail.hold) await mail.hold;
    const e = mail.errors.shift();
    if (e) throw e;
  };
  mail.thread = async () => {
    mail.reads++; mail.readAt.push(clock.t - T0);
    if (mail.onRead) mail.onRead(mail.reads);
    if (mail.readFails) throw named('Offline');
    return [msg('m1'), ...mail.sent];
  };
  mail.appearAfter = null;
  const sleep = async (ms) => {
    mail.sleeps.push(ms);
    clock.t += ms;
    if (mail.appearAfter && mail.sleeps.length === mail.appearAfter.n) mail.sent.push(sentBy(mail.appearAfter.text));
    if (mail.onSleep) mail.onSleep(mail.sleeps.length);
  };
  const replier = createReplier({ mail, addresses: async () => ['sam.hart@example.com'], now: () => clock.t, sleep });
  return { mail, replier, clock };
}
const sentBy = (text, over = {}) => msg('s' + Math.random(), Object.assign({
  from: HIM, toRecipients: [ANA], sentDateTime: iso(T0 + 1000), receivedDateTime: iso(T0 + 1000), uniqueBody: { content: text } }, over));
const go = (replier, over = {}) => replier.send(Object.assign({ conversationId: 'conv-1', answering: 'm1', all: true, text: 'On it.', onChecking: () => {} }, over));

test("the comment is Teams' textToHtml of the text", async () => {
  const { mail, replier } = rig();
  const text = 'Fine & <b>done</b>\n"Thanks"';
  assert.deepStrictEqual(await go(replier, { text }), { ok: true });
  assert.deepStrictEqual(mail.posts, [{ id: 'm1', all: true, html: textToHtml(text) }]);
  assert.strictEqual(mail.posts[0].html, 'Fine &amp; &lt;b&gt;done&lt;/b&gt;<br>&quot;Thanks&quot;');
  await go(replier, { all: false });
  assert.strictEqual(mail.posts[1].all, false);
});

test('a refusal keeps the text and Send works again', async () => {
  const { mail, replier } = rig({ errors: [gerr(400, 'The message can not be replied to.'), gerr(403, 'Access is denied.'), gerr(404, 'Not found'), null] });
  assert.deepStrictEqual(await go(replier), { ok: false, error: 'Not sent: The message can not be replied to.', retry: false });
  assert.deepStrictEqual(await go(replier), { ok: false, error: "This Microsoft login can't send mail.", retry: false });
  assert.deepStrictEqual(await go(replier), { ok: false, error: 'Not sent: Not found', retry: false });
  assert.deepStrictEqual(await go(replier), { ok: true });
  assert.strictEqual(mail.reads, 0, 'a refusal is certain: nothing is looked for');
  assert.deepStrictEqual(mail.sleeps, []);
});

test('a 429 is tried once more after its Retry-After', async () => {
  let r = rig({ errors: [gerr(429, 'Slow down', 7000), null] });
  assert.deepStrictEqual(await go(r.replier), { ok: true });
  assert.deepStrictEqual(r.mail.sleeps, [7000]);
  assert.strictEqual(r.mail.posts.length, 2);
  r = rig({ errors: [gerr(429, 'Slow down'), null] });
  assert.deepStrictEqual(await go(r.replier), { ok: true });
  assert.deepStrictEqual(r.mail.sleeps, [5000], 'no Retry-After: five seconds');
  // a 429 twice is a refusal, as nothing was taken
  r = rig({ errors: [gerr(429, 'Slow down', 1), gerr(429, 'Still slow')] });
  assert.deepStrictEqual(await go(r.replier), { ok: false, error: 'Not sent: Still slow', retry: false });
  assert.deepStrictEqual([r.mail.posts.length, r.mail.reads], [2, 0]);
});

test('after a 429 it posts again only while the try still owns its attempt; a Retry-After over a minute is busy', async () => {
  // the next attempt is asked for when the wait is over, just before the second POST
  let r = rig({ errors: [gerr(429, 'Slow down', 30000), null] });
  const asked = [];
  assert.deepStrictEqual(await go(r.replier, { again: () => { asked.push(r.clock.t - T0); return true; } }), { ok: true });
  assert.deepStrictEqual(asked, [30000]);
  assert.strictEqual(r.mail.posts.length, 2);
  // another window has its attempt now: no second POST
  r = rig({ errors: [gerr(429, 'Slow down', 30000), null] });
  assert.deepStrictEqual(await go(r.replier, { again: () => false }), { ok: false, lost: true });
  assert.strictEqual(r.mail.posts.length, 1);
  // Microsoft busy for over a minute: Not sent, with the text kept; one POST, and no wait
  r = rig({ errors: [gerr(429, 'Slow down', 61000), null] });
  assert.deepStrictEqual(await go(r.replier), { ok: false, error: 'Not sent: Microsoft is busy. Try again in a minute.', retry: false });
  assert.strictEqual(r.mail.posts.length, 1);
  assert.deepStrictEqual(r.mail.sleeps, []);
  // a minute is waited
  r = rig({ errors: [gerr(429, 'Slow down', 60000), null] });
  assert.deepStrictEqual(await go(r.replier), { ok: true });
  assert.deepStrictEqual(r.mail.sleeps, [60000]);
});

// A 503 can come from a server that never heard how the reply ended, so the reply may have gone: it is looked for as
// after a timeout, and posted once more by itself only when it isn't there at the end of its 2 minutes.
const LOOKS = [0, 15000, 30000, 45000, 60000, 75000, 90000, 105000, 120000];   // when a whole look reads the thread
const later = (ms) => LOOKS.map((t) => t + ms);

test('a reply that Microsoft took, though it answered with a 503, is found on its thread and not posted again', async () => {
  for (const retryAfterMs of [undefined, 1000, 60000, 150000]) {
    const { mail, replier } = rig({ errors: [gerr(503, 'Busy', retryAfterMs), null] });
    mail.appearAfter = { n: 3, text: 'On it.' };
    let checking = 0;
    assert.deepStrictEqual(await go(replier, { onChecking: () => { checking++; } }), { ok: true });
    assert.strictEqual(mail.posts.length, 1, 'one POST, with a Retry-After of ' + retryAfterMs);
    assert.deepStrictEqual([checking, mail.readAt], [1, LOOKS.slice(0, 4)]);
  }
  // one that shows only by the last look, at the end of the 2 minutes
  const { mail, replier } = rig({ errors: [gerr(503, 'Busy', 5000), null] });
  mail.appearAfter = { n: 8, text: 'On it.' };
  assert.deepStrictEqual(await go(replier), { ok: true });
  assert.deepStrictEqual([mail.posts.length, mail.readAt], [1, LOOKS]);
});

test("a reply that isn't on its thread 2 minutes after a 503 is posted once more by itself, as the next attempt", async () => {
  for (const retryAfterMs of [undefined, 5000, 61000, 120000]) {
    const { mail, replier, clock } = rig({ errors: [gerr(503, 'Busy', retryAfterMs), null] });
    const asked = [];
    assert.deepStrictEqual(await go(replier, { again: () => { asked.push([clock.t - T0, mail.posts.length]); return true; } }), { ok: true });
    assert.deepStrictEqual(mail.postedAt, [0, 120000], 'with a Retry-After of ' + retryAfterMs);
    assert.deepStrictEqual(asked, [[120000, 1]], 'the next attempt is asked for just before the second POST');
    assert.deepStrictEqual(mail.readAt, LOOKS);
    assert.deepStrictEqual(mail.sleeps, Array(8).fill(15000), 'its Retry-After is over by then: no wait of its own');
  }
});

test('the POST after a 503 is the last by itself: with no answer it is looked for and Retry is offered; refused, it is a refusal', async () => {
  for (const second of [gerr(503, 'Busy'), named('GraphTimeout'), named('Offline'), gerr(500)]) {
    const { mail, replier } = rig({ errors: [gerr(503, 'Busy'), second, null] });
    let checking = 0;
    assert.deepStrictEqual(await go(replier, { onChecking: () => { checking++; } }), { ok: false, error: 'Not sent', retry: true }, second.name + second.status);
    assert.deepStrictEqual(mail.postedAt, [0, 120000]);
    assert.strictEqual(checking, 2, 'each POST has its own 2 minutes');
    assert.deepStrictEqual(mail.readAt, [...LOOKS, ...later(120000)]);
  }
  for (const [second, answer] of [[gerr(400, 'Too old'), { ok: false, error: 'Not sent: Too old', retry: false }],
    [gerr(429, 'Slow down', 5000), { ok: false, error: 'Not sent: Slow down', retry: false }],
    [named('TokenTimeout'), { ok: false, error: "Not sent: couldn't reach Microsoft. Try again in a minute.", retry: false }],
    [named('NotPosted'), { ok: false, lost: true }]]) {
    const { mail, replier } = rig({ errors: [gerr(503, 'Busy'), second, null] });
    assert.deepStrictEqual(await go(replier), answer);
    assert.deepStrictEqual([mail.posts.length, mail.readAt], [2, LOOKS]);
  }
  // found by the second look: it went
  const { mail, replier } = rig({ errors: [gerr(503, 'Busy'), gerr(503, 'Busy'), null] });
  mail.appearAfter = { n: 10, text: 'On it.' };
  assert.deepStrictEqual(await go(replier), { ok: true });
  assert.strictEqual(mail.posts.length, 2);
});

test('a 503 to the POST after a 429 is looked for too, and nothing more is posted by itself', async () => {
  const { mail, replier } = rig({ errors: [gerr(429, 'Slow down', 7000), gerr(503, 'Busy', 5000), null] });
  assert.deepStrictEqual(await go(replier), { ok: false, error: 'Not sent', retry: true });
  assert.deepStrictEqual(mail.postedAt, [0, 7000]);
  assert.deepStrictEqual(mail.readAt, later(7000));
});

test("after a 503 nothing is posted by itself without a last look that found nothing, or when Microsoft asks for more than the 2 minutes", async () => {
  // no look can read
  let r = rig({ errors: [gerr(503, 'Busy', 5000), null] });
  r.mail.readFails = true;
  assert.deepStrictEqual(await go(r.replier), { ok: false, error: 'Not sent (could not check whether the first try went out)', retry: true });
  assert.deepStrictEqual([r.mail.posts.length, r.mail.readAt], [1, LOOKS]);
  // only the last can't
  r = rig({ errors: [gerr(503, 'Busy', 5000), null] });
  r.mail.onSleep = (n) => { if (n === 8) r.mail.readFails = true; };
  assert.deepStrictEqual(await go(r.replier), { ok: false, error: 'Not sent (could not check whether the first try went out)', retry: true });
  assert.strictEqual(r.mail.posts.length, 1);
  // only the last can: it is what counts
  r = rig({ errors: [gerr(503, 'Busy', 5000), null] });
  r.mail.readFails = true;
  r.mail.onSleep = (n) => { if (n === 8) r.mail.readFails = false; };
  assert.deepStrictEqual(await go(r.replier), { ok: true });
  assert.deepStrictEqual(r.mail.postedAt, [0, 120000]);
  // a wait past the 2 minutes is his to end: Retry is on offer
  r = rig({ errors: [gerr(503, 'Busy', 121000), null] });
  assert.deepStrictEqual(await go(r.replier), { ok: false, error: 'Not sent', retry: true });
  assert.deepStrictEqual([r.mail.posts.length, r.mail.readAt], [1, LOOKS]);
});

test('after a 503 it posts again only while the try still owns its attempt', async () => {
  // another window has its attempt at the end of the 2 minutes
  let r = rig({ errors: [gerr(503, 'Busy', 5000), null] });
  assert.deepStrictEqual(await go(r.replier, { again: () => false }), { ok: false, lost: true });
  assert.deepStrictEqual([r.mail.posts.length, r.mail.readAt], [1, LOOKS]);
  // or already when the 503 came
  r = rig({ errors: [gerr(503, 'Busy', 5000), null] });
  assert.deepStrictEqual(await go(r.replier, { onChecking: () => false }), { ok: false, lost: true });
  assert.deepStrictEqual([r.mail.posts.length, r.mail.reads], [1, 0]);
  // or the record is no longer that reply out while it looks (he signed out, say): the look ends, and nothing is posted
  const cutOff = async (hooks, reads) => {
    r = rig({ errors: [gerr(503, 'Busy', 5000), null] });
    let until = T0 + 120000, asked = 0;
    Object.assign(r.mail, hooks(() => { until = null; }));
    assert.deepStrictEqual(await go(r.replier, { deadline: () => until, again: () => { asked++; return true; } }), { ok: false, lost: true });
    assert.deepStrictEqual([r.mail.posts.length, r.mail.readAt, asked], [1, reads, 0]);
  };
  await cutOff((cut) => ({ onSleep: (n) => { if (n === 2) cut(); } }), LOOKS.slice(0, 2));
  await cutOff((cut) => ({ onRead: (n) => { if (n === 9) cut(); } }), LOOKS);   // as the last look reads
});

test('an unknown outcome looks for the reply every 15 s for up to 2 minutes; found is sent; else Not sent', async () => {
  for (const unknown of [named('GraphTimeout'), named('Offline'), gerr(500), gerr(502), gerr(504), new TypeError('odd')]) {
    const { mail, replier } = rig({ errors: [unknown] });
    let checking = 0;
    assert.deepStrictEqual(await go(replier, { onChecking: () => checking++ }), { ok: false, error: 'Not sent', retry: true }, unknown.name + unknown.status);
    assert.strictEqual(checking, 1, 'Checking whether it went… is said once');
    assert.strictEqual(mail.posts.length, 1, 'nothing is posted again');
    assert.deepStrictEqual(mail.sleeps, Array(8).fill(15000), 'nine looks, 15 s apart, 2 minutes in all');
    assert.strictEqual(mail.reads, 9);
  }
  // found on the way: sent, and the looking stops
  const { mail, replier } = rig({ errors: [named('Offline')] });
  mail.appearAfter = { n: 3, text: 'On it.' };
  assert.deepStrictEqual(await go(replier), { ok: true });
  assert.strictEqual(mail.sleeps.length, 3);
  assert.strictEqual(mail.posts.length, 1);
  // a look that can't read goes on looking; the 2 minutes end with the could-not-check error
  const bad = rig({ errors: [gerr(500)] });
  bad.mail.readFails = true;
  assert.deepStrictEqual(await go(bad.replier), { ok: false, error: 'Not sent (could not check whether the first try went out)', retry: true });
  assert.strictEqual(bad.mail.reads, 9);
  // a look that fails and then reads finds it
  const late = rig({ errors: [gerr(500)] });
  late.mail.readFails = true;
  late.mail.appearAfter = { n: 2, text: 'On it.' };
  const origSleep = late.mail.sleeps.push.bind(late.mail.sleeps);
  late.mail.sleeps.push = (ms) => { const n = origSleep(ms); if (n === 2) late.mail.readFails = false; return n; };
  assert.deepStrictEqual(await go(late.replier), { ok: true });
  // a try whose attempt is another's by the time its outcome turns unknown looks for nothing: its tab follows the record
  const lost = rig({ errors: [gerr(500)] });
  assert.deepStrictEqual(await go(lost.replier, { onChecking: () => false }), { ok: false, lost: true });
  assert.strictEqual(lost.mail.reads, 0);
});

test('lookFor keeps his messages since the try began, with the same text', async () => {
  const { mail, replier } = rig();
  const look = (text = 'On it.') => replier.lookFor({ conversationId: 'conv-1', text, since: T0 });
  assert.strictEqual(await look(), 'notFound');
  mail.sent.push(sentBy('On it.', { from: ANA }));                              // not his
  mail.sent.push(sentBy('On it.', { sentDateTime: iso(T0 - 6000), receivedDateTime: iso(T0 - 6000) }));   // before the try
  mail.sent.push(sentBy('Something else'));
  assert.strictEqual(await look(), 'notFound');
  mail.sent.push(sentBy('On  it.\n', { sentDateTime: iso(T0 - 4000), receivedDateTime: iso(T0 - 4000) }));   // within 5 s: a skewed clock
  assert.strictEqual(await look(), 'found');
  mail.readFails = true;
  assert.strictEqual(await look(), 'failed');
  const down = createReplier({ mail: rig().mail, addresses: async () => { throw named('Offline'); }, now: () => T0, sleep: async () => {} });
  assert.strictEqual(await down.lookFor({ conversationId: 'conv-1', text: 'x', since: T0 }), 'failed');
});

test('lookFor finds a reply whose text came back with its links written the way Graph writes them', async () => {
  const { mail, replier } = rig();
  const look = (text) => replier.lookFor({ conversationId: 'conv-1', text, since: T0 });
  const only = (body) => { mail.sent.length = 0; mail.sent.push(sentBy(body)); };
  // an address he typed, made a link on the way: the address, then the address again in <>
  only('See https://dash.example.com<https://dash.example.com> now');
  assert.strictEqual(await look('See https://dash.example.com now'), 'found');
  assert.strictEqual(await look('See Other https://dash.example.com'), 'notFound');
  // a link on a word: the word, then its address in <>
  only('See Dashboard<https://dash.example.com> now');
  assert.strictEqual(await look('See Dashboard now'), 'found');
  only('one\r\ntwo\r\n\r\nthree');
  assert.strictEqual(await look('one\ntwo\n\nthree'), 'found');
  only('   ');
  assert.strictEqual(await look('anything'), 'notFound', 'an empty body is not every reply');
});

test('lookFor finds a reply that is nothing but an address in <>, and not one of another address', async () => {
  const { mail, replier } = rig();
  const look = (text) => replier.lookFor({ conversationId: 'conv-1', text, since: T0 });
  mail.sent.push(sentBy('<https://dash.example.com/7>\r\n'));
  assert.strictEqual(await look(' <https://dash.example.com/7>'), 'found');
  assert.strictEqual(await look('<https://dash.example.com/8>'), 'notFound');
  assert.strictEqual(await look(' '), 'notFound', 'no message is a blank reply');
});

test("the look takes his message for the reply when it is the reply's text or begins with it, never a shorter one", async () => {
  const { mail, replier } = rig();
  const look = (text) => replier.lookFor({ conversationId: 'conv-1', text, since: T0 });
  const only = (body) => { mail.sent.length = 0; mail.sent.push(sentBy(body)); };
  only('On it.');
  assert.strictEqual(await look('On it.'), 'found');
  only('On it.\r\n\r\n');
  assert.strictEqual(await look('On it.'), 'found');
  // Outlook or a rule adds a signature after the reply, or leaves a line of the quote
  only('On it.\r\n\r\nSam Hart | Ops');
  assert.strictEqual(await look('On it.'), 'found');
  only('On it.\r\n\r\n________________________________\r\nFrom: Ana Silva <ana.silva@example.com>\r\nSent: Friday');
  assert.strictEqual(await look('On it.'), 'found');
  // a shorter message of his that the reply begins with is another message: the reply is not taken for sent
  only('Thanks');
  assert.strictEqual(await look('Thanks, restarting the job now'), 'notFound');
  only('OK');
  assert.strictEqual(await look('OK, on it'), 'notFound');
});

test("a look goes on until the record's deadline, its last look at the deadline, and a later deadline extends it", async () => {
  const { mail, replier, clock } = rig();
  let until = T0 + 50000;
  const look = () => replier.lookUntil({ conversationId: 'conv-1', text: 'On it.', since: T0 }, () => until);
  assert.strictEqual(await look(), 'notFound');
  assert.deepStrictEqual(mail.readAt, [0, 15000, 30000, 45000, 50000], 'the last look is at the deadline');
  // the attempt turned unclear 30 s in: its 2 minutes begin again, and the look goes on to their end
  const again = (deadline, onSleep) => { mail.readAt.length = 0; mail.sleeps.length = 0; clock.t = T0; until = deadline; mail.onSleep = onSleep; };
  again(T0 + 120000, (n) => { if (n === 2) until = T0 + 30000 + 120000; });
  assert.strictEqual(await look(), 'notFound');
  assert.deepStrictEqual(mail.readAt, [0, 15000, 30000, 45000, 60000, 75000, 90000, 105000, 120000, 135000, 150000]);
  // the record is no longer that reply out: it looks no more, and says that it left, not that the reply isn't there
  again(T0 + 120000, (n) => { if (n === 1) until = null; });
  assert.strictEqual(await look(), 'left');
  assert.deepStrictEqual(mail.readAt, [0]);
  again(T0 + 120000, null);
  mail.onRead = () => { until = null; };          // or it becomes so while it reads, and the read finds nothing
  assert.strictEqual(await look(), 'left');
  assert.deepStrictEqual(mail.readAt, [0]);
  mail.onRead = null;
  again(null, null);
  assert.strictEqual(await look(), 'left');
  assert.deepStrictEqual(mail.readAt, [], 'nor does it look at all when it was so before');
  // found on the way: it stops there
  again(T0 + 120000, (n) => { if (n === 2) mail.sent.push(sentBy('On it.')); });
  assert.strictEqual(await look(), 'found');
  assert.deepStrictEqual(mail.readAt, [0, 15000, 30000]);
});

test('only a look begun at the deadline or after it ends the looking: one begun before, however late its answer, is followed by another', async () => {
  const { mail, replier, clock } = rig();
  const look = () => replier.lookUntil({ conversationId: 'conv-1', text: 'On it.', since: T0 }, () => T0 + 50000);
  mail.onRead = (n) => { if (n === 4) clock.t += 10000; };   // the read begun at 45 s is answered at 55 s
  assert.strictEqual(await look(), 'notFound');
  assert.deepStrictEqual(mail.readAt, [0, 15000, 30000, 45000, 55000]);
  // that other one finds a reply which showed meanwhile
  clock.t = T0; mail.readAt.length = 0; mail.reads = 0;
  mail.onRead = (n) => { if (n === 4) clock.t += 10000; else if (n === 5) mail.sent.push(sentBy('On it.')); };
  assert.strictEqual(await look(), 'found');
  assert.deepStrictEqual(mail.readAt, [0, 15000, 30000, 45000, 55000]);
});

// Microsoft's time is told by its answers (serverClock.js), so a look's own answer can put right a clock moved just
// before it. What the clock said as that look began is then no longer to be gone by.
test("a clock moved just before a look, and put right by its answer, neither ends the looking early nor makes it last", async () => {
  let r = rig();
  const look = () => r.replier.lookUntil({ conversationId: 'conv-1', text: 'On it.', since: T0 }, () => T0 + 50000);
  r.mail.onSleep = (n) => { if (n === 1) r.clock.t += 10 * MIN; };   // on from 15 s in
  r.mail.onRead = (n) => { if (n === 2) r.clock.t -= 10 * MIN; };
  assert.strictEqual(await look(), 'notFound');
  assert.deepStrictEqual(r.mail.readAt, [0, 10 * MIN + 15000, 30000, 45000, 50000], 'the look at 15 s is not the last');
  r = rig();
  r.mail.onSleep = (n) => { if (n === 4) r.clock.t -= 10 * MIN; };   // back as the last look is due
  r.mail.onRead = (n) => { if (n === 5) r.clock.t += 10 * MIN; };
  assert.strictEqual(await look(), 'notFound');
  assert.deepStrictEqual(r.mail.readAt, [0, 15000, 30000, 45000, 50000 - 10 * MIN, 50000], 'one more at once');
});

test('a sign-in that is needed posted nothing, and says so in its own words', async () => {
  const { mail, replier } = rig({ errors: [named('SignInNeeded', 'Sign in to Teams')] });
  assert.deepStrictEqual(await go(replier), { ok: false, error: 'Not sent: sign in to Microsoft again.', retry: false });
  assert.strictEqual(mail.reads, 0);
});

test('no token in time posted nothing: Not sent, in its own words; a POST its try no longer owns is lost, with no word', async () => {
  let r = rig({ errors: [named('TokenTimeout')] });
  assert.deepStrictEqual(await go(r.replier), { ok: false, error: "Not sent: couldn't reach Microsoft. Try again in a minute.", retry: false });
  assert.strictEqual(r.mail.reads, 0, 'nothing is looked for');
  r = rig();
  let checking = 0;
  assert.deepStrictEqual(await go(r.replier, { beforePost: () => false, onChecking: () => checking++ }), { ok: false, lost: true });
  assert.deepStrictEqual([r.mail.posts.length, r.mail.reads, checking], [0, 0, 0]);
});

// ---- the tab: the pending reply, a Retry, a reload, two windows

const UNCLEAR = 'Not sent: an earlier reply on this thread is still unclear.';
const COULD_NOT = 'Not sent (could not check whether the first try went out)';
const never = () => new Promise(() => {});
const noWatch = () => ({ close() {}, on() {} });

/** One window: Threads over a given store and mail; `live` false is a window before its store and sign-in are there. */
function windowOn({ dir, mail, sleep, clock, live = true }) {
  const store = createStore({ dir, now: () => clock.t, watch: noWatch });
  const w = { store, mail, clock, live, cleared: 0, logs: [] };
  const sign = { mail, addresses: async () => ['sam.hart@example.com'] };
  w.threads = new Threads({
    extensionUri: MEDIA, now: () => clock.t, store: () => (w.live ? store : null), sleep, signIn: () => (w.live ? sign : null),
    onCleared: () => { w.cleared++; }, log: (l) => w.logs.push(String(l)),
  });
  w.panel = () => ui.panels.filter((p) => p.viewType === 'pigeon.thread').pop();
  return w;
}
function world({ dir = tmp(), messages, live = true } = {}) {
  ui.panels.length = 0; ui.opened = []; ui.out = [];
  const clock = { t: T0 };
  const mail = { messages: messages || [msg('m1', { ccRecipients: [KIM] })], posts: [], errors: [], sleeps: [], readFails: false, headerReads: [], hold: null, reads: 0 };
  mail.thread = async () => { mail.reads++; if (mail.readFails) throw named('Offline'); return mail.messages; };
  mail.threadOf = (id) => mail.thread(id).then((messages) => ({ messages, older: false }));
  mail.headers = async (id) => { mail.headerReads.push(id); return []; };
  mail.reply = async (id, { beforePost, ...o }) => {
    if (beforePost && beforePost() === false) throw named('NotPosted');   // as graph.js does, just before it leaves
    mail.posts.push({ id, ...o });
    if (mail.hold) await mail.hold;
    const e = mail.errors.shift();
    if (e) throw e;
  };
  // the clock moves by what is slept: a look goes on until the record's deadline, as the clock says it
  mail.sleep = async (ms) => { mail.sleeps.push(ms); clock.t += ms; if (mail.onSleep) mail.onSleep(mail.sleeps.length); };
  const attach = (w) => {
    w.open = async () => { w.threads.open('conv-1'); w.panel().webview._receive({ type: 'ready' }); await settle(); return w.panel(); };
    // another window on the same folder, the same mailbox and the same clock
    w.second = () => attach(windowOn({ dir, mail, sleep: mail.sleep, clock }));
    return w;
  };
  return attach(windowOn({ dir, mail, sleep: mail.sleep, clock, live }));
}
const posted = (panel, type) => panel.webview.posted.filter((m) => m.type === type);
const lastPost = (panel) => panel.webview.posted[panel.webview.posted.length - 1];
/** The last word about the reply: a tab that opens follows a reply out while its first read is still under way. */
const lastWord = (panel) => [...panel.webview.posted].reverse().find((m) => m.type !== 'thread');
const SEND ={ type: 'send', text: 'On it.', all: true, answering: 'm1', pendingId: 'p1' };
const press = async (panel, m) => { panel.webview._receive(m); await settle(); };
const counting = (id, over = {}) => Object.assign({ id, conversationId: 'conv-1', receivedDateTime: iso(T0 - 30 * MIN), from: { name: 'Ana Silva', address: 'ana.silva@example.com' },
  subject: 'Nightly job failed', preview: 'x', webLink: 'https://example.com/m/' + id, state: 'counting' }, over);
const appears = (w, text) => { w.mail.messages = [...w.mail.messages, sentBy(text)]; };
const pendingRecord = (over = {}) => Object.assign({ conversationId: 'conv-1', text: 'On it.', all: true, answering: 'm1', pendingId: 'p1', attempt: 1, startedAt: T0, triedAt: T0 }, over);
/** Writes the thread's reply record as another window would, under its lock. */
const setRecord = (w, record) => assert.ok(w.store.update('conv-1', () => record).ok);
const retryAt = (pendingId, attempt = 1) => ({ type: 'retry', pendingId, attempt });
/** A window whose reply ended unclear (the POST timed out and the reply was not found): Retry is on offer. */
async function unclear() {
  const w = world();
  const panel = await w.open();
  w.mail.errors.push(named('Offline'));
  await press(panel, SEND);
  assert.strictEqual(lastPost(panel).retry, true);
  return { w, panel };
}

test('the page is given the reply: the target, the line with and without the switch, and whether it is newer', async () => {
  const w = world();
  const panel = await w.open();
  assert.deepStrictEqual(posted(panel, 'thread')[0].reply, {
    answering: 'm1', newer: false,
    all: { line: "Replying to Ana Silva's email of 13:30 · To: Ana Silva · CC: Kim Lee", title: 'To: Ana Silva <ana.silva@example.com>\nCC: Kim Lee <kim.lee@example.com>' },
    one: { line: "Replying to Ana Silva's email of 13:30 · To: Ana Silva", title: 'To: Ana Silva <ana.silva@example.com>' },
  });
  // an alerting system's email on top changes nothing; its headers are not read twice
  w.mail.messages = [...w.mail.messages, msg('m2', { from: ALERTS, receivedDateTime: iso(T0 - 5 * MIN) })];
  await w.threads.refresh(); await w.threads.refresh();
  assert.strictEqual(lastPost(panel).reply.answering, 'm1');
  assert.deepStrictEqual(w.mail.headerReads, ['m1'], 'read once for all the reads');
  // his own email as the answer: Reply all only, and it is never "newer"
  w.mail.messages = [...w.mail.messages, msg('m3', { from: HIM, toRecipients: [ANA], ccRecipients: [], receivedDateTime: iso(T0 - 2 * MIN) })];
  await w.threads.refresh();
  const r = lastPost(panel).reply;
  assert.strictEqual(r.answering, 'm3');
  assert.strictEqual(r.one, null);
  assert.strictEqual(r.newer, false);
  assert.strictEqual(r.all.line, 'Replying to your email of 13:58 · To: Ana Silva');
  // nothing from a person left: no reply, and Open in Outlook is what the page offers
  w.mail.messages = [msg('m9', { from: ALERTS })];
  await w.threads.refresh();
  assert.strictEqual(lastPost(panel).reply, null);
});

test('a newer email from a person changes the line before Send, and says so', async () => {
  const w = world();
  const panel = await w.open();
  assert.strictEqual(lastPost(panel).reply.newer, false);
  w.mail.messages = [...w.mail.messages, msg('m2', { from: KIM, toRecipients: [HIM, ANA], receivedDateTime: clock(14, 20) })];
  await w.threads.refresh();
  const r = lastPost(panel).reply;
  assert.strictEqual(r.answering, 'm2');
  assert.strictEqual(r.newer, true);
  assert.strictEqual(r.all.line.split(' · ')[0], "Now replying to Kim Lee's newer email of 14:20");
  assert.strictEqual(r.one.line.split(' · ')[0], "Now replying to Kim Lee's newer email of 14:20");
  // an automated email does not
  w.mail.messages = [msg('m1'), msg('m5', { from: ALERTS, receivedDateTime: clock(14, 30) })];
  await w.threads.refresh();
  assert.deepStrictEqual([lastPost(panel).reply.answering, lastPost(panel).reply.newer], ['m1', false]);
  // Send answers the target the page showed, even when a newer one has come since
  w.mail.messages = [msg('m1'), msg('m2', { from: KIM, receivedDateTime: clock(14, 20) })];
  await press(panel, Object.assign({}, SEND, { answering: 'm1' }));
  assert.strictEqual(w.mail.posts[0].id, 'm1');
});

test('after a reply from the box, the next read does not call the target newer', async () => {
  const w = world();
  const panel = await w.open();
  await press(panel, SEND);
  assert.strictEqual(lastPost(panel).type, 'sent');
  // the reply shows on the thread at the next read: it is his own email, the new target
  w.mail.messages = [...w.mail.messages, msg('m2', { from: HIM, toRecipients: [ANA], ccRecipients: [KIM], receivedDateTime: iso(T0 + MIN) })];
  await w.threads.refresh();
  const r = lastPost(panel).reply;
  assert.strictEqual(r.answering, 'm2');
  assert.strictEqual(r.newer, false);
  assert.strictEqual(r.all.line.split(' · ')[0], 'Replying to your email of 14:01');
});

test('sent: the box empties and the thread stops counting at once', async () => {
  const w = world();
  w.store.put(counting('m1'));
  const panel = await w.open();
  assert.strictEqual(lastPost(panel).counting, true);
  let during = null;
  const origReply = w.mail.reply;
  w.mail.reply = async (id, o) => { during = w.store.pending('conv-1'); return origReply(id, o); };
  await press(panel, SEND);
  // the pending reply was in the store before the POST went
  assert.deepStrictEqual(during, pendingRecord());
  assert.deepStrictEqual(w.mail.posts, [{ id: 'm1', all: true, html: 'On it.' }]);
  assert.deepStrictEqual(posted(panel, 'sent'), [{ type: 'sent', pendingId: 'p1', answers: 'p1', text: 'On it.' }]);
  // its outcome stays in the shared record for the other windows, for 10 minutes
  assert.deepStrictEqual(w.store.pending('conv-1'), pendingRecord({ settled: 'sent', settledAt: T0 }));
  w.clock.t = T0 + 10 * MIN + 1;
  assert.strictEqual(w.store.pending('conv-1'), null);
  assert.deepStrictEqual(w.store.emails().map((r) => r.state), ['cleared']);
  assert.strictEqual(lastPost(panel).type, 'sent');
  assert.strictEqual(w.cleared, 1);
  assert.strictEqual(w.mail.reads, 1);
  assert.strictEqual(posted(panel, 'thread').pop().counting, false, 'told before the next read');
});

test('a late "found" clears what counted before the reply and leaves a later email counting', async () => {
  const w = world();
  w.store.put(counting('m1'));
  w.store.put(counting('m9', { receivedDateTime: iso(T0 + 54 * MIN) }));
  const panel = await w.open();
  w.mail.errors.push(named('Offline'));
  w.mail.onSleep = (n) => { if (n === 3) appears(w, 'On it.'); };
  await press(panel, SEND);
  assert.strictEqual(lastPost(panel).type, 'sent');
  assert.deepStrictEqual(w.store.emails().map((r) => [r.id, r.state]).sort(), [['m1', 'cleared'], ['m9', 'counting']]);
  assert.strictEqual(lastPost(panel).type, 'sent');
});

test('a refusal tells the page why, keeps the text, and Send works again', async () => {
  const w = world();
  const panel = await w.open();
  w.mail.errors.push(gerr(400, 'The message is too old.'), gerr(403, 'Denied'), named('SignInNeeded', 'Sign in to Teams'), null);
  await press(panel, SEND);
  assert.deepStrictEqual(lastPost(panel), { type: 'failed', error: 'Not sent: The message is too old.', retry: false, pendingId: 'p1', answers: 'p1', text: 'On it.' });
  assert.strictEqual(w.store.pending('conv-1').settled, 'refused');
  await press(panel, Object.assign({}, SEND, { pendingId: 'p2' }));
  assert.strictEqual(lastPost(panel).error, "This Microsoft login can't send mail.");
  await press(panel, Object.assign({}, SEND, { pendingId: 'p3' }));
  assert.strictEqual(lastPost(panel).error, 'Not sent: sign in to Microsoft again.');
  await press(panel, Object.assign({}, SEND, { pendingId: 'p4' }));
  assert.strictEqual(lastPost(panel).type, 'sent');
  assert.strictEqual(w.mail.posts.length, 4);
});

test('text that is blank, or a reply with no target, is not sent; the same press twice is one', async () => {
  const w = world();
  const panel = await w.open();
  for (const bad of [{ text: '' }, { text: '  \n ' }, { text: 5 }, { answering: undefined }, { answering: 3 }, { all: 'yes' }]) {
    panel.webview._receive(Object.assign({}, SEND, bad));
  }
  await settle();
  assert.deepStrictEqual(w.mail.posts, []);
  assert.strictEqual(w.store.pending('conv-1'), null);
  w.mail.hold = never();
  await press(panel, SEND);
  const n = panel.webview.posted.length;
  await press(panel, SEND);   // the same press again: nothing more
  assert.strictEqual(w.mail.posts.length, 1);
  assert.strictEqual(panel.webview.posted.length, n);
  // another reply while this one is out is answered, and not sent
  await press(panel, Object.assign({}, SEND, { pendingId: 'p2', text: 'Another' }));
  assert.strictEqual(w.mail.posts.length, 1);
  assert.deepStrictEqual(lastPost(panel), { type: 'failed', error: UNCLEAR, retry: false, pendingId: 'p2', answers: 'p2', text: 'Another' });
});

test('a Send to an email that is no longer in the thread posts nothing, and says so with the text kept', async () => {
  const w = world({ messages: [msg('m1'), msg('m2', { receivedDateTime: iso(T0 - 10 * MIN) })] });
  const panel = await w.open();
  // m2 was deleted in Outlook: the next read no longer has it, and the page pressed Send on what it showed before
  w.mail.messages = [msg('m1')];
  await w.threads.refresh();
  await press(panel, Object.assign({}, SEND, { answering: 'm2' }));
  assert.deepStrictEqual(w.mail.posts, []);
  assert.strictEqual(w.store.pending('conv-1'), null, 'nothing on record');
  assert.deepStrictEqual(lastPost(panel), {
    type: 'failed', error: 'Not sent: that email is no longer in this thread.', retry: false, pendingId: 'p1', answers: 'p1', text: 'On it.',
  });
});

test('a Send to an email deleted since the page showed it posts nothing, and says so with the text kept', async () => {
  const w = world({ messages: [msg('m1'), msg('m2', { receivedDateTime: iso(T0 - 10 * MIN) })] });
  const panel = await w.open();
  w.mail.messages = [msg('m1'), msg('m2', { receivedDateTime: iso(T0 - 10 * MIN), folder: 'deleted' })];
  await w.threads.refresh();
  await press(panel, Object.assign({}, SEND, { answering: 'm2' }));
  assert.deepStrictEqual(w.mail.posts, []);
  assert.strictEqual(w.store.pending('conv-1'), null, 'nothing on record');
  assert.deepStrictEqual(lastPost(panel), {
    type: 'failed', error: 'Not sent: that email was deleted.', retry: false, pendingId: 'p1', answers: 'p1', text: 'On it.',
  });
});

test('an own message is answered with Reply all even if the page asked for Reply', async () => {
  const w = world({ messages: [msg('m1'), msg('m2', { from: HIM, toRecipients: [ANA] })] });
  const panel = await w.open();
  await press(panel, Object.assign({}, SEND, { answering: 'm2', all: false }));
  assert.deepStrictEqual(w.mail.posts, [{ id: 'm2', all: true, html: 'On it.' }]);
});

test('an unknown outcome: it is looked for, and the pending reply stays for a Retry', async () => {
  const { w, panel } = await unclear();
  assert.deepStrictEqual(posted(panel, 'checking'), [{ type: 'checking', pendingId: 'p1', answers: 'p1', text: 'On it.', attempt: 1, startedAt: T0 }]);
  assert.deepStrictEqual(lastPost(panel), { type: 'failed', error: 'Not sent', retry: true, pendingId: 'p1', answers: 'p1', text: 'On it.', attempt: 1, startedAt: T0 });
  assert.deepStrictEqual(w.mail.sleeps, Array(8).fill(15000));
  assert.deepStrictEqual(w.store.pending('conv-1'), pendingRecord());
  assert.strictEqual(w.cleared, 0);
});

test('a Retry answers only the reply and attempt it names, looks first, and sends nothing if it cannot look', async () => {
  const { w, panel } = await unclear();
  // another id: answered, and nothing else changes
  await press(panel, retryAt('other'));
  assert.deepStrictEqual(lastPost(panel), { type: 'failed', error: 'Not sent', retry: false, pendingId: 'other', answers: 'other', text: '' });
  assert.strictEqual(w.mail.posts.length, 1);
  // a Retry with no attempt is no Retry
  await press(panel, { type: 'retry', pendingId: 'p1' });
  assert.strictEqual(w.mail.posts.length, 1);
  assert.strictEqual(lastPost(panel).pendingId, 'other');
  // it can't look: nothing sent, the record is as it was, and Retry is on offer again
  w.mail.readFails = true;
  await press(panel, retryAt('p1'));
  assert.deepStrictEqual(lastPost(panel), { type: 'failed', error: COULD_NOT, retry: true, pendingId: 'p1', answers: 'p1', text: 'On it.', attempt: 1, startedAt: T0 });
  assert.deepStrictEqual(w.store.pending('conv-1'), pendingRecord());
  assert.strictEqual(w.mail.posts.length, 1);
  // it can look and does not find it: the next attempt, to the same message with the same text
  w.mail.readFails = false;
  await press(panel, retryAt('p1'));
  assert.strictEqual(lastPost(panel).type, 'sent');
  assert.deepStrictEqual(w.mail.posts, [{ id: 'm1', all: true, html: 'On it.' }, { id: 'm1', all: true, html: 'On it.' }]);
  assert.deepStrictEqual(w.store.pending('conv-1'), pendingRecord({ attempt: 2, triedAt: T0 + 2 * MIN, settled: 'sent', settledAt: T0 + 2 * MIN }));
  // the attempt it was offered for is over: that Retry follows the record, and posts nothing
  await press(panel, retryAt('p1'));
  assert.deepStrictEqual(lastPost(panel), { type: 'sent', pendingId: 'p1', answers: 'p1', text: 'On it.' });
  assert.strictEqual(w.mail.posts.length, 2);
});

test('a reply out when the window reloads is looked for before Send is offered again', async () => {
  const dir = tmp();
  const first = world({ dir });
  setRecord(first, pendingRecord());
  first.store.put(counting('m1'));
  // found: sent, nothing posted, the thread stops counting
  appears(first, 'On it.');
  let panel = await first.open();
  assert.deepStrictEqual(posted(panel, 'checking'), [{ type: 'checking', pendingId: 'p1', text: 'On it.', attempt: 1, startedAt: T0 }]);
  assert.deepStrictEqual(lastWord(panel), { type: 'sent', pendingId: 'p1', text: 'On it.' });
  assert.deepStrictEqual(first.mail.posts, []);
  assert.strictEqual(first.store.pending('conv-1').settled, 'sent');
  assert.deepStrictEqual(first.store.emails().map((r) => r.state), ['cleared']);
  // not found: the box holds its text with Retry (it looked for the rest of the 2 minutes first)
  const lost = world({ dir });
  setRecord(lost, pendingRecord({ pendingId: 'p2' }));
  panel = await lost.open();
  assert.deepStrictEqual(lastPost(panel), { type: 'failed', error: 'Not sent', retry: true, pendingId: 'p2', text: 'On it.', attempt: 1, startedAt: T0 });
  assert.deepStrictEqual(lost.mail.posts, []);
  assert.deepStrictEqual(lost.mail.sleeps, Array(8).fill(15000));
  // can't look: the could-not-check error with Retry
  const blind = world({ dir });
  blind.mail.readFails = true;
  panel = await blind.open();
  assert.strictEqual(lastPost(panel).error, COULD_NOT);
  assert.strictEqual(lastPost(panel).retry, true);
  assert.deepStrictEqual(blind.mail.posts, []);
  // a reply whose try began a minute ago is looked for only for the minute that remains, the last look at its end
  const recent = world({ dir });
  setRecord(recent, pendingRecord({ startedAt: T0 - 5 * MIN, triedAt: T0 - 60000, pendingId: 'p3' }));
  await recent.open();
  assert.deepStrictEqual(recent.mail.sleeps, Array(4).fill(15000));
});

test('a tab whose page is ready before the store and the sign-in are there looks before it offers Send', async () => {
  const w = world({ live: false });
  setRecord(w, pendingRecord());
  appears(w, 'On it.');
  const panel = await w.open();
  assert.deepStrictEqual(posted(panel, 'checking'), []);
  w.live = true;
  await w.threads.refresh(); await settle();
  const types = panel.webview.posted.map((m) => m.type);
  assert.ok(types.indexOf('checking') >= 0 && types.indexOf('checking') < types.indexOf('thread'), 'it is looked for before the thread is offered: ' + types);
  assert.strictEqual(lastPost(panel).type, 'sent');
  assert.deepStrictEqual(w.mail.posts, []);
});

test('Send with the text of a reply that is out looks for it and posts nothing', async () => {
  const w = world();
  const panel = await w.open();
  setRecord(w, pendingRecord({ pendingId: 'theirs' }));   // another window's, a moment ago
  await press(panel, SEND);
  assert.deepStrictEqual(w.mail.posts, []);
  assert.deepStrictEqual(lastPost(panel), { type: 'failed', error: 'Not sent', retry: true, pendingId: 'theirs', answers: 'p1', text: 'On it.', attempt: 1, startedAt: T0 });
});

test("another window's reply is out and this box holds other text: that reply is looked for, never reported as this one", async () => {
  const sendB = { type: 'send', text: 'B text', all: true, answering: 'm1', pendingId: 'b1' };
  const their = (over) => pendingRecord(Object.assign({ text: 'A text', pendingId: 'a1', startedAt: T0 - 30000, triedAt: T0 - 30000 }, over));
  // not there yet, and within its 2 minutes: nothing is sent, the text is kept, and it says why
  let w = world();
  let panel = await w.open();
  setRecord(w, their());
  await press(panel, sendB);
  assert.deepStrictEqual(w.mail.posts, []);
  assert.deepStrictEqual(lastPost(panel), { type: 'failed', error: UNCLEAR, retry: false, pendingId: 'b1', answers: 'b1', text: 'B text' });
  assert.strictEqual(w.store.pending('conv-1').pendingId, 'a1', 'theirs is still the one on record');
  // it is there: it is settled as sent, and this one goes, once, with its own pending
  w = world();
  w.store.put(counting('m1'));
  panel = await w.open();
  setRecord(w, their());
  appears(w, 'A text');
  await press(panel, sendB);
  assert.deepStrictEqual(w.mail.posts, [{ id: 'm1', all: true, html: 'B text' }]);
  assert.deepStrictEqual(lastPost(panel), { type: 'sent', pendingId: 'b1', answers: 'b1', text: 'B text' });
  assert.strictEqual(w.store.pending('conv-1').pendingId, 'b1');
  assert.deepStrictEqual(w.store.emails().map((r) => r.state), ['cleared']);
  // it is not there and its 2 minutes are over: it counts as not sent, and this one takes over
  w = world();
  panel = await w.open();
  setRecord(w, their({ startedAt: T0 - 5 * MIN, triedAt: T0 - 3 * MIN }));
  await press(panel, sendB);
  assert.deepStrictEqual(w.mail.posts, [{ id: 'm1', all: true, html: 'B text' }]);
  assert.strictEqual(lastPost(panel).type, 'sent');
  // its 2 minutes are over only by the time the look is: the look began within them, so nothing is sent
  w = world();
  panel = await w.open();
  setRecord(w, their({ startedAt: T0 - 5 * MIN, triedAt: T0 - 2 * MIN + 1 }));
  const thread = w.mail.thread;
  w.mail.thread = async (id) => { w.clock.t += 5000; return thread(id); };   // a slow read
  await press(panel, sendB);
  assert.deepStrictEqual(w.mail.posts, []);
  assert.strictEqual(lastPost(panel).error, UNCLEAR);
  // it can't be looked for: nothing is sent either
  w = world();
  panel = await w.open();
  setRecord(w, their({ startedAt: T0 - 5 * MIN, triedAt: T0 - 3 * MIN }));
  w.mail.readFails = true;
  await press(panel, sendB);
  assert.deepStrictEqual(w.mail.posts, []);
  assert.strictEqual(lastPost(panel).error, UNCLEAR);
});

test('a reply is never posted twice for one Send: an unknown outcome, a Retry that finds it, a reload that finds it', async () => {
  const dir = tmp();
  const w = world({ dir });
  const panel = await w.open();
  // the first try ends unknown: Microsoft holds it, so it is not in Sent Items for the whole 2 minutes
  w.mail.errors.push(named('Offline'));
  await press(panel, SEND);
  assert.strictEqual(lastPost(panel).retry, true);
  assert.strictEqual(w.mail.posts.length, 1);
  // the window reloads: the new tab looks, and does not find it yet; its Retry is on offer, not Send
  const reloaded = w.second();
  await reloaded.open();
  assert.strictEqual(lastWord(reloaded.panel()).retry, true);
  assert.strictEqual(w.mail.posts.length, 1);
  // now it has reached Sent Items: the Retry finds it and posts nothing
  appears(w, 'On it.');
  await press(reloaded.panel(), retryAt('p1'));
  assert.strictEqual(lastWord(reloaded.panel()).type, 'sent');
  assert.strictEqual(w.mail.posts.length, 1);
  // a tab opened after that finds the reply settled, and offers Send: one reply, one post, in all
  const again = w.second();
  await again.open();
  assert.strictEqual(posted(again.panel(), 'checking').length, 0);
  assert.strictEqual(w.mail.posts.length, 1);
});

test('a window that reloads while the reply is still being sent does not send it again', async () => {
  const dir = tmp();
  const w = world({ dir });
  const panel = await w.open();
  w.mail.hold = never();   // the POST is out and has not answered
  await press(panel, SEND);
  assert.strictEqual(w.mail.posts.length, 1);
  assert.ok(w.store.pending('conv-1'), 'the pending reply is in the folder before the answer');
  // the window reloads: a new Threads over the same folder; Microsoft took the reply meanwhile
  appears(w, 'On it.');
  const next = w.second();
  await next.open();
  assert.strictEqual(lastWord(next.panel()).type, 'sent');
  assert.strictEqual(w.mail.posts.length, 1);
  assert.strictEqual(next.store.pending('conv-1').settled, 'sent');
});

test('two windows pressing Retry on one reply post it once', async () => {
  const { w, panel } = await unclear();
  const other = w.second();
  const panel2 = await other.open();   // its tab looks, and offers the same Retry
  assert.deepStrictEqual([lastWord(panel2).type, lastWord(panel2).retry, lastWord(panel2).pendingId, lastWord(panel2).attempt], ['failed', true, 'p1', 1]);
  w.mail.hold = never();   // the first Retry's POST is out
  await press(panel, retryAt('p1'));
  assert.strictEqual(w.mail.posts.length, 2);
  await press(panel2, retryAt('p1'));
  assert.strictEqual(w.mail.posts.length, 2, 'the second window looked and posted nothing');
  assert.strictEqual(lastWord(panel2).type, 'failed');
  assert.strictEqual(lastWord(panel2).retry, true);
  assert.deepStrictEqual([lastWord(panel2).pendingId, lastWord(panel2).attempt], ['p1', 2], 'its Retry is now for the attempt that is out');
});

test('a window that reloads while a Retry is posting looks for the whole 2 minutes before it offers Retry', async () => {
  const { w, panel } = await unclear();
  w.clock.t = T0 + 5 * MIN;
  w.mail.hold = never();
  await press(panel, retryAt('p1'));
  assert.strictEqual(w.mail.posts.length, 2);
  const before = w.mail.sleeps.length;
  const reloaded = w.second();
  const panel2 = await reloaded.open();
  assert.strictEqual(w.mail.sleeps.length - before, 8, 'a try that began now has its 2 minutes');
  assert.strictEqual(w.mail.posts.length, 2);
  assert.strictEqual(lastWord(panel2).retry, true);
});

test('a Retry for a reply that another window settled, or whose record is gone or taken, is answered', async () => {
  const stored = (w) => w.store.pending('conv-1');
  let { w, panel } = await unclear();
  setRecord(w, Object.assign({}, stored(w), { settled: 'sent', settledAt: T0 }));
  await press(panel, retryAt('p1'));
  assert.deepStrictEqual(lastPost(panel), { type: 'sent', pendingId: 'p1', answers: 'p1', text: 'On it.' });
  assert.strictEqual(w.mail.posts.length, 1);
  ({ w, panel } = await unclear());
  setRecord(w, Object.assign({}, stored(w), { settled: 'refused', settledAt: T0, error: 'Not sent: Denied' }));
  await press(panel, retryAt('p1'));
  assert.deepStrictEqual(lastPost(panel), { type: 'failed', error: 'Not sent: Denied', retry: false, pendingId: 'p1', answers: 'p1', text: 'On it.' });
  // gone: looked for since it began; found is sent
  ({ w, panel } = await unclear());
  setRecord(w, null);
  appears(w, 'On it.');
  await press(panel, retryAt('p1'));
  assert.deepStrictEqual(lastPost(panel), { type: 'sent', pendingId: 'p1', answers: 'p1', text: 'On it.' });
  assert.strictEqual(w.mail.posts.length, 1);
  // gone, and not there: it is a Send of that text, once
  ({ w, panel } = await unclear());
  setRecord(w, null);
  await press(panel, retryAt('p1'));
  assert.deepStrictEqual(lastPost(panel), { type: 'sent', pendingId: 'p1', answers: 'p1', text: 'On it.' });
  assert.strictEqual(w.mail.posts.length, 2);
  // gone, and it can't look: Retry stays on offer, and nothing is sent
  ({ w, panel } = await unclear());
  setRecord(w, null);
  w.mail.readFails = true;
  await press(panel, retryAt('p1'));
  assert.deepStrictEqual([lastPost(panel).error, lastPost(panel).retry], [COULD_NOT, true]);
  assert.strictEqual(w.mail.posts.length, 1);
  // another reply has taken the record, and is out: as a Send of other text, it waits for that one
  ({ w, panel } = await unclear());
  setRecord(w, pendingRecord({ pendingId: 'z', text: 'Something else', triedAt: w.clock.t }));
  await press(panel, retryAt('p1'));
  assert.deepStrictEqual(lastPost(panel), { type: 'failed', error: UNCLEAR, retry: false, pendingId: 'p1', answers: 'p1', text: 'On it.' });
  assert.strictEqual(w.mail.posts.length, 1);
});

test('a tab of another window learns how the reply ended, and not before', async () => {
  let { w, panel } = await unclear();
  const n = panel.webview.posted.length;
  w.threads.recount();
  assert.strictEqual(panel.webview.posted.length, n, 'the pending is still there: nothing to say');
  setRecord(w, Object.assign({}, w.store.pending('conv-1'), { settled: 'sent', settledAt: T0 }));   // another window found it
  w.threads.recount();
  assert.deepStrictEqual(lastPost(panel), { type: 'sent', pendingId: 'p1', text: 'On it.' });
  // refused there
  ({ w, panel } = await unclear());
  setRecord(w, Object.assign({}, w.store.pending('conv-1'), { settled: 'refused', settledAt: T0, error: 'Not sent: Denied' }));
  w.threads.recount();
  assert.strictEqual(lastPost(panel).error, 'Not sent: Denied');
  assert.strictEqual(lastPost(panel).retry, false);
  // another window's Retry took the next attempt: this tab looks for it, for that attempt's 2 minutes
  ({ w, panel } = await unclear());
  setRecord(w, pendingRecord({ attempt: 2, triedAt: w.clock.t }));
  w.threads.recount(); await settle();
  assert.deepStrictEqual(posted(panel, 'checking').pop(), { type: 'checking', pendingId: 'p1', text: 'On it.', attempt: 2, startedAt: T0 });
  assert.deepStrictEqual([lastPost(panel).retry, lastPost(panel).pendingId, lastPost(panel).attempt], [true, 'p1', 2]);
  assert.strictEqual(w.mail.posts.length, 1);
});
