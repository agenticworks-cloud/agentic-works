'use strict';
// The skill packs: plugin ids, a choice's settings, what a process loaded, install commands.
process.exitCode = 1;
const assert = require('assert');
const sp = require('../src/skillPacks');

const { execFileSync } = require('child_process');
assert.deepStrictEqual(sp.PACKS.map(p => p.id), ['tstack', 'pstack', 'superpowers', 'trivialpowers']);
assert.strictEqual(sp.NONE, 'none');
for (const id of ['trivialpowers', 'superpowers', 'pstack', 'none']) assert.ok(sp.isPack(id), id);
assert.ok(!sp.isPack('other') && !sp.isPack(undefined));
assert.strictEqual(sp.PACKS.find(p => p.id === 'pstack').entry, 'pstack:poteto-mode');
// the entry skill a Codex chat is told to open: Trivialpowers' Codex plugin is still named superpowers
assert.strictEqual(sp.PACKS.find(p => p.id === 'trivialpowers').codex.entry, 'superpowers:using-superpowers');
assert.strictEqual(sp.PACKS.find(p => p.id === 'pstack').codex.entry, 'pstack:poteto-mode');
// what each pack is, against the others: the words agreed with Sean (2026-12-26), Trivialpowers' his own; one for each
assert.deepStrictEqual(sp.ABOUT, {
  tstack: 'The lightest. A playbook for each request, as in pstack, but no spec or plan files, and the test comes after the fix.',
  pstack: "A playbook for each request, and no waiting for your OK. Unlike tstack, a bug fix starts with a failing test where that's quick.",
  superpowers: 'Design, plan, build, finish. Unlike pstack, it waits for your OK on the design and the plan, and every change starts with a test.',
  trivialpowers: 'The fullest. Superpowers, but the design has diagrams and is kept up to date during the build and indexed.',
  none: 'No pack. The agent works its own way, with just your own skills and rules.',
});
assert.deepStrictEqual(Object.keys(sp.ABOUT), [...sp.PACKS.map(p => p.id), sp.NONE]);

// ---- packOfPlugin
assert.strictEqual(sp.packOfPlugin('trivialpowers@trivialpowers-dev'), 'trivialpowers');
assert.strictEqual(sp.packOfPlugin('superpowers@acme-market'), 'superpowers');
assert.strictEqual(sp.packOfPlugin('superpowers@claude-plugins-official'), 'superpowers');
assert.strictEqual(sp.packOfPlugin('other@x'), null);
assert.strictEqual(sp.packOfPlugin(undefined), null);
// ruling 4: Trivialpowers' Codex plugin, until renamed; on Codex only
assert.strictEqual(sp.packOfPlugin('superpowers@superpowers-dev', 'codex'), 'trivialpowers');
assert.strictEqual(sp.packOfPlugin('superpowers@trivialpowers-dev', 'codex'), 'trivialpowers');
assert.strictEqual(sp.packOfPlugin('other@superpowers-dev', 'codex'), null);
assert.strictEqual(sp.packOfPlugin('superpowers@superpowers-dev', 'claude'), 'superpowers', 'on Claude a plugin is its name');
assert.strictEqual(sp.packOfPlugin('superpowers@superpowers-dev'), 'superpowers');
assert.strictEqual(sp.packOfPlugin('pstack@open-pstack', 'codex'), 'pstack');

// ---- claudeSettings
assert.deepStrictEqual(
  sp.claudeSettings('pstack', [{ id: 'trivialpowers@trivialpowers-dev' }, { id: 'pstack@open-pstack' }, { id: 'other@x' }]),
  { enabledPlugins: { 'trivialpowers@trivialpowers-dev': false, 'pstack@open-pstack': true } });
assert.deepStrictEqual(sp.claudeSettings('none', null), { enabledPlugins: {
  'trivialpowers@trivialpowers-dev': false, 'superpowers@claude-plugins-official': false, 'pstack@open-pstack': false } });
assert.deepStrictEqual(sp.claudeSettings('superpowers', null).enabledPlugins['superpowers@claude-plugins-official'], true);
// a known pack from another marketplace is kept under its real id
assert.deepStrictEqual(sp.claudeSettings('superpowers', [{ id: 'superpowers@acme-market' }, { id: 'pstack@open-pstack' }]),
  { enabledPlugins: { 'superpowers@acme-market': true, 'pstack@open-pstack': false } });
