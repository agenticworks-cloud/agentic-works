'use strict';
// Days off and holidays in the Calendar tab (note 314), run in jsdom with the page's own scripts and a fake
// acquireVsCodeApi. Thursday, December 17, 2026 at 10:15, on the machine's clocks; a made-up company.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const { JSDOM } = require('jsdom');

const SCRIPTS = ['bell.js', 'keptPage.js', 'newMeeting.js', 'timeOff.js', 'calendar.js'].map((f) => fs.readFileSync(path.join(__dirname, '..', 'media', f), 'utf8'));
const T = (day, h = 0, m = 0) => new Date(2026, 11, day, h, m).getTime();
const h = (day, name, note = '') => ({ day, name, note });
const HOLIDAYS = [{ year: 2026, problem: '', link: true, locations: [
  { name: 'United States', note: '', days: [h('2026-12-25', 'Christmas Day'), h('2026-12-24', 'Winter Holiday'), h('2026-07-03', 'Independence Day')] },
  { name: 'Italy', note: 'Lazio', days: [h('2026-12-19', 'Saturday Fair'), h('2026-12-18', 'Patron Saints', 'Rome only')] }] }];
const REQUEST = { id: '7', type: 'Vacation', from: '2026-12-18', to: '2026-12-21', status: 'approved', said: '', hours: null };
const TYPES = [{ name: 'Sick Time', left: '0 days available' }, { name: 'Jury Duty', left: 'Track only' }, { name: 'Vacation', left: '18.834 days available' }];

