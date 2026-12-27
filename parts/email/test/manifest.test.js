'use strict';
// Email's package.json: its container, its webview, the buttons on the view's title, and the three commands the Command
// Palette shows. The five states and the row buttons are drawn by the page, not contributed.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const root = path.join(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const part = JSON.parse(fs.readFileSync(path.join(root, 'part.json'), 'utf8'));
const c = pkg.contributes;

test('the part contributes the pigeon container, its webview and three palette commands', () => {
  assert.deepStrictEqual(part, { id: 'email', title: 'Email', entry: 'src/extension.js', needs: ['teams'] });
  assert.deepStrictEqual(c.viewsContainers.activitybar, [{ id: 'pigeon', title: 'Email', icon: 'media/email.svg' }]);
  assert.deepStrictEqual(c.views, { pigeon: [{ id: 'pigeon.list', name: 'Email', type: 'webview' }, { id: 'pigeon.badge', name: 'Badge', when: 'false' }] });
  assert.deepStrictEqual(pkg.activationEvents, ['onStartupFinished', 'onWebviewPanel:pigeon.thread']);
  assert.ok(fs.existsSync(path.join(root, 'media', 'email.svg')));
  const setting = c.configuration.properties['email.agentFiles'];
  assert.deepStrictEqual([setting.type, setting.default, setting.description],
    ['boolean', true, 'Write copies of the email threads you open, for agents to read.']);

  // the switch of Needs you's rule (note 613)
  const toYou = c.configuration.properties['email.needsYou.toYou'];
  assert.deepStrictEqual([toYou.type, toYou.default, toYou.scope, toYou.description], ['boolean', true, 'application',
    'An email a person sent with you in To needs you. Off: only one that a rule you made with Needs me lets in does.']);
  for (const s of require('../src/switches').SWITCHES) assert.ok(c.configuration.properties['email.' + s.setting], s.setting);

  assert.strictEqual(c.viewsWelcome, undefined, 'the states are the page\'s now');

  // only Check Now shows in the palette, and Search and the rules while the checks run
  assert.deepStrictEqual(c.commands.find((x) => x.command === 'pigeon.rules'), { command: 'pigeon.rules', title: 'Email: Needs You Rules' });
  const titles = Object.fromEntries(c.commands.map((x) => [x.command, x.title]));
  assert.strictEqual(titles['pigeon.refresh'], 'Email: Check Now');
  const hidden = c.menus.commandPalette.filter((e) => e.when === 'false').map((e) => e.command).sort();
  const shown = ['pigeon.refresh', 'pigeon.search', 'pigeon.rules'];
  assert.deepStrictEqual(hidden, Object.keys(titles).filter((k) => !shown.includes(k)).sort());
  assert.deepStrictEqual(c.menus.commandPalette.filter((e) => e.when !== 'false'),
    [{ command: 'pigeon.search', when: 'pigeon.state == ready' }, { command: 'pigeon.rules', when: 'pigeon.state == ready' }]);
});

test('Clear is a command the page runs; it has no row button of its own and is hidden from the palette', () => {
  const clear = c.commands.find((x) => x.command === 'pigeon.clear');
  assert.deepStrictEqual(clear, { command: 'pigeon.clear', title: 'Clear: done, or not for me', icon: '$(check)' });
  assert.ok(!(c.menus['view/item/context'] || []).some((e) => e.command === 'pigeon.clear'));
  const hidden = c.menus.commandPalette.filter((e) => e.when === 'false').map((e) => e.command);
  assert.ok(hidden.includes('pigeon.clear'));
  assert.ok(!hidden.includes('pigeon.refresh'));
});

test("Search and Check Now are on the title bar while the checks run; the tree's item buttons are gone", () => {
  const byId = Object.fromEntries(c.commands.map((x) => [x.command, x]));
  assert.deepStrictEqual(byId['pigeon.search'],
    { command: 'pigeon.search', title: 'Email: Search', icon: '$(search)' });
  assert.deepStrictEqual(byId['pigeon.closeSearch'],
    { command: 'pigeon.closeSearch', title: 'Close Search', icon: '$(close)' });
  assert.deepStrictEqual(c.menus['view/title'], [
    { command: 'pigeon.search', when: 'view == pigeon.list && pigeon.state == ready', group: 'navigation@1' },
    { command: 'pigeon.refresh', when: 'view == pigeon.list && pigeon.state == ready', group: 'navigation@2' },
  ]);
  assert.strictEqual(c.menus['view/item/context'], undefined, 'a webview has no items');
  const palette = c.menus.commandPalette.filter((e) => ['pigeon.search', 'pigeon.closeSearch'].includes(e.command));
  assert.deepStrictEqual(palette.map((e) => [e.command, e.when]).sort(),
    [['pigeon.closeSearch', 'false'], ['pigeon.search', 'pigeon.state == ready']]);
  // the rows' and the notes' commands are registered in code only: each takes what its item gives it
  for (const id of ['pigeon.openThread', 'pigeon.openRow', 'pigeon.more', 'pigeon.retry']) assert.ok(!(id in byId), id);
});
