'use strict';
// pstack's model sheet (note 116, pstack's model sheet): written for a Claude chat handed pstack, where its Claude folder
// has none. Every folder here is a temporary one, passed as `home` or `configDir`: the developer's ~/.claude is never read
// or written.
process.exitCode = 1;
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const PM = require('../src/pstackModels');
const { prepareFolder } = require('../src/profileFolder');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pstack-models-'));
let n = 0;
// a home of its own, with ~/.claude made unless `claude` is false
const newHome = ({ claude = true } = {}) => {
  const home = path.join(tmp, `home-${++n}`);
  fs.mkdirSync(claude ? path.join(home, '.claude') : home, { recursive: true });
  return home;
};
// a profile's folder as Agentic Works makes it, in that home's profiles folder
const profileDir = (home, id) => { const d = path.join(home, '.config', 'agentic-works', 'profiles', id, 'claude'); fs.mkdirSync(d, { recursive: true }); return d; };
const read = (p) => fs.readFileSync(p, 'utf8');
const there = (p) => { try { fs.lstatSync(p); return true; } catch { return false; } };
const LINE = '@~/.claude/pstack-models.md';
const notRoot = !(process.getuid && process.getuid() === 0);

// ---- the sheet: pstack's own format (its role defaults' title, header and prose), every role on the chat's own model.
// The roles are pstack 1.22.0's role defaults, in their order; a panel keeps its number of lanes, and the judge's pool is
// one entry, since an inherit-parent entry never judges.
{
  const lines = PM.SHEET_TEXT.split('\n');
  assert.strictEqual(lines[0], '# pstack model configuration');
  assert.strictEqual(lines[1], '# defaults: 3', 'the header that tells pstack the sheet is current');
  assert.ok(PM.SHEET_TEXT.endsWith('\n') && !PM.SHEET_TEXT.endsWith('\n\n'));
  assert.ok(PM.SHEET_TEXT.includes('`inherit-parent` and `auto` use the parent model natively'), "pstack's own prose");
  assert.ok(PM.SHEET_TEXT.includes('/setup-pstack'), 'says how to change it');
  const rows = lines.filter((l) => /^[a-z][a-z ,-]*: /.test(l)).map((l) => l.split(': '));
  assert.deepStrictEqual(rows.map(([role]) => role), ['feature, refactoring', 'bug-fix', 'perf-issue', 'hillclimb',
    'judgment and prose', 'arena runners', 'arena cross-judge pool', 'swarm workers', 'interrogate reviewers']);
  const lanes = Object.fromEntries(rows.map(([role, v]) => [role, v.split(', ')]));
  for (const [role, v] of Object.entries(lanes)) assert.ok(v.every((x) => x === 'inherit-parent'), role);
  assert.deepStrictEqual(Object.values(lanes).map((v) => v.length), [1, 1, 1, 1, 1, 3, 1, 1, 3]);
  // no line but the role rows and pstack's header has a colon, which pstack would read as a role row
  assert.deepStrictEqual(lines.filter((l) => l.includes(':')).length, rows.length + 1);
  assert.strictEqual(PM.SHEET, 'pstack-models.md');
}

// ---- what counts as CLAUDE.md importing a sheet already: an `@` path, in any spelling, whose last part is the sheet's name
{
  for (const t of [LINE, '@./pstack-models.md', '@pstack-models.md', '  @/opt/team/pstack-models.md  ', 'Models: @~/x/pstack-models.md here',
    'first\r\n@./pstack-models.md\r\n', '@C:\\Users\\me\\.claude\\pstack-models.md', '@~/my\\ configs/pstack-models.md',
    '@~/.claude/pstack-models.md#models']) assert.ok(PM.importsSheet(t), t);
  for (const t of ['', 'pstack-models.md', '@~/.claude/pstack-models.mdx', 'me@pstack-models.md', '@~/.claude/other.md',
    '@~/.claude/my-pstack-models.md', null, undefined]) {
    assert.ok(!PM.importsSheet(t), String(t));
  }
}

