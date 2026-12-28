'use strict';
// The icon a new chat would open with now, for the button that opens an item's chat (note 224, "The button is an icon"):
// which it is, found without making or writing anything, and as the parts with such a button are given it, as data.
// No model calls: the agents are fakes.
// a run that stops before it prints 'NEW CHAT ICON OK' fails: on a wait that never ends, with nothing left to keep it
// running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
// every activation writes under HOME, so the run has a HOME of its own before anything is required, and no folder of a
// developer's
process.env.HOME = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'perch-chat-icon-'));
for (const k of ['CLAUDE_CONFIG_DIR', 'AGENTIC_WORKS_USAGE_DIR', 'AGENTIC_WORKS_LIMITS_DIR', 'AWS_PROFILE', 'AWS_REGION']) delete process.env[k];
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const { install, flush } = require('./stubs');
const { open, at, closeAll } = require('./groupWindow');
const { shortTmp } = require('./shortTmp');
const { Services } = require('../../../src/services');
const { createNewChatIcon } = require('../src/newChatIcon');

/** A folder of its own with these files: { [name]: text }. */
const folder = (files) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'perch-icons-'));
  for (const [name, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true }); fs.writeFileSync(path.join(dir, name), text); }
  return dir;
};
const svg = (text) => `data:image/svg+xml;base64,${Buffer.from(text).toString('base64')}`;
const both = (x) => ({ light: x, dark: x });

const HOME_P = { id: 'p-home', name: 'claude (personal)', vendor: 'claude', way: 'signIn', folder: '~/.claude' };
const BEDROCK = { id: 'p-b', name: 'Bedrock', vendor: 'claude', way: 'bedrock', aws: { profile: '', region: 'us-east-1' } };
const CODEX_P = { id: 'p-codex', name: 'codex', vendor: 'codex', way: 'chatgpt' };
const COMPANY_P = { id: 'company', name: 'Acme Works', vendor: 'claude', way: 'gateway', company: true };   // goes at a start with no company file
const PROFILES = [HOME_P, BEDROCK, CODEX_P];
/** The list with `claude` its Claude profile used last. */
const last = (claude, profiles = PROFILES) => ({ version: 1, profiles, last: { claude, codex: null } });
// the files, light and dark, that a tab shows: the installed extensions' (stubs.js) and the part's own drawing
const CLAUDE = both('/ext/anthropic.claude-code/resources/claude-logo.svg');
const CUBE = { light: '/ext/fennets.perch/media/cube-light.svg', dark: '/ext/fennets.perch/media/cube-dark.svg' };
/** A company file with a mark of its own, and that mark's files. */
const company = () => {
  const dir = folder({ 'black.svg': '<svg>black</svg>', 'white.svg': '<svg>white</svg>', 'company.json': JSON.stringify({ name: 'Acme Works', icons: { claude: { light: 'black.svg', dark: 'white.svg' } } }) });
  return { file: path.join(dir, 'company.json'), mark: { light: path.join(dir, 'black.svg'), dark: path.join(dir, 'white.svg') } };
};
/** The icons picked for profiles, as another window writes them, and read. */
const pick = (m, picks) => {
  fs.mkdirSync(path.dirname(m.perch.iconsFile()), { recursive: true }); fs.writeFileSync(m.perch.iconsFile(), JSON.stringify(picks));
  m.perch.readIconPicks();
};

/** A window whose new tabs are editor tabs, which have an icon; `o` as install takes it. */
const start = async ({ config, ...o }) => { const m = install(undefined, { config: { newTabs: 'editor', ...config }, ...o }); await flush(); return m; };

let items = 0;
/** The button's icon in window `m`, by its files, is `files`, which finding it changed nothing for, and is the icon of the chat it then opens. */
async function opensWith(m, files, what) {
  const kept = () => JSON.stringify([m.profiles(), m.globalState._dump(), m.memento._dump()]), before = kept();
  assert.deepStrictEqual(m.perch.newChatIconFiles(), files, what);
  assert.strictEqual(kept(), before, `${what}: only looked at`);
  const name = `PROJ-${++items}`, n = m.ui.panels.length;
  assert.deepStrictEqual(await m.commands['perch.openItemChat']({ key: `jira:${name}`, name, about: `About ${name}.` }), { result: 'created' });
  const icon = m.ui.panels[n].iconPath;
  assert.deepStrictEqual(icon ? { light: (icon.light || icon).fsPath, dark: (icon.dark || icon).fsPath } : null, files, `${what}: the chat itself`);
}

