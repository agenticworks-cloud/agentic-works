'use strict';
// A fake child_process.spawn for gh (Agentic Works' spawnGh option): each call makes a child the test drives (out, err,
// exit, fail); every call is recorded. Nothing runs the machine's own gh.
const { EventEmitter } = require('node:events');

function fakeSpawn() {
  const calls = [];
  const spawn = (cmd, args, opts) => {
    const child = new EventEmitter();
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    child.killed = false;
    child.kill = () => { child.killed = true; setImmediate(() => child.emit('close', null, 'SIGTERM')); return true; };
    child.out = (t) => child.stdout.emit('data', Buffer.from(t));
    child.err = (t) => child.stderr.emit('data', Buffer.from(t));
    child.exit = (code) => child.emit('close', code, null);
    child.fail = (code) => { const e = new Error(`spawn ${cmd} ${code}`); e.code = code; child.emit('error', e); };
    calls.push({ cmd, args, opts, child });
    return child;
  };
  return { spawn, calls };
}

const CODE_TEXT = '\n! First copy your one-time code: AB12-CD34\nOpen this URL to continue in your web browser: https://github.com/login/device\n';

// The other ways gh words the code's lines: gh's own output, byte for byte (2026-11-28), with the code replaced.
// From 2.101 gh copies the code to the clipboard itself unless told not to, and says so in place of CODE_TEXT's line;
// this is what a Mac prints (2.106.0).
const COPIED_TEXT ='\n! One-time code (AB12-CD34) copied to clipboard\nOpen this URL to continue in your web browser: https://github.com/login/device\n';
// It tried to copy and couldn't (2.106.0, no clipboard tool): it says why, then CODE_TEXT's lines.
const COPY_FAILED_TEXT ='\n! Failed to copy one-time code to clipboard\n'
  + '  No clipboard utilities available. Please install xsel, xclip, wl-clipboard or Termux:API add-on for termux-clipboard-get/set.\n'
  + '! First copy your one-time code: AB12-CD34\nOpen this URL to continue in your web browser: https://github.com/login/device\n';
// With color forced on (CLICOLOR_FORCE=1 in the person's environment) the code sits inside escapes, in either wording
// (2.45.0, then 2.106.0).
const COLOR_TEXT ='\n\x1b[0;33m!\x1b[0m First copy your one-time code: \x1b[0;1;39mAB12-CD34\x1b[0m\n'
  + '\x1b[0;1;39mOpen this URL\x1b[0m to continue in your web browser: https://github.com/login/device\n';
const COPIED_COLOR_TEXT = '\n\x1b[0;33m!\x1b[0m One-time code (\x1b[0;1;39mAB12-CD34\x1b[0m) copied to clipboard\n'
  + '\x1b[0;1;39mOpen this URL\x1b[0m to continue in your web browser: https://github.com/login/device\n';

// Not gh's words: a line for the code that nothing here knows, as "copied to clipboard" was to 1.1.13. GitHub's page
// is there, so gh is waiting on a code the person was never shown.
const UNREAD_TEXT = '\n! Enter the code AB12-CD34 on GitHub\nOpen this URL to continue in your web browser: https://github.com/login/device\n';

module.exports = { fakeSpawn, CODE_TEXT, COPIED_TEXT, COPY_FAILED_TEXT, COLOR_TEXT, COPIED_COLOR_TEXT, UNREAD_TEXT };
