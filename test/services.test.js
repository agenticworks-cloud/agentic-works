'use strict';
// What one part offers another (src/services.js, docs/notes/320-email.design.md): offered before or after the use,
// withdrawn with the offering part, never heard by a part that has stopped.
const assert = require('node:assert');
const { Services } = require('../src/services');

const tests = [];
const test = (name, fn) => tests.push({ name, fn });
// A run that stops before it says how it went fails: on a wait that never ends, with nothing left to keep it running,
// node stops, and with 0 unless this says otherwise. The end sets it again
process.exitCode = 1;

test('a use sees a value offered before or after it, and its going', () => {
  const s = new Services({ log: () => {} });
  const use = s.forPart('email').use('microsoftSignIn');
  const seen = [];
  use.onDidChange((v) => seen.push(v));
  assert.strictEqual(use.value, undefined);
  const value = { kind: 'sign-in' };
  const offer = s.forPart('teams').offer('microsoftSignIn', value);
  assert.strictEqual(use.value, value);
  assert.strictEqual(s.forPart('jira').use('microsoftSignIn').value, value, 'a later use sees it at once');
  offer.dispose();
  assert.strictEqual(use.value, undefined);
  assert.deepStrictEqual(seen, [value, undefined]);
});

test("withdraw(id) takes back the part's offers and ends its uses", () => {
  const s = new Services({ log: () => {} });
  const email = s.forPart('email').use('x');
  const heard = [];
  email.onDidChange((v) => heard.push(v));
  const value = { n: 1 };
  s.forPart('teams').offer('x', value);
  s.withdraw('teams');
  assert.strictEqual(email.value, undefined);
  assert.deepStrictEqual(heard, [value, undefined], 'heard once');
  s.withdraw('teams');
  assert.deepStrictEqual(heard, [value, undefined], 'a second withdraw says nothing');

  s.withdraw('email');
  s.forPart('teams').offer('x', { n: 2 });
  assert.strictEqual(email.value, undefined, 'a use of a part that stopped sees nothing');
  assert.deepStrictEqual(heard, [value, undefined], 'and hears nothing');
  assert.strictEqual(s.forPart('email').use('x').value.n, 2, 'a new use of the same part sees it');
});

test('a disposed offer does not take back a later offer of the same name', () => {
  const s = new Services({ log: () => {} });
  const first = s.forPart('a').offer('x', { n: 1 });
  first.dispose();
  s.forPart('b').offer('x', { n: 2 });
  first.dispose();
  assert.strictEqual(s.forPart('c').use('x').value.n, 2);
});

test('a second offer of a name already offered throws, naming the part', () => {
  const s = new Services({ log: () => {} });
  s.forPart('a').offer('x', {});
  assert.throws(() => s.forPart('b').offer('x', {}), /^Error: Agentic Works: service x is already offered by a$/);
});

test('a listener that throws is logged and the others still hear', () => {
  const lines = [];
  const s = new Services({ log: (l) => lines.push(l) });
  const use = s.forPart('email').use('x');
  const heard = [];
  use.onDidChange(() => { throw new Error('boom'); });
  use.onDidChange((v) => heard.push(v));
  const value = {};
  s.forPart('teams').offer('x', value);
  assert.deepStrictEqual(heard, [value]);
  assert.strictEqual(lines.length, 1);
  assert.match(lines[0], /service x.*boom/);
});

test('a disposed listener or use hears nothing more', () => {
  const s = new Services({ log: () => {} });
  const use = s.forPart('email').use('x');
  const heard = [];
  const sub = use.onDidChange((v) => heard.push(v));
  sub.dispose();
  s.forPart('teams').offer('x', {});
  assert.deepStrictEqual(heard, []);
  use.dispose();
  assert.strictEqual(use.value, undefined);
});

(async () => {
  let failed = 0;
  for (const { name, fn } of tests) {
    try {
      await fn();
      console.log(`ok - ${name}`);
    } catch (e) {
      failed++;
      console.log(`not ok - ${name}\n${e.stack}`);
    }
  }
  console.log(failed ? `${failed} of ${tests.length} failed` : `services.test.js passed (${tests.length})`);
  process.exitCode = failed ? 1 : 0;
})();
