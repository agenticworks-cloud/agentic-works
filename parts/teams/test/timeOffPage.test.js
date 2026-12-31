'use strict';
// Days off and holidays in the Calendar tab (note 314), run in jsdom with the page's own scripts and a fake
// acquireVsCodeApi. Thursday, December 17, 2026 at 10:15, on the machine's clocks; a made-up company.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const { JSDOM } = require('jsdom');

const SCRIPTS = ['../src/jiraLinks.js', 'bell.js', 'keptPage.js', 'newMeeting.js', 'timeOff.js', 'calendar.js'].map((f) => fs.readFileSync(path.join(__dirname, '..', 'media', f), 'utf8'));
const CSS = fs.readFileSync(path.join(__dirname, '..', 'media', 'calendar.css'), 'utf8');
const T = (day, h = 0, m = 0) => new Date(2026, 11, day, h, m).getTime();
const h = (day, name, note = '') => ({ day, name, note });
const HOLIDAYS = [{ year: 2026, problem: '', link: true, locations: [
  { name: 'United States', note: '', days: [h('2026-12-25', 'Christmas Day'), h('2026-12-24', 'Winter Holiday'), h('2026-07-03', 'Independence Day')] },
  { name: 'Italy', note: 'Lazio', days: [h('2026-12-19', 'Saturday Fair'), h('2026-12-18', 'Patron Saints', 'Rome only')] }] }];
const REQUEST = { id: '7', type: 'Vacation', from: '2026-12-18', to: '2026-12-21', status: 'approved', said: '', hours: null };
const TYPES = [{ name: 'Sick Time', left: '0 days available' }, { name: 'Jury Duty', left: 'Track only' }, { name: 'Vacation', left: '18.834 days available' }];

/** o.saved: what a reload kept; o.styled: with the page's style sheet. */
function page(o = {}) {
  const dom = new JSDOM(`<!doctype html><head><style>${o.styled ? CSS : ''}</style></head><body data-kind="chirp.calendar" data-tab="Calendar" data-here="w1"></body>`, { runScripts: 'outside-only' });
  const w = dom.window, d = w.document, posted = []; let saved = o.saved;
  w.acquireVsCodeApi = () => ({ postMessage: (m) => posted.push(JSON.parse(JSON.stringify(m))), getState: () => saved, setState: (s) => { saved = JSON.parse(JSON.stringify(s)); } });
  w.Date.now = () => T(17, 10, 15); w.setInterval = () => 0;
  let later = []; w.setTimeout = (fn, ms) => { const t = { fn, ms }; later.push(t); return t; }; w.clearTimeout = (t) => { later = later.filter((x) => x !== t); };
  for (const s of SCRIPTS) w.eval(s);
  const p = { w, d, posted, saved: () => saved, q: (s) => d.querySelector(s), all: (s) => [...d.querySelectorAll(s)] };
  p.flush = () => { const run = later; later = []; for (const t of run) t.fn(); };   // what waits, such as a card left by the mouse
  p.waits = () => later.map((t) => t.ms);   // and for how long
  p.send = (data) => w.dispatchEvent(new w.MessageEvent('message', { data }));
  p.click = (t) => (typeof t === 'string' ? p.q(t) : t).dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  let at = 0; p.over = (t, still) => t.dispatchEvent(new w.MouseEvent('mouseover', { bubbles: true, screenX: still ? at : ++at }));   // the mouse goes there, or the page moves under it
  p.set = (sel, v, type = 'change') => { const i = p.q(sel); if (typeof v === 'boolean') i.checked = v; else i.value = v; i.dispatchEvent(new w.Event(type, { bubbles: true })); };
  p.of = (type) => posted.filter((m) => m.type === type);
  p.meetings = (list = []) => p.send({ type: 'meetings', meetings: list, error: null, signedIn: true, create: 'here' });
  p.off = (more = {}) => p.send({ type: 'timeOff', name: 'Acme HR', place: 'United States', holidays: HOLIDAYS, requests: [], cancelling: [], connect: false, note: '', busy: '', canBlock: true, lastType: '', ...more });
  p.day = (day) => p.all(`.allday-cell[data-day="2026-12-${day}"] [data-off]`);
  p.shown = (sel) => { const e = p.q(sel); return !!e && !e.closest('[hidden]') && !e.closest('.away'); };
  p.text = (sel) => p.q(sel).textContent;
  p.opened = (more) => { p.off(more); p.click('.ask-off'); p.send({ type: 'timeOffTypes', types: TYPES }); return p; };
  p.range = (a, b) => { p.set('.first', `2026-12-${a}`); p.set('.last', b.length > 2 ? b : `2026-12-${b}`); };
  p.go = () => p.click('.time-off .send');
  p.meetings();
  return p;
}

test('nothing of it shows while the company names no program', () => {
  const p = page(); assert.deepStrictEqual([p.shown('.ask-off'), p.shown('.allday-row')], [false, false]);
  p.click(p.q('.allday-cell')); p.send({ type: 'timeOff', name: null }); assert.deepStrictEqual([p.shown('.ask-off'), p.shown('.time-off'), p.of('timeOffTypes').length], [false, false, 0]);
});

test("holidays of the location picked, on their own day in the week, a weekend's too", () => {
  const p = page(); p.off({ place: '' }); assert.deepStrictEqual([p.shown('.allday-row'), p.all('[data-off]').length, p.all('.allday-cell').length], [true, 0, 7]);
  assert.deepStrictEqual([...p.q('.place').options].map((o) => o.textContent), ['No holidays', 'Italy', 'United States']);
  p.set('.place', 'Italy'); assert.deepStrictEqual(p.of('timeOffPlace'), [{ type: 'timeOffPlace', place: 'Italy' }]);
  assert.deepStrictEqual([p.day(18).map((e) => e.textContent), p.day(19).map((e) => e.textContent), p.all('.allday-cell').length], [['Patron Saints (Rome only)'], ['Saturday Fair'], 7]);
  p.over(p.q('.place')); p.over(p.day(18)[0]); assert.deepStrictEqual(p.all('.card-line').map((l) => l.textContent), ['Patron Saints', 'Dec 18', 'Rome only', 'Holiday, Italy (Lazio)']);
  assert.strictEqual(p.all('.card button').length, 0);
  p.over(p.day(19)[0]); assert.deepStrictEqual(p.all('.card-line').map((l) => l.textContent), ['Saturday Fair', 'Dec 19', 'Holiday, Italy (Lazio)'], 'one with no note');
  const two = { name: 'Italy', note: '', days: [h('2026-12-18', 'Patron Saints'), h('2026-12-18', 'Market Day')] };
  p.off({ place: 'Italy', holidays: [{ ...HOLIDAYS[0], locations: [two] }] }); assert.deepStrictEqual(p.day(18).map((e) => e.textContent), ['Patron Saints', 'Market Day'], 'two on one day');
});

