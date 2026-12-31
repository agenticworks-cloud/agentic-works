'use strict';
// The connection between the VS Code windows of one user on one machine (note 225): each window serves
// window-<pid>.sock, in a folder only that user can open, and connects to every other window's there. An office is a
// window this one has connected to, a guest is one that has connected to this one: two windows have two connections,
// one each way. A connection stays open and carries one JSON message a line, both ways, each side's hello first.
// What another window sends is checked as it comes: a line that is no message is left, and logged by its length alone.
// Nothing it sends throws here, and no error of a socket, of the folder's watch or of a callback ends the link.
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { privateFolder, listSockets } = require('./secretWindows');
const { alive: isAlive } = require('./itemChats');

const NUMBER = 1;                         // the connection's: it goes up only for what an older window would misread
const MAX_LINE = 64 * 1024 * 1024;        // characters; a message with eight large pictures has some 40 million
const STALLED_BYTES = 64 * 1024 * 1024;   // what may wait for a window that reads nothing; node counts characters here
const TIMES = {                  // ms
  hello: 10000,                  // for the other end to say hello
  life: 10000,                   // from one ask for a sign of life to the next
  poll: 10000,                   // from one look at the folder to the next, besides those its watch brings
  stalled: 10000,                // for a window with too much waiting to read some of it
  retry: [0, 250, 1000, 5000],   // before each try to connect again, once a connection or the try before has ended
};
const MAX_SOCKET_PATH = 100;     // as in secretWindows.js

/** The folder of the windows' sockets, which `start` makes; one in the temp folder if a socket's path wouldn't fit. */
function linkDir({ env = process.env, home = os.homedir(), uid = process.getuid ? process.getuid() : 0 } = {}) {
  const dir = env.AW_WINDOWS_DIR || path.join(home, '.local', 'share', 'agentic-works', 'windows');
  return path.join(dir, 'window-9999999.sock').length > MAX_SOCKET_PATH ? path.join(os.tmpdir(), 'aw-windows-' + uid) : dir;
}

/** How a window is open: in a 'browser', over 'SSH', on the 'desktop', or another remote's own name. */
function howOpen({ uiKind, UIKind, remoteName }) {
  if (uiKind === UIKind.Web) return 'browser';
  return remoteName === 'ssh-remote' ? 'SSH' : remoteName || 'desktop';
}

/** A window as the user is told of it, such as "works (browser)". */
const windowSaid = ({ window, how }) => (how ? `${window} (${how})` : window);

/**
 * Takes text as it comes, and gives `onLine` each line once its end has come; an empty line is none. `onTooLong` gets
 * the length so far of one that is longer than `max` characters, and nothing is read after it. A line's pieces are
 * joined only once: one of 40 MB comes in some 600.
 */
function lineReader({ max, onLine, onTooLong }) {
  let parts = [], size = 0;   // no parts at all after a line that was too long
  return (text) => {
    for (let from = 0, nl; parts; from = nl + 1) {
      nl = text.indexOf('\n', from);
      const part = text.slice(from, nl < 0 ? text.length : nl);
      parts.push(part);
      size += part.length;
      if (size > max) { parts = null; onTooLong(size); return; }
      if (nl < 0) return;
      const line = parts.join('');
      parts = []; size = 0;
      if (line) onLine(line);
    }
  };
}

/** The message in a line, an object with its kind in `t`; null when there is none. */
function messageOf(text) {
  let msg = null;
  try { msg = JSON.parse(text); } catch { /* not JSON */ }
  return typeof msg?.t === 'string' ? msg : null;
}

/**
 * Whether a message is a whole hello. It has to have these fields whatever its number: a window whose number differs is
 * still named to the user, by its hello.
 */
const isHello = (msg) => msg?.t === 'hello' && Number.isInteger(msg.number) && Number.isInteger(msg.pid) && msg.pid > 0
  && [msg.version, msg.window, msg.how].every((x) => typeof x === 'string');

/**
 * This window's link to the user's others on this machine. `start()` serves and connects; it resolves once each living
 * window with a socket in `dir` has said hello or has failed, with '', or with why this window can't take part.
 * `close()` ends every connection and takes the socket away; only after it can the link be started again.
 *
 * `offices()` and `guests()` give the other ends, each from its hello until it has gone:
 * { pid, version, number, window, how, began, same, send(msg), drop() }, an office's also with watch(on).
 * - began: when that window did, in ms; 0 for one that doesn't say.
 * - same: whether its number is this window's. If not, nothing but the two hellos goes over the connection.
 * - send(msg): msg is an object with its kind in `t`; 'hello', 'life' and 'alive' are the link's own. Returns at once:
 *   false if the end has gone or isn't `same`, else true, which says that msg is on its way, not that it has come. One
 *   of more than `maxLine` characters ends the connection as it comes there.
 * - drop(): ends the connection. An office that lives is then connected to again, and is a new end, not watched yet.
 * - watch(true): the office is asked for a sign of life every `times.life`, until watch(false).
 *
 * `on` has office(o), officeSaid(o, msg), officeQuiet(o, quiet), officeGone(o, { dead }), guest(g), guestSaid(g, msg)
 * and guestGone(g).
 * - officeQuiet: with true when an ask went unanswered until the next was due, with false at the next line from it.
 * - officeGone: as the connection ends; `dead` is whether the process has gone. One that is ending is mostly still
 *   there at that moment. When it is then found gone, by one of the `times.retry`, officeGone comes once more for the
 *   same end, with `dead` true.
 *
 * `alive(pid)` says whether a process lives, `watch` is fs.watch, and `log` gets text for the log, never what was said.
 */
