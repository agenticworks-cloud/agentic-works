'use strict';
// What came of his time-off requests (note 314, "Told what came of it"). The company's program only lists what it has
// now, so what waits is written down, in one folder every window shares, and each list read is held against it:
//   requests/<sha1(id)>.json  { id, type, from, to, hours, state, at, told?, seen? }
//        state: 'waiting'; 'approved' or 'refused', to be told; 'cancelled', taken back here
//   checked.json              { at }: when a window last read or asked for the list
//   signIn.json               there while he has been told that the program's sign-in ran out
// Being told is a desktop notification (Agentic Works Audio's, as for meetings), one on the Teams icon's badge, and a line
// in Today until he has seen it. No VS Code API here.
const fs = require('node:fs');
const path = require('node:path');
const { sha1, writeJson, readJson, list, createWatch } = require('./sharedFolder');
const { SNOOZE_MS } = require('./reminders');
const { isoOf, inWords } = require('./days');

const TICK_MS = 60000;
const CHECK_MS = 60 * 60000;   // how often the program is asked, with the calendar closed, while something waits
const SETTLE_MS = 10 * 60000;  // a request seen this lately isn't taken for gone when a list lacks it
const STATES = ['waiting', 'approved', 'refused', 'cancelled'];
const SAID = { waiting: 'waiting for approval', approved: 'approved', refused: 'not approved' };

const daysOf = (r) => (r.from === r.to ? inWords(r.from) : `${inWords(r.from)} to ${inWords(r.to)}`);
const isRecord = (r) => !!r && typeof r.id === 'string' && typeof r.from === 'string' && typeof r.to === 'string' && STATES.includes(r.state);

/**
 * @param o.dir         the folder
 * @param o.on()        he is to be told: signed in to Teams, the calendar allowed, and the company names a program
 * @param o.name()      the program's name
 * @param o.timers      { setInterval, clearInterval }
 * @param o.check()     asks the program for its list, which comes back through took()
 * @param o.companion   { has: () => Promise<boolean>, remind(r) => Promise<{ answer }> }: extension.js's, for the reminders
 * @param o.onBadge(count, tooltip)  the badge's share
 * @param o.changed()   the records changed, here or in another window
 */
