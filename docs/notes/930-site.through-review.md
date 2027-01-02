# 930 — The site through review and Publish

Back to [900](900-publishing.md).

Built on works7 (see *Built*, at the end; Publish's setup is in [its README](../../.github/publish/README.md)).
Written 2026-12-20 on works7, from local main at `df64e26b`. Approved by Sean the same day ("approve"), with both of
*Questions for Sean* left at my calls. Merged locally into main in `3a282400` and included in 1.1.51. The site's files
and the post reached main on 2026-12-21 ([The switch-over](#the-switch-over)).

What Sean said is marked *(Sean)*; what I decided is marked *(my call)*, for him to check.

## Asked

A blog post was ready for the Pages site, `agenticworks-cloud/agenticworks-cloud.github.io`. Sean said "post it", then
"wait, it goes through the standard way of merging into awp and getting reviewed, right?" It didn't: the site was its
own repo, outside awp ([note 910](910-repo.going-public.md), *Releases*: "the Pages site (its own repo, …, not touched
here)"), and whoever could push to it published. Its changes had been commits on its main, some from a local merge,
pushed by Sean. The push of the post was refused anyway (403: the account signed in on the machine can't write there).
Asked whether the site should go the way awp goes to `agentic-works`, I suggested the site's files live in awp and
Publish copy them out; Sean: "don't we want to make it go through the same way that awp -> agentic-works repos do?",
then "yes" to writing it up.

## What it is for

The site is as public as the extension's repo, and it is prose, where a private name slips in most easily: the post
that started this had, in its first draft, a real internal project's name, its ticket keys and people's names. Until
this, nothing read a site change before it was public, and publishing depended on which personal account could push. The
extension's code already had both answered: a model and TruffleHog read every PR into awp's main, and a GitHub App,
not a person, puts what passed into the public repo ([note 911](911-repo.security-review.md),
[note 910](910-repo.going-public.md)).
The site should get the same.

## Goals, and what it is not

- **Goals.** Every change to the site is a PR into awp's main, read by the same Security review, secret scan and
  private-words check as code. Only the App writes to the site repo. The site repo's history stays one commit per
  merge, under the PR's title, as the public code repo's does. `make release-site` keeps working, through the same
  path.
- **Not a new review.** The review, its rules and its prompt stay as they are; the site's files are files of awp like
  any other *(my call)*.
- **Not a static-site build.** The site stays plain HTML written by hand, served by GitHub Pages from its repo's main,
  as today.
- **Not a second private repo.** A private twin of the site with copies of the review and Publish was the other way;
  it doubles what has to be kept in step *(my call, as suggested to Sean)*.

## The shape

- **The site's files live in awp, in `site/`**: `index.html`, `CNAME`, the icons, `install` and `blog/`, the same tree
  the site repo's main holds today *(my call: the name)*. A change to the site is a branch and a PR like any other.
- **`site/` goes to the public code repo too.** Publish copies main's whole tree there, and its way of finding where it
  left off compares whole trees, so leaving a folder out would change that; the site is public anyway *(my call)*.
- **Publish gets a second target, the site repo, which follows the code repo.** After the code target, the same run
  publishes to the site what the code repo now holds, never more *(my call, from the builder check: a site walk of its
  own would find its place past a merge the code target stopped at, and go out ahead of it)*:
  - **Its end** is the commit of main the public code head stands at after this run's pushes (the code target's
    place, moved on by what it pushed). Everything up to there has already passed the gate, so the site target checks
    no gate of its own and `allow` reaches it only through the code target.
  - **Its place** is the newest commit at or before that end whose `site/` tree is the site head's tree; commits
    without a `site/` are skipped. None: it stops, "the site's files match no commit of main", and pushes nothing, as
    the code target does.
  - **Its commits:** for each first-parent merge after its place, up to its end, whose `site/` tree differs from the
    last one, one commit of the site repo with that tree, under the PR's title, pushed alone as a fast-forward. With
    `as-one-commit`, one commit, "Update", if `site/` changed at all *(my call: a merge that must never appear on its
    own must not appear on the site either)*.
  - **Before `site/` exists:** while the site's end (the commit the public code head stands at, not main's head) has
    no `site/`, the site target is skipped, and the summary says "The site: no site/ in main yet." (exit 0) *(my call,
    for the switch-over; changed in the build: it first said main's head, see *Built*)*.
  - **Failures are the site's own:** a refused push stops the site target with the same reasons as code's, naming the
    site repo; `behind` starts the site target over once, not the code target. Either target stopping makes the run
    exit 1. The next run catches up on its own, since both places are found from the trees *(my call)*.
- **Its own token, from the same App.** The App gets installed on the site repo as well; the workflow makes a second
  installation token for the site repo alone, with contents write only (no workflows permission: the site has no
  workflows). Neither token can write to the other repo.
- **`make release-site` writes into awp.** It checks the published installer as today, then makes a branch,
  `site-install-<version>`, on main, for a PR, that changes `site/install` and, since
  [note 921](921-release.scans-by-others.md#the-scan-of-each-release), the front page's link to that release's scan:
  built with git plumbing, so no working tree, index or current branch is touched (*Decided for the build*). Pushing
  that branch and opening the PR are Sean's, as pushing the site was *(my call)*. When that branch already exists it
  stops and says so; while main has no `site/` it refuses (*Built*). `SITE=` goes away.
- **The site repo is locked like the public code repo**: a ruleset with only the App on its bypass list, so a push by
  anyone else, Sean included, is refused. Pages stays on, from main's root.
- **Tags and releases** are the code repo's only; the site target copies none.

## The flows

A post, from branch to page:

```
 +-------+      +-------------+      +-----------------+      +---------+      +-----------+
 | Sean  |      | awp (PR)    |      | Security review |      | Publish |      | site repo |
 +-------+      +-------------+      +-----------------+      +---------+      +-----------+
     |                 |                      |                    |                 |
     |-- 1: PR, site/blog/<post>/ ---------->|                    |                 |
     |                 |-- 2: review, scan -->|                    |                 |
     |                 |<.. 3: pass, merge ...|                    |                 |
     |                 |-- 4: run completed (or a push to main, or by hand) ------->|                 |
     |                 |                      |                    |-- 5: gate; code repo: whole tree (as today)
     |                 |                      |                    |-- 6: up to the code head: site/ tree,
     |                 |                      |                    |      under the PR's title, site's token ->|
     |                 |                      |                    |                 |-- 7: Pages builds
     |<.. 8: the run's summary: the code commits, then the site's .|                 |
```

The site's push is refused (its token, its rules, push protection):

```
 +-------+                                        +---------+      +-------------+      +-----------+
 | Sean  |                                        | Publish |      | code repo   |      | site repo |
 +-------+                                        +---------+      +-------------+      +-----------+
     |                                                 |                  |                   |
     |                                                 |-- 1: push #N --->|                   |
     |                                                 |<.. 2: ok ........|                   |
     |                                                 |-- 3: push #N's site/ --------------->|
     |                                                 |<.. 4: refused ......................|
     |<.. 5: summary: code #N published; the site stopped at #N, and why; exit 1             |
     |-- 6: fix (install, ruleset, the file) and run Publish again ------------------------->|
     |                                                 |-- 7: site from its place to the code head ->|
```

The review finds something:

```
 +-------+      +-------------+      +-----------------+      +---------+      +-----------+
 | Sean  |      | awp (PR)    |      | Security review |      | Publish |      | site repo |
 +-------+      +-------------+      +-----------------+      +---------+      +-----------+
     |                 |                      |                    |                 |
     |-- 1: PR ------->|-- 2: review ------->|                    |                 |
     |                 |<.. 3: a finding; no merge ................|                 |
     |<.. 4: the PR's comment says what and where ................|                 |
     |-- 5: fix on the branch, or merge by hand and run Publish with allow (Sean alone)                |
```

A merge by hand whose review didn't pass stops the code target at it, and the summary says which PR, as today; the
site target stops at the same place, since it goes no further than the code head. Once Sean runs Publish with that PR
in `allow`, the code target publishes it and the site target follows.

## The switch-over

On 2026-12-21, step 2 went in as PR #31, step 3 as #33 and step 5 as #34. Step 1 is done too: Publish can't run without
it, and has run since. Step 4 shows only on GitHub.

In this order, so nothing is published twice or lost:

1. **Sean, on GitHub:** install the App on the site repo too (contents read and write). This comes first: the
   workflow's second token step fails without it, and it runs before Publish, so code publishing would stop too
   *(from the builder check)*.
2. **Build** (one PR): Publish's site target and its tests, the workflow's second token, `make release-site`'s new
   path, note 910's *Which file does what* and *The flows*, and this note's *Built*. Its merge publishes code as today;
   the site target says "no site/ in main yet".
3. **`site/` arrives** (one PR): the site repo's main, file for file (`git archive` of its head into `site/`). Once it
   merges, the site target finds the site head's tree at that merge and has nothing to push.
4. **Sean, on GitHub:** the site repo's ruleset, bypass list the App alone. From here only Publish writes there.
5. **The post** (one PR): `site/blog/search-by-meaning/` and its line in `site/blog/index.html`. Its merge is the site
   target's first push; check that Pages builds from it.
6. The local commit `243d947` in the site's clone, the post as committed before this, is never pushed; the clone is
   fetched again from the site repo after step 5.

Steps 3 and 5 may be one PR; kept apart, step 3's merge shows the site target finding its place with nothing to do.
Between steps 3 and 4 a hand push to the site would make its head match no commit of main, and the site target stop
until it is undone; nobody pushes there in that window.

## Left to the builder

- How the site target reads the merges between its place and the code head (the code target's own list, or a
  second read of the same first-parent line), as long as it goes no further than the code head.
- `first` (the code repo empty) doesn't arise any more; with it, the site target doesn't run *(my call)*.
- The summary's wording for the site's commits, and for a site head that matches no commit of main ("its rules were got
  round, or its history rewritten", as for code).
- Whether `make release-site` makes the branch from main or from the current branch, as long as it never commits on
  main.

## Questions for Sean

Both were asked, and approved as they stood *(Sean, "approve")*:

- **`site/` in the public code repo** (*The shape*): it is there, as main's whole tree is.
- **The installer's PR:** `make release-site` makes the branch; pushing it and opening the PR stay Sean's.

## Decided for the build

- **`site/` is left out of the .vsix** (`.vscodeignore`): the extension doesn't ship the site *(my call)*.
- **`make release-site` makes its branch without a checkout:** the installer's blob, main's tree with `site/install`
  replaced (mode 100755, as the site holds it), and a commit on main, named `site-install-<version>`; the working tree
  and the current branch aren't touched. When `site/install` already holds this installer it says so and makes
  nothing. `REPO=` names the repo, for the tests *(my call)*. Since note 921 the front page's blob is replaced the same
  way, with nothing but the link's SHA-256 changed.
- **The site target runs only when Publish is given the site repo** (`SITE_REPO`), so Publish's tests of the code
  target stand as they are *(my call)*.
- **An empty site repo stops the site target**, "The site repo is empty: nothing goes out", as a site head matching no
  commit does; the site repo has its history already *(my call)*.
- **On the front page the Copy button is beside the install command, or under it where both don't fit** *(2026-12-31;
  Sean: "do as you recommend")*. Until then it lay over the command's box. On a phone it covered the command's end, and
  so it did at any width while it said "Select and copy", which it says when the copying failed. On a phone the command
  now wraps too, in letters small enough for its address to stay on one line.

## Known limits

- **A site change waits for the review**, a few minutes, as code does. A typo fix is a PR too.
- **Pages builds on the App's push:** a push by a GitHub App should start GitHub's Pages build, unlike a push with a
  workflow's own token; to be checked at step 5. A failed Pages build shows only in the site repo's Actions, not in
  Publish's summary.
- **The two repos can differ for a while:** when the code push goes out and the site's is refused, the site is behind
  until a run gets through; it is never ahead.
- **Main check** reads `site/` with everything else, so the review's size limit counts the site's files too.
- **An unreviewed change reverted before the next run can reach a lagging site:** a merge that changed `site/` without
  the review and was reverted to the exact earlier tree before the next run is skipped by the code target, whose place
  is the newest commit matching the public head; a site lagging behind that change then walks through it. A commit
  that is not a PR's merge stops it there; a merge that is one goes out. Accepted: it needs a lagging site and an
  exact revert, and is rare.
- **No test yet that the .vsix leaves `site/` out:** `.vscodeignore`'s `site/**` keeps it out, but no test reads that
  line, and main had no `site/` then to check a `.vsix` against. It has since 2026-12-21, so a test of a built `.vsix`'s
  files should find none of it; `test/package.test.js` doesn't look for it yet. Found by the break check of the merge,
  2026-12-20.
- **An edit across the whole repo has to leave `site/install` alone.** It is the published installer, byte for byte, so
  a change to one of its comments is enough for `scripts/verify-release.js` ([note 920](920-release.checking.md)) to say
  that the site's installer isn't the release's. No test on main compares the two. So its comments keep the note numbers
  of its own release: the renumbering of the notes ([note 000](000-notes.md)) left them, `test/notes.test.js` doesn't
  read the file, and the next `make release-site` brings the new ones.

## Built

On works7, on top of main at release 1.1.50, in six commits and the note's, then the final review's two fixes and their
note; Publish's setup, with the site repo and its token, is in
[`.github/publish/README.md`](../../.github/publish/README.md).

- **`a69cb7ba`, read a folder's tree from main's history.** `history.js` gets `subtreeOf(git, rev, dir)`, the tree of
  one folder at a commit (none when it has none), and `findSubtreePlace(git, end, dir, tree)`, the newest commit at or
  before `end` whose folder is that tree.
- **`3230d90b`, the site target** (`publish.js`, `test/site.test.js`, a `site` variant of the test remotes). After the
  code target, also after its stop, the run puts each merge's `site/` into the site repo as one commit, as *The shape*
  says, and never past the code head.
- **`e2995702`, a token for the site repo alone** (`publish.yml`): a second `create-github-app-token` step, for
  `agenticworks-cloud.github.io`, contents write only; the Publish step gets `SITE_TOKEN` and `SITE_REPO`. The
  workflows' tests read both.
- **`fcb3fbfd` and `63f92474`, `make release-site [REPO=]`.** It checks the installer as before, then makes the branch
  `site-install-<version>` in `REPO` (default `.`) without a checkout, as *Decided for the build* says; `63f92474` is
  the tests' fixture, whose other branch now differs from main, so a commit made on the wrong parent would show.
- **`1e5b9584`, the .vsix leaves the site out:** `site/**` in `.vscodeignore`. It has no automated test (a test that
  builds a .vsix is too slow for `make test`); its check was the .vsix's file list, by hand *(my call)*.
- **`4e0d07f1`, a site another run took further is no stop.** The automatic and by-hand queues can run at once: run A
  pushes code to N, run B pushes code and site to N+1, and A's site head then matches no commit up to A's end. When
  the site's files match no commit at or before the end, the site target fetches main again, into a ref of its own
  (A's own fetch predates B's merge; the releases keep reading A's), and, when they are a later commit's `site/`,
  pushes nothing and says so, with the run's exit left as it was. With it, tests for each target's own restart count
  and for the "isn't a PR's merge" stop.
- **`f6578094`, `release-site` refuses before the switch-over:** while main has no `site/`, it says so and makes
  nothing, since a branch whose one file is `site/install` would start the site without its pages.

### Rulings in the build

These changed or settled what the design left open; each is *(ruling in the build)*, for Sean to check.

- **The site checks for `site/` at its end, not at main's head** *(ruling in the build)*. With main's head, a `site/`
  merged to main but not yet published to the code repo would stop the run (exit 1) where it should wait; *The
  shape*'s "Before `site/` exists" bullet is fixed to say so. Costs a skipped site run until the code repo catches up,
  which is right.
- **With no public code place, the site does nothing** *(ruling in the build)*: an empty code repo, or one that
  matches no commit of main, gives the site target no end to follow, and the code target has said why. Costs a quiet
  site if the code repo were empty, which it no longer is.
- **`envFrom` leaves the site's fields out when `SITE_REPO` is unset** *(ruling in the build)*, not `null`, so
  Publish's tests of `envFrom` stand as they were; the behaviour is the same.
- **`release-site`'s branch is made on local main** *(ruling in the build)*, not on `origin/main`: the release steps
  already need HEAD on origin's main, and local main is where Sean releases. If local main lags, the PR shows extra
  changes, before anyone merges it.
- **A merge of the site's range that is not a PR's merge stops the site** *(ruling in the build)*: "The site stopped at
  `<id>`: it isn't a PR's merge." A commit before the first public version can hit this too.
- **The tests' remotes get a variant with no `site/` in main** *(ruling in the build)*, `makeRemotes({ site: true,
  siteInMain: false })`, for the "no site/ in main yet" test.
- **The switch-over branches are made from local main** *(ruling in the build)*, since works7 isn't merged yet; if
  main moves before then, `site-files` is made again. They are local, never pushed.

### The summary's words

Copied from `publish.js`; the site's block follows the code's:

- `The site: no site/ in main yet.` (exit 0)
- `The site: nothing new.`, or `The site: Published N commit(s):` and one line for each
- `The site stopped at #N (\`<id>\`): <why>` for a refused push, with the reasons the code target's refusal has,
  naming "the site repo" (and "its ruleset's bypass list" for the App's)
- `The site stopped at \`<id>\`: it isn't a PR's merge.`
- `The site repo is empty: nothing goes out.`
- `The site's files match no commit of main: its rules were got round, or its history rewritten without a commit of
  main's site/ at its head. Nothing goes out.`
- `The site stopped: another run pushed to the site repo at the same time, twice: run Publish again.`
- `The site stopped early: <the error>.`
- `The site: another run got further; nothing to do.` (no stop; the exit is the code target's)

And `make release-site`'s, before the switch-over: `main has no site/ yet: merge the site's files first (note 930).`
(exit 1, nothing made).

### The plan

The build plan was `docs/superpowers/plans/2026-12-20-site-through-review.md`. It is deleted in the commit after
this note's, "The plan for note 930, deleted now it is built". It stood unchanged from `f8e758e1` through this note's
commit, so `git show 1e5b9584:docs/superpowers/plans/2026-12-20-site-through-review.md` prints it (`1e5b9584` is the
build's last commit; the note's own commit holds the same file but can't name itself).

### What waits on Sean

The switch-over's steps 1 and 4 on GitHub (the App on the site repo; the ruleset), and steps 3 and 5 as PRs from two
local branches, `site-files` (the site repo's main of 2026-12-20, `2ea30aeb`, in `site/`) and
`blog-search-by-meaning` (the post, on top of it), both made from main and never pushed.

Since done: the App is on the site repo, and the site's files (its main by then, `fe79e03`) went in as PR #33 and the
post as #34, both on 2026-12-21 ([The switch-over](#the-switch-over)). Whether the ruleset is on shows only on GitHub.