test('the list of locations: those of every year read, each once, and left alone by a redraw, which would close it', () => {
  const p = page(), list = p.q('.place'), more = { holidays: [...HOLIDAYS, { year: 2027, problem: '', link: true, locations: [{ name: 'Spain', note: '', days: [] }, HOLIDAYS[0].locations[1]] }] };
  p.off(more); assert.deepStrictEqual([list.value, [...list.options].map((o) => [o.value, o.textContent])], ['United States', [['', 'No holidays'], ['Italy', 'Italy'], ['Spain', 'Spain'], ['United States', 'United States']]]);
  const [first] = list.options; p.off(more); assert.strictEqual(list.options[0], first);
});

/** What the card says, line by line; null while none shows. */
const card = (p) => (p.q('.card').hidden ? null : p.all('.card .card-line, .card .days > *').map((e) => e.textContent));
const NEXT = { year: 2027, problem: '', link: true, locations: [{ name: 'United States', note: '', days: [h('2027-05-31', 'Memorial Day'), h('2027-01-01', "New Year's Day")] }] };

test("a holiday is as red as a weekend, its day and its name; one that may not be his, its name alone; his own days off aren't", () => {
  const p = page({ styled: true }), style = (e) => p.w.getComputedStyle(e), isRed = (e) => /^color-mix\(in srgb, ?var\(--vscode-editorerror-foreground.* 60%, ?var\(--vscode-descriptionforeground\)\)$/i.test(style(e).color);
  const heads = () => p.all('.day-head').filter(isRed).map((e) => e.textContent);
  const dates = () => p.all('.mday:not(.other)').filter((e) => isRed(e.querySelector('.date'))).map((e) => Number(e.dataset.day.slice(-2)));
  const names = (sel) => p.all(`${sel}.holiday`).map((e) => [e.textContent, isRed(e)]);
  p.off({ place: '' }); p.click('.next'); assert.deepStrictEqual(heads(), ['Sun 20', 'Sat 26'], 'no location picked');
  p.off(); assert.deepStrictEqual([heads(), names('.event')], [['Sun 20', 'Thu 24', 'Fri 25', 'Sat 26'], [['Winter Holiday', true], ['Christmas Day', true]]]);
  assert.deepStrictEqual(p.all('.event.holiday').map((e) => style(e).background), ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)'], 'with nothing behind it, where a meeting has its box');
  p.off({ holidays: [...HOLIDAYS, NEXT] }); p.click('button.month');
  assert.deepStrictEqual([dates(), names('.mline')], [[5, 6, 12, 13, 19, 20, 24, 25, 26, 27], [['Winter Holiday', true], ['Christmas Day', true], ["New Year's Day", true]]]);
  assert.deepStrictEqual(p.all('.mline.holiday').map((e) => Number(style(e).opacity)), [1, 1, 0.6], "another month's is fainter, as its date is");
  p.off({ place: 'Italy', requests: [{ ...REQUEST, from: '2026-12-16', to: '2026-12-16' }] }); assert.deepStrictEqual([dates(), names('.mline')], [[5, 6, 12, 13, 19, 20, 26, 27], [['Patron Saints (Rome only)', true], ['Saturday Fair', true]]]);
  assert.strictEqual(isRed(p.q('.mline.off')), false);
  p.click('button.week'); assert.deepStrictEqual([heads(), names('.event'), isRed(p.q('.event.off'))], [['Sun 13', 'Sat 19'], [['Patron Saints (Rome only)', true], ['Saturday Fair', true]], false]);
  assert.match(CSS, /\.event\.holiday, \.mline\.holiday \{[^}]*border-left: 3px solid; \}/, 'the line at its left in its own colour');
});

