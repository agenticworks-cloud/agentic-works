'use strict';
// When the gateway budget is read (src/budgetReader.js), on a fake clock: a scripted run that each test settles, and a
// Map-backed store. Times are from t0, where each test starts. One block per row of the plan's table, numbered as there.
// a run that stops before it prints 'budgetReader tests passed' fails: on a wait that never ends, with nothing left to
// keep it running, node stops, and with 0 unless this says otherwise
process.exitCode = 1;
const assert = require('assert');
const B = require('../src/budgetReader');
const { BudgetReader } = B;

const T0 = Date.parse('2026-12-01T09:00:00Z'), S = 1000, MIN = 60 * S;
const R = { limit: 600, used: 83.91, currency: 'USD', resetsAt: '2026-12-27T22:57:12Z', since: '2026-11-27T22:57:12Z', period: '30 days', extras: [], pending: false, note: '' };
const OK = { ok: true, reading: R };
const FAILED = { ok: false, kind: 'failed', reason: "the gateway can't be reached (on the VPN?)" };
const TIMEOUT = { ok: false, kind: 'timeout', reason: 'the budget helper took too long' };
const SIGN_IN = { ok: false, kind: 'signIn', reason: '' };
const CANCELLED = { ok: false, kind: 'cancelled', reason: '' };
const flush = () => new Promise((resolve) => setImmediate(resolve));

/** A reader on a fake clock (`t`, its timers, `advance`), with a scripted run (`runs`, `finish`) and a Map-backed store. */
function harness(kept) {
  const h = { t: T0, timers: [], runs: [], changes: [], logs: [], store: new Map() };
  let ids = 0;
  if (kept) h.store.set('agents.gatewayBudget', kept);
  h.setTimeout = (fn, ms) => { h.timers.push({ id: ++ids, at: h.t + Math.max(0, ms), fn }); return ids; };
  h.clearTimeout = (id) => { h.timers = h.timers.filter((x) => x.id !== id); };
  /** Move the clock `ms` on, firing each timer that comes due at its own time, in order. */
  h.advance = (ms) => {
    const end = h.t + ms;
    for (;;) {
      const due = h.timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
      if (!due) break;
      h.timers = h.timers.filter((x) => x !== due);
      h.t = due.at;
      due.fn();
    }
    h.t = end;
  };
  h.to = (ms) => h.advance(T0 + ms - h.t);
  /** Move the clock on, timer by timer, until the next run starts (at most `max`). */
  h.next = (max = 30 * MIN) => {
    const n = h.runs.length, end = h.t + max;
    while (h.runs.length === n) {
      const at = Math.min(...h.timers.map((x) => x.at));
      if (at > end) { h.advance(end - h.t); break; }
      h.advance(at - h.t);
    }
  };
  h.globalState = { get: (k) => h.store.get(k), update: (k, v) => { h.store.set(k, v); return Promise.resolve(); } };
  h.run = (mode, { signal, onProgress }) => new Promise((resolve) => h.runs.push({ mode, at: h.t - T0, signal, onProgress, resolve }));
  /** Settle run `i` with `result`, and let the reader take it. */
  h.finish = async (i, result) => { h.runs[i].settled = true; h.runs[i].resolve(result); await flush(); };
  h.at = () => h.runs.map((r) => r.at);
  h.open = () => h.runs.filter((r) => !r.settled).length;   // the runs going
  h.reader = new BudgetReader({
    run: h.run, store: h.globalState, onChange: () => h.changes.push(h.t - T0), now: () => h.t,
    setTimeout: h.setTimeout, clearTimeout: h.clearTimeout, log: (l) => h.logs.push(l),
  });
  /** A gateway tab comes into view, or its window regains focus. */
  h.view = () => { h.reader.update({ active: true, inView: false }); h.reader.update({ active: true, inView: true }); };
  return h;
}

