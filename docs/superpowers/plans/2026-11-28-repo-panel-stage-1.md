# Repo panel, stage 1: the panel and the PRs — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use trivialpowers:subagent-driven-development (recommended) or
> trivialpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A repo's line in the Repos sidebar opens the repo's tab in the main window, with its open PRs and a page for
reading one; a line in the PRs panel at the bottom opens the same page.

**Architecture:** The PRs part stays the only reader of PRs. It gets four commands (`kestrel.repoPulls`,
`kestrel.pullPage`, `kestrel.pullAct`, `kestrel.openPullChat`) that answer plain data and never throw. The Repos part
owns the tab (webview panels of type `gannet.repo`, one per repo), cleans GitHub's HTML in its host, and draws with a
page script of its own. It registers `gannet.openRepoPanel`, which the PRs panel calls on a line click and falls back
from. Each part finds out at the call whether the other is there.

**Tech Stack:** VS Code extension API (webview panels, a panel serializer, tab groups); GitHub GraphQL through the PRs
part's client; plain Node tests (Repos: `assert` scripts that print `<NAME> OK`; PRs: `node:test`).

**Spec:** `docs/notes/106-repo-panel.md`: stage 1 of [Stages](../../notes/106-repo-panel.md#stages), which builds
[The buttons and the panel](../../notes/106-repo-panel.md#panel), [The PR list](../../notes/106-repo-panel.md#list),
[The PR page](../../notes/106-repo-panel.md#pr) and [The PRs panel at the bottom](../../notes/106-repo-panel.md#bottom).
The calls this plan made are in [The builder's calls](../../notes/106-repo-panel.md#calls), from 24 on.

The design holds every design decision; this plan holds build steps and code-level names only, and is deleted when
the work merges. If a decision changes during the build, change the design in the same commit.

## Global Constraints

- **Before Task 1:** the `...` change in the working tree (seven files, among them `parts/repos/test/page.test.js`,
  `parts/repos/README.md` and `parts/repos/docs/notes/101-gannet.md`, which Tasks 7 and 8 change) is committed, and
  so are note 106 and this plan; Sean decides when. Every commit names its files: never `git add -A` or `-a`.
- No new dependencies in either part. The Repos part has none and keeps none.
- A token never goes into a page, a command line, a log, or a message between parts.
- Nothing from GitHub reaches a page as raw HTML. The tab's content policy allows no inline script.
- The page tells the host what was clicked, never which PR to act on: the host acts on the PR it last drew in that tab.
- Words on screen, verbatim: `No open PRs.` · ``PRs are read with gh. Sign in with `gh auth login` as <login>.`` ·
  `The PRs part is not running.` · `Try again` · `reading…` · `only on GitHub` · `← PRs` · `Open its chat` ·
  `Open on GitHub ↗` · `can merge` · the button's title `PRs`.
- Names in new tests: `acme/widgets`, `acme/gears`, `/git/widgets`, logins `lee`, `mina` and `review-bot`; the PRs
  part's own fixtures (`octo-dev`, `octo-work`) stay as they are. No company names anywhere: from the root,
  `node test/noCompanyNames.test.js` and `node test/noOldName.test.js` stay green.
- Do not run `make deps`, `make install`, `make package` or `npm ci` here; tests run with what is installed.
- A task is done when its part's whole suite is green: Repos `cd parts/repos && npm run -s test:offline`; PRs
  `cd parts/pull-requests && npm test` (`ℹ fail 0`).

## Review Focus

1. Hostile PR text past the obvious: `<svg>` and `<math>` holding script, `style` attributes, `srcset`, `data:` and
   `vbscript:` links, schemes in mixed case or as entities (`JaVaScRiPt:`, `&#106;avascript:`), a comment hiding a
   tag, unclosed tags, quotes inside attribute values. Expected: dropped or shown as text; nothing runs; no picture
   from another host loads. Owned by Task 4.
2. A page message that tries to steer the host: `act` or `chat` carrying a `url` or `number`; `link` to `command:`,
   `vscode:` or `file:`; `pull` with `'45'`, `-1` or `1.5`. Expected: ignored, or done for the last PR drawn. Owned by
   Task 6.
3. Saved state after a reload that holds more or other than a repo's name and a PR's number: `../x`,
   `acme/widgets/x`, `a<b>/c`, a number as a string, an extra `url`. Expected: a bad name or number closes the tab and
   reads nothing; nothing else in the state is used. Owned by Task 6.
4. Answers out of order: a slow list reading that comes back after a PR was opened. Expected: dropped. Owned by Task 6.
5. A part that is late or gone: the `kestrel.*` commands missing when a tab is restored; `gannet.openRepoPanel`
   missing, rejecting, or answering `undefined`. Expected: the not-running line with **Try again** after the wait;
   the line click does what it did. Owned by Tasks 3 and 6.

---

### Task 1: The PRs part reads a repo's open PRs and one PR's page

**Files:**
- Modify: `parts/pull-requests/src/github.js`
- Test: `parts/pull-requests/test/github.test.js`

**Interfaces:**
- Consumes: `toPr`, `send`, `DETAIL_FIELDS` in `src/github.js` as they are.
- Produces, on the client `createClient()` returns:
  - `repoPulls(token, { owner, name }) → Promise<{ prs: Pr[], total: number }>`: the repo's open PRs, the one updated
    last first, at most 30. `Pr` is what `toPr` returns; `total` is GitHub's `totalCount`.
  - `pullPage(token, { owner, name, number }) → Promise<PageRaw | null>`, null when GitHub answers no PR.
    `PageRaw = toPr(n)` plus `{ bodyHtml, createdAt, mergedBy, base, head, additions, deletions, changedFiles,
    commits: { headlines: string[], total }, timeline: Item[], earlier: number }`; `mergedBy` is a login or null;
    `Item = { kind: 'comment'|'review', login, at, state, bodyHtml, lines: [{ path, line, bodyHtml }] }`, oldest
    first, with `state` the review's (`APPROVED`, `CHANGES_REQUESTED`, `COMMENTED`, `DISMISSED`), null for a comment.
  - `GitHubError` of kind `'sso'` with `ssoUrl`.

- [ ] **Step 1: Write the failing tests** in `test/github.test.js`, with a fake `request` as the file's tests have:
  - `repoPulls asks for the repo's open PRs, updated last first, 30 at most`: variables `{ owner: 'acme', name:
    'widgets' }`; the query holds `states: OPEN`, `first: 30`, `orderBy: { field: UPDATED_AT, direction: DESC }`; an
    answer of two nodes and `totalCount: 31` gives `prs.length === 2`, `prs[0].number === 48`, `total === 31`.
  - `pullPage carries the PR's text, branches, size and who merged it`: `bodyHTML`, `createdAt`, `baseRefName`
    `main`, `headRefName` `token-cache`, `additions` 84, `deletions` 12, `changedFiles` 5 and `mergedBy: { login:
    'lee' }` come back as `bodyHtml`, `createdAt`, `base`, `head`, `additions`, `deletions`, `changedFiles`,
    `mergedBy: 'lee'`; no `mergedBy` gives null.
  - `pullPage keeps the latest 30 comments and reviews together, oldest first`: 25 comments (`totalCount: 40`) and 10
    reviews (`totalCount: 12`) at interleaved times give `timeline.length === 30`, sorted by `at`, `earlier === 22`;
    a review item has its `state` and `lines` (`{ path: 'src/token.js', line: 42 }`; `line` falls back to
    `originalLine` when GitHub gives none).
  - `pullPage leaves out a review with no text and no line comments`: a `COMMENTED` review with an empty body and no
    comments is not in `timeline`.
  - `pullPage names up to three commits`: `{ totalCount: 5, nodes: three headlines }` gives
    `commits: { headlines: [the three], total: 5 }`.
  - `pullPage answers null for a PR GitHub does not have`: `repository.pullRequest: null`.
  - `an x-github-sso header makes kind sso, with its url`: a 200 with `errors: [{ type: 'FORBIDDEN', message:
    'Resource protected by organization SAML enforcement.' }]` and the header `x-github-sso: required;
    url=https://github.com/orgs/acme/sso?authorization_request=1` rejects with `kind: 'sso'`,
    `ssoUrl: 'https://github.com/orgs/acme/sso?authorization_request=1'`.

- [ ] **Step 2: Run them.** `cd parts/pull-requests && node --test --test-force-exit test/github.test.js`
  Expected: the seven new tests FAIL (`client.repoPulls is not a function`, …); the others pass.

- [ ] **Step 3: Implement `repoPulls` and `pullPage` in `src/github.js`.** The list asks
  `repository(owner:, name:) { pullRequests(states: OPEN, first: 30, orderBy: …) { totalCount nodes { DETAIL_FIELDS } } }`
  and maps nodes with `toPr`. The page asks `repository { pullRequest(number:) { … } }` for `DETAIL_FIELDS` and
  `bodyHTML createdAt mergedBy { login } baseRefName headRefName additions deletions changedFiles`, with aliases
  `firstCommits: commits(first: 3) { totalCount nodes { commit { messageHeadline } } }`,
  `comments(last: 30) { totalCount nodes { author { login } createdAt bodyHTML } }` and
  `pageReviews: reviews(last: 30) { totalCount nodes { author { login } state submittedAt bodyHTML comments(first: 20)
  { nodes { path line originalLine bodyHTML } } } }`. In `send()`, an answer with errors and an `x-github-sso` header
  throws kind `sso`; `GitHubError` keeps `extra.ssoUrl`.

- [ ] **Step 4: Run Step 2's command.** Expected: all pass.

- [ ] **Step 5: Run the part's suite.** `npm test` Expected: `ℹ fail 0`.

- [ ] **Step 6: Commit** `src/github.js test/github.test.js`: "PRs part: read a repo's open PRs and one PR's page".

### Task 2: The PRs part answers the repo's tab

**Files:**
- Create: `parts/pull-requests/src/repoView.js`
- Modify: `parts/pull-requests/src/panel.js` (`act` taken out of `onMessage`), `parts/pull-requests/src/extension.js`
- Test: `parts/pull-requests/test/repoView.test.js` (new), `test/panelHost.test.js`, `test/host.test.js`

**Interfaces:**
- Consumes: Task 1's `repoPulls`, `pullPage`, and the error kinds `auth sso rate throttle offline http partial`;
  `rowState`; `panel.renderRow`; `tracker.rows()`; `handoff.findSession`, `handoff.openSession`; `origins.get`;
  `sync.tokenFor`.
- Produces:
  - `PanelProvider#act(url, which: 'action'|'extra') → Promise<boolean>`: what `onMessage` does today for `action`
    and `extra`, now in one place; false when the PR is not a row or its link has nothing to do.
  - `createRepoView({ client, tokenFor, tracker, panel, handoff, origins, now = Date.now })` →
    `{ repoPulls(spec), pullPage(spec), pullAct(spec), openPullChat(spec) }`. Each checks its spec and never throws:
    - `repoPulls({ repo, account })` → `{ ok: true, pulls: [{ number, title, author, updatedAt, url, state: { text,
      dot } }], total }` or `{ ok: false, error }`.
    - `pullPage({ repo, number, account })` → `{ ok: true, page }` or `{ ok: false, error }`. `page` holds PageRaw's
      fields, with `checks: { total, passed, failed, running }` and `reviewers: [{ login, state }]` (each login's
      latest `APPROVED` or `CHANGES_REQUESTED`) in place of the raw lists, and `line: { text, dot } | null`,
      `tracked: null | { text, dot, actionKind, extraText, busy, busyText, error }` (from `renderRow`), `chat:
      boolean`. `line` and `tracked` are null for a PR that is not open.
    - `pullAct({ repo, number, which }) → Promise<boolean>`; `openPullChat({ repo, number }) →
      Promise<'tab'|'resumed'|'none'>`.
    - `error = { kind: 'noLogin'|'sso'|'rate'|'other', message, url? }`.
  - Commands `kestrel.repoPulls`, `kestrel.pullPage`, `kestrel.pullAct`, `kestrel.openPullChat`: one spec argument
    each, answering as above. Not in `package.json` (internal, as `perch.insertText` is).

- [ ] **Step 1: Write the failing tests.** In `test/repoView.test.js`:
  - `the state words are the panel's, and merge reads can merge`: a clean PR gives `{ text: 'can merge', dot:
    'green' }`; one with `reviewDecision: 'CHANGES_REQUESTED'` gives `'changes requested'`.
  - `reads with the account it is given, also one pullRequests.accounts leaves out`: `tokenFor` is called with `'lee'`.
  - `no gh login, or a token GitHub refuses`: `tokenFor` rejects, or the client rejects with kind `auth` →
    ``{ ok: false, error: { kind: 'noLogin', message: 'PRs are read with gh. Sign in with `gh auth login` as lee.' } }``.
  - `sso, a used-up limit, the network, anything else`: kind `sso` → `{ kind: 'sso', message: GitHub's message, url:
    its ssoUrl }`; kind `rate` or `throttle` with `retryAfterMs` → `GitHub's limit is used up; it resets at <time>.`,
    the time being `new Date(now() + retryAfterMs).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })`;
    without `retryAfterMs` → `GitHub's limit is used up; try again later.`; `offline` → `{ kind: 'other', message:
    'GitHub could not be reached (<its message>).' }`; any other → `{ kind: 'other', message: <its message> }`.
  - `a PR GitHub does not have`: `pullPage` answering null → `{ ok: false, error: { kind: 'other', message:
    'acme/widgets has no PR #99.' } }`.
  - `a spec that is not a repo, a number and an account reads nothing`: `repo: 'acme/widgets/x'`, `number: '45'`,
    `0`, `1.5`, `account: 'lee lee'` each give `{ ok: false, error: { kind: 'other' } }` and no `tokenFor` call.
  - `a tracked PR's page carries the panel's line`: tracked under `lee` with changes requested → `tracked.text ===
    'changes requested'`, `tracked.actionKind === 'prompt'`; an untracked PR → `tracked === null` and `line.text` set.
  - `a merged or closed PR has no line`: `state: 'MERGED'` → `line === null` and `tracked === null`, also while the
    tracker still holds its row; the same for `'CLOSED'`.
  - `a PR's address is matched without case`: a row for `https://github.com/Acme/Widgets/pull/45` is the PR of
    `{ repo: 'acme/widgets', number: 45 }`.
  - `chat is Perch's search alone`: `chat` is true exactly when `handoff.findSession(url)` answers, for a tracked PR
    with its own record of its chat and for an untracked PR whose text holds one.
  - `pullAct runs the panel's own link for a tracked PR and nothing for another`: tracked → `panel.act(url,
    'action')` called, answer true; untracked → false, nothing called.
  - `openPullChat opens the PR's chat and never the browser`: a tracked PR with its own record → `handoff.openSession`
    gets `{ url, session, cwd, transcript }` from that record; any other PR → what `handoff.findSession` answered;
    neither → `'none'` and nothing opened; `env.openExternal` is never called; the answer is passed back.
  In `test/panelHost.test.js`: `act does what the page's link does`: merge → `merger.merge(url)`; a prompt →
  `handoff.send`; update after a failed update → the prompt. In `test/host.test.js`: `activate registers the four
  commands, and kestrel.repoPulls answers from the client` (a `deps.client` with `repoPulls`); `kestrel.pullAct on a
  tracked PR that can merge asks the merge dialog first`: `showWarningMessage` is called with `{ modal: true }`, and
  dismissed, the client's `merge` is not called.

- [ ] **Step 2: Run them.** `node --test --test-force-exit test/repoView.test.js test/panelHost.test.js test/host.test.js`
  Expected: the new tests FAIL (`Cannot find module '../src/repoView'`, `panel.act is not a function`, …).

- [ ] **Step 3: Implement** `src/repoView.js`, `PanelProvider#act` (and `onMessage` calling it), and the commands in
  `activate`. Checks: repo `^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$`, account `^[A-Za-z0-9-]+$`, number an integer from 1 to
  2147483647. A PR's address is `https://github.com/<repo>/pull/<number>`. `chat` is
  `!!(await handoff.findSession(url))`; a tracked PR's own record of its chat is `pr.origin || origins.get(url)`, as
  `openChat` reads it.

- [ ] **Step 4: Run Step 2's command.** Expected: all pass.

- [ ] **Step 5: Run the part's suite.** `npm test` Expected: `ℹ fail 0`.

- [ ] **Step 6: Commit** `src/repoView.js src/panel.js src/extension.js test/repoView.test.js test/panelHost.test.js
  test/host.test.js`: "PRs part: answers for a repo's tab".

### Task 3: A line in the PRs panel opens the PR's page

**Files:**
- Modify: `parts/pull-requests/src/panel.js`, `parts/pull-requests/media/panel.js`
- Test: `parts/pull-requests/test/panelHost.test.js`, `test/panelPage.test.js`

**Interfaces:**
- Consumes: `gannet.openRepoPanel({ repo, number, account }) → 'shown' | anything else` (Task 7 registers it; the
  tests fake it with `ui.extraHandlers`).
- Produces: the page's message for a click on a line is `{ type: 'pull', url }` (it was `chat`).

- [ ] **Step 1: Write the failing tests.** In `test/panelHost.test.js`:
  - `a line click opens the PR in its repo's tab`: a handler answering `'shown'` is executed with the fixture PR's
    `{ repo: 'acme/widgets', number, account: 'octo-dev' }`; `handoff.openSession` and `env.openExternal` are not
    called.
  - `with the Repos part not there, failing, or not showing the tab, the click does what it did`: no handler, a
    handler that rejects, a handler answering `undefined` → each time `handoff.openSession` gets `{ url }`, and the
    browser opens when it answers `'none'`.
  - `a Repos part switched off after the window started`: the handler is removed after a first click; the second
    click falls back.
  In `test/panelPage.test.js`: a click on a line posts `{ type: 'pull', url }`; the reason link, the second link and
  `↗` post what they posted.

- [ ] **Step 2: Run them.** `node --test --test-force-exit test/panelHost.test.js test/panelPage.test.js`
  Expected: the new tests FAIL.

- [ ] **Step 3: Implement `PanelProvider#showPull(pr)`**: executes the command, counts only `'shown'`, and on anything
  else, a rejection included, calls `openChat(pr)`. `onMessage` routes `pull` to it. The page's line posts `pull`; its
  comment says the line opens the PR's page.

- [ ] **Step 4: Run Step 2's command.** Expected: all pass.

- [ ] **Step 5: Run the part's suite.** `npm test` Expected: `ℹ fail 0`.

- [ ] **Step 6: Commit** `src/panel.js media/panel.js test/panelHost.test.js test/panelPage.test.js`: "PRs panel: a
  line opens the PR's page in its repo's tab".

### Task 4: The Repos part cleans GitHub's HTML

**Files:**
- Create: `parts/repos/src/clean.js`
- Modify: `parts/repos/package.json` (`test:offline` runs the new test)
- Test: `parts/repos/test/clean.test.js` (new)

**Interfaces:**
- Produces: `cleanHtml(html: string) → string`: HTML made only of the allowed tags and attributes, all text escaped.
  Allowed tags: `p br hr h1 h2 h3 h4 h5 h6 strong b em i del s code pre blockquote ul ol li table thead tbody tr th td
  details summary sup sub kbd span div a img`. Attributes: `a[href]` when, after decoding entities and trimming, it is
  an `https:` address; `img[src]` when `https:` on `github.com` or a host ending in `.githubusercontent.com`, with
  `img[alt]`; `ol[start]` when an integer; `th[align]`, `td[align]` when `left`, `center` or `right`. Nothing else.
  The content of `script style iframe object embed noscript template textarea title svg math select` goes with the
  tag; another tag that is not allowed goes and its text stays. Comments and doctypes go. A task list's box
  (`input[type=checkbox]`) becomes `☑` when checked, else `☐`. Tags left open are closed at the end; an end tag with
  nothing open to close goes.

- [ ] **Step 1: Write the failing test** `test/clean.test.js`, ending in `console.log('CLEAN OK')`:
  ```js
  const assert = require('assert');
  const { cleanHtml: c } = require('../src/clean.js');
  assert.strictEqual(c('<p>hi <script>alert(1)</script>there</p>'), '<p>hi there</p>');
  assert.strictEqual(c('<img src="https://evil.example/x.png" onerror="alert(1)">'), '');
  assert.strictEqual(c('<img src="https://private-user-images.githubusercontent.com/1/a.png?jwt=x" alt="shot" onerror="x">'),
    '<img src="https://private-user-images.githubusercontent.com/1/a.png?jwt=x" alt="shot">');
  for (const href of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', '&#106;avascript:alert(1)', ' javascript:x',
    'data:text/html,x', 'vbscript:x', 'http://github.com', '/acme/widgets', '#top'])
    assert.strictEqual(c(`<a href="${href}">x</a>`), '<a>x</a>', href);
  assert.strictEqual(c('<a href="https://github.com/mina" class="user-mention" onclick="x">@mina</a>'),
    '<a href="https://github.com/mina">@mina</a>');
  assert.strictEqual(c('<svg><script>alert(1)</script></svg>ok'), 'ok');
  assert.strictEqual(c('<math><mi>x</mi></math>ok'), 'ok');
  assert.strictEqual(c('<p style="background:url(x)">a</p>'), '<p>a</p>');
  assert.strictEqual(c('<img srcset="https://evil.example/x.png 2x" alt="a">'), '');
  assert.strictEqual(c('<!-- <img src=x onerror=alert(1)> -->ok'), 'ok');
  assert.strictEqual(c('<b>open'), '<b>open</b>');
  assert.strictEqual(c('a</div>b'), 'ab');
  assert.strictEqual(c('<p title="&quot;><script>x</script>">t</p>'), '<p>t</p>');
  assert.strictEqual(c('5 &lt; 6 &amp; "q"'), '5 &lt; 6 &amp; &quot;q&quot;');
  assert.strictEqual(c('<li><input type="checkbox" checked disabled> done</li>'), '<li>☑ done</li>');
  assert.strictEqual(c('<g-emoji alias="tada">🎉</g-emoji>'), '🎉');
  assert.strictEqual(c('<div class="highlight"><pre><span class="pl-k">const</span></pre></div>'),
    '<div><pre><span>const</span></pre></div>');
  assert.strictEqual(c('<ol start="3"><li>x</li></ol>'), '<ol start="3"><li>x</li></ol>');
  ```

- [ ] **Step 2: Run it.** `cd parts/repos && node test/clean.test.js` Expected: FAIL, `Cannot find module '../src/clean.js'`.

- [ ] **Step 3: Implement `cleanHtml`.** A small tokenizer over the string (text, start tag with its attributes, end
  tag, comment, doctype) and a stack of the allowed tags open. Attribute values and text are decoded (`&amp; &lt; &gt;
  &quot; &apos; &nbsp;`, `&#…;`, `&#x…;`), then checked; the output escapes `& < > " '`. Unknown named entities stay as
  text.

- [ ] **Step 4: Run Step 2's command.** Expected: `CLEAN OK`.

- [ ] **Step 5: Add it to `test:offline`, run the suite.** `npm run -s test:offline` Expected: every test prints its
  `OK`, exit 0.

- [ ] **Step 6: Commit** `src/clean.js test/clean.test.js package.json`: "Repos part: clean GitHub's HTML".

### Task 5: The repo tab's page

**Files:**
- Create: `parts/repos/media/repo.js` (the page script; exports its pure functions under Node as `media/page.js` does),
  `parts/repos/media/repo.css` (the dot colours copied from `parts/pull-requests/media/panel.css`)
- Modify: `parts/repos/package.json` (`test:offline`)
- Test: `parts/repos/test/repoPage.test.js` (new)

**Interfaces:**
- Consumes: Task 2's `pulls`, `page` and `error` shapes, with every `bodyHtml` already cleaned by the host (Task 6).
- Produces:
  - Draws on `{ type: 'draw', view }`, `view = { header, body }`. `header = { repo, place, copies: string[], copy }`:
    `place` is the chosen copy's `/git/widgets · main`, or `only on GitHub`; `copies` the copies' paths and `copy` the
    chosen one's index. `body` is `{ kind: 'reading' }`, `{ kind: 'list', pulls, total, login }`, `{ kind: 'pull',
    page, login, busy }` (`busy`: the busy words the host set for a click, or null) or `{ kind: 'error', error,
    number? }` (`number` when a PR's reading failed; `error.kind` may also be `'notRunning'`). Each draw saves
    `{ repo, number }` with `setState`, `number` only on a PR's page or its error.
  - No row of links under the header: stage 2 adds it.
  - Posts `{ type: 'ready' }` on load; on clicks `{ type: 'refresh' }`, `{ type: 'list' }`, `{ type: 'pull', number }`,
    `{ type: 'act', which }`, `{ type: 'chat' }`, `{ type: 'link', url }`, `{ type: 'github', what }` (`what`:
    `'repo'`, `'pull'` or `'pulls'`); on a change of the copy chooser, `{ type: 'copy', index }`.
  - Pure, for the tests: `ago(iso, now)`, `headerHtml(header, onPr)`, `listHtml(body, now)`, `pullHtml(body, now)`,
    `reviewLine(page, login, busy)`, `errorHtml(error, number)`, `clickMessage(dataset, href) → message | null`.

- [ ] **Step 1: Write the failing test** `test/repoPage.test.js`, ending in `console.log('REPO PAGE OK')`. Assertions:
  - `ago`: 30 s → `just now`; 1 min → `a minute ago`; 5 min → `5 minutes ago`; 1 h → `an hour ago`; 3 h → `3 hours
    ago`; 30 h → `yesterday`; 4 d → `4 days ago`; 9 d → `last week`; 20 d → `2 weeks ago`; 40 d in the same year → the
    date as `toLocaleDateString('en-US', { month: 'short', day: 'numeric' })`; another year → with `, 2025`.
  - `headerHtml`: `acme/widgets`, the place, a refresh button (`data-act="refresh"`) and `Open on GitHub ↗`
    (`data-act="github" data-what="repo"`); with `onPr` true, no `Open on GitHub ↗`. Two or more copies → a
    `<select data-act="copy">` of the paths with the chosen one selected; one copy → none.
  - `listHtml`: a line has the state's text with class `dot <dot>`, `#45`, the title escaped (`<b>` → `&lt;b&gt;`),
    `you · 3 hours ago` when `author === login`, `mina · …` otherwise, and `data-act="pull" data-number="45"`. No PRs
    → `No open PRs.`. `total` 31 with 30 lines → a last line `1 more open PR on GitHub ↗`; 32 → `2 more open PRs on
    GitHub ↗`, both `data-act="github" data-what="pulls"`.
  - `pullHtml`: a top row of `← PRs` (`data-act="list"`), `Open its chat` (`data-act="chat"`) only when `page.chat`,
    and `Open on GitHub ↗` (`data-act="github" data-what="pull"`). `Cache the token per account #45`; the badge `Open`,
    `Draft`, `Merged` or `Closed`; `you want to merge 2 commits into main from token-cache · 3 hours ago · +84 −12 in
    5 files`, the time `updatedAt`'s (`mina wants to merge …`; with `mergedBy` `lee`, `lee merged 2 commits …`;
    `1 commit`, `in 1 file`). Then `reviewLine`. The description: `you opened this yesterday` (from `createdAt`) over
    `bodyHtml` as given, or `No description.`; `○ 2 commits: A · B` (four, three named: `○ 4 commits: A · B · C · and
    1 more`). The timeline: `mina commented 3 hours ago`, `mina requested changes …`, `mina approved …`, `mina
    reviewed …` (`COMMENTED` and `DISMISSED`), each over its `bodyHtml` as given, a line comment under `src/token.js
    line 42`. `earlier` 22 → a first line `22 earlier comments on GitHub`, as plain text (1 → `1 earlier comment on
    GitHub`). A login equal to `login` reads `you` everywhere; logins, paths, titles and branch names are escaped.
  - `reviewLine`, parts joined by ` · `:
    - tracked `{ text: 'changes requested', actionKind: 'prompt' }`, `mina` requesting changes, `review-bot` approving,
      checks 6 of 6 → the link `changes requested` (`data-act="act" data-which="action"`) followed by ` by mina`, then
      `checks: 6 of 6 passed`, then `review-bot approved`;
    - `extraText` → a second link (`data-which="extra"`); `busy` set, or `tracked.busy` (with its `busyText`) → the
      busy words as plain text where the links were; `tracked.error` → a line under the reviews line;
    - untracked with `line: { text: 'checks 3/5' }` → `checks 3/5` as plain words and no `checks:` part;
    - a state other than `changes requested`, with `mina` requesting changes → `changes requested by mina` after the
      checks part;
    - `lee` and `mina` approving → `lee and mina approved`; three → `lee, mina and review-bot approved`;
    - checks 4 of 6 with 2 failed → `checks: 4 of 6 passed, 2 failed`; 1 running → `…, 1 running`; none → no part;
    - `line` and `tracked` null (a merged PR) → it begins with the checks part.
  - `errorHtml`: each kind's message escaped and `Try again` (`data-act="refresh"`); `sso` adds `Open on GitHub ↗` as
    a link to `error.url`. With a `number`, the PR's top row comes first, with `← PRs` and `Open on GitHub ↗` and no
    `Open its chat`.
  - `clickMessage`: `{ act: 'pull', number: '45' }` → `{ type: 'pull', number: 45 }`; `{ act: 'pull', number: 'x' }` →
    null; an `a` with an `href` inside PR text → `{ type: 'link', url: href }`; `{ act: 'act', which: 'action' }` →
    `{ type: 'act', which: 'action' }`; `{ act: 'github', what: 'pulls' }` → `{ type: 'github', what: 'pulls' }`;
    `{ act: 'copy', index: '1' }` → `{ type: 'copy', index: 1 }`.

- [ ] **Step 2: Run it.** `node test/repoPage.test.js` Expected: FAIL, `Cannot find module '../media/repo.js'`.

- [ ] **Step 3: Implement `media/repo.js` and `media/repo.css`.** One delegated click handler that turns a click into
  `clickMessage(target.dataset, href)` and stops a link's default; the chooser's `change` handler posts
  `clickMessage({ act: 'copy', index: value })`.

- [ ] **Step 4: Run Step 2's command.** Expected: `REPO PAGE OK`.

- [ ] **Step 5: Add it to `test:offline`, run the suite.** `npm run -s test:offline` Expected: exit 0.

- [ ] **Step 6: Commit** `media/repo.js media/repo.css test/repoPage.test.js package.json`: "Repos part: the repo
  tab's page".

### Task 6: The repo tab's host

**Files:**
- Create: `parts/repos/src/repoPanel.js`; `parts/repos/media/cat-light.svg` and `media/cat-dark.svg`, copies of
  `media/cat.svg` with `fill` `#424242` and `#c5c5c5` (a tab draws its icon as a picture, not in the theme's colours)
- Modify: `parts/repos/test/stubs.js` (`window.createWebviewPanel`, after the PRs part's stub;
  `window.registerWebviewPanelSerializer`; `window.tabGroups`; `ViewColumn`), `parts/repos/package.json`
- Test: `parts/repos/test/repoPanel.test.js` (new)

**Interfaces:**
- Consumes: Task 2's commands; Task 4's `cleanHtml`; Task 5's view and messages; `local.checkoutsOf(fullName)` on the
  object `createLocalRepos` makes, and `branchOf(dir)`, exported by `src/localRepos.js` (synchronous).
- Produces:
  - `createRepoPanels({ vscode, extensionUri, workspaceState, local, restoreWaitMs = 10000 })` →
    `{ open(spec) → Promise<'shown'|undefined>, dispose() }`, `spec = { repo, account, number? }` checked as in
    Task 2. Registers the serializer for `gannet.repo`. Keeps `{ [repo in lower case]: account }` in
    `workspaceState` under `gannet.repoTabs.v1`.
  - `pickColumn(groups) → number | 'beside'`, `groups = [{ viewColumn, isActive, viewTypes: string[] }]`. A group is
    for chats when it has a tab and every tab's view type ends with `perch.session` (VS Code reports
    `mainThreadWebview-perch.session`). The answer: the active group's column when it is not for chats; else the
    lowest column that is not; else `'beside'`, opened as `ViewColumn.Beside`.

- [ ] **Step 1: Write the failing test** `test/repoPanel.test.js`, ending in `console.log('REPO PANEL OK')`, with
  fake `kestrel.*` commands registered on the stub. Assertions:
  - `open({ repo: 'acme/widgets', account: 'lee' })` answers `'shown'` and makes one panel of type `gannet.repo`,
    title `acme/widgets`, `iconPath` `{ light: …/media/cat-light.svg, dark: …/media/cat-dark.svg }`, `enableScripts:
    true`, `retainContextWhenHidden: true`, `localResourceRoots` the media folder. A second open, `Acme/Widgets`
    included, reveals the same panel. Opened with `account: 'mina'` it reads with mina. `open({ repo: 'acme/gears',
    account: 'lee' })` for a repo with no copy and no line works, with `place: 'only on GitHub'`. A spec that fails
    the checks answers `undefined` and opens nothing.
  - The html's policy is `default-src 'none'; style-src <cspSource>; img-src <cspSource> https://github.com
    https://*.githubusercontent.com; script-src 'nonce-<nonce>'`, and its one script, `media/repo.js`, has that nonce.
  - The first post is `{ type: 'draw', view: { header: { repo: 'acme/widgets', place: '/git/widgets · main', … },
    body: { kind: 'reading' } } }`; then the list from `kestrel.repoPulls({ repo: 'acme/widgets', account: 'lee' })`.
    `place` is the copy's path and its `branchOf`, as the tree's checkout line shows them, without `pushes as`; with
    two copies `copies` holds both paths. With `number: 45` it reads `kestrel.pullPage({ repo, number: 45, account })`.
    A `<script>` in the page's `bodyHtml`, a timeline item's and a line comment's is gone from what is posted.
  - `pickColumn`: an active group with a file → its column; an active group of `mainThreadWebview-perch.session` tabs
    only and a group with a file at column 1 → 1; an empty group is not for chats; every group for chats → `'beside'`.
  - Messages: `link` to `https://github.com/acme/widgets/pull/45` → `env.openExternal` once; to `javascript:x`,
    `command:workbench.action.reloadWindow`, `vscode://x`, `file:///etc/passwd` → never. `act` (`which: 'action'`) →
    `kestrel.pullAct({ repo: 'acme/widgets', number: 45, which: 'action' })` for the PR drawn last, a `url` or
    `number` in the message ignored; while it runs the view has `busy: 'merging…'` (`'updating…'` for `update`, null
    for a prompt), and when it ends the page is read again. `chat` → `kestrel.openPullChat({ repo, number: 45 })`.
    `pull` with 45 reads PR 45; with `'45'`, `-1`, `1.5`, nothing. `github`: `what: 'repo'` →
    `https://github.com/acme/widgets`; `'pull'` → the PR drawn or tried last, `…/pull/45` (on the list, nothing);
    `'pulls'` → `…/pulls`; any other `what`, nothing. `list` reads again only when the last list reading is over 60 s
    old, and otherwise draws that list. `refresh` reads now. `copy` 1 with two copies → the second's `place`; 5 →
    ignored.
  - A PR whose reading fails draws `{ kind: 'error', error, number: 45 }`.
  - Only the latest request is drawn: a list reading held open, then `pull` 45 answered → the PR is drawn; the list's
    answer, when it comes, is not posted.
  - No `kestrel.repoPulls` → `body: { kind: 'error', error: { kind: 'notRunning', message: 'The PRs part is not
    running.' } }`; once it is registered, `refresh` draws the list.
  - Restore: the serializer given `{ repo: 'acme/widgets', number: 45 }` reads PR 45 with the account kept under
    `gannet.repoTabs.v1`; given `{ repo: 'acme/widgets', number: 45, url: 'https://evil.example/x' }` it does the same
    and uses nothing else. Given `{ repo: '../x' }`, `{ repo: 'acme/widgets/x' }`, `{ repo: 'a<b>/c' }`, `{ repo:
    'acme/widgets', number: '45' }`, or a repo whose tab is open, it disposes the panel and reads nothing. With no
    account kept: `body: { kind: 'error', error: { kind: 'other', message: "Open this repo's panel again from Repos
    or the PRs panel." } }`. With `restoreWaitMs: 50` and no `kestrel.*` commands it draws `reading…`, tries again,
    and after the wait draws the not-running line; registered during the wait, it draws the PR.
  - A closed tab is forgotten: its `gannet.repoTabs.v1` entry goes, and `open` afterwards makes a new tab.

- [ ] **Step 2: Run it.** `node test/repoPanel.test.js` Expected: FAIL, `Cannot find module '../src/repoPanel.js'`.

- [ ] **Step 3: Implement `src/repoPanel.js`** and the stub's additions. A call to another part goes through
  `vscode.commands.executeCommand`; a rejection whose message says the command was not found means the part is not
  running. Each tab counts its requests and draws an answer only when it is the latest. The column comes from
  `pickColumn` over `vscode.window.tabGroups.all`. On `ready` the host draws its last view, or starts reading.

- [ ] **Step 4: Run Step 2's command.** Expected: `REPO PANEL OK`.

- [ ] **Step 5: Add it to `test:offline`, run the suite.** `npm run -s test:offline` Expected: exit 0.

- [ ] **Step 6: Commit** `src/repoPanel.js media/cat-light.svg media/cat-dark.svg test/repoPanel.test.js
  test/stubs.js package.json`: "Repos part: a repo's tab with its PRs".

### Task 7: The button on a repo's line, and the command

**Files:**
- Modify: `parts/repos/media/page.js` (the panel button, `ICONS.panel`, the `features` message),
  `parts/repos/src/sidebar.js`, `parts/repos/src/extension.js`, `parts/repos/package.json` (`activationEvents`:
  `onWebviewPanel:gannet.repo`); the root `package.json`, made again by `node scripts/build-manifest.js`
- Test: `parts/repos/test/page.test.js`, `test/sidebar.test.js`, `test/host.test.js`

**Interfaces:**
- Consumes: Task 6's `createRepoPanels`.
- Produces: `gannet.openRepoPanel(spec) → Promise<'shown'|undefined>` (internal, not in `contributes.commands`);
  `rowHtml(row, depth, st, features = {})`; the page message `{ type: 'features', panel: boolean }`, posted on
  `ready` and when `agenticWorks.pullRequests.enabled` changes.

- [ ] **Step 1: Write the failing tests.**
  - `test/page.test.js`: a `repo-remote`, `repo-local` and `repo-multi` row with `{ panel: true }` has
    `data-act="panel"` with `title="PRs"`, after the Recent button and before `data-act="checkout"`; without the
    fourth argument or with `{ panel: false }` it has none; a `checkout-local` row never has one.
  - `test/sidebar.test.js`: `act` `panel` on a repo node executes `gannet.openRepoPanel` with `{ repo:
    'acme/widgets', account: 'lee' }`; on any other node, nothing. `ready` posts `{ type: 'features', panel: true }`
    when `agenticWorks.pullRequests.enabled` is true and `panel: false` when false; a change of that setting posts it
    again.
  - `test/host.test.js`: activation registers `gannet.openRepoPanel` and a serializer for `gannet.repo`; the part's
    manifest lists `onWebviewPanel:gannet.repo` in `activationEvents`.

- [ ] **Step 2: Run them.** `node test/page.test.js && node test/sidebar.test.js && node test/host.test.js`
  Expected: FAIL at the first new assertion.

- [ ] **Step 3: Implement.** The button's icon is a small window (a box with a bar under its top edge), drawn as the
  other `ICONS` are. `sidebar.js` posts the features on `ready` and on a change of the setting, through
  `vscode.workspace.onDidChangeConfiguration`, disposed with the sidebar. `extension.js` makes the panels and
  registers the command.

- [ ] **Step 4: Run Step 2's command.** Expected: `PAGE OK`, `SIDEBAR OK`, `HOST OK`.

- [ ] **Step 5: Make the root manifest again and check it; run the suite.**
  `node scripts/build-manifest.js && node scripts/build-manifest.js --check` (from the root), then
  `cd parts/repos && npm run -s test:offline`. Expected: the check passes; exit 0.

- [ ] **Step 6: Commit** `parts/repos/media/page.js parts/repos/src/sidebar.js parts/repos/src/extension.js
  parts/repos/package.json parts/repos/test/page.test.js parts/repos/test/sidebar.test.js parts/repos/test/host.test.js
  package.json`: "Repos: a repo's line opens its tab".

### Task 8: The design says what was built

**Files:**
- Modify: `docs/notes/106-repo-panel.md`, `parts/repos/README.md`, `parts/pull-requests/README.md`,
  `parts/pull-requests/docs/notes/101-design.md` (what a line click does), `parts/repos/docs/notes/101-gannet.md`
  (the line's new button)
- Delete: `docs/superpowers/plans/2026-11-28-repo-panel-stage-1.md`

- [ ] **Step 1: Bring the ledger's rulings into note 106.** Every `Ruling:` that changes what was designed goes into
  the section it changes. The status paragraph and [Stages](../../notes/106-repo-panel.md#stages) say stage 1 is
  built. Record the SHA of the last commit that still holds this plan, and the PR's number once the branch has one.
- [ ] **Step 2: Link both ways.** Each part's README links to note 106; note 106's "Where the rest is" links both
  READMEs. The PRs part's design says a line click opens the PR's page, with **Open its chat** there; gannet's note
  names the button.
- [ ] **Step 3: Delete this plan.**
- [ ] **Step 4: Run every offline test.** `make test` (from the root) Expected: exit 0, the manifest check and the
  wording tests among them.
- [ ] **Step 5: Commit** the five notes and READMEs and the plan's deletion: "Repo panel stage 1: the design records
  what was built; the plan is deleted".