test("the location's card: its holidays still to come, all that are published, under their years", () => {
  const p = page(); p.off({ holidays: [...HOLIDAYS, NEXT] }); p.over(p.q('.place'));
  assert.deepStrictEqual(card(p), ['Holidays, United States', '2026', 'Thu, Dec 24', 'Winter Holiday', 'Fri, Dec 25', 'Christmas Day', '2027', 'Fri, Jan 1', "New Year's Day", 'Mon, May 31', 'Memorial Day'], 'July 3 is over');
  assert.deepStrictEqual([p.all('.card button, .card .actions').length, p.q('.card').getAttribute('aria-label')], [0, 'Holidays, United States'], 'no buttons, nor an empty line for them');
  const italy = { ...HOLIDAYS[0].locations[1], days: [h('2026-12-17', 'Founders Day'), h('2026-12-16', 'Market Day'), ...HOLIDAYS[0].locations[1].days] };
  p.off({ place: 'Italy', holidays: [{ ...HOLIDAYS[0], locations: [italy] }] });
  assert.deepStrictEqual(card(p), ['Holidays, Italy (Lazio)', '2026', 'Thu, Dec 17', 'Founders Day', 'Fri, Dec 18', 'Patron Saints (Rome only)', 'Sat, Dec 19', 'Saturday Fair'], "today's too, and what each is for");
  // each day stands beside its name, and a year over both
  assert.match(CSS, /\.card \.days \{ display: grid; grid-template-columns: auto 1fr;/); assert.match(CSS, /\.card \.days > div \{ grid-column: 1 \/ -1; \}/);
});

test("the form names the location's next three holidays, and what each is for", () => {
  const italy = { ...HOLIDAYS[0].locations[1], days: [h('2026-12-26', "St Stephen's Day"), h('2026-12-25', 'Christmas Day'), ...HOLIDAYS[0].locations[1].days] };
  const p = page().opened({ place: 'Italy', holidays: [{ ...HOLIDAYS[0], locations: [italy] }] });
  assert.deepStrictEqual([...p.q('.ahead').children].map((e) => e.textContent), ['Next holidays, Italy (Lazio):', 'Dec 18  Patron Saints (Rome only)', 'Dec 19  Saturday Fair', 'Dec 25  Christmas Day']);
});

test("the location's card says when nothing more is published, and which year can't be read", () => {
  const p = page(), over = { ...HOLIDAYS[0], locations: [{ name: 'United States', note: '', days: [h('2026-07-03', 'Independence Day')] }] };
  p.off({ holidays: [over] }); p.over(p.q('.place')); assert.deepStrictEqual(card(p), ['Holidays, United States', 'No more are published yet.']);
  p.off({ holidays: [{ year: 2025, problem: 'no table', link: true, locations: [] }, ...HOLIDAYS, { year: 2027, problem: 'no table', link: true, locations: [] }] });
  assert.deepStrictEqual(card(p).slice(-3), ['Christmas Day', '2027', "Couldn't be read."]); assert.strictEqual(card(p).includes('2025'), false, 'a year that is over');
  p.off({ holidays: [{ year: 2026, problem: 'no table', link: true, locations: [] }, NEXT] }); assert.deepStrictEqual(card(p).slice(1, 5), ['2026', "Couldn't be read.", '2027', 'Fri, Jan 1']);
});

test('with no location picked there is no card, only what the box is for; with one, no tooltip over the card', () => {
  const p = page(); p.off({ place: '' }); p.over(p.q('.place')); assert.deepStrictEqual([card(p), p.q('.place').title], [null, 'Whose holidays the calendar shows']);
  p.off(); assert.strictEqual(p.q('.place').title, '');
});

test('a location picked shows its card at once, to be read: it goes once the mouse has been on it and left', () => {
  const p = page(), away = () => { p.over(p.q('.hour-label')); p.flush(); }; p.off(); p.set('.place', 'Italy');
  assert.strictEqual(card(p)[0], 'Holidays, Italy (Lazio)'); away(); assert.ok(card(p), 'the mouse is where the list of locations was');
  p.off({ place: 'Italy' }); away(); assert.ok(card(p), 'nor does the redraw that follows a pick take it');
  p.over(p.q('.card .days')); p.flush(); assert.ok(card(p), 'on it'); away(); assert.strictEqual(card(p), null, 'read, and left');
  p.set('.place', 'United States'); p.over(p.q('.place')); away(); assert.strictEqual(card(p), null, 'or once it has been on the location');
  p.over(p.q('.place')); p.set('.place', ''); assert.strictEqual(card(p), null, 'No holidays: no card');
  p.opened(); p.set('.type', 'Vacation'); assert.strictEqual(card(p), null, 'nor for a pick in another box');
});

test("a pick's card isn't lost to a meeting where the menu leaves the mouse, or on its way; one the mouse rests on has its own", () => {
  const meeting = (id, hour) => ({ id, title: id, start: T(17, hour), end: T(17, hour + 1), allDay: false, response: 'accepted', online: false, joinable: false, organizer: '', place: '', rooms: [] });
  const p = page(), title = () => (card(p) || [null])[0], m = (id) => p.q(`[data-meeting="${id}"]`), LIST = 'Holidays, Italy (Lazio)', escape = () => d.dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })), d = p.w.document;
  p.meetings([meeting('Sync', 11), meeting('Review', 14)]); p.off(); p.set('.place', 'Italy');
  p.over(m('Sync')); p.flush(); assert.strictEqual(title(), LIST, "where the menu's row was");
  p.off({ place: 'Italy' }); p.over(m('Review'), true); p.flush(); assert.strictEqual(title(), LIST, 'the days moved, the mouse did not');
  p.over(m('Review')); p.flush(); assert.strictEqual(title(), LIST, 'the hand moved a little');
  p.over(m('Sync')); p.over(p.q('.hour-label')); p.flush(); assert.strictEqual(title(), LIST, 'on its way');
  p.over(m('Review')); p.meetings([meeting('Sync', 11), meeting('Review', 14)]); p.flush(); assert.strictEqual(title(), LIST, 'the days drawn anew under it'); p.over(p.q('.hour-label'));
  p.over(m('Review')); assert.strictEqual(title(), LIST, 'not at once'); assert.deepStrictEqual(p.waits(), [500], 'half a second'); p.flush(); assert.strictEqual(title(), 'Review', 'it rests there, also where the menu had left it');
  p.over(m('Sync')); assert.strictEqual(title(), 'Sync', 'and from then on as ever'); p.over(p.q('.hour-label')); p.flush(); assert.strictEqual(title(), null);
  p.set('.place', 'United States'); p.over(p.q('.hour-label')); p.over(m('Sync')); escape(); p.flush(); assert.strictEqual(title(), null, 'Escape: nothing comes after it');
  p.over(m('Review')); assert.strictEqual(title(), 'Review', 'nor is the next one late');
  p.set('.place', ''); p.over(m('Sync')); assert.strictEqual(title(), 'Sync', 'no list to keep: at once');
});

test('the mouse gone from the page, straight from what it was on: its card goes too, but not a list just picked', () => {
  const p = page(), leave = () => { p.d.documentElement.dispatchEvent(new p.w.MouseEvent('mouseleave')); p.flush(); }; p.off({ requests: [REQUEST] });
  p.over(p.q('.place')); assert.ok(card(p)); leave(); assert.strictEqual(card(p), null); p.over(p.day(18)[0]); assert.ok(card(p)); leave(); assert.strictEqual(card(p), null, 'a day off as well');
  p.over(p.day(18)[0]); p.q('.cancel-off').focus(); leave(); assert.ok(card(p), 'he is at its button'); p.set('.place', 'Italy'); leave(); assert.strictEqual(card(p)[0], 'Holidays, Italy (Lazio)');
  p.over(p.q('.hour-label')); p.over(p.day(18)[0]); leave(); assert.strictEqual(card(p)[0], 'Holidays, Italy (Lazio)', 'nor does the card of a day crossed on the way out come after it');
  p.over(p.day(18)[0]); p.flush(); assert.strictEqual(card(p)[0], 'Patron Saints', 'back on it, and resting');
});

test('a click on the words of a card leaves it open while the mouse is on it; the focus gone elsewhere takes it as before', () => {
  const p = page(), c = p.q('.card'), matches = c.matches; let mouse = p.d.body;   // jsdom knows no :hover
  c.matches = (s) => (s === ':hover' ? c.contains(mouse) : matches.call(c, s));
  const over = (t) => { mouse = t; p.over(t); }, pressed = () => { p.d.activeElement.blur(); p.flush(); };   // on words, a press takes the focus and gives it to nothing
  p.off({ requests: [REQUEST] }); p.q('.place').focus(); over(p.q('.card .days')); pressed(); assert.ok(card(p), 'the list');
  over(p.q('.hour-label')); p.flush(); assert.strictEqual(card(p), null, 'the mouse has left it');
  p.day(18)[0].focus(); over(p.q('.card .card-line')); pressed(); assert.ok(card(p), "a day off's"); over(p.q('.hour-label')); p.flush();
  p.q('.place').focus(); assert.ok(card(p)); pressed(); assert.strictEqual(card(p), null, 'a press elsewhere, or the window left');
  p.q('.place').focus(); over(p.q('.card .days')); p.q('button.today').focus(); p.flush(); assert.strictEqual(card(p), null, 'Tab to another button, with the mouse on the card');
});

