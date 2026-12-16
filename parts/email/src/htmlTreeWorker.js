'use strict';
// An email's tree (htmlTree's treeOf), made in a worker, off the host's thread. parse5 has costly steps of its own: one
// tag with thousands of attributes holds it for a second or more in one step, which no limit of the tree's sees. So the
// host's thread never waits on it, and a tree still being made at its deadline is stopped: the email shows as text
// (note 117).

const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');

const SERVE = 'htmlTree';    // what this file is started with, as the worker
const DEADLINE_MS = 2000;    // a tree still being made this long after it was asked for is stopped
const HEAP_MB = 256;         // the most the worker's heap may grow to: past it, the worker stops and the tree failed

if (!isMainThread && workerData === SERVE) {
  const { treeOf } = require('./htmlTree');
  parentPort.on('message', (html) => parentPort.postMessage(treeOf(html)));
}

let worker = null;    // the worker, started for the first tree after none
let running = null;   // what ends the tree it's making, given the tree
let queue = Promise.resolve();   // the trees asked for, made one after another
let stops = 0;        // how many times Email stopped: a tree asked for before the last stop isn't made
let busy = 0;         // the trees asked for that haven't ended: one asked for while there are any waits for them

const none = (over) => ({ tree: null, over });

/** Stops the worker; the tree it's making ends as `over`. */
function end(over) {
  const w = worker;
  worker = null;
  if (w) w.terminate().catch(() => {});
  if (running) running(none(over));
}

function start() {
  const w = new Worker(__filename, { workerData: SERVE, resourceLimits: { maxOldGenerationSizeMb: HEAP_MB } });
  w.on('message', (t) => { if (w === worker && running) running(t); });
  w.on('error', () => { if (w === worker) end('failed'); });
  w.on('exit', () => { if (w === worker) end('failed'); });
  w.unref();   // it doesn't keep the host running: after the listeners, as one for 'message' holds it again
  worker = w;
}

/** One tree, made in the worker for at most ms: ended by the tree, its time (as `over`), its read going stale
 *  (signal), or the worker's end. */
function makeOne(html, ms, over, signal) {
  return new Promise((resolve) => {
    const timer = setTimeout(() => end(over), ms);
    const stale = () => end('stale');
    running = (t) => {
      clearTimeout(timer);
      if (signal) signal.removeEventListener('abort', stale);
      running = null;
      resolve(t);
    };
    try {
      if (signal) signal.addEventListener('abort', stale);
      if (!worker) start();
      worker.postMessage(html);
    } catch {
      end('failed');
    }
  });
}

/**
 * The tree of `html` (htmlTree's treeOf), made in the worker: a Promise of `{ tree, over, key }`. Trees asked for at
 * once are made one after another, each by its deadline from when it was asked for: what it waits for the trees before
 * it counts. Its tree is null and its over 'time' when it was still being made at its deadline, having had all of it;
 * 'late' when its wait took some of it, and it was still being made at its end, or all of it, and it wasn't made;
 * 'stale' when its read went stale (signal, aborted), and it was stopped, or not made; or 'failed' when the worker
 * failed, or Email stopped before it was made.
 */
function htmlTreeOf(html, { deadline = DEADLINE_MS, signal } = {}) {
  const asked = stops, at = performance.now(), waits = busy > 0;
  busy++;
  const made = queue.then(() => {
    if (asked !== stops) return none('failed');
    if (signal && signal.aborted) return none('stale');
    const ms = waits ? deadline - (performance.now() - at) : deadline;
    return ms > 0 ? makeOne(html, ms, waits ? 'late' : 'time', signal) : none('late');
  });
  queue = made;
  return made.finally(() => { busy--; });
}

/**
 * Stops the worker (Email stopped): the tree it's making and those asked for before now end as failed, starting no
 * worker; the next one asked for starts a new worker.
 */
function stopHtmlTrees() {
  stops++;
  end('failed');
}

module.exports = { htmlTreeOf, stopHtmlTrees, DEADLINE_MS };
