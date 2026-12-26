'use strict';
// One look for underlined tabs: Email's Focused | Other, and Jira | Confluence at the top of Jira's sidebar (Sean,
// 2026-12-25: "look at how we use underline for Focused or Others. Then, for jira sidebar, we use buttons, between jira
// and confluence. can we use the unerliine there as well"). Parts share no files, so each page has rules of its own for
// it (notes 320 and 410). Here both pages run in a DOM (jsdom from parts/agents) with their own style sheets, and their
// tabs must come out the same: the one shown, the other, the gap between them and the line under their row.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const { JSDOM } = require(require.resolve('jsdom', { paths: [path.join(root, 'parts', 'agents')] }));

/**
 * A part's sidebar page with its style sheet, once it has had `state`. jsdom reads no var() inside a border's shorthand,
 * and both sheets say the line under a row of tabs that way, so its colour is put in.
 */
function page(part, script, sheet, state) {
  const media = (f) => fs.readFileSync(path.join(root, 'parts', part, 'media', f), 'utf8');
  const css = media(sheet).replaceAll('var(--vscode-panel-border, transparent)', 'rgb(1, 2, 3)');
  const w = new JSDOM(`<!doctype html><head><style>${css}</style></head><body></body>`, { runScripts: 'outside-only' }).window;
  w.acquireVsCodeApi = () => ({ postMessage() {}, getState() {}, setState() {} });
  w.eval(media(script));
  w.dispatchEvent(new w.MessageEvent('message', { data: Object.assign({ type: 'state' }, state) }));
  return w;
}
const zero = (v) => (v === '' || v === '0' ? '0px' : v);
/** One side of an element's border: its width, style and colour, or none. */
function edge(w, e, n) {
  const s = w.getComputedStyle(e);
  return s[`border${n}Style`] === 'none' ? 'none' : `${s[`border${n}Width`]} ${s[`border${n}Style`]} ${s[`border${n}Color`]}`;
}
/** What a tab looks like: its words, their line, and what a button has of its own, which a tab shows none of. */
function look(w, tab) {
  const s = w.getComputedStyle(tab);
  return { color: s.color, font: [s.fontSize, s.fontFamily, s.fontWeight || 'normal'], background: s.background, cursor: s.cursor,
    line: edge(w, tab, 'Bottom'), sides: ['Top', 'Left', 'Right'].map((n) => edge(w, tab, n)), corners: zero(s.borderRadius),
    padding: ['Top', 'Right', 'Bottom', 'Left'].map((n) => zero(s[`padding${n}`])) };
}

const email = page('email', 'list.js', 'list.css', { view: 'ready', tab: 'other', rows: [] });
const [focused, other] = email.document.querySelectorAll('.tabs .tab');
assert.deepStrictEqual([focused.textContent, other.textContent], ['Focused', 'Other']);
const shown = look(email, other), rest = look(email, focused), under = edge(email, focused.parentElement, 'Bottom');
assert.deepStrictEqual([shown.line, rest.line, shown.color, rest.color], ['2px solid var(--vscode-focusBorder)', '2px solid rgba(0, 0, 0, 0)',
  'var(--vscode-foreground)', 'var(--vscode-descriptionforeground)'], 'the one shown has the line, and the other is quieter');
assert.strictEqual(under, '1px solid rgb(1, 2, 3)', 'the line under their row');

const jiraPage = (o) => page('jira', 'sidebar.js', 'sidebar.css', { signedIn: true, account: 'ann@example.com', projects: [], quarters: [], groups: [], events: {},
  conf: { spaces: [], recentSpaces: [], roots: [], items: {}, open: {}, loading: {} }, ...o });
for (const side of ['jira', 'confluence']) {
  const jira = jiraPage({ confluenceEnabled: true, side });
  const tabs = [...jira.document.querySelectorAll('.side-switch button')];
  assert.deepStrictEqual(tabs.map((b) => b.textContent), ['Jira', 'Confluence']);
  for (const b of tabs) assert.deepStrictEqual(look(jira, b), b.textContent.toLowerCase() === side ? shown : rest, `${b.textContent}, with ${side} shown`);
  assert.strictEqual(jira.getComputedStyle(tabs[0].parentElement).gap, email.getComputedStyle(focused.parentElement).gap, 'the gap between them');
  assert.strictEqual(edge(jira, jira.document.querySelector('.top-line'), 'Bottom'), under, 'the line under their row');
}
// with Confluence off there are no tabs: the address is alone on the line, with nothing under it
const off = jiraPage({ confluenceEnabled: false }), alone = off.document.querySelector('.top-line');
assert.deepStrictEqual([alone.textContent, edge(off, alone, 'Bottom')], ['ann@example.com', 'none']);

console.log('underlined tabs: ok');
