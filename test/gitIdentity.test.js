'use strict';
// The company's address in git (src/gitIdentity.js), against the real git, in homes of the test's own: what a commit in a
// repo with a given remote would carry. On a git before 2.36, which ignores the rules, only what is written is checked.
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile, execFileSync } = require('node:child_process');
const { setCompanyGitAddress, gitAddressLine, tooOld } = require('../src/gitIdentity');

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agentic-works-git-'));
process.on('exit', () => fs.rmSync(root, { recursive: true, force: true }));
let n = 0;
/** A home of its own, and git's environment there: no system config, no global config but this home's. */
function home() {
  const h = path.join(root, `h${n++}`);
  fs.mkdirSync(h);
  const env = { ...process.env, HOME: h, XDG_CONFIG_HOME: path.join(h, '.config'), GIT_CONFIG_NOSYSTEM: '1' };
  for (const k of ['GIT_CONFIG_GLOBAL', 'GIT_CONFIG_SYSTEM', 'GIT_DIR', 'GIT_WORK_TREE', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_EMAIL', 'EMAIL']) delete env[k];
  return { home: h, env };
}
const git = (h, args, cwd) => execFileSync('git', args, { cwd: cwd || h.home, env: h.env, encoding: 'utf8' }).trim();
const maybe = (h, args) => { try { return git(h, args); } catch { return ''; } };
/** The address git gives a commit in a new repo with this remote ('' for none), made in `under` (a folder of the home). */
function addressIn(h, remote, under = '') {
  const parent = path.join(h.home, under);
  fs.mkdirSync(parent, { recursive: true });
  const r = fs.mkdtempSync(path.join(parent, 'repo-'));
  git(h, ['init', '-q'], r);
  if (remote) git(h, ['remote', 'add', 'origin', remote], r);
  try { return git(h, ['config', 'user.email'], r); } catch { return ''; }
}
const OWN = (h) => path.join(h.home, '.config', 'agentic-works', 'company.gitconfig');
const GLOBAL = (h) => path.join(h.home, '.gitconfig');
const rules = (h) => maybe(h, ['config', '--global', '--get-regexp', '^includeif\\.hasconfig:']).split('\n').filter(Boolean);
const VERSION = execFileSync('git', ['--version'], { encoding: 'utf8' }).trim();
const WORKS = !tooOld(VERSION);   // this git reads the rules
const A = 'first.last@acme.example';
const ME = 'me@home.example';
const save = (h, address = A, orgs = ['acme-co']) => setCompanyGitAddress(address, orgs, h);
// a save's answer; changed: it changed what git does (the address, git's default, or a rule written)
const done = (orgs, defaultSet = false, changed = true) => ({ ok: true, orgs, defaultSet, tooOld: !WORKS, version: VERSION, changed });
const LOCK = (h) => path.join(h.home, '.config', 'agentic-works', 'company.gitconfig.saving');
const there = (p) => { try { fs.lstatSync(p); return true; } catch { return false; } };   // a link to nothing counts
const MODULE = path.join(__dirname, '..', 'src', 'gitIdentity.js');
// a save in a window of its own (another process); one still running after `timeout` ms is stopped: { error } then
function inWindow(h, timeout = 0) {
  const script = `require(${JSON.stringify(MODULE)}).setCompanyGitAddress(${JSON.stringify(A)}, ['acme-co'], { home: process.env.HOME })`
    + '.then((r) => process.stdout.write(JSON.stringify(r)))';
  return new Promise((resolve) => {
    execFile(process.execPath, ['-e', script], { env: h.env, timeout }, (e, out) => resolve(e ? { error: String(e) } : JSON.parse(out)));
  });
}
/** What a repo with this remote commits as, where this git reads the rules. */
function commitsAs(h, remote, want, under) {
  if (WORKS) assert.strictEqual(addressIn(h, remote, under), want, `${remote || 'no remote'}${under ? ` in ~/${under}` : ''}`);
}

// every form a remote on the organization takes, in any case, as GitHub takes the name in any
const COMPANY = [
  'https://github.com/acme-co/tools.git', 'https://github.com/Acme-Co/tools.git', 'https://me@github.com/acme-co/tools.git',
  'https://x-access-token:abc@github.com/acme-co/tools.git', 'git@github.com:acme-co/tools.git', 'git@github.com:ACME-CO/tools.git',
  'git@github.com-work:acme-co/tools.git', 'gh-work:acme-co/tools.git', 'org-123@github.com:acme-co/tools.git',
  'ssh://git@github.com/acme-co/tools.git', 'ssh://git@github.com-work/acme-co/tools.git', 'ssh://git@ssh.github.com:443/acme-co/tools.git',
];
// not the organization's: a repo named like it, an organization whose name starts like it, someone else's, https on
// another host, a folder, none
const OTHER = ['https://github.com/someone/acme-co.git', 'https://github.com/acme-co-fork/tools.git', 'git@github.com:someone/tools.git',
  'https://gitlab.com/acme-co/tools.git', '/srv/git/acme-co/tools.git', 'file:///srv/git/acme-co/tools.git', ''];

(async () => {
  // the company's repos commit as the saved address; every other repo keeps git's default, and nothing else changes
  {
    const h = home();
    fs.writeFileSync(GLOBAL(h), '# mine\n[user]\n  email   =   me@home.example\n[alias]\n\tst = status   # short\n');
    const was = fs.readFileSync(GLOBAL(h), 'utf8');
    const r = await save(h);
    assert.deepStrictEqual(r, done(['acme-co']));
    for (const remote of COMPANY) commitsAs(h, remote, A);
    for (const remote of OTHER) commitsAs(h, remote, ME);
    // an ssh remote of that name on another host counts too: an alias can't be told from one
    commitsAs(h, 'git@gitlab.com:acme-co/tools.git', A);
    // the address is in a file of Agentic Works' own, which says what it is; the global config only gains the rules
    assert.ok(fs.readFileSync(OWN(h), 'utf8').startsWith('#'), 'it says what it is');
    assert.strictEqual(git(h, ['config', '--file', OWN(h), 'user.email']), A);
    const after = fs.readFileSync(GLOBAL(h), 'utf8');
    assert.ok(after.startsWith(was), 'what was there stays as it was');
    assert.strictEqual(rules(h).length, 4, 'one rule for each form of remote');
    assert.ok(rules(h).every((l) => l.endsWith(' ~/.config/agentic-works/company.gitconfig')), rules(h).join('\n'));
    // saving again changes nothing there
    assert.deepStrictEqual(await save(h), { ...r, changed: false });
    assert.strictEqual(fs.readFileSync(GLOBAL(h), 'utf8'), after, 'saved twice: the global config as it was');
    // another address: the company's repos follow it; git's default is not the company's, so it stays
    assert.strictEqual((await save(h, 'other.name@acme.example')).defaultSet, false);
    commitsAs(h, COMPANY[0], 'other.name@acme.example');
    commitsAs(h, OTHER[0], ME);
    assert.strictEqual(rules(h).length, 4);
  }
  // git with no address at all: the saved one becomes its default too, and follows a later save
  {
    const h = home();
    assert.deepStrictEqual(await save(h), done(['acme-co'], true));
    assert.strictEqual(git(h, ['config', '--global', 'user.email']), A);
    for (const remote of [...COMPANY, ...OTHER]) commitsAs(h, remote, A);
    assert.strictEqual((await save(h, 'other.name@acme.example')).defaultSet, true);
    assert.strictEqual(git(h, ['config', '--global', 'user.email']), 'other.name@acme.example');
    // once the person sets a default of their own, a later save leaves it; and it doesn't override the rules: git
    // changes it where it was set, above them
    git(h, ['config', '--global', 'user.email', ME]);
    assert.strictEqual((await save(h)).defaultSet, false);
    assert.strictEqual(git(h, ['config', '--global', 'user.email']), ME);
    commitsAs(h, COMPANY[4], A);
    commitsAs(h, OTHER[2], ME);
  }
  // addresses of the person's own in included files (here by folder): git's default is theirs to set, and stays unset
  {
    const h = home();
    fs.writeFileSync(path.join(h.home, '.gitconfig-personal'), `[user]\n\temail = ${ME}\n`);
    git(h, ['config', '--global', 'includeIf.gitdir:~/personal/.path', '~/.gitconfig-personal']);
    assert.deepStrictEqual(await save(h), done(['acme-co']));
    assert.strictEqual(maybe(h, ['config', '--global', 'user.email']), '', 'no default set');
    commitsAs(h, OTHER[2], ME, 'personal');
    commitsAs(h, OTHER[2], '');
    commitsAs(h, COMPANY[0], A);
  }
  // no default wanted (user.useConfigOnly), or an address from EMAIL: none set either
  {
    const h = home();
    git(h, ['config', '--global', 'user.useConfigOnly', 'true']);
    assert.deepStrictEqual(await save(h), done(['acme-co']));
    assert.strictEqual(maybe(h, ['config', '--global', 'user.email']), '');
    commitsAs(h, COMPANY[0], A);
    const e = home();
    e.env.EMAIL = ME;
    assert.deepStrictEqual(await save(e), done(['acme-co']));
    assert.strictEqual(maybe(e, ['config', '--global', 'user.email']), '');
  }
  // several organizations: a rule for each form of each
  {
    const h = home();
    git(h, ['config', '--global', 'user.email', ME]);
    assert.deepStrictEqual(await save(h, A, ['acme-co', 'Acme-Labs']), done(['acme-co', 'Acme-Labs']));
    commitsAs(h, 'https://github.com/acme-labs/x.git', A);
    commitsAs(h, 'git@github.com:acme-co/x.git', A);
    assert.strictEqual(rules(h).length, 8);
  }
  // the same, with those includes in $XDG_CONFIG_HOME/git/config beside a ~/.gitconfig (`git config --global` reads
  // only the latter, git reads both): no default either
  {
    const h = home();
    fs.mkdirSync(path.join(h.home, '.config', 'git'), { recursive: true });
    fs.writeFileSync(path.join(h.home, '.config', 'git', 'config'), '[includeIf "gitdir:~/personal/"]\n\tpath = ~/.gitconfig-personal\n');
    fs.writeFileSync(path.join(h.home, '.gitconfig-personal'), `[user]\n\temail = ${ME}\n`);
    fs.writeFileSync(GLOBAL(h), '[alias]\n\tst = status\n');
    assert.deepStrictEqual(await save(h), done(['acme-co']));
    assert.strictEqual(maybe(h, ['config', '--global', 'user.email']), '', 'no default set');
    commitsAs(h, OTHER[2], ME, 'personal');
    commitsAs(h, COMPANY[0], A);
  }
  // git's default written after the rules (the person took their address out, which takes the emptied [user] out, and
  // git then has none): the rules move after it, so a default the person sets later doesn't override them
  {
    const h = home();
    git(h, ['config', '--global', 'user.email', ME]);
    await save(h);
    git(h, ['config', '--global', '--unset', 'user.email']);
    assert.deepStrictEqual(await save(h), done(['acme-co'], true));
    git(h, ['config', '--global', 'user.email', ME]);
    commitsAs(h, COMPANY[0], A);
    commitsAs(h, OTHER[2], ME);
    assert.strictEqual(rules(h).length, 4);
  }
  // a user.email or an include the person added after the rules wins over them until the next save, which moves the
  // rules after it; what the person added stays as it is
  {
    const h = home();
    git(h, ['config', '--global', 'user.email', ME]);
    await save(h);
    fs.appendFileSync(GLOBAL(h), '[user]\n\temail = late@home.example\n');
    fs.writeFileSync(path.join(h.home, '.gitconfig-github'), '[user]\n\temail = gh@home.example\n');
    git(h, ['config', '--global', 'includeIf.hasconfig:remote.*.url:https://github.com/**.path', '~/.gitconfig-github']);
    commitsAs(h, COMPANY[0], 'gh@home.example');
    commitsAs(h, COMPANY[4], 'late@home.example');
    assert.deepStrictEqual(await save(h), done(['acme-co']));
    for (const remote of COMPANY) commitsAs(h, remote, A);
    commitsAs(h, 'https://github.com/someone/tools.git', 'gh@home.example');
    commitsAs(h, OTHER[2], 'late@home.example');
    assert.strictEqual(rules(h).filter((l) => l.endsWith(' ~/.config/agentic-works/company.gitconfig')).length, 4, 'ours, once each');
    const after = fs.readFileSync(GLOBAL(h), 'utf8');
    assert.ok(after.includes('[user]\n\temail = late@home.example\n') && after.includes('path = ~/.gitconfig-github'), after);
    assert.deepStrictEqual(await save(h), done(['acme-co'], false, false));
    assert.strictEqual(fs.readFileSync(GLOBAL(h), 'utf8'), after, 'once moved, a save changes nothing there');
  }
  // an include of the person's own after the rules, alone, moves them too
  {
    const h = home();
    git(h, ['config', '--global', 'user.email', ME]);
    await save(h);
    fs.writeFileSync(path.join(h.home, '.gitconfig-github'), '[user]\n\temail = gh@home.example\n');
    git(h, ['config', '--global', 'includeIf.hasconfig:remote.*.url:https://github.com/**.path', '~/.gitconfig-github']);
    commitsAs(h, COMPANY[0], 'gh@home.example');
    assert.deepStrictEqual(await save(h), done(['acme-co']));
    commitsAs(h, COMPANY[0], A);
    commitsAs(h, 'https://github.com/someone/tools.git', 'gh@home.example');
  }
  // a comment beside a rule's section keeps its header when the rule's line is taken out, and git adds the line under
  // that header again: a rule that couldn't be moved is said, and the comment stays
  {
    const h = home();
    git(h, ['config', '--global', 'user.email', ME]);
    await save(h);
    fs.appendFileSync(GLOBAL(h), '# added by me\n[user]\n\temail = late@home.example\n');
    const r = await save(h);
    assert.deepStrictEqual([r.ok, r.stuck], [true, true], JSON.stringify(r));
    commitsAs(h, COMPANY[0], A);
    assert.ok(fs.readFileSync(GLOBAL(h), 'utf8').includes('# added by me\n[user]\n'), 'the comment stays');
  }
  // ... and when the rule stuck is the https one, which git is asked about, the line still says what to move
  {
    const h = home();
    git(h, ['config', '--global', 'user.email', ME]);
    await save(h);
    const text = fs.readFileSync(GLOBAL(h), 'utf8');
    const header = text.split('\n').find((l) => l.startsWith('[includeIf "hasconfig:remote.*.url:https://github.com/'));
    fs.writeFileSync(GLOBAL(h), `${text.replace(`${header}\n`, `${header}\n\t# mine\n`)}[user]\n\temail = late@home.example\n`);
    const r = await save(h);
    assert.deepStrictEqual([r.ok, r.stuck], [true, true], JSON.stringify(r));
    if (WORKS) {
      assert.deepStrictEqual(r.shadowed, { orgs: ['acme-co'], by: 'late@home.example' });
      assert.match(gitAddressLine(r, A), /^Git: a user\.email or include after the rules for acme-co repos .* Move the \[includeIf\] sections/);
    }
  }
  // a setting git reads after its config files (here from the environment) still wins: the answer says what the
  // company's repos commit as instead
  {
    const h = home();
    git(h, ['config', '--global', 'user.email', ME]);
    Object.assign(h.env, { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'user.email', GIT_CONFIG_VALUE_0: 'env@home.example' });
    const r = await save(h);
    assert.deepStrictEqual(r, WORKS ? { ...done(['acme-co']), shadowed: { orgs: ['acme-co'], by: 'env@home.example' } } : done(['acme-co']));
  }
  // git's config locked a moment (another git, another window, writing it): the save waits for it
  {
    const h = home();
    git(h, ['config', '--global', 'user.email', ME]);
    const lock = `${GLOBAL(h)}.lock`;
    fs.writeFileSync(lock, '');
    setTimeout(() => fs.rmSync(lock, { force: true }), 400);
    assert.deepStrictEqual(await save(h), done(['acme-co']));
    assert.strictEqual(rules(h).length, 4);
  }
  // a rule written twice (two windows saving at once) is made one at the next save; saves at once in one window
  // (a double click) take turns
  {
    const h = home();
    git(h, ['config', '--global', 'user.email', ME]);
    await save(h);
    const key = rules(h)[0].split(' ')[0];
    git(h, ['config', '--global', '--add', key, '~/.config/agentic-works/company.gitconfig']);
    assert.strictEqual(rules(h).length, 5);
    await save(h);
    assert.strictEqual(rules(h).length, 4, 'made one');
    const all = await Promise.all([save(h), save(h, 'other.name@acme.example'), save(h)]);
    assert.ok(all.every((r) => r.ok), JSON.stringify(all));
    assert.strictEqual(rules(h).length, 4);
    assert.ok(fs.readFileSync(OWN(h), 'utf8').startsWith('#'));
    assert.strictEqual(git(h, ['config', '--file', OWN(h), 'user.email']), A, 'the last save is the one kept');
  }
  // two windows saving at once (two processes): one waits for the other, so the rules are written once and only one
  // of them changed git
  {
    for (let i = 0; i < 5; i++) {
      const h = home();
      git(h, ['config', '--global', 'user.email', ME]);
      const both = await Promise.all([inWindow(h), inWindow(h)]);
      assert.ok(both.every((r) => r.ok), JSON.stringify(both));
      assert.strictEqual(both.filter((r) => r.changed).length, 1, JSON.stringify(both));
      assert.strictEqual(rules(h).length, 4);
      assert.ok(!fs.existsSync(LOCK(h)), 'the lock is gone');
    }
  }
  // the lock another window holds is waited on; one left by a window that stopped mid-save is taken over
  {
    const h = home();
    git(h, ['config', '--global', 'user.email', ME]);
    fs.mkdirSync(path.dirname(LOCK(h)), { recursive: true });
    fs.writeFileSync(LOCK(h), '1\n');
    setTimeout(() => fs.rmSync(LOCK(h), { force: true }), 300);
    const t0 = Date.now();
    assert.strictEqual((await save(h)).ok, true);
    assert.ok(Date.now() - t0 >= 250, 'waited for it');
    fs.writeFileSync(LOCK(h), '1\n');
    const old = new Date(Date.now() - 60000);
    fs.utimesSync(LOCK(h), old, old);
    const t1 = Date.now();
    assert.strictEqual((await save(h, 'other.name@acme.example')).ok, true);
    assert.ok(Date.now() - t1 < 5000, 'not waited on');
    assert.ok(!fs.existsSync(LOCK(h)), 'the lock is gone');
    // one from the future (the clock set back since) is taken over too
    fs.writeFileSync(LOCK(h), '1\n');
    const later = new Date(Date.now() + 3600000);
    fs.utimesSync(LOCK(h), later, later);
    const t2 = Date.now();
    assert.strictEqual((await save(h)).ok, true);
    assert.ok(Date.now() - t2 < 5000, 'not waited on');
    assert.ok(!fs.existsSync(LOCK(h)), 'the lock is gone');
  }
  // a lock that is a link to nothing (creating it says it is there, stat says it isn't): taken over by its own age,
  // never spun on (the save is in a process of its own, stopped if it doesn't end). Not on Windows, where making a
  // link takes a privilege.
  if (process.platform !== 'win32') {
    const h = home();
    git(h, ['config', '--global', 'user.email', ME]);
    fs.mkdirSync(path.dirname(LOCK(h)), { recursive: true });
    fs.symlinkSync(path.join(h.home, 'nowhere'), LOCK(h));
    const old = new Date(Date.now() - 60000);
    fs.lutimesSync(LOCK(h), old, old);
    const t0 = Date.now();
    const r = await inWindow(h, 15000);
    assert.strictEqual(r.ok, true, JSON.stringify(r));
    assert.ok(Date.now() - t0 < 10000, 'not waited on');
    assert.ok(!there(LOCK(h)), 'the lock is gone');
  }
  // a save so slow that another window took its lock over leaves that window's lock alone
  if (process.platform !== 'win32') {
    const h = home();
    git(h, ['config', '--global', 'user.email', ME]);
    const slow = path.join(h.home, 'slow-git');
    fs.writeFileSync(slow, '#!/bin/sh\n[ "$1" = "--version" ] && sleep 0.5\nexec git "$@"\n', { mode: 0o755 });
    const saving = setCompanyGitAddress(A, ['acme-co'], { ...h, git: slow });
    await new Promise((resolve) => setTimeout(resolve, 200));
    assert.ok(there(LOCK(h)), 'held');
    fs.writeFileSync(LOCK(h), '12345\n');   // another window's now
    assert.strictEqual((await saving).ok, true);
    assert.strictEqual(fs.readFileSync(LOCK(h), 'utf8'), '12345\n', 'left alone');
  }
  // Agentic Works' own file spoiled: replaced, as it is rewritten anyway
  {
    const h = home();
    git(h, ['config', '--global', 'user.email', ME]);
    fs.mkdirSync(path.dirname(OWN(h)), { recursive: true });
    fs.writeFileSync(OWN(h), '[user\nemail = \n');
    assert.strictEqual((await save(h)).ok, true);
    commitsAs(h, COMPANY[0], A);
  }
  // no organizations: nothing to do, nothing written
  {
    const h = home();
    assert.strictEqual(await save(h, A, []), null);
    assert.deepStrictEqual(fs.readdirSync(h.home), [], 'no file written');
  }
  // a global config git can't write, no folder for Agentic Works' file, or no git: an answer, never a throw
  {
    const h = home();
    fs.mkdirSync(GLOBAL(h));
    const r = await save(h);
    assert.strictEqual(r.ok, false);
    assert.ok(r.error, 'says why');
    const f = home();
    fs.writeFileSync(path.join(f.home, '.config'), 'a file, not a folder');
    const r2 = await save(f);
    assert.strictEqual(r2.ok, false);
    assert.ok(r2.error, 'says why');
    assert.deepStrictEqual(await setCompanyGitAddress(A, ['acme-co'], { ...home(), git: path.join(root, 'no-such-git') }), { ok: false, error: 'git is not installed' });
  }
  // git before 2.36 doesn't know the rule
  for (const [v, old] of [['git version 2.34.1', true], ['git version 2.35.9', true], ['git version 1.9.0', true], ['git version 2.36.0', false],
    ['git version 2.43.0', false], ['git version 2.39.5 (Apple Git-154)', false], ['git version 3.0.0', false], ['unknown', false]]) {
    assert.strictEqual(tooOld(v), old, v);
  }
  // the line Get started shows under the email box
  assert.strictEqual(gitAddressLine(null, A), '');
  assert.strictEqual(gitAddressLine({ ok: true, orgs: ['acme-co'], defaultSet: false, tooOld: false }, A),
    'Git: your commits in acme-co repos use first.last@acme.example.');
  assert.strictEqual(gitAddressLine({ ok: true, orgs: ['acme-co', 'acme-labs', 'acme-ops'], defaultSet: true, tooOld: false }, A),
    'Git: your commits in acme-co, acme-labs and acme-ops repos use first.last@acme.example. Git has no other address of yours, so your other repos use it too.');
  assert.strictEqual(gitAddressLine({ ok: true, orgs: ['acme-co', 'acme-labs'], defaultSet: false, tooOld: true, version: 'git version 2.34.1' }, A),
    'Git 2.34.1 is too old to tell repos apart by their remote: from git 2.36, your commits in acme-co and acme-labs repos use first.last@acme.example.');
  assert.strictEqual(gitAddressLine({ ok: true, orgs: ['acme-co'], defaultSet: true, tooOld: true, version: 'git version 2.25.1' }, A),
    'Git 2.25.1 is too old to tell repos apart by their remote: from git 2.36, your commits in acme-co repos use first.last@acme.example. Git has no other address of yours, so your other repos use it too.');
  assert.strictEqual(gitAddressLine({ ok: true, orgs: ['acme-co'], defaultSet: false, tooOld: false, shadowed: { orgs: ['acme-co'], by: 'late@home.example' } }, A),
    'Git: your commits in acme-co repos still use late@home.example: another git setting wins over the rule.');
  const STUCK = 'Git: a user.email or include after the rules for acme-co repos in your global git config may win over them, and they'
    + ' couldn\'t all be moved after it. Move the [includeIf] sections whose path is ~/.config/agentic-works/company.gitconfig'
    + ' to the end of that file.';
  assert.strictEqual(gitAddressLine({ ok: true, orgs: ['acme-co'], defaultSet: false, tooOld: false, stuck: true }, A), STUCK);
  // stuck wins over shadowed (a stuck rule is what the person's address after it shadows), and where the line doesn't
  // name the address, git's default becoming it is said as the failure line says it
  assert.strictEqual(gitAddressLine({ ok: true, orgs: ['acme-co'], defaultSet: false, tooOld: false, stuck: true, shadowed: { orgs: ['acme-co'], by: 'late@home.example' } }, A), STUCK);
  assert.strictEqual(gitAddressLine({ ok: true, orgs: ['acme-co'], defaultSet: true, tooOld: false, stuck: true }, A),
    `${STUCK} Git's default is first.last@acme.example now.`);
  assert.strictEqual(gitAddressLine({ ok: true, orgs: ['acme-co'], defaultSet: true, tooOld: false, shadowed: { orgs: ['acme-co'], by: 'env@home.example' } }, A),
    'Git: your commits in acme-co repos still use env@home.example: another git setting wins over the rule. Git\'s default is first.last@acme.example now.');
  assert.strictEqual(gitAddressLine({ ok: false, error: 'git is not installed' }, A), 'Git: your address isn\'t set for your company\'s repos (git is not installed).');
  assert.strictEqual(gitAddressLine({ ok: false, error: 'could not lock config file', defaultSet: true }, A),
    'Git: your address isn\'t set for your company\'s repos (could not lock config file). Git\'s default is first.last@acme.example now.');
  console.log('gitIdentity.test.js passed');
})().catch((e) => { console.error(e); process.exit(1); });
