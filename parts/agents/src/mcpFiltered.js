'use strict';
// aw-mcp-filter in front of an MCP server (note 124): its name (the shim's in global storage, the program's in bin/),
// and its entry in Claude Code's config, which runs the shim with the server's own command and args after `--`:
//   { "type": "stdio", "command": "<global storage>/aw-mcp-filter", "args": ["--name", <name>, "--", <command>, <args>…] }
// Connect your tools (src/tools.js) writes it for a server the company file flags, the explorer shows the server's own
// command in its place, and Agentic Works' uninstall puts the server's own back. It requires nothing but Node's path.
const path = require('node:path');

const FILTER_NAME = 'aw-mcp-filter';

/** `entry`, a server's own stdio entry, with the filter in front of it: the shim at `shim`, its env kept. */
function filterEntry(entry, { name, shim }) {
  return { ...entry, type: 'stdio', command: shim, args: ['--name', name, '--', entry.command, ...(entry.args || [])] };
}

/**
 * Whether `entry` is the filter's: stdio (no type counts, as Claude Code reads it), its command a file named
 * aw-mcp-filter wherever it is (each VS Code kind has its own global storage), then --name <name> -- <command>.
 */
function isFilterEntry(entry) {
  if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) return false;
  if (entry.type !== undefined && entry.type !== 'stdio') return false;
  if (typeof entry.command !== 'string' || path.basename(entry.command) !== FILTER_NAME) return false;
  const a = entry.args;
  return Array.isArray(a) && a[0] === '--name' && a[2] === '--' && typeof a[3] === 'string';
}

/** A filter entry's server, as its own entry: the command and args after `--`, the rest as it was. */
function unwrapEntry(entry) {
  return { ...entry, command: entry.args[3], args: entry.args.slice(4) };
}

module.exports = { FILTER_NAME, filterEntry, isFilterEntry, unwrapEntry };
