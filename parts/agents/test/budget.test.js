'use strict';
// The gateway budget's reading in words (src/budget.js).
const assert = require('assert');
const { budgetView, OLD_MS } = require('../src/budget');

const now = Date.parse('2026-11-30T20:39:00Z'), O = { now, locale: 'en-US', timeZone: 'UTC', usagePage: true };
const R = { limit: 600, used: 83.91, currency: 'USD', resetsAt: '2026-12-27T22:57:12Z', since: '2026-11-27T22:57:12Z', period: '30 days', extras: [], pending: false, note: '' };
const S = (o) => Object.assign({ reading: R, readAt: now - 60e3, failure: null, signIn: 'none', signInEnd: null, progress: '' }, o);
const v = budgetView(S(), O);
assert.deepStrictEqual([v.text, v.level, v.italic, v.action], ['27.1d 86%', 'ok', false, 'panel'], 'a click opens the panel, usage page or not: the page is its Budget row\'s link (Sean, 2026-12-05)');
assert.strictEqual(v.title, 'Gateway budget: 86% left, $516.09 of $600.\nRefills Dec 27, 10:57 PM (27.1d).\nRead 1 minute ago.\nClick for detail.');
assert.deepStrictEqual(v.panel, { budget: '$600 per 30 days', page: true, rows: [{ name: 'Budget', left: '86% · $516.09 of $600', refills: 'Dec 27, 10:57 PM (27.1d)', level: 'ok' }],
  used: '$83.91 used since Nov 27, 10:57 PM. Read 1 minute ago.', note: '', reason: '', signIn: false });
const used = budgetView(S(), { ...O, display: 'used' });
assert.deepStrictEqual([used.text, used.title.split('\n')[0]], ['27.1d 14%', 'Gateway budget: 14% used, $83.91 of $600.']);
const noPage = budgetView(S(), { ...O, usagePage: false });
assert.deepStrictEqual([noPage.action, noPage.title.split('\n').pop(), noPage.panel.page, v.panel.page], ['panel', 'Click for detail.', false, true], 'without one, the Budget row is no link');
// low, nearly out, spent, more than spent
const at = (used, extras = []) => budgetView(S({ reading: { ...R, used, extras } }), O);
assert.deepStrictEqual([at(460).text, at(460).level], ['27.1d 23%', 'warn']); assert.ok(at(460).title.includes('\nLow.\n'));
assert.deepStrictEqual([at(560).text, at(560).level], ['27.1d 6%', 'error']); assert.ok(at(560).title.includes('\nNearly out.\n'));
for (const u of [600, 612]) assert.deepStrictEqual([at(u).text, at(u).level, at(u).title],
  ['27.1d 0%', 'error', 'Budget spent: the gateway turns requests away until Dec 27, 10:57 PM.\nRead 1 minute ago.\nClick for detail.']);
// an extra budget with money left: yellow at most, and a spent budget reads as covered
const TEMP = { name: 'Temporary budget', left: 42, until: '2026-12-03T17:00:00Z', shared: false }, TEAM = { name: 'Team budget', left: 300, until: '2026-12-31T08:00:00Z', shared: true };
assert.strictEqual(at(560, [TEMP]).level, 'warn');
assert.deepStrictEqual([at(600, [TEMP]).level, at(600, [TEMP]).title.split('\n').slice(0, 2)],
  ['warn', ['Budget spent; the temporary budget ($42.00 left, until Dec 3, 5:00 PM) is covering requests.', 'Refills Dec 27, 10:57 PM (27.1d).']]);
assert.strictEqual(at(600, [{ ...TEMP, left: null }]).level, 'error', 'an unknown balance covers nothing');
assert.ok(at(100, [TEMP, TEAM]).title.includes('\nTemporary budget: $42.00 left, until Dec 3, 5:00 PM.\nTeam budget (shared): $300.00 left, until Dec 31, 8:00 AM.\n'));
assert.ok(at(100, [{ ...TEMP, left: null }]).title.includes('\nTemporary budget: balance not known yet.\n'));
assert.deepStrictEqual(at(100, [TEAM]).panel.rows[1], { name: 'Team budget (shared)', left: '$300.00 left', refills: 'until Dec 31, 8:00 AM', level: 'ok' });
// no date yet; a date gone by; no budget set; being updated
const nod = budgetView(S({ reading: { ...R, resetsAt: null, since: null } }), O);
assert.deepStrictEqual([nod.text, nod.title.split('\n')[1], nod.panel.used], ['86%', 'The period starts with your first request.', '$83.91 used this period. Read 1 minute ago.']);
const past = budgetView(S({ reading: { ...R, resetsAt: '2026-11-29T22:57:12Z' } }), O);
assert.deepStrictEqual([past.text, past.italic, past.title.split('\n')[1]], ['86%', true, 'Refilled Nov 29, 10:57 PM; the next reading shows the new period.']);
const none = budgetView(S({ reading: { ...R, limit: null } }), O);
assert.deepStrictEqual([none.text, none.level, none.title, none.panel.budget, none.panel.rows],
  ['$83.91', 'ok', 'The gateway sets you no budget. $83.91 spent this period.\nRead 1 minute ago.\nClick for detail.', 'none set', []]);
