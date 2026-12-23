'use strict';
const test = require('node:test'); const assert = require('node:assert');
const { cleanSubject, senderIsAutomated, headersAutomated, isEvent, isAutomated, toHim, fromHim, ccOnly,
  ruleSubject, ruleKey, ruleMatches, fromOutside, senderConfirmed } = require('../src/rules');

const ME = new Set(['sean@example.com']);
const person = (address) => ({ emailAddress: { name: 'Someone', address } });
// Graph's shape for a message, with only what the rules read.
function msg({ from, to = [], subject = 'Hello', type = '#microsoft.graph.message' }) {
  return { '@odata.type': type, subject, from: from ? person(from) : undefined, toRecipients: to.map(person) };
}

test("the email in Why counts: a person's forward of an alert, To him and three others", () => {
  const m = msg({ from: 'ana.silva@example.com', to: ['sean@example.com', 'a@example.com', 'b@example.com',
    'c@example.com'], subject: 'FW: [ALERT] Nightly job failed' });
  assert.strictEqual(toHim(m, ME), true);
  assert.strictEqual(fromHim(m, ME), false);
  assert.strictEqual(isAutomated(m, []), false);
});

test('on CC only, or To a list, it is not to him', () => {
  const cc = { ...msg({ from: 'ana.silva@example.com', to: ['a@example.com'] }),
    ccRecipients: [person('sean@example.com')] };
  assert.strictEqual(toHim(cc, ME), false);
  assert.strictEqual(toHim(msg({ from: 'ana.silva@example.com', to: ['team-list@example.com'] }), ME), false);
  assert.strictEqual(toHim(msg({ from: 'ana.silva@example.com', to: ['SEAN@Example.com'] }), ME), true);
});

test('missing parts never throw: not to him, not from him, not automated', () => {
  assert.strictEqual(toHim({}, ME), false);
  assert.strictEqual(toHim({ toRecipients: [{}, { emailAddress: {} }] }, ME), false);
  assert.strictEqual(fromHim({}, ME), false);
  assert.strictEqual(fromHim({ from: {} }, ME), false);
  assert.strictEqual(fromHim(msg({ from: 'Sean@example.com' }), ME), true);
  assert.strictEqual(isAutomated({}, undefined), false);
  assert.strictEqual(senderIsAutomated(undefined), false);
  assert.strictEqual(senderIsAutomated(''), false);
  assert.strictEqual(headersAutomated(undefined), false);
});

test('automated senders', () => {
  for (const a of ['noreply@example.com', 'alerts-noreply@example.com', 'no-reply@mail.example.com',
    'donotreply@example.com', 'do-not-reply@example.com', 'notification@example.com', 'notifications@example.com',
    'mailer-daemon@example.com', 'postmaster@example.com', 'bounce@example.com', 'NoReply@Example.com'])
    assert.ok(senderIsAutomated(a), a);
  for (const a of ['ben.carter@example.com', 'notifications-team@example.com', 'bounced.ana@example.com',
    'ben@noreply.example.com']) assert.ok(!senderIsAutomated(a), a);
});

test('the standard markers', () => {
  assert.ok(headersAutomated([{ name: 'auto-submitted', value: 'auto-generated' }]));
  assert.ok(!headersAutomated([{ name: 'Auto-Submitted', value: 'no' }]));
  assert.ok(!headersAutomated([{ name: 'Auto-Submitted', value: ' No ' }]));
  for (const h of ['List-Id', 'List-Unsubscribe', 'list-id']) assert.ok(headersAutomated([{ name: h, value: 'x' }]), h);
  for (const v of ['bulk', 'list', 'junk', ' Bulk '])
    assert.ok(headersAutomated([{ name: 'Precedence', value: v }]), v);
  assert.ok(!headersAutomated([{ name: 'Precedence', value: 'first-class' }]));
  assert.ok(!headersAutomated([]));
});

