'use strict';
// git signed in to GitHub as one account, for the one command it is given to: the token goes in git's environment (not
// argv, which other users can read), scoped to github.com, and the machine's own credential helpers are switched off, so
// git never quietly goes as another account.

/** What git's environment holds when it runs where no one sees it: it asks for no password, in a terminal or in the window a
 *  desktop has for it; it speaks English, as what it says is read and shown; and it gives up on GitHub once nothing has come
 *  for five minutes, where it would wait for ever, and on nothing that is only slow. */
const UNSEEN = { GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '', LANGUAGE: 'en', GIT_HTTP_LOW_SPEED_LIMIT: '1', GIT_HTTP_LOW_SPEED_TIME: '300' };

// what git runs when it wants a sign-in: the token from the environment, and not again once GitHub has refused it
const HELPER = '!f() { case "$1" in get) test -e "$AGENTIC_WORKS_REFUSED" || { echo username=x-access-token; echo "password=$AGENTIC_WORKS_TOKEN"; };; erase) : > "$AGENTIC_WORKS_REFUSED";; esac; }; f';

/** The environment `env` with settings of git's in it, [name, value] each, over those of the user and the copy. */
function withSettings(env, settings) {
  const out = { ...env }, n = Number(env.GIT_CONFIG_COUNT) || 0;
  settings.forEach(([k, v], i) => { out[`GIT_CONFIG_KEY_${n + i}`] = k; out[`GIT_CONFIG_VALUE_${n + i}`] = v; });
  out.GIT_CONFIG_COUNT = String(n + settings.length);
  return out;
}

/**
 * `env`, git's environment for `token`; and `mask`, which takes the token out of whatever git says. With `repo`
 * ('owner/name') and `url`, the address its remote has, git goes to that repo over HTTPS instead: an SSH address works
 * too, whatever keys this machine has.
 *
 * `asked(refused)` is git's environment for Git LFS, which git runs on a copy's files: it has the token by asking git for
 * it, over the user's own helpers for github.com only, and finds it in no variable that it writes in its log when a
 * download fails (each whose name begins with GIT_). It would ask for ever with a token GitHub refuses, so that one is
 * given once: `refused` is the path of a file made then, for the caller to delete.
 */
function signIn(token, { repo = '', url = '', env = process.env } = {}) {
  const secret = Buffer.from('x-access-token:' + token).toString('base64');
  const quiet = { ...env, ...UNSEEN };
  // the longest insteadOf wins, and this one is the whole address, so it wins over the user's own
  const there = repo ? [[`url.https://github.com/${repo}.git.insteadOf`, url]] : [];
  // of the user's own headers git sends those for the longest address, and all there are for it: so ours has the repo's whole
  // address, and an empty one before it drops the others
  const header = `http.https://github.com/${repo && `${repo}.git`}.extraHeader`;
  return {
    env: withSettings(quiet, [[header, ''], [header, `Authorization: Basic ${secret}`], ['credential.helper', ''], ...there]),
    asked: (refused) => withSettings({ ...quiet, AGENTIC_WORKS_TOKEN: token, AGENTIC_WORKS_REFUSED: refused }, [
      ['credential.https://github.com.helper', ''], ['credential.https://github.com.helper', HELPER],
      // Git LFS would find out that it is to sign in, and write that in the copy's settings
      [`lfs.https://github.com/${repo}.git/info/lfs.access`, 'basic'], ...there]),
    mask: (s) => String(s).split(secret).join('***').split(token).join('***'),
  };
}

module.exports = { signIn, withSettings, UNSEEN };