test("the location's card by keyboard: with the focus, gone at Escape and with the focus; and gone with the company's program", () => {
  const p = page(); p.off(); p.q('.place').focus(); assert.strictEqual(card(p)[0], 'Holidays, United States');
  p.q('.place').dispatchEvent(new p.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); assert.strictEqual(card(p), null);
  p.set('.place', 'Italy'); assert.ok(card(p)); p.q('button.today').focus(); p.flush(); assert.strictEqual(card(p), null, 'he went on elsewhere');
  p.over(p.q('.place')); assert.ok(card(p)); p.send({ type: 'timeOff', name: null }); assert.strictEqual(card(p), null);
});

test("the location's card stays below it and scrolls in a short tab, so the location can still be picked; another card may go above", () => {
  const p = page(); p.off({ requests: [REQUEST] }); const at = (e, top, bottom) => { e.getBoundingClientRect = () => ({ left: 600, top, bottom, right: 700, width: 100, height: bottom - top }); p.over(e); const s = p.q('.card').style; return [s.top, s.maxHeight]; };
  // a card of 270 px, or as tall as it may be, in a tab of 300
  Object.defineProperties(p.w, { innerWidth: { value: 1024 }, innerHeight: { value: 300 } }); Object.defineProperties(p.q('.card'), { offsetWidth: { value: 240 }, offsetHeight: { get() { return Math.min(270, parseFloat(this.style.maxHeight) || 270); } } });
  assert.deepStrictEqual(at(p.q('.place'), 8, 30), ['32px', '264px']); assert.deepStrictEqual(at(p.day(18)[0], 280, 295), ['8px', ''], 'its whole height again');
  assert.match(CSS, /\.card:has\(\.days\) \{[^}]*overflow-y: auto/);
  // read half way as the tab redraws itself, which it does each minute; a browser forgets it with the lines taken out
  const c = p.q('.card'), take = c.replaceChildren; c.replaceChildren = function (...x) { this.scrollTop = 0; return take.apply(this, x); };
  p.over(p.q('.place')); c.scrollTop = 90; p.meetings(); assert.deepStrictEqual([c.scrollTop, c.style.minHeight], [90, ''], 'where he was in it, and no taller than the tab'); p.set('.place', 'Italy'); assert.strictEqual(c.scrollTop, 0, 'another list, from its top');
});

test("nothing of the location's card shows beside its open menu", () => {
  const p = page(); p.off(); p.over(p.q('.place')); assert.strictEqual(p.q('.place').nextElementSibling, p.q('.card'), 'right after it, as the rule needs');
  assert.match(CSS, /\.place:open \+ \.card \{[^}]*visibility: hidden/);
});

test('Time off and New meeting say whose form is in front, for the line under them', () => {
  const p = page(), open = () => ['.ask-off', '.create'].map((x) => p.q(x).getAttribute('aria-expanded')); p.off(); assert.deepStrictEqual(open(), ['false', 'false']);
  p.click('.ask-off'); assert.deepStrictEqual(open(), ['true', 'false']); p.click('.create'); assert.deepStrictEqual(open(), ['false', 'true']); p.click('.ask-off'); assert.deepStrictEqual(open(), ['true', 'false']);
  p.click('.time-off .close'); assert.deepStrictEqual(open(), ['false', 'true'], 'the other is back'); p.click('.new-meeting:not(.time-off) .close'); assert.deepStrictEqual(open(), ['false', 'false']);
  p.click('.ask-off'); p.click('.create'); p.click('.new-meeting:not(.time-off) .close'); assert.deepStrictEqual([open(), p.shown('.message')], [['true', 'false'], true], 'and so is this one'); p.click('.time-off .close');
  p.send({ type: 'meetings', meetings: [], error: null, signedIn: true, create: 'outlook' }); assert.deepStrictEqual(open(), ['false', null], "Outlook's own form isn't here");
});

test('his days off: not on the weekend or holiday inside a run; waiting ones told apart; the card cancels one still ahead', () => {
  const p = page(); p.off({ requests: [REQUEST, { ...REQUEST, id: '8', from: '2026-12-17', to: '2026-12-17', status: 'pending', hours: 4 }, { ...REQUEST, id: '9', from: '2026-12-16', to: '2026-12-16' }] });
  assert.deepStrictEqual([16, 17, 18, 19].map((x) => p.day(x).map((e) => e.textContent)), [['Time off'], ['Time off, 4 hours (waiting)'], ['Time off'], []]);
  assert.deepStrictEqual([p.day(17)[0].classList.contains('waiting'), p.day(18)[0].classList.contains('waiting')], [true, false]);
  p.over(p.day(17)[0]); assert.deepStrictEqual(p.all('.card-line').map((l) => l.textContent), ['Vacation', 'Dec 17, 4 hours', 'Waiting for approval']);
  p.click('.cancel-off'); assert.deepStrictEqual([p.of('timeOffCancel'), p.q('.card').hidden], [[{ type: 'timeOffCancel', id: '8' }], true]);
  p.over(p.day(18)[0]); assert.deepStrictEqual(p.all('.card-line').map((l) => l.textContent), ['Vacation', 'Dec 18 – 21', 'Approved']); assert.ok(p.q('.cancel-off'));
  p.over(p.day(16)[0]); assert.strictEqual(p.q('.cancel-off'), null, 'over');
  p.off({ requests: [{ ...REQUEST, from: '2026-12-16' }] }); p.over(p.day(16)[0]); assert.ok(p.q('.cancel-off'), 'days off that have begun, until their last');
  p.off({ requests: [REQUEST], cancelling: ['7'] }); p.over(p.day(18)[0]); assert.deepStrictEqual([p.all('.card-line').at(-1).textContent, p.q('.cancel-off')], ['Cancelling…', null]);
  p.off({ requests: [{ ...REQUEST, to: '2026-12-25' }] }); p.click('.next'); assert.deepStrictEqual([23, 24, 25].map((x) => p.day(x).map((e) => e.textContent)), [['Time off'], ['Winter Holiday'], ['Christmas Day']]);
  p.off({ requests: [{ ...REQUEST, from: '2026-12-26', to: '2026-12-26' }] }); assert.deepStrictEqual(p.day(26).map((e) => e.textContent), ['Time off'], 'a Saturday alone was asked for as such');
});

