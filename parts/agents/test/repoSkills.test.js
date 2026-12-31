'use strict';
// Which repos a chat gets, and what each has (note 253, src/repoSkills.js): the workspaces looked through, a repo's
// skills, commands and sub-agents, the repo that the chat works in, and the six rules. On real files, in a temp folder.
// a run that stops before it prints 'REPOSKILLS OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
process.env.HOME = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'aw-repos-home-'));
const assert = require('assert');
const fs = require('fs'), path = require('path');
const { MAX_BYTES } = require('../src/repoCopies');
const { readCopy } = require('../src/keepCopies');
const { OWN, originKey, scanClones, isForServers, namesOf, readItems, hereOf, decide } = require('../src/repoSkills');
const { w, LATER, write, link, words, configOf, repo, disk, failing, watched } = require('./repoFolders');

const REAL = { setTimeout, clearTimeout };
/** Wait for what takes some ticks; the assertion after it says if it never came. */
const until = async (there) => { for (let i = 0; i < 4000 && !there(); i++) await new Promise((r) => REAL.setTimeout(r, 5)); };
/** The module's timers from now on. They go off when the test says so: how fast the computer is changes nothing. */
function ownTimers() {
  const timers = [];
  globalThis.setTimeout = (f, ms, ...a) => {
    const t = { ms, unref() { t.isLoose = true; return t; }, goOff() { if (!t.isGone) f(...a); t.isGone = true; } };
    timers.push(t);
    return t;
  };
  globalThis.clearTimeout = (t) => { t.isGone = true; };
  return timers;
}