(async () => {
  // the spec's numbers
  assert.deepStrictEqual([B.FRESH_MS, B.AFTER_TURN_MS, B.POLL_MS, B.FLOOR_MS, B.BACKOFF_MS, B.SIGN_IN_GAP_MS, B.TICK_MS, B.STORE_KEY],
    [60000, 20000, 300000, 30000, [60000, 120000, 300000, 600000], 300000, 60000, 'agents.gatewayBudget']);

  // 1. inactive: a turn's end, a refresh and 10 minutes start nothing
  { const h = harness();
    h.reader.turnEnded(); h.reader.refresh(); h.advance(10 * MIN);
    assert.deepStrictEqual(h.runs, []); }

  // 2. no reading: becoming active, out of view, reads at once
  { const h = harness();
    h.reader.update({ active: true, inView: false });
    assert.deepStrictEqual(h.runs.map((r) => [r.mode, r.at]), [['read', 0]]); }

  // 3. a stored reading 30 s old: becoming active doesn't read; coming into view at +31 s does
  { const h = harness({ reading: R, readAt: T0 - 30 * S });
    h.reader.update({ active: true, inView: false }); h.to(31 * S);
    assert.deepStrictEqual(h.runs, []);
    h.reader.update({ active: true, inView: true });
    assert.deepStrictEqual(h.at(), [31 * S]); }

  // 4. active, out of view, a fresh reading: turns ending at 0, 5 and 10 s get one run, at 20 s, and none more by 2 min
  { const h = harness({ reading: R, readAt: T0 });
    h.reader.update({ active: true, inView: false });
    h.reader.turnEnded(); h.to(5 * S); h.reader.turnEnded(); h.to(10 * S); h.reader.turnEnded();
    h.to(20 * S); assert.deepStrictEqual(h.at(), [20 * S]);
    await h.finish(0, OK); h.to(2 * MIN);
    assert.deepStrictEqual(h.at(), [20 * S]); }

  // 5. active, in view, a reading at t0: runs at 5 and 10 minutes (each taking 10 s: the poll counts from the start);
  //    out of view at 11, none at 15
  { const h = harness({ reading: R, readAt: T0 });
    h.reader.update({ active: true, inView: true });
    h.to(5 * MIN); assert.deepStrictEqual(h.at(), [5 * MIN]); h.advance(10 * S); await h.finish(0, OK);
    h.to(10 * MIN); assert.deepStrictEqual(h.at(), [5 * MIN, 10 * MIN]); h.advance(10 * S); await h.finish(1, OK);
    h.to(11 * MIN); h.reader.update({ active: true, inView: false }); h.to(15 * MIN);
    assert.deepStrictEqual(h.at(), [5 * MIN, 10 * MIN]); }

  // 6. a run at t0, settled ok (at +1 s: the floor counts from the start): a turn's end at +1 s runs at 30 s; a refresh
  //    at +40 s runs at once
  { const h = harness();
    h.reader.update({ active: true, inView: false });
    h.to(1 * S); await h.finish(0, OK); h.reader.turnEnded();
    h.to(30 * S); assert.deepStrictEqual(h.at(), [0, 30 * S]); await h.finish(1, OK);
    h.to(40 * S); h.reader.refresh();
    assert.deepStrictEqual(h.at(), [0, 30 * S, 40 * S]); }

  // 7. a run going: two refreshes and a turn's end get one run, at once when it settles, and none more after 2 min
  { const h = harness();
    h.reader.update({ active: true, inView: false });
    h.to(2 * S); h.reader.refresh(); h.reader.refresh(); h.reader.turnEnded();
    h.to(5 * S); assert.deepStrictEqual(h.at(), [0]);
    await h.finish(0, OK); assert.deepStrictEqual(h.at(), [0, 5 * S]);
    await h.finish(1, OK); h.advance(2 * MIN);
    assert.deepStrictEqual(h.at(), [0, 5 * S]); }

  // 8. out of view, a turn's end after each failure: runs 60, 120, 300, 600 and 600 s apart; a refresh mid-wait runs
  //    at once; an ok resets the waits; failure is { reason, at }, and the reading stays
  { const h = harness({ reading: R, readAt: T0 - 2 * MIN });
    h.reader.update({ active: true, inView: false });                       // an old reading: a run at once
    for (let i = 0; i < 5; i++) { await h.finish(i, FAILED); h.reader.turnEnded(); h.next(); }
    const at = h.at();
    assert.deepStrictEqual(at.slice(1).map((t, i) => (t - at[i]) / S), [60, 120, 300, 600, 600]);
    await h.finish(5, FAILED);
    assert.deepStrictEqual([h.reader.state().failure, h.reader.state().reading], [{ reason: FAILED.reason, at: h.t }, R]);
    h.reader.turnEnded(); h.advance(100 * S); h.reader.refresh();             // 100 s into a 600 s wait
    assert.deepStrictEqual(h.at().slice(6), [h.t - T0]);
    await h.finish(6, OK); h.reader.turnEnded(); h.next();                    // no wait: the floor only
    await h.finish(7, FAILED); h.reader.turnEnded(); h.next();                // the first failure again: a minute
    assert.deepStrictEqual([h.runs[7].at - h.runs[6].at, h.runs[8].at - h.runs[7].at], [30 * S, 60 * S]); }

  // 9. a read answers signIn: 'needed'; a turn's end, in view for 10 minutes, in view again at +2 min and at +5 min 1 s:
  //    one run only, at +5 min 1 s; settled failed, still 'needed', with failure set
  { const h = harness();
    h.reader.update({ active: true, inView: true }); await h.finish(0, SIGN_IN);
    assert.strictEqual(h.reader.state().signIn, 'needed');
    h.reader.turnEnded();
    h.to(2 * MIN); h.view();
    h.to(5 * MIN + S); h.view();
    assert.deepStrictEqual(h.at(), [0, 5 * MIN + S]);
    await h.finish(1, FAILED); h.to(10 * MIN);
    assert.deepStrictEqual(h.at(), [0, 5 * MIN + S]);
    assert.deepStrictEqual([h.reader.state().signIn, h.reader.state().failure], ['needed', { reason: FAILED.reason, at: T0 + 5 * MIN + S }]); }

  // 10. needed: signIn() runs the sign-in; its progress shows; no unattended run meanwhile; signIn, timeout and failed go
  //     back to 'needed' with signInEnd; ok gives 'none' and a reading
  { const h = harness();
    h.reader.update({ active: true, inView: true }); await h.finish(0, SIGN_IN);
    h.reader.signIn();
    assert.deepStrictEqual([h.runs.length, h.runs[1].mode, h.reader.signingIn, h.reader.state().signIn, h.reader.state().progress], [2, 'signIn', true, 'running', '']);
    const n = h.changes.length;
    h.runs[1].onProgress('sign in in the window that opens');
    assert.deepStrictEqual([h.reader.state().progress, h.changes.length], ['sign in in the window that opens', n + 1]);
    h.reader.turnEnded(); h.advance(10 * MIN);                                // a turn's end, and 10 minutes in view
    assert.strictEqual(h.runs.length, 2);
    for (const [i, result] of [[1, SIGN_IN], [2, TIMEOUT], [3, FAILED]]) {
      if (i > 1) { h.reader.signIn(); assert.strictEqual(h.runs[i].mode, 'signIn'); }
      await h.finish(i, result);
      const st = h.reader.state();
      assert.deepStrictEqual([st.signIn, st.signInEnd, h.reader.signingIn, h.runs.length], ['needed', { kind: result.kind, reason: result.reason }, false, i + 1]);
    }
    h.reader.signIn(); assert.strictEqual(h.runs[4].mode, 'signIn');
    await h.finish(4, OK);
    assert.deepStrictEqual([h.reader.state().signIn, h.reader.state().reading, h.reader.state().signInEnd], ['none', R, null]); }

  // 11. a read going: signIn() stops it; once it settles cancelled, the sign-in runs; no failure counted
  { const h = harness();
    h.reader.update({ active: true, inView: false });
    h.reader.signIn();
    assert.deepStrictEqual([h.runs[0].signal.aborted, h.runs.length], [true, 1]);
    await h.finish(0, CANCELLED);
    assert.deepStrictEqual([h.runs.map((r) => r.mode), h.reader.state().failure], [['read', 'signIn'], null]); }

  // 12. a read going: Get a key stops it; a refresh meanwhile runs nothing; the key run ends (failed): one read
  { const h = harness();
    h.reader.update({ active: true, inView: false });
    h.reader.keyRunStarted();
    assert.strictEqual(h.runs[0].signal.aborted, true);
    await h.finish(0, CANCELLED); h.reader.refresh(); h.to(1 * MIN);
    assert.strictEqual(h.runs.length, 1);
    h.reader.keyRunEnded(false);
    assert.deepStrictEqual(h.at(), [0, 1 * MIN]); }

  // 13. needed, nothing going: a key run that succeeds reads at once; then one that fails doesn't
  { const h = harness();
    h.reader.update({ active: true, inView: false }); await h.finish(0, SIGN_IN);
    h.to(1 * MIN); h.reader.keyRunStarted(); h.reader.keyRunEnded(true);
    assert.deepStrictEqual(h.at(), [0, 1 * MIN]);
    await h.finish(1, SIGN_IN); assert.strictEqual(h.reader.state().signIn, 'needed');
    h.reader.keyRunStarted(); h.reader.keyRunEnded(false); h.advance(10 * MIN);
    assert.deepStrictEqual(h.at(), [0, 1 * MIN]); }

  // 14. a key run going: signIn() runs nothing, and says why
  { const h = harness();
    h.reader.update({ active: true, inView: false }); await h.finish(0, SIGN_IN);
    h.reader.keyRunStarted(); h.reader.signIn();
    assert.deepStrictEqual([h.runs.length, h.reader.state().signInEnd], [1, { kind: 'failed', reason: "Get a key is running; sign in when it's done" }]); }

  // 15. a run settles ok: the store holds { reading, readAt }, and a second reader on it starts with that reading
  { const h = harness();
    h.reader.update({ active: true, inView: false }); h.to(3 * S); await h.finish(0, OK);
    assert.deepStrictEqual(h.store.get('agents.gatewayBudget'), { reading: R, readAt: T0 + 3 * S });
    const second = new BudgetReader({ run: h.run, store: h.globalState });
    assert.deepStrictEqual(second.state().reading, R);
    second.dispose(); }

  // 16. active, then inactive, 3 minutes each: onChange every 60 s while active, none (and no timer) while inactive
  { const h = harness({ reading: R, readAt: T0 });
    h.reader.update({ active: true, inView: false }); h.advance(3 * MIN);
    h.reader.update({ active: false, inView: false }); h.advance(3 * MIN);
    assert.deepStrictEqual([h.changes, h.timers], [[1 * MIN, 2 * MIN, 3 * MIN], []]); }

  // 17. a run going: dispose() stops it; its late result, and 10 minutes, run and change nothing
  { const h = harness();
    h.reader.update({ active: true, inView: true });
    h.reader.dispose();
    assert.strictEqual(h.runs[0].signal.aborted, true);
    await h.finish(0, OK); h.advance(10 * MIN);
    assert.deepStrictEqual([h.runs.length, h.changes, h.timers], [1, [], []]); }

  // rules the table doesn't pin
  // rule 1: a run going when the last gateway tab closes finishes, and its result is kept
  { const h = harness();
    h.reader.update({ active: true, inView: false }); h.reader.update({ active: false, inView: false });
    await h.finish(0, OK);
    assert.deepStrictEqual([h.reader.state().reading, h.store.get('agents.gatewayBudget').reading, h.runs.length], [R, R, 1]); }
  // rule 1: what is asked while inactive is dropped, not owed: becoming active with a fresh reading reads nothing for it
  { const h = harness({ reading: R, readAt: T0 });
    h.reader.turnEnded(); h.reader.refresh(); h.reader.keyRunStarted(); h.reader.keyRunEnded(true);
    h.to(30 * S); h.reader.update({ active: true, inView: false }); h.advance(1 * MIN);
    assert.deepStrictEqual(h.runs, []); }
  // rule 5: a read that fails while a sign-in is needed clears signInEnd, so the hover's reason is the latest one
  { const h = harness();
    h.reader.update({ active: true, inView: true }); await h.finish(0, SIGN_IN);
    h.reader.signIn(); await h.finish(1, SIGN_IN);
    h.to(5 * MIN); h.view(); await h.finish(2, FAILED);
    assert.deepStrictEqual([h.reader.state().signIn, h.reader.state().signInEnd, h.reader.state().failure], ['needed', null, { reason: FAILED.reason, at: T0 + 5 * MIN }]); }
  // rule 6: a read's progress lines are ignored; a read that answers before it is stopped still lets the sign-in run
  { const h = harness();
    h.reader.update({ active: true, inView: false }); h.runs[0].onProgress('reading the budget');
    assert.deepStrictEqual([h.reader.state().progress, h.changes], ['', []]);
    h.reader.signIn(); await h.finish(0, SIGN_IN);
    assert.deepStrictEqual([h.runs.map((r) => r.mode), h.reader.signingIn], [['read', 'signIn'], true]); }
  // rule 7: a key run that stopped a read is followed by a read, though it failed and no refresh came
  { const h = harness();
    h.reader.update({ active: true, inView: false }); h.reader.keyRunStarted(); await h.finish(0, CANCELLED);
    h.reader.keyRunEnded(false);
    assert.deepStrictEqual(h.runs.map((r) => r.mode), ['read', 'read']); }
  // a sign-in that ends cancelled (the company file lost its budget command) goes back to where it started; one waiting
  // for a read to stop doesn't start once the last gateway tab has closed
  { const h = harness();
    h.reader.update({ active: true, inView: false }); await h.finish(0, SIGN_IN);
    h.reader.signIn(); await h.finish(1, CANCELLED);
    assert.deepStrictEqual([h.reader.state().signIn, h.reader.signingIn], ['needed', false]);
    h.reader.refresh(); h.reader.signIn(); h.reader.update({ active: false, inView: false }); await h.finish(2, CANCELLED);
    assert.deepStrictEqual([h.runs.map((r) => r.mode), h.reader.state().signIn, h.reader.signingIn], [['read', 'signIn', 'read'], 'needed', false]); }
  // ruling: the key run's end takes away "Get a key is running…" (204 gives it only while Get a key runs), and tells the
  // footer; another signInEnd survives a key run
  { const h = harness();
    h.reader.update({ active: true, inView: false }); await h.finish(0, SIGN_IN);
    h.reader.keyRunStarted(); h.reader.signIn();
    const n = h.changes.length; h.reader.keyRunEnded(false);
    assert.deepStrictEqual([h.reader.state().signIn, h.reader.state().signInEnd, h.changes.length, h.runs.length], ['needed', null, n + 1, 1]);
    h.reader.signIn(); await h.finish(1, TIMEOUT);
    h.reader.keyRunStarted(); h.reader.keyRunEnded(false);
    assert.deepStrictEqual([h.reader.state().signIn, h.reader.state().signInEnd], ['needed', { kind: 'timeout', reason: TIMEOUT.reason }]); }

  // review fix 1: while a sign-in is needed, a tab coming into view while Get a key runs, or while a read goes, is
  // dropped, not served when that ends (though the 5 minutes are up); a refresh meanwhile still is
  { const h = harness();
    h.reader.update({ active: true, inView: true }); await h.finish(0, SIGN_IN);
    h.to(1 * MIN); h.reader.keyRunStarted();
    h.to(7 * MIN); h.view();
    h.to(8 * MIN); h.reader.keyRunEnded(false); h.advance(1 * MIN);
    assert.deepStrictEqual(h.at(), [0]);
    h.reader.keyRunStarted(); h.reader.refresh(); h.reader.keyRunEnded(false);
    assert.deepStrictEqual(h.at(), [0, 9 * MIN]);
    h.to(16 * MIN); h.view(); await h.finish(1, SIGN_IN);
    assert.deepStrictEqual([h.at(), h.reader.state().signIn], [[0, 9 * MIN], 'needed']); }

  // review fix 2: a run that resolves something other than a result is a failed run; a sign-in that does goes back to
  // 'needed', and the next read that answers signIn starts no sign-in; a log that throws stops nothing
  { const h = harness();
    h.reader.update({ active: true, inView: false }); await h.finish(0, SIGN_IN);
    h.reader.signIn(); await h.finish(1, undefined);
    assert.deepStrictEqual([h.reader.signingIn, h.reader.state().signIn, h.reader.state().signInEnd],
      [false, 'needed', { kind: 'failed', reason: 'the budget command gave no result' }]);
    h.reader.refresh(); await h.finish(2, SIGN_IN);
    assert.deepStrictEqual([h.runs.map((r) => r.mode), h.logs], [['read', 'signIn', 'read'], ['gateway budget: the signIn run gave no result']]);
    const r = new BudgetReader({ run: h.run, store: h.globalState, onChange: () => { throw new Error('the page is gone'); },
      log: () => { throw new Error('no log'); }, now: () => h.t, setTimeout: h.setTimeout, clearTimeout: h.clearTimeout });
    r.update({ active: true, inView: false }); r.refresh(); await h.finish(3, OK);
    assert.deepStrictEqual([h.runs.length, r.state().reading], [5, R]);
    r.dispose(); }

  // review fix 3: an onChange that calls back in never gets two runs going: a sign-in starts before anyone is told, so
  // a refresh asked then waits for it
  { const h = harness();
    let again = false;
    const r = new BudgetReader({ run: h.run, store: h.globalState, onChange: () => { if (again) { again = false; r.refresh(); } },
      now: () => h.t, setTimeout: h.setTimeout, clearTimeout: h.clearTimeout });
    r.update({ active: true, inView: false }); r.signIn();
    again = true; await h.finish(0, OK);
    assert.deepStrictEqual([h.runs.map((x) => x.mode), h.open()], [['read', 'signIn'], 1]);
    await h.finish(1, OK);
    assert.deepStrictEqual([h.runs.map((x) => x.mode), h.open()], [['read', 'signIn', 'read'], 1]);
    await h.finish(2, SIGN_IN);
    again = true; r.signIn();
    assert.deepStrictEqual([h.runs.map((x) => x.mode).slice(3), h.open()], [['signIn'], 1]);
    r.dispose(); }

  // review fix 4: the read a sign-in waits for answers ok anyway: a cancelled sign-in after it goes back to 'none', not
  // to 'needed' over the fresh reading
  { const h = harness();
    h.reader.update({ active: true, inView: false }); await h.finish(0, SIGN_IN);
    h.reader.refresh(); h.reader.signIn(); await h.finish(1, OK);
    assert.deepStrictEqual([h.runs[2].mode, h.reader.signingIn, h.reader.state().reading], ['signIn', true, R]);
    await h.finish(2, CANCELLED);
    assert.deepStrictEqual([h.reader.state().signIn, h.reader.signingIn], ['none', false]);
    // and one that fails then, a sign-in needed: back to 'needed' with the read's failure as the reason, not an older one
    h.reader.refresh(); await h.finish(3, SIGN_IN); h.reader.signIn(); await h.finish(4, TIMEOUT);
    h.reader.refresh(); h.reader.signIn(); await h.finish(5, FAILED); await h.finish(6, CANCELLED);
    assert.deepStrictEqual([h.runs.map((r) => r.mode).slice(3), h.reader.state().signIn, h.reader.state().signInEnd, h.reader.state().failure.reason],
      [['read', 'signIn', 'read', 'signIn'], 'needed', null, FAILED.reason]); }

  // the reader's own trouble: a run that throws or rejects is a failed run, with its message on one line; an onChange
  // that throws and a store that refuses the reading are logged; the reader goes on
  { const h = harness(), logs = [];
    const answers = [() => { throw new Error('no company file\nat ~/.config'); }, () => Promise.reject(new Error('the gateway file moved.')), () => Promise.resolve(OK)];
    const r = new BudgetReader({
      run: () => answers.shift()(), store: { get: () => undefined, update: () => Promise.reject(new Error('disk full')) },
      onChange: () => { throw new Error('the page is gone'); }, now: () => h.t, setTimeout: h.setTimeout, clearTimeout: h.clearTimeout, log: (l) => logs.push(l),
    });
    r.update({ active: true, inView: false }); await flush();
    assert.deepStrictEqual(r.state().failure, { reason: 'no company file at ~/.config', at: T0 });
    r.refresh(); await flush();
    assert.deepStrictEqual(r.state().failure, { reason: 'the gateway file moved', at: T0 });
    r.refresh(); await flush();
    assert.deepStrictEqual([r.state().reading, r.state().failure], [R, null]);
    assert.deepStrictEqual(logs, [
      'gateway budget: the read run threw: no company file at ~/.config', 'gateway budget: onChange threw: the page is gone',
      'gateway budget: the read run threw: the gateway file moved', 'gateway budget: onChange threw: the page is gone',
      'gateway budget: onChange threw: the page is gone', "gateway budget: the reading couldn't be kept: disk full",
    ]);
    r.dispose(); }

  process.exitCode = 0;   // it got here: the 1 set at the top is cleared
  console.log('budgetReader tests passed');
})().catch((e) => { console.error(e); process.exit(1); });
