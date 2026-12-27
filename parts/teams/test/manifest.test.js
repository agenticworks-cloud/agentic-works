'use strict';
// What ships: package.json for the Marketplace, and nothing in the package that names a company or a particular tool.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path'); const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

/** Files vsce would package: tracked files minus the .vscodeignore patterns (the simple forms chirp uses). */
function shipped() {
  const ignore = fs.readFileSync(path.join(root, '.vscodeignore'), 'utf8').split('\n').map((l) => l.trim()).filter(Boolean);
  const out = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean);
  const hit = (f, p) => (p.endsWith('/**') ? f.startsWith(p.slice(0, -2)) : p.startsWith('*.') ? f.endsWith(p.slice(1)) : f === p);
  return out.filter((f) => !ignore.some((p) => hit(f, p)));
}

test('package.json has the listing icon and the new settings', () => {
  assert.strictEqual(pkg.version, '0.2.5');
  assert.strictEqual(pkg.icon, 'media/listing-icon.png');
  const png = fs.readFileSync(path.join(root, pkg.icon));
  assert.deepStrictEqual([...png.subarray(0, 8)], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 'a PNG');
  assert.deepStrictEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [128, 128], '128×128');
  const props = pkg.contributes.configuration.properties;
  assert.strictEqual(props['teams.signIn.method'].default, 'auto');
  assert.deepStrictEqual(props['teams.signIn.method'].enum, ['auto', 'editor', 'deviceCode', 'tokenFile']);
  assert.strictEqual(props['teams.signIn.tokenFile'].default, '');
  assert.strictEqual(props['teams.agentFiles'].default, true);
  for (const k of ['teams.signIn.clientId', 'teams.signIn.tenant']) {
    assert.strictEqual(props[k].type, 'string'); assert.strictEqual(props[k].default, '', `${k}: empty means chirp's own app`);
    assert.match(props[k].markdownDescription, /IT/);
  }
  assert.match(props['teams.signIn.clientId'].markdownDescription, /public client flows/);
  assert.match(props['teams.signIn.clientId'].markdownDescription, /redirect/);
  assert.ok(pkg.contributes.commands.some((c) => c.command === 'chirp.useCompanyApp' && c.title === 'Teams: Use a Company Microsoft App…'));
  assert.match(pkg.description, /Not affiliated with Microsoft\.$/);
  assert.deepStrictEqual(pkg.keywords, ['teams', 'chat', 'microsoft 365', 'agent']);
});

test('no tool names ship (company names: Agentic Works\' test/noCompanyNames.test.js)', () => {
  const files = shipped();
  assert.ok(files.includes('src/extension.js') && files.includes('README.md'), 'the scan sees the shipped files');
  assert.ok(!files.some((f) => f.startsWith('test/') || f.startsWith('docs/')), 'tests and docs do not ship');
  const found = [];
  for (const f of files) {
    if (/\.(png)$/.test(f)) continue;
    const text = fs.readFileSync(path.join(root, f), 'utf8');
    for (const m of text.matchAll(/ms365|zig/gi)) found.push(`${f}: …${text.slice(Math.max(0, m.index - 20), m.index + 20)}…`);
  }
  assert.deepStrictEqual(found, []);
});

test('the Activity Bar says Teams', () => {
  assert.strictEqual(pkg.contributes.viewsContainers.activitybar[0].title, 'Teams', 'the hover text on the icon');
  assert.strictEqual(pkg.contributes.views.chirp[0].name, 'Chats and Channels', 'so the heading reads "Teams: Chats and Channels"');
});

// VS Code's own Activity Bar icons are outlines, and so is chirp's: two people, no T (Sean, 2026-11-29)
test("the Activity Bar icon is drawn in outline, like VS Code's own", () => {
  const svg = fs.readFileSync(path.join(root, pkg.contributes.viewsContainers.activitybar[0].icon), 'utf8');
  const top = svg.match(/<svg\b[^>]*>/)[0];
  assert.match(top, /\bfill="none"/, 'nothing filled in');
  assert.match(top, /\bstroke="currentColor"/, "lines in the theme's colour");
  assert.doesNotMatch(svg.slice(top.length), /\b(fill|fill-rule|opacity)=/, 'no shape filled in or faded');
});

