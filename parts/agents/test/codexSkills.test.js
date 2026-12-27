'use strict';
// Which skills Codex loads for a folder, as src/codexSkills.js reads them from its files with no Codex started. One home
// with a skill in every kind of place is read by it and by the bundled Codex itself (its app server's skills/list, in a
// network namespace of its own, so nothing leaves the machine): the two must list the same.
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { listCodexSkills } = require('../src/codexSkills');
const { sdkCodex } = require('../src/binaries');

const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
const link = (to, at) => { fs.mkdirSync(path.dirname(at), { recursive: true }); fs.symlinkSync(to, at); };
const md = (name) => `---\nname: ${name}\ndescription: About ${name}.\n---\n`;
const skill = (folder, name = path.basename(folder)) => write(path.join(folder, 'SKILL.md'), md(name));
const manifest = (folder, o, kind = '.codex-plugin') => write(path.join(folder, kind, 'plugin.json'), JSON.stringify({ version: '1.0.0', description: 'd', ...o }));
const on = (id, enabled = true) => `[plugins."${id}"]\nenabled = ${enabled}\n`;
const rule = (o) => '[[skills.config]]\n' + Object.entries({ enabled: false, ...o }).map(([k, v]) => `${k} = ${JSON.stringify(v)}\n`).join('');

/**
 * A home with one skill in every kind of place. `want`: what Codex lists for every folder, each its name and its real
 * SKILL.md; `here`: the folders to ask for, each with what it lists besides.
 */
