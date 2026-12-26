'use strict';
// The skills Claude Code loads, as the Perch view lists them: where each comes from, what it is for, and its file.
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { listSkills, skillHead, listMcp, listAgents, listCommands, listRules, listCompanySkills } = require('../src/explorer.js');
const { OWN_SKILL_IDS } = require('../src/company');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-skills-'));
try {
  const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); return file; };
  const md = (name, description) => `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n`;

  // what a SKILL.md says of itself: its name and description, a folded or literal block too
  assert.deepStrictEqual(skillHead('---\nname: example-skill\ndescription: |\n  Implements ACLs.\n  Use this skill when:\n    (1) adding\nversion: 2\n---\nbody'), { name: 'example-skill', description: 'Implements ACLs. Use this skill when: (1) adding' });
  assert.deepStrictEqual(skillHead('---\nname: "quoted"\ndescription: >\n  One\n  line.\n---\n'), { name: 'quoted', description: 'One line.' });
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
  write(path.join(home, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: {
    'trivialpowers@dev': [{ scope: 'user', installPath: install, version: '7.0.0' }],
    'off@dev': [{ scope: 'user', installPath: path.join(home, 'plugins', 'cache', 'dev', 'off', '1.0'), version: '1.0' }] } }));
  write(path.join(home, 'settings.json'), JSON.stringify({ enabledPlugins: { 'trivialpowers@dev': true, 'off@dev': false } }));

  assert.deepStrictEqual(listSkills({ dir, home }), [
    { name: 'example-skill', source: 'this folder', description: 'An example skill.', file: proj, files: ['SKILL.md', 'references/reference.md', 'scripts/check.py'] },
    { name: 'notes', source: 'yours', description: 'My notes.', file: mine, files: ['SKILL.md'] },
    { name: 'anthropic-skills:pptx', source: 'claude.ai', description: 'Slides.', file: synced, files: ['SKILL.md'], group: 'anthropic-skills' },
    { name: 'trivialpowers:brainstorming', source: 'trivialpowers', description: 'Before creative work.', file: plug, files: ['SKILL.md'], group: 'trivialpowers' },
  ], 'this folder\'s, then yours, each with the files of its folder, SKILL.md first, then claude.ai\'s, then each enabled plugin\'s; a folder with no SKILL.md, and a plugin turned off, left out');
  // which plugins are on, from a settings file as Claude Code reads it: with a byte-order mark too, and none from a broken one
  {
    const settings = path.join(home, 'settings.json'), was = fs.readFileSync(settings, 'utf8'), plugged = (text) => { write(settings, text); return listSkills({ dir, home }).filter((x) => x.source === 'trivialpowers').length; };
    try { assert.deepStrictEqual([was, '\uFEFF' + was, was.slice(0, -2), 'null'].map(plugged), [1, 1, 0, 0]); } finally { write(settings, was); }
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
    assert.deepStrictEqual(listSkills({ dir: d3, home: h3 }).map((x) => [x.name, x.source, x.group]), [
      ['agentic-works-items', 'this folder', undefined], ['agentic-works-items', 'agentic-works', 'agentic-works'], ['agentic-works-mine', 'yours', undefined],
      ['agentic-works-needs-you', 'agentic-works', 'agentic-works'], ['agentic-works-search', 'agentic-works', 'agentic-works'],
      ['agentic-works-topic', 'agentic-works', 'agentic-works'], ['zebra', 'yours', undefined]]);
    const it = listSkills({ home: h3 })[0]; assert.deepStrictEqual([it.description, it.file, it.files], ['About agentic-works-items.', path.join(h3, 'skills', 'agentic-works-items', 'SKILL.md'), ['SKILL.md']]);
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

  // ---- agents and commands: their own Markdown files, the folder's, yours and each plugin's
  const agent = write(path.join(dir, '.claude', 'agents', 'reviewer.md'), md('reviewer', 'Reviews a diff.'));
  write(path.join(home, 'agents', 'helper.md'), '---\ndescription: Helps.\n---\nbody');
  const cmd = write(path.join(dir, '.claude', 'commands', 'ship.md'), '---\ndescription: Ship it.\n---\nDo it');
  write(path.join(dir, '.claude', 'commands', 'git', 'sync.md'), 'Sync with origin.\nMore.');
  write(path.join(install, 'commands', 'plan.md'), '---\ndescription: Plan.\n---\n');
  assert.deepStrictEqual(listAgents({ dir, home }).map((x) => [x.name, x.source, x.description]), [['reviewer', 'this folder', 'Reviews a diff.'], ['helper', 'yours', 'Helps.']]);
  assert.strictEqual(listAgents({ dir, home })[0].file, agent);
  assert.deepStrictEqual(listCommands({ dir, home }).map((x) => [x.name, x.source, x.description]), [['/git:sync', 'this folder', 'Sync with origin.'], ['/ship', 'this folder', 'Ship it.'], ['/trivialpowers:plan', 'trivialpowers', 'Plan.']], 'a folder under commands/ is a namespace; with no description, the first line');
  assert.strictEqual(listCommands({ dir, home })[1].file, cmd);

  // ---- topic rules (src/topic.js), the one that wins first: the tab in front's own, the company's, then Agentic Works';
  // each opens where it is kept, the company's at its entry, Agentic Works' read-only
  const ruleHome = path.join(tmp, 'home'), rules = path.join(ruleHome, '.config', 'agentic-works', 'topic-rules');
  const tabRule = write(path.join(rules, 'tab-a.md'), "---\nwords: 8\n---\nIf it's a handoff note, name the session it came from, like works4.\n");
  const companyFile = write(path.join(tmp, 'company', 'company.json'), '{\n  "name": "Acme Works",\n  "topic": {\n    "rule": "Start with the Jira key when the message has one.",\n    "words": 6\n  }\n}\n');
  const AW = { name: 'topic', source: 'Agentic Works', description: 'SAME, or a new topic of 2 to 4 words', file: 'agentic-works:/topic-rule.md' };
  // and after them what Needs you's small model goes by (src/needsRule.js, note 612): the user's own, there with no rule
  // too, so that it can be found; the company's; Agentic Works'
  const myRule = path.join(ruleHome, '.config', 'agentic-works', 'needs-you', 'rule.md');
  const NONE = { name: 'needs you', source: 'yours', description: 'None yet. Tell any tab what matters to you, or click to write it.', file: myRule };
  const SURE = { name: 'needs you', source: 'Agentic Works', description: 'Only a sure "nothing asked of you" goes to Not for you', file: 'agentic-works:/needs-you-rule.md' };
  assert.deepStrictEqual(listRules({ tab: { id: 'tab-a', title: 'works4' }, companyFile, home: ruleHome }), [
    { name: 'topic', source: 'works4 (this tab)', description: "If it's a handoff note, name the session it came from, like works4. · up to 8 words", file: tabRule },
    { name: 'topic', source: 'Acme Works', description: 'Start with the Jira key when the message has one. · up to 6 words', file: companyFile, line: 3 },
    AW, NONE, SURE,
  ]);
  // a rule alone, a limit alone
  write(path.join(rules, 'tab-b.md'), 'Name the topic after the ticket.');
  write(path.join(rules, 'tab-c.md'), '---\nwords: 12\n---\n');
  assert.deepStrictEqual(listRules({ tab: { id: 'tab-b', title: 'B' }, home: ruleHome })[0].description, 'Name the topic after the ticket.');
  assert.deepStrictEqual(listRules({ tab: { id: 'tab-c', title: 'C' }, home: ruleHome })[0].description, 'Topics of up to 12 words');
  // a tab with no rule of its own, a company with none or no file to read: Agentic Works' alone
  const plain = write(path.join(tmp, 'company', 'plain.json'), '{ "name": "Acme Works" }');
  for (const o of [{ tab: { id: 'tab-z', title: 'Z' } }, { companyFile: plain }, { companyFile: path.join(tmp, 'nowhere.json') }, { companyFile: write(path.join(tmp, 'company', 'bad.json'), '{') }, {}])
    assert.deepStrictEqual(listRules(Object.assign({ home: ruleHome }, o)), [AW, NONE, SURE], JSON.stringify(o));
  // topics switched off (agents.topic.enabled false): one row says so, whatever rules there are, and opens the setting
  assert.deepStrictEqual(listRules({ off: true, tab: { id: 'tab-a', title: 'works4' }, companyFile, home: ruleHome }), [
    { name: 'topic', source: 'your settings', description: 'Off: no tab names or shows a topic (agents.topic.enabled)', file: 'setting:agents.topic.enabled' },
    NONE, SURE,
  ]);
  // Needs you's, each with its rule: the user's as the file has it now, without its comments; the company's, at its entry
  const needs = (o) => listRules(Object.assign({ home: ruleHome }, o)).filter((x) => x.name === 'needs you');
  const acme = write(path.join(tmp, 'company', 'needs.json'), '{\n  "name": "Acme Works",\n  "topic": { "words": 6 },\n  "needsYou": { "rule": "All-hands mail is an announcement." }\n}\n');
  const ACME = { name: 'needs you', source: 'Acme Works', description: 'All-hands mail is an announcement.', file: acme, line: 4 };
  assert.deepStrictEqual(needs({ companyFile: acme }), [NONE, ACME, SURE], "the company's, the user having none");
  write(myRule, '<!-- how to write one -->\nFile shares from Kim matter to me.\nLunch invites never do.\n');
  const MINE = Object.assign({}, NONE, { description: 'File shares from Kim matter to me.\nLunch invites never do.' });
  assert.deepStrictEqual(needs({ companyFile: acme }), [MINE, ACME, SURE]);
  assert.deepStrictEqual(needs({ off: true }), [MINE, SURE], "the user's, the company having none; topics being off changes nothing here");
  // a rule that isn't used whole, or at all, says so first, since a row cuts the end of its text
  const long = 'File shares from Kim matter to me, whatever they are about. '.repeat(10).trim();
  write(myRule, long + '\n' + long + '\nLunch invites never do.\n');
  assert.deepStrictEqual(needs(), [Object.assign({}, NONE, { description: 'Only what fits in 1,000 characters is used: ' + long }), SURE]);
  write(myRule, (long + ' ').repeat(2) + '\nLunch invites never do.\n');
  assert.deepStrictEqual(needs(), [Object.assign({}, NONE, { description: 'Its first line has more than 1,000 characters, so none of it is used.' }), SURE]);
  fs.rmSync(myRule); fs.mkdirSync(myRule);   // unreadable whoever runs this: a file's mode of 000 wouldn't stop root
  const cant = needs(); assert.strictEqual(cant.length, 2);
  assert.match(cant[0].description, /^It can't be read, so it isn't used: EISDIR/); assert.strictEqual(cant[0].file, myRule);
  fs.rmdirSync(myRule); write(myRule, 'Lunch invites never matter to me.');
  // switched off: with no TL;DRs no rule is used, and one row says so; with Not for you alone off, a row before the rules
  const OFF = { name: 'needs you', source: 'your settings', description: 'Off: no TL;DRs, and nothing goes to Not for you (agents.needsYouTldr.enabled)', file: 'setting:agents.needsYouTldr.enabled' };
  const UP = { name: 'needs you', source: 'your settings', description: 'Off: nothing goes to Not for you, and the rules only shape the TL;DR (agents.needsYouFilter.enabled)', file: 'setting:agents.needsYouFilter.enabled' };
  const LUNCH = Object.assign({}, NONE, { description: 'Lunch invites never matter to me.' });
  for (const filter of [true, false]) assert.deepStrictEqual(needs({ tldr: false, filter, companyFile: acme }), [OFF], 'no TL;DRs, the filter ' + filter);
  assert.deepStrictEqual(needs({ filter: false, companyFile: acme }), [UP, LUNCH, ACME, SURE]);
  assert.deepStrictEqual(listRules({ tldr: false, home: ruleHome }), [AW, OFF], "the topic's row is as it was");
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
  assert.deepStrictEqual(listCompanySkills({ company: { name: 'Acme', skills: [] }, home }), []);
  // the company's skill catalog (an MCP server marked skillCatalog): one row first, with its switch; on and not yet
  // given to Claude (~/.claude.json) says so
  const server = { id: 'acme-mcp', name: 'Acme MCP', about: 'the Acme platform', skillCatalog: true };
  const withCatalog = { name: 'Acme', skills: [], mcpServers: [{ id: 'other', name: 'Other', about: '', skillCatalog: false }, server] };
  // named "<company>'s skills": the tree's node (note 101); `listable` when the company file says where its skills are
  // listed, with the groups shown first and open
  const catalogRow = (on, note, list = { listable: false, open: [] }) => ({ name: "Acme's skills", source: 'Acme', description: 'Skills found and fetched through Acme MCP (the Acme platform) as a task needs them, for Claude', file: '', files: [], catalog: { id: 'acme-mcp', on, server: 'Acme MCP', note, ...list } });
  assert.deepStrictEqual(listCompanySkills({ company: withCatalog, home }), [catalogRow(true, 'not connected yet')]);
  fs.writeFileSync(path.join(home, '.claude.json'), JSON.stringify({ mcpServers: { 'acme-mcp': { type: 'http', url: 'https://x' } } }));
  assert.deepStrictEqual(listCompanySkills({ company: withCatalog, home }), [catalogRow(true, '')]);
  require('../src/skillChoices').chooseCatalog(home, 'acme-mcp', false);
  assert.deepStrictEqual(listCompanySkills({ company: withCatalog, home }), [catalogRow(false, 'still in Claude Code')], 'off, and an entry of that name still there');
  fs.writeFileSync(path.join(home, '.claude.json'), '{}');
  assert.deepStrictEqual(listCompanySkills({ company: withCatalog, home }), [catalogRow(false, '')]);
  assert.strictEqual(listCompanySkills({ company: { ...withCatalog, skills: company.skills }, home })[0].name, "Acme's skills", 'first, before the skills');
  const listed = { ...withCatalog, mcpServers: [{ ...server, skillList: { url: 'https://mcp.example.com/skills/list', open: ['platform'] } }] };
  assert.deepStrictEqual(listCompanySkills({ company: listed, home }), [catalogRow(false, '', { listable: true, open: ['platform'] })]);
}

console.log('EXPLORER OK');
