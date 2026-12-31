'use strict';
// The pr-origin hook (design 530, "Where a PR was made").
const test = require('node:test'); const assert = require('node:assert');
const { createdPrUrl, originOf, originMarker, withMarker, LOG } = require('../hooks/pr-origin');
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
  assert.strictEqual(createdPrUrl({ ...call('gh pr create', 'https://github.com/acme/widgets/pull/42'), tool_name: 'Read' }), null);
  // the new PR's address is the last: one that was there already may stand before it
  assert.strictEqual(createdPrUrl(call('gh pr list; gh pr create --fill', 'https://github.com/acme/widgets/pull/7\nhttps://github.com/acme/widgets/pull/42\n')), 'https://github.com/acme/widgets/pull/42');
});

test('the record round-trips through kestrel, and is added once', () => {
  const m = originMarker(originOf(call('gh pr create', ''), { KESTREL_MACHINE: 'desktop' }, new Date('2026-11-20T01:02:03Z')));
  assert.deepStrictEqual(parseOrigin(`Body text\n\n${m}\n`), {
    host: 'desktop', session: '3f2a9c1e-0000-4000-8000-000000000001', cwd: '/home/dev/widgets',
    transcript: '/home/dev/.claude/projects/-home-dev-widgets/3f2a9c1e-0000-4000-8000-000000000001.jsonl', at: '2026-11-20T01:02:03.000Z',
  });
  const once = withMarker('Body text\n', m);
  assert.strictEqual(once, `Body text\n\n${m}\n`);
  assert.strictEqual(withMarker(once, m), null);
  assert.strictEqual(withMarker('', m), `\n\n${m}\n`);
});

// ---- the record on GitHub, with a gh of the tests' own (fakeGh.js) ----

const fs = require('node:fs'); const { spawnSync } = require('node:child_process');
const HOOK = nodePath.join(__dirname, '..', 'hooks', 'pr-origin.js');
const URL = 'https://github.com/acme/widgets/pull/42';
const CREATED = call('gh pr create --fill', `${URL}\n`);

/**
 * A home with that gh in it, signed in as dev and as sam. `pr`: acme/widgets#42, a private repository's, opened by dev,
 * the account gh is on, who can edit it, but for what is given; `state`: what else that gh has.
 *  - hook(): Claude's call of the hook, for a `gh pr create` that made the PR; its answer
 *  - said(): the log's lines, once the half that asks GitHub has written one
 *  - apply(): that half by itself, run to its end; the log's lines
 *  - pr(), body(), calls(): the PR now, its description, and what gh was asked, as whom
 *  - wrote(): who tried to write to the PR
 */