// ---- a code block, or an HTML block that only its closing ends, left open at the end: Claude Code reads no import there,
// and a blank line does not end them
{
  for (const t of ['```\ncode\n', 'Rules.\n~~~~\n```\n', '  ```js\nx\n', 'a\n```\nb\n```\n````\n', '```\n<!--\n']) {
    assert.strictEqual(PM.openAtEnd(t), 'a code block', JSON.stringify(t));
  }
  for (const t of ['<!-- notes\nmore\n', 'Rules.\n<pre>\nx\n', '<SCRIPT src="x">\n', '<style>\n\n', '<textarea>\n', '<?php\n', '<!DOCTYPE\n',
    '<![CDATA[\nx\n', '<!--\n```\n']) {
    assert.strictEqual(PM.openAtEnd(t), 'an HTML block', JSON.stringify(t));
  }
  for (const t of ['', 'Rules.\n', '```\ncode\n```\n', '~~~\n```\n~~~\n', '````\n```\n````\n', '    ```\nindented: not a fence\n',
    '``` not ` a fence\n', 'a\r\n```\r\nb\r\n```\r\n', '<!-- one line -->\n', '<!--\nnotes\n-->\n', '<pre>x</pre>\n', '<pre>\nx\n</pre>\n',
    '<presentation>\n', '<rules>\nBe brief.\n', '<details>\n', '<!DOCTYPE html>\n', '<?php x ?>\n', 'text <!-- inline\n']) {
    assert.strictEqual(PM.openAtEnd(t), null, JSON.stringify(t));
  }
}

// ---- the default folder, ~/.claude: the sheet there, and pstack's own line for it in its CLAUDE.md
{
  // no CLAUDE.md yet: one made, holding the line; both files the user's alone
  let home = newHome();
  let r = PM.ensureSheet({ home });
  const sheet = path.join(home, '.claude', 'pstack-models.md'), md = path.join(home, '.claude', 'CLAUDE.md');
  assert.deepStrictEqual(r, { wrote: true, sheet, claudeMd: md, into: md, late: [] });
  assert.strictEqual(read(sheet), PM.SHEET_TEXT);
  assert.strictEqual(read(md), LINE + '\n');
  assert.strictEqual(fs.statSync(sheet).mode & 0o777, 0o600);
  assert.strictEqual(fs.statSync(md).mode & 0o777, 0o600);
  // the next chat finds it: nothing written again
  assert.deepStrictEqual(PM.ensureSheet({ home }), { wrote: false, have: true });
  assert.strictEqual(read(md), LINE + '\n', 'one line only');

  // a CLAUDE.md of the user's: the line added at its end, after a blank line, in its own line endings. After an HTML
  // block or a table, a line with no blank one before it is read as part of that, and its import is not read.
  for (const [was, now] of [['Be brief.', 'Be brief.\n\n' + LINE + '\n'], ['Be brief.\n', 'Be brief.\n\n' + LINE + '\n'],
    ['Be brief.\n\n', 'Be brief.\n\n' + LINE + '\n'], ['<rules>\nBe brief.\n</rules>\n', '<rules>\nBe brief.\n</rules>\n\n' + LINE + '\n'],
    ['| a | b |\n| - | - |\n| 1 | 2 |', '| a | b |\n| - | - |\n| 1 | 2 |\n\n' + LINE + '\n'],
    ['Be brief.\r\nNo emoji.\r\n', 'Be brief.\r\nNo emoji.\r\n\r\n' + LINE + '\r\n'], ['', LINE + '\n']]) {
    home = newHome();
    const f = path.join(home, '.claude', 'CLAUDE.md');
    fs.writeFileSync(f, was, { mode: 0o644 });
    assert.strictEqual(PM.ensureSheet({ home }).wrote, true, JSON.stringify(was));
    assert.strictEqual(read(f), now, JSON.stringify(was));
    assert.strictEqual(fs.statSync(f).mode & 0o777, 0o644, 'its mode is left as it was');
  }

  // a home reached through a link (as /tmp is on macOS): a CLAUDE.md that is no link is not said to be one
  {
    const realHome = newHome(), linked = path.join(tmp, `linked-${++n}`);
    fs.symlinkSync(realHome, linked);
    fs.writeFileSync(path.join(realHome, '.claude', 'CLAUDE.md'), 'Be brief.\n');
    const r = PM.ensureSheet({ home: linked });
    assert.strictEqual(r.claudeMd, path.join(linked, '.claude', 'CLAUDE.md'));
    assert.strictEqual(r.into, r.claudeMd);
  }

  // an unset CLAUDE_CONFIG_DIR, in each form a process can have it, is the default folder
  for (const configDir of [undefined, null, '']) {
    home = newHome();
    assert.strictEqual(PM.ensureSheet({ home, configDir }).sheet, path.join(home, '.claude', 'pstack-models.md'), String(configDir));
  }
}

