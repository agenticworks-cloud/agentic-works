'use strict';
// The switches' page code (note 108): a workspace's switches and a copy's, drawn in a tab of their own or in the
// repo's tab, and what a click on them means.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const PAGE = require('../media/switches.js');

const IDS = ['read', 'edit', 'delete', 'shell', 'commit', 'push', 'web', 'mcpRead', 'mcpChange', 'agents'];
const viewOf = (p, over = {}) => ({ path: p, title: 'Acme AI Gateway', all: true, rows: IDS.map((id) => ({ id, label: id, value: true })), ...over });
const txt = (h) => h.replace(/<[^>]*>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, '\'').replace(/&amp;/g, '&');

const view = viewOf('/git');
const html = PAGE.viewHtml(view, '/git');
assert.ok(html.includes("What Agentic Works' Claude tabs may do in /git's folders without asking first."));
// dot folders are covered as any other (Sean, 2026-12-01: "do not exclude dot folders"), but for home's own
assert.ok(html.includes("Covers every folder in /git and everything inside them, dot folders included, such as a repository's .git, .vscode and .claude."));
assert.ok(!/does not start with a dot|always asks|Home/.test(txt(html)), 'no folder left out, nothing said of home');
const homes = "Covers every folder in ~ and everything inside them, dot folders included, such as a repository's .git, .vscode and .claude. Home's own dot folders, such as ~/.ssh and ~/.config, and ~/Library are never covered.";
assert.ok(txt(PAGE.viewHtml(viewOf('/home/lee'), '~', true)).includes(homes), 'home, or a workspace holding it');
assert.ok(txt(PAGE.notRunningHtml('~', true)).includes(homes), 'and when the Agents part did not answer');
// in the workspace's own tab, a section under the tab's own heading, the workspace's name (Sean, 2026-12-13: "the
// shield icons can change to configuration or something": the tab holds more than the switches)
assert.ok(html.startsWith('<div class="switches"><h2>Permissions</h2><p>') && !html.includes('<h1') && !html.includes('Permissions — '));
assert.ok(PAGE.notRunningHtml('/git', false).startsWith('<div class="switches"><h2>Permissions</h2>'));
assert.ok(html.includes('Acme AI Gateway'), "the column's title");
const note = "Found in the command's words. To be asked before every command, turn Run shell commands off.";
assert.strictEqual(html.split(note).length - 1, 3, 'under delete, commit and push');
assert.ok(html.indexOf('data-row="delete"') < html.indexOf(note) && html.indexOf(note) < html.indexOf('data-row="shell"'));
assert.ok(PAGE.viewHtml({ ...view, broken: true }, '/git').includes('The switches could not be read, so every tab asks.'));
assert.ok(!html.includes('The switches could not be read'));
// every switch is Agentic Works' one switch (note 101, One switch for every tab), whose look is for role="switch": All and
// each row, each with its knob
const sws = html.match(/<button type="button" class="sw [^"]*"[^>]*>/g) || [];
assert.ok(sws.length === view.rows.length + 1 && sws.every((b) => b.includes('role="switch"')), 'All and each row, a switch');
assert.strictEqual((html.match(/<span class="knob"><\/span><\/button>/g) || []).length, sws.length, 'each with its knob');
// All: on, off, neither
const allOf = (h) => /data-row="all"[^>]*aria-checked="([a-z]+)"/.exec(h)[1];
assert.strictEqual(allOf(html), 'true');
assert.strictEqual(allOf(PAGE.viewHtml({ ...view, all: false }, '/git')), 'false');
assert.strictEqual(allOf(PAGE.viewHtml({ ...view, all: null }, '/git')), 'mixed');
// and drawn that way: a switch has no word, so its class (on, off or mixed) is all that shows what its aria-checked
// tells a screen reader (note 101, One switch for every tab)
const drawnAsSaid = (h) => {
  const sws = [...h.matchAll(/<button type="button" class="sw ([a-z]+)" role="switch"[^>]*aria-checked="([a-z]+)"/g)];
  return sws.length > 0 && sws.every(([, cls, said]) => ({ on: 'true', off: 'false', mixed: 'mixed' })[cls] === said);
};
const differ = { ...view, all: null, rows: view.rows.map((r, i) => ({ ...r, value: i % 2 === 0 })) };
for (const v of [view, { ...view, all: false }, differ]) {
  assert.ok(drawnAsSaid(PAGE.viewHtml(v, '/git')), `All ${v.all}: each switch drawn as it says`);
}
assert.deepStrictEqual(PAGE.setMessage(view, 'all'), { type: 'set', row: 'all', value: false });
assert.deepStrictEqual(PAGE.setMessage({ ...view, all: false }, 'all'), { type: 'set', row: 'all', value: true });
assert.deepStrictEqual(PAGE.setMessage({ ...view, all: null }, 'all'), { type: 'set', row: 'all', value: true });
assert.deepStrictEqual(PAGE.setMessage(view, 'push'), { type: 'set', row: 'push', value: false });
assert.strictEqual(PAGE.setMessage(view, 'nonsense'), null);
// everything drawn is escaped
const evil = '<img src=x onerror=alert(1)>';
const bad = PAGE.viewHtml({ ...view, title: evil, rows: [{ id: 'read', label: evil, value: false }] }, evil);
assert.ok(!bad.includes('<img'), 'no tag from a label, a title or the path');
assert.ok(txt(bad).includes(evil));
// the page when the Agents part did not answer
const gone = PAGE.notRunningHtml('/git');
assert.ok(gone.includes('The Agents part did not answer, so the switches cannot be shown.') && gone.includes('data-act="retry"'));
assert.strictEqual(PAGE.clickMessage({ act: 'retry' }).type, 'retry');

