'use strict';
// A site's own time (parts/*/src/serverClock.js, the same bytes in the Teams, Jira and Email parts), heard from its
// answers' Date.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const { createServerClock } = require('../parts/teams/src/serverClock');
const T = Date.parse('2026-12-26T18:00:00Z'), MIN = 60000, HOUR = 60 * MIN;

/** A site whose time is `t`, and a computer whose clock is `off` ms ahead of it. */
function pair(off, t = T) {
  const w = { t, off, clock: createServerClock({ now: () => w.t + w.off }) };
  /** A request `out` ms on its way there, its answer dated as it leaves and `back` ms on its way here. */
  w.ask = (out = 100, back = 100) => {
    const asked = w.t + w.off;
    w.t += out; const date = new Date(w.t).toUTCString();
    w.t += back; w.clock.heard(date, asked);
    return w;
  };
  w.early = () => w.t - w.clock.now();   // how much earlier than the site's time it says it is
  return w;
}

test("a clock that is right is left as it is, however long an answer takes: it is this computer's time to the millisecond", () => {
  const w = pair(0);
  assert.strictEqual(w.early(), 0, 'nothing heard yet');
  for (const [out, back] of [[0, 0], [1, 999], [30000, 0], [0, 30000], [450, 3]]) {
    w.t += 1317; w.ask(out, back);
    assert.strictEqual(w.early(), 0, `${out} ms there, ${back} ms back`);
  }
});

test("a clock that is off, either way and by any time: it is the site's time, never later, and earlier by no more than the answer took and its date's whole second", () => {
  for (const off of [-72 * HOUR, -5 * MIN, -2500, 2500, 10000, 5 * MIN, 8 * HOUR]) {
    for (const [out, back] of [[0, 0], [100, 100], [0, 1200], [1200, 0]]) for (const ms of [0, 1, 500, 999]) {
      const early = pair(off, T + ms).ask(out, back).early();
      assert.ok(early >= 0 && early < 1000 + out + back, `${off} ms off, asked ${ms} ms into a second, ${out} ms there, ${back} ms back: ${early} ms early`);
    }
  }
});

test('it stays there between answers and with the next ones, and follows a clock that is put right, or moved, from the next answer on', () => {
  const w = pair(5 * MIN).ask(), early = w.early();
  for (let i = 0; i < 5; i++) { w.t += 7 * MIN + 123; assert.strictEqual(w.early(), early); w.ask(200, 200); assert.strictEqual(w.early(), early); }
  for (const off of [0, -2 * HOUR, 8 * HOUR, 0]) {
    w.off = off; w.ask();
    assert.ok(w.early() >= 0 && w.early() < 1200, `now ${off} ms off: ${w.early()} ms early`);
  }
});

test("an answer with no date, or one that isn't a date, changes nothing", () => {
  for (const off of [0, 5 * MIN]) {
    const w = pair(off).ask(), early = w.early();
    for (const date of [null, undefined, '', 'yesterday']) { w.clock.heard(date, w.t + w.off); assert.strictEqual(w.early(), early, String(date)); }
  }
});

test('the copies are byte for byte the same', () => {
  const read = (p) => fs.readFileSync(path.join(__dirname, '..', 'parts', p, 'src', 'serverClock.js'));
  for (const part of ['jira', 'email']) assert.ok(read('teams').equals(read(part)), part);
});
