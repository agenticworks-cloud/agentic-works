'use strict';
// Days as `YYYY-MM-DD`, for time off (note 314).
const pad2 = (n) => String(n).padStart(2, '0');
/** The local day of a time. */
const isoOf = (t) => { const x = new Date(t); return `${x.getFullYear()}-${pad2(x.getMonth() + 1)}-${pad2(x.getDate())}`; };
/** 'Dec 30' */
const inWords = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

module.exports = { isoOf, inWords };