const pend = budgetView(S({ reading: { ...R, pending: true } }), O);
assert.ok(pend.italic && pend.title.includes('\nThe gateway is still applying a change to your budget, so these figures may be out of date.\n'));
// old, and failed
assert.deepStrictEqual([budgetView(S({ readAt: now - 16 * 60e3 }), O).italic, budgetView(S({ readAt: now - 14 * 60e3 }), O).italic], [true, false]);
const failed = budgetView(S({ readAt: now - 20 * 60e3, failure: { reason: "the gateway can't be reached (on the VPN?)", at: now - 60e3 } }), O);
assert.ok(failed.italic && failed.title.includes("\nCouldn't read the gateway budget at 8:38 PM: the gateway can't be reached (on the VPN?). This reading is from 8:19 PM.\n"));
// an old reading's day: named when it isn't today
const day3 = budgetView(S({ readAt: now - 3 * 86400e3, failure: { reason: 'the VPN is down', at: now - 60e3 } }), O);
assert.ok(day3.title.includes('This reading is from Nov 27, 8:39 PM.\n'), day3.title);
const sameDay = budgetView(S({ readAt: now - 3600e3, failure: { reason: 'the VPN is down', at: now - 60e3 } }), O);
assert.ok(sameDay.title.includes('This reading is from 7:39 PM.\n'), sameDay.title);
const first = budgetView(S({ reading: null, readAt: null }), O);
assert.deepStrictEqual([first.text, first.level, first.italic, first.action, first.title], ['—', 'none', false, 'panel', 'Reading the gateway budget…\nClick for detail.']);
const nothing = budgetView(S({ reading: null, readAt: null, failure: { reason: "the budget helper isn't installed", at: now } }), O);
assert.deepStrictEqual([nothing.text, nothing.italic, nothing.title], ['—', true, "Couldn't read the gateway budget: the budget helper isn't installed.\nClick for detail."]);
// signing in
const need = budgetView(S({ signIn: 'needed' }), O);
assert.deepStrictEqual([need.text, need.level, need.action, need.panel.signIn], ['sign in', 'warn', 'signIn', true]);
assert.strictEqual(need.title, "The gateway sign-in has run out and can't be renewed without you. Click to sign in; a window opens.");
const ended = (signInEnd, failure = null) => budgetView(S({ signIn: 'needed', signInEnd, failure }), O).title.split('\n')[1];
assert.strictEqual(ended({ kind: 'signIn', reason: '' }), "The sign-in wasn't completed.");
assert.strictEqual(ended({ kind: 'timeout', reason: 'the budget helper took too long' }), 'That took too long.');
assert.strictEqual(ended({ kind: 'failed', reason: 'the gateway sign-in is in use by another helper' }), 'The gateway sign-in is in use by another helper.');
assert.strictEqual(ended(null, { reason: "the gateway can't be reached (on the VPN?)", at: now }), "The gateway can't be reached (on the VPN?).");
const running = budgetView(S({ signIn: 'running', progress: 'sign in in the window that opens.' }), O);
assert.deepStrictEqual([running.text, running.level, running.action, running.title], ['signing in…', 'none', 'none', 'Signing in to the gateway: sign in in the window that opens. Closing its window cancels.']);
assert.strictEqual(budgetView(S({ signIn: 'running' }), O).title, 'Signing in to the gateway. Closing its window cancels.');
// a needed or running sign-in shows no figures, so no italics, however old the reading
for (const signIn of ['needed', 'running']) assert.strictEqual(budgetView(S({ signIn, readAt: now - 20 * 60e3 }), O).italic, false, signIn);
assert.strictEqual(OLD_MS, 900000);
console.log('budget tests passed');