// the central line closes a workspace's tab and a copy's
const central = "Commands, the web, Jira, Confluence, Teams, … and sub-agents are set for every tab in one place: Permissions";
assert.ok(txt(html).trim().endsWith(central), 'a workspace tab ends with it');
assert.ok(/<a [^>]*data-act="central"[^>]*>Permissions<\/a>/.test(html), 'Permissions is the link');
assert.deepStrictEqual(PAGE.clickMessage({ act: 'central' }), { type: 'central' });
assert.ok(!PAGE.notRunningHtml('/git').includes('data-act="central"'));
// a copy's view: where each row comes from, Back to the place it would borrow
const row = (id, value, from, place) => ({ id, label: id, value, from, place });
const cv = { path: '/git/widgets', title: 'Acme AI Gateway', all: null, workspace: '/git',
  rows: [row('read', true, 'workspace', '/git'), row('edit', true, 'workspace', '/git'), row('delete', true, 'workspace', '/git'), row('commit', true, 'workspace', '/git'), row('push', false, 'copy', '/git/widgets')] };
const ch = PAGE.viewHtml(cv, '/git/widgets', false, 'copy', true);
const ct = txt(ch);
assert.strictEqual(ct.split('from /git').length - 1, 4, 'four borrowed rows');
assert.ok(ct.includes('this copy') && ct.includes('Back to /git'));
assert.ok(/<button[^>]*data-back="push"[^>]*>Back to \/git<\/button>/.test(ch), 'Back names its row');
assert.strictEqual(ch.split('data-back=').length - 1, 1, 'only on the row the copy owns');
assert.ok(ct.trim().endsWith(central));
assert.ok(!ct.includes('Covers every folder'), 'no workspace blurb');
// outside every workspace
const nw = { ...cv, workspace: null, rows: [row('read', false, 'none', null), row('edit', true, 'copy', '/git/widgets')] };
const nt = txt(PAGE.viewHtml(nw, '/git/widgets', false, 'copy', true));
assert.ok(nt.includes('no workspace'), nt);
assert.ok(!nt.includes('from null') && !nt.includes('Back to null'));
// a row borrowed from an outer copy says that copy
const outer = { ...cv, rows: [row('read', true, 'workspace', '/git/widgets')] };
assert.ok(txt(PAGE.viewHtml(outer, '/git/widgets/sub', false, 'copy', true)).includes('from /git/widgets'));
// escaped
const ev = PAGE.viewHtml({ ...cv, workspace: evil, rows: [row('read', true, 'workspace', evil), row('push', true, 'copy', 'x')] }, evil, false, 'copy', true);
assert.ok(!ev.includes('<img'));
assert.deepStrictEqual(PAGE.clickMessage({ back: 'push' }), { type: 'back', row: 'push' });
assert.strictEqual(PAGE.clickMessage({}), null);