// ---- a sheet that is there already, or an import of one, is the user's: nothing is written or changed
{
  // a sheet, whatever it holds, even with no import of it
  let home = newHome();
  const dir = path.join(home, '.claude');
  fs.writeFileSync(path.join(dir, 'pstack-models.md'), 'mine\n');
  fs.writeFileSync(path.join(dir, 'CLAUDE.md'), 'Be brief.\n');
  assert.deepStrictEqual(PM.ensureSheet({ home }), { wrote: false, have: true });
  assert.strictEqual(read(path.join(dir, 'pstack-models.md')), 'mine\n');
  assert.strictEqual(read(path.join(dir, 'CLAUDE.md')), 'Be brief.\n');
  // a link where the sheet goes, even one to nothing
  home = newHome();
  fs.symlinkSync(path.join(home, 'gone.md'), path.join(home, '.claude', 'pstack-models.md'));
  assert.deepStrictEqual(PM.ensureSheet({ home }), { wrote: false, have: true });
  // an import of a sheet kept somewhere else: no sheet made beside it
  home = newHome();
  fs.writeFileSync(path.join(home, '.claude', 'CLAUDE.md'), 'Be brief.\n@/opt/team/pstack-models.md\n');
  assert.deepStrictEqual(PM.ensureSheet({ home }), { wrote: false, have: true });
  assert.ok(!there(path.join(home, '.claude', 'pstack-models.md')));
  assert.strictEqual(read(path.join(home, '.claude', 'CLAUDE.md')), 'Be brief.\n@/opt/team/pstack-models.md\n');
  // the way back to pstack's defaults: the sheet deleted, its line kept. pstack then has no sheet, and none is written again
  home = newHome();
  assert.strictEqual(PM.ensureSheet({ home }).wrote, true);
  fs.rmSync(path.join(home, '.claude', 'pstack-models.md'));
  assert.deepStrictEqual(PM.ensureSheet({ home }), { wrote: false, have: true });
  assert.ok(!there(path.join(home, '.claude', 'pstack-models.md')));
}