function build(root) {
  const h = path.join(root, 'home'), cx = path.join(h, '.codex'), mine = path.join(h, '.agents', 'skills'), away = path.join(root, 'elsewhere');
  const want = [], conf = [];
  const lists = (folder, as = path.basename(folder)) => { want.push([as, skill(folder)]); return folder; };
  const leaves = (folder, text) => write(path.join(folder, 'SKILL.md'), text || md(path.basename(folder)));

  // the user's two folders: at any depth down to the sixth folder, one inside another skill's folder too
  lists(path.join(mine, 'plain')); lists(path.join(mine, 'plain', 'inner')); lists(path.join(cx, 'skills', 'old-place'));
  lists(path.join(mine, '1', '2', '3', '4', '5', 'sixth')); leaves(path.join(mine, '1', '2', '3', '4', '5', '6', 'seventh'));
  // a folder reached by two ways is looked through from the nearer one
  lists(path.join(mine, 'z-tree', 'x', 'nearer')); link(path.join(mine, 'z-tree'), path.join(mine, '1', '2', '3', '4', '5', 'farther'));
  // a name in two places is two skills; one skill by two ways is one
  lists(path.join(mine, 'twice')); lists(path.join(cx, 'skills', 'twice')); link(path.join(mine, 'plain'), path.join(cx, 'skills', 'again'));
  // its name is its own, else its folder's; with no description, or no front matter, it isn't listed
  want.push(['own-name', skill(path.join(mine, 'folder-name'), 'own-name')], ['nameless', write(path.join(mine, 'nameless', 'SKILL.md'), '---\ndescription: No name.\n---\n')], ['below', write(path.join(mine, 'below', 'SKILL.md'), '---\nname: below\ndescription:\n  On the next line.\n---\n')]);
  leaves(path.join(mine, 'says-nothing'), '---\nname: says-nothing\n---\n'); leaves(path.join(mine, 'no-front'), '# No front matter\n');
  // nor in a hidden folder, nor by another file name, nor a SKILL.md that is a link; a folder that is one is followed
  leaves(path.join(mine, '.hidden')); write(path.join(mine, 'small', 'skill.md'), md('small')); link(write(path.join(away, 'file.md'), md('by-file')), path.join(mine, 'by-file', 'SKILL.md')); write(path.join(mine, 'by-file', 'more.md'), 'x');
  link(lists(path.join(away, 'linked')), path.join(mine, 'linked')); link(mine, path.join(mine, 'round')); link(path.join(away, 'nowhere'), path.join(mine, 'broken'));
  // one in a plugin's folder has the plugin's name before its own: a checkout linked in by hand, whatever program its
  // manifest is for, the nearest one that can be read; with no name in it, its folder's
  const checkout = (name, kinds) => { const at = path.join(away, name); for (const k of kinds) manifest(at, { name: name + k.slice(1, 4) }, k); link(path.join(at, 'skills'), path.join(mine, name)); return path.join(at, 'skills', name + '-s'); };
  lists(checkout('both', ['.claude-plugin', '.codex-plugin']), 'bothcod:both-s'); lists(checkout('two', ['.cursor-plugin', '.claude-plugin']), 'twocla:two-s'); lists(checkout('forclaude', ['.claude-plugin']), 'forclaudecla:forclaude-s'); lists(checkout('forcursor', ['.cursor-plugin']), 'forcursorcur:forcursor-s');
  for (const [name, o, as] of [['unnamed', {}, 'unnamed:'], ['blank', { name: ' ' }, 'blank:'], ['numbered', { name: 2026 }, ''], ['null-named', { name: null }, '']]) { manifest(path.join(away, name), o); lists(checkout(name, []), as + name + '-s'); }   // a name that is no text: a manifest that can't be read
  lists(checkout('torn', ['.claude-plugin']), 'torn-s'); write(path.join(away, 'torn', '.codex-plugin', 'plugin.json'), '{');

  // the plugins config.toml turns on, from their newest folder in the cache, under the name their manifest gives
  const plug = (name, o = {}, { version = '1.0.0', kind, conf: c = on(name + '@market') } = {}) => { const at = path.join(cx, 'plugins', 'cache', 'market', name, version); if (o) manifest(at, { name, ...o }, kind); if (c && !conf.includes(c)) conf.push(c); return (s, d = 'skills') => path.join(at, d, s); };
  const acme = plug('acme'); lists(acme('one'), 'acme:one'); lists(acme('two'), 'acme:two'); lists(acme('itself-one'), 'acme:itself-one'); manifest(acme('itself-one'), { name: 'other' });   // its own, whatever is in it
  lists(plug('renamed', { name: 'its-name' })('r'), 'its-name:r'); lists(plug('claudes', {}, { kind: '.claude-plugin' })('c'), 'claudes:c');
  leaves(plug('versions', {}, { version: '1.9.0' })('nine')); lists(plug('versions', {}, { version: '1.10.0' })('ten'), 'versions:ten'); leaves(plug('versions', {}, { version: '1.2.0' })('two'));
  leaves(plug('worked-on', {}, { version: 'v9.0.0' })('released')); lists(plug('worked-on', {}, { version: 'local' })('local-s'), 'worked-on:local-s');
  // where the manifest says its skills are, one place or several, or a skill's own folder; a path that leaves the plugin,
  // even to come back, or doesn't start with ./ counts for nothing, nor does a list with anything in it that is no text
  const moved = plug('moved', { skills: './more/' }); leaves(moved('left')); lists(moved('m', 'more'), 'moved:m');
  const several = plug('several', { skills: ['./skills/', './more'] }); lists(several('s1'), 'several:s1'); lists(several('s2', 'more'), 'several:s2');
  const single = plug('single', { skills: './skills/only' }); lists(single('only'), 'single:only'); leaves(single('not-this'));
  for (const [name, skills] of [['outside', './../../../../../../../elsewhere'], ['and-back', './more/../more'], ['undotted', 'more'], ['itself', './'], ['nested', [['./more']]], ['mixed', ['./more', 5]]]) { const p = plug(name, { skills }); lists(p('kept'), name + ':kept'); leaves(p('left', 'more')); }
  // the commands Codex turned into skills as it installed the plugin, but for one the plugin has a skill for; its table with
  // no `enabled`, or only one inside it: on
  const made = plug('made', {}, { conf: '[plugins."made@market"]\n' }); lists(made('ship'), 'made:ship'); leaves(made('ship', path.join('.codex-plugin', 'migrated-command-skills'))); lists(made('tidy', path.join('.codex-plugin', 'migrated-command-skills')), 'made:tidy');
  lists(plug('within', {}, { conf: '[plugins."within@market".mcp_servers.x]\nenabled = false\n' })('w'), 'within:w');
  // none of one with no manifest or one that can't be read, turned off (whatever a table inside it turns on), never turned on,
  // turned on and not there, or of no marketplace
  leaves(plug('bare', null)('b')); leaves(plug('misnamed', { name: 2026 })('n')); leaves(plug('off', {}, { conf: on('off@market', false) + '[plugins."off@market".mcp_servers.x]\nenabled = true\n' })('f')); leaves(plug('unlisted', {}, { conf: '' })('u')); conf.push(on('gone@market'), on('homeless'));

  // [[skills.config]]: off by its whole name or by its SKILL.md, however the path is written; the last word counts, and a
  // folder's path, a file's that isn't there, both keys at once or a plugin's skill without the plugin's name count for nothing
  leaves(path.join(mine, 'by-name')); leaves(path.join(cx, 'skills', 'by-name')); leaves(path.join(mine, 'by-path')); leaves(path.join(mine, 'by "quoted" path')); leaves(path.join(mine, 'by-tilde')); leaves(path.join(mine, 'by-relative')); leaves(acme('three'));
  leaves(path.join(away, 'linked-off')); link(path.join(away, 'linked-off'), path.join(mine, 'linked-off'));
  for (const n of ['on-again', 'by-folder', 'by-both']) lists(path.join(mine, n));
  conf.push(rule({ name: 'by-name' }), rule({ path: path.join(mine, 'by-path', 'SKILL.md') }), rule({ path: path.join(mine, 'by "quoted" path', 'SKILL.md') }), rule({ path: '~/.agents/skills/by-tilde/SKILL.md' }), rule({ path: '../.agents/skills/by-relative/SKILL.md' }), rule({ path: path.join(mine, 'gone', 'SKILL.md') }),
    rule({ path: path.join(mine, 'linked-off', 'SKILL.md') }), rule({ name: 'acme:three' }), rule({ name: 'two' }), rule({ name: 'on-again' }), rule({ name: 'on-again', enabled: true }),
    rule({ path: path.join(mine, 'by-folder') }), rule({ name: 'by-both', path: path.join(mine, 'by-both', 'SKILL.md') }));
  write(path.join(cx, 'config.toml'), 'model = "m"\n' + conf.join('\n'));

  // a repository's, from its root down to the folder asked for, in .agents and .codex; none above it, nor further down: of
  // one inside another, its own. Outside a repository, the folder's alone. A worktree's root has a .git file
  const repo = path.join(h, 'work', 'repo'), sub = path.join(repo, 'sub'), inner = path.join(repo, 'inner'), tree = path.join(h, 'work', 'tree'), loose = path.join(h, 'loose');
  const at = (folder, name, dot = '.agents') => [name, skill(path.join(folder, dot, 'skills', name))];
  for (const r of [repo, inner]) write(path.join(r, '.git', 'HEAD'), 'ref: refs/heads/main\n');
  write(path.join(tree, '.git'), 'gitdir: /nowhere\n');
  at(path.join(h, 'work'), 'above');
  const top = [at(repo, 'root-a'), at(repo, 'root-c', '.codex')], inSub = [at(sub, 'sub-a'), at(sub, 'sub-c', '.codex')], inInner = [at(inner, 'inner-a')], treeTop = at(tree, 'tree-a'), inTree = at(path.join(tree, 'in'), 'in-a');
  at(loose, 'loose-a'); const deep = at(path.join(loose, 'deep'), 'deep-a');

  // one skills folder is looked through level by level, up to its 2000th folder, itself the first: a skill's big
  // node_modules loses what is far into it, not the skills beside it. The five before p0001: skills, a, b, node_modules,
  // inner; a link to a file, or to one of the five, is no folder more
  const big = path.join(h, 'big'), many = path.join(big, '.agents', 'skills'), pack = (i) => path.join(many, 'a', 'node_modules', 'p' + String(i).padStart(4, '0'));
  for (let i = 1; i <= 2100; i++) fs.mkdirSync(pack(i), { recursive: true });
  link(path.join(away, 'file.md'), path.join(many, 'a', 'a-file')); link(path.join(many, 'b'), path.join(many, 'a', 'b-again'));
  const inBig = [path.join(many, 'a'), path.join(many, 'b'), path.join(many, 'b', 'inner'), pack(1995)].map((f) => [path.basename(f), skill(f)]); leaves(pack(1996));
  return { home: h, codexHome: cx, want, here: [[repo, top], [sub, [...top, ...inSub]], [inner, inInner], [path.join(tree, 'in'), [treeTop, inTree]], [path.join(loose, 'deep'), [deep]], [big, inBig], [h, []]] };
}

