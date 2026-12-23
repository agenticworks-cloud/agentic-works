'use strict';
// A finger can't hover (Sean, 2026-12-13, in VS Code for the web on his tablet: "the unpin icon on the workspaces repo in
// the repos sidebar cannot work on a tablet as they show up only when the mouse is hovered over"). In every part's pages,
// a rule that shows a button only on hover has its twin in an @media (hover: none) block of the same stylesheet, so on a
// screen that can't hover the button is always there; or it is one of the few listed below, each with why, and one of
// those that stays hidden there takes no tap there (note 101, Buttons a finger can reach).
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const styleOf = (html) => html.match(/<style[^>]*>([\s\S]*?)<\/style>/)[1];

// every stylesheet in a part's media, and the two pages whose CSS is in their code
const sheets = [];
for (const part of fs.readdirSync(path.join(root, 'parts')).sort()) {
  const media = path.join(root, 'parts', part, 'media');
  if (!fs.existsSync(media)) continue;
  for (const f of fs.readdirSync(media).filter((x) => x.endsWith('.css')).sort()) {
    sheets.push({ name: `parts/${part}/media/${f}`, css: fs.readFileSync(path.join(media, f), 'utf8') });
  }
}
const INLINE = {
  'parts/repos/src/page.js': () => require('../parts/repos/src/page.js').pageHtml({ cspSource: 'x', scriptUri: 'x', selectUri: 'x', nonce: 'n' }),
  'parts/agents/src/webview.js': () => require('../parts/agents/src/webview.js').getHtml({ nonce: 'n', cspSource: 'x', icons: {} }),
};
for (const [name, html] of Object.entries(INLINE)) sheets.push({ name, css: styleOf(html()) });
assert.ok(sheets.length >= 12, `the stylesheets were found (${sheets.length})`);

// what shows or hides a button; a hover's colours and borders are only a hover's
const SHOW = ['visibility', 'display', 'opacity'];
const REVEAL = /:hover[^{}]*\{[^{}]*\b(visibility|display|opacity)\s*:/;

// any other page with CSS in its code has no hover-only button; one that gets one is added to INLINE, so it is checked
for (const dir of ['src', ...fs.readdirSync(path.join(root, 'parts')).flatMap((p) => [`parts/${p}/src`, `parts/${p}/media`])]) {
  const abs = path.join(root, dir);
  if (!fs.existsSync(abs)) continue;
  for (const f of fs.readdirSync(abs).filter((x) => /\.(js|html)$/.test(x))) {
    const name = `${dir}/${f}`;
    if (name in INLINE) continue;
    assert.ok(!REVEAL.test(fs.readFileSync(path.join(abs, f), 'utf8')), `${name} shows something on hover: add it to INLINE in this test`);
  }
}

/** The rules in order, comments left out; an at-rule's own rules in it (@media, @supports, @container…). */
function parse(text) {
  const out = [];
  for (let i = 0; ;) {
    const open = text.indexOf('{', i);
    if (open < 0) return out;
    let depth = 1, j = open + 1;
    for (; depth && j < text.length; j++) depth += text[j] === '{' ? 1 : text[j] === '}' ? -1 : 0;
    // a statement before it (@import …;) is not part of its head
    const head = text.slice(i, open).replace(/^[\s\S]*;/, '').trim(), body = text.slice(open + 1, j - 1);
    out.push(head.startsWith('@') ? { at: head, rules: parse(body) } : { sels: head.split(',').map((s) => s.trim()), body });
    i = j;
  }
}
/** An at-rule's rules, at any depth. */
const inner = (r) => r.rules.flatMap((x) => (x.at ? inner(x) : [x]));
const decls = (body) => Object.fromEntries(body.split(';').map((d) => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]).filter(([k, v]) => k && v));
const isTouch = (r) => r.at && /^@media\s*\(\s*hover\s*:\s*none\s*\)$/.test(r.at);