(async () => {
  // ---- the icon's files as data, and those who follow it told once of each change
  {
    const dir = folder({ 'black.svg': 'black', 'white.svg': 'white', 'mark.PNG': 'a picture', 'mark.gif': 'another' }), f = (name) => path.join(dir, name);
    const log = [], told = [], asked = [];
    let files = { light: f('black.svg'), dark: f('white.svg') };
    const { look, service } = createNewChatIcon({ files: (groups) => { asked.push(groups); return files; }, log: (l) => log.push(l) });
    look('groups');
    assert.deepStrictEqual(asked, [], 'nobody follows it: nothing is looked for');
    const pair = { light: svg('black'), dark: svg('white') };
    assert.deepStrictEqual(service.icon(), pair);
    const first = service.onDidChange((icon) => told.push(icon));
    look('groups');
    assert.deepStrictEqual([asked, told], [[undefined, 'groups'], []], 'the same: nothing to tell');
    files = both(f('mark.PNG'));
    const png = both(`data:image/png;base64,${Buffer.from('a picture').toString('base64')}`);
    look(); look();
    assert.deepStrictEqual(told, [png], 'told once');
    files = { light: f('black.svg'), dark: f('white.svg') };
    assert.deepStrictEqual([service.icon(), told], [pair, [png, pair]], 'a change that one who asks finds is told to the others too');
    // a file with something else in it now is read again; one that is gone stays as last read
    fs.writeFileSync(f('white.svg'), 'snow'); fs.utimesSync(f('white.svg'), 1, 1);
    look();
    assert.deepStrictEqual(told.splice(0), [png, pair, { light: svg('black'), dark: svg('snow') }]);
    fs.rmSync(f('white.svg')); look();
    assert.deepStrictEqual([service.icon(), told, log], [{ light: svg('black'), dark: svg('snow') }, [], []]);
    // none; and one that can't be shown is none, said once
    files = null; look();
    assert.deepStrictEqual(told.splice(0), [null]);
    files = { light: f('black.svg'), dark: f('mark.gif') }; look(); look();
    files = { light: f('later.svg'), dark: f('black.svg') }; look(); look();
    assert.deepStrictEqual([service.icon(), told, log], [null, [], [`the icon of a new chat can't be shown: ${f('mark.gif')}: neither an .svg nor a .png`, `the icon of a new chat can't be shown: ${f('later.svg')}: ENOENT`]]);
    fs.writeFileSync(f('later.svg'), 'here now'); look();
    assert.deepStrictEqual(told.splice(0), [{ light: svg('here now'), dark: svg('black') }]);
    // one that couldn't be read, too many files being open say, is tried again at each look, its time the same, and once
    // it could, no more
    log.length = 0;
    fs.writeFileSync(f('busy.svg'), 'busy');
    const { readFileSync } = fs, said = `the icon of a new chat can't be shown: ${f('busy.svg')}: EMFILE`; let busy = true, reads = 0;
    fs.readFileSync = (file, ...a) => { if (file === f('busy.svg')) { reads++; if (busy) throw Object.assign(new Error('made up'), { code: 'EMFILE' }); } return readFileSync(file, ...a); };
    files = both(f('busy.svg')); look(); look();
    busy = false; look(); look(); look();
    assert.deepStrictEqual([told.splice(0), log, reads], [[null, both(svg('busy'))], [said], 5], 'for light and for dark at each of two looks, then once');
    busy = true; fs.utimesSync(f('busy.svg'), 1, 1); look(); look(); busy = false; look();
    fs.readFileSync = readFileSync;
    assert.deepStrictEqual([told.splice(0), log], [[null, both(svg('busy'))], [said, said]], 'said again, as it had been read since');
    // one that fails on being told is said, and the others are told all the same
    first.dispose(); log.length = 0;
    service.onDidChange(() => { throw new Error('made up'); }); service.onDidChange((icon) => told.push(['second', icon]));
    files = null; look();
    assert.deepStrictEqual([told, log], [[['second', null]], ['the icon of a new chat: one told of it failed: made up']]);
  }

  // ---- which icon: the one of the profile the next Claude chat starts on, the last used, whichever agent was used last
  {
    const m = await start({ profiles: last('p-home') });
    await opensWith(m, CLAUDE, 'a sign-in');
    m.perch.noteProfileUsed('p-b');
    await opensWith(m, CUBE, 'Bedrock');
    m.perch.noteProfileUsed('p-codex');
    await opensWith(m, CUBE, 'Codex used since: the button opens a Claude chat');
    pick(m, { 'p-b': { icon: 'codex' }, 'p-home': { icon: 'cube' } });
    const codex = require('vscode').extensions.getExtension('openai.chatgpt');
    await opensWith(m, both(`${codex.extensionPath}/${codex.packageJSON.icon}`), 'the icon picked for the profile');
    m.changeExtensions({ 'openai.chatgpt': null });
    await opensWith(m, CUBE, 'the one picked is there no more: its own');
    m.perch.dispose();
  }
  {
    const { file, mark } = company(), m = await start({ company: file, profiles: last('company') });
    await opensWith(m, mark, "the company's profile");
    m.perch.noteProfileUsed('p-home');
    await opensWith(m, CLAUDE, 'a sign-in beside it');
    m.perch.dispose();
  }
  // one in a group stands for the account the next chat goes to
  {
    const g = await open({ labels: { a: 'personal', b: 'personal' } }); g.m.changeConfig({ newTabs: 'editor' });
    g.m.perch.noteProfileUsed('a'); pick(g.m, { b: { icon: 'cube' } });
    await opensWith(g.m, CLAUDE, 'the account used last');
    g.mark('a', 'five_hour', at(24, 16, 0));
    await opensWith(g.m, CUBE, 'that account out: the next one');
    closeAll();
  }

  // ---- before a message has gone on any profile, the order new tabs have then; the profile it takes isn't made for a look
  {
    const UPGRADED = { 'perch.profiles.upgraded': true }, { file, mark } = company();
    for (const [what, files, o] of [
      ['Connect Claude on Bedrock', CUBE, { globals: { 'perch.claude.connection': 'bedrock', 'perch.claude.newTabsOnGateway': true } }],
      ["an earlier build's gateway for new tabs", mark, { company: file, globals: { 'perch.claude.newTabsOnGateway': true } }],
      ['the default backend, the gateway', mark, { company: file, config: { 'claude.defaultBackend': 'gateway' } }],
      ['an earlier build off the gateway again', CLAUDE, { company: file, config: { 'claude.defaultBackend': 'gateway' }, globals: { 'perch.claude.newTabsOnGateway': false } }],
      ['none of these: the first in the list', CLAUDE, {}],
      ['no Claude profile at all', CLAUDE, { profiles: last(null, [CODEX_P]) }],
    ]) {
      const m = await start({ profiles: last(null, [HOME_P, COMPANY_P, CODEX_P]), ...o, globals: { ...UPGRADED, ...o.globals } });
      await opensWith(m, files, what);
      m.perch.dispose();
    }
    // a chat brought back isn't a new one: it goes by the last used, or the first in the list, with a way for new ones too
    {
      const m = await start({ profiles: last(null, [HOME_P, CODEX_P]), globals: { ...UPGRADED, 'perch.claude.connection': 'bedrock' } });
      assert.deepStrictEqual(m.perch.newTabProfile(undefined, 'a session'), { profile: 'p-home', wayWanted: '' });
      m.perch.dispose();
    }
    // a company file written since the start: its profile isn't in the list yet, and the chat starts on it all the same
    {
      const { file: late, mark: its } = company(), text = fs.readFileSync(late);
      fs.rmSync(late);
      const m = await start({ company: late, profiles: last(null, [HOME_P]), globals: { ...UPGRADED, 'perch.claude.newTabsOnGateway': true } });
      fs.writeFileSync(late, text);
      assert.deepStrictEqual(m.perch.profiles.list.profiles.map((p) => p.id), ['p-home']);
      await opensWith(m, its, 'a company file written since the start');
      m.perch.dispose();
    }
    // a list that can't be read: none can be made, and the chat's tab has no profile
    {
      const m = await start({ profiles: 'not a list', globals: { ...UPGRADED, 'perch.claude.connection': 'bedrock' } });
      await opensWith(m, CLAUDE, "profiles.json can't be read");
      m.perch.dispose();
    }
  }
  // Claude Code isn't installed: a Claude chat's tab has no icon of its own, nor has the button
  {
    const m = await start({ profiles: last('p-home'), extensions: {} });
    await opensWith(m, null, 'no Claude Code');
    m.perch.dispose();
  }

  // ---- offered to the other parts under Agentic Works, and followed: each change told at once
  {
    const sockets = shortTmp('perch-sock-');   // it is in /tmp itself where the temp folder's path is long, as under `make test`
    process.env.AW_SECRET_SOCKET_DIR = path.join(sockets, 'w');   // the part serves this window's hidden values too
    const drawing = (name) => fs.readFileSync(path.join(__dirname, '..', 'media', name), 'utf8');
    const part = folder({ 'media/cube-light.svg': drawing('cube-light.svg'), 'media/cube-dark.svg': drawing('cube-dark.svg') });
    const claudeCode = { __root: folder({ 'resources/logo.svg': 'splash' }), contributes: { viewsContainers: { activitybar: [{ id: 'c', icon: 'resources/logo.svg' }] } } };
    const { file } = company(), services = new Services({ log: assert.fail }), told = [];
    const use = services.forPart('teams').use('newChatIcon');
    const m = await start({ company: file, profiles: last('p-home'), extensions: { 'anthropic.claude-code': claudeCode },
      context: { services: services.forPart('agents'), extensionUri: { path: part, fsPath: part } } });
    use.value.onDidChange((icon) => told.push(icon));
    const SPLASH = both(svg('splash')), TURNED = { light: svg(drawing('cube-light.svg')), dark: svg(drawing('cube-dark.svg')) }, MARK = { light: svg('<svg>black</svg>'), dark: svg('<svg>white</svg>') };
    assert.deepStrictEqual([use.value.icon(), told.splice(0)], [SPLASH, [SPLASH]], 'the first look finds it');
    m.perch.sendTabs();
    assert.deepStrictEqual(told, []);
    m.perch.noteProfileUsed('p-b');
    assert.deepStrictEqual(told.splice(0), [TURNED], 'another profile used');
    pick(m, { 'p-b': { icon: 'company' } });
    assert.deepStrictEqual(told.splice(0), [MARK], 'an icon picked for it');
    m.perch.noteProfileUsed('p-home'); told.length = 0;
    m.changeExtensions({ 'anthropic.claude-code': null });
    assert.deepStrictEqual(told.splice(0), [null], 'Claude Code removed');
    m.changeExtensions({ 'anthropic.claude-code': claudeCode });
    assert.deepStrictEqual(told.splice(0), [SPLASH], 'and installed again');
    m.changeExtensions({ 'anthropic.claude-code': { ...claudeCode, __root: folder({}) } });
    assert.deepStrictEqual(told.splice(0), [null], 'its logo missing');
    assert.ok(m.ui.traces.some((t) => /the icon of a new chat can't be shown: .*logo\.svg: ENOENT$/.test(t)), 'which the output says');
    m.changeExtensions({ 'anthropic.claude-code': claudeCode });
    // the company file is read each time, and nothing tells of a change of it: seen as a page asks, and told to the others
    m.perch.noteProfileUsed('company'); told.length = 0;
    fs.writeFileSync(file, JSON.stringify({ name: 'Acme Works', icons: { claude: 'white.svg' } }));
    assert.deepStrictEqual([use.value.icon(), told], [both(MARK.dark), [both(MARK.dark)]]);
    for (const d of m.context.subscriptions.splice(0)) d.dispose();
    assert.strictEqual(use.value, undefined, 'taken back as the part stops');
    m.ext.deactivate();
    // until a message has gone on a Claude profile the default backend's setting counts: heard as it is changed
    const n = await start({ company: company().file, profiles: last(null, [HOME_P, COMPANY_P, CODEX_P]), globals: { 'perch.profiles.upgraded': true }, extensions: { 'anthropic.claude-code': claudeCode },
      context: { services: services.forPart('agents'), extensionUri: { path: part, fsPath: part } } });
    use.value.onDidChange((icon) => told.push(icon)); told.length = 0;
    assert.deepStrictEqual([use.value.icon(), told.splice(0)], [SPLASH, [SPLASH]]);
    n.changeConfig({ 'claude.defaultBackend': 'gateway' });
    assert.deepStrictEqual(told.splice(0), [MARK], 'the gateway');
    n.changeConfig({ 'claude.defaultBackend': 'remembered' });
    assert.deepStrictEqual(told, [SPLASH], 'and back');
    for (const d of n.context.subscriptions.splice(0)) d.dispose();
    n.ext.deactivate();
    delete process.env.AW_SECRET_SOCKET_DIR;
    fs.rmSync(sockets, { recursive: true, force: true });
  }

  process.exitCode = 0;
  console.log('NEW CHAT ICON OK');
})().catch((e) => { console.error(e); process.exit(1); });
