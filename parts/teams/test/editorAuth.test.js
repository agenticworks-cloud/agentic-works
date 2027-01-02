'use strict';
// Sign-in through the editor's Microsoft provider, against a fake vscode.authentication.
const test = require('node:test'); const assert = require('node:assert');
const { createEditorAuth, CAL } = require('../src/editorAuth');
const { SignInFailed, SignInCancelled, SignInNeeded, CHAT_SCOPES, CHANNEL_SCOPES, MAIL_SCOPES, CALENDAR_SCOPES } = require('../src/auth');

const jwt = (payload) => ['{"alg":"none"}', JSON.stringify(payload), 's'].map((x, i) => (i < 2 ? Buffer.from(x).toString('base64url') : x)).join('.');
const MINE = jwt({ appid: 'cid', oid: 'u1', tid: 't1', upn: 'alex@contoso.com', name: 'Alex' });
function memento() { const m = new Map(); return { get: (k) => m.get(k), update: async (k, v) => { m.set(k, v); }, m }; }
function fakeAuthentication(answer) {
  const calls = [];
  return { calls, getSession: async (provider, scopes, options) => { calls.push({ provider, scopes, options }); return answer(scopes, options); } };
}
const session = (token) => ({ accessToken: token, account: { id: 'x', label: 'alex@contoso.com' }, scopes: [] });

test('scopes carry chirp\'s app id and tenant', async () => {
  const authentication = fakeAuthentication(() => session(MINE));
  const a = createEditorAuth({ authentication, clientId: 'cid', state: memento() });
  await a.signIn({});
  const c = authentication.calls[0];
  assert.strictEqual(c.provider, 'microsoft');
  assert.deepStrictEqual(c.scopes, ['VSCODE_CLIENT_ID:cid', 'VSCODE_TENANT:organizations', ...CHAT_SCOPES]);
  assert.deepStrictEqual(c.options, { createIfNone: true });
  assert.strictEqual(a.method, 'editor');
  assert.deepStrictEqual(a.account(), { id: 'u1', username: 'alex@contoso.com', name: 'Alex', tenantId: 't1' });
  assert.strictEqual(a.tenantId(), 't1');
  assert.strictEqual(await a.accessToken(), MINE);
  assert.deepStrictEqual([authentication.calls[1].provider, authentication.calls[1].options], ['microsoft', { silent: true }], 'later calls never prompt');
  const none = createEditorAuth({ authentication, clientId: 'cid', tenant: '', state: memento() }); await none.signIn({});
  assert.strictEqual(authentication.calls.at(-1).scopes[1], 'VSCODE_TENANT:organizations', 'an empty tenant is none');
});

test('cancel is SignInCancelled, other errors unusable', async () => {
  const cancelled = createEditorAuth({ authentication: fakeAuthentication(() => { throw new Error('Cancelled'); }), clientId: 'cid', state: memento() });
  await assert.rejects(cancelled.signIn({}), SignInCancelled);
  const broken = createEditorAuth({ authentication: fakeAuthentication(() => { throw new Error('AADSTS700016: Application not found'); }), clientId: 'cid', state: memento() });
  await assert.rejects(broken.signIn({}), (e) => e instanceof SignInFailed && e.kind === 'unusable');
});

test('a token for another app is refused', async () => {
  const a = createEditorAuth({ authentication: fakeAuthentication(() => session(jwt({ appid: 'vscode-own-app', oid: 'u1' }))), clientId: 'cid', state: memento() });
  await assert.rejects(a.signIn({}), (e) => e instanceof SignInFailed && e.kind === 'unusable');
  assert.strictEqual(a.account(), null, 'nothing kept');
});

test('no silent session means sign-in needed', async () => {
  const a = createEditorAuth({ authentication: fakeAuthentication(() => undefined), clientId: 'cid', state: memento() });
  await assert.rejects(a.accessToken(), SignInNeeded);
});

test('signOut then accessToken needs sign-in', async () => {
  const state = memento();
  const a = createEditorAuth({ authentication: fakeAuthentication(() => session(MINE)), clientId: 'cid', state });
  await a.signIn({});
  await a.signOut();
  assert.strictEqual(state.get('chirp.editorAuth.signedOut'), true);
  await assert.rejects(a.accessToken(), SignInNeeded);
  const again = createEditorAuth({ authentication: fakeAuthentication(() => session(MINE)), clientId: 'cid', state });
  await assert.rejects(again.accessToken(), SignInNeeded, 'stays signed out after a restart');
});