const byText = (a, b) => (a.join() < b.join() ? -1 : 1);
const said = (rows) => rows.map((x) => [x.name, fs.realpathSync(x.file)]).sort(byText);
let n = 0;
/** A home of its own in the temp folder; `put` fills it. */
const fresh = (put) => { const h = path.join(os.tmpdir(), 'codex-skills-' + (++n)), cx = path.join(h, '.codex'); fs.mkdirSync(cx, { recursive: true }); put(h, cx); return (o) => listCodexSkills({ home: h, codexHome: cx, system: path.join(h, 'etc'), ...o }); };
const cached = (cx, id, s, o = {}) => { const [name, market] = id.split('@'), at = path.join(cx, 'plugins', 'cache', market, name, '1.0.0'); manifest(at, { name, ...o }); return skill(path.join(at, 'skills', s)); };

test('one skill in every kind of place: those Codex loads, and no other', () => {
  const b = build(path.join(os.tmpdir(), 'every'));
  for (const [dir, more] of b.here) assert.deepStrictEqual(said(listCodexSkills({ dir, ...b, system: '/nowhere' })), [...b.want, ...more].sort(byText), dir);
});

test('each with where it comes from, what it says and its files', () => {
  const list = fresh((h, cx) => {
    skill(path.join(h, '.agents', 'skills', 'mine')); write(path.join(h, '.agents', 'skills', 'mine', 'scripts', 'go.sh'), 'x'); skill(path.join(cx, 'skills', 'old'));
    skill(path.join(cx, 'skills', '.system', 'built-in')); skill(path.join(h, 'away', 'by-link')); link(path.join(h, 'away', 'by-link'), path.join(cx, 'skills', '.system', 'by-link'));   // no link is followed there
    skill(path.join(h, 'etc', 'skills', 'everyone'));
    fs.mkdirSync(path.join(h, 'repo', '.git'), { recursive: true }); skill(path.join(h, 'repo', '.agents', 'skills', 'top')); skill(path.join(h, 'repo', 'sub', '.codex', 'skills', 'low'));
    skill(path.join(h, 'repo', 'sub', '.agents', 'skills', 'agentic-works-topic')); for (const s of ['agentic-works-topic', 'agentic-works-items', 'agentic-works-mine']) skill(path.join(h, '.agents', 'skills', s));
    cached(cx, 'acme@market', 'one'); write(path.join(cx, 'config.toml'), on('acme@market'));
  });
  const rows = list({ dir: path.join(os.tmpdir(), 'codex-skills-' + n, 'repo', 'sub') }), H = path.join(os.tmpdir(), 'codex-skills-' + n), row = (name, source) => rows.find((x) => x.name === name && x.source === source);
  assert.deepStrictEqual(rows.map((x) => [x.name, x.source, x.group, x.label]).sort(byText), [
    ['acme:one', 'acme', 'acme', 'one'], ['agentic-works-items', 'agentic-works', 'agentic-works', 'items'], ['agentic-works-mine', 'yours', undefined, undefined],
    ['agentic-works-topic', 'agentic-works', 'agentic-works', 'topic'], ['agentic-works-topic', 'this folder', undefined, undefined], ['built-in', 'Codex', 'Codex', 'built-in'],
    ['everyone', 'this computer', undefined, undefined], ['low', 'this folder', undefined, undefined], ['mine', 'yours', undefined, undefined], ['old', 'yours', undefined, undefined], ['top', 'this repository', undefined, undefined]].sort(byText));
  assert.deepStrictEqual(row('mine', 'yours'), { name: 'mine', source: 'yours', description: 'About mine.', file: path.join(H, '.agents', 'skills', 'mine', 'SKILL.md'), files: ['SKILL.md', 'scripts/go.sh'] });
  assert.deepStrictEqual(row('acme:one', 'acme'), { name: 'acme:one', label: 'one', group: 'acme', source: 'acme', description: 'About one.', file: path.join(H, '.codex', 'plugins', 'cache', 'market', 'acme', '1.0.0', 'skills', 'one', 'SKILL.md'), files: ['SKILL.md'] });
});

