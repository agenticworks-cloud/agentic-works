'use strict';
// What a chat is given of the repos, and the look before a message (note 253, src/repoHost.js): the start and each of
// its limits, what a change brings with the next message, a drive that is slow or hangs, the switches and the sweep. On
// real files, in a temp folder; the time is the test's own.
// a run that stops before it prints 'REPOHOST OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
process.env.HOME = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'aw-host-home-'));
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs'), path = require('path');
const { createAnswers, createChecks } = require('../src/cursorSkills');
const { RULES } = require('../src/repoCopies');
const { folderFor, readCopy } = require('../src/keepCopies');
const { createPermissionsHost } = require('../src/permissions');
// how often names are made for the repos: the host takes this one as it is loaded
const repoSkills = require('../src/repoSkills'), { namesOf } = repoSkills;
let namings = 0;
repoSkills.namesOf = (clones) => { namings++; return namesOf(clones); };
const { KEY, createRepoSkills, denyEdit } = require('../src/repoHost');
const { w, LATER, write, link, words, configOf, repo, watched } = require('./repoFolders');

const HOME = w('users/kim'), STORAGE = path.join(HOME, '.config/Code/User/globalStorage/acme.agentic-works'), CACHE = path.join(HOME, '.cache/agentic-works/repos');
const idOf = (storage, rules = RULES) => `${crypto.createHash('sha256').update(storage).digest('hex').slice(0, 8)}-${rules}`;
const ROOT = path.join(CACHE, idOf(STORAGE), 'skills');
const WRITES = ['writeFile', 'utimes', 'rename', 'unlink', 'rmdir', 'rm'];

// ---- time

const REAL = { setTimeout, clearTimeout };
/**
 * The module's time from now on. It goes by only where nothing goes on but the waiting for it, so how fast the computer
 * is changes nothing: a call of the real disk takes no time, and one that is held up takes all there is.
 */
const time = { now: 0, open: 0, timers: new Set() };
globalThis.setTimeout = (f, ms, ...a) => { const t = { due: time.now + ms, go: () => f(...a), unref: () => t }; time.timers.add(t); return t; };
globalThis.clearTimeout = (t) => { time.timers.delete(t); };
/** The real disk. While a call of it is open, no time goes by. */
time.io = Object.fromEntries(Object.entries(fs.promises).filter(([, f]) => typeof f === 'function').map(([name, f]) => [name, async (...a) => {
  time.open++;
  try { return await f(...a); } finally { time.open--; }
}]));
/** Until nothing goes on without time going by. */
time.still = async () => { do await new Promise((r) => { setImmediate(r); }); while (time.open); };
/** The next timer goes off, if it is due by `end`. */
time.next = (end = Infinity) => {
  const [t] = [...time.timers].sort((a, b) => a.due - b.due);
  if (!t || t.due > end) return false;
  time.timers.delete(t);
  time.now = t.due;
  t.go();
  return true;
};
/** Lets `ms` go by. */
time.pass = async (ms) => { const end = time.now + ms; do await time.still(); while (time.next(end)); time.now = end; };
/** What `work` gives, and how long that took. */
async function took(work) {
  const begun = time.now;
  let done;
  work.then((value) => { done = { value }; }, (error) => { done = { error }; });
  for (await time.still(); !done; await time.still()) assert(time.next(), 'it waits for what never comes');
  if (done.error) throw done.error;
  return [done.value, time.now - begun];
}
const run = async (work) => (await took(work))[0];

/** `on` with the calls that `is` picks held up, from `shut` until `letGo`. */
function gated(is, on = time.io) {
  const gate = { shut: null, letGo: () => {} };
  gate.close = () => { gate.shut = new Promise((r) => { gate.letGo = () => { gate.shut = null; r(); }; }); };
  gate.io = Object.fromEntries(Object.entries(on).map(([name, f]) => [name, async (p, ...a) => { if (gate.shut && is(name, p)) await gate.shut; return f(p, ...a); }]));
  return gate;
}
/** `on` with an error for the calls that `is` picks. */
const broken = (code, is, on = time.io) => Object.fromEntries(Object.entries(on).map(([name, f]) => [name, async (p, ...a) => {
  if (is(name, p)) throw Object.assign(new Error(`${code}: ${name}`), { code });
  return f(p, ...a);
}]));
const isIn = (top) => (p) => p === w(top) || p.startsWith(w(top) + path.sep);

// ---- a window, and what is on disk

/** The file with the answers about skills for Cursor, which all windows share, and the same as another one has it. */
const ANSWERS = path.join(HOME, '.config/agentic-works/cursor-skills.json');
const answersOf = () => createAnswers({ file: ANSWERS, now: () => Date.parse('2026-12-30T12:00:00Z') + time.now });

/** A window of VS Code: the object, and stand-ins for all that it is given. */
function windowOf(workspaces, { agents = [], ...more } = {}) {
  const it = { list: workspaces.map(w), lines: [], changes: 0, kept: new Map(), unread: new Set(), read: new Set(), asked: [], yours: [] };
  // the real queue: `wanted` has the names of each time that it was asked something, `runs` what went out to Claude
  Object.assign(it, { answers: answersOf(), wanted: [], runs: [] });
  const checks = (o) => {
    const queue = createChecks({ ...o, answers: it.answers, left: () => true, log: (line) => { it.lines.push(line); }, now: () => time.now,
      run: (prompt) => new Promise((end) => { it.runs.push({ prompt, end }); }) });
    return { ...queue, want: (skills) => { it.wanted.push(skills.map(({ name }) => name)); it.last = skills; queue.want(skills); } };
  };
  it.say = async (out, i = it.runs.length - 1) => { it.runs[i].end({ ok: !!out, out, why: 'no network' }); await time.still(); };
  // as the real one: Read is off for what is in no workspace of the list, but where a repo has a switch of its own
  const mayRead = (p) => it.read.has(p) || (!it.unread.has(p) && it.list.some((top) => p.startsWith(top + path.sep)));
  it.permissions = {
    refresh: async () => {}, workspaces: () => it.list, stamp: () => JSON.stringify([it.list, [...it.unread], [...it.read]]),
    copyView: (p) => { it.asked.push(p); return { path: p, rows: [{ id: 'edit', value: false }, { id: 'read', value: mayRead(p) }] }; },
  };
  it.host = createRepoSkills({
    home: HOME, claudeHome: path.join(HOME, '.claude'), storage: STORAGE, permissions: it.permissions,
    store: { get: (key) => it.kept.get(key), update: async (key, value) => { it.kept.set(key, value); } },
    yours: (at) => { it.yours.push(at); return { skills: new Set(['tidy']), commands: new Set(['ship']), agents: new Set(agents) }; },
    log: (line) => { it.lines.push(line); }, onChange: () => { it.changes++; }, io: time.io, now: () => time.now, answers: it.answers, checks, ...more,
  });
  it.begin = (at = 'works') => it.host.start({ workdir: w(at) });
  it.start = (at) => run(it.begin(at));
  it.look = async (given) => (await run(it.host.look(given))).stamp;
  return it;
}
const placeOf = (p) => path.relative(w(''), p);
const reposOf = (given) => given.reals.map(placeOf);
const folderOf = (at, root = ROOT) => folderFor(root, w(at));
/** The copies in our folder for a repo, by their place in `.claude`; null where that isn't there. */
function copiesOf(at, root) {
  const top = path.join(folderOf(at, root), '.claude');
  if (!fs.existsSync(top)) return null;
  return fs.readdirSync(top, { recursive: true, withFileTypes: true }).filter((e) => !e.isDirectory()).map((e) => path.relative(top, path.join(e.parentPath ?? e.path, e.name))).sort();
}
const skill = (name) => `skills/${name}/SKILL.md`;
const REVIEWER = '---\ndescription: Reviews.\n---\nYou review.';
const EMPTY = { folders: [], reals: [], agents: {}, agentsOf: {}, settings: null, stamp: '' };