assert.deepStrictEqual(sp.claudeSettings('none', []), { enabledPlugins: {} });
// Claude Code's superpowers from a marketplace called superpowers-dev is Superpowers: Ruling 4 is Codex's
assert.deepStrictEqual(sp.claudeSettings('superpowers', [{ id: 'superpowers@superpowers-dev' }, { id: 'trivialpowers@trivialpowers-dev' }]),
  { enabledPlugins: { 'superpowers@superpowers-dev': true, 'trivialpowers@trivialpowers-dev': false } });

// ---- codexOverride
assert.strictEqual(sp.codexOverride('pstack', null),
  'plugins={"pstack@open-pstack"={enabled=true}, "superpowers@superpowers-dev"={enabled=false}}');
assert.strictEqual(sp.codexOverride('trivialpowers', [{ id: 'superpowers@superpowers-dev' }, { id: 'pstack@open-pstack' }]),
  'plugins={"superpowers@superpowers-dev"={enabled=true}, "pstack@open-pstack"={enabled=false}}');
assert.strictEqual(sp.codexOverride('none', []), 'plugins={}');

// ---- loadedPacks
assert.deepStrictEqual(sp.loadedPacks([{ name: 'trivialpowers:brainstorming' }, { name: 'pstack:poteto-mode' }, { name: 'trivialpowers:x' }, { name: 'init' }, { name: 'other:y' }]), ['trivialpowers', 'pstack']);
assert.deepStrictEqual(sp.loadedPacks([]), []);
assert.deepStrictEqual(sp.loadedPacks(undefined), []);

// ---- parseList: `claude plugin list --json`, 2.1.321
const RAW = `[
  {"id": "pstack@open-pstack", "version": "1.22.0", "scope": "user", "enabled": true, "installPath": "/x/pstack", "installedAt": "2026-12-06T15:37:35.191Z", "lastUpdated": "2026-12-06T15:37:35.191Z", "projectEnabled": false},
  {"id": "superpowers@claude-plugins-official", "version": "7.0.2", "scope": "user", "enabled": false, "installPath": "/x/sp", "installedAt": "2026-12-06T15:37:34.833Z", "lastUpdated": "2026-12-06T15:37:34.833Z", "projectEnabled": false},
  {"id": "trivialpowers@trivialpowers-dev", "version": "7.0.0-sean.4", "scope": "user", "enabled": true, "installPath": "/x/tp", "installedAt": "2026-12-06T15:37:33.558Z", "lastUpdated": "2026-12-06T15:37:33.558Z"}
]`;
const LISTED = [
  { id: 'pstack@open-pstack', name: 'pstack', enabled: true },
  { id: 'superpowers@claude-plugins-official', name: 'superpowers', enabled: false },
  { id: 'trivialpowers@trivialpowers-dev', name: 'trivialpowers', enabled: true },
];
assert.deepStrictEqual(sp.parseList(RAW), LISTED);
assert.deepStrictEqual(sp.parseList(JSON.parse(RAW)), LISTED);
assert.deepStrictEqual(sp.parseList('not json'), []);
assert.deepStrictEqual(sp.parseList('{}'), []);
// `codex plugin list --json` (0.159.0): an object, `installed` the plugins
const CODEX = '{\n  "installed": [\n    {"pluginId": "pstack@open-pstack", "name": "pstack", "marketplaceName": "open-pstack", "version": "1.22.0", "installed": true, "enabled": true},\n    {"pluginId": "superpowers@superpowers-dev", "name": "superpowers", "enabled": false}\n  ],\n  "available": []\n}';
const CODEX_LISTED = [{ id: 'pstack@open-pstack', name: 'pstack', enabled: true }, { id: 'superpowers@superpowers-dev', name: 'superpowers', enabled: false }];
assert.deepStrictEqual(sp.parseList(CODEX), CODEX_LISTED);
// readList: a list, empty or not, or null where the text is not one
assert.deepStrictEqual(sp.readList(RAW), LISTED);
assert.deepStrictEqual(sp.readList('WARNING: proceeding, even though we could not create PATH aliases\n' + CODEX), CODEX_LISTED);
assert.deepStrictEqual(sp.readList('[]'), []);
assert.deepStrictEqual(sp.readList('{"installed": [], "available": []}'), []);
for (const bad of ['', 'not json', '{}', '{"a": 1}', '[1', undefined]) assert.strictEqual(sp.readList(bad), null, String(bad));

