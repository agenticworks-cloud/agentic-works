'use strict';
// A stand-in for Claude Code running one Bash call (test/secretsEndToEnd.test.js): the shell it starts, wrapped as
// Claude Code wraps it, for aw-secret to find the agent's command in. parts/agents/src/agentCommand.js knows Claude
// Code by name: node running a path with claude-code in it, as this one is.
// argv: the agent's command, the shell snapshot to source, the file the shell writes its folder to.
const { spawnSync } = require('node:child_process');
const { readProc, isClaudeCode } = require('../../../parts/agents/src/agentCommand');

// Not known as Claude Code, aw-secret would go on up to whatever agent runs the tests, and stop that agent's command
// (the tests' own run, say): nothing runs then
if (!isClaudeCode(readProc(process.pid))) {
  process.stderr.write('the stand-in is not known as Claude Code (agentCommand.js); nothing was run\n');
  process.exit(3);
}

const [command, snapshot, cwdFile] = process.argv.slice(2);
const quoted = command.split("'").join(`'"'"'`);
const r = spawnSync('/bin/bash', ['-c', `source ${snapshot} && eval '${quoted}' < /dev/null && pwd -P >| ${cwdFile}`], { stdio: 'inherit' });
if (r.error) process.stderr.write(`the stand-in could not start bash: ${r.error.message}\n`);
process.exit(r.status === null ? 1 : r.status);