// a chat is handed its pack whatever config.toml says (note 251), so a pack there is listed though it is off, under the
// pack's own name: Trivialpowers' plugin for Codex is called superpowers
test('the skill packs, on or off, each under its own name', () => {
  const packs = (put) => fresh(put)().map((x) => [x.name, x.group, x.label, x.pack]).sort(byText);
  const all = [['pstack:plan', 'pstack', 'plan', 'pstack, tstack'], ['superpowers:ask', 'trivialpowers', 'ask', 'trivialpowers']];
  const both = (cx) => { cached(cx, 'pstack@open-pstack', 'plan'); cached(cx, 'superpowers@superpowers-dev', 'ask'); cached(cx, 'acme@market', 'one'); };
  assert.deepStrictEqual(packs((h, cx) => { both(cx); write(path.join(cx, 'config.toml'), on('pstack@open-pstack', false) + on('superpowers@superpowers-dev', false) + on('acme@market', false)); }), all, 'off: the packs, and no other plugin');
  assert.deepStrictEqual(packs((h, cx) => { both(cx); write(path.join(cx, 'config.toml'), on('pstack@open-pstack') + on('superpowers@superpowers-dev')); }), all, 'on');
  assert.deepStrictEqual(packs((h, cx) => { both(cx); write(path.join(cx, 'config.toml'), 'model = "m"\n'); }), [], 'left in the cache and not installed: not listed');
  // by hand: a checkout's skills linked in, as Superpowers was installed for Codex before it had plugins
  assert.deepStrictEqual(packs((h) => { manifest(path.join(h, 'sp'), { name: 'superpowers' }); skill(path.join(h, 'sp', 'skills', 'ask')); link(path.join(h, 'sp', 'skills'), path.join(h, '.agents', 'skills', 'sp')); }), [['superpowers:ask', 'superpowers', 'ask', 'superpowers']]);
});

