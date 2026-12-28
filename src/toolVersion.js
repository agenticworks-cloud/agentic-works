'use strict';
// Whether a company tool and its renew command can live with a file that holds only the hour's token (note 140). A tool
// older than keep.from would take such a file for signed out, or renew the sign-in itself. The keeper asks every 10 s
// for as long as it could take a sign-in over and doesn't, so an answer that is known costs a few stats and no more.
const fs = require('node:fs');
const path = require('node:path');
const { McpStdioClient } = require('./mcpClient');
const { newer } = require('./tools');

const KEY = 'agenticWorks.toolVersions';   // globalState: { [id]: { stamp, version } }, version '' when it said none
const NO_RENEW = 'its renew command isn\'t there';
// With a keep.from, each way of not knowing whether the tool is new enough has words of its own
const CANT_ASK = 'its tool can\'t be asked for its version';   // its server is no program that is named by its path
const NOT_THERE = 'its tool isn\'t there';
const NO_START = 'its tool\'s server didn\'t start';   // or it ended with no answer
const NO_VERSION = 'its tool doesn\'t say its version';   // it answered, with none that counts
const HOLD_MS = 10 * 60000;   // a window starts a server at most once in this long
const DOTTED = /^\d+(?:\.\d+)*/;
const LONGEST = 64;   // a longer version is none

const realClient = ({ command, args, env }) => new McpStdioClient({ command, args, env });

/** The stats of `file`, links followed, when it is a file; else null. */
function fileAt(file) {
  try {
    const stats = fs.statSync(file);
    return stats.isFile() ? stats : null;
  } catch (_) {
    return null;
  }
}

function canRun(file) {
  if (!fileAt(file)) return false;
  try { fs.accessSync(file, fs.constants.X_OK); return true; } catch (_) { return false; }
}

// What tells one program of a server from another: its arguments' text, and the stats of its command's file and of each
// argument that is a file's absolute path, since a script changes while the interpreter that runs it stays. The sign-in's
// own file is no program, and it changes with every renewal. null when the command isn't there.
function stampOf({ command, args }, signIn) {
  if (!fileAt(command)) return null;
  const files = args.filter((a) => path.isAbsolute(a) && path.resolve(a) !== path.resolve(signIn));
  return JSON.stringify([args, ...[command, ...files].map((file) => {
    const stats = fileAt(file);
    return stats && [file, stats.mtimeMs, stats.ino, stats.size];
  })]);
}

// The version in a server's first answer: the dotted numbers at its start, after one v; '' when it says none that counts.
// A suffix is left off, since newer() compares one as text and would let an older tool through.
function versionIn(serverInfo) {
  const said = serverInfo && serverInfo.version;
  if (typeof said !== 'string' || said.length > LONGEST) return '';
  const numbers = DOTTED.exec(said.replace(/^v/, ''));
  return numbers ? numbers[0] : '';
}

/**
 * The keeper's `fits`: (item) → '' when the sign-in may be taken over, else why not, said after the tool's name.
 * servers: the company file's mcpServers; memory: a globalState; makeClient(register): { start(), close(), serverInfo }
 * and now() are for the tests. It never rejects, and ends within the client's own time limit.
 */
function createFits({ servers, memory, makeClient = realClient, now = () => Date.now() }) {
  // id → { stamp, at, answer, failed } of this window's last start: `failed` once it has ended with no answer
  const asked = new Map();

  const stored = () => {
    try {
      const all = memory.get(KEY);
      return all && typeof all === 'object' && !Array.isArray(all) ? all : {};
    } catch (_) {
      return {};
    }
  };

  // not waited for: a part that asks for this file's token waits while fits runs, and `asked` has the answer already
  const remember = (id, entry) => {
    const failed = () => { /* the next window asks the server again */ };
    try { Promise.resolve(memory.update(KEY, { ...stored(), [id]: entry })).catch(failed); } catch (_) { failed(); }
  };

  const recall = (id, stamp) => {
    const entry = stored()[id];
    const readable = entry && entry.stamp === stamp && versionIn(entry) === entry.version;
    return readable ? entry.version : null;
  };

  const ask = async (id, register, signIn, stamp) => {
    let client = null, version = null;
    try {
      client = makeClient(register);
      await client.start();
      version = versionIn(client.serverInfo);
    } catch (_) {
      // never its message: a server can put anything into it
    } finally {
      if (client) client.close();
    }
    // a program that changed meanwhile may not be the one that answered: its answer is this window's only
    if (version !== null && stampOf(register, signIn) === stamp) remember(id, { stamp, version });
    return version;
  };

  // What is remembered for this stamp comes first. Else this window's last start counts for HOLD_MS whatever the files
  // do: a server that writes a file it is started with would else be started on every ask. After that its answer still
  // counts for the same stamp, but a failure doesn't, as it may have been slow, or offline. Asks at the same time share
  // the start.
  const versionOf = (id, register, signIn, stamp) => {
    const had = recall(id, stamp);
    if (had !== null) return had;
    const last = asked.get(id), since = last ? now() - last.at : 0;
    if (last && ((since >= 0 && since < HOLD_MS) || (last.stamp === stamp && !last.failed))) return last.answer;
    const one = { stamp, at: now(), failed: false };
    one.answer = ask(id, register, signIn, stamp).then((version) => { one.failed = version === null; return version; });
    asked.set(id, one);
    return one.answer;
  };

  return async function fits({ id, file, renew, from }) {
    if (!canRun(renew[0])) return NO_RENEW;
    if (!from) return '';
    const server = servers.find((s) => s.id === id);
    const register = server && server.register;
    if (!register || register.type !== 'stdio' || !path.isAbsolute(register.command)) return CANT_ASK;
    const stamp = stampOf(register, file);
    if (stamp === null) return NOT_THERE;
    const version = await versionOf(id, register, file, stamp);
    if (version === null) return NO_START;
    if (!version) return NO_VERSION;
    // from is cut as the tool's version is, or a tool of that very version, with the same suffix, would count as older.
    // It begins with a digit: company.js lets no other through.
    const [least] = DOTTED.exec(from);
    return newer(least, version) ? `its tool is older than ${from}` : '';
  };
}

module.exports = { createFits };