(async () => {
  // ---- Claude Code's own names
  const SKILLS = 'batch claude-api claude-approvals code-review dataviz debug deep-research doctor eval-builder fewer-permission-prompts init insights '
    + 'keybindings-help loop plugin-authoring run run-skill-generator schedule security-review simplify team-onboarding update-config verify workflow-authoring';
  const COMMANDS = 'agents auto-mode-setup autocompact clear color compact config context effort fast focus goal heapdump list-agents mcp model output-style '
    + 'recap reload-plugins reload-skills rename usage __remote-workflow workflow-launch-exec reset new cost stats settings name peers';
  const AGENTS = 'claude Explore fork general-purpose Plan statusline-setup web-fetch';
  assert.deepStrictEqual([OWN.skills, OWN.commands, OWN.agents].map((names) => [...names].join(' ')), [SKILLS, COMMANDS, AGENTS]);

  // ---- an address: the same for each way to write it, and nothing of a user, a password or a token in it
  const PASSWORD = 'made-up', SIGN = '@';
  for (const a of ['git@github.com:acme/server.git', 'https://github.com/acme/server', 'ssh://git@github.com/Acme/server.git/', 'github.com:acme/server',
    'git@github.com:/acme/server.git', 'http://github.com:80/acme/server.git', 'ssh://git@GitHub.com:22/acme/server', 'git://github.com//acme/server.git',
    'git+ssh://git@github.com/acme/server', 'https://github.com/acme/server.git?token=' + PASSWORD, 'https://github.com/acme/server#' + PASSWORD,
    'https://kim' + SIGN + 'github.com/acme/server', 'https://kim:' + PASSWORD + SIGN + 'github.com/acme/server.git',
    'https://kim:' + PASSWORD + SIGN + '1' + SIGN + 'github.com:443/acme/server', 'kim:' + PASSWORD + SIGN + 'github.com:acme/server']) assert.strictEqual(originKey(a), 'github.com/acme/server', a);
  for (const [a, key] of [['git@github.com:1234/server.git', 'github.com/1234/server'], ['https://git.acme.example/scm/~kim/server.git', 'git.acme.example/scm/~kim/server'],
    ['/srv/My Repos/server.git', '/srv/my repos/server'], ['file:///srv/My Repos/server', '/srv/my repos/server'], ['/srv/kim@lee/server', '/srv/kim@lee/server'],
    ['/git/server/.git', '/git/server'], ['C:/git/server', 'c/git/server'],
    // AWS's, which has its profile's name before the repo's
    ...['', 'kim' + SIGN, 'kim:' + PASSWORD + SIGN].map((who) => [`codecommit::us-east-1://${who}Server`, 'codecommit::us-east-1/server'])]) assert.strictEqual(originKey(a), key, a);
  // none; one that leads elsewhere from each clone; one that isn't well-formed, as where a password has a sign in it
  // that ends the host: what comes after the sign would be taken for the place
  for (const a of ['', '../server.git', './server', 'server', 'https://github.com', 'https://github.com/', 'git@github.com:',
    ...['up/1', 'up#1', 'up?1', '/up', '1/up', '1/up?1', '1/up#1', 'a@1/up', '?up', '#up'].map((word) => 'https://kim:' + word + SIGN + 'github.com/acme/server'),
    'kim:up/1' + SIGN + 'github.com:acme/server', ...['up/1', '1' + SIGN + 'up', 'up?1', 'up#1'].map((word) => 'codecommit::us-east-1://kim:' + word + SIGN + 'server')])
    assert.strictEqual(originKey(a), '', a);

  // ---- the workspaces looked through
  const O = { ms: 60000, busy: new Map(), known: new Map(), home: w('users/kim') };
  const pathsOf = async (workspaces, o) => (await scanClones(workspaces, { ...O, ...o })).clones.map((c) => c.path);
  repo('git/widgets', { skills: ['review'] });
  repo('git/server', { origin: 'https://kim:' + PASSWORD + SIGN + 'github.com/acme/server.git', skills: ['review'] });
  repo('work/server', { skills: ['review'], cursor: ['triage'] });
  assert.deepStrictEqual(await pathsOf([w('git'), w('git/widgets'), w('work')]), ['git/server', 'git/widgets', 'work/server'].map(w));
  {
    const { clones, silent } = await scanClones([w('git'), w('work')], O), at = { claude: true, cursor: false };
    assert.deepStrictEqual(clones, [
      { path: w('git/server'), real: w('git/server'), name: 'server', workspace: w('git'), origin: 'github.com/acme/server', ...at },
      { path: w('git/widgets'), real: w('git/widgets'), name: 'widgets', workspace: w('git'), origin: 'github.com/acme/widgets', ...at },
      { path: w('work/server'), real: w('work/server'), name: 'server', workspace: w('work'), origin: 'github.com/acme/server', ...at, cursor: true },
    ]);
    assert(!JSON.stringify(clones).includes(PASSWORD));
    assert.deepStrictEqual([silent, O.busy.size], [[], 0]);
    // the workspaces in their order, whichever is first to answer
    const io = disk({ readdir: async (call, p, ...a) => { if (p === w('git')) await new Promise((r) => { setTimeout(r, 30); }); return call(p, ...a); } });
    assert.deepStrictEqual(await pathsOf([w('git'), w('work')], { io }), clones.map((c) => c.path));
    assert.deepStrictEqual(await pathsOf([w('work'), w('git')]), [w('work/server'), w('git/server'), w('git/widgets')]);
  }
  {
    // each that isn't among them, and why
    write(w('mix/no-git/.claude/skills/x/SKILL.md'), words('x'));
    repo('mix/tree', { skills: ['x'] }); fs.rmSync(w('mix/tree/.git'), { recursive: true }); write(w('mix/tree/.git'), `gitdir: ${w('git/widgets/.git/worktrees/tree')}\n`);
    repo('mix/.hidden', { skills: ['x'] });
    link(w('git/widgets'), w('mix/link'));
    for (const begun of ['agentic-works-partial-123', 'agentic-works-partial', 'gannet-partial-123', 'gannet-partial']) repo('mix/tools.' + begun, { skills: ['x'] });
    repo('mix/deep/server', { skills: ['x'] });
    repo('mix/neither'); write(w('mix/neither/.cursor/rules/x.mdc'), '');
    repo('mix/files'); write(w('mix/files/.claude'), ''); write(w('mix/files/.cursor/skills'), '');
    write(w('mix/notes.md'), ''); repo('mix/named-folder'); fs.mkdirSync(w('mix/named-folder/.mcp.json')); write(w('mix/no-git-named/.mcp.json'), '{}');
    // and each that is: capitals come first, whatever the computer's language. One that only names MCP servers counts
    // for these alone
    repo('mix/named'); write(w('mix/named/.mcp.json'), '{}'); repo('mix/named-cursor'); write(w('mix/named-cursor/.cursor/mcp.json'), '{}');
    repo('mix/empty'); fs.mkdirSync(w('mix/empty/.claude'));
    repo('mix/Local', { origin: '', skills: ['x'] });
    repo('mix/for-cursor', { cursor: ['x'] });
    repo('mix/no-config', { skills: ['x'] }); fs.rmSync(w('mix/no-config/.git/config'));
    repo('mix/not.agentic-works-partial-123.really', { skills: ['x'] });
    const seen = watched(), { clones } = await scanClones([w('mix')], { ...O, io: seen.io });
    assert.deepStrictEqual(clones.map(({ name, origin, claude, cursor }) => [name, origin, claude, cursor]), [
      ['Local', '', true, false], ['empty', 'github.com/acme/empty', true, false], ['for-cursor', 'github.com/acme/for-cursor', false, true],
      ['named', 'github.com/acme/named', false, false], ['named-cursor', 'github.com/acme/named-cursor', false, false],
      ['no-config', '', true, false], ['not.agentic-works-partial-123.really', 'github.com/acme/not.agentic-works-partial-123.really', true, false],
    ]);
    // of a folder that is no repo nothing more is asked, nor of a repo with words, whose servers are read by others
    const asked = (name) => seen.calls.filter(([, p]) => p === w(`mix/${name}`) || p.startsWith(w(`mix/${name}`) + path.sep)).map(([call, p]) => `${call} ${path.relative(w(`mix/${name}`), p)}`);
    assert.deepStrictEqual([asked('no-git'), asked('no-git-named')], [['stat .git'], ['stat .git']]);
    for (const name of ['Local', 'for-cursor']) assert.deepStrictEqual(asked(name), ['stat .git', 'stat .claude', 'stat .cursor/skills', 'realpath ', 'readFile .git/config'], name);
    assert.deepStrictEqual([asked('neither'), asked('named')], [['stat .git', 'stat .claude', 'stat .cursor/skills', 'stat .mcp.json', 'stat .cursor/mcp.json'],
      ['stat .git', 'stat .claude', 'stat .cursor/skills', 'stat .mcp.json', 'realpath ', 'readFile .git/config']]);
  }
  {
    // a workspace that is a clone, sorted among those directly in it; a hidden one, or a link; one that isn't there
    repo('mono/app', { skills: ['x'] }); repo('mono', { skills: ['x'] }); repo('mono/tools', { skills: ['x'] });
    assert.deepStrictEqual((await scanClones([w('mono')], O)).clones.map(({ path: at, name, workspace }) => [at, name, workspace]),
      [['mono/app', 'app'], ['mono', 'mono'], ['mono/tools', 'tools']].map(([at, name]) => [w(at), name, w('mono')]));
    assert.deepStrictEqual(await pathsOf([w('mix/.hidden')]), [w('mix/.hidden')]);
    link(w('git'), w('by')); link(w('git/widgets'), w('by-itself'));
    const { clones } = await scanClones([w('by-itself'), w('by'), w('git'), w('git')], O);
    assert.deepStrictEqual(clones.map((c) => [c.path, c.real, c.workspace]),
      [[w('by-itself'), w('git/widgets'), w('by-itself')], [w('by/server'), w('git/server'), w('by')]], 'once, under the first that has it');
    assert.deepStrictEqual(await scanClones([w('none'), w('mix/notes.md')], O), { clones: [], silent: [] });
    assert.deepStrictEqual(await scanClones([], O), { clones: [], silent: [] });
    // your home folder is no repo, wherever it is and however it is written: its `.claude` is your own
    for (const at of ['users/kim', 'users/kim/tools', 'users/ana']) repo(at, { skills: ['x'] });
    link(w('users/kim'), w('users/me'));
    for (const home of ['users/kim', 'users/me']) for (const [workspace, ...want] of [['users/kim', 'users/kim/tools'], ['users/me', 'users/me/tools'], ['users', 'users/ana'], ['users/ana', 'users/ana']])
      assert.deepStrictEqual(await pathsOf([w(workspace)], { home: w(home) }), want.map(w), `${workspace}, with ${home} as home`);
  }
  {
    // one that goes meanwhile, and a folder that can't be looked into, cost no other
    const is = (p) => (at) => at === w(p), both = [w('git'), w('work')], all = await scanClones(both, O);
    for (const code of ['EACCES', 'EIO'])
      assert.deepStrictEqual(await scanClones(both, { ...O, io: failing(code, 'stat', (p) => p.startsWith(w('git/server'))) }), { clones: all.clones.slice(1), silent: [] }, code);
    // an error at one clone, at a folder of it or its origin, leaves out that one alone, for as long as it lasts: with
    // a half of what it has, or no origin, it would pass for another
    for (const [n, at] of ['git/server', 'git/widgets', 'work/server'].entries()) for (const code of ['EIO', 'EBUSY'])
      for (const [name, part] of [['stat', '.git'], ['stat', '.claude'], ['stat', '.cursor/skills'], ['readFile', '.git/config']]) {
        const o = { ...O, busy: new Map(), known: new Map() }, io = failing(code, name, is(`${at}/${part}`)), what = `${name} of ${at}/${part}: ${code}`;
        assert.deepStrictEqual(await scanClones(both, { ...o, io }), { clones: all.clones.toSpliced(n, 1), silent: [] }, what);
        assert.deepStrictEqual(await scanClones(both, o), all, what);
      }
    // a workspace that can't be listed just now hasn't answered, nor has one where too many files are open to look at a
    // clone, which says nothing of it. It counts with what it last answered, and is asked again
    const fails = [['readdir', 'git', 'EMFILE', 'EIO'], ['readFile', 'git/server/.git/config', 'EMFILE', 'ENFILE'],
      ...['.git', '.claude', '.cursor/skills'].map((folder) => ['stat', `git/server/${folder}`, 'EMFILE', 'ENFILE'])];
    for (const [name, at, ...codes] of fails) for (const code of codes) {
      const o = { ...O, busy: new Map(), known: new Map() }, io = failing(code, name, is(at)), what = `${name} of ${at}: ${code}`;
      assert.deepStrictEqual(await scanClones(both, { ...o, io }), { clones: all.clones.slice(2), silent: [w('git')] }, what);
      assert.deepStrictEqual([...o.known.keys()], [w('work')], what);
      assert.deepStrictEqual([await scanClones(both, o), o.busy.size], [all, 0], what);
      assert.deepStrictEqual([await scanClones(both, { ...o, io }), o.busy.size], [{ ...all, silent: [w('git')] }, 0], what);
    }
    // where there is nothing for us, that is the answer
    for (const code of ['EACCES', 'EPERM', 'ENOENT', 'ENOTDIR', 'ELOOP', 'EISDIR']) {
      const { clones: own, silent } = await scanClones([w('mono')], { ...O, io: failing(code, 'readdir', () => true) });
      assert.deepStrictEqual([own.map((c) => c.path), silent], [[w('mono')], []], code);
      const none = await scanClones([w('git')], { ...O, io: failing(code, 'readFile', is('git/server/.git/config')) });
      assert.deepStrictEqual([none.clones.map((c) => c.origin), none.silent], [['', 'github.com/acme/widgets'], []], code);
    }
    const odd = failing('EISDIR', 'realpath', is('git/server'));      // as some drives of Windows do
    assert.deepStrictEqual((await scanClones([w('git')], { ...O, io: odd })).clones.map((c) => c.real), [w('git/server'), w('git/widgets')]);
  }
  {
    // an origin as a person may have written it
    for (const [config, key] of [
      ['[remote "origin"]\r\n\turl = git@github.com:acme/server.git\r\n', 'github.com/acme/server'], ['[remote "origin"]\nurl="/srv/My Repos/server"', '/srv/my repos/server'],
      ['[remote "origin"]\n\tpushurl = a.example:x/y\n\turl =\n\turl = b.example:x/y\n\turl = c.example:x/y', 'b.example/x/y'],
      ['[remote "origin-old"]\n\turl = a.example:x/y\n[remote "origin"]\n\t# url = b.example:x/y\n[remote "other"]\n\turl = c.example:x/y', ''],
      // capitals count for the remote's own name alone; a remark after the address isn't a part of it, a sign in quotes
      // is
      ['[Remote "origin"]\n\tURL = a.example:x/y', 'a.example/x/y'], ['[remote "Origin"]\n\turl = a.example:x/y\n[submodule "origin"]\n\turl = b.example:x/y', ''],
      ['[remote "origin"]\n\turl = a.example:x/y ; mine', 'a.example/x/y'], ['[remote "origin"] # "mine"\n\turl = "a.example:x/y"# mine', 'a.example/x/y'],
      ['[remote "origin"]\n\turl = "/srv/a;b #c/server" ; "mine"', '/srv/a;b #c/server'], ['[remote "origin"]\n\turl = ; a.example:x/y', ''],
      // with an `@` behind such a sign it was no remark: what stands before the sign may be a part of a password
      ...[';', '#', '; ', ' # '].map((sign) => ['[remote "origin"]\n\turl = https://kim:/a' + sign + 'b' + SIGN + 'github.com/acme/server\n\turl = b.example:x/y', '']),
    ]) {
      write(w('one/x/.git/config'), config); fs.mkdirSync(w('one/x/.claude'), { recursive: true });
      assert.strictEqual((await scanClones([w('one')], O)).clones[0].origin, key, config);
    }
  }

  // ---- one call at a time in a workspace, and one that doesn't answer, the first here, holds up none
  {
    const both = [w('work'), w('git')], seen = watched(both), busy = new Map(), known = new Map();
    const all = await scanClones(both, { ...O, io: seen.io });
    assert.strictEqual(seen.most, 1);

    const timers = ownTimers(), gone = () => timers.map((t) => [t.ms, !!t.isLoose, !!t.isGone]), timeIsOver = () => timers.forEach((t) => t.goOff());
    let held, letGo;
    const hold = () => { held = new Promise((r, no) => { letGo = (e) => (e ? no(e) : r()); }); };
    const slow = disk({ readdir: async (call, p, ...a) => { if (p === w('work')) await held; return call(p, ...a); } }), asked = watched(both, slow);
    const scan = (o) => scanClones(both, { ...O, io: asked.io, ms: 1000, busy, known, ...o });
    const inWork = () => asked.calls.filter(([, p]) => p.startsWith(w('work'))), scans = () => inWork().filter(([name]) => name === 'readdir').length;
    /** A scan that waits for `work` until its time is over. */
    const waited = async () => { const answer = scan(); await until(() => !busy.has(w('git'))); timeIsOver(); return answer; };
    const settled = async (e) => { letGo(e); held = null; await until(() => !busy.size); };
    // what there is while nothing is known of `work`, what there is once something is, and what its own answer gives
    const part = { clones: all.clones.slice(1), silent: [w('work')] }, last = { ...all, silent: [w('work')] };
    // two chats that start at once: one scan for both
    hold();
    const first = Promise.all([scan(), scan()]);
    await until(() => !busy.has(w('git')));
    assert.deepStrictEqual([[...busy.keys()], asked.of('readdir')], [[w('work')], both]);
    timeIsOver();
    assert.deepStrictEqual(await first, [part, part]);
    assert.deepStrictEqual(gone(), [[1000, true, true], [1000, true, true]], 'no timer keeps the process alive, or is left');
    // until its scan has settled it isn't asked again, and nobody waits for it: no timer goes off here
    assert.deepStrictEqual([await scan(), scans()], [part, 1]);
    // each scan of it comes late from now on. It is slow, not dead: whoever comes has what it last answered, without a
    // wait, and it is scanned again beside that. Once the time of that scan is over too, it may be dead
    for (let n = 2; n < 6; n++) {
      await settled(); hold();
      assert.deepStrictEqual([await scan(), await scan(), scans()], [all, all, n]);
      timeIsOver();
      assert.deepStrictEqual([await scan(), scans()], [last, n]);
    }
    // what is new there comes in, with the scan after
    repo('work/late', { origin: '', skills: ['x'] });
    await settled(); hold();
    assert.deepStrictEqual((await scan()).clones.map((c) => c.path), ['work/late', 'work/server', 'git/server', 'git/widgets'].map(w));
    fs.rmSync(w('work/late'), { recursive: true });
    // one that is in time again is waited for as any other; one that then fails late changes nothing of what is known
    await settled(); hold();
    assert.deepStrictEqual(await waited(), last);
    await settled(new Error('gone')); hold();
    assert.deepStrictEqual(await waited(), last);
    await settled();
    const slowly = new Map(known);
    assert.deepStrictEqual(await scan(), all);
    await until(() => !busy.size);
    assert.deepStrictEqual([await scan(), busy.size], [all, 0]);
    // a slow one that then can't be listed is silent, as any other is: from the scan after on, which is waited for
    const broken = { busy: new Map(), known: new Map(slowly), io: failing('EIO', 'readdir', (p) => p === w('work')) };
    assert.deepStrictEqual(await scan(broken), all);
    await until(() => !broken.busy.size);
    for (let i = 0; i < 2; i++) assert.deepStrictEqual(await scan(broken), last);
    assert.deepStrictEqual(await scan({ ...broken, io: fs.promises }), all);
    // something else in `busy`, as where a file hangs: it isn't asked, and the end of a scan leaves that there
    const calls = inWork().length;
    for (const it of [{ done: new Promise(() => {}) }, new Promise(() => {}), true, null]) for (const [had, want] of [[new Map(), part], [new Map(known), last], [new Map(slowly), last]])
      assert.deepStrictEqual([await scan({ busy: new Map([[w('work'), it]]), known: had }), inWork().length], [want, calls]);
    const file = { done: new Promise(() => {}) }, marked = new Map(), marking = scan({ busy: marked });
    marked.set(w('work'), file);
    await marking; await until(() => !marked.has(w('git')));
    assert.deepStrictEqual([...marked], [[w('work'), file]]);
    assert(asked.most === 1 && gone().every(([, isLoose, isGone]) => isLoose && isGone));
    Object.assign(globalThis, REAL);
    // and with a timer of the computer's own, which doesn't keep this process either
    const awake = setInterval(() => {}, 1000);
    assert.deepStrictEqual(await scanClones([w('work')], { ...O, io: disk({ readdir: () => new Promise(() => {}) }), ms: 20, busy, known: new Map() }), { clones: [], silent: [w('work')] });
    clearInterval(awake);
  }

  // ---- what a repo is called
  {
    const named = (...paths) => [...namesOf(paths.map((p) => ({ path: p, real: 'real:' + p })))].map(([real, name]) => `${real} ${name}`);
    assert.deepStrictEqual(named('/git/server', '/git/widgets', '/work/server'), ['real:/git/server git/server', 'real:/git/widgets widgets', 'real:/work/server work/server']);
    assert.deepStrictEqual(named('/a/git/server', '/b/git/server', '/work/server', '/work/Server'),
      ['real:/a/git/server a/git/server', 'real:/b/git/server b/git/server', 'real:/work/server work/server', 'real:/work/Server Server']);
    assert.deepStrictEqual(named('/git/server', '/x/git/server', '/git/server').slice(0, 2), ['real:/git/server /git/server', 'real:/x/git/server x/git/server']);
    assert.strictEqual(namesOf([]).size, 0);
  }

  // ---- what a repo has
  const NONE = { short: '', description: '', when: '', typed: false, left: [], why: '' };
  {
    const at = repo('has/widgets', { skills: ['tidy', 'Zoo'], commands: ['ship', 'git/sync', 'git/a/b', 'git-old/z'], agents: ['tester', 'deep/reviewer'] }), of = (rel) => path.join(at, '.claude', rel);
    write(of('skills/acme-review/SKILL.md'), words('review', 'name: review\nwhen_to_use: Before a merge.\ndisable-model-invocation: true\nhooks:\n  Stop: []\nallowed-tools: Bash\nversion: 1.2.0\n'));
    write(of('agents/last.md'), words('last', 'name: Auditor\ntools: Read\npermissionMode: acceptEdits\n'));
    write(of('skills/README.md'), 'No skill.'); write(of('skills/no-skill/notes.md'), 'No skill.'); write(of('commands/notes.txt'), 'No command.'); write(of('agents/deep/run.sh'), '');
    const cache = new Map(), clone = { path: at, real: 'elsewhere', claude: false }, seen = watched(), read = (io = seen.io) => readItems(clone, cache, io);
    const item = (kind, rel, name, more) => ({ kind, rel, file: of(rel), name, ...NONE, description: `For ${name}.`, ...more });
    const definitionOf = async (rel) => (await readCopy(of(rel), { repo: at, kind: 'agent', called: path.basename(rel, '.md') })).definition;
    const all = [
      item('skill', 'skills/Zoo/SKILL.md', 'Zoo'),
      item('skill', 'skills/acme-review/SKILL.md', 'acme-review', { short: 'review', description: 'For review.', when: 'Before a merge.', typed: true, left: ['hooks', 'allowed-tools', 'version'], version: '1.2.0' }),
      item('skill', 'skills/tidy/SKILL.md', 'tidy'),
      item('command', 'commands/git-old/z.md', 'git-old:z', { description: 'For git-old/z.' }), item('command', 'commands/git/a/b.md', 'git:a:b', { description: 'For git/a/b.' }),
      item('command', 'commands/git/sync.md', 'git:sync', { description: 'For git/sync.' }), item('command', 'commands/ship.md', 'ship'),
      item('agent', 'agents/last.md', 'Auditor', { description: 'For last.', left: ['permissionMode'], definition: await definitionOf('agents/last.md') }),
      item('agent', 'agents/deep/reviewer.md', 'reviewer', { description: 'For deep/reviewer.', definition: await definitionOf('agents/deep/reviewer.md') }),
      item('agent', 'agents/tester.md', 'tester', { definition: await definitionOf('agents/tester.md') }),
    ];
    assert.deepStrictEqual(await read(), all);
    assert(all[7].definition.prompt.includes(`from the repository at ${at}, defined in ${of('agents/last.md')}.`));
    assert.strictEqual(seen.most, 1, 'one call at a time');

    // ---- read again only when its size or its time has changed
    const reads = async (io) => { seen.calls.length = 0; const items = await read(io); return [items, seen.of('readFile')]; };
    assert.deepStrictEqual(await reads(), [all, []]);
    write(of('skills/tidy/SKILL.md'), words('tidy') + ' More.');
    assert.deepStrictEqual(await reads(), [all, [of('skills/tidy/SKILL.md')]]);
    write(of('commands/ship.md'), words('SHIP'), LATER);
    all[6].description = 'For SHIP.';
    assert.deepStrictEqual(await reads(), [all, [of('commands/ship.md')]]);
    assert.deepStrictEqual(await reads(), [all, []]);
    // one that comes, and one that goes, with its folder or alone
    write(of('agents/new.md'), words('new'));
    assert.deepStrictEqual((await reads()).map((l) => l.map((x) => x.name ?? x)), [['Zoo', 'acme-review', 'tidy', 'git-old:z', 'git:a:b', 'git:sync', 'ship', 'Auditor', 'new', 'reviewer', 'tester'], [of('agents/new.md')]]);
    for (const p of ['agents/new.md', 'skills/tidy', 'commands/git/a']) fs.rmSync(of(p), { recursive: true });
    const left = all.filter(({ name }) => !['tidy', 'git:a:b'].includes(name));
    assert.deepStrictEqual(await reads(), [left, []]);

    // ---- a file that can't be read just now stays as it was known, also a changed one
    const ZOO = 'skills/Zoo/SKILL.md', OTHER = 'skills/other/SKILL.md', other = item('skill', OTHER, 'other');
    write(of(ZOO), words('ZOO'), LATER); write(of(OTHER), words('other'));
    left.splice(2, 0, { ...other, description: '', why: "it can't be read" });
    for (const name of ['stat', 'realpath', 'readFile']) for (const time of ['once', 'again'])
      assert.deepStrictEqual(await read(failing('EIO', name, (p) => p.startsWith(of('')))), left, `${name}, ${time}`);
    // ---- a folder that can't be listed just now: no shorter list, as what isn't in one has its copy deleted. Nothing
    // has changed then, and the next call has it all
    const was = [...cache];
    for (const code of ['EMFILE', 'EIO', 'EBUSY']) for (const at of ['skills', 'commands', 'commands/git', 'agents', 'agents/deep']) {
      await assert.rejects(read(failing(code, 'readdir', (p) => p === of(at))), { code });
      assert([...cache].every(([file, known], i) => file === was[i][0] && known === was[i][1]) && cache.size === was.length, `${code} of ${at}`);
    }
    left[0] = { ...left[0], description: 'For ZOO.' }; left[2] = other;
    assert.deepStrictEqual(await reads(), [left, [of(ZOO), of(OTHER)]]);
    // one that isn't there, or that we may not list, has nothing: the others have theirs
    for (const code of ['EACCES', 'EPERM', 'ENOENT', 'ENOTDIR', 'ELOOP']) for (const at of ['skills', 'commands', 'commands/git', 'agents'])
      assert.deepStrictEqual(await reads(failing(code, 'readdir', (p) => p === of(at))), [left.filter(({ rel }) => !rel.startsWith(at + '/')), []], `${code} of ${at}`);
    fs.rmSync(of('skills/other'), { recursive: true }); left.splice(2, 1);
    assert.deepStrictEqual(await reads(), [left, []]);
    // all of it, as while another branch is checked out
    fs.renameSync(of(''), w('has/aside'));
    assert.deepStrictEqual(await read(), []);
    fs.renameSync(w('has/aside'), of(''));
    assert.deepStrictEqual(await read(), left);
  }
  {
    // what Claude Code doesn't load is none (tried with 2.1.351): a skill in a folder named `synced`, as claude.ai's
    // are kept in one of that name; and among the commands, in a folder that has a SKILL.md, the other files right
    // beside it. Those in folders further down are commands of their own, and a folder of that name is no such file
    const at = repo('loaded/widgets', { skills: ['synced', 'synced-more', 'tidy'], agents: ['SKILL', 'notes', 'synced'],
      commands: ['deploy/SKILL', 'deploy/A-first', 'deploy/notes', 'deploy/sub/x', 'deploy/sub/y', 'git/skill', 'git/sync', 'odd/SKILL.md/x', 'odd/notes', 'ship', 'synced'] });
    write(path.join(at, '.claude/commands/large/SKILL.MD'), words('large')); write(path.join(at, '.claude/commands/large/x.md'), words('x'));
    assert.deepStrictEqual((await readItems({ path: at }, new Map())).map(({ rel, name }) => `${rel} ${name}`), ['skills/synced-more/SKILL.md synced-more', 'skills/tidy/SKILL.md tidy',
      'commands/deploy/SKILL.md deploy', 'commands/deploy/sub/x.md deploy:sub:x', 'commands/deploy/sub/y.md deploy:sub:y', 'commands/git/skill.md git', 'commands/large/x.md large:x',
      'commands/odd/SKILL.md/x.md odd:SKILL.md:x', 'commands/odd/notes.md odd:notes', 'commands/ship.md ship', 'commands/synced.md synced', 'agents/SKILL.md SKILL', 'agents/notes.md notes', 'agents/synced.md synced']);
  }

  // ---- not taken: why, and the name of its folder or file
  {
    const at = repo('no/widgets', { skills: ['fine'] }), of = (rel) => path.join(at, '.claude', rel), cache = new Map(), OUT = 'a link in it leads out of the repository';
    const rows = async () => (await readItems({ path: at }, cache)).filter((i) => i.why).map(({ kind, rel, file, name, why, ...rest }) => {
      assert.deepStrictEqual([file, { ...rest, why: '' }], [of(rel), NONE], rel);
      return `${kind} ${name}: ${why}`;
    });
    write(of('skills/open/SKILL.md'), '---\nname: other\ndescription: x'); write(of('commands/git/large.md'), 'x'.repeat(MAX_BYTES + 1));
    write(of('agents/deep/README.md'), 'Words.'); write(of('agents/odd.md'), words('odd', 'name: server:odd\n'));
    write(w('no/out/SKILL.md'), words('out')); link(w('no/out'), of('skills/out')); link(w('no/out'), of('agents/a-folder.md')); write(of('commands/compact.md'), words('compact'));
    const want = ['skill open: its top has no end', `skill out: ${OUT}`, "command compact: /compact is a command of Claude Code's own.", 'command git:large: larger than 1 MB',
      'agent README: it has no description', `agent a-folder: ${OUT}`, "agent odd: Claude Code doesn't take its name"];
    assert.deepStrictEqual(await rows(), want);
    assert.deepStrictEqual(await rows(), want);
    // while its reason stays each is the one that it was, as another one would be news with every scan. Where the file
    // has changed it is read once for that, and one with another reason is new
    const seen = watched(), all = () => { seen.calls.length = 0; return readItems({ path: at }, cache, seen.io); }, last = await all(), OPEN = of('skills/open/SKILL.md');
    const others = async () => { const items = await all(); return [items.filter((item) => !last.includes(item)).map(({ why }) => why), seen.of('readFile')]; };
    assert.deepStrictEqual(await others(), [[], []]);
    write(OPEN, '---\nname: other\ndescription: x, and more'); assert.deepStrictEqual([await others(), await others()], [[[], [OPEN]], [[], []]]);
    write(OPEN, '---\nname: other\nname: x\n---'); assert.deepStrictEqual(await others(), [['its top has name twice'], [OPEN]]);
    write(OPEN, '---\nname: other\ndescription: x'); assert.deepStrictEqual(await rows(), want);
    // a link is asked about each time: what it leads to can move, and keeps its size and its time
    fs.renameSync(w('no/out'), path.join(at, 'docs')); link(path.join(at, 'docs'), of('skills/out')); fs.rmSync(of('agents/a-folder.md'));
    assert.deepStrictEqual(await rows(), want.filter((row) => !row.endsWith(OUT)));
    // one that was taken until now goes too, and its words with it
    const fine = of('skills/fine/SKILL.md');
    write(fine, '---\ndescription: x');
    assert.deepStrictEqual((await rows())[0], 'skill fine: its top has no end');
    fs.rmSync(fine); write(w('no/more.md'), words('more')); link(w('no/more.md'), fine);
    assert.deepStrictEqual((await rows())[0], `skill fine: ${OUT}`);
  }
  {
    // by the name of a command that Claude Code carries out itself. It goes by the folder's name, also for a SKILL.md
    // among the commands, whose folder is the command there
    const at = repo('own/widgets', { skills: [...OWN.commands, 'init'], commands: [...OWN.commands, 'git/compact', 'clear/SKILL', 'model/skill', 'git/model/SKILL', 'code-review'],
      agents: ['compact', 'Plan'] }), seen = watched();
    write(path.join(at, '.claude/skills/tidy/SKILL.md'), words('tidy', 'name: compact\n')); fs.rmSync(path.join(at, '.claude/skills/clear/SKILL.md'));
    const items = await readItems({ path: at }, new Map(), seen.io), notOwn = ({ name }) => !OWN.commands.has(name);
    assert.deepStrictEqual(items.filter((i) => !i.why).map(({ kind, name, short }) => [kind, name, short]), [['skill', 'init', ''], ['skill', 'tidy', 'compact'],
      ['command', 'code-review', ''], ['command', 'git:compact', ''], ['command', 'git:model', ''], ['agent', 'Plan', ''], ['agent', 'compact', '']]);
    const refused = items.filter((i) => i.why);
    assert.deepStrictEqual([refused.length, refused.filter(notOwn)], [2 * OWN.commands.size + 1, []]);
    for (const i of refused) assert.deepStrictEqual(i, { ...NONE, kind: i.kind, rel: i.rel, file: i.file, name: i.name, why: `/${i.name} is a command of Claude Code's own.` });
    assert.deepStrictEqual(seen.of('readFile').length, items.length - refused.length, 'nor is it read');
    assert.deepStrictEqual(refused.filter((i) => /skill\.md$/i.test(i.rel) && i.kind === 'command').map((i) => [i.rel, i.name]), [['commands/clear/SKILL.md', 'clear'], ['commands/model/skill.md', 'model']]);
    // capitals make another name. In a repo of its own: a Mac's disk has one folder for the two
    assert.deepStrictEqual((await readItems({ path: repo('own/tools', { skills: ['Compact'] }) }, new Map())).map(({ name, why }) => [name, why]), [['Compact', '']]);
  }

  // ---- a link: anywhere in the repo, but below commands and agents not to a folder, which could go round in a circle
  {
    const at = repo('links/widgets'), of = (rel) => path.join(at, rel), names = async () => (await readItems({ path: at }, new Map())).map((i) => `${i.rel} ${i.name}${i.why && ': ' + i.why}`);
    write(of('ai/skills/review/SKILL.md'), words('review')); write(of('ai/more/ship.md'), words('ship')); write(of('docs/tidy/SKILL.md'), words('tidy')); write(of('docs/look.md'), words('look'));
    link('ai', of('.claude'));
    link('more', of('ai/commands')); link('../../docs/tidy', of('ai/skills/tidy')); link('../../docs/look.md', of('ai/more/look.md'));
    link('..', of('ai/more/again')); link('../docs', of('ai/more/docs'));
    link('loop', of('ai/skills/loop')); link('loop.md', of('ai/more/loop.md')); link('agents', of('ai/agents'));
    const some = ['skills/review/SKILL.md review', 'skills/tidy/SKILL.md tidy', 'commands/look.md look', 'commands/ship.md ship'];
    assert.deepStrictEqual(await names(), some);
    // to the whole repo
    link('..', of('ai/agents'));
    assert.deepStrictEqual(await names(), [...some, 'agents/docs/tidy/SKILL.md SKILL', 'agents/ai/skills/review/SKILL.md SKILL',
      'agents/docs/look.md look', 'agents/ai/more/look.md look', 'agents/ai/more/ship.md ship']);
  }
  {
    // at most 1,000 files and folders below each of the three, the first by name
    const at = w('many/widgets'), entry = (name, isFolder) => ({ name, isDirectory: () => isFolder });
    const list = (n, sign = 'f') => Array.from({ length: n }, (_, i) => entry(`${sign}${String(i).padStart(4, '0')}.md`, false)).reverse();
    const lists = { skills: list(1001), commands: [...list(400), entry('b', true), entry('a', true)], 'commands/a': list(500), 'commands/b': list(200), agents: [entry('a', true), ...list(1000)], 'agents/a': list(5) };
    const seen = watched([at], disk({ readdir: async (call, p) => lists[path.relative(path.join(at, '.claude'), p)] }));
    assert.deepStrictEqual(await readItems({ path: at }, new Map(), seen.io), []);
    const looked = seen.of('stat').map((p) => path.relative(path.join(at, '.claude'), p)), below = (top) => looked.filter((p) => path.dirname(p) === top).sort();
    assert.deepStrictEqual(looked.filter((p) => p.startsWith('skills')), list(1000).reverse().map((e) => `skills/${e.name}/SKILL.md`));
    assert.deepStrictEqual([below('commands').length, below('commands/a').length, below('commands/b')], [400, 500, list(98).reverse().map((e) => `commands/b/${e.name}`)]);
    assert.deepStrictEqual([below('agents').at(-1), below('agents').length, below('agents/a')], ['agents/f0998.md', 999, []]);
  }

  // ---- a chat is given a repo's sub-agents whole as it starts: so they have a limit, in number and together in size.
  // One that is left out has its row and why, and isn't opened
  const TOO_MANY = 'only the first 100 sub-agents of a repository are taken', TOO_MUCH = 'the sub-agents of a repository may have 1 MB together';
  /** A repo's readings, one after another: what each gives, which files it opened, and which items are new with it. */
  function readings(at) {
    const cache = new Map(), of = (rel) => path.join(at, '.claude', rel);
    let last = [];
    const read = async (io = fs.promises) => {
      const seen = watched([at], io), items = await readItems({ path: at }, cache, seen.io), news = items.filter((item) => !last.includes(item)).map(({ rel }) => rel);
      last = items;
      return { items, news, opened: seen.of('readFile', 'open').map((p) => path.relative(of(''), p)), agents: items.filter(({ kind }) => kind === 'agent') };
    };
    /** One as it is where it is left out: with nothing that its file says. */
    const out = (rel, why) => ({ kind: 'agent', rel, file: of(rel), name: path.basename(rel, '.md'), ...NONE, why });
    return { of, read, out, hasKept: (text) => JSON.stringify([...cache.values()]).includes(text) };
  }
  {
    // the first 100 of the files count, as they are listed: those of the folder itself, and then those in its folders
    const names = (n, sign) => Array.from({ length: n }, (_, i) => `${sign}${String(i).padStart(3, '0')}`), NAMES = names(98, 'f');
    const at = repo('hundred/widgets', { skills: names(101, 's'), commands: names(101, 'c'), agents: [...NAMES, 'a/one', 'a/two', 'a/three', 'b/four'] }), { of, read, out, hasKept } = readings(at);
    link('gone.md', of('agents/a-link.md'));      // it leads nowhere: no file
    const first = await read(), LEFT = ['agents/a/two.md', 'agents/b/four.md'], whys = (items) => items.filter(({ why }) => why).map(({ rel }) => rel);
    assert.deepStrictEqual(first.agents.map(({ rel, why, definition }) => [rel, why, !!definition]).sort(), [...[...NAMES, 'a/one', 'a/three'].map((name) => [`agents/${name}.md`, '', true]), ...LEFT.map((rel) => [rel, TOO_MANY, false])].sort());
    assert.deepStrictEqual(first.agents.filter(({ why }) => why), [out(LEFT[1], TOO_MANY), out(LEFT[0], TOO_MANY)]);
    assert.deepStrictEqual([whys(first.items), first.opened.length, first.opened.filter((p) => LEFT.includes(p))], [[LEFT[1], LEFT[0]], 302, []], 'skills and commands have no such limit');
    // nothing has changed: each is the one that it was
    assert.deepStrictEqual(await read(), { ...first, news: [], opened: [] });
    // one goes, and the next comes in; it is there again, and that one goes out, with all that was kept of its words
    fs.renameSync(of('agents/f050.md'), of('f050.md'));
    const then = await read();
    assert.deepStrictEqual([then.news, then.opened, whys(then.items), then.agents.find(({ name }) => name === 'two').description], [[LEFT[0]], [LEFT[0]], [LEFT[1]], 'For a/two.']);
    assert.deepStrictEqual([(await read()).news, hasKept('The words of a/two.'), hasKept('The words of b/four.')], [[], true, false]);
    fs.renameSync(of('f050.md'), of('agents/f050.md'));
    const back = await read();
    assert.deepStrictEqual([back.news, back.opened, back.agents, hasKept('The words of a/two.'), hasKept('For a/two.')], [['agents/f050.md', LEFT[0]], [], first.agents, false, false]);
  }
  {
    // these may have 1,000,000 bytes together, by their sizes on the disk. One that is too large with those before it
    // is left out, and a smaller one after it may still fit; one that is too large by itself counts for nothing
    const at = repo('heavy/widgets', { skills: ['large'], commands: ['large'] }), { of, read, out, hasKept } = readings(at), LARGE = 'larger than 1 MB';
    const sized = (name, size) => write(of(`agents/${name}.md`), words(name).padEnd(size, 'x')), whys = ({ agents }) => agents.map(({ why }) => why);
    for (const rel of ['skills/large/SKILL.md', 'commands/large.md']) write(of(rel), words('large').padEnd(900000, 'x'));
    for (const [name, size] of [['a', 600000], ['b', MAX_BYTES + 1], ['c', 400001], ['d', 400000], ['e', 100], ['f', 300000]]) sized(name, size);
    const first = await read(), ARE = ['', LARGE, TOO_MUCH, '', TOO_MUCH, TOO_MUCH], named = (...names) => names.map((name) => `agents/${name}.md`);
    assert.deepStrictEqual([whys(first), first.opened], [ARE, ['skills/large/SKILL.md', 'commands/large.md', ...named('a', 'd')]]);
    assert.deepStrictEqual([2, 4, 5].map((i) => first.agents[i]), named('c', 'e', 'f').map((rel) => out(rel, TOO_MUCH)));
    assert.deepStrictEqual(await read(), { ...first, news: [], opened: [] });
    // one that can't be looked at just now counts with the size that it had: nothing else comes in or goes for that
    const sick = (name) => failing('EIO', 'stat', (p) => p === of(`agents/${name}.md`));
    for (const name of ['a', 'c', 'd']) assert.deepStrictEqual([(await read(sick(name))).news, hasKept('The words of c.')], [[], false], name);
    // also where nothing is known of it: then it counts for nothing, and the others have their limit
    const other = readings(at), blind = await other.read(sick('a'));
    assert.deepStrictEqual([whys(blind), whys(await other.read())], [["it can't be read", LARGE, '', '', '', TOO_MUCH], ARE]);
    // one goes, and those that fit then come in; one that grows goes out, and smaller ones take its place
    fs.rmSync(of('agents/a.md'));
    const then = await read();
    assert.deepStrictEqual([whys(then), then.news, then.opened, hasKept('The words of c.')], [[LARGE, '', '', '', TOO_MUCH], named('c', 'e'), named('c', 'e'), true]);
    sized('a', 600000); await read(); sized('d', 400001);
    const grown = await read();
    assert.deepStrictEqual([whys(grown), grown.news, grown.opened], [['', LARGE, TOO_MUCH, TOO_MUCH, '', ''], named('d', 'e', 'f'), named('e', 'f')]);
    assert.deepStrictEqual(['c', 'd'].map((name) => hasKept(`The words of ${name}.`)), [false, false]);
    // one of just 1 MB is taken where it has more at its top than our line needs, and then there is room for no other
    const just = readings(repo('just/widgets', { agents: ['b'] }));
    write(just.of('agents/a.md'), words('a', `color: ${'x'.repeat(1000)}\n`).padEnd(MAX_BYTES, 'x'));
    assert.deepStrictEqual(whys(await just.read()), ['', TOO_MUCH]);
  }

  // ---- the repo that a chat works in
  {
    const listed = (h) => [h.path, h.main, h.origin], at = repo('here/widgets', { skills: ['x'] });
    const here = async (workdir, io) => { const its = io ? hereOf(workdir, { io }) : hereOf(workdir); await its.done; return listed(its.here); };
    fs.mkdirSync(path.join(at, 'src/deep'), { recursive: true });
    const its = [at, null, 'github.com/acme/widgets'];
    for (const p of ['', 'src/deep', '.claude/skills']) assert.deepStrictEqual(await here(path.join(at, p)), its);
    link(path.join(at, 'src'), w('here/by'));
    assert.deepStrictEqual(await here(w('here/by/deep')), its);
    // above it, in no repo, and in one within it
    assert.deepStrictEqual(await here(w('here')), [w('here'), null, '']);
    repo('here/widgets/tools', { origin: '' });
    assert.deepStrictEqual(await here(path.join(at, 'tools')), [path.join(at, 'tools'), null, '']);
    // in a worktree; in a submodule, and a worktree of a repo without a checkout, whose `.git` is a file as well
    write(path.join(at, '.git/worktrees/x/commondir'), '../..\n'); write(path.join(at, '.worktrees/x/.git'), `gitdir: ${path.join(at, '.git/worktrees/x')}\n`);
    write(path.join(at, '.worktrees/x/src/a.js'), '');
    assert.deepStrictEqual(await here(path.join(at, '.worktrees/x/src')), [path.join(at, '.worktrees/x'), at, 'github.com/acme/widgets']);
    write(path.join(at, '.git/modules/server/config'), configOf('git@github.com:acme/server.git')); write(path.join(at, 'vendor/server/.git'), 'gitdir: ../../.git/modules/server\n');
    assert.deepStrictEqual(await here(path.join(at, 'vendor/server')), [path.join(at, 'vendor/server'), null, 'github.com/acme/server']);
    write(w('here/bare.git/config'), configOf('git@github.com:acme/tools.git')); write(w('here/bare.git/worktrees/y/commondir'), '../..'); write(w('here/y/.git'), 'gitdir: ../bare.git/worktrees/y');
    assert.deepStrictEqual(await here(w('here/y')), [w('here/y'), null, 'github.com/acme/tools']);
    write(w('here/z/.git'), 'nothing');
    assert.deepStrictEqual(await here(w('here/z')), [w('here/z'), null, '']);
    // an origin that can't be read just now is asked for once more; then the chat goes without it
    const tree = path.join(at, '.worktrees/x');
    for (const p of ['.worktrees/x/.git', '.git/worktrees/x/commondir', '.git/config']) for (const [times, origin] of [[1, 'github.com/acme/widgets'], [9, '']]) {
      let tries = 0;
      const io = failing('EMFILE', 'readFile', (file) => file === path.join(at, p) && ++tries <= times);
      assert.deepStrictEqual([await here(tree, io), tries], [[tree, at, origin], 2], `${p}, ${times} times`);
    }
    // its real path as the scan has it: a Mac's disk gives its own letters, whichever were typed
    const io = disk({ realpath: async (call, p) => (await call(p)).toUpperCase() }), [clone] = (await scanClones([at], { ...O, io })).clones;
    assert.deepStrictEqual((await here(path.join(at, '.worktrees/x'), io)).slice(0, 2), [path.join(at, '.worktrees/x').toUpperCase(), clone.real]);
    assert.deepStrictEqual(await here(at, failing('EISDIR', 'realpath', () => true)), its);
    // its folders are known at once: who can't wait for the origin has them already, and the rest once it comes
    for (const held of ['readFile', 'realpath']) {
      let go;
      const gate = new Promise((resolve) => { go = resolve; });
      const late = hereOf(path.join(at, '.worktrees/x/src'), { io: disk({ [held]: async (call, ...a) => { await gate; return call(...a); } }) });
      assert.deepStrictEqual(listed(late.here), [tree, at, ''], held);
      go();
      await late.done;
      assert.deepStrictEqual(listed(late.here), [tree, at, 'github.com/acme/widgets'], held);
    }
  }

  // ---- the six rules
  {
    const ITEM = { name: 'review', why: '' }, REFUSED = { name: 'open', why: 'its top has no end' }, ORIGIN = 'github.com/acme/server';
    const clone = (at, more) => ({ path: at, real: at, name: path.basename(at), workspace: path.dirname(at), origin: ORIGIN, claude: true, cursor: false, items: [ITEM], ...more });
    const [server, serverOld, widgets] = [clone('/git/server'), clone('/git/server-old'), clone('/git/widgets', { origin: 'github.com/acme/widgets' })];
    const decided = (o, clones = [server, serverOld, widgets]) => decide(clones, { chosen: {}, mayRead: () => true, here: { path: '/works', main: null, origin: '' }, ...o });
    const is = (o, want, clones) => assert.strictEqual(decided(o, clones).map((c) => `${c.given ? '' : '-'}${c.name} ${c.why || 'on'}`).join(', '), want);
    is({}, 'server on, server-old copy, widgets on');
    is({ chosen: { '/git/server-old': { words: true } } }, 'server on, server-old on, widgets on');
    is({ chosen: { '/git/server': { words: false } } }, 'server off, server-old copy, widgets on');
    is({ mayRead: (p) => p !== '/git/server' }, 'server read, server-old on, widgets on');
    is({ mayRead: (p) => p !== '/git/widgets', chosen: { '/git/widgets': { words: false } } }, 'server on, server-old copy, widgets read');
    const old = { path: '/git/server-old', main: null, origin: 'github.com/acme/server' };
    is({ here: old }, '-server copy, -server-old here, widgets on');
    is({ here: old, chosen: { '/git/server': { words: true } } }, 'server on, -server-old here, widgets on');
    is({ here: { path: '/git/widgets/.worktrees/x', main: '/git/widgets', origin: '' } }, 'server on, server-old copy, -widgets here');
    // more of the third: another copy, wherever the chat's is; a folder above or in between is none
    is({ here: { ...old, path: '/tmp/server' } }, '-server copy, -server-old copy, widgets on');
    is({ here: old, chosen: { '/git/server': { words: false } } }, '-server off, -server-old here, widgets on');
    is({ here: old, mayRead: (p) => p === '/git/widgets' }, '-server read, -server-old here, widgets on');
    for (const at of ['/git', '/git/widgets/tools', '/git/widget']) is({ here: { path: at, main: null, origin: '' } }, 'server on, server-old copy, widgets on');
    is({ chosen: { '/git/widgets': { words: 'no' }, '/git/server': { cursor: false }, '/git/server-old': null } }, 'server on, server-old copy, widgets on');
    is({ mayRead: () => false }, 'server read, server-old read, widgets read');

    // what the switch shows, and the copy that chats have in its place
    const shown = (o, clones) => decided(o, clones).map((c) => [c.on, c.other]);
    assert.deepStrictEqual(shown({}), [[true, ''], [false, '/git/server'], [true, '']]);
    assert.deepStrictEqual(shown({ chosen: { '/git/server': { words: false } } }), [[false, ''], [false, '/git/server'], [true, '']]);
    assert.deepStrictEqual(shown({ chosen: { '/git/server-old': { words: true } } }), [[true, ''], [true, ''], [true, '']]);
    assert.deepStrictEqual(shown({ mayRead: (p) => p === '/git/server', chosen: { '/git/widgets': { words: false } } }), [[true, ''], [true, ''], [false, '']]);
    assert.deepStrictEqual(shown({ here: old })[0], [false, '/git/server-old']);
    assert.deepStrictEqual(shown({ here: { path: '/git/server-old/.worktrees/x', main: '/git/server-old', origin: ORIGIN } })[0], [false, '/git/server-old']);
    assert.deepStrictEqual(shown({ here: { path: '/tmp/x', main: '/tmp/server', origin: ORIGIN } }).slice(0, 2), [[false, '/tmp/x'], [false, '/tmp/x']]);
    assert.deepStrictEqual(decided({})[1], { ...serverOld, given: true, on: false, why: 'copy', other: '/git/server' });

    // of three copies
    const three = (...has) => has.map((more, i) => clone(`/git/${'abc'[i]}`, more)), nothing = { items: [] }, refused = { items: [REFUSED] }, cursor = { items: [], cursor: true };
    is({}, 'a copy, b copy, c on', three(nothing, cursor, { items: [REFUSED, ITEM] }));
    is({}, 'a copy, b on, c copy', three(refused, {}, {}));
    is({}, 'a copy, b on, c copy', three(refused, cursor, cursor));
    is({}, 'a on, b copy, c copy', three(nothing, refused, nothing));
    is({ mayRead: (p) => p !== '/git/a' }, 'a read, b copy, c on', three({}, cursor, {}));
    assert.deepStrictEqual(shown({}, three(nothing, cursor, {})), [[false, '/git/c'], [false, '/git/c'], [true, '']]);
    // one that only names MCP servers isn't among them, and no other is left out for it, whatever a switch says
    const named = { claude: false, items: [] };
    is({}, 'b on, c copy', three(named, nothing, nothing)); is({}, 'a on', three(nothing, named, named));
    is({ chosen: { '/git/a': { words: true, servers: { jira: 'x' } } } }, 'b on', three(named, refused));
    is({ here: { path: '/git/a', main: null, origin: ORIGIN } }, '-b copy', three(named, {}));
    // without an origin they are never copies of each other, nor of the chat's
    is({ here: { path: '/tmp/x', main: null, origin: '' } }, 'a on, b on, c on', three({ origin: '' }, { origin: '' }, { origin: '' }));

    // compared by their real path, told and asked about by the workspace's
    const by = [clone('/by/server', { real: '/git/server' }), clone('/by/server-old', { real: '/git/server-old' })], asked = [];
    is({ chosen: { '/git/server-old': { words: true }, '/by/server': { words: false } } }, 'server on, server-old on', by);
    is({ here: old, mayRead: (p) => asked.push(p) }, '-server copy, -server-old here', by);
    assert.deepStrictEqual(asked, ['/by/server', '/by/server-old']);
    assert.deepStrictEqual([shown({}, by)[1], shown({ here: old }, by)[0]], [[false, '/by/server'], [false, '/by/server-old']]);
    assert.deepStrictEqual(decided({}, []), []);
  }

  // ---- a clone is there for its MCP servers alone where it has neither; a place of which nothing is said of that is
  // not
  assert.deepStrictEqual([{ claude: false, cursor: false }, { claude: true, cursor: false }, { claude: false, cursor: true },
    {}].map(isForServers), [true, false, false, false]);

  console.log('REPOSKILLS OK');
  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
})().catch((e) => { console.error('REPOSKILLS FAILED:', e.stack || e.message); process.exit(1); });