// the plugins of the ChatGPT account Codex is signed in with: it keeps them in its cache with a mark of their own; which
// are on is the account's to say, so config.toml's word on one counts for nothing
test('the ChatGPT account\'s plugins, together', () => {
  const list = fresh((h, cx) => {
    for (const [id, s] of [['pages@openai-curated-remote', 'deploy'], ['sites@openai-curated-remote', 'build'], ['ours@workspace', 'help']]) { cached(cx, id, s); const [name, market] = id.split('@'); write(path.join(cx, 'plugins', 'cache', market, name, '.codex-remote-plugin-install.json'), '{"schema_version":1,"remote_plugin_id":"p"}'); }
    cached(cx, 'unmarked@openai-curated-remote', 'u');
    write(path.join(cx, 'config.toml'), on('pages@openai-curated-remote', false) + on('sites@openai-curated-remote'));
  });
  assert.deepStrictEqual(list().map((x) => [x.name, x.label, x.source, x.group]).sort(byText), [['ours:help', 'help'], ['pages:deploy', 'deploy'], ['sites:build', 'build']].map((s) => [...s, 'ChatGPT', 'openai-plugins']));
});

test('what config.toml turns off as a whole, in each way it may be written', () => {
  const names = (toml) => fresh((h, cx) => {
    skill(path.join(h, '.agents', 'skills', 'mine')); skill(path.join(cx, 'skills', '.system', 'built-in')); cached(cx, 'acme@market', 'one'); cached(cx, 'pstack@open-pstack', 'plan');
    cached(cx, 'pages@remote', 'deploy'); write(path.join(cx, 'plugins', 'cache', 'remote', 'pages', '.codex-remote-plugin-install.json'), '{}');
    if (toml !== null) write(path.join(cx, 'config.toml'), toml);
  })().map((x) => x.name).sort().join(' ');
  const plugs = on('acme@market') + on('pstack@open-pstack');
  assert.strictEqual(names(plugs), 'acme:one built-in mine pages:deploy pstack:plan');
  assert.strictEqual(names(null), 'built-in mine pages:deploy', 'no config.toml');
  assert.strictEqual(names(plugs + '[skills.bundled]\nenabled = false\n'), 'acme:one mine pages:deploy pstack:plan');
  assert.strictEqual(names(plugs + '[features]\nother = true\nplugins = false   # all of them\n'), 'built-in mine');
  assert.strictEqual(names(plugs + '[features]\nplugins = true\n[other]\nplugins = false\nenabled = false\n'), 'acme:one built-in mine pages:deploy pstack:plan', 'the same keys of another table');
  assert.strictEqual(names(plugs + '[features]\nlist = ["other"]\nplugins = false\n'), 'built-in mine', 'a list is no table\'s header');
  // the header with spaces, quotes of the other kind, a comment, Windows' line ends; keys with dots, at the top or in a table
  const acmeOn = 'acme:one built-in mine pages:deploy', acmeOff = 'built-in mine pages:deploy';
  for (const t of ["[plugins.'acme@market']\nenabled = true\n", '  [ plugins . "acme@market" ] # on\n  enabled=true\n', '[plugins."acme@market"]\r\nenabled = true\r\n', 'plugins."acme@market".enabled = true\n', '[plugins]\n"acme@market".enabled = true\n'])
    for (const [text, want] of [[t, acmeOn], [t.replace('true', 'false'), acmeOff]]) assert.strictEqual(names(text), want, text);
  assert.strictEqual(names('[plugins."acme@market"]\n# enabled = false\n'), acmeOn, 'only a comment'); assert.strictEqual(names('[others."acme@market"]\nenabled = true\n'), acmeOff, 'another table');
  assert.strictEqual(names('skills.bundled.enabled = false\nfeatures.plugins = false\n'), 'mine');
  for (const t of ["[[skills.config]]\nname = 'mine' # off\nenabled = false\n[other.one]\nenabled = true\n", '[[ skills . config ]]\n"enabled" = false\n"name" = "mine"\n']) assert.strictEqual(names(t), 'built-in pages:deploy', t);
  assert.strictEqual(names('[others.config]\nname = "mine"\nenabled = false\n'), acmeOff, 'the same in another table');
  // words over several lines that look like settings are none, and one string that can't be read (an escape JSON has not)
  // takes nothing else with it
  for (const q of ['"""', "'''"]) assert.strictEqual(names(`say = ${q}\n[features]\nplugins = false\n${q}\n${plugs}more = ${q}\n[skills.bundled]\nenabled = false\n${q}\n`), names(plugs), q);
  assert.strictEqual(names('say = "\\U0001F600"\n' + plugs), names(plugs));
});

