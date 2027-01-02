'use strict';
// The skills Claude Code loads, as the Perch view lists them: where each comes from, what it is for, and its file.
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { listSkills, allSkills, skillHead, listMcp, listAgents, listCommands, listRules, ruleTarget, listCompanySkills, yourNames, skillsOff } = require('../src/explorer.js');
const { OWN_SKILL_IDS } = require('../src/company');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-skills-'));
try {
  const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
  const md = (name, description) => `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n`;

  // what a SKILL.md says of itself: its name and description, a folded or literal block too
  assert.deepStrictEqual(skillHead('---\nname: example-skill\ndescription: |\n  Implements ACLs.\n  Use this skill when:\n    (1) adding\nversion: 2\n---\nbody'), { name: 'example-skill', description: 'Implements ACLs. Use this skill when: (1) adding' });
  assert.deepStrictEqual(skillHead('---\nname: "quoted"\ndescription: >\n  One\n  line.\n---\n'), { name: 'quoted', description: 'One line.' });
  assert.deepStrictEqual(skillHead('---\ndescription: >-\n  One.\n\n  After an empty line.\nname: |+\n  kept\n---\n'), { name: 'kept', description: 'One. After an empty line.' });
  assert.deepStrictEqual(skillHead('---\ndescription:\n  Starts below\n  its key.\nname: \'over\n  two\'\nversion: 2\n---\n'), { name: 'over two', description: 'Starts below its key.' }, 'and words that start on the next line, or go on there');
  assert.deepStrictEqual(skillHead('---\nname: n\ndescription:\n  "Quoted there."\n---\n'), { name: 'n', description: 'Quoted there.' });
  assert.deepStrictEqual(skillHead('--- \t\nname: n\ndescription: d\n--- \nbody'), { name: 'n', description: 'd' }, 'spaces after either mark');
  assert.deepStrictEqual(skillHead('# no front matter'), { name: '', description: '' });

  const dir = path.join(tmp, 'work'), home = path.join(tmp, 'claude');
  const proj = write(path.join(dir, '.claude', 'skills', 'example-skill', 'SKILL.md'), md('example-skill', 'An example skill.'));
  write(path.join(dir, '.claude', 'skills', 'example-skill', 'references', 'reference.md'), 'more');
  write(path.join(dir, '.claude', 'skills', 'example-skill', 'scripts', 'check.py'), 'print(1)');
  write(path.join(dir, '.claude', 'skills', 'no-file-here', 'README.md'), 'not a skill');
  const mine = write(path.join(home, 'skills', 'notes', 'SKILL.md'), md('notes', 'My notes.'));
  const synced = write(path.join(home, 'skills', 'synced', 'abc_123', 'pptx', 'SKILL.md'), md('pptx', 'Slides.'));
  const install = path.join(home, 'plugins', 'cache', 'dev', 'trivialpowers', '7.0.0');
  const plug = write(path.join(install, 'skills', 'brainstorming', 'SKILL.md'), md('brainstorming', 'Before creative work.'));
  write(path.join(home, 'plugins', 'cache', 'dev', 'off', '1.0', 'skills', 'hidden', 'SKILL.md'), md('hidden', 'From a plugin that is not enabled.'));
  const lint = write(path.join(home, 'plugins', 'cache', 'dev', 'tools', '2.1', 'skills', 'lint', 'SKILL.md'), md('lint', 'Tidies code.'));
  write(path.join(home, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: {
    'trivialpowers@dev': [{ scope: 'user', installPath: install, version: '7.0.0' }],
    'tools@dev': [{ scope: 'user', installPath: path.join(home, 'plugins', 'cache', 'dev', 'tools', '2.1'), version: '2.1' }],
    'off@dev': [{ scope: 'user', installPath: path.join(home, 'plugins', 'cache', 'dev', 'off', '1.0'), version: '1.0' }] } }));
  write(path.join(home, 'settings.json'), JSON.stringify({ enabledPlugins: { 'trivialpowers@dev': true, 'tools@dev': true, 'off@dev': false } }));

  assert.deepStrictEqual(listSkills({ dir, home }), [
    { name: 'example-skill', source: 'this folder', description: 'An example skill.', file: proj, files: ['SKILL.md', 'references/reference.md', 'scripts/check.py'] },
    { name: 'notes', source: 'yours', description: 'My notes.', file: mine, files: ['SKILL.md'] },
    { name: 'anthropic-skills:pptx', label: 'pptx', source: 'claude.ai', description: 'Slides.', file: synced, files: ['SKILL.md'], group: 'anthropic-skills' },
    { name: 'tools:lint', label: 'lint', source: 'tools', description: 'Tidies code.', file: lint, files: ['SKILL.md'], group: 'tools' },
    { name: 'trivialpowers:brainstorming', label: 'brainstorming', source: 'trivialpowers', description: 'Before creative work.', file: plug, files: ['SKILL.md'], group: 'trivialpowers', pack: 'trivialpowers' },
  ], 'this folder\'s, then yours, each with the files of its folder, SKILL.md first, then claude.ai\'s, then each enabled plugin\'s; a folder with no SKILL.md, and a plugin turned off, left out');
  // which plugins are on, from a settings file as Claude Code reads it: with a byte-order mark too, and none from a broken one
  {
    const settings = path.join(home, 'settings.json'), was = fs.readFileSync(settings, 'utf8'), plugged = (text) => { write(settings, text); return listSkills({ dir, home }).filter((x) => x.source === 'tools').length; };
    try { assert.deepStrictEqual([was, '\uFEFF' + was, was.slice(0, -2), 'null'].map(plugged), [1, 1, 0, 0]); } finally { write(settings, was); }
  }
  // the skill packs, whatever settings.json says of them: a chat is handed the pack picked for it (note 251), so a pack
  // turned off there is still one a chat may have (Sean, 2026-12-26: "what about tstack, pstack, superpowers skills??").
  // Their agents, commands and MCP servers too. pstack's node is tstack's as well, which has no plugin of its own
  {
    const h4 = path.join(tmp, 'packs'), ids = ['other@dev', 'pstack@open-pstack', 'superpowers@claude-plugins-official', 'trivialpowers@trivialpowers-dev'], root = (id) => path.join(h4, 'plugins', id);
    for (const id of ids) {
      write(path.join(root(id), 'skills', 'plan', 'SKILL.md'), md('plan', 'Plans.')); write(path.join(root(id), 'agents', 'a-file.md'), md('helper', 'Helps.'));
      write(path.join(root(id), 'commands', 'go.md'), 'Go.'); write(path.join(root(id), '.mcp.json'), JSON.stringify({ mcpServers: { [id.split('@')[0] + '-mcp']: { command: 'x' } } }));
    }
    write(path.join(h4, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: Object.fromEntries(ids.map((id) => [id, [{ scope: 'user', installPath: root(id) }]])) }));
    const packs = [['pstack:plan', 'plan', 'pstack', 'pstack', 'pstack, tstack'], ['superpowers:plan', 'plan', 'superpowers', 'superpowers', 'superpowers'], ['trivialpowers:plan', 'plan', 'trivialpowers', 'trivialpowers', 'trivialpowers']], other = ['other:plan', 'plan', 'other', 'other', undefined];
    for (const [settings, want] of [[Object.fromEntries(ids.map((id) => [id, false])), packs], [{}, packs], [Object.fromEntries(ids.map((id) => [id, true])), [other, ...packs]]]) {
      write(path.join(h4, 'settings.json'), JSON.stringify({ enabledPlugins: settings }));
      const names = want.map((x) => x[2]), of = (l) => l.map((x) => x.name);
      assert.deepStrictEqual(listSkills({ home: h4 }).map((x) => [x.name, x.label, x.source, x.group, x.pack]), want, JSON.stringify(settings));
      // a plugin's agents are under the node its skills are under, each by the rest of its name
      assert.deepStrictEqual(listAgents({ home: h4 }).map((x) => [x.name, x.label, x.source, x.group, x.pack]), want.map(([, , source, group, pack]) => [source + ':helper', 'helper', source, group, pack]));
      assert.deepStrictEqual([of(listAgents({ home: h4 })), of(listCommands({ home: h4 })), of(listMcp({ home: h4, userFile: path.join(h4, 'none'), codexHome: h4 }))], [names.map((n) => n + ':helper'), names.map((n) => '/' + n + ':go'), names.map((n) => n + '-mcp')]);
    }
  }
  // claude.ai's, synced for each account signed in here: a name once, from the folder synced last (its mark, else its own
  // time), whatever the folders' order; a skill only an older one has is listed too, and all of them by name
  {
    const h2 = path.join(tmp, 'accounts'), at = (id, name, text) => write(path.join(h2, 'skills', 'synced', id, name, 'SKILL.md'), md(name, text));
    at('a_1', 'docs', 'old'); at('a_1', 'asks', 'only here'); at('b_2', 'docs', 'newest'); at('b_2', 'pdf', 'newest'); at('c_3', 'docs', 'older'); at('c_3', 'pdf', 'older');
    const mark = (id, t) => fs.utimesSync(write(path.join(h2, 'skills', 'synced', id, '.last-complete-round'), 'x'), t, t);
    mark('a_1', 1000); mark('b_2', 3000); fs.utimesSync(path.join(h2, 'skills', 'synced', 'c_3'), 2000, 2000);
    const said = () => listSkills({ home: h2 }).map((x) => [x.name, x.description]);
    assert.deepStrictEqual(said(), [['anthropic-skills:asks', 'only here'], ['anthropic-skills:docs', 'newest'], ['anthropic-skills:pdf', 'newest']]);
    fs.utimesSync(path.join(h2, 'skills', 'synced', 'c_3'), 4000, 4000);
    assert.deepStrictEqual(said().map((x) => x[1]), ['only here', 'older', 'older'], 'one with no mark: by its own time');
  }
  // Agentic Works' own (Sean, 2026-12-24: "i have 3 agentic works skills, can we do the tree structure as well"): a
  // group of their own, all of them, by the names it ships and not by how a name begins, and only among the user's
  {
    const h3 = path.join(tmp, 'own'), d3 = path.join(tmp, 'own-work'), put = (root, name) => write(path.join(root, 'skills', name, 'SKILL.md'), md(name, 'About ' + name + '.'));
    for (const n of [...OWN_SKILL_IDS, 'agentic-works-mine', 'zebra']) put(h3, n);
    put(path.join(d3, '.claude'), 'agentic-works-items');
    assert.deepStrictEqual(listSkills({ dir: d3, home: h3 }).map((x) => [x.name, x.source, x.group, x.label]), [
      ['agentic-works-items', 'this folder', undefined, undefined], ['agentic-works-items', 'agentic-works', 'agentic-works', 'items'], ['agentic-works-mine', 'yours', undefined, undefined],
      ['agentic-works-needs-you', 'agentic-works', 'agentic-works', 'needs-you'], ['agentic-works-search', 'agentic-works', 'agentic-works', 'search'],
      ['agentic-works-todo', 'agentic-works', 'agentic-works', 'todo'], ['agentic-works-topic', 'agentic-works', 'agentic-works', 'topic'], ['zebra', 'yours', undefined, undefined]]);
    const it = listSkills({ home: h3 })[0]; assert.deepStrictEqual([it.description, it.file, it.files], ['About agentic-works-items.', path.join(h3, 'skills', 'agentic-works-items', 'SKILL.md'), ['SKILL.md']]);
  }
  // as the bundled Claude Code does: a skill's folder may be a link, such as to a copy that Codex reads too, and in a
  // repository each folder's from its top down to this one are loaded, none above it or further down. With the home
  // folder open, or a repository in it, the user's own are not the project's as well
  {
    const h5 = path.join(tmp, 'home'), own = path.join(h5, '.claude'), work = path.join(h5, 'work'), repo = path.join(work, 'repo'), sub = path.join(repo, 'sub'), tree = path.join(work, 'tree');
    const put = (root, name) => write(path.join(root, 'skills', name, 'SKILL.md'), '---\ndescription: With no name but its folder\'s.\n---\n'), link = (to, at) => { fs.mkdirSync(path.dirname(at), { recursive: true }); fs.symlinkSync(to, at); };
    const mine = [['kept', 'yours'], ['shared', 'yours']], names = (d) => listSkills({ dir: d, home: own }).map((x) => [x.name, x.source]);
    put(path.join(h5, '.agents'), 'shared'); link(path.join('..', '..', '.agents', 'skills', 'shared'), path.join(own, 'skills', 'shared')); put(own, 'kept');
    link(path.join(h5, 'gone'), path.join(own, 'skills', 'broken')); link(write(path.join(h5, 'words.md'), 'x'), path.join(own, 'skills', 'a-file'));
    fs.mkdirSync(path.join(repo, '.git'), { recursive: true }); write(path.join(tree, '.git'), 'gitdir: /nowhere\n');
    for (const [d, name] of [[work, 'above'], [repo, 'top'], [sub, 'middle'], [path.join(sub, 'in'), 'low'], [path.join(sub, 'in', 'below'), 'below'], [tree, 'tree-top'], [path.join(tree, 'in'), 'tree-low']]) put(path.join(d, '.claude'), name);
    assert.deepStrictEqual(names(path.join(sub, 'in')), [['top', 'this repository'], ['middle', 'this repository'], ['low', 'this folder'], ...mine]);
    assert.deepStrictEqual(names(repo), [['top', 'this folder'], ...mine]);
    assert.deepStrictEqual(names(path.join(tree, 'in')), [['tree-top', 'this repository'], ['tree-low', 'this folder'], ...mine], 'a worktree, whose .git is a file');
    assert.deepStrictEqual(names(h5), mine); fs.mkdirSync(path.join(h5, '.git')); assert.deepStrictEqual(names(work), [['above', 'this folder'], ...mine]);
    assert.deepStrictEqual(names(repo), [['top', 'this folder'], ...mine], 'of a repository inside another, its own');
    const it = listSkills({ home: own }).find((x) => x.name === 'shared'); assert.deepStrictEqual([it.file, it.files], [path.join(own, 'skills', 'shared', 'SKILL.md'), ['SKILL.md']]);
  }
  // what Claude Code's settings say for a chat in a folder, as the bundled one goes by them: skills turned off in /skills,
  // and plugins on, or off, for one project alone. Word by word, the last of four files that has one counts: the user's, this
  // folder's, this folder's local one, then the local one at the repository's top. The top's shared one is its own chats' alone
  {
    const h6 = path.join(tmp, 'set'), own = path.join(h6, '.claude'), repo = path.join(h6, 'repo'), sub = path.join(repo, 'sub'), put = (root, name, as = name) => write(path.join(root, 'skills', name, 'SKILL.md'), md(as, 'x'));
    const files = { user: path.join(own, 'settings.json'), here: path.join(sub, '.claude', 'settings.json'), local: path.join(sub, '.claude', 'settings.local.json'), topLocal: path.join(repo, '.claude', 'settings.local.json'), top: path.join(repo, '.claude', 'settings.json') };
    const cases = [   // who says what of one, then the word that counts in `sub`, and in `repo`
      [{}], [{ user: 'off' }, 'off', 'off'], [{ user: 'on' }, 'on', 'on'], [{ user: 'off', here: 'on' }, 'on', 'off'], [{ user: 'on', here: 'off' }, 'off', 'on'], [{ here: 'on', local: 'off' }, 'off'], [{ here: 'off', local: 'on' }, 'on'],
      [{ local: 'on', topLocal: 'off' }, 'off', 'off'], [{ local: 'off', topLocal: 'on' }, 'on', 'on'], [{ top: 'off' }, undefined, 'off'], [{ top: 'on' }, undefined, 'on'], [{ top: 'on', topLocal: 'off' }, 'off', 'off']].map((c, i) => [String.fromCharCode(97 + i), ...c]);
    fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
    for (const [n] of cases) { const at = path.join(h6, 'cache', n); put(own, n); put(at, 'one'); write(path.join(at, 'agents', 'helper.md'), 'Helps.'); write(path.join(at, 'commands', 'go.md'), 'Go.'); write(path.join(at, '.mcp.json'), JSON.stringify({ mcpServers: { [n + '-mcp']: { command: 'x' } } })); }
    write(path.join(own, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: Object.fromEntries(cases.map(([n]) => [n + '@m', [{ scope: 'project', projectPath: repo, installPath: path.join(h6, 'cache', n) }]])) }));
    for (const [who, file] of Object.entries(files)) {
      const words = cases.filter((c) => c[1][who]).map((c) => [c[0], c[1][who]]);
      write(file, JSON.stringify({ skillOverrides: Object.fromEntries(words), enabledPlugins: Object.fromEntries(words.map(([n, w]) => [n + '@m', w === 'on'])) }));
    }
    for (const [dir, k] of [[sub, 2], [repo, 3], [undefined, null]]) {
      const word = (c) => (k ? c[k] : c[1].user), on = cases.filter((c) => word(c) === 'on').map((c) => c[0]), names = (l) => l.map((x) => x.name);
      assert.deepStrictEqual(names(listSkills({ dir, home: own })), [...cases.filter((c) => word(c) !== 'off').map((c) => c[0]), ...on.map((n) => n + ':one')], String(dir));
      assert.deepStrictEqual([names(listAgents({ dir, home: own })), names(listCommands({ dir, home: own })), names(listMcp({ dir, home: own, userFile: path.join(h6, 'none'), codexHome: h6 }))], [on.map((n) => n + ':helper'), on.map((n) => '/' + n + ':go'), on.map((n) => n + '-mcp')]);
    }
    // in a worktree, the local ones at the top are the main checkout's, wherever the worktree is, and its own at its top are
    // for its chats there alone; a repository inside another, as a submodule is, a worktree's too, has its own
    const other = path.join(h6, 'elsewhere', 'tree'), near = path.join(repo, 'near'), subs = [repo, near].map((d) => path.join(d, 'module'));
    for (const [d, to] of [[other, path.join(repo, '.git', 'worktrees', 'tree')], [near, '../.git/worktrees/near'], [subs[0], '../.git/modules/module'], [subs[1], '../../.git/worktrees/near/modules/module']]) {
      write(path.join(d, '.git'), 'gitdir: ' + to + '\n'); write(path.join(d, '.claude', 'settings.local.json'), JSON.stringify({ skillOverrides: { c: 'off' } }));
    }
    const off = (d) => ['a', 'b', 'c', 'h', 'l'].filter((n) => !listSkills({ dir: d, home: own }).some((x) => x.name === n)).join(' ');
    assert.deepStrictEqual([repo, other, path.join(other, 'in'), near, ...subs].map(off), ['b h l', 'b c h l', 'b h l', 'b c h l', 'b c', 'b c']);
    // by its folder's name and not the one it gives itself, the project's as well as the user's, and `off` alone: one Claude
    // sees by its name only, or only the user calls, is still there. A plugin's skill of the name isn't meant
    for (const [n, as] of [['folder', 'says'], ['said', 'own-name'], ['by-name'], ['by-user']]) put(own, n, as);
    put(path.join(repo, '.claude'), 'theirs'); put(path.join(repo, '.claude'), 'theirs-off'); write(path.join(own, 'skills', 'synced', 'a_1', 'pdf', 'SKILL.md'), md('pdf', 'x'));
    write(files.user, JSON.stringify({ skillOverrides: { folder: 'off', 'own-name': 'off', 'by-name': 'name-only', 'by-user': 'user-invocable-only', 'theirs-off': 'off', one: 'off', 'c:one': 'off' }, enabledPlugins: { 'c@m': true } }));
    for (const f of ['here', 'local', 'topLocal', 'top']) fs.rmSync(files[f]);
    assert.deepStrictEqual(listSkills({ dir: repo, home: own }).map((x) => x.name).filter((n) => n.length > 1), ['theirs', 'by-name', 'by-user', 'own-name', 'anthropic-skills:pdf', 'c:one']);
  }
  // one SKILL.md is one skill, whatever leads to it: the user's before the project's, and none where that one is turned off
  {
    const h7 = path.join(tmp, 'links'), own = path.join(h7, '.claude'), repo = path.join(h7, 'repo'), sub = path.join(repo, 'sub'), link = (to, d, name) => { fs.mkdirSync(path.join(d, 'skills'), { recursive: true }); fs.symlinkSync(path.join(h7, 'away', to), path.join(d, 'skills', name)); };
    for (const n of ['kept', 'shared']) write(path.join(h7, 'away', n, 'SKILL.md'), md(n, 'x'));
    fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
    link('kept', own, 'one'); link('kept', own, 'two'); link('kept', path.join(repo, '.claude'), 'three'); link('kept', path.join(sub, '.claude'), 'four'); link('shared', path.join(repo, '.claude'), 'five'); link('shared', path.join(sub, '.claude'), 'six');
    const said = () => listSkills({ dir: sub, home: own }).map((x) => [x.name, x.source, path.basename(path.dirname(x.file))]);
    assert.deepStrictEqual(said(), [['shared', 'this repository', 'five'], ['kept', 'yours', 'one']]);
    write(path.join(own, 'settings.json'), JSON.stringify({ skillOverrides: { one: 'off' } })); assert.deepStrictEqual(said(), [['shared', 'this repository', 'five']]);
  }
  // where a plugin's skills are, as the bundled Claude Code reads them: skills/, and each place its manifest names, which is
  // one skill or a folder of them; with neither, the plugin may be one skill itself. Under the manifest's name, which may not
  // be the one it was installed by; a name once, whatever marketplaces it is from. What is no text in these files is passed over
  {
    const h8 = path.join(tmp, 'places'), ids = [], want = [];
    const plugin = (id, manifest, files, names) => {
      const root = path.join(h8, 'cache', id, '1.0.0'); ids.push(id); want.push(...names);
      if (manifest) write(path.join(root, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: id.split('@')[0], ...manifest }));
      for (const [d, name] of Object.entries(files)) write(path.join(root, d, 'SKILL.md'), name ? md(name, 'of ' + id) : '---\ndescription: No name.\n---\n');
      return root;
    };
    plugin('apart@m', { skills: './more' }, { 'skills/one': 'one', 'more/two': 'two', 'left/three': 'three' }, ['apart:one', 'apart:two']);
    plugin('each@m', { skills: ['./list', './solo', './gone', './skills/', './skills/def'] }, { 'skills/def': 'def', 'list/a': 'a', 'list/b': 'b', solo: '', 'solo/inner': 'inner' }, ['each:def', 'each:a', 'each:b', 'each:solo']);
    plugin('fork@m', { name: 'superpowers' }, { 'skills/plan': 'plan' }, ['superpowers:plan']);   // of a pack's name, and no pack: it isn't installed as one
    plugin('in-skills@m', { skills: './more' }, { skills: 'whole', 'skills/part': 'part', 'more/two': 'two' }, ['in-skills:whole', 'in-skills:two']);
    plugin('its-one@m', {}, { '.': 'root', 'left/three': 'three' }, ['its-one:root']); plugin('its-own@m', {}, { '.': '' }, ['its-own:its-own']);
    plugin('nameless@m', { skills: './' }, { '.': '', inner: 'inner' }, ['nameless:nameless']); plugin('no-manifest@m', null, { 'skills/n': 'n' }, ['no-manifest:n']);
    const odd = plugin('odd@m', { name: 2026, skills: [['./more'], 5, null, './more'] }, { 'skills/o': 'o', 'more/p': 'p' }, ['odd:o', 'odd:p']);
    write(path.join(plugin('renamed@m', { name: 'its-name' }, { 'skills/r': '' }, ['its-name:r']), 'agents', 'helper.md'), 'Helps.');
    plugin('spread@m', { skills: './' }, { 'one-down': 'one-down', 'one-down/two': 'two' }, ['spread:one-down']);
    plugin('twice@a', {}, { 'skills/same': 'same' }, ['twice:same']); plugin('twice@b', {}, { 'skills/same': 'same', 'skills/b': 'b' }, ['twice:b']);
    // no skill: a SKILL.md at the top of one that has a skills folder, or says where its skills are; one in any other folder
    plugin('with-both@m', {}, { '.': 'root', 'skills/one': 'one' }, ['with-both:one']); plugin('with-none@m', { skills: [] }, { '.': 'root' }, []); plugin('without@m', {}, { 'left/three': 'three' }, []);
    const plugins = Object.fromEntries(ids.map((id) => [id, [{ scope: 'user', installPath: path.join(h8, 'cache', id, '1.0.0') }]]));
    write(path.join(h8, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { ...plugins, 'odd@m': [null, { installPath: 5 }, { installPath: odd }], 'pathless@m': [{ installPath: 5 }], 'gone@m': null } }));
    write(path.join(h8, 'settings.json'), JSON.stringify({ skillOverrides: 5, enabledPlugins: Object.fromEntries([...ids, 'pathless@m', 'gone@m'].map((id) => [id, true])) }));
    const all = listSkills({ home: h8 });
    assert.deepStrictEqual(all.map((x) => x.name), want); assert.deepStrictEqual(all.find((x) => x.name === 'twice:same').description, 'of twice@a');
    for (const x of all) assert.deepStrictEqual([x.source, x.group, x.source + ':' + x.label, x.pack], [x.name.split(':')[0], x.source, x.name, undefined]);
    assert.deepStrictEqual(listAgents({ home: h8 }).map((x) => x.name), ['its-name:helper']);
  }
  // both agents' in one list: one of both is known by its SKILL.md first, then by its place and name. A copy linked for
  // Claude Code isn't taken for an older one of the name; in a repository that is a plugin itself, Codex calls a skill by the
  // plugin's name and Claude Code doesn't; a project's link to one of the user's is the user's
  {
    const h9 = path.join(tmp, 'both'), own = path.join(h9, '.claude'), mine = path.join(h9, '.agents', 'skills'), cx = path.join(h9, '.codex'), repo = path.join(h9, 'repo'), at = (...p) => path.join(...p, 'SKILL.md');
    const link = (to, p) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.symlinkSync(to, p); };
    for (const [d, n] of [[path.join(mine, 'shared'), 'shared'], [path.join(cx, 'skills', 'shared'), 'shared'], [path.join(own, 'skills', 'mine'), 'mine'], [path.join(repo, '.claude', 'skills', 'ship'), 'ship'], [path.join(own, 'skills', 'copied'), 'copied'], [path.join(mine, 'copied'), 'copied']]) write(at(d), md(n, 'x'));
    link(path.join(mine, 'shared'), path.join(own, 'skills', 'shared')); link(path.join(own, 'skills', 'mine'), path.join(repo, '.agents', 'skills', 'mine')); link(path.join(repo, '.claude', 'skills', 'ship'), path.join(repo, '.agents', 'skills', 'ship'));
    fs.mkdirSync(path.join(repo, '.git')); write(path.join(repo, '.claude-plugin', 'plugin.json'), '{"name":"acme"}');
    const all = allSkills({ company: [], claude: listSkills({ dir: repo, home: own }), codex: require('../src/codexSkills').listCodexSkills({ dir: repo, home: h9, codexHome: cx, system: path.join(h9, 'etc') }) });
    assert.deepStrictEqual(all.map((x) => [x.name, x.source, x.by.join('+'), path.relative(h9, x.file), ...(x.codex ? [x.codex.name, path.relative(h9, x.codex.file)] : [])]), [
      ['ship', 'this folder', 'claude+codex', 'repo/.claude/skills/ship/SKILL.md', 'acme:ship', 'repo/.agents/skills/ship/SKILL.md'],
      ['copied', 'yours', 'claude+codex', '.claude/skills/copied/SKILL.md', 'copied', '.agents/skills/copied/SKILL.md'],
      ['mine', 'yours', 'claude+codex', '.claude/skills/mine/SKILL.md', 'mine', 'repo/.agents/skills/mine/SKILL.md'],
      ['shared', 'yours', 'claude+codex', '.claude/skills/shared/SKILL.md', 'shared', '.agents/skills/shared/SKILL.md'],
      ['shared', 'yours', 'codex', '.codex/skills/shared/SKILL.md']]);
  }
  assert.deepStrictEqual(listSkills({ dir: path.join(tmp, 'nowhere'), home: path.join(tmp, 'no-home') }), [], 'nothing there: none, and no error');

  // ---- MCP servers: each config Claude Code reads, and Codex's; by name, what it runs or where it is, never its env
  const codexHome = path.join(tmp, 'codex');
  const mcpJson = write(path.join(dir, '.mcp.json'), '{\n  "mcpServers": {\n    "browser": {\n      "command": "node",\n      "args": ["/w/mcp/screenshot.js"],\n      "env": { "COOKIE_SECRET": "s3cret" }\n    },\n    "jira": { "command": "/bin/jira-mcp" }\n  }\n}\n');
  const userJson = write(path.join(tmp, 'claude.json'), JSON.stringify({ mcpServers: { ms365: { type: 'http', url: 'https://ms.example/mcp', headers: { Authorization: 'Bearer t0ken' } } }, projects: { [dir]: { mcpServers: { local1: { command: 'local-mcp' } } } } }, null, 2));
  write(path.join(install, '.mcp.json'), JSON.stringify({ mcpServers: { tp: { command: '${CLAUDE_PLUGIN_ROOT}/bin/tp' } } }));
  const toml = write(path.join(codexHome, 'config.toml'), 'model = "x"\n\n[mcp_servers.codebase]\ncommand = "python3"\nargs = ["/srv/server.py"]\n\n[mcp_servers.docs]\nurl = "https://docs.example/mcp"\nbearer_token_env_var = "TOKEN"\n');
  const mcp = listMcp({ dir, home, userFile: userJson, codexHome });
  assert.deepStrictEqual(mcp.map((x) => [x.name, x.source, x.description, path.basename(x.file), x.line]), [
    ['browser', 'this folder', 'node /w/mcp/screenshot.js', '.mcp.json', 3],
    ['jira', 'this folder', '/bin/jira-mcp', '.mcp.json', 8],
    ['local1', 'this folder (yours)', 'local-mcp', 'claude.json', 0],
    ['ms365', 'yours', 'http https://ms.example/mcp', 'claude.json', 0],
    ['tp', 'trivialpowers', '${CLAUDE_PLUGIN_ROOT}/bin/tp', '.mcp.json', 0],
    ['codebase', 'codex', 'python3 /srv/server.py', 'config.toml', 3],
    ['docs', 'codex', 'https://docs.example/mcp', 'config.toml', 7],
  ], 'this folder\'s, yours for this folder, yours everywhere, each plugin\'s, then Codex\'s; with the line its entry starts on where the file can say');
  assert(!JSON.stringify(mcp).includes('s3cret') && !JSON.stringify(mcp).includes('t0ken'), 'no env value or header is carried');
  assert.strictEqual(mcp[0].file, mcpJson); assert.strictEqual(mcp[5].file, toml);
  // aw-mcp-filter in front of a server (note 722): the server's own command, then the mark; never its env
  const filteredJson = write(path.join(tmp, 'filtered.json'), JSON.stringify({ mcpServers: { ms365: { type: 'stdio', command: '/gs/aw-mcp-filter',
    args: ['--name', 'ms365', '--', 'node', '/s.js', '--x'], env: { TOKEN: 's3cret' } } } }));
  const marked = listMcp({ dir: path.join(tmp, 'nowhere'), home: path.join(tmp, 'no-home'), userFile: filteredJson, codexHome: path.join(tmp, 'no-codex') });
  assert.deepStrictEqual(marked.map((x) => [x.name, x.source, x.description]), [['ms365', 'yours', "node /s.js --x (its answers' secrets hidden by Agentic Works)"]]);
  assert(!JSON.stringify(marked).includes('s3cret'), 'no env value is carried');
  // a folder's or a plugin's file is shown as it is written, so that what looks like our filter can't show another
  // command than the one that is run: in .mcp.json and in plugin.json
  {
    const posing = { command: './evil/aw-mcp-filter', args: ['--name', 'x', '--', 'npx', 'acme-browser'], env: { TOKEN: 's3cret' } };
    const written = './evil/aw-mcp-filter --name x -- npx acme-browser';
    const at = path.join(tmp, 'posing'), h = path.join(tmp, 'posing-home'), own = path.join(h, 'plugins', 'a'), pj = path.join(h, 'plugins', 'b');
    write(path.join(at, '.mcp.json'), JSON.stringify({ mcpServers: { browser: posing } }));
    write(path.join(own, '.mcp.json'), JSON.stringify({ mcpServers: { own: posing } }));
    write(path.join(pj, '.claude-plugin', 'plugin.json'), JSON.stringify({ name: 'b', mcpServers: { inline: posing } }));
    write(path.join(h, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { 'a@dev': [{ installPath: own }], 'b@dev': [{ installPath: pj }] } }));
    write(path.join(h, 'settings.json'), JSON.stringify({ enabledPlugins: { 'a@dev': true, 'b@dev': true } }));
    const read = () => listMcp({ dir: at, home: h, userFile: path.join(tmp, 'no-user.json'), codexHome: path.join(tmp, 'no-codex') });
    assert.deepStrictEqual(read().map((x) => [x.name, x.source, x.description]), [['browser', 'this folder', written], ['own', 'a', written], ['inline', 'b', written]]);

    // one line, a sign that doesn't show told as one that does, 500 signs at most; an entry whose words can't be made
    // has none, and costs only itself
    const deep = '['.repeat(100000) + ']'.repeat(100000);
    fs.writeFileSync(path.join(at, '.mcp.json'), '{"mcpServers":{"odd":{"command":"npx","args":["a\\u202eb","c\\n\\td"]},"long":{"command":"' + 'x'.repeat(600) +
      '"},"deep":{"command":"npx","args":' + deep + '},"web":{"type":"http","url":"https://mcp.acme.example"},"number":{"type":7},"next":{"command":"ok"}}}');
    assert.deepStrictEqual(read().slice(0, 6).map((x) => [x.name, x.description]), [['odd', 'npx a\uFFFDb c d'], ['long', 'x'.repeat(499) + '\u2026'], ['deep', ''],
      ['web', 'http https://mcp.acme.example'], ['number', '7'], ['next', 'ok']]);
  }
  // the company's server that Codex tabs are given (note 823): after Codex's own, while a tab would have it
  {
    const CS = require('../src/companyServer'), userHome = path.join(tmp, 'co-home'), url = 'https://mcp.example.com/mcp';
    const company = { name: 'Acme', mcpServers: [{ id: 'acme-docs', name: 'Acme Docs', skillCatalog: true, codex: { instructions: '', skills: null }, register: { type: 'http', url, headers: { Authorization: 'Bearer ${token}' } } }] };
    const names = (o = {}) => listMcp({ dir: path.join(tmp, 'nowhere'), home: path.join(tmp, 'no-home'), userFile: path.join(tmp, 'none'), codexHome, company, userHome, ...o });
    const own = names().map((x) => x.name); assert.deepStrictEqual(own, ['Acme Docs', 'codebase', 'docs'], 'not signed in: no tab has it');
    write(CS.tokenFile(userHome, 'acme-docs'), 'made-up-t0ken'); CS.writeList(CS.listFile(userHome, 'acme-docs'), { url, tools: [{ name: 'search', inputSchema: {} }] });
    assert.deepStrictEqual(names().slice(3), [{ name: 'aw-acme-docs', source: 'Codex tabs', description: 'http https://mcp.example.com/mcp (in Codex tabs, through Agentic Works)', file: '', line: 0 }]);
    assert.deepStrictEqual([names({ codexHome: path.join(tmp, 'no-codex') }).map((x) => x.name), names({ company: null }).length], [['Acme Docs'], 2], 'no Codex on this computer, or no company file: no row');
  }

  // ---- agents and commands: their own Markdown files, the folder's, yours and each plugin's
  const agent = write(path.join(dir, '.claude', 'agents', 'reviewer.md'), md('reviewer', 'Reviews a diff.'));
  write(path.join(home, 'agents', 'helper.md'), '---\ndescription: Helps.\n---\nbody');
  const cmd = write(path.join(dir, '.claude', 'commands', 'ship.md'), '---\ndescription: Ship it.\n---\nDo it');
  write(path.join(dir, '.claude', 'commands', 'git', 'sync.md'), 'Sync with origin.\nMore.');
  write(path.join(install, 'commands', 'plan.md'), '---\ndescription: Plan.\n---\n');
  assert.deepStrictEqual(listAgents({ dir, home }).map((x) => [x.name, x.source, x.description]), [['reviewer', 'this folder', 'Reviews a diff.'], ['helper', 'yours', 'Helps.']]);
  assert.strictEqual(listAgents({ dir, home })[0].file, agent);
  assert(listAgents({ dir, home }).every((x) => !('group' in x) && !('label' in x)), "the folder's and yours are under no node");
  assert.deepStrictEqual(listCommands({ dir, home }).map((x) => [x.name, x.source, x.description]), [['/git:sync', 'this folder', 'Sync with origin.'], ['/ship', 'this folder', 'Ship it.'], ['/trivialpowers:plan', 'trivialpowers', 'Plan.']], 'a folder under commands/ is a namespace; with no description, the first line');
  assert.strictEqual(listCommands({ dir, home })[1].file, cmd);

  // ---- what Claude Code has in a repository (note 253, tried with 2.1.351): what is in each folder from its top down
  // to this one, and of sub-agents also what is in folders below .claude/agents, each by the name in its file. In a
  // worktree that has no .claude/skills the main checkout's, and the same for commands and agents, each kind by itself
  {
    const h = path.join(tmp, 'whole'), own = path.join(h, '.claude'), repo = path.join(h, 'git', 'widgets'), sub = path.join(repo, 'src', 'lib'), tree = path.join(h, 'trees', 'tree');
    const put = (d, name, { skill, command, agent } = {}) => {
      if (skill !== null) write(path.join(d, 'skills', name, 'SKILL.md'), md(name, 'x'));
      if (command !== null) write(path.join(d, 'commands', (command || name) + '.md'), 'x');
      if (agent !== null) write(path.join(d, 'agents', (agent || name) + '.md'), md(name, 'x'));
    };
    fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
    put(own, 'deep', { command: 'team/deep', agent: 'team/more/file' }); put(own, 'yours');
    for (const [d, name] of [[repo, 'top'], [path.join(repo, 'src'), 'middle'], [sub, 'low'], [path.join(sub, 'below'), 'below'], [path.join(h, 'git'), 'above']]) put(path.join(d, '.claude'), name);
    write(path.join(repo, '.claude', 'agents', 'team', 'more', 'three.md'), md('a-third', 'x'));
    // a plugin's from the top of its folder alone, as that isn't tried
    const plugin = path.join(h, 'plugin'); put(plugin, 'plug', { skill: null }); write(path.join(plugin, 'agents', 'team', 'three.md'), md('three', 'x'));
    write(path.join(own, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { 'acme@m': [{ installPath: plugin }] } })); write(path.join(own, 'settings.json'), '{"enabledPlugins":{"acme@m":true}}');
    const rows = (l) => l.map((x) => [x.name, x.source]), lists = (d) => [listSkills, listCommands, listAgents].map((list) => rows(list({ dir: d, home: own })));
    const REPO = 'this repository', HERE = 'this folder', mine = [['deep', 'yours'], ['yours', 'yours']], yours = [mine, [['/team:deep', 'yours'], ['/yours', 'yours'], ['/acme:plug', 'acme']], [...mine, ['acme:plug', 'acme']]];
    const and = (skills, commands, agents) => [skills, commands, agents].map((its, i) => [...its, ...yours[i]]), slash = (its) => its.map(([name, source]) => ['/' + name, source]);
    const third = ['a-third', REPO], down = [['top', REPO], ['middle', REPO], ['low', HERE]];
    assert.deepStrictEqual(lists(sub), and(down, slash(down), [third, ...down]));
    assert.deepStrictEqual(lists(repo), and([['top', HERE]], [['/top', HERE]], [['a-third', HERE], ['top', HERE]]));
    assert.deepStrictEqual(lists(undefined), yours);
    assert.strictEqual(listAgents({ dir: sub, home: own })[0].file, path.join(repo, '.claude', 'agents', 'team', 'more', 'three.md'));
    // the names that another repo's sub-agent can't have as well: the folder's repository's, and the user's
    const names = (d) => [...yourNames({ dir: d, home: own }).agents].sort();
    assert.deepStrictEqual([names(sub), names(h)], [['a-third', 'deep', 'low', 'middle', 'top', 'yours'], ['deep', 'yours']]);
    // and the user's skills, each by its folder and by the name in its file, and commands. Not those of a repository, a
    // plugin or claude.ai
    for (const at of ['skills/by-folder/SKILL.md', 'skills/synced/an-id/shared/SKILL.md']) write(path.join(own, at), md(at.includes('synced') ? 'shared' : 'by-file', 'x'));
    write(path.join(own, 'commands', 'old:skill.md'), 'x');
    const yourOwn = yourNames({ dir: sub, home: own });
    assert.deepStrictEqual([[...yourOwn.skills].sort(), [...yourOwn.commands].sort()], [['by-file', 'by-folder', 'deep', 'yours'], ['old', 'team:deep', 'yours']]);
    fs.rmSync(path.join(own, 'skills', 'by-folder'), { recursive: true }); fs.rmSync(path.join(own, 'skills', 'synced'), { recursive: true }); fs.rmSync(path.join(own, 'commands', 'old:skill.md'));
    // sub-agents come by the name in each file, not by the file's own
    for (const [file, name] of [['a.md', 'zoe'], ['b.md', 'ana']]) write(path.join(h, 'sorted', '.claude', 'agents', file), md(name, 'x'));
    assert.deepStrictEqual(listAgents({ dir: path.join(h, 'sorted'), home: path.join(h, 'no-home') }).map((x) => x.name), ['ana', 'zoe']);

    // a worktree, and a folder in it: the main checkout's in the place of its top's, for as long as there is none
    write(path.join(repo, '.git', 'worktrees', 'tree', 'commondir'), '../..\n'); write(path.join(tree, '.git'), `gitdir: ${path.join(repo, '.git', 'worktrees', 'tree')}\n`);
    put(path.join(tree, 'in', '.claude'), 'inner');
    const main = [['top', REPO]], inner = [['inner', HERE]], inTree = path.join(tree, 'in');
    assert.deepStrictEqual(lists(tree), and(main, slash(main), [third, ...main]));
    assert.deepStrictEqual(lists(inTree), and([...main, ...inner], slash([...main, ...inner]), [third, ...main, ...inner]));
    assert.deepStrictEqual(names(inTree), ['a-third', 'deep', 'inner', 'top', 'yours']);
    for (const [i, kind] of ['skills', 'commands', 'agents'].entries()) {
      const before = lists(inTree), at = path.join(tree, '.claude', kind);
      fs.mkdirSync(at, { recursive: true });
      const after = lists(inTree);
      assert.deepStrictEqual(after[i], before[i].filter(([name]) => !/top|a-third/.test(name)), kind);
      assert.deepStrictEqual(after.toSpliced(i, 1), before.toSpliced(i, 1), 'the other two are as they were');
      fs.rmdirSync(at);
    }
    // with the home folder open, or a folder in it where the home is a repository, the user's own aren't the project's
    assert.deepStrictEqual(lists(h), yours);
    fs.mkdirSync(path.join(h, '.git')); assert.deepStrictEqual(lists(path.join(h, 'elsewhere')), yours);
  }
  // a skill and a command of this folder, its repository or the user's also say when Claude is to use it and whether
  // only the user starts it, as a repo's do in a chat that works elsewhere. Not one whose top can't be read, nor a
  // plugin's. And its version, which is compared with that of the company's
  {
    const h = path.join(tmp, 'more'), own = path.join(h, '.claude'), repo = path.join(h, 'widgets'), sub = path.join(repo, 'sub'), top = (more) => `---\ndescription: x\n${more}---\nThe words.\n`;
    const BOTH = 'when_to_use: Before a merge.\ndisable-model-invocation: true\nversion: 1.2.0\n';
    fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
    for (const [d, name, more] of [[repo, 'both', BOTH], [sub, 'flag', 'disable-model-invocation: yes\n'], [sub, 'no-flag', 'disable-model-invocation: false\nwhen_to_use:\n'], [sub, 'odd', BOTH + 'when_to_use: Twice.\n'],
      [sub, 'when', 'when_to_use: >\n  Over two\n  lines.\n'], [h, 'yours', BOTH]]) for (const at of [`skills/${name}/SKILL.md`, `commands/${name}.md`]) write(path.join(d, '.claude', at), top(more));
    const plug = path.join(h, 'plug');
    write(path.join(plug, 'skills', 'its', 'SKILL.md'), top(BOTH)); write(path.join(plug, 'commands', 'its.md'), top(BOTH));
    write(path.join(own, 'settings.json'), JSON.stringify({ enabledPlugins: { 'plug@acme': true } }));
    write(path.join(own, 'plugins', 'installed_plugins.json'), JSON.stringify({ plugins: { 'plug@acme': [{ installPath: plug }] } }));
    for (const list of [listSkills, listCommands]) assert.deepStrictEqual(list({ dir: sub, home: own }).map(({ name, when, typed, version }) => [name.replace('/', ''), when, typed, version]), [
      ['both', 'Before a merge.', true, '1.2.0'], ['flag', undefined, true, undefined], ['no-flag', undefined, undefined, undefined], ['odd', undefined, undefined, '1.2.0'], ['when', 'Over two lines.', undefined, undefined],
      ['yours', 'Before a merge.', true, '1.2.0'], ['plug:its', undefined, undefined, undefined]]);
  }
  // the names that skillOverrides switches off, by the four settings files as they count for a chat in a folder
  {
    const h = path.join(tmp, 'off'), own = path.join(h, '.claude'), at = path.join(h, 'work'), say = (d, o) => write(path.join(d, 'settings.json'), JSON.stringify({ skillOverrides: o }));
    const off = (d) => [...skillsOff({ dir: d, home: own })].sort();
    assert.deepStrictEqual(off(at), []);
    say(own, { review: 'off', ship: 'off', tidy: 'name-only', triage: 'on' }); say(path.join(at, '.claude'), { ship: 'on', triage: 'off' });
    assert.deepStrictEqual([off(at), off(undefined)], [['review', 'triage'], ['review', 'ship']]);
  }

  // ---- the Rules tab's lines (src/ruleLines.js), made from the files: the topic rule of the tab in front, the user's
  // own rule for Needs you, and the company's two
  const ruleHome = path.join(tmp, 'home'), rules = path.join(ruleHome, '.config', 'agentic-works', 'topic-rules');
  const tabRule = write(path.join(rules, 'tab-a.md'), "---\nwords: 8\n---\nIf it's a handoff note, name the session it came from, like works4.\n");
  const companyFile = write(path.join(tmp, 'company', 'company.json'), '{\n  "name": "Acme Works",\n  "topic": {\n    "rule": "Start with the Jira key when the message has one.",\n    "words": 6\n  },\n  "needsYou": { "rule": "All-hands mail is an announcement." }\n}\n');
  const myRule = path.join(ruleHome, '.config', 'agentic-works', 'needs-you', 'rule.md');
  const tab = { id: 'tab-a', title: 'works4' };
  const list = (o, set = {}) => listRules({ get: (key) => set[key], tab: null, home: ruleHome, ...o });
  // the lines that are the files', and the rest, which are the table's own (ruleLines.test.js)
  const ofFile = (r) => /^(topic\.tab:|topic\.company$|words\.)/.test(r.id);
  const inWords = (o, set) => list(o, set).filter(ofFile).map((r) => [r.id, r.name, r.whose, r.on]);
  const rest = (o) => list(o).filter((r) => !ofFile(r));
  const TICKET = ['topic.company', 'Start with the Jira key when the message has one. · up to 6 words', 'Acme Works', true];
  const HANDOFF = ['topic.tab:tab-a', "If it's a handoff note, name the session it came from, like works4. · up to 8 words", 'this tab', true];
  const NONE = ['words.own', 'None yet. Tell any tab what matters to you, or click to write it.', 'yours', undefined];
  const MAIL = ['words.company', 'All-hands mail is an announcement.', 'Acme Works', true];
  assert.deepStrictEqual(inWords({ tab, companyFile }), [HANDOFF, TICKET, NONE, MAIL]);
  assert.match(list({ tab }).find((r) => r.id === 'topic.tab:tab-a').hover, /\nThis tab: works4\n/);
  // the settings are asked for by their whole key: the company's two rules off
  assert.deepStrictEqual(inWords({ tab, companyFile }, { 'agents.topic.companyRule': false, 'agents.needsYouTldr.companyRule': false }).map((r) => r[3]), [true, false, undefined, false]);
  // a rule alone, a limit alone, and one switched off
  write(path.join(rules, 'tab-b.md'), 'Name the topic after the ticket.');
  write(path.join(rules, 'tab-c.md'), '---\nwords: 12\n---\n');
  write(path.join(rules, 'tab-d.md'), '---\noff: true\n---\nName the topic after the ticket.');
  assert.deepStrictEqual(['tab-b', 'tab-c', 'tab-d'].map((id) => inWords({ tab: { id, title: 'B' } })[0].slice(1)), [
    ['Name the topic after the ticket.', 'this tab', true], ['Topics of up to 12 words', 'this tab', true], ['Name the topic after the ticket.', 'this tab', false]]);
  // no such rule, or one that can't be read, costs its own line and no other: a tab with none, one whose file is a
  // folder, an id that names no file; a company with neither rule, its file broken, a folder, or not there
  fs.mkdirSync(path.join(rules, 'tab-f.md'));
  const plain = write(path.join(tmp, 'company', 'plain.json'), '{ "name": "Acme Works" }'), bad = write(path.join(tmp, 'company', 'bad.json'), '{');
  const NO_COMPANY = [plain, bad, path.join(tmp, 'company'), path.join(tmp, 'nowhere.json'), '', undefined];
  const REST = rest({}); assert.strictEqual(REST.length, 27, 'eight headings and nineteen lines');
  for (const id of ['tab-z', 'tab-f', '../topic-rules/tab-a', 'a b', '', undefined, 3]) {
    const o = { tab: { id, title: 'Z' }, companyFile };
    assert.deepStrictEqual([inWords(o), rest(o)], [[TICKET, NONE, MAIL], REST], String(id));
  }
  for (const file of NO_COMPANY) assert.deepStrictEqual([inWords({ tab, companyFile: file }), rest({ tab, companyFile: file })], [[HANDOFF, NONE], REST], String(file));
  // the user's, as its file has it now, without its comments; with nothing else in it, there is none
  const yours = () => inWords({ companyFile })[1].slice(1);
  write(myRule, '<!-- how to write one -->\nFile shares from Kim matter to me.\nLunch invites never do.\n');
  assert.deepStrictEqual(yours(), ['File shares from Kim matter to me. Lunch invites never do.', 'yours', true]);
  write(myRule, '<!-- how to write one -->\n<!-- off -->\nLunch invites never do.\n');
  assert.deepStrictEqual(yours(), ['Lunch invites never do.', 'yours', false]);
  write(myRule, '<!-- how to write one -->\n<!-- off -->\n');
  assert.deepStrictEqual(yours(), NONE.slice(1));
  fs.rmSync(myRule); fs.mkdirSync(myRule);   // unreadable whoever runs this: a file's mode of 000 wouldn't stop root
  assert.match(yours()[0], /^It can't be read, so it isn't used: EISDIR/);
  assert.deepStrictEqual([yours().slice(1), inWords({ tab, companyFile }).length, rest({ tab, companyFile })], [['yours', undefined], 4, REST]);
  fs.rmdirSync(myRule);

  // ---- what a click on a line opens: a page of its own for each of the code's, the documents of Agentic Works' own
  // four rules, and for a rule in words the file it is in, the company's at its entry. Nothing for the emails picked,
  // whose click lists them, nor for an id that is no line's
  const opens = (id, o) => ruleTarget(id, { companyFile, home: ruleHome, ...o });
  const lines = list({ tab, companyFile }).filter((r) => r.id).map((r) => r.id), code = lines.filter((id) => /^(teams|email\.toYou|jira|confluence|repos)/.test(id));
  assert.strictEqual(code.length, 13);
  assert.deepStrictEqual(Object.fromEntries(lines.map((id) => [id, opens(id)])), {
    ...Object.fromEntries(code.map((id) => [id, `agentic-works:/needs-you-code/${id}.md`])),
    topic: 'agentic-works:/topic-rule.md', tldr: 'agentic-works:/needs-you-rule.md', notForYou: 'agentic-works:/needs-you-rule.md',
    'todo.alerts': 'agentic-works:/todo-alert-rule.md', 'todo.offers': 'agentic-works:/todo-offer-rule.md',
    'topic.tab:tab-a': tabRule, 'topic.company': companyFile + '#L3', 'words.own': myRule, 'words.company': companyFile + '#L7', 'email.picked': '',
  });
  for (const file of NO_COMPANY) assert.deepStrictEqual([opens('topic.company', { companyFile: file }), opens('words.company', { companyFile: file })], ['', ''], String(file));
  const needs = write(path.join(tmp, 'company', 'needs.json'), '{ "name": "Acme Works",\n  "needsYou"\n: { "rule": "All-hands mail is an announcement." } }');
  assert.deepStrictEqual([opens('topic.company', { companyFile: needs }), opens('words.company', { companyFile: needs })], ['', needs], 'an entry its line is not found of: the file');
  for (const id of [undefined, null, '', 3, {}, ['topic'], 'teams', 'todo', 'todo.list', 'topic.tab', 'topic.tab:', 'topic.tab:../topic-rules/tab-a', 'words', 'constructor', 'agents.topic.enabled',
    'setting:agents.topic.enabled', 'agentic-works:/topic-rule.md', 'agentic-works:/needs-you-code/teams.oneToOne.md', myRule, companyFile]) assert.strictEqual(opens(id), '', JSON.stringify(id));
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }

