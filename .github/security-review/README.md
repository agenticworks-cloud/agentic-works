# Security review of pull requests

A model reads every pull request into main for credentials and for anything the private rules name, and a PR merges by
itself only when that review and the secret scan both pass. The design, and why it is as it is, is
[note 911](../../docs/notes/911-repo.security-review.md).

## What runs where

- `.github/workflows/security-review.yml`, "Security review", on `pull_request_target`, so it runs main's copy and
  never the PR's. Three jobs:
  - **Review**: reads the PR as git objects, never checked out, asks the model, and posts one comment and the
    "Security review" status. The only job with the environment `security-review`, its secrets and OIDC. A PR of
    Dependabot's is read like any other, but never merges by itself, as nobody has run its tests: its comment says,
    whatever the review found, to run them on its branch, then merge it by hand
    ([note 911](../../docs/notes/911-repo.security-review.md#dependabot), "Dependabot's PRs").
  - **Review (fork)**: a PR from a fork; no secrets, no model. It says in the comment that it wasn't reviewed.
  - **Merge**: when the review found nothing, waits for TruffleHog's check on the same commit and merges.
- The same workflow, run by hand (Actions, Security review, Run workflow, on main), is **Check main**
  ([note 910](../../docs/notes/910-repo.going-public.md#checking-main), "Checking main"): the job **Check main** reads
  what Publish would put out next, with TruffleHog, the private words and the model. While the public repo is empty that
  is every file of main's head; after that, the merges after the public head that have neither a passing review nor a
  passing "Main check". It writes a run summary and sets the status "Main check" on main's head (every file) or on each
  merge it read, passing only when it found nothing and could read everything. It has the environment
  `security-review`, a queue of its own that nothing cancels, a limit of 3 hours, and its own size limit, the variable
  `CHECK_SIZE_LIMIT_TOKENS` (6,000,000 tokens in when unset). The code is `check.js`.
- `.github/workflows/secret-scan.yml`, "Secret scan", on `pull_request`: TruffleHog, the one check main's ruleset
  requires. It no longer merges.
- `.github/workflows/dependency-audit.yml`, "Dependency audit", on `pull_request`: the job **npm audit** audits each
  `package-lock.json` at the PR's head and at its base (`.github/dependency-audit/audit.js`), and fails only on a high
  or critical advisory the PR adds, or when an audit can't run. What the PR adds below high, and what main already has,
  are listed in the job's summary. It only reads, and the Merge job doesn't wait for it
  ([note 911](../../docs/notes/911-repo.security-review.md#dependency-audit), "The dependency audit").

## The files

[Which file does what](../../docs/notes/911-repo.security-review.md#files), in note 911.

## Tests

Offline, with no `node_modules`: each file by itself, or all of them with the rest of the repo's tests.

```
node .github/security-review/test/<name>.test.js
node .github/dependency-audit/test/<name>.test.js
env -u AGENTIC_WORKS_TOPIC_RULE make test
```

The dependency audit, by hand from a checkout, against main (it calls the npm registry):

```
AUDIT_BASE=main node .github/dependency-audit/audit.js
```

## Setup

The environment `security-review`, its secrets and variables, and the Console's federation rule, with their exact
values: [Setting it up](../../docs/notes/911-repo.security-review.md#setup), in note 911.