function createWindowLink({ dir, pid = process.pid, hello, on, number = NUMBER, alive = isAlive, times, maxLine = MAX_LINE,
  stalledBytes = STALLED_BYTES, watch = fs.watch, log = () => {} }) {
  const ms = { ...TIMES, ...times };
  const sockOf = (p) => path.join(dir, `window-${p}.sock`);
  const mine = { t: 'hello', number, version: hello.version, window: hello.window, how: hello.how, began: hello.began, pid };
  // The windows this one connects to, by pid. open: there is a connection; end: its other end, once it has said hello;
  // lost: the end lost last, unless its death was told; failed: the last connection ended without a hello; tries: how
  // many there have been since a connection stood; timer: the next one's.
  const ways = new Map();
  const guests = new Map();   // the ends that have connected here and said hello, by pid
  const conns = new Set();    // what ends each connection, those without a hello too
  let server = null, watcher = null, poll = null;
  const note = (text) => log(`other windows: ${text}`);
  const tell = (name, ...args) => { try { on[name](...args); } catch (e) { note(`${name}: ${(e && e.stack) || e}`); } };

  /**
   * A connection, whichever side made it. `known(end)` comes with the other end's hello, which has to be its first
   * line, and that of window `other` where this side connected; `heard()` with every line; `said(end, msg)` with each
   * message that isn't the link's own; `gone(end)` when it is over, with null if there was no hello. `quietly`, why
   * there was none isn't logged. Returns what writes a message to it.
   */
  function connection(sock, { other, quietly, known, heard, said, gone }) {
    let end = null, over = false, mute = false, failed = '', stalled = null, who = other ? `window ${other}` : 'a connection';
    const remark = (text) => { if (end || !quietly) note(`${who}: ${text}`); };
    const drop = (why) => {
      if (over) return;
      over = true;
      conns.delete(drop);
      clearTimeout(silent);
      clearTimeout(stalled);
      sock.destroy();
      if (why) remark(why);
      gone(end);
    };
    // the time runs from the message that is one too many, and anew from each that the other end has read meanwhile
    const weigh = () => {
      if (stalled || sock.writableLength <= stalledBytes) return;
      stalled = setTimeout(() => drop(`has read nothing for ${ms.stalled / 1000} s, with ${sock.writableLength} characters waiting`), ms.stalled).unref();
    };
    const write = (msg) => {
      // VS Code's own net.connect can connect a socket a while later, one that was destroyed meanwhile too
      if (over) { sock.destroy(); return; }
      sock.write(JSON.stringify(msg) + '\n', () => { clearTimeout(stalled); stalled = null; weigh(); });
      weigh();
    };
    const line = (text) => {
      if (over || mute) return;
      heard?.();
      const msg = messageOf(text), left = (why) => remark(`left a line of ${text.length} characters: ${why}`);
      if (!end) {
        mute = !isHello(msg) || (other && msg.pid !== other);
        if (mute) { left('no hello'); return; }   // nor is anything after it taken: the connection goes in its time
        end = { pid: msg.pid, version: msg.version, number: msg.number, window: msg.window, how: msg.how,
          began: Number.isFinite(msg.began) ? msg.began : 0, same: msg.number === number,
          send(m) { if (over || !end.same) return false; write(m); return true; }, drop };
        who = `window ${end.pid}`;
        clearTimeout(silent);
        known(end);
      } else if (!msg) left('no message');
      else if (!end.same) left('of another number');
      else if (msg.t === 'life') write({ t: 'alive' });
      else if (msg.t !== 'hello' && msg.t !== 'alive') said(end, msg);
    };
    conns.add(drop);
    const silent = setTimeout(() => drop('no hello in its time'), ms.hello).unref();
    // one message at a time: node would write all that waits as one, and a slow reader would seem to read nothing
    sock._writev = null;
    sock.setEncoding('utf8');
    sock.on('data', lineReader({ max: maxLine, onLine: line, onTooLong: (n) => drop(`its line is too long, ${n} characters so far`) }));
    sock.on('error', (e) => { failed = e.message; });
    sock.on('close', () => drop(failed));
    return write;
  }

  /**
   * Looks for a window whose connection has ended, by the `retry` times; after them, a look at the folder finds it. A
   * connection ends a moment before its process does, so most deaths are seen here, and told for the end that was lost.
   */
  function again(other, way) {
    if (!server || way.tries === ms.retry.length) return;
    way.timer = setTimeout(() => {
      if (!alive(other)) {
        ways.delete(other);
        if (way.lost) tell('officeGone', way.lost, { dead: true });
      } else if (listSockets(dir).includes(sockOf(other))) reach(other);
      else again(other, way);
    }, ms.retry[way.tries++]).unref();
  }

  /**
   * Connects to a window; the promise is kept once it has said hello or has failed. To one that is connected already it
   * gives all its tries again: it has stood from one look at the folder to the next. A hello alone doesn't do that, or
   * a window that ends each connection after its hello would be tried without a pause.
   */
  function reach(other) {
    const way = ways.get(other) || { open: false, end: null, lost: null, failed: false, tries: 0, timer: null };
    ways.set(other, way);
    if (way.open) {
      if (way.end) way.tries = 0;
      return undefined;
    }
    clearTimeout(way.timer);
    way.open = true;
    return new Promise((done) => {
      let life = null, asks = 0, quiet = false;   // asks: those since its last line
      const sock = net.connect(sockOf(other));
      const write = connection(sock, {
        other,
        quietly: way.failed,
        known(end) {
          way.end = end;
          const ask = () => {
            if (asks === 1) { quiet = true; tell('officeQuiet', end, true); }
            if (end.send({ t: 'life' })) asks++;
          };
          end.watch = (yes) => {
            if (yes && (life || way.end !== end)) return;   // watched already, or gone
            clearInterval(life);
            asks = 0;
            life = yes ? setInterval(ask, ms.life).unref() : null;
          };
          tell('office', end);
          done();
        },
        heard() { asks = 0; if (quiet) { quiet = false; tell('officeQuiet', way.end, false); } },
        said: (end, msg) => tell('officeSaid', end, msg),
        gone(end) {
          clearInterval(life);
          way.open = false;
          way.end = null;
          way.failed = !end;
          if (end) {
            const dead = !alive(other);
            way.lost = dead ? null : end;
            tell('officeGone', end, { dead });
          }
          again(other, way);
          done();
        },
      });
      sock.on('connect', () => write(mine));
    });
  }

  /** Connects to every living window with a socket in the folder; a dead one's is left there. */
  function look() {
    return Promise.all(listSockets(dir).map((file) => {
      const other = Number(/(\d+)\.sock$/.exec(file)[1]);
      return other !== pid && alive(other) ? reach(other) : undefined;
    }));
  }

  /** Takes a window's connection. An earlier one of its own is ended: the window let go of that, seen here or not. */
  function serve(sock) {
    const write = connection(sock, {
      known(end) {
        guests.get(end.pid)?.drop();
        guests.set(end.pid, end);
        write(mine);
        tell('guest', end);
      },
      said: (end, msg) => tell('guestSaid', end, msg),
      gone(end) { if (end) { guests.delete(end.pid); tell('guestGone', end); } },
    });
  }

  async function start() {
    const s = net.createServer(serve), own = sockOf(pid);
    let why = '';
    server = s;
    try {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
      if (!privateFolder(dir)) throw new Error(`${dir} is not a folder only this user can open`);
      fs.rmSync(own, { force: true });   // left by an earlier process with this number
      // a server that is closed before it listens says only that it has closed
      await new Promise((resolve, reject) => { s.once('error', reject).once('close', resolve).listen(own, resolve); });
      fs.chmodSync(own, 0o600);
    } catch (e) { why = e.message; }
    if (server !== s) return '';   // closed meanwhile
    if (why) { close(); return why; }
    s.on('error', (e) => note(`this window's socket: ${e.message}`));
    const unwatched = (e) => note(`the folder's watch: ${e.message}`);   // the poll finds who comes
    try { watcher = watch(dir, look); watcher.on('error', unwatched); } catch (e) { unwatched(e); }
    poll = setInterval(look, ms.poll).unref();
    await look();
    return '';
  }

  function close() {
    if (!server) return;
    server.close();   // which takes its socket away
    server = null;
    watcher?.close();
    clearInterval(poll);
    for (const way of ways.values()) clearTimeout(way.timer);
    for (const drop of conns) drop();
    ways.clear();
  }

  return { start, close, offices: () => [...ways.values()].map((way) => way.end).filter(Boolean), guests: () => [...guests.values()] };
}

module.exports = { NUMBER, MAX_LINE, STALLED_BYTES, TIMES, linkDir, howOpen, windowSaid, lineReader, createWindowLink };
