'use strict';
// A gh for the pr-origin hook's tests (prOriginHook.test.js), so none of them asks GitHub. The file FAKE_GH names holds
// its accounts ({ active, tokens: { login: token } }) and its PRs ({ 'acme/widgets/42': { body, private, user, opened, read,
// edit } }, `user` the login that opened it, `opened` when, just now if it says nothing, `read` and `edit` those that can).
// `expired` lists the logins that have run out, and `wait` names a file it answers nothing before; a login whose token is
// empty has none to give. What it is asked goes in <FAKE_GH>.calls. It says what gh 2.45, Ubuntu's, says: its `gh pr edit`
// fails on every PR. With `newest` its `gh auth status` is the newest gh's (2.108), which says all of it on stderr once a
// login has run out. Another GitHub is its own: github.com has to be named.
const fs = require('node:fs');

const file = process.env.FAKE_GH, args = process.argv.slice(2);
const state = JSON.parse(fs.readFileSync(file, 'utf8'));
const fail = (text) => { process.stderr.write(`${text}\n`); process.exit(1); };
const after = (name) => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
/** Who asks: the token's own account when there is one, as in gh. */
const token = process.env.GH_TOKEN;
const by = token ? Object.keys(state.tokens).find((l) => state.tokens[l] === token) : state.active;
const expired = (login) => (state.expired || []).includes(login);

fs.appendFileSync(`${file}.calls`, `${by} ${args.join(' ')}\n`);
while (state.wait && !fs.existsSync(state.wait)) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);

/** The PR `key` names, for one who can see it. */
function pr(key) {
  const p = state.prs[key];
  if (!p || !p.read.includes(by)) {
    if (args[0] === 'api') fail('gh: Not Found (HTTP 404)');
    fail("GraphQL: Could not resolve to a Repository with the name 'acme/widgets'. (repository)");
  }
  return p;
}

if (args[0] !== 'pr' && after('--hostname') !== 'github.com') fail('gh: Not Found (ghe.example.com, HTTP 404)');
if (args[0] === 'auth' && args[1] === 'status') {
  const said = (l) => (expired(l) ? `  X Failed to log in to github.com account ${l} (keyring)\n  - Active account: ${l === state.active}\n`
    : `  ✓ Logged in to github.com account ${l} (keyring)\n  - Active account: ${l === state.active}\n  - Token: ********\n`);
  const failed = Object.keys(state.tokens).some(expired);
  (failed && state.newest ? process.stderr : process.stdout).write(`github.com\n${Object.keys(state.tokens).map(said).join('\n')}`);
  process.exitCode = failed ? 1 : 0;
} else if (args[0] === 'auth' && args[1] === 'token') {
  const login = after('--user') || state.active;
  if (!state.tokens[login]) fail(`no oauth token found for github.com account ${login}`);
  process.stdout.write(`${token && !after('--user') ? token : state.tokens[login]}\n`);
} else if (args[0] === 'pr') {
  const p = pr(args[2].split('/').slice(3).join('/').replace('/pull/', '/'));
  if (args[1] === 'edit') {
    fail('GraphQL: Projects (classic) is being deprecated in favor of the new Projects experience. '
      + '(repository.pullRequest.projectCards)');
  }
  process.stdout.write(`${p.body || ''}\n`);
} else if (args[0] === 'api') {
  if (expired(by)) fail('gh: Bad credentials (HTTP 401)\nTry authenticating with:  gh auth login');
  const at = args.find((a) => a.startsWith('repos/'));
  if (!at && args.includes('user')) process.stdout.write(JSON.stringify({ login: by }));
  else {
    const p = pr(at.replace(/^repos\//, '').replace('/pulls/', '/'));
    if (after('--method') === 'PATCH') {
      if (!p.edit.includes(by)) fail('gh: Must have admin rights to Repository. (HTTP 403)');
      Object.assign(p, JSON.parse(fs.readFileSync(0, 'utf8')));
      fs.writeFileSync(file, JSON.stringify(state));
    }
    const base = { ref: 'main', repo: { name: 'widgets', private: p.private } };
    const created_at = p.opened || new Date().toISOString();
    process.stdout.write(JSON.stringify({ number: 42, user: { login: p.user }, created_at, body: p.body, base }));
  }
} else fail(`unknown command ${args.join(' ')}`);
