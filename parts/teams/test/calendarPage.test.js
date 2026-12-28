'use strict';
// The Calendar tab's page script (note 313, "The Calendar tab"), run in jsdom with a fake acquireVsCodeApi. Times are the
// machine's, as the page shows them; made-up meetings.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const { JSDOM } = require('jsdom');

const BELL = fs.readFileSync(path.join(__dirname, '..', 'media', 'bell.js'), 'utf8');
const KEPT = fs.readFileSync(path.join(__dirname, '..', 'media', 'keptPage.js'), 'utf8');
const FORM = ['newMeeting.js', 'timeOff.js'].map((f) => fs.readFileSync(path.join(__dirname, '..', 'media', f), 'utf8')).join('\n');
const SCRIPT = fs.readFileSync(path.join(__dirname, '..', 'media', 'calendar.js'), 'utf8');
const CSS = fs.readFileSync(path.join(__dirname, '..', 'media', 'calendar.css'), 'utf8');

// opts.now: the page's clock (epoch ms), moved with p.at(ms); opts.saved: the state a reload starts from; opts.storages:
// { sessionStorage, localStorage }, refused without; opts.styled: with its style sheet. The page's setInterval is
// recorded, never run: p.tick() runs the minute timers once.
function page(opts = {}) {
  const dom = new JSDOM(`<!doctype html><head><style>${opts.styled ? CSS : ''}</style></head><body data-kind="chirp.calendar" data-tab="Calendar" data-here="w1"></body>`, { runScripts: 'outside-only' });
  const w = dom.window, posted = []; let saved = opts.saved;
  for (const [name, value] of Object.entries(opts.storages || {})) Object.defineProperty(w, name, { configurable: true, value });
  w.acquireVsCodeApi = () => ({ postMessage: (m) => posted.push(JSON.parse(JSON.stringify(m))), getState: () => saved, setState: (s) => { saved = JSON.parse(JSON.stringify(s)); } });
  const clock = { now: opts.now == null ? T(17, 10, 15) : opts.now }, timers = [];
  w.Date.now = () => clock.now;
  w.setInterval = (fn, ms) => timers.push({ fn, ms });
  // setTimeout is recorded too, with its delay (the card's hide delay): p.flush() runs what's pending, p.delays holds
  // the delays asked for
  const later = [], delays = [];
  w.setTimeout = (fn, ms) => { later.push(fn); delays.push(ms); return later.length; };
  w.clearTimeout = (id) => { if (id) later[id - 1] = null; };
  w.eval(BELL); w.eval(KEPT); w.eval(FORM); w.eval(SCRIPT);
  const send = (data) => w.dispatchEvent(new w.MessageEvent('message', { data }));
  const at = (ms) => { clock.now = ms; };
  const tick = () => { for (const t of timers) if (t.ms === 60000) t.fn(); };
  const flush = () => { for (let i = 0; i < later.length; i++) { const fn = later[i]; later[i] = null; if (fn) fn(); } };
  return { w, d: w.document, posted, send, at, tick, flush, delays, saved: () => saved };
}
const T = (day, h = 0, m = 0, month = 11) => new Date(2026, month, day, h, m).getTime();
const meeting = (o) => Object.assign({ id: 'm', title: 'Meeting', start: T(15, 9), end: T(15, 9, 30), allDay: false, day: null, place: '', online: false, joinable: false, organizer: 'Ann Sample', response: 'accepted' }, o);
const meetings = (list, o) => Object.assign({ type: 'meetings', view: 'week', start: '2026-12-13', meetings: list, now: T(17, 10, 15), error: null, signedIn: true }, o);
const click = (p, target) => target.dispatchEvent(new p.w.MouseEvent('click', { bubbles: true }));
const q = (p, sel) => p.d.querySelector(sel);
const all = (p, sel) => [...p.d.querySelectorAll(sel)];
const shows = (p) => p.posted.filter((m) => m.type === 'show');
const HOUR = 48;   // the week view's pixels an hour (calendar.js)

