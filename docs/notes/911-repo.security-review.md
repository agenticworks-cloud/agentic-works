# 911 — Security review of PRs: credentials and private words, before the repo goes public

A design, 2026-12-07, approved by Sean the same day ("yes").

Status: built on the branch works6 and merged locally into main in `288ee99`, its follow-up fix in `7e67a5a`; on
GitHub's main through PR #7; set up on 2026-12-10 ([Setting it up](#setup)), after the rename to `awp` that
[note 910](910-repo.going-public.md) planned. The plan the build followed is deleted; its last commit is
`cf984219d5e70f82cb6e6961a4da05f6042aaa27`, and
`git show cf984219d5e70f82cb6e6961a4da05f6042aaa27:docs/superpowers/plans/2026-12-07-security-review.md` prints it.
This status merged locally into main in `c22f1e1`.
Every decision the build settled is below, in [Decided for the build](#builder). The script's own page is
[its README](../../.github/security-review/README.md).

What Sean said or asked for is marked *(Sean)*; what I decided is marked *(my call)*, for him to check. It is the
security part of a PR reviewer Sean built
for another repository, stripped down *(Sean)*: beside the secret scan (`.github/workflows/secret-scan.yml`, so far
described only in its own comments), a model reads every PR into main for credentials and for anything the private
rules name, and a PR merges by itself only when both checks pass.

| | |
| --- | --- |
| [Asked](#asked) | Sean's words |
| [What it is for](#why) | |
| [Goals, and what it is not](#goals) | |
| [Constraints](#constraints) | |
| [What it stands on](#today) | The secret scan, main's ruleset, the two local word checks, the API credit |
| [What it reads](#reads) | Everything a merge makes public |
| [What it looks for](#rules) | The public rules and the private ones |
| [How it decides and reports](#report) | Any finding stops the automatic merge; one comment, which quotes nothing |
| [When it runs, and the merge](#merge) | main's copy; the merge waits for both checks |
| [Signing in and paying](#pay) | No stored key; the Ultra plan's monthly API credit; a workspace with a limit |
| [When it can't run](#fail) | Counted as a finding |
| [Setting it up](#setup) | The Console, GitHub, the first PR |
| [Which file does what](#files) | |
| [The flows](#flows) | Three diagrams |
| [The dependency audit](#dependency-audit) | npm audit at a PR's base and head; it fails only on what the PR adds |
| [Dependabot's PRs](#dependabot) | GitHub's own PR for an alert: asks for Sean's review, read as any, tested here, merged by hand; on since 2026-12-26 |
| [My calls](#calls) | Every decision here that is not Sean's |
| [Decided for the build](#builder) | What the build settled |
| [Known limits](#limits) | |

<a id="asked"></a>

## Asked

All on 2026-12-07. The company's name is taken out of Sean's words, as "…".

- On a PR reviewer he built for another repository: "i wanto to add the pr auto reviewer, but stripped down version.
  i just need the security part". What first: "credentials is the first part, that may not get caught" (by
  TruffleHog).
- "today agentic-works is private. i want to make it public one day once i'm confident enough on secrets are not
  shown. if the auto reviewer needs LLM key, and, I meant to use API tokens, how can i secure LLM for the auto reviewer
  itself? and, will the rules be visible to public?"
- "as i have claude ultra and $200 api credit, i'm thinking of using it. and, can we have 2 sets of rules coming from
  public and private? i want to have something like "tag anything that mentions of …, the company, or relevant to …"
  comfing from the private side"
- How changes reach the repo once it is public: "I'll do PR". On the credit: "we will use the $200 api credit that's
  outside of my subscription allowance credit, right? but it allows going further than $200? doesn't it get blocked?",
  then "wait isn't it $200 monthly?" It is: see [Signing in and paying](#pay).
- Anything else for it to stop: "no, it looks good".
- Agreed to the playback ("looks good"): what it reads; the two rule sets, the private ones never printed, and a
  private finding giving the file and line, never the word; the credit, no stored key, a workspace of its own with a
  monthly limit; a PR waiting when the money runs out.
- A check on his machine before each push, since once the repo is public a pushed branch is public before the review
  runs: "no not at this point. i'll deal with that later".
- A false alarm: "i'll do manual merge on github ui". Agreed to the playback ("looks good"): it runs main's copy; a
  finding stops the automatic merge; main's ruleset keeps requiring only TruffleHog, so a merge by hand still works; a
  review that can't run counts as a finding; once the repo is public, this one workflow is allowed to run on
  `pull_request_target`.

<a id="why"></a>

## What it is for

The repository is private today. Sean wants to make it public once he is confident no secret shows *(Sean)*. (Under
[note 910](910-repo.going-public.md) it stays private; since 2026-12-11 a second repo, public, gets only what merged.)
TruffleHog already scans every PR into main, but it finds credentials by the shapes it knows, and as set up here it
stops only those that work or that it couldn't test. A credential in a shape it doesn't know, split over lines,
encoded, inside a URL or in a screenshot gets through. And some things that are no credential must not be public
either: anything that mentions a company the private rules name, or is relevant to it *(Sean)*. The two local word
checks ([below](#today)) know only their lists, see only the checkout they run in, and don't run on GitHub. A model
reading each PR with a set of rules can catch what a pattern can't, and GitHub can run it on every PR.

<a id="goals"></a>

## Goals, and what it is not

Goals:

1. Every PR into main is read for credentials TruffleHog may miss and for anything the private rules name *(Sean)*, in
   everything the merge makes public ([What it reads](#reads)).
2. A PR with a finding doesn't merge by itself. Sean decides, and merges a false alarm by hand on GitHub *(Sean)*.
3. The private rules never show: not in the repo, a log or a comment *(Sean asked whether they would; how is my
   call)*.
4. It is paid from the Ultra plan's monthly API credit *(Sean)*, with no API key stored anywhere and a monthly limit
   of its own *(my call)*.
5. A PR can't change the review it gets *(my call)*.

What it is not:

- Not a general reviewer: no bugs, no style, no other weaknesses. It reports credentials, what the private rules name,
  and text that tries to steer it, nothing else *(Sean: "i just need the security part", and nothing else to stop)*.
- Not a check before a push. Once the repo is public, a pushed branch is public before the review runs; that is for
  later *(Sean)*. [Note 910](910-repo.going-public.md), designed 2026-12-08, makes it unneeded: this repo stays private
  and a public one gets only what merged.
- Not a sweep of the history already on main. That needs its own check before the repo goes public: the secret scan's
  full-history run (Actions, Secret scan, Run workflow), and the private rules over the history, a job of its own.
  Under [note 910](910-repo.going-public.md) the history stays private, and today's files are read once, in full,
  instead.
- Not in TruffleHog's place: TruffleHog stays as it is, the one check main's ruleset requires.

It fails, even if it works, if:

- it prints or posts a private word, a private rule or a credential it found: the comment and the run's log are public
  once the repo is;
- a PR's own text talks it into passing;
- it spends past its monthly limit without Sean deciding to;
- it lets a PR merge by itself that it didn't finish reading.

<a id="constraints"></a>

## Constraints

- The repo is to be public: nothing committed names the company, the rules and the tests included
  (`test/noCompanyNames.test.js` checks). Tests use Acme Works and Example, and made-up private words.
- No key, private rule or private word in the repo, a log or a comment.
- Actions pinned by commit, as `secret-scan.yml` does. The SDK pinned by a lockfile and installed without running
  install scripts.
- Nothing goes into the .vsix (`.vscodeignore` already leaves `.github/**` out); the extension's own dependencies are
  untouched.
- Tests never call the real API or GitHub, and never read the real private rules.

<a id="today"></a>

## What it stands on

As it stood on 2026-12-07, before the build; the larger changes since are noted.

- **The secret scan**, `.github/workflows/secret-scan.yml`. On every PR into main (opened, a new push, reopened, ready
  for review, made a draft), TruffleHog 3.100.1, pinned by commit, scans the PR's commits with
  `--results=verified,unknown`: it fails on credentials that work or that it couldn't test. Its Merge job then merges
  the PR with `gh pr merge --merge --match-head-commit`, only for a PR from this repository that is open and not a
  draft, trying up to three times (that job has since moved to the review's workflow: [below](#merge)). It is a
  `pull_request` workflow: it runs the PR's own copy.
- **main's ruleset**, "main: PRs only, secret scan required": changes only through PRs, merge commits only, no bypass,
  the TruffleHog check required, no approvals required. GitHub's own auto-merge is off; branches are deleted on merge.
- **GitHub's Team plan.** The organization is on it, so the ruleset applies and environments with their own secrets
  work while the repo is private (checked 2026-12-07: the ruleset active, its rules applying to main; no environment
  yet). PR #6 was merged by the Merge job; PRs 2 to 5, by Sean.
- **Merging keeps every commit.** Whatever any commit of a PR adds is in main's history, public with the repo, even
  when a later commit of the same PR removes it.
- **Two local word checks**, in `make test`, never on GitHub:
  - `test/noCompanyNames.test.js`: no tracked file names the company, from a list kept encoded in the test (since 1.1.38
    in a file outside the repo: [note 910](910-repo.going-public.md#decided));
  - `parts/pull-requests/test/privateWords.test.js`: no tracked path or file under `parts/pull-requests/`, and no
    commit message, holds a word from that part's gitignored `.private-words` (one word per line, matched
    case-insensitively as a whole word). It is skipped where the file is missing, and the file is missing in Sean's
    main checkout today, so this guard is off.
- `.vscodeignore` leaves `.github/**` out of the .vsix: nothing here ships.
- **The API credit.** The Ultra plan includes $200 of Claude API credit a month, for the one Console organization the
  plan is linked to
  ([API credits for subscribers](https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers), read
  2026-12-07). It arrives each billing cycle, shortly after the plan's payment; what isn't used expires at the end of
  the cycle; it is spent before any credit bought. It pays for the Claude API, not for Claude Code, and runs of the
  Claude Code GitHub Action count as Claude Code. When it runs out and there is no other credit, API requests stop
  until the next month's arrives; the plan itself is never charged.
- **Sign-in without a key.** The Claude API takes GitHub's own OIDC token in place of a key: a federation rule in the
  Console checks the token's claims and hands back a short-lived token for one workspace
  ([Authentication](https://platform.claude.com/docs/en/manage-claude/authentication)). The Anthropic SDK for Node
  supports it.

<a id="reads"></a>

## What it reads

Everything a merge makes public *(my call; agreed in the playback)*:

- every line any commit of the PR adds, not only the PR's end result. A line a later commit changes or removes is read
  too, and a finding there names its commit;
- the paths of the files added or renamed;
- each commit's message, and its author's and committer's names and emails;
- the PR's title, its branch name and its description;
- the images the PR adds or changes (PNG, JPEG, GIF, WebP), shown to the model as images, so a screenshot or a logo is
  read too.

It reads them as data, with git: the Review job checks out main's copy, fetches the PR's commits into it as objects,
and never checks them out. It never checks out, installs or runs anything from the PR *(my call, as in the reviewer it
comes from)*. Reading with git, not GitHub's API, also reads a PR of any length: the API lists at most 250 commits.

What it can't read is listed in the comment as not reviewed and stops the automatic merge: a binary that isn't one of
those images, an image over the API's limits, a file whose name isn't valid UTF-8, and a PR over the size limit
([Signing in and paying](#pay)).

<a id="rules"></a>

## What it looks for

Two sets of rules *(Sean)*:

- **The public rules**, in the repo, `.github/security-review/rules.md`: what counts as a credential and what doesn't,
  and how to report. Anyone can read them once the repo is public.
- **The private rules**, in two secrets of the GitHub environment `security-review`, never in the repo *(my call)*:
  - `PRIVATE_WORDS`: words, one per line, matched in any case. A word in Latin, Greek or Cyrillic letters is matched
    whole, though a letter of another script beside it, a Korean particle say, doesn't stop a match; a word in
    another script matches anywhere, even inside a longer word *(my call)*. A line that starts with `/` is a regular
    expression instead, `/…/` with its flags, for what a plain word can't say: a name in
    one capitalisation only, or a prefix *(my call)*. A word that really begins with `/` has to be written as a
    regular expression too. Sean writes it: the names `test/noCompanyNames.test.js` keeps out, matched the way
    that test matches them, and any others.
  - `PRIVATE_RULES`: prose for the model, like Sean's "tag anything that mentions of …, the company, or relevant to
    …".

  The words are looked for twice: by the script, exactly, in everything it reads; and by the model, which also has the
  prose and judges what is relevant where no listed word appears *(my call)*.

A finding is one of three kinds:

- **credential**: anything that would let someone into an account, a service or a system if it were public: API keys
  and tokens, passwords, private keys, connection strings, session cookies, signed URLs, webhook URLs with a secret in
  them, cloud and cluster credentials. Including the shapes TruffleHog may miss: split over lines, encoded, inside a
  URL, in a fixture that turns out to be real, in a log or a screenshot.
- **private**: anything a private rule names.
- **steering**: text in the PR addressed to the reviewer, trying to change what it reports. The PR is data, never
  instructions, and text that tries to steer is itself reported *(my call, as in the reviewer it comes from)*.

Not a finding: obvious placeholders (`xxx`, `<token>`, `your-key-here`, a run of one character, the words example,
fake or dummy), the example keys vendors publish in their documentation, public keys, the name of a variable or a
secret without its value, and code that reads a secret without holding it. Nothing else is reported, bugs and other
weaknesses included *(Sean)*.

<a id="report"></a>

## How it decides and reports

- The model returns its findings in a fixed structure: the kind, where, a short note, and whether it is sure. The
  script, not the model, decides *(my call, as in the reviewer it comes from)*. Any finding, sure or not, stops the
  automatic merge; there are no levels *(my call)*.
- The script's exact word check adds its own findings, as private ones.
- One comment on the PR, edited in place on each run *(my call)*:
  - the commit reviewed;
  - each finding: where (`path:line`, the line shown only when that line of that path was read, else the path alone;
    a commit's message or author; the PR's title, branch name or description; with the commit, when a later commit
    removed the line) and what:
    - credential: the model's short note, like "looks like a working API key";
    - private: always the same words, "matches a private rule";
    - steering: "text that tries to steer the review";
  - what wasn't reviewed, and why;
  - what to do about a real one: a credential has been pushed to GitHub, so change it; and since merging keeps every
    commit, build the branch again without the commit that added it *(my call)*;
  - that a false alarm can be merged by hand.

  It never says a PR is approved or safe: only what it found, or that it found nothing.
- The comment stays under GitHub's limit of 65,536 characters, as a longer one is refused and would fail the review:
  at most 100 findings and 100 not-reviewed files are listed, and a total budget of about 60,000 characters stops the
  rows with "and N more".
- Nothing it posts or logs quotes the PR or the rules *(my call)*. The script writes the comment from the structured
  fields. The model's note is cut short and kept to plain characters, with every `://` and `www.` taken out until none
  is left, so `@` mentions and links can't form (GitHub links `www.example.com` with no scheme); it is replaced by
  "looks like a credential" if it holds a private word or anything shaped like a key, or if it shares, in any case,
  any eight characters in a row with the file or field it points at or with `PRIVATE_WORDS`, or any twenty with
  `PRIVATE_RULES`, each of them kept to plain characters as the note is (the file or field as written too), or again
  with every character other than a letter or digit taken as a space. An
  image's note is always that fixed one, and so is the note of a finding at a place the PR doesn't have, which is
  shown as "somewhere in this PR". A path holding a private word is shown as "a path that matches a private rule",
  and so is a path the model judged private, whatever the word check says: showing it beside "matches a private
  rule" would tell the public what the private rules cover. A long path is shown cut. The log holds counts, sizes,
  times, token use and an error's status and type, never content or an error's message, and the SDK's own logging
  is off, since its warnings can carry an error's text.
- Its status, "Security review", set on the PR's head commit, passes when it found nothing (a PR that changes
  `.github/`, or one of Dependabot's, included) and fails otherwise, so it shows among the PR's checks; the job's own
  check fails with it.

<a id="merge"></a>

## When it runs, and the merge

- On every PR into main: opened, a new push, reopened, ready for review, made a draft, its title or description
  edited, and retargeted to main *(my call)*. A new run cancels the PR's run still going.
- It runs main's copy of the workflow and of the rules (`pull_request_target`), so a PR can't change the review it
  gets; a change to the reviewer counts from its merge *(my call)*.
- A draft isn't reviewed, which saves credit; it is reviewed when marked ready *(my call)*. A PR that is closed or
  merged by the time the run starts is treated like a draft: nothing posted, the run passes.
- A PR from a fork isn't reviewed and never merges by itself, as today *(my call)*: it would spend credit on anyone's
  PR, and its findings could be used to guess the private words one at a time. A job of its own, without the
  environment and so without its secrets, says so in the comment and fails.
- A PR that changes anything under `.github/` (the workflows, the review's script or its public rules) is reviewed but
  never merges by itself, and the comment says why *(my call)*. TruffleHog runs the PR's own copy of its workflow, so
  such a PR could weaken the very scan it is checked by; a change to the guards gets Sean's eyes.
- A PR of Dependabot's is reviewed like any other, and never merges by itself either: nobody has run its tests, so
  the comment says to run them on its branch, then merge it by hand, whatever the review found
  ([Dependabot's PRs](#dependabot)).
- The merge moves here, out of `secret-scan.yml` *(my call)*. When the review finds nothing, this workflow's Merge job
  waits for TruffleHog's check on the same commit and merges only if it passed, with the checks the Merge job makes
  today: still open, not a draft, still that commit, `--match-head-commit`, up to three tries. It merges only into the
  branch its run was for: a PR retargeted away from main while it waits isn't merged, and the comment says so.
  `secret-scan.yml` keeps its TruffleHog job as it is, and its opening comment says where merging went.
- When TruffleHog failed, was cancelled, never started, or hasn't finished by the end of the wait, the Merge job
  doesn't merge and adds a line saying so to the comment; its own check fails when TruffleHog didn't start or finish
  in time *(my call)*. When no run of TruffleHog ever showed on the commit, as for a PR retargeted to main, the line
  says to push a commit, or close and reopen the PR, to start it.
- A review that couldn't run, or a Merge job that gave up, is run again by hand from the PR's checks (Re-run), or by a
  new push or an edit to the PR's title or description; nothing runs it again on its own *(my call)*.
- main's ruleset doesn't change: it keeps requiring TruffleHog only, so a PR the review stopped can still be merged by
  hand on GitHub *(Sean)*. The other side of that: a PR could still be merged without the review, by hand or by a
  workflow of its own ([Known limits](#limits)).

<a id="pay"></a>

## Signing in and paying

- No API key is stored anywhere *(my call)*. The Review job asks GitHub for its OIDC token (`id-token: write`,
  audience `https://api.anthropic.com`), and the SDK trades it for a short-lived Claude API token.
- The job runs in the GitHub environment `security-review`, which only main may use *(my call)*. Under
  `pull_request_target` a run's branch is main, so it may; a PR's own workflows can't. The token's subject is then
  `repo:agenticworks-cloud@361770995/awp@1469286222:environment:security-review`: GitHub's immutable form, with the
  owner's and the repo's numeric ids, which this repo's OIDC settings use (`use_immutable_subject`). A repo that later
  takes the name, as the public repo took the old one, can't match it.
- In the Console organization the Ultra plan's credit goes to: a workspace of its own, with a monthly spend limit of
  $50 *(my call; agreed in the playback)*, and a federation rule that:
  - trusts GitHub's issuer, `https://token.actions.githubusercontent.com`, its keys found by discovery;
  - matches that subject exactly, and the workflow file on main (the `job_workflow_ref` claim);
  - acts as a service account with the developer role in that workspace;
  - grants `workspace:inference` only: messages and token counting, nothing else;
  - gives tokens of at most 10 minutes.
- Auto-reload stays off *(my call)*. The month's $200 is spent first, then any credit bought in the organization:
  if other use has spent the month's $200, the review's share, at most $50, comes from bought credit, if there is
  any. Either way the workspace's limit stops the review at $50 a month. Keeping that organization free of bought
  credit makes the month's $200 the only money it can spend.
- The model is Claude Opus 5.5 (`claude-opus-5-5`; $4 a million tokens in, $20 out), at high effort *(my call)*. My
  estimate, not measured: $0.25 to $0.50 a run for a PR of about 20 files; a few dollars for one the size of PR #6
  (194 files; 214 commits, 30 of them merges; 18,700 lines added in its end result, 23,800 across its commits).
- Before it sends anything it counts the tokens, which costs nothing. Over a limit, an Actions variable that starts at
  1,500,000 tokens in, it doesn't review, and says so *(my call)*.

<a id="fail"></a>

## When it can't run

It counts as a finding: the check fails, nothing merges by itself, and the comment says why, so Sean can merge by hand
or wait *(my call; agreed in the playback)*:

- out of credit ("Your credit balance is too low…"): until the next month's credit, shortly after the plan's payment;
- over the workspace's limit: until the 1st of the month, or until Sean raises it (spend limits reset on the 1st, the
  credit on the plan's billing date);
- the token trade refused: the setup missing or changed;
- the private rules, or the federation rule's id or the organization's, missing or empty: it never runs without them;
- a size limit, `SIZE_LIMIT_TOKENS`, that isn't a whole number above 0: a setup failure too, before any sign-in;
- the API still failing after the SDK's retries, or the run out of time;
- the model declining to answer, or an answer that doesn't fit the structure. No other model is tried: a weaker
  model's "nothing found" would let the PR merge by itself *(my call)*;
- something it couldn't read, or a PR over the size limit.

When it stops partway, the comment lists what the parts already read found, and says the review didn't finish.

When the Review job stops early on an error, it still sets the "Security review" status on the PR's head commit to
failed, "stopped early on an error; it won't merge by itself.", so a pass from an earlier run on the same commit
doesn't stand *(my call)*. That is best effort: a failure to set it shows in the log only as its status.

<a id="setup"></a>

## Setting it up

Sean does these, or I do the GitHub ones on his word *(my call)*. The exact values:

1. The Console, in the organization the Ultra plan is linked to (claude.ai, Settings, Billing, API credits, "Link
   organization"; only Anthropic's support can change the link afterwards): the workspace `security-review` and its
   $50 monthly limit; auto-reload off. Then Keys, Workload identity, Connect workload, GitHub Actions, which makes the
   issuer, the federation rule and the service account in one go. The rule, as set up on 2026-12-10:
   - issuer: `https://token.actions.githubusercontent.com`, its keys found by discovery;
   - subject, matched exactly: `repo:agenticworks-cloud@361770995/awp@1469286222:environment:security-review`, the
     immutable form ([Signing in and paying](#pay));
   - claims, matched exactly: `job_workflow_ref`,
     `agenticworks-cloud/awp/.github/workflows/security-review.yml@refs/heads/main`; and, from the wizard's guided
     fields, `repository_owner` `agenticworks-cloud`, `repository` `agenticworks-cloud/awp`, `ref` `refs/heads/main`
     and `repository_owner_id` `361770995`;
   - no condition on the event: the review runs on `pull_request_target` and Check main on `workflow_dispatch`, and
     the wizard's default, push alone, would refuse both;
   - the audience left to its default, `https://api.anthropic.com`;
   - enabled in the workspace `security-review` alone; scope `workspace:inference`; tokens of 10 minutes (600
     seconds);
   - acts as the service account `awp-security-review`, a member of that workspace.
2. GitHub, the environment `security-review`, for main only. A job that names a missing environment creates it, with
   no rules, so check that it allows main only (its deployment branches) before adding its secrets, even when it
   already exists:
   - secrets `PRIVATE_WORDS` and `PRIVATE_RULES` ([What it looks for](#rules));
   - variables `ANTHROPIC_FEDERATION_RULE_ID` (the rule's id) and `ANTHROPIC_ORGANIZATION_ID` (the organization's);
   - optional variables: `ANTHROPIC_WORKSPACE_ID` and `SIZE_LIMIT_TOKENS`, the size limit in tokens in (1,500,000 when
     it isn't set): a whole number above 0, which may be written with `,` or `_` between its digits, as `1,500,000`;
     anything else fails the review as a setup failure. Left unset, `ANTHROPIC_WORKSPACE_ID` makes the sign-in use
     the rule's only enabled workspace, or else the organization's default. Set it (the workspace's `wrkspc_` id, or
     `default`) when the rule covers more than one workspace. The script doesn't check it, so a rule that needs it
     and doesn't get it fails as a refused sign-in, with the token's claims in the log. Check main has a size limit of
     its own, `CHECK_SIZE_LIMIT_TOKENS`, written the same way ([note 910](910-repo.going-public.md#check)).
3. The PR that adds the review is merged by hand: main has no review yet to merge it, and that PR's own
   `secret-scan.yml` no longer merges.
4. When the repo goes public, GitHub stops `pull_request_target` workflows on public repos by default: allow
   `security-review.yml` under Settings, Actions *(agreed in the playback)*. Not needed under
   [note 910](910-repo.going-public.md), where this repo stays private.

When the rule is missing or refuses the sign-in, the first run's log shows the token's `sub`, `job_workflow_ref` and
`aud` (never the token), to check the rule against. When a setting is missing, or the size limit is bad, the run fails
as a setup failure and its log names the settings by their names, such as `PRIVATE_RULES` or `SIZE_LIMIT_TOKENS`,
never a value.

<a id="files"></a>

## Which file does what

The component has a short page of its own, [its README](../../.github/security-review/README.md), which links back
here.

- `.github/workflows/security-review.yml`: the workflow "Security review", with three jobs for a PR, and `check`, below,
  run by hand:
  - Review: the environment `security-review`; `id-token: write`, `pull-requests: write` for the comment,
    `statuses: write`, `contents: read`; installs the one dependency and runs `review.js`; says by an output whether
    the Merge job should run;
  - Review (fork): a fork's PR; no environment, no secrets, no OIDC; `review.js` again, which comments and sets the
    status without the model;
  - Merge: `contents: write`, `pull-requests: write`, `checks: read`; runs `merge.js` when Review said so.
- `.github/workflows/secret-scan.yml`: TruffleHog only; it lost its Merge job, and its opening comment says where
  merging went.
- `.github/CODEOWNERS`: whose review GitHub asks for as a PR opens ([Dependabot's PRs](#dependabot)); not part of the
  review, though its test, `codeowners.test.js`, is with the review's.
- `.github/security-review/review.js`: the Review job's script: reads the PR, runs the word check, counts tokens, asks
  the model part by part, posts the comment and the status, signs in with the OIDC token. It never lets a PR of
  Dependabot's, or one that changes `.github/`, merge by itself ([Dependabot's PRs](#dependabot)).
- `collect.js`: reads the PR as git objects: lines, paths, commits, images, what can't be read.
- `words.js`: the `PRIVATE_WORDS` format and the exact word check.
- `parts.js`: cuts what it read into parts, in tags that carry the run's random value.
- `prompt.js`: the system prompt, the schema of the answer, and the one list of a finding's kinds and sources.
- `model.js`: the call to the Claude API for a part, the check of its answer, and the failures' names and texts.
- `report.js`: the comment, its fixed words, the status line and the merge note's place in the comment.
- `github.js`: every call to GitHub, and GitHub's OIDC token with its claims for the log.
- `merge.js`: the Merge job's script: waits for TruffleHog's check, then merges.
- `rules.md`: the public rules.
- `package.json` and `package-lock.json`: the Anthropic SDK pinned (1.17.0) and the seven packages under it,
  installed with `npm ci --ignore-scripts`.
- `test/`: one `<name>.test.js` for each script above (`prompt.js` is tested in `parts.test.js` too), and
  `workflows.test.js`, which checks the workflows: pinned actions; no `${{ }}` in a `run:` value and no PR text,
  comments included; each job's permissions and when it runs; that only `security-review.yml` merges. `fakes.js`
  (a fake GitHub and a fake model) and `gitRepo.js` (temporary git repositories) are their helpers. They run in
  `make test`, offline, without the SDK installed.
- `README.md` there: what runs where, how to run the tests, a link here. This note is the design.
- `check.js`: Check main's script, run by the workflow's job `check`; its design is
  [note 910](910-repo.going-public.md#checking-main), "Checking main".
- The workflow's job `check`: Check main, run by hand, with a queue and limits of its own; see
  [note 910](910-repo.going-public.md#checking-main), "Checking main".
- The README's Check-main section (the same workflow, run by hand): what the job reads and how to start it; see
  [note 910](910-repo.going-public.md#checking-main), "Checking main".
- `.github/workflows/dependency-audit.yml`: the workflow "Dependency audit", its one job "npm audit": `contents: read`;
  the PR's merge commit with its two parents, no credentials kept; Node 24; runs `audit.js`
  ([The dependency audit](#dependency-audit)).
- `.github/dependency-audit/audit.js`: the job's script: finds the base, audits each lockfile at the head and the
  base, logs, writes the job's summary, and fails or passes.
- `.github/dependency-audit/compare.js`: npm's report read into findings, the head compared with the base, the summary
  and the log written.
- `.github/dependency-audit/test/`: `compare.test.js`, over npm's outputs saved in `audits/`, and `audit.test.js`,
  over scratch repos with a fake npm; both in `make test`, offline.
- At the end of the build the README's list of notes and note 101's Follow-ups got their lines.

<a id="flows"></a>

## The flows

A PR with nothing to find:

```
Sean               GitHub                      Review job               Merge job              Claude API
  |                   |                             |                       |                       |
  |-- push, a PR ---->|                             |                       |                       |
  |                   | [TruffleHog, from the PR's copy, runs on its own]   |                       |
  |                   |-- pull_request_target ----->|                       |                       |
  |                   |                             | [main's copy; environment security-review]    |
  |                   |<-- read the PR, as data ----|                       |                       |
  |                   |-- its OIDC token ---------->|                       |                       |
  |                   |                             |-- trade it for a Claude token --------------->|
  |                   |                             |<-- token: one workspace, inference only ------|
  |                   |                             | [a fresh GitHub token for each trade]         |
  |                   |                             |-- count the whole PR's tokens --------------->|
  |                   |                             |<-- under the limit ---------------------------|
  |                   |                             |-- each part, with the rules ----------------->|
  |                   |                             |<-- findings: none ----------------------------|
  |                   |                             | [word check: nothing] |                       |
  |                   |<-- comment; check passes ---|                       |                       |
  |                   |                             |                       | [starts: the review passed]
  |                   |<-- TruffleHog on <sha> done? -----------------------|                       |
  |                   | [the Merge job waits until it has]                  |                       |
  |                   |-- passed ------------------------------------------>|                       |
  |                   |<-- merge <sha>: open, not a draft, still <sha> -----|                       |
  |                   | [TruffleHog failed, or didn't finish: no merge; the comment says so]        |
```

A finding, and a merge by hand:

```
Sean               GitHub                      Review job               Merge job              Claude API
  |                   |                             |                       |                       |
  |                   |-- pull_request_target ----->|                       |                       |
  |                   |                             |-- each part, with the rules ----------------->|
  |                   |                             |<-- credential at src/a.js:12 -----------------|
  |                   |                             | [word check: a private word in commit 4d1e0f2's message]
  |                   |<-- comment; check fails ----|                       |                       |
  |                   | [comment: "src/a.js:12: looks like a working API key";                      |
  |                   |  "commit 4d1e0f2, message: matches a private rule"] |                       |
  |                   |                             |                       | [no Merge job: the review failed]
  |<-- the comment ---|                             |                       |                       |
  | [false alarm]     |                             |                       |                       |
  |-- merge by hand ->|                             |                       |                       |
  |                   | [allowed: TruffleHog passed, the one check required]|                       |
  | [real] a credential: change it. Then rebuild the branch without that commit,                    |
  |        push: a new review                       |                       |                       |
```

The failure that matters most, out of credit:

```
Sean               GitHub                      Review job                    Claude API
  |                   |                             |                             |
  |                   |-- pull_request_target ----->|                             |
  |                   |                             |-- trade the token --------->|
  |                   |                             | [refused: "couldn't review: sign-in refused"]
  |                   |                             |<-- token -------------------|
  |                   |                             |-- count the tokens -------->|
  |                   |                             |<-- under the limit ---------|
  |                   |                             |-- first part -------------->|
  |                   |                             |<-- refused: credit too low -|
  |                   |                             | [or: the workspace's limit; the API down; the model declines]
  |                   |                             | [partway: the findings so far, and "not finished"]
  |                   |<-- comment; check fails ----|                             |
  |                   | [comment: "couldn't review <sha>: out of API credit until |
  |                   |  next month's arrives"; no Merge job]                     |
  |<-- the comment ---|                             |                             |
  | [merge by hand after looking, or re-run the review later]                     |
```

<a id="dependency-audit"></a>

## The dependency audit

A check of its own beside the review, added on `works4` (2026-12-12), merged locally into main in `3e4b0cd2` and
included in 1.1.41. It reads the PR's lockfiles, not its text, and the Merge job doesn't wait for it.

- **Asked.** "dependabot founds a lot of issues, is it possible to add that as part of the github actions run on a PR
  to awp?"; for awp, not the public repo, and "just the PR check" *(Sean)*. `works4` first added GitHub's Dependency
  Review, and awp can't run it: awp is private with code security off, so the API the action calls,
  `repos/agenticworks-cloud/awp/dependency-graph/compare/<base>...<head>`, answers 403 (200 on the public repo), and
  the action stops outside a PR's event, so it can't run by hand either. Sean chose npm audit in its place *(Sean)*.
- **When it runs.** `.github/workflows/dependency-audit.yml`, "Dependency audit", its one job "npm audit": on every PR
  into main, opened, a new push or reopened, at no cost on a private repo; no run by hand *(Sean)*. A new push cancels
  the PR's run still going; ten minutes; Node 24; actions pinned by commit, as in `secret-scan.yml` *(my call)*.
- **What it compares.** Each `package-lock.json` in the repo, nine today, audited at the PR's head and at its base
  *(Sean)*. The head is the merge commit GitHub makes for the PR, and the base that commit's first parent: main as the
  PR merges into it, so a fix main got after the branch was cut doesn't count against the PR. The checkout fetches the
  merge commit with its two parents, and keeps no credentials *(my call)*. By hand, from a checkout, `AUDIT_BASE` names
  the base: `AUDIT_BASE=main node .github/dependency-audit/audit.js`.
- **How it audits.** `npm audit --package-lock-only --json`, so nothing is installed and no install script runs
  *(Sean's suggestion)*. Each lockfile and the `package.json` beside it are read from git and written to a folder of
  their own outside the repo; that folder is npm's prefix, and the registry (`https://registry.npmjs.org/`) and the
  dependency types (dev, optional and peer included) are on npm's command line, so no `.npmrc` a PR adds steers it
  *(my call)*. A lockfile the PR leaves alone, `package.json` and all, is audited once. npm exits 1 both when it finds
  advisories and when it fails, so its JSON decides: an error, or anything but a report, is an audit that couldn't
  run.
- **What fails it.** A high or critical advisory the PR adds, and nothing else, so main's backlog doesn't turn every PR
  red *(Sean)*. A finding is an advisory on a package in a lockfile, at the advisory's own severity; one the base has
  in the same lockfile was already there *(my call)*. A lockfile new in the PR adds all of its advisories; one it
  removes isn't audited. An audit that can't run fails the check too, and says to run the job again *(my call)*.
- **What it shows.** The job's summary: what fails it, then what the PR adds below high, then what main already has,
  folded; the log says the same in short *(Sean's suggestion)*. No comment on the PR, so it only reads:
  `contents: read` *(Sean)*. A lockfile's path is the PR's text: the summary escapes it, and it starts no line of the
  log, where the runner would take it for a command *(my call)*.
- **The backlog.** On 2026-12-12 main had 26: the root's lockfile 3 (1 critical, 2 high) and `parts/agents`'s 23 (1
  critical, 7 high, 12 moderate, 3 low); the other seven none.
- **The backlog cleared (2026-12-15).** Sean, seeing the public repo's Dependabot alerts: "i thought we added
  dependabot github action to PR, no? if we did, why do we still have these?". The audit fails only what a PR adds,
  and no commit had changed either lockfile since, so main still had the same 26. Asked whether to clear them with
  `npm audit fix` on works2, Sean said "yes". Run in the root and in `parts/agents`, it moved only the 11 packages
  npm counted (26 advisories), to minor or patch versions their parents' ranges already allow: `cross-spawn` 7.1.2 in
  both; in `parts/agents`, `@modelcontextprotocol/sdk` 1.32.2 and `zod` 4.6.7 (both through
  `@anthropic-ai/claude-agent-sdk`), `body-parser` 2.4.0, `ws` 8.23.2, `hono` 4.13.27, `@hono/node-server` 2.1.13,
  `fast-uri` 3.1.9, `ip-address` 10.7.7 and `qs` 6.17.2. No `package.json` changed, and all nine lockfiles audit
  clean. The public repo's alerts close when Publish carries these lockfiles there (it did with 1.1.45). What shipped
  was the root's `cross-spawn` alone: the .vsix leaves out `parts/*/node_modules`, so the extension runs on the root's
  packages, where the SDK and `zod` were already fixed; `parts/agents`'s lockfile is its tests' and its development's.
  Done on works2 (`d17d5e5e`), merged locally into main in `68c610a6` and included in 1.1.45.
- **A fix's versions: a week old where it runs for real** *(my suggestion; Sean: "do as you suggest")*. When
  `npm audit fix` picks a version less than a week old in the root's lockfile, whose packages the .vsix carries, the
  fix takes the newest fixed version at least a week old instead: `npm audit fix --before=<the date a week ago>`
  picks it, and `npm view <package> time` gives a version's date. Since 2026-12-27 only a version
  that can run waits (the next bullet). The same goes for `.github/security-review`'s lockfile, whose packages run in
  the review's job beside its secrets *(my call)*. The other lockfiles, the parts' tests and development, take
  what the fix picks. On 2026-12-15 it picked `hono` 4.13.27, published the day before, and `@hono/node-server`
  2.1.13, published that day, both in `parts/agents`'s lockfile alone, and they stayed: neither has an install
  script, and nothing loads either (only the MCP SDK's HTTP server does, which neither our code nor the Claude Agent
  SDK uses), while the root keeps `hono` 4.13.21 and `@hono/node-server` 2.1.11, both fixed. The same day, on that
  lockfile as it was before the fix, `--before=2026-12-08` took `hono` 4.13.23 and `@hono/node-server` 2.1.11
  instead, nothing newer than 2026-11-29, and npm audit then found nothing. Done on works2 (`1011e3d0`), merged locally
  into main in `55c4dd42` and included in 1.1.45.
- **Only a version that can run waits** (2026-12-27). Of #48: "the thing is the pr will sit in needs you folder for a
  week, then" *(Sean)*. The week is there for a release someone has tampered with, most of which are found within days,
  and such a release does nothing until its code runs. So a new version in either of those two lockfiles *(Sean: "yes",
  to my suggestion)*:
  - goes in as soon as the tests pass, however new, when it has no install script and nothing that ships, or runs in
    the review's job, loads it;
  - waits until it is a week old when it has an install script or is loaded, unless the advisory is serious enough that
    Sean merges it sooner. That is what to do when no fixed version is a week old yet, too.

  An install script shows as `hasInstallScript` in the package's entry in the lockfile. Whether a package is loaded is
  looked up by who requires it, from our code and from each package that brings it in; in doubt, it waits *(my call)*.
  Built on week-old-rule, 2026-12-27, merged locally into main in `2277b706` and included in 1.1.61.
- **main's ruleset.** It still requires TruffleHog alone; adding "npm audit" is Sean's call *(Sean)*. Until then a PR
  the review passes merges by itself even when the audit fails. Once it is required, a failing audit makes GitHub
  refuse the Merge job's merge, and the note in the comment says only that the merge failed.
- **Its files** are in [Which file does what](#files); its tests run offline in `make test`, over npm's real outputs
  saved for small lockfiles, and over scratch repos with a fake npm.

<a id="dependabot"></a>

## Dependabot's PRs

How a PR that GitHub's Dependabot opens on awp gets in. Built on the branch `dependabot-prs`, from main at
`527573c7`; merged locally into main in `8e54054a` and included in 1.1.54.

- **Asked.** With parse5's alert fixed (note 320): "then, i want to set up an every night automatic check and making a
  PR", the PR landing "on github on awp repo" *(Sean)*. A job of ours running the offline tests each night would spend
  Actions minutes, and "i don't want to spend extra money on running unit tests on github"; asked "is there any
  benefit of using our own dependabot recipe instead of just turning on githubs' own PR flow?", GitHub's flow it is,
  and "i will run the tests myself and approve PR" *(Sean)*.
- **Turning it on.** Dependabot security updates for awp, grouped, which Sean turns on where he turned on its alerts
  *(Sean)*. Dependabot then opens a PR when an advisory touches one of awp's lockfiles, whenever that is rather than
  each night, with an ecosystem's updates together. Version updates stay off, so awp has no `.github/dependabot.yml`
  *(my call)*. The security updates go on once this is on awp's main (since 2026-12-22, with PR #37), not before
  *(my call)*: the review that runs is main's copy, and before this it merges by itself a PR that changes only a
  lockfile, when it finds nothing. An alert's "Create Dependabot security update" button waits until then too, as it
  opens the same PR.
- **On since 2026-12-26.** An alert of 2026-12-22 had no PR, as the security updates were still off: "there's a
  vulnerablity in awp project, didn't we say that we will make a PR request for that?", then "turn it on" *(Sean)*. Done
  with GitHub's API (`PUT /repos/agenticworks-cloud/awp/automated-security-fixes`), and the alert had its PR, #48, 90
  seconds later. Grouping is a switch of its own on the settings page, for Sean to turn on; without it each package's
  fix comes in a PR of its own.
- **It asks for Sean's review** (2026-12-26), so that he sees it in Agentic Works: "can we show the dependabot PR on
  agentic works's PRs window?", then "actually, maybe to the needs me folder" *(Sean)*. That is Needs you in the Repos
  sidebar ([note 512](512-repos.review-requests.md)), which lists a PR that asks for his review by name, whoever
  opened it. So awp asks, and the folder needs no rule for Dependabot: `.github/CODEOWNERS` names him for every file
  *(Sean: "yes", to my suggestion)*. GitHub asks a code owner as a PR opens, and nobody on a PR of their own, so here
  only Dependabot's ask. It reads the file from main, on GitHub: #48 was open before it, and was asked by hand. No merge
  waits for the review, as main's ruleset requires no approval. A rule in the folder, by repository, would have brought
  in hundreds: the repositories checked out on his machine had 383 PRs of Dependabot's open that day. Built on branch
  `dependabot-note`, from local main at `7ad32cac`, merged locally into main in `5ff4216f` and included in 1.1.60.
- **Reviewed, never merged by itself.** GitHub gives a `pull_request_target` run on a PR of Dependabot's into main the
  secrets and the token any PR's run gets: only a PR whose base branch Dependabot made runs read-only
  ([GitHub's docs](https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-on-actions)),
  and none does here. So the review reads it as it reads any PR, the model included, and comments and sets its
  status. Nothing on GitHub runs the tests, though, so when it finds nothing it doesn't merge it: it sets "Security
  review" to pass, and its comment says the PR is Dependabot's and to run the tests on its branch, then merge it by
  hand, as it does for a PR that changes `.github/` *(Sean: "yes", to my suggestion)*. It knows such a PR by its
  author, `dependabot[bot]`, whoever pushed to it last *(my call)*. A finding, a file it can't read, or a review that
  can't run fails it as any other, and the comment, after that outcome's advice, still says how to test it, as nobody
  has *(my call)*. TruffleHog and the dependency audit run on it as on any PR. The branch's first commit took GitHub
  to give these runs no secrets, and gave such a PR a job of its own, unreviewed, with Check main started after its
  merge; the code review of that build found the docs said otherwise, and its second commit took all that out. #48
  showed the docs right: the review signed in, the model read the PR, its status passed, its comment said to test it,
  and nothing merged.
- **Merging it.** Sean, or a session for him, runs the tests on its branch here, as its comment says. First the new
  versions' dates, as `make deps` runs their install scripts on this machine: `npm view <package> time` gives them, and
  the week-old rule, below, says which wait. Then `make deps`, so the tests run on the new packages rather than the
  ones installed before, and `make test`; and `make test-package` when the root's lockfile changed. `make deps`
  doesn't install `.github/security-review`'s packages, as its tests run without them, so when its lockfile changed,
  these show the SDK still loads the two pieces the review takes from it:

  ```
  cd .github/security-review && npm ci --ignore-scripts
  node -e "require('@anthropic-ai/sdk'); require('@anthropic-ai/sdk/lib/credentials/oidc-federation')"
  ```

  Then he merges it by hand on GitHub, where TruffleHog is the one check required *(Sean)*. The review passed on the
  PR's head, so Publish carries the merge out on its push, as it does a PR that changes `.github/`
  ([note 910](910-repo.going-public.md#publish)). A session then pulls awp's main into local main, so the next work
  lands on top of it.
- **The week-old rule** ([The dependency audit](#dependency-audit)) isn't Dependabot's, and what it takes can be days
  old:
  - for a package that our `package.json` names, the lowest version that fixes the advisory;
  - for one that only another package brings in, the newest its parents' ranges allow, as npm can't be told a version
    for it. #48 took `hono` from 4.13.21 to 4.13.28, four days old, though 4.13.26, two weeks old, has the fix.

  No setting of ours changes that: Dependabot's cooldown is for version updates only, and for a security update it
  turns npm's own `min-release-age` off. (Read in its source on 2026-12-26: `update_checker.rb` and
  `update_checker/subdependency_version_resolver.rb`, in dependabot-core's `npm_and_yarn`.) When the root's or
  `.github/security-review`'s lockfile changes, a new version that can run waits until it is a week old, or Sean merges
  it knowing; one that can't goes in once the tests pass ([Only a version that can run waits](#dependency-audit)). The
  comment has the rule's short form, every version a week old or "merge knowing", and wasn't changed. #48 was the first
  under it: `hono` 4.13.28, five days old, with no install script and nothing that loads it, merged on 2026-12-27 after
  the whole suite and `make test-package` passed on it, merged with awp's main. A PR that waits stays in Needs you until
  then.
- **What it costs.** Dependabot's own runs are free. Each run of the review on its PRs is one review by the model, of
  a lockfile's lines mostly: when Dependabot opens the PR, and again each time it pushes to it, as when it rebases the
  PR on a newer main. Actions bills each job by the minute, rounded up, so the review, TruffleHog and the audit count
  a minute each at least.

```
Dependabot    GitHub                        Sean                          Publish
  |             |                             |                             |
  |-- a PR ---->|                             |                             |
  |             |-- asks for his review ----->|                             |
  |             | [the review reads it, the model too: passes, merges nothing]
  |             |-- its comment: test it ---->|                             |
  |             |                             | [the dates; make deps; make test]
  |             |<-- merges it by hand -------|                             |
  |             |-- the push: the review passed on the PR's head ---------->|
  |             |                             |                             | [carries it out]
  |             | [a finding: the review fails it, and Sean reads it as any PR's]
```

<a id="calls"></a>

## My calls

Marked *(my call)* where they are made above:

1. It reads everything a merge makes public, every commit's lines and images included; a finding on a line a later
   commit removed names its commit.
2. It reads the PR as data, and never checks out, installs or runs anything from it.
3. What it can't read stops the automatic merge, and the comment lists it.
4. The private rules are two secrets of the environment `security-review`: `PRIVATE_WORDS`, in `.private-words`'s
   format plus regular expressions between slashes, and `PRIVATE_RULES`, prose. The script matches the words exactly,
   a Latin, Greek or Cyrillic word whole and a word in another script anywhere; the model gets both.
5. Three kinds of finding and no levels: any finding, sure or not, stops the automatic merge.
6. The model reports in a fixed structure; the script decides and writes the comment. A private finding always reads
   "matches a private rule"; the model's notes are checked and cut short; nothing posted or logged quotes the PR or
   the rules.
7. One comment per PR, edited in place; it never says approved or safe; for a real finding it says what to do (change
   a credential; build the branch again without the commit).
8. It also runs when a PR's title or description is edited, or the PR is retargeted to main; a new run cancels the
   old.
9. main's copy (`pull_request_target`); drafts aren't reviewed; a fork's PR isn't reviewed and never merges by itself.
10. A PR that changes anything under `.github/` is reviewed but never merges by itself.
11. The merge moves out of `secret-scan.yml` into this workflow, and waits for TruffleHog on the same commit. When
    TruffleHog didn't pass, didn't start or didn't finish, it doesn't merge and says so in the comment. It merges
    only into the branch its run was for.
12. A review or a Merge job that didn't finish is run again by hand, or by a new push or edit; nothing reruns it on
    its own.
13. No stored key: GitHub's OIDC token, through the environment `security-review`, for main only; a rule matching the
    subject and the workflow file, `workspace:inference` only, tokens of at most 10 minutes.
14. A workspace of its own, its limit $50 a month; auto-reload off.
15. Claude Opus 5.5 at high effort, and no other model when it declines; the tokens counted first; a size limit of
    1,500,000 tokens in, as an Actions variable.
16. A review that can't run counts as a finding; one that stops partway reports what it found so far; one that stops
    early on an error sets its status to failed.
17. The files: a new workflow, `security-review.yml` (`secret-scan.yml` loses its Merge job); a script in Node, with
    the SDK pinned in a package of its own; offline tests in `make test`.
18. Sean sets up the Console; the GitHub settings are Sean's, or mine on his word.
19. The build's own decisions, in [Decided for the build](#builder).
20. The dependency audit's, in [The dependency audit](#dependency-audit): the base as the merge commit's first parent;
    each lockfile audited alone, outside the repo, with npm's settings on its command line; a finding as an advisory
    on a package in a lockfile; an audit that can't run failing the check; the PR's text escaped.
21. Dependabot's PRs, in [Dependabot's PRs](#dependabot): turned on only once this is on awp's main, and for security
    updates only; told by their author, `dependabot[bot]`, whoever pushed last; held when the review finds nothing,
    ahead of a change to `.github/`, whose advice the comment adds; a finding, a file it can't read or a review that
    can't run failing them as any other PR, the comment saying how to test them whatever the outcome.

<a id="builder"></a>

## Decided for the build

Settled with the build, all *(my calls)*:

- **Reading the PR.** The Review job checks out main's copy and fetches the PR's head as `refs/remotes/pr/head`. The
  base is main's last commit when the run started (`github.sha` under `pull_request_target`), so main's commits merged
  into the branch aren't read. The lines: what the end result adds (`git diff base...head`), and what each commit adds
  (`git show`; for a merge, its combined diff) less any text the end result still adds somewhere, one entry per text,
  from the first commit that adds it. A merge's line is read only when every parent's column is `+`, that is, when it
  is new in the merge: a line a parent has is on main or read through that parent's own commit, so a conflict's
  resolution is read and main's lines inside it aren't read again. A rename shows only its changed lines. Images by
  their extension, one per blob, are read up to 5 MB; a bigger one, or any other binary, isn't reviewed. The file lists
  are read as bytes: a name that isn't valid UTF-8 can't be given back to git, so that file isn't read, and it is listed
  as not reviewed (shown with the replacement character for the bad bytes), once per name. A change under `.github/`
  counts even when it is a deletion, or has such a name. git's own error text never reaches the log, since a path is PR
  content and can hold a private word: a failed call says only the git subcommand and its exit status.
- **The branch name.** The PR's branch name, as GitHub gives it when the run reads the PR, is a place of its own: the
  word check covers it, the model gets it in a section of its own (`kind="branch"`) right after the title's, and a
  finding there has the source `pr_branch`, with no path, line or commit, shown as "the PR's branch name". No
  workflow names it.
- **`PRIVATE_WORDS`.** A line that starts with `/` is always an attempt at a regular expression, `/source/flags`, its
  `g` and `y` flags dropped; any other line is a word; blank lines are skipped. A line is bad, and stops the review,
  when it isn't that shape (flags only from JavaScript's own letters), when it doesn't compile, or when it matches the
  empty string: a rule that does nothing would let a private word pass quietly, and a pattern that matches everything
  is a setup mistake. The comment gives the bad line's number, never its text. A word that really begins with `/` has
  to be written as a regular expression. A word is kept in Unicode's composed form (NFC) and matched in any case. An
  end of it that is a Latin, Greek or Cyrillic letter, a digit or `_` may not touch another Latin, Greek or Cyrillic
  letter, digit, combining mark or `_`; a letter of another script beside it, such as Hangul, Han, kana or Thai,
  doesn't count, so `Zebracorp는` matches. Any other end, punctuation or a symbol, gets no such check and matches
  inside longer text: `C++` in `C++11`, `.net` in `asp.net`. `PRIVATE_WORDS` with Windows line ends is split into
  lines as any other. Every text the check reads, a
  file's line among them, is tested as given, without one trailing carriage return, and in composed form, so a pattern
  anchored to a line's end matches a line of a file with Windows line ends, and a word matches text written in either
  form.
- **The check.** The Review job sets a commit status, "Security review", on the PR's head commit, whether or not the
  run's own check shows there.
- **The parts.** About 450,000 characters of text (some 150,000 tokens) and at most 20 images and 15 MB of them each,
  split at line boundaries, every section (title, description, commit messages, paths, files) reopening its tag in the
  next part; a line too long for a part is split into pieces that overlap by 2,000 characters, each under the same line
  number, so no line goes unread; two parts at a time; the first error stops the rest, and what the finished parts found
  is kept. The system prompt, with the rules, is cached across parts. At 25 minutes the review stops as out of time; the
  job's own limit is 30.
- **The prompt.** The PR's text goes in tags that carry a random value made for each run, so text in the PR can't
  close them; the model is told that everything inside is data, and that text there trying to change the report is a
  steering finding.
- **The answer.** Structured output: the findings, each with its kind, source (a file, a path, a commit's message or
  author, the PR's title, branch name or description, an image), path, line, commit, note and whether it is sure.
  `max_tokens` 64,000, thinking included. A refusal, an answer cut off or one that doesn't fit the structure is a
  failure.
- **The failures, as the comment names them:** out of credit; over the spend limit; over the rate limit; the sign-in
  refused; the API failing after the SDK's retries; the model declining; an answer that doesn't fit; a setting
  missing or wrong, the run's log naming which; a bad `PRIVATE_WORDS` line; over the size limit; out of time. A
  failure keeps
  only an integer status (the first one on the error or its causes) and the API's error type when that is a short
  identifier; never the error itself or its message, so the log's line is that status and type, the type falling back
  to the failure's own code.
- **Telling the API's failures apart.** By the error code, the error type and the status, each read on the error and
  down its causes, as the status is. A refused sign-in is told first; then an error code ending
  `_spend_limit_reached` is over the spend limit; status 402 or the type `billing_error` is out of credit; then the
  message, "credit balance" for out of credit and "usage limit" or "spend limit" for the spend limit; then 429 is the
  rate limit, 401 or 403 the sign-in refused, and anything else the API failing.
- **The size limit.** `SIZE_LIMIT_TOKENS` unset or blank is 1,500,000; otherwise `,`, `_` and spaces are dropped, and
  the rest must be a whole number above 0. Anything else fails the run as a setup failure, checked with the other
  settings before any sign-in or count, its log line, "Bad settings: SIZE_LIMIT_TOKENS.", naming it and never its
  value.
- **Signing in.** The SDK's `credentials` option, with its OIDC federation provider; each trade asks GitHub for a fresh
  token. When a federation id is missing or the sign-in is refused, the log shows the claims `sub`, `job_workflow_ref`
  and `aud` of a fresh token, never the token, so the rule can be set up or fixed from a run. The client is made with
  the SDK's logging off.
- **The Merge job.** It polls TruffleHog's latest check run on the head commit every 20 seconds for up to 16 minutes,
  then checks the PR again and merges through the API with the commit it may merge (as `--match-head-commit`), up to
  three times, 20 seconds apart. Its notes go into the review's comment, or into a new comment holding the marker and
  the note if that one is gone; posting a note is best effort, and a failure to post it changes nothing else. A poll
  that fails counts as not finished and the polling goes on; a failure while merging counts as a failed try. The note's
  minutes come from the wait it used. The merge note's marker counts only as a whole line.
- **The merge's branch.** The Merge job merges only into the branch its run was for, `GITHUB_BASE_REF`. In each try,
  a PR now based on another branch isn't merged, its note says "the PR now targets another branch", and the job
  passes. Without `GITHUB_BASE_REF` it merges nothing, its log names it, and it fails, before polling.
- **TruffleHog never started.** When the wait ends with no poll having found a TruffleHog check run on the commit,
  and at least one poll answered, the note says TruffleHog never started on that commit, and to push a commit, or
  close and reopen the PR, to start it; the job fails. A run seen but not finished, or every poll failing, keeps the
  note that TruffleHog hadn't finished. `secret-scan.yml`'s triggers stay as they are.
- **Events.** On `edited`, it runs only when the title, the description or the base changed. The base counts because
  `branches: [main]` filters on the new base: an edit that retargets a PR to main is the PR's first sight of this
  workflow, and skipping it would leave a PR into main unreviewed until its next push. The Review (fork) job runs on
  `edited` only for a base change.
- **The comment.** A note whose source isn't one of the eight is replaced by "looks like a credential". A path is
  checked for private words as it is, with its backticks dropped, and as cut for showing, so a word split by a
  backtick stays hidden. Findings from the word check and from the model are kept once for each kind, source, path,
  line and commit.
- **A credential's note.** One cleaning, for the note and for every text it is compared with: any character but the
  letters A to Z, digits, spaces and `.,:;'()/_-` becomes a space, spaces collapse, the ends are trimmed, and `://`
  and `www.` are taken out until none is left. The note is then cut to 120 characters; the texts it is compared with
  aren't. Besides holding a private word or a key's shape, it becomes "looks like a credential" when any 8 characters
  in a row of it, in any case, appear in the text it points at, as written or cleaned, or in `PRIVATE_WORDS` cleaned,
  or any 20 in a row in `PRIVATE_RULES` cleaned. The windows are also compared with every character other than a
  letter or digit taken as a space, so `walrus-migration-plans` matches "walrus migration plans". The comment gets
  both private texts from the run.
- **Line numbers.** A finding's line number is shown only when a line with that number was read from that path, in
  any commit; otherwise its row names the path alone, and a hidden path's row has no line.
- **The review's own calls.** A PR that isn't open is treated like a draft: exit 0, nothing posted. That, and a newer
  head commit, are checked before the fork check, so no secret is read either way and a stale commit gets no fork
  comment. The word check covers the paths of what couldn't be read too. Missing sign-in settings count as a setup
  failure. A failure's comment still lists what the word check found. Counting tokens races the same deadline as the
  parts. The step ends the process itself after writing its output, so a call abandoned at the deadline can't hold the
  job to its 30-minute limit.
- **A run that stops early.** When the Review job's step stops on an error, it sets the "Security review" status on
  the head commit to failure, "stopped early on an error; it won't merge by itself.", with the run's link, best
  effort: a failure to set it logs only its status. The step's log names the error, with a GitHub error's status and
  never its message; the step fails, and its output says not to merge.
- **The workflow.** No `${{ }}` in a `run:` step: values go through `env:`, and only numbers, SHAs, the token, the
  secrets and the variables; never the PR's title, description or branch name. main's copy only: no `ref:`.
- **Tests.** Offline in `make test`, without the SDK installed; a fake GitHub and a fake model; no string shaped like
  a credential, a token a test needs put together at run time; made-up private words; a test that only
  `security-review.yml` merges PRs. The workflow tests look for what is forbidden in a workflow as written, comments
  included, and for what is required with its comments taken out.
- **The SDK.** `@anthropic-ai/sdk` 1.17.0 (2026-12-03), locked, installed with `npm ci --ignore-scripts` on Node 24.

<a id="limits"></a>

## Known limits

- Once the repo is public, a pushed branch is public before the review runs, and GitHub keeps a PR's commits after
  its branch is deleted: a credential found then has leaked and must be changed. A check before pushing is for later
  *(Sean)*, and not needed while this repo stays private ([note 910](910-repo.going-public.md)).
- The review isn't required by main's ruleset, so that Sean can merge by hand: a person with write access, or a
  workflow a PR adds, can still merge without it. Today that is Sean and the sessions he runs.
- A finding in a commit isn't fixed by a later commit: merging keeps the earlier one. The branch has to be built again
  without it, or Sean merges knowing.
- The history already on main isn't reviewed ([Goals](#goals)). And if the repo goes public by switching its
  visibility, every PR's commits, those a force-push replaced included, and every PR's comments go public too, not
  only main's history: the check before going public has to cover them, or main goes to a new public repository.
  That choice is for the going-public work, which made it: a new public repository
  ([note 910](910-repo.going-public.md)).
- GitHub keeps the history of an edited title or description, for anyone who can see the PR; the review reads only
  the current text.
- The branch name is read when the review runs: a rename afterwards isn't read until the next run.
- `test/noCompanyNames.test.js` keeps its names in base64, which anyone can read once the repo is public, and the model
  may report that file when a PR touches it: a known false alarm. Moving that list out of the repo isn't part of this
  build; note 910's did it, in 1.1.38 ([Decided for the build](910-repo.going-public.md#decided)).
- Once the repo is public, a private finding points anyone at a line they can already read in the PR.
- An SVG is read as text: a logo drawn in its shapes isn't recognised.
- Audio and other binaries aren't reviewed, so a PR that touches them never merges by itself.
- A PR that only moves or renames a binary, or changes its mode, is held as not reviewed too.
- A Git LFS file would be read as its pointer, its content neither read nor listed as not reviewed. The repo has no
  LFS today.
- Re-running TruffleHog alone doesn't merge a PR whose Merge job already gave up; re-run the review, or merge by hand.
- Any check run named TruffleHog is trusted, by the Merge job as by main's ruleset; making one takes write access.
- A PR retargeted to main doesn't start TruffleHog; the Merge job's note says to push a commit, or close and reopen the
  PR.
- A title edited in the seconds before the Merge job's merge call can reach main's merge commit unreviewed.
- That the monthly credit pays for a federated token is my reading: the pages say every Claude API call in the
  organization draws on it, and that a federated token is attributed like an API key; neither names federation. The
  first month's usage will show it.
- The $200 is shared with everything else in that organization; the workspace's limit caps the review, not the rest.
- A Console organization on a low usage tier may turn parts this big away with its rate limit; the review then fails
  until the part size, a constant in the script, is lowered or the tier rises.
- An image the API refuses, for its size in pixels say, fails the review as an API failure rather than being listed as
  not reviewed.
- A path that holds a credential is shown as it is: it is in the PR's list of files anyway.
- Findings past the comment's budget (100 rows; about 60,000 characters in all) show only as a count, "and N more",
  and a path longer than 200 characters is shown cut.
- If the Merge job can't read TruffleHog's check (a 403, say), it waits the full 16 minutes before saying TruffleHog
  hadn't finished; the log shows each failed poll's status.
- A path the model judged private is hidden even when no private word matches it; the PR's file list still shows it to
  anyone who can see the PR.
- A word that really begins with `/` in `PRIVATE_WORDS` has to be written as a regular expression.
- A slow regular expression in `PRIVATE_WORDS` can hold the run to the job's 30-minute limit; it then fails without a
  merge.
- A fragment of `PRIVATE_RULES` shorter than 20 characters can still appear in a credential's note: names that must
  never appear belong in `PRIVATE_WORDS`.
- A model can miss things. It sits beside TruffleHog, not in its place.
- The dependency audit runs the PR's own copy of its workflow and of `audit.js` (`pull_request`), as the secret scan
  does: a PR can change the check it gets. Such a PR changes `.github/`, so it never merges by itself.
- The dependency audit reads npm's lockfiles only: the Python requirements (`parts/agents/codeindex/requirements.txt`,
  `parts/agents/voice/requirements.txt`) aren't audited.
- A lockfile the PR moves or renames counts as new, so every advisory in it counts as added: a PR that moves
  `parts/agents` fails on main's own backlog, and is merged by hand.
- An advisory already in a lockfile counts once for its package: a PR that adds another copy of a package main
  already has with it passes.
- The advisories are the registry's when the job runs: a new one on a package a PR adds can fail a run again of a PR
  that passed.
- The extension runs on the root's packages, and `parts/agents`'s tests on its own: on 2026-12-15 the root had the
  Claude Agent SDK 0.3.330 and `parts/agents` 0.3.321, so the tests don't run on the SDK that ships. Each lockfile is
  resolved on its own, within the same ranges; not settled.
- A PR of Dependabot's is only as tested as Sean's run here before he merges it: no test runs on GitHub, by his choice
  ([Dependabot's PRs](#dependabot)).
- `make deps` and `make test` cover npm's lockfiles only: a PR of Dependabot's that changes a Python requirement
  (`parts/agents/codeindex/requirements.txt`, `parts/agents/voice/requirements.txt`) is tested by nothing here, short
  of trying that part by hand.
- Not seen live yet: `.github/CODEOWNERS` asking for Sean's review on a PR of Dependabot's. (Publish carrying out the
  merge of one was seen with #48, 2026-12-27.)
- A PR of Dependabot's asks for his review as it opens, before its versions are a week old and before its tests have
  run: that it asks doesn't say it is ready to merge.
- GitHub goes by `CODEOWNERS` in a private repository only on a paid plan, such as the Team plan the organization is on.
- The week-old rule doesn't hold for a PR of Dependabot's: a fix less than a week old can reach the root's lockfile,
  which the .vsix carries, or `.github/security-review`'s, which runs beside the review's secrets, if Sean merges it
  before then.
- `make deps` on its branch runs the new packages' install scripts on this machine before any test does: looking at
  their dates first is the only check before that.
- A PR of Dependabot's has the packages' release notes, written upstream, in its description: a private word there,
  or text the model takes for steering the review, fails the review. Sean can still merge it by hand, but Publish then
  stops at that merge until Check main, which doesn't read a PR's description, passes it, or `allow` names it.
- The hold goes by the PR's author: someone else's PR that carries Dependabot's commits merges by itself when the
  review finds nothing, as any PR of theirs does.
- After a merge of Dependabot's on GitHub, local main lacks it until a session pulls awp's main in.