// ---- a profile's folder that Agentic Works made: its shared entries are links to ~/.claude's, and a file made in it is
// moved into ~/.claude at its next start, over an older one. So the sheet and the line go in ~/.claude, with links to both.
{
  // its CLAUDE.md a link to ~/.claude's, as prepareFolder makes it
  let home = newHome();
  let dir = profileDir(home, 'p-1');
  const shared = path.join(home, '.claude', 'CLAUDE.md'), sheet = path.join(home, '.claude', 'pstack-models.md');
  fs.writeFileSync(shared, 'Be brief.\n');
  fs.symlinkSync(shared, path.join(dir, 'CLAUDE.md'));
  let r = PM.ensureSheet({ home, configDir: dir });
  assert.deepStrictEqual(r, { wrote: true, sheet, claudeMd: shared, into: shared, late: [] });
  assert.strictEqual(read(shared), 'Be brief.\n\n' + LINE + '\n');
  assert.ok(fs.lstatSync(path.join(dir, 'CLAUDE.md')).isSymbolicLink(), 'the link stays a link');
  assert.strictEqual(fs.readlinkSync(path.join(dir, 'pstack-models.md')), sheet, 'and the sheet is linked in, as prepareFolder would');
  assert.deepStrictEqual(PM.ensureSheet({ home, configDir: dir }), { wrote: false, have: true }, 'the profile finds it');
  assert.deepStrictEqual(PM.ensureSheet({ home }), { wrote: false, have: true }, 'as does ~/.claude');

  // none in the profile's folder, and the user's ~/.claude/CLAUDE.md older than any file made now (restored from a
  // backup, say): the profile's next start keeps the user's file whole, with the line
  home = newHome();
  dir = profileDir(home, 'p-2');
  const mine = path.join(home, '.claude', 'CLAUDE.md');
  fs.writeFileSync(mine, '# My rules\n- Never push to main.\n');
  fs.utimesSync(mine, new Date('2020-01-01'), new Date('2020-01-01'));
  r = PM.ensureSheet({ home, configDir: dir });
  assert.strictEqual(r.wrote, true);
  assert.strictEqual(r.claudeMd, mine);
  assert.strictEqual(fs.readlinkSync(path.join(dir, 'CLAUDE.md')), mine, "the profile gets a link to ~/.claude's, not a file of its own");
  const pr = prepareFolder(dir, '~/.claude', home);
  assert.deepStrictEqual(pr.failed, []);
  assert.strictEqual(read(mine), '# My rules\n- Never push to main.\n\n' + LINE + '\n', "the user's file kept whole");
  assert.ok(!pr.merged.includes('CLAUDE.md') && !pr.merged.includes('pstack-models.md'), 'nothing to merge');
  assert.strictEqual(fs.readlinkSync(path.join(dir, 'CLAUDE.md')), mine, 'the links stay');
  assert.deepStrictEqual(PM.ensureSheet({ home, configDir: dir }), { wrote: false, have: true });

  // no CLAUDE.md anywhere: ~/.claude's made, and linked into the profile; its next start keeps both
  home = newHome();
  dir = profileDir(home, 'p-3');
  r = PM.ensureSheet({ home, configDir: dir });
  assert.strictEqual(read(path.join(home, '.claude', 'CLAUDE.md')), LINE + '\n');
  assert.strictEqual(read(path.join(dir, 'CLAUDE.md')), LINE + '\n', 'read through its link');
  assert.deepStrictEqual(prepareFolder(dir, '~/.claude', home).failed, []);
  assert.strictEqual(read(path.join(home, '.claude', 'CLAUDE.md')), LINE + '\n');
  assert.strictEqual(read(path.join(home, '.claude', 'pstack-models.md')), PM.SHEET_TEXT);

  // a sheet in the profile's own folder (pstack's setup run there) is one: nothing goes in ~/.claude
  home = newHome();
  dir = profileDir(home, 'p-4');
  fs.writeFileSync(path.join(home, '.claude', 'CLAUDE.md'), 'Be brief.\n');
  fs.symlinkSync(path.join(home, '.claude', 'CLAUDE.md'), path.join(dir, 'CLAUDE.md'));
  fs.writeFileSync(path.join(dir, 'pstack-models.md'), 'mine\n');
  assert.deepStrictEqual(PM.ensureSheet({ home, configDir: dir }), { wrote: false, have: true });
  assert.ok(!there(path.join(home, '.claude', 'pstack-models.md')));
  assert.strictEqual(read(path.join(home, '.claude', 'CLAUDE.md')), 'Be brief.\n');

  // its CLAUDE.md a file of its own, or a link elsewhere, until its next start links it: left alone, and said why
  for (const make of [(f) => fs.writeFileSync(f, 'Profile rules.\n'), (f) => { fs.writeFileSync(f + '.x', 'Elsewhere.\n'); fs.symlinkSync(f + '.x', f); }]) {
    home = newHome();
    dir = profileDir(home, 'p-5');
    make(path.join(dir, 'CLAUDE.md'));
    r = PM.ensureSheet({ home, configDir: dir });
    assert.strictEqual(r.wrote, false);
    assert.match(r.why, /is not yet a link to .*the profile's next start links it/);
    assert.ok(!there(path.join(home, '.claude', 'pstack-models.md')) && !there(path.join(dir, 'pstack-models.md')));
    assert.ok(!there(path.join(home, '.claude', 'CLAUDE.md')));
  }

  // ~/.claude not there: nothing to share, so nothing written
  home = newHome({ claude: false });
  dir = profileDir(home, 'p-6');
  r = PM.ensureSheet({ home, configDir: dir });
  assert.match(r.why, /whose files the profile's folder shares, is not there/);
  assert.ok(!there(path.join(dir, 'CLAUDE.md')) && !there(path.join(home, '.claude')));
}

// ---- a folder of the user's own (CLAUDE_CONFIG_DIR outside the profiles folder): as pstack's setup does
{
  // with a CLAUDE.md of its own, or none: the sheet in that folder, and pstack's relative line
  for (const own of ['Profile rules.\n', null]) {
    const home = newHome();
    const dir = path.join(home, 'mine', 'claude');
    fs.mkdirSync(dir, { recursive: true });
    if (own !== null) fs.writeFileSync(path.join(dir, 'CLAUDE.md'), own);
    const r = PM.ensureSheet({ home, configDir: dir });
    assert.deepStrictEqual(r, { wrote: true, sheet: path.join(dir, 'pstack-models.md'), claudeMd: path.join(dir, 'CLAUDE.md'), into: path.join(dir, 'CLAUDE.md'), late: [] });
    assert.strictEqual(read(path.join(dir, 'CLAUDE.md')), (own ? own + '\n' : '') + '@./pstack-models.md\n');
    assert.strictEqual(read(r.sheet), PM.SHEET_TEXT);
    assert.ok(!there(path.join(home, '.claude', 'pstack-models.md')), "~/.claude's is not written");
  }

  // its CLAUDE.md a link to a file in the folder itself: the line goes through it
  let home = newHome();
  let dir = path.join(home, 'mine', 'claude');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'AGENTS.md'), 'Shared rules.\n');
  fs.symlinkSync('AGENTS.md', path.join(dir, 'CLAUDE.md'));
  let r = PM.ensureSheet({ home, configDir: dir });
  assert.strictEqual(r.wrote, true);
  assert.strictEqual(r.into, fs.realpathSync(path.join(dir, 'AGENTS.md')));
  assert.strictEqual(read(path.join(dir, 'AGENTS.md')), 'Shared rules.\n\n@./pstack-models.md\n');
  assert.strictEqual(r.sheet, path.join(dir, 'pstack-models.md'));

  // a link to ~/.claude's CLAUDE.md: as ~/.claude, so the folder and ~/.claude read one sheet
  home = newHome();
  dir = path.join(home, 'mine', 'claude');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(home, '.claude', 'CLAUDE.md'), 'Be brief.\n');
  fs.symlinkSync(path.join(home, '.claude', 'CLAUDE.md'), path.join(dir, 'CLAUDE.md'));
  r = PM.ensureSheet({ home, configDir: dir });
  assert.strictEqual(r.sheet, path.join(home, '.claude', 'pstack-models.md'));
  assert.strictEqual(read(path.join(home, '.claude', 'CLAUDE.md')), 'Be brief.\n\n' + LINE + '\n');

  // a link outside both folders: left alone, and said why
  home = newHome();
  dir = path.join(home, 'mine', 'claude');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(home, 'elsewhere'));
  fs.writeFileSync(path.join(home, 'elsewhere', 'CLAUDE.md'), 'Kept elsewhere.\n');
  fs.symlinkSync(path.join(home, 'elsewhere', 'CLAUDE.md'), path.join(dir, 'CLAUDE.md'));
  r = PM.ensureSheet({ home, configDir: dir });
  assert.strictEqual(r.wrote, false);
  assert.match(r.why, /CLAUDE\.md is a link to .*elsewhere.*, outside that folder and /);
  assert.strictEqual(read(path.join(home, 'elsewhere', 'CLAUDE.md')), 'Kept elsewhere.\n');
  assert.ok(!there(path.join(dir, 'pstack-models.md')) && !there(path.join(home, 'elsewhere', 'pstack-models.md')));
}

