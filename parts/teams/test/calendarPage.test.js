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
const LINKS = fs.readFileSync(path.join(__dirname, '..', 'src', 'jiraLinks.js'), 'utf8');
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
  const scrolled = []; w.Element.prototype.scrollIntoView = function (o) { scrolled.push([this.dataset.meeting, o.block]); };   // jsdom has no layout, nor this
  // setTimeout is recorded too, with its delay (the card's hide delay): p.flush() runs what's pending, p.delays holds
  // the delays asked for
  const later = [], delays = [];
  w.setTimeout = (fn, ms) => { later.push(fn); delays.push(ms); return later.length; };
  w.clearTimeout = (id) => { if (id) later[id - 1] = null; };
  w.eval(LINKS); w.eval(BELL); w.eval(KEPT); w.eval(FORM); w.eval(SCRIPT);
  const send = (data) => w.dispatchEvent(new w.MessageEvent('message', { data }));
  const at = (ms) => { clock.now = ms; };
  const tick = () => { for (const t of timers) if (t.ms === 60000) t.fn(); };
  const flush = () => { for (let i = 0; i < later.length; i++) { const fn = later[i]; later[i] = null; if (fn) fn(); } };
  return { w, d: w.document, posted, send, at, tick, flush, delays, scrolled, saved: () => saved };
}
const T = (day, h = 0, m = 0, month = 11) => new Date(2026, month, day, h, m).getTime();
const meeting = (o) => Object.assign({ id: 'm', title: 'Meeting', start: T(15, 9), end: T(15, 9, 30), allDay: false, day: null, place: '', online: false, joinable: false, chat: !!(o.online && o.joinable), organizer: 'Ann Sample', response: 'accepted' }, o);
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

/** The colours of a page's elements, by its style sheet: 'red' for the days off's, which is the now line's with the grey of
    the other days in it, else the theme's name. */