function page(o = {}) {
  const dom = new JSDOM('<!doctype html><body data-kind="chirp.calendar" data-tab="Calendar" data-here="w1"></body>', { runScripts: 'outside-only' });
  const w = dom.window, d = w.document, posted = []; let saved = o.saved;
  w.acquireVsCodeApi = () => ({ postMessage: (m) => posted.push(JSON.parse(JSON.stringify(m))), getState: () => saved, setState: (s) => { saved = JSON.parse(JSON.stringify(s)); } });
  w.Date.now = () => T(17, 10, 15); w.setInterval = () => 0;
  for (const s of SCRIPTS) w.eval(s);
  const p = { w, d, posted, saved: () => saved, q: (s) => d.querySelector(s), all: (s) => [...d.querySelectorAll(s)] };
  p.send = (data) => w.dispatchEvent(new w.MessageEvent('message', { data }));
  p.click = (t) => (typeof t === 'string' ? p.q(t) : t).dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  p.over = (t) => t.dispatchEvent(new w.MouseEvent('mouseover', { bubbles: true }));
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

test('holidays of the location picked, on their own day in the week, a weekend added for one', () => {
  const p = page(); p.off({ place: '' }); assert.deepStrictEqual([p.shown('.allday-row'), p.all('[data-off]').length, p.all('.allday-cell').length], [true, 0, 5]);
  assert.deepStrictEqual([...p.q('.place').options].map((o) => o.textContent), ['No holidays', 'Italy', 'United States']);
  p.set('.place', 'Italy'); assert.deepStrictEqual(p.of('timeOffPlace'), [{ type: 'timeOffPlace', place: 'Italy' }]);
  assert.deepStrictEqual([p.day(18).map((e) => e.textContent), p.day(19).map((e) => e.textContent), p.all('.allday-cell').length], [['Patron Saints (Rome only)'], ['Saturday Fair'], 6]);
  p.over(p.day(18)[0]); assert.deepStrictEqual(p.all('.card-line').map((l) => l.textContent), ['Patron Saints', 'Dec 18', 'Rome only', 'Holiday, Italy (Lazio)']);
  assert.strictEqual(p.all('.card button').length, 0);
});

test('his days off: not on the weekend or holiday inside a run; waiting ones told apart; the card cancels one still ahead', () => {
  const p = page(); p.off({ requests: [REQUEST, { ...REQUEST, id: '8', from: '2026-12-17', to: '2026-12-17', status: 'pending', hours: 4 }, { ...REQUEST, id: '9', from: '2026-12-16', to: '2026-12-16' }] });
  assert.deepStrictEqual([16, 17, 18, 19].map((x) => p.day(x).map((e) => e.textContent)), [['Time off'], ['Time off, 4 hours (waiting)'], ['Time off'], []]);
  assert.deepStrictEqual([p.day(17)[0].classList.contains('waiting'), p.day(18)[0].classList.contains('waiting')], [true, false]);
  p.over(p.day(17)[0]); assert.deepStrictEqual(p.all('.card-line').map((l) => l.textContent), ['Vacation', 'Dec 17, 4 hours', 'Waiting for approval']);
  p.click('.cancel-off'); assert.deepStrictEqual([p.of('timeOffCancel'), p.q('.card').hidden], [[{ type: 'timeOffCancel', id: '8' }], true]);
  p.over(p.day(18)[0]); assert.deepStrictEqual(p.all('.card-line').map((l) => l.textContent), ['Vacation', 'Dec 18 – 21', 'Approved']); assert.ok(p.q('.cancel-off'));
  p.over(p.day(16)[0]); assert.strictEqual(p.q('.cancel-off'), null, 'over');
  p.off({ requests: [REQUEST], cancelling: ['7'] }); p.over(p.day(18)[0]); assert.deepStrictEqual([p.all('.card-line').at(-1).textContent, p.q('.cancel-off')], ['Cancelling…', null]);
  p.off({ requests: [{ ...REQUEST, to: '2026-12-25' }] }); p.click('.next'); assert.deepStrictEqual([23, 24, 25].map((x) => p.day(x).map((e) => e.textContent)), [['Time off'], ['Winter Holiday'], ['Christmas Day']]);
});

test('the month: before the meetings, counted among the lines that fit; a click on one opens its card, not the week', () => {
  const p = page(); const m = (i) => ({ id: `m${i}`, title: `M${i}`, start: T(18, 9 + i), end: T(18, 10 + i), allDay: false, response: 'accepted' });
  p.meetings([m(1), m(2), m(3)]); p.off({ requests: [REQUEST] }); p.click('button.month');
  const cell = p.q('.mday[data-day="2026-12-18"]'); assert.deepStrictEqual([...cell.children].slice(1).map((e) => e.textContent), ['Time off', '10:00 M1', '+2 more']);
  p.click(cell.querySelector('[data-off]')); assert.deepStrictEqual([p.shown('.month-view'), p.q('.card').hidden], [true, false]);
  assert.strictEqual(p.q('.mday[data-day="2026-12-25"] .holiday').textContent, 'Christmas Day');
});

test('the bar: Connect while signed out, what it is doing, and what is not there for the years shown', () => {
  const p = page(); p.off({ connect: true, holidays: [] }); assert.deepStrictEqual([p.shown('.connect'), p.text('.connect'), p.shown('.place')], [true, 'Connect Acme HR', false]);
  p.click('.connect'); assert.strictEqual(p.of('timeOffConnect').length, 1);
  p.off({ connect: true, busy: 'Signing in to Acme HR…' }); assert.deepStrictEqual([p.shown('.connect'), p.text('.off-note')], [false, 'Signing in to Acme HR…']);
  p.off({ note: 'no network' }); assert.strictEqual(p.text('.off-note'), 'no network');
  p.off(); assert.strictEqual(p.shown('.off-note'), false);
  p.click('.next'); p.click('.next'); assert.strictEqual(p.text('.off-note'), 'No 2027 holidays for United States published yet', 'the week of December 28 touches it');
  p.off({ holidays: [...HOLIDAYS, { ...HOLIDAYS[0], year: 2027, problem: 'no table' }] }); assert.deepStrictEqual([p.text('.off-note'), p.q('.off-note').title], ["Couldn't read the 2027 holidays ↗", 'no table']);
  p.click('.off-note .document'); assert.deepStrictEqual(p.of('holidayDocument'), [{ type: 'holidayDocument', year: 2027 }]);
  p.click('button.month'); assert.strictEqual(p.shown('.off-note'), false, 'December alone');
});

test('the form opens on today, or the day whose strip he clicks, with the first type he has any of', () => {
  const p = page().opened(); assert.deepStrictEqual([p.q('.first').value, p.q('.last').value, p.text('.count'), p.q('.type').value], ['2026-12-17', '2026-12-17', '1 day off.', 'Vacation']);
  assert.deepStrictEqual([...p.q('.type').options].map((o) => o.textContent), ['Sick Time, 0 days left', 'Jury Duty, Track only', 'Vacation, 18.8 days left']);
  p.click('.allday-cell[data-day="2026-12-18"]'); assert.strictEqual(p.q('.first').value, '2026-12-18');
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
  const late = page().opened(); late.set('.part', true); late.set('.at', '21:00'); late.go(); assert.match(late.text('.time-off .form-error'), /past the end of the day/);
  late.set('.in-outlook', false); assert.strictEqual(late.shown('.at'), false); late.go(); assert.strictEqual(late.of('timeOffReview').length, 1);
  const two = page().opened(); two.set('.part', true); two.range(17, 18); assert.strictEqual(two.shown('.part'), false); two.go(); assert.strictEqual(two.of('timeOffReview')[0].request.hours, null, 'a run is whole days');
});

test('the Outlook box: ticked, not there for a sign-in that can\'t write, and unticked it asks for nothing', () => {
  const p = page().opened(); assert.deepStrictEqual([p.shown('.in-outlook'), p.q('.in-outlook').checked], [true, true]);
  const submit = (x) => { x.go(); x.send({ type: 'timeOffLine', n: x.of('timeOffReview')[0].n, line: 'x' }); x.go(); return x.of('timeOffSubmit')[0].block; };
  p.set('.in-outlook', false); assert.strictEqual(submit(p), null);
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
  const css = fs.readFileSync(path.join(__dirname, '..', 'media', 'calendar.css'), 'utf8'), narrow = css.slice(css.indexOf('@media (max-width: 649px)'));
  assert.match(narrow, /\.forming \.views \{[^}]*visibility: hidden/); assert.match(narrow, /\.forming \.new-meeting \{[^}]*width: 100%/);
});

test('types that can\'t be read are said; a form with none can\'t be sent', () => {
  const p = page(); p.off(); p.click('.ask-off'); assert.match(p.text('.time-off'), /Asking Acme HR…/); p.send({ type: 'timeOffTypes', types: [], error: 'no network' });
  assert.match(p.text('.time-off'), /no network/); p.go(); assert.strictEqual(p.text('.time-off .form-error'), 'It needs a type.');
  p.click('.ask-off'); assert.strictEqual(p.of('timeOffTypes').length, 2, 'Time off again asks again');
  p.send({ type: 'timeOffTypes', types: [], error: 'signed out' }); p.off({ connect: true }); assert.strictEqual(p.of('timeOffTypes').length, 2);
  p.off(); assert.strictEqual(p.of('timeOffTypes').length, 3, 'signed in'); p.off(); assert.strictEqual(p.of('timeOffTypes').length, 3);
  p.send({ type: 'timeOffTypes', types: TYPES }); assert.strictEqual(p.q('.type').value, 'Vacation');
});

test("the card says days over two months, and a state of the program's own in its words", () => {
  const p = page(); p.off({ requests: [{ ...REQUEST, from: '2026-12-17', to: '2027-01-04', status: 'other', said: 'Returned' }] });
  p.over(p.day(17)[0]); assert.deepStrictEqual(p.all('.card-line').map((l) => l.textContent), ['Vacation', 'Dec 17 – Jan 4', 'Returned']);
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