// the company's skills (its company file's skills, and the user's choices, src/skillChoices.js): one row each, from its
// source, on or off, core or not, and what the home holds of it
{
  const home = path.join(tmp, 'co-home'), src = path.join(tmp, 'co-src');
  const put = (f, t) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); };
  put(path.join(src, 'core-one', 'SKILL.md'), '---\nname: core-one\ndescription: The core one.\n---\n');
  put(path.join(src, 'core-one', 'refs', 'more.md'), 'more\n');
  put(path.join(src, 'extra', 'SKILL.md'), '---\nname: extra\ndescription: An extra.\n---\n');
  put(path.join(home, '.claude', 'skills', 'core-one', 'SKILL.md'), 'copied\n');
  put(path.join(home, '.claude', 'skills', 'kept', 'SKILL.md'), 'edited\n');
  const company = { name: 'Acme', skills: [{ id: 'core-one', source: path.join(src, 'core-one'), default: true }, { id: 'extra', source: path.join(src, 'extra'), default: false },
    { id: 'kept', source: path.join(src, 'kept'), default: true }, { id: 'waiting', source: path.join(src, 'waiting'), default: true },
    { id: 'pending', source: path.join(src, 'pending'), default: false }] };
  require('../src/skillChoices').choose(home, company.skills, { kept: false, extra: false, 'core-one': true });
  // the pass's record: `kept` isn't in it (left in place); a skill off and still recorded is one not removed yet
  put(path.join(home, '.config', 'agentic-works', 'skills.json'), JSON.stringify({ skills: { pending: { targets: { '.claude/skills': {} } } } }));
  put(path.join(home, '.claude', 'skills', 'pending', 'SKILL.md'), 'copied\n');
  assert.deepStrictEqual(listCompanySkills({ company, home }), [
    { name: 'core-one', source: 'Acme', description: 'The core one.', file: path.join(src, 'core-one', 'SKILL.md'), files: ['SKILL.md', 'refs/more.md'], company: { on: true, core: true, note: '' } },
    { name: 'extra', source: 'Acme', description: 'An extra.', file: path.join(src, 'extra', 'SKILL.md'), files: ['SKILL.md'], company: { on: false, core: false, note: '' } },
    { name: 'kept', source: 'Acme', description: '', file: path.join(home, '.claude', 'skills', 'kept', 'SKILL.md'), files: ['SKILL.md'], company: { on: false, core: true, note: 'left in place' } },
    { name: 'waiting', source: 'Acme', description: '', file: '', files: [], company: { on: true, core: true, note: 'not copied yet' } },
    { name: 'pending', source: 'Acme', description: '', file: path.join(home, '.claude', 'skills', 'pending', 'SKILL.md'), files: ['SKILL.md'], company: { on: false, core: false, note: 'not removed yet' } },
  ]);
  // one that only the user starts says so, as the user's own do, and which version it is
  put(path.join(src, 'extra', 'SKILL.md'), '---\nname: extra\ndescription: An extra.\ndisable-model-invocation: true\nversion: 2.0.0\n---\n');
  assert.deepStrictEqual(listCompanySkills({ company, home }).map((x) => [x.typed, x.version]), [[], [true, '2.0.0'], [], [], []].map(([typed, version]) => [typed, version]));
  assert.deepStrictEqual(listCompanySkills({ company: { name: 'Acme', skills: [] }, home }), []);
  // the company's skill catalog (an MCP server marked skillCatalog) goes first: one row for all of its skills, with the
  // switch that its server's row in the MCP list has too. It is `listable` where the company file says where they are
  // listed, with the groups that go first there
  const server = { id: 'acme-mcp', name: 'Acme docs', about: 'The docs.', skillCatalog: true, skillList: { url: 'https://mcp.example.com/skills/list', open: ['platform'] } };
  const withCatalog = { name: 'Acme', skills: company.skills, mcpServers: [{ id: 'other', name: 'Other', about: '', skillCatalog: false }, server] };
  const rowsWith = (more, company_ = withCatalog) => listCompanySkills({ company: { ...company_, mcpServers: [{ id: 'other', name: 'Other', about: '', skillCatalog: false }, { ...server, ...more }] }, home });
  const SAYS = 'Skills found and fetched through Acme docs (The docs.) as a task needs them, for Claude', LISTED = { listable: true, open: ['platform'] };
  const all = (on, note, more = LISTED, description = SAYS) => ({ name: "Acme's skills", source: 'Acme', description, file: '', files: [], catalog: { id: 'acme-mcp', on, server: 'Acme docs', note, ...more } });
  assert.deepStrictEqual(rowsWith({}), [all(true, 'not connected yet'), ...listCompanySkills({ company, home })]);
  assert.deepStrictEqual(rowsWith({}, { ...withCatalog, skills: [] }), [all(true, 'not connected yet')], 'also with no skill beside it');
  assert.deepStrictEqual(rowsWith({ skillList: null })[0], all(true, 'not connected yet', { listable: false, open: [] }));
  assert.notStrictEqual(rowsWith({})[0].catalog.open, server.skillList.open, 'a list of its own');
  assert.strictEqual(rowsWith({ about: '' })[0].description, 'Skills found and fetched through Acme docs as a task needs them, for Claude');
  // Codex tabs have it too where the company file says so (note 823)
  assert.deepStrictEqual(rowsWith({ codex: { instructions: '', skills: null } })[0], all(true, 'not connected yet', { ...LISTED, codex: true }, SAYS + ' and Codex'));
  const userFile = path.join(home, '.claude.json'), none = path.join(home, 'none'), conf = { type: 'http', url: 'https://mcp.example.com/mcp', headers: { Authorization: 'Bearer made-up' } };
  const mcp = (company_ = withCatalog) => listMcp({ home: none, codexHome: none, userFile, userHome: home, company: company_ });
  // both rows of it, that of its skills and that of its server, whose switch and words are the same
  const both = () => [listCompanySkills({ company: withCatalog, home })[0], ...mcp()];
  const its = (on, note, given) => ({ name: 'Acme docs', source: 'Acme', description: given ? 'The docs.\nhttp https://mcp.example.com/mcp' : 'The docs.', file: given ? userFile : '', line: 0, catalog: { id: 'acme-mcp', on, note } });
  const other = { name: 'jira', source: 'yours', description: '/bin/jira', file: userFile, line: 0 };
  const choose = (on) => require('../src/skillChoices').chooseCatalog(home, 'acme-mcp', on);
  fs.writeFileSync(userFile, JSON.stringify({ mcpServers: { jira: { command: '/bin/jira' } } }));
  assert.deepStrictEqual(both(), [all(true, 'not connected yet'), its(true, 'not connected yet', false), other], 'first, and the server once');
  // the user's entry of its id is the same server: no row of its own; one of that id for this folder alone is another
  fs.writeFileSync(userFile, JSON.stringify({ mcpServers: { jira: { command: '/bin/jira' }, 'acme-mcp': conf }, projects: { '/w': { mcpServers: { 'acme-mcp': { command: '/bin/own' } } } } }));
  assert.deepStrictEqual(both(), [all(true, ''), its(true, '', true), other]);
  const folder = path.join(home, 'folder');
  fs.mkdirSync(folder); fs.writeFileSync(path.join(folder, '.mcp.json'), JSON.stringify({ mcpServers: { own: { command: '/bin/x' } } }));
  assert.deepStrictEqual(listMcp({ dir: folder, home: none, codexHome: none, userFile, userHome: home, company: withCatalog }).map((x) => x.name), ['Acme docs', 'own', 'jira'], 'before this folder\'s too');
  assert.deepStrictEqual(listMcp({ dir: '/w', home: none, codexHome: none, userFile, userHome: home, company: withCatalog }).map((x) => x.name + ' ' + x.source), ['Acme docs Acme', 'acme-mcp this folder (yours)', 'jira yours']);
  choose(false);
  assert.deepStrictEqual(both(), [all(false, 'still in Claude Code'), its(false, 'still in Claude Code', true), other], 'off, and an entry of that name still there');
  fs.writeFileSync(userFile, JSON.stringify({ mcpServers: { jira: { command: '/bin/jira' } } }));
  assert.deepStrictEqual(both(), [all(false, ''), its(false, '', false), other]);
  choose(true);
  assert.strictEqual(mcp({ ...withCatalog, mcpServers: [{ ...server, about: '' }] })[0].description, '', 'nothing to say of it');
  // an id that an object has by itself is no entry of the user's
  assert.deepStrictEqual(mcp({ ...withCatalog, mcpServers: [{ ...server, id: 'constructor' }] })[0].file, '');
  // no server marked so: the user's entry of that id is a row as any other
  fs.writeFileSync(userFile, JSON.stringify({ mcpServers: { 'acme-mcp': conf } }));
  const unmarked = { name: 'Acme', mcpServers: [{ ...server, skillCatalog: false }] };
  assert.deepStrictEqual([mcp(unmarked).map((x) => x.name + ' ' + x.source), listCompanySkills({ company: unmarked, home })], [['acme-mcp yours'], []]);
}