test('sign-in after sign-out offers the account picker', async () => {
  const authentication = fakeAuthentication(() => session(MINE));
  const a = createEditorAuth({ authentication, clientId: 'cid', state: memento() });
  await a.signIn({ newAccount: true });
  assert.strictEqual(authentication.calls[0].options.clearSessionPreference, true);
  assert.strictEqual(await a.accessToken(), MINE, 'signed in again');
});

test('channels are remembered for later calls', async () => {
  const state = memento();
  const authentication = fakeAuthentication(() => session(MINE));
  const a = createEditorAuth({ authentication, clientId: 'cid', state });
  await a.signIn({ channels: true });
  assert.deepStrictEqual(authentication.calls[0].scopes.slice(2), [...CHAT_SCOPES, ...CHANNEL_SCOPES]);
  assert.strictEqual(a.hasChannels(), true);
  await a.accessToken();
  assert.deepStrictEqual(authentication.calls[1].scopes.slice(2), [...CHAT_SCOPES, ...CHANNEL_SCOPES]);
  const later = createEditorAuth({ authentication, clientId: 'cid', state });
  assert.strictEqual(later.hasChannels(), true, 'after a restart');
});

test('refresh asks silently again', async () => {
  const authentication = fakeAuthentication(() => session(MINE));
  const a = createEditorAuth({ authentication, clientId: 'cid', state: memento() });
  await a.signIn({});
  assert.strictEqual(await a.refresh(), MINE);
  assert.strictEqual(authentication.calls.at(-1).options.silent, true);
});

test('a plain sign-in asks only for chats, even after channels were on', async () => {
  const state = memento();
  const authentication = fakeAuthentication(() => session(MINE));
  const a = createEditorAuth({ authentication, clientId: 'cid', state });
  await a.signIn({ channels: true });
  await a.signIn({});
  assert.deepStrictEqual(authentication.calls[1].scopes.slice(2), CHAT_SCOPES, 'chats never wait on the channel permissions');
  assert.strictEqual(a.hasChannels(), false);
  await a.accessToken();
  assert.deepStrictEqual(authentication.calls[2].scopes.slice(2), CHAT_SCOPES, 'later calls use the same set, so the session matches');
});

test('Cancel stops waiting on the editor', async () => {
  let fire; const cancel = { isCancellationRequested: false, onCancellationRequested: (fn) => { fire = fn; return { dispose() {} }; } };
  const a = createEditorAuth({ authentication: fakeAuthentication(() => new Promise(() => {})), clientId: 'cid', state: memento() });
  const p = a.signIn({ cancel });
  setTimeout(() => { cancel.isCancellationRequested = true; fire(); }, 5);
  await assert.rejects(p, SignInCancelled);
});

// ---- from the final review
test('the silent path refuses a token for another app too', async () => {
  const other = jwt({ appid: 'someone-else', oid: 'u1', tid: 't1' });
  const a = createEditorAuth({ authentication: fakeAuthentication(() => session(other)), clientId: 'cid', state: memento() });
  await assert.rejects(a.accessToken(), SignInNeeded, 'never used, not even at start-up');
  assert.strictEqual(a.account(), null);
});

test('declining the editor\'s prompt is a cancel, not a reason to fall back', async () => {
  for (const msg of ['User did not consent to login.', 'Cancelled', 'User cancelled the flow']) {
    const a = createEditorAuth({ authentication: fakeAuthentication(() => { throw new Error(msg); }), clientId: 'cid', state: memento() });
    await assert.rejects(a.signIn({}), SignInCancelled, msg);
  }
});

test('a company app: its id and tenant in the scopes, and its tokens only', async () => {
  const CO = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
  const authentication = fakeAuthentication(() => session(jwt({ appid: CO, oid: 'u1', tid: 't1' })));
  const a = createEditorAuth({ authentication, clientId: CO, tenant: 'contoso.onmicrosoft.com', state: memento(), granted: true });
  await a.signIn({ channels: false });
  assert.deepStrictEqual(authentication.calls[0].scopes, [`VSCODE_CLIENT_ID:${CO}`, 'VSCODE_TENANT:contoso.onmicrosoft.com', 'https://graph.microsoft.com/.default'],
    'what the company approved, nothing listed by chirp');
  assert.strictEqual(a.hasChannels(), true, 'channels are tried; a 403 turns them off');
  const wrong = createEditorAuth({ authentication: fakeAuthentication(() => session(MINE)), clientId: CO, tenant: 'contoso.onmicrosoft.com', state: memento() });
  await assert.rejects(wrong.signIn({}), (e) => e instanceof SignInFailed && e.kind === 'unusable', "chirp's own app's token is not the company's");
});

