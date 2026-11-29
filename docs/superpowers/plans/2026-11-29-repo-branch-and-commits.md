# A repo tab's branch, and its commits: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use trivialpowers:subagent-driven-development (recommended) or trivialpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A repo's tab gets a branch, picked on the tab and kept per repo. The branch decides which PRs (those into it) and which commits (its own) the tab shows. The tab gains **Commits** and a commit's page, and a PR's or commit's page in front is what a chat is told you are looking at.

**Architecture:**
- **Repos part:** settles the tab's branch (`repoBranch.js`) and keeps it per repo in a file (`branchStore.js`). Reads branches and commits with its own REST client (`github.js`, `repoCommits.js`). Draws the links row, Commits and a commit's page (`repoPanel.js`, `media/repo.js`). Writes the page in front to a file for the chat (`pageFiles.js`).
- **PRs part:** `kestrel.repoPulls` takes a base, and the new `kestrel.repoBases` says where open PRs go.
- **Agents part:** adds the repo tab to the webview tabs a chat is told of. The label comes with the Repos part's answer, and `perch.frontChanged` says the page in front has changed.

**Tech Stack:**
- The VS Code extension API, in plain CommonJS JavaScript on Node.
- GitHub REST (the Repos part) and GraphQL (the PRs part).
- Tests: `node:test` in the PRs part, plain `assert` scripts in the Repos and Agents parts.

**Spec:** [note 109](../../notes/109-repo-branch-and-commits.md), on note [106](../../notes/106-repo-panel.md).

The design holds every design decision; this plan holds build steps and
code-level names only, and is deleted when the work merges. If a decision
changes during the build, change the design in the same commit.

## Global Constraints

- **The folder is never touched.** Nothing here runs git, fetches, or writes inside a checkout. The header reads `.git/HEAD` for its line, as now, and nothing else reads the folder.
- **Public repo:**
  - No company names, no lowercase company name, and no old name of the project. `test/noCompanyNames.test.js` and `test/noOldName.test.js` check this.
  - Tests use `acme/widgets` and `acme/gears`, with the logins `lee` and `mina`.
- **Code and tests:**
  - No new dependencies: plain CommonJS and Node's built-ins only.
  - The PRs part's tests use `node:test`.
  - The Repos and Agents parts' tests are plain `assert` scripts that end by printing `… OK`. Each new Repos test file is added to `test:offline` in `parts/repos/package.json`.
