'use strict';
// The workflows, read as text (no YAML parser: the tests run without node_modules). A check that something forbidden
// is absent reads a workflow as written, comments and all, so nothing forbidden can hide in a comment; a check that
// something required is there reads it with its comments taken out, so a comment can't stand in for it. Each check is
// a function of a workflow's text, and the last tests feed the checks changed copies of the workflows.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const DIR = path.join(__dirname, '..', '..', 'workflows');
const read = (name) => fs.readFileSync(path.join(DIR, name), 'utf8');
const all = fs.readdirSync(DIR).filter((f) => /\.ya?ml$/.test(f)).map((name) => ({ name, text: read(name) }));
const REVIEW = read('security-review.yml');
const SCAN = read('secret-scan.yml');
const PUBLISH = read('publish.yml');
const AUDIT = read('dependency-audit.yml');

const indentOf = (line) => /^ */.exec(line)[0].length;
/** The index past `lines[at]` and every line after it indented deeper than `indent`, blank lines included. */
function deeper(lines, at, indent) {
  let end = at + 1;
  while (end < lines.length && (lines[end].trim() === '' || indentOf(lines[end]) > indent)) end++;
  return end;
}

/**
 * Each `run:` value, with the indices of the lines after its key's: the rest of the key's line, everything after
 * `run:` included, and every following line indented deeper than the key (a block's, `|` or `>` with any indicator,
 * or a value carried on).
 */
function runs(text) {
  const lines = text.split('\n');
  const out = [];
  lines.forEach((l, i) => {
    const m = /^(\s*(?:-\s+)?)run:(.*)$/.exec(l);
    if (!m) return;
    const to = deeper(lines, i, m[1].length);
    out.push({ from: i + 1, to, value: [m[2], ...lines.slice(i + 1, to)].join('\n') });
  });
  return out;
}

/** `line` without its comment: from a `#` at its start or after whitespace, outside a quoted value. */
function uncomment(line) {
  let quote = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) {
      if (quote === '"' && c === '\\') i++; // an escaped character
      else if (quote === "'" && c === "'" && line[i + 1] === "'") i++; // '' is a quote inside single quotes
      else if (c === quote) quote = null;
    } else if ((c === '"' || c === "'") && /(?:^|[:?-]\s|[[{,])\s*$/.test(line.slice(0, i))) {
      quote = c; // a quoted value starts only where a value can
    } else if (c === '#' && (i === 0 || /\s/.test(line[i - 1]))) {
      return line.slice(0, i);
    }
  }
  return line;
}

/**
 * The text with its comments taken out, for the checks that something required is there: a whole line that is a
 * comment, and from ` #` to the line's end outside a run block and outside quotes. A run block's other lines are
 * script, kept as written.
 */