// ---- off again after an install
assert.deepStrictEqual(sp.disableArgs('pstack'), ['plugin', 'disable', 'pstack@open-pstack']);
assert.deepStrictEqual(sp.disableArgs('superpowers'), ['plugin', 'disable', 'superpowers@claude-plugins-official']);
assert.strictEqual(sp.disableArgs('trivialpowers'), null);
assert.strictEqual(sp.codexOffId('pstack'), 'pstack@open-pstack');
for (const id of ['trivialpowers', 'superpowers', 'none']) assert.strictEqual(sp.codexOffId(id), null, id);
// what `codex plugin add` wrote in a scratch CODEX_HOME (0.159.0)
const TOML = '[marketplaces.open-pstack]\nsource_type = "git"\nsource = "https://x/open-pstack.git"\n\n[plugins."pstack@open-pstack"]\nenabled = true\n';
const ON = (t, e = false) => sp.setPluginEnabled(t, 'pstack@open-pstack', e);
assert.strictEqual(ON(TOML).text, TOML.replace('enabled = true', 'enabled = false'));
assert.strictEqual(sp.setPluginEnabled(TOML + '\n[plugins."other@x"]\nenabled = true\n', 'pstack@open-pstack', false).text, (TOML + '\n[plugins."other@x"]\nenabled = true\n').replace('enabled = true\n\n[plugins."other', 'enabled = false\n\n[plugins."other'), 'only that table');
assert.strictEqual(ON('model = "x"\n').text, 'model = "x"\n\n[plugins."pstack@open-pstack"]\nenabled = false\n', 'no table: added');
assert.strictEqual(ON('').text, '[plugins."pstack@open-pstack"]\nenabled = false\n');
assert.strictEqual(ON('[plugins."pstack@open-pstack"]\nsource = "a"\n\n[b]\nk = 1\n').text, '[plugins."pstack@open-pstack"]\nsource = "a"\nenabled = false\n\n[b]\nk = 1\n', 'table without the key: added to it');
assert.strictEqual(ON(TOML, true).text, TOML);
// the id in another spelling: nothing written, a reason
for (const alt of ["[plugins.'pstack@open-pstack']\nenabled = true\n", '[ plugins."pstack@open-pstack" ]\nenabled = true\n', '[plugins."pstack@open-pstack"] # added\nenabled = true\n', '[plugins]\n"pstack@open-pstack" = { enabled = true }\n', 'plugins = { "pstack@open-pstack" = { enabled = true } }\n']) {
  const r = ON(alt); assert.strictEqual(r.text, undefined, alt); assert(/pstack@open-pstack is in config.toml/.test(r.why), alt);
}
// a table with multi-line values is not edited; a trailing comment and the indent stay on a replaced key
for (const multi of ['[plugins."pstack@open-pstack"]\nargs = [\n  "a",\n]\n', '[plugins."pstack@open-pstack"]\nnote = """\nx\n"""\n', "[plugins.\"pstack@open-pstack\"]\nnote = '''\nx\n'''\n", '[plugins."pstack@open-pstack"]\nenabled = true\nt = {\n a = 1 }\n']) {
  const r = ON(multi); assert.strictEqual(r.text, undefined, multi); assert(/more than single-line/.test(r.why), multi);
}
assert.strictEqual(ON('[plugins."pstack@open-pstack"]\n  enabled = true # mine\nk = [1, 2]\n').text, '[plugins."pstack@open-pstack"]\n  enabled = false # mine\nk = [1, 2]\n');
// `"enabled"` is the key `enabled` too: refused, since a second one would make the file invalid TOML
for (const q of ['[plugins."pstack@open-pstack"]\n"enabled" = true\n', "[plugins.\"pstack@open-pstack\"]\n'enabled'=true\n", '[plugins."pstack@open-pstack"]\n  "enabled"=true # mine\n']) {
  const r = ON(q); assert.strictEqual(r.text, undefined, q); assert(/quoted/.test(r.why), q);
}
// CRLF files keep their endings
const CRLF = TOML.replace(/\n/g, '\r\n');
assert.strictEqual(ON(CRLF).text, CRLF.replace('enabled = true', 'enabled = false'));
assert.strictEqual(ON('model = "x"\r\n').text, 'model = "x"\r\n\r\n[plugins."pstack@open-pstack"]\r\nenabled = false\r\n');
assert.strictEqual(ON('[plugins."pstack@open-pstack"]\r\nsource = "a"\r\n').text, '[plugins."pstack@open-pstack"]\r\nsource = "a"\r\nenabled = false\r\n');