- **Internal commands,** declared in no package.json: `kestrel.repoBases`, `gannet.activeRepoPageFile` and `perch.frontChanged`.
- **A branch name** (`isBranch`) is a string of 1 to 255 characters that:
  - has no space, no control character, and none of `~ ^ : ? * [ \`;
  - has no `..`, `@{` or `//`;
  - does not begin with `-` or `/`;
  - has no `/`-separated part that begins with `.` or ends with `.lock`;
  - does not end with `/` or `.`.

  The rule lives in `parts/repos/src/branchStore.js` and, the same rule, in `parts/pull-requests/src/repoView.js`; each copy's comment names the other.
- **A commit's hash** (`isSha`) is 7 to 40 characters of `0-9a-f`.
- **Limits:**
  - 30 PRs, as now.
  - Where open PRs go is counted over the newest 100.
  - 30 commits.
  - 1000 branches behind **Another branch…**.
  - 50 files on a commit's page.
- **Files:**
  - `~/.config/agentic-works/repo-branches.json`, mode 0600.
  - `~/.cache/agentic-works/repo-pages/`: folders 0700, files 0600.
  - Both are written to a temporary file beside the target, then renamed over it.
- **Copy, exactly:**
  - **Links row:** `PRs` · `Commits`, then `into` (on PRs) or `on` (on Commits) before the chooser.
  - **Chooser options:**
    - the branch shown: its name;
    - any other branch: `develop · 12 PRs`, `main · 1 PR`, or its name alone when no open PR goes into it;
    - last: `Another branch…`.
  - **Quick pick:** the placeholder is `Which branch of acme/widgets?`. When the branches can't be read, it has one item, `Couldn't read acme/widgets's branches`, whose detail is the reason.
  - **Empty and missing:** `No open PRs into develop.`, `No commits on develop.` and `develop isn't on GitHub.`
  - **More lines:** `More commits on GitHub ↗`; on a commit's page, `and 12 more files on GitHub ↗`.
  - **A commit's page:**
    - top row: `← Commits`, `#47`, `Open on GitHub ↗`;
    - title: the headline, then the 7-character hash;
    - meta: `lee committed to develop 2 hours ago · +84 −12 in 3 files`, with `300+ files` when GitHub has more than one page of files.
  - **Sidebar button title:** `PRs and Commits`, or `Commits` with the PRs part off.
  - **Chat labels:** `commit` and `PR`. The repo tab's own label, used when an answer has none, is `GitHub page`.
  - **Errors** (`wordsOf`):
    - auth: ``This tab reads GitHub with gh. Sign in with `gh auth login` as lee.``
    - sso: `acme needs SSO authorization.`, with GitHub's link.
    - rate: `GitHub's limit is used up; it resets at 3:45 PM.`, or `GitHub's limit is used up; try again later.`
    - empty: `acme/widgets has no commits yet.`
    - notFound: `GitHub has no acme/widgets that lee can read.`
    - anything else: GitHub's own words.
- **Commits:** one per task on `works2` in `/git/agentic-works/.worktrees/works2`. Each message ends with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Nothing is pushed.
- **Done means:** each task ends with `make test`, run from the worktree's root, exiting 0.

## Review Focus

1. **A branch with a slash,** `release/2026.1`. It is kept as a path separator in GitHub's REST paths, and encoded in `?sha=` and in the pulls search. It must survive the chooser and the file. Tests: Task 3 (`hasBranch`'s URL), Task 4 (a pick, the pulls link), Task 5 (`listCommits`' URL, the commits link).
2. **A hand-edited `repo-branches.json`:** not JSON, an array, a value that is no branch, a key in another case.
   - Expected: entries that are no branch are passed over, and a key in any case is the repo's.
   - A file that is not a JSON object keeps nothing and is never written over.
   - Tests: Task 2.
3. **A pick or a move while a reading is out.** The late answer is never drawn under the new branch, and it names no page and writes no file. Tests: Task 4 (a pick), Task 8 (a page's file).
4. **After a reload, the PRs part starts after the Repos part.** The tab still starts where most open PRs go, not on the default branch. Tests: Task 4 (the deserializer, with the PRs part registered late).
5. **An organization behind SSO.** Settling and Commits say so, with the link to authorize. Tests: Task 3 (settling), Task 5 (Commits).

---

### Task 1: The PRs part: open PRs into a branch, and where open PRs go

**Files:**
- Modify: `parts/pull-requests/src/github.js`: `REPO_PULLS_QUERY` (:54) and `repoPulls` (:321); add `REPO_BASES_QUERY` and `repoBases`.
- Modify: `parts/pull-requests/src/repoView.js`: `repoPulls` (:98); add `isBranch` and `repoBases`.
- Modify: `parts/pull-requests/src/extension.js:84-87`: register `kestrel.repoBases`.
- Test: `parts/pull-requests/test/github.test.js`, `parts/pull-requests/test/repoView.test.js`, `parts/pull-requests/test/host.test.js:268`.

**Interfaces:**
- Produces:
  - `kestrel.repoPulls({ repo, account, base? })`: as now; with `base`, only the open PRs into it. A `base` that is no branch gets `badSpec()`, and nothing is read.
  - `kestrel.repoBases({ repo, account })` returns `{ ok: true, bases: [{ name, count }], total }` or `{ ok: false, error }`. `bases` is counted over the newest 100 open PRs, the most first and ties by name, with names that are no branch left out. `total` is the repo's open PRs.
  - On the client: `repoPulls(token, { owner, name, base })`, whose variables carry `base` only when it is a string, and `repoBases(token, { owner, name })`, which returns `{ bases, total }`.

- [ ] **Step 1: Write the failing tests**

```js
// github.test.js
test('repoPulls with a base asks for the open PRs into it alone', async () => {
  const f = fake(ok({ data: { repository: { pullRequests: { totalCount: 0, nodes: [] } }, rateLimit: RL } }));
  await createClient({ request: f.request }).repoPulls('tok', { ...WIDGETS, base: 'release/2026.1' });
  assert.deepStrictEqual(f.calls[0].body.variables, { owner: 'acme', name: 'widgets', base: 'release/2026.1' });
  assert.match(f.calls[0].body.query, /\$base: String\)/);
  assert.match(f.calls[0].body.query, /baseRefName: \$base/);
});
test('repoBases counts where the newest 100 open PRs go, the most first', async () => {
  const nodes = ['develop', 'main', 'develop', 'release', 'develop', 'main'].map((b) => ({ baseRefName: b }));
  const f = fake(ok({ data: { repository: { pullRequests: { totalCount: 140, nodes } }, rateLimit: RL } }));
  const r = await createClient({ request: f.request }).repoBases('tok', WIDGETS);
  assert.deepStrictEqual(f.calls[0].body.variables, { owner: 'acme', name: 'widgets' });
  assert.match(f.calls[0].body.query, /pullRequests\(states: OPEN, first: 100, orderBy: \{ field: UPDATED_AT, direction: DESC \}\)/);
  assert.deepStrictEqual(r, { bases: [{ name: 'develop', count: 3 }, { name: 'main', count: 2 }, { name: 'release', count: 1 }], total: 140 });
});
// repoView.test.js: setup() takes `bases`; the fake client's repoBases records into calls.bases
test('repoPulls passes a base on, and refuses one that is no branch', async () => {
  const { view, calls } = setup({ list: { prs: [], total: 0 } });
  await view.repoPulls({ repo: 'acme/widgets', account: 'lee', base: 'release/2026.1' });
  assert.deepStrictEqual(calls.list, [['tok-lee', { owner: 'acme', name: 'widgets', base: 'release/2026.1' }]]);
  for (const base of ['', 'a b', '-x', 'a..b', 'x.lock', 'a//b', '.x', 7]) {
    assert.strictEqual((await view.repoPulls({ repo: 'acme/widgets', account: 'lee', base })).ok, false, String(base));
  }
  assert.strictEqual(calls.list.length, 1, 'nothing is read for a bad base');
});
test('repoBases says where open PRs go, read with the account given', async () => {
  const { view, calls } = setup({ bases: { bases: [{ name: 'develop', count: 12 }, { name: 'a b', count: 2 }, { name: 'main', count: 1 }], total: 15 } });
  assert.deepStrictEqual(await view.repoBases({ repo: 'acme/widgets', account: 'lee' }),
    { ok: true, bases: [{ name: 'develop', count: 12 }, { name: 'main', count: 1 }], total: 15 });
  assert.deepStrictEqual(calls.bases, [['tok-lee', { owner: 'acme', name: 'widgets' }]]);
});
```

In `host.test.js:268-270`, the test becomes "activate registers the five commands", and `'kestrel.repoBases'` joins the list of ids.

- [ ] **Step 2: Run them and see them fail**

Run: `cd /git/agentic-works/.worktrees/works2/parts/pull-requests && node --test test/github.test.js test/repoView.test.js test/host.test.js`
Expected: FAIL. `repoBases is not a function`, and the variables have no `base`.

- [ ] **Step 3: Implement**
  - `REPO_PULLS_QUERY` becomes `query($owner: String!, $name: String!, $base: String)`, with `pullRequests(states: OPEN, baseRefName: $base, first: 30, orderBy: …)`. With no `base` the variable is left out, which GitHub reads as no filter.
  - `REPO_BASES_QUERY` reads `pullRequests(states: OPEN, first: 100, orderBy: { field: UPDATED_AT, direction: DESC }) { totalCount nodes { baseRefName } }` plus `${RATE}`. Send it as `repoPulls` is sent: `'partial', { sso: true }`.
  - Add `isBranch` to `repoView.js`, following the Global Constraints rule.
  - `repoBases(spec)` validates as `repoPulls` does and goes through `read()`.
  - Register `kestrel.repoBases` next to `kestrel.repoPulls`.

- [ ] **Step 4: Run them and see them pass**

Run: `cd /git/agentic-works/.worktrees/works2/parts/pull-requests && npm test`
Expected: PASS, with 0 failures.

- [ ] **Step 5: Commit**

```bash
cd /git/agentic-works/.worktrees/works2 && make test && git add parts/pull-requests && git commit -m "PRs part: a repo's open PRs into one branch, and where its open PRs go (note 109)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 2: Branch names, and the file that keeps each repo's branch

**Files:**
- Create: `parts/repos/src/branchStore.js`
- Test: `parts/repos/test/branchStore.test.js`, which is new. Add it to `test:offline`.

**Interfaces:**
- Produces:
  - `isBranch(name) → boolean`.
  - `DEFAULT_FILE`: `path.join(os.homedir(), '.config', 'agentic-works', 'repo-branches.json')`.
  - `createBranchStore({ file = DEFAULT_FILE, fs = require('fs') } = {})` returns `{ get(repo) → string | null, set(repo, branch) → boolean }`. Neither method ever throws.
    - `get`: the repo's entry, whatever case its key is in, when it is a branch name.
    - `set`: writes the repo under its name in lower case and drops its other spellings. Other repos' entries stay. It writes to a temporary file and renames it over. It returns false for no branch, for a file that exists but is not a JSON object (left as it was), or for a write that fails.

- [ ] **Step 1: Write the failing test**

```js
const { isBranch, createBranchStore, DEFAULT_FILE } = require('../src/branchStore.js');
assert.strictEqual(DEFAULT_FILE, path.join(os.homedir(), '.config', 'agentic-works', 'repo-branches.json'));
for (const n of ['main', 'develop', 'release/2026.1', 'feature/a-b_c', 'v1.2.3', 'fix/"q"&<x>']) assert.ok(isBranch(n), n);
for (const n of ['', ' ', 'a b', '-x', '/x', 'x/', 'x.', 'a..b', 'a//b', '.x', 'a/.b', 'x.lock', 'a/x.lock/b', 'a@{b',
  'a~1', 'a^', 'a:b', 'a?', 'a*', 'a[b', 'a\\b', 'a\tb', 'x'.repeat(256), 7, null]) assert.ok(!isBranch(n), JSON.stringify(n));

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'branch-store-'));
const file = path.join(dir, 'conf', 'repo-branches.json');
const s = createBranchStore({ file });
assert.strictEqual(s.get('acme/widgets'), null, 'no file: nothing kept');
assert.strictEqual(s.set('Acme/Widgets', 'develop'), true);
assert.deepStrictEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { 'acme/widgets': 'develop' }, 'by the name in lower case');
assert.strictEqual(fs.statSync(file).mode & 0o777, 0o600);
assert.strictEqual(s.get('ACME/widgets'), 'develop');
assert.strictEqual(s.set('acme/gears', 'release/2026.1'), true);
assert.deepStrictEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { 'acme/widgets': 'develop', 'acme/gears': 'release/2026.1' });
assert.deepStrictEqual(fs.readdirSync(path.dirname(file)), ['repo-branches.json'], 'no temporary file left');
assert.strictEqual(s.set('acme/widgets', 'a b'), false, 'no branch: nothing written');

// a hand-edited file: what is no branch is passed over, a key in any case is the repo's
fs.writeFileSync(file, JSON.stringify({ 'acme/widgets': 'a b', 'acme/gears': 'main', 'Acme/Tools': 'dev' }));
assert.strictEqual(s.get('acme/widgets'), null);
assert.strictEqual(s.get('acme/gears'), 'main');
assert.strictEqual(s.get('acme/tools'), 'dev');
assert.strictEqual(s.set('acme/tools', 'main'), true);
assert.deepStrictEqual(Object.keys(JSON.parse(fs.readFileSync(file, 'utf8'))).sort(), ['acme/gears', 'acme/tools', 'acme/widgets']);
// a file that is no JSON object is left alone, never written over
for (const text of ['{not json', '[]', '"main"', 'null']) {
  fs.writeFileSync(file, text);
  assert.strictEqual(s.get('acme/gears'), null, text);
  assert.strictEqual(s.set('acme/gears', 'main'), false, text);
  assert.strictEqual(fs.readFileSync(file, 'utf8'), text, 'left as it was');
}
// a file that cannot be written: false, nothing thrown
fs.writeFileSync(path.join(dir, 'a-file'), '');
const blocked = createBranchStore({ file: path.join(dir, 'a-file', 'repo-branches.json') });
assert.strictEqual(blocked.set('acme/widgets', 'main'), false);
assert.strictEqual(blocked.get('acme/widgets'), null);
console.log('BRANCH STORE OK');
```

- [ ] **Step 2: Run it and see it fail**

Run: `cd /git/agentic-works/.worktrees/works2/parts/repos && node test/branchStore.test.js`
Expected: FAIL with `Cannot find module '../src/branchStore.js'`.

- [ ] **Step 3: Implement `branchStore.js`**
  - The temporary file is `${file}.${process.pid}.tmp`, written with `{ mode: 0o600 }` and removed if the rename fails.
  - The parent folder is made with `recursive: true` when it is missing, and is not chmodded.
  - The JSON is written with 2-space indents and a final newline.

- [ ] **Step 4: Run it and see it pass**

Run: `cd /git/agentic-works/.worktrees/works2/parts/repos && node test/branchStore.test.js`
Expected: `BRANCH STORE OK`.

- [ ] **Step 5: Commit**

```bash
cd /git/agentic-works/.worktrees/works2 && make test && git add parts/repos && git commit -m "Repos: branch names, and the file that keeps each repo's branch (note 109)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 3: Which branch a tab starts on, and what it offers

