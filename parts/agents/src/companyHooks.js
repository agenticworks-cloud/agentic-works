'use strict';
// The company's own Claude Code hooks (note 131): the company file's `hooks` list (src/company.js) as settings for a Claude
// tab's launch, where they rank above the user's own settings. Each runs its program with this window's Node, so the
// machine needs no node of its own; the program's output, exit code and stderr go back to Claude Code as they are (an
// input rewritten, a call denied, a note). Without the program or the Node, the call goes on.
const { shq } = require('./terminalClaude');

/** The command for one hook: a quiet pass when `node` or `source` is gone. */
function command(node, source) {
  return `[ -x ${shq(node)} ] && [ -f ${shq(source)} ] || exit 0; exec env ELECTRON_RUN_AS_NODE=1 ${shq(node)} ${shq(source)}`;
}

/** { hooks: { <event>: [{ matcher?, hooks: [command hook] }] } }, a group for each hook in the list's order; null with none. */
function companyHookSettings(hooks, node) {
  if (!Array.isArray(hooks) || !hooks.length) return null;
  const out = {};
  for (const h of hooks) {
    const group = { hooks: [{ type: 'command', command: command(node, h.source), timeout: h.timeout }] };
    if (h.matcher) group.matcher = h.matcher;
    (out[h.event] = out[h.event] || []).push(group);
  }
  return { hooks: out };
}

module.exports = { companyHookSettings };