const wrapped = (h) => h.startsWith('<div class="switches">') && h.endsWith('</div>');
assert.ok(wrapped(html) && wrapped(PAGE.notRunningHtml('/git')) && wrapped(ch));
const COPY_LINE = "What Agentic Works' Claude tabs may do in this copy without asking first.";
assert.ok(!ch.includes('<h1') && txt(ch).startsWith(COPY_LINE) && !txt(ch).includes('acme/widgets'));
const inTab = PAGE.viewHtml(view, '/git', false, 'workspace', true);
assert.ok(!inTab.includes('<h1') && txt(inTab).startsWith("What Agentic Works' Claude tabs may do in /git's folders without asking first."));
assert.ok(txt(inTab).includes('Covers every folder in /git'));
const cn = txt(PAGE.notRunningHtml('/git/widgets', false, 'copy', true));
assert.ok(cn.startsWith(COPY_LINE) && !cn.includes('Covers every folder') && cn.includes('The Agents part did not answer, so the switches cannot be shown.'));
const css = fs.readFileSync(path.join(__dirname, '..', 'media', 'switches.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
for (const sel of css.match(/[^{}]+(?=\{)/g)) for (const s of sel.split(',')) assert.ok(s.trim().startsWith('.switches'), s);

// ---- the codebase search section
{
  const { searchHtml } = PAGE;
  const on = searchHtml({ value: true, machine: true }, '/git');
  assert.ok(on.includes('<h2>Codebase search</h2>'));
  assert.ok(on.includes('Search the repositories in /git'));
  assert.ok(/aria-checked="true"/.test(on) && on.includes('role="switch"') && on.includes('data-act="search"'));
  assert.ok(on.includes('<span class="knob"></span></button>'), 'with its knob (note 101, One switch for every tab)');
  assert.ok(/aria-checked="false"/.test(searchHtml({ value: false, machine: true }, '/git')));
  assert.ok(drawnAsSaid(on) && drawnAsSaid(searchHtml({ value: false, machine: true }, '/git')), 'drawn as it says');
  assert.ok(txt(on).includes("Claude and Codex tabs' codebase_search covers the copies in /git that are on. A copy is turned on or off on its own in its repo's tab, under Search."));
  assert.ok(!on.includes('Codebase search is off on this machine'));
  const off = searchHtml({ value: true, machine: false }, '/git');
  assert.ok(off.includes('Codebase search is off on this machine'));
  assert.ok(txt(off).includes('Codebase search is off on this machine, so nothing is indexed: Agents: Toggle Codebase Search turns it on.'));
  assert.ok(off.indexOf('is off on this machine') < off.indexOf('role="switch"'), 'the machine line leads');
  assert.strictEqual(searchHtml(null, '/git'), '');
  assert.ok(searchHtml({ value: true, machine: true }, '<b>').includes('&lt;b&gt;'), 'the label is escaped');
  assert.deepStrictEqual(PAGE.searchMessage({ value: true, machine: true }), { type: 'searchSet', value: false });
  assert.deepStrictEqual(PAGE.searchMessage({ value: false, machine: true }), { type: 'searchSet', value: true });
}

console.log('SWITCHES PAGE OK');