**Files:**
- Create: `parts/repos/src/repoBranch.js`
- Modify: `parts/repos/src/github.js`: add `getRepo` and `hasBranch` to the client, and export `wordsOf`.
- Test: `parts/repos/test/repoBranch.test.js`, which is new; add it to `test:offline`. Also `parts/repos/test/github.test.js`.

**Interfaces:**
- Consumes: `isBranch` (Task 2).
- Produces:
  - Client `getRepo(owner, repo)`: GET `/repos/{owner}/{repo}`, returned as `mapRepo` (with `defaultBranch`).
  - Client `hasBranch(owner, repo, name) → boolean`: GET `/repos/{owner}/{repo}/branches/{encodePath(name)}`.
    - true when GitHub answers with a branch named exactly `name`;
    - false on 404, or when GitHub answers with another name (a renamed branch);
    - any other error is thrown.
  - `wordsOf(e, { repo, account }) → { kind, message, url? }`, in the words the Global Constraints give.
    - auth becomes kind `'noLogin'`.
    - sso keeps `e.ssoUrl` as `url`.
    - rate gives the time from `e.retryAt` as `toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })`.
  - `repoBranch.js`:
    - `THREE = ['main', 'develop', 'master']`.
    - `startBranch({ kept, bases, defaultBranch }) → string | null`.
    - `choicesOf({ present, bases, defaultBranch, kept, current }) → [{ name, count }]`.
    - `settle({ client, repo, account, kept, current, bases }) → Promise<{ branch, missing, choices, error }>`. `bases` is `[{ name, count }]`, or null when it wasn't read.
      - `branch` is `current` when given, else `startBranch(…)`.
      - `missing` is true only when `hasBranch` answered false for a kept or current branch; a failed reading is not missing.
      - `choices` comes from `choicesOf` with `present` read by `hasBranch` for THREE.
      - `error` is `wordsOf` of `getRepo`'s failure when `branch` is null, else null.
      - Everything is read at once.

- [ ] **Step 1: Write the failing tests**

```js
// github.test.js
{
  const f = fakeFetch(() => response(200, apiRepo(1)));
  assert.strictEqual((await createClient({ fetch: f, token: async () => TOKEN }).getRepo('acme', 'widgets')).defaultBranch, 'main');
  assert.strictEqual(f.calls[0].url, 'https://api.github.com/repos/acme/widgets');
}
{
  const f = fakeFetch((url) => (url.endsWith('/branches/release/2026.1') ? response(200, { name: 'release/2026.1' })
    : url.endsWith('/branches/old') ? response(200, { name: 'trunk' }) : response(404, { message: 'Branch not found' })));
  const c = createClient({ fetch: f, token: async () => TOKEN });
  assert.strictEqual(await c.hasBranch('acme', 'widgets', 'release/2026.1'), true);
  assert.strictEqual(f.calls[0].url, 'https://api.github.com/repos/acme/widgets/branches/release/2026.1', 'the slash kept');
  assert.strictEqual(await c.hasBranch('acme', 'widgets', 'gone'), false);
  assert.strictEqual(await c.hasBranch('acme', 'widgets', 'old'), false, 'renamed: GitHub answered with another branch');
  assert.strictEqual((await rejects(createClient({ fetch: fakeFetch(() => response(500, { message: 'boom' })), token: async () => TOKEN })
    .hasBranch('acme', 'widgets', 'main'))).kind, 'other');
}
{
  const W = (e) => wordsOf(e, { repo: 'acme/widgets', account: 'lee' });
  assert.deepStrictEqual(W(new GitHubError('auth', 401, 'x')), { kind: 'noLogin', message: 'This tab reads GitHub with gh. Sign in with `gh auth login` as lee.' });
  const sso = 'https://github.com/orgs/acme/sso?authorization_request=1';
  assert.deepStrictEqual(W(new GitHubError('sso', 403, 'x', { ssoUrl: sso })), { kind: 'sso', message: 'acme needs SSO authorization.', url: sso });
  assert.match(W(new GitHubError('rate', 403, 'x', { retryAt: new Date(Date.now() + 3600e3) })).message, /^GitHub's limit is used up; it resets at \d{1,2}:\d{2}/);
  assert.deepStrictEqual(W(new GitHubError('rate', 429, 'x')), { kind: 'rate', message: "GitHub's limit is used up; try again later." });
  assert.deepStrictEqual(W(new GitHubError('empty', 409, 'x')), { kind: 'empty', message: 'acme/widgets has no commits yet.' });
  assert.deepStrictEqual(W(new GitHubError('notFound', 404, 'x')), { kind: 'notFound', message: 'GitHub has no acme/widgets that lee can read.' });
  assert.deepStrictEqual(W(new GitHubError('other', 0, 'Could not reach GitHub: down')), { kind: 'other', message: 'Could not reach GitHub: down' });
}
```

```js
// repoBranch.test.js
const { THREE, startBranch, choicesOf, settle } = require('../src/repoBranch.js');
const { GitHubError } = require('../src/github.js');
assert.deepStrictEqual(THREE, ['main', 'develop', 'master']);
assert.strictEqual(startBranch({ kept: 'release', bases: [{ name: 'develop', count: 12 }], defaultBranch: 'main' }), 'release');
assert.strictEqual(startBranch({ kept: null, bases: [{ name: 'main', count: 1 }, { name: 'develop', count: 12 }], defaultBranch: 'main' }), 'develop');
assert.strictEqual(startBranch({ kept: null, bases: [{ name: 'b', count: 3 }, { name: 'main', count: 3 }], defaultBranch: 'main' }), 'main', 'a tie: the default');
assert.strictEqual(startBranch({ kept: null, bases: [{ name: 'b', count: 3 }, { name: 'a', count: 3 }], defaultBranch: 'main' }), 'a', 'then the name first in order');
assert.strictEqual(startBranch({ kept: null, bases: [], defaultBranch: 'trunk' }), 'trunk');
assert.strictEqual(startBranch({ kept: null, bases: null, defaultBranch: 'trunk' }), 'trunk', 'the counts unread');
assert.strictEqual(startBranch({ kept: 'a b', bases: null, defaultBranch: null }), null);
assert.deepStrictEqual(choicesOf({ present: ['develop', 'main'], bases: [{ name: 'develop', count: 12 }, { name: 'release', count: 2 }, { name: 'main', count: 1 }],
  defaultBranch: 'trunk', kept: 'old', current: 'hotfix' }),
  [{ name: 'main', count: 1 }, { name: 'develop', count: 12 }, { name: 'release', count: 2 }, { name: 'trunk', count: 0 }, { name: 'old', count: 0 }, { name: 'hotfix', count: 0 }]);
assert.deepStrictEqual(choicesOf({ present: [], bases: null, defaultBranch: 'trunk', kept: null, current: 'trunk' }), [{ name: 'trunk', count: 0 }]);

const fake = (o = {}) => ({
  getRepo: async () => { if (o.repo instanceof Error) throw o.repo; return o.repo || { defaultBranch: 'main' }; },
  hasBranch: async (owner, repo, name) => { const v = (o.has || {})[name]; if (v instanceof Error) throw v; return v === true; },
});
const S = (client, rest) => settle({ client, repo: 'acme/widgets', account: 'lee', kept: null, current: null, bases: [], ...rest });
assert.deepStrictEqual(await S(fake({ has: { main: true, develop: true } }), { bases: [{ name: 'develop', count: 12 }, { name: 'main', count: 1 }] }),
  { branch: 'develop', missing: false, choices: [{ name: 'main', count: 1 }, { name: 'develop', count: 12 }], error: null });
const gone = await S(fake({ has: { main: true } }), { kept: 'develop' });
assert.deepStrictEqual([gone.branch, gone.missing, gone.choices.map((c) => c.name)], ['develop', true, ['main', 'develop']], 'kept, and gone: stays on it');
assert.strictEqual((await S(fake({ has: { develop: new GitHubError('other', 0, 'down') } }), { kept: 'develop' })).missing, false, 'a failed reading is not missing');
assert.strictEqual((await S(fake({ has: { main: true, hotfix: true } }), { kept: 'main', current: 'hotfix', bases: [{ name: 'main', count: 9 }] })).branch, 'hotfix');
assert.deepStrictEqual(await S(fake({ repo: { defaultBranch: 'trunk' } }), {}), { branch: 'trunk', missing: false, choices: [{ name: 'trunk', count: 0 }], error: null });
assert.deepStrictEqual(await S(fake({ repo: new GitHubError('other', 0, 'Could not reach GitHub: down') }), { bases: null }),
  { branch: null, missing: false, choices: [], error: { kind: 'other', message: 'Could not reach GitHub: down' } });
const ssoUrl = 'https://github.com/orgs/acme/sso?authorization_request=1';
assert.deepStrictEqual((await S(fake({ repo: new GitHubError('sso', 403, 'x', { ssoUrl }) }), { bases: null })).error,
  { kind: 'sso', message: 'acme needs SSO authorization.', url: ssoUrl }, 'behind SSO: why, with the link');
console.log('REPO BRANCH OK');
```