function strip(text) {
  const script = new Set(runs(text).flatMap(({ from, to }) => Array.from({ length: to - from }, (_, k) => from + k)));
  return text.split('\n').map((l, i) => {
    if (/^\s*#/.test(l)) return '';
    return (script.has(i) ? l : uncomment(l)).replace(/\s+$/, '');
  }).join('\n');
}

/**
 * The text of one job: from its key's line, two spaces in, to the next line at most two spaces in that isn't a
 * comment.
 */
function job(text, key) {
  const lines = text.split('\n');
  const start = lines.findIndex((l) => l === `  ${key}:`);
  assert.ok(start >= 0, `no job ${key}`);
  const end = lines.findIndex((l, i) => i > start && /^ {0,2}[^\s#]/.test(l));
  return lines.slice(start, end < 0 ? lines.length : end).join('\n');
}

/** A job's `if:`, its lines joined and its whitespace collapsed, a block's header left out; null when it has none. */
function ifOf(jobText) {
  const lines = jobText.split('\n');
  const at = lines.findIndex((l) => l.startsWith('    if:'));
  if (at < 0) return null;
  const head = lines[at].slice('    if:'.length).trim();
  return [/^[|>][1-9+-]*$/.test(head) ? '' : head, ...lines.slice(at + 1, deeper(lines, at, 4))].join(' ')
    .replace(/\s+/g, ' ').trim();
}

/**
 * A job's permissions, `{ scope: access }` from the lines under its `permissions:` key, or the key's value when it has
 * one on its own line (`{}`, `read-all`, `write-all`); null when it has none. A line that isn't `scope: access` is
 * kept as a scope of `?`, so it can't pass for one.
 */
function permissionsOf(jobText) {
  const lines = jobText.split('\n');
  const at = lines.findIndex((l) => l.startsWith('    permissions:'));
  if (at < 0) return null;
  const head = lines[at].slice('    permissions:'.length).trim();
  if (head) return head;
  return Object.fromEntries(lines.slice(at + 1, deeper(lines, at, 4)).filter((l) => l.trim())
    .map((l) => /^ {6}([\w-]+): *(\S+)$/.exec(l)?.slice(1) ?? [l.trim(), '?']));
}

// The checks. `name` is for the message only.

/** Every action is pinned to a commit; @returns the number of actions seen. */
function pinned(text, name = 'security-review.yml') {
  const refs = [...text.matchAll(/^\s*(?:-\s+)?uses:\s*(\S+)/gm)].map((m) => m[1]);
  for (const ref of refs) assert.match(ref, /@[0-9a-f]{40}$/, `${name}: ${ref}`);
  return refs.length;
}

/** No `run:` value holds an expression, in a shell comment, a YAML comment or the script: values go through env. */
function noExpressionInRun(text, name = 'security-review.yml') {
  for (const { value } of runs(text)) assert.doesNotMatch(value, /\$\{\{/, `${name}: ${value}`);
}

/** The PR's own text, its title, description or branch name, appears nowhere, comments included. */
function noPrText(text, name = 'security-review.yml') {
  assert.doesNotMatch(text, /pull_request\.title|pull_request\.body|head\.ref|head_ref/, name);
}

/** A workflow other than security-review.yml merges nothing. */
function mergesNothing(text, name) {
  assert.doesNotMatch(text, /merge\.js|gh pr merge|\/merge/, name);
}

/** security-review.yml: the Merge job runs merge.js. */
function mergeJob(text) {
  const merge = job(strip(text), 'merge');
  assert.match(merge, /^ {4}name: Merge$/m);
  assert.match(merge, /^ {8}run: node \.github\/security-review\/merge\.js$/m);
}

/** security-review.yml runs main's copy: pull_request_target, and no `ref:` to check out anything else. */
function mainsCopy(text) {
  assert.match(strip(text), /^ {2}pull_request_target:/m);
  assert.doesNotMatch(text, /^\s*(?:-\s+)?ref:/m);
}

/** Only the review and Check main jobs have the environment and OIDC. */
function onlyReviewHasSecrets(text) {
  for (const needle of ['environment: security-review', 'id-token: write']) {
    assert.strictEqual(text.split(needle).length - 1, 2, needle);
  }
  for (const key of ['review', 'check']) {
    assert.match(job(strip(text), key), /^ {4}environment: security-review$/m, key);
    assert.match(job(strip(text), key), /^ {6}id-token: write$/m, key);
  }
  for (const key of ['fork', 'merge']) {
    assert.doesNotMatch(job(text, key), /secrets\.|vars\.|id-token|environment:/, key);
    assert.match(job(strip(text), key), /^ {10}persist-credentials: false$/m, key);
  }
}

/** When each job runs: the review for this repository's PRs that aren't drafts, both reviews on a retarget to main. */
function conditions(text) {
  const plain = strip(text);
  const review = ifOf(job(plain, 'review'));
  for (const clause of ['github.event.pull_request.head.repo.full_name == github.repository',
    '!github.event.pull_request.draft', 'github.event.changes.base']) assert.ok(review.includes(clause), clause);
  assert.ok(review.startsWith("github.event_name == 'pull_request_target' &&"), review);
  const fork = ifOf(job(plain, 'fork'));
  assert.ok(fork.includes("(github.event.action != 'edited' || github.event.changes.base)"), fork);
  assert.ok(fork.startsWith("github.event_name == 'pull_request_target' &&"), fork);
  assert.strictEqual(ifOf(job(plain, 'check')),
    "github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main'");
  assert.strictEqual(ifOf(job(plain, 'merge')), "needs.review.outputs.merge == 'true'");
}

const PERMISSIONS = {
  review: { contents: 'read', 'pull-requests': 'write', statuses: 'write', 'id-token': 'write' },
  fork: { contents: 'read', 'pull-requests': 'write', statuses: 'write' },
  check: { contents: 'read', statuses: 'write', 'id-token': 'write' },
  merge: { contents: 'write', 'pull-requests': 'write', checks: 'read' },
};
/** security-review.yml grants nothing at its top, and each job exactly its permissions. */
function permissionsPinned(text) {
  const plain = strip(text);
  assert.deepStrictEqual(plain.match(/^permissions:.*$/gm), ['permissions: {}'], 'the top-level permissions');
  for (const [key, want] of Object.entries(PERMISSIONS)) {
    assert.deepStrictEqual(permissionsOf(job(plain, key)), want, `${key}'s permissions`);
  }
}

/** secret-scan.yml grants no write: `write` or `write-all`, bare or in quotes, appears nowhere. */
function noWrite(text) {
  assert.doesNotMatch(text, /:\s*['"]?write\b|write-all/);
}

/** Check main: by hand on main, a queue of its own that nothing cancels, three hours, never persisting credentials. */
function checkMain(text) {
  const plain = strip(text);
  assert.match(plain, /^ {2}workflow_dispatch:/m);
  const group = /^concurrency:\n {2}group: >-\n((?: {4}.*\n)+) {2}cancel-in-progress: (.*)$/m.exec(plain);
  assert.ok(group, 'the concurrency block');
  assert.strictEqual(group[1].replace(/\s+/g, ' ').trim(),
    "${{ github.event_name == 'workflow_dispatch' && 'check-main' || "
    + "format('security-review-{0}', github.event.pull_request.number) }}");
  assert.strictEqual(group[2], "${{ github.event_name != 'workflow_dispatch' }}");
  assert.strictEqual(ifOf(job(plain, 'merge')), "needs.review.outputs.merge == 'true'");
  assert.match(job(plain, 'merge'), /^ {4}needs: review$/m);
  const check = job(plain, 'check');
  assert.match(check, /^ {4}name: Check main$/m);
  assert.match(check, /^ {4}timeout-minutes: 180$/m);
  assert.match(check, /^ {10}persist-credentials: false$/m);
  assert.match(check, /^ {8}run: node \.github\/security-review\/check\.js$/m);
}

/** Every check of security-review.yml. */
function checkReview(text) {
  pinned(text); noExpressionInRun(text); noPrText(text); mergeJob(text); mainsCopy(text); onlyReviewHasSecrets(text);
  conditions(text); permissionsPinned(text); checkMain(text);
}

/** One step of a job: from its `- name:` line, six spaces in, to the next step or the job's end. */
function step(jobText, name) {
  const lines = jobText.split('\n');
  const start = lines.findIndex((l) => l === `      - name: ${name}`);
  assert.ok(start >= 0, `no step ${name}`);
  const end = lines.findIndex((l, i) => i > start && /^ {6}- /.test(l));
  return lines.slice(start, end < 0 ? lines.length : end).join('\n').trimEnd();
}

const SEAN_ALONE = ['allow', 'first', 'checked', 'as-one-commit'];
/** publish.yml: its triggers, the four inputs for Sean alone, and its queues, which nothing cancels. */
function publishTriggers(text) {
  const plain = strip(text);
  assert.match(plain, /^ {2}workflow_run:\n {4}workflows: \[Security review\]\n {4}types: \[completed\]$/m);
  assert.match(plain, /^ {2}push:\n {4}branches: \[main\]$/m);
  const lines = plain.split('\n');
  const at = lines.indexOf('  workflow_dispatch:');
  assert.ok(at >= 0, 'workflow_dispatch');
  const dispatch = lines.slice(at, deeper(lines, at, 2)).join('\n').replace(/\s+/g, ' ');
  const inputs = [...dispatch.matchAll(/ ([a-z-]+): \{ type: (?:string|boolean),/g)].map((m) => m[1]);
  assert.deepStrictEqual(inputs, SEAN_ALONE, 'the inputs');
  for (const key of SEAN_ALONE) {
    assert.match(dispatch, new RegExp(` ${key}: \\{[^{}]*description: 'For Sean alone`), key);
  }
  assert.ok(plain.includes([
    'concurrency:',
    "  group: publish-${{ github.event_name == 'workflow_dispatch' && 'by-hand' || 'auto' }}",
    '  cancel-in-progress: false'].join('\n')), 'the concurrency block');
}

/** publish.yml grants nothing at its top; its job reads the private repo, on main only, in the environment `publish`. */
function publishGrants(text) {
  const plain = strip(text);
  assert.deepStrictEqual(plain.match(/^permissions:.*$/gm), ['permissions: {}'], 'the top-level permissions');
  const publish = job(plain, 'publish');
  assert.deepStrictEqual(permissionsOf(publish), { contents: 'read', statuses: 'read', 'pull-requests': 'read' });
  assert.strictEqual(ifOf(publish), "github.ref == 'refs/heads/main'");
  assert.match(publish, /^ {4}environment: publish$/m);
  assert.match(publish, /^ {10}persist-credentials: false$/m);
}

/** publish.yml reads nothing from the run that started it: not its branch, PR, commit or artifacts. */
function publishReadsNoRun(text) {
  assert.doesNotMatch(text, /event\.workflow_run/);
}

/** publish.yml: the App's token, for the public repo alone, in its own step; the one use of a secret. */
function publishToken(text) {
  assert.strictEqual(text.split('secrets.').length - 1, 2, 'secrets. twice, once in each token step');
  const publish = job(strip(text), 'publish');
  assert.strictEqual(step(publish, "The App's token, for the public repo alone"), [
    "      - name: The App's token, for the public repo alone",
    '        id: app',
    '        uses: actions/create-github-app-token@f418cff399f7aef4c2f0ad47e25ca7a6abbdd6fc',
    '        with:',
    '          client-id: ${{ vars.PUBLISH_APP_CLIENT_ID }}',
    '          private-key: ${{ secrets.PUBLISH_APP_KEY }}',
    '          owner: agenticworks-cloud',
    '          repositories: agentic-works',
    '          permission-contents: write',
    '          permission-workflows: write'].join('\n'));
  assert.strictEqual(step(publish, "The App's token, for the site repo alone"), [
    "      - name: The App's token, for the site repo alone",
    '        id: site',
    '        uses: actions/create-github-app-token@f418cff399f7aef4c2f0ad47e25ca7a6abbdd6fc',
    '        with:',
    '          client-id: ${{ vars.PUBLISH_APP_CLIENT_ID }}',
    '          private-key: ${{ secrets.PUBLISH_APP_KEY }}',
    '          owner: agenticworks-cloud',
    '          repositories: agenticworks-cloud.github.io',
    '          permission-contents: write'].join('\n'));
  assert.strictEqual(step(publish, 'Publish'), [
    '      - name: Publish',
    '        env:',
    '          GITHUB_TOKEN: ${{ github.token }}',
    '          PUBLIC_TOKEN: ${{ steps.app.outputs.token }}',
    '          APP_SLUG: ${{ steps.app.outputs.app-slug }}',
    '          PUBLIC_REPO: agenticworks-cloud/agentic-works',
    '          SITE_TOKEN: ${{ steps.site.outputs.token }}',
    '          SITE_REPO: agenticworks-cloud/agenticworks-cloud.github.io',
    '          ALLOW: ${{ inputs.allow }}',
    '          FIRST: ${{ inputs.first }}',
    '          CHECKED: ${{ inputs.checked }}',
    '          AS_ONE_COMMIT: ${{ inputs.as-one-commit }}',
    '        run: node .github/publish/publish.js'].join('\n'));
}

/** Every check of publish.yml. */
function checkPublish(text) {
  pinned(text, 'publish.yml'); noExpressionInRun(text, 'publish.yml'); noPrText(text, 'publish.yml');
  mergesNothing(text, 'publish.yml');
  publishTriggers(text); publishGrants(text); publishReadsNoRun(text); publishToken(text);
}

/** dependency-audit.yml: on a PR into main and nothing else, no run by hand; a queue for each PR, a newer run first. */
function auditTriggers(text) {
  const plain = strip(text);
  assert.ok(plain.includes(['on:', '  pull_request:', '    branches: [main]', '    types: [opened, synchronize, reopened]',
    'permissions:'].join('\n')), 'the triggers');
  assert.doesNotMatch(plain, /workflow_dispatch|pull_request_target|workflow_run|^ {2}push:|schedule:/m);
  assert.ok(plain.includes(['concurrency:', '  group: dependency-audit-${{ github.event.pull_request.number }}',
    '  cancel-in-progress: true'].join('\n')), 'the concurrency block');
}

/** dependency-audit.yml reads the repo and nothing more: contents: read at its top alone, no secret, no credentials. */
function auditGrants(text) {
  const plain = strip(text);
  assert.deepStrictEqual(plain.match(/^permissions:.*$/gm), ['permissions:'], 'the top-level permissions');
  assert.ok(plain.includes('\npermissions:\n  contents: read\nconcurrency:\n'), 'contents: read alone');
  const audit = job(plain, 'npm-audit');
  assert.strictEqual(permissionsOf(audit), null, "the job's own permissions");
  assert.doesNotMatch(text, /secrets\.|vars\.|id-token|environment:/);
  noWrite(text);
  assert.match(audit, /^ {10}persist-credentials: false$/m);
}

const AUDIT_ACTIONS = ['actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1',
  'actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce'];
/** dependency-audit.yml: the merge commit and its two parents, Node 24, ten minutes, and audit.js, the one thing run. */
function auditJob(text) {
  const plain = strip(text);
  const audit = job(plain, 'npm-audit');
  assert.match(audit, /^ {4}name: npm audit$/m);
  assert.match(audit, /^ {4}timeout-minutes: 10$/m);
  assert.match(audit, /^ {10}fetch-depth: 2$/m);
  assert.match(audit, /^ {10}node-version: 24$/m);
  assert.deepStrictEqual([...plain.matchAll(/^\s*(?:-\s+)?uses:\s*(\S+)/gm)].map((m) => m[1]), AUDIT_ACTIONS);
  assert.deepStrictEqual(runs(text).map((r) => r.value.trim()), ['node .github/dependency-audit/audit.js']);
  assert.strictEqual(step(audit, 'Audit each package-lock.json at the base and the head'), [
    '      - name: Audit each package-lock.json at the base and the head',
    '        run: node .github/dependency-audit/audit.js'].join('\n'));
}

/** Every check of dependency-audit.yml. */
function checkAudit(text) {
  const name = 'dependency-audit.yml';
  pinned(text, name); noExpressionInRun(text, name); noPrText(text, name); mergesNothing(text, name);
  auditTriggers(text); auditGrants(text); auditJob(text);
}

/** Whether `check` fails on `text`; an error other than a failed assertion is thrown. */
function caught(check, text) {
  try {
    check(text);
    return false;
  } catch (err) {
    if (!(err instanceof assert.AssertionError)) throw err;
    return true;
  }
}

test('every action is pinned to a commit', () => {
  let seen = 0;
  for (const { name, text } of all) seen += pinned(text, name);
  assert.ok(seen >= 9);
});

test('no run value holds an expression, in a comment or not', () => {
  for (const { name, text } of all) noExpressionInRun(text, name);
  assert.ok(runs(REVIEW).length >= 4);
});

test("the PR's own text appears in no workflow, in a comment or not", () => {
  for (const { name, text } of all) noPrText(text, name);
});

test('only security-review.yml merges PRs', () => {
  for (const { name, text } of all) if (name !== 'security-review.yml') mergesNothing(text, name);
  mergeJob(REVIEW);
});

test("the review runs main's copy", () => mainsCopy(REVIEW));

test('only the review and Check main jobs have the environment, its secrets and OIDC', () =>
  onlyReviewHasSecrets(REVIEW));

test('Check main: by hand on main, its own queue, never cancelled, 3 hours', () => checkMain(REVIEW));

test('each job runs when it should, a PR retargeted to main reviewed', () => conditions(REVIEW));

test('security-review.yml grants nothing itself, and each job exactly its permissions', () =>
  permissionsPinned(REVIEW));

test('secret-scan.yml keeps TruffleHog, grants no write, and no longer merges', () => {
  const plain = strip(SCAN);
  assert.match(plain, /^ {4}name: TruffleHog$/m);
  assert.match(plain, /--results=verified,unknown/);
  assert.doesNotMatch(SCAN, /^ {2}merge:/m);
  noWrite(SCAN);
});

test('publish.yml: when it runs; automatic runs and runs by hand in queues of their own, never cancelled', () =>
  publishTriggers(PUBLISH));

test('publish.yml grants nothing itself; its job reads the private repo, on main only', () => publishGrants(PUBLISH));

test('publish.yml reads nothing from the run that started it', () => publishReadsNoRun(PUBLISH));

test("publish.yml: the App's token, for the public repo alone, only in its own step", () => publishToken(PUBLISH));

test('dependency-audit.yml: on a PR into main alone, a queue for each PR, reading and nothing more, running audit.js',
  () => checkAudit(AUDIT));


test('comments are taken out only where they are comments', () => {
  const text = ['# a comment', 'permissions: {} # trailing', "name: 'a # b' # c", "name: it's # c", 'jobs:',
    '      - run: |', '          # a shell comment', '          echo "a # b" # d', '        env:'].join('\n');
  assert.deepStrictEqual(strip(text).split('\n'), ['', 'permissions: {}', "name: 'a # b'", "name: it's", 'jobs:',
    '      - run: |', '', '          echo "a # b" # d', '        env:']);
  assert.deepStrictEqual(runs(text).map((r) => r.value),
    [' |\n          # a shell comment\n          echo "a # b" # d']);
});

test("the checks catch the changes to security-review.yml and publish.yml, and pass the real files", () => {
  checkReview(REVIEW);
  const reviewJob = job(REVIEW, 'review'); const forkJob = job(REVIEW, 'fork'); const mergeText = job(REVIEW, 'merge');
  const checkJob = job(REVIEW, 'check');
  const changed = [
    ["an expression in a shell comment in the Review step's run block", noExpressionInRun,
      REVIEW.replace(reviewJob, reviewJob.replace('        run: node .github/security-review/review.js', [
        '        run: |', '          # reviewing: ${{ github.event.pull_request.body }}',
        '          node .github/security-review/review.js'].join('\n')))],
    ['contents: write in the fork job', permissionsPinned,
      REVIEW.replace(forkJob, forkJob.replace('contents: read', 'contents: write'))],
    ['no top-level permissions: {}', permissionsPinned, REVIEW.replace(/^permissions: \{\}\n/m, '')],
    ['the top-level permissions: {} only in a comment', permissionsPinned,
      REVIEW.replace(/^permissions: \{\}$/m, '# permissions: {}')],
    ["the fork job's if: without the event's clause", conditions,
      REVIEW.replace(forkJob, forkJob.replace("github.event_name == 'pull_request_target' &&\n      ", ''))],
    ['pull-requests: write in the check job', permissionsPinned,
      REVIEW.replace(checkJob, checkJob.replace('      statuses: write\n',
        '      statuses: write\n      pull-requests: write\n'))],
    ['cancel-in-progress: true', checkMain,
      REVIEW.replace("cancel-in-progress: ${{ github.event_name != 'workflow_dispatch' }}",
        'cancel-in-progress: true')],
    ['a column-0 comment in the fork job, then PRIVATE_WORDS in its env', onlyReviewHasSecrets,
      REVIEW.replace(forkJob, forkJob.replace('          BASE_SHA: ${{ github.sha }}\n',
        '          BASE_SHA: ${{ github.sha }}\n# x\n          PRIVATE_WORDS: ${{ secrets.PRIVATE_WORDS }}\n'))],
    ['a comment in the merge job, then a vars value in its env', onlyReviewHasSecrets,
      REVIEW.replace(mergeText, mergeText.replace('          PR: ${{ github.event.pull_request.number }}\n',
        '          PR: ${{ github.event.pull_request.number }}\n  # x\n'
        + '          LIMIT: ${{ vars.SIZE_LIMIT_TOKENS }}\n'))],
  ];
  const missed = changed.filter(([what, check, text]) => {
    assert.notStrictEqual(text, REVIEW, `${what}: the change applies`);
    return !caught(check, text) || !caught(checkReview, text);
  }).map(([what]) => what);
  assert.deepStrictEqual(missed, [], 'changes the checks let through');
  const scan = [`contents: 'write'`, 'contents: "write"', 'contents: write', 'contents: write-all',
    `contents: 'write-all'`, 'contents: "write-all"'];
  for (const value of scan) {
    const text = SCAN.replace('contents: read', value);
    assert.notStrictEqual(text, SCAN, `${value}: the change applies`);
    assert.ok(caught(noWrite, text), `secret-scan.yml with ${value} is caught`);
  }
  noWrite(SCAN);
  const publishJob = job(PUBLISH, 'publish');
  checkPublish(PUBLISH);
  const publishChanged = [
    ['contents: write in its job', PUBLISH.replace(publishJob, publishJob.replace('contents: read', 'contents: write'))],
    ['cancel-in-progress: true', PUBLISH.replace('cancel-in-progress: false', 'cancel-in-progress: true')],
    ['secrets.PUBLISH_APP_KEY in the Publish step env', PUBLISH.replace('          ALLOW: ${{ inputs.allow }}\n',
      '          ALLOW: ${{ inputs.allow }}\n          PUBLISH_KEY: ${{ secrets.PUBLISH_APP_KEY }}\n')],
    ['the repositories: line dropped', PUBLISH.replace('          repositories: agentic-works\n', '')],
    ['the site step\'s repositories: line dropped',
      PUBLISH.replace('          repositories: agenticworks-cloud.github.io\n', '')],
    ['permission-workflows: write in the site step', PUBLISH.replace('          repositories: agenticworks-cloud.github.io\n'
      + '          permission-contents: write\n', '          repositories: agenticworks-cloud.github.io\n'
      + '          permission-contents: write\n          permission-workflows: write\n')],
    ['no top-level permissions: {}', PUBLISH.replace(/^permissions: \{\}\n/m, '')],
    ['the job if: dropped', PUBLISH.replace("    if: github.ref == 'refs/heads/main'\n", '')],
    ['persisted credentials', PUBLISH.replace('persist-credentials: false', 'persist-credentials: true')],
    ['the run that started it read', PUBLISH.replace('ALLOW: ${{ inputs.allow }}',
      'ALLOW: ${{ github.event.workflow_run.head_branch }}')],
    ['a merge in a comment', PUBLISH.replace('name: Publish\n', 'name: Publish\n# gh pr merge\n')],
  ];
  for (const [what, text] of publishChanged) {
    assert.notStrictEqual(text, PUBLISH, `${what}: the change applies`);
    assert.ok(caught(checkPublish, text), `publish.yml with ${what} is caught`);
  }
});

test('the checks catch the changes to dependency-audit.yml, and pass the real file', () => {
  checkAudit(AUDIT);
  const types = '    types: [opened, synchronize, reopened]\n';
  const timeout = '    timeout-minutes: 10\n';
  const run = '        run: node .github/dependency-audit/audit.js\n';
  const changed = [
    ['a run by hand', AUDIT.replace(types, `${types}  workflow_dispatch:\n`)],
    ['a push to main', AUDIT.replace(types, `${types}  push:\n    branches: [main]\n`)],
    ['pull_request_target', AUDIT.replace('  pull_request:\n', '  pull_request_target:\n')],
    ['pull-requests: write', AUDIT.replace('  contents: read\n', '  contents: read\n  pull-requests: write\n')],
    ["the job's own permissions", AUDIT.replace(timeout, `${timeout}    permissions:\n      contents: read\n`)],
    ['the top-level permissions only in a comment', AUDIT.replace('permissions:\n  contents: read\n',
      '# permissions:\n#   contents: read\n')],
    ['persisted credentials', AUDIT.replace('persist-credentials: false', 'persist-credentials: true')],
    ['a checkout without the parents', AUDIT.replace('fetch-depth: 2', 'fetch-depth: 1')],
    ['no timeout', AUDIT.replace(timeout, '')],
    ['a newer run not cancelling the older', AUDIT.replace('cancel-in-progress: true', 'cancel-in-progress: false')],
    ['another command', AUDIT.replace(run, '        run: npm audit --audit-level=high\n')],
    ['an install first', AUDIT.replace('      - name: Audit', '      - run: npm ci\n      - name: Audit')],
    ['an action added', AUDIT.replace('      - name: Audit',
      '      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1\n      - name: Audit')],
    ['setup-node by its tag', AUDIT.replace(/actions\/setup-node@[0-9a-f]{40}/, 'actions/setup-node@v7')],
    ['a secret in its env', AUDIT.replace(run, `        env:\n          TOKEN: \${{ secrets.TOKEN }}\n${run}`)],
    ['the base named from the event in its env', AUDIT.replace(run,
      `        env:\n          AUDIT_BASE: \${{ github.event.pull_request.head_ref }}\n${run}`)],
  ];
  for (const [what, text] of changed) {
    assert.notStrictEqual(text, AUDIT, `${what}: the change applies`);
    assert.ok(caught(checkAudit, text), `dependency-audit.yml with ${what} is caught`);
  }
});
