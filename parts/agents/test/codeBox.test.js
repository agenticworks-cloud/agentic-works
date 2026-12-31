'use strict';
// The box at the top of the window that asks for the code a sign-in's page ends with (src/codeBox.js, note 230): a text
// pasted is given by itself, one typed with Enter; what is said of it; what closing it does, and Copy the link's notices.
// What the sign-in makes of all that is in host.test.js.
const assert = require('assert');
const { codeBox } = require('../src/codeBox');

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** A place, open, with a made-up box of VS Code's: `on` tells it what VS Code would, dispose() hides it, as VS Code does. */
function opened(ask = {}) {
  const on = {}, given = [], said = [], hear = (what) => (f) => { on[what] = f; };
  let cancels = 0;
  const box = { value: '', validationMessage: '', valueSelection: undefined, onDidChangeValue: hear('change'), onDidAccept: hear('accept'), onDidTriggerButton: hear('button'), onDidHide: hear('hide'),
    show() {}, dispose() { on.hide(); } };
  const window = { createInputBox: () => box, showInformationMessage: (text) => { said.push(['info', text]); }, showWarningMessage: (text) => { said.push(['warning', text]); } };
  const place = codeBox({ vscode: { ThemeIcon: class {}, window } });
  place.open(Object.assign({ give: async (text) => { given.push(text); return { ok: true }; }, copyLink: async () => {}, cancel: () => { cancels += 1; }, opening: () => false }, ask));
  return { on, box, given, said, place, change: (text) => { box.value = text; on.change(text); }, cancels: () => cancels };
}

(async () => {
  // more than one character new at once is a paste, wherever it lands and whatever it takes the place of
  for (const [was, now, paste, what] of [
    ['', 'a', false, 'the first letter typed'],
    ['', 'ab', true, 'two at once'],
    ['ab', 'abc', false, 'typed at its end'],
    ['bc', 'abc', false, 'at its start'],
    ['ac', 'abc', false, 'in between'],
    ['ab', 'abcd', true, 'pasted at its end'],
    ['cd', 'abcd', true, 'at its start'],
    ['ad', 'abcd', true, 'in between'],
    ['abcd', 'x', false, 'one letter typed in place of it all'],
    ['abcd', 'xy', true, 'pasted in place of it all'],
    ['abcd', 'wxyz', true, 'as long as what was there'],
    ['aa', 'aaa', false, 'the same letter again, typed'],
    ['aa', 'aaaa', true, 'and pasted'],
    ['abcabc', 'abc', false, 'part of it deleted'],
    ['abc', '', false, 'all of it'],
    ['abc', 'abc', false, 'the same text told again'],
  ]) {
    const o = opened();
    for (let n = 1; n <= was.length; n += 1) o.change(was.slice(0, n));
    assert.deepStrictEqual(o.given, [], `"${was}" typed`);
    o.change(now);
    assert.deepStrictEqual(o.given, paste ? [now] : [], `"${was}" to "${now}": ${what}`);
  }

  // one that is taken leaves the box as it is: the sign-in goes on, and says so
  {
    const o = opened(); o.change('one#code'); await wait(0);
    assert.deepStrictEqual([o.given, o.box.validationMessage, o.box.valueSelection], [['one#code'], '', undefined]);
  }

  // the sign-in over while a code is checked: what is said of that code comes too late for the box, which has gone
  {
    let answer; const o = opened({ give: () => new Promise((resolve) => { answer = resolve; }) });
    o.change('one#code'); o.place.close(); answer({ text: 'not taken' }); await wait(0);
    assert.deepStrictEqual([o.box.validationMessage, o.box.valueSelection], ['', undefined]);
  }

  // hidden, by Esc say, it cancels the sign-in; hidden as the sign-in ends, nothing, nor by what VS Code asks before it
  // opens the page, in a box of its own
  {
    const o = opened(); o.on.hide(); assert.strictEqual(o.cancels(), 1);
    const p = opened(); p.place.close(); assert.strictEqual(p.cancels(), 0);
    let opening = true; const q = opened({ opening: () => opening });
    q.on.hide(); assert.strictEqual(q.cancels(), 0);
    opening = false; q.on.hide(); assert.strictEqual(q.cancels(), 1);
  }

  // Copy the link: copied, or why not, whatever it failed with
  for (const [copyLink, said] of [
    [async () => {}, ['info', 'Perch: the sign-in\'s link is copied.']],
    [async () => { throw new Error('no clipboard'); }, ['warning', 'Perch: the sign-in\'s link couldn\'t be copied: no clipboard']],
    [() => Promise.reject('refused'), ['warning', 'Perch: the sign-in\'s link couldn\'t be copied: refused']],
    [() => Promise.reject(), ['warning', 'Perch: the sign-in\'s link couldn\'t be copied: undefined']],
  ]) {
    const o = opened({ copyLink }); await o.on.button();
    assert.deepStrictEqual(o.said, [said]);
  }
  console.log('codeBox tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