function world(t, pr = {}, state = {}) {
  const dir = fs.mkdtempSync(nodePath.join(nodeOs.tmpdir(), 'aw-pr-origin-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const at = (name) => nodePath.join(dir, name), log = at('.cache/agentic-works/pr-origin.log');
  const read = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch (_) { return ''; } };
  const lines = () => read(log).trimEnd().split('\n').map((l) => l.replace(/^\S+ /, ''));
  fs.mkdirSync(at('bin'));
  fs.writeFileSync(at('bin/gh'), `#!/bin/sh\nexec '${process.execPath}' '${nodePath.join(__dirname, 'fakeGh.js')}' "$@"\n`, { mode: 0o755 });
  fs.writeFileSync(at('gh.json'), JSON.stringify({ active: 'dev', tokens: { dev: 'token-of-dev', sam: 'token-of-sam' }, ...state,
    prs: { 'acme/widgets/42': { body: 'Body text\n', private: true, user: 'dev', read: ['dev'], edit: ['dev'], ...pr } } }));
  const env = { PATH: at('bin'), HOME: dir, USERPROFILE: dir, FAKE_GH: at('gh.json'), KESTREL_MACHINE: 'desktop' };
  return {
    at, env,
    hook: () => spawnSync(process.execPath, [HOOK], { input: JSON.stringify(CREATED), encoding: 'utf8', timeout: 10000, env }),
    said: async () => {
      for (const until = Date.now() + 10000; !read(log); await new Promise((r) => setTimeout(r, 10))) assert.ok(Date.now() < until, 'nothing in the log');
      return lines();
    },
    apply: () => {
      const { status, stderr } = spawnSync(process.execPath, [HOOK, '--apply', URL, JSON.stringify(originOf(CREATED, env))],
        { encoding: 'utf8', timeout: 10000, env });
      assert.deepStrictEqual([status, stderr], [0, '']);
      return lines();
    },
    pr: () => JSON.parse(read(at('gh.json'))).prs['acme/widgets/42'],
    body() { return this.pr().body; },
    calls: () => read(at('gh.json.calls')).trimEnd().split('\n').filter(Boolean),
    wrote() { return this.calls().filter((c) => /PATCH|edit/.test(c)).map((c) => c.split(' ')[0]); },
  };
}

test("the record goes on the PR though this gh can't edit a PR's text, as Ubuntu's can't", async (t) => {
  for (const before of ['Body text\n', null]) {
    const w = world(t, { body: before });
    assert.deepStrictEqual([w.hook().status, await w.said()], [0, [`${URL}: recorded`]]);
    const { at, ...record } = parseOrigin(w.body());
    assert.deepStrictEqual(record, { host: 'desktop', session: CREATED.session_id, cwd: CREATED.cwd, transcript: CREATED.transcript_path });
    assert.ok(Math.abs(Date.now() - Date.parse(at)) < 60000, at);
    assert.ok(w.body().startsWith(before ? 'Body text\n\n<!-- pr-origin: ' : '\n\n<!-- pr-origin: '), w.body());
    assert.deepStrictEqual({ ...w.pr(), body: null }, { body: null, private: true, user: 'dev', read: ['dev'], edit: ['dev'] }, 'nothing else is written');
  }
});

test('a PR that another account signed in to gh opened is recorded as that one', (t) => {
  const last = { tokens: { dev: 'token-of-dev', kim: 'token-of-kim', sam: 'token-of-sam' } };
  const three = { tokens: { dev: 'token-of-dev', sam: 'token-of-sam', kim: 'token-of-kim' } };
  for (const [can, state, kim] of [[['sam']], [['dev', 'sam']], [['kim', 'sam'], last, true], [['kim', 'sam'], three, false],
    [['sam'], { ...last, expired: ['kim'] }, true], [['sam'], { ...last, expired: ['kim'], newest: true }, true]]) {
    const w = world(t, { user: 'sam', read: can, edit: can }, state);
    assert.deepStrictEqual(w.apply(), [`${URL}: recorded as sam`]);
    assert.strictEqual(parseOrigin(w.body()).session, CREATED.session_id);
    assert.deepStrictEqual(w.wrote(), ['sam']);
    if (state) assert.strictEqual(w.calls().some((c) => c.startsWith('kim ')), kim, 'the one that opened it is the last asked');
  }
});

test('only the account that opened a PR writes to it, since GitHub shows who edited it', (t) => {
  // nobody else is asked, and the PR's text is read just before it is written
  let w = world(t, { read: ['dev', 'sam'], edit: ['dev', 'sam'] });
  assert.deepStrictEqual(w.apply(), [`${URL}: recorded`]);
  assert.deepStrictEqual(w.calls().map((c) => c.replace(' --hostname github.com', '')),
    ['dev api user', 'dev api repos/acme/widgets/pulls/42', 'dev api --method PATCH repos/acme/widgets/pulls/42 --input -']);
  // dev's edit fails, and sam could make it
  w = world(t, { read: ['dev', 'sam'], edit: ['sam'] });
  assert.deepStrictEqual(w.apply(), [`${URL}: not recorded. As gh is: gh: Must have admin rights to Repository. (HTTP 403). As sam: dev opened it`]);
  assert.deepStrictEqual([w.body(), w.wrote()], ['Body text\n', ['dev']]);
  // somebody else's PR, whose address gh printed: one there already for the branch, say
  w = world(t, { user: 'kim', read: ['dev', 'sam'], edit: ['dev', 'sam'] });
  assert.deepStrictEqual(w.apply(), [`${URL}: not recorded. As gh is: kim opened it. As sam: kim opened it`]);
  assert.deepStrictEqual([w.body(), w.wrote()], ['Body text\n', []]);
});

test('a PR opened long before the call is left alone: that call only printed its address', (t) => {
  const ago = (minutes) => new Date(Date.now() - minutes * 60000).toISOString();
  // a call that went on long after it had opened its PR
  const long = world(t, { opened: ago(55) });
  assert.deepStrictEqual(long.apply(), [`${URL}: recorded`]);
  // one that looked for `gh pr create` in old chats and listed PRs: his own, somebody else's, or one that only another
  // account of his can see
  const opened = ago(65);
  for (const pr of [{}, { user: 'kim' }, { user: 'sam', read: ['sam'], edit: ['sam'] }]) {
    const w = world(t, { opened, read: ['dev', 'sam'], edit: ['dev', 'sam'], ...pr });
    assert.deepStrictEqual(w.apply(), [`${URL}: opened ${opened}, so not in this call`]);
    assert.deepStrictEqual([w.body(), w.wrote()], ['Body text\n', []]);
    assert.strictEqual(w.calls().some((c) => c.startsWith('sam ')), pr.user === 'sam', 'one account that sees it is enough');
  }
});

test("a PR that has a record keeps it: nothing is written, by any account", (t) => {
  const body = `Body text\n\n${originMarker(originOf(CREATED, { KESTREL_MACHINE: 'pod' }))}\n`;
  const w = world(t, { body, read: ['dev', 'sam'], edit: ['sam'] });
  assert.deepStrictEqual(w.apply(), [`${URL}: already has a pr-origin record`]);
  assert.strictEqual(w.body(), body);
  assert.deepStrictEqual(w.wrote(), []);
});

test("in a public repository, where anybody can read it, the record is the chat's id and the time alone", (t) => {
  const w = world(t, { private: false });
  assert.deepStrictEqual(w.apply(), [`${URL}: recorded`]);
  const { at, ...record } = parseOrigin(w.body());
  assert.deepStrictEqual(record, { host: null, session: CREATED.session_id, cwd: null, transcript: null });
  assert.ok(Date.parse(at));
  const text = Buffer.from(/pr-origin: (\S+)/.exec(w.body())[1], 'base64').toString();
  assert.ok(!/desktop|home|widgets/.test(text), text);
});

test("when no account can, the log says in one line what GitHub answered each, once, and holds no token", (t) => {
  // kim's login has run out, and lee's has no token to give
  const w = world(t, { user: 'sam', read: ['sam'], edit: [] },
    { tokens: { dev: 'token-of-dev', sam: 'token-of-sam', kim: 'token-of-kim', lee: '' }, expired: ['kim'] });
  assert.deepStrictEqual(w.apply(), [`${URL}: not recorded. As gh is: gh: Not Found (HTTP 404). As sam: gh: Must have admin rights to Repository. (HTTP 403). `
    + 'As kim: gh: Bad credentials (HTTP 401) Try authenticating with:  gh auth login']);
  assert.strictEqual(w.body(), 'Body text\n');
});

test('with no gh the log says so', (t) => {
  const w = world(t);
  fs.rmSync(w.at('bin/gh'));
  assert.deepStrictEqual(w.apply(), [`${URL}: not recorded. As gh is: spawnSync gh ENOENT`]);
});

test('Claude has its answer before GitHub is asked, and nothing to read in it', async (t) => {
  const w = world(t, {}, { wait: 'go' });
  fs.writeFileSync(w.at('gh.json'), fs.readFileSync(w.at('gh.json'), 'utf8').replace('"wait":"go"', `"wait":${JSON.stringify(w.at('go'))}`));
  const { status, stdout, stderr, error } = w.hook();
  assert.deepStrictEqual([status, stdout, stderr, error], [0, '', '', undefined], 'and the half that asks holds none of its output open');
  assert.strictEqual(w.body(), 'Body text\n', 'gh has yet to answer');
  fs.writeFileSync(w.at('go'), '');
  assert.deepStrictEqual(await w.said(), [`${URL}: recorded`]);
});