// ---- the default folder's CLAUDE.md kept elsewhere (dotfiles) and linked: the line goes in through the link, and the
// file it went in is said
{
  const home = newHome();
  fs.mkdirSync(path.join(home, 'dotfiles'));
  const real = path.join(home, 'dotfiles', 'CLAUDE.md');
  fs.writeFileSync(real, 'Be brief.\n');
  fs.symlinkSync(real, path.join(home, '.claude', 'CLAUDE.md'));
  const r = PM.ensureSheet({ home });
  assert.strictEqual(r.sheet, path.join(home, '.claude', 'pstack-models.md'));
  assert.strictEqual(r.claudeMd, path.join(home, '.claude', 'CLAUDE.md'));
  assert.strictEqual(r.into, fs.realpathSync(real));
  assert.strictEqual(read(real), 'Be brief.\n\n' + LINE + '\n');
  assert.ok(fs.lstatSync(path.join(home, '.claude', 'CLAUDE.md')).isSymbolicLink());
}

// ---- refused, with a reason and nothing made
{
  // a folder that is not there, or not a full path
  let home = newHome({ claude: false });
  let r = PM.ensureSheet({ home });
  assert.strictEqual(r.wrote, false);
  assert.match(r.why, /is not there/);
  assert.ok(!there(path.join(home, '.claude')), '~/.claude is not made');
  r = PM.ensureSheet({ home, configDir: path.join(home, 'missing') });
  assert.match(r.why, /is not there/);
  r = PM.ensureSheet({ home, configDir: 'relative/claude' });
  assert.match(r.why, /not a full path/);
  // a folder where CLAUDE.md should be; a link to nothing
  home = newHome();
  fs.mkdirSync(path.join(home, '.claude', 'CLAUDE.md'));
  r = PM.ensureSheet({ home });
  assert.match(r.why, /CLAUDE\.md is not a plain file/);
  assert.ok(!there(path.join(home, '.claude', 'pstack-models.md')));
  home = newHome();
  fs.symlinkSync(path.join(home, 'gone.md'), path.join(home, '.claude', 'CLAUDE.md'));
  r = PM.ensureSheet({ home });
  assert.match(r.why, /CLAUDE\.md is a link to nothing/);
  assert.ok(!there(path.join(home, 'gone.md')) && !there(path.join(home, '.claude', 'pstack-models.md')));
  // a CLAUDE.md that ends inside a code block, or an HTML comment left open, where the import would not be read
  for (const [text, open] of [['Run:\n```\nmake test\n', 'a code block'], ['Rules.\n<!-- to do\n', 'an HTML block']]) {
    home = newHome();
    fs.writeFileSync(path.join(home, '.claude', 'CLAUDE.md'), text);
    r = PM.ensureSheet({ home });
    assert.strictEqual(r.why, `${path.join(home, '.claude', 'CLAUDE.md')} ends inside ${open}, where an import is not read`);
    assert.strictEqual(read(path.join(home, '.claude', 'CLAUDE.md')), text);
    assert.ok(!there(path.join(home, '.claude', 'pstack-models.md')));
  }
  // a pipe where CLAUDE.md should be: not read, which would wait for a writer
  home = newHome();
  let fifo = true;
  try { execFileSync('mkfifo', [path.join(home, '.claude', 'CLAUDE.md')]); } catch { fifo = false; }
  if (fifo) {
    r = PM.ensureSheet({ home });
    assert.match(r.why, /CLAUDE\.md is not a plain file/);
  }
}

