'use strict';
const test = require('node:test'); const assert = require('node:assert');

test('manifest', () => {
  const p = require('../package.json');
  assert.strictEqual(p.name, 'jay'); assert.strictEqual(p.publisher, 'seanahn'); assert.strictEqual(p.license, 'MIT');
  assert.strictEqual(p.engines.vscode, '^1.90.0');
  assert.deepStrictEqual(Object.keys(p.dependencies || {}), []);
  const props = p.contributes.configuration.properties;
  assert.deepStrictEqual(Object.keys(props).sort(), ['jira.agentFiles','jira.columns','jira.confluence.enabled',
    'jira.needsYou.assigned','jira.needsYou.comments','jira.needsYou.mentions','jira.needsYou.pageComments','jira.needsYou.pageMentions',
    'jira.needsYou.reported','jira.period','jira.placeholderAssignees','jira.quarter.fiscalYearStart','jira.quarter.patterns','jira.signIn.refreshCommand','jira.signIn.tokenFile','jira.site','jira.ticketView']);
  // the switches of Needs you's rules (note 613): on by default, his for every window of the editor
  for (const rule of ['mentions', 'assigned', 'comments', 'reported', 'pageMentions', 'pageComments']) {
    const p1 = props['jira.needsYou.' + rule];
    assert.deepStrictEqual([p1.type, p1.default, p1.scope], ['boolean', true, 'application'], rule);
    assert.ok(p1.description, rule);
  }
  assert.strictEqual(props['jira.quarter.fiscalYearStart'].default, 1);
  assert.deepStrictEqual(props['jira.quarter.patterns'].default, ['label:FY{YYYY}Q{Q}', 'label:FY{YY}-Q{Q}', 'summary:[Q{Q}FY{YY}]']);
  assert.deepStrictEqual(props['jira.placeholderAssignees'].default, []);
  assert.deepStrictEqual(props['jira.columns'].default, ['key', 'summary', 'status']);
  assert.deepStrictEqual(props['jira.columns'].items.enum, ['key', 'summary', 'assignee', 'status', 'type', 'priority', 'due', 'labels', 'estimate']);
  assert.strictEqual(props['jira.agentFiles'].default, true);
  // where the token goes and what runs: no workspace-capable scope, and not machine (remote windows ignore machine-scoped user values)
  for (const k of ['jira.site', 'jira.signIn.tokenFile', 'jira.signIn.refreshCommand']) assert.ok(!['resource', 'language-overridable', 'machine', 'machine-overridable'].includes(props[k].scope), k);
  assert.strictEqual(props['jira.period'].default, 'quarter');
  assert.deepStrictEqual(props['jira.period'].enum, ['quarter', 'sprint', 'fixVersion']);
  assert.strictEqual(props['jira.ticketView'].default, 'jay');
  assert.deepStrictEqual(props['jira.ticketView'].enum, ['atlassian', 'jay']);
  assert.strictEqual(props['jira.ticketView'].enumDescriptions.length, 2);
  assert.strictEqual(p.extensionDependencies, undefined, 'the Atlassian extension is a soft dependency');
  const hidden = p.contributes.menus.commandPalette.find((m) => m.command === 'jay.activeIssueFile');
  assert.strictEqual(hidden.when, 'false');
  assert.strictEqual(props['jira.confluence.enabled'].default, true);
  assert.strictEqual(props['jira.confluence.enabled'].type, 'boolean');
  assert.strictEqual(props['jira.confluence.enabled'].description, 'Show the Jira | Confluence switch and check Confluence for mentions.');
  assert.strictEqual(p.contributes.viewsContainers.activitybar[0].title, 'Jira and Confluence');
  assert.strictEqual(p.contributes.views.jay[0].name, 'Jira', 'the view title is set at run time');
  // Needs you's badge (note 621): a hidden, empty tree view in the same container, so it shows from the window's start
  const badge = p.contributes.views.jay.find((v) => v.id === 'jay.badge');
  assert.ok(badge, 'jay.badge is contributed');
  assert.strictEqual(badge.when, 'false');
  assert.strictEqual(badge.name, 'Needs you');
  assert.ok(badge.type === undefined || badge.type === 'tree', 'a tree view');
  assert.ok(p.activationEvents.includes('onWebviewPanel:jay.page'));
  for (const c of ['jay.openTicket', 'jay.projectKeys', 'jay.openPage', 'jay.siteUrl', 'jay.activePageFile', 'jay.linkRules']) {
    assert.ok(p.contributes.commands.some((x) => x.command === c), c + ' is contributed');
    assert.strictEqual(p.contributes.menus.commandPalette.find((m) => m.command === c).when, 'false', c + ' is hidden');
  }
});