test('no Codex on this computer: null, not an empty list', () => {
  const h = path.join(os.tmpdir(), 'no-codex'); skill(path.join(h, '.agents', 'skills', 'mine'));
  assert.strictEqual(listCodexSkills({ home: h }), null);
  fs.mkdirSync(path.join(h, '.codex')); assert.deepStrictEqual(listCodexSkills({ home: h, system: '/nowhere' }).map((x) => x.name), ['mine'], 'its home there, under the user\'s by default');
});

test('where it looks when it isn\'t told: the user\'s home, CODEX_HOME, and the computer\'s folder', (t) => {
  const h = path.join(os.tmpdir(), 'defaults'), cx = path.join(h, 'moved'), was = process.env.CODEX_HOME;
  skill(path.join(h, '.agents', 'skills', 'mine')); skill(path.join(h, '.codex', 'skills', 'left')); skill(path.join(cx, 'skills', 'moved-one'));
  t.mock.method(os, 'homedir', () => h); const read = t.mock.method(fs, 'readdirSync'), names = () => listCodexSkills().map((x) => x.name).filter((x) => ['mine', 'left', 'moved-one'].includes(x));
  try {
    delete process.env.CODEX_HOME; assert.deepStrictEqual(names(), ['left', 'mine']);
    process.env.CODEX_HOME = cx; assert.deepStrictEqual(names(), ['moved-one', 'mine']);
  } finally { if (was === undefined) delete process.env.CODEX_HOME; else process.env.CODEX_HOME = was; }
  assert.ok(read.mock.calls.some((c) => c.arguments[0] === path.join('/etc', 'codex', 'skills')));
});

