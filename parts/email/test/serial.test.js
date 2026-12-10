'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createSerial } = require('../src/serial');

const deferred = () => {
  const d = {};
  d.promise = new Promise((resolve, reject) => { d.resolve = resolve; d.reject = reject; });
  return d;
};
const tick = () => new Promise((resolve) => setImmediate(resolve));

test('reads run one at a time, in the order asked', async () => {
  const serial = createSerial();
  const gates = [deferred(), deferred(), deferred()];
  const started = [];
  const results = gates.map((gate, i) => serial.run(async () => { started.push(i); return gate.promise; }));
  await tick();
  assert.deepStrictEqual(started, [0]);
  gates[0].resolve('a');
  await tick();
  assert.deepStrictEqual(started, [0, 1]);
  gates[1].resolve('b');
  await tick();
  assert.deepStrictEqual(started, [0, 1, 2]);
  gates[2].resolve('c');
  assert.deepStrictEqual(await Promise.all(results), ['a', 'b', 'c']);
});

test('a read that fails fails for its caller only, and the next one runs', async () => {
  const serial = createSerial();
  const failed = serial.run(() => Promise.reject(new Error('x')));
  const next = serial.run(() => Promise.resolve('ok'));
  await assert.rejects(failed, /x/);
  assert.strictEqual(await next, 'ok');
});