test('the bar: ‹ Today › the range, and Week | Month; the toggle posts show', () => {
  const p = page();
  assert.deepStrictEqual(p.posted.slice(0, 2), [{ type: 'ready' }, { type: 'show', view: 'week', start: '2026-12-13' }]);
  assert.deepStrictEqual(all(p, '.bar > button, .toggle button').map((b) => b.textContent), ['‹', 'Today', '›', 'New meeting', '↻', 'Week', 'Month']);
  assert.strictEqual(q(p, '.bar .range').textContent, 'Dec 13 – 19, 2026');
  assert.deepStrictEqual([q(p, 'button.week').getAttribute('aria-pressed'), q(p, 'button.month').getAttribute('aria-pressed')], ['true', 'false']);
  click(p, q(p, 'button.month'));
  assert.deepStrictEqual(shows(p).at(-1), { type: 'show', view: 'month', start: '2026-12-01' });
  assert.strictEqual(q(p, '.bar .range').textContent, 'December 2026');
  assert.deepStrictEqual([q(p, '.week-view').hidden, q(p, '.month-view').hidden], [true, false]);
  click(p, q(p, 'button.next'));
  assert.deepStrictEqual([shows(p).at(-1).start, q(p, '.bar .range').textContent], ['2027-01-01', 'January 2027']);
  click(p, q(p, 'button.today'));
  assert.strictEqual(shows(p).at(-1).start, '2026-12-01');
  click(p, q(p, 'button.week'));
  assert.deepStrictEqual(shows(p).at(-1), { type: 'show', view: 'week', start: '2026-12-13' }, "the week holding today, when the month does");
  click(p, q(p, 'button.prev'));
  assert.deepStrictEqual([shows(p).at(-1).start, q(p, '.bar .range').textContent], ['2026-12-06', 'Dec 6 – 12, 2026']);
  click(p, q(p, 'button.prev'));
  assert.strictEqual(q(p, '.bar .range').textContent, 'Nov 29 – Dec 5, 2026', 'across two months');
  click(p, q(p, 'button.today')); click(p, q(p, 'button.next')); click(p, q(p, 'button.next'));
  assert.strictEqual(q(p, '.bar .range').textContent, 'Dec 27, 2026 – Jan 2, 2027', 'across two years');
  click(p, q(p, 'button.refresh'));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'refresh' });
  p.send(meetings([], { start: '2026-12-27', error: "Couldn't refresh the calendar" }));
  assert.strictEqual(q(p, '.bar .error').textContent, "Couldn't refresh the calendar", "a failed read says so in the bar");
  p.send(meetings([], { start: '2026-12-27' }));
  assert.strictEqual(q(p, '.bar .error').textContent, '', 'the next good read clears it');
  assert.ok(/\.bar\b[^{]*\{[^}]*var\(--vscode-/.test(CSS), "the theme's colours");
});

const WEEK = [
  meeting({ id: 'okr', title: 'OKR weekly review', start: T(17, 10), end: T(17, 11), online: true, joinable: true, organizer: 'Bo Example' }),
  meeting({ id: 'sat', title: 'Acme offsite planning', start: T(19, 11), end: T(19, 12) }),
  meeting({ id: 'off', title: 'Acme offsite', start: T(17), end: T(18), allDay: true, day: '2026-12-17' }),
];
const heads = (p) => all(p, '.week-view div.day-head').map((h) => h.querySelector('span.name').textContent);
const col = (p, day) => q(p, `.week-view .col[data-day="${day}"]`);

test('week: Sunday to Saturday, with nothing on the weekend too; today marked with the now line; all-day in a strip', () => {
  const p = page(), SEVEN = ['Sun 13', 'Mon 14', 'Tue 15', 'Wed 16', 'Thu 17', 'Fri 18', 'Sat 19'];
  p.send(meetings([]));
  assert.deepStrictEqual(heads(p), SEVEN, 'nothing on any day');
  p.send(meetings(WEEK));
  assert.deepStrictEqual(heads(p), SEVEN);
  assert.strictEqual(q(p, '.bar .range').textContent, 'Dec 13 – 19, 2026');
  assert.strictEqual(col(p, '2026-12-19').textContent, 'Acme offsite planning');
  assert.deepStrictEqual(all(p, '.week-view .col').map((c) => c.classList.contains('today')), [false, false, false, false, true, false, false]);
  assert.deepStrictEqual(all(p, '.week-view .day-head').map((c) => c.classList.contains('today')), [false, false, false, false, true, false, false]);
  const lines = all(p, '.week-view .now-line');
  assert.strictEqual(lines.length, 1);
  assert.strictEqual(lines[0].parentElement, col(p, '2026-12-17'), "in today's column");
  assert.strictEqual(lines[0].style.top, `${10.25 * HOUR}px`, 'at 10:15');
  const strip = all(p, '.week-view .allday-row .allday-cell');
  assert.deepStrictEqual(strip.map((c) => c.textContent), ['', '', '', '', 'Acme offsite', '', ''], 'above the hours, on its day');
  assert.strictEqual(col(p, '2026-12-17').querySelectorAll('.block').length, 1, 'only the timed one in the column');
  assert.strictEqual(all(p, '.week-view .hour-label')[8].textContent, '8 AM');
  p.send(meetings(WEEK.filter((m) => !m.allDay)));
  assert.strictEqual(q(p, '.week-view .allday-row').hidden, true, 'no all-day event: no strip');
  p.send(meetings([meeting({ id: 'next', start: T(22, 9), end: T(22, 10) })], { start: '2026-12-20' }));
  click(p, q(p, 'button.next'));
  assert.strictEqual(all(p, '.week-view .now-line').length, 0, 'another week: no now line, no today');
  assert.strictEqual(q(p, '.week-view .col.today'), null);
});

