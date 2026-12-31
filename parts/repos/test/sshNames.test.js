'use strict';
// A clone whose origin has a host of the user's own, a name for github.com in ~/.ssh/config, as people with two GitHub
// accounts have: which repo it is of, and that a workspace's scan lists it.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { makeMemento } = require('./stubs.js');
const { createLocalRepos, parseOrigin } = require('../src/localRepos.js');

const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ssh-names-'));
const put = (name, ...lines) => {
  fs.mkdirSync(path.dirname(path.join(home, name)), { recursive: true });
  fs.writeFileSync(path.join(home, name), lines.join('\n') + '\n');
};
const config = (...lines) => put('.ssh/config', ...lines);
const of = (url) => parseOrigin(url, home);
const NICK = 'git@github.com-work:acme/app.git';

try {
  // no config at all, or one that says nothing of the name
  assert.strictEqual(of(NICK), null);
  config('Host other', '  HostName github.com');
  assert.strictEqual(of(NICK), null, 'a name the config does not have');

  // the name, in each way an address is written
  config('Host github.com-work', '  HostName github.com', '  User git');
  assert.strictEqual(of(NICK), 'acme/app');
  assert.strictEqual(of('git@github.com-work:acme/app'), 'acme/app');
  assert.strictEqual(of('github.com-work:acme/app.git'), 'acme/app', 'the user from the config');
  assert.strictEqual(of('ssh://git@github.com-work/acme/app.git'), 'acme/app');
  assert.strictEqual(of('ssh://git@github.com-work:22/acme/app'), 'acme/app');
  assert.strictEqual(of('git@github.com-work:/acme/app.git'), 'acme/app');
  // what is no GitHub repo over ssh
  assert.strictEqual(of('https://github.com-work/acme/app.git'), null, 'only ssh reads that config');
  assert.strictEqual(of('mia@github.com-work:acme/app.git'), null, 'GitHub is git@ alone');
  assert.strictEqual(of('ssh://mia@github.com-work/acme/app.git'), null);
  assert.strictEqual(of('git@github.com-work:acme/app/more.git'), null);
  assert.strictEqual(of('git@github.com-work:app.git'), null);

  // GitHub's own second host, for networks that close port 22
  assert.strictEqual(of('ssh://git@ssh.github.com:443/acme/app.git'), 'acme/app');
  config('Host work', '  HostName ssh.github.com', '  Port 443');
  assert.strictEqual(of('git@work:acme/app.git'), 'acme/app');

  // a name that leads elsewhere, however it looks
  config('Host github.com-work', '  HostName git.example.com');
  assert.strictEqual(of(NICK), null);
  config('Host github.com-work', '  HostName github.com.example.com');
  assert.strictEqual(of(NICK), null);

  // the first HostName that holds for the name counts, as with ssh
  config('Host github.com-work', '  HostName git.example.com', 'Host *', '  HostName github.com');
  assert.strictEqual(of(NICK), null);
  config('Host mia', '  HostName git.example.com', '', 'Host github.com-*', '  HostName github.com');
  assert.strictEqual(of(NICK), 'acme/app', 'a pattern');
  config('Host github.com-wor?', '  HostName github.com');
  assert.strictEqual(of(NICK), 'acme/app', 'a ? is one character');
  config('Host github.com-work', '  HostName github.com');
  assert.strictEqual(of('git@githubxcom-work:acme/app.git'), null, 'a dot is a dot');
  config('Host *github.com-work', '  HostName github.com');
  assert.strictEqual(of(NICK), 'acme/app');
  config('Host github.com-* !github.com-work', '  HostName github.com');
  assert.strictEqual(of(NICK), null, 'a name taken out');
  assert.strictEqual(of('git@github.com-home:acme/app.git'), 'acme/app');
  config('Host mia github.com-work ben', '  HostName github.com');
  assert.strictEqual(of(NICK), 'acme/app', 'one of several names');
  config('HostName github.com');
  assert.strictEqual(of(NICK), 'acme/app', 'before the first Host, for every name');

  // the ways a line can be written
  config('# mine', 'host "github.com-work" # the work one', '\thostname=GitHub.com');
  assert.strictEqual(of(NICK), 'acme/app');
  config('Host github.com-work', '  #HostName github.com');
  assert.strictEqual(of(NICK), null, 'a remark');
  config('Host mia # not github.com-work', '  HostName github.com');
  assert.strictEqual(of(NICK), null, 'a name in a remark');
  put('.ssh/config', 'Host github.com-work\r', '  HostName = github.com\r');
  assert.strictEqual(of(NICK), 'acme/app');
  config('Host github.com', '  IdentityFile ~/.ssh/one', 'Host *.com', '  HostName %h');
  assert.strictEqual(of('git@github.com:acme/app.git'), 'acme/app');
  config('Host github', '  HostName %h.com');
  assert.strictEqual(of('git@github:acme/app.git'), 'acme/app', 'ssh writes the name for %h');

  // a Match: one that may hold and has a HostName leaves the answer open, so the clone is not taken for GitHub's
  config('Match host github.com-work', '  HostName github.com');
  assert.strictEqual(of(NICK), null);
  config('Match exec "true"', '  HostName git.example.com', 'Host github.com-work', '  HostName github.com');
  assert.strictEqual(of(NICK), null);
  config('Match exec "true"', '  User git', 'Host github.com-work', '  HostName github.com');
  assert.strictEqual(of(NICK), 'acme/app', 'one with no HostName changes nothing');
  config('Match originalhost mia,ben exec "true"', '  HostName git.example.com', 'Host github.com-work', '  HostName github.com');
  assert.strictEqual(of(NICK), 'acme/app', 'one for other names');
  config('Match originalhost mia,github.com-* exec "true"', '  HostName git.example.com', 'Host github.com-work', '  HostName github.com');
  assert.strictEqual(of(NICK), null);
  config('Match all', '  HostName git.example.com', 'Host github.com-work', '  HostName github.com');
  assert.strictEqual(of(NICK), null);
  config('Match exec "true" originalhost mia', '  HostName git.example.com', 'Host github.com-work', '  HostName github.com');
  assert.strictEqual(of(NICK), 'acme/app', 'the names anywhere in it');
  config('Match exec "true" originalhost github.com-work', '  HostName git.example.com', 'Host github.com-work', '  HostName github.com');
  assert.strictEqual(of(NICK), null);
  config('Match final', '  HostName github.com');
  assert.strictEqual(of(NICK), null);
  config('Match ALL', '  HostName github.com');
  assert.strictEqual(of(NICK), 'acme/app');
  put('.ssh/there', 'HostName git.example.com');
  put('.ssh/github', 'HostName github.com');
  config('Match exec "true"', '  Include github');
  assert.strictEqual(of(NICK), null);
  config('Match exec "true"', '  Include there', 'Host github.com-work', '  HostName github.com');
  assert.strictEqual(of(NICK), null);

  // names as patterns have them, whole, and quick for a pattern with many *
  config('Host work', '  HostName github.com');
  assert.strictEqual(of('git@mywork:acme/app.git'), null);
  assert.strictEqual(of('git@works:acme/app.git'), null);
  config('Host wor?', '  HostName github.com');
  assert.strictEqual(of('git@works:acme/app.git'), null);
  assert.strictEqual(of('git@wor:acme/app.git'), null);
  config('Host *-w*-x*', '  HostName github.com');
  assert.strictEqual(of('git@a-w-wo-xy:acme/app.git'), 'acme/app');
  assert.strictEqual(of('git@a-w-wo-:acme/app.git'), null);
  config('Host git*', '  HostName github.com');
  assert.strictEqual(of('git@git:acme/app.git'), 'acme/app', 'a * for nothing at all');
  config('Host ab*ba', '  HostName github.com');
  assert.strictEqual(of('git@aba:acme/app.git'), null, 'no letter counts twice');
  config('Host *a*a*a*a*b', '  HostName github.com');
  const began = Date.now();
  assert.strictEqual(of(`git@${'a'.repeat(5000)}:acme/app.git`), null);
  assert.ok(Date.now() - began < 5000, 'no time to speak of');
  config('Host *', '  HostName %h');
  assert.strictEqual(of("git@github.com$':acme/app.git"), null, 'the name stands as it is');

  // Include: beside the config, by a full path or ~, a pattern; and only where its Host holds
  put('.ssh/config.d/10-work', 'Host github.com-work', '  HostName github.com');
  config('Include config.d/*');
  assert.strictEqual(of(NICK), 'acme/app');
  config('Include ~/.ssh/config.d/10-work');
  assert.strictEqual(of(NICK), 'acme/app');
  config(`Include nowhere "${path.join(home, '.ssh', 'config.d', '10-work')}"`);
  assert.strictEqual(of(NICK), 'acme/app');
  config('Host mia', '  Include config.d/*');
  assert.strictEqual(of(NICK), null);
  config('Host github.com-work', '  Include config.d/20-mia', '  HostName github.com');
  put('.ssh/config.d/20-mia', 'Host mia', '  HostName git.example.com');
  assert.strictEqual(of(NICK), 'acme/app', 'the Host around an Include still holds after it');
  config('Include config', 'Host github.com-work', '  HostName github.com');
  assert.strictEqual(of(NICK), 'acme/app', 'one that includes itself ends, and the rest of it counts');
  fs.rmSync(path.join(home, '.ssh', 'config.d'), { recursive: true });
  config('Include config.d/*', 'Include config.d/one', 'Host github.com-work', '  HostName github.com');
  assert.strictEqual(of(NICK), 'acme/app', 'no such folder, no such file');
  // three that include each other
  config('Include a');
  put('.ssh/a', 'Include b');
  put('.ssh/b', 'Include config a c', 'Host github.com-work', '  HostName github.com');
  assert.strictEqual(of(NICK), 'acme/app');
  // of a pattern's files each counts, by name, and neither a hidden one nor one it doesn't fit
  config('Include config.d/*.conf');
  put('.ssh/config.d/.0.conf', 'HostName git.example.com');
  put('.ssh/config.d/0.conf.old', 'HostName git.example.com');
  for (const n of [9, 8, 7, 6, 5, 4, 3]) put(`.ssh/config.d/${n}.conf`, 'Host github.com-work', '  HostName git.example.com');
  put('.ssh/config.d/2.conf', 'Host github.com-work', '  HostName github.com');
  put('.ssh/config.d/1.conf', 'Host mia', '  HostName git.example.com');
  assert.strictEqual(of(NICK), 'acme/app');
  const { readdirSync } = fs;   // a folder's files come in any order
  fs.readdirSync = (...a) => readdirSync(...a).reverse();
  try { assert.strictEqual(of(NICK), 'acme/app'); } finally { fs.readdirSync = readdirSync; }
  config('Include config.d/.0*');
  assert.strictEqual(of(NICK), null);
  put('.ssh/config.d/.0.conf', 'HostName github.com');
  assert.strictEqual(of(NICK), 'acme/app', 'a hidden one that is asked for');
  // another line's file is not read as config
  put('.ssh/key', 'HostName github.com');
  config('IdentityFile ~/.ssh/key');
  assert.strictEqual(of(NICK), null);
  // a HostName with nothing after it is none
  config('HostName ', 'Host github.com-work', '  HostName github.com');
  assert.strictEqual(of(NICK), 'acme/app');

  // the user's own home, when none is said, as everywhere but in the scan
  const was = process.env.HOME;
  process.env.HOME = home;
  try { if (os.homedir() === home) assert.strictEqual(parseOrigin(NICK), 'acme/app'); } finally { if (was === undefined) delete process.env.HOME; else process.env.HOME = was; }

  // the scan of a workspace: the clone is listed as its repo's copy
  config('Host github.com-work', '  HostName github.com');
  put('src/app/.git/config', '[remote "origin"]', `\turl = ${NICK}`);
  put('src/elsewhere/.git/config', '[remote "origin"]', '\turl = git@unknown:acme/other.git');
  const local = createLocalRepos({ memento: makeMemento(), home });
  local.scan('~/src');
  assert.deepStrictEqual(local.checkoutsOf('acme/app').map((c) => c.path), [path.join(home, 'src', 'app')]);
  assert.deepStrictEqual([...local.all().keys()], ['acme/app']);
} finally { fs.rmSync(home, { recursive: true, force: true }); }

console.log('sshNames.test.js ok');