test('meeting invites, updates, cancellations and replies are automated', () => {
  for (const t of ['#microsoft.graph.eventMessage', '#microsoft.graph.eventMessageRequest',
    '#microsoft.graph.eventMessageResponse']) {
    assert.ok(isEvent({ '@odata.type': t }), t);
    assert.ok(isAutomated(msg({ from: 'ana.silva@example.com', type: t }), []), t);
  }
  assert.ok(!isEvent({ '@odata.type': '#microsoft.graph.message' }));
});

test('isAutomated: sender, headers; never the subject', () => {
  assert.ok(isAutomated(msg({ from: 'noreply@example.com' }), []));
  assert.ok(isAutomated(msg({ from: 'ana.silva@example.com' }), [{ name: 'List-Id', value: 'x' }]));
  assert.ok(!isAutomated(msg({ from: 'ana.silva@example.com', subject: 'Automatic reply: away' }), []));
});

test('cleanSubject drops RE:, FW: and Fwd: in any case, however many', () => {
  assert.strictEqual(cleanSubject('RE: Fw: re:FWD:  Budget numbers'), 'Budget numbers');
  assert.strictEqual(cleanSubject('Regarding the plan'), 'Regarding the plan');
  assert.strictEqual(cleanSubject('FW:[ALERT] Nightly job failed'), '[ALERT] Nightly job failed');
  assert.strictEqual(cleanSubject('RE: '), '(no subject)');
  assert.strictEqual(cleanSubject(''), '(no subject)');
  assert.strictEqual(cleanSubject(undefined), '(no subject)');
});

test("ccOnly keeps a person's mail with him on CC and not in To; not one To him, an automated sender's or his own", () => {
  const cc = (id, conversationId, from, to, ccs) => ({ id, conversationId, from: person(from),
    toRecipients: to.map(person), ccRecipients: ccs.map(person) });
  const SEAN = new Set(['sean@example.com', 'sean.ahn@example.com']);
  const kept = cc('m1', 'c1', 'ben.carter@example.com', ['ana.silva@example.com'], ['Sean.Ahn@Example.com']);
  const messages = [
    kept,
    cc('m2', 'c2', 'ben.carter@example.com', ['sean@example.com'], ['sean.ahn@example.com']),     // To him too
    cc('m3', 'c3', 'noreply@example.com', ['ana.silva@example.com'], ['sean@example.com']),        // automated
    cc('m4', 'c4', 'sean@example.com', ['ana.silva@example.com'], ['sean@example.com']),           // his own
    cc('m5', 'c5', 'ben.carter@example.com', ['ana.silva@example.com'], ['kim.lee@example.com']),  // not on CC
    cc('m6', 'c6', 'ben.carter@example.com', ['ana.silva@example.com'], []),
    { id: 'm7', conversationId: 'c7', from: person('ben.carter@example.com'), toRecipients: [] },   // no CC list
    null,
  ];
  assert.deepStrictEqual(ccOnly(messages, SEAN), [{ id: 'm1', conversationId: 'c1' }]);
  assert.deepStrictEqual(ccOnly(undefined, SEAN), []);
});

const START = '2026-12-22T11:00:00Z';
const RULE = { address: 'notifications@acmecharge.example', subject: 'Rate change at your station', start: START };
const got = (from, subject, receivedDateTime = '2026-12-22T11:01:00Z') =>
  ({ ...msg({ from, subject }), receivedDateTime });

test('ruleMatches: the same address in any case, the same subject with RE:, FW: and Fwd: dropped, in any case, its '
  + 'ends trimmed', () => {
  const m = got('Notifications@AcmeCharge.example', 'RE: fw:  rate CHANGE at your station  ');
  assert.strictEqual(ruleMatches(RULE, m), true);
  assert.strictEqual(ruleMatches(RULE, got(RULE.address, 'Fwd: Rate change at your station')), true);
  // A rule keeps the address and subject as Microsoft gave them, so its own case and ends don't count either.
  const asGiven = { ...RULE, address: 'Notifications@AcmeCharge.example', subject: ' RATE change at your station ' };
  assert.strictEqual(ruleMatches(asGiven, got(RULE.address, RULE.subject)), true);
});