test('this week is the one a Sunday begins and a Saturday ends', () => {
  const week = (day) => { const p = page({ now: T(day, 9) }); return [shows(p)[0].start, q(p, '.week-view .day-head.today .name').textContent]; };
  assert.deepStrictEqual([week(20), week(26), week(27)], [['2026-12-20', 'Sun 20'], ['2026-12-20', 'Sat 26'], ['2026-12-27', 'Sun 27']]);
});

/** The colours of a page's elements, by its style sheet: 'red' for the red of the now line, else the theme's name. */
const RED = /^var\(--vscode-editorError-foreground, ?var\(--vscode-errorForeground\)\)$/i;
const inks = (p, sel) => all(p, sel).map((e) => { const c = p.w.getComputedStyle(e).color; return RED.test(c) ? 'red' : c.replace(/^var\(--vscode-([a-z-]+).*$/i, '$1').toLowerCase(); });

test('Saturdays and Sundays are red: their heads in the week, their names and dates in the month', () => {
  const p = page({ styled: true, now: T(20, 9) }), quiet = 'descriptionforeground';
  assert.match(CSS, /\.now-line \{[^}]*var\(--vscode-editorError-foreground, var\(--vscode-errorForeground\)\)/, 'the red the now line has');
  p.send(meetings(WEEK));
  assert.deepStrictEqual(inks(p, '.week-view .day-head'), ['red', quiet, quiet, quiet, quiet, quiet, 'red'], 'today, a Sunday, too');
  click(p, q(p, 'button.next'));
  assert.deepStrictEqual(inks(p, '.week-view .day-head'), ['red', quiet, quiet, quiet, quiet, quiet, 'red']);
  click(p, q(p, 'button.today')); click(p, q(p, 'button.month'));
  assert.deepStrictEqual(inks(p, '.month-view .month-head span'), ['red', quiet, quiet, quiet, quiet, quiet, 'red']);
  assert.deepStrictEqual(all(p, '.month-view .month-head span').map((x) => x.className), ['red', '', '', '', '', '', 'red']);
  const dates = inks(p, '.month-view .mday .date'), red = all(p, '.month-view .mday').filter((_, i) => dates[i] === 'red').map((x) => x.dataset.day.slice(5));
  assert.deepStrictEqual(red, ['11-29', '12-05', '12-06', '12-12', '12-13', '12-19', '12-26', '12-27', '01-02'], 'but today, whose date has a colour behind it');
  assert.deepStrictEqual(inks(p, '.month-view .mday.today .date'), ['button-foreground']);
  const faint = (day) => p.w.getComputedStyle(q(p, `.month-view .mday[data-day="${day}"] .date`)).opacity;
  assert.deepStrictEqual([faint('2026-11-29'), faint('2027-01-02'), faint('2026-12-19')].map(Number), [0.6, 0.6, 1], "another month's are fainter, as its other days are");
});

test('week: two meetings at once share the column side by side', () => {
  const p = page();
  p.send(meetings([
    meeting({ id: 'a', title: 'Acme sync', start: T(15, 10), end: T(15, 11) }),
    meeting({ id: 'b', title: 'Design review', start: T(15, 10, 30), end: T(15, 11, 30) }),
    meeting({ id: 'c', title: 'Follow-up', start: T(15, 11), end: T(15, 12) }),
    meeting({ id: 'd', title: 'Lunch', start: T(15, 13), end: T(15, 14) }),
  ]));
  const blocks = [...col(p, '2026-12-15').querySelectorAll('.block')];
  const box = (b) => [b.dataset.meeting, b.style.left, b.style.width, b.style.top, b.style.height];
  assert.deepStrictEqual(blocks.map(box), [
    ['a', '0%', '50%', `${10 * HOUR}px`, `${HOUR}px`],
    ['b', '50%', '50%', `${10.5 * HOUR}px`, `${HOUR}px`],
    ['c', '0%', '50%', `${11 * HOUR}px`, `${HOUR}px`],
    ['d', '0%', '100%', `${13 * HOUR}px`, `${HOUR}px`],
  ], 'a and b side by side, c where a ended, d alone');
});

test('week: the hours read 12 AM at midnight, 12 PM at noon, then 1 PM', () => {
  const p = page();
  p.send(meetings(WEEK));
  const labels = all(p, '.week-view .hour-label').map((l) => l.textContent);
  assert.deepStrictEqual([labels.length, labels[0], labels[8], labels[11], labels[12], labels[13], labels[23]],
    [24, '12 AM', '8 AM', '11 AM', '12 PM', '1 PM', '11 PM']);
});

// the hover card: a meeting's details, Join while it hasn't ended, and Open chat (Open in Outlook when not online)
const hover = (p, target) => target.dispatchEvent(new p.w.MouseEvent('mouseover', { bubbles: true }));
const card = (p) => q(p, '.card');
const cardButtons = (p) => [...card(p).querySelectorAll('button')].map((b) => b.textContent);

test('week: a block shows its title only, no time, no Join, no native tooltip; a click posts openMeeting', () => {
  const p = page({ now: T(16, 8) });
  p.send(meetings([
    meeting({ id: 'okr', title: 'OKR weekly review', start: T(16, 10), end: T(16, 10, 30), online: true, joinable: true, organizer: 'Bo Example' }),
    meeting({ id: 'room', title: 'Acme visit', start: T(16, 13), end: T(16, 14), place: 'Room 4B', response: 'tentative' }),
  ]));
  const block = (id) => q(p, `.week-view .block[data-meeting="${id}"]`);
  // the hours down the left say when (Sean: "can we not show the time inside the cells?"); the card still says it
  assert.deepStrictEqual([...block('okr').children].map((c) => c.className), ['title']);
  assert.strictEqual(block('okr').textContent, 'OKR weekly review');
  assert.strictEqual(block('okr').title, '', "the card, not VS Code's tooltip");
  assert.strictEqual(block('okr').getAttribute('aria-label'), 'OKR weekly review\n10:00–10:30\nOrganizer: Bo Example\nOnline meeting\nAccepted');
  assert.ok(block('room').classList.contains('tentative'));
  assert.ok(/\.block\.tentative[^{]*\{[^}]*font-style:\s*italic/.test(CSS));
  assert.strictEqual(card(p).hidden, true, 'no card until a hover');
  p.posted.length = 0;
  click(p, block('room').querySelector('.title'));
  assert.deepStrictEqual(p.posted, [{ type: 'openMeeting', id: 'room' }]);
});

test("week: hovering a block shows its card, the sidebar's details with Join and Open chat; its buttons post", () => {
  const p = page({ now: T(16, 8) });
  p.send(meetings([
    meeting({ id: 'okr', title: 'OKR weekly review', start: T(16, 10), end: T(16, 10, 30), online: true, joinable: true, organizer: 'Bo Example' }),
    meeting({ id: 'room', title: 'Acme visit', start: T(16, 13), end: T(16, 14), place: 'Room 4B', response: 'tentative' }),
  ]));
  const block = (id) => q(p, `.week-view .block[data-meeting="${id}"]`);
  hover(p, block('okr').querySelector('.title'));
  assert.strictEqual(card(p).hidden, false);
  assert.deepStrictEqual([...card(p).querySelectorAll('.card-line')].map((l) => l.textContent),
    ['OKR weekly review', '10:00–10:30', 'Organizer: Bo Example', 'Online meeting', 'Accepted']);
  assert.deepStrictEqual(cardButtons(p), ['Join', 'Open chat']);
  p.posted.length = 0;
  click(p, [...card(p).querySelectorAll('button')][0]);
  assert.deepStrictEqual(p.posted, [{ type: 'joinMeeting', id: 'okr' }]);
  assert.strictEqual(card(p).hidden, true, 'a button closes the card');
  hover(p, block('okr'));
  p.posted.length = 0;
  click(p, [...card(p).querySelectorAll('button')][1]);
  assert.deepStrictEqual(p.posted, [{ type: 'openMeeting', id: 'okr' }]);
  hover(p, block('okr'));
  p.posted.length = 0;
  click(p, card(p).querySelector('.card-line'));
  assert.deepStrictEqual(p.posted, [], 'the card itself opens nothing');
  hover(p, block('room'));
  assert.deepStrictEqual([...card(p).querySelectorAll('.card-line')].map((l) => l.textContent)[2], 'Room 4B');
  assert.deepStrictEqual(cardButtons(p), ['Open in Outlook'], 'not online: no Join, and it opens in Outlook');
  assert.ok(/\.card\b[^{]*\{[^}]*position:\s*fixed/.test(CSS), 'over the grid, not clipped by the block');
  assert.ok(/\.card\b[^{]*\{[^}]*font-style:\s*normal/.test(CSS), "not a tentative block's italics");
});

test('the card goes when the mouse leaves, at Escape, and has no Join once the meeting has ended', () => {
  const p = page({ now: T(17, 10, 15) });
  p.send(meetings([
    meeting({ id: 'past', title: 'Standup', start: T(16, 9), end: T(16, 10), online: true, joinable: true }),
    meeting({ id: 'okr', title: 'OKR weekly review', start: T(17, 10), end: T(17, 11), online: true, joinable: true }),
  ]));
  const block = (id) => q(p, `.week-view .block[data-meeting="${id}"]`);
  hover(p, block('past'));
  assert.deepStrictEqual(cardButtons(p), ['Open chat'], 'ended: no Join');
  hover(p, block('okr'));
  assert.deepStrictEqual(cardButtons(p), ['Join', 'Open chat']);
  p.at(T(17, 11)); p.tick();
  assert.deepStrictEqual([card(p).hidden, cardButtons(p)], [false, ['Open chat']], 'the minute redraw keeps it open, and takes Join off at the end');
  hover(p, q(p, '.week-view .hour-label'));
  p.flush();
  assert.strictEqual(card(p).hidden, true, 'left: gone');
  hover(p, block('okr'));
  p.d.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.strictEqual(card(p).hidden, true, 'Escape: gone');
});

test('the card opens on keyboard focus too; Enter on a block opens it', () => {
  const p = page({ now: T(16, 8) });
  p.send(meetings([meeting({ id: 'okr', title: 'OKR weekly review', start: T(16, 10), end: T(16, 10, 30), online: true, joinable: true })]));
  const b = q(p, '.week-view .block');
  assert.strictEqual(b.tabIndex, 0);
  b.dispatchEvent(new p.w.FocusEvent('focusin', { bubbles: true }));
  assert.strictEqual(card(p).hidden, false);
  assert.strictEqual(b.nextElementSibling, card(p), 'right after it, so Tab reaches its buttons next');
  assert.deepStrictEqual([card(p).getAttribute('role'), card(p).getAttribute('aria-label')], ['dialog', 'OKR weekly review'],
    'a screen reader hears a dialog named for its meeting');
  p.posted.length = 0;
  b.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  assert.deepStrictEqual(p.posted, [{ type: 'openMeeting', id: 'okr' }]);
});

const OKR = meeting({ id: 'okr', title: 'OKR weekly review', start: T(16, 10), end: T(16, 10, 30), online: true, joinable: true });
const shown = (p) => !!card(p) && !card(p).hidden;   // in the page and not hidden

test('the card waits 200 ms after the mouse leaves, so the mouse can reach it; on it, the card stays', () => {
  const p = page({ now: T(16, 8) });
  p.send(meetings([OKR]));
  hover(p, q(p, '.week-view .block'));
  hover(p, q(p, '.week-view .hour-label'));
  assert.deepStrictEqual([shown(p), p.delays.at(-1)], [true, 200], 'not at once: 200 ms later');
  hover(p, card(p).querySelector('button.join'));
  p.flush();
  assert.strictEqual(shown(p), true, 'the mouse on the card: it stays');
  hover(p, q(p, '.week-view .hour-label'));
  p.flush();
  assert.strictEqual(shown(p), false, 'off the card: gone');
});

test('keyboard: Tab from a meeting onto its card keeps it, and so does the mouse leaving; Tab elsewhere closes it', () => {
  const p = page({ now: T(16, 8) });
  p.send(meetings([OKR]));
  q(p, '.week-view .block').focus();
  assert.strictEqual(shown(p), true, 'focus on the meeting: its card');
  card(p).querySelector('button.join').focus();
  p.flush();
  assert.strictEqual(shown(p), true, 'Tab onto the card: it stays');
  hover(p, q(p, '.week-view .hour-label'));
  p.flush();
  assert.strictEqual(shown(p), true, 'focus in the card: the mouse leaving keeps it');
  q(p, '.week-view .block').focus();
  p.flush();
  assert.strictEqual(shown(p), true, 'and back to the meeting: it stays');
  q(p, 'button.today').focus();
  p.flush();
  assert.strictEqual(shown(p), false, 'Tab past the card: gone');
});

test('Escape in the card closes it and puts focus back on its meeting', () => {
  const p = page({ now: T(16, 8) });
  p.send(meetings([OKR]));
  const b = q(p, '.week-view .block');
  b.focus();
  card(p).querySelector('button.join').focus();
  p.d.activeElement.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  p.flush();
  assert.strictEqual(shown(p), false, 'Escape: the card closes');
  assert.strictEqual(p.d.activeElement, b, 'focus back on its meeting, so Tab goes on from there');
});

test('the card sits below its meeting, above it when there is no room below, and inside the window', () => {
  const p = page({ now: T(16, 8) });
  p.send(meetings(['a', 'b', 'c', 'd'].map((id, i) => meeting({ id, title: `Acme ${id}`, start: T(16, 9 + i), end: T(16, 9 + i, 30) }))));
  Object.defineProperties(p.w, { innerWidth: { value: 1024 }, innerHeight: { value: 768 } });
  Object.defineProperties(card(p), { offsetWidth: { value: 250 }, offsetHeight: { value: 120 } });
  // a block put at a place in the window, then hovered: the card's left and top
  const cardFor = (id, left, top, bottom) => {
    const b = q(p, `.week-view .block[data-meeting="${id}"]`);
    b.getBoundingClientRect = () => ({ left, top, bottom, right: left + 40, width: 40, height: bottom - top });
    hover(p, b);
    return [card(p).style.left, card(p).style.top];
  };
  assert.deepStrictEqual(cardFor('a', 100, 200, 224), ['100px', '226px'], 'below it');
  assert.deepStrictEqual(cardFor('b', 100, 700, 724), ['100px', '578px'], 'no room below: above it');
  assert.deepStrictEqual(cardFor('c', 950, 200, 224), ['770px', '226px'], 'no room at the right: moved left, inside the window');
  assert.deepStrictEqual(cardFor('d', -20, 200, 224), ['4px', '226px'], 'a block off the left edge: inside the window');
});

test("the card goes with its meeting, and the meeting back in a later read doesn't bring it back", () => {
  const p = page({ now: T(16, 8) });
  p.send(meetings([OKR]));
  hover(p, q(p, '.week-view .block'));
  p.send(meetings([]));
  assert.strictEqual(shown(p), false, 'its meeting gone: no card');
  p.send(meetings([OKR]));
  assert.strictEqual(shown(p), false, 'back in a later read: no card by itself');
});

test('a meeting over two days: hovering its second block moves the card there', () => {
  const p = page({ now: T(14, 8) });
  p.send(meetings([meeting({ id: 'late', title: 'Acme release night', start: T(15, 22), end: T(16, 2) })]));
  const [tue, wed] = all(p, '.week-view .block[data-meeting="late"]');
  assert.deepStrictEqual([tue.parentElement.dataset.day, wed.parentElement.dataset.day], ['2026-12-15', '2026-12-16']);
  hover(p, tue);
  assert.strictEqual(tue.nextElementSibling, card(p));
  hover(p, wed);
  assert.strictEqual(wed.nextElementSibling, card(p), 'by the block under the mouse');
});

test('week: a block under 20 minutes gets a single short line that fits it', () => {
  const p = page({ now: T(16, 8) });
  p.send(meetings([
    meeting({ id: 'quick', title: 'Acme standup', start: T(16, 11), end: T(16, 11, 15) }),
    meeting({ id: 'twenty', title: 'Acme check-in', start: T(16, 12), end: T(16, 12, 20) }),
    meeting({ id: 'half', title: 'Acme sync', start: T(16, 13), end: T(16, 13, 30) }),
  ]));
  const block = (id) => q(p, `.week-view .block[data-meeting="${id}"]`);
  assert.deepStrictEqual(['quick', 'twenty', 'half'].map((id) => block(id).classList.contains('short')), [true, false, false],
    'under 20 minutes; 20 is not');
  assert.strictEqual(block('quick').style.height, `${HOUR / 4}px`);
  // its title only, as every week block's: the hours down the left say when
  assert.deepStrictEqual([[...block('quick').children].map((c) => c.className), block('quick').textContent],
    [['title'], 'Acme standup'], 'a short block shows its title only');
  const rule = /\.block\.short\s*\{([^}]*)\}/.exec(CSS);
  assert.ok(rule, 'a rule for short blocks');
  assert.ok(/line-height:\s*\d+px/.test(rule[1]) && /font-size:\s*\d+px/.test(rule[1]), 'a smaller font on a line its height');
  const lh = Number(/line-height:\s*(\d+)px/.exec(rule[1])[1]);
  assert.ok(lh <= HOUR / 4, 'the line fits a quarter hour');
  assert.ok(/padding:\s*0 /.test(rule[1]) && /border-top-width:\s*0;/.test(rule[1]) && /border-bottom-width:\s*0;/.test(rule[1]),
    "no padding or border above and below: a block's 1 px borders would leave its 12 px line 10 px");
});

const MONTH = [
  ...[9, 10, 11, 13, 14].map((h, i) => meeting({ id: 'busy' + i, title: ['OKR review', 'Acme sync', 'Lunch', 'Design review', 'Planning'][i], start: T(17, h), end: T(17, h, 30) })),
  meeting({ id: 'off', title: 'Acme offsite', start: T(16), end: T(17), allDay: true, day: '2026-12-16' }),
  meeting({ id: 'w1', title: 'Wed one', start: T(16, 9), end: T(16, 10) }),
  meeting({ id: 'w2', title: 'Wed two', start: T(16, 15, 30), end: T(16, 16) }),
];

test('month: Sunday first; a day lists as many as fit then +N more; a day click shows its week', () => {
  const p = page({ saved: { view: 'month', start: '2026-12-01' } });
  assert.deepStrictEqual(shows(p)[0], { type: 'show', view: 'month', start: '2026-12-01' });
  p.send(meetings(MONTH, { view: 'month', start: '2026-12-01' }));
  assert.deepStrictEqual(all(p, '.month-view .month-head span').map((s) => s.textContent), ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']);
  const days = all(p, '.month-view div.mday');
  assert.strictEqual(days.length, 35, 'five weeks: Sun Nov 29 to Sat Jan 2');
  assert.deepStrictEqual([days[0].dataset.day, days.at(-1).dataset.day], ['2026-11-29', '2027-01-02']);
  assert.deepStrictEqual([days[0].classList.contains('other'), days[2].classList.contains('other'), days.at(-1).classList.contains('other')], [true, false, true]);
  assert.deepStrictEqual(days.filter((x) => x.classList.contains('today')).map((x) => x.dataset.day), ['2026-12-17']);
  const day = (iso) => q(p, `.month-view .mday[data-day="${iso}"]`);
  const lines = (iso) => [...day(iso).querySelectorAll('.mline, .more')].map((l) => l.textContent);
  assert.deepStrictEqual(lines('2026-12-17'), ['9:00 OKR review', '10:00 Acme sync', '+3 more']);
  assert.deepStrictEqual(lines('2026-12-16'), ['Acme offsite', '9:00 Wed one', '3:30 Wed two'], 'three fit: no more');
  assert.strictEqual(day('2026-12-16').querySelector('.mline').title, '', 'the card, not a tooltip');
  hover(p, day('2026-12-16').querySelector('.mline'));
  assert.strictEqual(card(p).querySelectorAll('.card-line')[1].textContent, 'All day');
  p.posted.length = 0;
  click(p, day('2026-12-17').querySelector('.mline'));
  assert.deepStrictEqual(p.posted, [{ type: 'openMeeting', id: 'busy0' }], 'a meeting opens, its day does not');
  click(p, day('2026-12-20').querySelector('.date'));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'show', view: 'week', start: '2026-12-20' }, 'Sunday the 20th: the week it begins');
  assert.deepStrictEqual([q(p, '.week-view').hidden, q(p, '.month-view').hidden, p.saved().view], [false, true, 'week']);
  click(p, q(p, 'button.month'));
  click(p, day('2026-12-17').querySelector('.more'));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'show', view: 'week', start: '2026-12-13' }, '+3 more shows its week too');
});