// ---- install commands
assert.deepStrictEqual(sp.installArgs('pstack'), [['plugin', 'marketplace', 'add', 'ericlitman/open-pstack'], ['plugin', 'install', 'pstack@open-pstack']]);
assert.deepStrictEqual(sp.installArgs('trivialpowers'), [['plugin', 'marketplace', 'add', 'agenticworks-cloud/trivialpowers'], ['plugin', 'install', 'trivialpowers@trivialpowers-dev']]);
assert.deepStrictEqual(sp.installArgs('superpowers')[1], ['plugin', 'install', 'superpowers@claude-plugins-official']);
assert.strictEqual(sp.installArgs('none'), null);
assert.deepStrictEqual(sp.codexInstallArgs('pstack'), [['plugin', 'marketplace', 'add', 'ericlitman/open-pstack'], ['plugin', 'add', 'pstack@open-pstack']]);
assert.deepStrictEqual(sp.codexInstallArgs('trivialpowers'), [['plugin', 'marketplace', 'add', 'agenticworks-cloud/trivialpowers'], ['plugin', 'add', 'superpowers@superpowers-dev']]);
assert.strictEqual(sp.codexInstallArgs('superpowers'), null);

// ---- the words
assert.strictEqual(sp.TELL_ON('pstack', 'pstack:x'), '[From the editor, not from the user: the skill pack pstack was switched on for this chat. Before anything else, invoke its skill pstack:x and follow it.]');
assert.strictEqual(sp.TELL_OFF('pstack'), '[From the editor, not from the user: the skill pack pstack was switched off for this chat. Its skills are no longer available. Do not follow its earlier instructions; work without it.]');

