'use strict';
// Time off in the Calendar tab (note 314): his days off and the company's holidays, asking for days off and taking a
// request back. All of it comes from the company's own program, which Agentic Works offers as the service `timeOff`
// ({ name, ask(question) }); with none there is nothing here. The one thing written to Microsoft is his own "Out of
// office" entry, when he left its box ticked. No vscode here.
const { wallClock } = require('./newMeeting');

const PLACE_KEY = 'chirp.timeOff.place', DAYS_KEY = 'chirp.timeOff.days', BLOCKS_KEY = 'chirp.timeOff.blocks', TYPE_KEY = 'chirp.timeOff.type';
const LOOK_MS = 30 * 60000;    // how old what is shown gets before it is read again, with the tab in view
const SETTLE_MS = 10 * 60000;  // a request filed this lately isn't taken for gone when a list lacks it
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const e = encodeURIComponent;

const str = (x) => typeof x === 'string';
const list = (x) => (Array.isArray(x) ? x : []);
const pad2 = (n) => String(n).padStart(2, '0');
const isoOf = (t) => { const x = new Date(t); return `${x.getFullYear()}-${pad2(x.getMonth() + 1)}-${pad2(x.getDate())}`; };
const inWords = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const dayAfter = (iso, n = 1) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10), dayBefore = (iso) => dayAfter(iso, -1);

/** The program's answers, each taken only as far as it is well formed. */
const requestsIn = (a) => list(a.requests).filter((r) => r && str(r.id) && DAY.test(r.from) && DAY.test(r.to) && r.from <= r.to)
  .map((r) => ({ id: r.id, type: str(r.type) ? r.type : 'Time off', from: r.from, to: r.to, status: r.status === 'pending' || r.status === 'approved' ? r.status : 'other', said: str(r.said) ? r.said : '', hours: Number(r.hours) > 0 ? Number(r.hours) : null }));
const holidaysIn = (a) => list(a.holidays).filter((y) => y && Number.isInteger(y.year)).map((y) => ({ year: y.year, url: /^https:\/\//.test(y.url) ? y.url : '', problem: str(y.problem) ? y.problem : '',
  locations: list(y.locations).filter((l) => l && str(l.name)).map((l) => ({ name: l.name, note: str(l.note) ? l.note : '', days: list(l.days).filter((x) => x && DAY.test(x.day) && str(x.name)).map((x) => ({ day: x.day, name: x.name, note: str(x.note) ? x.note : '' })) })) }));
const typesIn = (a) => list(a.types).filter((t) => t && str(t.name) && t.name).map((t) => ({ name: t.name, left: str(t.left) ? t.left : '' }));

/** What the form asks for, as the program takes it, or null. */
function questionIn(m) {
  if (!m || !DAY.test(m.from) || !DAY.test(m.to) || m.to < m.from || !str(m.kind) || !m.kind) return null;
  const q = { from: m.from, to: m.to, type: m.kind };
  if (m.hours !== null && m.hours !== undefined) { if (!(Number(m.hours) > 0) || m.from !== m.to) return null; q.hours = String(Number(m.hours)); }
  if (str(m.message) && m.message.trim()) q.message = m.message.trim();
  return q;
}

/** His own "Out of office" entry for those days, or for the hours from `start` to `end` (ms). It invites no one and says
 *  nothing of what the days off are. Asked for twice for one request, Graph makes one. */
async function block(g, { id, from, to, start, end, zone }) {
  const timed = Number.isFinite(start) && Number.isFinite(end) && end > start;
  const body = (z) => ({
    subject: 'Out of office', showAs: 'oof', isReminderOn: false, isAllDay: !timed, transactionId: `time-off-${id}`,
    start: { dateTime: timed ? wallClock(start, z) : `${from}T00:00:00`, timeZone: z },
    end: { dateTime: timed ? wallClock(end, z) : `${dayAfter(to)}T00:00:00`, timeZone: z },
  });
  let first;
  try { wallClock(0, zone); first = body(zone); } catch (_) { first = body('UTC'); }   // a zone this computer doesn't know
  // no answer: it may be made all the same, so it is sent once more, and looked for when that says it is there already
  const add = async (b) => { try { return await g.post('/me/events', b); } catch (err) { if (err && err.status && err.status < 500) throw err; return g.post('/me/events', b); } };
  try {
    return await add(first).catch((err) => {
      if (!(err && err.status === 400 && err.code === 'TimeZoneNotSupportedException')) throw err;
      return add(body('UTC'));
    });
  } catch (err) {
    if (!(err && err.status === 409)) throw err;
    const found = await g.get(`/me/calendarView?startDateTime=${dayBefore(from)}T00:00:00Z&endDateTime=${dayAfter(to, 2)}T00:00:00Z&$select=id,transactionId&$top=200`);
    const mine = list(found && found.value).find((x) => x && x.transactionId === `time-off-${id}`);
    if (!mine) throw err;
    return mine;
  }
}