test('a consent error, if the editor passes one on, is its own kind', async () => {
  for (const m of ['AADSTS65001: The user or administrator has not consented to use the application', 'AADSTS90094: The grant requires admin permission.']) {
    const a = createEditorAuth({ authentication: fakeAuthentication(() => { throw new Error(m); }), clientId: 'cid', state: memento() });
    await assert.rejects(a.signIn({}), (e) => e instanceof SignInFailed && e.kind === 'consent', m);
  }
});

test('with mail, the session is asked for chats, channels when on, Mail.Read and Mail.Send', async () => {
  const state = memento();
  const authentication = fakeAuthentication(() => session(MINE));
  const a = createEditorAuth({ authentication, clientId: 'cid', state });
  await a.signIn({ mail: true });
  assert.deepStrictEqual(MAIL_SCOPES, ['Mail.Read', 'Mail.Send']);
  assert.deepStrictEqual(authentication.calls[0].scopes.slice(2), [...CHAT_SCOPES, ...MAIL_SCOPES]);
  assert.strictEqual(a.hasMail(), true);
  await a.accessToken();
  assert.deepStrictEqual(authentication.calls[1].scopes.slice(2), [...CHAT_SCOPES, ...MAIL_SCOPES], 'later silent lookups ask the same set');
  await a.signIn({ channels: true, mail: true });
  assert.deepStrictEqual(authentication.calls[2].scopes.slice(2), [...CHAT_SCOPES, ...CHANNEL_SCOPES, ...MAIL_SCOPES]);
  for (const c of authentication.calls) assert.ok(!c.scopes.some((x) => /Mail\.ReadWrite/.test(x)), 'never Mail.ReadWrite');
  assert.strictEqual(state.get('chirp.editorAuth.mail'), true);
  const later = createEditorAuth({ authentication, clientId: 'cid', state });
  assert.strictEqual(later.hasMail(), true, 'after a restart');
});

test('the silent request asks for mail only while a part wants it: with none, a mail grant taken back signs nobody out', async () => {
  const state = memento();
  let wanted = true, revoked = false;
  // a grant taken back: the editor has no session that carries mail any more
  const authentication = fakeAuthentication((scopes) => (revoked && scopes.includes('Mail.Read') ? undefined : session(MINE)));
  const a = createEditorAuth({ authentication, clientId: 'cid', state, wantsMail: () => wanted });
  await a.signIn({ mail: true });
  await a.accessToken();
  assert.deepStrictEqual(authentication.calls.at(-1).scopes.slice(2), [...CHAT_SCOPES, ...MAIL_SCOPES], 'wanted: as before');
  assert.strictEqual(a.hasMail(), true);
  wanted = false;
  await a.accessToken();
  assert.deepStrictEqual(authentication.calls.at(-1).scopes.slice(2), CHAT_SCOPES, 'wanted by none: no mail asked');
  assert.strictEqual(a.hasMail(), false, 'nor counted as held');
  revoked = true;
  assert.strictEqual(await a.accessToken(), MINE, 'still signed in');
  wanted = true;
  assert.strictEqual(a.hasMail(), true, 'the grant is remembered for when a part wants mail again');
  await assert.rejects(a.accessToken(), SignInNeeded, 'wanted again, mail is asked as before');
});

