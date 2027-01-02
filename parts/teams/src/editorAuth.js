'use strict';
// Sign-in through the editor's own Microsoft account provider (design 311, "1. Built-in Microsoft sign-in"), with chirp's
// app id passed in the provider's special VSCODE_CLIENT_ID / VSCODE_TENANT scopes. The editor keeps and refreshes the tokens.
const { GRANTED_SCOPE, DEFAULT_TENANT, CHAT_SCOPES, CHANNEL_SCOPES, MAIL_SCOPES, CALENDAR_SCOPES, PRESENCE_SCOPES, claims, accountOf, SignInNeeded, SignInCancelled, SignInFailed } = require('./auth');

const SIGNED_OUT = 'chirp.editorAuth.signedOut';
const CHANNELS = 'chirp.editorAuth.channels';
const MAIL = 'chirp.editorAuth.mail';
const CAL = 'chirp.editorAuth.calendar';
const PRESENCE = 'chirp.editorAuth.presence';

// Microsoft's "the app needs approval" errors, if the editor passes them on (it may only show them in the browser)
const CONSENT = /AADSTS65001|AADSTS90094/;

// wantsMail(): whether a part (Email) wants mail now; wantsCalendar(): whether teams.calendar.show is on (note 313);
// wantsPresence(): teams.status.show (note 331)
function createEditorAuth({ authentication, clientId, tenant = DEFAULT_TENANT, state, granted = false,
  wantsMail = () => true, wantsCalendar = () => true, wantsPresence = () => true }) {
  let token = null;
  // granted: a company's own app, asked for what it was approved for (GRANTED_SCOPE), channels included if it has them
  const scopes = (channels, mail, calendar, presence) => ['VSCODE_CLIENT_ID:' + clientId, 'VSCODE_TENANT:' + (tenant || DEFAULT_TENANT),
    ...(granted ? [GRANTED_SCOPE] : [...CHAT_SCOPES, ...(channels ? CHANNEL_SCOPES : []), ...(mail ? MAIL_SCOPES : []), ...(calendar ? CALENDAR_SCOPES : []), ...(presence ? PRESENCE_SCOPES : [])])];
  const channelsOn = () => granted || !!state.get(CHANNELS);
  // a mail grant is asked for, and counted as held, only while a part wants mail: with Email off, a grant taken back
  // can't sign Teams out (note 320, R38); it is remembered for when a part wants mail again
  const mailOn = () => granted || (!!state.get(MAIL) && wantsMail());
  // the calendar likewise, while teams.calendar.show is on
  const calendarOn = () => granted || (!!state.get(CAL) && wantsCalendar());
  // and people's status, while teams.status.show is on
  const presenceOn = () => granted || (!!state.get(PRESENCE) && wantsPresence());

  async function signIn({ channels = false, mail = false, calendar = false, presence = false, newAccount = false, cancel } = {}) {
    let s;
    try {
      const asking = authentication.getSession('microsoft', scopes(channels, mail, calendar, presence), Object.assign({ createIfNone: true }, newAccount ? { clearSessionPreference: true } : {}));
      // getSession takes no cancellation token: Cancel stops chirp waiting, and the editor's own prompt can be dismissed
      s = cancel ? await Promise.race([asking, new Promise((_, reject) => cancel.onCancellationRequested(() => reject(new SignInCancelled())))]) : await asking;
    } catch (e) {
      if (CONSENT.test(String(e && e.message))) throw new SignInFailed('consent', 'Microsoft says your company has to approve the app first.');
      // declining the editor's prompt reads "User did not consent to login." (needs a live check); closing it, "Cancelled"
      if (e instanceof SignInCancelled || /cancel|did not consent/i.test(String(e && e.message))) throw new SignInCancelled();
      throw new SignInFailed('unusable', String(e && e.message || e));
    }
    if (!s || !s.accessToken) throw new SignInCancelled();
    // a provider that ignored VSCODE_CLIENT_ID would hand back a token for its own app: not chirp's to use
    const c = claims(s.accessToken);
    if (!c || c.appid !== clientId) throw new SignInFailed('unusable', "The editor's Microsoft sign-in didn't use chirp's app.");
    token = s.accessToken;
    await state.update(SIGNED_OUT, false);
    await state.update(MAIL, !!mail);   // likewise: a plain sign-in asks without mail
    await state.update(CAL, !!calendar);   // and without calendar
    await state.update(PRESENCE, !!presence);   // and people's status
    await state.update(CHANNELS, !!channels);   // what this session covers; the extension remembers separately that channels were wanted
  }

  async function silent() {
    if (state.get(SIGNED_OUT)) throw new SignInNeeded();
    let s;
    try { s = await authentication.getSession('microsoft', scopes(channelsOn(), mailOn(), calendarOn(), presenceOn()), { silent: true }); } catch (_) { s = null; }
    if (!s || !s.accessToken) throw new SignInNeeded();
    // the same app check as signIn: a token issued to another app is never used, not even at start-up
    const c = claims(s.accessToken);
    if (!c || c.appid !== clientId) { token = null; throw new SignInNeeded(); }
    token = s.accessToken;
    return token;
  }

  return {
    method: 'editor', signIn,
    accessToken: silent,
    refresh: silent,   // the provider refreshes its tokens itself; asking again returns the current one
    tenantId: () => { const a = token && accountOf(token); return a ? a.tenantId : null; },
    account: () => (token ? accountOf(token) : null),
    hasChannels: channelsOn,
    hasMail: mailOn,
    hasCalendar: calendarOn,
    hasPresence: presenceOn,
    async signOut() { token = null; await state.update(SIGNED_OUT, true); },   // VS Code can't remove a session; chirp stops using it
  };
}

module.exports = { createEditorAuth, SIGNED_OUT, CHANNELS, MAIL, CAL, PRESENCE };