function createTimeOffNews({ dir, watch, now = Date.now, on, name, timers, check, companion, onBadge, changed, log = () => {} }) {
  const requestsDir = path.join(dir, 'requests'), checkedFile = path.join(dir, 'checked.json'), signInFile = path.join(dir, 'signIn.json');
  const snoozed = new Map();   // by id: { until, k }, from a notification of this window's
  let stopped = false, running = null, again = false, badgeKey = null;

  const fileOf = (id) => path.join(requestsDir, `${sha1(id)}.json`);
  const over = (r) => r.to < isoOf(now());
  const stored = () => list(requestsDir).filter((n) => n.endsWith('.json')).map((n) => readJson(path.join(requestsDir, n))).filter(isRecord);
  /** Those whose days aren't over, by their first day. */
  const records = () => stored().filter((r) => !over(r)).sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  const find = (id) => { const r = readJson(fileOf(id)); return isRecord(r) ? r : null; };
  const write = (r) => { writeJson(fileOf(r.id), r); };
  const drop = (id) => { snoozed.delete(id); fs.rmSync(fileOf(id), { force: true }); };
  const put = ({ id, type, from, to, hours }, state) => write({ id, type, from, to, hours, state, at: now() });

  /** The program's list, read by this window. `there`: every id in it, one that isn't well formed too. */
  function took(requests, there = new Set(requests.map((r) => r.id))) {
    writeJson(checkedFile, { at: now() });
    fs.rmSync(signInFile, { force: true });
    for (const r of requests) {
      const was = find(r.id);
      if (over(r)) { if (was) drop(r.id); continue; }
      if (was && was.state === 'cancelled') continue;
      if (r.status === 'pending' && (!was || was.state !== 'waiting')) put(r, 'waiting');
      if (r.status === 'approved' && was && was.state !== 'approved') put(r, 'approved');
      // the same request on other days, changed in the program itself: when it was first seen, and that he was told, stay
      if (was && was.state === (r.status === 'pending' ? 'waiting' : r.status) && ['type', 'from', 'to', 'hours'].some((k) => was[k] !== r[k])) {
        const { type, from, to, hours } = r;
        write({ ...was, type, from, to, hours });
      }
    }
    for (const r of records()) if (r.state === 'waiting' && !there.has(r.id) && now() - r.at >= SETTLE_MS) put(r, 'refused');
    tick();
  }

  /** The line in Today was clicked or closed, or the notification dismissed. A refused one's day stays in the calendar. */
  function see(id) {
    const r = find(id);
    if (!r) return;
    if (r.state === 'approved') drop(id); else if (r.state === 'refused') write({ ...r, seen: true });
    tick();
  }

  const untold = (all) => all.filter((r) => (r.state === 'approved' || r.state === 'refused') && !r.seen);
  const why = (r) => (r.state === 'approved' ? 'was approved' : `wasn't approved: it was rejected, or cancelled in ${name()}`);
  /** Today's lines: what he is to be told, then what waits. */
  function rows() {
    if (!on()) return [];
    const all = records();
    return [...untold(all), ...all.filter((r) => r.state === 'waiting')]
      .map((r) => ({ id: r.id, state: r.state, text: `Time off ${daysOf(r)}`, said: SAID[r.state], tip: r.state === 'waiting' ? 'Click for its day in the calendar, where it can be cancelled' : `Your time off ${why(r)}` }));
  }

  function badge(told) {
    const value = told.length, tooltip = told.map((r) => `Time off ${daysOf(r)} ${SAID[r.state]}`).join('\n');
    if (`${value}\n${tooltip}` === badgeKey) return;
    badgeKey = `${value}\n${tooltip}`;
    onBadge(value, tooltip);
  }

  /** One notification for a request: its key is new for each Snooze, as the companion shows a key once across windows. */
  function tell(r, k) {
    write({ ...r, told: true });
    const key = `time-off/${r.id}/${r.state}:${k ? `now:${k}` : 'soon'}`;
    Promise.resolve().then(() => companion.remind({ key, id: r.id, kind: 'soon', title: 'Time off', text: `Your time off ${r.from === r.to ? 'on' : 'from'} ${daysOf(r)} ${why(r)}`, joinable: false }))
      .then((res) => {
        const answer = res && res.answer;
        if (stopped) return;
        if (answer === 'dismiss') see(r.id);
        if (answer === 'snooze') snoozed.set(r.id, { until: now() + SNOOZE_MS, k: k + 1 });
      }).catch(log);
  }

  async function once() {
    if (!on()) return badge([]);
    for (const r of stored()) if (over(r)) drop(r.id);
    if (records().some((r) => r.state === 'waiting') && now() - ((readJson(checkedFile) || {}).at || 0) >= CHECK_MS) {
      writeJson(checkedFile, { at: now() });   // first, so no other window asks as well
      await check();
      if (stopped || !on()) return badge([]);
    }
    const told = untold(records());
    badge(told);
    for (const id of [...snoozed.keys()]) if (!told.some((r) => r.id === id)) snoozed.delete(id);
    const due = told.filter((r) => { const z = snoozed.get(r.id); return z ? now() >= z.until : !r.told; });
    if (!due.length || !(await companion.has()) || stopped) return undefined;
    for (const { id } of due) {
      const r = find(id), z = snoozed.get(id);   // as it is now: another window may have told him meanwhile
      if (!r || r.seen || (r.told && !z)) continue;
      snoozed.delete(id);
      tell(r, z ? z.k : 0);
    }
    return undefined;
  }
  /** One check now; one asked while another runs runs once after it. */
  function tick() {
    if (stopped) return Promise.resolve();
    if (running) { again = true; return running; }
    running = (async () => {
      do { again = false; try { await once(); } catch (e) { log(e); } } while (again && !stopped);
    })().finally(() => { running = null; });
    return running;
  }

  const { onChange, dispose } = createWatch([requestsDir], watch);
  onChange(() => { changed(); tick(); });
  const interval = timers.setInterval(() => { tick(); }, TICK_MS);

  return {
    took, see, drop, rows, records, find, tick,
    /** Filed here a moment ago: it waits, whatever the next list says. */
    filed(r) { put(r, 'waiting'); },
    /** Taken back here: no news when it leaves the list. */
    cancelled(r) { put(r, 'cancelled'); tick(); },
    /** The program's sign-in ran out: true for the one window that is to say so, until a list is read again. */
    signInWanted() { if (readJson(signInFile)) return false; writeJson(signInFile, { at: now() }); return true; },
    stop() { if (stopped) return; stopped = true; timers.clearInterval(interval); dispose(); badge([]); },
  };
}

module.exports = { createTimeOffNews, CHECK_MS, SETTLE_MS, SNOOZE_MS };
