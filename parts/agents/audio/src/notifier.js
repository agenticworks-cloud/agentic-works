'use strict';
// A desktop notification on this computer, with buttons where the system has them. No VS Code API here.
//   Linux: notify-send --wait, which prints the id of the button pressed.
//   macOS: osascript's display notification, which has no buttons: it resolves null.
//   elsewhere: not available.
const cp = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const APP = 'Agentic Works';

/** Whether a command is on the PATH. */
function onPath(cmd) {
  const dirs = String(process.env.PATH || '').split(path.delimiter).filter(Boolean);
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', '.bat', ''] : [''];
  for (const d of dirs) for (const e of exts) {
    try { fs.accessSync(path.join(d, cmd + e), fs.constants.X_OK); return true; } catch (_) { /* not here */ }
  }
  return false;
}

/** A string for inside AppleScript double quotes. */
const quote = (s) => '"' + String(s == null ? '' : s).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/[\r\n]+/g, ' ') + '"';

function createNotifier({ platform = process.platform, spawn = cp.spawn, has = onPath } = {}) {
  const kind = platform === 'linux' && has('notify-send') ? 'linux' : platform === 'darwin' && has('osascript') ? 'mac' : null;

  /**
   * Runs a command; resolves with what it printed (trimmed), or null when it could not run or did not end well.
   * `signal` aborted: the command gets SIGINT (notify-send then takes its notification down) and this resolves null.
   */
  function run(cmd, args, signal) {
    return new Promise((resolve) => {
      let out = '';
      let done = false;
      const end = (v) => { if (!done) { done = true; resolve(v); } };
      if (signal && signal.aborted) { end(null); return; }
      let child;
      try { child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'ignore'] }); } catch (e) { end(null); return; }
      if (!child) { end(null); return; }
      if (child.stdout && typeof child.stdout.on === 'function') child.stdout.on('data', (d) => { out += String(d); });
      child.on('error', () => end(null));
      child.on('close', (code) => end(code || (signal && signal.aborted) ? null : out.trim() || null));
      if (signal) signal.addEventListener('abort', () => { try { child.kill('SIGINT'); } catch (_) { /* gone already */ } end(null); }, { once: true });
    });
  }

  /** `signal`: aborting it takes the notification down (Linux) and resolves null. */
  async function show({ title, body, buttons, signal } = {}) {
    if (kind === 'linux') {
      const args = ['--app-name', APP, '--wait'];
      for (const b of buttons || []) args.push('-A', `${b.id}=${b.label}`);
      args.push('--', String(title || ''), String(body || ''));   // '--': a title from an invite may begin with '-'
      const id = await run('notify-send', args, signal);
      return id && (buttons || []).some((b) => b.id === id) ? id : null;
    }
    if (kind === 'mac') {
      await run('osascript', ['-e', `display notification ${quote(body)} with title ${quote(title || APP)}`]);
      return null;
    }
    return null;
  }

  return { available: !!kind, show };
}

module.exports = { createNotifier };