test('month: one that ends on a Sunday has the week that Sunday begins', () => {
  const days = all(page({ saved: { view: 'month', start: '2027-01-01' } }), '.month-view .mday').map((x) => x.dataset.day);
  assert.deepStrictEqual([days.length, days[0], days[35], days.at(-1)], [42, '2026-12-27', '2027-01-31', '2027-02-06']);
});

test('from another month, Week shows the week of its 1st, or the next from a Saturday; from another week, Month shows the month its Monday is in', () => {
  const from = (view, start, to) => { const p = page({ saved: { view, start } }); click(p, q(p, `button.${to}`)); return shows(p).at(-1).start; };
  assert.deepStrictEqual(['2026-11-01', '2027-01-01', '2026-08-01'].map((start) => from('month', start, 'week')), ['2026-11-01', '2026-12-27', '2026-08-02'], 'the 1st a Sunday, a Friday, a Saturday, alone in its week');
  assert.deepStrictEqual([from('week', '2027-01-31', 'month'), from('week', '2026-11-29', 'month')], ['2027-02-01', '2026-11-01'], 'only its Sunday in January; its Monday in November too');
  assert.strictEqual(from('week', '2027-01-31', 'week'), '2027-01-31', 'Week again: the same one');
  const p = page({ now: T(1, 9, 0, 10), saved: { view: 'week', start: '2026-10-25' } }); click(p, q(p, 'button.month'));
  assert.strictEqual(shows(p).at(-1).start, '2026-10-01', "on Sunday, November 1, the week that ended yesterday doesn't hold today");
});

