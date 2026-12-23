# Publish: what the private repo merged and reviewed, into the public repo

Each merge into main that the review passed (or that Sean allowed) becomes one commit of the public repo, under its
PR's title, with the tags and releases. The design, and why it is as it is, is
[note 910](../../docs/notes/910-repo.going-public.md), "Publishing". The extension is Agentic Works; its public repo is
`agenticworks-cloud/agentic-works`, and this one is the private repo that was renamed `awp`.

## What runs where

- `.github/workflows/publish.yml`, "Publish", one job, **Publish**, on main only, in the environment `publish`. It runs:
  - when a run of "Security review" completes: the Merge job's merges, and Check main;
  - on a push to main: Sean's merges by hand;
  - by hand (Actions, Publish, Run workflow, on main), with four options, each for Sean alone: `allow`, `first`,
    `checked` and `as-one-commit`. Agents run as Sean on GitHub, so each option's description says where an agent
    looks that it is not theirs to use.
- What a run does: it fetches the private main and the public main, finds where the public repo left off, makes one
  public commit for each merge after it that the review passed (or that "Main check" passed, or that Sean named in
  `allow`), pushes them one at a time as fast-forwards, copies the tags and releases, and writes counts and commit ids
  to the run's summary, never a file's content. A merge that goes out by none of those stops the run there, and the
  summary says which PR and what to do.
- Automatic runs wait in one queue and runs by hand in another; nothing cancels a run.
- The job reads the private repo (contents, statuses, pull requests) with the workflow's own token. It reads nothing
  from the run that started it.
- **The App's token**: a GitHub App of the organization, "Agentic Works Publisher", installed on the public repo
  and, since note 930, the site repo (below). Its key is a secret and its id a variable of the environment `publish`.
  A step of the job makes an installation token for the public repo alone (`actions/create-github-app-token`), good
  for an hour at most; the next step passes it to `publish.js` in its environment, and it is never printed. No other
  step has the key.
- **The site repo.** The Pages site's files are awp's `site/`. When the run is given `SITE_REPO`
  (`agenticworks-cloud/agenticworks-cloud.github.io`) and `SITE_TOKEN`, it then puts each merge's `site/` there as one
  commit under the PR's title, up to the commit the public code head stands at and no further. The App is installed on
  the site repo too, and a second step of the job makes an installation token for it alone, contents write only, no
  workflows permission; neither token can write to the other repo. The site repo's ruleset lets only the App push.
  Why it is as it is, its summary words and its switch-over:
  [note 930](../../docs/notes/930-site.through-review.md). `make release-site` makes the installer's branch of
  awp for a PR.
- It does not merge anything: that is the review's ([security review](../security-review/README.md)).

## The files

[Which file does what](../../docs/notes/910-repo.going-public.md#which-file-does-what), in note 910: the script
`publish.js` and its parts here, each with a test in `test/`; the workflow; the workflows' tests, which read
`publish.yml` too (`.github/security-review/test/workflows.test.js`).

## Tests

Offline, with no `node_modules`, and never calling GitHub: local repositories stand in for the remotes. Each file by
itself, or all of them with the rest of the repo's tests.

```
node .github/publish/test/<name>.test.js
env -u AGENTIC_WORKS_TOPIC_RULE make test
```

## Setup

The App, the environment `publish`, its key and id, and the order of the switch-over:
[The App](../../docs/notes/910-repo.going-public.md#the-app) and
[The switch-over](../../docs/notes/910-repo.going-public.md#the-switch-over), in note 910. The steps on GitHub and in
the Console are Sean's.
