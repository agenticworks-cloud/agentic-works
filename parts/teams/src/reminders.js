'use strict';
// Which meeting reminders are due, from the meetings, the clock and what was answered (note 313). Pure: no vscode, no I/O.

/** How long before a meeting's start its "soon" reminder shows. */
const LEAD_MS = 5 * 60000;
/** How long a snooze lasts. */
const SNOOZE_MS = 5 * 60000;

/** The answer recorded for `m`'s current start, else undefined (an answer for another start doesn't count). */
function answerOf(m, state) {
  const a = state.answers.get(m.id);
  return a && a.start === m.start ? a : undefined;
}

/**
 * The reminder `m` is due for at `now`, or null. `snoozed`: a meeting snoozed now gives the reminder it will have
 * when the snooze ends, marked snoozed, instead of null.
 */
function reminderFor(m, now, state, snoozed = false) {
  if (m.allDay || now >= m.end) return null;
  if (state.silenced.has(m.id) || (m.seriesId && state.silencedSeries.has(m.seriesId))) return null;
  const a = answerOf(m, state);
  if (a && (a.joined || a.dismissed)) return null;
  let kind; let key; let later = false;
  if (now >= m.start) {
    if (a && a.snoozedUntil > now) { if (!snoozed) return null; later = true; }
    kind = 'now'; key = `${m.id}@${m.start}:now:${(a && a.snoozes) || 0}`;
  } else if (now >= m.start - LEAD_MS) {
    kind = 'soon'; key = `${m.id}@${m.start}:soon`;
  } else return null;
  const r = { key, id: m.id, kind, title: m.title, place: m.place, start: m.start, end: m.end, joinable: !!m.joinUrl };
  if (later) r.snoozed = true;
  return r;
}

/** The reminders due at `now` (ms), in meeting order. */
function dueReminders(meetings, now, state) {
  return meetings.map((m) => reminderFor(m, now, state)).filter(Boolean);
}

/**
 * The meetings still waiting on him at `now`: due (within 5 minutes or started, not ended), not joined, dismissed or
 * silenced, snoozed or not. A snoozed one comes with the key it will have when the snooze ends, marked snoozed.
 */
function pendingReminders(meetings, now, state) {
  return meetings.map((m) => reminderFor(m, now, state, true)).filter(Boolean);
}

/** The badge's share: the meetings pending, snoozed ones included (the badge stays until joined, dismissed or ended). */
function pendingCount(meetings, now, state) {
  return pendingReminders(meetings, now, state).length;
}

/** 'on', 'off' (this meeting silenced) or 'seriesOff' (its series silenced). */
function bellOf(m, state) {
  if (m.seriesId && state.silencedSeries.has(m.seriesId)) return 'seriesOff';
  return state.silenced.has(m.id) ? 'off' : 'on';
}

module.exports = { LEAD_MS, SNOOZE_MS, dueReminders, pendingReminders, pendingCount, bellOf };
