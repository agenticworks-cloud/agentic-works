'use strict';
// People's status for the dot on their photo (note 331). Two ways to learn it, the first the sign-in allows: Microsoft's
// presence, what the Teams client shows; else their calendars' free/busy, which says only busy and out of office.
const PRESENCE_MAX = 650;                  // ids in one request, Microsoft's limit
const AT_ONCE = 20;                        // addresses in one getSchedule, as for a new meeting (newMeeting.js)
const CALENDAR_MOST = 200;                 // people whose calendars are asked for: the first of the list
const STEP_MS = 5 * 60000;                 // getSchedule's shortest step
const AHEAD_MS = 2 * 3600000;              // how far ahead it is asked: a meeting then starts by the clock
const CALENDAR_EVERY_MS = 10 * 60000;
const KEEP_MS = 15 * 60000;                // presence not read again for so long shows no more
const GUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;   // any other id, and Microsoft refuses the whole request

// Microsoft's page puts some of these under `availability`, its answers put them under `activity`: either may say them
const EXACT = { InACall: ['busy', 'In a call'], InAConferenceCall: ['busy', 'In a call'], InAMeeting: ['busy', 'In a meeting'],
  Presenting: ['dnd', 'Presenting'], Focusing: ['dnd', 'Focusing'] };
const PLAIN = { Available: ['available', 'Available'], AvailableIdle: ['available', 'Available'], Busy: ['busy', 'Busy'], BusyIdle: ['busy', 'Busy'],
  DoNotDisturb: ['dnd', 'Do not disturb'], Away: ['away', 'Away'], BeRightBack: ['away', 'Be right back'], Offline: ['offline', 'Offline'] };
const pick = (from, key) => (Object.hasOwn(from, key) ? from[key] : null);

/** A presence of Microsoft's as { kind, text }: 'available' | 'busy' | 'dnd' | 'away' | 'offline' | 'out'; null when it says nothing. */
function fromPresence(p) {
  if (!p) return null;
  const s = pick(EXACT, p.activity) || pick(EXACT, p.availability) || pick(PLAIN, p.availability);
  const out = p.activity === 'OutOfOffice' || !!(p.outOfOfficeSettings && p.outOfOfficeSettings.isOutOfOffice);
  if (out && (!s || s[0] === 'offline' || s[0] === 'away')) return { kind: 'out', text: 'Out of office' };
  return s && { kind: s[0], text: out ? `${s[1]}, out of office` : s[1] };
}

/** One step of a calendar's free/busy as { kind, text }; null for free and tentative, which don't say whether he is there. */
function fromView(c) {
  return c === '2' ? { kind: 'busy', text: 'Busy (from the calendar)' } : c === '3' ? { kind: 'out', text: 'Out of office (from the calendar)' } : null;
}

/**
 * @param o.ways     () => the ways the sign-in allows, best first: 'presence', 'calendar'
 * @param o.people   () => [{ id, mail }], whom to ask about; a mail may be missing
 * @param o.key      () => what a refusal holds for: the token
 * @param o.changed  () => what of() says has changed
 */
function createStatus({ g, now = Date.now, ways, people, key = () => null, changed = () => {}, log = () => {} }) {
  let way = null, gen = 0, said = '{}';
  let presence = new Map(), readAt = 0;    // user id: { kind, text }
  const calendars = new Map();             // address, lower case: { from, at, view }
  const refused = new Map();               // way: the key it was refused for

  const lower = (mail) => String(mail || '').toLowerCase();
  function statusOf(p) {
    if (way === 'presence') return now() - readAt < KEEP_MS && presence.get(p.id);
    const c = way === 'calendar' && calendars.get(lower(p.mail));
    return c ? fromView(c.view[Math.floor((now() - c.from) / STEP_MS)]) : null;
  }
  /** Everybody's now, by user id; who has none isn't in it. */
  const all = () => Object.fromEntries(people().map((p) => [p.id, statusOf(p)]).filter(([, s]) => s));
  const of = (id) => all()[id] || null;
  function tell() {
    const next = JSON.stringify(all());
    if (next !== said) { said = next; changed(); }
  }

  async function readPresence(alive) {
    const ids = [...new Set(people().map((p) => p.id))].filter((x) => GUID.test(x)), next = new Map();
    for (let i = 0; i < ids.length; i += PRESENCE_MAX) {
      const r = await g.post('/communications/getPresencesByUserId', { ids: ids.slice(i, i + PRESENCE_MAX) });
      if (!alive()) return;
      for (const p of (r && r.value) || []) next.set(p.id, fromPresence(p));
    }
    presence = next; readAt = now();
  }

  async function readCalendars(alive) {
    const mails = [...new Set(people().map((p) => lower(p.mail)).filter(Boolean))].slice(0, CALENDAR_MOST);
    const due = mails.filter((m) => !calendars.has(m) || now() - calendars.get(m).at >= CALENDAR_EVERY_MS);
    const time = (ms) => ({ dateTime: new Date(ms).toISOString().slice(0, 19), timeZone: 'UTC' });
    for (let i = 0; i < due.length; i += AT_ONCE) {
      const at = now(), from = Math.floor(at / STEP_MS) * STEP_MS, some = due.slice(i, i + AT_ONCE);
      const r = await g.post('/me/calendar/getSchedule', { schedules: some, startTime: time(from), endTime: time(from + AHEAD_MS), availabilityViewInterval: STEP_MS / 60000 });
      if (!alive()) return;
      const by = new Map(((r && r.value) || []).map((x) => [lower(x.scheduleId), x]));
      for (const m of some) { const x = by.get(m); calendars.set(m, { from, at, view: (x && !x.error && x.availabilityView) || '' }); }
    }
  }

  /** One reading, by the first way not refused; a refusal goes on to the next. Any other failure is thrown, for the poller. */
  async function run() {
    const g0 = gen, alive = () => g0 === gen;
    try {
      for (;;) {
        const k = key();
        const w = way = ways().find((x) => !refused.has(x) || refused.get(x) !== k);   // w: this run's, if another begins
        if (!w) return;
        try { await (w === 'presence' ? readPresence(alive) : readCalendars(alive)); return; } catch (e) {
          if (!alive()) return;
          if (e.status !== 403) throw e;
          log(e); refused.set(w, k);
        }
      }
    } finally { tell(); }
  }

  /** Signed out, or another account: everything known goes, and what is on its way is not kept. */
  function clear() { gen++; presence = new Map(); calendars.clear(); refused.clear(); tell(); }

  return { run, of, all, clear };
}

module.exports = { createStatus, fromPresence, fromView, AT_ONCE, KEEP_MS, CALENDAR_EVERY_MS };
