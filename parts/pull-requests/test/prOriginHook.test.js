'use strict';
// The pr-origin hook (design 530, "Where a PR was made").
const test = require('node:test'); const assert = require('node:assert');
const { createdPrUrl, originMarker, withMarker, LOG } = require('../hooks/pr-origin');
const nodePath = require('node:path'); const nodeOs = require('node:os');

test('LOG is ~/.cache/agentic-works/pr-origin.log', () => {
  assert.strictEqual(LOG, nodePath.join(nodeOs.homedir(), '.cache', 'agentic-works', 'pr-origin.log'));
});

// The folder is the parts' shared ~/.cache/agentic-works, with every part's copies in it: the hook may be the first to
// make it, so it makes it as the parts do, and its log too (folders 0700, files 0600)
test('the hook makes its log folder 0700 and its log 0600', () => {
  const fs = require('node:fs'); const { spawnSync } = require('node:child_process');
  const home = fs.mkdtempSync(nodePath.join(nodeOs.tmpdir(), 'aw-pr-origin-'));
  try {
    const hook = nodePath.join(__dirname, '..', 'hooks', 'pr-origin.js');
    const r = spawnSync(process.execPath, [hook], { input: 'not json', encoding: 'utf8', timeout: 30000,
      env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home } });
    assert.strictEqual(r.status, 0);
    const dir = nodePath.join(home, '.cache', 'agentic-works'), log = nodePath.join(dir, 'pr-origin.log');
    assert.match(fs.readFileSync(log, 'utf8'), / hook input: /, 'it logged the input it could not read');
    assert.strictEqual((fs.statSync(dir).mode & 0o777).toString(8), '700');
    assert.strictEqual((fs.statSync(log).mode & 0o777).toString(8), '600');
  } finally { fs.rmSync(home, { recursive: true, force: true }); }
});
const { parseOrigin } = require('../src/origin');

const call = (command, stdout) => ({ tool_name: 'Bash', tool_input: { command }, tool_response: { stdout, stderr: '' },
  session_id: '3f2a9c1e-0000-4000-8000-000000000001', cwd: '/home/dev/widgets', transcript_path: '/home/dev/.claude/projects/-home-dev-widgets/3f2a9c1e-0000-4000-8000-000000000001.jsonl' });

test('only a gh pr create that printed a PR URL counts', () => {
  assert.strictEqual(createdPrUrl(call('gh pr create --fill', 'https://github.com/acme/widgets/pull/42\n')), 'https://github.com/acme/widgets/pull/42');
  assert.strictEqual(createdPrUrl(call('cd x && gh pr create --title t --body b', 'Creating...\nhttps://github.com/acme/widgets/pull/7\n')), 'https://github.com/acme/widgets/pull/7');
  assert.strictEqual(createdPrUrl(call('gh pr view 42', 'https://github.com/acme/widgets/pull/42')), null);
  assert.strictEqual(createdPrUrl(call('gh pr create', 'error: no commits')), null);
  assert.strictEqual(createdPrUrl({ tool_name: 'Read', tool_input: { command: 'gh pr create' } }), null);
});

test('the record round-trips through kestrel, and is added once', () => {
  const m = originMarker(call('gh pr create', ''), { KESTREL_MACHINE: 'desktop' }, new Date('2026-11-20T01:02:03Z'));
  assert.deepStrictEqual(parseOrigin(`Body text\n\n${m}\n`), {
    host: 'desktop', session: '3f2a9c1e-0000-4000-8000-000000000001', cwd: '/home/dev/widgets',
    transcript: '/home/dev/.claude/projects/-home-dev-widgets/3f2a9c1e-0000-4000-8000-000000000001.jsonl', at: '2026-11-20T01:02:03.000Z',
  });
  const once = withMarker('Body text\n', m);
  assert.strictEqual(once, `Body text\n\n${m}\n`);
  assert.strictEqual(withMarker(once, m), null);
  assert.strictEqual(withMarker('', m), `\n\n${m}\n`);
});
