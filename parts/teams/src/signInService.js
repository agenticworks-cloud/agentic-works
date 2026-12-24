'use strict';
// The sign-in Teams offers to other parts, in-process, as the service `microsoftSignIn` (note 320). It holds no login
// of its own: Teams' hooks answer, so what Email sees is what Teams has. No token is ever in state() or in what a
// listener is told; accessToken() is the only way to one. Teams' own errors pass through, and are told apart by `name`:
// SignInNeeded, Offline, and a GraphError 429 with retryAfterMs while Microsoft's sign-in asks to wait (note 311).

/**
 * @param hooks Teams' own: signedIn(), account() ({ id, username, name } or null), method(), company(),
 *              accessToken(), refresh(), signIn(); and for mail, mail() ('allowed' | 'notAsked' | 'unknown') and
 *              allowMail() ('allowed' | 'cancelled' | 'failed'), which a missing hook leaves unknown and allowed
 * @returns { service, changed(reason), wantsMail() }: `changed` is for Teams to call; reason is 'signedIn',
 *          'signedOut', 'forget' or 'mail'. wantsMail() is true while any part holds a wantMail().
 */
function createSignInService(hooks) {
  const listeners = new Set();
  let wanting = 0;
  const service = {
    state() {
      const signedIn = !!hooks.signedIn();
      const a = hooks.account();
      return {
        signedIn, username: (a && (a.username || a.name)) || '', accountId: (a && a.id) || null,
        method: signedIn ? hooks.method() || null : null, company: !!hooks.company(),
        mail: hooks.mail ? hooks.mail() : 'unknown',
      };
    },
    accessToken: () => hooks.accessToken(),
    refresh: () => hooks.refresh(),
    signIn: () => hooks.signIn(),
    /** Email holds one while it is on: Teams asks for mail at a sign-in only while somebody does. */
    wantMail() {
      let held = true;
      wanting++;
      return { dispose() { if (held) { held = false; wanting--; } } };
    },
    allowMail: () => (hooks.allowMail ? hooks.allowMail() : Promise.resolve('allowed')),
    onDidChange(fn) {
      listeners.add(fn);
      return { dispose() { listeners.delete(fn); } };
    },
  };
  /** One listener's failure must not keep the rest, or Teams' own sign-in, from carrying on. */
  function changed(reason) {
    for (const fn of [...listeners]) { try { fn({ reason }); } catch (_) { /* its owner's to mend */ } }
  }
  return { service, changed, wantsMail: () => wanting > 0 };
}

module.exports = { createSignInService };
