'use strict';
// The Calendar tab's form for a new meeting (note 313, "A new meeting"), run in jsdom with the page's own scripts and a
// fake acquireVsCodeApi. Times are the machine's; made-up rooms and people.
const test = require('node:test'); const assert = require('node:assert');
const fs = require('fs'); const path = require('path');
const { JSDOM } = require('jsdom');

const SCRIPTS = ['../src/jiraLinks.js', 'bell.js', 'keptPage.js', 'newMeeting.js', 'timeOff.js', 'calendar.js'].map((f) => fs.readFileSync(path.join(__dirname, '..', 'media', f), 'utf8'));
const T = (day, h = 0, m = 0, month = 11) => new Date(2026, month, day, h, m).getTime();
const ROOMS = [{ name: 'Room-2 Elm', mail: 'elm@example.com' }, { name: 'Room-1 Oak', mail: 'oak@example.com' }, { name: 'Room-3 Fir', mail: 'fir@example.com' }];
const BEN = { name: 'Ben Doe', mail: 'ben@example.com' };

/** The page, on Thursday, December 17, 2026 at 10:15, or at o.now. o.saved: what a reload kept; o.create: what the host says. */
function page(o = {}) {
  const dom = new JSDOM('<!doctype html><body data-kind="chirp.calendar" data-tab="Calendar" data-here="w1"></body>', { runScripts: 'outside-only' });
  const w = dom.window, d = w.document, posted = []; let saved = o.saved;
  w.acquireVsCodeApi = () => ({ postMessage: (m) => posted.push(JSON.parse(JSON.stringify(m))), getState: () => saved, setState: (s) => { saved = JSON.parse(JSON.stringify(s)); } });
  w.Date.now = () => o.now || T(17, 10, 15); w.setInterval = () => 0;
  let later = []; w.setTimeout = (fn, ms) => { const t = { fn, ms }; later.push(t); return t; }; w.clearTimeout = (t) => { later = later.filter((x) => x !== t); };
  for (const s of SCRIPTS) w.eval(s);
  const p = { w, d, posted, saved: () => saved, q: (s) => d.querySelector(s), all: (s) => [...d.querySelectorAll(s)] };
  p.send = (data) => w.dispatchEvent(new w.MessageEvent('message', { data }));
  p.flush = () => { const run = later; later = []; for (const t of run) t.fn(); };
  p.click = (t, at = {}) => t.dispatchEvent(new w.MouseEvent('click', { bubbles: true, ...at }));
  p.key = (t, key) => t.dispatchEvent(new w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  p.type = (sel, v) => { const i = p.q(sel); i.focus(); i.value = v; i.dispatchEvent(new w.Event('input', { bubbles: true })); };
  p.set = (sel, v) => { const i = p.q(sel); i.value = v; i.dispatchEvent(new w.Event('change', { bubbles: true })); };
  p.of = (type) => posted.filter((m) => m.type === type);
  p.meetings = (list = [], more = {}) => p.send({ type: 'meetings', meetings: list, error: null, signedIn: true, create: o.create === undefined ? 'here' : o.create, ...more });
  p.busy = (states) => { p.flush(); p.send({ type: 'busy', n: p.of('busy').at(-1).n, states }); };
  p.rows = (list) => p.all(`#list-${list} .row`).map((r) => [r.querySelector('.text').textContent, (r.querySelector('.note') || {}).textContent || '', r.classList.contains('off')]);
  p.times = () => [p.q('.times .date').value, p.q('.from').value, p.q('.to').value];
  p.wrong = () => p.q('.form-error').textContent;
  p.meetings();
  return p;
}
/** The form open, its rooms there. */
function opened(o) { const p = page(o); p.click(p.q('.create')); p.send({ type: 'rooms', rooms: ROOMS, prefix: 'Room-' }); return p; }
const slot = (p, day, y) => p.click(p.q(`.col[data-day="2026-12-${day}"]`), { clientY: y });

test('New meeting shows only once the host says how; the form opens at the next half hour, on the title', () => {
  const p = page({ create: null }); assert.strictEqual(p.q('.create').hidden, true);
  slot(p, 16, 480); assert.strictEqual(p.q('.new-meeting').hidden, true, 'nor does a slot make one');
  p.meetings([], { create: 'here' }); assert.strictEqual(p.q('.create').hidden, false);
  p.click(p.q('.create'));
  assert.deepStrictEqual([p.q('.new-meeting').hidden, p.times(), p.d.activeElement === p.q('.title-in'), p.q('.online').checked, p.q('.send').textContent], [false, ['2026-12-17', '10:30', '11:00'], true, true, 'Save']);
  assert.strictEqual(p.of('rooms').length, 1);
  p.meetings([], { create: null }); assert.ok(p.q('.new-meeting').classList.contains('away'), 'access gone: out of the way');
  assert.strictEqual(p.all('.draft').length, 0, 'in the week too');
});

test("a sign-in that can't create: Outlook's form, by the button only", () => {
  const p = page({ create: 'outlook' }); slot(p, 16, 480); p.click(p.q('.create'));
  assert.deepStrictEqual([p.of('newInOutlook'), p.q('.new-meeting').hidden, p.of('rooms')], [[{ type: 'newInOutlook', start: T(17, 10, 30), end: T(17, 11) }], true, []]);
  assert.match(p.q('.create').title, /^In Outlook on the web/, 'and the button says so');
});

test('in another week or month the button starts at 9 AM of its first weekday', () => {
  const p = page(); p.click(p.q('.next')); p.click(p.q('.create')); assert.deepStrictEqual([p.times(), p.saved().start, p.all('.draft').length], [['2026-12-21', '09:00', '09:30'], '2026-12-20', 1], 'Monday, not the Sunday the week begins with; and that week stays');
  const first = (start) => { const x = page({ saved: { view: 'month', start } }); x.click(x.q('.create')); return x.times(); };
  assert.deepStrictEqual(['2027-05-01', '2027-08-01', '2027-01-01', '2027-02-01'].map(first), ['2027-05-03', '2027-08-02', '2027-01-01', '2027-02-01'].map((day) => [day, '09:00', '09:30']), 'the 1st a Saturday, a Sunday, a Friday, a Monday');
  const m = page(); m.click(m.q('button.month')); m.click(m.q('.create')); assert.deepStrictEqual(m.times(), ['2026-12-17', '10:30', '11:00'], 'the month that holds today');
  const o = page(); o.click(o.q('.prev')); o.click(o.q('.create')); assert.deepStrictEqual([o.times(), o.saved().start, o.all('.draft').length], [['2026-12-17', '10:30', '11:00'], '2026-12-13', 1], 'a week that is over: this one');
});

test('on a Sunday, the first day of its week, and on the 1st of a month it starts at the next half hour, as on any day', () => {
  const on = (day, view) => { const p = page({ now: T(day, 10, 15) }); p.click(p.q(`button.${view}`)); p.click(p.q('.create')); return p.times(); };
  assert.deepStrictEqual([on(20, 'week'), on(1, 'month')], [['2026-12-20', '10:30', '11:00'], ['2026-12-01', '10:30', '11:00']]);
  const p = page({ now: T(20, 10, 15), saved: { view: 'week', start: '2026-12-13' } }); p.click(p.q('.create'));
  assert.deepStrictEqual([p.times(), p.saved().start, p.all('.draft').length], [['2026-12-20', '10:30', '11:00'], '2026-12-20', 1], 'the week that ended yesterday is over: this one');
});

test('a slot clicked opens the form there, on the half hour; clicked again, the meeting moves, as long as it was', () => {
  const p = page(); slot(p, 16, 14 * 48 + 30);
  assert.deepStrictEqual(p.times(), ['2026-12-16', '14:30', '15:00']);
  p.set('.to', '15:45'); p.type('.title-in', 'Plan'); slot(p, 18, 9 * 48 + 5);
  assert.deepStrictEqual([p.times(), p.q('.title-in').value], [['2026-12-18', '09:00', '10:15'], 'Plan']);
  const b = p.q('.col[data-day="2026-12-18"] .block.draft');
  assert.deepStrictEqual([b.textContent, b.style.top, b.style.height, p.all('.draft').length], ['Plan', '432px', '60px', 1], 'and the week shows it');
  slot(p, 18, 5000); assert.deepStrictEqual(p.times(), ['2026-12-18', '23:30', '23:59'], 'no further than its day');
  slot(p, 18, -20); assert.strictEqual(p.times()[1], '00:00');
  p.set('.to', '00:05'); assert.strictEqual(p.q('.block.draft').style.height, '12px', 'a short one is drawn as a quarter of an hour');
  p.q('.col[data-day="2026-12-18"]').getBoundingClientRect = () => ({ top: -300 }); slot(p, 18, 132); assert.strictEqual(p.times()[1], '09:00', "from the top of its day, which the week's scroll takes above the window");
});

test('another day: the meeting goes to it, and who is free is asked again', () => {
  const p = opened(); p.busy(Object.fromEntries(ROOMS.map((r) => [r.mail, 'free']))); const n = p.of('busy').length;
  p.set('.times .date', '2026-12-18'); p.flush();
  assert.deepStrictEqual([p.of('busy').length, p.of('busy').at(-1).start, p.of('busy').at(-1).mails.length], [n + 1, T(18, 10, 30), 3]);
  assert.strictEqual(p.all('.col[data-day="2026-12-18"] .draft').length, 1);
  p.type('.title-in', 'Plan'); p.click(p.q('.send')); assert.strictEqual(p.of('send')[0].meeting.start, T(18, 10, 30));
});

test('a meeting clicked is still opened, and New meeting again keeps what is there', () => {
  const p = opened(); p.meetings([{ id: 'x', title: 'X', start: T(16, 9), end: T(16, 10), allDay: false, response: 'accepted' }]);
  p.click(p.q('[data-meeting="x"]')); assert.deepStrictEqual([p.of('openMeeting').length, p.times()], [1, ['2026-12-17', '10:30', '11:00']]);
  p.set('.from', '13:00'); p.click(p.q('.create')); assert.deepStrictEqual(p.times(), ['2026-12-17', '13:00', '13:30'], 'the end moved with the start');
});

test('rooms: free ones first, then those unknown, then the taken, which can\'t be picked; the setting\'s prefix isn\'t shown', () => {
  const p = opened(); p.q('.where').focus();
  assert.deepStrictEqual(p.rows('where'), [['2 Elm', 'checking…', false], ['1 Oak', 'checking…', false], ['3 Fir', 'checking…', false]]);
  p.busy({ 'elm@example.com': 'busy', 'oak@example.com': 'unknown', 'fir@example.com': 'free' });
  assert.deepStrictEqual(p.rows('where'), [['3 Fir', 'free', false], ['1 Oak', "can't tell", false], ['2 Elm', 'busy', true]]);
  p.click(p.all('#list-where .row')[2]); assert.strictEqual(p.all('.chip').length, 0, 'taken');
  p.type('.where', 'oa'); assert.deepStrictEqual(p.rows('where').map((r) => r[0]), ['1 Oak']);
  p.click(p.q('#list-where .row')); assert.deepStrictEqual([p.q('.chip span').textContent, p.q('.where').closest('.picker').hidden, p.q('.send').textContent], ['1 Oak', true, 'Send']);
  const n = p.of('busy').length; p.flush(); assert.strictEqual(p.of('busy').length, n, 'the time is the same: nothing to ask again');
  p.set('.from', '12:00'); p.flush(); assert.deepStrictEqual(p.of('busy').at(-1).mails, ['oak@example.com', 'elm@example.com', 'fir@example.com'], 'another time: all of them, the one picked first');
  p.click(p.q('.chip .remove')); assert.strictEqual(p.q('.where').closest('.picker').hidden, false);
});

test('a list: a press on a row leaves the cursor in the box, so its click picks; it closes when he goes on; the arrows pass over a taken room', () => {
  const p = opened(), where = p.q('.where'), list = p.q('#list-where'); where.focus(); p.busy({ 'elm@example.com': 'busy', 'oak@example.com': 'free', 'fir@example.com': 'free' });
  const press = new p.w.MouseEvent('mousedown', { bubbles: true, cancelable: true }); p.q('#list-where .row').dispatchEvent(press); assert.strictEqual(press.defaultPrevented, true);
  p.q('.title-in').focus(); assert.strictEqual(list.hidden, true); where.focus(); assert.strictEqual(list.hidden, false);
  for (let i = 0; i < 3; i++) p.key(where, 'ArrowDown');   // past the second, round to the first
  p.key(where, 'Enter'); assert.strictEqual(p.q('.chip span').textContent, '1 Oak');
});

test('the rooms come while he is in their box: the list opens', () => {
  const p = page(); p.click(p.q('.create')); p.q('.where').focus(); assert.deepStrictEqual(p.rows('where'), []);
  p.send({ type: 'rooms', rooms: ROOMS, prefix: 'Room-' }); assert.deepStrictEqual([p.rows('where').length, p.q('#list-where').hidden], [3, false]);
});

test('an answer that comes in leaves the list under the mouse as it is, until the mouse goes; typing never waits', () => {
  const p = opened(), over = (type) => p.q('#list-where').dispatchEvent(new p.w.MouseEvent(type)), names = () => p.rows('where').map((r) => r[0]);
  p.q('.where').focus(); over('mouseenter'); p.busy({ 'elm@example.com': 'busy' });
  assert.deepStrictEqual(names(), ['2 Elm', '1 Oak', '3 Fir']); p.type('.where', 'r'); assert.deepStrictEqual(names(), ['1 Oak', '3 Fir', '2 Elm']);
  p.send({ type: 'busy', n: p.of('busy').at(-1).n, states: { 'fir@example.com': 'free' } }); assert.strictEqual(names()[0], '1 Oak');
  over('mouseleave'); assert.deepStrictEqual(names(), ['3 Fir', '1 Oak', '2 Elm']);
});

test('the first 20 rooms are asked about, the rest once he looks; one question for quick changes', () => {
  const p = page(); p.click(p.q('.create')); p.send({ type: 'rooms', rooms: Array.from({ length: 30 }, (_, i) => ({ name: 'Room-' + i, mail: `r${i}@example.com` })), prefix: 'Room-' });
  p.set('.from', '11:00'); p.set('.from', '11:30'); p.flush();
  assert.deepStrictEqual([p.of('busy').length, p.of('busy')[0].mails.length, p.of('busy')[0].start, p.of('busy')[0].end], [1, 20, T(17, 11, 30), T(17, 12)]);
  p.q('.where').focus(); p.flush(); assert.strictEqual(p.of('busy').at(-1).mails.length, 30);
  p.set('.to', '11:32'); const n = p.of('busy').length; p.flush(); assert.strictEqual(p.of('busy').length, n, 'under 5 minutes Microsoft can\'t say');
});

test('the rooms are asked about once they come; a title typed meanwhile drops no answer', () => {
  const p = page(); p.click(p.q('.create')); p.flush(); assert.strictEqual(p.of('busy').length, 0); p.send({ type: 'rooms', rooms: ROOMS, prefix: 'Room-' }); p.flush();
  const [{ n }] = p.of('busy'); p.type('.title-in', 'Plan'); p.send({ type: 'busy', n, states: { 'elm@example.com': 'busy' } }); p.q('.where').focus(); assert.deepStrictEqual(p.rows('where')[2], ['2 Elm', 'busy', true]);
});

test('an answer for the time before is dropped', () => {
  const p = opened(); p.flush(); const n = p.of('busy').at(-1).n; p.set('.from', '12:00'); p.send({ type: 'busy', n, states: { 'elm@example.com': 'busy' } });
  p.q('.where').focus(); assert.deepStrictEqual(p.rows('where')[0], ['2 Elm', 'checking…', false]);
});

test('no rooms to pick from: no field; none found, or not read: it says so', () => {
  const p = page(); p.click(p.q('.create')); const f = p.q('.where').closest('.field');
  assert.deepStrictEqual([f.hidden, f.querySelector('.hint').textContent], [false, 'Reading the rooms…']);
  p.send({ type: 'rooms', rooms: null }); assert.strictEqual(f.hidden, true);
  p.send({ type: 'rooms', rooms: [], prefix: 'Room-' }); assert.deepStrictEqual([f.hidden, f.querySelector('.hint').textContent], [false, 'No room\'s name starts with “Room-”.']);
  p.send({ type: 'rooms', rooms: [], prefix: 'Room-', error: "Couldn't read the rooms." }); assert.strictEqual(f.querySelector('.hint').textContent, "Couldn't read the rooms.");
  p.click(p.q('.close')); p.click(p.q('.create')); assert.strictEqual(p.of('rooms').length, 2, 'asked again with the next form');
});

test('people: found as he types, by the keys or a click; an address typed whole; the busy one marked', () => {
  const p = opened(); p.type('.who', 'b'); p.flush(); assert.strictEqual(p.of('findPeople').length, 0);
  p.type('.who', 'be'); p.flush(); assert.deepStrictEqual(p.of('findPeople'), [{ type: 'findPeople', query: 'be' }]);
  p.type('.who', 'ben'); p.type('.who', 'be'); p.flush(); assert.strictEqual(p.of('findPeople').length, 2, 'typed on: asked once');
  p.q('.title-in').focus(); p.send({ type: 'people', query: 'be', people: [BEN] }); assert.deepStrictEqual(p.rows('who'), [], 'he has gone on'); p.q('.who').focus();
  p.send({ type: 'people', query: 'old', people: [BEN] }); assert.deepStrictEqual(p.rows('who'), []);
  p.send({ type: 'people', query: 'be', people: [BEN, { name: 'Bea Roe', mail: 'bea@example.com' }] });
  p.key(p.q('.who'), 'ArrowDown'); p.key(p.q('.who'), 'ArrowDown'); p.key(p.q('.who'), 'ArrowDown'); p.key(p.q('.who'), 'ArrowUp'); p.key(p.q('.who'), 'ArrowUp');
  p.key(p.q('.who'), 'Enter'); assert.deepStrictEqual([p.all('.chip').map((c) => c.title), p.q('.who').value], [['ben@example.com'], '']);
  p.type('.who', 'cy@example.org'); p.key(p.q('.who'), 'Enter'); p.type('.who', 'BEN@example.com'); p.key(p.q('.who'), ','); assert.strictEqual(p.all('.chip').length, 2, 'each once');
  p.busy({ 'ben@example.com': 'out', 'cy@example.org': 'unknown' });
  p.click(p.q('.online')); p.type('.where', 'oak'); p.click(p.q('#list-where .row')); p.flush(); assert.deepStrictEqual(p.of('busy').at(-1).mails.filter((m) => !m.includes('elm')), ['oak@example.com', 'fir@example.com'], 'those not known yet'); p.click(p.all('.chip .remove')[2]);
  assert.deepStrictEqual(p.all('.chip').map((c) => [c.classList.contains('taken'), (c.querySelector('.note') || {}).textContent]), [[true, 'out of office'], [false, undefined]]);
  p.key(p.q('.who'), 'Backspace'); assert.strictEqual(p.all('.chip').length, 1);
  p.type('.who', 'be'); p.flush(); p.send({ type: 'people', query: 'be', people: [BEN, { name: 'Bea Roe', mail: 'bea@example.com' }] });
  assert.deepStrictEqual(p.rows('who').map((r) => r[0]), ['Bea Roe'], 'not one already there'); p.key(p.q('.who'), 'Escape'); assert.strictEqual(p.q('#list-who').hidden, true);
});

test('Send says what is missing, and sends nothing until it is right', () => {
  const p = opened(), tries = () => { p.click(p.q('.send')); return p.wrong(); };
  assert.strictEqual(tries(), 'It needs a title.'); p.type('.title-in', 'Plan'); assert.strictEqual(p.wrong(), '');
  p.set('.to', '10:00'); assert.strictEqual(tries(), 'It ends before it starts.'); assert.strictEqual(p.d.activeElement, p.q('.to'), 'the cursor goes where it is wrong'); p.set('.to', ''); assert.strictEqual(tries(), 'It needs a day, a start and an end.');
  p.set('.from', '09:00'); p.set('.to', '10:00'); assert.strictEqual(tries(), 'That time has passed.');
  p.set('.from', '13:00'); p.type('.who', 'ben'); assert.match(tries(), /^“ben” isn't added/); p.type('.who', '');
  p.type('.where', 'attic'); assert.match(tries(), /^“attic” isn't a room/); p.type('.where', 'elm'); p.click(p.q('#list-where .row'));
  p.busy({ 'elm@example.com': 'busy' }); assert.strictEqual(tries(), '2 Elm is taken at that time: pick another room or time.');
  assert.strictEqual(p.of('send').length, 0);
});

test('Send: everyone who was added and not taken off again, and no Teams link when it is off', () => {
  const p = opened(), add = (mail, key) => { p.type('.who', mail); p.key(p.q('.who'), key); };
  add('ann@example.com', 'Enter'); assert.strictEqual(p.q('.send').textContent, 'Send', 'with people and no room too');
  add('ben@example.com', ';'); add('cy@example.org', ','); p.click(p.q('.chip .remove')); p.click(p.q('.online'));
  p.type('.title-in', 'Plan'); p.click(p.q('.send'));
  const [{ meeting }] = p.of('send'); assert.deepStrictEqual([meeting.people.map((x) => x.mail), meeting.online], [['ben@example.com', 'cy@example.org'], false]);
});

test('Send: all of it goes, an address still in the box too; off while it is sent; closed once it is', () => {
  const p = opened(); p.type('.title-in', 'Plan'); p.type('.where', 'elm'); p.click(p.q('#list-where .row')); p.type('.who', 'cy@example.org'); p.click(p.q('.send'));
  const [{ meeting }] = p.of('send'), key = meeting.key;
  assert.deepStrictEqual({ ...meeting, key: '' }, { title: 'Plan', start: T(17, 10, 30), end: T(17, 11), zone: Intl.DateTimeFormat().resolvedOptions().timeZone, people: [{ name: 'cy@example.org', mail: 'cy@example.org' }], room: ROOMS[0], online: true, key: '' });
  assert.ok(key.length > 10); assert.deepStrictEqual([p.q('.new-meeting').disabled, p.q('.send').textContent], [true, 'Sending…']);
  slot(p, 18, 480); assert.strictEqual(p.times()[0], '2026-12-17', 'nor does it move meanwhile');
  p.send({ type: 'sent', key, error: 'No answer' }); assert.deepStrictEqual([p.q('.new-meeting').disabled, p.wrong()], [false, 'No answer']);
  p.click(p.q('.send')); assert.strictEqual(p.of('send')[1].meeting.key, key, 'as it was: the same key, so it is not made twice');
  p.send({ type: 'sent', key, error: 'No answer' }); p.type('.title-in', 'Plan 2'); p.click(p.q('.send')); assert.notStrictEqual(p.of('send')[2].meeting.key, key, 'changed: another meeting');
  p.send({ type: 'sent', key, error: null }); assert.strictEqual(p.q('.new-meeting').hidden, false, "an older one's answer");
  p.send({ type: 'sent', key: p.of('send')[2].meeting.key, error: null }); assert.deepStrictEqual([p.q('.new-meeting').hidden, p.all('.draft').length, 'draft' in p.saved()], [true, 0, false]);
  p.click(p.q('.create')); assert.deepStrictEqual([p.q('.title-in').value, p.all('.chip').length], ['', 0], 'the next one is empty');
});

test('a reload brings it back as it was, and asks who is free again; a kept form that is broken is left out', () => {
  const p = opened(); p.type('.title-in', 'Plan'); p.type('.who', 'cy@example.org'); p.key(p.q('.who'), 'Enter'); p.click(p.q('.online')); p.set('.online', 'on');
  const kept = p.saved(); assert.deepStrictEqual([kept.view, kept.start, kept.draft.title, kept.draft.online], ['week', '2026-12-13', 'Plan', false]);
  p.click(p.q('.next')); assert.strictEqual(p.saved().draft.title, 'Plan', 'through another week too');
  const r = page({ saved: kept });
  assert.deepStrictEqual([r.q('.new-meeting').hidden, r.q('.title-in').value, r.times(), r.all('.chip').length, r.q('.online').checked, r.of('rooms').length], [false, 'Plan', ['2026-12-17', '10:30', '11:00'], 1, false, 1]);
  r.flush(); assert.deepStrictEqual(r.of('busy').at(-1).mails, ['cy@example.org']);
  r.meetings(); assert.strictEqual(r.of('rooms').length, 1, 'once'); assert.strictEqual(page({ saved: kept, create: null }).of('rooms').length, 0, 'not without access');
  const b = page({ saved: { ...kept, draft: { ...kept.draft, people: [{ name: 7 }] } } }); assert.strictEqual(b.q('.new-meeting').hidden, true);
});

test("× closes it, unsent, and a card says what a room answered", () => {
  const p = opened(); p.type('.title-in', 'Plan'); p.click(p.q('.close')); assert.deepStrictEqual([p.q('.new-meeting').hidden, p.of('send').length, 'draft' in p.saved()], [true, 0, false]);
  const rooms = [{ name: 'Room-1 Oak', answer: 'waiting' }, { name: 'Room-2 Elm', answer: 'declined' }, { name: 'Room-3 Fir', answer: 'accepted' }];
  p.meetings([{ id: 'x', title: 'X', start: T(18, 9), end: T(18, 10), allDay: false, response: 'organizer', rooms }]);
  p.q('[data-meeting="x"]').dispatchEvent(new p.w.MouseEvent('mouseover', { bubbles: true }));
  const lines = p.all('.card-line').map((l) => l.textContent); assert.deepStrictEqual(lines.slice(-2), ['Waiting for Room-1 Oak', 'Room-2 Elm declined']);
});
