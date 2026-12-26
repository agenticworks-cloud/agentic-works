'use strict';
// git signed in to GitHub as one account: the token in git's environment and nowhere else, taken out of what git says,
// and origin's address sent to the same repo over HTTPS. Real git, asked where it would go; nothing leaves the machine.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const childProcess = require('child_process');
const { signIn } = require('../src/signIn.js');

const TOKEN = 'gho_secret';
const B64 = Buffer.from('x-access-token:' + TOKEN).toString('base64');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gannet-sign-in-'));
const pairsOf = (env) => Array.from({ length: Number(env.GIT_CONFIG_COUNT) }, (_, i) => [env['GIT_CONFIG_KEY_' + i], env['GIT_CONFIG_VALUE_' + i]]);

try {
  // the token as a header for github.com only, and none of the machine's own, headers or helpers: never as another account,
  // nor as two at once
  const HEADER = 'http.https://github.com/.extraHeader';
  {
    const { env } = signIn(TOKEN, { env: { HOME: '/h' } });
    assert.deepStrictEqual(pairsOf(env), [[HEADER, ''], [HEADER, 'Authorization: Basic ' + B64], ['credential.helper', '']]);
    assert.deepStrictEqual([env.HOME, env.GIT_TERMINAL_PROMPT, env.GIT_ASKPASS, env.LANGUAGE], ['/h', '0', '', 'en'], 'the rest as it was, no password asked in a terminal or a window, and its words in English');
    assert.deepStrictEqual([env.GIT_HTTP_LOW_SPEED_LIMIT, env.GIT_HTTP_LOW_SPEED_TIME], ['1', '300'], 'and it gives up on a line that has been silent for five minutes');
  }
  // with the repo said, for that one only, and over a header of the user's own that is for its owner's repos: git would send
  // theirs alone. git says which it goes by
  {
    const dir = path.join(tmp, 'headers'), its = 'https://github.com/acme/widgets.git';
    childProcess.execFileSync('git', ['init', '-q', dir]);
    for (const where of ['', '.https://github.com/', '.https://github.com/acme/', '.' + its]) childProcess.execFileSync('git', ['-C', dir, 'config', `http${where.replace(/\/$/, '')}.extraHeader`, 'theirs']);
    const { env } = signIn(TOKEN, { url: 'git@github.com:acme/widgets.git', repo: 'acme/widgets' });
    const sent = (url) => childProcess.execFileSync('git', ['-C', dir, 'config', '--get-urlmatch', 'http.extraHeader', url], { env }).toString().trim();
    assert.deepStrictEqual([sent(its), sent('https://github.com/acme/gadgets.git')], ['Authorization: Basic ' + B64, 'theirs']);
    assert.deepStrictEqual(pairsOf(env).slice(0, 2), [[`http.${its}.extraHeader`, ''], [`http.${its}.extraHeader`, 'Authorization: Basic ' + B64]]);
  }
  // settings the environment holds already stay, before these
  {
    const { env } = signIn(TOKEN, { env: { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.pager', GIT_CONFIG_VALUE_0: 'cat' } });
    assert.deepStrictEqual(pairsOf(env).map(([k]) => k), ['core.pager', HEADER, HEADER, 'credential.helper']);
  }
  // for the programs git runs on a copy's files, one that asks git for it: Git LFS writes all it has whose name begins
  // with GIT_ in a log when a download fails, so the token is in none of those. Asked for github.com only, over the
  // user's own helpers for it; other places keep theirs, and one with none, as a repo can name for its files, gets
  // nothing. Once refused it is not given again, as Git LFS would never stop. The window a desktop has git ask in, here a
  // program that only fails, is never opened: git would say so first
  {
    const own = path.join(tmp, 'own'), refused = path.join(tmp, 'refused');
    fs.writeFileSync(own, '[credential]\n\thelper = "!f() { test $1 = get && echo username=other && echo password=other; }; f"\n[credential "https://github.com"]\n\tusername = lee\n[credential "https://files.example.com"]\n\thelper =\n');
    const env = signIn(TOKEN, { env: { PATH: process.env.PATH, HOME: tmp, GIT_CONFIG_GLOBAL: own, GIT_CONFIG_NOSYSTEM: '1', SSH_ASKPASS: 'false' }, url: 'git@github.com:acme/widgets.git', repo: 'acme/widgets' }).asked(refused);
    assert.ok(!Object.entries(env).some(([k, v]) => /^GIT_/.test(k) && (v.includes(TOKEN) || v.includes(B64))));
    assert.deepStrictEqual(pairsOf(env).slice(-2), [['lfs.https://github.com/acme/widgets.git/info/lfs.access', 'basic'], ['url.https://github.com/acme/widgets.git.insteadOf', 'git@github.com:acme/widgets.git']],
      'Git LFS told to sign in, which it would else find out and write in the copy');
    const ask = (what, host, more = '') => {
      const r = childProcess.spawnSync('git', ['credential', what], { cwd: tmp, env, input: `protocol=https\nhost=${host}\n${more}\n`, encoding: 'utf8' });
      return r.status === 0 ? r.stdout.split('\n').filter((l) => /^(username|password)=/.test(l)).join(' ') : r.stderr;
    };
    assert.deepStrictEqual([ask('fill', 'github.com'), ask('fill', 'example.com')], [`username=x-access-token password=${TOKEN}`, 'username=other password=other']);
    assert.match(ask('fill', 'files.example.com'), /^fatal: could not read Username for 'https:\/\/files\.example\.com': terminal prompts disabled/);
    ask('approve', 'github.com', `username=x-access-token\npassword=${TOKEN}\n`);
    assert.strictEqual(ask('fill', 'github.com'), `username=x-access-token password=${TOKEN}`);
    ask('reject', 'github.com', `username=x-access-token\npassword=${TOKEN}\n`);
    assert.match(ask('fill', 'github.com'), /^fatal: could not read Password for .*: terminal prompts disabled/);
  }
  // the token never comes back in git's words, plain or as sent
  assert.strictEqual(signIn(TOKEN).mask(`fatal: ${TOKEN} and ${B64}, twice: ${TOKEN}`), 'fatal: *** and ***, twice: ***');

  // origin's address, however it is written, goes to that repo over HTTPS, over the user's own rules too: git says where
  {
    const dir = path.join(tmp, 'widgets');
    childProcess.execFileSync('git', ['init', '-q', dir], { env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' } });
    const own = path.join(tmp, 'gitconfig');
    fs.writeFileSync(own, '[url "git@github.com:"]\n\tinsteadOf = https://github.com/\n[url "ssh://git@ssh.github.com:443/"]\n\tinsteadOf = git@github.com:\n');
    const base = { ...process.env, GIT_CONFIG_GLOBAL: own, GIT_CONFIG_NOSYSTEM: '1' };
    const goesTo = (env) => childProcess.execFileSync('git', ['-C', dir, 'ls-remote', '--get-url', 'origin'], { env }).toString().trim();
    const set = (url) => childProcess.execFileSync('git', ['-C', dir, 'config', 'remote.origin.url', url], { env: base });
    const user = ['lee', 'github.com'].join('@');   // an address with a user in it, as some are cloned
    for (const url of ['git@github.com:acme/widgets.git', 'git@github.com:acme/widgets', 'ssh://git@github.com/acme/widgets.git', 'https://github.com/acme/widgets', 'https://github.com/acme/widgets.git', `https://${user}/acme/widgets.git`]) {
      set(url);
      assert.strictEqual(goesTo(signIn(TOKEN, { env: base, url, repo: 'acme/widgets' }).env), 'https://github.com/acme/widgets.git', url);
    }
    // with no repo said, git goes where it would
    set('git@github.com:acme/widgets.git');
    assert.strictEqual(goesTo(signIn(TOKEN, { env: base }).env), 'ssh://git@ssh.github.com:443/acme/widgets.git');
  }
  console.log('SIGN-IN OK');
} catch (e) { console.error(e); process.exitCode = 1; } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
