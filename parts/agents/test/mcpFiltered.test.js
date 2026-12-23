'use strict';
// aw-mcp-filter's entry in Claude Code's config (src/mcpFiltered.js, note 722): the filter's entry around a server's
// own, and which entries are the filter's. test/claudeMcp.test.js tests them further, with Connect your tools'
// registration and the uninstall's.
// a run that stops before it prints 'mcpFiltered tests passed' fails
process.exitCode = 1;
const assert = require('assert');
const { filterEntry, isFilterEntry } = require('../src/mcpFiltered');

// the server's own entry, and the filter's around it, as Connect your tools writes them
const own = { type: 'stdio', command: 'node', args: ['/s.js', '--x'], env: { TOKEN: 'made-up' } };
const wrapped = filterEntry(own, { name: 'ms365', shim: '/gs/aw-mcp-filter' });
assert.strictEqual(isFilterEntry(wrapped), true, "the filter's entry");
assert.strictEqual(isFilterEntry(own), false, "the server's own");
// nor is a remote server's entry, whatever its command names: Claude Code starts no process for it, so no filter
for (const type of ['http', 'sse']) {
  const remote = { type, url: 'http://127.0.0.1:1/mcp', command: '/x/aw-mcp-filter', args: ['--name', 'ms365', '--', 'node'] };
  assert.strictEqual(isFilterEntry(remote), false, `${type}, its command named aw-mcp-filter`);
}

console.log('mcpFiltered tests passed');
process.exitCode = 0;
