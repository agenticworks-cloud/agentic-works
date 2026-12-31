'use strict';
// A tab's programs in a group of their own (Linux with systemd; docs/notes/211, "A group for each tab"). systemd-oomd, the
// guard that Ubuntu and Fedora run beside the kernel's, stops a whole group when memory stays short: in VS Code's own
// group that is VS Code with every tab. So the agent's program, once started, is moved into a group of its own, and what
// it starts from then on is in that group too. Moved, not started in one: a start never waits for systemd, nor fails
// with it.
const nodeFs = require('fs');
const nodeChild = require('child_process');
const { readProc, isAgentProcess } = require('./agentCommand');

// a scope of the user's own systemd, as a desktop starts an app in. A login's over ssh is left as it is, and so is a
// service (code-server's, say), whose stop is to stop its tabs too
const OURS = /\/user@\d+\.service\/.+\.scope$/;

const groupOf = (pid, fs) => (/^0::(.+)$/m.exec(String(fs.readFileSync(`/proc/${pid}/cgroup`, 'utf8'))) || [])[1] || '';

/** Whether window `me` started process `pid` for a tab: both agents get its number in their environment. */
const isTabs = (pid, me, fs) => String(fs.readFileSync(`/proc/${pid}/environ`, 'utf8')).split('\0').includes(`AW_SECRET_WINDOW=${me}`);

/** The programs that process `pid` has started and that still run, whichever of its threads started them. */
function childrenOf(pid, fs) {
  return fs.readdirSync(`/proc/${pid}/task`).flatMap((thread) => {
    try { return String(fs.readFileSync(`/proc/${pid}/task/${thread}/children`, 'utf8')).split(' ').filter(Boolean).map(Number); } catch { return []; }   // a thread that has ended
  });
}

/** What systemd is asked: a scope `name` with the running programs `pids` in it. One of its commands stopped for memory
 *  leaves the rest running, as in VS Code's own group (note 811), and nothing is left of the group once it is empty. */
const askFor = (name, pids) => ['--user', '--quiet', 'call', 'org.freedesktop.systemd1', '/org/freedesktop/systemd1',
  'org.freedesktop.systemd1.Manager', 'StartTransientUnit', 'ssa(sv)a(sa(sv))', name, 'fail', '4',
  'Description', 's', 'A tab of Agentic Works', 'PIDs', 'au', String(pids.length), ...pids.map(String), 'OOMPolicy', 's', 'continue',
  'CollectMode', 's', 'inactive-or-failed', '0'];

/**
 * The look to take once an agent's program has started: each Claude Code or Codex that this window has started for a tab,
 * and that is still in the window's own group, gets one of its own. Never throws, and nothing waits for it. That it
 * can't be done is traced once.
 * @param {{pid?: number, platform?: string, fs?: object, execFile?: Function, trace?: (line: string) => void}} [o]
 * @returns {() => void}
 */
function createOwnGroups({ pid: me = process.pid, platform = process.platform, fs = nodeFs, execFile = nodeChild.execFile, trace = () => {} } = {}) {
  let isSaid = false;
  const asked = new Set();   // the groups asked for, which systemd may still be making
  const move = (name, pids) => {
    asked.add(name);
    const failed = (why) => {
      asked.delete(name);
      if (isSaid) return;
      isSaid = true;
      trace(`a tab's programs stay in VS Code's own group (note 211): ${String(why).trim().split('\n')[0]}`);
    };
    // busctl's own words: the error's begin with the whole command
    try { execFile('busctl', askFor(name, pids), { timeout: 5000 }, (err, _, said) => { if (err) failed(said || err.message); }); } catch (err) { failed(err.message); }
  };
  return () => {
    if (platform !== 'linux') return;
    try {
      const here = groupOf(me, fs);
      if (!OURS.test(here)) return;
      // the agents among the programs that `pid` has started: { pid, start }; and, where a Node script starts Codex's own
      // program, that one after it. Nothing else that an agent has started by now: when one of the programs has ended
      // before systemd is there, none is moved, and Codex runs short ones as it starts
      const agentsOf = (pid) => childrenOf(pid, fs).flatMap((child) => {
        try {
          const proc = readProc(child, { platform, fs });
          return isAgentProcess(proc) && isTabs(child, me, fs) ? [[proc, ...agentsOf(child).flat()]] : [];
        } catch { return []; }   // it has ended
      });
      for (const agents of agentsOf(me)) {
        const left = agents.filter(({ pid }) => { try { return groupOf(pid, fs) === here; } catch { return false; } });
        if (!left.length) continue;
        const name = `app-agenticworks.tab-${left[0].pid}_${left[0].start}.scope`;   // a number is used again, one with its start never
        if (!asked.has(name)) move(name, left.map(({ pid }) => pid));
      }
    } catch { /* no /proc to read */ }
  };
}

module.exports = { createOwnGroups };
