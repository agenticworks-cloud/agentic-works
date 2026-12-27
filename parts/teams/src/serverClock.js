'use strict';
// What time it is at a site (Microsoft Graph, Jira), going by the Date header of its answers. Its messages and changes carry
// its own times, and a computer's clock can be minutes off: what is compared with those times, or says from when on to read,
// is taken from here (notes 310, 320 and 621). One file, copied byte for byte into the Jira and Email parts (edit
// parts/teams/src, then copy); test/serverClock.test.js checks the copies are the same.
const SECOND = 1000;   // a Date header says whole seconds

function createServerClock({ now = Date.now } = {}) {
  let ahead = 0;   // how far this computer's clock is ahead of the site's, in ms
  return {
    /** This computer's time until an answer contradicts it. From then on the site's: never later, and a little early. */
    now: () => now() - ahead,
    /**
     * An answer is in. The site dated it somewhere between the request and now, so an `ahead` that fits both is kept: a
     * clock that is right is left alone, however long the answer took.
     * @param date     its Date header
     * @param askedAt  this computer's time as it was asked for
     */
    heard(date, askedAt) {
      const at = Date.parse(date), most = now() - at;
      if (ahead > most || ahead < askedAt - at - SECOND) ahead = most;
    },
  };
}

module.exports = { createServerClock };
