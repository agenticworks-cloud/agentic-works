'use strict';
// Times are shown in the machine's own zone, so every input here is built from local parts: no test depends on TZ.
const test = require('node:test'); const assert = require('node:assert');
const { clock, dayClock, copyTime } = require('../src/time');

const local = (m, d, h, min) => new Date(2026, m, d, h, min).toISOString();

test('clock is the local hour and minute, with a leading zero', () => {
  assert.strictEqual(clock(local(11, 5, 14, 1)), '14:01');
  assert.strictEqual(clock(local(11, 5, 7, 5)), '07:05');
  assert.strictEqual(clock(local(11, 5, 0, 0)), '00:00');
});

test('dayClock is the clock for today and the day and clock for any other day', () => {
  const now = new Date(2026, 11, 5, 18, 30).getTime();
  assert.strictEqual(dayClock(local(11, 5, 14, 1), now), '14:01');
  assert.strictEqual(dayClock(local(11, 5, 0, 0), now), '00:00');
  assert.strictEqual(dayClock(local(11, 4, 23, 59), now), 'Dec 4, 23:59');
  assert.strictEqual(dayClock(local(0, 9, 8, 30), now), 'Jan 9, 08:30');
  // a day later, an hour apart: the calendar day decides, not the hours between
  assert.strictEqual(dayClock(local(11, 5, 23, 59), new Date(2026, 11, 6, 0, 1)), 'Dec 5, 23:59');
});

test('copyTime is the day and clock in the form of a copied thread', () => {
  assert.strictEqual(copyTime(local(11, 5, 14, 1)), 'Dec 5 14:01');
  assert.strictEqual(copyTime(local(5, 30, 9, 7)), 'Jun 30 09:07');
});
