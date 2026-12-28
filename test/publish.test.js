'use strict';
// Publish: the company file in use and the person's choices as one file (src/publish.js; note 822).
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readCompany } = require('../src/company');
const { unpack } = require('../src/companyArchive');
const { findSecrets } = require('../parts/agents/src/secretCheck');
const { gather, build, writeOut, ACTIVITY_BAR_KEY } = require('../src/publish');

const top = fs.mkdtempSync(path.join(os.tmpdir(), 'aw-publish-'));
process.on('exit', () => fs.rmSync(top, { recursive: true, force: true }));
let n = 0;
const tmp = () => { const d = path.join(top, String(n++)); fs.mkdirSync(d, { recursive: true }); return d; };
const put = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const VERSION = require('../package.json').version;

// A company folder: company.json beside its icons, a skill folder and hooks; a key file and programs named by ~ or
// absolute paths, and one hook outside the folder.
function companyDir(extra = {}) {
  const home = tmp();
  const dir = path.join(home, 'acme');
  const raw = {
    name: 'Acme',
    version: 3,
    icons: { claude: 'icons/claude.svg' },
    skills: [{ id: 'acme-review', source: 'skills/acme-review' }],
    hooks: [
      { id: 'guard', event: 'PreToolUse', source: 'hooks/guard.js' },
      { id: 'far', event: 'Stop', source: '../outside/far.js' },
      { id: 'mine', event: 'Stop', source: '~/hooks/mine.js' },
    ],
    gateway: { name: 'Acme gateway', baseUrls: ['https://llm.example.com'], keyPage: 'https://llm.example.com/key',
      keyFiles: ['~/.acme/key'], keyCommand: ['/usr/local/bin/acme-key', '--print'] },
    mcpServers: [{ id: 'acme-jira', name: 'Acme Jira', about: 'tickets', register: { type: 'http', url: 'https://jira.example.com/mcp' },
      connect: { kind: 'none', doneWhen: { file: '~/.acme/jira.json' }, keep: { renew: ['~/bin/renew', '--x'] } } },
    { id: 'acme-mail', name: 'Acme Mail', about: 'mail', register: { type: 'http', url: 'https://mail.example.com/mcp' },
      connect: { kind: 'none', doneWhen: { file: '~/.acme/mail.json' }, keep: { renew: ['/opt/acme/renew-mail'] } } }],
    parts: { repos: false },
    statusBar: true,
    activityBar: ['explorer', 'search', 'ai'],
    ...extra,
  };
  put(path.join(dir, 'company.json'), JSON.stringify(raw, null, 2));
  put(path.join(dir, 'icons', 'claude.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
  put(path.join(dir, 'skills', 'acme-review', 'SKILL.md'), '---\nname: acme-review\n---\nReview the change.\n');
  put(path.join(dir, 'skills', 'acme-review', 'ref', 'x.md'), 'More.\n');
  put(path.join(dir, 'skills', 'acme-review', 'logo.png'), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 1, 2, 3]));
  put(path.join(dir, 'hooks', 'guard.js'), 'process.stdout.write("{}");\n');
  put(path.join(dir, 'unrelated.txt'), 'not named by the company file\n');
  put(path.join(home, 'outside', 'far.js'), '// outside\n');
  const companyPath = path.join(dir, 'company.json');
  const r = readCompany(companyPath, { home });
  assert.ok(r.ok, r.error);
  return { home, dir, companyPath, company: r.company };
}

const noChoices = { chosen: {}, written: {} };
const noBar = () => null;
const builtJson = (buffer) => {
  const out = tmp();
  const r = unpack(buffer, out);
  assert.ok(r.ok, r.error);
  return { dir: out, json: JSON.parse(fs.readFileSync(path.join(out, 'company.json'), 'utf8')) };
};