// ---- what the chat is told: the sheet and the file that imports it, the file the line went in where that is a link,
// and, where a profile's link could not be made, that the next chat started on the profile has it
{
  const home = '/home/u';
  const base = { wrote: true, sheet: '/home/u/.claude/pstack-models.md', claudeMd: '/home/u/.claude/CLAUDE.md', into: '/home/u/.claude/CLAUDE.md', late: [] };
  assert.strictEqual(PM.writtenLine(base, home), "pstack runs every role on this chat's own model: its model sheet, "
    + '~/.claude/pstack-models.md, was written, and ~/.claude/CLAUDE.md imports it. /pstack:setup-pstack changes it.');
  assert.strictEqual(PM.writtenLine({ ...base, into: '/home/u/dotfiles/CLAUDE.md' }, home), "pstack runs every role on this chat's own model: "
    + 'its model sheet, ~/.claude/pstack-models.md, was written, and ~/.claude/CLAUDE.md, a link to ~/dotfiles/CLAUDE.md, imports it. '
    + '/pstack:setup-pstack changes it.');
  assert.strictEqual(PM.writtenLine({ ...base, sheet: '/srv/c/pstack-models.md', claudeMd: '/srv/c/CLAUDE.md', into: '/srv/c/CLAUDE.md' }, home),
    "pstack runs every role on this chat's own model: its model sheet, /srv/c/pstack-models.md, was written, and /srv/c/CLAUDE.md imports it. "
    + '/pstack:setup-pstack changes it.', 'a path outside the home stays whole');
  const late = { ...base, late: [{ name: 'CLAUDE.md', dest: '/home/u/p/claude/CLAUDE.md', why: 'EACCES' }] };
  assert.strictEqual(PM.writtenLine(late, home), "pstack's model sheet, ~/.claude/pstack-models.md, was written, and ~/.claude/CLAUDE.md imports "
    + "it, but this profile's folder could not link it yet: the next chat started on this profile runs every pstack role on its own model. "
    + '/pstack:setup-pstack changes it.');
  // the sheet's link alone failing: the chat still has the import, which names the sheet by its full path
  assert.strictEqual(PM.writtenLine({ ...base, late: [{ name: 'pstack-models.md', dest: '/x', why: 'EACCES' }] }, home), PM.writtenLine(base, home));
}