const RED = /^color-mix\(in srgb, ?var\(--vscode-editorError-foreground, ?var\(--vscode-errorForeground\)\) 60%, ?var\(--vscode-descriptionForeground\)\)$/i;
const inks = (p, sel) => all(p, sel).map((e) => { const c = p.w.getComputedStyle(e).color; return RED.test(c) ? 'red' : c.replace(/^var\(--vscode-([a-z-]+).*$/i, '$1').toLowerCase(); });

test('Saturdays and Sundays are red: their heads in the week, their names and dates in the month', () => {
  const p = page({ styled: true, now: T(20, 9) }), quiet = 'descriptionforeground';
  assert.match(CSS, /\.now-line \{[^}]*border-top: 2px solid var\(--vscode-editorError-foreground, var\(--vscode-errorForeground\)\);/, 'the now line alone is as bright as an error');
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

// the hover card: a meeting's details, Join while it hasn't ended, Open chat when it may have one, and Open in Outlook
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
  assert.deepStrictEqual(cardButtons(p), ['Join', 'Open chat', 'Open in Outlook']);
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
  click(p, [...card(p).querySelectorAll('button')][2]);
  assert.deepStrictEqual([p.posted, card(p).hidden], [[{ type: 'openOutlook', id: 'okr' }], true]);
  hover(p, block('okr'));
  p.posted.length = 0;
  click(p, card(p).querySelector('.card-line'));
  assert.deepStrictEqual(p.posted, [], 'the card itself opens nothing');
  hover(p, block('room'));
  assert.deepStrictEqual([...card(p).querySelectorAll('.card-line')].map((l) => l.textContent)[2], 'Room 4B');
  assert.deepStrictEqual(cardButtons(p), ['Open in Outlook'], 'not online: no Join and no chat');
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
  assert.deepStrictEqual(cardButtons(p), ['Open chat', 'Open in Outlook'], 'ended: no Join');
  hover(p, block('okr'));
  assert.deepStrictEqual(cardButtons(p), ['Join', 'Open chat', 'Open in Outlook']);
  p.at(T(17, 11)); p.tick();
  assert.deepStrictEqual([card(p).hidden, cardButtons(p)], [false, ['Open chat', 'Open in Outlook']], 'the minute redraw keeps it open, and takes Join off at the end');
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

// a card a click opened, as the host answers a click on a meeting without a chat: it stays, with the invitation (note
// 313, "A meeting without a chat")
const ROOM = meeting({ id: 'room', title: 'Acme visit', start: T(16, 13), end: T(16, 14), place: 'Room 4B', response: 'none' });
const blockOf = (p, id, day) => q(p, `${day ? `.col[data-day="${day}"]` : '.week-view'} .block[data-meeting="${id}"]`);
const hold = (p, id = 'room') => p.send({ type: 'hold', id });
const invitation = (p, o) => p.send(Object.assign({ type: 'invitation', id: 'room', invited: 'Ana Silva, Ben Doe (accepted)', words: ['Bring the plan'] }, o));
const said = (p) => [...card(p).querySelectorAll('.invitation > *')].map((x) => x.textContent);
const away = (p) => { hover(p, q(p, '.week-view .hour-label')); p.flush(); p.d.documentElement.dispatchEvent(new p.w.MouseEvent('mouseleave')); p.flush(); };
const escape = (p) => p.d.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
/** The page on December 16 at 8 with these meetings, and the card of one open and staying. */
const held = (list = [OKR, ROOM], o) => { const p = page({ now: T(16, 8) }); p.send(meetings(list, o)); hold(p); return p; };

test("a click's card stays when the mouse and the focus leave, with who is invited and the invitation's words", () => {
  const p = page({ now: T(16, 8) });
  p.send(meetings([OKR, ROOM])); blockOf(p, 'room').focus(); hover(p, blockOf(p, 'room')); p.posted.length = 0;
  assert.strictEqual(card(p).querySelector('.invitation'), null, 'not on a hover');
  hold(p);
  assert.deepStrictEqual([p.posted, said(p)], [[{ type: 'invitation', id: 'room' }], ['Reading the invitation…']]);
  invitation(p, { words: ['The plan (', { text: 'example.com', url: 'https://example.com/r?u=1', to: 'https://example.com/plan' }, ')\nBring <b>it</b>'] });
  assert.deepStrictEqual(said(p), ['Invited: Ana Silva, Ben Doe (accepted)', 'The plan (example.com)\nBring <b>it</b>']);
  const a = card(p).querySelector('.invitation a');
  assert.deepStrictEqual([a.href, a.title], ['https://example.com/r?u=1', 'https://example.com/plan'], 'and a hover says where it goes in the end');
  assert.deepStrictEqual([...card(p).querySelectorAll('.card-line')].slice(0, 6).map((x) => x.textContent), ['Acme visit', '1:00–2:00', 'Room 4B', 'Organizer: Ann Sample', 'Not an online meeting', 'Not answered']);
  assert.deepStrictEqual([card(p).lastElementChild.className, cardButtons(p)], ['actions', ['Open in Outlook']]);
  away(p); q(p, 'button.today').focus(); p.flush();
  assert.deepStrictEqual([shown(p), blockOf(p, 'room').nextElementSibling === card(p)], [true, true]);
  assert.match(CSS, /\.card\.held \{[^}]*display: flex; flex-direction: column/);
  assert.match(CSS, /\.card \.invitation \{[^}]*overflow-y: auto/, 'a long one scrolls, with the buttons in sight');
  assert.match(CSS, /\.card \.words \{[^}]*white-space: pre-wrap/, 'its lines as written');
});

test('nobody else invited, or no words: nothing is said of them; an invitation that could not be read says so, and is asked for again', () => {
  const p = held();
  invitation(p, { invited: '', words: ['Bring the plan'] }); assert.deepStrictEqual(said(p), ['Bring the plan']);
  invitation(p, { words: [] }); assert.deepStrictEqual(said(p), ['Invited: Ana Silva, Ben Doe (accepted)']);
  invitation(p, { invited: '', words: [] }); assert.deepStrictEqual([said(p), card(p).querySelector('.invitation')], [[], null]);
  p.send({ type: 'invitation', id: 'room', error: "Couldn't read the invitation" });
  assert.deepStrictEqual(said(p), ["Couldn't read the invitation"]);
  p.posted.length = 0; hold(p);
  assert.deepStrictEqual([p.posted, said(p)], [[{ type: 'invitation', id: 'room' }], ['Reading the invitation…']]);
});

test("a click's card closes at Escape and at a click beside it, which does nothing else; the bar's buttons still work", () => {
  const slot = (p) => click(p, q(p, '.week-view .col[data-day="2026-12-15"]')), forming = (p) => p.d.body.classList.contains('forming');
  const p = held(undefined, { create: 'here' });
  click(p, card(p).querySelector('.card-line')); assert.strictEqual(shown(p), true, 'a click on its words');
  escape(p); assert.strictEqual(shown(p), false);
  hold(p); slot(p); assert.deepStrictEqual([shown(p), forming(p)], [false, false], 'an empty slot: no new meeting');
  slot(p); assert.strictEqual(forming(p), true, 'the next click on it is one again');
  hold(p); click(p, q(p, 'button.next')); assert.deepStrictEqual([shown(p), shows(p).at(-1).start], [false, '2026-12-20']);
  click(p, q(p, 'button.month')); p.send(meetings([OKR, ROOM], { view: 'month', start: '2026-12-01' })); hold(p);
  assert.strictEqual(card(p).previousElementSibling.className, 'mline', 'in the month, at its line');
  const day = q(p, '.month-view .mday[data-day="2026-12-22"]');
  click(p, day); assert.deepStrictEqual([shown(p), q(p, '.month-view').hidden], [false, false], 'a day: not its week');
  click(p, day); assert.strictEqual(q(p, '.month-view').hidden, true);
});

test("a click on another meeting, or on the same one again, is that meeting's", () => {
  const p = held(); invitation(p); p.posted.length = 0;
  click(p, blockOf(p, 'room')); assert.deepStrictEqual([shown(p), said(p).length, p.posted], [true, 2, [{ type: 'openMeeting', id: 'room' }]]);
  click(p, blockOf(p, 'okr')); assert.deepStrictEqual([shown(p), p.posted.at(-1)], [false, { type: 'openMeeting', id: 'okr' }]);
  const errors = []; p.w.addEventListener('error', (e) => { errors.push(e.message); e.preventDefault(); });
  hold(p, 'gone'); assert.deepStrictEqual([shown(p), errors], [false, []], 'one that is gone by then: nothing');
});

test("words selected in a click's card, with the mouse let go beside it: it stays", () => {
  const p = held(undefined, { create: 'here' }), down = (t) => t.dispatchEvent(new p.w.MouseEvent('mousedown', { bubbles: true })), column = q(p, '.week-view .col[data-day="2026-12-16"]');
  down(card(p).querySelector('.card-line')); click(p, column);
  assert.deepStrictEqual([shown(p), p.d.body.classList.contains('forming')], [true, false]);
  down(column); click(p, column); assert.strictEqual(shown(p), false);
  hold(p); const line = card(p).querySelector('.card-line'); down(line); click(p, line); click(p, q(p, 'button.next'));
  assert.strictEqual(shows(p).at(-1).start, '2026-12-20', 'then a button of the bar pressed with a key, which has no mousedown');
});

test("beside a click's card, a meeting the mouse crosses changes nothing; one it rests on for half a second shows its own", () => {
  const p = held(); invitation(p); const title = () => card(p).querySelector('.head').textContent;
  hover(p, blockOf(p, 'okr')); assert.strictEqual(p.delays.at(-1), 500);
  hover(p, card(p)); p.flush(); assert.strictEqual(title(), 'Acme visit', 'only crossed');
  const words = card(p).querySelector('.words');
  hover(p, blockOf(p, 'room')); p.flush(); assert.strictEqual(card(p).querySelector('.words'), words, 'its own meeting: not even drawn again, which would drop a selection');
  hover(p, blockOf(p, 'okr')); p.flush(); assert.deepStrictEqual([title(), said(p)], ['OKR weekly review', []]);
  away(p); assert.strictEqual(shown(p), false, 'and that one goes with the mouse');
});

test("a link clicked in a click's card has the focus: another meeting's card, drawn in its place, still stays while the mouse is on it", () => {
  const p = held(), c = card(p), draw = c.replaceChildren; invitation(p, { words: [{ text: 'example.com', url: 'https://example.com/', to: 'https://example.com/' }] });
  const a = c.querySelector('.words a'); a.focus(); assert.strictEqual(p.d.activeElement, a);
  // a browser says that the focus leaves, to nothing, when what has it is taken away; jsdom doesn't
  c.replaceChildren = function (...all) { a.dispatchEvent(new p.w.FocusEvent('focusout', { bubbles: true })); draw.apply(this, all); };
  hover(p, blockOf(p, 'okr')); p.flush();
  assert.deepStrictEqual([shown(p), c.querySelector('.head').textContent], [true, 'OKR weekly review']);
  c.replaceChildren = draw; away(p); assert.strictEqual(shown(p), false, 'and goes with it');
});

test("the minute's redraw leaves a click's card and his place in it; it goes with its meeting", () => {
  const p = held([OKR, { ...ROOM, joinable: true }]); invitation(p);
  assert.deepStrictEqual(cardButtons(p), ['Join', 'Open in Outlook']);
  card(p).querySelector('.invitation').scrollTop = 60; card(p).scrollTop = 7;
  p.at(T(16, 14)); p.tick();
  assert.deepStrictEqual([shown(p), said(p).length, card(p).querySelector('.invitation').scrollTop, card(p).scrollTop, cardButtons(p)], [true, 2, 60, 7, ['Open in Outlook']]);
  away(p); assert.strictEqual(shown(p), true);
  p.send(meetings([OKR, ROOM, { ...ROOM, id: 'next' }])); invitation(p, { id: 'next' }); hold(p, 'next');
  assert.deepStrictEqual([said(p).length, card(p).querySelector('.invitation').scrollTop, card(p).scrollTop], [2, 0, 0], 'another of the same name starts at its top');
  p.send(meetings([OKR])); assert.strictEqual(shown(p), false);
});

test('what was read of an invitation shows at once the next time, while it is asked for again; an answer for another meeting is only kept', () => {
  const p = held(); invitation(p); escape(p); p.posted.length = 0;
  hold(p); assert.deepStrictEqual([said(p).length, p.posted], [2, [{ type: 'invitation', id: 'room' }]]);
  invitation(p, { words: ['Bring two'] }); assert.strictEqual(said(p)[1], 'Bring two');
  invitation(p, { id: 'okr', words: ['Numbers'] }); assert.strictEqual(said(p)[1], 'Bring two');
  escape(p); invitation(p); assert.strictEqual(shown(p), false, 'an answer opens nothing');
  hold(p, 'okr'); assert.strictEqual(said(p)[1], 'Numbers');
});

test("in an invitation, a link to a ticket or a page of the Jira part's site and a ticket's key go to the host; other links are VS Code's (note 411)", () => {
  const p = held(), site = 'https://example.atlassian.net', left = [], link = (text, url) => ({ text, url, to: url });
  p.w.addEventListener('click', (e) => { left.push(e.target.textContent); e.preventDefault(); });   // where VS Code hears a link's click
  const words = ['PLAT-7 in UTF-8, ', link('the ticket', `${site}/browse/PLAT-12`), ', ', link('the page', `${site}/wiki/x/abc`), ' or ', link('example.com', 'https://example.com/plan')];
  invitation(p, { words, rules: { site, pages: true, projects: ['PLAT'] } }); p.posted.length = 0;
  const links = [...card(p).querySelectorAll('.words a')];
  assert.deepStrictEqual(links.map((a) => a.textContent), ['PLAT-7', 'the ticket', 'the page', 'example.com']);
  for (const a of links) a.dispatchEvent(new p.w.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.deepStrictEqual(p.posted, [{ type: 'openTicket', key: 'PLAT-7' }, { type: 'openTicket', key: 'PLAT-12', url: `${site}/browse/PLAT-12` }, { type: 'openPage', url: `${site}/wiki/x/abc` }]);
  assert.deepStrictEqual([left, shown(p)], [['example.com'], true]);
  invitation(p, { words }); assert.strictEqual(card(p).querySelectorAll('.words a').length, 3, 'without the Jira part a key is only its words');
});

test('a meeting over two days: the card is at the day clicked, and stays there', () => {
  const p = page({ now: T(14, 8) }), late = meeting({ id: 'late', title: 'Acme release night', start: T(15, 22), end: T(16, 2) }), at = () => card(p).parentElement.dataset.day;
  p.send(meetings([late])); hover(p, blockOf(p, 'late', '2026-12-16'));
  hold(p, 'late'); assert.strictEqual(at(), '2026-12-16');
  p.tick(); assert.strictEqual(at(), '2026-12-16');
  escape(p); hold(p, 'late'); assert.strictEqual(at(), '2026-12-15', 'with no card at it: its first');
});

test("a click in Today: the week of that day, and the meeting's card once its meetings are here, scrolled to", () => {
  const p = page({ now: T(16, 8), saved: { view: 'month', start: '2026-11-01' } }), goTo = (meeting, day = '2026-12-16') => p.send({ type: 'goTo', day, meeting });
  goTo('room');
  assert.deepStrictEqual([shows(p).at(-1), shown(p)], [{ type: 'show', view: 'week', start: '2026-12-13' }, false]);
  p.send(meetings([OKR, ROOM]));
  assert.deepStrictEqual([shown(p), card(p).querySelector('.head').textContent, said(p), p.scrolled], [true, 'Acme visit', ['Reading the invitation…'], [['room', 'nearest']]]);
  p.send(meetings([OKR, ROOM])); assert.strictEqual(p.scrolled.length, 1, 'only once: the hours then stay where he has them');
  escape(p); p.send(meetings([OKR, ROOM])); assert.strictEqual(shown(p), false, 'closed, it stays closed');
  goTo('okr'); assert.deepStrictEqual([shown(p), p.scrolled.length], [true, 2], 'already here: at once');
  p.send(meetings([OKR, ROOM])); assert.strictEqual(p.scrolled.length, 2, 'and not again as they are read');
  escape(p); goTo('gone'); p.send(meetings([OKR, ROOM])); p.send(meetings([OKR, ROOM, { ...ROOM, id: 'gone' }]));
  assert.strictEqual(shown(p), false, 'not among them: only the week, and no card when it comes later');
  goTo('new', '2026-12-22'); click(p, q(p, 'button.today')); p.send(meetings([{ ...ROOM, id: 'new' }])); assert.strictEqual(shown(p), false, 'he went elsewhere meanwhile');
  p.send(meetings([meeting({ id: 'late', title: 'Acme release night', start: T(15, 22), end: T(16, 2) })])); goTo('late'); assert.strictEqual(card(p).parentElement.dataset.day, '2026-12-16', "at the day Today shows");
  p.send({ type: 'goTo', day: '2026-12-17' }); assert.deepStrictEqual([shown(p), shows(p).at(-1).start], [false, '2026-12-13'], 'a day alone, of the same week: its card goes');
  p.send({ type: 'goTo', day: '2026-12-30' }); assert.deepStrictEqual([shown(p), shows(p).at(-1).start], [false, '2026-12-27'], 'and of another');
});

test("a click's card takes the side with room, no taller than it, and doesn't change sides as the invitation comes; it follows its meeting", () => {
  const p = held(); let tall = 120;
  Object.defineProperties(p.w, { innerWidth: { value: 1024 }, innerHeight: { value: 768 } });
  Object.defineProperties(card(p), { offsetWidth: { value: 400 }, offsetHeight: { get: () => Math.min(tall, parseFloat(card(p).style.maxHeight) || Infinity) } });
  const put = (top, bottom) => { blockOf(p, 'room').getBoundingClientRect = () => ({ left: 100, top, bottom, right: 140, width: 40, height: bottom - top }); };
  const place = (top, bottom, h) => { tall = h; put(top, bottom); hold(p); return [card(p).style.top, card(p).style.maxHeight]; };
  assert.deepStrictEqual(place(200, 224, 120), ['226px', '538px'], 'below');
  assert.deepStrictEqual(place(418, 442, 900), ['444px', '320px'], 'room enough below, though there is more above');
  assert.deepStrictEqual(place(419, 443, 120), ['297px', '413px'], 'too little below: above, though it would still fit');
  tall = 900; invitation(p); assert.deepStrictEqual([card(p).style.top, card(p).style.maxHeight], ['4px', '413px'], 'and there it grows');
  assert.deepStrictEqual(place(60, 600, 900), ['524px', '240px'], 'a long meeting, more room below: over its end');
  assert.deepStrictEqual(place(100, 700, 900), ['4px', '240px'], 'more above: over its start');
  put(300, 324); q(p, '.week-body').dispatchEvent(new p.w.Event('scroll')); assert.strictEqual(card(p).style.top, '326px', 'the hours scrolled');
  put(200, 224); card(p).querySelector('.invitation').dispatchEvent(new p.w.Event('scroll')); assert.strictEqual(card(p).style.top, '326px', 'its own words scrolled: it stays put');
  put(-300, -276); q(p, '.week-body').dispatchEvent(new p.w.Event('scroll')); assert.strictEqual(card(p).style.top, '4px', 'its meeting out of sight above');
  assert.strictEqual(card(p).style.maxHeight, '760px', 'and no taller than the window');
  put(900, 924); q(p, '.week-body').dispatchEvent(new p.w.Event('scroll')); assert.strictEqual(card(p).style.top, '4px', 'or below: inside the window');
  put(200, 224); p.w.dispatchEvent(new p.w.Event('resize')); assert.strictEqual(card(p).style.top, '226px', 'the tab made larger or smaller');
  tall = 120; blockOf(p, 'okr').getBoundingClientRect = () => ({ left: 100, top: 500, bottom: 524, right: 140, width: 40, height: 24 });
  hover(p, blockOf(p, 'okr')); p.flush(); assert.deepStrictEqual([card(p).style.top, card(p).style.maxHeight], ['526px', ''], "a hover's card goes below while it fits, and is as tall as it is");
});

test('a card at the right edge is as wide as it needs, whatever the place of the one before it', () => {
  const p = page({ now: T(16, 8) }); p.send(meetings([OKR, ROOM]));
  Object.defineProperties(p.w, { innerWidth: { value: 1024 }, innerHeight: { value: 768 } });
  // as a browser has it: up to its most, and no further than the window's edge
  Object.defineProperty(card(p), 'offsetWidth', { get: () => Math.min(card(p).classList.contains('held') ? 400 : 200, 1024 - (parseFloat(card(p).style.left) || 0)) });
  blockOf(p, 'room').getBoundingClientRect = () => ({ left: 980, top: 200, bottom: 224, right: 1020, width: 40, height: 24 });
  hover(p, blockOf(p, 'room')); assert.strictEqual(card(p).style.left, '820px');
  hold(p); assert.strictEqual(card(p).style.left, '620px');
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
  assert.deepStrictEqual(kinds, ['bell', 'join', 'open', 'outlook']);
  const bell = card(p).querySelector('button.bell');
  assert.deepStrictEqual([bell.classList.contains('codicon-bell'), bell.getAttribute('aria-label')], [true, 'Remind me']);
  p.posted.length = 0;
  click(p, bell);
  assert.deepStrictEqual([p.posted, shown(p), asks(p)], [[{ type: 'bell', id: 'okr', does: 'silence' }], true, null]);
  hover(p, block('off').querySelector('.title'));
  assert.deepStrictEqual([card(p).querySelector('button.bell').classList.contains('codicon-bell-slash'), card(p).querySelector('button.bell').getAttribute('aria-label')], [true, 'No reminders']);
  click(p, card(p).querySelector('button.bell'));
  assert.deepStrictEqual(p.posted.at(-1), { type: 'bell', id: 'off', does: 'unsilence' });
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

// The bell of a meeting in a series asks in the card (note 313, "Asked in place"), as in the sidebar's Today: bell.js's
const SYNC = meeting({ id: 'sync', title: 'Acme sync', start: T(16, 10), end: T(16, 10, 30), online: true, joinable: true, seriesId: 'ser1', bell: 'on' });
const asks = (p) => card(p).querySelector('.bell-asks');
const answer = (p, text) => [...asks(p).querySelectorAll('button')].find((b) => b.textContent === text);
/** A click as the mouse makes it: pressed first, on the same thing; `nth` of a double click's. */
const press = (p, target, nth = 1) => { for (const type of ['mousedown', 'click']) target.dispatchEvent(new p.w.MouseEvent(type, { bubbles: true, cancelable: true, detail: nth })); };
/** A key where the keyboard is. */
const key = (p, k) => p.d.activeElement.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: k, bubbles: true }));
/** The page on December 16 at 8, the bell clicked in Acme sync's card: one the mouse opened, or `stays`, a click's. */
function asking({ stays = false, o } = {}) {
  const p = page({ now: T(16, 8) });
  p.again = () => p.send(meetings([{ ...SYNC, ...o }, ROOM]));
  p.again();
  if (stays) { hold(p, 'sync'); invitation(p, { id: 'sync' }); } else hover(p, blockOf(p, 'sync'));
  p.posted.length = 0; press(p, card(p).querySelector('button.bell'));
  return p;
}

test("the bell of a meeting in a series asks in its card, under the buttons, and an answer leaves the card", () => {
  for (const stays of [false, true]) for (const click1 of [press, click]) {   // a key's click has no press before it
    const p = asking({ stays });
    assert.deepStrictEqual([asks(p).textContent, asks(p) === card(p).lastElementChild, asks(p).previousElementSibling.className], ['SilenceThis oneThe whole series', true, 'actions']);
    p.flush(); assert.deepStrictEqual([p.d.activeElement === answer(p, 'This one'), p.posted, shown(p)], [true, [], true]);
    click1(p, answer(p, 'The whole series'));
    p.flush(); assert.deepStrictEqual([p.posted, asks(p), shown(p)], [[{ type: 'bell', id: 'sync', does: 'silenceSeries' }], null, true]);
  }
  const p = asking({ o: { bell: 'seriesOff' } });
  assert.strictEqual(asks(p).textContent, 'Turn the series back on');
  click(p, answer(p, 'Turn the series back on')); assert.deepStrictEqual(p.posted, [{ type: 'bell', id: 'sync', does: 'unsilenceSeries' }]);
  assert.match(CSS, /\.bell-asks[^{]*\{[^}]*flex-wrap: wrap/, 'in a narrow card too');
  assert.match(CSS, /\.bell-asks button \{[^}]*border: 1px solid var\(--vscode-button-secondaryBorder/, "seen as buttons, also where a theme's have no background");
});

test("a double click counts once: on the bell of a card over its meeting, whose answers come under the mouse, and on an answer, which leaves the card that stays", () => {
  const p = asking({ stays: true }), silenced = { type: 'bell', id: 'sync', does: 'silence' };
  press(p, answer(p, 'The whole series'), 2); assert.deepStrictEqual([!!asks(p), p.posted], [true, []]);
  press(p, answer(p, 'This one'));
  press(p, blockOf(p, 'room'), 2); assert.deepStrictEqual([shown(p), p.posted], [true, [silenced]]);
  press(p, card(p).querySelector('.card-line'), 3); click(p, q(p, 'button.month')); assert.strictEqual(q(p, '.month-view').hidden, false, "the bar's buttons by a key, at once");
  click(p, q(p, 'button.week')); p.posted.length = 0;
  press(p, blockOf(p, 'room')); assert.deepStrictEqual(p.posted, [{ type: 'openMeeting', id: 'room' }], 'the next click counts');
});

test("an answer by the mouse leaves a hover's card to go with the mouse; one by the keyboard leaves the keyboard on the bell, and the card with it", () => {
  const p = asking(); key(p, 'Tab'); press(p, answer(p, 'This one')); p.again(); away(p); assert.strictEqual(shown(p), false, 'also with a key pressed before');
  const r = asking(); key(r, 'Enter'); click(r, r.d.activeElement); r.again(); away(r);
  assert.deepStrictEqual([r.posted, shown(r), r.d.activeElement === card(r).querySelector('button.bell')], [[{ type: 'bell', id: 'sync', does: 'silence' }], true, true]);
  key(r, 'Escape'); assert.deepStrictEqual([shown(r), r.d.activeElement === blockOf(r, 'sync')], [false, true]);
});

test("the card's other buttons work with the question open", () => {
  for (const stays of [false, true]) {
    const p = asking({ stays }); press(p, card(p).querySelector('.outlook'));
    assert.deepStrictEqual([p.posted, shown(p)], [[{ type: 'openOutlook', id: 'sync' }], false]);
  }
});

test('Escape takes the question first, then the card; a click on the card beside it takes the question alone', () => {
  const p = asking({ stays: true });
  key(p, 'Escape'); assert.deepStrictEqual([asks(p), shown(p), p.d.activeElement === card(p).querySelector('button.bell')], [null, true, true]);
  escape(p); assert.strictEqual(shown(p), false);
  hold(p, 'sync'); press(p, card(p).querySelector('button.bell')); press(p, asks(p).firstChild); assert.ok(asks(p), 'its own words');
  press(p, card(p).querySelector('.card-line')); assert.deepStrictEqual([asks(p), shown(p)], [null, true]);
  assert.deepStrictEqual(p.posted.filter((m) => m.type === 'bell'), []);
});

test('a card opened again, or another one, asks nothing', () => {
  const p = asking(); assert.ok(asks(p));
  p.d.activeElement.blur(); away(p); assert.strictEqual(shown(p), false);
  hover(p, blockOf(p, 'sync')); assert.deepStrictEqual([shown(p), asks(p)], [true, null], 'opened again');
  press(p, card(p).querySelector('button.bell')); assert.ok(asks(p));
  hover(p, blockOf(p, 'room')); assert.strictEqual(asks(p), null, "another's");
  hover(p, blockOf(p, 'sync')); assert.strictEqual(asks(p), null, 'and back');
});

test("a card gone with its question has no Escape left: the next is VS Code's, which hears the page's keys at its window", () => {
  const p = asking(), heard = []; p.w.addEventListener('keydown', (e) => heard.push(e.key));
  key(p, 'Escape'); assert.deepStrictEqual([asks(p), heard], [null, []]);
  press(p, card(p).querySelector('button.bell')); p.d.activeElement.blur(); away(p); assert.strictEqual(shown(p), false);
  escape(p); assert.deepStrictEqual(heard, ['Escape']);
});

test("the page drawn again leaves the question and the keyboard's place in it; so does the invitation as it comes", () => {
  const p = asking({ stays: true }), on = () => p.d.activeElement === answer(p, 'The whole series');
  answer(p, 'The whole series').focus();
  p.again(); assert.strictEqual(on(), true, 'news'); p.tick(); assert.strictEqual(on(), true, 'the minute');
  invitation(p, { id: 'sync', words: ['Numbers'] }); assert.deepStrictEqual([on(), said(p)[1]], [true, 'Numbers']);
});

test('the keyboard leaves the tab: the question goes, and a card the mouse opened with it, as before; one that stays, stays', () => {
  const leave = (p) => { p.d.activeElement.dispatchEvent(new p.w.FocusEvent('focusout', { bubbles: true })); p.w.dispatchEvent(new p.w.Event('blur')); };
  const p = asking(); leave(p); assert.strictEqual(asks(p), null); p.flush(); assert.strictEqual(shown(p), false);
  const r = asking({ stays: true }); leave(r); r.flush(); assert.deepStrictEqual([asks(r), shown(r)], [null, true]);
});

test('the question comes and goes in a card that keeps its side of the meeting and its size, so the mouse stays on it', () => {
  const p = page({ now: T(16, 8) }), c = card(p); let top = 0;
  // as a browser has it: out of the page, as the week is drawn again, the card has no size
  const size = (bare, asking, least) => (c.isConnected ? Math.max(asks(p) ? asking : bare, parseFloat(c.style[least]) || 0) : 0);
  Object.defineProperties(p.w, { innerWidth: { value: 1024 }, innerHeight: { value: 768 } });
  Object.defineProperties(c, { offsetWidth: { get: () => size(280, 300, 'minWidth') }, offsetHeight: { get: () => size(120, 146, 'minHeight') } });
  p.w.Element.prototype.getBoundingClientRect = () => ({ left: 100, top, bottom: top + 24, right: 140, width: 40, height: 24 });
  const news = (bell) => p.send(meetings([{ ...SYNC, bell }, ROOM])), at = () => [c.style.top, c.offsetWidth, c.offsetHeight];
  // below its meeting with just the room for the card alone, then above it
  for (const [y, bare, asking] of [[622, '644px', '618px'], [623, '501px', '475px']]) {
    top = y; news('on');
    hover(p, blockOf(p, 'sync')); assert.deepStrictEqual(at(), [bare, 280, 120]);
    press(p, c.querySelector('button.bell')); assert.deepStrictEqual(at(), [asking, 300, 146], 'asked');
    news('on'); assert.deepStrictEqual([!!asks(p), ...at()], [true, asking, 300, 146], 'drawn again');
    press(p, answer(p, 'This one')); assert.deepStrictEqual([asks(p), ...at()], [null, asking, 300, 146], 'answered');
    news('off'); assert.deepStrictEqual(at(), [asking, 300, 146], 'its bell crossed');
    hover(p, blockOf(p, 'room')); assert.deepStrictEqual(at().slice(1), [280, 120], "another meeting's is as big as it is");
  }
  news('on'); hold(p, 'sync'); press(p, c.querySelector('button.bell')); press(p, answer(p, 'This one'));
  assert.deepStrictEqual([c.style.minWidth, c.style.minHeight], ['', ''], 'one that stays needs none: the mouse leaving closes nothing');
});