// VS Code's own Activity Bar icons are outlines, and so is jay's: two chevrons, not the Jira logo (Sean, 2026-11-29)
test("the Activity Bar icon is drawn in outline, like VS Code's own", () => {
  const fs = require('node:fs'); const path = require('node:path');
  const p = require('../package.json');
  const svg = fs.readFileSync(path.join(__dirname, '..', p.contributes.viewsContainers.activitybar[0].icon), 'utf8');
  const top = svg.match(/<svg\b[^>]*>/)[0];
  assert.match(top, /\bfill="none"/, 'nothing filled in');
  assert.match(top, /\bstroke="currentColor"/, "lines in the theme's colour");
  assert.doesNotMatch(svg.slice(top.length), /\b(fill|fill-rule|opacity)=/, 'no shape filled in or faded');
});

// a ticket tab's icon is the same two chevrons (Sean, 2026-12-01), in a fixed colour for each kind of theme: a tab's
// icon is an image, which VS Code doesn't recolour, so currentColor would draw black on a dark theme
test("the ticket tabs' icons are the Activity Bar's two chevrons, in a light and a dark theme's colour", () => {
  const fs = require('node:fs'); const path = require('node:path');
  const p = require('../package.json');
  const shapes = (svg) => svg.replace(/<!--[\s\S]*?-->/g, '').replace(/<svg\b[^>]*>/, '').replace(/\s+/g, ' ').trim();
  const bar = fs.readFileSync(path.join(__dirname, '..', p.contributes.viewsContainers.activitybar[0].icon), 'utf8');
  for (const [kind, colour] of [['light', '#424242'], ['dark', '#c5c5c5']]) {
    const svg = fs.readFileSync(path.join(__dirname, '..', 'media', `ticket-tab-${kind}.svg`), 'utf8');
    const top = svg.match(/<svg\b[^>]*>/)[0];
    assert.match(top, /\bfill="none"/, `${kind}: nothing filled in`);
    assert.match(top, new RegExp(`\\bstroke="${colour}"`), `${kind}: VS Code's own icon colour for the theme`);
    assert.strictEqual(shapes(svg), shapes(bar), `${kind}: the Activity Bar icon's shapes`);
  }
});

test('prosemirror bundle', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const { JSDOM } = require('jsdom');
  const file = path.join(__dirname, '..', 'media', 'prosemirror.js');
  assert.ok(fs.existsSync(file), 'media/prosemirror.js exists');
  assert.ok(fs.statSync(file).size < 400 * 1024, 'bundle under 400 KB');
  const dom = new JSDOM('<!doctype html><body></body>', { runScripts: 'outside-only' });
  dom.window.eval(fs.readFileSync(file, 'utf8'));
  assert.strictEqual(typeof dom.window.PM.model.Schema, 'function');
  for (const k of ['model','state','view','transform','keymap','commands','history','inputrules','schemaList','dropcursor','gapcursor']) {
    assert.ok(dom.window.PM[k], 'PM.' + k);
  }
  const src = fs.readFileSync(file, 'utf8');
  assert.ok(src.startsWith('/*!'), 'bundle starts with a legal banner');
  const banner = src.slice(0, src.indexOf('*/'));
  assert.ok(banner.includes('MIT') && banner.includes('Copyright'));
  const lic = fs.readFileSync(path.join(__dirname, '..', 'THIRD_PARTY_LICENSES.md'), 'utf8');
  const names = banner.match(/\b(?:prosemirror-[a-z-]+|orderedmap|rope-sequence|w3c-keyname)\b/g);
  assert.ok(names && names.length >= 14, 'banner names every bundled package');
  for (const n of new Set(names)) assert.ok(lic.includes('## ' + n + ' '), n + ' in THIRD_PARTY_LICENSES.md');
});