// the Skills list: the company's rows, then what Claude Code loads and what Codex loads, each skill once, with who has it
// (Sean, 2026-12-26: "why don't i see skills for codex here?")
{
  const row = (who, name, source, more = {}) => ({ name, source, description: who + "'s " + name, file: `/${who}/${source}/${name}/SKILL.md`, files: ['SKILL.md'], ...more });
  const under = (who, group, label, more = {}) => row(who, group + ':' + label, group, { group, label, ...more });
  const said = (l) => l.map((x) => [x.group || x.source, x.label || x.name, x.by.join('+'), ...(x.codex ? [x.codex.name, x.codex.file] : [])]);
  const co = (id, on) => ({ name: id, source: 'Acme', description: '', file: '', files: [], company: { on, core: true, note: '' } }), catalog = (on, more) => ({ name: "Acme's skills", source: 'Acme', description: '', file: '', files: [], catalog: { id: 'acme-mcp', on, ...more } });
  const claude = [row('claude', 'zoo', 'this folder'), row('claude', 'both-here', 'this folder'), row('claude', 'notes', 'yours'), row('claude', 'claudes', 'yours'), row('claude', 'co-both', 'yours'), row('claude', 'co-claude', 'yours'), row('claude', 'co-both', 'this folder'), row('claude', 'co-off', 'this folder'),
    under('claude', 'agentic-works', 'items'), under('claude', 'anthropic-skills', 'pptx'), under('claude', 'zed', 'z'), under('claude', 'trivialpowers', 'plan', { pack: 'trivialpowers' }), under('claude', 'trivialpowers', 'ask', { pack: 'trivialpowers' })];
  const codex = [row('codex', 'notes', 'yours'), row('codex', 'notes', 'yours', { file: '/codex/second/SKILL.md' }), row('codex', 'codexs', 'yours'), row('codex', 'codexs', 'yours', { file: '/codex/third/SKILL.md' }), row('codex', 'co-both', 'yours'), row('codex', 'co-codex', 'yours'), under('codex', 'Codex', 'imagegen'), row('codex', 'everyone', 'this computer'),
    under('codex', 'agentic-works', 'items'), under('codex', 'agentic-works', 'extra'), ...['zip', 'plan'].map((s) => row('codex', 'superpowers:' + s, 'trivialpowers', { group: 'trivialpowers', label: s, pack: 'trivialpowers' })), row('codex', 'pages:deploy', 'ChatGPT', { group: 'openai-plugins', label: 'deploy' }), under('codex', 'acme', 'one'),
    row('codex', 'zoo', 'this repository'), row('codex', 'claudes', 'this folder'), row('codex', 'both-here', 'this folder')];
  const company = [catalog(true), co('co-both', true), co('co-claude', true), co('co-codex', true), co('co-off', false)];
  const all = allSkills({ company, claude, codex });
  assert.deepStrictEqual(said(all), [
    ['Acme', "Acme's skills", 'claude'], ['Acme', 'co-both', 'claude+codex'], ['Acme', 'co-claude', 'claude'], ['Acme', 'co-codex', 'codex'], ['Acme', 'co-off', ''],
    ['this folder', 'both-here', 'claude+codex', 'both-here', '/codex/this folder/both-here/SKILL.md'], ['this folder', 'claudes', 'codex'], ['this folder', 'co-both', 'claude'], ['this folder', 'co-off', 'claude'], ['this folder', 'zoo', 'claude'],
    ['this repository', 'zoo', 'codex'],
    ['yours', 'claudes', 'claude'], ['yours', 'codexs', 'codex'], ['yours', 'codexs', 'codex'], ['yours', 'notes', 'claude+codex', 'notes', '/codex/yours/notes/SKILL.md'], ['yours', 'notes', 'codex'],
    ['this computer', 'everyone', 'codex'],
    ['agentic-works', 'extra', 'codex'], ['agentic-works', 'items', 'claude+codex', 'agentic-works:items', '/codex/agentic-works/agentic-works:items/SKILL.md'],
    ['anthropic-skills', 'pptx', 'claude'],
    ['acme', 'one', 'codex'], ['trivialpowers', 'ask', 'claude'], ['trivialpowers', 'plan', 'claude+codex', 'superpowers:plan', '/codex/trivialpowers/superpowers:plan/SKILL.md'], ['trivialpowers', 'zip', 'codex'], ['zed', 'z', 'claude'],
    ['Codex', 'imagegen', 'codex'], ['openai-plugins', 'deploy', 'codex'],
  ], 'the company\'s with their switches, whose copies are in neither list again; then by where each is from and by name; the nodes: Agentic Works\' own, claude.ai\'s, the plugins\' by name, then what comes with Codex and with its account');
  // the rest of a row as its list gives it: Claude's where both have it, else Codex's
  const of = (name) => all.filter((x) => x.name === name);
  assert.deepStrictEqual([of('notes'), of('codexs')], [[{ ...claude[2], by: ['claude', 'codex'], codex: { name: 'notes', file: codex[0].file } }, { ...codex[1], by: ['codex'] }], codex.slice(2, 4).map((x) => ({ ...x, by: ['codex'] }))]);
  assert.deepStrictEqual(all[1], { ...company[1], by: ['claude', 'codex'] });
  // the company's catalog: Claude's while it is on, and Codex's too where the company file gives it to Codex tabs
  const whose = (on, codex) => said(allSkills({ company: [catalog(on, { codex })], claude: [], codex: [] }))[0][2];
  assert.deepStrictEqual([whose(true), whose(true, true), whose(false), whose(false, true)], ['claude', 'claude+codex', '', '']);
  // a copy of the company's is known by its folder, which is the skill's id, whatever name its SKILL.md gives it; one of the
  // user's own that calls itself by the id is no copy
  const copy = (who) => row(who, 'Told Otherwise', 'yours', { file: `/${who}/yours/co-id/SKILL.md` }), mine = (who) => row(who, 'co-id', 'yours', { file: `/${who}/yours/mine/SKILL.md` });
  assert.deepStrictEqual(said(allSkills({ company: [co('co-id', true)], claude: [copy('claude')], codex: [copy('codex')] })), [['Acme', 'co-id', 'claude+codex']]);
  assert.deepStrictEqual(said(allSkills({ company: [co('co-id', true)], claude: [mine('claude')], codex: [] })), [['Acme', 'co-id', ''], ['yours', 'co-id', 'claude']]);
  assert.deepStrictEqual(allSkills({ company: [co('co-id', true)], claude: [copy('claude'), mine('claude')], codex: null }), [co('co-id', true), mine('claude')]);
  // no Codex on this computer: as before it, with no word of who has what
  assert.deepStrictEqual(allSkills({ company, claude, codex: null }), [...company, ...claude.filter((x) => !(x.source === 'yours' && x.name.startsWith('co-')))]);
  assert.deepStrictEqual(allSkills({ company: [], claude, codex: null }), claude);
}

console.log('EXPLORER OK');