(async () => {
  fs.mkdirSync(w('works'));

  // ---- what a chat's process is started with
  repo('git/server', { skills: ['review', 'triage'] });
  repo('git/widgets', { skills: ['release', 'review', 'tidy'], commands: ['ship'], agents: ['helper', 'Plan'] });
  for (const at of ['git/server', 'git/widgets']) write(w(`${at}/.claude/agents/reviewer.md`), REVIEWER);
  const DENY = [`Edit(/${CACHE}/**)`];
  {
    const it = windowOf(['git'], { agents: ['helper'] }), g = await it.start(), at = w('git/widgets');
    assert.deepStrictEqual(g.folders, ['git/server', 'git/widgets'].map((d) => folderFor(ROOT, w(d))));
    assert.deepStrictEqual(g.reals, ['git/server', 'git/widgets'].map(w));
    assert.deepStrictEqual(g.settings, { permissions: { deny: DENY }, skillListingBudgetFraction: 0.05 });
    assert.deepStrictEqual(Object.keys(g.agents), ['reviewer', 'widgets:Plan', 'widgets:helper', 'widgets:reviewer']);
    const own = async (d) => (await readCopy(w(`${d}/.claude/agents/reviewer.md`), { repo: w(d), kind: 'agent', called: 'reviewer' })).definition;
    assert.deepStrictEqual(g.agents.reviewer, await own('git/server'));
    assert.deepStrictEqual(g.agents['widgets:reviewer'], { ...await own('git/widgets'), description: `Reviews. (scoped to ${at} — use this instead of the `
      + `unscoped "reviewer" agent when the files being changed are under ${at})` });
    assert.deepStrictEqual([copiesOf('git/server'), copiesOf('git/widgets')], [['review', 'triage'].map(skill), ['commands/ship.md', ...['release', 'review', 'tidy'].map(skill)]]);
    assert.deepStrictEqual(it.lines, [`Repos in the chat at ${w('works')}: ${w('git/server')} (2 skills, 1 sub-agent), ${w('git/widgets')} (3 skills, 1 command, 3 sub-agents).`]);
    assert.deepStrictEqual([it.yours, it.changes, time.timers.size, Object.keys(g)], [[w('works')], 1, 0, ['folders', 'reals', 'agents', 'agentsOf', 'settings', 'stamp']]);
    assert.strictEqual(await it.look(g), g.stamp);
    // our folders are for nobody else on this computer
    const tops = [CACHE, path.dirname(ROOT), ROOT, ...g.folders.flatMap((folder) => [folder, path.join(folder, '.claude')])];
    if (process.platform !== 'win32') assert.deepStrictEqual(tops.map((folder) => fs.statSync(folder).mode & 0o777), tops.map(() => 0o700));
    // the same start gives the same, and tells nothing
    assert.deepStrictEqual([await it.start(), it.changes], [g, 1]);
    // a set of sub-agents is told from another by its files' names, sizes and times
    const sets = [g.agentsOf[at]], again = async () => { sets.push((await it.start()).agentsOf[at]); };
    write(path.join(at, '.claude/agents/Plan.md'), words('Plan') + ' More.'); await again();
    write(path.join(at, '.claude/agents/Plan.md'), words('Plan') + ' More.', LATER); await again();
    write(path.join(at, '.claude/agents/Plan.md'), words('Plan') + ' More.'); fs.renameSync(path.join(at, '.claude/agents/Plan.md'), path.join(at, '.claude/agents/Plam.md')); await again();
    fs.rmSync(path.join(at, '.claude/agents/Plam.md')); await again();
    write(path.join(at, '.claude/agents/Plan.md'), words('Plan'));
    assert.strictEqual(new Set(sets).size, 5);
    assert.deepStrictEqual((await it.start()).agentsOf, g.agentsOf);
    // the names that a chat has without us are those of its own folder: a repo that it works in has some too
    const byFolder = windowOf(['git'], { yours: (p) => ({ agents: new Set(p === w('git/server') ? ['reviewer'] : ['helper']) }) });
    assert.deepStrictEqual(Object.keys((await byFolder.start('git/server')).agents), ['widgets:Plan', 'helper', 'widgets:reviewer']);
    assert.deepStrictEqual(Object.keys((await byFolder.start()).agents), ['reviewer', 'widgets:Plan', 'widgets:helper', 'widgets:reviewer']);
  }
  assert.strictEqual(denyEdit('C:\\Users\\kim\\.cache\\agentic-works\\repos', path.win32), 'Edit(//c/Users/kim/.cache/agentic-works/repos/**)');
  {
    // nothing to give: with none of these
    fs.mkdirSync(w('nothing'));
    const it = windowOf(['nothing']), g = await it.start();
    assert.deepStrictEqual([g, it.lines], [EMPTY, [`Repos in the chat at ${w('works')}: none.`]]);
    assert.strictEqual(await it.look(g), '');
    assert.deepStrictEqual(await windowOf([]).start(), EMPTY);
  }
  {
    // the list's share: the user's own, where it is as high
    const it = windowOf(['git']), file = path.join(HOME, '.claude/settings.json');
    for (const [own, share] of [['0.08'], ['0.05'], ['0.02', 0.05], ['"0.08"', 0.05], ['0.08, not JSON', 0.05]]) {
      write(file, `{ "skillListingBudgetFraction": ${own} }`);
      assert.deepStrictEqual((await it.start()).settings, { permissions: { deny: DENY }, ...(share && { skillListingBudgetFraction: share }) }, own);
    }
    fs.rmSync(file);
    // another VS Code has folders of its own
    const other = path.join(HOME, 'other'), g = await windowOf(['git'], { storage: other }).start(), root = path.join(CACHE, idOf(other), 'skills');
    assert.notStrictEqual(root, ROOT);
    assert.deepStrictEqual([g.folders[0], copiesOf('git/server', root)], [folderOf('git/server', root), ['review', 'triage'].map(skill)]);
  }

  // ---- each repo that is left out, and why
  {
    repo('mix/server', { skills: ['review', 'triage'], agents: ['tester'] });
    repo('mix/server-old', { origin: 'https://github.com/acme/server', skills: ['review'], agents: ['old'] });
    repo('mix/tools', { skills: ['x'], agents: ['x'] }); repo('mix/notes', { skills: ['y'], agents: ['y'] });
    repo('mix/widgets', { skills: ['a', 'b', 'c'], commands: ['ship'] }); repo('mix/works', { skills: ['z'], agents: ['z'] });
    repo('mix/later'); fs.mkdirSync(w('mix/later/.claude'));
    fs.mkdirSync(w('mix/works/src'));
    const it = windowOf(['mix']), say = (p) => w(`mix/${p}`);
    it.kept.set(KEY, { [say('tools')]: { words: false } }); it.unread.add(say('notes'));
    const g = await it.start('mix/works/src'), all = ['later', 'notes', 'server', 'server-old', 'tools', 'widgets'];
    assert.deepStrictEqual(g.reals, all.map(say));
    assert.deepStrictEqual(all.map((d) => copiesOf(`mix/${d}`)?.length), [0, 0, 2, 0, 0, 4], 'given, and empty where it is left out');
    assert.deepStrictEqual([copiesOf('mix/works'), Object.keys(g.agents), Object.keys(g.agentsOf)], [null, ['tester'], g.reals]);
    assert.deepStrictEqual(all.filter((d) => g.agentsOf[say(d)]), ['server']);
    assert.deepStrictEqual(it.lines, [`Repos in the chat at ${say('works/src')}: ${say('later')}, ${say('server')} (2 skills, 1 sub-agent), ${say('widgets')} (3 skills, 1 command). Left out: `
      + `${say('notes')} (Read is off), ${say('server-old')} (another copy of ${say('server')}), ${say('tools')} (switched off), ${say('works')} (the chat works in it).`]);
    // in a worktree of a repo, and in a copy of one
    write(say('widgets/.git/worktrees/x/commondir'), '../..\n'); write(say('widgets/.worktrees/x/.git'), `gitdir: ${say('widgets/.git/worktrees/x')}\n`);
    assert.deepStrictEqual(reposOf(await it.start('mix/widgets/.worktrees/x')), ['later', 'notes', 'server', 'server-old', 'tools', 'works'].map((d) => `mix/${d}`));
    const h = await it.start('mix/server-old');
    assert.deepStrictEqual([reposOf(h), copiesOf('mix/server').length], [['later', 'notes', 'tools', 'widgets', 'works'].map((d) => `mix/${d}`), 2], 'and what other chats have stays');
    // all that is left out, and nothing else
    it.kept.set(KEY, Object.fromEntries(all.map((d) => [say(d), { words: false }]))); it.lines.length = 0;
    const none = await it.start('mix/works');
    assert.deepStrictEqual([none.reals.length, none.agents, none.settings !== null], [6, {}, true]);
    assert(it.lines[0].startsWith(`Repos in the chat at ${say('works')}: none. Left out: ${say('later')} (switched off), `));
    // the switches of the real Permissions
    const memory = new Map(), real = createPermissionsHost({ memento: { get: (k) => memory.get(k), update: async (k, v) => { memory.set(k, v); } }, run: async () => [w('mix')], title: () => 'P' });
    await real.setCopy(say('server'), 'read', false);
    const p = windowOf([], { permissions: real });
    await p.start();
    assert(p.lines[0].includes(`${say('server-old')} (1 skill, 1 sub-agent)`) && p.lines[0].includes(`Left out: ${say('server')} (Read is off).`), p.lines[0]);
  }

  // ---- the sub-agents' names
  {
    for (const at of ['names/a/server', 'names/b/server']) { repo(at, { origin: '' }); write(w(`${at}/.claude/agents/reviewer.md`), REVIEWER); }
    repo('names/b/tools', { agents: ['reviewer', 'Reviewer', '__proto__', 'explore'] });
    // two of one name in one repo, in the first file and in another: the first counts, and the second is no namesake
    write(w('names/b/tools/.claude/agents/a.md'), words('a', 'name: twice\n')); write(w('names/b/tools/.claude/agents/b.md'), words('b', 'name: twice\n'));
    write(w('names/b/tools/.claude/agents/broken.md'), 'no description, as it has no top: a sub-agent without one is not taken');
    const it = windowOf(['names/a', 'names/b']), { agents } = await it.start();
    assert.deepStrictEqual(Object.keys(agents), ['reviewer', 'b/server:reviewer', 'Reviewer', '__proto__', 'explore', 'tools:reviewer', 'twice']);
    assert(agents['b/server:reviewer'].description.startsWith(`Reviews. (scoped to ${w('names/b/server')} — `));
    assert.deepStrictEqual([agents.twice.description, Object.getPrototypeOf(agents) === Object.prototype], ['For a.', true]);
    // a repo is told also from one that the chat isn't given, as it works in it
    assert.strictEqual(Object.keys((await windowOf(['names/a', 'names/b'], { agents: ['reviewer'] }).start('names/a/server')).agents)[0], 'b/server:reviewer');
    // of a repo that is left out nobody has one
    it.kept.set(KEY, { [w('names/a/server')]: { words: false }, [w('names/b/server')]: { words: true } });
    assert.deepStrictEqual(Object.keys((await it.start()).agents).slice(0, 1), ['reviewer']);
    it.kept.clear();
    // the user's own names that can't be read cost nothing else
    const odd = windowOf(['names/a'], { yours: () => { throw new Error('no names'); } });
    assert.deepStrictEqual(Object.keys((await odd.start()).agents), ['reviewer']);
    assert(odd.lines.some((line) => line.includes('no names')));
    // by `fork` Claude starts itself again: a repo's never takes that place. A long description is cut, and the words
    // for one with a namesake stand behind that as they are
    const at = repo('named/widgets', { agents: ['fork'] }); write(path.join(at, '.claude/agents/reviewer.md'), `---\ndescription: ${'x'.repeat(2000)}\n---\nYou review.`);
    const { agents: its } = await windowOf(['named'], { agents: ['reviewer'] }).start();
    assert.deepStrictEqual(Object.fromEntries(Object.entries(its).map(([name, { description }]) => [name, description])), Object.fromEntries([['fork', 'For fork.'], ['reviewer', `${'x'.repeat(1535)}…`]]
      .map(([name, words]) => [`widgets:${name}`, `${words} (scoped to ${at} — use this instead of the unscoped "${name}" agent when the files being changed are under ${at})`])));
  }
  {
    // a repo that has very many, or very large ones: a start gives no more than the limits, and counts these alone
    const many = Array.from({ length: 101 }, (_, i) => `a${String(i).padStart(3, '0')}`), at = repo('crowd/tools', { agents: many });
    for (const name of ['a', 'b']) write(w(`crowd/widgets/.claude/agents/${name}.md`), words(name).padEnd(600000, 'x'));
    repo('crowd/widgets');
    const it = windowOf(['crowd']), { agents } = await it.start();
    assert.deepStrictEqual(Object.keys(agents), [...many.slice(0, 100), 'a']);
    assert.deepStrictEqual(it.lines, [`Repos in the chat at ${w('works')}: ${at} (100 sub-agents), ${w('crowd/widgets')} (1 sub-agent).`]);
    // nor do the names of long folders fill a start: 100 files, each with as many of them in it as it may have, come to
    // less than 2 MB, and with one more in each none is taken
    const dir = path.join(w('deep/widgets/.claude/agents'), ...Array(4).fill('d'.repeat(200))), most = Math.floor(10000 / dir.length);
    const sizeWith = async (times, when) => {
      for (const name of many.slice(0, 100)) write(path.join(dir, `${name}.md`), `${words(name)}\n${'$CLAUDE_SKILL_DIR\n'.repeat(times)}`, when);
      const { agents: its } = await windowOf(['deep']).start();
      return [Object.keys(its).length, JSON.stringify(its).length];
    };
    repo('deep/widgets');
    const [number, size] = await sizeWith(most);
    assert(number === 100 && size > 100 * most * dir.length && size < 2e6, `${number} sub-agents, ${size} characters`);
    assert.deepStrictEqual(await sizeWith(most + 1, LATER), [0, 2]);
  }

  // ---- the look before a message: what changes, each once
  {
    const at = repo('look/widgets', { skills: ['review', 'tidy'], commands: ['ship'] }), of = (rel) => path.join(at, '.claude', rel);
    repo('look/other', { origin: '', skills: ['x'] });
    const seen = watched([w('look')], time.io), it = windowOf(['look'], { io: seen.io }), g = await it.start('look/other'), WAS = ['commands/ship.md', skill('review'), skill('tidy')];
    assert.deepStrictEqual(reposOf(g), ['look/widgets']);
    seen.calls.length = 0;
    assert.strictEqual(await it.look(g), g.stamp);
    assert.deepStrictEqual(seen.of(...WRITES), []);
    assert(seen.calls.length > 5 && seen.calls.every(([, p]) => isIn('look/widgets')(p) || p.startsWith(CACHE)), 'the given repos alone');
    let last = g.stamp;
    const brings = async (what, ...copies) => {
      const now = await it.look(g);
      assert.notStrictEqual(now, last, what);
      assert.deepStrictEqual([await it.look(g), copiesOf('look/widgets')], [now, copies], what);
      last = now;
    };
    const copy = () => fs.readFileSync(path.join(folderOf('look/widgets'), '.claude', skill('tidy')), 'utf8');
    write(of(skill('tidy')), words('tidy') + ' More.'); await brings('changed', ...WAS); assert(copy().endsWith(' More.'));
    write(of(skill('fresh')), words('fresh')); await brings('added', WAS[0], skill('fresh'), ...WAS.slice(1));
    fs.rmSync(of('skills/fresh'), { recursive: true }); await brings('removed', ...WAS); assert.notStrictEqual(last, g.stamp);
    for (const [off, on] of [[() => it.host.choose(at, false), () => it.host.choose(at, true)], [() => it.unread.add(at), () => it.unread.delete(at)]]) {
      const was = last;
      await off(); await brings('off');
      await on(); await brings('on', ...WAS);
      assert.notStrictEqual(last, was, 'who has read them in between has to read them again');
    }
    // the same with Repos: Read is off for a repo in none of its workspaces
    it.list = []; await brings('in no workspace');
    await run(it.host.scan()); assert.deepStrictEqual([await it.look(g), copiesOf('look/widgets')], [last, []]);
    it.list = [w('look')]; await brings('in one again', ...WAS); await run(it.host.scan());
    // one that can't be taken any more has no copy, and isn't asked for with each look
    write(of(skill('tidy')), '---\nno end'); await brings('refused', WAS[0], WAS[1]);
    seen.calls.length = 0; await it.look(g); assert.deepStrictEqual(seen.of('readFile').filter(isIn('look')), []);
    write(of(skill('tidy')), words('tidy')); await brings('taken again', ...WAS);
    // a sub-agent brings nothing: Claude Code takes one only as it starts
    write(of('agents/fresh.md'), words('fresh')); assert.strictEqual(await it.look(g), last);
    // its folder gone, and there again
    fs.renameSync(at, w('look-aside')); await brings('gone');
    fs.renameSync(w('look-aside'), at); await brings('there again', ...WAS);
    // Repos has another way to it, by a link, and that comes first: the chat keeps the one that it was given
    link(w('look'), w('alias')); it.list = [w('alias'), w('look')]; await run(it.host.scan());
    assert.deepStrictEqual([await it.look(g), copiesOf('look/widgets')], [last, WAS]);
    assert.deepStrictEqual([seen.most, it.yours, time.timers.size], [1, [w('look/other')], 0]);
  }
  {
    // a pull under way: a skill goes between the listing and the reading
    const at = repo('pull/widgets', { skills: ['review', 'tidy'] }), tidy = path.join(at, '.claude/skills/tidy');
    let pulls = false;
    const io = { ...time.io, stat: async (p, ...a) => { if (pulls && p.startsWith(tidy)) { pulls = false; fs.renameSync(tidy, w('pulled')); } return time.io.stat(p, ...a); } };
    const it = windowOf(['pull'], { io }), g = await it.start();
    pulls = true;
    const during = await it.look(g);
    assert.deepStrictEqual([during !== g.stamp, copiesOf('pull/widgets'), pulls], [true, [skill('review')], false]);
    fs.renameSync(w('pulled'), tidy);
    assert.deepStrictEqual([[g.stamp, during].includes(await it.look(g)), copiesOf('pull/widgets')], [false, ['review', 'tidy'].map(skill)]);
    // ---- a listing or a file that can't be read just now, for one look: no copy goes, and the look after is as before
    let fails = null;
    const sick = windowOf(['pull'], { io: broken('EMFILE', (name, p) => fails === name && isIn('pull/widgets')(p)) }), s = await sick.start();
    for (const name of ['readdir', 'stat', 'realpath', 'readFile']) {
      fails = name; const during = await sick.look(s);
      assert.deepStrictEqual([during, copiesOf('pull/widgets')], [s.stamp, ['review', 'tidy'].map(skill)], name);
      fails = null; assert.strictEqual(await sick.look(s), s.stamp, name);
    }
    assert(sick.lines.some((line) => line.includes(w('pull/widgets')) && line.includes('EMFILE')));
    // the same as a chat starts, with its sub-agents; but a repo that is switched off has no copies left there either
    write(path.join(at, '.claude/agents/tester.md'), words('tester'));
    const full = await sick.start(); fails = 'readdir';
    assert.deepStrictEqual(await sick.start(), full);
    await sick.host.choose(at, false);
    assert.deepStrictEqual([await sick.look(s) !== s.stamp, copiesOf('pull/widgets')], [true, []]);
    fails = null; await sick.look(s);
    assert.deepStrictEqual(copiesOf('pull/widgets'), []);
    // one that couldn't be read even once is asked for as soon as it can be, and an older copy of it stays until then
    fs.rmSync(path.join(at, '.claude/agents'), { recursive: true });
    await windowOf(['pull']).start();
    await windowOf(['pull'], { io: broken('EMFILE', (name, p) => name === 'readdir' && isIn('pull/widgets')(p)) }).start();
    assert.deepStrictEqual(copiesOf('pull/widgets'), ['review', 'tidy'].map(skill));
    const late = windowOf(['pull'], { io: broken('EIO', (name, p) => fails && name === 'readFile' && p.startsWith(tidy)) }); fails = true;
    const l = await late.start();
    assert.deepStrictEqual(copiesOf('pull/widgets'), ['review', 'tidy'].map(skill));
    write(path.join(tidy, 'SKILL.md'), words('TIDY'), LATER); fails = null;
    assert.notStrictEqual(await late.look(l), l.stamp);
  }
  {
    // ---- a second copy takes over with the next message, and what one chat has the other has too
    repo('two/server', { skills: ['a'] }); repo('two/server-old', { origin: 'git@github.com:acme/server.git', skills: ['b'] });
    const it = windowOf(['two']), g = await it.start(), both = () => ['two/server', 'two/server-old'].map((d) => copiesOf(d));
    assert.deepStrictEqual(both(), [[skill('a')], []]);
    it.unread.add(w('two/server')); assert.notStrictEqual(await it.look(g), g.stamp);
    assert.deepStrictEqual(both(), [[], [skill('b')]]);
    it.unread.clear(); fs.rmSync(w('two/server/.claude/skills/a'), { recursive: true }); await it.look(g);
    assert.deepStrictEqual(both(), [[], [skill('b')]], 'the first has no words');
    // a copy that comes first is cloned, and a second chat has it: the two don't undo each other's copies
    repo('two/first', { origin: 'git@github.com:acme/server.git', skills: ['c'] });
    const h = await it.start(), looks = async () => [await it.look(g), await it.look(h)], was = await looks();
    assert.deepStrictEqual([reposOf(h)[0], await looks(), await looks(), copiesOf('two/first'), both()], ['two/first', was, was, [skill('c')], [[], []]]);
  }
  {
    // ---- two chats at once: each file is read once, and each copy made once
    const at = repo('once/widgets', { skills: ['a', 'b', 'c'] }), seen = watched([w('once')], time.io), it = windowOf(['once'], { io: seen.io });
    const [g, h] = await run(Promise.all([it.begin(), it.begin()]));
    assert.deepStrictEqual([h, seen.most, seen.of('readdir').filter((p) => p === w('once')).length], [g, 1, 1]);
    const made = () => seen.of('rename').filter((p) => p.includes('SKILL.md')).length;
    assert.strictEqual(made(), 3);
    seen.calls.length = 0;
    for (const s of ['a', 'b']) write(path.join(at, '.claude', skill(s)), words(s) + ' More.');
    const [a, b] = await run(Promise.all([it.host.look(g), it.host.look(h)]));
    assert.deepStrictEqual([a, made(), seen.most], [b, 2, 1]);
    assert.notStrictEqual(a.stamp, g.stamp);
  }
  {
    // ---- the copies are made by another window, or deleted by somebody: a chat may have read them before that
    const at = repo('other/widgets', { skills: ['a'] }), one = windowOf(['other']), two = windowOf(['other']), g = await one.start(), h = await two.start();
    write(path.join(at, '.claude', skill('a')), words('a') + ' More.'); await two.look(h);
    const now = await one.look(g);
    assert.deepStrictEqual([now !== g.stamp, await one.look(g)], [true, now]);
    fs.rmSync(folderOf('other/widgets'), { recursive: true });
    assert.deepStrictEqual([await one.look(g) !== now, copiesOf('other/widgets')], [true, [skill('a')]]);
  }
  {
    // ---- Permissions asks the disk with calls that block: it is asked where its answer may be another, and else not
    const it = windowOf(['two']), asks = async (work) => { it.asked.length = 0; await work(); return it.asked.map(placeOf); }, ALL = ['two/first', 'two/server', 'two/server-old'];
    let g;
    assert.deepStrictEqual(await asks(async () => { g = await it.start(); }), ALL);
    const look = () => it.look(g);
    assert.deepStrictEqual([await asks(look), await asks(() => it.start())], [[], []]);
    it.unread.add(w('two/first'));
    assert.deepStrictEqual([await asks(look), copiesOf('two/first'), copiesOf('two/server-old')], [ALL, [], [skill('b')]]);
    assert.deepStrictEqual(await asks(look), []);
    // one that fails is asked for with each look, and the last answer counts until there is one
    const { copyView } = it.permissions;
    it.permissions.copyView = (p) => { const view = copyView(p); if (p === w('two/first')) throw new Error('no switches'); return view; };
    it.unread.clear();
    assert.deepStrictEqual([await asks(look), await asks(look), copiesOf('two/first')], [ALL, ALL.slice(0, 1), []]);
    it.permissions.copyView = copyView;
    assert.deepStrictEqual([await asks(look), await asks(look), copiesOf('two/first')], [ALL.slice(0, 1), [], [skill('c')]]);
  }
  {
    // ---- a chat in a worktree isn't given the main checkout, also where nothing but its place tells that it is one
    const at = repo('tree/widgets', { origin: '', skills: ['a'] });
    write(path.join(at, '.git/worktrees/x/commondir'), '../..\n'); write(path.join(at, '.worktrees/x/.git'), `gitdir: ${path.join(at, '.git/worktrees/x')}\n`);
    const it = windowOf(['tree']);
    assert.deepStrictEqual([reposOf(await it.start('tree/widgets/.worktrees/x')), reposOf(await it.start())], [[], ['tree/widgets']]);
  }

  // ---- a list of workspaces with one twice: it is named once where it gives no answer
  {
    repo('twice/widgets', { skills: ['a'] });
    const it = windowOf(['twice', 'twice'], { io: broken('EIO', (name, p) => p === w('twice')) });
    await it.start();
    assert(it.lines.some((line) => line.endsWith(` No answer: ${w('twice')}.`)) && !it.lines.some((line) => line.includes(`${w('twice')}, ${w('twice')}`)), it.lines.join('\n'));
  }

  // ---- the list has a workspace by another path by now: an open chat keeps the folders that it was given, and what
  // changes in its repos comes into these
  {
    repo('as/widgets', { skills: ['a'] });
    fs.symlinkSync(w('as'), w('as-linked'));
    const it = windowOf(['as']), g = await it.start();
    it.list = [w('as-linked')];
    it.read.add(w('as/widgets'));      // Read is on for it, by whichever path it is asked
    await run(it.host.scan());
    write(w('as/widgets/.claude/skills/b/SKILL.md'), words('b'));
    await it.look(g);
    assert.deepStrictEqual(copiesOf('as/widgets'), [skill('a'), skill('b')]);
  }

  // ---- which repos there are, looked at again after some looks, and when somebody asks
  {
    repo('come/widgets', { skills: ['a'] });
    const seen = watched([w('come')], time.io), it = windowOf(['come'], { io: seen.io }), g = await it.start(), scans = () => seen.of('readdir').filter((p) => p === w('come')).length;
    const later = async (ms) => { await time.pass(ms); const stamp = await it.look(g); await time.still(); return [scans(), it.changes, stamp]; };
    repo('come/tools', { skills: ['b'] });
    assert.deepStrictEqual(await later(9999), [1, 1, g.stamp]);
    assert.deepStrictEqual(await later(1), [2, 2, g.stamp], 'it is told of once, and is no part of the chat');
    assert.deepStrictEqual([await later(9999), await later(1), copiesOf('come/tools')], [[2, 2, g.stamp], [3, 2, g.stamp], null]);
    // what a clone has, where it leads, and one that goes; nothing else is told of
    const says = async (n, change) => { change(); await later(10000); assert.strictEqual(it.changes, n, String(change)); };
    await says(3, () => write(w('come/tools/.cursor/skills/x/SKILL.md'), words('x')));
    await says(4, () => write(w('come/tools/.git/config'), configOf('git@github.com:acme/other.git')));
    await says(4, () => write(w('come/tools/README.md'), 'Words.'));
    await says(5, () => fs.rmSync(w('come/tools'), { recursive: true }));
    // a chat that starts sees for itself, and tells the others; and a chat in a window without any repo looks too
    repo('come/tools', { skills: ['b'] });
    assert.deepStrictEqual([reposOf(await it.start()), it.changes], [['come/tools', 'come/widgets'], 6]);
    const none = windowOf(['nothing']), n = await none.start();
    repo('nothing/x', { skills: ['x'] }); await time.pass(10000); await none.look(n); await time.still();
    assert.strictEqual(none.changes, 1);
    fs.rmSync(w('nothing/x'), { recursive: true });

    // ---- asked for by itself, as a window opens: the first that finds a clone tells it too, and two at once are one
    const first = windowOf(['come', 'git'], { io: seen.io }), before = scans();
    await run(Promise.all([first.host.scan(), first.host.scan()]));
    assert.deepStrictEqual([scans() - before, first.changes], [1, 1]);
    await run(first.host.scan());
    assert.deepStrictEqual([scans() - before, first.changes], [2, 1]);
    // as a window opens, Repos hasn't given its list yet
    const opens = windowOf([]); opens.permissions.refresh = async () => { opens.list = [w('come')]; };
    await run(opens.host.scan());
    assert.strictEqual(opens.changes, 1);
    // with another list meanwhile, the new workspace is looked at too; and without any there are no repos
    first.list = [w('come')]; await run(first.host.scan());
    const old = first.host.scan(); first.list = [w('come'), w('look')]; await run(Promise.all([old, first.host.scan()]));
    assert.strictEqual(first.changes, 3);
    first.list = []; await run(first.host.scan());
    assert.deepStrictEqual([first.changes, await first.start()], [4, EMPTY]);
    first.permissions.workspaces = () => { throw new Error('no list'); };
    await run(first.host.scan());
    assert(first.lines.some((line) => line.includes('no list')));
    assert.strictEqual(seen.most, 1);
  }

  // ---- a scan reads what is in each repo as well, also in one that no chat has, and asks whether Read is on for it:
  // the tree shows it. Only what is new is read, and told of
  {
    repo('read/a', { origin: '', skills: ['a'], agents: ['one'] }); repo('read/b', { origin: '', skills: ['b'] }); repo('reads/c', { origin: '', commands: ['c', 'd'] });
    const tops = ['read', 'reads'].map(w), seen = watched(tops, time.io), it = windowOf(['read', 'reads'], { io: seen.io }), ALL = ['read/a', 'read/b', 'reads/c'];
    const files = () => seen.of('readFile').filter((p) => p.endsWith('.md')).map(placeOf).sort();
    /** How often a scan tells of what `change` did, which files it reads, and which repos it asks Permissions about. */
    const scans = async (change = () => {}) => { change(); seen.calls.length = 0; it.asked.length = 0; const was = it.changes; await run(it.host.scan()); return [it.changes - was, files(), it.asked.map(placeOf).sort()]; };
    const C = 'reads/c/.claude/commands/c.md';
    assert.deepStrictEqual(await scans(), [1, ['read/a/.claude/agents/one.md', `read/a/.claude/${skill('a')}`, `read/b/.claude/${skill('b')}`, C, C.replace('c.md', 'd.md')], ALL]);
    assert.deepStrictEqual(await scans(), [0, [], []]);
    assert.deepStrictEqual(await scans(() => write(w(C), words('other'), LATER)), [1, [C], []]);
    assert.deepStrictEqual(await scans(() => fs.rmSync(w(C))), [1, [], []]);
    assert.deepStrictEqual(await scans(() => it.unread.add(w('read/b'))), [1, [], ALL], 'a switch in Permissions');
    assert.deepStrictEqual(await scans(() => it.unread.add(w('elsewhere'))), [0, [], ALL], 'one that changes nothing here');
    // what it read a chat that starts has, and reads no file again but to copy it
    seen.calls.length = 0; it.asked.length = 0;
    assert.deepStrictEqual([Object.keys((await it.start()).agents), files(), it.asked, seen.most], [['one'], [`read/a/.claude/${skill('a')}`, C.replace('c.md', 'd.md')], [], 1]);
    // one that can't be listed just now hasn't answered: nobody reads there
    let isFull = false;
    const full = windowOf(['read', 'reads'], { io: broken('EMFILE', (name, p) => isFull && name === 'readdir' && p === w('read'), seen.io) });
    await run(full.host.scan()); isFull = true; seen.calls.length = 0; await run(full.host.scan());
    assert.deepStrictEqual([...new Set(seen.of('stat').filter((p) => p.endsWith('.md')).map(placeOf))], [C.replace('c.md', 'd.md')]);
  }
  {
    // ---- one repo a turn, so that a chat's look comes in between, and a start that shares the scan too
    for (const name of ['a', 'b', 'c']) repo(`turns/${name}`, { origin: '', skills: [name] });
    const gate = gated((name, p) => name === 'stat' && isIn('turns/a')(p) && p.endsWith('.md')), seen = watched([w('turns')], gate.io), it = windowOf(['turns'], { io: seen.io }), g = await it.start();
    const order = () => { const names = seen.of('stat').filter((p) => p.endsWith('.md')).map((p) => path.basename(path.dirname(p))).join(' '); seen.calls.length = 0; return names; };
    gate.close(); order();
    const scan = it.host.scan(); await time.still(); const look = it.host.look(g); await time.still(); gate.letGo();
    await run(Promise.all([scan, look]));
    // a look asks for each file twice, as it reads and as it copies
    assert.strictEqual(order(), 'a, a b c a b c, b c'.replaceAll(',', ''));
    await run(Promise.all([it.host.scan(), it.begin()]));
    assert.strictEqual(order(), 'a, a b c a b c, b c'.replaceAll(',', ''));
    // two scans at once read once. Where a scan ends while the one before still reads, that one's reading ends too,
    // with the repo whose turn it was: else on a slow drive a look would wait behind more and more of them. The new one
    // goes on after that repo, and then with the first ones
    await run(Promise.all([it.host.scan(), it.host.scan()])); assert.strictEqual(order(), 'a b c');
    gate.close(); const first = it.host.scan(); await time.still(); const second = it.host.scan(); await time.still(); gate.letGo();
    await run(Promise.all([first, second])); assert.strictEqual(order(), 'a b, c a b'.replaceAll(',', ''));
    // and none is read any more where a chat has waited in vain: that one's own look goes on there alone
    gate.close(); const last = it.host.scan(); await time.still(); await it.look(g); gate.letGo(); await run(last); await time.still();
    assert.strictEqual(order(), 'c a, a b c a b c'.replaceAll(',', ''));
    assert.deepStrictEqual([seen.most, time.timers.size], [1, 0]);
  }
  {
    // ---- scans that come faster than all repos can be read, each file taking 10 ms: every repo has its turn all the
    // same, in each workspace by itself
    for (const at of ['round/a', 'round/b', 'round/c', 'round/d', 'round/e', 'round-too/x', 'round-too/y', 'round-too/z']) repo(at, { origin: '', skills: ['s'] });
    const slow = Object.fromEntries(Object.entries(time.io).map(([name, f]) => [name, async (p, ...a) => { if (name === 'stat' && p.endsWith('SKILL.md')) await new Promise((r) => { setTimeout(r, 10); }); return f(p, ...a); }]));
    const it = windowOf(['round', 'round-too'], { io: slow }), shown = async () => (await run(it.host.view({ workdir: w('works'), given: null, lists: { skills: [], commands: [], agents: [] }, off: new Set() }))).nodes.map(({ name }) => name).join('');
    for (let i = 0; i < 10; i++) { it.host.scan(); await time.pass(15); }
    assert.strictEqual(await shown(), 'abcdexyz');
    await time.pass(1000); assert.strictEqual(time.timers.size, 0);
  }
  {
    // ---- a file that isn't taken is no news with each scan: here one by the name of a command of Claude Code's own,
    // and a link that leads out of the repo
    const at = repo('same/widgets', { origin: '', skills: ['a'], commands: ['compact'] }), it = windowOf(['same']);
    write(w('out/SKILL.md'), words('out')); link(w('out'), path.join(at, '.claude/skills/out'));
    for (let i = 0; i < 2; i++) await run(it.host.scan());
    assert.strictEqual(it.changes, 1);
  }
  {
    // ---- two windows of one VS Code, and a second clone of a repo, which comes while a chat of the first is open.
    // Both know what is in it, so they give their chats the same one, and neither undoes the other's copies
    repo('both/server-old', { origin: 'git@github.com:acme/server.git', skills: ['a'] });
    const one = windowOf(['both']), g = await one.start();
    repo('both/server', { skills: ['b'] });
    const two = windowOf(['both']), h = await two.start(), there = () => ['both/server', 'both/server-old'].map((d) => copiesOf(d));
    await run(one.host.scan());
    const last = [await one.look(g), await two.look(h)];
    for (let i = 0; i < 2; i++) for (const [it, given, stamp] of [[one, g, last[0]], [two, h, last[1]]]) assert.deepStrictEqual([await it.look(given), there()], [stamp, [[skill('b')], []]]);
  }

  // ---- the time: 2 seconds in all, and one for Repos and for each workspace; here less
  const MS = { all: 200, workspace: 60 };
  repo('near/widgets', { skills: ['a'], agents: ['tester'] });
  {
    // without the list the last one counts, and before the first there are no repos
    const it = windowOf(['near'], { ms: MS }), never = () => new Promise(() => {});
    assert.deepStrictEqual((await took(it.begin()))[1], 0);
    for (const [refresh, ms] of [[never, 60], [async () => { throw new Error('no Repos'); }, 0], [() => { throw new Error('no Repos'); }, 0]]) {
      Object.assign(it.permissions, { refresh });
      const [g, passed] = await took(it.begin());
      assert.deepStrictEqual([reposOf(g), passed, (await took(it.host.scan()))[1]], [['near/widgets'], ms, ms]);
      it.list = []; assert.deepStrictEqual((await took(it.begin())), [EMPTY, ms]); it.list = [w('near')];
    }
    assert.strictEqual(it.lines.filter((line) => line.includes('no Repos')).length, 6);
    // a chat's own folder that doesn't answer, or fails: the repos come all the same
    const own = gated((name, p) => name === 'realpath' && p === w('works')); own.close();
    const [g, passed] = await took(windowOf(['near'], { ms: MS, io: own.io }).begin());
    assert.deepStrictEqual([reposOf(g), passed], [['near/widgets'], 60]);
    const lost = windowOf(['near'], { ms: MS });
    assert.deepStrictEqual(reposOf(await run(lost.host.start({}))), ['near/widgets']);
    // where only the origin is late, the repo that it works in is known, and isn't given. Repos has it by a link here
    link(w('near'), w('by')); fs.mkdirSync(w('near/widgets/src')); repo('spare/widgets', { skills: ['z'] });
    const slow = gated((name, p) => name === 'readFile' && p === w('near/widgets/.git/config')), by = windowOf(['spare', 'by'], { ms: MS, io: slow.io }); slow.close();
    const [spare, held] = await took(by.begin('near/widgets/src'));
    assert.deepStrictEqual([reposOf(spare), held], [['spare/widgets'], 60]);
    // the other copy, which it was given so, keeps its words also once the origin is there
    slow.letGo(); await time.still();
    assert.deepStrictEqual([await by.look(spare), copiesOf('spare/widgets')], [spare.stamp, [skill('z')]]);
    // a scan that the window asked for is shared by a chat that starts meanwhile, also once nobody waits for it
    const scanned = gated((name, p) => name === 'readdir' && p === w('near')), opens = windowOf(['near'], { ms: MS, io: scanned.io }); scanned.close();
    const scan = opens.host.scan(); await time.pass(70);
    const start = opens.begin(); await time.pass(30); scanned.letGo();
    const [shared, more] = await took(start); await run(scan);
    assert.deepStrictEqual([reposOf(shared), copiesOf('near/widgets'), more, opens.changes], [['near/widgets'], [skill('a')], 0, 2], 'the chat tells of the repo, the scan of what is in it');
  }
  {
    // ---- a scan waits as long for the files as for the folders, and what is read later is told of by itself. A chat
    // that starts has what it has read, also where the files don't answer any more
    repo('files/server', { origin: '', skills: ['b'], agents: ['far'] });
    const gate = gated((name, p) => name === 'stat' && isIn('files')(p) && p.endsWith('.md')), it = windowOf(['files', 'near'], { io: gate.io, ms: MS });
    gate.close();
    assert.deepStrictEqual([(await took(it.host.scan()))[1], it.changes], [60, 1]);
    gate.letGo(); await time.still(); assert.strictEqual(it.changes, 2);
    gate.close();
    const [g, passed] = await took(it.begin());
    assert.deepStrictEqual([Object.keys(g.agents), passed], [['far', 'tester'], 60]);
    gate.letGo(); await time.still();
    // and where the folders of two come late, both are read
    const folders = gated((name, p) => name === 'readdir' && ['files', 'near'].some((d) => p === w(d))), both = windowOf(['files', 'near'], { io: folders.io, ms: MS });
    folders.close(); await run(both.host.scan()); assert.deepStrictEqual(both.asked, []);
    folders.letGo(); await time.still(); assert.deepStrictEqual(both.asked.map(placeOf).sort(), ['files/server', 'near/widgets']);
  }
  {
    // ---- a workspace that doesn't answer
    repo('far/server', { skills: ['b'], agents: ['far'] });
    const gate = gated((name, p) => name === 'readdir' && p === w('far')), seen = watched([w('far'), w('near')], gate.io);
    const it = windowOf(['far', 'near'], { io: seen.io, ms: MS }), inFar = () => { const n = seen.calls.filter(([, p]) => isIn('far')(p)).length; seen.calls.length = 0; return n; };
    gate.close();
    const [g, passed] = await took(it.begin());
    assert.deepStrictEqual([reposOf(g), copiesOf('near/widgets'), Object.keys(g.agents), passed, inFar()], [['near/widgets'], [skill('a')], ['tester'], 60, 1]);
    assert.deepStrictEqual(it.lines, [`Repos in the chat at ${w('works')}: ${w('near/widgets')} (1 skill, 1 sub-agent). No answer: ${w('far')}.`]);
    // until it settles it isn't asked again, nor waited for
    for (let i = 0; i < 2; i++) {
      assert.deepStrictEqual(await took(it.host.look(g)), [{ stamp: g.stamp, servers: {} }, 0]);
      assert.deepStrictEqual(await took(it.begin()), [g, 0]);
      await time.pass(10000);
    }
    assert.deepStrictEqual([inFar(), it.asked.some(isIn('far')), it.changes], [0, false, 1]);
    // and then its repos are there
    gate.letGo(); await time.still();
    assert.strictEqual(it.changes, 2);
    const [h, again] = await took(it.begin());
    assert.deepStrictEqual([reposOf(h), copiesOf('far/server'), Object.keys(h.agents), again], [['far/server', 'near/widgets'], [skill('b')], ['far', 'tester'], 0]);
    // one that answered before: its repos are given too, as they were, and no file of theirs is called
    await time.pass(10000); await it.look(h); await time.still();
    gate.close(); inFar(); it.asked.length = 0; it.lines.length = 0;
    write(w('far/server/.claude/skills/c/SKILL.md'), words('c'));
    assert.deepStrictEqual([await took(it.begin()), inFar(), it.asked.some(isIn('far'))], [[h, 60], 1, false]);
    assert(it.lines[0].endsWith(`${w('far/server')} (1 skill, 1 sub-agent), ${w('near/widgets')} (1 skill, 1 sub-agent). No answer: ${w('far')}.`), it.lines[0]);
    assert.deepStrictEqual([await took(it.host.look(h)), await took(it.begin()), inFar()], [[{ stamp: h.stamp, servers: {} }, 0], [h, 0], 0]);
    // its folder is there also where something took it away
    fs.rmSync(ROOT, { recursive: true }); await it.start();
    assert.deepStrictEqual([copiesOf('far/server'), copiesOf('near/widgets')], [[], [skill('a')]]);
    gate.letGo(); await time.still();
    assert.deepStrictEqual([seen.most, await it.look(h) !== h.stamp, copiesOf('far/server')], [1, true, ['b', 'c'].map(skill)]);
  }
  {
    // ---- one that answers after it was given up, while the files of another are read: what a chat is given it keeps
    fs.rmSync(CACHE, { recursive: true });
    const far = gated((name, p) => name === 'readdir' && p === w('far')), near = gated((name, p) => name === 'stat' && isIn('near')(p) && p.endsWith('.md'), far.io), it = windowOf(['far', 'near'], { io: near.io, ms: MS });
    far.close(); near.close();
    const start = it.begin(); await time.pass(90); far.letGo(); await time.pass(10); near.letGo();
    const g = await run(start), ALL = ['far/server', 'near/widgets'];
    assert.deepStrictEqual([reposOf(g), g.folders, ALL.map((d) => copiesOf(d)), Object.keys(g.agents)], [ALL, ALL.map((d) => folderOf(d)), [[], [skill('a')]], ['tester']]);
    assert(it.lines[0].endsWith(`: ${w('near/widgets')} (1 skill, 1 sub-agent). No answer: ${w('far')}.`), it.lines[0]);
    assert.deepStrictEqual([await it.look(g) !== g.stamp, copiesOf('far/server')], [true, ['b', 'c'].map(skill)]);
  }
  {
    // ---- what is known to keep a repo's words out holds at once, whether its workspace answers or not
    const at = repo('off/server', { skills: ['a', 'b'], agents: ['far'] }), BOTH = ['a', 'b'].map(skill), whole = () => copiesOf('off/server').filter((p) => !path.basename(p).startsWith('.'));
    const own = gated((name, p) => name === 'rename' && p.startsWith(path.join(folderOf('off/server'), '.claude/skills/b'))), gate = gated((name, p) => name === 'stat' && isIn('off')(p) && p.endsWith('.md'), own.io);
    const it = windowOf(['off'], { io: gate.io, ms: MS }), off = () => it.host.choose(at, false), on = () => it.host.choose(at, true), g = await it.start();
    let last = g.stamp;
    const looks = async () => { const [{ stamp }, ms] = await took(it.host.look(g)), isOther = stamp !== last; last = stamp; return [isOther, whole(), ms]; };
    const answers = async () => { gate.letGo(); await time.still(); };
    await off(); gate.close(); assert.deepStrictEqual(await looks(), [true, [], 60], 'its files come too late');
    // switched on again it comes with the answer, as nothing of it can be read
    await on(); assert.deepStrictEqual(await looks(), [false, [], 0]);
    await answers(); assert.deepStrictEqual(whole(), BOTH);
    gate.close(); await off(); assert.deepStrictEqual(await looks(), [true, [], 0], 'it is looked at beside');
    await on(); await answers(); assert.deepStrictEqual(await looks(), [true, BOTH, 0]);
    gate.close(); await it.look(g); await off(); assert.deepStrictEqual(await looks(), [true, [], 0], 'nobody asks there');
    await on(); await answers(); assert.deepStrictEqual(await looks(), [true, BOTH, 0]);
    // the same as a chat starts
    gate.close(); await it.look(g); await off(); it.lines.length = 0;
    const [h, ms] = await took(it.begin());
    assert.deepStrictEqual([reposOf(h), h.agents, whole(), ms], [['off/server'], {}, [], 0]);
    assert.deepStrictEqual(it.lines, [`Repos in the chat at ${w('works')}: none. Left out: ${at} (switched off). No answer: ${w('off')}.`]);
    // one that is looked at beside has answered: what is known of it is given
    await on(); await answers(); it.lines.length = 0; await it.start();
    assert.deepStrictEqual(it.lines, [`Repos in the chat at ${w('works')}: ${at} (2 skills, 1 sub-agent).`]);
    assert.deepStrictEqual(await looks(), [true, BOTH, 0]);
    // of Read the last answer counts there, as Permissions asks the disk
    gate.close(); await it.look(g); it.unread.add(at); it.asked.length = 0;
    assert.deepStrictEqual([await looks(), it.asked], [[false, BOTH, 0], []]);
    await answers(); assert.deepStrictEqual(await looks(), [true, [], 0]);
    await windowOf(['off']).start(); assert.deepStrictEqual(whole(), BOTH);
    gate.close(); assert.deepStrictEqual(await looks(), [true, [], 60], 'also where another window has made them');
    // what is looked at beside is asked about anew
    await answers(); it.unread.clear(); await it.look(g); await time.still(); assert.deepStrictEqual(whole(), BOTH);
    // who was given up while at work in our folder goes on with it, and the look after makes it right
    await it.look(g); for (const name of ['a', 'b']) write(path.join(at, '.claude', skill(name)), words(name) + ' More.');
    last = await it.look(g); assert.deepStrictEqual(whole(), BOTH);
    for (const name of ['a', 'b']) write(path.join(at, '.claude', skill(name)), words(name));
    own.close(); assert.strictEqual((await looks())[2], 60);
    await off(); assert.deepStrictEqual(await looks(), [true, [], 0]);
    own.letGo(); await time.still(); assert.deepStrictEqual(whole(), [skill('b')]);
    assert.deepStrictEqual([await looks(), await looks()], [[true, [], 0], [false, [], 0]]);
    await on(); await it.look(g); await time.still(); assert.deepStrictEqual(whole(), BOTH);
    // where nobody could ask Permissions yet its answer isn't known: older copies stay, as another window's chats may
    // have them. The switch is known at once
    for (const [kept, left, line] of [[[], BOTH, 'none.'], [[[KEY, { [at]: { words: false } }]], [], `none. Left out: ${at} (switched off).`]]) {
      const opens = windowOf(['off'], { io: gate.io, ms: MS }); opens.kept = new Map(kept); gate.close();
      const [first, waited] = await took(opens.begin());
      assert.deepStrictEqual([reposOf(first), first.agents, whole(), waited], [['off/server'], {}, left, 60]);
      assert.strictEqual(opens.lines[0], `Repos in the chat at ${w('works')}: ${line} No answer: ${w('off')}.`);
      await answers();
    }
  }
  {
    // ---- the same for the second copy of a repo, where the first has words now
    fs.mkdirSync(path.join(repo('p/server'), '.claude')); repo('q/server', { skills: ['b'] });
    const gate = gated((name, p) => name === 'stat' && isIn('q')(p) && p.endsWith('.md')), seen = watched([w('p')], gate.io), it = windowOf(['p', 'q'], { io: seen.io, ms: MS });
    const g = await it.start(), there = () => ['p/server', 'q/server'].map((d) => copiesOf(d));
    // a chat that works in one of them isn't given the other, and leaves its copies as other chats have them
    const h = await it.start('p/server');
    assert.deepStrictEqual([reposOf(h), await it.look(h), there()], [[], '', [[], [skill('b')]]]);
    gate.close(); write(w('p/server/.claude/skills/a/SKILL.md'), words('a'));
    assert.deepStrictEqual([(await took(it.host.look(g)))[1], there()], [60, [[skill('a')], []]]);
    gate.letGo(); await time.still(); await it.look(g);
    // a workspace that answers has that done in its turn alone, and once
    seen.calls.length = 0; await it.look(g);
    assert.deepStrictEqual(['p/server', 'q/server'].map((d) => seen.of('readFile').filter((p) => path.dirname(p) === folderOf(d)).length), [1, 1]);
  }
  {
    // ---- our own disk is slow: what is kept out goes before what is new
    for (const name of ['a', 'b']) repo(`turn/${name}`, { origin: '', skills: [name] });
    const own = gated((name, p) => name === 'rename' && p.startsWith(folderOf('turn/a'))), it = windowOf(['turn'], { io: own.io, ms: MS }), g = await it.start();
    write(w('turn/a/.claude/skills/a/SKILL.md'), words('a') + ' More.'); await it.host.choose(w('turn/b'), false); own.close();
    assert.deepStrictEqual([(await took(it.host.look(g)))[1], copiesOf('turn/b')], [60, []]);
    own.letGo(); await time.still();
    // and a look has one time for both, also where they are in two workspaces and one of these doesn't answer
    const gate = gated((name, p) => name === 'stat' && isIn('off')(p) && p.endsWith('.md')), disk = gated((name, p) => p.startsWith(CACHE), gate.io), both = windowOf(['near', 'off'], { io: disk.io, ms: MS });
    const h = await both.start(); gate.close(); await both.look(h); await both.host.choose(w('off/server'), false); disk.close();
    assert.strictEqual((await took(both.host.look(h)))[1], 60);
    disk.letGo(); gate.letGo(); await time.still();
  }
  {
    // ---- what is looked at beside goes by its own answer, but not before our folder is empty by the last one
    const at = repo('soon/server', { skills: ['a'] });
    let calls = 0;
    const own = gated((name, p) => name === 'lstat' && p === folderOf('soon/server') && ++calls === 1), gate = gated((name, p) => name === 'stat' && isIn('soon')(p) && p.endsWith('.md'), own.io);
    const it = windowOf(['soon'], { io: gate.io, ms: MS }); it.unread.add(at);
    const g = await it.start();
    gate.close(); await it.look(g); gate.letGo(); await time.still(); it.unread.clear();
    calls = 0; own.close();
    const [{ stamp }, passed] = await took(it.host.look(g));
    own.letGo(); await time.still();
    assert.deepStrictEqual([passed, copiesOf('soon/server'), await it.look(g) !== stamp], [60, [skill('a')], true]);
  }
  {
    // ---- a repo whose files don't answer, whichever call of them it is
    const at = repo('hang/server', { skills: ['b'], agents: ['far'] }), file = path.join(at, '.claude', skill('b'));
    for (const [call, held] of [['stat', file], ['readFile', file], ['realpath', file], ['readdir', path.join(at, '.claude/skills')]]) {
      fs.rmSync(CACHE, { recursive: true });
      const gate = gated((name, p) => name === call && p === held), seen = watched([w('hang'), w('near')], gate.io), it = windowOf(['hang', 'near'], { io: seen.io, ms: MS });
      const inHang = () => { const n = seen.calls.filter(([, p]) => isIn('hang')(p)).length; seen.calls.length = 0; return n; };
      gate.close();
      const [g, passed] = await took(it.begin());
      assert.deepStrictEqual([reposOf(g), copiesOf('hang/server'), copiesOf('near/widgets'), Object.keys(g.agents), passed], [['hang/server', 'near/widgets'], [], [skill('a')], ['tester'], 60], call);
      assert.deepStrictEqual(it.lines, [`Repos in the chat at ${w('works')}: ${w('near/widgets')} (1 skill, 1 sub-agent). No answer: ${w('hang')}.`], call);
      inHang();
      write(w('near/widgets/.claude/skills/fresh/SKILL.md'), words('fresh'));
      const [{ stamp }, looked] = await took(it.host.look(g)), [h, started] = await took(it.begin());
      assert.deepStrictEqual([looked, started, inHang(), it.changes, stamp !== g.stamp, stamp === h.stamp], [0, 0, 0, 1, true, true], call);
      assert.deepStrictEqual([reposOf(h), it.asked.some(isIn('hang'))], [reposOf(g), false], call);
      gate.letGo(); await time.still();
      assert.deepStrictEqual([it.changes, copiesOf('hang/server')], [2, [skill('b')]], call);
      const [after, late] = await took(it.host.look(g));
      assert.deepStrictEqual([after.stamp !== stamp, late, seen.most], [true, 0, 1], call);
      assert.deepStrictEqual([Object.keys((await it.start()).agents), await it.look(g)], [['far', 'tester'], after.stamp], call);
      fs.rmSync(w('near/widgets/.claude/skills/fresh'), { recursive: true });
    }
  }
  {
    // ---- copies that take longer than there is time: each folder is there, and the sub-agents, read by then, too
    fs.rmSync(CACHE, { recursive: true });
    const gate = gated((name, p) => name === 'rename' && p.startsWith(folderOf('far/server'))), it = windowOf(['far', 'near'], { io: gate.io, ms: MS });
    gate.close();
    const [g, passed] = await took(it.begin());
    assert.deepStrictEqual([reposOf(g), passed, Object.keys(g.agents), copiesOf('near/widgets')], [['far/server', 'near/widgets'], 200, ['far', 'tester'], [skill('a')]]);
    assert(copiesOf('far/server').every((p) => path.basename(p).startsWith('.')), 'none is whole');
    const [{ stamp }, looked] = await took(it.host.look(g));
    assert.deepStrictEqual([stamp, looked], [g.stamp, 0]);
    gate.letGo(); await time.still();
    const after = await it.look(g);
    assert.deepStrictEqual([it.changes, after !== g.stamp, await it.look(g), copiesOf('far/server')], [2, true, after, ['b', 'c'].map(skill)]);
    // the same where they were right before: what a chat finds as it starts may be half of a change
    write(w('far/server/.claude/skills/b/SKILL.md'), words('b') + ' More.'); gate.close();
    const [h, more] = await took(it.begin());
    gate.letGo(); await time.still();
    assert.deepStrictEqual([more, await it.look(h) !== h.stamp], [200, true]);
    // a look waits no longer for the copies than for the files
    write(w('far/server/.claude/skills/b/SKILL.md'), words('b') + ' Even more.'); gate.close();
    assert.strictEqual((await took(it.host.look(h)))[1], 60);
    gate.letGo(); await time.still(); await it.look(h);
    // a chat that starts meanwhile waits behind that, once: its own scan is given up too
    write(w('far/server/.claude/skills/b/SKILL.md'), words('b')); gate.close();
    const first = it.begin(); await time.pass(100);
    const [i, behind] = await took(it.begin());
    assert.deepStrictEqual([reposOf(i), Object.keys(i.agents), behind, (await took(it.begin()))[1], (await took(it.host.look(i)))[1]], [reposOf(h), ['far', 'tester'], 60, 0, 0]);
    await run(first); gate.letGo(); await time.still();
    assert.notStrictEqual(await it.look(i), i.stamp);
  }
  {
    // ---- no time left: each folder is there all the same, as Claude Code takes only those that it finds as it starts
    fs.rmSync(CACHE, { recursive: true });
    const gate = gated((name, p) => name === 'readdir' && p === w('far')), it = windowOf(['far', 'near'], { io: gate.io, ms: { all: 100, workspace: 60 } });
    it.permissions.refresh = () => new Promise(() => {}); gate.close();
    const [[g, copies], passed] = await took(it.begin().then((given) => [given, copiesOf('near/widgets')]));
    assert.deepStrictEqual([reposOf(g), copies, passed], [['near/widgets'], [], 100]);
    gate.letGo(); await time.still();
    assert.notStrictEqual(await it.look(g), g.stamp);
  }
  {
    // ---- a look waits for a workspace once. One that came late is slow, not dead: the next is answered at once with
    // what is known, and the files are looked at beside that
    const gate = gated((name, p) => name === 'stat' && isIn('far')(p)), seen = watched([w('far'), w('near')], gate.io), it = windowOf(['far', 'near'], { io: seen.io, ms: MS }), g = await it.start();
    const tell = (text) => write(w('far/server/.claude/skills/b/SKILL.md'), words(text));
    gate.close(); tell('one'); write(w('near/widgets/.claude/skills/fresh/SKILL.md'), words('fresh'));
    const [zero, waited] = await took(it.host.look(g));
    assert.deepStrictEqual([waited, zero.stamp !== g.stamp, copiesOf('near/widgets')], [60, true, ['a', 'fresh'].map(skill)], 'what changed elsewhere is there all the same');
    assert.deepStrictEqual(await took(it.host.look(g)), [zero, 0]);
    gate.letGo(); await time.still();
    assert.strictEqual(it.changes, 2);
    gate.close(); tell('other');
    const one = await took(it.host.look(g));
    assert.deepStrictEqual([one[1], one[0].stamp !== zero.stamp], [0, true]);
    // what came of it beside is told of as well, and is there with the look after
    gate.letGo(); await time.still();
    assert.strictEqual(it.changes, 3);
    const [two, passed] = await took(it.host.look(g));
    assert.deepStrictEqual([passed, two.stamp !== one[0].stamp, it.changes], [0, true, 3]);
    // in time again: it is waited for as any other. And nothing new is told of where there is none
    gate.close();
    assert.deepStrictEqual(await took(it.host.look(g)), [two, 60]);
    gate.letGo(); await time.still();
    // beside, it has as long as any other: then nobody asks there until it is done, also not later
    gate.close(); await it.look(g); await time.pass(60); seen.calls.length = 0;
    for (let i = 0; i < 3; i++) await it.look(g);
    gate.letGo(); await time.still();
    assert.deepStrictEqual(seen.of('readdir').filter(isIn('far')).map(placeOf), ['far/server/.cursor/skills'], 'the end of that look itself');
    // of two that were given up both have to be done: here one file after another answers, five for each
    await it.look(g); gate.close(); await run(Promise.all([it.host.look(g), it.host.look(g)]));
    for (let i = 0; i < 7; i++) { gate.letGo(); gate.close(); await time.still(); assert.strictEqual((await took(it.begin()))[1], 0, String(i)); }
    gate.letGo(); await time.still(); await it.look(g);
    // a scan under way there is waited for the same way: not at all where the last one was late
    for (const ms of [60, 0]) {
      gate.close(); const scan = it.host.scan(); await time.still();
      assert.deepStrictEqual([(await took(it.host.look(g)))[1], (await took(it.host.look(g)))[1]], [ms, 0]);
      await time.pass(1); gate.letGo(); await run(scan); await it.look(g);
    }
    assert.deepStrictEqual([it.changes, seen.most, time.timers.size], [3, 1, 0]);
    fs.rmSync(w('near/widgets/.claude/skills/fresh'), { recursive: true });
  }
  {
    // ---- a slow drive: 30 clones, and each call takes 2 ms
    for (let i = 10; i < 40; i++) repo(`slow/r${i}`, i === 10 ? { skills: ['s'], agents: ['a10'] } : {});
    const slow = Object.fromEntries(Object.entries(time.io).map(([name, f]) => [name, async (p, ...a) => { if (isIn('slow')(p)) await new Promise((r) => { setTimeout(r, 2); }); return f(p, ...a); }]));
    const seen = watched([w('slow')], slow), ALL = ['slow/r10', 'slow/r20', 'slow/r30'];
    // without a scan before, a window's first chat would never have its repos
    assert.deepStrictEqual(await took(windowOf(['slow'], { io: slow, ms: MS }).begin()), [EMPTY, 60]);
    const it = windowOf(['slow'], { io: seen.io, ms: MS });
    assert.strictEqual((await took(it.host.scan()))[1], 60, 'nobody waits longer for it');
    assert.strictEqual(it.changes, 0);
    await time.pass(1000);
    assert.strictEqual(it.changes, 1);
    const [g, passed] = await took(it.begin());
    assert.deepStrictEqual([reposOf(g), Object.keys(g.agents), copiesOf(ALL[0]), passed < 60], [[ALL[0]], ['a10'], [skill('s')], true], 'its files come first, and only then is it scanned again');
    // more of them, which a chat that starts finds beside that: the clones are told of, and what is in them, which
    // takes longer, once more. With more than can be looked at in time, their copies come with a later message
    for (const i of [20, 30]) repo(`slow/r${i}`, { skills: Array.from({ length: 20 }, (_, n) => `s${n}`), agents: [`a${i}`] });
    await time.pass(10000); assert.deepStrictEqual(await it.start(), g); await time.pass(1000);
    assert.strictEqual(it.changes, 3);
    const [h, longer] = await took(it.begin());
    assert.deepStrictEqual([reposOf(h), ALL.slice(1).map((d) => copiesOf(d)), longer], [ALL, [[], []], 60]);
    assert.strictEqual((await took(it.host.look(h)))[1], 0);
    await time.pass(1000);
    const [{ stamp }, looked] = await took(it.host.look(h));
    assert.deepStrictEqual([stamp !== h.stamp, looked, ALL.map((d) => copiesOf(d).length)], [true, 0, [1, 20, 20]]);
    // and one that comes while it is scanned doesn't wait
    await time.pass(10000); assert((await took(it.host.look(h)))[1] < 60);
    assert.deepStrictEqual(await took(it.host.look(h)), [{ stamp, servers: {} }, 0]);
    await time.pass(5000);
    assert.deepStrictEqual([seen.most, time.timers.size, Object.keys((await it.start()).agents)], [1, 0, ['a10', 'a20', 'a30']]);
    await time.pass(5000);
  }

  // ---- the repos in the sidebar's lists: what is known, for the chat in front
  {
    const at = repo('shown/widgets', { skills: ['a', 'b'], agents: ['tester'] }), NONE = { skills: [], commands: [], agents: [] };
    repo('shown/tools', { origin: '', commands: ['c'] });
    const own = gated((name, p) => name === 'realpath' && p === w('works')), seen = watched([w('shown'), w('works')], own.io), it = windowOf(['shown'], { io: seen.io, ms: MS });
    const view = (given, { of = it, from = 'works', lists = NONE } = {}) => of.host.view({ workdir: w(from), given, lists, off: new Set() });
    /** Each node: its name, whether it is grey, and what it says in Skills and in Agents. */
    const tree = async (...a) => (await run(view(...a))).nodes.map(({ name, grey, says }) => [name, grey, says.skills, says.agents].join('|'));
    const NEXT = "from this chat's next start · ", TOOLS = 'tools|false||', ALL = [TOOLS, 'widgets|false|2 · 10 tokens|1'];
    assert.deepStrictEqual(await run(view(null)), { nodes: [], grey: {}, replaced: {} }, 'before a scan nothing is known');
    await run(it.host.scan());
    assert.deepStrictEqual(await tree(null), ALL, 'a repo that no chat has yet, with its rows');
    const g = await it.start();
    assert.deepStrictEqual(await tree(g), ALL);
    // cloned since; and a sub-agent that is another now, which a chat that starts has
    repo('shown/later', { skills: ['x'] }); write(w('shown/widgets/.claude/agents/tester.md'), words('tester') + ' More.');
    await run(it.host.scan());
    assert.deepStrictEqual(await tree(g), [`later|false|${NEXT}1 · 10 tokens|`, TOOLS, `widgets|false|2 · 10 tokens|${NEXT}1`]);
    const SINCE = ['later|false|1 · 10 tokens|', ...ALL];
    for (const given of [null, undefined, await it.start()]) assert.deepStrictEqual(await tree(given), SINCE);
    await it.host.choose(at, false);
    assert.deepStrictEqual([(await tree(g))[2], (await tree(null))[2]], ['widgets|true|2|still in this chat · 1', 'widgets|true|2|1']);
    await it.host.choose(at, true);
    // it asks nobody: neither the disk, nor Permissions. Where no chat runs it asks for that folder alone
    seen.calls.length = 0; it.asked.length = 0; await tree(g);
    assert.deepStrictEqual([seen.calls, it.asked], [[], []]);
    await tree(null); assert(seen.calls.length > 0 && seen.calls.every(([, p]) => isIn('works')(p)));
    // and where that one doesn't answer no longer than for a workspace, and once
    const asks = () => { const n = seen.of('realpath').filter((p) => p === w('works')).length; seen.calls.length = 0; return n; };
    asks(); own.close();
    for (let i = 0; i < 2; i++) assert.deepStrictEqual(await took(Promise.all([view(null), view(null)]).then(([a, b]) => [a.nodes.length, b.nodes.length])), [[3, 3], 60]);
    assert.strictEqual(asks(), 1);
    own.letGo(); await time.still(); await tree(null); assert.strictEqual(asks(), 1);

    // the repo that the chat works in, by the folder that Repos has it by; a worktree goes by its own
    link(w('shown'), w('linked')); write(path.join(at, '.git/worktrees/x/commondir'), '../..\n'); write(w('shown/trees/x/.git'), `gitdir: ${path.join(at, '.git/worktrees/x')}\n`);
    const linked = windowOf(['linked']), lists = { ...NONE, agents: [{ name: 'own', source: 'this folder', description: '', file: '/x/own.md' }] };
    for (const [from, top] of [['shown/widgets/.claude', 'linked/widgets'], ['linked/widgets', 'linked/widgets'], ['shown/trees/x', 'shown/trees/x'], ['works', 'works']])
      for (const given of [await linked.start(from), null]) assert.strictEqual((await run(view(given, { of: linked, from, lists }))).nodes[0].hover.split('\n')[0], w(top), from);
    assert.deepStrictEqual(await tree(null, { of: linked, from: 'shown/widgets' }), SINCE.slice(0, 2));

    // taken off Repos' list: Read is off for most, which holds with the chat's next message, and is shown at once. It
    // takes a look at the disk to ask that, so it is asked once
    it.read.add(w('shown/tools')); it.list = []; it.changes = 0;
    const scan = async () => { seen.calls.length = 0; const [, ms] = await took(it.host.scan()); return [ms, seen.calls.some(([, p]) => isIn('shown')(p)), it.changes]; };
    assert.deepStrictEqual([await scan(), await tree(g)], [[0, true, 1], [TOOLS, 'widgets|true|Read is off · 2|still in this chat · 1']]);
    assert.deepStrictEqual([await scan(), await tree(null)], [[0, false, 1], []]);
    it.list = [w('shown')];
    assert.deepStrictEqual([(await scan())[2], await tree(g)], [2, [`later|false|${NEXT}1 · 10 tokens|`, TOOLS, `widgets|false|2 · 10 tokens|${NEXT}1`]]);
    assert.deepStrictEqual([seen.most, time.timers.size], [1, 0]);
    // each such workspace is, and as long as one of its repos has no answer: here the look of a chat that was given the
    // first alone has asked for that one
    repo('left/a', { origin: '', skills: ['a'] }); repo('left-too/c', { origin: '', skills: ['c'] });
    const left = windowOf(['left-too', 'left']), one = await left.start(); repo('left/b', { origin: '', skills: ['b'] });
    const two = await left.start(), OUT = (name) => `${name}|true|Read is off · 1|`;
    left.list = []; await run(left.host.scan()); assert.deepStrictEqual(await tree(two, { of: left }), ['c', 'a', 'b'].map(OUT));
    left.read.add(w('left/b')); await left.look(one); left.asked.length = 0; await run(left.host.scan());
    assert.deepStrictEqual([left.asked.map(placeOf), await tree(two, { of: left })], [['left/b'], [OUT('c'), OUT('a'), 'b|false|1 · 10 tokens|']]);

    // whatever fails, there is an answer
    const { stamp } = it.permissions; it.permissions.stamp = () => { throw new Error('no stamp'); };
    assert.deepStrictEqual([await run(view(g)), it.lines.at(-1).includes('no stamp')], [{ nodes: [], grey: {}, replaced: {} }, true]);
    it.permissions.stamp = stamp;
    assert.deepStrictEqual(await run(it.host.view({ given: null, lists: NONE, off: new Set() })), { nodes: [], grey: {}, replaced: {} });
  }

  // ---- the skills that a chat has itself, beside which the company's search is read: of the repos those that it was
  // given, as they are now, and what the lists say of the rest. Nobody is asked, neither the disk nor Permissions
  {
    const at = repo('has/widgets', { skills: ['a', 'b'] }), NONE = { skills: [], commands: [], agents: [] }, seen = watched([w('has')], time.io), it = windowOf(['has'], { io: seen.io });
    const lists = { ...NONE, skills: [{ name: 'mine', source: 'yours', description: '', file: path.join(HOME, '.claude/skills/mine/SKILL.md') }] };
    const has = (given, o) => it.host.skillsOf({ given, lists: NONE, off: new Set(), ...o }).map(({ at: whose, called }) => `${path.isAbsolute(whose) ? placeOf(whose) : whose}|${called}`);
    const g = await it.start(), ITS = ['has/widgets|a', 'has/widgets|b'];
    seen.calls.length = 0; it.asked.length = 0;
    assert.deepStrictEqual([has(g), has(g, { lists, off: new Set(['a']) }), seen.calls, it.asked], [ITS, [ITS[1], '|mine'], [], []]);
    // of a repo cloned since it has nothing before it starts again; one switched off has nothing for it at once
    repo('has/later', { skills: ['x'] }); await run(it.host.scan());
    assert.deepStrictEqual([has(g), has(await it.start())], [ITS, ['has/later|x', ...ITS]]);
    await it.host.choose(at, false); assert.deepStrictEqual(has(g), []);
    await it.host.choose(at, true); assert.deepStrictEqual(has(g), ITS);
    // one that was given nothing, or runs elsewhere, has what the lists say
    for (const given of [null, undefined, {}]) assert.deepStrictEqual(has(given, { lists }), ['|mine']);
    // of the repo that it works in its skills for Cursor, as the lists have the rest of it
    repo('has/tools', { skills: ['own'], cursor: ['triage'] });
    assert.deepStrictEqual(has(await it.start('has/tools')), ['this folder|triage', 'has/later|x', ...ITS]);
  }

  // ---- what fails costs nothing else, and is said
  {
    const it = windowOf(['near']), g = await it.start();
    it.permissions.copyView = () => { throw new Error('no switches'); }; it.unread.add('another');
    assert.deepStrictEqual([await it.look(g), it.lines.at(-1).includes('no switches')], [g.stamp, true], 'the last answer counts');
    // with no answer yet the copies that are there go: nobody has said that Read is on
    const first = windowOf(['near']); first.permissions.copyView = it.permissions.copyView; assert.deepStrictEqual(copiesOf('near/widgets'), [skill('a')]);
    assert.deepStrictEqual([reposOf(await first.start()), copiesOf('near/widgets')], [['near/widgets'], []]);
    for (const given of [undefined, null, {}, { ...g }]) assert.deepStrictEqual(await run(it.host.look(given)), { stamp: given?.stamp ?? '', servers: {} });
    // a workspace whose folders can't be listed just now: its repos are given as they were
    let isFull = false;
    const some = windowOf(['near'], { io: broken('EMFILE', (name, p) => isFull && name === 'readdir' && p === w('near')) }), s = await some.start();
    isFull = true; some.asked.length = 0;
    assert.deepStrictEqual([await some.start(), some.asked, some.lines.at(-1).endsWith(` No answer: ${w('near')}.`)], [s, [], true]);
    // our folder is a link: what is behind it stays as it is
    fs.rmSync(folderOf('near/widgets'), { recursive: true }); write(w('mine/own.md'), 'Mine.'); link(w('mine'), folderOf('near/widgets'));
    await windowOf(['near']).start();
    assert.deepStrictEqual([copiesOf('near/widgets'), fs.readdirSync(w('mine')), fs.lstatSync(folderOf('near/widgets')).isSymbolicLink()], [[skill('a')], ['own.md'], false]);
    // our own disk is full: that is said once, not with each message
    for (const [call, line] of [['mkdir', `${folderOf('near/widgets')}: ENOSPC: mkdir`], ['writeFile', `${w('near/widgets/.claude/skills/a/SKILL.md')}: its copy can't be written`]]) {
      fs.rmSync(CACHE, { recursive: true, force: true });
      const full = windowOf(['near'], { io: broken('ENOSPC', (name, p) => name === call && p.startsWith(CACHE)) }), f = await full.start();
      await full.look(f);
      assert.deepStrictEqual([reposOf(f), Object.keys(f.agents), full.lines.filter((l) => l === line).length], [['near/widgets'], ['tester'], 1], call);
    }
    // and whoever is told of a change fails
    const deaf = windowOf(['near'], { onChange: () => { throw new Error('nobody there'); } });
    await run(deaf.host.scan());
    assert(deaf.lines.some((line) => line.includes('nobody there')));
  }

  // ---- a switch
  {
    const it = windowOf(['two', 'git']), [one, two] = ['two/server', 'git/widgets'].map(w), kept = () => it.kept.get(KEY);
    await run(it.host.choose(one, false)); assert.deepStrictEqual([kept(), it.changes], [undefined, 0], 'no clone that is known');
    await it.start();
    await it.host.choose(one, false); assert.deepStrictEqual([kept(), it.changes], [{ [one]: { words: false } }, 2]);
    await it.host.choose(two, true, 'cursor'); await it.host.choose(two, false); await it.host.choose(one, true);
    assert.deepStrictEqual([kept(), it.changes], [{ [one]: { words: true }, [two]: { cursor: true, words: false } }, 5]);
    for (const a of [[one, 'no'], [one, undefined], [one, 1], [one, false, 'agents'], [one, false, '__proto__'], [w('two'), false], [undefined, false]]) await it.host.choose(...a);
    assert.deepStrictEqual([kept()[one], Object.keys(kept()), it.changes], [{ words: true }, [one, two], 5]);
    // something else that is kept there counts as nothing chosen, and goes as soon as something is
    for (const odd of ['x', 7, null, [{ words: false }], { [one]: 'off', [two]: null }, { [one]: { words: 'no' } }]) {
      it.kept.set(KEY, odd);
      assert.deepStrictEqual([(await it.start()).reals.includes(one), it.lines.at(-1).includes('switched off')], [true, false], JSON.stringify(odd));
    }
    for (const odd of ['x', [1], { [two]: null }]) { it.kept.set(KEY, odd); await it.host.choose(one, false); assert.deepStrictEqual(kept(), { [one]: { words: false } }); }
  }

  // ---- skills for the editor Cursor
  const [CURSOR, MAIN] = ['cursor', 'cursor-main'].map((kind) => path.join(path.dirname(ROOT), kind)), ofCursor = (at) => copiesOf(at, CURSOR), ofMain = (at) => copiesOf(at, MAIN), NO_ROWS = { skills: [], commands: [], agents: [] };
  /** Writes one, and one that Claude has to say something about, as its words name Cursor. */
  const forCursor = (at, name, text = words(name)) => { const file = w(`${at}/.cursor/skills/${name}/SKILL.md`); write(file, text); return file; };
  const asking = (name, more = '') => `${words(name)} In Cursor.${more}`;
  /** The nodes that the lists show, by name; and of one its skills, by name: the row's end, whether it is grey, why. */
  const nodesOf = async (it, given = null, from = 'works', lists = NO_ROWS) => Object.fromEntries((await run(it.host.view({ workdir: w(from), given, lists, off: new Set() }))).nodes.map((n) => [n.name, n]));
  const rowsOf = (n) => Object.fromEntries((n?.rows.skills ?? []).map((r) => [r.name, r.grey ? `${r.end}: ${r.hover.split('\n').find((line) => !line.startsWith('For ')) ?? ''}` : r.end]));
  {
    // ---- a chat elsewhere has those that are in beside the repo's own, in the repo's one folder. One that Claude has
    // to be asked about comes once it has said yes, and nobody waits for that
    repo('cur/tools', { skills: ['own'], cursor: ['draft'] });
    const triage = forCursor('cur/tools', 'triage', asking('triage')), it = windowOf(['cur']), [g, passed] = await took(it.begin()), WAS = ['draft', 'own'].map(skill), ALL = [...WAS, skill('triage')];
    assert.deepStrictEqual([passed, g.folders, copiesOf('cur/tools'), it.wanted, it.runs.length], [0, [folderOf('cur/tools')], WAS, [['triage']], 1]);
    assert.strictEqual(it.lines[0], `Repos in the chat at ${w('works')}: ${w('cur/tools')} (2 skills).`);
    assert(it.runs[0].prompt.includes('The words of triage. In Cursor.'));
    const lineOf = (name) => fs.readFileSync(path.join(folderOf('cur/tools'), '.claude', skill(name)), 'utf8').split('\n').find((line) => line.startsWith('This skill is'));
    assert(lineOf('draft').includes(`It is a copy of ${w('cur/tools/.cursor/skills/draft/SKILL.md')} that`) && lineOf('own').includes(`copy of ${w('cur/tools/.claude/skills/own/SKILL.md')} that`));
    assert.deepStrictEqual(rowsOf((await nodesOf(it, g)).tools), { draft: 'from Cursor', own: '', triage: 'being checked: ' });
    // the answer is told of once; the copy is there with the next message, and then nobody asks again
    const { changes } = it; await it.say('yes: Fine.');
    assert.deepStrictEqual([it.changes - changes, copiesOf('cur/tools'), rowsOf((await nodesOf(it, g)).tools).triage], [1, WAS, 'from Cursor']);
    const yes = await it.look(g);
    assert.deepStrictEqual([yes !== g.stamp, await it.look(g), copiesOf('cur/tools'), it.wanted.length], [true, yes, ALL, 1]);
    // with other words it has to be asked about anew: its copy is gone with the next message
    write(triage, asking('triage', ' More.')); const other = await it.look(g);
    assert.deepStrictEqual([other !== yes, copiesOf('cur/tools'), it.wanted], [true, WAS, [['triage'], ['triage']]]);
    await it.say('no: It draws on the canvas.');
    assert.deepStrictEqual([await it.look(g), copiesOf('cur/tools'), it.wanted.length, rowsOf((await nodesOf(it, g)).tools).triage], [other, WAS, 2, 'not for Claude: It draws on the canvas.']);
    // one whose author keeps it for Cursor from now on, one that can't be taken any more, and the repo switched off
    forCursor('cur/tools', 'draft', words('draft', 'cursor-only: true\n')); await it.look(g);
    assert.deepStrictEqual([copiesOf('cur/tools'), rowsOf((await nodesOf(it, g)).tools).draft], [[skill('own')], 'for Cursor only: Its author keeps it for Cursor.']);
    forCursor('cur/tools', 'draft', '---\nno end'); await it.look(g); assert.deepStrictEqual(copiesOf('cur/tools'), [skill('own')]);
    forCursor('cur/tools', 'draft', words('draft')); await it.look(g); assert.deepStrictEqual(copiesOf('cur/tools'), WAS);
    await it.host.choose(w('cur/tools'), false); await it.look(g); assert.deepStrictEqual(copiesOf('cur/tools'), []);
    await it.host.choose(w('cur/tools'), true); await it.look(g);
    // a check that failed says why; what another window has heard meanwhile counts from the next message, before that
    write(triage, asking('triage', ' Even more.')); await it.look(g); await it.say('');
    assert.strictEqual(rowsOf((await nodesOf(it, g)).tools).triage, 'not checked yet: no network');
    answersOf().put(it.last[0].sum, { fits: true, why: '', by: 'claude', name: 'triage' });
    const wanted = it.wanted.length; await it.look(g);
    assert.deepStrictEqual([copiesOf('cur/tools'), rowsOf((await nodesOf(it, g)).tools).triage, it.wanted.length], [ALL, 'from Cursor', wanted]);
  }
  {
    // ---- whose name one has: the first of these counts, by the folder's name or by the file's
    const at = ['a', 'b', 'c'].map((name) => repo(`nam/${name}`, { origin: `git@github.com:acme/${name}.git` })), named = (name) => `---\nname: ${name}\ndescription: For it.\n---\nWords.`;
    const has = (i, kind, name, text = words(name)) => write(path.join(at[i], '.claude', kind === 'commands' ? `commands/${name}.md` : skill(name)), text);
    has(0, 'skills', 'apple'); has(0, 'skills', 'acme-pear', named('pear')); has(0, 'commands', 'go'); has(0, 'commands', 'broken', '---\nno end'); has(0, 'skills', 'closed', '---\nno end');
    has(1, 'skills', 'banana'); has(1, 'skills', 'acme-plum', named('plum')); has(1, 'commands', 'sync'); has(1, 'skills', 'shut', '---\nno end');
    for (const name of ['apple', 'pear', 'go', 'broken', 'tidy', 'ship', 'init', 'compact', 'banana', 'plum', 'sync', 'shut', 'cherry']) forCursor('nam/a', name);
    for (const name of ['pear', 'tidy', 'closed']) forCursor('nam/a', `x-${name}`, named(name));
    for (const name of ['cherry', 'date']) forCursor('nam/b', name);
    forCursor('nam/c', 'fig', named('date')); forCursor('nam/c', 'date-2', named('fresh'));
    const it = windowOf(['nam']), g = await it.start(), cursors = async (name) => Object.fromEntries(Object.entries(rowsOf((await nodesOf(it, g))[name])).filter(([, end]) => end.startsWith('from Cursor')));
    const YOU = 'from Cursor: You have one of that name.', CLAUDE = 'from Cursor: Claude Code has its own of that name.', COMMAND = 'from Cursor: This repository has a command of that name.', of = (i) => `from Cursor: ${at[i]} has one of that name.`, IN = 'from Cursor';
    const A = { go: COMMAND, broken: IN, tidy: YOU, ship: YOU, init: CLAUDE, compact: CLAUDE, banana: of(1), plum: of(1), sync: of(1), shut: IN, cherry: IN };
    // two rows of one name are one here: `tidy` is a folder's and a file's, and yours either way. What the repo has for
    // Claude Code too, taken or not, has no second row
    assert.deepStrictEqual(await cursors('a'), A);
    assert.deepStrictEqual([await cursors('b'), await cursors('c')], [{ cherry: of(0), date: IN }, { date: of(1), fresh: IN }]);
    assert.deepStrictEqual(copiesOf('nam/a'), ['commands/go.md', ...['acme-pear', 'apple', 'broken', 'cherry', 'shut'].map(skill)]);
    assert.deepStrictEqual([copiesOf('nam/b'), copiesOf('nam/c')], [['commands/sync.md', ...['acme-plum', 'banana', 'date'].map(skill)], [skill('date-2')]]);
    // a repo that is off, or that Read is off for, gives no name; its own rows say who has theirs
    const looks = async () => { await it.look(g); return [await cursors('a'), await cursors('b'), await cursors('c')]; }, ALONE = { ...A, banana: IN, plum: IN, sync: IN };
    await it.host.choose(at[1], false); assert.deepStrictEqual(await looks(), [ALONE, { cherry: of(0), date: `${IN}: ` }, { date: IN, fresh: IN }]);
    await it.host.choose(at[1], true); assert.deepStrictEqual((await looks())[0], A);
    it.unread.add(at[1]); assert.deepStrictEqual((await looks())[0], ALONE); it.unread.clear(); await looks();
    await it.host.choose(at[0], false); assert.deepStrictEqual((await looks())[1], { cherry: IN, date: IN }); await it.host.choose(at[0], true); await looks();
    // your own names are read as a chat starts, and with a scan: never in a look
    const asked = it.yours.length; await looks(); assert.strictEqual(it.yours.length, asked);
  }
  {
    // ---- a second copy of a repo gives no name; and switched on by hand, it has none for Cursor that the first has
    const server = repo('dup/server', { cursor: ['a'] }), old = repo('dup/server-old', { origin: 'git@github.com:acme/server.git', cursor: ['a', 'b'] }); repo('dup/tools', { cursor: ['b'] });
    const it = windowOf(['dup']), g = await it.start(), all = () => ['server', 'server-old', 'tools'].map((name) => copiesOf(`dup/${name}`));
    assert.deepStrictEqual(all(), [[skill('a')], [], [skill('b')]]);
    await it.host.choose(old, true); await it.look(g);
    assert.deepStrictEqual(all(), [[skill('a')], [skill('b')], []]);
    assert.strictEqual(rowsOf((await nodesOf(it, g))['server-old']).a, `from Cursor: ${server} has one of that name.`);
  }
  {
    // ---- what a repo's folder has is the same for each chat, whatever repo it works in: two that look in turn don't
    // undo each other's copies. Here that of widgets is no namesake in the chat that works there, but in all others
    repo('turn/tools', { cursor: ['x', 'y'] }); const at = repo('turn/widgets', { origin: '', skills: ['x'], cursor: ['q', 'z'] }); repo('turn/other', { origin: '', skills: ['q'] });
    const it = windowOf(['turn']), g = await it.start(), h = await it.start('turn/widgets'), has = () => [copiesOf('turn/tools'), copiesOf('turn/widgets'), ofCursor('turn/widgets')], WAS = [[skill('y')], ['x', 'z'].map(skill), [skill('z')]];
    assert.deepStrictEqual(has(), WAS);
    for (let i = 0; i < 2; i++) assert.deepStrictEqual([await it.look(g), await it.look(h), has()], [g.stamp, h.stamp, WAS]);
    // a repo that Repos has no more, but this chat has, as Read is on for it alone, gives no name either: a chat that
    // starts now doesn't know of it
    repo('gone/first', { skills: ['y'] }); it.list = [w('gone'), w('turn')]; const k = await it.start(); assert.deepStrictEqual(copiesOf('turn/tools'), []);
    it.read.add(w('gone/first')); it.list = [w('turn')]; await run(it.host.scan());
    const l = await it.start(), stamps = async () => [await it.look(k), await it.look(l)], first = await stamps();
    assert.deepStrictEqual([await stamps(), copiesOf('turn/tools'), copiesOf('gone/first')], [first, [skill('y')], [skill('y')]]);
    assert.strictEqual(at, w('turn/widgets'));
  }
  {
    // ---- a chat that works in the repo has these alone, in a folder apart: the rest Claude Code takes there by
    // itself. They have a switch of their own, and the repo's words elsewhere another
    const at = repo('in/widgets', { skills: ['own'], commands: ['go'], cursor: ['draft', 'go', 'other', 'own'] }); repo('in/server', { skills: ['other'] });
    const it = windowOf(['in']), h = await it.start(), g = await it.start('in/widgets'), OWN_LINE = (what) => `Repos in the chat at ${at}: ${w('in/server')} (1 skill); this folder: ${what}. Left out: ${at} (the chat works in it).`;
    assert.deepStrictEqual([g.folders, g.reals], [[folderOf('in/server'), folderOf('in/widgets', CURSOR)], [w('in/server')]]);
    const BOTH = [['commands/go.md', ...['draft', 'own'].map(skill)], [skill('draft')]], both = () => [copiesOf('in/widgets'), ofCursor('in/widgets')];
    assert.deepStrictEqual([both(), it.lines.at(-1)], [BOTH, OWN_LINE('1 skill for Cursor')]);
    if (process.platform !== 'win32') assert.strictEqual(fs.statSync(g.folders[1]).mode & 0o777, 0o700);
    const node = async (given = g) => (await nodesOf(it, given, 'in/widgets'))['this folder'], ROWS = { draft: 'from Cursor', go: 'from Cursor: This repository has a command of that name.', other: `from Cursor: ${w('in/server')} has one of that name.` };
    const { real, what, on, hover } = await node();
    assert.deepStrictEqual([real, what, on, hover.split('\n').at(-1), rowsOf(await node())], [at, 'cursor', true, 'Off leaves out 1 skill for Cursor.', ROWS]);
    // each switch with the next message, and the other's folder as it was; Read in Permissions says nothing here
    const look = async () => { await it.look(h); const stamp = await it.look(g); return [stamp, ...both()]; }, was = await look();
    assert.deepStrictEqual(was, [g.stamp, ...BOTH]);
    await it.host.choose(at, false, 'cursor');
    const off = await look(); assert.deepStrictEqual([off[0] !== g.stamp, ...off.slice(1)], [true, BOTH[0], []]);
    assert.deepStrictEqual([(await node()).on, (await node()).hover.split('\n').at(-1)], [false, 'On brings in 1 skill for Cursor.']);
    const start = async () => { const its = await it.start('in/widgets'); return [its.folders, its.settings !== null, it.lines.at(-1)]; };
    assert.deepStrictEqual(await start(), [g.folders, true, OWN_LINE('skills for Cursor (switched off)')], 'given all the same, for when it is on again');
    await it.host.choose(at, true, 'cursor'); assert.deepStrictEqual((await look()).slice(1), BOTH);
    await it.host.choose(at, false); assert.deepStrictEqual((await look()).slice(1), [[], BOTH[1]]); await it.host.choose(at, true);
    it.unread.add(at); assert.deepStrictEqual((await look()).slice(1), [[], BOTH[1]]); it.unread.clear(); await look();
    // what changes there comes with the next message, as in any repo; also its own names, and those of the others
    forCursor('in/widgets', 'fresh'); const fresh = await look(); assert.deepStrictEqual(fresh.slice(1), [[BOTH[0][0], ...['draft', 'fresh', 'own'].map(skill)], ['draft', 'fresh'].map(skill)]);
    assert.notStrictEqual(fresh[0], g.stamp);
    write(w('in/widgets/.claude/commands/fresh.md'), words('fresh')); assert.deepStrictEqual((await look())[2], [skill('draft')]);
    await it.host.choose(w('in/server'), false); assert.deepStrictEqual((await look())[2], ['draft', 'other'].map(skill));
    // another copy of the same repo, switched on by hand, takes no name from it here, though elsewhere it does
    const old = repo('in/widgets-old', { origin: 'git@github.com:acme/widgets.git', skills: ['draft'] }); await run(it.host.scan()); await it.host.choose(old, true);
    assert.deepStrictEqual((await look()).slice(1).map((all) => all.includes(skill('draft'))), [false, true]);
    await it.host.choose(old, false); await look();
    // a chat that hasn't started, or runs in another window, is shown what is known, and nothing is read for it
    const seen = watched([w('in')], time.io), last = windowOf(['in'], { io: seen.io }); await run(last.host.scan()); seen.calls.length = 0;
    const shown = (await nodesOf(last, null, 'in/widgets'))['this folder'];
    assert.deepStrictEqual([shown.real, shown.what, Object.keys(rowsOf(shown)), seen.calls.some(([, p]) => p.includes('.cursor'))], [at, 'cursor', ['draft', 'fresh', 'go', 'other'], false]);
    assert.strictEqual((await nodesOf(last, null, 'in/server'))['this folder'], undefined);
  }
  {
    // ---- also in a repo that Repos doesn't list, with nothing else to give; and its switch is there as well. One that
    // is in a folder of Repos' further down is read in that one's turn
    const at = repo('out/widgets', { cursor: ['draft'] }), it = windowOf([]), g = await it.start('out/widgets');
    assert.deepStrictEqual({ ...g, stamp: '' }, { ...EMPTY, folders: [folderOf('out/widgets', CURSOR)], settings: { permissions: { deny: DENY }, skillListingBudgetFraction: 0.05 } });
    assert.deepStrictEqual([ofCursor('out/widgets'), it.lines], [[skill('draft')], [`Repos in the chat at ${at}: none; this folder: 1 skill for Cursor.`]]);
    assert.deepStrictEqual(Object.keys(rowsOf((await nodesOf(it, null, 'out/widgets'))['this folder'])), ['draft'], 'as another chat there has it');
    await it.host.choose(at, false); assert.strictEqual(it.kept.size, 0);
    const { changes } = it; await it.host.choose(at, false, 'cursor');
    assert.deepStrictEqual([it.kept.get(KEY), it.changes - changes, await it.look(g) !== g.stamp, ofCursor('out/widgets')], [{ [at]: { cursor: false } }, 1, true, []]);
    // nothing for Cursor there: nothing is given, also where it comes later, but as a chat starts
    const none = repo('out/none', { skills: ['a'] }), n = await it.start('out/none');
    assert.deepStrictEqual([n, it.lines.at(-1)], [EMPTY, `Repos in the chat at ${none}: none.`]);
    forCursor('out/none', 'late'); assert.strictEqual(await it.look(n), ''); assert.strictEqual(ofCursor('out/none'), null);
    assert.deepStrictEqual([(await it.start('out/none')).folders, ofCursor('out/none')], [[folderOf('out/none', CURSOR)], [skill('late')]]);
    // gone by the next start: it has no node any more
    fs.rmSync(w('out/none/.cursor'), { recursive: true }); assert.deepStrictEqual(await it.start('out/none'), EMPTY);
    assert.deepStrictEqual(await nodesOf(it, null, 'out/none'), {});
    // neither a folder in no repo has any, nor your home folder, whose `.cursor` is your own, whatever is in it
    forCursor('plain', 'x'); forCursor('users/kim', 'x'); repo('users/kim', { origin: '' });
    fs.mkdirSync(w('users/kim/sub'));
    assert.deepStrictEqual([await it.start('plain'), await it.start('users/kim'), await it.start('users/kim/sub')], [EMPTY, EMPTY, EMPTY]);
    fs.rmSync(w('users/kim/.git'), { recursive: true }); fs.rmSync(w('users/kim/.cursor'), { recursive: true });
  }
  {
    // ---- in a worktree: its own, or the main checkout's where it has none. Of its own names Claude Code takes those
    // of a kind there where it has any of that kind, else the main checkout's
    const at = repo('wt/widgets', { origin: '', skills: ['a'], commands: ['c'], cursor: ['c', 'm', 'n'] }), tree = w('wt/widgets/.worktrees/x');
    write(path.join(at, '.git/worktrees/x/commondir'), '../..\n'); write(path.join(tree, '.git'), `gitdir: ${path.join(at, '.git/worktrees/x')}\n`);
    write(path.join(tree, '.claude', skill('n')), words('n'));
    const it = windowOf(['wt']), start = async () => { const { folders, reals } = await it.start('wt/widgets/.worktrees/x'); return [folders, reals]; }, [own, main] = [CURSOR, MAIN].map((root) => folderFor(root, tree)), has = () => [ofCursor, ofMain].map((of) => of('wt/widgets/.worktrees/x'));
    assert.deepStrictEqual([await start(), has(), ofCursor('wt/widgets')], [[[main], []], [null, [skill('m')]], null]);
    write(path.join(tree, '.claude/commands/m.md'), words('m')); await start(); assert.deepStrictEqual(has(), [null, [skill('c')]]);
    for (const name of ['a', 'n', 'own']) write(path.join(tree, '.cursor', skill(name)), words(name));
    assert.deepStrictEqual([await start(), has()], [[[own], []], [['a', 'own'].map(skill), [skill('c')]]]);
    // no worktree of the list is shown its main checkout's: which of the two it would be nobody knows yet
    const last = windowOf(['wt']); await run(last.host.scan());
    assert.deepStrictEqual([Object.keys(await nodesOf(last, null, 'wt/widgets/.worktrees/x')), Object.keys(await nodesOf(last, null, 'wt/widgets'))], [[], ['this folder']]);
  }
  {
    // ---- who asks: each repo that chats have, and the one that a chat works in. None that is off, that Read is off
    // for or not known, or that is a second copy; and none that is switched off while its skill waits in the queue
    const at = repo('ask/tools', { origin: '' }), off = repo('ask/widgets'); repo('ask/widgets-old', { origin: 'git@github.com:acme/widgets.git' }); repo('ask/own', { origin: '' });
    for (const name of ['p', 'q']) forCursor('ask/tools', name, asking(name));
    for (const name of ['widgets', 'widgets-old', 'own']) forCursor(`ask/${name}`, `of-${name}`, asking(`of-${name}`));
    const it = windowOf(['ask']); it.kept.set(KEY, { [off]: { words: false }, [w('ask/own')]: { words: false } });
    const g = await it.start(); assert.deepStrictEqual(it.wanted, [['p', 'q']]);
    await it.host.choose(at, false); await it.say('yes');
    assert.deepStrictEqual([it.runs.length, rowsOf((await nodesOf(it, g)).tools)], [1, { p: 'from Cursor: ', q: 'not checked yet: It is checked once the repository is on.' }]);
    await it.look(g); assert.strictEqual(it.wanted.length, 1, 'nothing to ask');
    // a chat in one that is off elsewhere has it asked all the same, while its own switch is on
    const h = await it.start('ask/own'); assert.deepStrictEqual([it.wanted.slice(1), it.runs.length], [[['of-own']], 2]);
    assert.deepStrictEqual(rowsOf((await nodesOf(it, h, 'ask/own'))['this folder']), { 'of-own': 'being checked: ' });
    await it.host.choose(w('ask/own'), false, 'cursor'); await it.look(h); await it.say('');
    assert.deepStrictEqual([it.wanted.length, rowsOf((await nodesOf(it, h, 'ask/own'))['this folder'])], [2, { 'of-own': 'not checked yet: It is checked once the repository is on.' }]);
    // on again it goes on, and a scan asks as well; a view never does
    await it.host.choose(at, true); await nodesOf(it, g); assert.strictEqual(it.wanted.length, 2);
    await run(it.host.scan()); assert.deepStrictEqual([it.wanted.at(-1), it.runs.length], [['q'], 3]);
    for (const change of [(two) => two.unread.add(at), (two) => { two.permissions.copyView = () => { throw new Error('no switches'); }; }]) {
      const two = windowOf(['ask']); two.kept.set(KEY, { [off]: { words: false }, [w('ask/own')]: { words: false } }); change(two);
      await two.start(); assert.deepStrictEqual(two.wanted, []);
    }
    // two windows: one asks, and what it hears the other has with its next message
    const [one, two] = [windowOf(['ask']), windowOf(['ask'])]; for (const x of [one, two]) x.kept.set(KEY, it.kept.get(KEY));
    await it.say('yes'); const k = await one.start(), l = await two.start();
    assert.deepStrictEqual([copiesOf('ask/tools'), one.runs.length, two.runs.length], [['p', 'q'].map(skill), 0, 0]);
    forCursor('ask/tools', 'q', asking('q', ' More.')); await one.look(k); await two.look(l); assert.deepStrictEqual([one.runs.length, two.runs.length, copiesOf('ask/tools')], [1, 0, [skill('p')]]);
    await one.say('yes'); const before = await two.look(l); assert.deepStrictEqual([before !== l.stamp, copiesOf('ask/tools'), two.runs.length], [true, ['p', 'q'].map(skill), 0]);
  }
  {
    // ---- a repo that has many, each also for Claude Code: a look doesn't open the folder of any of these
    const MANY = [...Array(90).keys()].map((i) => `s${i}`); repo('many/tools', { skills: MANY, cursor: MANY });
    const seen = watched([w('many')], time.io), it = windowOf(['many'], { io: seen.io }), g = await it.start(), there = w('many/tools/.cursor/skills');
    seen.calls.length = 0; assert.strictEqual(await it.look(g), g.stamp);
    assert.deepStrictEqual([seen.calls.filter(([, p]) => p.startsWith(there)), copiesOf('many/tools').length, seen.most], [[['readdir', there]], 90, 1]);
  }
  {
    // ---- a drive that hangs there holds a message up once, in a chat elsewhere and in one that works in the repo,
    // also where Repos doesn't list it
    repo('hung/widgets', { skills: ['a'], cursor: ['b'] }); repo('hung-too/own', { cursor: ['c'] });
    for (const [tops, from] of [[['hung'], 'works'], [['hung'], 'hung/widgets'], [[], 'hung-too/own']]) {
      const gate = gated((name, p) => p.includes(path.join('.cursor', 'skills')) && !p.startsWith(CACHE)), it = windowOf(tops, { io: gate.io, ms: MS }), g = await it.start(from); gate.close();
      const looks = []; for (let i = 0; i < 3; i++) { const [its, ms] = await took(it.host.look(g)); looks.push([its.stamp === g.stamp, ms]); }
      assert.deepStrictEqual(looks, [[true, 60], [true, 0], [true, 0]], from);
      gate.letGo(); await time.still(); assert.strictEqual(await it.look(g), g.stamp, from);
      // and where such a chat starts then it isn't given them, nor later: its place stays the same
      if (from !== 'works') {
        gate.close(); const [late, ms] = await took(it.begin(from)); gate.letGo(); await time.still(); await time.pass(1000);
        assert.deepStrictEqual([late.folders.length, ms <= 200, await it.look(late) === late.stamp, late.folders.length], [0, true, true, 0], from);
      }
    }
  }
  {
    // ---- a repo's first may come while a chat is open, before any scan has seen it. What can't be read just now stays
    // as it was known, each of the two for itself
    const at = repo('apart/tools', { skills: ['a'] }), open = windowOf(['apart']), o = await open.start();
    forCursor('apart/tools', 'b'); assert.deepStrictEqual([await open.look(o) !== o.stamp, copiesOf('apart/tools')], [true, ['a', 'b'].map(skill)]);
    let fails = null;
    const sickOf = () => windowOf(['apart'], { io: broken('EMFILE', (name, p) => name === 'readdir' && fails && p.startsWith(path.join(at, fails))) }), it = sickOf(), g = await it.start(), has = async () => { await it.look(g); return copiesOf('apart/tools'); };
    fails = '.cursor'; write(path.join(at, '.claude', skill('a2')), words('a2')); assert.deepStrictEqual(await has(), ['a', 'a2', 'b'].map(skill));
    fails = '.claude'; forCursor('apart/tools', 'b2'); assert.deepStrictEqual(await has(), ['a', 'a2', 'b', 'b2'].map(skill));
    fails = null; const { stamp } = await run(it.host.look(g)); assert.strictEqual(await it.look(g), stamp);
    // one of them never read yet: without its `.claude` the older copies stay until that is. A `.cursor/skills` that
    // can't be listed, which may be so for good, counts as an empty one until it can
    for (const [part, then] of [['.claude', ['a', 'a2', 'b', 'b2']], ['.cursor', ['a', 'a2']]]) {
      fails = part; const first = sickOf(), f = await first.start(); for (let i = 0; i < 2; i++) await first.look(f);
      assert.deepStrictEqual(copiesOf('apart/tools'), then.map(skill), part);
      const said = () => first.lines.filter((line) => line.includes('EMFILE')).length; assert.strictEqual(said(), 1, 'an error that stays is said once');
      fs.rmSync(path.join(at, '.cursor/skills/b2'), { recursive: true }); fails = null; await first.look(f); assert.deepStrictEqual(copiesOf('apart/tools'), ['a', 'a2', 'b'].map(skill), part);
      fails = part; await first.look(f); assert.deepStrictEqual([said(), copiesOf('apart/tools')], [2, ['a', 'a2', 'b'].map(skill)], 'and again when it is back'); fails = null;
      forCursor('apart/tools', 'b2'); await first.look(f);
    }
  }
  {
    // ---- your own names are read as a chat starts, and anew after a scan: a look goes by what they were. Names that
    // can't be read cost nothing else
    repo('your/tools', { cursor: ['a', 'b'] }); let names = ['b'], fails = false;
    const it = windowOf(['your'], { yours: (p) => { it.yours.push(placeOf(p)); if (fails) throw new Error('no names'); return { skills: new Set(names), commands: new Set(), agents: new Set() }; } }), g = await it.start(), has = async () => { await it.look(g); return copiesOf('your/tools'); };
    assert.deepStrictEqual([copiesOf('your/tools'), new Set(it.yours)], [[skill('a')], new Set(['works'])]);
    names = ['a']; const { length } = it.yours; assert.deepStrictEqual([await has(), it.yours.length], [[skill('a')], length]);
    await run(it.host.scan()); assert.deepStrictEqual([await has(), it.yours.length], [[skill('b')], length + 1]);
    names = ['b']; await it.start(); assert.deepStrictEqual(await has(), [skill('a')]);
    fails = true; await run(it.host.scan()); assert.deepStrictEqual([await has(), it.lines.some((line) => line.includes('no names'))], [[skill('a')], true], 'the last ones count');
  }
  {
    // ---- the answers that are in use are kept, with the date, after a scan: of the repos that chats have, and of the
    // one that a chat works in. Without any skill for Cursor there is nothing to keep: no file, and nobody asks your
    // names
    fs.rmSync(ANSWERS); repo('plainly/tools', { skills: ['a'] });
    const kept = [], it = windowOf(['plainly'], { answers: { ...answersOf(), keep: (there) => { kept.push(there); } } }), g = await it.start(); await it.look(g); await run(it.host.scan());
    assert.deepStrictEqual([kept, fs.existsSync(ANSWERS), it.yours, it.wanted], [[], false, [w('works')], []]);
    const at = repo('keep/tools', { origin: '', cursor: ['a'] }), off = repo('keep/off', { origin: '', cursor: ['b'] }); repo('keep/here', { origin: '', cursor: ['c'] });
    const two = windowOf(['keep']); two.kept.set(KEY, { [off]: { words: false }, [w('keep/here')]: { words: false } });
    await two.start('keep/here'); assert.strictEqual(fs.existsSync(ANSWERS), false, 'a start keeps none');
    await run(two.host.scan());
    assert.deepStrictEqual([Object.values(JSON.parse(fs.readFileSync(ANSWERS, 'utf8')).skills).map(({ name, by }) => [name, by]), at], [[['a', 'words'], ['c', 'words']], w('keep/tools')]);
    // what another window has heard meanwhile counts then too
    forCursor('keep/tools', 'triage', asking('triage')); await run(two.host.scan()); answersOf().put(two.last[0].sum, { fits: true, why: '', by: 'claude', name: 'triage' }); await run(two.host.scan());
    assert.deepStrictEqual([two.wanted, rowsOf((await nodesOf(two)).tools).triage], [[['triage']], 'from Cursor']);
  }

  {
    // ---- one that can't be read whole, as a file beside its SKILL.md is closed to us, was judged by nobody: no copy
    // is made of it. One that has a copy keeps that as it was judged, also where the SKILL.md has other words by now
    const at = repo('whole/tools', { skills: ['own'] }), file = (name) => path.join(at, '.cursor', skill(name)), SHUT = [skill('own')], OPEN = ['own', 'plain'].map(skill);
    for (const [name, text] of [['kept', words('kept', 'cursor-only: true\n')], ['plain', words('plain')], ['triage', asking('triage')]]) { forCursor('whole/tools', name, text); write(path.join(path.dirname(file(name)), 'more.md'), 'More.'); }
    let isShut = true; const io = broken('EACCES', (name, p) => name === 'readFile' && isShut && p.endsWith('more.md')), it = windowOf(['whole'], { io }), g = await it.start();
    const looks = async (its = it, given = g) => { await its.look(given); return copiesOf('whole/tools'); }, told = () => fs.readFileSync(path.join(folderOf('whole/tools'), '.claude', skill('plain')), 'utf8');
    assert.deepStrictEqual([copiesOf('whole/tools'), await looks(), it.wanted], [SHUT, SHUT, []]);
    assert.deepStrictEqual(it.lines.filter((line) => line.startsWith(file('plain'))), [`${file('plain')}: it can't be read`], 'said once');
    isShut = false; assert.deepStrictEqual([await looks(), it.wanted], [OPEN, [['triage']]]);
    isShut = true; const was = told(); write(file('plain'), `${words('plain', 'cursor-only: true\n')} Other.`, LATER);
    assert.deepStrictEqual([await looks(), told()], [OPEN, was]);
    const next = windowOf(['whole'], { io }), h = await next.start(); assert.deepStrictEqual([await looks(next, h), told()], [OPEN, was], 'also in a window that opens then');
    isShut = false; assert.deepStrictEqual([await looks(next, h), await looks()], [SHUT, SHUT]);
  }
  {
    // ---- a worktree that has the main checkout's: a copy says where that chat works, as with a skill that Claude Code
    // takes there by itself, and only the file is the main checkout's. Each checkout has a folder of ours, also a
    // worktree where Claude Code makes its own, so that chats in turn leave each other's copies alone
    const at = repo('by-tree/widgets', { origin: '', skills: ['a'], cursor: ['n'] }), PLACES = ['', '.worktrees/x', '.claude/worktrees/y'], tops = PLACES.map((place) => path.join(at, place));
    for (const top of tops.slice(1)) { const git = path.join(at, '.git/worktrees', path.basename(top)); write(path.join(git, 'commondir'), '../..\n'); write(path.join(top, '.git'), `gitdir: ${git}\n`); write(path.join(top, '.claude', skill('n')), words('n')); }
    const file = forCursor('by-tree/widgets', 'm', `${words('m')} See $CLAUDE_PROJECT_DIR/docs.`); write(path.join(at, 'docs/linked.md'), words('linked')); link(path.join(at, 'docs/linked.md'), path.join(at, '.cursor', skill('linked')));
    const it = windowOf(['by-tree']), given = []; for (const place of PLACES) given.push(await it.start(path.join('by-tree/widgets', place)));
    const roots = [CURSOR, MAIN, MAIN], all = () => PLACES.map((place, i) => copiesOf(path.join('by-tree/widgets', place), roots[i])), WAS = [['linked', 'm', 'n'], ['linked', 'm'], ['linked', 'm']].map((names) => names.map(skill));
    const looks = async () => { const same = []; for (const g of given) same.push(await it.look(g) === g.stamp); return [same, all()]; };
    assert.deepStrictEqual([new Set(given.flatMap((g) => g.folders)).size, all()], [3, WAS]);
    for (let i = 0; i < 2; i++) assert.deepStrictEqual(await looks(), [[true, true, true], WAS]);
    const told = (i, name = 'm') => fs.readFileSync(path.join(given[i].folders[0], '.claude', skill(name)), 'utf8');
    for (const i of tops.keys()) for (const part of [`the repository at ${tops[i]}. It is a copy of ${file} that`, `run its commands in ${tops[i]}. `, `See ${tops[i]}/docs.`]) assert(told(i).includes(part), `${tops[i]}: ${part}`);
    // one switch for all of them, which is of the checkout that has the skills
    assert.deepStrictEqual((await nodesOf(it, given[1], 'by-tree/widgets/.worktrees/x'))['this folder'].real, at);
    await it.host.choose(at, false, 'cursor'); assert.deepStrictEqual((await looks())[1], [[], [], []]); await it.host.choose(at, true, 'cursor'); assert.deepStrictEqual((await looks())[1], WAS);
    // the same files put into the worktree, with their times: from its next start they are its own
    fs.cpSync(path.join(at, '.cursor/skills/m'), path.join(tops[1], '.cursor/skills/m'), { recursive: true, preserveTimestamps: true });
    given[1] = await it.start('by-tree/widgets/.worktrees/x'); roots[1] = CURSOR; assert.deepStrictEqual(all()[1], [skill('m')]);
    assert(told(1).includes(`It is a copy of ${path.join(tops[1], '.cursor', skill('m'))} that`));
    fs.rmSync(path.join(tops[1], '.cursor'), { recursive: true }); given[1] = await it.start('by-tree/widgets/.worktrees/x'); roots[1] = MAIN;
    assert.deepStrictEqual([all(), told(1).includes(`It is a copy of ${file} that`)], [WAS, true]);
  }
  {
    // ---- a worktree's own come, or go, between the starts of two chats in it: each keeps the place that it started
    // with, and has its copies apart. So neither undoes the other's with its messages, in one window or in two, also
    // where the files are the same ones
    for (const isSame of [false, true]) {
      const top = isSame ? 'same' : 'apart-too', from = `${top}/widgets/.worktrees/x`, at = repo(`${top}/widgets`, { origin: '', cursor: ['m'] }), tree = w(from), git = path.join(at, '.git/worktrees/x');
      write(path.join(git, 'commondir'), '../..\n'); write(path.join(tree, '.git'), `gitdir: ${git}\n`);
      const one = windowOf([top]), two = windowOf([top]), open = []; two.kept = one.kept;
      const start = async (it) => { open.push([it, await it.start(from)]); }, looks = async () => { const all = []; for (const [it, g] of open) all.push(await it.look(g)); return all; };
      const has = () => [ofMain(from), ofCursor(from)], OWN = [skill(isSame ? 'm' : 'own')], stays = async (now) => { const was = await looks(); for (let i = 0; i < 2; i++) assert.deepStrictEqual([await looks(), has()], [was, now], top); };
      await start(one); await start(two);
      if (isSame) fs.cpSync(path.join(at, '.cursor'), path.join(tree, '.cursor'), { recursive: true, preserveTimestamps: true }); else forCursor(from, 'own');
      await start(one); await start(two);
      const given = open.map(([, g]) => g.stamp);
      assert.deepStrictEqual([new Set(open.flatMap(([, g]) => g.folders)).size, await looks()], [2, given], top); await stays([[skill('m')], OWN]);
      // the switch is that of the checkout that has the skills, for a chat of either window
      await one.host.choose(at, false, 'cursor'); await stays([[], OWN]); await two.host.choose(at, true, 'cursor'); await stays([[skill('m')], OWN]);
      fs.rmSync(path.join(tree, '.cursor'), { recursive: true }); await start(one); await start(two); await stays([[skill('m')], []]);
      // a worktree that is gone: both of its folders go
      fs.rmSync(tree, { recursive: true }); await run(one.host.sweep()); assert.deepStrictEqual(has(), [null, null], top);
    }
  }
  {
    // ---- Claude is asked about a chat's own ones only after that chat's own start or look, as it may be closed by now
    repo('left/own', { origin: '' }); repo('left/tools', { origin: '' }); forCursor('left/own', 'mine', asking('mine'));
    const it = windowOf(['left']); it.kept.set(KEY, { [w('left/own')]: { words: false } });
    const g = await it.start(), h = await it.start('left/own'); assert.deepStrictEqual(it.wanted, [['mine']]); await it.say('yes');
    forCursor('left/own', 'mine', asking('mine', ' More.')); forCursor('left/tools', 'theirs', asking('theirs'));
    await run(it.host.scan()); await it.look(g); await it.start(); assert.deepStrictEqual(it.wanted.slice(1), [['theirs'], ['theirs'], ['theirs']]);
    await it.look(h); assert.deepStrictEqual(it.wanted.slice(4), [['theirs', 'mine']]);
    // one that waits in the queue goes out as long as the chat's switch is on
    await it.say('yes'); assert.strictEqual(it.runs.length, 3);
    // also about those in a repo that Repos doesn't list, for which Permissions is never asked
    repo('left-out/own'); forCursor('left-out/own', 'apart', asking('apart')); const { length } = it.wanted; await it.start('left-out/own'); assert.deepStrictEqual(it.wanted.slice(length), [['apart']]);
  }
  {
    // ---- each checkout is read in its own workspace's turn: a chat in a worktree elsewhere doesn't wait for the drive
    // of its main checkout, where another chat has waited in vain
    const at = repo('main-far/widgets', { skills: ['a'] }), tree = w('aside/x'), git = path.join(at, '.git/worktrees/x'); write(path.join(git, 'commondir'), '../..\n'); write(path.join(tree, '.git'), `gitdir: ${git}\n`); forCursor('aside/x', 'draft');
    const gate = gated((name, p) => isIn('main-far')(p)), it = windowOf(['main-far'], { io: gate.io, ms: MS }), h = await it.start(), g = await it.start('aside/x');
    assert.deepStrictEqual(ofCursor('aside/x'), [skill('draft')]);
    gate.close(); assert.strictEqual((await took(it.host.look(h)))[1], 60);
    forCursor('aside/x', 'fresh'); const [{ stamp }, ms] = await took(it.host.look(g));
    assert.deepStrictEqual([ms, stamp !== g.stamp, ofCursor('aside/x')], [0, true, ['draft', 'fresh'].map(skill)]);
    gate.letGo(); await time.still(); await run(it.host.look(h));
  }
  {
    // ---- a repo below one of its workspace's folders is no clone of the list, but it is read in that workspace's
    // turn: where a chat has waited there in vain, one that works in it doesn't, and nothing more is asked there
    repo('deep/tools', { skills: ['a'] }); repo('deep/group/widgets', { cursor: ['draft'] });
    const gate = gated((name, p) => isIn('deep')(p)), seen = watched([w('deep')], gate.io), it = windowOf(['deep'], { io: seen.io, ms: MS }), h = await it.start(), g = await it.start('deep/group/widgets');
    assert.deepStrictEqual(ofCursor('deep/group/widgets'), [skill('draft')]);
    gate.close(); assert.strictEqual((await took(it.host.look(h)))[1], 60); seen.calls.length = 0;
    const [{ stamp }, ms] = await took(it.host.look(g)); assert.deepStrictEqual([ms, stamp === g.stamp, seen.calls.filter(([, p]) => isIn('deep')(p))], [0, true, []]);
    gate.letGo(); await time.still();
    // so is one in a workspace that is a link, where the chat goes by the real path
    repo('deep-real/tools', { cursor: ['draft'] }); link(w('deep-real'), w('deep-link'));
    const drive = gated((name, p) => isIn('deep-real')(p) || isIn('deep-link')(p)), two = windowOf(['deep-link'], { io: drive.io, ms: MS }), k = await two.start(), l = await two.start('deep-real/tools'); assert.deepStrictEqual(ofCursor('deep-real/tools'), [skill('draft')]);
    drive.close(); assert.deepStrictEqual([(await took(two.host.look(k)))[1], (await took(two.host.look(l)))[1]], [60, 0]); drive.letGo(); await time.still();
    // and one that is a clone of the list is read once as a chat starts in it, not once for each of the two
    repo('read-once/widgets', { cursor: ['draft'] }); const each = watched([w('read-once')], time.io), one = windowOf(['read-once'], { io: each.io }); await one.start('read-once/widgets');
    assert.strictEqual(each.calls.filter(([name, p]) => name === 'readdir' && p === w('read-once/widgets/.cursor/skills')).length, 1);
  }
  {
    // ---- in one repo names are compared in small letters, as two copies would be one file on some disks; those of
    // others, yours and Claude Code's as they are written
    const at = repo('case/tools', { origin: '', skills: ['review', 'Plan'], commands: ['Go', 'sync'], cursor: ['Review', 'go', 'Sync', 'Tidy', 'Init'] }); repo('case/widgets', { origin: '', cursor: ['REVIEW'] });
    for (const name of ['ReView', 'plan']) forCursor('case/tools', `by-file-${name}`, `---\nname: ${name}\ndescription: For it.\n---\nWords.`);
    const seen = watched([w('case')], time.io), it = windowOf(['case'], { io: seen.io }), g = await it.start();
    assert.deepStrictEqual([copiesOf('case/tools'), copiesOf('case/widgets')], [['commands/Go.md', 'commands/sync.md', ...['Init', 'Plan', 'Tidy', 'review'].map(skill)], [skill('REVIEW')]]);
    assert.deepStrictEqual(rowsOf((await nodesOf(it, g)).tools), { review: '', Plan: '', Init: 'from Cursor', Tidy: 'from Cursor', ...Object.fromEntries(['go', 'Sync'].map((name) => [name, 'from Cursor: This repository has a command of that name.'])) });
    assert.deepStrictEqual(seen.calls.filter(([, p]) => p.startsWith(path.join(at, '.cursor/skills/Review'))), []);
  }
  {
    // ---- Read switched off while the workspace gives no answer: nothing more goes out until it is known to be on
    const at = repo('read-off/tools'), gate = gated((name, p) => isIn('read-off')(p)), it = windowOf(['read-off'], { io: gate.io, ms: MS });
    for (const name of ['p', 'q']) forCursor('read-off/tools', name, asking(name));
    const g = await it.start(); assert.deepStrictEqual([it.wanted, it.runs.length], [[['p', 'q']], 1]);
    gate.close(); await took(it.host.look(g)); const wanted = it.wanted.length; it.unread.add(at); await it.say('yes');
    assert.strictEqual(it.runs.length, 1); await took(it.host.look(g)); assert.deepStrictEqual([it.runs.length, it.wanted.length], [1, wanted]);
    gate.letGo(); await time.still(); await run(it.host.look(g)); assert.deepStrictEqual([it.runs.length, it.wanted.length], [1, wanted]);
    it.unread.clear(); await run(it.host.look(g)); assert.deepStrictEqual([it.runs.length, it.wanted.at(-1)], [2, ['q']]);
    // one that has left the queue so is being checked from the next scan on, and that is told
    forCursor('read-off/tools', 'r', asking('r')); await run(it.host.look(g)); fs.mkdirSync(w('read-on')); it.list.push(w('read-on')); await it.say('yes');
    const endOf = async () => rowsOf((await nodesOf(it, g)).tools).r, told = async () => { const { changes } = it; await run(it.host.scan()); return it.changes - changes; };
    assert.deepStrictEqual([it.runs.length, await endOf(), await told(), await endOf(), await told(), it.runs.length], [2, 'not checked yet: ', 1, 'being checked: ', 0, 3]);
  }
  {
    // ---- a scan tells where a skill is judged otherwise by now, as its row is another one: with a new skill of yours,
    // or an answer that another window has heard; also of the repo that a chat works in
    repo('told/tools', { origin: '', cursor: ['a', 'init'] }); forCursor('told/tools', 'triage', asking('triage', ' Told.')); repo('told-too/own', { origin: '', cursor: ['b'] });
    let names = []; const gate = gated((name, p) => name === 'readdir' && isIn('told/tools/.cursor')(p)), it = windowOf(['told'], { io: gate.io, ms: MS, yours: () => ({ skills: new Set(names), commands: new Set(), agents: new Set() }) }), told = async () => { const { changes } = it; await run(it.host.scan()); return it.changes - changes; };
    await it.start(); await it.start('told-too/own'); assert.strictEqual(await told(), 0);
    // the last one is out either way, and only who has its name is another
    for (names of [['a'], ['b'], [], ['init']]) assert.deepStrictEqual([await told(), await told()], [1, 0], names.join());
    // one that is tried again after an hour is being checked by then
    await it.say(''); await time.pass(3600000); assert.deepStrictEqual([await told(), await told()], [1, 0]);
    answersOf().put(it.last.find(({ name }) => name === 'triage').sum, { fits: true, why: '', by: 'claude', name: 'triage' });
    assert.deepStrictEqual([await told(), await told()], [1, 0]);
    // also where the clones are read later than anybody waits
    names = ['a']; gate.close(); assert.strictEqual(await told(), 0); const { changes } = it; gate.letGo(); await time.still(); assert.strictEqual(it.changes - changes, 1);
  }
  {
    // ---- where a chat works in a repo that Repos doesn't list, and its drive gives no answer as the chat starts, the
    // output says so, and no number
    const at = repo('mute/own', { cursor: ['a'] }), gate = gated((name, p) => name === 'readdir' && isIn('mute')(p)), it = windowOf([], { io: gate.io, ms: MS }); gate.close();
    await took(it.begin('mute/own')); assert.deepStrictEqual(it.lines, [`Repos in the chat at ${at}: none; this folder: no answer.`]);
    gate.letGo(); await time.still(); await it.start('mute/own'); assert.strictEqual(it.lines.at(-1), `Repos in the chat at ${at}: none; this folder: 1 skill for Cursor.`);
    // of one that has answered before, what is known counts
    gate.close(); await took(it.begin('mute/own')); assert.strictEqual(it.lines.at(-1), `Repos in the chat at ${at}: none; this folder: 1 skill for Cursor.`); gate.letGo(); await time.still();
    const shut = windowOf([], { io: broken('EIO', (name, p) => name === 'readdir' && p.includes(path.join('.cursor', 'skills')) && isIn('mute')(p)) }); await shut.start('mute/own');
    assert.deepStrictEqual(shut.lines, [`${at}: EIO: readdir`, `Repos in the chat at ${at}: none; this folder: no answer.`]);
    // also where its workspace was late before, as its files are looked at beside then: nobody waits for them
    repo('mute-too/tools', { skills: ['t'] }); const own = repo('mute-too/group/own', { cursor: ['a'] }), slow = gated((name, p) => name === 'readdir' && isIn('mute-too')(p) && !p.endsWith('mute-too')), late = windowOf(['mute-too'], { io: slow.io, ms: MS }), g = await late.start();
    slow.close(); assert.strictEqual((await took(late.host.look(g)))[1], 60); slow.letGo(); await time.still();
    slow.close(); await took(late.begin('mute-too/group/own')); slow.letGo(); await time.still();
    assert.strictEqual(late.lines.at(-1), `Repos in the chat at ${own}: ${w('mute-too/tools')} (1 skill); this folder: no answer.`);
    await late.start('mute-too/group/own'); assert.strictEqual(late.lines.at(-1), `Repos in the chat at ${own}: ${w('mute-too/tools')} (1 skill); this folder: 1 skill for Cursor.`);
    // of a folder that has been read and has none the number is known
    const none = repo('mute-none/own', { origin: '' }), empty = windowOf([]); fs.mkdirSync(path.join(none, '.cursor/skills'), { recursive: true }); await empty.start('mute-none/own');
    assert.deepStrictEqual(empty.lines, [`Repos in the chat at ${none}: none; this folder: 0 skills for Cursor.`]);
  }

  // ---- the MCP servers that the repos name: each has a switch of its own, and a chat gets those that are on with its
  // looks. Nothing of them is in what a chat's process is started with
  const npx = (...args) => ({ command: 'npx', args });
  /** One of a repo's two files, with the servers of these names, or as an object has them. */
  const names = (at, servers, file = '.mcp.json', when) => write(w(`${at}/${file}`), JSON.stringify({ mcpServers: Array.isArray(servers) ? Object.fromEntries(servers.map((name) => [name, npx(name)])) : servers }), when);
  const FOR_CURSOR = '.cursor/mcp.json';
  /** A window whose servers answer at once with two tools; while `held` is a promise, once that comes. */
  const withServers = (workspaces, more = {}) => {
    const starts = [], it = windowOf(workspaces, { env: { PATH: '/bin' }, startServer: async (def, o) => {
      const start = { def, o, isClosed: false }; starts.push(start); await it.held; if (it.why) return { why: it.why };
      return { info: {}, instructions: '', tools: [{ name: 'find' }, { name: 'open' }], close: async () => { start.isClosed = true; } };
    }, ...more });
    return Object.assign(it, { starts, held: null, flip: (at, name, on = true) => run(it.host.switchServer(w(at), name, on)), servers: async (given) => (await run(it.host.look(given))).servers });
  };
  const has = async (it, given) => Object.keys(await it.servers(given));
  {
    // whatever holds for the repo's words: switched off, Read off, a second copy, or none at all
    for (const at of ['off', 'unread', 'first', 'plain']) repo(`srv/${at}`, { skills: [`of-${at}`] });
    repo('srv/first-old', { origin: 'git@github.com:acme/first.git', skills: ['old'] }); repo('srv/bare'); repo('srv/bare-copy', { origin: 'git@github.com:acme/bare.git', skills: ['s'], agents: ['far'] });
    const ALL = ['bare', 'first', 'first-old', 'off', 'plain', 'unread']; for (const at of ALL) names(`srv/${at}`, ['jira', 'other']);
    const seen = watched([w('srv')], time.io), it = withServers(['srv'], { io: seen.io }); it.unread.add(w('srv/unread')); it.kept.set(KEY, { [w('srv/off')]: { words: false } });
    const g = await it.start(), WORDS = ['bare-copy', 'first', 'first-old', 'off', 'plain', 'unread'];
    // for the words a repo that only names servers isn't there: no copy that another is left out for, no folder of
    // ours, no place in the output's line, and Permissions isn't asked about it
    assert.deepStrictEqual([g.reals, g.folders, Object.keys(g.agents), Object.keys(g)], [WORDS.map((at) => w(`srv/${at}`)), WORDS.map((at) => folderOf(`srv/${at}`)), ['far'], ['folders', 'reals', 'agents', 'agentsOf', 'settings', 'stamp']]);
    const inBare = () => seen.calls.filter(([, p]) => isIn('srv/bare')(p)).map(([call, p]) => `${call} ${path.basename(p)}`); seen.calls.length = 0; await run(it.host.scan());
    assert.deepStrictEqual([copiesOf('srv/bare'), copiesOf('srv/bare-copy'), it.asked.includes(w('srv/bare'))], [null, [skill('s')], false]);
    assert.deepStrictEqual(inBare().slice(-2), ['stat .mcp.json', 'stat mcp.json'], 'nor are any words of it read'); assert(!inBare().some((call) => call.startsWith('readdir')));
    // where its workspace is off the list, only a repo with words has something to be asked about it, and once
    it.list = []; await run(it.host.scan()); seen.calls.length = 0; await run(it.host.scan()); assert.deepStrictEqual(seen.calls.filter(([, p]) => isIn('srv')(p)), []); it.list = [w('srv')]; await run(it.host.scan());
    assert.strictEqual(it.lines[0], `Repos in the chat at ${w('works')}: ${w('srv/bare-copy')} (1 skill, 1 sub-agent), ${w('srv/first')} (1 skill), ${w('srv/plain')} (1 skill). Left out: ${w('srv/first-old')} (another copy of ${w('srv/first')}), ${w('srv/off')} (switched off), ${w('srv/unread')} (Read is off).`);
    let before = namings; assert.deepStrictEqual([await run(it.host.look(g)), it.host.hasServers(), namings - before], [{ stamp: g.stamp, servers: {} }, false, 0], 'nothing is on: no name is made');
    it.lines.length = 0; for (const at of ALL) await it.flip(`srv/${at}`, 'jira');
    const kept = it.kept.get(KEY); assert.deepStrictEqual([it.host.hasServers(), Object.keys(kept[w('srv/off')]), kept[w('srv/off')].words, it.lines[0]], [true, ['words', 'servers'], false, 'The MCP server jira of bare: 2 tools']);
    assert.deepStrictEqual([it.starts.length, it.starts.every((start) => start.isClosed), it.starts[0].o.repo, it.starts[0].o.env], [6, true, w('srv/bare'), { PATH: '/bin' }]);
    before = namings; const servers = await it.servers(g); assert.deepStrictEqual([Object.keys(servers), namings > before], [ALL.map((at) => `${at}-jira`), true]);
    for (const at of ALL) assert.deepStrictEqual(servers[`${at}-jira`].args.slice(1, 5), ['--repo', w(`srv/${at}`), '--name', 'jira'], at);
    assert.deepStrictEqual([await it.look(g), seen.most], [g.stamp, 1], 'no skill is read again for it');
    // a chat that starts has them with its first look, as Claude Code can't take one away that it was started with
    const h = await it.start(); assert.deepStrictEqual([Object.keys(h), JSON.stringify(await it.servers(h))], [Object.keys(g), JSON.stringify(servers)]);
    // the words' switch and the servers' leave each other as they are
    await it.host.choose(w('srv/off'), true); await it.flip('srv/plain', 'jira', false);
    assert.deepStrictEqual([it.kept.get(KEY)[w('srv/off')], (await has(it, g)).includes('plain-jira'), await has(it, g)], [{ words: true, servers: kept[w('srv/off')].servers }, false, ALL.filter((at) => at !== 'plain').map((at) => `${at}-jira`)]);
    // a repo without words has no switch for them
    const { changes } = it; await it.host.choose(w('srv/bare'), false); assert.deepStrictEqual([it.changes - changes, Object.keys(it.kept.get(KEY)[w('srv/bare')])], [0, ['servers']]);
    // Repos doesn't have to have any that has words: a chat that is given nothing gets a server all the same, also one
    // that is switched on while it is open, and one of a repo that wasn't there as it started
    const bare = withServers(['bare']), none = await bare.start(); assert.deepStrictEqual([none, await bare.servers(none)], [EMPTY, {}]);
    repo('bare/tools'); names('bare/tools', ['web']); await run(bare.host.scan()); const told = bare.changes; await bare.flip('bare/tools', 'web');
    assert.deepStrictEqual([await has(bare, none), bare.changes - told, copiesOf('bare/tools'), await bare.start()], [['tools-web'], 2, null, EMPTY]);
    assert(bare.lines.at(-1).endsWith(`${w('works')}: none.`));
    for (const odd of [undefined, null, {}, { stamp: 'x' }]) assert.deepStrictEqual(await run(bare.host.look(odd)), { stamp: odd?.stamp ?? '', servers: {} });
    // one that is on in a repo that is gone counts no more, once that is known: it has no row to switch it off, and
    // each message would wait for its look. It stays kept, as the drive may only be away for a while
    assert.strictEqual(bare.host.hasServers(), true); fs.renameSync(w('bare/tools'), w('bare-aside')); assert.strictEqual(bare.host.hasServers(), true); await run(bare.host.scan());
    assert.deepStrictEqual([bare.host.hasServers(), await bare.servers(none), Object.keys(bare.kept.get(KEY)[w('bare/tools')].servers)], [false, {}, ['web']]);
    // it does count until each workspace of the list has answered, as the repo may be in the last one; and with an
    // empty list, as it is that until Repos has answered
    fs.mkdirSync(w('bare-too')); const gate = gated((name, p) => isIn('bare-too')(p)), early = withServers(['bare', 'bare-too'], { io: gate.io, ms: MS }); early.kept = bare.kept; gate.close();
    assert.strictEqual(early.host.hasServers(), true); await took(early.host.scan()); assert.strictEqual(early.host.hasServers(), true); gate.letGo(); await time.still(); assert.strictEqual(early.host.hasServers(), false);
    const empty = withServers([]); empty.kept = bare.kept; await run(empty.host.scan()); assert.strictEqual(empty.host.hasServers(), true);
    for (const list of [['bare-too'], ['bare-too', 'bare']]) { empty.list = list.map(w); assert.strictEqual(empty.host.hasServers(), true, 'its last workspace is new in the list'); await run(empty.host.scan()); assert.strictEqual(empty.host.hasServers(), false); }
    fs.renameSync(w('bare-aside'), w('bare/tools')); await run(bare.host.scan()); assert.deepStrictEqual([bare.host.hasServers(), await has(bare, none)], [true, ['tools-web']]);
  }
  {
    // ---- a definition that changes, or goes, is off from the next look on, and on again as it was; also in a repo
    // that this chat wasn't given. Nobody can switch on what isn't known
    const at = repo('chg/tools', { skills: ['a'] }), it = withServers(['chg']), g = await it.start(); names('chg/tools', ['web']); repo('chg/bare'); names('chg/bare', ['web']);
    await it.flip('chg/tools', 'web'); assert.strictEqual(it.starts.length, 0); await run(it.host.scan());
    for (const name of ['tools', 'bare']) await it.flip(`chg/${name}`, 'web'); const BOTH = ['bare-web', 'tools-web'], was = await it.servers(g); assert.deepStrictEqual(Object.keys(was), BOTH);
    for (const [name, left] of [['tools', 'bare-web'], ['bare', 'tools-web']]) {
      names(`chg/${name}`, { web: npx('web', 'more') }); assert.deepStrictEqual(await has(it, g), [left], name);
      names(`chg/${name}`, ['web']); assert.deepStrictEqual(await it.servers(g), was);
      fs.renameSync(w(`chg/${name}/.mcp.json`), w(`chg/${name}/.aside`)); assert.deepStrictEqual(await has(it, g), [left], name); fs.renameSync(w(`chg/${name}/.aside`), w(`chg/${name}/.mcp.json`));
      fs.renameSync(w(`chg/${name}`), w(`aside-${name}`)); assert.deepStrictEqual(await has(it, g), [left], name); fs.renameSync(w(`aside-${name}`), w(`chg/${name}`)); assert.deepStrictEqual(await it.servers(g), was);
    }
    // while it is being started: its file is read once more, and what has answered isn't what it says now
    await it.flip('chg/tools', 'web', false); let go; it.held = new Promise((r) => { go = r; }); const on = it.host.switchServer(at, 'web', true); await time.still();
    names('chg/tools', { web: npx('web', 'more') }); go(); await run(on); it.held = null;
    assert.deepStrictEqual([await has(it, g), it.kept.get(KEY)[at], it.lines.at(-1)], [['bare-web'], { servers: {} }, 'The MCP server web of tools: What it runs changed while it was being started. Switch it on again to start that.']);
    names('chg/tools', ['web']); await it.servers(g); await it.flip('chg/tools', 'web'); assert.deepStrictEqual(await it.servers(g), was);
    // nor is it switched on where its repo isn't in the list any more by then
    await it.flip('chg/tools', 'web', false); it.held = new Promise((r) => { go = r; }); const late = it.host.switchServer(at, 'web', true); await time.still(); it.list = []; go(); await run(late); it.held = null; it.list = [w('chg')];
    assert.deepStrictEqual([it.kept.get(KEY)[at], it.lines.at(-1)], [{ servers: {} }, "The MCP server web of tools: It isn't there any more."]); await it.flip('chg/tools', 'web'); assert.deepStrictEqual(await it.servers(g), was);
    // a workspace that is taken off the list gives none from the next look on, also before a scan, and has no switch
    names('chg/bare', ['editor'], FOR_CURSOR); await run(it.host.scan()); const { length } = it.starts;
    it.list = []; assert.deepStrictEqual(await it.servers(g), {}); await it.flip('chg/bare', 'editor'); assert.strictEqual(it.starts.length, length); it.list = [w('chg')]; assert.deepStrictEqual(await it.servers(g), was);
    fs.rmSync(w('chg/bare/.cursor'), { recursive: true });
    // a scan tells of a server that is new, and of nothing where none is
    const news = async () => { const n = it.changes; await run(it.host.scan()); return it.changes - n; }; await news(); names('chg/tools', ['web', 'other'], '.mcp.json', LATER);
    assert.deepStrictEqual([await news(), await news()], [1, 0]); names('chg/tools', ['web']); assert.deepStrictEqual(await it.servers(g), was);
    // two windows with one store and one disk: what one switches on, or off, the other has with its next look
    const two = withServers(['chg']); two.kept = it.kept; const h = await two.start(); assert.deepStrictEqual(await two.servers(h), was);
    await it.flip('chg/bare', 'web', false); assert.deepStrictEqual(await has(two, h), ['tools-web']); await two.flip('chg/bare', 'web'); assert.deepStrictEqual(await it.servers(g), was);
    // the window ends: what is being started is stopped, and nothing of it is kept
    await two.flip('chg/bare', 'web', false); two.held = new Promise((r) => { go = r; }); const last = two.host.switchServer(w('chg/bare'), 'web', true); await time.still(); const { changes } = two;
    two.host.dispose(); assert.strictEqual(two.starts.at(-1).o.signal.aborted, true); go(); await run(last);
    assert.deepStrictEqual([two.starts.at(-1).isClosed, two.kept.get(KEY)[w('chg/bare')], two.changes], [true, { servers: {} }, changes]);
  }
  {
    // ---- where a chat works in the repo: those of its .mcp.json Claude Code starts by itself, so it is given only
    // what the repo has for Cursor alone, and is given it once. A chat elsewhere has both
    repo('own-mcp/widgets', { skills: ['a'] }); names('own-mcp/widgets', ['jira', 'both']); names('own-mcp/widgets', ['profiler', 'both'], FOR_CURSOR); repo('own-mcp/server'); names('own-mcp/server', ['web']);
    const at = 'own-mcp/widgets', it = withServers(['own-mcp']), g = await it.start(), h = await it.start(`${at}`);
    for (const name of ['jira', 'both', 'profiler']) await it.flip(at, name); await it.flip('own-mcp/server', 'web');
    const HERE = ['server-web', 'widgets-profiler'];
    assert.deepStrictEqual([await has(it, g), await has(it, h)], [['server-web', 'widgets-both', 'widgets-jira', 'widgets-profiler'], HERE]);
    fs.mkdirSync(w(`${at}/src`)); link(w('own-mcp'), w('own-linked')); const linked = withServers(['own-linked']); linked.kept = it.kept;
    for (const its of [it, linked]) for (const from of [`${at}/src`, at, 'own-linked/widgets']) assert.deepStrictEqual(await has(its, await its.start(from)), HERE, from);
    // no folder and no settings for servers alone
    assert.deepStrictEqual([h.folders, h.settings, h.reals], [[], null, []]);
    // one with a .mcp.json alone, and a folder in place of the other file: a chat there has none of them from us
    repo('own-mcp/plain'); names('own-mcp/plain', ['jira']); fs.mkdirSync(w('own-mcp/plain/.cursor/mcp.json'), { recursive: true }); await run(it.host.scan()); await it.flip('own-mcp/plain', 'jira');
    assert.deepStrictEqual([await has(it, await it.start('own-mcp/plain')), await has(it, h)], [await has(it, g).then((all) => all.filter((name) => name !== 'plain-jira')), ['plain-jira', ...HERE]]); await it.flip('own-mcp/plain', 'jira', false);
    // each file is asked about once in a look, also where the list has the repo by a link
    for (const top of ['own-mcp', 'own-linked']) {
      const seen = watched([w('own-mcp')], time.io), once = withServers([top], { io: seen.io }); once.kept = it.kept; const o = await once.start(at); await once.servers(o); seen.calls.length = 0; await once.servers(o);
      const asked = seen.calls.flatMap(([call, p]) => { const [, top, file] = /^(.*?)\/((?:\.cursor\/|\.)mcp\.json)$/.exec(p) ?? []; return call === 'stat' && file ? `${placeOf(fs.realpathSync(top))} ${file}` : []; });
      assert.deepStrictEqual(asked.sort(), ['server', 'widgets'].flatMap((name) => ['.cursor/mcp.json', '.mcp.json'].map((file) => `own-mcp/${name} ${file}`)), top);
    }
    // in a worktree: its own file, or the main checkout's where it has none, as it was as the chat started
    const tree = `${at}/.worktrees/x`, git = w(`${at}/.git/worktrees/x`); write(path.join(git, 'commondir'), '../..\n'); write(w(`${tree}/.git`), `gitdir: ${git}\n`); names(tree, ['of-the-tree']); fs.mkdirSync(w(`${tree}/${FOR_CURSOR}`), { recursive: true });      // a folder names none
    const k = await it.start(tree); assert.deepStrictEqual((await it.servers(k))['widgets-profiler'].args[2], w(at)); assert.deepStrictEqual(await has(it, k), HERE);
    fs.rmdirSync(w(`${tree}/${FOR_CURSOR}`)); names(tree, ['draft', 'jira'], FOR_CURSOR); assert.deepStrictEqual(await has(it, k), HERE, 'its place stays the same');
    const l = await it.start(tree); assert.deepStrictEqual(await has(it, l), ['server-web']); await it.flip(tree, 'draft');
    const its = await it.servers(l); assert.deepStrictEqual([Object.keys(its), its['x-draft'].args[2], await has(it, k), await has(it, h)], [['server-web', 'x-draft'], w(tree), HERE, HERE]);
    // what the worktree's .mcp.json names has no switch there: Claude Code has it
    const { length } = it.starts; await it.flip(tree, 'of-the-tree'); assert.strictEqual(it.starts.length, length);
    // it changes, or goes, with the next look as in any repo
    names(tree, { draft: npx('other') }, FOR_CURSOR); assert.deepStrictEqual(await has(it, l), ['server-web']); names(tree, ['draft', 'jira'], FOR_CURSOR); assert.deepStrictEqual(Object.keys(await it.servers(l)), ['server-web', 'x-draft']);
  }
  {
    // ---- the same in a repo that Repos doesn't list; and never where there is no repo, or in your home folder
    repo('lone/widgets'); names('lone/widgets', ['jira']); const it = withServers([]), none = await it.start('lone/widgets'); names('lone/widgets', ['draft'], FOR_CURSOR);
    await it.flip('lone/widgets', 'draft'); assert.deepStrictEqual([await it.servers(none), it.starts.length], [{}, 0], 'its file comes with the next start');
    const g = await it.start('lone/widgets'); assert.deepStrictEqual(g, EMPTY); await it.flip('lone/widgets', 'jira'); await it.flip('lone/widgets', 'draft');
    assert.deepStrictEqual([Object.keys(it.kept.get(KEY)[w('lone/widgets')].servers), await has(it, g), await it.servers(none)], [['draft'], ['widgets-draft'], {}]);
    // it is no other chat's, wherever that is; and with a clone of its name in the list each has a name of its own,
    // which the list's has in every chat
    assert.deepStrictEqual(await it.servers(await it.start()), {});
    repo('listed/widgets', { origin: '' }); names('listed/widgets', ['draft']); it.list = [w('listed')]; const h = await it.start('lone/widgets'); await it.flip('listed/widgets', 'draft');
    const both = await it.servers(h); assert.deepStrictEqual([Object.keys(both), both['widgets-draft'].args[2], await has(it, await it.start())], [['lone-widgets-draft', 'widgets-draft'], w('listed/widgets'), ['widgets-draft']]);
    repo('users/kim', { origin: '' }); fs.mkdirSync(w('no-repo')); const home = withServers([]);
    for (const from of ['users/kim', 'no-repo']) { names(from, ['mine'], FOR_CURSOR); const its = await home.start(from); await home.flip(from, 'mine'); assert.deepStrictEqual([await home.servers(its), home.starts.length], [{}, 0], from); }
    fs.rmSync(w('users/kim/.git'), { recursive: true }); fs.rmSync(w('users/kim/.cursor'), { recursive: true });
    // it counts in this window, as a chat worked there, and in no other
    const other = withServers(['listed']); other.kept = it.kept; await other.start(); await it.flip('listed/widgets', 'draft', false); assert.deepStrictEqual([it.host.hasServers(), other.host.hasServers()], [true, false]);
    // with a start that finds no file there any more its place goes from the lists. An older chat still has it, and a
    // click in that one says what has become of the server
    fs.renameSync(w('lone/widgets/.cursor'), w('lone-aside')); await it.start('lone/widgets'); assert.deepStrictEqual(Object.keys(await nodesOf(it, null, 'lone/widgets')), ['widgets']);
    await it.flip('lone/widgets', 'draft'); assert.strictEqual(it.lines.at(-1), "The MCP server draft of lone/widgets: It isn't there any more."); fs.renameSync(w('lone-aside'), w('lone/widgets/.cursor'));
    // an open chat's switch stays where another chat starts there while the disk gives no answer
    const gate = gated((name, p) => isIn('lone')(p)), slow = withServers([], { io: gate.io, ms: MS }), first = await slow.start('lone/widgets'); gate.close(); await took(slow.begin('lone/widgets')); gate.letGo(); await time.still();
    await slow.flip('lone/widgets', 'draft'); assert.deepStrictEqual([slow.starts.length, await has(slow, first), (await nodesOf(slow, null, 'lone/widgets'))['this folder'].rows.servers.map((r) => r.end)], [1, ['widgets-draft'], ['from Cursor · 2 tools']]);
    // its place is found also where that of the skills for Cursor is another one
    const tree = w('lone/widgets/.worktrees/x'), git = w('lone/widgets/.git/worktrees/x'); write(path.join(git, 'commondir'), '../..\n'); write(path.join(tree, '.git'), `gitdir: ${git}\n`); write(path.join(tree, '.cursor', skill('s')), words('s'));
    it.list = []; const t = await it.start('lone/widgets/.worktrees/x'); assert.deepStrictEqual([t.folders, (await it.servers(t))['widgets-draft']?.args[2]], [[folderFor(CURSOR, tree)], w('lone/widgets')]);
    // that of the main checkout keeps its switch in a chat there, also once the worktree has a file of its own
    const trees = withServers([]), old = await trees.start('lone/widgets/.worktrees/x'); names('lone/widgets/.worktrees/x', ['own'], FOR_CURSOR); const young = await trees.start('lone/widgets/.worktrees/x');
    await trees.flip('lone/widgets', 'draft'); await trees.flip('lone/widgets/.worktrees/x', 'own'); assert.deepStrictEqual([trees.starts.length, await has(trees, old), await has(trees, young)], [2, ['widgets-draft'], ['x-own']]);
  }
  {
    // ---- of two repos of one name the one with words has the name that it has in the other lists
    repo('nm/server', { origin: '', skills: ['a'] }); repo('nm2/server', { origin: '' }); for (const top of ['nm', 'nm2']) names(`${top}/server`, ['web']);
    const it = withServers(['nm2', 'nm']), g = await it.start(); for (const top of ['nm', 'nm2']) await it.flip(`${top}/server`, 'web');
    assert.deepStrictEqual(Object.entries(await it.servers(g)).map(([name, { args }]) => [name, args[2]]), [['nm2-server-web', w('nm2/server')], ['server-web', w('nm/server')]]);
  }
  {
    // ---- a workspace that gives no answer: its servers are given by what is known, and nobody waits there for them
    repo('hush/tools', { skills: ['a'] }); repo('hush/bare'); for (const at of ['tools', 'bare']) names(`hush/${at}`, ['web']); const own = repo('hush-own/widgets'); names('hush-own/widgets', ['draft'], FOR_CURSOR);
    const gate = gated((name, p) => isIn('hush')(p) || isIn('hush-own')(p)), seen = watched([w('hush'), w('hush-own')], gate.io), it = withServers(['hush'], { io: seen.io, ms: MS }), g = await it.start(), h = await it.start('hush-own/widgets');
    for (const at of ['tools', 'bare']) await it.flip(`hush/${at}`, 'web'); await it.flip('hush-own/widgets', 'draft');
    const ALL = ['bare-web', 'tools-web'], look = async (given) => { const [{ servers }, ms] = await took(it.host.look(given)); return [Object.keys(servers), ms]; }; assert.deepStrictEqual([await look(g), await look(h)], [[ALL, 0], [[...ALL, 'widgets-draft'], 0]]);
    names('hush/bare', { web: npx('web', 'more') }); gate.close();
    assert.deepStrictEqual([await look(g), await look(g), await look(h), await look(h)], [[ALL, 60], [ALL, 0], [[...ALL, 'widgets-draft'], 60], [[...ALL, 'widgets-draft'], 0]]);
    // a switch is off at once there too; one that is switched on is judged by what is known
    await it.flip('hush/tools', 'web', false); assert.deepStrictEqual(await look(g), [['bare-web'], 0]); assert.strictEqual((await took(it.host.switchServer(w('hush/tools'), 'web', true)))[1], 0); assert.deepStrictEqual(await look(g), [ALL, 0]);
    gate.letGo(); await time.still(); await time.still(); assert.deepStrictEqual([await look(g), seen.most, time.timers.size], [[['tools-web'], 0], 1, 0]);
    // it stops answering while a server is being started: nobody waits longer than for any other thing there
    names('hush/bare', ['web']); await it.servers(g); gate.close(); assert.strictEqual((await took(it.host.switchServer(w('hush/bare'), 'web', true)))[1], 60); gate.letGo(); await time.still(); assert.deepStrictEqual(await has(it, g), ALL);
    // whatever fails, they are given
    const { stamp } = it.permissions; it.permissions.stamp = () => { throw new Error('no stamp'); }; assert.deepStrictEqual(await has(it, g), ALL); it.permissions.stamp = stamp;
    it.permissions.workspaces = () => { throw new Error('no list'); }; assert.deepStrictEqual(await has(it, g), ALL); assert.strictEqual(own, w('hush-own/widgets'));
  }
  {
    // ---- a file that can't be read just now: they stay as they were known, and neither the words nor the servers wait
    // for each other. Nothing of a definition is in what is said
    const SECRET = ['made', 'up', 'token'].join('-'), DEF = { web: { command: 'npx', env: { TOKEN: SECRET } } }; repo('ill/tools', { skills: ['a'] }); names('ill/tools', DEF); let fails = null;
    const it = withServers(['ill'], { io: broken('EIO', (name, p) => name === 'stat' && fails && p.startsWith(path.join(w('ill/tools'), fails))) }), g = await it.start(); await it.flip('ill/tools', 'web'); it.lines.length = 0;
    fails = '.mcp.json'; write(w('ill/tools/.claude/skills/b/SKILL.md'), words('b')); for (let i = 0; i < 2; i++) assert.deepStrictEqual(await has(it, g), ['tools-web']); assert.deepStrictEqual(copiesOf('ill/tools'), ['a', 'b'].map(skill));
    fails = '.claude'; names('ill/tools', { ...DEF, more: npx('more') }); assert.deepStrictEqual(await has(it, g), ['tools-web']); await it.flip('ill/tools', 'more'); assert.deepStrictEqual(await has(it, g), ['tools-more', 'tools-web']);
    fails = null; write(w('ill/tools/.mcp.json'), `{ "mcpServers": { "web": "${SECRET}`); assert.deepStrictEqual(await it.servers(g), {});
    assert.deepStrictEqual(it.lines.filter((line) => line.includes('MCP servers') || line.includes('.mcp.json')), [`${w('ill/tools')}: .mcp.json: it isn't JSON`]);
    assert(![...it.lines, JSON.stringify([...it.kept])].some((line) => line.includes(SECRET)));
    // an error that nobody expects is said once, without its own words
    names('ill/tools', DEF); for (const [code, told] of [['EIO', ' (EIO)'], [undefined, '']]) {
      const sick = withServers(['ill'], { io: { ...time.io, stat: (p) => { if (p.endsWith('.mcp.json')) throw Object.assign(new Error(SECRET), { code }); return time.io.stat(p); } } }), s = await sick.start(); await sick.look(s);
      assert.deepStrictEqual([sick.lines.filter((line) => line.includes('MCP')), sick.lines.some((line) => line.includes(SECRET)), copiesOf('ill/tools')], [[`${w('ill/tools')}: its MCP servers can't be read${told}`], false, ['a', 'b'].map(skill)]);
    }
    // a clone that has lost its words, but still names servers: its copies go, and its servers stay
    names('ill/tools', DEF, '.mcp.json', LATER); const last = withServers(['ill']); last.kept = it.kept; const l = await last.start(); assert.deepStrictEqual(copiesOf('ill/tools'), ['a', 'b'].map(skill));
    fs.rmSync(w('ill/tools/.claude'), { recursive: true }); await run(last.host.scan()); assert.deepStrictEqual([await has(last, l), copiesOf('ill/tools')], [['tools-web'], []]);
  }
  {
    // ---- the lists: each server with its switch and how it stands, of what is known; and nothing of a definition but
    // what it runs
    const SECRET = ['made', 'up', 'token'].join('-'), LIST = { jira: { command: 'npx', args: ['acme-jira'], env: { TOKEN: SECRET } }, needs: npx('${NONE_OF_IT}') }; repo('lst/tools', { skills: ['a'] }); names('lst/tools', LIST); names('lst/tools', ['profiler'], FOR_CURSOR);
    repo('lst/bare'); names('lst/bare', ['web']); repo('lst2/tools', { origin: '' }); names('lst2/tools', ['web']); repo('lst/nothing', { origin: '' });
    const seen = watched([w('lst'), w('lst2'), w('works')], time.io), it = withServers(['lst', 'lst2'], { io: seen.io }), view = (given, from = 'works', lists = NO_ROWS, of = it) => run(of.host.view({ workdir: w(from), given, lists, off: new Set() }));
    const listOf = async (...a) => Object.fromEntries((await view(...a)).nodes.map((n) => [n.name, n.rows.servers.map((r) => [r.name, r.end, r.on].join('|'))]));
    await run(it.host.scan()); const NONE_ON = { bare: ['web||false'], tools: ['jira||false', "needs|can't be switched on|false", 'profiler|from Cursor|false'], 'lst2/tools': ['web||false'] };
    assert.deepStrictEqual([await listOf(null), (await view(null)).nodes.map((n) => [n.name, n.says.skills, n.says.servers])], [NONE_ON, [['bare', '', '1'], ['tools', '1 · 10 tokens', '3'], ['lst2/tools', '', '1']]]);
    // a switch, from the click to its end: told as it is being started, and as that has ended
    const g = await it.start(); let go; it.held = new Promise((r) => { go = r; }); it.changes = 0; const on = it.host.switchServer(w('lst/tools'), 'jira', true); await time.still();
    assert.deepStrictEqual([(await listOf(g)).tools[0], it.changes], ['jira|starting…|true', 1]); go(); await run(on); it.held = null; assert.deepStrictEqual([(await listOf(g)).tools[0], it.changes], ['jira|2 tools|true', 2]);
    it.why = 'It ended at once.'; await it.flip('lst/bare', 'web'); assert.deepStrictEqual((await listOf(g)).bare, ["web|didn't start|false"]); it.why = '';
    names('lst/tools', { ...LIST, jira: npx('other') }); await it.servers(g); const [changed] = (await view(g)).nodes[1].rows.servers; assert.deepStrictEqual([changed.end, changed.hover], ['changed since you switched it on', 'npx other\nIt was: npx acme-jira']);
    names('lst/tools', LIST); await it.servers(g);
    // nobody asks a disk for it. Another window has what is kept with its first scan or look
    seen.calls.length = 0; const all = JSON.stringify(await view(g)); assert.deepStrictEqual([seen.calls, all.includes(SECRET), all.includes('"def"')], [[], false, false]);
    const two = withServers(['lst', 'lst2']); two.kept = it.kept; const h = await two.start(); assert.strictEqual((await listOf(h, 'works', NO_ROWS, two)).tools[0], 'jira|2 tools|true');
    // where the chat works: what its .mcp.json has stands there without a switch, as Claude Code starts it, and with
    // one what it has for Cursor. So does a chat that hasn't started, or is another window's, by what is known
    const lists = { ...NO_ROWS, mcp: [{ name: 'jira', source: 'this folder', description: 'npx acme-jira', file: w('lst/tools/.mcp.json'), line: 1, status: 'connected' }] }, HERE = { 'this folder': ['jira|connected|', 'profiler|from Cursor|false'], bare: ["web|didn't start|false"], 'lst2/tools': NONE_ON['lst2/tools'] };
    const early = await listOf(null, 'lst/tools', lists), k = await it.start('lst/tools'); for (const its of [early, await listOf(k, 'lst/tools', lists), await listOf(null, 'lst/tools', lists)]) assert.deepStrictEqual(its, HERE);
    await it.flip('lst/tools', 'profiler'); assert.deepStrictEqual((await listOf(k, 'lst/tools', lists))['this folder'][1], 'profiler|from Cursor · 2 tools|true'); assert.strictEqual((await listOf(g)).tools[2], 'profiler|from Cursor · 2 tools|true');
    // a worktree is shown the main checkout's, once a chat has said which it is; one outside of the list as well
    const tree = w('lst/tools/.worktrees/x'), git = w('lst/tools/.git/worktrees/x'); write(path.join(git, 'commondir'), '../..\n'); write(path.join(tree, '.git'), `gitdir: ${git}\n`);
    assert.deepStrictEqual(Object.keys(await listOf(null, 'lst/tools/.worktrees/x')), ['bare', 'lst2/tools']); const t = await it.start('lst/tools/.worktrees/x');
    for (const given of [t, null]) assert.deepStrictEqual((await listOf(given, 'lst/tools/.worktrees/x'))['this folder'], ['profiler|from Cursor · 2 tools|true']);
    // and where it works is no repo beside that, though it has nothing but servers. Nor is a worktree's main checkout
    const bares = w('lst/bare/.git/worktrees/y'); write(path.join(bares, 'commondir'), '../..\n'); write(w('lst/bare/.worktrees/y/.git'), `gitdir: ${bares}\n`);
    for (const at of ['lst/bare', 'lst/bare/.worktrees/y']) for (const given of [null, await it.start(at)]) assert.deepStrictEqual(Object.keys(await listOf(given, at)), ['tools', 'lst2/tools'], at);
    repo('lst-out/widgets'); names('lst-out/widgets', ['draft'], FOR_CURSOR); names('lst-out/widgets', ['jira']); const o = await it.start('lst-out/widgets'); assert.deepStrictEqual((await listOf(o, 'lst-out/widgets'))['this folder'], ['draft|from Cursor|false']);
    // off the list there is no switch for it, though its words are still told of
    it.list = [w('lst2')]; assert.deepStrictEqual(await listOf(g), { tools: [], 'lst2/tools': NONE_ON['lst2/tools'] });
  }

  // ---- the sweep
  {
    fs.rmSync(CACHE, { recursive: true });
    const KINDS = ['skills', 'cursor', 'cursor-main'], it = windowOf(['near', 'far']), [own] = idOf(STORAGE).split('-'), other = idOf(path.join(HOME, 'other')), there = () => fs.readdirSync(CACHE).sort();
    await run(it.host.sweep());                  // before there is anything
    assert.deepStrictEqual(it.lines, []);
    await it.start();
    const olds = [0, RULES + 1, 12].map((n) => `${own}-${n}`), theirs = [`${own}-x`, `${own}-${RULES}-old`, `x${own}-9`, 'servers', other, `${other.split('-')[0]}-9`];
    for (const name of [...olds, ...theirs]) for (const kind of KINDS) fs.cpSync(ROOT, path.join(CACHE, name, kind), { recursive: true, preserveTimestamps: true });
    for (const kind of KINDS.slice(1)) fs.cpSync(ROOT, path.join(CACHE, idOf(STORAGE), kind), { recursive: true, preserveTimestamps: true });
    write(path.join(CACHE, olds[2], 'mine.txt'), 'Mine.'); link(path.join(CACHE, other), path.join(CACHE, `${own}-7`));
    fs.renameSync(w('far/server'), w('far-aside'));
    await run(it.host.sweep());
    const root = path.join(CACHE, idOf(STORAGE)), folders = (top) => KINDS.map((kind) => ['near/widgets', 'far/server'].map((d) => copiesOf(d, path.join(top, kind))?.length));
    assert.deepStrictEqual(folders(root), KINDS.map(() => [1, undefined]));
    assert.deepStrictEqual(there(), [...theirs, olds[2], `${own}-7`, idOf(STORAGE)].sort());
    assert.deepStrictEqual(fs.readdirSync(path.join(CACHE, olds[2])), ['mine.txt']);
    for (const name of theirs) assert.deepStrictEqual(folders(path.join(CACHE, name)), KINDS.map(() => [1, 2]), name);
    fs.renameSync(w('far-aside'), w('far/server'));
    // a workspace that has been given up isn't asked, and its copies stay
    const gate = gated((name, p) => isIn('far')(p)), g = windowOf(['near', 'far'], { io: gate.io, ms: MS });
    await g.start(); gate.close(); await g.start(); fs.renameSync(w('near/widgets'), w('near-aside'));
    assert.strictEqual((await took(g.host.sweep()))[1], 0);
    assert.deepStrictEqual(folders(root), [[undefined, 2], [undefined, undefined], [undefined, undefined]]);
    fs.renameSync(w('near-aside'), w('near/widgets')); gate.letGo(); await time.still();
    // one that stops answering just then is waited for once, in its turn
    const seen = watched([w('far')], gate.io), h = windowOf(['near', 'far'], { io: seen.io, ms: MS });
    await h.start(); for (const kind of KINDS.slice(1)) fs.cpSync(path.join(root, 'skills'), path.join(root, kind), { recursive: true, preserveTimestamps: true });
    gate.close(); fs.renameSync(w('near/widgets'), w('near-aside')); seen.calls.length = 0;
    const scan = h.host.scan(); await time.still(); const [, waited] = await took(h.host.sweep());
    assert.deepStrictEqual([waited, folders(root), seen.most, seen.calls.filter(([, p]) => isIn('far')(p)).length], [60, KINDS.map(() => [undefined, 2]), 1, 1]);
    fs.renameSync(w('near-aside'), w('near/widgets')); gate.letGo(); await run(scan); await time.still();
    const sick = windowOf(['near'], { io: broken('EIO', (name, p) => name === 'readdir' && p === CACHE) });
    await run(sick.host.sweep());
    assert(sick.lines[0].includes('EIO'));
    // a repo in no workspace of the list is asked for no longer than one in a workspace; and after one without an
    // answer no other is, as each would hold a thread: it may be there, and its copies stay
    for (const name of ['a', 'b']) repo(`away/${name}`, { origin: '', skills: [name] });
    await windowOf(['near', 'away']).start();
    const drive = gated((name, p) => isIn('away')(p)), calls = watched([w('away')], drive.io), last = windowOf(['near'], { io: calls.io, ms: MS });
    const swept = async () => { const [, ms] = await took(last.host.sweep()); return [ms, ['near/widgets', 'away/a', 'away/b'].map((d) => copiesOf(d)?.length), calls.calls.filter(([, p]) => isIn('away')(p)).length]; };
    await last.start(); drive.close(); fs.renameSync(w('near/widgets'), w('near-aside'));
    assert.deepStrictEqual([await swept(), await swept()], [[60, [undefined, 1, 1], 1], [0, [undefined, 1, 1], 1]]);
    fs.rmSync(w('away/a'), { recursive: true }); drive.letGo(); await time.still();
    assert.deepStrictEqual(await swept(), [0, [undefined, undefined, 1], 3]);
    fs.renameSync(w('near-aside'), w('near/widgets'));
  }

  Object.assign(globalThis, REAL);
  console.log('REPOHOST OK');
  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
})().catch((e) => { Object.assign(globalThis, REAL); console.error('REPOHOST FAILED:', e.stack || e.message); process.exit(1); });