// ---- tstack
assert.ok(sp.isPack('tstack'));
assert.deepStrictEqual(['tstack', 'pstack', 'superpowers', 'trivialpowers', 'none', 'other'].map(sp.baseOf), ['pstack', 'pstack', 'superpowers', 'trivialpowers', 'none', 'other']);
assert.deepStrictEqual([sp.samePlugin('tstack'), sp.samePlugin('pstack'), sp.samePlugin('superpowers'), sp.samePlugin('none')], [['tstack', 'pstack'], ['tstack', 'pstack'], ['superpowers'], ['none']]);
// a plugin is read as a pack of its own, never as tstack
assert.strictEqual(sp.packOfPlugin('pstack@open-pstack'), 'pstack');
assert.strictEqual(sp.packOfPlugin('pstack@open-pstack', 'codex'), 'pstack');
// tstack: pstack's plugin on, the others off, the deny, and two hooks that print the rules
const T = sp.claudeSettings('tstack', null);
assert.deepStrictEqual(T.enabledPlugins, { 'pstack@open-pstack': true, 'superpowers@claude-plugins-official': false, 'trivialpowers@trivialpowers-dev': false });
assert.deepStrictEqual(T.permissions, { deny: ['Skill(pstack:tdd)'] });
assert.deepStrictEqual(Object.keys(T.hooks), ['SessionStart', 'SubagentStart']);
for (const ev of ['SessionStart', 'SubagentStart']) {
  assert.strictEqual(T.hooks[ev].length, 1); assert.strictEqual(T.hooks[ev][0].matcher, undefined, 'every source: startup, resume, clear, compact');
  const h = T.hooks[ev][0].hooks; assert.strictEqual(h.length, 1); assert.strictEqual(h[0].type, 'command');
  // no stdin: the hook never reads it, and writing to a command that has already exited is a race (EPIPE)
  const out = execFileSync('/bin/sh', ['-c', h[0].command], { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
  assert.deepStrictEqual(JSON.parse(out), { hookSpecificOutput: { hookEventName: ev, additionalContext: sp.TSTACK_RULES } });
}
assert.deepStrictEqual(sp.claudeSettings('tstack', [{ id: 'pstack@open-pstack' }, { id: 'trivialpowers@trivialpowers-dev' }]).enabledPlugins, { 'pstack@open-pstack': true, 'trivialpowers@trivialpowers-dev': false });
// pstack is as it was
assert.deepStrictEqual(sp.claudeSettings('pstack', null), { enabledPlugins: { 'pstack@open-pstack': true, 'superpowers@claude-plugins-official': false, 'trivialpowers@trivialpowers-dev': false } });
for (const id of ['superpowers', 'trivialpowers', 'none']) assert.deepStrictEqual(Object.keys(sp.claudeSettings(id, null)), ['enabledPlugins'], id);
// Codex
assert.strictEqual(sp.codexOverride('tstack', null), sp.codexOverride('pstack', null));
assert.strictEqual(sp.codexOverride('tstack', [{ id: 'pstack@open-pstack' }]), 'plugins={"pstack@open-pstack"={enabled=true}}');
assert.strictEqual(sp.codexSkillsOverride('tstack'), 'skills.config=[{name="pstack:tdd",enabled=false}]');
for (const id of ['pstack', 'superpowers', 'trivialpowers', 'none', undefined]) assert.strictEqual(sp.codexSkillsOverride(id), null, String(id));
// what loaded: the plugin as the chat's own choice of the two
assert.deepStrictEqual(sp.loadedPacks([{ name: 'pstack:poteto-mode' }], 'tstack'), ['tstack']);
assert.deepStrictEqual(sp.loadedPacks([{ name: 'pstack:poteto-mode' }, { name: 'trivialpowers:x' }], 'tstack'), ['tstack', 'trivialpowers']);
assert.deepStrictEqual(sp.loadedPacks([{ name: 'pstack:poteto-mode' }], 'trivialpowers'), ['pstack']);
assert.deepStrictEqual(sp.loadedPacks([{ name: 'pstack:poteto-mode' }]), ['pstack']);
// install: tstack is pstack's plugin
assert.deepStrictEqual([sp.installArgs('tstack'), sp.codexInstallArgs('tstack'), sp.disableArgs('tstack'), sp.codexOffId('tstack')], [sp.installArgs('pstack'), sp.codexInstallArgs('pstack'), sp.disableArgs('pstack'), sp.codexOffId('pstack')]);
// the shell quoting: any text, apostrophes and line breaks included
for (const text of ["it's", 'a\nb', "'", '%s %d', '$(true) `x` \\']) assert.deepStrictEqual(JSON.parse(execFileSync('/bin/sh', ['-c', sp.hookCommand('SessionStart', text)]).toString()).hookSpecificOutput.additionalContext, text);
// the words
assert.strictEqual(sp.TELL_RULES_ON, "[From the editor, not from the user: this chat's skill pack is now tstack. pstack stays on, with tstack's rules from now on.]");
assert.strictEqual(sp.TELL_RULES_OFF, "[From the editor, not from the user: this chat's skill pack is now pstack. pstack stays on, and tstack's rules no longer hold.]");
assert.strictEqual(sp.TELL_RULES('x'), "[From the editor, on the user's behalf: x]");
assert.strictEqual(sp.GAVE_WAY('tstack', 'Trivialpowers'), "New chats now start with tstack, the pack your company picked, in place of Trivialpowers, which you picked before. Pick on this chat's skill pack pill to change it.");
assert.ok(sp.TSTACK_RULES.startsWith("The user chose tstack for this chat") && sp.TSTACK_RULES.includes('pstack:tdd'));
// the pack new chats start with
const N = (pick, under, company) => sp.newChatPack({ pick, under, company });
assert.deepStrictEqual(N(undefined, undefined, ''), { pack: 'trivialpowers', gaveWay: false });
assert.deepStrictEqual(N(undefined, undefined, 'tstack'), { pack: 'tstack', gaveWay: false });
assert.deepStrictEqual(N(undefined, undefined, 'bogus'), { pack: 'trivialpowers', gaveWay: false });
assert.deepStrictEqual(N('pstack', undefined, ''), { pack: 'pstack', gaveWay: false });
assert.deepStrictEqual(N('trivialpowers', undefined, 'tstack'), { pack: 'tstack', gaveWay: true }, 'a pick kept from before this build gives way');
assert.deepStrictEqual(N('trivialpowers', '', 'tstack'), { pack: 'tstack', gaveWay: true }, 'a pick made while the company file named none gives way');
assert.deepStrictEqual(N('trivialpowers', 'tstack', 'tstack'), { pack: 'trivialpowers', gaveWay: false }, 'a pick made under a company default wins');
assert.deepStrictEqual(N('trivialpowers', 'tstack', 'pstack'), { pack: 'trivialpowers', gaveWay: false }, 'and keeps winning when the file names another');
assert.deepStrictEqual(N('tstack', '', 'tstack'), { pack: 'tstack', gaveWay: false }, 'the same pack: nothing to give way');
assert.deepStrictEqual(N('none', undefined, ''), { pack: 'none', gaveWay: false });

console.log('skillPacks ok');
process.exitCode = 0;
