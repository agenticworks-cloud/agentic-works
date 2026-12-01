# The gateway budget in a gateway tab's footer — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use trivialpowers:subagent-driven-development (recommended) or trivialpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Claude tab on the company's gateway shows the person's gateway budget in its footer (`27.1d 86%`). The
reading comes from the company file's `gateway.budgetCommand` and links to its `gateway.usagePage`.

**Architecture:** The company file gains two optional gateway fields. The key helper's runner is split so a second
caller can use it. `budgetCommand.js` runs the budget command and checks its JSON. `budget.js` (pure) turns a reading
and the reader's state into the footer's words. `budgetReader.js` decides when to run. The host wires the reader to
the gateway tabs, window focus and Get a key. The page draws the reading in the footer and the usage panel.

**Tech Stack:** Node.js (the VS Code extension host); the page script in `parts/agents/src/webview.js` (a template
literal); plain `assert` test scripts (`npm test` in `parts/agents`, `make test` at the root); JSDOM for the page.

**Spec:** `parts/agents/docs/notes/204-gateway-budget.md` (approved by Sean, 2026-12-01).

The design holds every design decision; this plan holds build steps and code-level names only, and is deleted when
the work merges. If a decision changes during the build, change the design in the same commit.

## Global Constraints

- Public repo: no company names and not the extension's old name (`test/noCompanyNames.test.js`,
  `test/noOldName.test.js`). Tests use `example.com` addresses and "Example Co", as the existing tests do.
- The helper's stdout is never logged, posted to a page, or kept past parsing. Reasons and progress lines are masked
  with `maskReason` (`parts/agents/src/keyCommand.js`).
- `src/company.js` is copied byte for byte to `parts/agents/src/company.js` (`test/company.test.js` checks).
- The page script is a template literal: an apostrophe inside a page string is written `\\'` and a newline `\\n`,
  as the code around it does. `test/page.test.js` stops first with "PAGE SCRIPT DOES NOT PARSE" when one is short.
- The spec's numbers, verbatim: a reading's time limit 2 minutes, a sign-in's 12; a minute's freshness on view;
  20 seconds after a turn; every 5 minutes in view with focus; a 30-second floor; waits of 1, 2, 5 and 10 minutes
  after failures; 5 minutes apart while a sign-in is needed; italics after 15 minutes; at most 4 extras; `name` and
  `period` at most 40 characters, `note` at most 200; `WORKS_SIGN_IN=1`; exits 0, 2, other.
- Colors: `agents.meter.warnBelow` (25) and `agents.meter.errorBelow` (10), in percent left, compared with the exact
  share left as `meter.js` `summarize` does; `agents.meter.display` (`used` shows the share used).
- Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. A reading whose `resetsAt` has passed (read just before the refill): the percent without a time, in italics, and
   "Refilled <date>; the next reading shows the new period." (Task 4.)
2. More spent than the budget (`used` > `limit`): 0% and "Budget spent", never a negative percent. (Task 4.)
3. A refresh, a turn's end and a poll arriving while a run is going: one run after it, never two at once. (Task 5.)
4. The company file changing under an open window (the budget command removed, or the gateway file moved to another
   address): the next `sendTabs` posts `budget: null`, and nothing more runs. (Task 6.)
5. The helper's JSON with a trailing newline, and `limit: 0`: the first is a reading, the second "isn't a budget".
   (Task 3.)

---

### Task 1: Bring works2 up to main, and record the approved design

works2 is an ancestor of main (main is 50 commits ahead, at release 1.1.24), so this is a fast-forward. Main also
carries the fix (3a1be15) that keeps `make test` away from the home's real `~/.claude/skills`: never run `make test`
in works2 before this task.

**Files:** none changed by hand.

- [ ] **Step 1: Fast-forward to main**