test('the month: before the meetings, counted among the lines that fit; a click on one opens its card, not the week', () => {
  const p = page(); const m = (i) => ({ id: `m${i}`, title: `M${i}`, start: T(18, 9 + i), end: T(18, 10 + i), allDay: false, response: 'accepted' });
  p.meetings([m(1), m(2), m(3)]); p.off({ requests: [REQUEST] }); p.click('button.month');
  const cell = p.q('.mday[data-day="2026-12-18"]'); assert.deepStrictEqual([...cell.children].slice(1).map((e) => e.textContent), ['Time off', '10:00 M1', '+2 more']);
  p.click(cell.querySelector('[data-off]')); assert.deepStrictEqual([p.shown('.month-view'), p.q('.card').hidden], [true, false]);
  assert.strictEqual(p.q('.mday[data-day="2026-12-25"] .holiday').textContent, 'Christmas Day');
});

test('the bar: Connect while signed out, what it is doing, and what is not there for the years shown', () => {
  const p = page(); p.off({ connect: true, holidays: [] }); assert.deepStrictEqual([p.shown('.connect'), p.text('.connect'), p.q('.connect').title, p.shown('.place')], [true, 'Connect Acme HR', 'Sign in to Acme HR, for your days off and the holidays', false]);
  p.click('.connect'); assert.strictEqual(p.of('timeOffConnect').length, 1);
  p.off({ connect: true, busy: 'Signing in to Acme HR…' }); assert.deepStrictEqual([p.shown('.connect'), p.text('.off-note')], [false, 'Signing in to Acme HR…']);
  p.off({ note: 'no network' }); assert.strictEqual(p.text('.off-note'), 'no network');
  p.off(); assert.deepStrictEqual([p.shown('.off-note'), p.shown('.connect')], [false, false]);
  p.click('.next'); p.click('.next'); assert.deepStrictEqual([p.text('.off-note'), p.q('.off-note').title], ['No 2027 holidays for United States published yet', ''], 'the week of December 27 touches it');
  p.off({ holidays: [...HOLIDAYS, { ...HOLIDAYS[0], year: 2027, problem: 'no table' }] }); assert.deepStrictEqual([p.text('.off-note'), p.q('.off-note').title], ["Couldn't read the 2027 holidays ↗", 'no table']);
  p.click('.off-note button.document'); assert.deepStrictEqual(p.of('holidayDocument'), [{ type: 'holidayDocument', year: 2027 }]);
  p.click('button.month'); assert.strictEqual(p.shown('.off-note'), false, 'December alone');
});

test('the form opens on today, or the day whose strip he clicks, with the first type he has any of', () => {
  const p = page().opened(); assert.deepStrictEqual([p.q('.first').value, p.q('.last').value, p.text('.count'), p.q('.type').value], ['2026-12-17', '2026-12-17', '1 day off.', 'Vacation']);
  assert.deepStrictEqual([...p.q('.type').options].map((o) => o.textContent), ['Sick Time, 0 days left', 'Jury Duty, Track only', 'Vacation, 18.8 days left']);
  assert.deepStrictEqual([p.d.activeElement === p.q('.first'), p.text('.time-off .form-error')], [true, ''], 'to be typed at once');
  p.click('.allday-cell[data-day="2026-12-18"]'); assert.strictEqual(p.q('.first').value, '2026-12-18');
  p.click('.time-off .close'); p.click('.allday-cell[data-day="2026-12-16"]'); assert.deepStrictEqual([p.q('.first').value, p.q('.last').value, p.q('.type').value], ['2026-12-16', '2026-12-16', 'Vacation'], 'opened by a strip, with the types there already');
  assert.deepStrictEqual([...p.q('.ahead').children].map((e) => e.textContent), ['Next holidays, United States:', 'Dec 24  Winter Holiday', 'Dec 25  Christmas Day'], 'those still ahead');
  const l = page().opened({ lastType: 'Sick Time' }); assert.strictEqual(l.q('.type').value, 'Sick Time', 'the one used last');
});

test('holidays and weekends in the range are pointed out and not asked for', () => {
  const p = page().opened(); p.range(19, 27);
  assert.strictEqual(p.text('.count'), '3 days off: Winter Holiday (Dec 24) and Christmas Day (Dec 25) are holidays.');
  p.go(); assert.deepStrictEqual(p.of('timeOffReview')[0].request, { from: '2026-12-21', to: '2026-12-23', kind: 'Vacation', message: '', hours: null });
  const one = page().opened(); one.range(23, 24); assert.strictEqual(one.text('.count'), '1 day off: Winter Holiday (Dec 24) is a holiday.');
  const it = page().opened({ place: 'Italy' }); it.range(17, 18); assert.strictEqual(it.text('.count'), '2 days off. Dec 18 is Patron Saints (Rome only).', 'one that may not be his counts');
  const back = page().opened(); back.range(18, 17); back.go(); assert.deepStrictEqual([back.text('.time-off .form-error'), back.of('timeOffReview').length], ['It ends before it starts.', 0]);
  const none = page().opened(); none.range(24, 25); none.go(); assert.deepStrictEqual([none.text('.time-off .form-error'), none.of('timeOffReview').length], ['There is no working day in it.', 0]);
});

test('Review, then Submit with that very line; the boxes are off while it is out; a filed one closes the form', () => {
  const p = page().opened(); p.set('.message', 'Away', 'input'); p.go();
  assert.deepStrictEqual([p.text('.time-off .send'), p.q('.time-off .send').disabled, p.q('.off-fields').disabled], ['Asking Acme HR…', true, true]);
  const { n } = p.of('timeOffReview')[0]; p.send({ type: 'timeOffLine', n: n - 1, line: 'older' }); assert.strictEqual(p.q('.line'), null);
  p.send({ type: 'timeOffLine', n, line: 'You are requesting 1 day.', already: ['7: Vacation'] });
  assert.deepStrictEqual([p.text('.line'), p.text('.already'), p.text('.time-off .send'), p.shown('.change'), p.of('timeOffSubmit').length], ['You are requesting 1 day.', 'You already asked for: 7: Vacation', 'Submit', true, 0]);
  p.go(); p.go();
  const [s, ...more] = p.of('timeOffSubmit'); assert.deepStrictEqual([s.confirm, s.request.message, more.length], ['You are requesting 1 day.', 'Away', 0]);
  assert.deepStrictEqual(s.block, { zone: Intl.DateTimeFormat().resolvedOptions().timeZone });
  p.send({ type: 'timeOffFiled', n: s.n }); assert.deepStrictEqual([p.shown('.time-off'), p.saved().off], [false, undefined]);
});