// links back to the folder they are in, ten of them, would be a million folders to read; the skills folder itself is a link here
test('a folder is looked through once, whatever leads to it', (t) => {
  const at = path.join(os.tmpdir(), 'once'), list = fresh((h) => { skill(path.join(at, 'mine')); link(at, path.join(h, '.agents', 'skills')); for (const n of ['round', 'again']) link(at, path.join(at, n)); });
  const read = t.mock.method(fs, 'readdirSync');
  assert.deepStrictEqual(list().map((x) => x.name), ['mine']);
  assert.strictEqual(read.mock.calls.filter((c) => fs.existsSync(c.arguments[0]) && fs.realpathSync(c.arguments[0]) === fs.realpathSync(at)).length, 1);
});

// ---- the same home, asked of the bundled Codex
const skip = !sdkCodex() ? 'the bundled codex program is not installed (node_modules/@openai/codex-<platform>)'
  : spawnSync('unshare', ['-rn', 'true'], { stdio: 'ignore' }).status !== 0 ? 'no network namespace of its own can be made here (`unshare -rn`)' : false;

/** What `codex app-server` answers to skills/list for the folders `cwds`, with `home` its user's home. */
function askCodex(home, cwds) {
  return new Promise((resolve, reject) => {
    const p = spawn('unshare', ['-rn', sdkCodex(), 'app-server'], { cwd: home, env: { PATH: process.env.PATH, HOME: home, CODEX_HOME: path.join(home, '.codex') }, stdio: ['pipe', 'pipe', 'pipe'] });
    const say = (o) => p.stdin.write(JSON.stringify(o) + '\n');
    let out = '', err = '', answer = null;
    const timer = setTimeout(() => p.kill('SIGKILL'), 60000);
    p.on('error', reject); p.stderr.on('data', (d) => { err += d; });
    p.stdout.on('data', (d) => {
      out += d;
      for (let i; (i = out.indexOf('\n')) >= 0; out = out.slice(i + 1)) {
        let m; try { m = JSON.parse(out.slice(0, i)); } catch (_) { continue; }
        if (m.id === 1) { say({ method: 'initialized' }); say({ id: 2, method: 'skills/list', params: { cwds, forceReload: true } }); }
        if (m.id === 2) { answer = m; p.kill('SIGTERM'); }
      }
    });
    p.on('close', () => { clearTimeout(timer); if (answer && answer.result) resolve(answer.result.data); else reject(new Error(`no list: ${JSON.stringify(answer && answer.error)}\n${err.slice(-2000)}`)); });
    say({ id: 1, method: 'initialize', params: { clientInfo: { name: 'test', title: 'test', version: '1' } } });
  });
}

test('the bundled Codex lists the same', { skip }, async () => {
  const cache = path.join(os.homedir(), '.cache'); fs.mkdirSync(cache, { recursive: true });
  const root = fs.realpathSync(fs.mkdtempSync(path.join(cache, 'codex-skills-test-')));   // Codex refuses a home under /tmp
  try {
    const b = build(root), answers = await askCodex(b.home, b.here.map((x) => x[0]));
    b.here.forEach(([dir, more], i) => {
      const theirs = answers[i].skills.filter((x) => x.enabled), names = (l) => l.map((x) => [x.name, x.path]).sort(byText);
      assert.strictEqual(answers[i].cwd, dir);
      assert.deepStrictEqual(names(theirs.filter((x) => x.scope !== 'system')), [...b.want, ...more].sort(byText), 'what this file says of Codex, in ' + dir);
      assert.ok(theirs.some((x) => x.scope === 'system'), 'it has built-in ones');
      assert.deepStrictEqual(said(listCodexSkills({ dir, ...b })), names(theirs), 'and what is read from the files, its built-in ones too, in ' + dir);
    });
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});