test('the view and start are kept across reloads; first time Week', () => {
  const p = page();
  assert.deepStrictEqual(p.saved(), { view: 'week', start: '2026-12-13' });
  click(p, q(p, 'button.month')); click(p, q(p, 'button.prev'));
  assert.deepStrictEqual(p.saved(), { view: 'month', start: '2026-11-01' });
  const r = page({ saved: p.saved() });
  assert.deepStrictEqual(shows(r), [{ type: 'show', view: 'month', start: '2026-11-01' }]);
  assert.deepStrictEqual([r.d.querySelector('.month-view').hidden, r.d.querySelector('.bar .range').textContent], [false, 'November 2026']);
  const bad = page({ saved: { view: 'day', start: 'soon' } });
  assert.deepStrictEqual(shows(bad), [{ type: 'show', view: 'week', start: '2026-12-13' }], 'a state it does not know: Week, this week');
});

test('a week kept from its Monday, as before 2026-12-27, is shown and kept from its Sunday', () => {
  const p = page({ saved: { view: 'week', start: '2026-12-07' } });
  assert.deepStrictEqual([shows(p), p.saved()], [[{ type: 'show', view: 'week', start: '2026-12-06' }], { view: 'week', start: '2026-12-06' }]);
  assert.deepStrictEqual([heads(p)[0], heads(p)[6], q(p, '.bar .range').textContent], ['Sun 6', 'Sat 12', 'Dec 6 – 12, 2026']);
});