test('Submit never takes the focus: a key meant for elsewhere must not file', () => {
  const p = page().opened(); const go = p.q('.time-off .send'); go.focus(); p.go(); assert.notStrictEqual(p.d.activeElement, go);
  p.send({ type: 'timeOffLine', n: p.of('timeOffReview')[0].n, line: 'x' }); assert.deepStrictEqual([go.textContent, p.d.activeElement === go], ['Submit', false]);
});

test('Change goes back to the boxes; a refusal says why and has to be reviewed again', () => {
  const p = page().opened(); p.go(); p.send({ type: 'timeOffLine', n: p.of('timeOffReview')[0].n, line: 'x' }); p.click('.change'); assert.deepStrictEqual([p.q('.off-fields').disabled, p.q('.line'), p.text('.time-off .send')], [false, null, 'Review']);
  p.go(); p.send({ type: 'timeOffLine', n: p.of('timeOffReview')[1].n, error: "can't be picked" }); assert.deepStrictEqual([p.text('.time-off .form-error'), p.text('.time-off .send')], ["can't be picked", 'Review']);
  p.go(); p.send({ type: 'timeOffLine', n: p.of('timeOffReview')[2].n, line: 'x' }); p.go(); p.send({ type: 'timeOffFiled', n: p.of('timeOffSubmit')[0].n, error: 'look first' });
  assert.deepStrictEqual([p.shown('.time-off'), p.text('.time-off .form-error'), p.text('.time-off .send'), p.of('timeOffSubmit').length], [true, 'look first', 'Review', 1]);
});

test('part of one day: hours in quarters, from the time he picks for Outlook', () => {
  const p = page().opened(); assert.strictEqual(p.shown('.off-hours'), false); p.set('.part', true); assert.deepStrictEqual([p.shown('.off-hours'), p.shown('.at'), p.text('.count')], [true, true, '4 hours off.']);
  for (const [v, ok] of [['0', false], ['8.25', false], ['2.1', false], ['', false], ['2.5', true]]) { const n = p.of('timeOffReview').length; p.set('.off-hours', v, 'input'); p.go(); assert.strictEqual(p.of('timeOffReview').length - n, ok ? 1 : 0, v); }
  assert.strictEqual(p.of('timeOffReview')[0].request.hours, 2.5);
  p.send({ type: 'timeOffLine', n: p.of('timeOffReview')[0].n, line: 'x' }); p.go(); const { block } = p.of('timeOffSubmit')[0];
  assert.deepStrictEqual([block.start, block.end], [T(17, 13), T(17, 15, 30)]);
  const late = page().opened(); late.set('.part', true); late.set('.at', '21:00'); late.go(); assert.match(late.text('.time-off .form-error'), /past the end of the day/); assert.strictEqual(late.d.activeElement, late.q('.at'));
  late.set('.in-outlook', false); assert.strictEqual(late.shown('.at'), false); late.go(); assert.strictEqual(late.of('timeOffReview').length, 1);
  const two = page().opened(); two.set('.part', true); two.range(17, 18); assert.deepStrictEqual([two.shown('.part'), two.shown('.at')], [false, false]); two.go(); assert.strictEqual(two.of('timeOffReview')[0].request.hours, null, 'a run is whole days');
});

test("the time is Outlook's alone: under its box, not beside the hours, and there only when it is used", () => {
  const p = page().opened(), under = p.q('.in-outlook').closest('.check').nextElementSibling; assert.strictEqual(p.shown('.at'), false, 'whole days');
  p.set('.part', true); assert.deepStrictEqual([p.shown('.at'), under.contains(p.q('.at')), under.textContent], [true, true, 'from']);
  assert.deepStrictEqual([p.text('.part-of'), p.all('.part-of input').length], ['hours', 1], 'the request has hours, and no time');
  p.set('.off-hours', '8', 'input'); assert.strictEqual(p.shown('.at'), false, '8 hours are the day'); p.set('.off-hours', '7.75', 'input'); assert.strictEqual(p.shown('.at'), true, 'a quarter less is not');
  p.set('.at', '21:00'); p.set('.off-hours', '8', 'input'); p.go(); assert.strictEqual(p.of('timeOffReview').length, 1, 'a time that is not used stops nothing');
  const c = page().opened({ canBlock: false }); c.set('.part', true); assert.deepStrictEqual([c.shown('.off-hours'), c.shown('.at'), c.q('.in-outlook').closest('.field').hidden], [true, false, true]);
  c.set('.at', '21:00'); c.go(); assert.strictEqual(c.of('timeOffReview').length, 1, 'nor does one he cannot see');
});

test('the Outlook box: ticked, not there for a sign-in that can\'t write, and unticked it asks for nothing', () => {
  const p = page().opened(); assert.deepStrictEqual([p.shown('.in-outlook'), p.q('.in-outlook').checked], [true, true]);
  const submit = (x) => { x.go(); x.send({ type: 'timeOffLine', n: x.of('timeOffReview')[0].n, line: 'x' }); x.go(); return x.of('timeOffSubmit')[0].block; };
  p.set('.in-outlook', false); assert.strictEqual(submit(p), null);
  const day = page().opened(); day.set('.part', true); day.set('.off-hours', '8', 'input'); assert.deepStrictEqual(Object.keys(submit(day)), ['zone'], '8 hours are the whole day there too');
  const c = page().opened({ canBlock: false }); assert.strictEqual(c.shown('.in-outlook'), false); assert.strictEqual(submit(c), null);
});

test('one form at a time, the other keeping its words; a reload brings the days off back, to review again', () => {
  const p = page().opened(); p.set('.message', 'Away', 'input'); p.click('.create'); assert.deepStrictEqual([p.shown('.title-in'), p.shown('.message')], [true, false]);
  p.click('.ask-off'); assert.deepStrictEqual([p.shown('.title-in'), p.shown('.message'), p.q('.message').value], [false, true, 'Away']);
  p.click('.create'); assert.deepStrictEqual([p.shown('.title-in'), p.shown('.message')], [true, false], 'open already, it comes back to the front'); p.click('.ask-off'); assert.strictEqual(p.shown('.message'), true);
  p.click(p.q('.col[data-day="2026-12-16"]')); assert.strictEqual(p.shown('.title-in'), true, 'a slot is for a meeting');
  const r = page({ saved: { view: 'week', start: '2026-12-14', off: p.saved().off } }); assert.strictEqual(r.of('timeOffTypes').length, 0); r.off(); r.off();
  assert.deepStrictEqual([r.shown('.message'), r.q('.message').value, r.of('timeOffTypes').length, r.text('.time-off .send')], [true, 'Away', 1, 'Review']);
  r.click('.time-off .close'); assert.deepStrictEqual([r.shown('.message'), r.saved().off], [false, undefined]);
});