// The ones that need no twin, each with why. One that stays hidden where nothing hovers is hidden there by the rule
// with its selector without :hover (or the one named), with visibility or display: a tap still hits a button hidden
// by its opacity alone.
const EXCEPTIONS = {
  // Teams' Clear and Needs me: also shown on the selected row, and a tap selects a row (in the Not for you list too),
  // which stays selected while its chat opens
  'parts/teams/media/sidebar.css .row:hover .clear': { selected: true },
  'parts/teams/media/sidebar.css .row:hover .needs-me': { selected: true },
  // dimmed until hovered, not hidden: there to tap
  'parts/agents/src/webview.js .tab .x:hover': { dimmed: '.tab .x' },
  'parts/agents/src/webview.js #meter .phase.none:hover': { dimmed: '#meter .phase.none' },
  // also shown on a message a finger tapped, until a tap elsewhere (the page marks it .tapped; its page test taps it):
  // in an editor tab, a message's Ask in an email thread, and a Teams message's reactions, which on every message would
  // crowd a thread
  'parts/email/media/thread.css .msg:hover > button.ask': { tapped: true },
  'parts/teams/media/conversation.css .msg:hover > .react-bar': { tapped: true, hiddenBy: '.react-bar' },
  // not a button: a repo row's dot, which makes way for the row's button while the mouse is on the row. Where nothing
  // hovers the button is always there, and the dot stays beside it (also after a tap, which leaves the row hovered)
  'parts/repos/src/page.js .row:hover .branch ~ .gbadge': { hides: '.row .branch ~ .acts ~ .gbadge' },
};
/** How specific a selector is, for those here (classes and pseudo-classes only, no ids). */
const weight = (sel) => (sel.match(/[.:]/g) || []).length;
const used = new Set();
let checked = 0;
for (const { name, css } of sheets) {
  const rules = parse(css.replace(/\/\*[\s\S]*?\*\//g, ''));
  const touch = rules.findIndex(isTouch);
  // a hover-only button inside another at-rule (@media, @supports, @container…) would be missed below
  for (const r of rules.filter((x) => x.at && !isTouch(x))) {
    for (const t of inner(r)) {
      assert.ok(!(t.sels.some((s) => s.includes(':hover')) && SHOW.some((p) => p in decls(t.body))), `${name}: ${t.sels.join(', ')} in ${r.at}: give it its twin and a case here`);
    }
  }
  for (const r of rules.filter((x) => x.sels && x.sels.some((s) => s.includes(':hover')))) {
    const shown = Object.entries(decls(r.body)).filter(([p]) => SHOW.includes(p));
    if (!shown.length) continue;
    for (const s of r.sels.filter((x) => x.includes(':hover'))) {
      const twin = s.replace(/:hover/g, ''), ex = EXCEPTIONS[`${name} ${s}`];
      checked++;
      if (ex) {
        used.add(`${name} ${s}`);
        if (ex.selected) assert.ok(r.sels.includes(s.replace(':hover', '.selected')), `${name}: ${s} is shown on the selected row too`);
        if (ex.tapped) assert.ok(r.sels.includes(s.replace(':hover', '.tapped')), `${name}: ${s} is shown on a tapped message too`);
        if (ex.selected || ex.tapped) {
          const by = ex.hiddenBy || twin, d = Object.assign({}, ...rules.filter((x) => x.sels && x.sels.includes(by)).map((x) => decls(x.body)));
          assert.ok(d.visibility === 'hidden' || d.display === 'none' || d['pointer-events'] === 'none', `${name}: ${by} stays hidden where nothing hovers, but a tap there still hits it: hide it with visibility or display, or give ${s} its twin`);
        }
        if (ex.hides) {
          assert.deepStrictEqual(shown, [['visibility', 'hidden']], `${name}: ${s} only hides`);
          const back = touch > rules.indexOf(r) ? rules[touch].rules.filter((x) => x.sels && x.sels.includes(ex.hides)).map((x) => decls(x.body).visibility).filter(Boolean).at(-1) : undefined;
          assert.strictEqual(back, 'visible', `${name}: ${ex.hides} is shown where nothing hovers`);
          assert.ok(weight(ex.hides) >= weight(s), `${name}: ${ex.hides} wins there over ${s}, which a tap leaves on`);
        }
        if (ex.dimmed) {
          const o = rules.filter((x) => x.sels && x.sels.includes(ex.dimmed)).map((x) => decls(x.body).opacity).filter(Boolean).at(-1);
          assert.ok(parseFloat(o) >= 0.5, `${name}: ${ex.dimmed} is there without a hover (opacity ${o})`);
        }
        continue;
      }
      assert.ok(touch > rules.indexOf(r), `${name}: ${s} shows a button only on hover: its twin goes in an @media (hover: none) after it`);
      const got = rules[touch].rules.filter((t) => t.sels && t.sels.includes(twin)).map((t) => decls(t.body));
      for (const [p, v] of shown) assert.ok(got.some((d) => d[p] === v), `${name}: ${twin} { ${p}: ${v} } where nothing hovers`);
      // the twin wins over a rule with its very selector, which comes before it
      for (const later of rules.slice(touch + 1).filter((x) => x.sels && x.sels.includes(twin))) {
        for (const [p] of shown) assert.ok(!(p in decls(later.body)), `${name}: ${twin} sets ${p} after the @media (hover: none), which it overrides`);
      }
    }
  }
}
assert.deepStrictEqual(Object.keys(EXCEPTIONS).filter((k) => !used.has(k)), [], 'an exception no rule needs');
assert.ok(checked >= 13, `the hover rules were found (${checked})`);
console.log(`TOUCH BUTTONS OK (${sheets.length} stylesheets, ${checked} hover rules)`);