test('the view and start are written down in the window too, for the tab that takes its place after the extensions restart (note 320)', () => {
  const { sessionStorage, localStorage } = new JSDOM('', { url: 'https://example.com/' }).window, p = page({ storages: { sessionStorage, localStorage } });
  const written = () => [sessionStorage, localStorage].map((s) => Object.fromEntries(Object.entries(s)));
  assert.deepStrictEqual(written(), [{ 'chirp.calendar:Calendar': '{"view":"week","start":"2026-12-13"}' }, {}], 'and no mark of anything typed');
  click(p, q(p, 'button.month')); click(p, q(p, 'button.prev'));
  assert.deepStrictEqual(written(), [{ 'chirp.calendar:Calendar': '{"view":"month","start":"2026-11-01"}' }, {}]);
});

test("at midnight today's mark moves", () => {
  const p = page({ now: T(17, 23, 59) });
  p.send(meetings(WEEK));
  assert.strictEqual(q(p, '.week-view .col.today').dataset.day, '2026-12-17');
  const n = p.posted.length;
  p.at(T(18, 0, 0) + 30000); p.tick();
  assert.strictEqual(q(p, '.week-view .col.today').dataset.day, '2026-12-18', 'Friday is today');
  assert.strictEqual(q(p, '.week-view .now-line').parentElement.dataset.day, '2026-12-18');
  assert.strictEqual(q(p, '.week-view .now-line').style.top, `${(30 / 3600) * HOUR}px`);
  click(p, q(p, 'button.month'));
  assert.strictEqual(q(p, '.month-view .mday.today').dataset.day, '2026-12-18');
  p.at(T(19, 0, 1)); p.tick();
  assert.strictEqual(q(p, '.month-view .mday.today').dataset.day, '2026-12-19', 'the month too');
  assert.strictEqual(p.posted.filter((m) => m.type !== 'show').length, n - 1, 'nothing asked of the host');
});

