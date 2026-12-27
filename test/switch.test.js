'use strict';
// One switch for every tab (note 101, "One switch for every tab"; Sean, 2026-12-20: "toggle switches in various windows
// and tabs, they are all different, we can unify with a rectangular looking left-to-right switch?"). Parts share no
// files, so each page keeps its own copy of the switch's rules, between the same two comments. This checks that the
// copies are the ones listed here, that each is the switch Sean picked from the mockup ("B") rule for rule, with only
// its page's scope in front, and that nothing else in those files names the switch, so no copy drifts again.
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const START = '/* the switch: the same in every part', END = "/* the switch's end */";
const SW = 'button.sw[role="switch"]';
// each copy, and the scope its page puts in front of every rule (the Repos part keeps every rule of switches.css
// under .switches)
const COPIES = {
  'parts/agents/media/permissionsTab.css': '',
  'parts/agents/src/webview.js': '',
  'parts/repos/media/switches.css': '.switches ',
  'src/connectionsPage.js': '',
};
// the switch: a box 28 by 14 with corners of 2, its border 1, and a square knob of 8 with a gap of 2; off, the knob at
// the left; on, at 16 (28 less the two borders, the gap and the knob) in the button colour; neither (rows that
// differ), dashed and half way, at 9; centred on its line wherever it stands
const RULES = [
  SW + ' { position: relative; display: inline-block; flex: none; align-self: center; box-sizing: border-box; width: 28px; height: 14px; margin: 0; padding: 0; vertical-align: middle; border-radius: 2px; border: 1px solid var(--vscode-checkbox-border, var(--vscode-contrastBorder, rgba(128, 128, 128, 0.6))); background: var(--vscode-checkbox-background, transparent); cursor: pointer; }',
  SW + ' .knob { position: absolute; top: 2px; left: 2px; width: 8px; height: 8px; border-radius: 1px; background: var(--vscode-descriptionForeground); }',
  SW + '.on { background: var(--vscode-button-background); border-color: var(--vscode-button-background); }',
  SW + '.on .knob { left: 16px; background: var(--vscode-button-foreground); }',
  SW + '.mixed { border-style: dashed; background: var(--vscode-inputOption-activeBackground, transparent); }',
  SW + '.mixed .knob { left: 9px; background: var(--vscode-foreground); }',
  SW + ':hover { border-color: var(--vscode-focusBorder); }',
  SW + ':focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 2px; }',
  SW + ':disabled { opacity: 0.5; cursor: default; }',
];

// every copy there is: a file of a part's or of Agentic Works' own, outside the tests and modules, that holds the
// start comment
const files = [];
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === 'test' || e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(css|js)$/.test(e.name)) files.push(p);
  }
};
for (const dir of ['parts', 'src']) walk(path.join(root, dir));
const found = files.filter((f) => fs.readFileSync(f, 'utf8').includes(START)).map((f) => path.relative(root, f).split(path.sep).join('/')).sort();
assert.deepStrictEqual(found, Object.keys(COPIES).sort(), 'the copies of the switch');

const RULE = /([^{}]+)\{([^{}]*)\}/g;
for (const [file, scope] of Object.entries(COPIES)) {
  const text = fs.readFileSync(path.join(root, file), 'utf8');
  const a = text.indexOf(START), b = text.indexOf(END);
  assert(a >= 0 && b > a, file + ': the switch, between its two comments');
  assert.strictEqual(text.indexOf(START, a + 1), -1, file + ': the switch once');
  const block = text.slice(text.indexOf('*/', a) + 2, b);
  assert.strictEqual(block.replace(RULE, '').trim(), '', file + ': nothing but rules between the comments');
  const rules = [...block.matchAll(RULE)].map(([, sel, body]) => sel.trim().split(/\s*,\s*/).map((s) => {
    assert(s.startsWith(scope + SW), file + ': ' + s + ' is the switch, in the page\'s scope');
    return s.slice(scope.length);
  }).join(', ') + ' { ' + body.trim().replace(/\s+/g, ' ') + ' }');
  assert.deepStrictEqual(rules, RULES, file + ': the switch Sean picked, rule for rule');
  // and no other rule of the file names the switch, which would restyle it on that page only
  const rest = text.slice(0, a) + text.slice(b + END.length);
  assert(!rest.includes('button.sw') && !rest.includes('sw[role'), file + ': the switch named only between the comments');
}
console.log('switch: ok');