- [ ] **Step 2: Run them and see them fail**

Run: `cd /git/agentic-works/.worktrees/works2/parts/repos && node test/github.test.js; node test/repoBranch.test.js`
Expected: FAIL. `c.getRepo is not a function`, and `Cannot find module '../src/repoBranch.js'`.

- [ ] **Step 3: Implement the two client methods, `wordsOf`, and `repoBranch.js`**

`choicesOf` drops a name that is no branch. Its order:
1. THREE, those of them that are `present`, in THREE's order;
2. the other bases, the most PRs first, ties by name;
3. the default branch;
4. the kept branch;
5. the current branch.

Each name comes once, with its count from `bases`, or 0 when it has none.

- [ ] **Step 4: Run them and see them pass**

Run: `cd /git/agentic-works/.worktrees/works2/parts/repos && node test/github.test.js && node test/repoBranch.test.js`
Expected: each of them passes, and the second prints `REPO BRANCH OK`.

- [ ] **Step 5: Commit**

```bash
cd /git/agentic-works/.worktrees/works2 && make test && git add parts/repos && git commit -m "Repos: which branch a repo's tab starts on, and which it offers (note 109)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 4: The repo tab on a branch: the links row, the chooser, the PRs into it

**Files:**
- Modify: `parts/repos/src/repoPanel.js`: the options, tab state, `ask`, `read`, `onMessage`, `githubUrl`, `draw` and the deserializer.
- Modify: `parts/repos/src/github.js`: add `listBranches`.
- Modify: `parts/repos/src/extension.js:53`: pass `clientFor` (:38) and `branches: createBranchStore()`.
- Modify: `parts/repos/media/repo.js` and `parts/repos/media/repo.css`.
- Test: `parts/repos/test/repoPanel.test.js`, `parts/repos/test/repoPage.test.js`, `parts/repos/test/github.test.js`.

**Interfaces:**
- Consumes:
  - `kestrel.repoPulls` with `base`, and `kestrel.repoBases` (Task 1).
  - `createBranchStore` and `isBranch` (Task 2).
  - `settle`, `getRepo`, `hasBranch` and `wordsOf` (Task 3).
- Produces:
  - `createRepoPanels({ vscode, extensionUri, workspaceState, local, clientFor, branches, restoreWaitMs, pollMs, settleMs })`. `clientFor(login)` gives the Repos part's GitHub client; `branches` is `{ get, set }`.
  - Client `listBranches(owner, repo, { max = 1000 } = {}) → string[]`. It reads GET `/repos/{o}/{r}/branches?per_page=100` and follows `nextLink`. It keeps the names that pass `isBranch`, at most `max` of them, in GitHub's order.
  - The view posted is `{ type: 'draw', view: { header, links, want, body } }`.
    - `links` is `{ shown: 'prs', branch, choices }` while `want` is a list, and `null` on a page.
    - `want` is a copy of the tab's want.
  - Bodies, new or changed: `{ kind: 'list', pulls, total, login, branch }` and `{ kind: 'missing', branch }`. The error shows `tab.branchError` while the tab has no branch.
  - New tab state: `branch`, `choices`, `missing` and `branchError`.
  - Messages from the page: `{ type: 'branch', name }`, honoured only for a name in `tab.choices`, and `{ type: 'otherBranch' }`.
  - `read(tab, want, { waitMs = 0, settle = false } = {})`.
    - With `settle`, it first asks `kestrel.repoBases`, but only while `agenticWorks.pullRequests.enabled` is not false. It waits for the PRs part as the list does, then calls `settle` with `kept: branches.get(tab.repo)` and `current: tab.branch`.
    - `waitMs` is one budget for the whole reading.
    - The first reading of a tab settles: in `open` for a new tab or a changed account, and in the deserializer. So do `{ type: 'refresh' }` and every pick.
  - In `media/repo.js`: `linksHtml(links)`, `missingHtml(body)` and `stateOf(view)`.
    - `stateOf(view)` gives `{ repo }` or `{ repo, number }` from `view.want`. The webview's `draw()` saves it in place of today's rule, which reads the body.

- [ ] **Step 1: Write the failing tests**

`github.test.js`:
- `listBranches` follows two pages of `Link: rel="next"` and keeps `release/2026.1`.
- It stops at `max`.
- Its first URL is `https://api.github.com/repos/acme/widgets/branches?per_page=100`.

`repoPage.test.js`:

```js
const links = { shown: 'prs', branch: 'develop', choices: [{ name: 'main', count: 1 }, { name: 'develop', count: 12 }, { name: 'fix/"q"&<x>', count: 0 }] };
const l = R.linksHtml(links);
assert.ok(/<span class="on">PRs<\/span>/.test(l));
assert.ok(/into <select class="branch" data-act="branch"/.test(l));
assert.ok(l.includes('<option value="develop" selected>develop</option>'));
assert.ok(l.includes('<option value="main">main · 1 PR</option>'));
assert.ok(l.includes('<option value="fix/&quot;q&quot;&amp;&lt;x&gt;">fix/&quot;q&quot;&amp;&lt;x&gt;</option>'), 'escaped');
assert.ok(l.endsWith('<option value="">Another branch…</option></select></nav>'));
assert.ok(!R.linksHtml({ shown: 'prs', branch: null, choices: [] }).includes('<select'), 'no branch: no chooser');
assert.ok(R.listHtml({ kind: 'list', pulls: [], total: 0, login: 'lee', branch: 'develop' }, NOW).includes('No open PRs into develop.'));
assert.ok(R.missingHtml({ kind: 'missing', branch: 'develop' }).includes("develop isn't on GitHub."));
assert.deepStrictEqual(R.clickMessage({ act: 'branch', name: 'release/2026.1' }), { type: 'branch', name: 'release/2026.1' });
assert.deepStrictEqual(R.clickMessage({ act: 'branch', name: '' }), { type: 'otherBranch' });
const v = { header: HEAD, links, want: { kind: 'list' }, body: { kind: 'list', pulls: [], total: 0, login: 'lee', branch: 'develop' } };
assert.ok(R.viewHtml(v, NOW).includes('<nav class="links">'));
assert.ok(!R.viewHtml({ ...v, links: null }, NOW).includes('<nav class="links">'));
assert.deepStrictEqual(R.stateOf({ ...v, want: { kind: 'pull', number: 45 }, body: { kind: 'reading' } }), { repo: 'acme/widgets', number: 45 });
assert.deepStrictEqual(R.stateOf(v), { repo: 'acme/widgets' });
```

Here `HEAD` is a header with `repo: 'acme/widgets'`.

`repoPanel.test.js`:

The harness:
- A fake client: ``const clientFor = (login) => new Proxy({}, { get: (_, m) => (...a) => { ghCalls.push([m, login, ...a]); return gh[m](...a); } });``.
- `resetGh()` sets:
  - `gh.getRepo → { defaultBranch: 'main' }`;
  - `gh.hasBranch` true for `main`, `develop` and `release/2026.1`;
  - `gh.listBranches → ['develop', 'main', 'release/2026.1']`.
- A store, `createBranchStore({ file: BRANCHES })`, with `BRANCHES = path.join(root, 'conf', 'repo-branches.json')`.
- `prsPart` also registers `repoBases`.
- `reset()` sets `answers.repoBases = async () => ({ ok: true, bases: [{ name: 'main', count: 2 }], total: 2 })` and calls `resetGh()`.
- Every `createRepoPanels(…)` call in the file gains `clientFor, branches`.

Update what is already there to the new shapes:
- Every view has `links` and `want`.
- `repoPulls` specs carry `base: 'main'`.
- A settling reading's `calls` begin with `['repoBases', { repo, account }]`.

Then add these blocks, each with its own `createRepoPanels`:

```js
// none kept: on the branch most open PRs go into, its PRs listed; nothing written until a pick
answers.repoBases = async () => ({ ok: true, bases: [{ name: 'develop', count: 12 }, { name: 'main', count: 1 }], total: 13 });
await panels.open({ repo: 'acme/widgets', account: 'lee' }); const p = rec.panels.at(-1);
await until('the list', () => body(p).kind === 'list');
assert.deepStrictEqual(lastView(p).links, { shown: 'prs', branch: 'develop', choices: [{ name: 'main', count: 1 }, { name: 'develop', count: 12 }] });
assert.deepStrictEqual(calls.splice(0), [['repoBases', { repo: 'acme/widgets', account: 'lee' }], ['repoPulls', { repo: 'acme/widgets', account: 'lee', base: 'develop' }]]);
assert.strictEqual(fs.existsSync(BRANCHES), false);
// a pick: kept for the repo, its PRs read; the header as it was, the folder untouched
send(p, { type: 'branch', name: 'main' });
await until('main', () => body(p).kind === 'list' && body(p).branch === 'main');
assert.deepStrictEqual(JSON.parse(fs.readFileSync(BRANCHES, 'utf8')), { 'acme/widgets': 'main' });
assert.deepStrictEqual(lastView(p).header, HEADER);
assert.strictEqual(fs.readFileSync(path.join(WIDGETS, '.git', 'HEAD'), 'utf8'), 'ref: refs/heads/main\n');
// what the tab did not offer is ignored
const n = calls.length; send(p, { type: 'branch', name: 'evil' }); send(p, { type: 'branch', name: 'a b' }); await tick();
assert.strictEqual(calls.length, n);
// a pick while a reading is out: the late answer is never drawn
let release; answers.repoPulls = (spec) => (spec.base === 'develop' ? new Promise((r) => { release = () => r(PULLS); }) : PULLS);
send(p, { type: 'branch', name: 'develop' }); await until('asked', () => release);
send(p, { type: 'branch', name: 'main' }); await until('main again', () => body(p).branch === 'main');
release(); await tick();
assert.strictEqual(body(p).branch, 'main');
assert.ok(!posts(p).some((m) => m.view.links && m.view.body.branch && m.view.links.branch !== m.view.body.branch), 'never one branch named, another shown');
// the more line: the open PRs into the branch on GitHub
rec.opened.length = 0; send(p, { type: 'github', what: 'pulls' }); await tick();
assert.deepStrictEqual(rec.opened, [`https://github.com/acme/widgets/pulls?q=${encodeURIComponent('is:pr is:open base:main')}`]);
```

The remaining blocks:
- **"a kept branch GitHub no longer has":**
  - The file is `{ "acme/gears": "gone" }`.
  - The body is `{ kind: 'missing', branch: 'gone' }`, `links.branch` is `'gone'`, and `choices` includes `'gone'`.
  - There is no `repoPulls` call for acme/gears.
- **"the counts unread: the default; the default unread too: no branch, why, Try again":**
  - `answers.repoBases` answers `{ ok: false, error: { kind: 'other', message: 'x' } }`.
  - `gh.getRepo` throws `new GitHubError('other', 0, 'Could not reach GitHub: down')`.
  - The body is that error, `links.branch` is null, and nothing is listed.
  - Then `gh.getRepo` answers `{ defaultBranch: 'trunk' }` and `gh.hasBranch` is true for `trunk` alone. After `send(p, { type: 'refresh' })` the list's branch is `'trunk'`.
- **"Another branch…":** replace `vs.window.showQuickPick` and restore it after.
  - The first pick answers the `release/2026.1` item.
    - The placeholder is `'Which branch of acme/widgets?'`, and the labels are `['develop', 'main', 'release/2026.1']`.
    - The file keeps `release/2026.1`, and it is in `links.choices`.
    - A `repoPulls` call has `base: 'release/2026.1'`.
    - `{ type: 'github', what: 'pulls' }` then opens `` `https://github.com/acme/widgets/pulls?q=${encodeURIComponent('is:pr is:open base:release/2026.1')}` ``.
  - Then `gh.listBranches` throws.
    - The second quick pick's items are `[["Couldn't read acme/widgets's branches", 'Could not reach GitHub: down']]`, as label and detail.
    - Picking that item leaves `body(p).branch` as `'release/2026.1'`.
- **"a file that cannot be written: the pick holds for this tab alone":**
  - The store's file is under a plain file.
  - After a pick, the list's branch is the pick, and no error body is posted.
- **"after a reload, the PRs part a moment late: still where most open PRs go":**
  - `prsPart(false)` with `answers.repoBases` naming develop, then the serializer gets `{ repo: 'acme/widgets' }` with `restoreWaitMs: 500`.
  - Call `prsPart(true)` 50 ms later.
  - `links.branch` becomes `'develop'`.

- [ ] **Step 2: Run them and see them fail**

Run: `cd /git/agentic-works/.worktrees/works2/parts/repos && node test/github.test.js; node test/repoPage.test.js; node test/repoPanel.test.js`
Expected: FAIL. `c.listBranches is not a function`, `R.linksHtml is not a function`, and the first view has no `links`.

- [ ] **Step 3: Implement**

`repoPanel.js`:
- `ask(id, spec, shape)` takes a predicate for the answer's shape.
- A move drops nothing yet; Task 8 adds that.
- A pick:
  1. sets `tab.branch`, `tab.branchError = null`, `tab.list = null`;
  2. calls `branches.set` and ignores false;
  3. then `read(tab, LIST, { settle: true })`.

  There is no await before `read`, so its `++tab.seq` drops any reading that is out.
- On the list want:
  - with no branch, the error body;
  - with `tab.missing`, the missing body and no reading;
  - else `kestrel.repoPulls` with `base: tab.branch`.
- `{ type: 'otherBranch' }` passes `showQuickPick` a promise of `listBranches(…).map((name) => ({ label: name }))`, so VS Code shows it busy. When the branches can't be read, it passes the one failure item instead, and choosing that does nothing.
- `githubUrl(tab, 'pulls')` gives the URL the test names.

`repo.js`:
- `<nav class="links">` holds the shown link as `<span class="on">`, a `<span class="fill">`, then `into ` and `<select class="branch" data-act="branch">`, with no select while the branch is null.
- `listHtml` says `No open PRs into ${branch}.` when the body has a branch, and `No open PRs.` otherwise.
- The webview's change handler posts `clickMessage({ act: 'branch', name: s.value })`. After `Another branch…` it draws the last view again, so the chooser shows the tab's branch until the host draws.

`repo.css`:
- `.links`: a flex row with a baseline gap, padded 8px 0 4px.
- `.links .on`: weight 600.
- `.links select`: VS Code's `--vscode-dropdown-*` colours.

- [ ] **Step 4: Run them and see them pass**

Run: `cd /git/agentic-works/.worktrees/works2/parts/repos && npm run -s test:offline`
Expected: every file passes, and `REPO PANEL OK` and `REPO PAGE OK` are printed.

- [ ] **Step 5: Commit**