test('signed out: Sign in to Teams to see the calendar.', () => {
  const p = page();
  p.send(meetings([], { signedIn: false }));
  assert.strictEqual(q(p, '.signed-out').textContent, 'Sign in to Teams to see the calendar.');
  assert.deepStrictEqual([q(p, '.signed-out').hidden, q(p, '.bar').hidden, q(p, '.week-view').hidden, q(p, '.month-view').hidden], [false, true, true, true]);
  p.send(meetings(WEEK));
  assert.deepStrictEqual([q(p, '.signed-out').hidden, q(p, '.bar').hidden, q(p, '.week-view').hidden], [true, false, false], 'signed in again');
});

test('the card has the bell before Join and posts bell', () => {
  const p = page({ now: T(16, 8) });
  p.send(meetings([
    meeting({ id: 'okr', title: 'OKR weekly review', start: T(16, 10), end: T(16, 10, 30), online: true, joinable: true, bell: 'on' }),
    meeting({ id: 'off', title: 'Acme visit', start: T(16, 13), end: T(16, 14), joinable: true, bell: 'off' }),
    meeting({ id: 'past', title: 'Early', start: T(16, 6), end: T(16, 7), joinable: true, bell: null }),
  ]));
  const block = (id) => q(p, `.week-view .block[data-meeting="${id}"]`);
  hover(p, block('okr').querySelector('.title'));
  const kinds = [...card(p).querySelectorAll('button')].map((b) => b.className.split(' ')[0]);
  assert.deepStrictEqual(kinds, ['bell', 'join', 'open']);
  const bell = card(p).querySelector('button.bell');
  assert.deepStrictEqual([bell.classList.contains('codicon-bell'), bell.getAttribute('aria-label')], [true, 'Remind me']);
  p.posted.length = 0;
  click(p, bell);
  assert.deepStrictEqual(p.posted, [{ type: 'bell', id: 'okr' }]);
  hover(p, block('off').querySelector('.title'));
  assert.deepStrictEqual([card(p).querySelector('button.bell').classList.contains('codicon-bell-slash'), card(p).querySelector('button.bell').getAttribute('aria-label')], [true, 'No reminders']);
  hover(p, block('past').querySelector('.title'));
  assert.deepStrictEqual([card(p).querySelector('button.bell'), card(p).querySelector('.actions').textContent], [null, 'Open in Outlook'], 'nor any word in its place');
});

test('the card of an ended meeting has no bell even when told on', () => {
  const p = page({ now: T(16, 12) });
  p.send(meetings([meeting({ id: 'past', title: 'Early', start: T(16, 6), end: T(16, 7), joinable: true, bell: 'on' })]));
  hover(p, q(p, '.week-view .block[data-meeting="past"] .title'));
  assert.strictEqual(card(p).hidden, false);
  assert.strictEqual(card(p).querySelector('button.bell'), null);
});