// ---- a profile's folder where the links can't be made: written in ~/.claude all the same, the failures said, and the
// profile's next start links them
if (notRoot) {
  const home = newHome();
  const dir = profileDir(home, 'p-7');
  fs.chmodSync(dir, 0o500);
  const r = PM.ensureSheet({ home, configDir: dir });
  fs.chmodSync(dir, 0o700);
  assert.strictEqual(r.wrote, true);
  assert.deepStrictEqual(r.late.map((l) => [l.name, l.dest, l.why]), [['CLAUDE.md', path.join(dir, 'CLAUDE.md'), 'EACCES'],
    ['pstack-models.md', path.join(dir, 'pstack-models.md'), 'EACCES']]);
  assert.strictEqual(read(path.join(home, '.claude', 'CLAUDE.md')), LINE + '\n');
  assert.deepStrictEqual(prepareFolder(dir, '~/.claude', home).failed, []);
  assert.strictEqual(read(path.join(dir, 'CLAUDE.md')), LINE + '\n', 'linked by its next start');
}

// ---- a CLAUDE.md that can be read but not written: no sheet is left behind without its import
if (notRoot) {
  const home = newHome();
  const md = path.join(home, '.claude', 'CLAUDE.md');
  fs.writeFileSync(md, 'Read only.\n', { mode: 0o400 });
  const r = PM.ensureSheet({ home });
  assert.strictEqual(r.wrote, false);
  assert.match(r.why, /CLAUDE\.md can't be written/);
  assert.ok(!there(path.join(home, '.claude', 'pstack-models.md')), 'the sheet is taken back');
  assert.strictEqual(read(md), 'Read only.\n');
}

fs.rmSync(tmp, { recursive: true, force: true });
process.exitCode = 0;
console.log('pstackModels OK');