test('a narrow tab gives the form the days\' place: the page says while one is open, either of them', () => {
  const p = page(), forming = () => p.d.body.classList.contains('forming'); p.off(); assert.strictEqual(forming(), false);
  p.click('.ask-off'); assert.strictEqual(forming(), true); p.click('.time-off .close'); assert.strictEqual(forming(), false);
  p.click('.create'); assert.strictEqual(forming(), true);
  p.send({ type: 'meetings', meetings: [], error: null, signedIn: true, create: 'outlook' }); assert.strictEqual(forming(), false, 'a form not shown gives the days back'); p.meetings();
  p.click('.new-meeting:not(.time-off) .close'); assert.strictEqual(forming(), false);
  const narrow = CSS.slice(CSS.indexOf('@media (max-width: 649px)'));
  assert.match(narrow, /\.forming \.views \{[^}]*visibility: hidden/); assert.match(narrow, /\.forming \.new-meeting \{[^}]*width: 100%/);
});

test('types that can\'t be read are said; a form with none can\'t be sent', () => {
  const p = page(); p.off(); p.click('.ask-off'); assert.match(p.text('.time-off'), /Asking Acme HR…/); p.send({ type: 'timeOffTypes', types: [], error: 'no network' });
  assert.match(p.text('.time-off'), /no network/); p.go(); assert.strictEqual(p.text('.time-off .form-error'), 'It needs a type.');
  p.click('.ask-off'); assert.strictEqual(p.of('timeOffTypes').length, 2, 'Time off again asks again');
  p.send({ type: 'timeOffTypes', types: [], error: 'signed out' }); p.off(); p.off({ connect: true }); p.off({ connect: true }); assert.strictEqual(p.of('timeOffTypes').length, 2);
  p.off(); assert.strictEqual(p.of('timeOffTypes').length, 3, 'signed in'); p.off(); assert.strictEqual(p.of('timeOffTypes').length, 3);
  p.send({ type: 'timeOffTypes', types: TYPES }); assert.strictEqual(p.q('.type').value, 'Vacation');
  p.click('.ask-off'); p.off({ connect: true }); p.off(); assert.strictEqual(p.of('timeOffTypes').length, 3, 'there already');
});

test("the card says days over two months, and a state of the program's own in its words, or no state when it gives none", () => {
  const other = { ...REQUEST, from: '2026-12-17', to: '2027-01-04', status: 'other' };
  const p = page(); p.off({ requests: [{ ...other, said: 'Returned' }] });
  p.over(p.day(17)[0]); assert.deepStrictEqual(p.all('.card-line').map((l) => l.textContent), ['Vacation', 'Dec 17 – Jan 4', 'Returned']);
  p.off({ requests: [other] }); assert.deepStrictEqual(p.all('.card-line').map((l) => l.textContent), ['Vacation', 'Dec 17 – Jan 4']);
});

test('by keyboard a day off is reached and read out, and its card comes with the focus and stays over a redraw', () => {
  const p = page(); p.off({ requests: [REQUEST] }); const e = p.day(18)[0]; assert.strictEqual(e.getAttribute('aria-label'), 'Vacation\nDec 18 – 21\nApproved');
  e.focus(); assert.deepStrictEqual([p.d.activeElement === e, p.q('.card').hidden], [true, false]);
  p.off({ requests: [REQUEST] }); assert.strictEqual(p.q('.card').hidden, false);
});

test("a location no longer listed stays picked, and what it lacks is said; with none picked, only the form's word to pick one", () => {
  const p = page(); p.off({ place: 'France' }); assert.deepStrictEqual([p.q('.place').value, p.text('.off-note')], ['France', 'No 2026 holidays for France published yet']);
  p.off({ place: '' }); p.click('.ask-off'); assert.deepStrictEqual([p.shown('.off-note'), p.text('.ahead')], [false, 'Pick your location above to see its holidays.']);
});

test("holidays that can't be read, with no document to open: said, and no button", () => {
  const p = page(); p.off({ holidays: [{ ...HOLIDAYS[0], problem: 'no table', link: false }] }); assert.deepStrictEqual([p.text('.off-note'), p.q('.off-note .document')], ["Couldn't read the 2026 holidays", null]);
});

test('what is left is never said as more than it is', () => {
  const p = page().opened(); p.send({ type: 'timeOffTypes', types: [{ name: 'Vacation', left: '2.97 days available' }] }); assert.strictEqual(p.q('.type').options[0].textContent, 'Vacation, 2.9 days left');
});

test('the count goes by what he changes: a weekend alone, another location, hours as he types them; 8 hours are a day', () => {
  const p = page().opened(); p.range(19, 20); assert.strictEqual(p.text('.count'), 'Only a weekend.');
  p.range(23, 24); p.set('.place', 'Italy'); assert.strictEqual(p.text('.count'), '2 days off.');
  p.range(17, 17); p.set('.part', true); p.set('.off-hours', '2', 'input'); assert.strictEqual(p.text('.count'), '2 hours off.');
  p.set('.off-hours', '8', 'input'); p.go(); assert.strictEqual(p.of('timeOffReview')[0].request.hours, null);
});

test("another first day takes the run along, picked or clicked, but not once it is under review; it can't be closed while it files", () => {
  const p = page().opened(), days = () => [p.q('.first').value, p.q('.last').value]; p.range(21, 23); p.set('.first', '2026-12-28'); assert.deepStrictEqual(days(), ['2026-12-28', '2026-12-30']);
  p.click('.allday-cell[data-day="2026-12-16"]'); assert.deepStrictEqual(days(), ['2026-12-16', '2026-12-18']);
  p.range(18, 17); p.go(); assert.strictEqual(p.text('.time-off .form-error'), 'It ends before it starts.'); p.click('.allday-cell[data-day="2026-12-15"]'); assert.deepStrictEqual([days(), p.text('.time-off .form-error')], [['2026-12-15', '2026-12-15'], ''], 'no run to take: the day clicked');
  p.set('.first', ''); p.click('.allday-cell[data-day="2026-12-16"]'); assert.deepStrictEqual(days(), ['2026-12-16', '2026-12-16'], 'nor with a day not typed'); p.range(16, 18);
  p.go(); p.send({ type: 'timeOffLine', n: p.of('timeOffReview')[0].n, line: 'x' }); p.click('.allday-cell[data-day="2026-12-14"]');
  p.go(); const { from, to } = p.of('timeOffSubmit')[0].request; assert.deepStrictEqual([from, to, p.q('.time-off .close').disabled], ['2026-12-16', '2026-12-18', true]);
});