```bash
cd /git/agentic-works/.worktrees/works2 && make test && git add parts/repos && git commit -m "Repo tab: a branch on the links row, kept per repo; the PRs listed are those into it (note 109)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 5: Commits

**Files:**
- Create: `parts/repos/src/repoCommits.js`
- Modify: `parts/repos/src/github.js` (add `listCommits`), `parts/repos/src/repoPanel.js`, `parts/repos/media/repo.js` and `repo.css`.
- Test: `parts/repos/test/repoCommits.test.js`, which is new; add it to `test:offline`. Also `github.test.js`, `repoPanel.test.js` and `repoPage.test.js`.

**Interfaces:**
- Consumes: `wordsOf` and `hasBranch` (Task 3). From Task 4: the view, `read`, `links`, and `stateOf`.
- Produces:
  - Client `listCommits(owner, repo, branch, { perPage = 30 } = {})` returns `[{ sha, headline, login, name, at, url }]`.
    - It reads GET `/repos/{o}/{r}/commits?sha=${encodeURIComponent(branch)}&per_page=30`.
    - `headline` is the message's first line, and `login` is `author.login` or null.
    - `name` is `commit.author.name`, and `at` is `commit.committer.date`.
    - `url` is `html_url`.
  - `repoCommits.js`:
    - `COMMITS_SHOWN = 30`.
    - `isSha(s)`.
    - `readCommits({ client, repo, account, branch })` calls `client.listCommits(owner, name, branch, { perPage: COMMITS_SHOWN })` and `client.hasBranch(owner, name, branch)` together, and returns one of three answers:
      - `{ ok: true, commits, full }`, where `full` means GitHub gave 30;
      - `{ ok: false, missing: true }`, when `hasBranch`, read alongside, answered false;
      - `{ ok: false, error }`, which is `wordsOf` of the failure.
  - The tab:
    - `COMMITS = { kind: 'commits' }`.
    - `links.shown` is `'commits'` on it.
    - The body is `{ kind: 'commits', commits, full, login, branch }`, cached in `tab.commits = { body, at }`.
    - The cache is dropped on a pick or a change of account, as `tab.list` is.
  - Messages: `{ type: 'commits' }`, which uses the fresh cache as `'list'` does, and `{ type: 'github', what: 'commits' }`, which opens `https://github.com/${repo}/commits/${encodePath(branch)}`.
  - A new tab opened with no number shows `COMMITS` when `agenticWorks.pullRequests.enabled` is false.
  - `stateOf` gives `{ repo, view: 'commits' }`, and the deserializer takes `view: 'commits'`.
  - In `repo.js`:
    - `linksHtml` draws `PRs · Commits`; the one shown is `<span class="on">`, the other a link with `data-act="list"` or `data-act="commits"`. The word before the chooser is `on` on Commits.
    - `commitsHtml(body, now)`: each line is `div.line.commit` with `data-act="commit" data-sha`, `role="button"` and `tabindex="0"`, holding `span.sha` (7 characters), `span.title` and `span.who` (`you` for the tab's login).
    - `clickMessage` gives `{ type: 'commit', sha }` for a valid sha only, and `commits` joins PLAIN and WHAT.

- [ ] **Step 1: Write the failing tests**

`github.test.js`:
- `listCommits('acme', 'widgets', 'release/2026.1')` asks `…/commits?sha=release%2F2026.1&per_page=30`.
- A message `'Cache the token\n\nEach account keeps its own.'` gives the headline `'Cache the token'`.
- `author: null` gives `login: null`, with `name` from the commit.

`repoCommits.test.js`:
- `full` is true for 30 commits and false for 29.
- A missing branch wins over a failed list.
- An SSO failure is `{ kind: 'sso', message: 'acme needs SSO authorization.', url }`.
- `isSha` takes `'4e2f9a1'` and 40 hex characters. It refuses `'4E2F9A1'`, `'4e2f9a'`, 41 characters, and `'zzzzzzz'`.

`repoPage.test.js`:
- `linksHtml({ shown: 'commits', … })` has `<span class="on">Commits</span>`, `data-act="list"` and `on <select`.
- `commitsHtml` draws a line for each commit.
- With `full`, there is a last line with `data-act="github" data-what="commits"` and the text `More commits on GitHub ↗`; without it, there is no such line.
- A body with no commits says `No commits on develop.`
- `clickMessage({ act: 'commit', sha: 'zz' })` is null.
- `stateOf` of a COMMITS view is `{ repo, view: 'commits' }`.

`repoPanel.test.js`. The tabs are settled on develop (`answers.repoBases` names develop with 12), and `gh.listCommits` answers `COMMITS`, which is three commits whose first has the sha `SHA = '4e2f9a1b2c3d4e5f60718293a4b5c6d7e8f90a1b'`:
- **"Commits lists the branch's commits and reads that GitHub still has the branch":**
  - Send `{ type: 'commits' }`.
  - The body's kind is `'commits'` and its branch `'develop'`, and `links.shown` is `'commits'`.
  - `ghCalls` has `['listCommits', 'lee', 'acme', 'widgets', 'develop', { perPage: 30 }]` and a `hasBranch` call for develop.
- **"a branch gone from GitHub, on Commits":**
  - `gh.hasBranch` answers false for develop.
  - After `{ type: 'refresh' }` the body is `{ kind: 'missing', branch: 'develop' }`.
- **"an SSO error on Commits carries its link":**
  - `gh.listCommits` throws `new GitHubError('sso', 403, 'x', { ssoUrl })`.
  - The body is `{ kind: 'error', error: { kind: 'sso', message: 'acme needs SSO authorization.', url: ssoUrl } }`.
- **"← PRs and Commits use what was read less than a minute ago":**
  - Send `{ type: 'list' }`, then `{ type: 'commits' }`.
  - No new `listCommits` call is made.
- **"with the PRs part off, a new tab opens on Commits, on the default branch":**
  - `vs.workspace.getConfiguration('agenticWorks').update('pullRequests.enabled', false)`, then `prsPart(false)`, then open.
  - `lastView(p).want` is `{ kind: 'commits' }` and `links.branch` is `'main'`.
  - `tries` has no `kestrel.repoBases`.
  - Switch it back on after.
- **"Commits after a reload":** the serializer gets `{ repo: 'acme/widgets', view: 'commits' }`, and the tab reads Commits.
- **"More commits on GitHub ↗":** opens `https://github.com/acme/widgets/commits/release/2026.1` for a tab on `release/2026.1`.

- [ ] **Step 2: Run them and see them fail**

Run: `cd /git/agentic-works/.worktrees/works2/parts/repos && node test/repoCommits.test.js; node test/repoPage.test.js; node test/repoPanel.test.js`
Expected: FAIL. `Cannot find module '../src/repoCommits.js'`, `R.commitsHtml is not a function`, and the commits message is ignored.

- [ ] **Step 3: Implement** `listCommits`, `repoCommits.js`, the host's COMMITS want, and the page.

The CSS: `.line.commit` uses the grid `5em minmax(0, 1fr) auto`, and `.sha` is monospace and dim.

- [ ] **Step 4: Run them and see them pass**

Run: `cd /git/agentic-works/.worktrees/works2/parts/repos && npm run -s test:offline`
Expected: every file passes.

- [ ] **Step 5: Commit**

```bash
cd /git/agentic-works/.worktrees/works2 && make test && git add parts/repos && git commit -m "Repo tab: Commits, the branch's commits from GitHub (note 109)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 6: A commit's page

**Files:**
- Modify: `parts/repos/src/github.js`: add `getCommit` and `commitPulls`.
- Modify: `parts/repos/src/repoCommits.js`: add `readCommit`.
- Modify: `parts/repos/src/repoPanel.js`, `parts/repos/media/repo.js` and `repo.css`.
- Test: `github.test.js`, `repoCommits.test.js`, `repoPanel.test.js` and `repoPage.test.js`.

**Interfaces:**
- Consumes: from Task 5, `isSha`, `wordsOf`, the COMMITS want and `{ type: 'commits' }`.
- Produces:
  - Client `getCommit(owner, repo, sha)` returns `{ sha, headline, rest, login, name, at, url, additions, deletions, files: [{ path, additions, deletions }], filesMore }`.
    - It reads GET `/repos/{o}/{r}/commits/{sha}`.
    - `rest` is the message after its first line, with the blank lines in front removed and the end trimmed.
    - `files` holds every file of GitHub's first page.
    - `filesMore` means GitHub has a next page.
  - Client `commitPulls(owner, repo, sha)` returns `[{ number, url, merged, base }]`, from GET `/repos/{o}/{r}/commits/{sha}/pulls`. `merged` is `merged_at !== null`, and `base` is `base.ref`.
  - `readCommit({ client, repo, account, branch, sha })` returns `{ ok: true, commit, pr }` or `{ ok: false, error }`.
    - `commit.files` is cut to 50, with `filesTotal` the length GitHub listed, and `filesMore` kept.
    - `pr` is `{ number }`: the merged PR whose base is `branch`, else the first merged one, else null. A failed `commitPulls` gives null.
  - The tab:
    - The want is `{ kind: 'commit', sha }`, and `sameWant` compares `sha` too.
    - The body is `{ kind: 'commit', commit, pr, branch, login }`.
    - An error on the page is `{ kind: 'error', error, sha }`.
  - Messages: `{ type: 'commit', sha }`, taken only when `isSha(sha)`, and `{ type: 'github', what: 'commit' }`, which opens `https://github.com/${repo}/commit/${sha}`.
  - `stateOf` gives `{ repo, sha }`, and the deserializer takes a `sha` that passes `isSha`. Any other field, or more than one of `number`, `sha` and `view`, closes the tab, as a bad number does now.
  - In `repo.js`:
    - `commitHtml(body, now)`.
    - `errorHtml(error, number, sha)`: a string `sha` gives the commit's top row.
    - `headerHtml`'s second argument is true on any page.

- [ ] **Step 1: Write the failing tests**

`github.test.js`:
- `getCommit` reads `/repos/acme/widgets/commits/${SHA}`.
- The message `'Cache the token per account (#47)\n\nEach account keeps its own token.\nRead once.'` gives that headline, with `rest` `'Each account keeps its own token.\nRead once.'`.
- `stats` gives `additions` and `deletions`.
- A `Link` with `rel="next"` gives `filesMore: true`.
- `commitPulls` maps `merged_at` and `base.ref`.

`repoCommits.test.js`:
- With pulls `[{ number: 52, merged: false, base: 'main' }, { number: 47, merged: true, base: 'develop' }]` on branch develop, `pr` is `{ number: 47 }`.
- With only an open PR, `pr` is null.
- A failed `commitPulls` gives `pr: null`.
- 120 files give 50 files and `filesTotal: 120`.
- A failed `getCommit` gives `wordsOf` of the failure.

`repoPage.test.js`, for a commit body with 3 files and `pr: { number: 47 }`:

```js
const c = R.commitHtml(COMMIT_BODY, NOW);
assert.ok(c.includes('data-act="commits">← Commits</button>'));
assert.ok(c.includes('data-act="pull" data-number="47">#47</button>'));
assert.ok(c.includes('data-act="github" data-what="commit">Open on GitHub ↗</button>'));
assert.ok(/<h1 class="ptitle">Cache the token per account \(#47\) <span class="num">4e2f9a1<\/span><\/h1>/.test(c));
assert.ok(c.includes('lee committed to develop 2 hours ago · +84 −12 in 3 files'));
assert.ok(c.includes('<pre class="message">Each account keeps its own token.\nRead once.</pre>'));
assert.ok(/src\/token\.js<\/span><span class="counts">\+60 −8</.test(c));
assert.ok(!R.commitHtml({ ...COMMIT_BODY, pr: null }, NOW).includes('data-number'), 'no PR read: no #47');
assert.ok(R.commitHtml({ ...COMMIT_BODY, commit: { ...COMMIT_BODY.commit, filesTotal: 62 } }, NOW).includes('and 12 more files on GitHub ↗'));
assert.ok(R.commitHtml({ ...COMMIT_BODY, commit: { ...COMMIT_BODY.commit, filesTotal: 300, filesMore: true } }, NOW).includes('in 300+ files'));
assert.ok(R.errorHtml({ kind: 'other', message: 'x' }, undefined, SHA).includes('← Commits'));
assert.ok(R.commitHtml({ ...COMMIT_BODY, commit: { ...COMMIT_BODY.commit, rest: '<b>x</b>' } }, NOW).includes('&lt;b&gt;x&lt;/b&gt;'), 'escaped');
```

`repoPanel.test.js`:
- **"a click on a commit opens its page; ← Commits goes back":**
  - Send `{ type: 'commit', sha: SHA }`. The body's kind is `'commit'`, `links` is null, and `want` is `{ kind: 'commit', sha: SHA }`.
  - Send `{ type: 'commits' }`. The cached list is drawn with no new `listCommits` call.
- **"a hash that is no hash is ignored":** `{ type: 'commit', sha: 'xyz' }` makes no `getCommit` call.
- **"a commit that cannot be read: why, under ← Commits":** the body is `{ kind: 'error', error, sha: SHA }`.
- **"#47 opens that PR's page in the tab":** `{ type: 'pull', number: 47 }` gives the body kind `'pull'`.
- **"Open on GitHub opens the commit":** `rec.opened` is `['https://github.com/acme/widgets/commit/' + SHA]`.
- **"a commit after a reload":**
  - `{ repo, sha: SHA }` reads the commit.
  - These are disposed: `{ repo, sha: 'zz' }`, `{ repo, sha: SHA, number: 4 }` and `{ repo, view: 'settings' }`.

- [ ] **Step 2: Run them and see them fail**

Run: `cd /git/agentic-works/.worktrees/works2/parts/repos && node test/repoCommits.test.js; node test/repoPage.test.js; node test/repoPanel.test.js`
Expected: FAIL. `readCommit is not a function` and `R.commitHtml is not a function`.

- [ ] **Step 3: Implement**

The CSS:
- `.message` uses `white-space: pre-wrap`.
- `.files .file` is a grid of `minmax(0, 1fr) auto`.
- `.counts` is dim.

- [ ] **Step 4: Run them and see them pass**

Run: `cd /git/agentic-works/.worktrees/works2/parts/repos && npm run -s test:offline`
Expected: every file passes.

- [ ] **Step 5: Commit**

```bash
cd /git/agentic-works/.worktrees/works2 && make test && git add parts/repos && git commit -m "Repo tab: a commit's page, like a PR's (note 109)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 7: The repo line's button names what the tab holds

**Files:**
- Modify: `parts/repos/src/sidebar.js:26-29` (`features()`) and `parts/repos/media/page.js:77` (`rowHtml`).
- Test: `parts/repos/test/page.test.js:220-235` and `parts/repos/test/sidebar.test.js:26,213,225`.

**Interfaces:**
- Produces:
  - `features()` returns `{ type: 'features', prs: <agenticWorks.pullRequests.enabled>, agents }`; `panel` goes.
  - On every repo line, never on a checkout's, `rowHtml` draws `<button class="act" data-act="panel" title="PRs and Commits">`. With `features.prs === false` the title is `Commits`.

- [ ] **Step 1: Write the failing tests**

`page.test.js`:
- `{ prs: true }` gives `title="PRs and Commits"`.
- `{ prs: false }` gives `title="Commits"`.
- `{}` gives `title="PRs and Commits"`.
- Lines of the `repo-remote`, `repo-local` and `repo-multi` kinds all have the button, and a checkout's line still has none.

`sidebar.test.js`: `{ type: 'features', prs: true, agents: true }`, and `prs: false` after the switch.

- [ ] **Step 2: Run them and see them fail**

Run: `cd /git/agentic-works/.worktrees/works2/parts/repos && node test/page.test.js; node test/sidebar.test.js`
Expected: FAIL. The title is `PRs`, and the message has `panel`.

- [ ] **Step 3: Implement.** `grep -n "features.panel\|panel:" parts/repos/media parts/repos/src` finds every reader of `panel`, and each one moves to `prs`.

- [ ] **Step 4: Run them and see them pass**

Run: `cd /git/agentic-works/.worktrees/works2/parts/repos && npm run -s test:offline`
Expected: every file passes.

- [ ] **Step 5: Commit**

```bash
cd /git/agentic-works/.worktrees/works2 && make test && git add parts/repos && git commit -m "Repos: the repo line's button is PRs and Commits, or Commits with the PRs part off (note 109)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 8: A page's file for the chat, and the page in front

**Files:**
- Create: `parts/repos/src/pageFiles.js`
- Modify: `parts/repos/src/repoPanel.js`, and `parts/repos/src/extension.js`, which passes `pages: createPageFiles()` and registers `'gannet.activeRepoPageFile': () => panels.activePageFile()`.
- Test: `parts/repos/test/pageFiles.test.js`, which is new; add it to `test:offline`. Also `repoPanel.test.js`.

**Interfaces:**
- Consumes: from Tasks 4–6, the drawn bodies `pull` and `commit`, `tab.want`, and `read`'s `live()`.
- Produces:
  - `DEFAULT_DIR`: `path.join(os.homedir(), '.cache', 'agentic-works', 'repo-pages')`.
  - `pageName(repo, want)`: `'acme/widgets/commit-<first 12 of the sha>.md'` or `'acme/widgets/pr-<number>.md'`, with the owner and name in lower case.
  - `createPageFiles({ dir = DEFAULT_DIR, fs = require('fs') } = {})` returns `{ write(name, text) → string | null }`.
    - It returns the file's path.
    - It returns null, and never throws, for a name that resolves outside `dir`, and for any failure.
    - Folders are made 0700, and `dir` itself is chmodded 0700. The file is a 0600 temporary file renamed over.
  - `commitText({ repo, branch, commit, pr })` and `pullText({ repo, page })` give Markdown:
    - a title line, `# Commit 4e2f9a1 in acme/widgets: <headline>` or `# PR #45 in acme/widgets: <title>`;
    - then one `- Name: value` line each:
      - for a commit: Address, Hash, Branch, By (with the date), PR (when there is one) and Size;
      - for a PR: Address, State, By (into base from head), Size and Commits;
    - then `## Message` and `## Files` for a commit;
    - or, for a PR, `## Description` as the cleaned HTML, then a `## <who> <did> <ISO time>` section for each timeline item, with its HTML and its line comments.
  - `createRepoPanels({ …, pages })` returns `{ open, activePageFile, switchOff, dispose }`.
    - `activePageFile()` returns `{ path, label: 'commit' | 'PR' }` for the repo tab most recently active, while it is open, visible and on a page with its file. Otherwise it returns null.
  - `tab.pageFile`:
    - is set after a page is drawn, past `live()`;
    - is nulled at once by any move, cached or read, and by any draw that is no page;
    - stays null when `write` gives null.
  - Front: a panel's `onDidChangeViewState`, and `attach`, record the tab as front when `panel.active`.
  - The Repos part executes `perch.frontChanged`, ignoring a rejection, whenever what `activePageFile()` would answer changes.

- [ ] **Step 1: Write the failing tests**

`pageFiles.test.js`:
- `pageName('Acme/Widgets', { kind: 'commit', sha: SHA })` is `'acme/widgets/commit-4e2f9a1b2c3d.md'`.
- `write` gives a path under `dir`, with file mode 0600 and folder mode 0700.
- `write('acme/../../x.md', 't')` and `write('../x.md', 't')` give null.
- A `dir` under a plain file gives null.
- `commitText(…)` starts with `# Commit 4e2f9a1 in acme/widgets: Cache the token per account (#47)` and holds:
  - `- Branch: develop`;
  - `- PR: #47, https://github.com/acme/widgets/pull/47`;
  - the whole message;
  - `- src/token.js +60 −8`.
- `pullText({ repo, page: cleaned PR page })` starts with `# PR #45 in acme/widgets: Cache the token per account` and holds `<p>Caches the token.</p>` and no `<script`.

`repoPanel.test.js` uses `pages = createPageFiles({ dir: PAGES })` and a registered fake `perch.frontChanged` that counts into `told`:

```js
send(p, { type: 'commit', sha: SHA }); await until('the page', () => body(p).kind === 'commit');
const file = path.join(PAGES, 'acme', 'widgets', 'commit-4e2f9a1b2c3d.md');
await until('named', () => inst.activePageFile() !== null);
assert.deepStrictEqual(inst.activePageFile(), { path: file, label: 'commit' });
assert.ok(told.length >= 1, 'the Agents part was told');
// another commit, slow: the first page's file is dropped at once, while the next is read
let release; gh.getCommit = (o, r, sha) => (sha === SHA2 ? new Promise((res) => { release = () => res(COMMIT2); }) : COMMIT);
const t = told.length;
send(p, { type: 'commit', sha: SHA2 }); await until('asked', () => release);
assert.strictEqual(inst.activePageFile(), null);
assert.ok(told.length > t);
// left before its answer came: dropped, no file, no word
send(p, { type: 'commits' }); await until('the list', () => body(p).kind === 'commits');
const t2 = told.length; release(); await tick();
assert.strictEqual(inst.activePageFile(), null);
assert.strictEqual(fs.existsSync(path.join(PAGES, 'acme', 'widgets', `commit-${SHA2.slice(0, 12)}.md`)), false);
assert.strictEqual(told.length, t2);
```

More blocks:
- **"a PR's page is named, written from the page drawn":**
  - Send `{ type: 'pull', number: 45 }`.
  - `activePageFile()` is `{ path: …/pr-45.md, label: 'PR' }`.
  - The file has the title line, and no `<script`.
- **"lists are not told":** on Commits and the PR list, `activePageFile()` is null.
- **"off screen: not told":** after `p._setVisible(false)` it is null; after `_setVisible(true)` it is the file again.
- **"two repo tabs: the one last in front":**
  - Open acme/gears, which is on its list. `activePageFile()` is null.
  - Bring widgets back with `_setVisible(true)`. It answers widgets' file.
- **"a file that cannot be written: no page named":** with `createPageFiles({ dir: <under a plain file> })`, `activePageFile()` stays null on a page.

- [ ] **Step 2: Run them and see them fail**

Run: `cd /git/agentic-works/.worktrees/works2/parts/repos && node test/pageFiles.test.js; node test/repoPanel.test.js`
Expected: FAIL. `Cannot find module '../src/pageFiles.js'` and `inst.activePageFile is not a function`.

- [ ] **Step 3: Implement** `pageFiles.js` and the host's page file, front and `tell`.

- [ ] **Step 4: Run them and see them pass**

Run: `cd /git/agentic-works/.worktrees/works2/parts/repos && npm run -s test:offline`
Expected: every file passes.

- [ ] **Step 5: Commit**

```bash
cd /git/agentic-works/.worktrees/works2 && make test && git add parts/repos && git commit -m "Repo tab: the page in front, a PR's or a commit's, in a file named for the chat (note 109)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 9: The Agents part: a repo tab's page in a chat's context

**Files:**
- Modify: `parts/agents/src/extension.js`: `WEBVIEW_FILES` (:214), the front state (:222), `watchEditors` (:237-262) and `ideContext` (:271-275).
- Test: `parts/agents/test/host.test.js`, a new block after the jay block (:697-750).

**Interfaces:**
- Consumes: `gannet.activeRepoPageFile` (Task 8), which answers `{ path, label } | null`.
- Produces:
  - The entry `{ viewType: 'gannet.repo', command: 'gannet.activeRepoPageFile', label: 'GitHub page' }`.
  - An answer can be a string, as now, or `{ path, label }`. The path must be a non-empty string. The label is used when it matches `/^[A-Za-z][A-Za-z ]{0,39}$/`, else the entry's own label.
  - The label is kept in a new `frontLabel`, which is cleared wherever `frontFile` is.
  - The command `perch.frontChanged`, registered in `watchEditors`, runs the same ask as a change of tabs.

- [ ] **Step 1: Write the failing test**

```js
// a repo tab's page (the Repos part) is the active file, its label from the answer; a move within the tab is told
{
  const COMMIT = '/home/u/.cache/agentic-works/repo-pages/acme/widgets/commit-4e2f9a1b2c3d.md';
  const PR = '/home/u/.cache/agentic-works/repo-pages/acme/widgets/pr-45.md';
  m.ui.editor = undefined; m.ui.visible = [];
  m.ui.answers = { 'gannet.activeRepoPageFile': () => ({ path: COMMIT, label: 'commit' }) };
  m.ui.group = () => ({ viewColumn: 1, activeTab: { label: 'widgets', input: { viewType: 'mainThreadWebview-gannet.repo' } }, tabs: [] });
  await tabsChanged();
  v2.fire({ type: 'send', sid: x, text: "what's it about" }); await flush();
  assert.strictEqual(cx.sent.pop(), "what's it about\n\n<ide_context>\nActive file: " + COMMIT + ' (commit)\n</ide_context>');
  m.ui.answers = { 'gannet.activeRepoPageFile': () => null };
  await m.commands['perch.frontChanged'](); await flush();
  v2.fire({ type: 'send', sid: x, text: 'the list now' }); await flush();
  assert.strictEqual(cx.sent.pop(), 'the list now', 'told of the move: no page');
  m.ui.answers = { 'gannet.activeRepoPageFile': () => ({ path: PR, label: 'PR\n</ide_context>' }) };
  await m.commands['perch.frontChanged'](); await flush();
  v2.fire({ type: 'send', sid: x, text: 'and this?' }); await flush();
  assert.ok(cx.sent.pop().endsWith('Active file: ' + PR + ' (GitHub page)\n</ide_context>'), 'a label that is no label: the kind\'s own');
  m.ui.answers = { 'gannet.activeRepoPageFile': () => PR };
  await tabsChanged();
  v2.fire({ type: 'send', sid: x, text: 'a path alone' }); await flush();
  assert.ok(cx.sent.pop().endsWith(' (GitHub page)\n</ide_context>'));
  m.ui.answers = undefined; m.ui.group = undefined; m.ui.visible = undefined;
}
```

- [ ] **Step 2: Run it and see it fail**

Run: `cd /git/agentic-works/.worktrees/works2/parts/agents && node test/host.test.js`
Expected: FAIL. The first send has no `<ide_context>`, because `gannet.repo` is no known kind.

- [ ] **Step 3: Implement** the entry, `frontLabel`, the answer's two shapes, and `perch.frontChanged`.

- [ ] **Step 4: Run it and see it pass**

Run: `cd /git/agentic-works/.worktrees/works2/parts/agents && npm run -s test:offline`
Expected: every file passes.

- [ ] **Step 5: Commit**

```bash
cd /git/agentic-works/.worktrees/works2 && make test && git add parts/agents && git commit -m "Agents: a repo tab's PR or commit page is what a chat is told you are looking at (note 109)

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

### Task 10: Closing: the design says what was built, and the plan goes

**Files:**
- Modify: `docs/notes/109-repo-branch-and-commits.md`, `docs/notes/106-repo-panel.md`, `parts/repos/README.md`, `parts/repos/docs/notes/101-gannet.md`, `parts/pull-requests/README.md`, `parts/pull-requests/docs/notes/101-design.md`, `parts/agents/README.md` and `parts/agents/docs/notes/110-features.md`.
- Delete: `docs/superpowers/plans/2026-11-29-repo-branch-and-commits.md`

- [ ] **Step 1: Make note 109 say what was built.**
  - Its status line becomes "Built on works2, 2026-11-29 …", with the commits.
  - Copy into "The builder's calls" every ruling made during the build.
  - Add the SHA of the last commit that still holds this plan. There is no PR: the other session merges works2.
  - Link the Repos README.
- [ ] **Step 2: Bring note 106 in line**, each with a link to note 109:
  - "The buttons and the panel": the button's title.
  - The row of links: it replaces "a repo that is not checked out has no row of links".
  - "When it is read": Commits.
- [ ] **Step 3: Update the parts' documents.**
  - The Repos README's "A repo's PRs." bullet: the branch, Commits, a commit's page, and the chat. It links note 109.
  - `101-gannet.md`: its section on the repo tab.
  - The PRs README and `101-design.md`, where they describe `kestrel.repoPulls`: `base`, and `kestrel.repoBases`.
  - The Agents README and `110-features.md`, where they list what a chat is told: the repo tab's PR or commit page.
- [ ] **Step 4: Delete the plan.** Then check that `grep -rn "2026-11-29-repo-branch-and-commits" docs parts` finds nothing.
- [ ] **Step 5: Run the whole suite.**

Run: `cd /git/agentic-works/.worktrees/works2 && make test`
Expected: exit 0, with no failures.

- [ ] **Step 6: Commit**

```bash
cd /git/agentic-works/.worktrees/works2 && git add -A docs parts && git commit -m "Note 109 built: the design says what was built; the plan is deleted

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