// a chat tab's icon is the same two people (Sean, 2026-12-01), in a fixed colour for each kind of theme: a tab's icon
// is an image, which VS Code doesn't recolour, so currentColor would draw black on a dark theme
test("the chat tabs' icons are the Activity Bar's two people, in a light and a dark theme's colour", () => {
  const shapes = (svg) => svg.replace(/<!--[\s\S]*?-->/g, '').replace(/<svg\b[^>]*>/, '').replace(/\s+/g, ' ').trim();
  const bar = fs.readFileSync(path.join(root, pkg.contributes.viewsContainers.activitybar[0].icon), 'utf8');
  for (const [kind, colour] of [['light', '#424242'], ['dark', '#c5c5c5']]) {
    const svg = fs.readFileSync(path.join(root, 'media', `teams-tab-${kind}.svg`), 'utf8');
    const top = svg.match(/<svg\b[^>]*>/)[0];
    assert.match(top, /\bfill="none"/, `${kind}: nothing filled in`);
    assert.match(top, new RegExp(`\\bstroke="${colour}"`), `${kind}: VS Code's own icon colour for the theme`);
    assert.strictEqual(shapes(svg), shapes(bar), `${kind}: the Activity Bar icon's shapes`);
  }
  assert.ok(!fs.existsSync(path.join(root, 'media', 'teams-tab.svg')), 'the Teams-like purple icon is gone');
});

test('the switch: a user setting, two commands, and the … menu item that names the other choice', () => {
  const p = pkg.contributes.configuration.properties['teams.needsYou.mentionsOnly'];
  assert.deepStrictEqual([p.type, p.default, p.scope, p.description], ['boolean', true, 'application', "In group chats, a message that doesn't @mention you doesn't need you. Off: every new message does."]);
  assert.strictEqual(pkg.contributes.configuration.properties['teams.needsYou.oneToOne'].description,
    'A one-to-one chat the other person wrote last in needs you. Off: none does; unread ones stay bold in Chats.');
  const cmd = (id) => pkg.contributes.commands.find((c) => c.command === id);
  assert.deepStrictEqual([cmd('chirp.countEveryMessage').title, cmd('chirp.countEveryMessage').category], ['Count Every New Message', 'Teams']);
  assert.deepStrictEqual([cmd('chirp.countMentionsOnly').title, cmd('chirp.countMentionsOnly').category], ['Count Mentions Only', 'Teams']);
  const menu = (where, id) => pkg.contributes.menus[where].find((e) => e.command === id);
  assert.deepStrictEqual(menu('view/title', 'chirp.countEveryMessage'), { command: 'chirp.countEveryMessage', when: 'view == chirp.sidebar && config.teams.needsYou.mentionsOnly', group: '1_needs@1' });
  // Count Mentions Only is also offered while the @mentions are off: it switches them on
  const offered = '!config.teams.needsYou.mentionsOnly || !config.teams.needsYou.groupMentions';
  assert.deepStrictEqual(menu('view/title', 'chirp.countMentionsOnly'), { command: 'chirp.countMentionsOnly', when: `view == chirp.sidebar && (${offered})`, group: '1_needs@1' });
  assert.strictEqual(menu('commandPalette', 'chirp.countEveryMessage').when, 'config.teams.needsYou.mentionsOnly');
  assert.strictEqual(menu('commandPalette', 'chirp.countMentionsOnly').when, offered);
  assert.deepStrictEqual(pkg.contributes.views.chirp[1], { id: 'chirp.badge', name: 'Badge', when: 'false' });
});

test('a switch for each rule of Needs you: a user setting, on by default, with words of its own', () => {
  for (const s of require('../src/switches').SWITCHES) {
    const p = pkg.contributes.configuration.properties['teams.' + s.setting];
    assert.deepStrictEqual([p && p.type, p && p.default, p && p.scope], ['boolean', true, 'application'], s.setting);
    assert.ok(p.description.length > 20, s.setting);
  }
});