/**
 * @param o.program()     { name, ask(question) }, or undefined: the company names none
 * @param o.state         a memento: the location picked, the days off last read, his entries in Outlook
 * @param o.graph         graph.js's, for the entry in Outlook
 * @param o.canBlock()    this sign-in can write to his calendar
 * @param o.me()          the id of the Microsoft account signed in, once it is known: an entry is in one account's calendar
 * @param o.ask(text, detail, yes)  a question over everything; whether he chose `yes`
 * @param o.offer(text, button)     a notice with a button; whether he chose it
 * @param o.info(text), o.warn(text), o.openOutside(url)
 * @param o.changed()     his calendar in Outlook changed: read it again
 */
function createTimeOff({ program, state, graph: g, canBlock, me = () => null, ask, offer, info, warn, openOutside, changed, now = Date.now, log = () => {} }) {
  let post = null;             // to the tab's page, once it has said it is there
  let holidays = [], connect = false, note = '', busy = '', types = null, looked = 0, looking = null;
  let requests = requestsIn({ requests: state.get(DAYS_KEY) });
  const cancelling = new Set();
  const blocks = () => { const b = state.get(BLOCKS_KEY); return b && typeof b === 'object' ? b : {}; };
  const setBlock = (id, b) => { const all = { ...blocks() }; if (b) all[id] = b; else delete all[id]; return state.update(BLOCKS_KEY, all); };
  const elsewhere = (b) => !!b.who && b.who !== me();   // in another account's calendar, or that isn't known yet
  const say = (m) => { if (post) post(m); };

  function send() {
    const p = program();
    say(!p ? { type: 'timeOff', name: null } : { type: 'timeOff', name: p.name, place: state.get(PLACE_KEY) || '', holidays: holidays.map(({ url, ...y }) => ({ ...y, link: !!url })),
      requests, cancelling: [...cancelling], connect, note, busy, canBlock: canBlock(), lastType: state.get(TYPE_KEY) || '' });
  }

  /** One question; what a refusal says of the sign-in is taken here, and the rest is the caller's. */
  async function question(q) {
    const p = program();
    if (!p) return { ok: false, error: 'There is nowhere to ask.' };
    const a = await p.ask(q);
    if (a.ok) { if (q.ask !== 'kept') connect = false; } else if (a.signIn) connect = true;
    return a.ok ? a : { ...a, error: str(a.error) && a.error ? a.error : `${p.name} didn't answer.` };
  }

  async function readRequests() {
    const a = await question({ ask: 'list' });
    if (!a.ok) { note = a.signIn ? '' : `Couldn't refresh your days off: ${a.error}`; return false; }
    note = ''; requests = requestsIn(a);
    await state.update(DAYS_KEY, requests);
    missing().catch(log);
    return true;
  }

  /** What is kept on this computer at once, then what the program reads: his days off, and holidays not looked for today. */
  async function read(all) {
    const k = await question({ ask: 'kept' });
    if (k.ok) { holidays = holidaysIn(k); connect = k.signedIn === false; }
    if (!k.ok) note = k.error;
    if (!k.ok || connect) return;
    busy = 'Refreshing days off…'; send();
    const got = await readRequests();
    if (got && (k.fresh !== true || (all && holidays.some((y) => y.problem)))) {
      busy = 'Looking for holidays…'; send();
      const h = await question({ ask: 'holidays' });
      if (h.ok) holidays = holidaysIn(h); else if (!h.signIn) note = `Couldn't look for new holidays: ${h.error}`;
    }
  }
  /** Reads when it is time, or when he asks (`all`); one read at a time. */
  function look(all = false) {
    if (!program() || (!all && now() - looked < LOOK_MS)) return looking || Promise.resolve();
    if (looking) return looking;
    looked = now();
    looking = read(all).catch((err) => { log(err); }).then(() => { looking = null; busy = ''; send(); });
    return looking;
  }

  /** An entry of his in Outlook whose request is gone without him cancelling it here: rejected, or cancelled elsewhere. */
  async function missing() {
    const today = isoOf(now());
    for (const [id, b] of Object.entries(blocks())) {
      if (requests.some((r) => r.id === id) || now() - b.at < SETTLE_MS || elsewhere(b)) continue;
      await setBlock(id, null);   // asked about once
      if (b.to < today) continue;
      if (await offer(`Your request for ${b.from === b.to ? inWords(b.from) : `${inWords(b.from)} to ${inWords(b.to)}`} was rejected or cancelled, and Outlook still shows you as out of office then.`, 'Remove from Outlook')) await unblock(b);
    }
  }
  async function unblock(b) {
    if (elsewhere(b)) return warn('The “Out of office” entry is in the Outlook of the account you filed it with: delete it there.');
    try { await g.del(`/me/events/${e(b.event)}`); } catch (err) {
      if (!(err && err.status === 404)) { log(err); return warn('The “Out of office” entry is still in Outlook: delete it there.'); }
    }
    changed();
  }

  async function review(m) {
    const q = questionIn(m.request);
    const a = q ? await question({ ask: 'request', ...q }) : { ok: false, error: "That can't be asked for as it is." };
    if (a.ok && !(str(a.line) && a.line)) Object.assign(a, { ok: false, error: `${program().name} didn't say what would be requested.` });
    if (a.signIn) send();
    say({ type: 'timeOffLine', n: m.n, ...(a.ok ? { line: a.line, already: list(a.already).filter(str) } : { error: a.error }) });
  }

  async function submit(m) {
    const q = questionIn(m.request), who = me();
    const a = q && str(m.confirm) && m.confirm ? await question({ ask: 'request', ...q, confirm: m.confirm }) : { ok: false, error: "That can't be filed as it is." };
    if (!a.ok) {
      say({ type: 'timeOffFiled', n: m.n, error: a.error });
      if (!a.signIn) await readRequests(); // it may be there all the same
      return send();
    }
    say({ type: 'timeOffFiled', n: m.n });
    const id = str(a.id) ? a.id : '';
    if (id) requests = [...requests.filter((r) => r.id !== id), { id, type: q.type, from: q.from, to: q.to, status: 'pending', said: '', hours: q.hours ? Number(q.hours) : null }];
    send();
    info(str(a.done) && a.done ? a.done : 'Filed.');
    await state.update(TYPE_KEY, q.type);
    if (m.block) {
      try {
        if (!id || !canBlock() || me() !== who) throw new Error('no entry: the request has no id, or the sign-in changed');
        const made = await block(g, { id, from: q.from, to: q.to, start: q.hours ? m.block.start : undefined, end: q.hours ? m.block.end : undefined, zone: String(m.block.zone || 'UTC') });
        if (made && made.id) await setBlock(id, { event: made.id, who, from: q.from, to: q.to, allDay: !q.hours, at: now() });
        changed();
      } catch (err) { log(err); warn("Your request is filed, but “Out of office” may not be in Outlook: look there, and add it if it isn't."); }
    }
    await readRequests(); send();
  }

  /** Taken back only after his yes to the program's own line, over everything. */
  async function cancel(id) {
    const r = requests.find((x) => x.id === id);
    if (!r || cancelling.has(id)) return;
    cancelling.add(id); send();
    try {
      const q = { ask: 'cancel', id, from: r.from, to: r.to }, a = await question(q);
      if (!a.ok || !str(a.line) || !a.line) return void warn(a.error || `${program().name} didn't say what would be cancelled.`);
      if (!await ask('Cancel this request?', a.line, 'Yes, Cancel It')) return;
      const done = await question({ ...q, confirm: a.line });
      if (!done.ok) { warn(done.error); if (!done.signIn) await readRequests(); return; }
      requests = requests.filter((x) => x.id !== id);
      const b = blocks()[id];
      if (b) { await setBlock(id, null); await unblock(b); }
      info(str(done.done) && done.done ? done.done : 'Cancelled.');
      await readRequests();
    } finally { cancelling.delete(id); send(); }
  }

  async function signIn() {
    if (busy) return;
    busy = `Signing in to ${program().name}…`; send();
    const a = await question({ ask: 'signIn' });
    busy = '';
    if (!a.ok) { if (!a.closed) warn(a.error); connect = true; return send(); }
    await look(true);
  }

  async function sendTypes() {
    if (types) say({ type: 'timeOffTypes', types, more: true });
    const a = await question({ ask: 'types' });
    if (a.ok) types = typesIn(a);
    if (a.signIn) send();
    say({ type: 'timeOffTypes', ...(a.ok ? { types } : { types: types || [], error: a.error }) });
  }

  const RUN = {
    timeOffTypes: sendTypes, timeOffReview: review, timeOffSubmit: submit, timeOffCancel: (m) => cancel(String(m.id)), timeOffConnect: signIn,
    timeOffPlace: async (m) => { await state.update(PLACE_KEY, str(m.place) ? m.place : ''); send(); },
    holidayDocument: (m) => { const y = holidays.find((x) => x.year === m.year); return y && y.url ? openOutside(y.url) : undefined; },
  };

  return {
    /** The tab's page is there: what is known now. */
    attach(to) { post = to; send(); },
    detach() { post = null; },
    look, send,
    /** A message of the page's; false: not one of these. */
    receive(m) { return Object.hasOwn(RUN, m.type) ? (program() ? RUN[m.type](m) : undefined) : false; },
    /** One of his own entries that the day off it stands for is drawn in place of. */
    covers: (eventId) => Object.entries(blocks()).some(([id, b]) => b.event === eventId && b.allDay && requests.some((r) => r.id === id)),
    /** One of his own entries, which needs no reminder. */
    isBlock: (eventId) => Object.values(blocks()).some((b) => b.event === eventId),
  };
}

module.exports = { createTimeOff, block, questionIn, requestsIn, holidaysIn, LOOK_MS };