// ---- the calendar permission (note 313): asked as mail is
test('with calendar, the session is asked for Calendars.Read, kept beside mail, and remembered', async () => {
  const state = memento();
  const authentication = fakeAuthentication(() => session(MINE));
  const a = createEditorAuth({ authentication, clientId: 'cid', state });
  assert.strictEqual(a.hasCalendar(), false);
  await a.signIn({ calendar: true });
  assert.deepStrictEqual(CALENDAR_SCOPES, ['Calendars.Read']);
  assert.ok(authentication.calls[0].scopes.includes('Calendars.Read'));
  assert.deepStrictEqual(authentication.calls[0].scopes.slice(2), [...CHAT_SCOPES, ...CALENDAR_SCOPES]);
  assert.strictEqual(a.hasCalendar(), true);
  assert.strictEqual(state.get(CAL), true);
  assert.strictEqual(CAL, 'chirp.editorAuth.calendar');
  await a.signIn({ channels: true, mail: true, calendar: true });
  assert.deepStrictEqual(authentication.calls[1].scopes.slice(2), [...CHAT_SCOPES, ...CHANNEL_SCOPES, ...MAIL_SCOPES, ...CALENDAR_SCOPES]);
  await a.signIn({ mail: true });
  assert.strictEqual(a.hasCalendar(), false, 'a request without calendar drops it');
  assert.strictEqual(a.hasMail(), true);
});

test('the silent request asks for calendar only while it is held and wanted', async () => {
  const state = memento();
  let wanted = true;
  const authentication = fakeAuthentication(() => session(MINE));
  const a = createEditorAuth({ authentication, clientId: 'cid', state, wantsCalendar: () => wanted });
  await a.accessToken();
  assert.ok(!authentication.calls.at(-1).scopes.includes('Calendars.Read'), 'never granted: not asked');
  await a.signIn({ calendar: true });
  await a.accessToken();
  assert.deepStrictEqual(authentication.calls.at(-1).scopes.slice(2), [...CHAT_SCOPES, ...CALENDAR_SCOPES]);
  wanted = false;
  await a.accessToken();
  assert.deepStrictEqual(authentication.calls.at(-1).scopes.slice(2), CHAT_SCOPES, 'the setting off: not asked');
  assert.strictEqual(a.hasCalendar(), false);
  wanted = true;
  assert.strictEqual(a.hasCalendar(), true, 'remembered for when it is wanted again');
});

test('a company app asks .default only, and counts calendar as held', async () => {
  const authentication = fakeAuthentication(() => session(MINE));
  const a = createEditorAuth({ authentication, clientId: 'cid', state: memento(), granted: true });
  await a.signIn({ calendar: true });
  assert.deepStrictEqual(authentication.calls[0].scopes.slice(2), ['https://graph.microsoft.com/.default']);
  assert.strictEqual(a.hasCalendar(), true); assert.strictEqual(a.hasPresence(), true);
});

test('a plain sign-in asks without mail, as it asks without channels', async () => {
  const authentication = fakeAuthentication(() => session(MINE));
  const a = createEditorAuth({ authentication, clientId: 'cid', state: memento() });
  await a.signIn({ channels: true, mail: true });
  await a.signIn({});
  assert.deepStrictEqual(authentication.calls[1].scopes.slice(2), CHAT_SCOPES);
  assert.strictEqual(a.hasMail(), false);
  await a.accessToken();
  assert.deepStrictEqual(authentication.calls[2].scopes.slice(2), CHAT_SCOPES);
});

// ---- people's status (note 331): asked as the calendar is
test('people\'s status is asked by name, remembered, and silently only while it is held and wanted', async () => {
  let wanted = true;
  const state = memento(), authentication = fakeAuthentication(() => session(MINE));
  const a = createEditorAuth({ authentication, clientId: 'cid', state, wantsPresence: () => wanted });
  const asked = () => authentication.calls.at(-1).scopes.slice(2);
  await a.accessToken();
  assert.deepStrictEqual(asked(), CHAT_SCOPES, 'never granted: not asked');
  await a.signIn({ calendar: true, presence: true });
  assert.deepStrictEqual(asked(), [...CHAT_SCOPES, ...CALENDAR_SCOPES, 'Presence.Read.All']);
  assert.strictEqual(a.hasPresence(), true);
  await a.accessToken();
  assert.deepStrictEqual(asked(), [...CHAT_SCOPES, ...CALENDAR_SCOPES, 'Presence.Read.All']);
  wanted = false; await a.accessToken();
  assert.deepStrictEqual(asked(), [...CHAT_SCOPES, ...CALENDAR_SCOPES], 'the setting off');
  assert.strictEqual(a.hasPresence(), false);
  wanted = true; await a.signIn({ calendar: true });
  assert.strictEqual(a.hasPresence(), false, 'a request without it drops it');
  const plain = createEditorAuth({ authentication, clientId: 'cid', state: memento() }); await plain.signIn({ presence: true });
  assert.strictEqual(plain.hasPresence(), true, 'wanted, unless it is told otherwise');
});
