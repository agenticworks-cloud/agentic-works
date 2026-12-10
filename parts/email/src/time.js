'use strict';
// Times as the view shows them, in the machine's own zone.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const two = (n) => String(n).padStart(2, '0');

/** '14:01'. */
function clock(when) {
  const d = new Date(when);
  return `${two(d.getHours())}:${two(d.getMinutes())}`;
}

const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** '14:01' on the day of `now`, else 'Dec 5, 14:01'. */
function dayClock(when, now) {
  const d = new Date(when);
  return sameDay(d, new Date(now)) ? clock(d) : `${MONTHS[d.getMonth()]} ${d.getDate()}, ${clock(d)}`;
}

/** 'Dec 5 14:01', as a copied thread gives the time. */
function copyTime(when) {
  const d = new Date(when);
  return `${MONTHS[d.getMonth()]} ${d.getDate()} ${clock(d)}`;
}

module.exports = { clock, dayClock, copyTime };