test('the type he picked stays as newer ones come, and as it is reviewed; a read that fails leaves those there', () => {
  const p = page().opened(); p.set('.type', 'Jury Duty'); p.send({ type: 'timeOffTypes', types: TYPES }); assert.strictEqual(p.q('.type').value, 'Jury Duty');
  p.send({ type: 'timeOffTypes', types: [], error: 'no network' }); assert.strictEqual(p.q('.type').options.length, 3);
  p.go(); p.send({ type: 'timeOffLine', n: p.of('timeOffReview')[0].n, line: 'x' }); p.send({ type: 'timeOffTypes', types: [TYPES[2]] });
  p.go(); assert.strictEqual(p.of('timeOffSubmit')[0].request.kind, 'Jury Duty');
});

test("a click on a day's strip brings the form before New meeting's; it goes when the company names no program any more", () => {
  const p = page(); p.off(); p.click('.create'); p.click('.allday-cell[data-day="2026-12-16"]'); assert.deepStrictEqual([p.shown('.title-in'), p.shown('.message')], [false, true]);
  p.send({ type: 'timeOff', name: null }); assert.deepStrictEqual([p.shown('.message'), p.saved().off], [false, undefined]);
});

test('a reload brings back his words as far as typed, some hours of a day, and the box he unticked', () => {
  const p = page().opened(); p.set('.part', true); p.set('.in-outlook', false); p.set('.message', 'Aw', 'input'); assert.strictEqual(p.saved().off.message, 'Aw');
  const r = page({ saved: p.saved() }); r.off(); assert.deepStrictEqual([r.q('.part').checked, r.q('.in-outlook').checked, r.q('.message').value], [true, false, 'Aw']);
});

test("a request that wasn't approved stays on its day, struck out, and its card lets it go", () => {
  const p = page({ styled: true }); p.off({ requests: [{ ...REQUEST, from: '2026-12-18', to: '2026-12-18', status: 'refused' }] }); const [e] = p.day(18);
  assert.deepStrictEqual([e.textContent, e.classList.contains('refused'), e.classList.contains('waiting'), p.w.getComputedStyle(e).textDecoration], ['Time off, not approved', true, false, 'line-through']);
  p.over(e); assert.deepStrictEqual(p.all('.card-line').map((l) => l.textContent), ['Vacation', 'Dec 18', 'Not approved: rejected, or cancelled in Acme HR']);
  assert.deepStrictEqual(p.all('.card button').map((b) => [b.textContent, b.title]), [['Dismiss', 'Take it off the calendar']]);
  p.click('.card button'); assert.deepStrictEqual([p.of('timeOffDrop'), p.of('timeOffCancel'), p.q('.card').hidden], [[{ type: 'timeOffDrop', id: '7' }], [], true]);
  p.off({ requests: [{ ...REQUEST, from: '2026-12-18', to: '2026-12-18' }] }); p.over(p.day(18)[0]); assert.deepStrictEqual(p.all('.card button').map((b) => b.textContent), ['Cancel request'], 'an approved one can only be cancelled');
});

// in a window whose person is at another computer, the company's own page stands for the form (note 314)
test("the company's own page: Time off opens it, with no form here and no day to click for one", () => {
  const p = page(), word = p.q('.ask-off'), how = () => [word.textContent, word.title, word.getAttribute('aria-expanded'), p.q('.week-view').classList.contains('offs'), p.shown('.allday-row')];
  p.off({ page: true }); assert.deepStrictEqual(how(), ['Time off', 'Opens Acme HR in your browser', null, false, false]);
  p.click('.create'); p.set('.place', 'Italy'); assert.ok(card(p)); p.click(word); assert.strictEqual(card(p), null, 'the card of a location just picked gives way'); p.click('.allday-cell[data-day="2026-12-18"]');
  assert.deepStrictEqual([p.of('timeOffPage'), p.shown('.time-off'), p.shown('.title-in'), p.of('timeOffTypes')], [[{ type: 'timeOffPage' }], false, true, []], "New meeting's form stays in front");
  p.off({ page: false }); assert.deepStrictEqual(how(), ['Time off', '', 'false', true, true], 'at this computer');
  p.click(word); assert.deepStrictEqual([p.of('timeOffPage').length, p.shown('.time-off')], [1, true]);
});

test("the company's own page: days off and holidays show as ever, and a card opens it where a request would be cancelled", () => {
  const day = (id, d, more) => ({ ...REQUEST, id, from: `2026-12-${d}`, to: `2026-12-${d}`, ...more }), p = page();
  p.off({ page: true, place: 'Italy', requests: [day('7', 17), day('8', 16), day('9', 15, { status: 'refused' })] });
  assert.deepStrictEqual([15, 16, 17, 18].map((d) => p.day(d).map((e) => e.textContent)), [['Time off, not approved'], ['Time off'], ['Time off'], ['Patron Saints (Rome only)']]);
  const buttons = (d) => { p.over(p.day(d)[0]); return p.all('.card button').map((b) => b.textContent); };
  assert.deepStrictEqual([15, 16, 18, 17].map(buttons), [['Dismiss'], [], [], ['Open Acme HR']], 'none for one that is over');
  p.click('.card button'); assert.deepStrictEqual([p.of('timeOffPage').length, p.of('timeOffCancel'), p.of('openMeeting'), p.q('.card').hidden], [1, [], [], true]);
  p.off({ page: true, requests: [day('7', 17)], cancelling: ['7'] }); assert.deepStrictEqual(buttons(17), [], 'one being cancelled in another window');
});

test("the company's own page: a form that a reload brought back goes", () => {
  const p = page({ saved: page().opened().saved() }); assert.strictEqual(p.saved().off.from, '2026-12-17');
  p.off({ page: true }); assert.deepStrictEqual([p.shown('.time-off'), p.saved().off, p.of('timeOffTypes'), p.d.body.classList.contains('forming')], [false, undefined, [], false]);
});

test('sent to a day, the tab shows its week, or its month when that is what he looks at', () => {
  const p = page(); p.send({ type: 'goTo', day: '2026-12-30' }); assert.deepStrictEqual([p.of('show').at(-1), p.text('.range')], [{ type: 'show', view: 'week', start: '2026-12-27' }, 'Dec 27, 2026 – Jan 2, 2027']);
  p.click('.month'); p.send({ type: 'goTo', day: '2027-02-03' }); assert.deepStrictEqual(p.of('show').at(-1), { type: 'show', view: 'month', start: '2027-02-01' });
  const n = p.of('show').length; p.send({ type: 'goTo', day: 'soon' }); assert.strictEqual(p.of('show').length, n);
});