test('ruleMatches: not another address, not another subject, not an email at or before its start', () => {
  const s = 'Rate change at your station';
  assert.strictEqual(ruleMatches(RULE, got('billing@acmecharge.example', s)), false);
  assert.strictEqual(ruleMatches(RULE, got(RULE.address, 'Your receipt')), false);
  assert.strictEqual(ruleMatches(RULE, got(RULE.address, s, START)), false);
  assert.strictEqual(ruleMatches(RULE, got(RULE.address, s, '2026-12-22T10:59:00Z')), false);
  assert.strictEqual(ruleMatches(RULE, got(undefined, s)), false);
});

test('ruleKey: one for the same address and subject in any case and spacing, another for another', () => {
  const key = ruleKey(RULE.address, RULE.subject);
  assert.match(key, /^[0-9a-f]{40}$/);
  assert.strictEqual(key, require('node:crypto').createHash('sha1')
    .update('notifications@acmecharge.example\nrate change at your station').digest('hex'));
  assert.strictEqual(ruleKey('  Notifications@AcmeCharge.example ', ' RATE Change at your station  '), key);
  assert.notStrictEqual(ruleKey('billing@acmecharge.example', RULE.subject), key);
  assert.notStrictEqual(ruleKey(RULE.address, 'Your receipt'), key);
  assert.notStrictEqual(ruleKey(RULE.address, 'Rate  change at your station'), key);
});

test('ruleSubject and ruleMatches: a subject the secret check hides matches its rule, hidden the same way', () => {
  const hide = (t) => t.replace(/tok_\w+/g, '[secret hidden: x]');
  assert.strictEqual(ruleSubject('RE: Code tok_abc', hide), 'Code [secret hidden: x]');
  assert.strictEqual(ruleSubject('FW: Code tok_abc'), 'Code tok_abc');
  const rule = { ...RULE, subject: ruleSubject('Code tok_abc', hide) };
  assert.strictEqual(ruleMatches(rule, got(RULE.address, 'RE: Code tok_abc'), hide), true);
});

test('fromOutside: a domain none of his addresses has is outside; his own domains, in any case, are inside; an '
  + 'address with no @ is inside', () => {
  const mine = new Set(['sean@example.com']);
  assert.strictEqual(fromOutside('a@acmecharge.example', mine), true);
  assert.strictEqual(fromOutside('a@mail.example.com', mine), true);
  assert.strictEqual(fromOutside('Ana@Example.com', mine), false);
  assert.strictEqual(fromOutside('/o=ExchangeLabs/ou=x/cn=ana', mine), false);
  // Any of his addresses' domains is inside, not only the first's.
  assert.strictEqual(fromOutside('ana@example.org', new Set(['sean@example.com', 'sean@example.org'])), false);
});

test('senderConfirmed: only the first Authentication-Results counts; compauth=pass confirms', () => {
  const results = (value, name = 'Authentication-Results') => ({ name, value });
  const value = (compauth) =>
    `spf=pass smtp.mailfrom=acmecharge.example; dkim=pass; dmarc=pass action=none;${compauth}`;
  const pass = results(value('compauth=pass reason=100'));
  const fail = results(value('compauth=fail reason=001'));
  assert.strictEqual(senderConfirmed([pass]), true);
  for (const c of ['compauth=softpass reason=201', 'compauth=fail reason=001', 'compauth=none reason=405', '',
    'compauth=passed', 'xcompauth=pass'])
    assert.strictEqual(senderConfirmed([results(value(c))]), false, c);
  assert.strictEqual(senderConfirmed([]), false);
  assert.strictEqual(senderConfirmed(undefined), false);
  assert.strictEqual(senderConfirmed([{ ...fail, name: 'authentication-results' }, pass]), false);
  assert.strictEqual(senderConfirmed([{ ...fail, name: 'ARC-Authentication-Results' }, pass]), true);
});

test('senderConfirmed passes over header lines of another shape, as headersAutomated does', () => {
  const pass = { name: 'Authentication-Results', value: 'spf=pass; dkim=pass; compauth=pass reason=100' };
  assert.strictEqual(senderConfirmed([null, { name: 7, value: 'compauth=fail reason=001' }, pass]), true);
});
