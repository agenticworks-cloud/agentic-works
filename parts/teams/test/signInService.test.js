'use strict';
// The sign-in Teams offers to other parts: what state() says, and who hears of a change. No network.
const test = require('node:test'); const assert = require('node:assert');
const { createSignInService } = require('../src/signInService');

/** The hooks Teams gives it, with a login that works unless the test says otherwise. */
function hooks(o = {}) {
  const h = Object.assign({ signedIn: false, username: '', accountId: null, method: null, company: false }, o);
  return {
    signedIn: () => h.signedIn, account: () => (h.accountId || h.username ? { id: h.accountId, username: h.username } : null),
    method: () => h.method, company: () => h.company,
    accessToken: async () => 'eyJ-secret-token', refresh: async () => 'eyJ-fresh-token', signIn: async () => { h.signedIn = true; },
  };
}

test('state() says who and how, and nothing of the token', () => {
  const { service } = createSignInService(hooks({ signedIn: true, username: 'ben.carter@example.com', accountId: 'b1', method: 'deviceCode' }));
  assert.deepStrictEqual(Object.keys(service.state()).sort(), ['accountId', 'company', 'mail', 'method', 'signedIn', 'username']);
  assert.deepStrictEqual(service.state(), { signedIn: true, username: 'ben.carter@example.com', accountId: 'b1', method: 'deviceCode', company: false, mail: 'unknown' });
  assert.ok(!JSON.stringify(service.state()).includes('eyJ'), 'no token in the state');
});

test('signed out, state() has no account and no method', () => {
  const { service } = createSignInService(hooks());
  assert.deepStrictEqual(service.state(), { signedIn: false, username: '', accountId: null, method: null, company: false, mail: 'unknown' });
});

test('the token comes only from accessToken() and refresh(), and their errors pass through', async () => {
  const { service } = createSignInService(hooks({ signedIn: true }));
  assert.strictEqual(await service.accessToken(), 'eyJ-secret-token');
  assert.strictEqual(await service.refresh(), 'eyJ-fresh-token');
  const err = Object.assign(new Error('Sign in'), { name: 'SignInNeeded' });
  const h = hooks(); h.accessToken = async () => { throw err; };
  await assert.rejects(createSignInService(h).service.accessToken(), (e) => e === err);
});

test('signIn() runs Teams\' own Sign In', async () => {
  const h = hooks(); let ran = 0;
  h.signIn = async () => { ran++; };
  await createSignInService(h).service.signIn();
  assert.strictEqual(ran, 1);
});

test('a listener hears each change, and nothing once disposed', () => {
  const { service, changed } = createSignInService(hooks());
  const seen = [];
  const sub = service.onDidChange((e) => seen.push(e));
  changed('signedIn'); changed('signedOut'); changed('forget');
  assert.deepStrictEqual(seen, [{ reason: 'signedIn' }, { reason: 'signedOut' }, { reason: 'forget' }]);
  sub.dispose(); changed('signedIn');
  assert.strictEqual(seen.length, 3);
});

test('a listener that throws does not stop the others', () => {
  const { service, changed } = createSignInService(hooks());
  const seen = [];
  service.onDidChange(() => { throw new Error('bad listener'); });
  service.onDidChange((e) => seen.push(e.reason));
  changed('signedOut');
  assert.deepStrictEqual(seen, ['signedOut']);
});

test('state().mail is what Teams says, and unknown when it says nothing', () => {
  const h = hooks({ signedIn: true });
  assert.strictEqual(createSignInService(h).service.state().mail, 'unknown');
  for (const m of ['allowed', 'notAsked', 'unknown']) {
    h.mail = () => m;
    assert.strictEqual(createSignInService(h).service.state().mail, m);
  }
});

test('wantMail() is held until disposed, and wantsMail() says whether any is', () => {
  const { service, wantsMail } = createSignInService(hooks());
  assert.strictEqual(wantsMail(), false);
  const a = service.wantMail(), b = service.wantMail();
  assert.strictEqual(wantsMail(), true);
  a.dispose(); a.dispose();
  assert.strictEqual(wantsMail(), true, 'one is still held, and disposing twice counts once');
  b.dispose();
  assert.strictEqual(wantsMail(), false);
});

test('allowMail() is Teams\' own step, and answers as it does', async () => {
  const h = hooks();
  h.allowMail = async () => 'failed';
  assert.strictEqual(await createSignInService(h).service.allowMail(), 'failed');
  assert.strictEqual(await createSignInService(hooks()).service.allowMail(), 'allowed', 'nothing to ask without the hook');
});