Run: `cd /git/agentic-works/.worktrees/works2 && git merge --ff-only main`
Expected: "Fast-forward". The uncommitted note 204, the Proposals line in `101-purpose-and-rationale.md` and this
plan stay as they are (main doesn't touch them).

- [ ] **Step 2: Run the whole suite**

Run: `make test` (repo root)
Expected: green. If it is red, stop and report it: it is main's state, not this plan's.

- [ ] **Step 3: Commit the approved design and this plan**

```bash
git add parts/agents/docs/notes/204-gateway-budget.md parts/agents/docs/notes/101-purpose-and-rationale.md docs/superpowers/plans/2026-12-01-gateway-budget.md
git commit -m "Note 204: approved; the plan for building it"
```

### Task 2: The company file's `budgetCommand` and `usagePage`

**Files:**
- Modify: `src/company.js` (`gateway(g, home)`), then copy it to `parts/agents/src/company.js`
- Test: `test/company.test.js` (after the `kc` block)

**Interfaces:**
- Produces: `readCompany(file).company.gateway.budgetCommand: string[] | null` (its first word `~/`-expanded and
  absolute) and `.usagePage: string` (`''` when absent).

- [ ] **Step 1: Write the failing tests**

```js
// a budget command: argv, as the key command (note 204)
const bc = (budgetCommand) => read({ name: 'G', gateway: { name: 'g', baseUrls: ['http://a.example.com'], keyPage: 'https://a.example.com/k', budgetCommand } });
assert.deepStrictEqual(bc(['~/.local/bin/get-budget', '--json']).company.gateway.budgetCommand, ['/h/.local/bin/get-budget', '--json']);
assert.strictEqual(bc(null).company.gateway.budgetCommand, null);
assert.strictEqual(bc(undefined).company.gateway.budgetCommand, null);
for (const [v, at] of [[[], 'gateway.budgetCommand:'], [['relative/get-budget'], 'gateway.budgetCommand[0]:'], ['~/x', 'gateway.budgetCommand:']]) {
  const r = bc(v); assert.strictEqual(r.ok, false, JSON.stringify(v)); assert.ok(r.error.startsWith(at), r.error);
}
// the page the footer's budget reading links to
const up = (usagePage) => read({ name: 'G', gateway: { name: 'g', baseUrls: ['http://a.example.com'], keyPage: 'https://a.example.com/k', usagePage } });
assert.strictEqual(up('https://a.example.com/usage/').company.gateway.usagePage, 'https://a.example.com/usage/');
assert.strictEqual(up(undefined).company.gateway.usagePage, '');
for (const v of ['ftp://a.example.com/u', 'a.example.com/u', 7]) {
  const r = up(v); assert.strictEqual(r.ok, false, String(v)); assert.ok(r.error.startsWith('gateway.usagePage:'), r.error);
}
```

Also add `budgetCommand: null, usagePage: ''` to the expected object of the `g` assertion (the one ending
`routerPrefixes: [], keyCommand: null`).

- [ ] **Step 2: Run them to see them fail**

Run: `node test/company.test.js`
Expected: FAIL, an `AssertionError` on `budgetCommand`.

- [ ] **Step 3: Implement**

In `gateway(g, home)`, validate `budgetCommand` with the same steps as `keyCommand` (one local helper for both, so
the messages read `gateway.budgetCommand: …` and `gateway.budgetCommand[0]: …`), and `usagePage` with `isHttp`
(`new Invalid('gateway.usagePage', 'must be an http or https URL')`) when it isn't `undefined`. Return both. Then
`cp src/company.js parts/agents/src/company.js`.

- [ ] **Step 4: Run them to see them pass**

Run: `node test/company.test.js`
Expected: exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/company.js parts/agents/src/company.js test/company.test.js
git commit -m "Company file: gateway.budgetCommand and gateway.usagePage (note 204)"
```

### Task 3: A general helper runner, and the budget command

**Files:**
- Modify: `parts/agents/src/keyCommand.js` (split out `runHelper`; `runKeyCommand`'s results don't change)
- Create: `parts/agents/src/budgetCommand.js`
- Create: `parts/agents/test/fixtures/fakeBudgetCommand.js`
- Create: `parts/agents/test/budgetCommand.test.js`
- Modify: `parts/agents/package.json` (`test:offline`: `node test/budgetCommand.test.js` after `node test/keyCommand.test.js`)

**Interfaces:**
- Produces, in `keyCommand.js` (exported):
  `runHelper(argv: string[], o?: { timeoutMs, env, cwd, drainMs, killGraceMs, signal, onProgress, maxStdout = 65536 }) → Promise<HelperOutcome>`,
  where `HelperOutcome = { end: 'exit' | 'timeout' | 'tooMuch' | 'cancelled' | 'missing' | 'unstartable', code: number | null, signal: string | null, stdout: string, lastErr: string, errCode: string | null }`.
  - `stdout` is set only when `end` is `'exit'`.
  - `lastErr` is the last non-empty stderr line, not yet masked.
  - `missing` covers ENOENT and an argv that isn't a non-empty list; `unstartable` is any other spawn error, with
    its `errCode`.
  - Spawning, the process group, the drain, the kill and the progress lines stay as they are. `runKeyCommand`
    becomes a mapping from the outcome to today's results.
- Produces, in `budgetCommand.js`:
  - `READ_TIMEOUT_MS = 120000`, `SIGN_IN_TIMEOUT_MS = 720000`
  - `parseBudget(text: string) → Reading | null`, with
    `Reading = { limit: number | null, used: number, currency: string, resetsAt: string | null, since: string | null, period: string, extras: Extra[], pending: boolean, note: string }`
    and `Extra = { name: string, left: number | null, until: string | null, shared: boolean }`
  - `runBudgetCommand(argv: string[], o?: { signIn?: boolean, env?: object, signal?: AbortSignal, onProgress?: (line: string) => void, timeoutMs?: number }) → Promise<BudgetResult>`,
    with `BudgetResult = { ok: true, reading: Reading } | { ok: false, kind: 'signIn' | 'timeout' | 'cancelled' | 'failed', reason: string }`.
    - `reason` is masked, one line, with no trailing period; `''` for `'signIn'` and `'cancelled'`.
    - `timeoutMs` defaults to `SIGN_IN_TIMEOUT_MS` with `signIn`, else `READ_TIMEOUT_MS`.
    - With `signIn`, the env gets `WORKS_SIGN_IN: '1'`.
  - The reasons Agentic Works writes, exactly:
    - `the budget helper isn't installed`
    - `the budget helper took too long`
    - `the budget helper printed nothing`
    - `the budget helper printed something that isn't a budget`
    - `the budget helper printed more than a budget`
    - `the budget helper exited with code N`
    - `the budget helper was stopped (SIGNAL)`
    - `the budget helper could not be started (CODE)`

`parseBudget` follows 204's table. The text is trimmed, then parsed. Unknown keys are ignored; anything else that
breaks a rule returns `null`.
- `limit`: the key is required; a finite number above 0, or `null`.
- `used`: required; a finite number, 0 or more.
- `currency`: matches `/^[A-Z]{3}$/`; default `USD`.
- `resetsAt` and `since`: `null`, or a string `Date.parse` accepts.
- `period`: a string of at most 40 characters; default `''`.
- `extras`: an array or `null`; the first 4 are kept. Each is an object with:
  - `name`: a non-empty string of at most 40 characters;
  - `left`: the key is required; a finite number, 0 or more, or `null`;
  - optionally `until`, as `resetsAt`;
  - optionally `shared`, a boolean; default `false`.
- `pending`: a boolean; default `false`.
- `note`: a string of at most 200 characters with no line break; default `''`.

The fake helper's mode is `argv[2]`:
- `ok`: writes `reading the budget` to stderr, prints `argv[3]`, exits 0.
- `signin`: exits 2.
- `fail`: writes `argv[3]`, or `the gateway can't be reached (on the VPN?).`, as the last stderr line; exits 1.
- `quiet`: exits 3 with no stderr.
- `sleep`: never ends.
- `empty`: exits 0 and prints nothing.
- `big`: prints 1 MiB.
- `env`: prints `{"limit":600,"used":1,"note":"<the env var named argv[3], or unset>"}`.
- `count`: appends a line to the file `argv[3]`, then prints `argv[4]`. Task 6 counts runs with it.

- [ ] **Step 1: Write the failing tests** (`test/budgetCommand.test.js`, inside an async IIFE as
  `keyCommand.test.js` is, with its `fake(...)` helper pointed at `fakeBudgetCommand.js`)

```js
const R = { limit: 600, used: 83.91, currency: 'USD', resetsAt: '2026-12-27T22:57:12Z', since: '2026-11-27T22:57:12Z', period: '30 days',
  extras: [{ name: 'Temporary budget', left: 42, until: '2026-12-03T17:00:00Z' }, { name: 'Team budget', left: 300, until: '2026-12-31T08:00:00Z', shared: true }],
  pending: false, note: 'Temporary and team budgets are spent before the regular one.' };
const RN = { ...R, extras: [{ ...R.extras[0], shared: false }, R.extras[1]] };
assert.deepStrictEqual(parseBudget(JSON.stringify(R) + '\n'), RN, 'the spec\'s object, a trailing newline and all');
assert.deepStrictEqual(parseBudget('{"limit":null,"used":0,"other":1}'), { limit: null, used: 0, currency: 'USD', resetsAt: null, since: null, period: '', extras: [], pending: false, note: '' });
assert.strictEqual(parseBudget(JSON.stringify({ limit: 1, used: 0, extras: [1, 2, 3, 4, 5].map((i) => ({ name: 'x' + i, left: i })) })).extras.length, 4);
for (const bad of ['', 'not json', '[]', '{"used":1}', '{"limit":0,"used":1}', '{"limit":-5,"used":1}', '{"limit":600}', '{"limit":600,"used":-1}',
  '{"limit":600,"used":"1"}', '{"limit":600,"used":1,"currency":"usd"}', '{"limit":600,"used":1,"resetsAt":"soon"}',
  JSON.stringify({ limit: 600, used: 1, period: 'x'.repeat(41) }), JSON.stringify({ limit: 600, used: 1, note: 'x'.repeat(201) }),
  JSON.stringify({ limit: 600, used: 1, note: 'two\nlines' }), JSON.stringify({ limit: 600, used: 1, extras: [{ left: 1 }] }),
  JSON.stringify({ limit: 600, used: 1, extras: [{ name: 'n' }] }), JSON.stringify({ limit: 600, used: 1, extras: [{ name: 'n', left: -1 }] }),
  JSON.stringify({ limit: 600, used: 1, pending: 'yes' })])
  assert.strictEqual(parseBudget(bad), null, bad);

assert.deepStrictEqual([READ_TIMEOUT_MS, SIGN_IN_TIMEOUT_MS], [120000, 720000]);
assert.deepStrictEqual(await runBudgetCommand(fake('ok', JSON.stringify(R))), { ok: true, reading: RN });
assert.deepStrictEqual(await runBudgetCommand(fake('signin')), { ok: false, kind: 'signIn', reason: '' });
assert.deepStrictEqual(await runBudgetCommand(fake('fail')), { ok: false, kind: 'failed', reason: "the gateway can't be reached (on the VPN?)" });
assert.deepStrictEqual(await runBudgetCommand(fake('fail', 'refused sk-example-0123456789abcdef')), { ok: false, kind: 'failed', reason: 'refused …' });
assert.deepStrictEqual(await runBudgetCommand(['/nonexistent/agentic-works-test/get-budget']), { ok: false, kind: 'failed', reason: "the budget helper isn't installed" });
assert.deepStrictEqual(await runBudgetCommand(fake('sleep'), { timeoutMs: 200 }), { ok: false, kind: 'timeout', reason: 'the budget helper took too long' });
assert.deepStrictEqual(await runBudgetCommand(fake('empty')), { ok: false, kind: 'failed', reason: 'the budget helper printed nothing' });
assert.deepStrictEqual(await runBudgetCommand(fake('ok', '{"limit":600}')), { ok: false, kind: 'failed', reason: "the budget helper printed something that isn't a budget" });
assert.deepStrictEqual(await runBudgetCommand(fake('big')), { ok: false, kind: 'failed', reason: 'the budget helper printed more than a budget' });
assert.deepStrictEqual(await runBudgetCommand(fake('quiet')), { ok: false, kind: 'failed', reason: 'the budget helper exited with code 3' });
assert.strictEqual((await runBudgetCommand(fake('env', 'WORKS_SIGN_IN'))).reading.note, 'unset');
assert.strictEqual((await runBudgetCommand(fake('env', 'WORKS_SIGN_IN'), { signIn: true })).reading.note, '1');
{ const ac = new AbortController(); const p = runBudgetCommand(fake('sleep'), { signal: ac.signal }); ac.abort();
  assert.deepStrictEqual(await p, { ok: false, kind: 'cancelled', reason: '' }); }
{ const lines = []; await runBudgetCommand(fake('ok', JSON.stringify(R)), { onProgress: (l) => lines.push(l) }); assert.deepStrictEqual(lines, ['reading the budget']); }
```

- [ ] **Step 2: Run them to see them fail**

Run: `cd parts/agents && node test/budgetCommand.test.js`
Expected: FAIL with "Cannot find module '../src/budgetCommand'".

- [ ] **Step 3: Implement `runHelper`, then `parseBudget` and `runBudgetCommand`**

`runHelper` is `runKeyCommand`'s body, resolving the raw outcome where `settle` and the spawn errors decide today;
`runKeyCommand` maps it through `failed()` and `TEXT` to the same results as before.

- [ ] **Step 4: Run both runner tests**

Run: `node test/keyCommand.test.js && node test/budgetCommand.test.js`
Expected: exit 0, with `keyCommand.test.js` unchanged.

- [ ] **Step 5: Commit**

```bash
git add src/keyCommand.js src/budgetCommand.js test/budgetCommand.test.js test/fixtures/fakeBudgetCommand.js package.json
git commit -m "Agents: the budget command, run by the key helper's runner made general (note 204)"
```

### Task 4: The reading in words

**Files:**
- Create: `parts/agents/src/budget.js` (no `vscode`; uses `fmtEta` from `./meter`)
- Create: `parts/agents/test/budget.test.js`
- Modify: `parts/agents/package.json` (`test:offline`: `node test/budget.test.js`)

**Interfaces:**
- Consumes: `Reading` (Task 3).
- Produces: `budgetView(state: BudgetState, o: { now: number, display?: 'remaining' | 'used', warnBelow?: number, errorBelow?: number, usagePage?: boolean, locale?: string, timeZone?: string }) → BudgetView`
  and `OLD_MS = 900000`, where
  - `BudgetState = { reading: Reading | null, readAt: number | null, failure: { reason: string, at: number } | null, signIn: 'none' | 'needed' | 'running', signInEnd: { kind: 'signIn' | 'timeout' | 'failed', reason: string } | null, progress: string }`
  - `BudgetView = { text: string, level: 'ok' | 'warn' | 'error' | 'none', italic: boolean, title: string, action: 'page' | 'panel' | 'signIn' | 'none', panel: { budget: string, page: boolean, rows: Array<{ name: string, left: string, refills: string, level: 'ok' | 'warn' | 'error' }>, used: string, note: string, reason: string, signIn: boolean } }`

The rules:
- **Shares.** Left = max(0, limit − used). The percent left rounds down and the percent used rounds up (capped at
  100), after rounding the exact share to 9 decimals so float noise can't cost a point. The level comes from the
  exact share left; while an extra has `left > 0` it is `warn` at most. No limit: level `ok`.
- **Money.** `Intl.NumberFormat(locale, { style: 'currency', currency })`. A whole `limit` has no decimals ("$600");
  every other amount has two.
- **Dates.** A date is `toLocaleString(locale, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone })`.
  A time of day is `toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit', timeZone })`. Ages read
  "just now" under a minute, then "N minute(s) ago", "N hour(s) ago" and "N day(s) ago".
- **The text.**
  - `sign in` (`warn`) while a sign-in is needed, and `signing in…` (`none`) during one.
  - `—` (`none`) with no reading.
  - `$83.91` with no limit.
  - Otherwise the eta (`fmtEta`; nothing when there's no date or it has passed), a space, then the percent.
- **Italics:** pending, a reading older than `OLD_MS`, a failure newer than the reading, a `resetsAt` gone by, or
  a failure with no reading.
- **The action:**
  - `signIn` while a sign-in is needed, and `none` during one.
  - Otherwise `page` with a usage page, else `panel`.
- **The hover's lines, in order:**
  1. The head:
     - "The gateway sets you no budget. $83.91 spent this period." with no limit;
     - "Budget spent; the temporary budget ($42.00 left, until Dec 3, 5:00 PM) is covering requests." when spent
       and an extra covers it (the first extra with `left > 0`; its name's first letter lowercased when its second
       letter is lowercase);
     - "Budget spent: the gateway turns requests away until Dec 27, 10:57 PM." when spent and nothing covers it
       ("… until it refills." with no date, or one gone by);
     - otherwise "Gateway budget: 86% left, $516.09 of $600." ("14% used, $83.91 of $600" with `display: 'used'`).
  2. The refill line, when there's a limit and the head doesn't give the date:
     - "Refills Dec 27, 10:57 PM (27.1d).";
     - "The period starts with your first request." with no date;
     - "Refilled Nov 29, 10:57 PM; the next reading shows the new period." when the date has passed.
  3. "Low." or "Nearly out.", from the budget's own level, unless it's spent.
  4. One line per extra:
     - "Temporary budget: $42.00 left, until Dec 3, 5:00 PM.";
     - a shared one is "Team budget (shared): …";
     - without `until`, the line stops after "left";
     - an unknown balance is "…: balance not known yet."
  5. "The gateway is still applying a change to your budget, so these figures may be out of date." when pending.
  6. "Read 1 minute ago.", or, after a failure newer than the reading, "Couldn't read the gateway budget at 8:38 PM:
     <reason>. This reading is from 8:19 PM."
  7. "Click to open the usage page." with a usage page, else "Click for detail."
- **With no reading:** "Reading the gateway budget…", or "Couldn't read the gateway budget: <reason>.", then the
  click line.
- **Sign-in needed:** "The gateway sign-in has run out and can't be renewed without you. Click to sign in; a window
  opens." Then the latest reason, if any, on a line of its own:
  - from `signInEnd`: "The sign-in wasn't completed." for `signIn`, "That took too long." for `timeout`, or the
    reason, capitalized, with a period, for `failed`;
  - otherwise the failure's reason, the same way.
- **Signing in:** "Signing in to the gateway: <progress, without a trailing period>. Closing its window cancels.",
  or, before any progress, "Signing in to the gateway. Closing its window cancels."
- **The panel:**
  - `budget`: "$600 per 30 days" ("$600" without a period; "none set" with no limit).
  - `rows`: the budget's own row, when there's a limit:
    `{ name: 'Budget', left: '86% · $516.09 of $600', refills: 'Dec 27, 10:57 PM (27.1d)', level }`. Its `refills`
    is "starts with your first request" without a date, and "Refilled Nov 29, 10:57 PM" when it has passed. Then one
    row per extra: `{ name: 'Team budget (shared)', left: '$300.00 left' | 'balance not known yet', refills: 'until Dec 31, 8:00 AM' | '', level: 'ok' }`.
  - `used`: "$83.91 used since Nov 27, 10:57 PM. Read 1 minute ago." ("used this period" without `since`; `''` with
    no reading).
  - `note`: the reading's note.
  - `reason`: the hover's pending, failure and sign-in reason lines, joined with a space.
  - `signIn`: whether a sign-in is needed.

- [ ] **Step 1: Write the failing tests** (`locale: 'en-US'`, `timeZone: 'UTC'`, `now = Date.parse('2026-11-30T20:39:00Z')`)

```js
const now = Date.parse('2026-11-30T20:39:00Z'), O = { now, locale: 'en-US', timeZone: 'UTC', usagePage: true };
const R = { limit: 600, used: 83.91, currency: 'USD', resetsAt: '2026-12-27T22:57:12Z', since: '2026-11-27T22:57:12Z', period: '30 days', extras: [], pending: false, note: '' };
const S = (o) => Object.assign({ reading: R, readAt: now - 60e3, failure: null, signIn: 'none', signInEnd: null, progress: '' }, o);
const v = budgetView(S(), O);
assert.deepStrictEqual([v.text, v.level, v.italic, v.action], ['27.1d 86%', 'ok', false, 'page']);
assert.strictEqual(v.title, 'Gateway budget: 86% left, $516.09 of $600.\nRefills Dec 27, 10:57 PM (27.1d).\nRead 1 minute ago.\nClick to open the usage page.');
assert.deepStrictEqual(v.panel, { budget: '$600 per 30 days', page: true, rows: [{ name: 'Budget', left: '86% · $516.09 of $600', refills: 'Dec 27, 10:57 PM (27.1d)', level: 'ok' }],
  used: '$83.91 used since Nov 27, 10:57 PM. Read 1 minute ago.', note: '', reason: '', signIn: false });
const used = budgetView(S(), { ...O, display: 'used' });
assert.deepStrictEqual([used.text, used.title.split('\n')[0]], ['27.1d 14%', 'Gateway budget: 14% used, $83.91 of $600.']);
const noPage = budgetView(S(), { ...O, usagePage: false });
assert.deepStrictEqual([noPage.action, noPage.title.split('\n').pop()], ['panel', 'Click for detail.']);
// low, nearly out, spent, more than spent
const at = (used, extras = []) => budgetView(S({ reading: { ...R, used, extras } }), O);
assert.deepStrictEqual([at(460).text, at(460).level], ['27.1d 23%', 'warn']); assert.ok(at(460).title.includes('\nLow.\n'));
assert.deepStrictEqual([at(560).text, at(560).level], ['27.1d 6%', 'error']); assert.ok(at(560).title.includes('\nNearly out.\n'));
for (const u of [600, 612]) assert.deepStrictEqual([at(u).text, at(u).level, at(u).title],
  ['27.1d 0%', 'error', 'Budget spent: the gateway turns requests away until Dec 27, 10:57 PM.\nRead 1 minute ago.\nClick to open the usage page.']);
// an extra budget with money left: yellow at most, and a spent budget reads as covered
const TEMP = { name: 'Temporary budget', left: 42, until: '2026-12-03T17:00:00Z', shared: false }, TEAM = { name: 'Team budget', left: 300, until: '2026-12-31T08:00:00Z', shared: true };
assert.strictEqual(at(560, [TEMP]).level, 'warn');
assert.deepStrictEqual([at(600, [TEMP]).level, at(600, [TEMP]).title.split('\n').slice(0, 2)],
  ['warn', ['Budget spent; the temporary budget ($42.00 left, until Dec 3, 5:00 PM) is covering requests.', 'Refills Dec 27, 10:57 PM (27.1d).']]);
assert.strictEqual(at(600, [{ ...TEMP, left: null }]).level, 'error', 'an unknown balance covers nothing');
assert.ok(at(100, [TEMP, TEAM]).title.includes('\nTemporary budget: $42.00 left, until Dec 3, 5:00 PM.\nTeam budget (shared): $300.00 left, until Dec 31, 8:00 AM.\n'));
assert.ok(at(100, [{ ...TEMP, left: null }]).title.includes('\nTemporary budget: balance not known yet.\n'));
assert.deepStrictEqual(at(100, [TEAM]).panel.rows[1], { name: 'Team budget (shared)', left: '$300.00 left', refills: 'until Dec 31, 8:00 AM', level: 'ok' });
// no date yet; a date gone by; no budget set; being updated
const nod = budgetView(S({ reading: { ...R, resetsAt: null, since: null } }), O);
assert.deepStrictEqual([nod.text, nod.title.split('\n')[1], nod.panel.used], ['86%', 'The period starts with your first request.', '$83.91 used this period. Read 1 minute ago.']);
const past = budgetView(S({ reading: { ...R, resetsAt: '2026-11-29T22:57:12Z' } }), O);
assert.deepStrictEqual([past.text, past.italic, past.title.split('\n')[1]], ['86%', true, 'Refilled Nov 29, 10:57 PM; the next reading shows the new period.']);
const none = budgetView(S({ reading: { ...R, limit: null } }), O);
assert.deepStrictEqual([none.text, none.level, none.title, none.panel.budget, none.panel.rows],
  ['$83.91', 'ok', 'The gateway sets you no budget. $83.91 spent this period.\nRead 1 minute ago.\nClick to open the usage page.', 'none set', []]);
const pend = budgetView(S({ reading: { ...R, pending: true } }), O);
assert.ok(pend.italic && pend.title.includes('\nThe gateway is still applying a change to your budget, so these figures may be out of date.\n'));
// old, and failed
assert.deepStrictEqual([budgetView(S({ readAt: now - 16 * 60e3 }), O).italic, budgetView(S({ readAt: now - 14 * 60e3 }), O).italic], [true, false]);
const failed = budgetView(S({ readAt: now - 20 * 60e3, failure: { reason: "the gateway can't be reached (on the VPN?)", at: now - 60e3 } }), O);
assert.ok(failed.italic && failed.title.includes("\nCouldn't read the gateway budget at 8:38 PM: the gateway can't be reached (on the VPN?). This reading is from 8:19 PM.\n"));
const first = budgetView(S({ reading: null, readAt: null }), O);
assert.deepStrictEqual([first.text, first.level, first.italic, first.action, first.title], ['—', 'none', false, 'page', 'Reading the gateway budget…\nClick to open the usage page.']);
const nothing = budgetView(S({ reading: null, readAt: null, failure: { reason: "the budget helper isn't installed", at: now } }), O);
assert.deepStrictEqual([nothing.text, nothing.italic, nothing.title], ['—', true, "Couldn't read the gateway budget: the budget helper isn't installed.\nClick to open the usage page."]);
// signing in
const need = budgetView(S({ signIn: 'needed' }), O);
assert.deepStrictEqual([need.text, need.level, need.action, need.panel.signIn], ['sign in', 'warn', 'signIn', true]);
assert.strictEqual(need.title, "The gateway sign-in has run out and can't be renewed without you. Click to sign in; a window opens.");
const ended = (signInEnd, failure = null) => budgetView(S({ signIn: 'needed', signInEnd, failure }), O).title.split('\n')[1];
assert.strictEqual(ended({ kind: 'signIn', reason: '' }), "The sign-in wasn't completed.");
assert.strictEqual(ended({ kind: 'timeout', reason: 'the budget helper took too long' }), 'That took too long.');
assert.strictEqual(ended({ kind: 'failed', reason: 'the gateway sign-in is in use by another helper' }), 'The gateway sign-in is in use by another helper.');
assert.strictEqual(ended(null, { reason: "the gateway can't be reached (on the VPN?)", at: now }), "The gateway can't be reached (on the VPN?).");
const running = budgetView(S({ signIn: 'running', progress: 'sign in in the window that opens.' }), O);
assert.deepStrictEqual([running.text, running.level, running.action, running.title], ['signing in…', 'none', 'none', 'Signing in to the gateway: sign in in the window that opens. Closing its window cancels.']);
assert.strictEqual(budgetView(S({ signIn: 'running' }), O).title, 'Signing in to the gateway. Closing its window cancels.');
assert.strictEqual(OLD_MS, 900000);
```

- [ ] **Step 2: Run them to see them fail**

Run: `node test/budget.test.js`
Expected: FAIL with "Cannot find module '../src/budget'".

- [ ] **Step 3: Implement `budgetView` in `src/budget.js`**

- [ ] **Step 4: Run them to see them pass**

Run: `node test/budget.test.js`
Expected: exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/budget.js test/budget.test.js package.json
git commit -m "Agents: the gateway budget's reading in words (note 204)"
```

### Task 5: When to read

**Files:**
- Create: `parts/agents/src/budgetReader.js`
- Create: `parts/agents/test/budgetReader.test.js`
- Modify: `parts/agents/package.json` (`test:offline`: `node test/budgetReader.test.js`)

**Interfaces:**
- Consumes: `BudgetResult` (Task 3). `state()` returns Task 4's `BudgetState`.
- Produces: `class BudgetReader`, with:
  - `constructor({ run, store, onChange, now = Date.now, setTimeout, clearTimeout, log })`, where
    `run(mode: 'read' | 'signIn', { signal: AbortSignal, onProgress: (line: string) => void }) → Promise<BudgetResult>`
    and `store` has `get(key)` and `update(key, value)` (VS Code's `globalState`);
  - `update({ active: boolean, inView: boolean }): void`;
  - `turnEnded(): void`, `refresh(): void`, `signIn(): void`;
  - `keyRunStarted(): void`, `keyRunEnded(ok: boolean): void`;
  - `get signingIn(): boolean`, `state(): BudgetState`, `dispose(): void`;
  - the exported constants `FRESH_MS = 60000`, `AFTER_TURN_MS = 20000`, `POLL_MS = 300000`, `FLOOR_MS = 30000`,
    `BACKOFF_MS = [60000, 120000, 300000, 600000]`, `SIGN_IN_GAP_MS = 300000`, `TICK_MS = 60000` and
    `STORE_KEY = 'agents.gatewayBudget'`.

The rules (204's *When it reads*, in code terms):
1. **Inactive:** nothing starts. A run already going finishes, and its result is kept.
2. **Wants.** A want is a wish for an unattended read. Wants come from three places:
   - becoming active, or `inView` turning true, with no reading or one older than `FRESH_MS` (due at once);
   - the first `turnEnded()` not yet served (due `AFTER_TURN_MS` later; later ones don't move it);
   - the poll, while in view (due `POLL_MS` after the last run started).
   A `refresh()` is a want that skips the floor, the backoff and the sign-in gate.
3. **Serving.** Any run that starts after a want serves it. Wants made during a run get one run after it.
4. **When an unattended read may start:**
   - it's active, and nothing else runs: no read, no sign-in, no key run;
   - `FLOOR_MS` have passed since the last run started;
   - after the n-th failure in a row, `BACKOFF_MS[min(n, 4) − 1]` have passed since it;
   - while a sign-in is needed, only a view want, and only once `SIGN_IN_GAP_MS` have passed since the last run
     started. Turn-end and poll wants are dropped then, and a view want there skips the freshness test.
5. **A read's result:**
   - `ok`: the reading, `readAt`, no failure, the failure count reset, `signIn: 'none'`, no `signInEnd`, and
     `store.update(STORE_KEY, { reading, readAt })`.
   - `signIn`: `signIn: 'needed'`.
   - `failed` or `timeout`: `failure: { reason, at }` and one more failure counted. While a sign-in is needed,
     `signInEnd` is cleared, so the hover's reason is the latest one.
   - `cancelled`: nothing changes.
6. **`signIn()`:**
   - during a key run: nothing runs, and
     `signInEnd = { kind: 'failed', reason: "Get a key is running; sign in when it's done" }`;
   - during a sign-in: nothing;
   - otherwise it aborts a running read and starts `run('signIn')` once that read has resolved. `signIn` becomes
     `'running'` with `progress: ''`.
   - Its result: `ok` as a read's; `signIn`, `timeout` or `failed` give `signIn: 'needed'` and
     `signInEnd: { kind, reason }`.
   - Each progress line sets `progress` and calls `onChange`. A read's progress lines are ignored.
7. **Get a key:**
   - `keyRunStarted()` aborts a running read, and nothing starts until `keyRunEnded(ok)`.
   - Then one read starts at once, as a refresh does, if the key run succeeded, stopped a read, or saw a
     `refresh()`. Otherwise the wants made meanwhile follow rule 4.
8. **Changes:** `onChange()` on every change of `state()`, and every `TICK_MS` while active, so the ages and the
   italics keep up.
9. **Start and end:** the constructor loads `store.get(STORE_KEY)` when it has a `reading` and a `readAt`.
   `dispose()` clears every timer, aborts a run, and calls `onChange` no more.

- [ ] **Step 1: Write the failing tests**

The harness has three parts:
- A fake clock: `t`, its own `setTimeout`/`clearTimeout`, and `advance(ms)`, which fires the timers that come due.
- A scripted `run`: it records `{ mode, at, signal, onProgress }` and returns a promise that the test settles with
  `finish(i, result)`.
- A Map-backed `store`.

Times are from `t0`, where the test starts.

| # | Given | Do | Expect |
|---|---|---|---|
| 1 | inactive | `turnEnded()`, `refresh()`, advance 10 min | no runs |
| 2 | no reading | `update({ active: true, inView: false })` | one `read` at once |
| 3 | a stored reading 30 s old | become active; at +31 s, `inView` turns true | no run, then one at +31 s |
| 4 | active, out of view, fresh reading | `turnEnded()` at 0, 5 and 10 s | one run at 20 s; none more by 2 min |
| 5 | active, in view, a reading at t0 | settle each run `ok` | runs at 5 and 10 min; out of view at 11 min, none at 15 |
| 6 | a run at t0, settled `ok` | `turnEnded()` at +1 s; then `refresh()` at +40 s | runs at 30 s and at 40 s |
| 7 | a run going | `refresh()` twice and `turnEnded()`; settle it | one run at once; none more after 2 min |
| 8 | out of view | after each failure, `turnEnded()` at once | runs 60, 120, 300, 600 and 600 s apart; a `refresh()` mid-wait runs at once; an `ok` resets the waits; `failure` is `{ reason, at }`, and the reading stays |
| 9 | a read answers `signIn` | `turnEnded()`, in view for 10 min, view at +2 min, view at +5 min 1 s; settle `failed` | `signIn: 'needed'`; one run only, at +5 min 1 s; still `'needed'`, with `failure` set |
| 10 | needed | `signIn()`, then a progress line, then each result | `run('signIn')`; `signingIn`; `progress` set and `onChange` called; `ok` gives `'none'` and a reading; `signIn`, `timeout` and `failed` give `'needed'` with `signInEnd`; no unattended run meanwhile |
| 11 | a read going | `signIn()`; settle the read `cancelled` | its signal aborted; then `run('signIn')`; no failure counted |
| 12 | a read going | `keyRunStarted()`, `refresh()`, `keyRunEnded(false)` | the read aborted; no run until the end, then one |
| 13 | needed, nothing going | `keyRunStarted()`, `keyRunEnded(true)`; then the same with `false` | one run at once; then none |
| 14 | a key run going | `signIn()` | no run; `signInEnd` is `{ kind: 'failed', reason: "Get a key is running; sign in when it's done" }` |
| 15 | a run settles `ok` | read the store; build a second reader on it | `store.get('agents.gatewayBudget')` is `{ reading, readAt }`; the second reader's `state().reading` is that reading |
| 16 | active, then inactive | advance 3 min each | `onChange` every 60 s while active; none while inactive |
| 17 | a run going | `dispose()`; advance 10 min | its signal aborted; no runs, no `onChange` |

- [ ] **Step 2: Run them to see them fail**

Run: `node test/budgetReader.test.js`
Expected: FAIL with "Cannot find module '../src/budgetReader'".

- [ ] **Step 3: Implement `BudgetReader`**

- [ ] **Step 4: Run them to see them pass**

Run: `node test/budgetReader.test.js`
Expected: exit 0.

- [ ] **Step 5: Commit**

```bash
git add src/budgetReader.js test/budgetReader.test.js package.json
git commit -m "Agents: when the gateway budget is read (note 204)"
```

### Task 6: The host runs it for the window's gateway tabs

**Files:**
- Modify: `parts/agents/src/extension.js`. The places:
  - `PerchView`'s constructor and `dispose`;
  - `onMessage`: the `ready` case, and new cases;
  - `sendTabs`;
  - the sidebar's `onDidChangeVisibility` and the panels' `onDidChangeViewState`;
  - `getCompanyKey`;
  - `Session`'s `result` case (where `gatewayAnswered()` is called).
- Modify: `parts/agents/test/stubs.js`:
  - `window.state: { focused: true }` and `window.onDidChangeWindowState` (listeners in `ui.listeners.windowState`);
  - `fakeView()`'s `lastBudget: () => (got.filter((m) => m.type === 'budget').pop() || {}).budget`.
- Test: `parts/agents/test/host.test.js`, a block after the key helper's (`the company's key helper (gateway.keyCommand)`).

**Interfaces:**
- Consumes: `BudgetReader` (Task 5), `runBudgetCommand` (Task 3), `budgetView` (Task 4), and `budgetCommand` and
  `usagePage` (Task 2).
- Produces:
  - the page message `{ type: 'budget', budget: BudgetView | null }`, sent to every page on each change and on `ready`;
  - the handled page messages `budgetRefresh`, `budgetSignIn` and `usagePage`;
  - on `PerchView`: `budget` (the reader), `budgetApplies(gw?): boolean`, `syncBudget(gw?): void` and
    `budgetView(): BudgetView | null`.

The rules:
- **The reader:**
  `new BudgetReader({ run, store: context.globalState, onChange: () => this.raw({ type: 'budget', budget: this.budgetView() }), now: () => this.now(), log: (l) => this.trace(l) })`.
  `dispose()` disposes it.
- **When it applies:** `budgetApplies(gw = this.gateway())` holds when the company gateway has a `budgetCommand`
  and `this.companyKeyKept(gw, cg)`.
- **`syncBudget(gw)`** calls `this.budget.update(...)` with:
  - `active`: `budgetApplies(gw)`, and some Claude session with `gateway`;
  - `inView`: `active`, the window focused (`vscode.window.state.focused`, `true` when that API is absent), and some
    such session `isVisible`.
- **Where it's called:** from `sendTabs()` (passing the gateway file it already read), the two visibility handlers,
  and `vscode.window.onDidChangeWindowState` (registered only when it exists). When `budgetApplies` turns false,
  it posts `budget: null` at once.
- **`run(mode, { signal, onProgress })`** reads the company gateway at each call. Without a `budgetCommand`, it
  answers `{ ok: false, kind: 'cancelled', reason: '' }`. Otherwise it calls `runBudgetCommand(cg.budgetCommand, …)`
  with:
  - `signIn: mode === 'signIn'`;
  - `env: { ...process.env, ...companyEmailEnv(c.company, this.context.globalState.get(EMAIL_KEY)) }`, as
    `getCompanyKey` builds it;
  - the reader's `signal` and `onProgress`.
  It traces each result that isn't `ok` or `cancelled` as `gateway budget: <mode> <kind>: <reason>` (no colon or
  reason when the reason is `''`): never stdout, never the figures.
- **`budgetView()`** returns `null` unless `budgetApplies()`. Otherwise it returns
  `budgetView(this.budget.state(), { now: this.now(), display, warnBelow, errorBelow, usagePage: !!cg.usagePage })`,
  with the three settings read from `agents.meter.*` as the meter reads them.
- **A turn's end:** in `Session`'s `result` case,
  `if (this.kind === 'claude' && this.gateway) this.view.budget.turnEnded();`. Every result counts, refusals
  included: a turn turned away for its budget is when the reading matters most.
- **Get a key**, in `getCompanyKey`, after the `keyCommandRunning` check:
  - if `this.budget.signingIn`, post `keyFailed` with the new constant
    `BUDGET_SIGN_IN_OPEN = 'A gateway sign-in is open in a window; finish it or close it, then try again.'` and
    return `null`;
  - otherwise call `this.budget.keyRunStarted()` where `keyCommandRunning` turns true, and
    `this.budget.keyRunEnded(!!(got && got.ok))` in the `finally`.
- **The page's messages:**
  - `budgetRefresh` calls `this.budget.refresh()`;
  - `budgetSignIn` calls `this.budget.signIn()`;
  - `usagePage` opens `vscode.Uri.parse(cg.usagePage)` with `vscode.env.openExternal`, only when `cg && cg.usagePage`.
    The page never sends a URL.

- [ ] **Step 1: Write the failing tests.** The block is set up as the key helper block is: its own temporary
  HOME (`dir`), `file` and `company`, `install(undefined, { config: { 'claude.gatewayEnv': file }, company })`, and
  `fs`, `path`, `until`, `wait` and `flush` as that block uses them.

```js
const FAKE_BUDGET = path.join(__dirname, 'fixtures', 'fakeBudgetCommand.js'), FAKE_KEY = path.join(__dirname, 'fixtures', 'fakeKeyCommand.js');
const PUBLIC = 'https://public.example.com/llm-api', USAGE = 'https://ai.example.com/usage', COUNT = path.join(dir, 'runs'), KEY = 'sk-helper-0123456789abcdefghijklmn';
const R = JSON.stringify({ limit: 600, used: 83.91, resetsAt: new Date(Date.now() + 27.1 * 864e5).toISOString(), note: 'Temporary budget' });
const writeCompany = (gateway) => fs.writeFileSync(company, JSON.stringify({ name: 'Example Co', gateway: Object.assign({ name: 'Example Gateway', baseUrls: [PUBLIC], keyPage: 'https://ai.example.com/keys' }, gateway) }));
const gatewayAt = (base) => fs.writeFileSync(file, `export ANTHROPIC_BASE_URL=${base}\nexport ANTHROPIC_AUTH_TOKEN=sk-good\n`);
writeCompany({ budgetCommand: [process.execPath, FAKE_BUDGET, 'ok', R], usagePage: USAGE }); gatewayAt(PUBLIC);
const m = install(undefined, { config: { 'claude.gatewayEnv': file }, company }); await flush();
const v = fakeView(); m.registered['perch.main'].resolveWebviewView(v.view); v.fire({ type: 'ready' }); await flush();
const req = (msg) => m.commands['perch.connectClaude.request'](msg);
// a gateway tab on the company's address: a reading, linked to the usage page
v.fire({ type: 'new', kind: 'claude', gateway: true }); await until(() => v.lastBudget() && v.lastBudget().text !== '—');
assert.deepStrictEqual([v.lastBudget().text, v.lastBudget().action, v.lastBudget().panel.note], ['27.1d 86%', 'page', 'Temporary budget']);
v.fire({ type: 'usagePage' }); assert.deepStrictEqual(m.ui.external.slice(-1), ['/usage']);
assert.ok(!m.ui.traces.some((l) => /83\.91|Temporary budget/.test(l)), 'no stdout in the trace');
// a turn's end, a refusal included, is the reader's turnEnded
{ const calls = []; const orig = m.perch.budget.turnEnded; m.perch.budget.turnEnded = function () { calls.push(1); return orig.call(this); };
  const s = m.perch.get(v.lastTabs().active); s.post({ kind: 'result', ok: false, error: 'error_during_execution' }); s.post({ kind: 'result', ok: true });
  assert.strictEqual(calls.length, 2); m.perch.budget.turnEnded = orig; }
// the gateway file on another address: no budget, and nothing runs
writeCompany({ budgetCommand: [process.execPath, FAKE_BUDGET, 'count', COUNT, R] }); gatewayAt('https://own.example.net'); m.perch.sendTabs();
assert.strictEqual(v.lastBudget(), null); v.fire({ type: 'budgetRefresh' }); await wait(300); assert.strictEqual(fs.existsSync(COUNT), false);
// back on the company's address, then the budget command removed: null again
gatewayAt(PUBLIC); m.perch.sendTabs(); assert.notStrictEqual(v.lastBudget(), null);
writeCompany({}); m.perch.sendTabs(); assert.strictEqual(v.lastBudget(), null);
// signing in: WORKS_SIGN_IN reaches the helper
writeCompany({ budgetCommand: [process.execPath, FAKE_BUDGET, 'env', 'WORKS_SIGN_IN'] }); m.perch.sendTabs();
v.fire({ type: 'budgetSignIn' }); await until(() => v.lastBudget() && v.lastBudget().panel.note === '1');
// Get a key while a sign-in runs: refused
writeCompany({ keyCommand: [process.execPath, FAKE_KEY, 'ok', KEY], budgetCommand: [process.execPath, FAKE_BUDGET, 'sleep'] });
v.fire({ type: 'budgetSignIn' }); await until(() => m.perch.budget.signingIn);
assert.deepStrictEqual(await req({ type: 'getKey' }), [{ type: 'gatewayKeyFailed', text: 'A gateway sign-in is open in a window; finish it or close it, then try again.' }]);
m.perch.dispose();
```

- [ ] **Step 2: Run them to see them fail**

Run: `node test/host.test.js`
Expected: FAIL at `v.lastBudget` (not a function yet), then at the first `budget` assertion.

- [ ] **Step 3: Implement the wiring in `extension.js` and the stubs**

- [ ] **Step 4: Run the Agents part's suite**

Run: `cd parts/agents && npm test`
Expected: green.

- [ ] **Step 5: Commit**

```bash
git add src/extension.js test/stubs.js test/host.test.js
git commit -m "Agents: the host reads the gateway budget for the window's gateway tabs (note 204)"
```

### Task 7: The footer and the panel draw it

**Files:**
- Modify: `parts/agents/src/webview.js`. The places:
  - the message switch: `case 'budget'`;
  - `applyMeter`'s `onGateway` branch;
  - `$mu`'s click and keydown handlers;
  - `drawPlan`'s `gw` rows, its `act` button and its gateway note.
- Test: `parts/agents/test/page.test.js`, after the gateway block (`---- a tab on the gateway`).

**Interfaces:**
- Consumes: `{ type: 'budget', budget: BudgetView | null }` (Task 6).
- Produces: the page posts `{ type: 'usagePage' }`, `{ type: 'budgetSignIn' }` and `{ type: 'budgetRefresh' }`.

The rules:
- **The message.** The page keeps `let budget = null`; `case 'budget'` sets it and calls `applyMeter()`. That
  call already redraws an open panel.
- **The footer.** On a gateway tab with a budget:
  - `$mu` holds one span, `el('span', 'seg ' + budget.level, budget.text)`;
  - `$mu.className` is `'mu ' + budget.level + (budget.italic ? ' stale' : '')`;
  - `$mu.title` is `budget.title`.
  Without a budget, today's `—` and title stay.
- **A click, or Enter or Space, on `$mu`** on such a tab:
  - `page` posts `usagePage`;
  - `signIn` posts `budgetSignIn`;
  - `none` does nothing;
  - `panel` toggles the panel.
  Elsewhere, as today.
- **The panel** on a gateway tab with a budget:
  - `act` reads `refresh`, titled "Read the gateway budget again", is shown, and posts `budgetRefresh`.
  - The rows are Backend ("LLM gateway, this tab's own") and Budget (`panel.budget`, in a `lnk` button posting
    `usagePage` when `panel.page`), in place of today's Plan row.
  - A `lim` table headed `budget`, `left` and `refills`, one row per `panel.rows` entry, each row classed by its
    level as the limits table's are (`''` for `ok`).
  - Lines, in order:
    1. `panel.used`;
    2. `panel.note`;
    3. "The line under each answer shows its tokens and which models answered.";
    4. `panel.reason`, classed `stale`.
    Empty ones are left out.
  - A **Sign in** button posting `budgetSignIn` when `panel.signIn`.

- [ ] **Step 1: Write the failing tests**

```js
const BV = { text: '27.1d 86%', level: 'ok', italic: false, title: 'Gateway budget: 86% left, $516.09 of $600.\nRefills Dec 27, 10:57 PM (27.1d).\nRead 1 minute ago.\nClick to open the usage page.', action: 'page',
  panel: { budget: '$600 per 30 days', page: true, rows: [{ name: 'Budget', left: '86% · $516.09 of $600', refills: 'Dec 27, 10:57 PM (27.1d)', level: 'ok' }, { name: 'Temporary budget', left: '$42.00 left', refills: 'until Dec 3, 5:00 PM', level: 'ok' }],
    used: '$83.91 used since Nov 27, 10:57 PM. Read 1 minute ago.', note: '', reason: '', signIn: false } };
host({ type: 'tabs', tabs: [with_(A, { gateway: true, gatewayWarn: false, backend: 'gateway', started: true }), B], active: 'a', gateway: Object.assign({}, GW, { exists: true, ok: true }) });
host({ type: 'budget', budget: BV });
assert.deepStrictEqual([[...$mu.children].map((n) => [n.textContent, n.className]), $mu.className, $mu.title], [[['27.1d 86%', 'seg ok']], 'mu ok', BV.title]);
{ const n = out.length; $mu.click(); assert.deepStrictEqual(out.slice(n), [{ type: 'usagePage' }]); }
key($mu, 'Enter'); assert.deepStrictEqual(out.pop(), { type: 'usagePage' });
host({ type: 'budget', budget: { ...BV, italic: true } }); assert.strictEqual($mu.className, 'mu ok stale');
host({ type: 'budget', budget: { ...BV, text: 'sign in', level: 'warn', action: 'signIn' } }); $mu.click(); assert.deepStrictEqual(out.pop(), { type: 'budgetSignIn' });
host({ type: 'budget', budget: { ...BV, text: 'signing in…', level: 'none', action: 'none' } }); { const n = out.length; $mu.click(); assert.strictEqual(out.length, n); }
host({ type: 'budget', budget: { ...BV, action: 'panel' } }); $mu.click(); assert.ok(shown(puOf()), 'no usage page: the panel'); $mu.click();
host({ type: 'budget', budget: BV }); $('#m-use').click();
assert.deepStrictEqual(puRows(), [['Backend', "LLM gateway, this tab's own"], ['Budget', '$600 per 30 days']]);
puOf().querySelector('table:not(.lim) .lnk').click(); assert.deepStrictEqual(out.pop(), { type: 'usagePage' });
assert.deepStrictEqual([...puOf().querySelectorAll('table.lim tr')].map((r) => [...r.children].map((c) => c.textContent)),
  [['budget', 'left', 'refills'], ['Budget', '86% · $516.09 of $600', 'Dec 27, 10:57 PM (27.1d)'], ['Temporary budget', '$42.00 left', 'until Dec 3, 5:00 PM']]);
assert.deepStrictEqual([...puOf().querySelectorAll('.line')].map((n) => n.textContent),
  ['$83.91 used since Nov 27, 10:57 PM. Read 1 minute ago.', 'The line under each answer shows its tokens and which models answered.']);
puOf().querySelector('.again').click(); assert.deepStrictEqual(out.pop(), { type: 'budgetRefresh' });
host({ type: 'budget', budget: { ...BV, action: 'signIn', panel: { ...BV.panel, signIn: true, reason: "The sign-in wasn't completed." } } });
assert.strictEqual(puOf().querySelector('.line.stale').textContent, "The sign-in wasn't completed.");
[...puOf().querySelectorAll('button')].find((b) => b.textContent === 'Sign in').click(); assert.deepStrictEqual(out.pop(), { type: 'budgetSignIn' });
$('#m-use').click();
host({ type: 'budget', budget: null });
assert.deepStrictEqual([[...$mu.children].map((n) => n.textContent), $mu.title], [['—'], 'Usage through the gateway is not reported here. The line under each answer shows its tokens.']);
host({ type: 'tabs', tabs: [A, B], active: 'a', gateway: GW });
```

- [ ] **Step 2: Run them to see them fail**

Run: `node test/page.test.js`
Expected: FAIL at the first `budget` assertion.

- [ ] **Step 3: Implement it in `webview.js`** (escapes as in the Global Constraints)

- [ ] **Step 4: Run the Agents part's suite**

Run: `cd parts/agents && npm test`
Expected: green.

- [ ] **Step 5: Commit**

```bash
git add src/webview.js test/page.test.js
git commit -m "Agents: a gateway tab's footer shows its budget, linked to the usage page (note 204)"
```

### Task 8: The design records what was built; the plan is deleted

**Files:**
- Modify: `parts/agents/docs/notes/204-gateway-budget.md`:
  - the status line: "Built …";
  - a *Built* section with the code names, and every ruling from the build's ledger;
  - the branch, and the SHA of the last commit that still has this plan;
  - a link to `parts/agents/README.md`.
- Modify: `docs/notes/101-agentic-works.md`: in the company file section, a line each for `gateway.budgetCommand`
  and `gateway.usagePage`, pointing to `parts/agents/docs/notes/204-gateway-budget.md`.
- Modify: `parts/agents/README.md`: a link to note 204.
- Delete: `docs/superpowers/plans/2026-12-01-gateway-budget.md`

- [ ] **Step 1: Write the *Built* section, the 101 lines and the README link**
- [ ] **Step 2: Delete the plan:** `git rm docs/superpowers/plans/2026-12-01-gateway-budget.md`
- [ ] **Step 3: Run the whole suite**

Run: `make test` (repo root)
Expected: green.

- [ ] **Step 4: Commit**

```bash
git add parts/agents/docs/notes/204-gateway-budget.md docs/notes/101-agentic-works.md parts/agents/README.md
git commit -m "Note 204: the design records what was built; the plan is deleted"
```
