'use strict';
// Runs a check again and again: never two at once, four times slower while the window is not focused, and backing off
// when Microsoft throttles (429), fails (any 5xx), does not answer in time (nor the sign-in with a token) or the network
// is down: Retry-After when given, else 5 s doubling to 5 min (note 117, "Checking").
const UNFOCUSED_FACTOR = 4;
const BACKOFF_START_MS = 5000;
const BACKOFF_MAX_MS = 300000;
const THROTTLE_NOTE = 'retrying';

const realTimers = { set: (fn, ms) => setTimeout(fn, ms), clear: (id) => clearTimeout(id) };

// Told apart by name: each part has its own copies of the error classes.
const backsOff = (e) => !!e && (e.status === 429 || e.name === 'Offline' || e.name === 'GraphTimeout' || e.name === 'TokenTimeout' ||
  (e.name === 'GraphError' && e.status >= 500 && e.status < 600));

function createPoller({ run, everyMs, isFocused, onThrottle = () => {}, onError = () => {}, timers = realTimers }) {
  let timer = null, running = false, stopped = true, backoff = 0, throttled = false;

  function schedule(ms) { if (!stopped) timer = timers.set(tick, ms); }

  async function tick() {
    timer = null;
    if (running || stopped) return;
    running = true;
    let wait = everyMs * (isFocused() ? 1 : UNFOCUSED_FACTOR);
    try {
      await run();
      backoff = 0;
      if (throttled) { throttled = false; onThrottle(null); }
    } catch (e) {
      if (backsOff(e)) {
        backoff = backoff ? Math.min(backoff * 2, BACKOFF_MAX_MS) : BACKOFF_START_MS;
        wait = e.retryAfterMs != null ? e.retryAfterMs : backoff;
        if (!throttled) { throttled = true; onThrottle(THROTTLE_NOTE); }
      } else onError(e);
    } finally { running = false; }
    schedule(wait);
  }

  return {
    start() { if (!stopped) return; stopped = false; tick(); },
    stop() { stopped = true; if (timer !== null) { timers.clear(timer); timer = null; } },
    /** Run now, unless a run is in flight. */
    kick() { if (stopped || running) return; if (timer !== null) { timers.clear(timer); timer = null; } tick(); },
  };
}

module.exports = { createPoller, UNFOCUSED_FACTOR, BACKOFF_START_MS, BACKOFF_MAX_MS, THROTTLE_NOTE };