(async () => {
  // carries relative files and lists ~ paths
  {
    const c = companyDir();
    const g = gather({ company: c.company, companyPath: c.companyPath, choices: noChoices, readActivityBar: noBar });
    assert.strictEqual(g.json.name, 'Acme');
    assert.deepStrictEqual(g.files.map((f) => f.name).sort(), ['hooks/guard.js', 'icons/claude.svg',
      'skills/acme-review/SKILL.md', 'skills/acme-review/logo.png', 'skills/acme-review/ref/x.md']);
    for (const f of g.files) assert.strictEqual(f.path, path.join(c.dir, ...f.name.split('/')));
    assert.deepStrictEqual([...g.mustBeThere].sort(), ['../outside/far.js', '/usr/local/bin/acme-key', '~/.acme/key',
      '~/hooks/mine.js', '~/.acme/jira.json', '~/bin/renew', '~/.acme/mail.json', '/opt/acme/renew-mail'].sort());
    assert.deepStrictEqual(g.changes, []);
    const b = build({ gathered: g, keep: [], findSecrets });
    assert.ok(b.ok, b.error);
    const out = builtJson(b.buffer);
    for (const f of g.files) assert.deepStrictEqual(fs.readFileSync(path.join(out.dir, ...f.name.split('/'))), fs.readFileSync(f.path));
    assert.strictEqual(fs.existsSync(path.join(out.dir, 'unrelated.txt')), false);
    assert.strictEqual(fs.existsSync(path.join(out.dir, 'outside')), false);
    // the paths stay as written, so the unpacked file reads as the original did
    assert.deepStrictEqual(out.json.hooks, JSON.parse(fs.readFileSync(c.companyPath, 'utf8')).hooks);
    const again = readCompany(path.join(out.dir, 'company.json'), { home: c.home });
    assert.ok(again.ok, again.error);
    assert.strictEqual(again.company.icons.claude.light, path.join(out.dir, 'icons', 'claude.svg'));
  }

  // the program for days off is one of the paths a colleague has to have (note 314)
  {
    const c = companyDir({ teams: { timeOff: { name: 'Acme HR', command: ['~/.local/bin/acme-hr', 'time-off'] } } });
    assert.ok(gather({ company: c.company, companyPath: c.companyPath, choices: noChoices, readActivityBar: noBar }).mustBeThere.includes('~/.local/bin/acme-hr'));
  }

  // stops on a secret in a carried file
  {
    const c = companyDir();
    put(path.join(c.dir, 'hooks', 'guard.js'), `const token = "ghp_${'A1b2'.repeat(9)}";\n`);
    const g = gather({ company: c.company, companyPath: c.companyPath, choices: noChoices, readActivityBar: noBar });
    const b = build({ gathered: g, keep: [], findSecrets });
    assert.strictEqual(b.ok, false);
    assert.strictEqual(b.error, 'a key or token in hooks/guard.js');
    assert.strictEqual(b.buffer, undefined);
    // a binary file is not read as text; a secret in the company file itself stops it too
    const c2 = companyDir({ gateway: { name: 'Acme gateway', baseUrls: ['https://llm.example.com'],
      keyPage: 'https://llm.example.com/key', env: { API_TOKEN: `x7Kp2mQ9${'vL4w'.repeat(2)}` } } });
    const g2 = gather({ company: c2.company, companyPath: c2.companyPath, choices: noChoices, readActivityBar: noBar });
    assert.deepStrictEqual(build({ gathered: g2, keep: [], findSecrets }), { ok: false, error: 'a key or token in company.json' });
    const cBin = companyDir();
    put(path.join(cBin.dir, 'skills', 'acme-review', 'logo.png'), Buffer.concat([Buffer.from([0x89, 0]), Buffer.from(`ghp_${'A1b2'.repeat(9)}`)]));
    const g3 = gather({ company: cBin.company, companyPath: cBin.companyPath, choices: noChoices, readActivityBar: noBar });
    assert.ok(build({ gathered: g3, keep: [], findSecrets }).ok, 'a binary file is not read as text');
    // a file named beside it that isn't there stops it too
    fs.rmSync(path.join(cBin.dir, 'hooks', 'guard.js'));
    const g4 = gather({ company: cBin.company, companyPath: cBin.companyPath, choices: noChoices, readActivityBar: noBar });
    assert.deepStrictEqual(g4.missing, ['hooks/guard.js']);
    assert.deepStrictEqual(build({ gathered: g4, keep: [], findSecrets }), { ok: false, error: 'hooks/guard.js is not beside the company file' });
  }

  // a link inside the folder to a file or folder outside it is not carried: it is listed as one that must be there
  {
    const c = companyDir();
    const outside = path.join(c.home, 'secret-stuff');
    put(path.join(outside, 'notes.md'), 'private\n');
    let linked = true;
    try {
      fs.symlinkSync(path.join(outside, 'notes.md'), path.join(c.dir, 'skills', 'acme-review', 'notes.md'));
      fs.symlinkSync(outside, path.join(c.dir, 'skills', 'acme-review', 'more'));
      fs.symlinkSync(path.join(c.home, 'outside', 'far.js'), path.join(c.dir, 'hooks', 'linked.js'));
      // a link that stays inside the folder is carried
      fs.symlinkSync(path.join(c.dir, 'icons', 'claude.svg'), path.join(c.dir, 'skills', 'acme-review', 'icon.svg'));
    } catch (err) {
      linked = false;
      console.log(`skip: links can't be made here (${err.code})`);
    }
    if (linked) {
      const raw = JSON.parse(fs.readFileSync(c.companyPath, 'utf8'));
      raw.hooks.push({ id: 'linked', event: 'Stop', source: 'hooks/linked.js' });
      fs.writeFileSync(c.companyPath, JSON.stringify(raw));
      const company = readCompany(c.companyPath, { home: c.home }).company;
      const g = gather({ company, companyPath: c.companyPath, choices: noChoices, readActivityBar: noBar });
      const names = g.files.map((f) => f.name);
      assert.ok(names.includes('skills/acme-review/icon.svg'), names.join());
      for (const n of ['skills/acme-review/notes.md', 'skills/acme-review/more/notes.md', 'hooks/linked.js']) {
        assert.ok(!names.includes(n), `${n} not carried`);
      }
      for (const n of ['skills/acme-review/notes.md', 'skills/acme-review/more', 'hooks/linked.js']) {
        assert.ok(g.mustBeThere.includes(n), `${n} in mustBeThere: ${g.mustBeThere.join()}`);
      }
      const { dir } = builtJson(build({ gathered: g, keep: [], findSecrets }).buffer);
      assert.strictEqual(fs.existsSync(path.join(dir, 'skills', 'acme-review', 'notes.md')), false);
    }
  }

  // version is one more
  {
    const c = companyDir();
    const g = gather({ company: c.company, companyPath: c.companyPath, choices: noChoices, readActivityBar: noBar });
    const before = Date.now();
    const b = build({ gathered: g, keep: [], findSecrets });
    assert.strictEqual(b.version, 4);
    const { json } = builtJson(b.buffer);
    assert.strictEqual(json.version, 4);
    assert.strictEqual(json.published.by, VERSION);
    assert.ok(new Date(json.published.at).getTime() >= before - 1000);
    assert.strictEqual(new Date(json.published.at).toISOString(), json.published.at);
    // a company.json without a version is 0
    const c0 = companyDir({ version: undefined });
    const g0 = gather({ company: c0.company, companyPath: c0.companyPath, choices: noChoices, readActivityBar: noBar });
    assert.strictEqual(build({ gathered: g0, keep: [], findSecrets }).version, 1);
  }

  // needs a name without a company file
  {
    const choices = { chosen: { 'agenticWorks.jira.enabled': false }, written: {} };
    const g = gather({ company: null, companyPath: null, choices, readActivityBar: () => ['explorer', 'ai'] });
    assert.strictEqual(g.json, null);
    assert.deepStrictEqual(g.files, []);
    assert.deepStrictEqual(g.mustBeThere, []);
    const no = build({ gathered: g, keep: ['agenticWorks.jira.enabled'], findSecrets });
    assert.strictEqual(no.ok, false);
    assert.match(no.error, /name/);
    const b = build({ gathered: g, keep: ['agenticWorks.jira.enabled', ACTIVITY_BAR_KEY], name: 'Acme', findSecrets });
    assert.ok(b.ok, b.error);
    assert.strictEqual(b.version, 1);
    const { json } = builtJson(b.buffer);
    assert.deepStrictEqual({ ...json, published: null }, { name: 'Acme', parts: { jira: false }, activityBar: ['explorer', 'ai'],
      version: 1, published: null });
    assert.ok(readCompany(builtJson(b.buffer).dir + '/company.json').ok);
  }

  // a change left out is not in the file
  {
    const c = companyDir();
    const choices = { chosen: { 'agenticWorks.repos.enabled': true, 'workbench.statusBar.visible': false,
      'agenticWorks.agents.codexTabButton': false, 'agenticWorks.getStarted.stepsOff': ['codebase'], activityBar: ['explorer', 'ai'] },
    written: {} };
    const g = gather({ company: c.company, companyPath: c.companyPath, choices, readActivityBar: noBar });
    assert.deepStrictEqual(g.changes.map((x) => x.key).sort(), [ACTIVITY_BAR_KEY, 'agenticWorks.agents.codexTabButton',
      'agenticWorks.getStarted.stepsOff', 'agenticWorks.repos.enabled', 'workbench.statusBar.visible'].sort());
    const keep = ['agenticWorks.repos.enabled', 'agenticWorks.agents.codexTabButton'];
    const { json } = builtJson(build({ gathered: g, keep, findSecrets }).buffer);
    assert.deepStrictEqual(json.parts, { repos: true });
    assert.deepStrictEqual(json.newTabs, { codex: false });
    assert.strictEqual(json.statusBar, true, 'the company value stays');
    assert.deepStrictEqual(json.activityBar, ['explorer', 'search', 'ai'], 'the company value stays');
    assert.strictEqual('stepsOff' in json, false);
    const all = builtJson(build({ gathered: g, keep: g.changes.map((x) => x.key), findSecrets }).buffer).json;
    assert.strictEqual(all.statusBar, false);
    assert.deepStrictEqual(all.activityBar, ['explorer', 'ai']);
    assert.deepStrictEqual(all.stepsOff, ['codebase']);
    // a choice equal to the company's value is no change
    const same = gather({ company: c.company, companyPath: c.companyPath,
      choices: { chosen: { 'workbench.statusBar.visible': true, activityBar: ['explorer', 'search', 'ai'] }, written: {} },
      readActivityBar: () => ['explorer', 'ai'] });
    assert.deepStrictEqual(same.changes, []);
  }

  // old transcripts trimmed (note 280): what the person set goes in; a limit under its least is no value, and stays out
  {
    const c = companyDir();
    const choices = { chosen: { 'agents.trimTranscripts.enabled': true, 'agents.trimTranscripts.days': 3, 'agents.trimTranscripts.megabytes': 50 }, written: {} };
    const g = gather({ company: c.company, companyPath: c.companyPath, choices, readActivityBar: noBar });
    assert.deepStrictEqual(g.changes, [{ key: 'agents.trimTranscripts.enabled', value: true }, { key: 'agents.trimTranscripts.megabytes', value: 50 }]);
    const { json } = builtJson(build({ gathered: g, keep: g.changes.map((x) => x.key), findSecrets }).buffer);
    assert.deepStrictEqual(json.trimTranscripts, { enabled: true, megabytes: 50 });
  }

  // the activity bar: with a company file, only the person's recorded change goes in. The bar as it shows now may not
  // have taken a newer company bar yet (it is written from VS Code's next start), or may lack an icon VS Code hid.
  {
    const c = companyDir();
    const recorded = gather({ company: c.company, companyPath: c.companyPath,
      choices: { chosen: { activityBar: ['search'] }, written: {} }, readActivityBar: () => ['explorer', 'ai'] });
    assert.deepStrictEqual(recorded.changes, [{ key: 'activityBar', value: ['search'] }]);
    assert.strictEqual(recorded.activityBarRead, true, 'nothing to read: the record is the one');
    const notApplied = gather({ company: c.company, companyPath: c.companyPath, choices: noChoices,
      readActivityBar: () => ['explorer', 'search'] });
    assert.deepStrictEqual(notApplied.changes, [], 'the bar as it shows is not a change');
    const all = builtJson(build({ gathered: notApplied, keep: [ACTIVITY_BAR_KEY], findSecrets }).buffer).json;
    assert.deepStrictEqual(all.activityBar, ['explorer', 'search', 'ai'], "the company's newer bar is kept");
    // with no company file, the bar as read now
    const none = gather({ company: null, companyPath: null, choices: { chosen: { activityBar: ['search'] }, written: {} },
      readActivityBar: () => ['explorer', 'ai'] });
    assert.deepStrictEqual(none.changes, [{ key: 'activityBar', value: ['explorer', 'ai'] }]);
    const unread = gather({ company: null, companyPath: null, choices: noChoices, readActivityBar: () => null });
    assert.deepStrictEqual([unread.changes, unread.activityBarRead], [[], false]);
  }

  // the status bar turned on with no company file (Agentic Works' default is off): carried as statusBar: true
  {
    const g = gather({ company: null, companyPath: null, choices: { chosen: { 'workbench.statusBar.visible': true }, written: {} },
      readActivityBar: noBar });
    assert.deepStrictEqual(g.changes, [{ key: 'workbench.statusBar.visible', value: true }]);
    const { json } = builtJson(build({ gathered: g, keep: ['workbench.statusBar.visible'], name: 'Acme', findSecrets }).buffer);
    assert.strictEqual(json.statusBar, true);
  }

  // jira.email is each person's own: left out of the file, and listed as left out
  {
    const c = companyDir({ jira: { site: 'https://acme.example.com', email: 'pat@example.com' } });
    const g = gather({ company: c.company, companyPath: c.companyPath, choices: noChoices, readActivityBar: noBar });
    assert.deepStrictEqual(g.leftOut, ['jira.email']);
    const b = build({ gathered: g, keep: [], findSecrets });
    assert.ok(b.ok, b.error);
    const { json } = builtJson(b.buffer);
    assert.deepStrictEqual(json.jira, { site: 'https://acme.example.com' });
    // only that section's email: the email step's domain stays
    const c2 = companyDir({ jira: { email: 'pat@example.com' }, email: { domain: 'example.com' } });
    const g2 = gather({ company: c2.company, companyPath: c2.companyPath, choices: noChoices, readActivityBar: noBar });
    const j2 = builtJson(build({ gathered: g2, keep: [], findSecrets }).buffer).json;
    assert.deepStrictEqual([j2.jira, j2.email], [{}, { domain: 'example.com' }]);
    const bare = companyDir();
    assert.deepStrictEqual(gather({ company: bare.company, companyPath: bare.companyPath, choices: noChoices,
      readActivityBar: noBar }).leftOut, []);
  }

  // a skill's executable script stays executable through Publish
  if (process.platform !== 'win32') {
    const c = companyDir();
    const script = path.join(c.dir, 'skills', 'acme-review', 'run.sh');
    put(script, '#!/bin/sh\necho review\n');
    fs.chmodSync(script, 0o755);
    const g = gather({ company: c.company, companyPath: c.companyPath, choices: noChoices, readActivityBar: noBar });
    const { dir } = builtJson(build({ gathered: g, keep: [], findSecrets }).buffer);
    assert.strictEqual(fs.statSync(path.join(dir, 'skills', 'acme-review', 'run.sh')).mode & 0o777, 0o755);
    assert.strictEqual(fs.statSync(path.join(dir, 'skills', 'acme-review', 'SKILL.md')).mode & 0o777, 0o644);
  }

  // nothing personal goes in
  {
    const c = companyDir();
    const email = 'pat@example.com';
    const token = `ghp_${'Zz9y'.repeat(9)}`;
    const choices = {
      chosen: { 'agenticWorks.teams.enabled': false, 'agenticWorks.email': email, 'github.token': token,
        'agents.profile': { name: 'Pat', email }, 'agenticWorks.jira.email': email, 'agenticWorks.repos.enabled': 'yes' },
      written: { 'agenticWorks.agents.enabled': true, email },
    };
    const g = gather({ company: c.company, companyPath: c.companyPath, choices, readActivityBar: noBar });
    assert.deepStrictEqual(g.changes, [{ key: 'agenticWorks.teams.enabled', value: false }]);
    const b = build({ gathered: g, keep: g.changes.map((x) => x.key).concat(['agenticWorks.email', 'github.token']), findSecrets });
    assert.ok(b.ok, b.error);
    const text = fs.readFileSync(path.join(builtJson(b.buffer).dir, 'company.json'), 'utf8');
    assert.ok(!text.includes(email) && !text.includes(token) && !text.includes('Pat'), text);
    const keys = [];
    const walk = (v) => { if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { keys.push(k); walk(x); } };
    walk(JSON.parse(text));
    for (const k of ['email', 'token', 'profile', 'agenticWorks.email', 'github.token', 'agents.profile']) {
      assert.ok(!keys.includes(k), `no ${k} key`);
    }
    assert.deepStrictEqual(JSON.parse(text).parts, { repos: false, teams: false });
  }

  // writeOut: beside the target, then renamed in; a failed write leaves no temp file and rejects
  {
    const d = tmp();
    const target = path.join(d, 'acme.agenticworks');
    fs.writeFileSync(target, 'old');
    await writeOut(Buffer.from('new'), target);
    assert.strictEqual(fs.readFileSync(target, 'utf8'), 'new');
    assert.deepStrictEqual(fs.readdirSync(d), ['acme.agenticworks']);
    await assert.rejects(writeOut(Buffer.from('x'), path.join(d, 'no-such-folder', 'acme.agenticworks')));
    // a rename that fails (the target is a folder holding a file) removes its temp file
    const blocked = path.join(d, 'blocked.agenticworks');
    put(path.join(blocked, 'inside'), 'x');
    await assert.rejects(writeOut(Buffer.from('x'), blocked));
    assert.deepStrictEqual(fs.readdirSync(d).sort(), ['acme.agenticworks', 'blocked.agenticworks']);
  }

  console.log('publish tests passed');
})().catch((err) => { console.error(err); process.exit(1); });
