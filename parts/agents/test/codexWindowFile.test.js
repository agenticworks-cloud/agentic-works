'use strict';
// No Codex chat can write the file that lists the window's folders, also one that may change everything else in the
// folder it is in (docs/notes/151, "Who can change the file"). It lies in that folder's .agents for this: no setting of
// ours keeps a chat out of there, but a rule of Codex's own. So the bundled `codex` program is asked, by its `sandbox`
// command, which runs one command as a chat in Workspace mode would: no model, a temp home, and a network namespace of
// its own on Linux, so nothing leaves the machine.
require('../../../test/ownTemp');   // what this file makes in the temp folder goes as it ends
const test = require('node:test');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { sdkCodex } = require('../src/binaries');
const { fileFor, newText } = require('../../../src/workspaceFile');

const ALONE = process.platform === 'linux' ? ['unshare', '-rn'] : [];   // a Mac has no such thing

function why() {
  if (process.platform === 'win32') return 'the tries are shell commands';
  if (!sdkCodex()) return 'the bundled codex program is not installed (node_modules/@openai/codex-<platform>)';
  if (ALONE.length && spawnSync(ALONE[0], [...ALONE.slice(1), 'true'], { stdio: 'ignore' }).status !== 0) return 'no network namespace of its own can be made here (`unshare -rn`)';
  return false;
}
const skip = why();

/**
 * A works folder, and what a chat that may write in it can do there: its own folder, or one added to a chat of another.
 * `tries`: shell commands by what they would do, with $W the folder, $F the window's file and $D the folder that is in.
 * Returns what could be done, in order.
 */
function works({ added = false, file = false } = {}) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'codex-window-'))), folder = path.join(root, 'works'), other = path.join(root, 'other');
  const codexHome = path.join(root, 'home', '.codex'), tmp = path.join(root, 'tmp'), F = fileFor(folder);
  for (const d of [folder, other, codexHome, tmp]) fs.mkdirSync(d, { recursive: true });
  if (file) { fs.mkdirSync(path.dirname(F)); fs.writeFileSync(F, newText('Acme Works')); }
  const may = ['-c', 'sandbox_mode="workspace-write"', ...(added ? ['-c', `sandbox_workspace_write.writable_roots=[${JSON.stringify(folder)}]`] : [])];
  const can = (tries) => {
    const script = Object.entries(tries).map(([what, line]) => `if (${line}) 2> /dev/null; then echo ${JSON.stringify(what)}; fi`).join('\n');
    const [program, ...args] = [...ALONE, sdkCodex(), 'sandbox', ...may, '--', '/bin/sh', '-c', script];
    const r = spawnSync(program, args, { cwd: added ? other : folder, encoding: 'utf8', timeout: 30000,
      env: { PATH: '/usr/bin:/bin', HOME: path.dirname(codexHome), CODEX_HOME: codexHome, TMPDIR: tmp, W: folder, F, D: path.dirname(F) } });
    assert.ok(/^another file$/m.test(r.stdout), `the chat can write in the folder, else this shows nothing: exit ${r.status}, ${r.stdout}${r.stderr}`);
    return r.stdout.trim().split('\n');
  };
  return { F, can };
}

for (const added of [false, true]) {
  const where = added ? 'with the folder added to it' : 'in the folder';

  test(`a Codex chat ${where} can't change the window's file, nor take it away`, { skip }, () => {
    const w = works({ added, file: true });
    assert.deepStrictEqual(w.can({
      'read it': 'cat "$F" > /dev/null',
      'write into it': 'echo x >> "$F"',
      'put one of its own there': 'echo x > "$W/own" && mv -f "$W/own" "$F"',
      'write by another name of it': 'ln "$F" "$W/name" && echo x > "$W/name"',
      'delete it': 'rm -f "$F"',
      'put one beside it': 'echo x > "$D/beside"',
      'move its folder': 'mv "$D" "$W/moved"',
      'another file': 'echo x > "$W/another"',
    }), ['read it', 'another file']);
    assert.deepStrictEqual([fs.readFileSync(w.F, 'utf8'), fs.readdirSync(path.dirname(w.F))], [newText('Acme Works'), ['works.code-workspace']]);
  });

  test(`a Codex chat ${where} can't make one before Agentic Works does`, { skip }, () => {
    const w = works({ added });
    assert.deepStrictEqual(w.can({
      'make it': 'mkdir -p "$D" && echo x > "$F"',
      'have a link in the place of its folder': 'mkdir "$W/mine" && rm -rf "$D" && ln -s "$W/mine" "$D" && echo x > "$F"',
      'another file': 'echo x > "$W/another"',
    }), ['another file']);
    // nor is a link left there: the file would be written where that leads
    assert.throws(() => fs.lstatSync(path.dirname(w.F)), { code: 'ENOENT' });
  });
}
